import { sb, CATEGORIES, esc, renderHeader, requireAuth, getProfile } from './app.js';
import { REQUEST_FORM_URL } from './config.js';
async function init(){
  if(!await requireAuth()) return;
  renderHeader('request');
  const form=document.querySelector('#request');
  if(REQUEST_FORM_URL){
    const url=new URL(REQUEST_FORM_URL);
    if(url.protocol!=='https:' || !['forms.gle','docs.google.com'].includes(url.hostname)) return;
    const a=document.createElement('a'); a.href=url.href; a.className='btn';
    a.textContent='فتح استمارة الطلب'; form.before(a); return;
  }
  const profile=await getProfile();
  if(!profile){form.before('تعذر تحميل حسابك. حاوِل مرة تانية بعد تحديث الصفحة.');return;}
  form.requester_name.value=profile.full_name;
  form.category.innerHTML='<option value="">اختار القسم</option>'+CATEGORIES.map(c=>`<option value="${c.key}">${esc(c.name)}</option>`).join('')+'<option value="other">أخرى</option>';
  const id=new URLSearchParams(location.search).get('item');
  if(id && /^[0-9a-f-]{36}$/i.test(id)){
    const {data}=await sb.from('items').select('title,category').eq('id',id).maybeSingle();
    if(data){ form.item_name.value=data.title; form.category.value=data.category; }
  }
  const noQty=document.querySelector('#noQty');
  const setQty=()=>{form.quantity.disabled=noQty.checked; form.quantity.required=!noQty.checked;};
  noQty.addEventListener('change',setQty); setQty();
  form.classList.remove('hidden');
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const btn=form.querySelector('button'), notice=document.querySelector('#notice');
    btn.disabled=true; notice.textContent='جاري إرسال الطلب…';
    try {
      const body=Object.fromEntries(new FormData(form));
      for(const k of ['requester_name','item_name','details']) body[k]=body[k].trim();
      body.needed_on=body.needed_on||null; body.quantity=noQty.checked?null:Number(body.quantity);
      if(!body.requester_name || !body.item_name) throw Error('Blank fields');
      const {error}=await sb.from('requests').insert(body);
      if(error) throw error;
      form.reset(); if(profile) form.requester_name.value=profile.full_name; setQty();
      notice.textContent='تم إرسال طلبك لمسؤولة المركز.';
    } catch {notice.textContent='الطلب ما اتبعتش. راجع البيانات وحاول تاني.';}
    finally {btn.disabled=false;}
  });
}
init();
