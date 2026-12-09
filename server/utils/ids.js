import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Bỏ các ký tự dễ nhầm: 0/O, 1/I. Đúng 32 ký tự nên chia lấy dư không bị lệch.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newRoomCode(length = 6) {
  let code = '';
  for (const byte of randomBytes(length)) code += ALPHABET[byte % 32];
  return code;
}

export const isRoomCode = (s) => typeof s === 'string' && /^[A-HJ-NP-Z2-9]{6}$/.test(s);

export const newUid = () => randomBytes(6).toString('base64url');

// hostToken = chữ ký HMAC của mã phòng bằng khóa bí mật của server.
// Nhờ vậy server kiểm tra được token kể cả sau khi khởi động lại (khi đã mất dữ liệu phòng),
// và không ai tự bịa token để chiếm một mã phòng.
export function hostTokenFor(code, secret) {
  return createHmac('sha256', secret).update(`host:${code}`).digest('base64url');
}

export function verifyHostToken(code, token, secret) {
  if (typeof token !== 'string' || !isRoomCode(code)) return false;
  const expected = Buffer.from(hostTokenFor(code, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const randomSecret = () => randomBytes(32).toString('base64url');
