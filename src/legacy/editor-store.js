// Central editor state + actions. Views subscribe and re-render on every change.
import { api } from "./api-client.js";
import { pollWait } from "./poll-wait.js";
import { resizeAll, sizeOf } from "./sub-size.js";

export const store = {
  boot: null, job: null, sel: { part: "p1", shot: 0 }, libTab: "script", inspTab: "voice", zoom: 1, busy: "",
};
const listeners = [];
let saving = 0, shotTurn = 0, chain = Promise.resolve();   // lưu cảnh đã đổi hình trên preview, từng lệnh một
let poller = null, pollTurn = 0;

export const subscribe = (fn) => {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
};
export function resetStore() {
  stopPoll();
  listeners.length = 0;
  Object.assign(store, { boot: null, job: null, sel: { part: "p1", shot: 0 }, libTab: "script", inspTab: "voice", zoom: 1, busy: "", draftSettings: null });
}
export const emit = () => {
  try { window.__vcbJobId = store.job?.id || ""; } catch { /* ignore */ }
  listeners.forEach((fn) => fn(store));
};

export function setUi(patch, kind) {
  Object.assign(store, patch);
  if (kind) {
    listeners.forEach((fn) => fn(store, kind));
    return;
  }
  emit();
}

export const currentPart = () => store.job?.parts.find((p) => p.part_id === store.sel.part) || store.job?.parts[0];
export const currentShot = () => {
  const part = currentPart();
  return part ? part.shots[Math.min(store.sel.shot, part.shots.length - 1)] : null;
};

function setJob(job, older = false) {
  if (!older && store.job && job.id === store.job.id && job.render.revision < store.job.render.revision) return;  // stale
  store.job = job;
  if (!job.parts.some((p) => p.part_id === store.sel.part)) store.sel = { part: job.parts[0]?.part_id, shot: 0 };
  emit();
}

async function hydrateLibrary(sku) {
  store.boot.library = store.boot.library || [];
  if (!sku || store.boot._libSku === sku) return;
  try {
    const { clips } = await api.library({ sku, limit: 400 });
    const keep = (store.boot.library || []).filter((c) => c.product_set !== sku);
    store.boot.library = [...(clips || []), ...keep];
    store.boot._libSku = sku;
  } catch { /* panel footage trống, job vẫn mở */ }
}

// Same rule as the server's /status "pending": voice, web / AI pictures or HeyGen HuyK still to come.
const jobPending = (job) => !!(job.web_pending || job.voice_pending) || job.lipsync?.status === "pending";

function stopPoll() {
  pollTurn += 1;
  clearTimeout(poller);
  poller = null;
}

const SAME_ASKS = 3;                                                     // cùng một trạng thái: tải cả dự án nhiều nhất chừng này lần

function poll() {
  stopPoll();
  const id = store.job.id, turn = pollTurn, wait = pollWait(1000);
  let quiet = 0, behind = 0, asked = "", asks = 0;
  const tick = async () => {                                             // hẹn lượt sau khi lượt này xong: không bao giờ chồng request
    let next = 1000;
    try {
      const st = await api.jobStatus(id);                                // tiny payload; full job only on change
      if (turn !== pollTurn || store.job?.id !== id) return;
      wait.ok();
      const r = store.job.render;
      // pending counts too: voice / pictures can finish without a new status or revision (11/12/2026: polling
      // stopped there and the Studio stayed on "Đang lồng tiếng…" with the plan before the voice)
      const changed = st.revision !== r.revision || st.status !== r.status
        || (st.lipsync || null) !== (store.job.lipsync?.status || null) || !!st.pending !== jobPending(store.job);
      if (st.now) store.clockSkew = st.now - Date.now() / 1000;          // đồng hồ máy người dùng lệch server: thanh % vẫn đúng
      // Số bản của server nhỏ hơn: một lần có thể chỉ là câu trả lời đến muộn; hai lần liền là server đã quay về bản
      // cũ hơn (AI khởi động lại). Khi đó nhận bản của server, không thì mỗi giây lại tải cả dự án rồi bỏ đi (30/12/2026).
      behind = st.revision < r.revision ? behind + 1 : 0;
      const key = [st.revision, st.status, st.lipsync, st.pending].join("|");
      if (key !== asked) { asked = key; asks = 0; }
      if (changed && !saving && behind !== 1 && asks < SAME_ASKS) {
        const shot = shotTurn, job = await api.getJob(id);
        if (store.job?.id !== id) return;
        if (!saving && shot === shotTurn) { asks += 1; setJob(job, behind > 1); }   // vừa sửa cảnh trong lúc hỏi: câu trả lời này đã cũ
      } else if (st.status === "rendering") {                             // tới lượt dựng: tính giờ lại từ lúc bắt đầu thật
        if (!!st.queued !== !!r.queued || st.started !== r.started) { Object.assign(r, { queued: st.queued, started: st.started, eta: st.eta }); emit(); }
      }
      // keep following while pictures / HeyGen HuyK are still coming: each of them triggers one more render.
      // Stop after 5 quiet ticks, not the first: a finished voice can be saved a moment before its render starts.
      if (st.status !== "rendering" && !st.pending) {
        if (++quiet >= 5) return;
      } else quiet = 0;
    } catch (err) {                                                      // transient: ask again later, slower each time
      if (turn !== pollTurn || store.job?.id !== id) return;
      next = wait.fail(err);
      if (wait.gone) {
        const msg = "Không còn tìm thấy dự án này trên máy chủ (có thể đã bị xoá).", r = store.job.render;
        if (r.status === "rendering" || jobPending(store.job)) {         // không để khung video ghi "đang dựng" mãi
          Object.assign(store.job, { voice_pending: false, web_pending: false });
          Object.assign(r, { status: "error", error: msg });
          emit();
        }
        toast(msg);
        return;
      }
    }
    if (turn === pollTurn) poller = setTimeout(tick, next);
  };
  poller = setTimeout(tick, 1000);
}

const TEXT_KEYS = new Set(["subtitles", "subtitle_style", "subtitle_size", "subtitle_font", "hook_text"]);

let textTurn = 0;

/** Kiểu chữ và bật/tắt phụ đề: lưu rồi đổi lớp chữ trên preview, không dựng lại video. */
async function saveTextSettings(partial) {
  const job = store.job;
  if (!job) return;
  const prev = { ...(job.settings || {}) }, prevPos = job.sub_pos;
  const turn = ++textTurn;                             // bấm + liên tiếp: chỉ câu trả lời của lần bấm cuối được ghi vào
  job.settings = { ...prev, ...partial };
  if ("subtitle_size" in partial) job.sub_pos = resizeAll(job.sub_pos, sizeOf(job.settings));
  emit();
  try {
    const next = await api.settings(job.id, partial);
    if (turn !== textTurn) return;
    if (store.job?.id === next.id) {
      store.job.settings = { ...(store.job.settings || {}), ...(next.settings || {}) };
      if ("subtitle_size" in partial && next.sub_pos) store.job.sub_pos = next.sub_pos;
    }
  } catch (err) {
    if (store.job?.id === job.id && turn === textTurn) { store.job.settings = prev; store.job.sub_pos = prevPos; }
    toast(`Không lưu kiểu chữ: ${err.message}`);
  }
  emit();
}

/** Chờ mọi cảnh vừa sửa lưu xong (trước khi xuất). */
export const settled = () => chain;

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

/** Đổi giây lấy / tốc độ / phóng khung của một cảnh: preview đổi ngay (live-cut.js), server lưu và dựng lại ở nền. */
function saveShot(partId, idx, option) {
  const job = store.job, turn = ++shotTurn;
  const shots = [job.parts.find((p) => p.part_id === partId)?.shots?.[idx],
    job.timeline.shots.find((s) => s.part_id === partId && s.index === idx)].filter(Boolean);
  const start = job.parts.find((p) => p.part_id === partId)?.start || 0;
  if (option.half) {                                   // nửa trên của khối 1/2 chạy liền qua mọi cảnh của khối
    shots.splice(0, shots.length, ...job.parts.filter((p) => p.part_id === partId).flatMap((p) => p.shots), ...job.timeline.shots.filter((s) => s.part_id === partId));
  }
  const before = shots.map((s) => s.selected);
  const next = pick(option, ["src_in", "speed", "zoom", "zoom_x", "zoom_y"]);
  Object.keys(next).forEach((k) => { next[k] = Math.round(next[k] * 100) / 100; });     // server lưu hai số lẻ
  shots.forEach((s) => {
    s.selected = option.half ? { ...s.selected, top: { ...s.selected.top, ...next, src_in: next.src_in + ((s.start ?? start) - start) * (next.speed || 1) } }
      : { ...s.selected, ...next };
  });
  saving++;
  emit();
  chain = chain.then(async () => {
    try {
      const out = await api.select(job.id, { part_id: partId, shot_index: idx, option });
      if (store.job?.id !== job.id) return;
      if (turn === shotTurn) setJob(out);
    } catch (err) {
      if (store.job?.id !== job.id) return;
      if (turn === shotTurn) {
        const now = await api.getJob(job.id).catch(() => null);
        if (now && turn === shotTurn) setJob(now);
        else if (turn === shotTurn) { shots.forEach((s, i) => { s.selected = before[i]; }); emit(); }
      }
      toast(`Không lưu cảnh: ${err.message}`);
    } finally {
      saving--;
      if (!saving && store.job?.id === job.id) poll();
    }
  });
}

export function applyJob(job) {
  setJob(job);
  poll();
}

/** A short message at the bottom of the Studio (instead of a blocking browser alert). */
export function toast(msg, bad = true) {
  let t = document.getElementById("st-toast");
  if (!t) { t = document.createElement("div"); t.id = "st-toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg;
  t.className = bad ? "bad on" : "on";
  clearTimeout(t._h);
  t._h = setTimeout(() => { t.className = bad ? "bad" : ""; }, 4200);
}

let currentBuildAbort = null;

/** Run an editor action: shows a busy label, applies the returned job, then follows the re-render.
 *  cancellable=true: AbortController ký vào store để nút "Huỷ dựng" có thể gọi .abort().
 */
export async function run(label, action, cancellable = false) {
  const ctrl = cancellable ? new AbortController() : null;
  if (cancellable) {
    currentBuildAbort = ctrl;
    store.cancellable = true;
  }
  store.busy = label;
  emit();
  try {
    await chain;                                       // cảnh vừa sửa phải lưu xong đã
    setJob(await action(ctrl?.signal));
    poll();
  } catch (err) {
    if (err?.name === "AbortError") toast("Đã huỷ dựng · timeline đã xoá, chọn template khác để dựng lại");
    else toast(`${label.replace(/^Đang /, "Không ")}: ${err.message}`);
  } finally {
    if (cancellable && currentBuildAbort === ctrl) { currentBuildAbort = null; store.cancellable = false; }
    store.busy = "";
    emit();
  }
}

/** Huỷ phiên dựng đang chạy: ngắt polling, xoá task_id trong sessionStorage, xoá timeline/job hiện tại. */
export function cancelBuild() {
  if (!currentBuildAbort) return;
  currentBuildAbort.abort();
  try { sessionStorage.removeItem("vcb-create-job-task"); } catch { /* storage unavailable */ }
  store.job = null;
  store.sel = { part: "p1", shot: 0 };
  emit();
}

export const actions = {
  cancelBuild,
  build: (body) => run(body.line === "A2" ? "Đang lồng tiếng, tìm footage từng cảnh (Kho → web + VCBI) · 1–3 phút"
    : "Đang lập kế hoạch và chọn footage", async (signal) => {
    const job = await api.createJob(body, signal);
    hydrateLibrary(job.sku).then(() => { if (store.job?.id === job.id) emit(); });
    return job;
  }, true),
  load: (id) => run("Đang mở dự án", async () => {
    const job = await api.getJob(id);
    await hydrateLibrary(job.sku);
    return job;
  }),
  choose: (partId, shotIndex, option) => {
    const sel = store.job?.parts.find((p) => p.part_id === partId)?.shots?.[shotIndex]?.selected;
    if (option.kind === "clip" && option.src_in != null && sel?.kind === "clip" && (option.half ? sel.top?.clip_id : sel.clip_id) === option.clip_id) {
      return saveShot(partId, shotIndex, option);
    }
    return run("Đang thay cảnh", () => api.select(store.job.id, { part_id: partId, shot_index: shotIndex, option }));
  },
  emotion: (partId, emotion) => run("Đang đọc lại giọng HuyK với cảm xúc mới", () => api.emotion(store.job.id, partId, emotion)),
  settings: (partial) => {
    const textOnly = Object.keys(partial).every((k) => TEXT_KEYS.has(k));
    if (textOnly) return saveTextSettings(partial);
    return run(partial.voice ? "Đang đổi giọng đọc" : "Đang áp dụng tùy chọn", () => api.settings(store.job.id, partial));
  },
  undo: () => run("Đang hoàn tác", () => api.undo(store.job.id)),
  source: (partId, role, craftStep, huykAction, craftOrigin) => run("Đang đổi cảnh source", () => api.setSource(store.job.id, partId, { role, craft_step: craftStep || null, huyk_action: huykAction || null, craft_origin: craftOrigin || null })),
  renderHd: () => run("Đang render bản HD", () => api.renderHd(store.job.id)),
  split: (partId, shotIndex) => run("Đang tách shot", () => api.split(store.job.id, { part_id: partId, shot_index: shotIndex })),
  zoomMove: (partId, shotIndex, on) => run(on ? "Đang thêm chuyển động zoom" : "Đang bỏ chuyển động zoom", () => api.zoomMove(store.job.id, { part_id: partId, shot_index: shotIndex, on })),
  deleteShot: (partId, shotIndex) => run("Đang xoá shot", () => api.deleteShot(store.job.id, { part_id: partId, shot_index: shotIndex })),
  outro: (clipId) => run(clipId ? "Đang đổi outro" : "Đang bỏ outro", () => api.setOutro(store.job.id, clipId)),
  resize: (partId, shotIndex, duration) => run("Đang chỉnh độ dài shot", () => api.resize(store.job.id, { part_id: partId, shot_index: shotIndex, duration })),
  move: (partId, shotIndex, toPart, toIndex) => run(partId === toPart ? "Đang đổi chỗ shot" : "Đang chép clip sang phần khác",
    () => api.move(store.job.id, { part_id: partId, shot_index: shotIndex, to_part: toPart, to_index: toIndex })),
  reorderParts: (order) => run("Đang sắp lại thứ tự các khối kịch bản", () => api.reorderParts(store.job.id, order)),
  voiceTrack: (audio) => run("Đang đưa voice vào timeline, cắt ghép footage theo độ dài voice", () => api.voiceTrack(store.job.id, audio)),
};
