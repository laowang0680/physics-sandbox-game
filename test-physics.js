// Headless smoke test for the physics core (no browser needed).
// Run: node test-physics.js
// Exits non-zero on the first failed assertion.
const P = require('./game/game.js');

let failures = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log('ok  - ' + name);
  } else {
    failures++;
    console.log('FAIL - ' + name + (detail !== undefined ? ' (' + detail + ')' : ''));
  }
}
function step(world, seconds) {
  const n = Math.round(seconds * 120);
  for (let i = 0; i < n; i++) P.stepWorld(world, 1 / 120);
}
function allFinite(world) {
  return world.bodies.every(b =>
    Number.isFinite(b.x) && Number.isFinite(b.y) &&
    Number.isFinite(b.vx) && Number.isFinite(b.vy) && Number.isFinite(b.av));
}

// 1. A ball falls under gravity.
{
  const w = P.createWorld(1120, 640);
  const ball = P.addBody(w, P.makeBall(560, 100, 20, 0));
  step(w, 0.5);
  check('ball falls', ball.y > 180 && ball.vy > 200, 'y=' + ball.y.toFixed(1) + ' vy=' + ball.vy.toFixed(1));
}

// 2. A ball comes to rest on the floor.
{
  const w = P.createWorld(1120, 640);
  const ball = P.addBody(w, P.makeBall(560, 100, 20, 0));
  step(w, 3);
  check('ball rests on floor', Math.abs(ball.y - (640 - 20)) < 4, 'y=' + ball.y.toFixed(1));
  check('ball settles (slow)', Math.abs(ball.vy) < 30, 'vy=' + ball.vy.toFixed(1));
  check('no NaN after fall', allFinite(w));
}

// 3. A stack of boxes settles and stays put.
{
  const w = P.createWorld(1120, 640);
  const boxes = [];
  for (let i = 0; i < 3; i++) {
    boxes.push(P.addBody(w, P.makeBox(560, 640 - 32 - i * 66, 64, 64, i)));
  }
  step(w, 3);
  const ys = boxes.map(b => b.y.toFixed(1)).join(',');
  check('box stack stays stacked', boxes[0].y > 590 && boxes[2].y > 460 && boxes[2].y < 530, 'ys=' + ys);
  check('box stack is calm', boxes.every(b => Math.abs(b.vx) < 20 && Math.abs(b.vy) < 20), 'ys=' + ys);
  check('boxes do not sink through floor', boxes.every(b => b.y + 32 <= 641), 'ys=' + ys);
  check('no NaN in stack', allFinite(w));
}

// 4. A ball dropped on a box rests on top of it.
{
  const w = P.createWorld(1120, 640);
  const box = P.addBody(w, P.makeBox(560, 640 - 32, 120, 64, 0));
  const ball = P.addBody(w, P.makeBall(560, 200, 20, 0));
  step(w, 3);
  check('ball rests on box', ball.y < 640 - 64 - 10, 'ball y=' + ball.y.toFixed(1) + ' box y=' + box.y.toFixed(1));
}

// 5. Gravity up: a ball rises to the ceiling.
{
  const w = P.createWorld(1120, 640);
  P.setGravity(w, 900, 'up');
  const ball = P.addBody(w, P.makeBall(560, 500, 20, 0));
  step(w, 3);
  check('gravity up lifts ball to ceiling', ball.y < 40, 'y=' + ball.y.toFixed(1));
}

// 6. Ground off: a ball falls through and is removed.
{
  const w = P.createWorld(1120, 640);
  w.ground = false;
  P.addBody(w, P.makeBall(560, 100, 20, 0));
  step(w, 3);
  check('ground off lets bodies fall out', w.bodies.length === 0, 'bodies=' + w.bodies.length);
}

// 7. The demo scene settles without explosions or NaNs.
{
  const w = P.createWorld(1120, 640);
  P.buildDemo(w);
  const startCount = w.bodies.length;
  step(w, 5);
  const maxSpeed = Math.max(...w.bodies.map(b => Math.hypot(b.vx, b.vy)));
  check('demo scene keeps all bodies', w.bodies.length === startCount, 'start=' + startCount + ' now=' + w.bodies.length);
  check('demo scene calms down', maxSpeed < 60, 'maxSpeed=' + maxSpeed.toFixed(1));
  check('demo bodies stay in bounds', w.bodies.every(b => b.x > -50 && b.x < 1170 && b.y > -50 && b.y < 645));
  check('no NaN in demo', allFinite(w));
}

// 8. Frozen bodies do not move.
{
  const w = P.createWorld(1120, 640);
  const ball = P.addBody(w, P.makeBall(560, 200, 20, 0));
  ball.frozen = true;
  step(w, 2);
  check('frozen body stays put', ball.y === 200 && ball.x === 560, 'y=' + ball.y);
}

console.log(failures === 0 ? '\nAll headless physics checks passed.' : '\n' + failures + ' check(s) FAILED.');
process.exit(failures === 0 ? 0 : 1);
