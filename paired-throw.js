// Zahvat and Idle_brosok are a pair: frame 29 is the landing for both rigs.
// Positions below use the game's 125 units per metre, scaled with the stage.
const clampX = x => Math.max(65, Math.min(1135, x));
function ease(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

export function canThrow(attacker, victim, floor) {
  return Math.abs(victim.x-attacker.x) <= 98 && !attacker.block && !(attacker.cooldown > 0)
    && [attacker,victim].every(f => f.y === floor && f.jumpPhase === 'ground'
      && !(f.stun > 0 || f.getupTime > 0 || f.attack || f.throwPose || f.dodgeTime > 0 || f.hp <= 0));
}

export function beginThrow(attacker, victim, floor, scale = 1) {
  if (!canThrow(attacker,victim,floor)) return null;
  const pair = [attacker, victim];
  const initialGap = victim.x - attacker.x;
  const direction = Math.sign(initialGap) || attacker.facing;
  const unit = direction * scale;
  const start = attacker.x;
  const duration = attacker.animationDurations.throw;
  const recovery = victim.animationDurations.getup;
  // The Blender partner armature is 0.2737 m away before model scaling.
  const spacing = 65 * unit;
  const landing = start + 244 * unit;
  const edgeShift = clampX(landing) - landing;
  let elapsed = 0;
  let landed = false;

  pair.forEach((f, i) => {
    f.facing = i ? -direction : direction;
    f.moving = f.block = f.crouching = false;
    f.punchQueue = f.punchBufferTime = f.cooldown = 0;
    f.throwPose = {role: i ? 'thrown' : 'throw', time: 0, offsetX: 0};
  });

  function advance(dt) {
    elapsed += dt;
    const time = Math.min(elapsed, duration);
    const a = attacker.throwPose, b = victim.throwPose;
    const origin = start + edgeShift * ease(time / duration);
    // The original clips already move the bodies. Track them for the camera
    // and undo that extra displacement at the visual roots.
    const approach = ease(time / .27);
    const slam = ease((time - .6) / .32);
    attacker.x = clampX(origin + unit * (90 * approach + 36 * slam));
    victim.x = clampX(origin + initialGap * (1 - approach) + unit * (137 * approach + 107 * slam));
    a.time = b.time = time;
    a.offsetX = origin - attacker.x;
    // Turn the receiving rig as the thrower passes in front.
    b.receiver = time >= .1;
    b.offsetX = origin + initialGap + (spacing - initialGap) * ease(time / .11) - victim.x;

    let impact = null;
    if (!landed && elapsed >= duration) {
      landed = true;
      impact = {x: origin + 211 * unit, direction};
    }

    // Both bodies end prone. The thrower pushes back up through the last
    // few frames, while the receiver tumbles clear into the getup pose.
    const rise = elapsed - duration - .06;
    if (rise > 0) {
      b.blend = .24;
      const roll = Math.min(1, rise / b.blend);
      // Switch from Blender's rotated rig back to regular combat mirroring
      // only when the shoulders have rolled back to the centre line.
      b.receiver = roll < .72;
      b.role = victim.hp > 0 ? 'getup' : 'knockdown';
      b.time = victim.hp > 0 ? rise : victim.animationDurations.knockdown;
      b.offsetX *= 1 - ease(roll);
      b.framing = ease(roll) * (victim.hp > 0 ? ease((recovery - rise) / .25) : 1);
      victim.y = floor - 18 * scale * Math.sin(Math.PI * roll);
      a.time = Math.max(.6, duration - rise * 1.1);
    }
    if (rise > .3) {
      a.role = 'block';
      a.time = .08;
      a.blend = .22;
      a.offsetX *= 1 - ease((rise - .3) / a.blend);
    }

    const done = rise >= recovery;
    if (done) {
      victim.y = floor;
      attacker.throwPose = victim.throwPose = null;
    }
    return {impact, done};
  }

  return {advance};
}
