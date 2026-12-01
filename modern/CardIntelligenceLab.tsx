import {useMemo, useRef, useState, type ReactNode} from 'react';
import {Search, SlidersHorizontal, X} from 'lucide-react';
import type {Card, Deck} from './lib/model';
import {CardArtButton} from './components/card-list';
import {defaults, ENGINE_VERSION, type Weights} from './lib/card-intelligence';
import {buildLabCatalog, defaultLabFilters, filterLabCards, getLabPartners, rankLabCards, type LabFilters} from './lib/card-intelligence-lab';
import './card-intelligence.css';

const categories = [
  {key:'strength', label:'Strength', description:'Standalone value compared with units of the same cost.'},
  {key:'efficiency', label:'Efficiency', description:'Recognized value balanced against resource cost.'},
  {key:'ability', label:'Ability value', description:'Only abilities the experimental model recognizes.'},
  {key:'synergy', label:'Deck synergy', description:'The strongest positive expected pair bonus in this deck.'},
] as const;
type Sort = 'overall' | typeof categories[number]['key'];
const weightLabels: Record<keyof Weights, string> = {power:'Power', hp:'Health', damage:'Damage effects', draw:'Card draw', heal:'Healing', synergy:'Synergy'};
const title = (card:Card) => [card.name, card.subtitle].filter(Boolean).join(' · ');
const signed = (value:number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;

// Mount disclosure controls only while open so the shared modal focus trap
// cannot include descendants hidden by native <details> rendering.
function Disclosure({className, summary, children}:{className?:string;summary:ReactNode;children:ReactNode}) {
  const [open, setOpen] = useState(false);
  return <details className={className} onToggle={event=>setOpen(event.currentTarget.open)}><summary tabIndex={0}>{summary}</summary>{open&&children}</details>;
}

function Thumbnail({card}:{card:Card}) {
  const [failed, setFailed] = useState(false);
  return <span className="lab-thumbnail">{card.image&&!failed?<img src={card.image} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<span>{card.cost??'—'}<small>cost</small></span>}</span>;
}

export default function CardIntelligenceLab({cards, decks, ownedByCore, premierIds, onClose}:{
  cards:Card[]; decks:Deck[]; ownedByCore?:ReadonlyMap<string,number>; premierIds?:ReadonlySet<string>; onClose:()=>void;
}) {
  const [filters, setFilters] = useState<LabFilters>({...defaultLabFilters});
  const [id, setId] = useState('');
  const [deckId, setDeckId] = useState('');
  const [sort, setSort] = useState<Sort>('overall');
  const [limit, setLimit] = useState(40);
  const [weights, setWeights] = useState({...defaults});
  const [seen, setSeen] = useState(12);
  const [copies, setCopies] = useState(3);
  const detailRef = useRef<HTMLElement>(null);
  const catalog = useMemo(()=>buildLabCatalog(cards, ownedByCore, premierIds), [cards, ownedByCore, premierIds]);
  const deck = decks.find(item=>item.uid===deckId);
  const ranked = useMemo(()=>rankLabCards(catalog, weights, deck?{deck,cards,seen}:undefined), [catalog,weights,deck,cards,seen]);
  const results = useMemo(()=>{
    const matching = new Set(filterLabCards(catalog, filters).map(entry=>entry.card.core||entry.card.id));
    return ranked.filter(row=>matching.has(row.entry.card.core||row.entry.card.id)).sort((a,b)=>
      sort==='overall'?a.rank-b.rank:(b.categories[sort]?.value??0)-(a.categories[sort]?.value??0)||a.rank-b.rank);
  }, [catalog,filters,ranked,sort]);
  const selected = results.find(row=>row.entry.card.id===id)||results[0];
  const partners = useMemo(()=>selected?getLabPartners(selected.entry.card, cards, weights, {deck,seen,copies}):[], [selected,cards,weights,deck,seen,copies]);
  const unitCards = useMemo(()=>catalog.filter(entry=>entry.card.type==='Unit'),[catalog]);
  const choices = useMemo(()=>({
    costs:[...new Set(unitCards.map(entry=>entry.card.cost).filter((cost):cost is number=>cost!==null))].sort((a,b)=>a-b),
    aspects:[...new Set(unitCards.flatMap(entry=>entry.card.aspects))].sort(),
    arenas:[...new Set(unitCards.map(entry=>entry.card.arena).filter(Boolean))].sort(),
    traits:[...new Set(unitCards.flatMap(entry=>entry.card.traits))].sort(),
    sets:[...new Set(unitCards.flatMap(entry=>entry.printings.map(card=>card.set)))].sort(),
  }),[unitCards]);
  const changeFilter = <K extends keyof LabFilters>(key:K,value:LabFilters[K])=>{setFilters(current=>({...current,[key]:value}));setLimit(40)};
  const resetFilters = ()=>{setFilters({...defaultLabFilters});setLimit(40)};
  const filterCount = Object.entries(filters).filter(([key,value])=>key!=='query'&&Boolean(value)).length;
  const selectCard = (card:Card)=>{
    setId(card.id);
    if(window.matchMedia('(max-width: 780px)').matches) detailRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
  };
  const deckCount = deck?.deck.reduce((sum,entry)=>sum+entry.count,0)||0;
  const byId = useMemo(()=>new Map(cards.map(card=>[card.id,card])),[cards]);
  const selectedCopies = selected&&deck?deck.deck.filter(entry=>(byId.get(entry.id)?.core||entry.id)===(selected.entry.card.core||selected.entry.card.id)).reduce((sum,entry)=>sum+entry.count,0):0;

  return <section className="lab-panel" aria-label="Card Intelligence Lab">
    <header className="lab-heading">
      <div><span className="lab-eyebrow">OPTIONS / BETA</span><h2>Card Intelligence Lab</h2><p>Find a unit. See its strengths. Explore its best partners.</p></div>
      <button onClick={onClose} aria-label="Close Card Intelligence Lab"><X size={18}/> Close</button>
    </header>
    <div className="lab-context">
      <label>Rate cards for<select value={deckId} onChange={event=>{setDeckId(event.target.value);if(!event.target.value&&sort==='synergy')setSort('overall')}}>
        <option value="">Standalone strength</option>{decks.map(item=><option key={item.uid} value={item.uid}>{item.name}</option>)}
      </select></label>
      <div>{deck?<><strong>{deck.name}</strong><p>{deckCount} main-deck cards · {byId.get(deck.leader)?.name||'No resolved leader'} · {byId.get(deck.base)?.name||'No resolved base'}</p><small>Ratings include the best detected pair in this deck. Sideboard excluded.</small></>:<><strong>A clearer starting point</strong><p>Overall ratings compare units across the catalog, adjusted for cost.</p><small>{decks.length?'Choose a saved deck to see how synergy changes the rankings.':'Save a deck in the deck builder to unlock deck-context ratings.'}</small></>}</div>
    </div>
    <p className="lab-scope">Experimental estimates · Units only · Unrecognized abilities can make a rating incomplete.</p>
    <div className="lab-layout">
      <section className="lab-browser" aria-label="Unit picker">
        <label className="lab-search"><span>Find a card</span><div><Search size={18}/><input type="search" aria-label="Find a card" value={filters.query} onChange={event=>changeFilter('query',event.target.value)} placeholder="Name, card ID, ability or trait"/>{filters.query&&<button aria-label="Clear card search" onClick={()=>changeFilter('query','')}><X size={16}/></button>}</div></label>
        <Disclosure className="lab-filters" summary={<><SlidersHorizontal size={16}/> Filters {filterCount>0&&<span>{filterCount} active</span>}</>}>
          <div className="lab-filter-grid">
            <label>Cost<select value={filters.cost} onChange={event=>changeFilter('cost',event.target.value)}><option value="">Any cost</option>{choices.costs.map(cost=><option key={cost} value={cost}>{cost}</option>)}</select></label>
            <label>Aspect<select value={filters.aspect} onChange={event=>changeFilter('aspect',event.target.value)}><option value="">Any aspect</option><option value="__neutral">No aspect</option>{choices.aspects.map(aspect=><option key={aspect}>{aspect}</option>)}</select></label>
            <label>Arena<select value={filters.arena} onChange={event=>changeFilter('arena',event.target.value)}><option value="">Any arena</option>{choices.arenas.map(arena=><option key={arena}>{arena}</option>)}</select></label>
            <label>Trait<select value={filters.trait} onChange={event=>changeFilter('trait',event.target.value)}><option value="">Any trait</option>{choices.traits.map(trait=><option key={trait}>{trait}</option>)}</select></label>
            <label>Set<select value={filters.set} onChange={event=>changeFilter('set',event.target.value)}><option value="">Any set</option>{choices.sets.map(set=><option key={set}>{set}</option>)}</select></label>
          </div>
          <div className="lab-checks"><label><input type="checkbox" checked={filters.ownedOnly} disabled={!ownedByCore} onChange={event=>changeFilter('ownedOnly',event.target.checked)}/> Owned only</label><label><input type="checkbox" checked={filters.premierOnly} disabled={!premierIds} onChange={event=>changeFilter('premierOnly',event.target.checked)}/> Premier pool only</label></div>
          <small>Ownership and set matches include alternate printings. Premier uses your current app rules.</small>
          <button onClick={resetFilters}>Clear search & filters</button>
        </Disclosure>
        <div className="lab-result-tools"><span aria-live="polite">{results.length.toLocaleString()} {results.length===1?'unit':'units'}</span><label>Sort by<select value={sort} onChange={event=>{setSort(event.target.value as Sort);setLimit(40)}}><option value="overall">Overall rating</option>{categories.map(category=><option key={category.key} value={category.key} disabled={category.key==='synergy'&&!deck}>{category.label}</option>)}</select></label></div>
        <p className="lab-rank-note">Ranks stay relative to all {ranked.length.toLocaleString()} rated units.</p>
        <div className="lab-results">
          {results.slice(0,limit).map(row=>{
            const card=row.entry.card;
            return <button key={card.id} className="lab-card-row" aria-pressed={selected?.entry.card.id===card.id} onClick={()=>selectCard(card)}>
              <Thumbnail card={card}/><span className="lab-card-name"><strong>{card.name}</strong>{card.subtitle&&<span>{card.subtitle}</span>}<small>Cost {card.cost} · {card.arena} · {card.aspects.join(' / ')||'No aspect'}</small><small>{row.entry.owned!==null?`${row.entry.owned} owned · `:''}{sort==='overall'?`Overall #${row.rank}`:`${categories.find(category=>category.key===sort)?.label} #${row.categories[sort]?.rank??'—'}`}</small></span><span className="lab-row-rating"><strong>{Math.round(row.rating)}</strong><small>/ 100</small></span>
            </button>;
          })}
          {!results.length&&<div className="lab-empty"><h3>No units match</h3><p>Try a different name or clear a filter. Events, upgrades, leaders and bases do not have standalone ratings yet.</p><button onClick={resetFilters}>Clear search & filters</button></div>}
        </div>
        {results.length>limit&&<button className="lab-more" onClick={()=>setLimit(current=>current+40)}>Show 40 more ({results.length-limit} remaining)</button>}
      </section>
      <section ref={detailRef} className="lab-detail" aria-label="Selected card rating">
        {selected?<>
          <div className="lab-card-heading"><CardArtButton key={selected.entry.card.id} card={selected.entry.card} className="lab-selected-art"/><div><span className="lab-eyebrow">{deck?'IN THIS DECK':'STANDALONE'}</span><h3>{selected.entry.card.name}</h3>{selected.entry.card.subtitle&&<p>{selected.entry.card.subtitle}</p>}<p>Cost {selected.entry.card.cost} · {selected.entry.card.power} power / {selected.entry.card.hp} health · {selected.entry.card.arena}</p><small>{selected.entry.card.traits.join(' · ')}{deck?` · ${selectedCopies} in main deck`:''}</small></div></div>
          <div className="lab-overall"><div><span>Overall rating</span><strong>{Math.round(selected.rating)}<small> / 100</small></strong></div><div><b>#{selected.rank} <span>of {selected.total.toLocaleString()} units</span></b><p>A relative model rating, not a win rate.</p></div></div>
          <div className="lab-categories">{categories.map(category=>{
            const rank=selected.categories[category.key];
            return <div key={category.key}><span>{category.label}</span><strong>{rank?`#${rank.rank}`:'—'}{rank&&<small> / {rank.total.toLocaleString()}</small>}</strong><p>{rank?category.description:'Choose a deck to rank synergy.'}</p></div>;
          })}</div>
          {selected.review&&<p className="lab-review">Partial ability coverage: some card text is not scored. Read the card before comparing close ratings.</p>}
          <section className="lab-breakdown"><h3>Why this rating?</h3><p>Printed stats and recognized abilities establish strength. Cost sets the comparison group.</p><dl>{selected.lines.map((line,index)=><div key={index}><dt>{line.label}</dt><dd>{line.value.toFixed(2)}</dd></div>)}<div className="lab-total"><dt>Standalone model points</dt><dd>{selected.value.toFixed(2)}</dd></div>{deck&&<div><dt>Best expected pair bonus</dt><dd>{signed(selected.bonus)}</dd></div>}</dl>{deck&&<p>{selected.bestPartner?`Best detected partner: ${title(selected.bestPartner.card)}. Only this pair contributes to the rating.`:'No positive pair bonus detected. This does not mean the card has no synergy.'}</p>}</section>
          <Disclosure className="lab-rules" summary="Read card text & printings"><p>{selected.entry.card.text||'No printed ability text.'}</p>{selected.entry.card.backText&&<p>{selected.entry.card.backText}</p>}<small>{selected.entry.printings.map(card=>card.id).join(' · ')}</small></Disclosure>
          <section className="lab-partners"><h3>{deck?'Partners in this deck':'Potential partners'}</h3><p>{deck?'Expected bonuses account for partner copies and cards seen.':'Explore possible pairings across the catalog. These do not change the standalone rating.'}</p>
            {partners.slice(0,5).map(partner=><article key={partner.card.id}><div><strong>{title(partner.card)}</strong><b>{signed(partner.bonus)} <small>points</small></b></div><small>{Math.round(partner.probability*100)}% partner availability{['Leader','Base'].includes(partner.card.type)?' · starts in play; activation not guaranteed':` · ${partner.copies} ${partner.copies===1?'copy':'copies'}`}</small><ul>{partner.lines.map((line,index)=><li key={index}>{line.label}</li>)}</ul></article>)}
            {!partners.length&&<p className="lab-empty">No supported interactions found{deck?' in this deck':''}. The model only recognizes a small set of pair effects.</p>}
            {partners.length>5&&<Disclosure summary={`More partners & possible conflicts (${partners.length-5})`}>{partners.slice(5).map(partner=><article key={partner.card.id}><div><strong>{title(partner.card)}</strong><b>{signed(partner.bonus)}</b></div><ul>{partner.lines.map((line,index)=><li key={index}>{line.label}</li>)}</ul></article>)}</Disclosure>}
          </section>
        </>:<div className="lab-empty"><h3>Choose a unit to explore</h3><p>Your matching cards and their ratings appear here.</p></div>}
      </section>
    </div>
    <Disclosure className="lab-advanced" summary="Advanced: weights & diagnostics">
      <p>Engine {ENGINE_VERSION} · Session-only settings. Experimental weights are not calibrated from match results.</p>
      <div className="lab-assumptions"><label>Other cards seen: {seen}<input type="range" min="0" max="30" value={seen} onChange={event=>setSeen(Number(event.target.value))}/></label><label>Catalog partner copies: {copies}<input type="range" min="1" max="3" value={copies} disabled={!!deck} onChange={event=>setCopies(Number(event.target.value))}/></label></div>
      <p>Expected pair bonuses use 80% execution and 90% timing. Deck mode uses actual main-deck size and copies; catalog previews assume a 49-card remaining pool. Leader/base availability is 100%, but deployment, aspect penalties, target restrictions, mulligans and multi-card combos are not fully modeled. Bonuses are never summed across a deck.</p>
      <div className="lab-weight-grid">{(Object.keys(weights) as (keyof Weights)[]).map(key=><label key={key}>{weightLabels[key]} <output>{weights[key].toFixed(2)}</output><input type="range" min="0" max="5" step=".05" value={weights[key]} onChange={event=>setWeights(current=>({...current,[key]:Number(event.target.value)}))}/></label>)}</div>
      <button onClick={()=>{setWeights({...defaults});setSeen(12);setCopies(3)}}>Reset model settings</button>
      <Disclosure summary="Rating method & ability coverage"><p>Overall rating is the percentile of cost-adjusted value across all rated units. Ties share a rank; a fully tied catalog receives 50. Strength compares standalone points with the same-cost median, efficiency divides points by cost + 1, and ability value counts recognized ability points. Deck synergy ranks the strongest positive expected pair bonus.</p><p>{ranked.filter(row=>row.review).length.toLocaleString()} of {ranked.length.toLocaleString()} units have text requiring review. Unsupported abilities receive no invented points. A zero-median cost group uses a one-point denominator to keep ratings finite.</p>{selected&&<p>Selected card: {selected.value.toFixed(2)} standalone points · {selected.baseline.toFixed(2)} cost median · {selected.index.toFixed(2)} cost-adjusted index.</p>}</Disclosure>
    </Disclosure>
  </section>;
}
