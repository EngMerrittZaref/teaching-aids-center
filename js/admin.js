import {initCurriculum,loadCurriculum} from './curriculum.js?v=3';
import {initAnnouncements,loadAnnouncements} from './announcements.js?v=2';
import {initPeople,loadPeople,loadOccasions} from './people.js?v=9';
import {sb, CATEGORIES, catOf, esc, renderHeader, requireAdmin} from './app.js';
const $=id=>document.getElementById(id);
const PERIOD={week:'أسبوعي',occasion:'مناسبات'};
const dateFmt=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Cairo'});
const PAGE=100; let offset=0, generation=0, catalogue=[];
const requestQuery=()=>{
  let q=sb.from('requests').select('id,requester_name,period,needed_on,lesson,occasion_name,occasion_time,occasion_segment,sector,items,created_at').order('created_at',{ascending:false}).order('id');
  const lesson=$('lessonFilter').value.trim().replaceAll('\\','\\\\').replaceAll('%','\\%').replaceAll('_','\\_').replaceAll('*','');
  if(lesson)q=q.ilike('lesson',`%${lesson}%`);
  if($('filter').value)q=q.eq('period',$('filter').value);
  return q;
};
const sectionName=key=>key==='other'?'أخرى':catOf(key).name;
const STATE={pending:'في انتظار الموافقة',approved:'تمت الموافقة',handed_over:'تم التسليم',returned:'تم الإرجاع',cancelled:'ملغي',consumed:'تم الاستهلاك',unreserved:'بدون حجز'};
const ACTION={pending:[['approved','موافقة'],['cancelled','رفض وإتاحة العدد']],approved:[['handed_over','تسجيل التسليم'],['cancelled','إلغاء الحجز']],handed_over:[['returned','تسجيل الإرجاع'],['consumed','تسجيل الاستهلاك']]};
const HOLDS=new Set(['pending','approved','handed_over']);
function requestCard(r){
  const lines=r.items.map((i,index)=>{
    const actions=(ACTION[i.state]||[]).map(([key,label])=>`<button type="button" class="btn line small line-action" data-request="${esc(r.id)}" data-line="${index}" data-next="${key}">${label}</button>`).join('');
    return `<li><strong>${esc(i.item_name)}</strong><p>القسم: ${esc(sectionName(i.category))} · العدد: ${esc(i.quantity??'لا يوجد')}</p><p><span class="badge">${esc(STATE[i.state])}</span>${HOLDS.has(i.state)?` · المحجوز: ${esc(i.quantity)}`:''}</p>${i.details?`<p dir="auto">${esc(i.details)}</p>`:''}${actions?`<div class="line-actions">${actions}</div>`:''}</li>`;
  }).join('');
  return `<article class="req"><header><h3>${esc(r.lesson)}</h3><button type="button" class="btn line small" data-delete-request="${esc(r.id)}">حذف الطلب</button><span class="when">${esc(dateFmt.format(new Date(r.created_at)))}</span></header><p>${esc(r.requester_name)} · ${esc(PERIOD[r.period])} · تاريخ الخدمة: <bdi>${esc(r.needed_on)}</bdi></p>${r.occasion_name?`<p>المناسبة: ${esc(r.occasion_name)}${r.occasion_time?` · <bdi>${esc(r.occasion_time.slice(0,5))}</bdi>`:''}${r.sector?` · القطاع: ${esc(r.sector)}`:''}</p>${r.occasion_segment?`<p>الفقرة: ${esc(r.occasion_segment)}</p>`:''}`:''}<ol class="req-items">${lines}</ol></article>`;
}
async function takeAction(e){
  const del=e.target.closest('[data-delete-request]');
  if(del){
    if(!confirm('حذف الطلب بالكامل؟ العدد المحجوز هيرجع للمخزون، والطلب نفسه مش هيتعوض.'))return;
    del.disabled=true;
    const {error}=await sb.rpc('delete_request',{p_id:del.dataset.deleteRequest});
    if(error){$('notice').textContent='تعذر حذف الطلب.';del.disabled=false;return;}
    $('notice').textContent='تم حذف الطلب ورجّعنا العدد للمخزون.';
    catalogue=[];await loadRequests();
    return;
  }
  const button=e.target.closest('.line-action');if(!button)return;
  const next=button.dataset.next;
  if(['cancelled','returned','consumed'].includes(next) && !confirm(`${button.textContent}؟`))return;
  button.disabled=true;
  try{
    const {error}=await sb.rpc('set_request_line_state',{p_request:button.dataset.request,p_line:Number(button.dataset.line),p_next:next});
    if(error)throw error;
    await loadRequests();catalogue=[];
  }catch{$('notice').textContent='تعذر تحديث الحالة. حدّثي الصفحة وحاولي مرة تانية.';button.disabled=false;}
}
async function loadRequests(reset=true){
  const current=++generation, start=reset?0:offset;
  $('more').disabled=true; $('notice').textContent='جاري تحميل الطلبات…';
  try{
    const {data,error}=await requestQuery().range(start,start+PAGE-1);
    if(current!==generation) return;
    if(error) throw error;
    if(reset) $('results').innerHTML='';
    if(!data.length && reset) $('results').innerHTML='<p class="empty">لا توجد طلبات لهذه الفترة.</p>';
    $('results').insertAdjacentHTML('beforeend',data.map(requestCard).join(''));
    offset=start+data.length;
    $('more').classList.toggle('hidden',data.length<PAGE);
    $('export').disabled=offset===0;
    $('notice').textContent='';
  }catch{if(current===generation){$('notice').textContent='تعذر تحميل الطلبات. حاولي مرة تانية.'; if(reset){$('results').textContent=''; $('export').disabled=true;$('more').classList.add('hidden');}}}
  finally{if(current===generation) $('more').disabled=false;}
}
const csvCell=value=>{
  const s=String(value??'');
  const safe=/^\s*[=+\-@\t\r\n＝＋－＠]/u.test(s)||/^[\t\r\n]/.test(s)?"'"+s:s;
  return '"'+safe.replaceAll('"','""')+'"';
};
async function fetchAll(q){
  const rows=[];
  for(let from=0;;from+=PAGE){const {data,error}=await q.range(from,from+PAGE-1);if(error)throw error;rows.push(...data);if(data.length<PAGE)return rows;}
}
async function loadLessons(){
  $('lessonCards').textContent='جاري تحميل ملخص الدروس…';
  try{
    const all=await fetchAll(sb.from('requests').select('id,lesson,items').order('id'));
    const groups=new Map();
    for(const r of all){
      const key=r.lesson.trim().replace(/\s+/g,' ').toLowerCase();
      if(!groups.has(key))groups.set(key,{name:r.lesson,items:new Map()});
      const group=groups.get(key).items;
      for(const i of r.items){
        if(i.state==='cancelled')continue;
        const k=i.item_id||`${i.category}\u0000${i.item_name.trim().toLowerCase()}`;
        if(!group.has(k))group.set(k,{name:i.item_name,section:i.category,total:0,noCount:0});
        const x=group.get(k);if(i.quantity==null)x.noCount++;else x.total+=i.quantity;
      }
    }
    $('lessonCards').innerHTML=[...groups.values()].filter(g=>g.items.size).sort((a,b)=>a.name.localeCompare(b.name,'ar')).map(g=>`<section class="req"><h3>${esc(g.name)}</h3><ul class="req-items">${[...g.items.values()].map(i=>`<li>${esc(i.name)} · ${esc(sectionName(i.section))} · الإجمالي: ${i.total}${i.noCount?` · بنود بدون عدد: ${i.noCount}`:''}</li>`).join('')}</ul></section>`).join('')||'<p class="empty">لا توجد دروس لها طلبات.</p>';
  }catch{$('lessonCards').textContent='تعذر تحميل الملخص. حاولي مرة تانية.';}
}
async function download(){
  const button=$('export');button.disabled=true; $('notice').textContent='جاري تجهيز الملف…';
  try{
    const all=await fetchAll(requestQuery());
    const current=await fetchAll(sb.from('items').select('id,available_copies').order('id'));
    const stock=new Map(current.map(i=>[i.id,i.available_copies]));
    const rows=[['معرّف الطلب','رقم البند','تاريخ الإرسال','اسم الخادم','نوع الطلب','تاريخ الخدمة','الدرس','المناسبة','المعاد','الفقرة','القطاع','القسم','الاحتياج','العدد','الحالة','المحجوز من الطلب','المتاح حاليًا','التفاصيل'],...all.flatMap(r=>r.items.map((i,index)=>[r.id,index+1,dateFmt.format(new Date(r.created_at)),r.requester_name,PERIOD[r.period],r.needed_on,r.lesson,r.occasion_name,r.occasion_time,r.occasion_segment,r.sector,sectionName(i.category),i.item_name,i.quantity??'لا يوجد',STATE[i.state],HOLDS.has(i.state)?i.quantity:0,stock.get(i.item_id),i.details]))];
    const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='teaching-aids-requests.csv';a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);$('notice').textContent='';
  }catch{$('notice').textContent='تعذر تجهيز الملف.';}
  finally{button.disabled=offset===0;}
}
async function loadItems(){
  const {data,error}=await sb.from('items').select('*').order('title');
  if(error){$('itemNotice').textContent='تعذر تحميل العناصر.';return;}
  catalogue=data;
  $('editItem').innerHTML='<option value="">إضافة عنصر جديد</option>'+data.map(r=>`<option value="${esc(r.id)}">${esc(catOf(r.category).name)} · ${esc(r.title)} (المتاح: ${esc(r.available_copies)})</option>`).join('');
}
const mime={image:{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'},video:{'video/mp4':'mp4','video/webm':'webm'},audio:{'audio/mpeg':'mp3','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav'}};
let keptPhotos=[];
async function photoControls(item){
  const host=$('existingPhotos');host.replaceChildren();
  const removed=[];const snapshot=[...keptPhotos];if(!snapshot.length)return;
  const tip=document.createElement('p');tip.textContent='لحذف صورة أو استبدالها: اختاري حذف بجانب الصورة، وأضيفي الجديدة ثم احفظي.';host.append(tip);
  const {data}=await sb.storage.from('catalog-media').createSignedUrls(snapshot,600);
  if($('editItem').value!==item?.id)return;
  const urls=new Map((data||[]).map(x=>[x.path,x.signedUrl]));
  for(const [index,path] of snapshot.entries()){
    const line=document.createElement('div');line.className='photo-row';
    if(urls.get(path)){const im=document.createElement('img');im.src=urls.get(path);im.alt='صورة '+(index+1);line.append(im);}
    const b=document.createElement('button');b.type='button';b.className='btn line small';b.textContent='حذف الصورة '+(index+1);line.append(b);host.append(line);
    b.onclick=()=>{if(keptPhotos.includes(path)){keptPhotos=keptPhotos.filter(x=>x!==path);removed.push(path);b.textContent='تراجع عن الحذف';line.classList.add('marked');}else{keptPhotos=snapshot.filter(x=>keptPhotos.includes(x)||x===path);b.textContent='حذف الصورة '+(index+1);line.classList.remove('marked');}};
  }
}
async function saveItem(e){
  e.preventDefault(); const f=e.currentTarget, btn=f.querySelector('button'), note=$('itemNotice'), id=$('editItem').value, added=[];
  btn.disabled=true;note.textContent='جاري حفظ العنصر…';
  const bucket=sb.storage.from('catalog-media');
  try{
    const p=Object.fromEntries(new FormData(f));
    for(const k of ['title','description','occasion']) p[k]=p[k].trim();
    if(!p.title) throw Error('اكتبي اسم العنصر.');
    p.copies=Number(p.copies);p.video_link=p.video_link.trim()||null;
    if(p.video_link){try{const u=new URL(p.video_link);if(u.protocol!=='https:'||u.username||u.password)throw Error();p.video_link=u.href;}catch{throw Error('اكتبي رابط فيديو يبدأ بـ https://.');}}
    const picked=[...f.elements.image.files]; delete p.image;
    if(picked.length+keptPhotos.length>20)throw Error('يمكن حفظ ٢٠ صورة لكل عنصر.');
    if(picked.some(x=>!mime.image[x.type]||x.size>10*2**20))throw Error('الصور لازم تكون JPG أو PNG أو WebP وبحد أقصى ١٠ ميجابايت للصورة.');
    for(const [kind,limit] of [['video',40],['audio',20]]){
      const file=p[kind]; delete p[kind];
      if(file?.size && (!mime[kind][file.type]||file.size>limit*2**20)) throw Error(kind==='video'?'الفيديو لازم يكون MP4 أو WebM وحجمه ما يزيدش عن ٤٠ ميجابايت. لو أكبر، استخدمي رابط فيديو.':`راجعي نوع الملف وحجمه (${limit} ميجابايت كحد أقصى).`);
    }
    p.image_paths=[...keptPhotos];
    for(const [index,file] of picked.entries()){
      note.textContent=`جاري رفع الصورة ${index+1} من ${picked.length}…`;
      const path=`image/${crypto.randomUUID()}.${mime.image[file.type]}`;
      const {error}=await bucket.upload(path,file,{contentType:file.type,upsert:false});
      if(error)throw Error('تعذر رفع صورة. راجعي اتصال الإنترنت أو المساحة المتاحة.');
      added.push(path);p.image_paths.push(path);
    }
    p.image_path=p.image_paths[0]??null;
    for(const kind of ['video','audio']){
      const file=f.elements[kind].files[0]; if(!file?.size) continue;
      note.textContent=kind==='video'?'جاري رفع الفيديو…':'جاري رفع الملف الصوتي…';
      const path=`${kind}/${crypto.randomUUID()}.${mime[kind][file.type]}`;
      const {error}=await bucket.upload(path,file,{contentType:file.type,upsert:false});
      if(error) throw Error('تعذر رفع الملف. حاولي مرة تانية.');
      added.push(path);p[kind+'_path']=path;
    }
    const {error}=await (id?sb.from('items').update(p).eq('id',id):sb.from('items').insert(p));
    if(error) throw Error('تعذر حفظ العنصر. حاولي مرة تانية.');
    added.length=0;
    const prior=catalogue.find(r=>r.id===id);
    const old=[...((prior?.image_paths?.length?prior.image_paths:prior?.image_path?[prior.image_path]:[]).filter(x=>!p.image_paths.includes(x))),...['video_path','audio_path'].filter(k=>p[k]&&prior?.[k]).map(k=>prior[k])];
    if(old.length) await bucket.remove(old);
    f.reset();keptPhotos=[];$('existingPhotos').replaceChildren(); $('itemHeading').textContent='إضافة عنصر'; await loadItems(); note.textContent='تم حفظ العنصر.';
  }catch(err){if(added.length)await bucket.remove(added);note.textContent=err instanceof Error?err.message:'تعذر الحفظ.';}
  finally{btn.disabled=false;}
}
function upgradeSelects(root=document){
  root.querySelectorAll('select').forEach(sel=>{
    if(sel.dataset.chips==='1')return;
    sel.dataset.chips='1';
    const wrap=document.createElement('div');wrap.className='chips';
    sel.insertAdjacentElement('afterend',wrap);
    sel.classList.add('select-hidden');
    const rebuild=()=>{
      wrap.innerHTML=[...sel.options].map(o=>`<button type="button" class="chip${o.value===sel.value?' on':''}" data-v="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
      wrap.hidden=!sel.options.length;
    };
    wrap.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;sel.value=b.dataset.v;rebuild();sel.dispatchEvent(new Event('change',{bubbles:true}));});
    sel.addEventListener('change',rebuild);
    new MutationObserver(rebuild).observe(sel,{childList:true});
    rebuild();
  });
}
async function init(){
  if(!await requireAdmin())return;
  renderHeader('admin'); $('admin').classList.remove('hidden');
  const tabs={items:'showItems',requests:'showRequests',lessonSummary:'showLessons',servants:'showServants',occasions:'showOccasions',announcements:'showAnnouncements',curriculum:'showCurriculum'};
  const show=id=>{for(const [section,button] of Object.entries(tabs)){$(section).classList.toggle('hidden',section!==id);$(button).classList.toggle('on',section===id);}};
  initPeople();initAnnouncements();initCurriculum();upgradeSelects();
  $('showCurriculum').onclick=()=>{show('curriculum');loadCurriculum();};
  $('showAnnouncements').onclick=()=>{show('announcements');loadAnnouncements();};
  $('showServants').onclick=()=>{show('servants');loadPeople();};
  $('showOccasions').onclick=()=>{show('occasions');loadOccasions();};
  $('showItems').onclick=()=>{show('items'); if(!catalogue.length) loadItems();};
  $('showRequests').onclick=()=>show('requests');
  $('showLessons').onclick=()=>{show('lessonSummary');loadLessons();};
  $('filter').onchange=()=>loadRequests();let timer;$('lessonFilter').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>loadRequests(),250);};$('results').onclick=takeAction; $('more').onclick=()=>loadRequests(false); $('export').onclick=download;
  $('itemCategory').innerHTML='<option value="">اختاري القسم</option>'+CATEGORIES.map(c=>`<option value="${c.key}">${esc(c.name)}</option>`).join('');$('itemCategory').value=CATEGORIES[0]?.key||'';upgradeSelects();
  $('editItem').onchange=()=>{
    const f=$('itemForm'), id=$('editItem').value, item=catalogue.find(x=>x.id===id);
    keptPhotos=item?.image_paths?.length?[...item.image_paths]:item?.image_path?[item.image_path]:[];photoControls(item);
    f.reset();$('editItem').value=id;$('itemHeading').textContent=item?'تعديل العنصر':'إضافة عنصر';$('deleteItem').hidden=!item;$('itemNotice').textContent='';$('stockSummary').textContent=item?`الإجمالي: ${item.copies} · المتاح الآن: ${item.available_copies} · في الحجز أو التسليم: ${item.held}`:'';
    for(const k of ['category','title','description','occasion','status','copies','video_link']) if(item) f.elements[k].value=item[k]??'';
  };
  $('itemForm').onsubmit=saveItem;
  $('deleteItem').onclick=async()=>{
    const id=$('editItem').value,item=catalogue.find(x=>x.id===id);if(!item)return;
    if(!confirm(`حذف «${item.title}» نهائيًا مع صوره وملفاته؟ مش بيترجع.`))return;
    const btn=$('deleteItem');btn.disabled=true;
    const {error}=await sb.from('items').delete().eq('id',id);
    if(error){$('itemNotice').textContent=error.message||'تعذر حذف العنصر.';btn.disabled=false;return;}
    const files=[...(item.image_paths?.length?item.image_paths:(item.image_path?[item.image_path]:[])),...['video_path','audio_path'].map(k=>item[k]).filter(Boolean)];
    if(files.length)await sb.storage.from('catalog-media').remove(files);
    keptPhotos=[];$('existingPhotos').replaceChildren();$('editItem').value='';
    await loadItems();$('itemHeading').textContent='إضافة عنصر';$('deleteItem').hidden=true;$('itemNotice').textContent='تم حذف العنصر.';
    btn.disabled=false;
  };
  loadRequests();
}
init();
