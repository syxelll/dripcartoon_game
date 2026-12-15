import {beginJump, advanceGroundJump, advanceVertical} from './jump.js?v=cinematic1';
import {createArena} from './renderer.js?v=rider1';
import {CHARACTER_ROSTER} from './character.js?v=rider1';
import {startAttack, requestPunch, advancePunchBuffer, finishAttack, attackStats} from './combo.js?v=rider1';
import {beginThrow} from './paired-throw.js?v=cinematic1';

const $ = selector => document.querySelector(selector);
const canvas = $('#arena');
const selectedCharacters = ['rider','bomzh'];
const portraits = new Map(Array.from(document.querySelectorAll('img[data-fighter]'),
  image => [image.dataset.fighter,image.src]));
let arena3d;
try {
  arena3d = createArena(canvas,selectedCharacters);
} catch(error) {
  document.body.dataset.state = 'error';
  $('#loading span').textContent = 'Для игры нужен браузер с поддержкой WebGL 2';
  $('#loading button').hidden = false;
  $('#loading button').onclick = () => location.reload();
  throw error;
}
const FLOOR = 528;
const keys = new Set(), keyboardHeld = new Set(), touchPointers = new Map();
const punchPresses = [0,0], kickPresses = new Set(), throwPresses = new Set(), dodgePresses = new Set();
const chains = [{},{}];
let fighters, activeThrow, state = 'loading', remaining, round, wins;
let lastWidth = 0, lastHeight = 0;
let shake = 0, hitStop = 0, animationTime = 0, introTime = 0, lastTime = 0;
let roundDelay = 0, announcementTime = 0, soundEnabled = false, audio;
const clampX = x => Math.max(65, Math.min(1135, x));
const stageScale = () => canvas.dataset.stage === 'kitay-gorod' ? .92 : 1;

function setState(next) {
  state = document.body.dataset.state = next;
  for (const select of document.querySelectorAll('select')) select.disabled = next !== 'menu';
  clearInput();
}

function startingX(i) {
  const half = Math.max(85, Math.min(196, canvas.clientWidth / canvas.clientHeight * 113));
  return 600 + half * (i ? 1 : -1);
}

function fighter(i) {
  const roster = CHARACTER_ROSTER[selectedCharacters[i]];
  return {
    name: roster.name, rider: selectedCharacters[i]==='rider', speed:0,
    x: startingX(i), y: FLOOR, vy: 0, facing: i ? -1 : 1, hp: 100,
    animationDurations: roster.durations, crouching: false, jumpHeld: false, airAttackUsed: false,
    airTime: 0, jumpPhase: 'ground', jumpPrep: 0, jumpLand: 0, jumpAnimTime: 0,
    jumpStrikeQueued: false, getupTime: 0, dodgeTime: 0, reactionId: 0, hitType: 'high', attack: null,
    cooldown: 0, stun: 0, block: false, moving: false, punchQueue: 0, punchBufferTime: 0,
    punchCount: roster.clips.punches.length, finisherIndex: roster.clips.punches.indexOf(roster.clips.finisher),
    finisherDuration: roster.finisherDuration, interrupted: false, aiTime: 0, stride: 0
  };
}

function resetFighters() {
  arena3d.resetEffects();
  shake = hitStop = 0;
  activeThrow = null;
  remaining = 60;
  fighters = [fighter(0), fighter(1)];
  fighters.forEach((f,i) => {
    chains[i] = {count:0, damage:0, time:0};
    $('#combo'+(i+1)).classList.remove('visible');
    $('#name'+(i+1)).textContent = f.name;
    $('#name'+(i+1)).classList.toggle('rider-name',f.rider);
    const portrait = $('#portrait'+(i+1));
    if (portrait.src !== portraits.get(selectedCharacters[i])) portrait.src = portraits.get(selectedCharacters[i]);
  });
  announce('');
  updateHUD();
}

function updateHUD() {
  fighters.forEach((f,i) => {
    const n = i+1;
    const hp = $('#hp'+n);
    if (hp.style.width !== f.hp+'%') {
      hp.style.width = $('#trail'+n).style.width = f.hp+'%';
      hp.parentNode.classList.toggle('low',f.hp<=25);
      $('#life'+n).textContent = f.hp;
    }
    $('#wins'+n).querySelectorAll('i').forEach((dot,index) => dot.classList.toggle('won',index<wins[i]));
  });
  $('#round').textContent = 'Раунд '+round;
  const clock = Math.ceil(remaining).toString().padStart(2,'0');
  if ($('#timer').textContent !== clock) $('#timer').textContent = clock;
  $('#timer').classList.toggle('urgent',remaining <= 10);
}

function announce(message, duration=0) {
  const el = $('#announcement');
  el.textContent = message;
  if (message) el.animate([{scale:1.5,opacity:0},{scale:1,opacity:1}],{duration:150});
  announcementTime = duration;
}

function newMatch(menu=false) {
  wins = [0,0];
  round = 1;
  introTime = 0;
  resetFighters();
  if (menu) setState('menu');
  else if (arena3d.introDuration) setState('intro');
  else startFight();
}

function startFight() {
  setState('fight');
  announce(round === 1 ? 'БОЙ!' : 'РАУНД '+round,.8);
  tone(540,.27);
}

function pause() {
  if (state === 'fight') {
    setState('paused');
    $('#result').textContent = 'Пауза';
    $('#resume').textContent = 'Продолжить';
    fighters.forEach(f => {f.punchQueue = f.punchBufferTime = 0;});
  } else if (state === 'paused') setState('fight');
}

function tone(freq, duration, type='triangle') {
  if (!soundEnabled) return;
  audio ||= new AudioContext();
  const wave = audio.createOscillator(), gain = audio.createGain();
  wave.type = type;
  wave.frequency.value = freq;
  if (freq < 200) wave.frequency.exponentialRampToValueAtTime(35,audio.currentTime+duration);
  gain.gain.setValueAtTime(.09,audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);
  wave.connect(gain);
  gain.connect(audio.destination);
  wave.start();
  wave.stop(audio.currentTime+duration);
}

function control(f,input,dt) {
  const jumpPressed = input.jump && !f.jumpHeld;
  f.jumpHeld = !!input.jump;
  f.moving = false;
  const grounded = f.y === FLOOR && f.jumpPhase === 'ground';
  if (f.attack || input.block || input.crouch || f.stun || f.getupTime || input.dodge) f.speed = 0;
  if (input.dodge && grounded && !f.attack && !f.stun && !f.cooldown && !f.getupTime) {
    // Only the first half of the authored clip moves. The rest holds the guard.
    f.dodgeTime = f.animationDurations.dodge * .5;
    f.cooldown = f.dodgeTime + .15;
  }
  f.block = !!input.block && grounded && !f.attack && (!f.stun || f.block) && !f.getupTime && !f.dodgeTime;
  f.crouching = !!input.crouch && grounded && !input.jump && !f.block && !f.dodgeTime;
  if (f.y === FLOOR && f.vy === 0) f.airAttackUsed = false;
  if (input.block || f.crouching || f.dodgeTime) f.punchQueue = f.punchBufferTime = 0;
  if (f.getupTime || f.stun || f.dodgeTime || f.hp <= 0) {
    if (f.y === FLOOR) f.jumpPhase = 'ground';
    f.jumpStrikeQueued = false;
    f.punchQueue = f.punchBufferTime = 0;
    return;
  }
  const jointStrike = !!(input.jump && (input.punch || input.kick || input.punchPresses));
  if (f.jumpPhase === 'prepare' || f.jumpPhase === 'land') {
    if (f.jumpPhase === 'prepare' && jointStrike) f.jumpStrikeQueued = true;
    const phase = advanceGroundJump(f,dt);
    if (phase === 'takeoff' && f.jumpStrikeQueued && startAttack(f,'jumpKick')) f.airAttackUsed = true;
    return;
  }
  if (!f.crouching) advancePunchBuffer(f,dt);
  if (!f.attack && !f.block && !f.crouching) {
    const dir = Number(input.right)-Number(input.left);
    if (f.rider) {
      // Short coast on release, faster braking when changing direction.
      const accel = dir === Math.sign(f.speed) ? 2650 : 3600;
      f.speed += Math.max(-accel*dt,Math.min(accel*dt,dir*292-f.speed));
    } else f.speed = dir*245;
    f.x += f.speed*dt;
    f.moving = f.speed !== 0;
    if (jumpPressed && f.y === FLOOR) {
      beginJump(f,jointStrike);
      f.punchQueue = f.punchBufferTime = 0;
      return;
    }
  }
  if (f.y < FLOOR || f.vy < 0) {
    if (jointStrike && !f.airAttackUsed && startAttack(f,'jumpKick')) f.airAttackUsed = true;
    return;
  }
  if (f.crouching) {
    if (input.kick || input.punchPresses) startAttack(f,'crouchKick');
    return;
  }
  for (let n=0; n<input.punchPresses; n++) requestPunch(f);
  if (input.kick && !input.punchPresses) {
    const forward = Number(input.right)-Number(input.left) === f.facing;
    startAttack(f,f.rider && forward ? 'wheel' : 'kick');
  }
}

function cpu(f,other,dt) {
  f.aiTime -= dt;
  const distance = Math.abs(f.x-other.x);
  let punchPresses = 0;
  if (f.aiTime <= 0) {
    f.aiTime = .16+Math.random()*.23;
    const r = Math.random();
    if (other.attack && r < .62) f.aiAction = r < .11 ? 'dodge' : 'block';
    else if (f.rider && distance > 105 && distance < 167 && r < .34) f.aiAction = 'wheel';
    else if (distance > 135) f.aiAction = 'approach';
    else if (other.block && distance < 96 && r < .4) {
      throwPresses.add(1);
      f.aiAction = 'wait';
    } else {
      f.aiAction = r < .08 ? 'jumpKick' : r < .20 ? 'lowKick' : r < .50 ? 'punch' :
        r < .80 ? 'kick' : r < .92 ? 'retreat' : 'approach';
    }
    if (f.aiAction === 'punch') punchPresses = 1;
  }
  const direction = Math.sign(other.x-f.x)*(f.aiAction === 'retreat' ? -1 : 1);
  const moving = f.aiAction === 'approach' || f.aiAction === 'retreat' || f.aiAction === 'wheel';
  return {
    left:direction < 0 && moving, right:direction > 0 && moving, block:f.aiAction === 'block',
    punch:f.aiAction === 'punch', punchPresses, dodge:f.aiAction === 'dodge',
    kick:['kick','jumpKick','lowKick','wheel'].includes(f.aiAction),
    jump:f.aiAction === 'jumpKick', crouch:f.aiAction === 'lowKick'
  };
}

const bindings = [
  ['a','d','w','s','j','k','l'],
  ['arrowleft','arrowright','arrowup','arrowdown','1','2','3']
];
function playerInput(i,dt) {
  if (i === 1 && $('#mode').value === 'cpu') return cpu(fighters[1], fighters[0],dt);
  const [left,right,jump,crouch,punch,kick,block] = bindings[i].map(key=>keys.has(key));
  return {left,right,jump,crouch,punch,kick:kick || kickPresses.has(i),block,
    dodge:dodgePresses.has(i),punchPresses:punchPresses[i]};
}

function impact(i,damage,x,height,options) {
  const target = fighters[1-i];
  const {blocked,finisher} = options;
  target.hp = Math.max(0,target.hp-damage);
  shake = blocked ? 1.4 : finisher ? 10 : 5;
  arena3d.hit(x,height,options);
  hitStop = Math.max(hitStop,blocked ? .024 : finisher ? .08 : .045);
  const health = $('#hp'+(2-i)).parentNode;
  health.animate([{filter:'brightness(2)'},{filter:'brightness(1)'}],150);
  if (!blocked) {
    const chain = chains[i];
    chain.count++;
    chain.damage += damage;
    chain.time = 1.4;
    const counter = $('#combo'+(i+1));
    counter.querySelector('strong').textContent = chain.count+'×';
    counter.querySelector('span').textContent = chain.damage+' УРОНА';
    counter.classList.toggle('visible',chain.count>1);
    counter.animate([{scale:1.3},{scale:1}],180);
  }
  tone(blocked ? 310 : finisher ? 94 : 135,finisher ? .26 : .14,blocked ? 'triangle':'sawtooth');
  updateHUD();
}

function strike(f,i) {
  const a = f.attack;
  if (!a || a.hit) return;
  const other = fighters[1-i], stats = attackStats(a);
  if (a.time < stats.active || a.time > stats.end || other.getupTime > 0 ||
      Math.abs(f.x-other.x) >= stats.reach || Math.abs(f.y-other.y) >= (a.type==='jumpKick'?155:105)) return;
  if (other.dodgeTime && a.type === 'punch' && !a.finisher) {
    const elapsed = other.animationDurations.dodge * .5 - other.dodgeTime;
    if (elapsed >= .1 && elapsed < .34) return;
  }
  a.hit = true;
  const wheel = a.type === 'wheel';
  const blocked = other.block, kick = wheel || /kick/i.test(a.type);
  other.hitBlocked = blocked;
  other.stun = blocked ? .08 : .21;
  other.punchQueue = other.punchBufferTime = 0;
  if (!blocked) {
    other.interrupted = true;
    other.dodgeTime = 0;
    other.reactionId++;
    other.hitType = kick ? 'mid':'high';
  }
  const height = a.finisher ? 194 : wheel ? 80 : a.type === 'crouchKick' ? 66 : kick || other.crouching ? 120 : 155;
  impact(i,blocked ? 2 : stats.damage,other.x-f.facing*19,FLOOR-other.y+height*stageScale(),
    {blocked,kick,wheel,finisher:a.finisher,direction:f.facing});
  other.x = clampX(other.x + f.facing*(blocked?9:wheel?38:16));
}

function advanceThrow(dt) {
  const {move,i} = activeThrow;
  const {impact:contact,done} = move.advance(dt);
  if (contact) {
    impact(i,18,contact.x,27,{kick:true,finisher:true,direction:contact.direction});
    arena3d.dust(contact.x,0,1.45);
  }
  if (done) activeThrow = null;
  clearStrikes();
  throwPresses.clear();
}

function advanceFight(dt) {
  if (!activeThrow) {
    for (const i of throwPresses) {
      const move = beginThrow(fighters[i], fighters[1-i], FLOOR, stageScale());
      if (move) {activeThrow = {move,i}; break;}
    }
    throwPresses.clear();
  }
  if (activeThrow) return advanceThrow(dt);
  fighters.forEach((f,i) => {
    f.dodgeTime = Math.max(0,f.dodgeTime-dt);
    f.getupTime = Math.max(0,f.getupTime-dt);
    f.cooldown = Math.max(0,f.cooldown-dt);
    f.stun = Math.max(0,f.stun-dt);
    f.facing = fighters[1-i].x >= f.x ? 1 : -1;
    const oldX = f.x, oldY = f.y;
    control(f,playerInput(i,dt),dt);
    if (f.attack?.type === 'wheel') {
      const t = f.attack.time;
      const gap = Math.abs(fighters[1-i].x-f.x);
      if (!f.attack.hit && t<.24) {
        const distance = Math.min(1,(t+dt)/.24)-t/.24;
        f.x += f.facing * Math.min(68*distance,Math.max(0,gap-72));
      }
      if (t<.51 && t+dt>=.51) arena3d.dust(f.x,f.facing,1.15);
    }
    advanceVertical(f,dt,FLOOR);
    f.x = clampX(f.x);
    if (oldY < FLOOR && f.y === FLOOR) arena3d.dust(f.x,0,1);
    if (f.moving && f.y === FLOOR) {
      f.stride += Math.abs(f.x-oldX);
      if (f.stride > 58) {
        arena3d.dust(f.x,Math.sign(f.x-oldX),f.rider ? .26 : .4);
        f.stride -= 58;
      }
    }
    if (f.attack) f.attack.time += dt;
  });
  clearStrikes();
  // Resolve both contacts before interrupting either fighter.
  fighters.forEach(strike);
  for (const f of fighters) {
    if (f.interrupted) { f.attack = null; f.interrupted = false; }
    else finishAttack(f);
  }
  const [a,b] = fighters, gap = Math.abs(a.x-b.x);
  if (gap < 72 && Math.abs(a.y-b.y)<110) {
    const sign = a.x <= b.x ? 1 : -1, correction = (72-gap)/2;
    a.x = clampX(a.x-sign*correction);
    b.x = clampX(b.x+sign*correction);
  }
}

function finishRound() {
  const [a,b] = fighters;
  const winner = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
  if (winner >= 0) wins[winner]++;
  updateHUD();
  fighters.forEach(f => {
    f.punchQueue = f.punchBufferTime = 0;
    f.moving = false;
  });
  setState('roundEnd');
  roundDelay = 2.4;
  announce(winner < 0 ? 'НИЧЬЯ' : fighters[1-winner].hp === 0 ? 'K.O.' : 'ВРЕМЯ!',roundDelay);
  tone(90,.5,'sawtooth');
}

function advanceRoundEnd(dt) {
  fighters.forEach(f => {
    if (f.attack) {f.attack.time += dt; finishAttack(f);}
    f.stun = Math.max(0,f.stun-dt);
    if (f.y < FLOOR) advanceVertical(f,dt,FLOOR);
  });
  roundDelay -= dt;
  if (roundDelay > 0) return;
  if (wins.includes(2)) {
    setState('over');
    $('#result').textContent = fighters[wins.indexOf(2)].name+' победил!';
    $('#resume').textContent = 'Реванш';
  } else {
    const down = fighters.map(f=>f.hp<=0);
    round++;
    resetFighters();
    fighters.forEach((f,i)=>{if(down[i]) f.getupTime=f.animationDurations.getup;});
    startFight();
  }
}

function update(dt) {
  animationTime += dt;
  if (state === 'intro') {
    introTime += dt;
    if (introTime >= arena3d.introDuration) startFight();
    return;
  }
  if (state !== 'fight' && state !== 'roundEnd') return;
  if (announcementTime > 0 && (announcementTime -= dt) <= 0) announce('');
  shake = Math.max(0,shake-dt*42);
  chains.forEach((c,i) => {
    if (c.time > 0 && (c.time -= dt) <= 0) {
      c.count = c.damage = 0;
      $('#combo'+(i+1)).classList.remove('visible');
    }
  });
  if (state === 'roundEnd') return advanceRoundEnd(dt);
  const second = Math.ceil(remaining);
  remaining = Math.max(0,remaining-dt);
  if (second !== Math.ceil(remaining)) updateHUD();
  advanceFight(dt);
  if (!activeThrow && (remaining === 0 || fighters.some(f=>f.hp===0))) finishRound();
}

function frame(t) {
  let elapsed = Math.min(.2,(t-lastTime)/1000);
  lastTime = t;
  if (state !== 'loading' && state !== 'error') {
    if (state !== 'paused') {
      const stopped = Math.min(elapsed,hitStop);
      elapsed -= stopped;
      hitStop -= stopped;
      while (elapsed>0) {
        const dt = Math.min(1/90,elapsed);
        update(dt);
        if (hitStop>0) break;
        elapsed -= dt;
      }
    }
    if (state !== 'paused' || canvas.clientWidth !== lastWidth || canvas.clientHeight !== lastHeight) {
      arena3d.render(fighters,animationTime,shake,FLOOR,state==='intro'?introTime:null,state==='menu');
      lastWidth = canvas.clientWidth;
      lastHeight = canvas.clientHeight;
    }
  }
  requestAnimationFrame(frame);
}

function press(key) {
  if (state !== 'fight') return;
  const local = $('#mode').value === 'local';
  if (key === 'j' || (local && key === '1')) {
    const i = key === 'j' ? 0 : 1;
    punchPresses[i] = Math.min(3,punchPresses[i]+1);
  }
  if (key === 'k' || (local && key === '2')) kickPresses.add(key === 'k' ? 0 : 1);
  if (key === 'e' || (local && key === '4')) throwPresses.add(key === 'e' ? 0 : 1);
  if (key === 'q' || (local && key === '5')) dodgePresses.add(key === 'q' ? 0 : 1);
  keys.add(key);
}
function clearStrikes() {
  punchPresses.fill(0);
  kickPresses.clear();
  dodgePresses.clear();
}
function clearInput() {
  keys.clear();
  keyboardHeld.clear();
  touchPointers.clear();
  throwPresses.clear();
  clearStrikes();
  document.querySelectorAll('[data-key]').forEach(b=>b.classList.remove('is-pressed'));
}

function keyName(e) {
  // Physical keys work with either Russian or English keyboard layouts.
  return e.code.replace(/^(Key|Digit|Numpad)/,'').toLowerCase();
}
const controls = new Set([...bindings.flat(),'e','4','q','5']);
const dialog = $('#instructions');
window.addEventListener('keydown',e => {
  if (dialog.open) return;
  const key = keyName(e);
  if (key === 'escape' || (state === 'intro' && key === 'space')) {
    e.preventDefault();
    if (!e.repeat) state === 'intro' ? startFight() : pause();
    return;
  }
  if (state === 'menu' && key === 'enter' && !e.repeat && e.target === document.body) newMatch();
  if (state !== 'fight' || !controls.has(key)) return;
  e.preventDefault();
  if (!e.repeat && !keyboardHeld.has(key)) press(key);
  keyboardHeld.add(key);
});
window.addEventListener('keyup',e=>{
  const key = keyName(e);
  keyboardHeld.delete(key);
  if (![...touchPointers.values()].includes(key)) keys.delete(key);
});
window.addEventListener('blur',()=>{clearInput(); if (state==='fight') pause();});
document.addEventListener('visibilitychange',()=>{if (document.hidden && state==='fight') pause();});
window.addEventListener('resize',()=>{
  if (state==='menu') fighters.forEach((f,i)=>{f.x=startingX(i);});
});

document.querySelectorAll('[data-key]').forEach(button=>{
  const key = button.dataset.key;
  function release(event) {
    if (!touchPointers.delete(event.pointerId)) return;
    if (![...touchPointers.values()].includes(key)) {
      button.classList.remove('is-pressed');
      if (!keyboardHeld.has(key)) keys.delete(key);
    }
  }
  button.addEventListener('pointerdown',event=>{
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    touchPointers.set(event.pointerId,key);
    press(key);
    button.classList.add('is-pressed');
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type,release);
  button.addEventListener('contextmenu',event=>event.preventDefault());
});

$('#start').onclick = () => newMatch();
$('#skip').onclick = startFight;
$('#resume').onclick = () => state === 'over' ? newMatch() : pause();
$('#restart').onclick = () => newMatch(true);
$('#pause').onclick = pause;
$('#help').onclick = () => {
  if (state==='fight') pause();
  dialog.showModal();
};
dialog.onclick = e => {if(e.target === dialog) dialog.close();};
$('#sound').onclick = () => {
  soundEnabled = !soundEnabled;
  $('#sound').setAttribute('aria-pressed',soundEnabled);
  tone(440,.1);
};
if (!document.fullscreenEnabled) $('#fullscreen').hidden = true;
$('#fullscreen').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
$('#mode').onchange = e => {
  $('#modeTitle').textContent = e.target.selectedOptions[0].text;
  $('#opponent-label').textContent = e.target.value === 'cpu' ? 'CPU' : 'P2';
  e.target.blur();
};

async function load(promise) {
  setState('loading');
  try {
    await promise;
    $('#stage').value = canvas.dataset.stage;
    $('#stageTitle').textContent = $('#stage').selectedOptions[0].text;
    newMatch(true);
  } catch(error) {
    console.error('Arena loading failed',error);
    setState('error');
    $('#loading span').textContent='Не удалось загрузить арену';
    $('#loading button').hidden=false;
    $('#loading button').onclick=()=>location.reload();
  }
}
for (const stage of arena3d.locations) $('#stage').add(new Option(stage.name,stage.id));
$('#stage').onchange = e => load(arena3d.setStage(e.target.value));
selectedCharacters.forEach((id,i)=>{
  const select = $('#fighter'+(i+1));
  for (const [key,roster] of Object.entries(CHARACTER_ROSTER)) select.add(new Option(roster.name,key));
  select.value = id;
  select.onchange = () => {
    selectedCharacters[i] = select.value;
    load(arena3d.setCharacters(selectedCharacters));
  };
});
load(arena3d.ready);
requestAnimationFrame(frame);
