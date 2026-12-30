// Phóng khung (punch-in) xem trước + chọn tâm NGAY TRÊN preview giữa (#player), không phải ô nhỏ bên "Cắt & khung".
// Khi đổi mức phóng, cảnh đang chọn phóng live (live-cut.js) quanh tâm đã chọn; kéo trong preview giữa để đổi tâm (zoom_x/zoom_y, 0..1 của
// khung 9:16 — khớp hệt render vì server punch trên đúng khung 9:16 đó). Thanh zoom vẫn nằm ở panel; lưu khi "Dùng đoạn này".

let state = null;   // một preview tại một thời điểm

const clampCenter = (v, z) => { const h = 0.5 / z; return Math.min(1 - h, Math.max(h, Math.min(1, Math.max(0, v)))); };

/** Gỡ preview phóng khỏi #player (gọi khi đổi cảnh, đổi tab, hoặc rời "Cắt & khung"). */
export function clearPunchPreview() {
  if (!state) return;
  const { player, pad, onPlay, onPause } = state;
  if (player) {
    player.removeEventListener("play", onPlay);
    player.removeEventListener("pause", onPause);
  }
  pad?.remove();
  state.show?.(null);
  state = null;
}

/** Bật preview phóng cho một cảnh clip. opts: { getZoom():number, zoom, zoomX, zoomY, show(khung|null), area }.
 *  area: [đầu, cao] theo % chiều cao, khi chỉ chỉnh một nửa của khối 1/2.
 *  Trả { refresh(), getCenter() } hoặc null nếu chưa có player. */
export function mountPunchPreview(opts) {
  clearPunchPreview();
  const wrap = document.querySelector(".player-wrap");
  const player = document.getElementById("player");
  if (!wrap || !player) return null;

  const pad = document.createElement("div");
  pad.id = "punch-pad-main";
  pad.style.cssText = "position:absolute;left:0;right:0;z-index:6;cursor:move;touch-action:none;display:none";
  const [y0, tall] = opts.area || [0, 100];
  pad.style.top = `${y0}%`;
  pad.style.height = `${tall}%`;
  const dot = document.createElement("div");
  dot.style.cssText = "position:absolute;width:20px;height:20px;margin:-10px 0 0 -10px;border:2px solid rgba(255,255,255,.95);"
    + "border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,.55),0 0 8px rgba(0,0,0,.6);pointer-events:none";
  pad.appendChild(dot);
  wrap.appendChild(pad);

  state = { wrap, player, pad, dot, getZoom: opts.getZoom, show: opts.show,
            zx: Number.isFinite(opts.zoomX) ? opts.zoomX : 0.5,
            zy: Number.isFinite(opts.zoomY) ? opts.zoomY : 0.5 };

  // Khung đã lưu thì bản dựng (hoặc lớp phủ của cảnh vừa sửa) đang hiện đúng rồi; chỉ phủ thêm khi người dùng kéo khác đi.
  const saved = Math.max(Number(opts.zoom) || 1, 1), sx = state.zx, sy = state.zy;
  const same = (z, cx, cy) => Math.abs(z - saved) < 0.005 && (z <= 1 || (Math.abs(cx - clampCenter(sx, z)) < 0.002 && Math.abs(cy - clampCenter(sy, z)) < 0.002));
  const apply = () => {
    if (!state) return;
    const z = Math.max(state.getZoom(), 1);
    if (!player.paused) { pad.style.display = "none"; return; }   // đang phát: onPlay đã thôi phủ
    const cx = clampCenter(state.zx, z);
    const cy = clampCenter(state.zy, z);
    state.show?.(same(z, cx, cy) ? null : { zoom: z, zoom_x: cx, zoom_y: cy });
    if (!(z > 1)) { pad.style.display = "none"; return; }
    pad.style.display = "block";
    dot.style.left = `${(cx * 100).toFixed(2)}%`;
    dot.style.top = `${(cy * 100).toFixed(2)}%`;
  };
  const setFromEvent = (e) => {
    const z = state.getZoom();
    if (!(z > 1)) return;
    const r = pad.getBoundingClientRect();
    if (!r.width || !r.height) return;
    state.zx = clampCenter((e.clientX - r.left) / r.width, z);
    state.zy = clampCenter((e.clientY - r.top) / r.height, z);
    apply();
  };
  let dragging = false;
  const onDown = (e) => { if (!(state.getZoom() > 1)) return; dragging = true; setFromEvent(e); try { pad.setPointerCapture?.(e.pointerId); } catch { /* no active pointer */ } e.preventDefault(); };
  const onMove = (e) => { if (dragging) setFromEvent(e); };
  const onUp = () => { dragging = false; };
  pad.addEventListener("pointerdown", onDown);
  pad.addEventListener("pointermove", onMove);
  pad.addEventListener("pointerup", onUp);
  pad.addEventListener("pointercancel", onUp);
  // Khi phát cả timeline, bỏ phóng để không zoom nhầm các cảnh khác; dừng lại thì phóng cảnh đang chọn lại.
  const onPlay = () => { state?.show?.(null); pad.style.display = "none"; };
  const onPause = () => apply();
  player.addEventListener("play", onPlay);
  player.addEventListener("pause", onPause);
  state.onPlay = onPlay;
  state.onPause = onPause;

  if (player.paused) apply();
  return {
    refresh: apply,
    getCenter: () => { const z = Math.max(state.getZoom(), 1.0001); return { zx: clampCenter(state.zx, z), zy: clampCenter(state.zy, z) }; },
  };
}
