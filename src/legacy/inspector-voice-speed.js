// Inspector tabs "Giọng" (emotion direction + re-voice) and "Tốc độ & khung" (speed / punch-in zoom).
import { actions, store } from "./editor-store.js";
import { esc, media } from "./format-helpers.js";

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

export function renderSpeedTab(s, part, shot) {
  const sel = shot.selected;
  const step = part.craft_label || (part.craft_step ? part.craft_step.replace(/_/g, " ") : part.role_label);
  const cutBar = `<div class="sec-title" style="margin-top:4px">Cắt ghép · ${esc(part.role_label)}</div>
    <div class="chips"><button class="small-btn" id="split-shot" ${store.busy ? "disabled" : ""} title="Ctrl+B">✂ Tách shot</button>
      <button class="small-btn" id="delete-shot" ${store.busy || part.shots.length < 2 ? "disabled" : ""} title="Delete">🗑 Xoá shot</button></div>`;
  if (sel.kind !== "clip") return cutBar + '<p class="hint">Shot đang dùng đề xuất AI — kéo footage thật thả vào timeline để cắt source.</p>';
  const clip = s.job.clips[sel.clip_id] || {};
  const zoom = sel.zoom || 1;
  const [lo, hi0] = clip.usable?.length === 2 ? clip.usable : [0, 0];
  const speed = sel.speed || 1;
  const srcIn = Number(sel.src_in) || lo;
  const guessEnd = hi0 > lo + 0.4 ? hi0 : Math.max(srcIn + shot.duration * speed + 4, 8);
  const srcOut = Math.min(guessEnd, srcIn + shot.duration * speed);
  return `${cutBar}
    <div class="part-head" style="margin-top:12px"><h3>${esc(step)}</h3><span class="chip">shot ${shot.index + 1} · ${shot.duration.toFixed(1)}s</span></div>
    <p class="hint" style="margin:6px 0">Source của cảnh này. Kéo để chọn lấy từ giây nào đến giây nào. Ô xem bên trái phát đúng đoạn đang chọn.</p>
    <div id="trim-stage" style="position:relative;width:100%;line-height:0;overflow:hidden;background:#000;border-radius:6px">
      <video id="trim-preview" src="${media(clip.proxy)}" muted playsinline preload="auto" style="width:100%;max-height:220px;background:#000;display:block;transform-origin:center center;will-change:transform"></video>
      <div id="punch-pad" style="position:absolute;inset:0;display:none;cursor:move;touch-action:none">
        <div id="punch-dot" style="position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border:2px solid rgba(255,255,255,.95);border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,.55),0 0 6px rgba(0,0,0,.6);pointer-events:none"></div>
      </div>
    </div>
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
    <p class="hint" id="punch-hint" style="margin:6px 0 0">${zoom > 1 ? "Kéo trong ô xem để chọn tâm phóng (ví dụ kéo tới vật bên phải)." : "Kéo thanh trên để phóng khung; phóng > 1× rồi kéo trong ô xem để chọn tâm."}</p>`;
}

export function wireSpeedTab(el, part, shot) {
  el.querySelector("#split-shot")?.addEventListener("click", () => actions.split(part.part_id, shot.index));
  el.querySelector("#delete-shot")?.addEventListener("click", () => actions.deleteShot(part.part_id, shot.index));
  if (shot.selected.kind !== "clip") return;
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

  // Punch-in: thanh zoom phóng LIVE ngay trên ô xem; khi zoom > 1, kéo trong ô xem để chọn TÂM phóng
  // (zoom_x/zoom_y, 0..1, mặc định 0.5/0.5 = giữa, trùng hệt hành vi render cũ). Preview phóng quanh tâm đã chọn.
  const pad = el.querySelector("#punch-pad");
  const dot = el.querySelector("#punch-dot");
  const hint = el.querySelector("#punch-hint");
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  let zx = num(shot.selected.zoom_x, 0.5);
  let zy = num(shot.selected.zoom_y, 0.5);
  const curZoom = () => Number(zoomInput?.value) || 1;
  const clampCenter = (v, z) => { const h = 0.5 / z; return Math.min(1 - h, Math.max(h, Math.min(1, Math.max(0, v)))); };
  const contentBox = () => {                                   // vùng video thật trong khung (trừ letterbox)
    const ew = prev.clientWidth || 1;
    const eh = prev.clientHeight || 1;
    const vw = prev.videoWidth || ew;
    const vh = prev.videoHeight || eh;
    const scale = Math.min(ew / vw, eh / vh) || 1;
    const cw = vw * scale;
    const ch = vh * scale;
    return { ox: (ew - cw) / 2, oy: (eh - ch) / 2, cw, ch };
  };
  const applyPreview = () => {
    if (!prev) return;
    const z = curZoom();
    if (z <= 1) {
      prev.style.transform = "";
      if (pad) pad.style.display = "none";
      if (hint) hint.textContent = "Kéo thanh trên để phóng khung; phóng > 1× rồi kéo trong ô xem để chọn tâm.";
      return;
    }
    zx = clampCenter(zx, z);
    zy = clampCenter(zy, z);
    const { ox, oy, cw, ch } = contentBox();
    const fx = ox + zx * cw;                                   // tâm phóng (px trong khung)
    const fy = oy + zy * ch;
    prev.style.transformOrigin = `${fx.toFixed(2)}px ${fy.toFixed(2)}px`;
    prev.style.transform = `scale(${z})`;                      // phóng quanh tâm đã chọn → thấy ngay
    if (pad) pad.style.display = "block";
    if (dot) { dot.style.left = `${fx.toFixed(2)}px`; dot.style.top = `${fy.toFixed(2)}px`; }
    if (hint) hint.textContent = "Kéo trong ô xem để chọn tâm phóng (ví dụ kéo tới vật bên phải).";
  };
  const setCenterFromEvent = (e) => {
    const z = curZoom();
    if (z <= 1) return;
    const r = prev.getBoundingClientRect();
    const { ox, oy, cw, ch } = contentBox();
    zx = clampCenter((e.clientX - r.left - ox) / cw, z);
    zy = clampCenter((e.clientY - r.top - oy) / ch, z);
    applyPreview();
  };
  let dragging = false;
  pad?.addEventListener("pointerdown", (e) => { dragging = true; pad.setPointerCapture?.(e.pointerId); setCenterFromEvent(e); e.preventDefault(); });
  pad?.addEventListener("pointermove", (e) => { if (dragging) setCenterFromEvent(e); });
  const endDrag = () => { dragging = false; };
  pad?.addEventListener("pointerup", endDrag);
  pad?.addEventListener("pointercancel", endDrag);
  prev?.addEventListener("loadedmetadata", applyPreview);
  zoomInput?.addEventListener("input", () => {
    el.querySelector("#zoom-out").textContent = `${Number(zoomInput.value).toFixed(2)}×`;
    applyPreview();
  });
  applyPreview();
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
    const zVal = Number(zoomInput?.value || shot.selected.zoom || 1);
    actions.choose(part.part_id, shot.index, {
      kind: "clip", clip_id: shot.selected.clip_id, speed: Number(speed.toFixed(2)),
      zoom: zVal, zoom_x: Number(clampCenter(zx, zVal).toFixed(3)), zoom_y: Number(clampCenter(zy, zVal).toFixed(3)),
      src_in: Number(a.toFixed(2)), manual: true,
    });
  });
  showAt(Number(inn.value) || 0);
}
