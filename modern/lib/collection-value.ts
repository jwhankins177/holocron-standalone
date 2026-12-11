import type {Owned} from './model';

export type ValuePrices={normal:number|null;foil:number|null};
export function collectionValue(collection:Owned[],values:Readonly<Record<string,ValuePrices>>){
 let cents=0,missing=0;
 for(const row of collection){
  const price=values[row.id]?.[row.foil?'foil':'normal'];
  if(price==null)missing+=row.count;
  else cents+=Math.round(price*100)*row.count;
 }
 return {amount:cents/100,missing};
}

// Collection tiles show the full value of the exact owned printing and selected finish.
// Catalog/deck tiles show a single copy. Unknown amounts never masquerade as zero.
export function displayCardValue(price:ValuePrices|undefined,foilOnly:boolean,rows?:readonly Owned[],finish?:string):number|null{
 if(!price)return null;
 if(rows!==undefined){
  const selected=rows.filter(row=>row.count>0&&(!finish||row.foil===(finish==='foil')));
  if(!selected.length)return null;
  let cents=0;
  for(const row of selected){const value=price[row.foil?'foil':'normal'];if(value==null)return null;cents+=Math.round(value*100)*row.count}
  return cents/100;
 }
 return price[finish==='foil'||foilOnly?'foil':'normal']??null;
}
