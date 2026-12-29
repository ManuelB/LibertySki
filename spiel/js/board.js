/* Wochen-Rangliste. Online über den gemeinsamen Speicher der veröffentlichten Seite,
   im Heimnetz über den Laptop-Server. Jeder kann nur die eigenen Einträge ändern. */
(function () {
  'use strict';
  const POOL = ['dipsy', 'blue-streak', 'white-lightning', 'sidewinder', 'whitneys'];
  function week(d) { d = d || new Date(); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())), n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = t.getUTCFullYear(), w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7); return { key: y + '-W' + ('0' + w).slice(-2), nr: w, route: POOL[(y * 53 + w) % POOL.length] }; }
  const num = (v, a, b) => { v = +v; return v >= a && v <= b ? v : null; };
  /* Alles aus dem Speicher ist fremder Inhalt: prüfen, bevor es angezeigt wird */
  function clean(e) { if (!e || typeof e !== 'object') return null; const p = num(e.p, 0, 1000), t = num(e.t, 10, 1200), h = num(e.h, 0, 2000), j = num(e.j, 0, 2000), n = String(e.n || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16); return p === null || t === null || h === null || j === null || !n || typeof e.w !== 'string' ? null : { w: e.w.slice(0, 9), r: String(e.r || '').slice(0, 24), n, p: Math.round(p), t: Math.round(t), h: Math.round(h), j: Math.round(j), g: String(e.g || '').slice(0, 9), tr: String(e.tr || '').slice(0, 2400), at: String(e.at || '').slice(0, 25) }; }
  const better = (list, e) => { const i = list.findIndex(q => q.w === e.w && q.n === e.n); if (i < 0) list.push(e); else if (list[i].p < e.p) list[i] = e; return list; };
  const B = window.SkiBoard = {
    week, kind: null, db: null, uid: null,
    init(server) {
      if (server) { this.kind = 'home'; return; }
      const c = window.claude; if (!c || !c.use) return;
      Promise.all([c.use('db'), c.use('user')]).then(async r => { if (!r[0] || !r[1]) return; this.uid = await r[1].id(); if (this.uid) { this.db = r[0]; this.kind = 'online'; } }).catch(e => console.error(e));
    },
    async load(w) {
      let all = [];
      if (this.kind === 'home') { const r = await fetch('board'); all = (await r.json()).entries || []; }
      else if (this.kind === 'online') { const s = await Promise.race([this.db.collection('board').get(), new Promise((q, no) => setTimeout(() => no(new Error('Zeitüberschreitung')), 10000))]); s.docs.forEach(d => { const v = d.data(); if (v && Array.isArray(v.entries)) v.entries.slice(0, 60).forEach(e => all.push(e)); }); }
      else throw new Error('nicht verbunden');
      return all.map(clean).filter(e => e && e.w === w).sort((a, b) => b.p - a.p || a.t - b.t);
    },
    async save(e) {
      e = clean(e); if (!e) throw new Error('Bitte einen Spitznamen eingeben');
      if (this.kind === 'home') { const r = await fetch('board', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) }); if (!r.ok) throw new Error('nicht gespeichert'); return; }
      if (this.kind !== 'online') throw new Error('Rangliste nicht verbunden');
      const ref = this.db.doc('board/' + this.uid), s = await ref.get(); if (s.metadata && s.metadata.fromCache && !s.exists) throw new Error('Rangliste gerade nicht erreichbar');
      const old = s.exists && Array.isArray(s.data().entries) ? s.data().entries.map(clean).filter(Boolean) : []; await ref.set({ entries: better(old, e).slice(-40) });
    }
  };
})();
