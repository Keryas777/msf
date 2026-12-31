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

test('catalogue opens a player-ready detail sheet before playback', () => {
  assert.match(videoHtml, /id="video-details"/);
  assert.match(videoHtml, /id="detail-watch"/);
  assert.match(videoHtml, /id="detail-audio-select"/);
  assert.match(videoHtml, /id="detail-subtitle-select"/);
  assert.match(videoHtml, /id="detail-restart"/);
  assert.doesNotMatch(videoHtml, /id="detail-quality"|id="detail-audio"|id="detail-subtitles"|Codec|résolution technique|nom du fichier/i);
  assert.match(videoJs, /card\.querySelector\('\[data-open\]'\)\.onclick=\(\)=>showDetails\(item\)/);
  assert.match(videoJs, /document\.querySelector\('#detail-watch'\)\.onclick=\(\)=>/);
  assert.match(videoJs, /const choices=\{audio:document\.querySelector\('#detail-audio-select'\)\.value,subtitle:document\.querySelector\('#detail-subtitle-select'\)\.value\}/);
});

test('audio, subtitle, and quality selectors control real available tracks', () => {
  assert.match(videoJs, /audioSelect\.addEventListener\('change',\(\)=>activateAudio/);
  assert.match(videoJs, /subtitleSelect\.addEventListener\('change',\(\)=>activateSubtitle/);
  assert.ok(videoJs.includes(".replace(/[_-]+/g,' ')"));
  assert.match(videoJs, /shakaPlayer\.selectAudioTrack\(track,2\)/);
  assert.match(videoJs, /shakaPlayer\.selectTextTrack\(selected\|\|null\)/);
  assert.match(videoJs, /variants=shakaPlayer\.getVariantTracks\(\)/);
  assert.match(videoJs, /qualityWrap\.hidden=unique\.size<2/);
  assert.match(videoJs, /selectVariantTrack\(track,true,2\)/);
});

test('resume state survives page closure and can restart from zero', () => {
  assert.match(videoJs, /function saveProgress\(\)/);
  assert.match(videoJs, /localSet\(key\(active\.id\),String\(Math\.floor\(video\.currentTime\)\)\)/);
  assert.match(videoJs, /window\.addEventListener\('pagehide',[\s\S]*keepalive:true/);
  assert.match(videoJs, /document\.querySelector\('#detail-restart'\)\.onclick=[\s\S]*play\(item,choices,true\)/);
  assert.match(videoJs, /document\.querySelector\('#detail-watch'\)\.textContent=canResume\?'Reprendre':'Regarder'/);
  assert.match(videoJs, /function savedDetailChoice\(/);
});

test('poster catalogue stays portrait, uncropped, and free of cross-module player navigation', () => {
  assert.match(videoHtml, /id="back-button"/);
  assert.match(videoHtml, /class="[^"]*\bvideo-home-button\b[^"]*" href="https:\/\/keryas777\.github\.io\/msf\/"/);
  assert.doesNotMatch(videoHtml, /Pôle Media|Retour à LoSP Media|brand-logo/);
  assert.match(mediaCss, /\.app-video \.media-card\.video \.media-poster[^\{]*\{[^}]*aspect-ratio:2\/3/s);
  assert.match(mediaCss, /\.app-video \.media-card\.video \.media-cover[^\{]*\{[^}]*object-fit:contain/s);
});


test('cloud processing is available only through the protected administrator area', () => {
  assert.match(adminHtml, /id="cloud-video-select"/);
  assert.match(adminHtml, /id="cloud-video-id" readonly/);
  assert.match(adminHtml, /process-private-video\.yml/);
  assert.match(adminJs, /item\.visibility==='admins'&&item\.streamingFormat==='file'/);
  assert.match(adminJs, /navigator\.clipboard\.writeText/);
});

test('video administration can associate, preview, and replace a custom poster', () => {
  assert.match(adminHtml, /id="poster-preview"/);
  assert.match(adminHtml, /id="poster-preview-image"/);
  assert.match(adminHtml, /affiche verticale 2:3/);
  assert.match(adminJs, /function updatePosterPreview\(\)/);
  assert.match(adminJs, /kind==='thumbnail'/);
  assert.match(adminJs, /Affiche vidéo 2:3/);
});
