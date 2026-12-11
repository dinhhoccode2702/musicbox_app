import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { guestLink } from '../lib/router.js';

// Chia sẻ link phòng: điện thoại mở bảng chia sẻ (Zalo, Messenger…), máy không hỗ trợ thì sao chép link.
export async function shareRoom(code, toast) {
  const url = guestLink(code);
  const text = `Vào phòng karaoke ${code} chọn bài cùng mình nhé!`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Musicbox Karaoke', text, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return; // người dùng tự đóng bảng chia sẻ
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Đã sao chép link phòng. Dán vào Zalo hoặc Messenger để mời bạn nhé');
  } catch {
    toast(`Link phòng: ${url}`);
  }
}

export function ShareButton({ code, toast, label = 'Mời bạn', className = 'btn btn--sm' }) {
  return (
    <button type="button" className={className} onClick={() => shareRoom(code, toast)} aria-label="Chia sẻ link phòng để mời bạn">
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" />
        <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
      </svg>
      {label ? <span>{label}</span> : null}
    </button>
  );
}

// Thông báo nhỏ ở cuối màn hình. Có thể kèm một nút, ví dụ "Hoàn tác".
export function useToast() {
  const [toast, setToast] = useState(null); // { text, action?: { label, onClick } }
  const timer = useRef(null);
  const show = useCallback((text, action) => {
    setToast({ text, action });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), action ? 6000 : 2800);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const element = (
    <div className={`toast${toast ? ' toast--on' : ''}${toast?.action ? ' toast--act' : ''}`} role="status" aria-live="polite">
      <span className="toast__text">{toast?.text}</span>
      {toast?.action && (
        <button
          type="button"
          onClick={() => {
            clearTimeout(timer.current);
            setToast(null);
            toast.action.onClick();
          }}
        >
          {toast.action.label}
        </button>
      )}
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

export const fmt = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// Ảnh bìa có thời lượng ở góc dưới bên phải.
export function ThumbBox({ videoId, durationSec, className = '' }) {
  return (
    <span className={`tb ${className}`}>
      <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" loading="lazy" />
      {durationSec ? <span className="tb__d">{fmt(durationSec)}</span> : null}
    </span>
  );
}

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
  // Khung luôn giữ cùng chiều cao dù có bài hay chưa, để danh sách bên dưới không bị đẩy xuống khi đang bấm.
  const pct = live && live.duration ? Math.min(100, (live.sec / live.duration) * 100) : 0;
  return (
    <section className={`now${big ? ' now--big' : ''}${song ? '' : ' now--empty'}`}>
      <div className="now__row">
        {song ? (
          <Thumb videoId={song.videoId} className="now__thumb" />
        ) : (
          <div className="now__thumb now__thumb--empty" aria-hidden="true">♪</div>
        )}
        <div className="now__text">
          <span className="now__label">{!song ? 'Chưa có bài' : paused ? 'Đang tạm dừng' : 'Đang hát'}</span>
          <h2 className="now__title">{song ? song.title : 'Tìm và thêm bài để bắt đầu hát'}</h2>
          <span className="now__by">{song ? `Người chọn: ${song.addedBy || 'Khách'}` : 'Bài đầu tiên được thêm sẽ phát ngay'}</span>
        </div>
      </div>
      <div className="bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <div className="now__time" style={{ visibility: live && live.duration ? 'visible' : 'hidden' }}>
        <span>{fmt(live?.sec)}</span><span>{fmt(live?.duration)}</span>
      </div>
      <div className="controls">
        <button type="button" className="btn" onClick={onRestart} disabled={!song}>↺ Hát lại</button>
        <button type="button" className="btn" onClick={onTogglePause} disabled={!song}>{paused ? '▶ Phát tiếp' : '❚❚ Tạm dừng'}</button>
        <button type="button" className="btn btn--pri" onClick={onSkip} disabled={!song}>⏭ Qua bài</button>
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
        <span><span className="topbar__lbl">Phòng </span><strong>{code}</strong></span>
        <span className="muted">· {count} người</span>
      </div>
      {right}
    </header>
  );
}
