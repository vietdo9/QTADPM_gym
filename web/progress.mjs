import {catalog,countMetric,localDay,validDay,weekDays} from './model.mjs';
import {dayLabel,choices,esc,pageHead} from './ui.mjs';
import {requestCoach} from './planning.mjs';

const metrics = totals=>`<div class="metrics">${[['Buổi tập',totals.workouts],['Hiệp đã ghi',totals.sets],['Lần lặp',totals.reps]].map(([label,value])=>
  `<div class="card metric"><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>`;

export function summarizeWeek(history,plan,date=new Date()) {
  const anchor=new Date(date);
  if(!Number.isFinite(anchor.getTime()))throw Error('Ngày tổng kết không hợp lệ.');
  const week=weekDays(anchor);
  const records=history.filter(item=>item.date>=week[0].key&&item.date<=week.at(-1).key);
  const days=week.map((day,index)=>{
    const sessions=records.filter(item=>item.date===day.key);
    const metrics=countMetric(sessions);
    return {...day,sets:metrics.sets,reps:metrics.reps,load:metrics.load,workouts:sessions.length,scheduled:plan.some(entry=>entry.day===index)};
  });
  const totals=countMetric(records);
  const scheduled=days.filter(day=>day.scheduled).length;
  const completed=days.filter(day=>day.scheduled&&day.workouts>0).length;
  const missed=scheduled-completed;
  const extraWorkouts=records.filter(item=>!plan.some(entry=>entry.day===((new Date(item.date+'T12:00:00').getDay()+6)%7))).length;
  return {records,days,totals,scheduled,completed,missed,extraWorkouts,completionRate:scheduled?Math.round(completed/scheduled*100):0};
}

export function filterHistory(history,filters={}) {
  const {from='',to='',exercise=''}=filters&&typeof filters==='object'?filters:{};
  if(!Array.isArray(history)||(from&&!validDay(from))||(to&&!validDay(to))||(from&&to&&from>to)||
    (exercise&&!Object.hasOwn(catalog,exercise)))return [];
  return history.filter(item=>(!from||item.date>=from)&&(!to||item.date<=to)&&
    (!exercise||item.items.some(block=>block.exercise===exercise)))
    .sort((a,b)=>b.date.localeCompare(a.date)||String(b.at||'').localeCompare(String(a.at||'')));
}

export function mountHome(root,ctx) {
  const {history,plan}=ctx.state;
  const summary=summarizeWeek(history,plan);
  const day=(new Date().getDay()+6)%7;
  const next=plan.find(item=>item.day>=day) || plan[0];
  const week=weekDays();
  const recent=summary.records;
  root.innerHTML=pageHead('Chào '+esc(ctx.account.name),'Theo dõi giáo án và tiến độ trong tuần này.')+
    `<section class="hero"><div><p class="eyebrow">Giáo án của bạn</p><h2>${esc(next.title)}</h2><p>${next.exercises.length} bài tập · ${ctx.state.profile.minutes} phút</p>
    <div class="actions"><button type="button" class="primary" data-begin>${ctx.draft?'Tiếp tục buổi tập':'Bắt đầu tập'}</button><a href="#plan" class="secondary">Xem giáo án</a></div></div></section>`+
    metrics(summary.totals)+`<section class="card week-summary"><h2>Tiến độ tuần</h2>
      <p>${summary.completed}/${summary.scheduled} buổi theo lịch · ${summary.totals.sets} hiệp · ${summary.totals.reps} lần lặp · ${summary.totals.load} kg tổng khối lượng</p>
      <progress max="${Math.max(1,summary.scheduled)}" value="${summary.completed}" aria-label="Hoàn thành ${summary.completionRate}% số buổi theo lịch"></progress>
      <strong>${summary.completionRate}%</strong></section><section class="card"><h2>Lịch tuần này</h2><div class="week-strip">${week.map((item,index)=>{
      const done=recent.some(workout=>workout.date===item.key);
      const scheduled=plan.some(entry=>entry.day===index);
      return `<div class="week-day ${done?'done':scheduled?'scheduled':''}"><small>${esc(item.title)}</small><strong>${item.number}</strong>
        <span aria-label="${done?'Đã tập':scheduled?'Có lịch tập':'Ngày nghỉ'}">${done?'✓':scheduled?'•':'–'}</span></div>`;
    }).join('')}</div></section>`;
  root.querySelector('[data-begin]').onclick=()=>ctx.start(next);
}

export function mountProgress(root,ctx) {
  const {history}=ctx.state;
  const summary=summarizeWeek(history,ctx.state.plan);
  const week=weekDays();
  const entries=summary.records;
  const days=summary.days;
  const peak=Math.max(1,...days.map(day=>day.sets));
  root.innerHTML=pageHead('Tiến độ','Xem các buổi tập và kết quả đã ghi.',
    '<button type="button" class="primary" data-ai-review>Tổng kết tuần bằng AI</button>')+
    metrics(summary.totals)+`<section class="card"><h2>Tuần này</h2><p>${summary.completed} trên ${summary.scheduled} buổi theo lịch · ${summary.completionRate}% hoàn thành · ${summary.missed} buổi chưa hoàn thành · ${summary.extraWorkouts} buổi ngoài lịch · ${summary.totals.load} kg tổng khối lượng</p>
      <progress max="${Math.max(1,summary.scheduled)}" value="${summary.completed}" aria-label="Hoàn thành ${summary.completionRate}% số buổi theo lịch"></progress></section>
      <section class="card"><h2>Số hiệp theo ngày</h2><div class="chart">
        ${days.map(day=>`<div aria-label="${esc(day.title)}, ${day.workouts} buổi, ${day.sets} hiệp, ${day.load} kg"><span>${day.sets}</span><i style="--bar:${day.sets/peak*100}%"></i><small>${day.number}</small></div>`).join('')}
      </div></section><section class="card history"><h2>Nhật ký tập</h2><div class="fields">
        <label>Từ ngày<input type="date" name="from"></label><label>Đến ngày<input type="date" name="to" max="${localDay()}"></label>
        ${choices('Bài tập','exercise',[['','Tất cả'],...Object.entries(catalog).map(([id,entry])=>[id,entry[0]])],'')}</div>
        <div data-sessions></div></section>`;
  const list=root.querySelector('[data-sessions]');
  function render() {
    const from=root.querySelector('[name=from]').value;
    const to=root.querySelector('[name=to]').value;
    const exercise=root.querySelector('[name=exercise]').value;
    const match=filterHistory(history,{from,to,exercise});
    list.innerHTML=match.length?match.map(item=>`<details class="audit-workout"><summary><strong>${esc(item.title)}</strong>
      <span class="muted">${dayLabel(item.date)} · ${esc(item.difficulty)} · ${countMetric([item]).sets} hiệp</span></summary>
      ${item.items.map(block=>`<div class="audit-exercise"><strong>${esc(catalog[block.exercise][0])}</strong>
        <span>${block.sets.map((set,i)=>'Hiệp '+(i+1)+' · '+set.reps+' lần'+(set.kg?' · '+set.kg+' kg':'')).join(' / ')}</span></div>`).join('')}
      </details>`).join(''):'<p class="muted">Chưa có buổi tập phù hợp.</p>';
  }
  root.querySelector('.history').onchange=render;
  root.querySelector('[data-ai-review]').onclick=event=>requestCoach(ctx,'review',event.currentTarget);
  render();
}
