import { renderTemplates } from './screen-edit-templates.js';
import { renderFxKho } from './screen-fx-kho.js';
// FX: Template dựng · Nhạc nền (nghe thử) · Chữ & hiệu ứng (phụ đề, âm thanh, mặc định, quy tắc).
import { api, appUrl, esc, primeSwr, swr, toast } from "./admin-api.js";

const ROLE_VI = { hook: "Hook", product_hero: "Sản phẩm", product_final: "Hoàn thiện", huyk_talk: "HuyK nói", craft: "Chế tác",
  content_illustration: "Minh họa", outro: "Outro", huyk_silent: "HuyK im", hook_visual: "Hook hình", stock: "Stock", shop: "HuyK cửa hàng", split: "1/2" };
const RULES = [
  ["Logo", "Chỉ ở outro · không gắn logo lên cảnh chế tác"], ["Bộ footage", "Sản phẩm chỉ lấy đúng mã · không dùng chéo"],
  ["Outro VN", "Tự ghép outro HuyK (voice tiếng Việt) cuối mỗi video"], ["Thứ tự công đoạn", "Không đảo công đoạn trong một video"],
  ["Âm lượng", "−14 LUFS · nhạc tự hạ khi có giọng"],
];
let tab = "tpl";

// ---- Template: a sequence of blocks (drag to order), shown as a coloured bar on each card ----
const BLK = {
  hook: ["Hook", "#D4AF5A"], product_hero: ["Ảnh sản phẩm", "#E3C98A"], huyk_talk: ["HuyK nói", "#B0643A"],
  craft: ["Chế tác", "#3F6E9E"], content_illustration: ["Minh hoạ", "#6A8FB8"], product_final: ["Hoàn thiện", "#3E9E6A"],
  split: ["1/2 · Cửa hàng + Sản phẩm", "#8C5FB0"], shop: ["HuyK cửa hàng", "#C98A4B"],
  outro: ["Outro", "#5C5C62"],
};
const HALF_SEC = { shop: 1.5, split: 3 };                     // giây mặc định của hai khối giây cố định
const isHalf = (seq) => (seq || []).some((b) => HALF_SEC[b.role]);
/** Khối server đang chạy hiểu được: web lên trước AI thì chưa mời chọn khối mới. */
const blocksOf = (info) => Object.entries(BLK).filter(([k]) => !HALF_SEC[k] || (info?.blocks || []).includes(k));
const FAM_LINES = { A4: ["A4"], A1_A3: ["A1", "A2", "A3"] };
let draft = null;         // the template being edited: {id, label, family, lines, description, alt_roles, sequence}
let dragFrom = -1;

const blkName = (b, steps) => (b.role === "craft" && b.step ? `${BLK.craft[0]} · ${(steps.find((x) => x.key === b.step) || {}).label || b.step}` : (BLK[b.role] || [b.role])[0]);
const linesOf = (t) => (t.lines && t.lines.length ? t.lines : FAM_LINES[t.family] || []);

function bar(seq) {
  if (!seq?.length) return '<div class="tbar auto"><span>Tự động theo kịch bản</span></div>';
  return `<div class="tbar">${seq.map((b) => `<i style="flex:1;background:${(BLK[b.role] || BLK.outro)[1]}" title="${esc((BLK[b.role] || [b.role])[0])}"></i>`).join("")}</div>`;
}

function defaultSeq(family) {
  if (family !== "A4") {
    return [{ role: "hook" }, { role: "huyk_talk", loop: true }, { role: "content_illustration", loop: true }, { role: "huyk_talk" }, { role: "outro" }];
  }
  return ["product_hero", "huyk_talk", "craft", "craft", "craft", "huyk_talk", "craft", "product_final", "outro"].map((role) => ({ role }));
}

function promptNewTemplate(info) {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:999;display:flex;align-items:center;justify-content:center";
    const fams = Object.entries(info.families || { A4: "A4 · chế tác sản phẩm" });
    back.innerHTML = `<div style="background:var(--bg);border:1px solid var(--border);border-radius:12px;padding:20px;width:360px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
      <h3 style="margin:0 0 4px;font-size:16px">+ Tạo template mới</h3>
      <p class="small muted" style="margin:0 0 14px">Đặt tên và chọn kiểu dựng. Trình tự cảnh sẽ dùng mẫu mặc định — bạn chỉnh tiếp sau khi mở.</p>
      <label class="small" style="display:block;margin-bottom:4px">Tên template</label>
      <input id="mt-name" class="in" placeholder="VD: Mass Traffic cải tiến" style="width:100%;margin-bottom:12px" autofocus>
      <label class="small" style="display:block;margin-bottom:4px">Kiểu dựng</label>
      <select id="mt-fam" class="in" style="width:100%;margin-bottom:16px">${fams.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn" id="mt-cancel">Huỷ</button>
        <button type="button" class="btn pri" id="mt-ok">Tạo</button>
      </div>
    </div>`;
    document.body.append(back);
    const close = (v) => { back.remove(); resolve(v); };
    back.querySelector("#mt-cancel").addEventListener("click", () => close(null));
    back.addEventListener("click", (e) => { if (e.target === back) close(null); });
    const submit = () => {
      const label = back.querySelector("#mt-name").value.trim();
      const family = back.querySelector("#mt-fam").value;
      if (!label) { back.querySelector("#mt-name").focus(); return; }
      close({ label, family });
    };
    back.querySelector("#mt-ok").addEventListener("click", submit);
    back.querySelector("#mt-name").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") close(null); });
    setTimeout(() => back.querySelector("#mt-name").focus(), 0);
  });
}

function startEdit(info, id) {
  const t = id === "" ? { id: "", label: "", family: "A4", lines: ["A4"], description: "", alt_roles: {}, sequence: defaultSeq("A4") }
    : info.templates.find((x) => x.id === id);
  draft = t ? JSON.parse(JSON.stringify({ ...t, lines: linesOf(t), sequence: t.sequence || [], craft_step_sec: Number(t.craft_step_sec) || 1 })) : null;
}

const clampStep = (n) => Math.min(15, Math.max(0.5, Math.round(Number(n) * 10) / 10));
const clampShots = (n) => Math.min(4, Math.max(1, Math.round(Number(n)) || 1));
const clampSec = (n) => Math.min(30, Math.max(0, Math.round(Number(n) * 10) / 10));   // số giây cố định của 1 công đoạn · 0 = tự động theo lời đọc
function rowHtml(b, i, craftN, info, seq) {
  const c = (BLK[b.role] || BLK.outro)[1];
  const roleLabel = (k, l) => (k === "craft" ? `Chế tác ${craftN || ""}`.trim() : l);
  return `<div class="tblk" draggable="true" data-bi="${i}">
    <span class="tgrip" aria-hidden="true">⠿</span><span class="tdot" style="background:${c}"></span>
    <div class="tblk-main"><div class="tblk-top">
      <select class="tsel" data-bf="role" aria-label="Loại khối">${blocksOf(info).map(([k, [l]]) => `<option value="${k}" ${b.role === k ? "selected" : ""}>${roleLabel(k, l)}</option>`).join("")}</select>
      <span class="tsp"></span></div>
      ${b.role === "outro" ? "" : `<div class="tblk-flags"><label><input type="checkbox" data-bf="silent" ${b.silent ? "checked" : ""}> không lời</label>
        <label><input type="checkbox" data-bf="loop" ${b.loop ? "checked" : ""}> lặp đến hết</label></div>`}
      ${b.role === "craft" ? `<label class="tstep"><span class="tstep-lab">Số giây công đoạn <span class="small muted" style="font-weight:400;margin-left:6px">0 = tự động theo lời đọc</span></span>
        <input type="number" data-bf="sec" min="0" max="30" step="0.5" value="${Number(b.sec) || 0}" aria-label="Số giây của ${esc(roleLabel("craft", BLK.craft[0]))}">
        <span>giây</span></label>` : ""}
      ${HALF_SEC[b.role] ? `<label class="tstep"><span class="tstep-lab">Số giây <span class="small muted" style="font-weight:400;margin-left:6px">cố định</span></span>
        <input type="number" data-bf="sec" min="0.5" max="30" step="0.5" value="${Number(b.sec) || HALF_SEC[b.role]}" aria-label="Số giây của ${esc(BLK[b.role][0])}">
        <span>giây</span></label>` : ""}
      ${isHalf(seq) && (b.role === "product_final" || b.role === "product_hero") ? `<label class="tstep"><span class="tstep-lab">Số giây <span class="small muted" style="font-weight:400;margin-left:6px">giãn theo lời đọc · 0 = chia đều</span></span>
        <input type="number" data-bf="sec" min="0" max="30" step="0.5" value="${Number(b.sec) || 0}" aria-label="Số giây của ${esc(BLK[b.role][0])}">
        <span>giây</span></label>
        <label class="tstep"><span class="tstep-lab">Số cảnh</span>
        <input type="number" data-bf="shots" min="1" max="4" step="1" value="${Number(b.shots) || 1}" aria-label="Số cảnh của ${esc(BLK[b.role][0])}">
        <span>cảnh</span></label>` : ""}</div>
    <button class="tx" type="button" data-bdel="${i}" aria-label="Bỏ khối">✕</button></div>`;
}

function tplView(info) {
  const cards = info.templates.map((x) => `<button type="button" class="tplcard${draft && draft.id === x.id ? " sel" : ""}" data-tsel="${esc(x.id)}">
      <span class="tc-h"><strong>${esc(x.label)}</strong><span class="mono small muted">${x.sequence?.length ? `${x.sequence.length} khối` : "tự động"}</span></span>
      ${bar(x.sequence)}
      <span class="tc-tags">${linesOf(x).map((l) => `<span class="tline">${esc(l)}</span>`).join("")}</span></button>`).join("");
  const d = draft;
  const side = d ? `<div class="dt-head tpl-hd"><input class="tname" id="t-label" value="${esc(d.label)}" placeholder="Tên template" aria-label="Tên template"></div>
    <div class="dt-body tpl-body">
      <div class="tmeta"><select id="t-fam" class="in" aria-label="Kiểu dựng">${Object.entries(info.families).map(([k, v]) => `<option value="${k}" ${d.family === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>
        <span class="tlines">${(info.lines || ["A1", "A2", "A3", "A4", "A5"]).map((l) => `<button type="button" class="tline${d.lines.includes(l) ? " on" : ""}" data-tline="${l}">${l}</button>`).join("")}</span></div>
      ${d.sequence.length ? `${bar(d.sequence)}<div class="small muted">Thời lượng theo lời đọc · clip ngắn thì bốc clip khác trám · kéo ⠿ đổi thứ tự</div>
        <div class="tblks" id="tblks">${(() => { let n = 0; return d.sequence.map((b, i) => rowHtml(b, i, b.role === "craft" ? ++n : 0, info, d.sequence)).join(""); })()}</div>`
      : `<div class="empty" style="padding:18px">Template này để AI tự xếp cảnh theo kịch bản.<br><br><button class="btn sm" type="button" data-tseq>Tự xếp trình tự cảnh</button></div>`}
      ${d.sequence.length ? `<div class="tadd"><span class="small muted">Thêm khối</span>${blocksOf(info).map(([k, [l, c]]) => `<button type="button" class="tadd-b" data-badd="${k}"><span class="tdot" style="background:${c}"></span>${l}</button>`).join("")}</div>` : ""}
      <details class="tadv"><summary class="small muted">Mô tả · nguồn thay thế</summary>
        <label class="f" for="t-desc">Mô tả</label><input id="t-desc" class="in" value="${esc(d.description || "")}">
        <label class="f" for="t-alt">Nguồn thay thế · mỗi dòng "vai trò: vai trò thay"</label><textarea id="t-alt" class="in mono" rows="3" placeholder="huyk_talk: craft">${esc(Object.entries(d.alt_roles || {}).map(([r, a]) => `${r}: ${a.join(", ")}`).join("\n"))}</textarea></details></div>
    <div class="dt-foot"><div style="display:flex;gap:8px">${d.id ? `<button class="btn danger" type="button" data-tdel="${esc(d.id)}" style="flex:1">Xoá</button>` : `<button class="btn" type="button" data-tcancel style="flex:1">Huỷ</button>`}
      <button class="btn ink" type="button" data-tsave style="flex:2">Lưu</button></div></div>`
    : `<div class="empty" style="margin:auto">Mở template để sửa trình tự cảnh — Job tự động sẽ dùng bản đã lưu.<br><br><button class="btn sm" type="button" data-treset>Khôi phục công thức A4</button></div>`;
  return `<div class="split tpl-split"><section class="list"><div class="tplgrid">${cards}</div></section><aside class="side-r tpl-side" aria-label="Sửa template">${side}</aside></div>`;
}

function parseAlt(text) {
  const out = {};
  text.split("\n").map((l) => l.trim()).filter(Boolean).forEach((l) => {
    const [r, rest = ""] = l.split(":");
    const alts = rest.split(",").map((x) => x.trim()).filter(Boolean);
    if (r.trim() && alts.length) out[r.trim()] = alts;
  });
  return out;
}

function musicView(b) {
  const d = b.settings_defaults;
  return `<div class="page"><section class="box" style="overflow:hidden">${b.music.map((m) => `<div class="trk">
      <span style="width:240px;font-weight:500">${esc(m.name)}</span>
      <audio controls preload="none" src="${appUrl(`/api/music/${encodeURIComponent(m.id)}/audio`)}"></audio>
      <span class="mono small muted" style="width:52px;text-align:right">${Math.floor(m.duration / 60)}:${String(Math.round(m.duration % 60)).padStart(2, "0")}</span>
      ${m.id === d.music_track ? '<span class="chip ok">mặc định</span>' : '<span style="width:70px"></span>'}</div>`).join("") || '<div class="empty">Chưa có nhạc. Bỏ file vào SOURCE\\Nhac nen.</div>'}</section>
    <p class="muted small" style="margin:0">Nhạc lấy từ SOURCE\\Nhac nen. Nhạc tự hạ khi có giọng đọc.</p></div>`;
}

function textView(b) {
  const d = b.settings_defaults;
  const yes = (v) => `<span class="chip ${v ? "ok" : ""}">${v ? "bật" : "tắt"}</span>`;
  const sample = (name, use, css) => `<div class="box" style="overflow:hidden"><div style="height:140px;background:#1b1916;display:grid;place-items:center;padding:16px">
      <span style="${css};font-size:17px;text-align:center">Bà nói muốn trả lại</span></div>
      <div style="padding:10px 12px;display:flex;justify-content:space-between"><strong style="font-weight:600">${name}</strong><span class="muted small">${use}</span></div></div>`;
  return `<div class="page">
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px">
      ${sample("Phụ đề khung", d.subtitle_style === "box" ? "đang dùng" : "", "color:#fff;background:rgba(0,0,0,.6);padding:6px 10px;border-radius:6px;font-weight:600")}
      ${sample("Phụ đề viền", d.subtitle_style === "outline" ? "đang dùng" : "", "color:#fff;font-weight:700;text-shadow:0 0 3px #000,0 2px 8px rgba(0,0,0,.8)")}
      ${sample("Chữ hook", "0–5 giây đầu", "color:#D4AF5A;font-weight:800;text-shadow:0 2px 8px rgba(0,0,0,.7)")}
    </div>
    <details class="box fx-sounds"><summary><h2>Hiệu ứng âm thanh</h2></summary><div data-fx-kho></div></details>
    <div class="row"><section class="box pad grow"><h2>Mặc định khi dựng</h2><div class="kv">
        <span class="muted">Chuyển cảnh</span><span>${d.transition === "dip" ? "Mờ qua đen" : "Cắt thẳng"}</span>
        <span class="muted">Màu</span><span>${{ none: "Gốc", warm: "Trang sức ấm", cool: "Bạc lạnh" }[d.color] || d.color}</span>
        <span class="muted">Âm lượng nhạc</span><span class="mono">${Math.round(d.music_volume * 100)}%</span>
        <span class="muted">Phụ đề</span><span>${yes(d.subtitles)}</span><span class="muted">Chữ hook</span><span>${yes(d.hook_text)}</span>
        <span class="muted">SFX</span><span>${yes(d.sfx)}</span><span class="muted">Logo</span><span>${yes(d.logo)}</span>
        <span class="muted">Outro VN</span><span>${yes(d.outro !== false)}</span></div></section>
      <section class="box pad side-col"><h2>Quy tắc cứng</h2><div class="kv" style="grid-template-columns:120px 1fr">${RULES.map(([k, v]) => `<span class="muted">${esc(k)}</span><span>${esc(v)}</span>`).join("")}</div></section></div></div>`;
}

export async function render(view, ctx) {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;min-height:100vh";
  view.replaceChildren(el);
  const dying = new Set();         // đang xoá trên máy chủ: danh sách nạp về giữa chừng không làm nó hiện lại
  const alive = (d) => (dying.size ? { ...d, templates: d.templates.filter((t) => !dying.has(t.id)) } : d);
  let saving = false;
  let info = await swr("fx", () => api.templates(), (fresh) => {
    if (!el.isConnected || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    info = alive(fresh);
    ctx.boot.templates = info.templates;
    paint();
  });
  if (!draft && info.templates.length) startEdit(info, info.templates[0].id);
  const paint = () => {
    const t = (k, l) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`;
    el.className = tab === "tpl" ? "fscreen" : "";        // template tab: one screen high, grid and side panel scroll on their own
    el.style.cssText = tab === "tpl" ? "" : "display:flex;flex-direction:column;min-height:100vh";
    el.innerHTML = `<header class="ph-bar"><h1>FX</h1><div class="seg" role="tablist" aria-label="Mục">${t("tpl", `Template · ${info.templates.length}`)}${t("music", `Nhạc · ${ctx.boot.music.length}`)}${t("text", "Chữ & hiệu ứng")}${t("edit", "Template edit video")}</div>
      <div class="sp"></div>${tab === "tpl" ? '<button class="btn pri" type="button" data-tnew>+ Thêm</button>' : ""}</header>
      ${tab === "edit" ? '<div data-edit-templates></div>' : tab === "tpl" ? tplView(info) : tab === "music" ? musicView(ctx.boot) : textView(ctx.boot)}`;
    if (tab === "edit") renderTemplates(el.querySelector("[data-edit-templates]"));
    if (tab === "text") {
      const sounds = el.querySelector(".fx-sounds");
      let loaded = false;
      sounds.ontoggle = () => {
        if (!sounds.open || loaded) return;
        loaded = true;
        renderFxKho(sounds.querySelector("[data-fx-kho]"));
      };
    }
  };
  paint();
  const setList = (templates) => { info = { ...info, templates }; ctx.boot.templates = templates; primeSwr("fx", info); };
  const reload = async () => { info = alive(await api.templates()); ctx.boot.templates = info.templates; primeSwr("fx", info); paint(); };
  // keep what is typed in the side panel when it re-renders
  const grab = () => {
    if (!draft) return;
    const v = (id) => el.querySelector(id)?.value;
    if (v("#t-label") != null) draft.label = v("#t-label");
    if (v("#t-desc") != null) draft.description = v("#t-desc");
    if (v("#t-alt") != null) draft.alt_roles = parseAlt(v("#t-alt"));
    el.querySelectorAll("[data-bf='step_sec']").forEach((inp) => {
      const b = draft.sequence[Number(inp.closest("[data-bi]")?.dataset.bi)];
      const n = Number(inp.value);
      if (b && Number.isFinite(n)) b.step_sec = clampStep(n);
    });
    el.querySelectorAll("[data-bf='sec']").forEach((inp) => {
      const b = draft.sequence[Number(inp.closest("[data-bi]")?.dataset.bi)];
      const n = Number(inp.value);
      if (b && inp.value !== "" && Number.isFinite(n)) b.sec = clampSec(n);
    });
    el.querySelectorAll("[data-bf='shots']").forEach((inp) => {
      const b = draft.sequence[Number(inp.closest("[data-bi]")?.dataset.bi)];
      if (b) b.shots = clampShots(inp.value);
    });
    draft.sequence.forEach((b) => { if (b.role === "craft") b.step = null; });
  };
  const redraw = () => { const sc = el.querySelector(".tpl-body")?.scrollTop || 0; grab(); paint(); const b = el.querySelector(".tpl-body"); if (b) b.scrollTop = sc; };
  // AdminHost giữ stage sống và không render lại khi quay lại màn hình; nạp lại danh sách mỗi lần hiện để template vừa tạo/sửa xuất hiện ngay, không cần F5.
  ctx.setShow?.(() => { grab(); reload().catch(() => {}); });
  const slug = (t) => (t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "tpl") + "_" + Math.random().toString(36).slice(2, 6);
  el.addEventListener("change", (e) => {
    const t = e.target;
    if (!draft) return;
    if (t.id === "t-fam") { grab(); draft.family = t.value; paint(); return; }
    const row = t.closest("[data-bi]");
    if (row && t.dataset.bf) {
      const b = draft.sequence[Number(row.dataset.bi)];
      const f = t.dataset.bf;
      if (f === "silent" || f === "loop") b[f] = t.checked;
      else if (f === "sec") b.sec = clampSec(t.value);
      else if (f === "step_sec") b.step_sec = clampStep(t.value);
      else if (f === "shots") b.shots = clampShots(t.value);
      else if (f === "role") {
        b.role = t.value;
        b.sec = HALF_SEC[b.role] || 0;
        delete b.shots;
        t.closest("[data-bi]").querySelectorAll("[data-bf='sec'],[data-bf='shots']").forEach((x) => x.remove());   // ô giây của loại khối cũ
        if (b.role !== "craft") { b.step = null; delete b.step_sec; }
        else if (!b.step_sec) b.step_sec = 1;
        if (b.role === "outro") { b.silent = false; b.loop = false; }
      }
      redraw();
    }
  });
  // drag ⠿ to reorder blocks (mouse); on touch the same rows can be dragged with a long press in most browsers
  el.addEventListener("dragstart", (e) => { const r = e.target.closest?.("[data-bi]"); if (!r) return; dragFrom = Number(r.dataset.bi); r.classList.add("drag"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(dragFrom)); });
  el.addEventListener("dragover", (e) => { const r = e.target.closest?.("[data-bi]"); if (!r || dragFrom < 0) return; e.preventDefault();
    el.querySelectorAll(".tblk.over").forEach((x) => x.classList.remove("over")); r.classList.add("over"); });
  el.addEventListener("dragend", () => { dragFrom = -1; el.querySelectorAll(".tblk.over,.tblk.drag").forEach((x) => x.classList.remove("over", "drag")); });
  el.addEventListener("drop", (e) => {
    const r = e.target.closest?.("[data-bi]");
    if (!r || dragFrom < 0 || !draft) return;
    e.preventDefault();
    const to = Number(r.dataset.bi);
    const [m] = draft.sequence.splice(dragFrom, 1);
    draft.sequence.splice(to, 0, m);
    dragFrom = -1;
    redraw();
  });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    try {
      if (b.dataset.tab) { tab = b.dataset.tab; paint(); }
      else if (b.hasAttribute("data-tnew")) {
        // Popup modal: hỏi tên + family → tạo template rồi mở sidebar edit tiếp.
        const name = await promptNewTemplate(info);
        if (!name) return;
        startEdit(info, "");
        draft.label = name.label;
        draft.family = name.family;
        draft.lines = FAM_LINES[name.family] || [name.family];
        draft.sequence = defaultSeq(name.family);
        paint();
        el.querySelector("#t-label")?.focus();
      }
      else if (b.dataset.tsel !== undefined) { startEdit(info, b.dataset.tsel); paint(); }
      else if (b.hasAttribute("data-tcancel")) { draft = null; paint(); }
      else if (b.dataset.tline && draft) { grab(); const l = b.dataset.tline; draft.lines = draft.lines.includes(l) ? draft.lines.filter((x) => x !== l) : [...draft.lines, l].sort(); paint(); }
      else if (b.hasAttribute("data-tseq") && draft) { grab(); draft.sequence = defaultSeq(draft.family); paint(); }
      else if (b.dataset.badd && draft) {
        grab();
        const nb = { role: b.dataset.badd, ...(b.dataset.badd === "craft" ? { step_sec: 1 } : {}), ...(HALF_SEC[b.dataset.badd] ? { sec: HALF_SEC[b.dataset.badd] } : {}) };
        const oi = draft.sequence.findIndex((x) => x.role === "outro");
        if (nb.role === "outro") { if (oi < 0) draft.sequence.push(nb); }
        else draft.sequence.splice(oi < 0 ? draft.sequence.length : oi, 0, nb);       // new blocks go before the outro
        redraw();
        el.querySelector(".tblks .tblk:last-child")?.scrollIntoView({ block: "nearest" });
      } else if (b.dataset.bdel && draft) { grab(); draft.sequence.splice(Number(b.dataset.bdel), 1); redraw(); }
      else if (b.hasAttribute("data-tsave") && draft) {
        grab();
        if (!draft.label.trim()) { toast("Đặt tên cho template", true); return; }
        const oi = draft.sequence.findIndex((x) => x.role === "outro");
        if (oi >= 0 && oi !== draft.sequence.length - 1) { draft.sequence.push(...draft.sequence.splice(oi, 1)); }   // outro always last
        if (saving) return;                                   // bấm Lưu nhiều lần: chỉ lưu một bản
        const mine = draft;
        const id = mine.id || (mine.newId ||= slug(mine.label));
        saving = true; b.disabled = true; b.textContent = "Đang lưu…";
        let saved;
        try {
          saved = await api.templateSave(id, { label: draft.label.trim(), family: draft.family, description: draft.description || "", alt_roles: draft.alt_roles || {},
          sequence: draft.sequence, lines: draft.lines, craft_step_sec: Number(draft.craft_step_sec) || 1 });
        } finally {
          saving = false;
          const btn = el.querySelector("[data-tsave]");
          if (btn) { btn.disabled = false; btn.textContent = "Lưu"; }
        }
        toast("Đã lưu template");
        setList(info.templates.some((t) => t.id === id) ? info.templates.map((t) => (t.id === id ? saved : t)) : [...info.templates, saved]);
        if (draft === mine) startEdit(info, id); else grab();       // đã mở template khác trong lúc lưu: giữ nguyên
        paint();
      } else if (b.dataset.tdel) {
        if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Bấm lần nữa để xoá"; return; }
        const id = b.dataset.tdel;                            // bỏ khỏi màn hình ngay, máy chủ xoá sau; hỏng thì đưa trở lại
        const at = info.templates.findIndex((t) => t.id === id);
        const gone = info.templates[at];
        dying.add(id);
        setList(info.templates.filter((t) => t.id !== id));
        draft = null;
        paint();
        try {
          await api.templateDelete(id);
          toast("Đã xoá template");
        } catch (err) {
          dying.delete(id);
          if (err.status === 404) return;                    // người khác đã xoá trước
          if (gone && !info.templates.some((t) => t.id === id)) setList(info.templates.toSpliced(at, 0, gone));
          grab(); paint();
          throw err;
        }
        setTimeout(() => dying.delete(id), 30000);             // danh sách hỏi từ trước lúc xoá có thể về muộn
      } else if (b.hasAttribute("data-treset")) {
        if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Bấm lần nữa để khôi phục"; return; }
        await api.templateReset(); toast("Đã khôi phục công thức A4"); await reload();
        const only = info.templates[0]; if (only) startEdit(info, only.id); paint();
      }
    } catch (err) { toast(err.message, true); }
  });
}
