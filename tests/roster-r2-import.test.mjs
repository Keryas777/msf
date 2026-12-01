import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {rosterWindow,validManifestAndProgress,loadRosterCampaign,
  convertAllianceRosters,convertCharacter,keyOf,resolveAlias,
  reconcileRosterRecordsWithInfos} from '../scripts/lib/roster-r2-import.mjs';
import {createPrivateR2Reader} from '../scripts/lib/private-r2-read.mjs';

const fp='a'.repeat(64),digest='b'.repeat(64);
const runId='01234567-89ab-cdef-0123-456789abcdef';
const day='2026-10-23',now=Date.parse('2026-10-23T18:40:00Z');
const window=rosterWindow(day,'pm');
const progress={version:1,fingerprint:fp,runId,campaign:day+'-pm',
  membershipDigest:digest,completed:1,totalEligible:1,observedMembers:2,
  selfCompleted:true,expiresAt:'2026-10-29T16:00:00Z'};
const manifest={version:1,fingerprint:fp,runId,membershipDigest:digest,
  capturedAt:'2026-10-23T15:30:00Z',expiresAt:progress.expiresAt,
  total:2,coMembers:1,observedMembers:2,includesPersonal:true};
const chars=[{id:'SpiderMan',power:3000000,level:110,gearTier:21,
  activeYellow:7,activeRed:9,iso8:{activeClass:'raider'}},
  {id:'NewCharacter',power:1000,level:50,gearTier:10,
    activeYellow:5,activeRed:5,iso8:{class:'striker'}}];
const row=(index,name,id)=>({
  version:1,kind:index==='self'?'private-staged-personal-roster':'private-staged-microbatch',
  allianceFingerprint:fp,runId,memberIndex:index,name,
  volatileMemberId:id,capturedAt:'2026-10-23T15:22:00Z',
  expiresAt:progress.expiresAt,characters:chars
});
function fixture(p=progress,m=manifest,members=[row(0,'Keryas I','volatile1'),
  row('self','Second Player','volatile2')]){
  const root='roster-batches/v1/'+fp+'/';
  const map=new Map([
    [root+'progress.json',p],[root+'latest-complete.json',m],
    [root+runId+'/member-0.json',members[0]],
    [root+runId+'/member-self.json',members[1]]
  ]);
  return {getJSON:async k=>map.get(k)||null};
}
test('roster campaign windows are strictly UTC and distinct',()=>{
  assert.equal(window.start,'2026-10-23T14:00:00.000Z');
  assert.equal(window.endExclusive,'2026-10-23T16:00:00.000Z');
  assert.equal(rosterWindow(day,'am').start,'2026-10-23T02:00:00.000Z');
  assert.equal(rosterWindow(day,'am').endExclusive,'2026-10-23T04:00:00.000Z');
  assert.throws(()=>rosterWindow('2026-02-30','am'));
  assert.throws(()=>rosterWindow(day,'invalid'));
});
test('only current completed same-campaign manifests are usable',async()=>{
  assert.equal(validManifestAndProgress(progress,manifest,fp,window,now),true);
  const good=await loadRosterCampaign(fixture(),fp,window,now);
  assert.equal(good.records.length,2);
  assert.equal(good.records[0].name,'Keryas I');
  assert.equal(good.capturedAt,manifest.capturedAt);
  assert.equal(await loadRosterCampaign(fixture({...progress,campaign:day+'-am'}),fp,window,now),null);
  assert.equal(await loadRosterCampaign(fixture({...progress,completed:0}),fp,window,now),null);
  assert.equal(await loadRosterCampaign(fixture(progress,{...manifest,runId:'0'.repeat(36)}),fp,window,now),null);
  assert.equal(await loadRosterCampaign(fixture(progress,{...manifest,observedMembers:3}),fp,window,now),null);
  const earlier={...manifest,capturedAt:'2026-10-23T05:50:00Z'};
  assert.equal(validManifestAndProgress(progress,
    {...manifest,capturedAt:'2026-10-23T16:00:00Z'},fp,window,now),false);
  const afterEnd=row(0,'Keryas I','volatile1');
  afterEnd.capturedAt='2026-10-23T16:00:00Z';
  await assert.rejects(loadRosterCampaign(fixture(progress,manifest,[afterEnd,
    row('self','Second Player','volatile2')]),fp,window,now),
    /Invalid or stale private roster record/);
  assert.equal(await loadRosterCampaign(fixture(progress,earlier),fp,window,now),null);
  const missing=fixture();
  missing.getJSON=async k=>k.endsWith('/member-0.json')?null:
    fixture().getJSON(k);
  assert.equal(await loadRosterCampaign(missing,fp,window,now),null);
});
test('late manual PM recovery accepts explicitly marked complete receipts and every physical roster',async()=>{
  const lateProgress={...progress,manualRecovery:true};
  const lateManifest={...manifest,capturedAt:'2026-10-23T18:30:00Z'};
  const lateMember={...row(0,'Keryas I','volatile1'),capturedAt:'2026-10-23T18:15:00Z'};
  const lateSelf={...row('self','Second Player','volatile2'),
    capturedAt:'2026-10-23T18:30:00Z'};
  const root='roster-batches/v1/'+fp+'/';
  const receipt={version:1,campaign:window.campaign,manualRecovery:true,
    progress:lateProgress,manifest:lateManifest};
  const storage=new Map([
    [root+'campaigns/'+window.campaign+'.json',receipt],
    [root+runId+'/member-0.json',lateMember],
    [root+runId+'/member-self.json',lateSelf]
  ]);
  const r2={getJSON:async key=>storage.get(key)??null};
  assert.equal(validManifestAndProgress(lateProgress,lateManifest,fp,window,now,true),true);
  assert.equal(validManifestAndProgress(lateProgress,lateManifest,fp,window,now),false);
  const result=await loadRosterCampaign(r2,fp,window,now);
  assert.equal(result.records.length,2);
  assert.equal(result.capturedAt,lateManifest.capturedAt);
  // A mutable pointer or unmarked receipt cannot expand the normal window.
  storage.set(root+'campaigns/'+window.campaign+'.json',
    {...receipt,manualRecovery:undefined});
  assert.equal(await loadRosterCampaign(r2,fp,window,now),null);
  storage.set(root+'campaigns/'+window.campaign+'.json',
    {...receipt,progress:{...lateProgress,manualRecovery:undefined}});
  assert.equal(await loadRosterCampaign(r2,fp,window,now),null);
  storage.delete(root+'campaigns/'+window.campaign+'.json');
  storage.set(root+'progress.json',lateProgress);
  storage.set(root+'latest-complete.json',lateManifest);
  assert.equal(await loadRosterCampaign(r2,fp,window,now),null);
  storage.set(root+'campaigns/'+window.campaign+'.json',receipt);
  // Still reject a snapshot outside this UTC day, even with a marked receipt.
  storage.set(root+runId+'/member-self.json',
    {...lateSelf,capturedAt:'2026-10-24T00:00:00Z'});
  await assert.rejects(loadRosterCampaign(r2,fp,window,now),
    /Invalid or stale private roster record/);
  storage.set(root+runId+'/member-self.json',lateSelf);
  assert.equal(validManifestAndProgress(lateProgress,
    {...lateManifest,capturedAt:'2026-10-24T00:00:00Z'},fp,window,now,true),false);
});
test('late AM recovery is bounded by PM opening, not the following midnight',()=>{
  const am=rosterWindow(day,'am');
  const p={...progress,campaign:am.campaign,manualRecovery:true};
  const m={...manifest,capturedAt:'2026-10-23T13:59:00Z'};
  assert.equal(validManifestAndProgress(p,m,fp,am,now,true),true);
  assert.equal(validManifestAndProgress(p,
    {...m,capturedAt:'2026-10-23T14:00:00Z'},fp,am,now,true),false);
});
test('authorized-only manifest is valid only for every consenting roster, not all 24 players',async()=>{
  const limitedProgress={...progress,observedMembers:3};
  const limitedManifest={...manifest,observedMembers:3,
    coverage:'authorized-only',notSharedCount:1};
  assert.equal(validManifestAndProgress(limitedProgress,limitedManifest,fp,window,now),true);
  const result=await loadRosterCampaign(fixture(limitedProgress,limitedManifest),fp,window,now);
  assert.equal(result.records.length,2);
  assert.equal(result.records[0].name,'Keryas I');
  for(const invalid of [
    {...limitedManifest,notSharedCount:0},
    {...limitedManifest,coverage:'all-members'},
    {...limitedManifest,coverage:undefined},
    {...limitedManifest,observedMembers:2},
    {...limitedManifest,total:3},
    {...limitedManifest,coMembers:2}
  ])assert.equal(validManifestAndProgress(limitedProgress,invalid,fp,window,now),false);
  assert.equal(validManifestAndProgress(progress,
    {...manifest,coverage:'all-members',notSharedCount:0},fp,window,now),true);
  assert.equal(validManifestAndProgress(progress,
    {...manifest,coverage:'authorized-only',notSharedCount:0},fp,window,now),false);
});

test('Poséidon-style 22 shared co-members, one OAuth and one opt-out passes strict verification',async()=>{
  const p={...progress,totalEligible:22,completed:22,observedMembers:24};
  const m={...manifest,total:23,coMembers:22,observedMembers:24,
    coverage:'authorized-only',notSharedCount:1};
  assert.equal(validManifestAndProgress(p,m,fp,window,now),true);
  const root='roster-batches/v1/'+fp+'/';
  const map=new Map([[root+'progress.json',p],[root+'latest-complete.json',m]]);
  for(let i=0;i<22;i++)map.set(root+runId+'/member-'+i+'.json',
    row(i,'Roster '+i,'co'+i));
  map.set(root+runId+'/member-self.json',row('self','Captain','self'));
  const load=async key=>map.get(key)||null;
  const result=await loadRosterCampaign({getJSON:load},fp,window,now);
  assert.equal(result.records.length,23);
  assert.equal(result.records.filter(x=>x.memberIndex==='self').length,1);
  map.delete(root+runId+'/member-7.json');
  assert.equal(await loadRosterCampaign({getJSON:load},fp,window,now),null);
});

test('partial or duplicated roster data refuses publication',async()=>{
  const bad=[row(0,'Keryas I','id-1'),row('self','Keryas I','id-2')];
  await assert.rejects(loadRosterCampaign(fixture(progress,manifest,bad),fp,window,now),
    /Duplicate\/ambiguous/);
  const badChar=row(0,'Keryas I','id-1');
  badChar.characters=[{id:'SpiderMan',power:-1}];
  await assert.rejects(loadRosterCampaign(fixture(progress,manifest,[badChar,
    row('self','Second','id-2')]),fp,window,now),/Invalid\/duplicate character/);
});
test('character conversion takes API stars, preserves known ISO matrix fields',()=>{
  const old={power:1,level:100,gear:20,isoMax:15,
    yellowStars:7,redStars:7,diamonds:0};
  const result=convertCharacter(chars[0],old);
  assert.equal(result.key,'spiderman');
  assert.deepEqual(result.value,{power:3000000,level:110,gear:21,
    isoMax:15,yellowStars:7,redStars:7,diamonds:2});
  assert.equal(result.isoClass,'raider');
  const unknownIso=convertCharacter(chars[1],undefined);
  assert.equal(unknownIso.value.power,1000);
  assert.equal(unknownIso.value.level,50);
  assert.equal(unknownIso.value.gear,10);
  assert.equal(unknownIso.value.yellowStars,5);
  assert.equal(unknownIso.value.redStars,5);
  assert.equal(Object.hasOwn(unknownIso.value,'isoMax'),false);
  assert.equal(convertCharacter({...chars[1],isoMax:12},undefined).value.isoMax,12);
  assert.equal(convertCharacter({...chars[1],gearTier:undefined},undefined),null);
  assert.equal(convertCharacter({...chars[1],activeRed:undefined},undefined),null);
});

test('R2 ability levels are preserved per character without inventing missing levels',()=>{
  const source={...chars[0],basic:7,special:7,ultimate:7,passive:5};
  const converted=convertCharacter(source);
  assert.deepEqual(converted.value.abilities,
    {basic:7,special:7,ultimate:7,passive:5});
  const old={...converted.value,abilities:{basic:7,special:6,ultimate:7,passive:5}};
  const partial=convertCharacter({...chars[0],special:7,passive:null},old);
  assert.deepEqual(partial.value.abilities,
    {basic:7,special:7,ultimate:7,passive:5});
  const unknown=convertCharacter({...chars[0],basic:'',special:-1},undefined);
  assert.equal(Object.hasOwn(unknown.value,'abilities'),false);
  assert.equal(convertCharacter({...chars[0],basic:0}).value.abilities.basic,0);
  const member={name:'Ability Player',characters:[source,chars[1]]};
  const rows=convertAllianceRosters('zeus',[member],[],{aliases:{}});
  assert.deepEqual(rows[0].chars.spiderman.abilities,
    {basic:7,special:7,ultimate:7,passive:5});
  assert.equal(Object.hasOwn(rows[0].chars.newcharacter,'abilities'),false);
});

test('real R2 ISO8 CSV class levels reconstruct the historic five-column ISO maximum',()=>{
  const source={id:'SpiderMan',power:3000000,level:110,gearTier:21,
    activeYellow:7,activeRed:9};
  // These anonymized ISO combinations were cross-checked with the 23 Oct R2
  // campaigns and the historical pre-import CSV-derived roster values.
  for(const [iso8,expected,isoClass] of [
    ['0,0,0,0,0,0,striker,13',13,'striker'],
    ['0,0,0,0,0,0,fortifier,3,4',4,'fortifier'],
    ['0,0,0,0,0,0,healer,0,0,4',4,'healer'],
    ['0,0,0,0,0,0,skirmisher,0,0,0,11',11,'skirmisher'],
    ['0,0,0,0,0,0,raider,0,0,0,1,13',13,'raider'],
    ['0,0,0,0,0,0,striker,0',0,'striker']
  ]){
    const parsed=convertCharacter({...source,iso8});
    assert.equal(parsed.value.isoMax,expected);
    assert.equal(parsed.isoClass,isoClass);
    assert.deepEqual({...parsed.value,isoMax:undefined},{
      power:3000000,level:110,gear:21,yellowStars:7,
      redStars:7,diamonds:2,isoMax:undefined
    },'Only ISO is affected; power, gear, level and stars must be unchanged');
  }
  // A real upgrade is picked up, a previously measured maximum cannot regress.
  const old={power:1,level:100,gear:20,isoMax:12,
    yellowStars:7,redStars:7,diamonds:0};
  assert.equal(convertCharacter({...source,
    iso8:'0,0,0,0,0,0,raider,0,0,0,0,13'},old).value.isoMax,13);
  assert.equal(convertCharacter({...source,
    iso8:'0,0,0,0,0,0,raider,0,0,0,0,10'},old).value.isoMax,12);
  // No explicit level (even if class info was absent) must not invent ISO 0.
  for(const iso8 of ['0,0,0,0,0,0,0','0,0,0,0,0,0,raider',
    '0,0,0,0,0,0,raider,13,bad']){
    const fresh=convertCharacter({...source,iso8});
    assert.equal(Object.hasOwn(fresh.value,'isoMax'),false);
    assert.equal(convertCharacter({...source,iso8},old).value.isoMax,12);
  }
  // Verified against Keryas II's raw /player/v1/roster responses (2026-11-16):
  // 51 characters explicitly report iso8: "0", including high-level characters.
  assert.equal(convertCharacter({...source,iso8:'0'}).value.isoMax,0);
  assert.equal(convertCharacter({...source,iso8:'0'},old).value.isoMax,0);
  assert.equal(convertCharacter({...source,iso8:'0'}).isoClass,null);
  assert.equal(Object.hasOwn(convertCharacter({...source,iso8:undefined}).value,'isoMax'),false);
  assert.equal(convertCharacter({...source,iso8:undefined},old).value.isoMax,12);
  assert.equal(convertCharacter({...source,iso8:'garbage'},old).value.isoMax,12);
  const newCaptain=convertAllianceRosters('poseidon',[{
    name:'ISO CSV Captain',characters:[{...source,
      iso8:'0,0,0,0,0,0,raider,0,0,0,0,15'}]
  }],[],{aliases:{}});
  assert.equal(newCaptain[0].chars.spiderman.isoMax,15);
  assert.equal(newCaptain[0].iso.spiderman.isoClass,'raider');
});

test('alliance transform reuses historical player keys and does not invent ISO levels',()=>{
  const prior=[{alliance:'zeus',player:'Keryas I',playerKey:'keryasi',
    chars:{spiderman:{power:100,level:100,gear:20,isoMax:15,
      yellowStars:7,redStars:7,diamonds:0}},
    iso:{spiderman:{isoClass:'striker',isoColor:'orange'}}},
    {alliance:'zeus',player:'Second Player',playerKey:'secondplayer',
      chars:{spiderman:{power:120,level:100,gear:20,isoMax:10}},
      iso:{spiderman:{isoClass:'raider',isoColor:'purple'}}}];
  const result=convertAllianceRosters('zeus',[row(0,'Keryas I','id1'),
    row('self','Second Player','id2')],prior,{aliases:{}});
  assert.equal(result.length,2);
  assert.equal(result[0].playerKey,'keryasi');
  assert.equal(result[0].chars.spiderman.power,3000000);
  assert.equal(result[0].chars.spiderman.diamonds,2);
  assert.equal(result[0].chars.spiderman.isoMax,15);
  assert.equal(result[0].iso.spiderman.isoClass,'raider');
  assert.equal(result[0].iso.spiderman.isoColor,'orange');
  // A newly discovered character with official core stats is retained,
  // but its unknown ISO level must stay absent.
  assert.equal(result[0].chars.newcharacter.power,1000);
  assert.equal(Object.hasOwn(result[0].chars.newcharacter,'isoMax'),false);
  assert.equal(result[0].iso.newcharacter.isoClass,'striker');
  assert.equal(result[1].chars.spiderman.isoMax,10);
  assert.equal(keyOf('Améline67'),'ameline67');
  assert.equal(keyOf('Lord Fanfan'),'lordfanfan');
});
test('new authorized player without a CSV baseline is included when core stats are known',()=>{
  const member=row(0,'New Poseidon Captain','volatile-new');
  member.characters=[chars[0],chars[1]];
  const result=convertAllianceRosters('poseidon',[member],[],{aliases:{}});
  assert.equal(result.length,1);
  assert.equal(result[0].player,'New Poseidon Captain');
  assert.equal(result[0].chars.spiderman.power,3000000);
  assert.equal(result[0].chars.newcharacter.power,1000);
  assert.equal(Object.hasOwn(result[0].chars.spiderman,'isoMax'),false);
  assert.equal(Object.hasOwn(result[0].chars.newcharacter,'isoMax'),false);
  assert.equal(result[0].iso.spiderman.isoClass,'raider');
  const noCore={...member,characters:[{id:'BadCharacter',power:5000}]};
  assert.throws(()=>convertAllianceRosters('poseidon',[noCore],[],{aliases:{}}),
    /Member has no convertible characters/);
});

test('R2 credentials remain in Actions, requests are signed and read-only',async()=>{
  const env={LOSP_R2_ACCOUNT_ID:'a'.repeat(32),
    LOSP_R2_ACCESS_KEY_ID:'TEST_READ_ONLY',
    LOSP_R2_SECRET_ACCESS_KEY:'FAKE_SECRET',
    LOSP_R2_BUCKET:'losp-roster-sessions'};
  let called=false;
  const reader=createPrivateR2Reader(env,async(url,options)=>{
    called=true;
    assert.equal(options.method,'GET');
    assert.ok(options.headers.Authorization.startsWith('AWS4-HMAC-SHA256'));
    assert.match(url,/roster-batches\/v1\/.*/);
    return new Response(JSON.stringify({status:'ok'}),{status:200});
  });
  assert.deepEqual(await reader.getJSON('roster-batches/v1/test.json'),{status:'ok'});
  assert.equal(called,true);
  await assert.rejects(reader.getJSON('../oauth-captains/v1/test.json'),/Unsafe/);
});

test('canonical no-op alias is not a cycle, but genuine conflicting loops still fail',()=>{
  const source=JSON.parse(readFileSync(new URL('../docs/data/player-aliases.json',import.meta.url),'utf8'));
  assert.equal(resolveAlias('⚔️Zabuza⚔️',source),'Zabuza');
  assert.equal(resolveAlias('Zabuuza',source),'Zabuza');
  assert.equal(resolveAlias('Zabuzα',source),'Zabuza');
  assert.equal(resolveAlias('Ttt!Le Fléau !!',source),'Ttt!!Le Fléau !!');
  assert.equal(resolveAlias('Zabuza',source),'Zabuza');
  assert.equal(resolveAlias('Nouveau Joueur',source),'Nouveau Joueur');
  assert.throws(()=>resolveAlias('First',{aliases:{First:'Second',Second:'First'}}),
    /Cyclic player alias/);
});


test('OAuth-only campaign: zero shared co-members, personal roster present, still importable',async()=>{
  // A real alliance can have 24 members with 23 rosterShare=false.
  // That is an authorized-only archive, not an empty or failed campaign.
  const p={...progress,completed:0,totalEligible:0,
    observedMembers:24,selfCompleted:true};
  const m={...manifest,total:1,coMembers:0,observedMembers:24,
    coverage:'authorized-only',notSharedCount:23};
  assert.equal(validManifestAndProgress(p,m,fp,window,now),true);
  const root='roster-batches/v1/'+fp+'/';
  const onlySelf=row('self','Hades Captain','captain-1');
  const storage=new Map([
    [root+'progress.json',p],
    [root+'latest-complete.json',m],
    [root+runId+'/member-self.json',onlySelf]
  ]);
  const r2={getJSON:async key=>storage.get(key)||null};
  const found=await loadRosterCampaign(r2,fp,window,now);
  assert.equal(found.records.length,1);
  assert.equal(found.records[0].memberIndex,'self');
  const rows=convertAllianceRosters('hades',found.records,[],{aliases:{}});
  assert.equal(rows.length,1);
  assert.equal(rows[0].alliance,'hades');
  // No imaginary co-member roster, and no publication without the owner file.
  storage.delete(root+runId+'/member-self.json');
  assert.equal(await loadRosterCampaign(r2,fp,window,now),null);
  for(const invalid of [
    {...m,coverage:'all-members'},
    {...m,notSharedCount:22},
    {...m,coMembers:1},
    {...m,total:2},
    {...m,includesPersonal:false}
  ])assert.equal(validManifestAndProgress(p,invalid,fp,window,now),false);
  assert.equal(validManifestAndProgress({...p,selfCompleted:false},m,fp,window,now),false);
  assert.equal(validManifestAndProgress({...p,completed:-1},m,fp,window,now),false);
});


test('late import uses immutable requested PM receipt after next-day AM overwrites live pointers',async()=>{
  const root='roster-batches/v1/'+fp+'/';
  const map=new Map([
    [root+'campaigns/'+window.campaign+'.json',{
      version:1,campaign:window.campaign,progress:{...progress},
      manifest:{...manifest}
    }],
    [root+'progress.json',{...progress,
      campaign:'2026-10-24-am',runId:'a'.repeat(36)}],
    [root+'latest-complete.json',{...manifest,
      runId:'a'.repeat(36),capturedAt:'2026-10-24T04:30:00Z'}],
    [root+runId+'/member-0.json',row(0,'Keryas I','volatile1')],
    [root+runId+'/member-self.json',row('self','Second Player','volatile2')]
  ]);
  const reads=[];
  const r2={getJSON:async key=>{reads.push(key);return map.get(key)??null;}};
  const got=await loadRosterCampaign(r2,fp,window,now);
  assert.equal(got.records.length,2);
  assert.equal(got.capturedAt,manifest.capturedAt);
  assert.equal(got.records[0].name,'Keryas I');
  assert.ok(reads.includes(root+'campaigns/'+window.campaign+'.json'));
  assert.equal(reads.includes(root+'progress.json'),false,
    'A valid stored historical receipt must not depend on live progress');
  assert.equal(reads.includes(root+'latest-complete.json'),false);
  // Without the historical receipt the overwritten live pointers cannot
  // legitimately reconstruct the previous campaign.
  map.delete(root+'campaigns/'+window.campaign+'.json');
  assert.equal(await loadRosterCampaign(r2,fp,window,now),null);
});
test('completed receipts retain strict scope, expiry and per-member integrity checks',async()=>{
 const root='roster-batches/v1/'+fp+'/';
 const receipts=[
   {...progress,campaign:'2026-10-24-am'},
   {...progress,completed:0},
   {...progress,runId:'a'.repeat(36)}
 ];
 for(const p of receipts){
   const map=new Map([
     [root+'campaigns/'+window.campaign+'.json',{
       version:1,campaign:window.campaign,progress:p,manifest
     }],
     [root+runId+'/member-0.json',row(0,'Keryas I','volatile1')],
     [root+runId+'/member-self.json',row('self','Second Player','volatile2')]
   ]);
   assert.equal(await loadRosterCampaign({getJSON:async k=>map.get(k)??null},
     fp,window,now),null);
 }
 const expired={...manifest,expiresAt:'2026-10-23T18:39:00Z'};
 const map=new Map([
   [root+'campaigns/'+window.campaign+'.json',{
     version:1,campaign:window.campaign,progress,manifest:expired
   }]
 ]);
 assert.equal(await loadRosterCampaign({getJSON:async k=>map.get(k)??null},
   fp,window,now),null);
 for(const corrupted of [
   {version:1,campaign:'2026-10-24-am',progress,manifest},
   {version:1,campaign:window.campaign,progress:null,manifest},
   {version:7,campaign:window.campaign,progress,manifest}
 ]){
   map.set(root+'campaigns/'+window.campaign+'.json',corrupted);
   await assert.rejects(loadRosterCampaign(
     {getJSON:async k=>map.get(k)??null},fp,window,now),
   /Invalid private R2 campaign completion receipt/);
 }
 // A valid receipt is never sufficient without every physical member file.
 map.set(root+'campaigns/'+window.campaign+'.json',{
   version:1,campaign:window.campaign,progress,manifest
 });
 assert.equal(await loadRosterCampaign({getJSON:async k=>map.get(k)??null},
   fp,window,now),null);
});

test('newer Infos composition removes departures and revoked shares but keeps current personal capture',()=>{
 const records=[
   {...row(0,'Old Nickname','volatile1'),kind:'private-staged-microbatch'},
   {...row(1,'No Longer Member','volatile3'),kind:'private-staged-microbatch'},
   {...row('self','Keryas I','volatile2')}
 ];
 const infoRows=[
   {name:'Current Name',rosterShare:true},
   {name:'Keryas I',rosterShare:false}
 ];
 const aliases={aliases:{'Old Nickname':'Current Name'}};
 assert.deepEqual(reconcileRosterRecordsWithInfos(records,infoRows,aliases),
   [records[0],records[2]]);
 assert.deepEqual(reconcileRosterRecordsWithInfos(records,infoRows.slice(0,1),aliases),
   [records[0]]);
});
