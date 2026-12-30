import { loadCatalog, escapeHtml, setMessage } from '../shared.js';

const form = document.querySelector('#upload-form');
const fileInput = document.querySelector('#file');
const submit = document.querySelector('#submit');
const status = document.querySelector('#upload-status');
const statusText = document.querySelector('#upload-text');
const progress = document.querySelector('#progress');
const thumbForm = document.querySelector('#thumbnail-form');
const thumbFile = document.querySelector('#thumbnail-file');
const thumbSubmit = document.querySelector('#thumbnail-submit');
const thumbStatus = document.querySelector('#thumbnail-status');
const thumbText = document.querySelector('#thumbnail-text');
const thumbProgress = document.querySelector('#thumbnail-progress');
const message = document.querySelector('#message');
const list = document.querySelector('#admin-list');
const dialog = document.querySelector('#edit-dialog');
const editForm = document.querySelector('#edit-form');
const PART_SIZE = 8 * 1024 * 1024;
let items = [];
let videos = [];

async function api(url, init) {
  const response = await fetch(url, Object.assign({ credentials: 'same-origin' }, init || {}));
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error || ''; } catch {}
    throw new Error(detail || 'Erreur ' + response.status);
  }
  return response.status === 204 ? null : response.json();
}

function pendingKey(file, metadata) {
  return 'losp-media:infographic-upload:' + encodeURIComponent([metadata.kind, metadata.parentId || '', file.name].join('|'));
}
function readPending(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function writePending(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }

async function transfer(file, metadata, onProgress) {
  const key = pendingKey(file, metadata);
  const metadataKey = JSON.stringify(metadata);
  const chunks = Math.ceil(file.size / PART_SIZE);
  let pending = readPending(key);
  const resume = Boolean(pending && pending.size === file.size && pending.lastModified === file.lastModified && pending.metadataKey === metadataKey);
  if (!resume) {
    if (pending?.id) try { await api('/api/admin/uploads/' + encodeURIComponent(pending.id), { method: 'DELETE' }); } catch {}
    const created = await api('/api/admin/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({}, metadata, { filename: file.name, size: file.size }))
    });
    pending = { id: created.id, size: file.size, lastModified: file.lastModified, metadataKey, parts: {} };
    writePending(key, pending);
  }
  const parts = Object.assign({}, pending.parts || {});
  try {
    for (let index = 0; index < chunks; index++) {
      const partNumber = index + 1;
      if (parts[partNumber]?.etag) continue;
      const chunk = file.slice(index * PART_SIZE, Math.min(file.size, (index + 1) * PART_SIZE));
      onProgress('Transfert du bloc ' + partNumber + ' sur ' + chunks, Math.min(92, Math.round((Object.keys(parts).length + 1) / chunks * 92)));
      const part = await api('/api/admin/uploads/' + encodeURIComponent(pending.id) + '/parts/' + partNumber, {
        method: 'PUT', headers: { 'Content-Length': String(chunk.size) }, body: chunk
      });
      parts[partNumber] = { partNumber: part.partNumber, etag: part.etag };
      pending.parts = parts;
      writePending(key, pending);
    }
    onProgress('Finalisation…', 96);
    await api('/api/admin/uploads/' + encodeURIComponent(pending.id) + '/complete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parts: Object.values(parts) })
    });
    try { localStorage.removeItem(key); } catch {}
    onProgress('Import terminé.', 100);
  } catch (error) {
    if (resume && String(error.message).includes('upload-not-found-or-expired')) {
      try { localStorage.removeItem(key); } catch {}
      return transfer(file, metadata, onProgress);
    }
    throw error;
  }
}

function videoOptions(selected = '') {
  return '<option value="">Aucun</option>' + videos.map(video => '<option value="' + escapeHtml(video.id) + '"' + (video.id === selected ? ' selected' : '') + '>' + escapeHtml(video.title) + '</option>').join('');
}

function fillSelects() {
  const select = document.querySelector('#thumbnail-parent');
  select.innerHTML = '<option value="">Choisir un guide</option>' + items.filter(item => !item.archived).map(item =>
    '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + (item.version ? ' · v' + escapeHtml(item.version) : '') + '</option>'
  ).join('');
  document.querySelector('#related-video').innerHTML = videoOptions();
  document.querySelector('#edit-related-video').innerHTML = videoOptions();
  const previous = document.querySelector('#supersedes');
  previous.innerHTML = '<option value="">Nouvelle fiche</option>' + items.filter(item => !item.archived).map(item =>
    '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + (item.version ? ' · v' + escapeHtml(item.version) : '') + '</option>'
  ).join('');
}

async function refresh() {
  try {
    [items, videos] = await Promise.all([loadCatalog('infographic'), loadCatalog('video')]);
    fillSelects();
    list.innerHTML = items.length ? items.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map(item =>
      '<article class="admin-row infographic-admin-row"><strong>' + escapeHtml(item.title) + (item.version ? ' · v' + escapeHtml(item.version) : '') + '</strong>' +
      '<small>' + escapeHtml([item.mode, item.event, item.difficulty, item.week && 'Semaine ' + item.week, item.season && 'Saison ' + item.season].filter(Boolean).join(' · ')) +
      ' · ' + (item.archived ? 'Archivé' : item.visibility === 'admins' ? 'Brouillon privé' : 'Publié au groupement') +
      (item.relatedVideoId ? ' · tutoriel vidéo associé' : '') + '</small>' +
      '<div class="admin-actions"><button data-edit="' + escapeHtml(item.id) + '">Modifier</button>' +
      '<button data-toggle="' + escapeHtml(item.id) + '">' + (item.visibility === 'admins' ? 'Publier' : 'Rendre privé') + '</button>' +
      '<button data-archive="' + escapeHtml(item.id) + '">' + (item.archived ? 'Restaurer' : 'Archiver') + '</button>' +
      '<button data-delete="' + escapeHtml(item.id) + '">Supprimer</button></div></article>'
    ).join('') : '<div class="empty-state"><strong>La bibliothèque est vide</strong>Importez un premier guide pour commencer.</div>';
    list.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', () => edit(items.find(item => item.id === button.dataset.edit))));
    list.querySelectorAll('[data-toggle]').forEach(button => button.addEventListener('click', () => toggle(items.find(item => item.id === button.dataset.toggle))));
    list.querySelectorAll('[data-archive]').forEach(button => button.addEventListener('click', () => archive(items.find(item => item.id === button.dataset.archive))));
    list.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => remove(items.find(item => item.id === button.dataset.delete))));
  } catch (cause) {
    setMessage(message, cause.message || 'Impossible de charger les guides.', true);
  }
}

function uploadMetadata() {
  return {
    kind: 'infographic',
    title: document.querySelector('#title').value.trim(),
    description: document.querySelector('#description').value.trim(),
    authors: document.querySelector('#authors').value.split(',').map(value => value.trim()).filter(Boolean),
    mode: document.querySelector('#mode').value.trim(),
    event: document.querySelector('#event').value.trim(),
    difficulty: document.querySelector('#difficulty').value.trim(),
    week: document.querySelector('#week').value.trim(),
    season: document.querySelector('#season').value.trim(),
    version: document.querySelector('#version').value.trim() || '1',
    collection: document.querySelector('#collection').value.trim(),
    relatedVideoId: document.querySelector('#related-video').value,
    visibility: document.querySelector('#visibility').value
  };
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  submit.disabled = true;
  status.hidden = false;
  setMessage(message, '');
  try {
    const oldId = document.querySelector('#supersedes').value;
    const metadata = uploadMetadata();
    await transfer(file, metadata, (text, value) => { statusText.textContent = text; progress.style.width = value + '%'; });
    if (oldId) await api('/api/admin/media/' + encodeURIComponent(oldId), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ archived: true })
    });
    setMessage(message, 'Le guide a été importé. Il reste en brouillon privé tant que vous ne le publiez pas.');
    form.reset();
    document.querySelector('#version').value = '1';
    document.querySelector('#visibility').value = 'admins';
    await refresh();
  } catch (cause) {
    setMessage(message, cause.message || 'Échec de l’import.', true);
  } finally { submit.disabled = false; }
});

thumbForm.addEventListener('submit', async event => {
  event.preventDefault();
  const file = thumbFile.files[0], parentId = document.querySelector('#thumbnail-parent').value;
  if (!file || !parentId) return;
  thumbSubmit.disabled = true;
  thumbStatus.hidden = false;
  try {
    await transfer(file, { kind: 'thumbnail', parentId, title: 'Miniature · ' + (items.find(item => item.id === parentId)?.title || 'Infographie') }, (text, value) => { thumbText.textContent = text; thumbProgress.style.width = value + '%'; });
    setMessage(message, 'La miniature du guide a été remplacée.');
    thumbForm.reset();
    await refresh();
  } catch (cause) { setMessage(message, cause.message || 'Échec de l’import de la miniature.', true); }
  finally { thumbSubmit.disabled = false; }
});

function edit(item) {
  if (!item) return;
  editForm.dataset.id = item.id;
  const values = {
    title: item.title || '', description: item.description || '', authors: (item.authors || []).join(', '),
    mode: item.mode || '', event: item.event || '', difficulty: item.difficulty || '', week: item.week || '',
    season: item.season || '', version: item.version || '1', collection: item.collection || '',
    'related-video': item.relatedVideoId || '', visibility: item.visibility || 'admins'
  };
  for (const [id, value] of Object.entries(values)) {
    const field = document.querySelector('#edit-' + id);
    if (field) field.value = value;
  }
  document.querySelector('#edit-archived').checked = Boolean(item.archived);
  dialog.showModal();
}
async function toggle(item) {
  if (!item) return;
  try {
    await api('/api/admin/media/' + encodeURIComponent(item.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visibility: item.visibility === 'admins' ? 'group' : 'admins' }) });
    await refresh();
  } catch (cause) { setMessage(message, cause.message || 'Échec de la publication.', true); }
}
async function archive(item) {
  if (!item) return;
  try {
    await api('/api/admin/media/' + encodeURIComponent(item.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ archived: !item.archived }) });
    await refresh();
  } catch (cause) { setMessage(message, cause.message || 'Échec de l’archivage.', true); }
}
async function remove(item) {
  if (!item || !confirm('Supprimer « ' + item.title + ' » et sa miniature ?')) return;
  try {
    await api('/api/admin/media/' + encodeURIComponent(item.id), { method: 'DELETE' });
    await refresh();
  } catch (cause) { setMessage(message, cause.message || 'Échec de la suppression.', true); }
}
editForm.addEventListener('submit', async event => {
  event.preventDefault();
  const id = editForm.dataset.id;
  const payload = {
    title: document.querySelector('#edit-title').value.trim(),
    description: document.querySelector('#edit-description').value.trim(),
    authors: document.querySelector('#edit-authors').value.split(',').map(value => value.trim()).filter(Boolean),
    mode: document.querySelector('#edit-mode').value.trim(),
    event: document.querySelector('#edit-event').value.trim(),
    difficulty: document.querySelector('#edit-difficulty').value.trim(),
    week: document.querySelector('#edit-week').value.trim(),
    season: document.querySelector('#edit-season').value.trim(),
    version: document.querySelector('#edit-version').value.trim() || '1',
    collection: document.querySelector('#edit-collection').value.trim(),
    relatedVideoId: document.querySelector('#edit-related-video').value,
    visibility: document.querySelector('#edit-visibility').value,
    archived: document.querySelector('#edit-archived').checked
  };
  try {
    await api('/api/admin/media/' + encodeURIComponent(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    dialog.close();
    setMessage(message, 'Les informations du guide ont été enregistrées.');
    await refresh();
  } catch (cause) { setMessage(message, cause.message || 'Échec de l’enregistrement.', true); }
});
document.querySelector('#editor-close').addEventListener('click', () => dialog.close());
document.querySelector('#editor-cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
document.querySelector('#refresh').addEventListener('click', refresh);
refresh();