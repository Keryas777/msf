import{loadCatalog,escapeHtml,formatDate,setMessage}from'../shared.js';

const library=document.querySelector('#library');
const message=document.querySelector('#message');
const search=document.querySelector('#search');
const sort=document.querySelector('#sort');
const filter=document.querySelector('#filter');
const dialog=document.querySelector('#player');
const video=document.querySelector('#video');
const audio=document.querySelector('#audio');
const audioSelect=document.querySelector('#audio-track');
const subtitleSelect=document.querySelector('#subtitle-track');
const qualitySelect=document.querySelector('#quality-track');
const qualityWrap=document.querySelector('#quality-wrap');
const chaptersList=document.querySelector('#chapters');
const playerMessage=document.querySelector('#player-message');
const timeline=document.querySelector('#timeline');
const playButton=document.querySelector('#play-toggle');
const timeCurrent=document.querySelector('#time-current');
const timeDuration=document.querySelector('#time-duration');
const stage=document.querySelector('#video-stage');
let items=[],active=null,shakaPlayer=null,nativeTracks=[],adaptiveAudio=[],adaptiveText=[],variants=[],resumeRestoreHandler=null;
let lastSaved=0,profileState={version:1,favorites:[],history:[],progress:{}},profileStateLoaded=false,syncTimer=0,syncChain=Promise.resolve(),profileDirty={favorites:false,history:false,progress:false};

const key=id=>'losp-media:video:'+id;
const profileCacheKey='losp-media:video-state-cache';
const favoritesKey='losp-media:favorites:video';
const historyKey='losp-media:history:video';
function localGet(name){try{return localStorage.getItem(name)}catch{return null}}
function localSet(name,value){try{localStorage.setItem(name,value)}catch{}}
function localRemove(name){try{localStorage.removeItem(name)}catch{}}
function validMediaId(value){return /^[a-f0-9-]{36}$/i.test(String(value||''))}
function normalizeProfileState(value){
 const row=value&&typeof value==='object'?value:{},ids=list=>[...new Set((Array.isArray(list)?list:[]).filter(validMediaId))].slice(0,200),progress={};
 if(row.progress&&typeof row.progress==='object'&&!Array.isArray(row.progress)){
  for(const [id,item]of Object.entries(row.progress).slice(0,200)){
   const seconds=Number(item&&typeof item==='object'?item.seconds:item),updatedAt=Number(item&&typeof item==='object'?item.updatedAt:0);
   if(validMediaId(id)&&Number.isFinite(seconds)&&seconds>=0&&seconds<=86400)progress[id]={seconds:Math.floor(seconds),updatedAt:Number.isFinite(updatedAt)&&updatedAt>0?Math.floor(updatedAt):0};
  }
 }
 return{version:1,favorites:ids(row.favorites),history:ids(row.history).slice(0,100),progress};
}
function readLocalProfileState(){
 let cached={};try{cached=JSON.parse(localGet(profileCacheKey)||'{}')}catch{}
 const envelope=cached&&typeof cached==='object'?cached:{};
 profileDirty=Object.assign({favorites:false,history:false,progress:false},envelope.dirty||{});
 const state=normalizeProfileState(envelope.state||envelope);
 try{const old=JSON.parse(localGet(favoritesKey)||'[]');if(Array.isArray(old))state.favorites=[...new Set([...old.filter(validMediaId),...state.favorites])].slice(0,200)}catch{}
 try{const old=JSON.parse(localGet(historyKey)||'[]');if(Array.isArray(old))state.history=[...new Set([...old.filter(validMediaId),...state.history])].slice(0,100)}catch{}
 try{
  for(let index=0;index<localStorage.length;index++){
   const name=localStorage.key(index)||'',prefix='losp-media:video:';
   if(!name.startsWith(prefix))continue;
   const id=name.slice(prefix.length),seconds=Number(localStorage.getItem(name));
   if(validMediaId(id)&&Number.isFinite(seconds)&&seconds>=0&&!state.progress[id])state.progress[id]={seconds,updatedAt:0};
  }
 }catch{}
 return state;
}
function mergeProfileState(local,remote,dirty=profileDirty){
 const progress=Object.assign({},remote.progress||{});
 for(const [id,item]of Object.entries(local.progress||{})){
  if(!progress[id]||Number(item.updatedAt||0)>=Number(progress[id].updatedAt||0))progress[id]=item;
 }
 return normalizeProfileState({
  favorites:dirty.favorites?local.favorites:remote.favorites,
  history:dirty.history?[...new Set([...local.history,...remote.history])]:remote.history,
  progress
 });
}
function applyProfileState(value){
 profileState=normalizeProfileState(value);
 localSet(favoritesKey,JSON.stringify(profileState.favorites));
 localSet(historyKey,JSON.stringify(profileState.history));
 localSet(profileCacheKey,JSON.stringify({state:profileState,dirty:profileDirty}));
 for(const [id,item]of Object.entries(profileState.progress))localSet(key(id),String(item.seconds));
}
function saved(id){const entry=profileState.progress[id];return Number(entry?entry.seconds:localGet(key(id))||0)||0}
function favoriteIds(){return profileState.favorites}
function isFavorite(id){return favoriteIds().includes(id)}
function scheduleProfileSync(){
 if(!profileStateLoaded)return;
 clearTimeout(syncTimer);
 syncTimer=setTimeout(()=>{
  const body=JSON.stringify(profileState);
  syncChain=syncChain.catch(()=>{}).then(async()=>{
   const response=await fetch('/api/user/video-state',{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body});
   if(!response.ok)throw new Error('Synchronisation indisponible');
   const savedState=normalizeProfileState(await response.json());
   if(JSON.stringify(profileState)===body){
    profileDirty={favorites:false,history:false,progress:false};applyProfileState(savedState);
   }
   return savedState;
  }).catch(()=>{});
 },700);
}
async function loadProfileState(){
 const local=readLocalProfileState();let remote=null;
 try{
  const response=await fetch('/api/user/video-state',{credentials:'same-origin',cache:'no-store'});
  if(response.ok)remote=normalizeProfileState(await response.json());
 }catch{}
 applyProfileState(remote?mergeProfileState(local,remote):local);
 profileStateLoaded=true;
 if(remote&&(
  profileDirty.favorites||profileDirty.history||profileDirty.progress||
  JSON.stringify(profileState)!==JSON.stringify(remote)
 ))scheduleProfileSync();
}
function toggleFavorite(id){
 const values=new Set(favoriteIds());if(values.has(id))values.delete(id);else values.add(id);
 profileDirty.favorites=true;applyProfileState(Object.assign({},profileState,{favorites:[...values]}));scheduleProfileSync();
}
function markHistory(id){
 profileDirty.history=true;applyProfileState(Object.assign({},profileState,{history:[id,...profileState.history.filter(value=>value!==id)].slice(0,100)}));
 scheduleProfileSync();
}
function formatDuration(seconds){const total=Math.floor(Number(seconds)||0);if(total<=0)return'';const hours=Math.floor(total/3600),minutes=Math.floor(total/60)%60,rest=total%60;return hours?hours+':'+String(minutes).padStart(2,'0')+':'+String(rest).padStart(2,'0'):Math.floor(total/60)+':'+String(rest).padStart(2,'0')}
function formatTime(seconds){const total=Math.max(0,Math.floor(Number(seconds)||0)),hours=Math.floor(total/3600),minutes=Math.floor(total/60)%60,rest=total%60;return hours?hours+':'+String(minutes).padStart(2,'0')+':'+String(rest).padStart(2,'0'):minutes+':'+String(rest).padStart(2,'0')}
function isShort(item){return Number(item.duration)>0&&Number(item.duration)<=180||/short|clip|extrait/i.test((item.category||'')+' '+(item.collection||''))}
function mediaUrl(id){return '/api/media/'+encodeURIComponent(id)}
function makeOption(value,label,selected){const option=document.createElement('option');option.value=value;option.textContent=label;if(selected)option.selected=true;return option}
function textLabel(language,label){const known={fr:'Français',en:'English',es:'Español',de:'Deutsch',it:'Italiano',pt:'Português',ru:'Русский'};return label||known[String(language||'').slice(0,2).toLowerCase()]||String(language||'Langue inconnue').toUpperCase()}
function cardMarkup(item){
 const duration=formatDuration(item.duration),progress=saved(item.id),percent=Number(item.duration)>0?Math.min(100,progress/Number(item.duration)*100):0;
 const poster=item.posterUrl||(item.thumbnailId?mediaUrl(item.thumbnailId):'');
 return '<article class="media-card video" data-id="'+escapeHtml(item.id)+'"><button class="media-open" type="button" data-open="'+escapeHtml(item.id)+'" aria-label="Lire '+escapeHtml(item.title)+'"><div class="media-poster">'+(poster?'<img class="media-cover" alt="" loading="lazy" decoding="async" src="'+escapeHtml(poster)+'">':'')+'<span class="poster-type">'+(isShort(item)?'CLIP':'VIDÉO')+'</span><span class="poster-play">▶</span>'+(percent>0?'<span class="watch-progress" style="--watch-progress:'+percent+'%"></span>':'')+'</div><div class="media-copy"><h3>'+escapeHtml(item.title)+'</h3><p>'+escapeHtml(item.description||'Ouvrir cette vidéo.')+'</p><div class="media-meta"><span>'+escapeHtml(textLabel(item.language))+'</span><span>'+(progress?'Reprendre':'')+'</span><span>'+escapeHtml(duration)+'</span></div></div></button><button class="favorite-toggle" type="button" data-favorite="'+escapeHtml(item.id)+'" aria-label="'+(isFavorite(item.id)?'Retirer des favoris':'Ajouter aux favoris')+'" aria-pressed="'+isFavorite(item.id)+'">'+(isFavorite(item.id)?'★':'☆')+'</button></article>';
}
function bindCards(container,rows){
 container.querySelectorAll('.media-card').forEach(card=>{
  const item=rows.find(row=>row.id===card.dataset.id);
  card.querySelector('[data-open]').onclick=()=>play(item);
  card.querySelector('[data-favorite]').onclick=event=>{event.stopPropagation();toggleFavorite(item.id);draw()};
 });
}
function draw(){
 const q=search.value.trim().toLocaleLowerCase('fr');
 const continueSection=document.querySelector('#continue-section'),continueList=document.querySelector('#continue-list');
 const historyRows=profileState.history.map(id=>items.find(item=>item.id===id)).filter(Boolean);
 const continueRows=historyRows.filter(item=>saved(item.id)>20&&(!Number(item.duration)||saved(item.id)<Number(item.duration)-20));
 const orderedContinue=[...continueRows,...items.filter(item=>saved(item.id)>20&&!continueRows.some(row=>row.id===item.id))];
 continueSection.hidden=!orderedContinue.length;
 continueList.innerHTML=orderedContinue.map(cardMarkup).join('');
 bindCards(continueList,orderedContinue);

 let rows=items.filter(item=>{
  const hay=[item.title,item.description,item.filename,item.category,item.collection,item.universe,(item.authors||[]).join(' '),(item.characters||[]).join(' ')].join(' ').toLocaleLowerCase('fr');
  const matches=hay.includes(q);
  const selected=!filter.value||(filter.value==='favorites'?isFavorite(item.id):filter.value==='history'?profileState.history.includes(item.id):filter.value==='shorts'?isShort(item):filter.value.startsWith('category:')?item.category===filter.value.slice(9):filter.value.startsWith('collection:')?item.collection===filter.value.slice(10):true);
  return matches&&selected;
 });
 if(sort.value==='title')rows.sort((a,b)=>a.title.localeCompare(b.title,'fr'));
 else if(sort.value==='duration')rows.sort((a,b)=>(Number(a.duration)||Infinity)-(Number(b.duration)||Infinity));
 else if(filter.value==='history')rows.sort((a,b)=>profileState.history.indexOf(a.id)-profileState.history.indexOf(b.id));
 else rows.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
 if(!rows.length){
  library.innerHTML=filter.value==='favorites'?'<div class="empty-state"><strong>Aucun favori pour le moment</strong>Ajoutez une vidéo à vos favoris depuis sa fiche.</div>':filter.value==='history'?'<div class="empty-state"><strong>Votre historique est vide</strong>Les vidéos regardées apparaîtront ici.</div>':'<div class="empty-state"><strong>Aucune vidéo pour ce filtre</strong>Essayez une autre recherche ou une autre catégorie.</div>';
  return;
 }
 library.innerHTML=rows.map(cardMarkup).join('');
 bindCards(library,rows);
}
function saveProgress(){if(!active||!Number.isFinite(video.currentTime))return;profileDirty.progress=true;profileState.progress[active.id]={seconds:Math.floor(video.currentTime),updatedAt:Date.now()};localSet(key(active.id),String(Math.floor(video.currentTime)));applyProfileState(profileState);lastSaved=video.currentTime;scheduleProfileSync()}
function clearNativeTracks(){nativeTracks.forEach(row=>{try{row.node.remove()}catch{}});nativeTracks=[]}
function stopSidecarAudio(){audio.pause();audio.removeAttribute('src');audio.load();video.muted=false;const note=document.querySelector('#audio-note');note.hidden=true;note.textContent=''}
async function destroyAdaptive(){if(shakaPlayer){const old=shakaPlayer;shakaPlayer=null;try{await old.destroy()}catch{}}}
function clearTracks(){stopSidecarAudio();clearNativeTracks();adaptiveAudio=[];adaptiveText=[];variants=[];qualityWrap.hidden=true}
function addNativeSubtitles(item){
 (item.subtitles||[]).forEach(track=>{
  const node=document.createElement('track');node.kind='subtitles';node.srclang=track.language||'und';node.label=track.label||textLabel(track.language);node.src=mediaUrl(track.id);video.append(node);nativeTracks.push({id:track.id,node,label:node.label,language:node.srclang});
 });
}
function setCaptionStyle(){
 const size=localGet('losp-media:caption-size')||'110%',background=localGet('losp-media:caption-background')||'rgba(0,0,0,.78)';
 stage.style.setProperty('--caption-size',size);stage.style.setProperty('--caption-background',background);
 document.querySelector('#caption-size').value=size;
 document.querySelector('#caption-background').value=background;
}
function populateSubtitles(){
 const selected=subtitleSelect.value;subtitleSelect.replaceChildren(makeOption('','Désactivés'));
 nativeTracks.forEach(track=>subtitleSelect.append(makeOption('native:'+track.id,track.label)));
 adaptiveText=(shakaPlayer?shakaPlayer.getTextTracks():[]);
 adaptiveText.forEach(track=>subtitleSelect.append(makeOption('shaka:'+track.id,textLabel(track.language,track.label),track.active)));
 const pref=localGet('losp-media:preferred-subtitle');
 if(selected&&[...subtitleSelect.options].some(option=>option.value===selected))subtitleSelect.value=selected;
 else if(pref){const option=[...subtitleSelect.options].find(item=>item.value==='native:'+pref||item.textContent.toLowerCase().startsWith(pref.toLowerCase()));if(option)subtitleSelect.value=option.value}
}
function populateAudio(){
 const selected=audioSelect.value;audioSelect.replaceChildren(makeOption('','Audio de la vidéo'));
 (active?.audioTracks||[]).forEach(track=>audioSelect.append(makeOption('sidecar:'+track.id,textLabel(track.language,track.label))));
 adaptiveAudio=shakaPlayer?shakaPlayer.getAudioTracks():[];
 adaptiveAudio.forEach(track=>audioSelect.append(makeOption('shaka:'+track.id,textLabel(track.language,track.label),track.active)));
 if(selected&&[...audioSelect.options].some(option=>option.value===selected))audioSelect.value=selected;
 else{const pref=localGet('losp-media:preferred-audio');if(pref){const match=[...audioSelect.options].find(option=>option.textContent.toLowerCase().startsWith(pref.toLowerCase()));if(match)audioSelect.value=match.value}}
}
function populateQuality(){
 if(!shakaPlayer){qualityWrap.hidden=true;return}
 variants=shakaPlayer.getVariantTracks();
 const unique=new Map();
 variants.filter(track=>track.height||track.width).forEach(track=>{const label=(track.height?track.height+'p':Math.round(track.bandwidth/1000)+' kb/s');const current=unique.get(label);if(!current||track.bandwidth>current.bandwidth)unique.set(label,track)});
 qualitySelect.replaceChildren(makeOption('auto','Automatique',true));
 [...unique.entries()].sort((a,b)=>(a[1].height||0)-(b[1].height||0)).forEach(([label,track])=>qualitySelect.append(makeOption(String(track.id),label+(track.bandwidth?' · '+Math.round(track.bandwidth/1000)+' kb/s':''),track.active)));
 qualityWrap.hidden=unique.size<2;
}
function refreshTrackControls(){populateAudio();populateSubtitles();populateQuality()}
function activateSubtitle(value){
 nativeTracks.forEach(track=>{try{track.node.track.mode=value==='native:'+track.id?'showing':'disabled'}catch{}});
 if(shakaPlayer){const selected=value.startsWith('shaka:')?adaptiveText.find(track=>'shaka:'+track.id===value):undefined;shakaPlayer.selectTextTrack(selected)}
 if(value==='')localSet('losp-media:preferred-subtitle','');
 else if(value.startsWith('native:'))localSet('losp-media:preferred-subtitle',nativeTracks.find(track=>'native:'+track.id===value)?.language||'');
 else if(value.startsWith('shaka:'))localSet('losp-media:preferred-subtitle',adaptiveText.find(track=>'shaka:'+track.id===value)?.language||'');
}
function formatPlayerMessage(text,error){playerMessage.textContent=text;playerMessage.hidden=!text;playerMessage.classList.toggle('is-error',Boolean(error))}
function renderChapters(item){
 const rows=Array.isArray(item.chapters)?item.chapters:[];chaptersList.hidden=!rows.length;
 chaptersList.innerHTML=rows.map(chapter=>'<button type="button" class="chapter-button" data-time="'+Math.max(0,Number(chapter.time)||0)+'">'+escapeHtml(chapter.label)+'</button>').join('');
 chaptersList.querySelectorAll('[data-time]').forEach(button=>button.onclick=()=>{video.currentTime=Number(button.dataset.time)||0;video.play().catch(()=>{})});
}
function updatePlayButton(){const playing=!video.paused;playButton.textContent=playing?'Ⅱ':'▶';playButton.setAttribute('aria-label',playing?'Mettre en pause':'Lire');document.querySelector('#center-play').hidden=playing||video.readyState<2}
function syncTimeline(){
 const duration=Number.isFinite(video.duration)?video.duration:0,current=Number.isFinite(video.currentTime)?video.currentTime:0;
 timeCurrent.textContent=formatTime(current);timeDuration.textContent=formatTime(duration);
 timeline.value=duration?String(Math.round(current/duration*1000)):'0';timeline.disabled=!duration;
 if(active&&current-lastSaved>=5)saveProgress();
 if(audio.src&&Math.abs(audio.currentTime-current)>.45&&!audio.seeking&&Number.isFinite(audio.duration))audio.currentTime=Math.min(current,audio.duration);
}
function pauseAll(){video.pause();audio.pause()}
async function loadShaka(){
 if(window.shaka)return window.shaka;
 if(window.lospShakaPromise)return window.lospShakaPromise;
 window.lospShakaPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/shaka-player@5.3.6/dist/shaka-player.compiled.js';script.async=true;script.onload=()=>window.shaka?resolve(window.shaka):reject(new Error('Le lecteur adaptatif ne s’est pas initialisé.'));script.onerror=()=>reject(new Error('Le lecteur adaptatif ne peut pas être chargé.'));document.head.append(script)});
 return window.lospShakaPromise;
}
function isAdaptive(item){return item.streamingFormat==='hls'||item.streamingFormat==='dash'||/\.(m3u8|mpd)(?:$|\?)/i.test(item.filename||'')}
async function loadMedia(item){
 const url=mediaUrl(item.id),resume=saved(item.id);
 let restored=false;const restore=()=>{if(restored)return;restored=true;if(resume>0&&(!Number.isFinite(video.duration)||resume<video.duration-2)){video.currentTime=resume;formatPlayerMessage('Reprise à '+formatTime(resume)+'.',false)}else formatPlayerMessage('',false);syncTimeline()};
 if(resumeRestoreHandler)video.removeEventListener('loadedmetadata',resumeRestoreHandler);resumeRestoreHandler=restore;video.addEventListener('loadedmetadata',restore,{once:true});
 video.poster=item.posterUrl||(item.thumbnailId?mediaUrl(item.thumbnailId):'');video.preload='metadata';
 if(isAdaptive(item)){
  try{
   const shaka=await loadShaka();shaka.polyfill.installAll();
   if(!shaka.Player.isBrowserSupported())throw new Error('Ce navigateur ne prend pas en charge les flux HLS/DASH.');
   shakaPlayer=new shaka.Player();
   shakaPlayer.addEventListener('error',event=>formatPlayerMessage('Lecture adaptative interrompue (code '+(event.detail?.code||'inconnu')+'). Vérifiez le format des segments.',true));
   shakaPlayer.addEventListener('trackschanged',refreshTrackControls);
   shakaPlayer.addEventListener('audiotrackschanged',refreshTrackControls);
   shakaPlayer.addEventListener('textchanged',refreshTrackControls);
   const saveData=Boolean(navigator.connection?.saveData);
   shakaPlayer.configure({abr:{enabled:true,defaultBandwidthEstimate:saveData?1200000:4000000},streaming:{bufferingGoal:saveData?10:18,rebufferingGoal:2}});
   await shakaPlayer.attach(video);await shakaPlayer.load(url);refreshTrackControls();
   if(video.readyState>=1)restore();
  }catch(error){
   await destroyAdaptive();
   if(/\.m3u8(?:$|\?)/i.test(item.filename||'')){
    video.src=url;video.load();
    formatPlayerMessage('Lecture HLS native · les contrôles de qualité avancés ne sont pas disponibles.',false);
   }else throw error;
  }
 }else{
  video.src=url;video.load();
 }
 addNativeSubtitles(item);refreshTrackControls();
}
async function play(item){
 if(!item)return;
 active=item;lastSaved=saved(item.id);markHistory(item.id);
 document.querySelector('#player-title').textContent=item.title;document.querySelector('#detail-title').textContent=item.title;
 document.querySelector('#detail-description').textContent=item.description||'';
 const credit=document.querySelector('#detail-credit');credit.hidden=true;credit.textContent='';
 renderChapters(item);setCaptionStyle();dialog.showModal();formatPlayerMessage('',false);clearTracks();await destroyAdaptive();
 try{await loadMedia(item)}catch(error){formatPlayerMessage(error.message||'Cette vidéo ne peut pas être lue dans ce navigateur.',true)}
}
video.addEventListener('play',()=>{updatePlayButton();if(audio.src)audio.play().catch(()=>{})});
video.addEventListener('pause',()=>{updatePlayButton();audio.pause();saveProgress()});
video.addEventListener('ended',()=>{pauseAll();const id=active?.id||'';localRemove(key(id));if(id){delete profileState.progress[id];profileDirty.progress=true}applyProfileState(profileState);scheduleProfileSync();lastSaved=0;draw()});
video.addEventListener('timeupdate',syncTimeline);video.addEventListener('durationchange',syncTimeline);video.addEventListener('seeked',()=>{syncTimeline();saveProgress()});video.addEventListener('volumechange',()=>{if(audio.src)audio.volume=video.volume});
document.querySelector('#close-player').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{pauseAll();saveProgress();clearTracks();if(resumeRestoreHandler)video.removeEventListener('loadedmetadata',resumeRestoreHandler);resumeRestoreHandler=null;video.removeAttribute('src');video.load();destroyAdaptive();active=null;draw()});
dialog.addEventListener('keydown',event=>{if(event.target.matches('input,select,textarea,button,summary'))return;if(event.code==='Space'){event.preventDefault();video.paused?video.play().catch(()=>{}):pauseAll()}else if(event.key==='ArrowRight'){video.currentTime=Math.min(video.duration||Infinity,video.currentTime+5)}else if(event.key==='ArrowLeft'){video.currentTime=Math.max(0,video.currentTime-5)}});
search.oninput=draw;sort.onchange=draw;filter.onchange=draw;window.addEventListener('online',scheduleProfileSync);

loadCatalog('video').then(async rows=>{
 items=rows;
 await loadProfileState();
 const visible=new Set(rows.map(item=>item.id));
 profileState.favorites=profileState.favorites.filter(id=>visible.has(id));
 profileState.history=profileState.history.filter(id=>visible.has(id));
 profileState.progress=Object.fromEntries(Object.entries(profileState.progress).filter(([id])=>visible.has(id)));
 applyProfileState(profileState);
 const options=new Map();rows.forEach(item=>{if(item.category)options.set('category:'+item.category,'Catégorie · '+item.category);if(item.collection)options.set('collection:'+item.collection,'Collection · '+item.collection)});
 filter.innerHTML='<option value="">Toutes les vidéos</option><option value="favorites">Favoris</option><option value="history">Historique</option><option value="shorts">Clips courts</option>'+[...options].sort((a,b)=>a[1].localeCompare(b[1],'fr')).map(([value,label])=>'<option value="'+escapeHtml(value)+'">'+escapeHtml(label)+'</option>').join('');
 draw();setMessage(message,'');
 const previewId=new URLSearchParams(location.search).get('preview'),preview=previewId&&rows.find(item=>item.id===previewId);
 if(preview)play(preview);
}).catch(error=>{items=[];draw();setMessage(message,error.message||'Vidéothèque indisponible.',true)});
