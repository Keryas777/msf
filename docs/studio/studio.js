(() => {
  "use strict";

  const IS_PRIVATE_PREVIEW = /\.workers\.dev$/i.test(location.hostname);
  const DATA_BASE = IS_PRIVATE_PREVIEW ? "/api/data/" : "../data/";
  const LOGO_SRC = IS_PRIVATE_PREVIEW ? "/api/logo" : "../icon-192.png";
  const STORAGE_KEY = "losp-studio:projects:v1";
  const MAGNETIC_SAVED_KEY = "losp-studio:magnetic-searches:v1";
  const MAGNETIC_RECENT_KEY = "losp-studio:magnetic-recent:v1";
  const MAX_HISTORY = 40;
  const $ = id => document.getElementById(id);
  const escapeText = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
  const clone = value => JSON.parse(JSON.stringify(value));
  const toast = message => {
    const node = $("toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove("show"), 2600);
  };

  const THEMES = {
    night:{name:"Nocturne",bg:"#091522",bg2:"#152b40",accent:"#d8b978",ink:"#f4f1e8",glow:"#57a3c4",symbol:"✦"},
    zeus:{name:"Zeus",bg:"#101725",bg2:"#272839",accent:"#f0d846",ink:"#fff9df",glow:"#ead849",symbol:"ϟ"},
    dionysos:{name:"Dionysos",bg:"#21162b",bg2:"#42243f",accent:"#d38acb",ink:"#fff0fb",glow:"#9c59b4",symbol:"✺"},
    poseidon:{name:"Poséidon",bg:"#071f2b",bg2:"#12425a",accent:"#4ec9da",ink:"#e8fbff",glow:"#218db9",symbol:"⌁"},
    kronos:{name:"Kronos",bg:"#241416",bg2:"#4a2026",accent:"#df6268",ink:"#fff0ed",glow:"#cf3544",symbol:"⏳"},
    cosmic:{name:"Cosmique",bg:"#10132b",bg2:"#35275d",accent:"#a7a5ff",ink:"#f4f1ff",glow:"#766bda",symbol:"✧"},
    arctic:{name:"Arctique",bg:"#10212a",bg2:"#28505a",accent:"#9de1d6",ink:"#effffb",glow:"#60bdb4",symbol:"◇"},
    strike:{name:"Assaut",bg:"#04130e",bg2:"#0b2a1c",accent:"#f5cf55",ink:"#f7f8ec",glow:"#43ef82",symbol:"ϟ"},
    scarlet:{name:"Écarlate",bg:"#240f19",bg2:"#51212e",accent:"#ff7b82",ink:"#fff1f0",glow:"#ef405d",symbol:"✦"},
    comic:{name:"Comics",bg:"#17111d",bg2:"#4a1825",accent:"#ffd34f",ink:"#fff5df",glow:"#ff493c",symbol:"!"}
  };

  const TEMPLATES = [
    {id:"tower",name:"Tour Stark",category:"Stratégie",symbol:"⌂",description:"Étages et équipes modulables.",layout:"tower",format:"portrait",groups:["Étage 1","Étage 2","Étage 3","Étage 4","Étage 5"],title:"TOUR STARK",subtitle:"GUIDE DES ÉTAGES"},
    {id:"team",name:"Composition d’équipe",category:"Équipe",symbol:"◉",description:"Présentez une composition et ses rôles.",layout:"rows",format:"landscape",groups:["Équipe recommandée"],title:"COMPOSITION D’ÉQUIPE",subtitle:"PERSONNAGES & PLACEMENT"},
    {id:"counter",name:"War Counter",category:"Guerre",symbol:"⚔",description:"Comparez l’attaque et la défense.",layout:"counter",format:"landscape",groups:["ATTAQUE","DÉFENSE"],title:"WAR COUNTER",subtitle:"PLAN DE COMBAT"},
    {id:"raid",name:"Guide de raid",category:"Raid",symbol:"⌁",description:"Trois équipes et des consignes par section.",layout:"rows",format:"portrait",groups:["Équipe 1 · Couloir","Équipe 2 · Boss","Équipe 3 · Remplaçants"],title:"GUIDE DE RAID",subtitle:"STRATÉGIE D’ALLIANCE"},
    {id:"tier",name:"Tier list",category:"Classement",symbol:"S",description:"Classez les héros par niveau de priorité.",layout:"rows",format:"portrait",groups:["TIER S","TIER A","TIER B"],title:"TIER LIST",subtitle:"CLASSEMENT PERSONNALISÉ"},
    {id:"iso",name:"Guide ISO-8",category:"Progression",symbol:"◈",description:"Affichez les choix ISO par équipe.",layout:"rows",format:"portrait",groups:["Strikers","Raids","Remplaçants"],title:"GUIDE ISO-8",subtitle:"CLASSES & PRIORITÉS"},
    {id:"profile",name:"Carte de joueur",category:"Joueur",symbol:"✦",description:"Générez une carte depuis un roster chargé.",layout:"profile",format:"portrait",groups:["Personnages les plus puissants"],title:"CARTE DE JOUEUR",subtitle:"ROSTER & PROGRESSION"},
    {id:"alliance",name:"Présentation d’alliance",category:"Alliance",symbol:"♜",description:"Mettez en avant les membres et objectifs.",layout:"rows",format:"square",groups:["Membres à l’honneur","Nos priorités"],title:"PRÉSENTATION D’ALLIANCE",subtitle:"ESPRIT D’ÉQUIPE"},
    {id:"event",name:"Guide d’événement",category:"Événement",symbol:"✧",description:"Étapes, compositions et recommandations.",layout:"rows",format:"portrait",groups:["Objectifs","Équipe conseillée","À retenir"],title:"GUIDE D’ÉVÉNEMENT",subtitle:"OBJECTIFS & CONSEILS"}
  ];

  const FORMAT_SIZES = {
    portrait:{w:1080,h:1350,label:"PORTRAIT"},
    story:{w:1080,h:1920,label:"STORY"},
    square:{w:1080,h:1080,label:"CARRÉ"},
    landscape:{w:1600,h:900,label:"PAYSAGE"}
  };

const TOWER_DEMOS = [
    {id:"comic-week-one",name:"Tour Comics · semaine 1",detail:"Trames encrées · cadres comics · alternative par étage",title:"TOUR STARK",subtitle:"ALLIÉS SOUS PRESSION",theme:"comic",backgroundStyle:"comic",bannerStyle:"comic",frameStyle:"comic",font:"Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",week:"1",start:1,difficulty:"OMEGA",hero:"Annihilus",showNames:true,override:{bg:"#1a1020",accent:"#ffd34f"},floors:[["4F (MCU)","Eternels Intemporels"],["Symbiote 6","Annihilateurs"],["Acolytes de Fatalis","Astral"],["Guerriers Audacieux","Club des Damnés"],["RetCon","Hors du temps"]]},
    {id:"energy-ten",name:"Doomsday · 10 étages",detail:"Énergie verte · 10 étages · étages 6 à 15",title:"STARK ASCENDANT",subtitle:"DOOMSDAY · EXEMPLE VISUEL",theme:"strike",backgroundStyle:"energy",bannerStyle:"hero",frameStyle:"neon",font:"Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",week:"2",start:6,difficulty:"OMEGA",hero:"Doom",showNames:false,override:{bg:"#061b14",accent:"#f1d05c"},floors:[["Acolytes de Fatalis","Astral"],["4F (MCU)","Symbiote 6"],["Gamma","Nighstalkers"],["Annihilateurs","Hors du temps"],["Guerriers Audacieux","RetCon"],["Orchis","Illuminati"],["Eternels Intemporels","Club des Damnés"],["Symbiote 6","Acolytes de Fatalis"],["Astral","4F (MCU)"],["Nighstalkers","Gamma"]]},
    {id:"cosmic-sixteen",name:"Front cosmique · étages 16–20",detail:"Palette spatiale · numérotation libre · portraits sans recadrage",title:"FRONT COSMIQUE",subtitle:"ÉTAGES 16 À 20",theme:"cosmic",backgroundStyle:"tactical",bannerStyle:"hero",frameStyle:"steel",font:"Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",week:"Personnalisée",start:16,difficulty:"",hero:"SilverSurfer",showNames:true,override:{bg:"#11142b",accent:"#9de1d6"},floors:[["Hors du temps","Annihilateurs"],["Eternels Intemporels","4F (MCU)"],["Astral","Acolytes de Fatalis"],["Persos plug'n'play","Symbiote 6"],["Club des Damnés","Illuminati"]]}
  ];

    let characters = [];
  let characterById = new Map();
  let characterByNormalizedId = new Map();
  let teams = [];
  let traits = [];
  let traitNameById = new Map();
  let traitsByCharacter = new Map();
  let alliances = [];
  let teamByCharacter = new Map();
  let rosterRows = [];
  let rosterSource = "";
  let doc = null;
  let undoStack = [];
  let redoStack = [];
  let selectedSlot = null;
  let selectedGroupId = "";
  let dragState = null;
  let dragTimer = null;
  let artDragState = null;
  let artDragTimer = null;
  let artLibraryDbPromise = null;
  let lastPointerHandledAt = 0;
  let zoomFactor = 1;
  let pinchState = null;
  let saveTimer = null;
  let editingSnapshot = null;
  let imageDataCache = new Map();
  let logoDataCache = null;

  function dataUrl(file) { return DATA_BASE + encodeURIComponent(file); }
  async function loadJson(file) {
    const response = await fetch(dataUrl(file), {cache:"no-store"});
    if (!response.ok) throw new Error(file + " : HTTP " + response.status);
    return response.json();
  }

  function normalizedCharacterId(value) {
    return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  }

  function buildCharacterIndexes(items) {
    characterById=new Map(items.map(item=>[item.id,item]));
    characterByNormalizedId=new Map();
    items.forEach(item=>{
      const key=normalizedCharacterId(item.id);
      if(!key) return;
      if(!characterByNormalizedId.has(key)) characterByNormalizedId.set(key,item.id);
      else if(characterByNormalizedId.get(key)!==item.id) characterByNormalizedId.set(key,"");
    });
  }

  function resolveCharacterId(value) {
    const direct=String(value||"");
    if(characterById.has(direct)) return direct;
    return characterByNormalizedId.get(normalizedCharacterId(direct))||"";
  }

  function templateById(id) { return TEMPLATES.find(item => item.id === id) || TEMPLATES[0]; }
  function newDocument(templateId) {
    const def=templateById(templateId);
    const isTower=def.id==="tower";
    const groups=(isTower?Array.from({length:5},(_,index)=>"Étage "+(index+1)):def.groups).map((label,index)=>({
      id:"g"+(index+1),label:label,floorNumber:index+1,note:"",power:"",restriction:"",
      altEnabled:false,slots:[null,null,null,null,null],altSlots:[null,null,null,null,null]
    }));
    return {
      version:1,id:"studio-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7),
      template:def.id,title:def.title,subtitle:def.subtitle,note:"",theme:"strike",themeOverride:null,
      backgroundStyle:"energy",bannerStyle:"hero",frameStyle:"neon",backgroundImage:"",bannerImage:"",artElements:[],format:def.format,
      font:"Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",align:"left",titleSize:isTower?68:54,
      spacing:"compact",showPower:false,showStars:false,showIso:false,showNames:!isTower,showFloorPower:true,showFloorRestrictions:true,showFloorNotes:true,
      compositionType:"Création personnalisée",profileStats:null,showSubtitle:true,showNote:true,showAnnotations:true,
      towerWeek:"",towerStartFloor:1,towerDifficulty:"",
      groups
    };
  }
  function getTheme() {
    const base = THEMES[doc.theme] || THEMES.night;
    return Object.assign({}, base, doc.themeOverride || {});
  }

  function recordBefore(before) {
    if (!before) return;
    undoStack.push(before);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
  }

  function mutate(change) {
    const before = clone(doc);
    change(doc);
    recordBefore(before);
    saveSoon();
    renderAll();
  }

  function startFieldEdit() {
    if (!editingSnapshot) editingSnapshot = clone(doc);
  }

  function finishFieldEdit() {
    if (editingSnapshot) recordBefore(editingSnapshot);
    editingSnapshot = null;
    saveSoon();
    renderAll();
  }

  function updateHistoryButtons() {
    $("undoButton").disabled = undoStack.length === 0;
    $("redoButton").disabled = redoStack.length === 0;
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(clone(doc));
    doc = undoStack.pop();
    selectedSlot = null;
    saveSoon();
    renderAll();
    updateHistoryButtons();
    toast("Modification annulée");
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(clone(doc));
    doc = redoStack.pop();
    selectedSlot = null;
    saveSoon();
    renderAll();
    updateHistoryButtons();
    toast("Modification rétablie");
  }

  function readProjects() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  }

  function saveProject() {
    try {
      const items = readProjects();
      doc.updatedAt = new Date().toISOString();
      const index = items.findIndex(item => item && item.id === doc.id);
      if (index >= 0) items[index] = clone(doc);
      else items.unshift(clone(doc));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0,30)));
      $("saveStatus").textContent = "Enregistré sur cet appareil";
      $("canvasStatus").textContent = "Modifications enregistrées";
      renderProjects();
    } catch (_) {
      $("saveStatus").textContent = "Stockage local indisponible";
      toast("Le navigateur ne permet pas la sauvegarde locale.");
    }
  }

  function saveSoon() {
    $("saveStatus").textContent = "Enregistrement…";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveProject, 280);
  }

  function renderDemoGallery() {
    const list=$("demoList");if(!list)return;
    list.innerHTML=TOWER_DEMOS.map(demo=>{const hero=characterById.get(demo.hero),portrait=hero?'<img src="'+escapeText(safePortrait(hero))+'" alt="">':"";return '<button class="demo-card" type="button" data-open-demo="'+escapeText(demo.id)+'"><span class="demo-card-art demo-'+escapeText(demo.id)+'">'+portrait+'<b>STARK</b><i>✦</i></span><span class="demo-card-copy"><strong>'+escapeText(demo.name)+'</strong><small>'+escapeText(demo.detail)+'</small></span><span class="demo-open-mark">＋</span></button>';}).join("");
  }
  function renderProjects() {
    const list=$("projectList");
    if(!list)return;
    renderDemoGallery();
    const items=readProjects();
    if(!items.length){list.innerHTML='<div class="status-message">Vos créations apparaîtront ici après le premier enregistrement.</div>';return;}
    list.innerHTML=items.map(item=>{
      const def=templateById(item.template);
      const date=item.updatedAt?new Date(item.updatedAt).toLocaleDateString("fr-FR"):"Création locale";
      return '<div class="project-item"><button class="project-open" type="button" data-open-project="'+escapeText(item.id)+'"><strong>'+escapeText(item.title||def.name)+'</strong><small>'+escapeText(def.name)+' · '+escapeText(date)+'</small></button><button class="project-copy" type="button" data-copy-project="'+escapeText(item.id)+'" aria-label="Dupliquer">⧉</button><button class="project-delete" type="button" data-delete-project="'+escapeText(item.id)+'" aria-label="Supprimer">×</button></div>';
    }).join("");
  }
  function openTowerDemo(id) {
    const preset=TOWER_DEMOS.find(item=>item.id===id);
    if(!preset)return;
    if(!characters.length||!teams.length){toast("Le référentiel MSF n’est pas encore chargé.");return;}
    const sourceTeam=name=>teams.find(item=>normalizedCharacterId(item.team)===normalizedCharacterId(name));
    const slotsFor=name=>{
      const team=sourceTeam(name);
      const ids=(team&&team.characters||[]).filter(characterId=>characterById.has(characterId)).slice(0,5);
      return Array.from({length:5},(_,index)=>ids[index]||null);
    };
    const missingTeam=preset.floors.flatMap(pair=>pair).find(name=>!sourceTeam(name)||slotsFor(name).filter(Boolean).length!==5);
    if(missingTeam){toast("Équipe absente du référentiel MSF : "+missingTeam);return;}
    const height=342+preset.floors.length*148+92,startFloor=preset.start;
    const next=newDocument("tower");
    next.title=preset.title;next.subtitle=preset.subtitle;next.theme=preset.theme;next.themeOverride=preset.override;
    next.backgroundStyle=preset.backgroundStyle;next.bannerStyle=preset.bannerStyle;next.frameStyle=preset.frameStyle;
    next.font=preset.font;next.towerWeek=preset.week;next.towerStartFloor=startFloor;next.towerDifficulty=preset.difficulty;
    next.showNames=preset.showNames;next.showFloorPower=false;next.showFloorRestrictions=false;next.showFloorNotes=false;
    next.spacing="compact";
    next.groups=preset.floors.map((pair,index)=>{
      const floorNumber=startFloor+index,main=sourceTeam(pair[0]),alternate=pair[1]?sourceTeam(pair[1]):null;
      return {id:"g"+(index+1),label:"Étage "+floorNumber,floorNumber,note:"",power:"",restriction:"",altEnabled:!!alternate,slots:slotsFor(pair[0]),altSlots:alternate?slotsFor(pair[1]):[null,null,null,null,null]};
    });
    next.artElements=[];
    const hero=characterById.get(preset.hero);
    if(hero)next.artElements.push({id:"demo-"+preset.id+"-portrait",characterId:hero.id,src:"",label:hero.nameKey||hero.id,x:82,y:Math.round(150/height*100),size:28,opacity:.76,fit:"contain"});
    doc=next;selectedSlot=null;closeInlinePicker();selectedGroupId=doc.groups[0]&&doc.groups[0].id||"";
    undoStack.length=0;redoStack.length=0;
    renderAll();openPanel("design");saveSoon();
    toast("Exemple ouvert · équipes du référentiel, sans recommandation");
  }

  function magneticCatalogUrl(query) {
    const url=new URL("https://msf-datamines.magneticzero.dev/keyart");
    if(String(query||"").trim())url.searchParams.set("q",String(query).trim().slice(0,80));
    return url.toString();
  }
  function readMagneticList(key,limit) {
    try{
      const data=JSON.parse(localStorage.getItem(key)||"[]");
      return Array.isArray(data)?data.filter(item=>item&&typeof item.query==="string").slice(0,limit):[];
    }catch(_){return [];}
  }
  function openArtLibraryDb() {
    if (artLibraryDbPromise) return artLibraryDbPromise;
    artLibraryDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error("IndexedDB indisponible")); return; }
      const request = indexedDB.open("losp-studio-graphic-library-v1", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("assets")) db.createObjectStore("assets", {keyPath:"id"});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Ouverture de la bibliothèque impossible"));
    });
    return artLibraryDbPromise;
  }
  function readLocalArtAssets() {
    return openArtLibraryDb().then(db => new Promise((resolve, reject) => {
      const transaction = db.transaction("assets", "readonly");
      const request = transaction.objectStore("assets").getAll();
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error || new Error("Lecture de la bibliothèque impossible"));
    }));
  }
  function writeLocalArtAsset(item) {
    return openArtLibraryDb().then(db => new Promise((resolve, reject) => {
      const transaction = db.transaction("assets", "readwrite");
      transaction.objectStore("assets").put(item);
      transaction.oncomplete = () => resolve(item);
      transaction.onerror = () => reject(transaction.error || new Error("Enregistrement impossible"));
      transaction.onabort = () => reject(transaction.error || new Error("Enregistrement annulé"));
    }));
  }
  function saveImportedArt(source, label, kind) {
    const id = "visual-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    const item = {id:id, label:String(label || "Visuel MSF").slice(0, 80), kind:kind, dataUrl:source, favorite:false, usedAt:Date.now()};
    writeLocalArtAsset(item).then(() => renderLocalArtLibrary()).catch(() => {
      toast("Visuel ajouté au projet ; favoris locaux indisponibles sur ce navigateur.");
    });
    return item;
  }
  async function renderLocalArtLibrary() {
    const root = $("localArtItems");
    if (!root) return;
    try {
      const all = await readLocalArtAssets();
      const items = all.filter(item => item && item.dataUrl && (item.favorite || Date.now() - Number(item.usedAt || 0) < 1209600000))
        .sort((a,b) => Number(!!b.favorite)-Number(!!a.favorite) || Number(b.usedAt||0)-Number(a.usedAt||0)).slice(0, 16);
      if (!items.length) {
        root.innerHTML = '<p class="local-art-empty">Importez un fond, une bannière ou un élément pour le retrouver ici.</p>';
        return;
      }
      root.innerHTML = items.map(item => '<article class="local-art-item"><img data-library-preview="' + escapeText(item.id) + '" alt=""><div class="local-art-item-copy"><strong>' + escapeText(item.label || "Visuel") + '</strong><small>' + (item.favorite ? "★ Favori" : "Récemment importé") + '</small><div class="local-art-item-actions"><select aria-label="Utiliser comme" data-library-role="' + escapeText(item.id) + '"><option value="background">Fond</option><option value="banner">Bannière</option><option value="element">Élément libre</option></select><button type="button" data-library-apply="' + escapeText(item.id) + '">Placer</button></div></div><button type="button" class="local-art-favorite" data-library-favorite="' + escapeText(item.id) + '" aria-label="' + (item.favorite ? "Retirer des favoris" : "Ajouter aux favoris") + '">' + (item.favorite ? "★" : "☆") + '</button></article>').join("");
      const byId = new Map(items.map(item => [item.id, item]));
      root.querySelectorAll("[data-library-preview]").forEach(image => {const item=byId.get(image.getAttribute("data-library-preview"));if(item)image.src=item.dataUrl;});
    } catch (_) {
      root.innerHTML = '<p class="local-art-empty">La bibliothèque locale est indisponible. Les images du projet restent utilisables.</p>';
    }
  }
  async function handleLocalArtAction(event) {
    const favorite = event.target.closest("[data-library-favorite]");
    if (favorite) {
      const id = favorite.getAttribute("data-library-favorite");
      try {
        const item = (await readLocalArtAssets()).find(asset => asset.id === id);
        if (!item) return;
        item.favorite = !item.favorite;
        await writeLocalArtAsset(item);
        renderLocalArtLibrary();
      } catch (_) { toast("Impossible de modifier ce favori."); }
      return;
    }
    const apply = event.target.closest("[data-library-apply]");
    if (!apply) return;
    try {
      const id = apply.getAttribute("data-library-apply");
      const item = (await readLocalArtAssets()).find(asset => asset.id === id);
      if (!item) return;
      const role = $("localArtItems").querySelector('[data-library-role="' + CSS.escape(id) + '"]').value;
      const before = clone(doc);
      if (role === "background") doc.backgroundImage = item.dataUrl;
      else if (role === "banner") doc.bannerImage = item.dataUrl;
      else {
        if ((doc.artElements || []).length >= 2) { toast("Cette création contient déjà deux éléments libres."); return; }
        const index = doc.artElements.length;
        doc.artElements.push({id:"art-" + Date.now().toString(36), src:item.dataUrl, characterId:"", label:item.label, x:index===0?82:18, y:16, size:28, opacity:.88, fit:"contain"});
      }
      item.usedAt = Date.now();
      await writeLocalArtAsset(item);
      recordBefore(before); saveSoon(); renderAll(); renderLocalArtLibrary(); toast("Visuel placé dans la composition.");
    } catch (_) { toast("Impossible de placer ce visuel."); }
  }
  function renderMagneticSearches() {
    const root=$("magneticSavedSearches");if(!root)return;
    const pinned=readMagneticList(MAGNETIC_SAVED_KEY,12),recent=readMagneticList(MAGNETIC_RECENT_KEY,5);
    const itemMarkup=(item,remove)=>'<span class="magnetic-search-chip"><button type="button" data-magnetic-open="'+escapeText(item.query)+'">'+escapeText(item.label||item.query||"Tout")+'</button>'+(remove?'<button type="button" class="magnetic-unpin" data-magnetic-remove="'+escapeText(item.query)+'" aria-label="Retirer '+escapeText(item.label||"la recherche")+'">×</button>':"")+'</span>';
    root.innerHTML=(pinned.length?'<div class="magnetic-search-row"><strong>Épinglées</strong>'+pinned.map(item=>itemMarkup(item,true)).join("")+'</div>':'')+(recent.length?'<div class="magnetic-search-row"><strong>Récentes</strong>'+recent.map(item=>itemMarkup(item,false)).join("")+'</div>':'');
  }
  function openMagneticSearch(query,remember=true) {
    const clean=String(query||"").trim().slice(0,80),url=magneticCatalogUrl(clean);
    $("magneticCatalogQuery").value=clean;
    $("magneticCatalogFrame").src=url;
    $("openMagneticCatalog").href=url;
    if(remember){
      const label=clean||"Tout le catalogue";
      try{
        const recent=readMagneticList(MAGNETIC_RECENT_KEY,5).filter(item=>item.query!==clean);
        localStorage.setItem(MAGNETIC_RECENT_KEY,JSON.stringify([{query:clean,label,usedAt:Date.now()},...recent].slice(0,5)));
      }catch(_){}
      renderMagneticSearches();
    }
  }
  function pinMagneticSearch() {
    const query=$("magneticCatalogQuery").value.trim().slice(0,80),label=query||"Tout le catalogue";
    try{
      const pinned=readMagneticList(MAGNETIC_SAVED_KEY,12).filter(item=>item.query!==query);
      localStorage.setItem(MAGNETIC_SAVED_KEY,JSON.stringify([{query,label,pinnedAt:Date.now()},...pinned].slice(0,12)));
      renderMagneticSearches();toast("Recherche épinglée sur cet appareil.");
    }catch(_){toast("Enregistrement local des recherches indisponible.");}
  }

    function groupById(id) { return doc.groups.find(item => item.id === id) || null; }
  function groupStride() {
    return doc.spacing==="compact"?240:doc.spacing==="airy"?275:255;
  }
  function getDimensions() {
    if(doc.template==="tower"){
      const top=342,row=148,footer=92;
      return {w:1080,h:Math.max(600,top+doc.groups.length*row+footer),label:"TOUR VERTICALE"};
    }
    const size=FORMAT_SIZES[doc.format]||FORMAT_SIZES.portrait;
    if(doc.template==="counter")return {w:size.w,h:size.h,label:size.label};
    const stride=groupStride(),contentBottom=435+Math.max(0,doc.groups.length-1)*stride+193+25;
    const height=Math.max(size.h,contentBottom+105);
    return {w:size.w,h:height,label:height>size.h?size.label+" LONG":size.label};
  }
  function safePortrait(character) {
    const raw = String(character && character.portraitUrl || "");
    if (!/^https:\/\/assets\.marvelstrikeforce\.com\/imgs\/Portrait_[A-Za-z0-9_-]+\.png$/i.test(raw)) return "";
    const name = raw.split("/").pop();
    return IS_PRIVATE_PREVIEW ? "/api/portrait?name=" + encodeURIComponent(name) : raw;
  }

  function compactPower(value) {
    const n = Number(value || 0);
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n >= 1000000) return (n/1000000).toFixed(n >= 10000000 ? 1 : 2).replace(/0+$/,"").replace(/\.$/,"") + " M";
    if (n >= 1000) return Math.round(n/1000) + " k";
    return String(Math.round(n));
  }

  function starsLabel(stats) {
    if (!stats) return "";
    const gold = Number(stats.yellowStars || 0);
    const red = Number(stats.redStars || 0);
    const diamonds = Number(stats.diamonds || 0);
    if (!gold && !red && !diamonds) return "";
    return (diamonds ? "◆" + diamonds : "") + (gold ? "★" + gold : "") + (red ? "✦" + red : "");
  }

  function slotMarkup(group,slotIndex,x,y,width,height,theme,track) {
    const slotTrack=track==="alternate"?"alternate":"primary";
    const slots=slotTrack==="alternate"&&Array.isArray(group.altSlots)?group.altSlots:group.slots;
    const id=slots[slotIndex]||"",character=characterById.get(id),image=character?safePortrait(character):"";
    const showName=doc.showNames!==false,compact=height<=140,pad=compact?4:7;
    const labelHeight=showName?(compact?15:24):0;
    const portraitHeight=Math.max(18,height-pad*2-labelHeight);
    const isSelected=selectedSlot&&selectedSlot.groupId===group.id&&selectedSlot.index===slotIndex&&(selectedSlot.track||"primary")===slotTrack;
    const frameStyle=doc.frameStyle||"neon",radius=frameStyle==="comic"?3:frameStyle==="steel"?6:10;
    const border=frameStyle==="comic"?"#080b10":frameStyle==="neon"?theme.glow:"rgba(220,230,238,.36)";
    const frameWidth=frameStyle==="comic"?3:frameStyle==="neon"?1.5:1.2;
    const outer=frameStyle==="neon"?'<rect x="'+(x-2)+'" y="'+(y-2)+'" width="'+(width+4)+'" height="'+(height+4)+'" rx="12" fill="none" stroke="'+theme.accent+'" stroke-opacity=".2" stroke-width="4"/>':frameStyle==="comic"?'<rect x="'+(x-4)+'" y="'+(y-4)+'" width="'+(width+8)+'" height="'+(height+8)+'" rx="5" fill="none" stroke="'+theme.accent+'" stroke-width="2"/>':"";
    const selected=isSelected?'<rect data-editor-only="true" x="'+(x-4)+'" y="'+(y-4)+'" width="'+(width+8)+'" height="'+(height+8)+'" rx="'+(radius+2)+'" fill="none" stroke="'+theme.accent+'" stroke-width="3"/>':"";
    const stats=doc.profileStats&&doc.profileStats.stats?doc.profileStats.stats[id]:null,statParts=[];
    if(stats&&doc.showPower&&compactPower(stats.power))statParts.push("⚡ "+compactPower(stats.power));
    if(stats&&doc.showStars&&starsLabel(stats))statParts.push(starsLabel(stats));
    let details="";
    if(statParts.length)details+='<text x="'+(x+width/2)+'" y="'+(y+height-(showName?labelHeight-1:5))+'" class="slot-stat" text-anchor="middle" fill="'+theme.ink+'">'+escapeText(statParts.join(" · "))+'</text>';
    if(stats&&doc.showIso&&stats.isoClass)details+='<text x="'+(x+width/2)+'" y="'+(y+height-5)+'" class="slot-stat-mini" text-anchor="middle" fill="'+theme.glow+'">ISO · '+escapeText(stats.isoClass)+'</text>';
    const label=character?(character.nameFr||character.nameKey||character.nameEn||character.id):"";
    const labelFontSize=compact?(label.length>14?7:8):(label.length>17?11:label.length>13?13:15);
    const placeholder=character?"":'<rect x="'+(x+pad)+'" y="'+(y+pad)+'" width="'+(width-pad*2)+'" height="'+portraitHeight+'" rx="'+(radius>5?radius-2:3)+'" fill="rgba(210,223,236,.035)" stroke="rgba(210,223,236,.2)" stroke-dasharray="4 5"/><text x="'+(x+width/2)+'" y="'+(y+height/2+8)+'" text-anchor="middle" fill="rgba(219,228,235,.38)" font-size="'+(compact?22:31)+'">＋</text>';
    const portrait=image?'<image data-character="'+escapeText(id)+'" href="'+escapeText(image)+'" x="'+(x+pad)+'" y="'+(y+pad)+'" width="'+(width-pad*2)+'" height="'+portraitHeight+'" preserveAspectRatio="xMidYMid meet"/>':"";
    const name=showName&&character?'<text x="'+(x+width/2)+'" y="'+(y+height-5)+'" class="slot-name" font-size="'+labelFontSize+'px" text-anchor="middle" fill="'+theme.ink+'">'+escapeText(label)+'</text>':"";
    const accessibleName=character?"Modifier "+label+" · position "+(slotIndex+1):"Ajouter un personnage · position "+(slotIndex+1);
    return '<g data-group="'+escapeText(group.id)+'" data-slot="'+slotIndex+'" data-track="'+slotTrack+'" role="button" tabindex="0" aria-label="'+escapeText(accessibleName)+'" '+(character?"":'data-empty-slot="true" ')+'class="character-slot" style="cursor:pointer">'+'<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="'+radius+'" fill="rgba(4,11,18,.78)" stroke="'+border+'" stroke-width="'+frameWidth+'"/>'+selected+placeholder+portrait+name+details+'</g>';
  }
  function groupMarkup(group,index,dimensions,theme) {
    const tower=doc.template==="tower",counter=doc.template==="counter";
    const baseY=counter?560:(tower?342+index*148:435+index*groupStride());
    const x=counter?70+index*800:(tower?54:68),groupWidth=counter?700:(tower?980:dimensions.w-x*2);
    const floor=Number(group.floorNumber)||index+1;
    const teamButton=(track,cx,cy,r,hit)=>'<g data-editor-only="true" data-team-picker="'+escapeText(group.id)+'" data-team-track="'+track+'" role="button" tabindex="0" aria-label="Choisir une équipe" style="cursor:pointer"><rect x="'+(cx-hit/2)+'" y="'+(cy-hit/2)+'" width="'+hit+'" height="'+hit+'" fill="#ffffff" fill-opacity=".001"/><circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+theme.bg2+'" stroke="'+theme.accent+'" stroke-width="3"/><text x="'+cx+'" y="'+(cy+8)+'" text-anchor="middle" fill="'+theme.ink+'" font-size="'+(r*.82)+'" font-weight="900">＋</text></g>';
    if(tower){
      const rowTop=baseY,stageLabel=(group.label||"").trim(),meta=[doc.showFloorPower!==false&&Number(group.power)>0?"⚡ "+compactPower(group.power):"",doc.showFloorRestrictions!==false&&String(group.restriction||"").trim()?"⛔ "+String(group.restriction).trim():"",doc.showFloorNotes!==false&&String(group.note||"").trim()?String(group.note).trim():""].filter(Boolean).join(" · ");
      const labelText="ÉTAGE "+floor+(stageLabel&&stageLabel!=="Étage "+floor?"  ·  "+stageLabel.toUpperCase():"");
      const panel='<rect x="44" y="'+(rowTop+5)+'" width="992" height="140" rx="'+(doc.frameStyle==="comic"?3:11)+'" fill="'+(doc.frameStyle==="comic"?"#0b0d13":theme.bg)+'" fill-opacity="'+(doc.frameStyle==="comic"?".94":".64")+'" stroke="'+(doc.frameStyle==="comic"?"#08090d":theme.glow)+'" stroke-opacity="'+(doc.frameStyle==="comic"?".95":".38")+'" stroke-width="'+(doc.frameStyle==="comic"?4:1.5)+'"/>'+(doc.frameStyle==="comic"?'<path d="M 52 '+(rowTop+10)+' H 196 L 210 '+(rowTop+24)+' V '+(rowTop+108)+' H 52 Z" fill="'+theme.accent+'" opacity=".12"/>':"");
      let out=panel+'<circle cx="82" cy="'+(rowTop+66)+'" r="29" fill="'+theme.bg2+'" stroke="'+theme.accent+'" stroke-width="3"/><text x="82" y="'+(rowTop+72)+'" text-anchor="middle" fill="'+theme.ink+'" class="floor-number">'+escapeText(String(floor))+'</text><text x="126" y="'+(rowTop+34)+'" class="group-label" fill="'+theme.accent+'">'+escapeText(labelText)+'</text>';
      if(meta)out+='<text x="126" y="'+(rowTop+43)+'" class="tower-meta" fill="rgba(239,243,245,.72)">'+escapeText(meta.slice(0,92))+'</text>';
      if(group.altEnabled){
        const cardW=56,gap=4,cardH=76,firstX=220,secondX=630,cardY=rowTop+39;
        out+='<text x="224" y="'+(rowTop+29)+'" class="group-sub-label" fill="'+theme.ink+'">PRINCIPALE</text><text x="610" y="'+(rowTop+29)+'" class="group-sub-label" fill="'+theme.accent+'">ALTERNATIVE</text>';
        for(let i=0;i<5;i++){
          out+=slotMarkup(group,i,firstX+i*(cardW+gap),cardY,cardW,cardH,theme,"primary");
          out+=slotMarkup(group,i,secondX+i*(cardW+gap),cardY,cardW,cardH,theme,"alternate");
        }
        out+=teamButton("primary",570,rowTop+78,22,120)+teamButton("alternate",978,rowTop+76,22,120);
      }else{
        const cardW=132,gap=8,cardH=112,firstX=220;
        for(let i=0;i<5;i++)out+=slotMarkup(group,i,firstX+i*(cardW+gap),rowTop+25,cardW,cardH,theme,"primary");
        out+=teamButton("primary",1000,rowTop+75,27,140);
      }
      return out;
    }
    const slotCount=Math.max(1,Math.min(5,group.slots.length||1));
    const gap=counter?8:(doc.spacing==="compact"?11:15);
    const slotW=counter?Math.min(132,(groupWidth-(slotCount-1)*gap)/slotCount):Math.min(158,(groupWidth-(slotCount-1)*gap)/slotCount);
    const slotH=counter?198:193,total=slotW*slotCount+gap*(slotCount-1),left=counter?x:(dimensions.w-total)/2;
    const header=counter?(index===0?"01  ·  PLAN D’ATTAQUE":"02  ·  DÉFENSE CIBLE"):group.label;
    const headerY=baseY-(counter?33:20);
    const plate=counter
      ? '<rect x="'+(x-18)+'" y="506" width="736" height="278" rx="17" fill="'+theme.bg+'" fill-opacity=".72" stroke="'+theme.glow+'" stroke-opacity=".4" stroke-width="2"/>'
      : '<rect x="'+(x-20)+'" y="'+(baseY-34)+'" width="'+(dimensions.w-2*(x-20))+'" height="237" rx="'+(doc.frameStyle==="comic"?3:17)+'" fill="'+(doc.frameStyle==="comic"?"#090b10":theme.bg)+'" fill-opacity="'+(doc.frameStyle==="comic"?".94":".38")+'" stroke="'+(doc.frameStyle==="comic"?"#050609":theme.glow)+'" stroke-opacity="'+(doc.frameStyle==="comic"?".92":".24")+'" stroke-width="'+(doc.frameStyle==="comic"?4:1.5)+'"/>';
    let out=plate+'<g class="group-heading"><text x="'+x+'" y="'+headerY+'" class="group-label" fill="'+theme.accent+'">'+escapeText(header).toUpperCase()+'</text><path d="M '+(x+Math.min(330,groupWidth*.62))+' '+(headerY-4)+' H '+(dimensions.w-x)+'" stroke="'+theme.glow+'" stroke-opacity=".34" stroke-width="2"/></g>'+teamButton("primary",dimensions.w-88,headerY-4,25,100);
    for(let i=0;i<slotCount;i++)out+=slotMarkup(group,i,left+i*(slotW+gap),baseY,slotW,slotH,theme,"primary");
    if(group.note&&doc.showFloorNotes!==false)out+='<text x="'+x+'" y="'+(baseY+slotH+19)+'" class="group-note-svg" fill="rgba(237,241,244,.68)">'+escapeText(group.note.slice(0,100))+'</text>';
    return out;
  }
  function backgroundDecor(dim,theme) {
    const style=doc.backgroundStyle||"cosmic";
    const base=style==="tactical"
      ?'<path d="M 0 340 H '+dim.w+' M 0 344 H '+dim.w+' M 0 '+(dim.h-190)+' H '+dim.w+' M 0 '+(dim.h-186)+' H '+dim.w+'" stroke="'+theme.glow+'" stroke-opacity=".13"/><path d="M 72 0 V '+dim.h+' M 76 0 V '+dim.h+' M '+(dim.w-72)+' 0 V '+dim.h+'" stroke="'+theme.accent+'" stroke-opacity=".045"/>'
      :style==="energy"
        ?'<path d="M -90 680 L '+dim.w+' 210 M -90 '+Math.round(dim.h*.72)+' L '+dim.w+' '+Math.round(dim.h*.27)+'" stroke="'+theme.glow+'" stroke-opacity=".09" stroke-width="72"/><path d="M 0 748 L '+dim.w+' 284 M 0 '+Math.round(dim.h*.84)+' L '+dim.w+' '+Math.round(dim.h*.46)+'" stroke="'+theme.accent+'" stroke-opacity=".1" stroke-width="4"/>'
        :'<g fill="'+theme.ink+'" opacity=".22"><circle cx="'+(dim.w-110)+'" cy="374" r="3"/><circle cx="'+(dim.w-245)+'" cy="520" r="2"/><circle cx="142" cy="'+Math.round(dim.h*.67)+'" r="3"/><circle cx="'+(dim.w-172)+'" cy="'+Math.round(dim.h*.79)+'" r="2"/></g>';
    if(style==="comic"||doc.theme==="comic")return '<rect width="'+dim.w+'" height="'+dim.h+'" fill="url(#studio-dots)" opacity=".42"/><path d="M 0 0 L '+dim.w+' 0 L '+(dim.w-390)+' 510 L '+(dim.w-590)+' 405 Z" fill="#06080d" opacity=".3"/><path d="M 0 265 L '+dim.w+' 165 M 0 284 L '+dim.w+' 184 M 0 303 L '+dim.w+' 203" stroke="'+theme.ink+'" stroke-opacity=".12" stroke-width="5"/><path d="M 0 0 L '+dim.w+' 0 L '+dim.w+' 22 L 0 104 Z" fill="'+theme.accent+'" opacity=".055"/>';
    const themeMarks={
      zeus:'<path d="M 845 280 L 792 366 L 840 359 L 778 470 L 878 340 L 829 350 Z M 210 760 L 185 804 L 219 798 L 180 866" fill="none" stroke="'+theme.accent+'" stroke-opacity=".18" stroke-width="8" stroke-linejoin="round"/>',
      dionysos:'<g fill="none" stroke="'+theme.glow+'" stroke-opacity=".16" stroke-width="4"><circle cx="900" cy="510" r="46"/><circle cx="900" cy="510" r="68"/><path d="M 900 440 C 850 420 820 455 842 480 C 800 520 836 555 866 536 C 880 584 930 584 936 545 C 983 564 1006 522 966 495 C 988 453 944 430 920 458 Z"/></g>',
      poseidon:'<g fill="none" stroke="'+theme.glow+'" stroke-opacity=".16"><path d="M 0 600 Q 140 550 280 600 T 560 600 T 840 600 T 1120 600" stroke-width="8"/><path d="M 0 628 Q 140 578 280 628 T 560 628 T 840 628 T 1120 628" stroke-width="3"/><path d="M 0 880 Q 140 830 280 880 T 560 880 T 840 880 T 1120 880" stroke-width="4"/></g>',
      kronos:'<g fill="none" stroke="'+theme.accent+'" stroke-opacity=".14"><circle cx="910" cy="600" r="120" stroke-width="2"/><circle cx="910" cy="600" r="96" stroke-width="2"/><path d="M 910 465 V 490 M 910 710 V 735 M 775 600 H 800 M 1020 600 H 1045 M 816 506 L 833 523 M 987 677 L 1004 694 M 1004 506 L 987 523 M 833 677 L 816 694" stroke-width="7"/><path d="M 910 600 L 910 530 M 910 600 L 970 620" stroke-width="5"/></g>',
      cosmic:'<g fill="none" stroke="'+theme.glow+'" stroke-opacity=".18"><ellipse cx="820" cy="520" rx="150" ry="55" transform="rotate(-24 820 520)"/><ellipse cx="820" cy="520" rx="92" ry="34" transform="rotate(18 820 520)"/><circle cx="820" cy="520" r="6" fill="'+theme.accent+'"/></g>',
      arctic:'<path d="M 870 450 L 1010 600 L 870 750 L 730 600 Z M 870 450 L 870 750 M 730 600 H 1010 M 770 508 L 970 692 M 970 508 L 770 692" fill="none" stroke="'+theme.glow+'" stroke-opacity=".14" stroke-width="3"/>',
      strike:'<path d="M 870 340 L 748 520 L 845 492 L 748 684 L 940 462 L 840 488 Z" fill="'+theme.glow+'" fill-opacity=".055"/>',
      scarlet:'<path d="M 810 380 L 1040 520 L 890 600 L 1020 780 L 750 630 L 890 560 Z" fill="'+theme.glow+'" fill-opacity=".07" stroke="'+theme.accent+'" stroke-opacity=".12" stroke-width="4"/>',
      night:'<g fill="'+theme.accent+'" opacity=".22"><circle cx="910" cy="430" r="4"/><circle cx="970" cy="470" r="2"/><circle cx="855" cy="500" r="3"/><circle cx="990" cy="610" r="4"/><path d="M 900 540 l 6 14 14 6 -14 6 -6 14 -6 -14 -14 -6 14 -6 Z"/></g>'
    };
    return base+(themeMarks[doc.theme]||"");
  }
  function bannerMarkup(dim,theme) {
    const style=doc.bannerStyle||"hero",w=dim.w;
    if(style==="minimal")return "";
    if(style==="comic"){
      const fx=w-155;
      return '<path d="M 0 0 H '+w+' V 268 L '+(w-170)+' 314 H 0 Z" fill="'+theme.bg2+'" stroke="#08090d" stroke-width="8"/><path d="M 0 0 H '+w+' L '+(w-400)+' 314 H 0 Z" fill="url(#studio-dots)" opacity=".33"/><path d="M 0 264 L '+w+' 206 L '+w+' 237 L 0 295 Z" fill="'+theme.accent+'" stroke="#08090d" stroke-width="7"/><path d="M 0 301 L '+(w-170)+' 250 L '+(w-170)+' 270 L 0 322 Z" fill="'+theme.glow+'" stroke="#08090d" stroke-width="5"/><path d="M 478 310 L 650 12 M 575 310 L 740 2 M 680 310 L 826 6 M 790 310 L 907 32" stroke="'+theme.ink+'" stroke-opacity=".55" stroke-width="7"/><path d="M 462 310 L 635 12 M 560 310 L 724 2 M 665 310 L 810 6 M 778 310 L 895 32" stroke="#08090d" stroke-opacity=".86" stroke-width="15"/>';
    }
    const energy='<defs><linearGradient id="studio-hero-wash" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+theme.bg2+'"/><stop offset=".58" stop-color="#542a21"/><stop offset="1" stop-color="#a44d25"/></linearGradient><radialGradient id="studio-hero-flare"><stop stop-color="'+theme.accent+'" stop-opacity=".7"/><stop offset=".52" stop-color="#f36a39" stop-opacity=".35"/><stop offset="1" stop-color="#f36a39" stop-opacity="0"/></radialGradient></defs><path d="M 0 0 H '+w+' V 262 L '+(w-170)+' 314 H 0 Z" fill="url(#studio-hero-wash)" opacity=".96"/><ellipse cx="'+(w-275)+'" cy="145" rx="340" ry="250" fill="url(#studio-hero-flare)"/><path d="M 540 310 L 720 28 M 655 310 L 810 2 M 810 310 L 910 5 M 960 310 L 1015 48" stroke="'+theme.accent+'" stroke-opacity=".22" stroke-width="5"/><path d="M 0 278 C 270 226 660 304 '+w+' 212" fill="none" stroke="'+theme.accent+'" stroke-width="5" stroke-opacity=".9"/><path d="M 0 294 C 270 242 660 320 '+w+' 228" fill="none" stroke="'+theme.glow+'" stroke-width="2" stroke-opacity=".7"/>';
    const featuredId=(doc.groups||[]).flatMap(group=>Array.isArray(group.slots)?group.slots:[]).find(id=>characterById.has(id));
    const character=featuredId&&characterById.get(featuredId);
    const portrait=style==="hero"&&character&&safePortrait(character)
      ?'<image data-character="'+escapeText(featuredId)+'" href="'+escapeText(safePortrait(character))+'" x="'+(w-505)+'" y="8" width="390" height="250" preserveAspectRatio="xMidYMid meet" opacity=".7"/>':"";
    const hud='<path d="M 28 24 H 266 L 286 44 V 264 H 28 Z" fill="none" stroke="'+theme.accent+'" stroke-opacity=".42" stroke-width="2"/><path d="M 46 246 H 174 M 46 254 H 116" stroke="'+theme.glow+'" stroke-width="3" stroke-opacity=".62"/>';
    return energy+portrait+hud;
  }
  function artboardMarkup() {
    const dim=getDimensions(),theme=getTheme();
    const titleAnchor=doc.align==="center"?"middle":"start",titleX=doc.align==="center"?dim.w/2:72;
    const title=escapeText(doc.title||"VOTRE TITRE");
    const subtitle=doc.showSubtitle===false?"":escapeText(doc.subtitle||"MARVEL STRIKE FORCE · LOSP");
    const note=doc.showNote===false?"":escapeText(doc.note||"");
    const tower=doc.template==="tower",profile=doc.template==="profile"||(doc.template==="alliance"&&!!doc.profileStats),isCounter=doc.template==="counter";
    const footerY=dim.h-72,motifId="studio-motif";
    const grid='<pattern id="'+motifId+'" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M 56 0 L 0 0 0 56" fill="none" stroke="'+theme.glow+'" stroke-opacity=".12" stroke-width="1"/><circle cx="0" cy="0" r="1.5" fill="'+theme.accent+'" fill-opacity=".26"/></pattern>';
    const profileStats=profile&&doc.profileStats?'<g><rect x="72" y="278" width="'+(dim.w-144)+'" height="82" rx="10" fill="rgba(4,11,18,.5)" stroke="rgba(218,190,126,.25)"/><text x="96" y="310" class="stats-label" fill="'+theme.accent+'">'+(doc.profileStats.kind==="alliance"?"PUISSANCE CUMULÉE · ALLIANCE":"PUISSANCE CUMULÉE")+'</text><text x="96" y="341" class="stats-value" fill="'+theme.ink+'">'+escapeText(compactPower(doc.profileStats.totalPower)||"—")+'</text><text x="'+(dim.w-96)+'" y="323" text-anchor="end" class="stats-side" fill="'+theme.ink+'">'+escapeText(String(doc.profileStats.count||0))+(doc.profileStats.kind==="alliance"?" joueurs analysés":" personnages collectés")+'</text><text x="'+(dim.w-96)+'" y="341" text-anchor="end" class="stats-foot" fill="rgba(239,243,245,.56)">Somme des puissances affichées</text></g>':"";
    const groups=doc.groups.map((group,index)=>groupMarkup(group,index,dim,theme)).join("");
    const groupTop=342,towerConnector=tower?'<path d="M 82 '+(groupTop+25)+' V '+Math.max(groupTop+26,groupTop+(doc.groups.length-1)*148+113)+'" stroke="'+theme.accent+'" stroke-opacity=".55" stroke-width="2"/><g>'+doc.groups.map((group,index)=>'<circle cx="82" cy="'+(groupTop+index*148+74)+'" r="4" fill="'+theme.accent+'"/>').join("")+'</g>':"";
    const towerMeta=tower?[doc.towerWeek?"SEMAINE "+doc.towerWeek:"",doc.towerDifficulty?String(doc.towerDifficulty).toUpperCase():""].filter(Boolean).join("  ·  "):"";
    const towerMetaSvg=towerMeta?'<text x="'+(dim.w-72)+'" y="64" text-anchor="end" class="tower-banner-meta" fill="'+theme.accent+'">'+escapeText(towerMeta)+'</text>':"";
    const arrow=isCounter?'<g transform="translate('+(dim.w/2-38)+' 660)"><path d="M 0 0 H 76 M 54 -18 L 76 0 54 18" fill="none" stroke="'+theme.accent+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/></g>':"";
    const logo='<image data-losp-logo="true" href="'+escapeText(LOGO_SRC)+'" x="'+(dim.w-148)+'" y="'+(footerY-30)+'" width="52" height="52" preserveAspectRatio="xMidYMid meet"/>';
    const customBackground=doc.backgroundImage?'<image href="'+escapeText(doc.backgroundImage)+'" x="0" y="0" width="'+dim.w+'" height="'+dim.h+'" preserveAspectRatio="xMidYMid slice" opacity=".54"/>':"";
    const customBanner=doc.bannerImage?'<image href="'+escapeText(doc.bannerImage)+'" x="0" y="0" width="'+dim.w+'" height="314" preserveAspectRatio="xMidYMid meet" opacity=".96"/>':"";
    const artElements=renderArtElements(dim);
    const comicDefs='<pattern id="studio-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.8" fill="'+theme.accent+'" fill-opacity=".65"/></pattern>';
    const markup='<svg xmlns="http://www.w3.org/2000/svg" width="'+dim.w+'" height="'+dim.h+'" viewBox="0 0 '+dim.w+' '+dim.h+'"><defs><linearGradient id="studio-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+theme.bg+'"/><stop offset="1" stop-color="'+theme.bg2+'"/></linearGradient><radialGradient id="studio-glow"><stop stop-color="'+theme.glow+'" stop-opacity=".24"/><stop offset="1" stop-color="'+theme.glow+'" stop-opacity="0"/></radialGradient><filter id="studio-blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="30"/></filter><pattern id="'+motifId+'" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M 56 0 L 0 0 0 56" fill="none" stroke="'+theme.glow+'" stroke-opacity=".12" stroke-width="1"/><circle cx="0" cy="0" r="1.5" fill="'+theme.accent+'" fill-opacity=".26"/></pattern>'+comicDefs+'</defs><rect width="'+dim.w+'" height="'+dim.h+'" fill="url(#studio-bg)"/>'+customBackground+'<rect width="'+dim.w+'" height="'+dim.h+'" fill="url(#'+motifId+')" opacity=".35"/>'+backgroundDecor(dim,theme)+bannerMarkup(dim,theme)+customBanner+artElements+'<circle cx="'+(dim.w-70)+'" cy="175" r="245" fill="url(#studio-glow)" filter="url(#studio-blur)"/><path d="M 0 218 C 270 165 680 280 '+dim.w+' 200" fill="none" stroke="'+theme.accent+'" stroke-opacity=".2" stroke-width="1"/><path d="M 0 231 C 270 178 680 293 '+dim.w+' 213" fill="none" stroke="'+theme.glow+'" stroke-opacity=".11" stroke-width="1"/><text x="72" y="62" fill="'+theme.accent+'" class="brand-kicker">LOSP  ·  STRATEGY STUDIO</text>'+towerMetaSvg+'<text x="'+titleX+'" y="154" text-anchor="'+titleAnchor+'" fill="'+theme.ink+'" class="art-title">'+title.toUpperCase()+'</text>'+(doc.showSubtitle===false?"":'<text x="'+titleX+'" y="190" text-anchor="'+titleAnchor+'" fill="rgba(239,243,245,.67)" class="art-subtitle">'+subtitle.toUpperCase()+'</text>')+'<rect x="72" y="218" width="58" height="3" rx="2" fill="'+theme.accent+'"/>'+(note?'<text x="72" y="251" class="art-note" fill="rgba(239,243,245,.78)">'+note+'</text>':"")+profileStats+towerConnector+groups+arrow+'<path d="M 72 '+(footerY-7)+' H '+(dim.w-72)+'" stroke="rgba(224,207,166,.25)"/>'+logo+'<text x="'+(dim.w-72)+'" y="'+(footerY+4)+'" text-anchor="end" class="brand-footer" fill="'+theme.ink+'">LoSP</text><text x="72" y="'+(footerY+14)+'" class="footer-sub" fill="rgba(239,243,245,.5)">MARVEL STRIKE FORCE  ·  CRÉÉ AVEC LOSP STUDIO</text><style>.art-title{font:900 '+(doc.titleSize||60)+'px '+doc.font+';letter-spacing:-1.2px;paint-order:stroke;stroke:'+(doc.theme==="comic"?"#08090d":"rgba(2,8,7,.82)")+';stroke-width:'+(doc.theme==="comic"?8:5)+'px}.art-subtitle{font:800 18px '+doc.font+';letter-spacing:3px;paint-order:stroke;stroke:#08090d;stroke-width:'+(doc.theme==="comic"?5:0)+'px}.brand-kicker{font:800 15px '+doc.font+';letter-spacing:3px}.slot-name{font:750 15px '+doc.font+'}.slot-stat{font:750 12px '+doc.font+'}.slot-stat-mini{font:700 10px '+doc.font+';letter-spacing:.7px}.group-label{font:900 16px '+doc.font+';letter-spacing:1.8px}.group-sub-label{font:900 10px '+doc.font+';letter-spacing:1px}.tower-meta{font:650 10px '+doc.font+';letter-spacing:.3px}.floor-number{font:900 19px '+doc.font+'}.tower-banner-meta{font:900 15px '+doc.font+';letter-spacing:2px}.group-note-svg{font:600 11px '+doc.font+'}.art-note{font:700 14px '+doc.font+'}.stats-label{font:800 12px '+doc.font+';letter-spacing:2px}.stats-value{font:900 27px '+doc.font+'}.stats-side{font:700 15px '+doc.font+'}.stats-foot{font:600 10px '+doc.font+'}.brand-footer{font:900 18px '+doc.font+';letter-spacing:1px}.footer-sub{font:600 8px '+doc.font+';letter-spacing:1.1px}</style></svg>';
    return {markup,dim};
  }
  function renderArtboard() {
    const svg=$("artboard"),viewport=$("canvas-scroll"),result=artboardMarkup();
    svg.setAttribute("viewBox","0 0 "+result.dim.w+" "+result.dim.h);
    svg.setAttribute("width",String(result.dim.w));
    svg.setAttribute("height",String(result.dim.h));
    svg.innerHTML=result.markup.replace(/^<svg[^>]*>|<\/svg>$/g,"");
    viewport.classList.toggle("zoomed",zoomFactor>1.001);
    if(Math.abs(zoomFactor-1)<0.001){
      svg.style.width="";svg.style.maxWidth="";
    }else{
      const style=window.getComputedStyle(viewport);
      const padding=(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0);
      const fitWidth=Math.min(result.dim.w,720,Math.max(160,viewport.clientWidth-padding));
      svg.style.maxWidth="none";svg.style.width=(fitWidth*zoomFactor)+"px";
    }
    $("formatLabel").textContent=result.dim.label+" · "+result.dim.w+" × "+result.dim.h;
    $("workspaceTitle").textContent=templateById(doc.template).name;
    $("workspaceDescription").textContent=templateById(doc.template).description;
  }
  function setZoom(value) {
    zoomFactor=Math.max(0.65,Math.min(2.2,Number(value)||1));
    renderArtboard();
    $("zoomLabel").textContent=Math.round(zoomFactor*100)+"%";
  }

  function bindCanvasGestures() {
    const viewport=$("canvas-scroll");
    viewport.addEventListener("touchstart",event=>{
      if(event.touches.length!==2) return;
      event.preventDefault();
      const a=event.touches[0],b=event.touches[1];
      const centerX=(a.clientX+b.clientX)/2,centerY=(a.clientY+b.clientY)/2;
      const viewRect=viewport.getBoundingClientRect(),artRect=$("artboard").getBoundingClientRect();
      pinchState={
        distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),
        zoom:zoomFactor,
        anchorX:artRect.width?(centerX-artRect.left)/artRect.width:0.5,
        anchorY:artRect.height?(centerY-artRect.top)/artRect.height:0.5,
        originX:artRect.left-viewRect.left+viewport.scrollLeft,
        originY:artRect.top-viewRect.top+viewport.scrollTop
      };
    },{passive:false});
    viewport.addEventListener("touchmove",event=>{
      if(!pinchState||event.touches.length!==2) return;
      event.preventDefault();
      const a=event.touches[0],b=event.touches[1];
      const distance=Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
      const centerX=(a.clientX+b.clientX)/2,centerY=(a.clientY+b.clientY)/2;
      const state=pinchState;
      setZoom(state.zoom*distance/Math.max(1,state.distance));
      requestAnimationFrame(()=>{
        if(pinchState!==state) return;
        const viewRect=viewport.getBoundingClientRect(),artRect=$("artboard").getBoundingClientRect();
        viewport.scrollLeft=state.originX+state.anchorX*artRect.width-(centerX-viewRect.left);
        viewport.scrollTop=state.originY+state.anchorY*artRect.height-(centerY-viewRect.top);
      });
    },{passive:false});
    const resetPinch=event=>{if(event.touches.length<2) pinchState=null;};
    viewport.addEventListener("touchend",resetPinch,{passive:true});
    viewport.addEventListener("touchcancel",()=>{pinchState=null;},{passive:true});
  }

  function renderThemeGrid() {
    $("themeGrid").innerHTML = Object.keys(THEMES).map(key => {
      const t=THEMES[key];
      return '<button type="button" class="theme-chip '+(doc.theme===key?"active":"")+'" data-theme="'+key+'" aria-pressed="'+(doc.theme===key)+'"><span class="theme-swatch" style="background:linear-gradient(135deg,'+t.bg+','+t.bg2+');--swatch-accent:'+t.accent+'"></span><small>'+escapeText(t.name)+'</small></button>';
    }).join("");
    const t=getTheme();
    $("backgroundColorInput").value=t.bg;
    $("accentColorInput").value=t.accent;
  }

  function renderGroupEditor() {
    $("addGroupButton").hidden=doc.template==="counter";
    const list=$("groupEditor");
    if(!doc.groups.length){list.innerHTML='<div class="status-message">Ajoutez un étage ou une section.</div>';return;}
    list.innerHTML=doc.groups.map((group,index)=>{
      const tower=doc.template==="tower";
      const fields=tower?'<div class="tower-fields"><label>Étage<input type="number" min="1" max="999" inputmode="numeric" data-group-floor-number="'+escapeText(group.id)+'" value="'+escapeText(group.floorNumber||index+1)+'" aria-label="Numéro d’étage"></label><label>Puissance<input type="number" min="0" max="999999999" inputmode="numeric" data-group-power="'+escapeText(group.id)+'" value="'+escapeText(group.power||"")+'" placeholder="—" aria-label="Puissance conseillée"></label><label>Restriction<input type="text" maxlength="64" data-group-restriction="'+escapeText(group.id)+'" value="'+escapeText(group.restriction||"")+'" placeholder="—" aria-label="Restriction"></label></div><label class="alt-toggle"><input type="checkbox" data-group-alt="'+escapeText(group.id)+'" '+(group.altEnabled?"checked":"")+'><span>Composition alternative</span></label>':"";
      const label=tower?"Nom affiché":"Nom de section";
      return '<div class="group-card '+(tower?"group-card-tower":"")+'" data-group-card="'+escapeText(group.id)+'"><div class="group-card-top"><input maxlength="48" aria-label="'+label+'" data-group-label="'+escapeText(group.id)+'" value="'+escapeText(group.label)+'"><div class="group-card-actions"><button type="button" data-group-move="up" data-id="'+escapeText(group.id)+'" aria-label="Monter" '+(index===0?"disabled":"")+'>↑</button><button type="button" data-group-move="down" data-id="'+escapeText(group.id)+'" aria-label="Descendre" '+(index===doc.groups.length-1?"disabled":"")+'>↓</button><button type="button" data-group-copy="'+escapeText(group.id)+'" aria-label="Dupliquer">⧉</button><button type="button" data-group-delete="'+escapeText(group.id)+'" aria-label="Supprimer">×</button></div></div>'+fields+'<textarea class="group-note" maxlength="100" data-group-note="'+escapeText(group.id)+'" rows="2" placeholder="Annotation facultative">'+escapeText(group.note||"")+'</textarea></div>';
    }).join("");
  }
  function renderTemplateGrid() {
    $("templateGrid").innerHTML=TEMPLATES.map(def => '<button class="template-card" type="button" data-template="'+def.id+'"><span class="template-category">'+escapeText(def.category)+'</span><span class="template-art" data-symbol="'+escapeText(def.symbol)+'" style="--card-a:'+THEMES.cosmic.bg+';--card-b:'+THEMES.night.bg2+'"></span><span class="template-meta"><strong>'+escapeText(def.name)+'</strong><small>'+escapeText(def.description)+'</small></span></button>').join("");
  }

  function renderInlinePickerResults() {
    const target=$("inlinePickerResults");
    if(!target||!inlinePickerState)return;
    const query=$("inlinePickerSearch").value.trim().toLocaleLowerCase("fr");
    if(inlinePickerState.kind==="team"){
      const filtered=teams.filter(team=>{
        const valid=(team.characters||[]).filter(id=>characterById.has(id));
        if(valid.length<5)return false;
        return !query||String(team.team||"").toLocaleLowerCase("fr").includes(query)||valid.some(id=>{
          const character=characterById.get(id);
          return [character?.nameFr,character?.nameKey,character?.nameEn].filter(Boolean).join(" ").toLocaleLowerCase("fr").includes(query);
        });
      }).slice(0,8);
      target.innerHTML=filtered.map(team=>'<button type="button" class="inline-team-choice" data-inline-team="'+escapeText(team.team)+'"><strong>'+escapeText(team.team||"Équipe")+'</strong><span>5 personnages · référentiel MSF</span></button>').join("")||'<div class="inline-empty">Aucune équipe correspondante.</div>';
      return;
    }
    const filtered=characters.filter(character=>{
      if(!query)return true;
      const aliases=teamByCharacter.get(character.id)||[],characterTraits=traitsByCharacter.get(character.id)||[];
      const hay=[character.id,character.nameKey,character.nameFr,character.nameEn,...aliases,...characterTraits.map(traitLabel)].filter(Boolean).join(" ").toLocaleLowerCase("fr");
      return hay.includes(query);
    }).slice(0,8);
    target.innerHTML=filtered.map(character=>{
      const name=character.nameFr||character.nameKey||character.nameEn||character.id,src=safePortrait(character);
      return '<button type="button" class="inline-character-choice" data-inline-character="'+escapeText(character.id)+'">'+(src?'<img loading="lazy" src="'+escapeText(src)+'" alt="">':'<span class="inline-fallback">◇</span>')+'<span>'+escapeText(name)+'</span></button>';
    }).join("")||'<div class="inline-empty">Aucun personnage correspondant.</div>';
  }
  function artElementSource(item) {
    if(item&&item.src)return item.src;
    if(item&&item.characterId)return safePortrait(characterById.get(item.characterId));
    return "";
  }
  function artElementTransform(item,dim) {
    const rawSize=Number(item&&item.size)||24,size=rawSize>44?Math.round(rawSize/10.8):rawSize;
    const x=Number.isFinite(Number(item&&item.x))?Number(item.x):(item&&item.anchor==="banner-left"?14:86);
    const y=Number.isFinite(Number(item&&item.y))?Number(item.y):16;
    const width=dim.w*Math.max(8,Math.min(44,size))/100;
    return {x:Math.max(0,Math.min(100,x))/100*dim.w-width/2,y:Math.max(0,Math.min(100,y))/100*dim.h-width/2,width:width};
  }
  function renderArtElementEditor() {
    const list=$("artElementEditor"),items=Array.isArray(doc.artElements)?doc.artElements:[];
    list.innerHTML=items.map((item,index)=>{
      const src=artElementSource(item),legacyAnchor=item.anchor==="banner-left"?"banner-left":"banner-right";
      const sizeRaw=Number(item.size)||240,size=sizeRaw>44?Math.round(sizeRaw/10.8):sizeRaw;
      const x=Number.isFinite(Number(item.x))?Number(item.x):(legacyAnchor==="banner-left"?14:86);
      const y=Number.isFinite(Number(item.y))?Number(item.y):16;
      return '<div class="art-element-card"><img src="'+escapeText(src)+'" alt=""><div class="art-element-controls"><strong>'+escapeText(item.label||"Élément "+(index+1))+'</strong><div class="art-position-grid"><label>X<input type="range" min="0" max="100" step="1" value="'+Math.round(x)+'" data-art-x="'+escapeText(item.id)+'" aria-label="Position horizontale"></label><label>Y<input type="range" min="0" max="100" step="1" value="'+Math.round(y)+'" data-art-y="'+escapeText(item.id)+'" aria-label="Position verticale"></label></div><label>Taille<input type="range" min="8" max="44" step="1" value="'+Math.max(8,Math.min(44,size))+'" data-art-size="'+escapeText(item.id)+'" aria-label="Taille de l’élément"></label><label>Opacité<input type="range" min="25" max="100" step="5" value="'+Math.round((Number(item.opacity)||.82)*100)+'" data-art-opacity="'+escapeText(item.id)+'" aria-label="Opacité de l’élément"></label><label>Cadrage<select data-art-fit="'+escapeText(item.id)+'" '+(item.characterId?'disabled aria-label="Cadrage du portrait, proportions conservées"':'aria-label="Cadrage de l’illustration"')+'><option value="contain" '+(item.fit!=="cover"?"selected":"")+'>Tout voir</option><option value="cover" '+(item.fit==="cover"?"selected":"")+'>Remplir</option></select></label><div class="art-layer-actions"><span>Calques</span><button type="button" data-art-layer-up="'+escapeText(item.id)+'" '+(index===items.length-1?"disabled":"")+' aria-label="Avancer cet élément">↑</button><button type="button" data-art-layer-down="'+escapeText(item.id)+'" '+(index===0?"disabled":"")+' aria-label="Reculer cet élément">↓</button></div></div><button type="button" class="art-element-delete" data-art-delete="'+escapeText(item.id)+'" aria-label="Retirer '+escapeText(item.label||"l’élément")+'">×</button></div>';
    }).join("");
  }
  function renderArtElements(dim) {
    return (Array.isArray(doc.artElements)?doc.artElements:[]).map(item=>{
      if(!item)return "";
      const src=artElementSource(item);if(!src)return "";
      const transform=artElementTransform(item,dim),opacity=Math.min(1,Math.max(.25,Number(item.opacity)||.82));
      const characterAttribute=item.characterId?' data-art-character="'+escapeText(item.characterId)+'"':"";
      const preserve=item.characterId||item.fit!=="cover"?"xMidYMid meet":"xMidYMid slice";
      const dragging=artDragState&&artDragState.active&&artDragState.id===item.id?' class="art-element-drag-active"':"";
      return '<image data-art-element="'+escapeText(item.id)+'"'+dragging+characterAttribute+' href="'+escapeText(src)+'" x="'+transform.x.toFixed(1)+'" y="'+transform.y.toFixed(1)+'" width="'+transform.width.toFixed(1)+'" height="'+transform.width.toFixed(1)+'" preserveAspectRatio="'+preserve+'" opacity="'+opacity+'"/>';
    }).join("");
  }
  function renderAll() {
    renderArtboard();
    renderDemoGallery();
    renderThemeGrid();
    const generatorAvailable=doc.template==="profile"||doc.template==="alliance";
    $("generatorRailButton").hidden=!generatorAvailable;
    $("generatorMobileButton").hidden=!generatorAvailable;
    $("generatorMobileButton").parentElement.classList.toggle("has-generator",generatorAvailable);
    $("chooseBackgroundImageButton").textContent=doc.backgroundImage?"Remplacer":"Importer";
    $("chooseBannerImageButton").textContent=doc.bannerImage?"Remplacer":"Importer";
    $("clearBackgroundImageButton").hidden=!doc.backgroundImage;
    $("clearBannerImageButton").hidden=!doc.bannerImage;
    $("chooseArtElementButton").disabled=(doc.artElements||[]).length>=2;
    $("chooseArtElementButton").textContent="Ajouter · "+(doc.artElements||[]).length+"/2";
    renderMagneticSearches();
    renderArtElementEditor();
    $("backgroundStyleSelect").value=doc.backgroundStyle||"cosmic";
    $("bannerStyleSelect").value=doc.bannerStyle||"hero";
    $("frameStyleSelect").value=doc.frameStyle||"neon";
    $("towerSettings").hidden=doc.template!=="tower";
    $("towerWeekInput").value=doc.towerWeek||"";
    $("towerStartFloorInput").value=String(doc.towerStartFloor||1);
    $("towerFloorCountInput").value=String(doc.groups.length);
    $("towerDifficultyInput").value=doc.towerDifficulty||"";
    renderGroupEditor();
    $("titleInput").value=doc.title||"";
    $("subtitleInput").value=doc.subtitle||"";
    $("noteInput").value=doc.note||"";
    $("formatSelect").value=doc.format;
    $("fontSelect").value=doc.font;
    $("alignSelect").value=doc.align;
    $("spacingSelect").value=doc.spacing;
    $("titleSizeInput").value=String(Math.min(76,Math.max(36,Number(doc.titleSize)||54)));
    $("titleSizeValue").textContent=String(Math.min(76,Math.max(36,Number(doc.titleSize)||54)))+" px";
    $("showPowerInput").checked=!!doc.showPower;
    $("showStarsInput").checked=!!doc.showStars;
    $("showIsoInput").checked=!!doc.showIso;
    $("showNamesInput").checked=doc.showNames!==false;
    $("showFloorPowerInput").checked=doc.showFloorPower!==false;
    $("showFloorRestrictionsInput").checked=doc.showFloorRestrictions!==false;
    $("showFloorNotesInput").checked=doc.showFloorNotes!==false;
    $("showSubtitleInput").checked=doc.showSubtitle!==false;
    $("showNoteInput").checked=doc.showNote!==false;
    if(inlinePickerState){
      renderInlinePickerResults();
      const selectedGroup=groupById(inlinePickerState.groupId),slots=selectedGroup?(inlinePickerState.track==="alternate"?selectedGroup.altSlots:selectedGroup.slots):[];
      $("inlinePickerRemove").disabled=!selectedGroup||!slots[inlinePickerState.index];
      $("inlinePickerLeft").disabled=!selectedGroup||inlinePickerState.index<=0;
      $("inlinePickerRight").disabled=!selectedGroup||inlinePickerState.index>=slots.length-1;
      positionInlinePicker();
    }
    updateHistoryButtons();
  }
  function openPanel(name) {
    const valid=["design","data","projects"];
    if(!valid.includes(name)||(name==="data"&&doc.template!=="profile"&&doc.template!=="alliance"))return;
    valid.forEach(key=>{const panel=$("panel-"+key);if(panel)panel.hidden=key!==name;});
    document.querySelectorAll("[data-panel]").forEach(button=>button.classList.toggle("active",button.getAttribute("data-panel")===name));
    $("inspectorHeading").textContent=name==="design"?"Style de l’infographie":name==="data"?"Génération depuis les rosters":"Mes créations";
    $("inspector").classList.add("open");
    $("inspectorBackdrop").hidden=false;
    if(name==="projects")renderProjects();
    if(name==="design"){renderMagneticSearches();renderLocalArtLibrary();}
  }
  function focusDesignTarget(section) {
    const targets={style:"themeGrid",background:"backgroundStyleSelect",banner:"bannerStyleSelect",text:"titleInput",structure:doc.template==="tower"?"towerSettings":"groupEditor"};
    const target=$(targets[section]||"themeGrid");
    if(!target)return;
    openPanel("design");
    document.querySelectorAll("[data-design-focus]").forEach(button=>button.classList.toggle("active",button.getAttribute("data-design-focus")===section));
    setTimeout(()=>{
      const inspector=$("inspector"),rect=target.getBoundingClientRect(),panelRect=inspector.getBoundingClientRect();
      inspector.scrollTo({top:inspector.scrollTop+rect.top-panelRect.top-70,behavior:"smooth"});
    },240);
  }
  function openTemplateDialog() {
    renderTemplateGrid();
    $("templateDialog").showModal();
  }

  function normalizeLegacyDemo(item) {
    if(!item||item.compositionType!=="Référentiel MSF · exemple éditorial")return item;
    item.groups=(item.groups||[]).map(group=>Object.assign({},group,{slots:[null,null,null,null,null],altSlots:[null,null,null,null,null],note:"",altEnabled:false}));
    item.compositionType="Création personnalisée";
    return item;
  }
  function setTemplate(id) {
    doc=newDocument(id);
    selectedSlot=null;
    closeInlinePicker();
    selectedGroupId=doc.groups[0]&&doc.groups[0].id||"";
    undoStack.length=0;redoStack.length=0;
    $("templateDialog").close();
    renderAll();
    openPanel("design");
    saveSoon();
    toast(templateById(id).name+" prêt à personnaliser");
  }

  function currentGroup() {
    return groupById(selectedGroupId) || doc.groups[0] || null;
  }

  function addGroup(copyFrom) {
    if(doc.template==="counter") return toast("Le War Counter conserve ses deux colonnes attaque et défense.");
    if(doc.groups.length>=60) return toast("60 étages maximum pour conserver une navigation fluide.");
    const before=clone(doc),source=copyFrom?groupById(copyFrom):null,nextIndex=doc.groups.length+1;
    const group=source?clone(source):{
      id:"g"+Date.now().toString(36),label:doc.template==="tower"?"Étage "+nextIndex:"Nouvelle section",
      floorNumber:doc.template==="tower"?(Number(doc.groups[doc.groups.length-1]?.floorNumber)||0)+1:nextIndex,note:"",power:"",restriction:"",altEnabled:false,
      slots:[null,null,null,null,null],altSlots:[null,null,null,null,null]
    };
    group.id="g"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,4);
    if(doc.template==="tower"){const last=doc.groups[doc.groups.length-1],nextFloor=(Number(last&&last.floorNumber)||0)+1;group.floorNumber=source?nextFloor:(Number(group.floorNumber)||nextFloor);if(!source||/^Étage\s+\d+$/i.test(group.label||""))group.label="Étage "+group.floorNumber;}
    doc.groups.push(group);selectedGroupId=group.id;recordBefore(before);renderAll();saveSoon();
  }
  function moveGroup(id,direction) {
    const index=doc.groups.findIndex(group=>group.id===id),target=index+(direction==="up"?-1:1);
    if(index<0||target<0||target>=doc.groups.length) return;
    const before=clone(doc),item=doc.groups.splice(index,1)[0];
    doc.groups.splice(target,0,item);recordBefore(before);renderAll();saveSoon();
  }
  function removeGroup(id) {
    const minimum=doc.template==="counter"?2:1;
    if(doc.groups.length<=minimum) return toast(doc.template==="counter"?"Le War Counter conserve ses sections attaque et défense.":"Conservez au moins une section.");
    const before=clone(doc);doc.groups=doc.groups.filter(group=>group.id!==id);selectedSlot=null;selectedGroupId=doc.groups[0].id;
    recordBefore(before);renderAll();saveSoon();
  }
  function selectSlot(groupId,index,track) {
    selectedSlot={groupId:groupId,index:Number(index),track:track==="alternate"?"alternate":"primary"};
    selectedGroupId=groupId;
    renderArtboard();
    openInlinePicker("character",selectedSlot);
  }
  function moveSelectedSlot(direction) {
    if(!selectedSlot)return;
    const group=groupById(selectedSlot.groupId);
    if(!group)return;
    const slots=selectedSlot.track==="alternate"?group.altSlots:group.slots;
    const target=selectedSlot.index+(direction==="left"?-1:1);
    if(!Array.isArray(slots)||target<0||target>=slots.length)return;
    const before=clone(doc),current=slots[selectedSlot.index];
    slots[selectedSlot.index]=slots[target];slots[target]=current;
    selectedSlot.index=target;
    recordBefore(before);saveSoon();renderAll();
    toast("Personnage déplacé");
  }

  function clearSelectedSlot() {
    if(!selectedSlot)return;
    const group=groupById(selectedSlot.groupId);
    if(!group){selectedSlot=null;closeInlinePicker();renderAll();return;}
    const before=clone(doc),slots=selectedSlot.track==="alternate"?group.altSlots:group.slots;
    if(Array.isArray(slots))slots[selectedSlot.index]=null;
    selectedSlot=null;recordBefore(before);closeInlinePicker();saveSoon();renderAll();toast("Personnage retiré.");
  }
  function assignCharacter(id) {
    const character=characterById.get(id);if(!character||!selectedSlot)return;
    const group=groupById(selectedSlot.groupId);if(!group)return;
    const before=clone(doc),slots=selectedSlot.track==="alternate"?group.altSlots:group.slots;
    if(selectedSlot.track==="alternate"&&!group.altEnabled)group.altEnabled=true;
    slots[selectedSlot.index]=id;
    doc.compositionType="Création personnalisée";
    recordBefore(before);selectedSlot=null;closeInlinePicker();
    saveSoon();renderAll();toast((character.nameFr||character.nameKey||character.id)+" ajouté");
  }
  function buildTeams() {
    teams.forEach(team=>{
      (team.characters||[]).forEach(id=>{
        const values=teamByCharacter.get(id)||[];
        values.push(team.team);
        teamByCharacter.set(id,values);
      });
    });
  }

  function traitLabel(id) {
    return traitNameById.get(id)||String(id).replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
  }

  function buildTraits(traitData, definitionData) {
    const definitions=Array.isArray(definitionData&&definitionData.traits)?definitionData.traits:[];
    traitNameById=new Map(definitions.filter(item=>item&&item.id).map(item=>[item.id,item.name||item.id]));
    const source=traitData&&traitData.characters&&typeof traitData.characters==="object"?traitData.characters:{};
    traitsByCharacter=new Map(Object.entries(source).map(([id,values])=>[id,Array.isArray(values)?values.filter(value=>typeof value==="string"):[]]));
    const used=new Set();
    traitsByCharacter.forEach(values=>values.forEach(id=>used.add(id)));
    traits=Array.from(used).map(id=>({id:id,name:traitLabel(id)})).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  }

  function assignTeam(teamName) {
    const team=teams.find(item=>item.team===teamName),state=inlinePickerState;
    if(!team||!state||state.kind!=="team")return;
    const group=groupById(state.groupId);if(!group)return;
    const ids=(team.characters||[]).filter(id=>characterById.has(id)).slice(0,5);
    if(ids.length<5)return toast("Cette équipe ne contient pas cinq portraits disponibles.");
    const before=clone(doc),track=state.track==="alternate"?"alternate":"primary";
    if(track==="alternate"){group.altEnabled=true;group.altSlots=[...ids];}
    else group.slots=[...ids];
    doc.compositionType="Référentiel MSF · proposition éditoriale";
    selectedSlot=null;recordBefore(before);closeInlinePicker();saveSoon();renderAll();
    toast("Équipe placée · "+team.team);
  }
  function getIso(row,id,character,isoById) {
    const direct=character && (character.isoClass||character.iso_class||character.isoRole||character.iso_role);
    if(direct) return direct;
    const entry=isoById&&isoById.get(id);
    return entry && (entry.isoClass||entry.class||entry.iso_class||entry.role) || "";
  }

  function rowToProfile(row, source) {
    const chars=row && row.chars && typeof row.chars==="object"?row.chars:{};
    const isoSource=row && row.iso && typeof row.iso==="object"?row.iso:{};
    const isoById=new Map();
    Object.entries(isoSource).forEach(([rawId,value])=>{
      const id=resolveCharacterId(rawId);
      if(id&&!isoById.has(id)) isoById.set(id,value);
    });
    const byId=new Map();
    Object.entries(chars).forEach(([rawId,rawStats])=>{
      const id=resolveCharacterId(rawId);
      const stats=rawStats||{};
      if(!id||Number(stats.power||0)<=0) return;
      const previous=byId.get(id);
      if(!previous||Number(stats.power||0)>Number(previous.stats.power||0)) byId.set(id,{id:id,stats:stats});
    });
    const entries=Array.from(byId.values()).sort((a,b)=>Number(b.stats.power||0)-Number(a.stats.power||0));
    const stats={};
    entries.forEach(entry=>{
      const s=entry.stats;
      stats[entry.id]={
        power:Number(s.power||0),
        level:Number(s.level||0),
        gear:Number(s.gear||0),
        isoMax:Number(s.isoMax||0),
        yellowStars:Number(s.yellowStars||0),
        redStars:Number(s.redStars||0),
        diamonds:Number(s.diamonds||0),
        isoClass:getIso(row,entry.id,s,isoById)
      };
    });
    const totalPower=entries.reduce((sum,item)=>sum+Number(item.stats.power||0),0);
    return {name:String(row.player||"Joueur"),alliance:String(row.alliance||""),source:source,count:entries.length,totalPower:totalPower,stats:stats,top:entries.slice(0,8).map(item=>item.id)};
  }

  function selectedRoster() {
    const index=Number($("playerSelect").value);
    return Number.isInteger(index)?rosterRows[index]||null:null;
  }

  function normalizeTeamLabel(value) {
    return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr");
  }

  function bestRosterTeam(profile,predicate) {
    const stats=profile&&profile.stats||{};
    const candidates=teams.filter(team=>Array.isArray(team.characters)&&predicate(team)).map(team=>{
      const characters=team.characters.slice(0,5);
      const available=characters.filter(id=>stats[id]&&Number(stats[id].power||0)>0);
      const totalPower=available.reduce((sum,id)=>sum+Number(stats[id].power||0),0);
      return {team:team,characters:characters,available:available,totalPower:totalPower};
    }).filter(candidate=>candidate.available.length>=3);
    candidates.sort((a,b)=>b.available.length-a.available.length||b.totalPower-a.totalPower||String(a.team.team||"").localeCompare(String(b.team.team||""),"fr"));
    return candidates[0]||null;
  }

  function buildAutoProfileGroups(profile) {
    const groups=[{
      id:"g1",
      label:"TOP PUISSANCE",
      note:"Vos personnages les plus puissants.",
      slots:(profile.top||[]).slice(0,5)
    }];
    const modeOf=team=>normalizeTeamLabel(team.mode);
    const roleOf=team=>normalizeTeamLabel(team.warRole||team.role||"");
    const recommendations=[
      {label:"RAID",matches:team=>modeOf(team).includes("raid")},
      {label:"GUERRE · ATTAQUE",matches:team=>modeOf(team).includes("guerre")&&roleOf(team).includes("attaque")},
      {label:"GUERRE · DÉFENSE",matches:team=>modeOf(team).includes("guerre")&&roleOf(team).includes("defense")}
    ];
    recommendations.forEach(item=>{
      const choice=bestRosterTeam(profile,item.matches);
      if(!choice) return;
      const slots=choice.characters.map(id=>choice.available.includes(id)?id:null);
      const teamName=String(choice.team.team||item.label);
      const power=compactPower(choice.totalPower);
      groups.push({
        id:"g"+(groups.length+1),
        label:teamName,
        note:item.label+" · "+choice.available.length+"/"+choice.characters.length+" personnages présents · "+power+" puissance du roster",
        slots:slots
      });
    });
    return groups;
  }

  function themeForAlliance(allianceName) {
    const target=normalizeTeamLabel(allianceName);
    if(!target) return "cosmic";
    const match=alliances.find(item=>{
      if(item.group!=="losp"||!THEMES[item.key]) return false;
      const name=normalizeTeamLabel(item.name);
      return name&&(target.includes(name)||name.includes(target));
    });
    return match?match.key:"cosmic";
  }

  function usePlayerRoster(makeCard) {
    const row=selectedRoster();
    if(!row) return toast("Sélectionnez un joueur dans le roster chargé.");
    const profile=rowToProfile(row,rosterSource);
    if(makeCard) {
      doc=newDocument("profile");
      doc.id="studio-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
      doc.title=profile.name;
      doc.subtitle=(profile.alliance?profile.alliance+" · ":"")+"CARTE DE JOUEUR";
      doc.note="Roster chargé · équipes affichées comme recommandations du référentiel MSF";
      doc.theme=themeForAlliance(profile.alliance);
      doc.profileStats=profile;
      doc.showPower=true;
      doc.groups=buildAutoProfileGroups(profile);
      doc.compositionType="Données réelles du roster · recommandations du référentiel MSF";
      selectedGroupId=doc.groups[0].id;
      selectedSlot=null;
      undoStack.length=0;redoStack.length=0;
      openPanel("design");
      renderAll();saveSoon();
      toast("Carte créée · roster et équipes conseillées");
      return;
    }
    const group=currentGroup();
    if(!group) return;
    mutate(current=>{
      const target=current.groups.find(item=>item.id===group.id);
      target.slots=profile.top.slice(0,5);
      current.profileStats=profile;
      current.compositionType="Sélection automatique par puissance · proposition";
      current.showPower=true;
    });
    renderPlayerSummary(profile);
    toast("Top puissance placé · proposition automatique");
  }

  function useAllianceRoster() {
    if(!rosterRows.length)return toast("Chargez d’abord un roster d’alliance.");
    const profiles=rosterRows.map(row=>rowToProfile(row,rosterSource));
    const aggregate={stats:{},count:profiles.length,totalPower:0,top:[]};
    profiles.forEach(profile=>{
      aggregate.totalPower+=Number(profile.totalPower||0);
      Object.entries(profile.stats||{}).forEach(([id,stats])=>{
        if(!aggregate.stats[id])aggregate.stats[id]={power:0,level:0,gear:0,isoMax:0,yellowStars:0,redStars:0,diamonds:0,isoClass:""};
        aggregate.stats[id].power+=Number(stats.power||0);
      });
    });
    aggregate.top=Object.entries(aggregate.stats).sort((a,b)=>b[1].power-a[1].power).slice(0,8).map(([id])=>id);
    const allianceName=(rosterRows.find(row=>row.alliance&&String(row.alliance).trim())||{}).alliance||$("allianceSelect").selectedOptions[0]?.textContent||"Alliance";
    const topPlayers=profiles.slice().sort((a,b)=>b.totalPower-a.totalPower).slice(0,3).map((profile,index)=>(index+1)+". "+profile.name+" · "+compactPower(profile.totalPower)).join(" / ");
    const modeOf=team=>normalizeTeamLabel(team.mode),roleOf=team=>normalizeTeamLabel(team.warRole||team.role||"");
    const recommendations=[
      {label:"RAID",matches:team=>modeOf(team).includes("raid")},
      {label:"GUERRE · ATTAQUE",matches:team=>modeOf(team).includes("guerre")&&roleOf(team).includes("attaque")},
      {label:"GUERRE · DÉFENSE",matches:team=>modeOf(team).includes("guerre")&&roleOf(team).includes("defense")}
    ];
    const groups=[{
      id:"g1",label:"HÉROS LES PLUS PUISSANTS",
      note:"Puissance cumulée par personnage sur l’ensemble des rosters.",
      slots:aggregate.top.slice(0,5),floorNumber:1,power:"",restriction:"",altEnabled:false,altSlots:[null,null,null,null,null]
    }];
    recommendations.forEach(item=>{
      const choice=bestRosterTeam(aggregate,item.matches);if(!choice)return;
      const covered=profiles.filter(profile=>choice.characters.some(id=>profile.stats[id]&&profile.stats[id].power>0)).length;
      groups.push({
        id:"g"+(groups.length+1),label:choice.team.team||item.label,
        note:item.label+" · présence dans "+covered+"/"+profiles.length+" rosters · puissance cumulée "+compactPower(choice.totalPower),
        slots:choice.characters.slice(0,5),floorNumber:groups.length+1,power:"",restriction:"",
        altEnabled:false,altSlots:[null,null,null,null,null]
      });
    });
    doc=newDocument("alliance");
    doc.title=allianceName.toLocaleUpperCase("fr")+" · ROSTER";
    doc.subtitle="PUISSANCE COLLECTIVE · "+profiles.length+" JOUEURS";
    doc.note="TOP ROSTERS · "+topPlayers;
    doc.theme=themeForAlliance(allianceName);
    doc.profileStats={kind:"alliance",name:allianceName,alliance:allianceName,source:rosterSource,count:profiles.length,totalPower:aggregate.totalPower,stats:aggregate.stats,top:aggregate.top};
    doc.showPower=true;doc.groups=groups;
    doc.compositionType="Analyse collective locale · puissance agrégée et propositions du référentiel MSF";
    selectedGroupId=doc.groups[0].id;selectedSlot=null;undoStack.length=0;redoStack.length=0;
    openPanel("design");renderAll();saveSoon();
    toast("Carte collective créée · "+profiles.length+" rosters analysés sur cet appareil");
  }

  function renderPlayerSummary(profile) {
    $("playerSummary").hidden=false;
    $("playerSummary").innerHTML='<strong>'+escapeText(profile.name)+'</strong><br>'+escapeText(profile.alliance||"Alliance non renseignée")+' · '+profile.count+' personnages<br>Puissance cumulée : '+escapeText(compactPower(profile.totalPower)||"—")+'<br><span style="color:#9bcfb2">Suggestion calculée localement. Elle ne décrit pas une équipe réellement utilisée.</span>';
  }

  function installRosterRows(rows,source,allianceName) {
    rosterRows=rows.filter(row=>row && typeof row.player==="string" && row.chars && typeof row.chars==="object");
    rosterSource=source;
    const player=$("playerSelect");
    player.disabled=!rosterRows.length;
    $("generatePlayerCardButton").disabled=!rosterRows.length;
    $("fillRosterButton").disabled=!rosterRows.length;
    $("generateAllianceCardButton").disabled=!rosterRows.length;
    player.innerHTML=rosterRows.length?'<option value="">Choisir un joueur · '+rosterRows.length+' profils</option>'+rosterRows.map((row,index)=>'<option value="'+index+'">'+escapeText(row.player)+(row.alliance?" · "+escapeText(row.alliance):"")+'</option>').join(""):'<option value="">Aucun joueur trouvé</option>';
    if(rosterRows.length===1) player.value="0";
    $("rosterMessage").textContent=rosterRows.length?rosterRows.length+" profils chargés · "+allianceName+" · données consultées uniquement dans ce navigateur.": "Aucun profil exploitable dans ce fichier.";
    $("playerSummary").hidden=true;
  }

  async function loadAllianceRoster() {
    const key=$("allianceSelect").value;
    if(!key) return toast("Choisissez une alliance.");
    const button=$("loadRosterButton");
    button.disabled=true;button.textContent="Chargement du roster…";
    $("rosterMessage").textContent="Lecture de la dernière collecte disponible…";
    try {
      const rows=await loadJson("rosters_"+key+".json");
      if(!Array.isArray(rows)) throw new Error("Le roster reçu n’est pas une liste.");
      const alliance=alliances.find(item=>item.key===key);
      installRosterRows(rows,"Collecte LoSP",alliance?alliance.name:key);
    } catch(error) {
      $("rosterMessage").textContent="Roster indisponible : "+String(error.message||error);
      toast("Impossible de charger cette collecte.");
    } finally {
      button.disabled=false;button.innerHTML='Charger le roster de l’alliance <span>→</span>';
    }
  }

  function importRosterFile(file) {
    if(!file) return;
    const reader=new FileReader();
    reader.onload=()=>{
      try {
        const data=JSON.parse(String(reader.result||""));
        const rows=Array.isArray(data)?data:(Array.isArray(data.rosters)?data.rosters:[data]);
        installRosterRows(rows,"Import local",file.name);
      } catch(_) {
        $("rosterMessage").textContent="Ce fichier JSON ne contient pas un roster reconnu.";
        toast("Le fichier JSON n’a pas pu être lu.");
      }
    };
    reader.onerror=()=>toast("Lecture du fichier impossible.");
    reader.readAsText(file);
  }

  function blobToDataUri(blob) {
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result||""));
      reader.onerror=()=>reject(new Error("Lecture image impossible."));
      reader.readAsDataURL(blob);
    });
  }

  async function embeddedPortrait(id) {
    if(imageDataCache.has(id)) return imageDataCache.get(id);
    const character=characterById.get(id);
    const source=character&&safePortrait(character);
    if(!source) throw new Error("Portrait indisponible.");
    const promise=fetch(source,{mode:"cors",cache:"force-cache"}).then(response=>{
      if(!response.ok) throw new Error("Portrait HTTP "+response.status);
      return response.blob();
    }).then(blobToDataUri).catch(error=>{imageDataCache.delete(id);throw error;});
    imageDataCache.set(id,promise);
    return promise;
  }

  async function embeddedLogo() {
    if(logoDataCache) return logoDataCache;
    logoDataCache=fetch(LOGO_SRC,{mode:"cors",cache:"force-cache"}).then(response=>{
      if(!response.ok) throw new Error("Logo HTTP "+response.status);
      return response.blob();
    }).then(blobToDataUri).catch(error=>{logoDataCache=null;throw error;});
    return logoDataCache;
  }

  async function exportSvgMarkup() {
    const rendered=artboardMarkup(),holder=document.createElement("div");
    holder.innerHTML=rendered.markup;
    const svg=holder.querySelector("svg");
    Array.from(svg.querySelectorAll("[data-editor-only],[data-empty-slot='true']")).forEach(node=>node.remove());
    const images=Array.from(svg.querySelectorAll("image[data-character]"));
    await Promise.all(images.map(async image=>{
      const data=await embeddedPortrait(image.getAttribute("data-character"));
      image.setAttribute("href",data);
    }));
    const logo=svg.querySelector("image[data-losp-logo]");
    if(logo)logo.setAttribute("href",await embeddedLogo());
    return new XMLSerializer().serializeToString(svg);
  }
  function filename(ext) {
    const value=(doc.title||"losp-studio").toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,55);
    return (value||"infographie-losp")+"."+ext;
  }

  function downloadBlob(blob,name) {
    const link=document.createElement("a");
    const url=URL.createObjectURL(blob);
    link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
  }

  async function exportVector() {
    try {
      $("canvasStatus").textContent="Préparation du fichier vectoriel…";
      const markup=await exportSvgMarkup();
      downloadBlob(new Blob([markup],{type:"image/svg+xml;charset=utf-8"}),filename("svg"));
      $("canvasStatus").textContent="SVG exporté";
      toast("Infographie SVG exportée.");
    } catch(error) {
      $("canvasStatus").textContent="Export interrompu";
      toast("Un portrait n’a pas pu être intégré. Vérifiez la connexion puis réessayez.");
    }
  }

  async function rasterBlob(format) {
    const markup=await exportSvgMarkup();
    const blob=new Blob([markup],{type:"image/svg+xml;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const image=new Image();
    const scale=Number($("exportScaleSelect").value||2);
    const dim=getDimensions();
    const factor=(dim.w*dim.h*scale*scale>26000000)?2:scale;
    return new Promise((resolve,reject)=>{
      image.onload=()=>{
        try {
          const canvas=document.createElement("canvas");
          canvas.width=dim.w*factor;canvas.height=dim.h*factor;
          const ctx=canvas.getContext("2d",{alpha:false});
          ctx.fillStyle=getTheme().bg;ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(image,0,0,canvas.width,canvas.height);
          canvas.toBlob(result=>{
            URL.revokeObjectURL(url);
            if(result) resolve(result); else reject(new Error("Export image impossible."));
          },format==="jpg"?"image/jpeg":"image/png",format==="jpg" ? .93 : undefined);
        } catch(error) {URL.revokeObjectURL(url);reject(error);}
      };
      image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Rendu SVG impossible."));};
      image.src=url;
    });
  }

  async function exportRaster(format,share) {
    try {
      $("canvasStatus").textContent="Rendu haute résolution…";
      const blob=await rasterBlob(format);
      const ext=format==="jpg"?"jpg":"png";
      const name=filename(ext);
      if(share && navigator.share) {
        try {
          const file=new File([blob],name,{type:blob.type});
          if(!navigator.canShare || navigator.canShare({files:[file]})) {
            await navigator.share({files:[file],title:doc.title||"Infographie LoSP"});
            $("canvasStatus").textContent="Image partagée";
            return;
          }
        } catch(error) {
          if(error && error.name==="AbortError") return;
        }
      }
      downloadBlob(blob,name);
      $("canvasStatus").textContent="Image exportée";
      toast(format==="jpg"?"Image JPEG exportée.":"Image PNG haute résolution exportée.");
    } catch(error) {
      $("canvasStatus").textContent="Export interrompu";
      toast("Le rendu image a échoué. Exportez en SVG ou vérifiez les portraits.");
    }
  }

  function exportProjectFile() {
    downloadBlob(new Blob([JSON.stringify(doc,null,2)],{type:"application/json;charset=utf-8"}),filename("lospstudio.json"));
    toast("Projet rééditable exporté.");
  }

  function sanitizeImportedProject(raw) {
    if (!raw || typeof raw !== "object" || raw.version !== 1 || !TEMPLATES.some(item=>item.id===raw.template)) throw new Error("Format projet invalide.");
    if (!Array.isArray(raw.groups) || raw.groups.length < 1 || raw.groups.length > 60) throw new Error("Structure de projet invalide.");
    if (raw.template === "counter" && raw.groups.length !== 2) throw new Error("Un War Counter doit conserver deux sections.");
    const text=(value,max)=>typeof value==="string"?value.slice(0,max):"";
    const number=(value,fallback=0,max=1000000000)=>{
      const parsed=Number(value);
      return Number.isFinite(parsed)?Math.min(max,Math.max(0,parsed)):fallback;
    };
    const safeCharacterId=value=>typeof value==="string"&&/^[A-Za-z0-9_.-]{1,140}$/.test(value)?value:null;
    const result=newDocument(raw.template);
    result.id=typeof raw.id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(raw.id)?raw.id:result.id;
    result.title=text(raw.title,70);
    result.subtitle=text(raw.subtitle,100);
    result.note=text(raw.note,220);
    const safeImage=value=>typeof value==="string"&&value.length<=1300000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)?value:"";
    result.backgroundImage=safeImage(raw.backgroundImage);
    result.bannerImage=safeImage(raw.bannerImage);
    result.artElements=(Array.isArray(raw.artElements)?raw.artElements:[]).slice(0,2).map((value,index)=>{
      const item=value&&typeof value==="object"?value:{},src=safeImage(item.src),characterId=safeCharacterId(item.characterId);
      const legacyAnchor=item.anchor==="banner-left"?"banner-left":"banner-right";
      const sizeRaw=Number(item.size)||240,sizePercent=sizeRaw>44?Math.round(sizeRaw/10.8):sizeRaw;
      return {
        id:"art-"+(index+1),src:src,characterId:characterId,
        label:text(item.label,60)||(characterId?(characterById.get(characterId)?.nameKey||characterId):"Élément "+(index+1)),
        x:Math.min(100,Math.max(0,number(item.x,legacyAnchor==="banner-left"?14:86,100))),
        y:Math.min(100,Math.max(0,number(item.y,16,100))),
        size:Math.min(44,Math.max(8,number(sizePercent,24,44)||24)),
        opacity:Math.min(1,Math.max(.25,Number(item.opacity)||.82)),
        fit:characterId?"contain":item.fit==="cover"?"cover":"contain"
      };
    }).filter(item=>item.src||item.characterId);
    result.theme=THEMES[raw.theme]?raw.theme:"night";
    result.backgroundStyle=["cosmic","energy","tactical","comic"].includes(raw.backgroundStyle)?raw.backgroundStyle:"cosmic";
    result.bannerStyle=["hero","comic","minimal"].includes(raw.bannerStyle)?raw.bannerStyle:"hero";
    result.frameStyle=["neon","steel","comic"].includes(raw.frameStyle)?raw.frameStyle:"neon";
    result.format=FORMAT_SIZES[raw.format]?raw.format:result.format;
    const allowedFonts=["Inter, Arial, sans-serif","Avenir Next, Arial, sans-serif","Georgia, serif","Trebuchet MS, Arial, sans-serif","Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif"];
    result.font=allowedFonts.includes(raw.font)?raw.font:result.font;
    result.align=raw.align==="center"?"center":"left";
    result.spacing=["compact","normal","airy"].includes(raw.spacing)?raw.spacing:"normal";
    result.titleSize=Math.min(76,Math.max(36,number(raw.titleSize,54,76)||54));
    result.themeOverride=null;
    if(raw.themeOverride&&typeof raw.themeOverride==="object"&&!Array.isArray(raw.themeOverride)) {
      const colors={};
      ["bg","accent"].forEach(key=>{
        const color=raw.themeOverride[key];
        if(typeof color==="string"&&/^#[0-9a-f]{6}$/i.test(color)) colors[key]=color;
      });
      if(Object.keys(colors).length) result.themeOverride=colors;
    }
    result.showPower=!!raw.showPower;
    result.showStars=!!raw.showStars;
    result.showIso=!!raw.showIso;
    result.showNames=raw.showNames!==false;
    result.showFloorPower=raw.showFloorPower!==false;
    result.showFloorRestrictions=raw.showFloorRestrictions!==false;
    result.showFloorNotes=raw.showFloorNotes!==false;
    result.towerWeek=raw.towerWeek?text(String(raw.towerWeek),20):"";
    result.towerStartFloor=Math.min(999,Math.max(1,number(raw.towerStartFloor,1,999)||1));
    result.towerDifficulty=text(raw.towerDifficulty,40);
    result.showSubtitle=raw.showSubtitle!==false;
    result.showNote=raw.showNote!==false;
    result.showAnnotations=raw.showAnnotations!==false;
    result.compositionType=text(raw.compositionType,120)||"Création personnalisée";
    result.groups=raw.groups.map((group,index)=>{
      const item=group&&typeof group==="object"?group:{};
      const slots=Array.isArray(item.slots)?item.slots:[],altSlots=Array.isArray(item.altSlots)?item.altSlots:[];
      return {
        id:"g"+(index+1),label:text(item.label,48)||(raw.template==="tower"?"Étage "+(index+1):"Section "+(index+1)),
        floorNumber:number(item.floorNumber,index+1,999)||index+1,note:text(item.note,100),
        power:String(number(item.power,0,1000000000)||""),restriction:text(item.restriction,64),altEnabled:!!item.altEnabled,
        slots:Array.from({length:5},(_,slotIndex)=>safeCharacterId(slots[slotIndex])),
        altSlots:Array.from({length:5},(_,slotIndex)=>safeCharacterId(altSlots[slotIndex]))
      };
    });
    if(raw.profileStats&&typeof raw.profileStats==="object"&&!Array.isArray(raw.profileStats)) {
      const profile=raw.profileStats;
      const stats={};
      const entries=profile.stats&&typeof profile.stats==="object"&&!Array.isArray(profile.stats)?Object.entries(profile.stats).slice(0,600):[];
      entries.forEach(([id,value])=>{
        const safeId=safeCharacterId(id);
        if(!safeId||!value||typeof value!=="object"||Array.isArray(value)) return;
        stats[safeId]={
          power:number(value.power,0),level:number(value.level,0,100),gear:number(value.gear,0,30),
          isoMax:number(value.isoMax,0,20),yellowStars:number(value.yellowStars,0,7),redStars:number(value.redStars,0,7),
          diamonds:number(value.diamonds,0,3),isoClass:text(value.isoClass,32)
        };
      });
      result.profileStats={
        kind:profile.kind==="alliance"?"alliance":"player",
        name:text(profile.name,80)||"Joueur",
        alliance:text(profile.alliance,80),
        source:text(profile.source,120),
        count:number(profile.count,0,600),
        totalPower:number(profile.totalPower,0,1000000000000),
        stats:stats,
        top:Array.isArray(profile.top)?profile.top.slice(0,8).map(safeCharacterId).filter(Boolean):[]
      };
    }
    return result;
  }

  function importProjectFile(file) {
    if(!file) return;
    const reader=new FileReader();
    reader.onload=()=>{
      try {
        const next=sanitizeImportedProject(JSON.parse(String(reader.result||"")));
        doc=next;selectedSlot=null;selectedGroupId=doc.groups[0]&&doc.groups[0].id||"";
        undoStack.length=0;redoStack.length=0;saveProject();renderAll();openPanel("design");
        toast("Projet rééditable ouvert.");
      } catch(_) {toast("Ce fichier n’est pas un projet LoSP Studio valide.");}
    };
    reader.readAsText(file);
  }

  function duplicateProject(id) {
    const source=readProjects().find(item=>item.id===id);
    if(!source) return;
    doc=clone(source);doc.id="studio-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);doc.title=(doc.title||"Infographie")+" — copie";
    undoStack.length=0;redoStack.length=0;selectedSlot=null;selectedGroupId=doc.groups[0]&&doc.groups[0].id||"";
    saveProject();renderAll();openPanel("design");toast("Copie prête à modifier.");
  }

  function deleteProject(id) {
    const list=readProjects().filter(item=>item.id!==id);
    try {localStorage.setItem(STORAGE_KEY,JSON.stringify(list));} catch(_){}
    renderProjects();
    toast("Création supprimée de cet appareil.");
  }

  function initSelects() {
    $("allianceSelect").innerHTML=alliances.filter(item=>item.group==="losp").map(item=>'<option value="'+escapeText(item.key)+'">'+escapeText(item.emoji||"")+" "+escapeText(item.name)+'</option>').join("");
  }

  async function initData() {
    try {
      const loaded=await Promise.all([loadJson("msf-characters.json"),loadJson("teams.json"),loadJson("alliances.json")]);
      characters=loaded[0].filter(item=>item&&item.player_Character!==false&&item.id);
      buildCharacterIndexes(characters);
      teams=loaded[1].filter(item=>item&&Array.isArray(item.characters));
      alliances=loaded[2].filter(item=>item&&item.key);
      buildTeams();initSelects();
      try {
        const [traitData,definitionData]=await Promise.all([loadJson("dd-character-traits.json"),loadJson("dd-official-traits.json")]);
        buildTraits(traitData,definitionData);
      } catch(_) {traits=[];traitNameById=new Map();traitsByCharacter=new Map();}
      $("canvasStatus").textContent=characters.length+" personnages disponibles";
    } catch(error) {
      $("canvasStatus").textContent="Catalogue indisponible";
      $("rosterMessage").textContent="Les sources MSF partagées n’ont pas pu être chargées.";
      toast("Chargement des données MSF impossible.");
    }
  }
  let inlinePickerState=null;
  function findInlineAnchor() {
    if(!inlinePickerState)return null;
    if(inlinePickerState.kind==="team")return Array.from($("artboard").querySelectorAll("[data-team-picker]")).find(node=>node.getAttribute("data-team-picker")===inlinePickerState.groupId&&node.getAttribute("data-team-track")===inlinePickerState.track)||null;
    return Array.from($("artboard").querySelectorAll("[data-group][data-slot]")).find(node=>node.getAttribute("data-group")===inlinePickerState.groupId&&Number(node.getAttribute("data-slot"))===inlinePickerState.index&&(node.getAttribute("data-track")||"primary")===inlinePickerState.track)||null;
  }
  function positionInlinePicker() {
    if(!inlinePickerState||$("inlinePicker").hidden)return;
    const anchor=findInlineAnchor();if(!anchor)return;
    const rect=anchor.getBoundingClientRect(),popup=$("inlinePicker"),width=Math.min(320,window.innerWidth-20);
    const left=Math.max(10,Math.min(window.innerWidth-width-10,rect.left+rect.width/2-width/2));
    const estimated=popup.offsetHeight||280;
    const top=rect.bottom+8+estimated<window.innerHeight?rect.bottom+8:Math.max(10,rect.top-estimated-8);
    popup.style.left=left+"px";popup.style.top=top+"px";popup.style.width=width+"px";
  }
  function openInlinePicker(kind,details) {
    inlinePickerState=kind==="team"?{kind,groupId:details.groupId,track:details.track||"primary"}:{kind,groupId:details.groupId,index:details.index,track:details.track||"primary"};
    $("inlinePicker").hidden=false;
    $("inlinePickerSearch").value="";
    $("inlinePickerTitle").textContent=kind==="team"?"Choisir une équipe":"Choisir un personnage";
    $("inlinePickerActions").hidden=kind==="team";
    renderInlinePickerResults();positionInlinePicker();
    requestAnimationFrame(()=>{$("inlinePickerSearch").focus({preventScroll:true});positionInlinePicker();});
  }
  function closeInlinePicker() {
    inlinePickerState=null;
    const picker=$("inlinePicker");if(!picker)return;
    picker.hidden=true;picker.style.left="";picker.style.top="";picker.style.width="";
  }
  function setTowerCount(value) {
    if(doc.template!=="tower")return;
    const count=Math.max(1,Math.min(60,Number(value)||1)),before=clone(doc);
    while(doc.groups.length>count)doc.groups.pop();
    while(doc.groups.length<count){
      const last=doc.groups[doc.groups.length-1],floor=(Number(last&&last.floorNumber)||0)+1;
      doc.groups.push({id:"g"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,5),label:"Étage "+floor,floorNumber:floor,note:"",power:"",restriction:"",altEnabled:false,slots:[null,null,null,null,null],altSlots:[null,null,null,null,null]});
    }
    doc.towerFloorCount=count;
    if(!doc.groups.some(group=>group.id===selectedGroupId))selectedGroupId=doc.groups[0].id;
    recordBefore(before);saveSoon();renderAll();
  }
  function setTowerStartFloor(value) {
    if(doc.template!=="tower")return;
    const first=Math.max(1,Math.min(999,Number(value)||1)),before=clone(doc);
    doc.towerStartFloor=first;
    doc.groups.forEach((group,index)=>{
      const previous=Number(group.floorNumber)||index+1;
      if(/^Étage\s+\d+$/i.test(group.label||""))group.label="Étage "+(first+index);
      group.floorNumber=first+index;
      if(previous===first+index)group.floorNumber=previous;
    });
    recordBefore(before);saveSoon();renderAll();
  }
  function setTowerWeek(value) {
    if(doc.template!=="tower")return;
    const week=String(value||"").trim(),before=clone(doc);
    doc.towerWeek=week.slice(0,20);
    if(doc.towerWeek){
      const parsedWeek=Math.max(1,Math.min(52,Number((doc.towerWeek.match(/\d+/)||[])[0])||1));
      const first=(parsedWeek-1)*5+1;doc.towerStartFloor=first;
      doc.groups.forEach((group,index)=>{group.floorNumber=first+index;if(/^Étage\s+\d+$/i.test(group.label||""))group.label="Étage "+(first+index);});
    }
    recordBefore(before);saveSoon();renderAll();
  }
  function bindInput(id, key, transform) {
    const node=$(id);
    node.addEventListener("focus",startFieldEdit);
    node.addEventListener("input",()=>{
      doc[key]=transform?transform(node.value):node.value;
      if(key==="title") $("workspaceTitle").textContent=templateById(doc.template).name;
      renderArtboard();saveSoon();
    });
    node.addEventListener("change",finishFieldEdit);
    node.addEventListener("blur",()=>{if(editingSnapshot) finishFieldEdit();});
  }

  function slotTargetAt(x,y) {
    const node=document.elementFromPoint(x,y);
    return node&&node.closest?node.closest("#artboard [data-group][data-slot]"):null;
  }
  function clearSlotDragVisuals() {
    document.querySelectorAll("#artboard .drag-source,#artboard .drag-target").forEach(node=>node.classList.remove("drag-source","drag-target"));
    $("canvas-scroll").classList.remove("dragging-character");
  }
  function beginSlotPointer(event) {
    if(event.button!==undefined&&event.button!==0)return;
    const target=event.target.closest&&event.target.closest("[data-group][data-slot]");
    if(!target)return;
    const slot={groupId:target.getAttribute("data-group"),index:Number(target.getAttribute("data-slot")),track:target.getAttribute("data-track")==="alternate"?"alternate":"primary"};
    const group=groupById(slot.groupId),slots=group?(slot.track==="alternate"?group.altSlots:group.slots):[];
    if(!group||!Array.isArray(slots))return;
    if(dragState&&event.pointerType==="touch"){cancelSlotPointer();return;}
    dragState={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,slot:slot,occupied:!!slots[slot.index],active:false,cancelled:false,targetIndex:slot.index,targetElement:target};
    clearTimeout(dragTimer);
    dragTimer=setTimeout(()=>{
      if(!dragState||dragState.pointerId!==event.pointerId||!dragState.occupied||dragState.cancelled)return;
      dragState.active=true;
      dragState.targetElement.classList.add("drag-source");
      $("canvas-scroll").classList.add("dragging-character");
      try{dragState.targetElement.setPointerCapture(event.pointerId);}catch(_){}
    },360);
  }
  function moveSlotPointer(event) {
    if(artDragState&&artDragState.pointerId===event.pointerId){moveArtPointer(event);return;}
    if(!dragState||dragState.pointerId!==event.pointerId)return;
    const dx=event.clientX-dragState.startX,dy=event.clientY-dragState.startY;
    if(!dragState.active&&Math.hypot(dx,dy)>13){clearTimeout(dragTimer);dragState.cancelled=true;return;}
    if(!dragState.active)return;
    if(Math.abs(dy)>24&&Math.abs(dy)>Math.abs(dx)*1.25){cancelSlotPointer();return;}
    event.preventDefault();
    const target=slotTargetAt(event.clientX,event.clientY);
    document.querySelectorAll("#artboard .drag-target").forEach(node=>node.classList.remove("drag-target"));
    if(!target||target.getAttribute("data-group")!==dragState.slot.groupId||target.getAttribute("data-track")!==dragState.slot.track){dragState.targetIndex=null;return;}
    dragState.targetIndex=Number(target.getAttribute("data-slot"));
    dragState.targetElement=target;
    if(dragState.targetIndex!==dragState.slot.index)target.classList.add("drag-target");
  }
  function endSlotPointer(event) {
    if(artDragState&&artDragState.pointerId===event.pointerId){endArtPointer(event);return;}
    if(!dragState||dragState.pointerId!==event.pointerId)return;
    clearTimeout(dragTimer);
    const state=dragState;
    dragState=null;
    lastPointerHandledAt=Date.now();
    clearSlotDragVisuals();
    if(state.cancelled)return;
    if(state.active){
      const finalTarget=slotTargetAt(event.clientX,event.clientY);
      if(finalTarget&&finalTarget.getAttribute("data-group")===state.slot.groupId&&finalTarget.getAttribute("data-track")===state.slot.track)state.targetIndex=Number(finalTarget.getAttribute("data-slot"));
      if(state.targetIndex===null||state.targetIndex===state.slot.index)return;
      const group=groupById(state.slot.groupId),slots=group?(state.slot.track==="alternate"?group.altSlots:group.slots):null;
      if(!Array.isArray(slots)||state.slot.index<0||state.slot.index>=slots.length)return;
      const before=clone(doc),item=slots.splice(state.slot.index,1)[0];
      slots.splice(Math.max(0,Math.min(slots.length,state.targetIndex)),0,item);
      selectedSlot=null;closeInlinePicker();recordBefore(before);saveSoon();renderAll();toast("Ordre des personnages modifié · Annuler pour revenir");
      return;
    }
    selectSlot(state.slot.groupId,state.slot.index,state.slot.track);
  }
  function artPointerPosition(event) {
    const svg = $("artboard"), matrix = svg && svg.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX; point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse()), view = svg.viewBox.baseVal;
    return {x:Math.max(0,Math.min(100,local.x / view.width * 100)), y:Math.max(0,Math.min(100,local.y / view.height * 100))};
  }
  function activateArtPointer(state) {
    if (!artDragState || artDragState !== state || state.cancelled) return;
    state.active = true;
    $("canvas-scroll").classList.add("dragging-art");
    try { $("artboard").setPointerCapture(state.pointerId); } catch (_) {}
    renderArtboard();
  }
  function beginArtPointer(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.target.closest && event.target.closest("[data-art-element]");
    if (!target || target.hasAttribute("data-art-character")) return;
    const item = (doc.artElements || []).find(element => element.id === target.getAttribute("data-art-element"));
    if (!item) return;
    if (artDragState) cancelArtPointer();
    const state = {pointerId:event.pointerId, id:item.id, startX:event.clientX, startY:event.clientY, before:clone(doc), active:event.pointerType !== "touch", cancelled:false};
    artDragState = state;
    clearTimeout(artDragTimer);
    if (state.active) activateArtPointer(state);
    else artDragTimer = setTimeout(() => activateArtPointer(state), 360);
  }
  function moveArtPointer(event) {
    const state = artDragState;
    if (!state || state.pointerId !== event.pointerId) return;
    if (!state.active) {
      if (Math.hypot(event.clientX-state.startX, event.clientY-state.startY) > 13) {clearTimeout(artDragTimer);state.cancelled=true;}
      return;
    }
    event.preventDefault();
    const position = artPointerPosition(event), item = (doc.artElements || []).find(element => element.id === state.id);
    if (!position || !item) return;
    item.x = position.x; item.y = position.y;
    renderArtboard();
  }
  function endArtPointer(event) {
    const state = artDragState;
    if (!state || state.pointerId !== event.pointerId) return;
    clearTimeout(artDragTimer); artDragState = null;
    $("canvas-scroll").classList.remove("dragging-art");
    if (state.cancelled || !state.active) return;
    const position = artPointerPosition(event), item = (doc.artElements || []).find(element => element.id === state.id);
    if (position && item) {item.x = position.x; item.y = position.y;}
    recordBefore(state.before); saveSoon(); renderAll();
    toast("Élément déplacé · Annuler pour revenir");
  }
  function cancelArtPointer(event) {
    if (event && artDragState && artDragState.pointerId !== event.pointerId) return;
    clearTimeout(artDragTimer);
    const state = artDragState; artDragState = null;
    $("canvas-scroll").classList.remove("dragging-art");
    if (state && state.active) {doc = state.before; renderAll();}
  }
  function cancelSlotPointer(event) {
    if(artDragState){cancelArtPointer(event);return;}
    if(event&&dragState&&dragState.pointerId!==event.pointerId)return;
    clearTimeout(dragTimer);
    const state=dragState;
    if(state&&state.active&&state.targetElement&&state.targetElement.hasPointerCapture){
      try{if(state.targetElement.hasPointerCapture(state.pointerId))state.targetElement.releasePointerCapture(state.pointerId);}catch(_){}
    }
    dragState=null;
    clearSlotDragVisuals();
  }
  async function compressLocalIllustration(file,maxDataLength=1300000) {
    if(!file||!/^image\/(?:png|jpeg|webp)$/i.test(file.type||""))throw new Error("Choisissez une image PNG, JPEG ou WebP.");
    if(file.size>25000000)throw new Error("L’image dépasse 25 Mo.");
    const source=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(new Error("Lecture de l’image impossible."));
      reader.readAsDataURL(file);
    });
    const image=await new Promise((resolve,reject)=>{
      const element=new Image();
      element.onload=()=>resolve(element);
      element.onerror=()=>reject(new Error("Format d’image non pris en charge."));
      element.src=source;
    });
    let scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    for(let attempt=0;attempt<7;attempt++){
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      const context=canvas.getContext("2d");
      if(!context)throw new Error("Compression d’image indisponible sur ce navigateur.");
      context.drawImage(image,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL(file.type==="image/jpeg"?"image/jpeg":"image/webp",Math.max(.5,.82-attempt*.05));
      if(data.length<=maxDataLength&&/^data:image\/(?:png|jpeg|webp);base64,/.test(data))return data;
      scale*=.78;
    }
    throw new Error("Image trop volumineuse après compression. Essayez une illustration plus légère.");
  }
  async function importIllustration(field,file,input) {
    if(!file)return;
    const targetDocumentId=doc.id;
    try{
      const data=await compressLocalIllustration(file);
      if(doc.id!==targetDocumentId){toast("Projet modifié avant la fin de l’import.");return;}
      const before=clone(doc);
      doc[field]=data;recordBefore(before);saveSoon();renderAll();
      saveImportedArt(data, file.name, field==="backgroundImage"?"background":"banner");
      toast(field==="backgroundImage"?"Fond importé et enregistré localement.":"Bannière importée et enregistrée localement.");
    }catch(error){toast(error&&error.message?error.message:"Import de l’illustration impossible.");}
    finally{if(input)input.value="";}
  }
  async function importArtElement(file,input) {
    if(!file)return;
    const targetDocumentId=doc.id;
    try{
      if((doc.artElements||[]).length>=2){toast("Cette création contient déjà deux éléments graphiques.");return;}
      const src=await compressLocalIllustration(file,450000);
      if(doc.id!==targetDocumentId){toast("Projet modifié avant la fin de l’import.");return;}
      const before=clone(doc),index=doc.artElements.length;
      doc.artElements.push({id:"art-"+Date.now().toString(36),src:src,characterId:"",label:String(file.name||"Élément graphique").slice(0,60),x:index===0?82:18,y:16,size:28,opacity:.88,fit:"contain"});
      recordBefore(before);saveSoon();renderAll();saveImportedArt(src,file.name,"element");toast("Élément ajouté à la composition.");
    }catch(error){toast(error&&error.message?error.message:"Import de l’élément impossible.");}
    finally{if(input)input.value="";}
  }
  function bindEvents() {
    $("undoButton").addEventListener("click",undo);
    $("redoButton").addEventListener("click",redo);
    $("backButton").addEventListener("click",()=>{if(window.history.length>1)window.history.back();else window.location.href="../home.html";});
    document.querySelectorAll("[data-design-focus]").forEach(button=>button.addEventListener("click",()=>focusDesignTarget(button.getAttribute("data-design-focus"))));
    $("chooseTemplateButton").addEventListener("click",openTemplateDialog);
    $("newDocumentButton").addEventListener("click",openTemplateDialog);
    $("newFromProjectsButton").addEventListener("click",openTemplateDialog);
    $("closeTemplateDialog").addEventListener("click",()=>$("templateDialog").close());
    $("closeExportDialog").addEventListener("click",()=>$("exportDialog").close());
    $("exportButton").addEventListener("click",()=>$("exportDialog").showModal());
    $("saveProjectButton").addEventListener("click",()=>{saveProject();toast("Création enregistrée sur cet appareil.");});
    $("projectsButton").addEventListener("click",()=>openPanel("projects"));
    $("closeInspectorButton").addEventListener("click",()=>{$("inspector").classList.remove("open");$("inspectorBackdrop").hidden=true;});
    $("inspectorBackdrop").addEventListener("click",()=>{$("inspector").classList.remove("open");$("inspectorBackdrop").hidden=true;});
    $("titleInput").addEventListener("focus",startFieldEdit);
    $("titleInput").addEventListener("input",()=>{doc.title=$("titleInput").value;renderArtboard();saveSoon();});
    $("titleInput").addEventListener("change",finishFieldEdit);
    $("titleInput").addEventListener("blur",()=>{if(editingSnapshot)finishFieldEdit();});
    bindInput("subtitleInput","subtitle");
    bindInput("noteInput","note");
    $("formatSelect").addEventListener("change",()=>mutate(current=>{current.format=$("formatSelect").value;}));
    $("fontSelect").addEventListener("change",()=>mutate(current=>{current.font=$("fontSelect").value;}));
    $("alignSelect").addEventListener("change",()=>mutate(current=>{current.align=$("alignSelect").value;}));
    $("titleSizeInput").addEventListener("focus",startFieldEdit);
    $("titleSizeInput").addEventListener("input",()=>{doc.titleSize=Number($("titleSizeInput").value);$("titleSizeValue").textContent=doc.titleSize+" px";renderArtboard();saveSoon();});
    $("titleSizeInput").addEventListener("change",finishFieldEdit);
    $("titleSizeInput").addEventListener("blur",()=>{if(editingSnapshot)finishFieldEdit();});
    $("spacingSelect").addEventListener("change",()=>mutate(current=>{current.spacing=$("spacingSelect").value;}));
    $("backgroundStyleSelect").addEventListener("change",()=>mutate(current=>{current.backgroundStyle=$("backgroundStyleSelect").value;}));
    $("bannerStyleSelect").addEventListener("change",()=>mutate(current=>{current.bannerStyle=$("bannerStyleSelect").value;}));
    $("frameStyleSelect").addEventListener("change",()=>mutate(current=>{current.frameStyle=$("frameStyleSelect").value;}));
    $("chooseBackgroundImageButton").addEventListener("click",()=>$("backgroundImageFile").click());
    $("chooseBannerImageButton").addEventListener("click",()=>$("bannerImageFile").click());
    $("clearBackgroundImageButton").addEventListener("click",()=>mutate(current=>{current.backgroundImage="";}));
    $("clearBannerImageButton").addEventListener("click",()=>mutate(current=>{current.bannerImage="";}));
    $("backgroundImageFile").addEventListener("change",event=>importIllustration("backgroundImage",event.target.files&&event.target.files[0],event.target));
    $("bannerImageFile").addEventListener("change",event=>importIllustration("bannerImage",event.target.files&&event.target.files[0],event.target));
    $("chooseArtElementButton").addEventListener("click",()=>$("artElementImageFile").click());
    $("artElementImageFile").addEventListener("change",event=>importArtElement(event.target.files&&event.target.files[0],event.target));
    $("magneticCatalogSearch").addEventListener("submit",event=>{
      event.preventDefault();
      openMagneticSearch($("magneticCatalogQuery").value,true);
    });
    $("magneticCatalogCategories").addEventListener("click",event=>{
      const link=event.target.closest("[data-magnetic-query]");if(!link)return;
      event.preventDefault();openMagneticSearch(link.getAttribute("data-magnetic-query")||"",true);
    });
    $("pinMagneticSearchButton").addEventListener("click",pinMagneticSearch);
    $("magneticSavedSearches").addEventListener("click",event=>{
      const remove=event.target.closest("[data-magnetic-remove]");
      if(remove){
        const query=remove.getAttribute("data-magnetic-remove")||"";
        const pinned=readMagneticList(MAGNETIC_SAVED_KEY,12).filter(item=>item.query!==query);
        try{localStorage.setItem(MAGNETIC_SAVED_KEY,JSON.stringify(pinned));}catch(_){}
        renderMagneticSearches();return;
      }
      const open=event.target.closest("[data-magnetic-open]");
      if(open)openMagneticSearch(open.getAttribute("data-magnetic-open")||"",true);
    });
    $("localArtItems").addEventListener("click",handleLocalArtAction);
    $("artElementEditor").addEventListener("focusin",event=>{
      if(event.target.matches("[data-art-x],[data-art-y],[data-art-size],[data-art-opacity],[data-art-fit]"))startFieldEdit();
    });
    $("artElementEditor").addEventListener("input",event=>{
      const id=event.target.getAttribute("data-art-x")||event.target.getAttribute("data-art-y")||event.target.getAttribute("data-art-size")||event.target.getAttribute("data-art-opacity")||event.target.getAttribute("data-art-fit");
      if(!id)return;
      const item=(doc.artElements||[]).find(element=>element.id===id);if(!item)return;
      if(event.target.hasAttribute("data-art-x"))item.x=Math.max(0,Math.min(100,Number(event.target.value)||0));
      if(event.target.hasAttribute("data-art-y"))item.y=Math.max(0,Math.min(100,Number(event.target.value)||0));
      if(event.target.hasAttribute("data-art-size"))item.size=Math.max(8,Math.min(44,Number(event.target.value)||24));
      if(event.target.hasAttribute("data-art-opacity"))item.opacity=Math.max(.25,Math.min(1,(Number(event.target.value)||82)/100));
      if(event.target.hasAttribute("data-art-fit")&&!item.characterId)item.fit=event.target.value==="cover"?"cover":"contain";
      renderArtboard();saveSoon();
    });
    $("artElementEditor").addEventListener("change",finishFieldEdit);
    $("artElementEditor").addEventListener("click",event=>{
      const move=event.target.closest("[data-art-layer-up],[data-art-layer-down]");
      if(move){
        const id=move.getAttribute("data-art-layer-up")||move.getAttribute("data-art-layer-down"),index=(doc.artElements||[]).findIndex(item=>item.id===id);
        const delta=move.hasAttribute("data-art-layer-up")?1:-1,target=index+delta;
        if(index<0||target<0||target>=doc.artElements.length)return;
        const before=clone(doc),items=doc.artElements,item=items[index];items[index]=items[target];items[target]=item;
        recordBefore(before);saveSoon();renderAll();return;
      }
      const button=event.target.closest("[data-art-delete]");if(!button)return;
      const before=clone(doc),id=button.getAttribute("data-art-delete");
      doc.artElements=(doc.artElements||[]).filter(item=>item.id!==id);
      recordBefore(before);saveSoon();renderAll();toast("Élément retiré.");
    });
    $("showPowerInput").addEventListener("change",()=>mutate(current=>{current.showPower=$("showPowerInput").checked;}));
    $("showStarsInput").addEventListener("change",()=>mutate(current=>{current.showStars=$("showStarsInput").checked;}));
    $("showIsoInput").addEventListener("change",()=>mutate(current=>{current.showIso=$("showIsoInput").checked;}));
    $("showSubtitleInput").addEventListener("change",()=>mutate(current=>{current.showSubtitle=$("showSubtitleInput").checked;}));
    $("showNoteInput").addEventListener("change",()=>mutate(current=>{current.showNote=$("showNoteInput").checked;}));
    $("themeGrid").addEventListener("click",event=>{
      const button=event.target.closest("[data-theme]");
      if(button) mutate(current=>{
        current.theme=button.getAttribute("data-theme");current.themeOverride=null;
        if(current.theme==="comic"){current.backgroundStyle="comic";current.bannerStyle="comic";current.frameStyle="comic";current.font="Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";}
      });
    });
    $("backgroundColorInput").addEventListener("focus",startFieldEdit);
    $("backgroundColorInput").addEventListener("input",()=>{doc.themeOverride=Object.assign({},getTheme(),{bg:$("backgroundColorInput").value});renderArtboard();saveSoon();});
    $("backgroundColorInput").addEventListener("change",finishFieldEdit);
    $("backgroundColorInput").addEventListener("blur",()=>{if(editingSnapshot)finishFieldEdit();});
    $("accentColorInput").addEventListener("focus",startFieldEdit);
    $("accentColorInput").addEventListener("input",()=>{doc.themeOverride=Object.assign({},getTheme(),{accent:$("accentColorInput").value});renderArtboard();saveSoon();});
    $("accentColorInput").addEventListener("change",finishFieldEdit);
    $("accentColorInput").addEventListener("blur",()=>{if(editingSnapshot)finishFieldEdit();});
    $("addGroupButton").addEventListener("click",()=>addGroup());
    $("groupEditor").addEventListener("focusin",event=>{
      if(event.target.matches("[data-group-label],[data-group-note],[data-group-floor-number],[data-group-power],[data-group-restriction],[data-group-alt]")) startFieldEdit();
    });
    $("groupEditor").addEventListener("input",event=>{
      const id=event.target.getAttribute("data-group-label")||event.target.getAttribute("data-group-note")||event.target.getAttribute("data-group-floor-number")||event.target.getAttribute("data-group-power")||event.target.getAttribute("data-group-restriction")||event.target.getAttribute("data-group-alt");
      if(!id)return;
      const group=groupById(id);if(!group)return;
      if(event.target.hasAttribute("data-group-label"))group.label=event.target.value;
      if(event.target.hasAttribute("data-group-note"))group.note=event.target.value;
      if(event.target.hasAttribute("data-group-floor-number")){group.floorNumber=Math.min(999,Math.max(1,Number(event.target.value)||1));if(/^Étage\s+\d+$/i.test(group.label||""))group.label="Étage "+group.floorNumber;if(doc.groups[0]===group)doc.towerStartFloor=group.floorNumber;}
      if(event.target.hasAttribute("data-group-power"))group.power=String(Math.min(1000000000,Math.max(0,Number(event.target.value)||0))||"");
      if(event.target.hasAttribute("data-group-restriction"))group.restriction=event.target.value;
      if(event.target.hasAttribute("data-group-alt"))group.altEnabled=event.target.checked;
      renderArtboard();saveSoon();
    });
    $("groupEditor").addEventListener("change",finishFieldEdit);
    $("groupEditor").addEventListener("click",event=>{
      const move=event.target.closest("[data-group-move]");
      const copy=event.target.closest("[data-group-copy]");
      const del=event.target.closest("[data-group-delete]");
      if(move) moveGroup(move.getAttribute("data-id"),move.getAttribute("data-group-move"));
      if(copy) addGroup(copy.getAttribute("data-group-copy"));
      if(del) removeGroup(del.getAttribute("data-group-delete"));
    });
    $("inlinePickerSearch").addEventListener("input",renderInlinePickerResults);
    $("inlinePickerClose").addEventListener("click",()=>{closeInlinePicker();selectedSlot=null;renderArtboard();});
    $("inlinePickerRemove").addEventListener("click",clearSelectedSlot);
    $("inlinePickerLeft").addEventListener("click",()=>moveSelectedSlot("left"));
    $("inlinePickerRight").addEventListener("click",()=>moveSelectedSlot("right"));
    $("inlinePickerResults").addEventListener("click",event=>{
      const character=event.target.closest("[data-inline-character]");
      const team=event.target.closest("[data-inline-team]");
      if(character)assignCharacter(character.getAttribute("data-inline-character"));
      else if(team)assignTeam(team.getAttribute("data-inline-team"));
    });
    $("artboard").addEventListener("pointerdown",beginSlotPointer);
    $("artboard").addEventListener("pointerdown",beginArtPointer);
    $("artboard").addEventListener("contextmenu",event=>{if(event.target.closest&&event.target.closest("[data-group][data-slot],[data-art-element]"))event.preventDefault();});
    document.addEventListener("pointermove",moveSlotPointer,{passive:false});
    document.addEventListener("pointerup",endSlotPointer);
    document.addEventListener("pointercancel",cancelSlotPointer);
    $("artboard").addEventListener("click",event=>{
      if(event.detail!==0&&Date.now()-lastPointerHandledAt<700){event.preventDefault();return;}
      const team=event.target.closest("[data-team-picker]");
      if(team){openInlinePicker("team",{groupId:team.getAttribute("data-team-picker"),track:team.getAttribute("data-team-track")});return;}
      const target=event.target.closest("[data-group][data-slot]");
      if(target)selectSlot(target.getAttribute("data-group"),target.getAttribute("data-slot"),target.getAttribute("data-track"));
    });
    document.addEventListener("pointerdown",event=>{
      if(artDragState&&event.pointerId!==artDragState.pointerId&&event.pointerType==="touch"){cancelArtPointer();return;}
      if(dragState&&event.pointerId!==dragState.pointerId&&event.pointerType==="touch"){cancelSlotPointer();return;}
      if(!inlinePickerState)return;
      if(event.target.closest("#inlinePicker")||event.target.closest("[data-group][data-slot]")||event.target.closest("[data-team-picker]"))return;
      closeInlinePicker();selectedSlot=null;renderArtboard();
    });
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&inlinePickerState){closeInlinePicker();selectedSlot=null;renderArtboard();}});
    window.addEventListener("resize",positionInlinePicker);
    $("canvas-scroll").addEventListener("scroll",positionInlinePicker,{passive:true});
    $("inlinePickerResults").addEventListener("click",event=>{const selected=event.target.closest("[data-inline-character], [data-inline-team]");if(selected)requestAnimationFrame(positionInlinePicker);});
    $("towerWeekInput").addEventListener("change",()=>setTowerWeek($("towerWeekInput").value));
    $("towerStartFloorInput").addEventListener("change",()=>setTowerStartFloor($("towerStartFloorInput").value));
    $("towerFloorCountInput").addEventListener("change",()=>setTowerCount($("towerFloorCountInput").value));
    $("towerDifficultyInput").addEventListener("change",()=>mutate(current=>{current.towerDifficulty=$("towerDifficultyInput").value.trim().slice(0,40);}));
    $("towerCountPresets").addEventListener("click",event=>{const button=event.target.closest("[data-tower-count]");if(button)setTowerCount(button.getAttribute("data-tower-count"));});
    $("showNamesInput").addEventListener("change",()=>mutate(current=>{current.showNames=$("showNamesInput").checked;}));
    $("showFloorPowerInput").addEventListener("change",()=>mutate(current=>{current.showFloorPower=$("showFloorPowerInput").checked;}));
    $("showFloorRestrictionsInput").addEventListener("change",()=>mutate(current=>{current.showFloorRestrictions=$("showFloorRestrictionsInput").checked;}));
    $("showFloorNotesInput").addEventListener("change",()=>mutate(current=>{current.showFloorNotes=$("showFloorNotesInput").checked;}));
    $("loadRosterButton").addEventListener("click",loadAllianceRoster);
    $("generatePlayerCardButton").addEventListener("click",()=>usePlayerRoster(true));
    $("fillRosterButton").addEventListener("click",()=>usePlayerRoster(false));
    $("generateAllianceCardButton").addEventListener("click",useAllianceRoster);
    $("rosterFileInput").addEventListener("change",event=>importRosterFile(event.target.files&&event.target.files[0]));
    $("projectFileInput").addEventListener("change",event=>importProjectFile(event.target.files&&event.target.files[0]));
    $("downloadProjectButton").addEventListener("click",exportProjectFile);
    $("demoList").addEventListener("click",event=>{const demo=event.target.closest("[data-open-demo]");if(demo)openTowerDemo(demo.getAttribute("data-open-demo"));});
    $("projectList").addEventListener("click",event=>{
      const open=event.target.closest("[data-open-project]");
      const copy=event.target.closest("[data-copy-project]");
      const del=event.target.closest("[data-delete-project]");
      if(open) {
        const next=readProjects().find(item=>item.id===open.getAttribute("data-open-project"));
        if(next) {doc=clone(next);selectedSlot=null;selectedGroupId=doc.groups[0]&&doc.groups[0].id||"";undoStack.length=0;redoStack.length=0;renderAll();openPanel("design");}
      }
      if(copy) duplicateProject(copy.getAttribute("data-copy-project"));
      if(del) deleteProject(del.getAttribute("data-delete-project"));
    });
    $("templateGrid").addEventListener("click",event=>{
      const button=event.target.closest("[data-template]");
      if(button) setTemplate(button.getAttribute("data-template"));
    });
    document.querySelectorAll("[data-panel]").forEach(button=>button.addEventListener("click",()=>openPanel(button.getAttribute("data-panel"))));
    $("exportDialog").addEventListener("click",event=>{
      const button=event.target.closest("[data-export]");
      if(!button) return;
      const kind=button.getAttribute("data-export");
      $("exportDialog").close();
      if(kind==="svg") exportVector();
      else if(kind==="png") exportRaster("png",false);
      else if(kind==="jpg") exportRaster("jpg",false);
      else if(kind==="share") exportRaster("png",true);
      else if(kind==="pdf") window.print();
    });
    $("zoomInButton").addEventListener("click",()=>setZoom(zoomFactor+.1));
    $("zoomOutButton").addEventListener("click",()=>setZoom(zoomFactor-.1));
    $("zoomLabel").addEventListener("click",()=>{zoomFactor=1;renderArtboard();$("zoomLabel").textContent="Ajuster";});
    bindCanvasGestures();
  }

  async function start() {
    const saved=readProjects();
    saved.forEach(normalizeLegacyDemo);
    if(saved.length)try{localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));}catch(_){}
    doc=saved.length?clone(saved[0]):newDocument("tower");
    selectedGroupId=doc.groups[0]&&doc.groups[0].id||"";
    bindEvents();
    renderAll();
    renderProjects();
    renderLocalArtLibrary();
    await initData();
    renderAll();
  }

  start();
})();