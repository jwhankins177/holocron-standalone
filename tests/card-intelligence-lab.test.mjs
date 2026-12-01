import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {availability, defaults, score} from '../modern/lib/card-intelligence.ts';
import {buildLabCatalog, filterLabCards, getLabPartners, rankLabCards} from '../modern/lib/card-intelligence-lab.ts';

const catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8')).cards;
const card = (id, overrides = {}) => ({
  id, core: id, canonical: id, name: id, subtitle: '', type: 'Unit', set: 'SOR', number: '001',
  aspects: [], traits: [], keywords: [], cost: 2, power: 2, hp: 3, arena: 'Ground', rarity: 'Common',
  artist: '', variant: 'Normal', image: '', back: '', text: '', backText: '', epic: '', unique: false,
  ...overrides,
});
const deck = overrides => ({uid: 'deck', name: 'Test deck', author: '', leader: '', base: '', deck: [], sideboard: [], notes: '', ...overrides});
const vehicle = card('vehicle', {traits: ['Vehicle']});
const pilot = card('pilot', {traits: ['Pilot'], keywords: ['Piloting'], text: 'Piloting [C=2 Vigilance] (You may play this as an upgrade on a friendly Vehicle without a Pilot.)'});
const alternatePilot = {...pilot, id: 'pilot-alt', variant: 'Hyperspace'};
const filler = card('filler');

test('real catalog chooses stable normal printings and retains every printing', () => {
  const entries = buildLabCatalog(catalog);
  const reverse = buildLabCatalog(catalog.slice().reverse());
  assert.deepEqual(entries.map(entry => entry.card.id), reverse.map(entry => entry.card.id));
  assert.equal(entries.length, new Set(catalog.filter(card => ['Unit', 'Event', 'Upgrade', 'Leader', 'Base'].includes(card.type)).map(card => card.core || card.id)).size);
  const surgicalDroid = entries.find(entry => entry.card.id === 'SOR_059');
  assert.ok(surgicalDroid);
  assert.ok(surgicalDroid.printings.some(card => card.id === 'SOR_324'));
  assert.equal(surgicalDroid.card.variant, 'Normal');
  assert.equal(surgicalDroid.owned, null);
  assert.equal(surgicalDroid.premier, null);
  assert.deepEqual(filterLabCards(entries, {query: '  SOR_324  '}).map(entry => entry.card.core), [surgicalDroid.card.core]);
});

test('filters match alternate sets, core ownership and eligibility of any printing', () => {
  const normal = card('SOR_001', {core: 'shared', name: 'Test pilot', subtitle: 'A subtitle', traits: ['Pilot'], aspects: ['Vigilance']});
  const reprint = {...normal, id: 'JTL_100', canonical: 'SOR_001', set: 'JTL', variant: 'Hyperspace'};
  const neutral = card('neutral', {cost: 0, arena: 'Space'});
  const entries = buildLabCatalog([reprint, normal, neutral], new Map([['shared', 4]]), new Set(['JTL_100']));
  assert.equal(entries.find(entry => entry.card.core === 'shared').owned, 4);
  assert.equal(filterLabCards(entries, {set: 'JTL', query: 'subtitle', cost: '2', aspect: 'Vigilance', arena: 'Ground', trait: 'Pilot', ownedOnly: true, premierOnly: true}).length, 1);
  assert.deepEqual(filterLabCards(entries, {aspect: '__neutral', cost: '0'}).map(entry => entry.card.id), ['neutral']);
  assert.equal(filterLabCards(entries, {ownedOnly: true, arena: 'Space'}).length, 0);
  assert.equal(filterLabCards(entries, {query: 'not a card'}).length, 0);
  assert.equal(filterLabCards(buildLabCatalog([normal]), {premierOnly: true}).length, 0);
});

test('only units with finite printed stats are rated; ranks and ratings treat ties equally', () => {
  const cards = [card('strong', {power: 4}), card('twin', {power: 4}), card('weak', {power: 1}),
    card('leader', {type: 'Leader'}), card('token', {type: 'Token Unit'}), card('missing', {power: null}),
    card('invalid', {cost: Infinity}), card('event', {type: 'Event'})];
  const rows = rankLabCards(buildLabCatalog(cards));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row.rank), [1, 1, 3]);
  assert.deepEqual(rows.map(row => row.rating), [100, 100, 0]);
  assert.equal(rows[0].categories.strength.rank, rows[1].categories.strength.rank);
  assert.equal(rows[0].categories.ability.rank, 1);
  assert.equal(rows[0].categories.synergy, null);
  assert.equal(rows[0].bonus, 0);
  assert.ok(rankLabCards(buildLabCatalog([card('a'), card('b')])).every(row => row.rating === 50));
  assert.equal(rankLabCards(buildLabCatalog([card('single')]))[0].rating, 50);
  assert.deepEqual(rankLabCards([]), []);
});

test('filtering ranked rows preserves catalog rank and same-cost baseline', () => {
  const entries = buildLabCatalog([card('weak', {power: 1}), card('medium', {power: 2}), card('strong', {power: 3})]);
  const ranked = rankLabCards(entries);
  const matches = new Set(filterLabCards(entries, {query: 'weak'}).map(entry => entry.card.core));
  const visible = ranked.filter(row => matches.has(row.entry.card.core));
  assert.equal(visible[0].rank, 3);
  assert.equal(visible[0].total, 3);
  assert.equal(visible[0].baseline, score(entries.find(entry => entry.card.id === 'medium').card).value);
  assert.equal(visible[0].categories.strength.total, 3);
});

test('deck partners aggregate alternate copies and use the actual conditional draw pool', () => {
  const saved = deck({deck: [{id: 'vehicle', count: 3}, {id: 'pilot', count: 1}, {id: 'pilot-alt', count: 2}, {id: 'filler', count: 54}], sideboard: [{id: 'side-pilot', count: 3}]});
  const sidePilot = {...pilot, id: 'side-pilot', core: 'side-pilot'};
  const partners = getLabPartners(vehicle, [vehicle, pilot, alternatePilot, filler, sidePilot], defaults, {deck: saved, seen: 12});
  assert.equal(partners.length, 1);
  assert.equal(partners[0].copies, 3);
  assert.equal(partners[0].pool, 59);
  assert.equal(partners[0].probability, availability(3, 12, 59));
  assert.ok(partners[0].bonus > 0);
  assert.equal(partners[0].source, 'deck');
  const prospective = card('prospective', {traits: ['Vehicle']});
  const prospectivePartners = getLabPartners(prospective, [vehicle, pilot, alternatePilot, filler], defaults, {deck: saved, seen: 12});
  assert.equal(prospectivePartners[0].pool, 60);
  assert.equal(prospectivePartners[0].probability, availability(3, 12, 60));
});

test('leader/base availability is explicit and empty deck does not use catalog partners', () => {
  const leaderPilot = card('leader-support', {type: 'Leader', text: 'Action: Ready a friendly unit.'});
  const basePilot = card('base-support', {type: 'Base', text: 'Action: Ready a friendly unit.'});
  const pool = [vehicle, pilot, leaderPilot, basePilot];
  const partners = getLabPartners(vehicle, pool, defaults, {deck: deck({leader: leaderPilot.id, base: basePilot.id}), seen: 0});
  assert.equal(partners.length, 2);
  assert.ok(partners.every(partner => partner.probability === 1 && partner.bonus > 0));
  assert.deepEqual(new Set(partners.map(partner => partner.source)), new Set(['leader', 'base']));
  assert.deepEqual(getLabPartners(vehicle, pool, defaults, {deck: deck({}), seen: 12}), []);
  const catalogPartners = getLabPartners(vehicle, pool, defaults, {seen: 0, copies: 3});
  assert.ok(catalogPartners.filter(partner => partner.source !== 'catalog').every(partner => partner.copies === 1 && partner.probability === 1));
  assert.ok(catalogPartners.find(partner => partner.card.id === pilot.id).probability === 0);
});

test('context adds only the strongest positive pair; catalog search excludes self and tokens', () => {
  const otherPilot = {...pilot, id: 'other-pilot', core: 'other-pilot'};
  const tokenPilot = {...pilot, id: 'token-pilot', core: 'token-pilot', type: 'Token Unit'};
  const pool = [vehicle, pilot, alternatePilot, otherPilot, tokenPilot, filler];
  const saved = deck({deck: [{id: 'vehicle', count: 3}, {id: 'pilot', count: 3}, {id: 'other-pilot', count: 3}, {id: 'filler', count: 41}]});
  const entry = rankLabCards(buildLabCatalog(pool), defaults, {deck: saved, cards: pool, seen: 12}).find(row => row.entry.card.id === vehicle.id);
  const pairs = getLabPartners(vehicle, pool, defaults, {deck: saved, seen: 12});
  assert.equal(entry.bonus, Math.max(...pairs.map(partner => partner.bonus)));
  assert.ok(entry.bonus < pairs.reduce((sum, partner) => sum + partner.bonus, 0));
  assert.equal(entry.categories.synergy.value, entry.bonus);
  assert.ok(entry.index > entry.categories.strength.value);
  assert.equal(entry.index, 100 * (entry.value + entry.bonus) / entry.baseline);
  const catalogPairs = getLabPartners(vehicle, pool, defaults, {seen: 12, copies: 2});
  assert.equal(catalogPairs.length, 2);
  assert.ok(catalogPairs.every(partner => partner.probability === availability(2, 12, 49)));
  assert.ok(getLabPartners(pilot, pool).every(partner => partner.card.core !== pilot.core));
});

test('negative interactions remain visible without inflating the deck bonus', () => {
  const grit = card('grit', {text: 'Grit', keywords: ['Grit']});
  const healer = card('healer', {text: 'On Attack: You may heal 2 damage from another unit.'});
  const pool = [grit, healer, filler];
  const saved = deck({deck: [{id: grit.id, count: 3}, {id: healer.id, count: 3}, {id: filler.id, count: 44}]});
  const pairs = getLabPartners(grit, pool, defaults, {deck: saved});
  assert.equal(pairs.length, 1);
  assert.ok(pairs[0].bonus < 0);
  const row = rankLabCards(buildLabCatalog(pool), defaults, {deck: saved, cards: pool}).find(row => row.entry.card.id === grit.id);
  assert.equal(row.bonus, 0);
  assert.equal(row.bestPartner, null);
  assert.equal(row.index, row.categories.strength.value);
  assert.equal(row.categories.synergy.value, 0);
});

test('zeroed weights and a zero-value cost group produce finite neutral ratings', () => {
  const weights = Object.fromEntries(Object.keys(defaults).map(key => [key, 0]));
  const rows = rankLabCards(buildLabCatalog([card('one'), card('two')]), weights);
  assert.ok(rows.every(row => row.rating === 50 && row.value === 0 && row.index === 0 && row.baseline === 0));
});

test('a zero median preserves recognized ability points using a one-point denominator', () => {
  const rows = rankLabCards(buildLabCatalog([
    card('zero-a', {power: 0, hp: 0}), card('zero-b', {power: 0, hp: 0}),
    card('positive', {power: 0, hp: 0, text: 'When Played: Draw a card.'}),
  ]));
  const positive = rows.find(row => row.entry.card.id === 'positive');
  assert.equal(positive.baseline, 0);
  assert.equal(positive.value, 2.5);
  assert.equal(positive.categories.strength.value, 250);
  assert.equal(positive.index, 250);
  assert.equal(positive.rank, 1);
  assert.equal(positive.rating, 100);
  assert.ok(rows.filter(row => row !== positive).every(row => row.index === 0 && row.rank === 2));
});

test('a zero-median cost group retains a positive deck-pair bonus', () => {
  const zeroVehicle = {...vehicle, power: 0, hp: 0};
  const zeroFiller = {...filler, power: 0, hp: 0};
  const differentCostPilot = {...pilot, cost: 3};
  const pool = [zeroVehicle, zeroFiller, differentCostPilot];
  const saved = deck({deck: [{id: zeroVehicle.id, count: 3}, {id: zeroFiller.id, count: 44}, {id: differentCostPilot.id, count: 3}]});
  const row = rankLabCards(buildLabCatalog(pool), defaults, {deck: saved, cards: pool}).find(row => row.entry.card.id === zeroVehicle.id);
  assert.equal(row.baseline, 0);
  assert.equal(row.categories.strength.value, 0);
  assert.ok(row.bonus > 0);
  assert.equal(row.index, row.bonus * 100);
  assert.ok(Number.isFinite(row.rating));
});

test('real catalog ratings are finite and do not mutate input printings or collections', () => {
  const owned = new Map([[catalog[0].core, 3]]);
  const before = JSON.stringify(catalog);
  const rows = rankLabCards(buildLabCatalog(catalog, owned));
  assert.ok(rows.length > 1000);
  for (const row of rows) {
    assert.equal(row.entry.card.type, 'Unit');
    assert.ok([row.value, row.baseline, row.index, row.rating, row.rank, row.total,
      ...Object.values(row.categories).filter(Boolean).flatMap(category => [category.value, category.rank, category.total])].every(Number.isFinite), row.entry.card.id);
    assert.ok(row.rating >= 0 && row.rating <= 100);
  }
  assert.equal(JSON.stringify(catalog), before);
  assert.equal(owned.get(catalog[0].core), 3);
});
