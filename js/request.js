let CATS_SHOWN=[];
import { sb, CATEGORIES, esc, renderHeader, requireAuth, getProfile } from './app.js';
import { REQUEST_FORM_URL } from './config.js';
const MAX_ITEMS=30;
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
  const lessonPicker=document.querySelector('#lessonPicker'), customLesson=document.querySelector('#customLesson');
  const {data:lessons,error:lessonError}=await sb.from('curriculum_lessons').select('id,period,title').eq('active',true).order('title').limit(1000);
  if(lessonError){form.before('تعذر تحميل المنهج. حدّث الصفحة وحاول تاني.');return;}
  const lessonChoice=()=>{const custom=lessonPicker.value==='free';customLesson.hidden=!custom;form.lesson.required=custom;};
  const refreshLessons=()=>{lessonPicker.replaceChildren(new Option('اختار الدرس',''));for(const l of lessons)if(l.period===form.period.value)lessonPicker.add(new Option(l.title,l.id));lessonPicker.add(new Option('درس غير موجود في القائمة','free'));lessonChoice();};
  form.period.addEventListener('change',refreshLessons);lessonPicker.addEventListener('change',lessonChoice);refreshLessons();upgradeSelects(form);
  const stock=new Map();
  const serviceChoices=document.querySelector('#serviceChoices');
  const moreDays=document.querySelector('#moreDays');
  const cairo=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'});
  const labelDate=new Intl.DateTimeFormat('ar-EG',{timeZone:'UTC',dateStyle:'full'});
  const {data:days,error:daysError}=await sb.from('service_weekdays').select('isodow');
  if(daysError||!days?.length){form.before('تعذر تحميل أيام الخدمة. حدّث الصفحة وحاول تاني.');return;}
  const allowed=new Set(days.map(d=>d.isodow).filter(d=>profile.role==='admin' || profile.allowed_days?.includes(d)));

  const today=Object.fromEntries(cairo.formatToParts(new Date()).map(p=>[p.type,p.value]));
  const current=new Date(Date.UTC(Number(today.year),Number(today.month)-1,Number(today.day)));
  const originalToday=current.toISOString().slice(0,10);
  const {data:occasions,error:occasionError}=await sb.from('service_occasions').select('day,label,starts_at,segment').gte('day',originalToday).order('day').limit(100);
  if(occasionError){form.before('تعذر تحميل المناسبات. حدّث الصفحة وحاول تاني.');return;}
  if(!allowed.size&&!occasions.length){form.before('لسه مفيش أيام خدمة متعيّنة لحسابك. كلم مسؤولة المركز عشان تضيف أيامك.');return;}
  const occasionDays=new Set(occasions.map(o=>o.day));
  let first=true;
  const makeDate=(target,value,text,klass,hidden=false)=>{
    const label=document.createElement('label');label.className='service-day '+klass;label.hidden=hidden;
    const radio=document.createElement('input');radio.type='radio';radio.name='needed_on';radio.value=value;radio.required=first;first=false;
    label.append(radio,document.createTextNode(text));target.append(label);
  };
  for(let i=0,count=0;i<112 && count<15;i++){
    const day=current.getUTCDay()||7;
    const value=current.toISOString().slice(0,10);
    if(allowed.has(day)&&!occasionDays.has(value)){
      makeDate(serviceChoices,value,labelDate.format(current),day===5?'friday':'',count>=6);count++;
    }
    current.setUTCDate(current.getUTCDate()+1);
  }
  const occasionTarget=document.querySelector('#occasionDates');
  for(const event of occasions){const d=new Date(event.day+'T00:00:00Z');makeDate(occasionTarget,event.day,`${event.label} · ${labelDate.format(d)}${event.starts_at?' · '+event.starts_at.slice(0,5):''}${event.segment?' · الفقرة: '+event.segment:''}`,d.getUTCDay()===5?'friday':'occasion');}
  document.querySelector('#occasionChoices').hidden=!occasions.length;
  const chosenDate=()=>form.querySelector('[name=needed_on]:checked')?.value;
  const showSector=()=>{document.querySelector('#occasionSector').hidden=!occasionDays.has(chosenDate());};
  form.addEventListener('change',e=>{if(e.target.name==='needed_on')showSector();});
  moreDays.hidden=serviceChoices.children.length<=6;
  moreDays.onclick=()=>{const extra=[...serviceChoices.children].slice(6);for(const day of extra)day.hidden=false;moreDays.hidden=true;extra[0]?.querySelector('input').focus();};
  let showCounts=true;
  try{const {data:cats}=await sb.from('catalog_categories').select('key,show_counts');CATS_SHOWN=(cats||[]);}catch{}
  function countsVisible(cat){const row=(CATS_SHOWN||[]).find(c=>c.key===cat);return row?row.show_counts!==false:true;}
  async function loadStock(){
    const next=new Map();
    for(let from=0;;from+=500){
      const {data,error}=await sb.from('items').select('id,title,category,available_copies').order('id').range(from,from+499);
      if(error)throw error;
      for(const x of data)next.set(x.id,x);
      if(data.length<500)break;
    }
    stock.clear();for(const [id,item] of next)stock.set(id,item);
  }
  try{await loadStock();}catch{form.before('تعذر تحميل الكتالوج. حدّث الصفحة وحاول تاني.');return;}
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
    <label class="field"><strong>عنصر من الكتالوج</strong><select data-field="stock" required></select></label>
    <p class="stock-note" data-field="stockNote"></p>
    <label class="field" data-field="free"><strong>الاحتياج</strong><input data-field="item_name" type="text" maxlength="160" required></label>
    <label class="field"><strong>العدد</strong><input data-field="quantity" type="number" min="1" max="99999" step="1" required></label>
    <label class="no-qty"><input data-field="none" type="checkbox"> لا يوجد عدد محدد</label>
    <label class="field"><strong>التفاصيل</strong><textarea data-field="details" maxlength="1500" placeholder="مثلاً: اسم الدرس أو المناسبة، والمقاس أو اللون لو مهم."></textarea></label>`;
    const field=k=>row.querySelector(`[data-field=${k}]`);
    function choices(){
      const picker=field('stock'), selected=picker.value;
      picker.replaceChildren(new Option('اختار عنصر',''));
      for(const entry of stock.values()) if(entry.category===field('category').value){
        const amount=entry.available_copies;
        const label=countsVisible(entry.category)?`${entry.title} (${amount>0?'المتاح: '+qtyFormat.format(amount):'غير متاح'})`:`${entry.title} (${amount>0?'متاح':'غير متاح'})`;
        const option=new Option(label,entry.id);
        option.disabled=amount<=0; picker.add(option);
      }
      picker.add(new Option('احتياج غير موجود في الكتالوج','free'));
      picker.value=Array.from(picker.options).some(o=>o.value===selected)?selected:'';
      state();
    }
    function state(){
      const selection=field('stock').value, tracked=stock.get(selection), free=selection==='free';
      field('free').hidden=!free; field('item_name').disabled=!free; field('item_name').required=free;
      const none=field('none');none.closest('label').hidden=!free;none.disabled=!free;
      const qty=field('quantity');qty.disabled=(!free&&!tracked)||(free&&none.checked);qty.required=!qty.disabled;
      qty.max=tracked?.available_copies??99999;
      field('stockNote').textContent=tracked?(countsVisible(tracked.category)?`المتاح دلوقتي: ${qtyFormat.format(tracked.available_copies)}`:'العدد متاح للطلب.'):free?'البند ده مش هيحجز عدد من الكتالوج.':'';
      field('stock').setCustomValidity(tracked && tracked.available_copies<=0?'العنصر غير متاح للطلب.':'');
    }
    field('none').onchange=state;field('stock').onchange=state;field('category').onchange=()=>{field('stock').value='';choices();};
    if(prefill)field('category').value=prefill.category;
    choices();if(prefill){field('stock').value=prefill.id;state();}
    row.refreshStock=choices;
    row.querySelector('.remove-line').onclick=()=>{
      if(area.children.length===1)return;
      const next=row.nextElementSibling||row.previousElementSibling;row.remove();refresh();
      (next?.querySelector('select')||add).focus();
    };
    area.append(row);refresh();if(focus)field('category').focus();
  }
  const id=new URLSearchParams(location.search).get('item');
  let prefill;
  if(id) prefill=stock.get(id);
  line(prefill);add.onclick=()=>{line(null,true);upgradeSelects(form);};new MutationObserver(()=>upgradeSelects(form)).observe(form,{childList:true,subtree:true});
  form.classList.remove('hidden');
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    submit.disabled=true;notice.textContent='جاري إرسال الطلب…';
    try {
      const used=new Map();
      const items=[...area.children].map(row=>{
        const field=k=>row.querySelector(`[data-field=${k}]`);
        const tracked=stock.get(field('stock').value);
        const item_name=tracked?.title??field('item_name').value.trim();
        if(!item_name)throw Error('Blank need');
        const quantity=!tracked&&field('none').checked?null:Number(field('quantity').value);
        if(tracked){
          const total=(used.get(tracked.id)||0)+quantity;used.set(tracked.id,total);
          if(total>tracked.available_copies) throw Object.assign(Error('Stock'),{code:'P0001'});
        }
        return {category:field('category').value,item_name,quantity,details:field('details').value.trim(),...(tracked?{item_id:tracked.id}:{})};
      });
      const {error}=await sb.from('requests').insert({period:form.period.value,needed_on:chosenDate(),occasion_day:occasionDays.has(chosenDate())?chosenDate():null,sector:occasionDays.has(chosenDate())?form.sector.value.trim()||null:null,lesson:lessonPicker.value==='free'?form.lesson.value.trim():lessons.find(l=>l.id===lessonPicker.value)?.title,items});
      if(error) throw error;
      form.reset();showSector();refreshLessons();form.requester_name.value=profile.full_name;area.replaceChildren();
      try{await loadStock();line();}catch{form.querySelectorAll("button").forEach(b=>b.disabled=true);line();submit.dataset.stockFailed="true";}
      notice.textContent='تم إرسال طلبك بكل احتياجاته لمسؤولة المركز.';
    } catch(err){
      if(err?.code==='P0001'){
        notice.textContent='العدد المطلوب أكبر من المتاح دلوقتي. راجع الأعداد وحاول تاني. مفيش أي بند اتحجز.';
        try{await loadStock();for(const row of area.children)row.refreshStock();}catch{}
      }else if(err?.code==='22023') notice.textContent='راجع تاريخ الخدمة أو البنود. ممكن تاريخ الخدمة يكون اتغيّر؛ حدّث الصفحة وحاول تاني.';
      else notice.textContent='الطلب ما اتبعتش. راجع البيانات وحاول تاني.';
    }
    finally {submit.disabled=submit.dataset.stockFailed==="true";}
  });
}
init();
