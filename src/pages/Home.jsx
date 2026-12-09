import { useState } from 'react';
import { api } from '../lib/api.js';
import { navigate } from '../lib/router.js';
import { storage } from '../lib/storage.js';

export default function Home() {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const lastRoom = storage.lastHostRoom();
  const canResume = lastRoom && storage.hostToken(lastRoom);

  const create = async () => {
    setCreating(true);
    setError('');
    try {
      const room = await api.createRoom();
      storage.setHostToken(room.code, room.hostToken);
      storage.setLastHostRoom(room.code);
      navigate(`/r/${room.code}/tv`);
    } catch (err) {
      setError(err.message);
      setCreating(false);
    }
  };

  const join = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{6}$/.test(c)) {
      setCodeError('Mã phòng gồm 6 ký tự, ví dụ K7QX2M');
      return;
    }
    navigate(`/r/${c}`);
  };

  return (
    <main className="home">
      <section className="hero">
        <h1 className="hero__title">Music<b>box</b></h1>
        <p className="hero__lead">Hát karaoke cùng nhau: một màn hình phát nhạc, mọi người quét mã QR để chọn bài và xếp hàng đợi chung.</p>
      </section>

      <div className="cards">
        <section className="card">
          <h2>Tạo phòng hát</h2>
          <p className="muted">Dùng thiết bị này làm máy phát: TV, laptop nối loa, hoặc điện thoại đang nối loa Bluetooth.</p>
          <button type="button" className="btn btn--pri btn--lg" onClick={create} disabled={creating}>
            {creating ? 'Đang tạo phòng… (lần đầu có thể mất tới 1 phút)' : 'Tạo phòng'}
          </button>
          {error && <p className="error">{error}</p>}
          {canResume && (
            <button type="button" className="btn btn--ghost" onClick={() => navigate(`/r/${lastRoom}/tv`)}>
              Mở lại phòng {lastRoom} (máy phát)
            </button>
          )}
        </section>

        <section className="card">
          <h2>Vào phòng</h2>
          <p className="muted">Quét mã QR trên màn hình máy phát, hoặc nhập mã phòng.</p>
          <form className="row" onSubmit={join}>
            <input
              value={code}
              onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeError(''); }}
              placeholder="Mã phòng"
              aria-label="Mã phòng"
              maxLength={8}
              autoCapitalize="characters"
              autoComplete="off"
              className="code-input"
            />
            <button className="btn btn--pri">Vào</button>
          </form>
          {codeError && <p className="error">{codeError}</p>}
        </section>
      </div>

      <section className="steps">
        <h2>Cách dùng</h2>
        <ol>
          <li><b>Máy phát</b> bấm "Tạo phòng". Màn hình hiện video và mã QR.</li>
          <li><b>Mọi người</b> quét mã QR bằng camera điện thoại, nhập tên, rồi tìm bài và bấm "Thêm".</li>
          <li>Bài tự phát lần lượt. Ai cũng xem được hàng đợi, đổi thứ tự, bấm qua bài.</li>
        </ol>
        <p className="muted small">Muốn mở nhanh như app: trên điện thoại chọn Chia sẻ (iPhone) hoặc menu ⋮ (Android) → "Thêm vào màn hình chính".</p>
      </section>
    </main>
  );
}
