/* Physics Sandbox — an original, dependency-free physics toy.
 *
 * Hand-written 2D rigid-body physics: circles and oriented rectangles,
 * gravity, SAT collision, impulses with friction + angular response,
 * sleep for stable stacking. No libraries, no network, no Math.random
 * (colours cycle deterministically, so the same actions always replay).
 *
 * Browser: classic script, auto-boots the UI when `document` exists.
 * Node: `module.exports` exposes the physics core for headless tests.
 */
(function (root) {
  'use strict';

  /* ---------------- utils ---------------- */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function mulberry32(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var BALL_COLORS = ['#ff7a59', '#ff9f43', '#e15a97', '#9b5de5', '#f15bb5'];
  var BOX_COLORS = ['#2ec4b6', '#219ebc', '#4361ee', '#3a86ff', '#06d6a0'];
  var PLANK_COLORS = ['#d9a05b', '#c98f4e', '#e0b070', '#b57e3f'];

  /* ---------------- bodies ---------------- */
  var nextId = 1;

  function baseBody(kind, shape, x, y) {
    return {
      id: nextId++, kind: kind, shape: shape,
      x: x, y: y, angle: 0,
      vx: 0, vy: 0, av: 0,
      mass: 1, invMass: 1, inertia: 1, invInertia: 1,
      restitution: 0.3, friction: 0.6,
      color: '#999', frozen: false, sleeping: false, sleepTime: 0,
      grabbed: false
    };
  }

  function finishMass(b, density) {
    var area = b.shape === 'circle'
      ? Math.PI * b.r * b.r
      : b.w * b.h;
    b.mass = Math.max(0.5, area * density);
    b.invMass = 1 / b.mass;
    b.inertia = b.shape === 'circle'
      ? 0.5 * b.mass * b.r * b.r
      : b.mass * (b.w * b.w + b.h * b.h) / 12;
    b.invInertia = 1 / b.inertia;
    return b;
  }

  function makeBall(x, y, r, colorIdx) {
    var b = baseBody('ball', 'circle', x, y);
    b.r = clamp(r, 10, 42);
    b.restitution = 0.45; b.friction = 0.55;
    b.color = BALL_COLORS[(colorIdx || 0) % BALL_COLORS.length];
    return finishMass(b, 0.0012);
  }

  function makeBox(x, y, w, h, colorIdx) {
    var b = baseBody('box', 'box', x, y);
    b.w = clamp(w, 22, 150); b.h = clamp(h, 22, 150);
    b.restitution = 0.2; b.friction = 0.7;
    b.color = BOX_COLORS[(colorIdx || 0) % BOX_COLORS.length];
    return finishMass(b, 0.0012);
  }

  function makePlank(x, y, len, colorIdx) {
    var b = baseBody('plank', 'box', x, y);
    b.w = clamp(len, 60, 280); b.h = 14;
    b.restitution = 0.25; b.friction = 0.65;
    b.color = PLANK_COLORS[(colorIdx || 0) % PLANK_COLORS.length];
    return finishMass(b, 0.0012);
  }

  function bodyRadius(b) {
    return b.shape === 'circle' ? b.r : 0.5 * Math.sqrt(b.w * b.w + b.h * b.h);
  }

  function boxVertices(b) {
    var c = Math.cos(b.angle), s = Math.sin(b.angle);
    var hx = b.w / 2, hy = b.h / 2;
    var lx = [-hx, hx, hx, -hx], ly = [-hy, -hy, hy, hy];
    var out = [];
    for (var i = 0; i < 4; i++) {
      out.push({
        x: b.x + lx[i] * c - ly[i] * s,
        y: b.y + lx[i] * s + ly[i] * c
      });
    }
    return out;
  }

  function pointInBox(b, px, py) {
    var c = Math.cos(b.angle), s = Math.sin(b.angle);
    var dx = px - b.x, dy = py - b.y;
    var lx = dx * c + dy * s, ly = -dx * s + dy * c;
    return Math.abs(lx) <= b.w / 2 + 2 && Math.abs(ly) <= b.h / 2 + 2;
  }

  function bodyContains(b, px, py) {
    if (b.shape === 'circle') {
      var dx = px - b.x, dy = py - b.y;
      return dx * dx + dy * dy <= (b.r + 4) * (b.r + 4);
    }
    return pointInBox(b, px, py);
  }

  /* ---------------- world ---------------- */
  function createWorld(width, height) {
    return {
      w: width, h: height,
      bodies: [],
      gravity: { x: 0, y: 900 },
      gravityMag: 900, gravityDir: 'down',
      ground: true, paused: false,
      maxBodies: 120, spawnCount: 0,
      time: 0
    };
  }

  function wakeAll(world) {
    for (var i = 0; i < world.bodies.length; i++) {
      world.bodies[i].sleeping = false;
      world.bodies[i].sleepTime = 0;
    }
  }

  function setGravity(world, mag, dir) {
    world.gravityMag = clamp(mag, 0, 2000);
    world.gravityDir = dir;
    var g = world.gravityMag;
    world.gravity.x = dir === 'left' ? -g : dir === 'right' ? g : 0;
    world.gravity.y = dir === 'down' ? g : dir === 'up' ? -g : 0;
    wakeAll(world);
  }

  function addBody(world, body) {
    if (world.bodies.length >= world.maxBodies) return null;
    world.bodies.push(body);
    world.spawnCount++;
    return body;
  }

  function removeBody(world, body) {
    var i = world.bodies.indexOf(body);
    if (i >= 0) world.bodies.splice(i, 1);
  }

  function clearWorld(world) { world.bodies.length = 0; }

  /* ---------------- collisions ---------------- */
  function invMassOf(b) { return b.frozen ? 0 : b.invMass; }
  function invInertiaOf(b) { return b.frozen ? 0 : b.invInertia; }

  // One contact: {px, py, nx, ny, pen, a, b}
  // doCorrection: apply positional correction only on the first velocity
  // iteration — doing it every iteration shoves bodies apart several
  // times per substep and pumps energy into the stack.
  function applyImpulse(c, doCorrection, dt) {
    var a = c.a, b = c.b;
    var ima = invMassOf(a), imb = invMassOf(b);
    if (ima + imb === 0) return;
    var iia = invInertiaOf(a), iib = invInertiaOf(b);
    var rax = c.px - a.x, ray = c.py - a.y;
    var rbx = c.px - b.x, rby = c.py - b.y;
    // Relative velocity at the contact point.
    var rvx = (b.vx - b.av * rby) - (a.vx - a.av * ray);
    var rvy = (b.vy + b.av * rbx) - (a.vy + a.av * rax);
    var vn = rvx * c.nx + rvy * c.ny;
    // Normal impulse. Restitution only on real impacts: resting contacts
    // get e = 0, otherwise every substep adds a little bounce (jitter).
    var e = vn < -40 ? Math.min(a.restitution, b.restitution) : 0;
    var raCn = rax * c.ny - ray * c.nx;
    var rbCn = rbx * c.ny - rby * c.nx;
    var kn = ima + imb + iia * raCn * raCn + iib * rbCn * rbCn;
    // Baumgarte bias: the contact does not just cancel relative velocity,
    // it also aims for a small separating velocity proportional to the
    // penetration. Without this, a stack of bodies all falling together
    // has vn ≈ 0 at every contact, so nothing ever removes their shared
    // downward speed and the whole tower "falls" at ~80 px/s while
    // positional correction holds its height. The bias propagates the
    // floor's support up through the stack.
    var bias = 0;
    if (c.pen > 0.5) {
      bias = 0.2 * (c.pen - 0.5) / dt;
      if (bias > 40) bias = 40;
    }
    if (kn > 0) {
      var jn = (-(1 + e) * vn + bias) / kn;
      if (jn < 0) jn = 0;
      var ix = jn * c.nx, iy = jn * c.ny;
      a.vx -= ima * ix; a.vy -= ima * iy;
      a.av -= iia * (rax * iy - ray * ix);
      b.vx += imb * ix; b.vy += imb * iy;
      b.av += iib * (rbx * iy - rby * ix);
      // Friction, clamped by Coulomb's law.
      var tx = -c.ny, ty = c.nx;
      var rvx2 = (b.vx - b.av * rby) - (a.vx - a.av * ray);
      var rvy2 = (b.vy + b.av * rbx) - (a.vy + a.av * rax);
      var vt = rvx2 * tx + rvy2 * ty;
      var raCt = rax * ty - ray * tx;
      var rbCt = rbx * ty - rby * tx;
      var kt = ima + imb + iia * raCt * raCt + iib * rbCt * rbCt;
      if (kt > 0) {
        var mu = Math.sqrt(a.friction * b.friction);
        var jt = clamp(-vt / kt, -mu * jn, mu * jn);
        var fx = jt * tx, fy = jt * ty;
        a.vx -= ima * fx; a.vy -= ima * fy;
        a.av -= iia * (rax * fy - ray * fx);
        b.vx += imb * fx; b.vy += imb * fy;
        b.av += iib * (rbx * fy - rby * fx);
      }
    }
    // Positional correction (split by inverse mass, with a little slop).
    // Only on the first iteration, and gentle now that the Baumgarte
    // bias handles most of the separation velocity.
    if (doCorrection) {
      var slop = 0.5, percent = 0.2;
      var corr = Math.max(c.pen - slop, 0) * percent / (ima + imb);
      a.x -= ima * corr * c.nx; a.y -= ima * corr * c.ny;
      b.x += imb * corr * c.nx; b.y += imb * corr * c.ny;
    }
    // Wake sleeping bodies only on a hard impact: resting contacts must
    // not wake them every substep, or nothing ever falls asleep.
    if (vn < -50) {
      a.sleeping = false; a.sleepTime = 0;
      b.sleeping = false; b.sleepTime = 0;
    }
  }

  function circleCircle(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var rr = a.r + b.r;
    var d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr || d2 === 0) return null;
    var d = Math.sqrt(d2);
    var nx = dx / d, ny = dy / d;
    return {
      px: a.x + nx * (a.r - (rr - d) / 2), py: a.y + ny * (a.r - (rr - d) / 2),
      nx: nx, ny: ny, pen: rr - d, a: a, b: b
    };
  }

  function circleBox(circle, box) {
    var c = Math.cos(box.angle), s = Math.sin(box.angle);
    var dx = circle.x - box.x, dy = circle.y - box.y;
    var lx = dx * c + dy * s, ly = -dx * s + dy * c;
    var hx = box.w / 2, hy = box.h / 2;
    var cx = clamp(lx, -hx, hx), cy = clamp(ly, -hy, hy);
    var inside = (lx === cx && ly === cy);
    var wx = box.x + cx * c - cy * s, wy = box.y + cx * s + cy * c;
    var ddx = circle.x - wx, ddy = circle.y - wy;
    var d2 = ddx * ddx + ddy * ddy;
    if (!inside && d2 >= circle.r * circle.r) return null;
    var nx, ny, pen;
    if (inside) {
      // Push out along the shallowest axis.
      var px = hx - Math.abs(lx), py = hy - Math.abs(ly);
      if (px < py) {
        nx = (lx >= 0 ? 1 : -1) * c; ny = (lx >= 0 ? 1 : -1) * s;
        pen = px + circle.r;
      } else {
        nx = (ly >= 0 ? -1 : 1) * s; ny = (ly >= 0 ? 1 : -1) * c;
        pen = py + circle.r;
      }
      return { px: circle.x - nx * circle.r, py: circle.y - ny * circle.r, nx: nx, ny: ny, pen: pen, a: box, b: circle };
    }
    var d = Math.sqrt(d2);
    nx = ddx / d; ny = ddy / d;
    return { px: wx, py: wy, nx: nx, ny: ny, pen: circle.r - d, a: box, b: circle };
  }

  function projectBox(b, ax, ay) {
    var c = Math.cos(b.angle), s = Math.sin(b.angle);
    var center = b.x * ax + b.y * ay;
    var r = (b.w / 2) * Math.abs(c * ax + s * ay) + (b.h / 2) * Math.abs(-s * ax + c * ay);
    return { min: center - r, max: center + r };
  }

  function boxBox(a, b) {
    var axes = [];
    var ca = Math.cos(a.angle), sa = Math.sin(a.angle);
    var cb = Math.cos(b.angle), sb = Math.sin(b.angle);
    axes.push([ca, sa], [-sa, ca], [cb, sb], [-sb, cb]);
    var bestOverlap = Infinity, bestAxis = null;
    for (var i = 0; i < axes.length; i++) {
      var ax = axes[i][0], ay = axes[i][1];
      var pa = projectBox(a, ax, ay), pb = projectBox(b, ax, ay);
      var overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return [];
      if (overlap < bestOverlap) { bestOverlap = overlap; bestAxis = [ax, ay]; }
    }
    var nx = bestAxis[0], ny = bestAxis[1];
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
    // Contact points: vertices of one box inside the other.
    var pts = [];
    var va = boxVertices(a), vb = boxVertices(b);
    for (var j = 0; j < 4; j++) if (pointInBox(b, va[j].x, va[j].y)) pts.push(va[j]);
    for (var k = 0; k < 4; k++) if (pointInBox(a, vb[k].x, vb[k].y)) pts.push(vb[k]);
    if (pts.length === 0) pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    // One contact, at the centroid of the overlap region: a flat resting
    // contact must not act through the corners. Corner contacts have a
    // huge lever arm, so most of each impulse goes into spin and the
    // shared downward velocity of a resting stack never gets removed
    // (the stack "falls" at ~20 px/s while positional correction holds
    // its height). A centred contact stops translation efficiently and
    // produces no spurious torque.
    var cx = 0, cy = 0;
    for (var t = 0; t < pts.length; t++) { cx += pts[t].x; cy += pts[t].y; }
    cx /= pts.length; cy /= pts.length;
    return [{ px: cx, py: cy, nx: nx, ny: ny, pen: bestOverlap, a: a, b: b }];
  }

  function collidePair(a, b, contacts) {
    if (a.frozen && b.frozen) return;
    var dx = b.x - a.x, dy = b.y - a.y;
    var rr = bodyRadius(a) + bodyRadius(b);
    if (dx * dx + dy * dy > rr * rr) return;
    if (a.shape === 'circle' && b.shape === 'circle') {
      var c = circleCircle(a, b);
      if (c) contacts.push(c);
    } else if (a.shape === 'circle' && b.shape === 'box') {
      var c2 = circleBox(a, b);
      if (c2) contacts.push(c2);
    } else if (a.shape === 'box' && b.shape === 'circle') {
      var c3 = circleBox(b, a);
      if (c3) contacts.push(c3);
    } else {
      var cs = boxBox(a, b);
      for (var i = 0; i < cs.length; i++) contacts.push(cs[i]);
    }
  }

  /* ---------------- walls ---------------- */
  function wallContact(body, px, py, nx, ny, pen, dt) {
    // A wall is an infinite-mass body: resolve against it directly.
    if (body.frozen) return;
    var rax = px - body.x, ray = py - body.y;
    var rvx = body.vx - body.av * ray;
    var rvy = body.vy + body.av * rax;
    var vn = rvx * nx + rvy * ny;
    var raCn = rax * ny - ray * nx;
    var kn = body.invMass + body.invInertia * raCn * raCn;
    // Baumgarte bias (same as applyImpulse): aim for a small separating
    // velocity proportional to penetration, so a resting body actually
    // stops instead of hovering in a fall/correct equilibrium.
    var bias = 0;
    if (pen > 0.5) {
      bias = 0.2 * (pen - 0.5) / dt;
      if (bias > 40) bias = 40;
    }
    if (kn > 0) {
      var e = vn < -40 ? body.restitution * 0.8 : 0;
      var jn = (-(1 + e) * vn + bias) / kn;
      if (jn < 0) jn = 0;
      body.vx += body.invMass * jn * nx;
      body.vy += body.invMass * jn * ny;
      body.av += body.invInertia * (rax * jn * ny - ray * jn * nx);
      var tx = -ny, ty = nx;
      var vt = (body.vx - body.av * ray) * tx + (body.vy + body.av * rax) * ty;
      var raCt = rax * ty - ray * tx;
      var kt = body.invMass + body.invInertia * raCt * raCt;
      if (kt > 0) {
        var jt = clamp(-vt / kt, -0.5 * jn, 0.5 * jn);
        body.vx += body.invMass * jt * tx;
        body.vy += body.invMass * jt * ty;
        body.av += body.invInertia * (rax * jt * ty - ray * jt * tx);
      }
    }
    var corr = Math.max(pen - 0.5, 0) * 0.2;
    body.x += corr * nx; body.y += corr * ny;
    if (vn < -50) { body.sleeping = false; body.sleepTime = 0; }
  }

  function collideWalls(world, b, dt) {
    var W = world.w, H = world.h;
    var pts = [];
    if (b.shape === 'circle') {
      pts.push({ x: b.x - b.r, y: b.y }, { x: b.x + b.r, y: b.y },
               { x: b.x, y: b.y - b.r }, { x: b.x, y: b.y + b.r });
    } else {
      pts = boxVertices(b);
    }
    // One contact per wall, at the centroid of the penetrating points —
    // same reason as box-box: corner contacts waste the impulse on spin
    // and a resting body never actually stops falling.
    var walls = [
      { nx: 1, ny: 0, test: function (p) { return -p.x; } },
      { nx: -1, ny: 0, test: function (p) { return p.x - W; } },
      { nx: 0, ny: 1, test: function (p) { return -p.y; } },
      { nx: 0, ny: -1, test: function (p) { return p.y - H; } }
    ];
    for (var wi = 0; wi < walls.length; wi++) {
      if (wi === 3 && !world.ground) continue; // no floor when ground is off
      var wall = walls[wi];
      var cx = 0, cy = 0, maxPen = 0, n = 0;
      for (var i = 0; i < pts.length; i++) {
        var pen = wall.test(pts[i]);
        if (pen > 0) { cx += pts[i].x; cy += pts[i].y; if (pen > maxPen) maxPen = pen; n++; }
      }
      if (n > 0) wallContact(b, cx / n, cy / n, wall.nx, wall.ny, maxPen, dt);
    }
  }

  /* ---------------- stepping ---------------- */
  function stepWorld(world, dt) {
    if (world.paused) return;
    world.time += dt;
    var bodies = world.bodies;
    var i, b;
    // Integrate.
    for (i = 0; i < bodies.length; i++) {
      b = bodies[i];
      if (b.frozen || b.sleeping) continue;
      if (b.grabbed) continue; // the pointer drives grabbed bodies
      b.vx += world.gravity.x * dt;
      b.vy += world.gravity.y * dt;
      b.vx *= 0.999; b.vy *= 0.999; b.av *= 0.995;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.av * dt;
    }
    // Collisions (two velocity iterations for stability).
    var contacts = [];
    for (i = 0; i < bodies.length; i++) {
      for (var j = i + 1; j < bodies.length; j++) {
        collidePair(bodies[i], bodies[j], contacts);
      }
    }
    for (var it = 0; it < 4; it++) {
      for (var k = 0; k < contacts.length; k++) applyImpulse(contacts[k], it === 0, dt);
    }
    for (i = 0; i < bodies.length; i++) collideWalls(world, bodies[i], dt);
    // Rolling resistance: a ball rolling slowly on the floor would roll
    // forever (pure rolling has ~zero slip, so friction never bites).
    for (i = 0; i < bodies.length; i++) {
      b = bodies[i];
      if (b.shape === 'circle' && !b.frozen && !b.grabbed && world.ground &&
          b.y + b.r > world.h - 3 && Math.abs(b.vy) < 40 &&
          Math.abs(b.vx) < 250) {
        b.vx *= 0.99; b.av *= 0.97;
      }
    }
    // Sleep: bodies that barely move for a while fall asleep (stable stacks).
    for (i = 0; i < bodies.length; i++) {
      b = bodies[i];
      if (b.frozen || b.grabbed) continue;
      var sp2 = b.vx * b.vx + b.vy * b.vy;
      // Damp slow rotation: corner impulses on a resting stack feed each
      // other a little torque every substep, and with no counter-torque a
      // stack slowly starts to spin and then topples. Fast spins (thrown
      // bodies) are untouched — only slow rotation gets damped.
      if (sp2 < 2500 && Math.abs(b.av) < 0.6) b.av *= 0.96;
      if (sp2 < 36 && Math.abs(b.av) < 0.12) {
        b.sleepTime += dt;
        if (b.sleepTime > 0.6) {
          b.sleeping = true;
          b.vx = 0; b.vy = 0; b.av = 0;
        }
      } else {
        b.sleepTime = 0;
      }
    }
    // Garbage-collect bodies that fell out of the world.
    for (i = bodies.length - 1; i >= 0; i--) {
      b = bodies[i];
      if (b.y > world.h + 400 || b.y < -800 || b.x < -500 || b.x > world.w + 500) {
        bodies.splice(i, 1);
      }
    }
  }

  /* ---------------- demo scene ---------------- */
  function buildDemo(world) {
    clearWorld(world);
    var W = world.w, H = world.h;
    var floorY = H - 14;
    var i;
    // A little pyramid of boxes on planks.
    var boxW = 64, boxH = 64;
    var baseY = floorY - boxH / 2;
    for (i = 0; i < 3; i++) {
      addBody(world, makeBox(W / 2 - 130 + i * 130, baseY, boxW, boxH, i));
    }
    var plank1 = makePlank(W / 2, baseY - boxH - 7, 300, 0);
    addBody(world, plank1);
    addBody(world, makeBox(W / 2 - 70, baseY - boxH - 14 - boxH / 2, boxW, boxH, 3));
    addBody(world, makeBox(W / 2 + 70, baseY - boxH - 14 - boxH / 2, boxW, boxH, 4));
    var plank2 = makePlank(W / 2, baseY - boxH * 2 - 28, 220, 1);
    addBody(world, plank2);
    addBody(world, makeBox(W / 2, baseY - boxH * 2 - 42 - boxH / 2, boxW, boxH, 2));
    // A few balls rolling in from the sides.
    addBody(world, makeBall(W / 2 - 260, 140, 26, 0));
    addBody(world, makeBall(W / 2 + 260, 90, 20, 1));
    addBody(world, makeBall(W / 2 + 180, 60, 16, 3));
    var rng = mulberry32(20261129);
    for (i = 0; i < 3; i++) {
      var ball = makeBall(140 + rng() * 200, 80 + rng() * 80, 15 + rng() * 12, i + 1);
      addBody(world, ball);
    }
  }

  /* ---------------- public API ---------------- */
  var API = {
    createWorld: createWorld,
    makeBall: makeBall, makeBox: makeBox, makePlank: makePlank,
    addBody: addBody, removeBody: removeBody, clearWorld: clearWorld,
    setGravity: setGravity, wakeAll: wakeAll,
    stepWorld: stepWorld, buildDemo: buildDemo,
    bodyContains: bodyContains, boxVertices: boxVertices
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
  root.PhysicsSandbox = API;

  /* ---------------- browser UI (only when document exists) ---------------- */
  if (typeof document === 'undefined') return;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var W = 1120, H = 640;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  var world = createWorld(W, H);
  API.world = world; // debug/test hook: lets automated checks read live bodies
  var state = {
    tool: 'ball',
    paused: false,
    drag: null,      // {x0,y0,x1,y1,pointerId,moved}
    grabbed: null,   // body being moved
    grabDX: 0, grabDY: 0,
    lastPointer: null, lastTime: 0,
    throwVX: 0, throwVY: 0,
    fps: 60
  };

  var $ = function (id) { return document.getElementById(id); };
  var countLabel = $('count-label');
  var fpsLabel = $('fps-label');
  var gravitySlider = $('gravity-slider');
  var gravityValue = $('gravity-value');
  var pauseBtn = $('pause-btn');
  var groundBtn = $('ground-btn');

  function setTool(name) {
    state.tool = name;
    var btns = document.querySelectorAll('.tool-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-tool') === name);
    }
    canvas.style.cursor = name === 'move' ? 'grab' : name === 'erase' ? 'not-allowed' : 'crosshair';
  }

  function setPaused(p) {
    state.paused = p;
    world.paused = p;
    pauseBtn.textContent = p ? '▶ Resume' : '⏸ Pause';
  }

  function setGround(on) {
    world.ground = on;
    groundBtn.textContent = on ? '▬ Ground: On' : '▬ Ground: Off';
    groundBtn.classList.toggle('on', on);
    groundBtn.classList.toggle('off', !on);
    wakeAll(world);
  }

  function updateCount() {
    countLabel.textContent = 'Objects: ' + world.bodies.length + ' / ' + world.maxBodies;
    countLabel.style.color = world.bodies.length >= world.maxBodies ? '#c0392b' : '';
  }

  function toWorld(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  function topBodyAt(x, y) {
    for (var i = world.bodies.length - 1; i >= 0; i--) {
      if (bodyContains(world.bodies[i], x, y)) return world.bodies[i];
    }
    return null;
  }

  function spawnFromDrag(d) {
    var dx = d.x1 - d.x0, dy = d.y1 - d.y0;
    var len = Math.sqrt(dx * dx + dy * dy);
    var body = null;
    var idx = world.spawnCount;
    if (state.tool === 'ball') {
      body = makeBall(d.x0, d.y0, 12 + len * 0.22, idx);
    } else if (state.tool === 'box') {
      var w = Math.abs(dx) < 8 ? 56 : Math.abs(dx);
      var h = Math.abs(dy) < 8 ? 56 : Math.abs(dy);
      body = makeBox(d.x0, d.y0, w, h, idx);
    } else if (state.tool === 'plank') {
      body = makePlank(d.x0, d.y0, len < 20 ? 150 : len, idx);
      body.angle = Math.atan2(dy, dx);
    }
    if (!body) return;
    body.vx = clamp(state.throwVX, -1200, 1200);
    body.vy = clamp(state.throwVY, -1200, 1200);
    if (addBody(world, body) === null) {
      countLabel.textContent = 'Objects: FULL — erase something first!';
      setTimeout(updateCount, 1200);
    }
    updateCount();
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    var p = toWorld(e);
    var now = performance.now();
    state.lastPointer = p; state.lastTime = now;
    state.throwVX = 0; state.throwVY = 0;
    if (state.tool === 'move') {
      var b = topBodyAt(p.x, p.y);
      if (b) {
        state.grabbed = b;
        b.grabbed = true; b.sleeping = false; b.frozen = false;
        b.vx = 0; b.vy = 0; b.av = 0;
        state.grabDX = p.x - b.x; state.grabDY = p.y - b.y;
      }
      return;
    }
    if (state.tool === 'freeze') {
      var f = topBodyAt(p.x, p.y);
      if (f) { f.frozen = !f.frozen; f.sleeping = false; if (!f.frozen) wakeAll(world); }
      return;
    }
    if (state.tool === 'erase') {
      var r = topBodyAt(p.x, p.y);
      if (r) { removeBody(world, r); updateCount(); }
      return;
    }
    state.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, pointerId: e.pointerId, moved: false };
  });

  canvas.addEventListener('pointermove', function (e) {
    var p = toWorld(e);
    var now = performance.now();
    if (state.lastPointer && now - state.lastTime > 0) {
      var dt = Math.max((now - state.lastTime) / 1000, 0.016);
      state.throwVX = (p.x - state.lastPointer.x) / dt * 0.6;
      state.throwVY = (p.y - state.lastPointer.y) / dt * 0.6;
    }
    state.lastPointer = p; state.lastTime = now;
    if (state.grabbed) {
      var g = state.grabbed;
      var tx = p.x - state.grabDX, ty = p.y - state.grabDY;
      g.vx = clamp((tx - g.x) * 12, -1400, 1400);
      g.vy = clamp((ty - g.y) * 12, -1400, 1400);
      g.x += g.vx * (1 / 60);
      g.y += g.vy * (1 / 60);
      return;
    }
    if (state.drag) {
      state.drag.x1 = p.x; state.drag.y1 = p.y;
      if (Math.abs(p.x - state.drag.x0) + Math.abs(p.y - state.drag.y0) > 6) state.drag.moved = true;
    }
  });

  function endPointer(e) {
    if (state.grabbed) {
      state.grabbed.grabbed = false;
      state.grabbed = null;
      return;
    }
    if (state.drag) {
      var d = state.drag;
      state.drag = null;
      spawnFromDrag(d);
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Toolbar wiring.
  var toolBtns = document.querySelectorAll('.tool-btn');
  for (var i = 0; i < toolBtns.length; i++) {
    toolBtns[i].addEventListener('click', function () {
      setTool(this.getAttribute('data-tool'));
    });
  }
  pauseBtn.addEventListener('click', function () { setPaused(!state.paused); });
  $('clear-btn').addEventListener('click', function () { clearWorld(world); updateCount(); });
  $('demo-btn').addEventListener('click', function () { buildDemo(world); updateCount(); });
  groundBtn.addEventListener('click', function () { setGround(!world.ground); });
  gravitySlider.addEventListener('input', function () {
    var v = parseInt(gravitySlider.value, 10);
    gravityValue.textContent = String(v);
    setGravity(world, v, world.gravityDir);
  });
  var dirBtns = document.querySelectorAll('.dir-btn');
  for (var j = 0; j < dirBtns.length; j++) {
    dirBtns[j].addEventListener('click', function () {
      for (var k = 0; k < dirBtns.length; k++) dirBtns[k].classList.toggle('active', dirBtns[k] === this);
      setGravity(world, world.gravityMag, this.getAttribute('data-dir'));
    });
  }
  document.addEventListener('keydown', function (e) {
    var map = { 1: 'ball', 2: 'box', 3: 'plank', 4: 'move', 5: 'freeze', 6: 'erase' };
    if (map[e.key]) setTool(map[e.key]);
    else if (e.code === 'Space') { e.preventDefault(); setPaused(!state.paused); }
    else if (e.key === 'c' || e.key === 'C') { clearWorld(world); updateCount(); }
    else if (e.key === 'd' || e.key === 'D') { buildDemo(world); updateCount(); }
  });

  /* ---------------- rendering ---------------- */
  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(((n >> 16) & 255) + amt, 0, 255);
    var g = clamp(((n >> 8) & 255) + amt, 0, 255);
    var b = clamp((n & 255) + amt, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function drawBody(b) {
    ctx.save();
    ctx.shadowColor = 'rgba(43,50,66,0.25)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.shape === 'circle') {
      var grad = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.35, b.r * 0.1, 0, 0, b.r);
      grad.addColorStop(0, shade(b.color, 55));
      grad.addColorStop(1, shade(b.color, -25));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = shade(b.color, -45);
      ctx.lineWidth = 2;
      ctx.stroke();
      // Little shine + spin marker so rotation is visible.
      ctx.beginPath();
      ctx.arc(-b.r * 0.3, -b.r * 0.35, b.r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(b.r * 0.7, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      var g2 = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2);
      g2.addColorStop(0, shade(b.color, 40));
      g2.addColorStop(1, shade(b.color, -25));
      ctx.fillStyle = g2;
      var rad = b.kind === 'plank' ? 7 : 8;
      roundRectPath(-b.w / 2, -b.h / 2, b.w, b.h, Math.min(rad, b.h / 2 - 1));
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = shade(b.color, -45);
      ctx.lineWidth = 2;
      ctx.stroke();
      if (b.kind === 'plank') {
        ctx.beginPath();
        ctx.moveTo(-b.w / 2 + 8, 0);
        ctx.lineTo(b.w / 2 - 8, 0);
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();
    if (b.frozen) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.strokeStyle = 'rgba(90,140,255,0.9)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      if (b.shape === 'circle') {
        ctx.beginPath(); ctx.arc(0, 0, b.r + 4, 0, Math.PI * 2); ctx.stroke();
      } else {
        roundRectPath(-b.w / 2 - 4, -b.h / 2 - 4, b.w + 8, b.h + 8, 10);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (state.grabbed === b) {
      ctx.save();
      ctx.strokeStyle = 'rgba(43,50,66,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, bodyRadius(b) + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawGhost() {
    var d = state.drag;
    if (!d) return;
    var dx = d.x1 - d.x0, dy = d.y1 - d.y0;
    var len = Math.sqrt(dx * dx + dy * dy);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(43,50,66,0.55)';
    ctx.lineWidth = 2;
    if (state.tool === 'ball') {
      ctx.beginPath();
      ctx.arc(d.x0, d.y0, clamp(12 + len * 0.22, 12, 40), 0, Math.PI * 2);
      ctx.stroke();
    } else if (state.tool === 'box') {
      var w = Math.abs(dx) < 8 ? 56 : Math.abs(dx);
      var h = Math.abs(dy) < 8 ? 56 : Math.abs(dy);
      ctx.strokeRect(d.x0 - w / 2, d.y0 - h / 2, w, h);
    } else if (state.tool === 'plank') {
      ctx.beginPath();
      ctx.moveTo(d.x0, d.y0);
      ctx.lineTo(d.x1, d.y1);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function render() {
    // Background.
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fbf9f4');
    bg.addColorStop(1, '#e8edf5');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Dotted grid.
    ctx.fillStyle = 'rgba(43,50,66,0.07)';
    for (var gx = 20; gx < W; gx += 40) {
      for (var gy = 20; gy < H; gy += 40) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }
    // Floor.
    if (world.ground) {
      ctx.save();
      ctx.shadowColor = 'rgba(43,50,66,0.2)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = -2;
      ctx.fillStyle = '#c98f4e';
      ctx.fillRect(0, H - 14, W, 14);
      ctx.restore();
      ctx.fillStyle = '#a8763e';
      ctx.fillRect(0, H - 14, W, 3);
    }
    for (var i = 0; i < world.bodies.length; i++) drawBody(world.bodies[i]);
    drawGhost();
    if (state.paused) {
      ctx.save();
      ctx.fillStyle = 'rgba(43,50,66,0.55)';
      ctx.font = '600 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Paused — press Space to resume', W / 2, 44);
      ctx.restore();
    }
  }

  /* ---------------- main loop ---------------- */
  var lastT = performance.now();
  var acc = 0;
  var FIXED = 1 / 120;
  var fpsEMA = 60;
  function frame(now) {
    var dt = Math.min((now - lastT) / 1000, 0.1);
    lastT = now;
    if (dt > 0) fpsEMA = fpsEMA * 0.95 + (1 / dt) * 0.05;
    if (!world.paused) {
      acc += dt;
      var steps = 0;
      while (acc >= FIXED && steps < 8) {
        stepWorld(world, FIXED);
        acc -= FIXED;
        steps++;
      }
      if (steps === 8) acc = 0; // drop backlog rather than spiral
    }
    render();
    fpsLabel.textContent = Math.round(fpsEMA) + ' fps';
    // Refresh the count every frame: bodies can also disappear without
    // a click (garbage-collected after falling out with the ground off),
    // so the label must track the world, not just user actions.
    updateCount();
    requestAnimationFrame(frame);
  }

  // Demo scene from ?demo=1 (handy for screenshots).
  var params = new URLSearchParams(window.location.search);
  if (params.get('demo') === '1') buildDemo(world);
  updateCount();
  requestAnimationFrame(frame);
})(typeof window !== 'undefined' ? window : globalThis);
