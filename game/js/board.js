/* Weekly leaderboard. On the website it is public and travels through Nostr relays (nostr.js), in a published Claude artifact
   it uses the shared storage, at home the laptop server. Everyone can only change their own entries. */
(function () {
  'use strict';
  const POOL = ['dipsy', 'blue-streak', 'white-lightning', 'sidewinder', 'whitneys'];
  function week(d) { d = d || new Date(); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())), n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = t.getUTCFullYear(), w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7); return { key: y + '-W' + ('0' + w).slice(-2), nr: w, route: POOL[(y * 53 + w) % POOL.length] }; }
  const num = (v, a, b) => { v = +v; return v >= a && v <= b ? v : null; };
  /* Everything from storage is untrusted: check it before showing it */
  function clean(e) { if (!e || typeof e !== 'object') return null; const p = num(e.p, 0, 1000), t = num(e.t, 10, 1200), h = num(e.h, 0, 2000), j = num(e.j, 0, 2000), n = String(e.n || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16); return p === null || t === null || h === null || j === null || !n || typeof e.w !== 'string' ? null : { w: e.w.slice(0, 9), r: String(e.r || '').slice(0, 24), n, p: Math.round(p), t: Math.round(t), h: Math.round(h), j: Math.round(j), g: String(e.g || '').slice(0, 9), tr: String(e.tr || '').slice(0, 2400), at: String(e.at || '').slice(0, 25) }; }
  const better = (list, e) => { const i = list.findIndex(q => q.w === e.w && q.n === e.n); if (i < 0) list.push(e); else if (list[i].p < e.p) list[i] = e; return list; };
  const B = window.SkiBoard = {
    week, kind: null, db: null, uid: null, pub: null,
    init(server) {
      if (server) { this.kind = 'home'; return; }
      const c = window.claude; if (!c || !c.use) { if (window.SkiNostr) this.kind = 'public'; return; }
      Promise.all([c.use('db'), c.use('user')]).then(async r => { if (!r[0] || !r[1]) return; this.uid = await r[1].id(); if (this.uid) { this.db = r[0]; this.kind = 'online'; } }).catch(e => console.error(e));
    },
    /* Public leaderboard: SPORT is the only level that counts. The limits match clean() */
    open() { return this.pub = this.pub || SkiNostr.load().then(M => M.createLeaderboard({ app: SkiNostr.app, adminKey: SkiNostr.adminKey, boards: { sport: { maxPoints: 1000, minSeconds: 10 } } })).catch(e => { this.pub = null; throw e; }); },
    /* Calls show with the entries now and after every change. Returns a function that ends it */
    watch(w, show, fail) {
      let stop = null, over = false;
      this.open().then(L => { if (!over) stop = L.watch({ board: 'sport', period: w }, v => { if (v.state === 'offline' && !v.rows.length) fail(new Error('no relay answers')); else if (v.state !== 'loading') show(v.rows.map(r => clean({ w, n: r.name, p: r.points, t: r.seconds, h: r.details.squats || 0, j: r.details.jumps || 0 })).filter(Boolean), L.hasEntries()); }); }).catch(e => { if (!over) fail(e); });
      return () => { over = true; if (stop) stop(); };
    },
    async forget() { (await this.open()).removeAll(); },
    async load(w) {
      let all = [];
      if (this.kind === 'home') { const r = await fetch('board'); all = (await r.json()).entries || []; }
      else if (this.kind === 'online') { const s = await Promise.race([this.db.collection('board').get(), new Promise((q, no) => setTimeout(() => no(new Error('timed out')), 10000))]); s.docs.forEach(d => { const v = d.data(); if (v && Array.isArray(v.entries)) v.entries.slice(0, 60).forEach(e => all.push(e)); }); }
      else throw new Error('not connected');
      return all.map(clean).filter(e => e && e.w === w).sort((a, b) => b.p - a.p || a.t - b.t);
    },
    async save(e) {
      e = clean(e); if (!e) throw new Error('Please enter a nickname');
      if (this.kind === 'home') { const r = await fetch('board', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) }); if (!r.ok) throw new Error('not saved'); return; }
      if (this.kind === 'public') { if (!(await this.open()).submit({ name: e.n, board: 'sport', period: e.w, points: e.p, seconds: e.t, details: { squats: e.h, jumps: e.j } })) throw new Error('there is already a better run under this name.'); return; }
      if (this.kind !== 'online') throw new Error('leaderboard not connected');
      const ref = this.db.doc('board/' + this.uid), s = await ref.get(); if (s.metadata && s.metadata.fromCache && !s.exists) throw new Error('leaderboard cannot be reached right now');
      const old = s.exists && Array.isArray(s.data().entries) ? s.data().entries.map(clean).filter(Boolean) : []; await ref.set({ entries: better(old, e).slice(-40) });
    }
  };
})();
