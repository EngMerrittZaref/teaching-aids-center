import {sb,esc} from './app.js';
const $=x=>document.getElementById(x);
const DAYS={1:'الاثنين',2:'الثلاثاء',3:'الأربعاء',4:'الخميس',5:'الجمعة',6:'السبت',7:'الأحد'};
const DUTY={servant:'خادم',period:'خادم مسؤول الفترة',centre:'خادم مسؤول المركز'};
let people=[],days=[];
export async function loadPeople(){
  const notice=$('servantNotice');
  try{
    const week=await sb.from('service_weekdays').select('isodow').order('isodow');if(week.error)throw week.error;days=week.data.map(d=>d.isodow);
    const all=[];for(let i=0;;i+=100){const {data,error}=await sb.from('profiles').select('id,full_name,username,allowed_days,active,duty,honorific').eq('role','servant').order('full_name').order('id').range(i,i+99);if(error)throw error;all.push(...data);if(data.length<100)break;}
    people=all;const picker=$('servantPicker');picker.innerHTML='<option value="">إضافة خادم جديد</option>'+all.map(p=>`<option value="${esc(p.id)}">${esc(p.full_name)} (${esc(p.username)})</option>`).join('');
    $('servantCards').innerHTML=all.map(p=>`<article class="req"><h3>${esc(p.full_name)}</h3><p><bdi>${esc(p.username)}</bdi> · ${esc(DUTY[p.duty]||DUTY.servant)}${p.honorific?' · '+(p.honorific==='miss'?'ميس':'أنكل'):''} · ${p.active?'مفعّل':'موقوف'} · ${p.allowed_days.filter(d=>days.includes(d)).map(d=>DAYS[d]).join('، ')||'لم تُحدد أيام أسبوعية'}</p></article>`).join('')||'<p>لسه مفيش خدام مسجلين.</p>';
    renderPerson();
  }catch{notice.textContent='تعذر تحميل حسابات الخدام.';}
}
function renderPerson(){
  const form=$('servantForm'),id=$('servantPicker').value,p=people.find(p=>p.id===id);
  form.elements.full_name.value=p?.full_name||'';form.elements.duty.value=p?.duty||'servant';form.elements.honorific.value=p?.honorific||'';$('deleteServant').hidden=!p;form.username.value=p?.username||'';form.username.readOnly=!!p;form.password.value='';form.password.required=!p;form.active.checked=p?.active??true;$('servantActive').hidden=!p;
  $('servantDays').innerHTML=days.map(d=>`<label class="service-day ${d===5?'friday':''}"><input type="checkbox" name="day" value="${d}" ${p?.allowed_days.includes(d)?'checked':''}>${DAYS[d]}</label>`).join('');
}
export async function loadOccasions(){
  const {data,error}=await sb.from('service_occasions').select('day,label,starts_at,segment').order('day');
  if(error){$('occasionNotice').textContent='تعذر تحميل المناسبات.';return;}
  $('occasionCards').innerHTML=data.map(o=>`<article class="req"><h3>${esc(o.label)}</h3><p><bdi>${esc(o.day)}</bdi>${o.starts_at?` · <bdi>${esc(o.starts_at.slice(0,5))}</bdi>`:''}</p>${o.segment?`<p>الفقرة: ${esc(o.segment)}</p>`:''}<button type="button" class="btn line small" data-remove="${esc(o.day)}">حذف المناسبة</button></article>`).join('')||'<p>لسه مفيش مناسبات مشتركة.</p>';
}
export function initPeople(){
  $('servantPicker').onchange=renderPerson;
  $('deleteServant').onclick=async()=>{
    const id=$('servantPicker').value,p=people.find(x=>x.id===id);if(!p)return;
    if(!confirm(`حذف حساب «${p.full_name}» نهائيًا؟ مش هيقدر يدخل الموقع تاني، وده مش بيتراجع.`))return;
    $('deleteServant').disabled=true;
    const {error}=await sb.rpc('delete_servant',{p_id:id});
    if(error){$('servantNotice').textContent=error.message||'تعذر حذف الحساب.';$('deleteServant').disabled=false;return;}
    $('servantNotice').textContent='تم حذف الحساب.';await loadPeople();$('deleteServant').disabled=false;
  };
  $('servantForm').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,notice=$('servantNotice'),btn=f.querySelector('button');btn.disabled=true;notice.textContent='جاري الحفظ…';
    const id=$('servantPicker').value,username=f.username.value.trim().toLowerCase(),name=f.elements.full_name.value.trim(),password=f.password.value;
    const days=[...f.querySelectorAll('input[name=day]:checked')].map(x=>Number(x.value));
    const duty=f.elements.duty.value;
    const honorific=f.elements.honorific.value||null;
    try{
      if(!name)throw Error('Name');
      const {data,error}=await sb.functions.invoke('servant-admin',{body:{action:id?'edit':'create',id,username,name,days,duty,honorific,active:f.active.checked,...(!id?{password}:{})}});
      if(error||!data?.ok)throw Error('Save');
      const saveHonorific=async()=>{
        for(let attempt=0;attempt<2;attempt++){
          const filter=id?{column:'id',value:id}:{column:'username',value:username};
          const res=await sb.from('profiles').update({honorific}).eq(filter.column,filter.value);
          if(res.error)continue;
          const check=await sb.from('profiles').select('honorific').eq(filter.column,filter.value).maybeSingle();
          if(!check.error&&((check.data?.honorific??null)===honorific))return true;
        }
        return false;
      };
      const honorificSaved=await saveHonorific();
      if(id&&password){const reset=await sb.functions.invoke('servant-admin',{body:{action:'reset',id,password}});if(reset.error||!reset.data?.ok){await loadPeople();notice.textContent='اتحفظت بيانات الحساب، لكن كلمة المرور ما اتغيرتش.';return;}}
      await loadPeople();notice.textContent=honorificSaved?'تم حفظ الحساب.':'اتحفظ الحساب، لكن اللقب ما اتحفظش. افتحي الحساب تاني واحفظيه.';
    }catch{notice.textContent='تعذر حفظ الحساب. راجعي البيانات وتأكدي إن اسم المستخدم مش مكرر.';}
    finally{f.password.value='';btn.disabled=false;}
  };
  $('occasionForm').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,btn=f.querySelector('button');btn.disabled=true;
    const {error}=await sb.from('service_occasions').upsert({day:f.day.value,label:f.elements.label.value.trim(),starts_at:f.elements.starts_at.value,segment:f.elements.segment.value.trim()});
    $('occasionNotice').textContent=error?'تعذر حفظ المناسبة.':'تم حفظ المناسبة.';
    if(!error){f.reset();await loadOccasions();}btn.disabled=false;
  };
  $('occasionCards').onclick=async e=>{
    const b=e.target.closest('[data-remove]');if(!b||!confirm('حذف المناسبة من الأيام المتاحة؟ الطلبات القديمة تفضل محفوظة.'))return;
    b.disabled=true;const {error}=await sb.from('service_occasions').delete().eq('day',b.dataset.remove);
    if(error){$('occasionNotice').textContent='تعذر حذف المناسبة.';b.disabled=false;}else await loadOccasions();
  };
}
