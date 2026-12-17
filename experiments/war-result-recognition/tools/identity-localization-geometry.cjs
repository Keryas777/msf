"use strict";
// Read RGBA from stdin. Keep all image inputs and resulting reports private.
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
async function main() {
  const [width,height,mode,side,baseline] = process.argv.slice(2);
  const w=Number(width), h=Number(height), data=fs.readFileSync(0);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w<1 || h<1 || data.length!==w*h*4) throw Error("Invalid RGBA");
  await import(pathToFileURL(require.resolve("../../../docs/war-results-identity-localization.js")).href);
  const api=globalThis.WarResultsIdentityLocalization, image={width:w,height:h,data}, base=JSON.parse(baseline);
  process.stdout.write(JSON.stringify(mode==="war" ? api.war(image,side,base) : api.ranking(image,base)));
}
main().catch(error=>{ console.error(error.message); process.exitCode=1; });
