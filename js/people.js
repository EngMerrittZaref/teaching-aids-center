import {sb,esc} from './app.js';
const $=x=>document.getElementById(x);
const DAYS={1:'الاثنين',2:'الثلاثاء',3:'الأربعاء',4:'الخميس',5:'الجمعة',6:'السبت',7:'الأحد'};
const DUTY={servant:'خادم',period:'خادم مسؤول الفترة',centre:'خادم مسؤول المركز'};
let people=[],days=[],periods=[],stageLinks=[];
export async function loadPeople(){
  const notice=$('servantNotice');
  try{
    const week=await sb.from('service_weekdays').select('isodow').order('isodow');if(week.error)throw week.error;days=week.data.map(d=>d.isodow);
    const per=await sb.from('service_periods').select('id,name,sort_order').order('sort_order');
    if(per.error)throw per.error;periods=per.data;
    
    $('periodCards').innerHTML=periods.map(x=>`<article class="req"><h3>${esc(x.name)}</h3><button type="button" class="btn line small" data-rename-period="${esc(x.id)}" data-name="${esc(x.name)}">تغيير الاسم</button><button type="button" class="btn line small" data-remove-period="${esc(x.id)}" data-name="${esc(x.name)}">حذف المرحلة</button></article>`).join('')||'<p>لسه مفيش مراحل.</p>';
    const all=[];for(let i=0;;i+=100){const {data,error}=await sb.from('profiles').select('id,full_name,username,allowed_days,active,duty,honorific,period_id,served_count').eq('role','servant').order('full_name').order('id').range(i,i+99);if(error)throw error;all.push(...data);if(data.length<100)break;}
    people=all;
    const links=await sb.from('servant_stages').select('servant_id,period_id');
    stageLinks=(links.data||[]);
    const picker=$('servantPicker');picker.innerHTML='<option value="">إضافة خادم جديد</option>'+all.map(p=>`<option value="${esc(p.id)}">${esc(p.full_name)} (${esc(p.username)})</option>`).join('');
    $('servantCards').innerHTML=all.map(p=>{
      const mine=stageLinks.filter(l=>l.servant_id===p.id).map(l=>periods.find(x=>x.id===l.period_id)).filter(Boolean).map(x=>x.name);
      const stage=mine.length?mine.join('، '):'بدون مرحلة';
      const dayList=p.allowed_days.filter(d=>days.includes(d)).map(d=>DAYS[d]).join('، ')||'لم تُحدد أيام أسبوعية';
      return `<article class="req" data-edit="${esc(p.id)}" role="button" tabindex="0"><h3>${esc(p.full_name)}</h3><p><bdi>${esc(p.username)}</bdi> · ${esc(DUTY[p.duty]||DUTY.servant)}${p.honorific?' · '+(p.honorific==='miss'?'ميس':'أنكل'):''} · ${p.active?'مفعّل':'موقوف'}</p><p><strong>المرحلة:</strong> ${esc(stage)} · <strong>الأيام:</strong> ${esc(dayList)}</p><p class="hint">دوسي على الكارت لتعديل بيانات الخادم.</p></article>`;
    }).join('')||'<p>لسه مفيش خدام مسجلين.</p>';
    renderPerson();
  }catch{notice.textContent='تعذر تحميل حسابات الخدام.';}
}
function renderPerson(){
  $('passwordOnce').classList.add('hidden');$('passwordValue').textContent='';
  const form=$('servantForm'),id=$('servantPicker').value,p=people.find(p=>p.id===id);
  form.elements.full_name.value=p?.full_name||'';form.elements.duty.value=p?.duty||'servant';form.elements.honorific.value=p?.honorific||'';form.elements.served_count.value=p?.served_count??'';form.elements.per_paper.value='';form.elements.per_supplies.value='';$('servantUsage').textContent='';$('deleteServant').hidden=!p;$('resetUsage').hidden=!p;form.elements.reset_mode.value='weekly';
  if(p)loadServantQuota(p.id);form.username.value=p?.username||'';form.username.readOnly=!!p;form.password.value='';form.password.required=!p;form.active.checked=p?.active??true;$('servantActive').hidden=!p;
  const mineIds=new Set(stageLinks.filter(l=>l.servant_id===(p?.id||'')).map(l=>l.period_id));
  $('servantStages').innerHTML=periods.map(x=>`<label class="service-day"><input type="checkbox" name="stage" value="${esc(x.id)}" ${mineIds.has(x.id)?'checked':''}>${esc(x.name)}</label>`).join('')||'<p>لسه مفيش مراحل.</p>';
  $('servantDays').innerHTML=days.map(d=>`<label class="service-day ${d===5?'friday':''}"><input type="checkbox" name="day" value="${d}" ${p?.allowed_days.includes(d)?'checked':''}>${DAYS[d]}</label>`).join('');
}
async function loadServantQuota(id){
  const usage=await sb.rpc('servant_usage',{p_servant:id});
  const q=await sb.from('servant_quotas').select('category,per_child,period_id,reset_mode').eq('servant_id',id);
  const p=people.find(x=>x.id===id);
  const rows=(q.data||[]).filter(x=>x.period_id===(p?.period_id||null));
  const f=$('servantForm');
  for(const row of rows){
    if(row.category==='paper'&&row.per_child!=null)f.elements.per_paper.value=row.per_child;
    if(row.category==='supplies'&&row.per_child!=null)f.elements.per_supplies.value=row.per_child;
  }
  const used=usage.data||{};const served=p?.served_count??0;
  if(rows.length&&rows[0].reset_mode)$('servantForm').elements.reset_mode.value=rows[0].reset_mode;
  const cap=(row)=>row.per_child!=null?Math.floor(row.per_child*served):null;
  const bits=rows.map(row=>{const c=cap(row);if(c==null)return '';const u=(used[row.category]||0);const name=row.category==='paper'?'ورقيات':'مستهلكات';return `${name}: الحد ${c} · استخدم ${u} · باقي ${Math.max(c-u,0)}`;}).filter(Boolean);
  $('servantUsage').textContent=bits.length?bits.join(' — '):'';
}

export async function loadOccasions(){
  const {data,error}=await sb.from('service_occasions').select('day,label,starts_at,segment').order('day');
  if(error){$('occasionNotice').textContent='تعذر تحميل المناسبات.';return;}
  $('occasionCards').innerHTML=data.map(o=>`<article class="req"><h3>${esc(o.label)}</h3><p><bdi>${esc(o.day)}</bdi>${o.starts_at?` · <bdi>${esc(o.starts_at.slice(0,5))}</bdi>`:''}</p>${o.segment?`<p>الفقرة: ${esc(o.segment)}</p>`:''}<button type="button" class="btn line small" data-remove="${esc(o.day)}">حذف المناسبة</button></article>`).join('')||'<p>لسه مفيش مناسبات مشتركة.</p>';
}
export function initPeople(){
  $('servantPicker').onchange=renderPerson;
  const openCard=id=>{$('servantPicker').value=id;renderPerson();$('servantForm').scrollIntoView({behavior:'smooth',block:'start'});};
  $('servantCards').onclick=e=>{const card=e.target.closest('[data-edit]');if(card)openCard(card.dataset.edit);};
  $('servantCards').onkeydown=e=>{const card=e.target.closest('[data-edit]');if(card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openCard(card.dataset.edit);}};
  $('showPassword').onclick=()=>{
    const field=$('servantForm').elements.password;
    field.type=field.type==='password'?'text':'password';
    $('showPassword').textContent=field.type==='password'?'إظهار':'إخفاء';
  };
  $('newPassword').onclick=()=>{
    const f=$('servantForm'),field=f.elements.password;
    const bytes=new Uint8Array(12);crypto.getRandomValues(bytes);
    const alphabet='abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out='';for(const b of bytes)out+=alphabet[b%alphabet.length];
    const password=out.slice(0,4)+'-'+out.slice(4,8)+'-'+out.slice(8,12);
    field.value=password;field.type='text';$('showPassword').textContent='إخفاء';
    $('servantNotice').textContent='كلمة مرور جديدة جاهزة. دوسي «حفظ الحساب» عشان تتسجل وتظهرلك تاني مع زرار النسخ.';
    $('passwordOnce').classList.add('hidden');
    f.querySelector('[type=submit]').focus();
  };
  $('copyPassword').onclick=async()=>{
    const value=$('passwordValue').textContent;
    try{await navigator.clipboard.writeText(value);$('copyPassword').textContent='تم النسخ ✓';setTimeout(()=>{$('copyPassword').textContent='نسخ كلمة المرور';},2500);}
    catch{const range=document.createRange();range.selectNodeContents($('passwordValue'));const sel=getSelection();sel.removeAllRanges();sel.addRange(range);$('copyPassword').textContent='حددي الكلمة وانسخيها';}
  };
  $('resetUsage').onclick=async()=>{
    const id=$('servantPicker').value;if(!id)return;
    if(!confirm('تصفير استهلاك الخادم ده؟ الحد هيرجع كامل من الآن.'))return;
    $('resetUsage').disabled=true;
    const {error}=await sb.from('servant_quotas').update({reset_at:new Date().toISOString()}).eq('servant_id',id);
    $('servantNotice').textContent=error?'تعذر التصفير.':'تم تصفير الاستهلاك.';
    if(!error)await loadServantQuota(id);
    $('resetUsage').disabled=false;
  };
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
      const chosenStages=[...f.querySelectorAll('input[name=stage]:checked')].map(x=>x.value);
      const periodId=chosenStages[0]||null;
      if(id){
        const pr=await sb.from('profiles').update({period_id:periodId}).eq('id',id);
        if(pr.error)throw Error('period');
        await sb.from('servant_stages').delete().eq('servant_id',id);
        if(chosenStages.length){const ins=await sb.from('servant_stages').insert(chosenStages.map(pid=>({servant_id:id,period_id:pid})));if(ins.error)throw Error('stages');}
      }
      if(id){
        const sc=f.elements.served_count.value.trim();
        const pr2=await sb.from('profiles').update({served_count:sc===''?null:Number(sc)}).eq('id',id);
        if(pr2.error)throw Error('served');
      }
      if(id&&periodId){
        for(const [cat,perField] of [['paper','per_paper'],['supplies','per_supplies']]){
          const per=f.elements[perField].value.trim();
          if(per===''){await sb.from('servant_quotas').delete().eq('servant_id',id).eq('period_id',periodId).eq('category',cat);continue;}
          const up=await sb.from('servant_quotas').upsert({servant_id:id,period_id:periodId,category:cat,max_units:null,per_child:Number(per),reset_mode:f.elements.reset_mode.value},{onConflict:'servant_id,period_id,category'});
          if(up.error)throw Error('quota');
        }
      }
      if(id&&password){const reset=await sb.functions.invoke('servant-admin',{body:{action:'reset',id,password}});if(reset.error||!reset.data?.ok){await loadPeople();notice.textContent='اتحفظت بيانات الحساب، لكن كلمة المرور ما اتغيرتش.';return;}}
      await loadPeople();
      notice.textContent=honorificSaved?'تم حفظ الحساب.':'اتحفظ الحساب، لكن اللقب ما اتحفظش. افتحي الحساب تاني واحفظيه.';
      if(password){$('passwordValue').textContent=password;$('passwordOnce').classList.remove('hidden');$('copyPassword').textContent='نسخ كلمة المرور';$('passwordOnce').scrollIntoView({behavior:'smooth',block:'center'});}
    }catch{notice.textContent='تعذر حفظ الحساب. راجعي البيانات وتأكدي إن اسم المستخدم مش مكرر.';}
    finally{f.password.value='';btn.disabled=false;}
  };
  $('periodForm').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;
    const {error}=await sb.from('service_periods').insert({name:f.name.value.trim(),sort_order:100});
    $('periodNotice').textContent=error?'تعذر حفظ الفترة. اتأكدي إن الاسم مش مكرر.':'تم حفظ الفترة.';
    if(!error){f.reset();await loadPeople();}
    b.disabled=false;
  };
  $('periodCards').onclick=async e=>{
    const rn=e.target.closest('[data-rename-period]');
    if(rn){
      const name=(prompt('الاسم الجديد للمرحلة:',rn.dataset.name)||'').trim();
      if(!name||name===rn.dataset.name)return;
      const {error}=await sb.from('service_periods').update({name}).eq('id',rn.dataset.renamePeriod);
      $('periodNotice').textContent=error?'تعذر تغيير الاسم.':'تم تغيير الاسم.';
      if(!error)await loadPeople();
      return;
    }
    const b=e.target.closest('[data-remove-period]');if(!b)return;
    if(!confirm(`حذف فترة «${b.dataset.name}»؟ الخدام المرتبطين بيها هيبقوا بدون فترة، وحدود الاستهلاك بتاعتهم هتتمسح.`))return;
    b.disabled=true;
    const {error}=await sb.from('service_periods').delete().eq('id',b.dataset.removePeriod);
    $('periodNotice').textContent=error?'تعذر حذف الفترة.':'تم حذف الفترة.';
    if(!error)await loadPeople(); else b.disabled=false;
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
