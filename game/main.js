// main.js — Dustline GP game loop: states, input, laps, positions.
// Title -> countdown -> racing (3 laps) -> finish. Keyboard + mouse.
// Exposes window.__dustline for play-testing and screenshots.

(function () {
  'use strict';

  var T = window.DustlineTrack;
  var R = window.DustlineRender;
  var C = window.DustlineCar;
  var AI = window.DustlineAI;

  var LAPS = 3;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var sound = window.DustlineAudio.makeSound();

  var keys = {};
  var mouse = { x: 0, y: 0, clicked: false };

  var state = 'title'; // title | countdown | racing | finished
  var countT = 0;
  var countShown = 4;
  var raceTime = 0;
  var skids = [];
  var puffs = [];
  var shake = 0;

  var player;
  var rivals = [];
  var drivers = [];
  var cars = [];
  var playerDriver = null;
  var autoDrive = false; // play-test hook: the AI drives the player car

  function gridSpot(i) {
    // Staggered grid behind the start line: two rows, player at the back.
    var s = T.startPoint();
    var row = Math.floor(i / 2);
    var side = i % 2 === 0 ? -1 : 1;
    var back = 26 + row * 34;
    var lat = side * 15;
    return {
      x: s.x - Math.cos(s.heading) * back + -Math.sin(s.heading) * lat,
      y: s.y - Math.sin(s.heading) * back + Math.cos(s.heading) * lat,
      angle: s.heading,
    };
  }

  function resetRace() {
    var defs = [
      { name: 'You', color: '#ff7a1a', accent: '#ffd23e', kind: 'dart', number: 7, isPlayer: true, topSpeed: 528, accel: 440 },
      { name: 'Vex', color: '#2e9be6', accent: '#bfe6ff', kind: 'gt', number: 12, topSpeed: 512, accel: 420 },
      { name: 'Mira', color: '#e62e6b', accent: '#ffc2d6', kind: 'arrow', number: 23, topSpeed: 522, accel: 430 },
      { name: 'Bram', color: '#37b24d', accent: '#d3f9d8', kind: 'hauler', number: 4, topSpeed: 502, accel: 415 },
    ];
    cars = [];
    rivals = [];
    drivers = [];
    skids = [];
    puffs = [];
    raceTime = 0;
    for (var i = 0; i < defs.length; i++) {
      var spot = gridSpot(i);
      var car = C.makeCar({
        name: defs[i].name, color: defs[i].color, accent: defs[i].accent,
        kind: defs[i].kind, number: defs[i].number, isPlayer: defs[i].isPlayer,
        topSpeed: defs[i].topSpeed, accel: defs[i].accel,
        x: spot.x, y: spot.y, angle: spot.angle,
      });
      car.trackIndex = T.nearestIndex(car.x, car.y, 0);
      car.gate = 1; // the car starts on the line; the next gate to pass is 1
      cars.push(car);
      if (car.isPlayer) {
        playerDriver = AI.makeDriver(car, { offset: 0, skill: 1, wobble: 0.25 });
      }
      if (car.isPlayer) player = car;
      else {
        rivals.push(car);
        drivers.push(AI.makeDriver(car, {
          offset: (i - 1.5) * 9,
          skill: 0.86 + (i % 3) * 0.05,
          wobble: 0.6 + (i % 2) * 0.5,
        }));
      }
    }
  }

  function playerInput() {
    var steer = 0;
    if (keys['arrowleft'] || keys['a']) steer -= 1;
    if (keys['arrowright'] || keys['d']) steer += 1;
    var throttle = 0;
    if (keys['arrowup'] || keys['w']) throttle = 1;
    var brake = !!(keys['arrowdown'] || keys['s']);
    return { steer: steer, throttle: throttle, brake: brake };
  }

  // Gate + lap bookkeeping. The car starts on the line with gate 1 next;
  // a lap completes when it crosses the start line after passing gates 1-7.
  function updateLap(car, now) {
    var info = T.trackInfo(car.x, car.y, car.trackIndex);
    car.trackIndex = info.index;
    var gateIdx = Math.floor((info.index / T.TOTAL) * T.GATE_COUNT) % T.GATE_COUNT;
    if (gateIdx === 0 && car.gate === 0) {
      // Crossed the line with every gate passed: a full loop is done.
      car.lap++;
      var lapTime = now - car.lapStart;
      car.lastLapTime = lapTime;
      if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = now;
      car.gate = 1;
      if (car.isPlayer) sound.lapChime();
      if (car.lap >= LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = now;
        if (car.isPlayer) {
          state = 'finished';
          sound.fanfare();
        }
      }
    } else if (gateIdx === car.gate) {
      car.gate = (car.gate + 1) % T.GATE_COUNT;
    }
    // Progress for ranking: laps + gates + fraction, continuous across the
    // start line (a car just behind the line and one just past it rank close).
    var scaled = (info.index / T.TOTAL) * T.GATE_COUNT;
    var frac = scaled - Math.floor(scaled);
    car.progress = car.lap * T.GATE_COUNT + ((gateIdx + 1) % T.GATE_COUNT) + frac;
  }

  function positionOf(car) {
    var pos = 1;
    for (var i = 0; i < cars.length; i++) {
      if (cars[i] !== car && cars[i].progress > car.progress) pos++;
    }
    return pos;
  }

  function recordSkids(car) {
    if (!car.drifting && !car.offTrack) return;
    if (Math.abs(car.speed) < 100) return;
    var bx = Math.cos(car.angle);
    var by = Math.sin(car.angle);
    var lx = -by;
    var ly = bx;
    for (var s = -1; s <= 1; s += 2) {
      skids.push({
        x1: car.prevX + lx * s * 8, y1: car.prevY + ly * s * 8,
        x2: car.x + lx * s * 8, y2: car.y + ly * s * 8,
        a: 0.9,
      });
    }
    if (skids.length > 900) skids.splice(0, skids.length - 900);
  }

  function spawnDust(car) {
    if (car.smoke <= 0) return;
    if (Math.random() > car.smoke * 0.7) return;
    puffs.push({
      x: car.x - Math.cos(car.angle) * 14 + (Math.random() - 0.5) * 14,
      y: car.y - Math.sin(car.angle) * 14 + (Math.random() - 0.5) * 14,
      r: 3 + Math.random() * 7,
      a: 0.8,
    });
    if (puffs.length > 220) puffs.splice(0, puffs.length - 220);
  }

  function startCountdown() {
    resetRace();
    state = 'countdown';
    countT = 0;
    countShown = 4;
    sound.unlock();
    sound.setEngine(0, 0);
  }

  function update(dt) {
    if (state === 'countdown') {
      countT += dt;
      var n = 3 - Math.floor(countT);
      if (n !== countShown) {
        countShown = n;
        if (n > 0) sound.countBeep(false);
        else if (n === 0) sound.countBeep(true);
      }
      if (countT >= 3.15) {
        state = 'racing';
        for (var i = 0; i < cars.length; i++) cars[i].lapStart = 0;
      }
      return;
    }
    if (state !== 'racing') return;
    raceTime += dt;

    var input = autoDrive
      ? AI.driveAI(playerDriver, dt, raceTime, player.progress)
      : playerInput();
    C.stepCar(player, input, dt, T);
    recordSkids(player);
    spawnDust(player);
    for (var d = 0; d < drivers.length; d++) {
      var drv = drivers[d];
      var aiInput = AI.driveAI(drv, dt, raceTime, player.progress);
      C.stepCar(drv.car, aiInput, dt, T);
      recordSkids(drv.car);
      spawnDust(drv.car);
    }
    for (var a = 0; a < cars.length; a++) {
      for (var b = a + 1; b < cars.length; b++) C.collide(cars[a], cars[b]);
    }
    for (var c = 0; c < cars.length; c++) updateLap(cars[c], raceTime);

    // Skid marks fade very slowly; dust puffs grow and fade fast.
    for (var s = 0; s < skids.length; s++) skids[s].a *= (1 - dt * 0.02);
    for (var p = puffs.length - 1; p >= 0; p--) {
      puffs[p].r += dt * 14;
      puffs[p].a -= dt * 1.6;
      if (puffs[p].a <= 0) puffs.splice(p, 1);
    }
    sound.setEngine(Math.abs(player.speed) / player.topSpeed, player.throttle);
    sound.setSkid(player.skid);
    if (shake > 0) shake = Math.max(0, shake - dt * 30);
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    R.drawBackground(ctx);
    R.drawTrack(ctx);
    R.drawSkids(ctx, skids);
    // Back-to-front: farthest car first.
    var order = cars.slice().sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < order.length; i++) R.drawCar(ctx, order[i]);
    R.drawDust(ctx, puffs);
    ctx.restore();

    var pos = positionOf(player);
    var frac = (player.trackIndex / T.TOTAL + player.lap) / LAPS;
    R.drawHUD(ctx, {
      lap: Math.min(player.lap + 1, LAPS),
      laps: LAPS,
      speed: player.speed,
      pos: pos,
      total: cars.length,
      time: raceTime,
      best: player.bestLap,
      lapProgress: Math.max(0, Math.min(1, frac)),
    });

    if (state === 'title') {
      ctx.fillStyle = 'rgba(24,16,10,0.62)';
      ctx.fillRect(0, 0, 1280, 720);
      R.drawCenterText(ctx, [
        { font: 'bold 84px sans-serif', color: '#ffb347', text: 'DUSTLINE GP', dy: -120 },
        { font: 'bold 28px sans-serif', color: '#f5efe2', text: 'A canyon circuit. Four cars. Three laps. No brakes till the hairpin.', dy: -48 },
        { font: '22px sans-serif', color: '#ffe9c4', text: 'Arrows / WASD to drive  •  brake early for the corners  •  dirt is slow, asphalt is fast', dy: 8 },
        { font: '22px sans-serif', color: '#ffe9c4', text: 'Beat Vex, Mira and Bram to the line — the field stays close till the end.', dy: 44 },
        { font: 'bold 30px sans-serif', color: '#fff', text: 'Press ENTER or CLICK to start', dy: 108 },
        { font: '18px sans-serif', color: '#d8c9a8', text: 'M toggles sound  •  R restarts the race', dy: 150 },
      ], 360);
    } else if (state === 'countdown') {
      var label = countShown > 0 ? String(countShown) : 'GO!';
      ctx.fillStyle = countShown > 0 ? '#ffb347' : '#7CFC00';
      ctx.font = 'bold 120px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 640, 300);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('Lights out — go!', 640, 420);
    } else if (state === 'finished') {
      ctx.fillStyle = 'rgba(24,16,10,0.66)';
      ctx.fillRect(0, 0, 1280, 720);
      var place = positionOf(player);
      var word = place === 1 ? 'YOU WIN!' : place === 2 ? '2ND PLACE' : place === 3 ? '3RD PLACE' : '4TH PLACE';
      R.drawCenterText(ctx, [
        { font: 'bold 72px sans-serif', color: place === 1 ? '#ffd23e' : '#f5efe2', text: word, dy: -110 },
        { font: 'bold 30px sans-serif', color: '#f5efe2', text: 'Total time  ' + R.fmtTime(player.finishTime), dy: -30 },
        { font: '26px sans-serif', color: '#ffe9c4', text: 'Best lap  ' + R.fmtTime(player.bestLap) + '    •    Last lap  ' + R.fmtTime(player.lastLapTime), dy: 16 },
        { font: '22px sans-serif', color: '#ffe9c4', text: 'Vex, Mira and Bram finished right behind — or ahead of — you.', dy: 62 },
        { font: 'bold 28px sans-serif', color: '#fff', text: 'Press R or CLICK to race again', dy: 118 },
      ], 360);
    }
  }

  var last = 0;
  function loop(ts) {
    var dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
    last = ts;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function onKey(e) {
    var k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    keys[k] = true;
    sound.unlock();
    if (k === 'enter') {
      if (state === 'title' || state === 'finished') startCountdown();
    } else if (k === 'r') {
      if (state === 'racing' || state === 'finished') startCountdown();
    } else if (k === 'm') {
      sound.toggle();
    }
  }

  function onKeyUp(e) {
    keys[e.key.toLowerCase()] = false;
  }

  function onClick(e) {
    sound.unlock();
    var rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.clicked = true;
    if (state === 'title' || state === 'finished') startCountdown();
  }

  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onClick);

  resetRace();
  requestAnimationFrame(loop);

  // Play-test hook: state inspection and scripted shortcuts for screenshots.
  window.__dustline = {
    get state() { return state; },
    get player() { return player; },
    get cars() { return cars; },
    get raceTime() { return raceTime; },
    get auto() { return autoDrive; },
    set auto(v) { autoDrive = !!v; },
    start: startCountdown,
    warpToLastLap: function () {
      if (state !== 'racing') return;
      // Park the player just before the last gate: a short drive crosses
      // the gate and then the line, completing the final lap.
      var gateIdx = T.GATES[T.GATE_COUNT - 1];
      var s = T.SAMPLES[(gateIdx - 40 + T.TOTAL) % T.TOTAL];
      player.lap = LAPS - 1;
      player.gate = T.GATE_COUNT - 1;
      player.lapStart = raceTime;
      player.trackIndex = (gateIdx - 40 + T.TOTAL) % T.TOTAL;
      player.x = s.x;
      player.y = s.y;
      player.angle = Math.atan2(s.ny, s.nx);
      player.vx = Math.cos(player.angle) * 320;
      player.vy = Math.sin(player.angle) * 320;
    },
  };
})();
