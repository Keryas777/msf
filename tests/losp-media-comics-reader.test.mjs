import test from 'node:test';
import assert from 'node:assert/strict';
import { ComicReader } from '../docs/losp-media/comics/reader.js';

function readerHarness(pageCount = 100) {
  const reader = Object.create(ComicReader.prototype);
  reader.item = { id: 'comic-reader-test', filename: 'test.cbz' };
  reader.pages = Array.from({ length: pageCount }, (_, index) => ({
    name: 'Page ' + (index + 1),
    offset: index * 10,
    compressedSize: 4,
    method: 0,
    mimeType: 'image/jpeg'
  }));
  reader.pageCount = pageCount;
  reader.pageIndex = 0;
  reader.pdf = null;
  reader.pageCache = new Map();
  reader.pageLoadPromises = new Map();
  reader.cacheWindow = new Set();
  reader.readerSession = 1;
  reader.renderToken = 7;
  reader.continuousActiveIndexes = new Set();
  reader.objectUrls = new Map();
  return reader;
}

function rangedResponse() {
  return new Response(new Uint8Array([1, 2, 3, 4]), { status: 206 });
}

test('cache de pages : requêtes identiques fusionnées et fenêtre de cinq pages', async t => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return rangedResponse();
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const reader = readerHarness();
  reader.setCacheWindow([8, 9, 10], 2);
  const [first, duplicate] = await Promise.all([
    reader.getPageBlob(8),
    reader.getPageBlob(8)
  ]);
  assert.strictEqual(first, duplicate);
  assert.equal(requests, 1);

  await Promise.all([9, 10, 11, 12].map(index => reader.getPageBlob(index)));
  assert.equal(reader.pageCache.size, 5);
  assert.deepEqual([...reader.pageCache.keys()].sort((a, b) => a - b), [8, 9, 10, 11, 12]);

  reader.setCacheWindow([80, 81, 82], 2);
  await Promise.all([80, 81, 82, 83, 84].map(index => reader.getPageBlob(index)));
  assert.ok(reader.pageCache.size <= 5);
  assert.deepEqual([...reader.pageCache.keys()].sort((a, b) => a - b), [80, 81, 82, 83, 84]);
});

test('navigation rapide : un préchargement devenu lointain ne remplit pas le cache', async t => {
  const originalFetch = globalThis.fetch;
  const resolvers = [];
  globalThis.fetch = () => new Promise(resolve => resolvers.push(resolve));
  t.after(() => { globalThis.fetch = originalFetch; });

  const reader = readerHarness();
  reader.setCacheWindow([0], 2);
  const stale = reader.getPageBlob(0);
  reader.setCacheWindow([50], 2);
  const current = [50, 51, 52].map(index => reader.getPageBlob(index));
  assert.equal(resolvers.length, 4);

  resolvers.forEach(resolve => resolve(rangedResponse()));
  await Promise.all([stale, ...current]);
  assert.ok(reader.pageCache.size <= 5);
  assert.deepEqual([...reader.pageCache.keys()].sort((a, b) => a - b), [50, 51, 52]);
});

test('PDF distant : une page se rend sans entrée d’index CBZ', async () => {
  const reader = readerHarness(1);
  reader.pages = [];
  reader.pdf = {};
  const requested = [];
  reader.pdfPageBlob = async index => {
    requested.push(index);
    return new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
  };
  reader.setCacheWindow([0], 2);
  const page = await reader.getPageBlob(0);
  assert.equal(page.type, 'image/jpeg');
  assert.deepEqual(requested, [0]);
});

test('défilement continu : une page retirée de la vue ne revient pas après sa réponse', async t => {
  const originalFetch = globalThis.fetch;
  const originalImage = globalThis.Image;
  const originalCreateObjectURL = URL.createObjectURL;
  let resolveFetch;
  let createdUrls = 0;
  globalThis.fetch = () => new Promise(resolve => { resolveFetch = resolve; });
  globalThis.Image = class {
    constructor() {
      this.className = '';
      this.alt = '';
      this.decoding = '';
      this.src = '';
    }
  };
  URL.createObjectURL = () => {
    createdUrls++;
    return 'blob:reader-test';
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.Image = originalImage;
    if (originalCreateObjectURL) URL.createObjectURL = originalCreateObjectURL;
    else delete URL.createObjectURL;
  });

  const reader = readerHarness(1);
  reader.cacheWindow = new Set([0]);
  const slot = {
    dataset: { page: '0' },
    isConnected: true,
    childNodes: [],
    replaceChildren(...nodes) { this.childNodes = nodes; },
    set textContent(value) { this._text = value; this.childNodes = value ? [value] : []; },
    get textContent() { return this._text || ''; }
  };
  const loading = reader.loadContinuousSlot(slot, 0, reader.renderToken);
  assert.equal(slot.dataset.loading, 'true');
  reader.unloadContinuousSlot(slot, 0);
  resolveFetch(rangedResponse());
  await loading;

  assert.equal(createdUrls, 0);
  assert.equal(slot.childNodes.length, 0);
  assert.equal(reader.continuousActiveIndexes.size, 0);
});

test('changement de mode : un ancien observateur ne déplace plus la lecture', t => {
  const originalDocument = globalThis.document;
  const originalObserver = globalThis.IntersectionObserver;
  const originalAnimationFrame = globalThis.requestAnimationFrame;
  let observerCallback;
  const slots = [];
  globalThis.document = {
    createElement() {
      const slot = {
        dataset: {},
        className: '',
        childNodes: [],
        setAttribute() {},
        replaceChildren(...nodes) { this.childNodes = nodes; },
        scrollIntoView() {}
      };
      slots.push(slot);
      return slot;
    }
  };
  globalThis.IntersectionObserver = class {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    disconnect() {}
  };
  globalThis.requestAnimationFrame = callback => callback();
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    if (originalObserver === undefined) delete globalThis.IntersectionObserver;
    else globalThis.IntersectionObserver = originalObserver;
    if (originalAnimationFrame === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = originalAnimationFrame;
  });

  const reader = readerHarness(2);
  reader.el = { surface: { classList: { add() {} }, replaceChildren() {}, append() {} } };
  reader.setStatus = () => {};
  reader.syncControls = () => {};
  reader.onProgress = () => {};
  let loads = 0;
  reader.loadContinuousSlot = () => { loads++; };
  reader.renderContinuous();
  const oldToken = reader.renderToken;
  reader.renderToken++;
  observerCallback([{ target: slots[1], isIntersecting: true, intersectionRatio: 1 }]);

  assert.equal(loads, 0);
  assert.equal(reader.pageIndex, 0);
  assert.ok(oldToken < reader.renderToken);
});


function gestureHarness({ zoom = 1, continuous = false, direction = 'ltr' } = {}) {
  const reader = Object.create(ComicReader.prototype);
  reader.pointers = new Map();
  reader.pointerOrigin = null;
  reader.pinchDistance = 0;
  reader.pinchZoom = zoom;
  reader.zoom = zoom;
  reader.panX = 0;
  reader.panY = 0;
  reader.continuous = continuous;
  reader.direction = direction;
  reader.gestureTimer = 0;
  reader.tapTimer = 0;
  reader.lastTap = null;
  reader.controlsVisible = false;
  reader.el = {
    surface: { setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }) },
    shell: { classList: { toggle(_name, value) { reader.controlsVisible = !value; } } },
    controlsToggle: { setAttribute() {}, set textContent(_value) {} }
  };
  reader.moves = [];
  reader.move = value => reader.moves.push(value);
  reader.applyZoom = () => {};
  reader.setZoom = value => { reader.zoom = Math.max(1, Math.min(3, value)); };
  return reader;
}

function pointer(id, x, y, type = 'touch') {
  return { pointerId: id, pointerType: type, clientX: x, clientY: y, target: { closest: () => null } };
}

test('gestes du lecteur : glissement horizontal change la page sans afficher les commandes', () => {
  const reader = gestureHarness();
  reader.pointerDown(pointer(1, 260, 400));
  reader.pointerMove(pointer(1, 170, 405));
  reader.pointerUp(pointer(1, 170, 405));
  assert.deepEqual(reader.moves, [1]);
  assert.equal(reader.controlsVisible, false);
});

test('gestes du lecteur : pincement et déplacement zoomé ne déclenchent pas les commandes', () => {
  const reader = gestureHarness();
  reader.pointerDown(pointer(1, 130, 400));
  reader.pointerDown(pointer(2, 230, 400));
  reader.pointerMove(pointer(2, 280, 400));
  reader.pointerUp(pointer(1, 130, 400));
  reader.pointerUp(pointer(2, 280, 400));
  assert.equal(reader.zoom, 1.5);
  assert.equal(reader.controlsVisible, false);

  reader.zoom = 2;
  reader.pointerDown(pointer(3, 200, 400));
  reader.pointerMove(pointer(3, 235, 430));
  reader.pointerUp(pointer(3, 235, 430));
  assert.deepEqual(reader.moves, []);
  assert.equal(reader.controlsVisible, false);
});

test('gestes du lecteur : double toucher zoome sans faire apparaître les commandes', () => {
  const reader = gestureHarness();
  reader.handleTap(200, 400);
  reader.handleTap(200, 400);
  assert.equal(reader.zoom, 2.25);
  assert.equal(reader.controlsVisible, false);
});

test('gestes du lecteur : un toucher central affiche les commandes après la détection du double toucher', async t => {
  const reader = gestureHarness();
  t.after(() => { if (reader.tapTimer) clearTimeout(reader.tapTimer); });
  reader.pointerDown(pointer(1, 200, 400));
  reader.pointerUp(pointer(1, 200, 400));
  await new Promise(resolve => setTimeout(resolve, 370));
  assert.equal(reader.controlsVisible, true);
});

test('gestes du lecteur : appui long affiche les commandes sans créer un toucher simple', async t => {
  const reader = gestureHarness();
  t.after(() => { if (reader.gestureTimer) clearTimeout(reader.gestureTimer); });
  reader.pointerDown(pointer(1, 200, 400));
  await new Promise(resolve => setTimeout(resolve, 580));
  reader.pointerUp(pointer(1, 200, 400));
  assert.equal(reader.controlsVisible, true);
});
