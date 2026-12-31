// Kho content: kịch bản (A1–A5 × chủ đề, AI viết hàng loạt, voice), chất liệu thật cho AI kể, chủ đề.
// Layout: list on the left, the selected script's detail on the right (no drawers).
import { api, appUrl, esc, media, toast, topicName, topicsForFamily } from "./admin-api.js";
import * as kho from "./content-kho.js";
import { openClaudeKeys } from "./claude-keys.js";
import * as DR from "./date-range.js";
import { t } from "../i18n.js";
import { combo } from "../combo.js";
import { pollWait } from "../poll-wait.js";

const PAGE = 40;
const f = { family: "", lang: "", topic: "", q: "", source: "", pending: false, dr: DR.load("content", "all") };
let pageSkip = 0;
let qTimer = 0;
let topicHist = {};
const COUNTRY_FALLBACK = { vi: "Việt Nam", en: "Anh · Mỹ", ja: "Nhật Bản", th: "Thái Lan", id: "Indonesia", zh: "Đài Loan", es: "Tây Ban Nha", ms: "Malaysia" };
const countriesOf = () => data?.countries || COUNTRY_FALLBACK;
const itemLang = (c) => (c?.language && countriesOf()[c.language] ? c.language : "vi");
const ROLE = { HOOK: "HOOK", HUYK: "HUYK", NOI_DUNG: "NỘI DUNG", CHE_TAC: "KỂ", MONTAGE: "MONTAGE", HOAN_THIEN: "HOÀN THIỆN", CHIA_DOI: "CHIA ĐÔI", OUTRO: "OUTRO" };
const SRC = { ai: "AI viết", manual: "Viết tay", sample: "Mẫu" };
// const AUTO_MATERIAL = "__auto_material__";   // "Tự chọn chất liệu": AI picks real material, never a content win
const PHAN = { hook: "HOOK · HUYK", cam_xuc: "CẢM XÚC · HUYK", gia: "GIÁ", nguyen_nhan: "VÌ SAO", vi_du: "VÍ DỤ", dich_vu: "DỊCH VỤ · HUYK", chot: "CHỐT · HUYK" };   // A1 bản tin parts
let data = null;
let tab = "scripts";
let contentOnly = false;
let openId = null;
let editing = false;            // true = editor in the side panel (new when openId is null)
let contentSaving = false;      // đang POST/PUT kịch bản — chặn bấm Thêm vào kho / Lưu nhiều lần
let contentDeleting = null;     // id đang DELETE — chặn bấm Bỏ / Xoá nhiều lần
let storyEdit = null;           // story id, "new" or null
let stFilter = "";              // Content win tab: filter by type
let voicePick = "";
const voicePicks = {};             // language -> chosen HuyK voice id (Cartesia / MiniMax)
let genCount = 5;
const gsel = { lang: "vi", fam: "A4", topic: "", main: "", sku: "", brief: "" };   // ô AI viết: giữ khi vẽ lại
let reviewQueue = [];              // ids from the last "Viết n bài"
let reviewOpen = false;            // reading modal so new drafts are reviewed before hunting the grid
let btOpen = false;                // A1 · Bản tin bar shown
let btInfo = null;                 // GET /api/a1-ban-tin (recent news, models, seconds)
const videoCache = {};             // content id -> { at, list, error }: GET /api/content/{id}/videos
const videoLoading = new Set();
const voicePreview = {};           // content id -> { audio, duration, lang } — nghe thử, không lưu bài
let btRun = null;                  // the run being followed
let btTimer = null;
let plan = null;                   // tab Chủ đề: GET /api/content/plan (chủ đề kèm định hướng, main topic, số bài theo tuyến)
let planError = "";
let tpSel = null;                  // id chủ đề đang mở
let tpFilter = "live";             // live | unclassified | A1…A5 | archived
let mtEdit = null;                 // id main topic đang sửa, "new" hoặc null
let teamInfo = null;
let officialSrc = null;            // nguồn chính thống AI ưu tiên khi tìm web (GET /api/content/official-sources)
let officialDraft = null;          // bản đang sửa trên màn (giữ khi vẽ lại)
let officialOpen = false;               // GET /api/content/teams: { teams, own, admin, team }
const GEN_TEAM_KEY = "vcb-content-gen-team";   // admin: team đang viết đã chọn lần trước
// const OWN_REF = "own:";                        // giá trị ô Tham khảo cho bài của chính mình trong Kho sưu tầm
let tpDraft = null;                // { id, name, fam, audience, … } đang gõ dở: giữ khi vẽ lại (thao tác main topic)
const GEN_TASK_KEY = "vcb-content-generation-task";
const PROGRESS_LABEL = { waiting: "chờ", writing: "đang viết", done: "xong", error: "lỗi", interrupted: "bị ngắt" };
let generationTask = (() => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(GEN_TASK_KEY) || "null");
    return saved?.id ? saved : null;
  } catch { return null; }
})();
const genLabel = (task) => (task.stage && task.stage !== "Viết kịch bản" && !task.completed
  ? `Đang nghiên cứu: ${task.stage.toLowerCase()}…`
  : `Đang viết ${task.completed || 0}/${task.count} bài…${task.failed ? ` · ${task.failed} lỗi` : ""}`);
const FACT_STATE = { supported: ["ok", "có nguồn"], conflicting: ["bad", "nguồn mâu thuẫn"], needs_confirm: ["warn", "cần xác nhận"] };
const rulesWarn = (fam) => {
  const miss = data?.rules_missing?.[fam] || [];
  return miss.length ? `Tuyến ${fam} đang thiếu tài liệu: ${miss.join(", ")}. AI vẫn viết được nhưng thiếu quy tắc riêng của tuyến này.` : "";
};
function setGenerationTask(task) {
  generationTask = task;
  try {
    if (task) sessionStorage.setItem(GEN_TASK_KEY, JSON.stringify(task));
    else sessionStorage.removeItem(GEN_TASK_KEY);
  } catch { /* storage unavailable */ }
}

const IC = {
  mic: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/></svg>',
  film: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/></svg>',
  pen: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z"/></svg>',
  trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  play: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4-2.5z"/></svg>',
};
/** Quyền trên một bài: server gửi c.can {edit, approve} theo người đang xem (content_access.py). */
const can = (c, k) => (c?.can ? !!c.can[k] : !contentOnly);
/** Sửa được thứ dùng chung (định hướng chủ đề, main topic, nguồn chính thống, loại chuyện): admin / manager. */
const manage = () => (typeof data?.manage === "boolean" ? data.manage : !contentOnly);
const ownerTag = (c) => (c?.owner ? `<span class="muted small" title="Người viết${c.owner_team ? ` · team ${esc(c.owner_team)}` : ""}">${esc(c.owner)}</span>` : "");
const WAIT_TIP = "Bài nháp chờ leader của team hoặc admin duyệt. Duyệt xong mới tạo voice và video.";
const famTag = (fam) => fam ? `<span class="fam ${esc(fam)}">${esc(fam)}</span>` : `<span class="chip muted small">Mọi tuyến</span>`;

function topicSelectHtml(fam, selected) {
  const opts = topicsForFamily(data.topics, fam);
  if (!opts.length) return '<option value="">— Chưa có chủ đề cho tuyến này —</option>';
  return opts.map((t) => {
    const n = topicName(t);
    return `<option ${n === selected ? "selected" : ""}>${esc(n)}</option>`;
  }).join("");
}

/** Main topic đang dùng của chủ đề (GET /api/content trả kèm từng chủ đề). */
function mainsFor(fam, topic) {
  const list = (data?.topics || []).filter((x) => typeof x === "object" && x.name === topic);
  const hit = list.find((x) => x.family === fam) || list.find((x) => !x.family);
  return hit?.main_topics || [];
}

function mainSelectHtml(fam, topic, selected) {
  const mains = mainsFor(fam, topic);
  return `<option value="" title="${mains.length ? "AI chọn main topic phù hợp, có thể mở hướng mới" : "Chủ đề chưa có main topic: AI tự đề xuất hướng mới"}">${mains.length ? "AI tự chọn" : "Chưa có · AI tự đề xuất"}</option>`
    + mains.map((m) => `<option value="${esc(m.id)}" ${m.id === selected ? "selected" : ""} title="${esc(m.central_question || "")}">${esc(m.name)}</option>`).join("");
}

/** Tên main topic của bài (bài AI viết lưu tên; bài khác tra theo id). */
function mainLabel(c) {
  if (c?.main_topic) return c.main_topic;
  if (c?.idea && typeof c.idea === "object" && c.idea.main_topic) return c.idea.main_topic;
  if (!c?.main_topic_id) return "";
  for (const x of data?.topics || []) {
    const m = (x.main_topics || []).find((y) => y.id === c.main_topic_id);
    if (m) return m.name;
  }
  return "";
}
const topicPath = (c) => `${esc(c.topic)}${mainLabel(c) ? ` › ${esc(mainLabel(c))}` : ""}`;

function defaultTopicForFam(fam) {
  const opts = topicsForFamily(data.topics, fam);
  return opts[0] ? topicName(opts[0]) : "";
}

function refillTopicSelect(sel, fam, current) {
  sel.innerHTML = topicSelectHtml(fam, current);
  const names = topicsForFamily(data.topics, fam).map(topicName);
  if (current && !names.includes(current) && names[0]) sel.value = names[0];
}

// Spots the writer marked [CẦN XÁC NHẬN: …] / [POV CHỜ DUYỆT: …]. The server finds them (vo_guard) and refuses to
// voice or build the script until they are verified and rewritten; this screen shows them first.
const pend = (c) => c?.pending || [];
const PEND_TIP = "Còn chỗ chưa xác minh — sửa lời trước khi tạo giọng hoặc dựng video";

function hl(text, c) {
  const tags = [...new Set(pend(c).map((p) => p.tag))];
  let segs = [{ s: text || "", tag: false }];
  tags.forEach((t) => {
    segs = segs.flatMap((seg) => (seg.tag ? [seg]
      : seg.s.split(t).flatMap((part, i) => (i ? [{ s: t, tag: true }, { s: part, tag: false }] : [{ s: part, tag: false }]))));
  });
  return segs.map((seg) => (seg.tag ? `<mark class="vtag">${esc(seg.s)}</mark>` : esc(seg.s))).join("");
}

function pendBox(c) {
  const p = pend(c);
  if (!p.length) return "";
  return `<div class="warnbox small vwarn"><b>Còn ${p.length} chỗ chưa xác minh.</b> Hệ thống không tạo giọng và không dựng video cho bài này cho tới khi xác minh và sửa lời (bấm Sửa).
    <ul>${p.map((x) => `<li><span class="mono">Dòng ${x.line}</span> · ${esc(x.tag)}</li>`).join("")}</ul></div>`;
}

/** Nguồn nội bộ AI đã được đưa khi viết bài này (Kho team đúng team, bài của chính người viết). */
/** Bài dựa vào đâu: góc viết, câu hỏi trung tâm, dữ kiện có nguồn (URL, trạng thái), video đối thủ đã học cơ chế. */
function ideaBox(c) {
  const idea = c.idea && typeof c.idea === "object" ? c.idea : null;   // bài viết từ "AI viết" cũ lưu idea là chuỗi
  const ev = Array.isArray(c.evidence) ? c.evidence : [];
  const vids = Array.isArray(c.inspired_by) ? c.inspired_by : [];
  if (!idea && !ev.length && !vids.length) return "";
  const host = (x) => x.domain || (() => { try { return new URL(x.url).hostname; } catch { return ""; } })();
  return `<details class="ct-idea" ${c.status === "draft" ? "open" : ""}><summary class="small"><b>Góc viết và căn cứ</b>${ev.length ? ` <span class="muted">· ${ev.length} dữ kiện</span>` : ""}</summary>
    ${idea ? `<div class="small" style="display:flex;flex-direction:column;gap:4px;margin-top:6px">
      <div><span class="muted">Câu hỏi trung tâm:</span> ${esc(idea.central_question)}</div>
      <div><span class="muted">Góc:</span> ${esc(idea.angle)}</div>
      ${idea.thesis ? `<div><span class="muted">Luận điểm:</span> ${esc(idea.thesis)}</div>` : ""}
      ${idea.main_topic ? `<div><span class="muted">Main topic:</span> ${esc(idea.main_topic)}${idea.new_main_topic ? ' <span class="chip ai">AI thêm mới</span>' : ""}</div>` : ""}
      ${idea.novelty ? `<div class="muted">Khác bài cũ: ${esc(idea.novelty)}</div>` : ""}</div>` : ""}
    ${ev.length ? `<ul class="ct-ev">${ev.map((x) => {
      const [cls, label] = FACT_STATE[x.state] || ["", x.state];
      return `<li><span class="chip ${cls}">${esc(label)}</span>${x.official ? '<span class="chip ok">chính thống</span>' : ""} ${esc(x.claim)}
        ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" class="small">${esc(host(x) || "nguồn")}</a>` : ""}
        ${x.captured_at ? `<span class="small muted">· lấy ${esc(String(x.captured_at).slice(0, 10))}</span>` : ""}</li>`;
    }).join("")}</ul>` : ""}
    ${idea?.needs_confirmation?.length ? `<div class="warnbox small" style="margin-top:6px">Cần xác nhận trước khi đăng: ${idea.needs_confirmation.map(esc).join("; ")}</div>` : ""}
    ${vids.length ? `<div class="small muted" style="margin-top:6px">Học cơ chế (không lấy câu chuyện) từ: ${vids.map((v) =>
      v.url ? `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc((v.hook || "video đối thủ").slice(0, 60))}</a>` : esc((v.hook || "").slice(0, 60))).join(" · ")}</div>` : ""}
  </details>`;
}

/** Biên tập PAAST × VCK của bài A2 (AI a2_review chấm sau khi viết): C1–C6 đạt / chưa đạt, 5 lăng kính, hook biên tập đề xuất.
 *  Khung của Traffic Team không có thang điểm, nên chỉ hiện đạt / chưa đạt kèm lý do. */
function paastBox(c) {
  const rv = c.gen_meta?.review;
  const res = rv && (rv.final || rv.first);
  const pa = Array.isArray(c.paast) ? c.paast.filter((p) => p && p.layer) : [];
  if (!res && !pa.length) return "";
  const crit = res?.tieu_chi || [];
  const miss = crit.filter((x) => !x.dat);
  const mach = res?.mach;
  const head = res ? (miss.length ? `<span class="chip warn">còn ${miss.length}/6 chưa đạt</span>` : '<span class="chip ok">đạt C1–C6</span>')
    : '<span class="chip">bài tự chấm</span>';
  const fixed = (rv?.fixed || []).length
    ? `<div class="small muted" style="margin-top:6px">Bản đầu chưa đạt ${rv.fixed.map(esc).join(", ")}, đã sửa một lượt theo biên tập${rv.final ? " rồi chấm lại" : ""}.</div>` : "";
  const hooks = (res?.hook_moi || []).filter((h) => h.cau);
  return `<details class="ct-idea" ${miss.length || mach?.ok === false ? "open" : ""}><summary class="small"><b>Biên tập PAAST × VCK</b> ${head}${res?.hook_dat ? ` <span class="small muted">· hook ${esc(res.hook_dat)}</span>` : ""}</summary>
    ${fixed}
    ${mach ? `<div class="small" style="margin-top:8px"><b>Mạch câu hỏi → câu trả lời</b> <span class="chip ${mach.ok ? "ok" : "warn"}">${mach.ok ? "Đạt" : "Cần sửa"}</span>
      <ul class="ct-ev"><li><b>Người xem hỏi:</b> ${esc(mach.cau_hoi || "Hook chưa gợi được câu hỏi rõ.")}</li>
        <li><b>Hook:</b> ${mach.hook_ro ? "Rõ" : "Chưa rõ"}${mach.cho_kho_hieu ? ` — ${esc(mach.cho_kho_hieu)}` : ""}</li>
        <li><b>Lời giải${mach.dong_tra_loi ? ` · dòng ${esc(mach.dong_tra_loi)}` : ""}:</b> ${esc(mach.tra_loi || "Chưa có")}${!mach.tra_du ? ' <span class="chip warn">Chưa trả lời đủ</span>' : ""}</li>
        ${(res.sai || []).length ? `<li><b>Cần kiểm lại sự thật:</b> ${res.sai.map((x) => `dòng ${esc(x.dong)} “${esc(x.trich)}” (${esc(x.vi_sao)})`).join("; ")}</li>` : ""}
        ${mach.dong_lac?.length ? `<li><b>Dòng lạc đề:</b> ${mach.dong_lac.map(esc).join(", ")}</li>` : ""}
      </ul></div>` : ""}
    ${crit.length ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">${crit.map((x) => `<span class="chip ${x.dat ? "ok" : "warn"}" title="${esc(x.van_de || "Đạt")}">${esc(x.ma)} ${esc(x.ten || "")}</span>`).join("")}</div>` : ""}
    ${miss.length ? `<ul class="ct-ev">${miss.map((x) => `<li><b>${esc(x.ma)}</b> ${esc(x.van_de || "chưa đạt")}</li>`).join("")}</ul>` : ""}
    ${res?.tom_tat ? `<div class="small" style="margin-top:6px">${esc(res.tom_tat)}</div>` : ""}
    ${pa.length ? `<ul class="ct-ev">${pa.map((p) => `<li><span class="chip ${p.ok ? "ok" : "warn"}">${esc(p.layer)}</span> <span class="small">${esc(p.note || "")}</span></li>`).join("")}</ul>` : ""}
    ${hooks.length ? `<details style="margin-top:6px"><summary class="small muted">Hook biên tập đề xuất (${hooks.length})</summary><ol class="small" style="margin:6px 0 0;padding-left:18px">${hooks.map((h) => `<li>${esc(h.cau)}${h.va_cham ? `<div class="muted">${esc(h.kieu ? `${h.kieu} · ` : "")}${esc(h.va_cham)}</div>` : ""}${h.cau_hoi ? `<div><b>Câu hỏi:</b> ${esc(h.cau_hoi)}</div>` : ""}${h.tra_loi ? `<div><b>Lời giải có nguồn:</b> ${esc(h.tra_loi)}${h.du_kien ? ` (${esc(h.du_kien)})` : ""}</div>` : ""}</li>`).join("")}</ol></details>` : ""}
    ${res?.model ? `<div class="small muted" style="margin-top:6px">Biên tập: ${esc(res.model)}</div>` : ""}
  </details>`;
}

const DUP_VERDICT = { ok: ["ok", "Không trùng"], rewritten: ["ok", "Đã viết lại"], warn: ["warn", "Còn gần bài cũ"] };
const DUP_REASON = { copy: "chép lời", sequence: "trình tự giống", content: "nhiều cụm trùng", title: "tiêu đề gần", thesis: "trùng luận điểm" };
/** Kết quả so trùng sau khi viết (dup_check) và bản viết nào đã tạo ra bài (model, prompt, quy tắc, nguyên tắc viết). */
function checkBox(c) {
  const d = c.dup_check && typeof c.dup_check === "object" ? c.dup_check : null;
  const m = c.gen_meta && typeof c.gen_meta === "object" ? c.gen_meta : null;
  if (!d && !m) return "";
  const [cls, label] = DUP_VERDICT[d?.verdict] || ["", ""];
  const name = (x) => (data.items.some((i) => i.id === x.ref) && x.ref !== c.id
    ? `<button type="button" class="linkbtn" data-open="${esc(x.ref)}">“${esc(x.title || x.ref)}”</button>` : `“${esc(x.title || x.ref)}”`);
  const matches = d?.matches || [];
  return `<details class="ct-idea" ${d?.verdict === "warn" ? "open" : ""}><summary class="small"><b>Kiểm tra trùng</b>${label ? ` <span class="chip ${cls}">${label}</span>` : ""}</summary>
    ${d?.rewrites ? `<div class="small muted" style="margin-top:6px">Bản đầu bị loại${d.switched ? ", đã đổi sang góc dự phòng" : ", đã viết lại một lần"}: ${(d.first || []).map(esc).join("; ")}</div>` : ""}
    ${d?.rewrite_error ? `<div class="warnbox small" style="margin-top:6px">Viết lại không được (${esc(d.rewrite_error)}), đang giữ bản đầu.</div>` : ""}
    ${matches.length ? `<ul class="ct-ev">${matches.map((x) => `<li>${(x.reasons || []).map((r) => `<span class="chip ${r === "title" ? "warn" : "bad"}">${esc(DUP_REASON[r] || r)}</span>`).join("")}
        ${esc(x.kind_label || x.kind)} ${name(x)}${x.excerpt ? `<div class="small muted">“${esc(x.excerpt)}”</div>` : ""}</li>`).join("")}</ul>`
      : d ? `<div class="small muted" style="margin-top:6px">Đã so với ${d.checked || 0} bài và nguồn: không có bài nào quá gần.</div>` : ""}
    ${m ? `<div class="small muted" style="margin-top:6px">${esc(m.model || "")} · prompt ${esc(m.prompt_version || "?")} · quy tắc #${esc(m.rules || "?")}${m.guide ? ` · nguyên tắc viết rút từ ${(m.guide_refs || []).length} bài` : ""}</div>` : ""}
  </details>`;
}

function sourcesBox(c) {
  const refs = (c.source_refs || []).filter((r) => r && r.id);
  // Viết lại từ một video hay trong Kho ảnh / video (AI video_remix): câu nào chiếu đúng đoạn video gốc khi dựng
  const rx = c.format === "remix" ? (c.remix || {}) : null;
  const head = rx ? `<div class="small" style="margin:6px 0">Viết lại từ video trong Kho${c.origin?.title ? `: <b>${esc(c.origin.title)}</b>` : ""}`
    + `${c.origin?.views ? ` · ${Number(c.origin.views).toLocaleString("vi-VN")} view` : ""}${rx.angle_name ? ` · ${esc(rx.angle_name)}` : ""}`
    + ` · ${rx.lines_matched || 0}/${rx.lines || 0} câu chiếu đúng đoạn video gốc khi dựng · <span class="muted">footage có BẢN QUYỀN của kênh gốc</span></div>` : "";
  if (!refs.length && !c.team_id) return head;
  const KIND = { team_item: "Kho team (đã duyệt)", kho_item: "Kho sưu tầm", own_item: "Bài tham khảo đã chọn", link: "Link trong Kho",
    video: "Video trong kho" };
  const name = (r) => ((r.type === "link" || r.type === "video") && /^https?:\/\//i.test(r.url || "")
    ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title || r.url)}</a>` : esc(r.title || r.id));
  return `${head}<details><summary class="small muted">Nguồn nội bộ AI đã dùng${refs.length ? ` (${refs.length})` : ""}${c.team_id ? ` · team ${esc(c.team_id)}` : ""}</summary>
    <ul class="small" style="margin:6px 0 0;padding-left:18px">${refs.map((r) => `<li>${esc(KIND[r.type] || r.type)} · ${name(r)} <span class="muted mono">${esc(r.id)}</span></li>`).join("")}</ul>
    <p class="small muted" style="margin:6px 0 0">Dữ kiện lấy từ bài viết tay và link trong Kho vẫn cần xác minh trước khi duyệt.</p></details>`;
}

// Bản sửa (Claude sửa bài qua MCP): bài đã duyệt được sửa thành nháp mới có revised_from; duyệt nháp đó thì bài cũ
// chuyển lưu trữ (server làm, khi người duyệt là leader team của bài cũ hoặc admin). Bài nháp sửa ngay trên bài: revisions.
function revisionBox(c) {
  const from = c?.revised_from && data.items.find((x) => x.id === c.revised_from);
  const log = c?.revisions || [];
  const why = c?.revision?.yeu_cau;
  const head = c?.revised_from ? `<div class="small"><b>Bản sửa</b> của bài ${from ? `<button type="button" class="linkbtn" data-open="${esc(from.id)}">“${esc(from.title)}”</button>` : `<span class="mono">${esc(c.revised_from)}</span>`}${why ? ` · yêu cầu: ${esc(why)}` : ""}
    ${c.status === "draft" ? `<br><span class="muted">Duyệt bản này thì bài cũ chuyển sang lưu trữ (khi bạn là leader team của bài cũ hoặc admin). Video đã dựng từ bài cũ giữ nguyên.</span>` : ""}</div>` : "";
  const next = c?.superseded_by && data.items.find((x) => x.id === c.superseded_by);
  const gone = c?.superseded_by ? `<div class="small"><b>Đã lưu trữ:</b> thay bằng bản sửa ${next ? `<button type="button" class="linkbtn" data-open="${esc(next.id)}">“${esc(next.title)}”</button>` : `<span class="mono">${esc(c.superseded_by)}</span>`}</div>` : "";
  const list = log.length ? `<details><summary class="small muted">Đã sửa ${log.length} lần</summary><ul class="small" style="margin:6px 0 0;padding-left:18px">${log.slice().reverse().map((r) =>
    `<li><span class="mono">${esc(dayTime(r.at))}</span>${r.by ? ` · ${esc(r.by)}` : ""} · ${esc(r.yeu_cau || "")}${r.truoc?.title ? `<br><span class="muted">Trước: “${esc(r.truoc.title)}”</span>` : ""}</li>`).join("")}</ul></details>` : "";
  return gone || head || list ? `<div style="display:flex;flex-direction:column;gap:6px">${gone}${head}${list}</div>` : "";
}
// Leader trả bài về kèm góp ý: bài hiện "Cần sửa"; người viết sửa tay, hoặc bảo Claude "sửa bài này theo góp ý"
// (Claude đọc góp ý qua MCP, sửa xong thì góp ý tự đóng). Duyệt bài cũng đóng góp ý.
function feedbackBox(c) {
  if (!c || c.status === "archived") return "";
  const g = c.gop_y?.note ? c.gop_y : null;
  const mayFb = can(c, "feedback");
  const band = g ? `<div class="a2-flags"><span class="small"><b>Leader trả về kèm góp ý</b>${g.by ? ` · ${esc(g.by)}` : ""}${g.at ? ` · <span class="mono">${esc(dayTime(g.at))}</span>` : ""}</span>
    <div class="small" style="white-space:pre-line;margin-top:4px">${esc(g.note)}</div>
    <div class="small muted" style="margin-top:4px">Sửa tay bằng nút Sửa, hoặc bảo Claude: “sửa bài này theo góp ý của leader”.${mayFb ? ` <button type="button" class="linkbtn" data-fb-clear="${esc(c.id)}">Rút góp ý</button>` : ""}</div></div>` : "";
  const form = mayFb ? `<details class="ct-fb"><summary class="small muted">${g ? "Sửa góp ý" : "Trả về kèm góp ý"}</summary>
    <textarea rows="3" maxlength="2000" style="width:100%;margin-top:6px" placeholder="Cần sửa gì: hook, dữ kiện, độ dài, giọng…">${esc(g?.note || "")}</textarea>
    <div style="display:flex;justify-content:flex-end;margin-top:6px"><button class="btn sm" type="button" data-fb-send="${esc(c.id)}">Gửi góp ý</button></div></details>` : "";
  return band || form ? `<div style="display:flex;flex-direction:column;gap:6px">${band}${form}</div>` : "";
}
function flagsBox(c) {
  const fl = c?.flags || [];
  if (!fl.length) return "";
  return `<div class="a2-flags"><span class="small"><b>Ngôn từ cần cảnh báo</b> · theo brand HuyK, cần có căn cứ đi kèm</span>
    <span>${fl.map((x) => `<span class="chip warn" title="${esc(x.label)} · dòng ${x.line + 1}">${esc(x.phrase)}</span>`).join(" ")}</span></div>`;
}

function contentQuery() {
  const [from, to] = DR.resolve(f.dr);
  return { skip: pageSkip, take: PAGE, lite: true, family: f.family, lang: f.lang, topic: f.topic, q: f.q.trim(),
    source: f.source, pending: f.pending ? 1 : "", date_from: from, date_to: to };
}

function filtered() {
  return data.items || [];
}

function header() {
  const t = (k, label) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${label}</button>`;
  const mine = `${t("collect", "Kho sưu tầm")}${t("team", "Kho team")}`;
  if (!data) {
    return `<header class="ph-bar"><h1>Kho content</h1><div class="seg" role="tablist" aria-label="Mục">${mine}</div><div class="sp"></div>
      <button class="btn" type="button" id="claude-keys" title="Tạo khoá để Claude (MCP) viết, sửa bài và dựng video thay bạn">Kết nối Claude</button></header>`;
  }
  const n = data.counts?.live ?? data.total ?? (data.items || []).filter((c) => c.status !== "archived").length;
  return `<header class="ph-bar"><h1>Kho content</h1>
    <div class="seg" role="tablist" aria-label="Mục">${t("scripts", `Kịch bản · ${n}`)}${t("stories", `Content win · ${data.stories.length}`)}${t("topics", `Chủ đề · ${data.topics.length}`)}${mine}</div>
    <div class="sp"></div>
    ${tab === "scripts" ? `<label class="search" style="width:260px">${IC.search}<span class="sr">Tìm kịch bản</span><input id="c-q" type="search" placeholder="Tìm kịch bản" value="${esc(f.q)}"></label>
      <button class="btn${btOpen ? " pri" : ""}" type="button" id="bt-toggle" aria-pressed="${btOpen}" title="Cào tin vàng, trang sức hôm nay rồi AI viết bản tin A1, máy kiểm và chấm PAAST">A1 · Bản tin</button>
      <button class="btn" type="button" id="new-manual">+ Thêm kịch bản</button>` : ""}
    ${tab === "stories" ? '<button class="btn" type="button" data-st-new>+ Thêm content win</button>' : ""}
    <button class="btn" type="button" id="claude-keys" title="Tạo khoá để Claude (MCP) viết, sửa bài và dựng video thay bạn">Kết nối Claude</button>
  </header>`;
}

// function ownRefsGroup() {
//   const { mine, others } = kho.refItems();              // Kho sưu tầm dùng chung: chọn được bài của bất kỳ ai
//   const opt = (c) => `<option value="${OWN_REF}${esc(c.id)}">${esc(c.title)}${c.owner && !mine.includes(c) ? ` · ${esc(c.owner)}` : ""}</option>`;
//   return (mine.length ? `<optgroup label="Bài của tôi · Kho sưu tầm" data-own-refs>${mine.map(opt).join("")}</optgroup>` : "")
//     + (others.length ? `<optgroup label="Bài người khác · Kho sưu tầm" data-own-refs>${others.map(opt).join("")}</optgroup>` : "");
// }

/** Team đang viết. Kho sưu tầm dùng chung: AI luôn dùng mọi link và bài viết tay đúng chủ đề (bài đã duyệt trước);
 *  team chỉ để ưu tiên bài của team đó và ghi team lên bài nháp. */
function teamField() {
  const ti = teamInfo;
  if (!ti) return "";
  if (ti.admin) {
    if (!ti.teams?.length) return '<span class="chip" title="AI vẫn dùng mọi link và bài viết tay trong Kho sưu tầm đúng chủ đề">Kho dùng chung</span>';
    let saved = "";
    try { saved = localStorage.getItem(GEN_TEAM_KEY) || ""; } catch { /* ignore */ }
    return `<label>Team đang viết<select id="g-team" style="min-width:150px" title="AI dùng mọi link và bài viết tay trong Kho đúng chủ đề; chọn team để ưu tiên bài của team đó">
      <option value="">Không ưu tiên team nào</option>${ti.teams.map((x) => `<option ${x === saved ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>`;
  }
  return ti.team
    ? `<span class="chip ok" title="AI dùng mọi link và bài viết tay trong Kho đúng chủ đề, ưu tiên bài đã duyệt và bài của team này">Kho dùng chung · ưu tiên ${esc(ti.team)}</span>`
    : '<span class="chip" title="AI dùng mọi link và bài viết tay trong Kho sưu tầm đúng chủ đề">Kho dùng chung</span>';
}

function genbar() {
  if (!data.families[gsel.fam]) gsel.fam = "A4";
  if (!topicsForFamily(data.topics, gsel.fam).some((x) => topicName(x) === gsel.topic)) gsel.topic = defaultTopicForFam(gsel.fam);
  if (!mainsFor(gsel.fam, gsel.topic).some((m) => m.id === gsel.main)) gsel.main = "";
  const fam = (k) => `<option value="${k}" ${k === gsel.fam ? "selected" : ""}>${k}</option>`;
  const countries = countriesOf();
  // const winType = data.storyWin || "content_win";
  // const wins = data.stories.filter((s) => s.type === winType);
  // const material = data.stories.filter((s) => s.type !== winType);
  // const group = (label, entries) => entries.length ? `<optgroup label="${esc(t(label))}">
  //   ${entries.map((s) => `<option value="${esc(s.id)}" ${s.id === gsel.story ? "selected" : ""}>${esc(s.title)}</option>`).join("")}</optgroup>` : "";
  return `<section class="box genbar" aria-label="AI viết hàng loạt">
    <label>Nước<select id="g-lang" style="min-width:120px">${Object.entries(countries).map(([k, v]) => `<option value="${esc(k)}" ${k === gsel.lang ? "selected" : ""}>${esc(k.toUpperCase())} · ${esc(v)}</option>`).join("")}</select></label>
    <label>Tuyến<select id="g-fam" style="min-width:76px">${Object.keys(data.families).map(fam).join("")}</select></label>
    <label>Chủ đề<select id="g-topic" style="min-width:200px">${topicSelectHtml(gsel.fam, gsel.topic)}</select></label>
    <!-- Main topic: chọn tay trên thanh viết. Trống = AI tự chọn / mở hướng mới. Tab Chủ đề vẫn quản lý main topic.
    <label>Main topic<select id="g-main" style="width:clamp(160px,14vw,200px)" title="Chọn một main topic: mọi bài trong lượt viết trong main topic đó, AI không mở hướng mới">${mainSelectHtml(gsel.fam, gsel.topic, gsel.main)}</select></label>
    -->
    <!-- Tham khảo (tuỳ chọn): Không dùng tham khảo / Tự chọn chất liệu / Content win / Chất liệu thật / bài Kho sưu tầm -->
    ${teamField()}
    <label>Sản phẩm<select id="g-sku" style="min-width:220px;max-width:280px"><option value="">Không gắn</option>${(data.products || []).map((p) => {
      const name = (p.name || "").trim();
      const label = name && name !== p.sku ? `${name} · ${p.sku}` : p.sku;
      return `<option value="${esc(p.sku)}" ${p.sku === gsel.sku ? "selected" : ""}>${esc(label)}</option>`;
    }).join("")}</select></label>
    <div><span class="f">Số bài</span><div class="stepper" role="group" aria-label="Số bài"><button type="button" data-cnt="-1" aria-label="Bớt">−</button><span id="g-count">${genCount}</span><button type="button" data-cnt="1" aria-label="Thêm">+</button></div></div>
    <label style="flex:1;min-width:140px">Ý tưởng thêm<input id="g-brief" type="text" placeholder="tuỳ chọn" value="${esc(gsel.brief)}"></label>
    ${data.ai_available ? "" : '<span class="chip bad">Chưa có khoá AI</span>'}
    <span id="g-rules" class="chip warn" ${rulesWarn(gsel.fam) ? "" : "hidden"} title="${esc(rulesWarn(gsel.fam))}">Thiếu quy tắc tuyến</span>
    <button id="g-run" class="btn pri lg" type="button" ${data.ai_available && !generationTask ? "" : "disabled"}>${generationTask ? genLabel(generationTask) : `${IC.pen}Viết ${genCount} bài`}</button>
  </section>`;
}

// ---------- A1 · Bản tin thị trường vàng ----------

const BT_LEVEL = { nghiem_trong: "Phải sửa", nen_sua: "Nên sửa", nho: "Nhỏ", can_xem: "Cần xem" };

function btStatusLine() {
  if (!btRun) return "";
  const log = (btRun.log || []).slice(-4).map((l) => `<div>${esc(l)}</div>`).join("");
  const head = btRun.status === "running" ? '<span class="chip warn">Đang chạy</span>'
    : btRun.status === "error" ? `<span class="chip bad">Lỗi</span> ${esc(btRun.error || "")}`
    : `<span class="chip ok">Xong</span> ${esc(btRun.title || "")} · ${btRun.approved ? "tự duyệt" : "nháp chờ duyệt"}`;
  return `<div>${head}</div><div class="mono" style="margin-top:4px">${log}</div>`;
}

// The morning schedule (AI a1_news_schedule, data/a1-news.json → lich): next time and how the last morning went
function btSchedule() {
  const s = btInfo?.schedule;
  if (!s) return "";
  if (!s.bat) return '<div class="small muted" style="flex-basis:100%">Tự viết mỗi sáng: đang tắt (data/a1-news.json → lich).</div>';
  const when = (t) => (t ? `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 16)}` : "");
  const names = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const days = (s.ngay || []).length < 7 ? ` (${(s.ngay || []).map((d) => names[d]).join(", ")})` : "";
  const l = s.lan_cuoi;
  const last = !l?.ngay ? "chưa chạy lần nào"
    : l.xong ? `lần gần nhất ${when(l.luc)}: ${esc(l.tieu_de || "xong")} · ${l.tu_duyet ? "tự duyệt" : "nháp chờ duyệt"}`
    : l.loi ? `lần gần nhất ${when(l.luc)} lỗi (lần thử ${l.lan || 1}): ${esc(l.loi)}`
    : `đang chạy hoặc chờ thử lại (từ ${when(l.luc)})`;
  const where = s.chay_o_day ? "" : " · chỉ server chính tự chạy, máy này thì không";
  return `<div class="small muted" style="flex-basis:100%">Tự viết mỗi sáng ${esc(s.gio)}${days} · lần tới ${when(s.lan_toi)} · ${last}${where}</div>`;
}

function btBar() {
  if (!btOpen && btRun?.status !== "running") return "";
  const busy = btRun?.status === "running";
  const news = btInfo?.news || [];
  return `<section class="box genbar" id="bt-bar" aria-label="A1 · Bản tin thị trường vàng">
    <label style="flex:1;min-width:220px">Chủ đề gợi ý<input id="bt-hint" type="text" maxlength="300" placeholder="tuỳ chọn · trống = AI chọn tin nóng nhất"></label>
    <label>Số giây<input id="bt-sec" type="number" min="20" max="120" value="${esc(String(btInfo?.seconds || 75))}" style="width:76px"></label>
    <label>Tin<select id="bt-crawl"><option value="1">Cào tin mới</option><option value="0">Dùng tin đã cào · ${news.length} bài</option></select></label>
    <button id="bt-run" class="btn pri lg" type="button" ${busy ? "disabled" : ""}>${IC.pen}${busy ? "Đang viết bản tin…" : "Viết bản tin"}</button>
    <div class="small muted" id="bt-status" style="flex-basis:100%">${btStatusLine() || `Viết: ${esc(btInfo?.writer_model || "…")} · chấm: ${esc(btInfo?.reviewer_model || "…")}. Mất 1–4 phút. Kịch bản đạt đủ điều kiện thì tự duyệt, không thì vào nháp chờ duyệt.`}</div>
    ${btSchedule()}
  </section>`;
}

function btBox(c) {
  const b = c?.ban_tin;
  if (!b) return "";
  const rv = b.review;
  const state = b.auto_approved ? '<span class="chip ok">Tự duyệt</span>' : b.passed ? '<span class="chip warn">Chờ leader duyệt</span>' : '<span class="chip bad">Chưa đạt</span>';
  const fail = (b.conditions || []).filter((x) => !x.dat);
  const finds = [...(rv?.phat_hien || b.machine?.phat_hien || [])].filter((p) => p.muc_do !== "nho").slice(0, 6);
  const src = (c.research?.sources || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.id ? `${s.id} · ` : "")}${esc(s.title || s.url)}</a>${s.date ? ` <span class="muted">${esc(s.date)}</span>` : ""}</li>`).join("");
  return `<details class="small" ${fail.length ? "open" : ""} style="margin:6px 0"><summary>Bản tin · PAAST ${rv ? `${rv.diem}/10` : "chưa chấm"} · ${(b.rounds || []).length} vòng ${state}</summary>
    ${fail.length ? `<div class="warnbox" style="margin-top:6px"><b>Chưa tự duyệt vì:</b><ul>${fail.map((x) => `<li>${esc(x.chi_tiet)}</li>`).join("")}</ul></div>` : ""}
    ${finds.length ? `<ul style="margin-top:6px">${finds.map((p) => `<li><b>${esc(BT_LEVEL[p.muc_do] || p.muc_do)}</b> · <span class="mono">${esc(p.vi_tri)}</span> · ${esc(p.van_de)}${p.de_xuat_sua ? ` <span class="muted">→ ${esc(p.de_xuat_sua)}</span>` : ""}</li>`).join("")}</ul>` : ""}
    ${src ? `<div class="muted" style="margin-top:6px">Nguồn</div><ul>${src}</ul>` : ""}
    ${(b.lich_su || []).length ? `<div class="muted" style="margin-top:6px">Đã sửa ${b.lich_su.length} lần · gần nhất ${esc(b.lich_su.at(-1).at || "")}: ${esc(String(b.lich_su.at(-1).diem_cu ?? "?"))} → ${esc(String(b.lich_su.at(-1).diem_moi ?? "?"))}/10</div>` : ""}
    ${can(c, "edit") ? `<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
      <textarea id="bt-note-${esc(c.id)}" class="in" rows="2" maxlength="1500" placeholder="Ghi chú cho AI (tuỳ chọn), vd: bỏ câu nhắc Reuters, nói rõ giá bạc lúc mấy giờ"></textarea>
      <button class="btn" type="button" data-bt-revise="${esc(c.id)}" ${btRun?.status === "running" ? "disabled" : ""} title="AI sửa theo các góp ý ở trên và ghi chú của bạn; chỉ giữ bản mới nếu tốt hơn">${IC.pen}AI sửa lại</button>
    </div>` : ""}
  </details>`;
}

function card(c) {
  const voices = Object.keys(c.voices || {});
  const v = c.voices?.[c.language || "vi"];
  const lang = itemLang(c);
  return `<button type="button" class="ct-card${openId === c.id ? " sel" : ""}" data-open="${esc(c.id)}">
    <span style="display:flex;align-items:center;gap:8px;width:100%">${famTag(c.family)}<span class="chip mono" title="${esc(countriesOf()[lang] || lang)}">${esc(lang.toUpperCase())}</span><span class="muted small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(c.topic)}${mainLabel(c) ? ` › ${esc(mainLabel(c))}` : ""}">${topicPath(c)}</span>
      <span style="flex:1"></span>${c.gop_y?.note ? `<span class="chip warn" title="${esc(c.gop_y.note)}">Cần sửa</span>` : ""}${pend(c).length ? `<span class="chip bad" title="${PEND_TIP}">Cần xác minh · ${pend(c).length}</span>` : ""}${c.dup_check?.verdict === "warn" ? '<span class="chip warn" title="Bài còn gần nội dung có sẵn: xem mục Kiểm tra trùng">gần bài cũ</span>' : ""}<span class="dot ${c.status === "draft" ? "warn" : "ok"}" title="${c.status === "draft" ? "Nháp" : "Đã duyệt"}"></span></span>
    <span class="ttl">${esc(c.title)}</span>
    <span class="ex">${esc(c.excerpt || c.script || "")}</span>
    <span class="ft"><span>${IC.mic}${v ? `${Math.round(v.duration || 0)}s` : voices.length ? voices.map((l) => l.toUpperCase()).join(" ") : "—"}</span>
      <span>${IC.film}${c.used_in_jobs || 0} video</span><span>${esc(SRC[c.source] || c.source)}</span></span>
  </button>`;
}

function filters() {
  const counts = data.counts || {};
  const by = counts.family || {};
  const byLang = counts.language || {};
  const total = counts.live ?? data.total ?? 0;
  const pill = (k, label, n) => `<button type="button" class="pill" data-fam="${k}" aria-pressed="${f.family === k}">${label}<span class="n">${n}</span></button>`;
  const nPend = counts.pending || 0;
  const pendPill = nPend || f.pending ? `<button type="button" class="pill" data-pend aria-pressed="${f.pending}" title="${PEND_TIP}">Cần xác minh<span class="n">${nPend}</span></button>` : "";
  const countries = countriesOf();
  return `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">${pill("", "Tất cả tuyến", total)}${Object.keys(data.families).map((k) => pill(k, k, by[k] || 0)).join("")}${pendPill}
    <div style="flex:1"></div>
    <select id="c-lang" class="in" style="width:auto;min-height:32px" aria-label="Lọc nước">
      <option value="">Tất cả nước · ${total}</option>
      ${Object.entries(countries).map(([k, v]) => `<option value="${esc(k)}" ${f.lang === k ? "selected" : ""}>${esc(k.toUpperCase())} · ${esc(v)} · ${byLang[k] || 0}</option>`).join("")}
    </select>
    <select id="c-topic" class="in" style="width:auto;min-height:32px" aria-label="Lọc chủ đề"><option value="">Mọi chủ đề</option>${topicsForFamily(data.topics, f.family).map((t) => {
      const n = topicName(t); return `<option ${f.topic === n ? "selected" : ""}>${esc(n)}</option>`;
    }).join("")}</select>
    <select id="c-src" class="in" style="width:auto;min-height:32px" aria-label="Lọc nguồn"><option value="">Mọi nguồn</option>${Object.entries(SRC).map(([k, v]) => `<option value="${k}" ${f.source === k ? "selected" : ""}>${v}</option>`).join("")}</select>${DR.html("content", f.dr)}</div>`;
}

function editor(c) {
  const isNew = !c;
  c = c || { title: "", family: "A4", topic: defaultTopicForFam("A4"), sku: "", script: "", caption: "", language: "vi" };
  const lang = itemLang(c);
  return `<div class="dt-head"><span class="eyebrow">${isNew ? "Kịch bản mới" : "Sửa kịch bản"}</span></div>
    <div class="dt-body">
      <div class="grid2"><div><label class="f" for="e-fam">Tuyến</label><select id="e-fam" class="in">${Object.entries(data.families).map(([k, v]) => `<option value="${k}" ${k === c.family ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
        <div><label class="f" for="e-topic">Chủ đề</label><select id="e-topic" class="in">${topicSelectHtml(c.family, c.topic)}</select></div></div>
      <div><label class="f" for="e-lang">Nước</label><select id="e-lang" class="in">${Object.entries(countriesOf()).map(([k, v]) => `<option value="${esc(k)}" ${k === lang ? "selected" : ""}>${esc(k.toUpperCase())} · ${esc(v)}</option>`).join("")}</select></div>
      <div><label class="f" for="e-title">Tiêu đề</label><input id="e-title" class="in" value="${esc(c.title)}"></div>
      <div><label class="f" for="e-sku">Sản phẩm</label><select id="e-sku" class="in"><option value="">Không gắn</option>${(data.products || []).map((p) => `<option value="${esc(p.sku)}" ${p.sku === c.sku ? "selected" : ""}>${esc(p.sku)} · ${esc(p.name)}</option>`).join("")}</select></div>
      <div><label class="f" for="e-script">Lời HuyK · mỗi dòng một nhịp</label><textarea id="e-script" class="in" rows="12">${esc(c.script)}</textarea></div>
      <div><label class="f" for="e-cap">Caption</label><textarea id="e-cap" class="in" rows="3">${esc(c.caption || "")}</textarea></div>
    </div>
    <div class="dt-foot"><div style="display:flex;gap:8px"><button class="btn" type="button" data-cancel style="flex:1" ${contentSaving ? "disabled" : ""}>Huỷ</button>
      <button class="btn pri" type="button" data-save="${isNew ? "" : esc(c.id)}" style="flex:2" ${contentSaving ? "disabled" : ""}>${contentSaving ? (isNew ? "Đang thêm…" : "Đang lưu…") : (isNew ? "Thêm vào kho" : "Lưu")}</button></div></div>`;
}

function readScript(c) {
  const paras = (c.script || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (!paras.length) return '<p class="muted">Chưa có lời.</p>';
  return `<div class="read-script">${paras.map((l) => `<p>${hl(l, c)}</p>`).join("")}</div>`;
}

function reviewIds() {
  return reviewQueue.filter((id) => data.items.some((x) => x.id === id));
}

function reviewModal() {
  if (!reviewOpen) return "";
  const ids = reviewIds();
  if (!ids.length) return "";
  let i = ids.indexOf(openId);
  if (i < 0) i = 0;
  const c = data.items.find((x) => x.id === ids[i]);
  if (!c) return "";
  const lang = itemLang(c);
  const draft = c.status === "draft";
  return `<div class="ct-rev" role="dialog" aria-modal="true" aria-labelledby="ct-rev-title">
    <button type="button" class="ct-rev-scrim" data-rev-close aria-label="Đóng lớp duyệt"></button>
    <div class="ct-rev-dlg" tabindex="-1">
      <header class="ct-rev-h">
        <span class="eyebrow">Duyệt bài mới</span>
        <span class="chip">${i + 1} / ${ids.length}</span>
        <span class="sp"></span>
        <button type="button" class="btn icon" data-rev-close aria-label="Đóng">✕</button>
      </header>
      <div class="ct-rev-b">
        <div class="ct-rev-meta">${famTag(c.family)}<span class="chip mono">${esc(lang.toUpperCase())}</span>
          <span class="muted small">${topicPath(c)}</span>${ownerTag(c)}
          ${draft ? '<span class="chip warn">Nháp</span>' : '<span class="chip ok">Đã duyệt</span>'}</div>
        <h2 id="ct-rev-title">${esc(c.title)}</h2>
        ${pendBox(c)}
        ${revisionBox(c)}
        ${feedbackBox(c)}
        ${btBox(c)}
        ${draft ? readScript(c) : `<div class="read-script">${(c.script || "").split(/\n+/).filter(Boolean).map((l) => `<p>${hl(l, c)}</p>`).join("")}</div>`}
        ${flagsBox(c)}
        ${paastBox(c)}
        ${c.caption ? `<details><summary class="small muted">Caption</summary><div class="small" style="white-space:pre-line;margin-top:6px">${esc(c.caption)}</div></details>` : ""}
      </div>
      <footer class="ct-rev-f">
        <button class="btn" type="button" data-rev-step="-1" ${i === 0 ? "disabled" : ""}>Trước</button>
        <button class="btn" type="button" data-rev-step="1" ${i >= ids.length - 1 ? "disabled" : ""}>Tiếp</button>
        <span class="sp"></span>
        ${draft && can(c, "edit") ? `<button class="btn" type="button" data-delete="${esc(c.id)}">Bỏ</button>
          <button class="btn" type="button" data-edit="${esc(c.id)}">Sửa</button>` : ""}
        ${draft && can(c, "approve") ? `<button class="btn pri" type="button" data-approve="${esc(c.id)}">Duyệt</button>`
          : `${draft ? `<span class="chip warn" title="${WAIT_TIP}">Chờ leader duyệt</span>` : ""}<button class="btn pri" type="button" data-rev-close>Đóng</button>`}
      </footer>
    </div>
  </div>`;
}

function voiceSelectHtml(code) {
  const hv = data?.voice || data?.minimax;
  const mm = hv?.active ? hv : null;
  if (!mm) {
    return data?.omni?.ready ? `<select id="d-omni" class="in" style="width:auto;min-height:30px;font-size:12.5px" aria-label="Giọng mẫu">${(data.omni.voices || []).map((v) => `<option ${v === voicePick ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>` : "";
  }
  const own = mm.voices.filter((v) => v.lang === code || v.multi);
  const list = own.length ? own : mm.voices.filter((v) => v.lang === "vi");
  const pick = voicePicks[code] || mm.by_lang[code] || list[0]?.id;
  return `<select class="in" data-vsel="${code}" style="width:150px;min-height:30px;font-size:12.5px" aria-label="Giọng ${esc(code)}" title="${own.length ? "Giọng HuyK cho tiếng này" : "Chưa có giọng HuyK riêng — dùng giọng Việt"}">
    ${list.map((v) => `<option value="${esc(v.id)}" ${v.id === pick ? "selected" : ""}>${esc(v.label)}${own.length ? "" : " (Việt)"}</option>`).join("")}</select>`;
}

/** Nghe thử nháp: luôn Cartesia (clone HuyK), không MiniMax / OmniVoice. */
function cartesiaVoiceSelectHtml(code) {
  const ct = data?.voice?.cartesia;
  const list = ct?.voices?.length ? ct.voices : [];
  if (!list.length) return "";
  const pick = voicePicks[code] || data?.voice?.by_lang?.[code] || list[0]?.id;
  return `<select class="in" data-vsel="${code}" style="width:150px;min-height:30px;font-size:12.5px" aria-label="Giọng Cartesia" title="Giọng HuyK trên Cartesia">
    ${list.map((v) => `<option value="${esc(v.id)}" ${v.id === pick ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select>`;
}

/** Nháp: tạo voice nghe thử / tải — không ghi vào kho (duyệt xong mới lưu voice chính thức). */
function draftVoiceFoot(c) {
  const ctReady = data?.voice?.cartesia?.ready;
  if (!ctReady) {
    const why = data?.voice?.cartesia?.reason === "no_key" ? "Chưa có khoá Cartesia — Cài đặt › Khoá kết nối."
      : (data?.voice?.cartesia?.error || "Chưa cấu hình giọng Cartesia.");
    return `<div class="small muted" style="padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:10px">${esc(why)}</div>`;
  }
  const code = itemLang(c);
  const name = data.languages[code] || code.toUpperCase();
  const blocked = pend(c).length > 0;
  const vOff = blocked ? `disabled title="${PEND_TIP}"` : "";
  const prev = voicePreview[c.id];
  const has = prev?.audio && (!prev.lang || prev.lang === code);
  return `<div style="display:flex;flex-direction:column;gap:8px;padding-bottom:12px;border-bottom:1px solid var(--line);margin-bottom:10px">
    <span class="eyebrow">Voice theo ngôn ngữ · Cartesia</span>
    <p class="muted small" style="margin:0">Giọng HuyK clone trên Cartesia — nghe thử / tải về, không lưu vào bài.</p>
    <div class="audio-row" style="flex-wrap:wrap"><strong class="small" style="width:72px">${esc(name)}</strong>
      ${has ? `<audio controls preload="none" src="${esc(media(prev.audio))}"></audio><span class="mono small muted">${(prev.duration || 0).toFixed(0)}s</span>`
        : '<span class="muted small" style="flex:1">chưa có voice</span>'}
      ${cartesiaVoiceSelectHtml(code)}
      <button class="btn sm" type="button" data-voice-preview="${esc(code)}" ${vOff}>${has ? "Tạo lại" : "Tạo"}</button>
      ${has ? `<a class="btn sm" href="${esc(media(prev.audio))}" download="huyk-${esc(c.id)}-${esc(code)}.mp3">Tải xuống</a>` : ""}
    </div></div>`;
}

function reviewDetail(c) {
  const lang = itemLang(c);
  const ok = can(c, "approve");
  return `<div class="dt-head"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${famTag(c.family)}<span class="chip mono">${esc(lang.toUpperCase())}</span>
      <span class="muted small">${topicPath(c)}</span>${ownerTag(c)}<span class="chip warn">${ok ? "Nháp · đọc rồi duyệt" : "Nháp · chờ duyệt"}</span></span>
    <h2>${esc(c.title)}</h2></div>
    <div class="dt-body">
      <p class="muted small" style="margin:0">${ok ? "Đọc hết bài. Ấn Duyệt mới chia công đoạn, voice và tạo video." : WAIT_TIP}</p>
      ${pendBox(c)}
      ${revisionBox(c)}
      ${feedbackBox(c)}
      ${btBox(c)}
      ${readScript(c)}
      ${flagsBox(c)}
      ${paastBox(c)}
      ${c.caption ? `<details><summary class="small muted">Caption</summary><div class="small" style="white-space:pre-line;margin-top:6px">${esc(c.caption)}</div></details>` : ""}
    </div>
    ${can(c, "edit") || ok ? `<div class="dt-foot">
      ${draftVoiceFoot(c)}
      <div style="display:flex;gap:8px">
        ${can(c, "edit") ? `<button class="btn" type="button" data-delete="${esc(c.id)}" style="flex:1">Bỏ</button>
        <button class="btn" type="button" data-edit="${esc(c.id)}">Sửa</button>` : ""}
        ${ok ? `<button class="btn pri" type="button" data-approve="${esc(c.id)}" style="flex:2">Duyệt</button>` : ""}
      </div>
    </div>` : draftVoiceFoot(c)}`;
}

// Video đã dựng từ bài: bài nhớ mã job (mọi đường dựng: web, Claude, lịch tự động, bản tin tự dựng khi duyệt);
// trạng thái đọc từ job lúc mở bài.
const VREVIEW = { pass: ["Đã duyệt", "ok"], reject: ["Đã loại", "bad"], capcut: ["CapCut", ""] };
const dayTime = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}` : "");

function videoState(r) {
  const prev = r.quality === "preview";
  if (r.status === "done") return prev ? ["Nháp 360p", ""] : ["HD", "ok"];
  if (r.status === "rendering") return [prev ? "Đang dựng nháp" : "Đang dựng HD", "warn"];
  if (r.status === "idle") return ["Đang lồng tiếng", "warn"];
  if (r.status === "draft") return ["Chưa dựng", ""];
  if (r.status === "error") return ["Lỗi dựng", "bad"];
  return [r.status || "—", ""];
}

function videoRow(v) {
  const r = v.render || {};
  const [label, tone] = videoState(r);
  const rv = VREVIEW[v.review];
  const ex = v.export || {};
  const file = /^https?:\/\//i.test(ex.url || "") ? ex.url : ex.name ? appUrl(`/api/exports/file?name=${encodeURIComponent(ex.name)}`) : "";
  const open = contentOnly ? `/studio?job=${encodeURIComponent(v.job_id)}` : `#/review/${encodeURIComponent(v.job_id)}`;
  const hd = (r.status === "done" && r.quality === "preview") || r.status === "error";
  const notes = [...(v.van_de || []).map((x) => `<li style="color:var(--bad)">${esc(x)}</li>`),
    ...(v.dang_cho || []).map((x) => `<li class="muted">${esc(x)}…</li>`)];
  return `<div style="display:flex;flex-direction:column;gap:2px"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
    <span class="chip mono">${esc((v.lang || "vi").toUpperCase())}</span><span class="small muted mono">${esc(dayTime(v.at))}</span>
    <span class="chip ${tone}"${r.error ? ` title="${esc(r.error)}"` : ""}>${esc(label)}</span>${rv ? `<span class="chip ${rv[1]}">${rv[0]}</span>` : ""}
    <span style="flex:1"></span>
    ${r.status === "done" && r.url ? `<a class="btn sm" href="${esc(v.xem || media(r.url))}" target="_blank" rel="noopener">Xem</a>` : ""}
    ${file ? `<a class="btn sm" href="${esc(file)}" target="_blank" rel="noopener" title="${esc(ex.name || "")}">File HD</a>` : ""}
    ${hd ? `<button class="btn sm" type="button" data-vid-hd="${esc(v.job_id)}" title="Dựng HD trên cùng job: giữ giọng, cảnh, HuyK nhép miệng của bản nháp">${r.status === "error" ? "Dựng lại" : "Dựng HD"}</button>` : ""}
    <a class="btn sm" href="${esc(open)}">${contentOnly ? "Mở Studio" : "Mở"}</a></div>
    ${notes.length ? `<ul class="small" style="margin:0;padding-left:18px">${notes.join("")}</ul>` : ""}</div>`;
}

function videosBox(c) {
  if (!c?.videos?.length) return "";
  const got = videoCache[c.id];
  const body = !got ? '<div class="small muted">Đang tải…</div>'
    : got.error ? `<div class="small" style="color:var(--bad)">${esc(got.error)}</div>`
      : got.list.length ? got.list.map(videoRow).join("") : '<div class="small muted">Các video của bài đã bị xoá.</div>';
  return `<details open id="ct-videos" data-cid="${esc(c.id)}"><summary class="small muted">Video đã dựng (${got && !got.error ? got.list.length : c.videos.length})</summary>
    <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">${body}</div></details>`;
}

/** Bài đang mở có video: tải trạng thái (giữ 15 s) rồi vẽ lại riêng ô video. */
async function syncVideos() {
  const c = openId && data?.items?.find((x) => x.id === openId);
  if (!c?.videos?.length || videoLoading.has(c.id)) return;
  if (videoCache[c.id] && Date.now() - videoCache[c.id].at < 15000) return;
  videoLoading.add(c.id);
  try {
    videoCache[c.id] = { at: Date.now(), list: (await api.contentVideos(c.id)).videos || [] };
  } catch (err) {
    videoCache[c.id] = { at: Date.now(), list: [], error: err?.message || "Không tải được video" };
  } finally {
    videoLoading.delete(c.id);
  }
  const box = document.getElementById("ct-videos");
  if (box && box.dataset.cid === c.id) box.outerHTML = videosBox(c);
}

function detail(c) {
  if (editing) return editor(c);
  if (!c) return '<div class="empty" style="margin:auto">Chọn một kịch bản để xem lời, voice và tạo video.</div>';
  if (c.status === "draft") return reviewDetail(c);
  const lines = (c.storyboard || []).length ? c.storyboard.filter((l) => l.vo)
    .map((l) => `<div class="vline"><span class="r">${esc(PHAN[l.phan] || ROLE[l.role] || l.role)}</span><span>${hl(l.vo, c)}${l.pins?.length ? ` <span class="chip" title="Hình ghim đầu đoạn (tự vẽ từ số liệu có nguồn)">${l.phan === "gia" ? "bảng giá" : "bài báo"}</span>` : ""}${l.the?.so ? ` <span class="chip mono" title="Thẻ số trên hình${l.the.nhan ? ` · ${esc(l.the.nhan)}` : ""}">${esc(l.the.so)}</span>` : ""}</span></div>`).join("")
    : (c.lines || c.script.split("\n").filter(Boolean)).map((l, i) => `<div class="vline num"><span class="r">${i + 1}</span><span>${hl(l, c)}</span></div>`).join("");
  const blocked = pend(c).length > 0;
  const vOff = !data.voice_available || blocked ? `disabled${blocked ? ` title="${PEND_TIP}"` : ""}` : "";
  const langs = Object.entries(data.languages);
  const hv = data.voice || data.minimax;
  const mm = hv?.active ? hv : null;
  // Cartesia: one HuyK clone reads every language (multi). MiniMax: each language row has its own HuyK voice.
  const vsel = (code) => {
    if (!mm) return "";
    const own = mm.voices.filter((v) => v.lang === code || v.multi);
    const list = own.length ? own : mm.voices.filter((v) => v.lang === "vi");
    const pick = voicePicks[code] || mm.by_lang[code] || list[0]?.id;
    return `<select class="in" data-vsel="${code}" style="width:150px;min-height:30px;font-size:12.5px" aria-label="Giọng ${esc(code)}" title="${own.length ? "Giọng HuyK cho tiếng này" : "Chưa có giọng HuyK riêng cho tiếng này — dùng giọng Việt"}">
      ${list.map((v) => `<option value="${esc(v.id)}" ${v.id === pick ? "selected" : ""}>${esc(v.label)}${own.length ? "" : " (Việt)"}</option>`).join("")}</select>`;
  };
  const omni = mm ? ""
    : data.omni?.ready ? `<select id="d-omni" class="in" style="width:auto;min-height:32px" aria-label="Giọng mẫu">${(data.omni.voices || []).map((v) => `<option ${v === voicePick ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>` : "";
  const voiceRows = langs.map(([code, name]) => {
    const v = (c.voices || {})[code];
    if (!v && code !== (c.language || "vi")) return "";
    const tr = code !== (c.language || "vi") ? (c.video_tr?.[code]?.lines || []).filter(Boolean).join(" ") || v?.text || "" : "";
    return `<div class="audio-row" style="flex-wrap:wrap"><strong class="small" style="width:72px">${esc(name)}</strong>
      ${v ? `<audio controls preload="none" src="${esc(media(v.audio))}"></audio><span class="mono small muted">${(v.duration || 0).toFixed(0)}s</span>` : '<span class="muted small" style="flex:1">chưa có voice</span>'}
      ${vsel(code)}
      ${tr ? `<details style="flex-basis:100%"><summary class="small muted">Lời ${esc(name)}</summary><div class="small" style="margin-top:4px">${esc(tr)}</div></details>` : ""}
      <button class="btn sm" type="button" data-voice="${code}" ${vOff}>${v && !v.uploaded ? "Tạo lại" : "Tạo"}</button>
      <label class="btn sm" style="margin:0">Tải lên<input type="file" accept="audio/*" data-upload="${code}" class="sr"></label></div>`;
  }).join("");
  const otherLangs = langs.filter(([code]) => code !== (c.language || "vi") && !(c.voices || {})[code]);
  return `<div class="dt-head"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${famTag(c.family)}<span class="muted small">${topicPath(c)}</span>${ownerTag(c)}
      ${c.kind ? `<span class="chip">dùng chung · ${esc(c.kind)}</span>` : ""}${c.status === "draft" ? '<span class="chip warn">Nháp</span>' : c.status === "archived" ? '<span class="chip">Lưu trữ</span>' : '<span class="chip ok">Đã duyệt</span>'}</span>
    <h2>${esc(c.title)}</h2></div>
    <div class="dt-body">
      ${pendBox(c)}
      ${revisionBox(c)}
      ${feedbackBox(c)}
      ${btBox(c)}
      ${videosBox(c)}
      <div>${lines}</div>
      ${flagsBox(c)}
      ${ideaBox(c)}
      ${paastBox(c)}
      ${checkBox(c)}
      ${sourcesBox(c)}
      ${c.hooks?.length ? `<details><summary class="small muted">Phương án hook (${c.hooks.length})</summary><ol class="small" style="margin:6px 0 0;padding-left:18px">${c.hooks.map((h) => `<li>${esc(h)}</li>`).join("")}</ol></details>` : ""}
      ${c.caption ? `<details><summary class="small muted">Caption</summary><div class="small" style="white-space:pre-line;margin-top:6px">${esc(c.caption)}</div></details>` : ""}
    </div>
    <div class="dt-foot">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="eyebrow">Voice theo ngôn ngữ</span>${omni}</div>
      ${voiceRows}
      ${otherLangs.length ? `<details><summary class="small muted">Thêm ngôn ngữ</summary><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${otherLangs.map(([code, name]) => `<button class="btn sm" type="button" data-voice="${code}" ${blocked ? vOff : `${data.voice_available ? "" : "disabled"} title="AI dịch kịch bản rồi HuyK đọc bằng giọng tiếng này"`}>${esc(name)}${mm && !mm.voices.some((v) => v.lang === code) ? ' <span class="muted">· giọng Việt</span>' : ""}</button>`).join("")}</div></details>` : ""}
      <div style="display:flex;gap:8px;align-items:center">
        <select id="d-lang" class="in" style="width:auto" aria-label="Ngôn ngữ video" title="Ngôn ngữ của video (lời + phụ đề)">${langs.map(([code]) =>
          `<option value="${code}" ${code === (c.language || "vi") ? "selected" : ""}>${code.toUpperCase()}</option>`).join("")}</select>
        <select id="d-sku" class="in" style="flex:1;min-width:0" aria-label="Sản phẩm">${(data.products || []).map((p) => `<option value="${esc(p.sku)}" ${p.sku === c.sku ? "selected" : ""}>${esc(p.sku)} · ${esc(p.name)}</option>`).join("")}<option value="" ${!c.sku && c.family === "A1" ? "selected" : ""}>Không gắn sản phẩm</option></select>
        <button class="btn" type="button" data-job="${esc(c.id)}" ${blocked ? `disabled title="${PEND_TIP}"` : ""}>Tạo video</button></div>
      <div style="display:flex;gap:8px">
        ${c.status === "draft" && can(c, "approve") ? `<button class="btn" type="button" data-approve="${esc(c.id)}" style="flex:1">Duyệt</button>` : ""}
        ${can(c, "edit") ? `<button class="btn icon" type="button" data-edit="${esc(c.id)}" aria-label="Sửa">${IC.pen}</button>
        <button class="btn icon danger" type="button" data-delete="${esc(c.id)}" aria-label="Xoá">${IC.trash}</button>` : ""}
        <a class="btn pri" href="/?content=${encodeURIComponent(c.id)}" style="flex:2">${IC.play}Mở trong Studio</a></div>
    </div>`;
}

function pager() {
  const total = data.total || 0;
  const take = data.take || PAGE;
  const skip = data.skip || 0;
  const page = Math.floor(skip / take) + 1;
  const pages = Math.max(1, Math.ceil(total / take) || 1);
  return `<div class="ct-pager">
    <button type="button" class="btn sm" data-page="-1" ${skip <= 0 ? "disabled" : ""}>Trước</button>
    <span class="small muted">Trang ${page}/${pages} · ${total} kịch bản</span>
    <button type="button" class="btn sm" data-page="1" ${skip + take >= total ? "disabled" : ""}>Sau</button></div>`;
}

function scriptsView() {
  const list = filtered();
  return `<div class="split">
    <section class="list">${btBar()}${genbar()}${filters()}
      <div class="ct-grid">${list.length ? list.map(card).join("") : '<div class="empty">Chưa có kịch bản phù hợp.</div>'}</div>
      ${pager()}</section>
    <aside class="side-r" aria-label="Chi tiết kịch bản" id="detail">${detail(openId ? data.items.find((c) => c.id === openId) : null)}</aside></div>${reviewModal()}`;
}

// Win types: content win (A2–A5 writer) and bản tin win (A1 bản tin writer, 09/12/2026). Both keep link / views / why.
const winTypes = () => data.storyWins || [data.storyWin || "content_win"];

// Stories the A2–A5 writer may be pointed at: everything but bản tin wins (only the bản tin writer reads those).
const storyPicks = () => data.stories.filter((s) => s.type === (data.storyWin || "content_win") || !winTypes().includes(s.type));

function storiesView() {
  const WIN = data.storyWin || "content_win";
  const wins = winTypes();
  const ed = storyEdit && (storyEdit === "new" ? { type: stFilter || WIN, title: "", facts: "", link: "", views: "", why: "" } : data.stories.find((s) => s.id === storyEdit));
  const counts = {};
  data.stories.forEach((s) => { counts[s.type] = (counts[s.type] || 0) + 1; });
  const list = data.stories.filter((s) => !stFilter || s.type === stFilter);
  const isWin = ed && wins.includes(ed.type);
  const custom = (k) => k.startsWith("t_");
  return `<div class="split">
    <section class="list"><p class="muted" style="margin:0">Content win = video đã chạy tốt, AI học cách mở, nhịp, góc kể (không chép). Các loại còn lại là chuyện thật / kiến thức đã xác nhận — AI chỉ kể lại từ đây, không bịa thêm.</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="pill" data-st-filter="" aria-pressed="${!stFilter}">Tất cả<span class="n">${data.stories.length}</span></button>
        ${Object.entries(data.storyTypes).filter(([k]) => counts[k] || wins.includes(k)).map(([k, v]) => `<button type="button" class="pill" data-st-filter="${esc(k)}" aria-pressed="${stFilter === k}">${esc(v.split(" · ")[0])}<span class="n">${counts[k] || 0}</span></button>`).join("")}</div>
      ${list.length ? `<div class="ct-grid">${list.map((s) => `<button type="button" class="ct-card${storyEdit === s.id ? " sel" : ""}" data-st-edit="${esc(s.id)}">
        <span style="display:flex;gap:6px;align-items:center"><span class="chip ${wins.includes(s.type) ? "ok" : ""}">${esc((data.storyTypes[s.type] || s.type).split(" · ")[0])}</span>${s.views ? `<span class="small muted">${esc(s.views)}</span>` : ""}<span style="flex:1"></span>${ownerTag(s)}</span><span class="ttl">${esc(s.title)}</span>
        <span class="ex" style="-webkit-line-clamp:4">${esc(s.facts)}</span></button>`).join("")}</div>`
        : `<div class="empty">${stFilter === WIN ? "Chưa có content win. Bấm \"+ Thêm content win\" và dán kịch bản / lời của video đã chạy tốt."
          : wins.includes(stFilter) ? "Chưa có bản tin win. Bấm \"+ Thêm content win\" và dán lời của bản tin đã chạy tốt (kênh mình hoặc kênh khác) — AI viết bản tin học cách mở, nhịp, góc kể, không chép số liệu." : "Chưa có mục nào."}</div>`}</section>
    <aside class="side-r" aria-label="Sửa content win / chất liệu">${ed && storyEdit !== "new" && !can(ed, "edit") ? storyRead(ed, wins)
      : ed ? `<div class="dt-head"><span class="eyebrow">${storyEdit === "new" ? "Thêm mới" : "Sửa"}</span></div>
      <div class="dt-body">
        <div><label class="f" for="st-type">Loại</label>
          <div style="display:flex;gap:6px"><select id="st-type" class="in" style="flex:1">${Object.entries(data.storyTypes).map(([k, v]) => `<option value="${esc(k)}" ${k === ed.type ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>
            <button class="btn" type="button" id="tp-show" title="Thêm loại mới">+ Loại</button>
            ${custom(ed.type) && manage() ? `<button class="btn icon danger" type="button" data-tp-del="${esc(ed.type)}" title="Xoá loại tự thêm" aria-label="Xoá loại">${IC.trash}</button>` : ""}</div>
          <div id="tp-new" hidden style="display:flex;gap:6px;margin-top:6px"><input id="tp-label" class="in" placeholder="Tên loại mới, vd: Chuyện cầu hôn" style="flex:1"><button class="btn ink" type="button" id="tp-add">Thêm</button></div></div>
        <div><label class="f" for="st-title">Tên ngắn</label><input id="st-title" class="in" value="${esc(ed.title)}" placeholder="${isWin ? "vd: Nhẫn người bà muốn trả lại · 1,2M view" : "vd: Anh khách đặt nhẫn kỷ niệm giấu vợ"}"></div>
        <div class="win-only" ${isWin ? "" : "hidden"} style="display:grid;grid-template-columns:1fr 140px;gap:8px">
          <div><label class="f" for="st-link">Link video</label><input id="st-link" class="in" value="${esc(ed.link || "")}" placeholder="https://www.tiktok.com/…"></div>
          <div><label class="f" for="st-views">Lượt xem</label><input id="st-views" class="in" value="${esc(ed.views || "")}" placeholder="1,2M view"></div></div>
        <div class="win-only" ${isWin ? "" : "hidden"}><label class="f" for="st-why">Vì sao win · hook, góc kể, cảm xúc</label><input id="st-why" class="in" value="${esc(ed.why || "")}" placeholder="vd: mở bằng câu khách nói, có nút thắt bà muốn trả lại"></div>
        <div><label class="f" for="st-facts" id="st-facts-l">${isWin ? "Kịch bản / lời của video" : "Chuyện thật · ai, chuyện gì, nút thắt, câu nói đáng nhớ, kết quả"}</label><textarea id="st-facts" class="in" rows="12">${esc(ed.facts)}</textarea></div></div>
      <div class="dt-foot"><div style="display:flex;gap:8px">${storyEdit !== "new" ? `<button class="btn icon danger" type="button" data-st-del="${esc(storyEdit)}" aria-label="Xoá">${IC.trash}</button>` : ""}
        <button class="btn" type="button" data-st-cancel style="flex:1">Huỷ</button><button class="btn pri" type="button" data-st-save="${storyEdit === "new" ? "" : esc(storyEdit)}" style="flex:2">Lưu</button></div></div>`
      : '<div class="empty" style="margin:auto">Chọn một mục để sửa, hoặc thêm content win / chuyện thật mới.</div>'}</aside></div>`;
}

// ---------- Tab Chủ đề: định hướng riêng, main topic, phân loại chủ đề cũ ----------
const TP_STATUS = { active: "Đang dùng", unclassified: "Chưa phân loại tuyến", archived: "Lưu trữ", split: "Đã tách theo tuyến" };
const TP_HINT = {
  audience: "vd: Cặp đôi sắp cưới, lần đầu tự chọn trang sức",
  goal: "vd: Hiểu vì sao nhẫn cưới nên làm vàng 18K",
  value: "vd: Biết cách chọn nhẫn bền, đeo cả đời không méo",
  voice: "vd: Thợ cả kể chuyện, chậm rãi, có số liệu thật",
  avoid: "vd: So giá với tiệm khác, hứa hẹn tuyệt đối",
};
const tpLive = (t) => t.status === "active" || t.status === "unclassified";
const tpUsed = (t) => Object.values(t.usage || {}).reduce((a, b) => a + b, 0);
const tpUsageText = (t) => Object.entries(t.usage || {}).map(([k, n]) => `${k}: ${n}`).join(" · ");
const tpFams = (t) => Object.keys(t.usage || {}).filter((k) => /^A[1-5]$/.test(k)).sort();

function tpRow(t) {
  const used = tpUsed(t);
  const mains = (t.main_topics || []).filter((m) => m.status === "active").length;
  const noDir = tpLive(t) && !Object.keys(plan.direction_fields || {}).some((k) => (t[k] || "").trim());
  const tag = t.status === "unclassified" ? '<span class="chip warn">Chưa phân loại</span>' : famTag(t.family);
  return `<button type="button" class="tp-row${tpSel === t.id ? " sel" : ""}" data-tp-open="${esc(t.id)}">
    <span class="tp-name">${tag}<span>${esc(t.name)}</span></span>
    <span class="tp-meta"><span>${used ? `${used} kịch bản${t.status === "unclassified" || Object.keys(t.usage).length > 1 ? ` (${esc(tpUsageText(t))})` : ""}` : "Chưa có kịch bản"}</span>
      <span>${mains} main topic</span>
      ${noDir ? '<span class="chip">Chưa có định hướng</span>' : ""}
      ${t.origin === "legacy_item" ? '<span class="chip">Chỉ còn trong bài cũ</span>' : ""}
      ${t.status === "split" ? '<span class="chip">Đã tách</span>' : ""}</span></button>`;
}

function tpMainForm(m) {
  return `<div class="tp-mt-row">
    <div><label class="f" for="mt-name">Tên main topic</label><input id="mt-name" class="in" maxlength="200" value="${esc(m?.name || "")}" placeholder="vd: Vì sao nhẫn cưới nên làm vàng 18K"></div>
    <div><label class="f" for="mt-q">Câu hỏi trung tâm</label><input id="mt-q" class="in" maxlength="1000" value="${esc(m?.central_question || "")}" placeholder="vd: Tuổi vàng nào giữ form nhẫn tốt nhất sau 10 năm đeo?"></div>
    <div><label class="f" for="mt-desc">Mô tả · góc khai thác, chất liệu cần có</label><textarea id="mt-desc" class="in" rows="2" maxlength="3000">${esc(m?.description || "")}</textarea></div>
    <div class="tp-mt-act"><button class="btn sm" type="button" data-mt-cancel>Huỷ</button><button class="btn sm pri" type="button" data-mt-save="${esc(m?.id || "")}">Lưu main topic</button></div></div>`;
}

function tpMainRow(m, mains, editable) {
  const others = mains.filter((o) => o.id !== m.id && o.status === "active");
  return `<div class="tp-mt-row${m.status === "archived" ? " off" : ""}">
    <div class="tp-mt-t"><b>${esc(m.name)}</b>${m.origin === "ai" ? '<span class="chip ai">AI đề xuất</span>' : ""}${m.status === "archived" ? '<span class="chip">Lưu trữ</span>' : ""}</div>
    ${m.central_question ? `<div class="small">${esc(m.central_question)}</div>` : ""}
    ${m.description ? `<div class="small muted">${esc(m.description)}</div>` : ""}
    ${m.reason ? `<div class="small muted">Lý do đề xuất: ${esc(m.reason)}</div>` : ""}
    ${(m.source_refs || []).length ? `<div class="small muted">Nguồn: ${m.source_refs.slice(0, 5).map((r) => {
      const label = typeof r === "string" ? r : (r?.title || r?.url || r?.id || "");
      const url = typeof r === "string" ? (/^https?:/.test(r) ? r : "") : (r?.url || "");
      return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label.slice(0, 80))}</a>` : esc(String(label).slice(0, 80));
    }).join(" · ")}${m.source_refs.length > 5 ? ` · +${m.source_refs.length - 5}` : ""}</div>` : ""}
    ${editable ? `<div class="tp-mt-act">
      <button class="btn sm" type="button" data-mt-edit="${esc(m.id)}">Sửa</button>
      <button class="btn sm" type="button" data-mt-status="${m.status === "archived" ? "active" : "archived"}" data-mt="${esc(m.id)}">${m.status === "archived" ? "Dùng lại" : "Lưu trữ"}</button>
      ${m.status === "active" && others.length ? `<select class="in" data-mt-into="${esc(m.id)}" aria-label="Gộp ${esc(m.name)} vào main topic khác"><option value="">Gộp vào…</option>${others.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("")}</select>` : ""}
    </div>` : ""}</div>`;
}

/** Lịch sử góc: kịch bản đã viết trong chủ đề (mới nhất trước), để biết hướng nào đã khai thác. */
function tpHistory(t) {
  const mains = Object.fromEntries((t.main_topics || []).map((m) => [m.id, m.name]));
  const rows = (topicHist[t.id] || []).filter((c) => c.status !== "archived");
  if (!rows.length) return "";
  const ST = { approved: "Đã duyệt", draft: "Nháp" };
  return `<div class="tp-mt"><span class="f" style="margin:0">Kịch bản đã viết · ${rows.length}</span>
    ${rows.slice(0, 8).map((c) => `<button type="button" class="tp-hist" data-tp-item="${esc(c.id)}">
      <span>${famTag(c.family)} ${esc(c.title)}</span>
      <span class="small muted">${esc(ST[c.status] || c.status || "")}${c.main_topic_id && mains[c.main_topic_id] ? ` · ${esc(mains[c.main_topic_id])}` : ""}${c.created_at ? ` · ${esc(String(c.created_at).slice(0, 10))}` : ""}</span></button>`).join("")}
    ${rows.length > 8 ? `<span class="small muted">+${rows.length - 8} kịch bản khác (lọc theo chủ đề ở tab Kịch bản)</span>` : ""}</div>`;
}

function tpDetail(t) {
  if (!t) return `<div class="empty" style="margin:auto">Chọn một chủ đề để ${manage() ? "sửa" : "xem"} định hướng và main topic.</div>`;
  const edit = manage();
  const ro = t.status === "split" || !edit ? "disabled" : "";
  const d = tpDraft?.id === t.id ? tpDraft : {};
  const fams = tpFams(t);
  const famOpts = (t.family ? "" : '<option value="">Chưa gắn</option>')
    + Object.keys(plan.families || data.families).map((k) => `<option value="${k}" ${k === (d.fam ?? t.family) ? "selected" : ""}>${k}</option>`).join("");
  const mains = t.main_topics || [];
  const live = tpLive(t);
  const classify = t.status !== "unclassified" || !edit ? "" : `<div class="warnbox small">Chủ đề cũ chưa gắn tuyến nên đang dùng được ở mọi tuyến.
      ${fams.length > 1 ? `Đã có kịch bản ở ${fams.join(", ")}: bấm “Tách theo tuyến” để có một chủ đề riêng cho mỗi tuyến, kịch bản tự chuyển theo tuyến của nó.`
        : fams.length === 1 ? `Kịch bản hiện có đều ở ${fams[0]}: chọn tuyến ${fams[0]} rồi bấm Lưu.` : "Chưa có kịch bản: chọn một tuyến rồi bấm Lưu."}</div>
    ${fams.length > 1 ? `<button class="btn" type="button" data-tp-split="${esc(t.id)}">Tách theo tuyến (${fams.join(", ")})</button>` : ""}`;
  return `<div class="dt-head"><span class="eyebrow small muted">${TP_STATUS[t.status] || esc(t.status)}${t.origin === "legacy_item" ? " · chỉ còn trong bài cũ" : ""}</span>
      <h2>${esc(t.name)}</h2>
      <span class="small muted">${tpUsed(t) ? `${tpUsed(t)} kịch bản · ${esc(tpUsageText(t))}` : "Chưa có kịch bản"}</span></div>
    <div class="dt-body">
      ${classify}
      ${t.status === "split" ? '<p class="small muted" style="margin:0">Chủ đề này đã tách thành chủ đề riêng cho từng tuyến; kịch bản cũ đã chuyển sang chủ đề mới.</p>' : ""}
      <div style="display:grid;grid-template-columns:1fr 120px;gap:8px">
        <div><label class="f" for="tp-name">Tên chủ đề</label><input id="tp-name" class="in" maxlength="80" value="${esc(d.name ?? t.name)}" ${ro}></div>
        <div><label class="f" for="tp-fam">Tuyến</label><select id="tp-fam" class="in" ${ro}>${famOpts}</select></div></div>
      <p class="small muted" style="margin:0">Định hướng riêng: AI bắt buộc theo khi viết kịch bản thuộc chủ đề này.${edit ? " Đổi tên thì kịch bản đã gắn đổi theo." : " Chỉ admin / manager sửa định hướng."}</p>
      ${Object.entries(plan.direction_fields || {}).map(([k, label]) => `<div><label class="f" for="tp-${k}">${esc(label)}</label>
        <textarea id="tp-${k}" class="in" rows="2" maxlength="2000" placeholder="${esc(TP_HINT[k] || "")}" ${ro}>${esc(d[k] ?? t[k] ?? "")}</textarea></div>`).join("")}
      ${tpHistory(t)}
      <div class="tp-mt">
        <div class="tp-mt-head"><span class="f" style="margin:0">Main topic · ${mains.filter((m) => m.status === "active").length}</span>
          ${live && mtEdit !== "new" ? '<button class="btn sm" type="button" data-mt-new>+ Thêm main topic</button>' : ""}</div>
        <p class="small muted" style="margin:0">Vốn ý tưởng của chủ đề: mỗi main topic là một hướng khai thác quanh một câu hỏi trung tâm. AI chọn từ đây khi viết và không viết lại bài đã có.</p>
        ${mtEdit === "new" ? tpMainForm(null) : ""}
        ${mains.map((m) => (mtEdit === m.id && edit ? tpMainForm(m) : tpMainRow(m, mains, live && edit))).join("")
          || (mtEdit !== "new" ? '<div class="small muted">Chưa có main topic.</div>' : "")}
      </div>
    </div>
    ${ro ? "" : `<div class="dt-foot"><div style="display:flex;gap:8px">
      <button class="btn" type="button" data-tp-status="${t.status === "archived" ? "active" : "archived"}" style="flex:1">${t.status === "archived" ? "Dùng lại" : "Lưu trữ"}</button>
      <button class="btn pri" type="button" data-tp-save style="flex:2">Lưu</button></div></div>`}`;
}

function topicsView() {
  if (!plan) {
    return `<div class="page">${planError ? `<div class="box pad"><h2>Không tải được chủ đề</h2><p class="muted">${esc(planError)}</p><button type="button" class="btn pri" data-tp-retry>Thử lại</button></div>`
      : '<p class="muted pad">Đang tải chủ đề…</p>'}</div>`;
  }
  const all = plan.topics || [];
  const rep = plan.report || {};
  const fams = Object.keys(plan.families || data.families);
  const match = (k) => (t) => (k === "live" ? tpLive(t) : k === "unclassified" ? t.status === "unclassified"
    : k === "archived" ? !tpLive(t) : t.family === k && t.status === "active");
  const list = all.filter(match(tpFilter));
  const pill = (k, label) => `<button type="button" class="pill" data-tp-filter="${k}" aria-pressed="${tpFilter === k}">${label}<span class="n">${all.filter(match(k)).length}</span></button>`;
  const groups = tpFilter === "live"
    ? [["", "Chưa phân loại tuyến"], ...fams.map((k) => [k, `Tuyến ${k}`])].map(([k, label]) => {
      const rows = list.filter((t) => (t.family || "") === k);
      return rows.length ? `<div class="tp-group">${label}</div>${rows.map(tpRow).join("")}` : "";
    }).join("")
    : list.map(tpRow).join("");
  const notes = [];
  if (rep.unclassified?.length && manage()) notes.push(`${rep.unclassified.length} chủ đề cũ chưa gắn tuyến (đang dùng chung mọi tuyến). Mở từng chủ đề để gán một tuyến, hoặc tách theo tuyến nếu đã có kịch bản ở nhiều tuyến.`);
  if (rep.orphan_count) notes.push(`${rep.orphan_count} kịch bản chưa gắn chủ đề nào.`);
  const addFam = fams.includes(tpFilter) ? tpFilter : "A4";
  return `<div class="split">
    <section class="list">
      ${notes.length ? `<div class="warnbox small">${notes.map(esc).join("<br>")}</div>` : ""}
      <div style="display:flex;gap:6px;flex-wrap:wrap">${pill("live", "Đang dùng")}${rep.unclassified?.length ? pill("unclassified", "Chưa phân loại") : ""}${fams.map((k) => pill(k, k)).join("")}${pill("archived", "Lưu trữ")}</div>
      <div class="tp-list">${groups || '<div class="empty">Không có chủ đề nào ở mục này.</div>'}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <select id="c-newtopic-fam" class="in" style="width:auto;min-height:36px" aria-label="Tuyến của chủ đề mới">${fams.map((k) => `<option value="${k}" ${k === addFam ? "selected" : ""}>${k}</option>`).join("")}</select>
        <input id="c-newtopic" class="in" style="flex:1;min-width:160px" maxlength="80" placeholder="Tên chủ đề mới">
        <button class="btn pri" id="c-addtopic" type="button">Thêm chủ đề</button></div>
      ${officialBox(fams)}
    </section>
    <aside class="side-r" aria-label="Chi tiết chủ đề">${tpDetail(all.find((t) => t.id === tpSel))}</aside></div>`;
}

/** Nguồn chính thống: AI ưu tiên và đánh dấu “chính thống” dữ kiện lấy từ các trang này khi tìm web. Team tự sửa, không cố định trong code. */
function officialBox(fams) {
  const rows = officialDraft || officialSrc;
  if (!rows) return "";
  if (!manage()) return officialRead(rows);
  const dirty = !!officialDraft;
  return `<details class="tp-off" ${officialOpen ? "open" : ""}>
    <summary class="small"><b>Nguồn chính thống khi tìm web</b> <span class="muted">· ${rows.length} trang${dirty ? " · chưa lưu" : ""}</span></summary>
    <p class="small muted" style="margin:6px 0">Khi AI tìm góc mới trước mỗi lượt viết, dữ kiện lấy từ các trang này được ưu tiên và gắn nhãn chính thống. Không chọn tuyến nào = dùng cho mọi tuyến.</p>
    ${rows.map((r, i) => `<div class="tp-off-row" data-off-row="${i}">
      <input class="in" data-off="domain" value="${esc(r.domain || "")}" placeholder="vd: sjc.com.vn" aria-label="Tên miền">
      <input class="in" data-off="name" value="${esc(r.name || "")}" placeholder="Tên nguồn" aria-label="Tên nguồn">
      <span class="tp-off-fams">${fams.map((k) => `<label><input type="checkbox" data-off-fam="${k}" ${(r.families || []).includes(k) ? "checked" : ""}>${k}</label>`).join("")}</span>
      <input class="in" data-off="note" value="${esc(r.note || "")}" placeholder="Dùng cho dữ kiện nào" aria-label="Ghi chú">
      <button type="button" class="btn" data-off-del="${i}" title="Bỏ nguồn này" aria-label="Bỏ nguồn ${esc(r.domain || "")}">✕</button></div>`).join("")
      || '<div class="small muted">Chưa có nguồn nào. AI vẫn tìm web nhưng không dữ kiện nào được gắn nhãn chính thống.</div>'}
    <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button type="button" class="btn" data-off-add>Thêm nguồn</button>
      <span style="flex:1"></span>
      <button type="button" class="btn" data-off-cancel ${dirty ? "" : "disabled"}>Bỏ thay đổi</button>
      <button type="button" class="btn pri" data-off-save ${dirty ? "" : "disabled"}>Lưu nguồn</button></div>
  </details>`;
}

/** Nguồn chính thống cho người không sửa được: chỉ đọc. */
function officialRead(rows) {
  return `<details class="tp-off" ${officialOpen ? "open" : ""}>
    <summary class="small"><b>Nguồn chính thống khi tìm web</b> <span class="muted">· ${rows.length} trang</span></summary>
    <p class="small muted" style="margin:6px 0">Khi AI tìm góc mới trước mỗi lượt viết, dữ kiện lấy từ các trang này được ưu tiên và gắn nhãn chính thống. Admin / manager sửa danh sách này.</p>
    ${rows.map((r) => `<div class="small" style="padding:4px 0"><b>${esc(r.domain || "")}</b>${r.name ? ` · ${esc(r.name)}` : ""}
      <span class="muted">· ${(r.families || []).length ? esc(r.families.join(", ")) : "mọi tuyến"}${r.note ? ` · ${esc(r.note)}` : ""}</span></div>`).join("")
      || '<div class="small muted">Chưa có nguồn nào.</div>'}
  </details>`;
}

/** Content win / chất liệu của người khác (hoặc mục có sẵn): chỉ xem, vẫn chọn làm tham khảo khi AI viết. */
function storyRead(s, wins) {
  const link = /^https?:\/\//i.test(s.link || "") ? `<a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">${esc(s.link)}</a>` : esc(s.link || "");
  const paras = String(s.facts || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return `<div class="dt-head"><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="chip ${wins.includes(s.type) ? "ok" : ""}">${esc(data.storyTypes[s.type] || s.type)}</span>${ownerTag(s)}</span>
      <h2>${esc(s.title)}</h2></div>
    <div class="dt-body">
      ${link || s.views ? `<div class="small">${link}${link && s.views ? " · " : ""}${s.views ? `<span class="muted">${esc(s.views)}</span>` : ""}</div>` : ""}
      ${s.why ? `<div class="small"><span class="muted">Vì sao win:</span> ${esc(s.why)}</div>` : ""}
      <div class="read-script">${paras.map((l) => `<p>${esc(l)}</p>`).join("")}</div>
      <p class="small muted" style="margin:0">${s.builtin ? "Mục có sẵn của hệ thống" : "Mục do người khác thêm"}: chỉ người thêm hoặc admin / manager sửa, xoá được.</p>
    </div>
    <div class="dt-foot"><button class="btn" type="button" data-st-cancel>Đóng</button></div>`;
}

const fileB64 = (file) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(file); });

const CACHE_KEY = "vcb-cache-content-v2";
function readContentCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeContentCache(payload) {
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch { /* quota */ }
}

export async function render(view, ctx) {
  const roles = ctx.user?.roles || [];
  contentOnly = roles.includes("editor") && !roles.includes("admin") && !roles.includes("manager");
  if (kho.consumeDraft()) tab = "collect";
  const el = document.createElement("div");
  el.className = "fscreen";
  view.replaceChildren(el);
  let onFilter = () => {};
  DR.wire(el, (_, r) => { f.dr = r; onFilter(); });
  const dropCombos = () => {
    el.querySelectorAll(".combo").forEach((box) => {
      box._comboClose?.();
      box._comboPop?.remove();
    });
  };
  const paint = () => {
    dropCombos();
    if (tab === "collect" || tab === "team") {
      kho.capture(el);
      el.innerHTML = header() + kho.view(tab);
      kho.mounted(el);
      return;
    }
    if (!data) return;
    el.innerHTML = header() + (tab === "scripts" ? scriptsView() : tab === "stories" ? storiesView() : topicsView());
    if (reviewOpen) el.querySelector(".ct-rev-dlg")?.focus();
    if (tab === "scripts") {
      combo(el.querySelector("#g-sku"), { alwaysBelow: true, search: true });
      void syncVideos();
    }
    if (tab === "topics" && tpSel && topicHist[tpSel] == null) void loadTopicHist(tpSel);
  };
  const applyLoaded = (c, st) => {
    data = c;
    data.products = c.products || ctx.boot?.products || [];
    data.stories = st?.items || [];
    data.storyTypes = st?.types || {};
    data.storyWin = st?.win || "content_win";
    data.storyWins = st?.wins || [data.storyWin];
    writeContentCache({ c, st });
  };
  const load = async () => {
    const [cRes, stRes, tmRes] = await Promise.allSettled([api.content(contentQuery()), api.stories(), api.contentTeams()]);
    if (cRes.status !== "fulfilled") throw cRes.reason;
    teamInfo = tmRes.status === "fulfilled" ? tmRes.value : teamInfo;
    const c = cRes.value;
    const st = stRes.status === "fulfilled" ? stRes.value : { items: data?.stories || [], types: data?.storyTypes || {}, win: data?.storyWin || "content_win" };
    applyLoaded(c, st);
  };
  const filterReload = async () => {
    pageSkip = 0;
    await load();
    paint();
  };
  onFilter = () => { filterReload().catch((err) => toast(err.message, true)); };
  const ensureFull = async (id) => {
    const cur = data?.items?.find((x) => x.id === id);
    if (cur && !cur.lite) return cur;
    try {
      const full = await api.contentOne(id);
      applySavedToList(full);
      return full;
    } catch (err) {
      toast(err.message || "Không mở được kịch bản", true);
      return cur;
    }
  };
  const loadTopicHist = async (id) => {
    const t = (plan?.topics || []).find((x) => x.id === id);
    if (!t) return;
    try {
      const r = await api.content({ topic: t.name, take: 8, lite: true });
      topicHist[id] = r.items || [];
      if (el.isConnected && tab === "topics" && tpSel === id) paint();
    } catch { /* lịch sử chủ đề: thiếu thì thôi */ }
  };
  const showError = (err) => {
    el.innerHTML = `<div class="page"><div class="box pad"><h2>Không tải được Kho content</h2><p class="muted">${esc(err?.message || "Lỗi kết nối")}</p><button type="button" class="btn pri" id="ct-retry">Thử lại</button></div></div>`;
    el.querySelector("#ct-retry")?.addEventListener("click", () => {
      el.innerHTML = `<div class="page"><p class="muted pad">Đang tải…</p></div>`;
      load().then(paint).catch(showError);
    });
  };
  if (tab === "collect" || tab === "team") {
    try { await kho.load(); } catch (err) { toast(err.message, true); }
  }
  const cached = readContentCache();
  if (cached?.c?.items) {
    applyLoaded(cached.c, cached.st);
    paint();
    load().then(() => {
      if (!el.isConnected || editing || storyEdit || reviewOpen || (tab === "topics" && mtEdit)) return;
      if (document.activeElement?.id === "c-q") return;
      paint();
    }).catch(() => {});
  } else {
    try {
      await load();
      paint();
    } catch (err) {
      showError(err);
    }
  }
  const reload = async () => {
    await load();
    if (openId) await ensureFull(openId);
    paint();
    ctx.refreshBadges();
  };
  const applySavedToList = (saved) => {
    if (!data?.items || !saved?.id) return;
    const i = data.items.findIndex((x) => x.id === saved.id);
    if (i >= 0) data.items[i] = { ...data.items[i], ...saved };
    else data.items.unshift(saved);
    stashContentCache();
  };
  /** Vừa thêm/sửa xong: hiện thẻ bên trái + panel chi tiết ngay, không chờ GET /api/content cả kho. */
  const showSavedInList = (saved) => {
    applySavedToList(saved);
    f.family = saved.family || f.family;
    if (f.lang && itemLang(saved) !== f.lang) f.lang = "";
    if (f.topic && saved.topic !== f.topic) f.topic = "";
    if (f.source && saved.source !== f.source) f.source = "";
    if (f.pending) f.pending = false;
    openId = saved.id;
    editing = false;
    pageSkip = 0;
    paint();
    requestAnimationFrame(() => el.querySelector(`[data-open="${CSS.escape(saved.id)}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const stashContentCache = () => {
    writeContentCache({ c: data, st: { items: data.stories, types: data.storyTypes, win: data.storyWin, wins: data.storyWins } });
  };
  const showDeletedFromList = (id) => {
    if (data?.items) {
      data.items = data.items.filter((x) => x.id !== id);
      stashContentCache();
    }
    reviewQueue = reviewQueue.filter((x) => x !== id);
    const next = reviewIds()[0] || null;
    openId = next;
    if (!next) reviewOpen = false;
    paint();
  };
  // A1 · Bản tin: poll the background run, repaint only its status line, open the script when it lands
  const btFollow = (wait = pollWait(3000), ms = 3000) => {
    clearTimeout(btTimer);
    const id = btRun?.id;
    btTimer = setTimeout(async () => {
      if (disposed || !btRun || btRun.id !== id || !el.isConnected) return;
      let run;
      try { run = await api.banTinStatus(id); wait.ok(); } catch (err) {
        if (disposed || btRun?.id !== id) return;
        const next = wait.fail(err);
        if (!wait.gone) { btFollow(wait, next); return; }
        run = { ...btRun, status: "error", error: "Máy chủ đã khởi động lại nên mất lượt này. Xem trong Kho content, chưa có bài thì bấm Viết bản tin lại." };
      }
      if (disposed || btRun?.id !== id) return;
      btRun = run;
      const box = el.querySelector("#bt-status");
      if (box) box.innerHTML = btStatusLine();
      if (btRun.status === "running") { btFollow(wait); return; }
      if (btRun.status === "error") { toast(`Bản tin lỗi: ${btRun.error}`, true); paint(); return; }
      await reload();
      if (btRun.item_id && data.items.some((x) => x.id === btRun.item_id)) {
        reviewQueue = [btRun.item_id]; openId = btRun.item_id; reviewOpen = true; editing = false; f.family = "";
      }
      paint();
      toast(btRun.approved ? "Bản tin đạt đủ điều kiện · đã tự duyệt" : "Bản tin đã vào nháp · đọc rồi duyệt");
    }, ms);
  };
  if (btRun?.status === "running") btFollow();     // back on this screen while a run is still going
  const loadOfficial = async () => {
    try { officialSrc = (await api.contentOfficialSources()).items || []; } catch { officialSrc = officialSrc || []; }
  };
  const loadPlan = async () => {
    const official = loadOfficial();
    try { plan = await api.contentPlan(); planError = ""; }
    catch (err) { planError = err.message || "Lỗi kết nối"; if (plan) toast(planError, true); }
    await official;
  };
  const paintTopics = () => { if (el.isConnected && tab === "topics") paint(); };
  const refreshTopics = async () => { await Promise.all([load(), loadPlan()]); paint(); ctx.refreshBadges(); };
  let disposed = false;
  let pollingGeneration = false;
  const pollGeneration = async () => {
    if (pollingGeneration || !generationTask?.id) return;
    pollingGeneration = true;
    let readFailures = 0;
    while (!disposed && generationTask?.id) {
      const id = generationTask.id;
      try {
        const state = await api.contentGenerateStatus(id);
        if (disposed || generationTask?.id !== id) break;
        readFailures = 0;
        generationTask.completed = state.completed || 0;
        generationTask.failed = (state.progress || []).filter((x) => x.state === "error").length;
        generationTask.stage = state.stage || "";
        setGenerationTask(generationTask);
        const button = el.querySelector("#g-run");
        if (button) {
          button.textContent = genLabel(generationTask);
          button.title = (state.progress || []).map((x) => `Bài ${x.i + 1}: ${PROGRESS_LABEL[x.state] || x.state}${x.title ? ` · ${x.title}` : ""}${x.error ? ` · ${x.error}` : ""}`).join("\n");
        }
        if (state.status === "done" || state.status === "error" || state.status === "interrupted") {
          setGenerationTask(null);
          if (state.status === "done" || (state.status === "interrupted" && state.items?.length)) {
            reviewQueue = (state.items || []).map((item) => item.id);
            openId = reviewQueue[0] || null;
            reviewOpen = reviewQueue.length > 0;
            editing = false;
            f.family = "";
          }
          try { await reload(); } catch (err) { reviewOpen = false; toast(`Đã kết thúc lượt viết nhưng chưa tải lại được Kho content: ${err.message}`, true); break; }
          if (state.status === "error") toast(state.error || "AI không viết được content", true);
          else if (state.status === "interrupted") toast(`${state.error} Đã xong ${(state.items || []).length}/${state.total} bài.`, true);
          else {
            const added = state.research?.new_main_topics || [];
            toast(`Đã viết ${(state.items || []).length} bài nháp${added.length ? ` · AI thêm main topic: ${added.join(", ")}` : ""}${state.errors?.length ? ` · ${state.errors.length} lưu ý (${state.errors[0]})` : ""}`, !!state.errors?.length);
            if (state.notice) setTimeout(() => toast(state.notice, true), 2500);
          }
          break;
        }
      } catch (err) {
        if (disposed) break;
        if (err.status === 401) break; // đăng nhập lại rồi tiếp tục từ task id đã lưu
        if (err.status === 404) {
          setGenerationTask(null);
          try { await reload(); } catch { /* kho sẽ nạp lại khi mở trang */ }
          toast("Không còn tiến độ của lượt viết này. Các bài đã viết vẫn nằm trong Kho content.", true);
          break;
        }
        readFailures += 1;
        if (readFailures === 3) toast("Mất kết nối tiến độ; AI có thể vẫn đang viết. Hệ thống sẽ tiếp tục kiểm tra.", true);
      }
      await new Promise((resolve) => setTimeout(resolve, readFailures ? 5000 : 2500));
    }
    pollingGeneration = false;
  };
  if (generationTask?.id) void pollGeneration();
  if (tab === "topics") loadPlan().then(paintTopics);
  const paintDetail = () => { const d = el.querySelector("#detail"); if (d) d.innerHTML = detail(openId ? data.items.find((c) => c.id === openId) : null); void syncVideos(); };
  const confirmDelete = (btn) => {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = "1"; btn.title = "Bấm lần nữa để xoá"; btn.classList.add("pri");
    toast("Bấm lần nữa để xoá");
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove("pri"); } }, 4000);
    return false;
  };

  const offDraft = () => {
    if (!officialDraft) {
      officialDraft = (officialSrc || []).map((r) => ({ ...r, families: [...(r.families || [])] }));
      el.querySelectorAll("[data-off-save], [data-off-cancel]").forEach((b) => { b.disabled = false; });
    }
    return officialDraft;
  };
  el.addEventListener("toggle", (e) => { if (e.target.classList?.contains("tp-off")) officialOpen = e.target.open; }, true);
  el.addEventListener("input", (e) => {
    const offRow = e.target.dataset?.off && e.target.closest("[data-off-row]");
    if (offRow) { const row = offDraft()[Number(offRow.dataset.offRow)]; if (row) row[e.target.dataset.off] = e.target.value; return; }
    const tid = e.target.id || "";
    if (tab === "topics" && tpSel && tid.startsWith("tp-")) {
      if (tpDraft?.id !== tpSel) tpDraft = { id: tpSel };
      tpDraft[tid.slice(3)] = e.target.value;
      return;
    }
    if (e.target.id === "g-brief") { gsel.brief = e.target.value; return; }
    if (e.target.id === "c-q") {
      f.q = e.target.value;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => { filterReload().catch(() => {}); }, 350);
    }
  });
  el.addEventListener("change", async (e) => {
    if (e.target.dataset?.offFam) {
      const row = offDraft()[Number(e.target.closest("[data-off-row]")?.dataset.offRow)];
      if (row) row.families = e.target.checked ? [...new Set([...(row.families || []), e.target.dataset.offFam])] : (row.families || []).filter((k) => k !== e.target.dataset.offFam);
      return;
    }
    if (e.target.id === "st-type") {                 // content win shows link / views / why fields
      const win = winTypes().includes(e.target.value);
      el.querySelectorAll(".win-only").forEach((x) => { x.hidden = !win; });
      el.querySelector("#st-facts-l").textContent = win ? "Kịch bản / lời của video" : "Chuyện thật · ai, chuyện gì, nút thắt, câu nói đáng nhớ, kết quả";
    }
    if (e.target.dataset?.mtInto) {
      const into = e.target.value;
      if (!into) return;
      const mains = plan?.topics.find((x) => x.id === tpSel)?.main_topics || [];
      const src = mains.find((m) => m.id === e.target.dataset.mtInto);
      const dst = mains.find((m) => m.id === into);
      if (!src || !dst || !confirm(`Gộp “${src.name}” vào “${dst.name}”? Ý tưởng và kịch bản của main topic này chuyển sang “${dst.name}”.`)) { e.target.value = ""; return; }
      try { await api.contentPlanMainMerge(src.id, into); await loadPlan(); paint(); toast(`Đã gộp vào “${dst.name}”`); }
      catch (err) { toast(err.message, true); paint(); }
      return;
    }
    const khoChange = kho.onChange(e.target, el);
    if (khoChange === true) { paint(); return; }
    if (khoChange) return;
    if (e.target.id === "c-lang") { f.lang = e.target.value; onFilter(); }
    if (e.target.id === "c-topic") { f.topic = e.target.value; onFilter(); }
    if (e.target.id === "e-fam") {
      const sel = el.querySelector("#e-topic");
      if (sel) { const cur = sel.value; refillTopicSelect(sel, e.target.value, cur); }
    }
    if (e.target.id === "g-fam") {
      const sel = el.querySelector("#g-topic");
      if (sel) { const cur = sel.value; refillTopicSelect(sel, e.target.value, cur); }
      gsel.fam = e.target.value; gsel.topic = sel?.value || ""; gsel.main = "";
      const mainSel = el.querySelector("#g-main");
      if (mainSel) mainSel.innerHTML = mainSelectHtml(gsel.fam, gsel.topic, "");
      const warn = el.querySelector("#g-rules");
      if (warn) { const msg = rulesWarn(e.target.value); warn.hidden = !msg; warn.title = msg; }
    }
    if (e.target.id === "g-topic") {
      gsel.topic = e.target.value; gsel.main = "";
      const mainSel = el.querySelector("#g-main");
      if (mainSel) mainSel.innerHTML = mainSelectHtml(gsel.fam, gsel.topic, "");
    }
    // if (e.target.id === "g-main") gsel.main = e.target.value;
    if (e.target.id === "g-lang") gsel.lang = e.target.value;
    // if (e.target.id === "g-story") gsel.story = e.target.value;
    if (e.target.id === "g-sku") gsel.sku = e.target.value;
    if (e.target.id === "c-src") { f.source = e.target.value; onFilter(); }
    if (e.target.id === "g-team") { try { localStorage.setItem(GEN_TEAM_KEY, e.target.value); } catch { /* ignore */ } }
    if (e.target.id === "d-omni") voicePick = e.target.value;
    if (e.target.dataset?.vsel) voicePicks[e.target.dataset.vsel] = e.target.value;
    const up = e.target.dataset?.upload;
    if (up && e.target.files?.[0]) {
      const file = e.target.files[0];
      try { toast("Đang tải voice lên…"); await api.contentVoiceUpload(openId, { lang: up, filename: file.name, data: await fileB64(file) }); await reload(); toast("Đã lưu voice"); }
      catch (err) { toast(err.message, true); }
    }
  });
  el.addEventListener("submit", async (e) => {
    e.preventDefault();
    let hit = "";
    const btn = e.target.closest?.(".cc-kho") ? (e.submitter || e.target.querySelector("button[type=submit]")) : null;
    if (btn) btn.disabled = true;                       // bấm Lưu / Tạo hai lần không tạo hai bài
    try { hit = await kho.onSubmit(e.target); }
    catch (err) {
      toast(err.message, true);
      return;
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
    if (!hit) return;
    try {
      if (hit === "paint") { paint(); return; }
      if (hit === "reload") { await kho.load(); paint(); }
    } catch (err) { toast(err.message, true); }
  });
  el.addEventListener("click", async (e) => {
    const t = e.target.closest("button, [data-close]");
    if (!t) return;
    try {
      if (t.id === "claude-keys") { openClaudeKeys(); return; }
      if (t.dataset.tab) {
        tab = t.dataset.tab; storyEdit = null;
        if (tab === "topics") { paint(); loadPlan().then(paintTopics); return; }
        if (tab === "collect" || tab === "team") {
          paint();
          kho.load().then(paint).catch((err) => toast(err.message, true));
          return;
        }
        paint();
        return;
      }
      const khoHit = await kho.act(t, el);
      if (khoHit === "paint") { paint(); return; }
      if (khoHit === "stop") return;
      if (khoHit === "reload") { await kho.load(); paint(); return; }
      if (t.dataset.fam !== undefined && t.classList.contains("pill")) { f.family = t.dataset.fam; onFilter(); return; }
      if (t.hasAttribute("data-pend")) { f.pending = !f.pending; onFilter(); return; }
      if (t.dataset.page) {
        const take = data.take || PAGE;
        const next = pageSkip + Number(t.dataset.page) * take;
        pageSkip = Math.max(0, next);
        load().then(paint).catch((err) => toast(err.message, true));
        return;
      }
      if (t.dataset.cnt) { genCount = Math.max(1, Math.min(10, genCount + Number(t.dataset.cnt))); el.querySelector("#g-count").textContent = genCount; el.querySelector("#g-run").innerHTML = `${IC.pen}Viết ${genCount} bài`; return; }
      if (t.hasAttribute("data-rev-close")) { reviewOpen = false; paint(); return; }
      if (t.dataset.revStep) {
        const ids = reviewIds();
        let i = ids.indexOf(openId);
        if (i < 0) i = 0;
        i = Math.max(0, Math.min(ids.length - 1, i + Number(t.dataset.revStep)));
        openId = ids[i] || openId;
        paint();
        return;
      }
      if (t.dataset.open) {
        openId = t.dataset.open; editing = false;
        el.querySelectorAll(".ct-card").forEach((x) => x.classList.toggle("sel", x.dataset.open === openId));
        paintDetail();
        void ensureFull(openId).then((full) => { if (full && openId === full.id) paintDetail(); });
        return;
      }
      if (t.id === "bt-toggle") {
        btOpen = !btOpen;
        if (btOpen) {
          btInfo = await api.banTin();
          const live = (btInfo.runs || []).find((r) => r.status === "running");
          if (live) { btRun = live; btFollow(); }
        }
        paint(); return;
      }
      if (t.dataset.btRevise) {
        const id = t.dataset.btRevise;
        const note = el.querySelector(`#bt-note-${CSS.escape(id)}`)?.value || "";
        btRun = await api.banTinRevise(id, note);
        btOpen = true; reviewOpen = false;
        if (!btInfo) btInfo = await api.banTin().catch(() => null);   // the bar shows the configured length, not a guess
        btFollow(); paint(); toast("AI đang sửa lại bản tin · theo dõi ở thanh A1 · Bản tin"); return;
      }
      if (t.id === "bt-run") {
        const sec = Number(el.querySelector("#bt-sec")?.value) || undefined;
        btRun = await api.banTinRun({ hint: el.querySelector("#bt-hint")?.value || "", seconds: sec, crawl: el.querySelector("#bt-crawl")?.value !== "0" });
        btFollow(); paint(); return;
      }
      if (t.id === "new-manual") { openId = null; editing = true; reviewOpen = false; paintDetail(); return; }
      if (t.hasAttribute("data-cancel")) {
        if (contentSaving) return;
        editing = false; paintDetail(); return;
      }
      if (t.dataset.edit) { editing = true; reviewOpen = false; paint(); return; }
      if (t.dataset.save !== undefined) {
        if (contentSaving) return;
        const body = { title: el.querySelector("#e-title").value, family: el.querySelector("#e-fam").value, topic: el.querySelector("#e-topic").value,
          sku: el.querySelector("#e-sku").value, script: el.querySelector("#e-script").value, caption: el.querySelector("#e-cap").value,
          language: el.querySelector("#e-lang")?.value || "vi" };
        const isNew = !t.dataset.save;
        const saveBtn = t;
        const cancelBtn = saveBtn.closest(".dt-foot")?.querySelector("[data-cancel]");
        contentSaving = true;
        saveBtn.disabled = true;
        saveBtn.textContent = isNew ? "Đang thêm…" : "Đang lưu…";
        if (cancelBtn) cancelBtn.disabled = true;
        try {
          const saved = t.dataset.save ? await api.contentUpdate(t.dataset.save, body) : await api.contentCreate(body);
          showSavedInList(saved);
          toast(isNew ? "Đã thêm vào kho" : "Đã lưu kịch bản");
          void reload().catch(() => {});
        } catch (err) {
          toast(err.message || "Không lưu được kịch bản", true);
          saveBtn.disabled = false;
          saveBtn.textContent = isNew ? "Thêm vào kho" : "Lưu";
          if (cancelBtn) cancelBtn.disabled = false;
        } finally {
          contentSaving = false;
        }
        return;
      }
      if (t.dataset.delete) {
        if (contentDeleting) return;
        if (!confirmDelete(t)) return;
        const did = t.dataset.delete;
        const btn = t;
        const wasIcon = btn.classList.contains("icon");
        const label = wasIcon ? "" : btn.textContent;
        contentDeleting = did;
        btn.disabled = true;
        if (wasIcon) btn.setAttribute("aria-busy", "true");
        else btn.textContent = "Đang xoá…";
        try {
          await api.contentDelete(did);
          showDeletedFromList(did);
          toast("Đã xoá");
          void reload().catch(() => {});
        } catch (err) {
          toast(err.message || "Không xoá được", true);
          btn.disabled = false;
          if (wasIcon) btn.removeAttribute("aria-busy");
          else btn.textContent = label || "Bỏ";
        } finally {
          contentDeleting = null;
        }
        return;
      }
      if (t.dataset.fbSend || t.dataset.fbClear) {
        const id = t.dataset.fbSend || t.dataset.fbClear;
        const note = t.dataset.fbSend ? (t.closest(".ct-fb")?.querySelector("textarea")?.value || "").trim() : "";
        if (t.dataset.fbSend && !note) { toast("Ghi góp ý trước khi gửi", true); return; }
        t.disabled = true;
        await api.contentFeedback(id, note);
        await reload();
        toast(note ? "Đã trả bài về kèm góp ý" : "Đã rút góp ý");
        return;
      }
      if (t.dataset.vidHd) {
        t.disabled = true;
        await api.jobRenderHd(t.dataset.vidHd);
        if (openId) delete videoCache[openId];
        syncVideos();
        toast("Đang dựng HD trên cùng job");
        return;
      }
      if (t.dataset.approve) {
        const aid = t.dataset.approve;
        const left = pend(data.items.find((x) => x.id === aid)).length;
        if (left && !t.dataset.armed) {               // approving is allowed, but not by accident
          t.dataset.armed = "1";
          toast(`Bài còn ${left} chỗ chưa xác minh — bấm Duyệt lần nữa nếu vẫn duyệt`, true);
          setTimeout(() => { if (t.isConnected) delete t.dataset.armed; }, 4000);
          return;
        }
        const it = data.items.find((x) => x.id === aid);
        if (it?.flags?.length && !confirm(`Bài còn ${it.flags.length} cụm ngôn từ cần cảnh báo. Vẫn duyệt?`)) return;
        const done = await api.contentUpdate(aid, { status: "approved" });
        const nextDraft = reviewQueue.filter((id) => id !== aid).find((id) => {
          const it = data.items.find((x) => x.id === id);
          return it && it.status === "draft";
        });
        openId = nextDraft || aid;
        if (!nextDraft) reviewOpen = false;
        await reload();
        // bản tin tuyến Claude: server tự dựng video HD; video hiện ở mục "Video đã dựng" của bài khi job đã tạo
        const old = done?.retired;
        toast(old?.archived ? "Đã duyệt · bài cũ chuyển lưu trữ" : old ? `Đã duyệt · bài cũ để nguyên: ${old.why || ""}`
          : done?.auto_video ? "Đã duyệt · đang tự dựng video HD" : nextDraft ? "Đã duyệt · sang bài tiếp" : "Đã duyệt kịch bản");
        return;
      }
      if (t.dataset.voicePreview) {
        t.disabled = true; t.textContent = "Đang tạo…";
        const code = t.dataset.voicePreview;
        voicePick = el.querySelector("#d-omni")?.value || voicePick;
        const chosen = el.querySelector(`[data-vsel="${code}"]`)?.value || voicePicks[code] || ((data.voice || data.minimax)?.active ? "" : voicePick);
        try {
          const out = await api.contentVoicePreview(openId, code, chosen);
          voicePreview[openId] = { ...out, lang: code };
          paintDetail();
          toast("Đã tạo voice nghe thử");
        } catch (err) {
          toast(err.message || "Không tạo được voice", true);
          paintDetail();
        }
        return;
      }
      if (t.dataset.voice) {
        t.disabled = true; t.textContent = "Đang tạo…";
        const code = t.dataset.voice;
        voicePick = el.querySelector("#d-omni")?.value || voicePick;
        const chosen = el.querySelector(`[data-vsel="${code}"]`)?.value || voicePicks[code] || ((data.voice || data.minimax)?.active ? "" : voicePick);
        await api.contentVoice(openId, code, chosen); await reload(); toast("Đã tạo voice"); return;
      }
      if (t.dataset.job) {
        const sku = el.querySelector("#d-sku").value;
        t.disabled = true; t.textContent = "Đang dựng…";
        const job = await api.createJob({ content_id: t.dataset.job, sku, lang: el.querySelector("#d-lang")?.value || "vi", template_id: "auto", planner: (data.claude_available ?? ctx.boot?.claude_available) ? "claude" : "rules", render: true, preview: true });
        toast("Đã tạo video · đang dựng");
        // người dùng thường không vào màn Duyệt video: mở video đang dựng trong Studio
        if (contentOnly) location.href = `/studio?job=${encodeURIComponent(job.id)}`;
        else location.hash = `#/review/${job.id}`;
        return;
      }
      if (t.dataset.tpFilter) { tpFilter = t.dataset.tpFilter; paint(); return; }
      if (t.hasAttribute("data-off-add")) {
        offDraft().push({ domain: "", name: "", families: [], note: "" });
        officialOpen = true; paint();
        [...el.querySelectorAll('.tp-off [data-off="domain"]')].pop()?.focus();
        return;
      }
      if (t.dataset.offDel) { offDraft().splice(Number(t.dataset.offDel), 1); paint(); return; }
      if (t.hasAttribute("data-off-cancel")) { officialDraft = null; paint(); return; }
      if (t.hasAttribute("data-off-save")) {
        const rows = (officialDraft || []).filter((r) => String(r.domain || "").trim());
        t.disabled = true;
        try { officialSrc = (await api.contentOfficialSourcesSave(rows)).items || []; }
        catch (err) { t.disabled = false; throw err; }
        officialDraft = null; paint(); toast(`Đã lưu ${officialSrc.length} nguồn chính thống`);
        return;
      }
      if (t.dataset.tpItem) {
        const it = data.items.find((c) => c.id === t.dataset.tpItem) || (topicHist[tpSel] || []).find((c) => c.id === t.dataset.tpItem);
        tab = "scripts"; openId = t.dataset.tpItem; editing = false; reviewOpen = false;
        const live = it && data.topics.some((x) => topicName(x) === it.topic);
        f.family = ""; f.topic = live ? it.topic : ""; f.q = ""; f.source = ""; f.lang = "";
        paint(); return;
      }
      if (t.dataset.tpOpen) {
        const dirty = tpDraft && tpDraft.id !== t.dataset.tpOpen && Object.keys(tpDraft).length > 1;
        if (dirty && !confirm("Chủ đề đang sửa chưa lưu. Bỏ các thay đổi đó?")) return;
        if (tpDraft?.id !== t.dataset.tpOpen) tpDraft = null;
        tpSel = t.dataset.tpOpen; mtEdit = null; paint(); void loadTopicHist(tpSel); return;
      }
      if (t.hasAttribute("data-tp-retry")) { planError = ""; paint(); await loadPlan(); paint(); return; }
      if (t.hasAttribute("data-tp-save")) {
        const v = (id) => el.querySelector(id)?.value ?? "";
        const body = { name: v("#tp-name").trim() };
        if (v("#tp-fam")) body.family = v("#tp-fam");
        for (const k of Object.keys(plan?.direction_fields || {})) body[k] = v(`#tp-${k}`).trim();
        t.disabled = true;
        await api.contentPlanTopic(tpSel, body);
        tpDraft = null;
        await refreshTopics();
        toast("Đã lưu chủ đề");
        return;
      }
      if (t.dataset.tpStatus) {
        const body = { status: t.dataset.tpStatus };
        const fam = el.querySelector("#tp-fam")?.value;
        if (body.status === "active" && fam) body.family = fam;
        await api.contentPlanTopic(tpSel, body);
        await refreshTopics();
        toast(body.status === "archived" ? "Đã lưu trữ chủ đề · kịch bản cũ vẫn giữ nguyên" : "Đã dùng lại chủ đề");
        return;
      }
      if (t.dataset.tpSplit) {
        const cur = plan?.topics.find((x) => x.id === t.dataset.tpSplit);
        if (!cur || !confirm(`Tách “${cur.name}” thành chủ đề riêng cho ${tpFams(cur).join(", ")}? Kịch bản tự chuyển sang chủ đề của tuyến mình; định hướng hiện có được chép sang.`)) return;
        const res = await api.contentPlanSplit(cur.id);
        tpSel = res.topics?.[0]?.id || null; tpFilter = "live"; tpDraft = null; mtEdit = null;
        await refreshTopics();
        toast(`Đã tách thành ${res.topics?.length || 0} chủ đề theo tuyến`);
        return;
      }
      if (t.hasAttribute("data-mt-new")) { mtEdit = "new"; paint(); el.querySelector("#mt-name")?.focus(); return; }
      if (t.dataset.mtEdit) { mtEdit = t.dataset.mtEdit; paint(); el.querySelector("#mt-name")?.focus(); return; }
      if (t.hasAttribute("data-mt-cancel")) { mtEdit = null; paint(); return; }
      if (t.dataset.mtSave !== undefined) {
        const v = (id) => (el.querySelector(id)?.value || "").trim();
        const body = { name: v("#mt-name"), central_question: v("#mt-q"), description: v("#mt-desc") };
        if (body.name.length < 2) { toast("Tên main topic tối thiểu 2 ký tự", true); el.querySelector("#mt-name")?.focus(); return; }
        t.disabled = true;
        if (t.dataset.mtSave) await api.contentPlanMainUpdate(t.dataset.mtSave, body);
        else await api.contentPlanMainAdd(tpSel, body);
        mtEdit = null;
        await loadPlan(); paint();
        toast("Đã lưu main topic");
        return;
      }
      if (t.dataset.mtStatus) {
        await api.contentPlanMainUpdate(t.dataset.mt, { status: t.dataset.mtStatus });
        await loadPlan(); paint();
        toast(t.dataset.mtStatus === "archived" ? "Đã lưu trữ main topic" : "Đã dùng lại main topic");
        return;
      }
      if (t.id === "c-addtopic") {
        const n = el.querySelector("#c-newtopic").value.trim();
        const fam = el.querySelector("#c-newtopic-fam").value;
        const r = await api.topicAdd(n, fam);
        const made = (r.topics || []).find((x) => x.name === n && x.family === fam);
        if (made) { tpSel = made.id; tpDraft = null; mtEdit = null; }
        await refreshTopics();
        toast("Đã thêm chủ đề");
        return;
      }
      if (t.hasAttribute("data-st-new")) { storyEdit = "new"; paint(); return; }
      if (t.dataset.stEdit) { storyEdit = t.dataset.stEdit; paint(); return; }
      if (t.hasAttribute("data-st-cancel")) { storyEdit = null; paint(); return; }
      if (t.dataset.stSave !== undefined) {
        const v = (id) => el.querySelector(id)?.value || "";
        const body = { type: v("#st-type"), title: v("#st-title"), facts: v("#st-facts"), link: v("#st-link"), views: v("#st-views"), why: v("#st-why") };
        await api.storySave(t.dataset.stSave, body); storyEdit = null; await reload(); toast("Đã lưu"); return;
      }
      if (t.dataset.stFilter !== undefined) { stFilter = t.dataset.stFilter; paint(); return; }
      if (t.id === "tp-show") { const box = el.querySelector("#tp-new"); box.hidden = !box.hidden; if (!box.hidden) el.querySelector("#tp-label").focus(); return; }
      if (t.id === "tp-add") {
        const label = el.querySelector("#tp-label").value.trim();
        const before = new Set(Object.keys(data.storyTypes));
        const r = await api.storyTypeAdd(label);
        data.storyTypes = r.types;
        const added = Object.keys(r.types).find((k) => !before.has(k));
        const sel = el.querySelector("#st-type");
        sel.innerHTML = Object.entries(r.types).map(([k, val]) => `<option value="${esc(k)}" ${k === added ? "selected" : ""}>${esc(val)}</option>`).join("");
        el.querySelector("#tp-new").hidden = true; el.querySelector("#tp-label").value = "";
        toast(`Đã thêm loại "${label}"`); return;
      }
      if (t.dataset.tpDel) { const r = await api.storyTypeDelete(t.dataset.tpDel); data.storyTypes = r.types; toast("Đã xoá loại"); paint(); return;
      }
      if (t.dataset.stDel) {
        if (contentDeleting) return;
        if (!confirmDelete(t)) return;
        const btn = t;
        contentDeleting = t.dataset.stDel;
        btn.disabled = true;
        try {
          await api.storyDelete(t.dataset.stDel);
          storyEdit = null;
          await reload();
          toast("Đã xoá");
        } catch (err) {
          toast(err.message || "Không xoá được", true);
          btn.disabled = false;
        } finally {
          contentDeleting = null;
        }
        return;
      }
      if (t.id === "g-run") {
        if (generationTask?.id) return;
        // const reference = el.querySelector("#g-story").value;
        // const autoMaterial = reference === AUTO_MATERIAL;
        // const ownRef = reference.startsWith(OWN_REF) ? reference.slice(OWN_REF.length) : "";
        const body = { family: el.querySelector("#g-fam").value, topic: el.querySelector("#g-topic").value, sku: el.querySelector("#g-sku").value,
          brief: el.querySelector("#g-brief").value, count: genCount,
          story_id: "", auto_material: false, collect_id: "",
          // story_id: autoMaterial || ownRef ? "" : reference, auto_material: autoMaterial, collect_id: ownRef,
          team: el.querySelector("#g-team")?.value || "",
          research: true,                               // luôn nghiên cứu + tìm góc mới trước khi viết
          main_topic_id: "",   // ô Main topic trên thanh viết đã ẩn: AI tự chọn
          // main_topic_id: el.querySelector("#g-main")?.value || "",
          language: el.querySelector("#g-lang")?.value || "vi" };
        t.disabled = true; t.textContent = "Đang khởi tạo lượt viết…";
        const requestId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
        const started = await api.contentGenerateStart({ ...body, request_id: requestId });
        setGenerationTask({ id: started.id, count: body.count, completed: started.completed || 0 });
        paint();
        void pollGeneration();
        return;
      }
    } catch (err) {
      toast(err.message, true);
      paint();
    }
  });
  const onKey = (e) => {
    if (!el.getClientRects().length) return;
    if (e.key === "Escape" && reviewOpen) { reviewOpen = false; paint(); return; }
    if (e.key === "Escape" && editing) { editing = false; paintDetail(); }
  };
  document.addEventListener("keydown", onKey);
  kho.load().then(() => {
    if (tab === "collect" || tab === "team") { paint(); return; }
    // const sel = el.querySelector("#g-story");             // thanh viết đang mở: chỉ thêm nhóm "Bài của tôi", không vẽ lại
    // if (sel && !sel.querySelector("[data-own-refs]")) sel.insertAdjacentHTML("beforeend", ownRefsGroup());
  }).catch(() => {});
  ctx.setShow?.(() => {
    if (kho.consumeDraft()) { tab = "collect"; kho.load().then(paint).catch(() => paint()); return; }
    if (tab === "collect" || tab === "team") { kho.load().then(paint).catch(() => {}); return; }
    if (tab === "topics") { refreshTopics().catch(() => {}); return; }
    if (!editing) reload();
  });
  ctx.setCleanup(() => { disposed = true; clearTimeout(btTimer); document.removeEventListener("keydown", onKey); });
}
