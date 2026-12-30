// CapCut-style multi-track timeline: track headers with toggles, parts, picture shots, subtitles, VO, music, SFX, logo.
import { actions, applyJob, run, setUi, store, toast } from "./editor-store.js";
import { openWebSearch } from "./web-search.js";
import { api } from "./api-client.js";
import { esc, fmtTime, media, GEN_LABEL } from "./format-helpers.js";
import { peek } from "./live-cut.js";
import { openCaption } from "./caption-panel.js";
import { uploadFiles } from "./library-panel.js";

let pxPerSec = 20;
let playheadEl = null;
const HEAD = 132;

function block(cls, start, dur, inner, attrs = "", extraStyle = "") {
  const style = `left:${start * pxPerSec}px;width:${Math.max(dur * pxPerSec - 2, 3)}px;${extraStyle}`;
  return `<div class="tl-block ${cls}" style="${style}" ${attrs}>${inner}</div>`;
}

function shotBlock(job, shot, active) {
  const sel = shot.selected;
  const isActive = active.part === shot.part_id && active.shot === shot.index ? " active" : "";
  const attrs = `data-part="${shot.part_id}" data-shot="${shot.index}" title="${fmtTime(shot.start)} · ${shot.duration.toFixed(1)}s"`;
  if (sel.kind === "clip") {
    const clip = job.clips[sel.clip_id] || {};
    const fx = [sel.speed && Math.abs(sel.speed - 1) > 0.01 ? `${sel.speed}×` : "", sel.zoom > 1 ? `⊕${sel.zoom}` : "", sel.zoom_move ? `↗${Math.round(sel.zoom_move * 100)}%` : ""].filter(Boolean).join(" ");
    const part = job.parts.find((p) => p.part_id === shot.part_id);
    const trimmable = part && part.shots.length > 1 && part.shots.every((x) => x.selected.kind === "clip");
    const top = sel.top && job.clips[sel.top.clip_id];        // khối 1/2: ô timeline cũng chia đôi
    const pic = top ? `background-image:url('${media(top.thumb)}'),url('${media(clip.thumb)}');background-size:100% 50%,100% 50%;background-position:top,bottom;background-repeat:no-repeat`
      : `background-image:url('${media(clip.thumb)}')`;
    const lib = clip.library === "huyk" ? "huyk" : clip.library === "upload" ? "upload" : clip.rights === "collected" ? "collected" : "";
    return block(`shot${lib ? " " + lib : ""}${isActive}`, shot.start, shot.duration,
      `<span class="tag">${esc(top ? "1/2" : clip.library === "cua_hang" ? "CỬA HÀNG" : lib === "huyk" ? "HUYK" : lib === "upload" ? "TẢI LÊN" : lib === "collected" ? "SƯU TẦM" : clip.product_set || "VCB")}</span>${fx ? `<span class="fx">${fx}</span>` : ""}`
      + (trimmable ? '<i class="tl-trim" data-trim title="Kéo để chỉnh độ dài shot"></i>' : ""),
      `${attrs} draggable="true" data-clip="${esc(sel.clip_id)}"`, pic);
  }
  const gen = job.parts.flatMap((p) => p.gen_options || []).find((g) => g.gen_id === sel.gen_id);
  const label = sel.kind === "gen" ? (gen?.type === "shoot_request" ? "⚑ QUAY BỔ SUNG" : "AI") : "⚠ THIẾU";
  return block(`${sel.kind === "gen" ? "shot gen" : "shot missing"}${isActive}`, shot.start, shot.duration,
    `<b>${label}</b><br><small>${esc(GEN_LABEL[gen?.type] || "")}</small>`, attrs);
}

function head(name, toggle) {
  if (!toggle) return `<div class="tl-head"><span class="name">${name}</span></div>`;
  const [key, on, icons] = toggle;
  return `<div class="tl-head"><span class="name">${name}</span>
    <button class="${on ? "" : "off"}" data-track-toggle="${key}" title="Bật/tắt" ${store.busy ? "disabled" : ""}>${on ? icons[0] : icons[1]}</button></div>`;
}

function row(name, html, cls = "", toggle = null) {
  const muted = toggle && !toggle[1] ? " muted" : "";
  return `<div class="tl-row ${cls}${muted}">${head(name, toggle)}${html}</div>`;
}

export function renderTimeline(container, s) {
  const job = s.job;
  if (!job) { container.innerHTML = '<p class="muted pad">Timeline sẽ hiện sau khi dựng video.</p>'; return; }
  const cfg = job.settings || {};
  const T = job.timeline.duration;
  const outro = job.lang === "vi" && job.outro && cfg.outro !== false ? job.outro : null;     // HuyK outro appended at render (VN only)
  const TT = T + (outro ? outro.duration : 0);
  pxPerSec = Math.max(12, Math.floor((container.clientWidth - HEAD - 20) / Math.max(TT, 1))) * s.zoom;
  const width = TT * pxPerSec;
  const step = s.zoom >= 2 ? 1 : 5;
  const ticks = Array.from({ length: Math.ceil(TT / step) + 1 }, (_, i) => `<span style="left:${i * step * pxPerSec}px">${i * step}s</span>`).join("");
  const labels = slotLabels(job.parts);
  const parts = job.parts.map((p, i) => block(`part ${p.status}`, p.start, p.duration,
    `<span class="pt-l"><b>${esc(labels[i])}</b>${a2Badge(p, job)}</span>${voOf(job, p) && p.duration * pxPerSec > 125 ? `<span class="pt-vo" title="Thời lượng giọng đọc của đoạn">🎙${voOf(job, p).duration.toFixed(1)}s</span>` : ""}<i class="pt-caret" aria-hidden="true">▾</i>`,
    `data-part="${p.part_id}" data-shot="0" data-src="1" draggable="true" title="${esc(labels[i])} · bấm để đổi cảnh · kéo để đổi thứ tự khối"`)).join("");
  const shots = job.timeline.shots.map((sh) => shotBlock(job, sh, s.sel)).join("")
    + (outro ? block("shot outro", T, outro.duration, `<span class="tag">OUTRO · ${esc(outro.label)}</span>`, `data-seek="${T}" title="Outro tự ghép · ${outro.duration.toFixed(1)}s · bấm để xem outro"`,
      `background-image:url('${media(outro.thumb)}');cursor:pointer`) : "");
  const subs = job.timeline.subtitles.map((c, i) => block(`sub${s.inspTab === "subs" && s.subSel === i ? " active" : ""}`, c.start, c.end - c.start, esc(c.text),
    `data-cue="${i}" title="${esc(c.text)} · bấm để sửa phụ đề"`)).join("");
  const vo = job.timeline.vo.map((v) => block("voice", v.start, v.duration, `🎙 ${v.direction ? esc(v.direction) : ""} ${v.duration.toFixed(1)}s`)).join("");
  const logo = (job.lang === "vi" && cfg.logo !== false ? job.timeline.logo : []).map((l) => block("logo", l.start, l.end - l.start, "◆ logo HuyK")).join("");
  const music = block("music", 0, T, `♪ ${esc(s.boot.music.find((m) => m.id === cfg.music_track)?.name || "nhạc nền")} · ${Math.round((cfg.music_volume ?? 0.32) * 100)}% · tự hạ khi có giọng`);
  container.innerHTML = `<div class="tl-inner" style="width:${width + HEAD + 20}px">
    <div class="tl-ruler" style="width:${width}px">${ticks}</div>
    ${row(job.lipsync?.status === "pending" ? '<span class="is-busy" title="HeyGen đang tạo HuyK nhép miệng (vài phút), xong video tự dựng lại có HuyK">Đang tạo HuyK nhép miệng…</span>'
      : job.web_pending ? '<span class="is-busy" title="AI đang tìm hình trên mạng / vẽ ảnh AI cho các đoạn minh hoạ, xong sẽ tự dựng lại">Đang tìm hình…</span>'
      : job.family === "A5" && job.lipsync?.status === "error" ? `<span title="${esc((job.lipsync.errors || []).join(" · ") || "HeyGen lỗi")} · câu mở đầu giữ hình đang có">HuyK nhép miệng lỗi</span>` : "Phần kịch bản", parts, "parts")}
    ${row("Văn bản", subs, "", ["subtitles", cfg.subtitles !== false, ["👁", "🚫"]])}
    ${row("Hình chính", shots, "main")}
    ${row("Lồng tiếng", vo)}
    ${row("Nhạc nền", music, "", ["music", (cfg.music_volume ?? 0.32) > 0, ["🔊", "🔇"]])}
    ${row("Logo", logo, "", ["logo", cfg.logo !== false, ["👁", "🚫"]])}
    <div class="tl-playhead" style="transform:translateX(${HEAD}px)"></div></div>`;
  playheadEl = container.querySelector(".tl-playhead");
  if (openPid) requestAnimationFrame(placeMenu);
  container.querySelectorAll(".tl-block[data-part]").forEach((el) => el.addEventListener("click", (e) => {
    if (el.dataset.slipped === "1") { delete el.dataset.slipped; return; }
    const part = job.parts.find((p) => p.part_id === el.dataset.part);
    const shot = Number(el.dataset.shot);
    const patch = { sel: { part: el.dataset.part, shot }, seekTo: part?.shots[shot]?.start ?? part?.start };
    if (el.closest(".tl-row.main")) patch.inspTab = "speed";
    setUi(patch, "seek");
    if (el.dataset.src) openSourceMenu(job, el.dataset.part);
  }));
  container.querySelectorAll(".tl-block[data-cue]").forEach((el) => el.addEventListener("click", () => openCaption(Number(el.dataset.cue))));
  // Khối Outro không phải 1 "phần" kịch bản (ghép ở cuối khi dựng) → cho bấm để tua player tới outro mà xem
  container.querySelectorAll(".tl-block.outro[data-seek]").forEach((el) => el.addEventListener("click", () =>
    setUi({ seekTo: Number(el.dataset.seek) }, "seek")));
  // Kéo đổi THỨ TỰ các khối kịch bản (hàng "Phần kịch bản"). Chỉ sắp lại cho RIÊNG video này (job.parts),
  // không đụng template tổng. Shot hình + giọng đọc + phụ đề của khối tự đi theo khi dựng lại.
  let dragPid = null;
  container.querySelectorAll(".tl-row.parts .tl-block[data-part]").forEach((el) => {
    el.addEventListener("dragstart", (e) => {
      if (store.busy) { e.preventDefault(); return; }
      dragPid = el.dataset.part;
      e.dataTransfer.setData("text/vcb-part", dragPid);
      e.dataTransfer.effectAllowed = "move";
      document.body.classList.add("dragging-part");
    });
    el.addEventListener("dragend", () => {
      document.body.classList.remove("dragging-part");
      dragPid = null;
      container.querySelectorAll(".tl-row.parts .tl-block.drop-on").forEach((n) => n.classList.remove("drop-on"));
    });
    el.addEventListener("dragover", (e) => {
      if (!dragPid || ![...e.dataTransfer.types].includes("text/vcb-part")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (el.dataset.part !== dragPid) el.classList.add("drop-on");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-on"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drop-on");
      document.body.classList.remove("dragging-part");
      if (store.busy) return;
      const from = e.dataTransfer.getData("text/vcb-part") || dragPid;
      const to = el.dataset.part;
      dragPid = null;
      if (!from || from === to) return;
      const order = job.parts.map((p) => p.part_id);
      const fi = order.indexOf(from);
      if (fi < 0) return;
      order.splice(fi, 1);                                   // bỏ khối đang kéo ra
      const ti = order.indexOf(to);                          // rồi chèn vào đúng chỗ khối đích
      order.splice(ti < 0 ? order.length : ti, 0, from);
      actions.reorderParts(order);
    });
  });
  // CapCut-style editing on the picture track: drop a library clip / a file from the computer onto a shot,
  // drag a shot onto another (same part = swap places, other part = copy the clip there), drag a shot's right edge to trim.
  const ACCEPT = ["text/vcb-clip", "text/vcb-shot", "Files"];
  container.querySelectorAll(".tl-row.main .tl-block[data-part]").forEach((el) => {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || store.busy || e.target.closest(".tl-trim")) return;
      const partId = el.dataset.part, idx = Number(el.dataset.shot);
      if (store.sel?.part !== partId || store.sel?.shot !== idx) return;
      const part = job.parts.find((p) => p.part_id === partId);
      const shot = part?.shots?.[idx];
      const sel = shot?.selected;
      if (!sel || sel.kind !== "clip") return;
      const clip = job.clips[sel.clip_id] || {};
      const speed = sel.speed || 1;
      const span = shot.duration * speed;
      const [lo, hiRaw] = clip.usable?.length === 2 ? clip.usable : [0, span];
      const hi = Math.max(Number(hiRaw) || 0, lo + span);
      const maxIn = Math.max(lo, hi - span);
      if (maxIn <= lo + 0.05) return;
      const x0 = e.clientX;
      const base = Number(sel.src_in) || lo;
      let srcIn = base;
      let moved = false;
      el.dataset.slipping = "1";
      const v = document.getElementById("player");
      const tip = document.createElement("span");
      tip.className = "tl-tip";
      const onMove = (ev) => {
        const dx = ev.clientX - x0;
        if (!moved && Math.abs(dx) < 4) return;
        if (!moved) {
          moved = true;
          el.classList.add("trimming");
          el.appendChild(tip);
          v?.pause();
          const at = (shot.start || 0) + 0.05;
          if (v && Math.abs(v.currentTime - at) > 0.08) v.currentTime = at;
        }
        srcIn = Math.min(maxIn, Math.max(lo, base + dx / pxPerSec));
        tip.textContent = `từ ${srcIn.toFixed(1)}s`;
        peek(partId, idx, { ...sel, src_in: srcIn });           // hình của giây đang kéo, phủ ngay trên preview
      };
      const onUp = () => {
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", onUp);
        el.classList.remove("trimming");
        delete el.dataset.slipping;
        tip.remove();
        if (!moved) return;
        el.dataset.slipped = "1";
        peek(partId, idx, null);
        actions.choose(partId, idx, {
          kind: "clip", clip_id: sel.clip_id, speed: sel.speed, zoom: sel.zoom, zoom_x: sel.zoom_x, zoom_y: sel.zoom_y,
          src_in: Number(srcIn.toFixed(2)), manual: true,
        });
      };
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
    });
    el.addEventListener("dragstart", (e) => {
      if (el.dataset.slipping === "1" || store.busy || !el.dataset.clip) { e.preventDefault(); return; }
      e.dataTransfer.setData("text/vcb-shot", JSON.stringify({ part: el.dataset.part, shot: Number(el.dataset.shot) }));
      e.dataTransfer.effectAllowed = "move";
      document.body.classList.add("dragging-clip");
    });
    el.addEventListener("dragend", () => document.body.classList.remove("dragging-clip"));
    el.addEventListener("dragover", (e) => {
      const types = [...e.dataTransfer.types];
      if (!ACCEPT.some((t) => types.includes(t))) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = types.includes("text/vcb-shot") ? "move" : "copy";
      el.classList.add("drop-on");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-on"));
    el.addEventListener("drop", async (e) => {
      e.preventDefault();
      el.classList.remove("drop-on");
      document.body.classList.remove("dragging-clip");
      if (store.busy) return;
      const part = el.dataset.part, shot = Number(el.dataset.shot);
      const moved = e.dataTransfer.getData("text/vcb-shot");
      if (moved) {
        const m = JSON.parse(moved);
        if (m.part === part && m.shot === shot) return;
        setUi({ sel: { part, shot } });
        actions.move(m.part, m.shot, part, shot);
        return;
      }
      let clipId = e.dataTransfer.getData("text/vcb-clip");
      if (!clipId && e.dataTransfer.files.length) {          // a video / photo straight from the computer
        const clips = await uploadFiles([...e.dataTransfer.files].slice(0, 1));
        clipId = clips[0]?.id;
      }
      if (!clipId) return;
      setUi({ sel: { part, shot } });
      actions.choose(part, shot, { kind: "clip", clip_id: clipId, manual: true });
    });
  });
  container.querySelectorAll(".tl-trim").forEach((h) => h.addEventListener("pointerdown", (e) => {
    if (store.busy) return;
    e.preventDefault();
    e.stopPropagation();
    document.getElementById("player")?.pause();
    const el = h.closest(".tl-block"), part = el.dataset.part, idx = Number(el.dataset.shot);
    const shotObj = job.parts.find((p) => p.part_id === part).shots[idx];
    const x0 = e.clientX, w0 = el.offsetWidth, d0 = shotObj.duration;
    const tip = document.createElement("span");
    tip.className = "tl-tip";
    el.appendChild(tip);
    el.classList.add("trimming");
    h.setPointerCapture(e.pointerId);
    const dur = (ev) => Math.max(0.4, d0 + (ev.clientX - x0) / pxPerSec);
    const move = (ev) => { el.style.width = `${Math.max(w0 + ev.clientX - x0, 8)}px`; tip.textContent = `${dur(ev).toFixed(1)}s`; };
    const up = (ev) => {
      h.removeEventListener("pointermove", move);
      h.removeEventListener("pointerup", up);
      el.classList.remove("trimming");
      tip.remove();
      if (Math.abs(ev.clientX - x0) < 3) { el.style.width = `${w0}px`; return; }
      actions.resize(part, idx, Number(dur(ev).toFixed(2)));
    };
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", up);
  }));
  container.querySelector(".tl-ruler").addEventListener("click", (e) => setUi({ seekTo: (e.clientX - e.currentTarget.getBoundingClientRect().left) / pxPerSec }, "seek"));
  container.querySelectorAll("[data-track-toggle]").forEach((b) => b.addEventListener("click", () => {
    const key = b.dataset.trackToggle;
    actions.settings(key === "music" ? { music_volume: (cfg.music_volume ?? 0.32) > 0 ? 0 : 0.32 } : { [key]: cfg[key] === false });
  }));
}

export function updatePlayhead(seconds) {
  if (playheadEl) playheadEl.style.transform = `translateX(${HEAD + seconds * pxPerSec}px)`;
}

export function markTimelineActive(s) {
  const root = document.getElementById("timeline");
  const sel = s?.sel;
  if (!root || !sel) return;
  root.querySelectorAll(s.inspTab === "subs" ? ".tl-block.active:not(.sub)" : ".tl-block.active").forEach((el) => el.classList.remove("active"));
  root.querySelectorAll(`.tl-block[data-part="${CSS.escape(sel.part)}"][data-shot="${sel.shot}"]`).forEach((el) => el.classList.add("active"));
  const part = s.job?.parts?.find((p) => p.part_id === sel.part);
  const cue = s.inspTab === "subs" ? s.job?.timeline?.subtitles?.[s.subSel] : null;      // đang sửa phụ đề: vạch đứng ở dòng đó
  const start = cue?.start ?? part?.shots?.[sel.shot]?.start ?? part?.start;
  if (start != null) updatePlayhead(start);
}

const SLOT_NAME = {
  product_hero: "Sản phẩm", product_final: "Sản phẩm hoàn thiện",
  huyk_talk: "HuyK", huyk_silent: "HuyK", craft: "Chế tác", outro: "Outro",
  hook: "Hook", hook_visual: "Hook", content_illustration: "Minh hoạ", stock: "Stock",
  shop: "HuyK cửa hàng", split: "1/2",
};

/** Cùng tên ô với template đã chọn: Chế tác 1, Chế tác 2, HuyK… */
export function slotLabels(parts) {
  let craft = 0;
  return (parts || []).map((p) => {
    if (p.role === "craft") return `Chế tác ${++craft}`;
    return SLOT_NAME[p.role] || p.role_label || p.role;
  });
}
const srcCache = {};
const voOf = (job, p) => (job.timeline.vo || []).find((v) => v.part_id === p.part_id);

/** "Phần kịch bản" picker (like the Outro select): a list that opens UPWARD, attached to the clicked part block. */
let openPid = null;
function anchorOf(pid) { return document.querySelector(`.tl-row.parts .tl-block[data-part="${CSS.escape(pid)}"]`); }
function placeMenu() {
  const menu = document.getElementById("tl-src"), a = openPid && anchorOf(openPid);
  if (!menu || !a) return;
  const r = a.getBoundingClientRect(), w = Number(menu.dataset.w) || Math.max(r.width, 270);
  menu.style.width = `${w}px`;
  menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  const room = r.top - 10;                                   // space above the block
  if (room >= 160 || room >= innerHeight - r.bottom - 10) {
    menu.style.maxHeight = `${Math.min(340, room)}px`;
    menu.style.top = "";
    menu.style.bottom = `${innerHeight - r.top + 2}px`;
  } else {
    menu.style.maxHeight = `${Math.min(340, innerHeight - r.bottom - 10)}px`;
    menu.style.bottom = "";
    menu.style.top = `${r.bottom + 2}px`;
  }
  document.querySelectorAll(".tl-row.parts .tl-block.src-open").forEach((b) => b.classList.remove("src-open"));
  a.classList.add("src-open");
}

const ILLUS_FAMS = ["A1", "A2", "A3"];
const A5_FOOTAGE_ROLES = new Set(["craft", "product_hero", "product_final"]);

// ---- Tuyến A2: trạng thái footage từng cảnh + cào thêm video trên VCBI (người dùng bấm, tốn phí TikHub) ----
const A2_ST = { ok: "Cảnh đạt", weak: "Hình chưa khớp lắm", missing: "Chưa có hình khớp", ai: "Đang dùng ảnh AI" };
const A2_TIER = { kho: "Kho ảnh / video", vcbi: "VCBI", web: "nguồn web", ai: "ảnh AI", huyk: "footage xưởng HuyK",
  research: "đoạn video đối thủ" };
// người dựng đã tự chọn hình cho đoạn này? AI luôn trả choices ({} khi chưa chọn), nên A5 phải xem có gì bên trong
const picked = (job, p) => (job.family === "A5" ? Object.keys(p.choices || {}).length > 0 : !!p.choices);
/** A5: hình ĐANG chiếu ở đoạn này là gì, khi khác với hình bộ tìm nguồn ghi lại (HuyK nhép câu mở đầu, đoạn cắt đối thủ). */
function a5Showing(job, p) {
  const id = job.family === "A5" ? p.shots?.[0]?.selected?.clip_id : null;
  if (!id) return "";
  if (p.moi_heygen?.clip_id === id) return "HuyK nhép đúng câu này (HeyGen)";
  return p.role === "craft" && p.a2?.footage?.tier === "research" && id.startsWith("w_") ? "Đang chiếu đoạn cắt từ video đối thủ, vì Kho của mã không có thao tác này" : "";
}
function a2Badge(p, job) {
  if (p.huyk_overlay?.kieu === "man_hinh") {               // HuyK HeyGen ngồi trước màn hình chiếu hình minh hoạ
    return `<span class="tl-a2 screen" title="HuyK (HeyGen) nhép đúng giọng câu này, ngồi trước màn hình chiếu hình minh hoạ · bấm để đổi hình trên màn hình">HuyK · màn hình</span>`;
  }
  const f = p.a2?.footage;
  if (!f || f.status === "ok" || picked(job, p) || a5Showing(job, p)) return "";      // người dựng đã tự chọn hình: không còn là cảnh thiếu
  if (p.a2_talk) {                                         // (cách cũ VCB_A2_HUYK_FILL=1) HuyK nói câu này thay vì thẻ trống
    return `<span class="tl-a2 talk" title="Chưa có hình đúng câu này nên HuyK nói trên camera · bấm để chọn hình / cào thêm từ VCBI">HuyK nói</span>`;
  }
  if (job.family === "A5" && p.role === "huyk_talk") return "";      // A5: câu HuyK nói chiếu HuyK, không phải cảnh thiếu
  if (p.a5_huyk) {                                         // A5: chưa có hình đúng câu, chiếu HuyK làm nghề
    return `<span class="tl-a2 weak" title="Chưa có hình đúng câu này nên đang chiếu HuyK làm nghề · bấm để chọn hình / cào thêm từ VCBI">HuyK làm nghề</span>`;
  }
  if (p.a2_fill) {                                         // chưa có hình đúng câu: chạy hình của câu gần nhất (không chèn HuyK)
    return `<span class="tl-a2 weak" title="Chưa có hình đúng câu này nên đang chạy hình minh hoạ của câu gần nhất · bấm để chọn hình / cào thêm từ VCBI">mượn hình</span>`;
  }
  return `<span class="tl-a2 ${esc(f.status)}" title="${esc(A2_ST[f.status] || "")} · bấm để chọn hình / cào thêm từ VCBI">${f.status === "ai" ? "AI" : "thiếu hình"}</span>`;
}
const crawlTimers = {};
function followCrawl(jobId, partId) {
  const key = `${jobId}:${partId}`;
  clearInterval(crawlTimers[key]);
  let fails = 0;
  crawlTimers[key] = setInterval(async () => {
    let s;
    try { s = await api.a2CrawlState(jobId, partId); fails = 0; } catch { if (++fails >= 20) clearInterval(crawlTimers[key]); return; }
    const msg = document.getElementById("a2-crawl-msg");
    if (msg && openPid === partId && s?.msg) msg.textContent = s.msg;
    if (!s || s.state === "running") return;
    clearInterval(crawlTimers[key]);
    if (!s.state) return;                                   // AI khởi động lại: không còn lượt cào này
    toast(s.msg || "Đã cào xong", s.state === "error" || !s.clip_id);
    if (s.state === "done" && s.clip_id && store.job?.id === jobId) {
      try { applyJob(await api.getJob(jobId)); } catch { /* lần mở sau sẽ thấy hình mới */ }
    }
  }, 3000);
}

// Cả video: tìm lại hình cho mọi cảnh thiếu / yếu (hình chung về đối tượng của bài, dùng lại hình đạt của cảnh xa)
let refillTimer = null;
const weakCount = (job) => (job.parts || []).filter((p) => ["missing", "weak"].includes(p.a2?.footage?.status) && !picked(job, p) && !a5Showing(job, p)).length;
function followRefill(jobId) {
  clearInterval(refillTimer);
  let fails = 0;
  const mine = refillTimer = setInterval(async () => {
    let s;
    try { s = await api.a2RefillState(jobId); fails = 0; } catch { if (++fails >= 20) clearInterval(mine); return; }
    const msg = document.getElementById("a2-refill-msg");
    if (msg && s?.msg) msg.textContent = s.msg;
    if (!s || s.state === "running") return;
    clearInterval(refillTimer);
    if (!s.state) return;                                   // AI khởi động lại: không còn lượt này
    toast(s.msg || "Đã tìm lại xong", s.state === "error" || !s.placed);
    if (s.placed && store.job?.id === jobId) {
      try { applyJob(await api.getJob(jobId)); } catch { /* lần mở sau sẽ thấy hình mới */ }
    }
  }, 3000);
}

async function openSourceMenu(job, partId) {
  if (openPid === partId) { closeSourceMenu(); return; }   // second click on the same block closes it
  closeSourceMenu();
  if (store.busy) return;
  const part = job.parts.find((p) => p.part_id === partId);
  // A5 (template A5, 22/12/2026): hình minh hoạ là chính; ô chế tác / thành phẩm của mã gắn bài vẫn chọn footage
  if (ILLUS_FAMS.includes(job.family) || (job.family === "A5" && !A5_FOOTAGE_ROLES.has(part?.role))) return openIllusMenu(job, partId);
  openPid = partId;
  const menu = document.createElement("div");
  menu.id = "tl-src";
  menu.className = "tl-src";
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", "Đổi cảnh source");
  menu.innerHTML = '<div class="tl-src-h">Đang tải…</div>';
  document.body.append(menu);
  requestAnimationFrame(placeMenu);                          // after the timeline re-render triggered by the click
  setTimeout(() => { document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", escKey); }, 0);
  let opts = srcCache[job.id];
  try {
    if (!opts) opts = srcCache[job.id] = (await api.sourceOptions(job.id)).options;
  } catch (err) { menu.innerHTML = `<div class="tl-src-h bad">${esc(err.message)}</div>`; return; }
  if (!document.getElementById("tl-src") || openPid !== partId) return;
  const cur = (o) => o.role === part.role && (o.role !== "craft" || o.craft_step === part.craft_step);
  const vo = voOf(job, part);
  const head = `<div class="tl-src-vo"><span>🎙 Giọng đoạn này <b>${vo ? vo.duration.toFixed(1) : "—"}s</b> · ${fmtTime(part.start)} → ${fmtTime(part.start + part.duration)}</span>
    <span class="tl-src-bar"><i style="left:${vo ? Math.max(0, ((vo.start - part.start) / part.duration) * 100) : 0}%;width:${vo ? Math.min(100, (vo.duration / part.duration) * 100) : 0}%"></i></span>
    <small>${a5Showing(job, part) ? `${esc(a5Showing(job, part))}. ` : ""}Cảnh mới tự cắt đúng ${part.duration.toFixed(1)}s theo giọng, không lệch</small></div>`;
  menu.innerHTML = head + opts.map((o, i) => `<button type="button" role="option" class="tl-src-o${cur(o) ? " on" : ""}" data-o="${i}" aria-selected="${cur(o)}"
      title="${esc(o.sub || "")}"><span>${esc(o.label)}</span>${o.n != null ? `<i>${o.n} clip</i>` : ""}</button>`).join("");
  placeMenu();
  menu.querySelector(".tl-src-o.on")?.scrollIntoView({ block: "nearest" });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-o]");
    if (!b) return;
    const o = opts[Number(b.dataset.o)];
    closeSourceMenu();
    if (!cur(o)) actions.source(partId, o.role, o.craft_step);
  });
}
/** A1–A3: picture source of a part — scene type, AI library topic, web pictures found, Gemini picture. Opens upward. */
async function openIllusMenu(job, partId) {
  const part = job.parts.find((p) => p.part_id === partId);
  const shot = part.shots[0];
  openPid = partId;
  const menu = document.createElement("div");
  menu.id = "tl-src";
  menu.className = "tl-src ill";
  menu.dataset.w = Math.min(460, innerWidth - 16);
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", "Nguồn hình cho đoạn");
  const vo = voOf(job, part);
  const headHtml = `<div class="tl-src-vo"><span>🎙 Giọng đoạn này <b>${vo ? vo.duration.toFixed(1) : "—"}s</b> · ${fmtTime(part.start)} → ${fmtTime(part.start + part.duration)}</span>
    <span class="tl-src-bar"><i style="left:${vo ? Math.max(0, ((vo.start - part.start) / part.duration) * 100) : 0}%;width:${vo ? Math.min(100, (vo.duration / part.duration) * 100) : 0}%"></i></span>
    ${part.vo_text ? `<small class="ill-line">“${esc(part.vo_text.trim().replace(/^["“”']+|["“”']+$/g, ""))}”</small>` : ""}</div>
    <div class="ill-roles" role="tablist" aria-label="Loại cảnh">${[["content_illustration", "Minh hoạ"], ["huyk_talk", "HuyK nói"], ["hook", "Hook"]].map(([r, l]) =>
      `<button type="button" role="tab" class="ill-role${part.role === r || (r === "content_illustration" && !["huyk_talk", "hook"].includes(part.role)) ? " on" : ""}" data-role="${r}">${l}</button>`).join("")}</div>`;
  menu.innerHTML = headHtml + '<div class="ill-body"><div class="tl-src-h">Đang tải hình…</div></div>';
  document.body.append(menu);
  requestAnimationFrame(placeMenu);
  setTimeout(() => { document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", escKey); }, 0);
  let d;
  try { d = await api.illusOptions(job.id, partId); }
  catch (err) { menu.querySelector(".ill-body").innerHTML = `<div class="tl-src-h bad">${esc(err.message)}</div>`; return; }
  if (!document.getElementById("tl-src") || openPid !== partId) return;
  const cur = new Set(d.current || []);
  // ảnh Kho ảnh / video chưa đặt (clip_id trống) vẫn là file trong /media: không phải link ngoài
  const tile = (x, i, grp) => `<button type="button" class="ill-t${x.clip_id && cur.has(x.clip_id) ? " on" : ""}" data-g="${grp}" data-i="${i}" title="${esc(x.title || x.via || "")}">
      <img src="${esc(x.clip_id || x.source === "kho" ? media(x.thumb) : x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">
      <span class="ill-tags">${x.kind === "video" ? "<em>Video</em>" : ""}${x.copyright ? '<em class="cr">©</em>' : ""}</span>
      ${grp === "web" || grp === "store" ? `<span class="ill-cap">${esc((x.via || "").split(" · ").slice(-1)[0])}${x.score != null ? ` · <b>${x.score}%</b>` : ""}</span>` : `<span class="ill-cap">${esc(x.title || "")}</span>`}</button>`;
  const see = d.kw?.see || "";
  const a2 = d.a2;
  d.store = a2?.store || [];
  const f = a2?.footage || {};
  const running = a2?.crawl?.state === "running";
  // A5 (22/12/2026): dựng qua bộ tìm nguồn của A2 (Kho → web + video MXH đã cào), không thuộc chế độ Claude dựng của A2
  const a2Html = a2 && (job.family === "A5" || store.boot?.a2_video_mode !== "claude") ? `<div class="ill-sec"><div class="ill-a2">
      <span>${a5Showing(job, part) ? esc(a5Showing(job, part)) : `${esc(A2_ST[f.status] || "Footage theo nội dung")}${f.best ? ` · khớp <b>${f.best}%</b>` : ""}${f.tier ? ` · ${esc(A2_TIER[f.tier] || f.tier)}` : ""}`}</span>
      <input id="a2-kw" class="ill-in" aria-label="Từ khoá cào thêm trên VCBI" value="${esc((a2.kw?.vi || [])[0] || "")}" placeholder="Từ khoá cào (tiếng Việt)">
      <button type="button" class="export-btn" data-a2crawl ${a2.vcbi && !running ? "" : "disabled"}
        title="Cào video mới trên VCBI (Douyin, TikTok, Xiaohongshu) rồi tự đặt hình khớp nhất — tốn phí TikHub">${running ? "Đang cào…" : "⟳ Cào thêm từ VCBI"}</button>
      <span class="ill-a2-msg" id="a2-crawl-msg">${esc(a2.crawl?.msg || (a2.vcbi ? "Cào mới tốn phí TikHub — chỉ bấm khi cảnh thiếu hình khớp" : "Chưa cấu hình VCBI (AI Models › Cài đặt AI)"))}</span></div>
      ${weakCount(job) ? `<div class="ill-a2"><button type="button" class="export-btn" data-a2refill
        title="Tìm lại cho mọi cảnh thiếu / yếu: thêm hình chung về đối tượng của bài, dùng lại hình đạt của cảnh xa, rồi render lại">⟳ Tìm lại hình ${weakCount(job)} cảnh thiếu</button>
        <span class="ill-a2-msg" id="a2-refill-msg">Không tốn phí tải VCBI ngoài trần mỗi video · khoảng 1–2 phút</span></div>` : ""}
      <span class="ill-st"><b>Kho ảnh / video</b><small>cùng chủ đề / main topic, tên thư mục / file khớp câu</small></span>
      <div class="ill-grid">${d.store.map((x, i) => tile(x, i, "store")).join("") || '<small class="ill-empty">Kho chưa có hình khớp cảnh này</small>'}</div></div>` : "";
  if (running) followCrawl(job.id, partId);
  // A5 (chủ tuyến 22/12/2026): chỉ hình thật — không Kho Minh hoạ AI, không vẽ ảnh AI
  const noAi = job.family === "A5";
  menu.querySelector(".ill-body").innerHTML = `<div class="ill-scroll">${a2Html}
      ${noAi ? "" : `<div class="ill-sec"><span class="ill-st"><b>Kho Minh hoạ AI${d.topic ? " · " + esc(d.topic) : ""}</b><small>${d.topic ? "khớp chủ đề" : "chưa có chủ đề khớp · ảnh mới nhất"}</small></span>
        <div class="ill-grid">${d.kho.map((x, i) => tile(x, i, "kho")).join("") || '<small class="ill-empty">Kho Minh hoạ AI chưa có ảnh</small>'}</div></div>`}
      <div class="ill-sec"><span class="ill-st"><b>Hình trên mạng AI đã tìm</b><small>xếp theo độ khớp</small></span>
        <div class="ill-grid">${d.web.map((x, i) => tile(x, i, "web")).join("") || '<small class="ill-empty">Chưa có · bấm “Tìm thêm trên mạng”</small>'}</div></div></div>
    <div class="ill-gen">${noAi ? "" : `<div class="ill-genrow"><input id="ill-prompt" class="ill-in" aria-label="Mô tả ảnh AI" value="${esc(see)}" placeholder="Mô tả ảnh cần vẽ (để trống: AI tự đọc câu thoại)">
      <button type="button" class="export-btn" data-gen>✦ Tạo ảnh AI</button></div>`}
      <span class="ill-foot"><small>${noAi ? "Video A5 chỉ dùng hình thật (web, Kho, video cào về)" : "Ảnh AI Gemini ~1.000đ · không bản quyền"}</small><button type="button" class="ill-link" data-more>Tìm thêm trên mạng / dán link…</button></span></div>`;
  placeMenu();
  const fill = (clipId, label) => { closeSourceMenu(); run(label || "Đang thay hình", () => api.fill(job.id, partId, clipId)); };
  menu.addEventListener("click", async (e) => {
    const r = e.target.closest("[data-role]");
    if (r) { closeSourceMenu(); if (r.dataset.role !== part.role) actions.source(partId, r.dataset.role, null); return; }
    if (e.target.closest("[data-more]")) { closeSourceMenu(); openWebSearch(job, part, shot); return; }
    const rf = e.target.closest("[data-a2refill]");
    if (rf) {
      rf.disabled = true; rf.textContent = "Đang tìm lại…";
      try {
        const s = await api.a2Refill(job.id);
        const msg = menu.querySelector("#a2-refill-msg");
        if (msg && s?.msg) msg.textContent = s.msg;
        if (s?.state === "running") followRefill(job.id); else toast(s?.msg || "Không có cảnh cần tìm lại", false);
      } catch (err) { rf.disabled = false; rf.textContent = "⟳ Tìm lại hình cảnh thiếu"; toast(err.message); }
      return;
    }
    const cr = e.target.closest("[data-a2crawl]");
    if (cr) {
      const kw = menu.querySelector("#a2-kw")?.value.trim() || "";
      const msg = menu.querySelector("#a2-crawl-msg");
      cr.disabled = true; cr.textContent = "Đang cào…";
      try {
        await api.a2Crawl({ job_id: job.id, part_id: partId, keyword: kw });
        if (msg) msg.textContent = "Đang cào video mới trên VCBI… thường 1–3 phút, có thể đóng bảng này";
        followCrawl(job.id, partId);
      } catch (err) { cr.disabled = false; cr.textContent = "⟳ Cào thêm từ VCBI"; toast(err.message); }
      return;
    }
    const g = e.target.closest("[data-gen]");
    if (g) {
      const prompt = menu.querySelector("#ill-prompt").value.trim();
      g.disabled = true; g.textContent = "Đang vẽ…";
      try {
        const res = await callJson("/api/web-media/generate", { line: part.vo_text || "", see: prompt, title: job.content?.title || "" });
        fill(res.clip.id, "Đang đặt ảnh AI vào đoạn");
      } catch (err) { g.disabled = false; g.textContent = "✦ Tạo ảnh AI"; toast(err.message); }
      return;
    }
    const t = e.target.closest(".ill-t");
    if (!t) return;
    const x = d[t.dataset.g][Number(t.dataset.i)];
    if (x.clip_id) return fill(x.clip_id);
    t.classList.add("busy");
    try {
      const res = await callJson("/api/web-media/fetch", { cand: x, line: part.vo_text || "", job_id: job.id, part_id: partId });
      fill(res.clip.id);
    } catch (err) { t.classList.remove("busy"); toast(err.message); }
  });
}

async function callJson(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) { let m = res.statusText; try { m = (await res.json()).detail || m; } catch { /* */ } throw new Error(typeof m === "string" ? m : JSON.stringify(m)); }
  return res.json();
}

function outside(e) { if (!e.target.closest("#tl-src") && !e.target.closest(".tl-row.parts .tl-block")) closeSourceMenu(); }
function escKey(e) { if (e.key === "Escape") closeSourceMenu(); }
function closeSourceMenu() {
  openPid = null;
  document.querySelectorAll(".tl-row.parts .tl-block.src-open").forEach((b) => b.classList.remove("src-open"));
  document.getElementById("tl-src")?.remove(); document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escKey); }
