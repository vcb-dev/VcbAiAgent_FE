// Studio · Kịch bản tab, voice-first: ① pick a script from Kho content (or type) → ② make / pick the voice and
// listen → ③ choose the product footage set → build. The footage is cut to the voice's real length.
import { api } from "./api-client.js";
import { combo } from "./combo.js";
import { actions, store, toast } from "./editor-store.js";
import { esc, media } from "./format-helpers.js";

const FAM = { A1: "A1 · Mass traffic", A2: "A2 · Kiến thức", A3: "A3 · Niềm tin", A4: "A4 · Chế tác", A5: "A5 · Hero" };
const st = { items: [], omni: null, hv: null, langs: {}, content: null, voice: null, scriptAtVoice: "", fam: "", lang: "vi", trSeq: 0, a4: null, huyk: [],
  signal: null, a2: { kho: true, vcbi: true, web: true, ai: true }, a2status: null,
  a2free: localStorage.getItem("vcb.a2free") === "1", a2heygen: localStorage.getItem("vcb.a2heygen") !== "0" };
// Tuyến A2: chọn content A2 là dựng được, không chọn template. Mỗi cảnh tự lấy hình khớp câu thoại theo thứ tự nguồn
// bên dưới (Kho trước; thiếu mới tìm web + VCBI). Ảnh AI bật sẵn nhưng chỉ lấp cảnh không còn hình thật nào (không cho
// cảnh Chứng minh); cảnh vẫn trống thì HuyK nói câu đó — không để thẻ trống.
const A2_SRC = { kho: "Kho ảnh / video (theo chủ đề, main topic, tên thư mục / file)", web: "Nguồn web (bảo tàng, báo, Wikimedia…)",
  vcbi: "VCBI · video MXH đã cào", ai: "Ảnh AI lấp cảnh còn thiếu" };
// Dựng không gọi AI (như A4 ghép theo thư mục): chỉ giọng đọc tốn tiền. Hình theo tên Kho khớp câu thoại, web miễn phí
// chấm theo tiêu đề; VCBI (phí TikHub) và ảnh AI tắt.
const A2_PAID = ["vcbi", "ai"];
// HuyK HeyGen ngồi trước màn hình (12/12/2026): cảnh HuyK nói dùng HuyK HeyGen nhép đúng giọng (gọi như A1), sau lưng là
// màn hình chiếu hình minh hoạ của video. Tính phí HeyGen theo giây, độc lập với "Dựng không gọi AI".
const isA2Line = () => st.content?.family === "A2";
const a2HeygenOn = () => st.a2heygen && st.a2status?.heygen?.enabled !== false;
function a2HeygenBox() {
  const hg = st.a2status?.heygen;
  const off = hg && !hg.enabled;
  return `<label class="aiw-chk a2-src"><input type="checkbox" data-a2heygen ${a2HeygenOn() ? "checked" : ""} ${off ? "disabled" : ""}>
      <b>HuyK HeyGen ngồi trước màn hình</b>
      <span class="muted">· ${off ? "chưa có khoá HEYGEN_API_KEY — cảnh HuyK dùng clip quay sẵn"
        : `cảnh HuyK nói: HuyK nhép đúng giọng, sau lưng là màn hình chiếu hình minh hoạ của video; tính phí HeyGen, tối đa
        ${hg?.max_s ?? 50} giây / video, mỗi lần HuyK lên hình ≤ ${hg?.each_s ?? 8} giây. Tắt = dùng clip HuyK quay sẵn`}</span></label>`;
}
// Cùng tên nước và thứ tự với ô Nước ở Kho content
const LANG_NAMES = { vi: "VI · Việt Nam", en: "EN · Anh · Mỹ", ja: "JA · Nhật Bản", th: "TH · Thái Lan", id: "ID · Indonesia", zh: "ZH · Đài Loan", es: "ES · Tây Ban Nha", ms: "MS · Malaysia" };
// HuyK's online voice (Cartesia, MiniMax as backup): /api/voice/status → `voice`; `minimax` is the old name of it.
const hvOf = (vs) => vs?.voice || vs?.minimax || null;
const engineLabel = () => st.hv?.label || "Cartesia";
const $ = (id) => document.getElementById(id);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

const stepHead = (n, label, extra = "") => `<div class="step-head"><span class="step-n">${n}</span><span class="eyebrow">${label}</span><span class="spacer"></span>${extra}</div>`;

export function scriptForm(boot) {
  return `<div class="step-card">${stepHead(1, "Kịch bản", '<span id="content-fam"></span>')}
      <div class="script-filters">
        <select id="fam-select" aria-label="Tuyến nội dung"><option value="">— Tuyến —</option>${Object.entries(FAM).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select>
        <select id="lang-select" aria-label="Ngôn ngữ kịch bản">${Object.entries(LANG_NAMES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></div>
      <div class="script-pick"><select id="content-select" aria-label="Kịch bản trong kho"></select></div>
      <div id="content-meta" class="hint"></div>
      <button id="add-script-btn" type="button" class="small-btn add-script-btn">+ Thêm kịch bản mới</button>
      <div id="add-script-form" class="aiw add-script hidden">
        <div class="aiw-row">
          <select id="as-family" aria-label="Tuyến nội dung">${Object.entries(FAM).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select>
          <select id="as-lang" aria-label="Ngôn ngữ kịch bản">${Object.entries(LANG_NAMES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></div>
        <textarea id="as-script" rows="6" placeholder="Dán lời kịch bản vào đây…" aria-label="Lời kịch bản mới"></textarea>
        <div class="aiw-row"><button id="as-save" type="button" class="small-btn aiw-go">Lưu vào kho</button>
          <button id="as-cancel" type="button" class="small-btn">Huỷ</button></div>
        <div id="as-hint" class="hint"></div></div>
      <textarea id="script-input" rows="5" placeholder="Chọn kịch bản trong kho…" aria-label="Lời kịch bản" hidden></textarea>
      <div id="content-voice-dur" class="hint"></div></div>
    <div class="step-card">${stepHead(2, "Cảnh")}
      <select id="product-select" aria-label="Bộ footage sản phẩm"><option value="">— Chọn mã sản phẩm —</option>
        ${boot.products.map((p) => `<option value="${p.sku}">${esc(p.sku)} · ${esc((p.name || "").replace(/-/g, " "))}</option>`).join("")}</select>
      <div id="product-steps" class="hint ell"></div>
      <select id="line-select" class="hidden" aria-hidden="true"><option value="A4" selected>A4</option><option value="A2">A2</option></select>
      <label class="field" id="template-field">Template
        <select id="template-select" aria-label="Template dựng"><option value="">— Chọn template —</option>
          ${boot.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.label)}</option>`).join("")}</select></label>
      <div id="a4-route"></div>
      <div id="a2-opts" class="a2-opts hidden"></div></div>
    <div class="step-card">${stepHead(3, "Âm thanh")}
      <div id="script-audio"></div></div>
    <button id="build-btn" class="primary">Dựng video</button>
    <div id="build-hint" class="hint" style="text-align:center"></div>
    <div id="job-summary" class="hint hidden"></div>`;
}

function contentOptions() {
  const sel = $("content-select");
  if (!sel) return;
  const fam = st.fam;
  const lang = st.lang || "vi";
  const cur = sel.value;
  if (!fam) {
    sel.innerHTML = `<option value="">— Chọn tuyến trước —</option>`;
    sel.disabled = true;
    if (st.content) pickContent("");
    return;
  }
  const rows = st.items.filter((c) => c.status !== "archived" && c.family === fam && (c.language || "vi") === lang);
  sel.disabled = false;
  sel.innerHTML = `<option value="">${rows.length ? "— Chọn kịch bản —" : "— Chưa có kịch bản —"}</option>` + rows.map((c) =>
    `<option value="${esc(c.id)}">${esc(c.title)}${Object.keys(c.voices || {}).length ? " 🎙" : ""}${c.status === "draft" ? " · nháp" : ""}</option>`).join("");
  const keep = rows.some((c) => c.id === cur);
  sel.value = keep ? cur : "";
  if (!keep && st.content) pickContent("");
}

function focusSaved(item) {
  if (!item) return;
  st.fam = FAM[item.family] ? item.family : st.fam;
  st.lang = LANG_NAMES[item.language] ? item.language : "vi";
  $("fam-select").value = st.fam || "";
  $("lang-select").value = st.lang;
  contentOptions();
  $("content-select").value = item.id;
  pickContent(item.id);
}

function voiceStale() {
  return st.voice && st.voice.text !== $("script-input").value.trim();
}

function estimateVoiceSeconds(text) {
  const t = (text || "").trim();
  if (!t) return 0;
  const cjk = (t.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const thai = (t.match(/[\u0e00-\u0e7f]/g) || []).length;
  if (cjk || thai) {
    const rest = t.replace(/[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g, " ").split(/\s+/).filter(Boolean).length;
    return Math.round(Math.max(cjk / 7.5 + thai / 14 + rest / 3, 0.3) * 10) / 10;
  }
  return Math.round(Math.max(t.split(/\s+/).filter(Boolean).length, 1) / 4.6 * 10) / 10;
}

function contentVoiceSeconds() {
  const lang = st.lang;
  const live = st.voice && Number(st.voice.duration) > 0 ? Number(st.voice.duration) : 0;
  const saved = Number(st.content?.voices?.[lang]?.duration) || 0;
  if (live && !voiceStale()) return live;
  return live || saved || 0;
}

function paintContentDur() {
  const el = $("content-voice-dur");
  if (!el) return;
  const script = $("script-input")?.value.trim() || "";
  const d = contentVoiceSeconds();
  const lang = (st.lang || "vi").toUpperCase();
  if (d > 0) {
    el.innerHTML = `Thời lượng voice <b>${esc(lang)}</b>: <span class="mono">${fmt(d)}</span> · ${d.toFixed(1)}s`;
    return;
  }
  const est = estimateVoiceSeconds(script);
  el.innerHTML = est > 0
    ? `Voice khoảng <span class="mono">${fmt(est)}</span> · ${est.toFixed(1)}s`
    : "";
}

export function voiceStudioHtml() {
  return `<div class="step-card" style="margin-bottom:12px">
      <div class="step-head"><span class="eyebrow" id="voice-engine">Giọng HuyK · ${esc(engineLabel())}</span><span class="spacer"></span><span id="voice-dur" class="mono hint"></span></div>
      <div id="huyk-voices" class="chips" style="margin:0 0 8px"></div>
      <div id="voice-list"></div>
      <div id="voice-player"></div>
      <div style="display:flex;gap:6px;align-items:center">
        <select id="omni-voice" title="Giọng HuyK" aria-label="Giọng HuyK" style="flex:1;min-width:110px"></select>
        <button id="voice-btn" class="small-btn" type="button">Tạo voice</button></div>
      <div id="voice-hint" class="hint"></div></div>`;
}

export function mountVoiceStudio(root) {
  root.innerHTML = voiceStudioHtml();
  root.querySelector("#voice-btn").addEventListener("click", (e) => makeVoice(e.currentTarget));
  root.querySelector("#voice-list").addEventListener("change", (e) => {
    const v = st.content?.voices?.[e.target.value];
    if (v) { st.voice = { audio: v.audio, duration: v.duration, provider: v.uploaded ? "file tải lên" : v.provider, text: $("script-input").value.trim() }; paintVoice(); }
  });
  root.querySelector("#voice-player").addEventListener("click", (e) => {
    if (!e.target.closest("#voice-to-tl") || !st.voice || voiceStale()) return;
    const job = store.job;
    if (job && (job.script || "").trim() === st.voice.text) { actions.voiceTrack(st.voice.audio); return; }
    if (job && !confirm("Timeline đang mở là kịch bản khác. Dựng timeline mới với kịch bản + voice này?")) return;
    $("build-btn").click();
  });
  root.querySelector("#huyk-voices")?.addEventListener("click", (e) => {
    const id = e.target.closest("[data-huyk-voice]")?.dataset.huykVoice;
    const sel = root.querySelector("#omni-voice");
    if (!id || !sel) return;
    sel.value = id;
    paintVoice();
  });
  paintVoice();
  refreshVoices();
}

let voiceFetchAt = 0;
export function ensureHuykVoices() {
  const sel = $("omni-voice");
  if (st.hv?.voices?.length && sel && [...sel.options].some((o) => o.value)) return;
  if (Date.now() - voiceFetchAt < 2000) return;
  voiceFetchAt = Date.now();
  refreshVoices();
}

async function refreshVoices() {
  try {
    const vs = await api.voiceStatus();
    st.omni = vs.omni;
    st.hv = hvOf(vs);
    paintVoice();
  } catch { /* the select stays on the loading label until the next open */ }
}

function paintVoice() {
  paintContentDur();
  if (!$("voice-list")) return;
  const c = st.content;
  const ready = Object.entries(c?.voices || {}).filter(([lang, v]) => lang === st.lang && (v.uploaded || !v.text || v.text.trim() === $("script-input").value.trim()));
  $("voice-list").innerHTML = ready.length ? ready.map(([lang, v]) => `<label class="hint" style="display:flex;gap:6px;align-items:center;cursor:pointer">
      <input type="radio" name="voice-pick" value="${esc(lang)}" ${st.voice?.audio === v.audio ? "checked" : ""}>
      Voice có sẵn · ${esc(lang.toUpperCase())} · ${(v.duration || 0).toFixed(1)}s · ${v.uploaded ? "file tải lên" : esc((v.provider || "").split(":")[0])}</label>`).join("")
    : st.voice ? "" : '<div class="hint">Kịch bản này chưa có voice — chọn giọng HuyK rồi bấm "Tạo voice".</div>';
  // Studio chỉ cho chọn giọng Cartesia (19/12/2026: bỏ nhóm MiniMax). MiniMax vẫn là giọng dự phòng phía server, không
  // chọn tay ở đây. Nếu BE chưa trả voices_all, fallback về list cũ. KHÔNG lọc theo lang — hiện hết để user chọn tự do;
  // tag lang nằm trong title/label để phân biệt. Sắp voice khớp lang hiện tại lên đầu.
  const listed = (st.hv?.voices_all?.length ? st.hv.voices_all : st.hv?.voices || []).filter((v) => v.engine !== "minimax");
  const voices = (listed.length ? listed : [{ id: "", label: "Giọng HuyK mặc định", multi: true }]).sort((a, b) => {
    const am = a.multi || a.lang === st.lang ? 0 : 1;
    const bm = b.multi || b.lang === st.lang ? 0 : 1;
    return am - bm;
  });
  const byLang = st.hv?.by_lang || {};
  const sel = $("omni-voice");
  // by_lang có thể là mã giọng MiniMax (khi server đang đọc bằng MiniMax): chỉ lấy mã có trong danh sách; không có thì lấy
  // bản HuyK đúng ngôn ngữ, rồi bản tiếng Việt (bản đầu danh sách có thể là HuyK tiếng Thái).
  const cloneOf = (lang) => voices.find((v) => v.lang === lang)?.id;
  const preferred = [byLang[st.lang], byLang.vi].find((id) => voices.some((v) => v.id === id))
    ?? cloneOf(st.lang) ?? cloneOf("vi") ?? voices[0].id;
  const pick = voices.some((v) => v.id === sel.value) ? sel.value : preferred;
  const engTag = (v) => (v.engine ? " · Cartesia" : "");
  const tag = (v) => `${v.multi ? "mọi ngôn ngữ" : (v.lang || "").toUpperCase()}${engTag(v)}`;
  sel.innerHTML = voices.map((v) => `<option value="${esc(v.id)}" ${v.id === pick ? "selected" : ""}>${esc(v.label)} · ${tag(v)}</option>`).join("");
  sel.disabled = false;
  const chips = $("huyk-voices");
  if (chips) {
    const chipOf = (v) => `<button type="button" class="small-btn ${v.id === pick ? "on" : ""}" data-huyk-voice="${esc(v.id)}" title="${esc(tag(v))}">${esc(v.label)}</button>`;
    const section = (title, list) => list.length
      ? `<div class="hint" style="font-size:11px;letter-spacing:.04em;opacity:.7;margin:6px 0 4px">${title}</div>
         <div class="chips" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">${list.map(chipOf).join("")}</div>`
      : "";
    // No Cartesia voice: say why instead of hiding the section (11/12/2026: the server reads keys from its env only,
    // a key typed in Khoá kết nối lives in a file on the server and is gone after the next deploy).
    // Also when Cartesia is "ready" (a default voice is set) but its voice list call fails: on 11/12/2026 a 401 there
    // left the section empty, or showed an old list while every read failed.
    const ct = st.hv?.cartesia;
    const ctReason = ct && !ct.ready ? ct.reason : ct?.error ? "key_error" : "";
    const ctWhy = ct && ((!listed.length && !ct.ready) || ct.error) ? ({
      no_key: "Server chưa có khoá CARTESIA_API_KEY. Đặt khoá trong Railway Variables của server AI: khoá nhập ở Khoá kết nối mất sau mỗi lần deploy.",
      key_error: `Cartesia từ chối khoá hoặc không gọi được${ct.error ? `: ${ct.error}` : ""}. Kiểm tra CARTESIA_API_KEY trong Railway Variables.`,
      no_voice: "Tài khoản Cartesia chưa có giọng HuyK: nhân bản giọng trên Cartesia hoặc điền CARTESIA_VOICE_ID.",
    })[ctReason] || "Cartesia chưa sẵn sàng." : "";
    const ctPart = ctWhy
      ? `<div class="hint" style="font-size:11px;letter-spacing:.04em;opacity:.7;margin:6px 0 4px">CARTESIA</div>
         <div class="hint" style="color:var(--warn);margin-bottom:6px">${esc(ctWhy)}</div>
         <div class="chips" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">${voices.map(chipOf).join("")}</div>`
      : section("CARTESIA", voices);
    chips.innerHTML = ctPart;
  }
  // Nhãn engine theo voice đang chọn (không phải engine mặc định của hệ thống).
  const head = $("voice-engine");
  if (head) {
    const pickedVoice = voices.find((v) => v.id === pick);
    const eng = pickedVoice?.engine === "cartesia" ? "Cartesia" : engineLabel();
    head.textContent = `Giọng HuyK · ${eng}`;
  }
  const v = st.voice;
  $("voice-player").innerHTML = v ? `<audio controls preload="metadata" src="${esc(media(v.audio))}" style="width:100%;height:34px"></audio>
    <button id="voice-to-tl" class="small-btn" style="width:100%;margin-top:6px" ${voiceStale() ? "disabled" : ""}>Thêm vào timeline</button>` : "";
  $("voice-hint").innerHTML = voiceStale() ? '<span style="color:var(--warn)">Kịch bản đã sửa sau khi tạo voice — bấm "Tạo voice" lại cho khớp.</span>'
    : v ? "Footage sẽ được cắt ghép đúng theo độ dài voice này." : `Chưa tạo voice: lúc dựng, hệ thống đọc bằng giọng HuyK ${engineLabel()} đang chọn.`;
  $("voice-dur").textContent = v ? fmt(v.duration || 0) : "";
  $("build-hint").textContent = v && !voiceStale() ? `Dựng theo voice ${(v.duration || 0).toFixed(1)}s → video ≈ ${fmt((v.duration || 0) + 1)}` : "";
  syncSlotSeconds();
}

/** Voice hoặc video đang mở vừa đổi: tính lại giây các ô, có đổi mới vẽ lại. */
export function syncSlotSeconds() {
  if (!st.a4 || $("a4-route")?.contains(document.activeElement)) return;
  const key = () => (st.a4.slots || []).map((s) => s.seconds).join(",");
  const before = key();
  applySlotSeconds(st.a4);
  if (before !== key()) paintA4();
}

function savedVoice(c, lang, script) {
  const sv = c?.voices?.[lang];
  if (!sv || !(sv.uploaded || !sv.text || sv.text.trim() === script.trim())) return null;
  return { audio: sv.audio, duration: sv.duration, provider: sv.uploaded ? "file tải lên" : sv.provider, text: script.trim() };
}

async function applyLang() {
  /** Script of the picked Kho content in the chosen language (AI translation, cached on the server). */
  const c = st.content, lang = st.lang, seq = ++st.trSeq;
  $("market-chip").textContent = lang.toUpperCase();
  $("market-chip").title = `${LANG_NAMES[lang]} · lời + phụ đề ${lang === "vi" ? "· có outro HuyK + logo" : "· không outro, không logo"}`;
  paintA4();
  if (!c) { paintVoice(); return; }
  {
    const same = lang === (c.language || "vi");
    if (!same) { $("script-input").value = ""; $("script-input").placeholder = "Đang dịch kịch bản…"; }
    try {
      const tr = await api.contentTranslation(c.id, lang);   // same language: the script without the self-intro line
      if (seq !== st.trSeq) return;
      $("script-input").value = tr.script;
      $("content-meta").innerHTML = `${same ? "" : `<b>${esc(tr.title)}</b> · `}${esc(c.topic)}${c.kind ? ` · dùng chung mọi ${esc(c.kind)}` : ""}`
        + a5MetaTail(c);
    } catch (err) {
      if (seq !== st.trSeq) return;
      $("script-input").value = c.script;
      toast(`Dịch kịch bản: ${err.message}`);
    } finally { $("script-input").placeholder = "Chọn kịch bản trong kho hoặc dán kịch bản…"; }
  }
  st.voice = savedVoice(c, lang, $("script-input").value);
  paintVoice();
}

function pickContent(id) {
  const c = st.items.find((x) => x.id === id) || null;
  st.content = c;
  st.voice = null;
  if (c) {
    $("script-input").value = c.script;
    applyLang();
    if (c.sku && store.boot.products.some((p) => p.sku === c.sku)) $("product-select").value = c.sku;
    $("content-meta").innerHTML = `${esc(c.topic)}${c.kind ? ` · dùng chung mọi ${esc(c.kind)}` : ""}`
      + (c.format === "remix" ? ` · viết lại từ video Kho${c.remix?.lines ? `, ${c.remix.lines_matched || 0}/${c.remix.lines} câu chiếu đoạn video gốc` : ""}` : "")
      + a5MetaTail(c);
    $("content-fam").innerHTML = `<span class="fam ${esc(c.family)}">${esc(c.family)}</span>`;
    const a1 = c.family === "A1" && (store.boot?.templates || []).find((t) => isA1Template(t) && !needsProduct(t));
    if (a1 && !isA1Template(selectedTemplate())) {         // A1 script: open on the A1 template, not A4's
      $("template-select").value = a1.id;
      $("template-select").dispatchEvent(new Event("change"));
    }
    // bài A5: mở trên template của khuôn bài (6 khuôn, 22/12/2026); bài chưa có khuôn: template A5 đầu tiên, không phải
    // A4. Template A5 người dùng tự chọn được giữ khi bài chưa có khuôn; template A5 máy tự đặt (st.autoA5) thì không.
    const pre = selectedTemplate();
    const autoA5 = !!pre && pre.id === st.autoA5 && isA5Template(pre);
    if (c.family === "A5") {
      const a5s = (store.boot?.templates || []).filter((t) => isA5Template(t));
      const own = a5s.find((t) => t.id === A5_KHUON_TPL[a5Khuon(c)]);
      const a5 = own || (!isA5Template(pre) || autoA5 ? a5s[0] : null);
      if (a5 && a5.id !== pre?.id) {
        if (!isA5Template(pre)) st.beforeA5 = $("template-select").value;
        $("template-select").value = a5.id;
        $("template-select").dispatchEvent(new Event("change"));
        st.autoA5 = a5.id;
      }
    } else if (autoA5 && c.family !== "A1" && c.family !== "A4"
               && [...$("template-select").options].some((o) => o.value === st.beforeA5)) {
      $("template-select").value = st.beforeA5;           // bài A2 / A3 mở sau bài A5: về template đang chọn trước đó
      $("template-select").dispatchEvent(new Event("change"));
      st.autoA5 = "";
    }
    const cur = selectedTemplate();
    const a4 = c.family === "A4" && cur && isA5Template(cur)
      && (store.boot?.templates || []).find((t) => (t.lines || []).includes("A4"));
    if (a4) {                                               // bài A4 mở sau bài A5: về template A4 (template A1 giữ như main)
      $("template-select").value = a4.id;
      $("template-select").dispatchEvent(new Event("change"));
    }
    paintContentDur();
  } else {
    $("script-input").value = "";
    $("content-meta").textContent = "";
    $("content-fam").innerHTML = "";
    paintContentDur();
  }
  paintLine();
  showSteps();
  paintVoice();
}

// "Thêm kịch bản mới": dán lời + chọn tuyến + ngôn ngữ → lưu vào Kho content (loose_topic) → hiện ở dropdown
// để lần sau chọn luôn, không cần thêm mới (user 15/12/2026).
async function saveNewScript() {
  const script = $("as-script").value.trim();
  const family = $("as-family").value;
  const language = $("as-lang").value;
  const hint = $("as-hint");
  if (script.length < 20) { hint.innerHTML = `<span style="color:var(--warn)">Kịch bản quá ngắn (tối thiểu 20 ký tự)</span>`; return; }
  const btn = $("as-save");
  btn.disabled = true; btn.textContent = "Đang lưu…"; hint.textContent = "";
  try {
    const title = (script.split("\n").find((l) => l.trim()) || "Kịch bản tự dán").trim().slice(0, 80);
    const res = await fetch("/api/content", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ family, language, script, title, loose_topic: true }) });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) {
      const d = r.detail;
      throw new Error(typeof d === "string" ? d : (Array.isArray(d) ? (d[0]?.msg || "dữ liệu không hợp lệ") : res.statusText));
    }
    st.items = [r, ...st.items.filter((x) => x.id !== r.id)];
    focusSaved(r);
    $("add-script-form").classList.add("hidden");
    $("as-script").value = "";
    toast("Đã lưu kịch bản vào Kho content", false);
  } catch (err) {
    hint.innerHTML = `<span style="color:var(--warn)">Không lưu được: ${esc(err.message)}</span>`;
  } finally {
    btn.disabled = false; btn.textContent = "Lưu vào kho";
  }
}

/** Content A2 → tuyến A2: không chọn template, mỗi cảnh tự lấy footage khớp câu thoại (Kho → web + VCBI). */
function paintLine() {
  const a2 = isA2Line();
  $("line-select").value = a2 ? "A2" : "A4";
  $("a4-route").classList.toggle("hidden", a2);
  $("template-field").classList.toggle("hidden", a2);
  const box = $("a2-opts");
  box.classList.toggle("hidden", !a2);
  if (!a2) { box.innerHTML = ""; return; }
  if (st.a2status?.video_mode === "claude") {
    box.innerHTML = '<p class="hint"><b>A2 dựng bằng Claude qua MCP.</b> Mở Claude để chọn hình, dựng và nộp video. <a href="#/video-projects">Xem dự án A2</a></p>';
    return;
  }
  const off = st.a2status && !st.a2status.vcbi?.enabled;
  const cap = st.a2status?.vcbi_max_dl;
  box.innerHTML = `<div class="hint"><b>Tuyến A2 · Chuyên gia</b> — không cần chọn template hay mã sản phẩm: mỗi cảnh tự lấy hình khớp câu thoại.
      Kho ảnh / video trước (cùng chủ đề, main topic của bài, tên thư mục / tên file khớp); cảnh nào Kho chưa có mới tìm web và VCBI.
      Hình / video cào về được lưu vào Kho (thư mục của bài) trước khi timeline hiện ra. Cảnh vẫn không có hình: ảnh AI, rồi HuyK nói câu đó.</div>
    <label class="aiw-chk a2-src"><input type="checkbox" data-a2free ${st.a2free ? "checked" : ""}> <b>Dựng không gọi AI</b>
      <span class="muted">· chỉ tốn tiền giọng đọc: hình theo tên Kho khớp câu thoại (Đối tượng_LOẠI_Tên riêng_Năm), thiếu thì
      web miễn phí chấm theo tiêu đề; không AI xem hình, không VCBI, không ảnh AI</span></label>
    ${a2HeygenBox()}
    <div class="a2-src-list">${Object.entries(A2_SRC).map(([k, label]) => {
      const paid = st.a2free && A2_PAID.includes(k);
      const dis = (k === "vcbi" && off) || paid;
      return `<label class="aiw-chk a2-src"><input type="checkbox" data-a2src="${k}" ${st.a2[k] && !dis ? "checked" : ""} ${dis ? "disabled" : ""}> ${esc(label)}${
        paid ? ' <span class="muted">· tắt khi dựng không gọi AI</span>'
          : dis ? ' <span class="muted">· chưa cấu hình</span>' : k === "vcbi" && cap != null ? ` <span class="muted">· tải tối đa ${cap} video / lần dựng (tính phí)</span>` : ""}</label>`;
    }).join("")}</div>
    <div class="hint">Tìm và tải footage mất khoảng 1–3 phút. Cảnh thiếu hình khớp có nút “Cào thêm từ VCBI” trên timeline.</div>`;
}

const A4_SLOTS = [
  { role: "Sản phẩm", seconds: 5, from: "product", variant: "hero" },
  { role: "HuyK", seconds: 4, from: "huyk" },
  { role: "Chế tác 1", seconds: 3, from: "craft" },
  { role: "Chế tác 2", seconds: 3, from: "craft" },
  { role: "Chế tác 3", seconds: 3, from: "craft" },
  { role: "HuyK", seconds: 4, from: "huyk" },
  { role: "Chế tác 4", seconds: 3, from: "craft" },
  { role: "Sản phẩm hoàn thiện", seconds: 8, from: "product", variant: "final" },
  { role: "Outro", seconds: 4, from: "outro" },
];
const A4_KINDS = [
  { key: "product:hero", from: "product", variant: "hero", role: "Sản phẩm", seconds: 5 },
  { key: "huyk", from: "huyk", role: "HuyK", seconds: 4 },
  { key: "craft", from: "craft", role: "Chế tác", seconds: 3 },
  { key: "product:final", from: "product", variant: "final", role: "Sản phẩm hoàn thiện", seconds: 8 },
  { key: "outro", from: "outro", role: "Outro", seconds: 4 },
];
const ORIGIN_LABEL = { huyk_sp: "HuyK chế tác", tho: "Thợ xưởng", legacy: "Kho cũ" };
const a4Key = (s) => (s.from === "product" ? `product:${s.variant || "hero"}` : s.from);

const BLOCK_SLOT = {
  product_hero: { from: "product", variant: "hero" },
  product_final: { from: "product", variant: "final" },
  huyk_talk: { from: "huyk" },
  huyk_silent: { from: "huyk" },
  craft: { from: "craft" },
  outro: { from: "outro" },
  hook: { from: "hook" },
  hook_visual: { from: "hook" },
  content_illustration: { from: "illustration" },
  stock: { from: "stock" },
  shop: { from: "shop" },
  split: { from: "split" },
};
// Khối 1/2 và HuyK cửa hàng (half_split.py ở server): giây cố định; các khối khác trong template đó chia phần còn lại theo tỉ lệ.
const HALF_SEC = { shop: 1.5, split: 3 };

function selectedTemplate() {
  const id = $("template-select")?.value;
  if (!id || id === "auto") return null;
  return (store.boot?.templates || []).find((t) => t.id === id) || null;
}

// Tuyến of the build. An A1 template (or an A1 script before a template is picked) builds on the A1 line: one line of
// voice per block, the ⟲ blocks repeat until the voice ends, pictures found for the lines — not the A4 slot editor.
const isA1Template = (t) => (t?.lines || []).includes("A1") && !(t?.lines || []).includes("A4");
// A5 Hero tổng hợp (22/12/2026): template riêng của tuyến A5, dựng như A1 (mỗi câu một cảnh, hình minh hoạ theo câu),
// không qua ô chế tác của A4.
const isA5Template = (t) => (t?.lines || []).includes("A5") && !(t?.lines || []).includes("A4") && t?.family !== "A4";
// Khuôn kịch bản A5 (máy viết ghi ở gen_meta.khuon) → template của khuôn (AI video_templates.A5_KHUON).
const A5_KHUON_TPL = { hoi_dap: "A5_HOI_DAP", chuyen_khach: "A5_CHUYEN_KHACH", su_co: "A5_SU_CO", nghe: "A5_NGHE",
  van_hoa: "A5_VAN_HOA", boc_phot: "A5_BOC_PHOT" };
const a5Khuon = (c) => c?.khuon || c?.gen_meta?.khuon || "";
const A5_KHUON_TEN = { hoi_dap: "Hỏi–đáp", chuyen_khach: "Chuyện khách", su_co: "Sự cố", nghe: "Nghề",
  van_hoa: "Thương hiệu / văn hoá", boc_phot: "Thử thật giả" };
// Nhãn khuôn A5 cuối dòng thông tin bài: pickContent lẫn applyLang (ghi lại dòng này khi có lời theo ngôn ngữ) đều gắn.
const a5MetaTail = (c) => (c.family === "A5" && A5_KHUON_TEN[a5Khuon(c)] ? ` · khuôn ${A5_KHUON_TEN[a5Khuon(c)]}` : "");
const PRODUCT_BLOCKS = new Set(["product_hero", "product_final", "craft", "split"]);
const needsProduct = (t) => (t?.sequence || []).some((b) => PRODUCT_BLOCKS.has(b.role));   // e.g. A1 · Sản phẩm độc đáo
function lineOf() {
  const tpl = selectedTemplate();
  if (tpl) return isA1Template(tpl) ? "A1" : isA5Template(tpl) ? "A5" : "A4";
  return st.content?.family === "A1" ? "A1" : st.content?.family === "A5" ? "A5" : "A4";
}

const BLOCK_NAME = { hook: "Hook", huyk_talk: "HuyK", content_illustration: "Minh hoạ", outro: "Outro", craft: "Chế tác",
  product_hero: "Sản phẩm", product_final: "Hoàn thiện", shop: "HuyK cửa hàng", split: "1/2" };

function paintA1(root, tpl) {
  const seq = tpl.sequence || [];
  const withProduct = needsProduct(tpl);
  const missing = withProduct && !productOf();
  const a5 = lineOf() === "A5";
  root.innerHTML = `<div class="hint">Theo template <b>${esc(tpl.label)}</b> · tuyến ${a5 ? "A5" : "A1"} · mỗi câu lời là một cảnh, khối ⟲ lặp lần lượt tới hết lời. ${a5
      ? "Kịch bản từ Kho content giữ vai từng câu người viết đã đặt. Hình minh hoạ tự tìm theo câu; chế tác chỉ khi gắn mã sản phẩm."
      : withProduct
      ? "Hình lấy từ footage thật của sản phẩm (cận sản phẩm, chế tác)."
      : "Ảnh minh hoạ tự tìm theo câu, không cần gắn sản phẩm."}</div>${missing ? '<div class="hint warn">Template này cần gắn mã sản phẩm có footage — chọn ở ô sản phẩm phía trên.</div>' : ""}${seq.map((b) => {
    const name = BLOCK_NAME[b.role] || b.role;
    const note = b.role === "outro" ? "clip outro của kênh" : b.loop ? "⟲ lặp tới hết lời" : b.silent ? "không lời" : "1 câu";
    if (b.role === "outro" && st.lang !== "vi") return "";
    return `<div class="a4-slot"><div class="a4-slot-head"><span class="a4-kind">${esc(name)}</span><span class="slot-src"><span class="muted">${esc(note)}</span></span></div></div>`;
  }).join("")}`;
}

/** Template 1/2 không có cảnh chế tác thì không hỏi nguồn chế tác. */
const needsOrigin = (slots) => !(slots || []).some((s) => HALF_SEC[s.from]) || slots.some((s) => s.from === "craft");

function slotsFromTemplate(seq) {
  const half = (seq || []).some((b) => HALF_SEC[b.role]);
  return (seq || []).map((b) => {
    const base = BLOCK_SLOT[b.role] || { from: "stock" };
    if (HALF_SEC[b.role]) return { ...base, manualSec: Number(b.sec) || HALF_SEC[b.role] };
    if (half) return { ...base, weight: Number(b.sec) || 0, shots: Number(b.shots) || 0 };
    return { ...base };      // không còn "giây / công đoạn": thời lượng ô chia theo voice, công đoạn chia theo quy tắc A4 (server)
  });
}

function withSlotIndex(slots) {
  const count = { craft: 0, huyk: 0 };
  return (slots || A4_SLOTS).map((s) => {
    if (s.from === "craft") {
      const at = count.craft++;
      return { ...s, at, role: `Chế tác ${at + 1}`, seconds: s.seconds || 3 };
    }
    if (s.from === "huyk") {
      const at = count.huyk++;
      return { ...s, at, role: "HuyK", seconds: s.seconds || 4 };
    }
    if (s.from === "product") {
      const final = s.variant === "final";
      return { ...s, role: final ? "Sản phẩm hoàn thiện" : "Sản phẩm", seconds: s.seconds || (final ? 8 : 5) };
    }
    if (s.from === "hook") return { ...s, role: "Hook", seconds: s.seconds || 3 };
    if (s.from === "illustration") return { ...s, role: "Minh hoạ", seconds: s.seconds || 3 };
    if (s.from === "stock") return { ...s, role: "Stock", seconds: s.seconds || 3 };
    if (s.from === "shop") return { ...s, role: "HuyK cửa hàng", seconds: s.seconds || HALF_SEC.shop };
    if (s.from === "split") return { ...s, role: "1/2", seconds: s.seconds || HALF_SEC.split };
    return { ...s, role: "Outro", seconds: s.seconds || 4 };
  });
}

function craftSlotCount(slots) {
  return withSlotIndex(slots || A4_SLOTS).filter((s) => s.from === "craft").length || 4;
}

function orderedCraftSteps(steps) {
  return (steps || []).filter((s) => s.step && s.step !== "hoan_thien" && s.step !== "__unsorted");
}

function formulaCraft(steps, randomize, slots) {
  const ordered = orderedCraftSteps(steps);
  const n = Math.min(craftSlotCount(slots), ordered.length);
  if (!n) return [];
  let start = 0;
  if (randomize && ordered.length > n) start = Math.floor(Math.random() * (ordered.length - n + 1));
  return ordered.slice(start, start + n).map((s, at) => ({ step: s.step, name: s.label, at }));
}

function originLists(p) {
  const out = {};
  const detail = p?.origin_detail || {};
  const rank = (row) => {
    const n = Number(row?.idx);
    return Number.isFinite(n) ? n : 999;
  };
  for (const key of ["huyk_sp", "tho", "legacy"]) {
    const rows = orderedCraftSteps(detail[key] || []).slice().sort((a, b) => rank(a) - rank(b));
    if (rows.length) out[key] = rows;
  }
  return out;
}

function warehouseKeys(p) {
  const lists = originLists(p);
  return ["huyk_sp", "tho"].filter((k) => (lists[k] || []).length);
}

/** Phải bấm HuyK chế tác hoặc Thợ xưởng trước. Chưa bấm thì chưa có danh sách công đoạn. */
function syncOrigin(draft, p) {
  if (!draft) return;
  const keys = warehouseKeys(p);
  if (keys.length) {
    if (!draft.craftOriginPicked || !keys.includes(draft.craftOrigin)) draft.craftOrigin = null;
    return;
  }
  draft.craftOrigin = (originLists(p).legacy || []).length ? "legacy" : null;
}

function stepsFor(p, draft) {
  const origin = draft?.craftOrigin;
  const rows = origin && originLists(p)[origin];
  if (rows?.length) return rows;
  if (warehouseKeys(p).length) return [];
  return orderedCraftSteps(p?.step_detail);
}

function applyCraftChain(draft, p, fromAt) {
  if (!draft) return;
  const origin = draft.craftOrigin;
  const ordered = (origin && originLists(p)[origin]) || [];
  const seq = withSlotIndex(draft.slots).filter((s) => s.from === "craft" && draft.craft?.[s.at]?.sequential);
  if (!seq.length || !ordered.length || !origin) return;
  const head = fromAt == null ? seq[0] : (seq.find((s) => s.at === fromAt) || seq[0]);
  const rest = seq.filter((s) => s.at >= head.at);
  let start = ordered.findIndex((s) => s.step === draft.craft[head.at]?.step);
  if (start < 0) start = 0;
  rest.forEach((slot, i) => {
    const step = ordered[Math.min(start + i, ordered.length - 1)];
    draft.craft[slot.at] = { step: step.step, name: step.label, at: slot.at, sequential: true, origin };
  });
}

function enableCraftSeq(draft, p, at, on) {
  draft.craft = draft.craft || [];
  if (!on) {
    draft.craft[at] = { ...(draft.craft[at] || { at }), at, sequential: false, origin: draft.craftOrigin || null };
    return;
  }
  const origin = draft.craftOrigin;
  const ordered = stepsFor(p, draft);
  const step = ordered[0];
  draft.craft[at] = { at, sequential: true, origin, step: step?.step, name: step?.label };
}

function voiceBudget() {
  const script = $("script-input")?.value.trim() || "";
  if (st.voice && !voiceStale() && Number(st.voice.duration) > 0) return Number(st.voice.duration);
  const saved = st.content?.voices?.[st.lang];
  if (Number(saved?.duration) > 0 && (!saved.text || saved.text.trim() === script)) return Number(saved.duration);
  return builtVoiceSeconds(script) || estimateVoiceSeconds(script);
}

/** Giây voice thật của video đang mở (đúng kịch bản, ngôn ngữ, sản phẩm này): dựng xong thì bảng khớp timeline, không còn ước lượng. */
function builtVoiceSeconds(script) {
  const job = store.job;
  if (!job?.a4_line || job.voice_pending || !script || (job.script || "").trim() !== script) return 0;
  if ((job.lang || "vi") !== st.lang || (job.sku || "") !== ($("product-select")?.value || "")) return 0;
  if (!(job.parts || []).some((p) => p.vo?.duration)) return 0;
  return job.parts.reduce((sum, p) => sum + (Number(p.duration) || 0), 0);
}

/** Giây mỗi công đoạn của từng ô Chế tác, đọc từ template. 0 = tự động theo lời đọc. Cùng quy tắc với server (template_step_seconds). */
function craftStepSecs() {
  const t = selectedTemplate();
  const legacy = (v) => (Number(v) > 0 && Number(v) !== 1 ? Number(v) : 0);
  return (t?.sequence || []).filter((b) => b.role === "craft")
    .map((b) => { const sec = Number(b.sec) || legacy(b.step_sec) || legacy(t.craft_step_sec); return sec ? Math.max(sec, 0.5) : 0; });
}

/** Giây từng ô, cùng công thức với server (_a4_slot_durations): ô gõ tay giữ số đã gõ, mọi ô còn lại (kể cả sản phẩm) chia đều,
 *  hoặc theo tỉ lệ của template 1/2 (weight).
 *  Outro không tính: clip outro ghép nguyên vào cuối video, không ăn vào voice. */
function applySlotSeconds(draft) {
  if (!draft?.slots?.length) return draft;
  const slots = withSlotIndex(draft.slots);
  const r2 = (n) => Math.round(n * 100) / 100;
  const typed = (s) => Number(s.manualSec) || 0;
  const rest = slots.filter((s) => s.from !== "outro");
  const manual = rest.filter(typed);
  const flex = rest.filter((s) => !typed(s));
  // Chưa chọn kịch bản thì chưa có giây voice: giữ tổng đang có, để sửa một ô thì các ô khác chia lại phần còn lại.
  const total = voiceBudget() || draft.total || rest.reduce((sum, s) => sum + (typed(s) || Number(s.seconds) || 0), 0);
  draft.total = total;
  let left = Math.max(0, r2(total));
  const secs = new Map();
  if (manual.length) {
    const want = manual.reduce((sum, s) => sum + typed(s), 0);
    const room = Math.max(0, left - 0.5 * flex.length);
    const scale = flex.length && want <= room ? 1 : room / want;
    manual.forEach((s) => secs.set(s, Math.max(0.5, r2(typed(s) * scale))));
    left = Math.max(0, r2(left - manual.reduce((sum, s) => sum + secs.get(s), 0)));
  }
  flex.forEach((s, k) => {
    const weight = (x) => Number(x.weight) || 1;
    const sec = Math.max(0.5, r2((left * weight(s)) / flex.slice(k).reduce((sum, x) => sum + weight(x), 0)));
    secs.set(s, sec);
    left = Math.max(0, r2(left - sec));
  });
  draft.slots = slots.map((s) => ({ ...s, seconds: secs.get(s) || s.seconds }));
  return draft;
}

function productOf() {
  return store.boot.products.find((x) => x.sku === $("product-select").value);
}

function seedCraft(slots, p, prev, origin) {
  const ordered = (origin && originLists(p)[origin]) || (warehouseKeys(p).length ? [] : orderedCraftSteps(p?.step_detail));
  const craft = [];
  let at = 0;
  for (const s of withSlotIndex(slots)) {
    if (s.from !== "craft") continue;
    const old = prev?.[at] || {};
    const sequential = old.sequential !== false;
    const row = { at, sequential, origin: origin || null };
    let step = ordered.find((x) => x.step === old.step) || null;
    if (sequential && ordered.length) step = ordered[Math.min(at, ordered.length - 1)];   // server tự nối công đoạn qua các ô theo giây
    if (step) Object.assign(row, { step: step.step, name: step.label });
    else if (!sequential && old.step && ordered.some((x) => x.step === old.step)) Object.assign(row, { step: old.step, name: old.name });
    craft[at] = row;
    at++;
  }
  return craft;
}

function templateKey(t) {
  return `${t.id}|${(t.sequence || []).map((b) => `${b.role}:${b.sec || ""}:${b.step_sec || ""}${b.shots ? `:${b.shots}` : ""}`).join(",")}`;
}

function ensureA4() {
  const tpl = selectedTemplate();
  const p = productOf();
  if (!tpl?.sequence?.length) { st.a4 = null; return null; }
  const key = templateKey(tpl);
  if (st.a4?.templateKey === key) {
    if ((st.a4.sku || "") !== (p?.sku || "")) {
      st.a4.sku = p?.sku || "";
      st.a4.craftOriginPicked = false;
      syncOrigin(st.a4, p);
      st.a4.craft = seedCraft(st.a4.slots, p, null, st.a4.craftOrigin);
    } else {
      const before = st.a4.craftOrigin || "";
      syncOrigin(st.a4, p);
      if (before !== (st.a4.craftOrigin || "")) st.a4.craft = seedCraft(st.a4.slots, p, st.a4.craft, st.a4.craftOrigin);
    }
    return st.a4;
  }
  const slots = slotsFromTemplate(tpl.sequence);
  st.a4 = { templateKey: key, templateId: tpl.id, sku: p?.sku || "", slots, craft: [], huyk: [], craftOrigin: null, craftOriginPicked: false };
  syncOrigin(st.a4, p);
  st.a4.craft = seedCraft(slots, p, null, st.a4.craftOrigin);
  applySlotSeconds(st.a4);
  return st.a4;
}

function a4Role(slot) {
  if (slot.from === "product") return slot.variant === "final" ? "product_final" : "product_hero";
  if (slot.from === "huyk") return "huyk_talk";
  if (slot.from === "craft") return "craft";
  if (slot.from === "hook") return "hook";
  if (slot.from === "shop" || slot.from === "split") return slot.from;
  if (slot.from === "illustration" || slot.from === "stock") return "content_illustration";
  return "outro";
}

/** Tìm chế tác liền kề cho một slot HuyK: ưu tiên liền kề trước, bỏ qua các slot không phải craft. */
function nearestCraftFor(slots, idx) {
  for (let d = 1; d < slots.length; d++) {
    const before = slots[idx - d];
    if (before && before.from === "craft") return before;
    const after = slots[idx + d];
    if (after && after.from === "craft") return after;
  }
  return null;
}

/** Công đoạn đầu / cuối của từng ô chế tác "theo thứ tự", cùng cách chia với server (fill_sequential_craft). */
const MIN_STEP_SHOT = 1;
function seqSlotSteps(slots, draft) {
  const seq = (slots || []).filter((s) => s.from === "craft" && draft?.craft?.[s.at]?.sequential);
  const ordered = stepsFor(productOf(), draft);
  const out = new Map();
  if (!seq.length || !ordered.length) return out;
  const secs = craftStepSecs();
  let next = Math.max(0, ordered.findIndex((x) => x.step === draft.craft[seq[0].at]?.step));
  for (const s of seq) {
    const step = secs[Math.min(s.at, secs.length - 1)] || 0;
    const dur = Number(s.seconds) || 0;
    let n = 1;
    if (step > 0 && dur > step) {
      n = Math.floor((dur + 0.01) / step);
      if (dur - n * step >= Math.min(MIN_STEP_SHOT, step) - 0.001) n += 1;
    }
    const mine = ordered.slice(next, next + n);
    if (!mine.length) mine.push(ordered[ordered.length - 1]);
    out.set(s.at, { first: mine[0].step, last: mine[mine.length - 1].step });
    next += n;
  }
  return out;
}

/** HuyK mượn công đoạn + nguồn của ô chế tác cạnh nó: đứng SAU ô chế tác → công đoạn CUỐI ô đó, đứng TRƯỚC → công đoạn ĐẦU. */
function huykBorrowedStep(slots, idx, draft) {
  const isSeq = (s) => s?.from === "craft" && draft?.craft?.[s.at]?.sequential;
  const near = [slots[idx - 1], slots[idx + 1]].find(isSeq) || nearestCraftFor(slots, idx);
  if (!near) return { step: null, origin: null, nearIdx: -1, near: null };
  const info = draft?.craft?.[near.at];
  const nearIdx = slots.indexOf(near);
  const run = info?.sequential ? seqSlotSteps(slots, draft).get(near.at) : null;
  return {
    step: (nearIdx < idx ? run?.last : run?.first) || info?.step || null,
    origin: info?.origin || draft?.craftOrigin || null,
    nearIdx,
    near,
  };
}

async function liveA4(index) {
  const job = store.job;
  const draft = st.a4;
  if (!job?.a4_line || !draft || job.sku !== draft.sku || job.parts.length !== withSlotIndex(draft.slots).length) return;
  const slots = withSlotIndex(draft.slots);
  const slot = slots[index];
  const part = job.parts[index];
  if (!slot || !part || store.busy) return;
  let craft = null;
  let origin = null;
  if (slot.from === "craft") {
    craft = draft.craft?.[slot.at]?.step || null;
    origin = draft.craft?.[slot.at]?.origin || draft.craftOrigin || null;
  } else if (slot.from === "huyk") {
    const borrowed = huykBorrowedStep(slots, index, draft);
    craft = borrowed.step;
    origin = borrowed.origin;
  }
  return actions.source(part.part_id, a4Role(slot), craft, null, origin);
}

function a4Payload() {
  const draft = ensureA4();
  if (!draft) return null;
  const slots = withSlotIndex(draft.slots).filter((s) => st.lang === "vi" || s.from !== "outro");
  return {
    slots: slots.map((s) => ({ kind: s.from, variant: s.variant || null, seconds: s.seconds, manual: Number(s.manualSec) > 0, at: s.at ?? null,
      ...(s.weight ? { weight: s.weight } : {}), ...(s.shots ? { shots: s.shots } : {}) })),
    craft: (draft.craft || []).filter(Boolean).map((c) => ({ step: c.step, name: c.name, at: c.at, origin: c.origin || null, sequential: !!c.sequential })),
    huyk: [],
    craft_origin: draft.craftOrigin && draft.craftOrigin !== "legacy" ? draft.craftOrigin : null,
  };
}

function paintA4() {
  const root = $("a4-route");
  if (!root || isA2Line()) return;
  const tpl = selectedTemplate();
  const p = productOf();
  const draft = ensureA4();
  if (!tpl) {
    root.innerHTML = `<div class="hint">Chọn template để hiện các cảnh và thời lượng đúng các khối của template.</div>`;
    return;
  }
  if ((lineOf() === "A1" || lineOf() === "A5") && tpl.sequence?.length) { paintA1(root, tpl); return; }
  if (!draft) {
    root.innerHTML = `<div class="hint">Template này chưa có trình tự cảnh.</div>`;
    return;
  }
  const slots = withSlotIndex(draft.slots);
  const warehouses = needsOrigin(slots) ? warehouseKeys(p) : [];
  // Chỉ coi là đã có nguồn khi user thực sự bấm chọn (craftOriginPicked=true) và origin còn hợp lệ
  // trong danh sách kho hiện tại. Tránh trường hợp craftOrigin còn giá trị cache từ SKU/template trước.
  const hasOrigin = draft.craftOriginPicked && draft.craftOrigin && warehouses.includes(draft.craftOrigin);
  const needOrigin = warehouses.length > 0 && !hasOrigin;
  const steps = stepsFor(p, draft);
  const stepSecs = craftStepSecs();
  const name = ((p?.name || p?.sku || "Sản phẩm")).replace(/-/g, " ");
  const originBar = warehouses.length
    ? `<div class="a4-src"><span>Nguồn chế tác</span><div class="seg">${warehouses.map((k) => `<button type="button" data-a4="origin" data-origin="${k}" aria-pressed="${draft.craftOrigin === k}">${ORIGIN_LABEL[k] || k}</button>`).join("")}</div></div>${needOrigin ? `<div class="hint">Chọn HuyK chế tác hoặc Thợ xưởng trước. Dropdown chỉ có công đoạn của nguồn đó, đúng thứ tự đã lưu trong Kho footage.</div>` : ""}`
    : "";
  if (needOrigin) {
    root.innerHTML = `<div class="hint">Theo template <b>${esc(tpl.label)}</b> · ${slots.length} khối</div>${originBar}`;
    return;
  }
  root.innerHTML = `<div class="hint">Theo template <b>${esc(tpl.label)}</b> · ${slots.length} khối${p ? "" : " · chọn mã sản phẩm để gán công đoạn"}</div>${originBar}${slots.map((s, i) => {
      if (s.from === "outro" && st.lang !== "vi") return "";
      const current = s.from === "craft" ? draft.craft?.[s.at] : s.from === "huyk" ? draft.huyk?.[s.at] : null;
      const secBox = s.from === "outro" ? `<span class="muted" title="Clip outro ghép nguyên vào cuối video, không tính vào voice">cuối video</span>` : `<input class="a4-sec" type="number" min="1" max="90" step="0.5" data-a4="sec" data-i="${i}" value="${Math.round((Number(s.seconds) || 1) * 10) / 10}" title="Giây · sửa ô này thì các ô khác chia đều lại; xoá trống để chia đều" aria-label="Giây ô ${i + 1}">`;
      let src = `<b class="ell">${esc(s.from === "product" ? name : s.role)}</b>`;
      if (s.from === "product") src = `<b class="ell">${esc(name)}</b>`;
      if (s.from === "shop") src = `<span class="muted">Tự bốc trong mục HuyK cửa hàng</span>`;
      if (s.from === "split") src = `<span class="muted">Trên: HuyK cửa hàng · Dưới: ${esc(name)}</span>`;
      if (s.from === "craft" && !p) {
        src = `<span class="muted">Chọn mã sản phẩm</span>`;
      } else if (s.from === "craft" && needOrigin) {
        src = `<span class="muted">Chọn nguồn chế tác</span>`;
      } else if (s.from === "craft") {
        const seqOn = !!current?.sequential;
        src = `<select class="a4-craft-pick" data-a4="craft" data-i="${i}" aria-label="${esc(s.role)}">
            <option value="seq" ${seqOn ? "selected" : ""}>Theo thứ tự công đoạn</option>
            ${steps.map((st) => `<option value="${esc(st.step)}" ${!seqOn && current?.step === st.step ? "selected" : ""}>${esc(st.label)}</option>`).join("")}
          </select>${seqOn || !steps.length ? "" : `<button class="small-btn" type="button" data-a4="roll" data-i="${i}" title="Đổi công đoạn">↻</button>`}`;
      } else if (s.from === "huyk") {
        const borrowed = huykBorrowedStep(slots, i, draft);
        if (borrowed.near && borrowed.step) {
          const stepLabel = steps.find((x) => x.step === borrowed.step)?.label || borrowed.step;
          src = `<span class="muted">Theo ${esc(borrowed.near.role)} · ${esc(stepLabel)}</span>`;
        } else {
          src = `<span class="muted">Ngẫu nhiên</span>`;
        }
      }
      const stepSec = s.from === "craft" && current?.sequential ? stepSecs[Math.min(s.at, stepSecs.length - 1)] || 0 : 0;
      const stepNote = stepSec ? `<span class="muted">· ${stepSec}s/công đoạn</span>` : "";
      return `<div class="a4-slot"><div class="a4-slot-head"><span class="a4-kind">${esc(s.role)}</span>${secBox}<span class="slot-src">${src}${stepNote}</span></div></div>`;
    }).join("")}`;
  root.querySelectorAll("select.a4-craft-pick").forEach((el) => combo(el, { compact: true }));
}

function onA4Change(e) {
  const act = e.target.dataset.a4;
  const draft = st.a4;
  if (!draft || !act) return;
  const i = Number(e.target.dataset.i);
  const slots = withSlotIndex(draft.slots);
  const slot = slots[i];
  if (act === "kind") {
    const kind = A4_KINDS.find((k) => k.key === e.target.value);
    if (!kind) return;
    draft.slots = withSlotIndex(draft.slots.map((s, n) => n === i ? { from: kind.from, variant: kind.variant } : s));
    applySlotSeconds(draft);
    const next = withSlotIndex(draft.slots)[i];
    if (next.from === "craft" && !draft.craft?.[next.at]) {
      const step = stepsFor(productOf(), draft)[0];
      if (step) draft.craft[next.at] = { step: step.step, name: step.label, at: next.at, origin: draft.craftOrigin || null };
    }
  } else if (act === "craft" && slot?.from === "craft" && e.target.value) {
    const p = productOf();
    const val = e.target.value;
    if (val === "seq") {
      enableCraftSeq(draft, p, slot.at, true);
    } else {
      const step = stepsFor(p, draft).find((s) => s.step === val);
      enableCraftSeq(draft, p, slot.at, false);
      draft.craft[slot.at] = { ...(draft.craft[slot.at] || {}), step: val, name: step?.label || val, at: slot.at, sequential: false, origin: draft.craftOrigin || null };
    }
  } else if (act === "sec" && slot && slot.from !== "outro") {
    const sec = Number(e.target.value);
    draft.slots = slots.map((s, n) => n === i ? { ...s, manualSec: sec > 0 ? Math.round(sec * 10) / 10 : 0 } : s);   // xoá trống = trả về chia đều
    applySlotSeconds(draft);
    paintA4();
    return;
  } else return;
  paintA4();
  liveA4(i);
  if (slot?.from === "craft") {
    withSlotIndex(draft.slots).forEach((s, n) => { if (s.from === "huyk") liveA4(n); });
  }
}

async function onA4Click(e) {
  const btn = e.target.closest("[data-a4]");
  const draft = st.a4;
  if (!btn || !draft || btn.tagName !== "BUTTON") return;
  const p = productOf();
  if (btn.dataset.a4 === "origin") {
    const origin = btn.dataset.origin;
    if (!warehouseKeys(p).includes(origin)) return;
    draft.craftOrigin = origin;
    draft.craftOriginPicked = true;
    draft.craft = seedCraft(draft.slots, p, null, origin);
    paintA4();
    withSlotIndex(draft.slots).forEach((s, n) => { if (s.from === "craft" || s.from === "huyk") liveA4(n); });
    return;
  }
  if (btn.dataset.a4 === "roll") {
    const slot = withSlotIndex(draft.slots)[Number(btn.dataset.i)];
    if (!slot) return;
    if (slot.from === "craft") {
      const seq = !!draft.craft?.[slot.at]?.sequential;
      const ordered = stepsFor(p, draft);
      const cur = draft.craft?.[slot.at]?.step;
      const idx = ordered.findIndex((s) => s.step === cur);
      const step = ordered[(idx + 1) % ordered.length] || ordered[0];
      if (step) {
        draft.craft[slot.at] = { ...(draft.craft[slot.at] || {}), step: step.step, name: step.label, at: slot.at };
        if (seq) applyCraftChain(draft, p, slot.at);
      }
    } else return;
    paintA4();
    if (slot.from === "craft" && draft.craft?.[slot.at]?.sequential) {
      withSlotIndex(draft.slots).forEach((s, n) => { if (s.from === "craft" || s.from === "huyk") liveA4(n); });
    } else {
      liveA4(Number(btn.dataset.i));
      withSlotIndex(draft.slots).forEach((s, n) => { if (s.from === "huyk") liveA4(n); });
    }
    return;
  }
  paintA4();
  const open = store.job?.a4_line && store.job.sku === draft.sku;
  if (!open) return;
  for (const [i, slot] of withSlotIndex(draft.slots).entries()) {
    if (slot.from === "craft" || slot.from === "huyk") await liveA4(i);
  }
}

function sortStepRows(rows) {
  return rows.sort((a, b) => {
    const ia = Number.isFinite(a.idx) ? a.idx : 999;
    const ib = Number.isFinite(b.idx) ? b.idx : 999;
    return ia - ib;
  });
}

function metaFromClips(clips) {
  const by = new Map();
  const origins = {};
  let finalClips = 0;
  let heroClips = 0;
  for (const c of clips || []) {
    const step = c.craft_step;
    if (step && step !== "hoan_thien" && step !== "__unsorted") {
      const row = by.get(step) || { step, label: c.step_label || step, clips: 0, idx: Number.POSITIVE_INFINITY };
      row.clips += 1;
      if (c.step_label) row.label = c.step_label;
      const idx = Number(c.step_index);
      if (Number.isFinite(idx) && idx < row.idx) row.idx = idx;
      by.set(step, row);
      const origin = c.craft_origin || "legacy";
      const omap = origins[origin] || (origins[origin] = new Map());
      const orow = omap.get(step) || { step, label: row.label, clips: 0, idx: Number.POSITIVE_INFINITY };
      orow.clips += 1;
      if (c.step_label) orow.label = c.step_label;
      if (Number.isFinite(idx) && idx < orow.idx) orow.idx = idx;
      omap.set(step, orow);
    }
    if (c.craft_step === "hoan_thien" || (c.roles?.product_final || 0) >= 0.5) finalClips += 1;
    if ((c.roles?.product_hero || 0) >= 0.5) heroClips += 1;
  }
  const step_detail = sortStepRows([...by.values()]);
  const origin_detail = {};
  for (const [o, map] of Object.entries(origins)) origin_detail[o] = sortStepRows([...map.values()]);
  return {
    step_detail,
    origin_detail,
    step_labels: step_detail.map((x) => x.label),
    steps: step_detail.map((x) => x.step),
    has_final: finalClips > 0,
    final_clips: finalClips,
    hero_clips: heroClips,
  };
}

function paintProductHint() {
  const p = productOf();
  const labels = Array.isArray(p?.step_labels) ? p.step_labels.filter(Boolean) : [];
  const el = $("product-steps");
  if (!el) return;
  if (!p) {
    el.textContent = "Chỉ hiện mã đủ ≥3 công đoạn chế tác.";
    return;
  }
  el.textContent = labels.length ? `${labels.length} công đoạn` : `${p.clips || 0} clip`;
}

let _metaSeq = 0;
async function fillProductMeta(sku) {
  if (!sku) return;
  const seq = ++_metaSeq;
  try {
    const page = await api.library({ sku, limit: 1200 });
    if (seq !== _metaSeq) return;
    const clips = page.clips || [];
    const keep = (store.boot.library || []).filter((c) => c.product_set !== sku);
    store.boot.library = [...clips, ...keep];
    store.boot._libSku = sku;
    const p = productOf();
    if (p && clips.length) {
      const meta = metaFromClips(clips);
      if (Object.keys(p.origin_detail || {}).length) {
        const { origin_detail, step_detail, step_labels, steps, ...rest } = meta;
        Object.assign(p, rest);
      } else Object.assign(p, meta);
    }
    paintProductHint();
    paintA4();
  } catch {
    paintProductHint();
  }
}

function showSteps() {
  const p = productOf();
  if (st.a4 && p && st.a4.sku !== p.sku) st.a4 = null;
  if (!p) st.a4 = null;
  paintProductHint();
  paintA4();
  if (p) fillProductMeta(p.sku);
}

async function makeVoice(btn) {
  const script = $("script-input").value.trim();
  if (!script) { toast("Vui lòng chọn kịch bản"); return; }
  if (script.length < 10) { toast("Kịch bản quá ngắn"); return; }
  btn.disabled = true; btn.textContent = "⏳ Đang tạo…";
  try {
    const r = await api.studioVoice({ script, voice: $("omni-voice").value || "", lang: st.lang, content_id: st.content?.id || null });
    st.voice = { ...r, text: script };
    paintVoice();
    $("voice-player").querySelector("audio")?.play().catch(() => {});
  } catch (err) { toast(`Tạo voice: ${err.message}`); } finally { btn.disabled = false; btn.textContent = "🎙 Tạo voice"; }
}

let _bgmAudio = null;
let _bgmPlaying = "";
let _musicQuery = "";
let _musicBusy = false;

function stopMusicPreview() {
  if (_bgmAudio) {
    _bgmAudio.pause();
    _bgmAudio = null;
  }
  _bgmPlaying = "";
}

function toggleMusicPreview(id) {
  if (_bgmPlaying === id && _bgmAudio) {
    stopMusicPreview();
    paintScriptAudio(true);
    return;
  }
  stopMusicPreview();
  _bgmPlaying = id;
  const audio = new Audio(media(`/api/music/${encodeURIComponent(id)}/audio`));
  audio.addEventListener("ended", () => {
    if (_bgmPlaying === id) {
      _bgmPlaying = "";
      paintScriptAudio(true);
    }
  });
  audio.addEventListener("error", () => {
    if (_bgmPlaying === id) {
      _bgmPlaying = "";
      paintScriptAudio(true);
    }
    toast("Không phát được file nhạc này");
  });
  _bgmAudio = audio;
  audio.play().catch(() => {
    _bgmPlaying = "";
    paintScriptAudio(true);
  });
  paintScriptAudio(true);
}

export function paintScriptAudio(force = false) {
  const box = $("script-audio");
  if (!box) return;
  const c = { ...(store.boot?.settings_defaults || {}), ...(store.draftSettings || {}), ...(store.job?.settings || {}) };
  const tracks = store.boot?.music || [];
  const vol = Number(c.music_volume ?? 0.32);
  const selected = c.music_track && c.music_track !== "default" ? c.music_track : "";
  const q = _musicQuery.trim().toLowerCase();
  const filtered = q ? tracks.filter((t) => (t.name || "").toLowerCase().includes(q) || (t.id || "").toLowerCase().includes(q)) : tracks;
  const renderKey = JSON.stringify([tracks.length, tracks[0]?.id || "", selected, vol, _musicQuery, _bgmPlaying, _musicBusy, !!store.busy]);
  if (!force && box.dataset.renderKey === renderKey) return;
  box.dataset.renderKey = renderKey;

  const listEl = box.querySelector(".music-list");
  const prevScroll = listEl ? listEl.scrollTop : 0;
  const hadSearchFocus = document.activeElement?.id === "music-search";
  const selStart = hadSearchFocus ? document.activeElement.selectionStart : null;
  const selEnd = hadSearchFocus ? document.activeElement.selectionEnd : null;

  const rowsHtml = filtered.map((t) => {
    const on = selected === t.id;
    const playing = _bgmPlaying === t.id;
    const dur = t.duration > 0 ? `<small>${fmt(t.duration)}</small>` : "";
    return `<div class="music-row${on ? " on" : ""}">
      <button type="button" class="music-pick" data-music="${esc(t.id)}" ${store.busy ? "disabled" : ""}>
        <span class="ell">${esc(t.name)}</span>${dur}
      </button>
      <button type="button" class="music-play${playing ? " playing" : ""}" data-music-play="${esc(t.id)}" title="${playing ? "Dừng nghe thử" : "Nghe thử"}" aria-label="${playing ? "Dừng nghe thử" : "Nghe thử"}">${playing ? "⏸" : "▶"}</button>
    </div>`;
  }).join("");

  box.innerHTML = `<div class="music-tools">
      <input id="music-search" class="in" type="search" value="${esc(_musicQuery)}" placeholder="Tìm nhạc từ R2 (${tracks.length} bài)…" aria-label="Tìm nhạc nền">
      <button type="button" class="small-btn music-refresh" id="music-refresh-btn" title="Tải lại danh sách nhạc từ R2" ${_musicBusy ? "disabled" : ""}>${_musicBusy ? "…" : "↻"}</button>
    </div>
    <div class="music-list">
      <button type="button" class="opt music-auto${!selected ? " on" : ""}" data-music="" ${store.busy ? "disabled" : ""}>
        <b>Ngẫu nhiên · mỗi video một bài</b><small>${tracks.length ? `${tracks.length} bài trên R2` : ""}</small>
      </button>
      ${rowsHtml || `<p class="hint" style="padding:6px 2px">${_musicBusy ? "Đang tải danh sách nhạc từ R2…" : tracks.length ? "Không tìm thấy bài phù hợp." : "Chưa có nhạc nền trên R2."}</p>`}
    </div>
    <div class="field">Âm lượng nhạc<div class="range-row">
      <input type="range" min="0" max="0.8" step="0.02" value="${vol}" data-music-vol ${store.busy ? "disabled" : ""}><output>${Math.round(vol * 100)}%</output></div></div>
    <p class="hint">Chưa chọn bài thì mỗi video lấy một bài khác nhau. Có giọng thì nhạc tự hạ.</p>`;

  const newList = box.querySelector(".music-list");
  if (newList && prevScroll) newList.scrollTop = prevScroll;
  if (hadSearchFocus) {
    const inp = $("music-search");
    if (inp) {
      inp.focus();
      if (selStart !== null && selEnd !== null) inp.setSelectionRange(selStart, selEnd);
    }
  }

  const pick = (partial) => {
    store.draftSettings = { ...(store.draftSettings || {}), ...partial };
    if (store.job && !store.busy) actions.settings(partial);
    else paintScriptAudio(true);
  };
  box.querySelector("#music-search")?.addEventListener("input", (e) => {
    _musicQuery = e.target.value;
    paintScriptAudio(true);
  });
  box.querySelector("#music-refresh-btn")?.addEventListener("click", async () => {
    _musicBusy = true;
    paintScriptAudio(true);
    try {
      const r = await api.music(true);
      if (Array.isArray(r?.tracks)) {
        store.boot = { ...(store.boot || {}), music: r.tracks };
        toast(`Đã tải ${r.tracks.length} bài nhạc từ R2`, false);
      }
    } catch (err) {
      toast(`Tải nhạc R2: ${err.message}`);
    } finally {
      _musicBusy = false;
      paintScriptAudio(true);
    }
  });
  box.querySelectorAll("[data-music]").forEach((btn) => btn.addEventListener("click", () => {
    stopMusicPreview();
    pick({ music_track: btn.dataset.music });
  }));
  box.querySelectorAll("[data-music-play]").forEach((btn) => btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMusicPreview(btn.dataset.musicPlay);
  }));
  const range = box.querySelector("[data-music-vol]");
  range?.addEventListener("input", () => {
    const out = range.parentElement?.querySelector("output");
    if (out) out.textContent = `${Math.round(Number(range.value) * 100)}%`;
  });
  range?.addEventListener("change", () => pick({ music_volume: Number(range.value) }));
}

export async function initScriptPanel(signal) {
  Object.assign(st, { items: [], content: null, voice: null, scriptAtVoice: "", fam: "", lang: "vi", trSeq: 0, a4: null, signal });
  combo($("product-select"), { favoritesKey: "sku", favoritesUrl: "/api/v1/me/favorite-skus" });
  // Load yêu thích của user hiện tại (store in-memory, dropdown tự re-render khi có).
  import("./combo.js").then(({ FavoritesStore }) => FavoritesStore.load("sku", "/api/v1/me/favorite-skus")).catch(() => {});
  combo($("content-select"));
  combo($("template-select"));
  $("fam-select").addEventListener("change", (e) => { st.fam = e.target.value; contentOptions(); });
  $("content-select").addEventListener("change", (e) => pickContent(e.target.value));
  $("add-script-btn").addEventListener("click", () => {
    const f = $("add-script-form");
    f.classList.toggle("hidden");
    if (!f.classList.contains("hidden")) {
      if (st.fam) $("as-family").value = st.fam;
      $("as-lang").value = st.lang || "vi";
      $("as-script").focus();
    }
  });
  $("as-cancel").addEventListener("click", () => { $("add-script-form").classList.add("hidden"); $("as-script").value = ""; $("as-hint").textContent = ""; });
  $("as-save").addEventListener("click", saveNewScript);
  $("lang-select").addEventListener("change", (e) => { st.lang = e.target.value; st.voice = null; contentOptions(); applyLang(); });
  contentOptions();
  $("script-input").addEventListener("input", paintVoice);
  $("product-select").addEventListener("change", () => { showSteps(); });
  $("template-select").addEventListener("change", (e) => { st.a4 = null; if (e.isTrusted) st.autoA5 = ""; showSteps(); });
  $("a4-route").addEventListener("change", onA4Change);
  $("a4-route").addEventListener("click", onA4Click);
  $("a2-opts").addEventListener("change", (e) => {
    if (e.target.dataset && "a2heygen" in e.target.dataset) {
      st.a2heygen = e.target.checked;
      localStorage.setItem("vcb.a2heygen", st.a2heygen ? "1" : "0");
      return;
    }
    if (e.target.dataset && "a2free" in e.target.dataset) {
      st.a2free = e.target.checked;
      localStorage.setItem("vcb.a2free", st.a2free ? "1" : "0");
      paintLine();
      return;
    }
    const k = e.target.dataset?.a2src;
    if (k) st.a2[k] = e.target.checked;
  });
  api.a2Status().then((d) => {
    st.a2status = d;
    if (!d?.vcbi?.enabled) st.a2.vcbi = false;
    paintLine();
  }).catch(() => {});
  fetch("/api/a4/huyk").then((r) => r.json()).then((d) => {
    st.huyk = d.actions || [];
    if (st.a4 && !(st.a4.huyk || []).some((h) => h?.name)) st.a4 = null;
    paintA4();
  }).catch(() => {});
  $("build-btn").addEventListener("click", () => {
    if (!$("script-input").value.trim()) { toast("Vui lòng chọn kịch bản"); return; }   // chưa chọn kịch bản mà bấm dựng
    const useVoice = st.voice && !voiceStale();
    if (st.voice && !useVoice && !confirm("Kịch bản đã sửa sau khi tạo voice. Dựng không dùng voice này (tự lồng tiếng lại)?")) return;
    if (isA2Line()) {                    // A2: server dùng công thức A2 nội bộ, footage theo nội dung từng cảnh
      const srcs = { ...st.a2 };
      if (st.a2free) A2_PAID.forEach((k) => { srcs[k] = false; });
      if (!Object.values(srcs).some(Boolean)) { toast("Chọn ít nhất một nguồn footage"); return; }
      actions.build({ script: $("script-input").value, sku: $("product-select").value, template_id: "auto", line: "A2",
        plan: { sources: srcs, free: st.a2free, heygen: a2HeygenOn() }, planner: "rules", content_id: st.content?.id || null,
        voice_track: useVoice ? st.voice.audio : null, lang: st.lang, settings: store.draftSettings || null,
        preview: true, web_search: true, ai_images: srcs.ai });
      return;
    }
    const picked = $("template-select").value;
    if (!picked) { toast("Chọn template trước khi dựng"); return; }
    const line = lineOf();
    const prod = productOf();
    if (line === "A4" && needsOrigin(st.a4?.slots) && warehouseKeys(prod).length && !st.a4?.craftOrigin) { toast("Chọn HuyK chế tác hoặc Thợ xưởng trước"); return; }
    if (line === "A1" && needsProduct(selectedTemplate()) && !prod) { toast("Template này cần gắn mã sản phẩm có footage"); return; }
    const voiceId = $("omni-voice")?.value || "";
    actions.build({ script: $("script-input").value, sku: $("product-select").value,
      template_id: picked,
      line, plan: line === "A4" ? a4Payload() : null, planner: "rules", content_id: st.content?.id || null, voice_track: useVoice ? st.voice.audio : null, lang: st.lang,
      settings: { ...(store.draftSettings || {}), ...(voiceId ? { voice_id: voiceId } : {}) },
      // fast 360p draft while editing; HD from the Xuất menu. A1 is built on pictures found for its lines.
      // A1 bản tin: AI pictures follow its own rules (data/a1-news.json → hinh → anh_minh_hoa → anh_ai)
      preview: true, web_search: line === "A1" || line === "A5", ai_images: st.content?.format === "ban_tin" ? null : false });
  });
  paintScriptAudio();
  api.content({ take: 500, lite: false }).then((lib) => {
    st.items = lib.items || [];
    contentOptions();
    const want = new URLSearchParams(location.search).get("content");
    const picked = want && st.items.find((c) => c.id === want);
    if (picked) focusSaved(picked);
  }).catch(() => { st.items = []; contentOptions(); });
  api.voiceStatus().then((vs) => { st.omni = vs.omni; st.hv = hvOf(vs); paintVoice(); }).catch(() => {});
  const poll = setInterval(async () => {
    if (signal?.aborted || st.hv?.voices?.length) return clearInterval(poll);
    if (document.hidden || !location.hash.startsWith("#/studio")) return;   // không ai xem Studio
    await refreshVoices();
    if (st.hv?.voices?.length) clearInterval(poll);
  }, 5000);
  signal?.addEventListener("abort", () => clearInterval(poll), { once: true });
  paintVoice();
  const q = new URLSearchParams(location.search);
  if (q.get("sku") && store.boot.products.some((p) => p.sku === q.get("sku"))) { $("product-select").value = q.get("sku"); showSteps(); }
}

export function renderScriptPanel(s) {
  $("build-btn").disabled = !!s.busy;
  if (s.job?.lang && $("market-chip")) $("market-chip").textContent = s.job.lang.toUpperCase();
}
