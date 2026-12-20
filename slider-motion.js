import {MathUtils, Vector3, Matrix4, Quaternion} from './vendor/three.module.js';
import {createArm} from './arm-pose.js';

const {smoothstep, damp, clamp} = MathUtils;
const envelope=(t,a,b,c,d)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d));
export const SLIDER_INTRO = 2.48;

export function sliderClip(attack,clips) {
  switch (attack.type) {
    case 'slide':
    case 'shove': return clips.idle;
    case 'rebound': return clips.kicks[0];
    case 'super': return attack.time<.445 ? clips.crouchKick : attack.time<.715 ? clips.punches[1] : clips.finisher;
  }
}

// The slide uses the procedural leg pose below. The three Glitch clips run on
// one attack clock, so a pause or hit stop freezes the exact contact pose.
export function sliderSample({type,time:t}) {
  if (type==='rebound') return .49*smoothstep(t,.21,.43)+.51*smoothstep(t,.565,.82);
  if (type==='super') {
    if (t<.445) return .38*smoothstep(t,.08,.30)+.35*smoothstep(t,.39,.45);
    if (t<.715) return .4*smoothstep(t,.45,.58)+.45*smoothstep(t,.63,.72);
    return .67*smoothstep(t,.715,.875)+.33*smoothstep(t,.9,1.22);
  }
}

// Angles in the sagittal plane. The front leg plants while the trailing
// ankle rolls over the toe, then the second knee joins it on the ground.
const steps=[
  // time, far thigh, shin, boot, near thigh, shin, boot
  [0,    .35,-.06, 0,     .25,-.47,-.28],
  [.20,  .10,-.33,-.11,   .95,-.66,-.49],
  [.34,  .12,-.74,-.54,   .63, .03, .04],
  [.52,  .92,-.79,-.56,   .30,-.16, 0],
  [.66,  .75, .04, .04,   .20,-.70,-.43],
  [.82, 1.07,-.27,-.16,   .31,-1.34,-1.86],
  [.94, 1.20,-1.4,-2.08,  .74,-1.79,-2.65],
  [1.05,1.16,-1.78,-2.665, 1.16,-1.77,-2.665],
  [1.34, 1.16,-1.78,-2.665, 1.16,-1.77,-2.665],
  [1.67,1.18,-1.78,-2.665, 1.18,-1.78,-2.665],
  [1.87, .75,-1.78,-2.68, .72,-1.78,-2.68],
  [2.06,1.17,-.46,-.07,   .33,-1.44,-1.87],
  [2.22, .69,-.02, 0,     .19,-.68,-.43],
  [2.38, .36,-.08, 0,     .18,-.43,-.16]
];

function createKnees(root,mesh,soles=[]) {
  const {skeleton}=mesh.getObjectByName('shtani');
  const rig=[];
  const legs=[-1,1].map(side=>{
    const joints=['thigh_twist','thigh_stretch','leg_stretch','foot'].map(name=>{
      const node=mesh.getObjectByName(name+(side===1?'r':'l'));
      const bind=skeleton.boneInverses[skeleton.bones.indexOf(node)].clone().invert();
      const joint={node,bind,point:new Vector3().setFromMatrixPosition(bind),saved:new Matrix4()};
      rig.push(joint);
      return joint;
    });
    return {side,joints};
  });
  const pivot=mesh.parent, pos=new Vector3(), anchor=new Vector3(), toe=new Vector3();
  const limb=new Matrix4(), tmp=new Matrix4(), base=new Matrix4(), inv=new Matrix4();
  const q=new Quaternion(), scale=new Vector3();
  let active=false;
  function restore() {
    if(!active)return;
    pivot.position.y=0;
    for(const {node,saved} of rig)saved.decompose(node.position,node.quaternion,node.scale);
    active=false;
  }
  function pose(inverse,time,amount) {
    active=true;
    let i=1;
    while(i<steps.length-1 && time>steps[i][0])i++;
    const a=steps[i-1], b=steps[i], weight=smoothstep(time,a[0],b[0]);
    const sample=j=>a[j]+weight*(b[j]-a[j]);
    const split=envelope(time,.65,1.06,1.78,2.24);
    for(const {side,joints} of legs){
      const j=side===1?4:1;
      const thigh=sample(j), shin=sample(j+1), boot=sample(j+2);
      const yaw=-side*(.10+.32*split);
      anchor.setFromMatrixPosition(joints[0].node.matrixWorld).applyMatrix4(inverse);
      anchor.z+=side*.026;
      // The stretch controls are independent in this rig. Derive their
      // transforms from a common bind pose so the knee stays connected.
      for(let k=0;k<4;k++) {
        const {node,bind,point,saved}=joints[k];
        if(k!==1){
          if(k)anchor.copy(point).applyMatrix4(limb);
          const swing=k===0?thigh-.20:k===2?shin+.086:boot;
          limb.makeRotationY(k===0 ? yaw : side*(k===2 ? -.12-.19*split : -.02-.28*split)).multiply(tmp.makeRotationZ(swing));
          limb.multiply(tmp.makeRotationY(Math.PI/2-side*(k===3 ? .284 : .06)));
          limb.scale(scale.setScalar(mesh.scale.y));
          limb.setPosition(pos.copy(point).applyMatrix4(limb).negate().add(anchor));
        }
        saved.copy(node.matrix);
        base.multiplyMatrices(inverse,node.parent.matrixWorld).invert().multiply(limb).multiply(bind);
        base.decompose(pos,q,scale);
        node.position.lerp(pos,amount);
        node.quaternion.slerp(q,amount);
      }
    }
    root.updateMatrixWorld(true);
    let floor=Infinity;
    for(const {joints} of legs){
      pos.setFromMatrixPosition(joints[2].node.matrixWorld).applyMatrix4(inverse);
      // The rounded knee guard projects 54 mm from the joint in bind space.
      floor=Math.min(floor,pos.y-.054*mesh.scale.y);
    }
    for(const sole of soles) {
      const {boot,samples,shade}=sole;
      inv.multiplyMatrices(inverse,boot.matrixWorld);
      sole.min=Infinity;
      for(const index of samples) {
        boot.getVertexPosition(index,toe).applyMatrix4(inv);
        if(toe.y<sole.min) {sole.min=toe.y;shade.position.set(toe.x,.02,toe.z);}
      }
      floor=Math.min(floor,sole.min);
    }
    pivot.position.y=-floor;
    for(const {min,shade} of soles)shade.material.uniforms.strength.value=.48*(1-smoothstep(min-floor,0,.26));
    root.updateMatrixWorld(true);
  }
  return {restore,pose};
}

// Orient the face and palms in fighter space, independently of the tilted
// torso. Blend the curled fingers back to their open bind pose on contact.
function slideDetails(mesh) {
  const {skeleton}=mesh.getObjectByName('chel');
  const inverseBind = bone => skeleton.boneInverses[skeleton.bones.indexOf(bone)];
  const fingers=[];
  const targets=['headx','handr','handl'].map((name,i)=>{
    const bone=mesh.getObjectByName(name);
    if(i)bone.traverse(child=>{
      if (child===bone || !child.isBone) return;
      const local=inverseBind(child).clone().invert().premultiply(inverseBind(child.parent));
      fingers.push({bone:child,rest:new Quaternion().setFromRotationMatrix(local.extractRotation(local)),saved:new Quaternion()});
    });
    const aim = new Matrix4();
    if(!i) aim.makeRotationY(1.22).multiply(new Matrix4().makeRotationX(.15));
    else aim.makeRotationY(i===1 ? .48 : -.09).multiply(new Matrix4().makeRotationZ(i===1 ? -.52 : .87));
    aim.multiply(inverseBind(bone).clone().invert());
    return {bone,aim,saved:new Quaternion()};
  });
  const joints=[...targets,...fingers];
  const transform=new Matrix4(), rotation=new Matrix4(), q=new Quaternion();
  let posed=false;
  return {
    restore() {
      if(posed) for(const {bone,saved} of joints)bone.quaternion.copy(saved);
      posed=false;
    },
    apply(inverse,amount) {
      if(amount<=0)return;
      posed=true;
      for (const {bone,saved} of joints)saved.copy(bone.quaternion);
      for (const {bone,rest} of fingers)bone.quaternion.slerp(rest,amount);
      for (const {bone,aim} of targets) {
        transform.multiplyMatrices(inverse,bone.parent.matrixWorld).invert().multiply(aim);
        bone.quaternion.slerp(q.setFromRotationMatrix(rotation.extractRotation(transform)),amount);
      }
    }
  };
}

export function createSliderMotion(root,mesh,soles=[]) {
  const details=slideDetails(mesh);
  const knees=createKnees(root,mesh,soles);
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
    details.restore();
    knees.restore();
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
    // Compress the same entrance keys to the attack's contact and recovery windows.
    const time=entering ? intro : type!=='slide' ? 0
      : t<.22 ? .6+.45*t/.22
      : t<.41 ? 1.05+.58*(t-.22)/.19
      : 1.63+.75*(t-.41)/.26;
    const stepping=entering ? envelope(intro,0,.16,2.19,2.38) : type==='slide' ? envelope(t,0,.075,.59,.67) : 0;
    const reach=envelope(time,.78,1.07,1.72,1.98);
    const travel=entering ? 1-smoothstep(intro,-.24,1.78) : 0;
    if (fresh) { clock=0; glide=0; relaxed=resting ? 1 : 0; }
    clock+=dt;
    glide=damp(glide,resting && f.moving ? clamp((f.speed ?? 0)*f.facing/320,-1,1) : 0,14,dt);
    relaxed=damp(relaxed,resting ? 1 : 0,resting ? 15 : 46,dt);
    if (f.throwPose || f.hp<=0 || f.getupTime || f.stun) relaxed=0;
    if (entering) root.position.x-=2.81*travel*f.facing;
    if(type==='slide')root.position.x+=.29*reach*f.facing;
    const weight=Math.max(relaxed,slide,wind,strike,stepping);
    if (weight<.002) return;
    const speed=entering ? travel : glide;
    const beat=Math.sin(clock*4.4);
    const lean=(.035+.024*beat-.25*speed)*relaxed-.54*strike+.18*draw+.29*wind+(type==='slide' ? -.12 : .27)*slide
      -.32*envelope(time,.35,.74,.85,1.17)+.57*reach-.48*envelope(time,1.71,1.98,2.04,2.34);

    const yaw=(-.24+.14*speed)*relaxed+.74*stepping+.08*reach+.75*strike;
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
        counter.makeRotationY(-yaw*.68+.41*reach);
        counter.premultiply(tilt.makeRotationZ(-.76*lean-.16*relaxed-.49*reach));
        counter.setPosition(origin.copy(pivot).applyMatrix4(counter).negate().add(pivot));
        local.multiply(counter);
      }
      local.multiply(inverse).multiply(node.matrixWorld);
      local.decompose(node.position,node.quaternion,node.scale);
    }
    root.updateMatrixWorld(true);
    if(stepping)knees.pose(inverse,time,stepping);
    for (const {side,pose} of arms) {
      const sway=side*(.04*beat-.13);
      upper.set(sway-.73*speed,-1,.49*side);
      lower.set(.17+sway-.72*speed,-1,.3*side);
      if (stepping) {
        const swing=side*Math.sin(time*11.4)*.89;
        upper.lerp(goal.set(swing-.3,-1,.29*side),stepping);
        lower.lerp(goal.set(swing+.58,-.67,.22*side),stepping);
        if(side>0) {
          upper.lerp(goal.set(-.34,-1,.64),reach);
          lower.lerp(goal.set(-.13,-1,.52),reach);
        } else {
          upper.lerp(goal.set(1,.06,-.19),reach);
          lower.lerp(goal.set(1,-.10,.10),reach);
        }
      }
      if (slide && !stepping) {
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
    details.apply(inverse,reach);
    modified=true;
  }
  return {restore,update};
}
