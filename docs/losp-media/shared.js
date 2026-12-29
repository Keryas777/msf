export async function loadCatalog(kind){
  const all=[];let cursor=null;
  do{
    const url=new URL('/api/catalog',location.origin);url.searchParams.set('kind',kind);url.searchParams.set('limit','100');if(cursor)url.searchParams.set('cursor',cursor);
    const response=await fetch(url,{credentials:'same-origin',headers:{Accept:'application/json'}});
    if(!response.ok)throw new Error(response.status===401?'Connectez-vous avec votre accès LoSP.':'Bibliothèque indisponible.');
    const data=await response.json();all.push(...(Array.isArray(data.items)?data.items:[]));cursor=data.cursor||null;
  }while(cursor);
  return all;
}
export function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function formatDate(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric'}).format(d);}
export function setMessage(el,message,error=false){el.textContent=message;el.classList.toggle('is-error',error);el.hidden=!message;}