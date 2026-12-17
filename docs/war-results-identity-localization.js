/* Experimental, read-only geometry proposals for the Identity laboratory. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsIdentityLocalization = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  function rect(x0, y0, x1, y1, w, h) {
    x0 = clamp(Math.floor(x0), 0, w - 1); y0 = clamp(Math.floor(y0), 0, h - 1);
    x1 = clamp(Math.ceil(x1), x0 + 1, w); y1 = clamp(Math.ceil(y1), y0 + 1, h);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  // Score tall, saturated header regions against their immediate side margins.
  // This is a geometric proposal, not a certified emblem boundary.
  function crests(image) {
    const { width: w, height: h, data } = image;
    if (!w || !h || !data || data.length < w*h*4) return [];
    const step = Math.max(1, Math.ceil(w/800)), gw = Math.ceil(w/step);
    const top = Math.floor(.085*h), gh = Math.ceil(.145*h/step), stride = gw+1;
    const integral = new Uint32Array((gh+1)*stride);
    for (let y=0; y<gh; y++) {
      let sum=0;
      for (let x=0; x<gw; x++) {
        const p=((top+y*step)*w+x*step)*4;
        const r=data[p], g=data[p+1], b=data[p+2], high=Math.max(r,g,b);
        sum += high>90 && high-Math.min(r,g,b)>35 ? 1 : 0;
        integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+sum;
      }
    }
    const count=(x,y,a,b)=>integral[(y+b)*stride+x+a]-integral[y*stride+x+a]-
      integral[(y+b)*stride+x]+integral[y*stride+x];
    return [[.385,.495],[.505,.615]].map(([lo,hi])=>{
      let best=null;
      for (const fraction of [.07,.085,.10]) {
        const a=Math.max(2,Math.round(fraction*w/step)), margin=Math.max(2,Math.round(.012*w/step));
        for (const hf of [.095,.125,.155]) {
          const b=Math.max(2,Math.round(hf*h/step));
          if (b>gh) continue;
          for (let y=0;y+b<=gh;y+=2) for (let x=Math.max(margin,Math.floor(lo*gw));x+a+margin<gw && x+a<=hi*gw;x+=2) {
            const inside=count(x,y,a,b)/(a*b);
            const sides=(count(x-margin,y,margin,b)+count(x+a,y,margin,b))/(2*margin*b);
            const score=inside-sides*.65;
            if (!best || score>best.score) best={x0:x*step,x1:(x+a)*step,y0:top+y*step,
              y1:top+(y+b)*step,score};
          }
        }
      }
      return best && best.score>.12 ? best : null;
    }).filter(Boolean);
  }
  function war(image, side, baseline) {
    const w = image.width, h = image.height;
    const left = side === "local";
    const fallback = baseline || rect(left ? .10*w : .62*w, .10*h, left ? .42*w : .96*w, .23*h, w, h);
    const target = left ? .445 : .565;
    const candidates = crests(image).filter(c => {
      const cx = (c.x0 + c.x1) / (2*w);
      return left ? cx >= .38 && cx < .5 : cx >= .5 && cx <= .62;
    }).sort((a,b) => {
      const score = c => Math.abs((c.x0+c.x1)/(2*w)-target) - Math.min(.035, (c.y1-c.y0)/h * .15);
      return score(a)-score(b);
    });
    const crest = candidates[0];
    if (!crest) return { method: "war-crest-v1", selected: fallback, hypotheses: [fallback], crest: null, uncertain: true };
    const gap = Math.max(2, .006*w), cy = fallback.y + fallback.height/2;
    const half = Math.max(.035*h, Math.min(.06*h, fallback.height/2));
    const edge0 = left ? Math.max(fallback.x, .15*w) : crest.x1+gap;
    const edge1 = left ? crest.x0-gap : Math.min(fallback.x+fallback.width, .96*w);
    if (edge1 <= edge0) return { method: "war-crest-v1", selected: fallback, hypotheses: [fallback], crest, uncertain: true };
    const stride = Math.max(1, Math.floor(w/800)), columns = [];
    for (let x=Math.ceil(edge0);x<edge1;x+=stride) {
      let n=0;
      for (let y=Math.max(0,Math.floor(cy-half));y<Math.min(h,cy+half);y+=stride) {
        const p=(y*w+x)*4, r=image.data[p], g=image.data[p+1], b=image.data[p+2];
        if (Math.max(r,g,b)>150) n++;
      }
      if (n>=Math.max(2,Math.round(half/stride*.18))) columns.push(x);
    }
    const groups=[];
    for (const x of columns) {
      const last=groups[groups.length-1];
      if (last && x-last[1] <= .025*w) last[1]=x; else groups.push([x,x]);
    }
    const group=left ? groups[groups.length-1] : groups[0];
    const usable=group && group[1]-group[0] > .025*w;
    const tx0=usable ? Math.max(edge0,group[0]-.008*w) : edge0;
    const tx1=usable ? Math.min(edge1,group[1]+.008*w) : edge1;
    const tight = rect(tx0, cy-half, tx1, cy+half, w, h);
    const wide = rect(left ? Math.min(fallback.x, .10*w) : crest.x1+gap/2, cy-half-.018*h,
      left ? crest.x0-gap/2 : Math.max(fallback.x+fallback.width, .96*w), cy+half+.018*h, w, h);
    return { method: "war-crest-v1", selected: tight, hypotheses: [tight, wide, fallback], crest, uncertain: true };
  }
  // Ranking rows use their own separator evidence. A caller supplies the
  // existing row rectangle so that a missing rule cannot silently shift rows.
  function ranking(image, baseline) {
    const { width: w, height: h, data } = image;
    if (!baseline || !w || !h || !data) return { method: "ranking-existing", selected: baseline, hypotheses: [baseline], uncertain: true };
    const b = baseline, x0 = clamp(Math.floor(b.x), 0, w-1), x1 = clamp(Math.ceil(b.x+b.width), x0+1, w);
    const y0 = clamp(Math.floor(b.y-.02*h), 0, h-1), y1 = clamp(Math.ceil(b.y+b.height+.02*h), y0+1, h);
    const rows = [];
    const stride = Math.max(1, Math.floor(w/800));
    for (let y=y0; y<y1; y+=stride) {
      let count=0;
      for (let x=x0; x<x1; x+=stride) {
        const p=(y*w+x)*4, r=data[p], g=data[p+1], blue=data[p+2];
        if (Math.max(r,g,blue)>105 && Math.max(r,g,blue)-Math.min(r,g,blue)>30) count++;
      }
      rows.push({ y, count });
    }
    const max = Math.max(0, ...rows.map(r=>r.count));
    const active = rows.filter(r=>r.count >= Math.max(3, max*.28));
    if (!active.length) return { method: "ranking-existing", selected: b, hypotheses: [b], uncertain: true };
    const center = (active[0].y+active[active.length-1].y)/2;
    const selected = rect(x0, center-b.height/2, x1, center+b.height/2, w, h);
    return { method: "ranking-projection-v1", selected, hypotheses: [selected, b], uncertain: true };
  }
  // Fixed four-row historical witness. It is valid only for the matching
  // screen aspect ratio. The row index is screen order, never a name label.
  function rankingWitness(width,height,index) {
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
      !Number.isInteger(index)||index<0||index>3||Math.abs(width/height/(1536/710)-1)>.08)return null;
    const sx=width/1536,sy=height/710;
    const fixed=[710*sx,(258+96*index)*sy,1140*sx,(300+96*index)*sy].map(Math.round);
    const [x0,y0,x1,y1]=[fixed[0],Math.max(0,fixed[1]-8*sy),Math.min(width,fixed[2]+80*sx),
      Math.min(height,fixed[3]+8*sy)].map(Math.round);
    return {x:x0,y:y0,width:x1-x0,height:y1-y0};
  }
  return { war, ranking, rankingWitness, crests };
});
