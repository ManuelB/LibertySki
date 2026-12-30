/* Connection to Crypto Manager (https://github.com/ManuelB/crypto-manager): the statistics in analytics.js and the public leaderboard in board.js.
   Both travel through public Nostr relays, there is no server. Only on the public website, never with start.py or in copies of this repository.
   lib/crypto-manager.js is only loaded when one of the two needs it. Old TVs cannot parse it; then the game runs without both. */
(function () {
  'use strict';
  if (location.hostname !== 'manuelb.github.io') return;
  let loading = null;
  window.SkiNostr = {
    app: 'liberty-ski',
    adminKey: 'npub1v9jg42gjfgvdn5gczftl96xe6a4dz0mz3gdassmqud0phkku60nsdz7zqz',      // public key of the owner: only the matching private key opens the statistics
    load() {
      if (!loading) loading = new Promise((ok, no) => {
        const s = document.createElement('script'), fail = e => { loading = null; s.remove(); no(new Error(e)); };
        s.src = 'lib/crypto-manager.js'; s.onload = () => window.CryptoManager ? ok(window.CryptoManager) : fail('this browser is too old'); s.onerror = () => fail('not loaded'); document.head.appendChild(s);
      });
      return loading;
    }
  };
})();
