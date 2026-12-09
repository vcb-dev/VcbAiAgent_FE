// Kho content: kịch bản (A1–A5 × chủ đề, AI viết hàng loạt, voice), chất liệu thật cho AI kể, chủ đề.
// Layout: list on the left, the selected script's detail on the right (no drawers).
import { api, esc, media, toast, topicName, topicsForFamily } from "./admin-api.js";
import * as kho from "./content-kho.js";
import * as DR from "./date-range.js";
import { t } from "../i18n.js";

const f = { family: "", lang: "", topic: "", q: "", source: "", pending: false, dr: DR.load("content", "all") };
const COUNTRY_FALLBACK = { vi: "Việt Nam", en: "Anh · Mỹ", ja: "Nhật Bản", th: "Thái Lan", id: "Indonesia", zh: "Đài Loan", es: "Tây Ban Nha" };
const countriesOf = () => data?.countries || COUNTRY_FALLBACK;
const itemLang = (c) => (c?.language && countriesOf()[c.language] ? c.language : "vi");
const ROLE = { HOOK: "HOOK", HUYK: "HUYK", NOI_DUNG: "NỘI DUNG", CHE_TAC: "KỂ", MONTAGE: "MONTAGE", HOAN_THIEN: "HOÀN THIỆN", CHIA_DOI: "CHIA ĐÔI", OUTRO: "OUTRO" };
const SRC = { ai: "AI viết", manual: "Viết tay", sample: "Mẫu" };
const AUTO_MATERIAL = "__auto_material__";   // "Tự chọn chất liệu": AI picks real material, never a content win
const PHAN = { hook: "HOOK · HUYK", gia: "GIÁ", nguyen_nhan: "VÌ SAO", vi_du: "VÍ DỤ", chot: "CHỐT · HUYK" };   // A1 bản tin parts
let data = null;
let tab = "scripts";
let contentOnly = false;
let openId = null;
let editing = false;            // true = editor in the side panel (new when openId is null)
let storyEdit = null;           // story id, "new" or null
let stFilter = "";              // Content win tab: filter by type
let voicePick = "";
const voicePicks = {};             // language -> chosen HuyK voice id (Cartesia / MiniMax)
let genCount = 5;
let reviewQueue = [];              // ids from the last "Viết n bài"
let reviewOpen = false;            // reading modal so new drafts are reviewed before hunting the grid
let btOpen = false;                // A1 · Bản tin bar shown
let btInfo = null;                 // GET /api/a1-ban-tin (recent news, models, seconds)
let btRun = null;                  // the run being followed
let btTimer = null;

const IC = {
  mic: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/></svg>',
  film: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/></svg>',
  pen: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z"/></svg>',
  trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  play: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4-2.5z"/></svg>',
};
const famTag = (fam) => fam ? `<span class="fam ${esc(fam)}">${esc(fam)}</span>` : `<span class="chip muted small">Mọi tuyến</span>`;

function topicSelectHtml(fam, selected) {
  const opts = topicsForFamily(data.topics, fam);
  if (!opts.length) return '<option value="">— Chưa có chủ đề cho tuyến này —</option>';
  return opts.map((t) => {
    const n = topicName(t);
    return `<option ${n === selected ? "selected" : ""}>${esc(n)}</option>`;
  }).join("");
}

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

function filtered() {
  const q = f.q.trim().toLowerCase();
  return data.items.filter((c) => c.status !== "archived" && (!f.family || c.family === f.family) && (!f.lang || itemLang(c) === f.lang)
    && (!f.pending || pend(c).length)
    && (!f.topic || c.topic === f.topic) && (!f.source || c.source === f.source) && DR.inRange(c.created_at, DR.resolve(f.dr))
    && (!q || `${c.title} ${c.script} ${c.sku}`.toLowerCase().includes(q)));
}

function header() {
  const t = (k, label) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${label}</button>`;
  const mine = `${t("collect", "Kho sưu tầm")}${t("team", "Kho team")}`;
  if (contentOnly || !data) {
    return `<header class="ph-bar"><h1>Kho content</h1><div class="seg" role="tablist" aria-label="Mục">${mine}</div><div class="sp"></div></header>`;
  }
  const n = data.items.filter((c) => c.status !== "archived").length;
  return `<header class="ph-bar"><h1>Kho content</h1>
    <div class="seg" role="tablist" aria-label="Mục">${t("scripts", `Kịch bản · ${n}`)}${t("stories", `Content win · ${data.stories.length}`)}${t("topics", `Chủ đề · ${data.topics.length}`)}${mine}</div>
    <div class="sp"></div>
    ${tab === "scripts" ? `<label class="search" style="width:260px">${IC.search}<span class="sr">Tìm kịch bản</span><input id="c-q" type="search" placeholder="Tìm kịch bản" value="${esc(f.q)}"></label>
      <button class="btn${btOpen ? " pri" : ""}" type="button" id="bt-toggle" aria-pressed="${btOpen}" title="Cào tin vàng, trang sức hôm nay rồi AI viết bản tin A1, máy kiểm và chấm PAAST">A1 · Bản tin</button>
      <button class="btn" type="button" id="new-manual">+ Viết tay</button>` : ""}
    ${tab === "stories" ? '<button class="btn" type="button" data-st-new>+ Thêm content win</button>' : ""}
  </header>`;
}

function genbar() {
  const fam = (k) => `<option value="${k}" ${k === "A4" ? "selected" : ""}>${k}</option>`;
  const countries = countriesOf();
  const winType = data.storyWin || "content_win";
  const wins = data.stories.filter((s) => s.type === winType);
  const material = data.stories.filter((s) => s.type !== winType);
  const group = (label, entries) => entries.length ? `<optgroup label="${esc(t(label))}">
    ${entries.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join("")}</optgroup>` : "";
  return `<section class="box genbar" aria-label="AI viết hàng loạt">
    <label>Nước<select id="g-lang" style="min-width:120px">${Object.entries(countries).map(([k, v]) => `<option value="${esc(k)}" ${k === "vi" ? "selected" : ""}>${esc(k.toUpperCase())} · ${esc(v)}</option>`).join("")}</select></label>
    <label>Tuyến<select id="g-fam" style="min-width:76px">${Object.keys(data.families).map(fam).join("")}</select></label>
    <label>Chủ đề<select id="g-topic" style="min-width:200px">${topicSelectHtml("A4", defaultTopicForFam("A4"))}</select></label>
    <label>Tham khảo (tuỳ chọn)<select id="g-story" style="width:clamp(190px,22vw,230px)">
      <option value="">Không dùng tham khảo</option>
      ${material.length ? `<option value="${AUTO_MATERIAL}">Tự chọn chất liệu</option>` : ""}
      ${group("Content win", wins)}${group("Chất liệu thật", material)}
    </select></label>
    <label>Sản phẩm<select id="g-sku" style="min-width:130px"><option value="">Không gắn</option>${(data.products || []).map((p) => `<option value="${esc(p.sku)}">${esc(p.sku)}</option>`).join("")}</select></label>
    <div><span class="f">Số bài</span><div class="stepper" role="group" aria-label="Số bài"><button type="button" data-cnt="-1" aria-label="Bớt">−</button><span id="g-count">${genCount}</span><button type="button" data-cnt="1" aria-label="Thêm">+</button></div></div>
    <label style="flex:1;min-width:180px">Ý tưởng thêm<input id="g-brief" type="text" placeholder="tuỳ chọn"></label>
    ${data.ai_available ? "" : '<span class="chip bad">Chưa có khoá AI</span>'}
    <button id="g-run" class="btn pri lg" type="button" ${data.ai_available ? "" : "disabled"}>${IC.pen}Viết ${genCount} bài</button>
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
    <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
      <textarea id="bt-note-${esc(c.id)}" class="in" rows="2" maxlength="1500" placeholder="Ghi chú cho AI (tuỳ chọn), vd: bỏ câu nhắc Reuters, nói rõ giá bạc lúc mấy giờ"></textarea>
      <button class="btn" type="button" data-bt-revise="${esc(c.id)}" ${btRun?.status === "running" ? "disabled" : ""} title="AI sửa theo các góp ý ở trên và ghi chú của bạn; chỉ giữ bản mới nếu tốt hơn">${IC.pen}AI sửa lại</button>
    </div>
  </details>`;
}

function card(c) {
  const voices = Object.keys(c.voices || {});
  const v = c.voices?.[c.language || "vi"];
  const lang = itemLang(c);
  return `<button type="button" class="ct-card${openId === c.id ? " sel" : ""}" data-open="${esc(c.id)}">
    <span style="display:flex;align-items:center;gap:8px;width:100%">${famTag(c.family)}<span class="chip mono" title="${esc(countriesOf()[lang] || lang)}">${esc(lang.toUpperCase())}</span><span class="muted small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.topic)}</span>
      <span style="flex:1"></span>${pend(c).length ? `<span class="chip bad" title="${PEND_TIP}">Cần xác minh · ${pend(c).length}</span>` : ""}<span class="dot ${c.status === "draft" ? "warn" : "ok"}" title="${c.status === "draft" ? "Nháp" : "Đã duyệt"}"></span></span>
    <span class="ttl">${esc(c.title)}</span>
    <span class="ex">${esc(c.script)}</span>
    <span class="ft"><span>${IC.mic}${v ? `${Math.round(v.duration || 0)}s` : voices.length ? voices.map((l) => l.toUpperCase()).join(" ") : "—"}</span>
      <span>${IC.film}${c.used_in_jobs || 0} video</span><span>${esc(SRC[c.source] || c.source)}</span></span>
  </button>`;
}

function filters() {
  const live = data.items.filter((c) => c.status !== "archived");
  const by = {};
  live.forEach((c) => { by[c.family] = (by[c.family] || 0) + 1; });
  const byLang = {};
  live.forEach((c) => { const k = itemLang(c); byLang[k] = (byLang[k] || 0) + 1; });
  const total = live.length;
  const pill = (k, label, n) => `<button type="button" class="pill" data-fam="${k}" aria-pressed="${f.family === k}">${label}<span class="n">${n}</span></button>`;
  const nPend = live.filter((c) => pend(c).length).length;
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
    <div class="dt-foot"><div style="display:flex;gap:8px"><button class="btn" type="button" data-cancel style="flex:1">Huỷ</button>
      <button class="btn pri" type="button" data-save="${isNew ? "" : esc(c.id)}" style="flex:2">${isNew ? "Thêm vào kho" : "Lưu"}</button></div></div>`;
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
          <span class="muted small">${esc(c.topic)}</span>
          ${draft ? '<span class="chip warn">Nháp</span>' : '<span class="chip ok">Đã duyệt</span>'}</div>
        <h2 id="ct-rev-title">${esc(c.title)}</h2>
        ${pendBox(c)}
        ${btBox(c)}
        ${draft ? readScript(c) : `<div class="read-script">${(c.script || "").split(/\n+/).filter(Boolean).map((l) => `<p>${hl(l, c)}</p>`).join("")}</div>`}
        ${c.caption ? `<details><summary class="small muted">Caption</summary><div class="small" style="white-space:pre-line;margin-top:6px">${esc(c.caption)}</div></details>` : ""}
      </div>
      <footer class="ct-rev-f">
        <button class="btn" type="button" data-rev-step="-1" ${i === 0 ? "disabled" : ""}>Trước</button>
        <button class="btn" type="button" data-rev-step="1" ${i >= ids.length - 1 ? "disabled" : ""}>Tiếp</button>
        <span class="sp"></span>
        ${draft ? `<button class="btn" type="button" data-delete="${esc(c.id)}">Bỏ</button>
          <button class="btn" type="button" data-edit="${esc(c.id)}">Sửa</button>
          <button class="btn pri" type="button" data-approve="${esc(c.id)}">Duyệt</button>`
          : `<button class="btn pri" type="button" data-rev-close>Đóng</button>`}
      </footer>
    </div>
  </div>`;
}

function reviewDetail(c) {
  const lang = itemLang(c);
  return `<div class="dt-head"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${famTag(c.family)}<span class="chip mono">${esc(lang.toUpperCase())}</span>
      <span class="muted small">${esc(c.topic)}</span><span class="chip warn">Nháp · đọc rồi duyệt</span></span>
    <h2>${esc(c.title)}</h2></div>
    <div class="dt-body">
      <p class="muted small" style="margin:0">Đọc hết bài. Ấn Duyệt mới chia công đoạn, voice và tạo video.</p>
      ${pendBox(c)}
      ${btBox(c)}
      ${readScript(c)}
      ${c.caption ? `<details><summary class="small muted">Caption</summary><div class="small" style="white-space:pre-line;margin-top:6px">${esc(c.caption)}</div></details>` : ""}
    </div>
    <div class="dt-foot">
      <div style="display:flex;gap:8px">
        <button class="btn" type="button" data-delete="${esc(c.id)}" style="flex:1">Bỏ</button>
        <button class="btn" type="button" data-edit="${esc(c.id)}">Sửa</button>
        <button class="btn pri" type="button" data-approve="${esc(c.id)}" style="flex:2">Duyệt</button>
      </div>
    </div>`;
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
  return `<div class="dt-head"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${famTag(c.family)}<span class="muted small">${esc(c.topic)}</span>
      ${c.kind ? `<span class="chip">dùng chung · ${esc(c.kind)}</span>` : ""}${c.status === "draft" ? '<span class="chip warn">Nháp</span>' : '<span class="chip ok">Đã duyệt</span>'}</span>
    <h2>${esc(c.title)}</h2></div>
    <div class="dt-body">
      ${pendBox(c)}
      ${btBox(c)}
      <div>${lines}</div>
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
        ${c.status === "draft" ? `<button class="btn" type="button" data-approve="${esc(c.id)}" style="flex:1">Duyệt</button>` : ""}
        <button class="btn icon" type="button" data-edit="${esc(c.id)}" aria-label="Sửa">${IC.pen}</button>
        <button class="btn icon danger" type="button" data-delete="${esc(c.id)}" aria-label="Xoá">${IC.trash}</button>
        <a class="btn pri" href="/?content=${encodeURIComponent(c.id)}" style="flex:2">${IC.play}Mở trong Studio</a></div>
    </div>`;
}

function scriptsView() {
  const list = filtered();
  return `<div class="split">
    <section class="list">${btBar()}${genbar()}${filters()}
      <div class="ct-grid">${list.length ? list.map(card).join("") : '<div class="empty">Chưa có kịch bản phù hợp.</div>'}</div></section>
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
        <span style="display:flex;gap:6px;align-items:center"><span class="chip ${wins.includes(s.type) ? "ok" : ""}">${esc((data.storyTypes[s.type] || s.type).split(" · ")[0])}</span>${s.views ? `<span class="small muted">${esc(s.views)}</span>` : ""}</span><span class="ttl">${esc(s.title)}</span>
        <span class="ex" style="-webkit-line-clamp:4">${esc(s.facts)}</span></button>`).join("")}</div>`
        : `<div class="empty">${stFilter === WIN ? "Chưa có content win. Bấm \"+ Thêm content win\" và dán kịch bản / lời của video đã chạy tốt."
          : wins.includes(stFilter) ? "Chưa có bản tin win. Bấm \"+ Thêm content win\" và dán lời của bản tin đã chạy tốt (kênh mình hoặc kênh khác) — AI viết bản tin học cách mở, nhịp, góc kể, không chép số liệu." : "Chưa có mục nào."}</div>`}</section>
    <aside class="side-r" aria-label="Sửa content win / chất liệu">${ed ? `<div class="dt-head"><span class="eyebrow">${storyEdit === "new" ? "Thêm mới" : "Sửa"}</span></div>
      <div class="dt-body">
        <div><label class="f" for="st-type">Loại</label>
          <div style="display:flex;gap:6px"><select id="st-type" class="in" style="flex:1">${Object.entries(data.storyTypes).map(([k, v]) => `<option value="${esc(k)}" ${k === ed.type ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>
            <button class="btn" type="button" id="tp-show" title="Thêm loại mới">+ Loại</button>
            ${custom(ed.type) ? `<button class="btn icon danger" type="button" data-tp-del="${esc(ed.type)}" title="Xoá loại tự thêm" aria-label="Xoá loại">${IC.trash}</button>` : ""}</div>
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

function topicsView() {
  const count = (t) => data.items.filter((c) => c.status !== "archived" && c.topic === topicName(t)
    && (!t.family || c.family === t.family)).length;
  const famOpts = Object.keys(data.families).map((k) => `<option value="${k}" ${k === "A4" ? "selected" : ""}>${k}</option>`).join("");
  return `<div class="page"><section class="box" style="max-width:720px">
    ${data.topics.map((t) => `<div class="krow" style="padding:12px 16px"><span style="display:flex;align-items:center;gap:8px;flex:1">${famTag(t.family)}<span style="font-weight:500">${esc(topicName(t))}</span></span><span class="muted small">${count(t)} kịch bản</span>
      <button class="btn sm danger" type="button" data-tdel="${esc(topicName(t))}" data-tfam="${esc(t.family || "")}">Xoá</button></div>`).join("")}
    <div style="display:flex;gap:8px;flex-wrap:wrap;padding:14px 16px;align-items:center">
      <select id="c-newtopic-fam" class="in" style="width:auto;min-height:36px" aria-label="Tuyến">${famOpts}</select>
      <input id="c-newtopic" class="in" style="flex:1;min-width:160px" placeholder="Tên chủ đề mới">
      <button class="btn pri" id="c-addtopic" type="button">Thêm</button></div>
  </section></div>`;
}

const fileB64 = (file) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(file); });

const CACHE_KEY = "vcb-cache-content-v1";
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
  if (contentOnly && tab !== "collect" && tab !== "team") tab = "collect";
  if (kho.consumeDraft()) tab = "collect";
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;min-height:100vh";
  view.replaceChildren(el);
  DR.wire(el, (_, r) => { f.dr = r; paint(); });
  const paint = () => {
    if (tab === "collect" || tab === "team") {
      el.innerHTML = header() + kho.view(tab);
      return;
    }
    if (!data) return;
    el.innerHTML = header() + (tab === "scripts" ? scriptsView() : tab === "stories" ? storiesView() : topicsView());
    if (reviewOpen) el.querySelector(".ct-rev-dlg")?.focus();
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
    const [cRes, stRes] = await Promise.allSettled([api.content(), api.stories()]);
    if (cRes.status !== "fulfilled") throw cRes.reason;
    const c = cRes.value;
    const st = stRes.status === "fulfilled" ? stRes.value : { items: data?.stories || [], types: data?.storyTypes || {}, win: data?.storyWin || "content_win" };
    applyLoaded(c, st);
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
      if (!el.isConnected || editing || storyEdit || reviewOpen) return;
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
  const reload = async () => { await load(); paint(); ctx.refreshBadges(); };
  // A1 · Bản tin: poll the background run, repaint only its status line, open the script when it lands
  const btFollow = () => {
    clearInterval(btTimer);
    btTimer = setInterval(async () => {
      if (!btRun || !el.isConnected) { clearInterval(btTimer); return; }
      try { btRun = await api.banTinStatus(btRun.id); } catch { return; }
      const box = el.querySelector("#bt-status");
      if (box) box.innerHTML = btStatusLine();
      if (btRun.status === "running") return;
      clearInterval(btTimer);
      if (btRun.status === "error") { toast(`Bản tin lỗi: ${btRun.error}`, true); paint(); return; }
      await reload();
      if (btRun.item_id && data.items.some((x) => x.id === btRun.item_id)) {
        reviewQueue = [btRun.item_id]; openId = btRun.item_id; reviewOpen = true; editing = false; f.family = "";
      }
      paint();
      toast(btRun.approved ? "Bản tin đạt đủ điều kiện · đã tự duyệt" : "Bản tin đã vào nháp · đọc rồi duyệt");
    }, 3000);
  };
  if (btRun?.status === "running") btFollow();     // back on this screen while a run is still going
  const paintDetail = () => { const d = el.querySelector("#detail"); if (d) d.innerHTML = detail(openId ? data.items.find((c) => c.id === openId) : null); };
  const confirmDelete = (btn) => {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = "1"; btn.title = "Bấm lần nữa để xoá"; btn.classList.add("pri");
    toast("Bấm lần nữa để xoá");
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove("pri"); } }, 4000);
    return false;
  };

  el.addEventListener("input", (e) => {
    if (e.target.id === "c-q") {
      f.q = e.target.value; const pos = e.target.selectionStart; paint();
      const q = el.querySelector("#c-q"); q.focus(); q.setSelectionRange(pos, pos);
    }
  });
  el.addEventListener("change", async (e) => {
    if (e.target.id === "st-type") {                 // content win shows link / views / why fields
      const win = winTypes().includes(e.target.value);
      el.querySelectorAll(".win-only").forEach((x) => { x.hidden = !win; });
      el.querySelector("#st-facts-l").textContent = win ? "Kịch bản / lời của video" : "Chuyện thật · ai, chuyện gì, nút thắt, câu nói đáng nhớ, kết quả";
    }
    if (kho.onChange(e.target)) { paint(); return; }
    if (e.target.id === "c-lang") { f.lang = e.target.value; paint(); }
    if (e.target.id === "c-topic") { f.topic = e.target.value; paint(); }
    if (e.target.id === "e-fam") {
      const sel = el.querySelector("#e-topic");
      if (sel) { const cur = sel.value; refillTopicSelect(sel, e.target.value, cur); }
    }
    if (e.target.id === "g-fam") {
      const sel = el.querySelector("#g-topic");
      if (sel) { const cur = sel.value; refillTopicSelect(sel, e.target.value, cur); }
    }
    if (e.target.id === "c-src") { f.source = e.target.value; paint(); }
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
    try { hit = await kho.onSubmit(e.target); }
    catch (err) {
      toast(err.message, true);
      if (e.target?.id === "cc-topic-form" || e.target?.id === "cc-form") {
        try { await kho.load(); paint(); } catch { /* giữ thông báo lỗi */ }
      }
      return;
    }
    if (!hit) return;
    try {
      if (hit === "paint") {
        paint();
        if (e.target?.id === "cc-topic-form") el.querySelector("#cc-topic-name")?.focus();
        const job = kho.takeTopicJob();
        job?.done?.then((saved) => {
          if (!saved?.id || saved.id === job.id || !el.isConnected) return;
          const btn = el.querySelector(`[data-cc-topic="${CSS.escape(job.id)}"]`);
          if (btn) btn.dataset.ccTopic = saved.id;
        }).catch((err) => {
          toast(err.message, true);
          if (!el.isConnected) return;
          paint();
          el.querySelector("#cc-topic-name")?.focus();
        });
        return;
      }
      if (hit === "reload") { await kho.load(); paint(); }
    } catch (err) { toast(err.message, true); }
  });
  el.addEventListener("click", async (e) => {
    const t = e.target.closest("button, [data-close]");
    if (!t) return;
    try {
      if (t.dataset.tab) {
        tab = t.dataset.tab; storyEdit = null;
        if (tab === "collect" || tab === "team") {
          paint();
          kho.load().then(paint).catch((err) => toast(err.message, true));
          return;
        }
        paint();
        return;
      }
      const khoHit = await kho.act(t, el);
      if (khoHit === "paint" || khoHit === "stop") {
        if (khoHit === "paint") {
          paint();
          if (t.dataset.ccTopicEdit) el.querySelector(`[data-cc-rename="${CSS.escape(t.dataset.ccTopicEdit)}"] input`)?.focus();
          kho.takeTopicJob()?.done?.catch((err) => {
            toast(err.message, true);
            if (!el.isConnected) return;
            paint();
          });
        }
        return;
      }
      if (khoHit === "reload") { await kho.load(); paint(); return; }
      if (t.dataset.fam !== undefined && t.classList.contains("pill")) { f.family = t.dataset.fam; paint(); return; }
      if (t.hasAttribute("data-pend")) { f.pending = !f.pending; paint(); return; }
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
      if (t.dataset.open) { openId = t.dataset.open; editing = false; el.querySelectorAll(".ct-card").forEach((x) => x.classList.toggle("sel", x.dataset.open === openId)); paintDetail(); return; }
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
      if (t.hasAttribute("data-cancel")) { editing = false; paintDetail(); return; }
      if (t.dataset.edit) { editing = true; reviewOpen = false; paint(); return; }
      if (t.dataset.save !== undefined) {
        const body = { title: el.querySelector("#e-title").value, family: el.querySelector("#e-fam").value, topic: el.querySelector("#e-topic").value,
          sku: el.querySelector("#e-sku").value, script: el.querySelector("#e-script").value, caption: el.querySelector("#e-cap").value,
          language: el.querySelector("#e-lang")?.value || "vi" };
        const saved = t.dataset.save ? await api.contentUpdate(t.dataset.save, body) : await api.contentCreate(body);
        openId = saved.id; editing = false; await reload(); toast("Đã lưu kịch bản"); return;
      }
      if (t.dataset.delete) {
        if (!confirmDelete(t)) return;
        const did = t.dataset.delete;
        await api.contentDelete(did);
        reviewQueue = reviewQueue.filter((id) => id !== did);
        const next = reviewIds()[0] || null;
        openId = next;
        if (!next) reviewOpen = false;
        await reload();
        toast("Đã xoá");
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
        await api.contentUpdate(aid, { status: "approved" });
        const nextDraft = reviewQueue.filter((id) => id !== aid).find((id) => {
          const it = data.items.find((x) => x.id === id);
          return it && it.status === "draft";
        });
        openId = nextDraft || aid;
        if (!nextDraft) reviewOpen = false;
        await reload();
        toast(nextDraft ? "Đã duyệt · sang bài tiếp" : "Đã duyệt kịch bản");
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
        toast("Đã tạo video · đang dựng"); location.hash = `#/review/${job.id}`; return;
      }
      if (t.id === "c-addtopic") {
        const n = el.querySelector("#c-newtopic").value;
        const fam = el.querySelector("#c-newtopic-fam").value;
        await api.topicAdd(n, fam);
        await reload();
        toast("Đã thêm chủ đề");
        return;
      }
      if (t.dataset.tdel) {
        if (!confirmDelete(t)) return;
        await api.topicDelete(t.dataset.tdel, t.dataset.tfam || undefined);
        await reload();
        toast("Đã xoá chủ đề");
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
      if (t.dataset.stDel) { if (!confirmDelete(t)) return; await api.storyDelete(t.dataset.stDel); storyEdit = null; await reload(); toast("Đã xoá"); return; }
      if (t.id === "g-run") {
        const reference = el.querySelector("#g-story").value;
        const autoMaterial = reference === AUTO_MATERIAL;
        const body = { family: el.querySelector("#g-fam").value, topic: el.querySelector("#g-topic").value, sku: el.querySelector("#g-sku").value,
          brief: el.querySelector("#g-brief").value, count: genCount,
          story_id: autoMaterial ? "" : reference, auto_material: autoMaterial,
          language: el.querySelector("#g-lang")?.value || "vi" };
        t.disabled = true; t.textContent = `Đang viết ${body.count} bài…`;
        const t0 = Date.now();
        const out = await api.contentGenerate(body);
        reviewQueue = (out.items || []).map((x) => x.id);
        openId = reviewQueue[0] || null;
        reviewOpen = reviewQueue.length > 0;
        editing = false; f.family = ""; await reload();
        toast(`Đã viết ${out.items.length} bài nháp · duyệt trên cửa sổ vừa mở${out.errors?.length ? ` · ${out.errors.length} bài lỗi` : ""}`, !!out.errors?.length); return;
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
  kho.load().then(() => { if (tab === "collect" || tab === "team") paint(); }).catch(() => {});
  ctx.setShow?.(() => {
    if (kho.consumeDraft()) { tab = "collect"; kho.load().then(paint).catch(() => paint()); return; }
    if (tab === "collect" || tab === "team") { kho.load().then(paint).catch(() => {}); return; }
    if (!editing) reload();
  });
  ctx.setCleanup(() => { document.removeEventListener("keydown", onKey); clearInterval(btTimer); });
}
