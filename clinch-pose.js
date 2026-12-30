import {MathUtils, Matrix4, Vector3} from './vendor/three.module.js';
import {createArm} from './arm-pose.js';

// Keys in the unmirrored fighter frame. Time in seconds, torso pitch and
// twist, neck pitch, shoulder rise, then left and right wrist goals in metres.
// The lead hand keeps hold of the collar while the other arm loads the hook.
const hold = [0, -.10,.48,-.11,0,  .43,1.31,-.12,  .30,1.06,.12];
const caught = [0, -.44,.54,-.02,-.025,  .30,1.15,-.16,  .26,1.135,.145];
const high = [.68, .06,.98,.22,.076,  .09,1.71,-.22,  -.22,1.71,.14];
const motion = {
  // Lead high, slip the other hand under the elbow, then scoop and
  // recover. A real catch branches out of this same reach on contact.
  miss: [
    [0,    0,0,0,0,                  .27,1.22,-.15,  .19,1.21,.16],
    [.055, .045,.28,-.075,-.04,      .39,1.28,-.24,  .01,1.08,.27],
    [.114,-.28,.68,.095,-.046,       .73,1.42,-.16,  .36,1.02,.29],
    [.165,-.47,.85,.155,-.075,       .90,1.49,-.13,  .54,.88,.25],
    [.221,-.52,1.06,.15,-.085,       .87,1.18,-.045, .68,1.01,.135],
    [.29, -.36,.81,.065,-.076,       .63,1.04,-.085, .54,1.09,.075],
    [.388, .025,.32,-.17,-.036,      .27,1.19,-.22,  .14,1.14,.28],
    [.48,...hold.slice(1)]
  ],
  hook: [
    hold,
    [.087, .04,-.29,-.25,-.01,  .39,1.30,-.12,  -.31,1.13,.31],
    [.13,  -.07,.13,-.13,-.04,  .36,1.29,-.13,  -.03,.96,.41],
    [.205, -.245,1.68,.02,-.02, .34,1.26,-.15,   .52,1.08,.07],
    [.237, -.13,1.72,-.06,-.01, .32,1.23,-.14,   .48,1.07,.08],
    [.34,  -.09,.78,-.12,-.01,  .39,1.26,-.15,   .16,.99,.21],
    [.43,...hold.slice(1)]
  ],
  // Change the anchor hand for the second shot. Dip into the ribs, then
  // unwind the front shoulder as the other hand holds the opposite lapel.
  shovel: [
    hold,
    [.11, -.44,1.17,.15,-.06,   .02,.99,-.39,  .39,1.26,.10],
    [.16, -.57,.74,.15,-.064,   .23,.91,-.32,  .39,1.29,.09],
    [.205,-.55,-.15,.16,-.02,   .50,1.09,-.08, .34,1.22,.13],
    [.242,-.40,-.23,.11,.02,    .52,1.17,-.05, .35,1.24,.12],
    [.34, -.29,.19,.09,.01,     .19,1.14,-.20, .39,1.25,.08],
    [.43,...hold.slice(1)]
  ],
  hit: [
    caught,
    [.17,  -.41,.48,.05,-.02,  .30,1.17,-.15,  .24,1.15,.095],
    [.21,  -.45,.32,-.1,-.03,  .24,1.24,-.14,  .23,1.19,.15],
    [.272, -.77,.12,-.2,-.05,  .19,1.13,-.17,  .12,1.16,.14],
    [.43,...caught.slice(1)]
  ],
  break: [
    hold,
    [.065,-.16,.31,-.05,-.03, .41,1.32,-.22, .30,1.18,.19],
    [.13,  .22,.07,.15,.02,   .32,1.51,-.37, .08,1.44,.36],
    [.23,  .10,.34,-.03,0,    .23,1.28,-.24, .12,1.24,.24]
  ],
  escape: [
    caught,
    [.054,-.51,.79,.07,-.04, .35,1.27,-.11, .26,1.26,.09],
    [.103,-.24,1.24,.07,0,   .49,1.31,-.14, .50,1.35,.10],
    [.156, .04,.72,.10,.01,  .46,1.35,-.18, .42,1.33,.16],
    [.23, -.09,.41,-.09,0,   .26,1.28,-.16, .19,1.26,.11]
  ],
  lift: [
    hold,
    [.27, -.96,.78,.30,-.06,  .38,.92,-.20,   .35,.90,.18],
    [.48, -.47,.88,.32,.00,   .40,1.40,-.21,  .33,1.31,.18],
    high,
    [.79, .02,.93,.22,.054,   .08,1.68,-.22, -.23,1.68,.14],
    [.92, .14,1.04,.23,.08,  -.02,1.73,-.19, -.29,1.73,.10],
    [1.08,-.46,.93,.13,.025,  .44,1.44,-.20,  .39,1.40,.13],
    [1.26,-1.11,.8,.03,-.05,  .52,.69,-.19,   .49,.62,.11],
    [1.35,-.98,.7,.08,-.05,   .48,.63,-.23,   .40,.69,.18],
    [1.61,...hold.slice(1)]
  ],
  reverse: [
    hold,
    [.16, -.62,1.27,.13,-.04,   .32,1.07,-.19,   .42,1.09,.04],
    [.34, -.31,1.54,.16,0,      .26,1.52,-.20,   .33,1.46,.03],
    [.51,  .39,1.23,.06,.03,   -.18,1.69,-.17,  -.31,1.65,.16],
    [.65,  .79,.63,.09,0,      -.69,1.31,-.29,  -.64,1.33,.11],
    [.80,  .60,.26,-.13,0,     -.70,.98,-.30,   -.73,.92,.21],
    [.95,  .23,.19,-.12,0,     -.12,.85,-.35,   -.26,.84,.27],
    [1.14,...hold.slice(1)]
  ],
  sweep: [
    hold,
    [.16, -.10,.07,.05,0,  .28,1.29,-.15,  .02,1.20,.17],
    [.39, -.47,1.32,.06,0, .45,1.24,-.19,  .51,1.27,.10],
    [.58, -.82,1.17,.09,-.02, .47,.88,-.19, .53,.89,.16],
    [.90,...hold.slice(1)]
  ]
};

function sample(out,{kind,t,victim,second,gap}) {
  if (kind==='hold') {
    out.set(victim ? caught : hold);
    // Take up the slack in the collar, then let the defender brace and
    // pull back. Both hands follow the opponent's chest in opposing frames.
    const pulse=(a,b,c)=>MathUtils.smoothstep(t,a,b)-MathUtils.smoothstep(t,b,c);
    const tug=pulse(.075,.19,.38)-.65*pulse(.51,.68,.86);
    const sway=Math.sin(t*6.4);
    out[1] += (victim ? -1 : 1)*(.13*tug-.034*sway);
    out[2] += (victim ? -.12 : .12)*tug;
    out[3] += (victim ? .09 : -.08)*tug;
    out[4] += .012*sway-.035*tug;
    out[5] += (victim ? .08 : -.08)*tug;
    out[8] += (victim ? .06 : -.06)*tug;
    out[6] += .014*sway-.045*tug;
    out[9] -= .035*tug;
    return;
  }
  const action = victim ? (kind==='hook' ? 'hit' : 'escape') : second ? 'shovel' : kind;
  const keys = motion[action];
  let i=1;
  while(i<keys.length-1 && keys[i][0]<t)i++;
  const a=keys[i-1], b=keys[i], u=MathUtils.smoothstep(t,a[0],b[0]);
  for(let j=1;j<a.length;j++)out[j]=a[j]+u*(b[j]-a[j]);
  if (kind==='miss') {
    // Fold the elbow in close. The outside hand should not pass through
    // the collar when the two fighters are already chest to chest.
    const tuck=1-MathUtils.smoothstep(gap ?? 1,.54,1);
    const reach=MathUtils.smoothstep(t,.055,.114)-MathUtils.smoothstep(t,.22,.38);
    out[5]-=.29*tuck*reach;
    out[8]-=.22*tuck*reach;
    out[1]+=.14*tuck*reach;
  }
}

// Aim the two links independently through Auto Rig Pro's twist/stretch
// controls. Unreachable targets extend the elbow without lengthening bones.
function makeReach(mesh,side) {
  const arm=createArm(mesh,side);
  const suffix=side<0 ? 'l' : 'r';
  const joints=['arm_twist','forearm','hand'].map(name=>mesh.getObjectByName(name+suffix));
  const [shoulder,elbow,wrist]=joints.map(()=>new Vector3());
  const axis=new Vector3(), pole=new Vector3(), upper=new Vector3(), lower=new Vector3();
  return {
    restore:arm.restore,
    apply(inverse,weight,frame) {
      shoulder.setFromMatrixPosition(joints[0].matrixWorld).applyMatrix4(inverse);
      elbow.setFromMatrixPosition(joints[1].matrixWorld).applyMatrix4(inverse);
      wrist.setFromMatrixPosition(joints[2].matrixWorld).applyMatrix4(inverse);
      const a=shoulder.distanceTo(elbow), b=elbow.distanceTo(wrist);
      axis.fromArray(frame,side<0 ? 5 : 8).sub(shoulder);
      const length=MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.002);
      axis.normalize();
      pole.set(-.34,-.68,.95*side);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      const along=(a*a-b*b+length*length)/(2*length);
      upper.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      lower.copy(axis).multiplyScalar(length).sub(upper);
      arm.pose(inverse,weight,upper,lower);
    }
  };
}

export function createClinchPose(root,mesh) {
  const arms=[makeReach(mesh,-1),makeReach(mesh,1)];
  const hip=mesh.getObjectByName('c_root_masterx');
  // The head, forearms and sleeve controls are siblings of the spine in
  // these rigs. Give them the same hip pivot before solving the elbows.
  const body=['c_spine_01x','arm_stretchl','arm_stretchr','head_scale_fixx',
    'forearml','forearmr','forearm_stretchl','forearm_stretchr'].map(name=>({
    node:mesh.getObjectByName(name),saved:new Matrix4()
  }));
  const frame=new Float32Array(hold.length), entering=new Float32Array(hold.length);
  const inverse=new Matrix4(), torso=new Matrix4(), neck=new Matrix4(), local=new Matrix4();
  const hinge=new Vector3(), delta=new Vector3();
  let modified=false;
  function restore() {
    if(!modified)return;
    for(const arm of arms)arm.restore();
    for(const {node,saved} of body)saved.decompose(node.position,node.quaternion,node.scale);
    modified=false;
  }

  function update(grip) {
    if(!grip || !grip.weight || (grip.victim && !['hold','hook','break'].includes(grip.kind)))return;
    const w=grip.weight;
    sample(frame,grip);
    if (grip.entry && grip.t<.125) {
      sample(entering,grip.entry);
      const blend=MathUtils.smoothstep(grip.t,0,.125);
      for (let i=1;i<frame.length;i++) frame[i]=MathUtils.lerp(entering[i],frame[i],blend);
    }
    root.updateWorldMatrix(true,true);
    inverse.copy(root.matrixWorld).invert();
    hinge.setFromMatrixPosition(hip.matrixWorld).applyMatrix4(inverse);
    torso.makeRotationZ(w*frame[1]).multiply(local.makeRotationY(w*frame[2]));
    delta.copy(hinge).applyMatrix4(torso).negate().add(hinge);
    delta.y+=w*frame[4];
    torso.setPosition(delta);
    modified=true;
    for(const {node,saved} of body) {
      saved.copy(node.matrix);
      let transform=torso;
      if(node.name==='head_scale_fixx') {
        // Keep the eyes on the opponent as the punching shoulder turns in.
        hinge.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse);
        neck.makeRotationY(-w*frame[2]*.88).multiply(local.makeRotationZ(w*frame[3]));
        neck.setPosition(delta.copy(hinge).applyMatrix4(neck).negate().add(hinge)).premultiply(torso);
        transform=neck;
      }
      local.multiplyMatrices(inverse,node.parent.matrixWorld).invert()
        .multiply(transform).multiply(inverse).multiply(node.matrixWorld);
      local.decompose(node.position,node.quaternion,node.scale);
    }
    root.updateMatrixWorld(true);
    // Catch with the lead hand before the rear hand closes on the shirt.
    const reach=grip.kind==='hold' && !grip.victim && grip.t>0;
    arms[0].apply(inverse,reach ? w*(2-w) : w,frame);
    arms[1].apply(inverse,reach ? w*w : w,frame);
  }
  return {update,restore};
}
