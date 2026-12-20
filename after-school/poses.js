import { FIGHTER_WORLD_UNITS, loadCharacters } from '../character.js?v=store1';
import { MathUtils, Matrix4, Vector3 } from '../vendor/three.module.js';
import { createArm } from '../arm-pose.js';

const { smoothstep, damp } = MathUtils;

// Keep the extension of each limb on the frame used by the duel for contact.
function strikePhase(type, t) {
  const [contact, peak, end] = type === 'kick' ? [.44,.47,.83] : [.25,.43,.52];
  return t < contact ? peak * t / contact :
    peak + (1 - peak) * (t - contact) / (end - contact);
}

function actor(model) {
  const {root, head, setOutfit, dispose, actions} = model;
  root.children.find(child => child.geometry?.type === 'RingGeometry')?.removeFromParent();
  const duration = name => actions.get(name).getClip().duration;
  const throwDuration = duration('Zahvat');
  const getup = duration('Getup');
  const dodge = duration('Dodge') * .5; // The second half of Dodge holds the idle pose.
  const fall = duration('KnockDown');
  const walk = actions.get('Walk_forward');
  const inverse = new Matrix4(), upper = new Vector3(), lower = new Vector3();
  const arms = [-1,1].map(side => ({side, arm:createArm(model.mesh,side)}));

  let pose, subject, lastX, lastZ, lastAttack, lastRole, release, punch, turn;

  function update(f, dt) {
    if (f!==subject) {
      subject=f;
      pose = {id:'rookie', x:600, y:0, facing:1, reactionId:0, stun:0};
      lastX=f.x; lastZ=f.z; lastAttack=lastRole=null;
      release=Infinity; punch=turn=0;
    }
    for (const {arm} of arms) arm.restore();
    let offset=0, lift=0, lean=0, reach=0;
    const a=f.attack;
    // Supply the original mixer with signed distance for its stride clock.
    if (f.moving) pose.x += Math.hypot(f.x-lastX, f.z-lastZ) *
      FIGHTER_WORLD_UNITS * (f.forward < -.1 ? -1 : 1);
    lastX=f.x; lastZ=f.z;
    if (f.stun > pose.stun) {
      pose.reactionId++;
      pose.hitType = f.stun > .25 ? 'mid' : 'high';
    }
    pose.hp=f.hp;
    pose.stun=f.stun;
    pose.block=f.block && !f.moving;
    pose.moving=f.moving;
    pose.throwPose=null;
    if (!a || (a.type !== 'jab' && a.type !== 'kick')) pose.attack=null;
    if (f.throwPose) {
      lastRole=f.throwPose.role;
      release=0;
      pose.throwPose=f.throwPose;
      if (lastRole==='throw') reach=1-smoothstep(f.throwPose.time,0,.08);
    } else {
      release+=dt;
      // The duel moves its collision centres at impact. Undo that jump while
      // the authored root travel fades out of the paired animation.
      if (lastRole==='throw' && release<.54 && !a && !f.stun) {
        const stand=smoothstep(release,.32,.54);
        offset=-1.01*(1-stand);
        pose.throwPose=release<.32 ?
          {role:'throw',time:throwDuration-Math.max(0,release-.04)*1.18} :
          {role:'block',time:.08,blend:.22};
      } else if (lastRole==='thrown' && release<.06) {
        pose.throwPose={role:'thrown',time:throwDuration};
        offset=1.95-.52;
      } else if (f.down>0) {
        const roll=lastRole==='thrown' ? smoothstep(release,.06,.30) : 1;
        offset=(1.95-.52)*(1-roll);
        lift=.14*Math.sin(Math.PI*roll);
        pose.throwPose=f.hp>0 ?
          {role:'getup',time:Math.max(0,getup-f.down),blend:.24} :
          {role:'knockdown',time:fall,blend:.24};
      } else if (a?.type==='grab') {
        reach=smoothstep(a.time,.055,.32)*(1-smoothstep(a.time,.32,.70));
      } else if (a?.type==='dodge') {
        pose.throwPose={role:'dodge',time:dodge*a.time/.4,blend:.065};
        lean=(a.side<0 ? -.32 : .08)*Math.sin(Math.PI*a.time/.4);
      } else if (a) {
        if (!pose.attack || a!==lastAttack) {
          pose.attack=a.type==='jab' ?
            {type:'punch',comboIndex:punch++%2,duration:1} :
            {type:'spinKick',duration:1};
        }
        pose.attack.time=strikePhase(a.type,a.time);
        const kick=a.type==='kick', contact=kick ? .44:.25, end=kick ? .83:.52;
        offset=(kick ? .17:.08)*smoothstep(a.time,0,contact)*(1-smoothstep(a.time,contact,end));
      }
    }
    lastAttack=a;
    model.update(pose,dt,0);
    // Local +X is forward. Rotate the entire rig (including its foot shadows)
    // so left and right limbs retain their handedness on both sides.
    turn=damp(turn,f.moving && !f.block ? -.28*f.side : 0,20,dt);
    offset+=.15*reach;
    root.position.set(f.x+offset*f.dx,lift,f.z+offset*f.dz);
    root.rotation.set(lean,-Math.atan2(f.dz,f.dx)+turn,0,'YXZ');
    root.updateMatrixWorld(true);

    // Keep the fighter's hands up while circling. Reach from the same guard
    // for both a missed grab and the opening frames of a connected throw.
    const guard=walk.isScheduled() ? walk.getEffectiveWeight() : 0;
    if (reach || guard) {
      inverse.copy(root.matrixWorld).invert();
      for (const {side,arm} of arms) {
        if (reach) {
          upper.set(.89,-.28,.35*side);
          lower.set(.96,.08,-.17*side);
        } else {
          upper.set(.63,-.58,.51*side);
          lower.set(f.block ? .25:.58,.83,-.31*side);
        }
        arm.pose(inverse,reach || guard,upper,lower);
      }
    }
  }
  return {root,head,setOutfit,throwDuration,update,dispose};
}

export async function createActors(scene) {
  const models=await loadCharacters(scene,['rookie','rookie']);
  return models.map(actor);
}
