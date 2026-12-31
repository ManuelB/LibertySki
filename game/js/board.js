/* Leaderboards, one for each trail and month. Results get there by themselves, nobody has to enter anything. On the website they are public and travel
   through Nostr relays (nostr.js), signed with a key pair the browser makes for each player. In a published Claude artifact they use the shared storage,
   at home the laptop server. Players without a pseudonym are called "Player" and five characters. */
(function () {
  'use strict';
  const TRAILS = ['first-class', 'dipsy', 'heavenly', 'whitneys', 'sidewinder', 'blue-streak', 'white-lightning', 'strata'], GENERATED = /^Player [0-9a-f]{5}$/;
  /* '2026-12'. Everyone shares the same month, whatever their time zone. Crypto Manager counts in this one too. */
  function month(d) { const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' }).formatToParts(d || new Date()).forEach(q => { p[q.type] = q.value; }); return p.year + '-' + p.month; }
  const num = (v, a, b) => { v = +v; return v >= a && v <= b ? v : null; }, word = n => String(n || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
  /* Everything from storage is untrusted: check it before showing it. m says how the run was skied: 1 = with camera, 2 = Sport level, 3 = both */
  function clean(e) { if (!e || typeof e !== 'object') return null; const p = num(e.p, 0, 1000), t = num(e.t, 10, 1200), h = num(e.h, 0, 2000), j = num(e.j, 0, 2000), n = word(e.n); return p === null || t === null || h === null || j === null || !n || typeof e.w !== 'string' ? null : { w: e.w.slice(0, 9), r: String(e.r || '').slice(0, 24), n, p: Math.round(p), t: Math.round(t), h: Math.round(h), j: Math.round(j), m: e.m === undefined ? 3 : num(e.m, 0, 3) || 0, g: String(e.g || '').slice(0, 9), tr: String(e.tr || '').slice(0, 2400), at: String(e.at || '').slice(0, 25) }; }
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  let lead = null, agreed = false, stop = null, asked = '', last = [], ids = [];
  const B = window.SkiBoard = {
    month, kind: null, db: null, uid: null,
    /* none = no leaderboard here, loading, ready or offline */
    state: 'none', all: [], onchange() { },
    init(server) {
      if (server) { this.kind = 'home'; return this.refresh(); }
      const c = window.claude; if (!c || !c.use) { if (window.SkiNostr) { this.kind = 'public'; this.refresh(); } return; }
      Promise.all([c.use('db'), c.use('user')]).then(async r => { if (!r[0] || !r[1]) return; this.uid = await r[1].id(); if (this.uid) { this.db = r[0]; this.kind = 'online'; this.refresh(); } }).catch(e => console.error(e));
    },
    /* The entries of a trail in this month, best first: n name, p points, t seconds, h squats, j jumps, m see above, own */
    rows(r) { return this.all.filter(e => e.r === r); },
    put(state, all) { this.state = state; if (all) this.all = all; this.onchange(); },
    /* The answer to the question in analytics.js. fresh: just given, not remembered from last time. Nothing is loaded, made or sent before a yes. A no takes everything back. */
    agree(ok, fresh) {
      agreed = ok; if (ok) return SkiNostr.load().then(M => { this.open(M); if (fresh) lead.join(); this.refresh(); }).catch(e => { console.warn(e); this.put('offline'); });
      if (stop) stop(); stop = null; asked = ''; this.put('none', []); if (!fresh || !get('cm:' + SkiNostr.app + ':keys')) return Promise.resolve();
      return SkiNostr.load().then(M => { this.open(M); lead.removeAll(); }).catch(e => console.warn(e));
    },
    /* The limits match clean() */
    open(M) { lead = lead || M.createLeaderboard({ app: SkiNostr.app, adminKey: SkiNostr.adminKey, boards: TRAILS.reduce((o, r) => { o[r] = { maxPoints: 1000, minSeconds: 10 }; return o; }, {}) }); },
    /* Public: stays connected and only has to start again in a new month. Otherwise: reads the entries again */
    refresh() {
      const w = month(); if (!this.kind) return;
      if (this.kind !== 'public') { if (this.state === 'none') this.put('loading'); return this.load(w).then(a => this.put('ready', a), e => { console.warn(e); this.put('offline'); }); }
      if (!lead || !agreed || asked === w) return; if (stop) stop(); asked = w; this.put('loading', []);
      stop = lead.watch({ period: w }, v => { if (v.state !== 'loading') this.put(v.state === 'offline' && v.rows.length ? 'ready' : v.state, v.rows.map(q => { const e = clean({ w, r: q.board, n: q.name, p: q.points, t: q.seconds, h: q.details.squats || 0, j: q.details.jumps || 0, m: q.details.how }); if (e) e.own = q.own; return e; }).filter(Boolean)); });
    },
    async load(w) {
      let all = [];
      if (this.kind === 'home') { const a = await fetch('board'); all = (await a.json()).entries || []; }
      else { const s = await Promise.race([this.db.collection('board').get(), new Promise((q, no) => setTimeout(() => no(new Error('timed out')), 10000))]); s.docs.forEach(d => { const v = d.data(); if (v && Array.isArray(v.entries)) v.entries.slice(0, 60).forEach(e => all.push(e)); }); }
      const mine = [0, 1].map(i => this.name(i)); return all.map(clean).filter(e => e && e.w === w).sort((a, b) => b.p - a.p || a.t - b.t).map(e => { e.own = mine.indexOf(e.n) >= 0; return e; });
    },
    /* i: player 0 or 1 at this device. Each has a name of their own, and on the website a key pair of their own */
    name(i) {
      if (this.kind === 'public') return lead ? lead.nameOf(i) : '';
      const n = word(get('ski-nick-' + i)); if (n) return n; let d = ids[i] || get('ski-id-' + i); if (!GENERATED.test('Player ' + d)) d = Array.from(crypto.getRandomValues(new Uint8Array(3)), b => ('0' + b.toString(16)).slice(-2)).join('').slice(0, 5); ids[i] = d; set('ski-id-' + i, d); return 'Player ' + d;
    },
    named(i) { return !GENERATED.test(this.name(i)); },
    joined() { return this.kind !== 'public' || !!lead && lead.joined(); },
    join() { lead.join(); this.onchange(); },
    leave() { lead.removeAll(); this.onchange(); },
    /* Saves a run under the name of the player. Gives false if they already have a better one this month */
    async save(i, e) {
      e.n = this.name(i); e.w = month(); e = clean(e); if (!e) throw new Error('the result is not valid');
      if (this.kind === 'public') { if (!lead) throw new Error('the leaderboard cannot be reached'); return lead.submit({ player: i, board: e.r, period: e.w, points: e.p, seconds: e.t, details: { squats: e.h, jumps: e.j, how: e.m } }); }
      last[i] = e; await this.write(e, ''); await this.refresh(); return this.rows(e.r).some(q => q.n === e.n && q.p === e.p && q.t === e.t);
    },
    /* On the website, the new name also appears on everything already published. Elsewhere on the last run */
    async rename(i, n) {
      n = word(n); if (this.kind === 'public') { lead.rename(n, i); return; }
      const was = this.name(i); set('ski-nick-' + i, n); const e = last[i]; if (e && e.n !== this.name(i)) { e.n = this.name(i); await this.write(e, was); } await this.refresh();
    },
    /* was: the generated name this entry had until now */
    async write(e, was) {
      if (!GENERATED.test(was)) was = '';
      if (this.kind === 'home') { const r = await fetch('board', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ was }, e)) }); if (!r.ok) throw new Error('not saved'); return; }
      if (this.kind !== 'online') throw new Error('leaderboard not connected');
      const ref = this.db.doc('board/' + this.uid), s = await ref.get(); if (s.metadata && s.metadata.fromCache && !s.exists) throw new Error('leaderboard cannot be reached right now');
      const old = (s.exists && Array.isArray(s.data().entries) ? s.data().entries.map(clean).filter(Boolean) : []).filter(q => !(q.w === e.w && q.r === e.r && q.n === was)), i = old.findIndex(q => q.w === e.w && q.r === e.r && q.n === e.n); if (i < 0) old.push(e); else if (old[i].p < e.p) old[i] = e;
      await ref.set({ entries: old.slice(-40) });
    }
  };
})();
