// audio.js — Dustline GP synthesized sound: WebAudio only, no audio files.
// Engine hum follows speed, skids hiss, and the countdown, laps and finish
// each get their own little beeps. Created on the first user gesture.

(function () {
  'use strict';

  function makeSound() {
    var ctx = null;
    var engineOsc1 = null;
    var engineOsc2 = null;
    var engineGain = null;
    var engineFilter = null;
    var skidGain = null;
    var skidSource = null;
    var enabled = true;

    function ensure() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // Engine: two detuned saws through a lowpass, pitch follows speed.
      engineOsc1 = ctx.createOscillator();
      engineOsc1.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc1.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc1.start();
      engineOsc2.start();
      // Skid: looped noise through a bandpass.
      var len = ctx.sampleRate;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buf;
      skidSource.loop = true;
      var skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidFilter.Q.value = 0.8;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
      return ctx;
    }

    function beep(freq, dur, when, type, vol) {
      if (!ctx || !enabled) return;
      var t = ctx.currentTime + (when || 0);
      var o = ctx.createOscillator();
      o.type = type || 'sine';
      o.frequency.value = freq;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol || 0.18, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.05);
    }

    return {
      unlock: function () {
        ensure();
        if (ctx && ctx.state === 'suspended') ctx.resume();
      },
      setEngine: function (speedRatio, throttle) {
        if (!ctx || !enabled) return;
        var t = ctx.currentTime;
        var freq = 55 + speedRatio * 175 + throttle * 22;
        engineOsc1.frequency.setTargetAtTime(freq, t, 0.06);
        engineOsc2.frequency.setTargetAtTime(freq * 1.494, t, 0.06);
        engineFilter.frequency.setTargetAtTime(420 + speedRatio * 1500, t, 0.08);
        var vol = 0.028 + speedRatio * 0.05 + throttle * 0.02;
        engineGain.gain.setTargetAtTime(vol, t, 0.09);
      },
      setSkid: function (amount) {
        if (!ctx || !enabled) return;
        skidGain.gain.setTargetAtTime(amount * 0.11, ctx.currentTime, 0.05);
      },
      countBeep: function (go) {
        if (go) {
          beep(880, 0.42, 0, 'square', 0.16);
          beep(1320, 0.3, 0.02, 'sine', 0.1);
          beep(110, 0.3, 0, 'sine', 0.2); // low thump under the GO
        } else beep(440, 0.16, 0, 'square', 0.14);
      },
      lapChime: function () {
        beep(660, 0.14, 0, 'sine', 0.16);
        beep(990, 0.22, 0.12, 'sine', 0.16);
      },
      fanfare: function () {
        var notes = [523, 659, 784, 1046];
        for (var i = 0; i < notes.length; i++) {
          beep(notes[i], 0.34, i * 0.13, 'triangle', 0.2);
        }
      },
      toggle: function () {
        enabled = !enabled;
        if (!enabled && ctx) {
          engineGain.gain.value = 0;
          skidGain.gain.value = 0;
        }
        return enabled;
      },
    };
  }

  window.DustlineAudio = { makeSound: makeSound };
})();
