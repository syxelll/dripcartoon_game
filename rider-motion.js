import {createArm} from './arm-pose.js';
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
  const arms = [-1,1].map(side=>({side,...createArm(mesh,side)}));
  const upper=new Vector3(), lower=new Vector3(), goal=new Vector3();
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
    // Load the pedals before the wheel clears the floor. The shoulders
    // arrive first in a body check, the tyre first in a wheel strike.
    const scoop = type==='wheel' ? pulse(t,0,.06,.073,.165) : 0;
    trick = type==='wheel' ? pulse(t,.072,.19,.252,.472) : damp(trick,0,21,dt);
    const pull = type==='shoulder' ? pulse(t,0,.055,.064,.148) : 0;
    const shoulder = type==='shoulder' ? pulse(t,.062,.17,.23,.416) : 0;
    const brace = type==='shoulder' ? pulse(t,0,.11,.265,.44) : 0;
    const dodge = f.dodgeTime>0 ? 1-f.dodgeTime/(f.dodgeDuration || .46) : 0;
    const evade = pulse(dodge,0,.29,.45,.83);
    const brake = pulse(dodge,.35,.68,.73,1);
    const spinKick = type==='spinKick';
    const turbo = type==='super';
    const twist = spinKick || turbo;
    const wind = twist ? pulse(t,0,.09,turbo ? .139 : .104,.235) : 0;
    const tuck = turbo ? pulse(t,0,.135,.29,.444) : spinKick ? pulse(t,0,.098,.21,.343) : 0;
    const thrust = turbo ? pulse(t,.318,.48,.64,.912) : 0;
    const flight = turbo ? clamp((t-.155)/.765,0,1) : 0;
    const arc = 4*flight*(1-flight);
    const land = turbo ? pulse(t,.826,.949,.96,1.115)
      : type==='wheel' ? pulse(t,.369,.482,.49,.615)
      : spinKick ? pulse(t,.54,.625,.635,.735) : 0;
    const flare = turbo ? pulse(t,.297,.449,.716,1) : spinKick ? pulse(t,.214,.359,.47,.67) : 0;
    if (twist) {
      // The original front kick travels slightly across the screen plane.
      // Carry it just past 360 degrees so the heel hits straight ahead.
      const turn = turbo ? smoothstep(t,.146,.48) : smoothstep(t,.105,.393);
      const carry = turbo ? pulse(t,.48,.64,.65,.82) : pulse(t,.39,.511,.532,.679);
      // Pull the pedals back underneath the hips on a second, tucked
      // revolution after the turbo hit, finishing as the wheel lands.
      const exit = turbo ? smoothstep(t,.689,.937) : 0;
      yaw = TAU*(turn+exit) - .53*wind + (spinKick ? .19 : .092)*flare + .14*carry;
      yaw -= TAU*Math.round(yaw/TAU);
    } else yaw = damp(yaw,0,29,dt);
    turntable.rotation.y = yaw*ride;
    const punch = type==='punch' && !f.attack.finisher ? pulse(phase,0,.33,.51,.91) : 0;
    const counter = clip==='Cross' ? -punch : punch;
    const carveKick = clip==='Low_Kick' ? pulse(phase,.06,.37,.53,.88) : 0;
    const carving = Math.sin(angle*.57);
    const offset = f.throwPose ? -f.throwPose.offsetX*f.facing/unit : 0;
    const receiver = f.throwPose?.receiver;
    // Lay the wheel on its side, upstage, during a throw or knockdown.
    const slide = .08 + .45*trick - speed*.068 + .024*Math.sin(angle)
      + .515*thrust + .148*shoulder + .074*punch - .097*brake + .045*evade;
    const x = slide*ride + (offset-.62)*parked;
    const z = .035*ride-.58*parked;
    // Let the wheel follow the takeoff of the uppercut and rising kick.
    const rise = f.attack?.finisher ? .29*pulse(phase,.48,.7,.81,1)
      : clip === 'Front_Kick' ? .14*pulse(phase,.24,.5,.61,.88) : 0;
    const lift = .33*trick + rise + .36*arc + .27*thrust + .078*brake;
    board.position.set(x,lift + parked*.25 - parked*root.position.y/root.scale.y,receiver ? -z : z);
    board.rotation.set((.075*carving+.115*brake+.115*arc-.105*counter)*ride + parked*1.41,
      -.58+.3*Math.abs(speed)+parked*.65+(receiver?Math.PI:0)
        + .275*thrust + .33*shoulder + .235*trick - .34*brake + .21*counter - .18*carveKick,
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
    const lean = .151*trick-.205*speed-.025-.401*shoulder+.22*evade-.19*brake
      + .326*thrust-.123*wind-.133*punch+.092*carveKick+.024*bob
      - .186*scoop+.123*pull-.104*land;
    pivot.position.set(
      (-.058*speed-.012*trick+.036*shoulder+.226*thrust+.094*evade-.085*brake)*ride,
      (.035+duck+.023*bob+.064*trick-.08*airborne-.092*shoulder-.06*Math.abs(speed)
        + .32*arc-.169*wind-.139*land-.039*punch-.074*evade-.135*scoop-.083*pull)*ride,
      (.047+.046*carving-.045*counter-.105*shoulder)*ride
    );
    pivot.rotation.set((.028*carving+.052*speed+.105*evade-.075*arc)*ride,
      Math.PI/2+ride*(1.32*shoulder-.33*pull-.2*counter+.12*carveKick+.062*carving),lean*ride,'ZXY');
    root.updateWorldMatrix(true,true);
    inverse.copy(turntable.matrixWorld).invert();
    const glide = clip==='Idle_Fight' ? .18+.075*bob+.82*Math.abs(speed)+trick : 0;
    const target = Math.min(1,Math.max(glide,brace,flare,.56*wind,.68*brake,.44*carveKick));
    open = fresh ? target : damp(open,target,target>0 ? 13 : 46,dt);
    const guard = turbo ? Math.max(tuck,pulse(t,.672,.793,.87,1.08)) : tuck+scoop+pull;
    const spread = Math.max(flare,trick);
    for (const {side,pose} of arms) {
      // The leading elbow folds in for the shoulder check.
      const sway = .25*Math.sin(angle)*side;
      upper.set(-side,-.41+sway+.43*spread,side*(.62+.22*spread));
      lower.set(-side,-.55+sway+(.71-.54*side)*spread,.36+side*.4*spread);
      if (thrust) {
        upper.lerp(goal.set(-side,.78*side,.61*side),thrust);
        lower.lerp(goal.set(-side,side>0 ? .98 : -.36,.43*side),thrust);
      }
      if (brace) {
        upper.lerp(side>0 ? goal.set(1,-.38,.11) : goal.set(-.56,-.88,-.43),brace);
        lower.lerp(side>0 ? goal.set(-.74,.47,-.28) : goal.set(.71,.74,.15),brace);
      }
      if (guard) {
        upper.lerp(goal.set(-.36-.21*side,-.93,.48*side),guard);
        lower.lerp(goal.set(.69,.86,-.36*side),guard);
      }
      pose(inverse,Math.max(open,brace,guard,flare,trick)*ride,upper,lower);
    }

    // Release just the striking foot. The support leg stays planted through the kick.
    const kick = f.attack && /Kick/.test(clip);
    const free = spinKick ? pulse(t,.117,.235,.548,.657)
      : kick ? pulse(phase,.03,.32,.73,1) : 0;
    left.solve(board,inverse,ride*(clip==='Front_Kick' ? 1 : 1-free));
    right.solve(board,inverse,ride*(clip==='Front_Kick' ? 1-free : 1));
  }

  return {restore,update,dispose(){
    wheel.dispose();
    wheelShadow.material.dispose();
  }};
}
