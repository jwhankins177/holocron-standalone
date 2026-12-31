import {useMemo,useState} from 'react';
import {X,Search} from 'lucide-react';
import type {Card,Deck} from './lib/model';
import {CardArtButton} from './components/card-list';
import {buildLabCatalog,defaultLabFilters,filterLabCards,type LabFilters} from './lib/card-intelligence-lab';
import {cardStrength,keywordPoints,matchesScoreRange,unitScoreConflicts,CARD_SCORE_VERSION,type CardStrength} from './lib/card-strength';
import LegacyLab from './CardIntelligenceLab';
import './card-intelligence.css';
import './card-strength.css';

const signed=(v:number)=>(v>0?'+':'')+v;
export function CardScoreLabel({card,dataConflict=false}:{card:Card;dataConflict?:boolean}){
 if(card.type!=='Unit')return null;
 if(dataConflict)return <span className="card-strength-label" data-review aria-label="Unrated: inconsistent printing data" title="Printings disagree on scoring inputs">Data?</span>;
 const score=cardStrength(card);
 if(!score)return <span className="card-strength-label" data-review aria-label="Unrated: no comparable printed stats" title="No comparable printed unit stats">N/A</span>;
 return <span className="card-strength-label" data-review={score.review||undefined} aria-label={'Base score '+signed(score.score)+(score.review?', provisional':'')} title={score.review?'Provisional estimate: some abilities or conditions are not fully modeled':'Modeled base score, not a competitive rating'}>{score.review?'~':''}{signed(score.score)}</span>;
}
type Props={cards:Card[];decks:Deck[];ownedByCore?:ReadonlyMap<string,number>;premierIds?:ReadonlySet<string>;onClose:()=>void};
export default function CardStrengthLab(props:Props){
 const {cards,ownedByCore,premierIds,onClose}=props;
 const [filters,setFilters]=useState<LabFilters>({...defaultLabFilters});
 const [minScore,setMinScore]=useState(''),[maxScore,setMaxScore]=useState(''),[coverage,setCoverage]=useState<'all'|'modeled'|'provisional'>('all'),[sort,setSort]=useState<'score'|'stats'|'cost'|'keywords'|'special'|'aspects'>('score');
 const [selected,setSelected]=useState(''),[pins,setPins]=useState<string[]>([]),[limit,setLimit]=useState(40),[legacy,setLegacy]=useState(false);
 const catalog=useMemo(()=>buildLabCatalog(cards,ownedByCore,premierIds),[cards,ownedByCore,premierIds]);
 const conflicts=useMemo(()=>unitScoreConflicts(cards),[cards]);
 const ranked=useMemo(()=>catalog.flatMap(entry=>{const rating=conflicts.has(entry.card.core||entry.card.id)?null:cardStrength(entry.card);return rating?[{entry,rating}]:[]}).sort((a,b)=>b.rating.score-a.rating.score||a.entry.card.name.localeCompare(b.entry.card.name)),[catalog,conflicts]);
 const ranks=useMemo(()=>{const modeled=ranked.filter(r=>!r.rating.review);let rank=0;return new Map(modeled.map((row,i)=>{if(i===0||row.rating.score!==modeled[i-1].rating.score)rank=i+1;return [row.entry.card.id,rank]}))},[ranked]);
 const results=useMemo(()=>{const ids=new Set(filterLabCards(catalog,filters).map(e=>e.card.id));return ranked.filter(r=>ids.has(r.entry.card.id)&&matchesScoreRange(r.rating.score,minScore,maxScore)&&(coverage==='all'||(coverage==='provisional'?r.rating.review:!r.rating.review))).sort((a,b)=>b.rating[sort]-a.rating[sort]||b.rating.score-a.rating.score||a.entry.card.name.localeCompare(b.entry.card.name))},[catalog,filters,ranked,minScore,maxScore,coverage,sort]);
 const row=results.find(r=>r.entry.card.id===selected)||results[0];
 const compared=pins.flatMap(id=>ranked.find(r=>r.entry.card.id===id)||[]);
 const change=<K extends keyof LabFilters>(key:K,value:LabFilters[K])=>{setFilters(f=>({...f,[key]:value}));setLimit(40)};
 const choices=(fn:(c:Card)=>string[])=>[...new Set(ranked.flatMap(r=>fn(r.entry.card)))].filter(Boolean).sort();
 const pin=(id:string)=>setPins(p=>p.includes(id)?p.filter(x=>x!==id):p.length<3?[...p,id]:p);
 const [showMethod,setShowMethod]=useState(false);
 if(legacy)return <><button onClick={()=>setLegacy(false)}>Back to Base Card Score</button><LegacyLab {...props}/></>;
 return <section className="lab-panel" aria-label="Card Rating Lab">
 <header className="lab-heading"><div><span className="lab-eyebrow">OPTIONS / BETA</span><h2>Card Rating Lab</h2><p>Base Card Score v{CARD_SCORE_VERSION} · Compare modeled unit value.</p></div><button onClick={onClose}><X size={18}/> Close</button></header>
 <p className="lab-scope">Attack + health − 2 × cost + modeled keywords and abilities − extra aspects. ~ marks a provisional estimate, not a reliable overall rank. Non-units and units with conflicting data or noncomparable stats are not scored.</p>
 <div className="lab-layout"><section className="lab-browser" aria-label="Find and rank cards">
 <label className="lab-search"><span>Find a card</span><div><Search size={18}/><input type="search" value={filters.query} onChange={e=>change('query',e.target.value)} placeholder="Name, ID, trait or ability"/></div></label>
 <div className="lab-filter-grid">
 <label>Cost<select value={filters.cost} onChange={e=>change('cost',e.target.value)}><option value="">Any</option>{[...new Set(ranked.map(r=>r.entry.card.cost!))].sort((a,b)=>a-b).map(x=><option key={x}>{x}</option>)}</select></label>
 {(['aspect','arena','trait','set'] as const).map(k=><label key={k}>{k}<select value={filters[k]} onChange={e=>change(k,e.target.value)}><option value="">Any</option>{k==='aspect'&&<option value="__neutral">No aspect</option>}{(k==='set'?[...new Set(catalog.flatMap(e=>e.printings.map(c=>c.set)))].sort():choices(c=>k==='aspect'?c.aspects:k==='arena'?[c.arena]:c.traits)).map(x=><option key={x}>{x}</option>)}</select></label>)}
 <label>Minimum score<input type="number" step="1" value={minScore} placeholder="Any" onChange={e=>{setMinScore(e.target.value);setLimit(40)}}/></label><label>Maximum score<input type="number" step="1" value={maxScore} placeholder="Any" onChange={e=>{setMaxScore(e.target.value);setLimit(40)}}/></label>
 </div>
 <div className="lab-checks"><label><input type="checkbox" checked={filters.ownedOnly} disabled={!ownedByCore} onChange={e=>change('ownedOnly',e.target.checked)}/> Owned only</label><label><input type="checkbox" checked={filters.premierOnly} disabled={!premierIds} onChange={e=>change('premierOnly',e.target.checked)}/> Premier only</label><label>Coverage<select value={coverage} onChange={e=>{setCoverage(e.target.value as typeof coverage);setLimit(40)}}><option value="all">All estimates</option><option value="modeled">Modeled rules only</option><option value="provisional">Provisional only</option></select></label></div>
 <button onClick={()=>{setFilters({...defaultLabFilters});setMinScore('');setMaxScore('');setCoverage('all');setLimit(40)}}>Reset filters</button>
 <div className="lab-result-tools"><span>{results.length} units</span><label>Sort by<select value={sort} onChange={e=>{setSort(e.target.value as typeof sort);setLimit(40)}}>{[['score','Base score'],['stats','Stats'],['cost','Cost efficiency adjustment'],['keywords','Keywords'],['special','Special abilities'],['aspects','Aspect flexibility']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
 <div className="lab-results">{results.slice(0,limit).map(r=><button key={r.entry.card.id} className="lab-card-row" aria-pressed={row?.entry.card.id===r.entry.card.id} onClick={()=>setSelected(r.entry.card.id)}><span className="lab-thumbnail">{r.entry.card.image?<img src={r.entry.card.image} alt="" loading="lazy"/>:r.entry.card.cost}</span><span className="lab-card-name"><strong>{r.entry.card.name}</strong><span>{r.entry.card.subtitle}</span><small>{r.rating.review?'Provisional':'#'+ranks.get(r.entry.card.id)+' modeled'} · Cost {r.entry.card.cost} · {r.entry.card.arena}{r.entry.owned!==null?' · '+r.entry.owned+' owned':''}</small></span><CardScoreLabel card={r.entry.card}/></button>)}</div>
 {!results.length&&<p>No units match your filters.</p>}{results.length>limit&&<button onClick={()=>setLimit(n=>n+40)}>Show 40 more</button>}</section>
 <section className="lab-detail">{row&&<><div className="lab-card-heading"><CardArtButton card={row.entry.card} className="lab-selected-art"/><div><h3>{row.entry.card.name}</h3><p>{row.entry.card.subtitle}</p><p>Cost {row.entry.card.cost} · {row.entry.card.power} attack / {row.entry.card.hp} health</p><CardScoreLabel card={row.entry.card}/></div></div>
 <button disabled={pins.length>=3&&!pins.includes(row.entry.card.id)} onClick={()=>pin(row.entry.card.id)}>{pins.includes(row.entry.card.id)?'Remove from comparison':'Add to comparison ('+pins.length+'/3)'}</button>
 <div className="lab-breakdown"><h3>Score breakdown</h3><dl>{row.rating.lines.map((line,i)=><div key={i}><dt>{line.label}</dt><dd>{signed(line.value)}</dd></div>)}<div className="lab-total"><dt>Base score</dt><dd>{signed(row.rating.score)}</dd></div></dl></div>
 {row.rating.review&&<div className="lab-review"><strong>Provisional estimate</strong><p>Unmodeled rules and context-dependent assumptions:</p><ul>{row.rating.unrated.map((s,i)=><li key={i}>{s}</li>)}</ul></div>}<p>{row.entry.card.text}</p></>}
 </section></div>
 <section className="lab-breakdown"><h3>Compare cards ({pins.length}/3)</h3>{!compared.length?<p>Select a unit and add it to comparison. Pinned units stay here as filters change.</p>:<div className="table-scroll"><table><thead><tr><th>Metric</th>{compared.map(r=><th key={r.entry.card.id}>{r.entry.card.name}<br/><small>{r.entry.card.subtitle}</small><br/><button onClick={()=>pin(r.entry.card.id)}>Remove</button></th>)}</tr></thead><tbody>{([['score','Base score'],['stats','Stats'],['cost','Cost adjustment'],['keywords','Keywords'],['special','Specials'],['aspects','Aspects']] as [keyof CardStrength,string][]).map(([k,l])=><tr key={k}><th>{l}</th>{compared.map(r=><td key={r.entry.card.id}>{k==='score'?<CardScoreLabel card={r.entry.card}/>:signed(Number(r.rating[k]))}</td>)}</tr>)}</tbody></table></div>}</section>
 <button onClick={()=>setShowMethod(v=>!v)} aria-expanded={showMethod}>Scoring method & coverage</button>{showMethod&&<div><p>{ranked.filter(r=>r.rating.review).length} of {ranked.length} rated units have context or text requiring review. {catalog.filter(e=>e.card.type==='Unit').length-ranked.length} units are excluded because stats are missing, conflicting, or not comparable. {conflicts.size} unit identities have conflicting printing data{conflicts.size?': '+catalog.filter(e=>conflicts.has(e.card.core||e.card.id)).map(e=>e.card.name+(e.card.subtitle?' · '+e.card.subtitle:'')).join(', '):''}. Rank numbers compare only units whose rules are fully modeled; provisional scores are not assigned a rank. Scores are uncapped signed estimates, not grades or percentiles. Keyword values: {Object.entries(keywordPoints).map(([k,v])=>k+' '+v).join(', ')}. Raid/Restore/Exploit: +X; recognized Bounty: negative bucket. Conditional and complex effects are conservatively flagged rather than invented.</p><p>Scoring weights are experimental, not match-calibrated. Aspect flexibility is a general heuristic, not a deck-specific aspect penalty. Printed-resource reference estimates and free-play searches do not guarantee their value in a match.</p></div>}
 <button onClick={()=>setLegacy(true)}>Open previous synergy lab</button>
 </section>;
}
