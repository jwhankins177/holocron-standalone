import type {Card} from './model';

export const ENGINE_VERSION='0.2.0-beta';
export const defaults={power:1,hp:.8,damage:1.2,draw:2.5,heal:.6,synergy:1};
export type Weights=typeof defaults;
export type ScoreLine={label:string;value:number};

const nonnegative=(value:number|null|undefined)=>Number.isFinite(value)?Math.max(0,value!):0;
const weight=(value:number,fallback:number)=>Number.isFinite(value)?Math.min(5,Math.max(0,value)):fallback;

// Catalog keyword lists also include keywords granted to OTHER cards. Read the
// printed clauses instead, without treating reminder text as another ability.
function rulesText(text=''){
 let result=text.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/[‘’]/g,"'").replace(/[‑–—]/g,'-');
 while(/\([^()]*\)/.test(result))result=result.replace(/\([^()]*\)/g,'');
 return result;
}
function printedKeyword(text:string,keyword:string){
 return new RegExp('(?:^|[\\n.;])\\s*'+keyword+'\\b','i').test(text);
}

export function score(c:Card,w:Weights=defaults){
 const lines:ScoreLine[]=[];
 const add=(label:string,value:number)=>lines.push({label,value});
 const p=nonnegative(c.power),h=nonnegative(c.hp);
 add('Power',p*weight(w.power,defaults.power));
 add('HP',h*weight(w.hp,defaults.hp));
 const strength=lines.reduce((sum,line)=>sum+line.value,0);
 let remaining=rulesText(c.text);
 const keywordValues:Record<string,number>={Ambush:p*.6,Shielded:2.4,Sentinel:h*.35,Grit:Math.max(0,h-1)*.375};
 // Only a keyword printed as its own clause is valued without board context.
 for(const [keyword,value] of Object.entries(keywordValues)){
  const pattern=new RegExp('(^|[\\n.;])\\s*'+keyword+'(?=\\s*(?:$|[\\n.;]))','gi');
  if(pattern.test(remaining)){add(keyword,value);remaining=remaining.replace(pattern,'$1');}
 }
 for(const [keyword,factor] of [['Raid',.7],['Restore',weight(w.heal,defaults.heal)*1.4]] as const){
  const pattern=new RegExp('(^|[\\n.;])\\s*'+keyword+'\\s+(\\d+)(?=\\s*(?:$|[\\n.;]))','gi');
  const match=pattern.exec(remaining);
  if(match){add(keyword,Number(match[2])*factor);remaining=remaining.replace(pattern,'$1');}
 }
 // Exact simple on-play clauses only: costs, conditions, optional targets and
 // subsequent drawbacks must stay visible as unmodeled rules.
 remaining=remaining.replace(/(^|\n)\s*When Played:\s*Draw (\d+|a|one) cards?\.?(?=\s*(?:$|\n))/gi,(_,prefix,amount)=>{
  add('On-play draw',(Number(amount)||1)*weight(w.draw,defaults.draw));return prefix;
 });
 remaining=remaining.replace(/(^|\n)\s*When Played:\s*Deal (\d+) damage to (?:a|an|target) (?:enemy )?unit\.?(?=\s*(?:$|\n))/gi,(_,prefix,amount)=>{
  add('On-play unit damage',Number(amount)*weight(w.damage,defaults.damage));return prefix;
 });
 const value=lines.reduce((sum,line)=>sum+line.value,0);
 const review=!!remaining.replace(/[\s.;]/g,'')||!!c.backText||!!c.epic||(!c.text&&(c.keywords||[]).length>0);
 return {value,strength,ability:value-strength,efficiency:value/(nonnegative(c.cost)+1),lines,review};
}

/** Probability of at least one partner in draws without replacement. */
export function availability(copies:number,seen:number,pool=49){
 const size=Math.floor(nonnegative(pool));
 const count=Math.min(size,Math.floor(nonnegative(copies)));
 const draws=Math.min(size,Math.floor(nonnegative(seen)));
 if(!size||!count||!draws)return 0;
 let miss=1;
 for(let i=0;i<draws;i++)miss*=Math.max(0,size-count-i)/(size-i);
 return Math.max(0,Math.min(1,1-miss));
}

// Accept only restrictions we can check from printed data. Unknown stateful
// descriptors (damaged, upgraded, etc.) are deliberately not assumed true.
function matchesUnit(target:Card,descriptor:string){
 if(target.type!=='Unit')return false;
 let rest=descriptor.trim().toLowerCase().replace(/\bfriendly\b/g,'').replace(/\bnon-leader\b/g,'').trim();
 if(/\bnon-unique\b/.test(rest)){if(target.unique)return false;rest=rest.replace(/\bnon-unique\b/g,'').trim();}
 const attributes=[...(target.traits||[]),...(target.aspects||[]),target.arena].filter(Boolean).map(value=>value.toLowerCase()).sort((a,b)=>b.length-a.length);
 for(const attribute of attributes){
  const escaped=attribute.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  rest=rest.replace(new RegExp('(^|\\s)'+escaped+'(?=\\s|$)','g'),' ').trim();
 }
 return !rest;
}

export function synergy(a:Card,b:Card,w:Weights=defaults){
 if(a.id===b.id||(a.core&&a.core===b.core))return [];
 const result:ScoreLine[]=[];
 const test=(source:Card,target:Card)=>{
  const text=rulesText(source.text),targetText=rulesText(target.text);
  if(source.type==='Unit'&&printedKeyword(text,'Piloting')&&target.type==='Unit'&&target.traits.some(trait=>/^vehicle$/i.test(trait))&&!/\b(?:can't|cannot) (?:have|be given) upgrades\b/i.test(targetText)){
   result.push({label:source.name+' → Vehicle / pilot candidate (requires no Pilot attached)',value:2});
  }
  for(const clause of text.split(/[.\n]/)){
   // Exclude opponent effects, restrictions and quoted abilities on upgrades.
   if(/\b(opponent|enemy|can't|cannot|not|bounty|attached)\b|["“”]/i.test(clause))continue;
   const ready=clause.match(/\bready (?:a|an|another)\s+(.*?)unit\b(.*)$/i);
   if(ready&&matchesUnit(target,ready[1])&&nonnegative(target.power)>0){
    const tail=ready[2].trim();
    const limit=tail.match(/^with (\d+) or less power$/i);
    const costLimit=tail.match(/^that costs (\d+) or less$/i);
    if(!tail||(limit&&target.power!==null&&target.power<=Number(limit[1]))||(costLimit&&target.cost!==null&&target.cost<=Number(costLimit[1]))){
     result.push({label:source.name+' → extra attack candidate',value:nonnegative(target.power)*.5});
    }
   }
   if(/\bcreate (?:a|an|\d+|up to \d+) (?:clone trooper|battle droid) tokens?\b/i.test(clause)&&/\b(coordinate|exploit)\b/i.test(targetText)){
    result.push({label:source.name+' → unit-token support candidate',value:1.5});
   }
   const heal=clause.match(/\bheal (?:up to )?\d+ damage from (?:a|an|another)\s+(.*?)unit(?:\s+or base)?\s*$/i);
   if(heal&&matchesUnit(target,heal[1])&&printedKeyword(targetText,'Grit')){
    result.push({label:source.name+' → optional healing can reduce Grit power',value:-.5});
   }
   const buff=clause.match(/^\s*each (?:other )?friendly (.*?)unit gets? \+\d+\/\+\d+(?:\s|$)/i);
   if(buff&&matchesUnit(target,buff[1]))result.push({label:source.name+' → matching unit support candidate',value:1.5});
  }
 };
 test(a,b);test(b,a);
 // Repeated printed clauses must not multiply one candidate interaction.
 return [...new Map(result.map(line=>[line.label,line])).values()].map(line=>({...line,value:line.value*weight(w.synergy,defaults.synergy)}));
}
