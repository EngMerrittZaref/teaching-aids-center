import { createClient } from "./supabase-client.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

export const CENTER_NAME = 'مركز بصلئيل لوسائل الإيضاح والإبداع والابتكار';
export const CHURCH_NAME = 'كنيسة القديسة العذراء مريم والشهيد أبانوب';

function categoryIcon(key) {
  const paths = {
    masks:'<path d="M3 6c6-2 12-2 18 0l-1.5 6c-1 3-3 4-4.5 3l-3-2-3 2c-1.5 1-3.5 0-4.5-3zM7 9l2 1m8-1-2 1"/>',
    puppets:'<path d="M7.5 8a3 3 0 1 1 3-3M16.5 8a3 3 0 1 0-3-3M8 17l-3 3m11-3 3 3"/><circle cx="12" cy="12" r="6"/><path d="M10 12h.01m4 0h.01m-4 2.5q2 2 4 0"/>',
    games:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7.5 7.5h.01m9 0h.01m-4.5 4.5h.01m-4.5 4.5h.01m9 0h.01"/>',
    materials:'<path d="M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5m-18 4 9 5 9-5"/>',
    av:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    paper:'<path d="M6 3h9l3 3v15H6zM14 3v5h4m-9 4h6m-6 4h6"/>',
    supplies:'<path d="M3 8h18v12H3zM3 8l4-4h10l4 4m-12 4h6"/>',
    costumes:'<path d="m8 4-5 3 2 5 3-1v9h8v-9l3 1 2-5-5-3c-1 3-7 3-8 0Z"/>',
    tools:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8.2 8.2 12.3 12.3M8.2 15.8 20.5 3.5"/>'
  };
  return `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;
}

export const CATEGORIES = [
  { key: 'masks',     name: 'الماسكات',      icon: categoryIcon('masks'), desc: 'ماسكات شخصيات كاملة',   page: 'masks.html' },
  { key: 'puppets',   name: 'عرائس اليد',  icon: categoryIcon('puppets'), desc: 'عرائس يد للعرض',        page: 'puppets.html' },
  { key: 'games',     name: 'الألعاب',       icon: categoryIcon('games'), desc: 'ألعاب بالصور والفيديو', page: 'games.html' },
  { key: 'materials', name: 'الخامات',       icon: categoryIcon('materials'), desc: 'خامات ومستلزمات',       page: 'materials.html' },
  { key: 'tools',     name: 'الأدوات',       icon: categoryIcon('tools'), desc: 'أدوات العمل',           page: 'tools.html' },
  { key: 'av', name: 'صوتيات ومرئيات', icon: categoryIcon('av'), desc: 'تسجيلات صوتية وفيديوهات' },
  { key: 'paper', name: 'ورقيات', icon: categoryIcon('paper'), desc: 'أنشطة ومواد مطبوعة' },
  { key: 'supplies', name: 'مستهلكات', icon: categoryIcon('supplies'), desc: 'مستلزمات تُستهلك أثناء الأنشطة' },
  { key: 'costumes', name: 'أزياء الشخصيات', icon: categoryIcon('costumes'), desc: 'أزياء للعروض والتمثيل' }
].map(c=>({...c,page:c.page||`catalogue.html?section=${c.key}`}));

export const STATUS = {
  available:   { label: 'متاح',          cls: 'ok' },
  borrowed:    { label: 'مُعار',         cls: 'warn' },
  maintenance: { label: 'تحت الصيانة',   cls: 'off' }
};

export const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

let toastTimer = null;
export function toast(msg, bad) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.toggle('bad', !!bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
}

export function catOf(key) {
  return CATEGORIES.find(c => c.key === key) || { key, name: key, icon: categoryIcon('materials'), page: 'index.html' };
}

export function currentPage() {
  const f = location.pathname.split('/').pop() || 'index.html';
  return f + (location.search || '');
}

export async function getSession() {
  const { data } = await sb.auth.getSession();
  return data.session || null;
}

export async function getProfile() {
  const s = await getSession();
  if (!s) return null;
  const { data, error } = await sb.from('profiles').select('id, full_name, role, allowed_days, active, duty, honorific').eq('id', s.user.id).maybeSingle();
  if (error) { console.error(error); return null; }
  return data?.active ? data : null;
}

/* ---------- header ---------- */
export function renderHeader(active) {
  const host = document.getElementById('site-head');
  if (!host) return;
  const tabs = [{ key: 'home', name: 'الرئيسية', page: 'index.html' }, { key: 'bezalel', name: 'بصلئيل', page: 'bezalel.html' }]
    .concat(CATEGORIES.map(c => ({ key: c.key, name: c.name, page: c.page })));
  host.innerHTML = `
    <header class="site-head">
      <div class="head-inner">
        <a class="brand" href="index.html">
          <img class="brand-logo" src="assets/church-logo.png" alt="شعار المركز">
          <span class="brand-text">
            <strong>${esc(CENTER_NAME)}</strong>
            <small>${esc(CHURCH_NAME)} · بولاق الدكرور</small>
          </span>
        </a>
        <div class="head-actions">
          <a class="btn-ghost hidden" id="itemsLink" href="manage-items.html">إدارة الأدوات</a>
          <a class="btn-ghost hidden" id="adminLink" href="admin.html">لوحة الإدارة</a>
          <button class="btn-ghost" id="authBtn">دخول</button>
        </div>
      </div>
      <nav class="tabs" aria-label="أقسام الموقع">
        ${tabs.map(t => `<a class="tab ${t.key === active ? 'active' : ''}" ${t.key === active ? 'aria-current="page"' : ''} href="${t.page}">${esc(t.name)}</a>`).join('')}
        <a class="tab ${active==='myrequests'?'active':''}" href="my-requests.html">طلباتي</a>
        <a class="tab cta ${active === 'request' ? 'active' : ''}" href="request.html">طلب احتياج</a>
      </nav>
    </header>`;
  wireHeader();
  showWelcome(host);
}

function showWelcome(host){
  const raw=sessionStorage.getItem('bz_welcome');
  if(!raw)return;
  sessionStorage.removeItem('bz_welcome');
  let w;try{w=JSON.parse(raw);}catch{return;}
  if(!w||!w.name)return;
  const who=w.honorific==='miss'?'يا ميس':w.honorific==='ankel'?'يا أنكل':'يا';
  const line=document.createElement('div');
  line.className='welcome';
  line.setAttribute('role','status');
  line.textContent=`أهلاً ${who} ${w.name}`;
  host.insertAdjacentElement('afterend',line);
  const kill=()=>{line.classList.add('gone');setTimeout(()=>line.remove(),700);};
  setTimeout(kill,7000);
  window.addEventListener('scroll',kill,{once:true,passive:true});
  document.addEventListener('click',kill,{once:true});
}

async function wireHeader() {
  const btn = document.getElementById('authBtn');
  const adminLink = document.getElementById('adminLink');
  const itemsLink = document.getElementById('itemsLink');
  const s = await getSession();
  if (s) {
    btn.textContent = 'خروج';
    btn.onclick = async () => { await sb.auth.signOut({scope:'local'}); location.href = 'login.html'; };
    const p = await getProfile();
    if (p && p.role === 'admin') adminLink.classList.remove('hidden');
    if (p && (p.role === 'admin' || p.duty === 'centre') && itemsLink) itemsLink.classList.remove('hidden');
  } else {
    btn.textContent = 'دخول';
    btn.onclick = () => { location.href = 'login.html?next=' + encodeURIComponent(currentPage()); };
  }
}

/* ---------- guard ---------- */
export async function requireAuth() {
  const s = await getSession();
  if (!s || !await getProfile()) {
    location.replace('login.html?next=' + encodeURIComponent(currentPage()));
    return null;
  }
  return s;
}

export async function requireAdmin() {
  const s = await requireAuth();
  if (!s) return null;
  const p = await getProfile();
  if (!p || p.role !== 'admin') {
    document.body.innerHTML = '<div class="wrap" style="padding:40px 16px;text-align:center">' +
      '<h2>الصفحة دي للإدارة بس</h2><p style="color:#6f635c">حسابك مش حساب مسؤول.</p>' +
      '<p><a class="btn line small" href="index.html" style="display:inline-flex">رجوع للرئيسية</a></p></div>';
    return null;
  }
  return { session: s, profile: p };
}

export function statusBadge(status) {
  const st = STATUS[status] || STATUS.available;
  return `<span class="badge ${st.cls}">${esc(st.label)}</span>`;
}
