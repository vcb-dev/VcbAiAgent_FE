/**
 * BE v1 API client — gọi thẳng /api/v1/* của NestJS backend.
 * Dành cho mọi thao tác CRUD dữ liệu: catalog, jobs, templates, workflows, schedules,
 * music, telegram, pricing, content-library, studio-presets, uploads, social, learn, ...
 *
 * Tác vụ AI (planning, voice, render, footage match, LLM, ...) vẫn gọi /api/v1/ai/* —
 * BE proxy sẽ forward sang AI service.
 *
 * Luồng chuẩn:
 *   FE  --(/api/v1/<domain>)-->  BE  <--> Postgres        (dữ liệu nghiệp vụ)
 *   FE  --(/api/v1/ai/*)-->      BE  --->  AI service     (tác vụ AI)
 */
import { appUrl, apiCreds } from "./appUrl";

const BASE = "/api/v1";

async function request(path, { method = "GET", body, query, headers = {} } = {}) {
  const qs = query
    ? "?" +
      new URLSearchParams(
        Object.fromEntries(
          Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ""),
        ),
      ).toString()
    : "";
  const init = {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    credentials: apiCreds,
  };
  if (body !== undefined && method !== "GET" && method !== "HEAD") {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  const res = await fetch(appUrl(`${BASE}${path}${qs}`), init);
  if (res.status === 401 && !location.hash.startsWith("#/login")) {
    const next = encodeURIComponent(location.hash.replace(/^#/, "") || "/studio");
    location.hash = `#/login?next=${next}`;
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const d = await res.json();
      msg = d?.message || d?.detail || msg;
    } catch {
      /* non-JSON */
    }
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  if (res.status === 204) return null;
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

const crud = (name) => ({
  list: (query) => request(`/${name}`, { query }),
  get: (id) => request(`/${name}/${encodeURIComponent(id)}`),
  create: (body) => request(`/${name}`, { method: "POST", body }),
  update: (id, body) => request(`/${name}/${encodeURIComponent(id)}`, { method: "PUT", body }),
  remove: (id) => request(`/${name}/${encodeURIComponent(id)}`, { method: "DELETE" }),
});

export const beApi = {
  request,

  // ---------- Auth ----------
  auth: {
    me: () => request("/auth/me"),
    login: (email, password) => request("/auth/login", { method: "POST", body: { email, password } }),
    logout: () => request("/auth/logout", { method: "POST" }),
  },

  // ---------- Data domains (CRUD sinh tự động) ----------
  catalog: {
    ...crud("catalog"),
    stats: () => request("/catalog/_stats"),
    byPool: (pool, opts = {}) => request("/catalog", { query: { pool, ...opts } }),
  },
  contentLibrary: crud("content-library"),
  templates: crud("templates"),
  workflows: {
    ...crud("workflows"),
    blocks: () => request("/workflows/blocks"),
    saveBlock: (body) => request("/workflows/blocks", { method: "POST", body }),
    updateBlock: (id, body) => request(`/workflows/blocks/${encodeURIComponent(id)}`, { method: "PUT", body }),
    removeBlock: (id) => request(`/workflows/blocks/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  schedules: crud("schedules"),
  automationRuns: crud("automation-runs"),
  jobs: {
    ...crud("jobs"),
    patch: (id, patch) => request(`/jobs/${encodeURIComponent(id)}/patch`, { method: "POST", body: patch }),
  },
  aiPricing: {
    activities: () => request("/ai-pricing/activities"),
    options: (activity) =>
      activity
        ? request(`/ai-pricing/options/by-activity/${encodeURIComponent(activity)}`)
        : request("/ai-pricing/options"),
    option: (id) => request(`/ai-pricing/options/${encodeURIComponent(id)}`),
    upsertActivity: (body) => request("/ai-pricing/activities", { method: "POST", body }),
    upsertOption: (body) => request("/ai-pricing/options", { method: "POST", body }),
  },
  benchmarks: {
    list: () => request("/benchmarks"),
    get: (key) => request(`/benchmarks/${encodeURIComponent(key)}`),
    upsert: (body) => request("/benchmarks", { method: "POST", body }),
  },
  music: {
    list: (q) => request("/music", { query: q }),
    get: (f) => request(`/music/${encodeURIComponent(f)}`),
    upsert: (body) => request("/music", { method: "POST", body }),
    use: (f) => request(`/music/${encodeURIComponent(f)}/use`, { method: "POST" }),
  },
  usage: {
    outro: () => request("/usage/outro"),
    setOutro: (clipId, count) => request(`/usage/outro/${encodeURIComponent(clipId)}`, { method: "PUT", body: { count } }),
    incOutro: (clipId) => request(`/usage/outro/${encodeURIComponent(clipId)}/inc`, { method: "POST" }),
    sku: () => request("/usage/sku"),
    touchSku: (sku, lastUsed) => request(`/usage/sku/${encodeURIComponent(sku)}`, { method: "POST", body: { lastUsed } }),
  },
  telegram: {
    chats: () => request("/telegram/chats"),
    saveChat: (body) => request("/telegram/chats", { method: "POST", body }),
    updateChat: (id, body) => request(`/telegram/chats/${encodeURIComponent(id)}`, { method: "PUT", body }),
    removeChat: (id) => request(`/telegram/chats/${encodeURIComponent(id)}`, { method: "DELETE" }),
    sent: () => request("/telegram/sent"),
    markSent: (filename, at) => request("/telegram/sent", { method: "POST", body: { filename, at } }),
  },
  sampleScripts: crud("sample-scripts"),
  research: {
    channels: () => request("/research/channels"),
    saveChannel: (body) => request("/research/channels", { method: "POST", body }),
    videos: (channelId) => request("/research/videos", { query: { channelId } }),
    video: (id) => request(`/research/videos/${encodeURIComponent(id)}`),
    saveVideo: (body) => request("/research/videos", { method: "POST", body }),
    settings: () => request("/research/settings"),
    saveSettings: (body) => request("/research/settings", { method: "PUT", body }),
  },
  footageSkuCache: {
    snapshot: () => request("/footage-sku-cache"),
    get: (sku) => request(`/footage-sku-cache/${encodeURIComponent(sku)}`),
    upsert: (body) => request("/footage-sku-cache", { method: "POST", body }),
    setMeta: (key, value) => request(`/footage-sku-cache/meta/${encodeURIComponent(key)}`, { method: "PUT", body: { value } }),
  },

  // ---------- Extras ----------
  kv: {
    get: (scope, key) => request(`/kv/${encodeURIComponent(scope)}/${encodeURIComponent(key)}`),
    list: (scope) => request(`/kv/${encodeURIComponent(scope)}`),
    set: (scope, key, value) => request(`/kv/${encodeURIComponent(scope)}/${encodeURIComponent(key)}`, { method: "PUT", body: { value } }),
    remove: (scope, key) => request(`/kv/${encodeURIComponent(scope)}/${encodeURIComponent(key)}`, { method: "DELETE" }),
  },
  studioPresets: crud("studio-presets"),
  uploads: crud("uploads"),
  social: {
    posts: (q) => request("/social/posts", { query: q }),
    post: (id) => request(`/social/posts/${encodeURIComponent(id)}`),
    savePost: (body) => request("/social/posts", { method: "POST", body }),
    updatePost: (id, body) => request(`/social/posts/${encodeURIComponent(id)}`, { method: "PUT", body }),
    removePost: (id) => request(`/social/posts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    library: (kind) => request("/social/library", { query: { kind } }),
    saveLibrary: (body) => request("/social/library", { method: "POST", body }),
  },
  learn: {
    rules: () => request("/learn/rules"),
    saveRule: (key, value) => request(`/learn/rules/${encodeURIComponent(key)}`, { method: "PUT", body: { value } }),
    events: (q) => request("/learn/events", { query: q }),
    addEvent: (body) => request("/learn/events", { method: "POST", body }),
  },
  aiUsage: {
    list: (q) => request("/ai-usage", { query: q }),
    add: (body) => request("/ai-usage", { method: "POST", body }),
  },
  webMedia: {
    list: () => request("/web-media"),
    get: (id) => request(`/web-media/${encodeURIComponent(id)}`),
    upsert: (id, body) => request(`/web-media/${encodeURIComponent(id)}`, { method: "PUT", body }),
    remove: (id) => request(`/web-media/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  contentStories: {
    list: (topic) => request("/content-stories", { query: { topic } }),
    upsert: (id, body) => request(`/content-stories/${encodeURIComponent(id)}`, { method: "PUT", body }),
    remove: (id) => request(`/content-stories/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  craftOverrides: {
    steps: () => request("/craft-overrides/steps"),
    setStep: (clipId, craftStep) => request(`/craft-overrides/steps/${encodeURIComponent(clipId)}`, { method: "PUT", body: { craftStep } }),
    removeStep: (clipId) => request(`/craft-overrides/steps/${encodeURIComponent(clipId)}`, { method: "DELETE" }),
    folders: () => request("/craft-overrides/folders"),
    setFolder: (key, value) => request(`/craft-overrides/folders/${encodeURIComponent(key)}`, { method: "PUT", body: { value } }),
    removeFolder: (key) => request(`/craft-overrides/folders/${encodeURIComponent(key)}`, { method: "DELETE" }),
    empty: () => request("/craft-overrides/empty"),
    setEmpty: (key, folders) => request(`/craft-overrides/empty/${encodeURIComponent(key)}`, { method: "PUT", body: { folders } }),
  },

  // ---------- AI (proxy sang AI service) ----------
  ai: {
    request: (path, opts = {}) => request(`/ai/${path.replace(/^\//, "")}`, opts),
    get: (path, query) => request(`/ai/${path.replace(/^\//, "")}`, { query }),
    post: (path, body) => request(`/ai/${path.replace(/^\//, "")}`, { method: "POST", body }),
    put: (path, body) => request(`/ai/${path.replace(/^\//, "")}`, { method: "PUT", body }),
    delete: (path) => request(`/ai/${path.replace(/^\//, "")}`, { method: "DELETE" }),
  },
};

export default beApi;
