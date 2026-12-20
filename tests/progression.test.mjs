import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfile, GOALS, ITEMS, UNLOCKS} from '../progression.js';

const key='dripcartoon.profile.v1';
function storage(raw=null) {
  const saves=new Map([[key,raw]]);
  return {
    getItem:id=>saves.get(id) ?? null,
    setItem:(id,value)=>saves.set(id,value)
  };
}

test('A guest has a complete free outfit, a starter balance and only one solo fighter', () => {
  const profile=createProfile(storage());
  const {coins,drip,owned,equipped}=profile.data;
  assert.deepEqual([coins,drip],[1250,300]);
  assert.deepEqual(equipped,{head:'hair',face:'bare',top:'basic',legs:'denim',shoes:'classic'});
  assert.deepEqual(owned,ITEMS.filter(i=>!i.price).map(i=>i.id));
  assert.equal(new Set(ITEMS.map(i=>i.id)).size,ITEMS.length);
  assert.deepEqual(Object.keys(UNLOCKS).filter(profile.canPlay),['rookie']);
  assert.equal(profile.canPlay('__proto__'),false);
});

test('Purchasing spends only the listed balance and equipping changes only one slot', () => {
  const store=storage();
  const p=createProfile(store);
  assert.equal(p.equip('storm'),false);
  assert.equal(p.purchase('unknown'),false);
  assert.equal(p.purchase('basic'),false);
  assert.equal(p.purchase('storm'),true);
  assert.equal(p.purchase('storm'),false);
  assert.equal(p.purchase('college'),false);
  assert.equal(p.purchase('heat'),true);
  assert.equal(p.purchase('racing'),false);
  assert.deepEqual([p.data.coins,p.data.drip],[700,51]);
  assert.equal(p.data.equipped.top,'basic');
  assert.equal(p.equip('heat'),true);
  assert.equal(p.equip('storm'),true);
  assert.equal(p.equip('basic'),true);
  assert.equal(p.data.equipped.shoes,'heat');
  assert.equal(p.topUp(),true);
  assert.deepEqual([p.data.coins,p.data.drip],[700,551]);
  const next=createProfile(store);
  assert.deepEqual(next.data,p.data);
  assert.equal(next.equip('storm'),true);
  assert.equal(next.data.equipped.top,'storm');
  assert.equal(next.purchase('storm'),false);
});

test('Only wins unlock fighters, and each unlock is announced once', () => {
  const store=storage();
  const p=createProfile(store);
  assert.equal(p.completeMatch('false'),false);
  const unlocks={10:'character1',25:'bomzh',50:'rider',75:'slider'};
  for (let wins=1;wins<=75;wins++) {
    assert.deepEqual(p.completeMatch(false),{coins:30,unlocked:[]});
    if (unlocks[wins]) assert.equal(p.canPlay(unlocks[wins]),false);
    assert.deepEqual(p.completeMatch(true),{coins:100,unlocked:unlocks[wins] ? [unlocks[wins]] : []});
    if (unlocks[wins]) assert.equal(p.canPlay(unlocks[wins]),true);
  }
  const reloaded=createProfile(store);
  assert.ok(Object.keys(UNLOCKS).every(reloaded.canPlay));
  assert.deepEqual([reloaded.data.matches,reloaded.data.wins,reloaded.data.coins],[150,75,1250+75*130]);
});

test('Quests reward eligible guests once, even across tabs and reloads', () => {
  const store=storage();
  const a=createProfile(store), b=createProfile(store);
  assert.equal(a.claim('missing'),false);
  for (const goal of GOALS) assert.equal(a.claim(goal.id),false);
  a.completeMatch(false);
  assert.equal(a.claim('debut'),true);
  assert.equal(b.claim('debut'),false);
  assert.equal(b.claim('winner'),false);
  for (const won of [true,false,true,true]) b.completeMatch(won);
  for (const id of ['regular','winner','streak']) assert.equal(a.claim(id),true);
  const next=createProfile(store);
  for (const goal of GOALS) assert.equal(next.claim(goal.id),false);
  assert.deepEqual([next.data.coins,next.data.drip],[1250+2*30+3*100+450,450]);
});

test('Unreadable saves and invalid inventory entries cannot break the wardrobe', () => {
  const defaults=createProfile(null).data;
  assert.deepEqual(createProfile(storage('{')).data,defaults);
  const {data}=createProfile(storage(JSON.stringify({
    coins:-2, drip:'999', matches:1, wins:3.7, claimed:['unknown','debut','debut','winner'],
    owned:['mask','unknown','mask'], equipped:{head:'mask',face:'mask',top:'storm'}
  })));
  assert.deepEqual(data,{
    ...defaults,matches:1,claimed:['debut'],owned:[...defaults.owned,'mask'],
    equipped:{...defaults.equipped,face:'mask'}
  });
});

test('Blocked or full storage still supports play and purchases in memory', () => {
  function blocked() { throw new Error('Storage unavailable'); }
  for (const backend of [null,{getItem:blocked},{...storage(),setItem:blocked}]) {
    const p=createProfile(backend);
    assert.equal(p.persistent,false);
    assert.equal(p.purchase('cap'),true);
    assert.equal(p.equip('cap'),true);
    assert.equal(p.data.equipped.head,'cap');
    assert.equal(p.data.drip,221);
    assert.equal(p.completeMatch(true).coins,100);
  }
});
