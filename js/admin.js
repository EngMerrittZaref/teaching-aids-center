import {sb, CATEGORIES, STAGES, catOf, esc, renderHeader, requireAdmin} from './app.js';
const $=id=>document.getElementById(id);
const PERIOD={week:'أسبوعية',month:'شهرية',year:'سنوية',other:'أخرى'};
const dateFmt=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Cairo'});
const PAGE=100; let offset=0, generation=0, catalogue=[];
const requestQuery=()=>{
  let q=sb.from('requests').select('id,requester_name,period,needed_on,items,created_at').order('created_at',{ascending:false}).order('id');
  return $('filter').value ? q.eq('period',$('filter').value) : q;
};
const sectionName=key=>key==='other'?'أخرى':catOf(key).name;
function requestCard(r){
  const lines=r.items.map(i=>`<li><strong>${esc(i.item_name)}</strong><p>القسم: ${esc(sectionName(i.category))} · العدد: ${esc(i.quantity??'لا يوجد')}</p>${i.details?`<p dir="auto">${esc(i.details)}</p>`:''}</li>`).join('');
  return `<article class="req"><header><h3>${esc(r.requester_name)}</h3><span class="when">${esc(dateFmt.format(new Date(r.created_at)))}</span></header><p>${esc(PERIOD[r.period])}${r.needed_on?` · مطلوب يوم: <bdi>${esc(r.needed_on)}</bdi>`:''}</p><ol class="req-items">${lines}</ol></article>`;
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
async function download(){
  const button=$('export');button.disabled=true; $('notice').textContent='جاري تجهيز الملف…';
  try{
    const q=requestQuery();
    const all=[];
    for(let i=0;;i+=PAGE){const {data,error}=await q.range(i,i+PAGE-1);if(error)throw error;all.push(...data);if(data.length<PAGE)break;}
    const rows=[['معرّف الطلب','رقم البند','تاريخ الإرسال','اسم الخادم','الفترة','مطلوب يوم','القسم','الاحتياج','العدد','التفاصيل'],...all.flatMap(r=>r.items.map((i,index)=>[r.id,index+1,dateFmt.format(new Date(r.created_at)),r.requester_name,PERIOD[r.period],r.needed_on,sectionName(i.category),i.item_name,i.quantity??'لا يوجد',i.details]))];
    const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='teaching-aids-requests.csv';a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);$('notice').textContent='';
  }catch{$('notice').textContent='تعذر تجهيز الملف.';}
  finally{button.disabled=offset===0;}
}
async function loadItems(){
  const {data,error}=await sb.from('items').select('*').order('title');
  if(error){$('itemNotice').textContent='تعذر تحميل العناصر.';return;}
  catalogue=data;
  $('editItem').innerHTML='<option value="">إضافة عنصر جديد</option>'+data.map(r=>`<option value="${esc(r.id)}">${esc(catOf(r.category).name)} · ${esc(r.title)}</option>`).join('');
}
const mime={image:{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'},video:{'video/mp4':'mp4','video/webm':'webm'},audio:{'audio/mpeg':'mp3','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav'}};
async function saveItem(e){
  e.preventDefault(); const f=e.currentTarget, btn=f.querySelector('button'), note=$('itemNotice'), id=$('editItem').value, added=[];
  btn.disabled=true;note.textContent='جاري حفظ العنصر…';
  const bucket=sb.storage.from('catalog-media');
  try{
    const p=Object.fromEntries(new FormData(f));
    for(const k of ['title','description','occasion']) p[k]=p[k].trim();
    if(!p.title) throw Error('اكتبي اسم العنصر.');
    p.stage=p.stage||null; p.copies=Number(p.copies);p.video_link=p.video_link.trim()||null;
    if(p.video_link){try{const u=new URL(p.video_link);if(u.protocol!=='https:'||u.username||u.password)throw Error();p.video_link=u.href;}catch{throw Error('اكتبي رابط فيديو يبدأ بـ https://.');}}
    for(const [kind,limit] of [['image',10],['video',40],['audio',20]]){
      const file=p[kind]; delete p[kind];
      if(file?.size && (!mime[kind][file.type]||file.size>limit*2**20)) throw Error(`راجعي نوع الملف وحجمه (${limit} ميجابايت كحد أقصى).`);
    }
    for(const kind of ['image','video','audio']){
      const file=f.elements[kind].files[0]; if(!file?.size) continue;
      const path=`${kind}/${crypto.randomUUID()}.${mime[kind][file.type]}`;
      const {error}=await bucket.upload(path,file,{contentType:file.type,upsert:false});
      if(error) throw Error('تعذر رفع الملف. حاولي مرة تانية.');
      added.push(path);p[kind+'_path']=path;
    }
    const {error}=await (id?sb.from('items').update(p).eq('id',id):sb.from('items').insert(p));
    if(error) throw Error('تعذر حفظ العنصر. حاولي مرة تانية.');
    added.length=0;
    const prior=catalogue.find(r=>r.id===id);
    const old=['image_path','video_path','audio_path'].filter(k=>p[k]&&prior?.[k]).map(k=>prior[k]);
    if(old.length) await bucket.remove(old);
    f.reset(); $('itemHeading').textContent='إضافة عنصر'; await loadItems(); note.textContent='تم حفظ العنصر.';
  }catch(err){if(added.length)await bucket.remove(added);note.textContent=err instanceof Error?err.message:'تعذر الحفظ.';}
  finally{btn.disabled=false;}
}
async function init(){
  if(!await requireAdmin())return;
  renderHeader('admin'); $('admin').classList.remove('hidden');
  const show=items=>{for(const [x,v] of [['items',items],['requests',!items]]) $(x).classList.toggle('hidden',!v);$('showItems').classList.toggle('on',items);$('showRequests').classList.toggle('on',!items);};
  $('showItems').onclick=()=>{show(true); if(!catalogue.length) loadItems();}; $('showRequests').onclick=()=>show(false);
  $('filter').onchange=()=>loadRequests(); $('more').onclick=()=>loadRequests(false); $('export').onclick=download;
  $('itemCategory').innerHTML='<option value="">اختاري القسم</option>'+CATEGORIES.map(c=>`<option value="${c.key}">${esc(c.name)}</option>`).join('');
  $('itemStage').innerHTML='<option value="">كل المراحل</option>'+STAGES.map(s=>`<option>${esc(s)}</option>`).join('');
  $('editItem').onchange=()=>{
    const f=$('itemForm'), id=$('editItem').value, item=catalogue.find(x=>x.id===id);
    f.reset();$('editItem').value=id;$('itemHeading').textContent=item?'تعديل العنصر':'إضافة عنصر';$('itemNotice').textContent='';
    for(const k of ['category','title','description','stage','occasion','status','copies','video_link']) if(item) f.elements[k].value=item[k]??'';
  };
  $('itemForm').onsubmit=saveItem;
  loadRequests();
}
init();
