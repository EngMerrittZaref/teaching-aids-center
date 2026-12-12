import { sb, CATEGORIES, STAGES, STATUS, catOf, esc, renderHeader, requireAuth, statusBadge } from './app.js';

const categoryKey = document.body.dataset.category || new URLSearchParams(location.search).get('section');
const cat = catOf(categoryKey);

let ALL = [];
let term = '';
let stage = '';

(async function init() {
  const s = await requireAuth();
  if (!s) return;
  if(!CATEGORIES.some(c=>c.key===categoryKey)){location.replace('index.html');return;}
  renderHeader(categoryKey);
  document.title = `${cat.name} | مركز بصلئيل | بولاق الدكرور`;
  document.getElementById('catTitle').textContent = cat.name;
  document.getElementById('catSub').textContent = cat.desc;

  const chips = document.getElementById('stageChips');
  chips.innerHTML = `<button class="chip on" data-stage="">الكل</button>` +
    STAGES.map(st => `<button class="chip" data-stage="${esc(st)}">${esc(st)}</button>`).join('');
  chips.addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
    stage = b.dataset.stage;
    paint();
  });

  document.getElementById('search').addEventListener('input', e => {
    term = e.target.value.trim();
    paint();
  });

  await load();
})();

async function load() {
  const grid = document.getElementById('grid');
  grid.innerHTML = '<div class="empty">بنجهّز العناصر…</div>';
  const { data, error } = await sb.from('items')
    .select('id, category, title, description, stage, occasion, status, copies, available_copies, image_path, image_paths, video_path, audio_path, video_link, sort_order')
    .eq('category', categoryKey)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });
  if (error) {
    console.error(error);
    grid.innerHTML = '<div class="empty">مش قادرين نجيب العناصر دلوقتي. جرّب تحدّث الصفحة.</div>';
    return;
  }
  const objects=(data||[]).flatMap(it=>it.image_path?[it.image_path]:[]);
  const links = new Map();
  if(objects.length){
    const signed=await sb.storage.from('catalog-media').createSignedUrls(objects,600);
    for(const item of signed.data||[]) if(item.signedUrl) links.set(item.path,item.signedUrl);
  }
  ALL=(data||[]).map(it=>({...it,image_url:links.get(it.image_path)}));
  paint();
}

function stockBadge(it){
  const n=it.available_copies??0;
  return n>0?`<span class="badge ok">المتاح: ${esc(n)}</span>`:`<span class="badge off">غير متاح</span>${it.status==='maintenance'?statusBadge(it.status):''}`;
}

function matches(it) {
  if (stage && (it.stage || '') !== stage) return false;
  if (!term) return true;
  const t = term.toLowerCase();
  return [it.title, it.description, it.occasion, it.stage]
    .filter(Boolean).join(' ').toLowerCase().includes(t);
}

function paint() {
  const grid = document.getElementById('grid');
  const list = ALL.filter(matches);
  if (!list.length) {
    grid.innerHTML = `<div class="empty">مفيش عناصر هنا لسه.</div>`;
    return;
  }
  grid.innerHTML = list.map(it => {
    const thumb = it.image_url
      ? `<img src="${esc(it.image_url)}" alt="${esc(it.title)}" loading="lazy">`
      : `<span>${cat.icon}</span>`;
    const video = (it.video_path||it.video_link||it.audio_path) ? `<span class="play">${it.video_path||it.video_link?'▶ فيديو':'♪ صوت'}</span>` : '';
    const badges = [
      stockBadge(it),
      it.stage ? `<span class="badge">${esc(it.stage)}</span>` : '',
      it.occasion ? `<span class="badge">${esc(it.occasion)}</span>` : '',
      (it.copies > 1) ? `<span class="badge">${it.copies} نسخ</span>` : ''
    ].filter(Boolean).join('');
    return `<button type="button" class="item" data-id="${esc(it.id)}">
      <div class="thumb">${thumb}${video}</div>
      <div class="item-body">
        <b>${esc(it.title)}</b>
        ${it.description ? `<p>${esc(it.description)}</p>` : ''}
        <div class="meta">${badges}</div>
      </div>
    </button>`;
  }).join('');

  grid.querySelectorAll('.item').forEach(card => {
    card.addEventListener('click', () => {
      const it = ALL.find(x => x.id === card.dataset.id);
      if (it) openItem(it);
    });
  });
}

/* ---------- lightbox ---------- */
async function openItem(it) {
  let ov = document.getElementById('lightbox');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'lightbox';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(20,15,13,.82);z-index:80;display:flex;align-items:center;justify-content:center;padding:16px';
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
  }
  const photos=it.image_paths?.length?it.image_paths:[it.image_path].filter(Boolean);
  const paths=[...photos,it.video_path,it.audio_path].filter(Boolean);
  const signed=paths.length ? await sb.storage.from('catalog-media').createSignedUrls(paths,600) : {data:[]};
  const urls=new Map((signed.data||[]).map(r=>[r.path,r.signedUrl]));
  if(!ov.isConnected) return;
  const url=urls.get(it.video_path);
  const vid=url ? videoTag(url) : (it.video_path?'<p>تعذر تحميل الفيديو. حاولي مرة تانية.</p>':'');
  const audio=urls.get(it.audio_path);
  const external=it.video_link?externalVideo(it.video_link):null;
  it.image_url=urls.get(it.image_path)||it.image_url;
  const img = photos.map((path,index)=>urls.get(path)||(!index?it.image_url:null)).filter(Boolean).map((url,index)=>`<img src="${esc(url)}" alt="${esc(it.title)}، صورة ${index+1}" loading="lazy" class="item-gallery-image">`).join('');
  ov.innerHTML = `<div style="background:#fff;border-radius:18px;max-width:560px;width:100%;max-height:88vh;overflow:auto;padding:14px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
      <b style="font-size:16px">${esc(it.title)}</b>
      <button class="x" aria-label="إغلاق">×</button>
    </div>
    ${vid}${audio?`<audio controls preload="metadata" src="${esc(audio)}" class="catalog-audio"></audio>`:''}${external?`<a class="btn line" href="${esc(external)}" target="_blank" rel="noopener noreferrer">فتح رابط الفيديو</a>`:''}${img}
    ${it.description ? `<p style="margin:0 0 8px;font-size:14px;color:#4a403b">${esc(it.description)}</p>` : ''}
    <div class="meta" style="margin-bottom:10px">${stockBadge(it)}
      ${it.stage ? `<span class="badge">${esc(it.stage)}</span>` : ''}
      ${it.occasion ? `<span class="badge">${esc(it.occasion)}</span>` : ''}
    </div>
    ${it.available_copies>0?`<a class="btn" href="request.html?item=${encodeURIComponent(it.id)}">اطلب العنصر ده</a>`:'<p>العنصر غير متاح للطلب دلوقتي.</p>'}
  </div>`;
  ov.querySelector('.x').onclick = close;
  function close() { ov.remove(); }
}

function videoTag(url) {
  const u = String(url);
  return `<video src="${esc(u)}" controls playsinline preload="metadata" style="width:100%;border-radius:12px;margin-bottom:10px"></video>`;
}

function externalVideo(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
