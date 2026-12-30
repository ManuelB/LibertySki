/* Visitor statistics with Google Analytics 4. Only on the public website, and only after a grown-up has said yes on the start screen.
   Without a yes there is no request to Google and no cookie. Without this file, or if a blocker stops it, the game runs just the same.
   Deliberately without ?. and ??, as in pose.js, so older TVs can parse the file. */
(function () {
  'use strict';
  const ID = 'G-7F5T2ZYSE0';      // GA4 measurement ID. The property is shared with other pages on this host, reports tell them apart by the title 'Liberty Ski'. Empty = everything in this file is off
  const HOST = 'manuelb.github.io', KEY = 'ski-stats', PATH = location.pathname.replace(/[^/]*$/, '');
  /* Tests set window.SkiStatsTest = 'G-…' before this file loads and may then run on any address. No link and no stored value can do that. */
  const test = window.SkiStatsTest, id = test || ID; if (!/^G-[A-Z0-9]+$/.test(id) || !test && location.hostname !== HOST) return;

  /* Nothing but these events and fields can go out. A nickname, a room code or other free text does not pass the checks. */
  const oneOf = a => v => a.indexOf(v) >= 0, upTo = n => v => Number.isInteger(v) && v >= 0 && v <= n;
  const EVENTS = {
    game_start: { mode: oneOf(['one_player', 'two_players', 'network']), control: oneOf(['camera', 'touch', 'keyboard']) },
    run_finish: { trail: v => SkiGame.world.routes.some(r => r.id === v), level: oneOf(['easy', 'sport']), points: upTo(1000), squats: upTo(2000), seconds: upTo(1200) },
    room_open: {}, room_join: {}
  };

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
  window.SkiStats = { send(name, data) {
    try { const E = EVENTS[name], o = {}; if (!gtag || !E) return; for (const k in E) { if (!E[k](data[k])) return; o[k] = data[k]; }
      if (o.seconds) o.engagement_time_msec = o.seconds * 1000;      // Google cannot measure this itself in the frame
      gtag('event', name, o); } catch (e) { console.warn(e); }
  } };

  /* The question on the start screen. said: true, false or null = not answered yet */
  const $ = i => document.getElementById(i), read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v.ok === 'boolean' ? v.ok : null; } catch (e) { return null; } };
  let said = read();
  /* open: someone wants to change the answer, or a small screen only had room for the button */
  function show(open) { const c = document.querySelector('.start').classList; c.add('stats'); c.toggle('asking', open || said === null); c.toggle('open', open); $('stat').textContent = said === null ? 'Grown-ups: statistics?' : 'Statistics: ' + (said ? 'on' : 'off'); }
  function apply() { try { if (said) start(); else stop(); } catch (e) { console.warn(e); } show(false); }
  function answer(ok) {
    said = ok; try { localStorage.setItem(KEY, JSON.stringify({ ok, at: new Date().toISOString().slice(0, 10) })); } catch (e) { }
    apply(); const b = Array.from(document.querySelectorAll('.start button')).filter(q => q.offsetParent)[0]; if (b) b.focus();      // the keyboard is back on the game
  }
  $('askyes').onclick = () => answer(true); $('askno').onclick = () => answer(false); $('stat').onclick = () => { show(true); $('askno').focus(); };
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) { said = read(); apply(); } });      // answered in another tab
  apply();
})();
