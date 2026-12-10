import {catalog,defaultPlan,equipment,goals,levels,validPlan,validProfile,weekdays} from './model.mjs';
import {choices,esc,field,formAction,issueBox,pageHead} from './ui.mjs';
import {mountPassword} from './access.mjs';

const number = (label,name,value,min,max)=>`<label>${label}<input name="${name}" type="number" value="${value}" min="${min}" max="${max}" required></label>`;
const pairs = values=>values.map(value=>[value,value]);

export function readProfile(data) {
  if(!data||typeof data!=='object')throw Error('Kiểm tra mục tiêu, dụng cụ, số buổi và thời lượng mỗi buổi.');
  const profile={goal:data.goal,level:data.level,gear:data.gear,days:Number(data.days),minutes:Number(data.minutes)};
  if(!validProfile(profile))throw Error('Kiểm tra mục tiêu, dụng cụ, số buổi và thời lượng mỗi buổi.');
  return profile;
}

export function replacePlanDay(plan,index,draft) {
  if(!Array.isArray(plan)||!Number.isInteger(index)||index<0||index>=plan.length)throw Error('Buổi tập không còn trong giáo án.');
  if(!draft||typeof draft!=='object'||Array.isArray(draft))throw Error('Kiểm tra tên buổi, ngày tập và các bài bị trùng.');
  const next=plan.map((item,i)=>i===index?{...draft,exercises:Array.isArray(draft?.exercises)?draft.exercises.map(entry=>({...entry})):draft?.exercises}:item).sort((a,b)=>a.day-b.day);
  if(!validPlan(next))throw Error('Kiểm tra tên buổi, ngày tập và các bài bị trùng.');
  return next;
}

export function proposalPlan(proposal,profile) {
  const plan=proposal?.plan;
  if(!validProfile(profile))throw Error('Đề xuất không còn phù hợp với hồ sơ hiện tại. Hãy tạo lại giáo án.');
  const allowed=entry=>profile.gear==='dumbbell'||catalog[entry.exercise]?.[2]==='body';
  if(!validPlan(plan)||plan.length!==profile.days||plan.some(day=>day.exercises.some(entry=>!allowed(entry))))
    throw Error('Đề xuất không còn phù hợp với hồ sơ hiện tại. Hãy tạo lại giáo án.');
  return plan.map(({day,title,exercises})=>({day,title,exercises:exercises.map(({exercise,sets,reps})=>({exercise,sets,reps}))})).sort((a,b)=>a.day-b.day);
}

export function mountProfile(root,ctx) {
  const {profile}=ctx.state;
  root.innerHTML=pageHead('Hồ sơ','Thiết lập điều kiện luyện tập để xây dựng giáo án phù hợp.')+
    `<div class="grid-two"><section class="card"><form data-profile class="form-stack">
      ${choices('Mục tiêu','goal',pairs(goals),profile.goal)}
      ${choices('Kinh nghiệm','level',pairs(levels),profile.level)}
      ${choices('Dụng cụ','gear',Object.entries(equipment),profile.gear)}
      <div class="fields">${number('Buổi mỗi tuần','days',profile.days,1,5)}${number('Phút mỗi buổi','minutes',profile.minutes,15,90)}</div>
      ${issueBox}<button class="primary" type="submit">Lưu hồ sơ</button></form>
      <div class="actions"><button data-sync class="secondary">Đồng bộ ngay</button></div></section><div data-password></div></div>`;
  formAction(root.querySelector('[data-profile]'),async data=>{
    const updated=readProfile(data);
    ctx.update({profile:updated});
    ctx.notify('Đã lưu hồ sơ.');
  });
  root.querySelector('[data-sync]').onclick=async()=>{
    try { await ctx.flush(); ctx.notify('Đã đồng bộ.'); }
    catch(error) { ctx.notify(error.message); }
  };
  mountPassword(root.querySelector('[data-password]'),ctx);
}

function renderDays(plan,editable) {
  return `<div class="plan-grid">${plan.map((day,index)=>`<article class="card plan-card">
    <p class="eyebrow">${weekdays[day.day]}</p><h2>${esc(day.title)}</h2>
    <ul class="exercise-list">${day.exercises.map(entry=>`<li><span>${esc(catalog[entry.exercise]?.[0] || entry.exercise)}</span>
      <strong>${entry.sets} × ${entry.reps}</strong></li>`).join('')}</ul>
    ${editable?`<div class="actions"><button class="primary" data-start-plan="${index}">Bắt đầu</button>
    <button class="secondary" data-edit-plan="${index}">Chỉnh buổi</button></div>`:''}</article>`).join('')}</div>`;
}

const coachRequests=new WeakMap();
export function requestCoach(ctx,mode,button) {
  if(coachRequests.has(button))return coachRequests.get(button);
  const request=(async()=>{
    button.disabled=true;
    button.textContent='Đang tạo đề xuất…';
    const route=location.hash;
    try {
      await ctx.flush();
      const source=ctx.state?JSON.stringify({profile:ctx.state.profile,plan:ctx.state.plan,...(mode==='review'?{history:ctx.state.history}:{})}):null;
      const proposal=await ctx.api('coach',{mode});
      const current=ctx.state?JSON.stringify({profile:ctx.state.profile,plan:ctx.state.plan,...(mode==='review'?{history:ctx.state.history}:{})}):null;
      if(location.hash!==route||current!==source)return;
      ctx.setProposal(proposal);
      location.hash='plan';
      ctx.render();
    } catch(error) {
      ctx.notify(error?.message||'Không thể tạo đề xuất lúc này.');
      button.disabled=false;
      button.textContent=mode==='review'?'Tổng kết tuần bằng AI':'Tạo giáo án bằng AI';
    } finally {
      coachRequests.delete(button);
    }
  })();
  coachRequests.set(button,request);
  return request;
}

export function mountPlan(root,ctx) {
  const {profile,plan}=ctx.state;
  const proposed=ctx.proposal;
  root.innerHTML=pageHead('Giáo án','Điều chỉnh bài tập và chọn buổi luyện tập hôm nay.',
    '<div class="actions"><button class="secondary" data-plan-sample>Lịch mẫu</button><button class="primary" data-ai>Tạo giáo án bằng AI</button></div>')+
    (proposed?`<section class="proposal"><h2>Giáo án chờ duyệt</h2><p>${esc(proposed.message)}</p>
    ${renderDays(proposed.plan,false)}<div class="actions"><button class="primary" data-plan-accept>Áp dụng giáo án</button>
    <button class="secondary" data-plan-reject>Bỏ đề xuất</button></div></section>`:'')+renderDays(plan,true);

  function editor(index) {
    const draft={...plan[index],exercises:plan[index].exercises.map(exercise=>({...exercise}))};
    const existing=new Set(draft.exercises.map(item=>item.exercise));
    const exercises=Object.entries(catalog).filter(([id,item])=>item[2]==='body'||profile.gear==='dumbbell'||existing.has(id)).map(([id,item])=>[id,item[0]]);
    const dialog=ctx.modal('Chỉnh buổi tập','<form class="form-stack"></form>');
    const form=dialog.querySelector('form');
    function draw() {
      form.innerHTML=`<div class="fields two">${field('Tên buổi','title',{value:draft.title,max:80})}
        ${choices('Ngày tập','day',weekdays.map((label,day)=>[day,label]).filter(([day])=>!plan.some((other,i)=>i!==index&&other.day===day)),draft.day)}</div>
        ${draft.exercises.map((entry,i)=>`<div class="plan-edit-row">
          ${choices('Bài tập '+(i+1),'exercise'+i,exercises,entry.exercise)}
          ${number('Hiệp','sets'+i,entry.sets,1,6)}${number('Lặp','reps'+i,entry.reps,1,50)}
          <button type="button" class="text-action" data-remove="${i}" ${draft.exercises.length<=1?'disabled':''}>Bỏ</button></div>`).join('')}
        ${issueBox}<div class="actions"><button type="button" class="secondary" data-add ${draft.exercises.length>=8?'disabled':''}>Bổ sung bài</button><button type="submit" class="primary">Lưu buổi</button></div>`;
    }
    function read() {
      const values=new FormData(form);
      draft.title=String(values.get('title')).trim();
      draft.day=Number(values.get('day'));
      draft.exercises=draft.exercises.map((_,i)=>({exercise:values.get('exercise'+i),sets:Number(values.get('sets'+i)),reps:Number(values.get('reps'+i))}));
    }
    draw();
    form.onclick=event=>{
      if(event.target.hasAttribute('data-add')){
        read();
        const free=exercises.find(([id])=>!draft.exercises.some(item=>item.exercise===id));
        if(!free){ctx.notify('Đã dùng hết bài tập phù hợp.');return;}
        draft.exercises.push({exercise:free[0],sets:2,reps:10});
        draw();
      }else if(event.target.hasAttribute('data-remove')){
        read();draft.exercises.splice(Number(event.target.dataset.remove),1);draw();
      }
    };
    formAction(form,async()=>{
      read();
      const next=replacePlanDay(plan,index,draft);
      ctx.update({plan:next});dialog.close();ctx.render();
    });
  }
  root.querySelector('[data-ai]').onclick=event=>requestCoach(ctx,'plan',event.currentTarget);
  root.querySelector('[data-plan-sample]').onclick=()=>{ctx.setProposal({plan:defaultPlan(profile),message:'Lịch mẫu theo hồ sơ hiện tại.'});ctx.render();};
  root.querySelector('[data-plan-accept]')?.addEventListener('click',()=>{
    try { ctx.update({plan:proposalPlan(proposed,profile)});ctx.setProposal(null);ctx.render(); }
    catch(error) { ctx.notify(error.message); }
  });
  root.querySelector('[data-plan-reject]')?.addEventListener('click',()=>{ctx.setProposal(null);ctx.render();});
  root.querySelectorAll('[data-edit-plan]').forEach(button=>button.onclick=()=>editor(Number(button.dataset.editPlan)));
  root.querySelectorAll('[data-start-plan]').forEach(button=>button.onclick=()=>ctx.start(plan[Number(button.dataset.startPlan)]));
}
