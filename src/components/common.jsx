import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

// Thông báo nhỏ ở cuối màn hình.
export function useToast() {
  const [message, setMessage] = useState('');
  const timer = useRef(null);
  const show = useCallback((text) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(''), 2800);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const element = (
    <div className={`toast${message ? ' toast--on' : ''}`} role="status" aria-live="polite">
      {message}
    </div>
  );
  return [element, show];
}

export function QrCode({ text, size = 220 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { margin: 1, width: 512, color: { dark: '#120d1f', light: '#ffffff' } })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(''));
    return () => {
      alive = false;
    };
  }, [text]);
  return (
    <div className="qr" style={{ width: size, height: size }}>
      {src ? <img src={src} alt={`Mã QR: ${text}`} width={size} height={size} /> : null}
    </div>
  );
}

export function Thumb({ videoId, className = 'thumb' }) {
  return (
    <img className={className} src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" loading="lazy" />
  );
}

const fmt = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// Tiến độ bài đang hát: máy phát báo 5 giây/lần, ở giữa thì tự cộng thời gian.
export function useLiveSeconds(progress, uid) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!progress || progress.uid !== uid) return null;
  const extra = progress.playing ? (Date.now() - progress.at) / 1000 : 0;
  const sec = Math.min(progress.sec + extra, progress.duration || Infinity);
  return { sec, duration: progress.duration };
}

export function NowPlaying({ song, paused, progress, onSkip, onTogglePause, onRestart, big = false }) {
  const live = useLiveSeconds(progress, song?.uid);
  if (!song) {
    return (
      <section className="now now--empty">
        <p className="now__empty">Chưa có bài nào. Tìm và thêm bài để bắt đầu hát.</p>
      </section>
    );
  }
  const pct = live && live.duration ? Math.min(100, (live.sec / live.duration) * 100) : 0;
  return (
    <section className={`now${big ? ' now--big' : ''}`}>
      <div className="now__row">
        <Thumb videoId={song.videoId} className="now__thumb" />
        <div className="now__text">
          <span className="now__label">{paused ? 'Đang tạm dừng' : 'Đang hát'}</span>
          <h2 className="now__title">{song.title}</h2>
          <span className="now__by">Người chọn: {song.addedBy || 'Khách'}</span>
        </div>
      </div>
      <div className="bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      {live && live.duration ? (
        <div className="now__time"><span>{fmt(live.sec)}</span><span>{fmt(live.duration)}</span></div>
      ) : null}
      <div className="controls">
        <button type="button" className="btn" onClick={onRestart}>↺ Hát lại</button>
        <button type="button" className="btn" onClick={onTogglePause}>{paused ? '▶ Phát tiếp' : '❚❚ Tạm dừng'}</button>
        <button type="button" className="btn btn--pri" onClick={onSkip}>⏭ Qua bài</button>
      </div>
    </section>
  );
}

export function StatusBanner({ status, error, playerOnline, role }) {
  let text = '';
  let tone = 'info';
  if (status === 'connecting') text = 'Đang kết nối máy chủ… Lần đầu mở có thể mất tới 1 phút nếu máy chủ đang ngủ.';
  else if (status === 'reconnecting') text = role === 'player'
    ? 'Mất kết nối máy chủ, đang kết nối lại. Bài đang hát vẫn phát bình thường.'
    : 'Mất kết nối, đang kết nối lại…';
  else if (status === 'waiting') text = 'Chưa thấy phòng này. Kiểm tra lại mã phòng, hoặc đợi máy phát kết nối lại (trang tự thử lại).';
  else if (status === 'error') { text = error || 'Có lỗi xảy ra'; tone = 'bad'; }
  else if (status === 'joined' && role === 'guest' && playerOnline === false) text = 'Máy phát đang mất kết nối. Bạn vẫn thêm bài được, nhạc sẽ phát khi máy phát quay lại.';
  if (!text) return null;
  return <div className={`banner banner--${tone}`} role="status">{text}</div>;
}

export function RoomHeader({ code, members, connected, right }) {
  const count = members?.length ?? 0;
  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="Về trang chủ">Music<b>box</b></a>
      <div className="topbar__room">
        <span className={`dot${connected ? ' dot--on' : ''}`} aria-hidden="true" />
        <span>Phòng <strong>{code}</strong></span>
        <span className="muted">· {count} người</span>
      </div>
      {right}
    </header>
  );
}
