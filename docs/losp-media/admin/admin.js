import{loadCatalog,escapeHtml,formatDate,setMessage}from'../shared.js';
const form=document.querySelector('#upload-form'),editor=document.querySelector('#edit-dialog'),editForm=document.querySelector('#edit-form'),assetForm=document.querySelector('#asset-form'),fileInput=document.querySelector('#file'),status=document.querySelector('#upload-status'),statusText=document.querySelector('#upload-text'),progress=document.querySelector('#progress'),submit=document.querySelector('#submit'),assetFile=document.querySelector('#asset-file'),assetStatus=document.querySelector('#asset-status'),assetText=document.querySelector('#asset-text'),assetProgress=document.querySelector('#asset-progress'),assetSubmit=document.querySelector('#asset-submit'),message=document.querySelector('#message'),list=document.querySelector('#admin-list'),storageLabel=document.querySelector('#storage-label'),storageProgress=document.querySelector('#storage-progress'),storageProvidersList=document.querySelector('#storage-providers'),parentSelect=document.querySelector('#parent'),kindSelect=document.querySelector('#asset-kind'),PART_SIZE=8*1024*1024;
async function api(url,init){const r=await fetch(url,Object.assign({credentials:'same-origin'},init||{}));if(!r.ok){let detail='';try{detail=(await r.json()).error||''}catch{}throw Error(detail||'Erreur '+r.status)}return r.status===204?null:r.json()}
function formatChapters(rows){return(Array.isArray(rows)?rows:[]).map(chapter=>{const time=Math.max(0,Number(chapter.time)||0),hours=Math.floor(time/3600),minutes=Math.floor(time/60)%60,seconds=Math.floor(time%60),stamp=hours?hours+':'+String(minutes).padStart(2,'0')+':'+String(seconds).padStart(2,'0'):Math.floor(time/60)+':'+String(seconds).padStart(2,'0');return stamp+' '+String(chapter.label||'').trim()}).join('\n')}
function parseChapters(value){const lines=String(value||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean),chapters=[];for(const line of lines){const match=line.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s+(.+)$/);if(!match)return null;const time=match[3]?Number(match[1])*3600+Number(match[2])*60+Number(match[3]):Number(match[1])*60+Number(match[2]),label=match[4].trim();if(time>86400||!label)return null;chapters.push({time,label})}return chapters.sort((a,b)=>a.time-b.time)}
function formatBytes(bytes){const units=['o','Ko','Mo','Go'];let value=Number(bytes)||0,index=0;while(value>=1000&&index<units.length-1){value/=1000;index++}return value.toLocaleString('fr-FR',{maximumFractionDigits:1})+' '+units[index]}
function videoDuration(file){return new Promise(resolve=>{const probe=document.createElement('video'),url=URL.createObjectURL(file);let finished=false,timeout;const done=value=>{if(finished)return;finished=true;clearTimeout(timeout);URL.revokeObjectURL(url);probe.removeAttribute('src');probe.load();resolve(Number.isFinite(value)&&value>0&&value<=86400?Math.floor(value):0)};timeout=setTimeout(()=>done(0),10000);probe.preload='metadata';probe.onloadedmetadata=()=>done(probe.duration);probe.onerror=()=>done(0);probe.src=url;probe.load()})}
const pendingPrefix='losp-media:pending-upload:';
function pendingKey(file,metadata){return pendingPrefix+encodeURIComponent([metadata.kind,metadata.parentId||'',file.name].join('|'))}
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
  const created=await api('/api/admin/uploads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({},metadata,{filename:file.name,size:file.size}))});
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
  await api('/api/admin/uploads/'+encodeURIComponent(pending.id)+'/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({parts:Object.values(parts)})});
  try{localStorage.removeItem(storageKey)}catch{}
  onProgress('Import terminé.',100);
 }catch(error){
  if(resuming&&String(error.message).includes('upload-not-found-or-expired')){
   try{localStorage.removeItem(storageKey)}catch{}
   return transfer(file,metadata,onProgress);
  }
  throw error;
 }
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
  const rows=a.concat(b).sort((x,y)=>String(y.updatedAt).localeCompare(String(x.updatedAt)));
  parentSelect.innerHTML='<option value="">Choisir un média</option>'+rows.map(x=>'<option data-kind="'+escapeHtml(x.kind)+'" value="'+escapeHtml(x.id)+'">'+(x.kind==='comic'?'Comic · ':'Vidéo · ')+escapeHtml(x.title)+'</option>').join('');
  filterParents();
  list.innerHTML=rows.length?rows.map(x=>'<div class="admin-row"><strong>'+escapeHtml(x.title)+'</strong><small>'+(x.kind==='comic'?'Comic':'Vidéo')+' · '+escapeHtml(formatDate(x.updatedAt))+' · '+(x.visibility==='admins'?'Privé':'Groupement')+(x.thumbnailId?' · couverture':'')+(x.kind==='video'?' · '+(x.audioTracks||[]).length+' audio · '+(x.subtitles||[]).length+' sous-titres':'')+'</small><div class="admin-actions"><button data-edit="'+escapeHtml(x.id)+'">Modifier</button><button data-toggle="'+escapeHtml(x.id)+'">'+(x.visibility==='admins'?'Publier au groupement':'Rendre privé')+'</button><button data-delete="'+escapeHtml(x.id)+'">Supprimer</button></div></div>').join(''):'<div class="empty-state"><strong>La bibliothèque est vide</strong>Importez un premier média pour commencer.</div>';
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
form.onsubmit=async e=>{e.preventDefault();const file=fileInput.files[0];if(!file)return;submit.disabled=true;status.hidden=false;setMessage(message,'');try{const chapters=parseChapters(document.querySelector('#chapters').value);if(!chapters)throw Error('Format de chapitre invalide. Utilisez 00:00 Titre.');const kind=/\.(mp4|m4v|webm)$/i.test(file.name)?'video':'comic',duration=kind==='video'?await videoDuration(file):0;await transfer(file,{kind,duration,title:document.querySelector('#title').value.trim(),description:document.querySelector('#description').value.trim(),language:document.querySelector('#language').value.trim()||'und',collection:document.querySelector('#collection').value.trim(),category:document.querySelector('#category').value.trim(),series:document.querySelector('#series').value.trim(),volume:document.querySelector('#volume').value.trim(),issue:document.querySelector('#issue').value.trim(),authors:document.querySelector('#authors').value.split(',').map(x=>x.trim()).filter(Boolean),characters:document.querySelector('#characters').value.split(',').map(x=>x.trim()).filter(Boolean),universe:document.querySelector('#universe').value.trim(),publicationDate:document.querySelector('#publication-date').value,readingOrder:document.querySelector('#reading-order').value.trim(),chapters,visibility:document.querySelector('#visibility').value},(text,value)=>{statusText.textContent=text;progress.style.width=value+'%'});setMessage(message,'Le média a été importé et ajouté à la bibliothèque.');form.reset();document.querySelector('#language').value='fr';document.querySelector('#chapter-field').hidden=true;await refresh()}catch(e){setMessage(message,'Import interrompu : '+e.message+'. Le transfert partiel est conservé jusqu’à 24 h; résélectionnez le même fichier pour reprendre.',true)}finally{submit.disabled=false}};
editForm.onsubmit=async e=>{e.preventDefault();const id=editForm.dataset.id;const body={title:document.querySelector('#edit-title').value.trim(),description:document.querySelector('#edit-description').value,language:document.querySelector('#edit-language').value.trim(),category:document.querySelector('#edit-category').value.trim(),collection:document.querySelector('#edit-collection').value.trim(),series:document.querySelector('#edit-series').value.trim(),volume:document.querySelector('#edit-volume').value.trim(),issue:document.querySelector('#edit-issue').value.trim(),authors:document.querySelector('#edit-authors').value.split(',').map(x=>x.trim()).filter(Boolean),characters:document.querySelector('#edit-characters').value.split(',').map(x=>x.trim()).filter(Boolean),universe:document.querySelector('#edit-universe').value.trim(),publicationDate:document.querySelector('#edit-date').value,readingOrder:document.querySelector('#edit-order').value.trim(),chapters:parseChapters(document.querySelector('#edit-chapters').value)};try{if(!body.chapters)throw Error('Format de chapitre invalide. Utilisez 00:00 Titre.');await api('/api/admin/media/'+encodeURIComponent(id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});editor.close();await refresh()}catch(error){setMessage(message,error.message,true)}};
document.querySelector('#editor-close').onclick=()=>editor.close();document.querySelector('#editor-cancel').onclick=()=>editor.close();
function srtToVtt(file){return file.text().then(text=>{let vtt=text.replace(/\r/g,'').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2').trim();if(!/^WEBVTT/m.test(vtt))vtt='WEBVTT\n\n'+vtt;return new File([vtt],file.name.replace(/\.srt$/i,'.vtt'),{type:'text/vtt',lastModified:file.lastModified})})}
assetForm.onsubmit=async e=>{e.preventDefault();const original=assetFile.files[0],parentId=parentSelect.value;if(!original||!parentId)return;assetSubmit.disabled=true;assetStatus.hidden=false;setMessage(message,'');try{const kind=kindSelect.value,file=kind==='subtitle'&&/\.srt$/i.test(original.name)?await srtToVtt(original):original;await transfer(file,{kind,parentId,title:document.querySelector('#asset-label').value.trim()||(kind==='thumbnail'?'Couverture':document.querySelector('#asset-language').value.trim().toUpperCase()),language:document.querySelector('#asset-language').value.trim()||'und'},(text,value)=>{assetText.textContent=text;assetProgress.style.width=value+'%'});setMessage(message,kind==='thumbnail'?'La couverture a été ajoutée.':kind==='audio'?'La piste audio a été ajoutée.':'Les sous-titres ont été ajoutés.');assetForm.reset();document.querySelector('#asset-language').value='en';await refresh()}catch(e){setMessage(message,'Ajout de piste interrompu : '+e.message,true)}finally{assetSubmit.disabled=false}};
kindSelect.onchange=()=>{assetFile.accept=kindSelect.value==='audio'?'.m4a,.mp3,.wav':kindSelect.value==='thumbnail'?'.jpg,.jpeg,.png,.webp':'.vtt,.srt';filterParents()};
fileInput.onchange=()=>{const file=fileInput.files[0],kind=file&&/\.(mp4|m4v|webm)$/i.test(file.name)?'video':'comic';document.querySelector('#chapter-field').hidden=kind!=='video';restoreDraft(file,kind)};assetFile.onchange=async()=>{const original=assetFile.files[0],file=original&&kindSelect.value==='subtitle'&&/\.srt$/i.test(original.name)?await srtToVtt(original):original;restoreDraft(file,kindSelect.value,parentSelect.value)};refresh();