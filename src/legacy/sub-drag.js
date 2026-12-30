// Kéo phụ đề trên preview (A4) như CapCut: kéo thân khung để đổi chỗ, kéo mép trái/phải để giãn ngang,
// kéo mép trên/dưới để giãn dọc (cỡ chữ),
// kéo 4 góc để phóng to / thu nhỏ cả khung quanh tâm. Thả ra là nằm yên, không dựng lại video.
import { api } from "./api-client.js";
import { store, toast } from "./editor-store.js";
import { SUBTITLE_FONTS } from "./library-option-tabs.js";
import { isLive } from "./live-cut.js";
import { FS_MAX, FS_MIN, midAt, offsetAt, sizeOf } from "./sub-size.js";

const X0 = 360, Y0 = 1280 - 150;
const MID_Y = 640, MID_CLY = [90, 1190], MID_W = 640, MID_SIZE = 1.2, MID_PAD = 10;   // chữ giữa khung chia đôi, đúng như _mid_style ở server
const CLX = [90, 630], CLY = [180, 1250];
const SUB_STYLES = ["box", "white", "yellow", "gold", "outline", "stroke_yellow", "shadow", "plain", "ink", "kenh"];
const SNAP_PX = 6;   // cách tâm khung chừng này px trên màn hình thì hút vào giữa
const W_MIN = 140, W_MAX = 620;
const W_AUTO = 384, PAD = 8;   // chưa kéo khung: chữ xuống dòng ở 384 (720 − 2 × lề 168), nền dày 8, đúng như _sub_style ở server
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
// A4 (giống a4_video_rules.applies ở server): tuyến A4 hoặc template A4. Trước đây chỉ xét template_id bắt đầu bằng "A4",
// nên template tự đặt tên (vd "temp Việt") tuy là tuyến A4 vẫn bị coi là không-A4 → preview không hiện phụ đề (server đã
// không cháy phụ đề vào bản nháp A4 vì chờ lớp kéo này). Nay xét cả family / a4_line của job.
export const isA4 = (j = store.job) => {
  if (!j) return false;
  if (j.a4_line) return true;
  const fam = j.content?.family || j.family;
  if (fam === "A4") return true;
  const tid = (j.template_id || "").toUpperCase();
  return tid === "A4" || tid.startsWith("A4");
};
let mid = false;                                       // dòng đang hiện nằm trong đoạn chia đôi
// Chưa chọn cỡ thì chữ giữa khung to hơn phụ đề thường; đã chọn số thì đúng số đó (_mid_size ở server).
const baseFs = () => {
  const s = store.job?.settings, px = sizeOf(s);
  return mid && typeof s?.subtitle_size !== "number" ? Math.round(px * MID_SIZE) : px;
};
const fontOf = () => SUBTITLE_FONTS.find(([id]) => id === (store.job?.settings?.subtitle_font || "be-vietnam-pro")) || SUBTITLE_FONTS[0];

function cueAt(t) {
  const cues = store.job?.timeline?.subtitles || [];
  return cues.find((c) => t + 0.02 >= Number(c.start) && t < Number(c.end) - 0.01) || null;
}

let dragging = false;

/** Ô số ở tab Văn bản hiện cỡ của dòng đang đứng trên preview. */
export function showSize() {
  const input = document.getElementById("sub-size");
  if (!input) return;
  const live = isA4() && store.job ? (dragging ? store.subBox : offsetAt(document.getElementById("player")?.currentTime || 0))?.fs : 0;
  const size = live || (store.job ? baseFs() : Number(input.value));
  if (document.activeElement !== input) input.value = size;
  document.querySelectorAll('[data-set="subtitle_size"]').forEach((b) => b.classList.toggle("on", Number(b.dataset.value) === size));
}

export function syncSubDrag() {
  showSize();
  const wrap = document.querySelector(".player-wrap");
  const v = document.getElementById("player");
  if (!wrap || !v) return;
  let h = document.getElementById("sub-drag");
  const cue = cueAt(v.currentTime || 0);
  if (!dragging) mid = !!midAt(v.currentTime || 0);
  const subsOn = store.job?.settings?.subtitles !== false;
  const show = isA4() && subsOn && (store.job?.render?.status === "done" || isLive()) && (cue || dragging);
  if (!show) { if (h) h.style.display = "none"; return; }
  if (!h) {
    h = document.createElement("div");
    h.id = "sub-drag";
    h.title = "Kéo khung để đổi chỗ. Kéo mép trái phải để giãn ngang, mép trên dưới để giãn dọc, 4 góc để phóng to thu nhỏ.";
    h.innerHTML = `<span class="sd-text"></span>`
      + ["l", "r", "t", "b", "tl", "tr", "bl", "br"].map((edge) => `<i class="sd-edge" data-edge="${edge}"></i>`).join("");
    wrap.appendChild(h);
    wireDrag(h, wrap, v);
  }
  const style = store.job?.settings?.subtitle_style || "box";
  h.classList.remove(...SUB_STYLES);
  h.classList.add(SUB_STYLES.includes(style) ? style : "box");
  h.classList.toggle("mid", mid);
  h.style.fontFamily = fontOf()[2];
  h.style.display = "";
  if (!dragging && cue) {
    h.querySelector(".sd-text").textContent = cue.text || "";
    place(h, offsetAt(v.currentTime || 0), wrap);
  }
}

function place(h, off, wrap, keepWidth = false) {
  const rx = clamp(X0 + off.dx, CLX[0], CLX[1]);
  const ry = mid ? clamp(MID_Y + off.dy, MID_CLY[0], MID_CLY[1]) : clamp(Y0 + off.dy, CLY[0], CLY[1]);
  const pad = mid ? MID_PAD : PAD;
  const u = wrap.clientHeight / 1280;                  // px màn hình cho 1 px của khung video
  const size = off.fs || baseFs();
  h.style.left = (rx / 720 * 100) + "%";
  h.style.top = ((mid ? ry : ry + PAD) / 1280 * 100) + "%";       // server neo đáy CHỮ, nền thò ra thêm PAD
  h.style.padding = pad * u + "px";
  h.style.fontSize = size * fontOf()[4] * u + "px";
  h.style.lineHeight = size * u + "px";
  h.style.maxWidth = (off.w || (mid ? MID_W : W_AUTO)) * u + "px";
  h.style.width = keepWidth ? h.style.maxWidth : "max-content";
  if (keepWidth) return;
  const range = document.createRange();                // ôm sát dòng dài nhất, như nền chữ trong video
  range.selectNodeContents(h.querySelector(".sd-text"));
  const w = range.getBoundingClientRect().width;
  if (w) h.style.width = Math.ceil(w + 0.5) + "px";
}

// Vạch căn giữa kiểu Canva: gạch dọc khi chữ ở giữa theo chiều ngang, gạch ngang khi ở giữa theo chiều dọc.
function guides(wrap, x, y) {
  for (const [axis, on] of [["x", x], ["y", y]]) {
    let g = wrap.querySelector(`.sd-guide[data-axis="${axis}"]`);
    if (!g) {
      if (!on) continue;
      g = document.createElement("i");
      g.className = "sd-guide";
      g.dataset.axis = axis;
      wrap.appendChild(g);
    }
    g.classList.toggle("on", !!on);
  }
}

function center(h) {
  const b = h.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
}

function remember(at, box) {
  const job = store.job;
  if (!job) return;
  const kfs = (job.sub_pos || []).filter((k) => Math.abs((k.at ?? -9) - at) > 0.05);
  const item = { at, dx: box.dx, dy: box.dy };
  if (box.w) item.w = box.w;
  if (box.fs) item.fs = box.fs;
  kfs.push(item);
  kfs.sort((a, b) => a.at - b.at);
  job.sub_pos = kfs;
}

function wireDrag(h, wrap, v) {
  let sx = 0, sy = 0, c0 = { x: 0, y: 0 }, base = { dx: 0, dy: 0, w: 0, fs: 0 }, mode = "move";
  const minDx = Math.max(CLX[0] - X0, -400), maxDx = Math.min(CLX[1] - X0, 400);
  const minDy = () => (mid ? MID_CLY[0] - MID_Y : Math.max(CLY[0] - Y0, -900));
  const maxDy = () => (mid ? MID_CLY[1] - MID_Y : Math.min(CLY[1] - Y0, 900));
  h.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (store.busy) return;
    const cue = cueAt(v.currentTime || 0);
    if (!cue) return;
    dragging = true;
    h.classList.add("on");
    mode = e.target.closest?.("[data-edge]")?.dataset.edge || "move";
    h.classList.add(mode === "move" ? "dragging" : "sizing");
    if (!v.paused) v.pause();
    try { h.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    sx = e.clientX; sy = e.clientY;
    const span = midAt(v.currentTime || 0), at = Number(cue.start) || 0;
    mid = !!span;
    // Dòng chữ vắt qua mép đoạn chia đôi: kéo nửa nào thì chỉ nhớ cho nửa đó.
    const from = !!midAt(at) === mid ? at : span ? span.start : Number((store.job.parts.find((p) => p.start > at + 0.05 && p.role !== "split") || {}).start) || at;
    base = offsetAt(from);
    if (mode === "l" || mode === "r") base.w = Math.round(h.offsetWidth / wrap.clientWidth * 720 - 2 * PAD);   // đi từ khung đang thấy
    if (mode !== "l" && mode !== "r" && mode !== "move" && !base.fs) base.fs = baseFs();
    if (mode.length === 2 && !base.w) base.w = mid ? MID_W : W_AUTO;
    c0 = center(h);
    h._box = store.subBox = { ...base };
    h._at = from;
  });
  h.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const r = wrap.getBoundingClientRect();
    const mx = (e.clientX - sx) / r.width * 720;
    const my = (e.clientY - sy) / r.height * 1280;
    const box = { ...base };
    if (mode === "move") {
      box.dx = Math.round(clamp(base.dx + mx, minDx, maxDx));
      box.dy = Math.round(clamp(base.dy + my, minDy(), maxDy()));
      const midDx = 360 - X0;
      const midX = Math.abs(box.dx - midDx) <= SNAP_PX / r.width * 720;
      if (midX) box.dx = midDx;
      place(h, box, wrap);   // đặt trước rồi mới đo: chữ có thể xuống dòng khác khi khung dịch ngang
      const midDy = Math.round(box.dy + (r.top + r.height / 2 - center(h).y) / r.height * 1280);
      const midY = Math.abs(box.dy - midDy) <= SNAP_PX / r.height * 1280;
      if (midY) box.dy = midDy;
      guides(wrap, midX, midY);
    } else if (mode === "l" || mode === "r") {
      const grow = mode === "r" ? mx : -mx;
      box.w = Math.round(clamp(base.w + grow * 2, W_MIN, W_MAX));
    } else if (mode === "t") {
      box.fs = Math.round(clamp(base.fs - my, FS_MIN, FS_MAX));
    } else if (mode === "b") {
      box.fs = Math.round(clamp(base.fs + my, FS_MIN, FS_MAX));
      if (!mid) box.dy = Math.round(clamp(base.dy + my, minDy(), maxDy()));
    } else {
      // Góc: tỉ lệ = con trỏ đi xa / gần tâm khung bao nhiêu so với lúc nhấn. Chữ và khung cùng tỉ lệ nên giữ chỗ xuống dòng.
      const ax = sx - c0.x, ay = sy - c0.y;
      const k = ((e.clientX - c0.x) * ax + (e.clientY - c0.y) * ay) / (ax * ax + ay * ay || 1);
      box.fs = Math.round(clamp(base.fs * k, FS_MIN, FS_MAX));
      box.w = Math.round(clamp(base.w * box.fs / base.fs, W_MIN, W_MAX));
      place(h, box, wrap);
      box.dy = Math.round(clamp(base.dy + (c0.y - center(h).y) / r.height * 1280, minDy(), maxDy()));
    }
    h._box = store.subBox = box;
    place(h, box, wrap, mode === "l" || mode === "r");
    showSize();
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    guides(wrap, false, false);
    h.classList.add("on");
    h.classList.remove("dragging", "sizing");
    try { h.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const box = h._box || base;
    place(h, box, wrap);
    if (box.dx === base.dx && box.dy === base.dy && box.w === base.w && box.fs === base.fs) return;
    const at = Math.round((h._at || 0) * 100) / 100;
    const prev = (store.job?.sub_pos || []).map((k) => ({ ...k }));
    remember(at, box);
    const body = { at, dx: box.dx, dy: box.dy };
    if (box.w) body.w = box.w;
    if (box.fs) body.fs = box.fs;
    api.subPos(store.job.id, body).catch((err) => {
      if (store.job) store.job.sub_pos = prev;
      place(h, offsetAt(v.currentTime || 0), wrap);
      showSize();
      toast(`Không lưu khung phụ đề: ${err.message}`);
    });
  };
  h.addEventListener("pointerup", end);
  h.addEventListener("pointercancel", end);
  document.addEventListener("pointerdown", (e) => {
    if (dragging || h.contains(e.target)) return;
    h.classList.remove("on");
  });
}
