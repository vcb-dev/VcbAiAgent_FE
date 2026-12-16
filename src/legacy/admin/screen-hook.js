// Kho hook: sản phẩm (mã, tên, ngày VN) và video đẩy lên R2 prefix kho-hook/.
import { api, esc, media } from "./admin-api.js";

const hook = {
  products: [],
  today: "",
  r2: true,
  sel: "",
  loading: false,
  err: "",
  busy: "",
  note: "",
  fileName: "",
  pct: "",
  watch: "",
  draft: { sku: "", name: "" },
};

const vnDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || "");
};

const sizeOf = (n) => {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
};

export const hookCount = () => hook.products.length;

export async function loadHook() {
  hook.loading = true;
  try {
    const data = await api.hook();
    hook.products = data.products || [];
    hook.today = data.today || "";
    hook.r2 = data.r2 !== false;
    hook.err = "";
    if (!hook.products.some((p) => p.id === hook.sel)) hook.sel = hook.products[0]?.id || "";
  } catch (e) {
    hook.err = e.message || "Không tải được Kho hook";
  }
  hook.loading = false;
}

const current = () => hook.products.find((p) => p.id === hook.sel) || null;

/** Mỗi đoạn path phải encode, kể cả dấu # trong tên file — nếu không, trình duyệt cắt URL tại # và video 404. */
const clipUrl = (key) => media(String(key || "").split("/").filter(Boolean).map((part) => encodeURIComponent(part)).join("/").replace(/^/, "media/"));

const hookEmpty = (title, text) => `<div class="kho-hook-empty"><b>${title}</b><p>${text}</p></div>`;

export function hookBody() {
  const day = vnDate(hook.today);
  const list = hook.products.map((p) => `<button type="button" class="kho-hook-item${p.id === hook.sel ? " on" : ""}" data-hook-id="${esc(p.id)}">
      <span class="kho-hook-sku">${esc(p.sku)}</span>
      <span class="kho-hook-name">${esc(p.name)}</span>
      <span class="muted small">${esc(vnDate(p.added))} · ${(p.clips || []).length} video</span>
    </button>`).join("");
  const product = current();
  const watching = (product?.clips || []).find((c) => c.id === hook.watch) || null;
  const clips = (product?.clips || []).map((c) => `<article class="kho-hook-clip">
      <button type="button" class="kho-hook-shot" data-hook-play="${esc(c.id)}" aria-label="Xem ${esc(c.name)}">
        ${c.thumb ? `<img src="${esc(clipUrl(c.thumb))}" alt="">` : `<span class="kho-hook-ph"></span>`}
        <span class="kho-hook-badge">Xem</span>
      </button>
      <span><b>${esc(c.name)}</b><span class="muted small">${esc(sizeOf(c.bytes))} · ${esc(vnDate(c.added))}</span></span>
    </article>`).join("");
  const player = watching ? `<div class="kho-hook-player">
      <button type="button" class="kho-hook-scrim" data-hook-close aria-label="Đóng"></button>
      <div class="kho-hook-player-box">
        <div class="kho-hook-player-bar"><b>${esc(watching.name)}</b><button type="button" class="btn" data-hook-close>Đóng</button></div>
        <video src="${esc(clipUrl(watching.key))}" controls autoplay playsinline></video>
      </div>
    </div>` : "";
  const note = `<p id="hook-note" class="kho-hook-note"${hook.note ? "" : " hidden"}><span class="kho-hook-note-name">${esc(hook.fileName || hook.note)}</span><span class="kho-hook-note-pct">${esc(hook.pct)}</span></p>`;
  const main = !product
    ? `<div class="kho-hook-stage">${hookEmpty(hook.loading ? "Đang tải Kho hook…" : "Chưa có sản phẩm", "Nhập mã và tên bên trái. Ngày thêm lấy theo hôm nay ở Việt Nam, và R2 tạo folder đúng mã, tên, ngày đó.")}</div>`
    : `<div class="kho-hook-main">
        <header class="kho-hook-head">
          <div class="kho-hook-title">
            <h2>${esc(product.sku)} · ${esc(product.name)}</h2>
            <p class="kho-hook-path" title="kho-hook/${esc(product.folder)}/">kho-hook/${esc(product.folder)}/</p>
          </div>
          <label class="btn pri ${hook.busy ? "is-busy" : ""}">Tải video lên
            <input id="hook-file" type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.mkv,.webm" multiple ${hook.busy ? "disabled" : ""} hidden>
          </label>
        </header>
        ${note}
        <div class="kho-hook-stage${clips ? " has-clips" : ""}">
          ${clips ? `<div class="kho-hook-grid">${clips}</div>` : hookEmpty(hook.busy ? "Đang đưa video lên R2" : "Chưa có video", hook.busy ? "Xong file này sẽ hiện ở đây." : "Bấm Tải video lên. File lưu vào folder R2 của sản phẩm này.")}
        </div>
      </div>`;
  return `<div class="kho-hook">
    <aside class="kho-hook-side">
      <form class="kho-hook-form" autocomplete="off">
        <b>Thêm sản phẩm</b>
        <label>Mã sản phẩm<input id="hook-sku" class="in" maxlength="40" value="${esc(hook.draft.sku)}" placeholder="N620112"></label>
        <label>Tên sản phẩm<input id="hook-name" class="in" maxlength="120" value="${esc(hook.draft.name)}" placeholder="Nhẫn Horus"></label>
        <label>Ngày thêm<input class="in" value="${esc(day || "theo giờ Việt Nam")}" readonly tabindex="-1"></label>
        <button class="btn pri" type="button" data-hook-add ${hook.busy ? "disabled" : ""}>Thêm sản phẩm</button>
        ${hook.err ? `<p class="kho-hook-err">${esc(hook.err)}</p>` : ""}
        ${hook.r2 ? "" : `<p class="kho-hook-err">Chưa có khoá R2 nên chưa tạo được folder.</p>`}
      </form>
      <div class="kho-hook-list">${list || `<p class="muted small kho-hook-none">Chưa có sản phẩm.</p>`}</div>
    </aside>
    <section class="kho-hook-view">${main}</section>
    ${player}
  </div>`;
}

export async function hookClick(e, paint) {
  if (e.target.closest("[data-hook-close]")) {
    hook.watch = "";
    paint();
    return true;
  }
  const play = e.target.closest("[data-hook-play]");
  if (play) {
    hook.watch = play.dataset.hookPlay;
    paint();
    return true;
  }
  const pick = e.target.closest("[data-hook-id]");
  if (pick) {
    hook.sel = pick.dataset.hookId;
    hook.watch = "";
    hook.err = "";
    hook.note = "";
    hook.fileName = "";
    hook.pct = "";
    paint();
    return true;
  }
  if (!e.target.closest("[data-hook-add]")) return false;
  const sku = document.querySelector("#hook-sku")?.value || "";
  const name = document.querySelector("#hook-name")?.value || "";
  hook.draft = { sku, name };
  hook.err = "";
  hook.busy = "add";
  paint();
  try {
    const res = await api.hookProduct({ sku: sku.trim(), name: name.trim() });
    const product = res.product;
    if (product) {
      hook.products = [product, ...hook.products.filter((p) => p.id !== product.id)];
      hook.sel = product.id;
      hook.draft = { sku: "", name: "" };
    }
  } catch (err) {
    hook.err = err.message || "Không thêm được sản phẩm";
  }
  hook.busy = "";
  paint();
  return true;
}

export async function hookFiles(list, paint) {
  const product = current();
  const files = [...(list || [])];
  if (!product || !files.length) return;
  hook.busy = product.id;
  hook.err = "";
  try {
    for (const file of files) {
      hook.fileName = file.name;
      hook.pct = "0%";
      hook.note = file.name;
      paint();
      const showNote = () => {
        const n = document.querySelector("#hook-note");
        if (!n) return;
        n.hidden = false;
        const name = n.querySelector(".kho-hook-note-name");
        const pct = n.querySelector(".kho-hook-note-pct");
        if (name) name.textContent = hook.fileName;
        if (pct) pct.textContent = hook.pct;
      };
      showNote();
      const clip = await api.hookUpload(file, product.id, ({ pct, phase }) => {
        hook.fileName = file.name;
        hook.pct = phase === "save" ? "Đang lưu" : `${pct}%`;
        hook.note = file.name;
        showNote();
      });
      if (clip) product.clips = [clip, ...(product.clips || []).filter((c) => c.id !== clip.id)];
    }
    hook.note = "";
    hook.fileName = "";
    hook.pct = "";
  } catch (err) {
    hook.err = err.message || "Không lưu được video lên R2";
    hook.note = "";
    hook.fileName = "";
    hook.pct = "";
  }
  hook.busy = "";
  paint();
}
