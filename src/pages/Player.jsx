import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoom } from '../lib/useRoom.js';
import { storage } from '../lib/storage.js';
import { loadYouTubeApi, YT_STATE } from '../lib/youtube.js';
import { guestLink, navigate, playerLink } from '../lib/router.js';
import RoomPanel from '../components/RoomPanel.jsx';
import QueueCard from '../components/QueueCard.jsx';
import { NowPlaying, QrCode, RoomHeader, ShareButton, StatusBanner, useToast } from '../components/common.jsx';

// Lấy hostToken: từ link chuyển máy phát (#host=...) hoặc từ lần tạo phòng trước trên máy này.
function takeHostToken(code) {
  const m = window.location.hash.match(/host=([A-Za-z0-9_-]+)/);
  if (m) {
    storage.setHostToken(code, m[1]);
    window.history.replaceState(null, '', window.location.pathname);
    return m[1];
  }
  return storage.hostToken(code);
}

export default function Player({ code }) {
  const [hostToken] = useState(() => takeHostToken(code));
  if (!hostToken) {
    return (
      <main className="home">
        <section className="card card--narrow">
          <h1 className="card__title">Thiết bị này chưa phải máy phát</h1>
          <p className="muted">Máy phát của phòng {code} là thiết bị đã bấm "Tạo phòng". Bạn có thể vào phòng như khách để chọn bài.</p>
          <div className="stack">
            <button type="button" className="btn btn--pri btn--lg" onClick={() => navigate(`/r/${code}`)}>Vào phòng như khách</button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/')}>Tạo phòng mới</button>
          </div>
        </section>
      </main>
    );
  }
  return <PlayerScreen code={code} hostToken={hostToken} />;
}

function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    const request = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* trình duyệt không cho: bỏ qua */
      }
    };
    request();
    const onVisible = () => { if (document.visibilityState === 'visible') request(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release?.().catch(() => {});
    };
  }, [active]);
}

function PlayerScreen({ code, hostToken }) {
  const [toastEl, toast] = useToast();
  const snapshotRef = useRef(storage.snapshot(code));
  const ytBox = useRef(null);
  const yt = useRef(null);
  const [ytReady, setYtReady] = useState(false);
  const [ytError, setYtError] = useState('');
  const [started, setStarted] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [stage, setStage] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [localProgress, setLocalProgress] = useState(null);

  const loadedUid = useRef(null);   // bài đang nạp trong trình phát
  const endedSent = useRef(null);   // tránh báo "hết bài" hai lần cho cùng một bài
  const resumeRef = useRef(null);   // vị trí cần phát tiếp sau khi kết nối lại
  const pending = useRef([]);       // lệnh quan trọng chưa gửi được vì mất mạng
  const stateRef = useRef(null);
  const posRef = useRef(snapshotRef.current?.position ?? null);
  const pauseIssuedAt = useRef(0);
  const handlers = useRef({});

  const onCommand = useCallback((cmd) => {
    const p = yt.current;
    if (cmd.type === 'restart' && p && loadedUid.current) {
      p.seekTo(0, true);
      p.playVideo();
    }
  }, []);

  const { state, status, error, position, joinCount, send } = useRoom({
    code, role: 'player', hostToken, getSnapshot: () => snapshotRef.current, onNotice: toast, onCommand,
  });
  stateRef.current = state;

  useWakeLock(started && status !== 'replaced');
  useEffect(() => { storage.setLastHostRoom(code); }, [code]);

  // Gửi lệnh "hết bài"/"bài lỗi": nếu đang mất mạng thì giữ lại, gửi khi vào lại phòng.
  const sendReliable = useCallback(async (event, data) => {
    const res = await send(event, data);
    if (!res.ok && ['offline', 'timeout', 'not_joined'].includes(res.code)) pending.current.push([event, data]);
    return res;
  }, [send]);

  useEffect(() => {
    if (!joinCount) return;
    const list = pending.current.splice(0);
    list.forEach(([event, data]) => send(event, data));
  }, [joinCount, send]);

  useEffect(() => {
    if (position?.uid && position.sec > 3) resumeRef.current = position;
  }, [position]);

  // Bản sao trạng thái để dựng lại phòng nếu server khởi động lại.
  const saveSnapshot = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    const np = s.nowPlaying;
    const snap = {
      nowPlaying: np,
      queue: s.queue,
      history: s.history.slice(0, 30),
      paused: s.paused,
      position: np && posRef.current?.uid === np.uid ? posRef.current : null,
    };
    snapshotRef.current = snap;
    storage.setSnapshot(code, snap);
  }, [code]);
  useEffect(() => { saveSnapshot(); }, [state, saveSnapshot]);

  // Tạo trình phát YouTube một lần. Phần tử bên trong tạo bằng tay để React không đụng vào iframe.
  useEffect(() => {
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !ytBox.current) return;
        const el = document.createElement('div');
        ytBox.current.appendChild(el);
        yt.current = new YT.Player(el, {
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, controls: 1, fs: 1, origin: window.location.origin },
          events: {
            onReady: () => !cancelled && setYtReady(true),
            onStateChange: (e) => handlers.current.state?.(e),
            onError: (e) => handlers.current.error?.(e),
          },
        });
      })
      .catch((err) => setYtError(err.message));
    return () => {
      cancelled = true;
      try { yt.current?.destroy(); } catch { /* bỏ qua */ }
      yt.current = null;
      if (ytBox.current) ytBox.current.innerHTML = '';
    };
  }, []);

  const loadSong = useCallback((song) => {
    const p = yt.current;
    if (!p) return;
    const resume = resumeRef.current;
    resumeRef.current = null;
    const start = resume && resume.uid === song.uid ? Math.max(0, Math.floor(resume.sec) - 2) : 0;
    p.loadVideoById({ videoId: song.videoId, startSeconds: start });
    loadedUid.current = song.uid;
    endedSent.current = null;
    setLocalProgress(null);
    clearTimeout(handlers.current.watchdog);
    // Một số trình duyệt (nhất là iPhone) chặn tự phát: sau 5 giây chưa chạy thì nhờ người dùng chạm.
    handlers.current.watchdog = setTimeout(() => {
      const ps = p.getPlayerState?.();
      if ((ps === YT_STATE.UNSTARTED || ps === YT_STATE.CUED) && !stateRef.current?.paused && loadedUid.current === song.uid) {
        setNeedTap(true);
      }
    }, 5000);
  }, []);

  // Chỉ nạp video khi bài đang hát đổi sang bài khác. Thêm, xóa, đổi thứ tự hàng đợi không đụng tới video.
  const npUid = state?.nowPlaying?.uid ?? null;
  useEffect(() => {
    const p = yt.current;
    if (!ytReady || !started || !p) return;
    const np = stateRef.current?.nowPlaying;
    if (!np) {
      if (loadedUid.current) {
        p.stopVideo();
        loadedUid.current = null;
        setLocalProgress(null);
      }
      return;
    }
    if (loadedUid.current !== np.uid) loadSong(np);
  }, [ytReady, started, npUid, loadSong]);

  // Tạm dừng / phát tiếp theo trạng thái phòng.
  const paused = Boolean(state?.paused);
  useEffect(() => {
    const p = yt.current;
    if (!ytReady || !started || !p || !loadedUid.current) return;
    const ps = p.getPlayerState();
    if (paused && ps !== YT_STATE.PAUSED && ps !== YT_STATE.ENDED) {
      pauseIssuedAt.current = Date.now();
      p.pauseVideo();
    } else if (!paused && ps === YT_STATE.PAUSED) {
      p.playVideo();
    }
  }, [paused, ytReady, started]);

  handlers.current.state = (e) => {
    const uid = loadedUid.current;
    if (!uid) return;
    const room = stateRef.current;
    if (e.data === YT_STATE.PLAYING) {
      setNeedTap(false);
      if (room?.paused) {
        // Phòng đang tạm dừng: nếu vừa ra lệnh dừng thì dừng lại, còn nếu người dùng tự bấm phát trên video thì báo phát tiếp.
        if (Date.now() - pauseIssuedAt.current < 2500) yt.current?.pauseVideo();
        else send('player:setPaused', { paused: false });
      }
    } else if (e.data === YT_STATE.PAUSED) {
      if (room && !room.paused) send('player:setPaused', { paused: true });
    } else if (e.data === YT_STATE.ENDED && endedSent.current !== uid) {
      endedSent.current = uid;
      sendReliable('player:ended', { uid });
    }
  };

  handlers.current.error = (e) => {
    const code = Number(e.data) || 0;
    if (code === 153) {
      setYtError('YouTube từ chối phát (lỗi 153). Hãy mở app bằng địa chỉ web chính thức, không mở file trực tiếp.');
      return;
    }
    const uid = loadedUid.current;
    if (!uid) return;
    toast(`Video không phát được (mã ${code}), đang chuyển bài…`);
    sendReliable('player:error', { uid, code });
  };

  // Cứ 5 giây báo vị trí đang hát: khách thấy tiến độ, và để phát tiếp đúng chỗ nếu mất kết nối.
  useEffect(() => {
    if (!started) return undefined;
    const t = setInterval(() => {
      const p = yt.current;
      const uid = loadedUid.current;
      if (!p || !uid || !p.getCurrentTime) return;
      const sec = Number(p.getCurrentTime()) || 0;
      const duration = Number(p.getDuration()) || 0;
      const playing = p.getPlayerState() === YT_STATE.PLAYING;
      posRef.current = { uid, sec };
      setLocalProgress({ uid, sec, duration, playing, at: Date.now() });
      send('player:status', { uid, sec, duration, playing });
      saveSnapshot();
    }, 5000);
    return () => clearInterval(t);
  }, [started, send, saveSnapshot]);

  useEffect(() => {
    if (status === 'replaced') {
      try { yt.current?.stopVideo(); } catch { /* bỏ qua */ }
    }
  }, [status]);

  useEffect(() => () => clearTimeout(handlers.current.watchdog), []);

  // Nút "Bắt đầu": chạm vào màn hình để trình duyệt cho phép phát có tiếng.
  const begin = () => {
    setStarted(true);
    const np = stateRef.current?.nowPlaying;
    if (np && yt.current && ytReady) loadSong(np);
  };

  const tapToPlay = () => {
    yt.current?.playVideo();
    setNeedTap(false);
  };

  const toggleStage = () => {
    const next = !stage;
    setStage(next);
    try {
      if (next && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      else if (!next && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch { /* bỏ qua */ }
  };

  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setStage(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const act = async (event, data) => {
    const res = await send(event, data);
    if (!res.ok) toast(res.error || 'Không thực hiện được');
  };

  if (status === 'replaced') {
    return (
      <main className="home">
        <section className="card card--narrow">
          <h1 className="card__title">Đã chuyển máy phát</h1>
          <p className="muted">Một thiết bị khác vừa trở thành máy phát của phòng {code}. Thiết bị này đã dừng phát.</p>
          <div className="stack">
            <button type="button" className="btn btn--pri btn--lg" onClick={() => navigate(`/r/${code}`)}>Vào phòng như khách</button>
            <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>Làm máy phát lại trên thiết bị này</button>
          </div>
        </section>
      </main>
    );
  }

  const np = state?.nowPlaying ?? null;
  const next = state?.queue?.slice(0, 5) ?? [];
  const joinUrl = guestLink(code);

  return (
    <div className={`page player${stage ? ' player--stage' : ''}`}>
      {!stage && (
        <RoomHeader
          code={code}
          members={state?.members}
          connected={status === 'joined'}
          right={<button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowTransfer((v) => !v)}>Chuyển máy phát</button>}
        />
      )}

      {showTransfer && !stage && (
        <section className="transfer">
          <QrCode text={playerLink(code, hostToken)} size={150} />
          <div>
            <h2>Chuyển máy phát sang thiết bị khác</h2>
            <p className="muted">Mở link này trên TV hoặc máy khác (hoặc quét mã), thiết bị đó sẽ thành máy phát và máy này dừng phát. Đừng gửi link này cho khách.</p>
            <code className="link-text">{playerLink(code, hostToken)}</code>
            <button type="button" className="btn btn--sm" onClick={() => navigator.clipboard?.writeText(playerLink(code, hostToken)).then(() => toast('Đã sao chép link'), () => toast('Không sao chép được, bạn chép tay nhé'))}>Sao chép link</button>
          </div>
        </section>
      )}

      {!stage && <StatusBanner status={status} error={error} role="player" />}
      {ytError && (
        <div className="banner banner--bad">
          {ytError}
          <button type="button" className="btn btn--sm" onClick={() => window.location.reload()}>Tải lại trang</button>
        </div>
      )}

      <div className="player__main">
        <div className="screen">
          <div className="screen__video" ref={ytBox} />
          {!started && (
            <button type="button" className="screen__overlay" onClick={begin} disabled={!ytReady}>
              <span className="screen__cta">
                {ytReady ? '▶ Bấm để bắt đầu' : ytError ? 'Không tải được trình phát YouTube' : 'Đang tải trình phát…'}
              </span>
              <span className="screen__hint">
                {ytError
                  ? 'Kiểm tra mạng của thiết bị này có vào được YouTube không, rồi bấm "Tải lại trang".'
                  : 'Trình duyệt cần bạn chạm một lần để cho phép phát nhạc có tiếng.'}
              </span>
            </button>
          )}
          {started && needTap && (
            <button type="button" className="screen__overlay" onClick={tapToPlay}>
              <span className="screen__cta">▶ Chạm để phát bài tiếp theo</span>
            </button>
          )}
          {started && !np && (
            <div className="screen__idle">
              <QrCode text={joinUrl} size={180} />
              <p>Quét mã để chọn bài<br /><strong>{code}</strong></p>
            </div>
          )}
          {stage && (
            <div className="stagebar">
              <div className="stagebar__text">
                <strong>{np ? np.title : 'Chưa có bài'}</strong>
                <span>Tiếp theo: {next[0] ? next[0].title : '—'}</span>
              </div>
              <QrCode text={joinUrl} size={84} />
              <button type="button" className="btn btn--sm" onClick={() => np && act('player:skip', { uid: np.uid })}>⏭ Qua bài</button>
              <button type="button" className="btn btn--sm" onClick={toggleStage}>Thoát</button>
            </div>
          )}
        </div>

        {!stage && (
          <aside className="side">
            <div className="invite">
              <QrCode text={joinUrl} size={170} />
              <div className="invite__text">
                <strong>Quét để chọn bài</strong>
                <span className="invite__code">{code}</span>
                <span className="muted small">{joinUrl.replace(/^https?:\/\//, '')}</span>
                <ShareButton code={code} toast={toast} label="Chia sẻ link phòng" className="btn btn--sm btn--share" />
              </div>
            </div>
            <QueueCard
              nowPlaying={np}
              paused={state?.paused}
              queue={state?.queue ?? []}
              progress={localProgress}
              send={send}
              toast={toast}
            />
          </aside>
        )}
      </div>

      {!stage && (
        <div className="player__below">
          <NowPlaying
            song={np}
            paused={state?.paused}
            progress={localProgress}
            onSkip={() => np && act('player:skip', { uid: np.uid })}
            onTogglePause={() => act('player:togglePause')}
            onRestart={() => onCommand({ type: 'restart' })}
          />
          <div className="controls controls--extra">
            <button type="button" className="btn" onClick={toggleStage}>⛶ Toàn màn hình</button>
            <ShareButton code={code} toast={toast} label="Mời bạn" className="btn" />
          </div>
          <RoomPanel code={code} state={state} send={send} toast={toast} progress={localProgress} isPlayer />
        </div>
      )}
      {toastEl}
    </div>
  );
}
