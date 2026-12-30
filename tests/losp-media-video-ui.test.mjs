import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../docs/losp-media/', import.meta.url);
const [videoHtml, videoJs, adminHtml, adminJs, mediaCss] = await Promise.all([
  readFile(new URL('videos/index.html', root), 'utf8'),
  readFile(new URL('videos/videos.js', root), 'utf8'),
  readFile(new URL('admin/index.html', root), 'utf8'),
  readFile(new URL('admin/admin.js', root), 'utf8'),
  readFile(new URL('media.css', root), 'utf8')
]);

test('catalogue opens a metadata detail sheet before playback', () => {
  assert.match(videoHtml, /id="video-details"/);
  assert.match(videoHtml, /id="detail-watch"/);
  assert.match(videoHtml, /id="detail-quality"/);
  assert.match(videoHtml, /id="detail-audio"/);
  assert.match(videoHtml, /id="detail-subtitles"/);
  assert.match(videoJs, /card\.querySelector\('\[data-open\]'\)\.onclick=\(\)=>showDetails\(item\)/);
  assert.match(videoJs, /document\.querySelector\('#detail-watch'\)\.onclick=\(\)=>/);
});

test('poster catalogue stays portrait, uncropped, and free of cross-module player navigation', () => {
  assert.match(videoHtml, /id="back-button"/);
  assert.match(videoHtml, /class="[^"]*\bvideo-home-button\b[^"]*" href="https:\/\/keryas777\.github\.io\/msf\/"/);
  assert.doesNotMatch(videoHtml, /Pôle Media|Retour à LoSP Media|brand-logo/);
  assert.match(mediaCss, /\.app-video \.media-card\.video \.media-poster[^\{]*\{[^}]*aspect-ratio:2\/3/s);
  assert.match(mediaCss, /\.app-video \.media-card\.video \.media-cover[^\{]*\{[^}]*object-fit:contain/s);
});

test('video administration can associate, preview, and replace a custom poster', () => {
  assert.match(adminHtml, /id="poster-preview"/);
  assert.match(adminHtml, /id="poster-preview-image"/);
  assert.match(adminHtml, /affiche verticale 2:3/);
  assert.match(adminJs, /function updatePosterPreview\(\)/);
  assert.match(adminJs, /kind==='thumbnail'/);
  assert.match(adminJs, /Affiche vidéo 2:3/);
});
