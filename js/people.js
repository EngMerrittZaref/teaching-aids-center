import {sb,esc} from './app.js';
const $=x=>document.getElementById(x);
const DAYS={1:'الاثنين',2:'الثلاثاء',3:'الأربعاء',4:'الخميس',5:'الجمعة',6:'السبت',7:'الأحد'};
const DUTY={servant:'خادم',period:'خادم مسؤول الفترة',centre:'خادم مسؤول المركز'};
let people=[],days=[],periods=[],stageLinks=[],sectors=[];
export async function loadPeople(){
  const notice=$('servantNotice');
  try{
    const week=await sb.from('service_weekdays').select('isodow').order('isodow');if(week.error)throw week.error;days=week.data.map(d=>d.isodow);
    const per=await sb.from('service_periods').select('id,name,sort_order,served_count,note,sector_id').order('sort_order');
    if(per.error)throw per.error;periods=per.data;
    const sec=await sb.from('sectors').select('id,name,sort_order').order('sort_order');
    sectors=sec.error?[]:sec.data;
    
    $('periodSector').innerHTML='<option value="">بدون قطاع</option>'+sectors.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    const pcard=x=>`<article class="req"><h3>${esc(x.name)}</h3>${x.note?`<p>بتشمل: ${esc(x.note)}</p>`:''}<p><strong>عدد المخدومين:</strong> ${x.served_count==null?'<span class="hint">لسه ما اتحددش</span>':esc(String(x.served_count))}</p><button type="button" class="btn line small" data-edit-period="${esc(x.id)}">تعديل الفترة</button><button type="button" class="btn line small" data-rename-period="${esc(x.id)}" data-name="${esc(x.name)}">تغيير الاسم</button><button type="button" class="btn line small" data-remove-period="${esc(x.id)}" data-name="${esc(x.name)}">حذف الفترة</button></article>`;
    const groups=[...sectors.map(s=>({name:s.name,items:periods.filter(x=>x.sector_id===s.id)})),{name:'بدون قطاع',items:periods.filter(x=>!x.sector_id||!sectors.some(s=>s.id===x.sector_id))}].filter(g=>g.items.length);
    $('periodCards').innerHTML=groups.map(g=>`<h3>${esc(g.name)}</h3>`+g.items.map(pcard).join('')).join('')||'<p>لسه مفيش فترات.</p>';
    $('sectorCards').innerHTML=sectors.map(s=>`<article class="req"><h3>${esc(s.name)}</h3><p class="hint">${periods.filter(x=>x.sector_id===s.id).length} فترة</p><button type="button" class="btn line small" data-edit-sector="${esc(s.id)}">تعديل القطاع</button><button type="button" class="btn line small" data-remove-sector="${esc(s.id)}" data-name="${esc(s.name)}">حذف القطاع</button></article>`).join('')||'<p>لسه مفيش قطاعات.</p>';
    const all=[];for(let i=0;;i+=100){const {data,error}=await sb.from('profiles').select('id,full_name,username,allowed_days,active,duty,honorific,period_id,served_count').eq('role','servant').order('full_name').order('id').range(i,i+99);if(error)throw error;all.push(...data);if(data.length<100)break;}
    people=all;
    const links=await sb.from('servant_stages').select('servant_id,period_id');
    stageLinks=(links.data||[]);
    const picker=$('servantPicker');picker.innerHTML='<option value="">إضافة خادم جديد</option>'+all.map(p=>`<option value="${esc(p.id)}">${esc(p.full_name)} (${esc(p.username)})</option>`).join('');
    $('servantCards').innerHTML=all.map(p=>{
      const mine=stageLinks.filter(l=>l.servant_id===p.id).map(l=>periods.find(x=>x.id===l.period_id)).filter(Boolean).map(x=>x.note?`${x.name} (${x.note})`:x.name);
      const stage=mine.length?mine.join('، '):'بدون فترة';
      const dayList=p.allowed_days.filter(d=>days.includes(d)).map(d=>DAYS[d]).join('، ')||'لم تُحدد أيام أسبوعية';
      return `<article class="req" data-edit="${esc(p.id)}" role="button" tabindex="0"><h3>${esc(p.full_name)}</h3><p><bdi>${esc(p.username)}</bdi> · ${esc(DUTY[p.duty]||DUTY.servant)}${p.honorific?' · '+(p.honorific==='miss'?'ميس':'أنكل'):''} · ${p.active?'مفعّل':'موقوف'}</p><p><strong>الفترة:</strong> ${esc(stage)} · <strong>الأيام:</strong> ${esc(dayList)}</p><p class="hint">دوسي على الكارت لتعديل بيانات الخادم.</p></article>`;
    }).join('')||'<p>لسه مفيش خدام مسجلين.</p>';
    renderPerson();
  }catch{notice.textContent='تعذر تحميل حسابات الخدام.';}
}
export function updateServedPreview(){
  const f=$('servantForm');if(!f)return;
  const chosen=[...f.querySelectorAll('input[name=stage]:checked')].map(x=>periods.find(p=>p.id===x.value)).filter(Boolean);
  if(!chosen.length){$('servantServed').textContent='اختاري الفترة الأول، وعدد المخدومين هيتحدد منها.';return;}
  const missing=chosen.filter(x=>x.served_count==null).map(x=>x.name);
  const total=chosen.reduce((a,x)=>a+(x.served_count||0),0);
  const bits=chosen.map(x=>`${x.name}${x.note?` (${x.note})`:''}: ${x.served_count==null?'محددش عدد المخدومين':x.served_count+' مخدوم'}`);
  const head=missing.length?'عدد المخدومين مش كامل':'عدد المخدومين '+(chosen.length>1?'(مجموع الفترات): '+total:'');
  $('servantServed').textContent=head+' — '+bits.join(' + ')+(missing.length?` · اكتبي عدد المخدومين في «تعديل الفترة» عشان الحدود تتحسب.`:'');
}
function renderPerson(){
  $('passwordOnce').classList.add('hidden');$('passwordValue').textContent='';
  const form=$('servantForm'),id=$('servantPicker').value,p=people.find(p=>p.id===id);
  form.elements.full_name.value=p?.full_name||'';form.elements.duty.value=p?.duty||'servant';form.elements.honorific.value=p?.honorific||'';form.elements.per_paper.value='';form.elements.per_supplies.value='';$('servantUsage').textContent='';$('deleteServant').hidden=!p;$('resetUsage').hidden=!p;form.elements.reset_mode.value='weekly';
  if(p)loadServantQuota(p.id);form.username.value=p?.username||'';form.username.readOnly=!!p;form.password.value='';form.password.required=!p;form.active.checked=p?.active??true;$('servantActive').hidden=!p;
  const mineIds=new Set(stageLinks.filter(l=>l.servant_id===(p?.id||'')).map(l=>l.period_id));
  const chip=x=>`<label class="service-day"><input type="checkbox" name="stage" value="${esc(x.id)}" ${mineIds.has(x.id)?'checked':''}>${esc(x.name)}${x.served_count!=null?` <span class="hint">(${esc(String(x.served_count))} مخدوم)</span>`:''}</label>`;
  const sg=[...sectors.map(s=>({name:s.name,items:periods.filter(x=>x.sector_id===s.id)})),{name:'بدون قطاع',items:periods.filter(x=>!x.sector_id||!sectors.some(s=>s.id===x.sector_id))}].filter(g=>g.items.length);
  $('servantStages').innerHTML=sg.map(g=>`<div class="stage-group"><p class="hint">${esc(g.name)}</p>${g.items.map(chip).join('')}</div>`).join('')||'<p>لسه مفيش فترات.</p>';
  updateServedPreview();
  $('servantDays').innerHTML=days.map(d=>`<label class="service-day ${d===5?'friday':''}"><input type="checkbox" name="day" value="${d}" ${p?.allowed_days.includes(d)?'checked':''}>${DAYS[d]}</label>`).join('');
}
async function loadServantQuota(id){
  const usage=await sb.rpc('servant_usage',{p_servant:id});
  const q=await sb.from('servant_quotas').select('category,per_child,period_id,reset_mode').eq('servant_id',id);
  const p=people.find(x=>x.id===id);
  const myPeriods=new Set(stageLinks.filter(l=>l.servant_id===id).map(l=>l.period_id));
  if(p?.period_id)myPeriods.add(p.period_id);
  const rows=(q.data||[]).filter(x=>myPeriods.has(x.period_id));
  const f=$('servantForm');
  for(const row of rows){
    if(row.category==='paper'&&row.per_child!=null)f.elements.per_paper.value=row.per_child;
    if(row.category==='supplies'&&row.per_child!=null)f.elements.per_supplies.value=row.per_child;
  }
  const used=usage.data||{};
  const vals=[...myPeriods].map(pid=>(periods.find(x=>x.id===pid)||{}).served_count);
  const missing=v=>v==null;
  const base=vals.length&&!vals.some(missing)?vals.reduce((a,b)=>a+b,0):null;
  if(rows.length&&rows[0].reset_mode)$('servantForm').elements.reset_mode.value=rows[0].reset_mode;
  const seen=new Set();
  const bits=rows.filter(row=>{const k=row.category;if(seen.has(k))return false;seen.add(k);return true;}).map(row=>{const c=(row.per_child!=null&&base!=null)?Math.floor(row.per_child*base):null;if(c==null)return '';const u=(used[row.category]||0);const name=row.category==='paper'?'ورقيات':'مستهلكات';return `${name}: الحد ${c} · استخدم ${u} · باقي ${Math.max(c-u,0)}`;}).filter(Boolean);
  $('servantUsage').textContent=bits.length?bits.join(' — '):(myPeriods.size&&base==null?'محددش عدد المخدومين في الفترة، فالحد مش محسوب لحد ما تكتبيه.':'');
}

export async function loadOccasions(){
  const {data,error}=await sb.from('service_occasions').select('day,label,starts_at,segment').order('day');
  if(error){$('occasionNotice').textContent='تعذر تحميل المناسبات.';return;}
  $('occasionCards').innerHTML=data.map(o=>`<article class="req"><h3>${esc(o.label)}</h3><p><bdi>${esc(o.day)}</bdi>${o.starts_at?` · <bdi>${esc(o.starts_at.slice(0,5))}</bdi>`:''}</p>${o.segment?`<p>الفقرة: ${esc(o.segment)}</p>`:''}<button type="button" class="btn line small" data-remove="${esc(o.day)}">حذف المناسبة</button></article>`).join('')||'<p>لسه مفيش مناسبات مشتركة.</p>';
}
export function initPeople(){
  $('servantPicker').onchange=renderPerson;
  $('servantStages').onchange=updateServedPreview;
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
      if(id&&chosenStages.length){
        for(const pid of chosenStages){
          for(const [cat,perField] of [['paper','per_paper'],['supplies','per_supplies']]){
            const per=f.elements[perField].value.trim();
            if(per===''){await sb.from('servant_quotas').delete().eq('servant_id',id).eq('period_id',pid).eq('category',cat);continue;}
            const up=await sb.from('servant_quotas').upsert({servant_id:id,period_id:pid,category:cat,max_units:null,per_child:Number(per),reset_mode:f.elements.reset_mode.value},{onConflict:'servant_id,period_id,category'});
            if(up.error)throw Error('quota');
          }
        }
      }
      if(id&&password){const reset=await sb.functions.invoke('servant-admin',{body:{action:'reset',id,password}});if(reset.error||!reset.data?.ok){await loadPeople();notice.textContent='اتحفظت بيانات الحساب، لكن كلمة المرور ما اتغيرتش.';return;}}
      await loadPeople();
      notice.textContent=honorificSaved?'تم حفظ الحساب.':'اتحفظ الحساب، لكن اللقب ما اتحفظش. افتحي الحساب تاني واحفظيه.';
      if(password){$('passwordValue').textContent=password;$('passwordOnce').classList.remove('hidden');$('copyPassword').textContent='نسخ كلمة المرور';$('passwordOnce').scrollIntoView({behavior:'smooth',block:'center'});}
    }catch{notice.textContent='تعذر حفظ الحساب. راجعي البيانات وتأكدي إن اسم المستخدم مش مكرر.';}
    finally{f.password.value='';btn.disabled=false;}
  };
  const resetPeriodForm=()=>{const f=$('periodForm');f.reset();f.elements.id.value='';$('periodHeading').textContent='إضافة فترة';$('periodCancel').hidden=true;};
  $('periodCancel').onclick=()=>{resetPeriodForm();$('periodNotice').textContent='';};
  $('periodForm').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type=submit]');b.disabled=true;
    const sc=f.elements.served_count.value.trim();
    const body={name:f.name.value.trim(),served_count:sc===''?null:Number(sc),note:f.elements.note.value.trim()||null,sector_id:f.elements.sector_id.value||null};
    const id=f.elements.id.value;
    const {error}=id?await sb.from('service_periods').update(body).eq('id',id):await sb.from('service_periods').insert({...body,sort_order:100});
    $('periodNotice').textContent=error?'تعذر حفظ الفترة. اتأكدي إن الاسم مش مكرر.':(id?'تم تعديل الفترة.':'تم حفظ الفترة.');
    if(!error){resetPeriodForm();await loadPeople();}
    b.disabled=false;
  };
  $('periodCards').onclick=async e=>{
    const ed=e.target.closest('[data-edit-period]');
    if(ed){
      const x=periods.find(p=>p.id===ed.dataset.editPeriod);if(!x)return;
      const f=$('periodForm');f.elements.id.value=x.id;f.elements.name.value=x.name;f.elements.served_count.value=x.served_count??'';f.elements.note.value=x.note||'';f.elements.sector_id.value=x.sector_id||'';
      $('periodHeading').textContent=`تعديل فترة «${x.name}»`;$('periodCancel').hidden=false;f.scrollIntoView({behavior:'smooth',block:'start'});f.elements.served_count.focus();
      return;
    }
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
  const resetSectorForm=()=>{const f=$('sectorForm');f.reset();f.elements.id.value='';$('sectorHeading').textContent='إضافة قطاع';$('sectorCancel').hidden=true;};
  $('sectorCancel').onclick=()=>{resetSectorForm();$('sectorNotice').textContent='';};
  $('sectorForm').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type=submit]');b.disabled=true;
    const name=f.name.value.trim(),id=f.elements.id.value;
    const {error}=id?await sb.from('sectors').update({name}).eq('id',id):await sb.from('sectors').insert({name,sort_order:100});
    $('sectorNotice').textContent=error?'تعذر حفظ القطاع. اتأكدي إن الاسم مش مكرر.':(id?'تم تعديل القطاع.':'تم حفظ القطاع.');
    if(!error){resetSectorForm();await loadPeople();}
    b.disabled=false;
  };
  $('sectorCards').onclick=async e=>{
    const ed=e.target.closest('[data-edit-sector]');
    if(ed){
      const s=sectors.find(x=>x.id===ed.dataset.editSector);if(!s)return;
      const f=$('sectorForm');f.elements.id.value=s.id;f.elements.name.value=s.name;$('sectorHeading').textContent=`تعديل قطاع «${s.name}»`;$('sectorCancel').hidden=false;f.scrollIntoView({behavior:'smooth',block:'start'});f.elements.name.focus();
      return;
    }
    const b=e.target.closest('[data-remove-sector]');if(!b)return;
    if(!confirm(`حذف قطاع «${b.dataset.name}»؟ الفترات اللي جواه هتبقى «بدون قطاع» ومش هتتمسح.`))return;
    b.disabled=true;
    const {error}=await sb.from('sectors').delete().eq('id',b.dataset.removeSector);
    $('sectorNotice').textContent=error?'تعذر حذف القطاع.':'تم حذف القطاع.';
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
