/* =========================================================
   tools4.js — funções do catálogo que chegaram na versão 4
   (leituras i:, testes t: e ações a: novas). Tudo usa dados
   e ações reais do Android; fora do APK mostra o aviso.
   ========================================================= */

function needPro(title) {
  if (Native.hasPro) return false;
  Sheet.open(title, ONLY_APP);
  return true;
}

/** Acompanha uma tarefa nativa longa (Tasks.kt) até terminar. */
function followTask(name, onTick, onDone, ms) {
  return poll(function () {
    var t = Native.get('taskStatus', name) || {};
    if (onTick) onTick(t);
    if (t.state === 'run') return false;
    onDone(t);
    return true;
  }, ms || 500);
}

/* =========================================================
   LEITURAS (i:)
   ========================================================= */
Object.assign(INFO, {
  usage: { t: 'Mais usados hoje', native: true, run: function () {
    var r = Native.get('usageToday');
    if (!r || !r.usage) return Sheet.body(Perms.load() && Perms.rows(['usage']) + note('O Android só mostra o tempo de uso de cada app com o "Acesso ao uso" liberado.'));
    var tot = r.apps.reduce(function (a, x) { return a + x.ms; }, 0);
    Sheet.body('<div class="bigval">' + fmtDuration(tot) + '<small> de tela hoje</small></div><div class="applist">' + r.apps.map(function (a) {
      return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + fmtDuration(a.ms) + ' · ' + Math.round(a.ms / tot * 100) + '%</span></div><button class="btng sm" data-pkg="' + esc(a.pkg) + '" data-act="open">Abrir</button></div>';
    }).join('') + '</div>' + note('O Android não informa RAM por app para outros apps desde a versão 7; o tempo de uso mostra quem mais pesa no seu dia.'));
  } },

  'hist.ram': { t: 'RAM nas últimas 24 h', native: true, run: function () { histSheet('ram'); } },
  'hist.bat': { t: 'Histórico de carga', native: true, run: function () { histSheet('bat'); } },
  'hist.temp': { t: 'Histórico de calor', native: true, run: function () { histSheet('temp'); } },

  lowmem: { t: 'Limite de RAM do sistema', native: true, live: function () {
    var m = Native.get('lowMem'); if (!m) return Sheet.body(ONLY_APP);
    var gap = m.avail - m.threshold;
    Sheet.body('<div class="bigval">' + fmtBytes(Math.max(0, gap)) + '<small> até o limite</small></div>' +
      kv('RAM livre agora', fmtBytes(m.avail), 'ok') + kv('Limite (o Android começa a fechar apps)', fmtBytes(m.threshold)) +
      kv('Estado', m.low ? 'memória baixa: fechando apps' : 'normal', m.low ? 'bad' : 'ok') +
      kv('Aparelho de pouca RAM (Android Go)', m.lowRamDevice ? 'sim' : 'não') +
      kv('RAM por app (padrão / máximo)', m.memoryClass + ' MB / ' + m.largeMemoryClass + ' MB') +
      note('Quando a RAM livre chega no limite, o Android fecha apps em segundo plano sozinho. Se isso acontece muito durante o jogo, feche apps antes de jogar.'));
  } },

  clusters: { t: 'Clusters da CPU', native: true, run: function () {
    var r = Native.get('cpuClusters'); if (!r) return Sheet.body(ONLY_APP);
    if (!r.clusters.length) return Sheet.body('<div class="empty">Este aparelho não deixa ler os grupos de núcleos.</div>');
    var sorted = r.clusters.slice().sort(function (a, b) { return (a.max || 0) - (b.max || 0); });
    var names = sorted.length === 1 ? ['Núcleos'] : sorted.length === 2 ? ['Eficiência (pequenos)', 'Desempenho (grandes)'] : ['Eficiência (pequenos)', 'Desempenho', 'Principal (mais forte)'].concat(['Extra', 'Extra']);
    Sheet.body('<div class="bigval">' + r.clusters.length + '<small> grupos · ' + r.cores + ' núcleos</small></div>' + sorted.map(function (c, i) {
      var n = String(c.cpus).trim().split(/\s+/).length;
      return '<div class="card" style="margin-bottom:8px"><b>' + (names[i] || 'Grupo ' + (i + 1)) + '</b>' + kv('Núcleos', n + ' (cpu ' + c.cpus + ')') +
        kv('Clock máximo', c.max ? fmtNum(c.max / 1e6, 2) + ' GHz' : '—') + kv('Clock mínimo', c.min ? fmtNum(c.min / 1e3, 0) + ' MHz' : '—') +
        kv('Agora', c.cur ? fmtNum(c.cur / 1e3, 0) + ' MHz' : '—') + kv('Governador', c.gov || '—') + '</div>';
    }).join('') + note('Jogos pesados rodam nos núcleos de desempenho; o Android escolhe sozinho. Clock alto parado no máximo por muito tempo esquenta.'));
  } },

  sessions: { t: 'Sessões e quedas de FPS', native: true, run: function () {
    var s = Native.get('sessions') || [];
    if (!s.length) return Sheet.body('<div class="empty">Nenhuma sessão ainda. Ligue o monitor (tela Monitor), libere o Acesso ao uso e jogue por mais de 1 minuto.</div><button class="btng" onclick="Sheet.close();setPage(\'monitor\')">Abrir Monitor</button>');
    Sheet.body(s.slice().reverse().slice(0, 15).map(function (x) {
      return '<div class="card" style="margin-bottom:8px"><b>' + esc(x.label) + '</b><span class="muted"> · ' + dayHour(x.start) + ' · ' + fmtDuration(x.dur) + '</span>' +
        kv('FPS médio / 1% pior', x.fpsAvg != null ? Math.round(x.fpsAvg) + ' / ' + Math.round(x.fpsLow) : 'FPS não estava ligado') +
        kv('Quedas (abaixo de 60% da mediana)', x.drops || 0, x.drops > 5 ? 'warn' : '') + kv('Temperatura máxima', x.tempMax ? fmtNum(x.tempMax, 1) + ' °C' : '—') +
        kv('RAM máxima', x.ramMax ? x.ramMax + '%' : '—') + kv('Bateria gasta', x.batStart != null ? (x.batStart - x.batEnd) + '%' : '—') + '</div>';
    }).join('') + note('Uma queda é cada vez que o FPS cai abaixo de 60% da mediana dos últimos 30 segundos.'));
  } },

  unused: { t: 'Sem uso há 30 dias', native: true, run: function () {
    var r = Native.get('unusedApps', 30);
    if (!r || !r.usage) { Perms.load(); return Sheet.body(Perms.rows(['usage']) + note('Com o Acesso ao uso o Orbit sabe quando cada app foi aberto pela última vez.')); }
    var tot = r.apps.reduce(function (a, x) { return a + x.apk; }, 0);
    Sheet.body('<div class="muted" style="margin-bottom:6px">' + r.apps.length + ' apps sem abrir há 30+ dias · ' + fmtBytes(tot) + ' em instaladores</div><div class="applist">' + (r.apps.map(function (a) {
      return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + (a.last ? 'último uso ' + fmtDate(a.last) : 'sem uso registrado') + ' · ' + fmtBytes(a.apk) + '</span></div><button class="btng sm danger" data-pkg="' + esc(a.pkg) + '" data-act="uninstall">Desinstalar</button></div>';
    }).join('') || '<div class="empty">Nenhum app parado há 30 dias.</div>') + '</div>' + note('O Android sempre pede confirmação para desinstalar.'));
  } },

  notifs: { t: 'Quem mais notifica', native: true, run: function () {
    Perms.load();
    if (!Perms.cur.listener) return Sheet.body(Perms.rows(['listener']) + note('Depois de liberar, o Orbit começa a contar. O texto das notificações não é lido nem guardado.'));
    var r = Native.get('notifCounts') || { apps: [] };
    if (!r.apps.length) return Sheet.body('<div class="empty">Contando desde que você liberou. Volte daqui a algumas horas.</div>');
    var max = r.apps[0].week || 1;
    Sheet.body(r.apps.map(function (a) {
      return '<div class="nrow"><div class="an"><b>' + esc(a.label) + '</b><span>' + a.today + ' hoje · ' + a.week + ' em ' + r.days + ' dia(s)</span><i style="width:' + Math.max(3, a.week / max * 100) + '%"></i></div>' +
        '<button class="btng sm" data-npkg="' + esc(a.pkg) + '">Silenciar</button></div>';
    }).join('') + '<button class="btng" style="margin-top:10px" id="nfClear">Limpar todas as notificações agora</button>' + note('"Silenciar" abre as notificações do app no Android, onde dá para desligar só as categorias chatas.'));
    $('nfClear').onclick = function () { toast(Native.act('clearNotifs') ? 'Notificações limpas' : 'Não foi possível'); };
  } },

  audio: { t: 'Teste de fone', native: true, live: function () {
    var r = Native.get('audioDevices'); if (!r) return Sheet.body(ONLY_APP);
    var T = { 1: 'Alto-falante do fone (receptor)', 2: 'Alto-falante', 3: 'Fone com fio (P2)', 4: 'Fone com fio (P2)', 7: 'Bluetooth (chamada)', 8: 'Bluetooth', 11: 'USB', 12: 'Acessório USB', 13: 'Dock', 15: 'Microfone', 22: 'Fone USB', 26: 'Bluetooth LE', 27: 'Caixa Bluetooth LE', 30: 'Bluetooth LE (transmissão)' };
    function list(a) { var seen = {}; return a.filter(function (d) { var k = d.type + d.name; if (seen[k]) return false; seen[k] = 1; return true; }).map(function (d) { return kv(T[d.type] || 'Tipo ' + d.type, d.name || '—'); }).join(''); }
    Sheet.body('<div class="bigval sm">' + (r.wired ? 'Fone com fio conectado' : (r.bluetooth ? 'Bluetooth conectado' : 'Sem fone')) + '</div>' +
      '<div class="lbl">Saídas</div>' + list(r.outputs) + '<div class="lbl">Entradas</div>' + list(r.inputs) +
      kv('Volume de mídia', r.volume + ' de ' + r.volumeMax) +
      '<button class="btng" style="margin-top:10px" onclick="TOOLS.stereo()">Tocar esquerda/direita</button>' + note('Atualiza sozinho: conecte ou tire o fone para ver mudar.'));
  }, every: 2000 },

  appheat: { t: 'Calor por app', native: true, run: function () {
    var o = Native.get('appHeat') || {};
    var rows = Object.keys(o).map(function (k) { var e = o[k]; return { pkg: k, label: e.label || k, avg: e.n ? e.s / e.n : 0, max: e.max, n: e.n }; })
      .filter(function (r) { return r.n >= 3; }).sort(function (a, b) { return b.avg - a.avg; });
    if (!rows.length) return Sheet.body('<div class="empty">Ainda sem dados. Com o monitor ligado e o Acesso ao uso, o Orbit anota a temperatura da bateria a cada minuto junto com o app aberto.</div>');
    Sheet.body(rows.slice(0, 25).map(function (r) {
      return kv(r.label, fmtNum(r.avg, 1) + ' °C média · máx ' + fmtNum(r.max, 1) + ' °C · ' + r.n + ' min', r.avg >= 40 ? 'bad' : (r.avg >= 37 ? 'warn' : ''));
    }).join('') + note('Temperatura da bateria enquanto cada app estava aberto (medida, não estimada).'));
  } }
});

function histSheet(kind) {
  var hours = 24;
  function draw() {
    var h = Native.get('history', hours) || [];
    var xf = hours > 24 ? dayHour : hhmm;
    var html = '<div class="seg" id="hsR"><button data-h="24" class="' + (hours === 24 ? 'on' : '') + '">24 h</button><button data-h="168" class="' + (hours === 168 ? 'on' : '') + '">7 dias</button></div><div id="hsC" style="margin-top:10px"></div><div id="hsK"></div>';
    Sheet.body(html);
    var em = 'Sem amostras ainda. Ligue "Histórico 24 h" na tela Automação (já vem ligado) ou o monitor.';
    if (kind === 'ram') lineChart($('hsC'), [{ name: 'RAM %', color: '#a9c1ff', v: h.map(function (r) { return [r[0], r[1]]; }) }], { yMin: 0, yMax: 100, xFmt: xf, yFmt: function (v) { return Math.round(v) + '%'; }, empty: em });
    if (kind === 'bat') lineChart($('hsC'), [{ name: 'Bateria %', color: '#f3c66b', v: h.map(function (r) { return [r[0], r[3]]; }) }], { yMin: 0, yMax: 100, xFmt: xf, yFmt: function (v) { return Math.round(v) + '%'; }, empty: em });
    if (kind === 'temp') lineChart($('hsC'), [{ name: 'Bateria °C', color: '#39e46b', v: h.map(function (r) { return [r[0], r[2]]; }) }, { name: 'CPU °C', color: '#ff9b5e', v: h.map(function (r) { return [r[0], r[6]]; }) }], { xFmt: xf, yFmt: function (v) { return fmtNum(v) + '°'; }, empty: em });
    var vals = h.map(function (r) { return kind === 'ram' ? r[1] : kind === 'bat' ? r[3] : r[2]; }).filter(function (v) { return v != null; });
    var k = '';
    if (vals.length) {
      var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), av = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      var u = kind === 'temp' ? ' °C' : '%';
      k += kv('Mínimo / média / máximo', fmtNum(mn, kind === 'temp' ? 1 : 0) + ' / ' + fmtNum(av, kind === 'temp' ? 1 : 0) + ' / ' + fmtNum(mx, kind === 'temp' ? 1 : 0) + u) + kv('Amostras', vals.length);
      if (kind === 'bat') {
        var ch = h.filter(function (r) { return r[7]; }).length;
        k += kv('Amostras carregando', ch);
      }
    }
    if (kind === 'bat') { var b = Native.get('batteryExtra') || {}; k += kv('Ciclos de carga', b.cycles != null ? b.cycles : 'o aparelho não informa (Android 14+ e só alguns modelos)'); }
    $('hsK').innerHTML = k;
    $('hsR').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; hours = +b.dataset.h; draw(); };
  }
  draw();
}

document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-npkg]');
  if (b) Native.act('openApp', b.dataset.npkg);
});

/* =========================================================
   AÇÕES (a:)
   ========================================================= */
Object.assign(ACTIONS, {
  widget: function () {
    if (needPro('Widget de RAM')) return;
    if (Native.act('pinWidget')) toast('Confirme no Android para colocar o widget');
    else Sheet.open('Widget de RAM', '<div class="muted" style="line-height:1.6">Na tela inicial: toque e segure num espaço vazio → Widgets → Orbit Optimizer → Orbit RAM.</div>');
  },
  tile: function () {
    if (needPro('Bloco Orbit Boost')) return;
    var r = Native.get('addTile') || {};
    if (r.asked) toast('Confirme no Android para adicionar o bloco');
    else Sheet.open('Bloco Orbit Boost', '<div class="muted" style="line-height:1.6">Puxe a barra de notificações duas vezes, toque no lápis (editar) e arraste o bloco "Orbit Boost" para cima.</div>');
  },
  'profile.viagem': function () { applyProfile('viagem'); },
  hibernate: function () {
    if (needPro('Hibernar apps')) return;
    var r = Native.get('hibernate') || {};
    if (r.limited) return Sheet.open('Hibernar apps', '<div class="warnbox">No Android 14+ nenhum app pode fechar outros apps. Use o Boost profundo (Orbit Assistente) ou a tela "Apps não usados" do Android, que pausa apps parados.</div><div class="acts"><button class="btnp" onclick="Sheet.close();Boost4.deepOpen(\'stop\')">Boost profundo</button><button class="btng" onclick="Native.act(\'openUnusedApps\')">Apps não usados</button></div>');
    if (!r.usage) { Perms.load(); return Sheet.open('Hibernar apps', Perms.rows(['usage']) + note('Com o Acesso ao uso o Orbit sabe quem está parado há 3+ dias.')); }
    Sheet.open('Hibernar apps', '<div class="bigval">' + r.apps + '<small> apps parados encerrados</small></div>' + note('Apps sem uso há 3 dias ou mais tiveram os processos em segundo plano encerrados.') +
      '<button class="btng" onclick="Native.act(\'openUnusedApps\')">Abrir "Apps não usados" do Android</button>');
  },
  boostall: function () {
    if (needPro('Encerrar tudo em 2º plano')) return;
    if (Perms.load().limited) return Boost4.deepOpen('stop');
    if (!Native.act('taskStart', 'boost', 'all')) return;
    Sheet.open('Encerrando tudo em 2º plano', '<div class="bigval">…</div>' + note('Inclui apps sem ícone e serviços que podem ser fechados.'));
    followTask('boost', null, function (t) {
      var r = t.result || {};
      Sheet.body('<div class="bigval">' + fmtBytes(r.freed) + '<small> liberados</small></div>' + kv('Pacotes verificados', r.apps) + kv('Cache do Orbit', fmtBytes(r.ownCache)) + note('Medido: RAM livre depois menos antes.'));
    });
  }
});

/* =========================================================
   TESTES (t:)
   ========================================================= */
Object.assign(TOOLS, {
  /* ----- carga da CPU ao vivo (60 s) ----- */
  cpugraph: function () {
    var pts = [], t0 = Date.now();
    Sheet.open('Carga da CPU (60 s)', '<div class="bigval" id="cgV">—</div><div id="cgC"></div>' + note('Carga estimada pelo clock: clock atual ÷ clock máximo de cada núcleo. Atualiza a cada 0,5 s.'), {
      live: function () {
        var c = Native.get('cpu');
        if (!c || !c.perCore) return Sheet.body(ONLY_APP);
        var s = 0, n = 0;
        c.perCore.forEach(function (k) { if (k.cur && k.max) { s += k.cur / k.max; n++; } });
        if (!n) { $('cgV').innerHTML = '—<small> clock bloqueado</small>'; return; }
        var v = s / n * 100;
        pts.push([(Date.now() - t0) / 1000, v]);
        pts = pts.filter(function (p) { return p[0] >= (Date.now() - t0) / 1000 - 60; });
        $('cgV').innerHTML = Math.round(v) + '<small>% do clock máximo</small>';
        lineChart($('cgC'), [{ name: 'CPU', color: '#39e46b', v: pts }], { h: 160, yMin: 0, yMax: 100, xFmt: function (x) { return Math.round(x) + ' s'; }, yFmt: function (y) { return Math.round(y) + '%'; } });
      }, every: 500
    });
  },

  /* ----- estresse / throttling ----- */
  stress60: function () { stressTest(60); },
  stress: function () { stressTest(300); },

  /* ----- backup de APK ----- */
  backup: function () {
    if (needPro('Backup de APK')) return;
    var r = Native.get('apps'); if (!r) return;
    var apps = r.apps.filter(function (a) { return !a.system; }).sort(function (a, b) { return a.label.localeCompare(b.label); });
    Sheet.open('Backup de APK', '<input class="fld" id="bkF" placeholder="Buscar app…"><div class="applist" id="bkL" style="margin-top:8px"></div>' + note('Salva em Download/Orbit. Apps divididos em partes viram um .apks (instale com um instalador de APKs divididos).'));
    function draw(q) {
      q = (q || '').toLowerCase();
      $('bkL').innerHTML = apps.filter(function (a) { return !q || a.label.toLowerCase().indexOf(q) >= 0; }).slice(0, 80).map(function (a) {
        return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + fmtBytes(a.apk) + '</span></div><button class="btng sm" data-bk="' + esc(a.pkg) + '">Salvar</button></div>';
      }).join('');
    }
    draw('');
    $('bkF').oninput = function () { draw(this.value); };
    $('bkL').onclick = function (e) {
      var b = e.target.closest('[data-bk]'); if (!b) return;
      if (Perms.load().api <= 28 && !Perms.cur.files) { Perms.ask('files'); return toast('Libere o armazenamento e tente de novo'); }
      if (!Native.act('taskStart', 'backup', b.dataset.bk)) return toast('Já tem um backup em andamento');
      Sheet.body('<div class="bigval" id="bkV">0%</div><div class="prog"><div class="progfill" id="bkP"></div></div>');
      followTask('backup', function (t) { $('bkV').textContent = Math.round((t.progress || 0) * 100) + '%'; $('bkP').style.width = Math.round((t.progress || 0) * 100) + '%'; }, function (t) {
        var x = t.result || {};
        Sheet.body(x.error ? '<div class="empty">' + esc(x.error) + '</div>' : '<div class="bigval sm">Salvo ✓</div>' + kv('Arquivo', x.path) + kv('Tamanho', fmtBytes(x.bytes)) + (x.splits ? kv('Partes', x.splits + 1) : ''));
      });
    };
  },

  /* ----- rastreadores ----- */
  trackers: function () {
    if (needPro('Rastreadores')) return;
    if (!Native.act('taskStart', 'trackers', '')) toast('A varredura já está rodando');
    Sheet.open('Rastreadores nos apps', '<div class="bigval" id="trV">0%</div><div class="prog"><div class="progfill" id="trP"></div></div><div class="muted mono" id="trS" style="margin-top:6px"></div>' + note('Lê a lista de classes de cada app instalado por você e procura os SDKs de anúncio, análise e relatório de erro mais comuns. Nada sai do aparelho.'), {
      onClose: function () { Native.act('taskCancel', 'trackers'); }
    });
    followTask('trackers', function (t) {
      var p = Math.round((t.progress || 0) * 100);
      if ($('trV')) { $('trV').textContent = p + '%'; $('trP').style.width = p + '%'; $('trS').textContent = t.phase || ''; }
    }, function (t) {
      var r = t.result || {};
      if (r.error) return Sheet.body('<div class="empty">' + esc(r.error) + '</div>');
      Sheet.body('<div class="bigval">' + r.apps.length + '<small> de ' + r.scanned + ' apps têm rastreadores</small></div>' +
        '<div class="lbl">Mais comuns</div>' + r.top.slice(0, 8).map(function (x) { return kv(x.name, x.apps + ' apps'); }).join('') +
        '<div class="lbl">Por app</div><div class="applist">' + r.apps.sort(function (a, b) { return b.trackers.length - a.trackers.length; }).map(function (a) {
          return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + esc(a.trackers.join(', ')) + '</span></div><button class="btng sm" data-pkg="' + esc(a.pkg) + '" data-act="open">Abrir</button></div>';
        }).join('') + '</div>' + note('Ter o SDK no app não prova que ele está enviando dados agora — mostra que o código está lá.'));
    }, 700);
  },

  /* ----- atalhos no ícone ----- */
  shortcuts: function () {
    if (needPro('Atalhos no ícone')) return;
    var S = [['boost', 'Boost', 'Libera RAM na hora'], ['clean', 'Limpeza', 'Abre e já analisa'], ['monitor', 'Monitor', 'FPS e desempenho'], ['game', 'Jogos', 'Seus jogos com boost']];
    Sheet.open('Atalhos', '<div class="muted" style="margin-bottom:8px">Os 4 atalhos já aparecem ao tocar e segurar o ícone do Orbit. Também dá para fixar cada um como ícone próprio:</div>' +
      S.map(function (s) { return '<div class="scrow"><div class="st"><b>' + s[1] + '</b><span>' + s[2] + '</span></div><button class="btng sm" data-pin="' + s[0] + '">Fixar na tela</button></div>'; }).join(''));
    $('shBody').onclick = function (e) {
      var b = e.target.closest('[data-pin]'); if (!b) return;
      toast(Native.act('pinShortcut', b.dataset.pin) ? 'Confirme no Android' : 'Sua tela inicial não aceita fixar atalhos');
    };
  },

  /* ----- perfis ----- */
  profiles: function () {
    Sheet.open('Perfis rápidos', '<div class="profgrid">' + Object.keys(PROFILES).map(function (id) {
      return '<button class="prof" data-sprof="' + id + '"><b>' + PROFILES[id][0] + '</b><span>' + esc(PROFILES[id][1]) + '</span></button>';
    }).join('') + '</div>');
    $('shBody').onclick = function (e) { var b = e.target.closest('[data-sprof]'); if (b) applyProfile(b.dataset.sprof); };
  },

  /* ----- microfone ----- */
  mic: function () {
    if (needPro('Teste de microfone')) return;
    Perms.load();
    if (!Perms.cur.mic) {
      Native.act('requestPerm', 'mic');
      return Sheet.open('Teste de microfone', '<div class="muted" style="line-height:1.6">Permita o microfone na janela do Android e toque em Testar.</div><button class="optbtn" onclick="TOOLS.mic()">Testar</button>');
    }
    if (!Native.act('taskStart', 'mic', '')) return toast('O teste já está rodando');
    Sheet.open('Teste de microfone', '<div class="bigval" id="mcV">Fale agora…</div><div class="meter"><i id="mcB"></i></div><div id="mcC"></div>', { onClose: function () { Native.act('taskCancel', 'mic'); } });
    followTask('mic', function (t) {
      var lv = (t.data && t.data.levels) || [];
      if (!lv.length || !$('mcB')) return;
      var last = lv[lv.length - 1];
      $('mcB').style.width = Math.max(2, Math.min(100, (last + 60) / 60 * 100)) + '%';
      $('mcV').innerHTML = t.phase === 'tocando' ? 'Ouvindo a gravação…' : 'Gravando · ' + Math.round(last) + '<small> dBFS</small>';
      lineChart($('mcC'), [{ name: 'nível', color: '#39e46b', v: lv.map(function (v, i) { return [i * 0.05, v]; }) }], { h: 120, yMin: -60, yMax: 0, xFmt: function (x) { return fmtNum(x, 1) + ' s'; }, yFmt: function (y) { return Math.round(y) + ' dB'; } });
    }, function (t) {
      var r = t.result || {};
      if (r.error) return Sheet.body('<div class="empty">' + esc(r.error) + '</div>');
      var ok = r.peakDb > -30;
      Sheet.body('<div class="bigval sm">' + (ok ? 'Microfone funcionando ✓' : 'Som muito baixo') + '</div>' + kv('Pico', fmtNum(r.peakDb, 1) + ' dBFS') + kv('Média', fmtNum(r.avgDb, 1) + ' dBFS') +
        kv('Ruído de fundo', fmtNum(r.noiseDb, 1) + ' dBFS') + kv('Estourou (clip)', r.clipped ? r.clipped + ' amostras' : 'não', r.clipped ? 'warn' : 'ok') +
        note('Gravou 3 s e tocou de volta. Fale normal a um palmo do celular: o pico costuma ficar entre −20 e −6 dBFS.') + '<button class="btng" onclick="TOOLS.mic()">Testar de novo</button>');
    }, 150);
  },

  /* ----- câmera ----- */
  camera: function () {
    if (needPro('Teste de câmera')) return;
    Sheet.open('Teste de câmera', '<div class="acts"><button class="btnp" data-cam="0">Câmera traseira</button><button class="btng" data-cam="1">Câmera frontal</button></div><div id="camR" style="margin-top:12px"></div>' +
      note('Abre o app de câmera do aparelho; a foto volta para cá. A frontal depende do app de câmera aceitar o pedido.'));
    $('shBody').onclick = function (e) {
      var b = e.target.closest('[data-cam]'); if (!b) return;
      Native.act('cameraCapture', b.dataset.cam === '1');
      poll(function () {
        var r = Native.get('cameraResult') || {};
        if (r.state === 'run') return false;
        if (!$('camR')) return true;
        $('camR').innerHTML = r.ok ? '<img src="' + r.img + '" style="width:100%;border-radius:14px;border:1px solid var(--line)">' + kv('Resolução da prévia', r.w + '×' + r.h) + note('Funcionou ✓ (o app de câmera devolve uma prévia pequena; a foto completa fica no app de câmera, se ele salvar).')
          : '<div class="empty">' + esc(r.error || 'Foto cancelada') + '</div>';
        return true;
      }, 500);
    };
  },

  /* ----- QR do aparelho ----- */
  qr: function () {
    var d = Native.get('device') || {}, m = Native.get('memory'), s = Native.get('storage'), x = Native.get('display'), c = Native.get('cpu') || {};
    var txt = ['Orbit Optimizer · ficha', ((d.manufacturer || '') + ' ' + (d.model || '')).trim(), d.android ? 'Android ' + d.android + ' (API ' + d.sdk + ')' : '',
      c.soc || c.hardware ? 'Chip ' + (c.soc || c.hardware) : '', m ? 'RAM ' + fmtBytes(m.total) : '', s ? 'Armazenamento ' + fmtBytes(s.total) + ' (' + fmtBytes(s.free) + ' livres)' : '',
      x && x.width ? 'Tela ' + x.width + 'x' + x.height + ' ' + fmtNum(x.refreshHz) + ' Hz' : ''].filter(Boolean).join('\n');
    var html;
    try {
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
      var q = qrcode(0, 'M'); q.addData(txt); q.make();
      html = '<div class="qrbox">' + q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }) + '</div>';
    } catch (e) { html = '<div class="empty">Não foi possível gerar o QR.</div>'; }
    Sheet.open('QR do aparelho', html + '<pre class="mono qrtxt">' + esc(txt) + '</pre><button class="btng" id="qrS">Compartilhar texto</button>' + note('Aponte outra câmera para o código: ela lê a ficha do aparelho sem internet.'));
    $('qrS').onclick = function () { if (Native.isNative) Native.act('share', txt); else { try { navigator.clipboard.writeText(txt); } catch (e) {} toast('Copiado'); } };
  },

  /* ----- limite de carga ----- */
  chargelimit: function () {
    if (needPro('Limite de carga')) return;
    var l = Native.get('autoList') || { items: {} };
    var on = l.items['alert.charge80'] && l.items['alert.charge80'].on;
    Sheet.open('Limite de carga', '<div class="muted" style="line-height:1.6">Nenhum app consegue cortar a carga sem root: quem para em 80–85% é o próprio Android ou o fabricante (Samsung: "Proteger bateria"; Pixel: "Otimização de carregamento"; Motorola/Xiaomi: "Carregamento otimizado"). O Orbit avisa quando chegar em 80% e abre a tela certa.</div>' +
      swHtml('alert.charge80', on, 'Avisar em 80%', 'Na hora com o monitor ligado; sem ele, conferido a cada 15 min') +
      '<button class="btng" style="margin-top:10px" onclick="Native.openSettings(\'battery\')">Abrir bateria do Android</button>');
  },

  /* ----- relatório térmico ----- */
  pdf: function () {
    if (needPro('Relatório térmico')) return;
    if (Perms.load().api <= 28 && !Perms.cur.files) { Perms.ask('files'); return toast('Libere o armazenamento para salvar o PDF'); }
    if (!Native.act('taskStart', 'pdf', '')) return;
    Sheet.open('Relatório térmico', '<div class="bigval">…</div>');
    followTask('pdf', null, function (t) {
      var r = t.result || {};
      Sheet.body(r.error ? '<div class="empty">' + esc(r.error) + '</div>' : '<div class="bigval sm">PDF salvo ✓</div>' + kv('Arquivo', r.path) + kv('Amostras usadas', r.samples) +
        (r.uri ? '<button class="btnp" style="margin-top:10px" onclick="Native.act(\'openUri\',\'' + esc(r.uri) + '\')">Abrir PDF</button>' : '') +
        note('Gráfico de 24 h das temperaturas, mínimas/máximas e as sessões de jogo do período.'));
    });
  },

  /* ----- armazenamento ----- */
  bstorage: function () {
    if (needPro('Teste de armazenamento')) return;
    if (!Native.act('taskStart', 'storage', '')) return toast('O teste já está rodando');
    Sheet.open('Teste de armazenamento', '<div class="bigval" id="bsV">0%</div><div class="prog"><div class="progfill" id="bsP"></div></div><div class="muted" id="bsS" style="text-align:center;margin-top:6px"></div>', { onClose: function () { Native.act('taskCancel', 'storage'); } });
    followTask('storage', function (t) {
      var p = Math.round((t.progress || 0) * 100);
      if ($('bsV')) { $('bsV').textContent = p + '%'; $('bsP').style.width = p + '%'; $('bsS').textContent = t.phase || ''; }
    }, function (t) {
      var r = t.result || {};
      if (r.error) return Sheet.body('<div class="empty">' + esc(r.error) + '</div>');
      if (r.seqWrite == null) return Sheet.close();
      Sheet.body('<div class="bigval">' + Math.round(r.seqWrite) + '<small> MB/s de escrita</small></div>' +
        kv('Escrita sequencial', fmtNum(r.seqWrite, 0) + ' MB/s') + kv('Leitura sequencial', fmtNum(r.seqRead, 0) + ' MB/s') +
        kv('Escrita aleatória 4 KB', fmtNum(r.rndWriteIops, 0) + ' IOPS') + kv('Leitura aleatória 4 KB', fmtNum(r.rndReadIops, 0) + ' IOPS') +
        note('Arquivo de ' + r.sizeMB + ' MB no próprio app, apagado no fim. A escrita usa sincronização (vai até o chip); a leitura pode vir em parte da memória do sistema, então tende a dar mais alto.'));
    }, 400);
  },

  /* ----- GPU (WebGL) ----- */
  bgpu: function () { gpuBench(); },

  /* ----- comparar testes ----- */
  bcompare: function () {
    var h = Store.get('orbit_bench', []), st = Native.hasPro ? (Native.get('benchHistory', 'stress') || []) : [], so = Native.hasPro ? (Native.get('benchHistory', 'storage') || []) : [], gp = Store.get('orbit_gpu', []);
    function cmp(list, key, unit, dec) {
      if (!list.length) return '<div class="muted">Sem testes salvos.</div>';
      var first = list[0], last = list[list.length - 1], best = list.reduce(function (a, b) { return (b[key] || 0) > (a[key] || 0) ? b : a; });
      var diff = first[key] ? ((last[key] - first[key]) / first[key] * 100) : 0;
      return kv('Primeiro (' + fmtDate(first.at) + ')', fmtNum(first[key], dec) + unit) + kv('Melhor (' + fmtDate(best.at) + ')', fmtNum(best[key], dec) + unit, 'ok') +
        kv('Último (' + fmtDate(last.at) + ')', fmtNum(last[key], dec) + unit + (list.length > 1 ? ' · ' + (diff >= 0 ? '+' : '') + fmtNum(diff, 0) + '%' : ''));
    }
    Sheet.open('Comparar testes', '<div class="lbl">Pontuação Orbit</div>' + cmp(h, 'score', ' pts', 0) +
      '<div class="lbl">GPU</div>' + cmp(gp, 'fps', ' FPS', 1) +
      '<div class="lbl">Estresse (estabilidade)</div>' + cmp(st, 'stability', '%', 0) +
      '<div class="lbl">Armazenamento (escrita)</div>' + cmp(so, 'seqWrite', ' MB/s', 0) +
      note('Compara só testes feitos neste aparelho. Use antes/depois de limpar, com o celular frio e na mesma carga de bateria para a comparação ser justa.'));
  }
});

/* ---------- estresse ---------- */
function stressTest(sec) {
  if (needPro('Teste de estresse')) return;
  if (!Native.act('taskStart', 'stress', String(sec))) return toast('O teste já está rodando');
  Native.act('keepScreenOn', true);
  Sheet.open(sec >= 300 ? 'Estresse 5 min' : 'Teste de throttling (60 s)', '<div class="bigval" id="stV">0%</div><div class="prog"><div class="progfill" id="stP"></div></div><div id="stC" style="margin-top:10px"></div><div id="stT"></div>' +
    note('Usa todos os núcleos no máximo. É normal o celular esquentar. Feche esta janela para parar.'), {
    onClose: function () { Native.act('taskCancel', 'stress'); Native.act('keepScreenOn', false); }
  });
  followTask('stress', function (t) {
    var s = (t.data && t.data.series) || [];
    if (!$('stV')) return;
    var p = Math.round((t.progress || 0) * 100);
    $('stV').innerHTML = p + '%<small> · ' + (t.phase || '') + '</small>'; $('stP').style.width = p + '%';
    lineChart($('stC'), [{ name: 'desempenho (M cálculos/s)', color: '#39e46b', v: s.map(function (r) { return [r[0], r[1]]; }) }], { h: 150, yMin: 0, xFmt: function (x) { return x + ' s'; }, yFmt: function (y) { return fmtNum(y, 0); } });
    var last = s[s.length - 1];
    if (last) $('stT').innerHTML = kv('Clock agora', last[2] ? fmtNum(last[2] / 1000, 2) + ' GHz' : '—') + kv('Bateria', last[3] != null ? fmtNum(last[3], 1) + ' °C' : '—') + kv('CPU', last[4] != null ? fmtNum(last[4], 1) + ' °C' : '—');
  }, function (t) {
    Native.act('keepScreenOn', false);
    var r = t.result || {};
    if (!$('stV') || !r.maxOps) return;
    var thr = r.stability < 85;
    $('stV').innerHTML = Math.round(r.stability) + '<small>% de estabilidade</small>';
    $('stT').innerHTML = kv('Resultado', thr ? 'perdeu desempenho por calor (throttling)' : 'segurou bem', thr ? 'warn' : 'ok') +
      kv('Pico / final', fmtNum(r.maxOps, 0) + ' → ' + fmtNum(r.endOps, 0) + ' M cálculos/s') +
      (r.tempStart != null ? kv('Bateria', fmtNum(r.tempStart, 1) + ' → ' + fmtNum(r.tempEnd, 1) + ' °C') : '') +
      kv('Núcleos usados', r.threads) + note('Estabilidade = desempenho dos últimos 20% do teste ÷ melhor segundo. Acima de 85% o aparelho segura bem jogos longos.');
  }, 1000);
}

/* ---------- GPU: shader pesado no WebGL do próprio app ---------- */
function gpuBench() {
  Sheet.open('GPU', '<canvas id="gpC" width="640" height="360" style="width:100%;border-radius:12px;background:#000"></canvas><div class="bigval" id="gpV">…</div><div class="muted" id="gpS" style="text-align:center"></div>');
  var cv = $('gpC'), gl = cv.getContext('webgl');
  if (!gl) { $('gpV').textContent = 'sem WebGL'; return; }
  var vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var fs = 'precision highp float;uniform float t;uniform vec2 r;' +
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}' +
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}' +
    'void main(){vec2 u=gl_FragCoord.xy/r;vec2 p=u*6.;float v=0.,a=.5;for(int k=0;k<48;k++){v+=a*n(p+t*.3+float(k));p*=1.07;a*=.96;}' +
    'vec3 c=.5+.5*cos(v*3.+t+vec3(0.,2.,4.));gl_FragColor=vec4(c*vec3(.3,1.,.5),1.);}';
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
  var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
  var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var ut = gl.getUniformLocation(pr, 't'), ur = gl.getUniformLocation(pr, 'r');
  gl.uniform2f(ur, cv.width, cv.height);
  var t0 = performance.now(), frames = 0, dur = 8000, last = t0, worst = 0;
  (function f(now) {
    if (!$('gpC')) return;
    gl.uniform1f(ut, (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    frames++; worst = Math.max(worst, now - last); last = now;
    $('gpS').textContent = Math.round((now - t0) / dur * 100) + '% · cena com 48 camadas de ruído por pixel';
    if (now - t0 < dur) return requestAnimationFrame(f);
    var fps = frames / ((now - t0) / 1000);
    var h = Store.get('orbit_gpu', []); h.push({ at: Date.now(), fps: fps }); Store.set('orbit_gpu', h.slice(-30));
    var info = webglInfo();
    $('gpV').innerHTML = fmtNum(fps, 1) + '<small> FPS</small>';
    $('gpS').innerHTML = esc(info.renderer || 'GPU') + ' · pior quadro ' + Math.round(worst) + ' ms<br>Medido agora, 640×360. FPS limitado pela taxa da tela; compare com testes anteriores em "Comparar testes".';
  })(t0);
}

/* =========================================================
   O que acontece ao tocar numa função p: ou o:
   ========================================================= */
(function () {
  var base = runFunction;
  runFunction = function (f) {
    if (f && (f.kind === 'p' || f.kind === 'o')) {
      if (typeof cur !== 'undefined' && cur && !fnUnlocked(f)) return toast('Disponível no plano ' + TIERL[f.tier][0]);
      if (f.kind === 'p') openPageLink(f.arg); else openOption(f.arg);
      var used = Store.get('orbit_used', {}); used[f.id] = Date.now(); Store.set('orbit_used', used);
      return;
    }
    return base(f);
  };
})();
