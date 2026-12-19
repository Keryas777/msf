"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../../../docs/war-results-identity-engine.js");
const identity = globalThis.WarResultsIdentityEngine;
function raster(text, sourceHash, width=24, height=24, scale=1) {
  const mask = new Uint8Array(width * height);
  const rows = ["01110", "10001", "11111", "10001", "10001"];
  for (let y=0;y<rows.length;y++) for (let x=0;x<rows[y].length;x++) if(rows[y][x]==="1")
    for(let dy=0;dy<scale;dy++) for(let dx=0;dx<scale;dx++) mask[(y*scale+5+dy)*width+x*scale+8+dx]=1;
  return {text,font:"fixture",sourceHash,width,height,mask};
}
function library() {
  return identity.createGlyphLibrary([{id:"fixture",references:[
    raster("A","source-a"),raster("Α","source-b")
  ]}]);
}

test("glyph match cache returns isolated copies and exact repeated results",()=>{
  const lib=library(),query=raster("?","query");
  const options={strategy:"tolerant-shape",minScore:0,minMargin:0};
  const first=lib.match(query,options);
  assert.deepEqual(lib.matchCacheStats(),{hits:0,misses:1,entries:1,limit:128});
  const expected=structuredClone(first);
  first.candidates[0].text="caller mutation";
  const second=lib.match(query,options);
  assert.deepEqual(second,expected);
  second.candidates[0].text="cache hit mutation";
  assert.deepEqual(lib.match(query,options),expected);
  assert.deepEqual(lib.matchCacheStats(),{hits:2,misses:1,entries:1,limit:128});
});

test("glyph cache key separates strategy, thresholds and excluded evidence",()=>{
  const lib=library(),query=raster("?","query");
  const shared={minScore:0,minMargin:0};
  lib.match(query,{...shared,strategy:"tolerant-shape"});
  lib.match(query,{...shared,strategy:"tolerant-shape"});
  lib.match(query,{...shared,strategy:"baseline"});
  lib.match(query,{...shared,strategy:"baseline",minScore:0.1});
  const excluded=lib.match(query,{...shared,strategy:"baseline",excludeSourceHash:"source-a"});
  assert.equal(excluded.text,"Α");
  assert.deepEqual(lib.matchCacheStats(),{hits:1,misses:4,entries:4,limit:128});
});

test("normalized masks share cache entries except for shear geometry",()=>{
  const lib=library(),small=raster("?","small",24,24,1),large=raster("?","large",48,48,2);
  const first=lib.match(small,{strategy:"tolerant-shape",minScore:0,minMargin:0});
  assert.deepEqual(lib.match(large,{strategy:"tolerant-shape",minScore:0,minMargin:0}),first);
  lib.match(small,{strategy:"shear-tolerant",minScore:0,minMargin:0});
  lib.match(large,{strategy:"shear-tolerant",minScore:0,minMargin:0});
  assert.deepEqual(lib.matchCacheStats(),{hits:1,misses:3,entries:3,limit:128});
});

test("glyph cache remains bounded and can be cleared",()=>{
  const lib=library();
  function unique(value){
    const mask=new Uint8Array(24*24);mask[0]=1;
    for(let bit=0;bit<8;bit++)mask[24+bit]=(value>>bit)&1;
    for(let bit=0;bit<8;bit++)mask[48+bit]=(value>>(bit+8))&1;
    return {text:"?",font:"fixture",sourceHash:"query",width:24,height:24,mask};
  }
  for(let i=0;i<140;i++)lib.match(unique(i),{minScore:0,minMargin:0});
  assert.deepEqual(lib.matchCacheStats(),{hits:0,misses:140,entries:128,limit:128});
  lib.match(unique(0),{minScore:0,minMargin:0});
  assert.deepEqual(lib.matchCacheStats(),{hits:0,misses:141,entries:128,limit:128});
  lib.clearMatchCache();
  assert.deepEqual(lib.matchCacheStats(),{hits:0,misses:0,entries:0,limit:128});
});
