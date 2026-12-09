// Ba trang: "/" (trang chủ), "/r/ABC123" (khách), "/r/ABC123/tv" (máy phát).
export function parseRoute(pathname) {
  const m = pathname.match(/^\/r\/([A-Za-z0-9]{6})(\/tv)?\/?$/);
  if (m) return { page: m[2] ? 'player' : 'guest', code: m[1].toUpperCase() };
  return { page: 'home' };
}

export function navigate(to) {
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export const guestLink = (code) => `${window.location.origin}/r/${code}`;
export const playerLink = (code, hostToken) => `${window.location.origin}/r/${code}/tv#host=${hostToken}`;
