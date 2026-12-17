import * as THREE from './vendor/three.module.js';
import {createMonowheel} from './monowheel.js';

const {Vector3, Quaternion, Matrix4, MathUtils} = THREE;
const {smoothstep, clamp, damp} = MathUtils;
const UP = new Vector3(0,1,0);
export const RIDE_INTRO = 1.86;
const TAU = 2*Math.PI;

// Wind up, hold through contact and settle back into the riding stance.
function pulse(t, start, peak, release, end) {
  return smoothstep(t,start,peak)*(1-smoothstep(t,release,end));
}

// Open the guard for balance while rolling. The forearm controls on this rig
// are siblings of the upper arm, so rotate each section about its own joint.
function createArm(mesh,side) {
  const suffix = side > 0 ? 'r' : 'l';
  const joints = ['arm_twist','arm_stretch','forearm','forearm_stretch'].map(name=>({
    bone:mesh.getObjectByName(name+suffix), saved:new Matrix4()
  }));
  const hand = mesh.getObjectByName('hand'+suffix);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), elbow = new Vector3();
  const v = new Vector3(), direction = new Vector3(), q = new Quaternion();
  const parent = new Matrix4(), turn = new Matrix4(), local = new Matrix4();
  let modified = false;
  return {
    restore() {
      if (!modified) return;
      for (const {bone,saved} of joints) saved.decompose(bone.position,bone.quaternion,bone.scale);
      modified = false;
    },
    balance(inverse,amount,sway,brace,flare) {
      if (amount <= 0) return;
      modified = true;
      a.setFromMatrixPosition(joints[0].bone.matrixWorld).applyMatrix4(inverse);
      b.setFromMatrixPosition(joints[2].bone.matrixWorld).applyMatrix4(inverse);
      c.setFromMatrixPosition(hand.matrixWorld).applyMatrix4(inverse);
      function rotate(index,start,end,to) {
        v.subVectors(end,start).normalize();
        q.setFromUnitVectors(v,direction.normalize());
        q.slerp(identity,1-amount);
        turn.makeRotationFromQuaternion(q).setPosition(v.copy(start).applyQuaternion(q).negate().add(to));
        for (let i=index;i<index+2;i++) {
          const {bone,saved} = joints[i];
          saved.copy(bone.matrix);
          parent.multiplyMatrices(inverse,bone.parent.matrixWorld).invert();
          local.multiplyMatrices(parent,turn).multiply(inverse).multiply(bone.matrixWorld);
          local.decompose(bone.position,bone.quaternion,bone.scale);
          bone.updateMatrixWorld(true);
        }
      }
      // The leading elbow folds in for the shoulder check. During a twisting
      // jump both arms unfurl as the rider slows the spin for landing.
      direction.set(-side,-.41+sway*side+.53*flare,side*(.62+.42*flare));
      if (brace) direction.lerp(side>0 ? v.set(.95,-.32,.46) : v.set(.07,-.86,-.72),brace);
      rotate(0,a,b,a);
      elbow.copy(b).applyMatrix4(turn);
      direction.set(-side,-.55+sway*side+.66*flare,.36+side*.4*flare);
      if (brace) direction.lerp(side>0 ? v.set(-.86,.28,.42) : v.set(.85,.48,-.23),brace);
      rotate(2,b,c,elbow);
    }
  };
}
const identity = new Quaternion();

// Each leg of this Blender rig has separate skinning bones for stretch and
// twist, rather than one parented chain. Solve hip -> knee -> pedal in the
// fighter's coordinate system so mirroring and arena scaling work identically.
function createLeg(mesh, side, bindSpace) {
  const suffix = side > 0 ? 'r' : 'l';
  const skin = mesh.getObjectByName('shoes1').skeleton;
  const joints = ['thigh_twist','thigh_stretch','leg_stretch','leg_twist','foot','toes_01'].map(name=>{
    const bone = mesh.getObjectByName(name+suffix);
    const rest = skin.boneInverses[skin.bones.indexOf(bone)].clone().invert().premultiply(bindSpace);
    return {bone, rest, origin:new Vector3().setFromMatrixPosition(rest), saved:new Matrix4()};
  });
  const [hip,,knee,,ankle,toe] = joints.map(j=>j.origin);
  const thigh = knee.clone().sub(hip), shin = ankle.clone().sub(knee);
  const a = thigh.length(), b = shin.length();
  const footYaw = Math.atan2(toe.z-ankle.z,toe.x-ankle.x);
  const ankleGoal = new Vector3(), hipGoal = new Vector3(), kneeGoal = new Vector3();
  const axis = new Vector3(), pole = new Vector3(), delta = new Vector3();
  const q = new Quaternion(), turn = new Quaternion();
  const local = new Matrix4(), target = new Matrix4(), parent = new Matrix4();
  const p = new Vector3(), s = new Vector3(), rot = new Quaternion();
  let modified = false;

  function restore() {
    if (!modified) return;
    for (const {bone,saved} of joints) saved.decompose(bone.position,bone.quaternion,bone.scale);
    modified = false;
  }

  function solve(board, inverse, weight) {
    if (weight <= 0) return;
    for (const {bone,saved} of joints) saved.copy(bone.matrix);
    modified = true;
    hipGoal.setFromMatrixPosition(joints[0].bone.matrixWorld).applyMatrix4(inverse);
    ankleGoal.set(-.112,.145+.106,side*.226).applyMatrix4(board.matrix);
    axis.subVectors(ankleGoal,hipGoal);
    const length = Math.max(.001,axis.length());
    axis.divideScalar(length);
    // Bend forward and slightly outwards, never into the wheel housing.
    pole.set(1,0,.32*side).applyQuaternion(board.quaternion);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const along = clamp((a*a-b*b+length*length)/(2*length),0,a);
    kneeGoal.copy(hipGoal).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));

    function segment(i,from,to,scale=1) {
      // Convert the desired world transforms back into the original bone hierarchy.
      delta.copy(from).applyQuaternion(q).multiplyScalar(-scale).add(to);
      target.compose(delta,q,s.setScalar(scale));
      for (const joint of [joints[i],joints[i+1]]) {
        const {bone,rest} = joint;
        parent.multiplyMatrices(inverse,bone.parent.matrixWorld).invert();
        local.multiplyMatrices(parent,target).multiply(rest).decompose(p,rot,s);
        bone.position.lerp(p,weight);
        bone.quaternion.slerp(rot,weight);
        bone.scale.lerp(s,weight);
        bone.updateMatrixWorld(true);
      }
    }
    q.setFromUnitVectors(delta.copy(thigh).normalize(),pole.subVectors(kneeGoal,hipGoal).normalize());
    segment(0,hip,hipGoal);
    q.setFromUnitVectors(delta.copy(shin).normalize(),pole.subVectors(ankleGoal,kneeGoal).normalize());
    segment(2,knee,kneeGoal);
    q.copy(board.quaternion).multiply(turn.setFromAxisAngle(UP,footYaw-side*.09));
    segment(4,ankle,ankleGoal,.8);
  }
  return {restore,solve};
}

export function mountRider(root, pivot, mesh, soles, unitsPerMetre) {
  const wheel = createMonowheel();
  const board = wheel.root;
  // Solve the arms, legs and pedals in one rotating frame. A full turn must
  // not reverse the knee bend or wind up the leg's twist bones halfway round.
  const turntable = new THREE.Group();
  root.add(turntable);
  turntable.add(pivot,board);
  pivot.updateMatrix();
  mesh.updateMatrix();
  const bindSpace = new Matrix4().multiplyMatrices(pivot.matrix,mesh.matrix);
  const left = createLeg(mesh,-1,bindSpace), right = createLeg(mesh,1,bindSpace);
  const inverse = new Matrix4();
  const wheelShadow = soles[0].shade.clone();
  wheelShadow.material = soles[0].shade.material.clone();
  wheelShadow.scale.set(.98, .73,1);
  turntable.add(wheelShadow);
  const arms = [createArm(mesh,-1),createArm(mesh,1)];
  let balance = 0, speed = 0, spin = 0, mount = 1, lastX, trick = 0, open = 0, yaw = 0;
  function restore() {
    for (const arm of arms) arm.restore();
    left.restore();
    right.restore();
    turntable.rotation.y = 0;
    pivot.position.set(0,0,0);
    pivot.rotation.set(0,Math.PI/2,0,'XYZ');
  }

  function update(f,dt,floor,clip,fresh,introTime) {
    const off = !!f.throwPose || f.hp<=0 || f.getupTime>0;
    if (fresh) {
      mount = off ? 0 : 1;
      spin = balance = speed = trick = open = yaw = 0;
      lastX = f.x;
    }
    const unit = unitsPerMetre*root.scale.y;
    const travel = (f.x-lastX)*f.facing/unit;
    lastX = f.x;
    if (dt>0) {
      balance += dt;
      const velocity = f.moving ? clamp(travel/(dt*2.35),-1,1) : 0;
      speed = damp(speed,velocity,11,dt);
      spin += (f.y === floor ? travel : speed*dt*2.35)/.28;
      mount = clamp(mount + (off ? -7 : 5)*dt,0,1);
    }
    if (introTime != null) {
      const t = clamp(introTime/1.38,0,1);
      const distance = 2.45*(1-t)*(1-t);
      root.position.x -= distance*f.facing*root.scale.y;
      spin = -distance/.28;
      speed = 1-smoothstep(t,.53,1);
    }
    const ride = smoothstep(mount,0,1);
    const parked = 1-ride;
    const airborne = clamp((floor-f.y)/100,0,1);
    const angle = balance*3.1;
    const type = f.attack?.type;
    const t = f.attack?.time ?? 0;
    const phase = t/(f.attack?.duration || .55);
    trick = type==='wheel' ? pulse(t,.05,.22,.28,.52) : damp(trick,0,21,dt);
    const shoulder = type==='shoulder' ? pulse(t,.038,.17,.245,.44) : 0;
    const brace = type==='shoulder' ? pulse(t,0,.115,.25,.41) : 0;
    const dodge = f.dodgeTime>0 ? 1-f.dodgeTime/(f.dodgeDuration || .46) : 0;
    const evade = pulse(dodge,0,.29,.45,.83);
    const brake = pulse(dodge,.35,.68,.73,1);
    const spinKick = type==='spinKick';
    const turbo = type==='super';
    const twist = spinKick || turbo;
    const wind = twist ? pulse(t,0,.105,.115,.25) : 0;
    const thrust = turbo ? pulse(t,.285,.49,.665,.915) : 0;
    const flight = turbo ? clamp((t-.155)/.765,0,1) : 0;
    const arc = 4*flight*(1-flight);
    const land = turbo ? pulse(t,.844,.945,.95,1.115) : 0;
    const flare = turbo ? pulse(t,.23,.43,.715,1) : spinKick ? pulse(t,.1,.29,.45,.67) : 0;
    if (twist) {
      // The original front kick travels slightly across the screen plane.
      // Carry it just past 360 degrees so the heel hits straight ahead.
      const turn = smoothstep(t,.095,turbo ? .505 : .431);
      yaw = TAU*turn - .42*wind + (spinKick ? .355 : .12)*flare;
      if (yaw>Math.PI) yaw-=TAU;
    } else yaw = damp(yaw,0,29,dt);
    turntable.rotation.y = yaw*ride;
    const punch = type==='punch' && !f.attack.finisher ? pulse(phase,0,.33,.51,.91) : 0;
    const counter = clip==='Cross' ? -punch : punch;
    const carveKick = clip==='Low_Kick' ? pulse(phase,.06,.37,.53,.88) : 0;
    const carving = Math.sin(angle*.57);
    const offset = f.throwPose ? -f.throwPose.offsetX*f.facing/unit : 0;
    const receiver = f.throwPose?.receiver;
    // Lay the wheel on its side, upstage, during a throw or knockdown.
    const slide = .08 + .32*trick - speed*.068 + .024*Math.sin(angle)
      + .39*thrust + .115*shoulder + .074*punch - .097*brake + .045*evade;
    const x = slide*ride + (offset-.62)*parked;
    const z = .035*ride-.58*parked;
    // Let the wheel follow the takeoff of the uppercut and rising kick.
    const rise = f.attack?.finisher ? .29*pulse(phase,.48,.7,.81,1)
      : clip === 'Front_Kick' ? .14*pulse(phase,.24,.5,.61,.88) : 0;
    const lift = .25*trick + rise + .36*arc + .23*thrust + .078*brake;
    board.position.set(x,lift + parked*.25 - parked*root.position.y/root.scale.y,receiver ? -z : z);
    board.rotation.set((.075*carving+.115*brake+.115*arc-.105*counter)*ride + parked*1.41,
      -.58+.3*Math.abs(speed)+parked*.65+(receiver?Math.PI:0)
        + .19*thrust + .33*shoulder - .34*brake + .21*counter - .18*carveKick,
      -.095*speed + trick*.36 - airborne*.12 + .45*thrust - .17*wind
        - .095*shoulder + .13*evade - .36*brake - .075*punch,'YZX');
    board.updateMatrix();
    wheel.spin(spin + trick*2 + (turbo ? TAU*smoothstep(t,.17,.9) : 0));
    wheelShadow.position.set(x,.019,board.position.z);
    wheelShadow.visible = f.y===floor;
    wheelShadow.material.uniforms.strength.value = Math.max(.085,.78 - 1.7*lift);
    if (!ride) return;
    for (const {shade} of soles) shade.material.uniforms.strength.value *= parked;

    // Lean from the ankles. Remaining vertical motion is absorbed by the knees.
    const duck = f.crouching ? .115 : 0;
    const bob = Math.sin(angle*1.6);
    const lean = .12*trick-.205*speed-.025-.33*shoulder+.22*evade-.19*brake
      + .29*thrust-.09*wind-.133*punch+.092*carveKick+.024*bob;
    pivot.position.set(
      (-.058*speed-.09*trick-.032*shoulder+.192*thrust+.094*evade-.085*brake)*ride,
      (.035+duck+.023*bob+.075*trick-.08*airborne-.081*shoulder-.06*Math.abs(speed)
        + .32*arc-.152*wind-.139*land-.039*punch-.074*evade)*ride,
      (.047+.046*carving-.045*counter)*ride
    );
    pivot.rotation.set((.028*carving+.052*speed+.105*evade-.075*arc)*ride,
      Math.PI/2+ride*(1.24*shoulder-.2*counter+.12*carveKick+.062*carving),lean*ride,'ZXY');
    root.updateWorldMatrix(true,true);
    inverse.copy(turntable.matrixWorld).invert();
    const glide = clip==='Idle_Fight' ? .18+.075*bob+.82*Math.abs(speed)+trick : 0;
    const target = Math.min(1,Math.max(glide,brace,flare,.56*wind,.68*brake,.44*carveKick));
    open = fresh ? target : damp(open,target,target>0 ? 13 : 46,dt);
    for (const arm of arms) arm.balance(inverse,Math.max(open,brace)*ride,.25*Math.sin(angle),brace,flare);

    // Release just the striking foot. The support leg stays planted through the kick.
    const kick = f.attack && /Kick/.test(clip);
    const free = kick ? smoothstep(phase,.03,.32)*(1-smoothstep(phase,.73,1)) : 0;
    left.solve(board,inverse,ride*(clip==='Front_Kick' ? 1 : 1-free));
    right.solve(board,inverse,ride*(clip==='Front_Kick' ? 1-free : 1));
  }

  return {restore,update,dispose(){
    wheel.dispose();
    wheelShadow.material.dispose();
  }};
}
