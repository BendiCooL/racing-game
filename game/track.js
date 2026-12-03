// track.js — Dustline GP circuit: centerline, checkpoints, on-track tests.
// The track is a closed Catmull-Rom loop sampled into a dense polyline. All
// geometry (racing line, gates, start line, curvature) derives from it.

(function () {
  'use strict';

  // Control points of the canyon loop, clockwise, on the 1280x720 canvas.
  // The bottom straight holds the start/finish line.
  var CONTROL = [
    [640, 648], [380, 648], [185, 622], [122, 486], [168, 322],
    [332, 214], [560, 172], [818, 182], [1018, 262], [1142, 402],
    [1102, 560], [902, 644],
  ];

  var HALF_WIDTH = 34;      // asphalt half-width in px
  var RUNOFF = 26;          // dirt shoulder beyond the asphalt edge
  var SAMPLES_PER_SEGMENT = 48;

  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ];
  }

  // Dense samples around the loop, each with a heading and a curvature estimate.
  function buildSamples() {
    var pts = [];
    var n = CONTROL.length;
    for (var s = 0; s < n; s++) {
      var p0 = CONTROL[(s - 1 + n) % n];
      var p1 = CONTROL[s];
      var p2 = CONTROL[(s + 1) % n];
      var p3 = CONTROL[(s + 2) % n];
      for (var k = 0; k < SAMPLES_PER_SEGMENT; k++) {
        pts.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
      }
    }
    var samples = [];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[(i - 1 + pts.length) % pts.length];
      var b = pts[(i + 1) % pts.length];
      var dx = b[0] - a[0];
      var dy = b[1] - a[1];
      var len = Math.hypot(dx, dy) || 1;
      var c = pts[(i + 2) % pts.length];
      var d = pts[(i - 2 + pts.length) % pts.length];
      var a1 = Math.atan2(b[1] - pts[i][1], b[0] - pts[i][0]);
      var a0 = Math.atan2(pts[i][1] - a[1], pts[i][0] - a[0]);
      var turn = a1 - a0;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      samples.push({
        x: pts[i][0], y: pts[i][1],
        nx: dx / len, ny: dy / len,
        curve: Math.abs(turn),
      });
    }
    return samples;
  }

  var SAMPLES = buildSamples();
  var TOTAL = SAMPLES.length;

  // Eight gates spread evenly around the loop; gate 0 is the start/finish line.
  var GATE_COUNT = 8;
  var GATES = [];
  for (var g = 0; g < GATE_COUNT; g++) {
    GATES.push(Math.floor((g * TOTAL) / GATE_COUNT));
  }

  function dist2(ax, ay, bx, by) {
    var dx = ax - bx;
    var dy = ay - by;
    return dx * dx + dy * dy;
  }

  // Nearest sample index to (x, y), searching locally around a hint index.
  function nearestIndex(x, y, hint) {
    var center = hint || 0;
    var best = center;
    var bestD = Infinity;
    var span = 40;
    for (var k = -span; k <= span; k++) {
      var i = (center + k + TOTAL) % TOTAL;
      var d = dist2(x, y, SAMPLES[i].x, SAMPLES[i].y);
      if (d < bestD) { bestD = d; best = i; }
    }
    // If the local search landed far away, the hint was stale: do a full scan.
    if (bestD > 120 * 120) {
      for (var j = 0; j < TOTAL; j++) {
        var dd = dist2(x, y, SAMPLES[j].x, SAMPLES[j].y);
        if (dd < bestD) { bestD = dd; best = j; }
      }
    }
    return best;
  }

  // Signed lateral offset from the centerline at the nearest sample.
  function trackInfo(x, y, hint) {
    var i = nearestIndex(x, y, hint);
    var s = SAMPLES[i];
    var dx = x - s.x;
    var dy = y - s.y;
    var lateral = dx * -s.ny + dy * s.nx; // +ve = left of travel direction
    var along = dx * s.nx + dy * s.ny;
    var dist = Math.abs(lateral);
    return {
      index: i,
      lateral: lateral,
      along: along,
      dist: dist,
      onAsphalt: dist <= HALF_WIDTH,
      onRunoff: dist <= HALF_WIDTH + RUNOFF,
      heading: Math.atan2(s.ny, s.nx),
      curve: s.curve,
    };
  }

  // Point on the racing line `ahead` samples past index i, with a lateral offset.
  function pointAhead(i, ahead, lateral) {
    var s = SAMPLES[(i + ahead + TOTAL) % TOTAL];
    return {
      x: s.x + -s.ny * lateral,
      y: s.y + s.nx * lateral,
      heading: Math.atan2(s.ny, s.nx),
      curve: s.curve,
    };
  }

  // Curvature ahead of index i (max over the next `ahead` samples).
  function maxCurveAhead(i, ahead) {
    var m = 0;
    for (var k = 0; k < ahead; k++) {
      var c = SAMPLES[(i + k) % TOTAL].curve;
      if (c > m) m = c;
    }
    return m;
  }

  window.DustlineTrack = {
    SAMPLES: SAMPLES,
    TOTAL: TOTAL,
    HALF_WIDTH: HALF_WIDTH,
    RUNOFF: RUNOFF,
    GATES: GATES,
    GATE_COUNT: GATE_COUNT,
    trackInfo: trackInfo,
    nearestIndex: nearestIndex,
    pointAhead: pointAhead,
    maxCurveAhead: maxCurveAhead,
    startPoint: function () {
      var s = SAMPLES[0];
      return { x: s.x, y: s.y, heading: Math.atan2(s.ny, s.nx) };
    },
  };
})();
