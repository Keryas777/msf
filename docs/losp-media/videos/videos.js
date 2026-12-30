import{loadCatalog,escapeHtml,formatDate,setMessage}from'../shared.js';

const library=document.querySelector('#library');
const message=document.querySelector('#message');
const search=document.querySelector('#search');
const sort=document.querySelector('#sort');
const filter=document.querySelector('#filter');
const categorySection=document.querySelector('#category-section'),categoryList=document.querySelector('#category-list'),collectionSection=document.querySelector('#collection-section'),collectionList=document.querySelector('#collection-list'),detailDialog=document.querySelector('#video-details');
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
let items=[],active=null,shakaPlayer=null,nativeTracks=[],adaptiveAudio=[],adaptiveText=[],variants=[],resumeRestoreHandler=null,selectedCategory='',selectedCollection='',detailItem=null,detailStreamCache=new Map(),nativeAudioDefaultIndex=null;
let lastSaved=0,profileState={version:1,favorites:[],history:[],progress:{}},profileStateLoaded=false,syncTimer=0,syncChain=Promise.resolve(),profileDirty={favorites:false,history:false,progress:false};

const key=id=>'losp-media:video:'+id;
const mediaTrackKey=(id,kind)=>'losp-media:video-track:'+id+':'+kind;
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
function posterSource(item){
 if(item.thumbnailId)return mediaUrl(item.thumbnailId);
 const value=String(item.posterUrl||'').trim();if(!value)return'';
 try{const url=new URL(value,location.href);return url.origin===location.origin?url.href:''}catch{return''}
}
function cardMarkup(item){
 const progress=saved(item.id),duration=formatDuration(item.duration),poster=posterSource(item),type=isShort(item)?'CLIP':'VIDÉO';
 return '<article class="media-card video" data-id="'+escapeHtml(item.id)+'"><button class="media-open" type="button" data-open="'+escapeHtml(item.id)+'" aria-label="Afficher la fiche de '+escapeHtml(item.title)+'"><span class="media-poster">'+(poster?'<img class="media-cover" alt="" loading="lazy" decoding="async" src="'+escapeHtml(poster)+'">':'<span class="poster-placeholder" aria-hidden="true">▣</span>')+'<span class="poster-type">'+type+'</span>'+(progress>0?'<span class="watch-progress" style="--watch-progress:'+Math.min(100,Number(item.duration)>0?progress/Number(item.duration)*100:0)+'%"></span>':'')+'</span><span class="poster-card-caption"><strong>'+escapeHtml(item.title)+'</strong><span>'+escapeHtml(duration)+'</span></span></button><button class="favorite-toggle" type="button" data-favorite="'+escapeHtml(item.id)+'" aria-label="'+(isFavorite(item.id)?'Retirer des favoris':'Ajouter aux favoris')+'" aria-pressed="'+isFavorite(item.id)+'">'+(isFavorite(item.id)?'★':'☆')+'</button></article>';
}
function bindCards(container,rows){
 container.querySelectorAll('.media-card').forEach(card=>{
  const item=rows.find(row=>row.id===card.dataset.id);
  card.querySelector('[data-open]').onclick=()=>showDetails(item);
  card.querySelector('[data-favorite]').onclick=event=>{event.stopPropagation();toggleFavorite(item.id);draw()};
 });
}
function chipMarkup(kind,value,label,selected){
 return '<button class="video-chip'+(selected?' is-active':'')+'" type="button" data-chip="'+kind+'" data-value="'+escapeHtml(value)+'" aria-pressed="'+selected+'">'+escapeHtml(label)+'</button>';
}
function renderBrowseFilters(){
 const categories=[...new Set(items.map(item=>String(item.category||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
 const collections=[...new Set(items.map(item=>String(item.collection||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
 categorySection.hidden=!categories.length;collectionSection.hidden=!collections.length;
 categoryList.innerHTML=chipMarkup('category','','Tout',!selectedCategory)+categories.map(value=>chipMarkup('category',value,value,selectedCategory===value)).join('');
 collectionList.innerHTML=chipMarkup('collection','','Tout',!selectedCollection)+collections.map(value=>chipMarkup('collection',value,value,selectedCollection===value)).join('');
 for(const button of categoryList.querySelectorAll('[data-chip]'))button.onclick=()=>{selectedCategory=button.dataset.value||'';renderBrowseFilters();draw()};
 for(const button of collectionList.querySelectorAll('[data-chip]'))button.onclick=()=>{selectedCollection=button.dataset.value||'';renderBrowseFilters();draw()};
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
  const hay=[item.title,item.description,item.filename,item.category,item.collection,item.series,item.universe,(item.authors||[]).join(' '),(item.characters||[]).join(' ')].join(' ').toLocaleLowerCase('fr');
  const matches=hay.includes(q);
  const selected=!filter.value||(filter.value==='favorites'?isFavorite(item.id):filter.value==='history'?profileState.history.includes(item.id):filter.value==='shorts'?isShort(item):filter.value==='long'?!isShort(item):true);
  return matches&&selected&&(!selectedCategory||item.category===selectedCategory)&&(!selectedCollection||item.collection===selectedCollection);
 });
 if(sort.value==='title')rows.sort((a,b)=>a.title.localeCompare(b.title,'fr'));
 else if(sort.value==='duration')rows.sort((a,b)=>(Number(a.duration)||Infinity)-(Number(b.duration)||Infinity));
 else if(filter.value==='history')rows.sort((a,b)=>profileState.history.indexOf(a.id)-profileState.history.indexOf(b.id));
 else rows.sort((a,b)=>String(b.createdAt||b.updatedAt||b.publicationDate||'').localeCompare(String(a.createdAt||a.updatedAt||a.publicationDate||'')));
 document.querySelector('#library-heading').textContent=filter.value==='favorites'?'Favoris':filter.value==='history'?'Historique':filter.value==='shorts'?'Clips courts':filter.value==='long'?'Vidéos longues':selectedCollection||selectedCategory||'Derniers ajouts';
 if(!rows.length){
  library.innerHTML=filter.value==='favorites'?'<div class="empty-state"><strong>Aucun favori pour le moment</strong>Ajoutez une vidéo à vos favoris depuis sa fiche.</div>':filter.value==='history'?'<div class="empty-state"><strong>Votre historique est vide</strong>Les vidéos regardées apparaîtront ici.</div>':'<div class="empty-state"><strong>Aucune vidéo pour ce filtre</strong>Essayez une autre recherche, catégorie ou collection.</div>';
  return;
 }
 library.innerHTML=rows.map(cardMarkup).join('');
 bindCards(library,rows);
}
function displayTracks(tracks,fallbackLanguage){
 const values=[...new Set((Array.isArray(tracks)?tracks:[]).map(track=>textLabel(track.language,track.label)).filter(Boolean))];
 if(!values.length&&fallbackLanguage)values.push(textLabel(fallbackLanguage));
 return values.length?values.join(' · '):'Aucune piste publiée';
}
function parseManifestAttributes(line){
 const values={};for(const match of line.matchAll(/([A-Z-]+)=("(?:[^"]*)"|[^,]*)/g))values[match[1]]=match[2].replace(/^"|"$/g,'');return values;
}
async function inspectStream(item){
 if(detailStreamCache.has(item.id))return detailStreamCache.get(item.id);
 const task=(async()=>{
  if(!['hls','dash'].includes(item.streamingFormat))return{audio:[],subtitles:[]};
  const response=await fetch(mediaUrl(item.id),{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw new Error('Manifest indisponible');
  const source=await response.text(),audio=[],subtitles=[];
  if(item.streamingFormat==='hls'){
   for(const line of source.split(/\r?\n/)){
    if(!line.startsWith('#EXT-X-MEDIA:'))continue;
    const attributes=parseManifestAttributes(line),type=String(attributes.TYPE||'').toUpperCase();
    const descriptor={language:attributes.LANGUAGE||'und',label:attributes.NAME||''};
    if(type==='AUDIO')audio.push(descriptor);
    if(type==='SUBTITLES'||type==='CLOSED-CAPTIONS')subtitles.push(descriptor);
   }
  }else{
   const documentXml=new DOMParser().parseFromString(source,'application/xml');
   for(const node of documentXml.querySelectorAll('AdaptationSet')){
    const mime=(node.getAttribute('mimeType')||'').toLowerCase(),contentType=(node.getAttribute('contentType')||'').toLowerCase();
    const language=node.getAttribute('lang')||'und',label=node.querySelector('Label')?.textContent?.trim()||'';
    const descriptor={language,label};
    if(mime.includes('audio')||contentType==='audio')audio.push(descriptor);
    if(mime.includes('text')||contentType==='text'||/subtitle|caption/.test(mime+' '+contentType))subtitles.push(descriptor);
   }
  }
  const unique=rows=>[...new Map(rows.map(row=>[String(row.language||'und').toLowerCase()+'|'+String(row.label||'').toLowerCase(),row])).values()];
  return{audio:unique(audio),subtitles:unique(subtitles)};
 })().catch(()=>({audio:[],subtitles:[]}));
 detailStreamCache.set(item.id,task);return task;
}
function encodedTrackChoice(prefix,track){
 return prefix+':'+encodeURIComponent(JSON.stringify({language:String(track.language||'und'),label:String(track.label||'')}));
}
function decodeTrackChoice(value){
 const colon=String(value||'').indexOf(':');
 if(colon<0)return null;
 try{return{kind:value.slice(0,colon),track:JSON.parse(decodeURIComponent(value.slice(colon+1)))}}catch{return null}
}
function normalizeLanguage(value){return String(value||'').trim().toLowerCase().split('-')[0]}
function findLanguageTrack(rows,descriptor){
 if(!descriptor)return null;
 const language=normalizeLanguage(descriptor.language),label=String(descriptor.label||'').trim().toLowerCase();
 return rows.find(row=>label&&String(row.label||'').trim().toLowerCase()===label)||
  rows.find(row=>language&&normalizeLanguage(row.language)===language)||null;
}

 if(detailStreamCache.has(item.id))return detailStreamCache.get(item.id);
 const task=(async()=>{
  if(!['hls','dash'].includes(item.streamingFormat))return{qualities:[],audio:[]};
  const response=await fetch(mediaUrl(item.id),{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw new Error('Manifest indisponible');
  const source=await response.text(),qualities=new Set(),audio=new Set();
  if(item.streamingFormat==='hls'){
   for(const line of source.split(/\r?\n/)){
    if(line.startsWith('#EXT-X-STREAM-INF:')){
     const attributes=parseManifestAttributes(line),resolution=String(attributes.RESOLUTION||'').match(/\d+x(\d+)/i);
     if(resolution)qualities.add(resolution[1]+'p');
     else if(Number(attributes.BANDWIDTH))qualities.add((Number(attributes.BANDWIDTH)/1000000).toFixed(1)+' Mb/s');
    }else if(line.startsWith('#EXT-X-MEDIA:TYPE=AUDIO')){
     const attributes=parseManifestAttributes(line),label=attributes.NAME||'',language=attributes.LANGUAGE||'';
     if(label||language)audio.add(textLabel(language,label));
    }
   }
  }else{
   const documentXml=new DOMParser().parseFromString(source,'application/xml');
   for(const node of documentXml.querySelectorAll('Representation')){
    const height=Number(node.getAttribute('height')||0);if(height)qualities.add(height+'p');
   }
   for(const node of documentXml.querySelectorAll('AdaptationSet')){
    const mime=(node.getAttribute('mimeType')||node.getAttribute('contentType')||'').toLowerCase();
    if(mime.includes('audio')){const language=node.getAttribute('lang')||node.getAttribute('label')||'';if(language)audio.add(textLabel(language))}
   }
  }
  return{qualities:[...qualities].sort((a,b)=>parseInt(b,10)-parseInt(a,10)),audio:[...audio]};
 })().catch(()=>({qualities:[],audio:[]}));
 detailStreamCache.set(item.id,task);return task;
}
function updateDetailFavorite(){
 if(!detailItem)return;const button=document.querySelector('#detail-favorite'),favorite=isFavorite(detailItem.id);
 button.textContent=(favorite?'★ Retirer des favoris':'☆ Ajouter aux favoris');button.setAttribute('aria-pressed',String(favorite));
}
function fillDetailTrackSelects(item,manifestTracks={audio:[],subtitles:[]}){
 const audioControl=document.querySelector('#detail-audio-select'),subtitleControl=document.querySelector('#detail-subtitle-select');
 const previousAudio=audioControl.value,previousSubtitle=subtitleControl.value;
 const originalLabel='Audio d’origine'+(item.language&&item.language!=='und'?' · '+textLabel(item.language):'');
 const audioOptions=[makeOption('default',originalLabel)],audioSeen=new Set(['default']);
 (item.audioTracks||[]).forEach(track=>{
  const value='sidecar:'+track.id;if(audioSeen.has(value))return;audioSeen.add(value);
  audioOptions.push(makeOption(value,textLabel(track.language,track.label)));
 });
 (manifestTracks.audio||[]).forEach(track=>{
  const value=encodedTrackChoice('adaptive',track);if(audioSeen.has(value))return;audioSeen.add(value);
  audioOptions.push(makeOption(value,textLabel(track.language,track.label)));
 });
 audioControl.replaceChildren(...audioOptions);
 const subtitleOptions=[makeOption('','Désactivés')],subtitleSeen=new Set(['']);
 (item.subtitles||[]).forEach(track=>{
  const value='native:'+track.id;if(subtitleSeen.has(value))return;subtitleSeen.add(value);
  subtitleOptions.push(makeOption(value,textLabel(track.language,track.label)));
 });
 (manifestTracks.subtitles||[]).forEach(track=>{
  const value=encodedTrackChoice('adaptive',track);if(subtitleSeen.has(value))return;subtitleSeen.add(value);
  subtitleOptions.push(makeOption(value,textLabel(track.language,track.label)));
 });
 subtitleControl.replaceChildren(...subtitleOptions);
 if(previousAudio&&[...audioControl.options].some(option=>option.value===previousAudio))audioControl.value=previousAudio;
 else{
  const preference=localGet('losp-media:preferred-audio'),match=preference&&[...audioControl.options].find(option=>option.textContent.toLowerCase().startsWith(preference.toLowerCase()));
  if(match)audioControl.value=match.value;
  else audioControl.value='default';
 }
 if(previousSubtitle&&[...subtitleControl.options].some(option=>option.value===previousSubtitle))subtitleControl.value=previousSubtitle;
 else{
  const preference=localGet('losp-media:preferred-subtitle'),match=preference&&[...subtitleControl.options].find(option=>option.textContent.toLowerCase().startsWith(preference.toLowerCase()));
  if(match)subtitleControl.value=match.value;
  else subtitleControl.value='';
 }
}
function resumableProgress(item){
 const progress=saved(item.id),duration=Number(item.duration)||0;
 return progress>20&&(!duration||progress<duration-2);
}
function showDetails(item){
 if(!item)return;detailItem=item;
 const poster=posterSource(item),posterImage=document.querySelector('#detail-poster'),posterEmpty=document.querySelector('#detail-poster-empty');
 posterImage.hidden=!poster;posterEmpty.hidden=Boolean(poster);if(poster)posterImage.src=poster;else posterImage.removeAttribute('src');
 document.querySelector('#detail-title').textContent=item.title||'Vidéo';
 document.querySelector('#detail-description').textContent=item.description||'';
 document.querySelector('#detail-kind').textContent=isShort(item)?'CLIP COURT':'VIDÉO';
 const duration=Number(item.duration)||0;document.querySelector('#detail-duration-row').hidden=!duration;document.querySelector('#detail-duration').textContent=formatDuration(duration);
 document.querySelector('#detail-date-row').hidden=!item.publicationDate;document.querySelector('#detail-date').textContent=item.publicationDate?formatDate(item.publicationDate):'';
 const tags=[item.category,item.collection,item.series].filter(Boolean);document.querySelector('#detail-tags').innerHTML=tags.map(value=>'<span class="detail-tag">'+escapeHtml(value)+'</span>').join('');
 const progress=saved(item.id),percent=duration?Math.min(100,progress/duration*100):0,progressPanel=document.querySelector('#detail-progress'),canResume=resumableProgress(item);
 progressPanel.hidden=progress<1;document.querySelector('#detail-progress-label').textContent=formatTime(progress)+(duration?' / '+formatTime(duration):'');document.querySelector('#detail-progress-bar').style.width=percent+'%';
 document.querySelector('#detail-watch').textContent=canResume?'Reprendre':'Regarder';
 document.querySelector('#detail-restart').hidden=!canResume;
 updateDetailFavorite();
 const chapters=Array.isArray(item.chapters)?item.chapters:[],chapterWrap=document.querySelector('#detail-chapters-wrap'),chapterList=document.querySelector('#detail-chapters');
 chapterWrap.hidden=!chapters.length;chapterList.innerHTML=chapters.map(chapter=>'<li><time>'+escapeHtml(formatTime(chapter.time))+'</time><span>'+escapeHtml(chapter.label)+'</span></li>').join('');
 const related=items.filter(row=>row.id!==item.id&&((item.collection&&row.collection===item.collection)||(item.series&&row.series===item.series))).slice(0,8),relatedWrap=document.querySelector('#detail-related-wrap'),relatedList=document.querySelector('#detail-related-list');
 relatedWrap.hidden=!related.length;relatedList.innerHTML=related.map(cardMarkup).join('');bindCards(relatedList,related);
 fillDetailTrackSelects(item);
 detailDialog.showModal();
 if(['hls','dash'].includes(item.streamingFormat)){
  inspectStream(item).then(info=>{if(!detailDialog.open||detailItem?.id!==item.id)return;fillDetailTrackSelects(item,info)});
 }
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
function nativeAudioRows(){
 const list=video.audioTracks,rows=[];
 if(!list||!Number.isFinite(Number(list.length)))return rows;
 for(let index=0;index<list.length;index++){
  const track=list[index],language=track.language||'und';
  rows.push({id:String(index),track,language,label:track.label||((language&&language!=='und')?textLabel(language):'Piste audio '+(index+1)),enabled:Boolean(track.enabled)});
 }
 if(nativeAudioDefaultIndex===null&&rows.length){
  const enabled=rows.findIndex(row=>row.enabled);nativeAudioDefaultIndex=enabled>=0?enabled:0;
 }
 return rows;
}
function addNativeManifestTracks(){
 const list=video.textTracks;if(!list)return;
 for(let index=0;index<list.length;index++){
  const track=list[index];if(!track||track.kind==='metadata')continue;
  if(nativeTracks.some(row=>row.track===track))continue;
  nativeTracks.push({id:'manifest-'+index,track,label:track.label||textLabel(track.language),language:track.language||'und'});
 }
}
function selectSavedOption(control,kind,globalKey,defaultValue){
 const selected=control.value;
 if(selected&&[...control.options].some(option=>option.value===selected))return;
 const exact=active&&localGet(mediaTrackKey(active.id,kind));
 if(exact==='default'&&defaultValue==='')return;
 if(exact==='off'&&defaultValue==='')return;
 if(exact&&[...control.options].some(option=>option.value===exact)){control.value=exact;return}
 const preference=localGet(globalKey);
 if(preference){
  const match=[...control.options].find(option=>option.value!==defaultValue&&option.textContent.toLowerCase().startsWith(preference.toLowerCase()));
  if(match){control.value=match.value;return}
 }
 control.value=defaultValue;
}
function populateSubtitles(){
 const selected=subtitleSelect.value;subtitleSelect.replaceChildren(makeOption('','Désactivés'));
 nativeTracks.forEach(track=>subtitleSelect.append(makeOption('native:'+track.id,track.label||textLabel(track.language))));
 adaptiveText=shakaPlayer?shakaPlayer.getTextTracks():[];
 adaptiveText.forEach(track=>subtitleSelect.append(makeOption('shaka:'+track.id,textLabel(track.language,track.label),track.active)));
 if(selected&&[...subtitleSelect.options].some(option=>option.value===selected))subtitleSelect.value=selected;
 else selectSavedOption(subtitleSelect,'subtitle','losp-media:preferred-subtitle','');
}
function populateAudio(){
 const selected=audioSelect.value;audioSelect.replaceChildren(makeOption('','Audio d’origine'));
 (active?.audioTracks||[]).forEach(track=>audioSelect.append(makeOption('sidecar:'+track.id,textLabel(track.language,track.label))));
 adaptiveAudio=shakaPlayer?shakaPlayer.getAudioTracks():[];
 adaptiveAudio.forEach(track=>audioSelect.append(makeOption('shaka:'+track.id,textLabel(track.language,track.label),track.active)));
 nativeAudioRows().forEach(row=>audioSelect.append(makeOption('native-audio:'+row.id,textLabel(row.language,row.label),row.enabled)));
 if(selected&&[...audioSelect.options].some(option=>option.value===selected))audioSelect.value=selected;
 else selectSavedOption(audioSelect,'audio','losp-media:preferred-audio','');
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
function rememberTrackChoice(kind,value,language,offValue){
 if(!active)return;
 localSet(mediaTrackKey(active.id,kind),value||offValue);
 const keyName=kind==='audio'?'losp-media:preferred-audio':'losp-media:preferred-subtitle';
 if(language&&language!=='und')localSet(keyName,language);else localRemove(keyName);
}
function activateAudio(value,remember=true){
 const choice=value==='default'?'':String(value||'');
 stopSidecarAudio();
 let language='',persisted=choice||'default';
 const rows=nativeAudioRows();
 rows.forEach(row=>{try{row.track.enabled=false}catch{}});
 if(choice.startsWith('sidecar:')){
  const track=(active?.audioTracks||[]).find(row=>'sidecar:'+row.id===choice);
  if(track){
   language=track.language||'und';video.muted=true;audio.src=mediaUrl(track.id);audio.volume=video.volume;audio.playbackRate=video.playbackRate;
   const sync=()=>{try{audio.currentTime=video.currentTime}catch{}};
   if(audio.readyState>=1)sync();else audio.addEventListener('loadedmetadata',sync,{once:true});
   audio.load();if(!video.paused)audio.play().catch(()=>{});
  }else video.muted=false;
 }else if(choice.startsWith('shaka:')){
  video.muted=false;const track=adaptiveAudio.find(row=>'shaka:'+row.id===choice);
  if(track&&shakaPlayer){language=track.language||'und';shakaPlayer.selectAudioTrack(track,2)}
 }else if(choice.startsWith('native-audio:')){
  video.muted=false;const index=Number(choice.slice('native-audio:'.length)),row=rows[index];
  if(row){row.track.enabled=true;language=row.language||'und'}
 }else{
  video.muted=false;
  const defaultRow=rows[nativeAudioDefaultIndex??0];if(defaultRow)try{defaultRow.track.enabled=true}catch{}
  if(shakaPlayer&&adaptiveAudio.length){
   const defaultTrack=adaptiveAudio.find(track=>track.primary)||adaptiveAudio[0];
   if(defaultTrack){language=defaultTrack.language||'und';shakaPlayer.selectAudioTrack(defaultTrack,2)}
  }
 }
 audioSelect.value=choice;
 if(remember)rememberTrackChoice('audio',persisted,language,'default');
}
function activateSubtitle(value,remember=true){
 const choice=String(value||'');
 nativeTracks.forEach(row=>{const track=row.node?.track||row.track;if(track)try{track.mode=choice==='native:'+row.id?'showing':'disabled'}catch{}});
 if(shakaPlayer){
  const selected=choice.startsWith('shaka:')?adaptiveText.find(track=>'shaka:'+track.id===choice):null;
  shakaPlayer.selectTextTrack(selected||null);
 }
 let language='';
 if(choice.startsWith('native:'))language=nativeTracks.find(row=>'native:'+row.id===choice)?.language||'';
 else if(choice.startsWith('shaka:'))language=adaptiveText.find(row=>'shaka:'+row.id===choice)?.language||'';
 subtitleSelect.value=choice;
 if(remember)rememberTrackChoice('subtitle',choice||'off',language,'off');
}
function matchAdaptiveTrack(rows,descriptor){
 return findLanguageTrack(rows,descriptor);
}
function applyDetailAudioChoice(value){
 if(value==='default'){activateAudio('',true);return}
 if(value.startsWith('sidecar:')){activateAudio(value,true);return}
 const decoded=decodeTrackChoice(value);if(!decoded)return;
 const track=matchAdaptiveTrack(adaptiveAudio,decoded.track);
 if(track){activateAudio('shaka:'+track.id,true);return}
 const native=nativeAudioRows().find(row=>normalizeLanguage(row.language)===normalizeLanguage(decoded.track.language)||String(row.label).toLowerCase()===String(decoded.track.label||'').toLowerCase());
 if(native)activateAudio('native-audio:'+native.id,true);
}
function applyDetailSubtitleChoice(value){
 if(!value){activateSubtitle('',true);return}
 if(value.startsWith('native:')){activateSubtitle(value,true);return}
 const decoded=decodeTrackChoice(value);if(!decoded)return;
 const track=matchAdaptiveTrack(adaptiveText,decoded.track);
 if(track){activateSubtitle('shaka:'+track.id,true);return}
 const native=nativeTracks.find(row=>normalizeLanguage(row.language)===normalizeLanguage(decoded.track.language)&&String(row.label||'').toLowerCase()===String(decoded.track.label||'').toLowerCase())||
  nativeTracks.find(row=>normalizeLanguage(row.language)===normalizeLanguage(decoded.track.language));
 if(native)activateSubtitle('native:'+native.id,true);
}
function applyInitialTrackChoices(choices){
 if(choices&&Object.prototype.hasOwnProperty.call(choices,'audio'))applyDetailAudioChoice(choices.audio);
 else activateAudio(audioSelect.value,false);
 if(choices&&Object.prototype.hasOwnProperty.call(choices,'subtitle'))applyDetailSubtitleChoice(choices.subtitle);
 else activateSubtitle(subtitleSelect.value,false);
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
function waitForVideoMetadata(){
 if(video.readyState>=1)return Promise.resolve();
 return new Promise(resolve=>{
  let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);video.removeEventListener('loadedmetadata',finish);video.removeEventListener('error',finish);resolve()};
  const timer=setTimeout(finish,15000);video.addEventListener('loadedmetadata',finish,{once:true});video.addEventListener('error',finish,{once:true});
 });
}
async function loadMedia(item,startAt=0,choices=null){
 const url=mediaUrl(item.id),resume=Math.max(0,Number(startAt)||0);
 nativeAudioDefaultIndex=null;
 let restored=false;const restore=()=>{if(restored)return;restored=true;if(resume>0&&(!Number.isFinite(video.duration)||resume<video.duration-2)){video.currentTime=resume;formatPlayerMessage('Reprise à '+formatTime(resume)+'.',false)}else formatPlayerMessage('',false);syncTimeline()};
 if(resumeRestoreHandler)video.removeEventListener('loadedmetadata',resumeRestoreHandler);resumeRestoreHandler=restore;video.addEventListener('loadedmetadata',restore,{once:true});
 video.poster=posterSource(item);video.preload='metadata';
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
   await shakaPlayer.attach(video);await shakaPlayer.load(url);await waitForVideoMetadata();refreshTrackControls();
  }catch(error){
   await destroyAdaptive();
   if(/\.m3u8(?:$|\?)/i.test(item.filename||'')){
    video.src=url;video.load();await waitForVideoMetadata();
    formatPlayerMessage('Lecture HLS native · les contrôles de qualité avancés ne sont pas disponibles.',false);
   }else throw error;
  }
 }else{
  video.src=url;video.load();await waitForVideoMetadata();
 }
 addNativeSubtitles(item);addNativeManifestTracks();refreshTrackControls();applyInitialTrackChoices(choices);
}
async function play(item,choices=null,restart=false){
 if(!item)return;
 if(restart){
  delete profileState.progress[item.id];localRemove(key(item.id));profileDirty.progress=true;applyProfileState(profileState);scheduleProfileSync();
 }
 active=item;lastSaved=restart?0:saved(item.id);markHistory(item.id);
 if(detailDialog.open)detailDialog.close();
 document.querySelector('#player-title').textContent=item.title;
 renderChapters(item);setCaptionStyle();dialog.showModal();formatPlayerMessage('',false);clearTracks();await destroyAdaptive();
 try{await loadMedia(item,restart?0:saved(item.id),choices)}catch(error){formatPlayerMessage(error.message||'Cette vidéo ne peut pas être lue dans ce navigateur.',true)}
}
function seekToRatio(value){
 const duration=Number(video.duration);if(!Number.isFinite(duration)||duration<=0)return;
 video.currentTime=Math.max(0,Math.min(duration,duration*(Number(value)/1000)));syncTimeline();
}
function updatePipAvailability(){
 const button=document.querySelector('#pip');
 button.hidden=!(document.pictureInPictureEnabled&&typeof video.requestPictureInPicture==='function')&&!(video.webkitSupportsPresentationMode&&typeof video.webkitSetPresentationMode==='function');
}
document.querySelector('#play-toggle').onclick=()=>video.paused?video.play().catch(()=>{}):pauseAll();
document.querySelector('#center-play').onclick=()=>video.play().catch(()=>{});
document.querySelector('#rewind').onclick=()=>{video.currentTime=Math.max(0,(video.currentTime||0)-10);saveProgress()};
document.querySelector('#forward').onclick=()=>{video.currentTime=Math.min(video.duration||Infinity,(video.currentTime||0)+10);saveProgress()};
timeline.addEventListener('input',()=>seekToRatio(timeline.value));
audioSelect.addEventListener('change',()=>activateAudio(audioSelect.value,true));
subtitleSelect.addEventListener('change',()=>activateSubtitle(subtitleSelect.value,true));
qualitySelect.addEventListener('change',()=>{
 if(!shakaPlayer)return;
 if(qualitySelect.value==='auto'){shakaPlayer.configure({abr:{enabled:true}});return}
 const track=variants.find(row=>String(row.id)===qualitySelect.value);
 if(track){shakaPlayer.configure({abr:{enabled:false}});shakaPlayer.selectVariantTrack(track,true,2)}
});
document.querySelector('#speed-track').addEventListener('change',event=>{
 const rate=Math.max(.5,Math.min(2,Number(event.target.value)||1));video.playbackRate=rate;audio.playbackRate=rate;
});
document.querySelector('#fullscreen').onclick=async()=>{
 try{
  if(document.fullscreenElement){await document.exitFullscreen();return}
  if(stage.requestFullscreen){await stage.requestFullscreen();return}
  if(typeof video.webkitEnterFullscreen==='function')video.webkitEnterFullscreen();
 }catch{}
};
document.querySelector('#pip').onclick=async()=>{
 try{
  if(document.pictureInPictureElement){await document.exitPictureInPicture();return}
  if(video.requestPictureInPicture){await video.requestPictureInPicture();return}
  if(video.webkitSupportsPresentationMode&&typeof video.webkitSetPresentationMode==='function')video.webkitSetPresentationMode('picture-in-picture');
 }catch{}
};
updatePipAvailability();
document.querySelector('#detail-watch').onclick=()=>{const item=detailItem;if(!item)return;const choices={audio:document.querySelector('#detail-audio-select').value,subtitle:document.querySelector('#detail-subtitle-select').value};detailDialog.close();play(item,choices,false)};
document.querySelector('#detail-restart').onclick=()=>{const item=detailItem;if(!item)return;const choices={audio:document.querySelector('#detail-audio-select').value,subtitle:document.querySelector('#detail-subtitle-select').value};detailDialog.close();play(item,choices,true)};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){saveProgress();scheduleProfileSync()}});
window.addEventListener('pagehide',()=>{saveProgress();if(profileStateLoaded){clearTimeout(syncTimer);const body=JSON.stringify(profileState);fetch('/api/user/video-state',{method:'PUT',credentials:'same-origin',cache:'no-store',keepalive:true,headers:{'Content-Type':'application/json'},body}).catch(()=>{})}});
video.addEventListener('play',()=>{updatePlayButton();if(audio.src)audio.play().catch(()=>{})});
video.addEventListener('pause',()=>{updatePlayButton();audio.pause();saveProgress()});
video.addEventListener('ended',()=>{pauseAll();const id=active?.id||'';localRemove(key(id));if(id){delete profileState.progress[id];profileDirty.progress=true}applyProfileState(profileState);scheduleProfileSync();lastSaved=0;draw()});
video.addEventListener('timeupdate',syncTimeline);video.addEventListener('durationchange',syncTimeline);video.addEventListener('seeked',()=>{syncTimeline();saveProgress()});video.addEventListener('volumechange',()=>{if(audio.src)audio.volume=video.volume});
document.querySelector('#close-player').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{pauseAll();saveProgress();clearTracks();if(resumeRestoreHandler)video.removeEventListener('loadedmetadata',resumeRestoreHandler);resumeRestoreHandler=null;video.removeAttribute('src');video.load();destroyAdaptive();active=null;draw()});
dialog.addEventListener('keydown',event=>{if(event.target.matches('input,select,textarea,button,summary'))return;if(event.code==='Space'){event.preventDefault();video.paused?video.play().catch(()=>{}):pauseAll()}else if(event.key==='ArrowRight'){video.currentTime=Math.min(video.duration||Infinity,video.currentTime+5)}else if(event.key==='ArrowLeft'){video.currentTime=Math.max(0,video.currentTime-5)}});
search.oninput=draw;sort.onchange=draw;filter.onchange=draw;window.addEventListener('online',scheduleProfileSync);
document.querySelector('#detail-close').onclick=()=>detailDialog.close();
document.querySelector('#detail-favorite').onclick=()=>{if(detailItem){toggleFavorite(detailItem.id);updateDetailFavorite();draw()}};
detailDialog.addEventListener('close',()=>{detailItem=null});
document.querySelector('#back-button').onclick=()=>{try{if(history.length>1&&document.referrer&&new URL(document.referrer).origin===location.origin){history.back();return}}catch{}location.href='../../'};

loadCatalog('video').then(async rows=>{
 items=rows;
 await loadProfileState();
 const visible=new Set(rows.map(item=>item.id));
 profileState.favorites=profileState.favorites.filter(id=>visible.has(id));
 profileState.history=profileState.history.filter(id=>visible.has(id));
 profileState.progress=Object.fromEntries(Object.entries(profileState.progress).filter(([id])=>visible.has(id)));
 applyProfileState(profileState);
 renderBrowseFilters();
 draw();setMessage(message,'');
 const previewId=new URLSearchParams(location.search).get('preview'),preview=previewId&&rows.find(item=>item.id===previewId);
 if(preview)showDetails(preview);
}).catch(error=>{items=[];draw();setMessage(message,error.message||'Vidéothèque indisponible.',true)});
