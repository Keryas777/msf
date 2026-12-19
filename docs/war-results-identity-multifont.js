/* Optional local-font selection for the Identity laboratory. No automatic corrections. */
(function(root,factory){
  const api=factory(root.WarResultsIdentityHistoricalVisual);
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.WarResultsIdentityMultifont=api;
})(typeof globalThis==="object"?globalThis:this,function(visual){
  "use strict";
  async function rank(obs,texts,packs,{policy="progressive",budget=16,nativeCount=3}={}){
    if(!visual||!Array.isArray(texts)||!Number.isInteger(budget)||budget<1||budget>48||
      texts.length>budget||texts.some(t=>typeof t!=="string"||Array.from(t).length>(budget>16?96:48))||
      !Array.isArray(packs)||packs.length<1||packs.length>6||!Number.isInteger(nativeCount)||
      nativeCount<1||nativeCount>3||nativeCount>packs.length||!["progressive","all-native","all-fonts"].includes(policy))
      throw new RangeError("Invalid local font budget");
    if(!obs)return {ranked:[],diagnostics:{reason:"empty-mask"},automaticCorrection:false};
    const fonts=packs.map(p=>({id:p.id,map:new Map((p.references||[]).map(r=>[r.text,r])),cache:new Map()}));
    const dist=visual.distances(obs.mask,obs.width,obs.height);
    const results=texts.map(text=>({text,full:-Infinity,missing:Infinity,font:null}));
    const calls=Array(fonts.length).fill(0);
    async function apply(index,rows){
      const f=fonts[index];
      for(const row of rows){
        await new Promise(resolve=>setTimeout(resolve,0));
        const rendered=visual.render(row.text,f.map,f.cache);calls[index]++;
        const match=rendered&&visual.compare(obs,rendered,dist);
        if(match&&match.score>row.full)Object.assign(row,{full:match.score,missing:rendered.missing,font:f.id});
      }
    }
    await apply(0,results);
    const ordered=()=>results.slice().sort((a,b)=>b.full-a.full);
    const initial=ordered(),gap=initial.length>1?initial[0].full-initial[1].full:Infinity;
    // The existing 0.05 suggestion margin is reused as a computation trigger.
    const expand=policy!=="progressive"||!initial.length||initial[0].missing>0||gap<.05;
    if(expand)for(let i=1;i<Math.min(nativeCount,fonts.length);i++)await apply(i,results);
    // Complementary faces are tried only where they explain more code points.
    for(let i=nativeCount;i<fonts.length;i++){
      const eligible=policy==="all-fonts"?results:results.filter(row=>{
        if(!row.missing||!row.font)return !row.font;
        const best=fonts.find(f=>f.id===row.font);
        const missing=f=>Array.from(row.text).filter(c=>!/\s/u.test(c)&&!f.map.has(c)).length;
        return best&&missing(fonts[i])<missing(best);
      });
      if(eligible.length)await apply(i,eligible);
    }
    const ranked=ordered().filter(r=>Number.isFinite(r.full));
    return {ranked,diagnostics:{policy,nativeExpanded:expand,fontCalls:calls,
      fonts:packs.map(p=>p.id),candidateCount:texts.length},automaticCorrection:false};
  }
  return {rank};
});
