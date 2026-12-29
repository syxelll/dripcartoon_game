import {MathUtils, Matrix4, Quaternion, Vector3} from './vendor/three.module.js';
import {attackStats} from './combo.js?v=store1';

const {smoothstep, clamp, lerp} = MathUtils;

// Normalized frames in the supplied Blender actions. Each row describes
// the anticipation, first contact and follow-through, independent of clip FPS.
const beats = {
  Jab:          [.15, .41, .545],
  Cross:        [.19, .37, .49],
  Uppercut:     [.44, .63, .755],
  Front_Kick:   [.28, .48, .625],
  Low_Kick:     [.14, .32, .705],
  SitDown_Kick: [.19, .40, .65],
  Jump_Kick:    [.29, .48, .72]
};
const actionName = name => name.replace(/^Shared_/, '');

export function strikePhase(attack, name) {
  const {time:t, duration, contact} = attack;
  if (attack.type==='spinKick') {
    return .28*smoothstep(t,0,.26)+.22*smoothstep(t,.26,.39)
      +.09*smoothstep(t,.39,.49)+.41*smoothstep(t,.49,duration);
  }
  const frames = beats[actionName(name)];
  if (!frames) return clamp(t/duration,0,1);
  const {active,end} = attackStats(attack);
  const [chamber,extend,through] = frames;
  const start = attack.chained && !attack.finisher ? .12 : 0;
  const load = active*(attack.type==='super' ? .74 : attack.finisher ? .68 : .54);
  if (t<load) return lerp(start,chamber,smoothstep(t,0,load));
  if (t<active) return lerp(chamber,extend,smoothstep(t,load,active));
  const sweep = time => lerp(extend,through,clamp((time-active)/(end-active),0,1));
  // On block, recoil from the actual pose, including a late contact.
  // Never rewind a limb to the start of the damage window.
  if (contact?.blocked && t>=contact.time) {
    const rebound=clamp((t-contact.time)/(duration-contact.time),0,1);
    return lerp(sweep(contact.time),1,1-(1-rebound)**2.3);
  }
  if (t<end) return sweep(t);
  const u = clamp((t-end)/(duration-end),0,1);
  return lerp(through,1,1-(1-u)**(contact ? 1.65 : 1.15));
}

const up = new Vector3(0,1,0), side = new Vector3(0,0,1);

// A layer over the authored clips. Work in metres relative to the fighter
// so turns, left/right mirroring and the smaller Kitay-Gorod scale agree.
export function createStrikePose(root, mesh) {
  const node = name => mesh.getObjectByName(name);
  const control = name => ({bone:node(name), saved:new Matrix4()});
  const torso = ['c_spine_01x','head_scale_fixx'].map(control);
  const spine = node('spine_01x');
  const arms = ['l','r'].map(s=>({
    upper:control('arm_stretch'+s),
    lower:[control('forearm'+s),control('forearm_stretch'+s)]
  }));
  const legs = ['l','r'].map(s=>({
    upper:[control('thigh_twist'+s),control('thigh_stretch'+s)],
    shin:control('leg_stretch'+s), boot:control('foot'+s), toe:node('toes_01'+s)
  }));
  const saved = [];
  const inverse = new Matrix4(), local = new Matrix4(), body = new Matrix4(), turn = new Matrix4();
  const pivot = new Vector3(), joint = new Vector3(), foot = new Vector3(), target = new Vector3();
  const v = new Vector3(), axis = new Vector3(), rotation = new Quaternion(), extra = new Quaternion();
  const point = (result,bone)=>result.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse);
  function restore() {
    for (const {bone,saved:matrix} of saved) matrix.decompose(bone.position,bone.quaternion,bone.scale);
    saved.length = 0;
  }
  // ARP's stretch controls do not all inherit their neighbours' transforms.
  // Read every original matrix before updating the hierarchy once at the end.
  function move(item, matrix) {
    const {bone} = item;
    item.saved.copy(bone.matrix);
    saved.push(item);
    local.multiplyMatrices(inverse,bone.parent.matrixWorld).invert();
    local.multiply(matrix).multiply(inverse).multiply(bone.matrixWorld);
    local.decompose(bone.position,bone.quaternion,bone.scale);
  }
  function around(matrix, from, to=from) {
    return matrix.setPosition(v.copy(from).applyMatrix4(matrix).negate().add(to));
  }
  function lean(pitch,yaw,chin,fold=0,right=false,lift=0) {
    point(pivot,spine);
    body.makeRotationY(yaw).premultiply(turn.makeRotationZ(pitch));
    around(body,pivot);
    move(torso[0],body);
    move(torso[1],around(turn.makeRotationZ(chin),point(joint,torso[1].bone)).premultiply(body));
    for (let i=0;i<2;i++) {
      const arm=arms[i];
      if ((!fold && !lift) || i!==Number(right)) {
        move(arm.upper,body);
        for (const item of arm.lower) move(item,body);
        continue;
      }
      // Tuck the elbow under a close straight instead of driving it through
      // the rival. The shoulder stays attached and the fist still travels up.
      around(turn.makeRotationZ(lift-fold),point(pivot,arm.upper.bone));
      point(joint,arm.lower[0].bone);
      target.copy(joint).applyMatrix4(turn);
      move(arm.upper,turn.premultiply(body));
      around(turn.makeRotationZ(lift+fold*.60),joint,target).premultiply(body);
      for (const item of arm.lower) move(item,turn);
    }
  }

  function aimKick(key,weight,close) {
    const rear = key==='Front_Kick', low = key==='Low_Kick';
    const leg = legs[rear ? 1 : 0];
    point(pivot,leg.upper[1].bone);
    point(joint,leg.shin.bone);
    point(foot,leg.boot.bone);
    // Keep the rear-leg arc. On the other kicks, bring the leg out of
    // the camera plane and point the shoe down the line of attack.
    axis.subVectors(foot,pivot).normalize();
    if (rear) target.copy(axis).setZ(.27).normalize();
    else target.set(1,low ? -.26 : key==='Jump_Kick' ? -.12 : -.30,.015).normalize();
    axis.lerp(target,weight).normalize();
    rotation.setFromUnitVectors(v.subVectors(foot,pivot).normalize(),axis);
    // A front kick at clinch distance becomes a knee strike, with the
    // shin tucked under the thigh. Keep the low kick on a flatter arc.
    const bend = weight*close;
    extra.setFromAxisAngle(side,(rear ? 1.14 : 1.38)*bend).multiply(rotation);
    around(turn.makeRotationFromQuaternion(extra),pivot);
    for (const item of leg.upper) move(item,turn);
    target.copy(joint).applyMatrix4(turn);
    extra.setFromAxisAngle(side,-(rear ? 2 : 1.03)*bend).multiply(rotation);
    around(turn.makeRotationFromQuaternion(extra),joint,target);
    move(leg.shin,turn);
    target.copy(foot).applyMatrix4(turn);
    point(axis,leg.toe).sub(foot);
    rotation.setFromAxisAngle(up,Math.atan2(axis.z,axis.x)*weight*(rear ? .22+.78*close : 1));
    rotation.premultiply(extra.setFromAxisAngle(side,(low ? -.23 : -.08)*weight+(rear ? -1.37 : .70)*bend));
    move(leg.boot,around(turn.makeRotationFromQuaternion(rotation),foot,target));
  }

  function update(f,name,distance) {
    if (f.hp<=0 || f.throwPose || f.getupTime>0) return;
    const a=f.attack, r=f.recoil;
    const key=actionName(name);
    if (!r && (!a || !beats[key] || a.type==='spinKick' || a.type==='rebound' ||
        (a.type==='super' && f.id==='slider'))) return;
    root.updateWorldMatrix(true,true);
    inverse.copy(root.matrixWorld).invert();
    if (r) {
      // The hit reaction clip blends in underneath this initial compression.
      const shock=(1-smoothstep(r.age,.025,r.guard ? .08 : .165))*(r.heavy ? 1.28 : 1);
      const pitch=r.guard ? .115 : r.mid ? -.145 : .16;
      lean(pitch*shock,(r.right ? -.12 : .12)*shock,(r.guard ? -.16 : r.mid ? -.09 : .18)*shock);
    } else {
      const {active,end}=attackStats(a), t=a.time, special=a.type==='super';
      const load=active*(special ? .74 : .55);
      const wind=smoothstep(t,0,load)-smoothstep(t,load,active);
      const release=a.contact?.blocked ? a.contact.time : end;
      const extend=smoothstep(t,active*.57,active)-smoothstep(t,release,a.duration);
      const gap=a.contact?.gap ?? distance;
      if (key.endsWith('_Kick')) {
        const close=1-smoothstep(gap,.49,key==='Front_Kick' ? 1.33 : 1.12);
        const step=key==='Low_Kick' ? .136 : key==='Jump_Kick' ? .155 : key==='SitDown_Kick' ? .065 : 0;
        if (f.id!=='rider') root.position.x+=root.scale.x*step*extend*(1-close);
        aimKick(key,extend,close);
        lean(-.115*wind+.048*extend,.14*wind-.075*extend,.06*wind-.045*extend);
      } else {
        const upper=key==='Uppercut', right=key==='Cross';
        const close=1-smoothstep(gap,.49,.89);
        const drive=special ? .15 : upper ? .10 : .045;
        const coil=special ? .26 : upper ? .16 : .072;
        const pitch=upper ? -coil*wind-drive*extend : coil*wind-drive*extend*(1-close);
        const turn=(right ? 1 : -1)*(coil*wind-.085*extend);
        const lift=(special ? .37 : right ? .10 : .27)*(1-close)*extend;
        lean(pitch,turn,-pitch*.62,upper ? 0 : 1.83*close*extend,right,upper ? 0 : lift);
      }
    }
    root.updateMatrixWorld(true);
  }
  return {restore,update};
}
