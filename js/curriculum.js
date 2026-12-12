import {sb,esc} from './app.js';
const $=id=>document.getElementById(id);
const periods={week:'أسبوعية',month:'شهرية',year:'سنوية',other:'أخرى'};
export async function loadCurriculum(){
 const host=$('curriculumList');host.textContent='جاري تحميل المنهج…';
 const rows=[];
 for(let n=0;;n+=100){const {data,error}=await sb.from('curriculum_lessons').select('id,period,title,active').order('period').order('title').range(n,n+99);if(error){host.textContent='تعذر تحميل المنهج.';return;}rows.push(...data);if(data.length<100)break;}
 host.innerHTML=rows.map(x=>`<article class="req"><h3>${esc(x.title)}</h3><p>${esc(periods[x.period])} · ${x.active?'ظاهر في الطلبات':'مؤرشف'}</p><button class="btn small line" data-lesson="${esc(x.id)}" data-active="${!x.active}">${x.active?'أرشفة الدرس':'إظهار الدرس من جديد'}</button></article>`).join('')||'<p>لسه مفيش دروس متسجلة.</p>';
}
export function initCurriculum(){
 $('curriculumForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;if(!f.period.value){$('curriculumNotice').textContent='اختاري الفترة الأول.';b.disabled=false;return;}const {error}=await sb.from('curriculum_lessons').insert({title:f.lesson.value.trim(),period:f.period.value});$('curriculumNotice').textContent=error?'تعذر إضافة الدرس. اتأكدي إنه مش مكرر في نفس الفترة.':'تمت إضافة الدرس.';if(!error){f.reset();await loadCurriculum();}b.disabled=false;};
 $('curriculumList').onclick=async e=>{const b=e.target.closest('[data-lesson]');if(!b)return;b.disabled=true;const {error}=await sb.from('curriculum_lessons').update({active:b.dataset.active==='true'}).eq('id',b.dataset.lesson);if(error){b.disabled=false;$('curriculumNotice').textContent='تعذر تحديث الدرس.';}else await loadCurriculum();};
}
