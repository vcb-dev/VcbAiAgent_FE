// Sửa hình của một cảnh (đổi giây lấy, tốc độ, phóng khung, đổi clip) thì preview đổi NGAY, không chờ server dựng xong.
// Bản dựng đang có vẫn phát tiếng và các cảnh khác; cảnh vừa sửa được phủ bằng chính clip gốc, chạy đúng giây của nó.
// Server dựng bản mới ở nền, xong thì player thay vào (player-controls.js). Chỉ tuyến A4: phụ đề của tuyến khác in sẵn
// trong hình nên phủ clip gốc lên sẽ mất chữ.
import { store } from "./editor-store.js";
import { media } from "./format-helpers.js";
import { isA4 } from "./sub-drag.js";

export const HALF = 58;
const SEAM = 27.6;                 // khối 1/2: mỗi nửa cao 50% + 8% lấn qua đường giữa, dải hoà 16% khung (SEAM = 0.16 ở server)
const TEXT = new Set(["subtitles", "subtitle_style", "subtitle_size", "subtitle_font", "hook_text"]);
let base = null;                   // bản dựng đang nằm trong player: { id, pics, rest }
let held = null;                   // cảnh đang kéo thử, chưa lưu: { part, shot, sel }
let raf = 0;
const boxes = new Map();           // "khối:cảnh" → { el, sig, layers }

const shotsOf = (job) => job?.timeline?.shots || [];
const keyOf = (s) => `${s.part_id}:${s.index}`;
const picOf = (sel) => {
  const n = (v, d) => (Number.isFinite(Number(v)) && v !== null ? Number(v) : d);
  const of = (x) => [x.clip_id || x.gen_id || "", n(x.src_in, 0), n(x.speed, 1), n(x.zoom, 1), n(x.zoom_x, 0.5), n(x.zoom_y, 0.5), n(x.zoom_move, 0)];
  return JSON.stringify([sel.kind, of(sel), sel.top ? of(sel.top) : 0]);
};
/** Mọi thứ ngoài hình của từng cảnh: giờ của các cảnh, giọng, nhạc, outro, logo, cài đặt. Khác đi là phải chờ bản dựng mới. */
const restOf = (job) => JSON.stringify([
  shotsOf(job).map((s) => [keyOf(s), s.start, s.duration]), job.timeline?.duration, job.timeline?.vo, job.timeline?.logo, job.outro?.clip_id || "",
  Object.entries(job.settings || {}).filter(([k]) => !TEXT.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)),
]);

/** Hình của từng cảnh trong bản dựng này, chụp lúc nó vừa xong (job còn đổi tiếp khi người dùng sửa). */
export const snapshot = (job) => ({ id: job.id, pics: new Map(shotsOf(job).map((s) => [keyOf(s), picOf(s.selected)])), rest: restOf(job) });

/** Player vừa nhận bản dựng có các hình này. */
export function setBase(snap) { base = snap; }

const canDraw = (job, sel) => sel.kind === "clip" && !!job.clips?.[sel.clip_id]?.proxy && (!sel.top || !!job.clips?.[sel.top.clip_id]?.proxy);
const changed = (job) => (base && base.id === job?.id ? shotsOf(job).filter((s) => base.pics.get(keyOf(s)) !== picOf(s.selected)) : []);

/** Bản đang có trong player + phần phủ có thay được bản đang dựng không? Có thì không che màn hình. */
export function isLive(job = store.job) {
  if (!job || !base || base.id !== job.id || !isA4(job) || base.rest !== restOf(job)) return false;
  const now = changed(job), r = job.render || {};
  if (r.status === "rendering" && r.quality !== "preview" && !now.length) return false;     // đang xuất HD: màn hình báo như cũ
  return now.every((s) => canDraw(job, s.selected));
}

/** Xem thử một cảnh trong lúc đang kéo. sel = null: thôi. */
export function peek(part, shot, sel) {
  held = sel ? { part, shot, sel } : null;
  syncLive();
}

function layer(clip, srcIn, speed, sel, box) {
  const el = document.createElement("div");
  el.style.cssText = `position:absolute;left:0;right:0;overflow:hidden;${box}`;
  const v = document.createElement("video");
  Object.assign(v, { muted: true, playsInline: true, preload: "auto", src: media(clip.proxy) });
  v.style.cssText = "width:100%;height:100%;object-fit:cover;display:block";
  v.addEventListener("loadeddata", syncLive);
  v.addEventListener("seeked", syncLive);
  el.appendChild(v);
  return { el, v, srcIn, speed, sel };
}

function boxFor(job, shot, sel) {
  const key = keyOf(shot), clip = job.clips[sel.clip_id], top = sel.top && job.clips[sel.top.clip_id];
  const sig = `${job.id}|${clip.proxy}|${top?.proxy || ""}`;
  let b = boxes.get(key);
  if (b && b.sig !== sig) { drop(key); b = null; }
  if (!b) {
    const el = document.createElement("div");
    el.className = "live-shot";
    const fade = `linear-gradient(to bottom,transparent,rgba(0,0,0,.16) ${SEAM * 0.25}%,rgba(0,0,0,.5) ${SEAM * 0.5}%,rgba(0,0,0,.84) ${SEAM * 0.75}%,#000 ${SEAM}%)`;
    const layers = top
      ? [layer(top, 0, 1, null, `top:0;height:${HALF}%`), layer(clip, 0, 1, sel, `bottom:0;height:${HALF}%;-webkit-mask-image:${fade};mask-image:${fade}`)]
      : [layer(clip, 0, 1, sel, "top:0;bottom:0")];
    layers.forEach((l) => el.appendChild(l.el));
    document.getElementById("player").after(el);          // dưới lớp chữ, dưới màn hình báo đang dựng
    b = { el, sig, layers };
    boxes.set(key, b);
  }
  const main = b.layers[b.layers.length - 1];
  Object.assign(main, { srcIn: Number(sel.src_in) || 0, speed: Number(sel.speed) || 1, sel });
  if (top) Object.assign(b.layers[0], { srcIn: Number(sel.top.src_in) || 0, speed: Number(sel.top.speed) || 1, sel: sel.top });
  return b;
}

function drop(key) {
  const b = boxes.get(key);
  if (!b) return;
  b.layers.forEach(({ v }) => { v.pause(); v.removeAttribute("src"); v.load(); });
  b.el.remove();
  boxes.delete(key);
}

const mid = (c, z) => Math.min(1 - 0.5 / z, Math.max(0.5 / z, c));
function frame({ v, sel }, p) {
  const z = Math.min(Math.max(Number(sel?.zoom) || 1, 1), 1.4), mv = Number(sel?.zoom_move) || 0;
  const push = mv > 1 ? 1 + (mv - 1) * Math.min(Math.max(p, 0), 1) : 1;
  const at = (c) => (0.5 - mid(Number.isFinite(Number(c)) && c !== null && c !== undefined ? Number(c) : 0.5, z)) * 100;     // đưa tâm đã chọn về giữa khung, rồi phóng
  v.style.transform = z * push > 1 ? `scale(${(z * push).toFixed(4)}) translate(${at(sel.zoom_x).toFixed(2)}%,${at(sel.zoom_y).toFixed(2)}%)` : "";
}

function seat(l, t, dur, playing) {
  const { v } = l;
  if (v.readyState < 1) return false;
  const need = dur * l.speed;
  const from = l.srcIn > Math.max(v.duration - need, 0) ? Math.max(v.duration - need - 0.05, 0) : l.srcIn;    // như server: không lấy quá cuối clip
  const to = Math.min(from + t * l.speed, Math.max(v.duration - 0.04, 0));
  frame(l, t / dur);
  if (playing) {
    v.playbackRate = Math.min(Math.max(l.speed, 0.1), 8);
    if (Math.abs(v.currentTime - to) > 0.2 && !v.seeking) v.currentTime = to;
    if (v.paused) v.play().catch(() => {});
  } else {
    if (!v.paused) v.pause();
    if (Math.abs(v.currentTime - to) > 0.03 && !v.seeking) v.currentTime = to;
  }
  return v.readyState >= 2;
}

/** Đặt lớp phủ đúng cảnh, đúng giây mà player đang đứng. */
export function syncLive() {
  const p = document.getElementById("player"), job = store.job;
  if (!p) return;
  const list = new Map();
  if (job && base?.id === job.id) {
    if (isLive(job)) changed(job).forEach((s) => list.set(keyOf(s), [s, s.selected]));
    const s = held && shotsOf(job).find((x) => x.part_id === held.part && x.index === held.shot);
    if (s && canDraw(job, held.sel)) list.set(keyOf(s), [s, held.sel]);
  }
  [...boxes.keys()].forEach((k) => { if (!list.has(k)) drop(k); });
  const t = p.currentTime || 0, playing = !p.paused && !p.ended;
  for (const [key, [s, sel]] of list) {
    const b = boxFor(job, s, sel);
    const inside = t >= s.start - 0.02 && t < s.start + s.duration - 0.005;
    const ready = b.layers.map((l) => seat(l, inside ? Math.max(t - s.start, 0) : 0, s.duration, playing && inside)).every(Boolean);
    // Clip chưa tải xong: giữ hình cũ, không để khung đen.
    if (!inside) b.el.style.visibility = "hidden";
    else if (ready) b.el.style.visibility = "visible";
    boxes.set(key, b);
  }
  cancelAnimationFrame(raf);
  raf = playing && list.size ? requestAnimationFrame(syncLive) : 0;
}

export function resetLive() {
  cancelAnimationFrame(raf);
  [...boxes.keys()].forEach(drop);
  base = held = null;
}

/** Chụp hình đang thấy làm tấm che trong lúc player đổi sang file khác, để không nháy đen. Trả về hàm gỡ. */
export function freeze() {
  const p = document.getElementById("player"), wrap = p?.parentElement;
  if (!wrap || p.readyState < 2) return () => {};
  const c = document.createElement("canvas");
  c.className = "live-shot";
  c.width = p.videoWidth || 360;
  c.height = p.videoHeight || 640;
  const g = c.getContext("2d");
  try { g.drawImage(p, 0, 0, c.width, c.height); } catch { return () => {}; }
  p.after(c);
  const cover = [c];                                   // cảnh đang phủ cũng ở lại làm tấm che
  for (const [key, b] of [...boxes]) {
    if (b.el.style.visibility !== "visible") continue;
    b.layers.forEach(({ v }) => v.pause());
    boxes.delete(key);
    c.after(b.el);
    cover.push(b.el);
  }
  let off = false;
  return () => { if (!off) { off = true; cover.forEach((el) => el.remove()); } };
}
