import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { onUnauthorized } from "../../lib/session.js";

const AuthContext = createContext(null);
const AUTH_CACHE = "vcb-auth-user-v1";
const RECHECK_MS = 30000;   // phiên còn mà API vẫn 401 (khoá dịch vụ ngoài hỏng): không hỏi lại liên tục

function readCachedUser() {
  try {
    const raw = sessionStorage.getItem(AUTH_CACHE);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeCachedUser(user) {
  try {
    if (user) sessionStorage.setItem(AUTH_CACHE, JSON.stringify(user));
    else sessionStorage.removeItem(AUTH_CACHE);
  } catch { /* ignore */ }
}

export function AuthProvider({ children }) {
  const [state, setState] = useState(() => {
    const cached = readCachedUser();
    return cached ? { status: "ready", user: cached } : { status: "loading", user: null };
  });

  const refresh = async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch("/api/v1/auth/me", { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.status === 401) {
          writeCachedUser(null);
          setState({ status: "anonymous", user: null });
          return null;
        }
        if (!res.ok) throw new Error("Máy chủ chưa phản hồi");
        const user = await res.json();
        writeCachedUser(user);
        setState({ status: "ready", user });
        return user;
      } catch {
        clearTimeout(timer);
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        if (!readCachedUser()) setState({ status: "error", user: null });
        return null;
      }
    }
    return null;
  };

  useEffect(() => {
    refresh();
    let last = 0;
    let busy = false;
    return onUnauthorized(async () => {
      if (busy || Date.now() - last < RECHECK_MS) return;
      busy = true;
      try { if (await refresh()) last = Date.now(); } finally { busy = false; }
    });
  }, []);

  const value = useMemo(() => ({
    ...state,
    refresh,
    setUser(user) {
      writeCachedUser(user);
      setState({ status: "ready", user });
    },
    clear() {
      writeCachedUser(null);
      setState({ status: "anonymous", user: null });
    },
  }), [state]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
