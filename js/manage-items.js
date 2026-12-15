import { sb, CATEGORIES, esc, renderHeader, requireAuth, getProfile } from './app.js';
const $=x=>document.getElementById(x);
const catOf=k=>CATEGORIES.find(c=>c.key===k)||{name:k,page:'catalogue.html'};
const mime={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
let items=[],keptPhotos=[];
function chips(root=document){
  root.querySelectorAll('select').forEach(sel=>{
    if(sel.dataset.chips==='1')return;sel.dataset.chips='1';
    const wrap=document.createElement('div');wrap.className='chips';
    sel.insertAdjacentElement('afterend',wrap);sel.classList.add('select-hidden');
    const rebuild=()=>{wrap.innerHTML=[...sel.options].map(o=>`<button type="button" class="chip${o.value===sel.value?' on':''}" data-v="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');wrap.hidden=!sel.options.length;};
    wrap.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;sel.value=b.dataset.v;rebuild();sel.dispatchEvent(new Event('change',{bubbles:true}));});
    sel.addEventListener('change',rebuild);new MutationObserver(rebuild).observe(sel,{childList:true});rebuild();
  });
}
async function loadItems(){
  const {data,error}=await sb.from('items').select('*').order('title');
  if(error){$('itemCards').textContent='تعذر تحميل العناصر.';return;}
  items=data;
  const paths=items.flatMap(i=>i.image_paths?.length?i.image_paths:(i.image_path?[i.image_path]:[]));
  let urls=new Map();
  if(paths.length){const {data:signed}=await sb.storage.from('catalog-media').createSignedUrls(paths,600);urls=new Map((signed||[]).map(x=>[x.path,x.signedUrl]));}
  $('itemCards').innerHTML=items.map(i=>{
    const p=i.image_paths?.length?i.image_paths[0]:i.image_path;
    return `<article class="req" data-item="${esc(i.id)}"><h3>${esc(i.title)}</h3>
    ${urls.get(p)?`<img src="${esc(urls.get(p))}" alt="${esc(i.title)}" style="width:100%;max-width:220px;border-radius:12px;margin-bottom:6px">`:''}
    <p>${esc(catOf(i.category).name)} · الحالة: ${esc(i.status==='available'?'متاح':i.status==='borrowed'?'مُعار':'تحت الصيانة')}</p>
    <p>الإجمالي: ${esc(String(i.copies))} · المتاح الآن: ${esc(String(i.available_copies))} · محجوز أو مسلَّم: ${esc(String(i.held))}</p>
    <div class="row"><button type="button" class="btn line small" data-edit="${esc(i.id)}">تعديل</button><button type="button" class="btn line small" data-del="${esc(i.id)}">حذف</button></div></article>`;
  }).join('')||'<p>لسه مفيش عناصر في الكتالوج.</p>';
}
async function photoControls(){
  const host=$('existingPhotos');host.replaceChildren();
  const snapshot=[...keptPhotos];if(!snapshot.length)return;
  const {data}=await sb.storage.from('catalog-media').createSignedUrls(snapshot,600);
  const urls=new Map((data||[]).map(x=>[x.path,x.signedUrl]));
  for(const [index,path] of snapshot.entries()){
    const line=document.createElement('div');line.className='photo-row';
    if(urls.get(path)){const im=document.createElement('img');im.src=urls.get(path);im.alt='صورة '+(index+1);line.append(im);}
    const b=document.createElement('button');b.type='button';b.className='btn line small';b.textContent='حذف الصورة '+(index+1);line.append(b);host.append(line);
    b.onclick=()=>{keptPhotos=keptPhotos.filter(x=>x!==path);photoControls();};
  }
}
function resetForm(){
  const f=$('itemForm');f.reset();$('itemId').value='';keptPhotos=[];$('existingPhotos').replaceChildren();
  $('itemHeading').textContent='إضافة عنصر';$('cancelEdit').hidden=true;$('stockSummary').textContent='';
  $('itemCategory').value=CATEGORIES[0].key;$('status').value='available';$('copies').value=1;
  chips(f);
}
async function init(){
  if(!await requireAuth())return;
  renderHeader('items');
  const profile=await getProfile();
  if(!profile||!(profile.role==='admin'||profile.duty==='centre')){
    document.querySelector('main').innerHTML='<section class="page-head"><h1>إدارة الأدوات</h1><p>الصفحة دي لخادم مسؤول المركز بس. لو محتاج تعديل في الكتالوج، كلمي مسؤولة المركز.</p></section>';
    return;
  }
  const f=$('itemForm');f.classList.remove('hidden');
  $('itemCategory').innerHTML=CATEGORIES.map(c=>`<option value="${esc(c.key)}">${esc(c.name)}</option>`).join('');
  chips(f);
  await loadItems();
  $('itemCards').onclick=async e=>{
    const ed=e.target.closest('[data-edit]');
    if(ed){
      const it=items.find(x=>x.id===ed.dataset.edit);if(!it)return;
      keptPhotos=it.image_paths?.length?[...it.image_paths]:(it.image_path?[it.image_path]:[]);
      $('itemId').value=it.id;$('itemCategory').value=it.category;$('itemTitle').value=it.title||'';$('itemDescription').value=it.description||'';
      $('itemOccasion').value=it.occasion||'';$('copies').value=it.copies??1;$('status').value=it.status||'available';$('videoLink').value=it.video_link||'';
      $('itemHeading').textContent='تعديل: '+it.title;$('cancelEdit').hidden=false;$('itemNotice').textContent='';
      $('stockSummary').textContent=`الإجمالي: ${it.copies} · المتاح الآن: ${it.available_copies} · في الحجز أو التسليم: ${it.held}`;
      chips(f);await photoControls();f.scrollIntoView({behavior:'smooth',block:'start'});
      return;
    }
    const del=e.target.closest('[data-del]');
    if(del){
      const it=items.find(x=>x.id===del.dataset.del);if(!it)return;
      if(!confirm(`حذف «${it.title}» نهائيًا مع صوره؟ مش بيترجع.`))return;
      del.disabled=true;
      const {error}=await sb.from('items').delete().eq('id',it.id);
      if(error){$('itemNotice').textContent=error.message||'تعذر حذف العنصر.';del.disabled=false;return;}
      const files=it.image_paths?.length?it.image_paths:(it.image_path?[it.image_path]:[]);
      const all=[...files,...['video_path','audio_path'].map(k=>it[k]).filter(Boolean)];
      if(all.length)await sb.storage.from('catalog-media').remove(all);
      resetForm();await loadItems();$('itemNotice').textContent='تم حذف العنصر.';
    }
  };
  $('cancelEdit').onclick=()=>{resetForm();$('itemNotice').textContent='';};
  f.onsubmit=async e=>{
    e.preventDefault();const btn=f.querySelector('[type=submit]'),note=$('itemNotice'),id=$('itemId').value,added=[];
    btn.disabled=true;note.textContent='جاري الحفظ…';
    const bucket=sb.storage.from('catalog-media');
    try{
      const title=$('itemTitle').value.trim();if(!title)throw Error('اكتبي اسم العنصر.');
      const link=$('videoLink').value.trim();
      let videoLink=null;
      if(link){try{const u=new URL(link);if(u.protocol!=='https:')throw Error();videoLink=u.href;}catch{throw Error('اكتبي رابط فيديو يبدأ بـ https://.');}}
      const picked=[...$('image').files];
      if(picked.length+keptPhotos.length>20)throw Error('يمكن حفظ ٢٠ صورة لكل عنصر.');
      if(picked.some(x=>!mime[x.type]||x.size>10*2**20))throw Error('الصور لازم تكون JPG أو PNG أو WebP وبحد أقصى ١٠ ميجابايت للصورة.');
      const payload={category:$('itemCategory').value,title,description:$('itemDescription').value.trim(),occasion:$('itemOccasion').value.trim(),copies:Number($('copies').value),status:$('status').value,video_link:videoLink,image_paths:[...keptPhotos]};
      for(const [index,file] of picked.entries()){
        note.textContent=`جاري رفع الصورة ${index+1} من ${picked.length}…`;
        const path=`image/${crypto.randomUUID()}.${mime[file.type]}`;
        const {error}=await bucket.upload(path,file,{contentType:file.type,upsert:false});
        if(error)throw Error('تعذر رفع صورة. راجعي اتصال الإنترنت.');
        added.push(path);payload.image_paths.push(path);
      }
      payload.image_path=payload.image_paths[0]??null;
      const {error}=await (id?sb.from('items').update(payload).eq('id',id):sb.from('items').insert(payload));
      if(error)throw Error(error.message||'تعذر حفظ العنصر.');
      added.length=0;
      if(id){
        const prior=items.find(x=>x.id===id);
        const had=prior?.image_paths?.length?prior.image_paths:(prior?.image_path?[prior.image_path]:[]);
        const old=had.filter(x=>!payload.image_paths.includes(x));
        if(old.length)await bucket.remove(old);
      }
      resetForm();await loadItems();note.textContent=id?'تم تعديل العنصر.':'تمت إضافة العنصر.';
    }catch(err){if(added.length)await bucket.remove(added);note.textContent=err instanceof Error?err.message:'تعذر الحفظ.';}
    finally{btn.disabled=false;}
  };
}
init();
