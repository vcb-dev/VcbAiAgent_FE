// Nghiên cứu đối thủ: phần VẼ của các tab Hôm nay, Video, Công thức thắng, Khám phá, Kênh và ngăn xem nhanh.
// Chỉ nhận dữ liệu + trạng thái rồi trả HTML; mọi thao tác nằm ở screen-research.js.
import { esc, topicName } from "./admin-api.js";
import * as DR from "./date-range.js";

export const PF = { tiktok: ["TT", "#E11D48", "TikTok"], douyin: ["DY", "#7C3AED", "Douyin"], instagram: ["IG", "#C13584", "Instagram"],
  youtube: ["YT", "#CC0000", "YouTube"], xiaohongshu: ["XHS", "#E0245E", "Xiaohongshu"], facebook: ["FB", "#1877F2", "Facebook"] };
export const FAMN = { A1: "Thu hút · kiến thức lạ", A2: "Kiến thức nghề", A3: "Câu chuyện thật", A4: "Chế tác · chốt đơn", A5: "Dấu ấn thương hiệu" };
export const MARK = { todo: "Để dành", doing: "Đang làm", done: "Đã làm", skip: "Bỏ qua" };
export const TABS = [["", "Hôm nay"], ["videos", "Video"], ["formula", "Công thức thắng"], ["lessons", "Bài học"], ["discover", "Khám phá"], ["channels", "Kênh"]];
const FEW = 10;                                                     // kênh ít video hơn số này: mức thường chưa đáng tin (như server)

export const k = (n) => (n == null ? "—" : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(".", ",")}K` : String(Math.round(n)));
export const pfc = (p, cls = "") => `<span class="rs-pf ${cls}" style="background:${(PF[p] || ["?", "#666"])[1]}">${(PF[p] || ["?"])[0]}</span>`;
export const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");
export const ago = (t) => {
  if (!t) return "chưa crawl";
  const m = (Date.now() - new Date(t.replace(" ", "T")).getTime()) / 6e4;
  return m < 60 ? `${Math.max(1, Math.round(m))} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`;
};
export const img = (u, cls = "", alt = "") => (u ? `<img class="${cls}" src="${esc(u)}" ${alt ? `data-alt="${esc(alt)}"` : ""} alt="" loading="lazy" referrerpolicy="no-referrer" onerror="if(this.dataset.alt){this.src=this.dataset.alt;delete this.dataset.alt}else this.remove()">` : "");
export const cov = (v) => (v.thumb ? img("/" + v.thumb, "", v.cover || "") : img(v.cover));          // bìa đã lưu, hỏng thì lấy link nền tảng
export const times = (x) => (x >= 100 ? "×100+" : `×${String(x).replace(".", ",")}`);
const unit = (v) => (v.metric_kind === "likes" ? "thích" : "lượt xem");
const ic = (d, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I = { out: ic('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'), up: ic('<path d="M4 16l6-6 4 4 6-8M15 6h5v5"/>', 13),
  again: ic('<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>', 14), x: ic('<path d="M6 6l12 12M18 6L6 18"/>'),
  find: ic('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'), save: ic('<path d="M7 4h10v16l-5-4-5 4z"/>'), prev: ic('<path d="M15 5l-7 7 7 7"/>'), next: ic('<path d="M9 5l7 7-7 7"/>') };

export const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
export const working = (j) => !!j && (j.state === "running" || j.state === "queued");
export const hookOf = (v) => (v.tags || {}).hook_vi || v.title || "(không có mô tả)";
const chan = (d, v) => d.channels.find((c) => c.id === v.channel) || {};
const fam = (f) => (f ? `<span class="rs-fam ${esc(f)}" title="${esc(FAMN[f] || "")}">${esc(f)}</span>` : "");
const when = (v) => (v.created ? ago(v.created) : "chưa rõ ngày đăng");

// video đang ở bước nào: quyết định nút chính ở mọi nơi
export function stepOf(v, jobs) {
  const j = jobs[v.key], t = v.tags || {}, err = j?.state === "error" && (j.kind === "make" || j.kind === "script") ? j.error || "chưa rõ lý do" : "";
  if (working(j)) return { id: "busy", label: `${j.step || "Đang chờ"}…` };
  if (err && !v.remixed && !v.wrote) return { id: t.kind === "product" ? "product" : v.script ? "read" : "new", label: j.kind === "make" ? "Viết bài bị lỗi" : "Đọc kịch bản bị lỗi", err };
  if (v.remixed) return { id: "saved", label: "Đã có bài" };
  if (v.wrote) return { id: "wrote", label: "Đã viết 3 bản" };
  if (t.kind === "product") return { id: "product", label: v.script ? "Đã đọc" : "" };
  return { id: v.script ? "read" : "new", label: v.script ? "Đã đọc" : "" };
}
function mainBtn(v, jobs, pri) {
  const s = stepOf(v, jobs), cls = `btn ${pri ? "pri" : ""}`, to = `href="#/research/v/${encodeURIComponent(v.key)}"`;
  if (s.id === "busy") return `<button class="btn" type="button" disabled>${esc(s.label)}</button>`;
  if (s.id === "saved" || s.id === "wrote") return `<a class="${cls}" ${to}>Xem bản HuyK</a>`;
  if (s.id === "product") return `<a class="${cls}" ${to}>Vẽ lại mẫu này</a>`;
  return `<button class="${cls}" type="button" data-make="${esc(v.key)}" title="${s.id === "read" ? "AI viết 3 bản HuyK" : "Đọc kịch bản video gốc rồi viết 3 bản HuyK"}">Làm bài này</button>`;
}
const badges = (v) => `${v.up ? `<span class="rs-up">${I.up}Đang lên</span>` : ""}`;

export function alerts(d) {
  const tk = d.tikhub || {}, bad = d.channels.filter((c) => c.status === "error");
  const money = bad.find((c) => /402|hết tiền/i.test(c.error || "")) || (tk.balance != null && +tk.balance <= 0);
  return `${!tk.configured ? '<div class="rs-al bad">Chưa có TikHub API key nên chưa crawl được. Điền <b>TIKHUB_API_KEY</b> ở <a href="#/ai">Cài đặt › Khoá kết nối</a>.</div>'
    : money ? `<div class="rs-al bad"><b>TikHub hết tiền.</b> Video đã crawl vẫn xem và viết bài được, chưa lấy thêm được video mới. <a href="https://user.tikhub.io/users/add_credit" target="_blank" rel="noopener">Nạp tiền</a></div>`
    : tk.balance != null && +tk.balance < 1 ? `<div class="rs-al">Số dư TikHub còn $${(+tk.balance).toFixed(2).replace(".", ",")} · nạp thêm để crawl tiếp.</div>` : ""}
    ${!money && bad.length ? `<div class="rs-al">${bad.length} kênh chưa lấy được video: ${esc(bad.slice(0, 3).map((c) => c.name || c.handle || c.ref?.value).join(", "))}${bad.length > 3 ? "…" : ""}. <a href="#/research/channels">Xem lý do</a></div>` : ""}`;
}

// ---------- Hôm nay ----------

const hour = () => new Date().toLocaleDateString(globalThis.VCB_LOC || "vi-VN", { weekday: "long", day: "numeric", month: "numeric" });
function pickRow(d, r, first) {
  const v = d.videos.find((x) => x.key === r.key);
  if (!v) return "";
  const t = v.tags || {};
  return `<article class="rs-pick">
    <button type="button" class="rs-pth" data-peek="${esc(v.key)}" aria-label="Xem nhanh">${cov(v)}${pfc(v.platform, "tl")}</button>
    <div class="rs-pb"><button type="button" class="rs-pt" data-peek="${esc(v.key)}">${esc(hookOf(v))}</button>
      <span class="small muted">${fam(t.family)} ${esc(chan(d, v).name || "")} · ${k(v.metric)} ${unit(v)} · ${when(v)}</span>
      <ul class="rs-whys">${r.why.map((w) => `<li>${esc(w)}</li>`).join("")}${r.warn ? `<li class="warn">${esc(r.warn)}</li>` : ""}</ul></div>
    <div class="rs-pa">${mainBtn(v, d.jobs || {}, first)}<button class="btn sm" type="button" data-mark="todo" data-key="${esc(v.key)}">Để dành</button>
      <button class="btn sm ghost" type="button" data-mark="skip" data-key="${esc(v.key)}">Bỏ qua</button></div></article>`;
}
const mini = (d, v, sub) => `<button type="button" class="rs-mini" data-peek="${esc(v.key)}"><span class="rs-mth">${cov(v)}</span><span class="rs-mt"><b>${esc(hookOf(v))}</b><span class="small muted">${sub}</span></span></button>`;

export function firstRun(st) {
  return `<section class="rs-first box"><h2>Theo dõi kênh đối thủ đầu tiên</h2>
    <p class="muted">Dán link một kênh. Hệ thống lấy các video mới nhất, chấm video nào vượt trội so với chính kênh đó, rồi mỗi ngày gợi ý video đáng làm theo.</p>
    ${addForm(st, 60)}<p class="small muted">Chưa biết theo dõi ai? <a href="#/research/discover">Tìm kênh theo từ khoá</a></p></section>`;
}

export function todayView(d, st) {
  if (!d.channels.length) return `<div class="page rs">${alerts(d)}${firstRun(st)}</div>`;
  const jobs = d.jobs || {}, live = d.videos.filter((v) => v.mark_st !== "skip");
  const fresh = live.filter((v) => v.fresh).sort((a, b) => (b.created || "").localeCompare(a.created || ""));
  const doing = live.filter((v) => v.mark_st === "doing" || working(jobs[v.key])), todo = live.filter((v) => v.mark_st === "todo" && !working(jobs[v.key]));
  const up = live.filter((v) => v.up), crawling = d.channels.filter((c) => working(jobs[c.id]));
  const picks = (d.today || []).filter((r) => live.some((v) => v.key === r.key));
  const say = (v) => { const s = stepOf(v, jobs); return s.id === "busy" ? `<span class="run">${esc(s.label)}</span>` : s.err ? `<span style="color:var(--bad)" title="${esc(s.err)}">${esc(s.label)}: ${esc(s.err)}</span>` : esc(s.label || "Chưa viết"); };
  return `<div class="page rs">${alerts(d)}
    <p class="rs-lead"><b>${esc(hour())}.</b> ${fresh.length ? `<a href="#/research/videos" data-go="fresh">${fresh.length} video mới</a> trong hai ngày qua` : "Hai ngày qua đối thủ chưa có video mới"}${up.length ? `, <a href="#/research/videos" data-go="up">${up.length} video đang lên</a>` : ""}.
      ${crawling.length ? `<span class="run">Đang lấy video ${esc(crawling.slice(0, 2).map((c) => c.name || c.handle || "kênh mới").join(", "))}${crawling.length > 2 ? ` và ${crawling.length - 2} kênh nữa` : ""}…</span>` : ""}</p>
    <div class="rs-day"><section class="rs-picks"><h2>Nên làm hôm nay</h2>
      ${picks.map((r, i) => pickRow(d, r, i === 0)).join("") || `<div class="box rs-none"><b>${d.videos.length ? "Chưa có video nào vượt trội để gợi ý" : "Đang chờ video đầu tiên"}</b><span class="muted">${d.videos.length ? "Các video nổi bật đều đã làm, đã đánh dấu, hoặc kênh chưa có video bật lên. Có thể theo dõi thêm kênh." : "Crawl xong, gợi ý sẽ hiện ở đây."}</span><span class="rs-foot"><a class="btn" href="#/research/videos">Xem tất cả video</a><a class="btn" href="#/research/discover">Tìm kênh mới</a></span></div>`}
      ${picks.length ? '<p class="small muted">Xếp theo số đo thật: tốc độ tăng, số lần vượt mức thường của kênh, độ mới và chủ đề HuyK còn thiếu. Đây không phải dự đoán viral.</p>' : ""}</section>
    <aside class="rs-aside">
      <section class="box"><h2>Đang làm <span class="mono muted">${doing.length}</span></h2>${doing.slice(0, 6).map((v) => mini(d, v, say(v))).join("") || '<p class="small muted rs-nil">Bấm “Làm bài này” ở một video, bài sẽ nằm ở đây tới khi lưu vào Kho content.</p>'}</section>
      <section class="box"><h2>Để dành <span class="mono muted">${todo.length}</span></h2>${todo.slice(0, 5).map((v) => mini(d, v, v.mark_note ? esc(v.mark_note) : `${esc(chan(d, v).name || "")} · ${times(v.x || 1)}`)).join("") || '<p class="small muted rs-nil">Chưa để dành video nào.</p>'}${todo.length > 5 ? `<a class="small" href="#/research/videos" data-go="mark">Xem cả ${todo.length} video</a>` : ""}</section>
      <section class="box"><h2>Vừa đăng <span class="mono muted">${fresh.length}</span></h2>${fresh.slice(0, 6).map((v) => mini(d, v, `${esc(chan(d, v).name || "")} · ${when(v)} · ${k(v.metric)}`)).join("") || '<p class="small muted rs-nil">Chưa có video mới trong hai ngày qua.</p>'}</section>
    </aside></div></div>`;
}

// ---------- Video ----------

const SEG = [["win", "Video win"], ["up", "Đang lên"], ["all", "Tất cả"], ["content", "Content"], ["product", "Sản phẩm"], ["mark", "Đã đánh dấu"]];
export function rows(d, st) {
  const win = DR.resolve(st.dr), q = plain(st.q).trim(), names = Object.fromEntries(d.channels.map((c) => [c.id, plain(c.name || c.handle)]));
  let r = d.videos.filter((v) => (!st.pf || v.platform === st.pf) && (!st.ch || v.channel === st.ch) && (!st.fam || v.tags?.family === st.fam) && (!st.topic0 || v.tags?.topic === st.topic0)
    && (!st.fresh || v.fresh) && (!v.created || DR.inRange(v.created, win))
    && (!q || plain(`${v.tags?.hook_vi || ""} ${v.title || ""} ${v.tags?.topic || ""} ${v.tags?.product || ""} ${v.mark_note || ""}`).includes(q) || (names[v.channel] || "").includes(q)));
  const on = (v) => v.mark_st !== "skip";                           // đã bỏ qua: chỉ còn thấy ở mục Đã đánh dấu
  const by = { win: (v) => on(v) && v.win, up: (v) => on(v) && v.up, all: on, content: (v) => on(v) && v.tags?.kind === "content", product: (v) => on(v) && v.tags?.kind === "product",
    mark: (v) => !!(v.mark_st || v.mark_note) };
  const counts = Object.fromEntries(Object.entries(by).map(([key, f]) => [key, r.filter(f).length]));
  const val = { x: (v) => v.x || 0, metric: (v) => v.metric || 0, vel: (v) => v.vel || 0 }[st.sort];
  r = r.filter(by[st.seg]).sort((a, b) => (val ? val(b) - val(a) : (b.created || "").localeCompare(a.created || "")));
  return { r, counts };
}

export function card(d, v, seen) {
  const t = v.tags || {}, s = stepOf(v, d.jobs || {}), c = chan(d, v);
  return `<a class="rs-card${v.win ? " win" : ""}" href="#/research/v/${encodeURIComponent(v.key)}" data-peek="${esc(v.key)}">
    <span class="rs-th">${cov(v)}${pfc(v.platform, "tl")}${v.x ? `<span class="rs-b tr${v.win ? "" : " dim"}" title="${v.win ? "Video win: " : ""}gấp ${String(v.x).replace(".", ",")} lần mức thường của kênh${(c.base_n || 0) < FEW ? " (kênh còn ít video, số này để tham khảo)" : ""}">${v.win ? "WIN " : ""}${times(v.x)}${(c.base_n || 0) < FEW ? "?" : ""}</span>` : ""}
      <span class="rs-b bl mono">${v.metric_kind === "likes" ? "♥" : "▶"} ${k(v.metric)}</span>${v.duration ? `<span class="rs-b br mono">${dur(v.duration)}</span>` : ""}</span>
    <span class="rs-bd"><span class="rs-hook">${esc(hookOf(v))}</span>
      <span class="small muted ell">${esc(c.name || "")} · ${when(v)}</span>
      <span class="rs-tags">${t.kind ? `${fam(t.family)}<span class="rs-tag ${t.kind}">${t.kind === "content" ? "Content" : "Sản phẩm"}</span>` : `<span class="rs-tag">${v.tagging === false ? "Chưa có tag" : "AI đang gắn tag…"}</span>`}${badges(v)}
        ${s.label ? `<span class="rs-st ${s.err ? "err" : s.id}"${s.err ? ` title="${esc(s.err)}"` : ""}>${esc(s.label)}</span>` : v.fresh && !seen.has(v.key) ? '<span class="rs-st fresh">Mới</span>' : ""}${v.mark_st ? `<span class="rs-st m-${v.mark_st}">${MARK[v.mark_st]}</span>` : ""}</span></span></a>`;
}

export function results(d, st, seen) {
  const { r, counts } = rows(d, st), jobs = d.jobs || {};
  const c = d.channels.find((x) => x.id === st.ch), busy = c && working(jobs[c.id]);
  if (r.length) return `<section class="rs-grid">${r.slice(0, st.shown).map((v) => card(d, v, seen)).join("")}</section>${r.length > st.shown ? '<div class="rs-sentinel" id="rs-more"><span class="small muted">Đang tải thêm…</span></div>' : ""}`;
  if (busy) return `<p class="rs-lead"><span class="run">Đang lấy video của ${esc(c.name || c.handle || "kênh mới")}: ${esc(jobs[c.id].step || "đang chờ")}…</span></p><section class="rs-grid" aria-hidden="true">${'<div class="rs-card sk"><span class="rs-th"></span><span class="rs-bd"><i></i><i></i></span></div>'.repeat(6)}</section>`;
  if (c && c.status === "error") return `<div class="rs-al">Chưa lấy được video của ${esc(c.name || c.handle || "kênh này")}: ${esc(c.error || "")} <button class="btn sm" type="button" data-crawl="${esc(c.id)}">Crawl lại</button></div>`;
  const some = ["all", "win", "up", "mark"].find((x) => counts[x]), label = SEG.find(([x]) => x === st.seg)[1];
  return `<div class="box rs-none"><b>${!d.videos.length ? "Chưa có video nào" : st.seg === "up" && !active(d, st).length ? "Chưa thấy video nào đang lên" : `Không có video ở mục “${label}” với bộ lọc này`}</b>
    <span class="muted">${!d.videos.length ? "Thêm một kênh để bắt đầu." : st.seg === "up" ? "Phải có ít nhất hai lần crawl cách nhau khoảng 4 giờ mới đo được video nào đang tăng." : some ? `Có ${counts[some]} video ở mục “${SEG.find(([x]) => x === some)[1]}”.` : "Thử nới khoảng ngày hoặc bỏ bớt bộ lọc."}</span>
    <span class="rs-foot">${some && some !== st.seg ? `<button class="btn" type="button" data-rseg="${some}">Xem ${counts[some]} video đó</button>` : ""}${active(d, st).length ? '<button class="btn" type="button" data-clear="all">Bỏ hết bộ lọc</button>' : ""}${!d.videos.length ? '<a class="btn pri" href="#/research/channels">Thêm kênh</a>' : ""}</span></div>`;
}

function active(d, st) {
  return [st.ch && ["ch", `Kênh: ${(d.channels.find((c) => c.id === st.ch) || {}).name || "đang lấy tên"}`], st.pf && ["pf", PF[st.pf][2]], st.fam && ["fam", `Tuyến ${st.fam}`],
    st.topic0 && ["topic0", `Chủ đề: ${st.topic0}`], st.fresh && ["fresh", "Mới hai ngày qua"], st.q && ["q", `Tìm: ${st.q}`]].filter(Boolean);
}

export const chips = (d, st) => active(d, st).map(([x, l]) => `<button type="button" class="chip" data-clear="${x}" title="Bỏ lọc này">${esc(l)} ${ICX}</button>`).join("");

export function videosView(d, st, seen) {
  const { counts } = rows(d, st);
  const opt = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("");
  return `<div class="page rs">${alerts(d)}
    <section class="rs-bar"><div class="seg" role="group" aria-label="Nhóm video">${SEG.map(([v, l]) => `<button type="button" aria-pressed="${st.seg === v}" data-rseg="${v}">${l}<span class="mono n" data-n="${v}">${counts[v]}</span></button>`).join("")}</div>
      <label class="search rs-q">${I.find}<input id="rs-q" type="search" placeholder="Tìm câu mở, chủ đề, kênh" aria-label="Tìm video" autocomplete="off" maxlength="120" value="${esc(st.q)}"></label>
      <select class="in" data-rf="sort" aria-label="Xếp theo">${opt([["x", "Vượt mức thường nhất"], ["vel", "Tăng nhanh nhất"], ["metric", "Nhiều lượt xem nhất"], ["new", "Mới đăng nhất"]], st.sort)}</select></section>
    <section class="rs-filters">
      <select class="in" data-rf="ch" aria-label="Kênh">${opt([["", "Mọi kênh"], ...d.channels.map((c) => [c.id, c.name || c.handle || c.ref?.value || "kênh mới"])], st.ch)}</select>
      <select class="in" data-rf="pf" aria-label="Nền tảng">${opt([["", "Mọi nền tảng"], ...Object.entries(PF).map(([p, x]) => [p, x[2]])], st.pf)}</select>
      <select class="in" data-rf="fam" aria-label="Tuyến">${opt([["", "Mọi tuyến"], ...Object.entries(FAMN).map(([f, l]) => [f, `${f} · ${l}`])], st.fam)}</select>
      ${DR.html("research", st.dr)}</section>
    <div class="rs-on" id="rs-on">${chips(d, st)}</div>
    <div id="rs-results">${results(d, st, seen)}</div>
    <p class="small muted">WIN = số xem (hoặc lượt thích khi nền tảng ẩn lượt xem) gấp từ ${String(d.settings.win_x).replace(".", ",")} lần mức thường của chính kênh đó. Dấu “?” là kênh còn ít video, số để tham khảo.</p></div>`;
}
const ICX = ic('<path d="M6 6l12 12M18 6L6 18"/>', 11);

// ---------- ngăn xem nhanh ----------

export function spark(v) {
  const i = v.metric_kind === "likes" ? 2 : 1, h = (v.hist || []).filter((r) => r[i] != null);
  if (h.length < 2) return '<p class="small muted">Mới đo một lần. Sau lần crawl tới sẽ thấy video còn tăng hay đã dừng.</p>';
  const W = 560, H = 72, x0 = h[0][0], x1 = h.at(-1)[0], lo = Math.min(...h.map((r) => r[i])), hi = Math.max(...h.map((r) => r[i]));
  const pt = h.map((r) => [8 + ((r[0] - x0) / (x1 - x0 || 1)) * (W - 16), H - 8 - ((r[i] - lo) / (hi - lo || 1)) * (H - 16), r]);
  const at = (m) => new Date(m * 6e4).toLocaleString(globalThis.VCB_LOC || "vi-VN", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const hrs = Math.round((x1 - x0) / 60), span = hrs < 48 ? `${hrs} giờ` : `${Math.round(hrs / 24)} ngày`;
  if (hi - lo < hi * 0.01) return `<p class="small muted"><b>${k(h.at(-1)[i])}</b> ${unit(v)}, gần như không đổi trong ${span} qua. Video này đã hết đà.</p>`;
  return `<figure class="rs-spark"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Từ ${k(h[0][i])} lên ${k(h.at(-1)[i])} ${unit(v)} trong ${span}"><polyline points="${pt.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")}"/>
      ${pt.map((p) => `<g><circle class="hit" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="14"/><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4"/><title>${at(p[2][0])}: ${k(p[2][i])} ${unit(v)}</title></g>`).join("")}</svg>
    <figcaption class="small muted"><b>${k(h[0][i])} → ${k(h.at(-1)[i])}</b> ${unit(v)} trong ${span}${v.vel ? ` · gần nhất thêm khoảng ${k(v.vel * 24)} mỗi ngày` : v.vel === 0 ? " · gần như đã dừng" : ""}</figcaption></figure>`;
}

export function askBox(v) {
  const c = v.cmt, j = v.cmt_job || {}, can = v.platform === "tiktok" || v.platform === "douyin";
  if (!can) return '<p class="small muted">Mới đọc được bình luận của TikTok và Douyin.</p>';
  const btn = `<button class="btn sm" type="button" data-cmt="${esc(v.key)}" ${working(j) ? "disabled" : ""}>${working(j) ? `${esc(j.step || "Đang chờ")}…` : c ? "Đọc lại bình luận" : "Đọc bình luận"}</button>`;
  const err = j.state === "error" ? `<span class="small" style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>` : "";
  if (!c) return `<p class="small muted">AI đọc tới 60 bình luận rồi gom lại khách đang hỏi và lăn tăn điều gì.${v.comments ? ` Video này có ${k(v.comments)} bình luận.` : ""}</p><span class="rs-foot">${btn}${err}</span>`;
  return `${c.summary ? `<p class="small">${esc(c.summary)}</p>` : ""}${(c.groups || []).map((g) => `<div class="rs-ask"><b>${esc(g.q)}</b> <span class="small muted">${g.n} người</span>${(g.quotes || []).map((q) => `<q>${esc(q)}</q>`).join("")}<span class="small"><span class="muted">Ý làm bài:</span> ${esc(g.idea)}</span></div>`).join("") || '<p class="small muted">Không thấy câu hỏi nào đáng chú ý.</p>'}
    <span class="rs-foot">${btn}${err}<span class="small muted">Từ ${c.read} bình luận, ${esc(ago(c.at))}</span></span>`;
}

export function markBox(v, st) {
  return `<div class="rs-mark"><div class="seg sm" role="group" aria-label="Đánh dấu">${Object.entries(MARK).map(([m, l]) => `<button type="button" aria-pressed="${v.mark_st === m}" data-mark="${v.mark_st === m ? "" : m}" data-key="${esc(v.key)}">${l}</button>`).join("")}</div>
    <textarea class="in" id="rs-note" data-key="${esc(v.key)}" rows="2" maxlength="1500" placeholder="Ghi chú cho cả đội, vd: hợp mẫu nhẫn nam, quay cuối tuần" aria-label="Ghi chú">${esc(st.note ?? v.mark_note ?? "")}</textarea>
    ${v.mark_by ? `<span class="small muted">${esc(v.mark_by)} cập nhật ${esc(ago(v.mark_at))}</span>` : ""}</div>`;
}

export function peekView(d, v, st, order) {
  const t = v.tags || {}, s = v.script, i = order.indexOf(v.key), jobs = { ...(d.jobs || {}), ...(v.job?.state ? { [v.key]: v.job } : {}) };
  const slim = { ...v, wrote: (v.remix?.variants || []).length, remixed: d.videos.find((x) => x.key === v.key)?.remixed };
  const j = v.job || {}, few = (v.base_n || 0) < FEW;
  return `<div class="scrim" data-close></div><aside class="drawer rs rs-peek" role="dialog" aria-modal="true" aria-labelledby="rs-ph">
    <header class="rs-phd"><button class="btn icon sm" type="button" data-step="-1" ${i > 0 ? "" : "disabled"} aria-label="Video trước" title="Video trước (←)">${I.prev}</button>
      <button class="btn icon sm" type="button" data-step="1" ${i >= 0 && i < order.length - 1 ? "" : "disabled"} aria-label="Video sau" title="Video sau (→)">${I.next}</button>
      <span class="small muted">${i >= 0 ? `${i + 1} / ${order.length}` : ""}</span><span class="sp"></span>
      <button class="btn icon sm" type="button" data-close aria-label="Đóng" title="Đóng (Esc)">${I.x}</button></header>
    <div class="rs-pscroll"><section class="rs-srch"><a class="rs-th big" href="${esc(v.url || "#")}" target="_blank" rel="noopener" title="Xem video gốc">${cov(v)}${pfc(v.platform, "tl")}<span class="rs-play"><svg width="18" height="18" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span></a>
      <div class="rs-pi"><div class="rs-tags">${v.win ? `<span class="rs-tag win">WIN ${times(v.x)}</span>` : ""}${badges(v)}${fam(t.family)}${t.topic ? `<span class="rs-tag">${esc(t.topic)}</span>` : ""}${t.product ? `<span class="rs-tag">${esc(t.product)}</span>` : ""}</div>
        <h2 id="rs-ph">${esc(s?.hook_vi || hookOf(v))}</h2>
        <span class="small muted">${esc(v.channel_name || "")} · ${(PF[v.platform] || [0, 0, ""])[2]} · ${when(v)}${v.duration ? ` · ${dur(v.duration)}` : ""}</span>
        <div class="rs-met">${[["Lượt xem", v.views], ["Thích", v.likes], ["Bình luận", v.comments], ["Chia sẻ", v.shares]].map(([l, x]) => `<div><small>${l}</small><b class="mono">${k(x)}</b></div>`).join("")}</div>
        ${v.x && v.channel_median ? `<span class="small">Gấp <b>${v.x >= 100 ? "hơn 100" : String(v.x).replace(".", ",")} lần</b> mức thường của kênh (${k(v.channel_median)} ${unit(v)})${v.x_age ? `, gấp <b>${String(v.x_age).replace(".", ",")} lần</b> video cùng độ tuổi` : ""}.${few ? ` <span style="color:var(--warn)">Kênh mới có ${v.base_n || 0} video nên số này chỉ để tham khảo.</span>` : ""}</span>` : ""}</div></section>
      <section class="rs-psec"><h3>Đà tăng</h3>${spark(v)}</section>${postedBox(v)}
      <section class="rs-psec"><h3>Vì sao video này giữ được người xem</h3>${s && j.kind === "make" && j.state === "error" ? `<p class="small" style="color:var(--bad)">Viết bài bị lỗi: ${esc(j.error || "")} Bấm “Làm bài này” để thử lại.</p>` : ""}${s ? `<p>${esc(s.mechanism || "")}</p><ul class="rs-whys">${(s.whys || []).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
          <details data-k="beats"><summary>Cấu trúc theo giây</summary>${(s.beats || []).map((b) => `<div class="rs-beat"><span class="mono small muted">${esc(b.t)}</span><span class="rs-role">${esc(b.role)}</span><span>${esc(b.text)}</span></div>`).join("")}</details>`
        : `<p class="small muted">${j.kind === "script" && working(j) ? `${esc(j.step || "Đang chờ")}…` : j.state === "error" ? `<span style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>` : "Chưa đọc kịch bản. Bấm “Làm bài này” để đọc rồi viết luôn, hoặc chỉ đọc để xem trước."}</p><span class="rs-foot"><button class="btn sm" type="button" data-read="${esc(v.key)}" ${working(j) ? "disabled" : ""}>Chỉ đọc kịch bản</button></span>`}</section>
      <section class="rs-psec"><h3>Khách hỏi gì dưới video</h3>${askBox(v)}</section>
      <section class="rs-psec"><h3>Đánh dấu và ghi chú</h3>${markBox(v, st)}</section></div>
    <footer class="rs-pft"><a class="btn" href="${esc(v.url || "#")}" target="_blank" rel="noopener">${I.out} Video gốc</a><span class="sp"></span><a class="btn" href="#/research/v/${encodeURIComponent(v.key)}">Mở trang làm việc</a>${mainBtn(slim, jobs, true)}</footer></aside>`;
}

// ---------- Công thức thắng ----------

const group = (vs, keyOf) => {
  const m = new Map();
  vs.forEach((v) => { const key = keyOf(v); if (key == null || key === "") return; const g = m.get(key) || { key, n: 0, win: 0, best: null }; g.n += 1; g.win += v.win ? 1 : 0; if (!g.best || (v.x || 0) > (g.best.x || 0)) g.best = v; m.set(key, g); });
  return [...m.values()].map((g) => ({ ...g, rate: g.win / g.n }));
};
const DUR = [[0, 15, "Dưới 15 giây"], [15, 30, "15–30 giây"], [30, 60, "30–60 giây"], [60, 90, "60–90 giây"], [90, 1e9, "Trên 90 giây"]];
const HRS = [[0, 6, "0–6 giờ"], [6, 9, "6–9 giờ"], [9, 12, "9–12 giờ"], [12, 15, "12–15 giờ"], [15, 18, "15–18 giờ"], [18, 21, "18–21 giờ"], [21, 24, "21–24 giờ"]];
const bin = (list, x) => list.findIndex(([a, b]) => x >= a && x < b);
const pct = (r) => `${Math.round(r * 100)}%`;
const MIN_N = 5;

export function formula(d, st) {
  const win = DR.resolve(st.dr), vs = d.videos.filter((v) => v.x != null && v.tags?.kind && (!st.ffam || v.tags.family === st.ffam) && (!v.created || DR.inRange(v.created, win)));
  const topics = group(vs.filter((v) => v.tags.topic), (v) => `${v.tags.family}|${v.tags.topic}`).sort((a, b) => (b.n >= MIN_N) - (a.n >= MIN_N) || b.rate - a.rate || b.n - a.n);
  const byBin = (list, f) => { const g = Object.fromEntries(group(vs, (v) => { const i = f(v); return i < 0 ? null : i; }).map((x) => [x.key, x])); return list.map(([, , l], i) => ({ label: l, n: 0, win: 0, rate: 0, ...g[i] })); };
  return { n: vs.length, wins: vs.filter((v) => v.win).length, topics, dur: byBin(DUR, (v) => (v.duration ? bin(DUR, v.duration) : -1)), hour: byBin(HRS, (v) => (/\d\d:\d\d$/.test(v.created || "") ? bin(HRS, +v.created.slice(11, 13)) : -1)) };
}
function bars(list) {
  const ok = list.filter((g) => g.n >= MIN_N), top = Math.max(...ok.map((g) => g.rate), 0.01);
  return `<div class="rs-bars">${list.map((g) => `<div class="rs-barl" title="${esc(g.label)}: ${g.win} video win trong ${g.n} video"><span>${esc(g.label)}</span><span class="rs-track">${g.n >= MIN_N && g.rate ? `<i style="width:${(g.rate / top) * 100}%"></i>` : ""}</span><span class="mono">${g.n >= MIN_N ? pct(g.rate) : "—"}</span><span class="small muted">${g.n >= MIN_N ? `${g.win}/${g.n}` : g.n ? `mới ${g.n} video` : "chưa có"}</span></div>`).join("")}</div>`;
}
export function formulaView(d, st) {
  const f = formula(d, st), avg = f.n ? f.wins / f.n : 0, mine = d.mine;
  const gaps = mine ? f.topics.filter((g) => g.n >= MIN_N && g.rate >= avg && g.win && !mine[g.key]).slice(0, 4) : [];
  const best = (list) => list.filter((g) => g.n >= MIN_N && g.win).sort((a, b) => b.rate - a.rate)[0];
  const bd = best(f.dur), bh = best(f.hour), max = Math.max(...f.topics.filter((g) => g.n >= MIN_N).map((g) => g.rate), 0.01);
  return `<div class="page rs"><section class="rs-bar"><div class="seg" role="group" aria-label="Tuyến">${[["", "Mọi tuyến"], ...Object.keys(FAMN).map((x) => [x, x])].map(([v, l]) => `<button type="button" aria-pressed="${(st.ffam || "") === v}" data-ffam="${v}" title="${esc(FAMN[v] || "")}">${l}</button>`).join("")}</div>${DR.html("research", st.dr)}</section>
    ${f.n < MIN_N ? `<div class="box rs-none"><b>Chưa đủ video để rút ra công thức</b><span class="muted">Cần ít nhất ${MIN_N} video đã gắn nhãn trong khoảng này, hiện có ${f.n}.</span><span class="rs-foot"><a class="btn" href="#/research/channels">Thêm kênh</a></span></div>`
    : `<p class="rs-lead">Trong <b>${f.n} video</b> của đối thủ có <b>${f.wins} video win</b> (${pct(avg)}).${bd ? ` Độ dài thắng nhiều nhất là <b>${esc(bd.label.toLowerCase())}</b> (${pct(bd.rate)}).` : ""}${bh ? ` Khung giờ đăng thắng nhiều nhất là <b>${esc(bh.label)}</b> (${pct(bh.rate)}).` : ""}</p>
    ${gaps.length ? `<section class="box rs-gap"><h2>Đối thủ đang thắng, HuyK chưa có bài</h2><div class="rs-gaps">${gaps.map((g) => { const [fa, tp] = g.key.split("|"); return `<button type="button" data-topic="${esc(tp)}" data-fam="${esc(fa)}">${fam(fa)}<b>${esc(tp)}</b><span class="small muted">${g.win} win trong ${g.n} video</span></button>`; }).join("")}</div></section>` : ""}
    <section class="box"><h2 class="pad0">Chủ đề</h2><div class="rs-scroll"><table class="ctab rs-ft"><thead><tr><th>Chủ đề</th><th>Tỉ lệ win</th><th class="num">Win / tổng</th><th class="num">Bài HuyK đã có</th><th>Video mạnh nhất</th></tr></thead><tbody>
      ${f.topics.slice(0, 20).map((g) => { const [fa, tp] = g.key.split("|"); return `<tr class="${g.n < MIN_N ? "off" : ""}"><td>${fam(fa)} <button type="button" class="lnk" data-topic="${esc(tp)}" data-fam="${esc(fa)}">${esc(tp)}</button></td>
        <td>${g.n >= MIN_N ? `<span class="rs-cell"><span class="rs-track">${g.rate ? `<i style="width:${(g.rate / max) * 100}%"></i>` : ""}</span><b class="mono">${pct(g.rate)}</b></span>` : '<span class="small muted">ít mẫu</span>'}</td>
        <td class="num mono">${g.win} / ${g.n}</td><td class="num mono">${mine ? mine[g.key] || 0 : "—"}</td><td><button type="button" class="lnk one" data-peek="${esc(g.best.key)}">${esc(hookOf(g.best))}</button></td></tr>`; }).join("") || '<tr><td colspan="5" class="muted">Các video này chưa được gắn chủ đề.</td></tr>'}</tbody></table></div></section>
    <div class="rs-two2"><section class="box pad"><h2>Độ dài video</h2>${bars(f.dur)}</section><section class="box pad"><h2>Giờ đăng</h2>${bars(f.hour)}</section></div>
    <p class="small muted">Tỉ lệ win = số video win chia tổng số video cùng nhóm. Nhóm dưới ${MIN_N} video không tính. Đây là điều đã xảy ra ở các kênh đang theo dõi, chưa chắc là nguyên nhân khiến video win.${mine ? "" : " Chưa đọc được Kho content nên chưa so được với bài HuyK đã có."}</p>`}</div>`;
}

// ---------- Bài học ----------

const LST = [["new", "Chờ duyệt"], ["on", "AI đang áp dụng"], ["off", "Đã bỏ"]];
function lessonForm(L, f, busy) {
  const lock = busy ? "readonly" : "", off = busy ? "disabled" : "";
  return `<form class="box rs-lf" data-lform><label>Bài học<textarea class="in" id="rs-ltext" data-lf="text" ${lock} rows="2" maxlength="240" required minlength="10" placeholder="vd: Nên cho xem món đồ hỏng trước khi nói cách sửa">${esc(f.text)}</textarea></label>
    <label><span>Cách làm cho HuyK <span class="muted">(không bắt buộc)</span></span><textarea class="in" id="rs-lhow" data-lf="how" ${lock} rows="2" maxlength="240" placeholder="vd: Cầm chiếc nhẫn gãy sát ống kính ngay câu đầu">${esc(f.how)}</textarea></label>
    <div class="rs-foot"><label>Áp dụng cho<select class="in" data-lf="family" ${off}>${[["", "Mọi tuyến, trừ A4"], ...Object.keys(L.families).map((x) => [x, `${x} · ${FAMN[x]}`])].map(([v, l]) => `<option value="${v}" ${f.family === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label>Nói về<select class="in" data-lf="area" ${off}>${Object.entries(L.areas).map(([v, l]) => `<option value="${v}" ${f.area === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><span class="sp"></span>
      <button class="btn" type="button" data-lcancel ${off}>Huỷ</button><button class="btn pri" type="submit" ${busy ? "disabled" : ""}>${busy === f.id ? "Đang lưu…" : f.id === "new" ? "Thêm và áp dụng" : "Lưu"}</button></div></form>`;
}
function lessonCard(d, l, st, first) {
  if (st.lform?.id === l.id) return l.state === "off" ? "" : lessonForm(d.lessons, st.lform, st.lbusy);
  const vs = l.videos.map((key) => d.videos.find((v) => v.key === key)).filter(Boolean), off = st.lbusy ? "disabled" : "";
  const b = (s, label, cls = "") => `<button class="btn ${cls}" type="button" data-lstate="${s}" data-id="${esc(l.id)}" ${off}>${label}</button>`;
  const edit = `<button class="btn" type="button" data-ledit="${esc(l.id)}" ${off}>Sửa</button>`;
  return `<article class="box rs-ls ${l.state}"><div class="rs-lb"><div class="rs-tags">${l.family ? fam(l.family) : '<span class="rs-tag">Mọi tuyến</span>'}<span class="rs-tag">${esc(d.lessons.areas[l.area] || "")}</span>${l.manual ? '<span class="rs-tag">Đội tự thêm</span>' : ""}${l.src === "doi" ? '<span class="rs-tag">Từ lựa chọn của đội</span>' : ""}${l.src === "ket-qua" ? '<span class="rs-tag">Từ kết quả đăng</span>' : ""}</div>
      <h3>${esc(l.text)}</h3>${l.how ? `<p class="small"><span class="muted">Cách làm:</span> ${esc(l.how)}</p>` : ""}
      <span class="small muted">${[l.n && l.src === "doi" ? `Thấy ở ${l.n} lần đội chọn, chê hoặc sửa bài` : l.n && l.src === "ket-qua" ? `Thấy ở ${l.n} bài HuyK đã đăng` : l.n ? `Thấy ở ${l.n} video win của ${l.channels} kênh${l.channels < 2 ? ", chưa thấy ở kênh khác" : ""}${vs.length < l.n ? `, ${vs.length ? `còn xem được ${vs.length}` : "nay không còn xem được"} vì kênh đã bỏ theo dõi` : ""}` : "", l.used ? `${l.n ? "đã" : "Đã"} dùng ở ${l.used} bài “Làm bài này”` : "", l.by ? `${l.by} cập nhật ${ago(l.edited)}` : ""].filter(Boolean).map(esc).join(" · ")}</span>${l.idle ? `<span class="small rs-idle">Chưa tới lượt dùng: mỗi bài viết chỉ nhận tối đa ${d.lessons.max} bài học, ưu tiên bài đội tự thêm, rồi bài rút từ kết quả đăng, từ lựa chọn của đội, rồi bài có nhiều bằng chứng. Ngừng dùng bớt bài khác nếu bạn muốn dùng bài này.</span>` : ""}</div>
    ${vs.length ? `<div class="rs-lv" role="group" aria-label="Video làm bằng chứng">${vs.slice(0, 5).map((v) => `<button type="button" class="rs-mth" data-peek="${esc(v.key)}" title="${esc(hookOf(v))}" aria-label="Xem: ${esc(hookOf(v))}">${cov(v)}</button>`).join("")}${vs.length > 5 ? `<span class="small muted">+${vs.length - 5}</span>` : ""}</div>` : ""}
    <div class="rs-foot">${l.state === "new" ? b("on", "Duyệt, cho AI dùng", first ? "pri" : "") + edit + b("off", "Bỏ", "ghost") : l.state === "on" ? edit + b("off", "Ngừng dùng", "ghost")
      : b("on", "Dùng lại") + `<button class="btn ghost" type="button" data-ldel="${esc(l.id)}" ${off}>Xoá hẳn</button>`}</div></article>`;
}
function teamBox(d, L) {
  const T = d.taste, M = L.team, j = (d.jobs || {})["lesson:doi"] || {}, run = working(j), on = d.settings?.taste !== false;
  const line = (r) => `<span class="chip" title="${esc(`${r.dim === "channel" ? "Kênh " : ""}${r.label}: ${r.chose} lần chọn, ${r.skip} lần bỏ qua`)}"><span>${r.dim === "channel" ? "Kênh " : ""}${esc(r.label)}</span><b class="mono">${r.w < 0 ? r.skip : r.chose}/${r.chose + r.skip}</b></span>`;
  const gu = !T ? "" : T.liked.length || T.skipped.length
    ? `${T.liked.length ? `<div class="rs-on"><span class="small muted">Hay chọn:</span>${T.liked.map(line).join("")}</div>` : ""}${T.skipped.length ? `<div class="rs-on"><span class="small muted">Hay bỏ qua:</span>${T.skipped.map(line).join("")}</div>` : ""}`
    : `<span class="small muted">Đội đã chọn hoặc bỏ qua ${T.n} video. Mỗi chủ đề, mỗi kênh cần ít nhất ${T.min} lần thì mới thấy được gu.</span>`;
  const ready = M && M.cases >= M.min, go = ready && (M.fresh > 0 || !M.at), none = ready && M.at && !M.fresh;
  const say = !M ? "" : run ? `<span class="run">${esc(j.step || "Đang chờ")}…</span>` : j.state === "error" ? `<span style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>`
    : !ready ? `Đội mới lưu hoặc chê ${M.cases} lần, cần thêm ${M.min - M.cases} lần nữa (lưu một bản hoặc chê cả ba bản ở “Làm bài này”)` : !M.at ? "Đủ để rút bài học"
      : `${j.step && j.state === "done" ? `${esc(j.step)} · rút` : "Rút"} ${esc(ago(M.at))}${M.fresh ? `, có thêm ${M.fresh} lần mới` : ", chưa có lần mới"}`;
  return `<section class="box rs-lsrc rs-team"><h2>Học từ lựa chọn của đội</h2>
    <div class="rs-lt"><div class="rs-lb"><b>Xếp gợi ý “Hôm nay” theo gu và kết quả của đội</b><span class="small muted">Video thuộc chủ đề, kênh đội hay chọn, hoặc bài HuyK làm theo đã lên tốt, được đẩy lên; ngược lại thì xuống dưới, kèm lý do. Tính từ “Để dành”, “Làm bài này”, “Bỏ qua” trong 120 ngày và từ bài đã đăng đủ 3 ngày; không dùng AI.</span>${gu}</div>
      <button type="button" class="switch" role="switch" aria-checked="${on}" data-taste aria-label="Xếp gợi ý Hôm nay theo gu và kết quả của đội"></button></div>
    ${M ? `<div class="rs-lt"><div class="rs-lb"><b>Bản đội chọn, chê và sửa</b><span class="small">Đã lưu <b class="mono">${M.saved}</b> bản${M.edited ? `, sửa lại <b class="mono">${M.edited}</b> bài sau khi lưu` : ""} · chê cả ba bản <b class="mono">${M.rewrite}</b> lần</span>
        ${M.angles.length ? `<div class="rs-on"><span class="small muted">Góc được chọn:</span>${M.angles.map((a) => `<span class="chip" title="${esc(`${a.angle}: được chọn ${a.chose} trong ${a.shown} lần đưa ra`)}"><span>${esc(a.angle)}</span><b class="mono">${a.chose}/${a.shown}</b></span>`).join("")}</div>` : ""}
        <span class="small muted rs-lsay">${say}</span></div>
      <button class="btn sm ${go ? "pri" : ""}" type="button" data-lteam ${!ready || run || none ? "disabled" : ""} ${none ? 'title="Chưa có lần chọn, chê hay sửa bài mới từ lần rút trước"' : ""}>${M.at ? "Rút lại" : "Rút bài học"}</button></div>` : ""}
    <p class="small muted">AI xem bản đội giữ, bản bị chê và câu đội sửa trong Kho content, rồi đề xuất bài học vào mục Chờ duyệt bên dưới. Mỗi lần rút có tính phí AI. Không tính tuyến A4.</p></section>`;
}
const PFN = { tiktok: "TikTok", facebook: "Facebook", instagram: "Instagram", youtube: "YouTube" };
const fresh = (h) => (h == null ? "chưa rõ ngày đăng, chưa tính" : `mới đăng ${h < 24 ? `${h} giờ trước` : `${Math.floor(h / 24)} ngày trước`}, số còn tăng`);
const pfs = (x) => (x.platforms || []).map((p) => PFN[p] || p).join(", ") + (x.posts > 1 ? ` · ${x.posts} lần đăng` : "");
const web = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const pts = (n) => `<b class="mono rs-pt ${n >= 60 ? "up" : n <= 40 ? "down" : ""}">${Math.round(n)}</b>`;
function resultBox(d, L) {
  const R = L.results, j = (d.jobs || {})["lesson:ket-qua"] || {}, run = working(j);
  if (!R || R.state === "error") return `<section class="box rs-lsrc rs-res"><h2>Học từ kết quả khi đăng</h2><p class="small muted">Chưa đọc được số liệu bài đã đăng. Tải lại trang sau ít phút.</p></section>`;
  if (R.state === "loading") return `<section class="box rs-lsrc rs-res"><h2>Học từ kết quả khi đăng</h2><p class="small muted"><span class="run">Đang đọc số liệu bài đã đăng…</span> Tải lại trang sau ít giây để xem.</p></section>`;
  const ready = R.mature >= R.min, go = ready && (R.fresh > 0 || !R.at), none = ready && R.at && !R.fresh;
  const say = run ? `<span class="run">${esc(j.step || "Đang chờ")}…</span>` : j.state === "error" ? `<span style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>`
    : !ready ? `Có ${R.mature} bài đã đăng đủ ${R.hours / 24} ngày, cần thêm ${R.min - R.mature} bài nữa để so được kiểu nào lên tốt` : !R.at ? "Đủ để rút bài học"
      : `${j.step && j.state === "done" ? `${esc(j.step)} · rút` : "Rút"} ${esc(ago(R.at))}${R.fresh ? `, có thêm ${R.fresh} bài mới` : ", chưa có bài mới"}`;
  const grp = (r) => `<span class="chip" title="${esc(`${r.dim_label} · ${r.label}: trung bình ${Math.round(r.avg)} điểm, ${r.n} bài (50 = mức thường của HuyK)`)}"><span>${esc(r.dim_label)}: ${esc(r.label)}</span>${pts(r.avg)}<span class="muted">· ${r.n} bài</span></span>`;
  const one = (x) => `<li><button type="button" class="rs-rl" data-peek="${esc(x.key)}" title="${esc(`${x.title || "Không tên"} · theo: ${x.src_title || "video đã bỏ"} (bấm để xem video gốc)`)}"><span class="rs-rt">${fam(x.family)} ${esc(x.title || "Không tên")}</span><span class="small muted">Theo: ${esc(x.src_title || "video đã bỏ")}${x.angle ? ` · góc ${esc(x.angle)}` : ""}</span></button>
      <span class="small mono">${k(x.views)} lượt xem · ${esc(pfs(x))}</span><span class="small">${x.mature ? pts(x.score) + " điểm" : `<span class="muted">${esc(fresh(x.age_h))}</span>`}</span></li>`;
  return `<section class="box rs-lsrc rs-res"><h2>Học từ kết quả khi đăng</h2>
    ${R.stale ? '<div class="rs-al">Chưa đọc được số liệu mới của bài đã đăng, đang xem bản gần nhất.</div>' : ""}
    <div class="rs-lt"><div class="rs-lb"><b>Bài HuyK làm theo video đối thủ</b><span class="small">${R.n ? `Đã đăng <b class="mono">${R.n}</b> bài${R.mature < R.n ? `, <b class="mono">${R.mature}</b> bài đủ ${R.hours / 24} ngày` : ""}${R.avg != null ? ` · trung bình ${pts(R.avg)} điểm (50 = mức thường của HuyK)` : ""}` : "Chưa có bài nào làm từ màn này được đăng qua hàng đợi đăng."}</span>
        ${R.groups.length ? `<div class="rs-on">${R.groups.map(grp).join("")}</div>` : R.mature ? `<span class="small muted">Mỗi góc viết, kênh gốc, chủ đề cần ít nhất ${R.group_min} bài đủ ngày thì mới so được.</span>` : ""}
        <span class="small muted rs-lsay">${say}</span></div>
      <button class="btn sm ${go ? "pri" : ""}" type="button" data-lres ${!ready || run || none ? "disabled" : ""} ${none ? 'title="Chưa có bài đăng mới đủ ngày từ lần rút trước"' : ""}>${R.at ? "Rút lại" : "Rút bài học"}</button></div>
    ${R.recent.length ? `<details class="rs-lg" data-k="lres"><summary>Bài đã đăng gần đây <span class="mono muted">${R.recent.length}</span></summary><ul class="rs-rlist">${R.recent.map(one).join("")}</ul></details>` : ""}
    <p class="small muted">Số liệu lấy từ Đăng &amp; hiệu quả: điểm 0–100 so với mức thường của HuyK trên nền tảng đó; một bài đăng nhiều nơi vẫn tính là một bài. Chỉ tính bài đăng qua hàng đợi đăng; video đăng tay ngoài hệ thống (kể cả bản A5 bàn giao CapCut) và bài đã xoá khỏi Kho content không nối được. Không tính tuyến A4. Rút bài học có tính phí AI.</p></section>`;
}
export function postedBox(v) {
  if (!v.posted?.length) return "";
  return `<section class="rs-psec"><h3>Bài HuyK đã đăng từ video này</h3><ul class="rs-rlist">${v.posted.map((x) => `<li><span class="rs-rt" title="${esc(x.title || "Không tên")}">${web(x.url) ? `<a href="${esc(web(x.url))}" target="_blank" rel="noopener">${esc(x.title || "Không tên")}</a>` : esc(x.title || "Không tên")}</span>
    <span class="small mono">${k(x.views)} lượt xem · ${esc(pfs(x))}</span><span class="small">${x.mature ? `${pts(x.score)} điểm <span class="muted">(50 = mức thường của HuyK)</span>` : `<span class="muted">${esc(fresh(x.age_h))}</span>`}</span></li>`).join("")}</ul></section>`;
}
export function lessonsView(d, st) {
  const L = d.lessons;
  if (!L) return '<div class="page rs"><div class="box rs-none"><b>Chưa mở được sổ bài học</b><span class="muted">Tải lại trang sau ít phút. Nếu vẫn vậy, báo người phụ trách kỹ thuật.</span></div></div>';
  const jobs = d.jobs || {}, fams = Object.entries(L.families), show = L.items.filter((l) => !st.lfam || !l.family || l.family === st.lfam), f = st.lform,
    loose = f && !show.some((l) => l.id === f.id && l.state !== "off");                // form không có chỗ trong danh sách đang hiện: đưa lên đầu, đừng để mất hút
  const row = ([f, x]) => {
    const j = jobs["lesson:" + f] || {}, run = working(j), vs = d.videos.filter((v) => v.win && v.tags?.family === f && v.tags?.kind === "content"), reading = vs.filter((v) => working(jobs[v.key])).length;
    const bad = vs.filter((v) => !v.script && !v.read && (jobs[v.key] || {}).kind === "script" && jobs[v.key].state === "error").length, left = x.unread, ready = x.read >= L.min, go = ready && (x.fresh > 0 || !x.at);
    const say = run ? `<span class="run">${esc(j.step || "Đang chờ")}…</span>` : reading ? `<span class="run">Đang đọc ${reading} kịch bản…</span>`
      : j.state === "error" ? `<span style="color:var(--bad)">Lỗi: ${esc(j.error || "")}</span>`
        : !x.win ? "Chưa có video win nào ở tuyến này" : !ready ? `Cần đọc ít nhất ${L.min} kịch bản win để thấy điều chung`
          : !x.at ? "Đủ để rút bài học" : `${j.step && j.state === "done" ? `${esc(j.step)} · rút` : "Rút"} ${esc(ago(x.at))}${x.fresh ? `, có thêm ${x.fresh} kịch bản mới` : ", chưa có kịch bản mới"}`;
    return `<div class="rs-lr"><span class="rs-ln">${fam(f)} <b>${esc(FAMN[f])}</b></span><span class="small">Đã đọc <b class="mono">${x.read}/${x.win}</b> video win${x.read ? ` · ${x.channels} kênh` : ""}${bad ? `<span style="color:var(--bad)"> · ${bad} video đọc lỗi</span>` : ""}</span><span class="small muted rs-lsay">${say}</span>
      <span class="rs-foot">${left > 0 ? `<button class="btn sm" type="button" data-lread="${f}" ${run || reading ? "disabled" : ""}>Đọc thêm ${Math.min(left, L.batch)} kịch bản</button>` : ""}
        <button class="btn sm ${go ? "pri" : ""}" type="button" data-llearn="${f}" ${!ready || run || reading ? "disabled" : ""} ${ready ? "" : `title="Cần ít nhất ${L.min} kịch bản win"`}>${x.at ? "Rút lại" : "Rút bài học"}</button></span></div>`;
  };
  return `<div class="page rs">${alerts(d)}${L.stale ? '<div class="rs-al">Chưa kết nối được nơi lưu sổ bài học. Đang xem bản gần nhất, tạm thời chưa sửa được.</div>' : ""}<p class="rs-lead">AI so các video win (video vượt hẳn mức thường của chính kênh đó) để tìm cách làm lặp lại. <b>Bài học chỉ được dùng sau khi bạn duyệt</b>, khi đó AI áp dụng ở “Làm bài này” và ở Kho content.</p>
    <section class="box rs-lsrc"><h2>Rút bài học theo tuyến</h2>${fams.map(row).join("")}<p class="small muted">Đọc kịch bản và rút bài học đều dùng AI, có tính phí; chỉ chạy khi bạn bấm. Sổ này không áp dụng cho tuyến A4. Với tuyến A2, sổ áp dụng ở “Làm bài này”, còn Kho content thường không dùng.</p></section>
    ${teamBox(d, L)}
    ${resultBox(d, L)}
    <section class="rs-bar"><div class="seg" role="group" aria-label="Tuyến">${[["", "Mọi tuyến"], ...fams.map(([f]) => [f, f])].map(([v, l]) => `<button type="button" aria-pressed="${st.lfam === v}" data-lfam="${v}">${l}</button>`).join("")}</div>
      <span class="sp"></span><button class="btn" type="button" data-ledit="new" ${st.lbusy ? "disabled" : ""}>Thêm bài học của đội</button></section>
    ${loose ? lessonForm(L, f, st.lbusy) : ""}
    ${show.length ? LST.map(([s, label]) => {
      const ls = show.filter((l) => l.state === s), cards = ls.map((l, i) => lessonCard(d, l, st, i === 0)).join("");
      return !ls.length ? "" : s === "off" ? `<details class="rs-lg" data-k="loff"><summary>${label} <span class="mono muted">${ls.length}</span></summary><p class="small muted">AI không dùng và cũng không đề xuất lại những bài này.</p>${cards}</details>`
        : `<section class="rs-lg"><h2>${label} <span class="mono muted">${ls.length}</span></h2>${cards}</section>`;
    }).join("") : st.lform ? "" : `<div class="box rs-none"><b>${L.items.length ? "Tuyến này chưa có bài học" : "Sổ chưa có bài học nào"}</b><span class="muted">Bấm “Rút bài học” ở tuyến đã đọc đủ kịch bản, hoặc tự thêm điều đội đã biết.</span></div>`}</div>`;
}

// ---------- Khám phá ----------

const HINT = { tiktok: ["nhẫn cưới", "chế tác nhẫn", "vàng 18k", "nhẫn kim cương", "thợ kim hoàn", "jewelry making"], douyin: ["婚戒", "手工首饰", "黄金首饰", "钻石戒指", "首饰制作"] };
export function discoverView(d, st) {
  const f = st.find, r = f.res;
  return `<div class="page rs"><section class="box pad rs-find"><h2>Tìm kênh mới theo từ khoá</h2>
      <form id="rs-find" class="rs-bar"><div class="seg" role="group" aria-label="Nền tảng">${[["tiktok", "TikTok"], ["douyin", "Douyin"]].map(([v, l]) => `<button type="button" aria-pressed="${f.pf === v}" data-fpf="${v}">${l}</button>`).join("")}</div>
        <label class="search rs-q">${I.find}<input id="rs-word" name="word" type="search" required minlength="2" maxlength="60" placeholder="${f.pf === "douyin" ? "Gõ tiếng Trung, vd: 婚戒" : "vd: nhẫn cưới"}" aria-label="Từ khoá" autocomplete="off" value="${esc(f.word)}"></label>
        <select class="in" data-fdays aria-label="Thời gian đăng">${[[7, "7 ngày qua"], [30, "30 ngày qua"], [180, "6 tháng qua"], [0, "Mọi lúc"]].map(([v, l]) => `<option value="${v}" ${f.days === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        <button class="btn pri" type="submit" ${f.busy ? "disabled" : ""}>${f.busy ? "Đang tìm…" : "Tìm kênh"}</button></form>
      <div class="rs-on">${HINT[f.pf].map((w) => `<button type="button" class="chip" data-word="${esc(w)}">${esc(w)}</button>`).join("")}</div>
      <span class="small muted">Mỗi lần tìm dùng tối đa 2 lượt gọi TikHub, tìm lại cùng từ khoá trong 30 phút thì không tốn thêm. Kênh nhỏ mà có video lớn được xếp trước.</span></section>
    ${f.err ? `<div class="rs-al bad">${esc(f.err)}</div>` : ""}
    ${r ? `<p class="rs-lead"><b>${r.channels.length} kênh</b> từ ${r.videos} video về “${esc(r.keyword)}” trên ${PF[r.platform][2]}.</p>
      <section class="rs-finds">${r.channels.map((c) => `<article class="box rs-fc"><header><span class="rs-av">${img(c.avatar)}<b>${esc((c.name || "?").trim()[0] || "?")}</b></span>
          <span class="rs-fn"><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name || c.handle)}</a><span class="small muted">${c.followers != null ? `${k(c.followers)} người theo dõi · ` : ""}${c.n} video khớp</span></span>
          ${c.followed ? '<span class="chip ok">Đang theo dõi</span>' : `<button class="btn" type="button" data-follow="${esc(c.link)}" ${st.adding === c.link ? "disabled" : ""}>${st.adding === c.link ? "Đang thêm…" : "Theo dõi"}</button>`}</header>
          ${c.reach >= 2 ? `<p class="small"><b>Video cao nhất gấp ${c.reach >= 100 ? "hơn 100" : String(c.reach).replace(".", ",")} lần số người theo dõi.</b></p>` : ""}
          <div class="rs-fv">${c.videos.map((v) => `<a href="${esc(v.url || "#")}" target="_blank" rel="noopener" title="${esc(v.title || "")}"><span class="rs-th">${img(v.cover)}<span class="rs-b bl mono">${v.views ? "▶" : "♥"} ${k(v.views || v.likes)}</span></span><span class="small">${esc(v.title || "(không có mô tả)")}</span></a>`).join("")}</div></article>`).join("") || '<div class="box rs-none"><b>Không thấy kênh nào</b><span class="muted">Thử từ khoá ngắn hơn hoặc nới khoảng thời gian.</span></div>'}</section>` : ""}</div>`;
}

// ---------- Kênh ----------

export function addForm(st, per) {
  return `<form class="rs-add" id="rs-add"><label class="rs-lk"><span class="small muted">Link kênh hoặc @tên</span><input class="in" name="link" id="rs-link" required minlength="2" maxlength="600" placeholder="https://www.tiktok.com/@ten-kenh" autocomplete="off" value="${esc(st.link)}"></label>
      <label class="rs-lm"><span class="small muted">Số video mới nhất</span><input class="in" type="number" name="limit" min="5" max="300" step="1" value="${esc(st.limit ?? per)}" inputmode="numeric"></label>
      <button class="btn pri" type="submit">Theo dõi kênh</button>
      <div class="rs-pfs" id="rs-pfs">${Object.entries(PF).map(([p, x]) => `<span class="rs-pfchip" data-p="${p}"><i style="background:${x[1]}"></i>${x[2]}</span>`).join("")}</div></form>`;
}
const schedVal = (s) => (s.mode === "off" || (s.mode !== "daily" && !s.every_h) ? "off" : s.mode === "daily" ? "daily" : `i${s.every_h}`);
function pace(vs) {                                                  // nhịp đăng: chỉ đúng trong các video đã lấy
  const t = vs.map((v) => v.created).filter(Boolean).sort();
  if (t.length < 3) return "—";
  const days = Math.max(1, (new Date(t.at(-1).replace(" ", "T")) - new Date(t[0].replace(" ", "T"))) / 864e5), w = (t.length / days) * 7;
  return w >= 10 ? `${Math.round(w / 7)} / ngày` : `${w.toFixed(w < 3 ? 1 : 0).replace(".", ",")} / tuần`;
}
export function channelsView(d, st) {
  const jobs = d.jobs || {}, s = d.settings;
  const list = d.channels.filter((c) => !st.chLabel || c.label === st.chLabel).map((c) => { const vs = d.videos.filter((v) => v.channel === c.id), win = vs.filter((v) => v.win).length; return { c, vs, win, rate: vs.length ? win / vs.length : 0 }; });
  const key = { rate: (x) => -x.rate, fans: (x) => -(x.c.followers || 0), med: (x) => -(x.c.median || 0) }[st.chSort];
  if (key) list.sort((a, b) => key(a) - key(b));
  const row = ({ c, vs, win, rate }) => {
    const j = jobs[c.id], busy = working(j), topics = group(vs.filter((v) => v.tags?.topic), (v) => v.tags.topic).sort((a, b) => b.n - a.n).slice(0, 2).map((g) => g.key);
    const stt = busy ? `<span class="run">${esc(j.step || "Đang chờ")}…</span>` : c.status === "error" ? `<span style="color:var(--bad)">${esc(c.error || "Lỗi")}</span><span class="small muted">${c.uid && c.auto !== false && d.next_run ? "lượt sau tự thử lại" : "cần bấm crawl lại"}</span>` : `${esc(ago(c.last_crawl))}`;
    return `<tr class="rs-ch"><td><span class="rs-cn"><span class="rs-av">${img(c.avatar)}<b>${esc((c.name || c.handle || "?").trim()[0] || "?")}</b>${pfc(c.platform, "sm")}</span>
        <span class="rs-fn"><button type="button" class="lnk" data-chv="${esc(c.id)}" title="Xem video của kênh">${esc(c.name || c.handle || c.ref?.value || "Kênh mới")}</button><span class="small muted">${c.followers != null ? `${k(c.followers)} theo dõi` : (PF[c.platform] || [0, 0, ""])[2]}${c.label ? ` · ${esc(c.label)}` : ""}</span></span></span></td>
      <td class="num mono" data-l="Video">${vs.length}</td><td class="num mono" data-l="Nhịp đăng">${pace(vs)}</td><td class="num mono" data-l="Mức thường">${c.median ? k(c.median) : "—"}</td><td class="num" data-l="Tỉ lệ win"><b class="mono">${vs.length ? pct(rate) : "—"}</b> <span class="small muted">${win} win</span></td>
      <td data-l="Hay làm" class="small">${esc(topics.join(", ")) || "—"}</td><td data-l="Lần lấy gần nhất" class="rs-cs">${stt}</td>
      <td class="rs-cha"><button type="button" class="switch" role="switch" aria-checked="${c.auto !== false}" data-auto="${esc(c.id)}" title="Tự crawl theo lịch" aria-label="Tự crawl theo lịch"></button>
        <a class="btn icon sm" href="${esc(c.url || "#")}" target="_blank" rel="noopener" title="Mở kênh gốc" aria-label="Mở kênh gốc">${I.out}</a>
        <button class="btn icon sm" type="button" data-crawl="${esc(c.id)}" title="Crawl lại" aria-label="Crawl lại" ${busy ? "disabled" : ""}>${I.again}</button>
        <button class="btn icon sm danger" type="button" data-rmch="${esc(c.id)}" title="Bỏ theo dõi" aria-label="Bỏ theo dõi">${I.x}</button></td></tr>`;
  };
  const sel = (v, cur, l) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`;
  const vcbi = d.vcbi ? `<div class="rs-vcbi"><button class="btn" type="button" data-rvcbi>Lấy kênh từ VCBI</button><span class="small muted">Các kênh, page team đã thêm ở VCBI › Khám phá kênh. Video vẫn do TikHub lấy theo lịch crawl bên dưới.</span></div>` : "";
  return `<div class="page rs">${alerts(d)}<section class="box pad"><h2>Thêm kênh</h2>${addForm(st, s.per_channel)}${vcbi}</section>
    ${d.channels.length ? `<section class="box"><div class="rs-chh"><h2>Kênh theo dõi <span class="mono muted">${d.channels.length}</span></h2><span class="sp"></span>
        <div class="seg sm" role="group" aria-label="Lọc nhãn kênh">${[["", "Tất cả"], ["Content", "Content"], ["Sản phẩm", "Sản phẩm"]].map(([v, l]) => `<button type="button" aria-pressed="${st.chLabel === v}" data-chl="${v}">${l}</button>`).join("")}</div>
        <select class="in" data-rf="chSort" aria-label="Xếp kênh theo">${sel("", st.chSort, "Mới thêm")}${sel("rate", st.chSort, "Tỉ lệ win")}${sel("med", st.chSort, "Mức thường")}${sel("fans", st.chSort, "Người theo dõi")}</select>
        <button class="btn" type="button" data-rall>Crawl tất cả</button></div>
      <div class="rs-scroll"><table class="ctab rs-ct"><thead><tr><th>Kênh</th><th class="num">Video</th><th class="num">Nhịp đăng</th><th class="num">Mức thường</th><th class="num">Tỉ lệ win</th><th>Hay làm</th><th>Lần lấy gần nhất</th><th><span class="small">Tự crawl</span></th></tr></thead><tbody>${list.map(row).join("") || '<tr><td colspan="8" class="muted">Không có kênh thuộc nhãn này.</td></tr>'}</tbody></table></div></section>` : ""}
    <section class="box pad rs-set"><h2>Lịch và cách chấm</h2><div class="rs-setg">
      <label><span class="small muted">Tự crawl</span><select class="in" data-rsched>${[["off", "Tắt"], ["i6", "Mỗi 6 giờ"], ["i12", "Mỗi 12 giờ"], ["i24", "Mỗi 24 giờ"], ["daily", "Hàng ngày theo giờ"]].map(([v, l]) => sel(v, schedVal(s), l)).join("")}</select></label>
      ${s.mode === "daily" ? `<label><span class="small muted">Giờ crawl (cách nhau dấu phẩy)</span><span class="rs-num"><input class="in" id="rs-times" value="${esc(st.times ?? (s.times || []).join(", "))}" placeholder="07:00, 19:00"><button class="btn" type="button" data-rtimes>Lưu</button></span></label>` : ""}
      <label><span class="small muted">Gọi là video win khi gấp</span><select class="in" data-rset="win_x">${[3, 5, 8, 10].map((x) => `<option value="${x}" ${+s.win_x === x ? "selected" : ""}>${x} lần mức thường của kênh</option>`).join("")}</select></label>
      <label><span class="small muted">Mặc định mỗi kênh lấy</span><span class="rs-num"><input class="in" type="number" min="5" max="300" step="1" data-rset="per_channel" value="${esc(st.perCh ?? s.per_channel)}"><span class="small muted">video</span></span></label>
      ${d.vcbi ? `<label><span class="small muted">Tự lấy kênh mới từ VCBI</span><span class="rs-num"><button type="button" class="switch" role="switch" aria-checked="${!!s.vcbi_auto}" data-rvcbiauto aria-label="Tự lấy kênh mới từ VCBI"></button><span class="small muted">6 giờ một lần</span></span></label>` : ""}
      <label><span class="small muted">Đọc sẵn kịch bản video win</span><select class="in" data-rset="auto_read">${[[0, "Tắt"], [1, "1 video mỗi kênh, mỗi lượt"], [2, "2 video mỗi kênh, mỗi lượt"], [5, "5 video mỗi kênh, mỗi lượt"]].map(([v, l]) => `<option value="${v}" ${+(s.auto_read || 0) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <span class="small muted">${d.next_run ? `Đang chạy: ${esc(d.next_run)}. ` : "Tự crawl đang tắt. "}Crawl 6 giờ một lần thì thấy video đang lên sớm hơn nhưng tốn lượt gọi TikHub hơn. Đọc sẵn kịch bản dùng thêm tiền AI cho mỗi video.</span></section></div>`;
}
