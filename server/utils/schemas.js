import { z } from 'zod';

// Mọi dữ liệu từ máy khách đều được kiểm tra ở đây trước khi dùng.
const uid = z.string().min(1).max(32);
export const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
const roomCode = z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{6}$/);

const song = z.object({
  uid,
  videoId,
  title: z.string().max(200),
  channel: z.string().max(120).catch(''),
  addedBy: z.string().max(40).catch(''),
  addedAt: z.number().catch(0),
  durationSec: z.number().min(0).max(86400).nullable().catch(null),
});

const snapshot = z.object({
  nowPlaying: song.nullable().catch(null),
  queue: z.array(song).max(200).catch([]),
  history: z.array(song).max(100).catch([]),
  paused: z.boolean().catch(false),
  position: z.object({ uid: z.string().max(32).nullable(), sec: z.number().min(0).max(86400) }).nullable().catch(null),
});

export const Join = z.object({
  code: roomCode,
  role: z.enum(['guest', 'player']),
  name: z.string().trim().max(30).optional(),
  hostToken: z.string().max(100).optional(),
  snapshot: snapshot.optional(),
});

export const Add = z.object({ videoId, front: z.boolean().optional() });
export const Uid = z.object({ uid });
export const Move = z.object({ uid, toIndex: z.number().int().min(0).max(1000) });
export const Paused = z.object({ paused: z.boolean() });
export const Status = z.object({
  uid,
  sec: z.number().min(0).max(86400),
  duration: z.number().min(0).max(86400).optional(),
  playing: z.boolean().optional(),
});
export const PlayerError = z.object({ uid, code: z.number().int() });
export const Empty = z.object({}).passthrough();
