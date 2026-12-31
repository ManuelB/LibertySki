/* Visitor statistics with Google Analytics 4 and, encrypted, for the owner's Crypto Manager (nostr.js). Only on the public website, and only after a grown-up has agreed.
   Before that there is no request to Google or to a relay and no cookie, and the website keeps the game closed (class gate, see index.html). Anywhere else, the game runs without this file and without the question.
   Deliberately without ?. and ??, as in pose.js, so older TVs can parse the file. */
(function () {
  'use strict';
  const ID = 'G-7F5T2ZYSE0';      // GA4 measurement ID. The property is shared with other pages on this host, reports tell them apart by the title 'Liberty Ski'. Empty = everything in this file is off
  const HOST = 'manuelb.github.io', KEY = 'ski-stats', PATH = location.pathname.replace(/[^/]*$/, '');
  /* Tests set window.SkiStatsTest = 'G-…' before this file loads and may then run on any address. No link and no stored value can do that. */
  const test = window.SkiStatsTest, id = test || ID; if (!/^G-[A-Z0-9]+$/.test(id) || !test && location.hostname !== HOST) return;

  /* Nothing but these events and fields can go out. A nickname, a room name or other free text does not pass the checks. */
  const oneOf = a => v => a.indexOf(v) >= 0, upTo = n => v => Number.isInteger(v) && v >= 0 && v <= n, yesNo = v => typeof v === 'boolean', trail = v => SkiGame.world.routes.some(r => r.id === v), made = k => v => SkiGear[k].some(q => q.name === v);
  const level = oneOf(['easy', 'sport']), control = oneOf(['camera', 'touch', 'keyboard']), seconds = upTo(36000), percent = upTo(100);
  const EVENTS = {
    loaded: { seconds, quality: oneOf(['low', 'high']) },
    screen: { name: oneOf(['start', 'players', 'level', 'net', 'room', 'ready', 'gear', 'trail', 'result', 'board']) },
    camera: { ok: yesNo, reason: oneOf(['not_allowed', 'not_found', 'in_use', 'other']) },
    body_check: { seconds, skipped: yesNo },
    gear: { helmet: made('HELMETS'), jacket: made('JACKETS'), ski: made('SKIS') },
    trail_view: { trail },
    game_start: { mode: oneOf(['one_player', 'two_players', 'network']), control, trail, level, players: upTo(5) },
    run_abort: { reason: oneOf(['left', 'time_up']), trail, level, seconds, percent },
    run_finish: { trail, level, points: upTo(1000), squats: upTo(2000), seconds: upTo(1200), jumps: upTo(2000), gates: upTo(500), gates_total: upTo(500), top_speed: upTo(200), control, fps: upTo(500) },
    leaderboard_open: { trail }, leaderboard_submit: { trail, ok: yesNo }, leaderboard_name: {}, leaderboard_remove: {}, leaderboard_join: {},
    room_open: { room: oneOf(['open', 'private']), players: upTo(5) }, room_join: { room: oneOf(['open', 'private']), players: upTo(5) }, room_failed: { reason: oneOf(['code', 'full', 'busy', 'empty', 'relay', 'other']) },
    sound: { on: yesNo }
  };
  /* Google only gets these */
  const GOOGLE = { game_start: ['mode', 'control'], run_finish: ['trail', 'level', 'points', 'squats', 'seconds'], room_open: [], room_join: [] };

  /* Google's script lives in an empty, invisible frame. By default it reports address, clicks, forms and scrolling of its page on its own.
     In a normal page it would send the room code from an invitation link (#room=…) that way, as the target of the form. In the frame there is nothing to find:
     it gets the bare address of the game and only the origin of the page we came from. */
  let frame = null, win = null, gtag = null;
  function start() {
    if (frame) return; frame = document.createElement('iframe'); frame.hidden = true; document.body.appendChild(frame); win = frame.contentWindow; const d = win.document, home = location.origin + PATH, NO = 'denied';
    d.open(); d.write('<!DOCTYPE html><title>Liberty Ski</title>'); d.close(); win.history.replaceState(null, '', home);
    let from = (/^(https?|android-app):\/\/[^/?#]+/.exec(document.referrer) || [''])[0]; from = from && from !== location.origin ? from + '/' : ''; Object.defineProperty(d, 'referrer', { value: from });
    if (win.location.href !== home || d.referrer !== from) return stop();
    const q = win.dataLayer = []; gtag = win.gtag = function () { q.push(arguments); };
    gtag('consent', 'default', { ad_storage: NO, ad_user_data: NO, ad_personalization: NO, analytics_storage: NO }); gtag('consent', 'update', { analytics_storage: 'granted' });
    gtag('js', new Date()); gtag('config', id, {
      allow_google_signals: false, allow_ad_personalization_signals: false, page_location: home, page_title: 'Liberty Ski', page_referrer: from,
      cookie_prefix: 'ski', cookie_domain: 'none', cookie_path: PATH, cookie_expires: 180 * 86400, cookie_update: false, cookie_flags: 'SameSite=Strict;Secure'
    });
    const s = d.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + id; d.head.appendChild(s);
  }
  function stop() {
    if (win) win['ga-disable-' + id] = true; if (frame) frame.remove(); frame = win = gtag = null;
    document.cookie.split(';').forEach(c => { const n = c.split('=')[0].trim(); if (/^ski_ga/.test(n)) document.cookie = n + '=; Max-Age=0; path=' + PATH; });
  }
  /* The owner's Crypto Manager gets all events above. Its code is loaded after the yes; what happens in the meantime waits here.
     It makes a key pair for the player, which signs the statistics and the entries on the leaderboard (board.js). A new no withdraws the entries first, because that takes the key. */
  let tracker = null, early = []; const N = window.SkiNostr;
  function deposit(on, fresh) {
    if (!N) return; if (!on) early = []; const withdrawn = SkiBoard.agree(on, fresh);
    if (!on && !fresh && !tracker) { try { ['player', 'ref', 'outbox'].forEach(k => localStorage.removeItem('cm:' + N.app + ':' + k)); } catch (e) { } return; }
    (on ? Promise.resolve() : withdrawn).then(() => N.load()).then(M => {
      tracker = tracker || M.createTracker({ app: N.app, adminKey: N.adminKey }); tracker.consent(said === true); if (said !== true) return;
      const q = early, st = window.SkiGame && SkiGame.state; early = []; if (q.length) q.forEach(e => hand(e[0], e[1])); else if (EVENTS.screen.name(st)) hand('screen', { name: st });      // the yes came on a screen that was already open
    }).catch(e => console.warn(e));
  }
  function hand(name, o) {
    if (!tracker) { if (early.length < 40) early.push([name, o]); return; }
    tracker.track(name, o); if (name === 'run_finish') tracker.score({ board: o.trail, points: o.points, seconds: o.seconds });
  }
  window.SkiStats = { send(name, data) {
    try { const E = EVENTS[name], o = {}; if (!E) return; for (const k in E) if (data[k] !== undefined && E[k](data[k])) o[k] = data[k];
      if (N && said === true) hand(name, o);
      const F = GOOGLE[name]; if (!gtag || !F || F.some(k => o[k] === undefined)) return;
      const g = {}; F.forEach(k => { g[k] = o[k]; }); if (g.seconds) g.engagement_time_msec = g.seconds * 1000;      // Google cannot measure this itself in the frame
      gtag('event', name, g); } catch (e) { console.warn(e); }
  } };

  /* The question that comes before the game. said: true, false or null = not answered yet.
     Version 1 of the question only named Google, version 2 fewer details for the owner, version 3 no leaderboard. A yes to them still holds for Google, but the question has to be asked again for the rest. */
  const V = 4;
  const $ = i => document.getElementById(i), read = () => { let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) { } google = !!v && v.ok === true; said = !v || typeof v.ok !== 'boolean' || (v.ok && v.v !== V) ? null : v.ok; };
  let said = null, google = false; read();
  /* change: someone has agreed and wants to look at it again */
  function show(change) {
    const must = said !== true; document.querySelector('.start').classList.add('stats'); $('stat').textContent = 'Statistics: on';
    document.body.classList.toggle('gate', must || change); $('askyes').textContent = must ? 'Agree and play' : 'Keep on'; $('askno').hidden = must;
    $('asknote').textContent = must ? 'Without your agreement, the game cannot be played on this website. You can run it yourself without statistics, see "Details".' : 'You have agreed. If you turn this off, your runs are taken off the leaderboard, the IDs and keys in this browser are deleted, and the game closes.';
    if (must || change) $('askyes').focus(); else { const b = Array.from(document.querySelectorAll('.scr input, .scr button')).filter(q => q.offsetParent)[0]; if (b) b.focus(); }      // the keyboard is back on the game
  }
  function apply(fresh) { try { if (google) start(); else stop(); deposit(said === true, fresh); } catch (e) { console.warn(e); } show(false); }
  function answer(ok) {
    said = google = ok; try { localStorage.setItem(KEY, JSON.stringify({ ok, v: V, at: new Date().toISOString().slice(0, 10) })); } catch (e) { }
    apply(true);
  }
  $('askyes').onclick = () => { if (said) show(false); else answer(true); }; $('askno').onclick = () => answer(false); $('stat').onclick = () => show(true);
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) { read(); apply(); } });      // answered in another tab
  apply();
})();
