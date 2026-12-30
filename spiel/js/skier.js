/* Die Figur: Ausrüstung (Helm, Jacke, Ski) und ein Gelenkskelett, das dem Körper des Spielers folgt.
   Alle Formen entstehen im Code: Profile (lathe), Flächen (surf) und gerundete Quader (rbox). Vorn ist -z. */
(function () {
  'use strict';
  const T = THREE, clamp = SkiPose.clamp, lerp = (a, b, k) => a + (b - a) * k, PI = Math.PI;
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, V = (x, y, z) => new T.Vector3(x, y, z);
  const cache = {}; const once = (k, f) => cache[k] || (cache[k] = f());

  /* ---------- Material ---------- */
  const mat = (c, o) => new T.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const gloss = (c, o) => new T.MeshPhongMaterial(Object.assign({ color: c, shininess: 55, specular: '#3c424c' }, o || {}));
  const vmat = () => once('vmat', () => mat('#fff', { vertexColors: true })), vgloss = () => once('vgloss', () => gloss('#fff', { vertexColors: true }));
  /* willReadFrequently hält das Bild im Hauptspeicher. So überlebt es, wenn der Grafiktreiber neu startet, sonst würde die Textur schwarz. */
  function tex(w, h, draw, k) { k = k || 1; const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k); draw(g, w, h); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }
  /* Kleine Umgebung aus Himmel, Waldrand und Schnee, spiegelt sich in Brille und Helm */
  const env = () => once('env', () => {
    const face = kind => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); if (kind === 'up') { g.fillStyle = '#5f9fe0'; g.fillRect(0, 0, 64, 64); } else if (kind === 'down') { g.fillStyle = '#dfe8f4'; g.fillRect(0, 0, 64, 64); } else { const q = g.createLinearGradient(0, 0, 0, 64); q.addColorStop(0, '#5f9fe0'); q.addColorStop(0.34, '#cfe3f7'); q.addColorStop(0.46, '#ffe3c4'); q.addColorStop(0.5, '#ffffff'); q.addColorStop(1, '#dfe8f4'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); g.fillStyle = '#23443c'; for (let i = 0; i < 16; i++) { const y = 6 + (i * 7) % 5; g.beginPath(); g.moveTo(i * 4 - 1, 33); g.lineTo(i * 4 + 2, 33 - y); g.lineTo(i * 4 + 5, 33); g.fill(); } if (kind === 'sun') { const s = g.createRadialGradient(20, 14, 0, 20, 14, 14); s.addColorStop(0, '#ffffff'); s.addColorStop(0.35, '#fff6dc'); s.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = s; g.fillRect(0, 0, 64, 64); } } return c; };
    const t = new T.CubeTexture([face(''), face('sun'), face('up'), face('down'), face('sun'), face('')]); t.needsUpdate = true; return t; });
  const shiny = (c, r, o) => gloss(c, Object.assign({ envMap: env(), combine: T.MixOperation, reflectivity: r, shininess: 95, specular: '#8a8f98' }, o || {}));

  /* ---------- Formen ---------- */
  const add = (g, geo, m, x, y, z, rx, ry, rz) => { const o = new T.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };
  const M4 = (x, y, z, rx, ry, rz, s) => new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), Array.isArray(s) ? V(s[0], s[1], s[2]) : V(s || 1, s || 1, s || 1));
  /* Mehrere Teile zu einem Netz mit Eckenfarben: [Geometrie, Farbe oder f(x,y,z,n), Matrix] */
  function merge(list) {
    const pos = [], nor = [], col = [], c = new T.Color();
    list.forEach(q => {
      const g = q[0].index ? q[0].toNonIndexed() : q[0].clone(), f = typeof q[1] === 'function' ? q[1] : null; let p = g.attributes.position, n = g.attributes.normal; if (!f) c.set(q[1]);
      for (let i = 0; i < p.count; i++) { if (f) c.set(f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i))); col.push(c.r, c.g, c.b); }
      if (q[2]) g.applyMatrix4(q[2]); p = g.attributes.position; n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    });
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new T.Float32BufferAttribute(col, 3)); return o;
  }
  /* Quader mit runden Kanten */
  function rbox(w, h, d, r) {
    const g = new T.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, H = [w / 2, h / 2, d / 2], I = H.map(q => Math.max(0.0005, q - r)), a = [0, 0, 0];
    for (let i = 0; i < p.count; i++) { [p.getX(i), p.getY(i), p.getZ(i)].forEach((q, k) => { a[k] = Math.abs(q) < H[k] * 0.9 ? Math.sign(q) * I[k] : q; }); const b = a.map((q, k) => clamp(q, -I[k], I[k])), e = a.map((q, k) => q - b[k]), l = Math.hypot(e[0], e[1], e[2]) || 1; p.setXYZ(i, b[0] + e[0] / l * r, b[1] + e[1] / l * r, b[2] + e[2] / l * r); n.setXYZ(i, e[0] / l, e[1] / l, e[2] / l); }
    return g;
  }
  /* Normalen der ersten und letzten Spalte angleichen, damit keine Naht sichtbar ist */
  function seam(g, first, last, step, n) { const q = g.attributes.normal, a = V(0, 0, 0), b = V(0, 0, 0); for (let j = 0; j < n; j++) { const i = first + j * step, k = last + j * step; a.fromBufferAttribute(q, i).add(b.fromBufferAttribute(q, k)).normalize(); q.setXYZ(i, a.x, a.y, a.z); q.setXYZ(k, a.x, a.y, a.z); } }
  /* Drehkörper aus [Radius, y]. o: rings, seg, puffs (Daunenkammern), amp, sq (kantiger Querschnitt), sz (Tiefe) */
  function lathe(pts, o) {
    o = o || {}; const seg = o.seg || 18, rings = o.rings || pts.length * 3, c = new T.CatmullRomCurve3(pts.map(q => V(q[0], q[1], 0)), false, 'centripetal'), P = [], y0 = pts[0][1], y1 = pts[pts.length - 1][1];
    for (let i = 0; i <= rings; i++) { const p = c.getPoint(i / rings), t = (p.y - y0) / (y1 - y0); let r = Math.max(0.0004, p.x); if (o.puffs && r > 0.03) r += (Math.pow(Math.abs(Math.sin(t * PI * o.puffs)), 0.55) - 0.7) * (o.amp || 0.008); P.push(new T.Vector2(r, p.y)); }
    const g = new T.LatheGeometry(P, seg), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); if (o.sq) { const a = Math.atan2(z, x), k = 1 + o.sq * Math.pow(Math.sin(2 * a), 2); p.setX(i, x * k); p.setZ(i, z * k * (o.sz || 1)); } else if (o.sz) p.setZ(i, z * o.sz); u.setY(i, (y - y0) / (y1 - y0)); }
    g.computeVertexNormals(); seam(g, 0, seg * (rings + 1), 1, rings + 1); return g;
  }
  /* Fläche aus f(u, v). Außen liegt dort, wohin du × dv zeigt */
  function surf(nu, nv, f, wrap) {
    const p = [], t = [], ix = [], W = nu + 1; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = f(i / nu, j / nv); p.push(q.x, q.y, q.z); t.push(1 - i / nu, 1 - j / nv); if (i < nu && j < nv) { const a = j * W + i; ix.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals(); if (wrap) seam(g, 0, nu, W, nv + 1); return g;
  }
  /* Rohr entlang einer Kurve, das zur Spitze hin dünner wird */
  function horn(pts, r, n, m, end) { const c = new T.CatmullRomCurve3(pts.map(q => V(q[0], q[1], q[2]))), g = new T.TubeGeometry(c, n || 10, r, m || 8, false), p = g.attributes.position; for (let i = 0; i <= (n || 10); i++) { const q = c.getPointAt(i / (n || 10)), k = lerp(1, end === undefined ? 0.04 : end, Math.pow(i / (n || 10), 1.3)); for (let j = 0; j <= (m || 8); j++) { const a = i * ((m || 8) + 1) + j; p.setXYZ(a, q.x + (p.getX(a) - q.x) * k, q.y + (p.getY(a) - q.y) * k, q.z + (p.getZ(a) - q.z) * k); } } g.computeVertexNormals(); return g; }
  const ball = (r, a, b) => new T.SphereGeometry(r, a || 14, b || 10), cylg = (a, b, h, n) => new T.CylinderGeometry(a, b, h, n || 12);

  /* ---------- Helme ---------- */
  const HR = 0.15;
  /* Punkt auf der Helmschale: th vom Scheitel, ph von vorn nach rechts */
  const SH = (th, ph, up) => { const r = HR + (up || 0); return V(r * Math.sin(th) * Math.sin(ph), 0.012 + r * Math.cos(th), 0.008 - r * 1.07 * Math.sin(th) * Math.cos(ph)); };
  const edge = ph => lerp(0.372, 0.665, smooth(-0.6, -0.12, -Math.cos(ph))) * PI;
  const crest = (a, w, up) => { const r = HR + (up || 0); return V(r * Math.sin(w), 0.012 + r * Math.cos(w) * Math.cos(a), 0.008 - r * 1.07 * Math.cos(w) * Math.sin(a)); };   // a > 0 nach vorn
  const shellGeo = () => once('shell', () => { const g = surf(44, 16, (u, v) => { const ph = (u * 2 - 1) * PI; return SH(Math.max(0.001, v * edge(ph)), ph); }, true); for (let i = 0; i <= 44; i++) g.attributes.normal.setXYZ(i, 0, 1, 0); return g; });
  const band = (w0, w1, a0, a1, up) => surf(26, 3, (u, v) => crest(lerp(a0, a1, u), lerp(w1, w0, v), up));
  function stick(o, th, ph, up) { const a = SH(th, ph, up), n = SH(th, ph, 0.1).sub(SH(th, ph, 0)).normalize(), t = SH(th - 0.02, ph, 0).sub(SH(th + 0.02, ph, 0)).normalize(), x = V(0, 0, 0).crossVectors(t, n); o.position.copy(a); o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, t, n)); return o; }
  const vent = (g, th, ph, s) => { const o = stick(add(g, once('vent', () => ball(0.013, 10, 8)), once('ventm', () => mat('#141b26'))), th, ph, -0.001); o.scale.set(1, (s || 1) * 2.7, 0.35); };
  function shell(g, id, draw, o) {
    add(g, shellGeo(), once('hm' + id, () => shiny('#ffffff', 0.13, Object.assign({ map: tex(256, 128, draw, 3) }, o || {}))));
    add(g, shellGeo(), once('liner', () => mat('#1a212c', { side: T.BackSide }))).scale.setScalar(0.965);
    add(g, once('rim', () => { const p = []; for (let i = 0; i < 48; i++) { const ph = i / 48 * 2 * PI; p.push(SH(edge(ph), ph, -0.002)); } return new T.TubeGeometry(new T.CatmullRomCurve3(p, true), 72, 0.0085, 7, true); }), once('rubber', () => gloss('#1a212c', { shininess: 25 })));
  }
  const vents = g => { [-1, 1].forEach(s => { vent(g, 0.62, s * 0.3); vent(g, 0.8, s * 0.72, 0.85); vent(g, 0.75, s * 2.5); vent(g, 1.05, s * 2.85, 0.9); }); };
  const fill = (g, w, h, a, b) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const eye = (g, th, ph, r, iris, slit) => { const e = new T.Group(); add(e, once('eye' + r, () => ball(r)), once('eyew', () => shiny('#ffffff', 0.12))); const i = add(e, once('iris' + r, () => ball(r * 0.62, 12, 8)), gloss(iris), 0, 0, r * 0.62); i.scale.z = 0.62; const p = add(e, once('pup' + r, () => ball(r * 0.36, 10, 8)), once('pupm', () => gloss('#0b0f16', { shininess: 120, specular: '#ffffff' })), 0, 0, r * 0.98); p.scale.set(slit ? 0.45 : 1, slit ? 1.5 : 1, 0.45); stick(e, th, ph, -r * 0.25); g.add(e); return e; };
  const HELMETS = [
    { name: 'Gletscher', c: '#2f7fe0', make(g) { shell(g, 0, (q, w, h) => { fill(q, w, h, '#1550b8', '#3d9bf2'); [['#7cc4ff', 0.6, 15], ['#ffffff', 0.74, 13]].forEach((l, k) => { q.fillStyle = l[0]; q.beginPath(); q.moveTo(0, h); for (let i = 0; i <= 16; i++) q.lineTo(i * w / 16, h * l[1] - ((i + k) % 2 ? l[2] : 0) - (i * 5 + k * 3) % 7 * (i % 16 ? 1 : 0)); q.lineTo(w, h); q.fill(); }); q.fillStyle = '#bfe0ff'; for (let i = 0; i < 8; i++) { const x = (i * 2 + 1) * w / 16; q.beginPath(); q.moveTo(x, h * 0.66); q.lineTo(x + 9, h); q.lineTo(x + 1, h); q.fill(); } }); vents(g); } },
    { name: 'Rennstreifen', c: '#e2322d', make(g) { shell(g, 1, (q, w, h) => { fill(q, w, h, '#ee3a33', '#c01f1f'); [0.25, 0.75].forEach(u => { q.fillStyle = '#ffffff'; q.beginPath(); q.arc(w * u, h * 0.62, 17, 0, 7); q.fill(); q.fillStyle = '#10233a'; q.font = '700 27px "Barlow Condensed", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('7', w * u, h * 0.63); }); q.fillStyle = '#ffffff'; q.fillRect(0, h * 0.93, w, h * 0.03); });
      add(g, once('str1', () => band(-0.2, 0.2, 1.17, -2.05, 0.0012)), once('strw', () => shiny('#ffffff', 0.13))); add(g, once('str2', () => band(-0.055, 0.055, 1.17, -2.05, 0.0024)), once('strd', () => shiny('#10233a', 0.13))); [-1, 1].forEach(s => { vent(g, 0.72, s * 0.55); vent(g, 0.85, s * 2.45); }); } },
    { name: 'Hai', c: '#7d93a8', make(g) { shell(g, 2, (q, w, h) => { fill(q, w, h, '#5d7489', '#8ea5b9'); q.fillStyle = '#f1f6fa'; q.beginPath(); q.moveTo(0, h); for (let i = 0; i <= 32; i++) q.lineTo(i * w / 32, h * (0.86 + 0.05 * Math.sin(i * PI / 4))); q.lineTo(w, h); q.fill(); q.strokeStyle = '#41566a'; q.lineWidth = 2.6; q.lineCap = 'round'; [0.2, 0.8].forEach(u => { [-1, 0, 1].forEach(k => { q.beginPath(); q.moveTo(w * u + k * 8, h * 0.56); q.quadraticCurveTo(w * u + k * 8 + (u < 0.5 ? -4 : 4), h * 0.66, w * u + k * 8, h * 0.76); q.stroke(); }); }); });
      const f = add(g, once('fin', () => { const s = new T.Shape(); s.moveTo(-0.075, 0); s.quadraticCurveTo(-0.02, 0.1, 0.075, 0.15); s.quadraticCurveTo(0.045, 0.07, 0.07, 0); s.lineTo(-0.075, 0); const e = new T.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.009, bevelSegments: 3, curveSegments: 10 }); e.translate(0, 0, -0.006); return e; }), once('finm', () => shiny('#5d7489', 0.1)), 0, 0.146, 0.03, 0, -PI / 2, 0); f.rotation.order = 'YXZ'; f.rotation.set(0.0, -PI / 2, 0);
      for (let i = -4; i <= 4; i++) { const ph = i * 0.165, t = add(g, once('tooth', () => new T.ConeGeometry(0.0135, 0.034, 5)), once('toothm', () => gloss('#ffffff'))); stick(t, edge(ph) + 0.07, ph, 0.003); t.rotateX(PI); } [-1, 1].forEach(s => eye(g, 0.92, s * 0.62, 0.026, '#10233a')); } },
    { name: 'Einhorn', c: '#fff3fa', make(g) { shell(g, 3, (q, w, h) => { fill(q, w, h, '#ffffff', '#ffd9ec'); q.fillStyle = '#ffb5d8'; for (let i = 0; i < 14; i++) { const x = (i * 41 + 8) % w, y = h * 0.55 + (i * 23) % (h * 0.35), r = 3.4 + i % 3; q.beginPath(); for (let k = 0; k < 8; k++) { const a = k * PI / 4, z = k % 2 ? r * 0.35 : r; q.lineTo(x + Math.cos(a) * z, y + Math.sin(a) * z); } q.fill(); } });
      const gold = once('gold', () => shiny('#f7bd35', 0.25, { emissive: '#4a2f00' })), hn = new T.Group(); add(hn, once('uh', () => new T.ConeGeometry(0.027, 0.21, 14)), gold, 0, 0.1, 0); add(hn, once('uh2', () => { const p = []; for (let i = 0; i <= 40; i++) { const k = i / 40, a = k * PI * 9; p.push([Math.cos(a) * 0.026 * (1 - k * 0.93), k * 0.19, Math.sin(a) * 0.026 * (1 - k * 0.93)]); } return horn(p, 0.0055, 60, 5, 0.3); }), once('gold2', () => shiny('#ffe08a', 0.2, { emissive: '#4a3a10' }))); hn.position.set(0, 0.135, -0.085); hn.rotation.x = -0.5; g.add(hn);
      [-1, 1].forEach(s => { const e = add(g, once('uear', () => new T.ConeGeometry(0.03, 0.085, 10)), once('uearm', () => shiny('#fff3fa', 0.1)), s * 0.085, 0.165, -0.02, 0, 0, -s * 0.35); e.scale.z = 0.55; const i = add(g, once('uear2', () => new T.ConeGeometry(0.018, 0.06, 8)), once('pink', () => mat('#ff9cc8')), s * 0.0855, 0.162, -0.031, 0, 0, -s * 0.35); i.scale.z = 0.5; });
      ['#ff6fae', '#ff9f6b', '#ffd84a', '#5fd38a', '#46c8e8', '#7f8bff', '#b06bff', '#ff6fae'].forEach((c, i) => { const a = 0.32 - i * 0.33, p = crest(a, Math.sin(i * 2.1) * 0.08, 0.012), o = add(g, once('curl', () => ball(0.042, 12, 9)), once('mane' + c, () => mat(c)), p.x, p.y, p.z); o.scale.set(1.05, 0.95, 1.1); const p2 = crest(a - 0.12, (i % 2 ? 1 : -1) * 0.3, 0.004), o2 = add(g, once('curl2', () => ball(0.03, 10, 8)), once('mane' + c), p2.x, p2.y, p2.z); o2.scale.set(1.1, 0.9, 1); }); } },
    { name: 'Hase', c: '#c9b2f0', make(g) { shell(g, 4, (q, w, h) => { fill(q, w, h, '#b99cea', '#d9c8f7'); q.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 18; i++) { q.beginPath(); q.arc((i * 47 + 9) % w, h * 0.42 + (i * 29) % (h * 0.5), 3.2, 0, 7); q.fill(); } });
      [-1, 1].forEach(s => { const e = new T.Group(); add(e, once('hear', () => lathe([[0.001, 0], [0.026, 0.01], [0.034, 0.07], [0.04, 0.15], [0.031, 0.22], [0.001, 0.262]], { seg: 14, rings: 18, sz: 0.42 })), once('hearm', () => mat('#c2a6ee'))); add(e, once('hear2', () => lathe([[0.001, 0.02], [0.016, 0.03], [0.022, 0.08], [0.027, 0.15], [0.019, 0.205], [0.001, 0.235]], { seg: 12, rings: 16, sz: 0.3 })), once('pink', () => mat('#ff9cc8')), 0, 0, -0.0125); e.position.set(s * 0.055, 0.135, 0.005); e.rotation.set(s > 0 ? 0.18 : 0.02, 0, -s * 0.2); g.add(e); if (s > 0) { e.children.forEach(m => { m.rotation.x = 0; }); } });
      const p = SH(1.75, PI, 0.022); add(g, once('puffy', () => { const l = []; for (let i = 0; i < 12; i++) { const a = i * 2.4, y = 1 - i / 5.5, r = Math.sqrt(Math.max(0, 1 - y * y)); l.push([ball(0.021, 8, 6), '#ffffff', M4(Math.cos(a) * r * 0.021, y * 0.021, Math.sin(a) * r * 0.021)]); } return merge(l); }), vmat(), p.x, p.y, p.z); } },
    { name: 'Drache', c: '#2fa35a', make(g) { shell(g, 5, (q, w, h) => { fill(q, w, h, '#1c7c45', '#3fbf6c'); for (let r = 0; r < 9; r++) for (let i = 0; i < 20; i++) { const x = (i + (r % 2) / 2) * w / 20, y = h * 0.14 + r * h * 0.1; q.fillStyle = (i + r) % 3 ? 'rgba(12,74,40,.42)' : 'rgba(150,240,150,.35)'; q.beginPath(); q.arc(x, y, w / 40, 0, PI); q.lineTo(x - w / 40, y); q.fill(); } });
      for (let i = 0; i < 7; i++) { const a = 0.55 - i * 0.4, k = 1 - Math.abs(i - 2.5) * 0.12, p = crest(a, 0, -0.004), o = add(g, once('spike', () => { const s = new T.Shape(); s.moveTo(-0.032, 0); s.quadraticCurveTo(-0.004, 0.035, 0.03, 0.08); s.quadraticCurveTo(0.022, 0.03, 0.034, 0); s.lineTo(-0.032, 0); const e = new T.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 6 }); e.translate(0, 0, -0.005); e.rotateY(-PI / 2); return e; }), once('spikem', () => shiny('#ffc933', 0.1)), p.x, p.y, p.z, -a); o.scale.setScalar(k); }
      [-1, 1].forEach(s => { const o = add(g, once('dhorn', () => horn([[0, -0.01, 0], [0.03, 0.035, 0.012], [0.045, 0.085, 0.05], [0.035, 0.125, 0.1]], 0.02, 14, 9)), once('bone', () => gloss('#fff0c8')), s * 0.088, 0.115, 0.0); o.scale.x = s; if (s < 0) o.material = once('bone2', () => gloss('#fff0c8', { side: T.DoubleSide })); eye(g, 0.98, s * 0.55, 0.025, '#ffb400', true); }); } }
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
  /* Stoffdetails über jedem Jackenmuster: Steppnähte, Reißverschluss, Taschen, Saum und Rückenabzeichen */
  const jacketTex = (i, sleeve) => once((sleeve ? 's' : 'j') + i, () => { const t = tex(256, 128, (g, w, h) => {
    JACKETS[i].draw(g, w, h); const n = sleeve ? 7 : 6; for (let k = 1; k < n; k++) { const y = h * k / n; g.fillStyle = 'rgba(8,14,34,.30)'; g.fillRect(0, y - 0.6, w, 1.2); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, y + 0.8, w, 0.7); }
    if (sleeve) { g.fillStyle = 'rgba(8,14,34,.55)'; g.fillRect(0, h * 0.95, w, h * 0.05); return; } const m = w / 2; g.fillStyle = 'rgba(8,14,34,.6)'; g.fillRect(m - 2, 0, 4, h); g.fillStyle = '#e8edf4'; for (let y = 1; y < h; y += 2) g.fillRect(m - 0.7, y, 1.4, 0.9); g.fillRect(m - 1.3, h * 0.1, 2.6, 5);
    [-1, 1].forEach(s => { g.strokeStyle = 'rgba(8,14,34,.65)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(m + s * 22, h * 0.6); g.lineTo(m + s * 32, h * 0.82); g.stroke(); g.fillStyle = '#e8edf4'; g.fillRect(m + s * 22 - 0.9, h * 0.59, 1.8, 4); });
    const badge = (x, y, r) => { g.fillStyle = '#10233a'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = r * 0.13; g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - r * 0.7, y + r * 0.42); g.lineTo(x - r * 0.12, y - r * 0.5); g.lineTo(x + r * 0.16, y - r * 0.05); g.lineTo(x + r * 0.34, y - r * 0.28); g.lineTo(x + r * 0.7, y + r * 0.42); g.fill(); };
    badge(m + 19, h * 0.33, 5); [0, w].forEach(x => badge(x, h * 0.4, 13)); g.fillStyle = 'rgba(8,14,34,.4)'; g.fillRect(0, h * 0.95, w, h * 0.05); }, 4); if (sleeve) t.repeat.set(0.5, 1); return t; });
  /* Höhenbild für Daunenkammern und Falten */
  const bump = (n, fold) => once('bump' + n, () => tex(256, 256, (g, w, h) => { const im = g.createImageData(w, h), d = im.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = Math.pow(Math.abs(Math.sin(PI * n * y / h)), 0.5), a = x / w * 2 * PI, k = Math.sin(a * 5 + Math.sin(y * 0.07) * 2) * Math.sin(a * 3 + y * 0.09) + 0.6 * Math.sin(a * 11 + y * 0.16 + Math.sin(a * 4) * 2), v = 255 * clamp((n > 1 ? 0.75 * q : 0.4) + fold * k * (n > 1 ? q : 1), 0, 1), i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } g.putImageData(im, 0, 0); }));
  const skiTex = i => once('k' + i, () => tex(64, 256, (g, w, h) => { SKIS[i].draw(g, w, h); g.fillStyle = 'rgba(10,18,34,.8)'; g.fillRect(0, 0, 2.2, h); g.fillRect(w - 2.2, 0, 2.2, h); g.save(); g.translate(w / 2, h * 0.79); g.rotate(-PI / 2); g.font = '700 26px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = '#10233a'; g.lineJoin = 'round'; g.strokeText('LIBERTY', 0, 1); g.fillStyle = '#fff'; g.fillText('LIBERTY', 0, 1); g.restore(); }, 3));
  const pantsTex = c => once('p' + c, () => tex(128, 128, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); [0.25, 0.75].forEach(u => { g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(w * u - 6, 0, 12, h); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(w * u - 0.8, 0, 1.6, h); }); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(w * 0.36, h * 0.44, w * 0.28, 1.2); g.fillRect(w * 0.36, h * 0.66, w * 0.28, 1.2); g.fillRect(w / 2 - 0.5, 0, 1, h); g.fillRect(0, h * 0.96, w, h * 0.04); }, 3));

  /* ---------- Ski mit Taillierung, Schaufel und Bindung ---------- */
  function skiParts() {
    const z = t => lerp(-0.85, 0.79, t), half = t => { const tip = t < 0.085 ? Math.sqrt(Math.max(0, 1 - Math.pow(1 - t / 0.085, 2))) : 1, tail = t > 0.975 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.975) / 0.03, 2))) : 1, s = Math.abs(t - 0.56) / 0.56; return Math.max(0.0012, (0.043 + 0.018 * Math.pow(clamp(s, 0, 1), 1.7)) * tip * tail); };
    const y = t => { const q = z(t), f = clamp((-q - 0.5) / 0.35, 0, 1), b = clamp((q - 0.7) / 0.09, 0, 1); return f * f * 0.135 + b * b * 0.02; }, th = t => 0.02 - 0.009 * smooth(0.35, 0, t);
    const top = surf(6, 40, (u, t) => { const w = half(t) * 0.93, k = 1 - 2 * u; return V(k * w, y(t) + th(t) / 2 + 0.003 * (1 - k * k), z(t)); });
    const wall = s => surf(40, 2, (a, v) => { const t = s > 0 ? 1 - a : a, w = half(t); return V(s * w * (v === 0 ? 0.93 : 1), y(t) + th(t) * (v === 0 ? 0.5 : v < 1 ? 0.28 : -0.5), z(t)); });
    const base = surf(2, 40, (u, t) => V((2 * u - 1) * half(t), y(t) - th(t) / 2, z(t)));
    const D = '#1c232e', S = '#c8d0da', O = '#ff7a2a';
    const body = merge([[wall(1), D], [wall(-1), D], [base, '#f4f6fa'], [rbox(0.07, 0.014, 0.42, 0.006), D, M4(0, 0.016, 0.085)], [rbox(0.066, 0.034, 0.075, 0.012), O, M4(0, 0.035, -0.085)], [rbox(0.05, 0.02, 0.05, 0.008), S, M4(0, 0.055, -0.085)], [rbox(0.07, 0.05, 0.075, 0.014), O, M4(0, 0.042, 0.275)], [rbox(0.03, 0.055, 0.04, 0.01), D, M4(0, 0.075, 0.295, -0.45)], [rbox(0.008, 0.012, 0.09, 0.003), S, M4(0.045, 0.02, 0.25, 0.3)], [rbox(0.008, 0.012, 0.09, 0.003), S, M4(-0.045, 0.02, 0.25, 0.3)]]);
    return { top, body };
  }
  function ski(M) { const q = once('ski', skiParts), g = new T.Group(); add(g, q.top, M.ski); add(g, q.body, vgloss()); return g; }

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

  /* ---------- Das Kind: geskinntes Modell (Microsoft Rocketbox, MIT), eingekleidet in Skisachen ---------- */
  const LOOK = [
    { skin: 'gesicht0', dark: '#a9763c', mid: '#dcae68', light: '#fbdc9c', curl: 1, glasses: '#1d2f63', size: 1, leg: 0.9, head: 1.06 },          // goldblond, wuschelig, blaue Brille
    { skin: 'gesicht1', dark: '#b79a66', mid: '#eedfae', light: '#fffbe6', curl: 0, glasses: null, size: 0.86, leg: 0.8, head: 1.2 },            // hellblond, glatt, Pony
    { skin: 'gesicht0', dark: '#2c1a10', mid: '#5a3821', light: '#8a5c38', curl: 1, glasses: null, size: 0.96, leg: 0.88, head: 1.08, tone: '#e6bf9c' },       // braun, lockig
    { skin: 'gesicht0', dark: '#0d0b0c', mid: '#1f1a1b', light: '#3d3536', curl: 0, glasses: null, size: 0.93, leg: 0.86, head: 1.1, tone: '#a9774f' },        // schwarz, glatt
    { skin: 'gesicht1', dark: '#7c2f12', mid: '#c25a24', light: '#ee9656', curl: 1, glasses: '#7a2230', size: 0.9, leg: 0.83, head: 1.14 }                      // rot, lockig, rote Brille
  ];
  let KID = null; const FACES = [];
  async function load() {
    const r = await fetch('data/kind.json'); if (!r.ok) throw new Error('Figuren fehlen'); const d = await r.json(), raw = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
    KID = { rest: {}, geo: {} }; Object.keys(d.rest).forEach(k => { KID.rest[k] = V(d.rest[k][0], d.rest[k][1], d.rest[k][2]); });
    const R = KID.rest, mid = (a, b) => a.clone().add(b).multiplyScalar(0.5); R.shM = mid(R.shL, R.shR); R.hipM = mid(R.hipL, R.hipR);
    Object.keys(d.zones).forEach(z => { const q = d.zones[z], g = new T.BufferGeometry(), f = (s, k) => Float32Array.from(new Int16Array(raw(s)), v => v / k); g.setAttribute('position', new T.BufferAttribute(f(q.pos, 16000), 3)); g.setAttribute('uv', new T.BufferAttribute(f(q.uv, 16000), 2)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(raw(q.nor)), 3, true)); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(raw(q.si)), 4)); g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(raw(q.sw)), 4, true)); g.setIndex(new T.BufferAttribute(new Uint16Array(raw(q.ix)), 1)); KID.geo[z] = g; });
    await Promise.all(LOOK.map((l, i) => new Promise((ok, no) => new T.TextureLoader().load('data/' + l.skin + '.jpg', t => { t.anisotropy = 4; FACES[i] = t; ok(); }, undefined, () => no(new Error('Gesicht fehlt'))))));
  }
  const BN = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR'];

  /* Haarsträhnen, die unter dem Helm hervorschauen. Einheiten wie beim Helm */
  const hairTex = l => tex(64, 128, (g, w, h) => { let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; g.lineCap = 'round'; for (let i = 0; i < 210; i++) { const x = 5 + R() * (w - 10), e = h * (0.7 + R() * 0.29) * (1 - Math.pow(Math.abs(x / w - 0.5) * 2, 3) * 0.3), q = R(); g.strokeStyle = q < 0.25 ? l.dark : q < 0.7 ? l.mid : l.light; g.lineWidth = 0.9 + R() * 1.1; g.beginPath(); g.moveTo(x, -2); g.quadraticCurveTo(x + (R() - 0.5) * 8, h * 0.5, x + (R() - 0.5) * 9, e); g.stroke(); } const q = g.createLinearGradient(0, 0, 0, h * 0.35); q.addColorStop(0, 'rgba(50,30,10,.45)'); q.addColorStop(1, 'rgba(50,30,10,0)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = q; g.fillRect(0, 0, w, h); }, 3);
  function hair(l) {
    let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, list = [], C = l.curl;
    const strand = (f, w) => list.push(surf(3, 9, (u, t) => { const q = f(t), k = (u - 0.5) * w * (1 - 0.25 * t), a = q[3]; return V(q[0] + Math.cos(a) * k, q[1], q[2] + Math.sin(a) * k).add(V(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(-Math.pow(u * 2 - 1, 2) * 0.006)); }));
    for (let lay = 0; lay < 2; lay++) for (let i = 0; i < 25; i++) {                 // Seiten und Nacken
      const ph = lerp(1.02, 2 * PI - 1.02, (i + 0.5 * lay) / 24.5), side = Math.abs(Math.sin(ph)), len = C ? 0.075 + R() * 0.035 : 0.125 + R() * 0.03, p0 = SH(edge(ph) - 0.2, ph, -0.014 - lay * 0.006), wob = R() * 6, amp = C ? 0.012 + R() * 0.008 : 0.003, flick = C ? 0.012 + R() * 0.02 : -0.012 * side;
      strand(t => { const o = Math.sin(t * (C ? 6.5 : 2.5) + wob) * amp * t + flick * t * t - 0.008 * Math.sin(t * PI) , a = ph + (C ? Math.sin(t * 5 + wob) * 0.09 * t : 0); return [p0.x + Math.sin(a) * o + (Math.sin(a) - Math.sin(ph)) * 0.12, p0.y - len * t, p0.z - Math.cos(a) * o - (Math.cos(a) - Math.cos(ph)) * 0.12, a]; }, 0.04 + R() * 0.01);
    }
    for (let i = 0; i < 17; i++) {                                                        // Pony
      const ph = lerp(-1.0, 1.0, i / 16), len = C ? 0.045 + R() * 0.02 : 0.052 + R() * 0.01, sweep = C ? 0.3 + R() * 0.3 : (R() - 0.5) * 0.08, wob = R() * 6; strand(t => { const a = ph + sweep * t, r = 1 + 0.035 * Math.sin(t * PI) + (C ? 0.03 * Math.sin(t * 5 + wob) * t : 0); return [0.1165 * r * Math.sin(a), 0.082 - (len + 0.018 * Math.abs(ph)) * t, -0.1335 * r * Math.cos(a), a]; }, 0.03);
    }
    return list;
  }
  function mergeUV(list) { const o = { position: [], normal: [], uv: [] }; list.forEach(g => { g = g.toNonIndexed(); Object.keys(o).forEach(k => { const a = g.attributes[k].array; for (let i = 0; i < a.length; i++) o[k].push(a[i]); }); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(o.position, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(o.normal, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(o.uv, 2)); return g; }
  /* Brille für den Alltag, sichtbar in der Umkleide */
  function glasses(c) {
    const g = new T.Group(), m = gloss(c, { shininess: 90, specular: '#7f8bb0' }), rim = [], EY = -0.026, sqr = (a, e) => Math.sign(a) * Math.pow(Math.abs(a), e); const P = (s, a, k) => { const x = 0.0375 + 0.0305 * k * sqr(Math.cos(a), 0.72), y = 0.0225 * k * sqr(Math.sin(a), 0.72); return V(s * x, EY + y, -0.1475 + 0.9 * x * x * 2.2); };
    [-1, 1].forEach(s => { const p = []; for (let i = 0; i < 36; i++) p.push(P(s, i / 36 * 2 * PI, 1)); add(g, new T.TubeGeometry(new T.CatmullRomCurve3(p, true), 48, 0.0034, 7, true), m); add(g, surf(24, 1, (u, v) => P(s, u * 2 * PI, Math.max(0.01, v))), once('glass', () => shiny('#dfeaff', 0.5, { transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false })));
      add(g, new T.TubeGeometry(new T.CatmullRomCurve3([P(s, 0.35, 1), V(s * 0.095, EY + 0.008, -0.105), V(s * 0.122, EY + 0.006, -0.03), V(s * 0.124, EY - 0.008, 0.02)]), 16, 0.003, 6, false), m); });
    add(g, new T.TubeGeometry(new T.CatmullRomCurve3([P(-1, PI - 0.35, 1), V(0, EY + 0.0115, -0.1515), P(1, PI - 0.35, 1)]), 10, 0.0031, 6, false), m); return g;
  }

  const BOOT = () => once('boot', () => { const W = '#eef2f7', D = '#232b37', O = '#ff7a2a', S = '#b9c2cd'; return merge([[rbox(0.098, 0.075, 0.3, 0.03), W, M4(0, -0.036, -0.035)], [rbox(0.092, 0.022, 0.315, 0.008), D, M4(0, -0.076, -0.035)], [rbox(0.09, 0.085, 0.17, 0.035), W, M4(0, 0.006, 0.012, 0.18)], [rbox(0.1, 0.012, 0.05, 0.005), S, M4(0, 0.006, -0.105, 0.3)], [rbox(0.1, 0.012, 0.05, 0.005), S, M4(0, 0.028, -0.055, 0.45)], [rbox(0.102, 0.018, 0.12, 0.007), O, M4(0, -0.05, 0.07)]]); });
  const CUFF = () => once('cuff', () => { const g = (p, o) => lathe(p, Object.assign({ seg: 16, sz: 1.12 }, o)); return merge([[g([[0.05, -0.03], [0.062, -0.01], [0.066, 0.06], [0.069, 0.13], [0.064, 0.145]]), '#eef2f7'], [g([[0.064, 0.04], [0.0705, 0.045], [0.0715, 0.057], [0.067, 0.062]], { rings: 6 }), '#232b37'], [g([[0.067, 0.085], [0.0725, 0.09], [0.0735, 0.102], [0.069, 0.107]], { rings: 6 }), '#232b37'], [rbox(0.036, 0.02, 0.014, 0.005), '#ff7a2a', M4(0.012, 0.051, -0.082)], [rbox(0.036, 0.02, 0.014, 0.005), '#ff7a2a', M4(0.012, 0.096, -0.084)]]); });
  const GLOVE = () => once('glove', () => { const D = '#1b2430', l = [[rbox(0.078, 0.08, 0.082, 0.03), D, M4(0, 0.03, 0)], [lathe([[0.042, -0.07], [0.056, -0.065], [0.058, -0.03], [0.05, 0]], { seg: 14, rings: 8 }), D], [lathe([[0.046, -0.012], [0.054, -0.008], [0.054, 0.002], [0.046, 0.006]], { seg: 14, rings: 5 }), '#f2f5f9']]; for (let i = 0; i < 4; i++) l.push([ball(0.0155, 8, 6), '#2b3747', M4((i - 1.5) * 0.0195, 0.052, -0.034, 0, 0, 0, [0.62, 1.5, 1.1])]); [-1, 1].forEach(s => l.push([ball(0.0155, 8, 6), D, M4(s * 0.041, 0.028, -0.018, 0.5, 0, 0, [1, 1.7, 1])])); return merge(l); });
  const POLE = () => once('pole', () => { const m = (y, x) => M4(x || 0, -0.42, 0.12, -0.28).multiply(M4(0, y, 0)); return merge([[cylg(0.0095, 0.0065, 0.92, 7), '#dfe5ec', m(-0.06)], [cylg(0.0105, 0.0098, 0.16, 7), '#ff5a2c', m(0.22)], [cylg(0.0092, 0.0088, 0.09, 7), '#1f5fff', m(0.02)], [lathe([[0.001, 0.325], [0.016, 0.33], [0.015, 0.38], [0.018, 0.42], [0.016, 0.46], [0.021, 0.5], [0.019, 0.525], [0.001, 0.535]], { seg: 9, rings: 14 }), '#1b2430', m(0)], [new T.TorusGeometry(0.038, 0.005, 5, 16), '#ff5a2c', m(-0.44).multiply(M4(0, 0, 0, PI / 2))], [cylg(0.034, 0.012, 0.012, 10), '#1b2430', m(-0.436)], [cylg(0.005, 0.001, 0.07, 6), '#8b95a3', m(-0.52)]]); });

  /* Skibrille: gewölbtes Glas mit Nasenausschnitt, Schaumrand liegt am Gesicht an */
  const sq = c => Math.sign(c) * Math.pow(Math.abs(c), 0.62);
  const gog = (a, k, r) => { const az = 0.78 * k * sq(Math.cos(a)); let el = 0.29 * k * sq(Math.sin(a)); if (el < 0) el *= 1 - 0.42 * Math.exp(-Math.pow(az / 0.2, 2)); return V(r * Math.cos(el) * Math.sin(az), -0.018 + r * Math.sin(el), -r * 1.04 * Math.cos(el) * Math.cos(az)); };
  const HC = V(0, 1.612, 0.04), HS = 0.8;                       // Sitz des Helms im Ruhemodell

  /* id: 0 bis 4, wählt das Kind */
  function Skier(pants, id) {
    const L = LOOK[id || 0], g = this.group = new T.Group(), body = this.body = new T.Group(); g.add(body); body.scale.setScalar(L.size); this.look = L;
    const M = this.M = { pants: gloss('#fff', { skinning: true, map: pantsTex(pants), bumpMap: bump(1, 0.16), bumpScale: 0.02, shininess: 12, specular: '#22262e' }), head: gloss(L.tone || '#fff', { skinning: true, map: FACES[id || 0], shininess: 14, specular: '#1d1613' }), ski: shiny('#fff', 0.08) };
    M.jacket = gloss('#fff', { skinning: true, bumpMap: bump(6, 0.1), bumpScale: 0.03, shininess: 22, specular: '#2c3038' }); M.sleeve = gloss('#fff', { skinning: true, bumpMap: bump(7, 0.1), bumpScale: 0.026, shininess: 22, specular: '#2c3038' });
    const B = this.B = {}; this.bones = BN.map(() => { const b = new T.Bone(); b.matrixAutoUpdate = false; body.add(b); return b; }); const skel = new T.Skeleton(this.bones, BN.map(() => new T.Matrix4()));
    ['head', 'jacket', 'sleeve', 'pants'].forEach(z => { const m = new T.SkinnedMesh(KID.geo[z], M[z]); m.frustumCulled = false; body.add(m); m.bind(skel, new T.Matrix4()); });
    const hm = once('hairm' + (id || 0), () => mat('#fff', { map: hairTex(L), side: T.DoubleSide, alphaTest: 0.4 }));
    ['L', 'R'].forEach(k => {
      B['gl' + k] = add(body, GLOVE(), vmat()); B['cu' + k] = add(body, CUFF(), vgloss());
      const f = B['ft' + k] = new T.Group(); add(f, BOOT(), vgloss()); const s = ski(M); s.position.set(0, -0.098, -0.12); f.add(s); body.add(f);
      const p = B['po' + k] = new T.Group(); add(p, POLE(), vgloss()); body.add(p);
    });
    // Kragen und Schlauchtuch
    const c = B.col = new T.Group(), bm = once('buffm' + (id || 0), () => mat(id % 2 ? '#3f8cff' : '#ff6a3c')); add(c, once('collar', () => lathe([[0.098, -0.062], [0.095, -0.03], [0.085, 0.0], [0.082, 0.028], [0.076, 0.032], [0.066, 0.02]], { rings: 16, seg: 22, puffs: 2, amp: 0.006, sz: 1.02 })), once('colm', () => gloss('#232b37', { shininess: 20 })));
    add(c, once('buff', () => lathe([[0.062, -0.01], [0.073, 0.012], [0.074, 0.036], [0.069, 0.056], [0.06, 0.06]], { rings: 16, seg: 22, puffs: 3, amp: 0.006, sz: 1.04 })), bm); body.add(c);
    // Kopf: Helm, Skibrille, Brille, Haare
    const h = B.head = new T.Group(), gg = B.gog = new T.Group(); body.add(h); add(h, once('hair' + (id || 0), () => mergeUV(hair(L))), hm); h.add(gg);
    add(gg, once('gfoam', () => surf(48, 2, (u, v) => gog(u * 2 * PI, lerp(0.86, 1.0, v), lerp(0.112, 0.1425, v)))), once('foam', () => mat('#141a22', { side: T.DoubleSide }))); add(gg, once('glens', () => surf(48, 10, (u, v) => gog(u * 2 * PI, Math.max(0.01, v * 0.95), 0.1475 - 0.003 * v * v))), once('lens', () => shiny('#ff9a2a', 0.5, { emissive: '#4a2000', shininess: 140, specular: '#ffffff', transparent: true, opacity: 0.72 })));
    add(gg, once('grim', () => { const p = []; for (let i = 0; i < 56; i++) p.push(gog(i / 56 * 2 * PI, 0.985, 0.1435)); return new T.TubeGeometry(new T.CatmullRomCurve3(p, true), 90, 0.0085, 7, true); }), once('rimw', () => gloss('#ffffff')));
    add(gg, once('strap', () => surf(40, 1, (u, v) => { const ph = lerp(0.76, 2 * PI - 0.76, u); return SH(PI * 0.5 - 0.02 + v * 0.19 + 0.06 * Math.cos(ph), ph, 0.0035); })), once('strapm', () => mat('#fff', { side: T.DoubleSide, map: tex(64, 16, (q, w, k) => { q.fillStyle = '#232b3a'; q.fillRect(0, 0, w, k); q.fillStyle = '#ff7a2a'; q.fillRect(0, 3, w, 1.8); q.fillRect(0, 11.2, w, 1.8); }) })));
    B.spec = L.glasses ? glasses(L.glasses) : new T.Group(); h.add(B.spec);
    add(h, once('chin', () => { const q = new T.CatmullRomCurve3([V(-0.128, -0.05, 0.01), V(-0.112, -0.1, -0.012), V(-0.05, -0.143, -0.045), V(0.05, -0.143, -0.045), V(0.112, -0.1, -0.012), V(0.128, -0.05, 0.01)]); return new T.TubeGeometry(q, 24, 0.005, 6, false); }), once('frm', () => gloss('#141a22')));
    this.helmet = new T.Group(); h.add(this.helmet); h.scale.setScalar(HS * L.head); this.hel = {};
    this.J = {}; NAMES.forEach(n => { this.J[n] = new T.Vector3(0, 1, 0); }); this.first = true; this.gear = { helmet: -1, jacket: -1, ski: -1 };
    this.setGear({ helmet: 0, jacket: 0, ski: 0 }); g.traverse(o => { o.castShadow = true; });
  }
  Skier.prototype.setGear = function (o) {
    const G = this.gear;
    if (o.helmet !== G.helmet) { while (this.helmet.children.length) this.helmet.remove(this.helmet.children[0]); const h = this.hel[o.helmet] || (this.hel[o.helmet] = new T.Group()); if (!h.children.length) { HELMETS[o.helmet].make(h); h.traverse(q => { q.castShadow = true; }); } this.helmet.add(h); }
    if (o.jacket !== G.jacket) { this.M.jacket.map = jacketTex(o.jacket); this.M.sleeve.map = jacketTex(o.jacket, true); this.M.jacket.needsUpdate = this.M.sleeve.needsUpdate = true; }
    if (o.ski !== G.ski) { this.M.ski.map = skiTex(o.ski); this.M.ski.needsUpdate = true; }
    this.gear = { helmet: o.helmet, jacket: o.jacket, ski: o.ski };
  };
  Skier.prototype.eye = function () { const L = this.look; return 0.13 + L.size * (1.62 - 0.8 * (1 - L.leg)); };        // Augenhöhe auf dem Podest
  const bx = V(0, 0, 0), by = V(0, 0, 0), bz = V(0, 0, 0), bm = new T.Matrix4(), bm2 = new T.Matrix4(), Q = () => new T.Quaternion(), hold = (at, a, b, m) => { m.position.copy(at); m.quaternion.setFromUnitVectors(UP, vd.subVectors(b, a).normalize()); };
  const basis = (up, right) => { by.copy(up).normalize(); bx.copy(right).addScaledVector(by, -right.dot(by)).normalize(); bz.crossVectors(bx, by); return Q().setFromRotationMatrix(bm.makeBasis(bx, by, bz)); };
  /* o: steer, crouch, armsUp, air, world (Körperpunkte), mirror, poles, push 0..1, dt */
  Skier.prototype.pose = function (o) {
    let P = basePose(o.steer || 0, o.crouch || 0, o.armsUp, o.air); if (o.world) P = realPose(P, o.world, o.mirror);
    const lg = this.look.leg, hy = (P.hipL[1] + P.hipR[1]) / 2, dy = (hy - 0.1) * (1 - lg); NAMES.forEach(n => { if (/^kn/.test(n)) P[n][1] -= (P[n][1] - 0.1) * (1 - lg); else if (!/^an/.test(n)) P[n][1] -= dy; });   // Kinder haben kürzere Beine
    const J = this.J, B = this.B, R = KID.rest, k = this.first ? 1 : 1 - Math.exp(-(o.dt || 0.016) * 16), flip = o.mirror ? -1 : 1, hs = this.look.head; this.first = false;
    NAMES.forEach(n => { const p = P[n]; J[n].x = lerp(J[n].x, p[0] * flip, k); J[n].y = lerp(J[n].y, p[1], k); J[n].z = lerp(J[n].z, -p[2], k); });
    const hipM = J.hipL.clone().add(J.hipR).multiplyScalar(0.5), shM = J.shL.clone().add(J.shR).multiplyScalar(0.5), M = {}, sh = J.shR.clone().sub(J.shL).multiplyScalar(flip); if (sh.x < 0.05) sh.set(1, 0, 0);
    // Knochen: Ruhepunkt a wandert nach b, gedreht um q, entlang d auf Länge s gestreckt
    const set = (n, a, b, q, d, s) => { const m = this.bones[BN.indexOf(n)].matrix; m.makeRotationFromQuaternion(q); if (d) { const e = s - 1; bm2.set(1 + e * d.x * d.x, e * d.x * d.y, e * d.x * d.z, 0, e * d.x * d.y, 1 + e * d.y * d.y, e * d.y * d.z, 0, e * d.x * d.z, e * d.y * d.z, 1 + e * d.z * d.z, 0, 0, 0, 0, 1); m.multiply(bm2); } m.setPosition(b); m.multiply(bm2.makeTranslation(-a.x, -a.y, -a.z)); M[n] = m; };
    const qC = basis(shM.clone().sub(hipM), sh).multiply(basis(R.shM.clone().sub(R.hipM), V(1, 0, 0)).invert()), qP = Q().slerp(qC, 0.62), qH = Q();
    const nd = J.head.clone().sub(shM), roll = o.world ? clamp(-Math.atan2(nd.x, Math.max(0.05, nd.y)), -0.5, 0.5) : (o.mirror ? 1 : -1) * (o.steer || 0) * 0.18; qH.setFromEuler(new T.Euler(o.mirror ? 0.02 : -0.06, 0, roll));
    set('pelvis', R.hipM, hipM, qP); set('chest', R.shM, shM, qC);
    set('spine', R.spine, R.spine.clone().applyMatrix4(M.pelvis).add(R.spine.clone().applyMatrix4(M.chest)).multiplyScalar(0.5), Q().copy(qP).slerp(qC, 0.5));
    const neck = R.neck.clone().applyMatrix4(M.chest), qN = Q().copy(qC).slerp(qH, 0.55); set('neck', R.neck, neck, qN); const hp = R.head.clone().applyMatrix4(M.neck); set('head', R.head, hp, qH); if (hs !== 1) { M.head.multiply(bm2.makeTranslation(R.head.x, R.head.y, R.head.z)).scale(V(hs, hs, hs)).multiply(bm2.makeTranslation(-R.head.x, -R.head.y, -R.head.z)); }
    B.col.position.copy(neck); B.col.quaternion.copy(Q().copy(qC).slerp(qH, 0.4)); B.head.position.copy(HC).sub(R.head).multiplyScalar(hs).applyQuaternion(qH).add(hp); B.head.quaternion.copy(qH); B.gog.visible = !!o.poles; B.spec.visible = !o.poles;
    const limb = (n, a, b, from, to, q0) => { const d = b.clone().sub(a), l = d.length(), t = to.clone().sub(from), s = t.length(); d.multiplyScalar(1 / l); const q = Q().setFromUnitVectors(d.clone().applyQuaternion(q0), t.multiplyScalar(1 / s)).multiply(q0); set(n, a, from, q, d, clamp(s / l, 0.6, 1.5)); return q; };
    ['L', 'R'].forEach(s => {
      const j = o.mirror ? (s === 'L' ? 'R' : 'L') : s, qu = limb('ua' + s, R['sh' + s], R['el' + s], R['sh' + s].clone().applyMatrix4(M.chest), J['el' + j], qC), qf = limb('fa' + s, R['el' + s], R['ha' + s], J['el' + j], J['ha' + j], qu); set('ha' + s, R['ha' + s], J['ha' + j], qf);
      const qt = limb('th' + s, R['hip' + s], R['kn' + s], R['hip' + s].clone().applyMatrix4(M.pelvis), J['kn' + j], qP), qc = limb('ca' + s, R['kn' + s], R['an' + s], J['kn' + j], J['an' + j], qt); set('ft' + s, R['an' + s], J['an' + j], qc);
      hold(J['ha' + s], J['el' + s], J['ha' + s], B['gl' + s]); hold(J['an' + s], J['an' + s], J['kn' + s], B['cu' + s]);
      const f = B['ft' + s]; f.position.copy(J['an' + s]); f.position.y += 0.012; f.rotation.set(0, 0, o.mirror ? 0 : -(o.steer || 0) * 0.35);
      const p = B['po' + s]; p.visible = !!o.poles; if (o.poles) { p.position.copy(J['ha' + s]); p.rotation.x = -(o.crouch || 0) * 1.0 - 0.25 - (o.push || 0) * 0.8; }
    });
  };
  window.SkiGear = { LOOK, Skier, load, HELMETS, JACKETS, SKIS, tex, mat, gloss, shiny, add, merge, rbox, lathe, surf, ball, horn, M4, vmat, vgloss, once, ski };
})();
