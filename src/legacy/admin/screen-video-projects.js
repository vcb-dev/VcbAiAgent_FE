import { api, esc, toast } from './admin-api.js';
const STATUS={dang_dung:'Đang dựng',dang_kiem:'Đang kiểm',cho_duyet:'Chờ duyệt',da_duyet:'Đã duyệt',tu_choi:'Từ chối',da_xuat:'Đã xuất'};
export async function render(view,ctx){
  const el=document.createElement('div'); view.replaceChildren(el); let page=1,status='',owner='',selected=null,alive=true;
  ctx.setCleanup(()=>{alive=false;});
  // Ảnh tư liệu của từng cảnh do AI cắt từ video: tải lần lượt 2 ảnh một, đóng dự án thì thôi, để không dồn hàng chục lượt.
  function loadShots(box){
    const waiting=[...box.querySelectorAll('img[data-src]')];
    const next=()=>{const img=waiting.shift();if(!img||!img.isConnected)return;img.onload=img.onerror=next;img.src=img.dataset.src;};
    next();next();
  }
  // Theo dõi lượt xuất: rớt mạng hoặc máy chủ bận thì hỏi lại, chỉ dừng khi có kết quả hoặc hỏng 10 lần liền.
  function watchTask(id,label,b){
    let missed=0;
    const poll=async()=>{
      if(!alive||!label.isConnected)return;
      try{const t=await api.agentVideoTask(id);missed=0;
        if(['done','failed'].includes(t.status)){label.textContent=t.status==='done'?'Xuất thành công':t.error;b.disabled=false;return;}
      }catch(e){if([401,403,404].includes(e.status)||++missed>=10){label.textContent=e.message;b.disabled=false;return;}}
      setTimeout(poll,3000);
    };
    setTimeout(poll,2000);
  }
  async function load(){
    el.innerHTML='<p class="page" role="status">Đang tải dự án…</p>';
    try{const r=await api.videoProjects({page,status,owner});if(!alive)return;
      el.innerHTML=`<header class="ph-bar"><h1>Video A2 (Claude)</h1><div class="sp"></div><a class="btn" href="#/jobs">Job · tự động</a><button class="btn" data-refresh>Làm mới</button></header><div class="page"><p class="muted">Dựng bằng Claude qua MCP. Video qua máy kiểm sẽ được chuyển đến leader duyệt.</p><div style="display:flex;gap:12px;margin:16px 0"><select class="in" data-filter aria-label="Trạng thái"><option value="">Mọi trạng thái</option>${Object.entries(STATUS).map(([k,v])=>`<option value="${k}" ${status===k?'selected':''}>${v}</option>`).join('')}</select><label>Người dựng (ID) <input class="in" data-owner value="${esc(owner)}"></label></div><div style="overflow:auto"><table style="width:100%"><thead><tr><th>Bài</th><th>Trạng thái</th><th>Người dựng / team</th><th>Template</th><th></th></tr></thead><tbody>${r.items.map(p=>`<tr><td>${esc(p.title)}<small style="display:block">${esc(p.lang)}</small></td><td>${esc(STATUS[p.status])}</td><td>${esc(p.ownerId)} / ${esc(p.team)}</td><td>${esc(p.templateId)}@${p.templateVersion}</td><td><button class="btn" data-open="${esc(p.id)}">Xem</button></td></tr>`).join('')||'<tr><td colspan="5">Chưa có dự án phù hợp.</td></tr>'}</tbody></table></div><div style="display:flex;gap:12px;margin-top:20px"><button class="btn" data-page="-1" ${page===1?'disabled':''}>Trang trước</button><span>Trang ${page}</span><button class="btn" data-page="1" ${!r.has_more?'disabled':''}>Trang sau</button></div><div data-detail></div></div>`;
    }catch(e){el.textContent=e.message;}
  }
  async function open(id){
    const p=await api.videoProject(id); selected=p; const render=p.renders?.at(-1); let url='';if(render?.key)url=(await api.videoProjectLink(id,render.key)).url;
    el.querySelector('[data-detail]').innerHTML=`<div class="scrim" data-close></div><aside class="drawer" style="width:min(950px,96vw);overflow:auto" aria-label="Duyệt video A2"><div style="display:flex;gap:12px;align-items:center"><h2 style="flex:1">${esc(p.title)}</h2><button class="btn" data-close>Đóng</button></div><p>${esc(STATUS[p.status])} · <a href="#/content">Mở bài trong Kho content</a> <small>${esc(p.contentId)}</small></p>${url?`<video controls src="${esc(url)}" style="width:100%;max-height:520px" aria-label="Bản render cuối"></video>`:'<p>Chưa nộp video.</p>'}<h3>Kết quả máy kiểm</h3><pre style="white-space:pre-wrap">${esc(JSON.stringify(render?.check||{message:'Chưa kiểm'},null,2))}</pre>${p.review?.reason?`<p>Lý do: ${esc(p.review.reason)}</p>`:''}<h3>Bảng dựng</h3><div>${(p.edl?.scenes||[]).map((s,i)=>`<article style="display:flex;gap:14px;border-top:1px solid var(--border);padding:12px 0">${s.source?.kind==='kho'?`<img data-src="/api/agent/kho/items/${encodeURIComponent(s.source.id)}/look" alt="Tư liệu cảnh ${i+1}" style="width:150px;height:100px;object-fit:contain">`:''}<div><strong>Cảnh ${i+1} · ${s.start}–${s.end}s</strong><p>${esc(p.storyboard[s.line_idx]?.vo||'')}</p><small>${esc(s.source?.kind)} · ${esc(s.source?.id||s.source?.url||'')}</small></div></article>`).join('')}</div><label>Lý do từ chối<textarea class="in" data-reason rows="3" style="width:100%" maxlength="2000"></textarea></label><div style="display:flex;gap:12px;margin-top:16px">${p.status==='cho_duyet'?'<button class="btn pri" data-review="approve">Duyệt</button><button class="btn" data-review="reject">Từ chối</button>':''}${p.status==='da_duyet'?'<button class="btn pri" data-export>Xuất video</button>':''}<button class="btn" data-open="${esc(id)}">Cập nhật</button></div><p data-task role="status"></p></aside>`;
    loadShots(el.querySelector('[data-detail]'));
  }
  el.onchange=e=>{if(e.target.matches('[data-filter]')){status=e.target.value;page=1;load();}if(e.target.matches('[data-owner]')){owner=e.target.value;page=1;load();}};
  el.onclick=async e=>{const b=e.target.closest('button,[data-close]');if(!b)return;try{if(b.dataset.open)await open(b.dataset.open);if(b.hasAttribute('data-close'))el.querySelector('[data-detail]').innerHTML='';if(b.hasAttribute('data-refresh'))await load();if(b.dataset.page){page+=Number(b.dataset.page);await load();}if(b.dataset.review){b.disabled=true;await api.videoProjectReview(selected.id,b.dataset.review,el.querySelector('[data-reason]').value);toast('Đã ghi nhận');await open(selected.id);}if(b.hasAttribute('data-export')){b.disabled=true;const task=await api.videoProjectExport(selected.id);const label=el.querySelector('[data-task]');label.textContent=task.already_done?'Đã xuất':`Đang xuất · ${task.task_id}`;if(task.task_id)watchTask(task.task_id,label,b);}}catch(e){toast(e.message,true);b.disabled=false;}};
  await load();ctx.setShow?.(load);
}
