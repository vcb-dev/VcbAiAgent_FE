// Kéo đúng dòng phụ đề trên preview (A4), như CapCut: nhấn giữ dòng chữ đang hiện, kéo ngang / dọc,
// thả ra là nó nằm ở đó. Không dựng lại video — vị trí chỉ lưu để lần xuất sau cháy đúng chỗ.
import { api } from "./api-client.js";
import { store, toast } from "./editor-store.js";
import { SUBTITLE_FONTS } from "./library-option-tabs.js";

const X0 = 360, Y0 = 1280 - 150;              // mặc định A4: giữa ngang, đáy chữ cách chân 150px
const CLX = [90, 630], CLY = [180, 1250];     // giữ phụ đề trong khung an toàn
const SUB_PX = { sm: 32, md: 40, lg: 52 };
const SUB_STYLES = ["box", "white", "yellow", "gold", "outline", "stroke_yellow", "shadow", "plain", "ink", "kenh"];
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const isA4 = () => (store.job?.template_id || "").toUpperCase().startsWith("A4");

function offsetAt(t) {
  const ks = (store.job?.sub_pos || []).filter((k) => (k.at ?? 0) <= t + 0.01);
  const k = ks.length ? ks[ks.length - 1] : null;
  return { dx: k?.dx || 0, dy: k?.dy || 0 };
}

function cueAt(t) {
  const cues = store.job?.timeline?.subtitles || [];
  return cues.find((c) => t + 0.02 >= Number(c.start) && t < Number(c.end) - 0.01) || null;
}

let dragging = false;

export function syncSubDrag() {
  const wrap = document.querySelector(".player-wrap");
  const v = document.getElementById("player");
  if (!wrap || !v) return;
  let h = document.getElementById("sub-drag");
  const cue = cueAt(v.currentTime || 0);
  const subsOn = store.job?.settings?.subtitles !== false;
  const show = isA4() && subsOn && store.job?.render?.status === "done" && (cue || dragging);
  if (!show) { if (h) h.style.display = "none"; return; }
  if (!h) {
    h = document.createElement("div");
    h.id = "sub-drag";
    h.setAttribute("role", "button");
    h.title = "Nhấn giữ dòng phụ đề rồi kéo ngang hoặc dọc";
    wrap.appendChild(h);
    wireDrag(h, wrap, v);
  }
  const style = store.job?.settings?.subtitle_style || "box";
  h.classList.remove(...SUB_STYLES);
  h.classList.add(SUB_STYLES.includes(style) ? style : "box");
  const font = SUBTITLE_FONTS.find(([id]) => id === (store.job?.settings?.subtitle_font || "be-vietnam-pro")) || SUBTITLE_FONTS[0];
  h.style.fontFamily = font[2];
  h.style.display = "";
  if (!dragging && cue) {
    h.textContent = cue.text || "";
    place(h, offsetAt(v.currentTime || 0), wrap);
  }
}

function place(h, off, wrap) {
  const rx = clamp(X0 + off.dx, CLX[0], CLX[1]);
  const ry = clamp(Y0 + off.dy, CLY[0], CLY[1]);
  h.style.left = (rx / 720 * 100) + "%";
  h.style.top = (ry / 1280 * 100) + "%";
  const size = SUB_PX[store.job?.settings?.subtitle_size || "md"] || 40;
  if (wrap) h.style.fontSize = Math.max(12, wrap.clientHeight * size / 1280) + "px";
}

function remember(at, dx, dy) {
  const job = store.job;
  if (!job) return;
  const kfs = (job.sub_pos || []).filter((k) => Math.abs((k.at ?? -9) - at) > 0.05);
  kfs.push({ at, dx, dy });
  kfs.sort((a, b) => a.at - b.at);
  job.sub_pos = kfs;
}

function wireDrag(h, wrap, v) {
  let sx = 0, sy = 0, base = { dx: 0, dy: 0 };
  const minDx = Math.max(CLX[0] - X0, -400), maxDx = Math.min(CLX[1] - X0, 400);
  const minDy = Math.max(CLY[0] - Y0, -900), maxDy = Math.min(CLY[1] - Y0, 900);
  h.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (store.busy) return;
    const cue = cueAt(v.currentTime || 0);
    if (!cue) return;
    dragging = true;
    h.classList.add("dragging");
    if (!v.paused) v.pause();
    try { h.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    sx = e.clientX; sy = e.clientY;
    base = offsetAt(cue.start);
    h._dx = base.dx; h._dy = base.dy;
    h._at = Number(cue.start) || 0;
  });
  h.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const r = wrap.getBoundingClientRect();
    h._dx = Math.round(clamp(base.dx + (e.clientX - sx) / r.width * 720, minDx, maxDx));
    h._dy = Math.round(clamp(base.dy + (e.clientY - sy) / r.height * 1280, minDy, maxDy));
    place(h, { dx: h._dx, dy: h._dy }, wrap);
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    h.classList.remove("dragging");
    try { h.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const dx = h._dx | 0, dy = h._dy | 0;
    if (dx === base.dx && dy === base.dy) return;
    const at = Math.round((h._at || 0) * 100) / 100;
    const prev = (store.job?.sub_pos || []).map((k) => ({ ...k }));
    remember(at, dx, dy);
    api.subPos(store.job.id, { at, dx, dy }).catch((err) => {
      if (store.job) store.job.sub_pos = prev;
      place(h, offsetAt(v.currentTime || 0), wrap);
      toast(`Không lưu vị trí phụ đề: ${err.message}`);
    });
  };
  h.addEventListener("pointerup", end);
  h.addEventListener("pointercancel", end);
}
