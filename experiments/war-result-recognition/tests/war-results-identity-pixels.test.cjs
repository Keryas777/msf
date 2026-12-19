"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto"),path=require("node:path");
const docs=path.resolve(__dirname,"../../../docs");
require(path.join(docs,"war-results-identity-pixels.js"));
require(path.join(docs,"war-results-identity-crop-review.js"));
const pixels=globalThis.WarResultsIdentityPixels,review=globalThis.WarResultsIdentityCropReview;
for(const [width,height,sha] of [
 [1,1,"6a70d89f419b3f2f50350a14da359872ab11ef06a63c8fb85760956675f3cc5f"],
 [2,3,"b950b09f87abbe6d0b9d7eef4a421cf63055909229eed9464404c012285023a9"],
 [7,5,"466556f780b3d6a7a778d608516083a27aee4207ac104471b504470672228b4b"],
 [27,19,"ba38223214b96fd809877b3141c16f2bae46b4debd5ba6c870313b2a52deda78"],
 [31,1,"7980a78e035f310d72793fe53e9b0bc8b232bff352b9378e554bd3b024f276b4"]
])test("opaque bicubic matches Pillow fixture "+width+"x"+height,()=>{
 const data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<4;c++)
   data[(y*width+x)*4+c]=c===3?255:(x*31+y*17+c*53)%256;
 const out=pixels.resize2({width,height,data});
 assert.equal(crypto.createHash("sha256").update(out.data).digest("hex"),sha);
});
test("reject nonopaque or oversized pixel inputs",()=>{
 assert.throws(()=>pixels.resize2({width:1,height:1,data:new Uint8Array(4)}),TypeError);
 assert.throws(()=>pixels.resize2({width:500001,height:1,data:[]}),RangeError);
});
test("crop choice requires a large gain and never corrects text",()=>{
 assert.equal(review.choose([{value:"ABC",confidence:40},{value:"AB",confidence:90}]).selected,0);
 assert.equal(review.choose([{value:"ABC",confidence:40},{value:"ABCD",confidence:75}]).selected,1);
 assert.equal(review.choose([{value:"",confidence:null}]).needsManual,true);
 assert.equal(review.choose([{value:"ABC",confidence:80},{value:"ABCD",confidence:99}]).selected,0);
 assert.equal(review.choose([{value:"",confidence:null}]).automaticCorrection,false);
});
