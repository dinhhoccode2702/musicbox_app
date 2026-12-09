import express from 'express';
import { hostTokenFor, isRoomCode } from './utils/ids.js';
import { SlidingWindowLimiter } from './utils/rateLimiter.js';
import { SearchError } from './youtube/searchService.js';

const HOUR = 60 * 60 * 1000;

export function createApiRouter({ store, search, config }) {
  const router = express.Router();
  const createLimiter = new SlidingWindowLimiter(config.limits.roomsCreatePerIpPerHour, HOUR);

  router.get('/config', (_req, res) => {
    res.json({ searchEnabled: search.enabled });
  });

  // Tạo phòng: trả mã phòng và hostToken cho máy sẽ làm máy phát.
  router.post('/rooms', (req, res) => {
    if (!createLimiter.hit(req.ip)) {
      return res.status(429).json({ error: 'Bạn tạo phòng quá nhiều, thử lại sau nhé' });
    }
    const room = store.create();
    res.json({ code: room.code, hostToken: hostTokenFor(room.code, config.secret) });
  });

  router.get('/rooms/:code', (req, res) => {
    const code = String(req.params.code).toUpperCase();
    if (!isRoomCode(code)) return res.json({ exists: false, playerOnline: false });
    res.json({ exists: Boolean(store.get(code)), playerOnline: Boolean(store.rt(code)?.playerSocketId) });
  });

  // Tìm bài: chỉ cho người đang có phòng, để tránh bị lạm dụng quota.
  router.get('/search', async (req, res) => {
    const code = String(req.query.room ?? '').toUpperCase();
    if (!store.get(code)) {
      return res.status(403).json({ error: 'Phòng không còn tồn tại, bạn tải lại trang nhé', code: 'no_room' });
    }
    try {
      const out = await search.search(String(req.query.q ?? ''), { roomKey: code, ipKey: req.ip });
      res.json(out);
    } catch (err) {
      if (err instanceof SearchError) return res.status(err.status).json({ error: err.message, code: err.code });
      console.error('[api] search:', err);
      res.status(500).json({ error: 'Lỗi máy chủ' });
    }
  });

  router.use((_req, res) => res.status(404).json({ error: 'Không có API này' }));
  return router;
}
