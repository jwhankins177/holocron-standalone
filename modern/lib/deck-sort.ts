import type {Card,Deck,Entry} from './model.ts';

export const deckSortOptions=[
 ['newest','Newest added'],
 ['oldest','Oldest added'],
 ['name-asc','Name A–Z'],
 ['name-desc','Name Z–A'],
 ['leader','Leader A–Z'],
 ['size-desc','Most main-deck cards'],
 ['size-asc','Fewest main-deck cards'],
] as const;
export type DeckSortMode=typeof deckSortOptions[number][0];
export const defaultDeckSort:DeckSortMode='newest';
export function isDeckSortMode(value:unknown):value is DeckSortMode{
 return deckSortOptions.some(([key])=>key===value);
}
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const cardCount=(deck:Deck)=>deck.deck.reduce((total,row)=>total+row.count,0);

/** Added order comes from the workspace array, not a guessed timestamp. */
export function sortDecks(decks:readonly Deck[],byId:ReadonlyMap<string,Card>,favoriteIds:readonly string[],mode:DeckSortMode=defaultDeckSort,favoritesFirst=true){
 const favorites=new Set(favoriteIds);
 const rows=decks.map((deck,index)=>({deck,index,leader:byId.get(deck.leader)?.name||'',size:cardCount(deck)}));
 rows.sort((a,b)=>{
  if(favoritesFirst){
   const difference=Number(favorites.has(b.deck.uid))-Number(favorites.has(a.deck.uid));
   if(difference)return difference;
  }
  switch(mode){
   case 'newest':return b.index-a.index;
   case 'oldest':return a.index-b.index;
   case 'name-asc':return collator.compare(a.deck.name,b.deck.name)||a.index-b.index;
   case 'name-desc':return collator.compare(b.deck.name,a.deck.name)||a.index-b.index;
   case 'leader':return Number(!a.leader)-Number(!b.leader)||collator.compare(a.leader,b.leader)||collator.compare(a.deck.name,b.deck.name)||a.index-b.index;
   case 'size-desc':return b.size-a.size||collator.compare(a.deck.name,b.deck.name)||a.index-b.index;
   case 'size-asc':return a.size-b.size||collator.compare(a.deck.name,b.deck.name)||a.index-b.index;
  }
 });
 return rows.map(row=>row.deck);
}

/** Count main-deck copies per tag, then rank by frequency with alphabetical ties. */
export function sortDeckTags(entries:readonly Entry[],byId:ReadonlyMap<string,Card>,field:'keywords'|'traits') {
 const counts=new Map<string,number>();
 for(const {id,count} of entries){
  for(const tag of new Set(byId.get(id)?.[field]||[])){
   counts.set(tag,(counts.get(tag)||0)+count);
  }
 }
 return [...counts].sort(([a,aCount],[b,bCount])=>bCount-aCount||collator.compare(a,b));
}
