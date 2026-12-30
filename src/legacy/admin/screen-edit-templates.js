// FX → "Template edit video": các kiểu dựng video A2 mà Claude dùng khi dựng qua MCP.
// Thẻ cho thấy template trông ra sao (video mẫu, hoặc khung dọc vẽ từ cấu hình khi chưa có video);
// bấm "Xem chi tiết" để xem chữ, màu, nhịp, âm thanh, duyệt hoặc sửa (mỗi lần lưu là một phiên bản mới).
import { api, esc, media, toast } from './admin-api.js';

// Tạm ẩn "Tạo template" (17/12/2026). Đổi thành true để mở lại.
const ALLOW_CREATE = false;

const STATUS = { dang_dung: ['Đang dùng', 'ok'], de_xuat: ['Chờ duyệt', 'warn'], an: ['Đã ẩn', ''] };
const ORDER = { dang_dung: 0, de_xuat: 1, an: 2 };
const GROUPS = { captions: 'Phụ đề', hook: 'Chữ hook', name_card: 'Thẻ tên', year_card: 'Thẻ năm', chapter_card: 'Thẻ chương', ribbon: 'Dải mốc thời gian', transitions: 'Chuyển cảnh', motion: 'Chuyển động', color: 'Màu', overlays: 'Lớp phủ', audio: 'Âm thanh', pacing: 'Nhịp dựng', layout: 'Bố cục', palette: 'Bảng màu', canvas: 'Khung hình', outro: 'Outro', references: 'Video tham khảo' };
const TEXTS = [
  ['hook', 'Chữ hook', 'Bí mật 100 năm'],
  ['captions', 'Phụ đề', 'Chiếc nhẫn năm 1837'],
  ['name_card', 'Thẻ tên', 'TÊN NHÂN VẬT'],
  ['year_card', 'Thẻ năm', '1837'],
  ['chapter_card', 'Thẻ chương', 'Bước ngoặt'],
  ['ribbon', 'Dải mốc thời gian', '1837 · Mở xưởng đầu tiên'],
];
const EFFECT = { karaoke: 'tô sáng từng chữ', pop: 'bật lên', type_on: 'gõ từng chữ', stamp: 'đóng dấu', fade_up: 'hiện dần lên', fade: 'mờ dần', none: 'hiện thẳng' };
const TRANSITION = { cut: 'Cắt thẳng', fade: 'Mờ chồng', dip: 'Mờ qua đen', diagtr: 'Gạch chéo', wipe: 'Lia', slide: 'Trượt' };
const LAYOUT = { circle_portrait: 'Chân dung tròn', framed_card: 'Khung giấy', cover_focus: 'Tràn khung, giữ chủ thể', center_paper: 'Giữa nền giấy', center_blur: 'Giữa, nền mờ', reflow_safe_zone: 'Trong vùng an toàn' };
const LAYOUT_FOR = [['portrait', 'Ảnh chân dung'], ['landscape', 'Ảnh ngang'], ['object', 'Ảnh đồ vật'], ['document', 'Tài liệu'], ['map', 'Bản đồ'], ['video_portrait', 'Video dọc'], ['video_landscape', 'Video ngang'], ['text', 'Chữ']];
const GRADE = { muted_warm: 'Trầm ấm', archive: 'Tư liệu cũ', archive_sepia: 'Sepia', none: 'Giữ màu gốc', warm: 'Ấm', cool: 'Lạnh' };
const MOOD = { documentary: 'nhẹ, kiểu phim tài liệu', confident: 'tự tin', upbeat: 'tươi vui', emotional: 'cảm xúc' };
const PALETTE = { background: 'Nền', bg: 'Nền', text: 'Chữ', accent: 'Màu nhấn', paper: 'Giấy', ribbon: 'Dải mốc', chapter: 'Thẻ chương', name_tag: 'Thẻ tên' };
const SFX_FOR = { hook: 'Chữ hook', name_card: 'Thẻ tên', year_card: 'Thẻ năm', chapter_card: 'Thẻ chương', transition: 'Chuyển cảnh', accent_transition: 'Chuyển cảnh nhấn' };
const PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13 8z"/></svg>';
const PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zm6 0h4v12H9z"/></svg>';
const starter = () => ({ canvas: { width: 1080, height: 1920, fps: 30, safe_zone: { left: 150, right: 840, top: 256, bottom: 1320 } }, captions: { font: 'Phudu ExtraBold', size: 53, color: '#FFF4E2', effect: 'karaoke', words_min: 4, words_max: 8, y: 1184 }, transitions: { default: 'fade', seconds: .5, huyk: 'fade' }, motion: { ken_burns: 1.08, punch: 1.15 }, color: { preset: 'archive', sepia_before: 1970 }, overlays: { illustration_label: 'Hình ảnh minh họa', logo: 'outro' }, audio: { lufs: -14, music_db: -26, ducking: true }, pacing: { huyk_max_scenes: 2, huyk_max_seconds: 14, huyk_scene_seconds: 6 }, layout: { portrait: 'cover', landscape: 'blur', map: 'paper' } });

const CSS = `
@font-face { font-family:'Phudu'; src:url('/fonts/phudu/Phudu-Medium.ttf') format('truetype'); font-style:normal; font-weight:500; font-display:swap; }
@font-face { font-family:'Phudu'; src:url('/fonts/phudu/Phudu-Bold.ttf') format('truetype'); font-style:normal; font-weight:700; font-display:swap; }
@font-face { font-family:'Phudu'; src:url('/fonts/phudu/Phudu-ExtraBold.ttf') format('truetype'); font-style:normal; font-weight:800; font-display:swap; }
@font-face { font-family:'Phudu'; src:url('/fonts/phudu/Phudu-Black.ttf') format('truetype'); font-style:normal; font-weight:900; font-display:swap; }
.et { display:flex; flex-direction:column; gap:18px; }
.et-top { display:flex; flex-wrap:wrap; gap:12px 20px; align-items:flex-start; }
.et-intro { flex:1; min-width:260px; max-width:72ch; margin:0; color:var(--muted); font-size:13px; line-height:1.55; text-wrap:pretty; }
.et-intro b { color:var(--ink); font-weight:600; }
.et-count { display:flex; gap:6px; flex-wrap:wrap; }
.et-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(min(100%, 460px), 1fr)); gap:16px; }
.et-card { --w:168; display:grid; grid-template-columns:calc(var(--w) * 1px) 1fr; gap:18px; padding:14px; background:var(--pane);
  border:1px solid var(--line); border-radius:14px; transition:border-color .2s; }
.et-card:hover { border-color:var(--line-2); }
.et-shot { --w:168; position:relative; width:calc(var(--w) * 1px); aspect-ratio:9 / 16; border-radius:10px; overflow:hidden; background:#111;
  box-shadow:0 0 0 1px rgba(0,0,0,.08); }
.et-card .et-shot { --w:inherit; }
.et-shot video { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; background:#000; }
.et-nopv { position:absolute; left:8px; right:8px; bottom:8px; padding:4px 6px; border-radius:6px; background:rgba(0,0,0,.62); color:#fff;
  font-size:11px; text-align:center; }
.et-body { min-width:0; display:flex; flex-direction:column; gap:10px; }
.et-body h3 { margin:0; font-size:16px; font-weight:600; letter-spacing:-.01em; line-height:1.3; text-wrap:balance; }
.et-tags { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:6px; }
.et-sum { margin:0; color:var(--ink-2); font-size:13px; line-height:1.5; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.et-facts { display:grid; grid-template-columns:auto 1fr; gap:6px 14px; margin:0; font-size:12.5px; }
.et-facts dt { color:var(--muted); }
.et-facts dd { margin:0; display:flex; flex-wrap:wrap; gap:6px; align-items:center; font-variant-numeric:tabular-nums; }
.et-sw { display:inline-flex; gap:3px; }
.et-sw i { width:14px; height:14px; border-radius:4px; box-shadow:inset 0 0 0 1px rgba(127,127,127,.35); }
.et-foot { margin-top:auto; display:flex; gap:10px; align-items:center; justify-content:flex-end; flex-wrap:wrap; padding-top:4px; }
.et-need { margin-right:auto; color:var(--warn); font-size:12px; }
.et-pager { display:flex; gap:10px; align-items:center; }
.et-empty { padding:36px 20px; text-align:center; color:var(--muted); background:var(--pane); border:1px dashed var(--line-2); border-radius:14px; }
.et-skel .et-shot, .et-skel .et-bar { background:var(--pane-2); }
.et-bar { height:12px; border-radius:6px; }
@media (prefers-reduced-motion:no-preference) { .et-skel .et-shot, .et-skel .et-bar { animation:et-pulse 1.4s ease-in-out infinite; } }
@keyframes et-pulse { 50% { opacity:.5; } }

.et-mock { position:absolute; left:0; top:0; width:1080px; height:1920px; transform:scale(calc(var(--w) / 1080)); transform-origin:0 0; overflow:hidden; }
.et-m-photo { position:absolute; inset:0; }
.et-m-photo.framed { left:150px; top:230px; width:690px; height:820px; border:22px solid var(--paper); box-shadow:0 20px 50px rgba(0,0,0,.45); }
.et-m-photo span { position:absolute; left:22px; top:18px; color:rgba(255,255,255,.8); font:500 26px var(--sans); }
.et-m-t { position:absolute; white-space:nowrap; line-height:1.15; transform:translate(-50%, -50%); }
.et-m-cap { position:absolute; width:690px; text-align:center; line-height:1.25; transform:translate(-50%, -100%); white-space:normal; }
.et-m-rib { position:absolute; left:0; width:1080px; display:flex; align-items:center; padding-left:150px; white-space:nowrap; }

.et-drawer { width:min(960px, 100vw); padding:0; gap:0; }
.et-dh { position:sticky; top:0; z-index:2; display:flex; gap:12px; align-items:flex-start; padding:18px 20px 14px; background:var(--pane); border-bottom:1px solid var(--line); }
.et-dh > div { flex:1; min-width:0; }
.et-dh h2 { margin:0; font-size:18px; font-weight:600; letter-spacing:-.01em; }
.et-dh select { width:auto; min-height:30px; padding:3px 8px; font-size:12.5px; }
.et-old { margin:14px 20px 0; padding:10px 12px; border-radius:10px; background:var(--warn-soft); color:var(--warn); font-size:13px; display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
.et-dbody { display:grid; grid-template-columns:270px 1fr; gap:28px; padding:20px; }
.et-dside { --w:270; position:sticky; top:96px; align-self:start; display:flex; flex-direction:column; gap:14px; }
.et-dside .et-shot { --w:270; }
.et-dmain { min-width:0; display:flex; flex-direction:column; gap:26px; }
.et-sec h3 { margin:0 0 10px; font-size:14px; font-weight:600; }
.et-sec > p { margin:0; font-size:13px; line-height:1.6; color:var(--ink-2); max-width:70ch; }
.et-note { margin-top:8px !important; color:var(--muted) !important; font-size:12.5px !important; }
.et-text { display:grid; grid-template-columns:230px 1fr; gap:14px; align-items:center; padding:10px 0; border-top:1px solid var(--line-soft); }
.et-text:first-of-type { border-top:0; padding-top:0; }
.et-stage { height:64px; border-radius:8px; display:grid; place-items:center; overflow:hidden; padding:0 8px; }
.et-stage > span { white-space:nowrap; max-width:100%; overflow:hidden; text-overflow:ellipsis; line-height:1.2; }
.et-text b { display:block; font-size:13px; font-weight:600; }
.et-text small { display:block; margin-top:2px; color:var(--muted); font-size:12px; line-height:1.45; }
.et-pal { display:flex; flex-wrap:wrap; gap:12px 18px; }
.et-pal div { display:flex; gap:8px; align-items:center; font-size:12.5px; }
.et-pal i { width:30px; height:30px; border-radius:8px; box-shadow:inset 0 0 0 1px rgba(127,127,127,.35); }
.et-pal code { display:block; color:var(--muted); font:400 11px var(--mono); }
.et-kv { display:grid; grid-template-columns:minmax(120px, 190px) 1fr; gap:8px 14px; font-size:13px; margin:0; }
.et-kv dt { color:var(--muted); }
.et-kv dd { margin:0; font-variant-numeric:tabular-nums; }
.et-sfx { display:flex; flex-direction:column; gap:6px; margin-top:12px; }
.et-sfx div { display:flex; gap:10px; align-items:center; font-size:13px; }
.et-sfx code { color:var(--muted); font:400 11.5px var(--mono); }
.et-play { flex:0 0 28px; width:28px; height:28px; border-radius:50%; border:1px solid var(--line); background:var(--pane); color:var(--ink);
  display:grid; place-items:center; cursor:pointer; }
.et-play svg { width:12px; height:12px; fill:currentColor; }
.et-play:hover, .et-play[aria-pressed="true"] { border-color:var(--accent); color:var(--accent); }
.et-refs { margin:0; padding:0; list-style:none; display:flex; flex-direction:column; gap:10px; font-size:13px; }
.et-refs a { color:var(--accent); word-break:break-all; }
.et-refs p { margin:2px 0 0; color:var(--muted); font-size:12.5px; line-height:1.5; }
.et-check { margin:0; padding:0; list-style:none; display:flex; flex-direction:column; gap:6px; font-size:12.5px; }
.et-check li { display:flex; gap:8px; align-items:center; }
.et-check li::before { content:"✓"; flex:0 0 18px; height:18px; border-radius:50%; display:grid; place-items:center; font-size:11px; font-weight:700;
  background:var(--ok-soft); color:var(--ok); }
.et-check li.miss::before { content:"✕"; background:var(--warn-soft); color:var(--warn); }
.et-side-h { margin:0 0 6px; font-size:12px; font-weight:600; color:var(--muted); }
.et-files { margin:0; padding:0; list-style:none; font:400 12px var(--mono); color:var(--ink-2); display:flex; flex-direction:column; gap:3px; word-break:break-all; }
.et-guide > summary { font-size:14px; font-weight:600; padding:2px 0; }
.et-guide[open] > summary { margin-bottom:10px; }
.et-md { font-size:13px; line-height:1.6; color:var(--ink-2); }
.et-md h3, .et-md h4, .et-md h5 { margin:18px 0 6px; font-size:13.5px; font-weight:600; color:var(--ink); }
.et-md p, .et-md ul, .et-md ol { margin:0 0 10px; }
.et-md ul, .et-md ol { padding-left:20px; }
.et-md code { font:400 11.5px var(--mono); background:var(--chip-bg); padding:1px 5px; border-radius:4px; }
.et-md-table { overflow-x:auto; margin:0 0 12px; }
.et-md table { border-collapse:collapse; font-size:12px; min-width:100%; }
.et-md th, .et-md td { border:1px solid var(--line); padding:6px 8px; text-align:left; vertical-align:top; }
.et-md th { background:var(--pane-2); font-weight:600; color:var(--ink); }
.et-dfoot { position:sticky; bottom:0; margin-top:auto; display:flex; gap:8px; align-items:center; flex-wrap:wrap; padding:12px 20px; background:var(--pane); border-top:1px solid var(--line); }
.et-dfoot .sp { flex:1; }
.et-why { color:var(--muted); font-size:12px; }
.et-form { display:flex; flex-direction:column; gap:16px; padding:20px; }
.et-form label { display:flex; flex-direction:column; gap:6px; font-size:13px; font-weight:500; }
.et-form .hint { font-weight:400; color:var(--muted); font-size:12px; }
.et-form textarea.mono { font:400 12px/1.5 var(--mono); }
.et-form fieldset { margin:0; border:1px solid var(--line); border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:8px; }
.et-form legend { padding:0 4px; font-size:13px; font-weight:500; }
.et-adv > summary { font-size:13px; font-weight:500; padding:4px 0; }
.et-adv details { border-top:1px solid var(--line-soft); }
.et-adv details > summary { padding:9px 0; font-size:13px; }
.et-adv textarea { margin-bottom:10px; }
.et-err { margin:0; flex:1 1 220px; color:var(--bad); font-size:12.5px; }
.et-err:empty { display:none; }
@media (max-width:760px) {
  .et-dbody { grid-template-columns:1fr; }
  .et-dside { position:static; align-items:center; }
  .et-text { grid-template-columns:1fr; }
}
@media (max-width:520px) {
  .et-card { --w:120; gap:12px; padding:12px; }
  .et-facts { grid-template-columns:1fr; gap:2px; }
  .et-facts dd { margin-bottom:4px; }
}
`;

// ---------- helpers ----------
const fmt = (n) => Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const col = (v, fb) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fb);
const range = (r) => (Array.isArray(r) && r.length === 2 ? `${fmt(r[0])}–${fmt(r[1])}` : '');
const lower = (s) => String(s).charAt(0).toLowerCase() + String(s).slice(1);
const when = (d) => (d ? new Date(d).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const isReady = (d) => !!d?.previewKey;

function fontCss(s = {}) {
  const name = String(s.font || 'Phudu').replace(/[^\w\s-]/g, '');
  const m = name.match(/\s(Medium|SemiBold|Bold|ExtraBold|Black)$/i);
  const family = m ? name.slice(0, m.index) : name;
  const weight = /^anton$/i.test(family) ? 400   // Anton chỉ có một độ đậm
    : m ? { medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 }[m[1].toLowerCase()] : s.bold === false ? 500 : 700;
  return `font-family:'${family}',var(--sans);font-weight:${weight}`;
}
function fontName(s = {}) { return String(s.font || 'Phudu'); }

// Chữ theo đúng màu/hộp/viền của template; scale đổi cỡ từ khung 1080 px.
function textStyle(s = {}, scale = 1) {
  const size = Math.round((Number(s.size) || 48) * scale * 10) / 10;
  const css = [fontCss(s), `font-size:${size}px`, `color:${col(s.color, '#FFFFFF')}`];
  const box = col(s.box || s.background || s.band, '');
  if (box) css.push(`background:${box}`, 'padding:.1em .38em', 'border-radius:.12em');
  else {
    const o = Math.max(1, (Number(s.outline) || 2.5) * scale * 1.4);
    css.push(`text-shadow:0 0 ${o}px rgba(0,0,0,.9),0 0 ${o}px rgba(0,0,0,.9),0 ${o}px ${o * 2.5}px rgba(0,0,0,.6)`);
  }
  return css.join(';');
}
function bgOf(spec) {
  const p = spec.palette || {};
  return col(p.background || p.bg, '#1F1A16');
}
function captionHtml(s, text) {
  const hi = col(s.highlight, '');
  const words = text.split(' ');
  return words.map((w, i) => (hi && i === 2 ? `<span style="color:${hi}">${esc(w)}</span>` : esc(w))).join(' ');
}

// Khung dọc 1080×1920 vẽ từ cấu hình: hình minh hoạ, thẻ năm, thẻ tên, dải mốc, phụ đề đúng vị trí.
function mock(spec = {}) {
  const p = spec.palette || {}, cx = Number(spec.canvas?.safe_zone?.cx) || 540;
  const framed = /framed|paper/.test(String(spec.layout?.landscape || ''));
  const archive = /archive|warm|sepia/.test(String(spec.color?.preset || ''));
  const photo = archive
    ? 'radial-gradient(circle at 32% 28%,rgba(255,240,215,.45),transparent 42%),linear-gradient(165deg,#a8937a,#5f5043 55%,#2f2721)'
    : 'radial-gradient(circle at 60% 30%,rgba(255,255,255,.35),transparent 40%),linear-gradient(170deg,#7d858c,#3a4045 55%,#15181a)';
  const label = spec.overlays?.illustration_label;
  const at = (s, dx = cx) => `left:${Number(s.x) || dx}px;top:${Number(s.y) || 0}px`;
  const out = [`<div class="et-m-photo${framed ? ' framed' : ''}" style="background:${photo};--paper:${col(p.paper, '#F4EFE6')}">${label ? `<span>${esc(label)}</span>` : ''}</div>`];
  if (!framed) out.push('<div class="et-m-photo" style="background:linear-gradient(180deg,transparent 45%,rgba(0,0,0,.55) 75%)"></div>');
  if (spec.year_card) out.push(`<span class="et-m-t" style="${at(spec.year_card)};${textStyle(spec.year_card)}">1837</span>`);
  if (spec.name_card) out.push(`<span class="et-m-t" style="${at(spec.name_card)};${textStyle(spec.name_card)}">TÊN NHÂN VẬT</span>`);
  const r = spec.ribbon;
  if (r) out.push(`<div class="et-m-rib" style="top:${Number(r.y) || 1214}px;height:${Number(r.height) || 56}px;background:${col(r.band, '#B4262C')};${fontCss(r)};font-size:${Number(r.size) || 36}px;color:${col(r.color, '#FFF')}">1837 · Mở xưởng đầu tiên</div>`);
  const c = spec.captions;
  if (c) out.push(`<div class="et-m-cap" style="left:${cx}px;top:${Number(c.y) || 1184}px;${textStyle(c)}">${captionHtml(c, 'Chiếc nhẫn này ra đời năm 1837')}</div>`);
  return `<div class="et-mock" style="background:${bgOf(spec)}" aria-hidden="true">${out.join('')}</div>`;
}

function swatches(p) {
  const list = [...new Set(Object.values(p || {}).map((v) => col(v, '')).filter(Boolean))];
  return list.length ? `<span class="et-sw">${list.map((c) => `<i style="background:${c}" title="${c}"></i>`).join('')}</span>` : '';
}
function facts(spec = {}) {
  const p = spec.pacing || {}, tr = spec.transitions || {}, out = [];
  if (range(p.shot_seconds)) out.push(['Nhịp', `Mỗi shot ${range(p.shot_seconds)} giây`]);
  if (tr.default) out.push(['Chuyển cảnh', esc(TRANSITION[tr.default] || tr.default) + (tr.accent ? ` · ${esc(lower(TRANSITION[tr.accent] || tr.accent))} khi đổi chương` : '')]);
  if (p.huyk_max_scenes) out.push(['HuyK', `Tối đa ${fmt(p.huyk_max_scenes)} cảnh${p.huyk_max_seconds ? `, tổng ${fmt(p.huyk_max_seconds)} giây` : ''}`]);
  const sw = swatches(spec.palette), grade = spec.color?.preset;
  if (sw || grade) out.push(['Màu', `${sw}${grade ? `<span>${esc(GRADE[grade] || grade)}</span>` : ''}`]);
  return out;
}
// Mô tả ngắn: mô tả riêng nếu có; nếu chỉ lặp tên thì lấy đoạn mở đầu của hướng dẫn (trước mục ## đầu tiên).
function summary(t, d) {
  const desc = String(t.description || '').trim();
  if (desc && desc.replace(/^Template\s+A\d\s+/i, '').trim() !== String(t.name).trim()) return desc;
  const intro = String(d?.guide || '').split(/\n##\s/)[0].split(/\n\s*\n/).map((s) => s.trim()).find((s) => s && !s.startsWith('#') && !s.startsWith('|'));
  return intro ? intro.replace(/\s*\n\s*/g, ' ').replace(/\*\*|`/g, '') : '';
}
function needText(d) {
  const miss = [!d?.previewKey && 'video mẫu'].filter(Boolean);
  return miss.length ? `Thiếu ${miss.join(' và ')} để duyệt` : '';
}

// Markdown tối giản cho hướng dẫn dựng: tiêu đề, đoạn, danh sách, bảng, **đậm**, `code`. Mọi chữ đều esc trước.
function mdHtml(src) {
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const block = /^(#{1,6}\s|\s*\||\s*[-*]\s|\s*\d+\.\s)/;
  const lines = String(src || '').split('\n'), out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = line.match(/^(#{1,6})\s+(.*)/);
    if (h) { const lv = Math.min(5, h[1].length + 2); out.push(`<h${lv}>${inline(h[2])}</h${lv}>`); i++; continue; }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const [head, ...rest] = rows.filter((r) => !/^\s*\|[\s:|-]+\|?\s*$/.test(r));
      out.push(`<div class="et-md-table"><table><thead><tr>${cells(head || '').map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rest.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const list = line.match(/^\s*([-*]|\d+\.)\s+/);
    if (list) {
      const tag = /\d/.test(list[1]) ? 'ol' : 'ul', re = tag === 'ol' ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, items = [];
      while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ''));
      out.push(`<${tag}>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !block.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('');
}

// ---------- screen ----------
export async function renderTemplates(host) {
  let page = 1, response = null, failed = '';
  const details = new Map();             // id → bản hiện tại (spec, guide, file…)
  const links = new Map();               // khoá R2 → { url, at }
  let dr = null;                         // khung chi tiết: { t, cur, view, history, editing, opener }
  let sfx = null;                        // tiếng SFX đang nghe thử
  host.innerHTML = `<style>${CSS}</style><div class="page et" data-list></div><div data-drawer></div>`;
  const listEl = host.querySelector('[data-list]'), drawerEl = host.querySelector('[data-drawer]');

  async function link(id, key) {
    const hit = links.get(key);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.url;
    const { url } = await api.editTemplateLink(id, { key });
    links.set(key, { url, at: Date.now() });
    return url;
  }
  async function attachVideo(shot, d, label) {
    if (!d?.previewKey) return;
    try {
      const [url, poster] = await Promise.all([link(d.id, d.previewKey), d.thumbKey ? link(d.id, d.thumbKey).catch(() => '') : '']);
      if (!shot.isConnected) return;
      const v = document.createElement('video');
      Object.assign(v, { controls: true, playsInline: true, preload: 'metadata', src: `${url}#t=0.1` });
      if (poster) v.poster = poster;
      v.setAttribute('aria-label', `Video mẫu ${label}`);
      shot.append(v);
    } catch { /* giữ khung vẽ từ cấu hình */ }
  }

  function skeleton() {
    const one = '<article class="et-card et-skel" aria-hidden="true"><div class="et-shot"></div><div class="et-body"><div class="et-bar" style="width:70%;height:16px"></div><div class="et-bar" style="width:40%"></div><div class="et-bar"></div><div class="et-bar" style="width:85%"></div><div class="et-bar" style="width:60%"></div></div></article>';
    listEl.innerHTML = `<p class="et-intro" role="status">Đang tải template…</p><div class="et-grid">${one.repeat(3)}</div>`;
  }
  async function load() {
    failed = '';
    skeleton();
    try {
      response = await api.editTemplates({ page, detail: 1 });
      // BE kèm sẵn bản hiện tại (detail); BE bản cũ không kèm thì hỏi từng template
      const got = await Promise.all(response.items.map((t) => ('detail' in t ? t.detail : api.editTemplate(t.id).catch(() => null))));
      response.items.forEach((t, i) => { if (got[i]) details.set(t.id, got[i]); });
    } catch (e) { failed = e.message || 'Không tải được template'; }
    paint();
  }

  function card(t) {
    const d = details.get(t.id), spec = d?.spec || {};
    const [label, tone] = STATUS[t.status] || [t.status, ''];
    const sum = summary(t, d), need = t.status !== 'dang_dung' ? needText(d) : '';
    return `<article class="et-card">
      <div class="et-shot" data-shot="${esc(t.id)}">${mock(spec)}${d?.previewKey ? '' : '<span class="et-nopv">Chưa có video mẫu</span>'}</div>
      <div class="et-body">
        <header><h3>${esc(t.name)}</h3><div class="et-tags"><span class="chip ${tone}">${esc(label)}</span>${t.proposedBy ? '<span class="small muted">Claude đề xuất</span>' : ''}<span class="small muted">Phiên bản ${esc(t.currentVersion)}</span></div></header>
        ${sum ? `<p class="et-sum">${esc(sum)}</p>` : ''}
        ${d ? `<dl class="et-facts">${facts(spec).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : '<p class="small muted">Không đọc được cấu hình.</p>'}
        <div class="et-foot">${need ? `<span class="et-need">${need}</span>` : ''}<button type="button" class="btn sm" data-open="${esc(t.id)}">Xem chi tiết</button></div>
      </div></article>`;
  }
  function paint() {
    if (failed) {
      listEl.innerHTML = `<div class="et-empty" role="alert">Không tải được template: ${esc(failed)}<br><br><button type="button" class="btn sm" data-retry>Thử lại</button></div>`;
      return;
    }
    const items = [...response.items].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));
    const n = (s) => items.filter((t) => t.status === s).length;
    const counts = Object.keys(STATUS).filter(n).map((s) => `<span class="chip ${STATUS[s][1]}">${n(s)} ${lower(STATUS[s][0])}</span>`).join('');
    listEl.innerHTML = `<div class="et-top"><p class="et-intro">Mỗi template là một kiểu dựng video A2 cho Claude: chữ, màu, nhịp, chuyển cảnh và âm thanh. Claude chỉ dựng theo template <b>Đang dùng</b>. Sửa template sẽ lưu thành phiên bản mới; dự án đã mở vẫn giữ phiên bản đã chọn.</p>
        <div class="et-count">${counts}</div>${ALLOW_CREATE ? '<button type="button" class="btn pri" data-new>+ Tạo template</button>' : ''}</div>
      ${items.length ? `<div class="et-grid">${items.map(card).join('')}</div>` : '<div class="et-empty">Chưa có template nào.</div>'}
      ${page > 1 || response.has_more ? `<div class="et-pager"><button type="button" class="btn sm" data-page="-1" ${page === 1 ? 'disabled' : ''}>Trang trước</button><span class="small muted">Trang ${page}</span><button type="button" class="btn sm" data-page="1" ${response.has_more ? '' : 'disabled'}>Trang sau</button></div>` : ''}`;
    listEl.querySelectorAll('[data-shot]').forEach((shot) => {
      const t = items.find((x) => x.id === shot.dataset.shot);
      attachVideo(shot, details.get(t.id), t.name);
    });
  }

  // ---------- khung chi tiết ----------
  function textRows(spec, bg) {
    return TEXTS.filter(([k]) => spec[k]).map(([k, label, sample]) => {
      const s = spec[k], size = Number(s.size) || 48, scale = Math.min(30, Math.max(13, size * 0.3)) / size;
      const bits = [];
      if (k === 'captions' && s.words_min) bits.push(`${fmt(s.words_min)}–${fmt(s.words_max)} chữ mỗi dòng`);
      if (s.effect) bits.push(EFFECT[s.effect] ? `hiệu ứng ${EFFECT[s.effect]}` : s.effect);
      if (s.seconds) bits.push(`hiện ${fmt(s.seconds)} giây`);
      bits.push(`${fontName(s)} ${fmt(size)} px`);
      const stage = k === 'ribbon'
        ? `<span style="${fontCss(s)};font-size:${Math.round(size * scale)}px;color:${col(s.color, '#FFF')};background:${col(s.band, '#B4262C')};padding:.25em .6em">${esc(sample)}</span>`
        : `<span style="${textStyle(s, scale)}">${k === 'captions' ? captionHtml(s, sample) : esc(sample)}</span>`;
      return `<div class="et-text"><div class="et-stage" style="background:${bg}">${stage}</div><div><b>${label}</b><small>${esc(bits.join(' · '))}</small></div></div>`;
    }).join('');
  }
  function kv(rows) {
    const list = rows.filter(([, v]) => v !== '' && v != null && v !== false);
    return list.length ? `<dl class="et-kv">${list.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : '<p class="small muted">Chưa cấu hình.</p>';
  }
  function detailHtml() {
    const { t, cur, view, history } = dr, spec = view.spec || {};
    const [label, tone] = STATUS[t.status] || [t.status, ''];
    const bg = bgOf(spec), p = spec.pacing || {}, tr = spec.transitions || {}, mo = spec.motion || {}, au = spec.audio || {}, co = spec.color || {};
    const zoom = typeof mo.ken_burns === 'object' ? mo.ken_burns?.zoom : mo.ken_burns;
    const latest = view.version === cur.currentVersion;
    const sum = summary(t, view), note = history.find((h) => h.version === view.version)?.note;
    const pal = Object.entries(spec.palette || {}).filter(([, v]) => col(v, ''));
    const sfxRows = Object.entries(au.sfx || {}).filter(([, f]) => typeof f === 'string' && /^[\w.-]+$/.test(f));
    const refs = (Array.isArray(spec.references) ? spec.references : []).filter((r) => /^https?:\/\//i.test(r?.url || ''));
    const ready = isReady(cur);
    const actions = [];
    if (t.status !== 'dang_dung') actions.push(`<button type="button" class="btn pass" data-status="dang_dung" ${ready ? '' : 'disabled'}>${t.status === 'an' ? 'Dùng lại' : 'Duyệt dùng'}</button>`);
    if (t.status !== 'an') actions.push('<button type="button" class="btn danger" data-status="an">Ẩn template</button>');
    return `<header class="et-dh"><div><h2 id="et-title" tabindex="-1">${esc(t.name)}</h2>
        <div class="et-tags"><span class="chip ${tone}">${esc(label)}</span>
          <label class="small muted">Phiên bản <select class="in" data-version aria-label="Chọn phiên bản">${history.map((h) => `<option value="${h.version}" ${h.version === view.version ? 'selected' : ''}>${h.version}${h.version === cur.currentVersion ? ' (mới nhất)' : ''} · ${esc(when(h.createdAt))}</option>`).join('')}</select></label></div></div>
        <button type="button" class="btn sm" data-close>Đóng</button></header>
      ${latest ? '' : `<p class="et-old" role="status">Đang xem phiên bản cũ (${view.version}). Template đang ở phiên bản ${cur.currentVersion}. <button type="button" class="btn sm" data-version-go="${cur.currentVersion}">Về phiên bản mới nhất</button></p>`}
      <div class="et-dbody">
        <aside class="et-dside">
          <div class="et-shot" data-dshot>${mock(spec)}${view.previewKey ? '' : '<span class="et-nopv">Chưa có video mẫu · khung vẽ từ cấu hình</span>'}</div>
          <div><p class="et-side-h">Điều kiện để duyệt</p><ul class="et-check">
            <li class="${cur.previewKey ? '' : 'miss'}">Video mẫu (preview.mp4)</li><li>Bộ dựng tự tạo theo phiên bản khi tải</li></ul></div>
          ${(view.files || []).length ? `<div><p class="et-side-h">Tệp của phiên bản này</p><ul class="et-files">${view.files.map((f) => `<li>${esc(f.name)}</li>`).join('')}</ul></div>` : ''}
        </aside>
        <div class="et-dmain">
          ${sum || note ? `<section class="et-sec"><h3>Tóm tắt</h3>${sum ? `<p>${esc(sum)}</p>` : ''}${note ? `<p class="et-note">Ghi chú phiên bản ${view.version}: ${esc(note)}</p>` : ''}</section>` : ''}
          <section class="et-sec"><h3>Chữ trên video</h3>${textRows(spec, bg) || '<p class="small muted">Chưa cấu hình.</p>'}</section>
          ${pal.length || co.preset ? `<section class="et-sec"><h3>Màu sắc</h3>${pal.length ? `<div class="et-pal">${pal.map(([k, v]) => `<div><i style="background:${col(v, '')}"></i><span>${esc(PALETTE[k] || k)}<code>${esc(v)}</code></span></div>`).join('')}</div>` : ''}
            ${co.preset ? `<p class="et-note">Chỉnh màu: ${esc(GRADE[co.preset] || co.preset)}${co.archive_before ? `; tư liệu trước ${co.archive_before} chuyển ${esc(lower(GRADE[co.archive_preset] || 'màu tư liệu cũ'))}` : ''}.</p>` : ''}</section>` : ''}
          <section class="et-sec"><h3>Nhịp và chuyển cảnh</h3>${kv([
            ['Độ dài mỗi shot', range(p.shot_seconds) && `${range(p.shot_seconds)} giây`],
            ['Số shot mỗi câu', range(p.shots_per_sentence)],
            ['Chuyển cảnh thường', tr.default && esc(TRANSITION[tr.default] || tr.default) + (tr.seconds ? ` · ${fmt(tr.seconds)} giây` : '')],
            ['Chuyển cảnh nhấn', tr.accent && `${esc(TRANSITION[tr.accent] || tr.accent)}${tr.accent_seconds ? ` · ${fmt(tr.accent_seconds)} giây` : ''}${tr.accent_when ? ` · khi ${esc(tr.accent_when)}` : ''}`],
            ['Vào cảnh HuyK', tr.huyk && `${esc(TRANSITION[tr.huyk] || tr.huyk)}${tr.huyk_seconds ? ` · ${fmt(tr.huyk_seconds)} giây` : ''}`],
            ['Cảnh HuyK', p.huyk_max_scenes && `Tối đa ${fmt(p.huyk_max_scenes)} cảnh${p.huyk_scene_seconds ? `, mỗi cảnh ${fmt(p.huyk_scene_seconds)} giây` : ''}${p.huyk_max_seconds ? `, tổng ${fmt(p.huyk_max_seconds)} giây` : ''}`],
            ['Zoom ảnh tĩnh', zoom && `${fmt(zoom)}×, chậm${mo.punch_zoom ? ` · nhấn ${fmt(mo.punch_zoom)}×` : ''}`],
          ])}</section>
          ${spec.layout ? `<section class="et-sec"><h3>Đặt hình trong khung</h3>${kv(LAYOUT_FOR.map(([k, l]) => [l, spec.layout[k] && esc(LAYOUT[spec.layout[k]] || spec.layout[k])]))}</section>` : ''}
          <section class="et-sec"><h3>Âm thanh</h3>${kv([
            ['Giọng đọc', au.voice_lufs != null && `${fmt(au.voice_lufs)} LUFS`],
            ['Nhạc nền', au.music_db != null && `${fmt(au.music_db)} dB${au.ducking ? ', tự hạ khi có giọng' : ''}${au.music_mood ? ` · ${esc(MOOD[au.music_mood] || au.music_mood)}` : ''}`],
            ['Vào / ra nhạc', au.fade_in != null && `${fmt(au.fade_in)} giây / ${fmt(au.fade_out ?? 0)} giây`],
          ])}${sfxRows.length ? `<div class="et-sfx">${sfxRows.map(([k, f]) => `<div><button type="button" class="et-play" data-sfx="${esc(f)}" aria-pressed="false" aria-label="Nghe thử ${esc(f)}">${PLAY}</button><span>${esc(SFX_FOR[k] || k)}</span><code>${esc(f)}</code></div>`).join('')}</div>` : ''}</section>
          ${refs.length ? `<section class="et-sec"><h3>Video tham khảo</h3><ul class="et-refs">${refs.map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.url)}</a>${r.note ? `<p>${esc(r.note)}</p>` : ''}</li>`).join('')}</ul></section>` : ''}
          ${view.guide ? `<details class="et-sec et-guide"><summary>Hướng dẫn dựng cho Claude</summary><div class="et-md">${mdHtml(view.guide)}</div></details>` : ''}
        </div>
      </div>
      <footer class="et-dfoot"><button type="button" class="btn" data-edit>Sửa template</button><span class="sp"></span>
        ${t.status !== 'dang_dung' && !ready ? `<span class="et-why">${esc(needText(cur))}</span>` : ''}${actions.join('')}</footer>`;
  }

  function editHtml() {
    const { cur, view } = dr, spec = view.spec || {};
    const next = cur ? cur.currentVersion + 1 : 1;
    const keys = [...Object.keys(GROUPS).filter((k) => k in spec || k === 'captions'), ...Object.keys(spec).filter((k) => !GROUPS[k])];
    const from = cur && view.version !== cur.currentVersion ? ` từ nội dung phiên bản ${view.version}` : '';
    return `<header class="et-dh"><div><h2 id="et-title" tabindex="-1">${cur ? 'Sửa template' : 'Template mới'}</h2><p class="small muted" style="margin:4px 0 0">${cur ? `${esc(view.name)} · lưu sẽ tạo phiên bản ${next}${from}` : 'Lưu sẽ tạo phiên bản 1'}</p></div>
        <button type="button" class="btn sm" data-cancel-edit>Huỷ</button></header>
      <form class="et-form" id="et-form" data-form>
        <label>Tên<input class="in" name="name" required maxlength="160" value="${esc(view.name || '')}"></label>
        <label>Mô tả ngắn<span class="hint">Template hợp với loại bài nào. Hiện trên thẻ ở danh sách.</span><textarea class="in" name="description" rows="2" maxlength="2000">${esc(view.description || '')}</textarea></label>
        <label>Hướng dẫn dựng cho Claude<span class="hint">Viết bằng Markdown. Claude đọc phần này trước khi dựng.</span><textarea class="in mono" name="guide" rows="14" required maxlength="30000">${esc(view.guide || '')}</textarea></label>
        <details class="et-adv"><summary>Cấu hình chi tiết (JSON)</summary><p class="small muted" style="margin:6px 0">Tất cả template A2 dùng Phudu. Độ đậm được giữ theo vai trò chữ; font khác sẽ được chuyển sang Phudu khi lưu. Sai cú pháp JSON thì không lưu được.</p>
          ${keys.map((k) => `<details><summary>${esc(GROUPS[k] || k)}</summary><textarea class="in mono" data-group="${esc(k)}" rows="8" aria-label="Cấu hình ${esc(GROUPS[k] || k)} (JSON)">${esc(JSON.stringify(spec[k] ?? (k === 'references' ? [] : {}), null, 2))}</textarea></details>`).join('')}</details>
        <fieldset><legend>Tài nguyên</legend><span class="small muted">Font, LUT, SFX, preview.mp4 (video mẫu), thumb.jpg (ảnh bìa). Bộ dựng tự tạo theo phiên bản khi tải. Tải lên trước rồi bấm Lưu.</span>
          <input type="file" data-files multiple accept=".ttf,.otf,.cube,.wav,.mp3,.zip,.mp4,.jpg,.png" ${cur ? '' : 'disabled'} aria-label="Tải tài nguyên template">
          <p class="small" data-upload-state role="status" style="margin:0"></p><ul class="et-files" data-file-list>${(view.files || []).map((f) => `<li>${esc(f.name)}</li>`).join('')}</ul></fieldset>
        <label>Ghi chú phiên bản<input class="in" name="note" maxlength="2000" placeholder="Phiên bản này sửa gì?"></label>
      </form>
      <footer class="et-dfoot"><p class="et-err" data-err role="alert"></p><span class="sp"></span><button type="button" class="btn" data-cancel-edit>Huỷ</button><button type="submit" class="btn pri" form="et-form">Lưu phiên bản ${next}</button></footer>`;
  }

  function stopSfx() {
    if (!sfx) return;
    sfx.audio.pause();
    sfx.button.innerHTML = PLAY;
    sfx.button.setAttribute('aria-pressed', 'false');
    sfx = null;
  }
  function paintDrawer() {
    stopSfx();
    if (!dr) { drawerEl.innerHTML = ''; return; }
    drawerEl.innerHTML = `<div class="scrim" data-close></div><aside class="drawer et-drawer" role="dialog" aria-modal="true" aria-labelledby="et-title">${dr.editing ? editHtml() : detailHtml()}</aside>`;
    drawerEl.querySelector('#et-title').focus();
    if (dr.editing) { wireForm(); return; }
    attachVideo(drawerEl.querySelector('[data-dshot]'), dr.view, dr.t.name);
  }
  async function openDrawer(id, version = 0, opener = null) {
    const [cur, history] = await Promise.all([api.editTemplate(id), api.editTemplateVersions(id)]);
    const view = version && version !== cur.currentVersion ? await api.editTemplate(id, version) : cur;
    details.set(id, cur);
    const t = response?.items.find((x) => x.id === id) || cur;
    dr = { t, cur, view, history, editing: false, opener: opener || dr?.opener };
    paintDrawer();
  }
  function closeDrawer() {
    const back = dr?.opener;
    dr = null;
    paintDrawer();
    if (back?.isConnected) back.focus();
  }

  function wireForm() {
    const form = drawerEl.querySelector('[data-form]'), err = drawerEl.querySelector('[data-err]');
    const draft = { files: [...(dr.view.files || [])], previewKey: dr.view.previewKey || '', thumbKey: dr.view.thumbKey || '' };
    form.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (!form.reportValidity()) return;
      const spec = structuredClone(dr.view.spec || {});
      for (const f of form.querySelectorAll('[data-group]')) {
        try { spec[f.dataset.group] = JSON.parse(f.value); }
        catch {
          f.closest('details').open = true;
          f.closest('.et-adv').open = true;
          f.focus();
          err.textContent = `Mục "${GROUPS[f.dataset.group] || f.dataset.group}" sai cú pháp JSON. Sửa lại rồi lưu.`;
          return;
        }
      }
      const submit = drawerEl.querySelector('[type=submit]');
      submit.disabled = true;
      try {
        const data = new FormData(form);
        const body = { name: data.get('name'), description: data.get('description'), guide: data.get('guide'), note: data.get('note'), spec, tags: dr.view.tags || [], files: draft.files, previewKey: draft.previewKey, thumbKey: draft.thumbKey };
        const saved = await api.editTemplateSave(dr.cur?.id, body);
        toast('Đã lưu phiên bản mới');
        await load();
        await openDrawer(saved.id);
      } catch (e2) { err.textContent = e2.message || 'Không lưu được'; }
      finally { if (submit.isConnected) submit.disabled = false; }
    };
    const files = form.querySelector('[data-files]');
    files.onchange = async () => {
      const state = form.querySelector('[data-upload-state]');
      files.disabled = true;
      try {
        for (const file of files.files) {
          state.textContent = `Đang tải ${file.name}…`;
          const grant = await api.editTemplateUpload(dr.cur.id, { name: file.name });
          const res = await fetch(grant.url, { method: 'PUT', headers: grant.headers, body: file });
          if (!res.ok) throw new Error(`Không tải được ${file.name} (${res.status})`);
          draft.files = draft.files.filter((x) => x.name !== file.name).concat({ name: file.name, key: grant.key });
          if (file.name === 'preview.mp4') draft.previewKey = grant.key;
          if (file.name === 'thumb.jpg') draft.thumbKey = grant.key;
        }
        state.textContent = 'Đã tải. Bấm Lưu để áp dụng.';
        form.querySelector('[data-file-list]').innerHTML = draft.files.map((f) => `<li>${esc(f.name)}</li>`).join('');
      } catch (e) { state.textContent = e.message; }
      finally { files.disabled = false; files.value = ''; }
    };
  }

  host.addEventListener('play', (e) => {   // một video phát một lúc
    host.querySelectorAll('video').forEach((v) => { if (v !== e.target) v.pause(); });
    stopSfx();
  }, true);
  host.onclick = async (e) => {
    const b = e.target.closest('button,[data-close]');
    if (!b) return;
    try {
      if (b.hasAttribute('data-close')) {
        if (dr?.editing && b.classList.contains('scrim')) return;   // đang sửa: chỉ đóng bằng nút Huỷ
        closeDrawer();
        return;
      }
      if (b.hasAttribute('data-retry')) { await load(); return; }
      if (b.dataset.page) { page += Number(b.dataset.page); await load(); return; }
      if (b.dataset.open) { b.disabled = true; await openDrawer(b.dataset.open, 0, b); b.disabled = false; return; }
      if (b.hasAttribute('data-new') && ALLOW_CREATE) {
        dr = { t: null, cur: null, view: { name: '', description: '', guide: '', spec: starter(), files: [] }, history: [], editing: true, opener: b };
        paintDrawer();
        return;
      }
      if (b.dataset.versionGo) { await openDrawer(dr.t.id, Number(b.dataset.versionGo)); return; }
      if (b.hasAttribute('data-edit')) { dr.editing = true; paintDrawer(); return; }
      if (b.hasAttribute('data-cancel-edit')) { if (dr.cur) { dr.editing = false; paintDrawer(); } else closeDrawer(); return; }
      if (b.dataset.status) {
        b.disabled = true;
        await api.editTemplateStatus(dr.t.id, b.dataset.status);
        toast(b.dataset.status === 'an' ? 'Đã ẩn template' : 'Đã duyệt: Claude bắt đầu dùng template này');
        const id = dr.t.id;
        await load();
        await openDrawer(id);
        return;
      }
      if (b.dataset.sfx) {
        const same = sfx?.button === b;
        stopSfx();
        if (same) return;
        host.querySelectorAll('video').forEach((v) => v.pause());
        const audio = new Audio(media(`media/fx/sfx/${b.dataset.sfx}`));
        sfx = { audio, button: b };
        b.innerHTML = PAUSE;
        b.setAttribute('aria-pressed', 'true');
        audio.onended = () => { if (sfx?.audio === audio) stopSfx(); };
        audio.play().catch(() => { if (sfx?.audio === audio) { stopSfx(); toast('Không phát được âm thanh', true); } });
      }
    } catch (e2) {
      toast(e2.message || 'Có lỗi, thử lại', true);
      if (b.isConnected) b.disabled = false;
    }
  };
  host.onchange = async (e) => {
    if (!e.target.matches('[data-version]')) return;
    try { await openDrawer(dr.t.id, Number(e.target.value)); } catch (e2) { toast(e2.message, true); }
  };
  host.onkeydown = (e) => {
    if (e.key === 'Escape' && dr && !dr.editing) closeDrawer();
  };
  const observer = new MutationObserver(() => {
    if (host.isConnected) return;
    stopSfx();
    observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  await load();
}
