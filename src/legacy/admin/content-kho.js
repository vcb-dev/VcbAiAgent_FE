// Kho sưu tầm và Kho team của content: viết tay theo chủ đề, leader duyệt vào kho team.
import { api, esc, media, toast } from "./admin-api.js";

const DRAFT_KEY = "vcb-cc-draft";
let pack = { topics: [], items: [], team_items: [], pending: [], people: [], viewer: {} };
let topicId = "";
let composing = false;
let draftClip = null;
let watchTeam = "";
let watchUser = "";
let armed = "";
let editingTopic = "";
let topicArmed = "";

const viewer = () => pack.viewer || {};
const isAdmin = () => !!viewer().admin;
const peopleIn = () => (watchTeam ? (pack.people || []).filter((p) => p.team === watchTeam) : (pack.people || []));
const owns = (row, id) => id && String(row.owner_id || "") === String(id);
const inScope = (row) => {
  if (!isAdmin()) return true;
  if (watchUser) return owns(row, watchUser);
  if (!watchTeam) return true;
  if (row.team === watchTeam) return true;
  return peopleIn().some((p) => owns(row, p.id));
};
const writingSelf = () => !isAdmin() || watchUser === viewer().id;
const topics = () => (pack.topics || []).filter((t) => {
  if (!isAdmin() || watchUser) return !watchUser || owns(t, watchUser) || (pack.items || []).some((c) => c.topic_id === t.id && owns(c, watchUser));
  if (!watchTeam) return true;
  return peopleIn().some((p) => owns(t, p.id)) || (pack.items || []).some((c) => c.topic_id === t.id && inScope(c));
});
const itemsOf = (list) => (list || []).filter((c) => inScope(c) && (!topicId || c.topic_id === topicId));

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
  composing = true;
  return true;
}

const pinned = new Set();
const savingTopic = new Set();
const pendingDelete = new Set();
const pendingName = new Map();
let topicJob = null;

function topicKey(name) {
  return String(name || "").trim().toLocaleLowerCase("vi");
}

export function takeTopicJob() {
  const job = topicJob;
  topicJob = null;
  return job;
}

export function beginTopic(name) {
  const title = String(name || "").trim();
  const key = topicKey(title);
  if (!title) return null;
  const same = (t) => topicKey(t.name) === key;
  if (savingTopic.has(key)) {
    const pending = (pack.topics || []).find(same);
    if (pending) topicId = pending.id;
    return pending ? { id: pending.id, done: Promise.resolve(pending) } : null;
  }
  const found = (pack.topics || []).find((t) => same(t) && !String(t.id).startsWith("new_"));
  if (found) {
    topicId = found.id;
    composing = false;
    return { id: found.id, done: Promise.resolve(found) };
  }
  const id = "new_" + Math.random().toString(36).slice(2, 10);
  const topic = { id, name: title, owner_id: String(viewer().id || ""), user: viewer().name || "" };
  topicId = id;
  composing = false;
  pinned.add(id);
  savingTopic.add(key);
  pack = { ...pack, topics: [topic, ...(pack.topics || []).filter((t) => t.id !== id)] };
  const done = api.contentCollectTopic(title).then((saved) => {
    savingTopic.delete(key);
    pinned.delete(id);
    if (saved?.id) pinned.add(saved.id);
    if (topicId === id) topicId = saved.id;
    pack = { ...pack, topics: [saved, ...(pack.topics || []).filter((t) => t.id !== id && t.id !== saved.id)] };
    return saved;
  }).catch(async (err) => {
    savingTopic.delete(key);
    pinned.delete(id);
    pack = { ...pack, topics: (pack.topics || []).filter((t) => t.id !== id) };
    if (topicId === id) topicId = (pack.topics || [])[0]?.id || "";
    try { await load(); } catch { /* giữ danh sách vừa gỡ */ }
    throw err;
  });
  return { id, done };
}

export async function load() {
  const data = await api.contentCollect();
  const incoming = (data.topics || [])
    .filter((t) => t?.id && !pendingDelete.has(t.id))
    .map((t) => (pendingName.has(t.id) ? { ...t, name: pendingName.get(t.id) } : t));
  const kept = (pack.topics || []).filter((t) => t?.id && pinned.has(t.id) && !pendingDelete.has(t.id) && !incoming.some((x) => x.id === t.id));
  const named = (row) => (pendingName.has(row.id) ? { ...row, name: pendingName.get(row.id) } : row);
  pack = {
    topics: [...kept.map(named), ...incoming],
    items: (data.items || []).filter((c) => !pendingDelete.has(c.topic_id)),
    team_items: data.team_items || [],
    pending: (data.pending || []).filter((c) => !pendingDelete.has(c.topic_id)),
    people: data.people || [],
    viewer: data.viewer || {},
  };
  if (topicId && !topics().some((t) => t.id === topicId)) topicId = topics()[0]?.id || "";
  if (!topicId) topicId = topics()[0]?.id || "";
  return pack;
}

function clipChip(clip) {
  if (!clip) return "";
  const shot = clip.thumb
    ? `<img src="${esc(media(clip.thumb))}" alt="">`
    : (clip.upload_kind === "image" && clip.proxy ? `<img src="${esc(media(clip.proxy))}" alt="">` : `<span class="cc-ph">Video</span>`);
  return `<span class="cc-clip">${shot}<span>${esc(String(clip.name || "Video").replace(/\.[^.]+$/, ""))}</span></span>`;
}

function card(c, team) {
  const acts = team ? "" : `<span class="cc-acts">${c.place === "pending"
    ? `<span class="muted small">Chờ duyệt</span>`
    : `<button class="btn sm" type="button" data-cc-send="${esc(c.id)}">Gửi duyệt</button>`}
    <button class="btn sm" type="button" data-cc-del="${esc(c.id)}">${armed === c.id ? "Xoá?" : "Xoá"}</button></span>`;
  const who = isAdmin() && (c.owner || c.team) ? `<span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span>` : "";
  return `<article class="cc-card">
    <header><b>${esc(c.title)}</b>${who}</header>
    <p>${esc(c.body)}</p>
    ${c.review_reason ? `<span class="cc-reason">Từ chối: ${esc(c.review_reason)}</span>` : ""}
    ${clipChip(c.clip)}${acts}
  </article>`;
}

function reviewCard(c) {
  return `<article class="cc-card">
    <header><b>${esc(c.title)}</b><span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span></header>
    <p>${esc(c.body)}</p>
    ${clipChip(c.clip)}
    <span class="cc-acts">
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
  if (!isAdmin()) return "";
  const teams = [...new Set((pack.people || []).map((p) => p.team).filter(Boolean))].sort();
  const people = peopleIn();
  return `<div class="cc-admin">
    <label>Team<select id="cc-watch-team" class="in">${`<option value="">Tất cả team</option>`}${teams.map((t) => `<option value="${esc(t)}" ${watchTeam === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
    <label>Người dùng<select id="cc-watch-user" class="in">${`<option value="">${watchTeam ? "Mọi người trong team" : "Tất cả người dùng"}</option>`}${people.map((p) => `<option value="${esc(p.id)}" ${watchUser === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
  </div>`;
}

function topicRow(t) {
  const on = t.id === topicId ? " on" : "";
  const live = (writingSelf() || isAdmin()) && t.id && !String(t.id).startsWith("new_");
  if (editingTopic === t.id) {
    return `<form class="cc-topic-row${on}" data-cc-rename="${esc(t.id)}" autocomplete="off"><input class="in" value="${esc(t.name)}" maxlength="80" aria-label="Tên chủ đề" autocomplete="off"><button class="btn sm" type="submit">Lưu</button></form>`;
  }
  const who = isAdmin() && t.user ? `<span class="muted small">${esc(t.user)}</span>` : "";
  const acts = live ? `<span class="cc-topic-acts"><button type="button" class="cc-mini" data-cc-topic-edit="${esc(t.id)}">Sửa</button><button type="button" class="cc-mini" data-cc-topic-del="${esc(t.id)}">${topicArmed === t.id ? "Xoá?" : "Xoá"}</button></span>` : "";
  return `<div class="cc-topic-row${on}"><button type="button" class="cc-topic" data-cc-topic="${esc(t.id)}"><b>${esc(t.name)}</b>${who}</button>${acts}</div>`;
}

function topicList() {
  const rows = topics().map(topicRow).join("");
  const add = writingSelf() ? `<form id="cc-topic-form" class="cc-add" autocomplete="off"><input class="in" id="cc-topic-name" name="cc-topic-name" placeholder="Tên chủ đề" maxlength="80" autocomplete="off" enterkeyhint="done"><button class="btn sm" type="submit">Tạo</button></form>` : "";
  return `<aside class="cc-side"><div class="cc-side-h"><h2>Chủ đề</h2><span class="muted small">${topics().length}</span></div>${add}<div class="cc-topics">${rows || `<p class="cc-side-empty">Chưa có chủ đề.</p>`}</div></aside>`;
}

function emptyState(title, text) {
  return `<div class="cc-empty"><b>${title}</b><p>${text}</p></div>`;
}

function composer() {
  const current = topics().find((t) => t.id === topicId);
  return `<form id="cc-form" class="cc-form">
    <h2>Viết content mới</h2>
    ${draftClip ? clipChip(draftClip) : ""}
    <p class="muted">Vào chủ đề ${esc(current?.name || "")}</p>
    <label>Tiêu đề<input id="cc-title" class="in" maxlength="160"></label>
    <label>Nội dung<textarea id="cc-body" class="in" rows="8"></textarea></label>
    <span class="cc-acts"><button class="btn" type="button" data-cc-cancel>Huỷ</button><button class="btn pri" type="submit" ${current ? "" : "disabled"}>Lưu vào kho sưu tầm</button></span>
  </form>`;
}

export function view(mode) {
  const team = mode === "team";
  const list = team ? itemsOf(pack.team_items) : itemsOf(pack.items);
  const pending = (pack.pending || []).filter(inScope);
  const current = topics().find((t) => t.id === topicId);
  const head = team
    ? `<div class="cc-head"><div><h2>Kho team</h2><p class="muted">${list.length} content đã duyệt${viewer().leader ? ` · ${pending.length} chờ duyệt` : ""}</p></div></div>`
    : current
      ? `<div class="cc-head"><div><h2>${esc(current.name)}</h2><p class="muted">${list.length} content</p></div>
      ${writingSelf() && topicId ? `<button class="btn pri" type="button" data-cc-new>Viết content</button>` : ""}</div>`
      : "";
  const blank = !topics().length
    ? emptyState(team ? "Kho team còn trống" : "Chưa có chủ đề", team ? "Content vào đây khi leader duyệt." : "Đặt tên chủ đề bên trái, rồi viết content vào đó.")
    : !list.length && !(composing && !team) && !(pending.length && team)
      ? emptyState(team ? "Chưa có content trong kho team" : "Chủ đề chưa có content", team ? "Bài được duyệt sẽ hiện ở đây." : "Bấm Viết content để thêm bài vào chủ đề này.")
      : "";
  const body = composing && !team ? composer() : `${pending.length && team ? `<div class="cc-queue"><h3>Chờ duyệt</h3>${pending.map(reviewCard).join("")}</div>` : ""}
    ${blank || `<div class="cc-grid">${list.map((c) => card(c, team)).join("")}</div>`}`;
  return `<section class="cc-kho">${adminBar()}<div class="cc-split">${topicList()}${`<div class="cc-main">${head}${body}</div>`}</div></section>`;
}

export function onChange(target) {
  if (target.id === "cc-watch-team") {
    watchTeam = target.value;
    if (watchUser && !peopleIn().some((p) => p.id === watchUser)) watchUser = "";
    topicId = "";
    return true;
  }
  if (target.id === "cc-watch-user") {
    watchUser = target.value;
    topicId = "";
    return true;
  }
  return false;
}

export async function act(t, el) {
  if (t.dataset.ccTopicEdit) {
    editingTopic = t.dataset.ccTopicEdit;
    topicId = editingTopic;
    topicArmed = "";
    composing = false;
    return "paint";
  }
  if (t.dataset.ccTopicDel) {
    const id = t.dataset.ccTopicDel;
    if (topicArmed !== id) { topicArmed = id; return "paint"; }
    topicArmed = "";
    editingTopic = "";
    const prev = {
      topics: pack.topics,
      items: pack.items,
      pending: pack.pending,
      topicId,
    };
    pendingDelete.add(id);
    pinned.delete(id);
    pack = {
      ...pack,
      topics: (pack.topics || []).filter((row) => row.id !== id),
      items: (pack.items || []).filter((row) => row.topic_id !== id),
      pending: (pack.pending || []).filter((row) => row.topic_id !== id),
    };
    if (topicId === id) topicId = topics()[0]?.id || "";
    topicJob = {
      id,
      done: api.contentCollectTopicDelete(id).then(() => {
        pendingDelete.delete(id);
        return { id };
      }).catch(async (err) => {
        pendingDelete.delete(id);
        pack = { ...pack, topics: prev.topics, items: prev.items, pending: prev.pending };
        topicId = prev.topicId;
        try { await load(); } catch { /* giữ bản vừa trả lại */ }
        throw err;
      }),
    };
    return "paint";
  }
  if (t.dataset.ccTopic) {
    topicId = t.dataset.ccTopic;
    composing = false;
    editingTopic = "";
    topicArmed = "";
    return "paint";
  }
  if (t.hasAttribute("data-cc-new")) {
    if (!topicId) { toast("Tạo chủ đề trước", true); return "stop"; }
    composing = true;
    return "paint";
  }
  if (t.hasAttribute("data-cc-cancel")) {
    composing = false;
    draftClip = null;
    return "paint";
  }
  if (t.dataset.ccDel) {
    if (armed !== t.dataset.ccDel) { armed = t.dataset.ccDel; toast("Bấm lần nữa để xoá"); return "paint"; }
    armed = "";
    await api.contentCollectDelete(t.dataset.ccDel);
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
  if (form.id === "cc-topic-form") {
    const name = form.querySelector("#cc-topic-name")?.value.trim();
    if (!name) return "stop";
    const job = beginTopic(name);
    if (!job) return "stop";
    topicJob = job;
    return "paint";
  }
  if (form.dataset.ccRename) {
    const id = form.dataset.ccRename;
    const name = form.querySelector("input")?.value.trim();
    if (!name) return "stop";
    const prev = (pack.topics || []).find((row) => row.id === id);
    if (!prev) return "stop";
    if (topicKey(prev.name) === topicKey(name)) { editingTopic = ""; return "paint"; }
    pendingName.set(id, name);
    editingTopic = "";
    pack = { ...pack, topics: (pack.topics || []).map((row) => (row.id === id ? { ...row, name } : row)) };
    topicJob = {
      id,
      done: api.contentCollectTopicRename(id, name).then((saved) => {
        pendingName.delete(id);
        if (saved?.name) pack = { ...pack, topics: (pack.topics || []).map((row) => (row.id === id ? { ...row, name: saved.name } : row)) };
        return saved;
      }).catch(async (err) => {
        pendingName.delete(id);
        pack = { ...pack, topics: (pack.topics || []).map((row) => (row.id === id ? prev : row)) };
        try { await load(); } catch { /* giữ tên cũ */ }
        throw err;
      }),
    };
    return "paint";
  }
  if (form.id === "cc-form") {
    const body = {
      topic_id: topicId,
      title: form.querySelector("#cc-title")?.value || "",
      body: form.querySelector("#cc-body")?.value || "",
      clip: draftClip,
    };
    await api.contentCollectCreate(body);
    composing = false;
    draftClip = null;
    topicId = body.topic_id || topicId;
    toast("Đã lưu content");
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
