/* =========================================================
   sheets.js — o que cada função faz quando é aberta
   Info  → janela com dados reais (atualiza sozinha quando faz sentido)
   Teste → ferramenta que roda dentro do app
   Ação  → executa no aparelho e mostra o resultado medido
   ========================================================= */

/* ---------- janela (sheet) ---------- */
var Sheet = (function () {
  var timer = null, onClose = null;
  function open(title, html, opts) {
    close(true);
    opts = opts || {};
    $('shTitle').textContent = title;
    $('shBody').innerHTML = html || '';
    $('sheetov').classList.add('show');
    onClose = opts.onClose || null;
    if (opts.live) {
      opts.live();
      timer = setInterval(opts.live, opts.every || 1500);
    }
  }
  function body(html) { $('shBody').innerHTML = html; }
  function close(silent) {
    clearInterval(timer); timer = null;
    if (onClose) { try { onClose(); } catch (e) {} onClose = null; }
    if (!silent) $('sheetov').classList.remove('show');
  }
  return { open: open, body: body, close: close, isOpen: function () { return $('sheetov').classList.contains('show'); } };
})();

function kv(k, v, cls) {
  return '<div class="kv"><div class="k">' + esc(k) + '</div><div class="v ' + (cls || '') + '">' + (v == null || v === '' ? '—' : esc(v)) + '</div></div>';
}
function note(t) { return '<div class="note">' + esc(t) + '</div>'; }
var ONLY_APP = '<div class="empty">Esta leitura usa o Android e funciona no app instalado (APK).</div>';

/* ---------- textos do Android ---------- */
var BAT_HEALTH = { 1: 'Desconhecida', 2: 'Boa', 3: 'Superaquecida', 4: 'Ruim', 5: 'Sobretensão', 6: 'Falha', 7: 'Fria' };
var BAT_STATUS = { 1: 'Desconhecido', 2: 'Carregando', 3: 'Descarregando', 4: 'Sem carregar', 5: 'Cheia' };
var BAT_PLUG = { 0: 'Na bateria', 1: 'Tomada', 2: 'USB', 4: 'Sem fio', 8: 'Dock' };
var THERM = ['Normal', 'Leve', 'Moderado', 'Alto', 'Severo', 'Crítico', 'Desligamento'];
var NET_T = { wifi: 'Wi-Fi', cell: 'Dados móveis', ethernet: 'Cabo', vpn: 'VPN', other: 'Outra', none: 'Sem conexão' };

/* =========================================================
   LEITURAS (i:)
   ========================================================= */
var INFO = {
  ram: { t: 'Memória RAM', native: true, live: function () {
    var m = Native.get('memory'); if (!m) return Sheet.body(ONLY_APP);
    var used = m.total - m.avail;
    Sheet.body('<div class="bigval">' + fmtNum(used / m.total * 100) + '<small>% em uso</small></div>' +
      kv('Total', fmtBytes(m.total)) + kv('Em uso', fmtBytes(used)) + kv('Livre', fmtBytes(m.avail), 'ok') +
      kv('Limite de pouca memória', fmtBytes(m.threshold)) +
      kv('Estado', m.low ? 'Memória baixa' : 'Normal', m.low ? 'bad' : 'ok') + note('Atualiza a cada 1,5 s.'));
  } },

  meminfo: { t: 'Cache, buffers e swap', native: true, live: function () {
    var m = Native.get('memInfo'); if (!m) return Sheet.body(ONLY_APP);
    if (!m.MemTotal) return Sheet.body('<div class="empty">Este aparelho não permite ler /proc/meminfo.</div>');
    var swapUsed = m.SwapTotal != null && m.SwapFree != null ? m.SwapTotal - m.SwapFree : null;
    Sheet.body(kv('Total', fmtBytes(m.MemTotal)) + kv('Disponível', fmtBytes(m.MemAvailable), 'ok') +
      kv('Em cache', fmtBytes(m.Cached)) + kv('Buffers', fmtBytes(m.Buffers)) +
      kv('Ativa', fmtBytes(m.Active)) + kv('Inativa', fmtBytes(m.Inactive)) +
      kv('Swap / zRAM total', fmtBytes(m.SwapTotal)) + kv('Swap em uso', fmtBytes(swapUsed)) +
      kv('Tamanho do zRAM', m.zramSize ? fmtBytes(m.zramSize) : 'não informado') +
      note('No Android a swap normalmente é o zRAM: memória comprimida dentro da própria RAM.'));
  } },

  cpu: { t: 'Processador', live: function () {
    var c = Native.get('cpu'); if (!c) return Sheet.body(ONLY_APP);
    var rows = kv('Núcleos', c.cores) + kv('Chip', c.soc || c.hardware) + kv('Arquitetura', c.abi);
    var anyFreq = false;
    (c.perCore || []).forEach(function (k, i) {
      if (k.cur != null || k.max != null) anyFreq = true;
      rows += kv('Núcleo ' + i + (k.gov ? ' · ' + k.gov : ''),
        (k.cur != null ? fmtNum(k.cur / 1000) + ' MHz' : '—') + ' / ' + (k.max != null ? fmtNum(k.max / 1000) : '—') + ' máx · ' + (k.min != null ? fmtNum(k.min / 1000) : '—') + ' mín');
    });
    Sheet.body(rows + note(anyFreq
      ? 'Clock atual / máximo / mínimo de cada núcleo, atualizando ao vivo. O Android não permite que apps leiam a % de uso da CPU desde a versão 8.'
      : 'Este aparelho bloqueia a leitura de clock por núcleo para apps.'));
  } },

  therm: { t: 'Temperatura e throttling', native: true, live: function () {
    var t = Native.get('thermal'), c = Native.get('cpu'); if (!t) return Sheet.body(ONLY_APP);
    var ratio = null;
    if (c && c.perCore) {
      var cur = 0, max = 0;
      c.perCore.forEach(function (k) { if (k.cur && k.max) { cur += k.cur; max += k.max; } });
      if (max) ratio = cur / max;
    }
    var st = t.status != null ? THERM[t.status] || t.status : 'não informado (Android 10+)';
    var hr = t.headroom10s;
    Sheet.body(
      kv('Bateria', t.batteryC != null ? fmtNum(t.batteryC, 1) + ' °C' : null, t.batteryC >= 42 ? 'bad' : (t.batteryC >= 38 ? 'warn' : 'ok')) +
      kv('Estado térmico do sistema', st, t.status >= 3 ? 'bad' : (t.status >= 1 ? 'warn' : 'ok')) +
      kv('Previsão em 10 s', hr != null ? fmtNum(hr * 100) + '% do limite' : 'não informado (Android 11+)', hr >= 0.9 ? 'bad' : (hr >= 0.7 ? 'warn' : 'ok')) +
      kv('Clock médio vs. máximo', ratio != null ? fmtNum(ratio * 100) + '%' : null) +
      kv('Economia de energia', t.powerSave ? 'Ligada' : 'Desligada') +
      note('A previsão vem do próprio Android: 100% significa que o aparelho vai começar a reduzir o desempenho por calor. Um clock médio bem abaixo do máximo, com o aparelho quente, indica throttling.'));
  } },

  zones: { t: 'Zonas térmicas', native: true, live: function () {
    var z = Native.get('thermalZones'); if (!z) return Sheet.body(ONLY_APP);
    if (!z.zones || !z.zones.length) return Sheet.body('<div class="empty">Este aparelho bloqueia a leitura das zonas térmicas para apps.</div>');
    Sheet.body(z.zones.map(function (x) { return kv(x.type, fmtNum(x.c, 1) + ' °C', x.c >= 45 ? 'bad' : (x.c >= 38 ? 'warn' : '')); }).join(''));
  }, every: 2000 },

  bat: { t: 'Bateria', live: function () {
    var b = Native.get('battery'); if (!b) return Sheet.body(ONLY_APP);
    var mA = b.currentUa != null ? b.currentUa / 1000 : null;
    // alguns fabricantes informam em mA em vez de µA
    if (mA != null && Math.abs(mA) < 20 && Math.abs(b.currentUa) > 0) mA = b.currentUa;
    var watts = mA != null && b.voltageMv ? Math.abs(mA) * b.voltageMv / 1e6 : null;
    Sheet.body('<div class="bigval">' + (b.level != null ? b.level : '—') + '<small>%</small></div>' +
      kv('Situação', BAT_STATUS[b.status]) + kv('Fonte', BAT_PLUG[b.plugged]) +
      kv('Saúde', BAT_HEALTH[b.health], b.health === 2 ? 'ok' : (b.health ? 'warn' : '')) +
      kv('Temperatura', b.tempC != null ? fmtNum(b.tempC, 1) + ' °C' : null, b.tempC >= 42 ? 'bad' : (b.tempC >= 38 ? 'warn' : 'ok')) +
      kv('Tensão', b.voltageMv ? fmtNum(b.voltageMv / 1000, 2) + ' V' : null) +
      kv('Corrente', mA != null ? fmtNum(mA) + ' mA' : 'não informada') +
      kv('Potência', watts != null ? fmtNum(watts, 1) + ' W' : null) +
      kv('Carga atual', b.chargeCounterUah ? fmtNum(b.chargeCounterUah / 1000) + ' mAh' : null) +
      kv('Tempo para encher', b.chargeTimeMs ? fmtDuration(b.chargeTimeMs) : (b.status === 2 ? 'calculando…' : 'só ao carregar')) +
      kv('Tecnologia', b.tech) +
      note('Com o carregador ligado, a potência mostra quantos watts estão entrando de verdade. O sinal da corrente varia entre fabricantes.'));
  } },

  sto: { t: 'Armazenamento', native: true, live: function () {
    var s = Native.get('storage'); if (!s) return Sheet.body(ONLY_APP);
    var used = s.total - s.free, pct = used / s.total * 100;
    Sheet.body('<div class="bigval">' + fmtNum(pct) + '<small>% ocupado</small></div>' +
      kv('Total', fmtBytes(s.total)) + kv('Ocupado', fmtBytes(used)) + kv('Livre', fmtBytes(s.free), pct > 90 ? 'bad' : 'ok') +
      note('Abaixo de 10% livre o Android fica mais lento. Use "Cache dos apps" para liberar espaço pelo sistema.'));
  }, every: 5000 },

  net: { t: 'Rede', native: true, live: function () {
    var n = Native.get('network'); if (!n) return Sheet.body(ONLY_APP);
    var sig = n.signalDbm, sigTxt = sig != null ? sig + ' dBm' + (n.type === 'wifi' ? (sig >= -55 ? ' · excelente' : sig >= -67 ? ' · bom' : sig >= -75 ? ' · fraco' : ' · ruim') : '') : 'não informado (Android 10+)';
    Sheet.body(kv('Conexão', NET_T[n.type] || n.type) + kv('Sinal', sigTxt, sig != null && sig < -75 ? 'warn' : '') +
      kv('Banda estimada (download)', n.downKbps ? fmtNum(n.downKbps / 1000, 1) + ' Mbps' : null) +
      kv('Banda estimada (upload)', n.upKbps ? fmtNum(n.upKbps / 1000, 1) + ' Mbps' : null) +
      kv('Conexão tarifada', n.metered ? 'Sim' : 'Não') +
      kv('Endereços IP', (n.addresses || []).join('  ')) + kv('Servidores DNS', (n.dns || []).join('  ')) +
      kv('DNS privado', n.privateDns == null ? null : (n.privateDns ? 'Ativo' : 'Desligado')) +
      note('A banda estimada é o que o Android calcula para a conexão. Para medir de verdade use o Teste de velocidade.'));
  }, every: 3000 },

  traffic: { t: 'Tráfego ao vivo', native: true, setup: function () { INFO.traffic._last = null; }, live: function () {
    var n = Native.get('network'); if (!n) return Sheet.body(ONLY_APP);
    if (n.rxBytes == null) return Sheet.body('<div class="empty">Este aparelho não informa o tráfego total.</div>');
    var last = INFO.traffic._last, down = null, up = null;
    if (last && n.t > last.t) {
      var dt = (n.t - last.t) / 1000;
      down = (n.rxBytes - last.rxBytes) / dt; up = (n.txBytes - last.txBytes) / dt;
    }
    INFO.traffic._last = n;
    Sheet.body('<div class="bigval">' + (down != null ? fmtBytes(down, 1) : '…') + '<small>/s ↓</small></div>' +
      kv('Upload agora', up != null ? fmtBytes(up, 1) + '/s' : '…') +
      kv('Recebido desde que ligou', fmtBytes(n.rxBytes)) + kv('Enviado desde que ligou', fmtBytes(n.txBytes)) +
      note('Soma de todos os apps, medida a cada segundo.'));
  }, every: 1000 },

  disp: { t: 'Tela', live: function () {
    var d = Native.get('display'); if (!d) return Sheet.body(ONLY_APP);
    Sheet.body(kv('Taxa de atualização agora', d.refreshHz ? fmtNum(d.refreshHz) + ' Hz' : null) +
      kv('Taxas suportadas', d.modes ? d.modes.map(function (x) { return fmtNum(x) + ' Hz'; }).join(' · ') : null) +
      kv('Resolução', d.width ? d.width + ' × ' + d.height : null) + kv('Densidade', d.dpi ? d.dpi + ' dpi' : fmtNum(d.density, 2) + 'x') +
      kv('Tamanho da fonte', d.fontScale ? fmtNum(d.fontScale * 100) + '%' : null) +
      kv('Escala de animações', d.animScale != null ? fmtNum(d.animScale, 1) + 'x' : null) +
      note('Escala de animações em 0,5x deixa o aparelho com sensação de mais rápido. Ajuste em "Escala de animações".'));
  }, every: 3000 },

  sys: { t: 'Ficha do aparelho', native: true, live: function () {
    var d = Native.get('device'); if (!d) return Sheet.body(ONLY_APP);
    Sheet.body(kv('Aparelho', (d.manufacturer + ' ' + d.model).trim()) + kv('Android', d.android ? d.android + ' (API ' + d.sdk + ')' : null) +
      kv('Chip', d.soc || d.hardware) + kv('Arquitetura', d.abi) + kv('Kernel', d.kernel) + kv('Build', d.build) +
      kv('Tempo ligado', fmtDuration(d.uptimeMs)) + kv('Aparelho de pouca RAM', d.lowRam ? 'Sim' : 'Não') +
      kv('Memória por app', d.memClassMb ? d.memClassMb + ' MB' : null));
  }, every: 5000 },

  gfx: { t: 'OpenGL e Vulkan', run: function () {
    var d = Native.get('device') || {}, gl = webglInfo();
    Sheet.body(kv('OpenGL ES', d.glEs) + kv('Vulkan', d.vulkan == null ? null : (d.vulkan ? 'Suportado' : 'Não suportado')) +
      kv('GPU', gl.renderer) + kv('Fabricante da GPU', gl.vendor) + kv('WebGL', gl.version));
  } },

  drm: { t: 'Widevine (DRM)', native: true, run: function () {
    var w = Native.get('widevine'); if (!w) return Sheet.body('<div class="empty">Widevine não disponível neste aparelho.</div>');
    Sheet.body('<div class="bigval">' + esc(w.level || '—') + '</div>' + kv('Versão', w.version) +
      note('L1 = vídeo em HD/Full HD em apps como Netflix e Prime. L3 = limitado a resolução baixa.'));
  } },

  sens: { t: 'Sensores', native: true, run: function () {
    var s = Native.get('sensors'); if (!s) return Sheet.body(ONLY_APP);
    Sheet.body('<div class="muted" style="margin-bottom:6px">' + s.sensors.length + ' sensores encontrados</div>' +
      s.sensors.map(function (x) { return kv(x.name, x.vendor); }).join(''));
  } },

  cam: { t: 'Câmeras', native: true, run: function () {
    var c = Native.get('cameras'); if (!c) return Sheet.body(ONLY_APP);
    Sheet.body(c.cameras.map(function (x) {
      return kv('Câmera ' + x.id + ' · ' + x.facing, (x.mp != null ? fmtNum(x.mp, 1) + ' MP' : '—') + (x.flash ? ' · flash' : ''));
    }).join('') || '<div class="empty">Nenhuma câmera encontrada.</div>');
  } },

  sec: { t: 'Segurança', native: true, run: function () {
    var s = Native.get('security'); if (!s) return Sheet.body(ONLY_APP);
    var patchAge = s.patch ? Math.floor((Date.now() - new Date(s.patch).getTime()) / 86400000) : null;
    var rooted = (s.rootSigns && s.rootSigns.length) || s.testKeys;
    Sheet.body(kv('Patch de segurança', s.patch + (patchAge != null ? ' (' + patchAge + ' dias)' : ''), patchAge > 180 ? 'warn' : 'ok') +
      kv('Bloqueio de tela', s.lockScreen ? 'Ativo' : 'Desligado', s.lockScreen ? 'ok' : 'bad') +
      kv('Root', rooted ? 'Sinais encontrados' : 'Nenhum sinal', rooted ? 'warn' : 'ok') +
      kv('Depuração USB (ADB)', s.adb ? 'Ligada' : 'Desligada', s.adb ? 'warn' : 'ok') +
      kv('Opções do desenvolvedor', s.devOptions ? 'Ligadas' : 'Desligadas') +
      kv('Serviços de acessibilidade', s.accessibility.length ? s.accessibility.join(', ') : 'Nenhum', s.accessibility.length ? 'warn' : 'ok') +
      kv('Administradores do aparelho', s.admins.length ? s.admins.join(', ') : 'Nenhum') +
      note('Serviços de acessibilidade conseguem ler a tela. Mantenha ligados só os que você reconhece.') +
      '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btng sm" onclick="Native.openSettings(\'security\')">Abrir Segurança</button><button class="btng sm" onclick="Native.openSettings(\'accessibility\')">Abrir Acessibilidade</button></div>');
  } },

  apps: { t: 'Apps por tamanho', native: true, run: function () { renderApps('size'); } },
  top10: { t: 'Maiores apps', native: true, run: function () { renderApps('top10'); } },
  recent: { t: 'Atualizados nos últimos 7 dias', native: true, run: function () { renderApps('recent'); } },
  games: { t: 'Jogos instalados', native: true, run: function () { renderApps('games'); } },
  uninstall: { t: 'Desinstalar apps', native: true, run: function () { renderApps('uninstall'); } }
};

/* grupos de permissão: i:perm.<grupo> */
var PERM_GROUPS = {
  cammic: ['Câmera e microfone', ['camera', 'mic'], 'Apps com acesso concedido agora.'],
  location: ['Localização', ['location'], 'Apps com acesso à localização concedido agora.'],
  overlay: ['Sobreposição', ['overlay'], 'Apps que pedem para desenhar por cima de outros apps.'],
  installer: ['Fontes desconhecidas', ['installer'], 'Apps que pedem permissão para instalar APKs.'],
  boot: ['Iniciam no boot', ['boot'], 'Apps que pedem para iniciar quando o aparelho liga.']
};

function renderPerm(group) {
  var p = Native.get('permissions'); if (!p) return Sheet.body(ONLY_APP);
  if (group === 'all') {
    var rows = p.perApp.slice().sort(function (a, b) { return b.granted - a.granted; });
    return Sheet.body('<div class="applist">' + rows.map(function (a) {
      return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + a.granted + ' concedidas de ' + a.requested + ' pedidas</span></div><button class="btng sm" data-pkg="' + esc(a.pkg) + '" data-act="open">Ver</button></div>';
    }).join('') + '</div>');
  }
  var g = PERM_GROUPS[group]; if (!g) return;
  var seen = {}, list = [];
  g[1].forEach(function (k) { (p[k] || []).forEach(function (a) { if (!seen[a.pkg]) { seen[a.pkg] = 1; list.push(a); } }); });
  Sheet.body('<div class="muted" style="margin-bottom:6px">' + esc(g[2]) + ' ' + list.length + ' encontrado(s).</div><div class="applist">' +
    (list.map(function (a) {
      return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + esc(a.pkg) + '</span></div><button class="btng sm" data-pkg="' + esc(a.pkg) + '" data-act="open">Permissões</button></div>';
    }).join('') || '<div class="empty">Nenhum app.</div>') + '</div>');
}

function renderApps(mode) {
  var r = Native.get('apps'); if (!r) return Sheet.body(ONLY_APP);
  var list = r.apps.slice(), weekAgo = Date.now() - 7 * 86400000;
  if (mode === 'recent') list = list.filter(function (a) { return a.updated >= weekAgo; }).sort(function (a, b) { return b.updated - a.updated; });
  else if (mode === 'games') list = list.filter(function (a) { return a.game; });
  else list.sort(function (a, b) { return b.apk - a.apk; });
  if (mode === 'top10') list = list.slice(0, 10);
  var total = list.reduce(function (s, a) { return s + a.apk; }, 0);
  var btn = mode === 'uninstall' ? ['uninstall', 'Desinstalar', 'danger'] : ['open', 'Abrir', ''];
  Sheet.body('<div class="muted" style="margin-bottom:6px">' + list.length + ' app(s) · ' + fmtBytes(total) + ' em APKs</div><div class="applist">' +
    (list.map(function (a) {
      var sub = mode === 'recent' ? 'atualizado em ' + fmtDate(a.updated) : fmtBytes(a.apk) + (a.system ? ' · sistema' : '');
      return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + esc(sub) + '</span></div><button class="btng sm ' + btn[2] + '" data-pkg="' + esc(a.pkg) + '" data-act="' + btn[0] + '">' + btn[1] + '</button></div>';
    }).join('') || '<div class="empty">' + (mode === 'games' ? 'Nenhum app marcado como jogo pelo desenvolvedor.' : 'Nada encontrado.') + '</div>') + '</div>' +
    note(mode === 'games' ? 'Lista os apps que o próprio desenvolvedor marcou como jogo na Play Store.'
      : 'Tamanho do instalador (APK). Dados e cache de cada app aparecem ao tocar em Abrir.'));
}

/* botões dentro das listas de apps */
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('#shBody [data-pkg]');
  if (!b) return;
  if (b.dataset.act === 'uninstall') Native.act('uninstall', b.dataset.pkg);
  else Native.act('openApp', b.dataset.pkg);
});

function webglInfo() {
  try {
    var c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return {};
    var ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      version: gl.getParameter(gl.VERSION)
    };
  } catch (e) { return {}; }
}

/* =========================================================
   AÇÕES (a:)
   ========================================================= */
var torchOn = false;

/** Boost real: encerra segundo plano, espera o sistema assentar e mede a RAM livre de novo. */
function doBoost(cb) {
  var r = Native.act('boost');
  if (!r) { cb && cb(null); return; }
  setTimeout(function () {
    var m = Native.get('memory');
    var freed = m ? Math.max(0, m.avail - r.availBefore) : null;
    var res = { freed: freed, apps: r.requested, availAfter: m ? m.avail : null };
    Store.set('orbit_last_boost', { at: Date.now(), freed: freed, apps: r.requested });
    cb && cb(res);
  }, 2500);
}

var ACTIONS = {
  boost: function () {
    if (!Native.isNative) return toast('O Boost funciona no app Android.');
    if (typeof Perms !== 'undefined' && Perms.load().limited) {
      return Sheet.open('Boost', '<div class="warnbox">No Android 14 ou mais novo, o sistema não deixa nenhum app fechar outros apps direto. O Boost que funciona aqui é o <b>Boost profundo</b>: o Orbit Assistente toca em "Forçar parada" em cada app por você.</div>' +
        '<button class="optbtn" onclick="Sheet.close();Boost4.deepOpen(\'stop\')">Boost profundo</button>');
    }
    Sheet.open('Encerrando segundo plano', '<div class="bigval">…</div>' + note('Medindo a RAM livre antes e depois.'));
    doBoost(function (r) {
      if (!r) return Sheet.body('<div class="empty">Não foi possível executar.</div>');
      Sheet.body('<div class="bigval">' + fmtBytes(r.freed) + '<small> liberados</small></div>' +
        kv('Apps verificados', r.apps) + kv('RAM livre agora', fmtBytes(r.availAfter), 'ok') +
        note('Valor medido: RAM livre depois menos RAM livre antes. Se der pouco, é porque os apps já estavam fechados.'));
    });
  },
  optimize: function () { setPage('home'); runOptimize(); },
  clip: function () {
    if (!Native.isNative) return toast('Disponível no app Android.');
    Native.act('clearClipboard'); toast('Área de transferência apagada');
  },
  torch: function () {
    if (!Native.isNative) return toast('Disponível no app Android.');
    var ok = Native.act('torch', !torchOn);
    if (ok) { torchOn = !torchOn; toast(torchOn ? 'Lanterna ligada' : 'Lanterna desligada'); }
    else toast('Este aparelho não tem flash disponível');
  },
  vibrate: function () {
    if (!Native.isNative) { if (navigator.vibrate) navigator.vibrate([80, 60, 200]); return toast('Vibrando'); }
    [0, 300, 650].forEach(function (d, i) { setTimeout(function () { Native.act('vibrate', [60, 150, 400][i]); }, d); });
    toast('Curta · média · longa');
  },
  report: function () {
    var txt = buildReport();
    if (Native.isNative) Native.act('share', txt);
    else Sheet.open('Relatório do aparelho', '<pre class="mono" style="white-space:pre-wrap;font-size:11px;color:#c9d3cc">' + esc(txt) + '</pre>');
  },
  sharebench: function () {
    var h = Store.get('orbit_bench', []);
    if (!h.length) return toast('Rode a Pontuação Orbit primeiro');
    var l = h[h.length - 1];
    var txt = 'Orbit Optimizer · Pontuação ' + l.score + '\nCPU ' + l.cpu + ' · Memória ' + l.mem + ' · FPS ' + l.fps + '\n' + new Date(l.at).toLocaleString('pt-BR');
    if (Native.isNative) Native.act('share', txt); else { toast('Copiado'); try { navigator.clipboard.writeText(txt); } catch (e) {} }
  }
};

function buildReport() {
  var L = ['ORBIT OPTIMIZER — relatório do aparelho', new Date().toLocaleString('pt-BR'), ''];
  var d = Native.get('device') || {}, m = Native.get('memory'), s = Native.get('storage'), b = Native.get('battery'), t = Native.get('thermal'), x = Native.get('display');
  L.push('Aparelho: ' + ((d.manufacturer || '') + ' ' + (d.model || '')).trim());
  if (d.android) L.push('Android: ' + d.android + ' (API ' + d.sdk + ')');
  if (d.soc || d.hardware) L.push('Chip: ' + (d.soc || d.hardware));
  if (m) L.push('RAM: ' + fmtBytes(m.avail) + ' livres de ' + fmtBytes(m.total));
  if (s) L.push('Armazenamento: ' + fmtBytes(s.free) + ' livres de ' + fmtBytes(s.total));
  if (b) L.push('Bateria: ' + b.level + '% · ' + fmtNum(b.tempC, 1) + ' °C · saúde ' + (BAT_HEALTH[b.health] || '—'));
  if (t && t.status != null) L.push('Estado térmico: ' + THERM[t.status]);
  if (x && x.refreshHz) L.push('Tela: ' + x.width + '×' + x.height + ' · ' + fmtNum(x.refreshHz) + ' Hz');
  if (d.uptimeMs) L.push('Ligado há: ' + fmtDuration(d.uptimeMs));
  var sc = computeScore(); if (sc.score != null) L.push('', 'Índice Orbit: ' + sc.score + '/100');
  return L.join('\n');
}

/* =========================================================
   TESTES (t:)
   ========================================================= */

/* ----- rede ----- */
function timeFetch(url, opts) {
  var t0 = performance.now();
  return fetch(url, Object.assign({ cache: 'no-store' }, opts || {})).then(function () { return performance.now() - t0; });
}

var TOOLS = {
  ping: function () {
    var samples = [], stop = false, url = 'https://www.google.com/generate_204';
    Sheet.open('Ping e jitter', '<div class="bigval">…</div>', { onClose: function () { stop = true; } });
    function draw() {
      if (!samples.length) return;
      var avg = samples.reduce(function (a, b) { return a + b; }, 0) / samples.length;
      var jit = 0; for (var i = 1; i < samples.length; i++) jit += Math.abs(samples[i] - samples[i - 1]);
      jit = samples.length > 1 ? jit / (samples.length - 1) : 0;
      Sheet.body('<div class="bigval">' + fmtNum(avg) + '<small> ms</small></div>' +
        kv('Mínimo', fmtNum(Math.min.apply(null, samples)) + ' ms', 'ok') + kv('Máximo', fmtNum(Math.max.apply(null, samples)) + ' ms') +
        kv('Jitter', fmtNum(jit) + ' ms', jit > 30 ? 'warn' : 'ok') + kv('Amostras', samples.length + ' / 20') +
        note('Tempo de ida e volta até um servidor do Google, medido pelo app. Para jogos: até 50 ms ótimo, até 100 ms jogável.'));
    }
    (function next() {
      if (stop || samples.length >= 20) return;
      timeFetch(url, { mode: 'no-cors' }).then(function (ms) { samples.push(ms); draw(); setTimeout(next, 300); })
        .catch(function () { if (!samples.length) Sheet.body('<div class="empty">Sem conexão com a internet.</div>'); });
    })();
  },

  speed: function () {
    var stop = false, ctrl = window.AbortController ? new AbortController() : null;
    Sheet.open('Teste de velocidade', '<div class="bigval">…</div>' + note('Baixando um arquivo de teste por até 10 segundos.'),
      { onClose: function () { stop = true; if (ctrl) ctrl.abort(); } });
    var bytes = 0, t0 = performance.now(), peak = 0, lastB = 0, lastT = t0;
    fetch('https://speed.cloudflare.com/__down?bytes=50000000', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
      if (!r.ok || !r.body) throw new Error('resp');
      var rd = r.body.getReader();
      function pump() {
        return rd.read().then(function (p) {
          var now = performance.now();
          if (p.done || stop || now - t0 > 10000) { try { rd.cancel(); } catch (e) {} return finish(); }
          bytes += p.value.length;
          if (now - lastT > 500) {
            var inst = (bytes - lastB) * 8 / ((now - lastT) / 1000) / 1e6; peak = Math.max(peak, inst);
            lastB = bytes; lastT = now;
            Sheet.body('<div class="bigval">' + fmtNum(inst, 1) + '<small> Mbps</small></div>' + kv('Baixado', fmtBytes(bytes)));
          }
          return pump();
        });
      }
      return pump();
    }).catch(function () {
      if (!stop) Sheet.body('<div class="empty">Não foi possível medir agora (sem internet ou servidor de teste indisponível).</div>');
    });
    function finish() {
      if (stop) return;
      var secs = (performance.now() - t0) / 1000, avg = bytes * 8 / secs / 1e6;
      Sheet.body('<div class="bigval">' + fmtNum(avg, 1) + '<small> Mbps</small></div>' + kv('Pico', fmtNum(peak, 1) + ' Mbps') +
        kv('Baixado', fmtBytes(bytes)) + kv('Duração', fmtNum(secs, 1) + ' s') + note('Download real a partir do servidor de teste da Cloudflare.'));
    }
  },

  dns: function () {
    var servers = [
      ['Cloudflare 1.1.1.1', 'https://cloudflare-dns.com/dns-query?type=A&name=', { headers: { accept: 'application/dns-json' } }],
      ['Google 8.8.8.8', 'https://dns.google/resolve?type=A&name=', {}]
    ];
    Sheet.open('Teste de DNS', '<div class="bigval">…</div>');
    var res = [];
    (function nextServer(i) {
      if (i >= servers.length) return done();
      var s = servers[i], times = [];
      (function rep(k) {
        if (k >= 4) { times.shift(); res.push([s[0], times.length ? Math.min.apply(null, times) : null]); return nextServer(i + 1); }
        var name = 'orbit' + Math.random().toString(36).slice(2, 8) + '.example.com';
        timeFetch(s[1] + name, s[2]).then(function (ms) { times.push(ms); rep(k + 1); }).catch(function () { rep(k + 1); });
      })(0);
    })(0);
    function done() {
      var ok = res.filter(function (r) { return r[1] != null; }).sort(function (a, b) { return a[1] - b[1]; });
      if (!ok.length) return Sheet.body('<div class="empty">Não foi possível medir (sem internet).</div>');
      Sheet.body('<div class="bigval" style="font-size:24px">' + esc(ok[0][0]) + '</div><div class="muted" style="text-align:center">foi o mais rápido daqui</div>' +
        res.map(function (r) { return kv(r[0], r[1] != null ? fmtNum(r[1]) + ' ms' : 'falhou', r === ok[0] ? 'ok' : ''); }).join('') +
        note('Melhor tempo de resposta de cada servidor (consulta via HTTPS). Para usar o mais rápido, configure em "DNS rápido" → DNS privado: one.one.one.one ou dns.google.') +
        '<button class="btng sm" style="margin-top:10px" onclick="Native.openSettings(\'wireless\')">Abrir configurações de rede</button>');
    }
  },

  /* ----- tela ----- */
  pixels: function () { fullscreen('pixels'); },
  touch: function () { fullscreen('touch'); },
  gradient: function () { fullscreen('gradient'); },

  /* ----- sensores e som ----- */
  stereo: function () {
    var ctx = null;
    Sheet.open('Teste de som', '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0"><button class="btnp" data-ch="-1">◀ Esquerdo</button><button class="btnp" data-ch="1">Direito ▶</button></div><button class="btng" data-ch="0" style="width:100%">Os dois</button>' + note('Toca um tom de 1 segundo. Se o lado errado tocar, os fios ou o fone estão invertidos.'),
      { onClose: function () { if (ctx) ctx.close(); } });
    $('shBody').onclick = function (e) {
      var b = e.target.closest('[data-ch]'); if (!b) return;
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return toast('Áudio não suportado');
      ctx = ctx || new AC();
      var o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o.frequency.value = 440; g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1);
      if (p) { p.pan.value = parseFloat(b.dataset.ch); o.connect(g); g.connect(p); p.connect(ctx.destination); } else { o.connect(g); g.connect(ctx.destination); }
      o.start(); o.stop(ctx.currentTime + 1);
    };
  },

  compass: function () {
    var got = false;
    function h(e) {
      var heading = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.alpha != null ? 360 - e.alpha : null);
      if (heading == null) return; got = true;
      var dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
      Sheet.body('<div style="display:flex;justify-content:center;margin:10px 0"><svg width="160" height="160" viewBox="0 0 160 160"><circle cx="80" cy="80" r="74" fill="none" stroke="#22382a" stroke-width="2"/><g transform="rotate(' + (-heading) + ' 80 80)"><path d="M80 14 L90 80 L80 72 L70 80Z" fill="var(--green)"/><path d="M80 146 L90 80 L80 88 L70 80Z" fill="#3a4a40"/><text x="80" y="10" fill="#fff" font-size="12" text-anchor="middle" font-weight="800">N</text></g></svg></div>' +
        '<div class="bigval">' + fmtNum(heading) + '°<small> ' + dirs[Math.round(heading / 45) % 8] + '</small></div>' + note('Afaste de ímãs e objetos de metal. Se oscilar, faça um 8 no ar com o celular.'));
    }
    var evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    Sheet.open('Bússola', '<div class="bigval">…</div>', { onClose: function () { window.removeEventListener(evt, h); } });
    window.addEventListener(evt, h);
    setTimeout(function () { if (!got && Sheet.isOpen()) Sheet.body('<div class="empty">Sensor de orientação não disponível.</div>'); }, 2500);
  },

  level: function () {
    var got = false;
    function h(e) {
      var a = e.accelerationIncludingGravity; if (!a || a.x == null) return; got = true;
      var x = clamp(-a.x / 9.81, -1, 1), y = clamp(a.y / 9.81, -1, 1);
      var ang = Math.round(Math.sqrt(x * x + y * y) * 90);
      Sheet.body('<div style="display:flex;justify-content:center;margin:10px 0"><svg width="180" height="180" viewBox="0 0 180 180"><circle cx="90" cy="90" r="84" fill="#070b08" stroke="#22382a" stroke-width="2"/><circle cx="90" cy="90" r="14" fill="none" stroke="#2f6b40"/><circle cx="' + (90 + x * 70) + '" cy="' + (90 + y * 70) + '" r="12" fill="' + (ang <= 1 ? 'var(--green)' : '#e8d23a') + '"/></svg></div><div class="bigval">' + ang + '°</div>' + note('Coloque o celular deitado. 0° = nivelado.'));
    }
    Sheet.open('Nível de bolha', '<div class="bigval">…</div>', { onClose: function () { window.removeEventListener('devicemotion', h); } });
    window.addEventListener('devicemotion', h);
    setTimeout(function () { if (!got && Sheet.isOpen()) Sheet.body('<div class="empty">Acelerômetro não disponível.</div>'); }, 2500);
  },

  stopwatch: function () {
    var t0 = null, acc = 0, raf = null;
    function fmt(ms) { var s = ms / 1000; return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + Math.floor(s % 60)).slice(-2) + ',' + ('0' + Math.floor(ms % 1000 / 10)).slice(-2); }
    function tick() { $('swv').textContent = fmt(acc + (t0 ? performance.now() - t0 : 0)); raf = requestAnimationFrame(tick); }
    Sheet.open('Cronômetro', '<div class="bigval mono" id="swv">00:00,00</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btnp" id="swgo">Iniciar</button><button class="btng" id="swrst">Zerar</button></div>',
      { onClose: function () { cancelAnimationFrame(raf); } });
    tick();
    $('swgo').onclick = function () {
      if (t0) { acc += performance.now() - t0; t0 = null; this.textContent = 'Continuar'; }
      else { t0 = performance.now(); this.textContent = 'Pausar'; }
    };
    $('swrst').onclick = function () { acc = 0; t0 = null; $('swgo').textContent = 'Iniciar'; };
  },

  /* ----- benchmark ----- */
  bcpu: function () { runBench(['cpu']); },
  bmulti: function () { runBench(['multi']); },
  bmem: function () { runBench(['mem']); },
  bfps: function () { runBench(['fps']); },
  bscore: function () { runBench(['cpu', 'mem', 'fps'], true); },
  bhist: function () {
    var h = Store.get('orbit_bench', []);
    Sheet.open('Histórico de testes', h.length ? h.slice().reverse().map(function (r) {
      return kv(new Date(r.at).toLocaleString('pt-BR'), r.score + ' pts · CPU ' + r.cpu + ' · Mem ' + r.mem + ' · FPS ' + r.fps);
    }).join('') : '<div class="empty">Nenhum teste salvo ainda. Rode a Pontuação Orbit.</div>');
  }
};

/* ----- tela cheia: pixels, toque, gradiente ----- */
function fullscreen(mode) {
  var fs = $('fs'), cv = $('fsCanvas'), ctx = cv.getContext('2d'), i = 0, timer = null, touches = {};
  var colors = ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#000000', '#808080'];
  function size() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
  function paint() {
    var w = cv.width, h = cv.height;
    if (mode === 'pixels') { ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(0, 0, w, h); }
    else if (mode === 'gradient') {
      var rows = ['#ff0000', '#00ff00', '#0000ff', '#ffffff'];
      rows.forEach(function (c, r) { var g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#000'); g.addColorStop(1, c); ctx.fillStyle = g; ctx.fillRect(0, r * h / 4, w, h / 4); });
    } else {
      ctx.fillStyle = '#050805'; ctx.fillRect(0, 0, w, h);
      Object.keys(touches).forEach(function (k) {
        var t = touches[k]; ctx.beginPath(); ctx.arc(t.x * devicePixelRatio, t.y * devicePixelRatio, 46 * devicePixelRatio, 0, 7);
        ctx.fillStyle = 'rgba(57,228,107,.35)'; ctx.fill(); ctx.strokeStyle = '#39e46b'; ctx.lineWidth = 3; ctx.stroke();
      });
      $('fsHint').textContent = Object.keys(touches).length + ' dedo(s) na tela';
    }
  }
  function onPtr(e) {
    if (mode !== 'touch') { if (e.type === 'pointerdown' && mode === 'pixels' && !timer) { i++; paint(); } return; }
    if (e.type === 'pointerup' || e.type === 'pointercancel') delete touches[e.pointerId];
    else touches[e.pointerId] = { x: e.clientX, y: e.clientY };
    paint();
  }
  function close() {
    fs.classList.remove('show'); clearInterval(timer);
    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) { cv.removeEventListener(t, onPtr); });
    removeEventListener('resize', onResize);
  }
  function onResize() { size(); paint(); }
  size(); fs.classList.add('show');
  $('fsHint').textContent = mode === 'pixels' ? 'Toque para trocar de cor. Procure pontos que não mudam.' : (mode === 'gradient' ? 'As faixas devem ir do preto à cor sem degraus.' : 'Toque com vários dedos');
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) { cv.addEventListener(t, onPtr); });
  addEventListener('resize', onResize);
  $('fsClose').onclick = close;
  paint();
}

/* ----- benchmark: funções puras de medição ----- */
/** Carga fixa de inteiros. Retorna quantas rodadas cabem em "ms". */
function cpuWork(ms) {
  var end = performance.now() + ms, n = 0, x = 1;
  while (performance.now() < end) {
    for (var k = 0; k < 20000; k++) { x = (x * 1103515245 + 12345) | 0; x ^= x >>> 7; }
    n++;
  }
  return n + (x & 0);
}
function memWork(ms) {
  var a = new Float64Array(2 * 1024 * 1024), b = new Float64Array(a.length), end = performance.now() + ms, bytes = 0;
  while (performance.now() < end) { b.set(a); a.set(b); bytes += a.byteLength * 2; }
  return bytes / (ms / 1000); // bytes por segundo
}
function multiWork(ms, cb) {
  var n = navigator.hardwareConcurrency || 4, done = 0, total = 0, workers = [];
  var src = 'onmessage=function(e){var end=performance.now()+e.data,n=0,x=1;while(performance.now()<end){for(var k=0;k<20000;k++){x=(x*1103515245+12345)|0;x^=x>>>7;}n++;}postMessage(n+(x&0));}';
  var url;
  try { url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); } catch (e) { return cb(null); }
  for (var i = 0; i < n; i++) {
    try {
      var w = new Worker(url); workers.push(w);
      w.onmessage = function (e) { total += e.data; if (++done === n) { workers.forEach(function (x) { x.terminate(); }); URL.revokeObjectURL(url); cb(total, n); } };
      w.onerror = function () { workers.forEach(function (x) { x.terminate(); }); cb(null); };
      w.postMessage(ms);
    } catch (e) { return cb(null); }
  }
}
function fpsWork(ms, canvas, cb) {
  var ctx = canvas.getContext('2d'), W = canvas.width = 640, H = canvas.height = 360, balls = [], frames = [], t0 = performance.now(), last = t0;
  for (var i = 0; i < 400; i++) balls.push({ x: Math.random() * W, y: Math.random() * H, vx: Math.random() * 4 - 2, vy: Math.random() * 4 - 2, r: 4 + Math.random() * 10, h: Math.random() * 360 });
  (function frame(now) {
    frames.push(now - last); last = now;
    ctx.fillStyle = '#040604'; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i]; b.x += b.vx; b.y += b.vy;
      if (b.x < 0 || b.x > W) b.vx *= -1; if (b.y < 0 || b.y > H) b.vy *= -1;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.fillStyle = 'hsl(' + b.h + ',80%,55%)'; ctx.fill();
    }
    if (now - t0 < ms) requestAnimationFrame(frame);
    else {
      frames.shift();
      var avg = 1000 / (frames.reduce(function (a, b) { return a + b; }, 0) / frames.length);
      var sorted = frames.slice().sort(function (a, b) { return b - a; }), worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
      var low1 = 1000 / (worst.reduce(function (a, b) { return a + b; }, 0) / worst.length);
      cb(avg, low1);
    }
  })(t0);
}

/**
 * Roda os testes pedidos em sequência. Notas em "pontos Orbit":
 * escala própria do app (não comparável com outros benchmarks).
 */
function runBench(parts, save) {
  var out = {}, stop = false;
  Sheet.open(save ? 'Pontuação Orbit' : 'Benchmark', '<div class="bigval" id="bnv">…</div><div class="muted" style="text-align:center" id="bns">preparando</div><canvas id="bncv" style="width:100%;border-radius:12px;margin-top:10px;display:none"></canvas>',
    { onClose: function () { stop = true; } });
  var steps = parts.slice();
  function next() {
    if (stop) return;
    var p = steps.shift();
    if (!p) return finish();
    var s = $('bns');
    if (p === 'cpu') { s.textContent = 'CPU (1 núcleo)…'; setTimeout(function () { out.cpu = Math.round(cpuWork(2000) / 2); next(); }, 60); }
    else if (p === 'mem') { s.textContent = 'Memória…'; setTimeout(function () { out.memBps = memWork(1500); out.mem = Math.round(out.memBps / 1e7); next(); }, 60); }
    else if (p === 'multi') { s.textContent = 'CPU (todos os núcleos)…'; multiWork(2000, function (t, n) { out.multi = t == null ? null : Math.round(t / 2); out.threads = n; next(); }); }
    else if (p === 'fps') { s.textContent = 'Gráfico (5 s)…'; var cv = $('bncv'); cv.style.display = 'block'; fpsWork(5000, cv, function (avg, low) { out.fpsAvg = avg; out.fpsLow = low; out.fps = Math.round(avg); cv.style.display = 'none'; next(); }); }
  }
  function finish() {
    var rows = '';
    if (out.cpu != null) rows += kv('CPU single-core', out.cpu + ' pts');
    if ('multi' in out) rows += kv('CPU multi-core', out.multi != null ? out.multi + ' pts (' + out.threads + ' threads)' : 'não suportado aqui');
    if (out.mem != null) rows += kv('Memória', out.mem + ' pts · ' + fmtBytes(out.memBps, 1) + '/s');
    if (out.fps != null) rows += kv('FPS médio', fmtNum(out.fpsAvg) + ' FPS') + kv('1% mais lentos', fmtNum(out.fpsLow) + ' FPS');
    var main = out.cpu != null ? out.cpu : (out.multi != null ? out.multi : (out.mem != null ? out.mem : out.fps));
    var unit = (out.fps != null && parts.length === 1) ? ' FPS' : ' pts';
    if (save) {
      var score = Math.round(out.cpu * 0.5 + out.mem * 0.3 + out.fps * 2);
      var h = Store.get('orbit_bench', []); h.push({ at: Date.now(), score: score, cpu: out.cpu, mem: out.mem, fps: out.fps }); Store.set('orbit_bench', h.slice(-30));
      main = score; unit = ' pts';
    }
    if (stop) return;
    Sheet.body('<div class="bigval">' + (main != null ? main : '—') + '<small>' + unit + '</small></div>' + rows +
      note('Medido agora neste aparelho. "pts" é a escala própria do Orbit: serve para comparar este aparelho antes/depois ou com outros que rodaram o Orbit.'));
  }
  setTimeout(next, 300);
}

/* =========================================================
   Ponto de entrada: o que acontece ao tocar numa função
   ========================================================= */
function runFunction(f) {
  if (!f) return;
  if (f.kind === 'x') return toast('"' + f.n + '" chega em uma próxima versão');
  if (typeof cur !== 'undefined' && cur && !fnUnlocked(f)) return toast('Disponível no plano ' + TIERL[f.tier][0]);
  if (f.kind === 'i') {
    if (f.arg.indexOf('perm.') === 0) { var g = f.arg.slice(5); return Sheet.open(g === 'all' ? 'Permissões por app' : PERM_GROUPS[g][0], '', { live: function () { renderPerm(g); }, every: 600000 }); }
    var p = INFO[f.arg]; if (!p) return;
    if (p.native && !Native.isNative) return Sheet.open(p.t, ONLY_APP);
    if (p.setup) p.setup();
    if (p.live) Sheet.open(p.t, '<div class="empty">lendo…</div>', { live: p.live, every: p.every || 1500 });
    else { Sheet.open(p.t, '<div class="empty">lendo…</div>'); setTimeout(p.run, 30); }
  } else if (f.kind === 'a') { ACTIONS[f.arg] && ACTIONS[f.arg](); }
  else if (f.kind === 't') { TOOLS[f.arg] && TOOLS[f.arg](); }
  else if (f.kind === 's') {
    if (!Native.openSettings(f.arg)) toast('Abre a tela do sistema no app Android');
  }
  if (f.kind !== 'x') { var used = Store.get('orbit_used', {}); used[f.id] = Date.now(); Store.set('orbit_used', used); }
}
