// Tab "Phụ đề" (như mục chú thích của CapCut): bấm một dòng ở hàng "Văn bản" trên timeline → hiện các dòng của công đoạn
// đó để sửa chữ, xuống dòng, tách, gộp. Tự lưu; giọng đọc giữ nguyên.
import { api } from "./api-client.js";
import { applyJob, emit, setUi, store, toast } from "./editor-store.js";
import { esc, fmtTime } from "./format-helpers.js";
import { syncSubDrag } from "./sub-drag.js";

const r2 = (n) => Math.round(n * 100) / 100;
const cues = () => store.job?.timeline?.subtitles || [];
let whole = false;             // false = chỉ công đoạn đang chọn, true = cả video
let pending = null;            // { id, cues }: đã sửa trên màn hình, server chưa nhận
let timer = 0;
let seq = 0;
let lastKey = "";
let focusOn = null;            // { i, at }: đặt con trỏ sau khi vẽ lại

/** Công đoạn của một dòng: nơi dòng nằm nhiều nhất. Dòng vắt qua hai công đoạn chỉ hiện ở một nơi. */
function ownerOf(job, c) {
  const inside = (p) => Math.min(c.end, p.start + p.duration) - Math.max(c.start, p.start);
  return job.parts.reduce((best, p) => (inside(p) > inside(best) + 0.005 ? p : best), job.parts[0]);
}

/** Chọn công đoạn chứa dòng i (tách / gộp có thể đưa dòng sang công đoạn bên cạnh). */
function selOf(i) {
  const c = cues()[i];
  if (!c) return store.sel;
  const part = ownerOf(store.job, c), t = Math.max(c.start, part.start);
  return { part: part.part_id, shot: Math.max(part.shots.findIndex((s) => t < s.start + s.duration - 0.03), 0) };
}

/** Bấm một dòng trên timeline: tua tới đó, mở tab Phụ đề ở đúng công đoạn. */
export function openCaption(i) {
  const job = store.job, c = cues()[i];
  if (!job || !c) return;
  focusOn = { i, at: null };
  lastKey = "";
  setUi({ inspTab: "subs", subSel: i, sel: selOf(i), seekTo: c.start + 0.05 }, "seek");
  mark(i);
}

function mark(i) {
  document.querySelectorAll("#inspector .cap-row").forEach((r) => r.classList.toggle("on", Number(r.dataset.cap) === i));
  document.querySelectorAll("#timeline .tl-block.sub").forEach((b) => b.classList.toggle("active", Number(b.dataset.cue) === i));
}

/** Server trả job về giữa lúc đang gõ: giữ chữ đang gõ. Gọi trước khi vẽ. */
export function keepPending() {
  if (pending && store.job?.id === pending.id && store.job.timeline) store.job.timeline.subtitles = pending.cues;
}

function save(now) {
  clearTimeout(timer);
  timer = setTimeout(flush, now ? 0 : 700);
}

async function flush() {
  const p = pending;
  if (!p) return;
  const mine = ++seq;
  note("Đang lưu…");
  try {
    const job = await api.subtitles(p.id, p.cues);
    if (pending !== p || mine !== seq) return;               // đã sửa tiếp: lần lưu sau mới là bản cuối
    pending = null;
    if (store.job?.id === p.id) applyJob(job);
    note("Đã lưu");
  } catch (err) {
    if (pending === p) note("Chưa lưu được");
    toast(`Không lưu phụ đề: ${err.message}`);
  }
}

function note(t) {
  const el = document.getElementById("cap-note");
  if (el) el.textContent = t;
}

function put(next, { repaint = true, now = false, sel = null } = {}) {
  pending = { id: store.job.id, cues: next };
  store.job.timeline.subtitles = next;
  if (repaint) { store.sel = sel || selOf(focusOn?.i ?? store.subSel); lastKey = ""; emit(); }
  syncSubDrag();
  clearTimeout(timer);
  if (now || next.every((c) => c.text.trim())) save(now);    // ô đang xoá trắng để gõ lại: đợi gõ xong hoặc rời ô
}

const glue = (a, b) => `${a.replace(/\s+$/, "")}${/[\u3040-\u30ff\u3400-\u9fff]$/.test(a.trim()) ? "" : " "}${b.replace(/^\s+/, "")}`;

function merge(i) {                                          // dòng i + dòng i + 1
  const all = cues();
  const a = all[i], b = all[i + 1];
  if (!a || !b) return;
  focusOn = { i, at: a.text.trim().length };
  store.subSel = i;
  put([...all.slice(0, i), { start: a.start, end: b.end, text: glue(a.text, b.text) }, ...all.slice(i + 2)], { now: true });
}

/** Mốc tách ở đây chỉ là tạm; server đặt lại đúng lúc đọc tới chữ đó (subtitle_lines.retime). */
function split(i, at) {
  const all = cues();
  const c = all[i];
  const a = c.text.slice(0, at).trim(), b = c.text.slice(at).trim();
  if (!a || !b) { toast("Đặt con trỏ vào giữa câu, đúng chỗ muốn tách"); return; }
  if (c.end - c.start < 0.4) { toast("Dòng này quá ngắn để tách"); return; }
  const cut = r2(Math.min(Math.max(c.start + (c.end - c.start) * a.length / (a.length + b.length), c.start + 0.2), c.end - 0.2));
  focusOn = { i: i + 1, at: 0 };
  store.subSel = i + 1;
  put([...all.slice(0, i), { start: c.start, end: cut, text: a }, { start: cut, end: c.end, text: b }, ...all.slice(i + 1)], { now: true });
}

function remove(i) {
  const sel = store.sel;                                     // xoá thì ở yên công đoạn đang xem
  store.subSel = Math.max(0, i - 1);
  put(cues().filter((_, n) => n !== i), { now: true, sel });
}

async function reset() {
  if (!confirm("Bỏ mọi chỉnh sửa phụ đề của video này, chia lại tự động theo câu?")) return;
  clearTimeout(timer);
  pending = null;
  seq++;
  try {
    const job = await api.subtitles(store.job.id, null);
    lastKey = "";
    if (store.job?.id === job.id) applyJob(job);
  } catch (err) { toast(`Không đặt lại được phụ đề: ${err.message}`); }
}

const timeLabel = (c) => `${fmtTime(c.start)} · ${(c.end - c.start).toFixed(1)}s`;
const rowHtml = (c, i, n) => `<div class="cap-row${store.subSel === i ? " on" : ""}" data-cap="${i}">
    <div class="cap-top"><button type="button" class="cap-t" data-cap-act="seek" title="Tua tới dòng này">${timeLabel(c)}</button>
      <button type="button" class="small-btn" data-cap-act="split" title="Tách thành hai dòng tại con trỏ (Ctrl/⌘ + Enter)">Tách</button>
      <button type="button" class="small-btn" data-cap-act="merge" title="Gộp dòng dưới lên dòng này" ${i >= n - 1 ? "disabled" : ""}>Gộp dưới</button>
      <button type="button" class="small-btn" data-cap-act="del" title="Xoá dòng chữ này" aria-label="Xoá dòng">✕</button></div>
    <textarea rows="${Math.max(2, c.text.split("\n").length)}" maxlength="400" aria-label="Phụ đề ${i + 1}">${esc(c.text)}</textarea></div>`;

export function renderCaptions(el, s, labels) {
  const job = s.job;
  const list = cues();
  const part = job.parts.find((p) => p.part_id === s.sel.part) || job.parts[0];
  const typing = el.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA";
  const key = JSON.stringify([job.id, whole, part.part_id, s.subSel, !!job.sub_edits, !!job.voice_pending, list, job.parts.map((p) => p.part_id)]);
  if (key === lastKey && el.querySelector(".cap")) return;
  // đang gõ mà server trả về bản đã lưu (chỉ khác khoảng trắng): không vẽ lại, con trỏ đứng yên
  if (typing && !focusOn && lastKey && el.querySelectorAll(".cap-row").length === rowsOf(list, part).length) {
    lastKey = key;
    el.querySelectorAll(".cap-row").forEach((r) => { const c = list[Number(r.dataset.cap)]; if (c) r.querySelector(".cap-t").textContent = timeLabel(c); });   // server vừa đặt lại mốc theo giọng đọc
    return;
  }
  lastKey = key;
  const top = el.scrollTop;
  const rows = rowsOf(list, part);
  let head = null;
  const body = job.voice_pending ? '<p class="hint">Đang lồng tiếng. Có giọng đọc xong mới sửa được phụ đề.</p>'
    : rows.map((i) => {
      const p = ownerOf(job, list[i]);
      const h = whole && p !== head ? `<div class="sec-title">${esc(labels[job.parts.indexOf(p)])}</div>` : "";
      head = p;
      return h + rowHtml(list[i], i, list.length);
    }).join("") || '<p class="hint">Công đoạn này không có dòng riêng. Bấm "Cả video" để xem các dòng bên cạnh.</p>';
  el.innerHTML = `<div class="cap"><div class="part-head"><h3>${whole ? "Phụ đề cả video" : `Phụ đề · ${esc(labels[job.parts.indexOf(part)])}`}</h3><span id="cap-note" class="hint" role="status"></span></div>
    <div class="cap-bar"><button type="button" class="small-btn${whole ? "" : " on"}" data-cap-scope="0">Công đoạn này</button>
      <button type="button" class="small-btn${whole ? " on" : ""}" data-cap-scope="1">Cả video</button>
      ${job.sub_edits ? '<button type="button" class="small-btn" data-cap-reset>Về tự động</button>' : ""}</div>
    <p class="hint">Enter để xuống dòng. Tách và Gộp để chia lại câu. Chỉ đổi chữ trên video, giọng đọc giữ nguyên.</p>${body}</div>`;
  el.scrollTop = top;
  const f = focusOn;
  focusOn = null;
  const box = f && el.querySelector(`[data-cap="${f.i}"] textarea`);
  if (box) {
    box.focus({ preventScroll: true });
    const at = f.at ?? box.value.length;
    box.setSelectionRange(at, at);
    box.closest(".cap-row").scrollIntoView({ block: "nearest" });
  }
  wire(el);
}

function rowsOf(list, part) {
  return list.map((_, i) => i).filter((i) => whole || ownerOf(store.job, list[i]) === part);
}

function wire(el) {
  const root = el.querySelector(".cap");
  root.addEventListener("mousedown", (e) => { if (e.target.closest("[data-cap-act='split']")) e.preventDefault(); });    // giữ con trỏ trong ô chữ
  root.addEventListener("click", (e) => {
    const scope = e.target.closest("[data-cap-scope]");
    if (scope) { whole = scope.dataset.capScope === "1"; if (!whole && cues()[store.subSel]) store.sel = selOf(store.subSel); lastKey = ""; focusOn = { i: store.subSel, at: null }; renderCaptionsAgain(); return; }
    if (e.target.closest("[data-cap-reset]")) { reset(); return; }
    const act = e.target.closest("[data-cap-act]")?.dataset.capAct;
    if (!act) return;
    const row = e.target.closest("[data-cap]"), i = Number(row.dataset.cap), box = row.querySelector("textarea");
    if (act === "seek") seek(i);
    if (act === "split") split(i, box.selectionStart);
    if (act === "merge") merge(i);
    if (act === "del") remove(i);
  });
  root.addEventListener("focusin", (e) => {
    const i = Number(e.target.closest?.("textarea")?.closest("[data-cap]").dataset.cap ?? NaN);
    if (!Number.isNaN(i) && i !== store.subSel) seek(i);
  });
  root.addEventListener("input", (e) => {
    const i = Number(e.target.closest("[data-cap]").dataset.cap);
    e.target.rows = Math.max(2, e.target.value.split("\n").length);
    put(cues().map((c, n) => (n === i ? { ...c, text: e.target.value } : c)), { repaint: false });
    const block = document.querySelector(`#timeline .tl-block[data-cue="${i}"]`);
    if (block) block.textContent = e.target.value;
  });
  root.addEventListener("focusout", () => { if (pending) save(true); });
  root.addEventListener("keydown", (e) => {
    if (e.target.tagName !== "TEXTAREA" || e.isComposing) return;
    const i = Number(e.target.closest("[data-cap]").dataset.cap);
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); split(i, e.target.selectionStart); }
    if (e.key === "Backspace" && i > 0 && !e.target.selectionStart && !e.target.selectionEnd) { e.preventDefault(); merge(i - 1); }
  });
}

let again = () => {};
export const onCaptionRepaint = (fn) => { again = fn; };
const renderCaptionsAgain = () => again();

/** Tua video tới dòng đang sửa, không vẽ lại bảng (con trỏ giữ nguyên chỗ). */
function seek(i) {
  const c = cues()[i];
  if (!c) return;
  store.subSel = i;
  mark(i);
  const v = document.getElementById("player");
  if (v && !v.dataset.slipSrc && Number.isFinite(v.duration)) { v.pause(); v.currentTime = Math.min(c.start + 0.05, v.duration); }
}
