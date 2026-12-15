// Kho sưu tầm và Kho team của content: bài viết tay xếp theo Tuyến → Chủ đề → Main topic (tuỳ chọn), leader duyệt
// vào kho team. Cây chủ đề dùng chung với Kho sưu tầm ảnh / video và phần AI viết (collect-tree.js).
import { api, esc, media, toast } from "./admin-api.js";
import {
  LEGACY, byName, createTree, editorFor, loadPlan, mainOf, placeChange, placeChanged, placeEditor, placeOf,
  placeSubmit, placeValue, topicName, whereHtml,
} from "./collect-tree.js";

const DRAFT_KEY = "vcb-cc-draft";
const PLACE = "cc-f";    // tiền tố id các ô chọn tuyến / chủ đề / main topic trong khung viết

let pack = { topics: [], items: [], team_items: [], pending: [], people: [], viewer: {} };
let openId = "";         // bài đang mở chi tiết
let compose = null;      // { mode: "new" | "edit", id, family, topic, main, title, body } khung viết / sửa
let draftClip = null;
let watchTeam = "";
let watchUser = "";
let armed = "";

const legacyName = (id) => (pack.topics || []).find((t) => t.id === id)?.name || "Không rõ chủ đề";
const tree = createTree({ legacyName });
const viewer = () => pack.viewer || {};
const isAdmin = () => !!viewer().admin;
const peopleIn = () => (watchTeam ? (pack.people || []).filter((p) => p.team === watchTeam) : (pack.people || []));
const owns = (row, id) => id && String(row.owner_id || "") === String(id);
const mine = (row) => owns(row, viewer().id) || (!row.owner_id && viewer().name && row.owner === viewer().name);
// Kho sưu tầm dùng chung (2026-12-11): ai cũng thấy bài và Kho team của mọi người, lọc theo team / người.
// Sửa, xoá, gửi duyệt vẫn chỉ chủ bài (và admin) — xem canText / canPlace / detail().
const inScope = (row) => {
  if (watchUser) return owns(row, watchUser);
  if (!watchTeam) return true;
  if (row.team === watchTeam) return true;
  return peopleIn().some((p) => owns(row, p.id));
};
const writingSelf = () => !watchUser || watchUser === viewer().id;
const findItem = (id) => [...(pack.items || []), ...(pack.team_items || []), ...(pack.pending || [])].find((c) => c.id === id);
const rowsFor = (mode) => ((mode === "team" ? pack.team_items : pack.items) || []).filter(inScope);

// Quyền giống phía AI (content_collect.update_item): nội dung chỉ chủ bài sửa khi bài chưa vào kho team;
// xếp lại tuyến / chủ đề thì thêm leader của team (bài chờ duyệt / kho team) và admin.
const canText = (c) => c.place !== "team" && (mine(c) || isAdmin());
const canPlace = (c) => canText(c) || isAdmin()
  || (!!viewer().leader && !!viewer().team && c.team === viewer().team && (c.place === "pending" || c.place === "team"));

export function consumeDraft() {
  let raw = "";
  try { raw = sessionStorage.getItem(DRAFT_KEY) || ""; } catch { raw = ""; }
  if (!raw) return false;
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  try {
    const data = JSON.parse(raw);
    draftClip = data?.clip?.id ? data.clip : null;
  } catch {
    draftClip = null;
  }
  compose = { mode: "new", family: "", topic: "", main: "", title: "", body: "" };
  openId = "";
  return true;
}

/** Bài trong Kho sưu tầm (dùng chung) chọn làm tham khảo khi AI viết: { mine, others } — bài của tôi trước, rồi Kho
 *  team đã duyệt và bài của người khác. */
export function refItems() {
  const all = [...(pack.items || []), ...(pack.team_items || [])].filter((c) => (c.body || "").trim());
  return { mine: all.filter(mine), others: all.filter((c) => !mine(c)) };
}

export async function load() {
  const [data] = await Promise.all([api.contentCollect(), loadPlan()]);
  pack = {
    topics: data.topics || [],
    items: data.items || [],
    team_items: data.team_items || [],
    pending: data.pending || [],
    people: data.people || [],
    viewer: data.viewer || {},
  };
  return pack;
}

/** Ô "Thêm vào kho content" ở màn footage: bài của tôi, nhóm theo tuyến · chủ đề. */
export async function pickData() {
  const [data] = await Promise.all([api.contentCollectPick(), loadPlan()]);
  const legacy = new Map((data.topics || []).map((t) => [t.id, t.name]));
  const groups = new Map();
  const items = (data.items || []).map((c) => {
    const p = placeOf(c);
    const id = `${p.fam}|${p.topic}`;
    if (!groups.has(id)) {
      groups.set(id, p.fam === LEGACY ? `Chưa phân tuyến · ${legacy.get(p.topic) || "Không rõ chủ đề"}` : `${p.fam} · ${topicName(p.topic)}`);
    }
    return { ...c, group: id };
  });
  const topics = [...groups].map(([id, name]) => ({ id, name })).sort(byName);
  return { items, topics };
}

/** Giữ chữ đang gõ trước khi vẽ lại màn (đổi tab, nạp lại nền). */
export function capture(el) {
  if (compose) {
    const v = (id) => el.querySelector(id);
    if (v("#cc-title")) compose.title = v("#cc-title").value;
    if (v("#cc-body")) compose.body = v("#cc-body").value;
  }
  tree.capture(el);
}

export function mounted(el) {
  tree.mounted(el);
  if (!compose?.focus) return;
  const node = el.querySelector(compose.focus);
  compose.focus = "";
  node?.focus();
}

// ---------- vẽ ----------

function clipChip(clip) {
  if (!clip) return "";
  const shot = clip.thumb
    ? `<img src="${esc(media(clip.thumb))}" alt="">`
    : (clip.upload_kind === "image" && clip.proxy ? `<img src="${esc(media(clip.proxy))}" alt="">` : `<span class="cc-ph">Video</span>`);
  return `<span class="cc-clip">${shot}<span>${esc(String(clip.name || "Video").replace(/\.[^.]+$/, ""))}</span></span>`;
}

const placeChip = (c) => (c.place === "pending" ? '<span class="chip warn small">Chờ duyệt</span>'
  : c.place === "team" ? '<span class="chip ok small">Kho team</span>' : "");

function card(c) {
  const m = mainOf(placeOf(c).main);
  const who = c.owner || c.team ? `<span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span>` : "";
  return `<button type="button" class="cc-card cc-item${openId === c.id ? " sel" : ""}" data-cc-open="${esc(c.id)}" aria-pressed="${openId === c.id}">
    <span class="cc-item-top">${m ? `<span class="chip small">${esc(m.name)}</span>` : ""}${placeChip(c)}<span class="sp"></span>${who}</span>
    <b class="cc-item-title">${esc(c.title)}</b>
    <span class="cc-item-ex">${esc(c.body)}</span>
    ${c.review_reason ? `<span class="cc-reason">Từ chối: ${esc(c.review_reason)}</span>` : ""}
    ${clipChip(c.clip)}
  </button>`;
}

function reviewCard(c) {
  const canReview = isAdmin() || (viewer().leader && viewer().team && c.team === viewer().team);
  return `<article class="cc-card">
    <header><button type="button" class="cc-link" data-cc-open="${esc(c.id)}"><b>${esc(c.title)}</b></button><span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span></header>
    <span class="cc-where small">${whereHtml(c, legacyName)}</span>
    <p class="cc-item-ex">${esc(c.body)}</p>
    ${clipChip(c.clip)}
    <span class="cc-acts" ${canReview ? "" : "hidden"}>
      <button class="btn sm pri" type="button" data-cc-ok="${esc(c.id)}">Duyệt</button>
      <button class="btn sm" type="button" data-cc-no="${esc(c.id)}">Từ chối</button>
    </span>
    <form class="cc-reject" data-cc-why="${esc(c.id)}" hidden>
      <input class="in" name="reason" placeholder="Lý do từ chối" maxlength="300">
      <button class="btn sm" type="submit">Gửi lý do</button>
    </form>
  </article>`;
}

function adminBar() {
  const teams = [...new Set((pack.people || []).map((p) => p.team).filter(Boolean))].sort();
  const people = peopleIn();
  return `<div class="cc-admin">
    <label>Team<select id="cc-watch-team" class="in"><option value="">Tất cả team</option>${teams.map((t) => `<option value="${esc(t)}" ${watchTeam === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
    <label>Người dùng<select id="cc-watch-user" class="in"><option value="">${watchTeam ? "Mọi người trong team" : "Tất cả người dùng"}</option>${people.map((p) => `<option value="${esc(p.id)}" ${watchUser === p.id ? "selected" : ""}>${esc(p.name)}${p.id === viewer().id ? " (tôi)" : ""}</option>`).join("")}</select></label>
    <span class="muted small">Kho dùng chung: ai cũng xem và dùng được; chỉ người viết (và admin) sửa, xoá.</span>
  </div>`;
}

function composer() {
  const item = compose.id ? findItem(compose.id) : null;
  const textOk = !item || canText(item);
  const head = compose.mode === "new" ? "Viết content mới"
    : item && !item.plan_topic_id ? "Gắn tuyến cho content" : textOk ? "Sửa content" : "Xếp lại content";
  const title = compose.title ?? item?.title ?? "";
  const body = compose.body ?? item?.body ?? "";
  return `<section class="cc-form cc-compose">
    <h2>${head}</h2>
    ${draftClip && compose.mode === "new" ? clipChip(draftClip) : ""}
    ${placeEditor(compose, PLACE)}
    <form id="cc-form" class="cc-form-body">
      ${textOk ? `<label>Tiêu đề<input id="cc-title" class="in" maxlength="160" value="${esc(title)}"></label>
      <label>Nội dung<textarea id="cc-body" class="in" rows="10">${esc(body)}</textarea></label>`
    : `<div class="cc-readonly"><b>${esc(item.title)}</b><p>${esc(item.body)}</p></div>`}
      <span class="cc-acts"><button class="btn" type="button" data-cc-cancel>Huỷ</button><button class="btn pri" type="submit">${compose.mode === "new" ? "Lưu vào kho sưu tầm" : "Lưu"}</button></span>
    </form>
  </section>`;
}

function detail(c) {
  const legacy = placeOf(c).fam === LEGACY;
  const meta = [c.owner, c.team, c.created_at && `tạo ${c.created_at}`, c.updated_at && `sửa ${c.updated_at}`].filter(Boolean).join(" · ");
  const acts = [];
  if (canText(c)) acts.push(`<button class="btn sm" type="button" data-cc-edit="${esc(c.id)}">${legacy ? "Gắn tuyến" : "Sửa"}</button>`);
  else if (canPlace(c)) acts.push(`<button class="btn sm" type="button" data-cc-edit="${esc(c.id)}">${legacy ? "Gắn tuyến" : "Xếp lại"}</button>`);
  if (mine(c) && c.place !== "team" && c.place !== "pending") {
    acts.push(legacy
      ? '<span class="muted small">Gắn tuyến trước khi gửi duyệt</span>'
      : `<button class="btn sm pri" type="button" data-cc-send="${esc(c.id)}">Gửi duyệt</button>`);
  }
  if ((mine(c) || isAdmin()) && c.place !== "team") acts.push(`<button class="btn sm" type="button" data-cc-del="${esc(c.id)}">${armed === c.id ? "Xoá?" : "Xoá"}</button>`);
  return `<aside class="cc-detail" aria-label="Chi tiết content">
    <div class="cc-detail-h"><span class="cc-where">${whereHtml(c, legacyName)}</span><button type="button" class="cc-mini" data-cc-close aria-label="Đóng chi tiết">Đóng</button></div>
    <h2>${esc(c.title)}</h2>
    <div class="cc-meta">${placeChip(c)}<span class="muted small">${esc(meta)}</span></div>
    ${c.review_reason ? `<span class="cc-reason">Từ chối: ${esc(c.review_reason)}</span>` : ""}
    <div class="cc-body">${esc(c.body)}</div>
    ${clipChip(c.clip)}
    ${acts.length ? `<span class="cc-acts">${acts.join("")}</span>` : ""}
  </aside>`;
}

function emptyState(title, text) {
  return `<div class="cc-empty"><b>${title}</b><p>${text}</p></div>`;
}

export function view(mode) {
  const team = mode === "team";
  const editing = !!compose && (!team || compose.mode === "edit");   // Kho team: chỉ khung xếp lại của leader / admin
  const all = rowsFor(mode);
  const count = tree.ensure(all);
  if (openId && !findItem(openId)) openId = "";
  if (compose?.mode === "new" && !compose.family) Object.assign(compose, defaultsForNew());
  const list = tree.pick(all);
  const pending = team ? (pack.pending || []).filter(inScope) : [];
  const canWrite = !team && writingSelf();
  const legacy = tree.s.fam === LEGACY;
  const head = `<div class="cc-head"><div><h2 class="cc-crumb">${tree.crumbs()}</h2>
      <p class="muted">${team ? `${list.length} content đã duyệt${viewer().leader || isAdmin() ? ` · ${pending.length} chờ duyệt` : ""}` : `${list.length} content`}${legacy ? " · mở bài và bấm Gắn tuyến để xếp vào Tuyến → Chủ đề → Main topic" : ""}</p></div>
      ${canWrite && !editing ? '<button class="btn pri" type="button" data-cc-new>Viết content</button>' : ""}</div>`;
  const blank = !all.length && !pending.length
    ? emptyState(team ? "Kho team còn trống" : "Kho sưu tầm còn trống", team ? "Content vào đây khi leader duyệt." : "Chọn tuyến và chủ đề bên trái rồi bấm Viết content.")
    : !list.length
      ? emptyState(team ? "Chưa có content ở mục này" : "Mục này chưa có content", team ? "Bài được duyệt sẽ hiện theo tuyến và chủ đề của bài." : "Bấm Viết content để thêm bài vào đây.")
      : "";
  const body = editing ? composer()
    : `${pending.length ? `<div class="cc-queue"><h3>Chờ duyệt</h3>${pending.map(reviewCard).join("")}</div>` : ""}
      ${blank || `<div class="cc-grid">${list.map(card).join("")}</div>`}`;
  const open = openId && !editing ? findItem(openId) : null;
  return `<section class="cc-kho">${adminBar()}<div class="cc-split${open ? " has-detail" : ""}"><aside class="cc-side">${tree.side(count, { editable: !team })}</aside><div class="cc-main">${head}${body}</div>${open ? detail(open) : ""}</div></section>`;
}

function defaultsForNew() {
  const ed = editorFor({}, tree.s.fam);
  if (tree.canAdd()) Object.assign(ed, { family: tree.s.fam, topic: tree.s.topic, main: tree.target().main_topic_id });
  return ed;
}

// ---------- thao tác ----------

/** true = vẽ lại cả màn; "handled" = đã sửa tại chỗ; false = không phải ô của kho. */
export function onChange(target, root) {
  if (target.id === "cc-watch-team") {
    watchTeam = target.value;
    if (watchUser && !peopleIn().some((p) => p.id === watchUser)) watchUser = "";
    openId = "";
    return true;
  }
  if (target.id === "cc-watch-user") {
    watchUser = target.value;
    openId = "";
    return true;
  }
  return placeChange(compose, target, root, PLACE) ? "handled" : false;
}

export async function act(t, el) {
  if (tree.act(t)) {
    openId = ""; compose = null;
    return "paint";
  }
  if (t.dataset.ccOpen) {
    openId = openId === t.dataset.ccOpen ? "" : t.dataset.ccOpen;
    armed = "";
    return "paint";
  }
  if (t.hasAttribute("data-cc-close")) {
    openId = "";
    return "paint";
  }
  if (t.hasAttribute("data-cc-new")) {
    compose = { mode: "new", ...defaultsForNew(), title: "", body: "", focus: "#cc-title" };
    openId = "";
    return "paint";
  }
  if (t.dataset.ccEdit) {
    const c = findItem(t.dataset.ccEdit);
    if (!c) return "stop";
    const legacy = placeOf(c).fam === LEGACY;
    compose = { mode: "edit", id: c.id, ...editorFor(c, tree.s.fam), title: c.title, body: c.body, focus: legacy ? `#${PLACE}-fam` : "#cc-title" };
    return "paint";
  }
  if (t.hasAttribute("data-cc-cancel")) {
    compose = null;
    draftClip = null;
    return "paint";
  }
  if (t.dataset.ccDel) {
    if (armed !== t.dataset.ccDel) { armed = t.dataset.ccDel; toast("Bấm lần nữa để xoá"); return "paint"; }
    armed = "";
    await api.contentCollectDelete(t.dataset.ccDel);
    if (openId === t.dataset.ccDel) openId = "";
    toast("Đã xoá content");
    return "reload";
  }
  if (t.dataset.ccSend) {
    await api.contentCollectSubmit(t.dataset.ccSend);
    toast("Đã gửi leader duyệt");
    return "reload";
  }
  if (t.dataset.ccOk) {
    await api.contentCollectApprove(t.dataset.ccOk);
    toast("Đã đưa vào kho team");
    return "reload";
  }
  if (t.dataset.ccNo) {
    const form = el.querySelector(`[data-cc-why="${CSS.escape(t.dataset.ccNo)}"]`);
    if (form) form.hidden = false;
    return "stop";
  }
  return "";
}

export async function onSubmit(form) {
  const root = form.closest(".cc-kho") || document;
  if (await tree.submit(form)) { openId = ""; return "paint"; }
  if (await placeSubmit(compose, form, root, PLACE)) {
    root.querySelector("#cc-title")?.focus();
    return "stop";
  }
  if (form.id === "cc-form" && compose) {
    const place = placeValue(compose);
    const title = form.querySelector("#cc-title");
    const body = form.querySelector("#cc-body");
    if (compose.mode === "new") {
      const res = await api.contentCollectCreate({ ...place, title: title?.value || "", body: body?.value || "", clip: draftClip });
      openId = res?.item?.id || "";
      toast("Đã lưu content");
    } else {
      const item = findItem(compose.id);
      if (!item) throw new Error("Bài không còn trong kho");
      const patch = {};
      if (title && body) { patch.title = title.value; patch.body = body.value; }
      if (placeChanged(item, place)) Object.assign(patch, place);
      if (!Object.keys(patch).length) { compose = null; return "paint"; }
      await api.contentCollectUpdate(item.id, patch);
      openId = item.id;
      toast(patch.family ? "Đã lưu và xếp bài vào chỗ mới" : "Đã lưu content");
    }
    tree.goTo(place);
    compose = null;
    draftClip = null;
    return "reload";
  }
  if (form.dataset.ccWhy) {
    const reason = form.querySelector("[name=reason]")?.value || "";
    await api.contentCollectReject(form.dataset.ccWhy, reason);
    toast("Đã từ chối");
    return "reload";
  }
  return "";
}
