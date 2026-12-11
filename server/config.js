// Cấu hình đọc từ biến môi trường. Không bao giờ ghi API key vào code.
import { randomSecret } from './utils/ids.js';

const HOUR = 60 * 60 * 1000;

export const limits = {
  queueMax: 100,            // số bài tối đa trong hàng đợi của một phòng
  perUser: 10,              // số bài đang chờ tối đa của một người
  historyMax: 30,           // số bài "đã hát" giữ lại
  nameMax: 30,              // độ dài tên người dùng
  roomIdleMs: 6 * HOUR,     // phòng không hoạt động quá lâu thì bị xóa
  roomsCreatePerIpPerHour: 20,
  searchPerRoomPerHour: 30,
  searchPerIpPerHour: 60,
  dailyQuotaUnits: 9000,    // YouTube cho 10.000 đơn vị/ngày; chừa lại 1.000 cho an toàn
  searchCost: 101,          // search.list tốn 100 đơn vị + videos.list (lấy thời lượng) 1 đơn vị
  undoMs: 30_000,           // thời gian được bấm "Hoàn tác" sau khi xóa bài
  searchCacheTtlMs: 7 * 24 * HOUR,
  searchCacheMax: 2000,
  metaCacheMax: 5000,
  socketEventsPer10s: 40,   // chống spam sự kiện từ một kết nối
};

export function loadConfig(env = process.env) {
  const secret = (env.SESSION_SECRET || '').trim();
  if (!secret) {
    console.warn('[config] Chưa đặt SESSION_SECRET: dùng khóa ngẫu nhiên, khởi động lại server thì máy phát phải tạo phòng mới.');
  }
  return {
    port: Number(env.PORT) || 3000,
    ytApiKey: (env.YT_API_KEY || '').trim(),
    secret: secret || randomSecret(),
    trustProxy: env.TRUST_PROXY !== 'false', // Render đứng sau proxy, cần để lấy đúng IP
    limits,
  };
}
