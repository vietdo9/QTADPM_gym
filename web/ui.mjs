export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const dayLabel = key => typeof key === 'string' ? key.split('-').reverse().join('/') : '';
export const field = (label,name,{type='text',value='',min='',max='',required=true,attrs=''}={}) => `<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" ${min!==''?`minlength="${min}"`:''} ${max!==''?`maxlength="${max}"`:''} ${required?'required':''} ${attrs}></label>`;
export const choices = (label,name,options,selected) => `<label>${label}<select name="${name}">${options.map(([key,text])=>`<option value="${esc(key)}" ${String(key)===String(selected)?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
export const pageHead = (title,description,action='') => `<header class="page-head"><div><h1>${title}</h1><p class="muted">${description}</p></div>${action}</header>`;
export const issueBox = '<p class="form-error" role="alert" data-problem hidden></p>';
export function formAction(form, handler, alert=error=>{throw error;}) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button=form.querySelector('button[type="submit"],button:not([type])'), message=form.querySelector('[data-problem]');
    if(button?.disabled)return; if(message)message.hidden=true; if(button)button.disabled=true;
    try { await handler(Object.fromEntries(new FormData(form))); }
    catch(error) { if(message){message.hidden=false;message.textContent=error.message;}else alert(error); }
    finally {if(button)button.disabled=false;}
  });
}
