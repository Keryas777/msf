/* Bounded experimental rendering and ranking. Font references are supplied locally. */
(function (root, factory) {
  const api=factory();
  if(typeof module==="object" && module.exports) module.exports=api;
  if(root) root.WarResultsIdentityVisualRanking=api;
})(typeof globalThis==="object"?globalThis:this,function(){
  "use strict";
  const round=n=>Math.floor(n+.5);
  function tight(mask,w,h) {
    let x0=w,y0=h,x1=-1,y1=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    if(x1<0)return null;
    const width=x1-x0+1,height=y1-y0+1,out=new Uint8Array(width*height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)out[y*width+x]=mask[(y+y0)*w+x+x0]?1:0;
    return {width,height,mask:out};
  }
  function resize(src,w,h){
    const mask=new Uint8Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)
      mask[y*w+x]=src.mask[Math.min(src.height-1,Math.floor(y*src.height/h))*src.width+
        Math.min(src.width-1,Math.floor(x*src.width/w))]?1:0;
    return {width:w,height:h,mask};
  }
  // Bright foreground in the original RGB crop. This is a conservative
  // proposal for dark game headers and does not certify glyph boundaries.
  function foreground(image){
    const {width:w,height:h,data}=image;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<3||h<3||w*h>200000||data?.length!==w*h*4)
      throw new TypeError("Invalid RGB crop");
    const mask=new Uint8Array(w*h),rows=new Uint32Array(h);
    for(let i=0;i<mask.length;i++){
      const p=i*4,hi=Math.max(data[p],data[p+1],data[p+2]),lo=Math.min(data[p],data[p+1],data[p+2]);
      if(hi>150&&(hi-lo>25||lo>120)){mask[i]=1;rows[Math.floor(i/w)]++;}
    }
    const max=Math.max(...rows),groups=[];
    for(let y=0;y<h;y++)if(rows[y]>=Math.max(3,max*.25)){
      const last=groups[groups.length-1];
      if(last&&y-last.end<=3){last.end=y;last.score+=rows[y];}
      else groups.push({start:y,end:y,score:rows[y]});
    }
    groups.sort((a,b)=>b.score-a.score);
    if(!groups.length)return {width:w,height:h,mask:new Uint8Array(w*h)};
    const g=groups[0],pad=Math.max(2,Math.ceil((g.end-g.start+1)*.18));
    for(let y=0;y<h;y++)if(y<g.start-pad||y>g.end+pad)mask.fill(0,y*w,(y+1)*w);
    return {width:w,height:h,mask};
  }
  function render(text,font){
    const cap=font.get("A")?.metrics?.[1];
    if(!Number.isFinite(cap)||cap<=0)return null;
    let pen=2, missing=0; const placements=[];
    for(const ch of Array.from(text)){
      const ref=font.get(ch);
      if(/\s/u.test(ch)){pen+=8;continue;}
      if(!ref||!Array.isArray(ref.metrics)||ref.metrics.length<5||!Number.isInteger(ref.width)||
        !Number.isInteger(ref.height)||ref.width<1||ref.height<1||ref.width*ref.height>65536||
        !ref.mask||ref.mask.length!==ref.width*ref.height){missing++;pen+=12;continue;}
      const [w,h,bx,by,advance]=ref.metrics, f=24/cap;
      if(![w,h,bx,by,advance].every(Number.isFinite)||w<=0||h<=0||advance<0){missing++;pen+=12;continue;}
      const width=Math.max(1,round(w*f)),height=Math.max(1,round(h*f));
      if(width>100||height>48||pen>600)return null;
      placements.push({src:ref,x:round(pen+bx*f),y:round(32-by*f),width,height});
      pen+=advance*f;
    }
    if(!placements.length||pen>600)return null;
    const width=Math.max(1,Math.ceil(pen+30)),height=64,mask=new Uint8Array(width*height);
    for(const p of placements){
      const glyph=resize(p.src,p.width,p.height);
      for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
        const xx=p.x+x,yy=p.y+y;
        if(xx>=0&&xx<width&&yy>=0&&yy<height&&glyph.mask[y*p.width+x])mask[yy*width+xx]=1;
      }
    }
    const result=tight(mask,width,height);
    return result?{...result,missing}:null;
  }
  function compare(observed,rendered){
    if(!observed||!rendered||observed.width>512||observed.height>96)return null;
    const {width:ow,height:oh,mask:obs}=observed;
    let obsCount=0;for(const v of obs)if(v)obsCount++;
    if(!obsCount)return null;
    let best=null;
    for(const stretch of [.92,1,1.08]){
      const scale=oh/rendered.height*stretch, w=Math.max(1,round(rendered.width*scale)),
        h=Math.max(1,round(rendered.height*scale));
      if(w>ow*2+20||w>1024||h>128)continue;
      const sample=resize(rendered,w,h);
      for(const dx of [-2,0,2])for(const dy of [-1,0,1]){
        const x=round((ow-w)/2)+dx,y=round((oh-h)/2)+dy;
        let count=0,intersection=0;
        for(let sy=0;sy<h;sy++)for(let sx=0;sx<w;sx++)if(sample.mask[sy*w+sx]){
          const xx=x+sx,yy=y+sy;
          if(xx>=0&&xx<ow&&yy>=0&&yy<oh){count++;if(obs[yy*ow+xx])intersection++;}
        }
        if(!count)continue;
        const dice=2*intersection/(count+obsCount), score=dice-.25*Math.abs(w-ow)/ow-.12*rendered.missing;
        if(!best||score>best.score)best={score,dice,alignment:{x,y,width:w,height:h,stretch}};
      }
    }
    return best;
  }
  function distance(a,b){
    let row=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)
      next.push(Math.min(next[j]+1,row[j+1]+1,row[j]+(a[i]===b[j]?0:1)));row=next;}
    return row[b.length];
  }
  function rank(image,candidates,packs,ocrReads=[]){
    if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||
      image.width*image.height>200000||!image.mask||image.mask.length!==image.width*image.height)
      throw new TypeError("Invalid observed mask");
    const observed=tight(image.mask,image.width,image.height);
    if(!observed||observed.width>512||observed.height>96)return {ranked:[],suggestion:null,reason:"mask-outside-budget",automaticCorrection:false};
    if(!Array.isArray(candidates)||!Array.isArray(packs)||packs.length>2)throw new TypeError("Invalid ranking inputs");
    const texts=[...new Set(candidates.map(c=>typeof c==="string"?c:c?.text)
      .filter(t=>typeof t==="string"&&Array.from(t).length>0&&Array.from(t).length<=48))];
    const fonts=packs.map(pack=>{const map=new Map();for(const r of pack.references||[])
      if(typeof r.text==="string"&&!map.has(r.text))map.set(r.text,r);return {id:pack.id,map};});
    const ranked=[];
    for(const text of texts.slice(0,16)){
      let best=null;
      for(const font of fonts){
        const rendered=render(text,font.map), match=rendered&&compare(observed,rendered);
        if(match&&(!best||match.score>best.score))best={...match,font:font.id,missing:rendered.missing};
      }
      if(!best)continue;
      const points=Array.from(text);
      const agreement=Math.max(0,...ocrReads.filter(r=>typeof r==="string"&&Array.from(r).length<=48)
        .map(r=>1-distance(points,Array.from(r))/Math.max(points.length,Array.from(r).length,1)));
      ranked.push({text,...best,agreement,combined:.7*best.score+.3*agreement});
    }
    ranked.sort((a,b)=>b.combined-a.combined);
    const first=ranked[0],margin=first?first.combined-(ranked[1]?.combined??0):0;
    const truncated=texts.length>16;
    const suggestion=first&&!truncated&&first.missing===0&&first.score>=.8&&margin>=.05?first.text:null;
    return {ranked,suggestion,margin,truncated,reason:suggestion?"experimental-filter-passed":"review-required",
      method:"native-bitmap-dice-v1",automaticCorrection:false};
  }
  // Match the historical equal reciprocal-rank fusion on frozen scores.
  function family(variant){
    return variant.startsWith("baseline_rgb")?"rgb":variant.startsWith("green_")?"channel":
      /^(otsu_|local_bright|local_dark)/u.test(variant)?"binary":"gray";
  }
  function fuse(scores,reads,baseline){
    const support=new Map();
    for(const r of reads){
      if(typeof r.text!=="string"||!r.text)continue;
      if(!support.has(r.text))support.set(r.text,new Set());
      support.get(r.text).add(family(r.variant||""));
    }
    const count=t=>support.get(t)?.size||0;
    const valid=scores.filter(r=>typeof r.text==="string"&&Number.isFinite(r.full));
    const ocr=valid.slice().sort((a,b)=>count(b.text)-count(a.text)||
      Number(b.text===baseline)-Number(a.text===baseline));
    const visual=valid.slice().sort((a,b)=>b.full-a.full);
    function ranks(items,score){
      const sorted=items.slice().sort((a,b)=>score(b)-score(a)),out=new Map();
      for(let i=0;i<sorted.length;){
        let j=i+1;while(j<sorted.length&&score(sorted[j])===score(sorted[i]))j++;
        for(let k=i;k<j;k++)out.set(sorted[k].text,(i+1+j)/2);
        i=j;
      }
      return out;
    }
    const o=ranks(valid,r=>count(r.text)),v=ranks(valid,r=>r.full);
    const combined=valid.slice().sort((a,b)=>
      (1/(60+o.get(b.text))+1/(60+v.get(b.text)))-(1/(60+o.get(a.text))+1/(60+v.get(a.text))));
    const byText=new Map(valid.map(r=>[r.text,r]));
    const gate=t=>byText.has(baseline)&&byText.has(t)&&byText.get(t).full>byText.get(baseline).full+.05&&count(t)>=2?t:baseline;
    const ocrTop=ocr[0]?.text;
    return {ocr:ocr.map(r=>r.text),visual:visual.map(r=>r.text),combined:combined.map(r=>r.text),
      suggestions:{visualGate:gate(visual[0]?.text),combinedGate:gate(combined[0]?.text),
        ocrGate:count(ocrTop)>=2&&count(ocrTop)>count(baseline)?ocrTop:baseline},automaticCorrection:false};
  }
  return {tight,foreground,render,compare,rank,fuse};
});
