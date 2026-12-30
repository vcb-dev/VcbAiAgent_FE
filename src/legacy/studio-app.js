// Studio controller: bootstrap, wire panes to the store, top-bar tabs, deep links (?job=&part=&shot=&lib=&insp=).
import { api } from "./api-client.js";
import { actions, currentShot, emit, resetStore, store, subscribe } from "./editor-store.js";
import { initExportMenu, renderExportMenu } from "./export-menu.js";
import { esc } from "./format-helpers.js";
import { refreshRailBadges } from "./shell.js";
import { initInspector, renderInspector } from "./inspector-panel.js";
import { initLibrary, renderLibrary } from "./library-panel.js";
import { initPlayer, renderPlayer } from "./player-controls.js";
import { markTimelineActive, renderTimeline } from "./timeline-view.js";

const $ = (id) => document.getElementById(id);

let outros = [];

function confirmCancelBuild() {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;animation:fadeIn .15s";
    back.innerHTML = `<div role="dialog" aria-modal="true" style="background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:22px 24px;width:400px;box-shadow:0 20px 60px rgba(0,0,0,.4)">
      <h3 style="margin:0 0 6px;font-size:16px;color:var(--ink)">Huỷ phiên dựng?</h3>
      <p class="small muted" style="margin:0 0 18px;line-height:1.5">Timeline hiện tại sẽ xoá hoàn toàn. Bạn có thể chọn template/kịch bản khác rồi dựng lại từ đầu.</p>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn" data-no>Tiếp tục dựng</button>
        <button type="button" class="btn danger" data-yes style="background:#e55;color:#fff;border-color:#e55">Huỷ dựng</button>
      </div>
    </div>`;
    document.body.append(back);
    const close = (v) => { back.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") close(false); else if (e.key === "Enter") close(true); };
    back.querySelector("[data-yes]").addEventListener("click", () => close(true));
    back.querySelector("[data-no]").addEventListener("click", () => close(false));
    back.addEventListener("click", (e) => { if (e.target === back) close(false); });
    document.addEventListener("keydown", onKey);
    setTimeout(() => back.querySelector("[data-yes]").focus(), 0);
  });
}

function renderTopbar(s) {
  if (s.job) {
    const sample = (s.boot.samples || []).find((x) => x.script === s.job.script);
    $("project-title").textContent = s.job.content?.title || sample?.title || "Kịch bản tự nhập";
    const r = s.job.render;
    $("q-chip").classList.remove("hidden");
    $("q-chip").textContent = r.status === "rendering" ? "Đang dựng" : r.quality === "preview" ? "Nháp 360p" : "HD";
    $("review-link").classList.toggle("hidden", r.status !== "done");
    $("review-link").href = `#/review/${encodeURIComponent(s.job.id)}`;
  }
  $("undo-btn").disabled = !s.job?.history?.length || !!s.busy;
  const part = s.job?.parts.find((p) => p.part_id === s.sel.part);
  $("tl-split").disabled = !s.job || !!s.busy || (part?.shots.length || 0) >= 8;
  $("tl-delete").disabled = !s.job || !!s.busy;          // last shot of a part: the next suggested clip takes its place
  const voicing = !!s.job?.voice_pending && s.job?.render?.status !== "rendering";
  const voiceErr = s.job?.render?.status === "error" && !s.job?.voice_pending;
  const chip = $("busy-chip");
  chip.classList.toggle("hidden", !s.busy && s.job?.render.status !== "rendering" && !voicing && !voiceErr);
  chip.classList.toggle("error", voiceErr);
  const label = s.busy ? `${s.busy}…` : voicing ? "Đang lồng tiếng…" : voiceErr ? `Lỗi lồng tiếng: ${(s.job.render.error || "").slice(0, 80)}` : "Đang dựng lại video…";
  chip.innerHTML = s.cancellable
    ? `<span>${esc(label)}</span><button type="button" id="cancel-build" class="mini-x" title="Huỷ dựng" aria-label="Huỷ dựng">✕ Huỷ</button>`
    : esc(label);
  const cx = $("cancel-build");
  if (cx) cx.addEventListener("click", async () => { if (await confirmCancelBuild()) actions.cancelBuild(); });
  // Khoá thao tác panel trái + timeline khi đang dựng (trừ nút Huỷ dựng).
  document.getElementById("tab-studio")?.classList.toggle("busy-lock", !!s.busy);
  const sel = $("outro-select");
  const off = s.job?.settings?.outro === false || (s.job && s.job.lang && s.job.lang !== "vi");
  const cur = off ? "" : s.job?.outro?.clip_id || "";
  const emptyLabel = !s.job ? "—" : off ? "Không outro" : (outros.length ? "Chọn outro HuyK" : "Chưa có clip outro");
  const opts = [["", emptyLabel], ...outros.map((o) => [o.clip_id, o.label])];
  if (s.job?.outro && !outros.some((o) => o.clip_id === s.job.outro.clip_id)) opts.push([s.job.outro.clip_id, s.job.outro.label]);
  const html = opts.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("");
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
  sel.disabled = !s.job || !!s.busy;
}

async function applyDeepLink() {
  const q = new URLSearchParams(location.search);
  if (q.get("lib")) store.libTab = q.get("lib");
  if (q.get("insp")) store.inspTab = q.get("insp");
  if (q.get("part")) store.sel = { part: q.get("part"), shot: Number(q.get("shot") || 0) };
  if (q.get("zoom")) store.zoom = Number(q.get("zoom"));
  if (q.get("job")) await actions.load(q.get("job"));
}

let started = false;
let studioAc = null;
let startedRoot = null;

export function stopStudio() {
  studioAc?.abort();
  studioAc = null;
  started = false;
  startedRoot = null;
  outros = [];
  resetStore();
}

const EMPTY_BOOT = {
  library: [], products: [], templates: [], samples: [], clip_count: 0, music: [],
  emotions: [], settings_defaults: {}, claude_available: false, eleven_available: false, omni: { ready: false },
};

function applyBoot(b) {
  if (!b || typeof b !== "object") return;
  const lib = store.boot?.library || [];
  const music = Array.isArray(b.music) && b.music.length ? b.music : (store.boot?.music || []);
  store.boot = { ...EMPTY_BOOT, ...store.boot, ...b, library: lib, music };
  const sel = $("product-select");
  if (sel && (store.boot.products || []).length) {
    const cur = sel.value;
    sel.innerHTML = `<option value="">— Không gắn sản phẩm —</option>${store.boot.products.map((p) =>
      `<option value="${esc(p.sku)}">${esc(p.sku)} · ${esc((p.name || "").replace(/-/g, " "))} (${p.clips || 0} clip)</option>`).join("")}`;
    if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
  }
  const tpl = $("template-select");
  if (tpl && (store.boot.templates || []).length && tpl.options.length < 3) {
    const cur = tpl.value;
    tpl.innerHTML = `<option value="">— Chọn template —</option>${store.boot.templates.map((t) =>
      `<option value="${esc(t.id)}">${esc(t.label)}</option>`).join("")}`;
    if (cur && [...tpl.options].some((o) => o.value === cur)) tpl.value = cur;
  }
  emit();
}

// Studio được giữ sẵn khi sang mục khác: quay lại thì nạp lại danh sách template (vừa thêm / sửa / xoá ở mục Template).
async function refreshTemplates() {
  const sig = studioAc?.signal;
  const list = (await api.templates())?.templates;
  if (!sig || sig.aborted || !Array.isArray(list) || !list.length) return;
  const sel = $("template-select");
  const cur = sel?.value || "";
  const seqOf = (rows) => JSON.stringify((rows || []).find((t) => t.id === cur) || null);
  const before = seqOf(store.boot?.templates);
  store.boot = { ...store.boot, templates: list };
  if (!sel) return;
  sel.innerHTML = `<option value="">— Chọn template —</option>${list.map((t) =>
    `<option value="${esc(t.id)}">${esc(t.label)}</option>`).join("")}`;
  sel.value = list.some((t) => t.id === cur) ? cur : "";
  if (cur && seqOf(list) !== before) sel.dispatchEvent(new Event("change"));   // template đang chọn vừa bị sửa / xoá
}

export async function startStudio() {
  const root = document.getElementById("tab-studio");
  if (!root) return;
  if (started && startedRoot === root) {
    refreshTemplates().catch(() => {});
    return;
  }
  stopStudio();
  started = true;
  startedRoot = root;
  studioAc = new AbortController();
  const sig = studioAc.signal;
  store.boot = { ...EMPTY_BOOT };
  initLibrary(sig);
  initInspector();
  initPlayer(sig);
  initExportMenu(sig);
  // phone: the editing panes stack under the player; one switch shows either the build steps or the selected scene
  const setPane = (k) => {
    document.body.dataset.mpane = k;
    document.querySelectorAll("[data-mpane]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mpane === k)));
  };
  setPane("lib");
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mpane]");
    if (b) setPane(b.dataset.mpane);
    else if (e.target.closest("#timeline .tl-block[data-shot], #timeline .tl-block[data-cue]") && matchMedia("(max-width: 700px)").matches) setPane("insp");
  }, { signal: sig });
  refreshRailBadges();
  api.outros().then((r) => {
    if (sig.aborted) return;
    const items = r.items || [];
    const huyk = items.filter((o) => o.kind === "huyk");
    outros = huyk.length ? huyk : items;
    emit();
    const job = store.job;
    if (job?.lang === "vi" && job.settings?.outro !== false && !job.outro?.clip_id && outros[0]?.clip_id) {
      actions.outro(outros[0].clip_id);
    }
  }).catch(() => {});
  $("outro-select").addEventListener("change", (e) => actions.outro(e.target.value));
  $("undo-btn").addEventListener("click", () => actions.undo());
  $("tl-split").addEventListener("click", () => { const sh = currentShot(); if (sh) actions.split(sh.part_id, sh.index); });
  $("tl-delete").addEventListener("click", () => { const sh = currentShot(); if (sh) actions.deleteShot(sh.part_id, sh.index); });
  $("tl-zoom").addEventListener("input", (e) => { store.zoom = Number(e.target.value); emit(); });
  subscribe((s, kind) => {
    if (sig.aborted || !document.getElementById("tab-studio")) return;
    try {
      if (kind === "seek") {
        renderPlayer(s);
        markTimelineActive(s);
        renderInspector(s);
        return;
      }
      renderTopbar(s); renderLibrary(s); renderInspector(s);
      if ($("timeline").querySelector(".trimming")) window.addEventListener("pointerup", () => setTimeout(emit), { once: true });   // đang kéo dở: vẽ lại sau khi thả
      else renderTimeline($("timeline"), s);
      renderPlayer(s); renderExportMenu(s);
      // Timeline rerender tạo lại playhead ở 0 — giữ cursor ở shot đang chọn
      // thay vì nhảy về đầu khi switch tab inspector hoặc bất kỳ re-render nào.
      markTimelineActive(s);
    } catch (err) {
      console.error(err);
      const overlay = $("render-overlay");
      if (overlay) {
        overlay.classList.remove("hidden");
        overlay.innerHTML = `<div class="ov-err">Không hiện được video: ${esc(err.message || err)}</div>`;
      }
    }
  });
  emit();
  // AI vừa khởi động lại / đang deploy: lần đầu có thể hỏng — hỏi lại vài lần thay vì để Studio thiếu template, giọng.
  const boot = (n) => api.bootstrap(true).then((b) => { if (!sig.aborted) applyBoot(b); })
    .catch(() => { if (n > 0 && !sig.aborted) setTimeout(() => boot(n - 1), 5000); });
  boot(6);
  api.music().then((r) => {
    if (!sig.aborted && Array.isArray(r?.tracks) && r.tracks.length) applyBoot({ music: r.tracks });
  }).catch(() => {});
  api.librarySkus().then((snap) => {
    if (sig.aborted || !snap?.rows?.length) return;
    applyBoot({ products: snap.rows.map((r) => ({
      sku: r.sku, name: r.name || r.sku, clips: r.clips || 0, ready: true,
      steps: r.steps || [], step_labels: r.step_labels || [], step_detail: r.step_detail || [],
      origin_detail: r.origin_detail || {},
      has_final: !!r.has_final, final_clips: r.final_clips || 0, hero_clips: r.hero_clips || 0,
    })) });
  }).catch(() => {});
  await applyDeepLink();
  if (sig.aborted) return;
  window.addEventListener("resize", () => emit(), { signal: sig });
  document.addEventListener("keydown", (e) => {                 // CapCut shortcuts: Ctrl+B split, Delete removes shot, Ctrl+Z undo
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || store.busy || !store.job) return;
    const shot = currentShot();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && shot) { e.preventDefault(); actions.split(shot.part_id, shot.index); }
    else if (e.key === "Delete" && shot) { e.preventDefault(); actions.deleteShot(shot.part_id, shot.index); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && store.job.history?.length) { e.preventDefault(); actions.undo(); }
  }, { signal: sig });
}

