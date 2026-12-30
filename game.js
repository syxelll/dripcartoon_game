import {beginJump, advanceGroundJump, advanceVertical} from './jump.js?v=cinematic1';
import {createArena} from './renderer.js?v=hands1';
import {CHARACTER_ROSTER, FIGHTER_WORLD_UNITS} from './character.js?v=hands1';
import {createProfile,UNLOCKS} from './progression.js?v=store1';
import {createLobby} from './lobby.js?v=hands1';
import {startAttack, requestPunch, advancePunchBuffer, finishAttack, attackStats,
  attackTravel, attackContact, brakeTravel, BRAKE_DURATION, SUPERS, chargeSuper} from './combo.js?v=store1';
import {requestGrab,advanceGrab,catchGrab} from './grab-attempt.js?v=hands1';
import {createGrappleHUD} from './grappling-hud.js?v=hands1';

const $ = selector => document.querySelector(selector);
const canvas = $('#arena');
const profile=createProfile();
const selectedCharacters = ['rookie','bomzh'];
const portraits = new Map(Array.from(document.querySelectorAll('img[data-fighter]'),
  image => [image.dataset.fighter,image.src]));
let arena3d;
try {
  arena3d = createArena(canvas,selectedCharacters,profile.data.equipped);
} catch(error) {
  document.body.dataset.state = 'error';
  $('#loading span').textContent = 'Для игры нужен браузер с поддержкой WebGL 2';
  $('#loading button').hidden = false;
  $('#loading button').onclick = () => location.reload();
  throw error;
}
const FLOOR = 528;
const lobby=createLobby({profile,portraits,showroom:arena3d.showroom,play:prepareMatch,dress:arena3d.dress});
const keys = new Set(), keyboardHeld = new Set(), touchPointers = new Map();
const punchPresses = [0,0], kickPresses = new Set(), dodgePresses = new Set();
const superPresses = new Set();
const meters = [$('#super1'),$('#super2')];
const touchSuper = $('[data-key="r"]');
const renderGrapple = createGrappleHUD();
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
    name: roster.name, id:selectedCharacters[i], rider: selectedCharacters[i]==='rider', speed:0,
    charge:1, push:0, dodgeDuration:0,
    x: startingX(i), y: FLOOR, vy: 0, facing: i ? -1 : 1, hp: 100,
    animationDurations: roster.durations, crouching: false, jumpHeld: false, airAttackUsed: false,
    airTime: 0, jumpPhase: 'ground', jumpPrep: 0, jumpLand: 0, jumpAnimTime: 0,
    jumpStrikeQueued: false, getupTime: 0, dodgeTime: 0, reactionId: 0, hitType: 'high', attack: null,
    grab:null, grabRequest:null, cooldown: 0, stun: 0, block: false, moving: false, punchQueue: 0, punchBufferTime: 0,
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
    meters[i].dataset.fighter = f.id;
    meters[i].removeAttribute('aria-valuenow');
    meters[i].querySelector('.super-name').textContent = SUPERS[f.id].name;
    const portrait = $('#portrait'+(i+1));
    if (portrait.src !== portraits.get(selectedCharacters[i])) portrait.src = portraits.get(selectedCharacters[i]);
  });
  announce('');
  updateHUD();
}

function updateMeters() {
  fighters.forEach((f,i)=>{
    const meter = meters[i];
    const value = String(Math.floor(f.charge*100));
    if (meter.getAttribute('aria-valuenow') === value) return;
    meter.style.setProperty('--charge',value/100);
    meter.setAttribute('aria-valuenow',value);
    meter.classList.toggle('ready',f.charge===1);
    if (!i) touchSuper.classList.toggle('ready',f.charge===1);
  });
}

function updateHUD() {
  meters[0].querySelector('.super-key').textContent='R';
  meters[1].querySelector('.super-key').textContent=$('#mode').value === 'cpu' ? 'CPU' : '6';
  updateMeters();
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
  $('#earnings').textContent='';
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

function superSound(id) {
  if (!soundEnabled) return;
  audio ||= new AudioContext();
  if (id==='slider') {
    for (const [i,hit] of SUPERS.slider.contacts.entries()) {
      const start = audio.currentTime+hit.active-.14+i*.045;
      const wave=audio.createOscillator(), gain=audio.createGain();
      wave.type='square';
      wave.frequency.setValueAtTime(110*(i+1),start);
      wave.frequency.exponentialRampToValueAtTime(550+220*i,start+.125);
      wave.frequency.setValueAtTime(82,start+.14);
      gain.gain.setValueAtTime(.001,start);
      gain.gain.exponentialRampToValueAtTime(.038,start+.12);
      gain.gain.exponentialRampToValueAtTime(.001,start+.21);
      wave.connect(gain).connect(audio.destination);
      wave.start(start); wave.stop(start+.22);
    }
    return;
  }
  const wave = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
  const jet = id==='bomzh', motor = id==='rider';
  wave.type = jet ? 'triangle' : motor ? 'sawtooth' : 'sine';
  const peak = SUPERS[id].active;
  wave.frequency.setValueAtTime(jet ? 170 : motor ? 65 : 220,now);
  wave.frequency.exponentialRampToValueAtTime(jet ? 88 : motor ? 410 : 960,now+peak);
  wave.frequency.exponentialRampToValueAtTime(jet ? 42 : 75,now+peak+.3);
  if (jet) {
    const wobble = audio.createOscillator(), depth = audio.createGain();
    wobble.frequency.value=18;
    depth.gain.value=27;
    wobble.connect(depth).connect(wave.frequency);
    wobble.start(now); wobble.stop(now+1);
  }
  gain.gain.setValueAtTime(.001,now);
  gain.gain.exponentialRampToValueAtTime(motor ? .048 : .13,now+peak*.68);
  gain.gain.exponentialRampToValueAtTime(.001,now+peak+.44);
  wave.connect(gain).connect(audio.destination);
  wave.start(now); wave.stop(now+peak+.45);
}

function control(f,input,dt) {
  const jumpPressed = input.jump && !f.jumpHeld;
  f.jumpHeld = !!input.jump;
  f.moving = false;
  const grounded = f.y === FLOOR && f.jumpPhase === 'ground';
  if (f.attack || input.block || input.crouch || f.stun || f.getupTime || input.dodge) f.speed = 0;
  if (input.dodge && grounded && !f.attack && !f.stun && !f.cooldown && !f.getupTime) {
    // Only the first half of the authored clip moves. The rest holds the guard.
    f.dodgeDuration = f.rider ? BRAKE_DURATION : f.animationDurations.dodge * .5;
    f.dodgeTime = f.dodgeDuration;
    f.cooldown = f.dodgeTime + .15;
  }
  f.block = !!input.block && grounded && !f.attack && (!f.stun || f.block) && !f.getupTime && !f.dodgeTime;
  f.crouching = !!input.crouch && grounded && !input.jump && !f.block && !f.dodgeTime;
  if (f.y === FLOOR && f.vy === 0) f.airAttackUsed = false;
  if (input.block || f.crouching || f.dodgeTime) f.punchQueue = f.punchBufferTime = 0;
  if (f.getupTime || f.stun || f.dodgeTime || f.hp <= 0) {
    if (f.rider && f.dodgeTime) {
      const age = f.dodgeDuration-f.dodgeTime;
      f.x -= f.facing*(brakeTravel(age+dt)-brakeTravel(age));
    }
    if (f.y === FLOOR) f.jumpPhase = 'ground';
    f.jumpStrikeQueued = false;
    f.punchQueue = f.punchBufferTime = 0;
    return;
  }
  if (input.super && grounded && startAttack(f,'super')) {
    superSound(f.id);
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
    } else if (f.id==='slider') {
      // Coast on release. A reversal digs in the heels and brakes faster.
      const accel = !dir ? 1220 : f.speed*dir<0 ? 3800 : 2120;
      f.speed += Math.max(-accel*dt,Math.min(accel*dt,dir*320-f.speed));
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
  const direction = (Number(input.right)-Number(input.left))*f.facing;
  if ((f.rider || f.id==='slider') && direction>0 && input.punchPresses && !f.attack) {
    startAttack(f,f.rider ? 'shoulder' : 'shove');
    return;
  }
  for (let n=0; n<input.punchPresses; n++) requestPunch(f);
  if (input.kick && !input.punchPresses) {
    let move = 'kick';
    if (f.rider && direction) move = direction>0 ? 'wheel' : 'spinKick';
    if (f.id==='slider' && direction) move = direction>0 ? 'slide' : 'rebound';
    startAttack(f,move);
  }
}

function cpu(f,other,dt) {
  f.aiTime -= dt;
  const distance = Math.abs(f.x-other.x);
  let punchPresses = 0, special=false;
  if (f.aiTime <= 0) {
    f.aiTime = .16+Math.random()*.23;
    const r = Math.random();
    const move = SUPERS[f.id];
    if (other.attack && r < .62) f.aiAction = r < .11 ? 'dodge' : 'block';
    else if (remaining < 57 && f.charge===1 && !f.cooldown && !f.stun && !other.block &&
             distance < move.reach+(move.drive?.[2]||0)-12 && r<.24) {
      f.aiAction='super';
      special=true;
    } else if (f.rider && distance > 105 && distance < 158 && r < .55) {
      f.aiAction = r < .16 ? 'spinKick' : r < .34 ? 'shoulder' : 'wheel';
    } else if (f.id==='slider' && distance<235 && r<.46 && !f.cooldown) {
      f.aiAction = distance>184 ? 'slide' : distance<140 && r<.22 ? 'shove' : 'rebound';
    } else if (distance > 135 || (other.block && distance>95 && r<.68)) f.aiAction = 'approach';
    else if (distance < 96 && !f.cooldown && r < (other.block ? .54 : .14)) {
      requestGrab(f);
      f.aiAction = 'wait';
    } else {
      f.aiAction = r < .08 ? 'jumpKick' : r < .20 ? 'lowKick' : r < .50 ? 'punch' :
        r < .80 ? 'kick' : r < .92 ? 'retreat' : 'approach';
    }
    if (['punch','shoulder','shove'].includes(f.aiAction)) punchPresses = 1;
  }
  const retreat = ['retreat','spinKick','rebound'].includes(f.aiAction);
  const direction = Math.sign(other.x-f.x)*(retreat ? -1 : 1);
  const moving = retreat || ['approach','wheel','shoulder','slide','shove'].includes(f.aiAction);
  return {
    left:direction < 0 && moving, right:direction > 0 && moving, block:f.aiAction === 'block',
    punch:f.aiAction === 'punch', punchPresses, dodge:f.aiAction === 'dodge',
    kick:['kick','jumpKick','lowKick','wheel','spinKick','slide','rebound'].includes(f.aiAction), super:special,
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
    dodge:dodgePresses.has(i),super:superPresses.has(i),punchPresses:punchPresses[i]};
}

function impact(i,damage,x,height,options) {
  const target = fighters[1-i];
  const {blocked,finisher} = options;
  if (!options.special && !options.partial) chargeSuper(fighters[i],0,damage*.014);
  chargeSuper(target,0,damage*.01);
  target.hp = Math.max(0,target.hp-damage);
  shake = blocked ? 1.4 : options.special ? 12 : finisher ? 10 : 5;
  arena3d.hit(x,height,options);
  hitStop = Math.max(hitStop,blocked ? .024 : options.special ? .095 : finisher ? .08 : options.kick ? .055 : .036);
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
  const other = fighters[1-i], stats = attackContact(a);
  if (!stats || other.getupTime > 0 || Math.abs(f.x-other.x) >= stats.reach) return;
  const low = a.type==='slide' || stats.index===0;
  if (Math.abs(f.y-other.y) >= (low ? 53 : a.type==='jumpKick'?155:105)) return;
  if (other.attack?.type==='slide' && other.attack.time>=.14 && other.attack.time<=.46 &&
      a.type==='punch' && !a.finisher) return;
  if (other.dodgeTime && a.type === 'punch' && !a.finisher) {
    const elapsed = other.animationDurations.dodge * .5 - other.dodgeTime;
    if (elapsed >= .1 && elapsed < .34) return;
  }
  a.hit = !stats.partial;
  a.lastContact = stats.index;
  const special = a.type==='super' && !stats.partial;
  const wheel = a.type === 'wheel' || (special && f.rider);
  const blocked = other.block, kick = low || a.type==='rebound' || wheel || /kick/i.test(a.type);
  const before = other.x;
  a.contact = {time:a.time,blocked,gap:Math.abs(before-f.x)/(stageScale()*FIGHTER_WORLD_UNITS)};
  other.hitBlocked = blocked;
  other.stun = blocked ? .08 : stats.stun ?? .21;
  other.punchQueue = other.punchBufferTime = 0;
  if (!blocked) {
    other.interrupted = true;
    other.dodgeTime = 0;
    if (stats.launch) {
      other.vy = -stats.launch;
      other.jumpPhase = 'air';
      other.airTime = 0;
    }
    other.reactionId++;
    other.hitType = kick ? 'mid':'high';
  }
  const height = stats.height ?? (a.finisher ? 194 : a.type === 'crouchKick' ? 66 : kick || other.crouching ? 120 : 155);
  impact(i,blocked ? stats.blockDamage ?? (special ? 4 : 2) : stats.damage,other.x-f.facing*19,FLOOR-other.y+height*stageScale(),
    {source:i,blocked,kick,wheel,special,partial:stats.partial,finisher:a.finisher || special,direction:f.facing});
  if ((special || a.type==='shove') && !blocked) other.push = f.facing*stats.push;
  else other.x = clampX(other.x + f.facing*(blocked ? 9 : stats.push ?? 16));
  // Gameplay resolves separation now. The visible body first absorbs the blow.
  other.recoil = {age:0, guard:blocked, mid:kick, heavy:a.finisher || special,
    right:a.comboIndex===1 || (special && f.id==='rookie'), slide:before-other.x};
}

function advancePush(f,dt) {
  if (!f.push) return;
  const step = f.push*(1-Math.exp(-dt*11));
  f.x = clampX(f.x + step);
  f.push = Math.abs(f.push-step)<.1 ? 0 : f.push-step;
}

// The CPU only gets one escape attempt per hold
// and uses the same time window and follow-ups as a human opponent.
function cpuGrapple(pair,dt) {
  const {move,i}=pair;
  if (!pair.cpu || move.kind!=='hold') return;
  if (pair.plannedAt!==move.hits) {
    pair.plannedAt=move.hits;
    if (i===0) {
      const chance=move.hits ? .36 : .18;
      pair.delay=Math.random()<chance ? (move.hits ? .13 : .22)+Math.random()*.1 : Infinity;
      pair.plan='break';
    } else {
      const r=Math.random();
      const cornered=(fighters[1].x-600)*move.facing < -340;
      pair.plan=cornered ? 'reverse' : !move.hits && r<.3 ? 'hook' :
        r<.44 ? 'sweep' : r<.66 ? 'lift' : r<.82 ? 'reverse' : 'throw';
      pair.delay=(move.hits ? .32 : .48)+Math.random()*.23;
    }
  }
  pair.delay-=dt;
  if (pair.delay<=0) {
    pair.delay=Infinity;
    return pair.plan;
  }
}

function advanceThrow(dt) {
  const {move,i,command} = activeThrow;
  const bot=cpuGrapple(activeThrow,dt);
  activeThrow.command=null;
  const option=command==='break' || bot==='break' ? 'break' : !remaining ? 'throw' : command || bot;
  const {impact:contact,done,pushOff} = move.advance(dt,option);
  if (pushOff) {
    for (const f of fighters) arena3d.dust(f.x,-f.facing,.55);
    tone(116,.12);
  }
  if (contact) {
    const slam=contact.kind!=='hook';
    impact(i,contact.damage,contact.x,(slam?27:130)*stageScale(),
      {kick:slam,finisher:slam,direction:contact.direction});
    if (slam) {
      arena3d.dust(contact.x,0,contact.kind==='lift'?1.9:1.35);
      if (contact.kind==='lift') {
        shake=13;
        hitStop=.112;
        tone(61,.34,'triangle');
      }
    }
  }
  if (done) {
    for (const f of fighters) {f.aiTime=0;f.aiAction='wait';}
    activeThrow=null;
  }
  clearStrikes();
}

function advanceFight(dt) {
  if (activeThrow) return advanceThrow(dt);
  fighters.forEach((f,i) => {
    chargeSuper(f,dt);
    if (f.recoil) {
      f.recoil.age+=dt;
      if (f.recoil.age>=(f.recoil.guard ? .08 : .165)) f.recoil=null;
    }
    f.dodgeTime = Math.max(0,f.dodgeTime-dt);
    f.getupTime = Math.max(0,f.getupTime-dt);
    f.cooldown = Math.max(0,f.cooldown-dt);
    f.stun = Math.max(0,f.stun-dt);
    const opponent=fighters[1-i];
    f.facing = f.grab?.facing ?? (opponent.x >= f.x ? 1 : -1);
    const oldX = f.x, oldY = f.y;
    advanceGrab(f,dt,FLOOR);
    if (f.grab) {
      // Reaching does not pause gravity, landing, the rival or the clock.
      advanceGroundJump(f,dt);
      if (f.grab.t===dt) tone(164,.095);
    } else control(f,playerInput(i,dt),dt);
    advancePush(f,dt);
    if (f.attack && attackStats(f.attack).drive) {
      const a = f.attack, t = a.time;
      const gap = Math.abs(fighters[1-i].x-f.x);
      if (!a.hit) {
        const distance = attackTravel(a,t+dt)-attackTravel(a,t);
        f.x += f.facing * Math.min(distance,Math.max(0,gap-72));
      }
      const land = a.type==='wheel' ? .51 : a.type==='super' && f.rider ? .91 : null;
      if (land && t<land && t+dt>=land) arena3d.dust(f.x,f.facing,1.15);
    }
    advanceVertical(f,dt,FLOOR);
    f.x = clampX(f.x);
    if (oldY < FLOOR && f.y === FLOOR) arena3d.dust(f.x,0,1);
    if (f.moving && f.id!=='slider' && f.y === FLOOR) {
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
    if (f.interrupted) { f.attack=f.grab=f.grabRequest=null; f.interrupted=false; }
    else finishAttack(f);
  }
  for (const [i,f] of fighters.entries()) {
    if (!f.grab || !remaining) continue;
    const opponent=fighters[1-i];
    f.grab.gap=Math.abs(f.x-opponent.x)/(FIGHTER_WORLD_UNITS*stageScale());
    const contact=catchGrab(f,opponent,FLOOR,stageScale());
    if (!contact) continue;
    activeThrow={...contact,i,cpu:$('#mode').value==='cpu'};
    tone(213,.105);
    return;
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
    f.grab=f.grabRequest=null;
  });
  setState('roundEnd');
  roundDelay = 2.4;
  announce(winner < 0 ? 'НИЧЬЯ' : fighters[1-winner].hp === 0 ? 'K.O.' : 'ВРЕМЯ!',roundDelay);
  tone(90,.5,'sawtooth');
}

function advanceRoundEnd(dt) {
  fighters.forEach(f => {
    advancePush(f,dt);
    if (f.attack) {f.attack.time += dt; finishAttack(f);}
    f.stun = Math.max(0,f.stun-dt);
    if (f.y < FLOOR || f.vy < 0) advanceVertical(f,dt,FLOOR);
  });
  roundDelay -= dt;
  if (roundDelay > 0) return;
  if (wins.includes(2)) {
    setState('over');
    $('#result').textContent = fighters[wins.indexOf(2)].name+' победил!';
    $('#resume').textContent = 'Реванш';
    if ($('#mode').value==='cpu') {
      const reward=profile.completeMatch(wins[0]===2);
      if (reward) {
        $('#earnings').textContent='+'+reward.coins+' монет'+
          reward.unlocked.map(id=>' · Открыт '+CHARACTER_ROSTER[id].name).join('');
        refreshLocks();
      }
    }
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
    // Keep both body blows and the landing in a single damage counter.
    if (activeThrow?.i===i && activeThrow.move.hits && activeThrow.move.kind!=='break') return;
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
    renderGrapple(activeThrow && {i:activeThrow.i,cpu:activeThrow.cpu,...activeThrow.move});
    if (state !== 'paused' || canvas.clientWidth !== lastWidth || canvas.clientHeight !== lastHeight) {
      updateMeters();
      arena3d.render(fighters,animationTime,shake,FLOOR,state==='intro'?introTime:null,state==='menu',state==='lobby');
      lastWidth = canvas.clientWidth;
      lastHeight = canvas.clientHeight;
    }
  }
  requestAnimationFrame(frame);
}

function gripCommand(key,i,facing) {
  const [left,right,up,,hand,foot]=bindings[i];
  const away=facing>0 ? left : right;
  return key===hand?'hook':key===foot?'sweep':key===up?'lift':
    key===away?'reverse':key===(i?'4':'e')?'throw':null;
}

function press(key) {
  if (state !== 'fight') return;
  const local = $('#mode').value === 'local';
  // Only fresh presses select a move. Walking into a grab, holding the grab
  // key or keeping a touch on the pad must not commit a throw automatically.
  if (activeThrow) {
    const {move,i}=activeThrow;
    if ((i && key==='e') || (!i && local && key==='4')) {
      if (move.canBreak) activeThrow.command='break';
    } else if ((!i || local) && activeThrow.command!=='break') {
      const option=gripCommand(key,i,move.facing);
      if (option) activeThrow.command=option;
    }
    return;
  }
  if (key==='e' || (local && key==='4')) {
    const i=key==='e' ? 0 : 1, f=fighters[i];
    const [left,right,up]=bindings[i];
    const command=punchPresses[i] ? 'hook' : kickPresses.has(i) ? 'sweep' :
      keys.has(up) ? 'lift' : keys.has(f.facing>0 ? left : right) ? 'reverse' : null;
    requestGrab(f,command);
    return;
  }
  // Accept taps between the grab button and contact, including inputs
  // pressed and released within a single render frame.
  for (const [i,f] of fighters.entries()) {
    const reach=f.grabRequest ?? f.grab;
    if (!reach || (i && !local)) continue;
    const option=gripCommand(key,i,f.facing);
    if (option) {
      reach.command=option;
      keys.add(key);
      return;
    }
  }
  if (key === 'j' || (local && key === '1')) {
    const i = key === 'j' ? 0 : 1;
    punchPresses[i] = Math.min(3,punchPresses[i]+1);
  }
  if (key === 'k' || (local && key === '2')) kickPresses.add(key === 'k' ? 0 : 1);
  if (key === 'q' || (local && key === '5')) dodgePresses.add(key === 'q' ? 0 : 1);
  if (key === 'r' || (local && key === '6')) superPresses.add(key === 'r' ? 0 : 1);
  keys.add(key);
}
function clearStrikes() {
  punchPresses.fill(0);
  kickPresses.clear();
  dodgePresses.clear();
  superPresses.clear();
}
function clearInput() {
  if (activeThrow) activeThrow.command=null;
  for (const f of fighters ?? []) {
    f.grabRequest=null;
    if (f.grab) f.grab.command=null;
  }
  keys.clear();
  keyboardHeld.clear();
  touchPointers.clear();
  clearStrikes();
  document.querySelectorAll('[data-key]').forEach(b=>b.classList.remove('is-pressed'));
}

function keyName(e) {
  // Physical keys work with either Russian or English keyboard layouts.
  return e.code.replace(/^(Key|Digit|Numpad)/,'').toLowerCase();
}
const controls = new Set([...bindings.flat(),'e','4','q','5','r','6']);
const dialog = $('#instructions');
window.addEventListener('keydown',e => {
  if (dialog.open || $('#checkout').open) return;
  const key = keyName(e);
  if (state==='lobby') {
    if (key==='escape') lobby.back();
    return;
  }
  if (state==='menu' && key==='escape') {
    e.preventDefault();
    returnHome();
    return;
  }
  if (key === 'escape' || (state === 'intro' && key === 'space')) {
    e.preventDefault();
    if (!e.repeat) state === 'intro' ? startFight() : pause();
    return;
  }
  if (state === 'menu' && key === 'enter' && !e.repeat && e.target === document.body) $('#start').click();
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

$('#start').onclick = () => {
  if (state==='menu' && ($('#mode').value==='local'||profile.canPlay(selectedCharacters[0]))) newMatch();
};
$('#skip').onclick = startFight;
$('#resume').onclick = () => state === 'over' ? newMatch() : pause();
$('#restart').onclick = () => newMatch(true);
$('#returnHome').onclick = returnHome;
$('#backHome').onclick = () => state==='lobby' ? lobby.back() : returnHome();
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
function returnHome() {
  newMatch(true);
  setState('lobby');
  lobby.home(selectedCharacters[0]);
}
function refreshLocks() {
  const solo=$('#mode').value==='cpu';
  for (const option of $('#fighter1').options) {
    option.disabled=solo && !profile.canPlay(option.value);
    option.textContent=CHARACTER_ROSTER[option.value].name+
      (option.disabled?' · '+UNLOCKS[option.value]+' побед':'');
  }
}
function prepareMatch(id,mode) {
  const select=$('#mode');
  if (mode) select.value=mode;
  const solo=select.value==='cpu';
  if (solo && !profile.canPlay(id)) id=lobby.hero;
  $('#modeTitle').textContent=select.selectedOptions[0].text;
  $('#opponent-label').textContent=solo?'CPU':'P2';
  refreshLocks();
  $('#fighter1').value=id;
  if (selectedCharacters[0]===id) newMatch(true);
  else {
    selectedCharacters[0]=id;
    load(arena3d.setCharacters(selectedCharacters));
  }
  select.blur();
}
$('#mode').onchange = () => prepareMatch(selectedCharacters[0]);

async function load(promise,initial=false) {
  setState('loading');
  try {
    await promise;
    $('#stage').value = canvas.dataset.stage;
    $('#stageTitle').textContent = $('#stage').selectedOptions[0].text;
    if(initial) returnHome();
    else newMatch(true);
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
load(arena3d.ready,true);
requestAnimationFrame(frame);
