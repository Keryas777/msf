import test from "node:test";
import assert from "node:assert/strict";
import { sameNovemberValue } from "../scripts/migrate-msf-release-fingerprints-202612.mjs";

test("only the observed source serialization changes are equivalent",()=>{
  assert.equal(sameNovemberValue({owner_ok:false},{owner_ok:"no"}),true);
  assert.equal(sameNovemberValue({owner_ok:true},{owner_ok:"true"}),true);
  assert.equal(sameNovemberValue([{attack:10}],
    [{attack:10},{owner:{procs:["DimensionalArenaExhausted"]}}]),true);
  assert.equal(sameNovemberValue([{attack:10}],[{attack:11}]),false);
  assert.equal(sameNovemberValue([{attack:10}],[{attack:10},{owner:{procs:["Other"]}}]),false);
  assert.equal(sameNovemberValue({owner_ok:false},{owner_ok:"yes"}),false);
  assert.equal(sameNovemberValue("no",false),false);
});
