/* Playing online together: a room for up to five devices.
   The server only does the introductions. Without start.py, p2p.js takes over that part. Video, voice and game state go directly between the devices over WebRTC, everyone with everyone.
   Deliberately without ?. and ??, as in pose.js, so older TVs can parse the file. */
(function () {
  'use strict';
  const COLORS = ['#ff5a2c', '#1f5fff', '#1f9d4d', '#a63fd1', '#d99a00'];
  const WHY = { code: 'This room does not exist. Check the name.', full: 'This room is full, it holds five. Enter another room name.', busy: 'Too many rooms are open right now.',
    empty: 'Nobody is in this room. Check the name and the clock of your device. A room only exists while someone is in it.', relay: 'The public relays cannot be reached. Check your internet connection.' };
  const cleanName = s => String(s || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
  /* Room names: letters and digits, upper and lower case are the same */
  const cleanRoom = s => String(s || '').normalize('NFC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 12);

  /* on: { change(), msg(peer, m), pos(peer, a), open(peer), leave(peer), lost(text) } */
  /* direct: no server of our own, find each other through public relays */
  function Room(on, direct) {
    this.on = on; this.direct = !!direct; this.ws = null; this.code = ''; this.id = 0; this.slot = 0; this.name = ''; this.host = 0; this.peers = new Map();
    this.audio = null; this.video = null; this.micOn = true; this.camOn = true; this.key = Math.random().toString(36).slice(2) + Date.now().toString(36); this.tries = 0; this.beat = 0;
  }
  const P = Room.prototype;
  Object.defineProperty(P, 'joined', { get() { return this.id > 0; } });
  Object.defineProperty(P, 'isHost', { get() { return this.id > 0 && this.id === this.host; } });
  P.list = function () { return Array.from(this.peers.values()).sort((a, b) => a.slot - b.slot); };

  /* Open a new room (without a code) or enter one. make: open it if nobody is there. invited: somebody probably is, so wait longer. Resolves as soon as the server has let us in. */
  P.enter = function (code, name, make, invited) {
    this.name = cleanName(name) || 'Guest'; this.want = code; const self = this;
    return new Promise((ok, no) => {
      let ws; try { ws = self.direct ? new window.SkiP2P.Mesh() : new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/net'); } catch (e) { return no(e); }
      self.ws = ws; let done = false; const fail = (t, why) => { if (!done) { done = true; self.ws = null; ws.close(); no(Object.assign(new Error(t), { why })); } };
      ws.onopen = () => ws.send(JSON.stringify({ t: !code ? 'open' : make ? 'enter' : 'join', invited: !!invited, code, name: self.name, key: self.key }));
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.t === 'error') return fail(WHY[m.why] || 'That did not work.', m.why);
        if (m.t === 'joined') { done = true; self.tries = 0; self.code = m.code; self.id = m.id; self.slot = m.slot; self.name = m.name; self.host = m.host; m.peers.forEach(p => self.add(p, true)); clearInterval(self.beat); self.beat = setInterval(() => self.raw({ t: 'ping' }), 15000); ok(); self.on.change(); return; }
        self.signal(m);
      };
      ws.onclose = () => { if (!done) return fail('The server cannot be reached.', 'relay'); if (self.ws === ws) self.dropped(); };
    });
  };
  /* The signalling connection is gone: quietly knock again a few times, the game keeps running meanwhile */
  P.dropped = function () {
    const self = this; clearInterval(this.beat); this.ws = null; if (!this.id) return;
    if (this.tries++ > 8) { const t = 'The connection to the room was lost.'; this.leave(); return this.on.lost(t); }
    setTimeout(() => { if (!self.id || self.ws) return; const old = self.list(); self.enter(self.code, self.name).then(() => { old.forEach(p => self.drop(p)); self.on.change(); }, () => { self.ws = null; self.dropped(); }); }, 1500);
  };
  P.raw = function (o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); };
  P.sig = function (p, d) { this.raw({ t: 'sig', to: p.id, d }); };
  P.signal = function (m) {
    if (m.host) this.host = m.host;
    if (m.t === 'peer') { this.add(m.peer, false); this.on.change(); }
    else if (m.t === 'leave') { const p = this.peers.get(m.id); if (p) this.drop(p); this.on.change(); }
    else if (m.t === 'sig') { const p = this.peers.get(m.from); if (!p || !m.d) return; if (m.d.m) this.got(p, m.d.m); else if (p.pc) p.queue = p.queue.then(() => this.negotiate(p, m.d)).catch(e => console.warn('Connection to ' + p.name, e)); }
  };

  /* ---------- one connection ---------- */
  P.add = function (d, offer) {
    const self = this, p = { id: d.id, slot: d.slot, name: cleanName(d.name) || 'Guest', color: COLORS[d.slot] || '#888', stream: null, state: 'new', offer, talk: 0, mic: true, cam: false, queue: Promise.resolve(), wait: [], info: {} };
    const twin = this.peers.get(d.id); if (twin) this.drop(twin); this.peers.set(p.id, p);
    if (!window.RTCPeerConnection) { p.state = 'none'; p.met = true; setTimeout(() => self.on.open(p), 0); return; }
    const pc = p.pc = new RTCPeerConnection({ iceServers: Array.isArray(d.ice) ? d.ice : [], bundlePolicy: 'max-bundle', sdpSemantics: 'unified-plan' });
    // Fixed channel numbers, so neither side has to negotiate. pos may lose messages, newer ones matter more
    p.ctl = pc.createDataChannel('ctl', { negotiated: true, id: 0 }); p.pos = pc.createDataChannel('pos', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    p.ctl.onopen = () => self.hello(p); p.ctl.onmessage = e => self.parse(p, e.data); p.pos.onmessage = e => self.parse(p, e.data);
    pc.ontrack = e => { if (!p.stream) p.stream = new MediaStream(); p.stream.addTrack(e.track); self.on.change(); };
    pc.onicecandidate = e => { if (e.candidate) self.sig(p, { ice: e.candidate }); };
    pc.oniceconnectionstatechange = () => { const s = pc.iceConnectionState; p.state = s; if (s === 'failed' && p.offer && (p.again = (p.again || 0) + 1) < 4) self.offer(p, true); self.on.change(); };
    if (offer) { pc.addTransceiver('audio', { direction: 'sendrecv' }); pc.addTransceiver('video', { direction: 'sendrecv' }); p.queue = p.queue.then(() => self.offer(p)).catch(e => console.warn(e)); }
    // If the direct path fails, at least the game state travels through the server
    p.timer = setTimeout(() => self.hello(p), 9000);
  };
  P.hello = function (p) { clearTimeout(p.timer); if (p.met || this.peers.get(p.id) !== p) return; p.met = true; this.sendTo(p, { t: 'av', mic: this.micOn && !!this.audio, cam: this.camOn && !!this.video }); this.on.open(p); this.on.change(); };
  P.offer = async function (p, again) { if (!again) await this.media(p); await p.pc.setLocalDescription(await p.pc.createOffer(again ? { iceRestart: true } : {})); this.sig(p, { sdp: p.pc.localDescription }); };
  P.negotiate = async function (p, d) {
    const pc = p.pc;
    if (d.sdp) {
      await pc.setRemoteDescription(d.sdp); p.wait.splice(0).forEach(c => pc.addIceCandidate(c).catch(() => { }));
      if (d.sdp.type === 'offer') { pc.getTransceivers().forEach(t => { if (t.direction === 'recvonly') t.direction = 'sendrecv'; }); await this.media(p); await pc.setLocalDescription(await pc.createAnswer()); this.sig(p, { sdp: pc.localDescription }); }
    } else if (d.ice) { if (pc.remoteDescription) await pc.addIceCandidate(d.ice); else p.wait.push(d.ice); }
  };
  /* Attach our own tracks. This also works later without renegotiating, because both directions are open from the start. */
  P.media = async function (p) {
    for (const t of p.pc.getTransceivers()) {
      const kind = t.receiver.track.kind, track = kind === 'audio' ? this.audio : this.video; if (t.sender.track !== track) await t.sender.replaceTrack(track);
      if (kind !== 'video' || !track) continue;
      // Small pictures are enough and save battery and bandwidth, everyone sends to up to four others
      try { const q = t.sender.getParameters(), h = track.getSettings().height || 480; if (q.encodings && q.encodings.length) { q.encodings[0].maxBitrate = 280000; q.encodings[0].scaleResolutionDownBy = Math.max(1, h / 240); q.encodings[0].maxFramerate = 20; await t.sender.setParameters(q); } } catch (e) { }
    }
  };
  /* Camera and microphone. The video track is cloned: "Hide cam" only stops sending, body control keeps running. */
  P.setMedia = async function (audio, video) {
    if (this.video) this.video.stop(); this.audio = audio || null; this.video = video ? video.clone() : null; this.apply();
    await Promise.all(this.list().filter(p => p.pc && p.pc.remoteDescription).map(p => this.media(p).catch(e => console.warn(e))));
  };
  P.apply = function () { if (this.audio) this.audio.enabled = this.micOn; if (this.video) this.video.enabled = this.camOn; this.send({ t: 'av', mic: this.micOn && !!this.audio, cam: this.camOn && !!this.video }); this.on.change(); };
  P.drop = function (p) { if (p.gone) return; clearTimeout(p.timer); if (p.pc) { p.pc.onicecandidate = p.pc.ontrack = p.pc.oniceconnectionstatechange = null; p.pc.close(); } if (this.peers.get(p.id) === p) this.peers.delete(p.id); p.gone = true; this.on.leave(p); };
  P.leave = function () { clearInterval(this.beat); this.raw({ t: 'bye' }); const ws = this.ws; this.ws = null; this.id = 0; this.code = ''; if (ws) ws.close(); else if (this.direct) window.SkiP2P.end(); this.list().forEach(p => this.drop(p)); if (this.audio) this.audio.stop(); if (this.video) this.video.stop(); this.audio = this.video = null; this.on.change(); };

  /* ---------- Messages ---------- */
  P.parse = function (p, s) { let m; if (typeof s !== 'string' || s.length > 6000) return; try { m = JSON.parse(s); } catch (e) { return; } this.got(p, m); };
  P.got = function (p, m) {
    if (Array.isArray(m)) return this.on.pos(p, m); if (!m || typeof m !== 'object') return;
    if (m.t === 'av') { p.mic = !!m.mic; p.cam = !!m.cam; return this.on.change(); } this.on.msg(p, m);
  };
  P.sendTo = function (p, m) { if (p.ctl && p.ctl.readyState === 'open') p.ctl.send(JSON.stringify(m)); else if (p.met) this.sig(p, { m }); };
  P.send = function (m) { this.peers.forEach(p => this.sendTo(p, m)); };
  P.sendPos = function (a) {
    let s = ''; const now = performance.now();
    this.peers.forEach(p => { if (p.pos && p.pos.readyState === 'open') { if (p.pos.bufferedAmount < 20000) p.pos.send(s || (s = JSON.stringify(a))); } else if (p.met && now - (p.slow || 0) > 220) { p.slow = now; this.sig(p, { m: a }); } });
  };
  /* Who is talking right now? */
  P.levels = function () { this.peers.forEach(p => { let l = 0; if (p.pc && p.mic) p.pc.getReceivers().forEach(r => { if (r.track && r.track.kind === 'audio' && r.getSynchronizationSources) r.getSynchronizationSources().forEach(q => { l = Math.max(l, q.audioLevel || 0); }); }); p.talk = Math.max(l > 0.02 ? 1 : 0, p.talk - 0.12); }); };

  window.SkiNetz = { Room, COLORS, cleanName, cleanRoom };
})();
