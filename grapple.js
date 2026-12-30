import {canThrow,beginThrow} from './paired-throw.js?v=motion1';

// Both fighters share one clock. Only the game applies damage, knockouts and
// hit stop. Positions here are in metres along the attacker's initial facing.
const LIMIT = 1.4, ESCAPE = .38, GAP = .61;
const clamp = (n,min,max) => Math.max(min,Math.min(n,max));
const inRing = x => clamp(x,65,1135);
function ease(t,a,b) {
  const u=clamp((t-a)/(b-a),0,1);
  return u*u*(3-2*u);
}

// Contact times match the upper-body keys and the leg sweep. Landing is the
// position of the feet for KnockDown/Getup, not the centre of the prone body.
const throws = {
  sweep: {contact:.58, recovery:.90, landing:.85, damage:14},
  lift: {contact:1.26, recovery:1.61, landing:1.62, damage:21},
  reverse: {contact:.80, recovery:1.14, landing:-1.13, damage:16}
};

// Pin the receiving rig's lower spine to the thrower's hands as the actual
// KnockDown clip folds the legs and shoulders. Each key is time, x, y, z,
// extra roll in the rig's local plane. Keep the downstroke accelerating.
const paths = {
  sweep:[
    [.25,.68,.99,-.06,0], [.33,.74,.98,-.08,-.06], [.42,1.08,.85,-.10,-.23],
    [.46,1.24,.74,-.08,-.46], [.51,1.38,.54,-.05,-.19], [.58,1.47,.16,0,0]
  ],
  lift:[
    [0,.73,1.01,0,0], [.27,.51,.94,-.12,.06], [.48,.42,1.45,-.33,.18],
    [.68,-.04,1.98,0,-.07], [.80,-.075,1.95,0,-.04], [.92,-.11,2.01,0,.05],
    [1.08,.70,1.62,-.21,.32], [1.19,1.46,.92,-.10,.17], [1.26,2.08,.16,0,0]
  ],
  reverse:[
    [0,.73,1.01,0,0], [.16,.46,1.04,-.12,-.06], [.34,.27,1.54,-.36,.17],
    [.51,-.10,1.86,-.28,-.14], [.65,-.77,1.52,-.11,.08],
    [.74,-1.42,.86,0,.18], [.80,-1.72,.16,0,0]
  ]
};
function samplePath(keys,t) {
  let n=1;
  while(n<keys.length-1 && t>keys[n][0]) n++;
  const a=keys[n-1], b=keys[n];
  const u=clamp((t-a[0])/(b[0]-a[0]),0,1);
  // Interpolate the velocity at internal keys to soften changes of direction.
  const prev=keys[n-2] || a, next=keys[n+1] || b;
  const slope=(from,to,i)=>(to[i]-from[i])*(b[0]-a[0])/(to[0]-from[0]);
  return [1,2,3,4].map(i=>{
    const m=slope(prev,b,i), k=slope(a,next,i);
    return a[i]+(b[i]-a[i])*u*u*(3-2*u)+u*(1-u)*(m*(1-u)-k*u);
  });
}

export function beginGrapple(a,b,floor,scale=1,entry=null) {
  if (!canThrow(a,b,floor)) return null;
  const facing=Math.sign(b.x-a.x) || a.facing;
  const unit=125*scale*facing;
  const start=a.x, initial=b.x-a.x;
  const counter=b.grab;
  const anchor=inRing(start+GAP*unit)-GAP*unit;
  let kind='hold', t=0, hits=0, queued, original, landed=false, second=false;
  let escapeStart;
  const decisionTime=()=>hits ? .86 : LIMIT;
  const escapeTime=()=>hits ? .24 : ESCAPE;
  const canBreak=()=>kind==='hold' && t<escapeTime();

  function pose(f,victim,weight=1) {
    f.throwPose={role:'block',time:.08,offsetX:0,blend:.11,
      grip:{kind,t,victim,weight,second}};
    if (kind==='hold') {
      const grip=f.throwPose.grip;
      grip.regrip=hits>0;
      const reach=victim ? counter : entry;
      if (reach && !hits && t<.14) {
        grip.entry=reach;
        grip.weight=weight+(1-weight)*reach.weight;
      }
    }
  }
  for(const f of [a,b]) {
    f.facing=f===a?facing:-facing;
    f.moving=f.block=f.crouching=false;
    f.speed=f.push=f.punchQueue=f.punchBufferTime=f.cooldown=0;
    pose(f,f===b,0);
  }
  function release() {
    a.y=b.y=floor;
    a.throwPose=b.throwPose=null;
    a.facing=b.x>a.x?1:-1;
    b.facing=-a.facing;
    a.cooldown=.22;
    b.cooldown=kind==='break' ? .1 : 0;
    return {done:true,impact:null};
  }
  function startAction(next) {
    if (next==='break') escapeStart={x:a.x,gap:b.x-a.x,weight:b.throwPose.grip.weight};
    kind=next;
    second=kind==='hook' && hits===1;
    t=0;
    if (kind==='throw') {
      a.throwPose=b.throwPose=null;
      original=beginThrow(a,b,floor,scale);
      retainGrip(a,.11);
      retainGrip(b,.11);
    }
  }
  // The mixer fades out Block_High, but its hand targets and bent spine
  // live outside the clip. Release those gradually as the next pose takes over.
  function retainGrip(f,end,from=0) {
    // Wrists follow the outgoing hold only through the blend. The fingers
    // keep their own grip / release arc while the Blender clip takes over.
    const impact=original ? a.animationDurations.throw : throws[kind].contact;
    f.throwPose.hands={kind,t,victim:f===b,weight:1-ease(t,impact,impact+.22)};
    if (t<end) f.throwPose.grip={kind:'hold',t:0,retain:true,victim:f===b,weight:1-ease(t,from,end)};
    else if (original) f.throwPose.grip={kind,t,weight:0,victim:f===b};
  }
  function hold() {
    const weight=hits?1:ease(t,0,.14);
    a.x=start+(anchor-start)*weight;
    b.x=start+initial+(anchor+GAP*unit-start-initial)*weight;
    pose(a,false,weight);
    pose(b,true,weight);
    if (t>=escapeTime() && (queued || t>=decisionTime())) {
      startAction(queued || 'throw');
      queued=undefined;
    }
  }
  function escape() {
    // Let the forearms brace before the shove. A very early escape starts
    // from the actual separation, even if neither hand has landed yet.
    const brace=ease(t,0,.065), split=ease(t,.065,.23);
    const x=escapeStart.x+(anchor-escapeStart.x)*brace-.33*unit*split;
    const gap=escapeStart.gap+((GAP-.025)*unit-escapeStart.gap)*brace+.725*unit*split;
    a.x=inRing(inRing(x+gap)-gap);
    b.x=inRing(a.x+gap);
    const weight=(escapeStart.weight+(1-escapeStart.weight)*brace)*(1-ease(t,.115,.23));
    pose(a,false,entry ? 1-ease(t,.115,.23) : weight);
    pose(b,true,weight);
    if (t>=.23) return release();
  }

  function throwFrame(dt) {
    if (original) {
      const {impact,done}=original.advance(dt);
      if (done) return release();
      retainGrip(a,.11);
      retainGrip(b,.11);
      if (impact) return {done:false,impact:{...impact,kind,damage:18}};
      return;
    }
    const {landing,contact,recovery,damage}=throws[kind];
    const reverse=kind==='reverse';
    const direction=reverse?-facing:facing;
    const rise=t-contact-.12;
    // Move the pair away from a wall before launch while preserving their
    // spacing. On a reverse throw, the victim passes over the attacker's hip.
    const shift=inRing(anchor+unit*landing)-anchor-unit*landing;
    const origin=anchor+shift*ease(t,0,contact*.85);
    const travel=ease(t,contact*.35,contact);
    a.x=inRing(origin);
    b.x=inRing(origin+unit*(GAP+(landing-GAP)*travel));
    const weight=1-ease(t,contact+.045,recovery);
    pose(a,false,weight);
    pose(b,true,0);
    if (kind==='sweep') retainGrip(b,.33,.15);
    else retainGrip(b,.17);
    const v=b.throwPose;
    const fall=kind==='sweep' ? ease(t,.27,contact) : ease(t,.09,reverse ? .54 : .68);
    v.role='knockdown';
    v.time=.30*fall+Math.max(0,t-contact)*1.9;
    v.framing=fall;
    if (reverse && t>=.14) {
      // Preserve handedness through the half-turn; return to normal side
      // mirroring during the shoulder roll before standing up.
      b.facing=facing;
      v.receiver=rise<.23;
    }
    if (reverse && t>contact+.06) {
      // Turn around the hips on the follow-through instead of mirroring
      // the entire stance in one frame when the opponent lands behind us.
      if (t>=recovery) a.facing=-facing;
      else {
        const yaw=-Math.PI*ease(t,contact+.06,recovery);
        const hip=a.id==='bomzh' ? .083 : .13;
        a.throwPose.offsetX=unit*hip*(1-Math.cos(yaw));
        a.throwPose.carry={x:0,y:0,z:0,roll:0,amount:0,yaw};
      }
    }
    if (t<contact) {
      const [x,y,z,roll]=samplePath(paths[kind],t);
      const centre=origin+unit*x;
      const amount=kind==='sweep' ? ease(t,.25,.36) : ease(t,0,.13);
      v.carry={x:(centre-b.x)/(125*scale*b.facing),y,z:v.receiver ? -z : z,roll,amount,
        yaw: v.receiver ? Math.PI*(1-ease(t,.14,.51)) : 0};
      v.focus=b.x+(centre-b.x)*amount;
      // Lead the camera up before the opponent reaches the top of the arc.
      if (kind!=='sweep') v.overhead=ease(t,.025,reverse ? .32 : .49)*(1-ease(t,contact-.25,contact));
    } else if (t<contact+.2) {
      // Stay pinned until impact, then let the prone rig skid into its
      // resting position. Offsets are measured at the KnockDown waist.
      const waist=b.id==='bomzh' ? .70 : .78;
      const rest=landing+(reverse ? -waist : waist);
      const impact=paths[kind].at(-1)[1];
      v.offsetX=unit*(impact-rest)*(1-(t-contact)/.2)**2;
      v.focus=origin+unit*rest+v.offsetX;
    }
    if (rise>0) {
      v.role=b.hp?'getup':'knockdown';
      v.time=b.hp?rise:b.animationDurations.knockdown;
      v.blend=.10;
      v.framing=b.hp?1-ease(rise,b.animationDurations.getup-.24,b.animationDurations.getup):1;
    }
    if (!landed && t>=contact) {
      landed=true;
      return {done:false,impact:{x:inRing(b.x+direction*80*scale),direction,kind,damage}};
    }
    if (rise>=b.animationDurations.getup) return release();
  }

  function advance(dt,command) {
    if (command==='break' && canBreak()) startAction('break');
    if (kind==='hold' || kind==='hook') {
      if (Object.hasOwn(throws,command) || command==='throw' ||
          (command==='hook' && hits+(kind==='hook' && t<.205 ? 1 : 0)<2)) queued=command;
    }
    const prev=t;
    t+=dt;
    if (kind==='hold') hold();
    else if (kind==='break') {
      const result=escape();
      return result || {done:false,pushOff:prev<.09 && t>=.09};
    }
    else if (kind==='hook') {
      pose(a,false);
      pose(b,true);
      if (prev<.205 && t>=.205) {
        hits++;
        return {done:false,impact:{x:b.x-19*scale*facing,direction:facing,kind,damage:3}};
      }
      if (t>=.43) {
        if (!b.hp) return release();
        startAction('hold');
        hold();
      }
    } else return throwFrame(dt) || {done:false};
    return {done:false};
  }

  return {advance,facing,get kind(){return kind;},get hits(){return hits;},
    get remaining(){return kind==='hold'?Math.max(0,1-t/decisionTime()):0;},
    get canBreak(){return canBreak();}};
}
