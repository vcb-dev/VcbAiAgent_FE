// Player pane: custom transport bar (play/pause, timecode, fullscreen), render overlays, seek requests.
import { actions, store } from "./editor-store.js";
import { esc, media } from "./format-helpers.js";
import { freeze, isLive, resetLive, setBase, snapshot, syncLive } from "./live-cut.js";
import { syncSubDrag } from "./sub-drag.js";
import { updatePlayhead } from "./timeline-view.js";

const $ = (id) => document.getElementById(id);
const tc = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
let loadedUrl = "";
let loadedJob = "";
let blobUrl = "";
const BLOB_MAX = 30e6;                             // bản nháp ~5 MB; file lớn hơn (HD) cứ phát thẳng qua mạng

/** Tải cả bản nháp về máy: tua tới đâu hình hiện ngay tới đó, không phải hỏi server từng khúc. null = cứ dùng link. */
async function fetchCut(url) {
  const ac = new AbortController();
  try {
    const res = await fetch(url, { credentials: "same-origin", signal: ac.signal });
    if (!res.ok || Number(res.headers.get("content-length") || 0) > BLOB_MAX) { ac.abort(); return null; }
    const blob = await res.blob();
    return blob.size && blob.size <= BLOB_MAX ? URL.createObjectURL(blob) : null;
  } catch { return null; }
}

/** Đưa file vào player, đứng đúng giây t, hình cũ che cho tới khi hình mới hiện. */
function putSrc(v, src, t) {
  const show = freeze();
  const old = blobUrl;
  blobUrl = src.startsWith("blob:") ? src : "";
  v.src = src;
  v.addEventListener("loadedmetadata", () => {
    const to = Math.min(t, Math.max((v.duration || t) - 0.05, 0));
    if (to > 0) { v.addEventListener("seeked", show, { once: true }); v.currentTime = to; }
    else v.addEventListener("loadeddata", show, { once: true });
  }, { once: true });
  setTimeout(show, 4000);
  if (old) URL.revokeObjectURL(old);
}

export function initPlayer(signal) {
  loadedUrl = "";
  loadedJob = "";
  resetLive();
  clearInterval(barTimer);
  signal?.addEventListener("abort", () => {
    clearInterval(barTimer);
    resetLive();
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = ""; }
  }, { once: true });
  const v = $("player");
  const sync = () => {
    const t = v.currentTime || 0;
    $("timecode").textContent = `${tc(t)} / ${tc(v.duration || store.job?.timeline.duration || 0)}`;
    $("play-btn").textContent = v.paused ? "▶" : "❚❚";
    updatePlayhead(t);
    syncSubDrag();                              // dòng phụ đề trên preview bám câu đang phát và vị trí đã kéo
    syncLive();                                 // cảnh vừa sửa: phủ clip gốc đúng giây đang phát
  };
  ["timeupdate", "play", "pause", "seeking", "loadedmetadata", "emptied"].forEach((ev) => v.addEventListener(ev, sync));
  ["pause", "ended"].forEach((ev) => v.addEventListener(ev, () => { if (waiting) renderPlayer(store); }));
  $("play-btn").addEventListener("click", () => togglePlay());
  $("fullscreen-btn").addEventListener("click", () => v.requestFullscreen?.());
  document.addEventListener("keydown", (e) => {
    if (["TEXTAREA", "INPUT", "SELECT"].includes(e.target.tagName)) return;
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    if ((e.metaKey || e.ctrlKey) && e.key === "z" && store.job?.history?.length && !store.busy) { e.preventDefault(); actions.undo(); }
  }, signal ? { signal } : undefined);
}

let waiting = null;                                // bản dựng nền đã xong nhưng đang phát dở: thay lúc dừng

/** The big player always plays the finished cut (picture + voice + music), never a silent source preview. */
function togglePlay() {
  const v = $("player");
  if (!v) return;
  if (!v.paused && !v.ended) { v.pause(); return; }
  if (v.ended || (v.duration && v.currentTime >= v.duration - 0.08)) v.currentTime = 0;
  v.play().catch(() => {});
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

/** Bản dựng mới đã xong. Đang có bản cũ trên màn hình thì tải hẳn bản mới về rồi mới thay, không để trống. */
function takeCut(v, job, cut, otherJob) {
  const r = job.render, url = `${media(r.url)}?r=${r.revision}`;
  const swap = !otherJob && isLive(job);
  const snap = waiting?.cut === cut ? waiting.snap : snapshot(job);
  loadedUrl = cut;
  waiting = null;
  const mine = () => loadedUrl === cut && v.isConnected;
  const enter = (src) => {
    v.poster = media(r.poster || "");
    putSrc(v, src, otherJob ? 0 : v.currentTime || 0);
    setBase(snap);
    syncLive();
  };
  if (swap) {
    const go = async () => {
      const blob = r.quality === "preview" ? await fetchCut(url) : null;
      const put = () => { if (!mine()) { if (blob) URL.revokeObjectURL(blob); return; } enter(blob || url); };
      if (v.paused || v.ended) put();                    // người dùng bấm phát trong lúc tải: đợi dừng
      else v.addEventListener("pause", put, { once: true });
    };
    go();
    return;
  }
  enter(url);
  if (r.quality !== "preview") return;
  v.addEventListener("canplay", async () => {            // hiện ngay qua mạng trước, rồi đổi sang bản đã tải hẳn về máy
    if (!mine()) return;
    const blob = await fetchCut(url);
    if (!blob) return;
    const put = () => { if (mine()) putSrc(v, blob, v.currentTime || 0); else URL.revokeObjectURL(blob); };
    if (v.paused) put();
    else v.addEventListener("pause", put, { once: true });
  }, { once: true });
}

export function renderPlayer(s) {
  const v = $("player"), r = s.job?.render;
  $("empty-state").classList.toggle("hidden", !!s.job || !!s.busy);
  const overlay = $("render-overlay");
  const live = r?.status === "rendering" && isLive(s.job);      // chỉ đổi hình vài cảnh: xem và sửa tiếp được trong lúc dựng nền
  const busyText = s.busy || (r?.status === "rendering" && !live ? `Đang dựng video (bản ${r.revision})…` : "");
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
    resetLive();
    waiting = null;
    if (!cut && v.getAttribute("src")) {
      v.pause();
      v.removeAttribute("src");
      v.removeAttribute("poster");
      v.load();
      loadedUrl = "";
    }
  }
  if (cut && cut !== loadedUrl && !otherJob && !v.paused && !v.ended && isLive(s.job)) {
    if (waiting?.cut !== cut) waiting = { cut, snap: snapshot(s.job) };
  }
  else if (cut && cut !== loadedUrl) takeCut(v, s.job, cut, otherJob);
  if (s.seekTo != null && (r?.status === "done" || live)) {
    const to = s.seekTo + 0.05;
    if (!v.paused) v.pause();
    if (Math.abs((v.currentTime || 0) - to) > 0.08) v.currentTime = to;
    updatePlayhead(s.seekTo);
    s.seekTo = null;
  }
  $("render-meta").textContent = r?.status === "done" ? `bản ${r.revision} · ${r.quality === "preview" ? "nháp" : "HD"}` : live ? "đã đổi · đang lưu bản dựng" : "";
  syncLive();
  syncSubDrag();                                // hiện dòng phụ đề kéo được khi đã có bản xem
}
