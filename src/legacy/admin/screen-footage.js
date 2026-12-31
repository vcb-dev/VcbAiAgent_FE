// Kho footage theo mã SP: chọn SKU rồi xếp công đoạn của đúng mã đó (không gộp mọi mã chung một cột).
import { api, esc, media, thumbImg, toast, toastAction } from "./admin-api.js";
import { hookBody, hookClick, hookCount, hookFiles, loadHook } from "./screen-hook.js";
import { NAME_HELP, NAME_TYPES, buildName, nameHint, parseName } from "./kho-name.js";
import { pickData as pickContent } from "./content-kho.js";
import {
  LEGACY, NO_MAIN, byName, createTree, editorFor, loadPlan, mainOf, placeChange, placeChanged, placeEditor, placeOf,
  placeSubmit, placeValue, whereHtml,
} from "./collect-tree.js";

const st = { kho: "footage", collectOnly: false, roleAdmin: false, watchUser: "", watchTeam: "", lib: "product", cat: "", sku: "", origin: "", step: "", group: "", q: "", letter: "", shown: 60, picked: null, placeEd: null,
  folder: "", teamPath: [], folderEd: null, linkEd: null,
  edit: null,     // khung Sửa: { id, from: "card" | "drawer", vals: { title, note, url, summary, source_url, copyright } }
  menu: null,     // id mục đang mở menu ⋯ trên thẻ
  hideStill: false, shoot: "", shootNow: "", composer: null, boardErr: "", checked: new Set(), lastTick: "", expand: new Set(),
  dirty: false, saving: false };
const clearTicks = () => { st.checked = new Set(); st.lastTick = ""; };
const batchIds = (id) => {
  if (!st.checked.size) return [id];
  const ids = [...st.checked];
  if (id && !st.checked.has(id)) ids.push(id);
  return ids;
};
const LIBS = { product: "Sản phẩm", huyk: "HuyK", illus: "Minh hoạ AI", outro: "Outro", cua_hang: "HuyK cửa hàng" };
const KINDS = [{ key: "nhan", label: "Nhẫn" }, { key: "lac_tay", label: "Lắc tay" },
  { key: "bong_tai", label: "Bông tai" }, { key: "day_chuyen", label: "Dây chuyền" }];
const STEP_VI = {
  do_bac: "Đổ bạc", bat_may_kho: "Bật máy khò", nung_bac: "Nung bạc", do_khuon: "Đổ khuôn",
  lam_nguoi: "Làm nguội", can_bac: "Cán bạc", kho_mem: "Khò mềm", dap_thang: "Dập thẳng",
  uon_khung: "Uốn khung", go_tron: "Gõ tròn", cua_nhan: "Cưa nhẫn", han_noi: "Hàn nối",
  dap_nhan: "Dập nhẫn", dap_co_dinh: "Dập cố định", nau_nhan: "Nấu nhẫn", dua_mai: "Giũa mài",
  khuon_lo_da: "Khoét lỗ đá", dinh_da: "Đính đá", co_dinh_chau: "Cố định chấu",
  danh_bong: "Đánh bóng", hoan_thien: "Hoàn thiện",
  thiet_ke: "Thiết kế", chuan_bi_nguyen_lieu: "Chuẩn bị nguyên liệu", nung_nau: "Nung · khò lửa",
  dap_can: "Đập/cán phôi", tao_dang: "Uốn tạo dáng", cua_cat: "Cưa cắt", han: "Hàn",
  khoan: "Khoan", gan_da_chu: "Gắn đá chủ", lam_sach: "Làm sạch", khac_laser: "Khắc laser",
};
const NEW_STEPS = ["do_bac", "bat_may_kho", "nung_bac", "do_khuon", "lam_nguoi", "can_bac", "kho_mem",
  "dap_thang", "uon_khung", "go_tron", "cua_nhan", "han_noi", "dap_nhan", "dap_co_dinh", "nau_nhan",
  "dua_mai", "khuon_lo_da", "dinh_da", "co_dinh_chau", "danh_bong", "hoan_thien"];
const CRAFT_UI = NEW_STEPS.filter((s) => s !== "hoan_thien");
const NEW_SET = new Set(NEW_STEPS);
const ORIGINS = [
  { key: "huyk_sp", kind: "craft", label: "HuyK chế tác", hint: "Chế tác HuyK quay theo đúng mã này" },
  { key: "tho", kind: "craft", label: "Thợ xưởng", hint: "Chế tác xưởng theo thợ, cùng mã" },
  { key: "legacy", kind: "craft", label: "Kho sẵn", hint: "Clip kho cũ, chưa tách HuyK / thợ" },
  { key: "final", kind: "final", label: "Sản phẩm hoàn thiện", hint: "SP đã xong · beauty / visual của mã này" },
  { key: "huyk", kind: "huyk", label: "HuyK", hint: "HuyK nói, ra hiệu, làm nghề — dùng chung mọi mã" },
  { key: "outro", kind: "outro", label: "Outro", hint: "Clip kết video, ghép cuối mọi video mã này" },
];
const originLabel = (k) => ORIGINS.find((o) => o.key === k)?.label || k;
const isCraftOrigin = () => ORIGINS.find((o) => o.key === st.origin)?.kind === "craft";
const canSort = () => st.lib === "product" && !!st.sku && (isCraftOrigin() || st.origin === "huyk");
const isFinished = (c) => c.craft_step === "hoan_thien" || (c.roles?.product_final || 0) >= 0.5;
let covRef = { rows: [], columns: [] };
let summaryRef = { huyk: 0, outro: 0, illus: 0, collected: 0, skus: {} };
let collectRef = { topics: [], folders: [], clips: [], teamClips: [], pending: [], people: [], viewer: { id: "", team: "", leader: false, admin: false, name: "" } };
let colCounts = null;             // { clips, team }: số trên thanh Kho khi chưa mở Kho sưu tầm
const colN = (rows, k) => String(collectRef.loaded ? (rows || []).length : colCounts?.[k] ?? "");
const isAdminKho = () => st.roleAdmin || !!(collectRef.viewer || {}).admin;
const peopleInScope = () => {
  const people = collectRef.people || [];
  return st.watchTeam ? people.filter((p) => p.team === st.watchTeam) : people;
};
// Kho sưu tầm dùng chung (2026-12-11): ai cũng thấy mục, thư mục và Kho team của mọi người; lọc theo team / người.
// Thêm file / link vào thư mục của bất kỳ ai được (mục là của người thêm). Sửa, xoá, gửi duyệt mục và đổi tên / xoá
// thư mục vẫn chỉ chủ (và admin) — xem ownClip / canPlaceClip / canRename.
const inAdminScope = (c) => {
  if (st.watchUser) return clipOfPerson(c, st.watchUser);
  if (!st.watchTeam) return true;
  if (c.team === st.watchTeam) return true;
  return peopleInScope().some((p) => clipOfPerson(c, p.id));
};
const personById = (id) => (collectRef.people || []).find((p) => p.id === id);
// Collator tạo một lần: localeCompare(…, locale, options) dựng lại Collator mỗi lần gọi, nhân với hàng nghìn mục là rất chậm.
const viCollator = new Intl.Collator("vi", { sensitivity: "accent" });
const sameVi = (a, b) => viCollator.compare(String(a || ""), String(b || "")) === 0;
const clipOfPerson = (c, id) => {
  if (!id) return true;
  if (c.owner_id && String(c.owner_id) === id) return true;
  const person = personById(id);
  return !!(person && c.owner && sameVi(c.owner, person.name));
};
// Thêm file / link / thư mục khi không lọc sang người khác ("Tất cả người dùng" hoặc chính mình) — admin cũng vậy,
// giống writingSelf ở Kho content. Lọc sang người khác thì chỉ xem: mục mới là của mình, sẽ không hiện trong bộ lọc đó.
const watchingSelf = () => !st.watchUser || st.watchUser === (collectRef.viewer || {}).id;
const isShop = () => st.kho === "footage" && st.lib === "cua_hang";   // mục HuyK cửa hàng: clip quay ở cửa hàng, chỉ để xem
const isCollect = () => st.kho === "collect";
const isTeam = () => st.kho === "team";
const isHook = () => st.kho === "hook";
// Kho sưu tầm / Kho team ảnh, video: Tuyến → Chủ đề → Main topic (chung với Kho content và AI viết).
const legacyTopic = (id) => (collectRef.topics || []).find((t) => t.id === id)?.name || "Không rõ chủ đề";
const tree = createTree({ legacyName: legacyTopic });
const PLACE = "fx";            // tiền tố id ô chọn chỗ xếp trong khung xem clip
const viewerTeam = () => st.watchTeam;   // Kho team của mọi team; ô Team trên thanh lọc chọn một team
// Thư mục (riêng từng người) trong chỗ đang xem; Kho team dựng lại cây từ folder_path chép lúc gửi duyệt.
const FOLDER_IC = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
const fileTitle = (c) => c.title || String(c.name || c.description_vi || "Video").replace(/\.[^.]+$/, "");
const folderById = (id) => (id ? (collectRef.folders || []).find((f) => f.id === id) : null);
const folderTrail = (id) => {
  const out = [];
  const seen = new Set();
  for (let f = folderById(id); f && !seen.has(f.id); f = folderById(f.parent_id)) { seen.add(f.id); out.unshift(f); }
  return out;
};
const pathText = (names) => names.join(" › ");
/** Gốc thư mục thuộc chỗ đang xem (chủ đề chưa có main topic: mọi thư mục của chủ đề). */
const folderHere = (f) => f.family === tree.s.fam && f.plan_topic_id === tree.s.topic
  && (!tree.s.main || (tree.s.main === NO_MAIN ? !f.main_topic_id : f.main_topic_id === tree.s.main));
// Lọc theo người / team: thư mục hiện khi là của người đó, hoặc chứa (ở cấp con bất kỳ) mục / thư mục của người đó, kể
// cả thư mục người khác tạo (21/12/2026, người dùng: bấm lọc tên mình phải thấy mọi thứ mình đã thêm). Thư mục người
// khác chỉ để đi tới mục: bên trong vẫn chỉ hiện mục của người đang lọc (collectRows).
let shown = null;
const folderShown = (f) => {
  if (!st.watchUser && !st.watchTeam) return true;
  const key = `${st.watchUser}|${st.watchTeam}`;
  const rows = collectRows();
  if (!shown || shown.key !== key || shown.rows !== rows || shown.folders !== collectRef.folders) {
    const byId = new Map((collectRef.folders || []).map((x) => [x.id, x]));
    const ids = new Set();
    const up = (id) => { for (let x = byId.get(id); x && !ids.has(x.id); x = byId.get(x.parent_id)) ids.add(x.id); };
    (collectRef.folders || []).forEach((x) => { if (inAdminScope(x)) up(x.id); });
    rows.forEach((c) => { if (c.folder_id) up(c.folder_id); });
    shown = { key, rows, folders: collectRef.folders, ids };
  }
  return shown.ids.has(f.id);
};
const subFolders = (parent) => (collectRef.folders || [])
  .filter((f) => folderShown(f) && (f.parent_id || "") === parent && (parent || folderHere(f))).sort(byName);
const looseClip = (c) => !c.folder_id || !folderById(c.folder_id);
const clipPath = (c) => (Array.isArray(c.folder_path) ? c.folder_path : []);
const underPath = (c, pre) => pre.every((x, i) => clipPath(c)[i] === x);
// Kết quả lọc nhớ theo (mảng nguồn, người, team, danh sách người): paint gọi nhiều lần mỗi lượt mở màn.
const scoped = new Map();
const memoRows = (name, src, extra, fn) => {
  const key = `${st.watchUser}|${st.watchTeam}|${extra}`;
  const hit = scoped.get(name);
  if (hit && hit.src === src && hit.people === collectRef.people && hit.key === key) return hit.rows;
  const rows = fn();
  scoped.set(name, { src, people: collectRef.people, key, rows });
  return rows;
};
const collectRows = () => memoRows("collect", collectRef.clips, "", () => (collectRef.clips || []).filter(inAdminScope));
const teamRows = () => memoRows("team", collectRef.teamClips, viewerTeam(), () => (collectRef.teamClips || []).filter((c) => inAdminScope(c) && (!viewerTeam() || c.team === viewerTeam())));
const treeRows = () => (isTeam() ? teamRows() : collectRows());
const khoClip = (id) => [...(collectRef.clips || []), ...(collectRef.teamClips || []), ...(collectRef.pending || [])].find((c) => c.id === id);
const ownClip = (c) => { const v = collectRef.viewer || {}; return (!!v.id && String(c.owner_id || "") === String(v.id)) || (!c.owner_id && !!c.owner && sameVi(c.owner, v.name)); };
// Quyền hiển thị giống BE (kho-access.canPlace): chủ clip khi chưa vào kho team; leader của team; admin.
const canPlaceClip = (c) => {
  const v = collectRef.viewer || {};
  return (ownClip(c) && c.place !== "team") || isAdminKho()
    || (!!v.leader && !!v.team && c.team === v.team && (c.place === "pending" || c.place === "team"));
};
// Link trong kho (trang / bài báo / video): máy đọc ở nền, AI viết dùng làm tư liệu, video tải được thành footage.
const isLink = (c) => c?.upload_kind === "link";
const LINK_IC = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/></svg>';
const PEN_IC = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/></svg>';
const MORE_IC = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></svg>';
const PLAY_IC = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/></svg>';
const LINK_KIND = { page: "BÀI VIẾT", video: "VIDEO" };
// Âm thanh trong kho (nhạc nền, tiếng hiệu ứng; 12/12/2026): nghe được, không làm cảnh, không vào kho content
const isAudio = (c) => c?.upload_kind === "audio";
const AUDIO_IC = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>';
const audioShot = () => `<span style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;background:#1b1b1f;color:#c9a227">${AUDIO_IC}</span>`;
const mmss = (s) => { const n = Math.round(Number(s) || 0); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
const linkReading = (c) => isLink(c) && (c.read_state === "queued" || c.read_state === "reading");
// Video hay (tải lên hoặc link video đã tải được footage) → Studio viết lại theo giọng HuyK, dựng bằng chính footage đó
const remixable = (c) => !!c && !c._local && !c.hidden && (isLink(c) ? c.link_kind === "video" && !!c.media_ready
  : c.upload_kind === "video" && !isStill(c));
/** Thao tác trên một mục Kho (menu ⋯ của thẻ và thanh công cụ khung chi tiết dùng chung danh sách này).
 *  Dùng (viết content, làm video) thì ai cũng được; gửi duyệt / gắn tuyến chỉ chủ; đọc lại, xoá chủ hoặc admin. */
function itemActions(c) {
  if (!c || c._local) return [];
  const id = esc(c.id), link = isLink(c);
  const open = link && c.url ? [{ label: "Mở link gốc", href: c.url, blank: true }] : [];
  if (!isCollect()) return open;
  const own = ownClip(c), boss = own || isAdminKho();
  const out = [];
  if (own && c.place !== "pending" && c.place !== "team") {
    out.push(placeOf(c).fam === LEGACY ? { label: "Gắn tuyến", short: "Gắn tuyến", attrs: `data-edit="${id}" data-edit-place="1"` }
      : { label: "Gửi leader duyệt", short: "Gửi duyệt", attrs: `data-col-send="${id}"` });
  }
  out.push(...open);
  if (!link && !isAudio(c)) out.push({ label: "Thêm vào kho content", attrs: `data-cc-add="${id}"` }, { label: "Viết content mới", attrs: `data-cc-write="${id}"` });
  if (remixable(c)) out.push({ label: "Làm video kiểu HuyK", href: `/studio?remix=${encodeURIComponent(c.id)}`, title: "AI viết lại nội dung video này theo giọng HuyK, video dựng bằng chính các đoạn của nó" });
  if (link && boss && !linkReading(c)) out.push({ label: "Đọc lại link", short: "Đọc lại", attrs: `data-link-read="${id}"` });
  if (boss && c.place !== "team") out.push({ label: "Xoá", attrs: `data-col-del="${id}"`, danger: true });
  return out;
}
const canEditItem = (c) => !!c && !c._local && (isCollect() || isTeam()) && (canRename(c) || canPlaceClip(c));
function actionHtml(a, menu) {
  const cls = menu ? `kho-mi${a.danger ? " is-danger" : ""}` : `btn sm${a.danger ? " danger kho-tools-end" : ""}`;
  const role = menu ? ' role="menuitem"' : "";
  const label = menu ? a.label : (a.short || a.label);
  if (a.href) return `<a class="${cls}"${role} href="${esc(a.href)}" data-ext${a.blank ? ' target="_blank" rel="noopener noreferrer"' : ""}${a.title ? ` title="${esc(a.title)}"` : ""}>${esc(label)}</a>`;
  return `<button class="${cls}"${role} type="button" ${a.attrs}>${esc(label)}</button>`;
}
/** Chân thẻ: chỉ nút Sửa và nút ⋯ (các thao tác khác nằm trong menu). */
function cardFoot(c, title) {
  if (!c || c._local) return "";
  const edit = canEditItem(c), more = itemActions(c).length > 0;
  if (!edit && !more) return "";
  return `<span class="kho-card-foot">${edit ? `<button class="btn sm kho-edit-btn" type="button" data-edit="${esc(c.id)}" aria-label="Sửa thông tin ${esc(title)}">${PEN_IC}<span>Sửa</span></button>` : ""}${more ? `<button class="btn sm icon kho-more" type="button" data-card-menu="${esc(c.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Thao tác khác: ${esc(title)}" title="Thao tác khác">${MORE_IC}</button>` : ""}</span>`;
}
/** Thanh công cụ trong khung chi tiết: Sửa thông tin + các thao tác của mục, Xoá dồn về cuối. */
function toolbar(c) {
  const acts = itemActions(c), edit = canEditItem(c);
  if (!edit && !acts.length) return "";
  return `<div class="kho-tools" role="toolbar" aria-label="Thao tác với mục này">${edit ? `<button class="btn sm pri" type="button" data-edit="${esc(c.id)}" data-edit-from="drawer">${PEN_IC}Sửa thông tin</button>` : ""}${acts.map((a) => actionHtml(a, false)).join("")}</div>`;
}
const viewsText = (c) => {
  const v = Number(c?.stats?.views) || 0;
  if (!v) return "";
  return `${v >= 1e6 ? `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu` : v >= 1e3 ? `${(v / 1e3).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} nghìn` : v.toLocaleString("vi-VN")} view`;
};
function linkState(c) {
  if (c.read_state === "queued") return "Chờ đọc";
  if (c.read_state === "reading") return "Đang đọc…";
  if (c.read_state === "failed") return "Chưa đọc được";
  if (c.link_kind === "video") {
    return [c.has_text ? `lời thoại ${Number(c.words || 0).toLocaleString("vi-VN")} chữ` : "không có lời thoại",
      c.media_ready ? "có footage" : ""].filter(Boolean).join(" · ");
  }
  return c.words ? `${Number(c.words).toLocaleString("vi-VN")} chữ` : "không lấy được chữ";
}
const linkShot = (c) => `${c.thumb ? `<img src="${esc(media(c.thumb))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<span class="kho-link-ic">${c.link_kind === "video" ? PLAY_IC : LINK_IC}</span>`;
const linkTexts = new Map();         // `${id}|${read_at}` → nội dung đã đọc (chuỗi) hoặc Promise đang tải
const linkTextBody = (text) => (text ? esc(text) : '<span class="muted">Không có nội dung</span>');
function linkTextHtml(c) {
  const key = `${c.id}|${c.read_at || ""}`;
  const hit = linkTexts.get(key);
  if (typeof hit === "string") return linkTextBody(hit);
  if (!hit) {
    const paintBox = (html) => {
      const box = document.querySelector(`[data-link-text="${CSS.escape(c.id)}"]`);
      if (box) box.innerHTML = html;
    };
    linkTexts.set(key, api.collectionLinkText(c.id)
      .then((r) => { linkTexts.set(key, r.text || ""); paintBox(linkTextBody(r.text || "")); })
      .catch((err) => { linkTexts.delete(key); paintBox(`<span class="ferr">${esc(err.message)}</span>`); }));
  }
  return '<span class="muted">Đang tải nội dung…</span>';
}
let extraFolders = [];
let dayOff = new Set();      // "ngày|công đoạn" đã xóa riêng ở một ngày quay, của bảng đang mở
const SKU_KIND = { N: "nhan", L: "lac_tay", B: "bong_tai", K: "day_chuyen", D: "day_chuyen", O: "bong_tai" };
const skuKind = (sku) => SKU_KIND[String(sku || "").trim().charAt(0).toUpperCase()] || "khac";
const skuLetter = (sku) => {
  const ch = String(sku || "").trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : "#";
};
const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const readyRows = () => (covRef.rows || []).filter((r) => (r.clips || 0) > 0 || (r.sku && r.ready));
const libOf = (c) => (c.library === "huyk" ? "huyk" : c.library === "outro" ? "outro" : c.library === "illus" ? "illus" : c.library === "cua_hang" ? "cua_hang" : "product");
const readySkus = () => new Set(readyRows().map((r) => r.sku));
const shownProduct = (c) => libOf(c) !== "product" || (c.product_set && readySkus().has(c.product_set))
  || (c.product_set && !(covRef.rows || []).length);
const isCraft = (c) => !!(c.craft_step && c.craft_step !== "hoan_thien" && c.craft_step !== "__unsorted");
const originOf = (c) => c.craft_origin || "legacy";
const clipOnBoard = (clip) => {
  if (!clip) return false;
  if (st.origin === "huyk") return libOf(clip) === "huyk";
  return clip.product_set === st.sku && originOf(clip) === st.origin;
};
const catOf = (c) => c.category || (c.library === "broll" ? "product" : "khac");
const gkey = (c) => (c.library === "cua_hang" ? `shop:${c.step_label || "Khác"}` : c.library === "illus" ? `topic:${c.topic || ""}` : c.huyk_kind === "talk" ? `talk:${c.huyk_stock || "Chung"}` : c.huyk_kind || "craft");
const MK = { vn: "VN", jp: "JP", eu: "EU", us: "US", th: "TH", id: "ID", tw: "TW", kr: "KR", cn: "CN" };
const ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="14" r="6"/><path d="M9.5 6.5L12 4l2.5 2.5L12 9z"/></svg>';
const dur = (c) => (c.usable ? (c.usable[1] - c.usable[0] + 0.05).toFixed(1) + "s" : "");
const unsorted = (c) => !NEW_SET.has(c.craft_step);
const isStill = (c) => c.upload_kind === "image" || c.tech?.codec === "image" || c.tags?.motion_level === 1;
function matchOrigin(c) {
  if (!st.origin) return true;
  if (st.origin === "final") return isFinished(c);
  if (st.origin === "huyk") return libOf(c) === "huyk";
  if (st.origin === "outro") return libOf(c) === "outro";
  return originOf(c) === st.origin && !isFinished(c);
}
function productClips(lib, sku = st.sku) {
  return lib.filter((c) => libOf(c) === "product" && shownProduct(c) && c.product_set === sku && (!st.cat || catOf(c) === st.cat));
}
function originStats(of) {
  const pack = (key) => {
    const list = of.filter((c) => originOf(c) === key && !isFinished(c));
    return { n: list.length, cov: CRAFT_UI.filter((s) => list.some((c) => c.craft_step === s)).length, total: CRAFT_UI.length, thumb: list[0]?.thumb };
  };
  return ORIGINS.filter((o) => o.kind === "craft").map((o) => ({ ...o, ...pack(o.key) })).filter((o) => o.n > 0);
}
function inLib(c) {
  if (isCollect()) return c.rights === "collected" || c.library === "broll" || c.library === "collected";
  if (st.lib !== "product") return libOf(c) === st.lib;
  if (!st.sku) return libOf(c) === "product" && shownProduct(c);
  if (st.origin === "huyk") return libOf(c) === "huyk";
  if (st.origin === "outro") return libOf(c) === "outro";
  if (st.origin === "final") return libOf(c) === "product" && c.product_set === st.sku && isFinished(c);
  if (st.origin) return libOf(c) === "product" && c.product_set === st.sku && originOf(c) === st.origin && !isFinished(c);
  return libOf(c) === "product" && shownProduct(c) && c.product_set === st.sku;
}
function cats(lib) {
  const m = new Map(KINDS.map((k) => [k.key, { ...k, n: 0 }]));
  const rows = readyRows();
  if (rows.length) {
    rows.forEach((r) => {
      const k = r.category || skuKind(r.sku);
      if (!m.has(k)) m.set(k, { key: k, label: r.category_label || k, n: 0 });
      m.get(k).n += 1;
    });
    return [...m.values()].filter((c) => c.n > 0);
  }
  lib.filter((c) => inLib(c)).forEach((c) => {
    const k = catOf(c);
    if (!m.has(k)) m.set(k, { key: k, label: c.category_label || k, n: 0 });
    m.get(k).n += 1;
  });
  return [...m.values()].filter((c) => c.n > 0);
}
function skuClips(lib, sku = st.sku) {
  return productClips(lib, sku).filter(matchOrigin);
}
function prettyName(raw) {
  // Bỏ gạch nối trong tên SP (parsed.product thường là "Nhan-trang-suc-trai-tim").
  return String(raw || "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}
function nameFromClips(lib, sku) {
  // Tên SP suy ra từ clip: parsed.product (dạng "Nhan-trang-suc-trai-tim"), hoặc folder/step_label.
  const c = lib.find((x) => x.product_set === sku && (x.parsed?.product || x.folder));
  if (!c) return "";
  return prettyName(c.parsed?.product || c.folder || "");
}
function nameOf(lib, row) {
  return (row?.name || nameFromClips(lib, row?.sku) || "").trim();
}
function skuBaseRows(lib) {
  const rows = readyRows();
  if (rows.length) return rows.map((r) => ({ ...r, name: prettyName(r.name) || nameFromClips(lib, r.sku) }));
  const skus = summaryRef.skus || {};
  const keys = Object.keys(skus);
  if (keys.length) return keys.map((sku) => ({ sku, name: nameFromClips(lib, sku), clips: skus[sku], ready: true, thumb: "" }));
  const n = new Map();
  lib.forEach((c) => {
    if (libOf(c) !== "product" || !c.product_set) return;
    n.set(c.product_set, (n.get(c.product_set) || 0) + 1);
  });
  return [...n.entries()].map(([sku, clips]) => ({ sku, name: nameFromClips(lib, sku), clips, ready: true, thumb: "" }));
}
function skuRows(lib, cov) {
  const q = st.q.trim().toLowerCase();
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();
  const needle = norm(q);
  return skuBaseRows(lib).filter((r) => {
    if (st.cat && (r.category || skuKind(r.sku)) !== st.cat) return false;
    if (st.letter && skuLetter(r.sku) !== st.letter) return false;
    if (!q) return true;
    const hay = norm(`${r.sku} ${r.name || ""}`);
    return hay.includes(needle);
  }).map((r) => {
    const of = lib.filter((c) => c.product_set === r.sku);
    const n = of.length || r.clips || 0;
    return { key: r.sku, label: r.sku, sub: r.name, n, thumb: of[0]?.thumb || r.thumb };
  });
}
function stepRows(lib) {
  const clips = skuClips(lib);
  const row = (step, list, label) => ({
    key: step, label, sub: list.length ? "" : "kéo clip vào đây",
    n: list.length, thumb: list[0]?.thumb, drop: true,
  });
  return [row("__unsorted", clips.filter(unsorted), "Chưa xếp"),
    ...CRAFT_UI.map((step) => row(step, clips.filter((c) => c.craft_step === step), STEP_VI[step]))];
}
function originRows(lib) {
  const of = productClips(lib);
  // Clip của mã còn đang tải: hiện ngay các nguồn (bấm được luôn) theo danh sách mã, số clip điền sau.
  const wait = st._loading && !of.length;
  const row = wait ? (covRef.rows || []).find((r) => r.sku === st.sku) : null;
  const known = row && !row.craft_borrowed ? ORIGINS.filter((o) => o.kind === "craft" && row.origin_detail?.[o.key]?.length) : [];
  const final = of.filter(isFinished);
  const huyk = lib.filter((c) => libOf(c) === "huyk");
  const outro = lib.filter((c) => libOf(c) === "outro");
  const extra = [
    { key: "final", label: "Sản phẩm hoàn thiện", sub: "SP đã xong · beauty / visual của mã này", n: wait ? null : final.length, thumb: final[0]?.thumb },
    { key: "huyk", label: "HuyK", sub: "Nói, ra hiệu, làm nghề — dùng chung mọi mã", n: huyk.length || summaryRef.huyk || 0, thumb: huyk[0]?.thumb },
    { key: "outro", label: "Outro", sub: "Ghép cuối video của mã này", n: outro.length || summaryRef.outro || 0, thumb: outro[0]?.thumb },
  ];
  return [
    ...known.map((o) => ({ key: o.key, label: o.label, sub: o.hint, n: null, thumb: "" })),
    ...originStats(of).map((o) => ({ key: o.key, label: o.label, sub: o.hint, n: o.n, cov: o.cov, total: o.total, thumb: o.thumb })),
    ...extra,
  ];
}
function groups(lib, cov) {
  if (isCollect() || isTeam()) return [];
  if (st.lib === "product") {
    if (!st.sku) return skuRows(lib, cov);
    if (!st.origin) return originRows(lib);
    if (isCraftOrigin()) return stepRows(lib);
    if (st.origin === "huyk") {
      const rows = stepBoards(lib.filter((c) => libOf(c) === "huyk"));
      return rows.map((r) => ({
        key: r.label, label: r.label, n: (r.clips || []).length, thumb: r.clips?.[0]?.thumb, sub: "",
      }));
    }
    if (st.origin === "outro") {
      const clips = lib.filter((c) => libOf(c) === "outro");
      const by = new Map();
      clips.forEach((c) => {
        const k = c.outro_kind === "huyk" ? "huyk" : `batch:${c.batch || "khac"}`;
        if (!by.has(k)) by.set(k, []);
        by.get(k).push(c);
      });
      return [...by.entries()].sort((a, b) => (a[0] === "huyk" ? -1 : b[0] === "huyk" ? 1 : 0))
        .map(([k, list]) => ({ key: k, label: k === "huyk" ? "Outro HuyK · VN" : list[0].step_label || "Đợt quay", n: list.length, thumb: list[0]?.thumb }));
    }
    return [];
  }
  const clips = lib.filter((c) => inLib(c));
  const by = new Map();
  clips.forEach((c) => {
    const key = st.lib === "outro" ? (c.outro_kind === "huyk" ? "huyk" : `batch:${c.batch || "khac"}`) : gkey(c);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(c);
  });
  const name = (k, list) => (st.lib === "outro" ? (k === "huyk" ? "Outro HuyK · VN" : list[0].step_label || "Đợt quay")
    : k.startsWith("talk:") ? `HuyK Talk · ${k.slice(5)}` : k.startsWith("topic:") ? k.slice(6) : k.startsWith("shop:") ? k.slice(5) : { gesture: "HuyK ra hiệu · nhìn", machine: "Máy móc · xưởng", craft: "HuyK làm nghề" }[k] || k);
  return [...by.entries()].sort((a, b) => (a[0] === "huyk" ? -1 : b[0] === "huyk" ? 1 : a[0].localeCompare(b[0])))
    .map(([k, list]) => ({ key: k, label: name(k, list), sub: st.lib === "outro" && k === "huyk" ? "Tự ghép cuối mọi video" : "", n: list.length, thumb: list[0]?.thumb }));
}
function matchesStep(c, key) {
  if (!key) return true;
  if (key === "__unsorted") return unsorted(c);
  return c.craft_step === key;
}
function inGroup(c) {
  if (st.lib === "product") {
    if (!st.sku || !st.origin) return false;
    if (st.origin === "huyk") return !st.group || gkey(c) === st.group;
    if (st.origin === "outro") return !st.group || (st.group === "huyk" ? c.outro_kind === "huyk" : `batch:${c.batch || "khac"}` === st.group);
    if (st.origin === "final") return isFinished(c) && c.product_set === st.sku;
    if (c.product_set !== st.sku) return false;
    if (st.cat && catOf(c) !== st.cat) return false;
    return matchesStep(c, st.step);
  }
  if (!st.group) return true;
  if (st.lib === "outro") return st.group === "huyk" ? c.outro_kind === "huyk" : `batch:${c.batch || "khac"}` === st.group;
  return gkey(c) === st.group;
}
function clipsOf(lib) {
  const q = st.q.trim().toLowerCase();
  if (isCollect() || isTeam()) {
    const rows = tree.pick(treeRows());
    if (q) return rows.filter((c) => `${fileTitle(c)} ${c.name} ${pathText(clipPath(c))} ${c.owner || ""} ${c.team || ""} ${c.url || ""} ${c.site || ""}`.toLowerCase().includes(q));
    if (isTeam()) return rows.filter((c) => clipPath(c).length === st.teamPath.length && underPath(c, st.teamPath));
    return st.folder ? rows.filter((c) => c.folder_id === st.folder) : rows.filter(looseClip);
  }
  if (st.lib === "product" && (!st.sku || !st.origin)) return [];
  // Đã bấm vào 1 mã sản phẩm (có st.sku) thì xem clip của mã đó theo công đoạn — KHÔNG lọc theo ô tìm kiếm ngoài
  // (trước đây "da nhay" ăn vào view Thợ xưởng làm trống trơn, tưởng lỗi — user 15/12/2026). Mã vẫn lọc ở danh sách trái.
  return lib.filter((c) => inLib(c) && inGroup(c)
    && (st.lib === "product" ? true : !q || `${c.name} ${c.description_vi} ${c.step_label || ""} ${STEP_VI[c.craft_step] || ""} ${c.product_set || ""}`.toLowerCase().includes(q)));
}
const khoTab = () => (isShop() ? "shop" : st.kho);
function header(lib, src) {
  const n = (k) => {
    if (k === "product") {
      const rows = readyRows();
      if (rows.length) return rows.length;
      const skus = summaryRef.skus || {};
      return Object.keys(skus).length;
    }
    if (k === "huyk" || k === "illus" || k === "outro") return Number(summaryRef[k] || 0);
    return lib.filter((c) => libOf(c) === k).length;
  };
  const busy = src.state === "scanning";
  const skuBrowse = !isCollect() && !isTeam() && !isHook() && st.lib === "product" && !st.origin;
  const khoSeg = `<div class="seg kho-switch" role="tablist" aria-label="Kho">${[
    ["footage", "Kho footage", ""],
    ["shop", "HuyK cửa hàng", summaryRef.cua_hang ? String(summaryRef.cua_hang) : ""],
    ["collect", "Kho sưu tầm", colN(collectRef.clips, "clips")],
    ["team", "Kho team", colN(collectRef.teamClips, "team")],
    ["hook", "Kho hook", String(hookCount())],
  ].filter(([k]) => !(st.collectOnly && (k === "footage" || k === "shop"))).map(([k, v, count]) => `<button type="button" role="tab" data-kho="${k}" aria-selected="${khoTab() === k}">${v}${count !== "" ? `<span class="n">${count}</span>` : ""}</button>`).join("")}</div>`;
  // TẠM ẨN: thanh lọc "Sản phẩm / HuyK / Minh hoạ AI / Outro" (không cần nữa; kho luôn ở thư viện Sản phẩm).
  // const libSeg = isCollect() || isTeam() || isHook() ? "" : `<div class="kho-libs" role="tablist" aria-label="Kho footage">${Object.entries(LIBS).map(([k, v]) => `<button type="button" role="tab" data-lib="${k}" aria-selected="${st.lib === k}"><span>${v}</span><span class="n">${n(k)}</span></button>`).join("")}</div>`;
  const libSeg = "";
  const adminBar = isCollect() || isTeam() ? `<div class="kho-admin">
      <label>Team<select id="f-team" class="in kho-pick" aria-label="Team"><option value="">Tất cả team</option>${[...new Set((collectRef.people || []).map((p) => p.team).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi")).map((team) => `<option value="${esc(team)}" ${st.watchTeam === team ? "selected" : ""}>${esc(team)}</option>`).join("")}</select></label>
      <label>Người dùng<select id="f-person" class="in kho-pick" aria-label="Người dùng trong team"><option value="">${st.watchTeam ? `Mọi người trong ${esc(st.watchTeam)}` : "Tất cả người dùng"}</option>${peopleInScope().map((p) => `<option value="${esc(p.id)}" ${st.watchUser === p.id ? "selected" : ""}>${esc(p.name)}${p.id === (collectRef.viewer || {}).id ? " (tôi)" : ""}${p.team && !st.watchTeam ? ` · ${esc(p.team)}` : ""}</option>`).join("")}</select></label>
      <span class="muted small kho-admin-note">Kho dùng chung: ai cũng xem và dùng được; chỉ người lưu (và admin) sửa, xoá.</span>
    </div>` : "";
  const tools = isHook() ? "" : isCollect() || isTeam() || isShop()
    ? searchField()
    : `${skuBrowse ? "" : searchField()}<span class="muted small kho-scan-note" title="Phần mềm tự kiểm tra thư mục SOURCE mỗi 10 phút và quét file mới">${src.auto_paused_until ? `Tự quét tạm dừng đến ${src.auto_paused_until}` : "Tự quét · 10 phút"}</span>
    <button class="btn" id="src-scan" type="button" ${busy || !src.exists ? "disabled" : ""} title="${esc(src.source_dir || "")}">${scanLabel(lib, src)}</button>
    ${busy ? '<button class="btn danger" id="src-cancel" type="button" title="Dừng quét · clip đã quét xong vẫn giữ lại">Hủy quét</button>' : ""}`;
  return `<header class="ph-bar kho-bar">
    <div class="kho-row"><h1>Kho</h1>${khoSeg}<div class="sp"></div>${tools}</div>
    ${adminBar}
    ${libSeg}
  </header>
    ${skuBrowse ? catBar(lib) : ""}`;
}
function searchField() {
  const skuBrowse = !isCollect() && st.lib === "product" && !st.origin;
  const ph = isCollect() ? "Tìm clip sưu tầm" : isTeam() ? "Tìm clip kho team" : isShop() ? "Tìm clip ở cửa hàng" : skuBrowse ? "Tìm mã SP hoặc tên" : "Tìm clip, công đoạn";
  return `<label class="search${skuBrowse ? " fsearch" : ""}"${skuBrowse ? "" : ' style="width:240px"'}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <span class="sr">Tìm footage</span><input id="f-q" type="search" placeholder="${ph}" value="${esc(st.q)}"></label>`;
}
function scanTarget(lib, src) {
  if (isCollect()) return { only: "broll", label: "Kho sưu tầm" };
  if (st.lib === "product" && st.cat) {
    const c = cats(lib).find((x) => x.key === st.cat);
    if (c?.folder) return { folder: c.folder, label: c.label };
  }
  return { only: st.lib === "product" ? "product" : st.lib, label: LIBS[st.lib] };
}
function scanLabel(lib, src) {
  if (src.state === "scanning") {
    const what = src.folder ? src.folder.replace(/^\d+\.\s*/, "") + " " : src.only ? (LIBS[src.only] || (src.only === "broll" ? "Kho sưu tầm" : "")) : "";
    return src.step || `Đang quét ${what}${src.done}/${src.total}`;
  }
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/></svg>Quét ${esc(scanTarget(lib, src).label)}`;
}
function catBar(lib) {
  const cs = cats(lib);
  const pool = skuBaseRows(lib).filter((r) => !st.cat || (r.category || skuKind(r.sku)) === st.cat);
  const counts = {};
  pool.forEach((r) => { const L = skuLetter(r.sku); counts[L] = (counts[L] || 0) + 1; });
  const letters = AZ.filter((L) => counts[L]);
  if (counts["#"]) letters.push("#");
  return `<div class="ffilter">
    ${searchField()}
    <div class="fpicks">
      <select id="f-cat" class="fcat" aria-label="Loại sản phẩm">
        <option value="">Tất cả</option>
        ${cs.map((c) => `<option value="${esc(c.key)}" ${st.cat === c.key ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
      </select>
      <select id="f-letter" class="fletter" aria-label="Lọc A–Z">
        <option value="">A–Z</option>
        ${letters.map((L) => `<option value="${esc(L)}" ${st.letter === L ? "selected" : ""}>${esc(L)}</option>`).join("")}
      </select>
    </div></div>`;
}
function sideList(lib, gs) {
  if (isCollect() || isTeam()) return tree.side(tree.ensure(treeRows()), { editable: isCollect() && watchingSelf() });
  if (st.lib === "product" && !st.origin) {
    const row = (g) => `<button type="button" class="lrow${st.sku === g.key ? " on" : ""}${g.n ? "" : " empty"}" data-sku="${esc(g.key)}">
      ${listIc(g.thumb)}
      <span class="bd"><span class="t1"><b class="mono">${esc(g.label)}</b><span class="muted small">${g.n}</span></span>
        ${g.sub ? `<span class="muted small">${esc(g.sub)}</span>` : ""}</span></button>`;
    return skuRows(lib, covRef).map(row).join("");
  }
  if (st.lib === "product" && st.sku && st.origin) {
    const meta = (covRef.rows || []).find((r) => r.sku === st.sku);
    const back = `<button type="button" class="lrow" data-back-origin="1"><span class="ic">${ICON}</span>
      <span class="bd"><span class="t1"><b>← Nguồn của mã</b></span><span class="muted small">Chế tác, hoàn thiện, HuyK</span></span></button>
      <div class="lrow on" style="pointer-events:none"><span class="ic"></span>
        <span class="bd"><span class="t1"><b class="mono">${esc(st.sku)}</b></span>
          <span class="muted small">${esc(originLabel(st.origin))} · ${esc(prettyName(meta?.name) || "")}</span></span></div>`;
    if (canSort()) {
      const rows = gs.map((g) => `<button type="button" class="lrow${st.step === g.key ? " on" : ""}${g.n ? "" : " empty"}" data-step="${esc(g.key)}" data-drop-step="${esc(g.key)}">
        ${listIc(g.thumb)}
        <span class="bd"><span class="t1"><b>${esc(g.label)}</b><span class="muted small">${g.n} clip</span></span>
          <span class="muted small">${esc(g.sub || "")}</span></span></button>`).join("");
      return `${back}<button type="button" class="lrow${!st.step ? " on" : ""}" data-step=""><span class="ic">${ICON}</span><span class="bd"><span class="t1"><b>Tất cả clip nguồn này</b></span></span></button>${rows}`;
    }
    const allKey = st.origin === "final" ? "data-step=\"\"" : "data-group=\"\"";
    const rows = gs.map((g) => `<button type="button" class="lrow${st.group === g.key ? " on" : ""}" data-group="${esc(g.key)}">
      ${listIc(g.thumb)}
      <span class="bd"><span class="t1"><b>${esc(g.label)}</b><span class="muted small">${g.n} clip</span></span></span></button>`).join("");
    return `${back}<button type="button" class="lrow${!st.group ? " on" : ""}" ${allKey}><span class="ic">${ICON}</span><span class="bd"><span class="t1"><b>Tất cả clip nguồn này</b></span></span></button>${rows}`;
  }
  const row = (g) => `<button type="button" class="lrow${(st.lib === "product" ? st.sku : st.group) === g.key ? " on" : ""}${g.n ? "" : " empty"}" data-${st.lib === "product" ? "sku" : "group"}="${esc(g.key)}">
    ${listIc(g.thumb)}
    <span class="bd"><span class="t1"><b class="${st.lib === "product" ? "mono" : ""}">${esc(g.label)}</b><span class="muted small">${g.n} clip</span></span>
      ${g.sub ? `<span class="muted small">${esc(g.sub)}</span>` : ""}</span></button>`;
  const all = st.lib === "product" ? "" : `<button type="button" class="lrow${!st.group ? " on" : ""}" data-group=""><span class="ic">${ICON}</span><span class="bd"><span class="t1"><b>Tất cả</b></span></span></button>`;
  return `${all}${gs.map(row).join("")}`;
}
function mainHead(lib, gs) {
  if (isCollect() || isTeam()) {
    const rows = clipsOf(lib);
    const n = rows.length;
    const nLink = rows.filter(isLink).length;
    const searching = !!st.q.trim();
    const inFolder = isCollect() && !!st.folder;
    const here = inFolder ? folderById(st.folder) : null;
    // thêm ảnh / video / link: mọi thư mục (Kho dùng chung); đổi tên, xoá, tạo thư mục con: chỉ thư mục của mình (admin: mọi thư mục)
    const add = isCollect() && watchingSelf() && tree.canAdd();
    const edit = add && (!here || ownClip(here) || isAdminKho());
    const acts = !add ? "" : `<span class="kho-head-acts">
      ${inFolder && edit ? `<button class="btn sm" type="button" data-folder-rename>Đổi tên</button><button class="btn sm" type="button" data-folder-del>Xoá thư mục</button>` : ""}
      ${edit ? `<button class="btn" type="button" data-folder-new>+ Thư mục</button>` : ""}
      <button class="btn" type="button" data-link-new title="Link trang web, bài báo, video YouTube / TikTok / Facebook: máy đọc làm tư liệu cho AI">+ Link</button>
      <button class="btn pri" id="col-add" type="button" title="Ảnh, video, hoặc âm thanh (nhạc nền, tiếng hiệu ứng: mp3, wav, m4a)">Thêm ảnh / video / âm thanh</button>
      <input id="col-file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime,video/webm,video/x-matroska,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/flac,.jpg,.jpeg,.png,.webp,.heic,.heif,.mp4,.mov,.mkv,.webm,.mp3,.wav,.m4a,.aac,.ogg,.flac" multiple hidden></span>`;
    const v = collectRef.viewer || {};
    const nf = searching || tree.s.fam === LEGACY ? 0 : isTeam() ? teamFolders().length : subFolders(st.folder).length;
    const count = [`${n - nLink} file`, nLink ? `${nLink} link` : "", nf ? `${nf} thư mục` : ""].filter(Boolean).join(" · ");
    const sub = searching ? `${n} mục khớp “${esc(st.q.trim())}” trong chủ đề này`
      : isTeam() ? `${count} · ${esc(viewerTeam() || "mọi team")}${v.leader ? " · leader" : ""}`
        : `${count}${tree.s.fam === LEGACY ? " · mở clip và bấm Gắn tuyến để xếp vào Tuyến → Chủ đề → Main topic" : ""}`;
    const form = st.folderEd && edit ? `<form id="col-folder-form" class="cc-add kho-folder-form" autocomplete="off">
      <input class="in" id="col-folder-name" maxlength="80" value="${esc(st.folderEd.name)}" placeholder="${st.folderEd.mode === "rename" ? "Tên mới của thư mục" : `Tên thư mục mới${inFolder ? " (thư mục con)" : ""}`}" aria-label="Tên thư mục" enterkeyhint="done">
      <button class="btn sm pri" type="submit">${st.folderEd.mode === "rename" ? "Lưu tên" : "Tạo thư mục"}</button><button class="btn sm" type="button" data-folder-cancel>Huỷ</button></form>` : "";
    return `<div class="fhead kho-topic-head"><div class="fhead-t"><h2 class="cc-crumb">${tree.crumbs()}</h2>${folderCrumbs()}<p>${sub}</p></div>${acts}</div>${form}`;
  }
  if (st.lib === "product" && !st.sku) return "";
  if (st.lib === "product" && st.sku && !st.origin) {
    const meta = (covRef.rows || []).find((r) => r.sku === st.sku);
    return `<div class="fhead"><div class="fhead-t"><h2 class="mono">${esc(st.sku)}</h2>
      <p>${esc(prettyName(meta?.name) || "Chọn nguồn footage cho mã này")}</p></div></div>`;
  }
  const g = st.lib === "product" ? gs.find((x) => x.key === st.step) : gs.find((x) => x.key === st.group);
  const meta = (covRef.rows || []).find((r) => r.sku === st.sku);
  if (canSort()) {
    return `<div class="fhead"><button type="button" class="btn sm" data-back-origin="1">← Nguồn</button>
      <div class="fhead-t"><h2 class="mono">${esc(st.sku)}</h2>
      <p>${esc([prettyName(meta?.name), originLabel(st.origin)].filter(Boolean).join(" · "))}</p></div></div>`;
  }
  const title = st.lib === "product" ? `${st.sku} · ${originLabel(st.origin)}` : (g ? g.label : `Tất cả ${LIBS[st.lib]}`);
  const sub = st.lib === "product" ? (st.step ? (STEP_VI[st.step] || "Chưa xếp") : (prettyName(meta?.name) || "")) : (g?.sub || "");
  let chips = "";
  if (st.lib === "outro") {
    chips = ["Thị trường Việt Nam", "Voice tiếng Việt", "Dọc 1080×1920", st.group === "huyk" || !st.group ? "Tự ghép cuối mọi video" : "Chọn tay trong Studio"]
      .map((x) => `<span class="stepchip on"><span class="dot ok"></span>${x}</span>`).join("");
  }
  const back = st.lib === "product" && st.origin
    ? `<button type="button" class="btn sm" data-back-origin="1">← Nguồn</button>` : "";
  return `<div class="fhead">${back}<div class="fhead-t"><h2${st.lib === "product" ? ' class="mono"' : ""}>${esc(title)}</h2>
      <p>${clipsOf(lib).length} clip${sub ? " · " + esc(sub) : ""}</p></div></div>
    ${chips ? `<div class="fchips">${chips}</div>` : ""}`;
}
let usage = {};
const PAGE = 60;
const STRIP = 20;
function card(c, lb) {
  const [n, done] = usage[c.id] || [0, 0];
  const tick = canSort() && st.checked.has(c.id);
  const still = isStill(c);
  const shot = isAudio(c) ? (c.thumb && !c._local ? thumbImg(c.thumb, c.name) : audioShot()) : c._preview
    ? (still
      ? `<img src="${esc(c._preview)}" alt="" style="width:100%;height:100%;object-fit:cover">`
      : `<video src="${esc(c._preview)}" muted playsinline preload="metadata"></video>`)
    : (c.thumb ? thumbImg(c.thumb, c.name)
      : (still && c.proxy ? `<img src="${esc(media(c.proxy))}" alt="" style="width:100%;height:100%;object-fit:cover">`
        : (isCollect() && c.proxy ? `<video src="${esc(media(c.proxy))}#t=0.5" muted playsinline preload="metadata"></video>` : thumbImg(c.thumb, c.name))));
  if ((isCollect() || isTeam()) && isLink(c)) return linkCard(c);
  if (isCollect() || isTeam()) {
    const title = fileTitle(c);
    const own = ownClip(c);
    const legacy = placeOf(c).fam === LEGACY;
    const state = own && c.place === "pending" ? '<span class="kho-state">Chờ leader duyệt</span>' : legacy && own ? '<span class="kho-state is-warn">Chưa gắn tuyến</span>' : "";
    const acts = cardFoot(c, title);
    const reason = c.review_reason ? `<span class="kho-reason">Từ chối: ${esc(c.review_reason)}</span>` : "";
    const pct = Math.max(0, Math.min(100, Number(c._pct) || 0));
    const saving = c._phase === "save";
    const veil = c._local ? `<span class="up-veil"><span class="up-lab" data-pct-lab>${saving ? "Đang lưu" : `${pct}%`}</span><span class="up-track"><span class="up-bar" data-pct style="width:${saving ? 100 : pct}%"></span></span></span>` : "";
    return `<div class="cclip kho-card${st.picked === c.id ? " sel" : ""}${c._local ? " uploading" : ""}" data-clip="${esc(c.id)}">
      <span class="tmb">${shot}${veil}${isAudio(c) ? `<span class="lb">ÂM THANH${c.place === "pending" ? " · CHỜ" : ""}</span>` : c.place === "pending" ? '<span class="lb">CHỜ</span>' : ""}<span class="tc">${c._local || still ? "" : isAudio(c) ? (c.duration ? mmss(c.duration) : "") : dur(c)}</span></span>
      <span class="meta"><span>${esc(title)}</span>${state}${c.found ? `<span class="chip small" title="${esc(`AI lấy từ ${c.found.site || "trang nguồn"} lúc ${c.found.origin === "build" ? "dựng video" : c.found.origin === "seed" ? "gom tư liệu chủ đề" : "viết bài"}`)}">AI tìm</span>` : ""}${mainOf(placeOf(c).main) ? `<span class="chip small">${esc(mainOf(placeOf(c).main).name)}</span>` : ""}${c.owner || c.team ? `<span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span>` : ""}</span>${reason}${acts}</div>`;
  }
  const label = c._local ? "ĐANG TẢI" : lb;
  return `<button type="button" class="cclip${st.picked === c.id ? " sel" : ""}${tick ? " tick" : ""}${c._local ? " uploading" : ""}" data-clip="${esc(c.id)}">
      <span class="tmb">${shot}<span class="lb ${isCraft(c) ? "craft" : st.lib}">${label}${c.market && MK[c.market] ? " · " + MK[c.market] : ""}</span><span class="tc">${c._local ? "" : dur(c)}</span>
        ${canSort() ? `<span class="cchk" data-check="${esc(c.id)}" role="checkbox" aria-checked="${tick ? "true" : "false"}" aria-label="Chọn clip"></span>` : ""}
        <span class="uc${n ? "" : " zero"}" title="${n ? `Đã dùng trong ${n} video · ${done} đã xuất` : "Chưa dùng trong video nào"}"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/></svg>${n} lần</span></span>
      <span class="meta"><span>${esc(clipTitle(c))}</span><span class="dot ${c.tags?.aesthetic >= 3 ? "ok" : "warn"}"></span></span></button>`;
}
function linkCard(c) {
  const acts = cardFoot(c, fileTitle(c));
  const reason = c.review_reason ? `<span class="kho-reason">Từ chối: ${esc(c.review_reason)}</span>` : "";
  const main = mainOf(placeOf(c).main);
  return `<div class="cclip kho-card kho-link${st.picked === c.id ? " sel" : ""}" data-clip="${esc(c.id)}">
      <span class="tmb">${linkShot(c)}<span class="lb">${LINK_KIND[c.link_kind] || "LINK"}${c.place === "pending" ? " · CHỜ" : ""}</span><span class="tc">${c.video_duration ? mmss(c.video_duration) : ""}</span></span>
      <span class="meta"><span>${esc(fileTitle(c))}</span><span class="muted small kho-site">${esc([c.site, viewsText(c)].filter(Boolean).join(" · "))}</span>
        <span class="kho-read is-${esc(c.read_state || "queued")}">${esc(linkState(c))}</span>${main ? `<span class="chip small">${esc(main.name)}</span>` : ""}${c.owner || c.team ? `<span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span>` : ""}</span>${reason}${acts}</div>`;
}
const clipTitle = (c) => {
  if (isCollect()) return c.description_vi || c.step_label || c.name;
  if (st.lib === "outro" || st.lib === "cua_hang") return c.step_label || c.name;
  const step = STEP_VI[c.craft_step] || (unsorted(c) ? (c.step_label || "Chưa xếp") : "");
  return step || c.description_vi || c.name;
};
const LB = (c) => (isCollect() || c?.library === "broll" ? "SƯU TẦM" : libOf(c) === "cua_hang" ? "CỬA HÀNG" : libOf(c) === "outro" || st.origin === "outro" ? "OUTRO" : libOf(c) === "huyk" || st.origin === "huyk" ? "HUYK"
  : isFinished(c) || st.origin === "final" ? "HOÀN THIỆN" : originOf(c) === "huyk_sp" ? "HUYK CT" : originOf(c) === "tho" ? "THỢ" : isCraft(c) ? "CHẾ TÁC" : "SP");
const moreRow = (shown, total) => (total > shown ? `<div class="pager fmore" style="justify-content:center"><span class="muted small">${shown}/${total} · kéo xuống để xem thêm</span></div>` : total > PAGE ? `<div class="pager" style="justify-content:center"><span class="muted small">Đã hiện hết ${total} clip</span></div>` : "");

const phImg = (thumb) => (thumb
  ? `<img src="${esc(media(thumb))}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
  : "");
const skuPh = (thumb) => (thumb
  ? `<img src="${esc(media(thumb))}" alt="" loading="lazy" decoding="async" onerror="this.closest('.skucard')?.classList.add('no-ph');this.remove()">`
  : "");
const listIc = (thumb, poster = "") => `<span class="ic">${ICON}${thumb ? phImg(thumb) : (poster ? `<video src="${esc(media(poster))}#t=0.5" muted playsinline preload="metadata"></video>` : "")}</span>`;
function skuCard(g) {
  return `<button type="button" class="skucard${g.thumb ? "" : " no-ph"}" data-sku="${esc(g.key)}">
      <span class="tmb">${skuPh(g.thumb)}<span class="tc">${g.n} clip</span></span>
      <span class="skumeta"><b class="mono">${esc(g.label)}</b>
        <span class="muted small">${esc(g.sub || "—")}</span>
        <span class="skun">${g.n} clip</span></span></button>`;
}
function originCard(g) {
  return `<button type="button" class="fsrc${g.n === 0 ? " empty" : ""}" data-origin="${esc(g.key)}">
      <span class="fsrc-ph">${skuPh(g.thumb)}</span>
      <span class="fsrc-bd"><b>${esc(g.label)}</b>
        <span class="muted small">${esc(g.sub || "")}</span>
        <span class="n">${g.n ?? "…"} clip</span></span></button>`;
}
function boardClips(lib) {
  let list = st.origin === "huyk" ? lib.filter((c) => libOf(c) === "huyk") : skuClips(lib);
  if (st.hideStill) list = list.filter((c) => !isStill(c));
  const q = st.q.trim().toLowerCase();
  if (q) list = list.filter((c) => `${c.name} ${c.step_label || ""} ${c.product_set || ""} ${STEP_VI[c.craft_step] || ""}`.toLowerCase().includes(q));
  return list;
}
function stepBoards(clips) {
  const labelOf = (step) => (step === "__unsorted" ? "Chưa xếp" : (STEP_VI[step] || step));
  const tagOf = (label) => {
    const hit = Object.entries(STEP_VI).find(([, v]) => v === label);
    return hit ? hit[0] : "";
  };
  const extras = extraFolders
    .map((f) => ({ idx: Number(f.idx) || 0, label: String(f.label || "").trim() }))
    .filter((f) => f.label && f.label !== "Chưa xếp");
  const extraLabels = new Set(extras.map((f) => f.label));
  const customOf = (c) => {
    const lb = String(c.step_label || "").trim();
    if (extraLabels.has(lb)) return lb;
    if ((c.craft_step === "__folder" || c.folder_step) && lb && lb !== "Chưa xếp") return lb;
    return "";
  };
  const rows = [];
  ["__unsorted", ...NEW_STEPS].forEach((step) => {
    const label = labelOf(step);
    const list = clips.filter((c) => {
      const custom = customOf(c);
      if (custom && custom !== label) return false;
      if (c.craft_step === "__folder") return false;
      return step === "__unsorted" ? unsorted(c) : c.craft_step === step;
    });
    const kept = extraLabels.has(label) && !NEW_SET.has(step);
    if (!list.length && !kept && step !== "__unsorted") return;
    if (!list.length && step === "__unsorted") return;
    rows.push({
      drop: step, label,
      tag: step === "__unsorted" ? "" : step, clips: list,
    });
  });
  const shown = new Set(rows.map((r) => r.label));
  const addCustom = (label, list) => {
    if (!label) return;
    if (shown.has(label)) {
      const row = rows.find((r) => r.label === label);
      const seen = new Set(row.clips.map((c) => c.id));
      row.clips = row.clips.concat(list.filter((c) => !seen.has(c.id)));
      return;
    }
    const tag = tagOf(label);
    const drop = tag && NEW_SET.has(tag) ? tag : "__folder";
    rows.push({ drop, label, tag, clips: list });
    shown.add(label);
  };
  extras.forEach((f) => {
    addCustom(f.label, clips.filter((c) => customOf(c) === f.label || String(c.step_label || "").trim() === f.label));
  });
  clips.forEach((c) => {
    const lb = customOf(c);
    if (lb && !shown.has(lb)) addCustom(lb, clips.filter((x) => customOf(x) === lb));
  });
  const rank = new Map();
  extras.forEach((f) => {
    if (f.label && !rank.has(f.label)) rank.set(f.label, Number(f.idx) || rank.size + 1);
  });
  const pinned = [];
  const rest = [];
  rows.forEach((row) => {
    if (row.label === "Chưa xếp") pinned.push(row);
    else rest.push(row);
  });
  const rowRank = (row, i) => {
    if (rank.has(row.label)) return Number(rank.get(row.label));
    const fromClips = (row.clips || []).map((c) => Number(c.step_index)).filter((n) => Number.isFinite(n) && n > 0 && n < 900);
    if (fromClips.length) return Math.min(...fromClips);
    const ni = NEW_STEPS.indexOf(row.tag || row.drop);
    return ni >= 0 ? 100 + ni : 400 + i;
  };
  rest.forEach((row, i) => { row._ord = rowRank(row, i); row._i = i; });
  rest.sort((a, b) => (a._ord - b._ord) || (a._i - b._i));
  return [...pinned, ...rest].map((row, i) => {
    const next = { ...row, idx: i + 1, rawIdx: i + 1 };
    delete next._ord;
    delete next._i;
    return next;
  });
}
/** Lần quay = 6 số đầu tên file (YYMMDD): "260917_CTX_B0049_..._Do-bac_DTA01_1.mp4" → "260917". Mỗi ngày quay gộp vào một mục. */
const shootDate = (c) => {
  const m = String(c.name || "").match(/^(\d{6})[_-]/)
    || String(c.source_rel || c.file || "").replace(/\\/g, "/").match(/(?:^|\/)(\d{6})[_-]/);   // tên file, không có thì thư mục quay
  return m ? m[1] : "";
};
const shootCam = (c) => (String(c.name || "").match(/_(DTA\d+)_/i) || [])[1]?.toUpperCase() || "";
/** Các lần quay của danh sách clip, mới nhất trước: [{ date, n, cams }]. */
function shootList(clips) {
  const by = new Map();
  for (const c of clips) {
    const d = shootDate(c);
    if (!d) continue;
    const g = by.get(d) || { date: d, n: 0, cams: new Set() };
    g.n++;
    const cam = shootCam(c);
    if (cam) g.cams.add(cam);
    by.set(d, g);
  }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date));
}
/** Clip của hàng công đoạn trong lần quay đang xem (st.shootNow rỗng = tất cả). Chỉ lọc khi hiển thị. */
const inShoot = (list) => (st.shootNow ? list.filter((c) => shootDate(c) === st.shootNow) : list);
/** Các ngày mà hàng này đã bị "Xóa mục" và giờ không còn clip để hiện: xem một ngày thì tính ngày đó, xem Tất cả thì tính mọi ngày. */
function offDays(row) {
  if (row.label === "Chưa xếp" || inShoot(row.clips || []).length) return [];
  return [...dayOff].filter((k) => k.slice(7) === row.label && (!st.shootNow || k.slice(0, 6) === st.shootNow)).map((k) => k.slice(0, 6));
}
function shootBar(shoots) {
  if (!shoots.length) return "";
  const chip = (val, label) => `<button type="button" class="pill" data-shoot="${esc(val)}" aria-pressed="${st.shootNow === val}">${esc(label)}</button>`;
  return `<div class="ftools fshoots"><span class="muted small">Lần quay:</span>
    ${chip("", "Tất cả")}
    ${shoots.map((g) => chip(g.date, `${g.date}${g.cams.size ? ` · ${[...g.cams].join(", ")}` : ""} · ${g.n} clip`)).join("")}
    <span class="muted small">Khối Chế tác: mỗi công đoạn chỉ lấy clip của 1 ngày quay. Khối HuyK lấy theo công đoạn, mọi ngày.</span></div>`;
}
function stripHtml(row) {
  const list = inShoot(row.clips || []);
  if (!list.length) return `<span class="muted small">Kéo clip vào đây</span>`;
  const open = st.expand.has(row.label);
  const shown = open ? list : list.slice(0, STRIP);
  const rest = list.length - shown.length;
  return `${shown.map((c) => card(c, LB(c))).join("")}${rest ? `<button type="button" class="pill fmore-strip" data-strip-more="${esc(row.label)}">+${rest}</button>` : ""}`;
}
function craftBoard(lib) {
  const shoots = shootList(boardClips(lib));
  // Mặc định xem lần quay mới nhất; chọn "Tất cả" thì st.shoot = "all". Lần quay không còn ở mã này thì quay về mới nhất.
  st.shootNow = !shoots.length || st.shoot === "all" ? "" : (shoots.some((g) => g.date === st.shoot) ? st.shoot : shoots[0].date);
  const rows = stepBoards(boardClips(lib));
  const cm = st.composer || {};
  const tools = `${shootBar(shoots)}<div class="ftools">
      <button type="button" class="pill" data-still aria-pressed="${st.hideStill}">Ẩn clip tĩnh</button>
      <div class="sp"></div>
      <button type="button" class="btn" data-step-add="1">${cm.kind === "add" ? "Thêm" : "Thêm công đoạn"}</button>
      <button type="button" class="btn pri" data-step-save="1" ${st.dirty && !st.saving ? "" : "disabled"}>${st.saving ? "Đang lưu…" : st.dirty ? "Lưu" : "Đã lưu"}</button>
    </div>
    ${cm.kind === "add" ? `<form id="f-step-form" class="fadd" data-step-kind="add">
      <label for="f-step-name">Tên công đoạn</label>
      <input class="in" id="f-step-name" name="name" value="${esc(cm.name || "")}" placeholder="Ví dụ: Khò mềm lần 2" autocomplete="off">
      <button type="submit" class="btn pri">Thêm</button>
      <button type="button" class="btn" data-step-cancel="1">Hủy</button>
      ${cm.err ? `<p class="ferr">${esc(cm.err)}</p>` : ""}
    </form>` : ""}
    ${st.boardErr ? `<p class="ferr">${esc(st.boardErr)}</p>` : ""}
    <p class="muted small" style="margin:0">Giữ <b>≡</b> kéo hàng công đoạn. Sửa xong bấm <b>Lưu</b> — thoát ra vào lại vẫn giữ thứ tự.</p>
    <div class="fpick" id="f-picked" ${st.checked.size ? "" : "hidden"}>Đã chọn <b id="f-picked-n">${st.checked.size}</b> clip — kéo cả cụm sang công đoạn khác.
      <button type="button" class="btn sm" data-uncheck>Bỏ chọn</button></div>`;
  if (!rows.length) return `${tools}<div class="empty">Không có clip nguồn này.</div>`;
  let no = 0;
  const body = rows.map((row) => {
    const off = offDays(row).length > 0;          // vẫn nằm trong trang (ẩn) để Lưu / kéo thứ tự không làm mất công đoạn ở ngày khác
    if (!off) no++;
    const editing = cm.kind === "edit" && Number(cm.idx) === Number(row.rawIdx) && cm.label === row.label;
    const deleting = cm.kind === "del" && Number(cm.idx) === Number(row.rawIdx) && cm.label === row.label;
    const locked = row.label === "Chưa xếp";
    const pickedHere = row.clips.filter((c) => st.checked.has(c.id)).length;
    const title = editing
      ? `<form id="f-step-form" class="fedit" data-step-kind="edit">
          <label class="sr-only" for="f-step-name">Tên công đoạn</label>
          <input class="in" id="f-step-name" name="name" value="${esc(cm.name ?? row.label)}" autocomplete="off">
          ${cm.err ? `<p class="ferr">${esc(cm.err)}</p>` : ""}
        </form>`
      : `<span class="fstep-t"><b>${esc(row.label)}</b>
          <span class="muted small">${inShoot(row.clips).length} clip${st.shootNow && inShoot(row.clips).length !== row.clips.length ? ` (cả mã ${row.clips.length})` : ""}${deleting ? (st.shootNow ? ` · xóa hẳn${cm.n ? ` ${cm.n} clip` : ""} ở ngày ${esc(st.shootNow)}, ngày khác giữ nguyên` : " · clip sẽ chuyển về Chưa xếp") : ""}</span>
          ${cm.err && deleting ? `<p class="ferr">${esc(cm.err)}</p>` : ""}
        </span>`;
    const act = deleting
      ? `<button type="button" class="btn sm pri" data-step-del-ok="${esc(row.label)}" data-step-idx="${row.rawIdx}">Xóa mục</button>
         <button type="button" class="btn sm" data-step-cancel="1">Hủy</button>`
      : editing
        ? `<button type="submit" form="f-step-form" class="btn sm pri">Lưu</button>
           <button type="button" class="btn sm" data-step-cancel="1">Hủy</button>`
        : `<button type="button" class="btn sm" data-check-row="${esc(row.label)}" data-step-idx="${row.rawIdx}">${row.clips.length && row.clips.every((c) => st.checked.has(c.id)) ? "Bỏ chọn" : "Chọn hết"}</button>
           <button type="button" class="btn sm" data-step-edit="${esc(row.label)}" data-step-idx="${row.rawIdx}">Sửa</button>
           ${pickedHere ? `<button type="button" class="btn sm pri" data-step-clips-del="${esc(row.label)}" data-step-idx="${row.rawIdx}" title="Xóa khỏi Kho footage, video sau không lấy nữa. File gốc vẫn còn trên R2">Xóa ${pickedHere} clip đã chọn</button>` : ""}
           ${locked ? "" : `<button type="button" class="btn sm" data-step-del="${esc(row.label)}" data-step-idx="${row.rawIdx}">Xóa mục</button>`}`;
    const handle = locked
      ? `<span class="fstep-handle is-off" aria-hidden="true"></span>`
      : `<span class="fstep-handle" data-step-handle="1" draggable="false" title="Giữ rồi kéo để đổi thứ tự" role="button" aria-label="Kéo đổi thứ tự ${esc(row.label)}">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="3.5" width="10" height="1.7" rx=".6"/><rect x="3" y="7.15" width="10" height="1.7" rx=".6"/><rect x="3" y="10.8" width="10" height="1.7" rx=".6"/></svg>
        </span>`;
    return `<section class="fstep" data-drop-step="${esc(row.drop)}" data-drop-idx="${row.rawIdx}" data-drop-label="${esc(row.label)}"${locked ? " data-step-locked=\"1\"" : ""}${off ? " hidden" : ""}>
      <div class="fstep-h">
        ${handle}
        <span class="fstep-n">${no}</span>
        ${title}
        <span class="fstep-act">${act}</span>
      </div>
      <div class="fstrip">${stripHtml(row)}</div>
    </section>`;
  }).join("");
  return `<div class="fboard">${tools}<div class="fsteps">${body}</div></div>`;
}
function folderCrumbs() {
  if (tree.s.fam === LEGACY || st.q.trim()) return "";
  const sep = '<span class="muted" aria-hidden="true">›</span>';
  if (isTeam()) {
    if (!st.teamPath.length) return "";
    const segs = st.teamPath.map((name, i) => (i === st.teamPath.length - 1
      ? `<span class="kho-path-on">${esc(name)}</span>` : `<button type="button" class="cc-link" data-team-path="${i + 1}">${esc(name)}</button>`));
    return `<nav class="kho-path" aria-label="Thư mục"><button type="button" class="cc-link" data-team-path="0">Gốc</button>${segs.map((x) => sep + x).join("")}</nav>`;
  }
  const trail = folderTrail(st.folder);
  if (!trail.length) return "";
  const segs = trail.map((f, i) => (i === trail.length - 1
    ? `<span class="kho-path-on">${esc(f.name)}</span>` : `<button type="button" class="cc-link" data-folder-go="${esc(f.id)}">${esc(f.name)}</button>`));
  return `<nav class="kho-path" aria-label="Thư mục"><button type="button" class="cc-link" data-folder-go="">Gốc</button>${segs.map((x) => sep + x).join("")}</nav>`;
}
function folderTile(f) {
  const ids = new Set([f.id]);
  for (let grew = true; grew;) {
    grew = false;
    (collectRef.folders || []).forEach((x) => { if (ids.has(x.parent_id) && !ids.has(x.id)) { ids.add(x.id); grew = true; } });
  }
  const files = collectRows().filter((c) => ids.has(c.folder_id)).length;
  const kids = subFolders(f.id).length;
  const main = !tree.s.main && f.main_topic_id ? mainOf(f.main_topic_id) : null;
  return `<button type="button" class="kho-folder" data-folder-go="${esc(f.id)}">${FOLDER_IC}<span class="kho-folder-t"><b>${esc(f.name)}</b>
    <span class="muted small">${files} file${kids ? ` · ${kids} thư mục` : ""}</span>${main ? `<span class="chip small">${esc(main.name)}</span>` : ""}</span></button>`;
}
/** Thư mục con ở cấp đang mở của Kho team (dựng từ folder_path). */
function teamFolders() {
  const depth = st.teamPath.length;
  const by = new Map();
  tree.pick(teamRows()).forEach((c) => {
    const pth = clipPath(c);
    if (pth.length > depth && underPath(c, st.teamPath)) by.set(pth[depth], (by.get(pth[depth]) || 0) + 1);
  });
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi")).map(([name, n]) => ({ name, n }));
}
function folderBox() {
  if (st.q.trim() || tree.s.fam === LEGACY) return "";
  const tiles = isTeam()
    ? teamFolders().map((f) => `<button type="button" class="kho-folder" data-team-go="${esc(f.name)}">${FOLDER_IC}<span class="kho-folder-t"><b>${esc(f.name)}</b><span class="muted small">${f.n} file</span></span></button>`).join("")
    : subFolders(st.folder).map(folderTile).join("");
  return tiles ? `<div class="kho-folders">${tiles}</div>` : "";
}
function teamView(lib) {
  const v = collectRef.viewer || {};
  const team = viewerTeam();
  const pending = (collectRef.pending || []).filter((c) => inAdminScope(c) && (!team || c.team === team));
  const list = clipsOf(lib);
  const queue = pending.map((c) => {
    const title = fileTitle(c);
    const shot = c.thumb ? thumbImg(c.thumb, c.name) : (c.proxy ? `<video src="${esc(media(c.proxy))}#t=0.5" muted playsinline preload="metadata"></video>` : "");
    const canReview = v.admin || (v.leader && v.team && c.team === v.team);
    const ask = !canReview ? "" : st.rejectId === c.id
      ? `<span class="kho-reject"><input id="team-reason" class="in" type="text" maxlength="300" placeholder="Lý do từ chối" aria-label="Lý do từ chối"><button class="btn sm" type="button" id="team-no-ok" data-id="${esc(c.id)}">Gửi</button></span>`
      : `<button class="btn sm pri" type="button" data-team-ok="${esc(c.id)}">Duyệt</button><button class="btn sm" type="button" data-team-no="${esc(c.id)}">Từ chối</button>`;
    const move = canPlaceClip(c) ? `<button class="btn sm" type="button" data-edit="${esc(c.id)}" data-edit-place="1">Xếp lại</button>` : "";
    return `<article class="kho-review"><button type="button" class="tmb kho-review-shot" data-clip="${esc(c.id)}" aria-label="Xem ${esc(title)}">${shot}</button><div><b>${esc(title)}</b><p class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</p>
      <p class="cc-where small">${whereHtml(c, legacyTopic)}${clipPath(c).length ? `<span class="muted">› ${esc(pathText(clipPath(c)))}</span>` : ""}</p>${ask}${move}</div></article>`;
  }).join("");
  const box = folderBox();
  const grid = list.length || box
    ? `${box}${list.length ? `<div class="cgrid kho-grid">${list.map((c) => card(c, "TEAM")).join("")}</div>` : ""}`
    : `<div class="kho-empty"><b>${teamRows().length ? "Chưa có video ở mục này" : team ? `Team ${esc(team)} chưa có video` : "Kho team chưa có video"}</b><p>Video được duyệt hiện theo tuyến và chủ đề của video.</p></div>`;
  return `${queue ? `<div class="kho-queue"><h2>Chờ duyệt</h2>${queue}</div>` : ""}${grid}`;
}
function grid(lib) {
  if (isTeam()) return teamView(lib);
  if (isCollect()) {
    const list = clipsOf(lib);
    const box = folderBox();
    if (!list.length && box) return box;
    if (!list.length) {
      if (st._loading) return `<div class="empty is-busy">Đang tải kho sưu tầm…</div>`;
      if (st.q.trim()) return `<div class="kho-empty"><b>Không có file khớp</b><p>Đổi từ khoá hoặc xoá ô tìm.</p></div>`;
      if (st.folder) return `<div class="kho-empty"><b>Thư mục trống</b><p>Bấm Thêm ảnh / video / âm thanh hoặc + Link để đưa vào đây, hoặc + Thư mục để tạo thư mục con.</p></div>`;
      if (!collectRows().length) return `<div class="kho-empty"><b>Kho sưu tầm còn trống</b><p>Chọn tuyến và chủ đề bên trái rồi bấm Thêm ảnh / video / âm thanh hoặc + Link.</p></div>`;
      if (!tree.s.topic && tree.s.fam !== LEGACY) return `<div class="kho-empty"><b>Chọn một chủ đề</b><p>Tuyến này chưa có chủ đề: bấm + Chủ đề bên trái để thêm.</p></div>`;
      return `<div class="kho-empty"><b>Mục này chưa có ảnh / video / link</b><p>Bấm Thêm ảnh / video / âm thanh hoặc + Link để đưa vào đây.</p></div>`;
    }
    return `${box}<div class="cgrid kho-grid">${list.slice(0, st.shown).map((c) => card(c, LB(c))).join("")}</div><div id="fpager">${moreRow(st.shown, list.length)}</div>`;
  }
  if (st.lib === "product" && st.sku && (isCraftOrigin() || st.origin === "huyk")) {
    const ready = st.origin === "huyk" ? lib.filter((c) => libOf(c) === "huyk") : skuClips(lib);
    if (st._loading && !ready.length) return `<div class="empty is-busy">Đang tải clip…</div>`;
    return craftBoard(lib);
  }
  if (st.lib === "product" && !st.sku) {
    if (st._loading && !skuRows(lib, covRef).length) {
      return `<div class="empty is-busy">Đang tải kho footage…</div>`;
    }
    if (st.q.trim() && !skuRows(lib, covRef).length) {
      return `<div class="fempty"><b>Không có mã khớp</b><p>Đổi loại, chữ cái hoặc từ khóa tìm.</p></div>`;
    }
    return `<div class="fempty"><b>Chọn mã sản phẩm</b><p>Bấm một mã bên trái để xem clip chế tác, HuyK, thợ, hoàn thiện và outro.</p></div>`;
  }
  if (st.lib === "product" && st.sku && !st.origin) {
    const rows = originRows(lib);
    if (!rows.length) return `<div class="empty${st._loading ? " is-busy" : ""}">${st._loading ? "Đang tải nguồn của mã…" : "Mã này chưa có clip chế tác."}</div>`;
    return `<div class="sku-grid">${rows.map(originCard).join("")}</div>`;
  }
  const list = clipsOf(lib);
  if (!list.length) {
    return `<div class="empty${st._loading ? " is-busy" : ""}">${st._loading ? "Đang tải clip…"
      : st.lib === "outro" ? "Chưa có clip outro. Bỏ video vào SOURCE\\Outro rồi bấm Quét lại."
      : st.step && st.step !== "__unsorted" ? "Chưa có clip ở công đoạn này. Kéo từ Tất cả clip mã này / Chưa xếp."
      : "Không có clip khớp."}</div>`;
  }
  return `<div class="cgrid">${list.slice(0, st.shown).map((c) => card(c, LB(c))).join("")}</div><div id="fpager">${moreRow(st.shown, list.length)}</div>`;
}
function moreClips(el, lib) {
  const list = clipsOf(lib);
  if (st.shown >= list.length) return;
  const from = st.shown;
  st.shown = Math.min(list.length, st.shown + PAGE);
  el.querySelector("#fgrid .cgrid")?.insertAdjacentHTML("beforeend", list.slice(from, st.shown).map((c) => card(c, LB(c))).join(""));
  const pg = el.querySelector("#fpager");
  if (pg) pg.innerHTML = moreRow(st.shown, list.length);
}
function preview(lib) {
  const extra = [...(collectRef.clips || []), ...(collectRef.teamClips || []), ...(collectRef.pending || [])];
  const c = lib.find((x) => x.id === st.picked) || extra.find((x) => x.id === st.picked);
  if (!c) return "";
  if (st.edit?.id === c.id) return editPanel(c);
  if (isLink(c)) return linkPreview(c);
  return `<div class="scrim" data-close></div><aside class="drawer" aria-label="Xem clip" style="width:min(460px,100vw)">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><strong class="mono small" style="word-break:break-all">${esc(c.name)}</strong>
      <button class="btn icon" type="button" data-close aria-label="Đóng">✕</button></div>
    ${isAudio(c)
      ? `${c.thumb ? `<img src="${esc(media(c.thumb))}" alt="" style="width:100%;object-fit:contain;background:#1b1b1f;border-radius:10px">` : ""}
        <audio src="${esc(c._preview || media(c.proxy))}" controls preload="metadata" style="width:100%"></audio>`
      : isStill(c)
      ? `<img src="${esc(c._preview || media(c.thumb || c.proxy))}" alt="" style="width:100%;max-height:62vh;object-fit:contain;background:#000;border-radius:10px">`
      : `<video src="${esc(c._preview || media(c.proxy))}${c._preview ? "" : `#t=${c.best_moment_s || 0}`}" controls ${c.library === "outro" || c._preview ? "" : "muted"} playsinline preload="auto" style="width:100%;max-height:62vh;background:#000;border-radius:10px"></video>`}
    ${c.library === "collected" && !c._local ? toolbar(c) : ""}
    ${c.library === "collected" && !c._local ? collectedInfo(c) : `<div class="kv"><span class="muted">Mô tả</span><span>${esc(c.description_vi || "—")}</span>
      <span class="muted">Mã</span><span class="mono">${esc(c.product_set || "—")}</span>
      <span class="muted">Nguồn</span><span>${esc(originOf(c) === "huyk_sp" ? "HuyK chế tác" : originOf(c) === "tho" ? "Thợ xưởng" : (isCraft(c) ? "Chế tác" : LIBS[libOf(c)]))}</span>
      <span class="muted">${c.library === "cua_hang" ? "Nội dung" : "Công đoạn"}</span><span>${esc(STEP_VI[c.craft_step] || c.step_label || "Chưa xếp")}</span>
      <span class="muted">Dùng được</span><span class="mono">${(c.usable || []).join("–")}s</span></div>`}
    ${c.found ? foundInfo(c) : c.library === "collected" ? sourceInfo(c) : ""}</aside>`;
}
/** Ảnh AI lấy từ trang nguồn lúc viết bài (research_media): trang gốc, bài đã dùng, bản quyền. */
function foundInfo(c) {
  const f = c.found || {};
  const page = /^https?:\/\//i.test(f.page || "") ? f.page : "";
  return `<div class="kho-link-box">
      <span class="muted small">${f.origin === "build"
        ? `AI tải về lúc dựng video${f.content_title ? ` của bài “${esc(f.content_title)}”` : ""}${f.score != null ? ` · khớp ${esc(f.score)}%` : ""}`
        : f.origin === "seed" ? `Tư liệu gom sẵn cho chủ đề${f.subject ? ` · ${esc(f.subject)}` : ""}${f.why ? ` · ${esc(f.why)}` : ""}`
        : `AI lấy ảnh này từ trang nguồn lúc viết bài${f.content_title ? ` “${esc(f.content_title)}”` : ""}${f.score != null ? ` · khớp ${esc(f.score)}%` : ""}`}</span>
      ${f.line ? `<span class="muted small">Cảnh: “${esc(f.line)}”</span>` : ""}
      ${page ? `<a class="kho-link-url" href="${esc(page)}" target="_blank" rel="noopener noreferrer" data-ext>${esc(page)}</a>` : ""}
      ${c.copyright ? `<p class="warnbox small"><b>BẢN QUYỀN</b> · ${c.upload_kind === "video" ? "video" : "ảnh"} của ${esc(f.site || "nguồn")}. AI dựng video chỉ dùng làm cảnh minh hoạ; kiểm tra quyền trước khi đăng.</p>`
        : `<p class="muted small">Ảnh mở (Wikimedia / bảo tàng) · ghi nguồn khi đăng.</p>`}</div>`;
}
function linkPreview(c) {
  const video = c.link_kind === "video";
  const shot = c.media_ready && c.proxy
    ? `<video src="${esc(media(c.proxy))}#t=${c.best_moment_s || 0}" controls muted playsinline preload="metadata" style="width:100%;max-height:52vh;background:#000;border-radius:10px"></video>`
    : c.thumb ? `<img src="${esc(media(c.thumb))}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" style="width:100%;max-height:40vh;object-fit:contain;background:var(--thumb);border-radius:10px">` : "";
  const text = c.has_text ? `<details class="kho-link-text" open><summary>${video ? "Lời thoại" : "Nội dung bài"} · ${Number(c.words || 0).toLocaleString("vi-VN")} chữ</summary>
      <div class="kho-text" data-link-text="${esc(c.id)}">${linkTextHtml(c)}</div></details>` : "";
  return `<div class="scrim" data-close></div><aside class="drawer kho-link-drawer" aria-label="Xem link" style="width:min(520px,100vw)">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><strong class="small">${video ? "Link video" : "Link trang / bài báo"}${c.site ? ` · ${esc(c.site)}` : ""}</strong>
      <button class="btn icon" type="button" data-close aria-label="Đóng">✕</button></div>
    ${shot}
    ${toolbar(c)}
    <div class="kho-link-box">
      <a class="kho-link-url" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" data-ext>${esc(c.url)}</a>
      <span class="kho-read is-${esc(c.read_state || "queued")}">${esc(linkState(c))}</span>
      ${c.read_state === "failed" ? `<p class="ferr small">${esc(c.read_error || "Không đọc được link")}. Link vẫn được giữ, AI viết chưa dùng được link này.</p>` : ""}
      ${c.read_note ? `<p class="muted small">${esc(c.read_note)}</p>` : ""}
      ${linkReading(c) ? `<p class="muted small">Máy đang đọc ở nền, màn này tự cập nhật khi xong.</p>` : ""}
      ${c.copyright ? `<p class="warnbox small"><b>BẢN QUYỀN</b> · video của chủ kênh. AI dựng video chỉ dùng làm cảnh minh hoạ; kiểm tra quyền trước khi đăng.</p>` : ""}
      ${c.has_text ? `<p class="muted small">AI viết content đúng chủ đề này dùng ${video ? "lời thoại" : "nội dung"} làm tư liệu (ghi nguồn, không chép nguyên văn).</p>` : ""}
    </div>
    ${collectedInfo(c)}
    ${text}</aside>`;
}

/** Ô chọn thư mục (của bất kỳ ai: Kho dùng chung) cùng chỗ xếp đang chọn trong khung xếp lại. */
function folderOptions(ed) {
  const main = ed.main && ed.main !== "__new" ? ed.main : "";
  const here = (collectRef.folders || []).filter((f) => f.family === ed.family && f.plan_topic_id === ed.topic
    && (f.main_topic_id || "") === main);
  const rows = here.map((f) => ({ id: f.id, label: pathText(folderTrail(f.id).map((x) => x.name)) }))
    .sort((a, b) => a.label.localeCompare(b.label, "vi"));
  return `<option value="">Không trong thư mục</option>${rows.map((r) => `<option value="${esc(r.id)}" ${r.id === ed.folder ? "selected" : ""}>${esc(r.label)}</option>`).join("")}`;
}
const canRename = (c) => (ownClip(c) && c.place !== "team") || isAdminKho();
const canFolder = (c) => ownClip(c) || isAdminKho();

/** Trang nguồn + bản quyền người dùng ghi cho ảnh / video tự tải (khung Sửa). */
function sourceInfo(c) {
  const page = /^https?:\/\//i.test(c.source_url || "") ? c.source_url : "";
  if (!page && !c.copyright) return "";
  return `<div class="kho-link-box">
      <span class="muted small">Trang nguồn</span>
      ${page ? `<a class="kho-link-url" href="${esc(page)}" target="_blank" rel="noopener noreferrer" data-ext>${esc(page)}</a>` : '<span class="small">Chưa ghi trang nguồn</span>'}
      ${c.copyright ? `<p class="warnbox small"><b>BẢN QUYỀN</b> · AI dựng video chỉ dùng làm cảnh minh hoạ; kiểm tra quyền trước khi đăng.</p>` : ""}</div>`;
}

function collectedInfo(c) {
  const status = c.place === "pending" ? "Chờ leader duyệt" : c.place === "team" ? "Kho team" : "Kho sưu tầm";
  const pathNames = c.folder_id && folderById(c.folder_id) ? folderTrail(c.folder_id).map((f) => f.name) : clipPath(c);
  const where = `<b class="kho-file-title">${esc(fileTitle(c))}</b>
    <div class="kho-where"><span class="cc-where">${whereHtml(c, legacyTopic)}${pathNames.length ? `<span class="muted">› ${esc(pathText(pathNames))}</span>` : ""}</span></div>`;
  const note = c.note ? `<span class="muted">Ghi chú</span><span class="kho-note">${esc(c.note)}</span>` : "";
  if (isLink(c)) {
    return `${where}<div class="kv"><span class="muted">Trạng thái</span><span>${status}</span>
      ${note}
      <span class="muted">Người lưu</span><span>${esc(c.owner || "—")}</span>
      <span class="muted">Team</span><span>${esc(c.team || "—")}</span>
      <span class="muted">Ngày lưu</span><span>${esc(c.uploaded_at || "—")}</span>
      ${c.read_at ? `<span class="muted">Đọc lúc</span><span>${esc(c.read_at)}</span>` : ""}
      ${c.published ? `<span class="muted">Ngày đăng</span><span>${esc(c.published)}</span>` : ""}
      ${viewsText(c) ? `<span class="muted">Lượt xem</span><span>${esc([viewsText(c), c.stats?.channel].filter(Boolean).join(" · "))}</span>` : ""}
      ${c.summary ? `<span class="muted">Tóm tắt${c.summary_manual ? " (sửa tay)" : ""}</span><span class="small kho-note">${esc(c.summary)}</span>` : ""}
      ${c.review_reason ? `<span class="muted">Từ chối</span><span>${esc(c.review_reason)}</span>` : ""}</div>`;
  }
  return `${where}
    <div class="kv"><span class="muted">Trạng thái</span><span>${status}</span>
      ${note}
      <span class="muted">Tên gốc</span><span class="mono small" style="word-break:break-all">${esc(c.name || "—")}</span>
      <span class="muted">Người tải</span><span>${esc(c.owner || "—")}</span>
      <span class="muted">Team</span><span>${esc(c.team || "—")}</span>
      <span class="muted">Ngày tải</span><span>${esc(c.uploaded_at || "—")}</span>
      ${isAudio(c) ? `<span class="muted">Thời lượng</span><span class="mono">${c.duration ? mmss(c.duration) : "—"}</span>`
        : isStill(c) ? "" : `<span class="muted">Dùng được</span><span class="mono">${(c.usable || []).join("–")}s</span>`}
      ${c.review_reason ? `<span class="muted">Từ chối</span><span>${esc(c.review_reason)}</span>` : ""}</div>`;
}

/** Giá trị ban đầu của khung Sửa (so với giá trị đang gõ để biết có gì đổi). */
const editVals = (c) => ({ title: fileTitle(c), note: c.note || "", url: c.url || "", summary: c.summary || "", source_url: c.source_url || "", copyright: !!c.copyright });
const isHttp = (u) => /^https?:\/\/\S+$/i.test(u);

/** Khung Sửa: tên, ghi chú, link gốc + tóm tắt (link) hoặc trang nguồn + bản quyền (file), chỗ xếp. Một nút Lưu. */
function editPanel(c) {
  const v = st.edit.vals, link = isLink(c);
  const info = canRename(c), place = canPlaceClip(c) && st.placeEd;
  const hint = nameHint(v.title);
  const moved = link && v.url.trim() !== (c.url || "");
  const legacy = placeOf(c).fam === LEGACY;
  const shot = isLink(c) ? (c.thumb ? thumbImg(c.thumb, "") : `<span class="kho-edit-ic">${LINK_IC}</span>`)
    : isAudio(c) ? `<span class="kho-edit-ic">${AUDIO_IC}</span>` : thumbImg(c.thumb || c.proxy, "");
  const fields = !info ? `<p class="muted small">Bạn đổi được chỗ xếp của mục này; tên và nguồn do người lưu hoặc admin sửa.</p>` : `
    <form id="col-edit-form" class="kho-edit-form" autocomplete="off" novalidate>
      <label class="kho-field"><span class="kho-field-l">${link ? "Tên link" : "Tên file"}</span>
        <input id="ed-title" name="title" class="in" maxlength="160" value="${esc(v.title)}" required>
        <small id="ed-title-hint" class="kho-name-out${hint.ok ? "" : " warn"}">${esc(hint.text)}</small></label>
      <label class="kho-field"><span class="kho-field-l">Ghi chú / mô tả</span>
        <textarea id="ed-note" name="note" class="in" rows="3" maxlength="600" placeholder="Nội dung chính, dùng cho cảnh nào, điều cần lưu ý…">${esc(v.note)}</textarea>
        <small class="muted">AI đọc ghi chú này khi chọn hình cho câu thoại.</small></label>
      ${link ? `
      <label class="kho-field"><span class="kho-field-l">Link gốc</span>
        <input id="ed-url" name="url" class="in" type="url" inputmode="url" spellcheck="false" maxlength="1000" value="${esc(v.url)}" required>
        <small id="ed-url-hint" class="${moved ? "kho-field-warn" : "muted"}">${moved ? "Lưu xong máy đọc lại link mới từ đầu; nội dung và video của link cũ bị bỏ." : "Đổi link thì máy đọc lại từ đầu."}</small></label>
      <label class="kho-field"><span class="kho-field-l">Tóm tắt nội dung</span>
        <textarea id="ed-summary" name="summary" class="in" rows="4" maxlength="600" placeholder="Để trống thì dùng tóm tắt máy đọc được">${esc(v.summary)}</textarea>
        <small class="muted">Tóm tắt sửa tay được giữ nguyên khi máy đọc lại link.</small></label>` : `
      <label class="kho-field"><span class="kho-field-l">Trang nguồn</span>
        <input id="ed-source" name="source_url" class="in" type="url" inputmode="url" spellcheck="false" maxlength="1000" placeholder="https://… trang gốc có ảnh / video này" value="${esc(v.source_url)}">
        <small class="muted">Ghi nguồn khi đăng; để trống nếu là ảnh / video tự chụp.</small></label>
      <label class="kho-check"><input id="ed-copy" name="copyright" type="checkbox" class="chk" ${v.copyright ? "checked" : ""}>
        <span><b>Có bản quyền</b><small class="muted">AI dựng video chỉ dùng làm cảnh minh hoạ; kiểm tra quyền trước khi đăng.</small></span></label>`}
    </form>`;
  const placeBox = !place ? "" : `<section class="kho-edit-place" aria-labelledby="ed-place-h">
      <h3 id="ed-place-h">${legacy ? "Gắn tuyến" : "Chỗ xếp"}</h3>
      ${placeEditor(st.placeEd, PLACE)}
      ${canFolder(c) ? `<label class="kho-folder-pick">Thư mục<select id="${PLACE}-folder" class="in">${folderOptions(st.placeEd)}</select></label>` : ""}</section>`;
  return `<div class="scrim" data-close></div><aside class="drawer kho-edit" aria-labelledby="ed-h" style="width:min(520px,100vw)">
    <div class="kho-edit-head"><span class="kho-edit-shot">${shot}</span>
      <div class="kho-edit-t"><h2 id="ed-h">Sửa thông tin</h2><span class="muted small">${esc(link ? (c.site || "Link") : (c.name || fileTitle(c)))}</span></div>
      <button class="btn icon" type="button" data-close aria-label="Đóng">✕</button></div>
    ${fields}
    ${placeBox}
    <div class="kho-edit-foot"><button class="btn" type="button" data-edit-cancel>Huỷ</button><button class="btn pri" type="button" data-edit-save>Lưu thay đổi</button></div>
  </aside>`;
}

/** Khung dán link (vẽ trong paint() để không mất khi màn tự làm mới lúc máy đang đọc link). */
function linkDialog() {
  if (!st.linkEd || !isCollect()) return "";
  const trail = st.folder ? pathText(folderTrail(st.folder).map((x) => x.name)) : "";
  return `<div id="col-links" class="cc-pick">
    <button type="button" class="cc-pick-scrim" data-links-close aria-label="Đóng"></button>
    <form id="col-links-form" class="cc-pick-box kho-links" autocomplete="off">
      <h2>Thêm link</h2>
      <p class="cc-crumb small">${tree.crumbs()}${trail ? `<span class="muted">› ${esc(trail)}</span>` : ""}</p>
      <label>Link trang web, bài báo hoặc video · mỗi dòng một link, hoặc dán nguyên đoạn chia sẻ từ app (tối đa 20)
        <textarea id="col-links-text" class="in" rows="6" spellcheck="false" placeholder="https://vnexpress.net/…&#10;https://www.tiktok.com/@kenh/video/…&#10;https://v.douyin.com/…">${esc(st.linkEd.text || "")}</textarea></label>
      <ul class="kho-links-help small muted">
        <li><b>Trang, bài báo</b>: máy đọc nội dung chính làm tư liệu cho AI viết content đúng chủ đề này.</li>
        <li><b>Video</b> TikTok, Douyin, Instagram, Xiaohongshu, Kuaishou, Bilibili, YouTube, Facebook…: máy tự tải video (tới 5 phút) về Kho làm cảnh minh hoạ cho AI dựng video (gắn nhãn bản quyền), đọc phụ đề làm lời thoại.</li>
        <li>Trang chặn máy đọc vẫn giữ link, hiện “Chưa đọc được”. Link fanpage / kênh không đọc ở đây: dán link từng bài, từng video.</li>
      </ul>
      <span class="cc-acts"><button class="btn" type="button" data-links-close>Huỷ</button><button class="btn pri" type="submit">Lưu link</button></span>
    </form></div>`;
}

export async function render(view, ctx) {
  const el = document.createElement("div");
  el.className = "fscreen";
  view.replaceChildren(el);
  if (!ctx.user) {
    try {
      const res = await fetch("/api/v1/auth/me");
      if (res.ok) ctx.user = await res.json();
    } catch { /* không đọc được phiên thì giữ đủ kho */ }
  }
  const roles = ctx.user?.roles || [];
  st.collectOnly = roles.includes("editor") && !roles.includes("admin") && !roles.includes("manager");
  st.roleAdmin = roles.includes("admin");
  if (st.collectOnly && st.kho === "footage") st.kho = "collect";
  ctx.boot = ctx.boot || { library: [] };
  ctx.boot.library = ctx.boot.library || [];
  const pools = new Map();
  // Cache bucket clip qua reload (RAM pools mất khi reload → phải tải lại 800 clip). TTL ngắn + chặn quota.
  const POOL_LS = `vcb-lib-v1:${ctx.user?.id || ""}`;
  const POOL_TTL = 5 * 60 * 1000;          // 5 phút: clip mới không kẹt cache quá lâu
  const POOL_MAX = 1_200_000;              // ~1.2MB/bucket: to hơn thì để nguyên RAM, không persist (tránh vỡ quota)
  const poolRead = (key) => {
    try {
      const raw = sessionStorage.getItem(`${POOL_LS}:${key}`);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && Date.now() - (o.at || 0) < POOL_TTL && Array.isArray(o.clips)) return o.clips;
    } catch { /* ignore */ }
    return null;
  };
  const poolWrite = (key, clips) => {
    try {
      const body = JSON.stringify({ at: Date.now(), clips });
      if (body.length > POOL_MAX) return;
      sessionStorage.setItem(`${POOL_LS}:${key}`, body);
    } catch { /* quota */ }
  };
  const poolDrop = (key) => { try { sessionStorage.removeItem(`${POOL_LS}:${key}`); } catch { /* ignore */ } };
  const poolClearAll = () => {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(`${POOL_LS}:`)) sessionStorage.removeItem(k);
      }
    } catch { /* ignore */ }
  };
  const mergeLib = () => {
    const seen = new Set();
    const out = [];
    for (const arr of pools.values()) {
      for (const c of arr) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c);
      }
    }
    ctx.boot.library = out;
    return out;
  };
  let saveTimer = 0;
  const applyCollection = (data) => {
    const incoming = data?.clips || [];
    const blobs = new Map();
    for (const c of collectRef.clips || []) {
      if (!c._preview) continue;
      if (c.id) blobs.set(c.id, c._preview);
      if (c.name) blobs.set(`${c.plan_topic_id || c.topic_id}|${c.name}`, c._preview);
    }
    const playable = (c) => c.upload_kind === "image" || c.upload_kind === "audio" || String(c.proxy || "").includes("collection/proxy/");
    const merged = incoming.map((c) => {
      const blob = blobs.get(c.id) || blobs.get(`${c.plan_topic_id || c.topic_id}|${c.name}`);
      if (blob && playable(c)) { URL.revokeObjectURL(blob); return c; }
      return blob ? { ...c, _preview: blob } : c;
    });
    const inIds = new Set();
    const inNames = new Set();
    for (const x of incoming) { inIds.add(x.id); inNames.add(`${x.plan_topic_id || x.topic_id}|${x.name}`); }
    const keep = (collectRef.clips || []).filter((c) => {
      if (inIds.has(c.id) || inNames.has(`${c.plan_topic_id || c.topic_id}|${c.name}`)) return false;
      return c._local || (c._preview && c.id);
    });
    collectRef = {
      loaded: true,
      topics: data?.topics || [],
      folders: data?.folders || [],
      clips: [...keep, ...merged],
      teamClips: data?.team_clips || [],
      pending: data?.pending || [],
      people: data?.people || collectRef.people || [],
      viewer: data?.viewer || collectRef.viewer || { id: "", team: "", leader: false, admin: false, name: "" },
    };
    pools.set("collected", collectRef.clips.filter((c) => !isLink(c) || c.media_ready));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try {
      const key = `vcb-col-v2:${ctx.user?.id || ""}`;
      if (ctx.user?.id) {
        sessionStorage.setItem(key, JSON.stringify({
          topics: collectRef.topics,
          folders: collectRef.folders,
          clips: (collectRef.clips || []).filter((c) => !c._local && !String(c._preview || "").startsWith("blob:")),
          team_clips: collectRef.teamClips,
          pending: collectRef.pending,
          people: collectRef.people,
          viewer: collectRef.viewer,
        }));
      }
    } catch { /* quota */ } }, 1500);   // ghi cache sau, không chặn lượt vẽ đầu (JSON hàng nghìn mục là đồng bộ)
  };
  let colSeq = 0, colAt = 0, colBusy = null;
  const loadCollection = async () => {
    const seq = ++colSeq;
    const [data] = await Promise.all([api.collection(), loadPlan()]);
    if (seq !== colSeq) return;              // đã có lượt tải mới hơn (vd vừa lưu xong): bỏ bản cũ
    applyCollection(data);
    colAt = Date.now();
  };
  /** Mở Kho sưu tầm / Kho team: dùng lại lượt đang tải (rê chuột đã tải trước) hoặc bản vừa tải chưa tới 15 giây. */
  const visitCollection = () => {
    if (colBusy) return colBusy;
    if (pools.has("collected") && Date.now() - colAt < 15000) return Promise.resolve();
    colBusy = loadCollection().finally(() => { colBusy = null; });
    return colBusy;
  };
  // Sửa / xoá một mục hay một thư mục: đổi ngay trong danh sách đang có, khỏi tải lại cả Kho (hàng nghìn mục, 6–10 MB).
  const patchCollection = (rows = (x) => x, folders = (x) => x) => {
    const clips = rows(collectRef.clips || []);
    collectRef = { ...collectRef, clips };
    // Bỏ ảnh xem tạm (_preview) và mục đang tải lên khỏi danh sách đưa vào, giống hệt dữ liệu máy chủ trả: applyCollection tự giữ / thu hồi từ collectRef.
    const saved = clips.filter((c) => !c._local).map(({ _preview, ...c }) => c);
    applyCollection({ ...collectRef, clips: saved, team_clips: rows(collectRef.teamClips || []), pending: rows(collectRef.pending || []), folders: folders(collectRef.folders || []) });
  };
  // Mỗi mã / kho chỉ có một lệnh tải đang chạy: rê chuột rồi bấm cùng chờ một lệnh.
  const pulling = new Map();
  const pull = (key, params) => {
    if (pulling.has(key)) return pulling.get(key);
    const p = pullNow(key, params, () => pulling.get(key) === p).finally(() => { if (pulling.get(key) === p) pulling.delete(key); });
    pulling.set(key, p);
    return p;
  };
  const pullNow = async (key, params, current) => {
    if (pools.has(key) && (pools.get(key) || []).length) return pools.get(key);
    const cached = poolRead(key);
    if (cached && cached.length) { pools.set(key, cached); return cached; }
    for (let i = 0; i < 24; i++) {
      const data = await api.library({ limit: 800, ...params });
      const clips = data.clips || [];
      if (clips.length || !data.pending) {
        if (clips.length && current()) { pools.set(key, clips); poolWrite(key, clips); }
        return clips;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    return [];
  };
  el.innerHTML = '<div class="empty is-busy">Đang tải kho…</div>';
  let lib = mergeLib();
  let src = { configured: false };
  let cov = { rows: [], columns: [] };
  let summary = { huyk: 0, outro: 0, illus: 0, collected: 0, skus: {} };
  const folderMemo = new Map();
  const dirtyAt = new Set();
  let navGen = 0;
  const viewKey = () => {
    if (isCollect() || isTeam()) return "collected";
    if (st.lib === "huyk" || st.origin === "huyk") return "huyk";
    if (st.lib === "outro" || st.origin === "outro") return "outro";
    if (st.lib === "illus") return "illus";
    if (isShop()) return "cua_hang";
    if (st.sku && st.origin && isCraftOrigin()) return `sku:${st.sku}:${st.origin}`;
    if (st.sku) return `sku:${st.sku}`;
    return "";
  };
  const fillView = async (skipCollection = false) => {
    try {
      const key = viewKey();
      if (key === "collected") { if (!skipCollection) await visitCollection(); }
      else if (key === "huyk" || key === "outro" || key === "illus" || key === "cua_hang") await pull(key, { library: key });
      else if (st.sku && st.origin && isCraftOrigin()) {
        await pulling.get(`sku:${st.sku}`)?.catch(() => {});
        if (key !== viewKey()) return;                      // người dùng đã sang chỗ khác trong lúc chờ
        const all = pools.get(`sku:${st.sku}`) || [];       // đã có đủ clip của mã (dưới mức cắt 800): khỏi hỏi lại từng nguồn
        if (all.length && all.length < 800) pools.set(key, all.filter((c) => originOf(c) === st.origin));
        else await pull(key, { sku: st.sku, origin: st.origin, limit: 800 });
      }
      else if (st.sku) await pull(key, { sku: st.sku, limit: 800 });
    } catch { /* lưới vẫn vẽ từ coverage */ }
    lib = mergeLib();
    if (st.sku && (isCraftOrigin() || st.origin === "huyk")) {
      const scope = folderScope();
      const key = boardKey();
      const kept = await api.emptyFolders(scope.sku, scope.origin).catch(() => ({ folders: [] }));
      if (key === boardKey() && kept.removed_days) dayOff = new Set(kept.removed_days.map((d) => `${d.day}|${d.label}`));
      const fromApi = (kept.folders || [])
        .map((f) => ({ idx: Number(f.idx) || 0, label: String(f.label || "").trim(), step: f.step || "" }))
        .filter((f) => f.label && f.label !== "Chưa xếp");
      let fromLs = [];
      try { fromLs = JSON.parse(localStorage.getItem(`vcb-craft:${key}`) || "[]"); } catch { fromLs = []; }
      fromLs = (fromLs || []).filter((f) => f && f.label);
      const memo = folderMemo.get(key) || [];
      const live = extraFolders.filter((f) => f?.label);
      const by = new Map();
      const lists = dirtyAt.has(key) ? [live, memo, fromLs, fromApi] : [fromApi, fromLs, memo, live];
      for (const list of lists) {
        for (const f of list) {
          if (!f?.label || by.has(f.label)) continue;
          by.set(f.label, f);
        }
      }
      extraFolders = [...by.values()].sort((a, b) => (Number(a.idx) || 0) - (Number(b.idx) || 0));
      folderMemo.set(key, extraFolders.slice());
    }
    st._loading = false;
  };
  const go = (fn) => {
    if (st.sku && (isCraftOrigin() || st.origin === "huyk")) folderMemo.set(boardKey(), extraFolders.slice());
    const prev = boardKey();
    fn?.();
    const next = boardKey();
    extraFolders = folderMemo.get(next) || (next === prev ? extraFolders : []);
    if (next !== prev) dayOff = new Set();
    st.dirty = dirtyAt.has(next);
    st.saving = false;
    const key = viewKey();
    st._loading = !!(key && !pools.has(key)) && !(isCraftOrigin() && pools.get(`sku:${st.sku}`)?.length);
    const gen = ++navGen;
    paint();
    fillView().then(() => { if (gen === navGen) paint(); });
  };
  const boardKey = () => (st.origin === "huyk" ? "huyk|steps" : `${st.sku}|${st.origin}`);
  const folderScope = () => (st.origin === "huyk" ? { sku: "huyk", origin: "steps" } : { sku: st.sku, origin: st.origin });
  const syncSaveBtn = () => {
    const btn = el.querySelector("[data-step-save]");
    if (!btn) return;
    btn.disabled = !st.dirty || st.saving;
    btn.textContent = st.saving ? "Đang lưu…" : st.dirty ? "Lưu" : "Đã lưu";
  };
  const markDirty = () => {
    dirtyAt.add(boardKey());
    st.dirty = true;
    st.boardErr = "";
    syncSaveBtn();
  };
  const persistFolders = async (rows) => {
    if (rows) {
      extraFolders = rows
        .filter((r) => r.label !== "Chưa xếp")
        .map((r) => ({ idx: r.rawIdx, label: r.label, step: r.tag || r.drop || "" }));
    }
    if (st.sku && st.origin) {
      folderMemo.set(boardKey(), extraFolders.slice());
      try { localStorage.setItem(`vcb-craft:${boardKey()}`, JSON.stringify(extraFolders)); } catch { /* quota */ }
    }
    const scope = folderScope();
    const saved = await api.saveEmptyFolders(scope.sku, scope.origin, extraFolders);
    extraFolders = (saved.folders || extraFolders).map((f) => ({
      idx: Number(f.idx) || 0, label: String(f.label || "").trim(), step: f.step || "",
    })).filter((f) => f.label);
    if (st.sku && st.origin) {
      folderMemo.set(boardKey(), extraFolders.slice());
      try { localStorage.setItem(`vcb-craft:${boardKey()}`, JSON.stringify(extraFolders)); } catch { /* quota */ }
    }
  };
  const stepLabelsFromDom = () => [...el.querySelectorAll(".fsteps > section.fstep")].map((s) => s.dataset.dropLabel);
  const renumberSteps = () => {
    let no = 0;
    el.querySelectorAll(".fsteps > section.fstep").forEach((sec, i) => {
      sec.dataset.dropIdx = String(i + 1);
      const n = sec.querySelector(".fstep-n");
      if (!sec.hidden) no++;
      if (n) n.textContent = String(no);
    });
  };
  const applyOrderFromDom = async (startOrder) => {
    const labels = stepLabelsFromDom();
    if (!labels.length || labels.join("\0") === (startOrder || []).join("\0")) return;
    const by = new Map(stepBoards(boardClips(lib)).map((r) => [r.label, r]));
    const ordered = labels.map((lb, i) => {
      const r = by.get(lb);
      return r ? { ...r, idx: i + 1, rawIdx: i + 1 } : null;
    }).filter(Boolean);
    extraFolders = ordered
      .filter((r) => r.label !== "Chưa xếp")
      .map((r) => ({ idx: r.rawIdx, label: r.label, step: r.tag || r.drop || "" }));
    if (st.sku && st.origin) {
      folderMemo.set(boardKey(), extraFolders.slice());
      try { localStorage.setItem(`vcb-craft:${boardKey()}`, JSON.stringify(extraFolders)); } catch { /* quota */ }
    }
    for (const r of ordered) {
      if (r.label === "Chưa xếp") continue;
      for (const c of r.clips || []) {
        c.step_index = r.rawIdx;
        c.step_label = r.label;
      }
    }
    markDirty();
  };
  const saveCraftBoard = async () => {
    if (!canSort() || st.saving) return;
    const labels = stepLabelsFromDom();
    const by = new Map(stepBoards(boardClips(lib)).map((r) => [r.label, r]));
    const ordered = (labels.length ? labels : stepBoards(boardClips(lib)).map((r) => r.label)).map((lb, i) => {
      const r = by.get(lb);
      return r ? { ...r, idx: i + 1, rawIdx: i + 1 } : null;
    }).filter(Boolean);
    extraFolders = ordered
      .filter((r) => r.label !== "Chưa xếp")
      .map((r) => ({ idx: r.rawIdx, label: r.label, step: r.tag || r.drop || "" }));
    if (st.sku && st.origin) {
      folderMemo.set(boardKey(), extraFolders.slice());
      try { localStorage.setItem(`vcb-craft:${boardKey()}`, JSON.stringify(extraFolders)); } catch { /* quota */ }
    }
    const groups = [];
    for (const r of ordered) {
      const unsorted = r.label === "Chưa xếp";
      const craft = unsorted ? "__unsorted" : (NEW_SET.has(r.drop) ? r.drop : (NEW_SET.has(r.tag) ? r.tag : "__folder"));
      const idx = unsorted ? 999 : r.rawIdx;
      const ids = (r.clips || []).map((c) => {
        c.step_index = idx;
        c.step_label = r.label;
        if (craft) c.craft_step = craft;
        return c.id;
      });
      if (ids.length) groups.push({ ids, step_index: idx, step_label: r.label, craft_step: craft });
    }
    // Một request cho cả bảng (trước: một request mỗi hàng, mỗi request server lại đẩy BE/R2 từng cái → rất chậm).
    // Server cũ chưa có /api/clips/folders thì quay về cách cũ.
    const saveGroups = async () => {
      if (!groups.length) return { missing: [] };
      try {
        return await api.setClipsFolders(groups);
      } catch (err) {
        if (!/404|not found/i.test(String(err?.message || err))) throw err;
        const all = await Promise.all(groups.map((g) => api.setClipsFolder(g.ids, g)));
        return { missing: all.flatMap((r) => r.missing || []) };
      }
    };
    st.saving = true;
    syncSaveBtn();
    try {
      const [, saved] = await Promise.all([persistFolders(ordered), saveGroups()]);
      const missing = saved.missing || [];
      pools.delete(viewKey());
      poolDrop(viewKey());
      poolDrop(`sku:${st.sku}`);
      dirtyAt.delete(boardKey());
      st.dirty = false;
      st.boardErr = "";
      toast(missing.length ? `Đã lưu · ${missing.length} clip không khớp catalog` : "Đã lưu công đoạn");
    } catch (err) {
      st.boardErr = err.message;
      toast(err.message, true);
    }
    st.saving = false;
    paintList();
  };
  const folderClips = (idx, label) => {
    const row = stepBoards(boardClips(lib)).find((r) => r.label === label
      || (Number.isFinite(idx) && Number(r.rawIdx) === Number(idx) && r.label === label));
    return row ? row.clips : [];
  };
  /** Mọi clip của công đoạn trong ngày đang xem, kể cả clip đang bị ô tìm / "Ẩn clip tĩnh" che. */
  const dayStepClips = (label) => {
    const all = st.origin === "huyk" ? lib.filter((c) => libOf(c) === "huyk") : skuClips(lib);
    return inShoot(stepBoards(all).find((r) => r.label === label)?.clips || []);
  };
  const stepDays = (label, days) => days.map((day) => ({ ...folderScope(), day, label }));
  /** Xóa hẳn khỏi Kho footage (file trên R2 giữ nguyên) rồi hiện toast có nút Hoàn tác. label: xóa cả công đoạn ở ngày đang xem. */
  const removeFromKho = async (picked, label = "") => {
    const at = boardKey();
    const day = label ? st.shootNow : "";
    const steps = label ? stepDays(label, [day]) : [];
    const poolKey = viewKey();
    try {
      const r = await api.removeClips(picked.map((c) => c.id), false, steps);
      const done = new Set(r.done || []);
      const clips = picked.filter((c) => done.has(c.id));
      for (const [key, arr] of pools) {
        if (!arr.some((c) => done.has(c.id))) continue;
        pools.set(key, arr.filter((c) => !done.has(c.id)));
        poolDrop(key);
      }
      clips.forEach((c) => st.checked.delete(c.id));
      if (label && at === boardKey()) dayOff.add(`${day}|${label}`);
      const miss = picked.length - clips.length;
      const msg = label ? `Đã xóa “${label}” ngày ${day}${clips.length ? ` · ${clips.length} clip` : ""}` : `Đã xóa ${clips.length} clip khỏi Kho footage`;
      const undo = async () => {
        try {
          await api.removeClips(clips.map((c) => c.id), true, steps);
          const have = new Set((pools.get(poolKey) || []).map((c) => c.id));
          if (pools.has(poolKey)) pools.set(poolKey, [...pools.get(poolKey), ...clips.filter((c) => !have.has(c.id))]);
          poolClearAll();
          if (label && at === boardKey()) dayOff.delete(`${day}|${label}`);
          toast(label ? `Đã đưa lại “${label}” ngày ${day}` : `Đã đưa lại ${clips.length} clip`);
        } catch (err) {
          toastAction(`Chưa đưa lại được: ${err.message}`, "Thử lại", undo);
        }
        lib = mergeLib();
        paint();
      };
      toastAction(miss ? `${msg}, ${miss} clip không xóa được` : msg, "Hoàn tác", undo);
    } catch (err) {
      toast(`Chưa xóa được: ${err.message}`, true);
    }
    lib = mergeLib();
    paint();
  };
  const existingStep = (node) => {
    if (!node?.classList?.contains("fstep")) return null;
    const step = node.dataset.dropStep;
    const idx = Number(node.dataset.dropIdx);
    const label = node.dataset.dropLabel || "";
    if (!label || step == null || step === "") return null;
    return { el: node, step, idx, label };
  };
  const boardIds = () => stepBoards(boardClips(lib)).flatMap((r) => inShoot(r.clips).map((c) => c.id));
  const toggleTick = (id, ev) => {
    if (ev?.shiftKey && st.lastTick) {
      const ids = boardIds();
      const a = ids.indexOf(st.lastTick);
      const b = ids.indexOf(id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        ids.slice(lo, hi + 1).forEach((x) => st.checked.add(x));
        st.lastTick = id;
        return;
      }
    }
    if (st.checked.has(id)) st.checked.delete(id);
    else st.checked.add(id);
    st.lastTick = id;
  };
  const moveClips = async (ids, step, idx, label) => {
    const craft = NEW_SET.has(step) || step === "__unsorted" ? step : (step === "__folder" ? "__folder" : undefined);
    if (label && label !== "Chưa xếp" && !extraFolders.some((f) => f.label === label)
      && (step === "__folder" || !NEW_SET.has(step))) {
      extraFolders = [...extraFolders, { idx, label }];
      if (st.sku && st.origin) folderMemo.set(boardKey(), extraFolders.slice());
    }
    const clips = [];
    for (const id of ids) {
      const clip = lib.find((c) => c.id === id);
      if (!clipOnBoard(clip)) continue;
      if (Number(clip.step_index || 999) === idx && String(clip.step_label || "") === String(label)) continue;
      clips.push(clip);
    }
    if (!clips.length) return 0;
    for (const c of clips) {
      if (craft) c.craft_step = craft;
      c.step_label = label;
      c.step_index = idx;
    }
    st.boardErr = "";
    if (!relocateClips(ids, label)) paintList();
    markDirty();
    return clips.length;
  };
  const nameTaken = (name, skipIdx, skipLabel) => stepBoards(boardClips(lib)).some((r) =>
    r.label.trim().toLowerCase() === name.toLowerCase()
    && !(Number(r.rawIdx) === Number(skipIdx) && r.label === skipLabel));
  const commitComposer = async () => {
    const cm = st.composer;
    if (!cm || (cm.kind !== "add" && cm.kind !== "edit")) return;
    const name = String(cm.name || el.querySelector("#f-step-name")?.value || "").trim();
    if (!name) { st.composer = { ...cm, err: "Nhập tên công đoạn" }; paint(); return; }
    if (cm.kind === "add") {
      const off = stepBoards(boardClips(lib)).find((r) => r.label.trim().toLowerCase() === name.toLowerCase() && offDays(r).length);
      if (off) {                                  // công đoạn đã xóa ở ngày này: thêm lại = cho hiện lại
        const days = offDays(off);
        st.composer = null;
        try {
          await api.removeClips([], true, stepDays(off.label, days));
          days.forEach((d) => dayOff.delete(`${d}|${off.label}`));
        } catch (err) { toast(`Chưa thêm được: ${err.message}`, true); }
        paint();
        return;
      }
      if (nameTaken(name)) { st.composer = { ...cm, name, err: "Đã có công đoạn này" }; paint(); return; }
      const used = stepBoards(boardClips(lib)).map((r) => Number(r.idx) || 0);
      const idx = Math.max(0, ...used, ...extraFolders.map((f) => Number(f.idx) || 0)) + 1;
      extraFolders = [...extraFolders, { idx, label: name, step: "" }];
      if (st.sku && st.origin) {
        folderMemo.set(boardKey(), extraFolders.slice());
        try { localStorage.setItem(`vcb-craft:${boardKey()}`, JSON.stringify(extraFolders)); } catch { /* quota */ }
      }
      st.composer = null;
      markDirty();
      paint();
      return;
    }
    const old = cm.label;
    const idx = Number(cm.idx);
    if (name === old) { st.composer = null; paint(); return; }
    if (nameTaken(name, idx, old)) { st.composer = { ...cm, name, err: "Đã có công đoạn này" }; paint(); return; }
    const renamed = folderClips(idx, old);
    extraFolders = extraFolders.map((f) => (Number(f.idx) === idx && f.label === old ? { ...f, label: name } : f));
    if (!extraFolders.some((f) => f.label === name)) extraFolders = [...extraFolders, { idx, label: name, step: "" }];
    for (const c of renamed) {
      c.step_label = name;
      c.step_index = idx;
    }
    if (st.sku && st.origin) folderMemo.set(boardKey(), extraFolders.slice());
    st.composer = null;
    markDirty();
    paint();
  };
  const scrollHost = () => el.closest("#view") || el.closest(".main");
  const paintList = () => {
    const box = el.querySelector("#fgrid");
    if (!box) { paint(); return; }
    box.innerHTML = grid(lib);
    watchMore();
  };
  const relocateClips = (ids, label) => {
    const destSec = el.querySelector(`section.fstep[data-drop-label="${CSS.escape(label)}"]`);
    const dest = destSec?.querySelector(".fstrip");
    if (!dest) return false;
    dest.querySelector(":scope > .muted")?.remove();
    const moved = [];
    ids.forEach((id) => {
      const n = el.querySelector(`[data-clip="${CSS.escape(id)}"]`);
      if (n) { dest.appendChild(n); n.classList.remove("dragging"); moved.push(n); }
    });
    el.querySelectorAll("section.fstep").forEach((sec) => {
      const strip = sec.querySelector(".fstrip");
      const n = strip?.querySelectorAll("[data-clip]").length || 0;
      const lab = sec.querySelector(".fstep-t .muted");
      if (lab && !lab.textContent.includes("chuyển về")) lab.textContent = `${n} clip`;
      if (strip && !n && !strip.querySelector(".muted") && !strip.querySelector("[data-clip]")) {
        strip.innerHTML = `<span class="muted small">Kéo clip vào đây</span>`;
      }
    });
    syncTicks();
    return moved.length > 0;
  };
  const paint = () => {
    covRef = cov || { rows: [], columns: [] };
    if (st.lib === "huyk_sp" || st.lib === "tho" || st.lib === "craft") {
      st.origin = st.lib === "huyk_sp" ? "huyk_sp" : st.lib === "tho" ? "tho" : st.origin;
      st.lib = "product";
    }
    if (st.lib === "product" && st.sku && readyRows().length && !readySkus().has(st.sku)) { st.sku = ""; st.origin = ""; st.step = ""; }
    if (isCollect() || isTeam()) {
      tree.ensure(treeRows());
      const root = folderTrail(st.folder)[0];
      if (st.folder && (!isCollect() || !root || !folderHere(root) || !folderShown(root))) { st.folder = ""; st.folderEd = null; }
      if (st.teamPath.length && (!isTeam() || !tree.pick(teamRows()).some((c) => clipPath(c).length > 0 && underPath(c, st.teamPath)))) st.teamPath = [];
    }
    const gs = groups(lib, cov);
    const board = canSort();
    const sideTop = el.querySelector(".side-l")?.scrollTop || 0;
    const mainTop = el.querySelector("#fmain")?.scrollTop || 0;
    const hostTop = scrollHost()?.scrollTop || 0;
    const winTop = window.scrollY;
    const qEl = el.querySelector("#f-q");
    const keepQ = document.activeElement === qEl;
    const qSel = keepQ ? [qEl.selectionStart, qEl.selectionEnd] : null;
    const kho = isCollect() || isTeam();
    if (isHook()) {
      el.innerHTML = `${header(lib, src)}<div class="split kho-collect">${hookBody()}</div>`;
      return;
    }
    if (kho) {
      tree.capture(el);
      const fe = el.querySelector("#col-folder-name");
      if (fe && st.folderEd) st.folderEd.name = fe.value;
      const le = el.querySelector("#col-links-text");
      if (le && st.linkEd) st.linkEd.text = le.value;
    }
    const linkFocus = document.activeElement?.id === "col-links-text";
    const body = `<div class="split${board ? " board" : ""}${kho ? " kho-collect" : ""}">
      <aside class="side-l" id="fside" aria-label="Nhóm">${board ? "" : sideList(lib, gs)}</aside>
      <section class="list" id="fmain">${mainHead(lib, gs)}<div id="fgrid">${grid(lib)}</div></section></div>`;
    st.menu = null;                                          // vẽ lại cả màn: menu ⋯ (nằm trong el) mất theo
    el.innerHTML = `${header(lib, src)}${body}<div id="fprev">${preview(lib)}</div>${linkDialog()}`;
    if (linkFocus) el.querySelector("#col-links-text")?.focus({ preventScroll: true });
    if (kho) tree.mounted(el);
    const restoreScroll = () => {
      const side = el.querySelector(".side-l");
      if (side) side.scrollTop = sideTop;
      const main = el.querySelector("#fmain");
      if (main) main.scrollTop = mainTop;
      const host = scrollHost();
      if (host) host.scrollTop = hostTop;
      if (winTop) window.scrollTo(0, winTop);
    };
    restoreScroll();
    requestAnimationFrame(() => requestAnimationFrame(restoreScroll));
    watchMore();
    if (keepQ) {
      const n = el.querySelector("#f-q");
      if (n) {
        n.focus({ preventScroll: true });
        try { n.setSelectionRange(qSel[0], qSel[1]); } catch { /* ignore */ }
      }
    }
    const inp = el.querySelector("#f-step-name");
    if (inp && (st.composer?.kind === "add" || st.composer?.kind === "edit")) {
      inp.focus({ preventScroll: true });
      const pos = inp.value.length;
      try { inp.setSelectionRange(pos, pos); } catch { /* ignore */ }
    }
  };
  const paintSkuBrowse = () => {
    const gs = groups(lib, cov);
    const side = el.querySelector("#fside") || el.querySelector(".side-l");
    if (side) side.innerHTML = sideList(lib, gs);
    const fgrid = el.querySelector("#fgrid");
    if (fgrid) fgrid.innerHTML = grid(lib);
  };
  const syncTicks = () => {
    el.querySelectorAll("[data-clip]").forEach((n) => {
      const on = st.checked.has(n.dataset.clip);
      n.classList.toggle("tick", on);
      const box = n.querySelector("[data-check]");
      if (box) box.setAttribute("aria-checked", on ? "true" : "false");
    });
    const bar = el.querySelector("#f-picked");
    const num = el.querySelector("#f-picked-n");
    if (bar) bar.hidden = !st.checked.size;
    if (num) num.textContent = String(st.checked.size);
    // Mỗi công đoạn có clip được tick: hiện nút "Xóa N clip đã chọn" (xóa khỏi Kho footage; "Xóa mục" chỉ bỏ công đoạn).
    el.querySelectorAll(".fstep").forEach((sec) => {
      const act = sec.querySelector(".fstep-act");
      const ref = act?.querySelector("[data-step-edit]");
      if (!act || !ref) return;
      const n = st.checked.size ? folderClips(Number(sec.dataset.dropIdx), sec.dataset.dropLabel).filter((c) => st.checked.has(c.id)).length : 0;
      let btn = act.querySelector("[data-step-clips-del]");
      if (!n) { btn?.remove(); return; }
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn sm pri";
        btn.dataset.stepClipsDel = sec.dataset.dropLabel;
        btn.dataset.stepIdx = sec.dataset.dropIdx;
        btn.title = "Xóa khỏi Kho footage, video sau không lấy nữa. File gốc vẫn còn trên R2";
        ref.after(btn);
      }
      btn.dataset.armed = "";
      btn.textContent = `Xóa ${n} clip đã chọn`;
    });
  };
  let io = null;
  const watchMore = () => {
    io?.disconnect();
    const pg = el.querySelector("#fpager");
    if (!pg || !("IntersectionObserver" in window)) return;
    io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { moreClips(el, lib); io.disconnect(); requestAnimationFrame(watchMore); } },
      { root: null, rootMargin: "600px 0px" });
    io.observe(pg);
  };
  const SKU_LS = "vcb-footage-skus";
  const applySkuSnap = (snap) => {
    if (!snap?.rows?.length) return false;
    cov = { ...(cov || {}), rows: snap.rows, columns: cov.columns || [] };
    covRef = cov;
    summary = {
      ...(summary || {}),
      skus: Object.fromEntries(snap.rows.map((r) => [r.sku, r.clips || 0])),
      huyk: Number(snap.huyk || 0),
      outro: Number(snap.outro || 0),
      illus: Number(snap.illus || 0),
      cua_hang: Number(snap.cua_hang || summaryRef.cua_hang || 0),
      collected: Number(summaryRef.collected || 0),
    };
    summaryRef = summary;
    try {
      const raw = JSON.stringify(snap);
      if (localStorage.getItem(SKU_LS) !== raw) localStorage.setItem(SKU_LS, raw);
    } catch { /* quota */ }
    return true;
  };
  try { applySkuSnap(JSON.parse(localStorage.getItem(SKU_LS) || "null")); } catch { /* ignore */ }
  st._loading = !readyRows().length;
  paint();
  (async () => {
    const gen = ++navGen;
    let colFresh = false;   // kho sưu tầm vừa tải xong ở lượt này: không tải lại lần nữa (payload cả nghìn mục)
    if (st.collectOnly || isCollect() || isTeam()) {
      let had = false;
      try {
        const cached = JSON.parse(sessionStorage.getItem(`vcb-col-v2:${ctx.user?.id || ""}`) || "null");
        if (cached && ctx.user?.id) { applyCollection(cached); had = true; }
      } catch { /* cache hỏng thì tải lại */ }
      st._loading = !had;
      paint();
      try { await loadCollection(); colFresh = true; } catch { /* giữ bản vừa hiện */ }
      if (gen !== navGen) return;
      st._loading = false;
      paint();
      if (st.collectOnly) return;
      // Số liệu footage (nguồn, mã, dùng lại…) tải nền sau khi kho sưu tầm đã hiện, không chặn màn.
    }
    if (!colFresh && !readyRows().length) { st._loading = true; paint(); }
    const keep = (p, fallback) => p.catch(() => fallback);
    const bump = () => { if (gen === navGen) paint(); };
    const hasRows = () => !!(readyRows().length || Object.keys(summaryRef.skus || {}).length);
    keep(api.sourceStatus(), src).then((v) => { src = v; bump(); });
    if (!colFresh) {
      // Danh sách Kho sưu tầm (hàng nghìn mục) chỉ tải khi mở mục đó; ở đây chỉ cần hai con số trên thanh Kho.
      keep(api.collectionCounts(), colCounts).then((v) => { colCounts = v; bump(); });
    }
    keep(api.footageUsage(), usage).then((v) => { usage = v; bump(); });
    const pullSkus = async () => {
      for (let i = 0; i < 20; i++) {
        const snap = await keep(api.librarySkus(), null);
        if (applySkuSnap(snap)) { st._loading = false; bump(); return true; }
        if (hasRows()) { st._loading = false; bump(); return true; }
        if (!snap?.pending) break;
        await new Promise((r) => setTimeout(r, 400));
        if (gen !== navGen) return false;
      }
      return hasRows();
    };
    const sumP = keep(api.librarySummary(), summary).then((v) => {
      if (v?.skus && Object.keys(v.skus).length) { summary = v; summaryRef = v; }
      if (hasRows()) st._loading = false;
      bump();
    });
    await Promise.race([sumP, pullSkus(), new Promise((r) => setTimeout(r, 2500))]);
    if (gen !== navGen) return;
    if (hasRows()) st._loading = false;
    bump();
    Promise.all([sumP]).then(async () => {
      if (gen !== navGen) return;
      await fillView(colFresh);
      st._loading = false;
      bump();
    });
  })();
  let dragging = false;
  const drag = { ready: null, on: false, ids: [], ghost: null, row: null };
  const rowDrag = { ready: null, on: false, from: null, startOrder: [], hold: 0 };
  const clearRowDrag = () => {
    if (rowDrag.hold) clearTimeout(rowDrag.hold);
    rowDrag.hold = 0;
    rowDrag.ready = null;
    rowDrag.on = false;
    rowDrag.from?.classList.remove("step-dragging");
    rowDrag.from = null;
    rowDrag.startOrder = [];
    document.body.classList.remove("step-dragging");
  };
  const clearDrag = () => {
    drag.ready = null;
    drag.on = false;
    drag.ids = [];
    drag.row = null;
    drag.ghost?.remove();
    drag.ghost = null;
    document.body.classList.remove("clip-dragging");
    el.querySelectorAll(".drop-on,.cclip.dragging").forEach((x) => x.classList.remove("drop-on", "dragging"));
    setTimeout(() => { dragging = false; }, 0);
  };
  const dropOn = async (row, ids) => {
    if (!ids.length || !canSort()) return;
    const dest = existingStep(row);
    if (!dest) {
      toast("Thả vào một công đoạn đã có — không tạo mục mới", true);
      return;
    }
    const { step, idx, label } = dest;
    const bad = ids.some((id) => {
      const clip = lib.find((c) => c.id === id);
      return !clipOnBoard(clip);
    });
    if (bad) {
      st.boardErr = "Chỉ kéo clip của đúng mã và nguồn đang mở";
      paintList();
      return;
    }
    try {
      ids.forEach((id) => st.checked.delete(id));
      const n = await moveClips(ids, step, idx, label);
      if (n) toast(n > 1 ? `Đã chuyển ${n} clip → ${label}` : `Đã chuyển sang ${label}`);
    } catch { paintList(); }
  };
  const startDrag = (e) => {
    if (!drag.ready || drag.on) return;
    drag.on = true;
    dragging = true;
    drag.ids = drag.ready.ids;
    const pid = drag.ready.pointerId;
    const mark = new Set(drag.ids);
    el.querySelectorAll("[data-clip]").forEach((n) => { if (mark.has(n.dataset.clip)) n.classList.add("dragging"); });
    drag.ghost = document.createElement("div");
    drag.ghost.className = "cdrag-ghost";
    drag.ghost.textContent = drag.ids.length > 1 ? `${drag.ids.length} clip` : "1 clip";
    document.body.appendChild(drag.ghost);
    document.body.classList.add("clip-dragging");
    drag.ready = null;
    if (pid != null) {
      try { e.target?.setPointerCapture?.(pid); } catch { /* ignore */ }
    }
    moveGhost(e);
  };
  const moveGhost = (e) => {
    if (!drag.ghost) return;
    drag.ghost.style.left = `${e.clientX + 14}px`;
    drag.ghost.style.top = `${e.clientY + 14}px`;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest("section.fstep[data-drop-step]");
    if (drag.row && drag.row !== hit) drag.row.classList.remove("drop-on");
    const dest = existingStep(hit);
    if (dest) dest.el.classList.add("drop-on");
    drag.row = dest?.el || null;
  };
  const startRowDrag = (e) => {
    if (!rowDrag.ready || rowDrag.on) return;
    const sec = rowDrag.ready.el;
    if (!sec || sec.dataset.stepLocked) { clearRowDrag(); return; }
    rowDrag.on = true;
    dragging = true;
    rowDrag.from = sec;
    rowDrag.startOrder = stepLabelsFromDom();
    sec.classList.add("step-dragging");
    document.body.classList.add("step-dragging");
    const pid = rowDrag.ready.pointerId;
    rowDrag.ready = null;
    if (pid != null) {
      try { e.target?.setPointerCapture?.(pid); } catch { /* ignore */ }
    }
    placeRow(e.clientY);
  };
  const placeRow = (y) => {
    const list = el.querySelector(".fsteps");
    const from = rowDrag.from;
    if (!list || !from) return;
    const pane = paneScroll();
    if (pane) {
      const box = pane.getBoundingClientRect();
      if (y < box.top + 56) pane.scrollTop -= 22;
      else if (y > box.bottom - 56) pane.scrollTop += 22;
    }
    const items = [...list.querySelectorAll(":scope > section.fstep")].filter((s) => s !== from);
    let before = null;
    for (const item of items) {
      if (item.dataset.stepLocked) continue;
      const box = item.getBoundingClientRect();
      if (y < box.top + box.height / 2) {
        before = item;
        break;
      }
    }
    const locked = list.querySelector(":scope > section.fstep[data-step-locked]");
    if (locked && before === locked) before = locked.nextElementSibling === from ? from.nextElementSibling : locked.nextElementSibling;
    if (before && before !== from) list.insertBefore(from, before);
    else if (!before && list.lastElementChild !== from) list.appendChild(from);
    renumberSteps();
  };
  const onDown = (e) => {
    if (e.button) return;
    if (e.target.closest("[data-check], .fstep-act, input, select, textarea, form, [data-uncheck]")) return;
    const handle = e.target.closest("[data-step-handle]");
    if (handle) {
      const sec = handle.closest("section.fstep");
      if (!sec || sec.dataset.stepLocked || !canSort()) return;
      e.preventDefault();
      try { handle.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      rowDrag.ready = { el: sec, x: e.clientX, y: e.clientY, pointerId: e.pointerId, type: e.pointerType };
      if (rowDrag.hold) clearTimeout(rowDrag.hold);
      rowDrag.hold = setTimeout(() => startRowDrag(e), 80);
      return;
    }
    const card = e.target.closest("[data-clip]");
    if (!card || !canSort()) return;
    drag.ready = { ids: batchIds(card.dataset.clip), x: e.clientX, y: e.clientY, pointerId: e.pointerId, type: e.pointerType };
  };
  const onMove = (e) => {
    if (rowDrag.ready || rowDrag.on) {
      if (rowDrag.ready && !rowDrag.on) {
        const dx = e.clientX - rowDrag.ready.x;
        const dy = e.clientY - rowDrag.ready.y;
        if (dx * dx + dy * dy < 16) return;
        if (rowDrag.hold) { clearTimeout(rowDrag.hold); rowDrag.hold = 0; }
        startRowDrag(e);
      }
      if (!rowDrag.on) return;
      e.preventDefault();
      if (rowDrag._raf) return;
      rowDrag._e = e;
      rowDrag._raf = requestAnimationFrame(() => {
        rowDrag._raf = 0;
        if (rowDrag.on && rowDrag._e) placeRow(rowDrag._e.clientY);
      });
      return;
    }
    if (!drag.ready && !drag.on) return;
    if (drag.ready && !drag.on) {
      const dx = e.clientX - drag.ready.x;
      const dy = e.clientY - drag.ready.y;
      if (dx * dx + dy * dy < 36) return;
      if (drag.ready.type === "touch" && Math.abs(dy) >= Math.abs(dx)) {
        drag.ready = null;
        return;
      }
      startDrag(e);
    }
    if (!drag.on) return;
    e.preventDefault();
    if (drag._raf) return;
    drag._e = e;
    drag._raf = requestAnimationFrame(() => {
      drag._raf = 0;
      if (drag.on && drag._e) moveGhost(drag._e);
    });
  };
  const paneScroll = () => el.querySelector("#fmain") || scrollHost();
  const onWheel = (e) => {
    const strip = e.target.closest(".fstrip");
    if (!strip) return;
    const dx = e.deltaX;
    const dy = e.deltaY;
    const line = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 40 : 1;
    if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
      strip.scrollLeft += (dx || dy) * line;
      e.preventDefault();
      return;
    }
    const panes = [el.querySelector("#fmain"), scrollHost(), document.scrollingElement].filter(Boolean);
    const delta = dy * line;
    for (const pane of panes) {
      const max = pane.scrollHeight - pane.clientHeight;
      if (max <= 1) continue;
      const next = Math.max(0, Math.min(max, pane.scrollTop + delta));
      if (next === pane.scrollTop) continue;
      pane.scrollTop = next;
      e.preventDefault();
      return;
    }
  };
  const onUp = () => {
    if (rowDrag.ready || rowDrag.on) {
      const wasRow = rowDrag.on;
      const startOrder = rowDrag.startOrder.slice();
      clearRowDrag();
      setTimeout(() => { dragging = false; }, 0);
      if (wasRow) applyOrderFromDom(startOrder);
      return;
    }
    const row = drag.row;
    const ids = drag.ids;
    const was = drag.on;
    clearDrag();
    if (was) dropOn(row, ids);
  };
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove, { passive: false });
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  el.addEventListener("dragstart", (e) => e.preventDefault());
  el.addEventListener("submit", async (e) => {
    if (e.target.id === "col-edit-form") { e.preventDefault(); saveEdit(el.querySelector("[data-edit-save]")); return; }
    if (e.target.id === "tree-topic-form" || e.target.id === "tree-main-form" || e.target.id === "tree-rename-form"
      || e.target.id === `${PLACE}-new-topic` || e.target.id === `${PLACE}-new-main`) {
      e.preventDefault();
      const btn = e.submitter || e.target.querySelector("button[type=submit]");
      if (btn) btn.disabled = true;
      try {
        if (await tree.submit(e.target)) { st.folder = ""; st.folderEd = null; st.shown = 60; paint(); return; }
        if (await placeSubmit(st.placeEd, e.target, el, PLACE)) refillFolder();
      } catch (err) { toast(err.message, true); } finally { if (btn?.isConnected) btn.disabled = false; }
      return;
    }
    if (e.target.id === "col-links-form") {
      e.preventDefault();
      const text = e.target.querySelector("#col-links-text")?.value || "";
      // Bóc link trong chữ: dán nguyên đoạn chia sẻ từ app Douyin / Xiaohongshu (chữ Trung + link rút gọn) vẫn nhận đúng link
      const urls = [...new Set((text.match(/https?:\/\/[^\s"'<>，。！？、；：（）【】「」]+/gi) || [])
        .map((u) => u.replace(/[.,;:!?)\]}'"]+$/, "")))];
      if (!urls.length) { toast(text.trim() ? "Link phải bắt đầu bằng http:// hoặc https://" : "Dán ít nhất một link", true); return; }
      if (urls.length > 20) { toast("Mỗi lần thêm tối đa 20 link", true); return; }
      const f = folderById(st.folder);
      const place = f ? { family: f.family, plan_topic_id: f.plan_topic_id, main_topic_id: f.main_topic_id || "", folder_id: f.id }
        : { ...tree.target(), folder_id: "" };
      const btn = e.submitter || e.target.querySelector("button[type=submit]");
      if (btn) btn.disabled = true;
      try {
        const r = await api.collectionLinksAdd({ urls, ...place });
        const added = r.links || [];
        const skipped = r.skipped || [];
        st.linkEd = null;
        collectRef = { ...collectRef, clips: [...added, ...(collectRef.clips || []).filter((c) => !added.some((x) => x.id === c.id))] };
        paint();
        const skip = skipped.length ? ` · bỏ qua ${skipped.length} link (${skipped[0].reason})` : "";
        toast(added.length ? `Đã lưu ${added.length} link · máy đang đọc${skip}` : `Không lưu link nào${skip}`, !added.length);
      } catch (err) { toast(err.message, true); } finally { if (btn?.isConnected) btn.disabled = false; }
      return;
    }
    if (e.target.id === "col-names-form") {
      e.preventDefault();
      const job = upJob;
      if (!job) { closeNames(); return; }
      const titles = job.files.map((file, i) => nameAt(e.target, i) || stem(file.name));
      closeNames();
      uploadFiles(job.files, titles, job.place);
      return;
    }
    if (e.target.id === "col-folder-form") {
      e.preventDefault();
      const form = e.target;
      const btn = form.querySelector("button[type=submit]");
      try {
        {
          const name = form.querySelector("#col-folder-name")?.value.trim();
          const ed = st.folderEd;
          if (!name || !ed) return;
          if (btn) btn.disabled = true;
          if (ed.mode === "rename") {
            const { folder } = await api.collectionFolderRename(st.folder, name);
            collectRef = { ...collectRef, folders: (collectRef.folders || []).map((x) => (x.id === folder.id ? folder : x)) };
            toast("Đã đổi tên thư mục");
          } else {
            const { folder } = await api.collectionFolderCreate(st.folder ? { name, parent_id: st.folder } : { name, parent_id: "", ...tree.target() });
            collectRef = { ...collectRef, folders: [...(collectRef.folders || []).filter((x) => x.id !== folder.id), folder] };
            toast(`Đã tạo thư mục ${folder.name}`);
          }
          st.folderEd = null;
        }
        paint();
      } catch (err) { toast(err.message, true); } finally { if (btn?.isConnected) btn.disabled = false; }
      return;
    }
    if (e.target.id !== "f-step-form") return;
    e.preventDefault();
    commitComposer();
  });
  const fillContentItems = (topic) => {
    const items = (collectRef._ccItems || []).filter((c) => !topic || c.group === topic);
    const sel = el.querySelector("#cc-item");
    if (!sel) return;
    sel.innerHTML = items.length
      ? items.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")
      : `<option value="">Chủ đề chưa có content</option>`;
  };
  const paintContentPick = (clip, rows) => {
    const box = el.querySelector("#cc-pick");
    if (!box || collectRef._ccClip !== clip) return;
    const topicSel = box.querySelector("#cc-pick-topic");
    const addBtn = box.querySelector("[data-cc-pick]");
    if (topicSel) {
      topicSel.disabled = !rows.length;
      topicSel.innerHTML = rows.length
        ? rows.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")
        : `<option value="">Chưa có chủ đề content</option>`;
    }
    if (addBtn) addBtn.disabled = !rows.length;
    fillContentItems(rows[0]?.id || "");
    const itemSel = box.querySelector("#cc-item");
    if (itemSel) itemSel.disabled = !rows.length;
  };
  const openContentPick = (clip) => {
    collectRef._ccClip = clip;
    const cached = collectRef._ccTopics || [];
    el.querySelector("#cc-pick")?.remove();
    el.insertAdjacentHTML("beforeend", `<div id="cc-pick" class="cc-pick">
      <button type="button" class="cc-pick-scrim" data-cc-close aria-label="Đóng"></button>
      <div class="cc-pick-box">
        <h2>Thêm vào kho content</h2>
        <p class="muted small">${esc(String(clip.name || "").replace(/\.[^.]+$/, ""))}</p>
        <label>Chủ đề<select id="cc-pick-topic" class="in" ${cached.length ? "" : "disabled"}>${cached.length ? cached.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("") : `<option>Đang tải…</option>`}</select></label>
        <label>Content<select id="cc-item" class="in" ${cached.length ? "" : "disabled"}></select></label>
        <span class="cc-acts"><button class="btn" type="button" data-cc-close>Huỷ</button><button class="btn pri" type="button" data-cc-pick ${cached.length ? "" : "disabled"}>Thêm</button></span>
      </div>
    </div>`);
    if (cached.length) fillContentItems(cached[0].id);
    const seq = (collectRef._ccSeq = (collectRef._ccSeq || 0) + 1);
    pickContent().then((data) => {
      if (seq !== collectRef._ccSeq) return;
      collectRef._ccItems = data.items || [];
      collectRef._ccTopics = data.topics || [];
      paintContentPick(clip, collectRef._ccTopics);
    }).catch((err) => {
      if (seq !== collectRef._ccSeq) return;
      toast(err.message, true);
      if (!cached.length) el.querySelector("#cc-pick")?.remove();
    });
  };
  // Tải file vào Kho sưu tầm: chọn file → đặt tên từng file → tải lần lượt (place có thể kèm folder_id).
  let upJob = null;
  const stem = (n) => String(n || "").replace(/\.[^.]+$/, "");
  // Tên theo quy tắc Kho (kho-name.js): Đối tượng_LOẠI_Tên riêng_Năm_Mô tả — AI dựng video so Tên riêng với lời thoại.
  // File trên máy đã đặt đúng quy tắc thì tự điền; Đối tượng mặc định là thư mục gốc đang tải vào.
  const typeOpts = (sel, blank) => `<option value="">${blank}</option>${NAME_TYPES.map(([c, l]) => `<option value="${c}"${sel === c ? " selected" : ""}>${c} · ${l}</option>`).join("")}`;
  const openNames = (files, place) => {
    upJob = { files, place };
    el.querySelector("#col-names")?.remove();
    const trailNames = place.folder_id ? folderTrail(place.folder_id).map((x) => x.name) : [];
    const trail = trailNames.length ? pathText(trailNames) : "";
    const parsed = files.map((file) => parseName(stem(file.name)));
    const subject = parsed.find((x) => x.ok)?.subject || trailNames[0] || "";
    el.insertAdjacentHTML("beforeend", `<div id="col-names" class="cc-pick">
      <button type="button" class="cc-pick-scrim" data-names-close aria-label="Đóng"></button>
      <form id="col-names-form" class="cc-pick-box kho-names" autocomplete="off">
        <h2>Đặt tên ${files.length > 1 ? `${files.length} file` : "file"}</h2>
        <p class="cc-crumb small">${tree.crumbs()}${trail ? `<span class="muted">› ${esc(trail)}</span>` : ""}</p>
        ${NAME_HELP}
        <div class="kho-names-top">
          <label>Đối tượng<input class="in" data-nm-subject maxlength="60" value="${esc(subject)}" placeholder="Thương hiệu / người, vd Cartier"></label>
          ${files.length > 1 ? `<label>Loại cho mọi file<select class="in" data-nm-all>${typeOpts("", "— Giữ từng file —")}</select></label>` : ""}
        </div>
        <div class="kho-names-list">${files.map((file, i) => `<fieldset class="kho-name-row" data-nm-row="${i}">
          <legend class="muted small">${esc(file.name)}</legend>
          <div class="kho-name-grid">
            <select class="in" data-nm-type aria-label="Loại của ${esc(file.name)}">${typeOpts(parsed[i].type, "— Loại —")}</select>
            <input class="in" data-nm-entity maxlength="60" value="${esc(parsed[i].entity)}" placeholder="Tên riêng (vd Louis Cartier)" aria-label="Tên riêng">
            <input class="in" data-nm-year maxlength="12" value="${esc(parsed[i].year)}" placeholder="Năm" aria-label="Năm">
            <input class="in kho-name-desc" data-nm-desc maxlength="100" value="${esc(parsed[i].desc)}" placeholder="Mô tả ngắn" aria-label="Mô tả">
          </div>
          <p class="small kho-name-out" data-nm-out></p>
        </fieldset>`).join("")}</div>
        <span class="cc-acts"><button class="btn" type="button" data-names-close>Huỷ</button><button class="btn pri" type="submit">Tải lên</button></span>
      </form></div>`);
    paintNames();
    const first = el.querySelector(subject ? "[data-nm-type]" : "[data-nm-subject]");
    first?.focus();
  };
  const nameAt = (form, i) => {
    const row = form.querySelector(`[data-nm-row="${i}"]`);
    const v = (sel) => row?.querySelector(sel)?.value || "";
    return buildName({ subject: form.querySelector("[data-nm-subject]")?.value, type: v("[data-nm-type]"),
      entity: v("[data-nm-entity]"), year: v("[data-nm-year]"), desc: v("[data-nm-desc]") });
  };
  const paintNames = () => {
    const form = el.querySelector("#col-names-form");
    if (!form || !upJob) return;
    upJob.files.forEach((file, i) => {
      const out = form.querySelector(`[data-nm-row="${i}"] [data-nm-out]`);
      if (!out) return;
      const name = nameAt(form, i) || stem(file.name);
      const hint = nameHint(name);
      out.textContent = `Tên lưu: ${name}${hint.ok ? " ✓" : ` — ${hint.text}`}`;
      out.classList.toggle("warn", !hint.ok);
    });
  };
  const closeNames = () => { el.querySelector("#col-names")?.remove(); upJob = null; };
  const uploadFiles = async (files, titles, place) => {
    const stillName = (name, type) => type.startsWith("image/") || /\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(name);
    const soundName = (name, type) => type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(name);
    const locals = files.map((file, i) => ({
      id: `up_${Math.random().toString(36).slice(2, 10)}`,
      ...place,
      topic_id: "",
      library: "collected",
      name: file.name,
      title: titles[i],
      description_vi: titles[i],
      upload_kind: stillName(file.name, file.type || "") ? "image" : soundName(file.name, file.type || "") ? "audio" : "video",
      _local: true,
      _preview: URL.createObjectURL(file),
      file,
    }));
    collectRef = { ...collectRef, clips: [...locals, ...(collectRef.clips || [])] };
    paint();
    const paintPct = (id, pct, phase) => {
      const hit = (collectRef.clips || []).find((c) => c.id === id);
      if (hit) { hit._pct = pct; hit._phase = phase; }
      const card = el.querySelector(`[data-clip="${CSS.escape(id)}"]`);
      const lab = card?.querySelector("[data-pct-lab]");
      const bar = card?.querySelector("[data-pct]");
      if (lab) lab.textContent = phase === "save" ? "Đang lưu" : `${pct}%`;
      if (bar) bar.style.width = `${phase === "save" ? 100 : pct}%`;
    };
    let failed = 0;
    for (const local of locals) {
      try {
        const clip = await api.collectionUpload(local.file, place, ({ pct, phase }) => paintPct(local.id, pct, phase), local.title);
        if (!clip) throw new Error("Không nhận được file vừa tải");
        if (st.picked === local.id) st.picked = clip.id;
        collectRef = {
          ...collectRef,
          clips: [
            { ...clip, _preview: local._preview },
            ...(collectRef.clips || []).filter((c) => c.id !== local.id && c.id !== clip.id),
          ],
        };
        paint();
      } catch (err) {
        if ((collectRef.clips || []).some((c) => c.id === local.id)) URL.revokeObjectURL(local._preview);
        if (st.picked === local.id) st.picked = null;
        collectRef = { ...collectRef, clips: (collectRef.clips || []).filter((c) => c.id !== local.id) };
        paint();
        toast(err.message, true);
        failed += 1;
      }
    }
    if (!failed) toast(place.folder_id ? "Đã thêm vào thư mục" : "Đã thêm vào chủ đề");
  };
  const refillFolder = () => {
    const sel = el.querySelector(`#${PLACE}-folder`);
    const c = st.placeEd && khoClip(st.placeEd.id);
    if (!sel || !c) return;
    sel.innerHTML = folderOptions(st.placeEd);
    st.placeEd.folder = sel.value;
  };
  const showPrev = () => { const box = el.querySelector("#fprev"); if (box) box.innerHTML = preview(lib); };
  // ---------- menu ⋯ trên thẻ: vẽ ngoài lưới (position: fixed) để không bị thẻ cắt, đóng khi bấm ra ngoài / Esc / cuộn ----------
  const menuClose = (refocus = false) => {
    if (!st.menu) return;
    const id = st.menu;
    st.menu = null;
    el.querySelector(".kho-menu")?.remove();
    const btn = el.querySelector(`[data-card-menu="${CSS.escape(id)}"]`);
    btn?.setAttribute("aria-expanded", "false");
    if (refocus) btn?.focus();
  };
  const menuOpen = (btn) => {
    const c = khoClip(btn.dataset.cardMenu);
    if (!c) return;
    menuClose();
    st.menu = c.id;
    btn.setAttribute("aria-expanded", "true");
    const box = document.createElement("div");
    box.className = "kho-menu";
    box.setAttribute("role", "menu");
    box.setAttribute("aria-label", `Thao tác: ${fileTitle(c)}`);
    box.innerHTML = itemActions(c).map((a, i) => `${a.danger && i ? '<hr class="kho-menu-sep">' : ""}${actionHtml(a, true)}`).join("");
    box.style.visibility = "hidden";
    el.append(box);
    const r = btn.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, gap = 6, pad = 8;
    const left = Math.max(pad, Math.min(r.right - w, innerWidth - w - pad));
    const below = r.bottom + gap + h <= innerHeight - pad;
    box.style.left = `${left}px`;
    box.style.top = `${below ? r.bottom + gap : Math.max(pad, r.top - gap - h)}px`;
    box.style.visibility = "";
    box.querySelector("[role=menuitem]")?.focus();
  };
  // ---------- khung Sửa ----------
  const openEdit = (c, from = "card", place = false) => {
    menuClose();
    st.picked = c.id;
    st.edit = { id: c.id, from, vals: editVals(c) };
    st.placeEd = canPlaceClip(c) ? { id: c.id, ...editorFor(c, tree.s.fam), folder: c.folder_id || "" } : null;
    showPrev();
    const first = (place || !canRename(c)) ? el.querySelector(`#${PLACE}-fam`) : el.querySelector("#ed-title");
    first?.focus();
  };
  const editDirty = () => {
    const c = st.edit && khoClip(st.edit.id);
    if (!c) return false;
    const a = st.edit.vals, b = editVals(c);
    if (Object.keys(b).some((k) => (typeof b[k] === "string" ? String(a[k]).trim() !== b[k].trim() : !!a[k] !== b[k]))) return true;
    if (!st.placeEd) return false;
    try { return placeChanged(c, placeValue(st.placeEd)) || (canFolder(c) && (st.placeEd.folder || "") !== (c.folder_id || "")); }
    catch { return true; }
  };
  /** Bỏ khung Sửa: mở từ khung chi tiết thì quay lại chi tiết, mở từ thẻ thì đóng hẳn. */
  const closeEdit = () => {
    const back = st.edit?.from === "drawer";
    st.edit = null; st.placeEd = null;
    if (!back) { st.picked = null; el.querySelector("#fprev").innerHTML = ""; return; }
    showPrev();
  };
  const saveEdit = async (btn) => {
    const ed = st.edit, c = ed && khoClip(ed.id);
    if (!c) return;
    const v = ed.vals, body = {};
    let moved = false, pv = null;
    try {
      if (canRename(c)) {
        const title = String(v.title).trim(), note = String(v.note).trim();
        if (!title) { el.querySelector("#ed-title")?.focus(); throw new Error(isLink(c) ? "Nhập tên link" : "Nhập tên file"); }
        if (title !== fileTitle(c)) body.title = title;
        if (note !== (c.note || "")) body.note = note;
        if (isLink(c)) {
          const url = String(v.url).trim(), summary = String(v.summary).trim();
          if (!isHttp(url)) { el.querySelector("#ed-url")?.focus(); throw new Error("Link gốc phải bắt đầu bằng http:// hoặc https://"); }
          if (url !== (c.url || "")) body.url = url;
          if (summary !== (c.summary || "").trim()) body.summary = summary;
        } else {
          const src = String(v.source_url).trim();
          if (src && !isHttp(src)) { el.querySelector("#ed-source")?.focus(); throw new Error("Trang nguồn phải bắt đầu bằng http:// hoặc https://"); }
          if (src !== (c.source_url || "")) body.source_url = src;
          if (!!v.copyright !== !!c.copyright) body.copyright = !!v.copyright;
        }
      }
      if (canPlaceClip(c) && st.placeEd) {
        pv = placeValue(st.placeEd);
        const folder = canFolder(c) ? (st.placeEd.folder || "") : null;
        moved = placeChanged(c, pv);
        if (moved) Object.assign(body, pv);
        if (folder !== null && (moved || folder !== (c.folder_id || ""))) body.folder_id = folder;
      }
    } catch (err) { toast(err.message, true); return; }
    if (!Object.keys(body).length) { closeEdit(); toast("Không có gì thay đổi"); return; }
    if (btn) btn.disabled = true;
    try {
      const { clip } = await api.collectionUpdate(c.id, body);
      const fromCard = ed.from !== "drawer";
      st.edit = null; st.placeEd = null;
      toast(body.url ? "Đã lưu · máy đang đọc lại link mới" : moved ? "Đã lưu và chuyển chỗ xếp" : "Đã lưu thay đổi");
      patchCollection((arr) => arr.map((x) => (x.id === clip.id ? { ...x, ...clip } : x)));
      if (moved && (!isTeam() || c.place === "team")) { tree.goTo(pv); st.teamPath = []; st.shown = 60; }
      if (isCollect() && "folder_id" in body) { st.folder = body.folder_id || ""; st.folderEd = null; }
      if (fromCard) st.picked = null;
      paint();
    } catch (err) { toast(err.message, true); if (btn?.isConnected) btn.disabled = false; }
  };
  el.addEventListener("change", async (e) => {
    if (e.target.id === "cc-pick-topic") { fillContentItems(e.target.value); return; }
    if (placeChange(st.placeEd, e.target, el, PLACE)) { refillFolder(); return; }
    if (e.target.id === `${PLACE}-folder` && st.placeEd) { st.placeEd.folder = e.target.value; return; }
    if (e.target.id === "col-file") {
      const files = [...e.target.files];
      e.target.value = "";
      if (!tree.canAdd() || !files.length) return;
      const f = folderById(st.folder);
      const place = f ? { family: f.family, plan_topic_id: f.plan_topic_id, main_topic_id: f.main_topic_id || "", folder_id: f.id }
        : { ...tree.target(), folder_id: "" };
      openNames(files, place);
      return;
    }
    if (e.target.id === "f-letter") {
      st.letter = e.target.value;
      paintSkuBrowse();
      return;
    }
    if (e.target.id === "f-person") { st.watchUser = e.target.value; st.folder = ""; st.folderEd = null; st.shown = 60; paint(); return; }
    if (e.target.id === "f-team") {
      st.watchTeam = e.target.value;
      if (st.watchUser && !peopleInScope().some((p) => p.id === st.watchUser)) st.watchUser = "";
      st.group = ""; st.folder = ""; st.teamPath = []; st.folderEd = null;
      st.shown = 60;
      paint();
      return;
    }
    if (e.target.id !== "f-cat") return;
    st.cat = e.target.value;
    if (st.sku && !skuRows(lib, covRef).some((r) => r.key === st.sku)) st.sku = "";
    paint();
  });
  el.addEventListener("change", (e) => {
    if (e.target.id !== "hook-file") return;
    const files = e.target.files;
    hookFiles(files, paint).catch(() => {});
    e.target.value = "";
  });
  el.addEventListener("submit", (e) => {
    if (!e.target.closest?.(".kho-hook-form")) return;
    e.preventDefault();
    hookClick({ target: e.target.querySelector("[data-hook-add]") || e.target }, paint).catch(() => {});
  });
  el.addEventListener("input", (e) => {
    if (e.target.closest?.("#col-names-form")) {
      if (e.target.matches("[data-nm-all]") && e.target.value) {
        e.target.form.querySelectorAll("[data-nm-type]").forEach((sel) => { sel.value = e.target.value; });
      }
      paintNames();
      return;
    }
    if (e.target.closest?.("#col-edit-form") && st.edit) {
      const f = e.target;
      if (!f.name) return;
      st.edit.vals[f.name] = f.type === "checkbox" ? f.checked : f.value;
      if (f.name === "title") {
        const out = el.querySelector("#ed-title-hint");
        const hint = nameHint(f.value);
        if (out) { out.textContent = hint.text; out.classList.toggle("warn", !hint.ok); }
      }
      if (f.name === "url") {
        const out = el.querySelector("#ed-url-hint");
        const moved = f.value.trim() !== (khoClip(st.edit.id)?.url || "");
        if (out) {
          out.textContent = moved ? "Lưu xong máy đọc lại link mới từ đầu; nội dung và video của link cũ bị bỏ." : "Đổi link thì máy đọc lại từ đầu.";
          out.className = moved ? "kho-field-warn" : "muted";
        }
      }
      return;
    }
    if (e.target.id === "f-step-name" && st.composer) {
      st.composer = { ...st.composer, name: e.target.value, err: "" };
      return;
    }
    if (e.target.id !== "f-q") return;
    st.q = e.target.value;
    st.shown = PAGE;
    if (!isCollect() && st.lib === "product" && !st.origin) paintSkuBrowse();
    else {
      el.querySelector("#fgrid").innerHTML = grid(lib);
      el.querySelector("#fmain").scrollTop = 0;
      watchMore();
    }
  });
  // Tải trước khi chuột DỪNG trên một mục: rê dọc danh sách không gửi lệnh nào (trước đây mỗi mã đi qua là một lệnh, làm nghẽn server).
  const HOVER_MS = 180;
  let hoverAt = null, hoverTimer = 0;
  const hoverStop = () => { clearTimeout(hoverTimer); hoverAt = null; };
  el.addEventListener("pointerover", (e) => {
    const at = e.target.closest("[data-sku], [data-lib], [data-kho]");
    if (at === hoverAt) return;
    hoverStop();
    if (!at) return;
    hoverAt = at;
    hoverTimer = setTimeout(() => {
      const { sku, lib: libk, kho } = at.dataset;
      if (sku) pull(`sku:${sku}`, { sku }).catch(() => {});
      else if (libk === "huyk" || libk === "outro" || libk === "illus") pull(libk, { library: libk }).catch(() => {});
      else if (kho === "collect" || kho === "team") visitCollection().catch(() => {});
    }, HOVER_MS);
  });
  el.addEventListener("pointerleave", hoverStop);
  el.addEventListener("click", async (e) => {
    if (dragging || drag.on || rowDrag.on) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.target.closest("[data-step-handle]")) { e.preventDefault(); return; }
    const box = e.target.closest("[data-check]");
    if (box) {
      e.preventDefault();
      e.stopPropagation();
      toggleTick(box.dataset.check, e);
      syncTicks();
      return;
    }
    if (st.menu && !e.target.closest(".kho-menu") && !e.target.closest("[data-card-menu]")) menuClose();
    if (e.target.closest(".kho-menu a")) { setTimeout(() => menuClose(), 0); return; }
    if (e.target.closest("a[data-ext]")) return;           // Mở link: trình duyệt mở tab mới, không mở khung xem
    if (st.kho === "hook" && e.target.closest("[data-hook-play], [data-hook-close], [data-hook-add], [data-hook-id]")) {
      const handled = await hookClick(e, paint);
      if (handled) return;
    }
    const t = e.target.closest("button, [data-clip], [data-close]");
    if (!t) return;
    // mục trong menu ⋯: đóng menu rồi làm như nút thường (riêng Xoá lần đầu chỉ hỏi lại, menu còn mở)
    if (t.closest(".kho-menu") && !(t.dataset.colDel && t.dataset.armed !== "1")) menuClose();
    if (t.dataset.cardMenu) { if (st.menu === t.dataset.cardMenu) menuClose(); else menuOpen(t); return; }
    if (t.dataset.edit) {
      const c = khoClip(t.dataset.edit);
      if (c) openEdit(c, t.dataset.editFrom || (t.closest(".drawer") ? "drawer" : "card"), !!t.dataset.editPlace);
      return;
    }
    if (t.hasAttribute("data-edit-cancel")) { closeEdit(); return; }
    if (t.hasAttribute("data-edit-save")) { await saveEdit(t); return; }
    if (t.hasAttribute("data-uncheck")) { clearTicks(); paint(); return; }
    if (t.dataset.checkRow !== undefined) {
      const row = t.closest("[data-drop-step]");
      const ids = [...(row?.querySelectorAll("[data-clip]") || [])].map((n) => n.dataset.clip);
      const allOn = ids.length && ids.every((id) => st.checked.has(id));
      ids.forEach((id) => (allOn ? st.checked.delete(id) : st.checked.add(id)));
      if (ids.length) st.lastTick = ids[ids.length - 1];
      paint();
      return;
    }
    if (t.dataset.kho) {
      const tab = t.dataset.kho;
      if (st.collectOnly && (tab === "footage" || tab === "shop")) return;
      if (tab === khoTab()) return;
      const next = tab === "shop" ? "footage" : tab;
      go(() => {
        st.kho = next;
        st.lib = tab === "shop" ? "cua_hang" : "product";
        st.folder = ""; st.teamPath = []; st.folderEd = null; st.linkEd = null;
        st.sku = ""; st.origin = ""; st.group = ""; st.cat = ""; st.letter = ""; st.step = ""; st.q = ""; st.shown = 60;
        clearTicks();
      });
      if (next === "hook") loadHook().then(paint).catch(() => {});
      if (next === "footage") api.librarySkus().then((snap) => { if (applySkuSnap(snap)) paint(); }).catch(() => {});
      return;
    }
    if (st.kho === "hook") {
      const handled = await hookClick(e, paint);
      if (handled) return;
    }
    if (t.dataset.lib) {
      go(() => {
        st.lib = t.dataset.lib; st.sku = ""; st.origin = ""; st.group = st.lib === "outro" ? "huyk" : "";
        st.cat = ""; st.letter = ""; st.step = ""; st.q = ""; st.shown = 60; clearTicks();
      });
      return;
    }
    if (t.hasAttribute("data-back-origin")) {
      go(() => {
        st.origin = ""; st.step = ""; st.shown = 60; st.composer = null; st.boardErr = "";
        clearTicks();
      });
      return;
    }
    if (t.dataset.origin !== undefined) {
      go(() => { st.origin = t.dataset.origin; st.step = ""; st.group = ""; st.shown = 60; clearTicks(); });
      return;
    }
    if (t.dataset.stripMore !== undefined) {
      st.expand.add(t.dataset.stripMore);
      paintList();
      return;
    }
    if (t.dataset.shoot !== undefined) {
      st.shoot = t.dataset.shoot || "all";
      clearTicks();
      paint();
      return;
    }
    if (t.hasAttribute("data-still")) { st.hideStill = !st.hideStill; paint(); return; }
    if (t.hasAttribute("data-step-save")) {
      await saveCraftBoard();
      return;
    }
    if (t.hasAttribute("data-step-add")) {
      if (st.composer?.kind === "add") {
        commitComposer();
        return;
      }
      st.composer = { kind: "add", name: "" };
      st.boardErr = "";
      paint();
      el.querySelector("#f-step-name")?.focus();
      return;
    }
    if (t.hasAttribute("data-step-cancel")) {
      st.composer = null;
      paint();
      return;
    }
    if (t.dataset.stepEdit !== undefined) {
      st.composer = { kind: "edit", idx: Number(t.dataset.stepIdx), label: t.dataset.stepEdit, name: t.dataset.stepEdit };
      st.boardErr = "";
      paint();
      return;
    }
    if (t.dataset.stepDel !== undefined) {
      if (t.dataset.stepDel === "Chưa xếp") return;
      st.composer = { kind: "del", idx: Number(t.dataset.stepIdx), label: t.dataset.stepDel, n: st.shootNow ? dayStepClips(t.dataset.stepDel).length : 0 };
      st.boardErr = "";
      paint();
      return;
    }
    if (t.dataset.stepClipsDel !== undefined) {
      const label = t.dataset.stepClipsDel;
      const picked = folderClips(Number(t.dataset.stepIdx), label).filter((c) => st.checked.has(c.id));
      if (!picked.length) return;
      if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = `Chắc chắn xóa ${picked.length} clip?`; return; }
      t.disabled = true;
      t.textContent = "Đang xóa…";
      await removeFromKho(picked);
      return;
    }
    if (t.dataset.stepDelOk !== undefined) {
      const label = t.dataset.stepDelOk;
      const idx = Number(t.dataset.stepIdx);
      if (label === "Chưa xếp") return;
      if (st.shootNow) {                          // đang xem một ngày: chỉ xóa công đoạn của ngày đó, không đưa về Chưa xếp
        t.disabled = true;
        t.textContent = "Đang xóa…";
        st.composer = null;
        await removeFromKho(dayStepClips(label), label);
        return;
      }
      for (const c of folderClips(idx, label)) {
        c.craft_step = "__unsorted";
        c.step_label = "Chưa xếp";
        c.step_index = 999;
      }
      extraFolders = extraFolders.filter((f) => !(Number(f.idx) === idx && f.label === label));
      if (st.sku && st.origin) folderMemo.set(boardKey(), extraFolders.slice());
      st.composer = null;
      markDirty();
      paint();
      return;
    }
    if (t.dataset.backSkus) { go(() => { st.sku = ""; st.step = ""; st.origin = ""; st.shown = 60; clearTicks(); }); return; }
    if (t.dataset.sku !== undefined) { go(() => { st.sku = t.dataset.sku; st.origin = ""; st.step = ""; st.shown = 60; clearTicks(); }); return; }
    if (t.dataset.step !== undefined) { st.step = st.step === t.dataset.step ? "" : t.dataset.step; st.shown = 60; paint(); return; }
    if (isCollect() || isTeam()) {
      const at = () => `${tree.s.fam}|${tree.s.topic}|${tree.s.main}`;
      const before = at();
      if (tree.act(t)) {
        if (at() !== before) { st.folder = ""; st.teamPath = []; st.folderEd = null; }
        st.shown = 60;
        paint();
        return;
      }
    }
    if (t.dataset.folderGo !== undefined) { st.folder = t.dataset.folderGo; st.folderEd = null; st.shown = 60; paint(); return; }
    if (t.dataset.teamGo !== undefined) { st.teamPath = [...st.teamPath, t.dataset.teamGo]; st.shown = 60; paint(); return; }
    if (t.dataset.teamPath !== undefined) { st.teamPath = st.teamPath.slice(0, Number(t.dataset.teamPath) || 0); st.shown = 60; paint(); return; }
    if (t.hasAttribute("data-folder-new") || t.hasAttribute("data-folder-rename")) {
      const f = folderById(st.folder);
      st.folderEd = t.hasAttribute("data-folder-new") ? { mode: "new", name: "" } : f ? { mode: "rename", name: f.name } : null;
      paint();
      const box = el.querySelector("#col-folder-name");
      box?.focus();
      box?.select();
      return;
    }
    if (t.hasAttribute("data-folder-cancel")) { st.folderEd = null; paint(); return; }
    if (t.hasAttribute("data-folder-del")) {
      const f = folderById(st.folder);
      if (!f) return;
      if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = `Xoá “${f.name}”?`; return; }
      try {
        await api.collectionFolderDelete(f.id);
        st.folder = f.parent_id || "";
        st.folderEd = null;
        toast("Đã xoá thư mục");
        patchCollection(undefined, (arr) => arr.filter((x) => x.id !== f.id));
        paint();
      } catch (err) { toast(err.message, true); t.dataset.armed = ""; t.textContent = "Xoá thư mục"; }
      return;
    }
    if (t.hasAttribute("data-names-close")) { closeNames(); return; }
    if (t.hasAttribute("data-link-new")) {
      if (!tree.canAdd()) { toast("Chọn tuyến và chủ đề trước khi thêm link", true); return; }
      st.linkEd = { text: "" };
      paint();
      el.querySelector("#col-links-text")?.focus();
      return;
    }
    if (t.hasAttribute("data-links-close")) { st.linkEd = null; el.querySelector("#col-links")?.remove(); return; }
    if (t.dataset.linkRead) {
      t.disabled = true;
      try {
        const { clip } = await api.collectionLinkRead(t.dataset.linkRead);
        const swap = (arr) => (arr || []).map((x) => (x.id === clip.id ? { ...x, ...clip } : x));
        collectRef = { ...collectRef, clips: swap(collectRef.clips), teamClips: swap(collectRef.teamClips), pending: swap(collectRef.pending) };
        toast("Đang đọc lại link");
        paintList();
        if (st.picked === clip.id && !st.placeEd && !st.edit) showPrev();
      } catch (err) { toast(err.message, true); if (t.isConnected) t.disabled = false; }
      return;
    }
    if (t.dataset.group !== undefined) { st.group = t.dataset.group; st.shown = 60; paint(); return; }
    if (t.dataset.colDel) {
      if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = t.classList.contains("kho-mi") ? "Bấm lần nữa để xoá" : "Xoá?"; return; }
      try {
        await api.collectionDelete(t.dataset.colDel);
        toast("Đã xoá");
        if (st.picked === t.dataset.colDel) { st.picked = null; st.placeEd = null; st.edit = null; }
        patchCollection((arr) => arr.filter((x) => x.id !== t.dataset.colDel));
        paint();
      }
      catch (err) { toast(err.message, true); }
      return;
    }
    if (t.dataset.ccWrite) {
      const c = (collectRef.clips || []).find((x) => x.id === t.dataset.ccWrite);
      if (!c) return;
      try {
        sessionStorage.setItem("vcb-cc-draft", JSON.stringify({
          clip: { id: c.id, name: c.name, thumb: c.thumb || "", proxy: c.proxy || "", upload_kind: c.upload_kind || "video" },
        }));
      } catch { /* quota */ }
      location.hash = "#/content";
      return;
    }
    if (t.dataset.ccAdd) {
      const c = (collectRef.clips || []).find((x) => x.id === t.dataset.ccAdd);
      if (c) openContentPick(c);
      return;
    }
    if (t.dataset.ccPick) {
      const box = el.querySelector("#cc-pick");
      const item = box?.querySelector("#cc-item")?.value;
      const clip = collectRef._ccClip;
      if (!item || !clip) { toast("Chọn một content", true); return; }
      try {
        await api.contentCollectClip(item, { id: clip.id, name: clip.name, thumb: clip.thumb || "", proxy: clip.proxy || "", upload_kind: clip.upload_kind || "video" });
        box?.remove();
        collectRef._ccClip = null;
        toast("Đã thêm video vào content");
      } catch (err) { toast(err.message, true); }
      return;
    }
    if (t.hasAttribute("data-cc-close")) { el.querySelector("#cc-pick")?.remove(); return; }
    if (t.dataset.colSend) {
      try { await api.collectionSubmit(t.dataset.colSend); toast("Đã gửi leader duyệt"); await loadCollection(); paint(); }
      catch (err) { toast(err.message, true); }
      return;
    }
    if (t.dataset.teamOk) {
      try { await api.collectionApprove(t.dataset.teamOk); toast("Đã duyệt vào kho team"); await loadCollection(); paint(); }
      catch (err) { toast(err.message, true); }
      return;
    }
    if (t.dataset.teamNo) { st.rejectId = t.dataset.teamNo; paint(); el.querySelector("#team-reason")?.focus(); return; }
    if (t.id === "team-no-ok") {
      const reason = el.querySelector("#team-reason")?.value.trim();
      if (!reason) { toast("Nhập lý do từ chối", true); return; }
      try { await api.collectionReject(t.dataset.id, reason); st.rejectId = ""; toast("Đã từ chối, video về kho sưu tầm"); await loadCollection(); paint(); }
      catch (err) { toast(err.message, true); }
      return;
    }
    if (t.dataset.clip) {
      if (dragging) return;
      if (canSort() && (e.metaKey || e.ctrlKey || e.shiftKey)) { toggleTick(t.dataset.clip, e); syncTicks(); return; }
      if (st.placeEd?.id !== t.dataset.clip) st.placeEd = null;
      if (st.edit?.id !== t.dataset.clip) st.edit = null;
      st.picked = t.dataset.clip;
      el.querySelector("#fprev").innerHTML = preview(lib);
      return;
    }
    if (t.hasAttribute("data-close")) {
      if (st.edit && editDirty() && t.classList.contains("scrim")) { toast("Còn thay đổi chưa lưu: bấm Lưu thay đổi, hoặc Huỷ để bỏ", true); return; }
      st.picked = null; st.placeEd = null; st.edit = null; el.querySelector("#fprev").innerHTML = ""; return;
    }
    if (t.id === "col-add") {
      if (!tree.canAdd()) { toast("Chọn tuyến và chủ đề trước khi thêm ảnh / video", true); return; }
      el.querySelector("#col-file")?.click();
      return;
    }
    if (t.id === "src-scan") {
      const tg = scanTarget(lib, src);
      try { src = { ...src, ...(await api.sourceScan(tg.only || "", tg.folder || "")) }; wasBusy = true; paint(); toast(`Đang quét ${tg.label}`); } catch (err) { toast(err.message, true); }
    }
    if (t.id === "src-cancel") {
      try { src = { ...src, ...(await api.sourceScanCancel()) }; paint(); toast("Đang dừng quét · clip đã quét xong vẫn giữ lại"); } catch (err) { toast(err.message, true); }
    }
  });
  let wasBusy = src.state === "scanning";
  let lastReload = Date.now();
  const reloadLib = async () => {
    pools.clear();
    pulling.clear();
    poolClearAll();
    await fillView();
    [cov, usage, summary] = await Promise.all([
      api.coverage().catch(() => cov),
      api.footageUsage().catch(() => usage),
      api.librarySummary().catch(() => summary),
    ]);
    lastReload = Date.now();
    paint();
  };
  let tick = 0;
  let linkPoll = false;
  // Chỉ hỏi các link đang đọc, không tải lại cả danh sách kho (hơn 10 MB). Giãn dần 5 giây → 5 phút khi không link
  // nào đổi trạng thái, có thay đổi thì quay về 5 giây.
  const LINK_WAIT_MIN = 5000, LINK_WAIT_MAX = 300000;
  let linkWait = LINK_WAIT_MIN, linkNext = 0, linkSeen = "";
  const refreshReading = async () => {
    const ids = [...new Set([...(collectRef.clips || []), ...(collectRef.teamClips || []), ...(collectRef.pending || [])]
      .filter((c) => linkReading(c) && !c._local).map((c) => c.id))].slice(0, 100);
    if (!ids.length) return;
    const got = new Map((await api.collectionLinkStates(ids)).clips.map((c) => [c.id, c]));
    const asked = new Set(ids);                 // hỏi mà không thấy: link đã bị xoá
    const swap = (arr) => (arr || []).filter((c) => !asked.has(c.id) || got.has(c.id)).map((c) => (got.has(c.id) ? { ...c, ...got.get(c.id) } : c));
    collectRef = { ...collectRef, clips: swap(collectRef.clips), teamClips: swap(collectRef.teamClips), pending: swap(collectRef.pending) };
    pools.set("collected", collectRef.clips.filter((c) => !isLink(c) || c.media_ready));
  };
  const pollLinks = async () => {             // link đang đọc ở nền: làm mới danh sách tới khi đọc xong
    linkPoll = true;
    const was = khoClip(st.picked);
    try {
      await refreshReading();
      if (!isCollect() && !isTeam()) return;
      paintList();
      const now = khoClip(st.picked);
      if (was && now && isLink(now) && !st.placeEd && !st.edit && (was.read_state !== now.read_state || was.read_at !== now.read_at)) {
        el.querySelector("#fprev").innerHTML = preview(lib);
      }
    } catch { /* lần sau thử lại */ } finally { linkPoll = false; }
  };
  const timer = setInterval(async () => {
    if (document.hidden || !el.getClientRects().length) return;      // không ai xem trang này: không hỏi server
    tick += 1;
    if ((isCollect() || isTeam()) && !linkPoll) {
      const reading = [...(collectRef.clips || []), ...(collectRef.teamClips || []), ...(collectRef.pending || [])]
        .filter(linkReading).map((c) => `${c.id}:${c.read_state}`).join();
      if (reading !== linkSeen) { linkSeen = reading; linkWait = LINK_WAIT_MIN; linkNext = Date.now() + linkWait; }
      if (reading && Date.now() >= linkNext) {
        linkWait = Math.min(linkWait * 2, LINK_WAIT_MAX);
        pollLinks().finally(() => { linkNext = Date.now() + linkWait; });
      }
    }
    if (src.state !== "scanning" && !wasBusy && tick % 4) return;
    if (src.state === "scanning") wasBusy = true;
    src = await api.sourceStatus().catch(() => src);
    const b = el.querySelector("#src-scan");
    if (b && src.state === "scanning") { b.disabled = true; b.textContent = scanLabel(lib, src); }
    if (src.state === "scanning" && Date.now() - lastReload > 45000 && !st.picked && !st.composer) await reloadLib();
    if (wasBusy && src.state !== "scanning") { await reloadLib(); toast(src.state === "cancelled" ? `Đã hủy quét · giữ ${src.clips} clip` : `Đã quét xong · ${src.clips} clip`); }
    wasBusy = src.state === "scanning";
  }, 2500);
  const onKey = (e) => {
    if (!el.getClientRects().length) return;
    if (st.menu && e.target.closest?.(".kho-menu")) {           // menu ⋯: mũi tên lên / xuống, Tab đóng
      const items = [...el.querySelectorAll(".kho-menu [role=menuitem]")];
      const i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
        return;
      }
      if (e.key === "Home" || e.key === "End") { e.preventDefault(); items[e.key === "Home" ? 0 : items.length - 1]?.focus(); return; }
      if (e.key === "Tab") { menuClose(); return; }
    }
    if (e.key !== "Escape") return;
    if (st.menu) { e.preventDefault(); menuClose(true); return; }
    if ((isCollect() || isTeam()) && tree.escape()) { e.preventDefault(); paint(); return; }
    if (st.edit) { e.preventDefault(); if (editDirty()) { toast("Còn thay đổi chưa lưu: bấm Lưu thay đổi, hoặc Huỷ để bỏ", true); return; } closeEdit(); return; }
    if (el.querySelector("#col-names")) { e.preventDefault(); closeNames(); return; }
    if (st.linkEd) { e.preventDefault(); st.linkEd = null; el.querySelector("#col-links")?.remove(); return; }
    if (st.folderEd) { e.preventDefault(); st.folderEd = null; paint(); return; }
    if (st.composer) { e.preventDefault(); st.composer = null; paint(); return; }
    if (st.picked) { st.picked = null; st.placeEd = null; el.querySelector("#fprev").innerHTML = ""; }
  };
  document.addEventListener("keydown", onKey);
  const onAway = (e) => { if (st.menu && !e.target?.closest?.(".kho-menu")) menuClose(); };   // cuộn / đổi cỡ: menu không bám theo nút
  el.addEventListener("scroll", onAway, true);
  window.addEventListener("resize", onAway);
  ctx.setCleanup(() => {
    io?.disconnect();
    clearInterval(timer);
    document.removeEventListener("keydown", onKey);
    el.removeEventListener("scroll", onAway, true);
    window.removeEventListener("resize", onAway);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    el.removeEventListener("wheel", onWheel);
    clearDrag();
  });
}
