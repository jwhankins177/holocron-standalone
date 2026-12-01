import type {Card} from './model';
export const ENGINE_VERSION='0.1.0-beta';
export const defaults={power:1,hp:.8,damage:1.2,draw:2.5,heal:.6,synergy:1};
export type Weights=typeof defaults;
export function score(c:Card,w:Weights=defaults){
 const lines:{label:string,value:number}[]=[];
 const add=(label:string,value:number)=>lines.push({label,value});
 const p=c.power??0,h=c.hp??0;
 add('Power',p*w.power);add('HP',h*w.hp);
 const t=c.text||'', k=(c.keywords||[]).join(' ')+' '+t;
 if(/\bambush\b/i.test(k))add('Ambush',p*.6);
 if(/\bshielded\b/i.test(k))add('Shielded',2.4);
 if(/\bsentinel\b/i.test(k))add('Sentinel',h*.35);
 if(/\bgrit\b/i.test(k))add('Grit',Math.max(0,h-1)*.375);
 for(const [word,factor] of [['Raid',.7],['Restore',w.heal*1.4]] as const){const m=k.match(new RegExp('\\b'+word+'\\s+(\\d+)','i'));if(m)add(word,Number(m[1])*factor)}
 // Only simple unconditional on-play effects are automatically valued.
 if(/^\s*when played:/i.test(t)&&! /\b(if|may|for each|unless|another|instead)\b/i.test(t)){
 const d=t.match(/deal (\d+) damage to (?:a|an|target) (?:enemy )?unit/i);if(d)add('On-play unit damage',Number(d[1])*w.damage);
 const draw=t.match(/draw (\d+|a|one) cards?/i);if(draw)add('On-play draw',(Number(draw[1])||1)*w.draw);
 }
 const value=lines.reduce((s,x)=>s+x.value,0);
 return {value,efficiency:value/((c.cost??0)+1),lines,review:!!t.trim()||!!c.backText||!!c.epic};
}
export function availability(copies:number,seen:number,pool=49){let miss=1;for(let i=0;i<Math.min(seen,pool);i++)miss*=Math.max(0,pool-copies-i)/(pool-i);return 1-miss}
export function synergy(a:Card,b:Card,w:Weights=defaults){
 if(a.id===b.id||(a.core&&a.core===b.core))return [];
 const result:{label:string,value:number}[]=[];
 const test=(source:Card,target:Card)=>{
 const t=source.text||'', traits=target.traits||[], k=(target.keywords||[]).join(' ')+' '+target.text;
 if(/\bpiloting\b/i.test(t+' '+(source.keywords||[]).join(' '))&&target.type==='Unit'&&traits.some(x=>/^vehicle$/i.test(x)))result.push({label:source.name+' → eligible Vehicle candidate',value:2});
 if(/\bready\b/i.test(t)&&/\bunit\b/i.test(t)&&target.type==='Unit'&&(target.power??0)>0)result.push({label:source.name+' → extra attack candidate',value:(target.power??0)*.5});
 if(/\bcreate\b.*\btoken\b/i.test(t)&&/\b(coordinate|exploit)\b/i.test(k))result.push({label:source.name+' → token support candidate',value:1.5});
 if(/\bheal\b/i.test(t)&&/\bgrit\b/i.test(k))result.push({label:source.name+' → possible Grit conflict',value:-.5});
 for(const trait of traits){if(trait.length>2&&t.toLowerCase().includes(trait.toLowerCase())&&/gets? \+|give|ready|heal|costs? .*less/i.test(t))result.push({label:source.name+' → '+trait+' support candidate',value:1.5});}
 };test(a,b);test(b,a);
 return result.map(x=>({...x,value:x.value*w.synergy}));
}
