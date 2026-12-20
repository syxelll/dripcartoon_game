// Each physical tap can buffer one more punch, at most two punches ahead.
export const ATTACKS = {
  punch: { duration: .32, active: .10, end: .19, reach: 108, damage: 8, cooldown: .38 },
  kick: { duration: .55, active: .26, end: .36, reach: 153, damage: 13, cooldown: .65 },
  wheel: { duration: .62, active: .19, end: .31, reach: 108, damage: 14, cooldown: .84, drive:[0,.24,68], push:38, height:80 },
  shoulder: { duration:.46, active:.17, end:.27, reach:95, damage:11, cooldown:.56, drive:[.025,.20,72], push:29, height:125 },
  spinKick: { duration:.74, active:.39, end:.53, reach:160, damage:17, cooldown:.9, push:50, height:161 },
  slide: { duration:.68, active:.24, end:.42, reach:130, damage:14, cooldown:.86, drive:[.065,.36,133], push:25, height:44 },
  shove: { duration:.51, active:.18, end:.29, reach:93, damage:10, cooldown:.61, drive:[.02,.205,54], push:70, height:134 },
  rebound: { duration:.82, active:.43, end:.58, reach:154, damage:17, cooldown:1, drive:[.22,.47,100], push:40, height:152 },
  jumpKick:{duration:.6,active:.35,end:.50,reach:155,damage:15,cooldown:.7},
  crouchKick:{duration:.44,active:.16,end:.28,reach:140,damage:10,cooldown:.54}
};
// Distances use the same arena units as the other attacks. Drive is the
// start, end and total travel of the lunge before contact.
export const SUPERS = {
  rookie: { name:'Пробой', duration:.92, active:.42, end:.57, reach:120, damage:28,
    cooldown:1.12, drive:[.22,.44,145], height:174, push:94, stun:.49 },
  slider: { name:'Глитч', duration:1.24, active:.32, end:.97, reach:127, damage:30,
    cooldown:1.41, drive:[.14,.36,200], contacts:[
      {active:.32,end:.42,damage:7,blockDamage:1,stun:.32,push:15,height:50},
      {active:.59,end:.69,damage:8,blockDamage:1,stun:.32,push:21,height:141},
      {active:.86,end:.97,damage:15,blockDamage:2,stun:.5,push:86,height:180,launch:360}
    ] },
  rider: { name:'Турбовинт', duration:1.12, active:.48, end:.73, reach:129, damage:29,
    cooldown:1.27, drive:[.14,.55,210], height:116, push:112, stun:.51 },
  bomzh: { name:'Рыгатня', duration:1.28, active:.46, end:.84, reach:255, damage:25,
    cooldown:1.43, height:143, push:46, stun:.69 },
  character1: { name:'Солнечный кулак', duration:1.04, active:.65, end:.81, reach:123, damage:32,
    cooldown:1.19, drive:[.38,.67,82], height:182, push:66, stun:.58, launch:424 }
};

export function chargeSuper(f,dt,bonus=0) {
  if (f.attack?.type === 'super' || f.charge===1) return;
  const charge = f.charge+dt/20+bonus;
  f.charge = charge >= 1-1e-9 ? 1 : charge;
}

function ease(time,start,end) {
  const t = Math.max(0,Math.min(1,(time-start)/(end-start)));
  return t*t*(3-2*t);
}

export function attackTravel(attack,time) {
  const drive = attackStats(attack).drive;
  if (!drive) return 0;
  const [start,end,travel] = drive;
  if (attack.type==='wheel') return travel*Math.max(0,Math.min(1,(time-start)/(end-start)));
  const x = travel*ease(time,start,end);
  if (attack.type==='rebound') return x-55*ease(time,0,.2);
  if (attack.type==='super' && attack.id==='slider') {
    // Pull back between the three bursts, even when the previous dash was clipped by contact.
    return x-26*ease(time,.39,.48)+58*ease(time,.48,.60)-27*ease(time,.66,.75)+78*ease(time,.75,.87);
  }
  return x;
}

// Only consume a window once the target is actually in range. Missing the
// opening slide still leaves two chances to connect.
export function attackContact(a) {
  if (!a || a.hit) return null;
  const stats = attackStats(a);
  if (a.time < stats.active || a.time > stats.end) return null;
  if (!stats.contacts) return stats;
  const index = stats.contacts.findIndex(hit=>a.time>=hit.active && a.time<=hit.end);
  if (index<0 || index===a.lastContact) return null;
  return {...stats,...stats.contacts[index],index,partial:index<stats.contacts.length-1};
}

export const BRAKE_DURATION = .46;
export function brakeTravel(time) {
  const t = Math.max(0,Math.min(1,time/.34));
  return 62*t*(2-t);
}

export const PUNCH_LINK_TIME = .24;
export function startAttack(f, type) {
  if (f.cooldown > 0 || f.attack || f.stun > 0 || f.block) return false;
  const special = type==='super';
  const stats = special ? SUPERS[f.id] : ATTACKS[type];
  if (special) {
    if (!stats || f.charge !== 1 || f.jumpPhase !== 'ground' || f.dodgeTime ||
        f.crouching || f.throwPose || f.getupTime || f.hp<=0) return false;
    f.charge = f.punchQueue = f.punchBufferTime = f.speed = 0;
  }
  f.attack = {type, id:f.id, time:0, hit:false, comboIndex:0, chained:false,
    duration:f.animationDurations?.[type]||stats.duration, finisher:false};
  f.cooldown = stats.cooldown;
  return true;
}
export function requestPunch(f) {
  if (f.stun > 0 || f.block) return;
  if (f.attack?.finisher) return;
  if (f.attack?.type === 'punch') {
    f.punchQueue = Math.min(2, f.punchQueue + 1);
  } else if (!f.attack) {
    if (!startAttack(f, 'punch')) {
      // A tap during the final few milliseconds of recovery is not lost.
      f.punchQueue = 1; f.punchBufferTime = .15;
    }
  }
}
export function advancePunchBuffer(f, dt) {
  if (f.stun > 0 || f.block) { f.punchQueue = 0; f.punchBufferTime = 0; return; }
  if (!f.attack && f.punchQueue > 0) {
    f.punchBufferTime = Math.max(0, f.punchBufferTime - dt);
    if (f.punchBufferTime > 0 && startAttack(f, 'punch')) f.punchQueue = 0;
    else if (f.punchBufferTime === 0) f.punchQueue = 0;
  }
}
export function finishAttack(f) {
  const a = f.attack;
  if (!a) return;
  if (a.type === 'punch' && !a.finisher && f.punchQueue > 0 && f.stun <= 0 && a.time >= PUNCH_LINK_TIME) {
    f.punchQueue--;
    // Replace the attack directly: there is never an idle simulation frame.
    const comboIndex=(a.comboIndex+1) % f.punchCount;
    const finisher=comboIndex===f.finisherIndex;
    const duration=finisher?f.finisherDuration:ATTACKS.punch.duration;
    f.attack = {type:'punch',time:Math.max(0,a.time-PUNCH_LINK_TIME),hit:false,
      comboIndex,chained:true,finisher,duration};
    if(finisher){f.punchQueue=0;f.punchBufferTime=0;}
    f.cooldown = duration + (ATTACKS.punch.cooldown-ATTACKS.punch.duration);
  } else if (a.time >= (a.duration ?? ATTACKS[a.type].duration)) {
    f.attack = null;
  }
}

export function attackStats(a) {
  if (a.type === 'super') return SUPERS[a.id];
  const stats=ATTACKS[a.type];
  // The uppercut spends its first 12 frames winding up before the rising blow.
  return a.finisher ? {...stats,duration:a.duration,active:a.duration*.65,end:a.duration*.78} : stats;
}
