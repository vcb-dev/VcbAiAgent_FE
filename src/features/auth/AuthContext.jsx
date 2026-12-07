import { createContext, useContext, useEffect, useMemo, useState } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: "loading", user: null });

  const refresh = async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch("/api/v1/auth/me", { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.status === 401) {
          setState({ status: "anonymous", user: null });
          return null;
        }
        if (!res.ok) throw new Error("Máy chủ chưa phản hồi");
        const user = await res.json();
        setState({ status: "ready", user });
        return user;
      } catch {
        clearTimeout(timer);
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        setState({ status: "error", user: null });
        return null;
      }
    }
    return null;
  };

  useEffect(() => {
    refresh();
  }, []);

  const value = useMemo(() => ({
    ...state,
    refresh,
    setUser(user) {
      setState({ status: "ready", user });
    },
    clear() {
      setState({ status: "anonymous", user: null });
    },
  }), [state]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
