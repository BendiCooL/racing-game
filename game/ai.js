// ai.js — Dustline GP rival drivers: follow the racing line, brake for
// corners, and rubber-band gently so the field stays close all race.

(function () {
  'use strict';

  var clamp = window.DustlineCar.clamp;
  var wrapAngle = window.DustlineCar.wrapAngle;

  // Per-car personality: racing-line offset, cornering caution, top speed.
  function makeDriver(car, opts) {
    return {
      car: car,
      offset: opts.offset || 0,        // lateral offset from the centerline
      skill: opts.skill || 1,          // 0..1, scales corner speed
      aggression: opts.aggression || 0.5,
      wobble: opts.wobble || 0,
      wobblePhase: Math.random() * 6.28,
    };
  }

  // Drive one AI car for a frame. Returns the input {steer, throttle, brake}.
  function driveAI(driver, dt, raceTime, playerProgress) {
    var T = window.DustlineTrack;
    var car = driver.car;
    var C = window.DustlineCar;

    // Look ahead further the faster we go, and aim at the racing line.
    var speed = Math.abs(car.speed);
    var lookAhead = Math.floor(6 + speed / 22);
    driver.wobblePhase += dt * 0.9;
    var wob = Math.sin(driver.wobblePhase) * driver.wobble * 8;
    var target = T.pointAhead(car.trackIndex, lookAhead, driver.offset + wob);

    // Corner speed: slow for the bend ahead, faster on the straights.
    var curveAhead = T.maxCurveAhead(car.trackIndex, Math.floor(lookAhead * 1.4));
    var cornerSpeed = 540 - curveAhead * 5200;
    cornerSpeed = clamp(cornerSpeed, 200, 540);
    var targetSpeed = cornerSpeed * (0.82 + 0.18 * driver.skill);

    // Rubber-band: a rival far behind the player finds a little extra pace,
    // one far ahead eases off, so the field stays close to the end.
    if (playerProgress !== undefined) {
      var gap = playerProgress - car.progress;
      if (gap > 2.5) targetSpeed *= 1.09;
      else if (gap < -2.5) targetSpeed *= 0.93;
    }

    // Steer toward the target point.
    var want = Math.atan2(target.y - car.y, target.x - car.x);
    var diff = wrapAngle(want - car.angle);
    var steer = clamp(diff * 2.4, -1, 1);

    // Throttle or brake to hold the target speed.
    var throttle = 0;
    var brake = false;
    if (car.speed < targetSpeed) throttle = 1;
    else if (car.speed > targetSpeed + 30) brake = true;

    // A rival that has spun onto the dirt steers back toward the asphalt.
    var info = T.trackInfo(car.x, car.y, car.trackIndex);
    if (!info.onAsphalt) {
      var toCenter = Math.atan2(
        (T.SAMPLES[car.trackIndex].y - car.y),
        (T.SAMPLES[car.trackIndex].x - car.x)
      );
      var dc = wrapAngle(toCenter - car.angle);
      steer = clamp(dc * 2.0, -1, 1);
      throttle = 0.7;
    }
    return { steer: steer, throttle: throttle, brake: brake };
  }

  window.DustlineAI = {
    makeDriver: makeDriver,
    driveAI: driveAI,
  };
})();
