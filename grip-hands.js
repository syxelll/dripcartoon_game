import {MathUtils, Matrix4, Quaternion, Vector3} from './vendor/three.module.js';

const {smoothstep:ease,lerp} = MathUtils;
const xAxis = new Vector3(1,0,0), zAxis = new Vector3(0,0,1);
const names = ['index','middle','ring','pinky','thumb'];

// Flexion of the knuckle, middle and last joint, in radians. A shirt grip
// leaves room between fingertips and palm. A punch uses the clip's fist.
const reach = [[.025,.11,.08],[.06,.14,.12],[.10,.19,.15],[.16,.24,.17],[0,.10,.08]];
const grasp = [[.20,.60,.37],[.36,.79,.49],[.49,.89,.58],[.59,.94,.62],[.035,.39,.39]];
const fan = [.12,.025,-.055,-.15,.095];

function handRig(mesh,side) {
  const suffix=side<0?'l':'r';
  const joint=name=>({bone:mesh.getObjectByName(name+suffix),saved:new Quaternion()});
  const wrist=joint('hand');
  const fingers=names.map(name=>[1,2,3].map(n=>joint('c_'+name+n)));
  return {side,wrist,fingers,joints:[wrist,...fingers.flat()]};
}

// These ARP controls flex around local X on both supplied rigs, with the
// thumb mirrored. Drive them from the combat clock so hit stop, slow frames
// and playback all give the same pose without accumulating rotations.
export function createGripHands(root,mesh) {
  const hands=[handRig(mesh,-1),handRig(mesh,1)];
  const inverse=new Matrix4(), matrix=new Matrix4(), basis=new Matrix4();
  const aim=new Quaternion(), offset=new Quaternion();
  const x=new Vector3(), y=new Vector3(), z=new Vector3(), goal=new Vector3();
  let active=false;

  function restore() {
    if (!active) return;
    for (const hand of hands) {
      for (const {bone,saved} of hand.joints) bone.quaternion.copy(saved);
    }
    active=false;
  }

  function pose({side,wrist,fingers},grip) {
    const {kind,t,victim,second,entry,regrip,retain}=grip;
    const lead=side<0;
    let weight=grip.weight;
    let curl=victim ? .28 : 1;
    let support=0, push=0, orient=1, tumble=0;
    if (kind==='miss') {
      // Fingers unfold ahead of the elbow, then scoop at empty air.
      weight=ease(t,lead ? 0 : .018,lead ? .063 : .084)*(1-ease(t,.32,.48));
      curl=.58*ease(t,.185,.315);
    } else if (kind==='hold' && !retain && !regrip) {
      const catchTime=entry ? (lead ? 0 : .038) : (lead ? .082 : .14);
      curl*=ease(t,catchTime,catchTime+.09);
    } else if (kind==='hook' && !victim && lead===!!second) {
      // The anchoring hand stays on the collar through the body shot.
      weight*=1-ease(t,0,.105)+ease(t,.29,.43);
    } else if (kind==='break') {
      push=victim ? ease(t,0,.080) : 0;
      curl*=1-ease(t,0,.075);
    } else if (kind==='throw' || (victim && kind!=='hook' && kind!=='hold')) {
      orient=1-ease(t,0,.15);
      if (victim) tumble=ease(t,.10,.39);
      else curl=1-ease(t,.51,.69);
    } else if (kind==='lift' || kind==='reverse' || kind==='sweep') {
      const lift=kind==='lift';
      // The rear throw rolls over both shoulders. Let the released wrists
      // follow their forearms instead of aiming through the back of the rig.
      if (kind==='reverse') orient=1-ease(t,.49,.64);
      const release=lift ? 1 : kind==='reverse' ? .56 : .33;
      if (lift || kind==='reverse') {
        support=ease(t,.11,lift ? .56 : .39)*(1-ease(t,release,release+.19));
      }
      curl=(1-.77*support)*(1-ease(t,release,release+.10));
    }
    if (!weight) return;

    // Y runs from the wrist to the knuckles. The inside of the palm is -Z.
    // Follow the forearm, then cup the hands up under a lifted opponent.
    const bone=wrist.bone;
    matrix.multiplyMatrices(inverse,bone.parent.matrixWorld);
    y.setFromMatrixPosition(matrix).negate().add(goal.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse)).normalize();
    y.z*=.38;
    y.y+=.16;
    y.lerp(goal.set(.45,.40,-.83*side),support*.85);
    y.lerp(goal.set(.30,1,-.10*side),push);
    y.normalize();
    z.set(-.15,-.12,side).lerp(goal.set(0,-1,.16*side),support);
    z.lerp(goal.set(-1,0,.1*side),push);
    x.crossVectors(y,z).normalize();
    z.crossVectors(x,y).normalize();
    basis.makeBasis(x,y,z);
    matrix.invert().multiply(basis);
    aim.setFromRotationMatrix(basis.extractRotation(matrix));
    bone.quaternion.slerp(aim,weight*orient);

    // During the tumble follow the forearm with a relaxed bend. The
    // authored closed-fist wrist can fold back sharply at the landing.
    if (tumble) bone.quaternion.slerp(aim.setFromAxisAngle(xAxis,-.17),weight*tumble);

    for (let i=0;i<fingers.length;i++) {
      for (let k=0;k<3;k++) {
        const angle=lerp(reach[i][k],grasp[i][k],curl);
        aim.setFromAxisAngle(xAxis,-angle);
        if (!k) aim.premultiply(offset.setFromAxisAngle(zAxis,side*fan[i]*(1-.58*curl)));
        fingers[i][k].bone.quaternion.slerp(aim,weight);
      }
    }
  }

  function update(grip) {
    if (!grip || !(grip.weight>0)) return;
    root.updateWorldMatrix(true,false);
    inverse.copy(root.matrixWorld).invert();
    active=true;
    for(const hand of hands) {
      for(const {bone,saved} of hand.joints) saved.copy(bone.quaternion);
      hand.wrist.bone.updateWorldMatrix(true,false);
      pose(hand,grip);
    }
  }
  return {update,restore};
}
