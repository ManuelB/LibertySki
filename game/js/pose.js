/* Body control: turns 33 body points into steering, squat, jump, arms up and pole push.
   Deliberately without modern syntax such as ?. or ??, so older Samsung TVs (Chromium 69+) can parse it. */
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  // Smoothing: calm with little movement, quick with a lot of movement (one euro filter)
  function Euro(minCut, beta) { this.c = minCut; this.b = beta; this.x = null; this.dx = 0; }
  Euro.prototype.f = function (x, dt) {
    if (this.x === null) { this.x = x; return x; }
    const al = c => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
    this.dx += al(1) * ((x - this.x) / dt - this.dx);
    this.x += al(this.c + this.b * Math.abs(this.dx)) * (x - this.x);
    return this.x;
  };

  /* One player. feed() takes the points, afterwards steer, crouch etc. are ready. */
  function PoseInput() {
    this.steer = 0; this.crouch = 0; this.visible = false; this.full = false;
    this.lm = null; this.world = null; this.okHold = 0;
    this.last = 0; this.hist = []; this.hRef = 0; this.tRef = 0; this.hipRef = null; this.ankRef = null;
    this.locked = false; this.events = []; this.jumpT = 0; this.navT = 0; this.navDir = 0; this.okArmed = true; this.upT = -9; this.backHold = 0; this.backArmed = false;
    this.fs = new Euro(1.6, 2.5); this.fc = new Euro(2.0, 2.0);
  }
  PoseInput.prototype.emit = function (e) { if (this.events.length < 8) this.events.push(e); };
  PoseInput.prototype.take = function () { const e = this.events; this.events = []; return e; };
  PoseInput.prototype.recalibrate = function () { this.hist = []; this.hipRef = null; this.ankRef = null; };
  PoseInput.prototype.tick = function (now) {           // now in seconds
    if (now - this.last > 0.7) { this.visible = false; this.full = false; this.steer *= 0.9; this.crouch *= 0.9; this.okHold = 0; this.backHold = 0; this.backArmed = false; this.lm = null; this.world = null; }
  };
  PoseInput.prototype.feed = function (lm, world, aspect, now) {
    if (!lm || lm.length < 29) return;
    const vis = i => (lm[i].v === undefined ? 1 : lm[i].v);
    if (Math.min(vis(11), vis(12)) < 0.5 || Math.min(vis(23), vis(24)) < 0.35) return;
    const dt = clamp(now - this.last, 0.008, 0.2); this.last = now;
    const P = i => ({ x: lm[i].x * aspect, y: lm[i].y });
    const S = mid(P(11), P(12)), H = mid(P(23), P(24)), A = mid(P(27), P(28));
    const feet = Math.min(vis(27), vis(28)) > 0.45 && A.y < 1.03;
    const T = Math.hypot(S.x - H.x, S.y - H.y);
    if (T < 0.03) return;
    this.visible = true; this.full = feet; this.lm = lm; this.world = world;

    // Reference height when standing: a high value of the last seconds
    const h = (feet ? A.y : H.y + T * 1.55) - S.y;
    if (!this.locked) {
      this.hist.push([h, T]); if (this.hist.length > 150) this.hist.shift();
      const q = k => { const a = this.hist.map(v => v[k]).sort((m, n) => m - n); return a[Math.floor(a.length * 0.85)]; };
      this.hRef = q(0); this.tRef = q(1);
    } else if (h > this.hRef) this.hRef += (h - this.hRef) * 0.02;
    else if (h > this.hRef * 0.93) this.hRef += (h - this.hRef) * 0.004;
    const hRef = this.hRef || h, tRef = this.tRef || T;

    // Steering: how far the body leans. Your right side is on the left in the camera image, hence the minus.
    const tilt = feet ? -(S.x - A.x) / hRef / 0.20 : -(S.x - H.x) / tRef / 0.32;
    const dead = Math.abs(tilt) < 0.14 ? 0 : (Math.abs(tilt) - 0.14) / 0.86 * Math.sign(tilt);
    this.steer = clamp(this.fs.f(dead, dt), -1, 1);

    // squat
    this.crouch = clamp(this.fc.f(clamp((1 - h / hRef - 0.09) / 0.23, 0, 1), dt), 0, 1);

    // Jump: hips and feet go up together
    if (this.hipRef === null) { this.hipRef = H.y; this.ankRef = A.y; }
    const rise = (this.hipRef - H.y) / tRef, footRise = feet ? (this.ankRef - A.y) / tRef : rise;
    if (rise > 0.16 && footRise > 0.07 && now - this.jumpT > 0.8) { this.jumpT = now; this.emit('jump'); }
    if (this.crouch < 0.25 && rise < 0.1) { const k = clamp(dt / 1.5, 0, 1); this.hipRef += (H.y - this.hipRef) * k; this.ankRef += (A.y - this.ankRef) * k; }

    // Holding both arms up = confirm
    const up = lm[15].y < lm[0].y - 0.08 * tRef && lm[16].y < lm[0].y - 0.08 * tRef;
    if (up && this.okArmed) { this.okHold += dt / 0.7; if (this.okHold >= 1) { this.okHold = 0; this.okArmed = false; this.emit('ok'); } }
    if (!up) { this.okHold = 0; this.okArmed = true; }

    // Holding a squat briefly = back. The next squat only counts after standing up.
    if (this.crouch < 0.25) this.backArmed = true;
    if (this.backArmed && this.crouch > 0.6 && !up && Math.abs(this.steer) < 0.5) { this.backHold += dt / 0.5; if (this.backHold >= 1) { this.backHold = 0; this.backArmed = false; this.emit('back'); } }
    else this.backHold = 0;

    // Pole push: both hands quickly down from shoulder height
    const hands = (lm[15].y + lm[16].y) / 2;
    if (hands < S.y + 0.4 * T) this.upT = now;
    else if (hands > H.y - 0.05 * T && now - this.upT < 0.6) { this.upT = -9; this.emit('push'); }

    // Leaning = browse, holding it repeats
    const dir = up ? 0 : this.steer > 0.5 ? 1 : this.steer < -0.5 ? -1 : 0;
    if (dir && (dir !== this.navDir || now - this.navT > 1.0)) { this.navT = now; this.navDir = dir; this.emit(dir > 0 ? 'right' : 'left'); }
    if (Math.abs(this.steer) < 0.25) this.navDir = 0;
  };

  /* Camera and detection. With two players each half of the image gets its own detector,
     so nobody can take over the other one's character. */
  function Tracker(base) {
    this.base = base; this.players = 1; this.det = []; this.on = false; this.onpose = null;
    this.video = document.createElement('video'); this.video.muted = true; this.video.setAttribute('playsinline', '');
    this.cv = [0, 1].map(() => document.createElement('canvas')); this.fps = 0;
  }
  const CAMERA = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' };
  Tracker.prototype.start = async function (status, ready) {      // ready: a camera that is already open, otherwise it is opened here
    status('Opening the camera');
    const stream = ready || await navigator.mediaDevices.getUserMedia({ audio: false, video: CAMERA });
    this.stream = stream; this.video.srcObject = stream; await this.video.play();
    status('Loading body detection');
    if (!window.Pose) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = this.base + 'pose.js'; s.onload = ok; s.onerror = () => no(new Error('Body detection not found')); document.head.appendChild(s); });
    await this.need(1);
    this.on = true; this.loop();
  };
  Tracker.prototype.stop = function () { this.on = false; if (this.stream) this.stream.getTracks().forEach(t => t.stop()); };
  // Model files are stored as JSON (base64) because some web hosts do not serve the original formats
  const PACKED = ['pose_landmark_lite.tflite', 'pose_solution_packed_assets.data', 'pose_web.binarypb'], urls = {};
  async function assets(base) { await Promise.all(PACKED.map(async n => { if (urls[n]) return; const r = await fetch(base + n.replace('.', '_') + '.json'); if (!r.ok) throw new Error('Model file missing: ' + n); const b = atob((await r.json())[0].base64), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); urls[n] = URL.createObjectURL(new Blob([a], { type: 'application/octet-stream' })); })); }
  Tracker.prototype.need = async function (n) {
    await assets(this.base);
    while (this.det.length < n) {
      const d = { res: null }, p = new window.Pose({ locateFile: f => urls[f] || this.base + f });
      p.setOptions({ modelComplexity: 0, smoothLandmarks: true, enableSegmentation: false, minDetectionConfidence: 0.55, minTrackingConfidence: 0.5 });
      p.onResults(r => { d.res = r; }); await p.initialize(); d.p = p; this.det.push(d);
    }
  };
  Tracker.prototype.setPlayers = async function (n) { await this.need(n); this.players = n; };
  Tracker.prototype.loop = async function () {
    let lastT = -1;
    while (this.on) {
      const v = this.video, t0 = performance.now();
      if (v.readyState >= 2 && v.currentTime !== lastT) {
        lastT = v.currentTime;
        const n = this.players, W = v.videoWidth, H = v.videoHeight, sw = W / n, out = [];
        for (let i = 0; i < n; i++) {
          // Player 1 stands on the left in front of the screen, so on the right in the unmirrored camera image
          const c = this.cv[i], sx = n === 2 ? (i === 0 ? sw : 0) : 0, h = 384, w = Math.round(h * sw / H);
          if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
          c.getContext('2d').drawImage(v, sx, 0, sw, H, 0, 0, w, h);
          const d = this.det[i]; d.res = null;
          try { await d.p.send({ image: c }); } catch (e) { console.error(e); }
          const r = d.res, ok = r && r.poseLandmarks;
          out.push(ok ? { a: w / h, l: r.poseLandmarks.map(p => ({ x: p.x, y: p.y, v: p.visibility })), w: r.poseWorldLandmarks ? r.poseWorldLandmarks.map(p => ({ x: p.x, y: p.y, z: p.z })) : null } : null);
        }
        const ms = performance.now() - t0; this.fps += (1000 / Math.max(ms, 33) - this.fps) * 0.1;
        if (this.onpose) this.onpose(out);
      }
      await new Promise(r => setTimeout(r, Math.max(4, 33 - (performance.now() - t0))));
    }
  };

  const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
  /* Draws the camera image (if there is one) and the skeleton, mirrored */
  function drawSkeleton(ctx, w, h, lm, img, color) {
    ctx.save(); ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#10233a'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w, 0); ctx.scale(-1, 1);
    if (img) { ctx.globalAlpha = 0.75; ctx.drawImage(img, 0, 0, w, h); ctx.globalAlpha = 1; }
    if (lm) {
      const seen = i => (lm[i].v === undefined ? 1 : lm[i].v) > 0.4;
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(3, h / 34); ctx.strokeStyle = color;
      BONES.forEach(b => { if (!seen(b[0]) || !seen(b[1])) return; ctx.beginPath(); ctx.moveTo(lm[b[0]].x * w, lm[b[0]].y * h); ctx.lineTo(lm[b[1]].x * w, lm[b[1]].y * h); ctx.stroke(); });
      ctx.fillStyle = '#fff';
      [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach(i => { if (!seen(i)) return; ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, h / 48 + (i ? 0 : h / 40), 0, 7); ctx.fill(); });
    }
    ctx.restore();
  }

  /* Connection to the small laptop server: the camera page sends, the TV receives */
  function Link(onmsg, onstate) {
    this.ok = false; this.ws = null; const self = this;
    const open = () => {
      let ws; try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return; }
      self.ws = ws;
      ws.onopen = () => { self.ok = true; onstate(true); };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } onmsg(m); };
      ws.onclose = () => { self.ok = false; onstate(false); setTimeout(open, 1500); };
    };
    open();
  }
  Link.prototype.send = function (o) { if (this.ok && this.ws.bufferedAmount < 60000) this.ws.send(JSON.stringify(o)); };

  // Compact network format: points only, never images
  const r3 = v => Math.round(v * 1000) / 1000;
  const pack = p => p ? { a: r3(p.a), l: [].concat.apply([], p.l.map(q => [r3(q.x), r3(q.y), Math.round((q.v === undefined ? 1 : q.v) * 100) / 100])), w: p.w ? [].concat.apply([], p.w.map(q => [r3(q.x), r3(q.y), r3(q.z)])) : null } : null;
  const three = (a, k) => { const o = []; for (let i = 0; i + 2 < a.length; i += 3) { const p = { x: +a[i], y: +a[i + 1] }; p[k] = +a[i + 2]; o.push(p); } return o; };
  const unpack = p => p && Array.isArray(p.l) && p.l.length === 99 ? { a: +p.a || 1, l: three(p.l, 'v'), w: Array.isArray(p.w) && p.w.length === 99 ? three(p.w, 'z') : null } : null;

  window.SkiPose = { CAMERA, PoseInput, Tracker, Link, drawSkeleton, pack, unpack, clamp };
})();
