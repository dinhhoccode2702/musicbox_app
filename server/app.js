import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { RoomStore } from './rooms/roomStore.js';
import { SearchService } from './youtube/searchService.js';
import { registerSocketHandlers } from './socket/handlers.js';
import { createApiRouter } from './api.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// Tạo server (dùng chung cho chạy thật và cho test; test truyền youtube giả vào).
export function createServer({ config, youtube, distDir = path.resolve(here, '../dist'), now }) {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // YouTube cần trang gửi kèm Referer, nếu không trình phát báo lỗi 153.
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  const store = new RoomStore({ limits: config.limits, now });
  const search = new SearchService({ youtube, limits: config.limits, now });

  app.get('/healthz', (_req, res) => res.type('text').send('ok'));
  app.use('/api', createApiRouter({ store, search, config }));

  // Phục vụ frontend đã build. Mọi đường dẫn khác (/r/ABC123, /r/ABC123/tv) trả index.html.
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, {
      index: false,
      setHeaders(res, file) {
        if (file.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => res.type('text').send('Chưa build giao diện: chạy "npm run build" trước.'));
  }

  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 64 * 1024, pingInterval: 25_000, pingTimeout: 20_000 });
  registerSocketHandlers(io, { store, search, config });

  const sweepTimer = setInterval(() => store.sweep(), 10 * 60 * 1000);
  sweepTimer.unref();

  const close = () => new Promise((resolve) => {
    clearInterval(sweepTimer);
    io.close(() => resolve());
  });

  return { app, server, io, store, search, close };
}
