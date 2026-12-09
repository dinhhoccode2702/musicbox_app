// Vẽ icon PNG cho app (đĩa nhạc hồng trên nền tối) mà không cần thư viện ngoài.
// Chạy: node scripts/make-icons.mjs  → ghi public/icon-192.png, icon-512.png, apple-touch-icon.png
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BG = hex('#120d1f');
const PINK = hex('#ff3d8b');
const RING = hex('#c42e6c');
const YELLOW = hex('#ffd23f');

// Màu tại một điểm (tọa độ 0..1). Toàn bộ nằm trong vùng an toàn 80% để dùng được làm icon "maskable".
function colorAt(x, y) {
  const d = Math.hypot(x - 0.5, y - 0.5);
  if (d < 0.04) return BG;
  if (d < 0.14) return YELLOW;
  if (d < 0.33) return Math.abs(d - 0.235) < 0.008 ? RING : PINK;
  return BG;
}

function png(size) {
  const ss = 4; // lấy mẫu 4x4 mỗi điểm ảnh cho mép mịn
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = colorAt((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const n = ss * ss;
      const o = py * (size * 4 + 1) + 1 + px * 4;
      raw[o] = Math.round(r / n); raw[o + 1] = Math.round(g / n); raw[o + 2] = Math.round(b / n); raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [file, size] of [['public/icon-192.png', 192], ['public/icon-512.png', 512], ['public/apple-touch-icon.png', 180]]) {
  writeFileSync(file, png(size));
  console.log('Đã tạo', file);
}
