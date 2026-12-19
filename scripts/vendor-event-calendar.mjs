import {readFile,writeFile,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const manifest=JSON.parse(await readFile(resolve(root,"scripts/event-calendar-source.json"),"utf8"));
const check=process.argv.includes("--check"),remote=process.argv.includes("--remote");
if(!/^[a-f0-9]{40}$/.test(manifest.commit))throw Error("Invalid source commit");
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
for(const item of manifest.files){
  const destination=resolve(root,item.destination);
  if(check){
    if(digest(await readFile(destination))!==item.sha256)throw Error("Local source mismatch: "+item.destination);
    if(!remote)continue;
  }
  const url="https://raw.githubusercontent.com/Keryas777/losp-roster-service/"+manifest.commit+"/"+item.source;
  const response=await fetch(url);
  if(!response.ok)throw Error("Source unavailable: "+response.status+" "+item.source);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(digest(bytes)!==item.sha256)throw Error("Remote source mismatch: "+item.source);
  if(!check){await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);}
}
console.log(check?"Event calendar source verified":"Event calendar source generated");
