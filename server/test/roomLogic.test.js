import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRoom, addSong, advance, removeSong, undoRemove, moveSong, playNow, setPaused, snapshotOf, roomFromSnapshot, UserError,
} from '../rooms/roomLogic.js';
import { limits as defaultLimits } from '../config.js';

const limits = { ...defaultLimits, queueMax: 5, perUser: 3, historyMax: 2 };
let n = 0;
const song = (addedBy = 'An') => ({ uid: `u${++n}`, videoId: 'AAAAAAAAAAA', title: `Bài ${n}`, addedBy });
const room = () => createRoom({ code: 'ABCDEF' });

test('phòng trống: bài đầu tiên được hát ngay, bài sau vào hàng đợi', () => {
  const r = room();
  const a = song(); const b = song();
  addSong(r, a, {}, limits);
  addSong(r, b, {}, limits);
  assert.equal(r.nowPlaying.uid, a.uid);
  assert.deepEqual(r.queue.map((s) => s.uid), [b.uid]);
});

test('thêm bài không làm đổi bài đang hát', () => {
  const r = room();
  const a = song();
  addSong(r, a, {}, limits);
  addSong(r, song('Bình'), {}, limits);
  addSong(r, song('Chi'), { front: true }, limits);
  assert.equal(r.nowPlaying.uid, a.uid);
});

test('ưu tiên: bài được xếp ngay sau bài đang hát', () => {
  const r = room();
  addSong(r, song(), {}, limits);
  addSong(r, song(), {}, limits);
  const p = song('Bình');
  addSong(r, p, { front: true }, limits);
  assert.equal(r.queue[0].uid, p.uid);
});

test('qua bài: hai lệnh cùng uid chỉ chuyển đúng một bài', () => {
  const r = room();
  const a = song(); const b = song(); const c = song();
  [a, b, c].forEach((s) => addSong(r, s, {}, limits));
  assert.equal(advance(r, a.uid, limits), true);
  assert.equal(advance(r, a.uid, limits), false); // lệnh thứ hai đến trễ
  assert.equal(r.nowPlaying.uid, b.uid);
  assert.deepEqual(r.queue.map((s) => s.uid), [c.uid]);
  assert.equal(r.history[0].uid, a.uid);
});

test('hết hàng đợi thì không còn bài đang hát', () => {
  const r = room();
  const a = song();
  addSong(r, a, {}, limits);
  advance(r, a.uid, limits);
  assert.equal(r.nowPlaying, null);
});

test('lịch sử chỉ giữ số bài giới hạn', () => {
  const r = room();
  const songs = [song(), song(), song()];
  songs.forEach((s) => addSong(r, s, {}, limits));
  songs.forEach((s) => advance(r, s.uid, limits));
  assert.equal(r.history.length, 2);
});

test('đổi thứ tự và xóa theo uid', () => {
  const r = room();
  const [a, b, c, d] = [song('A'), song('B'), song('C'), song('D')];
  [a, b, c, d].forEach((s) => addSong(r, s, {}, limits));
  assert.equal(moveSong(r, d.uid, 0), true);
  assert.deepEqual(r.queue.map((s) => s.uid), [d.uid, b.uid, c.uid]);
  assert.equal(moveSong(r, 'khong-co', 0), false);
  assert.equal(removeSong(r, b.uid), true);
  assert.deepEqual(r.queue.map((s) => s.uid), [d.uid, c.uid]);
  assert.equal(removeSong(r, b.uid), false);
});

test('hoàn tác xóa: bài về đúng chỗ cũ, giữ người chọn', () => {
  const r = room();
  const [a, b, c, d] = [song('A'), song('B'), song('C'), song('D')];
  [a, b, c, d].forEach((s) => addSong(r, s, {}, limits));
  removeSong(r, c.uid, 1000);
  assert.deepEqual(r.queue.map((s) => s.uid), [b.uid, d.uid]);
  assert.equal(undoRemove(r, c.uid, limits, 2000), true);
  assert.deepEqual(r.queue.map((s) => s.uid), [b.uid, c.uid, d.uid]);
  assert.equal(r.queue[1].addedBy, 'C');
  assert.throws(() => undoRemove(r, c.uid, limits, 2000), /hoàn tác/); // chỉ hoàn tác được một lần
});

test('hoàn tác xóa: quá thời gian thì báo lỗi', () => {
  const r = room();
  const [a, b] = [song(), song()];
  [a, b].forEach((s) => addSong(r, s, {}, limits));
  removeSong(r, b.uid, 0);
  assert.throws(() => undoRemove(r, b.uid, limits, limits.undoMs + 1), /quá thời gian/);
});

test('hát ngay: bài hiện tại vào lịch sử', () => {
  const r = room();
  const [a, b, c] = [song(), song(), song()];
  [a, b, c].forEach((s) => addSong(r, s, {}, limits));
  playNow(r, c.uid, limits);
  assert.equal(r.nowPlaying.uid, c.uid);
  assert.equal(r.history[0].uid, a.uid);
  assert.deepEqual(r.queue.map((s) => s.uid), [b.uid]);
});

test('giới hạn số bài mỗi người và cả hàng đợi', () => {
  const r = room();
  addSong(r, song('An'), {}, limits); // đang hát, không tính vào phần chờ của An
  for (let i = 0; i < 3; i++) addSong(r, song('An'), {}, limits);
  assert.throws(() => addSong(r, song('An'), {}, limits), UserError);
  addSong(r, song('Bình'), {}, limits);
  assert.throws(() => addSong(r, song('Chi'), {}, limits), /đầy/);
});

test('tạm dừng chỉ có tác dụng khi đang có bài', () => {
  const r = room();
  assert.equal(setPaused(r, true), false);
  addSong(r, song(), {}, limits);
  assert.equal(setPaused(r, true), true);
  assert.equal(setPaused(r, true), false);
});

test('bản sao trạng thái dựng lại đúng phòng', () => {
  const r = room();
  const [a, b] = [song(), song()];
  addSong(r, a, {}, limits);
  addSong(r, b, {}, limits);
  r.position = { uid: a.uid, sec: 42, at: 1 };
  const copy = roomFromSnapshot({ code: 'ABCDEF', snapshot: JSON.parse(JSON.stringify(snapshotOf(r))), limits });
  assert.equal(copy.nowPlaying.uid, a.uid);
  assert.deepEqual(copy.queue.map((s) => s.uid), [b.uid]);
  assert.equal(copy.position.sec, 42);
});
