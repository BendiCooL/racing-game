// car.js — Dustline GP car physics: arcade handling with drift.
// A car has a position, a heading and a velocity vector. Grip pulls the
// velocity toward the heading; hard steering at speed breaks grip and the
// car drifts, leaving skid marks and smoke.

(function () {
  'use strict';

  var TAU = Math.PI * 2;

  function wrapAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // kind: 'dart' (player, long nose), 'gt' (wide), 'arrow' (slim), 'hauler' (chunky)
  function makeCar(opts) {
    return {
      name: opts.name,
      color: opts.color,
      accent: opts.accent,
      kind: opts.kind,
      number: opts.number,
      x: opts.x, y: opts.y,
      angle: opts.angle,
      vx: 0, vy: 0,
      steer: 0,           // -1..1, smoothed steering input
      throttle: 0,        // 0..1
      braking: false,
      drifting: false,
      offTrack: false,
      speed: 0,           // px/s along heading
      lateralSpeed: 0,    // px/s across heading
      skid: 0,            // 0..1 drift intensity this frame
      smoke: 0,           // smoke to emit this frame
      topSpeed: opts.topSpeed || 520,
      accel: opts.accel || 430,
      grip: opts.grip || 1,
      isPlayer: !!opts.isPlayer,
      lap: 0,
      gate: 0,            // next gate index to pass
      trackIndex: 0,      // nearest centerline sample
      progress: 0,        // lap * gates + gate + fraction, for ranking
      finished: false,
      finishTime: 0,
      lastLapTime: 0,
      bestLap: 0,
      lapStart: 0,
      prevX: opts.x, prevY: opts.y,
    };
  }

  // One physics step. `input` is {steer:-1..1, throttle:0..1, brake:bool}.
  // Returns nothing; mutates the car and records drift/smoke for the renderer.
  function stepCar(car, input, dt, track) {
    var T = window.DustlineTrack;
    car.prevX = car.x;
    car.prevY = car.y;

    // Smooth the steering toward the input.
    var target = clamp(input.steer, -1, 1);
    car.steer += (target - car.steer) * Math.min(1, dt * 10);
    car.throttle = input.throttle;
    car.braking = !!input.brake;

    var fx = Math.cos(car.angle);
    var fy = Math.sin(car.angle);
    // Decompose velocity into forward and lateral parts.
    var fwd = car.vx * fx + car.vy * fy;
    var lat = car.vx * -fy + car.vy * fx;
    car.speed = fwd;
    car.lateralSpeed = lat;

    var info = T.trackInfo(car.x, car.y, car.trackIndex);
    car.trackIndex = info.index;
    car.offTrack = !info.onAsphalt;

    // Surface: asphalt grips, dirt drags and slides.
    var surfaceGrip = info.onAsphalt ? 1 : 0.45;
    var surfaceDrag = info.onAsphalt ? 0.12 : 0.9;
    var maxSpeed = info.onAsphalt ? car.topSpeed : car.topSpeed * 0.42;

    // Steering: sharper at low speed, and only while moving.
    var speedFactor = clamp(Math.abs(fwd) / 220, 0, 1);
    var steerRate = 2.6 * speedFactor * (fwd >= 0 ? 1 : -1);
    car.angle += car.steer * steerRate * dt * (car.drifting ? 1.25 : 1);

    // Engine and brake forces along the heading.
    if (input.throttle > 0 && fwd < maxSpeed) {
      fwd += car.accel * input.throttle * surfaceGrip * dt;
    }
    if (input.brake) {
      if (fwd > 20) fwd -= 640 * dt;
      else fwd -= 260 * dt; // reverse
      if (fwd < -150) fwd = -150;
    }
    // Rolling drag and a soft top-speed clamp.
    fwd -= fwd * surfaceDrag * dt;
    if (fwd > maxSpeed) fwd = Math.max(maxSpeed, fwd - 300 * dt);

    // Grip pulls lateral velocity toward zero; drifting breaks it loose.
    var hardSteer = Math.abs(car.steer) > 0.75 && Math.abs(fwd) > 260;
    car.drifting = hardSteer && info.onAsphalt;
    var gripRate = car.drifting ? 2.2 : 9.0 * surfaceGrip * car.grip;
    lat -= lat * Math.min(1, gripRate * dt);
    // A drifting car keeps sliding sideways: feed some lateral velocity.
    if (car.drifting) {
      lat += car.steer * 90 * dt;
    }
    car.skid = car.drifting ? clamp(Math.abs(lat) / 160, 0, 1) : 0;
    car.smoke = (car.drifting || !info.onAsphalt) && Math.abs(fwd) > 120
      ? clamp(Math.abs(lat) / 120 + (info.onAsphalt ? 0 : 0.5), 0, 1) : 0;

    // Recompose velocity and integrate.
    var nfx = Math.cos(car.angle);
    var nfy = Math.sin(car.angle);
    car.vx = nfx * fwd + -nfy * lat;
    car.vy = nfy * fwd + nfx * lat;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Soft wall: far outside the runoff the canyon pushes the car back.
    var info2 = T.trackInfo(car.x, car.y, car.trackIndex);
    if (!info2.onRunoff) {
      var push = info2.dist - (T.HALF_WIDTH + T.RUNOFF);
      var s = T.SAMPLES[info2.index];
      var lx = -s.ny;
      var ly = s.nx;
      var side = info2.lateral >= 0 ? 1 : -1;
      car.x -= lx * side * Math.min(push, 12);
      car.y -= ly * side * Math.min(push, 12);
      // Kill only the outward velocity: the car slides along the canyon
      // wall instead of getting pinned against it.
      var vn = car.vx * lx * side + car.vy * ly * side;
      if (vn > 0) {
        car.vx -= lx * side * vn * 1.4;
        car.vy -= ly * side * vn * 1.4;
      }
    }
    car.speed = fwd;
    car.lateralSpeed = lat;
  }

  // Circle collision between two cars: push apart and exchange a little speed.
  function collide(a, b) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var d = Math.hypot(dx, dy);
    var min = 30;
    if (d <= 0.01 || d >= min) return;
    var push = (min - d) / 2;
    var nx = dx / d;
    var ny = dy / d;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    var avg = (a.speed + b.speed) / 2;
    a.speed = avg * 0.92;
    b.speed = avg * 0.92;
  }

  window.DustlineCar = {
    makeCar: makeCar,
    stepCar: stepCar,
    collide: collide,
    wrapAngle: wrapAngle,
    clamp: clamp,
  };
})();
