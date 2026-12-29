/* Der Berg: Gelände, Pisten, Wald, Lifte und Aufbauten aus den OpenSkiMap-Daten. */
(function () {
  'use strict';
  const T = THREE, clamp = SkiPose.clamp, tex = SkiGear.tex, mat = SkiGear.mat, add = SkiGear.add, lerp = (a, b, k) => a + (b - a) * k;
  const DIFF = {
    novice: { name: 'Kinderpiste', sym: 'circle', c: '#1f9d4d', cap: 9, gate: 4.8, gap: 34 }, easy: { name: 'Leicht', sym: 'circle', c: '#1f9d4d', cap: 14, gate: 4.4, gap: 38 },
    intermediate: { name: 'Mittel', sym: 'square', c: '#1f63d6', cap: 19, gate: 4, gap: 40 }, advanced: { name: 'Schwer', sym: 'diamond', c: '#14181f', cap: 23, gate: 3.8, gap: 42 }, expert: { name: 'Sehr schwer', sym: 'double', c: '#14181f', cap: 27, gate: 3.6, gap: 44 }
  };
  function rng(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function merge(list) {                       // [geometry, color, matrix]
    const pos = [], nor = [], col = [], c = new T.Color();
    list.forEach(q => { const g = (q[0].index ? q[0].toNonIndexed() : q[0].clone()); if (q[2]) g.applyMatrix4(q[2]); c.set(q[1]); const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); } });
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new T.Float32BufferAttribute(col, 3)); return o;
  }
  const M4 = (x, y, z, rx, ry, rz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(1, 1, 1));

  function World(data, low) {
    this.low = low; this.data = data; const s = this.scene = new T.Scene();
    const G = data.grid, fine = low ? 1 : 2; this.fogCol = new T.Color('#f3d9c6'); s.fog = new T.FogExp2(this.fogCol, 0.0011);
    s.add(new T.HemisphereLight('#cfe2ff', '#d8cbd6', 0.72)); const sun = new T.DirectionalLight('#ffe0ba', 0.62); sun.position.set(-700, 420, 500); s.add(sun);
    // Himmel: später Nachmittag
    const sg = new T.SphereGeometry(5200, 24, 16), sc = [], a = new T.Color('#4f8fd0'), b = new T.Color('#f6dcc8'), e = new T.Color('#ffc79a'), c = new T.Color();
    for (let i = 0; i < sg.attributes.position.count; i++) { const y = sg.attributes.position.getY(i) / 5200, x = sg.attributes.position.getX(i) / 5200, h = clamp(y * 1.9, 0, 1); c.copy(b).lerp(e, clamp(-x, 0, 1) * 0.8).lerp(a, Math.pow(h, 0.6)); sc.push(c.r, c.g, c.b); }
    sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3)); this.sky = new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })); this.sky.renderOrder = -1; s.add(this.sky);

    // Höhenraster, auf starken Geräten glatt verfeinert
    const nx = (G.nx - 1) * fine + 1, nz = (G.nz - 1) * fine + 1, h = new Float32Array(nx * nz), raw = (i, j) => G.h[clamp(j, 0, G.nz - 1) * G.nx + clamp(i, 0, G.nx - 1)] / 10;
    const cr = (p, q, r, t, k) => q + 0.5 * k * (r - p + k * (2 * p - 5 * q + 4 * r - t + k * (3 * (q - r) + t - p)));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const I = Math.floor(i / fine), K = Math.floor(j / fine), u = i / fine - I, w = j / fine - K; const row = d => cr(raw(I - 1, K + d), raw(I, K + d), raw(I + 1, K + d), raw(I + 2, K + d), u); h[j * nx + i] = fine === 1 ? raw(i, j) : cr(row(-1), row(0), row(1), row(2), w); }
    this.nx = nx; this.nz = nz; this.h = h; this.st = G.step / fine; this.x0 = G.x0; this.z0 = G.z0; const W = this.W = (nx - 1) * this.st, D = this.D = (nz - 1) * this.st;

    // Pistenmaske und Oberfläche
    const px = low ? 1024 : 2048, cv = document.createElement('canvas'); cv.width = px; cv.height = px; const g = cv.getContext('2d'), X = x => (x - G.x0) / W * px, Z = z => (z - G.z0) / D * px;
    const paint = (ctx, grow) => { ctx.lineJoin = ctx.lineCap = 'round'; ctx.lineWidth = grow * px / W; data.polys.forEach(p => { ctx.beginPath(); p[1].forEach(q => ctx.lineTo(X(q[0]), Z(q[1]))); ctx.closePath(); ctx.fill(); ctx.stroke(); }); ctx.lineWidth = 20 * px / W; data.routes.forEach(r => { ctx.beginPath(); r.pts.forEach(q => ctx.lineTo(X(q[0]), Z(q[1]))); ctx.stroke(); }); };
    g.fillStyle = g.strokeStyle = '#fff'; g.fillStyle = '#000'; g.fillRect(0, 0, px, px); g.fillStyle = '#fff'; paint(g, 5);
    const im = g.getImageData(0, 0, px, px).data; this.mask = new Uint8Array(px * px); for (let i = 0; i < px * px; i++) this.mask[i] = im[i * 4]; this.px = px;
    const R = rng(7); g.fillStyle = '#b4b7c2'; g.fillRect(0, 0, px, px);
    for (let i = 0; i < (low ? 9000 : 26000); i++) { g.fillStyle = ['#9a9297', '#c9cfda', '#8d8488', '#bfc6d2'][i & 3]; const q = R() * 3 + 1; g.fillRect(R() * px, R() * px, q, q); }
    g.fillStyle = g.strokeStyle = '#e4ebf3'; paint(g, 8); g.fillStyle = g.strokeStyle = '#fbfcff'; paint(g, 2);
    const map = new T.CanvasTexture(cv); map.anisotropy = 4;
    // Feinstruktur: Raupenspuren und Krümel, damit man Tempo spürt
    const det = tex(256, 256, (q, w, k) => { q.fillStyle = '#e9e9e9'; q.fillRect(0, 0, w, k); for (let i = 0; i < 1500; i++) { const v = 205 + R() * 50 | 0; q.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; q.fillRect(R() * w, R() * k, 2 + R() * 9, 1.5 + R() * 2); } for (let i = 0; i < 40; i++) { q.fillStyle = 'rgba(150,165,190,.35)'; q.beginPath(); q.ellipse(R() * w, R() * k, 3 + R() * 8, 2 + R() * 3, R() * 3, 0, 7); q.fill(); } }); det.anisotropy = 4;
    const geo = new T.BufferGeometry(), P = new Float32Array(nx * nz * 3), U = new Float32Array(nx * nz * 2), ix = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, k = 0, m = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) { P[k * 3] = G.x0 + i * this.st; P[k * 3 + 1] = h[k]; P[k * 3 + 2] = G.z0 + j * this.st; U[k * 2] = i / (nx - 1); U[k * 2 + 1] = 1 - j / (nz - 1); if (i < nx - 1 && j < nz - 1) { ix[m++] = k; ix[m++] = k + nx; ix[m++] = k + 1; ix[m++] = k + 1; ix[m++] = k + nx; ix[m++] = k + nx + 1; } }
    geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('uv', new T.BufferAttribute(U, 2)); geo.setIndex(new T.BufferAttribute(ix, 1)); geo.computeVertexNormals();
    const tm = new T.MeshLambertMaterial({ map: map });
    tm.onBeforeCompile = sh => { sh.uniforms.det = { value: det };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDet = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDet;\nuniform sampler2D det;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat d1 = texture2D(det, vDet * 0.16).r; float d2 = texture2D(det, vDet * 0.021 + 0.3).r;\ndiffuseColor.rgb *= 0.30 + 0.45 * d1 + 0.34 * d2;'); };
    s.add(new T.Mesh(geo, tm));

    // Umland: sanfte bewaldete Hügel bis zum Horizont
    const o = new T.PlaneGeometry(9000, 9000, 110, 110); o.rotateX(-Math.PI / 2); const op = o.attributes.position, oc = []; for (let i = 0; i < op.count; i++) { const x = op.getX(i), z = op.getZ(i), out = Math.hypot(Math.max(0, Math.abs(x) - 640), Math.max(0, Math.abs(z) - 640)), k = clamp(out / 900, 0, 1); let y = lerp(this.height(x, z) - (out > 0 ? 1 : 14), 175 + 60 * Math.sin(x / 610 + 1) * Math.cos(z / 540) + 55 * Math.sin((x + z) / 1150), k * k * (3 - 2 * k)); y = Math.max(y, 150); op.setY(i, y); c.set('#abadb8').lerp(new T.Color('#d3dae5'), clamp((190 - y) / 25, 0, 1)); oc.push(c.r, c.g, c.b); }
    o.setAttribute('color', new T.Float32BufferAttribute(oc, 3)); o.computeVertexNormals(); s.add(new T.Mesh(o, mat('#fff', { vertexColors: true })));

    this.buildTrees(); this.buildLifts(); this.buildProps(); this.routes = data.routes.map(r => this.makeRoute(r)); this.run = new T.Group(); s.add(this.run);
  }
  World.prototype.height = function (x, z) {
    const u = clamp((x - this.x0) / this.st, 0, this.nx - 1.001), w = clamp((z - this.z0) / this.st, 0, this.nz - 1.001), i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, k = j * this.nx + i, h = this.h, h1 = h[k + 1], h2 = h[k + this.nx];
    return a + b < 1 ? h[k] + (h1 - h[k]) * a + (h2 - h[k]) * b : h[k + this.nx + 1] + (h2 - h[k + this.nx + 1]) * (1 - a) + (h1 - h[k + this.nx + 1]) * (1 - b);
  };
  World.prototype.onPiste = function (x, z) { const i = Math.floor((x - this.x0) / this.W * this.px), j = Math.floor((z - this.z0) / this.D * this.px); return i >= 0 && j >= 0 && i < this.px && j < this.px && this.mask[j * this.px + i] > 90; };

  /* Pennsylvania: vor allem kahle Laubbäume, dazwischen Nadelbäume */
  World.prototype.buildTrees = function () {
    const seg = this.low ? 5 : 7, pine = merge([[new T.CylinderGeometry(0.16, 0.22, 1.6, 5), '#5a4336', M4(0, 0.8, 0)], [new T.ConeGeometry(1.9, 3.4, seg), '#24523f', M4(0, 2.7, 0)], [new T.ConeGeometry(1.45, 2.9, seg), '#2d6049', M4(0, 4.4, 0)], [new T.ConeGeometry(0.95, 2.4, seg), '#eaf1f6', M4(0, 6.1, 0)], [new T.ConeGeometry(0.9, 2.2, seg), '#37705a', M4(0, 5.85, 0)]]);
    const tw = [[new T.CylinderGeometry(0.07, 0.2, 7, 5), '#6f5a50', M4(0, 3.5, 0)]]; for (let i = 0; i < (this.low ? 5 : 9); i++) { const an = i * 2.4, y = 2.8 + i * 0.42, l = 2.6 - i * 0.12; tw.push([new T.CylinderGeometry(0.015, 0.06, l, 3), i % 2 ? '#7d675b' : '#8b776c', M4(Math.cos(an) * l * 0.33, y + l * 0.33, Math.sin(an) * l * 0.33, Math.sin(an) * 0.75, 0, -Math.cos(an) * 0.75)]); }
    const n = this.nTree = this.low ? 1300 : 4200; this.trees = [merge(tw), pine].map(q => { const m = new T.InstancedMesh(q, mat('#fff', { vertexColors: true }), n); m.frustumCulled = false; this.scene.add(m); return m; });
  };
  World.prototype.plant = function (route) {       // dicht an der gewählten Piste, locker am Rest
    const R = rng(route ? 11 + route.pts.length : 3), m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), sc = new T.Vector3(), n = [0, 0], up = new T.Vector3(0, 1, 0), N = this.nTree;
    for (let k = 0, guard = 0; k < N * 1.6 && guard < N * 12; guard++) {
      let x, z; if (route && k < N * 1.25) { const r = route.at(R() * (route.len + 60) - 20), side = R() < 0.5 ? -1 : 1, d = 11 + Math.pow(R(), 1.8) * (this.low ? 45 : 85); x = r.x + r.nx * side * d; z = r.z + r.nz * side * d; } else { x = (R() - 0.5) * (route ? 1340 : 2300); z = (R() - 0.5) * (route ? 1300 : 2300); }
      if (this.onPiste(x, z)) continue; const t = R() < 0.3 ? 1 : 0; if (n[t] >= N) continue; const s = (0.75 + R() * 0.75) * (route ? 1 : 1.75); q.setFromAxisAngle(up, R() * 6.28); p.set(x, this.height(x, z) - (Math.abs(x) > 640 || Math.abs(z) > 640 ? 3 : 0.3), z); sc.set(s, s * (0.9 + R() * 0.5), s); m.compose(p, q, sc); this.trees[t].setMatrixAt(n[t]++, m); k++;
    }
    this.trees.forEach((t, i) => { t.count = n[i]; t.instanceMatrix.needsUpdate = true; });
  };
  World.prototype.buildLifts = function () {
    this.cables = []; const tow = [], lines = [];
    this.data.lifts.forEach(l => { const a = l[1].map(q => new T.Vector3(q[0], this.height(q[0], q[1]), q[1])), dir = new T.Vector3().subVectors(a[a.length - 1], a[0]).setY(0).normalize(), nx = -dir.z, nz = dir.x, yaw = Math.atan2(dir.x, dir.z);
      a.forEach(q => tow.push([q, yaw])); [-1, 1].forEach(s => { const path = a.map(q => new T.Vector3(q.x + nx * 2.4 * s, q.y + 9, q.z + nz * 2.4 * s)); for (let i = 1; i < path.length; i++) lines.push(path[i - 1], path[i]); if (s > 0) path.reverse(); let L = 0; const acc = [0]; for (let i = 1; i < path.length; i++) acc.push(L += path[i].distanceTo(path[i - 1])); this.cables.push({ path, acc, L, yaw, n: Math.floor(L / (this.low ? 45 : 24)) }); }); });
    const tg = merge([[new T.CylinderGeometry(0.22, 0.34, 9, 7), '#5b6b7c', M4(0, 4.5, 0)], [new T.BoxGeometry(5.6, 0.3, 0.3), '#5b6b7c', M4(0, 9.1, 0)]]), tm = new T.InstancedMesh(tg, mat('#fff', { vertexColors: true }), tow.length), m = new T.Matrix4(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
    tow.forEach((t, i) => { m.compose(t[0], q.setFromAxisAngle(up, t[1]), one); tm.setMatrixAt(i, m); }); tm.frustumCulled = false; this.scene.add(tm);
    this.scene.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(lines), new T.LineBasicMaterial({ color: '#3f4a57' })));
    const cg = merge([[new T.CylinderGeometry(0.03, 0.03, 2.2, 4), '#3f4a57', M4(0, -1.1, 0)], [new T.BoxGeometry(2, 0.12, 0.5), '#c43c2c', M4(0, -2.3, 0)], [new T.BoxGeometry(2, 0.6, 0.08), '#c43c2c', M4(0, -1.95, -0.25)]]), tot = this.cables.reduce((z, k) => z + k.n, 0);
    this.chairs = new T.InstancedMesh(cg, mat('#fff', { vertexColors: true }), tot); this.chairs.frustumCulled = false; this.scene.add(this.chairs);
  };
  World.prototype.tick = function (t) {
    const m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), one = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0); let i = 0;
    this.cables.forEach(c => { q.setFromAxisAngle(up, c.yaw); for (let k = 0; k < c.n; k++) { const d = (t * 2.4 + k * c.L / c.n) % c.L; let j = 1; while (j < c.acc.length - 1 && c.acc[j] < d) j++; p.lerpVectors(c.path[j - 1], c.path[j], (d - c.acc[j - 1]) / (c.acc[j] - c.acc[j - 1])); m.compose(p, q, one); this.chairs.setMatrixAt(i++, m); } }); this.chairs.instanceMatrix.needsUpdate = true;
  };
  World.prototype.makeRoute = function (r) {
    const n = r.pts.length, P = r.pts, T1 = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    const len = 5 * (n - 1), o = Object.assign({}, r, { len, D: DIFF[r.diff] });
    o.at = s => { const u = clamp(s / 5, 0, n - 1.0001), i = Math.floor(u), k = u - i, a = P[i], b = P[i + 1], e = s < 0 ? s : s > len ? s - len : 0; let tx = lerp(T1[i][0], T1[i + 1][0], k), tz = lerp(T1[i][1], T1[i + 1][1], k); const l = Math.hypot(tx, tz); tx /= l; tz /= l; const cv = (T1[i][0] * T1[i + 1][1] - T1[i][1] * T1[i + 1][0]) / 5; return { x: lerp(a[0], b[0], k) + tx * e, z: lerp(a[1], b[1], k) + tz * e, tx, tz, nx: -tz, nz: tx, k: cv, wl: lerp(a[2], b[2], k), wr: lerp(a[3], b[3], k) }; };
    return o;
  };

  function signTex(txt, sub, d, w, h) { return tex(w || 512, h || 192, (g, W, H) => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#10233a'; g.fillRect(8, 8, W - 16, H - 16); g.fillStyle = '#fff'; g.fillRect(16, 16, W - 32, H - 32); let x = 40; if (d) { g.save(); g.translate(H * 0.48, H * 0.5); g.fillStyle = d.c; const r = H * 0.27; g.beginPath(); if (d.sym === 'circle') g.arc(0, 0, r, 0, 7); else if (d.sym === 'square') g.rect(-r * 0.88, -r * 0.88, r * 1.76, r * 1.76); else (d.sym === 'double' ? [-r * 0.5, r * 0.5] : [0]).forEach(q => { const k = d.sym === 'double' ? 0.72 : 1.1; g.moveTo(q, -r * k * 1.15); g.lineTo(q + r * k * 0.72, 0); g.lineTo(q, r * k * 1.15); g.lineTo(q - r * k * 0.72, 0); g.closePath(); }); g.fill(); g.restore(); x = H * 0.92; }
    g.fillStyle = '#10233a'; let fs = sub ? H * 0.36 : H * 0.5; const font = f => { g.font = '700 ' + f + 'px "Barlow Condensed", "Arial Narrow", sans-serif'; }; font(fs); while (g.measureText(txt).width > W - x - 34 && fs > 12) font(--fs); g.textBaseline = 'middle'; if (!d) { g.textAlign = 'center'; x = W / 2; } g.fillText(txt, x, sub ? H * 0.4 : H * 0.54); if (sub) { g.font = '500 ' + H * 0.17 + 'px Barlow, sans-serif'; g.fillText(sub, x, H * 0.7); } }); }

  World.prototype.buildProps = function () {
    this.pm = { red: mat('#e2322d', { side: T.DoubleSide }), blue: mat('#2059d8', { side: T.DoubleSide }), pole: mat('#ff7a1f'), dark: mat('#10233a'), snow: mat('#f7faff') };
    this.gDuck = signTex('DUCKEN', '', null, 512, 96); this.gFin = signTex('ZIEL', '', null, 512, 96);
    this.rampTex = tex(128, 128, (g, w, h) => { g.fillStyle = '#ff8a1f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 18; [-20, 30, 80, 130].forEach(y => { g.beginPath(); g.moveTo(0, y + 40); g.lineTo(w / 2, y); g.lineTo(w, y + 40); g.stroke(); }); });
  };
  /* Tore, Duckbögen und Schanzen entlang der Piste */
  World.prototype.setup = function (route, sport) {
    const grp = this.run; while (grp.children.length) grp.remove(grp.children[0]); this.plant(route); const D = route.D, ev = [], R = rng(route.len), cyc = sport ? ['g', 'd', 'g', 'j', 'g', 'g', 'd', 'g', 'j', 'd'] : ['g', 'g', 'g', 'd', 'g', 'g', 'j', 'g', 'g', 'd', 'g', 'j']; let side = 1;
    for (let s = 55, i = 0; s < route.len - 45; s += D.gap, i++) { const t = cyc[i % cyc.length], r = route.at(s), w = Math.min(r.wl, r.wr, 15) - 4; let d = 0; if (t === 'g') { side = -side; d = side * w * (0.35 + R() * 0.45); } ev.push({ t, s, d, r, hw: t === 'g' ? D.gate : t === 'd' ? 4.2 : 3, got: [0, 0], n: i }); }
    const place = (o, e, dd, y) => { const x = e.r.x + e.r.nx * dd, z = e.r.z + e.r.nz * dd; o.position.set(x, this.height(x, z) + (y || 0), z); o.rotation.y = Math.atan2(-e.r.tx, -e.r.tz); grp.add(o); return o; };
    const pg = this.gp || (this.gp = new T.CylinderGeometry(0.045, 0.045, 1.9, 6)), fg = this.gf || (this.gf = new T.PlaneGeometry(0.75, 0.55));
    let col = 0; ev.forEach(e => {
      if (e.t === 'g') { const m = (col++ % 2) ? this.pm.blue : this.pm.red; e.meshes = [-1, 1].map(q => { const g = new T.Group(); add(g, pg, m, 0, 0.9, 0); add(g, fg, m, q * 0.4, 1.5, 0); return place(g, e, e.d + q * e.hw); }); }
      if (e.t === 'd') { const g = new T.Group();[-1, 1].forEach(q => add(g, new T.CylinderGeometry(0.09, 0.09, 1.95, 8), this.pm.dark, q * e.hw, 0.9, 0)); e.bar = add(g, new T.BoxGeometry(e.hw * 2, 0.62, 0.08), new T.MeshLambertMaterial({ map: this.gDuck }), 0, 1.6, 0); place(g, e, e.d); }
      if (e.t === 'j') { const g = new T.Group(), b = new T.BoxGeometry(e.hw * 2, 1, 6, 1, 1, 6), p = b.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const k = clamp((3 - p.getZ(i)) / 6, 0, 1); p.setY(i, -0.5 + 1.05 * k * k + 0.03); } b.computeVertexNormals(); add(g, b, new T.MeshLambertMaterial({ map: this.rampTex }), 0, 0.5, 0); const sl = (this.height(e.r.x + e.r.tx * 3, e.r.z + e.r.tz * 3) - this.height(e.r.x - e.r.tx * 3, e.r.z - e.r.tz * 3)) / 6; g.rotation.order = 'YXZ'; place(g, e, e.d); g.rotation.x = Math.atan(sl); }
    });
    const arch = (s, tx) => { const e = { r: route.at(s) }, g = new T.Group();[-1, 1].forEach(q => add(g, new T.CylinderGeometry(0.2, 0.2, 5.4, 8), this.pm.pole, q * 7, 2.6, 0)); add(g, new T.BoxGeometry(14.2, 1.7, 0.2), new T.MeshLambertMaterial({ map: tx }), 0, 4.8, 0); place(g, e, 0); };
    arch(route.len - 12, this.gFin); arch(9, signTex(route.name, '', D, 768, 96));
    route.ev = ev;
    // Kurs: weiche Linie durch alle Tore, als blaue Farbe im Schnee
    const pts = [{ s: 0, d: 0 }].concat(ev.map(e => ({ s: e.s, d: e.d })), [{ s: route.len, d: 0 }]);
    route.line = s => { let i = 1; while (i < pts.length - 1 && pts[i].s < s) i++; const a = pts[i - 1], b = pts[i], k = clamp((s - a.s) / (b.s - a.s), 0, 1); return a.d + (b.d - a.d) * k * k * (3 - 2 * k); };
    const lp = [], li = []; let n = 0; for (let s = 12; s < route.len - 12; s += 1.25, n++) { const r = route.at(s), d = route.line(s); [-0.17, 0.17].forEach(w => { const x = r.x + r.nx * (d + w), z = r.z + r.nz * (d + w); lp.push(x, this.height(x, z) + 0.035, z); }); if (n && n % 5) li.push(2 * n - 2, 2 * n - 1, 2 * n, 2 * n, 2 * n - 1, 2 * n + 1); }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3)); lg.setIndex(li);
    const lm = new T.Mesh(lg, new T.MeshBasicMaterial({ color: '#1c6cf0', transparent: true, opacity: 0.72, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); lm.frustumCulled = false; grp.add(lm); return route;
  };
  World.prototype.ribbon = function (route) {          // Leuchtband für die Übersicht
    if (this.rib) { this.scene.remove(this.rib); this.rib.geometry.dispose(); } if (!route) { this.rib = null; return; }
    const p = [], ix = []; let k = 0; for (let s = 0; s <= route.len; s += 6, k++) { const r = route.at(s);[-6, 6].forEach(d => { const x = r.x + r.nx * d, z = r.z + r.nz * d; p.push(x, this.height(x, z) + 3, z); }); if (k) ix.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); this.rib = new T.Mesh(g, new T.MeshBasicMaterial({ color: route.D.c === '#14181f' ? '#e23a2e' : route.D.c, side: T.DoubleSide, fog: false })); this.scene.add(this.rib);
  };
  window.SkiWorld = { World, DIFF };
})();
