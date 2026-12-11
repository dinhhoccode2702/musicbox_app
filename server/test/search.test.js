import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SearchService, normalizeQuery, SearchError } from '../youtube/searchService.js';
import { decodeEntities, parseIsoDuration } from '../youtube/youtubeApi.js';
import { limits as defaultLimits } from '../config.js';

function fakeYoutube({ hasKey = true, fail } = {}) {
  return {
    hasKey,
    calls: 0,
    async search(q) {
      this.calls++;
      if (fail) throw fail;
      return [{ videoId: 'AAAAAAAAAAA', title: `KQ ${q}`, channel: 'Kênh', thumb: '' }];
    },
    async videoMeta(id) {
      return { videoId: id, title: 'oEmbed', channel: '', thumb: '', embeddable: true };
    },
  };
}

test('chuẩn hóa từ khóa và tự thêm "karaoke"', () => {
  assert.equal(normalizeQuery('  Em  Của Ngày Hôm Qua '), 'em của ngày hôm qua karaoke');
  assert.equal(normalizeQuery('Karaoke nơi này có anh'), 'karaoke nơi này có anh');
  assert.equal(normalizeQuery('   '), '');
});

test('giải mã ký tự HTML trong tên bài', () => {
  assert.equal(decodeEntities('Rock &amp; Roll &#39;Tone Nam&#39; &#x2764;'), "Rock & Roll 'Tone Nam' ❤");
});

test('đọc thời lượng video dạng ISO 8601', () => {
  assert.equal(parseIsoDuration('PT4M5S'), 245);
  assert.equal(parseIsoDuration('PT1H2M3S'), 3723);
  assert.equal(parseIsoDuration('PT45S'), 45);
  assert.equal(parseIsoDuration('P0D'), null); // video trực tiếp
  assert.equal(parseIsoDuration('abc'), null);
});

test('tìm lại cùng từ khóa thì lấy cache, không gọi YouTube', async () => {
  const yt = fakeYoutube();
  const s = new SearchService({ youtube: yt, limits: defaultLimits });
  const a = await s.search('em cua ngay hom qua', { roomKey: 'R', ipKey: 'I' });
  const b = await s.search('Em  cua ngay hom qua', { roomKey: 'R', ipKey: 'I' });
  assert.equal(yt.calls, 1);
  assert.equal(a.cached, false);
  assert.equal(b.cached, true);
});

test('kết quả tìm kiếm được dùng làm thông tin bài khi thêm', async () => {
  const yt = fakeYoutube();
  const s = new SearchService({ youtube: yt, limits: defaultLimits });
  await s.search('abc', { roomKey: 'R', ipKey: 'I' });
  const meta = await s.getMeta('AAAAAAAAAAA');
  assert.equal(meta.title, 'KQ abc karaoke');
});

test('giới hạn số lượt tìm mỗi phòng', async () => {
  const s = new SearchService({ youtube: fakeYoutube(), limits: { ...defaultLimits, searchPerRoomPerHour: 2 } });
  await s.search('a', { roomKey: 'R', ipKey: 'I' });
  await s.search('b', { roomKey: 'R', ipKey: 'I' });
  await assert.rejects(s.search('c', { roomKey: 'R', ipKey: 'I' }), (e) => e instanceof SearchError && e.code === 'rate_limited');
});

test('hết quota trong ngày thì dừng gọi YouTube', async () => {
  const yt = fakeYoutube();
  const s = new SearchService({ youtube: yt, limits: { ...defaultLimits, dailyQuotaUnits: 2 * defaultLimits.searchCost } });
  await s.search('a', { roomKey: 'R', ipKey: 'I' });
  await s.search('b', { roomKey: 'R', ipKey: 'I' });
  await assert.rejects(s.search('c', { roomKey: 'R', ipKey: 'I' }), (e) => e.code === 'quota');
  assert.equal(yt.calls, 2);
});

test('YouTube báo hết quota thì khóa tìm kiếm tới hết ngày', async () => {
  const err = Object.assign(new Error('quota'), { reason: 'quotaExceeded' });
  const yt = fakeYoutube({ fail: err });
  const s = new SearchService({ youtube: yt, limits: defaultLimits });
  await assert.rejects(s.search('a', { roomKey: 'R', ipKey: 'I' }), (e) => e.code === 'quota');
  await assert.rejects(s.search('b', { roomKey: 'R', ipKey: 'I' }), (e) => e.code === 'quota');
  assert.equal(yt.calls, 1);
});

test('chưa có API key thì báo tắt tìm kiếm', async () => {
  const s = new SearchService({ youtube: fakeYoutube({ hasKey: false }), limits: defaultLimits });
  await assert.rejects(s.search('a', { roomKey: 'R', ipKey: 'I' }), (e) => e.code === 'disabled');
});
