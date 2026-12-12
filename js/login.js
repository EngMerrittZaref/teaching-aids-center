import { sb, renderHeader, CATEGORIES, getProfile } from './app.js';
renderHeader('login');
const form = document.querySelector('#login');
const notice = document.querySelector('#notice');
const allowed = new Set(['index.html','bezalel.html','catalogue.html','request.html','admin.html','my-requests.html',...CATEGORIES.map(c=>c.page)]);
const next = new URLSearchParams(location.search).get('next') || 'index.html';
const [page,query] = next.split('?');
const dest = allowed.has(page) ? page + (query ? '?' + new URLSearchParams(query) : '') : 'index.html';
form.addEventListener('submit', async e => {
  e.preventDefault();
  const b=form.querySelector('button'); b.disabled=true;
  try {
    const username=form.username.value.trim().toLowerCase();
    const email=username.includes('@') ? username : `${username}@example.com`;
    const {error}=await sb.auth.signInWithPassword({email,password:form.password.value});
    if(error) throw error;
    const profile=await getProfile();
    if(!profile) {await sb.auth.signOut({scope:'local'}); throw Error('No site membership');}
    if(profile.role==='servant') sessionStorage.setItem('bz_welcome',JSON.stringify({name:profile.full_name,honorific:profile.honorific||null}));
    location.replace(dest);
  } catch {notice.textContent='الدخول ما تمّش. اتأكد من اسم المستخدم وكلمة المرور وحاول تاني.';}
  finally {b.disabled=false;}
});
