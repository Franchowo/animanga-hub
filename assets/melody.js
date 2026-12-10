// Melodías originales para las fichas de manga, compuestas en el navegador (Web Audio, sin archivos).
// Cada ficha tiene un "mood" y una semilla: la misma ficha suena siempre igual, cada manga distinto.
window.Melody = (function () {
  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    harmonic: [0, 2, 3, 5, 7, 8, 11],
    dorian: [0, 2, 3, 5, 7, 9, 10]
  };
  // prog = grados de la escala (0 = I), un acorde por compás
  const MOODS = {
    tender:      { label: "Tender",      scale: "major",    prog: [3, 4, 2, 5], bpm: 74,  drums: 1, arp: 1, density: .45, lead: "keys",  bright: 1600 },
    bittersweet: { label: "Bittersweet", scale: "major",    prog: [5, 3, 0, 4], bpm: 82,  drums: 1, arp: 1, density: .5,  lead: "keys",  bright: 1400 },
    melancholic: { label: "Melancholic", scale: "minor",    prog: [0, 5, 2, 6], bpm: 60,  drums: 0, arp: 1, density: .32, lead: "piano", bright: 1000 },
    hopeful:     { label: "Hopeful",     scale: "major",    prog: [0, 4, 5, 3], bpm: 98,  drums: 2, arp: 1, density: .6,  lead: "keys",  bright: 2200 },
    playful:     { label: "Playful",     scale: "major",    prog: [0, 5, 1, 4], bpm: 116, drums: 2, arp: 0, density: .7,  lead: "pluck", bright: 2600 },
    mysterious:  { label: "Mysterious",  scale: "harmonic", prog: [0, 5, 3, 4], bpm: 84,  drums: 1, arp: 0, density: .38, lead: "bell",  bright: 900 },
    nostalgic:   { label: "Nostalgic",   scale: "dorian",   prog: [0, 3, 6, 3], bpm: 70,  drums: 1, arp: 1, density: .42, lead: "keys",  bright: 1200 }
  };
  const byScore = s => (s = +s || 5) >= 8 ? "hopeful" : s >= 6 ? "tender" : s >= 4 ? "bittersweet" : "melancholic";

  function hash(str) { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
  function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // Parámetros de una ficha: su mood (o uno según la nota) y una semilla estable
  function forEntry(e) {
    const mood = MOODS[e?.melody?.mood] ? e.melody.mood : byScore(e?.score);
    return { mood, seed: e?.melody?.seed ?? hash(e?.id || e?.title || "") };
  }

  // Compone 8 compases: frase A (4) + A' (4) que resuelve en la tónica
  function compose(m, r) {
    const sc = SCALES[m.scale], root = 57 + Math.floor(r() * 7);           // La3 … Mib4
    const note = (deg, oct = 0) => root + 12 * (oct + Math.floor(deg / 7)) + sc[((deg % 7) + 7) % 7];
    const chords = m.prog.map(d => [0, 2, 4, 6].map(k => d + k));          // séptimas diatónicas (en grados)
    const rhythm = [];                                                      // 4 compases × 16 semicorcheas
    for (let b = 0; b < 4; b++) {
      const bar = new Array(16).fill(0);
      for (let s = 0; s < 16; s += 2) {
        const strong = s % 8 === 0, mid = s % 4 === 0;
        if (r() < (strong ? .85 : mid ? m.density : m.density * .55)) bar[s] = 1;
        else if (m.density > .55 && r() < .2) bar[s + 1] = 1;
      }
      if (b === 3) { bar.fill(0, 9); bar[8] = 1; }                          // final de frase largo
      rhythm.push(bar);
    }
    const lead = []; let prev = 7 + 2;                                      // empieza cerca de la 3ª superior
    const phrase = (second) => {
      for (let b = 0; b < 4; b++) {
        const ch = chords[b].map(d => d + 7);
        for (let s = 0; s < 16; s++) {
          if (!rhythm[b][s]) continue;
          let deg;
          if (s === 0 || s === 8) deg = ch.reduce((a, c) => Math.abs(c - prev) < Math.abs(a - prev) ? c : a);
          else deg = prev + [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)];
          if (second && b === 3 && s === 8) deg = 7;                        // resuelve en la tónica
          deg = Math.max(3, Math.min(13, deg)); prev = deg;
          let len = 2; while (s + len < 16 && !rhythm[b][s + len] && len < 8) len += 2;
          lead.push({ bar: b + (second ? 4 : 0), step: s, midi: note(deg), len });
        }
      }
    };
    phrase(false);
    const keep = lead.length; prev = 9; phrase(true);
    // A' repite la frase A en los dos primeros compases (motivo reconocible)
    const a2 = lead.slice(0, keep).filter(n => n.bar < 2).map(n => ({ ...n, bar: n.bar + 4 }));
    const rest = lead.slice(keep).filter(n => n.bar >= 6);
    return { root, note, chords: [...chords, ...chords], lead: [...lead.slice(0, keep), ...a2, ...rest] };
  }

  let current = null;
  const TARGET_RMS = .085;
  // Ganancia inicial de cada mood (medida), para que suene a su nivel desde el primer segundo
  const LEVEL_START = { tender: 1.14, bittersweet: 1.24, melancholic: 1.28, hopeful: 1.02, playful: 1.28, mysterious: 1.26, nostalgic: 1.19 };

  function play(params, { volume = .5, level: targetLevel = 1 } = {}) {
    stop(0);
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const m = MOODS[params.mood] || MOODS.tender, r = rng(params.seed >>> 0 || 1);
    const song = compose(m, r);
    const ctx = new AC({ latencyHint: "interactive" }), out = ctx.createGain(), comp = ctx.createDynamicsCompressor();
    // Nivelador automático: mide el volumen y ajusta la ganancia para que todas las melodías
    // suenen igual de fuertes (y a la par que las OST de YouTube)
    const level = ctx.createGain(), meter = ctx.createAnalyser(); meter.fftSize = 2048;
    out.gain.value = 0; out.connect(comp); comp.connect(meter); comp.connect(level); level.connect(ctx.destination);
    level.gain.value = (LEVEL_START[params.mood] || 1) * targetLevel;
    out.gain.setValueAtTime(0, ctx.currentTime); out.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.5);   // fundido de entrada
    const buf = new Float32Array(meter.fftSize); let avg = 0;
    const agc = setInterval(() => {
      meter.getFloatTimeDomainData(buf);
      let sum = 0; for (const x of buf) sum += x * x;
      const rms = Math.sqrt(sum / buf.length);
      if (rms < .004) return;                                   // silencio o en mute: no tocar
      avg = avg ? avg * .85 + rms * .15 : rms;
      const g = Math.min(2.5, Math.max(.1, TARGET_RMS * targetLevel / avg));
      level.gain.setTargetAtTime(g, ctx.currentTime, .6);
    }, 120);
    // Reverb: impulso de ruido que decae
    const verb = ctx.createConvolver(), len = ctx.sampleRate * 3, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    verb.buffer = ir; const wet = ctx.createGain(); wet.gain.value = .35; verb.connect(wet); wet.connect(out);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

    function voice(t, f, dur, { type = "triangle", gain = .1, attack = .01, release = .8, cutoff = 3000, send = .4, detune = 0 } = {}) {
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = type; o.frequency.value = f; o.detune.value = detune;
      lp.type = "lowpass"; lp.frequency.value = cutoff;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack);
      g.gain.setTargetAtTime(0, t + Math.max(attack, dur), release / 4);
      o.connect(lp); lp.connect(g); g.connect(out);
      if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(verb); }
      o.start(t); o.stop(t + dur + release * 1.5);
    }
    function lead(t, f, dur) {
      const k = m.lead;
      if (k === "piano") { voice(t, f, .05, { gain: .09, release: dur * 1.6 + .6, cutoff: 2200 }); voice(t, f * 2, .03, { type: "sine", gain: .025, release: .5 }); }
      else if (k === "bell") { voice(t, f, .02, { type: "sine", gain: .08, release: 1.6, send: .6 }); voice(t, f * 3.01, .01, { type: "sine", gain: .02, release: .6, send: .6 }); }
      else if (k === "pluck") voice(t, f, Math.min(dur, .12), { type: "square", gain: .035, release: .25, cutoff: 1800, send: .25 });
      else { voice(t, f, dur * .9, { gain: .075, attack: .02, release: .5, cutoff: 2600 }); voice(t, f, dur * .9, { type: "sine", gain: .03, detune: 6, release: .5 }); }
    }
    function drum(t, kind) {
      const g = ctx.createGain(); g.connect(out);
      if (kind === "kick") {
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + .18);
        g.gain.setValueAtTime(.32, t); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(g); o.start(t); o.stop(t + .4);
      } else {
        const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(); n.buffer = noise;
        f.type = kind === "hat" ? "highpass" : "bandpass"; f.frequency.value = kind === "hat" ? 7000 : 1800;
        const v = kind === "hat" ? .035 : .07, d = kind === "hat" ? .05 : .16;
        g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); n.connect(f); f.connect(g); n.start(t); n.stop(t + d + .05);
      }
    }

    const step = 60 / m.bpm / 4; let next = ctx.currentTime + .05, idx = 0;
    const byStep = new Map(); song.lead.forEach(n => byStep.set(n.bar * 16 + n.step, n));
    function schedule() {
      while (next < ctx.currentTime + .25) {
        const pos = idx % 128, bar = Math.floor(pos / 16), s = pos % 16, t = next, chord = song.chords[bar];
        const swing = s % 2 ? step * .12 : 0;
        if (s === 0) {   // pad + bajo
          chord.forEach((d, i) => [-7, 7].forEach(dt => voice(t, hz(song.note(d)), step * 15, { type: "sawtooth", gain: .018 - i * .002, attack: idx ? .9 : .15, release: 1.2, cutoff: m.bright * .55, send: .5, detune: dt })));
          voice(t, hz(song.note(chord[0], -1)), step * 7, { type: "sine", gain: .13, attack: .02, release: .3, cutoff: 400, send: 0 });
        }
        if (s === 8) voice(t, hz(song.note(chord[m.scale === "major" ? 0 : 2], -1)), step * 6, { type: "sine", gain: .09, release: .3, cutoff: 400, send: 0 });
        if (m.arp && s % 2 === 0) {
          const order = [0, 1, 2, 3, 2, 1, 0, 2];
          voice(t + swing, hz(song.note(chord[order[(s / 2) % 8]], 1)), step, { type: "sine", gain: .022, release: .35, send: .6 });
        }
        if (m.drums && idx >= 16) {
          if (s === 0 || (m.drums > 1 && s === 10)) drum(t, "kick");
          if (s === 4 || s === 12) drum(t, "snare");
          if (s % 2 === 0 && (m.drums > 1 || s % 4 === 2)) drum(t + swing, "hat");
        }
        const n = byStep.get(pos);   // el tema suena desde el primer instante
        if (n) lead(t + swing, hz(n.midi + (idx >= 256 && Math.floor(idx / 128) % 2 ? 12 : 0)), n.len * step);
        next += step; idx++;
      }
    }
    const timer = setInterval(schedule, 40); schedule();
    current = { ctx, out, timer, agc, volume };
    return current;
  }

  function stop(fade = .8) {
    const c = current; current = null;
    if (!c) return;
    clearInterval(c.timer); clearInterval(c.agc);
    const t = c.ctx.currentTime;
    c.out.gain.cancelScheduledValues(t); c.out.gain.setValueAtTime(c.out.gain.value, t); c.out.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => c.ctx.close().catch(() => {}), fade * 1000 + 100);
  }
  function setMuted(muted) {
    if (!current) return;
    const g = current.out.gain, t = current.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(muted ? 0 : current.volume, t + .3);
  }

  return { MOODS, forEntry, play, stop, setMuted, byScore };
})();
