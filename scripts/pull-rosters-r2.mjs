#!/usr/bin/env node
// WebApp-initiated pull of the existing Roster Service's completed R2 batches.
// GitHub Actions only: no OAuth, Scopely calls or public R2 endpoints.
import fs from 'node:fs/promises';
import {resolveRosterSchedule,earlyImportReady} from './lib/roster-r2-schedule.mjs';
import {ROSTER_IMPORT_STATE_PATH,parseRosterImportState,
  rosterCampaignIsNewer,advanceRosterImportState}
  from './lib/roster-r2-publish-state.mjs';
import {createPrivateR2Reader} from './lib/private-r2-read.mjs';
import {readMapping} from './lib/alliance-r2-history.mjs';
import {guestRosterFingerprint} from './lib/roster-guest-r2-map.mjs';
import {selectLoSPRosterAlliances} from './lib/roster-r2-alliance-scope.mjs';
import {rosterWindow,loadRosterCampaign,convertAllianceRosters}
  from './lib/roster-r2-import.mjs';
import {reconcileRosterRecordsWithInfos}
  from './lib/roster-r2-import.mjs';
import {newestInfoReceipt} from './lib/infos-r2-import.mjs';
import {MEMBER_FRESHNESS_PATH,readMemberFreshness,
  updateAllianceFreshness} from './lib/member-data-freshness.mjs';

async function json(path){return JSON.parse(await fs.readFile(path,'utf8'));}
function args(argv){
  let day=null,period=null,write=false,early=false,requireComplete=false,schedule=null,guestAlliance=null,lospAlliance=null,lospFingerprint=null;
  for(const arg of argv){
    if(arg==='--write')write=true;
    else if(arg==='--early')early=true;
    else if(arg==='--require-complete')requireComplete=true;
    else if(/^--date=\d{4}-\d{2}-\d{2}$/.test(arg))day=arg.slice(7);
    else if(/^--period=(am|pm)$/.test(arg))period=arg.slice(9);
    else if(arg.startsWith('--schedule='))schedule=arg.slice('--schedule='.length);
    else if(/^--guest-alliance=[a-z][a-z0-9-]{1,63}$/.test(arg))guestAlliance=arg.slice(17);
    else if(/^--losp-fingerprint=[a-f0-9]{64}$/.test(arg))lospFingerprint=arg.slice(19);
    else throw Error('Usage: [--date=YYYY-MM-DD] [--period=am|pm] [--schedule=CRON] [--write] [--early] [--require-complete]');
  }
  if(guestAlliance&&lospFingerprint)throw Error('Cannot combine guest and LoSP alliance selections');
  if(early&&!['30 4 * * *','30 16 * * *'].includes(schedule))
    throw Error('Early import allowed only for dedicated scheduled trigger');
  const current=new Date();
  if(schedule!==null){
    if(day!==null||period!==null)
      throw Error('Do not combine a scheduled cron with manual campaign overrides');
    const selected=resolveRosterSchedule(schedule,current);
    day=selected.day;period=selected.period;
  }else{
    day??=current.toISOString().slice(0,10);
    period??=current.getUTCHours()>=14?'pm':'am';
  }
  return {day,period,write,early,requireComplete,guestAlliance,lospFingerprint};
}
async function main(){
  const {day,period,write,early,requireComplete,guestAlliance,lospFingerprint}=args(process.argv.slice(2));
  const window=rosterWindow(day,period),end=Date.parse(window.endExclusive);
  // Strict monotonic checkpoint across delayed, duplicated and out-of-order
  // scheduled events. The checkpoint contains NO token, player ID or roster.
  let priorState=null;
  try{priorState=await json(ROSTER_IMPORT_STATE_PATH);}
  catch(e){if(e.code!=='ENOENT')throw e;}
  const publicationState=parseRosterImportState(priorState);
  // First post-window import is all-or-nothing: every current-campaign R2
  // manifest and every roster file must be validated below.
  // A Worker-issued strict dispatch may run BEFORE the scheduled window end,
  // but is all-or-nothing and validates the complete receipt for every alliance.
  if(end>Date.now()&&!early&&!requireComplete)
    throw Error('Current roster campaign window has not finished');
  if(end<Date.now()-6*86400000)throw Error('Campaign window exceeds R2 retention');
  const allAlliances=await json('docs/data/alliances.json');
  const lospRegistry=selectLoSPRosterAlliances(allAlliances);
  const secret=process.env.LOSP_R2_ALLIANCE_MAP_JSON;
  if(!secret)throw Error('Missing private LoSP alliance mapping');
  const lospFp=readMapping(secret,lospRegistry);
  const registry=guestAlliance
    ?allAlliances.filter(a=>a?.key===guestAlliance&&
      a.active!==false&&a.group&&a.group!=='losp')
    :lospFingerprint?lospRegistry.filter(a=>lospFp[a.key]===lospFingerprint):lospRegistry;
  if(lospFingerprint&&registry.length!==1)
    throw Error('Invalid or unapproved LoSP fingerprint selection');
  if(guestAlliance&&registry.length!==1)
    throw Error('Invalid guest alliance selection');
  const r2=createPrivateR2Reader();
  const fp=guestAlliance?{
    [guestAlliance]:guestRosterFingerprint(allAlliances,
      await r2.getJSON('roster-sync/v1/approved-guest-alliances.json',200000),
      guestAlliance,lospFp)
  }:lospFp;
  const aliases=await json('docs/data/player-aliases.json');
  const updates=new Map();
  const skipped=[];
  const already=[];
  const existing=new Map();
  for(const alliance of registry){
    const path='docs/data/rosters_'+alliance.key+'.json';
    let rows;
    try{rows=await json(path);}
    catch(error){
      // The first guest publication creates its per-alliance file.
      // Missing LoSP roster files remain a hard error.
      if(!guestAlliance||error.code!=='ENOENT')throw error;
      rows=[];
    }
    if(!Array.isArray(rows))throw Error('Invalid prior roster for '+alliance.key);
    existing.set(alliance.key,rows);
  }
  for(const alliance of registry){
    if(!rosterCampaignIsNewer(publicationState,alliance.key,window.campaign)){
      console.log(alliance.key+': already published '+
        publicationState.alliances[alliance.key]+'; refuse older/equal '+window.campaign);
      already.push(alliance.key);
      continue;
    }
    // Never treat a staged member batch or a previous campaign as complete.
    const result=await loadRosterCampaign(r2,fp[alliance.key],window);
    if(!result){
      console.log(alliance.key+': no verified complete '+period+' campaign; keep current file');
      skipped.push(alliance.key);
      if(process.env.GITHUB_ACTIONS==='true')
        console.log('::warning title=Roster R2 partiel::'+alliance.key+
          ': aucune campagne '+day+'-'+period+' complète validée dans R2. '+
          'Le roster publié précédemment est conservé.');
      continue;
    }
    let records=result.records;
    // Roster and Infos campaigns run independently. A later valid Infos
    // receipt is the authoritative current membership/consent snapshot.
    const infos=await newestInfoReceipt(r2,fp[alliance.key],alliance.name,day);
    if(infos&&Date.parse(infos.capturedAt)>Date.parse(result.capturedAt))
      records=reconcileRosterRecordsWithInfos(records,infos.rows,aliases);
    if(!records.length){
      console.log(alliance.key+': newer Infos composition has no authorized roster records; keep current file');
      skipped.push(alliance.key);
      continue;
    }
    const rows=convertAllianceRosters(alliance.key,records,
      existing.get(alliance.key),aliases);
    if(rows.length!==records.length)throw Error('Unexpected roster count');
    updates.set(alliance.key,{rows,capturedAt:result.capturedAt});
    console.log(alliance.key+': validated '+rows.length+' rosters, completed at '+
      result.capturedAt);
  }
  // Surface precisely WHY a green workflow did not refresh every alliance.
  // The GitHub run may legitimately publish 1/6 without overwriting the
  // older five; do not mistake a green check for a full synchronization.
  if(process.env.GITHUB_STEP_SUMMARY){
    const lines=[
      '## Import '+(guestAlliance||'LoSP')+' R2 — '+day+' / '+period.toUpperCase(),
      '',
      '**Campagne '+window.campaign+' : '+updates.size+' nouveau(x), '+
        already.length+' déjà à jour / plus récent(s), '+skipped.length+
        ' absent(s) ou incomplet(s)**',
      '',
      '| Alliance | Campagne du jour |',
      '|---|---|',
      ...registry.map(a=>'| '+a.key+' | '+
        (updates.has(a.key)?'✅ Nouvelle archive R2 complète':
          already.includes(a.key)?'↩️ Campagne égale ou plus récente déjà publiée':
          '⚠️ Absente ou incomplète — ancien roster conservé')+' |'),
      '',
      (early||requireComplete)&&skipped.length?'⏱️ Tentative stricte : aucune écriture. '+
        'Une ou plusieurs alliances sont encore en collecte ; les anciens fichiers restent inchangés.':
        skipped.length?'⚠️ Import partiel : '+skipped.length+
        ' alliance(s) sans campagne complète dans R2.':'✅ Toutes les alliances actualisées.',
      ''
    ];
    try{await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,lines.join('\n'));}
    catch{console.error('Could not write optional GitHub Actions summary');}
  }
  if(!earlyImportReady(early||requireComplete,updates.size+already.length,registry.length)){
    console.log('Strict R2 check: '+(updates.size+already.length)+'/'+registry.length+
      ' alliances complete; no publication until all are verified. '+
      'Later schedules will retry.');
    if(process.env.GITHUB_ACTIONS==='true')
      console.log('::notice title=Attente des rosters R2::'+
        'Collecte encore en cours ('+(updates.size+already.length)+'/'+registry.length+
        '). Aucun fichier publié par cette tentative anticipée.');
    return;
  }
  if(!updates.size){
    console.log('No newer verified R2 roster campaign; existing published data retained.');
    if(skipped.length&&process.env.GITHUB_ACTIONS==='true')
      console.log('::warning title=Rattrapage R2 indisponible::'+
        skipped.length+' alliance(s) sans archive historique complète pour '+window.campaign);
    return;
  }
  // Names are scoped by alliance. Identical pseudonyms in separate alliances
  // are not evidence that the rows belong to one account.
  console.log('Verified '+updates.size+' of '+registry.length+' alliances; '+
    'other rosters remain untouched.');
  if(!write){console.log('Dry run: no roster files written');return;}
  if(process.env.LOSP_R2_ROSTERS_PUBLICATION_APPROVED!=='true')
    throw Error('Roster import publication disabled pending permissions review');
  // All validation completes before the first write. Write only approved
  // alliance files. The existing merge-rosters.mjs creates rosters.json.
  let freshness=await readMemberFreshness();
  for(const [key,update] of updates){
    await fs.writeFile('docs/data/rosters_'+key+'.json',
      JSON.stringify(update.rows,null,2)+'\n');
    freshness=updateAllianceFreshness(freshness,key,{
      rostersCapturedAt:update.capturedAt
    });
  }
  await fs.writeFile(MEMBER_FRESHNESS_PATH,JSON.stringify(freshness,null,2)+'\n');
  // Commit the checkpoint atomically with roster outputs in the workflow.
  // If Git push fails, none of the updates or this checkpoint are published.
  const next=advanceRosterImportState(publicationState,updates.keys(),window.campaign);
  await fs.writeFile(ROSTER_IMPORT_STATE_PATH,JSON.stringify(next,null,2)+'\n');
}
main().catch(e=>{console.error('Private R2 roster importer:',e.message);process.exitCode=1;});
