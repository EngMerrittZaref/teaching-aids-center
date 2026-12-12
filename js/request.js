import { sb, CATEGORIES, esc, renderHeader, requireAuth, getProfile } from './app.js';
import { REQUEST_FORM_URL } from './config.js';
const MAX_ITEMS=30;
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
  const area=document.querySelector('#requestItems'), add=document.querySelector('#addItem');
  const notice=document.querySelector('#notice'), submit=form.querySelector('button[type=submit]');
  const options='<option value="">اختار القسم</option>'+CATEGORIES.map(c=>`<option value="${c.key}">${esc(c.name)}</option>`).join('')+'<option value="other">أخرى</option>';
  let rowId=0;
  const qtyFormat=new Intl.NumberFormat('ar-EG');
  function refresh(){
    const count=area.children.length;
    Array.from(area.children).forEach((row,i)=>{
      row.querySelector('legend').textContent=`الاحتياج ${qtyFormat.format(i+1)}`;
      row.querySelector('.remove-line').hidden=count===1;
    });
    add.disabled=count>=MAX_ITEMS;
    document.querySelector('#itemLimit').hidden=count<MAX_ITEMS;
  }
  function line(prefill,focus=false){
    if(area.children.length>=MAX_ITEMS)return;
    const row=document.createElement('fieldset');row.className='line-card';
    const inputId=`request-section-${++rowId}`;
    row.innerHTML=`<legend></legend><button type="button" class="btn line small remove-line">حذف الاحتياج</button>
    <div class="field"><label for="${inputId}">القسم</label><select id="${inputId}" data-field="category" required>${options}</select></div>
    <label class="field"><strong>الاحتياج</strong><input data-field="item_name" type="text" maxlength="160" required></label>
    <label class="field"><strong>العدد</strong><input data-field="quantity" type="number" min="1" max="99999" step="1" required></label>
    <label class="no-qty"><input data-field="none" type="checkbox"> لا يوجد عدد محدد</label>
    <label class="field"><strong>التفاصيل</strong><textarea data-field="details" maxlength="1500" placeholder="مثلاً: اسم الدرس أو المناسبة، والمقاس أو اللون لو مهم."></textarea></label>`;
    const field=k=>row.querySelector(`[data-field=${k}]`);
    if(prefill){field('category').value=prefill.category;field('item_name').value=prefill.title;}
    field('none').onchange=()=>{field('quantity').disabled=field('none').checked;field('quantity').required=!field('none').checked;};
    row.querySelector('.remove-line').onclick=()=>{
      if(area.children.length===1)return;
      const next=row.nextElementSibling||row.previousElementSibling;row.remove();refresh();
      (next?.querySelector('select')||add).focus();
    };
    area.append(row);refresh();if(focus)field('category').focus();
  }
  const id=new URLSearchParams(location.search).get('item');
  let prefill;
  if(id && /^[0-9a-f-]{36}$/i.test(id)) {const {data}=await sb.from('items').select('title,category').eq('id',id).maybeSingle();prefill=data;}
  line(prefill);add.onclick=()=>line(null,true);
  form.classList.remove('hidden');
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    submit.disabled=true;notice.textContent='جاري إرسال الطلب…';
    try {
      const items=[...area.children].map(row=>{
        const field=k=>row.querySelector(`[data-field=${k}]`);
        const item_name=field('item_name').value.trim(); if(!item_name)throw Error('Blank need');
        return {category:field('category').value,item_name,quantity:field('none').checked?null:Number(field('quantity').value),details:field('details').value.trim()};
      });
      const {error}=await sb.from('requests').insert({period:form.period.value,needed_on:form.needed_on.value||null,items});
      if(error) throw error;
      form.reset();form.requester_name.value=profile.full_name;area.replaceChildren();line();
      notice.textContent='تم إرسال طلبك بكل احتياجاته لمسؤولة المركز.';
    } catch {notice.textContent='الطلب ما اتبعتش. راجع البيانات وحاول تاني.';}
    finally {submit.disabled=false;}
  });
}
init();
