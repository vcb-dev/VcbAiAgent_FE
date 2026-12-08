// Kho footage theo mã SP: chọn SKU rồi xếp công đoạn của đúng mã đó (không gộp mọi mã chung một cột).
import { api, esc, media, thumbImg, toast } from "./admin-api.js";

const st = { kho: "footage", collectOnly: false, roleAdmin: false, watchUser: "", watchTeam: "", lib: "product", cat: "", sku: "", origin: "", step: "", group: "", q: "", letter: "", shown: 60, picked: null,
  hideStill: false, composer: null, boardErr: "", checked: new Set(), lastTick: "", expand: new Set(),
  dirty: false, saving: false };
const clearTicks = () => { st.checked = new Set(); st.lastTick = ""; };
const batchIds = (id) => {
  if (!st.checked.size) return [id];
  const ids = [...st.checked];
  if (id && !st.checked.has(id)) ids.push(id);
  return ids;
};
const LIBS = { product: "Sản phẩm", huyk: "HuyK", illus: "Minh hoạ AI", outro: "Outro" };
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
let collectRef = { topics: [], clips: [], teamClips: [], pending: [], people: [], viewer: { id: "", team: "", leader: false, admin: false, name: "" } };
const isAdminKho = () => st.roleAdmin || !!(collectRef.viewer || {}).admin;
const peopleInScope = () => {
  const people = collectRef.people || [];
  return st.watchTeam ? people.filter((p) => p.team === st.watchTeam) : people;
};
const inAdminScope = (c) => {
  if (!isAdminKho()) return true;
  if (st.watchUser) return clipOfPerson(c, st.watchUser);
  if (!st.watchTeam) return true;
  if (c.team === st.watchTeam) return true;
  return peopleInScope().some((p) => clipOfPerson(c, p.id));
};
const personById = (id) => (collectRef.people || []).find((p) => p.id === id);
const sameVi = (a, b) => String(a || "").localeCompare(String(b || ""), "vi", { sensitivity: "accent" }) === 0;
const clipOfPerson = (c, id) => {
  if (!id) return true;
  if (c.owner_id && String(c.owner_id) === id) return true;
  const person = personById(id);
  return !!(person && c.owner && sameVi(c.owner, person.name));
};
const topicOfPerson = (t, id) => {
  if (!id) return true;
  if (t.owner_id && String(t.owner_id) === id) return true;
  const person = personById(id);
  if (person && t.user && sameVi(t.user, person.name)) return true;
  return (collectRef.clips || []).some((c) => c.topic_id === t.id && clipOfPerson(c, id));
};
const watchingSelf = () => !isAdminKho() || st.watchUser === (collectRef.viewer || {}).id;
const isCollect = () => st.kho === "collect";
const isTeam = () => st.kho === "team";
const collectKey = (c) => String(c.folder || c.step_label || "Chung").trim() || "Chung";
let extraFolders = [];
const SKU_KIND = { N: "nhan", L: "lac_tay", B: "bong_tai", K: "day_chuyen", D: "day_chuyen", O: "bong_tai" };
const skuKind = (sku) => SKU_KIND[String(sku || "").trim().charAt(0).toUpperCase()] || "khac";
const skuLetter = (sku) => {
  const ch = String(sku || "").trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : "#";
};
const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const readyRows = () => (covRef.rows || []).filter((r) => (r.clips || 0) > 0 || (r.sku && r.ready));
const libOf = (c) => (c.library === "huyk" ? "huyk" : c.library === "outro" ? "outro" : c.library === "illus" ? "illus" : "product");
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
const gkey = (c) => (c.library === "illus" ? `topic:${c.topic || ""}` : c.huyk_kind === "talk" ? `talk:${c.huyk_stock || "Chung"}` : c.huyk_kind || "craft");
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
  const final = of.filter(isFinished);
  const huyk = lib.filter((c) => libOf(c) === "huyk");
  const outro = lib.filter((c) => libOf(c) === "outro");
  const extra = [
    { key: "final", label: "Sản phẩm hoàn thiện", sub: "SP đã xong · beauty / visual của mã này", n: final.length, thumb: final[0]?.thumb },
    { key: "huyk", label: "HuyK", sub: "Nói, ra hiệu, làm nghề — dùng chung mọi mã", n: huyk.length || summaryRef.huyk || 0, thumb: huyk[0]?.thumb },
    { key: "outro", label: "Outro", sub: "Ghép cuối video của mã này", n: outro.length || summaryRef.outro || 0, thumb: outro[0]?.thumb },
  ];
  return [
    ...originStats(of).map((o) => ({ key: o.key, label: o.label, sub: o.hint, n: o.n, cov: o.cov, total: o.total, thumb: o.thumb })),
    ...extra,
  ];
}
function groups(lib, cov) {
  if (isCollect()) {
    return (collectRef.topics || []).filter((t) => !isAdminKho() || (st.watchUser ? topicOfPerson(t, st.watchUser) : (!st.watchTeam || peopleInScope().some((p) => topicOfPerson(t, p.id)) || (collectRef.clips || []).some((c) => c.topic_id === t.id && inAdminScope(c))))).map((t) => {
      const list = (collectRef.clips || []).filter((c) => c.topic_id === t.id);
      return { key: t.id, label: t.name, sub: t.user ? `Tạo bởi ${t.user}` : "", n: list.length, thumb: list[0]?.thumb || "", poster: list[0]?.thumb ? "" : (list[0]?.proxy || "") };
    });
  }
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
    : k.startsWith("talk:") ? `HuyK Talk · ${k.slice(5)}` : k.startsWith("topic:") ? k.slice(6) : { gesture: "HuyK ra hiệu · nhìn", machine: "Máy móc · xưởng", craft: "HuyK làm nghề" }[k] || k);
  return [...by.entries()].sort((a, b) => (a[0] === "huyk" ? -1 : b[0] === "huyk" ? 1 : a[0].localeCompare(b[0])))
    .map(([k, list]) => ({ key: k, label: name(k, list), sub: st.lib === "outro" && k === "huyk" ? "Tự ghép cuối mọi video" : "", n: list.length, thumb: list[0]?.thumb }));
}
function matchesStep(c, key) {
  if (!key) return true;
  if (key === "__unsorted") return unsorted(c);
  return c.craft_step === key;
}
function inGroup(c) {
  if (isCollect()) return !st.group || collectKey(c) === st.group;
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
  if (isCollect()) {
    if (!st.group) return [];
    return (collectRef.clips || []).filter((c) => c.topic_id === st.group && inAdminScope(c)
      && (!q || `${c.name} ${c.description_vi || ""} ${c.owner || ""}`.toLowerCase().includes(q)));
  }
  if (st.lib === "product" && (!st.sku || !st.origin)) return [];
  return lib.filter((c) => inLib(c) && inGroup(c)
    && (st.lib === "product" && !st.sku ? true : !q || `${c.name} ${c.description_vi} ${c.step_label || ""} ${STEP_VI[c.craft_step] || ""} ${c.product_set || ""}`.toLowerCase().includes(q)));
}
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
  const skuBrowse = !isCollect() && !isTeam() && st.lib === "product" && !st.origin;
  const khoSeg = `<div class="seg kho-switch" role="tablist" aria-label="Kho">${[
    ["footage", "Kho footage", ""],
    ["collect", "Kho sưu tầm", String((collectRef.clips || []).length)],
    ["team", "Kho team", String((collectRef.teamClips || []).length)],
  ].filter(([k]) => !(st.collectOnly && k === "footage")).map(([k, v, count]) => `<button type="button" role="tab" data-kho="${k}" aria-selected="${st.kho === k}">${v}${count !== "" ? `<span class="n">${count}</span>` : ""}</button>`).join("")}</div>`;
  const libSeg = isCollect() || isTeam() ? "" : `<div class="kho-libs" role="tablist" aria-label="Kho footage">${Object.entries(LIBS).map(([k, v]) => `<button type="button" role="tab" data-lib="${k}" aria-selected="${st.lib === k}"><span>${v}</span><span class="n">${n(k)}</span></button>`).join("")}</div>`;
  const adminBar = isAdminKho() && (isCollect() || isTeam()) ? `<div class="kho-admin">
      <label>Team<select id="f-team" class="in kho-pick" aria-label="Team"><option value="">Tất cả team</option>${[...new Set((collectRef.people || []).map((p) => p.team).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi")).map((team) => `<option value="${esc(team)}" ${st.watchTeam === team ? "selected" : ""}>${esc(team)}</option>`).join("")}</select></label>
      <label>Người dùng<select id="f-person" class="in kho-pick" aria-label="Người dùng trong team"><option value="">${st.watchTeam ? `Mọi người trong ${esc(st.watchTeam)}` : "Tất cả người dùng"}</option>${peopleInScope().map((p) => `<option value="${esc(p.id)}" ${st.watchUser === p.id ? "selected" : ""}>${esc(p.name)}${p.team && !st.watchTeam ? ` · ${esc(p.team)}` : ""}</option>`).join("")}</select></label>
    </div>` : "";
  const tools = isCollect() || isTeam()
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
  const ph = isCollect() ? "Tìm clip sưu tầm" : isTeam() ? "Tìm clip kho team" : skuBrowse ? "Tìm mã SP hoặc tên" : "Tìm clip, công đoạn";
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
  if (isCollect()) {
    const row = (g) => `<button type="button" class="lrow${st.group === g.key ? " on" : ""}${g.n ? "" : " empty"}" data-group="${esc(g.key)}">
      ${listIc(g.thumb, g.poster)}
      <span class="bd"><span class="t1"><b>${esc(g.label)}</b><span class="muted small">${g.n} video</span></span>
        ${g.sub ? `<span class="muted small">${esc(g.sub)}</span>` : ""}</span></button>`;
    return `<form id="f-topic-form" class="kho-side-form"${watchingSelf() ? "" : " hidden"}>
      <input id="f-topic-name" class="in" type="text" maxlength="80" placeholder="Chủ đề mới" aria-label="Tên chủ đề" required>
      <button class="btn sm pri" type="submit">Tạo</button></form>
      <div class="kho-side-list">${gs.map(row).join("")}</div>`;
  }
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
  if (isCollect()) {
    const g = gs.find((x) => x.key === st.group);
    const add = g && watchingSelf() ? `<button class="btn pri" id="col-add" type="button">Thêm ảnh / video</button>
      <input id="col-file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime,video/webm,video/x-matroska,.jpg,.jpeg,.png,.webp,.heic,.heif,.mp4,.mov,.mkv,.webm" multiple hidden>` : "";
    return `<div class="fhead kho-topic-head"><div class="fhead-t"><h2>${esc(g ? g.label : "Chọn chủ đề")}</h2>
      <p>${g ? `${clipsOf(lib).length} mục` : "Chọn một chủ đề bên trái."}</p></div>${add}</div>`;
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
  const shot = c._preview
    ? (still
      ? `<img src="${esc(c._preview)}" alt="" style="width:100%;height:100%;object-fit:cover">`
      : `<video src="${esc(c._preview)}" muted playsinline preload="metadata"></video>`)
    : (c.thumb ? thumbImg(c.thumb, c.name)
      : (still && c.proxy ? `<img src="${esc(media(c.proxy))}" alt="" style="width:100%;height:100%;object-fit:cover">`
        : (isCollect() && c.proxy ? `<video src="${esc(media(c.proxy))}#t=0.5" muted playsinline preload="metadata"></video>` : thumbImg(c.thumb, c.name))));
  if (isCollect() || isTeam()) {
    const title = String(c.name || c.description_vi || "Video").replace(/\.[^.]+$/, "");
    const own = !isAdminKho() || clipOfPerson(c, (collectRef.viewer || {}).id);
    const acts = !isCollect() || c._local || !own ? "" : `<span class="kho-acts">${c.place === "pending"
      ? `<span class="muted small">Chờ duyệt</span>`
      : `<button class="btn sm" type="button" data-col-send="${esc(c.id)}">Gửi duyệt</button>`}
      <button class="btn sm" type="button" data-cc-add="${esc(c.id)}">Thêm vào kho content</button>
      <button class="btn sm" type="button" data-cc-write="${esc(c.id)}">Viết content mới</button>
      <button class="btn sm" type="button" data-col-del="${esc(c.id)}">${c._armed ? "Xoá?" : "Xoá"}</button></span>`;
    const reason = c.review_reason ? `<span class="kho-reason">Từ chối: ${esc(c.review_reason)}</span>` : "";
    const pct = Math.max(0, Math.min(100, Number(c._pct) || 0));
    const saving = c._phase === "save";
    const veil = c._local ? `<span class="up-veil"><span class="up-lab" data-pct-lab>${saving ? "Đang lưu" : `${pct}%`}</span><span class="up-track"><span class="up-bar" data-pct style="width:${saving ? 100 : pct}%"></span></span></span>` : "";
    return `<div class="cclip kho-card${st.picked === c.id ? " sel" : ""}${c._local ? " uploading" : ""}" data-clip="${esc(c.id)}">
      <span class="tmb">${shot}${veil}${c.place === "pending" ? '<span class="lb">CHỜ</span>' : ""}<span class="tc">${c._local || still ? "" : dur(c)}</span></span>
      <span class="meta"><span>${esc(title)}</span>${isAdminKho() && (c.owner || c.team) ? `<span class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</span>` : ""}</span>${reason}${acts}</div>`;
  }
  const label = c._local ? "ĐANG TẢI" : lb;
  return `<button type="button" class="cclip${st.picked === c.id ? " sel" : ""}${tick ? " tick" : ""}${c._local ? " uploading" : ""}" data-clip="${esc(c.id)}">
      <span class="tmb">${shot}<span class="lb ${isCraft(c) ? "craft" : st.lib}">${label}${c.market && MK[c.market] ? " · " + MK[c.market] : ""}</span><span class="tc">${c._local ? "" : dur(c)}</span>
        ${canSort() ? `<span class="cchk" data-check="${esc(c.id)}" role="checkbox" aria-checked="${tick ? "true" : "false"}" aria-label="Chọn clip"></span>` : ""}
        <span class="uc${n ? "" : " zero"}" title="${n ? `Đã dùng trong ${n} video · ${done} đã xuất` : "Chưa dùng trong video nào"}"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/></svg>${n} lần</span></span>
      <span class="meta"><span>${esc(clipTitle(c))}</span><span class="dot ${c.tags?.aesthetic >= 3 ? "ok" : "warn"}"></span></span></button>`;
}
const clipTitle = (c) => {
  if (isCollect()) return c.description_vi || c.step_label || c.name;
  if (st.lib === "outro") return c.step_label || c.name;
  const step = STEP_VI[c.craft_step] || (unsorted(c) ? (c.step_label || "Chưa xếp") : "");
  return step || c.description_vi || c.name;
};
const LB = (c) => (isCollect() || c?.library === "broll" ? "SƯU TẦM" : libOf(c) === "outro" || st.origin === "outro" ? "OUTRO" : libOf(c) === "huyk" || st.origin === "huyk" ? "HUYK"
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
  return `<button type="button" class="fsrc${g.n ? "" : " empty"}" data-origin="${esc(g.key)}">
      <span class="fsrc-ph">${skuPh(g.thumb)}</span>
      <span class="fsrc-bd"><b>${esc(g.label)}</b>
        <span class="muted small">${esc(g.sub || "")}</span>
        <span class="n">${g.n} clip</span></span></button>`;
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
function stripHtml(row) {
  const list = row.clips || [];
  if (!list.length) return `<span class="muted small">Kéo clip vào đây</span>`;
  const open = st.expand.has(row.label);
  const shown = open ? list : list.slice(0, STRIP);
  const rest = list.length - shown.length;
  return `${shown.map((c) => card(c, LB(c))).join("")}${rest ? `<button type="button" class="pill fmore-strip" data-strip-more="${esc(row.label)}">+${rest}</button>` : ""}`;
}
function craftBoard(lib) {
  const rows = stepBoards(boardClips(lib));
  const cm = st.composer || {};
  const tools = `<div class="ftools">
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
  const body = rows.map((row) => {
    const editing = cm.kind === "edit" && Number(cm.idx) === Number(row.rawIdx) && cm.label === row.label;
    const deleting = cm.kind === "del" && Number(cm.idx) === Number(row.rawIdx) && cm.label === row.label;
    const locked = row.label === "Chưa xếp";
    const title = editing
      ? `<form id="f-step-form" class="fedit" data-step-kind="edit">
          <label class="sr-only" for="f-step-name">Tên công đoạn</label>
          <input class="in" id="f-step-name" name="name" value="${esc(cm.name ?? row.label)}" autocomplete="off">
          ${cm.err ? `<p class="ferr">${esc(cm.err)}</p>` : ""}
        </form>`
      : `<span class="fstep-t"><b>${esc(row.label)}</b>
          <span class="muted small">${row.clips.length} clip${deleting ? " · clip sẽ chuyển về Chưa xếp" : ""}</span>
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
           ${locked ? "" : `<button type="button" class="btn sm" data-step-del="${esc(row.label)}" data-step-idx="${row.rawIdx}">Xóa</button>`}`;
    const handle = locked
      ? `<span class="fstep-handle is-off" aria-hidden="true"></span>`
      : `<span class="fstep-handle" data-step-handle="1" draggable="false" title="Giữ rồi kéo để đổi thứ tự" role="button" aria-label="Kéo đổi thứ tự ${esc(row.label)}">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="3.5" width="10" height="1.7" rx=".6"/><rect x="3" y="7.15" width="10" height="1.7" rx=".6"/><rect x="3" y="10.8" width="10" height="1.7" rx=".6"/></svg>
        </span>`;
    return `<section class="fstep" data-drop-step="${esc(row.drop)}" data-drop-idx="${row.rawIdx}" data-drop-label="${esc(row.label)}"${locked ? " data-step-locked=\"1\"" : ""}>
      <div class="fstep-h">
        ${handle}
        <span class="fstep-n">${row.idx}</span>
        ${title}
        <span class="fstep-act">${act}</span>
      </div>
      <div class="fstrip">${stripHtml(row)}</div>
    </section>`;
  }).join("");
  return `<div class="fboard">${tools}<div class="fsteps">${body}</div></div>`;
}
function teamView() {
  const v = collectRef.viewer || {};
  if (!v.admin && !st.roleAdmin && !v.team) return `<div class="kho-empty"><b>Chưa gắn team</b><p>Điền cột team trên tài khoản. Leader thì bật thêm team_leader.</p></div>`;
  const q = st.q.trim().toLowerCase();
  const team = v.admin || st.roleAdmin ? st.watchTeam : v.team;
  const pending = (collectRef.pending || []).filter((c) => inAdminScope(c) && (!team || c.team === team));
  const list = (collectRef.teamClips || []).filter((c) => inAdminScope(c) && (!team || c.team === team) && (!q || `${c.name} ${c.owner || ""} ${c.team || ""}`.toLowerCase().includes(q)));
  const queue = pending.map((c) => {
    const title = String(c.name || "Video").replace(/\.[^.]+$/, "");
    const shot = c.thumb ? thumbImg(c.thumb, c.name) : (c.proxy ? `<video src="${esc(media(c.proxy))}#t=0.5" muted playsinline preload="metadata"></video>` : "");
    const canReview = v.leader && v.team && c.team === v.team;
    const ask = !canReview ? "" : st.rejectId === c.id
      ? `<span class="kho-reject"><input id="team-reason" class="in" type="text" maxlength="300" placeholder="Lý do từ chối" aria-label="Lý do từ chối"><button class="btn sm" type="button" id="team-no-ok" data-id="${esc(c.id)}">Gửi</button></span>`
      : `<button class="btn sm pri" type="button" data-team-ok="${esc(c.id)}">Duyệt</button><button class="btn sm" type="button" data-team-no="${esc(c.id)}">Từ chối</button>`;
    return `<article class="kho-review"><span class="tmb">${shot}</span><div><b>${esc(title)}</b><p class="muted small">${esc([c.owner, c.team].filter(Boolean).join(" · "))}</p>${ask}</div></article>`;
  }).join("");
  const grid = list.length
    ? `<div class="cgrid kho-grid">${list.map((c) => card(c, "TEAM")).join("")}</div>`
    : `<div class="kho-empty"><b>${team ? `Team ${team} chưa có video` : "Kho team chưa có video"}</b><p>Video vào đây khi leader duyệt.</p></div>`;
  return `${queue ? `<div class="kho-queue"><h2>Chờ duyệt</h2>${queue}</div>` : ""}${grid}`;
}
function grid(lib) {
  if (isTeam()) return teamView();
  if (isCollect()) {
    const list = clipsOf(lib);
    if (!list.length) {
      if (st._loading) return `<div class="empty is-busy">Đang tải kho sưu tầm…</div>`;
      if (!st.group) return `<div class="kho-empty"><b>Chọn một chủ đề</b><p>Danh sách bên trái là các nhóm. Mở một nhóm rồi thêm video vào đó.</p></div>`;
      return `<div class="kho-empty"><b>Chủ đề chưa có video</b><p>Bấm Thêm video để đưa clip vào nhóm này.</p></div>`;
    }
    return `<div class="cgrid kho-grid">${list.slice(0, st.shown).map((c) => card(c, LB(c))).join("")}</div><div id="fpager">${moreRow(st.shown, list.length)}</div>`;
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
  return `<div class="scrim" data-close></div><aside class="drawer" aria-label="Xem clip" style="width:min(460px,100vw)">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><strong class="mono small" style="word-break:break-all">${esc(c.name)}</strong>
      <button class="btn icon" type="button" data-close aria-label="Đóng">✕</button></div>
    ${isStill(c)
      ? `<img src="${esc(c._preview || media(c.thumb || c.proxy))}" alt="" style="width:100%;max-height:62vh;object-fit:contain;background:#000;border-radius:10px">`
      : `<video src="${esc(c._preview || media(c.proxy))}${c._preview ? "" : `#t=${c.best_moment_s || 0}`}" controls ${c.library === "outro" || c._preview ? "" : "muted"} playsinline preload="auto" style="width:100%;max-height:62vh;background:#000;border-radius:10px"></video>`}
    <div class="kv"><span class="muted">Mô tả</span><span>${esc(c.description_vi || "—")}</span>
      <span class="muted">Mã</span><span class="mono">${esc(c.product_set || "—")}</span>
      <span class="muted">Nguồn</span><span>${esc(originOf(c) === "huyk_sp" ? "HuyK chế tác" : originOf(c) === "tho" ? "Thợ xưởng" : (isCraft(c) ? "Chế tác" : LIBS[libOf(c)]))}</span>
      <span class="muted">Công đoạn</span><span>${esc(STEP_VI[c.craft_step] || c.step_label || "Chưa xếp")}</span>
      <span class="muted">Dùng được</span><span class="mono">${(c.usable || []).join("–")}s</span></div></aside>`;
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
  const applyCollection = (data) => {
    const incoming = data?.clips || [];
    const blobs = new Map();
    for (const c of collectRef.clips || []) {
      if (!c._preview) continue;
      if (c.id) blobs.set(c.id, c._preview);
      if (c.name) blobs.set(`${c.topic_id}|${c.name}`, c._preview);
    }
    const playable = (c) => c.upload_kind === "image" || String(c.proxy || "").includes("collection/proxy/");
    const merged = incoming.map((c) => {
      const blob = blobs.get(c.id) || blobs.get(`${c.topic_id}|${c.name}`);
      if (blob && playable(c)) { URL.revokeObjectURL(blob); return c; }
      return blob ? { ...c, _preview: blob } : c;
    });
    const keep = (collectRef.clips || []).filter((c) => {
      if (incoming.some((x) => x.id === c.id || (x.topic_id === c.topic_id && x.name === c.name))) return false;
      return c._local || (c._preview && c.id);
    });
    collectRef = {
      topics: data?.topics || [],
      clips: [...keep, ...merged],
      teamClips: data?.team_clips || [],
      pending: data?.pending || [],
      people: data?.people || collectRef.people || [],
      viewer: data?.viewer || collectRef.viewer || { id: "", team: "", leader: false, admin: false, name: "" },
    };
    if (st.group && !collectRef.topics.some((t) => t.id === st.group)) st.group = "";
    pools.set("collected", collectRef.clips);
    try {
      const key = `vcb-col-v2:${ctx.user?.id || ""}`;
      if (ctx.user?.id) {
        sessionStorage.setItem(key, JSON.stringify({
          topics: collectRef.topics,
          clips: (collectRef.clips || []).filter((c) => !c._local && !String(c._preview || "").startsWith("blob:")),
          team_clips: collectRef.teamClips,
          pending: collectRef.pending,
          people: collectRef.people,
          viewer: collectRef.viewer,
        }));
      }
    } catch { /* quota */ }
  };
  const loadCollection = async () => {
    applyCollection(await api.collection());
  };
  const pull = async (key, params) => {
    if (pools.has(key) && (pools.get(key) || []).length) return pools.get(key);
    const data = await api.library({ limit: 800, ...params });
    const clips = data.clips || [];
    if (data.pending && !clips.length) return clips;
    pools.set(key, clips);
    return clips;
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
    if (st.sku && st.origin && isCraftOrigin()) return `sku:${st.sku}:${st.origin}`;
    if (st.sku) return `sku:${st.sku}`;
    return "";
  };
  const fillView = async () => {
    try {
      const key = viewKey();
      if (key === "collected") await loadCollection();
      else if (key === "huyk" || key === "outro" || key === "illus") await pull(key, { library: key });
      else if (st.sku && st.origin && isCraftOrigin()) await pull(key, { sku: st.sku, origin: st.origin, limit: 800 });
      else if (st.sku) await pull(key, { sku: st.sku, limit: 800 });
    } catch { /* lưới vẫn vẽ từ coverage */ }
    lib = mergeLib();
    if (st.sku && (isCraftOrigin() || st.origin === "huyk")) {
      const scope = folderScope();
      const key = boardKey();
      const fromApi = ((await api.emptyFolders(scope.sku, scope.origin).catch(() => ({ folders: [] }))).folders || [])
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
    st.dirty = dirtyAt.has(next);
    st.saving = false;
    const key = viewKey();
    st._loading = !!(key && !pools.has(key));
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
    el.querySelectorAll(".fsteps > section.fstep").forEach((sec, i) => {
      sec.dataset.dropIdx = String(i + 1);
      const n = sec.querySelector(".fstep-n");
      if (n) n.textContent = String(i + 1);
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
    const jobs = [];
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
      if (ids.length) jobs.push(api.setClipsFolder(ids, { step_index: idx, step_label: r.label, craft_step: craft }));
    }
    st.saving = true;
    syncSaveBtn();
    try {
      await persistFolders(ordered);
      const results = await Promise.all(jobs);
      const missing = results.flatMap((r) => r.missing || []);
      pools.delete(viewKey());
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
  const existingStep = (node) => {
    if (!node?.classList?.contains("fstep")) return null;
    const step = node.dataset.dropStep;
    const idx = Number(node.dataset.dropIdx);
    const label = node.dataset.dropLabel || "";
    if (!label || step == null || step === "") return null;
    return { el: node, step, idx, label };
  };
  const boardIds = () => stepBoards(boardClips(lib)).flatMap((r) => r.clips.map((c) => c.id));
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
    const gs = groups(lib, cov);
    const board = canSort();
    const sideTop = el.querySelector(".side-l")?.scrollTop || 0;
    const mainTop = el.querySelector("#fmain")?.scrollTop || 0;
    const hostTop = scrollHost()?.scrollTop || 0;
    const winTop = window.scrollY;
    const qEl = el.querySelector("#f-q");
    const keepQ = document.activeElement === qEl;
    const qSel = keepQ ? [qEl.selectionStart, qEl.selectionEnd] : null;
    const collectHome = isCollect() && !(collectRef.topics || []).length && !st._loading;
    const teamBody = `<div class="split kho-collect"><section class="list" id="fmain"><div class="fhead kho-topic-head"><div class="fhead-t"><h2>Kho team</h2><p>${esc((collectRef.viewer || {}).team || "Chưa gắn team")}${collectRef.viewer?.leader ? " · leader" : ""}</p></div></div><div id="fgrid">${grid(lib)}</div></section></div>`;
    const body = isTeam() ? teamBody : collectHome
      ? `<div class="kho-stage"><form id="f-topic-form" class="kho-create">
          <p class="kho-kicker">Kho sưu tầm</p>
          <h2>Tạo chủ đề trước</h2>
          <p>Video chỉ vào một chủ đề. Đặt tên nhóm, rồi thêm clip vào đúng nhóm đó.</p>
          <div class="kho-create-row">
            <input id="f-topic-name" class="in" type="text" maxlength="80" placeholder="Ví dụ: Nhẫn cổ" aria-label="Tên chủ đề" required>
            <button class="btn pri" type="submit">Tạo chủ đề</button>
          </div>
        </form></div>`
      : `<div class="split${board ? " board" : ""}${isCollect() ? " kho-collect" : ""}">
      <aside class="side-l" id="fside" aria-label="Nhóm">${board ? "" : sideList(lib, gs)}</aside>
      <section class="list" id="fmain">${mainHead(lib, gs)}<div id="fgrid">${grid(lib)}</div></section></div>`;
    el.innerHTML = `${header(lib, src)}${body}<div id="fprev">${preview(lib)}</div>`;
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
    if (st.collectOnly) {
      let had = false;
      try {
        const cached = JSON.parse(sessionStorage.getItem(`vcb-col-v2:${ctx.user?.id || ""}`) || "null");
        if (cached && ctx.user?.id) { applyCollection(cached); had = true; }
      } catch { /* cache hỏng thì tải lại */ }
      st._loading = !had;
      paint();
      try { applyCollection(await api.collection()); } catch { /* giữ bản vừa hiện */ }
      if (gen !== navGen) return;
      st._loading = false;
      paint();
      return;
    }
    if (!readyRows().length) { st._loading = true; paint(); }
    const keep = (p, fallback) => p.catch(() => fallback);
    const bump = () => { if (gen === navGen) paint(); };
    const hasRows = () => !!(readyRows().length || Object.keys(summaryRef.skus || {}).length);
    keep(api.sourceStatus(), src).then((v) => { src = v; bump(); });
    keep(api.collection(), { topics: [], clips: [] }).then((v) => { applyCollection(v); bump(); });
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
    const covP = keep(api.coverage(), cov).then((v) => {
      if (v?.rows?.length) { cov = v; covRef = v; }
      if (hasRows()) st._loading = false;
      bump();
    });
    await Promise.race([sumP, covP, pullSkus(), new Promise((r) => setTimeout(r, 2500))]);
    if (gen !== navGen) return;
    if (hasRows()) st._loading = false;
    bump();
    Promise.all([sumP, covP]).then(async () => {
      if (gen !== navGen) return;
      await fillView();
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
    if (e.target.id === "f-topic-form") {
      e.preventDefault();
      const input = e.target.querySelector("#f-topic-name");
      const name = input?.value.trim();
      if (!name) return;
      try {
        const topic = await api.collectionTopic(name);
        collectRef = { ...collectRef, topics: [topic, ...(collectRef.topics || []).filter((t) => t.id !== topic.id)] };
        st.group = topic.id;
        st.q = "";
        paint();
        toast(`Đã tạo chủ đề ${topic.name}`);
      } catch (err) { toast(err.message, true); }
      return;
    }
    if (e.target.id !== "f-step-form") return;
    e.preventDefault();
    commitComposer();
  });
  const fillContentItems = (topic) => {
    const items = (collectRef._ccItems || []).filter((c) => !topic || c.topic_id === topic);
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
    api.contentCollectPick().then((data) => {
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
  el.addEventListener("change", async (e) => {
    if (e.target.id === "cc-pick-topic") { fillContentItems(e.target.value); return; }
    if (e.target.id === "col-file") {
      const files = [...e.target.files];
      e.target.value = "";
      if (!st.group || !files.length) return;
      const topic = st.group;
      const stillName = (name, type) => type.startsWith("image/") || /\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(name);
      const locals = files.map((file) => ({
        id: `up_${Math.random().toString(36).slice(2, 10)}`,
        topic_id: topic,
        name: file.name,
        description_vi: file.name.replace(/\.[^.]+$/, ""),
        upload_kind: stillName(file.name, file.type || "") ? "image" : "video",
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
          const clip = await api.collectionUpload(local.file, topic, ({ pct, phase }) => paintPct(local.id, pct, phase));
          if (!clip) throw new Error("Không nhận được file vừa tải");
          clip.topic_id = clip.topic_id || topic;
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
      if (!failed) toast("Đã thêm video vào chủ đề");
      return;
    }
    if (e.target.id === "f-letter") {
      st.letter = e.target.value;
      paintSkuBrowse();
      return;
    }
    if (e.target.id === "f-person") { st.watchUser = e.target.value; st.group = ""; st.shown = 60; paint(); return; }
    if (e.target.id === "f-team") {
      st.watchTeam = e.target.value;
      if (st.watchUser && !peopleInScope().some((p) => p.id === st.watchUser)) st.watchUser = "";
      st.group = "";
      st.shown = 60;
      paint();
      return;
    }
    if (e.target.id !== "f-cat") return;
    st.cat = e.target.value;
    if (st.sku && !skuRows(lib, covRef).some((r) => r.key === st.sku)) st.sku = "";
    paint();
  });
  el.addEventListener("input", (e) => {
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
  el.addEventListener("pointerover", (e) => {
    const sku = e.target.closest("[data-sku]")?.dataset.sku;
    if (sku) pull(`sku:${sku}`, { sku }).catch(() => {});
    const libk = e.target.closest("[data-lib]")?.dataset.lib;
    if (libk === "huyk" || libk === "outro" || libk === "illus") pull(libk, { library: libk }).catch(() => {});
    if (e.target.closest("[data-kho]")?.dataset.kho === "collect" || e.target.closest("[data-kho]")?.dataset.kho === "team") loadCollection().catch(() => {});
  });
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
    const t = e.target.closest("button, [data-clip], [data-close]");
    if (!t) return;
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
      if (st.collectOnly && t.dataset.kho === "footage") return;
      if (t.dataset.kho === st.kho) return;
      go(() => {
        st.kho = t.dataset.kho;
        st.sku = ""; st.origin = ""; st.group = ""; st.cat = ""; st.letter = ""; st.step = ""; st.q = ""; st.shown = 60;
        clearTicks();
      });
      return;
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
      st.composer = { kind: "del", idx: Number(t.dataset.stepIdx), label: t.dataset.stepDel };
      st.boardErr = "";
      paint();
      return;
    }
    if (t.dataset.stepDelOk !== undefined) {
      const label = t.dataset.stepDelOk;
      const idx = Number(t.dataset.stepIdx);
      if (label === "Chưa xếp") return;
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
    if (t.dataset.group !== undefined) { st.group = t.dataset.group; st.shown = 60; paint(); return; }
    if (t.dataset.colDel) {
      if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = "Xoá?"; return; }
      try { await api.collectionDelete(t.dataset.colDel); toast("Đã xoá video"); await loadCollection(); paint(); }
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
      st.picked = t.dataset.clip;
      el.querySelector("#fprev").innerHTML = preview(lib);
      return;
    }
    if (t.hasAttribute("data-close")) { st.picked = null; el.querySelector("#fprev").innerHTML = ""; return; }
    if (t.id === "col-add") {
      if (!st.group) { toast("Chọn chủ đề trước khi thêm video", true); return; }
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
  const timer = setInterval(async () => {
    tick += 1;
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
    if (e.key !== "Escape") return;
    if (st.composer) { e.preventDefault(); st.composer = null; paint(); return; }
    if (st.picked) { st.picked = null; el.querySelector("#fprev").innerHTML = ""; }
  };
  document.addEventListener("keydown", onKey);
  ctx.setCleanup(() => {
    io?.disconnect();
    clearInterval(timer);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    el.removeEventListener("wheel", onWheel);
    clearDrag();
  });
}
