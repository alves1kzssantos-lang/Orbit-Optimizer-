/* =========================================================
   native.js — acesso ao Android (OrbitBridge.kt)
   No APK existe window.OrbitNative. Fora dele (navegador/PC),
   só o que o navegador expõe é lido; o resto fica null e a
   interface mostra "—". Nenhum valor é inventado.
   ========================================================= */

var Native = (function () {
  var bridge = (typeof window.OrbitNative !== 'undefined') ? window.OrbitNative : null;
  var webBattery = null;
  if (!bridge && navigator.getBattery) {
    navigator.getBattery().then(function (b) {
      webBattery = b;
    }).catch(function () {});
  }

  function call(name) {
    if (!bridge || typeof bridge[name] !== 'function') return null;
    try {
      // chamada direta (sem .apply) — é o jeito garantido em objetos injetados pelo WebView
      var raw = arguments.length > 2 ? bridge[name](arguments[1], arguments[2])
        : arguments.length > 1 ? bridge[name](arguments[1]) : bridge[name]();
      if (typeof raw !== 'string') return raw;
      var obj = JSON.parse(raw);
      return obj && obj.error ? null : obj;
    } catch (e) { return null; }
  }

  /** Leituras que o navegador consegue fazer sozinho (versão PC/preview). */
  var web = {
    device: function () {
      return {
        model: navigator.platform || 'Navegador', manufacturer: '', android: null,
        cores: navigator.hardwareConcurrency || null
      };
    },
    cpu: function () { return navigator.hardwareConcurrency ? { cores: navigator.hardwareConcurrency, perCore: [] } : null; },
    battery: function () {
      if (!webBattery) return null;
      return { level: Math.round(webBattery.level * 100), status: webBattery.charging ? 2 : 3 };
    },
    display: function () {
      return { width: Math.round(screen.width * devicePixelRatio), height: Math.round(screen.height * devicePixelRatio), density: devicePixelRatio, refreshHz: null };
    }
  };

  return {
    isNative: !!bridge,
    /** Lê um bloco de dados. Ex.: Native.get('memory') → {total, avail, …} ou null */
    get: function (name) {
      if (bridge) return call(name);
      return web[name] ? web[name]() : null;
    },
    /** Executa uma ação. Devolve o resultado ou null se não estiver disponível. */
    act: function (name) {
      if (!bridge) return null;
      return call.apply(null, arguments);
    },
    openSettings: function (key) { return bridge ? !!call('openSettings', key) : false; }
  };
})();
