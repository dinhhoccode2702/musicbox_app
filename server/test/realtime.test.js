// Test nhiều máy kết nối cùng lúc vào server thật (YouTube được thay bằng bản giả).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { createServer } from '../app.js';
import { limits } from '../config.js';

const SECRET = 'test-secret';
const config = { port: 0, secret: SECRET, trustProxy: false, limits: { ...limits, socketEventsPer10s: 1000 } };

function fakeYoutube() {
  return {
    hasKey: true,
    searchCalls: 0,
    async search(q) {
      this.searchCalls++;
      return [{ videoId: 'AAAAAAAAAAA', title: `Kết quả ${q}`, channel: 'Kênh', thumb: '' }];
    },
    async videoMeta(id) {
      if (id === 'BLOCKEDxxxx') return { videoId: id, embeddable: false };
      if (id === 'MISSINGxxxx') return null;
      return { videoId: id, title: `Bài ${id}`, channel: 'Kênh', thumb: '', durationSec: 200, embeddable: true };
    },
  };
}

const servers = [];
const clients = [];
after(async () => {
  clients.forEach((c) => c.close());
  await Promise.all(servers.map((s) => s.close()));
});

async function startServer(youtube = fakeYoutube()) {
  const srv = createServer({ config, youtube, distDir: '/khong-co-thu-muc' });
  await new Promise((resolve) => srv.server.listen(0, resolve));
  srv.url = `http://localhost:${srv.server.address().port}`;
  srv.youtube = youtube;
  servers.push(srv);
  return srv;
}

function client(url) {
  const c = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  c.state = null;
  c.on('room:state', (s) => { c.state = s; });
  clients.push(c);
  return c;
}

const emit = (c, event, data = {}) => new Promise((resolve) => c.emit(event, data, resolve));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Đợi đến khi mọi máy nhận cùng một phiên bản trạng thái.
async function settle(cs, timeout = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const versions = cs.map((c) => c.state?.version);
    if (versions.every((v) => v !== undefined && v === versions[0])) {
      await sleep(30);
      const again = cs.map((c) => c.state?.version);
      if (again.every((v) => v === versions[0])) return cs[0].state;
    }
    await sleep(10);
  }
  throw new Error(`Các máy không đồng bộ: ${cs.map((c) => c.state?.version).join(', ')}`);
}

async function createRoom(url) {
  const res = await fetch(`${url}/api/rooms`, { method: 'POST' });
  return res.json();
}

async function setupRoom(srv) {
  const { code, hostToken } = await createRoom(srv.url);
  const player = client(srv.url);
  const an = client(srv.url);
  const binh = client(srv.url);
  assert.equal((await emit(player, 'room:join', { code, role: 'player', hostToken })).ok, true);
  assert.equal((await emit(an, 'room:join', { code, role: 'guest', name: 'An' })).ok, true);
  assert.equal((await emit(binh, 'room:join', { code, role: 'guest', name: 'Bình' })).ok, true);
  await settle([player, an, binh]);
  return { code, hostToken, player, an, binh, all: [player, an, binh] };
}

test('hai người thêm bài cùng lúc: mọi máy thấy cùng một hàng đợi', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  const [x, y] = await Promise.all([
    emit(r.an, 'queue:add', { videoId: 'AAAAAAAAAA1' }),
    emit(r.binh, 'queue:add', { videoId: 'AAAAAAAAAA2' }),
  ]);
  assert.ok(x.ok && y.ok);
  const s = await settle(r.all);
  assert.ok(s.nowPlaying);
  assert.equal(s.queue.length, 1);
  for (const c of r.all) {
    assert.deepEqual(c.state.queue, s.queue);
    assert.deepEqual(c.state.nowPlaying, s.nowPlaying);
  }
  assert.deepEqual(s.members.map((m) => m.name).sort(), ['An', 'Bình', 'Máy phát']);
  assert.equal(s.playerOnline, true);
  assert.equal(s.queue[0].durationSec, 200);
});

test('xóa bài rồi hoàn tác: mọi máy thấy bài quay lại đúng chỗ', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  for (const id of ['AAAAAAAAAA1', 'AAAAAAAAAA2', 'AAAAAAAAAA3', 'AAAAAAAAAA4']) await emit(r.an, 'queue:add', { videoId: id });
  const s0 = await settle(r.all);
  const target = s0.queue[1];
  assert.equal((await emit(r.binh, 'queue:remove', { uid: target.uid })).ok, true);
  assert.equal((await settle(r.all)).queue.length, 2);
  assert.equal((await emit(r.binh, 'queue:undoRemove', { uid: target.uid })).ok, true);
  const s = await settle(r.all);
  assert.deepEqual(s.queue.map((q) => q.uid), s0.queue.map((q) => q.uid));
  assert.equal(s.queue[1].addedBy, 'An');
});

test('thêm bài trong lúc đang hát không đổi bài đang hát', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  await emit(r.an, 'queue:add', { videoId: 'AAAAAAAAAA1' });
  const before = (await settle(r.all)).nowPlaying.uid;
  await emit(r.binh, 'queue:add', { videoId: 'AAAAAAAAAA2' });
  await emit(r.binh, 'queue:add', { videoId: 'AAAAAAAAAA3', front: true });
  const s = await settle(r.all);
  assert.equal(s.nowPlaying.uid, before);
  assert.equal(s.queue[0].videoId, 'AAAAAAAAAA3'); // bài ưu tiên đứng đầu
});

test('hai người bấm qua bài cùng lúc: chỉ nhảy đúng một bài', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  for (const id of ['AAAAAAAAAA1', 'AAAAAAAAAA2', 'AAAAAAAAAA3']) await emit(r.an, 'queue:add', { videoId: id });
  const s0 = await settle(r.all);
  const uid = s0.nowPlaying.uid;
  await Promise.all([emit(r.an, 'player:skip', { uid }), emit(r.binh, 'player:skip', { uid }), emit(r.player, 'player:ended', { uid })]);
  const s = await settle(r.all);
  assert.equal(s.nowPlaying.videoId, 'AAAAAAAAAA2');
  assert.equal(s.queue.length, 1);
  assert.equal(s.history.length, 1);
});

test('khách không gửi được sự kiện của máy phát', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  await emit(r.an, 'queue:add', { videoId: 'AAAAAAAAAA1' });
  const s0 = await settle(r.all);
  const res = await emit(r.an, 'player:ended', { uid: s0.nowPlaying.uid });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'not_player');
  const res2 = await emit(r.an, 'queue:clear');
  assert.equal(res2.code, 'not_player');
});

test('video cấm nhúng hoặc không tồn tại bị từ chối', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  assert.equal((await emit(r.an, 'queue:add', { videoId: 'BLOCKEDxxxx' })).ok, false);
  assert.equal((await emit(r.an, 'queue:add', { videoId: 'MISSINGxxxx' })).ok, false);
  assert.equal((await emit(r.an, 'queue:add', { videoId: 'sai' })).code, 'bad_request');
});

test('bài lỗi: máy phát báo lỗi thì tự chuyển bài và báo cho cả phòng', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  await emit(r.an, 'queue:add', { videoId: 'AAAAAAAAAA1' });
  await emit(r.an, 'queue:add', { videoId: 'AAAAAAAAAA2' });
  const s0 = await settle(r.all);
  const notice = new Promise((resolve) => r.binh.once('room:notice', resolve));
  await emit(r.player, 'player:error', { uid: s0.nowPlaying.uid, code: 150 });
  const s = await settle(r.all);
  assert.equal(s.nowPlaying.videoId, 'AAAAAAAAAA2');
  assert.match((await notice).message, /Bỏ qua/);
});

test('sai hostToken thì không làm máy phát được', async () => {
  const srv = await startServer();
  const { code } = await createRoom(srv.url);
  const c = client(srv.url);
  const res = await emit(c, 'room:join', { code, role: 'player', hostToken: 'gia-mao' });
  assert.equal(res.code, 'not_host');
});

test('máy phát mới thay máy cũ, máy cũ được báo', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  const replaced = new Promise((resolve) => r.player.once('player:replaced', () => resolve(true)));
  const tv = client(srv.url);
  assert.equal((await emit(tv, 'room:join', { code: r.code, role: 'player', hostToken: r.hostToken })).ok, true);
  assert.equal(await replaced, true);
  const res = await emit(r.player, 'player:ended', { uid: 'x' });
  assert.equal(res.code, 'not_player');
});

test('tạm dừng, hát lại và tiến độ được chuyển đúng nơi', async () => {
  const srv = await startServer();
  const r = await setupRoom(srv);
  await emit(r.an, 'queue:add', { videoId: 'AAAAAAAAAA1' });
  const s0 = await settle(r.all);
  await emit(r.binh, 'player:togglePause');
  assert.equal((await settle(r.all)).paused, true);
  const cmd = new Promise((resolve) => r.player.once('player:command', resolve));
  await emit(r.an, 'player:restart');
  assert.equal((await cmd).type, 'restart');
  const progress = new Promise((resolve) => r.an.once('room:progress', resolve));
  await emit(r.player, 'player:status', { uid: s0.nowPlaying.uid, sec: 12.5, duration: 240, playing: true });
  assert.equal((await progress).sec, 12.5);
});

test('server khởi động lại: máy phát dựng lại phòng từ bản sao', async () => {
  const a = await startServer();
  const r = await setupRoom(a);
  for (const id of ['AAAAAAAAAA1', 'AAAAAAAAAA2', 'AAAAAAAAAA3']) await emit(r.an, 'queue:add', { videoId: id });
  const s = await settle(r.all);
  await emit(r.player, 'player:status', { uid: s.nowPlaying.uid, sec: 80 });
  const snapshot = { nowPlaying: s.nowPlaying, queue: s.queue, history: s.history, paused: s.paused, position: { uid: s.nowPlaying.uid, sec: 80 } };

  const b = await startServer(); // server mới, bộ nhớ trống, cùng khóa bí mật
  const guest = client(b.url);
  assert.equal((await emit(guest, 'room:join', { code: r.code, role: 'guest', name: 'An' })).code, 'room_not_found');

  const player = client(b.url);
  const res = await emit(player, 'room:join', { code: r.code, role: 'player', hostToken: r.hostToken, snapshot });
  assert.equal(res.ok, true);
  assert.equal(res.position.sec, 80);
  assert.equal((await emit(guest, 'room:join', { code: r.code, role: 'guest', name: 'An' })).ok, true);
  const restored = await settle([player, guest]);
  assert.equal(restored.nowPlaying.uid, s.nowPlaying.uid);
  assert.deepEqual(restored.queue.map((q) => q.uid), s.queue.map((q) => q.uid));
});

test('API tìm bài: cần có phòng, lần sau lấy cache', async () => {
  const srv = await startServer();
  const { code } = await createRoom(srv.url);
  const bad = await fetch(`${srv.url}/api/search?q=abc&room=ZZZZZZ`);
  assert.equal(bad.status, 403);
  const one = await (await fetch(`${srv.url}/api/search?q=${encodeURIComponent('nơi này có anh')}&room=${code}`)).json();
  const two = await (await fetch(`${srv.url}/api/search?q=${encodeURIComponent('Nơi này  có anh')}&room=${code}`)).json();
  assert.equal(one.results.length, 1);
  assert.equal(two.cached, true);
  assert.equal(srv.youtube.searchCalls, 1);
  const cfg = await (await fetch(`${srv.url}/api/config`)).json();
  assert.equal(cfg.searchEnabled, true);
  const health = await fetch(`${srv.url}/healthz`);
  assert.equal(await health.text(), 'ok');
});
