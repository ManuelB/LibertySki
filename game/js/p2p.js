/* Network mode without a server of our own, used on GitHub Pages.
   Trystero introduces the browsers to each other through public Nostr relays. After that, the browser of the host does the job of start.py:
   it hands out numbers and places and passes messages on. Mesh looks like a WebSocket to net.js and speaks the same protocol as start.py. */
(function () {
  'use strict';
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LENGTH = 8, MAX = 5, APP = 'ManuelB/LibertySki', ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
  const text = (v, n) => String(v || '').slice(0, n), whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const able = () => !!(window.isSecureContext && window.RTCPeerConnection && window.crypto && crypto.subtle);

  /* live: the line to the others through Trystero. It survives a dropout, only the membership is sorted out again.
     past: what we knew about the room before the dropout */
  let lib = null, live = null, leaving = Promise.resolve(), past = null;
  const load = () => lib || (lib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/trystero.min.js'; s.onload = () => ok(window.Trystero); s.onerror = () => { lib = null; no(new Error('Trystero missing')); }; document.head.appendChild(s); }));
  function newCode() { let c = ''; while (c.length < LENGTH) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) c += ALPHABET[b % 31]; } return c; }
  /* The relays must not be able to guess the code, so room name and password come from a deliberately slow function */
  const known = new Map();
  async function derive(code) {
    if (known.has(code)) return known.get(code);
    const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(code), 'PBKDF2', false, ['deriveBits']), b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(APP + '/room/1'), iterations: 600000 }, k, 512));
    const h = Array.from(b, x => ('0' + x.toString(16)).slice(-2)).join(''), r = [h.slice(0, 64), h.slice(64)]; known.set(code, r); return r;
  }

  async function line(code) {
    const T = await load(), [name, password] = await derive(code); if (live && live.code === code) return live; await end();
    const s = live = { code, links: new Set(), mesh: null, up: () => Object.values(T.getRelaySockets()).some(w => w && w.readyState === 1) };
    const r = s.room = T.joinRoom({ appId: APP, password, identity: 'none', rtcConfig: { iceServers: ICE }, relayConfig: { warnOnRelayFailure: false } }, name);
    s.act = r.makeAction('ski'); s.act.onMessage((d, c) => { if (s.mesh && d && typeof d === 'object') s.mesh.hear(c.peerId, d); });
    r.onPeerLeave(c => { s.links.delete(c.peerId); if (s.mesh) s.mesh.left(c.peerId, false); }); r.onPeerJoin(c => { s.links.add(c.peerId); if (s.mesh) s.mesh.greet(c.peerId); }, { replay: true });
    return s;
  }
  function end() { const s = live; live = null; if (s) leaving = Promise.race([s.room.leave().catch(() => { }), new Promise(q => setTimeout(q, 2000))]); return leaving; }

  /* who: endpoint -> { id, slot, name, key } of everyone else in the room */
  function Mesh() {
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = null; this.line = null; this.me = null; this.mine = null; this.host = 0; this.code = ''; this.who = new Map(); this.ids = {}; this.slots = {}; this.early = new Map(); this.timer = 0; this.dice = Math.random();
    setTimeout(() => { if (this.readyState) return; this.readyState = 1; if (this.onopen) this.onopen(); }, 0);
  }
  const P = Mesh.prototype, card = p => ({ id: p.id, slot: p.slot, name: p.name, ice: ICE });
  P.emit = function (m) { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify(m) }); };
  P.tell = function (to, m) { if (this.linked(to)) this.line.act.send(m, { target: to }).catch(() => { }); };
  P.linked = function (at) { return !!this.line && this.line.links.has(at); };
  P.all = function (m, but) { this.who.forEach((p, to) => { if (to !== but) this.tell(to, m); }); };
  P.find = function (id) { for (const [at, p] of this.who) if (p.id === id) return at; return null; };
  Object.defineProperty(P, 'leads', { get() { return !!this.me && this.me.id === this.host; } });

  P.send = function (s) {
    const m = JSON.parse(s);
    if (m.t === 'open' || m.t === 'join' || m.t === 'enter') this.start(m).catch(e => { console.warn(e); this.emit({ t: 'error', why: 'relay' }); });
    else if (m.t === 'sig') this.route(m.to, m.d);
    else if (m.t === 'bye') this.all({ t: 'bye' });
  };
  P.start = async function (m) {
    this.name = text(m.name, 16) || 'Guest'; this.key = text(m.key, 40); this.code = m.t === 'open' ? newCode() : text(m.code, 12).toUpperCase();
    this.make = m.t === 'enter'; this.mine = m.t === 'join' && past && past.code === this.code && past.key === this.key ? past : null;
    const s = await line(this.code); if (this.readyState !== 1) { if (!s.mesh) end(); return; } this.line = s; s.mesh = this; s.links.forEach(at => this.greet(at));
    const until = Date.now() + 10000; while (!s.up() && !s.links.size) { if (this.readyState !== 1) return; if (Date.now() > until) return this.emit({ t: 'error', why: 'relay' }); await new Promise(q => setTimeout(q, 100)); }
    if (m.t === 'open') return this.found();
    // Nobody answers: after a dropout, or in a room with a chosen name, we open it ourselves. Otherwise it does not exist
    if (!this.me) this.timer = setTimeout(() => { if (this.me) return; if (this.mine || this.make) this.found(); else this.emit({ t: 'error', why: 'empty' }); }, this.mine ? 9000 : this.make && !m.invited ? 6000 : 15000);
  };
  /* We are the first one in the room and become host */
  P.found = function () { if (this.mine) { this.ids = this.mine.ids; this.slots = this.mine.slots; } const id = this.ids[this.key] || this.next(); this.me = { id, slot: this.seat(this.key), name: this.name, key: this.key }; this.ids[this.key] = id; this.slots[this.key] = this.me.slot; this.host = id; this.joined(); this.line.links.forEach(at => this.greet(at)); };
  P.joined = function () { clearTimeout(this.timer); past = null; this.emit({ t: 'joined', code: this.code, id: this.me.id, slot: this.me.slot, name: this.me.name, host: this.host, peers: Array.from(this.who.values()).map(card) }); };
  P.next = function () { return Math.max(0, ...Object.values(this.ids)) + 1; };
  P.seat = function (key) { const used = Array.from(this.who.values()).map(p => p.slot).concat(this.me ? this.me.slot : []); if (whole(this.slots[key], 0, MAX - 1) && used.indexOf(this.slots[key]) < 0) return this.slots[key]; for (let i = 0; i < MAX; i++) if (used.indexOf(i) < 0) return i; return 0; };

  P.greet = function (at, re) { if (!this.me) this.tell(at, { t: 'hi', name: this.name, key: this.key, dice: this.dice, was: this.mine ? this.mine.id : 0, make: !!this.make, re: !!re }); else if (this.leads) this.tell(at, { t: 'host', n: this.who.size, id: this.me.id, dice: this.dice }); };
  /* Someone is gone. The host tells the others. If it was the host, whoever has been here longest takes over. */
  P.left = function (at, bye) {
    const p = this.who.get(at); if (!p || !this.me) return;
    if (this.leads) return this.remove(at);
    if (p.id !== this.host) return;
    if (!bye && !Array.from(this.who.keys()).some(k => k !== at && this.linked(k))) return this.lose();      // we lost everyone, so it is probably our own connection
    this.who.delete(at); this.host = Math.min(this.me.id, ...Array.from(this.who.values()).map(q => q.id)); this.emit({ t: 'leave', id: p.id, host: this.host });
    if (this.leads) { Array.from(this.who.keys()).forEach(k => { if (!this.linked(k)) this.remove(k); }); this.line.links.forEach(k => { if (!this.who.has(k)) this.greet(k); }); }
  };
  P.remove = function (at) { const p = this.who.get(at); if (!p) return; this.who.delete(at); if (this.leads) this.all({ t: 'gone', id: p.id }); this.emit({ t: 'leave', id: p.id, host: this.host }); };

  /* Messages from other browsers are untrusted: check them, and take room changes only from the host */
  P.hear = function (at, m) {
    const p = this.who.get(at), boss = !!p && p.id === this.host;
    if (m.t === 'hi') { if (this.leads) this.admit(at, m); else if (!this.me && this.mine && whole(m.was, 1, 1e6)) { if (this.mine.id < m.was) this.found(); else if (!m.re) this.greet(at, true); }      // everyone dropped out at once: the lowest number opens the room again
      else if (!this.me && this.make && m.make && m.dice > this.dice) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (!this.me) this.found(); }, 2000); } }      // two arrive at once: one opens the room, but gives a host who is already there time to answer
    else if (m.t === 'in') { if (!this.me) this.enter(at, m); }
    else if (m.t === 'no') { if (!this.me) this.emit({ t: 'error', why: 'full' }); }
    else if (m.t === 'host') { if (!this.me) return this.greet(at); if (this.leads && !p) { const a = [m.n, -m.id, m.dice], b = [this.who.size, -this.me.id, this.dice], i = [0, 1, 2].find(k => a[k] !== b[k]); if (i !== undefined && a[i] > b[i]) this.lose(); } }      // two halves of a room meet again: the bigger one stays
    else if (m.t === 'new') { if (boss) this.meet(text(m.at, 60), m.p); }
    else if (m.t === 'gone') { if (!boss) return; if (this.me && m.id === this.me.id) return this.lose(); const k = this.find(m.id); if (k) this.remove(k); }
    else if (m.t === 'bye') this.left(at, true);
    else if (m.t === 'via') { const k = p && this.leads && this.find(m.to); if (k) this.tell(k, { t: 'sig', of: p.id, d: m.d }); }
    else if (m.t === 'sig') { if (m.of !== undefined) { if (boss) this.emit({ t: 'sig', from: m.of, d: m.d }); } else if (p) this.emit({ t: 'sig', from: p.id, d: m.d }); else { const q = this.early.get(at) || []; if (q.length < 60 && this.early.size < 20) { q.push(m.d); this.early.set(at, q); } } }
  };
  const member = p => p && whole(p.id, 1, 1e6) && whole(p.slot, 0, MAX - 1) ? { id: p.id, slot: p.slot, name: text(p.name, 16) || 'Guest', key: text(p.key, 40) } : null;
  P.admit = function (at, m) {
    const key = text(m.key, 40); if (!key || key === this.key) return;
    const now = this.who.get(at);
    if (!now || now.dice !== m.dice) {
      Array.from(this.who).forEach(([k, q]) => { if (k === at || q.key === key) this.remove(k); });      // the same person returns after a dropout
      if (this.who.size + 1 >= MAX) return this.tell(at, { t: 'no' });
      const p = { id: this.ids[key] || this.next(), slot: this.seat(key), name: text(m.name, 16) || 'Guest', key }; this.ids[key] = p.id; this.slots[key] = p.slot;
      this.all({ t: 'new', at, p }); this.welcome(at, p); this.meet(at, p); this.who.get(at).dice = m.dice;
    } else this.welcome(at, now);
  };
  P.welcome = function (at, p) { this.tell(at, { t: 'in', me: p, host: this.me, who: Array.from(this.who).filter(w => w[0] !== at), ids: this.ids, slots: this.slots }); };
  P.enter = function (at, m) {
    const me = member(m.me), host = member(m.host); if (!me || !host) return;
    this.me = me; this.host = host.id; this.who.set(at, host); (Array.isArray(m.who) ? m.who.slice(0, MAX) : []).forEach(w => { const p = Array.isArray(w) && member(w[1]); if (p) this.who.set(text(w[0], 60), p); });
    Object.entries(m.ids || {}).slice(0, 200).forEach(([k, v]) => { if (whole(v, 1, 1e6)) this.ids[k] = v; }); Object.entries(m.slots || {}).slice(0, 200).forEach(([k, v]) => { if (whole(v, 0, MAX - 1)) this.slots[k] = v; });
    this.joined(); this.who.forEach((p, k) => this.flush(k));
  };
  P.meet = function (at, q) { const p = member(q); if (!p || !at || !this.me || p.id === this.me.id) return; const old = this.find(p.id); if (old) this.who.delete(old); this.who.set(at, p); this.ids[p.key] = p.id; this.slots[p.key] = p.slot; this.emit({ t: 'peer', host: this.host, peer: card(p) }); this.flush(at); };
  P.flush = function (at) { const q = this.early.get(at), p = this.who.get(at); this.early.delete(at); if (q && p) q.forEach(d => this.emit({ t: 'sig', from: p.id, d })); };
  /* Connection data for one member: directly if we can, otherwise the host passes it on */
  P.route = function (id, d) { const at = this.find(id); if (!at) return; if (this.linked(at)) this.tell(at, { t: 'sig', d }); else if (!this.leads) this.tell(this.find(this.host), { t: 'via', to: id, d }); };

  /* We dropped out. net.js knocks again a moment later with the same key and gets the same number back. */
  P.lose = function () { if (this.readyState > 1) return; if (this.me) past = { code: this.code, key: this.key, id: this.me.id, ids: this.ids, slots: this.slots }; this.all({ t: 'bye' }); this.readyState = 3; clearTimeout(this.timer); if (this.line) this.line.mesh = null; if (this.onclose) this.onclose(); };
  P.close = function () { if (this.readyState > 1) return; this.readyState = 3; clearTimeout(this.timer); if (this.line) this.line.mesh = null; end(); };

  window.SkiP2P = { Mesh, able, end, LENGTH };
})();
