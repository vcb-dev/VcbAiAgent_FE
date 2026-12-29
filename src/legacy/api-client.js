// Thin fetch wrapper for the MVP FastAPI backend.

async function call(path, options = {}) {
  const { timeoutMs, signal: outerSignal, ...rest } = options;
  const method = String(rest.method || "GET").toUpperCase();
  const ms = timeoutMs ?? (method === "GET" || method === "HEAD" ? 20000 : 90000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const onOuterAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) ctrl.abort();
    else outerSignal.addEventListener("abort", onOuterAbort);
  }
  try {
    const res = await fetch(path, { headers: { "Content-Type": "application/json" }, signal: ctrl.signal, ...rest });
    if (res.status === 401 && !location.hash.startsWith("#/login")) {
      const next = encodeURIComponent(location.hash.replace(/^#/, "") || "/studio");
      location.hash = `#/login?next=${next}`;
    }
    if (!res.ok) {
      let detail = res.statusText;
      try { detail = (await res.json()).detail || detail; } catch { /* non-JSON error body */ }
      const error = new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      error.status = res.status;
      throw error;
    }
    return res.json();
  } catch (err) {
    if (err?.name === "AbortError") throw new Error("Máy chủ phản hồi quá lâu, vui lòng thử lại.");
    throw err;
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
  }
}

const job = (id) => `/api/jobs/${encodeURIComponent(id)}`;
const JOB_TASK_KEY = "vcb-create-job-task";
const delay = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(Object.assign(new Error("Đã huỷ dựng"), { name: "AbortError" }));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(Object.assign(new Error("Đã huỷ dựng"), { name: "AbortError" })); }, { once: true });
});

/** Tạo video: AI nhận việc và trả mã tác vụ ngay (A2 tìm footage 1–3 phút), trình duyệt hỏi tiến độ tới khi xong.
 * Cùng một nội dung bấm Dựng lại (sau khi mất mạng / tải lại trang) thì theo dõi tiếp lượt cũ, không tạo video thứ hai. */
async function createJob(body, signal) {
  const checkAbort = () => { if (signal?.aborted) { const e = new Error("Đã huỷ dựng"); e.name = "AbortError"; throw e; } };
  const serialized = JSON.stringify(body);
  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(JOB_TASK_KEY) || "null"); } catch { /* storage unavailable */ }
  if (!pending || pending.body !== serialized) {
    pending = { body: serialized, requestId: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, taskId: "" };
  }
  const remember = () => { try { sessionStorage.setItem(JOB_TASK_KEY, JSON.stringify(pending)); } catch { /* storage unavailable */ } };
  const forget = () => { try { sessionStorage.removeItem(JOB_TASK_KEY); } catch { /* storage unavailable */ } };
  remember();
  if (!pending.taskId) {
    let started;
    try {
      checkAbort();
      started = await call("/api/jobs/start", { method: "POST", body: JSON.stringify({ ...body, request_id: pending.requestId }), signal });
    } catch (err) {
      if (err.status && err.status < 500) forget();          // yêu cầu sai / đang quá tải: lần bấm sau là lượt mới
      throw new Error(err.status && err.status < 500 ? err.message
        : `Chưa nhận được mã tạo video: ${err.message}. Bấm Dựng lại để tiếp tục lượt này.`);
    }
    pending.taskId = started.id;
    remember();
  }
  let readFailures = 0;
  while (true) {
    checkAbort();
    let state;
    try {
      state = await call(`/api/jobs/tasks/${encodeURIComponent(pending.taskId)}`, { signal });
    } catch (err) {
      if (err.status === 404) {
        forget();
        throw new Error("AI đã khởi động lại nên mất tiến độ tạo video. Kiểm tra Danh sách dự án trước khi dựng lại.");
      }
      if (err.status === 401) throw err;
      readFailures += 1;
      if (readFailures >= 12) {
        throw new Error("Mất kết nối tiến độ tạo video. AI có thể vẫn đang chạy; bấm Dựng lại để tiếp tục theo dõi lượt này.");
      }
      await delay(5000, signal);                 // mất kết nối tạm thời: AI vẫn chạy, hỏi lại sau
      continue;
    }
    readFailures = 0;
    if (state.status === "done") {
      forget();
      if (state.job?.id) return state.job;
      if (state.job_id) return call(job(state.job_id));     // AI khởi động lại sau khi xong: chỉ còn mã dự án
      throw new Error("AI đã tạo xong nhưng không trả về mã dự án. Kiểm tra Danh sách dự án.");
    }
    if (state.status !== "running") {     // error | interrupted
      forget();
      throw new Error(state.error || "AI không tạo được video");
    }
    await delay(2500, signal);
  }
}

export const api = {
  templates: () => call("/api/templates"),
  bootstrap: (lite = false) => call(lite ? "/api/bootstrap?lite=1" : "/api/bootstrap"),
  library: (q = {}) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
    });
    const qs = p.toString();
    return call(qs ? `/api/library?${qs}` : "/api/library");
  },
  librarySummary: () => call("/api/library/summary"),
  librarySkus: () => call("/api/library/skus"),
  createJob,
  getJob: (id) => call(job(id)),
  jobStatus: (id) => call(`${job(id)}/status`),
  ship: (id, plan) => call(`${job(id)}/ship`, { method: "POST", body: JSON.stringify(plan) }),
  social: () => call("/api/social"),
  telegramStatus: () => call("/api/telegram/status"),
  renderHd: (id) => call(`${job(id)}/render-hd`, { method: "POST" }),
  split: (id, body) => call(`${job(id)}/split`, { method: "POST", body: JSON.stringify(body) }),
  deleteShot: (id, body) => call(`${job(id)}/delete-shot`, { method: "POST", body: JSON.stringify(body) }),
  zoomMove: (id, body) => call(`${job(id)}/zoom-move`, { method: "POST", body: JSON.stringify(body) }),
  voiceTrack: (id, audio) => call(`${job(id)}/voice-track`, { method: "POST", body: JSON.stringify({ audio }) }),
  illusOptions: (id, partId) => call(`${job(id)}/parts/${encodeURIComponent(partId)}/illus`),
  fill: (id, partId, clipId) => call(`${job(id)}/parts/${encodeURIComponent(partId)}/fill`, { method: "POST", body: JSON.stringify({ clip_id: clipId }) }),
  sourceOptions: (id) => call(`${job(id)}/source-options`),
  setSource: (id, partId, body) => call(`${job(id)}/parts/${encodeURIComponent(partId)}/source`, { method: "POST", body: JSON.stringify(body) }),
  select: (id, body) => call(`${job(id)}/select`, { method: "POST", body: JSON.stringify(body) }),
  subPos: (id, body) => call(`${job(id)}/sub-pos`, { method: "POST", body: JSON.stringify(body) }),
  subtitles: (id, cues) => call(`${job(id)}/subtitles`, { method: "POST", body: JSON.stringify({ cues }) }),
  emotion: (id, partId, emotion) => call(`${job(id)}/parts/${encodeURIComponent(partId)}/emotion`, { method: "POST", body: JSON.stringify({ emotion }) }),
  settings: (id, partial) => call(`${job(id)}/settings`, { method: "PATCH", body: JSON.stringify(partial) }),
  undo: (id) => call(`${job(id)}/undo`, { method: "POST" }),
  packageUrl: (id) => `${job(id)}/package`,
  aiModels: () => call("/api/ai-models"),
  music: (refresh = false) => call(refresh ? "/api/music?refresh=1" : "/api/music"),
  outros: () => call("/api/outros"),
  setOutro: (id, clipId) => call(`${job(id)}/outro`, { method: "PUT", body: JSON.stringify({ clip_id: clipId }) }),
  content: (q = {}) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => {
      if (v === undefined || v === "" || v === false || v === null) return;
      p.set(k, String(v));
    });
    const s = p.toString();
    return call("/api/content" + (s ? `?${s}` : ""));
  },
  contentOne: (id) => call(`/api/content/${encodeURIComponent(id)}`),
  contentTopicAdd: (name, family) => call("/api/content/topics", { method: "POST", body: JSON.stringify({ name, family }) }),
  contentTeams: () => call("/api/content/teams"),
  contentTranslation: (id, lang) => call(`/api/content/${encodeURIComponent(id)}/translation?lang=${encodeURIComponent(lang)}`),
  voiceStatus: () => call("/api/voice/status"),
  resize: (id, body) => call(`${job(id)}/resize-shot`, { method: "POST", body: JSON.stringify(body) }),
  move: (id, body) => call(`${job(id)}/move-shot`, { method: "POST", body: JSON.stringify(body) }),
  reorderParts: (id, order) => call(`${job(id)}/reorder-parts`, { method: "POST", body: JSON.stringify({ order }) }),
  presets: () => call("/api/studio-presets"),
  savePreset: (jobId, name) => call("/api/studio-presets", { method: "POST", body: JSON.stringify({ job_id: jobId, name }) }),
  deletePreset: (pid) => call(`/api/studio-presets/${encodeURIComponent(pid)}`, { method: "DELETE" }),
  deleteUpload: (uid) => call(`/api/uploads/${encodeURIComponent(uid)}`, { method: "DELETE" }),
  /** Upload one file in adaptive chunks. onProgress(0..1). Resolves to the clip.
   *  Proxy video.vcbagent.ai chặn body lớn (32 MB → 413 Content Too Large) nhưng 3 MB thì qua, nên bắt đầu ở 16 MB
   *  rồi GẶP 413 TỰ GIẢM NỬA (gửi lại đúng offset đó, chunk 413 không được server nhận nên trạng thái không đổi) cho
   *  tới khi qua — tự tìm chunk lớn nhất proxy cho phép để video lớn không tải "mãi không xong".
   *  meta.craftStep + meta.productSet (tải source thay 1 cảnh A4): gắn clip vào đúng công đoạn + mã SP, lưu bền trên R2. */
  upload: async (file, onProgress = () => {}, meta = null) => {
    const tag = meta ? `&craft_step=${encodeURIComponent(meta.craftStep || "")}&product_set=${encodeURIComponent(meta.productSet || "")}` : "";
    const MIN = 1 * 1024 * 1024;
    let chunk = 16 * 1024 * 1024;
    let uid = "";
    let off = 0;
    while (off < file.size || off === 0) {
      const end = Math.min(off + chunk, file.size);
      const last = end >= file.size ? 1 : 0;
      const res = await fetch(`/api/uploads?uid=${uid}&last=${last}${tag}`, { method: "POST", headers: { "X-Filename": encodeURIComponent(file.name), "Content-Type": "application/octet-stream" },
        body: file.slice(off, end) });
      if (res.status === 413 && chunk > MIN) { chunk = Math.max(MIN, Math.floor(chunk / 2)); continue; }   // proxy chặn: thu nhỏ, gửi lại đúng offset
      if (!res.ok) { let d = res.statusText; try { d = (await res.json()).detail || d; } catch { /* */ } throw new Error(d); }
      const r = await res.json();
      uid = r.uid;
      off = end;
      onProgress(Math.min(1, off / Math.max(file.size, 1)));
      if (last) return r.clip;
    }
  },
  studioVoice: (body) => call("/api/studio/voice", { method: "POST", body: JSON.stringify(body) }),
  // Viết lại một video hay trong Kho ảnh / video theo giọng HuyK, dựng bằng chính footage của nó
  remixSources: () => call("/api/remix/sources"),
  remixSource: (id) => call(`/api/remix/sources/${encodeURIComponent(id)}`),
  remixPrepare: (id, force = false) => call(`/api/remix/sources/${encodeURIComponent(id)}/prepare`, { method: "POST", body: JSON.stringify({ force }) }),
  remixWrite: (body) => call("/api/remix/write", { method: "POST", body: JSON.stringify(body), timeoutMs: 240000 }),
  // Tuyến A2: nguồn footage (Kho → web + VCBI), cào thêm video trên VCBI cho một cảnh (người dùng bấm, tốn phí)
  a2Status: () => call("/api/a2/status"),
  a2Crawl: (body) => call("/api/a2/crawl", { method: "POST", body: JSON.stringify(body) }),
  a2Refill: (jobId) => call(`/api/a2/refill/${encodeURIComponent(jobId)}`, { method: "POST" }),
  a2RefillState: (jobId) => call(`/api/a2/refill/${encodeURIComponent(jobId)}`),
  a2CrawlState: (jobId, partId) => call(`/api/a2/crawl/${encodeURIComponent(jobId)}/${encodeURIComponent(partId)}`),
  learnChat: (body) => call("/api/learn/chat", { method: "POST", body: JSON.stringify(body) }),
};
