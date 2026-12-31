import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectZipFile } from '../workers/losp-media/zip-index.js';

function zipOneImage(name = 'Page 1.jpg', flags = 0) {
  const filename = Buffer.from(name);
  const payload = Buffer.from([1, 2, 3, 4]);
  const local = Buffer.alloc(30 + filename.length + payload.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(flags, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(payload.length, 22);
  local.writeUInt16LE(filename.length, 26);
  filename.copy(local, 30);
  payload.copy(local, 30 + filename.length);
  const central = Buffer.alloc(46 + filename.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(flags, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(payload.length, 24);
  central.writeUInt16LE(filename.length, 28);
  filename.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return new Blob([local, central, end]);
}

test('indexes one CBZ image without reading the whole archive as a page', async () => {
  const pages = await inspectZipFile(zipOneImage());
  assert.equal(pages.length, 1);
  assert.equal(pages[0].name, 'Page 1.jpg');
  assert.equal(pages[0].method, 0);
  assert.equal(pages[0].offset, 30 + Buffer.byteLength('Page 1.jpg'));
  assert.equal(pages[0].compressedSize, 4);
  assert.equal(pages[0].mimeType, 'image/jpeg');
});

test('rejects encrypted CBZ pages', async () => {
  await assert.rejects(inspectZipFile(zipOneImage('Page.jpg', 1)), /chiffrées/);
});

test('rejects data that is not a ZIP archive', async () => {
  await assert.rejects(inspectZipFile(new Blob(['not a zip'])), /trop petite/);
});