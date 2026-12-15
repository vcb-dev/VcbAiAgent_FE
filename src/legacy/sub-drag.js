// Kéo phụ đề như CapCut (chỉ A4). Phụ đề cháy vào video nên overlay chỉ là "tay nắm" chỉ vị trí; thả ra lưu
// keyframe toạ độ rồi render lại. Keyframe áp từ mốc kéo về sau → các câu sau ăn theo vị trí ấy (user 15/12/2026).
import { api } from "./api-client.js";
import { run, store } from "./editor-store.js";

const X0 = 360, Y0 = 1280 - 150;              // mặc định A4: giữa ngang, đáy ~3cm từ chân
const CLX = [90, 630], CLY = [180, 1250];     // giữ phụ đề trong khung an toàn (khớp clamp phía AI)
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const isA4 = () => (store.job?.template_id || "").toUpperCase().startsWith("A4");

function offsetAt(t) {
  const ks = (store.job?.sub_pos || []).filter((k) => (k.at ?? 0) <= t + 0.01);
  const k = ks.length ? ks[ks.length - 1] : null;      // sub_pos đã sort theo at
  return { dx: k?.dx || 0, dy: k?.dy || 0 };
}

let dragging = false;

export function syncSubDrag() {
  const wrap = document.querySelector(".player-wrap");
  const v = document.getElementById("player");
  if (!wrap || !v) return;
  let h = document.getElementById("sub-drag");
  const show = isA4() && store.job?.render?.status === "done";
  if (!show) { if (h) h.style.display = "none"; return; }
  if (!h) {
    h = document.createElement("div");
    h.id = "sub-drag";
    h.title = "Kéo để chỉnh vị trí phụ đề — áp cho câu này và các câu sau";
    h.innerHTML = '<span class="sd-grip">⠿</span><span>phụ đề</span>';
    wrap.appendChild(h);
    wireDrag(h, wrap, v);
  }
  h.style.display = "";
  if (!dragging) place(h, offsetAt(v.currentTime || 0));
}

function place(h, off) {
  const rx = clamp(X0 + off.dx, CLX[0], CLX[1]), ry = clamp(Y0 + off.dy, CLY[0], CLY[1]);
  h.style.left = (rx / 720 * 100) + "%";
  h.style.top = (ry / 1280 * 100) + "%";
}

function wireDrag(h, wrap, v) {
  let sx = 0, sy = 0, base = { dx: 0, dy: 0 };
  h.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (store.busy) return;
    dragging = true;
    h.classList.add("dragging");
    try { h.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    sx = e.clientX; sy = e.clientY;
    base = offsetAt(v.currentTime || 0);
    h._dx = base.dx; h._dy = base.dy;
  });
  h.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const r = wrap.getBoundingClientRect();
    h._dx = Math.round(clamp(base.dx + (e.clientX - sx) / r.width * 720, CLX[0] - X0, CLX[1] - X0));
    h._dy = Math.round(clamp(base.dy + (e.clientY - sy) / r.height * 1280, CLY[0] - Y0, CLY[1] - Y0));
    place(h, { dx: h._dx, dy: h._dy });
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    h.classList.remove("dragging");
    try { h.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const dx = h._dx | 0, dy = h._dy | 0;
    if (dx === base.dx && dy === base.dy) return;       // không di chuyển → bỏ qua
    const at = v.currentTime || 0;
    run("Đang chỉnh vị trí phụ đề", () => api.subPos(store.job.id, { at, dx, dy }));
  };
  h.addEventListener("pointerup", end);
  h.addEventListener("pointercancel", end);
}
