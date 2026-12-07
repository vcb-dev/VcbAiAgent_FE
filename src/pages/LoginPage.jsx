import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { canAccess } from "../features/auth/access";
import { useAuth } from "../features/auth/AuthContext";
import logo from "../../logo-mark.png";

function nextPath(value) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/studio";
}
function landingPath(user, next) {
  const sec = next.split("/").filter(Boolean)[0] || "studio";
  return canAccess(user, sec) ? next : "/studio";
}

export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const next = nextPath(params.get("next"));

  if (auth.status === "loading") return <div className="auth-splash">Đang kiểm tra phiên…</div>;
  if (auth.status === "ready") return <Navigate to={landingPath(auth.user, next)} replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || data.detail || "Đăng nhập thất bại");
      auth.setUser(data.user);
      navigate(landingPath(data.user, next), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <img src={logo} alt="" width="28" height="28" />
          VCB Video Agent
        </div>
        <p className="auth-sub">Đăng nhập để vào studio</p>
        {auth.status === "error" ? <div className="auth-error">Không kết nối được máy chủ.</div> : null}
        {error ? <div className="auth-error">{error}</div> : null}
        <label className="auth-field">
          <span>Email</span>
          <input type="email" name="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label className="auth-field">
          <span>Mật khẩu</span>
          <input type="password" name="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
    </div>
  );
}
