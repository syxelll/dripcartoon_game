import assert from 'node:assert/strict';
import test from 'node:test';
import {beginThrow} from '../paired-throw.js';
import orange from '../assets/animations/character1-updated.json' with {type:'json'};
import bomzh from '../assets/animations/bomzh-updated.json' with {type:'json'};
import camera from '../assets/animations/intro-camera.json' with {type:'json'};
import report from '../assets/animations/report.json' with {type:'json'};

const duration = name => orange.clips.find(clip => clip.name === name).duration;
const summary = ({name, duration, tracks}) => ({name, duration, tracks:tracks.length});

test('Both rigs and the intro camera match the Blender export', () => {
  for (const [id, pack] of Object.entries({character1:orange, bomzh})) {
    assert.deepEqual(pack.clips.map(summary), report[id].clips.map(({sourceAction, ...clip}) => clip));
    assert.equal(new Set(pack.clips.map(c => c.name)).size, id === 'character1' ? 20 : 19);
  }
  for (const clip of bomzh.clips) {
    assert.equal(clip.duration, duration(clip.name.replace(/^Shared_/, '')));
  }
  assert.equal(duration('Zahvat'), duration('Idle_brosok'));
  assert.deepEqual(summary(camera.clip), report.camera);
  assert.equal(camera.clip.name, 'Camera_action_intro_orange');
  assert.ok(Math.abs(camera.clip.duration - duration('intro_orange_middlefinger')) < .1);
  assert.deepEqual(camera.clip.tracks.map(t => t.name).sort(), ['.position','.quaternion','.scale']);

  const clips = [...orange.clips, ...bomzh.clips, camera.clip];
  assert.equal(new Set(clips.map(c => c.uuid)).size, clips.length);
  for (const clip of clips) {
    for (const {name, type, times, values} of clip.tracks) {
      assert.ok(times.length && times.every((t,i) => t >= 0 && t <= clip.duration && (!i || t > times[i-1])), name);
      assert.equal(values.length, times.length * (type === 'quaternion' ? 4 : 3), name);
      assert.ok(values.every(Number.isFinite), name);
    }
  }
});

const floor = 528;
const animationDurations = {throw:duration('Zahvat'), getup:duration('Getup'), knockdown:duration('KnockDown')};
const fighter = x => ({x, y:floor, hp:100, jumpPhase:'ground', animationDurations});

test('A throw requires close range and two grounded, available fighters', () => {
  assert.equal(beginThrow(fighter(600), fighter(699), floor), null);
  for (const invalid of [{y:floor-1}, {jumpPhase:'prepare'}, {hp:0}, {attack:{}}, {stun:.1}, {getupTime:.1}, {dodgeTime:.2}]) {
    const busy = {...fighter(600), ...invalid};
    assert.equal(beginThrow(busy, fighter(672), floor), null);
    assert.equal(beginThrow(fighter(672), busy, floor), null);
  }
});

test('Throws in both directions land once and release both fighters inside the arena', () => {
  for (const direction of [-1,1]) {
    for (const [start, scale, fps] of [[600,1,60], [600 + 463 * direction,.92,23]]) {
      const attacker = fighter(start), victim = fighter(start + 72 * direction);
      victim.block = true;
      const move = beginThrow(attacker, victim, floor, scale);
      let impacts = 0;
      for (let frame = 1; frame <= fps * 3; frame++) {
        const {impact, done} = move.advance(1/fps);
        for (const f of [attacker,victim]) assert.ok(f.x >= 65 && f.x <= 1135);
        if (impact) {
          impacts++;
          assert.equal(frame, Math.ceil(animationDurations.throw * fps));
          assert.equal(impact.direction, direction);
          assert.ok(impact.x >= 65 && impact.x <= 1135);
        }
        if (done) break;
      }
      assert.equal(impacts, 1);
      assert.equal(attacker.throwPose, null);
      assert.equal(victim.throwPose, null);
      assert.equal(victim.y, floor);
      assert.ok((victim.x - attacker.x) * direction > 0);
    }
  }
});
