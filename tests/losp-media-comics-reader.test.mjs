import test from 'node:test';
import assert from 'node:assert/strict';
import { ComicReader } from '../docs/losp-media/comics/reader.js';
import { readFile } from 'node:fs/promises';

const comicsHtml = await readFile(new URL('../docs/losp-media/comics/index.html', import.meta.url), 'utf8');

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


test('navigation Comics returns to MSF home without a cross-space bar', () => {
  assert.match(comicsHtml, /class="comic-home-button" href="https:\/\/keryas777\.github\.io\/msf\/"/);
  assert.doesNotMatch(comicsHtml, /brand-logo|Espaces LoSP Media/);
});
