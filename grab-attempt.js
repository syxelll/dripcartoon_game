import {beginGrapple} from './grapple.js?v=hands1';

// The reach belongs to one fighter. The opponent is still free to move,
// jump or interrupt it until an open hand actually catches their guard.
const CONTACT=.11, LAST=.18, RECOVERY=.48;
function ease(time,start,end) {
  const x=Math.min(1,Math.max(0,(time-start)/(end-start)));
  return x*x*(3-2*x);
}

export function requestGrab(f,command=null) {
  if (f.hp<=0 || f.throwPose) return;
  // A second tap means throw if we catch, or a fresh reach after a miss.
  // Never generate repeats from a held key or store more than one retry.
  if (f.grab && f.grab.t<=LAST) f.grab.command='throw';
  if (f.grabRequest && !f.grab) f.grabRequest.command='throw';
  else f.grabRequest={command};
}

export function advanceGrab(f,dt,floor) {
  if (f.grabRequest && !f.grab && !f.attack && !f.stun && !f.getupTime &&
      !f.dodgeTime && !f.throwPose && f.hp>0) {
    f.grab={kind:'miss',t:0,weight:0,facing:f.facing,command:f.grabRequest.command,
      grounded:f.y===floor && f.jumpPhase==='ground'};
    f.grabRequest=null;
    f.block=f.moving=f.crouching=f.jumpStrikeQueued=false;
    f.speed=f.punchQueue=f.punchBufferTime=0;
  }
  const grab=f.grab;
  if (!grab) return;
  grab.t+=dt;
  grab.weight=ease(grab.t,0,.10)-ease(grab.t,.29,RECOVERY);
  if (grab.t>=RECOVERY) f.grab=null;
}

export function catchGrab(a,b,floor,scale=1) {
  const entry=a.grab;
  if (!entry?.grounded || entry.t<CONTACT || entry.t>LAST || (b.x-a.x)*entry.facing<0) return null;
  const move=beginGrapple(a,b,floor,scale,entry);
  if (!move) return null;
  const command=b.grab && b.grab.t<=LAST ? 'break' : entry.command;
  for (const f of [a,b]) f.grab=f.grabRequest=f.recoil=null;
  return {move,command};
}
