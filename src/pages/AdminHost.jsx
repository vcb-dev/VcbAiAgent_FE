import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import { api, esc, toast } from "../legacy/admin/admin-api.js";
import { refreshRailBadges } from "../legacy/shell.js";

const SCREENS = {
  "video-projects": () => import("../legacy/admin/screen-video-projects.js"),
  content: () => import("../legacy/admin/screen-content.js"),
  footage: () => import("../legacy/admin/screen-footage.js?sku"),
  jobs: () => import("../legacy/admin/screen-jobs.js?music"),
  review: () => import("../legacy/admin/screen-review.js"),
  exports: () => import("../legacy/admin/screen-exports.js"),
  social: () => import("../legacy/admin/screen-social.js"),
  workflow: () => import("../legacy/admin/screen-workflow.js?blk-edit"),
  fx: () => import("../legacy/admin/screen-fx.js?fill"),
  rules: () => import("../legacy/admin/screen-rules.js"),
  ai: () => import("../legacy/admin/screen-ai.js?blk-ico"),
  more: () => import("../legacy/admin/screen-more.js"),
  inventory: () => import("../legacy/admin/screen-inventory.js"),
  research: () => import("../legacy/admin/screen-research.js"),
};
const ALIAS = { g2: "review" };
const same = (a, b) => a.length === b.length && a.every((item, index) => item === b[index]);

const CHUNK_RELOAD = "vcb-chunk-reload";
function staleChunk(err) {
  return /dynamically imported module|module script failed/i.test(String(err?.message || err || ""));
}
function reloadOnceForChunk(err) {
  if (!staleChunk(err)) return false;
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD) === "1") return false;
    sessionStorage.setItem(CHUNK_RELOAD, "1");
  } catch { return false; }
  location.reload();
  return true;
}

const boot = { current: null, inflight: null };
const BOOT_KEY = "vcb-boot-v1";
const EMPTY_BOOT = { library: [], products: [], templates: [], samples: [], clip_count: 0, music: [], emotions: {}, settings_defaults: {} };
const NEEDS_BOOT = new Set(["fx", "inventory", "research", "ai"]);

function readBootCache() {
  try {
    const raw = sessionStorage.getItem(BOOT_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && Date.now() - (obj.at || 0) < 5 * 60 * 1000 && obj.data) return obj.data;
  } catch { /* ignore */ }
  return null;
}
function writeBootCache(data) {
  try { sessionStorage.setItem(BOOT_KEY, JSON.stringify({ at: Date.now(), data })); } catch { /* quota */ }
}

async function ensureBoot() {
  if (boot.current) return boot.current;
  const cached = readBootCache();
  if (cached) {
    boot.current = cached;
    if (!boot.inflight) {
      boot.inflight = api.bootstrap(true).then((fresh) => {
        boot.current = fresh;
        writeBootCache(fresh);
        return fresh;
      }).catch(() => boot.current).finally(() => { boot.inflight = null; });
    }
    return boot.current;
  }
  if (!boot.inflight) {
    boot.inflight = (async () => {
      let last = null;
      for (let i = 0; i < 3; i++) {
        try {
          boot.current = await api.bootstrap(true);
          writeBootCache(boot.current);
          return boot.current;
        } catch (err) {
          last = err;
          await new Promise((r) => setTimeout(r, 500 * (i + 1)));
        }
      }
      boot.current = { ...EMPTY_BOOT };
      toast(last?.message || "AI chậm — mở màn hình trước, dữ liệu sẽ nạp sau.", true);
      return boot.current;
    })().finally(() => { boot.inflight = null; });
  }
  return boot.inflight;
}

async function openScreen(view, bar, state, pathname, user) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "social" && parts[1] === "connect") {
    const rest = parts.slice(2).map(encodeURIComponent).join("/");
    location.replace(`#/ai/connect${rest ? `/${rest}` : ""}`);
    return;
  }
  const name = ALIAS[parts[0]] || parts[0] || "content";
  const key = SCREENS[name] ? name : "content";
  const params = parts.slice(1).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const cached = state.alive.get(key);
  if (cached) {
    let ok = same(cached.params, params);
    if (!ok && cached.update) {
      try { ok = !!(await cached.update(params)); } catch (err) { toast(err.message, true); return; }
      if (ok) cached.params = params;
    }
    if (ok) {
      state.seq += 1;
      bar.classList.remove("on");
      const wasHidden = state.curKey !== key;
      showStage(view, state, key);
      if (wasHidden && cached.show) Promise.resolve().then(cached.show).catch(() => {});
      return;
    }
  }
  const my = ++state.seq;
  const slow = setTimeout(() => bar.classList.add("on"), 120);
  const stage = document.createElement("div");
  stage.style.display = "none";
  const entry = { stage, params, cleanup: null, update: null, show: null, scroll: 0 };
  let swapped = false;
  const swap = () => {
    if (my !== state.seq || swapped) return;
    swapped = true;
    const old = state.alive.get(key);
    if (old && old !== entry) { old.cleanup?.(); old.stage.remove(); }
    state.alive.set(key, entry);
    view.append(stage);
    entry.scroll = 0;
    showStage(view, state, key);
  };
  stage.innerHTML = `<div class="page"><p class="muted pad">Đang tải…</p></div>`;
  const late = setTimeout(swap, 400);
  try {
    if (!boot.current && NEEDS_BOOT.has(key)) await ensureBoot();
    const mod = await SCREENS[key]();
    try { sessionStorage.removeItem(CHUNK_RELOAD); } catch { /* ignore */ }
    await mod.render(stage, {
      boot: boot.current || { ...EMPTY_BOOT },
      user,
      params,
      refreshBadges: refreshRailBadges,
      setCleanup: (fn) => { entry.cleanup = fn; },
      setUpdate: (fn) => { entry.update = fn; },
      setShow: (fn) => { entry.show = fn; },
    });
    if (!boot.current) setTimeout(() => { ensureBoot().catch(() => {}); }, 1500);
  } catch (err) {
    if (reloadOnceForChunk(err)) return;
    stage.innerHTML = `<div class="page"><div class="box pad"><h2>Không tải được màn hình</h2><p class="muted">${esc(err.message)}</p><button type="button" class="btn pri" data-host-retry>Thử lại</button></div></div>`;
    stage.querySelector("[data-host-retry]")?.addEventListener("click", () => {
      if (staleChunk(err)) { location.reload(); return; }
      state.alive.delete(key);
      stage.remove();
      openScreen(view, bar, state, pathname, user).catch((e) => toast(e.message, true));
    });
  }
  clearTimeout(slow);
  clearTimeout(late);
  if (my === state.seq) { swap(); bar.classList.remove("on"); }
  else if (!swapped) entry.cleanup?.();
}

function showStage(view, state, key) {
  const prev = state.curKey && state.alive.get(state.curKey);
  if (prev && state.curKey !== key) {
    prev.scroll = window.scrollY;
    prev.stage.querySelectorAll("video, audio").forEach((media) => media.pause());
    prev.stage.style.display = "none";
  }
  const entry = state.alive.get(key);
  if (!entry.stage.isConnected) view.append(entry.stage);
  entry.stage.style.display = "contents";
  state.curKey = key;
  window.scrollTo(0, entry.scroll || 0);
  view.focus({ preventScroll: true });
}

export default function AdminHost() {
  const { pathname } = useLocation();
  const auth = useAuth();
  const viewRef = useRef(null);
  const barRef = useRef(null);
  const state = useRef({ seq: 0, curKey: null, alive: new Map() });

  useEffect(() => {
    const go = () => Object.values(SCREENS).forEach((load) => load().catch(() => {}));
    const t = setTimeout(() => {
      if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 4000 });
      else go();
    }, 5000);
    return () => clearTimeout(t);
  }, []);

  // Rời khu quản trị hẳn (hết phiên, đăng xuất): dừng timer của mọi màn đang giữ
  useEffect(() => {
    const { alive } = state.current;
    return () => {
      alive.forEach((entry) => { try { entry.cleanup?.(); } catch { /* màn chưa dựng xong */ } });
      alive.clear();
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    const bar = barRef.current;
    if (!view || !bar) return undefined;
    const name = pathname.split("/").filter(Boolean)[0] || "";
    if (!name || name === "studio") return undefined;
    let cancel = false;
    openScreen(view, bar, state.current, pathname, auth.user).catch((err) => {
      if (!cancel) toast(`Lỗi khởi động: ${err.message}`, true);
    });
    return () => { cancel = true; };
  }, [pathname, auth.user]);

  return (
    <>
      <div ref={barRef} className="route-bar" />
      <main className="main" id="view" tabIndex={-1} ref={viewRef} />
    </>
  );
}
