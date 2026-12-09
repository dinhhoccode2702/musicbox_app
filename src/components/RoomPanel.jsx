import { useState } from 'react';
import { api } from '../lib/api.js';
import { parseVideoId } from '../lib/youtube.js';
import { Thumb } from './common.jsx';

// Ba tab dùng chung cho khách và máy phát: Tìm bài, Hàng đợi, Đã hát.
export default function RoomPanel({ code, state, send, toast, isPlayer = false }) {
  const [tab, setTab] = useState('search');
  const queue = state?.queue ?? [];
  const history = state?.history ?? [];

  const add = async (videoId, front = false) => {
    const res = await send('queue:add', { videoId, front });
    if (res.ok) toast(front ? `Ưu tiên: "${res.title}" sẽ hát ngay sau bài này` : `Đã thêm "${res.title}"`);
    else toast(res.error || 'Không thêm được bài');
    return res.ok;
  };

  const act = async (event, data) => {
    const res = await send(event, data);
    if (!res.ok) toast(res.error || 'Không thực hiện được');
  };

  return (
    <section className="panel">
      <nav className="tabs" aria-label="Chức năng">
        <button type="button" className={tab === 'search' ? 'on' : ''} onClick={() => setTab('search')}>Tìm bài</button>
        <button type="button" className={tab === 'queue' ? 'on' : ''} onClick={() => setTab('queue')}>
          Hàng đợi{queue.length ? ` (${queue.length})` : ''}
        </button>
        <button type="button" className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Đã hát</button>
      </nav>
      {tab === 'search' && <SearchTab code={code} searchEnabled={state?.searchEnabled} onAdd={add} />}
      {tab === 'queue' && <QueueTab queue={queue} act={act} isPlayer={isPlayer} />}
      {tab === 'history' && <HistoryTab history={history} onAdd={add} />}
    </section>
  );
}

function SearchTab({ code, searchEnabled, onAdd }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState({});
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState('');

  const search = async (e) => {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    document.activeElement?.blur?.();
    setLoading(true);
    setError('');
    try {
      const out = await api.search(query, code);
      setResults(out.results);
      setAdded({});
    } catch (err) {
      setError(err.message);
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  const addResult = async (videoId, front) => {
    setAdded((m) => ({ ...m, [videoId]: 'busy' }));
    const ok = await onAdd(videoId, front);
    setAdded((m) => ({ ...m, [videoId]: ok ? 'done' : undefined }));
  };

  const addLink = async (e) => {
    e.preventDefault();
    const id = parseVideoId(link);
    if (!id) {
      setLinkError('Link chưa đúng. Hãy dán link video YouTube, ví dụ https://youtu.be/…');
      return;
    }
    setLinkError('');
    if (await onAdd(id, false)) setLink('');
  };

  return (
    <div className="tab">
      {searchEnabled === false ? (
        <p className="note">Máy chủ chưa bật tìm kiếm (thiếu YouTube API key). Bạn dán link YouTube ở ô bên dưới để thêm bài.</p>
      ) : (
        <form className="row" onSubmit={search} role="search">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tên bài hoặc ca sĩ…"
            aria-label="Tìm bài hát"
            enterKeyHint="search"
            maxLength={80}
          />
          <button className="btn btn--pri" disabled={loading}>{loading ? 'Đang tìm…' : 'Tìm'}</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
      {results && results.length === 0 && <p className="note">Không tìm thấy bài nào. Thử tên bài khác nhé.</p>}
      {results && results.length > 0 && (
        <ul className="list">
          {results.map((r) => (
            <li key={r.videoId} className="item">
              <Thumb videoId={r.videoId} />
              <div className="item__text">
                <span className="item__title">{r.title}</span>
                <span className="item__sub">{r.channel}</span>
              </div>
              <div className="item__acts">
                {added[r.videoId] === 'done' ? (
                  <span className="pill">Đã thêm</span>
                ) : (
                  <>
                    <button type="button" className="btn btn--sm" disabled={added[r.videoId] === 'busy'} onClick={() => addResult(r.videoId, true)} title="Hát ngay sau bài đang hát">Ưu tiên</button>
                    <button type="button" className="btn btn--sm btn--pri" disabled={added[r.videoId] === 'busy'} onClick={() => addResult(r.videoId, false)}>＋ Thêm</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="link" onSubmit={addLink}>
        <label htmlFor="link-input" className="link__label">Hoặc dán link YouTube</label>
        <div className="row">
          <input id="link-input" value={link} onChange={(e) => { setLink(e.target.value); setLinkError(''); }} placeholder="https://youtu.be/…" autoComplete="off" />
          <button className="btn">Thêm</button>
        </div>
        {linkError && <p className="error">{linkError}</p>}
      </form>
    </div>
  );
}

function QueueTab({ queue, act, isPlayer }) {
  if (!queue.length) return <div className="tab"><p className="note">Hàng đợi đang trống. Qua tab "Tìm bài" để thêm bài.</p></div>;
  return (
    <div className="tab">
      <ol className="list">
        {queue.map((s, i) => (
          <li key={s.uid} className="item">
            <span className="item__n">{i + 1}</span>
            <div className="item__text">
              <span className="item__title">{s.title}</span>
              <span className="item__sub">Người chọn: {s.addedBy || 'Khách'}</span>
            </div>
            <div className="item__acts item__acts--wrap">
              <button type="button" className="btn btn--icon" aria-label="Lên một bậc" disabled={i === 0} onClick={() => act('queue:move', { uid: s.uid, toIndex: i - 1 })}>↑</button>
              <button type="button" className="btn btn--icon" aria-label="Xuống một bậc" disabled={i === queue.length - 1} onClick={() => act('queue:move', { uid: s.uid, toIndex: i + 1 })}>↓</button>
              <button type="button" className="btn btn--icon" aria-label="Hát ngay" title="Hát ngay" onClick={() => act('queue:playNow', { uid: s.uid })}>▶</button>
              <button type="button" className="btn btn--icon btn--bad" aria-label="Xóa khỏi hàng đợi" onClick={() => act('queue:remove', { uid: s.uid })}>✕</button>
            </div>
          </li>
        ))}
      </ol>
      {isPlayer && <ClearButton onClear={() => act('queue:clear')} />}
    </div>
  );
}

function ClearButton({ onClear }) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className="btn btn--bad clear"
      onClick={() => {
        if (armed) { onClear(); setArmed(false); } else { setArmed(true); setTimeout(() => setArmed(false), 3000); }
      }}
    >
      {armed ? 'Bấm lần nữa để xóa hết' : 'Xóa hết hàng đợi'}
    </button>
  );
}

function HistoryTab({ history, onAdd }) {
  if (!history.length) return <div className="tab"><p className="note">Chưa hát bài nào.</p></div>;
  return (
    <div className="tab">
      <ul className="list">
        {history.map((s, i) => (
          <li key={`${s.uid}-${i}`} className="item">
            <Thumb videoId={s.videoId} />
            <div className="item__text">
              <span className="item__title">{s.title}</span>
              <span className="item__sub">Người chọn: {s.addedBy || 'Khách'}</span>
            </div>
            <div className="item__acts">
              <button type="button" className="btn btn--sm" onClick={() => onAdd(s.videoId, false)}>＋ Hát lại</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
