/* Game flow: start → number of players or online room → dressing room → pick a trail → run → result */
(function () {
  'use strict';
  const T = THREE, S = SkiPose, clamp = S.clamp, $ = id => document.getElementById(id), lerp = (a, b, k) => a + (b - a) * k;
  const TV = /Tizen|SMART-TV|SmartTV|Web0S/i.test(navigator.userAgent), COL = ['#ff5a2c', '#1f5fff'];
  const CATS = [['helmet', 'Helmet', SkiGear.HELMETS], ['jacket', 'Jacket', SkiGear.JACKETS], ['ski', 'Skis', SkiGear.SKIS]];
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  const G = window.SkiGame = { state: 'load', n: 1, players: [], focus: 0, trail: 1, sport: store.get('ski-sport', 1), t: 0, remote: -9 };
  let ren, world, hut, tracker = null, link = null, low = TV, cam = [], over, W = 1, H = 1, pr = 1;

  /* ---------- Sound ---------- */
  /* Everything is synthesised live, there are no sound files. fx = effects, mus = music */
  const snd = { ctx: null, mute: false, step: 0, next: 0,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.ctx = new A(), gain = (v, to) => { const q = c.createGain(); q.gain.value = v; q.connect(to); return q; };
      const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.connect(c.destination); this.out = gain(this.mute ? 0 : 1.6, lim); this.fx = gain(1, this.out); this.mus = gain(0.5, this.out);
      const b = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const loop = (type, f, q) => { const s = c.createBufferSource(), l = c.createBiquadFilter(), v = gain(0, this.fx); s.buffer = b; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; s.connect(l); l.connect(v); s.start(0, Math.random()); return { f: l.frequency, g: v.gain }; }; this.air = loop('bandpass', 300, 0.6); this.glide = loop('lowpass', 700, 0.4); this.edge = loop('bandpass', 3200, 0.8);
    },
    to(p, v) { p.setTargetAtTime(v, this.ctx.currentTime, 0.06); },
    /* v speed in m/s, carve 0..1 edge pressure, ground: skis on the snow */
    wind(v, carve, ground) { if (!this.ctx) return; const k = clamp(v / 26, 0, 1); this.to(this.air.f, 300 + v * 55); this.to(this.air.g, k * 0.15); this.to(this.glide.g, ground ? k * 0.16 : 0); this.to(this.edge.f, 2300 + v * 90); this.to(this.edge.g, ground ? Math.pow(carve || 0, 1.4) * clamp(v / 14, 0, 1) * 0.2 : 0); },
    tone(fr, t, dur, type, vol, bus, end) { const c = this.ctx, o = c.createOscillator(), q = c.createGain(); o.type = type; o.frequency.setValueAtTime(fr, t); if (end) o.frequency.exponentialRampToValueAtTime(end, t + dur); q.gain.setValueAtTime(0.0001, t); q.gain.exponentialRampToValueAtTime(vol, t + 0.012); q.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(q); q.connect(bus || this.fx); o.start(t); o.stop(t + dur + 0.03); },
    hiss(t, dur, type, f0, f1, vol, bus, att) { const c = this.ctx, s = c.createBufferSource(), l = c.createBiquadFilter(), q = c.createGain(); s.buffer = this.noise; s.loop = true; l.type = type; l.Q.value = 0.9; l.frequency.setValueAtTime(f0, t); l.frequency.exponentialRampToValueAtTime(f1, t + dur); q.gain.setValueAtTime(0.0001, t); q.gain.exponentialRampToValueAtTime(vol, t + (att || 0.01)); q.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(l); l.connect(q); q.connect(bus || this.fx); s.start(t, Math.random()); s.stop(t + dur + 0.03); },
    ding(fr, n) { if (!this.ctx) return; for (let i = 0; i < (n || 1); i++) { const t = this.ctx.currentTime + i * 0.09, f = fr * Math.pow(1.26, i); this.tone(f, t, 0.35, 'triangle', 0.16); this.tone(f * 2, t, 0.18, 'sine', 0.04); } },
    back() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(520, t, 0.2, 'triangle', 0.14); this.tone(390, t + 0.1, 0.3, 'triangle', 0.14); } },
    miss() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(260, t, 0.22, 'triangle', 0.13, null, 190); this.tone(190, t + 0.16, 0.32, 'triangle', 0.13, null, 120); } },
    bonk() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(210, t, 0.24, 'sine', 0.34, null, 70); this.hiss(t, 0.12, 'bandpass', 900, 400, 0.18); } },
    whoosh(k) { if (this.ctx) this.hiss(this.ctx.currentTime, 0.45, 'bandpass', 500, 2600, 0.24 * (k || 1), null, 0.12); },
    land() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(130, t, 0.28, 'sine', 0.42, null, 45); this.hiss(t, 0.4, 'lowpass', 2600, 350, 0.3); } },
    cheer() { if (!this.ctx) return; const t = this.ctx.currentTime; this.hiss(t, 2.6, 'bandpass', 900, 1300, 0.2, null, 0.35); this.hiss(t + 0.1, 2.2, 'bandpass', 1900, 2300, 0.09, null, 0.3); for (let i = 0; i < 46; i++) this.hiss(t + 0.15 + Math.random() * 2.2, 0.05, 'bandpass', 1300 + Math.random() * 1400, 1100, 0.1 + Math.random() * 0.07); for (let i = 0; i < 5; i++) { const f = 480 + Math.random() * 380; this.tone(f, t + 0.2 + Math.random() * 1.2, 0.5, 'sine', 0.035, null, f * 1.5); } },
    /* Cheerful endless music with sleigh bells, drums join in on the trail */
    music(st) {
      const c = this.ctx; if (!c) return; this.to(this.out.gain, this.mute ? 0 : 1.6); if (c.state !== 'running') return; const run = st === 'run' || st === 'count'; this.to(this.mus.gain, (run ? 0.42 : 0.5) * (inNet() ? (G.talk ? 0.2 : 0.55) : 1)); if (this.next < c.currentTime) this.next = c.currentTime + 0.05; const E = 60 / 116 / 2, hz = n => 440 * Math.pow(2, (n - 69) / 12), M = this.mus;
      const CH = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60], [60, 64, 67], [52, 55, 59], [53, 57, 60], [55, 59, 62]], ME = [[76, 0, 79, 0, 76, 74, 72, 0], [74, 0, 71, 0, 74, 0, 79, 0], [76, 0, 72, 0, 76, 77, 76, 0], [72, 0, 69, 72, 0, 74, 72, 0], [76, 0, 79, 0, 84, 0, 79, 0], [83, 0, 79, 0, 76, 0, 74, 0], [77, 76, 74, 0, 72, 0, 74, 76], [74, 0, 79, 0, 74, 0, 0, 0]];
      while (this.next < c.currentTime + 0.22) {
        const s = this.step++, b = (s >> 3) % 8, k = s % 8, t = this.next, h = CH[b], sw = k % 2 ? 0.018 : 0, tune = (s >> 6) % 3 !== 2; this.next += E;
        this.tone(hz(h[[0, 2, 1, 2, 0, 2, 1, 2][k]] + (k % 4 === 3 ? 12 : 0)), t + sw, 0.26, 'triangle', 0.09, M); if (k % 4 === 0) this.tone(hz(h[0] - 24 + (k ? 7 : 0)), t, 0.42, 'sine', 0.24, M); if (tune && ME[b][k]) { this.tone(hz(ME[b][k]), t + sw, 0.42, 'sine', 0.12, M); this.tone(hz(ME[b][k] + 12), t + sw, 0.2, 'sine', 0.03, M); }
        this.hiss(t + sw, 0.07, 'highpass', 7600, 8200, k % 2 ? 0.022 : 0.045, M); if (run) { if (k % 4 === 0) this.tone(120, t, 0.16, 'sine', 0.4, M, 42); if (k % 4 === 2) this.hiss(t, 0.13, 'bandpass', 2100, 1500, 0.16, M); }
      }
    } };

  let dotT = null; const dot = () => dotT || (dotT = SkiGear.tex(32, 32, g => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 15); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }));
  /* ---------- Players ---------- */
  function Player(i) {
    this.i = i; this.input = new S.PoseInput(); this.kb = { l: 0, r: 0, d: 0 }; this.gear = store.get('ski-gear-' + i, i ? { helmet: 2, jacket: 1, ski: 1 } : { helmet: 0, jacket: 0, ski: 0 });
    CATS.forEach(c => { if (!(this.gear[c[0]] >= 0 && this.gear[c[0]] < c[2].length)) this.gear[c[0]] = 0; });
    this.sk = new SkiGear.Skier(i ? '#26324a' : '#3a3f4b', i); this.sk.setGear(this.gear); this.mir = new SkiGear.Skier(i ? '#26324a' : '#3a3f4b', i); this.mir.setGear(this.gear); this.step = 0; this.kid = i; trace(this);
    this.cam = new T.PerspectiveCamera(62, 1, 0.1, 7000);
  }
  /* Shadow, ski tracks and snow spray, for local skiers and for online riders */
  function trace(p) {
    p.shadow = new T.Mesh(new T.PlaneGeometry(1.9, 2.3), new T.MeshBasicMaterial({ map: world.blobTex, transparent: true, opacity: low ? 1 : 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); p.shadow.geometry.rotateX(-Math.PI / 2);
    const N = p.tn = 150, tg = new T.BufferGeometry(); p.tp = new Float32Array(N * 12); tg.setAttribute('position', new T.BufferAttribute(p.tp, 3)); const ix = []; for (let k = 0; k < N - 1; k++) [0, 2].forEach(o => { const a = k * 4 + o, b = a + 4; ix.push(a, a + 1, b, b, a + 1, b + 1); }); tg.setIndex(ix); p.track = new T.Mesh(tg, new T.MeshBasicMaterial({ color: '#b7c4d8', transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); p.track.frustumCulled = false;
    const M = 130, sg = new T.BufferGeometry(); p.sp = new Float32Array(M * 3).fill(-999); p.sv = new Float32Array(M * 3); p.sn = 0; sg.setAttribute('position', new T.BufferAttribute(p.sp, 3)); p.spray = new T.Points(sg, new T.PointsMaterial({ color: '#ffffff', size: 0.16, map: dot(), transparent: true, opacity: 0.85, depthWrite: false })); p.spray.frustumCulled = false;
  }
  Player.prototype.ctl = function () { const k = this.kb.r - this.kb.l, p = this.input.visible; return { steer: k || (p ? this.input.steer : 0), crouch: Math.max(this.kb.d, p ? this.input.crouch : 0) }; };
  Player.prototype.reset = function () { Object.assign(this, { s: 2 + 0, d: inNet() ? lane(room.id) : this.i ? 2.2 : (G.n > 1 ? -2.2 : 0), th: 0, v: 0, y: 0, vy: 0, air: false, done: false, st: 0, ks: 0, gates: 0, gateN: 0, streak: 0, best: 0, ducks: 0, duckN: 0, jumps: 0, jumpN: 0, hops: 0, squat: 0, vmax: 0, time: 0, evi: 0, lastTrack: -9, lineOk: 0, lineAll: 0, wait: 0, hopT: -9, low: false, reps: 0, repT: 0, pushes: 0, pushT: -9, camT: 0, trT: 0, tr: '', pop: 0, camS: null }); this.tp.fill(0); this.sp.fill(-999); };

  /* Switch to another character (selectable online) */
  Player.prototype.wear = function (look) {
    if (this.kid === look) return; this.kid = look; const pants = look % 2 ? '#26324a' : '#3a3f4b', a = this.sk.group, b = this.mir.group, on = a.parent; this.sk = new SkiGear.Skier(pants, look); this.mir = new SkiGear.Skier(pants, look); this.sk.setGear(this.gear); this.mir.setGear(this.gear);
    if (on) { on.remove(a); on.add(this.sk.group); } this.stage.remove(b); this.mir.group.position.y = 0.13; this.mir.group.rotation.y = Math.PI; this.stage.add(this.mir.group); this.skis();
  };
  Player.prototype.skis = function () { const r = this.rack; while (r.children.length) r.remove(r.children[0]); [-0.09, 0.09].forEach(x => { const m = SkiGear.ski(this.mir.M); m.rotation.x = Math.PI / 2; m.position.set(x, 1.0, 0); r.add(m); }); r.traverse(o => { o.castShadow = !low; }); };

  const act = () => G.players.slice(0, G.n);
  const stat = (name, data) => { if (window.SkiStats) SkiStats.send(name, data || {}); }, lvl = () => G.sport ? 'sport' : 'easy', control = () => camOn() ? 'camera' : tch() ? 'touch' : 'keyboard';      // analytics.js may be off, missing or blocked

  /* ---------- Dressing room ---------- */
  function buildHut() {
    const s = new T.Scene(), SG = SkiGear; s.add(new T.HemisphereLight('#ffffff', '#c3cde2', 0.72)); const k = s.key = new T.DirectionalLight('#fff0d8', 0.5); s.add(k); s.add(k.target); const rim = new T.DirectionalLight('#bcd4ff', 0.28); rim.position.set(-3, 3, -4); s.add(rim);
    if (!low) { k.castShadow = true; k.shadow.mapSize.set(1024, 1024); const c = k.shadow.camera; c.left = c.bottom = -2.6; c.right = c.top = 2.6; c.near = 1; c.far = 16; k.shadow.bias = -0.0006; k.shadow.normalBias = 0.02; }
    const grad = (a, b) => SG.tex(4, 256, (q, w, h) => { const l = q.createLinearGradient(0, 0, 0, h); l.addColorStop(0, a); l.addColorStop(1, b); q.fillStyle = l; q.fillRect(0, 0, w, h); }), flat = (c, o) => new T.MeshBasicMaterial(Object.assign({ color: c }, o || {})), trees = world.trees.map(t => [t.geometry, t.material]);
    G.players.forEach((p, i) => {
      const g = new T.Group(); g.position.x = i * 60; const bg = new T.Mesh(new T.PlaneGeometry(46, 24), flat('#fff', { map: i ? grad('#1748d8', '#8fb6ff') : grad('#f2481c', '#ffc08a') })); bg.position.set(0, 5, -13); g.add(bg);
      // layered mountain ranges with snow caps
      [[-12, i ? '#3f74f5' : '#ff7a4c', 1.35, 0.9, 3], [-10.8, i ? '#6c96ff' : '#ff9a70', 1, 0.2, 8]].forEach((l, n) => { const top = x => l[2] * (2.2 + 1.5 * Math.sin(x * 0.42 + l[4]) + 0.8 * Math.abs(Math.sin(x * 0.9 + l[4] * 2)) + 0.25 * Math.sin(x * 3.1)) + l[3], sh = new T.Shape(), sn = new T.Shape(); sh.moveTo(-22, -2); for (let x = -22; x <= 22; x += 0.5) sh.lineTo(x, top(x)); sh.lineTo(22, -2); for (let x = -22; x <= 22; x += 0.5) x === -22 ? sn.moveTo(x, top(x)) : sn.lineTo(x, top(x)); for (let x = 22; x >= -22; x -= 0.5) sn.lineTo(x, top(x) - Math.max(0.02, (top(x) - l[2] * 2.6) * 0.42 + 0.16 * Math.sin(x * 5))); const a = new T.Mesh(new T.ShapeGeometry(sh), flat(l[1])), b = new T.Mesh(new T.ShapeGeometry(sn), flat(i ? '#dfe9ff' : '#fff0e6', { transparent: true, opacity: 0.85 - n * 0.2 })); a.position.set(0, -0.6, l[0]); b.position.set(0, -0.6, l[0] + 0.02); g.add(a); g.add(b); });
      const snow = SG.mat('#f7f9fd'), fl = new T.Mesh(new T.CylinderGeometry(11.5, 11.5, 0.5, 64), snow); fl.position.y = -0.25; fl.receiveShadow = !low; g.add(fl); const pod = new T.Mesh(SG.lathe([[0.001, 0.13], [0.9, 0.13], [1.02, 0.11], [1.2, 0.03], [1.42, -0.02]].map(q => [q[0], q[1]]).reverse(), { seg: 48, rings: 24 }), SG.mat('#ffffff', { side: T.DoubleSide })); pod.receiveShadow = !low; g.add(pod); const ring = new T.Mesh(new T.TorusGeometry(1.0, 0.022, 8, 64), SG.gloss(COL[i])); ring.rotation.x = Math.PI / 2; ring.position.y = 0.128; g.add(ring);
      [[-3.4, -4.6, 2, 0.62], [-5.2, -6.2, 3, 0.8], [3.6, -5.4, 3, 0.66], [5.6, -6.6, 2, 0.85], [-2.2, -7.6, 2, 0.6], [2.5, -8, 3, 0.7], [7.6, -7.6, 1, 0.7], [-7.4, -7.4, 0, 0.75]].forEach((q, n) => { const t = new T.Mesh(trees[q[2]][0], trees[q[2]][1]); t.position.set(q[0], -0.05, q[1]); t.rotation.y = n * 1.7; t.scale.setScalar(q[3]); g.add(t); });
      p.mir.group.position.y = 0.13; p.mir.group.rotation.y = Math.PI; g.add(p.mir.group);
      p.stage = g; p.rack = new T.Group(); p.skis(); p.rack.position.set(0.98, 0.05, -0.15); p.rack.scale.setScalar(1.12); g.add(p.rack);
      s.add(g); p.hcam = new T.PerspectiveCamera(36, 1, 0.1, 100); p.hpos = new T.Vector3(0, 1.3, 5); p.htar = new T.Vector3(0, 0.95, 0);
    }); return s;
  }
  function drawHut(dt) {
    act().forEach((p, i) => {
      const vp = view(i), narrow = vp.w / vp.h < 0.75, x = i * 60, st = p.step, k = 1 - Math.exp(-dt * 4), z = narrow ? 1.35 : 1, hy = p.mir.eye();
      const A = [[[0, hy + 0.12, 2.0], [0, hy - 0.2, 0]], [[0.15, 1.45, 3.7], [0.1, 0.72, 0]], [[0.4, 1.95, 5.8], [0.34, 0.58, 0]], [[0.2, 1.4, 5.2], [0.2, 0.5, 0]]][Math.min(st, 3)];
      p.hpos.lerp(new T.Vector3(A[0][0], A[0][1], A[0][2] * z), k); p.htar.lerp(new T.Vector3(A[1][0], A[1][1], 0), k); p.hcam.position.copy(p.hpos); p.hcam.position.x += x; p.hcam.lookAt(p.htar.x + x, p.htar.y, 0);
      p.hcam.aspect = vp.w / vp.h; p.hcam.updateProjectionMatrix(); p.rack.rotation.y = Math.sin(G.t * 0.9) * 0.35;
      const c = p.ctl(), real = p.input.visible && p.input.full && p.input.world; p.mir.pose({ steer: c.steer, crouch: c.crouch, armsUp: p.input.okHold > 0.05 || p.cheer > G.t, world: real ? p.input.world : null, mirror: true, dt }); p.mir.group.position.y = 0.13 + Math.max(0, Math.sin(clamp((p.cheer - G.t) * 3.4, 0, Math.PI))) * 0.25;
      hut.key.position.set(x + 2.4, 5, 4.6); hut.key.target.position.set(x, 0.8, 0); paint(vp, hut, p.hcam);
    });
  }

  /* ---------- Rendering ---------- */
  function view(i) { if (G.n === 1) return { x: 0, y: 0, w: W, h: H }; return W >= H ? { x: i * W / 2, y: 0, w: W / 2, h: H } : { x: 0, y: (1 - i) * H / 2, w: W, h: H / 2 }; }
  function paint(v, sc, c) { ren.setViewport(v.x, v.y, v.w, v.h); ren.setScissor(v.x, v.y, v.w, v.h); ren.render(sc, c); }
  function resize() { W = innerWidth; H = innerHeight; ren.setPixelRatio(pr); ren.setSize(W, H); document.documentElement.style.fontSize = Math.max(W < 600 ? 14 : 13, Math.min(W / 82, H / 44)) + 'px'; document.body.classList.toggle('tall', W < H); document.body.classList.toggle('flat', W >= H && H < 520); }
  let slow = 0, fast = 0; function quality(dt) { if (G.state !== 'run' || document.hidden) return; if (dt > 0.03) { slow++; fast = 0; } else if (dt < 0.019) { fast++; slow = Math.max(0, slow - 1); } if (slow > 45 && pr > 0.5) { pr = Math.max(0.5, pr * 0.82); slow = 0; resize(); } }

  /* ---------- The run ---------- */
  function say(p, txt, cls) { const e = $('pop' + p.i); e.textContent = txt; e.className = 'pop on ' + (cls || ''); p.pop = G.t + 0.9; }
  function stepRun(p, dt) {
    const R = G.route, c = G.state === 'run' && !p.done ? p.ctl() : { steer: 0, crouch: 0 }, r = R.at(p.s); p.st = c.steer; p.ks = c.crouch;
    const fx = r.tx * Math.cos(p.th) + r.nx * Math.sin(p.th), fz = r.tz * Math.cos(p.th) + r.nz * Math.sin(p.th), x = r.x + r.nx * p.d, z = r.z + r.nz * p.d;
    if (G.state === 'run') {
      const gr = (world.height(x - fx * 4, z - fz * 4) - world.height(x + fx * 4, z + fz * 4)) / 8, offL = -p.d - r.wl, offR = p.d - r.wr, off = Math.max(0, offL, offR);
      let a = 9.81 * clamp(gr, -0.05, 0.42) * 0.95 - 0.2 - (G.sport ? lerp(0.0115, 0.0038, c.crouch) : lerp(0.0062, 0.0036, c.crouch)) * p.v * p.v; if (p.air) a = -0.002 * p.v * p.v; else a -= Math.abs(c.steer) * p.v * 0.035 + off * 0.16 * p.v; if (p.v < 4.5 && !p.done) a = Math.max(a, 2.6); if (p.v > R.D.cap * (1 + 0.2 * c.crouch)) a = Math.min(a, -1.2); if (p.done) a = -p.v * 1.1;
      p.v = clamp(p.v + a * dt, 0, 34); const tgt = c.steer * 0.78 - r.k * p.v * 0.3 + (offL > 0 ? 0.35 : offR > 0 ? -0.35 : 0); if (!p.air) p.th += (tgt - p.th) * (1 - Math.exp(-dt * 3.4));
      const s0 = p.s; p.s += p.v * Math.cos(p.th) / Math.max(0.5, 1 - p.d * r.k) * dt; p.d = clamp(p.d + p.v * Math.sin(p.th) * dt, -r.wl - 4.5, r.wr + 4.5);
      let ramp = 0; R.ev.forEach(e => { if (e.t === 'j' && Math.abs(p.d - e.d) < e.hw + 0.3) { const q = p.s - e.s; if (q > -3 && q < 3) ramp = 1.05 * Math.pow((q + 3) / 6, 2); else if (q >= 3 && s0 - e.s < 3) { p.y = Math.max(p.y, 0.9); p.vy = Math.max(p.vy, 2.6 + p.v * 0.05); p.air = true; p.kick = e; snd.whoosh(1.2); } } });
      if (p.air) { p.vy -= 9.81 * dt; p.y += p.vy * dt + gr * p.v * dt * 0.35; if (p.y <= ramp && p.vy < 0) { p.y = ramp; p.vy = 0; p.air = false; puff(p, x, z, 26, 2.2); snd.land(); } } else p.y = ramp;
      if (!p.done) { p.time += dt; if (p.s > 40) { const m = p.v * dt, k = Math.abs(p.d - R.line(p.s)); p.lineAll += m; p.lineOk += m * clamp((5 - k) / 3, 0, 1); } if (c.crouch > 0.5) p.squat += dt;
        // One squat = all the way down and back up. Standing up gives the push.
        if (c.crouch > 0.6 && !p.low) { p.low = true; p.lowT = G.t; } if (p.low && c.crouch < 0.25) { p.low = false; if (G.t - p.repT > 0.8) { p.reps++; p.repT = G.t; snd.whoosh(0.8); p.v += (G.sport ? 2.1 : 0.9) * clamp(1.6 - p.v / (R.D.cap * 1.1), 0.25, 1); if (p.reps % 10 === 0) { say(p, p.reps + ' squats!', 'big'); snd.ding(480, 3); } } }
        if (p.input.visible) p.camT += dt; if (p.time - p.trT > 0.5 && p.tr.length < 2300) { p.trT = p.time; p.tr += String.fromCharCode(65 + Math.round(c.crouch * 25)) + String.fromCharCode(97 + Math.round((c.steer + 1) * 12.5)); } p.vmax = Math.max(p.vmax, p.v); }
      while (p.evi < R.ev.length && p.s >= R.ev[p.evi].s) hit(p, R.ev[p.evi++]);
      if (!p.done && p.s >= R.len - 12) { p.done = true; say(p, 'Finished!', 'big'); snd.ding(520, 4); snd.cheer(); if (!G.endT) G.endT = G.t + (inNet() ? 40 : 25); if (inNet()) sendFin(); }
      if (Math.abs(c.steer) > 0.35 && !p.air && p.v > 5 && Math.random() < dt * 60) puff(p, x, z, 2, 1.1 + p.v * 0.05, -Math.sign(c.steer)); if (off > 0 && !p.air && Math.random() < dt * 60) puff(p, x, z, 3, 1.8);
    }
    const real = p.input.visible && p.input.world; place(p, x, z, fx, fz, { steer: c.steer, crouch: p.air ? Math.max(0.25, c.crouch) : c.crouch, air: p.air, armsUp: p.done && !real, world: real ? p.input.world : null, push: Math.sin(clamp((G.t - p.pushT) / 0.45, 0, 1) * Math.PI) }, dt);
  }
  /* Places a skier in pose o on the slope, with shadow, tracks and snow spray */
  function place(p, x, z, fx, fz, o, dt) {
    const y = world.height(x, z), g = p.sk.group; p.wx = x; p.wz = z; p.wy = y; p.fx = fx; p.fz = fz;
    const e = 0.9, up = new T.Vector3(world.height(x - e, z) - world.height(x + e, z), 2 * e, world.height(x, z - e) - world.height(x, z + e)).normalize(), f = new T.Vector3(fx, 0, fz); f.addScaledVector(up, -f.dot(up)).normalize(); const rt = new T.Vector3().crossVectors(f, up).normalize();
    const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(rt, up, f.clone().negate())); g.quaternion.slerp(q, 1 - Math.exp(-dt * 14)); g.position.set(x, y + p.y + 0.02, z);
    o.poles = true; o.dt = dt; p.sk.pose(o);
    p.shadow.position.set(x, y + 0.05, z); p.shadow.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), up); p.shadow.scale.setScalar(clamp(1.1 - p.y * 0.12, 0.4, 1.1));
    if (p.s - p.lastTrack > 0.7 && G.state === 'run') { p.lastTrack = p.s; const P = p.tp; P.copyWithin(0, 12); const e0 = P.length - 12; [-0.18, -0.08, 0.08, 0.18].forEach((w, k) => { const qx = x + rt.x * w, qz = z + rt.z * w; P[e0 + k * 3] = qx; P[e0 + k * 3 + 1] = p.air || p.y > 0.05 ? y - 1 : world.height(qx, qz) + 0.03; P[e0 + k * 3 + 2] = qz; }); if (P[1] === 0) for (let k = 0; k < e0; k++) if (P[k - k % 3 + 1] === 0) { P[k] = P[e0 + k % 3]; if (k % 3 === 1) P[k] = y - 1; } p.track.geometry.attributes.position.needsUpdate = true; }
    for (let k = 0; k < p.sp.length; k += 3) if (p.sp[k + 1] > -900) { p.sv[k + 1] -= 7 * dt; p.sp[k] += p.sv[k] * dt; p.sp[k + 1] += p.sv[k + 1] * dt; p.sp[k + 2] += p.sv[k + 2] * dt; if (p.sp[k + 1] < y - 2.5) p.sp[k + 1] = -999; } p.spray.geometry.attributes.position.needsUpdate = true;
  }
  function puff(p, x, z, n, sp, dir) { const y = world.height(x, z) + 0.1; for (let i = 0; i < n; i++) { const k = (p.sn = (p.sn + 3) % p.sp.length); p.sp[k] = x + (Math.random() - 0.5) * 0.6; p.sp[k + 1] = y; p.sp[k + 2] = z + (Math.random() - 0.5) * 0.6; const s = dir ? dir * (0.5 + Math.random()) : Math.random() * 2 - 1; p.sv[k] = -p.fz * s * sp + p.fx * p.v * 0.35; p.sv[k + 1] = 0.8 + Math.random() * sp; p.sv[k + 2] = p.fx * s * sp + p.fz * p.v * 0.35; } }
  /* Pole push: works at any speed, strongest from a standstill. At high speed a squat gives more. */
  function push(p) { if (p.done || p.air || G.t - p.pushT < 0.4) return; p.pushT = G.t; p.pushes++; p.v += 2.2 * clamp(1.35 - p.v / G.route.D.cap, 0.3, 1); say(p, 'Pole push!'); snd.whoosh(); puff(p, p.wx, p.wz, 8, 1.2); }
  function jump(p) { if (G.state !== 'run' || p.air || p.done) return; p.hops++; p.vy = 3.4; p.air = true; p.y = Math.max(p.y, 0.05); const e = G.route.ev[p.evi]; if (e && e.t === 'j' && Math.abs(e.s - p.s) < 5) p.vy = 5; p.hopT = G.t; snd.whoosh(); }
  function hit(p, e) {
    const near = Math.abs(p.d - e.d);
    if (e.t === 'g') { p.gateN++; if (near < e.hw + 0.35) { p.gates++; p.streak++; p.best = Math.max(p.best, p.streak); say(p, p.streak > 2 ? p.streak + ' gates in a row' : 'Gate!'); snd.ding(440 + Math.min(p.streak, 10) * 45); } else { p.streak = 0; say(p, 'Missed gate'); snd.miss(); } }
    if (e.t === 'd') { p.duckN++; if (near < e.hw + 0.4) { if (p.ks > 0.35) { p.ducks++; p.v += 2; say(p, 'Great duck!', 'big'); snd.ding(660, 3); } else { p.v *= 0.86; e.wob = G.t; say(p, 'Get lower!'); snd.bonk(); } } }
    if (e.t === 'j') { p.jumpN++; if (near < e.hw + 0.4) { const ok = p.hopT > G.t - 0.9 || p.air && p.vy > 2; if (ok) { p.jumps++; p.vy = Math.max(p.vy, 5.4); p.air = true; say(p, 'Huge jump!', 'big'); snd.ding(590, 4); } else { p.wait = G.t + 0.5; p.waitE = e; } } }
  }
  function chase(p, i, dt) {
    const vp = view(i), c = p.cam, tall = vp.w / vp.h < 1, back = (tall ? 5.4 : 4.9) + p.v * 0.045, want = new T.Vector3(p.wx - p.fx * back, 0, p.wz - p.fz * back); want.y = Math.max(p.wy + p.y * 0.6 + 2.5, world.height(want.x, want.z) + 1.9);
    if (!p.camS) { p.camS = want.clone(); p.look = new T.Vector3(p.wx + p.fx * 7, p.wy + 0.6, p.wz + p.fz * 7); } else { const mx = p.wx - p.lx, mz = p.wz - p.lz, my = p.wy - p.ly; p.camS.x += mx; p.camS.z += mz; p.camS.y += my; p.look.x += mx; p.look.z += mz; p.look.y += my; } p.lx = p.wx; p.lz = p.wz; p.ly = p.wy; const k = 1 - Math.exp(-dt * 5); p.camS.lerp(want, k); const lx = p.wx + p.fx * 8, lz = p.wz + p.fz * 8; p.look.lerp(new T.Vector3(lx, lerp(p.wy, world.height(lx, lz), 0.8) + 0.75 + p.y * 0.5, lz), k); c.position.copy(p.camS); c.lookAt(p.look); c.fov = lerp(c.fov, (tall ? 60 : 54) + p.v * 0.4, k); c.aspect = vp.w / vp.h; c.updateProjectionMatrix(); world.sky.position.copy(c.position); world.focus(p.wx, p.wy, p.wz, p.fx, p.fz); G.route.ev.forEach(e => { if (e.bar) e.bar.visible = Math.abs(e.s - p.s + back) > 1.9; });      // no banner right in front of the lens
    if (inNet()) seeGhosts(c); paint(vp, world.scene, c);
  }

  /* ---------- Score: 1000 at most ----------
     Gates and obstacles 420, blue line 180, speed 400. Speed only counts in proportion to how well you follow the course,
     so shooting straight past the gates does not win. */
  function score(p) {
    const R = G.route, got = p.gates + p.ducks + p.jumps, all = p.done ? R.ev.length : Math.max(1, p.evi), kT = got / Math.max(1, all), kL = p.lineAll > 1 ? p.lineOk / p.lineAll : 0, true_ = 0.7 * kT + 0.3 * kL;
    const fast = (PAR[R.id] || R.len / 14) * (G.sport ? SPF : 0.95), slow = fast * 2, kS = p.done ? clamp((slow - p.time) / (slow - fast), 0, 1) : 0, part = R.ev.length ? p.evi / R.ev.length : 1;
    const a = Math.round(420 * kT * part), b = Math.round(180 * kL * part), c = Math.round(400 * kS * true_); return { gates: a, line: b, speed: c, sum: a + b + c, got, all, kL, true_ };
  }
  const SPF = 0.72, PAR = { 'first-class': 52, dipsy: 120, heavenly: 36, whitneys: 41, sidewinder: 55, 'blue-streak': 67, 'white-lightning': 58, strata: 33 };   // a very good time in seconds
  G.snd = snd; G.net = () => ({ room, ghosts, shared, race, racers }); G.score = score; G.step = stepRun; G.go = go;

  /* ---------- Mountain overview ---------- */
  const oc = { p: new T.Vector3(-1100, 760, 200), l: new T.Vector3(0, 240, 0), init: false };
  function drawOver(dt) {
    const r = G.state === 'trail' ? world.routes[G.trail] : null, a = G.t * 0.04; let p, l;
    if (r) { const m = r.at(r.len * 0.5), t = r.at(r.len), h = r.at(0), dx = t.x - h.x, dz = t.z - h.z, L = Math.hypot(dx, dz), wide = W < H ? 1.5 : 1, dist = Math.max(330, L * 0.75 + 130) * wide; l = new T.Vector3(m.x + dx / L * L * 0.08, world.height(m.x, m.z) - (W < H ? 60 : 40), m.z + dz / L * L * 0.08); const w = Math.sin(a * 2) * 0.12, ux = dx / L * Math.cos(w) - dz / L * Math.sin(w), uz = dx / L * Math.sin(w) + dz / L * Math.cos(w); p = new T.Vector3(l.x + ux * dist, l.y + dist * 0.62, l.z + uz * dist); }
    else { l = new T.Vector3(-60, 235, -20); p = new T.Vector3(l.x - Math.cos(a * 0.7 + 0.35) * 880, 610, l.z - Math.sin(a * 0.7 + 0.35) * 880); }
    const k = oc.init ? 1 - Math.exp(-dt * 2.2) : 1; oc.init = true; oc.p.lerp(p, k); oc.l.lerp(l, k); over.position.copy(oc.p); over.lookAt(oc.l); over.aspect = W / H; over.updateProjectionMatrix(); world.sky.position.set(0, 0, 0); paint({ x: 0, y: 0, w: W, h: H }, world.scene, over);
  }

  /* ---------- Playing online together ----------
     Each device skis its own run and only sends position and pose to the others. The host leads everyone through
     dressing room, trail choice and start. Connections, video and voice live in net.js. */
  const NZ = SkiNetz, OWN = ['ready>gear', 'gear>trail', 'count>run', 'run>result'];      // each device takes these steps on its own
  let room = null, info = null, ghosts = [], shared = 'net', race = 0, racers = [], posT = 0, posN = 0, levT = 0, askT = -9, netCam = false, busy = false, netFrom = 'start';
  const inNet = () => !!(room && room.joined), guest = () => inNet() && !room.isHost, dressed = () => ['trail', 'count', 'run', 'result'].indexOf(G.state) >= 0;
  const colOf = p => p.peer ? p.peer.color : inNet() ? NZ.COLORS[room.slot] : COL[p.i], racing = () => ghosts.filter(g => racers.indexOf(g.peer.id) >= 0), names = a => a.map(g => g.peer.name).join(', ');
  /* Without start.py, for example on GitHub Pages, the browsers find each other on their own (p2p.js) */
  let asked = false; const served = () => !!(info && info.net), direct = () => asked && !served() && !!window.SkiP2P && SkiP2P.able(), online = () => served() || direct();
  /* Everyone starts with the same room, so friends meet without sending codes around. That also means anyone can come in:
     on the website, camera and microphone stay off there until someone switches them on. */
  const ROOM = 'SkiFun', OPEN = NZ.cleanRoom(ROOM), nice = c => c === OPEN ? ROOM : c, typed = () => NZ.cleanRoom($('ncode').value), madeUp = c => c.length === (direct() ? SkiP2P.LENGTH : 6) && /^[A-HJKMNP-Z2-9]+$/.test(c); let invited = '';
  const boss = () => { const p = room.peers.get(room.host); return p ? p.name : 'Someone'; }, r2 = v => Math.round(v * 100) / 100, note = t => { $('nnote').textContent = t; $('nwait').textContent = t; };
  const lane = id => { const i = racers.indexOf(id), n = racers.length; return n < 2 || i < 0 ? 0 : (i - (n - 1) / 2) * 1.7; };

  /* A rider from another device */
  function Ghost(peer) { this.peer = peer; this.gear = { helmet: 0, jacket: 0, ski: 0 }; this.ready = false; trace(this); this.dress(peer.slot); this.tag = nameTag(peer.name, peer.color); this.start(); }
  Ghost.prototype.dress = function (look) { if (this.kid === look) return; this.kid = look; const old = this.sk; this.sk = new SkiGear.Skier(look % 2 ? '#26324a' : '#3a3f4b', look); this.sk.setGear(this.gear); if (old && old.group.parent) { old.group.parent.add(this.sk.group); old.group.parent.remove(old.group); } };
  Ghost.prototype.start = function () { Object.assign(this, { s: 2, d: lane(this.peer.id), th: 0, v: 0, y: 0, st: 0, ks: 0, air: false, done: false, pts: 0, reps: 0, push: 0, body: null, to: null, at: 0, T: -1, fin: null, lastTrack: -9 }); this.tp.fill(0); this.sp.fill(-999); };
  Ghost.prototype.parts = function () { return [this.sk.group, this.shadow, this.track, this.spray, this.tag]; };
  function nameTag(name, color) {
    const t = SkiGear.tex(256, 64, (g, w, h) => { g.font = '700 40px "Barlow Condensed"'; const b = Math.min(w - 8, g.measureText(name).width + 36), x = (w - b) / 2; g.fillStyle = color; g.beginPath(); g.moveTo(x + 14, 6); g.arcTo(x + b, 6, x + b, h - 6, 14); g.arcTo(x + b, h - 6, x, h - 6, 14); g.arcTo(x, h - 6, x, 6, 14); g.arcTo(x, 6, x + b, 6, 14); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, h / 2 + 2, w - 40); });
    return new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  }
  const ghost = peer => { let g = ghosts.filter(q => q.peer === peer)[0]; if (!g) { ghosts.push(g = new Ghost(peer)); ghosts.sort((a, b) => a.peer.slot - b.peer.slot); if (G.state === 'count' || G.state === 'run') showSkiers(true); } return g; };

  /* Between two messages the rider keeps going at the last known speed and then glides towards the reported position */
  function stepGhost(g, dt) {
    const q = g.to, R = G.route, k = 1 - Math.exp(-dt * 7);
    if (q) { const age = Math.min(0.7, G.t - g.at), go = G.state === 'run' && G.t - g.at < 0.7 ? dt : 0, s = q.s + q.v * Math.cos(q.th) * age, d = q.d + q.v * Math.sin(q.th) * age; g.th += (q.th - g.th) * k; g.v += (q.v - g.v) * k; g.s += g.v * Math.cos(g.th) * go; g.d += g.v * Math.sin(g.th) * go; if (Math.abs(s - g.s) > 25) g.s = s; g.s += (s - g.s) * k; g.d += (d - g.d) * k; g.y += (q.y - g.y) * (1 - Math.exp(-dt * 18)); g.st += (q.st - g.st) * k; g.ks += (q.ks - g.ks) * k; g.push = Math.max(0, g.push - dt / 0.45); }
    g.s = clamp(g.s, 0, R.len); const r = R.at(g.s), fx = r.tx * Math.cos(g.th) + r.nx * Math.sin(g.th), fz = r.tz * Math.cos(g.th) + r.nz * Math.sin(g.th), x = r.x + r.nx * g.d, z = r.z + r.nz * g.d;
    place(g, x, z, fx, fz, { steer: g.st, crouch: g.air ? Math.max(0.25, g.ks) : g.ks, air: g.air, armsUp: g.done && !g.body, world: g.body, push: Math.sin(clamp(g.push, 0, 1) * Math.PI) }, dt);
    if (Math.abs(g.st) > 0.35 && !g.air && g.v > 5 && Math.random() < dt * 40) puff(g, x, z, 2, 1.1 + g.v * 0.05, -Math.sign(g.st));
  }
  /* Keep name tags the same size, and nobody stands right in front of the lens */
  function seeGhosts(c) { ghosts.forEach(g => { const p = g.sk.group.position, dist = c.position.distanceTo(p), w = clamp(dist * 0.13, 1.1, 34); g.tag.position.set(p.x, p.y + 2 + w * 0.11, p.z); g.tag.scale.set(w, w / 4, 1); g.sk.group.visible = g.shadow.visible = dist > 2.6; g.tag.visible = dist > 4; }); }

  /* Body points the character needs on the trail, in centimetres */
  const PTS = [11, 12, 13, 14, 15, 16, 23, 24], packBody = w => { const o = []; PTS.forEach(i => o.push(Math.round(w[i].x * 100), Math.round(w[i].y * 100), Math.round(w[i].z * 100))); return o; };
  const openBody = a => { const w = []; PTS.forEach((i, k) => { w[i] = { x: clamp(a[k * 3], -200, 200) / 100, y: clamp(a[k * 3 + 1], -200, 200) / 100, z: clamp(a[k * 3 + 2], -200, 200) / 100 }; }); return w; };
  function sendPos() { const p = G.players[0], q = score(p), a = [race, ++posN, r2(p.s), r2(p.d), r2(p.th), r2(p.v), r2(p.y), r2(p.st), r2(p.ks), (p.air ? 1 : 0) + (p.done ? 2 : 0), q.gates + q.line, p.reps, G.t - p.pushT < 0.3 ? 1 : 0]; room.sendPos(p.input.visible && p.input.world ? a.concat(packBody(p.input.world)) : a); }
  function gotPos(peer, a) {
    if ((a.length !== 13 && a.length !== 13 + PTS.length * 3) || !a.every(Number.isFinite) || a[0] !== race || !G.route || (G.state !== 'count' && G.state !== 'run')) return; const g = ghost(peer); if (a[1] < g.T) return; g.T = a[1];      // messages can overtake each other
    const first = !g.to; g.to = { s: clamp(a[2], 0, G.route.len), d: clamp(a[3], -60, 60), th: clamp(a[4], -2, 2), v: clamp(a[5], 0, 40), y: clamp(a[6], 0, 12), st: clamp(a[7], -1, 1), ks: clamp(a[8], 0, 1) }; g.at = G.t; g.air = !!(a[9] & 1); if (a[9] & 2 && !g.done) cameIn(g); g.pts = clamp(Math.round(a[10]), 0, 1000); g.reps = clamp(Math.round(a[11]), 0, 2000); if (a[12] && g.push <= 0) g.push = 1; g.body = a.length > 13 ? openBody(a.slice(13)) : null; if (first) { g.s = g.to.s; g.d = g.to.d; }
  }
  function cameIn(g) { g.done = true; if (!G.endT) G.endT = G.t + 40; if (G.state === 'run') { say(G.players[0], g.peer.name + ' has finished!'); snd.ding(520, 3); } }
  function sendFin() { const p = G.players[0], q = score(p); room.send({ t: 'fin', race, sum: q.sum, time: p.done ? r2(p.time) : 0, reps: p.reps, vmax: r2(p.vmax) }); }
  function tellMe(to) { const p = G.players[0], m = { t: 'me', look: p.kid, gear: p.gear, ready: dressed() }; if (to) room.sendTo(to, m); else room.send(m); }

  function gotMsg(peer, m) {
    const g = ghost(peer), whole = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
    if (m.t === 'me') { const q = m.gear || {}; if (whole(m.look, SkiGear.LOOK.length)) g.dress(m.look); if (CATS.every(c => whole(q[c[0]], c[2].length))) { g.gear = { helmet: q.helmet, jacket: q.jacket, ski: q.ski }; g.sk.setGear(g.gear); } g.ready = !!m.ready; tiles(); return ui(); }
    if (m.t === 'fin') { if (m.race !== race) return; const n = (v, b) => clamp(+v || 0, 0, b); g.fin = { sum: Math.round(n(m.sum, 1000)), time: n(m.time, 1200), reps: Math.round(n(m.reps, 2000)) }; if (g.fin.time && !g.done) cameIn(g); if (G.state === 'result') ranking(); return; }
    if (peer.id !== room.host) return;                                   // from here on only the host may decide
    if (m.trail !== undefined && whole(m.trail, world.routes.length)) G.trail = m.trail; if (m.sport !== undefined) G.sport = m.sport ? 1 : 0;
    if (m.t === 'set') { if (G.state === 'trail') world.ribbon(world.routes[G.trail]); return ui(); }
    if (m.t === 'now') { shared = m.st; race = whole(m.race, 1e6) ? m.race : 0; if (G.state === 'net' && (shared === 'gear' || shared === 'trail')) go('gear', true); return ui(); }
    if (m.t === 'go' && ['net', 'gear', 'trail', 'count'].indexOf(m.st) >= 0) { shared = m.st; if (m.st === 'count') { race = whole(m.race, 1e6) ? m.race : 0; racers = Array.isArray(m.who) ? m.who.filter(Number.isInteger).slice(0, 5) : []; if (racers.indexOf(room.id) < 0) return ui(); } go(m.st, true); }
  }
  const setAll = () => { if (inNet() && room.isHost) room.send({ t: 'set', trail: G.trail, sport: G.sport }); };
  /* Host: calls the next step for everyone */
  function callAll(st) { shared = st; if (st === 'count') { race++; racers = [room.id].concat(ghosts.map(g => g.peer.id)); } room.send({ t: 'go', st, trail: G.trail, sport: G.sport, race, who: racers }); }
  function mayStart() { const w = ghosts.filter(g => !g.ready); if (!w.length || G.t < askT) return true; askT = G.t + 8; $('thint').textContent = 'Still in the dressing room: ' + names(w) + '. Confirm again to start anyway.'; return false; }

  /* ---------- Room: open, join, leave ---------- */
  function newRoom() {
    return new NZ.Room({ change() { tiles(); if (inNet()) ui(); }, msg: gotMsg, pos: gotPos,
      open(p) { ghost(p); tellMe(p); if (room.isHost) room.sendTo(p, { t: 'now', st: shared, trail: G.trail, sport: G.sport, race }); if (G.state === 'net') snd.ding(520, 3); if (G.state === 'result') sendFin(); tiles(); ui(); },
      leave(p) { const g = ghosts.filter(q => q.peer === p)[0]; if (g) { g.parts().forEach(o => world.scene.remove(o)); ghosts.splice(ghosts.indexOf(g), 1); } if (!inNet()) return; if (G.state === 'run') say(G.players[0], p.name + ' has left'); if (G.state === 'result') ranking(); tiles(); ui(); },
      lost(t) { quit(); go('net'); note(t); } }, direct());
  }
  /* Camera and microphone. If one is missing or not allowed, we carry on without it. */
  async function media() {
    if (!hasCam()) return 'Camera and microphone are blocked here. The others cannot see or hear you.';
    const has = tracker && tracker.on, A = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }; let s = null, no = '';
    for (const c of has ? [{ audio: A }] : [{ audio: A, video: S.CAMERA }, { audio: A }, { video: S.CAMERA }]) { try { s = await navigator.mediaDevices.getUserMedia(c); break; } catch (e) { no = no || e.name; } }
    const a = s && s.getAudioTracks()[0], v = has ? tracker.stream.getVideoTracks()[0] : s && s.getVideoTracks()[0]; await room.setMedia(a, v);
    if (v && !has) { netCam = true; const t = tracker = new S.Tracker('lib/pose/'); t.onpose = feed; t.start(() => { }, new MediaStream([v])).then(() => { if (tracker !== t) return t.stop(); t.setPlayers(1); ui(); }).catch(e => { console.error(e); if (tracker === t) tracker = null; note('Body control could not start, play with the keyboard.'); }); }
    return a && v ? '' : no === 'NotAllowedError' ? 'Camera or microphone was not allowed.' : (a ? 'No camera found, play with the keyboard.' : v ? 'No microphone found, the others cannot hear you.' : 'No camera and no microphone found.');
  }
  async function enter(code) {
    if (busy || inNet()) return; const name = NZ.cleanName($('nname').value); if (!name) { note('What is your name? A nickname is enough.'); $('nname').focus(); return; } if (code !== null && code.length < 3) { note('A room name has 3 to 12 letters or digits.'); $('ncode').focus(); return; }
    const make = code !== null && !(code === invited && madeUp(code)), open = code === OPEN && direct();      // an invitation leads to a room that exists, every other name opens one if needed
    busy = true; snd.init(); $('nopen').disabled = $('njoin').disabled = true; store.set('ski-net-name', name); G.n = 1; shared = 'net'; race = 0; racers = []; room = newRoom(); if (open) room.micOn = room.camOn = false; note('Allow camera and microphone …');
    try { const t = await media(); if (room.direct) note(code ? 'Looking for the room …' : 'Opening the room …'); await room.enter(code, name, make, code === invited); stat(room.isHost ? 'room_open' : 'room_join', { room: open ? 'open' : 'private', players: room.peers.size + 1 }); const l = store.get('ski-look', -1); G.players[0].wear(l >= 0 && l < SkiGear.LOOK.length ? l : room.slot); document.body.style.setProperty('--me', NZ.COLORS[room.slot]); tellMe(); go('net', true); note(t || (open ? 'Anyone can enter this room, so your camera and microphone are off. "Unmute" and "Show cam" switch them on.' : '')); }
    catch (e) { console.warn(e); stat('room_failed', { reason: e.why || 'other' }); quit(); go('net'); note(e.message); }
    busy = false; $('nopen').disabled = $('njoin').disabled = false;
  }
  function quit() { const r = room; room = null; if (r) r.leave(); ghosts.slice().forEach(g => g.parts().forEach(o => world.scene.remove(o))); ghosts = []; racers = []; if (netCam && tracker) { tracker.stop(); tracker = null; } netCam = false; G.players[0].wear(0); document.body.style.removeProperty('--me'); tiles(); }
  const link2 = () => ((info && info.https) || location.origin) + (served() ? '/' : location.pathname) + '#room=' + encodeURIComponent(nice(room.code));
  const roomIn = hash => { try { return NZ.cleanRoom(decodeURIComponent((/^#room=(.{3,80})$/.exec(hash) || ['', ''])[1])); } catch (e) { return ''; } };

  /* ---------- Tiles with video, name and distance ---------- */
  const cards = new Map();
  function tiles() {
    const box = $('tiles'), on = inNet(); document.body.classList.toggle('net', on); document.body.classList.toggle('guest', guest()); box.hidden = !on; const want = on ? [{ id: 0, me: true, name: room.name + ' (you)', color: NZ.COLORS[room.slot], slot: room.slot, cam: room.camOn && !!room.video, mic: room.micOn && !!room.audio, state: 'connected' }].concat(room.list()) : [];
    cards.forEach((c, k) => { if (!want.some(w => (w.me ? 'me' : w) === k)) { c.v.srcObject = null; c.el.remove(); cards.delete(k); } });
    want.forEach(w => {
      const k = w.me ? 'me' : w; let c = cards.get(k);
      if (!c) { const el = document.createElement('div'), v = document.createElement('video'), b = document.createElement('b'), t = document.createElement('span'), u = document.createElement('u'); el.className = 'tile' + (w.me ? ' me' : ''); v.autoplay = true; v.setAttribute('playsinline', ''); if (w.me) v.muted = true; [v, b, t, u].forEach(q => el.appendChild(q)); box.appendChild(el); c = { el, v, b, t, u, s: null }; cards.set(k, c); }
      const src = w.me ? room.video : w.stream; if (c.s !== src) { c.s = src; c.v.srcObject = w.me ? (src ? new MediaStream([src]) : null) : src; const q = src && c.v.play(); if (q && q.catch) q.catch(() => { }); }
      const live = /connected|completed/.test(w.state); c.el.style.setProperty('--c', w.color); c.el.style.order = w.me ? -1 : w.slot; c.el.classList.toggle('blind', !w.cam || !live); c.b.textContent = w.name.charAt(0).toUpperCase(); c.t.textContent = w.name; c.u.textContent = !live ? (w.met && w.ctl && w.ctl.readyState !== 'open' || /failed|none/.test(w.state) ? 'no video or voice' : 'connecting …') : w.mic ? '' : 'muted';
    });
    $('back').textContent = guest() || on && G.state === 'net' ? 'Leave room' : 'Back';
    if (on) { $('mic').textContent = !room.audio ? 'No mic' : room.micOn ? 'Mute mic' : 'Unmute'; $('camb').textContent = !room.video ? 'No cam' : room.camOn ? 'Hide cam' : 'Show cam'; $('mic').disabled = !room.audio; $('camb').disabled = !room.video; $('mic').classList.toggle('off', !room.micOn); $('camb').classList.toggle('off', !room.camOn); }
  }
  function tileInfo() { const p = G.players[0]; ghosts.forEach(g => { const c = cards.get(g.peer); if (!c || racers.indexOf(g.peer.id) < 0) return; const d = Math.round(g.s - p.s); c.t.textContent = g.peer.name + (g.done ? ' finished' : Math.abs(d) < 2 ? ' next to you' : d > 0 ? ' ' + d + ' m ahead' : ' ' + -d + ' m behind'); }); }
  function netTick() { if (G.t - levT > 0.12) { levT = G.t; room.levels(); G.talk = false; room.peers.forEach(p => { const c = cards.get(p); if (p.talk > 0) G.talk = true; if (c) c.el.classList.toggle('talk', p.talk > 0); }); } if ((G.state === 'count' || G.state === 'run') && G.t - posT > 0.07) { posT = G.t; sendPos(); } }

  /* ---------- Room display ---------- */
  function netUi() {
    const on = inNet(); $('nin').hidden = on; $('nroom').hidden = !on; if (!on) { const no = asked && !online(), c = typed(); $('nwho').textContent = c === OPEN && direct() ? ROOM + ' is open to everyone who plays this game. Your camera and microphone stay off there until you switch them on. To be among yourselves, enter your own room name or open a private room.' : 'Whoever knows the room can come in, see and hear you. Choose a name that strangers cannot guess.'; $('nwho').hidden = no; $('nrelay').hidden = !direct(); $('nserver').hidden = !no; $('nform').hidden = $('nrow').hidden = $('nnote').hidden = no; const h = !hasCam() && info && info.https; $('nhttps').hidden = !h; if (h) { $('nhttps').querySelector('a').href = info.https + '/' + location.hash; $('nhttps').querySelector('a').textContent = info.https; } return; }
    $('nc').textContent = nice(room.code); $('nlink').textContent = link2(); const n = room.peers.size + 1, me = G.players[0];
    $('nlooks').innerHTML = SkiGear.LOOK.map((l, k) => '<button type="button" data-k="' + k + '" aria-label="Character ' + (k + 1) + '" class="' + (k === me.kid ? 'on' : '') + '" style="background:linear-gradient(135deg,' + l.dark + ' 15%,' + l.mid + ' 45%,' + l.light + ' 90%)"></button>').join('');
    [0, 1].forEach(i => { $('nl' + i).classList.toggle('sel', (G.sport ? 1 : 0) === i); $('nl' + i).disabled = !room.isHost; }); $('ngo').hidden = !room.isHost; $('ngo').textContent = n > 1 ? 'Everyone to the dressing room' : 'Go to the dressing room';
    $('ncount').textContent = n + ' of 5 in the room. ' + (room.isHost ? (n < 2 ? 'Nobody else is here yet. ' : '') + 'You are the host.' : shared === 'count' ? 'A race is on, you will join the next one.' : boss() + ' is the host and will start soon.');
  }
  /* Ranking across all devices. It fills up while the last ones are still coming in. */
  function ranking() {
    const p = G.players[0], box = $('rnet'), a = [{ name: room.name + ' (you)', me: true, c: colOf(p), end: true, sum: score(p).sum, time: p.done ? p.time : 0, reps: p.reps }].concat(racing().map(g => ({ name: g.peer.name, c: g.peer.color, end: !!g.fin, sum: g.fin ? g.fin.sum : -1, time: g.fin ? g.fin.time : 0, reps: g.fin ? g.fin.reps : 0 }))).sort((x, y) => y.sum - x.sum || x.time - y.time);
    box.textContent = ''; a.forEach((e, i) => { const r = document.createElement('div'); r.className = 'br' + (i ? '' : ' t'); r.style.borderLeft = '.5rem solid ' + e.c; (e.end ? [i + 1, e.name, e.sum + ' points', e.time ? fmt(e.time) + ' min' : 'did not finish', e.reps + ' squats'] : ['', e.name, 'still skiing', '', '']).forEach(t => { const s = document.createElement('span'); s.textContent = t; r.appendChild(s); }); box.appendChild(r); });
    if (a.length < 2) return; const open = a.some(e => !e.end), tie = a[0].sum - a[1].sum < 5; $('rteam').style.color = '#1a8242'; $('rteam').textContent = open ? 'The winner will be known soon' : tie ? 'It\'s a tie!' : a[0].me ? 'You win!' : a[0].name + ' wins!';
  }
  function bindNet() {
    const say2 = t => { $('ncopy').textContent = t; setTimeout(() => { $('ncopy').textContent = 'Copy link'; }, 1800); };
    $('snet').onclick = () => { snd.init(); go('net'); }; $('nopen').onclick = () => enter(null); $('njoin').onclick = () => enter(typed()); $('nform').onsubmit = e => { e.preventDefault(); enter(typed()); }; $('ncode').oninput = netUi; $('ncode').value = ROOM;
    $('ncopy').onclick = () => { const no = () => say2('Please copy by hand'); if (navigator.clipboard) navigator.clipboard.writeText(link2()).then(() => say2('Copied'), no); else no(); }; $('ngo').onclick = () => go('gear'); $('nleave').onclick = back; [0, 1].forEach(i => { $('nl' + i).onclick = () => { if (guest()) return; G.sport = i; store.set('ski-sport', i); setAll(); ui(); }; });
    $('nlooks').onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = +b.getAttribute('data-k'); store.set('ski-look', k); G.players[0].wear(k); tellMe(); ui(); };
    $('mic').onclick = () => { room.micOn = !room.micOn; room.apply(); }; $('camb').onclick = () => { room.camOn = !room.camOn; room.apply(); };
    addEventListener('pointerdown', () => cards.forEach(c => { if (c.s && c.v.paused) { const q = c.v.play(); if (q && q.catch) q.catch(() => { }); } })); addEventListener('pagehide', () => { if (room) room.leave(); });
    $('nname').value = store.get('ski-net-name', '');
  }

  /* ---------- Screens ---------- */
  const one = s => s === 'start' || s === 'players' || s === 'level' || s === 'net';      // screens with shared controls
  const SYM = d => { const D = SkiWorld.DIFF[d], f = 'fill="' + D.c + '"'; return '<svg viewBox="0 0 40 40" aria-hidden="true">' + (D.sym === 'circle' ? '<circle cx="20" cy="20" r="15" ' + f + '/>' : D.sym === 'square' ? '<rect x="6" y="6" width="28" height="28" ' + f + '/>' : D.sym === 'diamond' ? '<path d="M20 2 32 20 20 38 8 20Z" ' + f + '/>' : '<path d="M11 4 21 20 11 36 1 20ZM29 4 39 20 29 36 19 20Z" ' + f + '/>') + '</svg>'; };
  /* told: the step comes from the host, otherwise the host calls it for everyone */
  function go(st, told) {
    if (inNet() && !told && OWN.indexOf(G.state + '>' + st) < 0) { if (!room.isHost) return; callAll(st); }
    if (inNet() && G.state === 'net' && (st === 'gear' || st === 'trail')) st = camOn() ? 'ready' : 'gear';
    if (st === 'net' && (G.state === 'start' || G.state === 'players')) netFrom = G.state;
    if (G.state === 'run' && st !== 'result') { const p = G.players[0]; stat('run_abort', { reason: 'left', trail: G.route.id, level: lvl(), seconds: Math.round(G.runT), percent: Math.round(p.s / G.route.len * 100) }); }
    if (G.state === 'ready' && st === 'gear') stat('body_check', { seconds: Math.round(G.t - G.readyAt), skipped: G.readyT <= 1.5 });
    G.state = st; document.body.setAttribute('data-state', st); document.body.setAttribute('data-n', G.n); act().forEach(p => { p.input.locked = false; p.input.take(); p.input.backHold = 0; p.input.backArmed = false; });
    if (st === 'players') G.focus = 0; if (st === 'level') G.focus = G.sport ? 1 : 0;
    if (st === 'ready') { G.readyT = 0; G.readyAt = G.t; }
    if (st === 'gear') { act().forEach(p => { p.step = 0; p.cheer = 0; }); G.gearT = 0; }
    if (st === 'trail') { world.ribbon(world.routes[G.trail]); world.plant(null); while (world.run.children.length) world.run.remove(world.run.children[0]); world.scene.fog.density = 0.0004; showSkiers(false); } else if (world) { if (!one(st) && st !== 'ready') world.ribbon(null); }
    if (st === 'net') { world.ribbon(null); world.plant(null); while (world.run.children.length) world.run.remove(world.run.children[0]); showSkiers(false); }
    if (one(st) || st === 'ready' || st === 'board') world.scene.fog.density = 0.0004;
    if (st === 'count') { G.route = world.setup(world.routes[G.trail], !!G.sport); world.scene.fog.density = 0.0022; showSkiers(true); act().forEach(p => { p.reset(); p.input.recalibrate(); stepRun(p, 0.016); say(p, ''); }); G.cnt = 3.99; G.endT = 0; miniBase(); }
    if (st === 'run') { act().forEach(p => { p.input.locked = true; }); G.runT = 0; G.frames = 0; }
    if (st === 'count') { ghosts.forEach(g => g.start()); showSkiers(true); stat('game_start', { mode: inNet() ? 'network' : G.n > 1 ? 'two_players' : 'one_player', control: control(), trail: G.route.id, level: lvl(), players: inNet() ? racers.length : G.n }); }
    if (st !== 'count' && st !== 'run') stat('screen', { name: st === 'net' && inNet() ? 'room' : st }); if (st === 'trail') viewed();
    if (st === 'start' || st === 'trail' || st === 'board') SkiBoard.refresh(); if (st === 'result') result(); if (st === 'board') { nameForms(); board(); } if (inNet()) { tellMe(); tiles(); }
    if (tracker && tracker.on) tracker.setPlayers(one(st) ? 1 : G.n).catch(err); if (link && (TV || !room)) link.send({ t: 'mode', players: one(st) ? 1 : G.n }); ui(); snd.wind(0);
    const f = st === 'net' ? $(inNet() ? 'ngo' : $('nname').value || tch() || TV ? 'njoin' : 'nname') : document.querySelector('.scr.' + st + ' .main'); if (f && f.focus) try { f.focus({ preventScroll: true }); } catch (e) { }
  }
  function showSkiers(on) { G.players.forEach((p, i) => { [p.sk.group, p.shadow, p.track, p.spray].forEach(o => { world.scene.remove(o); if (on && i < G.n) world.scene.add(o); }); }); ghosts.forEach(g => g.parts().forEach(o => { world.scene.remove(o); if (on && racers.indexOf(g.peer.id) >= 0) world.scene.add(o); })); }
  function camOn() { return !!(tracker && tracker.on) || G.remote > G.t - 2; }
  function pick(k) { if (guest()) return; G.trail = k; if (G.state === 'board') { board(); return ui(); } world.ribbon(world.routes[k]); setAll(); ui(); viewed(); }
  let viewT = 0; function viewed() { clearTimeout(viewT); viewT = setTimeout(() => { if (G.state === 'trail') stat('trail_view', { trail: world.routes[G.trail].id }); }, 1500); }      // only trails someone stops at

  /* The question about statistics is open. The website only offers the game with them, so if a blocker has stopped analytics.js, say so. */
  const gated = () => document.body.classList.contains('gate');
  if (location.hostname === 'manuelb.github.io' && !window.SkiStats) { document.body.classList.add('gate'); $('askyes').hidden = true; $('asknote').textContent = 'The question could not be loaded, probably because of a content blocker. Allow this page in the blocker and reload it. You can run the game yourself without statistics, see "Details".'; }
  /* body: a gesture in front of the camera, not a key */
  function nav(i, e, body) {
    const p = G.players[i], st = G.state; if (gated() || (st === 'result' || st === 'board') && body && offering()) return;
    if (e === 'back') { if (st === 'gear' && i < G.n && p.step > 0) { p.step--; p.cheer = 0; G.gearT = 0; snd.back(); ui(); } return; }      // dressing room: skis, jacket, helmet in reverse
    if (e === 'jump') { if (st === 'run' && i < G.n) jump(p); return; }
    if (e === 'push') { if (st === 'run' && i < G.n) push(p); return; }
    if (st === 'run' || st === 'count' || guest() && st !== 'gear' && st !== 'ready') return;
    const d = e === 'right' ? 1 : e === 'left' ? -1 : 0; if (d) snd.ding(320); else snd.ding(520, 2);
    if (st === 'start') { if (!d && camOn()) go('players'); }
    else if (st === 'net') { if (!d && inNet()) go('gear'); }
    else if (st === 'players') { if (d) { G.focus = Math.max(0, Math.min(2, G.focus + d)); ui(); } else choose(G.focus + 1); }
    else if (st === 'level') { if (d) { G.focus = d > 0 ? 1 : 0; ui(); } else level(G.focus); }
    else if (st === 'board') { if (d) pick((G.trail + d + world.routes.length) % world.routes.length); else go('trail'); }
    else if (st === 'ready') { if (!d) go('gear'); }
    else if (st === 'gear') {
      if (i >= G.n) return; if (p.step > 2) { if (d < 0) { p.step = 2; } else if (!d && act().every(q => q.step > 2)) return go('trail'); return ui(); }
      const C = CATS[p.step]; if (d) { p.gear[C[0]] = (p.gear[C[0]] + d + C[2].length) % C[2].length; p.mir.setGear(p.gear); p.sk.setGear(p.gear); } else { p.step++; p.cheer = G.t + 0.92; store.set('ski-gear-' + i, p.gear); G.gearT = 0; if (p.step > 2) stat('gear', CATS.reduce((o, c) => { o[c[0]] = c[2][p.gear[c[0]]].name; return o; }, {})); } ui();
    }
    else if (st === 'trail') { if (d) pick((G.trail + d + world.routes.length) % world.routes.length); else if (!inNet() || mayStart()) go('count'); }
    else if (st === 'result') { if (G.t < G.resT + (body ? 4 : 0)) return; if (e === 'left') go('gear'); else if (!d) go('trail'); }
  }
  function back() {
    if (G.state === 'net') { if (busy) return; quit(); return go(netFrom); }
    if (inNet()) { const b = { ready: 'net', gear: 'net', trail: 'gear', count: 'trail', run: 'trail', result: 'trail' }[G.state]; if (b) go(b); return; }
    const b = { players: 'start', level: 'players', board: 'trail', ready: 'level', gear: 'level', trail: 'gear', count: 'trail', run: 'trail', result: 'trail' }[G.state]; if (b) go(b); }
  /* 1 or 2 players on this device, 3 = network mode */
  function choose(n) { if (n === 3) return go('net'); G.n = n; go('level'); }
  function level(k) { G.sport = k; store.set('ski-sport', k); go(camOn() ? 'ready' : 'gear'); }

  const dots = () => world.routes.map((q, k) => '<button type="button" data-k="' + k + '" aria-label="' + q.name.replace(/"/g, '') + '" class="' + (k === G.trail ? 'on' : '') + '">' + SYM(q.diff) + '</button>').join('');
  function ui() {
    const st = G.state; lead(); if (st === 'net') netUi(); if (st === 'board') $('bdots').innerHTML = dots();
    if (st === 'level') [0, 1].forEach(i => $('lv' + i).classList.toggle('sel', G.focus === i));
    if (st === 'players') [0, 1, 2].forEach(i => $('np' + (i + 1)).classList.toggle('sel', G.focus === i));
    if (st === 'gear') act().forEach(p => { const e = $('g' + p.i), done = p.step > 2, C = CATS[Math.min(p.step, 2)], it = C[2][p.gear[C[0]]], zur = !p.step ? '' : camOn() ? ', squat goes back' : tch() ? '' : p.i && !TV ? ', S goes back' : ', arrow down goes back'; e.classList.toggle('done', done); e.querySelector('.steps').innerHTML = CATS.map((c, k) => '<i class="' + (k < p.step ? 'ok' : k === p.step ? 'on' : '') + '">' + c[1] + '</i>').join(''); e.querySelector('.nm').textContent = done ? 'Ready!' : it.name; e.querySelector('.dots').innerHTML = done ? '' : C[2].map((q, k) => '<b style="background:' + q.c + '" class="' + (k === p.gear[C[0]] ? 'on' : '') + '"></b>').join(''); e.querySelector('.hint').textContent = done ? (act().every(q => q.step > 2) ? 'Off to the trail in a moment' : 'Waiting for the other player') + zur : (camOn() ? 'Lean to browse, arms up to take' : tch() ? 'Tap the arrows to browse' : TV ? 'Arrows browse, OK takes' : (p.i ? 'A and D browse, E takes' : 'Arrows browse, Enter takes')) + zur; });
    if (st === 'trail') { const r = world.routes[G.trail]; $('tname').textContent = r.name; $('tsym').innerHTML = SYM(r.diff); $('tdiff').textContent = r.D.name; $('tlen').textContent = r.len.toLocaleString('en-US') + ' m'; $('tdrop').textContent = (r.top - r.bottom) + ' m'; $('trule').textContent = G.sport ? 'Ski through the gates on the blue line. Deep squats and pole pushes make you fast, just standing makes you slow.' : 'Ski through the gates and stay on the blue line. Gates, line and speed add up to 1000 points.'; $('tdots').innerHTML = dots(); $('thint').textContent = camOn() ? 'Lean to switch, arms up to go' : tch() ? 'Tap a symbol to switch the trail' : TV ? 'Arrows to switch, OK to go' : 'Arrow keys to switch, Enter to go'; if (guest()) $('thint').textContent = boss() + ' picks the trail. It starts soon.'; else if (inNet() && ghosts.some(g => !g.ready)) $('thint').textContent += '. Still in the dressing room: ' + names(ghosts.filter(g => !g.ready)); }
    if (st === 'start') { const r = G.remote > G.t - 2; $('sgo').hidden = !(camOn()); $('scam').hidden = camOn() || !hasCam(); $('snet').hidden = !online(); $('snote').textContent = r ? 'The laptop camera is connected.' : link ? 'Open the camera on the laptop: http://localhost:' + (location.port || 80) + '/camera' : hasCam() ? 'The camera image stays on this device.' : 'No camera available here. Play with keyboard or touch.'; }
  }
  const tch = () => document.body.classList.contains('touch') || !TV && window.matchMedia('(pointer: coarse)').matches;
  const hasCam = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  function err(e) { console.error(e); const n = e && e.name; $('snote').textContent = n === 'NotAllowedError' ? 'The camera was not allowed. Allow it in the browser and tap again. It does not work inside the Claude app, use a browser there.' : n === 'NotFoundError' ? 'No camera was found.' : 'The camera could not start: ' + (e && e.message || e); }
  async function startCam() { snd.init(); const b = $('scam'); b.disabled = true; try { tracker = new S.Tracker('lib/pose/'); tracker.onpose = a => feed(a); await tracker.start(t => { $('snote').textContent = t + ' …'; }); stat('camera', { ok: true }); go('players'); } catch (e) { if (tracker) tracker.stop(); tracker = null; err(e); stat('camera', { ok: false, reason: e && { NotAllowedError: 'not_allowed', NotFoundError: 'not_found', NotReadableError: 'in_use' }[e.name] || 'other' }); } b.disabled = false; }
  function feed(a) { const now = performance.now() / 1000, solo = one(G.state); G.pose = a; a.forEach((q, i) => { if (q && i < 2 && (!solo || i === 0)) G.players[i].input.feed(q.l, q.w, q.a, now); }); }

  function result() {
    G.resT = G.t + 1.6; const R = G.route, ps = act(), m = (R.top - R.bottom) * G.n, tot = store.get('ski-hm', 0) + m; store.set('ski-hm', tot); $('rtrail').textContent = R.name;
    const sc = ps.map(score), fps = Math.round(G.frames / Math.max(1, G.runT)), key = 'ski-best-' + R.id, best = store.get(key, 0), top = Math.max.apply(0, sc.map(q => q.sum)); let win = -1, ti;
    if (G.n > 1) { const d = sc[0].sum - sc[1].sum; win = Math.abs(d) < 5 ? -1 : d > 0 ? 0 : 1; ti = win < 0 ? 'It\'s a tie!' : 'Player ' + (win + 1) + ' wins!'; } else ti = top > best && best > 0 ? 'New record!' : top + ' points';
    ps.forEach((p, i) => { if (p.done) stat('run_finish', { trail: R.id, level: lvl(), points: sc[i].sum, squats: p.reps, seconds: Math.round(p.time), jumps: p.hops, gates: sc[i].got, gates_total: R.ev.length, top_speed: Math.round(p.vmax * 3.6), control: control(), fps }); else stat('run_abort', { reason: 'time_up', trail: R.id, level: lvl(), seconds: Math.round(G.runT), percent: Math.round(p.s / R.len * 100) }); });
    if (top > best) store.set(key, top); $('rteam').textContent = ti; $('rteam').style.color = win === 0 ? '#c9370f' : win === 1 ? COL[1] : '#1a8242';
    $('rtot').textContent = (best ? 'Best run on this trail so far: ' + best + ' points. ' : '') + 'Together: ' + m + ' m of descent, ' + tot.toLocaleString('en-US') + ' m in total for your Stronghold.';
    $('rcards').innerHTML = ps.map((p, i) => { const q = sc[i], st = q.sum >= 700 ? 3 : q.sum >= 420 ? 2 : 1, bar = (n, v, mx, t) => '<div class="bar"><span>' + n + '</span><u><s style="width:' + clamp(v / mx * 100, 2, 100) + '%"></s></u><b>' + v + '</b><em>' + t + '</em></div>';
      return '<article style="--c:' + COL[p.i] + '"' + (win === i ? ' class="win"' : '') + '><h3>' + (G.n > 1 ? 'Player ' + (i + 1) : 'Your run') + '<span>' + q.sum + '</span></h3><p class="stars">' + [1, 2, 3].map(k => '<svg viewBox="0 0 24 24" class="' + (k <= st ? 'on' : '') + '"><path d="M12 1.8l3.1 6.600 7.100.900-5.200 5 1.300 7.200L12 18l-6.300 3.500L7 14.300 1.800 9.300l7.100-.900z"/></svg>').join('') + '</p>'
        + bar('Gates', q.gates, 420, q.got + ' of ' + R.ev.length + ' gates and obstacles') + bar('Line', q.line, 180, Math.round(q.kL * 100) + ' % on the blue line') + bar('Speed', q.speed, 400, p.done ? fmt(p.time) + ' min, top speed ' + Math.round(p.vmax * 3.6) + ' km/h' : 'did not finish')
        + '<p class="vm">' + p.reps + (p.reps === 1 ? ' squat, ' : ' squats, ') + Math.round(p.squat) + ' s in a tuck, ' + p.hops + (p.hops === 1 ? ' jump' : ' jumps') + '</p>' + '<p class="saved"></p></article>'; }).join('') + (SkiBoard.kind ? '<article class="lb"><h3>Leaderboard</h3><div id="rlist"></div></article>' : ''); snd.ding(520, 5);
    G.offerT = 0; $('rwhy').textContent = SkiBoard.kind === 'public' ? 'The leaderboard is public: everyone on the internet can see it. If you choose a name, take a pseudonym and not your real name.' : '';
    document.querySelectorAll('#rcards .saved').forEach((box, i) => { if (SkiBoard.kind) keep(ps[i], sc[i], R, box); }); resultList();
    if (inNet()) { sendFin(); $('rtot').textContent = ''; ranking(); } else $('rnet').textContent = '';
    resultHint();
  }
  /* ---------- Leaderboard ----------
     Every trail has its own for each month. Every run that reaches the finish gets there by itself, and the best one of a player stays. A name is not needed: board.js makes one up. */
  async function keep(p, q, R, box) {
    if (!p.done) { box.textContent = 'Only runs that reach the finish get onto the leaderboard.'; return; }
    if (!SkiBoard.joined()) { box.textContent = 'You are not on the leaderboard, so this run was not saved there.'; return; }
    try {
      const better = await SkiBoard.save(p.i, { r: R.id, p: q.sum, t: p.time, g: q.got + '/' + R.ev.length, h: p.reps, j: p.hops, m: (p.camT >= p.time * 0.85 ? 1 : 0) + (G.sport ? 2 : 0), tr: p.tr, at: new Date().toISOString() });
      stat('leaderboard_submit', { trail: R.id, ok: better }); box.textContent = better ? 'On the leaderboard as ' + SkiBoard.name(p.i) + '.' : 'Your best run of this month stays on the leaderboard, as ' + SkiBoard.name(p.i) + '.'; box.parentNode.appendChild(nameForm(p.i, box));
    } catch (e) { console.error(e); box.textContent = 'This run could not be saved on the leaderboard: ' + e.message + '.'; }
  }
  /* Whoever types a name moves in front of the camera. Until it is in, or nobody has typed for a while, gestures must not leave the page. */
  const HOLD = 30, offering = () => G.t < G.offerT;
  function nameForm(i, out) {
    const f = document.createElement('form'), inp = document.createElement('input'), b = document.createElement('button'), what = SkiBoard.kind === 'public' ? 'Pseudonym' : 'Nickname'; inp.maxLength = 16; inp.autocomplete = 'off'; inp.placeholder = what + ' (optional)'; inp.setAttribute('aria-label', what + (G.n > 1 ? ' of player ' + (i + 1) : '')); inp.value = SkiBoard.named(i) ? SkiBoard.name(i) : ''; b.type = 'submit'; b.textContent = 'Change name'; f.appendChild(inp); f.appendChild(b);
    const typing = on => { G.offerT = on ? G.t + HOLD : 0; if (G.state === 'result') resultHint(); }; inp.onfocus = inp.oninput = () => typing(true); inp.onblur = () => typing(false);
    f.onsubmit = async ev => { ev.preventDefault(); b.disabled = true; try { await SkiBoard.rename(i, inp.value); stat('leaderboard_name'); out.textContent = (G.n > 1 ? 'Player ' + (i + 1) + ' is' : 'You are') + ' now called ' + SkiBoard.name(i) + '.'; inp.value = SkiBoard.named(i) ? SkiBoard.name(i) : ''; inp.blur(); lead(); } catch (e) { console.error(e); out.textContent = 'That did not work: ' + e.message; } b.disabled = false; typing(false); G.resT = G.t + 1.6; };
    return f;
  }
  function resultHint() { $('rhint').textContent = camOn() && offering() ? 'Gestures are paused while you type.' : guest() ? boss() + ' will pick the next trail soon.' : camOn() ? 'Arms up: next trail. Lean left: dressing room.' : tch() ? '' : 'Enter: next trail. Arrow left: dressing room.'; }
  /* The first n runs of a trail, and further down those of this device. full: with time, squats and how it was skied */
  function list(box, r, n, full) {
    const a = SkiBoard.rows(r); box.textContent = '';
    if (!a.length) { box.textContent = { none: 'No leaderboard is connected here. Run the game with start.py.', loading: 'Loading …', ready: 'Nobody has skied this trail yet this month. Be the first!', offline: 'The leaderboard cannot be reached right now.' }[SkiBoard.state]; return; }
    a.forEach((e, i) => { if (i >= n && !e.own) return; const row = document.createElement('div'); row.className = 'br' + (i < 3 ? ' t' : '') + (e.own ? ' own' : ''); [i + 1, e.n, e.p + (full ? ' points' : '')].concat(full ? [fmt(e.t) + ' min', e.h + (e.h === 1 ? ' squat' : ' squats'), (e.m & 2 ? 'Sport' : 'Easy') + (e.m & 1 ? ', camera' : '')] : []).forEach(t => { const s = document.createElement('span'); s.textContent = t; row.appendChild(s); }); box.appendChild(row); });
  }
  const monthName = () => new Date(SkiBoard.month() + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const me = i => SkiBoard.name(i).replace(/ /g, '\u00a0');
  function resultList() { if ($('rlist')) list($('rlist'), G.route.id, 5); }
  /* Beside the start screen and the choice of trails. The start screen shows every trail with runs in turn. */
  function lead() {
    const on = SkiBoard.state !== 'none' && !!world && !gated(), st = G.state; document.body.classList.toggle('lead', on); if (!on || st !== 'start' && st !== 'trail') return;
    const used = st === 'start' ? world.routes.filter(r => SkiBoard.rows(r.id).length) : [], R = used.length ? used[Math.floor(G.t / 6) % used.length] : world.routes[G.trail];
    $('lsym').innerHTML = SYM(R.diff); $('ltrail').textContent = R.name; $('lmonth').textContent = monthName(); list($('llist'), R.id, 5);
    $('lyou').textContent = !SkiBoard.joined() ? 'You are not on the leaderboard.' : st === 'trail' && G.n > 1 ? 'Finished runs appear here by themselves. You are ' + me(0) + ' and ' + me(1) + '.' : 'Finished runs appear here by themselves. You are ' + me(0) + '.';
  }
  function nameForms() {
    const box = $('bnames'); box.textContent = ''; if (!SkiBoard.kind || SkiBoard.state === 'none' || !SkiBoard.joined()) return;
    for (let i = 0; i < G.n; i++) { const p = document.createElement('p'); p.textContent = (G.n > 1 ? 'Player ' + (i + 1) + ' is ' : 'You are ') + SkiBoard.name(i) + '.'; const d = document.createElement('div'); d.appendChild(p); d.appendChild(nameForm(i, p)); box.appendChild(d); }
  }
  let seenBoard = ''; function board() {
    const R = world.routes[G.trail], pub = SkiBoard.kind === 'public', on = SkiBoard.joined(); if (seenBoard !== R.id) stat('leaderboard_open', { trail: R.id }); seenBoard = R.id;
    $('bweek').textContent = R.name + ', ' + monthName(); $('brule').textContent = 'Every run that reaches the finish gets here by itself, and your best one of the month stays. Trial operation, no prize money.'; $('bpub').hidden = !pub;
    list($('blist'), R.id, 20, true); $('bdel').hidden = !pub || SkiBoard.state === 'none'; $('bdel').textContent = on ? 'Take me off the leaderboard' : 'Put me back on the leaderboard';
  }
  const fmt = t => Math.floor(t / 60) + ':' + ('0' + Math.floor(t % 60)).slice(-2);

  /* ---------- Map and displays ---------- */
  let mb = null, mv = null; function miniBase() { const c = mb = document.createElement('canvas'); c.width = 220; c.height = 220; const g = c.getContext('2d'), R = G.route, xs = R.pts.map(p => p[0]), zs = R.pts.map(p => p[1]), x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), z0 = Math.min.apply(0, zs), z1 = Math.max.apply(0, zs), k = 176 / Math.max(x1 - x0, z1 - z0); mv = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, k }; const X = x => 110 + (x - mv.x) * k, Z = z => 110 + (z - mv.z) * k; g.fillStyle = '#10233a'; g.fillRect(0, 0, 220, 220); g.fillStyle = '#4a6384'; world.data.polys.forEach(p => { g.beginPath(); p[1].forEach(q => g.lineTo(X(q[0]), Z(q[1]))); g.fill(); }); g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineJoin = g.lineCap = 'round'; g.beginPath(); R.pts.forEach(p => g.lineTo(X(p[0]), Z(p[1]))); g.stroke(); }
  let hudT = 0; function hud() {
    if (G.t - hudT < 0.08) return; hudT = G.t; $('time').textContent = fmt(G.runT || 0);
    const g = $('mini').getContext('2d'); g.drawImage(mb, 0, 0); racing().concat(act()).forEach(p => { if (p.wx === undefined) return; g.fillStyle = colOf(p); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(110 + (p.wx - mv.x) * mv.k, 110 + (p.wz - mv.z) * mv.k, 11, 0, 7); g.fill(); g.stroke(); });
    if (inNet()) { tileInfo(); const w = racing().filter(q => !q.done); $('nw').textContent = act()[0].done && w.length ? 'Still on the trail: ' + names(w) : ''; } else $('nw').textContent = '';
    act().forEach(p => { $('v' + p.i).textContent = Math.round(p.v * 3.6); const sc = score(p); $('t' + p.i).textContent = sc.gates + sc.line + ' points, ' + p.reps + (p.reps === 1 ? ' squat' : ' squats'); if (p.pop < G.t) $('pop' + p.i).className = 'pop'; const e = G.route.ev[p.evi], q = $('cue' + p.i), dt = e ? (e.s - p.s) / Math.max(5, p.v) : 9; let c = ''; if (!p.done && e && e.t === 'd' && dt < 2.4) c = 'duck'; if (!p.done && e && e.t === 'j' && dt < 2.0) c = dt < 0.75 ? 'jump now' : 'jump'; if (!c && G.sport && !p.done && p.time > 4 && G.t - Math.max(p.repT, p.time < 5 ? G.t : 0) > 4.5 && p.ks < 0.4) c = 'pump'; if (q.className !== 'cue ' + c) { q.className = 'cue ' + c; q.textContent = c === 'duck' ? 'Duck!' : c === 'pump' ? 'Down and up = speed' : c === 'jump' ? 'Get ready to jump' : c ? 'Jump!' : ''; } });
  }
  const pip = [null, null]; let pipT = 0; function pips() {
    if (G.t - pipT < 0.05) return; pipT = G.t; const on = camOn(); document.body.classList.toggle('cam', on); if (!on) return;
    const n = one(G.state) ? 1 : G.n;
    [0, 1].forEach(i => { const c = $('pip' + i); c.hidden = i >= n; if (i >= n) return; const q = G.pose && G.pose[i], a = q ? q.a : (n === 1 ? 16 / 9 : 8 / 9), h = 220, w = Math.round(h * a); if (Math.abs(c.width - w) > 2) { c.width = w; c.height = h; } S.drawSkeleton(c.getContext('2d'), c.width, h, G.players[i].input.lm, tracker && tracker.on ? tracker.cv[i] : null, colOf(G.players[i])); });
    [0, 1].forEach(i => { const p = G.players[i], b = G.state === 'gear' && p.step > 0 ? p.input.backHold : 0, r = Math.max(b, p.input.okHold); document.querySelectorAll('[data-ring="' + i + '"]').forEach(e => { e.classList.toggle('rev', b > 0); e.style.width = clamp(r, 0, 1) * 100 + '%'; }); });
  }

  /* ---------- Main loop ---------- */
  let last = 0; function frame(ts) {
    requestAnimationFrame(frame); const now = ts / 1000, dt = clamp(now - last, 0.001, 0.05); quality(now - last); last = now; G.t += dt; const pn = performance.now() / 1000;
    G.players.forEach((p, i) => { p.input.tick(pn); p.input.take().forEach(e => { if (i < G.n || G.state === 'players' || G.state === 'start') nav(i, e, true); }); });
    const st = G.state; snd.music(st); if (inNet()) netTick();
    if (st === 'count' || st === 'run') {
      const o = Math.ceil(G.cnt); if (st === 'count') { G.cnt -= dt; const c = Math.ceil(G.cnt) - 1; if (o !== Math.ceil(G.cnt) && c >= 0) snd.ding(c ? 390 : 780); $('cnt').textContent = c > 0 ? c : 'Go!'; act().forEach(p => stepRun(p, dt)); racing().forEach(g => stepGhost(g, dt)); if (G.cnt <= 0.45) go('run'); }
      else { G.runT += dt; G.frames++; for (let k = 0; k < 2; k++) act().forEach(p => stepRun(p, dt / 2)); racing().forEach(g => stepGhost(g, dt)); act().forEach(p => { if (p.wait && p.hopT > p.wait - 0.5 && G.t < p.wait) { p.jumps++; p.wait = 0; say(p, 'Huge jump!', 'big'); snd.ding(590, 4); } }); G.route.ev.forEach(e => { if (e.bar) e.bar.rotation.x = e.wob ? Math.sin((G.t - e.wob) * 14) * Math.exp(-(G.t - e.wob) * 2.5) * 0.9 : 0; }); { const on = act().filter(p => !p.air); snd.wind(Math.max.apply(0, act().map(p => p.v)), Math.max.apply(0, on.map(p => Math.abs(p.st)).concat(0)), on.length > 0); }
        if (act().concat(racing()).every(p => p.done) || G.endT && G.t > G.endT) { G.outT = G.outT || G.t + 2.2; if (G.t > G.outT) { G.outT = 0; go('result'); } } }
      if (G.state === 'result') { drawOver(dt); } else { act().forEach((p, i) => chase(p, i, dt)); hud(); }
    } else if (st === 'gear') { drawHut(dt); if (act().every(p => p.step > 2)) { if (!act().some(p => p.input.backHold > 0)) G.gearT += dt; if (G.gearT > 1.8) go('trail'); } }
    else { drawOver(dt); if (st === 'ready') { const ok = act().map(p => p.input.visible && p.input.full && Math.abs(p.input.steer) < 0.4); G.readyT = ok.every(Boolean) ? G.readyT + dt : Math.max(0, G.readyT - dt * 2); $('rdy').textContent = act().map((p, i) => (G.n > 1 ? 'Player ' + (i + 1) + ': ' : '') + (!p.input.visible ? 'not visible' : !p.input.full ? 'feet missing, step back' : 'clearly visible')).join('  ·  '); $('rdyb').style.width = clamp(G.readyT / 1.5, 0, 1) * 100 + '%'; if (G.readyT > 1.5) go('gear'); } if (st === 'start' && G.t % 1 < dt) ui(); if (st === 'result' && G.offerT > 0 && G.t % 1 < dt) resultHint(); }
    if ((ts / 33 | 0) % 2 === 0 && st !== 'gear') world.tick(G.t); pips(); if (link && G.t % 1 < dt && (TV || !room)) link.send({ t: 'mode', players: one(st) ? 1 : G.n });
  }

  /* ---------- Input ---------- */
  function sound() { snd.mute = !snd.mute; $('mute').textContent = snd.mute ? 'Sound on' : 'Sound off'; stat('sound', { on: !snd.mute }); }
  function bind() {
    bindNet();
    const form = () => gated() || G.state === 'start' || G.state === 'net', spots = () => [].slice.call(document.querySelectorAll(gated() ? '#ask button, #ask a' : '.scr.' + G.state + ' button, .scr.' + G.state + ' input, .av button')).filter(b => b.offsetParent && !b.disabled);      // start and room screens also work with a TV remote
    const K = { ArrowLeft: [0, 'l', 'left'], ArrowRight: [0, 'r', 'right'], ArrowDown: [0, 'd'], ArrowUp: [0, 'j', 'jump'], a: [1, 'l', 'left'], d: [1, 'r', 'right'], s: [1, 'd'], w: [1, 'j', 'jump'], e: [1, 'o', 'ok'] };
    const held = {}, free = k => { if (held[k]) held[k][0].kb[held[k][1]] = 0; delete held[k]; };      // remembers which player a key was pressed for
    addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT' && (G.state !== 'net' || e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; snd.init(); const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (e.keyCode === 10009 || k === 'Escape' || k === 'Backspace') { e.preventDefault(); if (gated()) { if (!$('askno').hidden) $('askyes').click(); return; } return back(); } if (k === 'm') { sound(); return; }
      if (k === 'Enter' || k === ' ') { e.preventDefault(); if (form()) { const b = document.activeElement; if (b && b.click && b.closest && b.closest('.scr,#ask')) return b.click(); if (gated()) return; return G.state === 'net' ? nav(0, 'ok') : go('players'); } if (G.state === 'run') return jump(G.players[0]); const g0 = G.state === 'gear' && G.n > 1 && G.players[0].step > 2 ? 1 : 0; return nav(g0, 'ok'); }
      const m = K[k]; if (!m) return; e.preventDefault(); if (form()) { const b = spots(), i = b.indexOf(document.activeElement); if (b.length && k.length > 1) b[(i + (k === 'ArrowLeft' || k === 'ArrowUp' ? b.length - 1 : 1)) % b.length].focus(); return; }
      let i = m[0]; if (G.state === 'gear' && i === 0 && G.n > 1 && G.players[0].step > 2 && (m[1] !== 'd' || TV && G.players[1].step > 0)) i = 1; if (G.n === 1) i = 0; const p = G.players[i]; if (m[1] in p.kb) { free(k); held[k] = [p, m[1]]; p.kb[m[1]] = 1; } if (m[1] === 'd' && !e.repeat) nav(i, 'back'); if (m[2] && !(e.repeat && m[2] !== 'left' && m[2] !== 'right')) nav(i, m[2]); });
    addEventListener('keyup', e => free(e.key.length === 1 ? e.key.toLowerCase() : e.key));
    addEventListener('blur', () => G.players.forEach(p => { p.kb = { l: 0, r: 0, d: 0 }; }));
    $('scam').onclick = startCam; $('sgo').onclick = () => { snd.init(); go('players'); }; $('skey').onclick = () => { snd.init(); go('players'); }; $('np1').onclick = () => choose(1); $('np2').onclick = () => choose(2); $('np3').onclick = () => { snd.init(); choose(3); }; $('lv0').onclick = () => level(0); $('lv1').onclick = () => level(1); $('tboard').onclick = $('rboardb').onclick = () => go('board'); $('bback').onclick = () => go('trail'); $('bdel').onclick = () => { const on = SkiBoard.joined(); if (on) SkiBoard.leave(); else SkiBoard.join(); stat(on ? 'leaderboard_remove' : 'leaderboard_join'); nameForms(); board(); }; SkiBoard.onchange = () => { lead(); if (G.state === 'board') board(); if (G.state === 'result') resultList(); }; $('rdyskip').onclick = () => go('gear');
    document.querySelectorAll('[data-nav]').forEach(b => { b.onclick = () => { const a = b.getAttribute('data-nav').split(' '); nav(+a[0], a[1]); }; }); $('tdots').onclick = $('bdots').onclick = e => { const b = e.target.closest('button'); if (b) pick(+b.getAttribute('data-k')); };
    $('ragain').onclick = () => { G.resT = 0; go('trail'); }; $('rgear').onclick = () => go('gear'); $('back').onclick = () => { if (guest() && G.state !== 'net') { quit(); go('start'); } else back(); }; $('mute').onclick = sound;
    document.querySelectorAll('[data-pad]').forEach(b => { const k = b.getAttribute('data-pad'), set = v => e => { e.preventDefault(); const p = G.players[0]; if (k === 'j') { if (v) nav(0, 'jump'); } else p.kb[k] = v; }; b.addEventListener('touchstart', set(1), { passive: false }); ['touchend', 'touchcancel'].forEach(t => b.addEventListener(t, set(0), { passive: false })); b.addEventListener('mousedown', set(1)); b.addEventListener('mouseup', set(0)); b.addEventListener('mouseleave', set(0)); }); addEventListener('touchstart', () => { document.body.classList.add('touch'); snd.init(); }, { passive: true }); addEventListener('contextmenu', e => { if (document.body.classList.contains('touch')) e.preventDefault(); }); addEventListener('resize', resize);
  }

  async function boot() {
    const bar = t => { $('load').textContent = t; };
    try {
      bar('Loading trail data'); const r = await fetch('data/liberty.json'); if (!r.ok) throw new Error('Trail data missing'); const data = await r.json(); if (document.fonts && document.fonts.load) await Promise.all([document.fonts.load('700 20px "Barlow Condensed"'), document.fonts.load('500 20px Barlow')]).catch(() => { });
      bar('The characters are getting dressed'); await Promise.all([SkiGear.load(), SkiWorld.load()]); bar('Building the mountain'); await new Promise(q => setTimeout(q, 30));
      ren = new T.WebGLRenderer({ canvas: $('c'), antialias: !low, powerPreference: 'high-performance' }); ren.setScissorTest(true); if (!ren.capabilities.isWebGL2) low = true; low = low || Math.min(innerWidth, innerHeight) < 500; ren.shadowMap.enabled = !low; ren.shadowMap.type = T.PCFSoftShadowMap; pr = TV ? Math.min(1, 1280 / innerWidth) : Math.min(devicePixelRatio || 1, low ? 1.25 : 1.5);
      world = G.world = new SkiWorld.World(data, low); over = new T.PerspectiveCamera(48, 1, 2, 9000); G.players = [new Player(0), new Player(1)]; hut = buildHut(); resize(); bind(); world.plant(null); G.trail = Math.max(0, world.routes.findIndex(r => r.id === 'dipsy')); go('start'); stat('loaded', { seconds: Math.round(performance.now() / 1000), quality: low ? 'low' : 'high' }); requestAnimationFrame(frame);
      fetch('info').then(q => q.ok ? q.json() : null).then(j => { SkiBoard.init(!!(j && j.skiServer)); info = j; asked = true; const c = roomIn(location.hash); if (online() && c.length > 2 && G.state === 'start') { invited = c; $('ncode').value = nice(c); go('net'); $('nname').focus(); } ui(); if (!j || !j.skiServer || j.home === false) return; link = new S.Link(m => { if (room && !TV) return; if (m.t === 'pose' && Array.isArray(m.p)) { G.remote = G.t; feed(m.p.slice(0, 2).map(S.unpack)); } if (m.t === 'key' && (m.i === 0 || m.i === 1) && ['left', 'right', 'ok', 'jump'].indexOf(m.k) >= 0) { if (G.state === 'start' && m.k === 'ok') go('players'); else nav(m.i, m.k); } }, () => ui()); ui(); }).catch(() => { asked = true; SkiBoard.init(false); ui(); });
    } catch (e) { console.error(e); bar('The game could not start: ' + e.message); }
  }
  boot();
})();
