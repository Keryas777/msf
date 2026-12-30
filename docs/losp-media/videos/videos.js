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
let trackUrls=[],speechCue=-1,lastSaved=0;

const DEMO_VIDEO={id:'sintel-demo-cc-by',title:'Sintel · extrait de démonstration',description:'Extrait dialogué sous licence libre, avec sous-titres français et anglais. Une voix française de démonstration est synthétisée localement dans le navigateur.',category:'Cinéma libre',collection:'Démonstrations',language:'en',duration:0,streamingFormat:'file',streamUrl:'https://mdn.github.io/learning-area/javascript/apis/video-audio/finished/video/sintel-short.mp4',posterUrl:'https://upload.wikimedia.org/wikipedia/commons/8/8f/Sintel_poster.jpg',sourceUrl:'https://durian.blender.org/sharing/',sourceLabel:'© copyright Blender Foundation · Sintel Open Movie',license:'CC BY 3.0',audioLabel:'Anglais · audio original',chapters:[{time:0,label:'Extrait'},{time:18,label:'La lame'},{time:54,label:'Le dragon'},{time:118,label:'Épilogue'}],demoSpeech:true};
const DEMO_CUES=[
[18.7,21.5,'This blade has a dark past.','Cette lame a un sombre passé.'],
[22.8,26.8,'It has shed much innocent blood.','Elle a fait couler bien du sang innocent.'],
[29,32.45,"You're a fool for traveling alone, so completely unprepared.",'Tu es bien idiote de voyager seule sans la moindre préparation.'],
[32.75,35.8,"You're lucky your blood's still flowing.",'Tu as de la chance que ton sang coule encore dans tes veines.'],
[36.25,37.3,'Thank you.','Merci.'],
[38.5,40,'So...','Alors...'],
[40.4,44.8,'What brings you to the land of the gatekeepers?','Qu’est-ce qui t’amène sur la terre des gardiens ?'],
[46,48.5,"I'm searching for someone.",'Je recherche quelqu’un.'],
[49,53.2,'Someone very dear? A kindred spirit?','Quelqu’un de très cher ? Une âme sœur ?'],
[54.4,56,'A dragon.','Un dragon.'],
[58.85,61.75,'A dangerous quest for a lone hunter.','Une quête dangereuse pour une chasseresse solitaire.'],
[62.95,65.87,"I've been alone for as long as I can remember.",'J’ai été seule aussi longtemps que je m’en souvienne.'],
[118.25,119.5,"We're almost done. Shhh...",'C’est bientôt fini. Chut...']
];
const key=id=>'losp-media:video:'+id;
function localGet(name){try{return localStorage.getItem(name)}catch{return null}}
function localSet(name,value){try{localStorage.setItem(name,value)}catch{}}
function localRemove(name){try{localStorage.removeItem(name)}catch{}}
function saved(id){return Number(localGet(key(id))||0)||0}
function favoriteIds(){try{const value=JSON.parse(localGet('losp-media:favorites:video')||'[]');return Array.isArray(value)?value:[]}catch{return[]}}
function isFavorite(id){return favoriteIds().includes(id)}
function toggleFavorite(id){const values=new Set(favoriteIds());if(values.has(id))values.delete(id);else values.add(id);localSet('losp-media:favorites:video',JSON.stringify([...values]))}
function formatDuration(seconds){const total=Math.floor(Number(seconds)||0);if(total<=0)return'';const hours=Math.floor(total/3600),minutes=Math.floor(total/60)%60,rest=total%60;return hours?hours+':'+String(minutes).padStart(2,'0')+':'+String(rest).padStart(2,'0'):Math.floor(total/60)+':'+String(rest).padStart(2,'0')}
function formatTime(seconds){const total=Math.max(0,Math.floor(Number(seconds)||0)),hours=Math.floor(total/3600),minutes=Math.floor(total/60)%60,rest=total%60;return hours?hours+':'+String(minutes).padStart(2,'0')+':'+String(rest).padStart(2,'0'):minutes+':'+String(rest).padStart(2,'0')}
function isShort(item){return Number(item.duration)>0&&Number(item.duration)<=180||/short|clip|extrait/i.test((item.category||'')+' '+(item.collection||''))}
function mediaUrl(id){return '/api/media/'+encodeURIComponent(id)}
function makeOption(value,label,selected){const option=document.createElement('option');option.value=value;option.textContent=label;if(selected)option.selected=true;return option}
function textLabel(language,label){const known={fr:'Français',en:'English',es:'Español',de:'Deutsch',it:'Italiano',pt:'Português',ru:'Русский'};return label||known[String(language||'').slice(0,2).toLowerCase()]||String(language||'Langue inconnue').toUpperCase()}
function draw(){
 const q=search.value.trim().toLocaleLowerCase('fr');
 let rows=items.filter(x=>{
  const hay=[x.title,x.description,x.filename,x.category,x.collection,x.universe,(x.authors||[]).join(' '),(x.characters||[]).join(' ')].join(' ').toLocaleLowerCase('fr');
  const matches=hay.includes(q);
  const selected=!filter.value||(filter.value==='favorites'?isFavorite(x.id):filter.value==='shorts'?isShort(x):filter.value.startsWith('category:')?x.category===filter.value.slice(9):filter.value.startsWith('collection:')?x.collection===filter.value.slice(10):true);
  return matches&&selected;
 });
 if(sort.value==='title')rows.sort((a,b)=>a.title.localeCompare(b.title,'fr'));
 else if(sort.value==='duration')rows.sort((a,b)=>(Number(a.duration)||Infinity)-(Number(b.duration)||Infinity));
 else rows.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
 if(!rows.length){library.innerHTML=filter.value==='favorites'?'<div class="empty-state"><strong>Aucun favori pour le moment</strong>Ajoutez une vidéo à vos favoris depuis sa fiche.</div>':'<div class="empty-state"><strong>Aucune vidéo pour ce filtre</strong>Essayez une autre recherche ou une autre catégorie.</div>';return}
 library.innerHTML=rows.map(x=>{
  const duration=formatDuration(x.duration),progress=saved(x.id),percent=Number(x.duration)>0?Math.min(100,progress/Number(x.duration)*100):0;
  const poster=x.posterUrl||((x.thumbnailId)?mediaUrl(x.thumbnailId):'');
  return '<article class="media-card video" data-id="'+escapeHtml(x.id)+'"><button class="media-open" type="button" data-open="'+escapeHtml(x.id)+'" aria-label="Lire '+escapeHtml(x.title)+'"><div class="media-poster">'+(poster?'<img class="media-cover" alt="" loading="lazy" decoding="async" src="'+escapeHtml(poster)+'">':'')+'<span class="poster-type">'+(isShort(x)?'CLIP':'VIDÉO')+'</span><span class="poster-play">▶</span>'+(percent>0?'<span class="watch-progress" style="--watch-progress:'+percent+'%"></span>':'')+'</div><div class="media-copy"><h3>'+escapeHtml(x.title)+'</h3><p>'+escapeHtml(x.description||'Ouvrir cette vidéo.')+'</p><div class="media-meta"><span>'+escapeHtml(textLabel(x.language))+'</span><span>'+(progress?'Reprendre':'')+'</span><span>'+escapeHtml(duration)+'</span></div></div></button><button class="favorite-toggle" type="button" data-favorite="'+escapeHtml(x.id)+'" aria-label="'+(isFavorite(x.id)?'Retirer des favoris':'Ajouter aux favoris')+'" aria-pressed="'+isFavorite(x.id)+'">'+(isFavorite(x.id)?'★':'☆')+'</button></article>';
 }).join('');
 library.querySelectorAll('.media-card').forEach(card=>{const item=rows.find(x=>x.id===card.dataset.id);card.querySelector('[data-open]').onclick=()=>play(item);card.querySelector('[data-favorite]').onclick=event=>{event.stopPropagation();toggleFavorite(item.id);draw()}});
}
function stamp(seconds){const ms=Math.round(seconds*1000),hours=Math.floor(ms/3600000),minutes=Math.floor(ms%3600000/60000),secs=Math.floor(ms%60000/1000),millis=ms%1000;return String(hours).padStart(2,'0')+':'+String(minutes).padStart(2,'0')+':'+String(secs).padStart(2,'0')+'.'+String(millis).padStart(3,'0')}
function demoVtt(column){const nl=String.fromCharCode(10);return 'WEBVTT'+nl+nl+DEMO_CUES.map((cue,index)=>(index+1)+nl+stamp(cue[0])+' --> '+stamp(cue[1])+nl+cue[column]).join(nl+nl)+nl}
function saveProgress(){if(!active||!Number.isFinite(video.currentTime))return;localSet(key(active.id),String(video.currentTime));lastSaved=video.currentTime}
function clearNativeTracks(){nativeTracks.forEach(row=>{try{row.node.remove()}catch{}});nativeTracks=[];trackUrls.forEach(url=>URL.revokeObjectURL(url));trackUrls=[]}
function stopSidecarAudio(){audio.pause();audio.removeAttribute('src');audio.load();video.muted=false;const note=document.querySelector('#audio-note');note.hidden=true;note.textContent=''}
async function destroyAdaptive(){if(shakaPlayer){const old=shakaPlayer;shakaPlayer=null;try{await old.destroy()}catch{}}}
function clearTracks(){if(window.speechSynthesis)window.speechSynthesis.cancel();speechCue=-1;stopSidecarAudio();clearNativeTracks();adaptiveAudio=[];adaptiveText=[];variants=[];qualityWrap.hidden=true}
function addNativeSubtitles(item){
 (item.subtitles||[]).forEach(track=>{
  const node=document.createElement('track');node.kind='subtitles';node.srclang=track.language||'und';node.label=track.label||textLabel(track.language);node.src=mediaUrl(track.id);video.append(node);nativeTracks.push({id:track.id,node,label:node.label,language:node.srclang});
 });
 if(item.demoSpeech){[['demo-vtt-en','en',2,'English'],['demo-vtt-fr','fr',3,'Français']].forEach(row=>{const node=document.createElement('track');node.kind='subtitles';node.srclang=row[1];node.label=row[3];const url=URL.createObjectURL(new Blob([demoVtt(row[2])],{type:'text/vtt'}));trackUrls.push(url);node.src=url;video.append(node);nativeTracks.push({id:row[0],node,label:row[3],language:row[1]})})}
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
 if(active?.demoSpeech)audioSelect.append(makeOption('demo-speech-fr','Français · synthèse locale'));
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
function speakDemoCue(){
 if(!active?.demoSpeech||audioSelect.value!=='demo-speech-fr'||video.paused||!window.speechSynthesis)return;
 const now=video.currentTime,index=DEMO_CUES.findIndex(cue=>now>=cue[0]&&now<cue[1]);
 if(index===speechCue)return;
 if(index<0){window.speechSynthesis.cancel();speechCue=-1;return}
 window.speechSynthesis.cancel();speechCue=index;
 const cue=DEMO_CUES[index],utterance=new SpeechSynthesisUtterance(cue[3]);utterance.lang='fr-FR';
 const voice=window.speechSynthesis.getVoices().find(item=>item.lang.toLowerCase().startsWith('fr'));if(voice)utterance.voice=voice;
 const span=Math.max(1,cue[1]-cue[0]);utterance.rate=Math.max(.85,Math.min(1.25,(cue[3].length/14)/span));window.speechSynthesis.speak(utterance);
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
 if(audioSelect.value==='demo-speech-fr')speakDemoCue();
}
function pauseAll(){video.pause();audio.pause();if(window.speechSynthesis)window.speechSynthesis.cancel();speechCue=-1}
async function loadShaka(){
 if(window.shaka)return window.shaka;
 if(window.lospShakaPromise)return window.lospShakaPromise;
 window.lospShakaPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/shaka-player@5.3.6/dist/shaka-player.compiled.js';script.async=true;script.onload=()=>window.shaka?resolve(window.shaka):reject(new Error('Le lecteur adaptatif ne s’est pas initialisé.'));script.onerror=()=>reject(new Error('Le lecteur adaptatif ne peut pas être chargé.'));document.head.append(script)});
 return window.lospShakaPromise;
}
function isAdaptive(item){return item.streamingFormat==='hls'||item.streamingFormat==='dash'||/\.(m3u8|mpd)(?:$|\?)/i.test(item.filename||'')}
async function loadMedia(item){
 const url=item.streamUrl||mediaUrl(item.id),resume=saved(item.id);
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
 active=item;lastSaved=saved(item.id);
 document.querySelector('#player-title').textContent=item.title;document.querySelector('#detail-title').textContent=item.title;
 document.querySelector('#detail-description').textContent=item.description||'';
 const credit=document.querySelector('#detail-credit');
 if(item.sourceUrl){credit.hidden=false;credit.innerHTML='Source : <a href="'+escapeHtml(item.sourceUrl)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(item.sourceLabel||item.sourceUrl)+'</a> · '+escapeHtml(item.license||'Licence libre')+' · voix française de démonstration synthétisée localement dans le navigateur.'}
 else{credit.hidden=true;credit.textContent=''}
 renderChapters(item);setCaptionStyle();dialog.showModal();formatPlayerMessage('',false);clearTracks();await destroyAdaptive();
 try{await loadMedia(item)}catch(error){formatPlayerMessage(error.message||'Cette vidéo ne peut pas être lue dans ce navigateur.',true)}
}
audioSelect.onchange=()=>{
 const id=audioSelect.value;
 if(window.speechSynthesis)window.speechSynthesis.cancel();speechCue=-1;
 if(!id){
  stopSidecarAudio();video.muted=false;
  const current=adaptiveAudio.find(track=>track.active)||adaptiveAudio[0];
  if(current)shakaPlayer?.selectAudioTrack(current,2);
  localSet('losp-media:preferred-audio','');return;
 }
 if(id.startsWith('shaka:')){
  stopSidecarAudio();const track=adaptiveAudio.find(item=>'shaka:'+item.id===id);if(track)shakaPlayer?.selectAudioTrack(track,2);
  localSet('losp-media:preferred-audio',track?.language||'');return;
 }
 if(id.startsWith('sidecar:')){
  const track=(active?.audioTracks||[]).find(item=>'sidecar:'+item.id===id);if(!track)return;
  audio.pause();audio.src=mediaUrl(track.id);audio.volume=video.volume;video.muted=true;
  const start=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.min(video.currentTime,audio.duration);if(!video.paused)audio.play().catch(()=>{})};
  audio.onloadedmetadata=start;audio.load();if(audio.readyState>=1)start();
  document.querySelector('#audio-note').textContent='Piste audio séparée · synchronisée avec la vidéo.';document.querySelector('#audio-note').hidden=false;
  localSet('losp-media:preferred-audio',track.language||'');return;
 }
 if(id==='demo-speech-fr'){
  stopSidecarAudio();video.muted=true;localSet('losp-media:preferred-audio','fr');
  document.querySelector('#audio-note').textContent='Voix française synthétisée localement pour cette démonstration. La piste vidéo originale reste disponible en anglais.';
  document.querySelector('#audio-note').hidden=false;if(!window.speechSynthesis){video.muted=false;formatPlayerMessage('La synthèse vocale française n’est pas disponible dans ce navigateur.',true)}else if(!video.paused)speakDemoCue();return;
 }
 stopSidecarAudio();localSet('losp-media:preferred-audio','');
};
subtitleSelect.onchange=()=>activateSubtitle(subtitleSelect.value);
qualitySelect.onchange=()=>{
 if(!shakaPlayer)return;
 if(qualitySelect.value==='auto'){shakaPlayer.configure({abr:{enabled:true}});return}
 const selected=variants.find(track=>String(track.id)===qualitySelect.value);
 if(selected){shakaPlayer.configure({abr:{enabled:false}});shakaPlayer.selectVariantTrack(selected,true,2)}
};
document.querySelector('#speed-track').onchange=event=>{video.playbackRate=Number(event.target.value)||1};
document.querySelector('#caption-size').onchange=event=>{localSet('losp-media:caption-size',event.target.value);setCaptionStyle()};
document.querySelector('#caption-background').onchange=event=>{localSet('losp-media:caption-background',event.target.value);setCaptionStyle()};
playButton.onclick=()=>video.paused?video.play().catch(()=>{}):pauseAll();
document.querySelector('#center-play button').onclick=()=>video.play().catch(()=>{});
video.addEventListener('click',()=>video.paused?video.play().catch(()=>{}):pauseAll());
document.querySelector('#rewind').onclick=()=>{video.currentTime=Math.max(0,video.currentTime-10)};
document.querySelector('#forward').onclick=()=>{video.currentTime=Math.min(video.duration||Infinity,video.currentTime+10)};
timeline.oninput=()=>{if(Number.isFinite(video.duration))video.currentTime=video.duration*Number(timeline.value)/1000};
document.querySelector('#fullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else if(stage.requestFullscreen)stage.requestFullscreen().catch(()=>{if(video.webkitEnterFullscreen)video.webkitEnterFullscreen()});else if(video.webkitEnterFullscreen)video.webkitEnterFullscreen()};
const pipButton=document.querySelector('#pip');
if(document.pictureInPictureEnabled||video.webkitSupportsPresentationMode){pipButton.hidden=false}
pipButton.onclick=async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else if(video.requestPictureInPicture)await video.requestPictureInPicture();else video.webkitSetPresentationMode(video.webkitPresentationMode==='picture-in-picture'?'inline':'picture-in-picture')}catch{formatPlayerMessage('Picture in Picture n’est pas disponible dans ce navigateur.',true)}};
video.addEventListener('play',()=>{updatePlayButton();if(audio.src)audio.play().catch(()=>{});else if(audioSelect.value==='demo-speech-fr')speakDemoCue()});
video.addEventListener('pause',()=>{updatePlayButton();audio.pause();if(window.speechSynthesis)window.speechSynthesis.cancel();speechCue=-1;saveProgress()});
video.addEventListener('ended',()=>{pauseAll();localRemove(key(active?.id||''));lastSaved=0;draw()});
video.addEventListener('timeupdate',syncTimeline);video.addEventListener('durationchange',syncTimeline);video.addEventListener('seeked',()=>{syncTimeline();saveProgress()});video.addEventListener('volumechange',()=>{if(audio.src)audio.volume=video.volume});
document.querySelector('#close-player').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{pauseAll();saveProgress();clearTracks();if(resumeRestoreHandler)video.removeEventListener('loadedmetadata',resumeRestoreHandler);resumeRestoreHandler=null;video.removeAttribute('src');video.load();destroyAdaptive();active=null;draw()});
dialog.addEventListener('keydown',event=>{if(event.target.matches('input,select,textarea,button,summary'))return;if(event.code==='Space'){event.preventDefault();video.paused?video.play().catch(()=>{}):pauseAll()}else if(event.key==='ArrowRight'){video.currentTime=Math.min(video.duration||Infinity,video.currentTime+5)}else if(event.key==='ArrowLeft'){video.currentTime=Math.max(0,video.currentTime-5)}});
search.oninput=draw;sort.onchange=draw;filter.onchange=draw;

loadCatalog('video').then(rows=>{
 items=[...rows,DEMO_VIDEO];
 const options=new Map();rows.forEach(item=>{if(item.category)options.set('category:'+item.category,'Catégorie · '+item.category);if(item.collection)options.set('collection:'+item.collection,'Collection · '+item.collection)});
 filter.innerHTML='<option value="">Toutes les vidéos</option><option value="favorites">Favoris</option><option value="shorts">Clips courts</option>'+[...options].sort((a,b)=>a[1].localeCompare(b[1],'fr')).map(([value,label])=>'<option value="'+escapeHtml(value)+'">'+escapeHtml(label)+'</option>').join('');
 draw();setMessage(message,'');
}).catch(error=>{items=[DEMO_VIDEO];draw();setMessage(message,error.message||'Vidéothèque indisponible.',true)});
