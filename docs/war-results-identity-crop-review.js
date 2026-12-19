/* Conservative opt-in crop review. Geometry proposes, OCR can select a
 * substantially better supported alternative. No transcription is accepted. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.WarResultsIdentityCropReview=api;
})(typeof globalThis==="object"?globalThis:this,function(){
  "use strict";
  function choose(reads){
    if(!Array.isArray(reads)||!reads.length||reads.length>3)throw new RangeError("One to three crop reads required");
    const first=reads[0],length=r=>Array.from((r.value||"").replace(/\s/gu,"")).length;
    const confidence=r=>Number.isFinite(r.confidence)?r.confidence:-1;
    let selected=0;
    if(confidence(first)<55)for(let i=1;i<reads.length;i++){
      const r=reads[i];
      if(length(r)>0&&length(r)>=length(first)&&confidence(r)>=55&&
        confidence(r)-confidence(first)>=30&&confidence(r)>confidence(reads[selected]))selected=i;
    }
    const selectedRead=reads[selected];
    return {selected,needsManual:confidence(selectedRead)<55||!length(selectedRead),
      reason:selected?"stronger-ocr-evidence":"geometry-retained",automaticCorrection:false};
  }
  return {choose};
});
