import type {Card} from './model';

export type PrintingGroup={card:Card;printings:Card[]};
export const printingIdentity=(card:Card)=>card.core||card.canonical||card.id;

function priority(card:Card){
 const normal=card.variant==='Normal'&&!card.foilOnly;
 return normal&&card.id===card.canonical?0:normal?1:card.id===card.canonical?2:!card.foilOnly?3:4;
}

// Apply this AFTER filtering: a set, finish, ownership, search or variant
// filter must never select a representative which did not match the filter.
// Keep all matching printing IDs for editing and collection totals.
export function groupCardPrintings(cards:readonly Card[],allPrintings:boolean):PrintingGroup[]{
 if(allPrintings)return cards.map(card=>({card,printings:[card]}));
 const groups=new Map<string,Card[]>();
 for(const card of cards){
  const key=printingIdentity(card),existing=groups.get(key);
  if(existing)existing.push(card);else groups.set(key,[card]);
 }
 return [...groups.values()].map(printings=>{
  printings.sort((a,b)=>priority(a)-priority(b)||a.id.localeCompare(b.id));
  return {card:printings[0],printings};
 });
}
