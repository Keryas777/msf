import { loadPageBlob } from './store.js';

const PDFJS_VERSION = '6.5.438';
const PDFJS_MODULE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VERSION + '/build/pdf.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VERSION + '/build/pdf.worker.mjs';
const EPUBJS_URL = 'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js';
let pdfjsPromise;
let epubPromise;

function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = import(PDFJS_MODULE).then(module => {
    module.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return module;
  });
  return pdfjsPromise;
}

function loadEpubJs() {
  if (window.ePub) return Promise.resolve(window.ePub);
  if (!epubPromise) epubPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = EPUBJS_URL;
    script.async = true;
    script.onload = () => window.ePub ? resolve(window.ePub) : reject(new Error('Le moteur EPUB ne s’est pas initialisé.'));
    script.onerror = () => reject(new Error('Le moteur EPUB est indisponible. Vérifiez la connexion puis réessayez.'));
    document.head.append(script);
  });
  return epubPromise;
}

function savedValue(id) {
  try {
    const raw = localStorage.getItem('losp-media:comic:' + id);
    if (!raw) return { page: 0 };
    try {
      const value = JSON.parse(raw);
      if (typeof value === 'number') return { page: Math.max(0, value) };
      if (value && typeof value === 'object') return { page: Math.max(0, Number(value.page) || 0), cfi: value.cfi || '' };
    } catch {}
    return { page: Math.max(0, Number(raw) || 0) };
  } catch { return { page: 0 }; }
}

function saveValue(id, page, cfi = '') {
  try { localStorage.setItem('losp-media:comic:' + id, JSON.stringify({ page, cfi })); } catch {}
}

function naturalPages(item) {
  if (Array.isArray(item.demoPages)) return item.demoPages.map((url, index) => ({ name: 'Page ' + (index + 1), url }));
  return [];
}

function formatPage(index, count) {
  return String(index + 1) + ' / ' + String(count || 0);
}

function safeText(value) {
  return String(value == null ? '' : value);
}

function asBlob(value) {
  return value instanceof Blob ? value : new Blob([value]);
}

export class ComicReader {
  constructor(elements, { onProgress = () => {} } = {}) {
    this.el = elements;
    this.onProgress = onProgress;
    this.item = null;
    this.pages = [];
    this.pageIndex = 0;
    this.pageCount = 0;
    this.pdf = null;
    this.epub = null;
    this.rendition = null;
    this.renderToken = 0;
    this.pageCache = new Map();
    this.pageLoadPromises = new Map();
    this.cacheWindow = new Set();
    this.visiblePageIndexes = [];
    this.continuousActiveIndexes = new Set();
    this.readerSession = 0;
    this.objectUrls = new Map();
    this.continuousObserver = null;
    this.continuous = this.readSetting('losp-media:comic:continuous', false);
    this.spread = this.readSetting('losp-media:comic:spread', false);
    this.direction = this.readSetting('losp-media:comic:direction', 'ltr');
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.pointers = new Map();
    this.pointerOrigin = null;
    this.pinchDistance = 0;
    this.gestureTimer = 0;
    this.tapTimer = 0;
    this.lastTap = null;
    this.controlsVisible = false;
    this.pinchZoom = 1;
    this.isWide = false;
    this.bind();
    this.syncControls();
  }

  readSetting(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      if (value == null) return fallback;
      if (typeof fallback === 'boolean') return value === 'true';
      return value;
    } catch { return fallback; }
  }

  bind() {
    this.el.prev.addEventListener('click', () => this.move(-1));
    this.el.next.addEventListener('click', () => this.move(1));
    this.el.slider.addEventListener('change', () => this.goTo(Number(this.el.slider.value)));
    this.el.mode.addEventListener('click', () => this.setSpread(!this.spread));
    this.el.scroll.addEventListener('click', () => this.setContinuous(!this.continuous));
    this.el.direction.addEventListener('change', () => this.setDirection(this.el.direction.value));
    this.el.close.addEventListener('click', () => this.el.dialog.close());
    this.el.dialog.addEventListener('close', () => this.close());
    this.el.bookmark.addEventListener('click', () => this.toggleBookmark());
    this.el.bookmarkList.addEventListener('change', () => this.openBookmark(this.el.bookmarkList.value));
    this.el.zoomIn.addEventListener('click', () => this.setZoom(this.zoom + 0.25));
    this.el.zoomOut.addEventListener('click', () => this.setZoom(this.zoom - 0.25));
    this.el.zoomReset.addEventListener('click', () => this.setZoom(1));
    this.el.orientation.addEventListener('click', () => this.toggleWide());
    this.el.controlsToggle?.addEventListener('click', () => this.toggleControls());
    this.el.surface.addEventListener('contextmenu', event => event.preventDefault());
    this.el.surface.addEventListener('pointerdown', event => this.pointerDown(event));
    this.el.surface.addEventListener('pointermove', event => this.pointerMove(event));
    this.el.surface.addEventListener('pointerup', event => this.pointerUp(event));
    this.el.surface.addEventListener('pointercancel', event => this.pointerUp(event, true));
    window.addEventListener('keydown', event => {
      if (!this.el.dialog.open) return;
      if (event.key.toLowerCase() === 'c') this.toggleControls();
      if (event.key === 'ArrowRight') this.move(this.direction === 'rtl' ? -1 : 1);
      if (event.key === 'ArrowLeft') this.move(this.direction === 'rtl' ? 1 : -1);
      if (event.key === '+' || event.key === '=') this.setZoom(this.zoom + 0.25);
      if (event.key === '-') this.setZoom(this.zoom - 0.25);
      if (event.key === '0') this.setZoom(1);
    });
  }

  setStatus(text = '', error = false) {
    this.el.status.textContent = text;
    this.el.status.classList.toggle('error', Boolean(error));
    this.el.status.hidden = !text;
  }

  async open(item, { startAtStart = false } = {}) {
    this.close();
    this.item = item;
    this.pageIndex = startAtStart ? 0 : savedValue(item.id).page;
    this.el.title.textContent = item.title || 'Lecture';
    this.el.context.textContent = this.contextLine(item);
    this.el.credit.replaceChildren();
    if (item.sourceCredit) {
      this.el.credit.hidden = false;
      this.el.credit.append(document.createTextNode(item.sourceCredit + ' '));
      const link = document.createElement('a');
      link.href = item.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Source et licence';
      this.el.credit.append(link);
    } else {
      this.el.credit.hidden = true;
    }
    this.el.dialog.showModal();
    this.setControlsVisible(false);
    this.setStatus('Ouverture du numéro…');
    try {
      const format = item.local ? item.format : String(item.filename || '').split('.').pop().toLowerCase();
      if (format === 'pdf') await this.openPdf(item);
      else if (format === 'epub') await this.openEpub(item);
      else {
        if (item.local) {
          this.pages = Array.isArray(item.pages) ? item.pages : (item.pagePaths || []).map(path => ({ name: path.split('/').pop(), path }));
        } else if (item.demoPages) {
          this.pages = naturalPages(item);
        } else {
          const response = await fetch('/api/comics/' + encodeURIComponent(item.id) + '/index', { credentials: 'same-origin' });
          if (!response.ok) throw new Error('Ce fichier ne peut pas être ouvert comme CBZ.');
          const index = await response.json();
          this.pages = Array.isArray(index.pages) ? index.pages : [];
        }
        if (!this.pages.length) throw new Error('Ce comic ne contient aucune page lisible.');
        this.pageCount = this.pages.length;
        this.pageIndex = Math.min(this.pageIndex, this.pageCount - 1);
        this.setStatus('');
        this.syncControls();
        await this.renderPages();
      }
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : 'Ce fichier ne peut pas être ouvert.', true);
    }
    this.syncControls();
    this.onProgress();
  }

  contextLine(item) {
    const parts = [];
    if (item.series) parts.push(item.series);
    if (item.volume) parts.push('Volume ' + item.volume);
    if (item.issue) parts.push('N° ' + item.issue);
    if (item.local) parts.push('Sur cet appareil');
    return parts.join(' · ') || (item.description || 'Bibliothèque LoSP Comics');
  }

  async openPdf(item) {
    this.setStatus('Ouverture du PDF…');
    const pdfjs = await loadPdfJs();
    let source;
    if (item.local) source = { data: await item.file.arrayBuffer() };
    else source = { url: '/api/media/' + encodeURIComponent(item.id), withCredentials: true, rangeChunkSize: 65536 };
    this.pdf = await pdfjs.getDocument(source).promise;
    this.pageCount = this.pdf.numPages;
    this.pageIndex = Math.min(this.pageIndex, Math.max(0, this.pageCount - 1));
    this.setStatus('');
    this.syncControls();
    await this.renderPages();
  }

  async openEpub(item) {
    this.setStatus('Préparation du livre EPUB…');
    const ePub = await loadEpubJs();
    let source = item.file;
    if (!item.local) {
      const response = await fetch('/api/media/' + encodeURIComponent(item.id), { credentials: 'same-origin' });
      if (!response.ok) throw new Error('EPUB impossible à récupérer depuis la bibliothèque.');
      source = await response.blob();
    }
    this.epub = ePub(source);
    await this.epub.ready;
    this.rendition = this.epub.renderTo(this.el.surface, {
      width: '100%',
      height: '100%',
      flow: this.continuous ? 'scrolled' : 'paginated',
      spread: this.spread ? 'always' : 'none',
      allowScriptedContent: false
    });
    this.rendition.direction(this.direction);
    this.rendition.on('relocated', location => {
      if (!location || !location.start) return;
      this.pageIndex = Math.max(0, Number(location.start.index) || 0);
      this.pageCount = Math.max(1, Number(this.epub.spine && this.epub.spine.items && this.epub.spine.items.length) || 1);
      const cfi = location.start.cfi || '';
      saveValue(this.item.id, this.pageIndex, cfi);
      this.syncControls(location.start.displayed && location.start.displayed.page, location.start.displayed && location.start.displayed.total);
      this.onProgress();
    });
    this.el.surface.replaceChildren();
    const saved = savedValue(item.id);
    await this.rendition.display(saved.cfi || undefined);
    this.pageCount = Math.max(1, Number(this.epub.spine && this.epub.spine.items && this.epub.spine.items.length) || 1);
    this.setStatus('');
    this.buildEpubToc();
    this.syncControls();
  }

  buildEpubToc() {
    const select = this.el.toc;
    select.replaceChildren(new Option('Sommaire', ''));
    const rows = this.epub && this.epub.navigation && Array.isArray(this.epub.navigation.toc) ? this.epub.navigation.toc : [];
    const flatten = (items, depth) => {
      for (const row of items) {
        const option = new Option('　'.repeat(Math.min(depth, 4)) + safeText(row.label || row.title || 'Chapitre'), safeText(row.href));
        select.append(option);
        if (Array.isArray(row.subitems)) flatten(row.subitems, depth + 1);
      }
    };
    flatten(rows, 0);
    select.hidden = rows.length === 0;
    select.onchange = () => {
      if (select.value && this.rendition) this.rendition.display(select.value);
      select.value = '';
    };
  }

  async renderPages() {
    if (!this.item || this.item.format === 'epub' || (!this.item.local && String(this.item.filename || '').toLowerCase().endsWith('.epub'))) return;
    if (this.continuous) {
      this.renderContinuous();
      return;
    }
    if (this.continuousObserver) this.continuousObserver.disconnect();
    this.continuousObserver = null;
    this.renderToken += 1;
    const token = this.renderToken;
    this.el.surface.classList.remove('is-continuous');
    this.el.surface.replaceChildren();
    const count = this.pageCount;
    if (!count) {
      this.releaseObjectUrlsExcept([]);
      return;
    }
    if (this.spread && this.pageIndex > 0) this.pageIndex = 1 + Math.floor((this.pageIndex - 1) / 2) * 2;
    const indexes = this.spread && this.pageIndex > 0
      ? [this.pageIndex, this.pageIndex + 1].filter(index => index < count)
      : [this.pageIndex];
    this.releaseObjectUrlsExcept(indexes);
    const sheet = document.createElement('div');
    sheet.className = 'reader-sheet' + (indexes.length > 1 ? ' spread' : '');
    sheet.dir = this.direction;
    this.el.surface.append(sheet);
    this.setStatus('');
    this.syncControls();
    this.visiblePageIndexes = indexes.slice();
    this.setCacheWindow(indexes, 2);
    const pageTasks = indexes.map(async index => {
      const page = this.pages[index] || { name: 'Page ' + (index + 1) };
      const slot = document.createElement('section');
      slot.className = 'reader-page';
      slot.setAttribute('aria-label', 'Page ' + (index + 1));
      const spinner = document.createElement('span');
      spinner.className = 'reader-loading';
      spinner.setAttribute('aria-hidden', 'true');
      slot.append(spinner);
      sheet.append(slot);
      try {
        if (page.url) {
          const image = new Image();
          image.className = 'reader-page-media is-image';
          image.alt = 'Page ' + (index + 1) + ' · ' + safeText(page.name);
          image.decoding = 'async';
          image.src = page.url;
          if (token === this.renderToken) slot.replaceChildren(image);
          return;
        }
        const blob = await this.getPageBlob(index);
        if (token !== this.renderToken) return;
        const url = URL.createObjectURL(blob);
        this.objectUrls.set(index, url);
        const image = new Image();
        image.className = 'reader-page-media is-image';
        image.alt = 'Page ' + (index + 1) + ' · ' + safeText(page.name);
        image.decoding = 'async';
        image.src = url;
        slot.replaceChildren(image);
      } catch (error) {
        if (token === this.renderToken) {
          slot.replaceChildren();
          const message = document.createElement('p');
          message.className = 'reader-context';
          message.textContent = error instanceof Error ? error.message : 'Page indisponible.';
          slot.append(message);
        }
      }
    });
    await Promise.all(pageTasks);
    if (token !== this.renderToken) return;
    this.applyZoom();
    this.preloadAhead();
  }

  renderContinuous() {
    if (this.continuousObserver) this.continuousObserver.disconnect();
    this.continuousObserver = null;
    this.renderToken += 1;
    const token = this.renderToken;
    this.el.surface.classList.add('is-continuous');
    this.el.surface.replaceChildren();
    this.visiblePageIndexes = [this.pageIndex];
    this.continuousActiveIndexes.clear();
    this.setCacheWindow(this.visiblePageIndexes, 2);
    this.releaseObjectUrlsExcept([]);
    const slots = [];
    for (let index = 0; index < this.pageCount; index++) {
      const slot = document.createElement('section');
      slot.className = 'reader-slot';
      slot.dataset.page = String(index);
      slot.setAttribute('aria-label', 'Page ' + (index + 1));
      slots.push(slot);
      this.el.surface.append(slot);
    }
    this.continuousObserver = new IntersectionObserver(entries => {
      if (token !== this.renderToken) return;
      let best = null;
      const visible = [];
      for (const entry of entries) {
        const index = Number(entry.target.dataset.page);
        if (entry.isIntersecting) {
          visible.push({ slot: entry.target, index });
          if (!best || entry.intersectionRatio > best.ratio) best = { index, ratio: entry.intersectionRatio };
        } else if (Math.abs(index - this.pageIndex) > 3) {
          this.unloadContinuousSlot(entry.target, index);
        }
      }
      if (visible.length) {
        this.visiblePageIndexes = visible.map(row => row.index);
        this.setCacheWindow(this.visiblePageIndexes, 0);
        visible.forEach(row => this.loadContinuousSlot(row.slot, row.index, token));
      }
      if (best && best.ratio >= 0.35) {
        this.pageIndex = best.index;
        saveValue(this.item.id, this.pageIndex);
        this.syncControls();
        this.onProgress();
      }
      for (const index of [...this.continuousActiveIndexes]) {
        if (Math.abs(index - this.pageIndex) <= 2) continue;
        const slot = this.el.surface.querySelector('[data-page="' + index + '"]');
        if (slot) this.unloadContinuousSlot(slot, index);
      }
    }, { root: this.el.surface, rootMargin: '95% 0px', threshold: [0.1, 0.35, 0.65] });
    slots.forEach(slot => this.continuousObserver.observe(slot));
    this.setStatus('');
    this.syncControls();
    const target = slots[Math.min(this.pageIndex, slots.length - 1)];
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  }

  async loadContinuousSlot(slot, index, token) {
    if (slot.dataset.loaded === 'true' || slot.dataset.loading === 'true' || token !== this.renderToken) return;
    const loadId = String((Number(slot.dataset.loadId) || 0) + 1);
    slot.dataset.loadId = loadId;
    slot.dataset.loading = 'true';
    this.continuousActiveIndexes.add(index);
    try {
      const page = this.pages[index] || { name: 'Page ' + (index + 1) };
      const image = new Image();
      image.className = 'reader-page-media is-image';
      image.alt = 'Page ' + (index + 1) + ' · ' + safeText(page.name);
      image.decoding = 'async';
      if (page.url) {
        image.src = page.url;
      } else {
        const blob = await this.getPageBlob(index);
        if (token !== this.renderToken || slot.dataset.loadId !== loadId || !slot.isConnected) return;
        const url = URL.createObjectURL(blob);
        this.objectUrls.set(index, url);
        image.src = url;
      }
      if (token === this.renderToken && slot.dataset.loadId === loadId && slot.isConnected) {
        slot.dataset.loaded = 'true';
        slot.replaceChildren(image);
      }
    } catch (error) {
      if (token === this.renderToken && slot.dataset.loadId === loadId && slot.isConnected) {
        slot.dataset.loaded = 'false';
        slot.textContent = error instanceof Error ? error.message : 'Page indisponible.';
      }
    } finally {
      if (slot.dataset.loadId === loadId) {
        slot.dataset.loading = 'false';
        if (slot.dataset.loaded !== 'true') this.continuousActiveIndexes.delete(index);
      }
    }
  }

  unloadContinuousSlot(slot, index) {
    this.continuousActiveIndexes.delete(index);
    const loadId = String((Number(slot.dataset.loadId) || 0) + 1);
    slot.dataset.loadId = loadId;
    slot.dataset.loading = 'false';
    const url = this.objectUrls.get(index);
    if (url) {
      URL.revokeObjectURL(url);
      this.objectUrls.delete(index);
    }
    if (slot.dataset.loaded === 'true' || slot.childNodes.length) {
      slot.dataset.loaded = 'false';
      slot.replaceChildren();
    }
  }

  setCacheWindow(indexes, lookahead = 2) {
    const valid = [...new Set(indexes.map(Number))]
      .filter(index => Number.isInteger(index) && index >= 0 && index < this.pageCount);
    const keep = new Set(valid.slice(0, 5));
    const target = Math.min(5, keep.size + Math.max(0, Number(lookahead) || 0));
    let cursor = keep.size ? Math.max(...keep) + 1 : Math.max(0, this.pageIndex);
    while (keep.size < target && cursor < this.pageCount) keep.add(cursor++);
    if (keep.size < target && valid.length) {
      cursor = Math.min(...valid) - 1;
      while (keep.size < target && cursor >= 0) keep.add(cursor--);
    }
    this.cacheWindow = keep;
    for (const index of this.pageCache.keys()) {
      if (!keep.has(index)) this.pageCache.delete(index);
    }
  }

  async getPageBlob(index) {
    if (this.pageCache.has(index)) {
      const blob = this.pageCache.get(index);
      this.pageCache.delete(index);
      this.pageCache.set(index, blob);
      return blob;
    }
    const existing = this.pageLoadPromises.get(index);
    if (existing) return existing;
    const session = this.readerSession;
    const pending = (async () => {
      const page = this.pages[index];
      const blob = this.pdf ? await this.pdfPageBlob(index) : await loadPageBlob(this.item, page);
      const result = asBlob(blob);
      if (session !== this.readerSession) return result;
      if (!this.cacheWindow.has(index)) return result;
      this.pageCache.set(index, result);
      while (this.pageCache.size > 5) this.pageCache.delete(this.pageCache.keys().next().value);
      return result;
    })();
    this.pageLoadPromises.set(index, pending);
    try { return await pending; }
    finally { if (this.pageLoadPromises.get(index) === pending) this.pageLoadPromises.delete(index); }
  }

  releaseObjectUrlsExcept(indexes) {
    const keep = new Set(indexes);
    for (const [index, url] of this.objectUrls) {
      if (keep.has(index)) continue;
      URL.revokeObjectURL(url);
      this.objectUrls.delete(index);
    }
  }

  async pdfPageBlob(index) {
    const page = await this.pdf.getPage(index + 1);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = Math.min(1500, Math.max(650, this.el.surface.clientWidth * (this.spread ? 0.92 : 1.65)));
    const scale = Math.min(2.4, Math.max(0.7, targetWidth / baseViewport.width));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas indisponible pour ce PDF.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Rendu PDF impossible.')), 'image/jpeg', 0.92));
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
    return blob;
  }

  preloadAhead() {
    if (!this.item || this.continuous || this.pageCount < 2) return;
    const visible = new Set(this.visiblePageIndexes.length ? this.visiblePageIndexes : [this.pageIndex]);
    for (const index of this.cacheWindow) {
      if (!visible.has(index) && !this.pages[index]?.url) this.getPageBlob(index).catch(() => {});
    }
  }

  syncControls(displayPage, displayedTotal) {
    const count = this.pageCount || this.pages.length;
    this.el.slider.max = String(Math.max(0, count - 1));
    this.el.slider.value = String(Math.min(this.pageIndex, Math.max(0, count - 1)));
    this.el.label.textContent = displayPage && displayedTotal
      ? String(displayPage) + ' / ' + String(displayedTotal)
      : formatPage(this.pageIndex, count);
    this.el.mode.textContent = this.spread ? '2 pages' : '1 page';
    this.el.mode.setAttribute('aria-pressed', String(this.spread));
    this.el.scroll.textContent = this.continuous ? 'Défilement continu' : 'Page par page';
    this.el.scroll.setAttribute('aria-pressed', String(this.continuous));
    this.el.direction.value = this.direction;
    this.el.prev.querySelector('[aria-hidden=true]').textContent = this.direction === 'rtl' ? '→' : '←';
    this.el.next.querySelector('[aria-hidden=true]').textContent = this.direction === 'rtl' ? '←' : '→';
    this.el.zoomReset.textContent = String(Math.round(this.zoom * 100)) + ' %';
    const hasToc = Boolean(this.epub && this.epub.navigation && Array.isArray(this.epub.navigation.toc) && this.epub.navigation.toc.length);
    this.el.toc.hidden = !hasToc;
    const tocWrap = this.el.toc.closest('.reader-select');
    if (tocWrap) tocWrap.hidden = !hasToc;
    this.refreshBookmarks();
  }

  move(direction) {
    if (!this.item) return;
    if (this.rendition) {
      const operation = direction > 0 ? this.rendition.next() : this.rendition.prev();
      Promise.resolve(operation).catch(() => {});
      return;
    }
    const step = this.spread ? 2 : 1;
    let target = this.pageIndex + direction * step;
    if (this.spread && this.pageIndex === 0 && direction > 0) target = 1;
    this.goTo(target);
  }

  goTo(index) {
    if (!this.item) return;
    const target = Math.max(0, Math.min(this.pageCount - 1, Number(index) || 0));
    if (this.rendition && this.epub) {
      const spineItem = this.epub.spine.get(target);
      if (spineItem) this.rendition.display(spineItem.href);
      return;
    }
    this.pageIndex = target;
    saveValue(this.item.id, target);
    if (this.continuous) {
      const slot = this.el.surface.querySelector('[data-page="' + target + '"]');
      if (slot) slot.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else {
      this.renderPages();
    }
    this.onProgress();
  }

  setSpread(value) {
    this.spread = Boolean(value);
    try { localStorage.setItem('losp-media:comic:spread', String(this.spread)); } catch {}
    if (this.rendition) this.rendition.spread(this.spread ? 'always' : 'none');
    if (!this.rendition && !this.continuous) this.renderPages();
    this.syncControls();
  }

  setContinuous(value) {
    this.continuous = Boolean(value);
    try { localStorage.setItem('losp-media:comic:continuous', String(this.continuous)); } catch {}
    if (this.rendition) this.rendition.flow(this.continuous ? 'scrolled' : 'paginated');
    else if (this.pages.length || this.pdf) this.renderPages();
    this.syncControls();
  }

  setDirection(value) {
    this.direction = value === 'rtl' ? 'rtl' : 'ltr';
    try { localStorage.setItem('losp-media:comic:direction', this.direction); } catch {}
    if (this.rendition) this.rendition.direction(this.direction);
    else if (!this.continuous) this.renderPages();
    this.syncControls();
  }

  setZoom(value) {
    this.zoom = Math.max(1, Math.min(3, Math.round(value * 4) / 4));
    if (this.zoom === 1) { this.panX = 0; this.panY = 0; }
    this.applyZoom();
    this.syncControls();
  }

  applyZoom() {
    this.el.surface.querySelectorAll('.reader-page-media').forEach(element => {
      element.style.setProperty('--comic-zoom', String(this.zoom));
      element.style.setProperty('--pan-x', this.panX + 'px');
      element.style.setProperty('--pan-y', this.panY + 'px');
    });
  }

  isCenterPoint(x, y) {
    const rect = this.el.surface.getBoundingClientRect();
    const localX = (x - rect.left) / Math.max(1, rect.width);
    const localY = (y - rect.top) / Math.max(1, rect.height);
    return localX >= 0.3 && localX <= 0.7 && localY >= 0.22 && localY <= 0.78;
  }

  clearGestureTimer() {
    if (this.gestureTimer) clearTimeout(this.gestureTimer);
    this.gestureTimer = 0;
  }

  toggleControls() {
    this.setControlsVisible(!this.controlsVisible);
  }

  setControlsVisible(visible) {
    this.controlsVisible = Boolean(visible);
    this.el.shell.classList.toggle('is-immersive', !this.controlsVisible);
    if (this.el.controlsToggle) {
      this.el.controlsToggle.setAttribute('aria-pressed', String(this.controlsVisible));
      this.el.controlsToggle.setAttribute('aria-label', this.controlsVisible ? 'Masquer les commandes' : 'Afficher les commandes');
      this.el.controlsToggle.textContent = this.controlsVisible ? '×' : '☰';
    }
  }

  handleTap(x, y) {
    if (!this.isCenterPoint(x, y)) return;
    const now = Date.now();
    if (this.lastTap && now - this.lastTap.at < 340 && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 44) {
      if (this.tapTimer) clearTimeout(this.tapTimer);
      this.tapTimer = 0;
      this.lastTap = null;
      this.setZoom(this.zoom > 1 ? 1 : 2.25);
      return;
    }
    this.lastTap = { x, y, at: now };
    this.tapTimer = setTimeout(() => {
      this.tapTimer = 0;
      this.lastTap = null;
      this.toggleControls();
    }, 350);
  }

  pointerDown(event) {
    if (event.target.closest('button,select,input,summary')) return;
    try { this.el.surface.setPointerCapture(event.pointerId); } catch {}
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 1) {
      this.pointerOrigin = { x: event.clientX, y: event.clientY, at: Date.now(), moved: false, pinched: false, longPressed: false };
      if (event.pointerType === 'touch') {
        this.gestureTimer = setTimeout(() => {
          if (this.pointers.size === 1 && this.pointerOrigin && !this.pointerOrigin.moved && this.isCenterPoint(event.clientX, event.clientY)) {
            this.pointerOrigin.longPressed = true;
            this.toggleControls();
          }
          this.gestureTimer = 0;
        }, 560);
      }
    } else if (this.pointers.size >= 2) {
      this.clearGestureTimer();
      if (this.pointerOrigin) this.pointerOrigin.pinched = true;
    }
    if (this.pointers.size === 2) {
      const points = Array.from(this.pointers.values());
      this.pinchDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      this.pinchZoom = this.zoom;
    }
  }

  pointerMove(event) {
    if (!this.pointers.has(event.pointerId)) return;
    const previous = this.pointers.get(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointerOrigin && Math.hypot(event.clientX - this.pointerOrigin.x, event.clientY - this.pointerOrigin.y) > 9) {
      this.pointerOrigin.moved = true;
      this.clearGestureTimer();
    }
    if (this.pointers.size >= 2) {
      if (this.pointerOrigin) this.pointerOrigin.pinched = true;
      const points = Array.from(this.pointers.values());
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (this.pinchDistance) this.setZoom(this.pinchZoom * distance / this.pinchDistance);
    } else if (this.zoom > 1) {
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) {
        if (this.pointerOrigin) this.pointerOrigin.moved = true;
        this.panX += dx;
        this.panY += dy;
        this.applyZoom();
      }
    }
  }

  pointerUp(event, cancelled = false) {
    if (!this.pointers.has(event.pointerId)) return;
    const origin = this.pointerOrigin;
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinchDistance = 0;
    if (this.pointers.size) return;
    this.clearGestureTimer();
    if (origin && !cancelled && !origin.pinched && !origin.longPressed) {
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      if (this.zoom === 1 && !this.continuous && Date.now() - origin.at < 900 &&
          Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        const forward = this.direction === 'rtl' ? dx > 0 : dx < 0;
        this.move(forward ? 1 : -1);
      } else if (!origin.moved && Date.now() - origin.at < 420) {
        this.handleTap(event.clientX, event.clientY);
      }
    }
    this.pointerOrigin = null;
  }
  toggleWide() {
    this.isWide = !this.isWide;
    this.el.shell.classList.toggle('is-wide', this.isWide);
    if (this.isWide && this.el.shell.requestFullscreen) {
      this.el.shell.requestFullscreen().then(() => {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      }).catch(() => {});
    } else {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    }
    this.el.orientation.setAttribute('aria-pressed', String(this.isWide));
    this.el.orientation.setAttribute('aria-label', this.isWide ? 'Quitter le plein écran' : 'Mode plein écran');
  }

  bookmarks() {
    try {
      const value = JSON.parse(localStorage.getItem('losp-media:comic:bookmarks:' + this.item.id) || '[]');
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  }

  toggleBookmark() {
    if (!this.item) return;
    const rows = this.bookmarks();
    const existing = rows.findIndex(row => row.page === this.pageIndex && (!row.cfi || row.cfi === savedValue(this.item.id).cfi));
    if (existing >= 0) rows.splice(existing, 1);
    else rows.push({ page: this.pageIndex, cfi: savedValue(this.item.id).cfi || '', title: 'Page ' + (this.pageIndex + 1) });
    try { localStorage.setItem('losp-media:comic:bookmarks:' + this.item.id, JSON.stringify(rows)); } catch {}
    this.refreshBookmarks();
    this.onProgress();
  }

  openBookmark(value) {
    if (!value || !this.item) return;
    const row = this.bookmarks()[Number(value)];
    if (!row) return;
    if (this.rendition && row.cfi) this.rendition.display(row.cfi);
    else this.goTo(row.page);
    this.el.bookmarkList.value = '';
  }

  refreshBookmarks() {
    if (!this.item) {
      this.el.bookmarkList.replaceChildren(new Option('Marque-pages', ''));
      return;
    }
    const rows = this.bookmarks();
    this.el.bookmarkList.replaceChildren(new Option(rows.length ? 'Marque-pages · ' + rows.length : 'Marque-pages', ''));
    rows.forEach((row, index) => this.el.bookmarkList.add(new Option(row.title || ('Page ' + (row.page + 1)), String(index))));
    const marked = rows.some(row => row.page === this.pageIndex);
    this.el.bookmark.setAttribute('aria-pressed', String(marked));
    this.el.bookmark.textContent = marked ? '★ Marque-page' : '☆ Marque-page';
  }

  close() {
    this.renderToken += 1;
    this.readerSession += 1;
    if (this.continuousObserver) this.continuousObserver.disconnect();
    this.continuousObserver = null;
    this.objectUrls.forEach(url => URL.revokeObjectURL(url));
    this.objectUrls.clear();
    this.pageCache.clear();
    this.pageLoadPromises.clear();
    this.cacheWindow.clear();
    this.visiblePageIndexes = [];
    this.continuousActiveIndexes.clear();
    this.pointers.clear();
    this.pointerOrigin = null;
    this.clearGestureTimer();
    if (this.tapTimer) clearTimeout(this.tapTimer);
    this.tapTimer = 0;
    this.lastTap = null;
    this.setControlsVisible(false);
    if (this.pdf) {
      try { this.pdf.destroy(); } catch {}
    }
    this.pdf = null;
    if (this.epub) {
      try { this.epub.destroy(); } catch {}
    }
    this.epub = null;
    this.rendition = null;
    this.pages = [];
    this.pageCount = 0;
    this.continuous = this.readSetting('losp-media:comic:continuous', false);
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.isWide = false;
    this.el.shell.classList.remove('is-wide');
    this.el.orientation.setAttribute('aria-pressed', 'false');
    this.el.surface.classList.remove('is-continuous');
    this.el.surface.replaceChildren();
    if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    this.item = null;
    this.setStatus('');
  }
}
