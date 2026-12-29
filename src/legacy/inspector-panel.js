// Right pane (CapCut "properties"): tabs Cảnh | Giọng | Tốc độ & khung for the selected part/shot.
import { actions, currentPart, currentShot, emit, run, setUi, store, toast } from "./editor-store.js";
import { esc, fmtTime, media, GEN_LABEL, STATUS_CHIP, STATUS_LABEL } from "./format-helpers.js";
import { renderSpeedTab, renderVoiceTab, wireSpeedTab, wireVoiceTab } from "./inspector-voice-speed.js";
import { keepPending, onCaptionRepaint, renderCaptions } from "./caption-panel.js";
import { slotLabels } from "./timeline-view.js";
import { clearPunchPreview } from "./punch-on-player.js";
import { ensureHuykVoices, mountVoiceStudio } from "./script-panel.js";
import { openWebSearch } from "./web-search.js";
import { api } from "./api-client.js";
import { isA4 } from "./sub-drag.js";

// A4 (công thức chế tác): panel Cảnh cho tải source riêng thay 1 đoạn, không dùng "Tìm hình trên mạng" như A1/A2.
// isA4 xét cả tuyến của video: template tự đặt tên (vd "Tanh") vẫn là A4, chỉ nhìn template_id thì mất nút tải.

const TABS = [["scene", "Cảnh"], ["voice", "Giọng"], ["subs", "Phụ đề"], ["speed", "Cắt & khung"]];
const SCOPE_BADGE = { product: "ĐÚNG SPU", shared: "CHUNG VCB", collected: "SƯU TẦM", web: "TỪ MẠNG", remix: "VIDEO GỐC" };
const PAGE = 6;
const shownExtra = new Map();
const $ = (id) => document.getElementById(id);

function clipOf(job, id) {
  return job.clips?.[id] || (store.boot?.library || []).find((c) => c.id === id) || {};
}

// Tải source của mình thay đúng đoạn A4 đang chọn: upload (gắn công đoạn + mã SP, lưu R2) rồi đặt vào shot.
async function uploadSource(part, shot, file, btnEl) {
  if (store.busy) return;
  toast(`Đang tải lên ${file.name}…`, false);
  if (btnEl) btnEl.textContent = "Đang tải lên…";
  let ok = false;
  await run("Đang tải source lên", async () => {
    const onProg = (p) => { store.busy = `Đang tải source lên ${Math.round(p * 100)}%`; emit(); };
    const clip = await api.upload(file, onProg, { craftStep: part.craft_step || "", productSet: store.job?.sku || "" });
    store.busy = "Đang xử lý source…"; emit();
    store.boot.library.unshift(clip);
    const job = await api.select(store.job.id, { part_id: part.part_id, shot_index: shot.index, option: half(part) === "top"
      ? { kind: "clip", clip_id: clip.id, half: "top" } : { kind: "clip", clip_id: clip.id, manual: true, whole_part: true } });
    ok = true;
    return job;
  });
  if (ok) toast("Đã thay đoạn bằng source bạn tải lên · đang dựng lại preview", false);
  else if (btnEl) btnEl.textContent = "Tải source lên…";
}

function altList(job, part) {
  const base = part.candidates || [];
  const have = new Set(base.map((c) => c.clip_id));
  const step = part.craft_step || "";
  const role = part.role || "";
  const roleScore = (c) => (c.roles?.[role] || 0);
  const extra = (store.boot?.library || []).filter((c) => {
    if (!c?.id || have.has(c.id) || c.upload_kind === "image") return false;
    if (role === "huyk_talk" || role === "huyk_silent") {
      return c.library === "huyk" && (!step || !c.craft_step || c.craft_step === step);
    }
    if (role === "craft") {
      if (!c.craft_step) return false;                                       // chỉ clip có công đoạn
      if (step && c.craft_step !== step) return false;
      if (job.sku && c.product_set && c.product_set !== job.sku) return false;
      return true;
    }
    if (role === "shop") return c.library === "cua_hang";
    if (role === "split") return c.product_set === job.sku && (c.craft_step === "hoan_thien" || (c.roles?.product_final || 0) >= 0.5);
    if (role === "product_final") {
      return c.craft_step === "hoan_thien" || roleScore(c) >= 0.5;
    }
    if (role === "product_hero" || role === "hook" || role === "hook_visual") {
      return roleScore(c) >= 0.3 || (!c.craft_step && c.product_set === job.sku);
    }
    if (role === "content_illustration") {
      return roleScore(c) >= 0.3 || c.library === "web" || c.library === "illus" || !c.craft_step;
    }
    if (role === "outro") return c.library === "huyk" || roleScore(c) >= 0.3;
    // fallback: loại clip chế tác khỏi parts khác để không hiển thị nhầm.
    return !c.craft_step;
  }).slice(0, 36);
  return base.concat(extra.map((c) => ({
    kind: "clip", clip_id: c.id, score: 0, manual: true,
    scope: c.library === "huyk" || c.library === "cua_hang" ? "shared" : c.rights === "collected" ? "collected" : "product",
    reason: c.step_label || "Thêm từ kho",
  })));
}

function clipCard(job, cand, selectedId) {
  const clip = clipOf(job, cand.clip_id);
  return `<div class="card${cand.clip_id === selectedId ? " selected" : ""}" data-clip="${cand.clip_id}" title="${esc(clip.description_vi)}">
    <span class="badge">${clip.library === "web" ? "TỪ MẠNG" : cand.manual ? "THỦ CÔNG" : SCOPE_BADGE[cand.scope] || ""}</span>${clip.web?.copyright ? '<span class="badge cr">BẢN QUYỀN</span>' : ""}
    <img class="thumb" src="${media(clip.thumb)}" data-proxy="${media(clip.proxy)}" data-t="${clip.best_moment_s || 0}" alt="">
    <div class="meta"><b>${esc(clip.name || "")}</b><div class="score"><i style="width:${Math.round(Math.min(cand.score, 1) * 100)}%"></i></div>${esc(cand.reason)}</div></div>`;
}

// Khối 1/2: đang sửa nửa nào của khung (mặc định nửa trên).
const halfOf = new Map();
const half = (part) => (part.role === "split" ? halfOf.get(part.part_id) || "top" : null);

function currentBlock(job, part, shot) {
  const sel = half(part) === "top" && shot.selected.top ? { ...shot.selected.top, kind: "clip", speed: 1 } : shot.selected;
  if (sel.kind !== "clip") {
    const gen = (part.gen_options || []).find((g) => g.gen_id === sel.gen_id);
    return `<div class="gen-card"><b>${esc(GEN_LABEL[gen?.type] || "Thiếu footage")}</b><p>Trong video hiển thị khung chờ ghi rõ prompt & chi phí; production sẽ gọi API generate.</p></div>`;
  }
  const clip = clipOf(job, sel.clip_id);
  const end = sel.src_in + shot.duration * sel.speed;
  return `<div class="current"><video src="${media(clip.proxy)}#t=${sel.src_in},${end.toFixed(2)}" poster="${media(clip.thumb)}" preload="auto" muted loop playsinline></video>
    <div class="hint"><b style="color:var(--ink)">${esc(clip.name)}</b><br>Nguồn ${sel.src_in.toFixed(1)}s → ${end.toFixed(1)}s · ${sel.speed}×${sel.zoom ? ` · zoom ${sel.zoom}×` : ""}<br>
      ${clip.library === "web" ? webInfo(clip) : `${esc(clip.folder)} · ${esc(clip.product_set || "footage chung")}<br><i>${esc(clip.description_vi || "")}</i>`}</div></div>`;
}

function webInfo(clip) {
  const w = clip.web || {};
  return `Minh hoạ từ mạng · <b>${esc(w.via || w.source || "")}</b>${w.score != null ? ` · khớp ${w.score}%` : ""}${w.license ? ` · ${esc(w.license)}` : ""}<br>
    ${w.page ? `<a href="${esc(w.page)}" target="_blank" rel="noopener">Mở trang nguồn</a>` : ""}${w.copyright ? ' <span class="ws-cr">Có bản quyền · cân nhắc trước khi chạy ads</span>' : ""}`;
}

function sceneTab(job, part, shot) {
  const top = half(part) === "top";
  const selClip = top ? shot.selected.top?.clip_id : shot.selected.kind === "clip" ? shot.selected.clip_id : null;
  const key = `${part.part_id}:${shot.index}`;
  const alts = top ? part.top_candidates || [] : altList(job, part);
  const halfTabs = half(part) ? `<div class="chips" style="margin-top:8px">${[["top", "Nửa trên · Cửa hàng"], ["bottom", "Nửa dưới · Sản phẩm"]].map(([k, l]) =>
    `<button class="small-btn ${half(part) === k ? "on" : ""}" data-half="${k}">${l}</button>`).join("")}</div>` : "";
  const n = Math.min(alts.length, shownExtra.get(key) || PAGE);
  const shotTabs = part.shots.length > 1 ? `<div class="chips" style="margin-top:8px">${part.shots.map((s) =>
    `<button class="small-btn ${s.index === shot.index ? "on" : ""}" data-shot-tab="${s.index}">Shot ${s.index + 1}</button>`).join("")}</div>` : "";
  return `<div class="part-head"><h3>${esc(part.role_label)}${part.craft_step ? " · " + esc(part.craft_step.replace(/_/g, " ")) : ""}</h3>
      <span class="chip ${STATUS_CHIP[part.status] || ""}">${STATUS_LABEL[part.status] || part.status}</span></div>
    <div class="hint">${part.part_id.toUpperCase()} · ${fmtTime(part.start)} → ${fmtTime(part.start + part.duration)} (${part.duration.toFixed(1)}s)${part.alt_roles?.length ? ` · "X" thay thế: ${part.alt_roles.join(", ")}` : ""}</div>
    ${part.vo_text ? `<div class="vo">${esc(part.vo_text)}</div>` : ""}${halfTabs}${shotTabs}
    <div class="sec-title" style="margin-top:12px">Đang dùng · shot ${shot.index + 1}/${part.shots.length}</div>${currentBlock(job, part, shot)}
    ${isA4(job)
      ? `<button type="button" class="small-btn" data-upsrc style="margin-top:10px;width:100%">Tải source lên…</button>
         <input type="file" accept="video/*,image/*" data-upsrc-input hidden>`
      : `<button type="button" class="small-btn ws-open" data-websearch style="margin-top:10px;width:100%">Tìm hình trên mạng…</button>`}
    <div class="sec-title" style="margin-top:14px">Đổi cảnh (${alts.length}) <span class="hint">rê chuột để xem</span></div>
    <div class="cards">${alts.slice(0, n).map((c) => clipCard(job, c, selClip)).join("") || '<p class="hint">Kho chưa có footage phù hợp — chọn từ tab Footage.</p>'}</div>
    ${n < alts.length ? `<button type="button" class="small-btn" data-more style="width:100%;margin-top:8px">Xem thêm</button>` : ""}`;
}

function wireScene(el, part, shot) {
  el.querySelectorAll("[data-half]").forEach((b) => b.addEventListener("click", () => {
    halfOf.set(part.part_id, b.dataset.half);
    lastKey = "";
    renderInspector(store);
  }));
  el.querySelectorAll("[data-shot-tab]").forEach((b) => b.addEventListener("click", () => setUi({ sel: { part: part.part_id, shot: Number(b.dataset.shotTab) } })));
  const known = new Set((part.candidates || []).map((c) => c.clip_id));
  el.querySelectorAll(".card[data-clip]").forEach((card) => {
    card.addEventListener("click", () => !store.busy && actions.choose(part.part_id, shot.index, half(part) === "top"
      ? { kind: "clip", clip_id: card.dataset.clip, half: "top" }
      : { kind: "clip", clip_id: card.dataset.clip, manual: !known.has(card.dataset.clip) }));
    const img = card.querySelector("img");
    card.addEventListener("mouseenter", () => {          // hover preview: play the proxy from its best moment
      const v = Object.assign(document.createElement("video"), { src: `${img.dataset.proxy}#t=${img.dataset.t}`, muted: true, autoplay: true, loop: true, playsInline: true, className: "thumb" });
      card.replaceChild(v, card.querySelector(".thumb"));
    });
    card.addEventListener("mouseleave", () => card.replaceChild(img, card.querySelector(".thumb")));
  });
  el.querySelector("[data-websearch]")?.addEventListener("click", () => !store.busy && openWebSearch(store.job, part, shot));
  const upBtn = el.querySelector("[data-upsrc]"), upInput = el.querySelector("[data-upsrc-input]");
  if (upBtn && upInput) {
    upBtn.addEventListener("click", () => { if (!store.busy) upInput.click(); });
    upInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (file) uploadSource(part, shot, file, upBtn);
    });
  }
  el.querySelector("[data-more]")?.addEventListener("click", () => {
    const key = `${part.part_id}:${shot.index}`;
    shownExtra.set(key, (shownExtra.get(key) || PAGE) + PAGE);
    lastKey = "";
    renderInspector(store);
  });
  const cur = el.querySelector(".current video");   // keep the poster until a real frame is decoded (no black box)
  cur?.addEventListener("loadeddata", () => cur.play().catch(() => {}), { once: true });
}

export function initInspector() {
  lastKey = "";
  onCaptionRepaint(() => renderInspector(store));
  $("insp-tabs").innerHTML = TABS.map(([id, label]) => `<button class="insp-tab" data-insp="${id}">${label}</button>`).join("");
  $("insp-tabs").querySelectorAll("[data-insp]").forEach((b) => b.addEventListener("click", () => setUi({ inspTab: b.dataset.insp })));
}

let lastKey = "";
function renderVoiceStudio(s) {
  const el = $("inspector");
  if (!el.querySelector("#voice-studio")) {
    el.innerHTML = `<div id="voice-studio"></div><div id="voice-part"></div>`;
    mountVoiceStudio(el.querySelector("#voice-studio"));
  }
  ensureHuykVoices();
  const part = currentPart();
  const partEl = el.querySelector("#voice-part");
  const html = s.job && part?.vo ? renderVoiceTab(s, part) : "";
  if (partEl.dataset.html !== html) {
    partEl.innerHTML = html;
    partEl.dataset.html = html;
    if (html) wireVoiceTab(partEl, part);
  }
}

export function renderInspector(s) {
  keepPending();
  document.querySelectorAll(".insp-tab").forEach((b) => b.classList.toggle("active", b.dataset.insp === s.inspTab));
  const el = $("inspector"), part = currentPart(), shot = currentShot();
  if (s.inspTab === "voice") {
    clearPunchPreview();
    renderVoiceStudio(s);
    lastKey = "voice";
    return;
  }
  if (!s.job || !part || !shot) {
    clearPunchPreview();
    if (el.querySelector("#voice-studio") || !el.querySelector("p")) {
      el.innerHTML = '<p class="muted pad">Chọn một cảnh trên timeline để chỉnh.</p>';
    }
    lastKey = "";
    return;
  }
  if (s.inspTab === "subs") {
    clearPunchPreview();
    renderCaptions(el, s, slotLabels(s.job.parts));
    lastKey = "subs";
    return;
  }
  const more = shownExtra.get(`${part.part_id}:${shot.index}`) || PAGE;
  // Tab Cắt & khung không vẽ lại khi bản dựng nền xong: người dùng có thể đang kéo thanh chọn giây.
  const key = JSON.stringify([s.inspTab, s.sel, s.job.id, s.inspTab === "speed" ? "" : s.job.render.revision, s.busy, more,
    part.shots.map((x) => (s.inspTab === "speed" ? [x.duration, ...["kind", "clip_id", "src_in", "speed", "zoom", "zoom_x", "zoom_y", "zoom_move"].map((k) => x.selected[k])] : x.selected))]);
  if (key === lastKey) return;                // avoid restarting preview videos on unrelated updates
  lastKey = key;
  clearPunchPreview();                        // đổi cảnh/tab/bản dựng: gỡ phóng khung trên preview giữa; tab "Cắt & khung" sẽ bật lại
  const tabs = { scene: () => sceneTab(s.job, part, shot), voice: () => renderVoiceTab(s, part), speed: () => renderSpeedTab(s, part, shot) };
  el.innerHTML = tabs[s.inspTab]();
  if (s.inspTab === "scene") wireScene(el, part, shot);
  if (s.inspTab === "voice") wireVoiceTab(el, part);
  if (s.inspTab === "speed") wireSpeedTab(el, part, shot);
}
