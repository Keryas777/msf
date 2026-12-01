// Public metadata records source capture times per alliance. Publication or
// merged-file timestamps are deliberately not used as source freshness.
import fs from "node:fs/promises";

export const MEMBER_FRESHNESS_PATH="docs/data/member-data-freshness.json";
const KEY=/^[a-z0-9-]+$/;
const FIELDS=new Set(["infosCapturedAt","compositionCapturedAt","rostersCapturedAt"]);
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);

export async function readMemberFreshness(file=MEMBER_FRESHNESS_PATH){
  try{
    const value=JSON.parse(await fs.readFile(file,"utf8"));
    if(!object(value)||value.version!==1||!object(value.alliances))
      throw Error("Invalid member freshness metadata");
    return value;
  }catch(error){
    if(error.code==="ENOENT")return {version:1,alliances:{}};
    throw error;
  }
}
export function updateAllianceFreshness(value,key,patch){
  if(!object(value)||value.version!==1||!object(value.alliances)||!KEY.test(key)||
     !object(patch)||Object.keys(patch).some(field=>!FIELDS.has(field)))
    throw Error("Invalid member freshness update");
  for(const stamp of Object.values(patch))
    if(typeof stamp!=="string"||!Number.isFinite(Date.parse(stamp)))
      throw Error("Invalid member source capture time");
  const alliances={...value.alliances};
  alliances[key]={...(alliances[key]||{}),...patch};
  return {version:1,alliances};
}
