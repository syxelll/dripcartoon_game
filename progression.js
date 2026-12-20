// Local guest save for the demo. Cosmetic purchases never change fight stats.
export const UNLOCKS = {rookie:0, character1:10, bomzh:25, rider:50, slider:75};
export const ITEMS = [
  {id:'basic',   slot:'top',   name:'База',          price:0,   currency:'coins'},
  {id:'racing',  slot:'top',   name:'Форсаж',        price:850, currency:'coins'},
  {id:'storm',   slot:'top',   name:'Разряд',        price:249, currency:'drip'},
  {id:'college', slot:'top',   name:'Варсити',       price:149, currency:'drip'},
  {id:'hair',    slot:'head',  name:'Без шапки',     price:0,   currency:'coins'},
  {id:'beanie',  slot:'head',  name:'Мандарин',      price:350, currency:'coins'},
  {id:'cap',     slot:'head',  name:'Блэкаут',       price:79,  currency:'drip'},
  {id:'bare',    slot:'face',  name:'Без аксессуара',price:0,   currency:'coins'},
  {id:'visor',   slot:'face',  name:'Лазурь',        price:99,  currency:'drip'},
  {id:'mask',    slot:'face',  name:'Тень',          price:300, currency:'coins'},
  {id:'denim',   slot:'legs',  name:'Карго',         price:0,   currency:'coins'},
  {id:'camo',    slot:'legs',  name:'Камуфляж',      price:650, currency:'coins'},
  {id:'track',   slot:'legs',  name:'Спринт',        price:119, currency:'drip'},
  {id:'classic', slot:'shoes', name:'Классика',      price:0,   currency:'coins'},
  {id:'heat',    slot:'shoes', name:'Жара',          price:550, currency:'coins'},
  {id:'volt',    slot:'shoes', name:'Вольт',         price:129, currency:'drip'}
];

export const GOALS = [
  {id:'debut',   name:'Сыграй первый матч',  stat:'matches', target:1, currency:'coins', reward:150},
  {id:'winner',  name:'Одержи победу',       stat:'wins',    target:1, currency:'drip',  reward:50},
  {id:'regular', name:'Сыграй 5 матчей',     stat:'matches', target:5, currency:'coins', reward:300},
  {id:'streak',  name:'Победи в 3 матчах',   stat:'wins',    target:3, currency:'drip',  reward:100}
];

const SAVE_KEY = 'dripcartoon.profile.v1';
const counter = (value,fallback=0) => Number.isSafeInteger(value) && value>=0 ? value : fallback;
const basics = ITEMS.filter(item=>!item.price).map(item=>item.id);
const catalog = new Map(ITEMS.map(item=>[item.id,item]));

function restore(raw) {
  let saved;
  try { saved = JSON.parse(raw); } catch { /* Start fresh if a save was truncated. */ }
  const matches = counter(saved?.matches);
  const data = {
    coins:counter(saved?.coins,1250), drip:counter(saved?.drip,300),
    matches, wins:Math.min(matches,counter(saved?.wins)),
    owned:[], equipped:{}, claimed:[]
  };
  const owned = Array.isArray(saved?.owned) ? saved.owned : [];
  for (const id of new Set([...basics,...owned])) {
    const item=catalog.get(id);
    if (!item) continue;
    const {slot}=item;
    data.owned.push(id);
    if (!data.equipped[slot] || saved?.equipped?.[slot]===id) data.equipped[slot]=id;
  }
  if (Array.isArray(saved?.claimed)) {
    for (const id of new Set(saved.claimed)) {
      const goal=GOALS.find(g=>g.id===id);
      if (goal && data[goal.stat]>=goal.target) data.claimed.push(id);
    }
  }
  return data;
}

export function createProfile(storage) {
  // Opening the game from disk or disabling cookies can block even the getter.
  let raw;
  try {
    if (storage===undefined) storage=globalThis.localStorage;
    raw=storage.getItem(SAVE_KEY);
  } catch { storage=null; }
  const data=restore(raw);

  function save() {
    if (!storage) return;
    raw=JSON.stringify(data);
    try { storage.setItem(SAVE_KEY,raw); } catch { storage=null; }
  }
  if (!raw) save();

  // Pick up completed purchases and claims from other tabs before spending.
  function refresh() {
    if (!storage) return;
    try {
      const latest=storage.getItem(SAVE_KEY);
      if (raw!==latest) {
        raw=latest;
        Object.assign(data,restore(raw));
      }
    } catch { storage=null; }
  }
  function credit(currency,amount) {
    if (!Number.isSafeInteger(data[currency]+amount)) return false;
    data[currency]+=amount;
    return true;
  }
  return {
    data,
    get persistent() { return !!storage; },
    canPlay(id) {
      return typeof id==='string' && Object.hasOwn(UNLOCKS,id) && data.wins>=UNLOCKS[id];
    },
    purchase(id) {
      refresh();
      const item=catalog.get(id);
      if (!item || data.owned.includes(id) || data[item.currency]<item.price) return false;
      data[item.currency]-=item.price;
      data.owned.push(id);
      save();
      return true;
    },
    equip(id) {
      refresh();
      const item=catalog.get(id);
      if (!item || !data.owned.includes(id)) return false;
      data.equipped[item.slot]=id;
      save();
      return true;
    },
    topUp() {
      refresh();
      if (!credit('drip',500)) return false;
      save();
      return true;
    },
    completeMatch(won) {
      refresh();
      const coins=won ? 100 : 30;
      if (typeof won!=='boolean' || !Number.isSafeInteger(data.matches+1) || !credit('coins',coins)) return false;
      data.matches++;
      if (won) data.wins++;
      const unlocked=won ? Object.keys(UNLOCKS).filter(id=>UNLOCKS[id]===data.wins) : [];
      save();
      return {coins,unlocked};
    },
    claim(id) {
      refresh();
      const goal=GOALS.find(g=>g.id===id);
      if (!goal || data.claimed.includes(id) || data[goal.stat]<goal.target) return false;
      if (!credit(goal.currency,goal.reward)) return false;
      data.claimed.push(id);
      save();
      return true;
    }
  };
}
