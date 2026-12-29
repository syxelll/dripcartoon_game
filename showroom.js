import * as T from './vendor/three.module.js';
import {loadCharacters} from './character.js?v=motion1';

// The dressing room uses the current arena and renderer. Its stand-in owns
// a separate skeleton so previewing an item never changes a combatant.
export function createShowroom(scene, stageX, targetArea) {
  const stand=new T.Group();
  stand.position.set(stageX,.015,0);
  scene.add(stand);
  const fill=new T.PointLight(0xa7dfff,4,5);
  fill.position.set(-1.8,2.1,1.6);
  stand.add(fill);
  const cam=new T.PerspectiveCamera(40,1,.05,160);
  const pose={hp:100, x:600, y:0, facing:1, speed:0, jumpPhase:'ground', preview:true};
  let model, revision=0, yaw=-.58, drag;
  function rotate(delta) {
    yaw+=delta;
    targetArea.setAttribute('aria-valuenow',Math.round(((yaw+.58)*180/Math.PI%360+360)%360));
  }
  targetArea.onpointerdown = e=>{
    if (!e.isPrimary || e.button!==0) return;
    targetArea.setPointerCapture(e.pointerId);
    drag=e.clientX;
  };
  targetArea.onpointermove = e=>{
    if (drag==null || !targetArea.hasPointerCapture(e.pointerId)) return;
    rotate((e.clientX-drag)*6/targetArea.clientWidth);
    drag=e.clientX;
  };
  targetArea.onlostpointercapture=()=>{drag=null;};
  targetArea.onkeydown=e=>{
    if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault();
      rotate(e.key==='ArrowLeft' ? -Math.PI/8 : Math.PI/8);
    }
  };
  async function show(id,outfit) {
    const ticket=++revision;
    if (model?.id!==id) {
      const [next]=await loadCharacters(stand,[id]);
      if (ticket!==revision) {
        next.root.removeFromParent();
        next.dispose();
        return;
      }
      model?.root.removeFromParent();
      model?.dispose();
      model=next;
      pose.id=id;
      pose.rider=id==='rider';
      yaw=id==='rider' ? -.72 : -.58;
      rotate(0);
    }
    model.setOutfit(outfit);
  }
  function frame(w,h,dt,z) {
    stand.position.z=z;
    if (model) {
      model.update(pose,dt,0);
      model.root.rotation.y=yaw;
    }
    // Frame the rig in the space left by the responsive UI, including
    // very narrow phones. Keep the city horizon level when rotating.
    const box=targetArea.getBoundingClientRect();
    const extent=Math.max(model?.id==='rider' ? 2.28 : 2.05,1.56*box.height/Math.max(1,box.width));
    const distance=3.6;
    cam.position.set(stageX,1.19,z+distance);
    cam.lookAt(stageX,.91,z);
    cam.aspect=w/h;
    cam.fov=2*Math.atan(extent*h/(2*distance*Math.max(1,box.height)))*180/Math.PI;
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8]=1-(2*box.x+box.width)/w;
    cam.projectionMatrix.elements[9]=(2*box.y+box.height)/h-1;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    return cam;
  }
  return {show,frame,stand,rotate};
}
