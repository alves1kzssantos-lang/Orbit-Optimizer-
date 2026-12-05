/* =========================================================
   monitor.js — tela Monitor (MonitorService.kt)
   Liga o painel flutuante, mostra os mesmos números ao vivo,
   escolhe o que aparece, mira, histórico 24 h e sessões.
   ========================================================= */

var MON_SHOW = [['fps', 'FPS'], ['hz', 'Hz da tela'], ['ram', 'RAM'], ['cpu', 'CPU (clock)'], ['temp', 'Temperatura'], ['bat', 'Bateria'], ['ping', 'Ping'], ['net', 'Rede ↓']];

var Mon = (function () {
  var cfg = {}, live = null, range = 24, inited = false;

  function state() { return Native.hasPro ? (Native.get('monitorState') || {}) : {}; }

  function save(part) {
    for (var k in part) cfg[k] = part[k];
    Native.act('setMonitorConfig', JSON.stringify(part));
  }

  function pillHtml(s) {
    var on = function (k) { return cfg[k] !== false && (k !== 'net' || cfg.net); };
    var c = function (v, ok, warn) { return v == null ? 'off' : (v < ok ? 'ok' : (v < warn ? 'warn' : 'bad')); };
    var parts = [];
    if (on('fps')) parts.push(s.fps != null ? '<i>FPS</i><b class="' + (s.fps >= 50 ? 'ok' : s.fps >= 30 ? 'warn' : 'bad') + '">' + Math.round(s.fps) + '</b>' : '<i>FPS</i><b class="off">off</b>');
    if (on('hz') && s.hz) parts.push('<b>' + Math.round(s.hz) + 'Hz</b>');
    if (on('ram') && s.ram != null) parts.push('<i>RAM</i><b class="' + c(s.ram, 75, 88) + '">' + s.ram + '%</b>');
    if (on('cpu')) parts.push('<i>CPU</i><b class="' + c(s.cpuLoad, 70, 90) + '">' + (s.cpuMhz ? fmtNum(s.cpuMhz / 1000, 1) + 'G' : '—') + '</b>');
    if (on('temp')) { var t = s.cpuT != null ? s.cpuT : s.batT; parts.push('<i>' + (s.cpuT != null ? 'CPU' : 'BAT') + '</i><b class="' + (t == null ? 'off' : (s.cpuT != null ? c(t, 65, 80) : c(t, 38, 42))) + '">' + (t != null ? Math.round(t) + '°' : '—') + '</b>'); }
    if (on('bat') && s.bat != null) parts.push('<i>' + (s.charging ? '⚡' : 'BAT') + '</i><b>' + s.bat + '%</b>');
    if (on('ping')) parts.push('<i>PING</i><b class="' + c(s.ping, 60, 120) + '">' + (s.ping != null ? s.ping + 'ms' : '—') + '</b>');
    if (on('net') && s.down != null) parts.push('<i>↓</i><b>' + fmtBytes(s.down) + '/s</b>');
    return '<span class="pdotg"></span>' + parts.map(function (p) { return '<span>' + p + '</span>'; }).join('');
  }

  function tiles(s) {
    function tile(lbl, val, sub, cls) { return '<div class="mtile"><span>' + lbl + '</span><b class="' + (cls || '') + '">' + val + '</b><em>' + (sub || '') + '</em></div>'; }
    var t = s.cpuT != null ? s.cpuT : s.batT;
    return tile('FPS', s.fps != null ? Math.round(s.fps) : '—', s.fps != null ? 'atualizações da tela/s' : 'ligue "Medir FPS"', s.fps == null ? 'off' : (s.fps >= 50 ? 'ok' : s.fps >= 30 ? 'warn' : 'bad')) +
      tile('Tela', s.hz ? Math.round(s.hz) + ' Hz' : '—', 'taxa atual') +
      tile('RAM', s.ram != null ? s.ram + '%' : '—', s.ramUsed ? fmtBytes(s.ramUsed) + ' de ' + fmtBytes(s.ramTotal) : '') +
      tile('CPU', s.cpuMhz ? fmtNum(s.cpuMhz / 1000, 2) + ' GHz' : '—', s.cpuLoad != null ? 'carga pelo clock ' + s.cpuLoad + '%' : 'clock bloqueado') +
      tile('Temperatura', t != null ? fmtNum(t, 1) + ' °C' : '—', s.cpuT != null ? 'CPU' : 'bateria') +
      tile('Bateria', s.bat != null ? s.bat + '%' : '—', (s.charging ? 'carregando' : 'na bateria') + (s.powerW ? ' · ' + fmtNum(s.powerW, 1) + ' W' : '')) +
      tile('Ping', s.ping != null ? s.ping + ' ms' : '—', 'conexão até 1.1.1.1') +
      tile('Rede', s.down != null ? fmtBytes(s.down) + '/s' : '—', s.up != null ? '↑ ' + fmtBytes(s.up) + '/s' : '');
  }

  function renderLive() {
    var st = state(), s = st.snap || {};
    var running = !!st.running;
    $('mnState').textContent = running ? (st.fpsOn ? 'ligado · FPS medindo' : 'ligado') : 'desligado';
    $('mnState').classList.toggle('live', running);
    $('mnToggle').textContent = running ? 'Desligar monitor' : 'Ligar monitor';
    $('mnFps').textContent = st.fpsOn ? 'Parar FPS' : 'Medir FPS';
    if (!running) {
      // monitor desligado: mostra as leituras da própria tela
      var m = Native.get('memory'), b = Native.get('battery'), d = Native.get('display');
      s = { ram: m ? Math.round((m.total - m.avail) / m.total * 100) : null, ramUsed: m ? m.total - m.avail : null, ramTotal: m ? m.total : null, batT: b ? b.tempC : null, bat: b ? b.level : null, charging: b && b.status === 2, hz: d ? d.refreshHz : null };
    }
    $('mnPill').innerHTML = pillHtml(s);
    $('mnLive').innerHTML = tiles(s);
    var sess = s.session;
    $('mnNote').innerHTML = sess ? 'Jogando <b>' + esc(sess.label) + '</b> há ' + fmtDuration(sess.dur) + (sess.fpsAvg ? ' · média ' + Math.round(sess.fpsAvg) + ' FPS' : '') + ' · ' + sess.drops + ' quedas'
      : (s.fgLabel ? 'Em primeiro plano: ' + esc(s.fgLabel) + (s.game ? ' (jogo)' : '') : '');
    if (st.error) $('mnErr').textContent = 'Aviso do sistema: ' + st.error; else $('mnErr').textContent = '';
  }

  function renderPerms() {
    if (!Native.hasPro) { $('mnPerms').innerHTML = note('O monitor fora do app funciona no APK.'); return; }
    Perms.load();
    $('mnPerms').innerHTML = Perms.rows(['overlay', 'notif', 'usage', 'battOpt']);
  }

  function renderCfg() {
    cfg = Native.hasPro ? (Native.get('monitorConfig') || {}) : {};
    $('mnShow').innerHTML = '<div class="chkgrid">' + MON_SHOW.map(function (k) {
      var on = cfg[k[0]] !== false && (k[0] !== 'net' || cfg.net);
      return '<label class="chk"><input type="checkbox" data-mshow="' + k[0] + '"' + (on ? ' checked' : '') + '><i></i>' + k[1] + '</label>';
    }).join('') + '</div>' +
      '<div class="lbl">Tamanho</div><div class="seg" data-mseg="size">' + ['Pequeno', 'Médio', 'Grande'].map(function (t, i) { return '<button data-v="' + i + '" class="' + ((cfg.size == null ? 1 : cfg.size) === i ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div>' +
      '<div class="lbl">Transparência</div><input type="range" class="slider" id="mnAlpha" min="40" max="100" value="' + Math.round((cfg.alpha || 0.95) * 100) + '">' +
      swHtml('onlyGames', !!cfg.onlyGames, 'Só aparecer nos jogos', 'Precisa do Acesso ao uso', 'data-scope="local"') +
      swHtml('lock', !!cfg.lock, 'Travar posição', 'O painel não sai do lugar ao tocar', 'data-scope="local"') +
      swHtml('keepOn', !!cfg.keepOn, 'Tela sempre ligada', 'Enquanto o painel estiver visível', 'data-scope="local"') +
      swHtml('autoBoost', !!cfg.autoBoost, 'Auto game boost', Perms.cur.limited ? 'Android 14+: o sistema não deixa fechar apps — use o Boost profundo' : 'Encerra apps em 2º plano quando um jogo abre', 'data-scope="local"') +
      swHtml('overlay', cfg.overlay !== false, 'Mostrar o painel', 'Desligado: o monitor só registra sessões e alertas', 'data-scope="local"');
    var styles = ['Cruz', 'Ponto', 'Círculo', 'T'], colors = ['#39e46b', '#ffffff', '#ff4d4d', '#ffd400', '#00e5ff', '#ff4dff'];
    $('mnCross').innerHTML = swHtml('cross', !!cfg.cross, 'Mira no centro da tela', 'O toque passa direto para o jogo', 'data-scope="local"') +
      '<div class="crossprev"><svg viewBox="0 0 100 100" id="mnCrossSvg"></svg></div>' +
      '<div class="lbl">Estilo</div><div class="seg" data-mseg="crossStyle">' + styles.map(function (t, i) { return '<button data-v="' + i + '" class="' + ((cfg.crossStyle || 0) === i ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div>' +
      '<div class="lbl">Cor</div><div class="colors">' + colors.map(function (c) { return '<button data-mcolor="' + c + '" style="background:' + c + '" class="' + ((cfg.crossColor || '#39e46b').toLowerCase() === c ? 'on' : '') + '"></button>'; }).join('') + '</div>' +
      '<div class="lbl">Tamanho</div><input type="range" class="slider" id="mnCSize" min="10" max="90" value="' + (cfg.crossSize || 28) + '">' +
      '<div class="lbl">Ajuste fino da posição</div><div class="nudge"><button data-nudge="0,-4">↑</button><button data-nudge="-4,0">←</button><button data-nudge="0,0">centro</button><button data-nudge="4,0">→</button><button data-nudge="0,4">↓</button></div>';
    drawCross();
  }

  function drawCross() {
    var svg = $('mnCrossSvg'); if (!svg) return;
    var col = cfg.crossColor || '#39e46b', k = cfg.crossStyle || 0, r = 10 + (cfg.crossSize || 28) / 90 * 30, g = r * 0.3, sw = Math.max(2.5, r / 7);
    var L = function (a, b, c, d) { return '<line x1="' + a + '" y1="' + b + '" x2="' + c + '" y2="' + d + '" stroke="#000" stroke-opacity=".6" stroke-width="' + (sw + 2.5) + '" stroke-linecap="round"/><line x1="' + a + '" y1="' + b + '" x2="' + c + '" y2="' + d + '" stroke="' + col + '" stroke-width="' + sw + '" stroke-linecap="round"/>'; };
    var html = '';
    if (k === 1) html = '<circle cx="50" cy="50" r="' + (sw * 1.3 + 1) + '" fill="#000" fill-opacity=".6"/><circle cx="50" cy="50" r="' + sw * 1.3 + '" fill="' + col + '"/>';
    else if (k === 2) html = '<circle cx="50" cy="50" r="' + r * 0.72 + '" fill="none" stroke="' + col + '" stroke-width="' + sw + '"/><circle cx="50" cy="50" r="' + sw * 0.9 + '" fill="' + col + '"/>';
    else if (k === 3) html = L(50 - r, 50, 50 - g, 50) + L(50 + g, 50, 50 + r, 50) + L(50, 50 + g, 50, 50 + r);
    else html = L(50 - r, 50, 50 - g, 50) + L(50 + g, 50, 50 + r, 50) + L(50, 50 - r, 50, 50 - g) + L(50, 50 + g, 50, 50 + r);
    svg.innerHTML = html;
  }

  function renderHistory() {
    var h = Native.hasPro ? (Native.get('history', range) || []) : [];
    lineChart($('mnChart'), [
      { name: 'Bateria °C', color: '#39e46b', v: h.map(function (r) { return [r[0], r[2]]; }) },
      { name: 'CPU °C', color: '#ff9b5e', v: h.map(function (r) { return [r[0], r[6]]; }) }
    ], { h: 180, xFmt: range > 24 ? dayHour : hhmm, yFmt: function (v) { return fmtNum(v) + '°'; }, empty: 'Sem amostras ainda. O histórico grava a cada 15 min (tela Automação) e a cada 5 min com o monitor ligado.' });
    lineChart($('mnChartRam'), [
      { name: 'RAM %', color: '#a9c1ff', v: h.map(function (r) { return [r[0], r[1]]; }) },
      { name: 'Bateria %', color: '#f3c66b', v: h.map(function (r) { return [r[0], r[3]]; }) }
    ], { h: 150, yMin: 0, yMax: 100, xFmt: range > 24 ? dayHour : hhmm, yFmt: function (v) { return Math.round(v) + '%'; }, empty: ' ' });
  }

  function renderSessions() {
    var s = Native.hasPro ? (Native.get('sessions') || []) : [];
    $('mnSessions').innerHTML = s.length ? '<div class="sesslist">' + s.slice().reverse().slice(0, 12).map(function (x) {
      return '<div class="sess"><div class="sn"><b>' + esc(x.label) + '</b><span>' + dayHour(x.start) + ' · ' + fmtDuration(x.dur) + '</span></div>' +
        '<div class="sv">' + (x.fpsAvg != null ? '<b>' + Math.round(x.fpsAvg) + '</b><span>FPS médio</span>' : '<b>—</b><span>FPS off</span>') + '</div>' +
        '<div class="sv">' + (x.fpsLow != null ? '<b>' + Math.round(x.fpsLow) + '</b><span>1% pior</span>' : '<b>—</b><span>1% pior</span>') + '</div>' +
        '<div class="sv"><b>' + (x.drops || 0) + '</b><span>quedas</span></div>' +
        '<div class="sv"><b>' + (x.tempMax ? fmtNum(x.tempMax, 1) + '°' : '—') + '</b><span>temp. máx</span></div>' +
        '<div class="sv"><b>' + (x.batStart != null && x.batEnd != null ? (x.batStart - x.batEnd) + '%' : '—') + '</b><span>bateria</span></div></div>';
    }).join('') + '</div>' : '<div class="empty">Nenhuma sessão ainda. Com o monitor ligado e o Acesso ao uso liberado, cada jogo aberto por mais de 1 minuto vira uma sessão aqui.</div>';
  }

  function toggle() {
    if (!Native.hasPro) return toast('O monitor funciona no app Android');
    var st = state();
    if (st.running) { Native.act('monitorStop'); setTimeout(renderLive, 600); return; }
    var p = Perms.load();
    if (!p.overlay) { toast('Libere "Sobrepor a outros apps" e volte aqui'); Perms.ask('overlay'); return; }
    if (!p.notif) Native.act('requestPerm', 'notif');
    if (!Native.act('monitorStart')) toast('O Android não deixou ligar agora. Tente de novo.');
    setTimeout(renderLive, 800);
  }

  function fps() {
    if (!Native.hasPro) return toast('Funciona no app Android');
    var st = state();
    if (st.fpsOn) { Native.act('fpsStop'); setTimeout(renderLive, 600); return; }
    if (!Perms.load().overlay) { toast('Libere "Sobrepor a outros apps" primeiro'); Perms.ask('overlay'); return; }
    Native.act('fpsStart');
    toast('Confirme "Iniciar" na tela do Android. O FPS aparece no painel.');
  }

  function init() {
    if (inited) return; inited = true;
    $('mnToggle').onclick = toggle;
    $('mnFps').onclick = fps;
    $('mnClearSess').onclick = function () { Native.act('clearSessions'); renderSessions(); toast('Sessões apagadas'); };
    document.querySelectorAll('#mnRange button').forEach(function (b) {
      b.onclick = function () { range = +b.dataset.h; document.querySelectorAll('#mnRange button').forEach(function (x) { x.classList.toggle('on', x === b); }); renderHistory(); };
    });
    var page = $('p-monitor');
    page.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.mshow) { var o = {}; o[t.dataset.mshow] = t.checked; save(o); renderLive(); }
      else if (t.classList.contains('sw') && t.dataset.scope === 'local') { var o2 = {}; o2[t.dataset.k] = t.checked; save(o2); if (t.dataset.k === 'onlyGames' && t.checked && !Perms.load().usage) Perms.ask('usage'); }
      else if (t.id === 'mnAlpha') save({ alpha: t.value / 100 });
      else if (t.id === 'mnCSize') { save({ crossSize: +t.value }); drawCross(); }
    });
    page.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var seg = b.closest('[data-mseg]');
      if (seg) { var o = {}; o[seg.dataset.mseg] = +b.dataset.v; save(o); seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); drawCross(); return; }
      if (b.dataset.mcolor) { save({ crossColor: b.dataset.mcolor }); document.querySelectorAll('[data-mcolor]').forEach(function (x) { x.classList.toggle('on', x === b); }); drawCross(); return; }
      if (b.dataset.nudge) {
        var d = b.dataset.nudge.split(',').map(Number);
        if (!d[0] && !d[1]) save({ crossX: 0, crossY: 0 }); else save({ crossX: (cfg.crossX || 0) + d[0], crossY: (cfg.crossY || 0) + d[1] });
        toast('Mira: ' + (cfg.crossX || 0) + ', ' + (cfg.crossY || 0) + ' px');
      }
    });
  }

  function enter() {
    init();
    renderPerms(); renderCfg(); renderLive(); renderHistory(); renderSessions();
    clearInterval(live);
    live = setInterval(function () { if (curPage !== 'monitor') { clearInterval(live); return; } renderLive(); }, 1000);
  }

  return { enter: enter, refresh: function () { renderPerms(); renderCfg(); renderLive(); } };
})();
