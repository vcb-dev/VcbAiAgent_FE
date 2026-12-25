// Player pane: custom transport bar (play/pause, timecode, fullscreen), render overlays, seek requests.
import { actions, store } from "./editor-store.js";
import { esc, media } from "./format-helpers.js";
import { syncSubDrag } from "./sub-drag.js";
import { updatePlayhead } from "./timeline-view.js";

const $ = (id) => document.getElementById(id);
const tc = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
let loadedUrl = "";
let loadedJob = "";

export function initPlayer(signal) {
  loadedUrl = "";
  loadedJob = "";
  clearInterval(barTimer);
  signal?.addEventListener("abort", () => clearInterval(barTimer), { once: true });
  const v = $("player");
  const sync = () => {
    const t = v.currentTime || 0;
    $("timecode").textContent = `${tc(t)} / ${tc(v.duration || store.job?.timeline.duration || 0)}`;
    $("play-btn").textContent = v.paused ? "▶" : "❚❚";
    // Source preview uses the clip's own seconds. The timeline line stays on the shot that was clicked.
    if (!v.dataset.slipSrc) updatePlayhead(t);
    syncSubDrag();                              // dòng phụ đề trên preview bám câu đang phát và vị trí đã kéo
  };
  ["timeupdate", "play", "pause", "loadedmetadata", "emptied"].forEach((ev) => v.addEventListener(ev, sync));
  $("play-btn").addEventListener("click", () => togglePlay());
  $("fullscreen-btn").addEventListener("click", () => v.requestFullscreen?.());
  document.addEventListener("keydown", (e) => {
    if (["TEXTAREA", "INPUT", "SELECT"].includes(e.target.tagName)) return;
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    if ((e.metaKey || e.ctrlKey) && e.key === "z" && store.job?.history?.length && !store.busy) { e.preventDefault(); actions.undo(); }
  }, signal ? { signal } : undefined);
}

function cutSrc() {
  const r = store.job?.render;
  if (r?.status !== "done" || !r.url) return "";
  return `${media(r.url)}?r=${r.revision}`;
}

/** The big player always plays the finished cut (picture + voice + music), never a silent source preview. */
function togglePlay() {
  const v = $("player");
  if (!v) return;
  if (!v.paused && !v.ended) { v.pause(); return; }
  const start = () => {
    if (v.ended || (v.duration && v.currentTime >= v.duration - 0.08)) v.currentTime = 0;
    v.play().catch(() => {});
  };
  if (v.dataset.slipSrc) {
    const at = Number(v.dataset.slipAt || 0);
    delete v.dataset.slipSrc;
    delete v.dataset.slipAt;
    const back = cutSrc();
    if (back) {
      v.src = back;
      v.addEventListener("loadedmetadata", () => {
        v.currentTime = Math.min(Math.max(at, 0), Math.max((v.duration || at) - 0.05, 0));
        v.play().catch(() => {});
      }, { once: true });
      return;
    }
  }
  start();
}

let barTimer = 0;
/** Render progress (estimated from the expected render time of this video), refreshed twice a second. */
function tickBar(r) {
  clearInterval(barTimer);
  if (r?.status !== "rendering" || !r.started) return;
  const upd = () => {
    const bar = $("ov-bar"), eta = $("ov-eta");
    if (!bar) return;
    const el = Math.max(0, Date.now() / 1000 + (store.clockSkew || 0) - r.started), tot = Math.max(r.eta || 30, 4);
    if (r.queued && el > 2) {                       // chỉ báo khi chờ thật, không nháy lúc server rảnh
      bar.style.width = "0%";
      if (eta) eta.textContent = `Đang chờ tới lượt · server đang dựng video khác (${Math.round(el)} giây)`;
      return;
    }
    const pct = Math.min(95, (el / tot) * 95);
    bar.style.width = `${pct}%`;
    if (eta) eta.textContent = el < tot ? `${Math.round(pct)}% · còn khoảng ${Math.max(1, Math.round(tot - el))} giây` : `${Math.round(pct)}% · sắp xong…`;
  };
  upd();
  barTimer = setInterval(upd, 500);
}

export function renderPlayer(s) {
  const v = $("player"), r = s.job?.render;
  $("empty-state").classList.toggle("hidden", !!s.job || !!s.busy);
  const overlay = $("render-overlay");
  const busyText = s.busy || (r?.status === "rendering" ? `Đang dựng video (bản ${r.revision})…` : "");
  overlay.classList.toggle("hidden", !busyText && r?.status !== "error");
  const html = r?.status === "error" ? `<div class="ov-err">Lỗi render: ${esc(r.error || "")}</div>`
    : `<div class="ov-work"><span class="vbot"></span><div class="ov-t">${esc(`${busyText}…`.replace("……", "…"))}</div>
       ${r?.status === "rendering" ? `<div class="vprog ov-p"><i id="ov-bar"></i></div><small id="ov-eta"></small>` : ""}</div>`;
  if (overlay.dataset.html !== html) { overlay.innerHTML = html; overlay.dataset.html = html; }
  tickBar(r);
  const cut = r?.status === "done" ? `${r.url}#${r.revision}` : "";
  const otherJob = (s.job?.id || "") !== loadedJob;
  if (otherJob) {
    loadedJob = s.job?.id || "";
    // A new build (or another project) has no finished cut yet: drop the last job's video. It used to stay in the
    // player, so play ran an old video while this one was still being voiced (11/12/2026).
    if (!cut && (v.getAttribute("src") || v.dataset.slipSrc)) {
      v.pause();
      delete v.dataset.slipSrc;
      delete v.dataset.slipAt;
      v.removeAttribute("src");
      v.removeAttribute("poster");
      v.load();
      loadedUrl = "";
    }
  }
  if (cut && cut !== loadedUrl) {
    loadedUrl = cut;
    const resume = v.dataset.slipAt;
    delete v.dataset.slipSrc;
    delete v.dataset.slipAt;
    const t = otherJob ? 0 : resume != null && resume !== "" ? Number(resume) : v.currentTime;
    v.poster = media(r.poster || "");
    v.src = `${media(r.url)}?r=${r.revision}`;
    v.addEventListener("loadedmetadata", () => { v.currentTime = Math.min(t, v.duration || t); }, { once: true });
  }
  if (s.seekTo != null && r?.status === "done") {
    const to = s.seekTo + 0.05;
    if (v.dataset.slipSrc) {
      // Đang xem SOURCE (vừa kéo ngang chọn giây): bấm chọn 1 shot = quay lại bản cut rồi tua tới shot đó.
      // Trước đây slipSrc còn set thì seek bị bỏ qua → preview đứng im ở source, chỉ có vạch timeline nhảy.
      delete v.dataset.slipSrc;
      delete v.dataset.slipAt;
      const back = cutSrc();
      if (back) {
        v.pause();
        v.src = back;
        v.addEventListener("loadedmetadata", () => {
          v.currentTime = Math.min(to, Math.max((v.duration || to) - 0.05, 0));
        }, { once: true });
      }
    } else {
      if (!v.paused) v.pause();
      if (Math.abs((v.currentTime || 0) - to) > 0.08) v.currentTime = to;
    }
    updatePlayhead(s.seekTo);
    s.seekTo = null;
  }
  $("render-meta").textContent = r?.status === "done" ? `bản ${r.revision} · ${r.quality === "preview" ? "nháp" : "HD"}` : "";
  syncSubDrag();                                // hiện dòng phụ đề kéo được khi đã có bản xem
}
