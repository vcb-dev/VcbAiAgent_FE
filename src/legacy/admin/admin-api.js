// API + small UI helpers shared by the admin screens. Reuses the Studio's fetch wrapper and formatters.
import { reportUnauthorized } from "../../lib/session.js";
import { api as studioApi } from "../api-client.js";
import { appUrl, esc, fmtTime, media, money } from "../format-helpers.js";

export { appUrl, esc, fmtTime, media, money };

/** Chủ đề kho: string (cũ) hoặc { name, family }. family null = mọi tuyến (legacy). */
export const topicName = (t) => (typeof t === "string" ? t : (t?.name ?? ""));
export const topicsForFamily = (list, fam) =>
  (list || []).filter((t) => !fam || typeof t === "string" || !t.family || t.family === fam);

/** Dự án còn việc đang chạy → cần hỏi lại. AI bản cũ chưa gửi `active` thì nhìn trạng thái như trước. */
export const jobActive = (j) => j.active ?? ["rendering", "created"].includes(j.state);

const SWR_PREFIX = "vcb-swr-";

export function clearSwrCache() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith(SWR_PREFIX) || k.startsWith("vcb-cache-") || k === "vcb-boot-v1")) {
        sessionStorage.removeItem(k);
      }
    }
  } catch { /* ignore */ }
}

/** Ghi đè cache SWR của một key (sau khi lưu/xoá) để lần render sau không nạp lại bản cũ. */
export function primeSwr(key, value) {
  try { sessionStorage.setItem(SWR_PREFIX + key, JSON.stringify(value)); } catch { /* quota */ }
}

/** Stale-While-Revalidate qua sessionStorage: trả cache ngay khi reload, nền fetch bản mới và gọi onFresh(fresh). */
export async function swr(key, fetcher, onFresh) {
  let cached = null;
  try {
    const raw = sessionStorage.getItem(SWR_PREFIX + key);
    if (raw) cached = JSON.parse(raw);
  } catch { /* ignore */ }
  const run = async () => {
    const fresh = await fetcher();
    try { sessionStorage.setItem(SWR_PREFIX + key, JSON.stringify(fresh)); } catch { /* quota */ }
    return fresh;
  };
  if (cached !== null) {
    run().then((fresh) => onFresh?.(fresh)).catch(() => {});
    return cached;
  }
  return run();
}

async function call(path, options = {}) {
  const { timeoutMs, ...rest } = options;
  const method = String(rest.method || "GET").toUpperCase();
  const ms = timeoutMs ?? (method === "GET" || method === "HEAD" ? 20000 : 120000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(path, { headers: { "Content-Type": "application/json" }, signal: ctrl.signal, ...rest });
    if (res.status === 401) reportUnauthorized();
    if (!res.ok) {
      let detail = res.statusText;
      try { const body = await res.json(); detail = body.detail || body.message || detail; } catch { /* non-JSON body */ }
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
  }
}

export const api = {
  editTemplates: (q = {}) => call(`/api/v1/edit-templates?${new URLSearchParams(q)}`),
  editTemplate: (id, version = 0) => call(`/api/v1/edit-templates/${encodeURIComponent(id)}?version=${version}`),
  editTemplateVersions: id => call(`/api/v1/edit-templates/${encodeURIComponent(id)}/versions`),
  editTemplateSave: (id, b) => call(`/api/v1/edit-templates${id ? '/' + encodeURIComponent(id) : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(b) }),
  editTemplateStatus: (id, status) => call(`/api/v1/edit-templates/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
  editTemplateUpload: (id, b) => call(`/api/v1/edit-templates/${encodeURIComponent(id)}/upload`, { method: 'POST', body: JSON.stringify(b) }),
  editTemplateLink: (id, b) => call(`/api/v1/edit-templates/${encodeURIComponent(id)}/link`, { method: 'POST', body: JSON.stringify(b) }),
  videoProjects: (q = {}) => call(`/api/v1/video-projects?${new URLSearchParams(q)}`),
  videoProject: id => call(`/api/v1/video-projects/${encodeURIComponent(id)}`),
  videoProjectLink: (id, key) => call(`/api/v1/video-projects/${encodeURIComponent(id)}/link`, { method: 'POST', body: JSON.stringify({ key }) }),
  videoProjectReview: (id, action, reason) => call(`/api/v1/video-projects/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ action, reason }) }),
  videoProjectExport: id => call(`/api/agent/projects/${encodeURIComponent(id)}/export`, { method: 'POST' }),
  agentVideoTask: id => call(`/api/agent/tasks/${encodeURIComponent(id)}`, { timeoutMs: 45000 }),   // AI giữ lệnh tới 25 giây khi tác vụ còn chạy
  // Kho hiệu ứng (17/12): dữ liệu ở BE bảng fx_item; từ vựng + tải âm thanh qua AI
  fxVocab: () => call("/api/fx/vocab"),
  fxTree: () => call("/api/v1/fx/tree"),
  fxItems: (q = {}) => call(`/api/v1/fx/items?${new URLSearchParams(q)}`),
  fxItem: id => call(`/api/v1/fx/items/${encodeURIComponent(id)}`),
  fxCreate: b => call("/api/v1/fx/items", { method: "POST", body: JSON.stringify(b) }),
  fxSave: (id, b) => call(`/api/v1/fx/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(b) }),
  fxStatus: (id, status) => call(`/api/v1/fx/items/${encodeURIComponent(id)}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  webMedia: () => call("/api/web-media/status"),
  webMediaSave: (patch) => call("/api/web-media/settings", { method: "PUT", body: JSON.stringify(patch) }),
  ...studioApi,
  jobs: () => call("/api/jobs"),
  badges: () => call("/api/badges"),
  system: () => call("/api/system"),
  restart: () => call("/api/system/restart", { method: "POST" }),
  review: (id, body) => call(`/api/jobs/${encodeURIComponent(id)}/review`, { method: "POST", body: JSON.stringify(body) }),
  coverage: () => call("/api/coverage"),
  librarySkus: () => call("/api/library/skus"),
  footageUsage: () => call("/api/footage/usage"),
  tagQueue: () => call("/api/review/tags"),
  sourceStatus: () => call("/api/source/status"),
  sourceScan: (only = "", folder = "") => call(`/api/source/scan?only=${encodeURIComponent(only)}&folder=${encodeURIComponent(folder)}`, { method: "POST" }),
  sourceScanCancel: () => call("/api/source/scan/cancel", { method: "POST" }),
  collection: () => call("/api/v1/kho/media"),
  // place: { family, plan_topic_id, main_topic_id, folder_id? } — chỗ xếp của file (tuyến → chủ đề → main topic →
  // thư mục). title: tên hiển thị của file (mặc định tên file).
  hook: () => call("/api/hook"),
  hookProduct: (body) => call("/api/hook/products", { method: "POST", body: JSON.stringify(body) }),
  hookUpload: async (file, productId, onProgress) => {
    const CHUNK = 3 * 1024 * 1024;
    const total = file.size || 1;
    let uid = "";
    const post = (off) => new Promise((resolve, reject) => {
      const last = off + CHUNK >= file.size || !file.size ? 1 : 0;
      const slice = file.slice(off, off + CHUNK);
      const xhr = new XMLHttpRequest();
      const q = new URLSearchParams({ product: uid ? "" : productId, uid, last: String(last) });
      xhr.open("POST", `/api/hook/uploads?${q}`);
      xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (ev) => {
        const pct = Math.min(99, Math.round(((off + (ev.loaded || 0)) / total) * 100));
        onProgress?.({ pct, phase: "up" });
      };
      xhr.upload.onload = () => { if (last) onProgress?.({ pct: 100, phase: "save" }); };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || "{}"); } catch { data = {}; }
        if (xhr.status < 200 || xhr.status >= 300) {
          let detail = data.detail || xhr.statusText || "Tải video thất bại";
          if (xhr.status === 413) detail = "File quá lớn cho một lần gửi. Thử lại file này.";
          reject(new Error(typeof detail === "string" ? detail : JSON.stringify(detail)));
          return;
        }
        resolve(data);
      };
      xhr.onerror = () => reject(new Error("Mất kết nối khi tải video"));
      xhr.send(slice);
    });
    for (let off = 0; off < file.size || off === 0; off += CHUNK) {
      const data = await post(off);
      uid = data.uid || uid;
      if (data.clip) return data.clip;
      if (off + CHUNK >= file.size || !file.size) return data.clip || null;
    }
    return null;
  },
  collectionUpload: async (file, place, onProgress, title = "") => {
    const CHUNK = 3 * 1024 * 1024;
    const total = file.size || 1;
    let uid = "";
    const post = (off) => new Promise((resolve, reject) => {
      const last = off + CHUNK >= file.size || !file.size ? 1 : 0;
      const slice = file.slice(off, off + CHUNK);
      const xhr = new XMLHttpRequest();
      const q = new URLSearchParams({
        family: place.family || "", topic: place.plan_topic_id || "", main: place.main_topic_id || "",
        folder: place.folder_id || "", title, uid, last: String(last),
      });
      xhr.open("POST", `/api/collection/uploads?${q}`);
      xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (ev) => {
        const pct = Math.min(99, Math.round(((off + (ev.loaded || 0)) / total) * 100));
        onProgress?.({ pct, phase: "up" });
      };
      xhr.upload.onload = () => { if (last) onProgress?.({ pct: 100, phase: "save" }); };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || "{}"); } catch { data = {}; }
        if (xhr.status < 200 || xhr.status >= 300) {
          let detail = data.detail || data.message || xhr.statusText || "Tải file thất bại";
          if (xhr.status === 413) detail = "File quá lớn cho một lần gửi. Thử lại file này.";
          reject(new Error(typeof detail === "string" ? detail : JSON.stringify(detail)));
          return;
        }
        resolve(data);
      };
      xhr.onerror = () => reject(new Error("Mất kết nối khi tải file"));
      xhr.send(slice);
    });
    for (let off = 0; off < file.size || off === 0; off += CHUNK) {
      const data = await post(off);
      uid = data.uid || uid;
      if (data.clip) return data.clip;
      if (off + CHUNK >= file.size || !file.size) return data.clip || null;
    }
    return null;
  },
  collectionFolderCreate: (body) => call("/api/v1/kho/media/folders", { method: "POST", body: JSON.stringify(body) }),
  collectionFolderRename: (id, name) => call(`/api/v1/kho/media/folders/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ name }) }),
  collectionFolderDelete: (id) => call(`/api/v1/kho/media/folders/${encodeURIComponent(id)}`, { method: "DELETE" }),
  collectionPlace: (id, body) => call(`/api/v1/kho/media/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  // khung Sửa: tên, ghi chú, link gốc, tóm tắt, trang nguồn, bản quyền, chỗ xếp trong một lần lưu
  collectionUpdate: (id, body) => call(`/api/v1/kho/media/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  collectionDelete: (id) => call(`/api/v1/kho/media/items/${encodeURIComponent(id)}`, { method: "DELETE" }),
  collectionLinksAdd: (body) => call("/api/v1/kho/media/links", { method: "POST", body: JSON.stringify(body) }),
  collectionLinkStates: (ids) => call(`/api/v1/kho/media/links?${new URLSearchParams({ ids: ids.join(",") })}`),
  collectionLinkRead: (id) => call(`/api/v1/kho/media/links/${encodeURIComponent(id)}/read`, { method: "POST" }),
  collectionLinkText: (id) => call(`/api/v1/kho/media/links/${encodeURIComponent(id)}/text`),
  collectionSubmit: (id) => call(`/api/v1/kho/media/items/${encodeURIComponent(id)}/submit`, { method: "POST" }),
  collectionApprove: (id) => call(`/api/v1/kho/media/items/${encodeURIComponent(id)}/approve`, { method: "POST" }),
  collectionReject: (id, reason) => call(`/api/v1/kho/media/items/${encodeURIComponent(id)}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  contentCollect: () => call("/api/v1/kho/posts"),
  contentCollectPick: () => call("/api/v1/kho/posts?pick=1"),
  // Kho sưu tầm xếp theo Tuyến → Chủ đề → Main topic (chung với AI viết)
  contentCollectPlan: () => call("/api/v1/kho/plan"),
  contentCollectPlanTopic: (family, name) => call("/api/v1/kho/plan/topics", { method: "POST", body: JSON.stringify({ family, name }) }),
  contentCollectPlanMain: (topicId, name) => call(`/api/v1/kho/plan/topics/${encodeURIComponent(topicId)}/main-topics`, { method: "POST", body: JSON.stringify({ name }) }),
  // đổi tên chủ đề / main topic (admin hoặc người tạo): dùng chung với AI viết
  contentCollectPlanTopicRename: (id, name) => call(`/api/v1/kho/plan/topics/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ name }) }),
  contentCollectPlanMainRename: (id, name) => call(`/api/v1/kho/plan/main-topics/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ name }) }),
  contentCollectCreate: (body) => call("/api/v1/kho/posts", { method: "POST", body: JSON.stringify(body) }),
  contentCollectUpdate: (id, body) => call(`/api/v1/kho/posts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  contentCollectClip: (id, clip) => call(`/api/v1/kho/posts/${encodeURIComponent(id)}/clip`, { method: "POST", body: JSON.stringify({ clip }) }),
  contentCollectDelete: (id) => call(`/api/v1/kho/posts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  contentCollectSubmit: (id) => call(`/api/v1/kho/posts/${encodeURIComponent(id)}/submit`, { method: "POST" }),
  contentCollectApprove: (id) => call(`/api/v1/kho/posts/${encodeURIComponent(id)}/approve`, { method: "POST" }),
  contentCollectReject: (id, reason) => call(`/api/v1/kho/posts/${encodeURIComponent(id)}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  deleteJob: (id) => call(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  bulkJobs: (body) => call("/api/jobs/bulk", { method: "POST", body: JSON.stringify(body) }),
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
  contentCreate: (body) => call("/api/content", { method: "POST", body: JSON.stringify(body) }),
  contentUpdate: (id, body) => call(`/api/content/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  contentDelete: (id) => call(`/api/content/${encodeURIComponent(id)}`, { method: "DELETE" }),
  // video đã dựng từ bài (mới nhất trước): trạng thái dựng, file đã xuất, lần duyệt cuối
  contentVideos: (id) => call(`/api/content/${encodeURIComponent(id)}/videos`),
  // leader trả bài về kèm góp ý (note rỗng = rút góp ý); Claude của người viết sửa theo
  contentFeedback: (id, note) => call(`/api/content/${encodeURIComponent(id)}/feedback`, { method: "POST", body: JSON.stringify({ note }) }),
  // khoá Claude (MCP) của chính mình: BE /api/v1/me/agent-keys; khoá chỉ hiện một lần lúc tạo
  agentKeys: () => call("/api/v1/me/agent-keys"),
  agentKeyCreate: (name) => call("/api/v1/me/agent-keys", { method: "POST", body: JSON.stringify({ name }) }),
  agentKeyRevoke: (id) => call(`/api/v1/me/agent-keys/${encodeURIComponent(id)}`, { method: "DELETE" }),
  // dựng HD trên cùng job (giữ giọng, cảnh, HuyK nhép miệng của bản nháp)
  jobRenderHd: (id) => call(`/api/jobs/${encodeURIComponent(id)}/render-hd`, { method: "POST" }),
  stories: () => call("/api/content/stories"),
  storySave: (id, body) => call(id ? `/api/content/stories/${encodeURIComponent(id)}` : "/api/content/stories", { method: id ? "PUT" : "POST", body: JSON.stringify(body) }),
  storyDelete: (id) => call(`/api/content/stories/${encodeURIComponent(id)}`, { method: "DELETE" }),
  storyTypeAdd: (label) => call("/api/content/story-types", { method: "POST", body: JSON.stringify({ label }) }),
  storyTypeDelete: (id) => call(`/api/content/story-types/${encodeURIComponent(id)}`, { method: "DELETE" }),
  contentGenerate: (body) => call("/api/content/generate", { method: "POST", body: JSON.stringify(body) }),
  // A1 · Bản tin thị trường vàng (luồng chuyển từ vcbagent): cào tin → nghiên cứu → kịch bản → kiểm + chấm → Kho content
  banTin: () => call("/api/a1-ban-tin"),
  banTinRun: (body) => call("/api/a1-ban-tin/run", { method: "POST", body: JSON.stringify(body) }),
  banTinStatus: (id) => call(`/api/a1-ban-tin/runs/${encodeURIComponent(id)}`),
  banTinRevise: (cid, note) => call(`/api/a1-ban-tin/revise/${encodeURIComponent(cid)}`, { method: "POST", body: JSON.stringify({ note }) }),
  contentGenerateStart: (body) => call("/api/content/generate/start", { method: "POST", body: JSON.stringify(body) }),
  contentGenerateStatus: (id) => call(`/api/content/generate/tasks/${encodeURIComponent(id)}`),
  contentVoice: (id, lang, voice = "") => call(`/api/content/${encodeURIComponent(id)}/voice`, { method: "POST", body: JSON.stringify({ lang, voice }) }),
  contentVoicePreview: (id, lang, voice = "") => call(`/api/content/${encodeURIComponent(id)}/voice-preview`, { method: "POST", body: JSON.stringify({ lang, voice }) }),
  voiceStatus: () => call("/api/voice/status"),
  exports: () => call("/api/exports"),
  social: () => call("/api/social"),
  socialSettings: (patch) => call("/api/social/settings", { method: "PUT", body: JSON.stringify(patch) }),
  socialSchedule: (body) => call("/api/social/schedule", { method: "POST", body: JSON.stringify(body) }),
  socialPost: (id, patch) => call(`/api/social/posts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(patch) }),
  socialPublish: (id) => call(`/api/social/posts/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  socialPull: () => call("/api/social/pull", { method: "POST" }),
  socialInsights: () => call("/api/social/insights"),
  socialLearn: () => call("/api/social/learn", { method: "POST" }),
  socialLesson: (id, patch) => call(`/api/social/lessons/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(patch) }),
  socialPage: (page_id) => call("/api/social/meta/page", { method: "POST", body: JSON.stringify({ page_id }) }),
  socialLibrary: () => call("/api/social/library"),
  research: () => call("/api/research"),
  researchPulse: () => call("/api/research/pulse"),
  researchAdd: (body) => call("/api/research/channels", { method: "POST", body: JSON.stringify(body) }),
  researchMake: (key, body) => call(`/api/research/videos/${encodeURIComponent(key)}/make`, { method: "POST", body: JSON.stringify(body || {}) }),
  researchMark: (key, body) => call(`/api/research/videos/${encodeURIComponent(key)}/mark`, { method: "PUT", keepalive: true, body: JSON.stringify(body) }),
  researchComments: (key) => call(`/api/research/videos/${encodeURIComponent(key)}/comments`, { method: "POST" }),
  researchDiscover: (body) => call("/api/research/discover", { method: "POST", body: JSON.stringify(body) }),
  lessonLearn: (family) => call("/api/research/lessons/learn", { method: "POST", body: JSON.stringify({ family }) }),
  lessonTeam: () => call("/api/research/lessons/team", { method: "POST" }),
  lessonResults: () => call("/api/research/lessons/results", { method: "POST" }),
  lessonRead: (family) => call("/api/research/lessons/read", { method: "POST", body: JSON.stringify({ family }) }),
  lessonEdit: (id, body) => call(`/api/research/lessons/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  lessonRemove: (id) => call(`/api/research/lessons/${encodeURIComponent(id)}`, { method: "DELETE" }),
  researchChannel: (id, body) => call(`/api/research/channels/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  researchRemove: (id) => call(`/api/research/channels/${id}`, { method: "DELETE" }),
  researchCrawl: (id) => call(`/api/research/channels/${id}/crawl`, { method: "POST" }),
  researchCrawlAll: () => call("/api/research/crawl-all", { method: "POST" }),
  researchSettings: (body) => call("/api/research/settings", { method: "PUT", body: JSON.stringify(body) }),
  researchVideo: (key) => call(`/api/research/videos/${encodeURIComponent(key)}`),
  researchScript: (key) => call(`/api/research/videos/${encodeURIComponent(key)}/script`, { method: "POST" }),
  researchRemix: (key, body) => call(`/api/research/videos/${encodeURIComponent(key)}/remix`, { method: "POST", body: JSON.stringify(body) }),
  researchFrames: (key) => call(`/api/research/videos/${encodeURIComponent(key)}/frames`, { method: "POST" }),
  researchDesign: (key, body) => call(`/api/research/videos/${encodeURIComponent(key)}/design`, { method: "POST", body: JSON.stringify(body) }),
  researchDesignVideo: (key, did, body) => call(`/api/research/videos/${encodeURIComponent(key)}/design/${did}/video`, { method: "POST", body: JSON.stringify(body) }),
  klingStatus: () => call("/api/kling/status"),
  researchDesignMetal: (key, did, metal) => call(`/api/research/videos/${encodeURIComponent(key)}/design/${did}`, { method: "PUT", body: JSON.stringify({ metal }) }),
  researchSave: (key, i) => call(`/api/research/videos/${encodeURIComponent(key)}/remix/${i}/save`, { method: "POST" }),
  ads: (by = "ad", q = {}) => call(`/api/ads?${new URLSearchParams({ by, ...q })}`),
  adsRefresh: () => call("/api/ads/refresh", { method: "POST" }),
  adsSettings: (body) => call("/api/ads/settings", { method: "PUT", body: JSON.stringify(body) }),
  socialBreakdown: (by, q = {}) => call(`/api/social/breakdown?${new URLSearchParams({ by, ...q })}`),
  inventory: () => call("/api/inventory"),
  inventoryRefresh: () => call("/api/inventory/refresh", { method: "POST" }),
  inventorySettings: (body) => call("/api/inventory/settings", { method: "PUT", body: JSON.stringify(body) }),
  inventoryPlan: (body) => call("/api/inventory/plan", { method: "POST", body: JSON.stringify(body) }),
  inventoryVideos: (sku) => call(`/api/inventory/videos/${encodeURIComponent(sku)}`),
  planRules: () => call("/api/plan-rules"),
  planRuleSave: (body) => call("/api/plan-rules", { method: "PUT", body: JSON.stringify(body) }),
  planRulePreview: (body) => call("/api/plan-rules/preview", { method: "POST", body: JSON.stringify(body) }),
  planRuleDelete: (id) => call(`/api/plan-rules/${encodeURIComponent(id)}`, { method: "DELETE" }),
  planRuleRun: (id) => call(`/api/plan-rules/${encodeURIComponent(id)}/run`, { method: "POST" }),
  planRuleAddSkus: (id, skus) => call(`/api/plan-rules/${encodeURIComponent(id)}/skus`, { method: "POST", body: JSON.stringify({ skus }) }),
  socialLibrarySync: (days, pages = []) => call("/api/social/library/sync", { method: "POST", body: JSON.stringify({ days, pages }) }),
  socialItem: (key) => call(`/api/social/library/item/${encodeURIComponent(key)}`),
  socialAnalyze: (key) => call(`/api/social/library/item/${encodeURIComponent(key)}/analyze`, { method: "POST" }),
  socialTip: (key, i) => call(`/api/social/library/item/${encodeURIComponent(key)}/tips/${i}`, { method: "POST" }),
  workflows: () => call("/api/workflows"),
  workflowSave: (id, data) => call(id ? `/api/workflows/${encodeURIComponent(id)}` : "/api/workflows", { method: id ? "PUT" : "POST", body: JSON.stringify(data) }),
  workflowDelete: (id) => call(`/api/workflows/${encodeURIComponent(id)}`, { method: "DELETE" }),
  workflowRun: (id) => call(`/api/workflows/${encodeURIComponent(id)}/run`, { method: "POST" }),
  workflowBlocks: () => call("/api/workflow-blocks?v=2"),
  workflowGroupSave: (id, data) => call(id ? `/api/workflow-block-groups/${encodeURIComponent(id)}` : "/api/workflow-block-groups", { method: id ? "PUT" : "POST", body: JSON.stringify(data) }),
  workflowGroupDelete: (id) => call(`/api/workflow-block-groups/${encodeURIComponent(id)}`, { method: "DELETE" }),
  workflowItemAdd: (gid, data) => call(`/api/workflow-block-groups/${encodeURIComponent(gid)}/items`, { method: "POST", body: JSON.stringify(data) }),
  workflowBlockSave: (id, data) => call(`/api/workflow-blocks/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(data) }),
  workflowBlockDelete: (id) => call(`/api/workflow-blocks/${encodeURIComponent(id)}`, { method: "DELETE" }),
  socialAutofill: () => call("/api/social/autofill", { method: "POST" }),
  socialRefreshPages: () => call("/api/social/meta/refresh", { method: "POST" }),
  socialSysToken: (token) => call("/api/social/meta/token", { method: "POST", body: JSON.stringify({ token }) }),
  socialTeams: (teams) => call("/api/social/teams", { method: "PUT", body: JSON.stringify({ teams }) }),
  socialPlan: (cid, patch) => call(`/api/social/plans/${encodeURIComponent(cid)}`, { method: "PUT", body: JSON.stringify(patch) }),
  socialHours: (cid) => call(`/api/social/plans/${encodeURIComponent(cid)}/hours`),
  socialPageMarket: (id, body) => call(`/api/social/pages/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  socialDisconnect: (p) => call(`/api/social/${p}`, { method: "DELETE" }),
  exportsDelete: (names) => call("/api/exports/delete", { method: "POST", body: JSON.stringify({ names }) }),
  telegramSend: (names, group) => call("/api/telegram/send", { method: "POST", body: JSON.stringify({ names, group: group || undefined }) }),
  telegramStatus: () => call("/api/telegram/status"),
  telegramDetect: () => call("/api/telegram/detect", { method: "POST" }),
  telegramGroupsSave: (groups) => call("/api/telegram/groups", { method: "PUT", body: JSON.stringify({ groups }) }),
  exportJob: (id) => call(`/api/jobs/${encodeURIComponent(id)}/export`, { method: "POST" }),
  exportSettings: () => call("/api/settings/export"),
  exportSettingsSave: (body) => call("/api/settings/export", { method: "PUT", body: JSON.stringify(body) }),
  voiceSettingsSave: (body) => call("/api/settings/voice", { method: "PUT", body: JSON.stringify(body) }),
  voiceTest: (body) => call("/api/voice/test", { method: "POST", body: JSON.stringify(body) }),
  aiSettings: () => call("/api/settings/ai"),
  aiUsage: (q = "") => call("/api/ai/usage" + (q ? "?" + q : "")),
  aiUsageSave: (body) => call("/api/ai/usage", { method: "PUT", body: JSON.stringify(body) }),
  aiKeys: (keys) => call("/api/settings/ai/keys", { method: "PUT", body: JSON.stringify({ keys }) }),
  aiModelsSave: (models) => call("/api/settings/ai/models", { method: "PUT", body: JSON.stringify({ models }) }),
  aiPrompt: (text) => call("/api/settings/ai/prompt", { method: "PUT", body: JSON.stringify({ text }) }),
  aiTest: (task, backup = false) => call("/api/settings/ai/test", { method: "POST", body: JSON.stringify({ task, backup }) }),
  contentVoiceUpload: (id, body) => call(`/api/content/${encodeURIComponent(id)}/voice-upload`, { method: "POST", body: JSON.stringify(body) }),
  topicAdd: (name, family) => call("/api/content/topics", { method: "POST", body: JSON.stringify({ name, family }) }),
  topicDelete: (name, family) => {
    const q = family ? `?family=${encodeURIComponent(family)}` : "";
    return call(`/api/content/topics/${encodeURIComponent(name)}${q}`, { method: "DELETE" });
  },
  // Kế hoạch content: định hướng chủ đề, main topic, phân loại chủ đề cũ (id chủ đề, không theo tên)
  contentPlan: () => call("/api/content/plan"),
  contentTeams: () => call("/api/content/teams"),
  contentOfficialSources: () => call("/api/content/official-sources"),
  contentOfficialSourcesSave: (items) => call("/api/content/official-sources", { method: "PUT", body: JSON.stringify({ items }) }),
  contentPlanTopic: (id, body) => call(`/api/content/plan/topics/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  contentPlanSplit: (id) => call(`/api/content/plan/topics/${encodeURIComponent(id)}/split`, { method: "POST", body: "{}" }),
  contentPlanMainAdd: (topicId, body) => call(`/api/content/plan/topics/${encodeURIComponent(topicId)}/main-topics`, { method: "POST", body: JSON.stringify(body) }),
  contentPlanMainUpdate: (id, body) => call(`/api/content/plan/main-topics/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  contentPlanMainMerge: (id, into) => call(`/api/content/plan/main-topics/${encodeURIComponent(id)}/merge`, { method: "POST", body: JSON.stringify({ into }) }),
  templates: () => call("/api/templates"),
  templateSave: (id, body) => call(`/api/templates/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  templateDelete: (id) => call(`/api/templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  templateReset: () => call("/api/templates/reset", { method: "POST" }),
  automation: () => call("/api/automation"),
  scheduleSave: (body, id) => call(id ? `/api/automation/schedules/${encodeURIComponent(id)}` : "/api/automation/schedules", { method: id ? "PUT" : "POST", body: JSON.stringify(body) }),
  scheduleDelete: (id) => call(`/api/automation/schedules/${encodeURIComponent(id)}`, { method: "DELETE" }),
  scheduleRun: (id) => call(`/api/automation/schedules/${encodeURIComponent(id)}/run`, { method: "POST" }),
  automationRun: (body) => call("/api/automation/run", { method: "POST", body: JSON.stringify(body) }),
  automationContentGap: (body) => call("/api/automation/content-gap", { method: "POST", body: JSON.stringify(body) }),
  automationPrepareContent: (body) => call("/api/automation/prepare-content", { method: "POST", body: JSON.stringify(body) }),
  automationCancel: () => call("/api/automation/cancel", { method: "POST" }),
  tagDecision: (clipId, body) => call(`/api/review/tags/${encodeURIComponent(clipId)}`, { method: "POST", body: JSON.stringify(body) }),
  setClipStep: (clipId, craft_step) => call(`/api/clips/${encodeURIComponent(clipId)}/craft-step`, { method: "POST", body: JSON.stringify({ craft_step }) }),
  setClipFolder: (clipId, body) => call(`/api/clips/${encodeURIComponent(clipId)}/folder`, { method: "POST", body: JSON.stringify(body) }),
  setClipsFolders: (groups) => call("/api/clips/folders", { method: "POST", body: JSON.stringify({ groups }) }),
  setClipsFolder: (ids, body) => call("/api/clips/folder", { method: "POST", body: JSON.stringify({ ...body, ids }) }),
  removeClips: (ids, restore = false, steps = []) => call("/api/clips/remove", { method: "POST", body: JSON.stringify({ ids, restore, steps }) }),
  emptyFolders: (sku, origin) => call(`/api/library/empty-folders?sku=${encodeURIComponent(sku || "")}&origin=${encodeURIComponent(origin || "")}`),
  saveEmptyFolders: (sku, origin, folders) => call("/api/library/empty-folders", { method: "PUT", body: JSON.stringify({ sku, origin, folders }) }),
  rules: () => call("/api/rules"),
  saveA4Rules: (built_in) => call("/api/rules/a4", { method: "PUT", body: JSON.stringify({ built_in }) }),
  saveContentRules: (docs) => call("/api/rules/content", { method: "PUT", body: JSON.stringify({ docs }) }),
};

export const STATE = {
  draft: ["Nháp · chờ duyệt render", "chip warn"],
  created: ["Mới tạo", "chip"], rendering: ["Đang render", "chip run"], render_error: ["Lỗi render", "chip bad"],
  missing_asset: ["Thiếu cảnh", "chip bad"], waiting_g2: ["Chờ G2", "chip warn"], passed: ["PASS", "chip ok"],
  rejected: ["LOẠI", "chip bad"], capcut: ["Đã chuyển CapCut", "chip ai"],
};
export const stateChip = (s) => `<span class="${(STATE[s] || ["", "chip"])[1]}">${esc((STATE[s] || [s])[0])}</span>`;
export const RIGHTS = { owned: ["VCB", "chip ok"], collected: ["Sưu tầm", "chip warn"], licensed: ["Có phép", "chip ok"] };

let toastTimer;
export function toast(msg, isErr = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast${isErr ? " err" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), isErr ? 6000 : 3000);
}
/** Toast có nút (vd. Hoàn tác): ở lại 12 giây, rê chuột vào thì không tắt. onAct chạy một lần khi bấm nút. */
export function toastAction(msg, label, onAct, ms = 12000) {
  const el = document.getElementById("toast");
  el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="toast-act">${esc(label)}</button><button type="button" class="toast-x" aria-label="Đóng">✕</button>`;
  el.className = "toast has-act";
  const box = el.firstElementChild;
  const hide = () => { if (box.isConnected) el.classList.add("hidden"); };
  const arm = () => { clearTimeout(toastTimer); toastTimer = setTimeout(hide, ms); };
  el.onmouseenter = () => { if (box.isConnected) clearTimeout(toastTimer); };
  el.onmouseleave = () => { if (box.isConnected) arm(); };
  el.querySelector(".toast-act").onclick = () => { clearTimeout(toastTimer); hide(); onAct(); };
  el.querySelector(".toast-x").onclick = () => { clearTimeout(toastTimer); hide(); };
  arm();
}

/** Thumbnail <img> that falls back to a neutral tile when the media file is missing (fresh clone, no proxies). */
export const thumbImg = (path, alt = "", cls = "") =>
  `<img class="${cls}" src="${esc(media(path))}" alt="${esc(alt)}" loading="lazy" decoding="async" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls}',style:'display:block;width:100%;height:100%;background:var(--thumb)'}))">`;

export const usd = (v) => money(v);
