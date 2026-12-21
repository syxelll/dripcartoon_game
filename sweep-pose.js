import {MathUtils, Matrix4, Quaternion, Vector3} from './vendor/three.module.js';

const {smoothstep} = MathUtils;
const up = new Vector3(0,1,0), side = new Vector3(0,0,1);

// The left foot leads in both guards. Keep the other leg planted in the
// sampled clip. Only the leg on the outside of the opponent's ankle moves.
export function createSweepPose(root,mesh,soles=[]) {
  const joints = ['thigh_twistl','thigh_stretchl','leg_stretchl','footl'].map(name=>({
    bone:mesh.getObjectByName(name), position:new Vector3(), quaternion:new Quaternion(), scale:new Vector3()
  }));
  const toe = mesh.getObjectByName('toes_01l');
  const sole = soles.find(({boot})=>boot.name.endsWith('shoes2'));
  const shadow = new Vector3();
  const inverse = new Matrix4(), local = new Matrix4(), turn = new Matrix4();
  const hip = new Vector3(), knee = new Vector3(), ankle = new Vector3();
  const target = new Vector3(), bend = new Vector3(), axis = new Vector3();
  const a = new Vector3(), b = new Vector3();
  const rotation = new Quaternion(), pitch = new Quaternion();
  let active=false, strength;

  function restore() {
    if (!active) return;
    for (const {bone,position,quaternion,scale} of joints) {
      bone.position.copy(position);
      bone.quaternion.copy(quaternion);
      bone.scale.copy(scale);
    }
    if (sole) {
      sole.shade.position.copy(shadow);
      sole.shade.material.uniforms.strength.value=strength;
    }
    active=false;
  }

  // The stretch bones are siblings on the exported rig. Rotate each segment
  // about its old joint and translate that joint to its solved position.
  function rotate(first,last,from,to) {
    turn.makeRotationFromQuaternion(rotation);
    turn.setPosition(a.copy(from).applyQuaternion(rotation).negate().add(to));
    for (let i=first;i<=last;i++) {
      const {bone,position,quaternion,scale}=joints[i];
      position.copy(bone.position);
      quaternion.copy(bone.quaternion);
      scale.copy(bone.scale);
      local.multiplyMatrices(inverse,bone.parent.matrixWorld).invert();
      local.multiply(turn).multiply(inverse).multiply(bone.matrixWorld);
      local.decompose(bone.position,bone.quaternion,bone.scale);
    }
  }

  function update(pose) {
    const grip=pose?.grip;
    if (grip?.kind!=='sweep' || grip.victim) return;
    const t=grip.t;
    if (!(t>0 && t<.90)) return;
    root.updateMatrixWorld(true);
    inverse.copy(root.matrixWorld).invert();
    active=true;
    hip.setFromMatrixPosition(joints[0].bone.matrixWorld).applyMatrix4(inverse);
    knee.setFromMatrixPosition(joints[2].bone.matrixWorld).applyMatrix4(inverse);
    ankle.setFromMatrixPosition(joints[3].bone.matrixWorld).applyMatrix4(inverse);
    a.setFromMatrixPosition(toe.matrixWorld).applyMatrix4(inverse).sub(ankle);
    const yaw=Math.atan2(a.z,a.x), toeLength=Math.hypot(a.x,a.z);

    // Draw the heel back, skim the raised toe through contact, then hook
    // toward the camera as the other fighter falls. Root space is in metres.
    const load=smoothstep(t,0,.16), strike=smoothstep(t,.16,.335);
    const pull=smoothstep(t,.355,.58), settle=smoothstep(t,.58,.90);
    const wind=load-strike, hit=strike-pull, hook=pull-settle;
    const amount=load-settle;
    target.set(
      ankle.x*(1-amount)-.09*wind+(.61-toeLength)*hit+.035*hook,
      ankle.y+.16*wind+.085*hit+.18*hook,
      ankle.z*(1-amount)-.34*wind-.145*hit+.055*hook
    );

    // Solve a two-link leg using the actual sampled proportions. The knee
    // keeps the guard's original bend direction as the foot settles.
    const thigh=hip.distanceTo(knee), shin=knee.distanceTo(ankle);
    axis.subVectors(ankle,hip).normalize();
    bend.subVectors(knee,hip);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize().lerp(a.set(1,0,-.32),amount);
    axis.subVectors(target,hip);
    const reach=Math.min(axis.length(),Math.max(hip.distanceTo(ankle),thigh+shin-.003));
    axis.normalize();
    target.copy(hip).addScaledVector(axis,reach);
    const along=(thigh*thigh-shin*shin+reach*reach)/(2*reach);
    const height=Math.sqrt(Math.max(0,thigh*thigh-along*along));
    bend.addScaledVector(axis,-bend.dot(axis)).setLength(height);
    bend.add(hip).addScaledVector(axis,along);

    rotation.setFromUnitVectors(a.subVectors(knee,hip).normalize(),b.subVectors(bend,hip).normalize());
    rotate(0,1,hip,hip);
    rotation.setFromUnitVectors(a.subVectors(ankle,knee).normalize(),b.subVectors(target,bend).normalize());
    rotate(2,2,knee,bend);
    rotation.setFromAxisAngle(up,yaw*amount+.16*wind-.18*hook);
    rotation.premultiply(pitch.setFromAxisAngle(side,-.19*wind+.05*hit+.22*hook));
    rotate(3,3,ankle,target);
    root.updateMatrixWorld(true);

    if (sole) {
      const {boot,samples,shade}=sole;
      shadow.copy(shade.position);
      strength=shade.material.uniforms.strength.value;
      local.multiplyMatrices(inverse,boot.matrixWorld);
      let floor=Infinity;
      b.setScalar(0);
      for (const index of samples) {
        boot.getVertexPosition(index,a).applyMatrix4(local);
        floor=Math.min(floor,a.y);
        b.add(a);
      }
      shade.position.set(b.x/samples.size,.02,b.z/samples.size);
      shade.material.uniforms.strength.value=.48*(1-smoothstep(floor,0,.24));
    }
  }
  return {restore,update};
}
