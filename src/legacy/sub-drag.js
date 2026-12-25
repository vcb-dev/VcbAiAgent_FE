// Kéo phụ đề trên preview (A4) như CapCut: kéo thân khung để đổi chỗ, kéo mép trái/phải để giãn ngang,
// kéo mép trên/dưới để giãn dọc (cỡ chữ). Thả ra là nằm yên, không dựng lại video.
import { api } from "./api-client.js";
import { store, toast } from "./editor-store.js";
import { SUBTITLE_FONTS } from "./library-option-tabs.js";

const X0 = 360, Y0 = 1280 - 150;
const CLX = [90, 630], CLY = [180, 1250];
const SUB_PX = { sm: 32, md: 40, lg: 52 };
const SUB_STYLES = ["box", "white", "yellow", "gold", "outline", "stroke_yellow", "shadow", "plain", "ink", "kenh"];
const SNAP_PX = 6;   // cách tâm khung chừng này px trên màn hình thì hút vào giữa
const W_MIN = 140, W_MAX = 620, FS_MIN = 18, FS_MAX = 120;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
// A4 (giống a4_video_rules.applies ở server): tuyến A4 hoặc template A4. Trước đây chỉ xét template_id bắt đầu bằng "A4",
// nên template tự đặt tên (vd "temp Việt") tuy là tuyến A4 vẫn bị coi là không-A4 → preview không hiện phụ đề (server đã
// không cháy phụ đề vào bản nháp A4 vì chờ lớp kéo này). Nay xét cả family / a4_line của job.
const isA4 = () => {
  const j = store.job;
  if (!j) return false;
  if (j.a4_line) return true;
  const fam = j.content?.family || j.family;
  if (fam === "A4") return true;
  const tid = (j.template_id || "").toUpperCase();
  return tid === "A4" || tid.startsWith("A4");
};
const baseFs = () => SUB_PX[store.job?.settings?.subtitle_size || "md"] || 40;

function offsetAt(t) {
  const ks = (store.job?.sub_pos || []).filter((k) => (k.at ?? 0) <= t + 0.01);
  const k = ks.length ? ks[ks.length - 1] : null;
  return { dx: k?.dx || 0, dy: k?.dy || 0, w: k?.w || 0, fs: k?.fs || 0 };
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
    h.title = "Kéo khung để đổi chỗ. Kéo mép trái phải để giãn ngang, mép trên dưới để giãn dọc.";
    h.innerHTML = `<span class="sd-text"></span>`
      + ["l", "r", "t", "b"].map((edge) => `<i class="sd-edge" data-edge="${edge}"></i>`).join("");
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
    h.querySelector(".sd-text").textContent = cue.text || "";
    place(h, offsetAt(v.currentTime || 0), wrap);
  }
}

function place(h, off, wrap) {
  const rx = clamp(X0 + off.dx, CLX[0], CLX[1]);
  const ry = clamp(Y0 + off.dy, CLY[0], CLY[1]);
  h.style.left = (rx / 720 * 100) + "%";
  h.style.top = (ry / 1280 * 100) + "%";
  const size = off.fs || baseFs();
  if (wrap) h.style.fontSize = Math.max(11, wrap.clientHeight * size / 1280) + "px";
  if (off.w) {
    h.style.width = (off.w / 720 * 100) + "%";
    h.style.maxWidth = "none";
  } else {
    h.style.width = "";
    h.style.maxWidth = "54%";
  }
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
  let sx = 0, sy = 0, base = { dx: 0, dy: 0, w: 0, fs: 0 }, mode = "move";
  const minDx = Math.max(CLX[0] - X0, -400), maxDx = Math.min(CLX[1] - X0, 400);
  const minDy = Math.max(CLY[0] - Y0, -900), maxDy = Math.min(CLY[1] - Y0, 900);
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
    base = offsetAt(cue.start);
    if ((mode === "l" || mode === "r") && !base.w) base.w = Math.round(h.offsetWidth / wrap.clientWidth * 720);
    if ((mode === "t" || mode === "b") && !base.fs) base.fs = baseFs();
    h._box = { ...base };
    h._at = Number(cue.start) || 0;
  });
  h.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const r = wrap.getBoundingClientRect();
    const mx = (e.clientX - sx) / r.width * 720;
    const my = (e.clientY - sy) / r.height * 1280;
    const box = { ...base };
    if (mode === "move") {
      box.dx = Math.round(clamp(base.dx + mx, minDx, maxDx));
      box.dy = Math.round(clamp(base.dy + my, minDy, maxDy));
      // Toạ độ dọc neo ở đáy khung chữ, nên tâm khung chữ = tâm video khi đáy nằm thấp hơn tâm nửa chiều cao chữ.
      const midDx = 360 - X0;
      const midX = Math.abs(box.dx - midDx) <= SNAP_PX / r.width * 720;
      if (midX) box.dx = midDx;
      place(h, box, wrap);   // đặt trước rồi mới đo: chữ có thể xuống dòng khác khi khung dịch ngang
      const midDy = Math.round(640 + h.offsetHeight / r.height * 1280 / 2 - Y0);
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
      box.dy = Math.round(clamp(base.dy + my, minDy, maxDy));
    }
    h._box = box;
    place(h, box, wrap);
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    guides(wrap, false, false);
    h.classList.add("on");
    h.classList.remove("dragging", "sizing");
    try { h.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const box = h._box || base;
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
