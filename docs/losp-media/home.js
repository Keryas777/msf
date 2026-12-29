import { loadCatalog } from './shared.js';
const [comics,videos]=await Promise.all([loadCatalog('comic').catch(()=>[]),loadCatalog('video').catch(()=>[])]);
document.querySelector('#comic-count').textContent=String(comics.length).padStart(2,'0');
document.querySelector('#video-count').textContent=String(videos.length).padStart(2,'0');