import {showAnnouncement} from './announcements.js';
import { sb, CATEGORIES, esc, renderHeader, requireAuth } from './app.js';

(async function init() {
  const s = await requireAuth();
  if (!s) return;
  renderHeader('home');
  showAnnouncement();

  const cards = document.getElementById('cards');
  cards.innerHTML = CATEGORIES.map(c => `
    <a class="card" href="${c.page}">
      <span class="ico">${c.icon}</span>
      <b>${esc(c.name)}</b>
      <span>${esc(c.desc)}</span>
      <span class="count" data-count="${c.key}">…</span>
    </a>`).join('');

  const { data, error } = await sb.from('items').select('category');
  if (error) { console.error(error); return; }
  const counts = {};
  (data || []).forEach(r => { counts[r.category] = (counts[r.category] || 0) + 1; });
  cards.querySelectorAll('[data-count]').forEach(el => {
    const n = counts[el.dataset.count] || 0;
    el.textContent = n ? `العناصر: ${new Intl.NumberFormat('ar-EG').format(n)}` : 'لا توجد عناصر بعد';
  });
})();
