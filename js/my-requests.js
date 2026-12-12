import {sb,esc,requireAuth,renderHeader} from './app.js';
const STATE={pending:'في انتظار الموافقة',approved:'تمت الموافقة',handed_over:'تم التسليم',returned:'تم الإرجاع',cancelled:'ملغي',consumed:'تم الاستهلاك',unreserved:'بدون حجز'};
const session=await requireAuth();
if(session){
 renderHeader('myrequests');const host=document.querySelector('#mine'),more=document.querySelector('#moreMine');let count=0;
 const heading=document.querySelector('main h1');
 let duty='servant';
 try{const me=await sb.from('profiles').select('duty').eq('id',session.user.id).maybeSingle();duty=me.data?.duty||'servant';}catch{}
 const isCentre=duty==='centre';
 if(isCentre&&heading)heading.textContent='طلبات الخدام';
 function lineActions(r,index,i){
   if(!isCentre)return '';
   if(i.state==='pending'||i.state==='approved'||i.state==='unreserved')return `<button type="button" class="btn line small line-action" data-request="${esc(r.id)}" data-line="${index}" data-next="handed_over">تم التسليم</button>`;
   if(i.state==='handed_over')return `<button type="button" class="btn line small line-action" data-request="${esc(r.id)}" data-line="${index}" data-next="returned">تسجيل الإرجاع</button>`;
   return '';
 }
 async function load(){
   more.disabled=true;
   let query=sb.from('requests').select('id,requester_name,lesson,needed_on,items,created_at').order('created_at',{ascending:false}).order('id').range(count,count+49);
   if(!isCentre)query=query.eq('requester_id',session.user.id);
   const {data,error}=await query;
   if(error){if(!count)host.textContent=isCentre?'تعذر تحميل الطلبات.':'تعذر تحميل طلباتك.';more.disabled=false;return;}
   if(!count&&!data.length)host.textContent=isCentre?'لسه مفيش طلبات واصلة.':'لسه مفيش طلبات لحسابك.';
   for(const r of data)host.insertAdjacentHTML('beforeend',`<article class="req"><h2>${esc(r.lesson)}</h2><p>${isCentre?`الخادم: <bdi>${esc(r.requester_name)}</bdi> · `:''}تاريخ الخدمة: <bdi>${esc(r.needed_on)}</bdi></p><ol class="req-items">${r.items.map((i,index)=>`<li>${esc(i.item_name)} · ${esc(i.quantity??'لا يوجد')} · ${esc(STATE[i.state])}${lineActions(r,index,i)}</li>`).join('')}</ol></article>`);
   count+=data.length;more.classList.toggle('hidden',data.length<50);more.disabled=false;
 }
 host.onclick=async e=>{
   const b=e.target.closest('.line-action');if(!b)return;
   b.disabled=true;
   const {error}=await sb.rpc('set_request_line_state',{p_request:b.dataset.request,p_line:Number(b.dataset.line),p_next:b.dataset.next});
   if(error){b.disabled=false;b.textContent='تعذر التسجيل';return;}
   host.textContent='';count=0;await load();
 };
 more.onclick=load;load();
}
