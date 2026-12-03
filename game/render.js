// render.js — Dustline GP canvas drawing: desert, canyon track, cars,
// skid marks, dust, and the HUD. Everything is drawn with Canvas 2D paths;
// there are no image assets.

(function () {
  'use strict';

  var W = 1280;
  var H = 720;
  var HUD_H = 58;

  // Precomputed desert speckles and rocks so the background is stable.
  var speckles = [];
  var rocks = [];
  var cacti = [];
  (function seedScenery() {
    var s = 1234567;
    function rnd() {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    }
    for (var i = 0; i < 420; i++) {
      speckles.push({ x: rnd() * W, y: HUD_H + rnd() * (H - HUD_H), r: 1 + rnd() * 2.2, a: 0.08 + rnd() * 0.16 });
    }
    for (var j = 0; j < 14; j++) {
      rocks.push({ x: 30 + rnd() * (W - 60), y: HUD_H + 20 + rnd() * (H - HUD_H - 40), r: 8 + rnd() * 22, tone: rnd() });
    }
    for (var k = 0; k < 9; k++) {
      cacti.push({ x: 40 + rnd() * (W - 80), y: HUD_H + 30 + rnd() * (H - HUD_H - 60), s: 0.7 + rnd() * 0.7 });
    }
  })();

  function drawBackground(ctx) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e8b878');
    g.addColorStop(0.55, '#dfa55e');
    g.addColorStop(1, '#cf9250');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#c98f4e';
    for (var i = 0; i < speckles.length; i++) {
      var sp = speckles[i];
      ctx.globalAlpha = sp.a;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (var j = 0; j < rocks.length; j++) {
      var r = rocks[j];
      ctx.fillStyle = r.tone > 0.5 ? '#b07a44' : '#a06a38';
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.62, r.tone * 2, 0, 6.2832);
      ctx.fill();
    }
    ctx.strokeStyle = '#3f7a3a';
    ctx.lineWidth = 3;
    ctx.fillStyle = '#4c8a44';
    for (var k = 0; k < cacti.length; k++) {
      var c = cacti[k];
      var h = 26 * c.s;
      ctx.fillRect(c.x - 3 * c.s, c.y - h, 6 * c.s, h);
      ctx.beginPath();
      ctx.moveTo(c.x - 3 * c.s, c.y - h * 0.55);
      ctx.lineTo(c.x - 14 * c.s, c.y - h * 0.55);
      ctx.lineTo(c.x - 14 * c.s, c.y - h * 0.8);
      ctx.lineTo(c.x - 8 * c.s, c.y - h * 0.8);
      ctx.lineTo(c.x - 8 * c.s, c.y - h * 0.6);
      ctx.lineTo(c.x - 3 * c.s, c.y - h * 0.6);
      ctx.closePath();
      ctx.fill();
    }
  }

  function pathOf(ctx, samples) {
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (var i = 1; i < samples.length; i++) ctx.lineTo(samples[i].x, samples[i].y);
    ctx.closePath();
  }

  function drawTrack(ctx) {
    var T = window.DustlineTrack;
    var samples = T.SAMPLES;
    // Dirt runoff.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    pathOf(ctx, samples);
    ctx.strokeStyle = '#b98a52';
    ctx.lineWidth = (T.HALF_WIDTH + T.RUNOFF) * 2;
    ctx.stroke();
    // Asphalt.
    pathOf(ctx, samples);
    ctx.strokeStyle = '#3a3d44';
    ctx.lineWidth = T.HALF_WIDTH * 2;
    ctx.stroke();
    // Center dashes.
    pathOf(ctx, samples);
    ctx.strokeStyle = 'rgba(232,228,216,0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 26]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Red/white curbs where the track bends hard.
    for (var i = 0; i < samples.length; i += 2) {
      var s = samples[i];
      if (s.curve < 0.055) continue;
      var px = -s.ny;
      var py = s.nx;
      var w = T.HALF_WIDTH + 4;
      ctx.strokeStyle = (Math.floor(i / 6) % 2 === 0) ? '#d33' : '#f2f2f2';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s.x + px * w, s.y + py * w);
      ctx.lineTo(s.x + px * (w + 2), s.y + py * (w + 2));
      ctx.stroke();
    }
    // Start/finish checker line across the asphalt at sample 0.
    var s0 = samples[0];
    var nx = -s0.ny;
    var ny = s0.nx;
    for (var r = -4; r < 4; r++) {
      for (var c = 0; c < 2; c++) {
        var on = (r + c) % 2 === 0;
        ctx.fillStyle = on ? '#111' : '#f5f5f5';
        var cx = s0.x + nx * (r * 9) - ny * (c * 9 - 9);
        var cy = s0.y + ny * (r * 9) + nx * (c * 9 - 9);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.atan2(s0.ny, s0.nx));
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.restore();
      }
    }
  }

  // Car silhouettes by kind: dart (long nose), gt (wide), arrow (slim), hauler (chunky).
  function drawCar(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    var body = car.color;
    var dark = car.accent;
    ctx.fillStyle = '#1c1c1c';
    // Wheels: front pair steers with the input.
    var steerA = car.steer * 0.35;
    wheel(ctx, -11, -11, steerA);
    wheel(ctx, -11, 11, steerA);
    wheel(ctx, 11, -11, 0);
    wheel(ctx, 11, 11, 0);
    ctx.fillStyle = body;
    if (car.kind === 'dart') {
      // Long nose, tapered tail.
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(10, -7);
      ctx.lineTo(-12, -8);
      ctx.lineTo(-16, -4);
      ctx.lineTo(-16, 4);
      ctx.lineTo(-12, 8);
      ctx.lineTo(10, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(8, -4);
      ctx.lineTo(8, 4);
      ctx.closePath();
      ctx.fill();
    } else if (car.kind === 'gt') {
      roundRect(ctx, -15, -9, 32, 18, 5);
      ctx.fill();
      ctx.fillStyle = dark;
      roundRect(ctx, -6, -6, 12, 12, 3);
      ctx.fill();
    } else if (car.kind === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(21, 0);
      ctx.lineTo(6, -5);
      ctx.lineTo(-15, -6);
      ctx.lineTo(-15, 6);
      ctx.lineTo(6, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.fillRect(-2, -3, 8, 6);
    } else {
      // hauler: chunky box with a cab.
      roundRect(ctx, -16, -10, 34, 20, 3);
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.fillRect(6, -7, 8, 14);
    }
    // Cockpit + number.
    ctx.fillStyle = '#101418';
    ctx.beginPath();
    ctx.arc(-2, 0, 4.5, 0, 6.2832);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -2, 0.5);
    // Player marker: a small white ring so the eye finds your car.
    if (car.isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, 6.2832);
      ctx.stroke();
    }
    ctx.restore();
  }

  function wheel(ctx, x, y, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSkids(ctx, skids) {
    ctx.lineCap = 'round';
    for (var i = 0; i < skids.length; i++) {
      var s = skids[i];
      ctx.strokeStyle = 'rgba(20,16,12,' + (s.a * 0.5).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
  }

  function drawDust(ctx, puffs) {
    for (var i = 0; i < puffs.length; i++) {
      var p = puffs[i];
      ctx.fillStyle = 'rgba(214,178,128,' + (p.a * 0.55).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.2832);
      ctx.fill();
    }
  }

  function fmtTime(sec) {
    if (!sec || sec <= 0) return '--:--.-';
    var m = Math.floor(sec / 60);
    var s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function drawHUD(ctx, hud) {
    ctx.fillStyle = 'rgba(20,18,16,0.88)';
    ctx.fillRect(0, 0, W, HUD_H);
    ctx.fillStyle = '#f5efe2';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('DUSTLINE GP', 18, HUD_H / 2 + 1);
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    var kmh = Math.round(Math.abs(hud.speed) * 0.42);
    ctx.fillText('LAP ' + hud.lap + '/' + hud.laps, 330, HUD_H / 2);
    ctx.fillStyle = kmh > 180 ? '#ffb347' : '#f5efe2';
    ctx.fillText(kmh + ' km/h', 520, HUD_H / 2);
    ctx.fillStyle = '#f5efe2';
    ctx.fillText('P' + hud.pos + '/' + hud.total, 700, HUD_H / 2);
    ctx.font = '20px sans-serif';
    ctx.fillText(fmtTime(hud.time), 880, HUD_H / 2);
    ctx.fillText('BEST ' + fmtTime(hud.best), 1080, HUD_H / 2);
    // Lap progress bar (thin, under the HUD, never over the road).
    var frac = hud.lapProgress;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, HUD_H - 4, W, 4);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(0, HUD_H - 4, W * frac, 4);
  }

  function drawCenterText(ctx, lines, y0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i];
      ctx.font = L.font;
      ctx.fillStyle = L.color;
      ctx.fillText(L.text, W / 2, y0 + L.dy);
    }
  }

  window.DustlineRender = {
    W: W, H: H, HUD_H: HUD_H,
    drawBackground: drawBackground,
    drawTrack: drawTrack,
    drawCar: drawCar,
    drawSkids: drawSkids,
    drawDust: drawDust,
    drawHUD: drawHUD,
    drawCenterText: drawCenterText,
    fmtTime: fmtTime,
  };
})();
