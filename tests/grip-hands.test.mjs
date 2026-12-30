import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from '../vendor/three.module.js';
import {motionRigs} from './motion-rigs.mjs';

test('Reaching, wrapping, punching and releasing articulate the actual hands on both rigs',async t=>{
  const models=await motionRigs(t,['rookie','bomzh']);
  for (const m of models) {
    for(const facing of [1,-1]) {
      const f={id:m.id,x:600,y:528,hp:100,facing,jumpPhase:'ground'};
      const bone=name=>m.mesh.getObjectByName(name);
      const point=name=>m.root.worldToLocal(bone(name).getWorldPosition(new Vector3()));
      const reach=s=>point('c_middle3'+s).distanceTo(point('hand'+s));
      const palm=s=>m.root.worldToLocal(bone('hand'+s).localToWorld(new Vector3(0,0,-1))).sub(point('hand'+s)).normalize();
      function pose(kind,time,extra={}) {
        f.throwPose={role:'block',time:.08,grip:{kind,t:time,weight:1,...extra}};
        m.update(f,.15,528);
      }
      m.update(f,.15,528);
      const idle=reach('l');
      f.grab={kind:'miss',t:.16,weight:1,gap:2};
      m.update(f,.15,528);
      const open=reach('l');
      assert.ok(open>idle+.07 && reach('r')>idle+.07);
      assert.ok(palm('l').z>.75 && palm('r').z<-.75,'palms face each other');
      const tip=point('c_index3r');
      m.update(f,0,528);
      assert.ok(point('c_index3r').distanceTo(tip)<.0001,'paused hand stays still');
      const entry=f.grab;
      f.grab=null;
      pose('hold',.055,{entry});
      assert.ok(reach('l')<reach('r'),'lead fingers close first');
      pose('hold',.35);
      assert.ok(reach('l')<open-.01 && reach('l')>idle+.04,'leave room for the collar');
      for (const second of [false,true]) {
        pose('hook',.205,{second});
        assert.ok(reach(second?'l':'r')<.14,'punch with a fist');
        assert.ok(reach(second?'r':'l')>.16,'keep the other hand on the shirt');
      }
      pose('lift',.73);
      assert.ok(palm('l').y>.7 && palm('r').y>.7,'palms support the lift from below');
      pose('break',.10,{victim:true});
      assert.ok(palm('l').x>.8 && palm('r').x>.8,'push off with both palms');
      f.throwPose=null;
      m.update(f,.25,528);
      assert.ok(Math.abs(reach('l')-idle)<.001,'return to the original fist');
    }
  }
});
