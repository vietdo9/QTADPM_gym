import {catalog,difficulties,localDay} from './model.mjs';
import {choices,esc,formAction,issueBox,pageHead} from './ui.mjs';
import {REST_PRESETS,canAddSet,canRemoveSet,formatRestClock,lastSetRequiresConfirmation,normalizeRestDuration,normalizeSet,normalizeSetCount,restDeadline,secondsRemaining,validSetInput} from './workout_state.mjs';

export function makeDraft(plan) {
  return {title:plan.title,rest:60,restUntil:0,difficulty:'Vừa',items:plan.exercises.map(item=>({
    exercise:item.exercise,defaultReps:validSetInput('reps',item.reps)?item.reps:1,
    sets:Array.from({length:normalizeSetCount(item.sets)},()=>normalizeSet({reps:item.reps,kg:0,done:false},1))
  }))};
}
export function attachSquats(draft,count) {
  if (!draft || !Number.isInteger(count) || count<1) return false;
  const squat = draft.items.find(item=>item.exercise==='squat');
  const slot = squat?.sets.find(set=>!set.done);
  if (!slot) return false;
  Object.assign(slot,{done:true,reps:Math.min(count,200)});
  return true;
}
export function mountWorkout(root,ctx) {
  const draft=ctx.draft;
  if(!draft){
    root.innerHTML=pageHead('Buổi tập','Chọn một buổi từ giáo án để bắt đầu.')+'<a class="primary" href="#plan">Mở giáo án</a>';
    return;
  }
  function draw() {
    root.innerHTML=pageHead(esc(draft.title),'Đánh dấu những hiệp đã tập và lưu kết quả.')+`<div class="card rest-bar">
      <div><small>Giờ nghỉ</small><output data-clock></output></div>
      <label>Thời lượng<select data-rest-duration>${REST_PRESETS.map(time=>`<option value="${time}" ${draft.rest===time?'selected':''}>${time} giây</option>`).join('')}</select></label>
      <button class="secondary" data-start-rest>Bắt đầu nghỉ</button></div>
      <form data-workout class="form-stack">${draft.items.map((item,i)=>`<fieldset class="card workout-item">
        <legend>${esc(catalog[item.exercise][0])}</legend>${item.sets.map((set,j)=>`<div class="set-row" data-i="${i}" data-j="${j}">
          <label class="check-set"><input type="checkbox" data-kind="done" ${set.done?'checked':''}> Hiệp ${j+1}</label>
          <label>Lần lặp<input type="number" data-kind="reps" min="1" max="200" step="1" value="${set.reps}" required></label>
          <label>Mức tạ (kg)<input type="number" data-kind="kg" min="0" max="500" step="0.25" value="${set.kg}" required></label></div>`).join('')}
        <div class="actions"><button type="button" class="secondary" data-add-set="${i}" ${canAddSet(item.sets)?'':'disabled'}>Thêm hiệp</button>
        <button type="button" class="text-action" data-remove-set="${i}" ${canRemoveSet(item.sets)?'':'disabled'}>Bớt hiệp</button>
        ${item.exercise==='squat'?'<a class="text-action" href="#camera">Đếm squat qua camera</a>':''}</div></fieldset>`).join('')}
      ${choices('Cảm nhận','difficulty',difficulties.map(value=>[value,value]),draft.difficulty)}
      ${issueBox}<div class="actions"><button class="primary" type="submit">Lưu buổi tập</button><button type="button" class="secondary" data-discard>Bỏ buổi</button></div></form>`;
    root.querySelector('[data-rest-duration]').onchange=event=>{draft.rest=normalizeRestDuration(event.target.value);ctx.saveDraft();};
    root.querySelector('[data-start-rest]').onclick=()=>{draft.restUntil=restDeadline(draft.rest);ctx.saveDraft();clock();};
    const form=root.querySelector('form');
    form.addEventListener('input',event=>{
      const input=event.target;
      const row=input.closest('[data-i][data-j]');
      if (row&&input.dataset.kind) {
        const target=draft.items[Number(row.dataset.i)].sets[Number(row.dataset.j)];
        if (input.type==='checkbox') {
          target.done=input.checked;
          if (target.done) draft.restUntil=restDeadline(draft.rest);
        } else if (input.validity.valid&&validSetInput(input.dataset.kind,input.valueAsNumber)) target[input.dataset.kind]=input.valueAsNumber;
      } else if (input.name==='difficulty') draft.difficulty=input.value;
      ctx.saveDraft();
    });
    form.addEventListener('click',event=>{
      const add=event.target.closest('[data-add-set]');
      const remove=event.target.closest('[data-remove-set]');
      if(add){
        const item=draft.items[Number(add.dataset.addSet)];
        if(!item||!canAddSet(item.sets))return;
        item.sets.push({reps:item.defaultReps,kg:item.sets.at(-1)?.kg||0,done:false});
      }else if(remove){
        const item=draft.items[Number(remove.dataset.removeSet)];
        if(!item||!canRemoveSet(item.sets))return;
        if(lastSetRequiresConfirmation(item.sets)&&!window.confirm('Bỏ hiệp đã ghi này?'))return;
        item.sets.pop();
      }else if(event.target.closest('[data-discard]')){
        if(window.confirm('Bỏ kết quả buổi tập đang nhập?'))ctx.discard();
        return;
      }else return;
      ctx.saveDraft();
      draw();
    });
    formAction(form,async()=>{
      const items=draft.items.map(item=>({exercise:item.exercise,
        sets:item.sets.filter(set=>set.done).map(({reps,kg})=>({reps,kg}))})).filter(item=>item.sets.length);
      if(!items.length) throw Error('Đánh dấu ít nhất một hiệp đã tập.');
      const now=new Date();
      ctx.record({id:crypto.randomUUID(),title:draft.title,date:localDay(now),at:now.toISOString(),difficulty:draft.difficulty,items});
    });
    clock();
  }
  function clock() {
    const output=root.querySelector('[data-clock]');
    if(!output)return;
    const remaining=secondsRemaining(draft.restUntil);
    const value=formatRestClock(remaining);
    if(output.textContent!==value)output.textContent=value;
  }
  draw();
  const tick=setInterval(clock,250);
  return ()=>clearInterval(tick);
}
