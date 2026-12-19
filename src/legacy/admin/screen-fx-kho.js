// Mục âm thanh trong tab Chữ & hiệu ứng. Các loại hiệu ứng khác vẫn được dùng qua MCP.
import { api, appUrl, esc, media, toast } from "./admin-api.js";

const LIMIT = 60;
const MAX_UPLOAD = 25 * 1024 * 1024;
const AUDIO_ACCEPT = ".wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff,audio/*";
const CSS = `
.fxk { display:flex; gap:18px; height:360px; }
.fxk-nav { width:210px; flex:0 0 210px; overflow-y:auto; overscroll-behavior:contain; display:flex; flex-direction:column; gap:2px; }
.fxk-nav button { flex-shrink:0; }
.fxk-nav button { display:flex; gap:8px; align-items:center; width:100%; min-height:32px; padding:5px 10px; border:0; border-radius:7px;
  background:transparent; color:var(--ink-2); font:500 13px var(--sans); text-align:left; cursor:pointer; }
.fxk-nav button:hover { background:var(--pane-2); }
.fxk-nav button[aria-current="true"] { background:var(--active-bg); color:var(--accent); }
.fxk-nav .n { margin-left:auto; color:var(--muted); font-size:11.5px; font-variant-numeric:tabular-nums; }
.fxk-main { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; gap:12px; }
.fxk-results { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; scrollbar-gutter:stable; }
.fxk-results:focus-visible { outline:2px solid var(--accent); outline-offset:-2px; border-radius:10px; }
.fxk-bar { display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
.fxk-bar .in { flex:1; min-width:160px; }
.fxk-list { background:var(--pane-2); border:1px solid var(--line); border-radius:10px; overflow:hidden; }
.fxk-row { display:flex; gap:12px; align-items:center; padding:8px 12px; border-top:1px solid var(--line); }
.fxk-row:first-child { border-top:0; }
.fxk-play { flex:0 0 32px; width:32px; height:32px; border-radius:50%; border:1px solid var(--line); background:var(--pane);
  color:var(--ink); cursor:pointer; display:grid; place-items:center; }
.fxk-play svg { width:14px; height:14px; fill:currentColor; }
.fxk-play:hover, .fxk-play[aria-pressed="true"] { border-color:var(--accent); color:var(--accent); }
.fxk-play:disabled { opacity:.4; cursor:default; }
.fxk-nav button:focus-visible, .fxk-play:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.fxk-info { flex:1; min-width:0; }
.fxk-name { display:block; font-size:13px; font-weight:500; overflow-wrap:anywhere; }
.fxk-groups { margin-top:2px; color:var(--muted); font-size:11.5px; }
.fxk-time { color:var(--muted); font-size:12px; white-space:nowrap; font-variant-numeric:tabular-nums; }
.fxk-more { display:flex; margin:12px auto 0; }
.fxk-more[hidden] { display:none; }
.fxk-message { padding:24px 12px; margin:0; text-align:center; color:var(--muted); font-size:13px; }
.fxk-upload form { display:flex; flex-direction:column; gap:14px; }
.fxk-upload header, .fxk-upload footer { display:flex; gap:8px; align-items:center; }
.fxk-upload h2 { flex:1; margin:0; font-size:17px; }
.fxk-upload label { display:flex; flex-direction:column; gap:5px; font-size:13px; }
.fxk-upload fieldset { margin:0; border:1px solid var(--line); border-radius:8px; padding:10px; }
.fxk-upload legend { padding:0 4px; font-size:13px; }
.fxk-pick { display:flex; flex-wrap:wrap; gap:8px 14px; }
.fxk-pick label { flex-direction:row; align-items:center; font-size:12px; }
.fxk-upload p { margin:0; }
@media (max-width:760px) {
  .fxk { flex-direction:column; }
  .fxk-nav { width:100%; flex:none; flex-direction:row; overflow-x:auto; overflow-y:hidden; padding-bottom:4px; }
  .fxk-nav button { width:auto; flex-shrink:0; white-space:nowrap; }
  .fxk-main { width:100%; }
}
`;
const PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13 8z"/></svg>';
const PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zm6 0h4v12H9z"/></svg>';

export async function renderFxKho(host) {
  const st = { group: "", q: "", page: 0, items: [], more: false, tree: null, vocab: null };
  let timer = 0, request = 0, playing = null, uploading = false;
  const groupName = (g) => st.vocab?.groups?.sfx?.[g] || g;
  host.innerHTML = `<style>${CSS}</style><div class="fxk">
    <nav class="fxk-nav" aria-label="Nhóm âm thanh"></nav>
    <section class="fxk-main" aria-label="Âm thanh hiệu ứng">
      <div class="fxk-bar">
        <input class="in" data-search type="search" maxlength="80" placeholder="Tìm âm thanh…" aria-label="Tìm âm thanh">
        <button type="button" class="btn pri" data-upload disabled>+ Âm thanh</button>
      </div>
      <div class="fxk-results" tabindex="0" role="region" aria-label="Danh sách âm thanh">
        <div class="fxk-list" aria-live="polite" aria-busy="true"></div>
        <button type="button" class="btn fxk-more" data-more hidden>Xem thêm</button>
      </div>
    </section></div><div data-drawer></div>`;
  const list = host.querySelector(".fxk-list"), more = host.querySelector("[data-more]");

  function stopAudio() {
    if (!playing) return;
    const { audio, button, name } = playing;
    playing = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    button.innerHTML = PLAY;
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", `Nghe thử ${name}`);
  }
  const disclosure = host.closest("details");
  const onToggle = () => { if (!disclosure.open) stopAudio(); };
  disclosure?.addEventListener("toggle", onToggle);
  // Dừng nghe khi thu gọn, rời tab hoặc chuyển màn của admin.
  const observer = new MutationObserver(() => {
    if (host.isConnected) return;
    clearTimeout(timer);
    request++;
    stopAudio();
    disclosure?.removeEventListener("toggle", onToggle);
    observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  function nav() {
    const groups = (st.tree?.groups || []).filter((g) => g.id && g.n > 0)
      .sort((a, b) => groupName(a.id).localeCompare(groupName(b.id), "vi"));
    host.querySelector(".fxk-nav").innerHTML = [{ id: "", n: st.tree?.n || 0 }, ...groups].map((g) =>
      `<button type="button" data-group="${esc(g.id)}" aria-current="${st.group === g.id}">${esc(g.id ? groupName(g.id) : "Tất cả âm thanh")}<span class="n">${g.n}</span></button>`).join("");
  }
  function rows() {
    list.innerHTML = st.items.map((it) => {
      const seconds = Number(it.params?.seconds);
      return `<div class="fxk-row">
        <button type="button" class="fxk-play" data-play="${esc(it.id)}" aria-label="Nghe thử ${esc(it.name)}" aria-pressed="false" ${it.file_key ? "" : "disabled"}>${PLAY}</button>
        <div class="fxk-info"><span class="fxk-name">${esc(it.name)}</span><div class="fxk-groups">${esc((it.groups || []).map(groupName).join(" · "))}</div></div>
        <span class="fxk-time">${Number.isFinite(seconds) && seconds > 0 ? `${seconds.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} s` : "—"}</span>
      </div>`;
    }).join("") || `<p class="fxk-message">${st.q || st.group ? "Không tìm thấy âm thanh phù hợp." : "Chưa có âm thanh. Thêm âm thanh để nghe thử tại đây."}</p>`;
    more.hidden = !st.more;
  }
  async function load(append = false, meta = false) {
    const current = ++request;
    const page = append ? st.page + 1 : 1;
    const query = { kind: "sfx", status: "dang_dung", limit: LIMIT, page, group: st.group, q: st.q };
    stopAudio();
    list.setAttribute("aria-busy", "true");
    more.disabled = true;
    if (!append) { list.innerHTML = '<p class="fxk-message" role="status">Đang tải âm thanh…</p>'; more.hidden = true; }
    try {
      const [result, metadata] = await Promise.all([
        api.fxItems(query),
        meta || !st.vocab ? Promise.all([api.fxVocab(), api.fxTree()]) : null,
      ]);
      if (current !== request || !host.isConnected) return;
      if (metadata) { st.vocab = metadata[0]; st.tree = (metadata[1].kinds || []).find((k) => k.kind === "sfx"); }
      st.items = append ? st.items.concat(result.items) : result.items;
      st.page = page;
      st.more = !!result.has_more;
      host.querySelector("[data-upload]").disabled = false;
      stopAudio();
      nav();
      rows();
    } catch (err) {
      if (current !== request || !host.isConnected) return;
      if (append) toast(err.message || "Không tải được âm thanh", true);
      else list.innerHTML = '<p class="fxk-message" role="alert">Không tải được âm thanh. <button type="button" class="btn sm" data-retry>Thử lại</button></p>';
    } finally {
      if (current === request) { list.setAttribute("aria-busy", "false"); more.disabled = false; }
    }
  }

  function closeDrawer() {
    if (uploading) return;
    host.querySelector("[data-drawer]").innerHTML = "";
    host.querySelector("[data-upload]").focus();
  }
  function drawer() {
    stopAudio();
    const groups = Object.entries(st.vocab?.groups?.sfx || {}).sort((a, b) => a[1].localeCompare(b[1], "vi"));
    const box = host.querySelector("[data-drawer]");
    box.innerHTML = `<div class="scrim" data-close></div><aside class="drawer fxk-upload" role="dialog" aria-modal="true" aria-labelledby="fxk-title">
      <header><h2 id="fxk-title">Thêm âm thanh</h2><button type="button" class="btn sm" data-close>Đóng</button></header>
      <form>
        <label>File âm thanh<input type="file" name="file" accept="${AUDIO_ACCEPT}" required><span class="small muted">Tối đa 25 MB · âm thanh được rút gọn tối đa 12 giây.</span></label>
        <label>Tên<input class="in" name="name" required maxlength="120"></label>
        <fieldset><legend>Nhóm · chọn ít nhất một</legend><div class="fxk-pick">${groups.map(([id, name]) =>
          `<label><input type="checkbox" name="groups" value="${esc(id)}" ${id === st.group ? "checked" : ""}>${esc(name)}</label>`).join("")}</div></fieldset>
        <label>Mô tả (tuỳ chọn)<textarea class="in" name="description" rows="2" maxlength="2000" placeholder="Âm thanh này phù hợp khi nào?"></textarea></label>
        <p class="small" data-state role="status"></p>
        <footer><button class="btn pri" type="submit">Tải lên</button><button class="btn" type="button" data-close>Huỷ</button></footer>
      </form></aside>`;
    const form = box.querySelector("form"), state = box.querySelector("[data-state]");
    form.elements.file.focus();
    form.elements.file.onchange = () => {
      if (!form.elements.name.value) form.elements.name.value = (form.elements.file.files[0]?.name || "").replace(/\.[^.]+$/, "").slice(0, 120);
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (uploading) return;
      try {
        const file = form.elements.file.files[0], name = form.elements.name.value.trim();
        const selected = [...form.querySelectorAll('[name="groups"]:checked')].map((x) => x.value);
        if (!file || !file.size) throw new Error("Chọn file âm thanh không rỗng");
        if (file.size > MAX_UPLOAD) throw new Error("File quá lớn (tối đa 25 MB)");
        if (!name) throw new Error("Nhập tên âm thanh");
        if (!selected.length) throw new Error("Chọn ít nhất một nhóm âm thanh");
        uploading = true;
        box.querySelectorAll("button, input, textarea").forEach((el) => { el.disabled = true; });
        state.textContent = "Đang tải âm thanh…";
        const made = await upload(file, { name, groups: selected.join(","), description: form.elements.description.value.trim() },
          (p) => { state.textContent = p < 100 ? `Đang tải ${p}%…` : "Đang xử lý âm thanh…"; });
        uploading = false;
        toast(`Đã thêm ${made.name || name}`);
        if (!host.isConnected) return;
        closeDrawer();
        st.q = "";
        host.querySelector("[data-search]").value = "";
        if (st.group && !selected.includes(st.group)) st.group = "";
        await load(false, true);
      } catch (err) { state.textContent = err.message; }
      finally {
        uploading = false;
        box.querySelectorAll("button, input, textarea").forEach((el) => { el.disabled = false; });
      }
    };
  }

  host.onclick = async (e) => {
    const b = e.target.closest("button,[data-close]");
    if (!b) return;
    if (b.hasAttribute("data-close")) { closeDrawer(); return; }
    if (b.hasAttribute("data-upload")) { drawer(); return; }
    if (b.hasAttribute("data-more")) { await load(true); return; }
    if (b.hasAttribute("data-retry")) { await load(); return; }
    if (b.dataset.group !== undefined) { clearTimeout(timer); st.group = b.dataset.group; nav(); await load(); return; }
    if (b.dataset.play) {
      const same = playing?.button === b;
      stopAudio();
      if (same) return;
      const it = st.items.find((x) => x.id === b.dataset.play);
      if (!it?.file_key) return;
      const audio = new Audio(media("media/" + it.file_key));
      playing = { audio, button: b, name: it.name };
      b.innerHTML = PAUSE;
      b.setAttribute("aria-pressed", "true");
      b.setAttribute("aria-label", `Dừng nghe ${it.name}`);
      audio.onended = () => { if (playing?.audio === audio) stopAudio(); };
      audio.onerror = () => {
        if (playing?.audio !== audio) return;
        stopAudio();
        toast("Không phát được âm thanh. Thử lại sau.", true);
      };
      try { await audio.play(); }
      catch {
        if (playing?.audio !== audio) return;
        stopAudio();
        toast("Không phát được âm thanh. Thử lại sau.", true);
      }
    }
  };
  host.oninput = (e) => {
    if (!e.target.hasAttribute("data-search")) return;
    clearTimeout(timer);
    st.q = e.target.value.trim();
    request++; // Không cho kết quả tìm kiếm cũ ghi đè trong thời gian debounce.
    more.disabled = true;
    timer = setTimeout(() => load(), 300);
  };
  host.onkeydown = (e) => {
    const dialog = host.querySelector(".fxk-upload");
    if (!dialog) return;
    if (e.key === "Escape") closeDrawer();
    if (e.key === "Tab") {
      const fields = [...dialog.querySelectorAll("button:enabled, input:enabled, textarea:enabled")];
      const first = fields[0], last = fields[fields.length - 1];
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  await load(false, true);
}

function upload(file, body, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", appUrl(`/api/fx/uploads?${new URLSearchParams(body)}`));
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || "{}"); } catch { /* non-JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(typeof data.detail === "string" ? data.detail : data.message || `Tải lên lỗi (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Mất kết nối khi tải lên"));
    xhr.send(file);
  });
}
