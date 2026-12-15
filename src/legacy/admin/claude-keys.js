// Kết nối Claude (MCP), 15/12/2026: mỗi người tự tạo khoá riêng, dán vào MCP một lần, dùng lâu dài (không phải đăng
// nhập lại mỗi 12 giờ); thu hồi khi không dùng nữa hoặc bị lộ. BE chỉ giữ băm, khoá chỉ hiện một lần lúc tạo.
// Khoá gọi được như chính người tạo nhưng chỉ mở agent API (/api/agent/*) và file video đã dựng.
import { api, appUrl, esc, toast } from "./admin-api.js";

let host = null;
const state = { keys: [], max: 5, fresh: null, busy: false, error: "", loading: true };

const day = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

function view() {
  const full = state.keys.length >= state.max;
  const fresh = state.fresh ? `<div class="box pad" style="border-color:var(--ok);display:flex;flex-direction:column;gap:8px">
      <b>Khoá mới: chép ngay, đóng cửa sổ này là không xem lại được</b>
      <div style="display:flex;gap:8px"><input class="in mono" id="ck-token" readonly value="${esc(state.fresh.token)}" style="flex:1" aria-label="Khoá Claude">
        <button class="btn pri" type="button" data-ck-copy>Sao chép</button></div>
      <div class="small">Dán vào MCP VCB của bạn. MCP gọi <span class="mono">${esc(appUrl("/api/agent"))}</span> kèm header
        <span class="mono">Authorization: Bearer &lt;khoá&gt;</span>.</div></div>` : "";
  const rows = state.keys.map((k) => `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--line)">
      <b>${esc(k.name || "Claude")}</b><span class="chip mono">${esc(k.prefix)}…</span>
      <span class="small muted">tạo ${esc(day(k.created_at))} · ${k.last_used_at ? `dùng lần cuối ${esc(day(k.last_used_at))}` : "chưa dùng"}</span>
      <span style="flex:1"></span><button class="btn sm" type="button" data-ck-revoke="${esc(k.id)}" ${state.busy ? "disabled" : ""}>Thu hồi</button></div>`).join("");
  const body = state.loading ? '<div class="small muted">Đang tải…</div>'
    : state.error ? `<div class="small" style="color:var(--bad)">${esc(state.error)}</div>`
      : `${fresh}
      <div style="display:flex;gap:8px;align-items:center"><input class="in" id="ck-name" maxlength="60" placeholder="Tên khoá, vd. Claude trên MacBook" style="flex:1" ${full ? "disabled" : ""}>
        <button class="btn${state.fresh ? "" : " pri"}" type="button" data-ck-create ${full || state.busy ? "disabled" : ""}>Tạo khoá</button></div>
      ${full ? `<div class="small muted">Đã đủ ${state.max} khoá: thu hồi khoá không dùng rồi tạo khoá mới.</div>` : ""}
      <div>${rows || '<div class="small muted">Chưa có khoá nào.</div>'}</div>`;
  return `<div class="ct-rev" role="dialog" aria-modal="true" aria-labelledby="ck-title">
    <button type="button" class="ct-rev-scrim" data-ck-close aria-label="Đóng"></button>
    <div class="ct-rev-dlg" tabindex="-1">
      <header class="ct-rev-h"><span class="eyebrow" id="ck-title">Kết nối Claude</span><span class="sp"></span>
        <button type="button" class="btn icon" data-ck-close aria-label="Đóng">✕</button></header>
      <div class="ct-rev-b" style="display:flex;flex-direction:column;gap:12px">
        <p class="small" style="margin:0">Claude của bạn (qua MCP VCB) dùng khoá này để viết, sửa bài và dựng video thay bạn, với
          đúng quyền của bạn. Khoá không hết hạn, chỉ gọi được agent API và file video. Không gửi khoá cho người khác; lộ thì
          thu hồi ngay.</p>
        ${body}
      </div>
    </div></div>`;
}

function paint() {
  if (host) host.innerHTML = view();
}

async function load() {
  state.loading = true;
  paint();
  try {
    const r = await api.agentKeys();
    state.keys = r.keys || [];
    state.max = r.max || 5;
    state.error = "";
  } catch (err) {
    state.error = err?.message || "Không tải được khoá";
  }
  state.loading = false;
  paint();
}

function close() {
  host?.remove();
  host = null;
  state.fresh = null;
  document.removeEventListener("keydown", onKey);
}

function onKey(e) {
  if (e.key === "Escape") close();
}

async function onClick(e) {
  const t = e.target.closest("button");
  if (!t) return;
  try {
    if (t.hasAttribute("data-ck-close")) { close(); return; }
    if (t.hasAttribute("data-ck-copy")) {
      await navigator.clipboard.writeText(state.fresh?.token || "");
      toast("Đã chép khoá");
      return;
    }
    if (t.hasAttribute("data-ck-create")) {
      state.busy = true;
      paint();
      const made = await api.agentKeyCreate(host.querySelector("#ck-name")?.value || "");
      state.fresh = made;
      state.busy = false;
      await load();
      host?.querySelector("#ck-token")?.select();
      return;
    }
    if (t.dataset.ckRevoke) {
      const k = state.keys.find((x) => x.id === t.dataset.ckRevoke);
      if (!confirm(`Thu hồi khoá “${k?.name || "Claude"}”? MCP đang dùng khoá này sẽ thôi gọi được.`)) return;
      state.busy = true;
      paint();
      await api.agentKeyRevoke(t.dataset.ckRevoke);
      if (state.fresh?.id === t.dataset.ckRevoke) state.fresh = null;
      state.busy = false;
      await load();
      toast("Đã thu hồi khoá");
    }
  } catch (err) {
    state.busy = false;
    paint();
    toast(err?.message || "Lỗi", true);
  }
}

export function openClaudeKeys() {
  if (!host) {
    host = document.createElement("div");
    host.addEventListener("click", onClick);
    document.body.append(host);
    document.addEventListener("keydown", onKey);
  }
  void load();
}

// cho test chạy riêng phần vẽ
export const _test = { view, state };
