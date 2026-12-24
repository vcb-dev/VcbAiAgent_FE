// Nghiên cứu đối thủ: theo dõi kênh → TikHub crawl → AI gắn tag, chấm win / đang lên → gợi ý hôm nay
// → đọc kịch bản (phụ đề / Whisper / Gemini) → AI viết 3 bản HuyK → lưu vào Kho content / dựng video.
// File này giữ trạng thái, thao tác và trang làm việc của một video; phần vẽ các tab ở research-views.js.
import { api, esc, swr, toast, topicName, topicsForFamily } from "./admin-api.js";
import * as DR from "./date-range.js";
import { chips, FAMN, I, PF, TABS, ago, askBox, channelsView, cov, discoverView, dur, formulaView, img, k, lessonsView, markBox, peekView, pfc, results, rows, times,
  todayView, videosView, working } from "./research-views.js";

const ROLE = { HOOK: "a5", HUYK: "a3", CHE_TAC: "a4", MONTAGE: "a4", HOAN_THIEN: "a2", NOI_DUNG: "a1", CHIA_DOI: "a3", OUTRO: "a1" };
const FILTERS = { ch: "", pf: "", fam: "", topic0: "", fresh: false, q: "" };
const st = { ...FILTERS, tab: "", seg: "win", sort: "x", ffam: "", lfam: "", lform: null, lbusy: "", chLabel: "", chSort: "", dr: DR.load("research", "30d"), shown: 48, key: null, peek: null, busy: "", fbusy: "",
  link: "", limit: null, times: null, adding: "", note: null, open: new Set(), find: { pf: "tiktok", word: "", days: 30, busy: false, res: null, err: "" } };
// video đã mở xem trên máy này: hết nhãn "Mới"
const SEEN = "rs-seen";
const seen = new Set((() => { try { return JSON.parse(localStorage.getItem(SEEN) || "[]"); } catch { return []; } })());
const sawIt = (key) => { if (seen.has(key)) return; seen.add(key); try { localStorage.setItem(SEEN, JSON.stringify([...seen].slice(-1500))); } catch { /* chế độ riêng tư */ } };
// lựa chọn riêng của từng video: mở video khác là về mặc định (null = theo lượt viết trước của video đó)
// lỗi của trình duyệt là tiếng Anh: nói lại cho dễ hiểu
const vi = (err) => (/failed to fetch|networkerror|load failed/i.test(err.message) ? "Mất kết nối với máy chủ, kiểm tra mạng rồi thử lại" : /^(bad gateway|service unavailable|gateway time-?out|internal server error)$/i.test((err.message || "").trim()) ? "Máy chủ đang bận hoặc vừa khởi động lại, thử lại sau ít phút" : err.name === "NotAllowedError" ? "Trình duyệt chưa cho phép chép, hãy bôi đen rồi chép tay" : err.message);
const oops = (err) => toast(vi(err), true);
let keepNote = () => {};                                           // ghi chú gõ dở: lưu trước khi rời video
const resetVideo = () => keepNote() || Object.assign(st, { opt: 0, rtab: null, fam2: "", topic: "", sku: null, secs: null, purpose: "", fsel: null, dbase: "", dnotes: "", note: null, miss: false });
resetVideo();

const METAL_OPT = [["auto", "Giữ như ảnh gốc"], ["s925", "Bạc S925"], ["k10", "Vàng 10K"], ["k14", "Vàng 14K"], ["k18", "Vàng 18K"], ["pt950", "Bạch kim PT950"]];
const BG_OPT = [["marble", "Nền cẩm thạch"], ["velvet", "Đế nhung đen"], ["white", "Nền trắng TMĐT"], ["hand", "Đeo trên người"]];
const num1 = (n, d = 2) => (n == null ? "—" : Number(n).toLocaleString(globalThis.VCB_LOC || "vi-VN", { maximumFractionDigits: d }));
const fmtUsd = (n) => n.toLocaleString(globalThis.VCB_LOC || "vi-VN", { maximumFractionDigits: 2 });
function videoBox(e, busy) {
  const k = st.kling || {};
  const vids = e.videos || [];
  const res = st.vres || "1080p", mot = st.vmot || "turn";
  const u = (k.units || {})[res] || 0;
  const ctl = !k.configured ? `<span class="small muted">Thêm <b>KLING_API_KEY</b> ở Cài đặt › Khoá kết nối để tạo video ${k.duration || 10}s từ ảnh render.</span>`
    : `<div class="rs-vctl"><select class="in" data-dx="vmot" aria-label="Chuyển động">${Object.entries(k.motions || {}).map(([m, l]) => `<option value="${m}" ${m === mot ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <select class="in" data-dx="vres" aria-label="Độ phân giải">${Object.keys(k.units || {}).map((r) => `<option value="${r}" ${r === res ? "selected" : ""}>${r}</option>`).join("")}</select>
        <span class="small muted">${k.duration}s · ${u} đơn vị ≈ ${fmtUsd(u * 0.098)}–${fmtUsd(u * (k.unit_usd || 0.14))} USD${(k.worn || []).includes(mot) ? " + ảnh đeo Gemini ≈ 0,13 USD" : ""}</span>
        <button class="btn" type="button" data-dvideo="${esc(e.id)}" ${busy ? "disabled" : ""}>🎬 Tạo video ${k.duration}s</button></div>`;
  return `<div class="pad rs-sec"><span class="rs-h">Video sản phẩm (Kling 3.0, không tiếng)</span>${ctl}
    ${vids.length ? `<div class="rs-vids">${vids.map((x) => `<figure><video src="/${esc(x.file)}" controls loop muted playsinline preload="metadata"></video>
      <figcaption class="small muted">${esc(x.motion_label)} · ${esc(x.resolution)} · ${esc(x.at.slice(5))}${x.clip_id ? " · ✓ đã vào kho Tải lên" : ""} · <a href="/${esc(x.file)}" download>Tải</a></figcaption></figure>`).join("")}</div>` : ""}</div>`;
}
// mặc định chọn hai khung giữa video; ít khung quá (chỉ có ảnh bìa) thì chọn khung đầu
const pickFrames = (fr) => new Set(fr.length > 3 ? fr.slice(2, 4) : fr.slice(0, 1));
function designPanel(v) {
  const j = v.design_job || {};
  const busy = j.state === "running" || j.state === "queued";
  const fr = v.frames || [];
  if (!st.fsel) st.fsel = pickFrames(fr);
  const base = (v.designs || []).find((x) => x.id === st.dbase);
  const frameBox = fr.length ? `<div class="rs-frames">${fr.map((f) => `<button type="button" class="rs-frame${st.fsel.has(f) ? " on" : ""}" data-frame="${esc(f)}" aria-pressed="${st.fsel.has(f)}">${img("/" + f)}<i>${st.fsel.has(f) ? "✓" : ""}</i></button>`).join("")}</div>
      <span class="small muted">Chọn 1–4 khung thấy sản phẩm rõ nhất (đang chọn ${st.fsel.size}).</span>`
    : `<button class="btn" type="button" data-rframes ${st.fbusy === v.key ? "disabled" : ""}>${st.fbusy === v.key ? "Đang cắt khung hình…" : "Lấy khung hình từ video"}</button>
       <span class="small muted">Ảnh bìa thường không thấy rõ sản phẩm, nên lấy 8 khung hình trong video để chọn.</span>`;
  const form = `<div class="pad rs-sec">
      ${base ? `<div class="rs-basebar"><img src="/${esc(base.sketch)}" alt=""><span class="grow"><b>Biến tấu từ bản ${esc(base.at.slice(5))}</b><span class="small muted">AI vẽ lại từ bản thiết kế này theo ghi chú</span></span><button class="btn sm" type="button" data-dbase="">Bỏ</button></div>` : frameBox}
      ${base ? "" : `<div class="rs-modes" role="radiogroup" aria-label="Kiểu vẽ lại">${[["copy", "Vẽ lại giống 100%", "Giữ nguyên từng chi tiết của mẫu gốc"], ["improve", "Vẽ lại có cải tiến", "Giữ nhận diện mẫu, cải tiến nhẹ 2–3 điểm, đánh dấu ★"]].map(([k2, l, h]) => `<button type="button" role="radio" class="rs-mode${(st.dmode || "copy") === k2 ? " on" : ""}" aria-checked="${(st.dmode || "copy") === k2}" data-dmode="${k2}"><b>${l}</b><span class="small muted">${h}</span></button>`).join("")}</div>`}
      <div class="rs-ctl" style="padding:0;border:0">
        <label class="small muted">Kim loại<select class="in" data-dx="dmetal">${METAL_OPT.map(([k2, l]) => `<option value="${k2}" ${(st.dmetal || "auto") === k2 ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="small muted">Ảnh render<select class="in" data-dx="dbg">${BG_OPT.map(([k2, l]) => `<option value="${k2}" ${(st.dbg || "marble") === k2 ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="small muted">Kiểu bản vẽ<select class="in" data-dx="dstyle"><option value="tech" ${(st.dstyle || "tech") === "tech" ? "selected" : ""}>Bản vẽ kỹ thuật 3 hình chiếu</option><option value="watercolor" ${st.dstyle === "watercolor" ? "selected" : ""}>Phác thảo màu nước</option></select></label></div>
      <label class="small muted">${base ? "Biến tấu theo HuyK (bắt buộc)" : "Biến tấu theo HuyK (tuỳ chọn)"}<textarea class="in" id="rs-dnotes" rows="2" maxlength="600" placeholder="vd: đổi đá chủ sang moissanite 8 li, thêm họa tiết rồng, làm bản nam bản rộng 6 li">${esc(st.dnotes || "")}</textarea></label>
      <div class="rs-foot"><span class="small muted">${busy ? `${esc(j.step || "Đang chờ")}…` : j.state === "error" ? `<span style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>` : "Bản vẽ → ảnh render → nguyên vật liệu · khoảng 1 phút · ≈ 0,3 USD"}</span><div style="flex:1"></div>
        <button class="btn pri" type="button" data-rdesign ${busy || (!base && (fr.length ? !st.fsel.size : !v.thumb)) ? "disabled" : ""}>${busy ? "AI đang vẽ…" : base ? "Vẽ bản biến tấu" : "Vẽ thiết kế + tính nguyên liệu"}</button></div></div>`;
  const card = (e) => {
    const b = e.bom || {}, c = e.calc || {};
    const w = (c.weights || []).find((x) => x.chosen) || {};
    return `<article class="rs-design"><div class="pad rs-dimgs"><a href="/${esc(e.sketch)}" target="_blank" rel="noopener"><img src="/${esc(e.sketch)}" alt="Bản thiết kế"><span>Bản thiết kế</span></a>
        <a href="/${esc(e.render)}" target="_blank" rel="noopener"><img src="/${esc(e.render)}" alt="Ảnh render"><span>Ảnh render</span></a></div>
      ${videoBox(e, busy)}
      <div class="pad rs-sec"><div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b class="rs-title">${esc(b.product || "")}</b><span class="rs-tag ${e.mode === "improve" ? "content" : ""}">${e.base ? "BIẾN TẤU" : e.mode === "improve" ? "CẢI TIẾN" : "GIỐNG 100%"}</span><span class="small muted">${esc(e.at)}${e.notes ? " · biến tấu: " + esc(e.notes) : ""}</span></div>
        <p class="small" style="margin:0">${esc(b.summary || "")}</p>
        <span class="small muted">Ảnh gốc theo AI: <b>${esc(b.metal_guess || "—")}</b>${b.plating ? ` · Xi / mạ: ${esc(b.plating)}` : ""} · Độ tin cậy số đo: <b>${esc(b.confidence || "—")}</b></span></div>
      <div class="pad rs-sec"><span class="rs-h">Kim loại</span>
        <div class="rs-kv"><span>Thể tích kim loại</span><b class="mono">${num1(c.volume_mm3, 1)} mm³</b>
          <span>Trọng lượng (${esc(e.metal_label)})</span><b class="mono" style="color:var(--accent)">${num1(w.grams)} g · ${num1(w.chi)} chỉ</b></div>
        <table class="ctab rs-bt"><thead><tr><th>Bộ phận</th><th class="num">Thể tích</th><th class="num">${esc(e.metal_label)}</th><th>Cách ước</th></tr></thead>
          <tbody>${(b.parts || []).map((p) => `<tr><td>${esc(p.name)}</td><td class="num mono">${num1(p.volume_mm3, 1)} mm³</td><td class="num mono">${num1(p.grams)} g</td><td class="small muted">${esc(p.how || "")}</td></tr>`).join("")}</tbody></table>
        <div class="rs-alloys">${(c.weights || []).map((x) => `<button type="button" class="rs-alloy${x.chosen ? " on" : ""}" data-dmetal="${x.key}" data-did="${esc(e.id)}"><span>${esc(x.label)}</span><b class="mono">${num1(x.grams)} g</b><small>${num1(x.chi)} chỉ</small></button>`).join("")}</div></div>
      <div class="pad rs-sec"><span class="rs-h">Đá · tổng ${c.stone_count || 0} viên · ${num1(c.ct_total, 3)} ct</span>
        <table class="ctab rs-bt"><thead><tr><th>Vị trí</th><th>Loại đá</th><th>Dáng</th><th class="num">Kích thước</th><th class="num">SL</th><th class="num">ct / viên</th><th class="num">Tổng ct</th><th>Cách gắn</th></tr></thead>
          <tbody>${(c.stones || []).map((s) => `<tr><td>${esc(s.role)}</td><td>${esc(s.type)}${s.color ? `<span class="small muted" style="display:block">${esc(s.color)}</span>` : ""}</td><td>${esc(s.shape)}</td><td class="num mono">${esc(s.size)}</td><td class="num mono">${s.count}</td><td class="num mono">${num1(s.ct_each, 3)}</td><td class="num mono">${num1(s.ct_total, 3)}</td><td>${esc(s.setting)}</td></tr>`).join("")}</tbody></table></div>
      ${(b.changes || []).length ? `<div class="pad rs-sec"><span class="rs-h">Điểm cải tiến so với mẫu gốc</span>${b.changes.map((x) => `<div class="rs-why"><b class="small" style="color:var(--accent)">★</b><span>${esc(x)}</span></div>`).join("")}</div>` : ""}
      ${(b.specs || []).length ? `<div class="pad rs-sec"><span class="rs-h">Thông số sản xuất</span><div class="rs-kv">${b.specs.map((x) => `<span>${esc(x.name)}</span><b>${esc(x.value)}</b>`).join("")}</div></div>` : ""}
      ${(b.findings || []).length ? `<div class="pad rs-sec"><span class="rs-h">Phụ kiện</span><div class="rs-kv">${b.findings.map((x) => `<span>${esc(x.name)} × ${x.qty}</span><b>${esc(x.spec)}</b>`).join("")}</div></div>` : ""}
      ${(b.processes || []).length ? `<div class="pad rs-sec"><span class="rs-h">Công đoạn</span>${b.processes.map((x, i) => `<div class="rs-why"><b class="mono small">${i + 1}</b><span><b>${esc(x.step)}</b> · ${esc(x.note)}</span></div>`).join("")}</div>` : ""}
      ${(b.notes || []).length ? `<div class="pad rs-sec"><span class="rs-h">Lưu ý</span>${b.notes.map((x) => `<div class="rs-why"><i></i><span>${esc(x)}</span></div>`).join("")}</div>` : ""}
      <div class="pad rs-foot"><span class="small muted">Số đo ước từ ảnh: thợ cần đo / dựng CAD lại trước khi đúc. Trọng lượng = thể tích × tỷ trọng hợp kim; carat theo công thức kích thước × tỷ trọng đá.</span><div style="flex:1"></div>
        <button class="btn" type="button" data-dbase="${esc(e.id)}">Biến tấu từ bản này</button></div></article>`;
  };
  return form + ((v.designs || []).map(card).join("") || '<div class="empty">Chưa có bản thiết kế. Chọn khung hình rồi bấm “Vẽ thiết kế + tính nguyên liệu”.</div>');
}

const ROLE_VI = { NOI_DUNG: "NỘI DUNG", DICH_VU: "DỊCH VỤ", CAM_XUC: "CẢM XÚC", CHOT: "CHỐT" };
// product videos (only visuals / product intro) default to Redesign; story videos with dialogue to Convert content
const modeOf = (v) => st.rtab || ((v && v.tags && v.tags.kind) === "product" ? "design" : "script");

// tuyến và chủ đề đang chọn cho video: người vừa chọn → lượt viết trước → tag của AI → chủ đề đầu của tuyến
function pick(v, d, products) {
  const p = (v.remix || {}).params || {}, t = v.tags || {};
  const fam = st.fam2 || p.family || t.family || "A1";
  const pool = topicsForFamily(d.topics, fam).map(topicName);
  return { fam, topic: [st.topic, p.topic, t.topic].find((x) => x && pool.includes(x)) || pool[0] || "",
    sku: st.sku ?? (products.some((x) => x.sku === p.sku) ? p.sku : ""), secs: (st.secs ?? p.seconds) || "", purpose: st.purpose || p.purpose || "idea" };
}

function remixView(v, d, products) {
  const t = v.tags || {}, s = v.script, j = v.job || {};
  const r = v.remix || {};
  const reading = j.kind === "script" && (j.state === "running" || j.state === "queued");
  const vs = r.variants || [];
  const cur = vs[Math.min(st.opt, Math.max(0, vs.length - 1))];
  const { fam, topic, sku, secs, purpose } = pick(v, d, products);
  const writing = st.busy === v.key || (j.kind === "make" && j.state === "running" && !!v.script);
  const srcName = { caption: "phụ đề của nền tảng", whisper: "Whisper trên máy", elevenlabs: "ElevenLabs", none: "không có lời thoại · đọc từ caption" };
  const making = j.kind === "make" && working(j), ask = cur ? [...new Set(`${cur.positioning || ""}\n${(cur.storyboard || []).map((l) => l.vo).join("\n")}\n${(cur.hooks || []).join("\n")}`.match(/\[CẦN XÁC NHẬN[^\]]*\]/g) || [])] : [];
  const savedId = cur ? (r.saved || {})[String(st.opt)] : null;
  const steps = [["Đọc kịch bản", !!s], ["Viết 3 bản", vs.length > 0], ["Lưu hoặc dựng", Object.keys(r.saved || {}).length > 0]], at = steps.findIndex((x) => !x[1]);
  return `<div class="page rs"><div class="rs-back"><a class="btn sm" href="#/research${st.tab ? "/" + st.tab : ""}">${I.prev} ${esc((TABS.find(([x]) => x === st.tab) || TABS[0])[1])}</a>
      ${modeOf(v) === "design" ? "" : `<ol class="rs-steps">${steps.map(([l, done], i) => `<li class="${done ? "done" : i === at ? "now" : ""}">${l}</li>`).join("")}</ol>`}</div>
    <div class="rs-wrap${vs.length && modeOf(v) === "script" ? " has-out" : ""}">
    <section class="box rs-src">
      <div class="rs-srch"><a class="rs-th big" href="${esc(v.url || "#")}" target="_blank" rel="noopener" title="Mở video gốc">${cov(v)}${pfc(v.platform, "tl")}<span class="rs-play"><svg width="18" height="18" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span></a>
        <div class="grow"><div class="rs-tags">${v.win ? `<span class="rs-tag win">WIN ${times(v.x)}</span>` : ""}${t.kind ? `<span class="rs-tag ${t.kind}">${t.kind === "content" ? "CONTENT" : "SẢN PHẨM"}</span><span class="rs-tag">${t.family} · ${FAMN[t.family] || ""}</span>${t.product ? `<span class="rs-tag">${esc(t.product)}</span>` : ""}` : ""}</div>
          <b class="rs-title">${esc(s?.hook_vi || t.hook_vi || v.title || "")}</b>
          <span class="small muted">${esc(v.channel_name || "")} · ${(PF[v.platform] || [0, 0, ""])[2]} · ${v.created ? ago(v.created) : ""}${v.duration ? " · " + dur(v.duration) : ""}</span>
          <div class="rs-met">${[["Lượt xem", k(v.views)], ["Thích", k(v.likes)], ["Bình luận", k(v.comments)], ["Chia sẻ", k(v.shares)]].map(([l, x]) => `<div><small>${l}</small><b class="mono">${x}</b></div>`).join("")}</div>
          <details class="small" data-k="cap"><summary class="muted">Caption gốc</summary><p style="white-space:pre-wrap">${esc(v.title || "")}</p></details></div></div>
      ${s ? `<div class="pad rs-sec"><span class="rs-h">AI tách cấu trúc <span class="muted small">· lời thoại: ${srcName[s.source] || s.source}${s.scenes?.length ? " · cảnh: Gemini" : ""}${s.timing?.total ? ` · đọc trong ${Math.round(s.timing.total)} giây` : ""}</span></span>
          <p class="small" style="margin:0"><b>Cơ chế:</b> ${esc(s.mechanism || "")}</p>
          ${(s.beats || []).map((b) => `<div class="rs-beat"><span class="mono small muted">${esc(b.t)}</span><span class="rs-role">${esc(b.role)}</span><span>${esc(b.text)}</span></div>`).join("")}</div>
        <div class="pad rs-sec"><span class="rs-h">Vì sao win</span>${(s.whys || []).map((w) => `<div class="rs-why"><i></i><span>${esc(w)}</span></div>`).join("")}</div>
        <details class="pad rs-sec" data-k="vo"><summary class="rs-h">Lời thoại (dịch tiếng Việt)</summary><p class="small" style="white-space:pre-wrap;margin:6px 0 0">${esc(s.transcript_vi || "")}</p>
          ${s.scenes?.length ? `<span class="rs-h" style="margin-top:8px">Cảnh</span>${s.scenes.map((x) => `<div class="rs-beat"><span class="mono small muted">${esc(x.t)}</span><span class="small">${esc(x.shot)}${x.onscreen ? ` · <i>chữ: ${esc(x.onscreen)}</i>` : ""}</span></div>`).join("")}` : ""}
          ${(s.notes || []).length ? `<p class="small muted">Ghi chú: ${esc(s.notes.join(" · "))}</p>` : ""}</details>
        <div class="pad"><button class="btn sm" type="button" data-rscript ${reading ? "disabled" : ""}>${reading ? "Đang đọc lại…" : "Đọc lại kịch bản"}</button>
          ${reading ? `<span class="small muted">${esc(j.step || "Đang chờ")}…</span>` : j.kind === "script" && j.state === "error" ? `<span class="small" style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>` : ""}</div>`
      : `<div class="pad rs-sec"><span class="rs-h">Kịch bản video gốc</span>
          <p class="small muted" style="margin:0">${reading ? `${esc(j.step || "Đang chờ")}…` : j.state === "error" ? `<span style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>` : "Chưa đọc. Hệ thống lấy phụ đề của nền tảng, hoặc nghe lời thoại bằng Whisper trên máy, rồi AI tách cấu trúc và lý do win."}</p>
          <button class="btn" type="button" data-rscript ${reading || making ? "disabled" : ""}>${reading ? "Đang đọc…" : "Chỉ đọc kịch bản"}</button>
          ${d.gemini && d.gemini.ok === false ? `<span class="small muted">Gemini chưa dùng được (${esc(d.gemini.error || "")}) · bỏ qua phần đọc cảnh.</span>` : ""}</div>`}
      <div class="pad rs-sec"><span class="rs-h">Khách hỏi gì dưới video</span>${askBox(v)}</div>
      <div class="pad rs-sec"><span class="rs-h">Đánh dấu và ghi chú</span>${markBox(v, st)}</div>
    </section>
    <section class="box rs-out">
      <div class="rs-rtabs"><div class="seg" role="group" aria-label="Chế độ">${(modeOf(v) === "design" ? [["design", "Redesign · bản thiết kế"], ["script", "Convert content"]] : [["script", "Convert content"], ["design", "Redesign · bản thiết kế"]]).map(([k2, l]) => `<button type="button" aria-pressed="${modeOf(v) === k2}" data-rtab="${k2}">${l}${k2 === "design" && (v.designs || []).length ? ` <span class="mono n">${v.designs.length}</span>` : ""}</button>`).join("")}</div></div>
      ${modeOf(v) === "design" ? designPanel(v) : `<div class="pad rs-ctl">
        <label class="small muted">Tuyến<select class="in" data-rx="fam2">${Object.keys(FAMN).map((f) => `<option value="${f}" ${fam === f ? "selected" : ""}>${f} · ${FAMN[f]}</option>`).join("")}</select></label>
        <label class="small muted">Chủ đề<select class="in" data-rx="topic">${topicsForFamily(d.topics, fam).map((x) => {
          const n = topicName(x); return `<option ${topic === n ? "selected" : ""}>${esc(n)}</option>`;
        }).join("")}</select></label>
        <label class="small muted">Cách dùng video<select class="in" data-rx="purpose" title="Lấy ý tưởng: chỉ học câu hỏi và cơ chế giữ người xem, viết bài HuyK mới. Bình luận: HuyK kể lại / nêu quan điểm về chính câu chuyện gốc.">
          <option value="idea" ${purpose === "idea" ? "selected" : ""}>Lấy ý tưởng · viết bài mới</option>
          <option value="retell" ${purpose === "retell" ? "selected" : ""}>Bình luận chuyện gốc</option></select></label>
        <label class="small muted">Gắn sản phẩm<select class="in" data-rx="sku"><option value="">Không gắn SPU</option>${products.map((p) => `<option value="${esc(p.sku)}" ${sku === p.sku ? "selected" : ""}>${esc(p.sku)} · ${esc((p.name || "").slice(0, 40))}</option>`).join("")}</select></label>
        <label class="small muted">Độ dài (giây)<input class="in" type="number" min="0" max="900" step="5" data-rx="secs" list="rs-secs" style="width:110px"
          placeholder="Tự do" value="${esc(secs)}" title="Để trống = tự do, AI kể trọn câu chuyện"><datalist id="rs-secs">${[30, 45, 60, 90, 120, 180].map((x) => `<option value="${x}">`).join("")}</datalist></label>
        <div style="flex:1"></div>
        ${!s && !vs.length ? `<button class="btn pri" type="button" data-rmake ${making || reading ? "disabled" : ""}>${making ? `${esc(j.step || "Đang chờ")}…` : "Đọc rồi viết 3 bản"}</button>`
          : `<button class="btn ${vs.length ? "" : "pri"}" type="button" data-rremix ${writing || making ? "disabled" : ""}>${writing || making ? "AI đang viết 3 bản…" : vs.length ? "Viết lại 3 bản" : "Viết 3 bản HuyK"}</button>`}</div>
      ${j.kind === "make" && j.state === "error" ? `<div class="pad small" style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</div>` : j.kind === "make" && /chưa đọc được/.test(j.step || "") ? `<div class="pad small" style="color:var(--warn)">${esc(j.step)}</div>` : ""}
      ${cur ? `<div class="pad rs-vtabs"><div class="seg" role="group" aria-label="Phương án">${vs.map((x, i) => `<button type="button" aria-pressed="${st.opt === i}" data-ropt="${i}">${esc(x.angle_name || `Bản ${i + 1}`)}${(r.saved || {})[String(i)] ? " ✓" : ""}</button>`).join("")}</div>
          <span class="small muted">${esc(cur.angle || "")}</span></div>
        <div class="pad rs-sec"><span class="small muted">Tiêu đề</span><b class="rs-title">${esc(cur.title)}</b>${cur.hook_text ? `<span class="small"><span class="muted">Chữ trên màn hình 3 giây đầu:</span> <b>${esc(cur.hook_text)}</b></span>` : ""}<p class="small muted" style="white-space:pre-wrap;margin:0">${esc(cur.positioning || "")}</p></div>
        ${ask.length ? `<div class="rs-need"><b>${ask.length} chỗ cần xác nhận trước khi quay</b><ul>${ask.map((x) => `<li>${esc(x.replace(/^\[CẦN XÁC NHẬN:?\s*/, "").replace(/\]$/, "") || "chưa ghi rõ")}</li>`).join("")}</ul></div>` : ""}
        <div class="pad rs-lines">${(cur.storyboard || []).filter((l) => l.vo || l.role !== "OUTRO").map((l) => `<div class="rs-line"><span class="rs-role ${ROLE[l.role] || ""}">${esc(ROLE_VI[l.role] || l.role.replace("_", " "))}</span><span>${esc(l.vo || "(outro)")}</span></div>`).join("")}</div>
        <details class="pad rs-sec" data-k="hooks"><summary class="small"><b>3 phương án hook · caption</b></summary>${(cur.hooks || []).map((h) => `<div class="rs-why"><i></i><span>${esc(h)}</span></div>`).join("")}<p class="small muted" style="white-space:pre-wrap">${esc(cur.caption || "")}</p></details>
        ${(r.lessons || []).length ? `<details class="pad rs-sec" data-k="used"><summary class="small"><b>Đã áp dụng ${r.lessons.length} bài học</b> <span class="muted">từ sổ bài học</span></summary>${r.lessons.map((l) => `<div class="rs-why"><i></i><span>${esc(l.text)}</span></div>`).join("")}<a class="small" href="#/research/lessons">Mở sổ bài học</a></details>` : ""}
        <div class="rs-note small">${(cur.purpose || r.params?.purpose) === "idea"
          ? "<b>Bài mới từ ý tưởng:</b> chỉ học câu hỏi và cơ chế giữ người xem của video gốc; không dùng nhân vật, tình tiết, lời của họ."
          : "<b>Bám câu chuyện gốc:</b> HuyK kể lại, nêu quan điểm, hoặc chuyển cốt truyện sang nghề kim hoàn; lời viết mới, không dịch nguyên văn."} Hình lấy từ Kho footage. Chỗ ghi [CẦN XÁC NHẬN] là dữ kiện cần anh kiểm tra.</div>
        <div class="pad rs-foot">${savedId ? `<a class="btn" href="#/content">Mở trong Kho content</a>` : `<button class="btn" type="button" data-rsave="${st.opt}">Lưu vào Kho content</button>`}
          <button class="btn" type="button" data-copy>Chép lời thoại</button>
          <div style="flex:1"></div><button class="btn pri" type="button" data-rbuild="${st.opt}">Dựng video ngay</button></div>`
      : `<div class="empty">${making ? `${esc(j.step || "Đang chờ")}…` : writing ? "AI đang viết 3 bản HuyK (khoảng 15–30 giây)…" : "AI đã chọn sẵn tuyến và chủ đề theo video. Đổi nếu cần, rồi bấm nút vàng để có 3 bản viết theo 3 hướng khác nhau."}</div>`}`}
    </section></div></div>`;
}

export async function render(view, ctx) {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;min-height:100vh";
  view.replaceChildren(el);
  DR.wire(el, (_, r) => { st.dr = r; st.shown = 48; paint(); });
  let d = await swr("research", () => api.research(), (fresh) => {
    if (!el.isConnected || st.key) return;
    d = fresh;
    if (typing()) watch(); else { paint(); if (busyNow()) watch(); }  // đang gõ: vẽ bản mới ngay khi rời ô; có việc đang chạy thì theo dõi tiếp
  });
  let v = null, poll = null;
  const products = (ctx.boot?.products || []).slice().sort((a, b) => a.sku.localeCompare(b.sku));
  const route = (params) => {
    const key = params[0] === "v" && params[1] ? params[1] : null;
    if (key !== st.key || st.peek) { resetVideo(); v = null; }
    st.list = null;
    st.key = key; st.peek = null;
    if (key) sawIt(key); else st.tab = TABS.some(([x]) => x === params[0]) ? params[0] : "";
  };
  route(ctx.params || []);
  const loadV = async () => {
    const key = st.key || st.peek;
    const x = key ? await api.researchVideo(key).catch((err) => (err.status === 404 ? null : v)) : null;   // mất mạng thoáng qua: giữ video đang xem
    if (key === (st.key || st.peek)) { v = x; st.miss = !x; }                                       // đã chuyển sang video khác thì bỏ câu trả lời cũ
  };
  if (!st.kling) api.klingStatus().then((x) => { st.kling = x; if (st.key) paint(); }).catch(() => {});
  if (st.key) await loadV();
  const head = () => {
    const last = d.channels.map((c) => c.last_crawl).filter(Boolean).sort().at(-1), tk = d.tikhub || {}, n = { videos: d.videos.length, channels: d.channels.length, lessons: (d.lessons?.items || []).filter((l) => l.state === "new").length };
    return `<header class="ph-bar rs-top"><h1>Nghiên cứu đối thủ</h1><nav class="seg" aria-label="Mục con">${TABS.map(([x, l]) => `<a href="#/research${x ? "/" + x : ""}" ${!st.key && st.tab === x ? 'aria-current="page" class="on"' : ""}>${l}${n[x] ? `<span class="mono n">${n[x]}</span>` : ""}</a>`).join("")}</nav><div class="sp"></div>
      <span class="small muted hide-m">${d.queue ? `${d.queue} việc đang chờ · ` : ""}${last ? `crawl ${ago(last)}` : ""}${tk.balance != null ? ` · TikHub $${(+tk.balance).toFixed(2).replace(".", ",")}` : ""}</span>
      ${!st.key && st.tab !== "channels" && d.channels.length ? `<a class="btn" href="#/research/channels" data-addch>Thêm kênh</a>` : ""}</header>`;
  };
  const VIEW = { "": () => todayView(d, st), videos: () => videosView(d, st, seen), formula: () => formulaView(d, st), lessons: () => lessonsView(d, st), discover: () => discoverView(d, st), channels: () => channelsView(d, st) };
  const list = () => st.list || order();                              // danh sách lúc mở ngăn: bấm Bỏ qua xong vẫn đi tiếp được
  const order = () => (st.tab === "videos" ? rows(d, st).r : st.tab === "" ? (d.today || []) : []).map((x) => x.key);
  const detect = () => {
    const x = (el.querySelector("#rs-link")?.value || "").toLowerCase();
    const p = /facebook|fb\.com/.test(x) ? "facebook" : /douyin/.test(x) ? "douyin" : /instagram/.test(x) ? "instagram" : /youtu/.test(x) ? "youtube" : /xiaohongshu|xhslink|rednote|xhs\.cn/.test(x) ? "xiaohongshu" : x ? "tiktok" : "";
    el.querySelectorAll(".rs-pfchip").forEach((c) => c.classList.toggle("on", c.dataset.p === p));
  };
  let io = null;
  const wire = () => {
    io?.disconnect();
    const more = el.querySelector("#rs-more");
    if (more && "IntersectionObserver" in window) {
      io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); st.shown += 48; refill(); } }, { rootMargin: "600px" });
      io.observe(more);
    }
  };
  // đang gõ, hoặc vừa mở một ô chọn: chưa vẽ lại màn. Chọn xong thì con trỏ vẫn ở ô chọn nhưng không chặn cập nhật nữa
  let picking = 0;
  ["pointerdown", "keydown"].forEach((n) => el.addEventListener(n, (e) => { picking = e.target.tagName === "SELECT" ? Date.now() : 0; }, true));
  el.addEventListener("change", () => { picking = 0; }, true);
  const typing = () => {
    const a = document.activeElement;
    return el.contains(a) && (["INPUT", "TEXTAREA"].includes(a.tagName) || (a.tagName === "SELECT" && Date.now() - picking < 30000));
  };
  el.addEventListener("toggle", (e) => {                             // mục người xem đã mở thì vẽ lại vẫn mở
    const k2 = e.target.dataset?.k;
    if (k2 && e.target.isConnected) st.open[e.target.open ? "add" : "delete"](k2);
  }, true);
  const paint = () => {
    if (st.ch && !d.channels.some((c) => c.id === st.ch)) st.ch = "";   // kênh đang lọc vừa bị bỏ theo dõi ở nơi khác
    const a = document.activeElement, sel = el.contains(a) && (a.tagName === "TEXTAREA" || ["text", "search"].includes(a.type)) ? [a.selectionStart, a.selectionEnd] : null;
    painting = true;
    const was = el.querySelector(".rs-pscroll")?.scrollTop || 0, side = [...el.querySelectorAll(".rs-scroll")].map((x) => x.scrollLeft), at = focusOf();
    el.innerHTML = head() + (st.key ? (v ? remixView(v, d, products) : '<div class="empty">Không tìm thấy video.</div>')
      : VIEW[st.tab]() + (st.peek ? (v ? peekView(d, v, st, list()) : `<div class="scrim" data-close></div><aside class="drawer rs rs-peek" role="dialog" aria-modal="true" aria-label="Xem nhanh video" ${st.miss ? "" : 'aria-busy="true"'}><header class="rs-phd"><span class="sp"></span><button class="btn icon sm" type="button" data-close aria-label="Đóng">${I.x}</button></header>${st.miss ? `<div class="empty">Chưa mở được video này: mất kết nối, hoặc video đã bị bỏ.<br><button class="btn sm" type="button" data-peek="${esc(st.peek)}" style="margin-top:12px">Thử lại</button></div>` : '<div class="empty">Đang mở video…</div>'}</aside>`) : ""));
    el.querySelectorAll("details[data-k]").forEach((x) => { x.open = st.open.has(x.dataset.k); });
    const box = el.querySelector(".rs-pscroll"); if (box && st.same === st.peek) box.scrollTop = was;
    st.same = st.peek;
    el.querySelectorAll(".rs-scroll").forEach((x, i) => { x.scrollLeft = side[i] || 0; });
    const to = at ? el.querySelector(at) : null;
    to?.focus({ preventScroll: true });
    if (sel && to?.setSelectionRange) to.setSelectionRange(...sel);
    painting = false;
    const nav = el.querySelector(".ph-bar nav"), on = nav?.querySelector(".on");
    if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;   // điện thoại: mục đang mở luôn nằm trong tầm nhìn
    detect(); wire();
  };
  // vẽ lại thay cả khung: trả con trỏ bàn phím về đúng nút đang đứng
  const focusOf = () => {
    const a = document.activeElement;
    if (!a || !el.contains(a)) return "";
    if (a.id) return `#${CSS.escape(a.id)}`;
    const ds = Object.entries(a.dataset || {}).filter(([x]) => x !== "n").map(([x, y]) => `[data-${x.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}="${CSS.escape(y)}"]`).join("");
    return ds ? a.tagName.toLowerCase() + ds : "";
  };
  // gõ tìm kiếm, cuộn thêm: chỉ thay phần danh sách, ô đang gõ giữ nguyên
  const refill = () => {
    const box = el.querySelector("#rs-results");
    if (!box) { paint(); return; }
    box.innerHTML = results(d, st, seen);
    el.querySelector("#rs-on").innerHTML = chips(d, st);
    const { counts } = rows(d, st);
    el.querySelectorAll("[data-n]").forEach((x) => { x.textContent = counts[x.dataset.n]; });
    wire();
  };
  const peek = async (key, from) => {
    const on = !!st.peek;
    resetVideo(); v = null; if (from !== undefined) st.list = from; st.peek = key;
    if (history.state?.rsPeek !== key) history[on ? "replaceState" : "pushState"]({ ...history.state, rsPeek: key }, ""); sawIt(key); paint();
    await loadV(); paint();
    if (st.peek === key) el.querySelector(".rs-peek [data-close]")?.focus({ preventScroll: true });
    if (busyNow()) watch();
  };
  const closePeek = (back) => {
    const key = st.peek;
    if (!back && history.state?.rsPeek) history.back();
    resetVideo(); st.peek = null; st.list = null; v = null; paint();
    el.querySelector(`[data-peek="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  };
  // ghi chú lưu khi rời ô, và khi đóng ngăn / sang video khác. was: ghi chú lúc bắt đầu sửa, để không đè ghi chú người khác vừa lưu
  let painting = false, sending = "";
  const saveNote = async (key, text) => {
    if (!v || v.key !== key || text.trim() === (v.mark_note || "") || sending === key + text) return;
    const was = st.was ?? (v.mark_note || "");
    sending = key + text; st.was = text.trim();                      // gõ tiếp trong lúc đang lưu: mốc so là chính bản vừa gửi
    try {
      const m = await api.researchMark(key, { note: text, was });
      if (v && v.key === key) { Object.assign(v, { mark_note: "", ...m }); if (st.note === text) { st.note = null; st.was = null; } else st.was = m.mark_note || ""; }
      d = { ...d, videos: d.videos.map((x) => (x.key === key ? { ...x, ...m, mark_note: m.mark_note || "" } : x)) };
      const both = (m.mark_note || "") !== text.trim();
      if (both && st.note == null) { const box = el.querySelector("#rs-note"); if (box?.dataset.key === key) box.value = m.mark_note || ""; }
      toast(both ? "Vừa có người sửa ghi chú này, đã giữ cả hai" : "Đã lưu ghi chú");
    } catch (err) { if (v?.key === key) st.was = was; throw err; } finally { sending = ""; }
  };
  keepNote = () => { if (v && st.note != null) saveNote(v.key, st.note).catch((err) => toast(`Chưa lưu được ghi chú: ${vi(err)}`, true)); st.was = null; };
  el.addEventListener("focusout", (e) => { if (e.target.id === "rs-note" && !painting) saveNote(e.target.dataset.key, e.target.value).catch((err) => toast(`Chưa lưu được ghi chú: ${vi(err)}`, true)); });
  const go = (tab) => { const to = `#/research${tab ? "/" + tab : ""}`; if (location.hash !== to) location.hash = to; else paint(); };
  const addChannel = async (link, limit) => {
    const c = await api.researchAdd({ link, ...(limit ? { limit } : {}) });
    d = await api.research();
    return c;
  };
  const busyNow = () => Object.values(d.jobs || {}).some(working)
    || (v && [v.job, v.design_job, v.cmt_job].some(working));
  const watch = () => {
    clearTimeout(poll);
    poll = setTimeout(async () => {
      if (!el.getClientRects().length) { watch(); return; }        // screen kept alive but hidden
      const wasBusy = busyNow();
      // light poll (job steps); the full list (~1 MB) only when the data changed
      const pz = await api.researchPulse().catch(() => null);
      if (!pz || pz.rev !== d.rev) d = await api.research().catch(() => d);
      else d = { ...d, jobs: pz.jobs, queue: pz.queue };
      if (st.key || st.peek) await loadV();
      if (typing()) { watch(); return; }   // do not wipe what is being typed or close an open list
      paint();
      if (busyNow() || wasBusy) watch();
    }, 3000);
  };
  paint();
  if (busyNow()) watch();
  if (!st.key && history.state?.rsPeek) peek(history.state.rsPeek).catch(() => {});
  let typed = null;
  el.addEventListener("input", (e) => {                              // giữ chữ đang gõ qua các lần vẽ lại màn
    const t = e.target;
    if (t.id === "rs-link") { st.link = t.value; detect(); }
    else if (t.id === "rs-q") { st.q = t.value; st.shown = 48; clearTimeout(typed); typed = setTimeout(refill, 150); }
    else if (t.id === "rs-word") st.find.word = t.value;
    else if (t.id === "rs-note") { if (st.note == null) st.was = v?.mark_note || ""; st.note = t.value; }
    else if (t.dataset.lf && st.lform) st.lform[t.dataset.lf] = t.value;
    else if (t.id === "rs-dnotes") st.dnotes = t.value;
    else if (t.id === "rs-times") st.times = t.value;
    else if (t.name === "limit") st.limit = t.value;
    else if (t.dataset.rx === "secs") st.secs = t.value;
    else if (t.dataset.rset === "per_channel") st.perCh = t.value;
  });
  el.addEventListener("submit", async (e) => {
    if (e.target.id === "rs-find") { e.preventDefault(); find(); return; }
    if (e.target.hasAttribute("data-lform")) {
      e.preventDefault();
      const { id, was, ...x } = st.lform, diff = Object.fromEntries(Object.entries(x).filter(([f, y]) => id === "new" || y !== was[f]));
      if (!Object.keys(diff).length) { st.lform = null; paint(); return; }
      await lesson(id, () => api.lessonEdit(id, { ...diff, was }), id === "new" ? "Đã thêm, AI sẽ áp dụng từ bài viết tới" : "Đã lưu bài học", true);
      return;
    }
    if (e.target.id !== "rs-add") return;
    e.preventDefault();
    const f = new FormData(e.target);
    const b = e.target.querySelector("button[type=submit]");
    b.disabled = true;
    try {
      const many = +f.get("limit") || 0;                                // để trống: lấy theo mức mặc định của cài đặt
      const c = await addChannel(f.get("link"), many && Math.max(5, Math.min(300, many)));
      toast("Đã theo dõi kênh, đang lấy video");
      st.link = ""; st.limit = null;
      Object.assign(st, FILTERS, { ch: c.id, seg: "all", shown: 48 });   // về đúng video của kênh vừa thêm, không rơi vào mục "win" còn trống
      go("videos"); watch();
    } catch (err) { oops(err); b.disabled = false; }
  });
  const lesson = async (id, act, done, form) => {                     // một thao tác trên sổ bài học; lỗi thì giữ nguyên chữ đang gõ
    if (st.lbusy) return;
    const at = [...el.querySelectorAll(".rs-ls")].findIndex((x) => x.contains(document.activeElement));
    st.lbusy = id; paint();
    let saved = false;
    try { await act(); saved = true; toast(done); if (form && st.lform?.id === id) st.lform = null; } catch (err) {
      if (err.status === 404 && form && st.lform) { Object.assign(st.lform, { id: "new", was: {} }); toast("Bài này vừa bị người khác xoá. Bấm “Thêm và áp dụng” nếu vẫn muốn giữ", true); } else oops(err);
    }
    d = await api.research().catch(() => d);                           // đã lưu mà tải lại lỗi: không báo là chưa lưu
    st.lbusy = ""; paint();
    if (document.activeElement !== document.body && el.contains(document.activeElement)) return;
    const cards = [...el.querySelectorAll(".rs-ls")].filter((x) => x.getClientRects().length);
    (form ? (saved ? el.querySelector(`[data-ledit="${CSS.escape(id)}"]`) : el.querySelector("#rs-ltext")) : (cards[at] || cards.at(-1))?.querySelector("[data-lstate]"))?.focus({ preventScroll: true });
  };
  const lessonDirty = () => !!st.lform && ["text", "how", "family", "area"].some((f) => st.lform[f] !== (st.lform.was[f] ?? ""));
  const find = async () => {
    const f = st.find, word = f.word.trim(), ask = `${f.pf}|${word}|${f.days}`;
    if (word.length < 2) { toast("Gõ từ khoá ít nhất 2 chữ", true); return; }
    if (f.busy && f.ask === ask) return;
    f.ask = ask; f.busy = true; f.err = ""; paint();
    try {
      const res = await api.researchDiscover({ platform: f.pf, keyword: word, days: f.days });
      if (f.ask === ask) f.res = res;                                  // đã đổi nền tảng hay từ khoá thì bỏ kết quả cũ
    } catch (err) { if (f.ask === ask) { f.res = null; f.err = vi(err); } } finally {
      if (f.ask === ask) { f.busy = false; f.ask = ""; if (!st.key && st.tab === "discover") paint(); }
    }
  };
  el.addEventListener("change", async (e) => {
    const t = e.target;
    try {
      if (t.id === "rs-note") return;
      if (t.hasAttribute("data-fdays")) { st.find.days = +t.value; return; }
      if (t.dataset.rf) { st[t.dataset.rf] = t.value; st.shown = 48; paint(); return; }
      if (t.dataset.dx) { st[t.dataset.dx] = t.value; if (t.dataset.dx === "vres" || t.dataset.dx === "vmot") paint(); else t.blur(); return; }
      if (t.dataset.rx) {
        st[t.dataset.rx] = t.dataset.rx === "secs" ? (t.value === "" ? "" : Math.min(900, Math.max(0, Math.round(+t.value)))) : t.value;
        if (t.dataset.rx === "secs") t.value = st.secs;             // ô hiện đúng số sẽ gửi đi
        if (t.dataset.rx === "fam2") { st.topic = ""; paint(); } // chủ đề phải thuộc tuyến vừa chọn
        else if (t.tagName === "SELECT") t.blur();               // rời ô chọn để màn tự cập nhật tiếp
        return;
      }
      if (t.hasAttribute("data-rsched")) {
        const x = t.value;
        d.settings = await api.researchSettings(x === "off" ? { mode: "off" } : x === "daily" ? { mode: "daily" } : { mode: "interval", every_h: +x.slice(1) });
        d = await api.research(); toast("Đã lưu lịch tự crawl"); paint(); return;
      }
      if (t.dataset.rset) {
        if (t.value.trim() === "") { st.perCh = null; paint(); toast("Chưa đổi: ô đang để trống", true); return; }
        d.settings = await api.researchSettings({ [t.dataset.rset]: +t.value }); st.perCh = null; d = await api.research(); toast("Đã lưu cài đặt crawl"); paint(); }
    } catch (err) { oops(err); }
  });
  el.addEventListener("click", async (e) => {
    const a = e.target.closest("a[data-go]");
    if (a) { Object.assign(st, FILTERS, { shown: 48, dr: { p: "all", from: "", to: "" } }, a.dataset.go === "fresh" ? { seg: "all", fresh: true, sort: "new" } : { seg: a.dataset.go, sort: a.dataset.go === "up" ? "vel" : "x" }); return; }
    const p = e.target.closest("[data-peek]");
    if (p && !e.target.closest("[data-make],[data-mark]")) {
      if (p.tagName === "A" && (e.ctrlKey || e.metaKey || e.shiftKey || e.button)) return;      // mở thẻ mới: để trình duyệt làm
      e.preventDefault();
      const box = st.tab === "" ? p.closest("section") : st.tab === "lessons" ? p.closest("article") : null;   // đi tiếp trong đúng nhóm vừa bấm
      peek(p.dataset.peek, p.closest(".rs-peek") ? undefined : box ? [...new Set([...box.querySelectorAll("[data-peek]")].map((x) => x.dataset.peek))] : order()).catch((err) => oops(err)); return;
    }
    if (st.peek && e.target.closest("[data-close]")) { closePeek(); return; }
    const t = e.target.closest("button");
    if (!t) return;
    try {
      if (t.dataset.step) { const o = list(), n1 = o.indexOf(st.peek), n2 = n1 < 0 ? null : o[n1 + +t.dataset.step]; if (n2) await peek(n2); return; }
      if (t.dataset.clear) { if (t.dataset.clear === "all") Object.assign(st, FILTERS, { dr: { p: "all", from: "", to: "" } }); else st[t.dataset.clear] = FILTERS[t.dataset.clear]; st.shown = 48; paint(); return; }
      if (t.dataset.ffam !== undefined) { st.ffam = t.dataset.ffam; paint(); return; }
      if (t.dataset.lfam !== undefined) { st.lfam = t.dataset.lfam; paint(); return; }
      if (t.dataset.ledit) {
        const id = t.dataset.ledit, l = d.lessons.items.find((x) => x.id === id) || { text: "", how: "", family: st.lfam, area: "hook" };
        if (lessonDirty() && !confirm("Bài học đang gõ dở chưa lưu. Bỏ phần đang gõ?")) return;
        const was = { text: l.text, how: l.how || "", family: l.family || "", area: l.area };
        st.lform = { id, ...was, was }; paint(); el.querySelector("#rs-ltext")?.focus(); return;
      }
      if (t.hasAttribute("data-lcancel")) { if (lessonDirty() && !confirm("Bỏ phần đang gõ?")) return; const id = st.lform?.id; st.lform = null; paint(); el.querySelector(`[data-ledit="${id}"]`)?.focus({ preventScroll: true }); return; }
      if (t.dataset.lstate) { if (e.detail > 1) return; const on = t.dataset.lstate === "on"; await lesson(t.dataset.id, () => api.lessonEdit(t.dataset.id, { state: t.dataset.lstate, was: { state: d.lessons.items.find((x) => x.id === t.dataset.id)?.state || "" } }), on ? "Đã duyệt, AI sẽ áp dụng từ bài viết tới" : "AI không dùng bài học này nữa"); return; }
      if (t.dataset.ldel) { if (confirm("Xoá hẳn bài học này? Sau này AI có thể đề xuất lại điều tương tự.")) await lesson(t.dataset.ldel, () => api.lessonRemove(t.dataset.ldel), "Đã xoá bài học"); return; }
      if (t.hasAttribute("data-taste")) {
        const on = t.getAttribute("aria-checked") !== "true";
        d.settings = await api.researchSettings({ taste: on }); d = await api.research(); paint();
        toast(on ? "Gợi ý Hôm nay đã xếp theo gu và kết quả của đội" : "Gợi ý Hôm nay không xét gu và kết quả của đội nữa"); return;
      }
      if (t.hasAttribute("data-lres")) { t.disabled = true; await api.lessonResults(); toast("AI đang so các bài HuyK đã đăng"); d = await api.research(); paint(); watch(); return; }
      if (t.hasAttribute("data-lteam")) { t.disabled = true; await api.lessonTeam(); toast("AI đang xem các lần đội chọn và sửa bài"); d = await api.research(); paint(); watch(); return; }
      if (t.dataset.llearn || t.dataset.lread) {
        t.disabled = true;
        const x = t.dataset.llearn ? await api.lessonLearn(t.dataset.llearn) : await api.lessonRead(t.dataset.lread);
        toast(t.dataset.llearn ? "AI đang so các video win, khoảng một phút" : `Đang đọc ${x.queued} kịch bản`); d = await api.research(); paint(); watch(); return;
      }
      if (t.dataset.topic) { Object.assign(st, FILTERS, { topic0: t.dataset.topic, fam: t.dataset.fam || "", seg: "all", sort: "x", shown: 48 }); go("videos"); return; }
      if (t.dataset.chv) { Object.assign(st, FILTERS, { ch: t.dataset.chv, seg: "all", shown: 48 }); go("videos"); return; }
      if (t.dataset.fpf) { Object.assign(st.find, { pf: t.dataset.fpf, word: "", err: "", res: null, busy: false, ask: "" }); paint(); return; }
      if (t.dataset.word) { st.find.word = t.dataset.word; find(); return; }
      if (t.dataset.follow) {
        const link = t.dataset.follow;
        st.adding = link; paint();
        try {
          await addChannel(link); toast("Đã theo dõi kênh, đang lấy video");
          st.find.res?.channels.forEach((c) => { if (c.link === link) c.followed = true; });
        } finally { st.adding = ""; paint(); }
        watch(); return;
      }
      if (t.dataset.auto) { await api.researchChannel(t.dataset.auto, { auto: t.getAttribute("aria-checked") !== "true" }); d = await api.research(); paint(); return; }
      if (t.dataset.mark !== undefined) {
        if (e.detail > 1) return;                                      // bấm đúp: bài kế vừa trượt lên đúng chỗ, không tính cho bài đó
        const at = [...el.querySelectorAll(".rs-picks [data-mark]")].indexOf(t);
        const key = t.dataset.key, m = { mark_st: "", ...(await api.researchMark(key, { st: t.dataset.mark })) };
        if (!m.mark_st) m.mark_st = "";
        if (v && v.key === key) Object.assign(v, m);
        d = { ...d, videos: d.videos.map((x) => (x.key === key ? { ...x, ...m } : x)) };
        toast({ todo: "Đã để dành", doing: "Đã chuyển sang đang làm", done: "Đã đánh dấu làm xong", skip: "Đã bỏ qua, xem lại ở Video › Đã đánh dấu", "": "Đã bỏ đánh dấu" }[t.dataset.mark]);
        paint();
        if (at >= 0 && document.activeElement === document.body) { const b = [...el.querySelectorAll(".rs-picks [data-mark]")]; (b[at] || b.at(-1))?.focus({ preventScroll: true }); }
        if (t.dataset.mark === "skip" || t.dataset.mark === "todo") api.research().then((x) => { d = x; if (!typing()) paint(); }).catch(() => {});   // gợi ý kế tiếp lên thay
        return;
      }
      if (t.dataset.make || t.hasAttribute("data-rmake")) {
        const key = t.dataset.make || st.key; t.disabled = true;
        const c = t.dataset.make ? null : pick(v, d, products);
        await api.researchMake(key, c ? { family: c.fam, topic: c.topic, purpose: c.purpose, sku: c.sku, seconds: +c.secs || 0 } : {});
        toast("Đang đọc kịch bản rồi viết 3 bản HuyK"); d = await api.research(); if (st.key || st.peek) await loadV(); paint(); watch(); return;
      }
      if (t.dataset.read) { await api.researchScript(t.dataset.read); await loadV(); paint(); watch(); return; }
      if (t.dataset.cmt) { await api.researchComments(t.dataset.cmt); await loadV(); paint(); watch(); return; }
      if (t.hasAttribute("data-copy")) {
        const c = v.remix.variants[Math.min(st.opt, v.remix.variants.length - 1)];
        await navigator.clipboard.writeText((c.storyboard || []).map((l) => l.vo).filter(Boolean).join("\n") || c.script || ""); toast("Đã chép lời thoại"); return;
      }
      if (t.dataset.chl !== undefined) { st.chLabel = t.dataset.chl; paint(); return; }
      if (t.hasAttribute("data-rtimes")) {
        const times = (el.querySelector("#rs-times")?.value || "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean).map((x) => (/^\d:/.test(x) ? "0" + x : x));
        d.settings = await api.researchSettings({ mode: "daily", times }); st.times = null; d = await api.research(); toast("Đã lưu giờ crawl"); paint(); return;
      }
      if (t.dataset.rseg) { st.seg = t.dataset.rseg; st.shown = 48; paint(); return; }
      if (t.dataset.crawl) { await api.researchCrawl(t.dataset.crawl); toast("Đang crawl lại kênh"); d = await api.research(); paint(); watch(); return; }
      if (t.hasAttribute("data-rvcbi")) {
        t.disabled = true; toast("Đang đọc danh sách kênh ở VCBI › Khám phá kênh…");
        try {
          const p = await api.researchVcbiPlan();
          const later = Object.entries(p.later || {}).map(([n, c]) => `${c} kênh ${n}`).join(", ");
          const note = [p.had ? `${p.had} kênh đã theo dõi` : "", p.off ? `${p.off} kênh đã bỏ theo dõi trước đây` : "", later ? `${later} chưa lấy được video` : ""].filter(Boolean).join(" · ");
          if (!p.new.length) { toast(`VCBI không có kênh mới${note ? ` (${note})` : ""}`); return; }
          const names = p.new.slice(0, 12).map((c) => `• ${c.name || c.link} (${(PF[c.platform] || [0, 0, c.platform])[2]})`).join("\n");
          if (!confirm(`Theo dõi ${p.new.length} kênh mới từ VCBI › Khám phá kênh?\n${names}${p.new.length > 12 ? `\n… và ${p.new.length - 12} kênh nữa` : ""}${note ? `\n\n${note}` : ""}\n\nTikHub sẽ lấy video từng kênh ngay, rồi theo lịch crawl. Mỗi kênh tốn vài lượt gọi TikHub.`)) return;
          const r = await api.researchVcbi();
          const bad = (r.errors || []).map((x) => `${x.name}: ${x.error}`).join("; ");
          toast(`Đã thêm ${r.added} kênh từ VCBI${bad ? ` · ${r.errors.length} kênh chưa thêm được: ${bad.slice(0, 300)}` : ""}`, !!bad);
          d = await api.research(); paint(); watch();
        } finally { t.disabled = false; }
        return;
      }
      if (t.hasAttribute("data-rvcbiauto")) {
        const on = t.getAttribute("aria-checked") !== "true";
        d.settings = await api.researchSettings({ vcbi_auto: on }); d = await api.research(); paint();
        toast(on ? "Đã bật: 6 giờ một lần tự theo dõi các kênh mới team thêm ở VCBI" : "Đã tắt tự lấy kênh mới từ VCBI"); return;
      }
      if (t.hasAttribute("data-rall")) { if (!confirm(`Crawl lại cả ${d.channels.length} kênh ngay bây giờ? Mỗi kênh tốn vài lượt gọi TikHub.`)) return; const x = await api.researchCrawlAll(); toast(`Đang crawl ${x.queued} kênh`); d = await api.research(); paint(); watch(); return; }
      if (t.dataset.rmch) {
        const c = d.channels.find((x) => x.id === t.dataset.rmch);
        if (!confirm(`Bỏ theo dõi ${c?.name || "kênh này"}? Video đã crawl của kênh, kể cả kịch bản đã đọc và bản thiết kế, sẽ bị xoá. Vẫn giữ: video đã lưu bản HuyK vào Kho content, video để dành, đang làm, đã làm hoặc có ghi chú.`)) return;
        await api.researchRemove(t.dataset.rmch); if (st.ch === t.dataset.rmch) st.ch = ""; d = await api.research(); paint(); return;
      }
      if (t.hasAttribute("data-rscript")) { await api.researchScript(st.key); await loadV(); paint(); watch(); return; }
      if (t.dataset.rtab) { st.rtab = t.dataset.rtab; paint(); return; }
      if (t.dataset.frame) { st.fsel = st.fsel || new Set(); st.fsel.has(t.dataset.frame) ? st.fsel.delete(t.dataset.frame) : st.fsel.size < 4 && st.fsel.add(t.dataset.frame); paint(); return; }
      if (t.hasAttribute("data-rframes")) {
        const key = st.key;
        st.fbusy = key; paint();
        try {
          const x = await api.researchFrames(key);
          if (key === st.key && v) { v.frames = x.frames; st.fsel = pickFrames(x.frames); }
        } finally { if (st.fbusy === key) st.fbusy = ""; paint(); }
        return;
      }
      if (t.dataset.dmode) { st.dmode = t.dataset.dmode; paint(); return; }
      if (t.dataset.dbase !== undefined) { st.dbase = t.dataset.dbase; paint(); window.scrollTo(0, 0); return; }
      if (t.dataset.dvideo) {
        await api.researchDesignVideo(st.key, t.dataset.dvideo, { motion: st.vmot || "turn", resolution: st.vres || "1080p" });
        toast("Kling đang tạo video 10s · khoảng 2–5 phút"); await loadV(); paint(); watch(); return;
      }
      if (t.dataset.did) { await api.researchDesignMetal(st.key, t.dataset.did, t.dataset.dmetal); await loadV(); paint(); return; }
      if (t.hasAttribute("data-rdesign")) {
        st.dnotes = el.querySelector("#rs-dnotes")?.value || "";
        if (st.dbase && !st.dnotes.trim()) { toast("Gõ yêu cầu biến tấu trước", true); return; }
        t.disabled = true;                                             // bấm đúp: chỉ gửi một lần
        await api.researchDesign(st.key, { frames: [...(st.fsel || [])], metal: st.dmetal || "auto", bg: st.dbg || "marble", style: st.dstyle || "tech", notes: st.dnotes, base: st.dbase || "", mode: st.dmode || "copy" }).catch((err) => { t.disabled = false; throw err; });
        toast("AI đang vẽ · khoảng 1 phút"); await loadV(); paint(); watch(); return;
      }
      if (t.dataset.ropt !== undefined) { st.opt = +t.dataset.ropt; paint(); return; }
      if (t.hasAttribute("data-rremix")) {
        const key = st.key, c = pick(v, d, products), old = v.remix || {};
        if ((old.variants || []).length && !Object.keys(old.saved || {}).length && !confirm("Ba bản đang có chưa lưu bản nào vào Kho content. Viết lại sẽ thay cả ba. Tiếp tục?")) return;
        st.busy = key; paint();
        try {
          const r = await api.researchRemix(key, { family: c.fam, topic: c.topic, purpose: c.purpose, sku: c.sku, seconds: +c.secs || 0, seen: old.variants?.length ? old.at || "" : "" }).catch(async (err) => { if (key === st.key) await loadV(); throw err; });
          if (key === st.key) { st.opt = 0; await loadV(); }
          toast(`Đã viết ${(r.variants || []).length} bản HuyK`);
        } finally { if (st.busy === key) st.busy = ""; paint(); }
        return;
      }
      if (t.dataset.rsave !== undefined || t.dataset.rbuild !== undefined) {
        const i = +(t.dataset.rsave ?? t.dataset.rbuild);
        t.disabled = true;
        const item = await api.researchSave(st.key, i);
        await loadV(); d = await api.research();
        if (t.dataset.rbuild !== undefined) { location.href = `/?content=${encodeURIComponent(item.id)}${item.sku ? `&sku=${encodeURIComponent(item.sku)}` : ""}`; return; }
        toast("Đã lưu vào Kho content (bản nháp)"); paint();
      }
    } catch (err) { oops(err); t.disabled = false; }
  });
  const onBack = (e) => {                                             // Back của trình duyệt: đóng / mở lại ngăn, không rời mục đang xem
    if (!el.getClientRects().length || st.key) return;
    if (st.peek && !e.state?.rsPeek) closePeek(true);
    else if (e.state?.rsPeek && e.state.rsPeek !== st.peek && location.hash.startsWith("#/research")) peek(e.state.rsPeek).catch(() => {});
  };
  window.addEventListener("popstate", onBack);
  const dirty = () => !!v && st.note != null && st.note.trim() !== (v.mark_note || "");
  const leaving = (e) => { if (dirty()) { keepNote(); e.preventDefault(); } else if (lessonDirty()) e.preventDefault(); };
  window.addEventListener("beforeunload", leaving);
  // quay lại cửa sổ này, hoặc mỗi 30 giây: lấy dấu, ghi chú, bài viết người khác vừa đổi
  const sync = async () => {
    if (document.hidden || !el.isConnected || !el.getClientRects().length || busyNow() || typing() || st.busy) return;
    const pz = await api.researchPulse().catch(() => null);
    if (!pz || pz.rev === d.rev) return;
    const fresh = await api.research().catch(() => null);
    if (!fresh) return;
    d = fresh;
    if (st.key || st.peek) await loadV();
    if (typing()) return;
    paint(); if (busyNow()) watch();
  };
  const tick = setInterval(sync, 30000);
  window.addEventListener("focus", sync);
  const keys = (e) => {
    if (e.key === "Tab" && st.peek && el.getClientRects().length) {     // Tab chỉ đi vòng trong ngăn đang mở
      const box = [...el.querySelectorAll(".rs-peek :is(button,a[href],textarea,input,select,summary)")].filter((x) => !x.disabled && x.getClientRects().length);
      const i = box.indexOf(document.activeElement), to = i < 0 ? 0 : e.shiftKey ? (i === 0 ? box.length - 1 : -1) : i === box.length - 1 ? 0 : -1;
      if (to >= 0) { e.preventDefault(); box[to]?.focus(); }
      return;
    }
    if (e.key === "Escape" && !st.peek && st.lform && st.tab === "lessons" && el.getClientRects().length) { el.querySelector("[data-lcancel]")?.click(); return; }
    if (!st.peek || !el.getClientRects().length || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") { if (typing()) document.activeElement.blur(); else closePeek(); return; }
    const by = typing() ? 0 : { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by) { const o = list(), n1 = o.indexOf(st.peek), n2 = n1 < 0 ? null : o[n1 + by]; if (n2) { e.preventDefault(); peek(n2).catch(() => {}); } }
  };
  document.addEventListener("keydown", keys);
  const back = {};                                                  // chỗ đang cuộn của từng tab: vào trang một video rồi quay lại vẫn ở đó
  ctx.setShow?.(async () => { d = await api.research().catch(() => d); if (st.key || st.peek) await loadV(); paint(); if (busyNow()) watch(); });
  ctx.setUpdate?.(async (params) => {
    const from = st.key ? null : st.tab;
    if (from !== null) back[from] = window.scrollY;
    const wasVideo = !!st.key;
    route(params);
    if (st.key) await loadV();
    paint();
    if (!st.key && history.state?.rsPeek) peek(history.state.rsPeek).catch(() => {});      // quay lại từ trang làm việc: mở lại ngăn đang xem dở
    window.scrollTo(0, wasVideo && !st.key ? back[st.tab] || 0 : 0);
    if (busyNow()) watch(); return true;
  });
  ctx.setCleanup(() => { keepNote(); clearInterval(tick); window.removeEventListener("popstate", onBack); window.removeEventListener("beforeunload", leaving); window.removeEventListener("focus", sync); clearTimeout(poll); document.removeEventListener("keydown", keys); });
}
