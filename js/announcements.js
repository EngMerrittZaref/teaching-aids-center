import {sb,esc} from './app.js';
const date=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeZone:'Africa/Cairo'});
const $=id=>document.getElementById(id);
export async function showAnnouncement(){
  const {data,error}=await sb.from('announcements').select('id,body,posted_at').eq('live',true).maybeSingle();
  if(error||!data)return;
  const root=$('announcement');root.innerHTML=`<strong>رسالة اليوم · ${esc(date.format(new Date(data.posted_at)))}</strong><p dir="auto">${esc(data.body)}</p>`;root.classList.remove('hidden');
  const note=document.createElement('small');note.textContent='ظهور الرسالة بيظهر لمسؤولة المركز.';root.append(note);
  function mark(){if(document.visibilityState!=='visible')return;document.removeEventListener('visibilitychange',mark);sb.rpc('mark_announcement_seen',{p_id:data.id}).then(()=>{});}
  if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting)){observer.disconnect();if(document.visibilityState==='visible')mark();else document.addEventListener('visibilitychange',mark);}});observer.observe(root);}
}
export async function loadAnnouncements(){
  const {data,error}=await sb.from('announcements').select('id,body,posted_at,live').order('posted_at',{ascending:false}).limit(8);
  if(error){$('announcementNotice').textContent='تعذر تحميل الرسائل.';return;}
  $('removeAnnouncement').disabled=!data.some(x=>x.live);
  const archive=$('announcementArchive');archive.innerHTML='<h3>آخر الرسائل</h3>'+data.map(x=>`<article class="req"><strong>${esc(date.format(new Date(x.posted_at)))} · ${x.live?'ظاهرة الآن':'مؤرشفة'}</strong><p dir="auto">${esc(x.body)}</p><details data-announcement="${esc(x.id)}"><summary>مين ظهرت له الرسالة؟</summary><div></div></details>${x.live?"":"<button type=\"button\" class=\"btn line small\" data-delete-announcement=\""+esc(x.id)+"\">حذف الرسالة</button>"}</article>`).join('');
  archive.onclick=async e=>{
    const del=e.target.closest('[data-delete-announcement]');if(!del)return;
    if(!confirm('حذف الرسالة القديمة نهائيًا من الأرشيف؟'))return;
    del.disabled=true;
    const {error}=await sb.from('announcements').delete().eq('id',del.dataset.deleteAnnouncement);
    if(error){$('announcementNotice').textContent='تعذر حذف الرسالة.';del.disabled=false;return;}
    $('announcementNotice').textContent='تم حذف الرسالة من الأرشيف.';await loadAnnouncements();
  };
  for(const detail of archive.querySelectorAll('details')) detail.ontoggle=async()=>{
    if(!detail.open)return;
    const box=detail.querySelector('div');box.textContent='جاري التحميل…';
    try{
      const rows=[];for(let n=0;;n+=100){const response=await sb.from('announcement_receipts').select('servant_id,seen_at,profiles(full_name)').eq('announcement_id',detail.dataset.announcement).order('servant_id').range(n,n+99);if(response.error)throw response.error;rows.push(...response.data);if(response.data.length<100)break;}
      const names=(seen)=>rows.filter(x=>Boolean(x.seen_at)===seen).map(x=>esc(x.profiles?.full_name||'')).filter(Boolean).join('، ')||'لا يوجد';
      box.innerHTML=`<p><strong>ظهرت لهم:</strong> ${names(true)}</p><p><strong>لم تظهر لهم بعد:</strong> ${names(false)}</p>`;
    }catch{box.textContent='تعذر تحميل الأسماء.';}
  };
}
export function initAnnouncements(){
  const form=$('announcementForm'),remove=$('removeAnnouncement');
  async function submit(body){
    const save=form.querySelector('[type=submit]');save.disabled=true;remove.disabled=true;
    const {error}=await sb.rpc('set_announcement',{p_body:body});
    if(!error){form.reset();await loadAnnouncements();}
    $('announcementNotice').textContent=error?'تعذر حفظ الرسالة.':body?'الرسالة ظاهرة للخدام في الصفحة الرئيسية.':'تمت إزالة الرسالة من الصفحة الرئيسية.';
    save.disabled=false;if(error)await loadAnnouncements();
  }
  form.onsubmit=e=>{e.preventDefault();const body=form.elements.body.value.trim();if(body)submit(body);};
  remove.onclick=()=>{if(confirm('إزالة الرسالة الحالية من الرئيسية؟'))submit(null);};
}
