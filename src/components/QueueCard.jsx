import { useEffect, useRef, useState } from 'react';
import { ThumbBox, useLiveSeconds } from './common.jsx';

// Khung hàng đợi: bài đang hát ở đầu, các bài tiếp theo kéo thả được bằng tay nắm ≡,
// mỗi bài có nút "Ưu tiên" (đưa lên hát tiếp theo) và "Xóa" (có "Hoàn tác"),
// chạm vào tên bài để hiện "Hát ngay".
export default function QueueCard({ nowPlaying, paused, queue, progress, send, toast, title = 'Hàng đợi' }) {
  const [order, setOrder] = useState(null); // thứ tự tạm sau khi thả, chờ server xác nhận
  const [open, setOpen] = useState(null);   // uid đang mở hàng nút phụ
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const listRef = useRef(null);
  const live = useLiveSeconds(progress, nowPlaying?.uid);

  useEffect(() => { setOrder(null); }, [queue]);

  const byUid = new Map(queue.map((s) => [s.uid, s]));
  const items = order ? order.map((uid) => byUid.get(uid)).filter(Boolean) : queue;

  // Tổng thời gian còn lại: phần còn lại của bài đang hát + các bài trong hàng đợi (nếu biết hết thời lượng).
  const curDur = nowPlaying ? (nowPlaying.durationSec || live?.duration || 0) : 0;
  const curLeft = nowPlaying ? Math.max(0, curDur - (live?.sec || 0)) : 0;
  const allKnown = (!nowPlaying || curDur > 0) && items.every((s) => s.durationSec);
  const totalMin = Math.round((curLeft + items.reduce((n, s) => n + (s.durationSec || 0), 0)) / 60);

  const run = async (event, data, failText) => {
    const res = await send(event, data);
    if (!res.ok) toast(res.error || failText);
    return res;
  };

  const move = async (uid, from, to) => {
    if (from === to) return;
    const next = items.map((s) => s.uid);
    next.splice(to, 0, next.splice(from, 1)[0]);
    setOrder(next);
    const res = await run('queue:move', { uid, toIndex: to }, 'Không đổi được thứ tự');
    if (!res.ok) setOrder(null);
    return res;
  };

  const prioritize = async (song, index) => {
    setOpen(null);
    const res = await move(song.uid, index, 0);
    if (res?.ok) toast(`Ưu tiên: "${song.title.length > 42 ? `${song.title.slice(0, 40).trim()}…` : song.title}" sẽ hát tiếp theo`);
  };

  const remove = async (song) => {
    setOpen(null);
    const res = await run('queue:remove', { uid: song.uid }, 'Không xóa được bài');
    if (!res.ok) return;
    const name = song.title.length > 42 ? `${song.title.slice(0, 40).trim()}…` : song.title;
    toast(`Đã xóa "${name}"`, {
      label: 'Hoàn tác',
      onClick: () => run('queue:undoRemove', { uid: song.uid }, 'Không hoàn tác được'),
    });
  };

  // ---- Kéo thả bằng chuột hoặc ngón tay (pointer events) ----
  const startDrag = (e, index) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const rows = [...listRef.current.children];
    const rects = rows.map((row) => {
      const b = row.getBoundingClientRect();
      return { top: b.top, height: b.height };
    });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const d = { uid: items[index].uid, from: index, to: index, startY: e.clientY, dy: 0, rects };
    dragRef.current = d;
    setDrag(d);
    setOpen(null);
  };

  const moveDrag = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dy = e.clientY - d.startY;
    const me = d.rects[d.from];
    const center = me.top + me.height / 2 + dy;
    let to = 0;
    d.rects.forEach((r, i) => {
      if (i !== d.from && r.top + r.height / 2 < center) to++;
    });
    const nd = { ...d, dy, to };
    dragRef.current = nd;
    setDrag(nd);
  };

  const endDrag = () => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setDrag(null);
    move(d.uid, d.from, d.to);
  };

  // Bàn phím / remote TV: phím mũi tên lên xuống trên tay nắm để đổi chỗ.
  const keyMove = (e, index) => {
    if (e.key === 'ArrowUp' && index > 0) { e.preventDefault(); move(items[index].uid, index, index - 1); }
    if (e.key === 'ArrowDown' && index < items.length - 1) { e.preventDefault(); move(items[index].uid, index, index + 1); }
  };

  const shiftFor = (i) => {
    if (!drag) return undefined;
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)` };
    const h = drag.rects[drag.from].height;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return { transform: `translateY(${-h}px)` };
    if (drag.from > drag.to && i >= drag.to && i < drag.from) return { transform: `translateY(${h}px)` };
    return undefined;
  };

  return (
    <div className="qcard">
      <div className="qhead">
        <h3>{title} ({items.length})</h3>
        {(nowPlaying || items.length > 0) && allKnown && totalMin > 0 ? (
          <span>còn khoảng {totalMin} phút</span>
        ) : null}
      </div>

      {nowPlaying ? (
        <div className="q-row q-row--now">
          <ThumbBox videoId={nowPlaying.videoId} durationSec={nowPlaying.durationSec} />
          <div className="q-text">
            <span className="q-title">{nowPlaying.title}</span>
            <span className="q-sub q-sub--now">
              <span className={`eq${paused ? ' eq--paused' : ''}`} aria-hidden="true"><i /><i /><i /></span>
              {paused ? 'Tạm dừng' : 'Đang hát'} · {nowPlaying.addedBy || 'Khách'}
            </span>
          </div>
        </div>
      ) : (
        <p className="note">Chưa có bài đang hát.</p>
      )}

      {items.length === 0 ? (
        <p className="note">Chưa có bài tiếp theo. Qua phần "Tìm bài" để thêm bài.</p>
      ) : (
        <ol className={`q${drag ? ' q--dragging' : ''}`} ref={listRef}>
          {items.map((s, i) => (
            <li key={s.uid} className={`q-item${drag?.uid === s.uid ? ' q-item--drag' : ''}`} style={shiftFor(i)}>
              <div className="q-row">
                <button
                  type="button"
                  className="q-handle"
                  aria-label={`Kéo để đổi thứ tự: ${s.title}. Hoặc dùng phím mũi tên lên xuống.`}
                  onPointerDown={(e) => startDrag(e, i)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onKeyDown={(e) => keyMove(e, i)}
                >
                  <span aria-hidden="true">≡</span>
                </button>
                <ThumbBox videoId={s.videoId} durationSec={s.durationSec} />
                <button
                  type="button"
                  className="q-text"
                  aria-expanded={open === s.uid}
                  onClick={() => setOpen(open === s.uid ? null : s.uid)}
                >
                  <span className="q-title">{s.title}</span>
                  <span className={`q-sub${i === 0 ? ' q-sub--next' : ''}`}>
                    {i === 0 ? 'Tiếp theo' : `#${i + 1}`} · {s.addedBy || 'Khách'}
                  </span>
                </button>
                <div className="q-btns">
                  <button
                    type="button"
                    className="q-icon q-icon--pri"
                    title="Ưu tiên: hát ngay sau bài đang hát"
                    aria-label={`Ưu tiên ${s.title}: hát ngay sau bài đang hát`}
                    disabled={i === 0}
                    onClick={() => prioritize(s, i)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12M12 20V9M7 13l5-5 5 5" /></svg>
                  </button>
                  <button
                    type="button"
                    className="q-icon q-icon--del"
                    title="Xóa khỏi hàng đợi"
                    aria-label={`Xóa ${s.title} khỏi hàng đợi`}
                    onClick={() => remove(s)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
              </div>
              {open === s.uid && (
                <div className="q-actions">
                  <button type="button" className="btn btn--sm btn--pri" onClick={() => { setOpen(null); run('queue:playNow', { uid: s.uid }, 'Không thực hiện được'); }}>▶ Hát ngay</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
