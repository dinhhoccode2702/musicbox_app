async function request(path, options) {
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw Object.assign(new Error('Không kết nối được máy chủ, kiểm tra mạng rồi thử lại'), { code: 'offline' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Lỗi ${res.status}`), { code: data.code, status: res.status });
  return data;
}

export const api = {
  createRoom: () => request('/api/rooms', { method: 'POST' }),
  room: (code) => request(`/api/rooms/${encodeURIComponent(code)}`),
  search: (q, room) => request(`/api/search?q=${encodeURIComponent(q)}&room=${encodeURIComponent(room)}`),
};
