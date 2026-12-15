// Left-pane option tabs bound to job settings: Âm thanh, Văn bản, Hiệu ứng, AI. Controls carry
// data-set (setting key) + data-value (JSON) and are wired generically by library-panel.js.
import { esc, money, GEN_LABEL } from "./format-helpers.js";
import { isVi } from "./i18n.js";
const ZERO = () => (isVi() ? "0đ" : "$0");

const cfg = (s) => ({ ...s.boot.settings_defaults, ...(s.draftSettings || {}), ...(s.job?.settings || {}) });
const locked = (s) => (s.busy ? "disabled" : "");

export const SUBTITLE_FONTS = [
  ["be-vietnam-pro", "Be Vietnam Pro", "'Be Vietnam Pro', sans-serif", "Hiện đại"],
  ["roboto", "Roboto", "'Roboto', sans-serif", "Phổ thông"],
  ["montserrat", "Montserrat", "'Montserrat', sans-serif", "Thanh lịch"],
  ["inter", "Inter", "'Inter', sans-serif", "Tối giản"],
  ["nunito", "Nunito", "'Nunito', sans-serif", "Bo tròn"],
  ["quicksand", "Quicksand", "'Quicksand', sans-serif", "Mềm mại"],
  ["oswald", "Oswald", "'Oswald', sans-serif", "Cao · mạnh"],
  ["anton", "Anton", "'Anton', sans-serif", "Cực đậm"],
  ["barlow-condensed", "Barlow Condensed", "'Barlow Condensed', sans-serif", "Gọn · nổi"],
  ["chakra-petch", "Chakra Petch", "'Chakra Petch', sans-serif", "Sắc nét"],
  ["playfair", "Playfair Display", "'Playfair Display', serif", "Cổ điển"],
  ["merriweather", "Merriweather", "'Merriweather', serif", "Trang trọng"],
  ["lora", "Lora", "'Lora', serif", "Nhẹ nhàng"],
  ["cormorant", "Cormorant Garamond", "'Cormorant Garamond', serif", "Luxury"],
  ["patrick-hand", "Patrick Hand", "'Patrick Hand', cursive", "Viết tay"],
  ["dancing-script", "Dancing Script", "'Dancing Script', cursive", "Thư pháp"],
  ["pacifico", "Pacifico", "'Pacifico', cursive", "Cọ mềm"],
];

function opt(s, key, value, title, sub) {
  const on = cfg(s)[key] === value ? " on" : "";
  return `<button class="opt${on}" data-set="${key}" data-value='${JSON.stringify(value)}' ${locked(s)}><b>${title}</b><small>${sub || ""}</small></button>`;
}

function toggle(s, key, label, sub) {
  const value = cfg(s)[key];
  return `<div class="toggle"><span>${label}<br><small class="hint">${sub}</small></span>
    <button class="switch ${value ? "on" : ""}" data-set="${key}" data-value='${JSON.stringify(!value)}' ${locked(s)} aria-label="${label}"></button></div>`;
}

export function renderAudioTab(s) {
  const c = cfg(s);
  const tracks = s.boot.music.map((t) => opt(s, "music_track", t.id, esc(t.name), t.duration > 0 ? `${t.duration}s` : "")).join("");
  return `<div class="sec"><div class="sec-title">Giọng đọc (VO)</div><div class="opt-grid">
      ${opt(s, "voice", "huyk", "Giọng HuyK", "clone Cartesia · Sonic (dự phòng MiniMax)")}
      ${opt(s, "voice", "demo", "Giọng demo", "macOS “Linh” · offline")}</div>
      <p class="hint" style="margin-top:6px">Cảm xúc từng câu chỉnh ở panel phải → tab <b>Giọng</b>.</p></div>
    <div class="sec"><div class="sec-title">Nhạc nền</div><div class="opt-list">${tracks}</div>
      <div class="field">Âm lượng nhạc (tự hạ khi có giọng)<div class="range-row">
        <input type="range" min="0" max="0.8" step="0.02" value="${c.music_volume}" data-set="music_volume" ${locked(s)}><output>${Math.round(c.music_volume * 100)}%</output></div></div>
      <p class="hint">Mỗi video tự chọn một bài khác nhau và lấy đoạn đang có nhạc (bỏ phần dạo đầu / im lặng).${c.music_start ? ` Bài này bắt đầu từ giây ${Math.round(c.music_start)}.` : ""}</p></div>`;
}

export function renderTextTab(s) {
  const on = cfg(s).subtitles !== false;
  const c = cfg(s);
  const curFont = c.subtitle_font || "be-vietnam-pro";
  const fontMeta = SUBTITLE_FONTS.find(([v]) => v === curFont) || SUBTITLE_FONTS[0];
  const fontBtns = SUBTITLE_FONTS.map(([v, label, css, tag]) => {
    const active = curFont === v ? " on" : "";
    return `<button type="button" class="opt font-opt${active}" data-set="subtitle_font" data-value='${JSON.stringify(v)}' ${locked(s)}>
      <b style="font-family:${css}">${esc(label)}</b>
      <small>${esc(tag)}</small>
    </button>`;
  }).join("");

  return `<div class="sec"><div class="sec-title">Chữ trên video</div>${toggle(s, "subtitles", "Hiện phụ đề", "Tắt là ẩn dòng chữ trên preview")}
      ${on ? "" : `<p class="hint">Phụ đề đang tắt. Bật lại để chỉnh nền, màu, cỡ và phông chữ.</p>`}
      <div style="${on ? "" : "opacity:.45;pointer-events:none"}">
        <div class="opt-grid" style="margin-top:8px">
          ${opt(s, "subtitle_style", "box", "Nền đen", "chữ trắng")}
          ${opt(s, "subtitle_style", "white", "Nền trắng", "chữ đen")}
          ${opt(s, "subtitle_style", "yellow", "Nền vàng", "chữ đen")}
          ${opt(s, "subtitle_style", "gold", "Nền đen", "chữ vàng")}
          ${opt(s, "subtitle_style", "outline", "Viền đen", "chữ trắng · không nền")}
          ${opt(s, "subtitle_style", "stroke_yellow", "Viền đen", "chữ vàng · không nền")}
          ${opt(s, "subtitle_style", "shadow", "Đổ bóng", "chữ trắng · không nền")}
          ${opt(s, "subtitle_style", "plain", "Không nền", "chữ trắng")}
          ${opt(s, "subtitle_style", "ink", "Không nền", "chữ đen")}
          ${opt(s, "subtitle_style", "kenh", "Chuẩn kênh", "trắng viền mảnh")}
        </div>
        <div class="opt-grid" style="margin-top:8px">
          ${opt(s, "subtitle_size", "sm", "Cỡ nhỏ", "")}
          ${opt(s, "subtitle_size", "md", "Cỡ vừa", "")}
          ${opt(s, "subtitle_size", "lg", "Cỡ lớn", "")}
        </div>
        <div class="cap-stage">
          <p class="cap-demo ${esc(c.subtitle_style || "box")} cap-${esc(c.subtitle_size || "md")}" style="font-family:${fontMeta[2]}" aria-hidden="true">Nền và chữ xem trước · 18K</p>
          <small class="cap-font-name">${esc(fontMeta[1])} · ${esc(fontMeta[3])}</small>
        </div>
        <div class="field" style="margin-top:10px">
          <span class="sec-title" style="margin:0 0 4px">Phông chữ <span>${SUBTITLE_FONTS.length} kiểu</span></span>
          <div class="font-grid">${fontBtns}</div>
        </div>
      </div>
    </div>
    <div class="sec"><div class="sec-title">Chữ hook (0–5s)</div>${toggle(s, "hook_text", "Hiện câu hook đầu video", "8 từ đầu của kịch bản, chữ vàng phía trên")}</div>`;
}

export function renderEffectsTab(s) {
  return `<div class="sec"><div class="sec-title">Chuyển cảnh giữa các phần</div><div class="opt-grid">
      ${opt(s, "transition", "cut", "Cắt thẳng", "nhịp nhanh")}
      ${opt(s, "transition", "dip", "Mờ qua đen", "fade đen 0,18s")}
      ${opt(s, "transition", "fade", "Mờ hoà", "cross-fade 0,2s")}
      ${opt(s, "transition", "slide", "Trượt ngang", "shot sau đẩy shot trước")}
      ${opt(s, "transition", "zoom_in", "Zoom vào", "phóng dần rồi cắt")}
      ${opt(s, "transition", "zoom_out", "Zoom ra", "thu dần rồi cắt")}
      ${opt(s, "transition", "whip", "Whip pan", "lia máy mờ nhòe")}
      ${opt(s, "transition", "flash", "Chớp sáng", "trắng chớp 0,08s")}</div></div>
    <div class="sec"><div class="sec-title">Hiệu ứng trong cảnh</div><div class="opt-grid">
      ${opt(s, "clip_fx", "none", "Không", "giữ nguyên")}
      ${opt(s, "clip_fx", "ken_burns", "Ken Burns", "zoom chậm + pan")}
      ${opt(s, "clip_fx", "slow_zoom", "Zoom chậm", "1.0 → 1.08")}
      ${opt(s, "clip_fx", "shake", "Rung nhẹ", "vibe nhịp")}
      ${opt(s, "clip_fx", "blur_vignette", "Mờ viền", "focus vào giữa")}
      ${opt(s, "clip_fx", "glow", "Phát sáng", "highlight trang sức")}
      ${opt(s, "clip_fx", "mirror", "Gương kép", "reflection nhẹ")}
      ${opt(s, "clip_fx", "rgb_split", "Lệch RGB", "glitch digital")}</div>
      <p class="hint" style="margin-top:6px">Áp cho mọi shot trong video (trừ outro). Có thể ghi đè từng shot ở timeline (lượt sau).</p></div>
    <div class="sec"><div class="sec-title">Bộ lọc màu</div><div class="opt-grid">
      ${opt(s, "color", "none", "Gốc", "không chỉnh")}
      ${opt(s, "color", "warm", "Trang sức ấm", "vàng, đá ấm")}
      ${opt(s, "color", "cool", "Bạc lạnh", "bạc, đá xanh")}
      ${opt(s, "color", "high_contrast", "Tương phản cao", "đậm · nổi khối")}
      ${opt(s, "color", "soft_film", "Film mềm", "grain nhẹ")}
      ${opt(s, "color", "bw", "Trắng đen", "cổ điển")}</div></div>
    <div class="sec"><div class="sec-title">Logo thương hiệu</div>${s.job && s.job.lang !== "vi"
      ? `<p class="hint">Bản ${(s.job.lang || "").toUpperCase()} không hiện logo. Logo chỉ gắn trên bản tiếng Việt (cùng outro HuyK).</p>`
      : toggle(s, "logo", "Logo HuyK ở outro", "chỉ phủ khi clip outro chưa có logo · không gắn lên cảnh chế tác · chỉ bản tiếng Việt")}</div>`;
}

export function renderAiTab(s) {
  if (!s.job) return '<p class="hint">Dựng video để xem các đề xuất AI.</p>';
  const rows = s.job.parts.filter((p) => (p.gen_options || []).length).map((p) => {
    const active = p.shots.some((sh) => sh.selected.kind === "gen");
    return `<div class="gen-card${active ? "" : " shoot"}"><div class="row"><b>${esc(p.part_id.toUpperCase())} · ${esc(p.role_label)}</b>
      <span class="chip ${active ? "ai" : ""}">${active ? "đang dùng AI" : "footage thật"}</span></div>
      ${p.gen_options.map((g) => `<div class="row" style="margin-top:6px"><span>${esc(GEN_LABEL[g.type] || g.type)} · ${g.type === "shoot_request" ? ZERO() : money(g.est_cost_usd)}</span>
        <button class="small-btn" data-ai-gen="${g.gen_id}" data-part="${p.part_id}" ${locked(s)}>Dùng</button></div>`).join("")}</div>`;
  }).join("");
  return `<div class="sec"><div class="sec-title">Đề xuất AI generate <span>${money(s.job.totals.gen_cost_usd)}</span></div>
    <p class="hint" style="margin-bottom:8px">Agent chỉ đề xuất AI khi kho thiếu cảnh. Không bao giờ sinh quá trình chế tác của SPU (phiếu quay bổ sung).</p>${rows}</div>`;
}
