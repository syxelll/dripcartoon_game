import {Vector3, Quaternion, Matrix4} from './vendor/three.module.js';

// The forearm controls on this rig are siblings of the upper arm. Aim each
// segment in fighter space and move the forearm to the rotated elbow.
export function createArm(mesh,side) {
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
    pose(inverse,amount,upper,lower) {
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
      direction.copy(upper);
      rotate(0,a,b,a);
      elbow.copy(b).applyMatrix4(turn);
      direction.copy(lower);
      rotate(2,b,c,elbow);
    }
  };
}
const identity = new Quaternion();
