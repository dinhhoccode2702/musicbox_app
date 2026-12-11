// Gọi YouTube. Chỉ server dùng file này; API key không bao giờ gửi xuống trình duyệt.
const API = 'https://www.googleapis.com/youtube/v3';

export const thumbFor = (videoId) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// YouTube trả tên bài dạng HTML-escaped (vd: &#39;), đổi về chữ thường.
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

export class YoutubeError extends Error {
  constructor(message, { status, reason } = {}) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

export function createYoutubeClient({ apiKey, fetchImpl = globalThis.fetch, timeoutMs = 8000 }) {
  const get = (url) => fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });

  return {
    hasKey: Boolean(apiKey),

    // search.list: tốn 100 đơn vị quota mỗi lần.
    async search(query) {
      const params = new URLSearchParams({
        part: 'snippet',
        type: 'video',
        videoEmbeddable: 'true', // chỉ lấy video cho phép phát ngoài YouTube
        maxResults: '15',
        regionCode: 'VN',
        relevanceLanguage: 'vi',
        q: query,
        key: apiKey,
      });
      const res = await get(`${API}/search?${params}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new YoutubeError(data?.error?.message || `YouTube trả lỗi ${res.status}`, {
          status: res.status,
          reason: data?.error?.errors?.[0]?.reason,
        });
      }
      const results = (data.items ?? [])
        .filter((item) => item?.id?.videoId && item.snippet?.liveBroadcastContent !== 'live')
        .map((item) => ({
          videoId: item.id.videoId,
          title: decodeEntities(item.snippet?.title ?? '').slice(0, 200),
          channel: decodeEntities(item.snippet?.channelTitle ?? '').slice(0, 120),
          thumb: thumbFor(item.id.videoId),
        }));
      // Thêm thời lượng: 1 lần gọi videos.list cho cả danh sách (1 đơn vị quota).
      const durations = await durationsOf(results.map((r) => r.videoId));
      return results.map((r) => ({ ...r, durationSec: durations[r.videoId] ?? null }));
    },

    durations: (ids) => durationsOf(ids),

    // Thông tin một video qua oEmbed: miễn phí, không cần key.
    // oEmbed trả 401/403 khi chủ kênh cấm nhúng, 400/404 khi video không tồn tại hoặc riêng tư.
    async videoMeta(videoId) {
      const watch = `https://www.youtube.com/watch?v=${videoId}`;
      const res = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`);
      if (res.status === 401 || res.status === 403) return { videoId, embeddable: false };
      if (res.status === 400 || res.status === 404) return null;
      if (!res.ok) throw new YoutubeError(`oEmbed trả lỗi ${res.status}`, { status: res.status });
      const data = await res.json();
      const durations = await durationsOf([videoId]);
      return {
        videoId,
        title: String(data.title ?? '').slice(0, 200) || `Video ${videoId}`,
        channel: String(data.author_name ?? '').slice(0, 120),
        thumb: thumbFor(videoId),
        durationSec: durations[videoId] ?? null,
        embeddable: true,
      };
    },
  };

  // Thời lượng (giây) của nhiều video, cần API key. Lỗi thì trả rỗng: thời lượng chỉ để hiển thị.
  async function durationsOf(ids) {
    if (!apiKey || ids.length === 0) return {};
    try {
      const params = new URLSearchParams({ part: 'contentDetails', id: ids.slice(0, 50).join(','), key: apiKey });
      const res = await get(`${API}/videos?${params}`);
      if (!res.ok) return {};
      const data = await res.json();
      const out = {};
      for (const item of data.items ?? []) {
        const sec = parseIsoDuration(item?.contentDetails?.duration);
        if (sec) out[item.id] = sec;
      }
      return out;
    } catch {
      return {};
    }
  }
}

// "PT1H2M3S" -> 3723 giây. Không đọc được hoặc bằng 0 (video trực tiếp) thì trả null.
export function parseIsoDuration(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso ?? ''));
  if (!m) return null;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x) || 0);
  const total = d * 86400 + h * 3600 + min * 60 + s;
  return total > 0 ? total : null;
}
