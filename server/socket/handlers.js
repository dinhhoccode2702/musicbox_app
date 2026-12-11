import * as S from '../utils/schemas.js';
import {
  UserError, addSong, advance, removeSong, undoRemove, moveSong, playNow, clearQueue, setPaused, recordPosition,
} from '../rooms/roomLogic.js';
import { newUid, verifyHostToken } from '../utils/ids.js';
import { thumbFor } from '../youtube/youtubeApi.js';
import { SlidingWindowLimiter } from '../utils/rateLimiter.js';

class CodedError extends UserError {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// Trạng thái gửi cho các máy: không có thông tin bí mật hay socket id.
export function publicState(room, rt, searchEnabled) {
  return {
    code: room.code,
    version: room.version,
    nowPlaying: room.nowPlaying,
    queue: room.queue,
    history: room.history,
    paused: room.paused,
    playerOnline: Boolean(rt?.playerSocketId),
    members: rt ? [...rt.members.values()].map((m) => ({ name: m.name, role: m.role })) : [],
    searchEnabled,
  };
}

// Ảnh bìa luôn tính lại từ videoId, không tin dữ liệu ảnh do máy khách gửi.
const cleanSong = (s) => ({ ...s, thumb: thumbFor(s.videoId) });

export function registerSocketHandlers(io, { store, search, config }) {
  const { limits, secret } = config;
  const eventLimiter = new SlidingWindowLimiter(limits.socketEventsPer10s, 10_000);

  const broadcast = (room) => {
    room.version++;
    store.touch(room);
    io.to(room.code).emit('room:state', publicState(room, store.rt(room.code), search.enabled));
  };

  io.on('connection', (socket) => {
    socket.data.roomCode = null;
    socket.data.role = null;
    socket.data.name = '';

    // Bọc mọi sự kiện: kiểm tra dữ liệu, kiểm tra quyền, bắt lỗi, gửi trạng thái nếu có thay đổi.
    const on = (event, schema, fn, { needRoom = true, playerOnly = false } = {}) => {
      socket.on(event, async (payload, ack) => {
        if (typeof payload === 'function') {
          ack = payload;
          payload = {};
        }
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          if (!eventLimiter.hit(socket.id)) throw new CodedError('Thao tác quá nhanh, thử lại sau giây lát', 'rate_limited');
          const parsed = schema.safeParse(payload ?? {});
          if (!parsed.success) throw new CodedError('Dữ liệu không hợp lệ', 'bad_request');

          let room = null;
          if (needRoom) {
            room = socket.data.roomCode ? store.get(socket.data.roomCode) : null;
            if (!room) throw new CodedError('Bạn chưa vào phòng', 'not_joined');
            if (playerOnly && store.rt(room.code)?.playerSocketId !== socket.id) {
              throw new CodedError('Chỉ máy phát được làm việc này', 'not_player');
            }
          }

          const result = (await fn(parsed.data, room)) ?? {};
          if (result.changed && result.room) broadcast(result.room);
          else if (result.changed && room) broadcast(room);
          reply({ ok: true, ...(result.reply ?? {}) });
        } catch (err) {
          if (err instanceof UserError) {
            reply({ ok: false, error: err.message, code: err.code });
          } else {
            console.error(`[socket] ${event}:`, err);
            reply({ ok: false, error: 'Lỗi máy chủ, thử lại sau', code: 'server_error' });
          }
        }
      });
    };

    const leaveCurrentRoom = () => {
      const code = socket.data.roomCode;
      if (!code) return;
      socket.leave(code);
      socket.data.roomCode = null;
      const room = store.get(code);
      const rt = store.rt(code);
      if (!room || !rt) return;
      rt.members.delete(socket.id);
      if (rt.playerSocketId === socket.id) rt.playerSocketId = null;
      broadcast(room);
    };

    // ---- Vào phòng ----
    on('room:join', S.Join, async (data) => {
      const { code, role } = data;
      const asPlayer = role === 'player';
      if (asPlayer && !verifyHostToken(code, data.hostToken, secret)) {
        throw new CodedError('Thiết bị này không phải máy phát của phòng', 'not_host');
      }

      let room = store.get(code);
      if (!room) {
        // Phòng mất (server vừa khởi động lại): chỉ máy phát có token đúng mới dựng lại được.
        if (!asPlayer) throw new CodedError('Không tìm thấy phòng, hoặc máy phát chưa kết nối lại', 'room_not_found');
        const snap = data.snapshot ?? {};
        room = store.restore(code, {
          ...snap,
          nowPlaying: snap.nowPlaying ? cleanSong(snap.nowPlaying) : null,
          queue: (snap.queue ?? []).map(cleanSong),
          history: (snap.history ?? []).map(cleanSong),
        });
      }

      if (socket.data.roomCode && socket.data.roomCode !== code) leaveCurrentRoom();

      const rt = store.rt(code);
      if (asPlayer) {
        const old = rt.playerSocketId;
        if (old && old !== socket.id) {
          // Chỉ một máy phát mỗi phòng: máy cũ chuyển thành khách.
          io.to(old).emit('player:replaced');
          const oldMember = rt.members.get(old);
          if (oldMember) oldMember.role = 'guest';
          const oldSocket = io.sockets.sockets.get(old);
          if (oldSocket) oldSocket.data.role = 'guest';
        }
        rt.playerSocketId = socket.id;
      } else if (rt.playerSocketId === socket.id) {
        rt.playerSocketId = null;
      }

      const name = asPlayer ? 'Máy phát' : (data.name || 'Khách');
      rt.members.set(socket.id, { name, role });
      socket.data.roomCode = code;
      socket.data.role = role;
      socket.data.name = name;
      socket.join(code);

      return { changed: true, room, reply: { role, position: room.position } };
    }, { needRoom: false });

    on('room:leave', S.Empty, async () => {
      leaveCurrentRoom();
      return {};
    }, { needRoom: false });

    // ---- Hàng đợi ----
    on('queue:add', S.Add, async ({ videoId, front }, room) => {
      const meta = await search.getMeta(videoId);
      if (!meta) throw new UserError('Không tìm thấy video này trên YouTube');
      if (!meta.embeddable) throw new UserError('Video này không cho phát ngoài YouTube, bạn chọn bản khác nhé');
      const song = {
        uid: newUid(),
        videoId,
        title: meta.title,
        channel: meta.channel ?? '',
        thumb: thumbFor(videoId),
        durationSec: meta.durationSec ?? null,
        addedBy: socket.data.name || 'Khách',
        addedAt: Date.now(),
      };
      addSong(room, song, { front: Boolean(front) }, limits);
      return { changed: true, reply: { title: song.title, uid: song.uid } };
    });

    on('queue:remove', S.Uid, async ({ uid }, room) => ({ changed: removeSong(room, uid) }));
    on('queue:undoRemove', S.Uid, async ({ uid }, room) => ({ changed: undoRemove(room, uid, limits) }));
    on('queue:move', S.Move, async ({ uid, toIndex }, room) => ({ changed: moveSong(room, uid, toIndex) }));
    on('queue:priority', S.Uid, async ({ uid }, room) => ({ changed: moveSong(room, uid, 0) }));
    on('queue:playNow', S.Uid, async ({ uid }, room) => ({ changed: playNow(room, uid, limits) }));
    on('queue:clear', S.Empty, async (_d, room) => ({ changed: clearQueue(room) }), { playerOnly: true });

    // ---- Điều khiển phát (ai trong phòng cũng dùng được) ----
    on('player:skip', S.Uid, async ({ uid }, room) => ({ changed: advance(room, uid, limits) }));
    on('player:togglePause', S.Empty, async (_d, room) => ({ changed: setPaused(room, !room.paused) }));
    on('player:restart', S.Empty, async (_d, room) => {
      const playerId = store.rt(room.code)?.playerSocketId;
      if (!playerId) throw new UserError('Máy phát đang mất kết nối');
      io.to(playerId).emit('player:command', { type: 'restart' });
      return {};
    });

    // ---- Chỉ máy phát ----
    on('player:ended', S.Uid, async ({ uid }, room) => ({ changed: advance(room, uid, limits) }), { playerOnly: true });

    on('player:error', S.PlayerError, async ({ uid, code }, room) => {
      const title = room.nowPlaying?.uid === uid ? room.nowPlaying.title : null;
      const changed = advance(room, uid, limits);
      if (changed && title) {
        io.to(room.code).emit('room:notice', { message: `Bỏ qua "${title}" vì video không phát được (mã ${code})` });
      }
      return { changed };
    }, { playerOnly: true });

    on('player:setPaused', S.Paused, async ({ paused }, room) => ({ changed: setPaused(room, paused) }), { playerOnly: true });

    on('player:status', S.Status, async ({ uid, sec, duration, playing }, room) => {
      if (recordPosition(room, { uid, sec })) {
        store.touch(room);
        socket.to(room.code).volatile.emit('room:progress', { uid, sec, duration: duration ?? 0, playing: Boolean(playing) });
      }
      return {};
    }, { playerOnly: true });

    socket.on('disconnect', () => {
      leaveCurrentRoom();
    });
  });
}
