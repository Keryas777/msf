/* Experimental approximation of the historical full-name visual comparator.
 * Private font references are supplied by the caller. No automatic correction. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  if(root)root.WarResultsIdentityHistoricalVisual=api;
})(typeof globalThis==="object"?globalThis:this,function(){
  "use strict";
  // Python round uses ties to even.
  function round(x){const f=Math.floor(x);return x-f===.5?(f%2===0?f:f+1):Math.round(x);}
  function tight(mask,w,h){
    let l=w,r=-1,t=h,b=-1;
    for(let i=0;i<mask.length;i++)if(mask[i]){
      const x=i%w,y=Math.floor(i/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    }
    if(r<0)return null;
    const width=r-l+1,height=b-t+1,out=new Uint8Array(width*height);
    for(let y=0;y<height;y++)out.set(mask.subarray((y+t)*w+l,(y+t)*w+l+width),y*width);
    return {width,height,mask:out};
  }
  function gaussian(src,w,h,sigma,vertical){
    const radius=Math.floor(4*sigma+.5),weights=[];
    let sum=0;
    for(let i=-radius;i<=radius;i++){const a=Math.exp(-.5*(i/sigma)**2);weights.push(a);sum+=a;}
    const out=new Float32Array(src.length);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let v=0;
      for(let d=-radius;d<=radius;d++){
        const xx=vertical?x:Math.max(0,Math.min(w-1,x+d));
        const yy=vertical?Math.max(0,Math.min(h-1,y+d)):y;
        v+=src[yy*w+xx]*weights[d+radius]/sum;
      }
      out[y*w+x]=v;
    }
    return out;
  }
  function foreground(image,reads=[]){
    const {width:w,height:h,data}=image;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>200000||data?.length!==4*w*h)
      throw new TypeError("Invalid RGB crop");
    const lum=new Float32Array(w*h);
    for(let i=0;i<lum.length;i++)lum[i]=.2126*data[4*i]+.7152*data[4*i+1]+.0722*data[4*i+2];
    // scipy gaussian_filter applies axis 0, then axis 1.
    const bg=gaussian(gaussian(lum,w,h,3,true),w,h,14,false);
    const mask=new Uint8Array(w*h);
    let top=h,bottom=0,hasBoxes=false;
    for(const read of reads)for(const word of read.wordBoxes||[]){
      const box=word.bbox;if(!box)continue;
      hasBoxes=true;top=Math.min(top,Math.floor(box.y0/2)-7);bottom=Math.max(bottom,Math.ceil(box.y1/2)+7);
    }
    if(!hasBoxes){top=0;bottom=h;}
    for(let y=Math.max(0,top);y<Math.min(h,bottom);y++){
      let count=0;
      for(let x=0;x<w;x++){const i=y*w+x;if(lum[i]-bg[i]>8){mask[i]=1;count++;}}
    }
    const rules=[];
    for(let y=0;y<h;y++){
      let count=0;for(let x=0;x<w;x++)count+=mask[y*w+x];
      if(count>w*.65)rules.push(y);
    }
    for(const y of rules)for(let yy=Math.max(0,y-1);yy<Math.min(h,y+2);yy++)mask.fill(0,yy*w,(yy+1)*w);
    // Remove isolated four-connected components, matching scipy.ndimage.label.
    const seen=new Uint8Array(w*h);
    for(let i=0;i<mask.length;i++)if(mask[i]&&!seen[i]){
      const stack=[i];seen[i]=1;
      for(let k=0;k<stack.length;k++){
        const p=stack[k],x=p%w,y=Math.floor(p/w);
        for(const q of [x?p-1:-1,x+1<w?p+1:-1,y?p-w:-1,y+1<h?p+w:-1])
          if(q>=0&&mask[q]&&!seen[q]){seen[q]=1;stack.push(q);}
      }
      if(stack.length<2)mask[i]=0;
    }
    return tight(mask,w,h);
  }
  // Exact squared Euclidean distance transform using lower envelopes of parabolas.
  function edt1(f,n){
    const d=new Float64Array(n),v=new Int32Array(n),z=new Float64Array(n+1);
    let k=0;v[0]=0;z[0]=-Infinity;z[1]=Infinity;
    for(let q=1;q<n;q++){
      let s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*(q-v[k]));
      while(s<=z[k]&&k>0){k--;s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*(q-v[k]));}
      k++;v[k]=q;z[k]=s;z[k+1]=Infinity;
    }
    k=0;
    for(let q=0;q<n;q++){while(z[k+1]<q)k++;d[q]=(q-v[k])**2+f[v[k]];}
    return d;
  }
  function distances(mask,w,h){
    const tmp=new Float64Array(w*h),out=new Float64Array(w*h);
    for(let y=0;y<h;y++){
      const row=Float64Array.from({length:w},(_,x)=>mask[y*w+x]?0:1e12);
      tmp.set(edt1(row,w),y*w);
    }
    for(let x=0;x<w;x++){
      const col=Float64Array.from({length:h},(_,y)=>tmp[y*w+x]),d=edt1(col,h);
      for(let y=0;y<h;y++)out[y*w+x]=Math.sqrt(d[y]);
    }
    return out;
  }
  // Bilinear sampling with antialiasing on reduction, as in Pillow.
  function coefficients(input,output){
    const scale=input/output,filter=Math.max(1,scale),table=[];
    for(let o=0;o<output;o++){
      const center=(o+.5)*scale,lo=Math.max(0,Math.floor(center-filter+.5)),
        hi=Math.min(input,Math.floor(center+filter+.5));
      let sum=0;const entries=[];
      for(let i=lo;i<hi;i++){const w=Math.max(0,1-Math.abs((i+.5-center)/filter));entries.push([i,w]);sum+=w;}
      table.push(entries.map(([i,w])=>[i,Math.floor(w/sum*4194304+.5)]));
    }
    return table;
  }
  function resize(src,w,h){
    const a=coefficients(src.width,w),b=coefficients(src.height,h);
    const tmp=new Uint8Array(w*src.height),out=new Uint8Array(w*h);
    for(let y=0;y<src.height;y++)for(let x=0;x<w;x++){
      let s=2097152;for(const [i,c] of a[x])s+=src.mask[y*src.width+i]*255*c;
      tmp[y*w+x]=Math.max(0,Math.min(255,Math.floor(s/4194304)));
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let s=2097152;for(const [i,c] of b[y])s+=tmp[i*w+x]*c;
      out[y*w+x]=Math.floor(s/4194304)>=128?1:0;
    }
    return {width:w,height:h,mask:out};
  }
  function render(text,font,cache=new Map()){
    const cap=font.get("A")?.metrics?.[1];if(!(cap>0))return null;
    let pen=2,missing=0;const placements=[],spans=[];
    for(const ch of Array.from(text)){
      if(pen>600)return null;
      const start=pen,ref=font.get(ch);
      if(/\s/u.test(ch))pen+=8;
      else if(!ref||!ref.metrics||!ref.mask||!ref.width||!ref.height){
        missing++;pen+=/\p{M}/u.test(ch)?0:12;
      }else{
        let glyph=cache.get(ch);
        if(!glyph){
          const [w,h,bx,by,advance]=ref.metrics,f=24/cap;
          if(![w,h,bx,by,advance,f].every(Number.isFinite)||!(w>0&&h>0&&advance>=0)||
            !Number.isInteger(ref.width)||!Number.isInteger(ref.height)||ref.width<1||ref.height<1||
            ref.width*ref.height>65536||ref.mask.length!==ref.width*ref.height||
            round(w*f)>100||round(h*f)>48)return null;
          glyph={image:resize(ref,Math.max(1,round(w*f)),Math.max(1,round(h*f))),bx:bx*f,by:by*f,advance:advance*f};
          cache.set(ch,glyph);
        }
        placements.push({image:glyph.image,x:round(pen+glyph.bx),y:round(32-glyph.by)});
        pen+=Math.max(0,glyph.advance);
      }
      spans.push([start,pen]);
    }
    if(!placements.length||pen>600)return null;
    const w=Math.ceil(pen+30),h=64,mask=new Uint8Array(w*h);
    for(const p of placements)for(let y=0;y<p.image.height;y++)for(let x=0;x<p.image.width;x++){
      const xx=p.x+x,yy=p.y+y;
      if(xx>=0&&xx<w&&yy>=0&&yy<h&&p.image.mask[y*p.image.width+x])mask[yy*w+xx]=1;
    }
    return {...(tight(mask,w,h)||{width:1,height:1,mask:new Uint8Array(1)}),missing,spans};
  }
  function compare(obs,rendered,obsDist){
    if(!obs||!rendered||obs.width>512||obs.height>96)return null;
    const {width:ow,height:oh,mask:om}=obs;
    const total=om.reduce((a,b)=>a+b,0);if(!total)return null;
    obsDist=obsDist||distances(om,ow,oh);let best=null;
    for(const stretch of [.92,1,1.08]){
      const scale=oh/rendered.height*stretch,w=Math.max(1,round(rendered.width*scale)),
        h=Math.max(1,round(rendered.height*scale));
      if(w>ow*2+20||w>1024||h>128)continue;
      const sample=resize(rendered,w,h);
      for(const dx of [-2,0,2])for(const dy of [-1,0,1]){
        const x=round((ow-w)/2)+dx,y=round((oh-h)/2)+dy;
        let count=0,intersection=0,dist=0;
        for(let sy=0;sy<h;sy++)for(let sx=0;sx<w;sx++)if(sample.mask[sy*w+sx]){
          const xx=x+sx,yy=y+sy;
          if(xx>=0&&xx<ow&&yy>=0&&yy<oh){
            const i=yy*ow+xx;count++;intersection+=om[i];dist+=obsDist[i];
          }
        }
        if(!count)continue;
        const score=2*intersection/(count+total)-.08*dist/count-.25*Math.abs(w-ow)/ow-.12*rendered.missing;
        if(!best||score>best.score)best={score,x,y,w,h,scale,sample};
      }
    }
    if(!best)return null;
    const aligned=new Uint8Array(ow*oh);
    for(let y=0;y<best.h;y++)for(let x=0;x<best.w;x++){
      const xx=x+best.x,yy=y+best.y;
      if(xx>=0&&xx<ow&&yy>=0&&yy<oh&&best.sample.mask[y*best.w+x])aligned[yy*ow+xx]=1;
    }
    const predDist=distances(aligned,ow,oh);let reverse=0;
    for(let i=0;i<om.length;i++)if(om[i])reverse+=predDist[i];
    return {score:best.score-.04*reverse/total,alignment:{x:best.x,y:best.y,width:best.w,height:best.h,scale:best.scale}};
  }
  function score(obs,text,fonts){
    if(!obs)return null;
    const d=distances(obs.mask,obs.width,obs.height);let best=null;
    for(const font of fonts){
      const rendered=render(text,font.map,font.cache);
      const match=compare(obs,rendered,d);
      if(match&&(!best||match.score>best.score))best={text,full:match.score,font:font.id,missing:rendered.missing};
    }
    return best;
  }
  function rank(obs,texts,packs){
    if(!Array.isArray(texts)||texts.length>48||texts.some(t=>typeof t!=="string"||Array.from(t).length>48)||
      !Array.isArray(packs)||packs.length>3)
      throw new RangeError("Visual ranking budget exceeded");
    const fonts=packs.map(p=>({id:p.id,map:new Map(p.references.map(r=>[r.text,r])),cache:new Map()}));
    const d=obs?distances(obs.mask,obs.width,obs.height):null;
    const scores=[];
    for(const text of texts){
      let best=null;
      for(const font of fonts){
        const rendered=render(text,font.map,font.cache),match=compare(obs,rendered,d);
        if(match&&(!best||match.score>best.full))best={text,full:match.score,font:font.id,missing:rendered.missing};
      }
      if(best)scores.push(best);
    }
    return scores;
  }
  async function rankAsync(obs,texts,packs){
    if(!Array.isArray(texts)||texts.length>16||texts.some(t=>typeof t!=="string"||Array.from(t).length>48)||
      !Array.isArray(packs)||packs.length>1)
      throw new RangeError("Interactive visual ranking budget exceeded");
    const fonts=packs.map(p=>({id:p.id,map:new Map(p.references.map(r=>[r.text,r])),cache:new Map()}));
    const d=obs?distances(obs.mask,obs.width,obs.height):null,scores=[];
    for(const text of texts){
      // Yield between candidates so review controls remain responsive.
      await new Promise(resolve=>setTimeout(resolve,0));
      let best=null;
      for(const font of fonts){
        const rendered=render(text,font.map,font.cache),match=compare(obs,rendered,d);
        if(match&&(!best||match.score>best.full))best={text,full:match.score,font:font.id,missing:rendered.missing};
      }
      if(best)scores.push(best);
    }
    return scores;
  }
  return {foreground,render,compare,rank,rankAsync,distances};
});
