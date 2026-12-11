// Logic hàng đợi dạng hàm thuần: chỉ sửa object phòng, không mạng, không I/O.
// Mỗi hàm trả về true nếu trạng thái phòng thay đổi (để biết có cần gửi cho các máy không).

export class UserError extends Error {}

export function createRoom({ code, now = Date.now() }) {
  return {
    code,
    version: 0,
    nowPlaying: null, // bài đang hát: Song | null
    queue: [],        // các bài đang chờ: Song[]
    history: [],      // các bài đã hát, mới nhất ở đầu
    paused: false,
    position: { uid: null, sec: 0, at: 0 }, // máy phát báo vị trí để phát tiếp khi kết nối lại
    createdAt: now,
    lastActive: now,
  };
}

function startSong(room, song) {
  room.nowPlaying = song;
  room.paused = false;
  room.position = { uid: song ? song.uid : null, sec: 0, at: 0 };
}

const indexOfUid = (room, uid) => room.queue.findIndex((s) => s.uid === uid);

export function addSong(room, song, { front = false } = {}, limits) {
  const pending = room.queue.length + (room.nowPlaying ? 1 : 0);
  if (pending >= limits.queueMax) throw new UserError('Hàng đợi đã đầy');
  const mine = room.queue.filter((s) => s.addedBy === song.addedBy).length;
  if (mine >= limits.perUser) throw new UserError(`Mỗi người chỉ được chờ tối đa ${limits.perUser} bài`);

  if (!room.nowPlaying) startSong(room, song); // phòng đang trống: hát luôn
  else if (front) room.queue.unshift(song);    // ưu tiên: hát ngay sau bài hiện tại
  else room.queue.push(song);                  // bình thường: xếp cuối hàng
  return true;
}

// Dùng cho "hết bài", "qua bài", "bài lỗi". expectedUid là bài mà máy gửi lệnh đang thấy.
// Nếu bài đang hát đã khác (lệnh đến trễ, hai người bấm cùng lúc) thì bỏ qua.
export function advance(room, expectedUid, limits) {
  if (!room.nowPlaying || room.nowPlaying.uid !== expectedUid) return false;
  pushHistory(room, room.nowPlaying, limits);
  startSong(room, room.queue.shift() ?? null);
  return true;
}

function pushHistory(room, song, limits) {
  room.history.unshift(song);
  if (room.history.length > limits.historyMax) room.history.length = limits.historyMax;
}

export function removeSong(room, uid, now = Date.now()) {
  const i = indexOfUid(room, uid);
  if (i < 0) return false;
  const [song] = room.queue.splice(i, 1);
  room.lastRemoved = { song, index: i, at: now }; // để bấm "Hoàn tác"
  return true;
}

// Đưa bài vừa xóa về đúng chỗ cũ (giữ nguyên người chọn), trong thời gian cho phép.
export function undoRemove(room, uid, limits, now = Date.now()) {
  const last = room.lastRemoved;
  if (!last || last.song.uid !== uid || now - last.at > limits.undoMs) {
    throw new UserError('Đã quá thời gian hoàn tác');
  }
  room.lastRemoved = null;
  if (room.queue.some((s) => s.uid === uid) || room.nowPlaying?.uid === uid) return false;
  if (room.queue.length + (room.nowPlaying ? 1 : 0) >= limits.queueMax) throw new UserError('Hàng đợi đã đầy');
  if (!room.nowPlaying) startSong(room, last.song);
  else room.queue.splice(Math.min(last.index, room.queue.length), 0, last.song);
  return true;
}

export function moveSong(room, uid, toIndex) {
  const i = indexOfUid(room, uid);
  if (i < 0) return false;
  const target = Math.max(0, Math.min(room.queue.length - 1, toIndex));
  if (target === i) return false;
  const [song] = room.queue.splice(i, 1);
  room.queue.splice(target, 0, song);
  return true;
}

// Đưa một bài trong hàng đợi lên hát ngay, bài hiện tại chuyển vào lịch sử.
export function playNow(room, uid, limits) {
  const i = indexOfUid(room, uid);
  if (i < 0) return false;
  const [song] = room.queue.splice(i, 1);
  if (room.nowPlaying) pushHistory(room, room.nowPlaying, limits);
  startSong(room, song);
  return true;
}

export function clearQueue(room) {
  if (room.queue.length === 0) return false;
  room.queue = [];
  return true;
}

export function setPaused(room, paused) {
  if (!room.nowPlaying || room.paused === paused) return false;
  room.paused = paused;
  return true;
}

// Vị trí đang hát: không làm tăng version, chỉ để khôi phục và hiện tiến độ.
export function recordPosition(room, { uid, sec }, now = Date.now()) {
  if (!room.nowPlaying || room.nowPlaying.uid !== uid) return false;
  room.position = { uid, sec: Math.max(0, sec), at: now };
  return true;
}

// Bản sao trạng thái mà máy phát giữ trong trình duyệt để dựng lại phòng nếu server khởi động lại.
export function snapshotOf(room) {
  return {
    nowPlaying: room.nowPlaying,
    queue: room.queue,
    history: room.history,
    paused: room.paused,
    position: room.position,
  };
}

export function roomFromSnapshot({ code, snapshot, now = Date.now(), limits }) {
  const room = createRoom({ code, now });
  room.nowPlaying = snapshot.nowPlaying ?? null;
  room.queue = (snapshot.queue ?? []).slice(0, limits.queueMax);
  room.history = (snapshot.history ?? []).slice(0, limits.historyMax);
  room.paused = room.nowPlaying ? Boolean(snapshot.paused) : false;
  const pos = snapshot.position;
  room.position = room.nowPlaying && pos && pos.uid === room.nowPlaying.uid
    ? { uid: pos.uid, sec: Math.max(0, Number(pos.sec) || 0), at: now }
    : { uid: room.nowPlaying ? room.nowPlaying.uid : null, sec: 0, at: 0 };
  return room;
}
