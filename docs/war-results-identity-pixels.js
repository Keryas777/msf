/* Deterministic RGB 2x enlargement for the optional Identity OCR laboratory.
 * Cubic kernel a=-0.5, separable 22-bit coefficients and 8-bit intermediate
 * rounding. Input must already be decoded opaque RGBA. No canvas interpolation.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.WarResultsIdentityPixels=api;
})(typeof globalThis==="object"?globalThis:this,function(){
  "use strict";
  const UNIT=2**22;
  function cubic(x){
    x=Math.abs(x);
    if(x<1)return ((1.5*x-2.5)*x)*x+1;
    if(x<2)return ((-.5*x+2.5)*x-4)*x+2;
    return 0;
  }
  function coefficients(length){
    return Array.from({length:length*2},(_,i)=>{
      const center=(i+.5)/2,first=Math.max(0,Math.floor(center-2+.5)),
        end=Math.min(length,Math.floor(center+2+.5));
      const weights=[];let total=0;
      for(let j=first;j<end;j++){const v=cubic(j+.5-center);weights.push(v);total+=v;}
      return {first,weights:weights.map(v=>{
        const n=v/total*UNIT;return n<0?Math.ceil(n-.5):Math.floor(n+.5);
      })};
    });
  }
  const byte=n=>Math.max(0,Math.min(255,Math.floor((n+UNIT/2)/UNIT)));
  function resize2(image){
    const {width:w,height:h,data}=image;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>500000||data?.length!==4*w*h)
      throw new RangeError("Invalid bounded Identity image");
    for(let i=3;i<data.length;i+=4)if(data[i]!==255)throw new TypeError("Opaque Identity pixels required");
    const cx=coefficients(w),cy=coefficients(h),tmp=new Uint8Array(w*2*h*3),
      out=new Uint8ClampedArray(w*h*16);
    for(let y=0;y<h;y++)for(let x=0;x<w*2;x++){
      const {first,weights}=cx[x];
      for(let c=0;c<3;c++){
        let n=0;for(let k=0;k<weights.length;k++)n+=data[(y*w+first+k)*4+c]*weights[k];
        tmp[(y*w*2+x)*3+c]=byte(n);
      }
    }
    for(let y=0;y<h*2;y++)for(let x=0;x<w*2;x++){
      const {first,weights}=cy[y],pos=(y*w*2+x)*4;
      for(let c=0;c<3;c++){
        let n=0;for(let k=0;k<weights.length;k++)n+=tmp[((first+k)*w*2+x)*3+c]*weights[k];
        out[pos+c]=byte(n);
      }
      out[pos+3]=255;
    }
    return {width:w*2,height:h*2,data:out};
  }
  return {resize2};
});
