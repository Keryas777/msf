import { escapeHtml, setMessage } from '../shared.js';

const list = document.querySelector('#tile-list');
const message = document.querySelector('#message');
const saveButton = document.querySelector('#save');
const saveStatus = document.querySelector('#save-status');
let tiles = [];
let infographicChoices = [];

async function api(url, init) {
  const response = await fetch(url, Object.assign({ credentials: 'same-origin' }, init || {}));
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error || ''; } catch {}
    throw new Error(detail || 'Erreur ' + response.status);
  }
  return response.status === 204 ? null : response.json();
}

function optionMarkup(tile) {
  const current = tile.image || '';
  const choices = [
    { value: './assets/tile-studio.svg', label: 'Illustration Studio LoSP' },
    { value: './assets/tile-infographics.svg', label: 'Illustration Infographies LoSP' },
    { value: './assets/tile-comics.svg', label: 'Illustration Comics LoSP' },
    { value: './assets/tile-video.svg', label: 'Illustration Vidéos LoSP' },
    ...infographicChoices.map(item => ({ value: '/api/media/' + item.id, label: 'Infographie · ' + item.title }))
  ];
  return '<option value="">Choisir une illustration</option>' + choices.map(item =>
    '<option value="' + escapeHtml(item.value) + '"' + (current === item.value ? ' selected' : '') + '>' + escapeHtml(item.label) + '</option>'
  ).join('');
}

function render() {
  list.innerHTML = tiles.map((tile, index) => '<article class="portal-config-card" data-index="' + index + '">' +
    '<div class="portal-config-art"><img src="' + escapeHtml(tile.image || '') + '" alt=""></div>' +
    '<div class="portal-config-fields">' +
      '<div class="portal-config-head"><div><span class="tile-code">' + escapeHtml(tile.id) + '</span><strong>' + escapeHtml(tile.title) + '</strong></div><div class="order-controls"><button type="button" data-move="-1" aria-label="Monter">↑</button><button type="button" data-move="1" aria-label="Descendre">↓</button></div></div>' +
      '<label>Intitulé<input data-field="title" value="' + escapeHtml(tile.title) + '" maxlength="80"></label>' +
      '<label>Description<textarea data-field="description" maxlength="240">' + escapeHtml(tile.description) + '</textarea></label>' +
      '<label>Destination<input data-field="href" value="' + escapeHtml(tile.href) + '" maxlength="400" placeholder="./videos/ ou https://…workers.dev/"></label>' +
      '<label>Illustration<select data-field="image">' + optionMarkup(tile) + '</select></label>' +
      '<div class="config-row"><label>Ordre<input data-field="order" type="number" min="0" max="99" value="' + Number(tile.order || 0) + '"></label>' +
      '<label>Visibilité<select data-field="visibilityCondition"><option value="all"' + (tile.visibilityCondition === 'all' ? ' selected' : '') + '>Tous les membres</option><option value="admins"' + (tile.visibilityCondition === 'admins' ? ' selected' : '') + '>Administrateurs seulement</option></select></label></div>' +
      '<label class="config-check"><input data-field="enabled" type="checkbox"' + (tile.enabled ? ' checked' : '') + '> Afficher cette tuile</label>' +
    '</div></article>'
  ).join('');
  list.querySelectorAll('.portal-config-card').forEach(card => {
    card.querySelectorAll('[data-field]').forEach(input => input.addEventListener('change', () => {
      const tile = tiles[Number(card.dataset.index)];
      const field = input.dataset.field;
      tile[field] = field === 'enabled' ? input.checked : field === 'order' ? Number(input.value) : input.value;
      if (field === 'image') card.querySelector('.portal-config-art img').src = input.value;
    }));
    card.querySelectorAll('[data-move]').forEach(button => button.addEventListener('click', () => {
      const index = Number(card.dataset.index);
      const next = index + Number(button.dataset.move);
      if (next < 0 || next >= tiles.length) return;
      const row = tiles[index];
      tiles[index] = tiles[next];
      tiles[next] = row;
      tiles.forEach((tile, i) => { tile.order = i + 1; });
      render();
    }));
  });
}

async function start() {
  try {
    const [config, catalog] = await Promise.all([
      api('/api/admin/portal/config'),
      api('/api/catalog?kind=infographic&limit=100').catch(() => ({ items: [] }))
    ]);
    tiles = Array.isArray(config.tiles) ? config.tiles : [];
    infographicChoices = (catalog.items || []).filter(item => item.visibility === 'group' && !item.archived && item.contentType.startsWith('image/'));
    render();
  } catch (cause) {
    setMessage(message, cause.message || 'Impossible de charger la configuration.', true);
  }
}

saveButton.addEventListener('click', async () => {
  saveButton.disabled = true;
  saveStatus.textContent = 'Enregistrement…';
  try {
    const config = await api('/api/admin/portal/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 1, tiles })
    });
    tiles = config.tiles || tiles;
    render();
    saveStatus.textContent = 'Enregistré.';
    setMessage(message, 'Les tuiles du portail sont à jour.');
  } catch (cause) {
    saveStatus.textContent = '';
    setMessage(message, cause.message || 'Impossible d’enregistrer le portail.', true);
  } finally {
    saveButton.disabled = false;
  }
});

start();