import {initialState,mergeState,validWorkout} from './model.mjs';
import {esc} from './ui.mjs';
import {mountAccess} from './access.mjs';
import {mountAdmin} from './admin.mjs';
import {mountPlan,mountProfile} from './planning.mjs';
import {mountHome,mountProgress} from './progress.mjs';
import {makeDraft,mountWorkout} from './workout.mjs';
import {mountCamera} from './camera.mjs';

const root=document.querySelector('#app'), dialog=document.querySelector('#modal');
const isAndroid=location.hostname==='mobile.nhiptap.local';
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const save=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
let endpoint=isAndroid?read('nhiptap.endpoint',''):location.origin;
let auth=read('nhiptap.auth',null);
if(auth?.server!==endpoint)auth=null;
const scoped=(kind,session=auth)=>'nhiptap.'+kind+'.'+session.server+'.'+session.account.id;
let state=auth?.account.role==='member'?read(scoped('state'),initialState()):null;
let draft=auth?.account.role==='member'?read(scoped('draft'),null):null;
let proposal=null,dispose,noticeTimer,queue=Promise.resolve(),syncStatus='Dữ liệu tài khoản';
const adminRoutes={accounts:'Tài khoản',audit:'Nhật ký thành viên',security:'Bảo mật'};
const memberRoutes={home:'Tổng quan',plan:'Giáo án',workout:'Buổi tập',camera:'Camera',progress:'Tiến độ',profile:'Hồ sơ'};

function notify(text){const node=document.querySelector('#notice');node.textContent=text;node.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>node.hidden=true,4200);}
function leave(){auth=null;state=null;draft=null;proposal=null;syncStatus='Dữ liệu tài khoản';localStorage.removeItem('nhiptap.auth');if(dialog.open)dialog.close();history.replaceState(null,'',location.pathname+location.search);render();}
async function request(route,data={},current=auth){
  let response;
  try{response=await fetch(current.server+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',...(current.token?{Authorization:'Bearer '+current.token}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(38_000)});}
  catch{throw Error('Không kết nối được máy chủ. Kiểm tra địa chỉ và kết nối mạng.');}
  const result=await response.json().catch(()=>({}));
  if(!response.ok){if(response.status===401&&current===auth)leave();throw Error(result.error||'Yêu cầu chưa thành công.');}
  return result;
}
function serverAddress(input){if(!isAndroid)return location.origin;let url;try{url=new URL(input);}catch{throw Error('Điền địa chỉ HTTPS của máy chủ.');}if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Điền địa chỉ HTTPS gốc, ví dụ https://ten-may-chu.');return url.origin;}
async function authenticate(register,data){
  const server=serverAddress(data.server),result=await request(register?'register':'login',data,{server});
  endpoint=server;auth={server,token:result.token,account:result.account};syncStatus=auth.account.role==='member'?'Đang đồng bộ':'Dữ liệu tài khoản';save('nhiptap.endpoint',server);save('nhiptap.auth',auth);
  state=result.state?mergeState(read(scoped('state'),null),result.state):null;draft=result.state?read(scoped('draft'),null):null;
  if(state)save(scoped('state'),state);history.replaceState(null,'',auth.account.role==='admin'?'#accounts':'#home');render();if(state)void flush().catch(()=>{});
}
function flush(){
  const owner=auth,task=queue.catch(()=>{}).then(async()=>{if(!owner||owner!==auth||owner.account.role!=='member')return;try{const {state:remote}=await request('sync',state,owner);if(owner!==auth)return;state=mergeState(state,remote);save(scoped('state'),state);connection('Đã đồng bộ');}catch(error){if(owner===auth)connection('Chờ đồng bộ');throw error;}});
  queue=task;return task;
}
function connection(text){syncStatus=text;const badge=document.querySelector('[data-connection]');if(badge)badge.textContent=text;}
function update(change){state={...state,...change,revision:Math.max(Date.now(),state.revision+1)};save(scoped('state'),state);connection('Đang đồng bộ');void flush().catch(()=>{});}
function saveDraft(){if(auth?.account.role!=='member')return;if(draft)save(scoped('draft'),draft);else localStorage.removeItem(scoped('draft'));}
function start(day){if(!draft)draft=makeDraft(day);else if(draft.title!==day.title&&location.hash==='#plan'){if(!window.confirm('Bắt đầu buổi khác và bỏ bản nháp hiện tại?'))return;draft=makeDraft(day);}saveDraft();location.hash='workout';}
function record(item){if(!validWorkout(item))throw Error('Kiểm tra các hiệp, số lần và mức tạ.');update({history:[item,...state.history]});draft=null;saveDraft();location.hash='progress';notify('Đã lưu buổi tập trên thiết bị.');}
function modal(title,body){if(dialog.open)dialog.close();dialog.innerHTML=`<header class="dialog-top"><h2>${esc(title)}</h2><button type="button" class="secondary" aria-label="Đóng">Đóng</button></header>${body}`;dialog.querySelector('[aria-label="Đóng"]').onclick=()=>dialog.close();dialog.showModal();return dialog;}
function render(){
  dispose?.();dispose=undefined;document.body.classList.toggle('admin',auth?.account.role==='admin');
  if(!auth){mountAccess(root,{isAndroid,server:endpoint,authenticate});return;}
  const active=auth,admin=active.account.role==='admin',routes=admin?adminRoutes:memberRoutes,home=admin?'accounts':'home';
  const candidate=location.hash.slice(1),page=Object.hasOwn(routes,candidate)?candidate:home;
  if(page!==candidate)history.replaceState(null,'','#'+page);
  root.innerHTML=`<div class="app-shell"><aside class="rail"><a class="logo" href="#${home}">N<span>Nhịp Tập</span></a><nav aria-label="Điều hướng">${Object.entries(routes).map(([id,label])=>`<a href="#${id}" ${id===page?'aria-current="page"':''}>${label}</a>`).join('')}</nav><p class="rail-mode">${admin?'QUẢN TRỊ':'TẬP LUYỆN'}</p></aside><section class="workspace"><header class="top"><span class="status" data-connection>${admin?'Quản trị viên':syncStatus}</span><div class="actions"><span class="user-name">${esc(active.account.name)}</span><button data-logout class="secondary" type="button">Đăng xuất</button></div></header><main id="page"></main></section></div>`;
  root.querySelector('[data-logout]').onclick=()=>{void request('logout',{},active).catch(()=>{});leave();};
  const content=root.querySelector('#page'),ctx={state,draft,proposal,account:active.account,render,notify,modal,leave,flush,update,start,record,saveDraft,
    discard(){draft=null;saveDraft();location.hash='plan';},setProposal(value){if(auth===active)proposal=value;},api:(name,data)=>auth===active?request(name,data,active):Promise.reject(Error('Phiên đã thay đổi.'))};
  if(admin){void mountAdmin(content,ctx,page);return;}
  const pages={home:mountHome,plan:mountPlan,workout:mountWorkout,camera:mountCamera,progress:mountProgress,profile:mountProfile};
  dispose=pages[page](content,ctx);
}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);});
window.addEventListener('online',()=>void flush().then(()=>{if(['#home','#progress','#plan'].includes(location.hash))render();}).catch(()=>{}));
window.addEventListener('pagehide',()=>dispose?.());
render();
if(auth?.account.role==='member')void flush().then(()=>{if(['#home','#progress','#plan'].includes(location.hash))render();}).catch(()=>{});else if(auth)void request('session').catch(()=>{});
