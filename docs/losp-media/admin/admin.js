import{loadCatalog,escapeHtml,formatDate,setMessage}from'../shared.js';
const form=document.querySelector('#upload-form'),streamForm=document.querySelector('#stream-package-form'),streamInput=document.querySelector('#stream-package'),streamStatus=document.querySelector('#stream-status'),streamText=document.querySelector('#stream-text'),streamProgress=document.querySelector('#stream-progress'),streamSubmit=document.querySelector('#stream-submit'),editor=document.querySelector('#edit-dialog'),editForm=document.querySelector('#edit-form'),assetForm=document.querySelector('#asset-form'),fileInput=document.querySelector('#file'),status=document.querySelector('#upload-status'),statusText=document.querySelector('#upload-text'),progress=document.querySelector('#progress'),submit=document.querySelector('#submit'),assetFile=document.querySelector('#asset-file'),assetStatus=document.querySelector('#asset-status'),assetText=document.querySelector('#asset-text'),assetProgress=document.querySelector('#asset-progress'),assetSubmit=document.querySelector('#asset-submit'),message=document.querySelector('#message'),list=document.querySelector('#admin-list'),storageLabel=document.querySelector('#storage-label'),storageProgress=document.querySelector('#storage-progress'),storageProvidersList=document.querySelector('#storage-providers'),parentSelect=document.querySelector('#parent'),cloudVideoSelect=document.querySelector('#cloud-video-select'),cloudVideoId=document.querySelector('#cloud-video-id'),cloudCopyButton=document.querySelector('#cloud-copy-id'),cloudOpenWorkflow=document.querySelector('#cloud-open-workflow'),kindSelect=document.querySelector('#asset-kind'),posterPreview=document.querySelector('#poster-preview'),posterPreviewFrame=document.querySelector('#poster-preview-frame'),posterPreviewImage=document.querySelector('#poster-preview-image'),posterPreviewEmpty=document.querySelector('#poster-preview-empty'),posterPreviewLabel=document.querySelector('#poster-preview-label'),PART_SIZE=8*1024*1024;
let adminCatalogRows=[],posterPreviewFile=null,posterPreviewObjectUrl='';
async function api(url,init){const r=await fetch(url,Object.assign({credentials:'same-origin'},init||{}));if(!r.ok){let detail='';try{detail=(await r.json()).error||''}catch{}const messages={'video-not-prepared-for-publication':'Convertissez la source en MP4 H.264 ou importez son flux HLS/DASH avant publication.'};throw Error(messages[detail]||detail||'Erreur '+r.status)}return r.status===204?null:r.json()}
function formatChapters(rows){return(Array.isArray(rows)?rows:[]).map(chapter=>{const time=Math.max(0,Number(chapter.time)||0),hours=Math.floor(time/3600),minutes=Math.floor(time/60)%60,seconds=Math.floor(time%60),stamp=hours?hours+':'+String(minutes).padStart(2,'0')+':'+String(seconds).padStart(2,'0'):Math.floor(time/60)+':'+String(seconds).padStart(2,'0');return stamp+' '+String(chapter.label||'').trim()}).join('\n')}
function parseChapters(value){const lines=String(value||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean),chapters=[];for(const line of lines){const match=line.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s+(.+)$/);if(!match)return null;const time=match[3]?Number(match[1])*3600+Number(match[2])*60+Number(match[3]):Number(match[1])*60+Number(match[2]),label=match[4].trim();if(time>86400||!label)return null;chapters.push({time,label})}return chapters.sort((a,b)=>a.time-b.time)}
function formatBytes(bytes){const units=['o','Ko','Mo','Go'];let value=Number(bytes)||0,index=0;while(value>=1000&&index<units.length-1){value/=1000;index++}return value.toLocaleString('fr-FR',{maximumFractionDigits:1})+' '+units[index]}
function videoDuration(file){return new Promise(resolve=>{const probe=document.createElement('video'),url=URL.createObjectURL(file);let finished=false,timeout;const done=value=>{if(finished)return;finished=true;clearTimeout(timeout);URL.revokeObjectURL(url);probe.removeAttribute('src');probe.load();resolve(Number.isFinite(value)&&value>0&&value<=86400?Math.floor(value):0)};timeout=setTimeout(()=>done(0),10000);probe.preload='metadata';probe.onloadedmetadata=()=>done(probe.duration);probe.onerror=()=>done(0);probe.src=url;probe.load()})}
const pendingPrefix='losp-media:pending-upload:';
function pendingKey(file,metadata){return pendingPrefix+encodeURIComponent([metadata.kind,metadata.parentId||'',metadata.streamPath||'',file.webkitRelativePath||file.name].join('|'))}
function readPending(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
function writePending(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
function restoreDraft(file,kind,parentId=''){
 if(!file)return;
 const key=pendingKey(file,{kind,parentId}),pending=readPending(key);
 if(!pending||pending.size!==file.size||pending.lastModified!==file.lastModified||!pending.metadata)return;
 const m=pending.metadata;
 const values=kind==='audio'||kind==='subtitle'||kind==='thumbnail'
  ?{'#parent':m.parentId||'','#asset-label':m.title||'','#asset-language':m.language||'','#asset-kind':kind}
  :{'#title':m.title||'','#description':m.description||'','#language':m.language||'','#collection':m.collection||'','#category':m.category||'','#series':m.series||'','#volume':m.volume||'','#issue':m.issue||'','#authors':(m.authors||[]).join(', '),'#characters':(m.characters||[]).join(', '),'#universe':m.universe||'','#publication-date':m.publicationDate||'','#reading-order':m.readingOrder||'','#chapters':formatChapters(m.chapters||[]),'#visibility':m.visibility||'group'};
 for(const [selector,value]of Object.entries(values)){const input=document.querySelector(selector);if(input)input.value=value}
 if(kind==='audio'||kind==='subtitle')kindSelect.dispatchEvent(new Event('change'));
 setMessage(message,'Un transfert interrompu a été retrouvé. Le formulaire reprend ses informations.');
}
async function transfer(file,metadata,onProgress){
 const storageKey=pendingKey(file,metadata),metadataKey=JSON.stringify(metadata),chunks=Math.ceil(file.size/PART_SIZE);
 let pending=readPending(storageKey),resuming=Boolean(pending&&pending.size===file.size&&pending.lastModified===file.lastModified&&pending.metadataKey===metadataKey);
 if(!resuming){
  if(pending?.id)try{await api('/api/admin/uploads/'+encodeURIComponent(pending.id),{method:'DELETE'})}catch{}
  const created=await api('/api/admin/uploads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({},metadata,{filename:metadata.filename||metadata.streamPath||file.name,size:file.size}))});
  pending={id:created.id,size:file.size,lastModified:file.lastModified,metadataKey,metadata,parts:{}};
  writePending(storageKey,pending);
 }
 const parts=Object.assign({},pending.parts||{});
 try{
  for(let i=0;i<chunks;i++){
   const partNumber=i+1;if(parts[partNumber]?.etag)continue;
   const chunk=file.slice(i*PART_SIZE,Math.min(file.size,(i+1)*PART_SIZE));
   const finished=Object.keys(parts).length;
   onProgress((resuming?'Reprise · ':'Transfert du bloc ')+(partNumber)+' sur '+chunks,Math.min(90,Math.round((finished+1)/chunks*90)));
   const p=await api('/api/admin/uploads/'+encodeURIComponent(pending.id)+'/parts/'+partNumber,{method:'PUT',headers:{'Content-Length':String(chunk.size)},body:chunk});
   parts[partNumber]={partNumber:p.partNumber,etag:p.etag};pending.parts=parts;writePending(storageKey,pending);
  }
  onProgress('Finalisation et vérification…',95);
  const completed=await api('/api/admin/uploads/'+encodeURIComponent(pending.id)+'/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({parts:Object.values(parts)})});
  try{localStorage.removeItem(storageKey)}catch{}
  onProgress('Import terminé.',100);
  return completed?.item||null;
 }catch(error){
  if(resuming&&String(error.message).includes('upload-not-found-or-expired')){
   try{localStorage.removeItem(storageKey)}catch{}
   return transfer(file,metadata,onProgress);
  }
  throw error;
 }
}
const streamPackageKey='losp-media:pending-stream-package:';
function streamPathFor(file){
 const raw=String(file.webkitRelativePath||file.name).replaceAll(String.fromCharCode(92),'/');
 const segments=raw.split('/').filter(Boolean);
 return segments.length>1?segments.slice(1).join('/'):segments.join('/');
}
function streamFiles(files){
 const rows=[...files].filter(file=>!['.DS_Store','Thumbs.db'].includes(String(file.webkitRelativePath||file.name).split('/').pop())).map(file=>({file,path:streamPathFor(file)}));
 const manifests=rows.filter(row=>{const name=row.path.toLowerCase();return name.endsWith('.m3u8')||name.endsWith('.mpd')});
 if(!manifests.length)throw Error('Aucun manifeste .m3u8 ou .mpd trouvé dans le dossier.');
 const preferred=['master.m3u8','index.m3u8','playlist.m3u8','manifest.m3u8','manifest.mpd','index.mpd'];
 manifests.sort((a,b)=>{
  const depth=a.path.split('/').length-b.path.split('/').length;
  if(depth)return depth;
  const ap=preferred.includes(a.path.split('/').pop().toLowerCase()),bp=preferred.includes(b.path.split('/').pop().toLowerCase());
  if(ap!==bp)return ap?-1:1;
  return a.path.localeCompare(b.path);
 });
 return {rows,root:manifests[0]};
}
function streamPackageFingerprint(rows,root){
 const source=[root.path,...rows.map(({file,path})=>path+':'+file.size+':'+file.lastModified).sort()].join('|');
 let hash=2166136261;
 for(let index=0;index<source.length;index++)hash=Math.imul(hash^source.charCodeAt(index),16777619);
 return (hash>>>0).toString(16);
}
streamForm.onsubmit=async event=>{
 event.preventDefault();
 const files=[...streamInput.files];
 if(!files.length)return;
 streamSubmit.disabled=true;streamStatus.hidden=false;setMessage(message,'');
 try{
  const {rows,root}=streamFiles(files);
  if(rows.length<2)throw Error('Le dossier doit contenir le manifeste et au moins un segment.');
  const supported=new Set(['m3u8','mpd','m4s','mp4','m4v','m4a','ts','aac','mp3','ac3','ec3','ogg','webm','vtt','ttml','xml','bin','key','jpg','jpeg','png','webp']);
  const unsupported=rows.filter(row=>row.path!==root.path&&!supported.has(row.path.split('.').pop().toLowerCase()));
  if(unsupported.length)throw Error('Format de segment non pris en charge : '+unsupported[0].path);
  const fingerprint=streamPackageFingerprint(rows,root),key=streamPackageKey+fingerprint;
  const title=document.querySelector('#stream-title').value.trim(),language=document.querySelector('#stream-language').value.trim()||'und',duration=Math.max(0,Number(document.querySelector('#stream-duration').value)||0);
  const fields={title,description:document.querySelector('#stream-description').value.trim(),language,duration,collection:document.querySelector('#stream-collection').value.trim(),category:document.querySelector('#stream-category').value.trim(),visibility:document.querySelector('#stream-visibility').value};
  const known=JSON.parse(localStorage.getItem(key)||'null');
  let mediaId=known?.mediaId,existing=[];
  let catalog=await loadCatalog('video');
  let parent=mediaId?catalog.find(item=>item.id===mediaId):null;
  if(!parent){
   const item=await transfer(root.file,Object.assign({kind:'video',streamPath:root.path},fields),(label,value)=>{streamText.textContent='Manifeste · '+label;streamProgress.style.width=Math.round(value*.15)+'%';});
   mediaId=item?.id;
   if(!mediaId)throw Error('Le manifeste n’a pas été enregistré.');
   localStorage.setItem(key,JSON.stringify({mediaId,rootPath:root.path}));
   parent=item;
   catalog=await loadCatalog('video');
   parent=catalog.find(item=>item.id===mediaId)||parent;
  }else{
   await api('/api/admin/media/'+encodeURIComponent(mediaId),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields)});
   parent=Object.assign({},parent,fields);
  }
  existing=new Set((parent.streamAssets||[]).map(asset=>asset.path));
  const pendingRows=rows.filter(row=>row.path!==root.path&&!existing.has(row.path));
  for(let index=0;index<pendingRows.length;index++){
   const row=pendingRows[index];
   const ratio=(index+1)/Math.max(1,pendingRows.length);
   await transfer(row.file,{kind:'stream-segment',parentId:mediaId,streamPath:row.path,title:row.path,language},(label,value)=>{
    const overall=Math.round((.15+ratio*.85)*value);
    streamText.textContent='Segment '+(index+1)+'/'+pendingRows.length+' · '+label;
    streamProgress.style.width=overall+'%';
   });
  }
  const done=await loadCatalog('video'),final=done.find(item=>item.id===mediaId),missing=rows.filter(row=>row.path!==root.path).filter(row=>!new Set((final?.streamAssets||[]).map(asset=>asset.path)).has(row.path));
  if(missing.length)throw Error(missing.length+' segment(s) restent à importer.');
  setMessage(message,'Flux '+(final?.streamingFormat==='dash'?'DASH':'HLS')+' importé : '+rows.length+' fichier(s), stockage privé conservé.');
  streamForm.reset();document.querySelector('#stream-language').value='fr';document.querySelector('#stream-duration').value='0';await refresh();
 }catch(error){
  setMessage(message,'Import du flux interrompu : '+error.message+'. Le transfert reprend si vous resélectionnez exactement le même dossier.',true);
 }finally{streamSubmit.disabled=false}
};
function updateCloudVideoOptions(){
 if(!cloudVideoSelect)return;
 const eligible=adminCatalogRows.filter(item=>item.kind==='video'&&item.visibility==='admins'&&item.streamingFormat==='file');
 const previous=cloudVideoSelect.value;
 cloudVideoSelect.innerHTML='<option value="">'+(eligible.length?'Choisir un brouillon privé':'Aucun brouillon vidéo compatible')+'</option>'+eligible.map(item=>'<option value="'+escapeHtml(item.id)+'">'+escapeHtml(item.title)+'</option>').join('');
 cloudVideoSelect.value=eligible.some(item=>item.id===previous)?previous:'';
 cloudVideoId.value=cloudVideoSelect.value;
 cloudCopyButton.disabled=!cloudVideoSelect.value;
}
function updatePosterPreview(){
 const selected=kindSelect.value==='thumbnail',item=adminCatalogRows.find(row=>row.id===parentSelect.value),file=selected?assetFile.files?.[0]:null;
 posterPreview.hidden=!selected;
 if(!selected){if(posterPreviewObjectUrl){URL.revokeObjectURL(posterPreviewObjectUrl);posterPreviewObjectUrl='';posterPreviewFile=null}return}
 posterPreviewFrame.classList.toggle('is-video',item?.kind==='video');
 let source='';
 if(file){
  if(posterPreviewFile!==file){if(posterPreviewObjectUrl)URL.revokeObjectURL(posterPreviewObjectUrl);posterPreviewFile=file;posterPreviewObjectUrl=URL.createObjectURL(file)}
  source=posterPreviewObjectUrl;
 }else{
  if(posterPreviewObjectUrl){URL.revokeObjectURL(posterPreviewObjectUrl);posterPreviewObjectUrl='';posterPreviewFile=null}
  if(item?.thumbnailId)source='/api/media/'+encodeURIComponent(item.thumbnailId);
 }
 posterPreviewImage.hidden=!source;posterPreviewEmpty.hidden=Boolean(source);
 if(source){posterPreviewImage.src=source;posterPreviewImage.alt=file?'Prévisualisation de la nouvelle affiche':(item?.kind==='video'?'Affiche actuelle de '+item.title:'Couverture actuelle de '+(item?.title||''))}
 else posterPreviewImage.removeAttribute('src');
 posterPreviewLabel.textContent=file?'Nouvelle image · aperçu avant envoi':item?.thumbnailId?(item.kind==='video'?'Affiche vidéo associée':'Couverture associée'):'Aucune affiche associée';
}
function filterParents(){
 const allowAll=kindSelect.value==='thumbnail';let fallback='';
 [...parentSelect.options].forEach(option=>{if(!option.value)return;const visible=allowAll||option.dataset.kind==='video';option.hidden=!visible;if(visible&&!fallback)fallback=option.value});
 if(parentSelect.selectedOptions[0]?.hidden)parentSelect.value=fallback;
}
async function refresh(){
 try{
  const[a,b,usage]=await Promise.all([loadCatalog('comic'),loadCatalog('video'),api('/api/admin/storage')]);
  const total=usage.usedBytes+usage.reservedBytes;
  storageLabel.textContent=formatBytes(total)+' / '+formatBytes(usage.limitBytes)+' · '+formatBytes(Math.max(0,usage.limitBytes-total))+' disponibles';
  storageProgress.style.width=Math.min(100,total/usage.limitBytes*100)+'%';
  if(storageProvidersList){
   const providers=Array.isArray(usage.providers)?usage.providers:[];
   storageProvidersList.innerHTML=providers.length?providers.map(provider=>{
    const used=Number(provider.usedBytes)||0,reserved=Number(provider.reservedBytes)||0,limit=Number(provider.quotaBytes)||0,available=Number(provider.availableBytes)||0;
    const label=provider.status==='connected'?'Connecté':provider.status==='disabled'?'Désactivé':'Hors connexion';
    const detail=provider.status==='connected'
     ?formatBytes(used+reserved)+' / '+formatBytes(limit)+' · '+formatBytes(available)+' disponibles · '+(provider.location?escapeHtml(provider.location)+' · ':'')+(provider.supportsRange?'HTTP Range':'sans HTTP Range')+' ('+escapeHtml(provider.rangeTestStatus||'non testé')+') · '+(provider.videoQualityQualified?'vidéo qualifiée':'vidéo non qualifiée')+' · accès via Worker'
     :formatBytes(limit)+' indicatifs · capacité non comptée tant que le fournisseur est indisponible ou désactivé.'+(provider.driver==='b2-s3'?' HTTP Range implémenté, essai réel en attente; vidéos interdites.':'');
    return '<div class="storage-provider"><div><strong>'+escapeHtml(provider.name||provider.id)+'</strong><small>'+escapeHtml(detail)+'</small></div><span class="storage-provider-status '+escapeHtml(provider.status||'disconnected')+'">'+label+'</span></div>';
   }).join(''):'<div class="storage-provider-empty">Aucun fournisseur gratuit connecté.</div>';
  }
  const rows=a.concat(b).sort((x,y)=>String(y.updatedAt).localeCompare(String(x.updatedAt)));adminCatalogRows=rows;updateCloudVideoOptions();
  parentSelect.innerHTML='<option value="">Choisir un média</option>'+rows.map(x=>'<option data-kind="'+escapeHtml(x.kind)+'" value="'+escapeHtml(x.id)+'">'+(x.kind==='comic'?'Comic · ':'Vidéo · ')+escapeHtml(x.title)+'</option>').join('');
  filterParents();updatePosterPreview();
  list.innerHTML=rows.length?rows.map(x=>'<div class="admin-row"><strong>'+escapeHtml(x.title)+'</strong><small>'+(x.kind==='comic'?'Comic':'Vidéo')+' · '+escapeHtml(formatDate(x.updatedAt))+' · '+(x.visibility==='admins'?'Privé':'Groupement')+(x.thumbnailId?(x.kind==='video'?' · affiche':' · couverture'):'')+(x.kind==='video'?' · '+(x.audioTracks||[]).length+' audio · '+(x.subtitles||[]).length+' sous-titres':'')+'</small><div class="admin-actions">'+(x.kind==='video'?'<button data-preview="'+escapeHtml(x.id)+'">Prévisualiser</button>':'')+'<button data-edit="'+escapeHtml(x.id)+'">Modifier</button><button data-toggle="'+escapeHtml(x.id)+'">'+(x.visibility==='admins'?'Publier au groupement':'Rendre privé')+'</button><button data-delete="'+escapeHtml(x.id)+'">Supprimer</button></div></div>').join(''):'<div class="empty-state"><strong>La bibliothèque est vide</strong>Importez un premier média pour commencer.</div>';
  list.querySelectorAll('[data-preview]').forEach(x=>x.onclick=()=>{location.href='../videos/?preview='+encodeURIComponent(x.dataset.preview)});
  list.querySelectorAll('[data-edit]').forEach(x=>x.onclick=()=>edit(rows.find(i=>i.id===x.dataset.edit)));
  list.querySelectorAll('[data-toggle]').forEach(x=>x.onclick=()=>toggle(rows.find(i=>i.id===x.dataset.toggle)));
  list.querySelectorAll('[data-delete]').forEach(x=>x.onclick=()=>remove(rows.find(i=>i.id===x.dataset.delete)));
 }catch(e){setMessage(message,e.message,true)}
}
async function edit(x){
 if(!x)return;editForm.dataset.id=x.id;document.querySelector('#edit-chapter-field').hidden=x.kind!=='video';
 const values={title:x.title,description:x.description||'',language:x.language||'',category:x.category||'',collection:x.collection||'',series:x.series||'',volume:x.volume||'',issue:x.issue||'',authors:(x.authors||[]).join(', '),characters:(x.characters||[]).join(', '),universe:x.universe||'',date:x.publicationDate||'',order:x.readingOrder||'',chapters:formatChapters(x.chapters||[])};
 for(const [key,value]of Object.entries(values)){const input=document.querySelector('#edit-'+key);if(input)input.value=value}
 editor.showModal();
}
async function toggle(x){try{await api('/api/admin/media/'+encodeURIComponent(x.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({visibility:x.visibility==='admins'?'group':'admins'})});await refresh()}catch(e){setMessage(message,e.message,true)}}
async function remove(x){if(!confirm('Supprimer « '+x.title+' » et ses pistes ?'))return;try{await api('/api/admin/media/'+encodeURIComponent(x.id),{method:'DELETE'});await refresh()}catch(e){setMessage(message,e.message,true)}}
form.onsubmit=async e=>{
 e.preventDefault();
 const files=[...fileInput.files],prefix=document.querySelector('#title').value.trim();
 if(!files.length)return;
 if(files.length===1&&!prefix){setMessage(message,'Saisissez un titre pour ce média.',true);return}
 const chapterText=document.querySelector('#chapters').value.trim(),chapters=parseChapters(chapterText);
 if(!chapters){setMessage(message,'Format de chapitre invalide. Utilisez 00:00 Titre.',true);return}
 if(files.length>1&&chapterText){setMessage(message,'Pour un import par lots, réglez les chapitres après importation, vidéo par vidéo.',true);return}
 submit.disabled=true;status.hidden=false;setMessage(message,'');
 try{
  for(let index=0;index<files.length;index++){
   const file=files[index],kind=/\.(mp4|m4v|webm|mov|mkv|avi|mpg|mpeg|mts|m2ts|ts|flv|wmv|3gp|ogv|m3u8|mpd)$/i.test(file.name)?'video':'comic';
   const rawTitle=file.name.replace(/\.[^.]+$/,'').replace(/[._-]+/g,' ').replace(/\s+/g,' ').trim();
   const title=prefix?(files.length>1?prefix+' · '+rawTitle:prefix):rawTitle;
   const duration=kind==='video'?await videoDuration(file):0;
   await transfer(file,{
    kind,duration,title,description:document.querySelector('#description').value.trim(),
    language:document.querySelector('#language').value.trim()||'und',
    collection:document.querySelector('#collection').value.trim(),
    category:document.querySelector('#category').value.trim(),
    series:document.querySelector('#series').value.trim(),
    volume:document.querySelector('#volume').value.trim(),
    issue:document.querySelector('#issue').value.trim(),
    authors:document.querySelector('#authors').value.split(',').map(x=>x.trim()).filter(Boolean),
    characters:document.querySelector('#characters').value.split(',').map(x=>x.trim()).filter(Boolean),
    universe:document.querySelector('#universe').value.trim(),
    publicationDate:document.querySelector('#publication-date').value,
    readingOrder:document.querySelector('#reading-order').value.trim(),
    chapters:files.length===1?chapters:[],visibility:document.querySelector('#visibility').value
   },(text,value)=>{
    statusText.textContent=(files.length>1?'Média '+(index+1)+'/'+files.length+' · ':'')+text;
    progress.style.width=Math.round(((index+value/100)/files.length)*100)+'%';
   });
  }
  setMessage(message,files.length===1?'Le média a été importé. Gardez-le privé pour le prévisualiser avant publication.':files.length+' médias ont été importés. Gardez-les privés pour les prévisualiser avant publication.');
  form.reset();document.querySelector('#language').value='fr';document.querySelector('#chapter-field').hidden=true;await refresh();
 }catch(error){setMessage(message,'Import interrompu : '+error.message+'. Le transfert partiel est conservé jusqu’à 24 h; résélectionnez les mêmes fichiers pour reprendre.',true)}
 finally{submit.disabled=false}
};
editForm.onsubmit=async e=>{e.preventDefault();const id=editForm.dataset.id;const body={title:document.querySelector('#edit-title').value.trim(),description:document.querySelector('#edit-description').value,language:document.querySelector('#edit-language').value.trim(),category:document.querySelector('#edit-category').value.trim(),collection:document.querySelector('#edit-collection').value.trim(),series:document.querySelector('#edit-series').value.trim(),volume:document.querySelector('#edit-volume').value.trim(),issue:document.querySelector('#edit-issue').value.trim(),authors:document.querySelector('#edit-authors').value.split(',').map(x=>x.trim()).filter(Boolean),characters:document.querySelector('#edit-characters').value.split(',').map(x=>x.trim()).filter(Boolean),universe:document.querySelector('#edit-universe').value.trim(),publicationDate:document.querySelector('#edit-date').value,readingOrder:document.querySelector('#edit-order').value.trim(),chapters:parseChapters(document.querySelector('#edit-chapters').value)};try{if(!body.chapters)throw Error('Format de chapitre invalide. Utilisez 00:00 Titre.');await api('/api/admin/media/'+encodeURIComponent(id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});editor.close();await refresh()}catch(error){setMessage(message,error.message,true)}};
document.querySelector('#editor-close').onclick=()=>editor.close();document.querySelector('#editor-cancel').onclick=()=>editor.close();
function srtToVtt(file){return file.text().then(text=>{let vtt=text.replace(/\r/g,'').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2').trim();if(!/^WEBVTT/m.test(vtt))vtt='WEBVTT\n\n'+vtt;return new File([vtt],file.name.replace(/\.srt$/i,'.vtt'),{type:'text/vtt',lastModified:file.lastModified})})}
function inferredTrack(file,kind){
 const extension=file.name.match(/\.[^.]+$/)?.[0]||'';
 const stem=file.name.slice(0,file.name.length-extension.length);
 const codeMatch=stem.match(/(?:^|[._ -])(eng|fra|fre|en|fr|de|es|it|pt|ja|ko|zh|ar|ru)(?=$|[._ -])/i);
 const aliases={eng:'en',fra:'fr',fre:'fr'};
 const language=codeMatch?(aliases[codeMatch[1].toLowerCase()]||codeMatch[1].toLowerCase()):'';
 const names={en:'English',fr:'Français',de:'Deutsch',es:'Español',it:'Italiano',pt:'Português',ja:'日本語',ko:'한국어',zh:'中文',ar:'العربية',ru:'Русский'};
 const title=stem.replace(/(?:^|[._ -])(eng|fra|fre|en|fr|de|es|it|pt|ja|ko|zh|ar|ru|audio|dub|dubbing|subtitle|subtitles|subs|cc)(?=$|[._ -])/ig,' ').replace(/[._-]+/g,' ').replace(/\s+/g,' ').trim();
 return{language,title:names[language]||title||'Piste '+(kind==='audio'?'audio':'de sous-titres')};
}
assetForm.onsubmit=async e=>{
 e.preventDefault();
 const files=[...assetFile.files],parentId=parentSelect.value,kind=kindSelect.value;
 if(!files.length||!parentId)return;
 if(kind==='thumbnail'&&files.length>1){setMessage(message,'Choisissez une seule couverture à la fois.',true);return}
 assetSubmit.disabled=true;assetStatus.hidden=false;setMessage(message,'');
 const label=document.querySelector('#asset-label').value.trim(),fallbackLanguage=document.querySelector('#asset-language').value.trim()||'und';
 try{
  for(let index=0;index<files.length;index++){
   const original=files[index],detected=inferredTrack(original,kind),language=detected.language||fallbackLanguage;
   const file=kind==='subtitle'&&/\.srt$/i.test(original.name)?await srtToVtt(original):original;
   const parentItem=adminCatalogRows.find(item=>item.id===parentId),title=kind==='thumbnail'?(parentItem?.kind==='video'?'Affiche vidéo 2:3':'Couverture'):label?(files.length===1?label:label+' · '+detected.title):detected.title;
   await transfer(file,{kind,parentId,title,language},(text,value)=>{
    assetText.textContent=(files.length>1?'Piste '+(index+1)+'/'+files.length+' · ':'')+text;
    assetProgress.style.width=Math.round(((index+value/100)/files.length)*100)+'%';
   });
  }
  setMessage(message,kind==='thumbnail'?(adminCatalogRows.find(item=>item.id===parentId)?.kind==='video'?'L’affiche vidéo a été mise à jour.':'La couverture a été mise à jour.'):files.length+' '+(kind==='audio'?'piste(s) audio':'fichier(s) de sous-titres')+' ajouté(s).');
  assetForm.reset();document.querySelector('#asset-language').value='en';await refresh();
 }catch(error){setMessage(message,'Ajout interrompu : '+error.message+'. Resélectionnez les mêmes fichiers pour reprendre les transferts partiels.',true)}
 finally{assetSubmit.disabled=false}
};
kindSelect.onchange=()=>{
 assetFile.accept=kindSelect.value==='audio'?'.m4a,.mp3,.wav,.aac,.ogg,.opus':kindSelect.value==='thumbnail'?'.jpg,.jpeg,.png,.webp':'.vtt,.srt';
 assetFile.multiple=kindSelect.value!=='thumbnail';
 filterParents();updatePosterPreview();
};parentSelect.onchange=updatePosterPreview;cloudVideoSelect.onchange=updateCloudVideoOptions;cloudCopyButton.onclick=async()=>{if(!cloudVideoId.value)return;try{await navigator.clipboard.writeText(cloudVideoId.value);setMessage(message,'Identifiant copié. Ouvrez le formulaire Actions GitHub et collez-le.')}catch{cloudVideoId.focus();cloudVideoId.select();setMessage(message,'Identifiant sélectionné; copiez-le puis collez-le dans Actions GitHub.')}};cloudOpenWorkflow.onclick=event=>{if(!cloudVideoId.value){event.preventDefault();setMessage(message,'Choisissez d’abord un brouillon vidéo privé.')}};fileInput.onchange=()=>{const file=fileInput.files[0],kind=file&&/\.(mp4|m4v|webm|mov|mkv|avi|mpg|mpeg|mts|m2ts|ts|flv|wmv|3gp|ogv)$/i.test(file.name)?'video':'comic';document.querySelector('#chapter-field').hidden=kind!=='video';restoreDraft(file,kind)};assetFile.onchange=async()=>{updatePosterPreview();const original=assetFile.files[0],file=original&&kindSelect.value==='subtitle'&&/\.srt$/i.test(original.name)?await srtToVtt(original):original;restoreDraft(file,kindSelect.value,parentSelect.value)};refresh();