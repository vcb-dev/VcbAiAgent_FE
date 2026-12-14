// Quy tắc đặt tên file / link trong Kho sưu tầm — bản JS của VcbAiAgent_AI/server/kho_name.py (giữ hai bên khớp nhau).
//   Đối tượng_LOẠI_Tên riêng_Năm_Mô tả      vd  Cartier_NGUOI_Louis Cartier_1898_chân dung trong cửa hàng
// Tên riêng là phần máy so với lời thoại khi dựng video; Đối tượng trùng tên thư mục gốc (thương hiệu / người).

export const NAME_TYPES = [
  ["NGUOI", "Người", "chân dung, nhà sáng lập, nhà thiết kế, người nổi tiếng đeo"],
  ["SP", "Sản phẩm", "một món, một bộ sưu tập, cận cảnh chi tiết"],
  ["NOI", "Nơi chốn", "cửa hàng, trụ sở, con phố, thành phố, bảo tàng"],
  ["SK", "Sự kiện", "đấu giá, thảm đỏ, đám cưới hoàng gia, ra mắt, vụ trộm"],
  ["TL", "Tư liệu", "ảnh xưa, giấy tờ, bằng sáng chế, bản vẽ, quảng cáo cũ"],
  ["CT", "Chế tác", "tay nghề, quy trình, kỹ thuật, bên trong xưởng"],
  ["TQ", "Tổng quan", "logo, hộp, mặt tiền chung, bài tổng quan / Wikipedia"],
];
export const NAME_PATTERN = "Đối tượng_LOẠI_Tên riêng_Năm_Mô tả";
const ALIASES = {
  NGUOI: "NGUOI", NHANVAT: "NGUOI", NV: "NGUOI", PERSON: "NGUOI", SP: "SP", SANPHAM: "SP", PRODUCT: "SP",
  NOI: "NOI", NOICHON: "NOI", DIADIEM: "NOI", DD: "NOI", PLACE: "NOI", SK: "SK", SUKIEN: "SK", EVENT: "SK",
  TL: "TL", TULIEU: "TL", ARCHIVE: "TL", CT: "CT", CHETAC: "CT", CRAFT: "CT", TQ: "TQ", TONGQUAN: "TQ", BRAND: "TQ",
};
const EMPTY = new Set(["", "x", "-", "0", "?", "khong", "không"]);
const YEAR = /^\s*(?:(1[4-9]\d\d|20\d\d)(?:\s*[-–—]\s*(1[4-9]\d\d|20\d\d|nay|now|hiện nay))?|(?:thập niên\s*)?(1[4-9]\d0|20\d0)s?)\s*$/i;

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d");
export const typeCode = (s) => ALIASES[fold(s).replace(/[^a-z0-9]/gi, "").toUpperCase()] || "";
export const typeLabel = (code) => (NAME_TYPES.find((t) => t[0] === code) || [])[1] || "";
const isYear = (s) => YEAR.test(String(s || ""));
const clean = (s) => String(s || "").replace(/_/g, " ").replace(/\s+/g, " ").trim();

/** Tên → {ok, subject, type, entity, year, desc}; ok = đúng quy tắc. */
export function parseName(text) {
  const name = String(text || "").normalize("NFC").trim().replace(/\.[A-Za-z0-9]{2,5}$/, "");
  const parts = name.split("_").map((p) => p.trim());
  const type = parts.length >= 3 ? typeCode(parts[1]) : "";
  if (!parts[0] || !type) return { ok: false, subject: "", type: "", entity: "", year: "", desc: name };
  const entity = EMPTY.has((parts[2] || "").toLowerCase()) ? "" : parts[2];
  const rest = parts.slice(3);
  const hasYear = rest.length && isYear(rest[0]);
  const skipYear = rest.length && !hasYear && !EMPTY.has(rest[0].toLowerCase());
  return {
    ok: true, subject: parts[0], type, entity, year: hasYear ? rest[0] : "",
    desc: (skipYear ? rest : rest.slice(1)).filter(Boolean).join(" ").trim(),
  };
}

/** Ghép tên theo quy tắc; chưa chọn LOẠI thì giữ tên tự do (mô tả). */
export function buildName({ subject, type, entity, year, desc }) {
  const code = typeCode(type);
  if (!code || !clean(subject)) return clean(desc);
  return [clean(subject), code, clean(entity), clean(year), clean(desc)].join("_");
}

/** Lỗi của một tên so với quy tắc (rỗng = đúng). */
export function nameIssues(text) {
  const p = parseName(text);
  if (!p.ok) return [`Chưa theo quy tắc ${NAME_PATTERN}`];
  const out = [];
  const parts = String(text || "").replace(/\.[A-Za-z0-9]{2,5}$/, "").split("_");
  if (parts.length > 4 && parts[3].trim() && !EMPTY.has(parts[3].trim().toLowerCase()) && !p.year) {
    out.push(`Năm “${parts[3].trim()}” không đọc được: ghi 1898, 1920s hoặc 1847-1942`);
  }
  if (["NGUOI", "SP", "NOI", "SK"].includes(p.type) && !p.entity) out.push("Nên có Tên riêng để máy so với lời thoại");
  if (!p.desc) out.push("Thiếu Mô tả ngắn");
  return out;
}

/** "Người · Louis Cartier · 1898" — hoặc lời nhắc khi tên chưa theo quy tắc. */
export function nameHint(text) {
  const p = parseName(text);
  if (!p.ok) return { ok: false, text: `Chưa theo quy tắc ${NAME_PATTERN} · AI khó chọn đúng hình cho câu thoại` };
  const bits = [p.subject, typeLabel(p.type), p.entity, p.year].filter(Boolean).join(" · ");
  const bad = nameIssues(text);
  return { ok: !bad.length, text: bad.length ? `${bits} · ${bad[0]}` : `Đúng quy tắc: ${bits}` };
}

export const NAME_HELP = `<details class="kho-rule"><summary>Quy tắc đặt tên: ${NAME_PATTERN}</summary>
  <p class="small">Tên riêng = đúng tên người / món / nơi / sự kiện trong hình (vd “Louis Cartier”, “Kim cương Hope”); máy dựng
  video so phần này với lời thoại. Năm: 1898 · 1920s · 1847-1942, không rõ thì để trống.</p>
  <ul class="small">${NAME_TYPES.map(([c, l, w]) => `<li><b>${c}</b> ${l}: ${w}</li>`).join("")}</ul>
  <p class="small muted">Vd: Cartier_NGUOI_Louis Cartier_1898_chân dung trong cửa hàng · Harry Winston_SP_Kim cương Hope_1958_trưng bày ở Smithsonian · Cartier_TQ___logo và hộp quà</p>
</details>`;
