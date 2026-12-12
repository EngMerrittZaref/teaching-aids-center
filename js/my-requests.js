import {sb,esc,requireAuth,renderHeader} from './app.js';
const STATE={pending:'في انتظار الموافقة',approved:'تمت الموافقة',handed_over:'تم التسليم',returned:'تم الإرجاع',cancelled:'ملغي',consumed:'تم الاستهلاك',unreserved:'بدون حجز'};
const session=await requireAuth();
if(session){
 renderHeader('myrequests');const host=document.querySelector('#mine'),more=document.querySelector('#moreMine');let count=0;
 async function load(){
   more.disabled=true;
   const {data,error}=await sb.from('requests').select('id,lesson,needed_on,items').eq('requester_id',session.user.id).order('created_at',{ascending:false}).order('id').range(count,count+49);
   if(error){if(!count)host.textContent='تعذر تحميل طلباتك.';more.disabled=false;return;}
   if(!count&&!data.length)host.textContent='لسه مفيش طلبات لحسابك.';
   for(const r of data)host.insertAdjacentHTML('beforeend',`<article class="req"><h2>${esc(r.lesson)}</h2><p>تاريخ الخدمة: <bdi>${esc(r.needed_on)}</bdi></p><ol class="req-items">${r.items.map(i=>`<li>${esc(i.item_name)} · ${esc(i.quantity??'لا يوجد')} · ${esc(STATE[i.state])}</li>`).join('')}</ol></article>`);
   count+=data.length;more.classList.toggle('hidden',data.length<50);more.disabled=false;
 }
 more.onclick=load;load();
}
