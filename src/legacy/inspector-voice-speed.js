// Inspector tabs "Giọng" (emotion direction + re-voice) and "Tốc độ & khung" (speed / punch-in zoom).
import { actions, setUi, store } from "./editor-store.js";
import { esc, media } from "./format-helpers.js";
import { HALF, peek } from "./live-cut.js";
import { mountPunchPreview } from "./punch-on-player.js";

const EMOTION_VI = { "": "Tự nhiên", "[intrigued]": "Gợi tò mò", "[curious]": "Tò mò, hỏi", "[excited]": "Hào hứng", "[serious]": "Nghiêm túc",
  "[thoughtful]": "Trầm ngâm", "[softly, emotional]": "Nhẹ nhàng, xúc động", "[heartfelt]": "Chân thành, sâu lắng",
  "[warm, grateful]": "Ấm áp, biết ơn", "[admiring]": "Trầm trồ", "[playful]": "Dí dỏm", "[warm, confident]": "Ấm, tự tin (kết)" };
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function renderVoiceTab(s, part) {
  if (!part.vo) return '<p class="hint">Phần này chỉ có hình + nhạc (không có lời đọc).</p>';
  const isEleven = part.vo.provider?.startsWith("elevenlabs");
  const online = { cartesia: "Cartesia", minimax: "MiniMax" }[(part.vo.provider || "").split(":")[0]] || "";
  const auto = part.emotion_override === undefined || part.emotion_override === null;
  const options = [`<option value="__auto" ${auto ? "selected" : ""}>Tự động (agent chọn) — hiện: ${esc(EMOTION_VI[part.vo.direction || ""] || part.vo.direction || "Tự nhiên")}</option>`]
    .concat((Array.isArray(s.boot.emotions) ? s.boot.emotions : []).map((t) => `<option value="${esc(t)}" ${!auto && part.emotion_override === t ? "selected" : ""}>${esc(EMOTION_VI[t] || t)} ${t ? esc(t) : ""}</option>`));
  const chip = online ? `HuyK · ${online}` : isEleven ? "HuyK · eleven_v4" : "giọng demo";
  return `<div class="part-head"><h3>Giọng đọc · ${esc(part.role_label)}</h3><span class="chip ${online || isEleven ? "ok" : "warn"}">${chip}</span></div>
    <div class="vo">${esc(part.vo_text)}</div>
    <audio controls src="${media(part.vo.audio)}" style="width:100%;margin:6px 0"></audio>
    <div class="hint">${part.vo.duration.toFixed(1)}s · ${esc(part.vo.provider)}${part.vo.direction ? ` · tag <b>${esc(part.vo.direction)}</b>` : ""}</div>
    <div class="sec-title" style="margin-top:14px">Cảm xúc (audio tag eleven_v4)</div>
    <select id="emotion-select" ${isEleven && !store.busy ? "" : "disabled"}>${options.join("")}</select>
    <button id="revoice-btn" class="primary" ${isEleven && !store.busy ? "" : "disabled"}>🎙 Đọc lại với cảm xúc này</button>
    <p class="hint" style="margin-top:8px">Đọc lại cả kịch bản trong 1 lượt để cảm xúc nối mạch (~10–25s, ≈ $0,07). Tag không bị đọc thành lời (đã kiểm bằng Scribe).
      ${online ? `<br>Đoạn này đang đọc bằng giọng HuyK ${online}.` : isEleven ? "" : "<br>Chọn giọng HuyK ở mục Giọng rồi bấm Tạo voice."}</p>`;
}

export function wireVoiceTab(el, part) {
  el.querySelector("#revoice-btn")?.addEventListener("click", () => {
    const v = el.querySelector("#emotion-select").value;
    actions.emotion(part.part_id, v === "__auto" ? null : v);
  });
}

// Chuyển động zoom 110%: xem thử ngay trên ô video của tab này. Lưu và dựng lại vẽ lại tab giữa chừng, nên nhớ lúc bắt đầu
// để phần xem thử chạy tiếp chứ không quay về đầu.
const ZOOM_MOVE = 1.1;
let movePlay = null;   // { key, t0 }
const moveKey = (part, shot) => `${store.job?.id}|${part.part_id}|${shot.index}|${shot.selected.clip_id}`;

function playMove(prev, part, shot) {
  if (!prev || movePlay?.key !== moveKey(part, shot)) return;
  const ms = Math.max(shot.duration, 0.4) * 1000;
  const from = Date.now() - movePlay.t0;
  if (from >= ms) { movePlay = null; return; }
  const speed = shot.selected.speed || 1;
  const start = () => {
    prev.playbackRate = Math.min(4, Math.max(0.25, speed));
    prev.currentTime = (Number(shot.selected.src_in) || 0) + (from / 1000) * speed;
    prev.play().catch(() => {});
    prev.getAnimations().forEach((x) => x.cancel());           // bấm xem lại giữa chừng: bỏ lượt cũ, kẻo nó hết giờ làm dừng video
    const anim = prev.animate([{ transform: "scale(1)" }, { transform: `scale(${ZOOM_MOVE})` }], { duration: ms, easing: "linear" });
    anim.currentTime = from;
    anim.onfinish = () => { prev.pause(); prev.playbackRate = 1; movePlay = null; };
  };
  if (prev.readyState >= 1) start();
  else prev.addEventListener("loadedmetadata", start, { once: true });
}

// Khối 1/2: đang sửa nửa nào của khung (mặc định nửa trên). Mục Cảnh và mục Cắt & khung dùng chung lựa chọn này.
const halfOf = new Map();
export const half = (part) => (part.role === "split" ? halfOf.get(part.part_id) || "top" : null);
export const halfTabs = (part) => (half(part) ? `<div class="chips" style="margin-top:8px">${[["top", "Nửa trên · Cửa hàng"], ["bottom", "Nửa dưới · Sản phẩm"]].map(([k, l]) =>
  `<button type="button" class="small-btn ${half(part) === k ? "on" : ""}" data-half="${k}" aria-pressed="${half(part) === k}">${l}</button>`).join("")}</div>` : "");
export function wireHalf(el, part) {
  el.querySelectorAll("[data-half]").forEach((b) => b.addEventListener("click", () => {
    halfOf.set(part.part_id, b.dataset.half);
    setUi({}, "seek");
  }));
}
/** Clip đang sửa của cảnh: nửa trên của khối 1/2, hoặc chính cảnh đó. */
const isTop = (part, shot) => half(part) === "top" && !!shot.selected.top;
export const editing = (part, shot) => (isTop(part, shot) ? { speed: 1, ...shot.selected.top, kind: "clip" } : shot.selected);

export function renderSpeedTab(s, part, shot) {
  const sel = editing(part, shot), top = isTop(part, shot);
  const step = part.craft_label || (part.craft_step ? part.craft_step.replace(/_/g, " ") : part.role_label);
  const cutBar = `<div class="sec-title" style="margin-top:4px">Cắt ghép · ${esc(part.role_label)}</div>
    <div class="chips"><button class="small-btn" id="split-shot" ${store.busy ? "disabled" : ""} title="Ctrl+B">✂ Tách shot</button>
      <button class="small-btn" id="delete-shot" ${store.busy || part.shots.length < 2 ? "disabled" : ""} title="Delete">🗑 Xoá shot</button></div>`;
  if (shot.selected.kind !== "clip") return cutBar + '<p class="hint">Shot đang dùng đề xuất AI — kéo footage thật thả vào timeline để cắt source.</p>';
  const clip = s.job.clips[sel.clip_id] || {};
  const zoom = sel.zoom || 1;
  const [lo, hi0] = clip.usable?.length === 2 ? clip.usable : [0, 0];
  const speed = sel.speed || 1;
  const srcIn = Number(sel.src_in) || lo;
  const guessEnd = hi0 > lo + 0.4 ? hi0 : Math.max(srcIn + shot.duration * speed + 4, 8);
  const srcOut = Math.min(guessEnd, srcIn + shot.duration * speed);
  return `${cutBar}
    <div class="part-head" style="margin-top:12px"><h3>${esc(step)}</h3><span class="chip">shot ${shot.index + 1} · ${shot.duration.toFixed(1)}s</span></div>${halfTabs(part)}
    <p class="hint" style="margin:6px 0">Source của ${half(part) ? (top ? "nửa trên" : "nửa dưới") : "cảnh này"}. Kéo để chọn lấy từ giây nào đến giây nào. Ô xem bên trái phát đúng đoạn đang chọn.</p>
    <div style="overflow:hidden;border-radius:6px;background:#000"><video id="trim-preview" src="${media(clip.proxy)}" muted playsinline preload="auto" style="display:block;width:100%;max-height:220px"></video></div>
    <div class="sec-title" style="margin-top:10px">Trong source</div>
    <div class="trim-row"><span class="hint">Từ</span><input id="trim-in" type="range" min="${lo}" max="${guessEnd.toFixed(2)}" step="0.1" value="${srcIn.toFixed(2)}">
      <output id="trim-in-lbl">${srcIn.toFixed(1)}s</output></div>
    <div class="trim-row"><span class="hint">Đến</span><input id="trim-to" type="range" min="${lo}" max="${guessEnd.toFixed(2)}" step="0.1" value="${srcOut.toFixed(2)}">
      <output id="trim-to-lbl">${srcOut.toFixed(1)}s</output></div>
    <p class="hint" id="trim-sum">Lấy ${srcIn.toFixed(1)}s → ${srcOut.toFixed(1)}s · ${(srcOut - srcIn).toFixed(1)}s source</p>
    <div class="chips" style="margin-top:8px">
      <button class="small-btn" type="button" id="play-range">▶ Xem đoạn này</button>
      <button class="primary" type="button" id="apply-frame" ${store.busy ? "disabled" : ""}>Dùng đoạn này</button>
    </div>
    <div class="sec-title" style="margin-top:12px">Tốc độ</div>
    <div class="chips">${SPEEDS.map((v) => `<button class="small-btn ${Math.abs(speed - v) < 0.01 ? "on" : ""}" data-speed="${v}">${v}×</button>`).join("")}</div>
    <div class="sec-title" style="margin-top:12px">Phóng khung (punch-in)</div>
    <div class="range-row"><input id="zoom-range" type="range" min="1" max="1.4" step="0.05" value="${zoom}"><output id="zoom-out">${zoom.toFixed(2)}×</output></div>
    <p class="hint" id="punch-hint" style="margin:6px 0 0">${zoom > 1 ? "Kéo ngay trên PREVIEW GIỮA để chọn tâm phóng (ví dụ kéo tới vật bên phải)." : "Kéo thanh này để phóng khung — xem trước ở preview giữa; phóng > 1× rồi kéo preview giữa để chọn tâm."}</p>
    ${top ? "" : `<div class="chips" style="margin-top:8px">
      <button class="small-btn ${sel.zoom_move ? "on" : ""}" type="button" id="zoom-move" aria-pressed="${!!sel.zoom_move}" ${store.busy ? "disabled" : ""}>Zoom 110%</button>
      ${sel.zoom_move ? '<button class="small-btn" type="button" id="zoom-move-play">▶ Xem chuyển động</button>' : ""}
    </div>
    <p class="hint" style="margin:6px 0 0">${sel.zoom_move ? "Đang bật: hình phóng dần 100% → 110% trong cả cảnh. Bấm lại để bỏ." : "Hình phóng dần 100% → 110% trong cả cảnh."}</p>`}`;
}

export function wireSpeedTab(el, part, shot) {
  el.querySelector("#split-shot")?.addEventListener("click", () => actions.split(part.part_id, shot.index));
  el.querySelector("#delete-shot")?.addEventListener("click", () => actions.deleteShot(part.part_id, shot.index));
  if (shot.selected.kind !== "clip") return;
  wireHalf(el, part);
  const sel = editing(part, shot), top = isTop(part, shot);
  const inn = el.querySelector("#trim-in");
  const out = el.querySelector("#trim-to");
  const prev = el.querySelector("#trim-preview");
  const zoomInput = el.querySelector("#zoom-range");
  let speedPick = null;
  const lo = () => Number(inn.min) || 0;
  const hi = () => Number(inn.max) || 0;
  const showAt = (t) => {
    const at = Math.min(Math.max(t, 0), hi() || t);
    if (prev && Math.abs((prev.currentTime || 0) - at) > 0.05) {
      const seek = () => { prev.currentTime = at; };
      if (prev.readyState >= 1) seek();
      else prev.addEventListener("loadedmetadata", seek, { once: true });
    }
  };
  const paint = (edge) => {
    let a = Number(inn.value);
    let b = Number(out.value);
    if (b < a + 0.4) {
      if (edge === "out") out.value = String(Math.min(hi(), a + 0.4));
      else inn.value = String(Math.max(lo(), b - 0.4));
      a = Number(inn.value);
      b = Number(out.value);
    }
    el.querySelector("#trim-in-lbl").textContent = `${a.toFixed(1)}s`;
    el.querySelector("#trim-to-lbl").textContent = `${b.toFixed(1)}s`;
    el.querySelector("#trim-sum").textContent = `Lấy ${a.toFixed(1)}s → ${b.toFixed(1)}s · ${(b - a).toFixed(1)}s source cho shot ${shot.duration.toFixed(1)}s`;
    showAt(edge === "out" ? b : a);
    return [a, b];
  };
  const fitMax = (dur) => {
    if (!dur || dur < 0.4) return;
    const max = Math.max(lo(), dur - 0.05);
    inn.max = out.max = max.toFixed(2);
    if (Number(out.value) > max) out.value = max.toFixed(2);
    if (Number(inn.value) > max - 0.4) inn.value = Math.max(lo(), max - 0.4).toFixed(2);
    paint("in");
  };
  inn?.addEventListener("input", () => paint("in"));
  out?.addEventListener("input", () => paint("out"));
  prev?.addEventListener("loadedmetadata", () => fitMax(prev.duration));

  // Punch-in: phóng + chọn tâm NGAY TRÊN preview giữa (#player), không phải ô nhỏ này. Thanh zoom ở đây điều khiển;
  // kéo preview giữa để đổi tâm. Tâm lưu vào zoom_x/zoom_y (0..1 của khung 9:16) khi bấm "Dùng đoạn này".
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const punch = mountPunchPreview({
    getZoom: () => Number(zoomInput?.value) || 1,
    zoom: sel.zoom,
    show: (box) => peek(part.part_id, shot.index, box && (top ? { ...shot.selected, top: { ...shot.selected.top, ...box } } : { ...shot.selected, ...box })),
    zoomX: num(sel.zoom_x, 0.5),
    zoomY: num(sel.zoom_y, 0.5),
    area: half(part) ? [top ? 0 : 100 - HALF, HALF] : null,
  });
  zoomInput?.addEventListener("input", () => {
    el.querySelector("#zoom-out").textContent = `${Number(zoomInput.value).toFixed(2)}×`;
    punch?.refresh();
  });
  el.querySelectorAll("[data-speed]").forEach((b) => b.addEventListener("click", () => {
    speedPick = Number(b.dataset.speed);
    const a = Number(inn.value);
    const b = Math.min(hi(), a + shot.duration * speedPick);
    out.value = b.toFixed(2);
    el.querySelectorAll("[data-speed]").forEach((x) => x.classList.toggle("on", x === b));
    paint("out");
  }));
  el.querySelector("#play-range")?.addEventListener("click", () => {
    const [a, b] = paint("in");
    if (!prev) return;
    prev.currentTime = a;
    prev.play().catch(() => {});
    const stop = () => { if (prev.currentTime >= b - 0.04) { prev.pause(); prev.removeEventListener("timeupdate", stop); } };
    prev.addEventListener("timeupdate", stop);
  });
  el.querySelector("#apply-frame")?.addEventListener("click", () => {
    const [a, b] = paint("in");
    const span = Math.max(0.4, b - a);
    const speed = speedPick || Math.min(4, Math.max(0.4, span / Math.max(shot.duration, 0.4)));
    const zVal = Number(zoomInput?.value || sel.zoom || 1);
    const { zx, zy } = punch?.getCenter?.() || { zx: num(sel.zoom_x, 0.5), zy: num(sel.zoom_y, 0.5) };
    actions.choose(part.part_id, shot.index, {
      kind: "clip", clip_id: sel.clip_id, speed: Number(speed.toFixed(2)),
      zoom: zVal, zoom_x: Number(zx.toFixed(3)), zoom_y: Number(zy.toFixed(3)),
      // Nửa trên chạy liền qua mọi cảnh của khối: server nhớ giây bắt đầu của cả khối.
      ...(top ? { half: "top", src_in: Math.max(0, Number((a - (shot.start - part.start) * speed).toFixed(2))) } : { src_in: Number(a.toFixed(2)), manual: true }),
    });
  });
  const startMove = () => { movePlay = { key: moveKey(part, shot), t0: Date.now() }; };
  el.querySelector("#zoom-move")?.addEventListener("click", () => {
    const on = !shot.selected.zoom_move;
    if (on) startMove(); else movePlay = null;
    actions.zoomMove(part.part_id, shot.index, on);          // vẽ lại tab ngay → playMove chạy ở cuối hàm này
  });
  el.querySelector("#zoom-move-play")?.addEventListener("click", () => { startMove(); playMove(prev, part, shot); });
  if (!top && movePlay?.key === moveKey(part, shot)) playMove(prev, part, shot);
  else showAt(Number(inn.value) || 0);
}
