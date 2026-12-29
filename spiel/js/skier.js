/* Die Figur: Ausrüstung (Helm, Jacke, Ski) und ein Gelenkskelett, das dem Körper des Spielers folgt. */
(function () {
  'use strict';
  const T = THREE, clamp = SkiPose.clamp, lerp = (a, b, k) => a + (b - a) * k;
  const mat = (c, o) => new T.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t; }
  const add = (g, geo, m, x, y, z, rx, ry, rz) => { const o = new T.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };

  /* ---------- Helme ---------- */
  function shell(g, color) {
    add(g, new T.SphereGeometry(0.142, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), mat(color), 0, 0.01, 0.005, 0.12);
    add(g, new T.BoxGeometry(0.03, 0.09, 0.07), mat(color), 0.125, -0.05, 0.02); add(g, new T.BoxGeometry(0.03, 0.09, 0.07), mat(color), -0.125, -0.05, 0.02);
  }
  const HELMETS = [
    { name: 'Gletscher', c: '#2f7fe0', make(g) { shell(g, '#2f7fe0'); [-1, 0, 1].forEach(i => add(g, new T.BoxGeometry(0.022, 0.01, 0.1), mat('#12305a'), i * 0.05, 0.145 - Math.abs(i) * 0.012, 0.02)); } },
    { name: 'Rennstreifen', c: '#e2322d', make(g) { shell(g, '#e2322d'); for (let i = 0; i < 9; i++) { const a = -0.62 + i * 0.26; add(g, new T.BoxGeometry(0.05, 0.012, 0.046), mat('#ffffff'), 0, 0.01 + Math.cos(a) * 0.142, 0.005 + Math.sin(a) * 0.142, a); } } },
    { name: 'Hai', c: '#7d93a8', make(g) { shell(g, '#7d93a8'); const f = add(g, new T.ConeGeometry(0.085, 0.17, 4), mat('#5f7488'), 0, 0.2, 0.05, 0.5); f.scale.x = 0.22;
      for (let i = -3; i <= 3; i++) add(g, new T.ConeGeometry(0.014, 0.035, 4), mat('#ffffff'), i * 0.03, 0.055, -0.142 + Math.abs(i) * 0.006, Math.PI); } },
    { name: 'Einhorn', c: '#fff3fa', make(g) { shell(g, '#fff3fa'); add(g, new T.ConeGeometry(0.026, 0.2, 8), mat('#f5b82e', { emissive: '#5a3a00' }), 0, 0.21, -0.075, -0.5);
      ['#ff6fae', '#9b6bff', '#46c8e8', '#ff6fae', '#9b6bff'].forEach((c, i) => add(g, new T.SphereGeometry(0.04, 8, 6), mat(c), 0, 0.15 - i * i * 0.011, 0.02 + i * 0.038)); } },
    { name: 'Hase', c: '#c9b2f0', make(g) { shell(g, '#c9b2f0'); [-1, 1].forEach(s => { const e = add(g, new T.SphereGeometry(0.045, 10, 8), mat('#c9b2f0'), s * 0.06, 0.245, 0.02, 0.15, 0, -s * 0.18); e.scale.set(0.8, 3, 0.5); const i = add(g, new T.SphereGeometry(0.03, 10, 8), mat('#ff9cc0'), s * 0.06, 0.245, 0.002, 0.15, 0, -s * 0.18); i.scale.set(0.8, 3.2, 0.5); }); } },
    { name: 'Drache', c: '#2fa35a', make(g) { shell(g, '#2fa35a'); for (let i = 0; i < 5; i++) { const a = -0.55 + i * 0.5; add(g, new T.ConeGeometry(0.028, 0.085, 4), mat('#ffcf3a'), 0, Math.cos(a) * 0.165, Math.sin(a) * 0.165, a); }
      [-1, 1].forEach(s => add(g, new T.ConeGeometry(0.022, 0.12, 6), mat('#fff0c0'), s * 0.1, 0.13, -0.02, 0, 0, -s * 0.6)); } }
  ];

  /* ---------- Jacken: Muster als Textur ---------- */
  const zip = (g, w, h, c) => { g.fillStyle = c; g.fillRect(w / 2 - 2, 0, 4, h); };
  const JACKETS = [
    { name: 'Feuerrot', c: '#e23a2e', draw(g, w, h) { g.fillStyle = '#e23a2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, h * 0.28, w, h * 0.07); g.fillStyle = '#8f1b16'; g.fillRect(0, h * 0.86, w, h * 0.14); zip(g, w, h, '#fff'); } },
    { name: 'Norweger', c: '#1d3f78', draw(g, w, h) { g.fillStyle = '#1d3f78'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; const s = w / 32;
      for (let i = 0; i < 32; i++) { [0.18, 0.62].forEach(y => { if (i % 2) g.fillRect(i * s, h * y, s, h * 0.03); }); const k = Math.abs(i % 8 - 4); g.fillRect(i * s, h * (0.3 + k * 0.03), s, h * 0.035); g.fillRect(i * s, h * (0.54 - k * 0.03), s, h * 0.035); if (k === 4) { g.fillStyle = '#e8463a'; g.fillRect(i * s - s / 2, h * 0.41, s * 2, h * 0.04); g.fillStyle = '#fff'; } } } },
    { name: 'Regenbogen', c: '#35b7c9', draw(g, w, h) { ['#ff4d5e', '#ff9f2e', '#ffdc3b', '#49c46a', '#35b7c9', '#5a6cf0', '#a85be0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, h * i / 7, w, h / 7 + 1); }); } },
    { name: 'Sternenhimmel', c: '#4b2a94', draw(g, w, h) { g.fillStyle = '#4b2a94'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd84a'; for (let i = 0; i < 22; i++) { const x = (i * 61) % w, y = (i * 37 + 9) % h, r = 5 + i % 3 * 2.5; g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - 1.57, q = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); } } },
    { name: 'Tiger', c: '#f58a1f', draw(g, w, h) { g.fillStyle = '#f58a1f'; g.fillRect(0, 0, w, h); g.fillStyle = '#23160c'; for (let r = 0; r < 6; r++) for (let i = 0; i < 6; i++) { const x = (i + (r % 2) / 2) * w / 6, y = (r + 0.5) * h / 6; g.beginPath(); g.moveTo(x - 17, y - 3); g.quadraticCurveTo(x, y + 9, x + 17, y - 3); g.quadraticCurveTo(x, y + 1, x - 17, y - 3); g.fill(); } } },
    { name: 'Pistenraupe', c: '#d8f03a', draw(g, w, h) { g.fillStyle = '#d8f03a'; g.fillRect(0, 0, w, h); [0.35, 0.65].forEach(y => { g.fillStyle = '#ff6a1f'; g.fillRect(0, h * y - 9, w, 28); g.fillStyle = '#f4f7fa'; g.fillRect(0, h * y - 2, w, 14); }); zip(g, w, h, '#3a4634'); } }
  ];

  /* ---------- Ski ---------- */
  const SKIS = [
    { name: 'Blitz', c: '#ffd21f', draw(g, w, h) { g.fillStyle = '#ffd21f'; g.fillRect(0, 0, w, h); g.fillStyle = '#17202c'; g.beginPath(); for (let i = 0; i <= 16; i++) g.lineTo(i % 2 ? w * 0.85 : w * 0.3, h * i / 16); for (let i = 16; i >= 0; i--) g.lineTo(i % 2 ? w * 0.65 : w * 0.1, h * i / 16); g.fill(); } },
    { name: 'Eisvogel', c: '#12b5c4', draw(g, w, h) { g.fillStyle = '#12b5c4'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff7a2a'; g.fillRect(0, 0, w, h * 0.28); g.fillStyle = '#fff'; g.fillRect(0, h * 0.28, w, h * 0.03); g.fillStyle = '#0b5f8a'; g.fillRect(0, h * 0.7, w, h * 0.3); } },
    { name: 'Lakritz', c: '#ff4fa0', draw(g, w, h) { g.fillStyle = '#1b1d24'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff4fa0'; for (let i = 0; i < 12; i += 2) g.fillRect(0, h * i / 12, w, h / 24); } },
    { name: 'Zuckerstange', c: '#e2322d', draw(g, w, h) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e2322d'; g.lineWidth = 11; for (let y = -40; y < h + 40; y += 28) { g.beginPath(); g.moveTo(-8, y + 28); g.lineTo(w + 8, y); g.stroke(); } } },
    { name: 'Blumenwiese', c: '#49b356', draw(g, w, h) { g.fillStyle = '#49b356'; g.fillRect(0, 0, w, h); ['#fff', '#ffdc3b', '#ff7fb2'].forEach((c, k) => { for (let i = k; i < 18; i += 3) { const x = w * (0.25 + (i % 4) * 0.17), y = h * (i + 0.5) / 18; g.fillStyle = c; for (let a = 0; a < 5; a++) { g.beginPath(); g.arc(x + Math.cos(a * 1.26) * 4, y + Math.sin(a * 1.26) * 4, 3.2, 0, 7); g.fill(); } g.fillStyle = '#f59a1c'; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); } }); } },
    { name: 'Rakete', c: '#c9d3de', draw(g, w, h) { g.fillStyle = '#dfe6ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#e2322d'; g.fillRect(0, 0, w, h * 0.16); g.fillStyle = '#2553c9'; [0.3, 0.42, 0.54].forEach(y => { g.beginPath(); g.arc(w / 2, h * y, w * 0.24, 0, 7); g.fill(); }); g.fillStyle = '#ff9f2e'; g.fillRect(0, h * 0.88, w, h * 0.06); g.fillStyle = '#ffdc3b'; g.fillRect(0, h * 0.94, w, h * 0.06); } }
  ];
  const cache = {}; const once = (k, f) => cache[k] || (cache[k] = f());

  function skiGeo() {
    const g = new T.BoxGeometry(0.1, 0.022, 1.62, 1, 1, 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i), f = clamp((-z - 0.55) / 0.26, 0, 1), b = clamp((z - 0.72) / 0.09, 0, 1); p.setY(i, p.getY(i) + f * f * 0.13 + b * b * 0.02); p.setX(i, p.getX(i) * (1 - f * f * 0.55) * (1 + 0.2 * Math.abs(z))); }
    p.needsUpdate = true; g.computeVertexNormals(); return g;
  }

  const NAMES = ['head', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR'];
  /* Grundhaltung, wenn keine Kamera da ist, und Beine während der Fahrt. x rechts, y hoch, f nach vorn */
  function basePose(steer, crouch, armsUp, air) {
    const c = clamp(crouch, 0, 1), hipY = 0.9 - 0.4 * c, hipF = -0.03 - 0.2 * c, b = 0.22 + 0.9 * c, hx = steer * 0.13, sx = steer * 0.3;
    const sy = hipY + 0.5 * Math.cos(b), sf = hipF + 0.5 * Math.sin(b), lift = air ? 0.1 : 0, J = {};
    J.head = [sx * 1.15, sy + 0.27 - 0.05 * c, sf + 0.06 + 0.06 * c];
    [['L', -1], ['R', 1]].forEach(q => {
      const k = q[0], s = q[1];
      J['sh' + k] = [sx + s * 0.19, sy, sf]; J['hip' + k] = [hx + s * 0.1, hipY, hipF];
      J['kn' + k] = [hx * 0.7 + s * 0.13, 0.5 - 0.07 * c + lift * 0.5, 0.1 + 0.24 * c]; J['an' + k] = [s * 0.13, 0.1 + lift, 0];
      if (armsUp) { J['el' + k] = [sx + s * 0.3, sy + 0.2, sf]; J['ha' + k] = [sx + s * 0.27, sy + 0.5, sf + 0.02]; }
      else { J['el' + k] = [sx + s * (0.36 - 0.1 * c), sy - 0.2, sf + 0.1 + 0.1 * c]; J['ha' + k] = [sx + s * (0.36 - 0.24 * c), sy - 0.28 + 0.12 * c, sf + 0.36 + 0.12 * c]; }
    });
    return J;
  }
  /* Echte Körperpunkte (Meter, Ursprung Hüfte) auf die Figur übertragen */
  function realPose(J, w, mirror) {
    const v = i => [-w[i].x, -w[i].y, -w[i].z * 0.75], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(a[0], a[1], a[2]);
    const shM = [0, 1, 2].map(k => (v(11)[k] + v(12)[k]) / 2), hiM = [0, 1, 2].map(k => (v(23)[k] + v(24)[k]) / 2), sc = 0.5 / Math.max(0.2, len(sub(shM, hiM)));
    if (mirror) {
      const low = Math.min(v(27)[1], v(28)[1]), at = i => { const p = v(i); return [p[0] * sc, (p[1] - low) * sc + 0.1, p[2] * sc]; };
      const m = { shL: 11, shR: 12, elL: 13, elR: 14, haL: 15, haR: 16, hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28 };
      Object.keys(m).forEach(k => { J[k] = at(m[k]); });
      const e = at(7), f = at(8); J.head = [(e[0] + f[0]) / 2, Math.max((e[1] + f[1]) / 2, (J.shL[1] + J.shR[1]) / 2 + 0.22) + 0.04, (J.shL[2] + J.shR[2]) / 2 + 0.04];
    } else [['L', 11, 13, 15], ['R', 12, 14, 16]].forEach(q => {
      const s = v(q[1]), e = sub(v(q[2]), s), h = sub(v(q[3]), s), o = J['sh' + q[0]];
      J['el' + q[0]] = [o[0] + e[0] * sc, o[1] + e[1] * sc, o[2] + e[2] * sc + 0.03]; J['ha' + q[0]] = [o[0] + h[0] * sc, o[1] + h[1] * sc, o[2] + h[2] * sc + 0.06];
    });
    return J;
  }

  const UP = new T.Vector3(0, 1, 0), va = new T.Vector3(), vb = new T.Vector3(), vd = new T.Vector3();
  function bone(m, a, b, over) { va.copy(a); vb.copy(b); vd.subVectors(vb, va); const l = Math.max(0.02, vd.length()); m.position.addVectors(va, vb).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, vd.multiplyScalar(1 / l)); m.scale.y = l * (over || 1); }

  function Skier(pants) {
    const g = this.group = new T.Group(), M = this.M = { jacket: mat('#fff'), sleeve: mat('#fff'), pants: mat(pants), glove: mat('#1b2430'), boot: mat('#2b323c'), skin: mat('#f0c3a0'), lens: mat('#ffb02e', { emissive: '#7a3b00' }), frame: mat('#141a22'), ski: mat('#fff') };
    const cyl = (a, b) => { const c = new T.CylinderGeometry(a, b, 1, 10, 1); return c; };
    const B = this.B = {};
    B.torso = add(g, once('torso', () => { const c = new T.LatheGeometry([[0.162, -0.54], [0.172, -0.45], [0.172, -0.25], [0.182, 0], [0.198, 0.22], [0.192, 0.36], [0.15, 0.45], [0.07, 0.52]].map(q => new T.Vector2(q[0], q[1])), 20); c.scale(1, 1, 0.7); return c; }), M.jacket);
    B.collar = add(g, once('collar', () => cyl(0.062, 0.085)), M.sleeve);
    ['L', 'R'].forEach(k => {
      B['ua' + k] = add(g, once('ua', () => cyl(0.062, 0.056)), M.sleeve); B['fa' + k] = add(g, once('fa', () => cyl(0.056, 0.046)), M.sleeve);
      B['sj' + k] = add(g, once('sj', () => new T.SphereGeometry(0.075, 12, 8)), M.sleeve); B['ej' + k] = add(g, once('ej', () => new T.SphereGeometry(0.058, 10, 8)), M.sleeve);
      B['gl' + k] = add(g, once('gl', () => new T.SphereGeometry(0.062, 10, 8)), M.glove);
      B['th' + k] = add(g, once('th', () => cyl(0.076, 0.09)), M.pants); B['sh' + k] = add(g, once('shn', () => cyl(0.062, 0.076)), M.pants); B['kj' + k] = add(g, once('kj', () => new T.SphereGeometry(0.079, 10, 8)), M.pants);
      const f = B['ft' + k] = new T.Group(); add(f, once('bt', () => new T.BoxGeometry(0.105, 0.15, 0.27)), M.boot, 0, -0.015, -0.03); add(f, once('ski', skiGeo), M.ski, 0, -0.095, -0.12); g.add(f);
      const p = B['po' + k] = new T.Group(); add(p, once('pole', () => new T.CylinderGeometry(0.009, 0.006, 1.0, 5)), M.frame, 0, -0.42, 0.12, -0.28); add(p, once('bask', () => new T.CylinderGeometry(0.04, 0.04, 0.012, 8)), M.frame, 0, -0.82, 0.235, -0.28); g.add(p);
    });
    B.seat = add(g, once('seat', () => new T.SphereGeometry(0.15, 14, 10)), M.pants); B.seat.scale.set(1.1, 0.8, 0.85);
    const h = B.head = new T.Group(); add(h, once('face', () => new T.SphereGeometry(0.118, 18, 14)), M.skin, 0, -0.015, 0);
    add(h, once('frame', () => new T.BoxGeometry(0.21, 0.085, 0.05)), M.frame, 0, 0.004, -0.122); add(h, once('lens', () => new T.BoxGeometry(0.18, 0.06, 0.03)), M.lens, 0, 0.004, -0.14);
    add(h, once('smile', () => new T.TorusGeometry(0.032, 0.006, 5, 10, Math.PI)), mat('#a04a3a'), 0, -0.058, -0.108, 0.25, 0, Math.PI);
    this.helmet = new T.Group(); h.add(this.helmet); g.add(h); h.scale.setScalar(1.26);
    this.J = {}; NAMES.forEach(n => { this.J[n] = new T.Vector3(0, 1, 0); }); this.first = true; this.gear = { helmet: -1, jacket: -1, ski: -1 };
    this.setGear({ helmet: 0, jacket: 0, ski: 0 });
  }
  Skier.prototype.setGear = function (o) {
    const G = this.gear;
    if (o.helmet !== G.helmet) { while (this.helmet.children.length) this.helmet.remove(this.helmet.children[0]); HELMETS[o.helmet].make(this.helmet); }
    if (o.jacket !== G.jacket) { this.M.jacket.map = once('j' + o.jacket, () => tex(256, 128, JACKETS[o.jacket].draw)); this.M.sleeve.map = once('s' + o.jacket, () => { const t = tex(256, 128, JACKETS[o.jacket].draw); t.repeat.set(0.5, 1); return t; }); this.M.jacket.needsUpdate = this.M.sleeve.needsUpdate = true; }
    if (o.ski !== G.ski) { this.M.ski.map = once('k' + o.ski, () => tex(64, 256, SKIS[o.ski].draw)); this.M.ski.needsUpdate = true; }
    this.gear = { helmet: o.helmet, jacket: o.jacket, ski: o.ski };
  };
  /* o: steer, crouch, armsUp, air, world (Körperpunkte), mirror, poles, dt */
  Skier.prototype.pose = function (o) {
    let P = basePose(o.steer || 0, o.crouch || 0, o.armsUp, o.air); if (o.world) P = realPose(P, o.world, o.mirror);
    const J = this.J, B = this.B, k = this.first ? 1 : 1 - Math.exp(-(o.dt || 0.016) * 16), flip = o.mirror ? -1 : 1; this.first = false;
    NAMES.forEach(n => { const p = P[n]; J[n].x = lerp(J[n].x, p[0] * flip, k); J[n].y = lerp(J[n].y, p[1], k); J[n].z = lerp(J[n].z, -p[2], k); });
    const hipM = new T.Vector3().addVectors(J.hipL, J.hipR).multiplyScalar(0.5), shM = new T.Vector3().addVectors(J.shL, J.shR).multiplyScalar(0.5);
    const nk = shM.clone().add(new T.Vector3().subVectors(shM, hipM).multiplyScalar(0.1));
    bone(B.torso, hipM, nk); bone(B.collar, shM, J.head); B.collar.scale.y *= 0.75; B.seat.position.copy(hipM);
    ['L', 'R'].forEach(s => {
      bone(B['ua' + s], J['sh' + s], J['el' + s]); bone(B['fa' + s], J['el' + s], J['ha' + s]); B['sj' + s].position.copy(J['sh' + s]); B['ej' + s].position.copy(J['el' + s]); B['gl' + s].position.copy(J['ha' + s]);
      bone(B['th' + s], J['kn' + s], J['hip' + s]); bone(B['sh' + s], J['an' + s], J['kn' + s]); B['kj' + s].position.copy(J['kn' + s]);
      const f = B['ft' + s]; f.position.copy(J['an' + s]); f.position.y += 0.012; f.rotation.set(0, 0, o.mirror ? 0 : -(o.steer || 0) * 0.35);
      const p = B['po' + s]; p.visible = !!o.poles; if (o.poles) { p.position.copy(J['ha' + s]); p.rotation.x = -(o.crouch || 0) * 1.0 - 0.25; }
    });
    B.head.position.copy(J.head); B.head.rotation.set(o.mirror ? 0 : -0.1, 0, (o.mirror ? 1 : -1) * (o.steer || 0) * 0.18);
  };
  window.SkiGear = { Skier, HELMETS, JACKETS, SKIS, tex, mat, add };
})();
