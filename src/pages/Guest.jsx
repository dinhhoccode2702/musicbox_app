import { useState } from 'react';
import { useRoom } from '../lib/useRoom.js';
import { storage } from '../lib/storage.js';
import RoomPanel from '../components/RoomPanel.jsx';
import { NowPlaying, RoomHeader, ShareButton, StatusBanner, useToast } from '../components/common.jsx';

export default function Guest({ code }) {
  const [name, setName] = useState(() => storage.name());
  const [editing, setEditing] = useState(!name);

  if (editing) {
    return (
      <NameForm
        code={code}
        initial={name}
        onDone={(n) => {
          storage.setName(n);
          setName(n);
          setEditing(false);
        }}
      />
    );
  }
  return <GuestRoom code={code} name={name} onRename={() => setEditing(true)} />;
}

function NameForm({ code, initial, onDone }) {
  const [value, setValue] = useState(initial || '');
  const [error, setError] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const n = value.trim().replace(/\s+/g, ' ');
    if (!n) {
      setError('Nhập tên để mọi người biết ai chọn bài nhé');
      return;
    }
    onDone(n.slice(0, 30));
  };
  return (
    <main className="home">
      <section className="card card--narrow">
        <h1 className="card__title">Vào phòng {code}</h1>
        <form onSubmit={submit} className="stack">
          <label htmlFor="name">Tên của bạn</label>
          <input id="name" value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} maxLength={30} placeholder="Ví dụ: Minh" autoFocus autoComplete="nickname" />
          {error && <p className="error">{error}</p>}
          <button className="btn btn--pri btn--lg">Vào phòng</button>
        </form>
      </section>
    </main>
  );
}

function GuestRoom({ code, name, onRename }) {
  const [toastEl, toast] = useToast();
  const { state, status, error, progress, send } = useRoom({ code, role: 'guest', name, onNotice: toast });
  const np = state?.nowPlaying ?? null;

  const act = async (event, data) => {
    const res = await send(event, data);
    if (!res.ok) toast(res.error || 'Không thực hiện được');
  };

  return (
    <div className="page">
      <RoomHeader
        code={code}
        members={state?.members}
        connected={status === 'joined'}
        right={(
          <div className="topbar__acts">
            <ShareButton code={code} toast={toast} className="btn btn--sm btn--share" />
            <button type="button" className="btn btn--ghost btn--sm" onClick={onRename}>{name} ✎</button>
          </div>
        )}
      />
      <main className="guest">
        <StatusBanner status={status} error={error} playerOnline={state?.playerOnline} role="guest" />
        <NowPlaying
          song={np}
          paused={state?.paused}
          progress={progress}
          onSkip={() => np && act('player:skip', { uid: np.uid })}
          onTogglePause={() => act('player:togglePause')}
          onRestart={() => act('player:restart')}
        />
        <RoomPanel code={code} state={state} send={send} toast={toast} progress={progress} />
      </main>
      {toastEl}
    </div>
  );
}
