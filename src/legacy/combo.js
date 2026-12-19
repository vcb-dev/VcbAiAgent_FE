// Searchable list for long <select>s. The original select stays in the DOM so existing
// `.value` reads and `change` listeners keep working.
import { esc } from "./format-helpers.js";

const fold = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const open = new Set();

// Per-user favorite SKUs — chia sẻ store giữa các combo instance dùng cùng key.
// Dùng: FavoritesStore.load("sku", "/api/v1/me/favorite-skus") sau khi login.
export const FavoritesStore = {
  _data: new Map(),
  _subs: new Map(),

  get(key) { return this._data.get(key) || new Set(); },

  set(key, skus) {
    this._data.set(key, new Set(skus || []));
    (this._subs.get(key) || new Set()).forEach((fn) => { try { fn(); } catch { /* noop */ } });
  },

  subscribe(key, fn) {
    if (!this._subs.has(key)) this._subs.set(key, new Set());
    this._subs.get(key).add(fn);
    return () => this._subs.get(key)?.delete(fn);
  },

  async load(key, url) {
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) return;
      const d = await res.json();
      this.set(key, Array.isArray(d?.skus) ? d.skus : []);
    } catch { /* offline — keep cache */ }
  },

  async toggle(key, sku, baseUrl) {
    const cur = this.get(key);
    const on = !cur.has(sku);
    const next = new Set(cur);
    if (on) next.add(sku); else next.delete(sku);
    this.set(key, [...next]);
    try {
      const res = await fetch(`${baseUrl}/${encodeURIComponent(sku)}`, { method: on ? "PUT" : "DELETE", credentials: "same-origin" });
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d?.skus)) this.set(key, d.skus);
      } else {
        this.set(key, [...cur]);
      }
    } catch {
      this.set(key, [...cur]);
    }
  },
};

function splitLabel(text, value) {
  const m = String(text || "").match(/^([^·]+?)\s·\s(.+?)(?:\s\((\d+)\s*clip\))?$/i);
  if (!m) return { name: text || "" };
  const a = m[1].trim(), b = m[2].trim(), clips = m[3] || "";
  if (value && b === value) return { sku: b, name: a, clips };
  return { sku: a, name: b, clips };
}

function rowsOf(select) {
  const rows = [];
  const walk = (node, group) => {
    [...node.children].forEach((el) => {
      if (el.tagName === "OPTGROUP") walk(el, el.label || "");
      else if (el.tagName === "OPTION") rows.push({ value: el.value, text: el.textContent.trim(), group, disabled: el.disabled });
    });
  };
  walk(select, "");
  return rows;
}

function place(box, pop, btn, alwaysBelow) {
  const r = btn.getBoundingClientRect();
  const width = Math.max(r.width, box.classList.contains("compact") ? 240 : 300);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
  const below = window.innerHeight - r.bottom;
  pop.style.width = `${width}px`;
  pop.style.left = `${left}px`;
  if (!alwaysBelow && below < 200 && r.top > below) {
    pop.style.top = "auto";
    pop.style.bottom = `${window.innerHeight - r.top + 6}px`;
    pop.style.maxHeight = `${Math.max(160, r.top - 12)}px`;
  } else {
    pop.style.bottom = "auto";
    pop.style.top = `${r.bottom + 6}px`;
    pop.style.maxHeight = `${Math.max(160, below - 12)}px`;
  }
}

export function combo(select, { compact = false, favoritesKey = null, favoritesUrl = null, alwaysBelow = false, search = null } = {}) {
  if (!select) return;
  if (select.dataset.combo === "1") {
    select._comboPaint?.();
    return;
  }
  select.dataset.combo = "1";
  const box = document.createElement("div");
  box.className = `combo${compact ? " compact" : ""}`;
  select.parentNode.insertBefore(box, select);
  box.append(select);
  select.classList.add("combo-native");
  select.tabIndex = -1;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "combo-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.innerHTML = `<span class="combo-val"></span><span class="combo-chev" aria-hidden="true"></span>`;
  box.append(btn);

  const pop = document.createElement("div");
  pop.className = "combo-pop";
  pop.hidden = true;
  pop.setAttribute("role", "listbox");
  pop.innerHTML = `<input class="combo-q" type="search" placeholder="Tìm tên hoặc mã…" aria-label="Tìm trong danh sách" autocomplete="off">
    <div class="combo-list"></div>`;
  document.body.append(pop);
  box._comboPop = pop;
  const query = pop.querySelector(".combo-q");
  const list = pop.querySelector(".combo-list");
  let active = 0;
  let shown = [];

  const paintBtn = () => {
    const opt = select.selectedOptions[0];
    const val = btn.querySelector(".combo-val");
    val.textContent = (opt ? opt.textContent.trim() : "") || "Chọn";
    val.classList.toggle("ph", !select.value);
    btn.disabled = select.disabled;
  };

  const favKey = favoritesKey;
  const favSet = () => (favKey ? FavoritesStore.get(favKey) : new Set());

  const filtered = () => {
    const q = fold(query.value.trim());
    const all = rowsOf(select).filter((row) => {
      if (row.disabled) return false;
      if (!q) return true;
      if (!row.value) return false;
      return fold(`${row.text} ${row.group}`).includes(q);
    });
    if (!favKey) return all;
    // Thêm nhóm "Yêu thích" đầu khi user có SKU tick và không đang filter theo query.
    const favs = favSet();
    if (!favs.size || q) return all;
    const favRows = all.filter((r) => r.value && favs.has(splitLabel(r.text, r.value).sku || r.value))
                        .map((r) => ({ ...r, group: "Yêu thích", _favRow: true }));
    return [...favRows, ...all];
  };

  const paintList = () => {
    shown = filtered();
    const many = rowsOf(select).filter((row) => row.value).length > 8;
    query.hidden = search == null ? !many : !search;
    if (active >= shown.length) active = 0;
    if (!shown.length) {
      list.innerHTML = `<div class="combo-empty">Không thấy mục nào</div>`;
      return;
    }
    const cur = select.value;
    const q = query.value.trim();
    const favs = favSet();
    let group = "\0";
    list.innerHTML = shown.map((row, i) => {
      const head = !q && row.group && row.group !== group ? `<div class="combo-grp">${esc(row.group)}</div>` : "";
      if (row.group) group = row.group;
      const bits = splitLabel(row.text, row.value);
      const bodySku = bits.sku || row.value;
      const starOn = favKey && bodySku && favs.has(bodySku);
      const star = favKey ? `<span class="combo-fav${starOn ? " on" : ""}" data-fav="${esc(bodySku)}" role="button" aria-pressed="${starOn ? "true" : "false"}" title="${starOn ? "Bỏ yêu thích" : "Thêm yêu thích"}">${starOn ? "★" : "☆"}</span>` : "";
      const body = bits.sku
        ? `<b class="combo-sku">${esc(bits.sku)}</b><span class="combo-name">${esc(bits.name)}</span>${bits.clips ? `<span class="combo-meta">${esc(bits.clips)} clip</span>` : ""}${star}`
        : `<span class="combo-name">${esc(row.text)}</span>`;
      return `${head}<button type="button" class="combo-opt${row.value === cur ? " sel" : ""}${i === active ? " on" : ""}" role="option" data-i="${i}" aria-selected="${row.value === cur}">${row.value === cur ? `<span class="combo-tick" aria-hidden="true">✓</span>` : ""}${body}</button>`;
    }).join("");
    list.querySelector(".combo-opt.on")?.scrollIntoView({ block: "nearest" });
  };

  const paint = () => { paintBtn(); if (!pop.hidden) paintList(); };
  select._comboPaint = paint;

  const close = () => {
    if (pop.hidden) return;
    pop.hidden = true;
    box.classList.remove("open");
    open.delete(entry);
  };
  const show = () => {
    [...open].forEach((item) => item.close());
    query.value = "";
    shown = filtered();
    active = Math.max(0, shown.findIndex((row) => row.value === select.value));
    pop.hidden = false;
    box.classList.add("open");
    open.add(entry);
    place(box, pop, btn, alwaysBelow);
    paintList();
    if (!query.hidden) query.focus();
  };
  const entry = { box, pop, close };
  box._comboClose = close;

  const choose = (row) => {
    if (!row) return;
    select.value = row.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    close();
    btn.focus();
  };

  btn.addEventListener("click", () => { if (pop.hidden) show(); else close(); });
  query.addEventListener("input", () => { active = 0; paintList(); });
  query.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); paintList(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); paintList(); }
    else if (e.key === "Enter") { e.preventDefault(); choose(shown[active]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); btn.focus(); }
  });
  list.addEventListener("pointerdown", (e) => e.preventDefault());
  list.addEventListener("click", (e) => {
    const star = e.target.closest(".combo-fav");
    if (star && favKey) {
      e.stopPropagation();
      const sku = star.dataset.fav;
      if (sku) FavoritesStore.toggle(favKey, sku, favoritesUrl || `/api/v1/me/favorite-skus`);
      return;
    }
    const item = e.target.closest(".combo-opt");
    if (!item) return;
    choose(shown[Number(item.dataset.i)]);
  });
  if (favKey) {
    const unsub = FavoritesStore.subscribe(favKey, () => { if (!pop.hidden) paintList(); });
    select._comboUnsub = unsub;
  }

  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  Object.defineProperty(select, "value", {
    configurable: true,
    get() { return desc.get.call(this); },
    set(v) { desc.set.call(this, v); paint(); },
  });
  new MutationObserver(paint).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  window.addEventListener("resize", () => { if (!pop.hidden) place(box, pop, btn, alwaysBelow); });
  document.addEventListener("scroll", () => { if (!pop.hidden) place(box, pop, btn, alwaysBelow); }, true);
  paint();
}

document.addEventListener("pointerdown", (e) => {
  open.forEach((item) => {
    if (item.box.contains(e.target) || item.pop.contains(e.target)) return;
    item.close();
  });
});
