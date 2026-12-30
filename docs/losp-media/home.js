import { loadCatalog, escapeHtml } from './shared.js';

const root = document.querySelector('#portal-tiles');
const error = document.querySelector('#portal-error');

const settingsLink = document.querySelector('.portal-settings');
document.querySelector('#media-back')?.addEventListener('click', () => {
  if (history.length > 1) history.back();
  else location.assign('https://keryas777.github.io/msf/');
});
if (settingsLink) {
  fetch('/api/admin/portal/config', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then(response => { if (response.ok) settingsLink.hidden = false; })
    .catch(() => {});
}

function tileArt(tile) {
  const visual = document.createElement('div');
  visual.className = 'feature-visual portal-visual';
  visual.setAttribute('aria-hidden', 'true');
  if (tile.image) {
    const image = document.createElement('img');
    image.src = tile.image;
    image.alt = '';
    image.loading = 'lazy';
    visual.append(image);
  }
  return visual;
}

function renderTiles(tiles) {
  root.replaceChildren();
  if (!tiles.length) {
    root.innerHTML = '<div class="empty-state"><strong>Aucun espace disponible</strong>Les espaces actifs apparaîtront ici.</div>';
    return;
  }
  for (const tile of tiles) {
    const card = document.createElement('a');
    card.className = 'feature-card portal-tile portal-tile-' + tile.id;
    card.href = tile.href;
    card.append(tileArt(tile));
    const info = document.createElement('div');
    info.className = 'feature-info';
    info.innerHTML = '<div><p class="eyebrow">LoSP MEDIA</p><h3>' + escapeHtml(tile.title) + '</h3></div>';
    card.append(info);
    const description = document.createElement('p');
    description.textContent = tile.description;
    card.append(description);
    const open = document.createElement('div');
    open.className = 'card-arrow';
    open.innerHTML = '<span>Ouvrir cet espace</span><b>↗</b>';
    card.append(open);
    root.append(card);
  }
}

async function start() {
  try {
    const response = await fetch('/api/portal/config', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Portail indisponible. Rechargez la page dans un instant.');
    const config = await response.json();
    const tiles = Array.isArray(config.tiles) ? config.tiles : [];
    renderTiles(tiles);
    const [comics, videos, infographics] = await Promise.all([
      loadCatalog('comic').catch(() => []),
      loadCatalog('video').catch(() => []),
      loadCatalog('infographic').catch(() => [])
    ]);
    const counts = { comics: comics.length, videos: videos.length, infographics: infographics.length };
    root.querySelectorAll('.portal-tile').forEach(tile => {
      const count = counts[tile.classList.contains('portal-tile-comics') ? 'comics' : tile.classList.contains('portal-tile-videos') ? 'videos' : tile.classList.contains('portal-tile-infographics') ? 'infographics' : ''];
      if (Number.isFinite(count)) {
        const node = document.createElement('span');
        node.className = 'portal-count';
        node.textContent = String(count).padStart(2, '0');
        tile.querySelector('.feature-info')?.append(node);
      }
    });
  } catch (cause) {
    error.hidden = false;
    error.textContent = cause.message || 'Impossible de charger LoSP Media.';
    root.innerHTML = '<div class="empty-state"><strong>Portail temporairement indisponible</strong>Le catalogue et sa configuration seront rechargés à la prochaine visite.</div>';
  }
}

start();