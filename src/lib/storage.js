// localStorage có thể bị tắt hoặc báo lỗi (chế độ riêng tư): luôn bọc try/catch.
function read(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* bỏ qua */
  }
}

const HOSTS = 'mb_hosts';
const SNAPS = 'mb_snapshots';

// Giữ tối đa n phòng gần nhất.
function putLimited(key, code, value, n = 5) {
  const map = read(key, {});
  delete map[code];
  map[code] = value;
  const codes = Object.keys(map);
  while (codes.length > n) delete map[codes.shift()];
  write(key, map);
}

export const storage = {
  name: () => read('mb_name', ''),
  setName: (name) => write('mb_name', name),

  hostToken: (code) => read(HOSTS, {})[code] ?? null,
  setHostToken: (code, token) => putLimited(HOSTS, code, token),

  snapshot: (code) => read(SNAPS, {})[code] ?? null,
  setSnapshot: (code, snap) => putLimited(SNAPS, code, snap),

  lastHostRoom: () => read('mb_last_host', null),
  setLastHostRoom: (code) => write('mb_last_host', code),
};
