import {MathUtils, Vector3, Matrix4} from './vendor/three.module.js';
import {createArm} from './arm-pose.js';

const {smoothstep, damp, clamp} = MathUtils;
const envelope=(t,a,b,c,d)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d));
export const SLIDER_INTRO = 1.68;

export function sliderClip(attack,clips) {
  switch (attack.type) {
    case 'slide': return clips.crouchKick;
    case 'shove': return clips.idle;
    case 'rebound': return clips.kicks[0];
    case 'super': return attack.time<.445 ? clips.crouchKick : attack.time<.715 ? clips.punches[1] : clips.finisher;
  }
}

// Retain full leg extension across a glide. The three Glitch clips run on
// one attack clock, so a pause or hit stop freezes the exact contact pose.
export function sliderSample({type,time:t}) {
  if (type==='slide') return .38*smoothstep(t,0,.225)+.62*smoothstep(t,.41,.68);
  if (type==='rebound') return .49*smoothstep(t,.21,.43)+.51*smoothstep(t,.565,.82);
  if (type==='super') {
    if (t<.445) return .38*smoothstep(t,.08,.30)+.35*smoothstep(t,.39,.45);
    if (t<.715) return .4*smoothstep(t,.45,.58)+.45*smoothstep(t,.63,.72);
    return .67*smoothstep(t,.715,.875)+.33*smoothstep(t,.9,1.22);
  }
}

export function createSliderMotion(root,mesh) {
  const arms = [-1,1].map(side=>({side,...createArm(mesh,side)}));
  const upper=new Vector3(), lower=new Vector3(), goal=new Vector3();
  // These controls are independent of the spine on the exported rig. Turn
  // them around the same hip pivot, leaving the planted feet untouched.
  const torso=['c_spine_01x','arm_stretchl','arm_stretchr','forearml','forearmr',
    'forearm_stretchl','forearm_stretchr','head_scale_fixx'].map(name=>({
      node:mesh.getObjectByName(name), saved:new Matrix4()
    }));
  const hip=mesh.getObjectByName('spine_01x');
  const inverse=new Matrix4(), turn=new Matrix4(), counter=new Matrix4(), tilt=new Matrix4(), local=new Matrix4();
  const pivot=new Vector3(), origin=new Vector3();
  let modified=false, clock=0, glide=0, relaxed=1;
  function restore() {
    if (!modified) return;
    for (const arm of arms) arm.restore();
    for (const {node,saved} of torso) saved.decompose(node.position,node.quaternion,node.scale);
    modified=false;
  }
  function update(f,dt,clip,fresh,intro) {
    const resting=clip==='Idle_Fight';
    const {type,time:t}=f.attack || {};
    const slide=type==='slide' ? envelope(t,0,.22,.41,.67) :
      type==='super' ? envelope(t,.09,.28,.39,.46) : 0;
    const wind=type==='rebound' ? envelope(t,0,.17,.22,.38) : 0;
    const strike=type==='shove' ? envelope(t,.045,.18,.27,.5) : 0;
    const draw=type==='shove' ? envelope(t,0,.065,.08,.145) : 0;
    const entering=intro!=null;
    const tap=entering ? envelope(intro,.06,.47,.86,1.29) : 0;
    const travel=entering ? 1-smoothstep(intro,.05,1.25) : 0;
    if (fresh) { clock=0; glide=0; relaxed=resting ? 1 : 0; }
    clock+=dt;
    glide=damp(glide,resting && f.moving ? clamp((f.speed ?? 0)*f.facing/320,-1,1) : 0,14,dt);
    relaxed=damp(relaxed,resting ? 1 : 0,resting ? 15 : 46,dt);
    if (f.throwPose || f.hp<=0 || f.getupTime || f.stun) relaxed=0;
    if (entering) root.position.x-=2.35*travel*f.facing;
    const weight=Math.max(relaxed,slide,wind,strike);
    if (weight<.002) return;
    const speed=entering ? travel : glide;
    const beat=Math.sin(clock*4.4);
    const lean=(.065+.024*beat-.24*speed)*relaxed-.54*strike+.18*draw+.29*wind+.27*slide;
    const yaw=(-.24+.14*speed)*relaxed-.32*tap+.75*strike;
    root.updateWorldMatrix(true,true);
    inverse.copy(root.matrixWorld).invert();
    pivot.setFromMatrixPosition(hip.matrixWorld).applyMatrix4(inverse);
    turn.makeRotationY(yaw).premultiply(local.makeRotationZ(lean));
    turn.setPosition(origin.copy(pivot).applyMatrix4(turn).negate().add(pivot));
    for (const {node,saved} of torso) {
      saved.copy(node.matrix);
      local.multiplyMatrices(inverse,node.parent.matrixWorld).invert().multiply(turn);
      if (node.name==='head_scale_fixx') {
        pivot.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse);
        counter.makeRotationY(-yaw*.68-.24*tap);
        counter.premultiply(tilt.makeRotationZ(-.76*lean-.11*relaxed+.12*tap));
        counter.setPosition(origin.copy(pivot).applyMatrix4(counter).negate().add(pivot));
        local.multiply(counter);
      }
      local.multiply(inverse).multiply(node.matrixWorld);
      local.decompose(node.position,node.quaternion,node.scale);
    }
    root.updateMatrixWorld(true);
    for (const {side,pose} of arms) {
      const sway=side*(.04*beat-.13);
      upper.set(sway-.73*speed,-1,.49*side);
      lower.set(.17+sway-.72*speed,-1,.3*side);
      if (tap && side>0) {
        upper.lerp(goal.set(.10,-.14,.92),tap);
        lower.lerp(goal.set(-.52,.88,.13),tap);
      }
      if (slide) {
        upper.lerp(goal.set(-side,-.66,side*.54),slide);
        lower.lerp(goal.set(-side,-.87,side*.48),slide);
      }
      if (wind || draw) {
        upper.lerp(goal.set(-.7,-.63,side*.55),wind+draw);
        lower.lerp(goal.set(.85,.51,side*.27),wind+draw);
      }
      if (strike) {
        upper.lerp(goal.set(1,.03,.24*side),strike);
        lower.lerp(goal.set(1,.24,.08*side),strike);
      }
      pose(inverse,weight,upper,lower);
    }
    modified=true;
  }
  return {restore,update};
}
