/* =========================================================
   games.js — Modo Jogo (lançador com boost e perfil por jogo)
   e Boost profundo pelo Orbit Assistente (Android 14+).
   ========================================================= */

var Games = (function () {
  var list = [], loaded = 0;

  function load(force) {
    if (!Native.hasPro) return [];
    if (!force && list.length && Date.now() - loaded < 60000) return list;
    var r = Native.get('games') || {};
    list = r.apps || [];
    loaded = Date.now();
    return list;
  }

  function iconOf(pkg) { return Native.raw('icon', pkg) || ''; }

  function render(force) {
    var el = $('gmGrid');
    if (!Native.hasPro) { el.innerHTML = '<div class="empty">A lista de jogos e o lançador funcionam no app Android.</div>'; return; }
    var games = load(force).filter(function (a) { return a.list; }).sort(function (a, b) { return (b.last || 0) - (a.last || 0); });
    el.innerHTML = games.length ? games.map(function (g) {
      var p = g.profile || {};
      var tags = [p.boost !== false ? 'boost' : '', p.dnd ? 'Não perturbe' : '', p.monitor ? 'monitor' : '', p.cross ? 'mira' : '', p.bright >= 0 ? 'brilho ' + Math.round(p.bright / 2.55) + '%' : ''].filter(Boolean);
      return '<div class="gcard" data-pkg="' + esc(g.pkg) + '"><div class="gicon"><img alt="" data-icon="' + esc(g.pkg) + '"></div>' +
        '<div class="gname"><b>' + esc(g.label) + '</b><span>' + (g.last ? 'jogado ' + dayHour(g.last) : (g.game ? 'jogo' : 'adicionado por você')) + '</span>' +
        '<em>' + esc(tags.join(' · ')) + '</em></div>' +
        '<div class="gbtns"><button class="btnp sm" data-play="' + esc(g.pkg) + '">Jogar</button><button class="btng sm" data-gprof="' + esc(g.pkg) + '">Perfil</button></div></div>';
    }).join('') : '<div class="empty">Nenhum jogo encontrado. Toque em "Adicionar app" para escolher os seus.</div>';
    // ícones aos poucos (cada um vem do Android)
    var imgs = el.querySelectorAll('img[data-icon]'), i = 0;
    (function next() { if (i >= imgs.length) return; var im = imgs[i++]; im.src = iconOf(im.dataset.icon); setTimeout(next, 16); })();
    renderSess();
  }

  function renderSess() {
    var s = Native.hasPro ? (Native.get('sessions') || []) : [];
    $('gmSess').innerHTML = s.length ? s.slice().reverse().slice(0, 6).map(function (x) {
      return kv(x.label + ' · ' + dayHour(x.start), fmtDuration(x.dur) + (x.fpsAvg != null ? ' · ' + Math.round(x.fpsAvg) + ' FPS' : '') + (x.tempMax ? ' · ' + fmtNum(x.tempMax, 1) + ' °C' : ''));
    }).join('') : '<div class="muted">As sessões aparecem aqui quando você joga com o monitor ligado.</div>';
  }

  function play(pkg) {
    var g = list.filter(function (x) { return x.pkg === pkg; })[0];
    var r = Native.get('launchGame', pkg);
    if (!r) return toast('Não foi possível abrir');
    if (!r.launched) return toast('Esse app não tem tela inicial para abrir');
    var bad = (r.steps || []).filter(function (s) { return !s.ok; });
    toast((g ? g.label : 'Jogo') + ': ' + (r.steps || []).filter(function (s) { return s.ok; }).map(function (s) { return s.name; }).join(', ') + (bad.length ? ' · faltou: ' + bad.map(function (s) { return s.name; }).join(', ') : ''));
  }

  function profile(pkg) {
    var g = list.filter(function (x) { return x.pkg === pkg; })[0]; if (!g) return;
    var p = g.profile || {};
    var b = p.bright >= 0 ? p.bright : -1;
    Sheet.open('Perfil · ' + g.label,
      swHtml('boost', p.boost !== false, 'Boost antes de abrir', Perms.cur.limited ? 'Android 14+: só pelo Boost profundo' : 'Encerra apps em 2º plano', 'data-scope="local"') +
      swHtml('dnd', !!p.dnd, 'Não perturbe', 'Só chamadas e contatos prioritários', 'data-scope="local"') +
      swHtml('monitor', !!p.monitor, 'Ligar o monitor', 'FPS, RAM e temperatura por cima do jogo', 'data-scope="local"') +
      swHtml('cross', !!p.cross, 'Mira na tela', '', 'data-scope="local"') +
      swHtml('keepOn', !!p.keepOn, 'Tela sempre ligada', '', 'data-scope="local"') +
      '<div class="lbl">Brilho ao abrir</div><div class="seg" id="gpBright">' + [[-1, 'Não mexer'], [128, '50%'], [191, '75%'], [255, '100%']].map(function (o) { return '<button data-v="' + o[0] + '" class="' + (b === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:14px"><button class="btnp" style="flex:1" id="gpSave">Salvar</button><button class="btng danger" id="gpHide">Tirar da lista</button></div>');
    $('gpBright').onclick = function (e) { var x = e.target.closest('button'); if (!x) return; b = +x.dataset.v; this.querySelectorAll('button').forEach(function (y) { y.classList.toggle('on', y === x); }); };
    $('gpSave').onclick = function () {
      var o = { bright: b };
      document.querySelectorAll('#shBody input.sw').forEach(function (i) { o[i.dataset.k] = i.checked; });
      Native.act('setGameProfile', pkg, JSON.stringify(o));
      g.profile = o; Sheet.close(); render(); toast('Perfil salvo');
    };
    $('gpHide').onclick = function () { Native.act('gameSet', pkg, false); g.list = false; Sheet.close(); render(); };
  }

  function add() {
    if (!Native.hasPro) return toast('Funciona no app Android');
    var all = load(true).filter(function (a) { return !a.list; }).sort(function (a, b) { return a.label.localeCompare(b.label); });
    Sheet.open('Adicionar à lista de jogos', '<input class="fld" id="gmFind" placeholder="Buscar app…"><div class="applist" id="gmAll" style="margin-top:8px"></div>');
    function draw(q) {
      q = (q || '').toLowerCase();
      $('gmAll').innerHTML = all.filter(function (a) { return !q || a.label.toLowerCase().indexOf(q) >= 0; }).slice(0, 80).map(function (a) {
        return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + esc(a.pkg) + '</span></div><button class="btng sm" data-gadd="' + esc(a.pkg) + '">Adicionar</button></div>';
      }).join('') || '<div class="empty">Nada encontrado.</div>';
    }
    draw('');
    $('gmFind').oninput = function () { draw(this.value); };
    $('gmAll').onclick = function (e) {
      var b = e.target.closest('[data-gadd]'); if (!b) return;
      Native.act('gameSet', b.dataset.gadd, true);
      all.forEach(function (a) { if (a.pkg === b.dataset.gadd) a.list = true; });
      b.textContent = 'Adicionado ✓'; b.disabled = true;
      render(true);
    };
  }

  function init() {
    $('gmAdd').onclick = add;
    $('gmGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.play) play(b.dataset.play);
      else if (b.dataset.gprof) profile(b.dataset.gprof);
    });
    $('gmColors').onclick = function () { if (!Native.openSettings('display')) toast('Abre as configurações de tela no app Android'); };
  }

  return { init: init, render: render };
})();

/* =========================================================
   BOOST 4 — Android 14+ e Boost profundo (Orbit Assistente)
   ========================================================= */
var Boost4 = (function () {
  var mode = 'stop', items = [];

  function render() {
    var el = $('bxDeep'); if (!el) return;
    if (!Native.hasPro) { el.innerHTML = note('O Boost profundo funciona no app Android.'); return; }
    var p = Perms.load();
    var info = Native.get('boostInfo') || {};
    var html = '';
    if (p.limited) html += '<div class="warnbox">Seu Android (14 ou mais novo) não deixa nenhum app fechar outros apps direto. O Boost normal aqui só limpa o Orbit. Para fechar apps de verdade, use o <b>Boost profundo</b>: o Orbit Assistente abre cada app nas Configurações e toca em "Forçar parada" por você.</div>';
    else html += '<div class="muted" style="line-height:1.5">O Boost normal fecha só o que o Android deixa. O Boost profundo usa "Forçar parada" em cada app: libera mais, mas o app perde o que estava aberto e não recebe notificações até você abrir de novo.</div>';
    html += Perms.rows(['assist', 'usage']);
    if (!p.assist) html += note('Se aparecer "Configuração restrita" ao ligar o Assistente: abra Configurações > Apps > Orbit Optimizer > ⋮ (três pontos) > "Permitir configurações restritas" e tente de novo.') +
      '<button class="btng sm" data-perm="appInfo" style="margin-top:8px">Abrir a tela do Orbit nas Configurações</button>';
    html += '<div class="acts" style="margin-top:12px"><button class="btnp" id="bxGo">Boost profundo</button><button class="btng" id="bxCache">Limpar cache dos apps</button></div>';
    if (info.last && info.last.at) html += note('Último boost: ' + fmtBytes(info.last.freed) + ' livres em ' + dayHour(info.last.at) + (info.last.limited ? ' (Android 14+: sem efeito em outros apps)' : ''));
    el.innerHTML = html;
    $('bxGo').onclick = function () { deepOpen('stop'); };
    $('bxCache').onclick = function () { deepOpen('cache'); };
  }

  function deepOpen(m) {
    mode = m || 'stop';
    if (!Native.hasPro) return toast('Funciona no app Android');
    var p = Perms.load();
    if (!p.assist || !p.assistConnected) {
      Sheet.open('Ligar o Orbit Assistente', '<div class="muted" style="line-height:1.6">O Assistente faz por você o que você faria à mão em cada app: ' + (mode === 'cache' ? 'Armazenamento → "Limpar cache"' : '"Forçar parada"') + '. Ele só age quando você manda aqui e nunca toca em "Limpar dados" ou "Desinstalar".</div>' +
        Perms.rows(['assist']) + note('1) Toque em Liberar · 2) Toque em "Orbit Assistente" · 3) Ative. Se aparecer "Configuração restrita": Configurações > Apps > Orbit Optimizer > ⋮ > "Permitir configurações restritas".') +
        '<button class="btng sm" data-perm="appInfo" style="margin-top:8px">Abrir a tela do Orbit nas Configurações</button>');
      return;
    }
    var r = Native.get('assistList', mode) || [];
    items = r;
    Sheet.open(mode === 'cache' ? 'Limpar cache de cada app' : 'Boost profundo',
      '<div class="muted" style="margin-bottom:8px">' + (mode === 'cache' ? 'Apps com mais cache primeiro. Marcados: acima de 2 MB.' : 'Apps usados nos últimos 3 dias. Mensagens, ligações, alarme e música vêm desmarcados.') + '</div>' +
      '<div class="acts" style="margin-bottom:6px"><button class="btng sm" id="dpAll">Marcar todos</button><button class="btng sm" id="dpNone">Nenhum</button></div>' +
      '<div class="applist" id="dpList">' + r.map(function (a, i) {
        return '<label class="row dprow"><input type="checkbox" data-dp="' + i + '"' + (a.pre ? ' checked' : '') + '><div class="an"><b>' + esc(a.label) + '</b><span>' +
          (mode === 'cache' ? (a.cache != null ? fmtBytes(a.cache) + ' de cache' : 'cache: precisa do Acesso ao uso') : (a.last ? 'usado ' + dayHour(a.last) : 'sem uso recente')) +
          (a['protected'] ? ' · protegido' : '') + '</span></div></label>';
      }).join('') + '</div>' +
      note('Não mexa no celular enquanto o Assistente trabalha (~' + (mode === 'cache' ? '4' : '2') + ' s por app). Para parar, volte para a tela inicial.') +
      '<button class="optbtn" id="dpRun">Começar</button>');
    $('dpAll').onclick = function () { document.querySelectorAll('[data-dp]').forEach(function (c) { c.checked = true; }); };
    $('dpNone').onclick = function () { document.querySelectorAll('[data-dp]').forEach(function (c) { c.checked = false; }); };
    $('dpRun').onclick = function () {
      var pk = [];
      document.querySelectorAll('[data-dp]').forEach(function (c) { if (c.checked) pk.push(items[+c.dataset.dp].pkg); });
      if (!pk.length) return toast('Marque pelo menos um app');
      if (!Native.act('assistRun', mode, JSON.stringify(pk))) return toast('O Assistente está ocupado ou desligado');
      Sheet.close();
      toast('Assistente começando: ' + pk.length + ' apps');
    };
  }

  /** Volta do Assistente: mostra o resultado medido. */
  function assistResult() {
    var s = Native.get('assistStatus') || {};
    var r = s.state === 'idle' ? s.last : s;
    if (!r || !r.mode) return;
    var cache = r.mode === 'cache';
    Sheet.open(cache ? 'Cache limpo' : 'Boost profundo concluído',
      '<div class="bigval">' + (cache ? fmtBytes(r.storageFreed) : fmtBytes(r.memFreed)) + '<small> ' + (cache ? 'de espaço liberado' : 'de RAM livre a mais') + '</small></div>' +
      kv(cache ? 'Caches limpos' : 'Apps fechados', r.ok) + kv('Já estavam limpos/fechados', r.skipped) + (r.failed ? kv('Não deu', r.failed, 'warn') : '') +
      kv('Tempo', fmtNum(r.ms / 1000, 0) + ' s') + (r.reason ? kv('Parou', r.reason, 'warn') : '') +
      note('Valores medidos antes e depois. A RAM livre muda sozinha com o tempo; o Android reabre alguns serviços sozinho.'));
  }

  return { render: render, deepOpen: deepOpen, assistResult: assistResult };
})();
