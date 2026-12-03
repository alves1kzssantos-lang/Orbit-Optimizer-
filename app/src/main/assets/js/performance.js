/* =========================================================
   performance.js — Desempenho, Orbit Legacy e Hardware/BIOS
   · Game Boost: ajustes reais do sistema, com Histórico e Restaurar
   · Limpeza de rede: mede antes/depois
   · Temperaturas: bateria, estado térmico e zonas do kernel
   · Orbit Legacy: varredura do que atrapalha o jogo e do que esquenta
   ========================================================= */

/* ---------- Histórico de alterações ---------- */
var History = {
  all: function () { return Store.get('orbit_history', []); },
  save: function (h) { Store.set('orbit_history', h.slice(-20)); },
  add: function (session) { var h = History.all(); h.push(session); History.save(h); },
  update: function (session) { var h = History.all().map(function (s) { return s.id === session.id ? session : s; }); History.save(h); }
};

/* =========================================================
   GAME BOOST — cada passo é independente: se um falhar ou
   faltar permissão, os outros continuam.
   ========================================================= */
var SYS = {
  brightMode: 'screen_brightness_mode',
  timeout: 'screen_off_timeout',
  sounds: 'sound_effects_enabled',
  haptic: 'haptic_feedback_enabled',
  rotation: 'accelerometer_rotation'
};

function sysGet(key) { var r = Native.act('getSys', key); return r && r.value != null ? r.value : null; }

/** Passo que altera uma configuração do sistema e guarda o valor anterior. */
function sysStep(name, key, value, why) {
  return {
    name: name, why: why, perm: 'write',
    apply: function () {
      if (!Native.act('canWriteSettings')) return { status: 'sem permissão' };
      var before = sysGet(key);
      if (before === value) return { status: 'já estava assim' };
      var ok = Native.act('putSys', key, value);
      return ok ? { status: 'aplicado', before: before, key: key, restorable: before != null } : { status: 'falhou' };
    }
  };
}

var GB_STEPS = [
  { name: 'Liberar RAM', why: 'Encerra apps em segundo plano', apply: function (done) {
    doBoost(function (r) {
      done(r ? { status: 'aplicado', detail: fmtBytes(r.freed) + ' liberados', restorable: false, note: 'Apps fechados não reabrem sozinhos' } : { status: 'falhou' });
    });
  }, async: true },
  { name: 'Não perturbe (prioridade)', why: 'Corta notificações durante o jogo', perm: 'dnd', apply: function () {
    if (!Native.act('dndAccess')) return { status: 'sem permissão' };
    var before = Native.act('getDnd');
    if (before === 2) return { status: 'já estava assim' };
    return Native.act('setDnd', 2) ? { status: 'aplicado', before: before, dnd: true, restorable: before >= 1 } : { status: 'falhou' };
  } },
  sysStep('Brilho automático desligado', SYS.brightMode, 0, 'Evita a tela escurecer no meio da partida'),
  sysStep('Tela apaga só após 30 min', SYS.timeout, 1800000, 'Evita apagar em telas de espera'),
  sysStep('Sons de toque desligados', SYS.sounds, 0, 'Menos processamento de áudio a cada toque'),
  sysStep('Vibração ao toque desligada', SYS.haptic, 0, 'Menos vibração e consumo'),
  sysStep('Rotação automática travada', SYS.rotation, 0, 'Evita giros acidentais'),
  { name: 'Limpar cache do Orbit', why: 'Libera espaço temporário', apply: function () {
    var c = Native.act('clearOwnCache');
    return c ? { status: 'aplicado', detail: fmtBytes(c.freed), restorable: false, note: 'Cache apagado não volta (é recriado quando preciso)' } : { status: 'falhou' };
  } }
];

var gbRunning = false;
function runGameBoost() {
  if (gbRunning) return;
  if (!Native.isNative) return toast('O Game Boost funciona no app Android.');
  gbRunning = true;
  var session = { id: 'gb' + Date.now(), at: Date.now(), label: 'Game Boost', items: [] };
  var box = $('gbSteps'), i = 0;
  $('gbBtn').disabled = true; $('gbBtn').textContent = 'Aplicando…';
  box.innerHTML = GB_STEPS.map(function (s, k) { return stepRow(k, s.name, 'aguardando', ''); }).join('');

  function finishStep(k, r) {
    r = r || { status: 'falhou' };
    var s = GB_STEPS[k];
    session.items.push({ name: s.name, status: r.status, key: r.key || null, dnd: !!r.dnd, before: r.before != null ? r.before : null,
      restorable: !!r.restorable, note: r.note || '', detail: r.detail || '', perm: s.perm || null });
    $('gbs' + k).outerHTML = stepRow(k, s.name, r.status, r.detail || (r.status === 'sem permissão' ? 'toque em "Liberar permissões"' : ''));
    next();
  }
  function next() {
    if (i >= GB_STEPS.length) return done();
    var k = i++, s = GB_STEPS[k];
    $('gbs' + k).outerHTML = stepRow(k, s.name, 'aplicando', '');
    // um passo com erro nunca trava os seguintes
    try {
      if (s.async) s.apply(function (r) { finishStep(k, r); });
      else setTimeout(function () { var r; try { r = s.apply(); } catch (e) { r = { status: 'falhou' }; } finishStep(k, r); }, 120);
    } catch (e) { finishStep(k, { status: 'falhou' }); }
  }
  function done() {
    History.add(session);
    var applied = session.items.filter(function (x) { return x.status === 'aplicado'; }).length;
    var noPerm = session.items.some(function (x) { return x.status === 'sem permissão'; });
    $('gbBtn').disabled = false; $('gbBtn').innerHTML = svgIcon('game', 18) + ' Game Boost';
    $('gbMsg').textContent = applied + ' ajuste(s) aplicados.' + (noPerm ? ' Alguns precisam de permissão.' : '') + ' Use "Restaurar" no Histórico para voltar como estava.';
    $('gbPerms').classList.toggle('hidden', !noPerm);
    renderHistory(); gbRunning = false;
  }
  next();
}

var STEP_CLS = { 'aplicado': 'ok', 'já estava assim': 'ok', 'restaurado': 'ok', 'aplicando': '', 'aguardando': '', 'sem permissão': 'warn', 'falhou': 'bad', 'não reversível': 'warn', 'não restaurado': 'bad' };
function stepRow(k, name, status, detail) {
  return '<div class="kv" id="gbs' + k + '"><div class="k">' + esc(name) + (detail ? '<br><span style="font-size:11px;color:var(--mut2)">' + esc(detail) + '</span>' : '') + '</div><div class="v ' + (STEP_CLS[status] || '') + '">' + esc(status) + '</div></div>';
}

/** Restaura uma sessão. O que não pode voltar fica no histórico com aviso. */
function restoreSession(id) {
  var s = History.all().filter(function (x) { return x.id === id; })[0]; if (!s) return;
  var warn = 0;
  s.items.forEach(function (it) {
    if (it.status !== 'aplicado') return;
    if (!it.restorable) { it.status = 'não reversível'; warn++; return; }
    var ok = it.dnd ? Native.act('setDnd', it.before) : Native.act('putSys', it.key, it.before);
    if (ok) it.status = 'restaurado'; else { it.status = 'não restaurado'; it.note = 'O sistema não aceitou voltar o valor. Ajuste manualmente.'; warn++; }
  });
  s.restoredAt = Date.now();
  History.update(s); renderHistory();
  toast(warn ? 'Restaurado, com ' + warn + ' item(ns) que não voltam — veja o Histórico' : 'Tudo restaurado');
}

function renderHistory() {
  var h = History.all().slice().reverse();
  $('histList').innerHTML = h.length ? h.map(function (s) {
    var canRestore = s.items.some(function (it) { return it.status === 'aplicado' && it.restorable; });
    return '<div class="hsess"><div class="hhead"><div style="flex:1"><b>' + esc(s.label) + '</b><span class="muted"> · ' + new Date(s.at).toLocaleString('pt-BR') + (s.restoredAt ? ' · restaurado' : '') + '</span></div>' +
      (canRestore ? '<button class="btng sm" data-restore="' + s.id + '">Restaurar</button>' : '') + '</div>' +
      s.items.map(function (it) {
        return '<div class="kv"><div class="k">' + esc(it.name) + (it.note && it.status !== 'aplicado' ? '<br><span style="font-size:11px;color:var(--warn)">' + esc(it.note) + '</span>' : '') + '</div><div class="v ' + (STEP_CLS[it.status] || '') + '">' + esc(it.status) + '</div></div>';
      }).join('') + '</div>';
  }).join('') : '<div class="empty">Nenhuma alteração ainda.</div>';
}
$('histList').addEventListener('click', function (e) { var b = e.target.closest('[data-restore]'); if (b) restoreSession(b.dataset.restore); });
$('gbBtn').addEventListener('click', runGameBoost);
$('gbPermWrite').addEventListener('click', function () { Native.act('requestWriteSettings'); });
$('gbPermDnd').addEventListener('click', function () { Native.act('requestDndAccess'); });
$('histClear').addEventListener('click', function () { History.save([]); renderHistory(); });

/* =========================================================
   LIMPEZA DE REDE — mede, limpa o que dá, mede de novo
   ========================================================= */
function pingSamples(n, cb) {
  var out = [];
  (function next() {
    if (out.length >= n) return cb(out);
    timeFetch('https://www.google.com/generate_204', { mode: 'no-cors' })
      .then(function (ms) { out.push(ms); setTimeout(next, 200); })
      .catch(function () { cb(out); });
  })();
}
function pingStats(a) {
  if (!a.length) return null;
  var avg = a.reduce(function (x, y) { return x + y; }, 0) / a.length, j = 0;
  for (var i = 1; i < a.length; i++) j += Math.abs(a[i] - a[i - 1]);
  return { avg: avg, jit: a.length > 1 ? j / (a.length - 1) : 0 };
}

var ncRunning = false;
function runNetClean() {
  if (ncRunning) return; ncRunning = true;
  var out = $('ncOut'), lines = [];
  function log(t) { lines.push(t); out.innerHTML = lines.map(function (l) { return '<div>' + l + '</div>'; }).join(''); }
  $('ncBtn').disabled = true;
  log('Medindo ping atual…');
  pingSamples(6, function (a) {
    var before = pingStats(a);
    if (!before) { log('<span style="color:var(--red)">Sem internet agora.</span>'); $('ncBtn').disabled = false; ncRunning = false; return; }
    log('Antes: ' + fmtNum(before.avg) + ' ms · jitter ' + fmtNum(before.jit) + ' ms');
    log('Encerrando apps em segundo plano que podem usar a rede…');
    var after = function () {
      var c = Native.act('clearOwnCache');
      if (c) log('Cache do Orbit limpo: ' + fmtBytes(c.freed));
      var n = Native.get('network');
      if (n) {
        if (n.type === 'wifi' && n.signalDbm != null && n.signalDbm < -70) log('<span style="color:var(--warn)">Wi-Fi fraco (' + n.signalDbm + ' dBm): chegue mais perto do roteador.</span>');
        if (n.privateDns === false) log('<span style="color:var(--warn)">DNS privado desligado: veja o Teste de DNS em Funções › Rede.</span>');
      }
      log('Medindo de novo…');
      setTimeout(function () {
        pingSamples(6, function (b) {
          var aft = pingStats(b);
          if (aft) log('<b style="color:var(--greenl)">Depois: ' + fmtNum(aft.avg) + ' ms · jitter ' + fmtNum(aft.jit) + ' ms</b>');
          log('<span class="muted">Se continuar alto, toque em "Reconectar rede" para religar a conexão.</span>');
          $('ncBtn').disabled = false; ncRunning = false;
        });
      }, 1200);
    };
    if (Native.isNative) doBoost(function () { after(); }); else after();
  });
}
$('ncBtn').addEventListener('click', runNetClean);
$('ncReconnect').addEventListener('click', function () {
  if (Native.isNative) Native.act('openInternetPanel'); else toast('Disponível no app Android');
});

/* =========================================================
   TEMPERATURAS — bateria, sistema e zonas agrupadas
   ========================================================= */
var ZONE_GROUPS = [
  ['CPU', /cpu|tsens|cluster|core|soc|apc|little|big|mid/i],
  ['GPU', /gpu|g3d|mali|adreno/i],
  ['Bateria', /batt|bms|chg|charger/i],
  ['Carcaça', /skin|quiet|xo|board|case|shell|pa_therm|ntc|msm_therm|ap_ntc/i],
  ['Modem', /modem|mdm|wlan|rf|nr|lte/i]
];
function groupZones(zones) {
  var g = {};
  (zones || []).forEach(function (z) {
    var name = 'Outros';
    for (var i = 0; i < ZONE_GROUPS.length; i++) if (ZONE_GROUPS[i][1].test(z.type)) { name = ZONE_GROUPS[i][0]; break; }
    (g[name] = g[name] || []).push(z.c);
  });
  return g;
}
function tempCls(c) { return c >= 45 ? 'bad' : (c >= 38 ? 'warn' : 'ok'); }

function renderTemps() {
  var box = $('tempBox'); if (!box) return;
  var t = Native.get('thermal'), z = Native.get('thermalZones');
  if (!t) { box.innerHTML = '<div class="empty">As temperaturas são lidas no app Android.</div>'; return; }
  var g = groupZones(z && z.zones), html = '';
  html += kv('Bateria', t.batteryC != null ? fmtNum(t.batteryC, 1) + ' °C' : null, tempCls(t.batteryC));
  Object.keys(g).forEach(function (k) {
    var mx = Math.max.apply(null, g[k]);
    html += kv(k + ' (' + g[k].length + ' sensor' + (g[k].length > 1 ? 'es' : '') + ')', fmtNum(mx, 1) + ' °C máx', tempCls(mx));
  });
  html += kv('Estado térmico', t.status != null ? THERM[t.status] : 'não informado', t.status >= 3 ? 'bad' : (t.status >= 1 ? 'warn' : 'ok'));
  html += kv('Previsão em 10 s', t.headroom10s != null ? fmtNum(t.headroom10s * 100) + '% do limite' : 'não informado', t.headroom10s >= 0.9 ? 'bad' : (t.headroom10s >= 0.7 ? 'warn' : 'ok'));
  if (!z || !z.zones || !z.zones.length) html += note('Este aparelho não libera os sensores internos para apps; aparecem só bateria e estado do sistema.');
  box.innerHTML = html;
}

/* =========================================================
   ORBIT LEGACY — varredura geral
   Cada verificação usa uma leitura real. Peso: alta 15, média 8, baixa 3.
   ========================================================= */
var SEV = { alta: ['Alta', 15, 'bad'], media: ['Média', 8, 'warn'], baixa: ['Baixa', 3, ''] };

function legacyChecks() {
  var m = Native.get('memory'), s = Native.get('storage'), b = Native.get('battery'), t = Native.get('thermal'), d = Native.get('display'),
      n = Native.get('network'), dev = Native.get('device'), sec = Native.get('security'), z = Native.get('thermalZones'), c = Native.get('cpu');
  var perms = null; // lido sob demanda (é a leitura mais pesada)
  function P() { return perms || (perms = Native.get('permissions')); }
  var R = [];
  function add(area, sev, title, detail, fix) { R.push({ area: area, sev: sev, title: title, detail: detail, fix: fix || null }); }

  return [
    ['Memória RAM', function () { if (!m) return; var f = m.avail / m.total;
      if (f < 0.2) add('jogo', 'alta', 'Pouca RAM livre (' + fmtNum(f * 100) + '%)', 'O jogo pode travar ou fechar sozinho.', ['Liberar RAM', 'boost']);
      else if (f < 0.3) add('jogo', 'media', 'RAM livre baixa (' + fmtNum(f * 100) + '%)', 'Fechar o que está em segundo plano ajuda.', ['Liberar RAM', 'boost']); }],
    ['Armazenamento', function () { if (!s) return; var f = s.free / s.total;
      if (f < 0.1) add('jogo', 'alta', 'Armazenamento quase cheio (' + fmtNum(f * 100) + '% livre)', 'Abaixo de 10% o Android fica lento para carregar.', ['Abrir armazenamento', 's:storage']);
      else if (f < 0.15) add('jogo', 'media', 'Pouco espaço livre (' + fmtNum(f * 100) + '%)', 'Libere espaço antes de atualizar jogos.', ['Abrir armazenamento', 's:storage']); }],
    ['Economia de energia', function () { if (t && t.powerSave) add('jogo', 'alta', 'Economia de energia ligada', 'Ela limita a CPU e a taxa de tela.', ['Desligar', 's:battery']); }],
    ['Taxa da tela', function () { if (!d || !d.modes || d.modes.length < 2) return; var mx = Math.max.apply(null, d.modes);
      if (d.refreshHz && d.refreshHz < mx - 1) add('jogo', 'media', 'Tela a ' + fmtNum(d.refreshHz) + ' Hz (suporta ' + fmtNum(mx) + ' Hz)', 'Coloque a taxa máxima nas configurações de tela.', ['Abrir tela', 's:display']); }],
    ['Animações', function () { if (d && d.animScale >= 1) add('jogo', 'baixa', 'Animações em ' + fmtNum(d.animScale, 1) + 'x', 'Em 0,5x o aparelho responde mais rápido.', ['Opções do desenvolvedor', 's:dev']); }],
    ['Bateria', function () { if (b && b.level != null && b.level < 20 && b.status !== 2) add('jogo', 'media', 'Bateria em ' + b.level + '%', 'Muitos aparelhos reduzem o desempenho com bateria baixa.'); }],
    ['Wi-Fi e rede', function () { if (!n) return;
      if (n.type === 'wifi' && n.signalDbm != null && n.signalDbm < -70) add('jogo', 'media', 'Wi-Fi fraco (' + n.signalDbm + ' dBm)', 'Causa ping alto e travadas online.', ['Limpar rede', 'netclean']);
      if (n.type === 'cell') add('jogo', 'baixa', 'Usando dados móveis', 'O ping costuma ser maior que no Wi-Fi.');
      if (n.type === 'none') add('jogo', 'alta', 'Sem conexão', 'Jogos online não vão funcionar.', ['Reconectar', 'reconnect']); }],
    ['Tempo ligado', function () { if (dev && dev.uptimeMs > 7 * 86400000) add('jogo', 'baixa', 'Ligado há ' + fmtDuration(dev.uptimeMs), 'Reiniciar limpa processos acumulados.'); }],
    ['Acessibilidade', function () { if (sec && sec.accessibility && sec.accessibility.length) add('jogo', 'media', sec.accessibility.length + ' serviço(s) de acessibilidade ativo(s)', 'Eles rodam o tempo todo e leem a tela: ' + sec.accessibility.join(', '), ['Abrir', 's:accessibility']); }],
    ['Sobreposições', function () { var p = P(); if (p && p.overlay && p.overlay.length > 3) add('jogo', 'baixa', p.overlay.length + ' apps podem desenhar sobre o jogo', 'Bolhas e janelas flutuantes pesam durante a partida.', ['Ver lista', 'i:perm.overlay']); }],
    ['Início automático', function () { var p = P(); if (p && p.boot && p.boot.length > 15) add('jogo', 'baixa', p.boot.length + ' apps iniciam junto com o aparelho', 'Eles ocupam RAM desde o boot.', ['Ver lista', 'i:perm.boot']); }],
    ['Notificações', function () { if (!Native.isNative) return; var f = Native.act('getDnd'); if (f === 1) add('jogo', 'baixa', 'Não perturbe desligado', 'Notificações podem aparecer no meio da partida.', ['Game Boost', 'gameboost']); }],
    ['Brilho automático', function () { if (!Native.isNative) return; var v = sysGet(SYS.brightMode); if (v === 1) add('jogo', 'baixa', 'Brilho automático ligado', 'A tela pode escurecer durante o jogo.', ['Game Boost', 'gameboost']); }],
    ['Temperatura da bateria', function () { if (!b || b.tempC == null) return;
      if (b.tempC >= 40) add('calor', 'alta', 'Bateria a ' + fmtNum(b.tempC, 1) + ' °C', 'Acima de 40 °C o aparelho corta desempenho e a bateria se desgasta.');
      else if (b.tempC >= 37) add('calor', 'media', 'Bateria a ' + fmtNum(b.tempC, 1) + ' °C', 'Está esquentando. Tire a capinha e evite jogar carregando.'); }],
    ['Jogar carregando', function () { if (b && b.status === 2 && b.tempC >= 35) add('calor', 'media', 'Carregando e já a ' + fmtNum(b.tempC, 1) + ' °C', 'Carregar enquanto joga é a maior fonte de calor.'); }],
    ['Estado térmico', function () { if (t && t.status >= 1) add('calor', t.status >= 3 ? 'alta' : 'media', 'Sistema em aquecimento ' + THERM[t.status].toLowerCase(), t.status >= 2 ? 'O próprio Android já está reduzindo o desempenho.' : 'O Android já detectou aquecimento; evite carregar enquanto joga.'); }],
    ['Previsão de aquecimento', function () { if (t && t.headroom10s >= 0.7) add('calor', t.headroom10s >= 0.9 ? 'alta' : 'media', 'Perto do limite térmico (' + fmtNum(t.headroom10s * 100) + '%)', 'Em segundos o aparelho pode começar a reduzir o clock.'); }],
    ['Sensores internos', function () { if (!z || !z.zones) return; var hot = z.zones.filter(function (x) { return x.c >= 50; });
      if (hot.length) add('calor', hot.some(function (x) { return x.c >= 60; }) ? 'alta' : 'media', hot.length + ' sensor(es) acima de 50 °C', hot.slice(0, 4).map(function (x) { return x.type + ' ' + fmtNum(x.c, 0) + '°'; }).join(' · ')); }],
    ['Throttling', function () { if (!c || !c.perCore || !b) return; var cur = 0, max = 0;
      c.perCore.forEach(function (k) { if (k.cur && k.max) { cur += k.cur; max += k.max; } });
      if (max && cur / max < 0.35 && b.tempC >= 38) add('calor', 'media', 'Clock baixo com aparelho quente', 'CPU a ' + fmtNum(cur / max * 100) + '% do máximo: sinal de corte por calor.'); }]
  ].map(function (x) { return [x[0], x[1], R]; });
}

var lgRunning = false;
function runLegacy() {
  if (lgRunning) return;
  if (!Native.isNative) return toast('A varredura funciona no app Android.');
  lgRunning = true;
  var checks = legacyChecks(), R = checks[0][2], i = 0;
  $('lgBtn').disabled = true; $('lgResult').innerHTML = '';
  (function next() {
    if (i >= checks.length) return finish();
    var c = checks[i++];
    $('lgFill').style.width = (i / checks.length * 100) + '%';
    $('lgStep').textContent = 'Verificando ' + c[0].toLowerCase() + '… (' + i + '/' + checks.length + ')';
    try { c[1](); } catch (e) {}
    setTimeout(next, 90);
  })();
  function finish() {
    var pen = R.reduce(function (s, r) { return s + SEV[r.sev][1]; }, 0), cond = Math.max(0, 100 - pen);
    Store.set('orbit_legacy_last', { at: Date.now(), cond: cond, n: R.length });
    $('lgStep').textContent = 'Varredura concluída · ' + checks.length + ' verificações';
    $('lgScore').textContent = cond;
    $('lgSummary').textContent = R.length ? R.length + ' problema(s) encontrado(s)' : 'Nada atrapalhando agora';
    function group(area, title) {
      var list = R.filter(function (r) { return r.area === area; }).sort(function (a, b) { return SEV[b.sev][1] - SEV[a.sev][1]; });
      return '<div class="h2" style="margin-top:14px">' + title + ' <span class="muted">(' + list.length + ')</span></div>' + (list.length ? list.map(function (r, k) {
        return '<div class="lgitem"><span class="pill lg-' + r.sev + '">' + SEV[r.sev][0] + '</span><div style="flex:1;min-width:0"><b>' + esc(r.title) + '</b><div class="muted">' + esc(r.detail) + '</div></div>' +
          (r.fix ? '<button class="btng sm" data-fix="' + esc(r.fix[1]) + '">' + esc(r.fix[0]) + '</button>' : '') + '</div>';
      }).join('') : '<div class="muted" style="padding:8px 2px">Tudo certo aqui.</div>');
    }
    $('lgResult').innerHTML = group('jogo', 'Atrapalhando o jogo') + group('calor', 'Causando aquecimento');
    $('lgBtn').disabled = false; $('lgBtn').innerHTML = svgIcon('scan', 18) + ' Escanear de novo';
    lgRunning = false;
  }
}
$('lgBtn').addEventListener('click', runLegacy);
$('lgResult').addEventListener('click', function (e) {
  var b = e.target.closest('[data-fix]'); if (!b) return;
  var f = b.dataset.fix;
  if (f === 'boost') ACTIONS.boost();
  else if (f === 'netclean') { setPage('perf'); runNetClean(); }
  else if (f === 'reconnect') Native.act('openInternetPanel');
  else if (f === 'gameboost') { setPage('perf'); runGameBoost(); }
  else if (f.indexOf('s:') === 0) Native.openSettings(f.slice(2));
  else if (f.indexOf('i:') === 0) runFunction({ kind: 'i', arg: f.slice(2), id: 'legacy', n: '', tier: 'free' });
});

/* =========================================================
   HARDWARE E BIOS (Pro = Premium ou Ultimate)
   ========================================================= */
function hwUnlocked() { return devUnlocked || planRank(cur.plan) >= planRank('prm'); }
function renderHw() {
  $('hwLock').classList.toggle('hidden', hwUnlocked());
  $('hwBody').classList.toggle('hidden', !hwUnlocked());
}
$('hwPdf').addEventListener('click', function () {
  if (Native.isNative) {
    var r = Native.act('savePdf', 'guia-hardware-bios.pdf');
    toast(r ? 'Guia salvo em ' + r.saved : 'Não foi possível salvar o PDF');
  } else {
    var a = document.createElement('a'); a.href = 'docs/guia-hardware-bios.pdf'; a.download = 'guia-hardware-bios.pdf'; a.click();
  }
});
$('hwBios').addEventListener('click', function () {
  if (Native.isNative) {
    Sheet.open('Reiniciar na BIOS', '<div class="muted" style="line-height:1.6">Celular não tem BIOS: esse botão é para o computador.<br><br>No PC com Windows, abra o Orbit pelo navegador ou baixe o arquivo <b>reiniciar-na-bios.bat</b> e execute como administrador. O computador reinicia direto na BIOS/UEFI.</div>');
    return;
  }
  Sheet.open('Reiniciar na BIOS', '<div class="muted" style="line-height:1.6">O computador vai <b style="color:var(--warn)">reiniciar na hora</b> e abrir a BIOS/UEFI. Salve o que estiver aberto.<br><br>1. Baixe o arquivo abaixo.<br>2. Clique com o botão direito → <b>Executar como administrador</b>.<br><br>Funciona no Windows 8, 10 e 11 com BIOS UEFI. Em PCs antigos (BIOS legado) use a tecla do fabricante do guia.</div>' +
    '<a class="btnp" style="margin-top:14px;text-decoration:none" href="docs/reiniciar-na-bios.bat" download="reiniciar-na-bios.bat">Baixar reiniciar-na-bios.bat</a>');
});
