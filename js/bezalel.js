import { renderHeader, requireAuth } from './app.js';
if (await requireAuth()) {
  renderHeader('bezalel');
  document.getElementById('story').classList.remove('hidden');
}
