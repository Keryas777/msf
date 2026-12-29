import{loadCatalog,escapeHtml,formatDate,setMessage}from'../shared.js';
const library=document.querySelector('#library'),message=document.querySelector('#message'),search=document.querySelector('#search'),sort=document.querySelector('#sort'),filter=document.querySelector('#filter'),dialog=document.querySelector('#reader'),surface=document.querySelector('#reader-surface'),slider=document.querySelector('#page-slider'),label=document.querySelector('#page-label');
let items=[],current=null,pages=[],pageIndex=0,spread=false,serial=0,objectUrls=[],coverUrls=[];try{spread=localStorage.getItem('losp-media:comic:spread')==='true'}catch{}document.querySelector('#mode').textContent=spread?'2×':'1×';
const favoritesKey='losp-media:favorites:comic';function favoriteIds(){try{const value=JSON.parse(localStorage.getItem(favoritesKey)||'[]');return Array.isArray(value)?value:[]}catch{return[]}}function isFavorite(id){return favoriteIds().includes(id)}function toggleFavorite(id){const values=new Set(favoriteIds());if(values.has(id))values.delete(id);else values.add(id);try{localStorage.setItem(favoritesKey,JSON.stringify([...values]))}catch{}}const progressKey=id=>'losp-media:comic:'+id;
function progress(id){try{return Number(localStorage.getItem(progressKey(id))||0)||0}catch{return 0}}
async function pageBlob(item,page){
 const response=await fetch('/api/media/'+encodeURIComponent(item.id),{headers:{Range:'bytes='+page.offset+'-'+(page.offset+page.compressedSize-1)}});
 if(!response.ok&&response.status!==206)throw Error('Impossible de charger cette page.');
 const bytes=await response.arrayBuffer();
 if(page.method===0)return new Blob([bytes],{type:page.mimeType});
 if(!('DecompressionStream'in window))throw Error('La décompression de ce CBZ n’est pas disponible dans ce navigateur.');
 const blob=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
 return new Blob([blob],{type:page.mimeType});
}
async function cover(item,poster){
 if(item.thumbnailId){poster.style.backgroundImage='linear-gradient(#07132122,#07132155),url(/api/media/'+encodeURIComponent(item.thumbnailId)+')';poster.querySelector('.poster-monogram').hidden=true;return}
 try{const r=await fetch('/api/comics/'+encodeURIComponent(item.id)+'/index');if(!r.ok)return;const data=await r.json();if(!data.pages?.length)return;const blob=await pageBlob(item,data.pages[0]);const url=URL.createObjectURL(blob);coverUrls.push(url);poster.style.backgroundImage='linear-gradient(#07132122,#07132155),url('+JSON.stringify(url)+')';poster.querySelector('.poster-monogram').hidden=true}catch{}}
function draw(){
 coverUrls.forEach(URL.revokeObjectURL);coverUrls=[];
 const q=search.value.trim().toLocaleLowerCase('fr');let visible=items.filter(x=>(x.title+' '+(x.description||'')+' '+x.filename+' '+x.series+' '+x.volume+' '+x.issue+' '+x.category+' '+x.collection+' '+x.universe+' '+(x.authors||[]).join(' ')+' '+(x.characters||[]).join(' ')).toLocaleLowerCase('fr').includes(q)&&(!filter.value||(filter.value==='favorites'?isFavorite(x.id):(filter.value.startsWith('category:')?x.category===filter.value.slice(9):x.collection===filter.value.slice(11))));
 visible.sort(sort.value==='title'?(a,b)=>a.title.localeCompare(b.title,'fr'):sort.value==='progress'?(a,b)=>progress(b.id)-progress(a.id):(a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)));
 if(!visible.length){library.innerHTML=filter.value==='favorites'?'<div class="empty-state"><strong>Aucun favori pour le moment</strong>Ajoutez un comic à vos favoris depuis sa fiche.</div>':'<div class="empty-state"><strong>Aucun comic pour le moment</strong>Les nouvelles collections apparaîtront ici dès leur publication.</div>';return}
 library.innerHTML=visible.map(x=>'<article class="media-card comic" tabindex="0" role="button" data-id="'+escapeHtml(x.id)+'"><div class="media-poster"><span class="poster-type">COMIC</span><span class="poster-monogram">'+escapeHtml(x.title.slice(0,1).toUpperCase())+'</span></div><div class="media-copy"><h3>'+escapeHtml(x.title)+'</h3><p>'+escapeHtml(x.description||'Ouvrir ce comic dans la visionneuse LoSP.')+'</p><div class="media-meta"><span>'+escapeHtml(x.language&&x.language!=='und'?x.language.toUpperCase():'')+'</span><span>'+(progress(x.id)?'Page '+(progress(x.id)+1):escapeHtml(formatDate(x.createdAt)))+'</span><button class="favorite-toggle" type="button" data-favorite="'+escapeHtml(x.id)+'" aria-label="'+(isFavorite(x.id)?'Retirer des favoris':'Ajouter aux favoris')+'" aria-pressed="'+isFavorite(x.id)+'">'+(isFavorite(x.id)?'★':'☆')+'</button></div></div></article>').join('');
 const cards=[...library.querySelectorAll('.media-card')];cards.forEach(card=>{const x=visible.find(i=>i.id===card.dataset.id),open=()=>openComic(x);card.addEventListener('click',e=>{if(e.target.closest('[data-favorite]'))return;open()});card.querySelector('[data-favorite]').addEventListener('click',e=>{e.stopPropagation();toggleFavorite(x.id);draw()});card.addEventListener('keydown',e=>{if(e.target.closest('[data-favorite]'))return;if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}})});
 if('IntersectionObserver'in window){const io=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){io.unobserve(entry.target);cover(visible.find(x=>x.id===entry.target.dataset.id),entry.target.querySelector('.media-poster'))}}),{rootMargin:'180px'});cards.forEach(card=>io.observe(card))}
}
async function render(){
 const run=++serial;objectUrls.forEach(URL.revokeObjectURL);objectUrls=[];surface.replaceChildren();
 const indices=spread?[pageIndex,pageIndex+1].filter(i=>i<pages.length):[pageIndex];surface.classList.toggle('spread',spread);label.textContent=(pageIndex+1)+' / '+pages.length;slider.value=String(pageIndex);
 for(const i of indices){const img=document.createElement('img');img.alt='Page '+(i+1)+': '+pages[i].name;surface.append(img);try{const blob=await pageBlob(current,pages[i]);if(run!==serial)return;const url=URL.createObjectURL(blob);objectUrls.push(url);img.src=url}catch(error){if(run===serial)setMessage(message,error.message,true)}}
 try{localStorage.setItem(progressKey(current.id),String(pageIndex))}catch{}
}
async function openComic(item){
 if(!item)return;current=item;document.querySelector('#reader-title').textContent=item.title;setMessage(message,'');
 try{const response=await fetch('/api/comics/'+encodeURIComponent(item.id)+'/index');if(!response.ok)throw Error('Ce fichier ne peut pas être ouvert comme CBZ.');pages=(await response.json()).pages;pageIndex=Math.min(progress(item.id),Math.max(0,pages.length-1));slider.max=String(Math.max(0,pages.length-1));dialog.showModal();await render()}catch(error){setMessage(message,error.message,true)}
}
function move(step){if(!pages.length)return;pageIndex=Math.max(0,Math.min(pages.length-1,pageIndex+step*(spread?2:1)));render()}
document.querySelector('#close-reader').onclick=()=>dialog.close();document.querySelector('#prev').onclick=()=>move(-1);document.querySelector('#next').onclick=()=>move(1);
document.querySelector('#mode').onclick=e=>{spread=!spread;e.currentTarget.textContent=spread?'2×':'1×';try{localStorage.setItem('losp-media:comic:spread',String(spread))}catch{}render()};
slider.oninput=()=>{pageIndex=Number(slider.value);render()};dialog.addEventListener('close',()=>{objectUrls.forEach(URL.revokeObjectURL);objectUrls=[]});
window.addEventListener('keydown',e=>{if(dialog.open&&e.key==='ArrowRight')move(1);if(dialog.open&&e.key==='ArrowLeft')move(-1)});
let touchX=null;surface.addEventListener('pointerdown',e=>touchX=e.clientX);surface.addEventListener('pointerup',e=>{if(touchX==null)return;const d=e.clientX-touchX;touchX=null;if(Math.abs(d)>48)move(d<0?1:-1)});
search.oninput=draw;sort.onchange=draw;filter.onchange=draw;
loadCatalog('comic').then(rows=>{items=rows;const options=new Map();rows.forEach(x=>{if(x.category)options.set('category:'+x.category,'Catégorie · '+x.category);if(x.collection)options.set('collection:'+x.collection,'Collection · '+x.collection)});filter.innerHTML='<option value="">Toutes les collections</option><option value="favorites">Favoris</option>'+[...options].sort((a,b)=>a[1].localeCompare(b[1],'fr')).map(([v,l])=>'<option value="'+escapeHtml(v)+'">'+escapeHtml(l)+'</option>').join('');draw();setMessage(message,rows.length?'':'La bibliothèque est prête. Ajoutez vos premiers comics depuis Administration.')}).catch(e=>{library.innerHTML='';setMessage(message,e.message,true)});