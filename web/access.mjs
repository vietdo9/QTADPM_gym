import {field,formAction,issueBox,esc} from './ui.mjs';

export function mountAccess(root,{isAndroid,server,authenticate}) {
  function screen(register) {
    root.innerHTML = `<main class="access"><section class="access-art"><div class="logo">N<span>Nhịp Tập</span></div>
      <div><p class="muted">Lịch tập và nhật ký của bạn</p><h1>Từng buổi tập,<br>một nhịp tiến bộ.</h1></div></section>
      <section class="access-panel"><h2>${register?'Tạo tài khoản':'Đăng nhập'}</h2>
      <p class="muted">${register?'Lưu giáo án và nhật ký trên cả web và Android.':'Tiếp tục kế hoạch tập luyện của bạn.'}</p>
      <form class="form-stack">
      ${isAndroid?field('Máy chủ HTTPS','server',{type:'url',value:server,attrs:'placeholder="https://..."'}):''}
      ${register?field('Tên hiển thị','name',{max:60,attrs:'autocomplete="nickname"'}):''}
      ${field('Tên đăng nhập','username',{min:3,max:30,attrs:'autocomplete="username" autocapitalize="none" pattern="[a-zA-Z0-9_]{3,30}"'})}
      ${field('Mật khẩu','password',{type:'password',min:8,max:128,attrs:'autocomplete="'+(register?'new-password':'current-password')+'"'})}
      ${register?field('Nhập lại mật khẩu','confirm',{type:'password',min:8,max:128,attrs:'autocomplete="new-password"'}):''}
      ${issueBox}<button class="primary" type="submit">${register?'Đăng ký':'Đăng nhập'}</button></form>
      <button type="button" class="text-action" data-alternate>${register?'Đã có tài khoản? Đăng nhập':'Chưa có tài khoản? Đăng ký'}</button>
      </section></main>`;
    root.querySelector('[data-alternate]').onclick = ()=>screen(!register);
    formAction(root.querySelector('form'),data=>authenticate(register,data));
  }
  screen(false);
}

export function mountPassword(root,{api,account,leave,notify}) {
  root.innerHTML = `<section class="card narrow"><h2>Đổi mật khẩu</h2><p class="muted">@${esc(account.username)}</p>
    <form class="form-stack">
      ${field('Mật khẩu hiện tại','current',{type:'password',min:8,max:128,attrs:'autocomplete="current-password"'})}
      ${field('Mật khẩu mới','password',{type:'password',min:8,max:128,attrs:'autocomplete="new-password"'})}
      ${field('Nhập lại mật khẩu mới','confirm',{type:'password',min:8,max:128,attrs:'autocomplete="new-password"'})}
      ${issueBox}<button class="primary" type="submit">Lưu mật khẩu</button>
    </form></section>`;
  formAction(root.querySelector('form'),async data=>{
    await api('password',data);
    leave();
    notify('Đã đổi mật khẩu. Hãy đăng nhập lại.');
  });
}
