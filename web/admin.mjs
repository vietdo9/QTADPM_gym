import {catalog} from './model.mjs';
import {choices,dayLabel,esc,field,formAction,issueBox,pageHead} from './ui.mjs';
import {mountPassword} from './access.mjs';

const roleLabels = {member:'Thành viên',admin:'Quản trị viên'};
const workoutList = sessions=>sessions.length ? sessions.map(session=>
  `<details class="audit-workout"><summary><strong>${dayLabel(session.date)} · ${esc(session.title)}</strong><span class="muted">${esc(session.difficulty)}</span></summary>
    ${session.items.map(item=>`<div class="audit-exercise"><strong>${esc(catalog[item.exercise]?.[0] || item.exercise)}</strong><span>
    ${item.sets.map((set,i)=>'Hiệp '+(i+1)+' · '+set.reps+' lần'+(set.kg?' · '+set.kg+' kg':'')).join(' / ')}</span></div>`).join('')}
  </details>`).join('') : '<p class="muted">Khoảng ngày này chưa có nhật ký tập.</p>';

export async function mountAdmin(root,ctx,page) {
  if (page==='security') {
    root.innerHTML=pageHead('Bảo mật','Thông tin đăng nhập của quản trị viên.')+'<div data-password></div>';
    mountPassword(root.querySelector('[data-password]'),ctx);
    return;
  }
  const screen = document.createElement('section');
  const audit = page==='audit';
  screen.innerHTML = pageHead(audit?'Nhật ký thành viên':'Quản lý tài khoản',
    audit?'Xem buổi tập theo tài khoản và khoảng ngày.':'Cập nhật người dùng, vai trò và quyền truy cập.',
    audit?'':'<button data-add class="primary">Thêm tài khoản</button>')+
    '<div class="card"><p class="muted" role="status">Đang tải dữ liệu…</p><div data-content></div></div>';
  root.replaceChildren(screen);
  const status = screen.querySelector('[role=status]');
  const content = screen.querySelector('[data-content]');
  let loadSequence=0;

  function edit(row) {
    const self = row?.id===ctx.account.id;
    const dialog = ctx.modal(row?'Sửa tài khoản':'Thêm tài khoản',`<form class="form-stack">
      ${field('Tên hiển thị','name',{value:row?.name,max:60})}
      ${field('Tên đăng nhập','username',{value:row?.username,min:3,max:30,attrs:'pattern="[a-zA-Z0-9_]{3,30}"'})}
      ${self?'':choices('Vai trò','role',Object.entries(roleLabels),row?.role)}
      ${self?'':field(row?'Mật khẩu mới (tùy chọn)':'Mật khẩu','password',{type:'password',min:8,required:!row,attrs:'autocomplete="new-password"'})}
      ${issueBox}<button class="primary" type="submit">Lưu tài khoản</button></form>`);
    formAction(dialog.querySelector('form'),async data=>{
      await ctx.api(row?'admin/edit':'admin/add',{...data,id:row?.id,role:self?'admin':data.role});
      dialog.close();
      ctx.notify('Đã lưu tài khoản.');
      await load();
    });
  }
  function remove(row) {
    const dialog = ctx.modal('Xóa tài khoản',`<p class="muted">Xóa tài khoản <strong>@${esc(row.username)}</strong> và nhật ký của người này?</p>
      <form class="form-stack">${field('Nhập tên đăng nhập để xác nhận','confirmation',{attrs:'autocomplete="off"'})}
      ${issueBox}<button type="submit" class="danger">Xóa tài khoản</button></form>`);
    formAction(dialog.querySelector('form'),async data=>{
      await ctx.api('admin/remove',{id:row.id,confirmation:data.confirmation});
      dialog.close();
      ctx.notify('Đã xóa tài khoản.');
      await load();
    });
  }
  function review(accounts) {
    const selected = accounts.find(account=>Number(account.workouts)>0) ?? accounts[0];
    content.innerHTML=`<form><div class="fields">
      ${choices('Thành viên','id',accounts.map(a=>[a.id,a.name+' · @'+a.username]),selected?.id)}
      ${field('Từ ngày','from',{type:'date',required:false})}
      ${field('Đến ngày','to',{type:'date',required:false})}
      </div>${issueBox}<button type="submit" class="secondary">Lọc nhật ký</button></form><div class="audit-results" data-results></div>`;
    let sequence=0;
    const form=content.querySelector('form');
    const results=content.querySelector('[data-results]');
    const render=async values=>{
      const request=++sequence;
      try {
        const {sessions}=await ctx.api('admin/history',values);
        if (request===sequence&&screen.isConnected) results.innerHTML=workoutList(sessions);
      } catch(error) {
        const problem=form.querySelector('[data-problem]');
        if (request===sequence&&screen.isConnected&&problem) {
          problem.hidden=false;
          problem.textContent=error.message;
        }
      }
    };
    formAction(form,render);
    form.elements.id.addEventListener('change',()=>form.requestSubmit());
    form.requestSubmit();
  }
  async function load() {
    const request=++loadSequence;
    try {
      const {accounts} = await ctx.api('admin/accounts');
      if (!screen.isConnected||request!==loadSequence) return;
      status.hidden=true;
      if(audit){review(accounts);return;}
      content.innerHTML=`<div class="account-tools">
        <label>Tìm tài khoản<input type="search" placeholder="Tên hoặc tên đăng nhập" data-search></label>
        ${choices('Vai trò','role',[['','Tất cả'],...Object.entries(roleLabels)],'')}
        </div><div data-rows></div>`;
      const search=content.querySelector('[data-search]');
      const role=content.querySelector('[name=role]');
      const rows=content.querySelector('[data-rows]');
      function draw() {
        const input=search.value.trim().toLocaleLowerCase('vi');
        const matches=accounts.filter(a=>(!role.value||a.role===role.value)&&
          (a.name+' '+a.username).toLocaleLowerCase('vi').includes(input));
        rows.innerHTML=matches.length?matches.map(a=>`<article class="account-row">
          <span><strong>${esc(a.name)}</strong><small>@${esc(a.username)} · ${roleLabels[a.role]} · ${Number(a.workouts)} buổi</small></span>
          <div class="actions"><button type="button" class="secondary" data-edit="${a.id}" aria-label="Sửa tài khoản @${esc(a.username)}">Sửa</button>
          ${a.id!==ctx.account.id?`<button type="button" class="text-action danger-text" data-remove="${a.id}" aria-label="Xóa tài khoản @${esc(a.username)}">Xóa</button>`:''}</div>
        </article>`).join(''):'<p class="muted">Không có tài khoản phù hợp.</p>';
      }
      search.oninput=draw;
      role.onchange=draw;
      rows.onclick=event=>{
        const action=event.target.closest('[data-edit],[data-remove]');
        const row=accounts.find(a=>a.id===(action?.dataset.edit||action?.dataset.remove));
        if(row) action.dataset.edit ? edit(row) : remove(row);
      };
      draw();
    } catch(error) {
      if(!screen.isConnected||request!==loadSequence)return;
      status.hidden=false;
      status.textContent=error.message;
      const retry=document.createElement('button');
      retry.type='button';
      retry.className='secondary';
      retry.textContent='Thử lại';
      retry.onclick=()=>{status.textContent='Đang tải dữ liệu…';load();};
      status.append(' ',retry);
    }
  }
  screen.querySelector('[data-add]')?.addEventListener('click',()=>edit());
  await load();
}
