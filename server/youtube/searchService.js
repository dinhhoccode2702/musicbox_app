import { SlidingWindowLimiter } from '../utils/rateLimiter.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export class SearchError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// Map giữ thứ tự chèn: đọc lại thì chèn lại để làm LRU đơn giản.
class LruCache {
  constructor(max, ttlMs, now) {
    this.max = max;
    this.ttlMs = ttlMs;
    this.now = now;
    this.map = new Map();
  }
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { value, at: this.now() });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}

// Quota YouTube tính theo ngày giờ Thái Bình Dương (Mỹ).
const quotaDay = (t) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(t));

export function normalizeQuery(q) {
  const s = String(q ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return /karaoke/.test(s) ? s : `${s} karaoke`;
}

export class SearchService {
  constructor({ youtube, limits, now = () => Date.now() }) {
    this.youtube = youtube;
    this.limits = limits;
    this.now = now;
    this.results = new LruCache(limits.searchCacheMax, limits.searchCacheTtlMs, now);
    this.meta = new LruCache(limits.metaCacheMax, 7 * DAY, now);
    this.perRoom = new SlidingWindowLimiter(limits.searchPerRoomPerHour, HOUR, now);
    this.perIp = new SlidingWindowLimiter(limits.searchPerIpPerHour, HOUR, now);
    this.quota = { day: quotaDay(now()), used: 0 };
    this.stats = { calls: 0, cacheHits: 0 };
  }

  get enabled() {
    return this.youtube.hasKey;
  }

  quotaLeft() {
    const day = quotaDay(this.now());
    if (day !== this.quota.day) this.quota = { day, used: 0 };
    return this.limits.dailyQuotaUnits - this.quota.used;
  }

  async search(rawQuery, { roomKey, ipKey }) {
    if (!this.enabled) {
      throw new SearchError('disabled', 'Máy chủ chưa bật tìm kiếm. Bạn dán link YouTube để thêm bài nhé.', 503);
    }
    const query = normalizeQuery(rawQuery);
    if (!query || query.length > 100) throw new SearchError('bad_query', 'Từ khóa không hợp lệ', 400);

    const cached = this.results.get(query);
    if (cached) {
      this.stats.cacheHits++;
      return { results: cached, cached: true };
    }

    if (!this.perRoom.hit(`room:${roomKey}`) || !this.perIp.hit(`ip:${ipKey}`)) {
      throw new SearchError('rate_limited', 'Phòng tìm bài hơi nhiều, đợi một lát rồi thử lại nhé', 429);
    }
    if (this.quotaLeft() < this.limits.searchCost) {
      throw new SearchError('quota', 'Hôm nay đã hết lượt tìm bài mới. Bạn dán link YouTube để thêm bài nhé.', 503);
    }

    this.quota.used += this.limits.searchCost;
    this.stats.calls++;
    let results;
    try {
      results = await this.youtube.search(query);
    } catch (err) {
      if (err.reason === 'quotaExceeded' || err.reason === 'dailyLimitExceeded') {
        this.quota.used = this.limits.dailyQuotaUnits;
        throw new SearchError('quota', 'Hôm nay đã hết lượt tìm bài mới. Bạn dán link YouTube để thêm bài nhé.', 503);
      }
      console.error('[search] YouTube lỗi:', err.message);
      throw new SearchError('upstream', 'Không tìm được lúc này, thử lại sau nhé', 502);
    }

    this.results.set(query, results);
    for (const r of results) this.meta.set(r.videoId, { ...r, embeddable: true });
    return { results, cached: false };
  }

  // Thông tin video khi thêm bài: lấy từ cache kết quả tìm kiếm, thiếu thì hỏi oEmbed (không tốn quota).
  async getMeta(videoId) {
    const cached = this.meta.get(videoId);
    if (cached !== undefined) return cached;
    let meta;
    try {
      meta = await this.youtube.videoMeta(videoId);
    } catch (err) {
      console.error('[meta] oEmbed lỗi:', err.message);
      // Không hỏi được YouTube thì vẫn cho thêm; máy phát sẽ tự bỏ qua nếu video không phát được.
      return { videoId, title: `Video ${videoId}`, channel: '', thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, embeddable: true };
    }
    if (meta?.embeddable && this.youtube.hasKey) this.quota.used += 1; // videos.list lấy thời lượng
    this.meta.set(videoId, meta);
    return meta;
  }
}
