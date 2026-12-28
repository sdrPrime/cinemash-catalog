/* Poki SDK v2 Bridge for CINEMASH — safe offline/adblock fallback, state-tracked lifecycle, audio/timer pause during ads */
(function () {
  'use strict';

  var _sdk = null;
  var _sdkReady = false;
  var _initDone = false;
  var _loadingFinished = false;
  var _playing = false;
  var _inAd = false;
  var _pendingLoadFinish = false;

  function hasSdk() {
    return typeof window.PokiSDK !== 'undefined' && window.PokiSDK && typeof window.PokiSDK.init === 'function';
  }

  function safeCall(fn) {
    try { return fn(); } catch (e) { return undefined; }
  }

  function finishLoadingNow() {
    if (_loadingFinished) return;
    _loadingFinished = true;
    if (_sdk && typeof _sdk.gameLoadingFinished === 'function') {
      safeCall(function () { _sdk.gameLoadingFinished(); });
    }
  }

  var _initPromise = (function () {
    if (!hasSdk()) {
      _initDone = true;
      _sdkReady = false;
      return Promise.resolve(false);
    }
    _sdk = window.PokiSDK;
    return Promise.resolve()
      .then(function () { return _sdk.init(); })
      .then(function () {
        _initDone = true;
        _sdkReady = true;
        if (_pendingLoadFinish) finishLoadingNow();
        return true;
      })
      .catch(function () {
        // Adblock or network error — Poki requires the game to stay playable
        _initDone = true;
        _sdkReady = false;
        if (_pendingLoadFinish) finishLoadingNow();
        return false;
      });
  })();

  // Safety fallback: if PokiSDK.init() hangs offline, never block loadingFinished indefinitely
  setTimeout(function () {
    if (!_initDone) {
      _initDone = true;
      if (_pendingLoadFinish) finishLoadingNow();
    }
  }, 2500);

  function syncGameplay(active) {
    var next = !!active;
    if (_inAd) return;
    if (next === _playing) return;
    _playing = next;
    if (!_sdk) return;
    if (next) {
      if (typeof _sdk.gameplayStart === 'function') {
        safeCall(function () { _sdk.gameplayStart(); });
      }
    } else {
      if (typeof _sdk.gameplayStop === 'function') {
        safeCall(function () { _sdk.gameplayStop(); });
      }
    }
  }

  function runBreak(kind, onDone, opts) {
    opts = opts || {};
    var done = false;
    function complete(result) {
      if (done) return;
      done = true;
      _inAd = false;
      if (typeof opts.onResume === 'function') safeCall(opts.onResume);
      if (typeof onDone === 'function') safeCall(function () { onDone(result); });
    }

    // Ensure gameplayStop fires before any ad break
    if (_playing) syncGameplay(false);

    if (!_sdk || !_sdkReady || typeof _sdk[kind] !== 'function') {
      complete(kind === 'rewardedBreak' ? false : undefined);
      return;
    }

    _inAd = true;
    if (typeof opts.onPause === 'function') safeCall(opts.onPause);

    try {
      var p = _sdk[kind](function () {
        // Callback when ad actually starts
        if (typeof opts.onPause === 'function') safeCall(opts.onPause);
      });
      if (p && typeof p.then === 'function') {
        p.then(
          function (res) { complete(kind === 'rewardedBreak' ? !!res : undefined); },
          function () { complete(kind === 'rewardedBreak' ? false : undefined); }
        );
      } else {
        complete(kind === 'rewardedBreak' ? !!p : undefined);
      }
    } catch (e) {
      complete(kind === 'rewardedBreak' ? false : undefined);
    }
  }

  // Poki HTML5 requirement: prevent browser page scroll on Space & Arrow keys (except inside inputs)
  window.addEventListener('keydown', function (ev) {
    var t = ev.target;
    var tag = t && t.tagName ? t.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight' || ev.key === ' ') {
      ev.preventDefault();
    }
  }, { passive: false });

  // Prevent wheel scroll jump on parent Poki page while allowing scrollable inner modals
  window.addEventListener('wheel', function (ev) {
    var el = ev.target;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.scrollHeight > el.clientHeight + 2) {
        var style = window.getComputedStyle ? window.getComputedStyle(el) : null;
        var oy = style ? style.overflowY : '';
        if (oy === 'auto' || oy === 'scroll') return;
      }
      el = el.parentElement;
    }
    ev.preventDefault();
  }, { passive: false });

  // Disable right-click context menu on game surface (keep enabled for text inputs)
  window.addEventListener('contextmenu', function (ev) {
    var t = ev.target;
    var tag = t && t.tagName ? t.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    ev.preventDefault();
  });

  window.PokiBridge = {
    ready: _initPromise,
    isAvailable: function () { return !!(_sdk && _sdkReady); },
    isInAd: function () { return _inAd; },
    isPlaying: function () { return _playing; },
    loadingFinished: function () {
      if (_initDone) finishLoadingNow();
      else _pendingLoadFinish = true;
    },
    syncGameplay: syncGameplay,
    commercialBreak: function (onDone, opts) { runBreak('commercialBreak', onDone, opts); },
    rewardedBreak: function (onResult, opts) { runBreak('rewardedBreak', onResult, opts); }
  };
})();
