'use client';
import {collectionAchievements} from './lib/insights';
import HighlightOptions,{HighlightProvider,useCardHighlight,HighlightBadge} from './HighlightOptions';
import {highlightSettings} from './lib/highlights';
import {generatedPractice} from './lib/practice-plan';
import {BuildableDecks,ReplacementsPanel,DeckCompare,LegalityAlerts,Achievements} from './Insights';
import {MatchHistory,RecordMatch} from './PlayRecords';
import ReleaseUpdates from './ReleaseUpdates';
import {saveMatch,type PracticeNotes,type MatchRecord} from './lib/play-records';
import OfflineInstall from './OfflineInstall';
import StarterDeckPicker from './components/starter-deck-picker';
import {addStarterDeck,type StarterDeck} from './lib/starter-decks';
import GuidedDeck from './GuidedDeck';
import DeckAssembly from './DeckAssembly';
import GameTable from './GameTable';
import {AcrossDeckPanel,FormatPanel,VersionsPanel} from './DeckTools';
import {changeLabel,readHistory,writeHistory} from './lib/change-history';
import type {ChangePoint} from './lib/change-history';
import CollectionResolver from './components/collection-resolver';
import {APP_VERSION} from './lib/version';
import {homePageOptions,normalizeHomePage,type HomePage} from './lib/home-page';
import Modal from './components/modal';
import Guides from './components/guides';
import FavoriteButton from './components/favorite-button';
import ThemePicker,{normalizeTheme} from './ThemePicker';
import type {HolocronTheme} from './lib/model';
import {premierCards} from './lib/premier';
import {cardKindOptions,compareCards,orderedAspects,defaultQuickFilters,defaultSort,emptyFilters,kindsFromLegacyType,matchesCardKinds,sortLabels,sortRule} from './lib/card-display';
import type {CardFilters,QuickFilter,SortRule} from './lib/card-display';
import {nativeCall} from './lib/browser-actions';
import {loadLocal,saveLocal,WorkspaceConflict} from './lib/local-store';
import {cacheCatalog,readCachedCatalog} from './lib/catalog-store';
import {CardValueLabel,CardValueProvider,useCardValues,ValueSummary} from './lib/card-values';
import {explainSyncError,getRemoteCatalog,getRemoteWorkspace,getSyncAccount,loginAccount,logoutAccount,logoutAllAccounts,normalizeSyncUrl,putRemoteWorkspace,refreshRemoteCatalog,registerAccount,setSyncAccountCredentials,validateCatalog} from './lib/sync-api';
import {elapsedSync,readSyncSession} from './lib/sync-session';
import {affectedDecks,elapsedBackup} from './lib/workspace-extras';
import {validatePlayRecords} from './lib/play-records';
import {syncSnapshot} from './lib/workspace-sync';
import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {Box,Layers,Library,Search,Upload,Download,Plus,ArrowUpRight,Grid2X2,List,SlidersHorizontal,X,ChevronLeft,ChevronRight,Check,HardDrive,RotateCw,Trash2,Copy,BarChart3,Play,Bookmark,Minus,CheckCircle2,AlertCircle,ArrowDownUp,BookOpen,Shield,Package,Settings2,Wrench} from 'lucide-react';
import {Card,Catalog,Deck,Owned,Workspace,emptyWorkspace,parseCollection,mergeCollection,exportCollection,exportCardList,exportMassEntry,parseDeck,deckExport,forceTableDeckUrl,aspectPenalty,probability,deckWarnings,validateBackup,makeId,createBackup,toggleFavorite,matchesAspects,deckMembership,CollectionResolution,effectiveCollection,unresolvedCollection,setCollectionResolution,parseCollectionImport,applyCollectionImport,adjustEffectiveOwned} from './lib/model';
const colors:Record<string,string>={Vigilance:'#497db8',Command:'#44876c',Aggression:'#c95d51',Cunning:'#c29a39',Heroism:'#d9d7c9',Villainy:'#454a4c'};
const aspects=Object.keys(colors);
const siteVersion=`v${APP_VERSION} · standalone`;
const HOME_PAGE_KEY='holocron-home-page';
function readHomePage():HomePage{
 try{return normalizeHomePage(localStorage.getItem(HOME_PAGE_KEY))}catch{return 'catalog'}
}
function readStoredSyncSession(){
 try{
  if(localStorage.getItem('holocron-sync-email')){
   localStorage.removeItem('holocron-sync-token');localStorage.removeItem('holocron-sync-email');localStorage.removeItem('holocron-sync-user-id');localStorage.removeItem('holocron-sync-auth-url');
   return null;
  }
  return readSyncSession(localStorage,normalizeSyncUrl);
 }catch{return null}
}
function readStoredSyncUsername(){
 try{return localStorage.getItem('holocron-sync-username')||''}catch{return ''}
}
function storeSyncUsername(username:string){
 try{localStorage.setItem('holocron-sync-username',username)}catch{}
}
type SyncStatusRecord={lastSyncedAt:string;localRevision:number;remoteRevision:number};
function readSyncStatus(base:string,userId:number):SyncStatusRecord|null{
 if(!userId)return null;
 try{
  const value=JSON.parse(localStorage.getItem(`holocron-sync-status:${normalizeSyncUrl(base)}:${userId}`)||'null');
  if(!value||typeof value.lastSyncedAt!=='string'||!Number.isSafeInteger(value.localRevision)||!Number.isSafeInteger(value.remoteRevision)||!Number.isFinite(Date.parse(value.lastSyncedAt)))return null;
  return value;
 }catch{return null}
}
function defaultSyncServer(){
 return ['localhost','127.0.0.1','[::1]'].includes(location.hostname)||location.hostname.endsWith('.ts.net')?'':location.origin;
}
function aspectGroup(card:Card){
 return orderedAspects(card.aspects).join(' / ')||'Neutral';
}
const count=(a:{count:number}[])=>a.reduce((s,x)=>s+x.count,0);
const label=(c?:Card)=>c?c.name+(c.subtitle?' · '+c.subtitle:''):'Choose a card';
async function download(name:string,data:string){
 try{return await nativeCall('export',{name,data})}
 catch(error){alert(error instanceof Error ? error.message : 'Unable to save the file');return false}
}
function Dots({values}:{values:string[]}){const aspects=orderedAspects(values);return <span className="dots" role="img" aria-label={aspects.length?'Aspects: '+aspects.join(', '):'No aspects'}>{aspects.map((a,i)=><span key={a+i} title={a} style={{background:colors[a]||'#aaa'}}/>)}</span>}
function Art({card,back=false,onClick}:{card:Card;back?:boolean;onClick?:()=>void}){const {highlight,style:highlightStyle}=useCardHighlight(card);const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[card.id,back]);return <div data-highlight={highlight?highlightStyle:undefined} style={highlight?{'--highlight-color':highlight.color} as React.CSSProperties:undefined} title={highlight?.label} data-rarity={card.rarity} className={'art '+(['Leader','Base'].includes(card.type)&&!back?'horizontal':'')} onClick={onClick}><HighlightBadge highlight={highlight}/>{!failed?<span className="art-face"><img loading="lazy" src={back&&card.back?card.back:card.image} alt={label(card)+(back?' — reverse':'')} onError={()=>setFailed(true)}/></span>:<div className="art-fallback"><Box size={28}/><strong>{card.name}</strong><p>{card.text}</p><small>Artwork unavailable · {card.id}</small></div>}</div>}
function CardKindPicker({value,onChange}:{value:string[];onChange:(next:string[])=>void}){
 const selected=cardKindOptions.filter(option=>value.includes(option.value));
 const summary=selected.length===0?'All':selected.length===1?selected[0].label:`${selected.length} selected`;
 return <details className="aspect-picker card-kind-picker"><summary>Card kind · {summary}</summary><div role="group" aria-label="Card kinds">{cardKindOptions.map(option=><label key={option.value}><input type="checkbox" checked={value.includes(option.value)} onChange={()=>onChange(value.includes(option.value)?value.filter(kind=>kind!==option.value):[...value,option.value])}/>{option.label}</label>)}<button type="button" onClick={()=>onChange([])}>All card kinds</button></div></details>;
}
const workspaceKey = 'standalone';
export default function Home(){
 const [homePage,setHomePage]=useState<HomePage>(readHomePage);
 const [catalog,setCatalog]=useState<Catalog|null>(null),[workspace,setWorkspace]=useState<Workspace>(emptyWorkspace),[loaded,setLoaded]=useState(false),[status,setStatus]=useState('Loading local workspace'),[error,setError]=useState(''),[favoriteView,setFavoriteView]=useState('cards'),[tab,setTab]=useState<string>(readHomePage),[deckId,setDeckId]=useState(''),[deckView,setDeckView]=useState('cards'),[q,setQ]=useState(''),[aspect,setAspect]=useState<string[]>([]),[aspectMode,setAspectMode]=useState('any'),[listId,setListId]=useState(''),[listCard,setListCard]=useState<Card|null>(null),[listName,setListName]=useState(''),[theme,setTheme]=useState<HolocronTheme>(()=>{try{return normalizeTheme(localStorage.getItem('holocron-theme'))}catch{return 'dark'}}),[kinds,setKinds]=useState<string[]>([]),[set,setSet]=useState(''),[keyword,setKeyword]=useState(''),[trait,setTrait]=useState(''),[rarity,setRarity]=useState(''),[finish,setFinish]=useState(''),[variant,setVariant]=useState(''),[arena,setArena]=useState(''),[ability,setAbility]=useState(''),[artist,setArtist]=useState(''),[maxCost,setMaxCost]=useState(''),[minPower,setMinPower]=useState(''),[minHp,setMinHp]=useState(''),[onlyOwned,setOnlyOwned]=useState(false),[onlyUnowned,setOnlyUnowned]=useState(false),[premierOnly,setPremierOnly]=useState(false),[allPrintings,setAllPrintings]=useState(false),[view,setView]=useState('grid'),[size,setSize]=useState(240),[advanced,setAdvanced]=useState(false),[limit,setLimit]=useState(48),[detail,setDetail]=useState<Card|null>(null),[flipped,setFlipped]=useState(false),[tileBacks,setTileBacks]=useState<Record<string,boolean>>({}),[modal,setModal]=useState(''),[importText,setImportText]=useState(''),[importType,setImportType]=useState('collection'),[importMode,setImportMode]=useState('add'),[preview,setPreview]=useState<any>(null),[notice,setNotice]=useState(''),[editName,setEditName]=useState(''),[draws,setDraws]=useState(6),[copies,setCopies]=useState(3),[section,setSection]=useState<'deck'|'sideboard'>('deck');
 const [starterPickerOpen,setStarterPickerOpen]=useState(false);
 const [starterInitialId,setStarterInitialId]=useState('');
 const [syncOpen,setSyncOpen]=useState(false);
 const [syncUrl,setSyncUrl]=useState(()=>{try{return localStorage.getItem('holocron-sync-url')||defaultSyncServer()}catch{return defaultSyncServer()}});
 const [syncUsername,setSyncUsername]=useState(readStoredSyncUsername);
 const [syncPassword,setSyncPassword]=useState('');
 const [syncPasswordConfirm,setSyncPasswordConfirm]=useState('');
 const [syncInviteCode,setSyncInviteCode]=useState('');
 const [syncAuthMode,setSyncAuthMode]=useState<'login'|'register'>('login');
 const [syncAccountUsername,setSyncAccountUsername]=useState<string|null>(null);
 const [syncAccountLoaded,setSyncAccountLoaded]=useState(false);
 const [syncToken,setSyncToken]=useState(()=>readStoredSyncSession()?.token||'');
 const [syncUserId,setSyncUserId]=useState(()=>readStoredSyncSession()?.userId||0);
 const [syncStatus,setSyncStatus]=useState<SyncStatusRecord|null>(()=>readSyncStatus(syncUrl,syncUserId));
 const [syncBusy,setSyncBusy]=useState(false);
 const [syncMessage,setSyncMessage]=useState('');
 const [syncFailed,setSyncFailed]=useState(false);
 const [remoteConflict,setRemoteConflict]=useState<{revision:number;updatedAt:string;data:Workspace}|null>(null);
 const [autoSync,setAutoSync]=useState(()=>{try{return localStorage.getItem('holocron-auto-sync')==='true'}catch{return false}});
 const [autoRetry,setAutoRetry]=useState(0);
 const [lastBackup,setLastBackup]=useState(()=>{try{return localStorage.getItem('holocron-last-backup')}catch{return null}});
 const [backupClock,setBackupClock]=useState(Date.now());
 const [catalogChanges,setCatalogChanges]=useState<{deckId:string;name:string;changed:string[]}[]>([]);
 const catalogComparison=useRef<{before:Catalog;after:Catalog}|null>(null);
 const [forceMatch,setForceMatch]=useState<MatchRecord|null>(null);
 const [forceMatchOpen,setForceMatchOpen]=useState(false);
 const forceAway=useRef(false);
 const forceMatchPending=useRef(false);
 const syncInFlight=useRef(false);
 const resolvingSync=useRef(false);
 const autoAttempt=useRef('');
 useEffect(()=>{const timer=window.setInterval(()=>setBackupClock(Date.now()),60000);return()=>window.clearInterval(timer)},[]);
 useEffect(()=>{const online=()=>{autoAttempt.current='';setAutoRetry(value=>value+1)};window.addEventListener('online',online);return()=>window.removeEventListener('online',online)},[]);
 useEffect(()=>{if(loaded&&catalogComparison.current){const {before,after}=catalogComparison.current;setCatalogChanges(affectedDecks(before,after,current.current.decks));catalogComparison.current=null}},[loaded,catalog]);
 useEffect(()=>{
  try{
   const raw=sessionStorage.getItem('holocron-force-match');
   if(raw){const match=validatePlayRecords({practice:[],matches:[JSON.parse(raw)]}).matches[0];forceMatchPending.current=true;setForceMatch(match);setForceMatchOpen(true)}
  }catch{setError('The pending ForceTable result could not be restored.')}
 },[]);
 useEffect(()=>{
  const visibility=()=>{if(!forceMatchPending.current)return;if(document.visibilityState==='hidden')forceAway.current=true;else if(forceAway.current){forceAway.current=false;setForceMatchOpen(true)}};
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('focus',visibility);
  return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',visibility)};
 },[]);
 useEffect(()=>{const storage=navigator.storage;if(storage?.persist)void storage.persist().catch(()=>false)},[]);
 useEffect(()=>{
  if(!syncOpen||!syncToken){setSyncAccountLoaded(false);return}
  let active=true;
  setSyncAccountLoaded(false);
  void getSyncAccount(normalizeSyncUrl(syncUrl),syncToken).then(account=>{
   if(active){
    setSyncAccountUsername(account.username);setSyncAccountLoaded(true);
    if(account.username){setSyncUsername(account.username);storeSyncUsername(account.username)}
   }
  }).catch(error=>{
   if(!active)return;
   setSyncAccountLoaded(true);
   if(discardExpiredSyncSession(error))setSyncMessage('This sign-in expired. Sign in again with your username and password.');
   else setSyncMessage(error instanceof Error?error.message:'Unable to check this account.');
  });
  return()=>{active=false};
 },[syncOpen,syncToken,syncUrl]);
 useEffect(()=>{if(!loaded||!catalog)return;const earned=collectionAchievements(workspace,catalog).filter(a=>a.earned&&!workspace.achievementUnlocks?.[a.id]);if(earned.length)update({...current.current,achievementUnlocks:{...current.current.achievementUnlocks,...Object.fromEntries(earned.map(a=>[a.id,new Date().toISOString()]))}},false,false)},[loaded,catalog,workspace.collection,workspace.resolutions,workspace.decks,workspace.achievementUnlocks]);
 function importStarter(starter:StarterDeck){try{const result=addStarterDeck(current.current,starter);if(!result.existing&&!update(result.workspace))return 'The deck could not be saved. Please resolve the workspace save error and try again.';setStarterPickerOpen(false);setFolderFilter('');setSection('deck');nav('deck');setDeckId(result.deck.uid);setDeckView('cards');setView('grid');resetFilters();setNotice(result.existing?'Opened your existing deck.':'Starter added to My decks. Collection quantities are unchanged.');return undefined}catch(error){return error instanceof Error?error.message:'Unable to import starter deck'}}
 const [collectionCard,setCollectionCard]=useState<Card|null>(null);
 const [toolsDeckId,setToolsDeckId]=useState(()=>{try{return localStorage.getItem('holocron-tools-deck')||''}catch{return ''}});
 const [toolsMode,setToolsMode]=useState<'practice'|'live'>(()=>{try{return localStorage.getItem('holocron-tools-mode')==='live'?'live':'practice'}catch{return 'practice'}});
 const [toolsPanel,setToolsPanel]=useState('game');
 const openSavedDeck=(deck:Deck)=>{nav('deck');setDeckId(deck.uid);setDeckView('cards')};
 function savePractice(notes:PracticeNotes){return update({...current.current,playRecords:{matches:current.current.playRecords?.matches??[],practice:[...(current.current.playRecords?.practice??[]).filter(p=>p.deckId!==notes.deckId),notes]}})}
 function recordMatch(record:MatchRecord){return update({...current.current,playRecords:saveMatch(current.current.playRecords,record)})}
 const optionsRef=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{try{localStorage.setItem('holocron-tools-deck',toolsDeckId);localStorage.setItem('holocron-tools-mode',toolsMode)}catch{}},[toolsDeckId,toolsMode]);
 useEffect(()=>{window.scrollTo(0,0)},[tab,deckId,deckView,toolsPanel]);
 const [importConfirmed,setImportConfirmed]=useState(false);
 const importInProgress=useRef(false);
 const [massEntry,setMassEntry]=useState<{name:string;text:string;unmatched:string[];copyError?:boolean}|null>(null);
 useEffect(()=>{
  if(!notice||modal==='import')return;
  const timeout=window.setTimeout(()=>setNotice(''),6000);
  return ()=>window.clearTimeout(timeout);
 },[notice,modal]);
 const cardColumns = workspace.settings?.cardColumns ?? 0;
 const sort = workspace.settings?.cardSort ?? defaultSort;
 const quickFilters = workspace.settings?.quickFilters ?? defaultQuickFilters;
 const showDeckMembership = workspace.settings?.showDeckMembership ?? false;
 const cardHighlights=highlightSettings(workspace.settings);
 const [presetId,setPresetId] = useState('');
 const [presetName,setPresetName] = useState('');
 useEffect(()=>{const s=workspace.settings;if(s?.theme)setTheme(s.theme);if(s?.view)setView(s.view);if(s?.size)setSize(s.size)},[workspace.settings]);
 function preferences(settings:NonNullable<Workspace['settings']>){update({...current.current,settings:{theme,view:view as 'grid'|'table'|'large',size,...current.current.settings,...settings}})}
 useEffect(()=>{document.documentElement.dataset.theme=theme==='light'?'light':'dark';document.documentElement.dataset.palette=theme;try{localStorage.setItem('holocron-theme',theme)}catch{}},[theme]);
 const [resolvingId,setResolvingId]=useState<string|null>(null);
 const [resolutionHistoryOpen,setResolutionHistoryOpen]=useState(false);
 const [deckListView,setDeckListView]=useState<'images'|'rows'>('images');
 const [historyItems,setHistoryItems]=useState<ChangePoint[]>([]);
 const [historyOpen,setHistoryOpen]=useState(false);
 const historyRef=useRef<ChangePoint[]>([]);
const revision=useRef(0),pending=useRef<Workspace|null>(null),saving=useRef(false),blocked=useRef(false),current=useRef(workspace),catalogDate=useRef(0);
 useEffect(()=>{
  let cancelled=false;
  void (async()=>{
   const response=await fetch('./catalog.json');
   if(!response.ok)throw Error('Could not load the bundled catalog.');
   const bundled=validateCatalog(await response.json());
   let latest=bundled;
   try{
    const cached=await readCachedCatalog();
    if(cached){
     const validated=validateCatalog(cached);
     if(Date.parse(validated.updated)>Date.parse(bundled.updated)) latest=validated;
     else await cacheCatalog(bundled);
    }
   }catch(error){if(!cancelled)setError(error instanceof Error?error.message:'The cached catalog could not be read.')}
   if(cancelled)return;
   catalogDate.current=Date.parse(latest.updated)||0;
   setCatalog(latest);
   let endpoint='';
   try{endpoint=localStorage.getItem('holocron-sync-url')||defaultSyncServer()}catch{endpoint=defaultSyncServer()}
   if(!endpoint)return;
   try{
    const refreshed=await getRemoteCatalog(normalizeSyncUrl(endpoint));
    if(Date.parse(refreshed.updated)>catalogDate.current){
     const previous=new Map(latest.cards.map(card=>[card.id,card]));
     const refreshedIds=new Set(refreshed.cards.map(card=>card.id));
     const merged={...refreshed,cards:[
      ...refreshed.cards.map(card=>({...card,image:previous.get(card.id)?.image||card.image,back:previous.get(card.id)?.back||card.back})),
      ...latest.cards.filter(card=>!refreshedIds.has(card.id)),
     ]};
     await cacheCatalog(merged);
     catalogComparison.current={before:latest,after:refreshed};
     catalogDate.current=Date.parse(merged.updated)||catalogDate.current;
     if(!cancelled)setCatalog(merged);
    }
   }catch(error){if(!cancelled)setError(error instanceof Error?error.message:'Unable to refresh the card catalog.')}
  })().catch(error=>{if(!cancelled)setError(error instanceof Error?error.message:'Could not load the card catalog.')});
  loadLocal().then(record=>{
   if(cancelled)return;
   current.current=record.data;
   revision.current=record.revision;
   setWorkspace(record.data);
   historyRef.current=readHistory(localStorage,workspaceKey,record.revision);
   setHistoryItems(historyRef.current);
   setLoaded(true);
   setStatus('Saved on this device');
  }).catch(error=>{if(!cancelled){setError(error.message);setStatus('Workspace unavailable')}});
  return ()=>{cancelled=true};
 },[]);
 useEffect(()=>{
  function guard(event:BeforeUnloadEvent){
   if(pending.current||saving.current){event.preventDefault();event.returnValue=''}
  }
  window.addEventListener('beforeunload',guard);
  return ()=>window.removeEventListener('beforeunload',guard);
 },[]);
 async function flush(){
  if(saving.current||blocked.current||!pending.current)return;
  saving.current=true;
  const data=pending.current;
  const history=historyRef.current;
  pending.current=null;
  setStatus('Saving…');
  try{
   const record=await saveLocal(data,revision.current);
   revision.current=record.revision;
   try{writeHistory(localStorage,workspaceKey,record.revision,history)}catch{}
   setStatus('Saved on this device');
   setError('');
  }catch(error){
   blocked.current=error instanceof WorkspaceConflict;
   pending.current??=data;
   setStatus('Unsaved changes');
   setError(error instanceof Error?error.message:'Unable to save this workspace.');
   return;
  }finally{
   saving.current=false;
  }
  if(pending.current)void flush();
 }
 function update(next:Workspace){
  if(!loaded||blocked.current||resolvingSync.current){if(resolvingSync.current)setError('Wait for the cloud conflict to finish resolving before editing.');return false}
  if(next!==current.current){
   const label=changeLabel(current.current,next),at=new Date().toISOString(),previous=historyRef.current[0];
   const point={at,label,before:current.current};
   historyRef.current=previous?.label===label&&Date.now()-Date.parse(previous.at)<2000
    ?[{...previous,at},...historyRef.current.slice(1)]
    :[point,...historyRef.current].slice(0,8);
   setHistoryItems(historyRef.current);
  }
  queueSave(next);
  return true;
 }
 function queueSave(next:Workspace){
  current.current=next;
  setWorkspace(next);
  pending.current=next;
  void flush();
 }
 function restoreHistory(index:number){
  const point=historyRef.current[index];
  if(!point||!loaded||blocked.current||resolvingSync.current)return;
  historyRef.current=[{at:new Date().toISOString(),label:'Before restore',before:current.current},...historyRef.current.filter((_,i)=>i!==index)].slice(0,8);
  setHistoryItems(historyRef.current);
  queueSave(point.before);
  setNotice('Workspace restored. The previous state is available in History.');
 }

 const favorites=workspace.favorites||{cards:[],decks:[]};
 function favorite(kind:'cards'|'decks',id:string){update(toggleFavorite(current.current,kind,id))}
 function cardStar(c:Card,position=''){return <><FavoriteButton className={position} active={favorites.cards.includes(c.id)} label={label(c)+' '+c.id} disabled={!loaded} onClick={()=>favorite('cards',c.id)}/><CardValueLabel card={c}/></>}
 const lists=workspace.lists||[];
 function createList(){const name=listName.trim();if(!name)return;const list={uid:makeId(),name,cards:listCard?[listCard.id]:[]};update({...current.current,lists:[...(current.current.lists||[]),list]});setListId(list.uid);setListName('');setListCard(null);setNotice('Created '+name)}
 function listButton(c:Card){return <button className="add-list" disabled={!loaded} aria-label={'Add '+c.name+' to a list'} onClick={()=>{setListName('');setListCard(c)}}><List size={15}/>List</button>}
 function membership(c:Card,compact=false){
  const decks=deckMembership(c,workspace.decks,byId);
  const links=<div className="membership">{decks.map(d=><button key={d.uid} onClick={()=>{nav('deck');setDeckId(d.uid);setDeckView('cards')}}>{d.name}</button>)}</div>;
  if(compact)return decks.length>0?<details key={String(showDeckMembership)} className="card-membership" open={showDeckMembership}><summary>In {decks.length} {decks.length===1?'deck':'decks'}</summary>{links}</details>:null;
  return decks.length?links:<span className="muted">No decks</span>;
 }
 const [folderFilter,setFolderFilter]=useState('');
 const [folderName,setFolderName]=useState('');
 const [deleteDeckId,setDeleteDeckId]=useState('');
 const folders=workspace.settings?.deckFolders??[];
 const folderByDeck=new Map(folders.flatMap(folder=>folder.deckIds.map(id=>[id,folder.uid] as const)));
 const selectedFolder=folders.find(folder=>folder.uid===folderFilter);
 const deckToDelete=workspace.decks.find(deck=>deck.uid===deleteDeckId);
 function createFolder(){
  const name=folderName.trim();
  if(!name||folders.length>=500)return;
  if(folders.some(folder=>folder.name.toLowerCase()===name.toLowerCase())){setNotice('A folder with that name already exists.');return}
  preferences({deckFolders:[...folders,{uid:makeId(),name,deckIds:[]}]});
  setFolderName('');
 }
 function moveDeckToFolder(deckId:string,folderId:string){
  const currentFolders=current.current.settings?.deckFolders??[];
  preferences({deckFolders:currentFolders.map(folder=>({
   ...folder,deckIds:[...folder.deckIds.filter(id=>id!==deckId),...(folder.uid===folderId?[deckId]:[])],
  }))});
 }
 function askToDeleteDeck(id:string){setDeleteDeckId(id);setModal('delete')}
 function deleteDeck(){
  if(!deckToDelete)return;
  const previous=current.current;
  const id=deckToDelete.uid;
  const next={...previous,decks:previous.decks.filter(deck=>deck.uid!==id),deckVersions:(previous.deckVersions??[]).filter(version=>version.deckId!==id),
   ...(previous.favorites&&{favorites:{...previous.favorites,decks:previous.favorites.decks.filter(uid=>uid!==id)}}),
   ...(previous.settings?.deckFolders&&{settings:{...previous.settings,deckFolders:previous.settings.deckFolders.map(folder=>({...folder,deckIds:folder.deckIds.filter(uid=>uid!==id)}))}}),
  };
  if(update(next)){
   setModal('');
   setDeleteDeckId('');
   if(tab==='deck')nav('decks');
  }
 }
 const visibleDecks=workspace.decks.filter(deck=>tab==='favorites'?favorites.decks.includes(deck.uid):
  folderFilter==='unfiled'?!folderByDeck.has(deck.uid):!selectedFolder||folderByDeck.get(deck.uid)===selectedFolder.uid);
 const showDecks=tab==='decks'||tab==='favorites'&&favoriteView==='decks';
 const showCardBrowser=tab==='catalog'||tab==='collection'||tab==='lists'||tab==='favorites'&&favoriteView==='cards'||tab==='deck'&&['cards','build'].includes(deckView);
 const cards=catalog?.cards||[];const byId=useMemo(()=>new Map(cards.map(c=>[c.id,c])),[catalog]);
 const premierIds=useMemo(()=>premierCards(cards,new Date(),workspace.formatRules),[catalog,workspace.formatRules]);
 const collection=useMemo(()=>effectiveCollection(workspace),[workspace.collection,workspace.resolutions]);
 const cardValues=useCardValues(workspace.settings?.showCardValues??false,collection,byId,syncToken);
 const owned=useMemo(()=>{const m=new Map<string,number>();for(const x of collection){const key=byId.get(x.id)?.core||x.id;m.set(key,(m.get(key)||0)+x.count)}return m},[collection,byId]);
 const foils = useMemo(() => {
  const totals = new Map<string, number>();
  for (const item of collection) if (item.foil) totals.set(item.id, (totals.get(item.id) ?? 0) + item.count);
  return totals;
 }, [collection]);
 const deckCores=useMemo(()=>new Set(workspace.decks.flatMap(d=>[d.leader,d.base,...d.deck.map(e=>e.id),...d.sideboard.map(e=>e.id)]).filter(Boolean).map(id=>byId.get(id)?.core??id)),[workspace.decks,byId]);
 useEffect(()=>{if(!loaded||!catalog)return;const missing=workspace.decks.filter(d=>!current.current.playRecords?.practice.some(p=>p.deckId===d.uid));if(missing.length)update({...current.current,playRecords:{matches:current.current.playRecords?.matches??[],practice:[...(current.current.playRecords?.practice??[]).filter(p=>current.current.decks.some(d=>d.uid===p.deckId)),...missing.map(d=>generatedPractice(d,byId))]}},false,false)},[loaded,catalog,workspace.decks]);
 const ownedExact=(id:string)=>count(collection.filter(x=>x.id===id));
 const active=workspace.decks.find(d=>d.uid===deckId);
 const toolDeck=workspace.decks.find(d=>d.uid===toolsDeckId);
 const leader=active?byId.get(active.leader):undefined,base=active?byId.get(active.base):undefined;
 function editDeck(fn:(d:Deck)=>Deck){if(active)update({...current.current,decks:current.current.decks.map(d=>d.uid===active.uid?fn(d):d)})}
 const activeVersions=(workspace.deckVersions??[]).filter(version=>version.deckId===deckId).sort((a,b)=>b.savedAt.localeCompare(a.savedAt));
 function saveVersion(name:string){if(!active||activeVersions.length>=30||((current.current.deckVersions??[]).length>=200)){setNotice('Deck version limit reached. Delete an older version first.');return}const version={uid:makeId(),deckId:active.uid,name:name.slice(0,100),savedAt:new Date().toISOString(),deck:structuredClone(active)};if(update({...current.current,deckVersions:[...(current.current.deckVersions??[]),version]}))setNotice('Deck version saved and included in backups.')}
 function restoreVersion(version:typeof activeVersions[number]){if(!active)return;if((current.current.deckVersions??[]).length>=200){setNotice('Delete an older version before restoring.');return}const checkpoint={uid:makeId(),deckId:active.uid,name:'Before restore',savedAt:new Date().toISOString(),deck:structuredClone(active)};update({...current.current,deckVersions:[...(current.current.deckVersions??[]),checkpoint],decks:current.current.decks.map(d=>d.uid===active.uid?{...structuredClone(version.deck),uid:active.uid}:d)})}
 function deleteVersion(version:typeof activeVersions[number]){update({...current.current,deckVersions:(current.current.deckVersions??[]).filter(v=>v.uid!==version.uid)})}
 function newDeck(){const d:Deck={uid:makeId(),name:editName.trim()||'Untitled deck',author:'Holocron',leader:'',base:'',deck:[],sideboard:[],notes:''};update({...current.current,decks:[...current.current.decks,d]});setDeckId(d.uid);setTab('deck');setDeckView('guided');setModal('');setEditName('');resetFilters()}
 function add(c:Card,delta=1){if(!active){setNotice('Open or create a deck first.');return}const id=c.canonical||c.id;if(c.type==='Leader'){editDeck(d=>({...d,leader:id}));return}if(c.type==='Base'){editDeck(d=>({...d,base:id}));return}if(!['Unit','Event','Upgrade'].includes(c.type))return;editDeck(d=>{const a=[...d[section]],i=a.findIndex(x=>x.id===id);if(i<0&&delta>0)a.push({id,count:1});else if(i>=0)a[i]={...a[i],count:Math.max(0,a[i].count+delta)};return {...d,[section]:a.filter(x=>x.count>0)}})}
 function adjustOwned(c:Card,foil:boolean,delta:number){update(adjustEffectiveOwned(current.current,c.id,foil,delta))}
 function applyFilters(filters: CardFilters) {
  setQ(filters.q);
  setAspect(filters.aspect);
  setAspectMode(filters.aspectMode);
  setKinds(filters.kinds?.length?filters.kinds:kindsFromLegacyType(filters.type,filters.arena));
  setSet(filters.set);
  setKeyword(filters.keyword);
  setTrait(filters.trait);
  setRarity(filters.rarity);
  setFinish(filters.finish);
  setVariant(filters.variant);
  setArena(filters.arena);
  setAbility(filters.ability);
  setArtist(filters.artist);
  setMaxCost(filters.maxCost);
  setMinPower(filters.minPower);
  setMinHp(filters.minHp);
  setOnlyOwned(filters.onlyOwned);
  setOnlyUnowned(!filters.onlyOwned&&!!filters.onlyUnowned);
  setPremierOnly(filters.premierOnly ?? false);
  setAllPrintings(filters.allPrintings);
  setLimit(48);
 }
 function resetFilters(){applyFilters(emptyFilters)}
 function openQuickFilter(preset: QuickFilter) {
  nav(preset.scope);
  applyFilters(preset.filters);
  setPresetId(preset.id);
  setPresetName(preset.name);
 }
 function saveQuickFilter(replace: boolean) {
  const name = presetName.trim();
  if (!name || (replace ? !presetId : quickFilters.length >= 30)) return;
  const preset: QuickFilter = {
   id: replace ? presetId : makeId(), name, scope: tab === 'collection' ? 'collection' : 'catalog',
   filters: {q,aspect,aspectMode,type:'',kinds,set,keyword,trait,rarity,finish,variant,arena,ability,artist,maxCost,minPower,minHp,onlyOwned,onlyUnowned,premierOnly,allPrintings},
  };
  preferences({quickFilters: replace ? quickFilters.map(item => item.id === preset.id ? preset : item) : [...quickFilters, preset]});
  setPresetId(preset.id);
  setPresetName(name);
 }
 function changeSort(index: number, key: string) {
  const next = [...sort];
  if (!key) next.splice(index, 1);
  else {
   const other=next.findIndex(rule=>rule.key===key);
   if(other===index)return;
   if(other>=0&&next[index]) [next[index],next[other]]=[next[other],next[index]];
   else if(other>=0)return;
   else next[index]=sortRule(key as SortRule['key']);
  }
  preferences({cardSort: next});
 }
 function nav(t:string){setTab(t);resetFilters();setDeckId('')}
 function chooseHomePage(value:HomePage){setHomePage(value);try{localStorage.setItem(HOME_PAGE_KEY,value)}catch{}}
 function optionAction(action:()=>void){action();if(optionsRef.current)optionsRef.current.open=false}
 useEffect(()=>{const close=(event:MouseEvent)=>{if(optionsRef.current&&!optionsRef.current.contains(event.target as Node))optionsRef.current.open=false};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&optionsRef.current)optionsRef.current.open=false};document.addEventListener('click',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('click',close);document.removeEventListener('keydown',escape)}},[]);
 function resetImportPreview(){setPreview(null);setImportConfirmed(false)}
 function openImport(kind='collection'){setImportType(kind);setImportMode('add');setImportText('');resetImportPreview();importInProgress.current=false;setModal('import');setNotice('')}
 function validateImport(){setImportConfirmed(false);try{let data:any;if(importType==='collection')data=parseCollectionImport(importText);else if(importType==='deck')data=parseDeck(importText);else{const b=JSON.parse(importText);if(b.format!=='holocron-backup-v1'||!Array.isArray(b.data?.collection)||!Array.isArray(b.data?.decks))throw Error('Not a Holocron backup');data=b.data; // Validate through the same public interchange parsers.
 data=validateBackup(data,byId)}
 const refs: string[]=importType==='collection'?unresolvedCollection({...current.current,collection:data.collection,resolutions:data.resolutions},byId).map((x:Owned)=>x.id):importType==='deck'?[data.leader,data.base,...data.deck.map((x:any)=>x.id),...data.sideboard.map((x:any)=>x.id)]:[];setPreview({data,unknown:[...new Set(refs.filter(id=>!byId.has(id)))]});setNotice('')}catch(e:any){setPreview(null);setNotice(e.message)}}
 function importConfirmationText(){if(!preview)return '';if(importType==='collection'){const incoming=count(preview.data.collection),existing=count(current.current.collection);return importMode==='add'?`Add ${incoming.toLocaleString()} copies to the ${existing.toLocaleString()} already in my collection. Importing this file again will add them again.`:`Replace my current ${existing.toLocaleString()} copies with the ${incoming.toLocaleString()} copies in this file.`}return importType==='deck'?`Add “${preview.data.name}” to my decks. My collection quantities will not change.`:'Replace my current collection, decks, lists, and favorites with this full backup.'}
 function importActionLabel(){return importType==='collection'?(importMode==='add'?'Accept and add to collection':'Accept and replace collection'):importType==='deck'?'Accept and add deck':'Accept and restore backup'}
 function applyImport(){if(!preview||!importConfirmed||importInProgress.current)return;importInProgress.current=true;try{const d=preview.data;let next:Workspace;if(importType==='collection')next=applyCollectionImport(current.current,d,importMode as 'add'|'replace',byId);else if(importType==='deck')next={...current.current,decks:[...current.current.decks,d]};else next=d;if(!update(next)){importInProgress.current=false;return}if(importType==='deck'){setDeckId(d.uid);setTab('deck');setDeckView('cards')}setModal('');resetImportPreview();setNotice('Import complete. Your changes are being saved.');if(importType==='collection'){setTab('collection');setDeckId('');resetFilters()}}catch(e:any){importInProgress.current=false;setNotice(e.message)}}
 async function copyDeck(){if(!active)return;try{const text=JSON.stringify(deckExport(active),null,2);await nativeCall('copy',{text});setNotice('SWUDB JSON copied.')}catch{setNotice('Clipboard unavailable. Use SWUDB JSON to download the file.')}}
 function exportDeck(){if(!active)return;try{download(active.name.replace(/[^a-z0-9-]/gi,'_')+'_SWUDB.json',JSON.stringify(deckExport(active),null,2))}catch(e:any){setNotice(e.message)}}
 async function backup(){if(!loaded){setError('Wait for your collection to load before exporting a backup.');return}const file=createBackup(current.current);if(await download(file.name,file.text)){const at=new Date().toISOString();setLastBackup(at);setBackupClock(Date.now());try{localStorage.setItem('holocron-last-backup',at)}catch{setError('Backup exported, but its time could not be saved on this device.')}setNotice('Backup: '+file.name+'. On iPhone or iPad, choose Save to Files → iCloud Drive. Restore with Import collection → Full backup.')}}
 function saveSyncEndpoint(){
  const base=normalizeSyncUrl(syncUrl),previous=localStorage.getItem('holocron-sync-url')||'';
  let previousBase='';
  try{if(previous)previousBase=normalizeSyncUrl(previous)}catch{}
  localStorage.setItem('holocron-sync-url',base);
  setSyncUrl(base);
  if(previous&&previousBase!==base){
   localStorage.removeItem('holocron-sync-token');localStorage.removeItem('holocron-sync-email');localStorage.removeItem('holocron-sync-user-id');localStorage.removeItem('holocron-sync-auth-url');
   localStorage.removeItem('holocron-sync-username');setSyncUsername('');
   setSyncPassword('');setSyncPasswordConfirm('');setSyncInviteCode('');
   setSyncToken('');setSyncUserId(0);setSyncAccountUsername(null);setSyncAccountLoaded(false);setSyncStatus(null);setRemoteConflict(null);
  }
  return base;
 }
  function syncAuthMatches(base:string){
   try{return normalizeSyncUrl(localStorage.getItem('holocron-sync-auth-url')||'')===base}catch{return false}
  }
 function discardExpiredSyncSession(error:unknown){
  if((error as Error&{status?:number}).status!==401)return false;
  localStorage.removeItem('holocron-sync-token');localStorage.removeItem('holocron-sync-email');localStorage.removeItem('holocron-sync-user-id');localStorage.removeItem('holocron-sync-auth-url');
  setSyncToken('');setSyncUserId(0);setSyncAccountUsername(null);setSyncAccountLoaded(false);setRemoteConflict(null);
  return true;
 }
 async function syncAccount(action:'login'|'register'){
  setSyncBusy(true);setSyncMessage('');
  try{
   const base=saveSyncEndpoint();
   if(syncPassword!==syncPasswordConfirm&&action==='register')throw Error('The passwords do not match.');
   if(action==='register'){
    const result=await registerAccount(base,syncUsername,syncPassword,syncInviteCode);
    localStorage.setItem('holocron-sync-token',result.token);localStorage.setItem('holocron-sync-user-id',String(result.user.id));localStorage.setItem('holocron-sync-auth-url',base);
    storeSyncUsername(syncUsername.trim().toLowerCase());
    localStorage.removeItem('holocron-sync-email');
    setSyncToken(result.token);setSyncUserId(result.user.id);setSyncAccountUsername(syncUsername.trim().toLowerCase());setSyncAccountLoaded(true);setSyncStatus(null);
    setSyncPassword('');setSyncPasswordConfirm('');setSyncInviteCode('');
    setSyncMessage('Account created. Use this username and password on your own devices.');
   }else{
    const result=await loginAccount(base,syncUsername,syncPassword);
    localStorage.setItem('holocron-sync-token',result.token);localStorage.setItem('holocron-sync-user-id',String(result.user.id));localStorage.setItem('holocron-sync-auth-url',base);
    storeSyncUsername(syncUsername.trim().toLowerCase());
    localStorage.removeItem('holocron-sync-email');
    setSyncToken(result.token);setSyncUserId(result.user.id);setSyncAccountUsername(syncUsername.trim().toLowerCase());setSyncAccountLoaded(true);setSyncStatus(readSyncStatus(base,result.user.id));
    setSyncPassword('');setSyncPasswordConfirm('');
    setSyncMessage('Signed in to your collection.');
   }
  }catch(error){setSyncMessage(explainSyncError(error,'Unable to connect to the sync server.'))}
  finally{setSyncBusy(false)}
 }
 async function addSyncAccountCredentials(){
  setSyncBusy(true);setSyncMessage('');
  try{
   const base=saveSyncEndpoint();
   if(!syncToken||!syncAuthMatches(base))throw Error('Sign in to your collection before setting up a login.');
   if(syncPassword!==syncPasswordConfirm)throw Error('The passwords do not match.');
   const result=await setSyncAccountCredentials(base,syncToken,syncUsername,syncPassword,syncInviteCode);
   storeSyncUsername(result.username||'');
   setSyncAccountUsername(result.username);setSyncAccountLoaded(true);setSyncPassword('');setSyncPasswordConfirm('');setSyncInviteCode('');
   setSyncMessage('Login saved for this collection. Use it on your other devices.');
  }catch(error){setSyncMessage(discardExpiredSyncSession(error)?'This sign-in expired. Sign in again with your username and password.':explainSyncError(error,'Unable to save the login.'))}
  finally{setSyncBusy(false)}
 }
 async function signOutSync(){
  setSyncBusy(true);setSyncMessage('');
  try{const base=saveSyncEndpoint();if(syncToken&&syncAuthMatches(base))await logoutAccount(base,syncToken)}catch(error){setSyncMessage(error instanceof Error?error.message:'The server sign-out could not be confirmed.')}
  localStorage.removeItem('holocron-sync-token');localStorage.removeItem('holocron-sync-email');localStorage.removeItem('holocron-sync-user-id');localStorage.removeItem('holocron-sync-auth-url');
  setSyncToken('');setSyncUserId(0);setSyncAccountUsername(null);setSyncAccountLoaded(false);setRemoteConflict(null);
  setSyncBusy(false);
 }
 function closeSyncDialog(){
  setSyncOpen(false);setSyncPassword('');setSyncPasswordConfirm('');setSyncInviteCode('');
 }
 async function signOutAllSync(){
  setSyncBusy(true);setSyncMessage('');
  try{
   const base=saveSyncEndpoint();
   if(!syncToken||!syncAuthMatches(base))throw Error('Sign in before revoking device sessions.');
   await logoutAllAccounts(base,syncToken);
   localStorage.removeItem('holocron-sync-token');localStorage.removeItem('holocron-sync-email');localStorage.removeItem('holocron-sync-user-id');localStorage.removeItem('holocron-sync-auth-url');
   setSyncToken('');setSyncUserId(0);setSyncAccountUsername(null);setSyncAccountLoaded(false);setRemoteConflict(null);
   setSyncMessage('Signed out of all devices.');
  }catch(error){setSyncMessage(discardExpiredSyncSession(error)?'This sign-in expired. Sign in again with your username and password.':error instanceof Error?error.message:'Unable to sign out all devices.')}
  finally{setSyncBusy(false)}
 }
 async function refreshCardCatalog(){
  setSyncBusy(true);setSyncMessage('');
  try{
   const base=saveSyncEndpoint(),refreshed=await refreshRemoteCatalog(base),previous=new Map((catalog?.cards||[]).map(card=>[card.id,card]));
   const refreshedIds=new Set(refreshed.cards.map(card=>card.id));
   const merged={...refreshed,cards:[
    ...refreshed.cards.map(card=>({...card,image:previous.get(card.id)?.image||card.image,back:previous.get(card.id)?.back||card.back})),
    ...(catalog?.cards||[]).filter(card=>!refreshedIds.has(card.id)),
   ]};
   const changes=catalog?affectedDecks(catalog,refreshed,current.current.decks):[];
   await cacheCatalog(merged);catalogDate.current=Date.parse(merged.updated)||catalogDate.current;setCatalog(merged);setCatalogChanges(changes);
   setSyncMessage('Card information refreshed · '+new Date(merged.updated).toLocaleDateString()+'.');
  }catch(error){setSyncMessage(error instanceof Error?error.message:'Unable to refresh card information.')}
  finally{setSyncBusy(false)}
 }
 function syncCursorKey(){return 'holocron-sync-revision:'+normalizeSyncUrl(syncUrl)+':'+syncUserId}
 function syncStatusKey(){return 'holocron-sync-status:'+normalizeSyncUrl(syncUrl)+':'+syncUserId}
 function rememberWorkspaceSynced(remoteRevision:number,localRevision:number,lastSyncedAt=new Date().toISOString()){
  const record={lastSyncedAt,localRevision,remoteRevision};
  localStorage.setItem(syncCursorKey(),String(remoteRevision));
  localStorage.setItem(syncStatusKey(),JSON.stringify(record));
  setSyncStatus(record);
 }
 function showRemoteConflict(remote:{revision:number;updatedAt:string;data:Workspace}){setRemoteConflict(remote);setSyncMessage('The cloud workspace differs from this device. Choose which copy to keep.')}
 async function syncWorkspace(){
  if(syncInFlight.current)return;
  syncInFlight.current=true;
  setSyncBusy(true);setSyncFailed(false);setSyncMessage('Checking cloud workspace…');
  try{
   const base=saveSyncEndpoint();
   if(!loaded||pending.current||saving.current)throw Error('Wait for local changes to finish saving before syncing.');
   if(!syncToken||!syncAuthMatches(base))throw Error('Sign in to this sync server before syncing your workspace.');
   const snapshot=current.current,localRevision=revision.current;
   const savedRevision=Number(localStorage.getItem(syncCursorKey()));
   const cursorExists=localStorage.getItem(syncCursorKey())!==null&&Number.isSafeInteger(savedRevision);
   const result=await syncSnapshot({data:snapshot,localRevision,cursor:cursorExists?savedRevision:null,synced:syncStatus,read:()=>getRemoteWorkspace(base,syncToken),write:(expected,data)=>putRemoteWorkspace(base,syncToken,expected,data)});
   if(result.kind==='conflict'){showRemoteConflict(result.remote);setSyncOpen(true);return}
   rememberWorkspaceSynced(result.saved.revision,result.localRevision);setRemoteConflict(null);
   setSyncMessage(result.kind==='created'?'This device’s workspace is now backed up to your sync server.':result.kind==='unchanged'?'Workspace is up to date.':'Workspace synced · '+new Date(result.saved.updatedAt).toLocaleString()+'.');
  }catch(error){
   setSyncFailed(true);
   setSyncMessage(discardExpiredSyncSession(error)?'This sign-in expired. Sign in again with your username and password.':error instanceof Error?error.message:'Unable to sync this workspace.');
   if((error as Error&{status?:number}).status===409)setSyncOpen(true);
  }finally{syncInFlight.current=false;setSyncBusy(false)}
 }
 useEffect(()=>{
  if(!autoSync||!syncToken||!loaded||syncBusy||remoteConflict||pending.current||saving.current||blocked.current)return;
  const key=syncToken+':'+revision.current;
  if(autoAttempt.current===key)return;
  const timer=window.setTimeout(()=>{autoAttempt.current=key;void syncWorkspace()},2000);
  return()=>window.clearTimeout(timer);
 },[autoSync,syncToken,loaded,syncBusy,remoteConflict,workspace,status,autoRetry]);
 function changeAutoSync(enabled:boolean){
  try{localStorage.setItem('holocron-auto-sync',String(enabled));setAutoSync(enabled);autoAttempt.current=''}
  catch{setSyncMessage('Unable to save the automatic sync setting on this device.')}
 }
 function openHeaderSync(){
  setSyncMessage('');
  setSyncOpen(true);
  if(syncToken)void syncWorkspace();
 }
 async function resolveWorkspaceConflict(choice:'cloud'|'device'){
  if(!remoteConflict)return;
  resolvingSync.current=true;
  setSyncBusy(true);setSyncMessage('');
  try{
   const base=saveSyncEndpoint();
   if(!syncToken||!syncAuthMatches(base))throw Error('Sign in to this sync server before resolving the workspace conflict.');
   if(choice==='cloud'){
    if(pending.current||saving.current)throw Error('Wait for local changes to finish saving before restoring.');
    const restored=validateBackup(remoteConflict.data,byId),previous=current.current;
    const record=await saveLocal(restored,revision.current);
    const point={at:new Date().toISOString(),label:'Before cloud restore',before:previous};
    historyRef.current=[point,...historyRef.current].slice(0,8);setHistoryItems(historyRef.current);
    try{writeHistory(localStorage,workspaceKey,record.revision,historyRef.current)}catch{}
    current.current=record.data;revision.current=record.revision;setWorkspace(record.data);setStatus('Saved on this device');setError('');
    rememberWorkspaceSynced(remoteConflict.revision,record.revision);setSyncMessage('Cloud workspace restored to this device.');
   }else{
    if(pending.current||saving.current)throw Error('Wait for local changes to finish saving before replacing the cloud copy.');
    const snapshot=current.current,localRevision=revision.current;
    const saved=await putRemoteWorkspace(base,syncToken,remoteConflict.revision,snapshot);
    rememberWorkspaceSynced(saved.revision,localRevision);setSyncMessage('This device’s workspace replaced the cloud copy.');
   }
   setRemoteConflict(null);
  }catch(error){
   const status=(error as Error&{status?:number}).status;
   if(status===409){
    try{showRemoteConflict(await getRemoteWorkspace(saveSyncEndpoint(),syncToken))}
    catch(refreshError){setSyncMessage(refreshError instanceof Error?refreshError.message:'The cloud workspace changed again. Retry sync.')}
   }else setSyncMessage(discardExpiredSyncSession(error)?'This sign-in expired. Sign in again with your username and password.':error instanceof Error?error.message:'Unable to resolve the workspace conflict.');
  }finally{resolvingSync.current=false;setSyncBusy(false)}
 }
 function play(){if(!active||!confirm('This opens ForceTable and sends the selected deck in the link. Continue?'))return;if(forceMatch&&!confirm('There is an unrecorded ForceTable game. Replace it with a new game?'))return;try{const url=forceTableDeckUrl(active);const match:MatchRecord={uid:makeId(),deckId:active.uid,deckName:active.name,leader:active.leader,base:active.base,opponent:'',opponentLeader:'',opponentBase:'',result:'win',playedAt:new Date().toISOString(),rounds:0,myDamage:0,opponentDamage:0,notes:''};sessionStorage.setItem('holocron-force-match',JSON.stringify(match));forceMatchPending.current=true;setForceMatch(match);forceAway.current=true;window.open(url,'_blank','noopener,noreferrer');setNotice('Return here to record the result. If ForceTable did not open, allow pop-ups; verify the imported deck count there.')}catch(error){setNotice(error instanceof Error?error.message:'Unable to open ForceTable.')}}
 const browsingDeck=tab==='deck'&&active&&deckView==='cards';
 const results=useMemo(()=>{let list=cards;if(browsingDeck){const ids=new Set([active!.leader,active!.base,...active![section].map(x=>x.id)]);list=list.filter(c=>ids.has(c.id))}else if(tab==='lists'){const ids=new Set(workspace.lists?.find(l=>l.uid===listId)?.cards||[]);list=list.filter(c=>ids.has(c.id))}else if(tab==='favorites'){list=list.filter(c=>favorites.cards.includes(c.id))}else if(tab==='collection'){list=list.filter(c=>ownedExact(c.id)>0)}else if(!allPrintings)list=list.filter(c=>c.variant==='Normal'&&!c.foilOnly);const query=q.trim().toLowerCase();list=list.filter(c=>(!premierOnly||premierIds.has(c.id))&&(!query||[c.name,c.subtitle,c.id,c.text,c.backText,...c.traits,...c.keywords].join(' ').toLowerCase().includes(query))&&matchesAspects(c.aspects,aspect,aspectMode)&&matchesCardKinds(c,kinds)&&(!set||c.set===set)&&(!keyword||c.keywords.includes(keyword))&&(!trait||c.traits.includes(trait))&&(!rarity||c.rarity===rarity)&&(!variant||c.variant===variant)&&(!arena||c.arena===arena)&&(!ability||(c.text+' '+c.backText+' '+c.epic).toLowerCase().includes(ability.toLowerCase()))&&(!artist||c.artist===artist)&&(!maxCost||(c.cost!==null&&c.cost<=Number(maxCost)))&&(!minPower||(c.power!==null&&c.power>=Number(minPower)))&&(!minHp||(c.hp!==null&&c.hp>=Number(minHp)))&&(!onlyOwned||(owned.get(c.core)||0)>0)&&(!onlyUnowned||tab==='collection'||!owned.get(c.core))&&(!finish||collection.some(x=>x.id===c.id&&x.foil===(finish==='foil')&&x.count>0)));return list.slice().sort((a,b)=>compareCards(a,b,sort,owned,foils))},[catalog,collection,workspace.favorites,tab,browsingDeck,active,section,q,aspect,aspectMode,listId,workspace.lists,kinds,set,keyword,trait,rarity,finish,variant,arena,ability,artist,maxCost,minPower,minHp,onlyOwned,onlyUnowned,premierOnly,allPrintings,sort,owned,foils,premierIds]);
 useEffect(()=>setLimit(48),[q,aspect,aspectMode,listId,workspace.lists,kinds,set,keyword,trait,rarity,finish,variant,arena,ability,artist,maxCost,minPower,minHp,onlyOwned,onlyUnowned,premierOnly,allPrintings,tab,deckView,favoriteView]);
 const options=(key:'rarity'|'variant'|'artist'|'arena')=>[...new Set(cards.map(c=>c[key]).filter(Boolean))].sort();
 const allTraits=useMemo(()=>[...new Set(cards.flatMap(c=>c.traits))].sort(),[catalog]);const allKeywords=useMemo(()=>[...new Set(cards.flatMap(c=>c.keywords))].sort(),[catalog]);
 const warnings=active?deckWarnings(active,byId):[];
 const deckSectionCards=active?.[section].slice().sort((a,b)=>{
  const left=byId.get(a.id),right=byId.get(b.id);
  return left&&right?compareCards(left,right,sort,owned,foils):Number(!left)-Number(!right)||a.id.localeCompare(b.id);
 })??[];
 const deckTotal=active?count(active.deck):0;
 const required=new Map<string,{id:string;count:number}>();
 if(active){
  for(const entry of [...active.deck,...active.sideboard,{id:active.leader,count:1},{id:active.base,count:1}]){
   if(!entry.id)continue;
   const core=byId.get(entry.id)?.core??entry.id;
   const previous=required.get(core);
   required.set(core,{id:previous?.id??entry.id,count:(previous?.count??0)+entry.count});
  }
 }
 const missingCards=[...required].flatMap(([core,entry])=>{
  const shortage=entry.count-(owned.get(core)??0);
  return shortage>0?[{id:entry.id,count:shortage}]:[];
 });
 const missingTotal=count(missingCards);
 const [missingDestination,setMissingDestination]=useState('');
 useEffect(()=>setMissingDestination(''),[deckId]);
 function addMissingToList(name:string){
  if(!missingCards.length)return;
  const previous=current.current;
  const existing=previous.lists??[];
  const ids=missingCards.map(card=>card.id);
  if(missingDestination===':new'){
   if(!name||existing.length>=500)return;
   const list={uid:makeId(),name,cards:ids};
   if(update({...previous,lists:[...existing,list]})){
    setListId(list.uid);setMissingDestination('');setNotice('Created '+name+' with '+ids.length+' missing card entries.');
   }
   return;
  }
  const list=existing.find(list=>list.uid===missingDestination);
  if(!list)return;
  const present=new Set(list.cards.map(id=>byId.get(id)?.core??id));
  const additions=ids.filter(id=>!present.has(byId.get(id)?.core??id));
  if(!additions.length){setNotice('All missing cards are already in '+list.name+'.');return}
  if(list.cards.length+additions.length>30000){setNotice('That list has reached its card limit.');return}
  if(update({...previous,lists:existing.map(item=>item.uid===list.uid?{...item,cards:[...item.cards,...additions]}:item)})){
   setListId(list.uid);setMissingDestination('');setNotice('Added '+additions.length+' missing card entries to '+list.name+'.');
  }
 }
 function collectionQuantities(card:Card){
  return [false,true].map(foil=>{
   const copies=count(collection.filter(row=>row.id===card.id&&row.foil===foil));
   const finish=foil?'foil':'non-foil';
   return <div className="text-row" key={finish}><span>{foil?'Foil':'Non-foil'}</span><div className="stepper">
    <button disabled={!loaded||!copies} aria-label={'Remove '+finish+' copy'} onClick={()=>adjustOwned(card,foil,-1)}><Minus size={15}/></button>
    <b>{copies}</b>
    <button disabled={!loaded} aria-label={'Add '+finish+' copy'} onClick={()=>adjustOwned(card,foil,1)}><Plus size={15}/></button>
   </div></div>;
  });
 }
 const selectedList=tab==='lists'?lists.find(list=>list.uid===listId):undefined;
 const unresolvedListIds=selectedList?.cards.filter(id=>!byId.has(id))??[];
 function downloadList(format:'json'|'csv'){
  if(!selectedList||!catalog)return;
  const name=selectedList.name.replace(/[^a-z0-9-]+/gi,'_').replace(/^_+|_+$/g,'').slice(0,100)||'Card_List';
  void download(name+'.'+format,exportCardList(selectedList,byId,format));
 }

 function selectControl(value:string,onChange:(v:string)=>void,values:string[],placeholder:string){return <select aria-label={placeholder} value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{values.map(v=><option key={v}>{v}</option>)}</select>}
 const unresolved=catalog?unresolvedCollection(workspace,byId):[];
 const reviewed=(workspace.resolutions||[]).filter(r=>workspace.collection.some(x=>x.id===r.sourceId));
 function saveResolution(resolution:CollectionResolution|null){if(!resolvingId)return false;try{const next=setCollectionResolution(current.current,resolution,resolvingId,byId);if(!update(next))return false;setResolvingId(null);setNotice(resolution?'Resolution saved locally. Original rows and finishes are preserved.':'Resolution removed. Original rows are restored for review.');return true}catch(e:any){setError(e.message);return false}}
 function deleteImportedItem(){
  if(!resolvingId)return false;
  const data=current.current;
  const collection=data.collection.filter(row=>row.id!==resolvingId);
  if(collection.length===data.collection.length)return false;
  const next=setCollectionResolution({...data,collection},null,resolvingId,byId);
  if(!update(next))return false;
  setResolvingId(null);
  setNotice('Imported item deleted from your collection.');
  return true;
 }
 function openDeckSection(value:string){setDeckView(value);resetFilters();if(value==='build')setView('grid')}
 function metricJump(target:'all'|'unique'|'foil'|'catalog'|'sets'|'prints'){resetFilters();if(target==='foil')setFinish('foil');if(target==='unique')setView('table');if(target==='prints')setAllPrintings(true);requestAnimationFrame(()=>{document.getElementById('card-results')?.scrollIntoView({block:'start'});if(target==='sets'){const panel=document.querySelector('.filter-panel') as HTMLDetailsElement|null;if(panel)panel.open=true;(document.querySelector('select[aria-label="Set"]') as HTMLSelectElement|null)?.focus()}})}
 const hasLocalSyncChanges=syncStatus!==null&&(revision.current!==syncStatus.localRevision||!!pending.current||saving.current);
 const headerSyncState=!syncToken?'disconnected':!loaded?'checking':remoteConflict||syncFailed?'conflict':!syncStatus?'never':hasLocalSyncChanges?'pending':'synced';
 const headerSyncLabel=headerSyncState==='disconnected'?'Not connected':headerSyncState==='checking'?'Checking…':headerSyncState==='conflict'?'Needs attention':headerSyncState==='never'?'Not synced yet':headerSyncState==='pending'?'Changes not synced':'In sync';
 const lastSyncedLabel=elapsedSync(syncStatus?.lastSyncedAt||null);
 return <CardValueProvider value={cardValues}><HighlightProvider value={{settings:cardHighlights,context:{premierIds,ownedByCore:owned,deckCores}}}><div className="shell"><header className="workspace-header">
  <div className="workspace-navigation"><button className="brand" aria-label="Holocron Standalone home" onClick={()=>nav(homePage)}><img className="brand-icon standalone-icon" src="./standalone-icon-192.png" alt="" width={44} height={44}/><span>HOLOCRON<small>STANDALONE</small><small className="site-version">v{APP_VERSION}</small></span></button><nav aria-label="Workspace">
   <button className={tab==='collection'?'selected':''} aria-current={tab==='collection'?'page':undefined} onClick={()=>nav('collection')}><Library size={19}/>My collection<span>{count(workspace.collection).toLocaleString()}</span></button>
   <button className={tab==='decks'||tab==='deck'?'selected':''} aria-current={tab==='decks'||tab==='deck'?'page':undefined} onClick={()=>nav('decks')}><Layers size={19}/>My decks<span>{workspace.decks.length}</span></button>
   <button className={tab==='catalog'?'selected':''} aria-current={tab==='catalog'?'page':undefined} onClick={()=>nav('catalog')}><Search size={19}/>Card catalog</button>
   <button className={tab==='lists'||tab==='favorites'?'selected':''} aria-current={tab==='lists'||tab==='favorites'?'page':undefined} onClick={()=>nav('lists')}><List size={19}/>Lists</button>
   <button className={tab==='tools'||tab==='guides'?'selected':''} aria-current={tab==='tools'||tab==='guides'?'page':undefined} onClick={()=>{setToolsDeckId(deckId||toolsDeckId);nav('tools')}}><Wrench size={19}/>Tools</button>
   <details className="options-menu" ref={optionsRef}><summary><Settings2 size={18}/>Options{status==='Unsaved changes'&&<span className="options-unsaved">!</span>}</summary><div className="options-popover">
    <div className="options-section"><strong>This page</strong><OfflineInstall/><button disabled={!loaded} onClick={()=>optionAction(backup)}><Download size={15}/>Backup workspace</button>
     {tab==='collection'&&<><button disabled={!loaded} onClick={()=>optionAction(()=>download('SWUDB_Collection.csv',exportCollection(workspace.collection,workspace.resolutions)))}><Download size={15}/>Export collection CSV</button><button disabled={!loaded} onClick={()=>optionAction(()=>openImport())}><Upload size={15}/>Import collection</button>{reviewed.length>0&&<button disabled={!loaded} onClick={()=>optionAction(()=>setResolutionHistoryOpen(true))}>Review saved resolutions ({reviewed.length})</button>}</>}
     {tab==='decks'&&<><button disabled={!loaded||!catalog} onClick={()=>optionAction(()=>setStarterPickerOpen(true))}><Download size={15}/>Import starter deck</button><button disabled={!loaded} onClick={()=>optionAction(()=>openImport('deck'))}><Upload size={15}/>Import deck</button><button disabled={!loaded} onClick={()=>optionAction(()=>{setEditName('');setModal('new')})}><Plus size={15}/>New deck</button></>}
     {tab==='deck'&&active&&<><FavoriteButton active={favorites.decks.includes(active.uid)} label={active.name} disabled={!loaded} onClick={()=>optionAction(()=>favorite('decks',active.uid))}/><button onClick={()=>optionAction(()=>{void copyDeck()})}><Copy size={15}/>Copy deck JSON</button><button onClick={()=>optionAction(exportDeck)}><Download size={15}/>Export deck JSON</button><button onClick={()=>optionAction(play)}><Play size={15}/>Play on ForceTable</button></>}
     {tab==='lists'&&selectedList&&<><button disabled={!catalog||!selectedList.cards.length} onClick={()=>optionAction(()=>downloadList('csv'))}><Download size={15}/>Export list CSV</button><button disabled={!catalog||!selectedList.cards.length} onClick={()=>optionAction(()=>downloadList('json'))}><Download size={15}/>Export list JSON</button><button disabled={!catalog||!selectedList.cards.length} onClick={()=>optionAction(()=>setMassEntry({name:selectedList.name,...exportMassEntry(selectedList,byId)}))}><Copy size={15}/>TCGplayer Mass Entry</button><button onClick={()=>optionAction(()=>{const name=prompt('Rename list',selectedList.name);if(name?.trim())update({...current.current,lists:lists.map(l=>l.uid===listId?{...l,name:name.trim().slice(0,200)}:l)})})}>Rename list</button><button className="danger" onClick={()=>optionAction(()=>{if(confirm('Delete this list? Your cards and decks will stay unchanged.')){update({...current.current,lists:lists.filter(l=>l.uid!==listId)});setListId('')}})}>Delete list</button></>}
    </div>
    <div className="options-section"><strong>Workspace</strong><button onClick={()=>optionAction(()=>{setSyncMessage('');setSyncOpen(true)})}><RotateCw size={15}/>Sync, backups & card updates</button><button disabled={!loaded||!historyItems.length} onClick={()=>optionAction(()=>setHistoryOpen(true))}><RotateCw size={15}/>History ({historyItems.length})</button><button onClick={()=>optionAction(()=>nav('updates'))}>Release updates</button></div>
    <div className="options-section"><strong>Display</strong><label className="home-page-setting">Home page<select aria-label="Home page" value={homePage} onChange={event=>chooseHomePage(normalizeHomePage(event.target.value))}>{homePageOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select><small>Opens at startup and when you select the Holocron logo.</small></label><HighlightOptions disabled={!loaded} value={cardHighlights} onChange={next=>preferences({highlight:next,rarityBorders:false})}/><button disabled={!loaded} aria-pressed={showDeckMembership} onClick={()=>preferences({showDeckMembership:!showDeckMembership})}>Show decks on cards {showDeckMembership?'On':'Off'}</button><button disabled={!loaded} aria-pressed={cardValues.enabled} onClick={()=>preferences({showCardValues:!cardValues.enabled})}>Show card values {cardValues.enabled?'On':'Off'}</button><ThemePicker theme={theme} disabled={!loaded} onSelect={next=>preferences({theme:next})}/></div>
    <div className="options-status"><HardDrive size={15}/><span>{status}</span>{status==='Unsaved changes'&&<button onClick={()=>void flush()}>Retry</button>}</div><div className="options-version">Holocron {siteVersion}</div>
   </div></details>
  </nav>