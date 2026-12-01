import type {Card, Deck} from './model';
import {availability, defaults, score, synergy, type Weights} from './card-intelligence';

const playableTypes = new Set(['Unit', 'Event', 'Upgrade', 'Leader', 'Base']);
const coreOf = (card: Card) => card.core || card.id;
const finite = (value: number) => Number.isFinite(value) ? value : 0;
const countOf = (value: number) => Math.max(0, Math.floor(finite(value)));
const keyValue = (value: number) => Math.round(finite(value) * 1e8) / 1e8;

export type LabCard = {
  card: Card;
  printings: Card[];
  owned: number | null;
  premier: boolean | null;
  search: string;
};
export type LabFilters = {
  query: string;
  cost: string;
  aspect: string;
  arena: string;
  trait: string;
  set: string;
  ownedOnly: boolean;
  premierOnly: boolean;
};
export const defaultLabFilters: LabFilters = {
  query: '', cost: '', aspect: '', arena: '', trait: '', set: '', ownedOnly: false, premierOnly: false,
};
export type LabPartner = {
  card: Card;
  lines: {label: string; value: number}[];
  bonus: number;
  probability: number;
  copies: number;
  pool: number;
  source: 'leader' | 'base' | 'deck' | 'catalog';
};
export type LabCategory = {value: number; rank: number; total: number};
export type LabRating = {
  entry: LabCard;
  value: number;
  baseline: number;
  index: number;
  rating: number;
  rank: number;
  total: number;
  categories: {strength: LabCategory; efficiency: LabCategory; ability: LabCategory; synergy: LabCategory | null};
  review: boolean;
  lines: {label: string; value: number}[];
  bonus: number;
  bestPartner: LabPartner | null;
};

function printingOrder(a: Card, b: Card) {
  const preference = (card: Card) => {
    const normal = card.variant === 'Normal' && !card.foilOnly;
    return card.id === card.canonical && normal ? 0 : normal ? 1 : card.id === card.canonical ? 2 : !card.foilOnly ? 3 : 4;
  };
  return preference(a) - preference(b) || a.id.localeCompare(b.id);
}

/** One gameplay identity, retaining every printing for search, sets and eligibility. */
export function buildLabCatalog(cards: Card[], ownedByCore?: ReadonlyMap<string, number>, premierIds?: ReadonlySet<string>): LabCard[] {
  const groups = new Map<string, Card[]>();
  for (const card of cards) {
    if (!playableTypes.has(card.type)) continue;
    const key = coreOf(card);
    const group = groups.get(key);
    if (group) group.push(card);
    else groups.set(key, [card]);
  }
  return [...groups].map(([core, cards]) => {
    const printings = cards.slice().sort(printingOrder);
    return {
      card: printings[0], printings,
      owned: ownedByCore ? countOf(ownedByCore.get(core) ?? 0) : null,
      premier: premierIds ? printings.some(card => premierIds.has(card.id)) : null,
      search: printings.map(card => [card.name, card.subtitle, card.id, card.set, card.text, card.backText,
        ...(card.traits || []), ...(card.keywords || [])].join(' ')).join(' ').toLowerCase(),
    };
  }).sort((a, b) => a.card.name.localeCompare(b.card.name) || a.card.subtitle.localeCompare(b.card.subtitle) || a.card.id.localeCompare(b.card.id));
}

export function filterLabCards(entries: LabCard[], filters: Partial<LabFilters> = {}): LabCard[] {
  const query = (filters.query || '').trim().toLowerCase();
  return entries.filter(entry => {
    const card = entry.card;
    return (!query || entry.search.includes(query)) &&
      (!filters.cost || card.cost === Number(filters.cost)) &&
      (!filters.aspect || (filters.aspect === '__neutral' ? !card.aspects.length : card.aspects.includes(filters.aspect))) &&
      (!filters.arena || card.arena === filters.arena) &&
      (!filters.trait || card.traits.includes(filters.trait)) &&
      (!filters.set || entry.printings.some(card => card.set === filters.set)) &&
      (!filters.ownedOnly || (entry.owned !== null && entry.owned > 0)) &&
      (!filters.premierOnly || entry.premier === true);
  });
}

type PartnerCandidate = {card: Card; copies: number; source: LabPartner['source']};
type PartnerPool = {candidates: PartnerCandidate[]; size: number; mainCounts: Map<string, number>; inDeck: boolean};

function partnerPool(cards: Card[], deck?: Deck, copies = 3): PartnerPool {
  if (!deck) return {
    candidates: buildLabCatalog(cards).map(entry => {
      const source: LabPartner['source'] = entry.card.type === 'Leader' ? 'leader' : entry.card.type === 'Base' ? 'base' : 'catalog';
      // A prospective leader/base starts in play if chosen, rather than being
      // sampled as three copies from the main deck.
      return {card: entry.card, copies: source === 'catalog' ? countOf(copies) : 1, source};
    }),
    size: 49, mainCounts: new Map(), inDeck: false,
  };
  const byId = new Map(cards.map(card => [card.id, card]));
  const mainCounts = new Map<string, number>();
  const candidates = new Map<string, PartnerCandidate>();
  let size = 0;
  for (const entry of deck.deck) {
    const count = countOf(entry.count);
    size += count;
    const card = byId.get(entry.id);
    if (!card || !count || !playableTypes.has(card.type)) continue;
    const core = coreOf(card);
    mainCounts.set(core, (mainCounts.get(core) || 0) + count);
    const existing = candidates.get(core);
    if (existing) existing.copies += count;
    else candidates.set(core, {card, copies: count, source: 'deck'});
  }
  for (const source of ['leader', 'base'] as const) {
    const card = byId.get(deck[source]);
    if (card) candidates.set(coreOf(card), {card, copies: 1, source});
  }
  return {candidates: [...candidates.values()], size, mainCounts, inDeck: true};
}

function partnersFromPool(card: Card, pool: PartnerPool, weights: Weights, seen: number): LabPartner[] {
  // Condition on one selected copy being available only if it belongs to this main deck.
  const size = pool.inDeck ? Math.max(0, pool.size - Number((pool.mainCounts.get(coreOf(card)) || 0) > 0)) : pool.size;
  return pool.candidates.flatMap(candidate => {
    if (coreOf(candidate.card) === coreOf(card)) return [];
    const lines = synergy(card, candidate.card, weights);
    if (!lines.length) return [];
    const probability = candidate.source === 'leader' || candidate.source === 'base'
      ? 1 : availability(candidate.copies, seen, size);
    return [{...candidate, lines, probability, pool: size,
      bonus: finite(lines.reduce((sum, line) => sum + line.value, 0) * probability * .8 * .9)}];
  }).sort((a, b) => b.bonus - a.bonus || a.card.name.localeCompare(b.card.name) || a.card.id.localeCompare(b.card.id));
}

export function getLabPartners(card: Card, cards: Card[], weights: Weights = defaults,
  options: {deck?: Deck; seen?: number; copies?: number} = {}): LabPartner[] {
  return partnersFromPool(card, partnerPool(cards, options.deck, options.copies ?? 3), weights, options.seen ?? 12);
}

function ranks(values: number[]): Map<number, number> {
  const result = new Map<number, number>();
  values.map(keyValue).sort((a, b) => b - a).forEach((value, index) => {
    if (!result.has(value)) result.set(value, index + 1);
  });
  return result;
}
const median = (values: number[]) => {
  const ordered = values.slice().sort((a, b) => a - b);
  return ordered.length ? (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2 : 0;
};

/** Always rank the entire rated catalog before applying picker filters. */
export function rankLabCards(entries: LabCard[], weights: Weights = defaults,
  context?: {deck: Deck; cards: Card[]; seen?: number}): LabRating[] {
  const units = entries.filter(({card}) => card.type === 'Unit' &&
    [card.cost, card.power, card.hp].every(value => value !== null && Number.isFinite(value) && value >= 0));
  const raw = units.map(entry => ({entry, scored: score(entry.card, weights)}));
  const valuesByCost = new Map<number, number[]>();
  for (const {entry, scored} of raw) {
    const cost = entry.card.cost!;
    const group = valuesByCost.get(cost);
    if (group) group.push(scored.value);
    else valuesByCost.set(cost, [scored.value]);
  }
  const baselines = new Map([...valuesByCost].map(([cost, values]) => [cost, median(values)]));
  const pool = context ? partnerPool(context.cards, context.deck) : null;
  const rows = raw.map(({entry, scored}) => {
    const baseline = baselines.get(entry.card.cost!) || 0;
    const partners = pool ? partnersFromPool(entry.card, pool, weights, context?.seen ?? 12) : [];
    const bestPartner = partners.find(partner => partner.bonus > 0) || null;
    const bonus = bestPartner?.bonus || 0;
    // A zero median can coexist with recognized ability or partner points.
    // Preserve those distinctions while reporting the actual median separately.
    const denominator = baseline > 0 ? baseline : 1;
    const strength = finite(100 * scored.value / denominator);
    const index = finite(100 * (scored.value + bonus) / denominator);
    return {entry, scored, baseline, bestPartner, bonus, strength, index};
  });
  const overallRanks = ranks(rows.map(row => row.index));
  const strengthRanks = ranks(rows.map(row => row.strength));
  const efficiencyRanks = ranks(rows.map(row => row.scored.efficiency));
  const abilityRanks = ranks(rows.map(row => row.scored.ability));
  const synergyRanks = ranks(rows.map(row => row.bonus));
  const total = rows.length;
  const category = (value: number, ranking: Map<number, number>): LabCategory => ({value, rank: ranking.get(keyValue(value))!, total});
  return rows.map(row => {
    const rank = overallRanks.get(keyValue(row.index))!;
    return {
      entry: row.entry, value: row.scored.value, baseline: row.baseline, index: row.index,
      rating: total <= 1 || overallRanks.size <= 1 ? 50 : Math.round(100 * (total - rank) / (total - 1)), rank, total,
      categories: {
        strength: category(row.strength, strengthRanks),
        efficiency: category(row.scored.efficiency, efficiencyRanks),
        ability: category(row.scored.ability, abilityRanks),
        synergy: context ? category(row.bonus, synergyRanks) : null,
      },
      review: row.scored.review, lines: row.scored.lines, bonus: row.bonus, bestPartner: row.bestPartner,
    };
  }).sort((a, b) => a.rank - b.rank || a.entry.card.name.localeCompare(b.entry.card.name) || a.entry.card.id.localeCompare(b.entry.card.id));
}
