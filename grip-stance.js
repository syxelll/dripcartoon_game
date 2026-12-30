import {MathUtils, Matrix4, Quaternion, Vector3} from './vendor/three.module.js';

const {smoothstep,lerp}=MathUtils;
const pulse=(t,a,b,c)=>smoothstep(t,a,b)-smoothstep(t,b,c);

// Horizontal hip travel and knee compression in metres. Only the free
// reach varies with range. Once caught, the pair has a shared spacing.
function reachShift({t,gap=1},shift) {
  const drive=pulse(t,.045,.18,.39);
  const reach=smoothstep(gap,.55,1);
  shift.set((.075+.105*reach)*drive-.033*pulse(t,0,.048,.105),
    -.055*pulse(t,0,.08,.28)-.072*pulse(t,.105,.225,.445),0);
}

function weightShift(grip,shift) {
  const {kind,t,victim,second,weight,entry}=grip;
  const x=victim ? -.021 : .064;
  const y=victim ? -.042 : -.054;
  shift.set(x,y,0);
  if (kind==='miss') reachShift(grip,shift);
  else if (kind==='hold') {
    const tug=pulse(t,.08,.205,.41)-.56*pulse(t,.49,.69,.89);
    shift.x+=(victim ? .065 : -.056)*tug;
    shift.y-=.03*tug;
    if (entry && t<.125) {
      const dx=shift.x,dy=shift.y;
      reachShift(entry,shift);
      const mix=smoothstep(t,0,.125);
      shift.x=lerp(shift.x,dx,mix);
      shift.y=lerp(shift.y,dy,mix);
    }
  } else if (kind==='hook') {
    const load=pulse(t,0,.11,.21), hit=pulse(t,.11,.22,.43);
    shift.x+=victim ? -.06*hit : -.046*load+.06*hit;
    shift.y-=victim ? .046*hit : (second ? .084 : .048)*load;
  } else if (kind==='break') {
    shift.x+=(victim ? .061 : -.093)*pulse(t,0,.112,.23);
  } else if (kind==='lift' || kind==='reverse') {
    const lift=kind==='lift';
    const load=pulse(t,0,lift ? .26 : .155,lift ? .56 : .39);
    const top=pulse(t,lift ? .28 : .16,lift ? .74 : .53,lift ? 1.17 : .78);
    const land=pulse(t,lift ? .99 : .55,lift ? 1.28 : .81,lift ? 1.61 : 1.14);
    shift.x+=.043*load-.09*top+(lift ? .086 : -.14)*land;
    shift.y+=-.132*load+.052*top-.092*land;
  } else if (kind==='sweep') {
    shift.x+=.104*pulse(t,.16,.46,.9);
    shift.y-=.05*pulse(t,.32,.61,.90);
  }
  shift.multiplyScalar(weight);
}

// Move the pelvis through a throw without sliding the shoes. On these ARP
// exports the twist and stretch controls are separate siblings. Solve both
// to the same knee, then countertranslate the independent ankle control.
export function createGripStance(root,mesh) {
  const legs=['l','r'].map(side=>['thigh_twist','thigh_stretch','leg_stretch','foot'].map(name=>({
    bone:mesh.getObjectByName(name+side),saved:new Matrix4()
  })));
  const inverse=new Matrix4(), local=new Matrix4(), turn=new Matrix4();
  const hip=new Vector3(), knee=new Vector3(), ankle=new Vector3(), goal=new Vector3();
  const axis=new Vector3(), pole=new Vector3(), a=new Vector3(), b=new Vector3();
  const shift=new Vector3(), position=new Vector3(), rotation=new Quaternion();
  let active=false;
  function restore() {
    if (!active) return;
    mesh.position.copy(position);
    for (const leg of legs) for (const {bone,saved} of leg)
      saved.decompose(bone.position,bone.quaternion,bone.scale);
    active=false;
  }
  function move({bone,saved}) {
    saved.copy(bone.matrix);
    local.multiplyMatrices(inverse,bone.parent.matrixWorld).invert()
      .multiply(turn).multiply(inverse).multiply(bone.matrixWorld);
    local.decompose(bone.position,bone.quaternion,bone.scale);
  }
  function segment(from,to,start,end) {
    rotation.setFromUnitVectors(a.subVectors(to,from).normalize(),b.subVectors(end,start).normalize());
    turn.makeRotationFromQuaternion(rotation);
    turn.setPosition(a.copy(from).applyQuaternion(rotation).negate().add(start));
  }
  function update(grip) {
    if (!grip?.weight || grip.grounded===false) return;
    weightShift(grip,shift);
    if (shift.lengthSq()<1e-10) return;
    root.updateWorldMatrix(true,true);
    inverse.copy(root.matrixWorld).invert();
    position.copy(mesh.position);
    active=true;
    for (const [i,leg] of legs.entries()) {
      hip.setFromMatrixPosition(leg[0].bone.matrixWorld).applyMatrix4(inverse);
      knee.setFromMatrixPosition(leg[2].bone.matrixWorld).applyMatrix4(inverse);
      ankle.setFromMatrixPosition(leg[3].bone.matrixWorld).applyMatrix4(inverse);
      const thigh=hip.distanceTo(knee), shin=knee.distanceTo(ankle);
      axis.subVectors(ankle,hip).normalize();
      pole.subVectors(knee,hip);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      pole.lerp(a.set(1,0,i ? .42 : -.32),smoothstep(-shift.y,0,.15));
      goal.subVectors(ankle,shift);
      axis.subVectors(goal,hip);
      const length=axis.length();
      axis.normalize();
      const along=(thigh*thigh-shin*shin+length*length)/(2*length);
      pole.addScaledVector(axis,-pole.dot(axis)).setLength(Math.sqrt(Math.max(0,thigh*thigh-along*along)));
      pole.add(hip).addScaledVector(axis,along);
      segment(hip,knee,hip,pole);
      move(leg[0]);
      move(leg[1]);
      segment(knee,ankle,pole,goal);
      move(leg[2]);
      turn.makeTranslation(-shift.x,-shift.y,0);
      move(leg[3]);
    }
    // The exported mesh faces +Z, its parent faces down the fight line.
    mesh.position.z+=shift.x;
    mesh.position.y+=shift.y;
    root.updateMatrixWorld(true);
  }
  return {update,restore};
}
