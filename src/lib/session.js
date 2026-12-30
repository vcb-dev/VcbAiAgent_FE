/** Có request bị 401: nhờ AuthContext hỏi lại /auth/me. Chỉ khi phiên hết thật mới về trang đăng nhập. */
const EVENT = "vcb-session-check";

export function reportUnauthorized() {
  window.dispatchEvent(new Event(EVENT));
}

export function onUnauthorized(fn) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
