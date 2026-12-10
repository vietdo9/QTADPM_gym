export const catalog = {
  squat: ['Squat', 'Chân và mông', 'body'], pushup: ['Chống đẩy', 'Ngực và tay sau', 'body'],
  bridge: ['Glute bridge', 'Mông', 'body'], lunge: ['Reverse lunge', 'Chân', 'body'],
  deadbug: ['Dead bug', 'Cơ bụng', 'body'], row: ['Dumbbell row', 'Lưng và tay trước', 'dumbbell'],
  press: ['Dumbbell press', 'Vai và tay sau', 'dumbbell'], rdl: ['Romanian deadlift', 'Đùi sau và mông', 'dumbbell']
};
export const weekdays = ['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
export const goals = ['Duy trì thói quen','Tăng sức mạnh','Tăng cơ','Cải thiện thể lực'];
export const levels = ['Mới bắt đầu','Đã tập đều'];
export const equipment = {body:'Tập với trọng lượng cơ thể',dumbbell:'Có tạ đơn'};
export const difficulties = ['Nhẹ','Vừa','Khó'];
export const defaults = {goal:goals[0],level:levels[0],gear:'body',days:3,minutes:35};
export const localDay = (date = new Date()) => [date.getFullYear(),date.getMonth()+1,date.getDate()].map((n,i)=>String(n).padStart(i?2:4,'0')).join('-');
export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}
export function weekDays(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return weekdays.map((title,index) => { const day = new Date(monday); day.setDate(monday.getDate()+index); return {key:localDay(day),number:day.getDate(),title}; });
}
export const countMetric = records => records.reduce((total, workout) => {
  total.workouts++;
  for (const item of workout.items) for (const set of item.sets) { total.sets++; total.reps += set.reps; total.load += set.reps * set.kg; }
  return total;
}, {workouts:0,sets:0,reps:0,load:0});
export function defaultPlan(profile = defaults) {
  const exercises = [['squat','pushup','bridge','deadbug'],['lunge','row','press','deadbug'],['squat','rdl','pushup','bridge'],['lunge','press','bridge'],['squat','row','deadbug']];
  const body = {row:'bridge',press:'pushup',rdl:'lunge'};
  const slots = [[0],[0,3],[0,2,4],[0,1,3,5],[0,1,2,4,5]][profile.days-1];
  return slots.map((day,index) => ({day,title:['Toàn thân A','Toàn thân B','Toàn thân C','Chân và cơ bụng','Toàn thân D'][index],
    exercises:exercises[index].slice(0,profile.minutes>=30?4:3).map(exercise=>({exercise:profile.gear==='body'?(body[exercise]||exercise):exercise,sets:profile.level==='Đã tập đều'?3:2,reps:profile.goal==='Tăng sức mạnh'?8:10}))}));
}
export const initialState = () => ({profile:{...defaults},plan:defaultPlan(),history:[],revision:0});
export function mergeState(local, remote) {
  if (!local) return remote;
  const freshest = Number(local.revision) > Number(remote.revision) ? local : remote;
  const sessions = new Map([...local.history,...remote.history].map(entry=>[entry.id,entry]));
  return {...freshest, history:[...sessions.values()].sort((a,b)=>b.at.localeCompare(a.at))};
}
const int = (value,min,max) => Number.isInteger(value)&&value>=min&&value<=max;
export const shortText = (value,max) => typeof value==='string'&&value.trim().length>0&&value.length<=max;
export const validProfile = value => value&&goals.includes(value.goal)&&levels.includes(value.level)&&Object.hasOwn(equipment,value.gear)&&int(value.days,1,5)&&int(value.minutes,15,90);
export function validPlan(plan) {
  return Array.isArray(plan)&&plan.length>=1&&plan.length<=5&&new Set(plan.map(day=>day?.day)).size===plan.length&&plan.every(day=>day&&int(day.day,0,6)&&shortText(day.title,80)&&Array.isArray(day.exercises)&&day.exercises.length>=1&&day.exercises.length<=8&&new Set(day.exercises.map(item=>item?.exercise)).size===day.exercises.length&&day.exercises.every(item=>item&&Object.hasOwn(catalog,item.exercise)&&int(item.sets,1,6)&&int(item.reps,1,50)));
}
export const validWorkout = item => item&&typeof item.id==='string'&&/^[\w-]{1,40}$/.test(item.id)&&validDay(item.date)&&typeof item.at==='string'&&item.at.length<=32&&Number.isFinite(Date.parse(item.at))&&shortText(item.title,80)&&difficulties.includes(item.difficulty)&&Array.isArray(item.items)&&item.items.length>=1&&item.items.length<=8&&new Set(item.items.map(part=>part?.exercise)).size===item.items.length&&item.items.every(part=>part&&Object.hasOwn(catalog,part.exercise)&&Array.isArray(part.sets)&&part.sets.length>=1&&part.sets.length<=10&&part.sets.every(set=>set&&int(set.reps,1,200)&&typeof set.kg==='number'&&Number.isFinite(set.kg)&&set.kg>=0&&set.kg<=500));
