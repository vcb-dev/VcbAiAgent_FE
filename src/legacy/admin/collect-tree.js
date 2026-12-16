// Cây Tuyến → Chủ đề → Main topic dùng chung cho Kho sưu tầm content, Kho sưu tầm ảnh / video và Kho team.
// Chủ đề, main topic là danh sách chung với phần AI viết (tab Chủ đề); ai cũng thêm được, trùng tên thì dùng lại.
// Bài / clip cũ chỉ có chủ đề cá nhân nằm ở nhóm "Chưa phân tuyến" cho tới khi được gắn tuyến.
import { api, esc, toast } from "./admin-api.js";

export const LEGACY = "legacy";     // nhóm "Chưa phân tuyến"
export const NO_MAIN = "__none";    // lọc: chưa gắn main topic
export const NEW = "__new";         // ô chọn: "+ … mới"
export const LIVE = ["active", "unclassified"];
const FAM_FALLBACK = ["A1", "A2", "A3", "A4", "A5"];

let plan = { families: {}, topics: [], topic_alias: {}, main_alias: {} };
let topicById = new Map();
let mainById = new Map();
let planError = "";

export const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "vi");
export const fams = () => (Object.keys(plan.families || {}).length ? Object.keys(plan.families) : FAM_FALLBACK);
export const famLabel = (k) => plan.families?.[k] || k;
export const topicOf = (id) => topicById.get(id);
export const mainOf = (id) => mainById.get(id);
export const planFailed = () => planError;
export const topicName = (id) => topicById.get(id)?.name || (planError ? "Chủ đề (chưa tải được)" : "Chủ đề không còn");
export const usableTopic = (f, id) => {
  const t = topicById.get(id);
  return !!t && LIVE.includes(t.status) && (!t.family || t.family === f);
};
export const firstTopic = (f) => plan.topics.filter((t) => t.family === f && t.status === "active").sort(byName)[0]?.id || "";

function setPlan(p) {
  plan = { families: p?.families || {}, topics: p?.topics || [], topic_alias: p?.topic_alias || {}, main_alias: p?.main_alias || {} };
  topicById = new Map(plan.topics.map((t) => [t.id, t]));
  mainById = new Map();
  plan.topics.forEach((t) => (t.main_topics || []).forEach((m) => mainById.set(m.id, { ...m, topic_id: t.id })));
}

export async function loadPlan() {
  try {
    setPlan(await api.contentCollectPlan());
    planError = "";
  } catch (err) {
    planError = err?.status === 404
      ? "AI server đang chạy bản cũ, chưa có danh sách chủ đề. Khởi động lại AI server rồi tải lại trang."
      : err?.message || "Không tải được danh sách chủ đề";
  }
}

export function addTopic(t) {
  setPlan({ ...plan, topics: [...plan.topics.filter((x) => x.id !== t.id), { main_topics: [], ...t }] });
}

export function addMain(topicId, m) {
  setPlan({
    ...plan,
    topics: plan.topics.map((t) => (t.id === topicId
      ? { ...t, main_topics: [...(t.main_topics || []).filter((x) => x.id !== m.id), m] } : t)),
  });
}

/** Đổi tên chủ đề / main topic (admin hoặc người tạo; BE kiểm quyền). Tên mới dùng chung với AI viết. */
export async function renameTopic(id, name) {
  const { topic, changed } = await api.contentCollectPlanTopicRename(id, name);
  setPlan({ ...plan, topics: plan.topics.map((t) => (t.id === id ? { ...t, name: topic.name } : t)) });
  if (changed) toast(`Đã đổi tên chủ đề thành "${topic.name}"`);
  return topic;
}

export async function renameMain(id, name) {
  const { main, changed } = await api.contentCollectPlanMainRename(id, name);
  setPlan({ ...plan, topics: plan.topics.map((t) => ({ ...t, main_topics: (t.main_topics || []).map((m) => (m.id === id ? { ...m, name: main.name } : m)) })) });
  if (changed) toast(`Đã đổi tên main topic thành "${main.name}"`);
  return main;
}

const PEN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/></svg>';

/** Chỗ của bài / clip trên cây. Chủ đề đã tách theo tuyến / main topic đã gộp đi theo bản mới. */
export function placeOf(c) {
  const f = fams().includes(c.family) ? c.family : "";
  if (!f || !c.plan_topic_id) return { fam: LEGACY, topic: c.topic_id || "", main: "" };
  const topic = plan.topic_alias?.[`${c.plan_topic_id}|${f}`] || c.plan_topic_id;
  let main = plan.main_alias?.[c.main_topic_id] || c.main_topic_id || "";
  if (main && mainById.get(main)?.topic_id !== topic) main = "";
  return { fam: f, topic, main };
}

export function tally(rows) {
  const n = { fam: {}, topic: {}, main: {} };
  const bump = (bag, k) => { bag[k] = (bag[k] || 0) + 1; };
  rows.forEach((c) => {
    const p = placeOf(c);
    bump(n.fam, p.fam);
    bump(n.topic, `${p.fam}|${p.topic}`);
    if (p.fam !== LEGACY) bump(n.main, `${p.fam}|${p.topic}|${p.main || NO_MAIN}`);
  });
  return n;
}

export async function makeTopic(family, name) {
  const saved = await api.contentCollectPlanTopic(family, name);
  addTopic(saved);
  toast(saved.existing ? `Đã có chủ đề "${saved.name}": dùng chủ đề này` : `Đã thêm chủ đề "${saved.name}" cho tuyến ${family}`);
  return saved;
}

export async function makeMain(topicId, name) {
  const saved = await api.contentCollectPlanMain(topicId, name);
  addMain(topicId, saved);
  toast(saved.existing ? `Đã có main topic "${saved.name}": dùng main topic này` : `Đã thêm main topic "${saved.name}"`);
  return saved;
}

/** Tuyến › chủ đề › main topic của một bài / clip, dạng chip. */
export function whereHtml(c, legacyName = () => "Không rõ chủ đề") {
  const p = placeOf(c);
  if (p.fam === LEGACY) return `<span class="chip small">Chưa phân tuyến</span><span>${esc(c.topic_id ? legacyName(c.topic_id) : "Không rõ chủ đề")}</span>`;
  const m = p.main ? mainById.get(p.main) : null;
  return `<span class="fam ${esc(p.fam)}">${esc(p.fam)}</span><span>${esc(topicName(p.topic))}</span><span class="muted">›</span>${m ? `<span>${esc(m.name)}</span>` : '<span class="muted">Chưa gắn main topic</span>'}`;
}

// ---------- cây chọn ở cột trái: mỗi màn một cây, giữ chỗ đang xem ----------

export function createTree({ legacyName = () => "Không rõ chủ đề" } = {}) {
  // pinned: người dùng đã tự chọn chỗ xem. Chưa chọn thì chỗ xem tự dời sang nơi có mục (dữ liệu có thể về sau lần vẽ đầu).
  // renaming: { kind: "topic" | "main", id } đang đổi tên tại chỗ; renameText giữ chữ đang gõ khi màn vẽ lại.
  const s = { fam: "", topic: "", main: "", adding: "", addText: "", focus: "", pinned: false, renaming: null, renameText: "" };

  /** Chủ đề hiện ở một tuyến: chủ đề của tuyến, chủ đề chung / đã ngưng nếu có mục ở tuyến này, và chủ đề đang chọn. */
  const topicsIn = (f, count) => {
    const used = new Set(Object.keys(count.topic).filter((k) => k.startsWith(`${f}|`)).map((k) => k.slice(f.length + 1)));
    if (f === LEGACY) return [...used].map((id) => ({ id, name: id ? legacyName(id) : "Không rõ chủ đề", legacy: true })).sort(byName);
    const out = plan.topics.filter((t) => (t.family === f && t.status === "active") || used.has(t.id)
      || (t.id === s.topic && s.fam === f && LIVE.includes(t.status) && (!t.family || t.family === f)));
    used.forEach((id) => { if (!topicById.has(id)) out.push({ id, name: topicName(id), family: f, status: "missing", main_topics: [] }); });
    return out.sort(byName);
  };
  const mainsOf = (t, f, count) => (t.main_topics || []).filter((m) => m.status === "active" || count.main[`${f}|${t.id}|${m.id}`]);

  /** Sửa chỗ đang xem cho hợp lệ với `rows` (mục của màn này). Trả số đếm để vẽ. */
  function ensure(rows) {
    const count = tally(rows);
    const auto = !s.pinned && !count.fam[s.fam] && Object.values(count.fam).some(Boolean);
    if (!s.fam || auto || (s.fam === LEGACY && !count.fam[LEGACY])) {
      s.fam = fams().find((k) => count.fam[k]) || (count.fam[LEGACY] ? LEGACY : fams()[0]);
      s.topic = "";
    }
    const list = topicsIn(s.fam, count);
    const has = (id) => count.topic[`${s.fam}|${id}`];
    if (!list.some((t) => t.id === s.topic) || (!s.pinned && !has(s.topic) && list.some((t) => has(t.id)))) {
      s.topic = (list.find((t) => has(t.id)) || list[0])?.id || "";
      s.main = "";
    }
    // Không có dòng "Tất cả main topic": chủ đề có main topic thì luôn đứng ở một main topic hoặc "Chưa gắn main topic".
    const t = topicById.get(s.topic);
    const mains = t && s.fam !== LEGACY ? mainsOf(t, s.fam, count) : [];
    const key = `${s.fam}|${s.topic}`;
    const n = (id) => count.main[`${key}|${id}`] || 0;
    const valid = s.main === NO_MAIN ? n(NO_MAIN) > 0 : mains.some((m) => m.id === s.main);
    if (!mains.length) s.main = "";
    else if (!valid || (!s.pinned && !n(s.main) && mains.some((m) => n(m.id)))) {
      s.main = mains.find((m) => n(m.id))?.id || (n(NO_MAIN) ? NO_MAIN : mains[0].id);
    }
    return count;
  }

  const pick = (rows) => rows.filter((c) => {
    const p = placeOf(c);
    return p.fam === s.fam && p.topic === s.topic && (!s.main || (s.main === NO_MAIN ? !p.main : p.main === s.main));
  });
  /** Chỗ xếp cho mục mới thêm từ chỗ đang xem. */
  const target = () => ({ family: s.fam, plan_topic_id: s.topic, main_topic_id: s.main && s.main !== NO_MAIN ? s.main : "" });
  const canAdd = () => s.fam !== LEGACY && usableTopic(s.fam, s.topic);
  const goTo = (place) => { s.fam = place.family; s.topic = place.plan_topic_id; s.main = place.main_topic_id || NO_MAIN; s.pinned = true; };

  function crumbs() {
    if (s.fam === LEGACY) return `<span class="chip small">Chưa phân tuyến</span><span>${esc(s.topic ? legacyName(s.topic) : "Không rõ chủ đề")}</span>`;
    const m = s.main && s.main !== NO_MAIN ? mainById.get(s.main) : null;
    return `<span class="fam ${esc(s.fam)}">${esc(s.fam)}</span><span>${esc(s.topic ? topicName(s.topic) : "Chưa chọn chủ đề")}</span>${m ? `<span class="muted">›</span><span>${esc(m.name)}</span>` : s.main === NO_MAIN ? '<span class="muted">› Chưa gắn main topic</span>' : ""}`;
  }

  function famTabs(count) {
    const tab = (k) => `<button type="button" class="cc-fam${s.fam === k ? " on" : ""}" data-tree-fam="${esc(k)}" aria-pressed="${s.fam === k}" title="${esc(famLabel(k))}"><span class="fam ${esc(k)}">${esc(k)}</span><span class="n">${count.fam[k] || 0}</span></button>`;
    const legacyN = count.fam[LEGACY] || 0;
    return `<div class="cc-fams" role="group" aria-label="Tuyến nội dung">${fams().map(tab).join("")}
      ${legacyN || s.fam === LEGACY ? `<button type="button" class="cc-fam cc-fam-legacy${s.fam === LEGACY ? " on" : ""}" data-tree-fam="${LEGACY}" aria-pressed="${s.fam === LEGACY}" title="Mục cũ chưa gắn tuyến">Chưa phân tuyến<span class="n">${legacyN}</span></button>` : ""}</div>`;
  }

  function quickAdd(kind) {
    const topic = kind === "topic";
    return `<form id="tree-${kind}-form" class="cc-add" autocomplete="off">
      <input class="in" id="tree-${kind}-name" maxlength="${topic ? 80 : 200}" placeholder="${esc(topic ? `Tên chủ đề mới của tuyến ${s.fam}` : "Tên main topic mới")}" value="${esc(s.addText)}" autocomplete="off" enterkeyhint="done">
      <button class="btn sm" type="submit">Tạo</button><button class="cc-mini" type="button" data-tree-adding="" aria-label="Huỷ">Huỷ</button></form>`;
  }

  /** Ô đổi tên tại chỗ (thay cho dòng chủ đề / main topic đang đổi). */
  function renameForm(kind, name) {
    const topic = kind === "topic";
    const text = s.renameText !== "" ? s.renameText : name;
    return `<form id="tree-rename-form" class="cc-add cc-rename${topic ? "" : " is-main"}" data-kind="${kind}" autocomplete="off">
      <input class="in" id="tree-rename-name" maxlength="${topic ? 80 : 200}" value="${esc(text)}" aria-label="${topic ? "Tên mới của chủ đề" : "Tên mới của main topic"}" autocomplete="off" enterkeyhint="done">
      <button class="btn sm pri" type="submit">Lưu</button><button class="cc-mini" type="button" data-tree-rename="">Huỷ</button></form>`;
  }
  const renameBtn = (kind, x) => `<button type="button" class="cc-mini cc-pen" data-tree-rename="${kind}" data-id="${esc(x.id)}" aria-label="Đổi tên ${kind === "topic" ? "chủ đề" : "main topic"} ${esc(x.name)}" title="Đổi tên (dùng chung với AI viết)">${PEN}</button>`;

  function mainList(t, count, editable) {
    const key = `${s.fam}|${t.id}`;
    const mains = mainsOf(t, s.fam, count);
    const none = count.main[`${key}|${NO_MAIN}`] || 0;
    const btn = (id, label, n, extra = "") => `<button type="button" class="cc-main-row${s.main === id ? " on" : ""}" data-tree-main="${esc(id || "*")}" aria-pressed="${s.main === id}"><span class="cc-main-name">${label}</span>${extra}<span class="n">${n}</span></button>`;
    // main topic đang chọn: thêm nút đổi tên (admin / người tạo); đang đổi thì thay dòng bằng ô nhập
    const row = (id, label, n, extra = "") => {
      const m = mainById.get(id);
      if (!m || !editable) return btn(id, label, n, extra);
      if (s.renaming?.kind === "main" && s.renaming.id === id) return renameForm("main", m.name);
      if (s.main !== id || !m.can_rename || m.status !== "active") return btn(id, label, n, extra);
      return `<div class="cc-main-wrap on">${btn(id, label, n, extra)}${renameBtn("main", m)}</div>`;
    };
    const add = editable && LIVE.includes(t.status)
      ? (s.adding === "main" ? quickAdd("main") : '<button type="button" class="cc-mini cc-add-btn" data-tree-adding="main">+ Main topic</button>')
      : "";
    return `<div class="cc-mains" role="group" aria-label="Main topic">
      ${mains.map((m) => row(m.id, esc(m.name), count.main[`${key}|${m.id}`] || 0, m.status !== "active" ? '<span class="chip small">Đã ngưng</span>' : "")).join("")}
      ${none && mains.length ? row(NO_MAIN, "Chưa gắn main topic", none) : ""}
      ${add}</div>`;
  }

  function topicRow(t, count, editable) {
    const on = t.id === s.topic;
    const n = count.topic[`${s.fam}|${t.id}`] || 0;
    const chip = t.legacy ? "" : !t.family && t.status === "unclassified" ? '<span class="chip small" title="Chủ đề chung chưa gắn tuyến, dùng được ở mọi tuyến">Mọi tuyến</span>'
      : !LIVE.includes(t.status) ? '<span class="chip small">Đã ngưng</span>' : "";
    let row = `<button type="button" class="cc-topic${on ? " on" : ""}" data-tree-topic="${esc(t.id || "*")}" aria-pressed="${on}"><span class="cc-topic-name">${esc(t.name)}</span>${chip}<span class="n">${n}</span></button>`;
    // chủ đề đang chọn: nút đổi tên cạnh dòng (admin / người tạo); đang đổi thì thay dòng bằng ô nhập
    const renamable = on && editable && !t.legacy && t.can_rename && LIVE.includes(t.status);
    if (renamable && s.renaming?.kind === "topic" && s.renaming.id === t.id) row = renameForm("topic", t.name);
    else if (renamable) row = `<div class="cc-topic-row on">${row}<span class="cc-topic-acts">${renameBtn("topic", t)}</span></div>`;
    return on && !t.legacy ? row + mainList(t, count, editable) : row;
  }

  /** Cột trái. editable: hiện nút thêm chủ đề / main topic (Kho sưu tầm của chính mình). */
  function side(count, { editable = false } = {}) {
    const list = topicsIn(s.fam, count);
    const legacy = s.fam === LEGACY;
    const add = !legacy && editable
      ? (s.adding === "topic" ? quickAdd("topic") : '<button type="button" class="cc-mini cc-add-btn" data-tree-adding="topic">+ Chủ đề</button>')
      : "";
    const empty = legacy ? "Không còn mục chưa phân tuyến." : `Tuyến ${esc(s.fam)} chưa có chủ đề.${editable ? " Bấm + Chủ đề để thêm." : ""}`;
    return `<div class="cc-tree">
      ${famTabs(count)}
      <div class="cc-side-h"><h2>${legacy ? "Chủ đề cũ" : "Chủ đề"}</h2><span class="muted small">${esc(legacy ? "Chưa gắn tuyến" : famLabel(s.fam))}</span></div>
      ${planError ? `<p class="cc-reason">Không tải được chủ đề: ${esc(planError)}</p>` : ""}
      ${add}
      <div class="cc-topics">${list.map((t) => topicRow(t, count, editable)).join("") || `<p class="cc-side-empty">${empty}</p>`}</div>
    </div>`;
  }

  /** Giữ chữ đang gõ ở ô thêm nhanh khi màn vẽ lại. */
  function capture(root) {
    const add = root.querySelector("#tree-topic-name, #tree-main-name");
    if (add) s.addText = add.value;
    const ren = root.querySelector("#tree-rename-name");
    if (ren) s.renameText = ren.value;
  }

  function mounted(root) {
    if (!s.focus) return;
    const node = root.querySelector(s.focus);
    s.focus = "";
    node?.focus();
    if (node?.id === "tree-rename-name") node.select();
  }

  /** Bấm trên cây. true = chỗ xem đã đổi, cần vẽ lại. */
  function act(t) {
    const d = t.dataset || {};
    if (d.treeFam) { s.fam = d.treeFam; s.topic = ""; s.main = ""; s.adding = ""; s.addText = ""; s.renaming = null; s.pinned = true; return true; }
    if (d.treeTopic) {
      const id = d.treeTopic === "*" ? "" : d.treeTopic;
      if (id !== s.topic) { s.main = ""; s.renaming = null; }
      s.topic = id; s.adding = ""; s.addText = ""; s.pinned = true; return true;
    }
    if (d.treeMain) { s.main = d.treeMain === "*" ? "" : d.treeMain; if (s.renaming?.kind === "main") s.renaming = null; s.pinned = true; return true; }
    if (d.treeRename !== undefined) {
      s.renaming = d.treeRename ? { kind: d.treeRename, id: d.id } : null;
      s.renameText = "";
      s.adding = "";
      s.focus = s.renaming ? "#tree-rename-name" : "";
      return true;
    }
    if (d.treeAdding !== undefined) {
      s.adding = d.treeAdding;
      s.addText = "";
      s.focus = s.adding ? `#tree-${s.adding}-name` : "";
      return true;
    }
    return false;
  }

  /** Ô thêm nhanh chủ đề / main topic. true = đã tạo, cần vẽ lại. */
  async function submit(form) {
    if (form.id === "tree-topic-form") {
      const name = form.querySelector("#tree-topic-name")?.value.trim();
      if (!name || s.fam === LEGACY) return false;
      const saved = await makeTopic(s.fam, name);
      s.topic = saved.id; s.main = ""; s.adding = ""; s.addText = ""; s.pinned = true;
      return true;
    }
    if (form.id === "tree-rename-form") {
      const r = s.renaming;
      const name = form.querySelector("#tree-rename-name")?.value.trim();
      if (!r || !name) return false;
      if (r.kind === "topic") await renameTopic(r.id, name); else await renameMain(r.id, name);
      s.renaming = null; s.renameText = "";
      return true;
    }
    if (form.id === "tree-main-form") {
      const name = form.querySelector("#tree-main-name")?.value.trim();
      if (!name || !s.topic) return false;
      const saved = await makeMain(s.topic, name);
      s.main = saved.id; s.adding = ""; s.addText = ""; s.pinned = true;
      return true;
    }
    return false;
  }

  /** Esc: bỏ ô đổi tên / thêm nhanh đang mở. true = đã bỏ, cần vẽ lại. */
  function escape() {
    if (!s.renaming && !s.adding) return false;
    s.renaming = null; s.renameText = ""; s.adding = ""; s.addText = "";
    return true;
  }

  return { s, ensure, pick, target, canAdd, goTo, crumbs, side, capture, mounted, act, submit, escape };
}

// ---------- ô chọn tuyến / chủ đề / main topic (viết mới, sửa, xếp lại) ----------
// ed: { family, topic, main } đang chọn. p: tiền tố id để hai khung trên cùng màn không đụng nhau.

export function topicOptions(f, sel) {
  const own = plan.topics.filter((t) => t.family === f && t.status === "active").sort(byName);
  const shared = plan.topics.filter((t) => !t.family && t.status === "unclassified").sort(byName);
  const listed = [...own, ...shared].some((t) => t.id === sel);
  const old = sel && sel !== NEW && !listed ? topicById.get(sel) : null;   // chủ đề đã ngưng của mục đang sửa
  const opt = (t) => `<option value="${esc(t.id)}" ${t.id === sel ? "selected" : ""}>${esc(t.name)}</option>`;
  return `${!own.length && !shared.length && !old ? '<option value="">— Tuyến này chưa có chủ đề —</option>' : ""}
    ${old ? `<option value="${esc(old.id)}" selected>${esc(old.name)} (đã ngưng)</option>` : ""}
    ${own.map(opt).join("")}
    ${shared.length ? `<optgroup label="Chủ đề chung, chưa gắn tuyến">${shared.map(opt).join("")}</optgroup>` : ""}
    <option value="${NEW}" ${sel === NEW ? "selected" : ""}>+ Chủ đề mới…</option>`;
}

export function mainOptions(tid, sel) {
  const t = topicById.get(tid);
  if (!t) return '<option value="">Không gắn main topic</option>';
  const mains = (t.main_topics || []).filter((m) => m.status === "active" || m.id === sel);
  return `<option value="">Không gắn main topic</option>
    ${mains.map((m) => `<option value="${esc(m.id)}" ${m.id === sel ? "selected" : ""}>${esc(m.name)}${m.status !== "active" ? " (đã ngưng)" : ""}</option>`).join("")}
    ${LIVE.includes(t.status) ? `<option value="${NEW}" ${sel === NEW ? "selected" : ""}>+ Main topic mới…</option>` : ""}`;
}

/** Khung chọn cho một mục: mục cũ chưa có tuyến lấy tuyến `fallback` và chủ đề đầu của tuyến. */
export function editorFor(c, fallback = "") {
  const p = placeOf(c);
  if (p.fam !== LEGACY) return { family: p.fam, topic: p.topic, main: p.main };
  const family = fallback && fallback !== LEGACY ? fallback : fams()[0];
  return { family, topic: firstTopic(family), main: "" };
}

export function placeEditor(ed, p) {
  return `<div class="cc-place">
      <label>Tuyến<select id="${p}-fam" class="in">${fams().map((k) => `<option value="${esc(k)}" ${k === ed.family ? "selected" : ""}>${esc(famLabel(k))}</option>`).join("")}</select></label>
      <label>Chủ đề<select id="${p}-topic" class="in">${topicOptions(ed.family, ed.topic)}</select></label>
      <label>Main topic · tuỳ chọn<select id="${p}-main" class="in">${mainOptions(ed.topic, ed.main)}</select></label>
    </div>
    <form id="${p}-new-topic" class="cc-add" ${ed.topic === NEW ? "" : "hidden"} autocomplete="off">
      <input class="in" id="${p}-new-topic-name" maxlength="80" placeholder="Tên chủ đề mới của tuyến ${esc(ed.family)}" autocomplete="off">
      <button class="btn sm" type="submit">Tạo chủ đề</button></form>
    <form id="${p}-new-main" class="cc-add" ${ed.main === NEW ? "" : "hidden"} autocomplete="off">
      <input class="in" id="${p}-new-main-name" maxlength="200" placeholder="Tên main topic mới" autocomplete="off">
      <button class="btn sm" type="submit">Tạo main topic</button></form>
    <p class="muted small cc-hint">Chủ đề và main topic dùng chung với phần AI viết: thêm mới ở đây thì AI cũng thấy.</p>`;
}

function refill(ed, root, p) {
  const q = (sel) => root.querySelector(sel);
  if (q(`#${p}-topic`)) q(`#${p}-topic`).innerHTML = topicOptions(ed.family, ed.topic);
  if (q(`#${p}-main`)) q(`#${p}-main`).innerHTML = mainOptions(ed.topic, ed.main);
  if (q(`#${p}-new-topic`)) q(`#${p}-new-topic`).hidden = ed.topic !== NEW;
  if (q(`#${p}-new-main`)) q(`#${p}-new-main`).hidden = ed.main !== NEW;
  const name = q(`#${p}-new-topic-name`);
  if (name) name.placeholder = `Tên chủ đề mới của tuyến ${ed.family}`;
}

/** Đổi ô chọn: sửa tại chỗ, không vẽ lại cả màn (giữ chữ đang gõ). true = đã xử lý. */
export function placeChange(ed, target, root, p) {
  if (!ed || !root) return false;
  if (target.id === `${p}-fam`) {
    ed.family = target.value;
    if (!usableTopic(ed.family, ed.topic)) { ed.topic = firstTopic(ed.family); ed.main = ""; }
    refill(ed, root, p);
    return true;
  }
  if (target.id === `${p}-topic`) {
    ed.topic = target.value;
    ed.main = "";
    refill(ed, root, p);
    if (ed.topic === NEW) root.querySelector(`#${p}-new-topic-name`)?.focus();
    return true;
  }
  if (target.id === `${p}-main`) {
    ed.main = target.value;
    refill(ed, root, p);
    if (ed.main === NEW) root.querySelector(`#${p}-new-main-name`)?.focus();
    return true;
  }
  return false;
}

/** Tạo chủ đề / main topic mới ngay trong khung chọn. true = đã xử lý. */
export async function placeSubmit(ed, form, root, p) {
  if (!ed) return false;
  if (form.id === `${p}-new-topic`) {
    const name = form.querySelector(`#${p}-new-topic-name`)?.value.trim();
    if (!name) return true;
    const saved = await makeTopic(ed.family, name);
    ed.topic = saved.id;
    ed.main = "";
    refill(ed, root, p);
    return true;
  }
  if (form.id === `${p}-new-main`) {
    const name = form.querySelector(`#${p}-new-main-name`)?.value.trim();
    if (!name || !ed.topic || ed.topic === NEW) return true;
    const saved = await makeMain(ed.topic, name);
    ed.main = saved.id;
    refill(ed, root, p);
    return true;
  }
  return false;
}

export function placeValue(ed) {
  if (!ed.topic || ed.topic === NEW) throw new Error("Chọn chủ đề (hoặc tạo chủ đề mới rồi bấm Tạo chủ đề)");
  if (ed.main === NEW) throw new Error("Tạo main topic mới hoặc chọn Không gắn main topic");
  return { family: ed.family, plan_topic_id: ed.topic, main_topic_id: ed.main || "" };
}

/** Chỗ xếp mới khác chỗ hiện tại của mục (mục cũ chưa có tuyến luôn tính là khác). */
export function placeChanged(c, v) {
  const p = placeOf(c);
  return p.fam === LEGACY || p.fam !== v.family || p.topic !== v.plan_topic_id || (p.main || "") !== v.main_topic_id;
}
