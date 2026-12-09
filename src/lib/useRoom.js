import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

// Kết nối realtime tới phòng. Mỗi lần (tái) kết nối sẽ tự vào lại phòng.
// status: connecting | joined | waiting (chưa thấy phòng) | reconnecting | error | replaced
export function useRoom({ code, role, name, hostToken, getSnapshot, onNotice, onCommand }) {
  const [state, setState] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);
  const [position, setPosition] = useState(null);
  const [joinCount, setJoinCount] = useState(0);
  const socketRef = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { getSnapshot, onNotice, onCommand };

  useEffect(() => {
    const socket = io({ reconnectionDelayMax: 4000 });
    socketRef.current = socket;
    let retry = null;
    let stopped = false;

    const join = () => {
      clearTimeout(retry);
      const payload = { code, role };
      if (name) payload.name = name;
      if (role === 'player') {
        payload.hostToken = hostToken;
        const snapshot = callbacks.current.getSnapshot?.();
        if (snapshot) payload.snapshot = snapshot;
      }
      socket.timeout(10_000).emit('room:join', payload, (err, res) => {
        if (stopped) return;
        if (err) {
          retry = setTimeout(join, 3000);
          return;
        }
        if (res?.ok) {
          setStatus('joined');
          setError('');
          setPosition(res.position ?? null);
          setJoinCount((n) => n + 1);
          return;
        }
        if (res?.code === 'room_not_found') {
          setStatus('waiting');
          retry = setTimeout(join, 3000);
          return;
        }
        setStatus('error');
        setError(res?.error || 'Không vào được phòng');
      });
    };

    socket.on('connect', join);
    socket.on('disconnect', () => {
      if (!stopped) setStatus((s) => (s === 'replaced' || s === 'error' ? s : 'reconnecting'));
    });
    socket.on('connect_error', () => {
      setStatus((s) => (s === 'joined' || s === 'reconnecting' ? 'reconnecting' : s === 'error' ? s : 'connecting'));
    });
    socket.on('room:state', (s) => setState(s));
    socket.on('room:progress', (p) => setProgress({ ...p, at: Date.now() }));
    socket.on('room:notice', (n) => callbacks.current.onNotice?.(n.message));
    socket.on('player:command', (c) => callbacks.current.onCommand?.(c));
    socket.on('player:replaced', () => {
      stopped = true;
      setStatus('replaced');
      socket.disconnect();
    });

    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code, role, name, hostToken]);

  // Gửi một lệnh và chờ server trả lời. Luôn trả về { ok, error?, code? }, không ném lỗi.
  const send = useCallback((event, data = {}) => new Promise((resolve) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      resolve({ ok: false, error: 'Đang mất kết nối, thử lại sau giây lát', code: 'offline' });
      return;
    }
    socket.timeout(10_000).emit(event, data, (err, res) => {
      resolve(err ? { ok: false, error: 'Máy chủ không phản hồi, thử lại nhé', code: 'timeout' } : (res ?? { ok: false }));
    });
  }), []);

  return { state, status, error, progress, setProgress, position, joinCount, send };
}
