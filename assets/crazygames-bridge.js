/* CrazyGames SDK v3 bridge for CINEMASH.
   Safe no-op when the SDK is missing, disabled, offline, or outside CrazyGames. */
(function () {
  'use strict';

  var ready = false;
  var disabled = false;
  var playing = false;
  var wantPlaying = false;
  var loadingStarted = false;
  var loadingStopped = false;
  var appReady = false;
  var muted = false;
  var contexts = [];

  function sdk() {
    try {
      return window.CrazyGames && window.CrazyGames.SDK ? window.CrazyGames.SDK : null;
    } catch (e) {
      return null;
    }
  }

  function usable() {
    var s = sdk();
    if (!s || disabled) return null;
    try {
      if (s.environment === 'disabled') {
        disabled = true;
        return null;
      }
    } catch (e) {}
    return s;
  }

  function safe(fn) {
    try { return fn(); } catch (e) { return undefined; }
  }

  function trackContext(ctx) {
    if (ctx && contexts.indexOf(ctx) === -1) contexts.push(ctx);
    if (muted && ctx && ctx.state === 'running') {
      try { ctx.suspend(); } catch (e) {}
    }
  }

  function applyMute(settings) {
    var next = !!(settings && settings.muteAudio);
    muted = next;
    window.__cgMuteAudio = muted;
    contexts.forEach(function (ctx) {
      try {
        if (muted && ctx.state === 'running') ctx.suspend();
        if (!muted && ctx.state === 'suspended') ctx.resume();
      } catch (e) {}
    });
    try { window.dispatchEvent(new CustomEvent('cg:mute', { detail: muted })); } catch (e) {}
  }

  function flushLoading() {
    var s = usable();
    if (!ready || !s || !s.game) return;
    if (!loadingStarted) {
      loadingStarted = true;
      safe(function () { s.game.loadingStart(); });
    }
    if (appReady && !loadingStopped) {
      loadingStopped = true;
      safe(function () { s.game.loadingStop(); });
    }
  }

  function flushGameplay() {
    var s = usable();
    if (!ready || !s || !s.game) return;
    if (wantPlaying === playing) return;
    playing = wantPlaying;
    if (playing) safe(function () { s.game.gameplayStart(); });
    else safe(function () { s.game.gameplayStop(); });
  }

  function boot() {
    var s = sdk();
    if (!s || typeof s.init !== 'function') return;
    Promise.resolve()
      .then(function () { return s.init(); })
      .then(function () {
        if (!usable()) return;
        ready = true;
        flushLoading();
        safe(function () {
          if (s.game && s.game.settings) applyMute(s.game.settings);
          if (s.game && typeof s.game.addSettingsChangeListener === 'function') {
            s.game.addSettingsChangeListener(function (settings) { applyMute(settings); });
          }
        });
        flushGameplay();
      })
      .catch(function () {
        ready = false;
        disabled = true;
      });
  }

  window.CGBridge = {
    loadingStop: function () {
      appReady = true;
      flushLoading();
    },
    syncGameplay: function (active) {
      wantPlaying = !!active;
      flushGameplay();
    },
    happytime: function () {
      var s = usable();
      if (!ready || !s || !s.game || typeof s.game.happytime !== 'function') return;
      safe(function () { s.game.happytime(); });
    },
    isMuted: function () { return muted; },
    trackContext: trackContext
  };

  boot();
})();
