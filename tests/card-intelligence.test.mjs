import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {score,synergy,availability,defaults} from '../modern/lib/card-intelligence.ts';

const cards=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8')).cards;
const byId=new Map(cards.map(card=>[card.id,card]));
const card=id=>{assert.ok(byId.has(id),`catalog contains ${id}`);return byId.get(id)};
const unit=(overrides={})=>({...card('SOR_111'),id:'TEST_001',core:'test-1',name:'Test unit',text:'',keywords:[],power:3,hp:4,cost:2,aspects:[],traits:[],...overrides});
const partner=(overrides={})=>unit({id:'TEST_002',core:'test-2',name:'Partner',...overrides});
const bonus=(a,b)=>synergy(a,b).reduce((sum,line)=>sum+line.value,0);

test('standalone score reports additive strength and ability breakdown',()=>{
 const row=score(card('SOR_111')); // Patrolling V-Wing: draw a card.
 assert.equal(row.ability,defaults.draw);
 assert.equal(row.strength,card('SOR_111').power+card('SOR_111').hp*defaults.hp);
 assert.equal(row.value,row.strength+row.ability);
 assert.equal(row.value,row.lines.reduce((sum,line)=>sum+line.value,0));
 assert.equal(row.review,false);
 assert.equal(row.efficiency,row.value/(card('SOR_111').cost+1));
});

test('catalog keyword metadata does not grant conditional or other-card abilities',()=>{
 for(const id of ['SOR_079','SOR_100','SOR_114','SOR_140','TWI_106']){
  const row=score(card(id));
  assert.equal(row.ability,0,`${id}: ${card(id).text}`);
  assert.equal(row.review,true);
 }
 assert.ok(score(card('SOR_195')).lines.some(line=>line.label==='Ambush'));
 assert.equal(score(card('SOR_195')).review,false);
});

test('reminders and HTML formatting do not hide printed keywords or double count them',()=>{
 const row=score(unit({text:'<b>Ambush</b> (After you play this unit, it may ready and attack an enemy unit.)<br>Raid 2<br>When Played: Draw a card.'}));
 assert.equal(row.review,false);
 assert.equal(row.lines.filter(line=>line.label==='Ambush').length,1);
 assert.ok(Math.abs(row.ability-(3*.6+2*.7+2.5))<1e-12);
});

test('conditional, paid and opponent draws stay unmodeled',()=>{
 for(const text of ['When Played: If you control a Rebel, draw a card.','When Played: You may pay 2. If you do, draw a card.','When Played: Each opponent draws a card.','When Played: Draw a card. Deal 2 damage to your base.']){
  const row=score(unit({text}));
  assert.equal(row.ability,0,text);
  assert.equal(row.review,true,text);
 }
});

test('draw availability matches a known hypergeometric result and is bounded',()=>{
 assert.ok(Math.abs(availability(3,2,10)-(1-7/10*6/9))<1e-12);
 assert.ok(Math.abs(availability(1,1,49)-1/49)<1e-12);
 assert.equal(availability(0,12),0);
 assert.equal(availability(3,0),0);
 assert.equal(availability(3,49),1);
 for(const [copies,seen,pool] of [[-2,5,49],[3,-5,49],[3,5,0],[Infinity,2,49],[3,Infinity,49],[3,5,NaN],[99,99,20],[3.5,4.2,49]]){
  const value=availability(copies,seen,pool);
  assert.ok(Number.isFinite(value)&&value>=0&&value<=1);
 }
 assert.ok(availability(3,12)>availability(2,12));
 assert.ok(availability(3,13)>availability(3,12));
});

test('self, reprints, Ambush reminders and self-ready text are not pair synergy',()=>{
 assert.deepEqual(synergy(unit(),unit()),[]);
 assert.deepEqual(synergy(unit(),partner({core:'test-1'})),[]);
 assert.equal(bonus(card('SOR_195'),unit()),0);
 assert.equal(bonus(card('SOR_184'),unit()),0);
 assert.equal(bonus(unit({text:'When this unit is attacked: Ready it.'}),partner()),0);
 assert.equal(bonus(unit({text:"Your opponent can't ready a unit."}),partner()),0);
 assert.equal(bonus(card('SOR_129'),unit()),0);
});

test('ready candidates honor printed aspect, power, type and arena restrictions',()=>{
 assert.ok(bonus(card('SOR_226'),unit({aspects:['Villainy']}))>0);
 assert.equal(bonus(card('SOR_226'),unit({aspects:['Heroism']})),0);
 assert.ok(bonus(card('SOR_169'),unit({power:3}))>0);
 assert.equal(bonus(card('SOR_169'),unit({power:4})),0);
 assert.equal(bonus(card('SOR_169'),unit({type:'Leader'})),0);
 assert.ok(bonus(unit({text:'Ready another friendly ground unit.'}),partner({arena:'Ground'}))>0);
 assert.equal(bonus(unit({text:'Ready another friendly ground unit.'}),partner({arena:'Space'})),0);
 assert.equal(bonus(unit({text:'Ready another upgraded unit.'}),partner()),0);
});

test('pilot candidates require a Vehicle and remain explicit about board state',()=>{
 const pilot=cards.find(c=>c.type==='Unit'&&/^Piloting /i.test(c.text));
 assert.ok(pilot);
 const lines=synergy(pilot,unit({traits:['Vehicle']}));
 assert.equal(lines.length,1);
 assert.match(lines[0].label,/requires no Pilot attached/);
 assert.equal(bonus(pilot,unit({traits:['Trooper']})),0);
 assert.equal(bonus(pilot,unit({type:'Leader',traits:['Vehicle']})),0);
 assert.equal(bonus(pilot,unit({traits:['Vehicle'],text:"This unit can't have upgrades."})),0);
});

test('only unit tokens support Coordinate or Exploit',()=>{
 const target=partner({text:'Coordinate - Raid 2'});
 assert.ok(bonus(unit({text:'When Played: Create a Clone Trooper token.'}),target)>0);
 for(const text of ['Create a Credit token.','Create a Force token.','Create a Shield token.','An opponent may create a Battle Droid token.'])assert.equal(bonus(unit({text}),target),0,text);
});

test('base healing and Restore do not create Grit conflicts',()=>{
 const grit=partner({text:'Grit (This unit gets +1/+0 for each damage on it.)'});
 assert.equal(bonus(unit({text:'Restore 2 (When this unit attacks, heal 2 damage from your base.)'}),grit),0);
 assert.equal(bonus(unit({text:'Heal 3 damage from your base.'}),grit),0);
 assert.ok(bonus(unit({text:'On Attack: You may heal 2 damage from another unit.'}),grit)<0);
});

test('printed friendly buffs match full traits without substring or self-only matches',()=>{
 assert.ok(bonus(card('SOR_100'),unit({traits:['Vehicle']}))>0);
 assert.equal(bonus(card('SOR_100'),unit({traits:['Trooper']})),0);
 assert.equal(bonus(unit({text:'Each friendly First Order unit gets +1/+1.'}),partner({traits:['Order']})),0);
 assert.equal(bonus(unit({text:'While you control a Trooper, this unit gets +1/+1.'}),partner({traits:['Trooper']})),0);
});

test('all catalog units have finite nonnegative scores with additive breakdowns',()=>{
 const units=cards.filter(c=>c.type==='Unit'&&c.cost!==null);
 assert.ok(units.length>1000);
 for(const c of units){
  const row=score(c);
  for(const value of [row.value,row.strength,row.ability,row.efficiency])assert.ok(Number.isFinite(value)&&value>=-1e-12,c.id);
  assert.ok(Math.abs(row.value-row.strength-row.ability)<1e-9,c.id);
 }
 for(const w of [{...defaults,power:NaN},{...defaults,hp:Infinity},{...defaults,draw:-3}])assert.ok(Number.isFinite(score(card('SOR_111'),w).value));
});
