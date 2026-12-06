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
    var html = p.limited
      ? '<div class="warnbox">Seu Android (14 ou mais novo) não deixa nenhum app fechar outros apps direto. O Boost profundo te leva app por app na tela do sistema: é só tocar em "Forçar parada" e voltar.</div>'
      : '<div class="muted" style="line-height:1.5">O Boost normal fecha o que o Android deixa. O Boost profundo te leva na tela de cada app para "Forçar parada" ou "Limpar cache": libera mais, mas o app perde o que estava aberto.</div>';
    html += Perms.rows(['usage']);
    html += '<div class="acts" style="margin-top:12px"><button class="btnp" id="bxGo">Boost profundo</button><button class="btng" id="bxCache">Limpar cache dos apps</button></div>';
    el.innerHTML = html;
    $('bxGo').onclick = function () { deepOpen('stop'); };
    $('bxCache').onclick = function () { deepOpen('cache'); };
  }

  /** Modo guiado: abre a tela de cada app no sistema; o usuário toca no botão. */
  function deepOpen(m) {
    mode = m || 'stop';
    if (!Native.hasPro) return toast('Funciona no app Android');
    var r = Native.get('assistList', mode) || [];
    items = r.filter(function (a) { return !a['protected']; });
    var cache = mode === 'cache';
    Sheet.open(cache ? 'Limpar cache app por app' : 'Boost profundo',
      '<div class="muted" style="line-height:1.55;margin-bottom:8px">Toque em <b>Abrir</b> → no sistema toque em <b>' + (cache ? 'Armazenamento → Limpar cache' : 'Forçar parada → OK') + '</b> → volte. O app fica marcado ✓.' +
      (cache ? ' Os com mais cache vêm primeiro.' : ' Os usados por último vêm primeiro; mensagens, ligações e alarme ficaram fora.') + '</div>' +
      '<div class="applist" id="dpList">' + (items.map(function (a, i) {
        return '<div class="row dprow" id="dp' + i + '"><div class="an"><b>' + esc(a.label) + '</b><span>' +
          (cache ? (a.cache != null ? fmtBytes(a.cache) + ' de cache' : 'libere o Acesso ao uso para ver o cache') : (a.last ? 'usado ' + dayHour(a.last) : 'sem uso recente')) +
          '</span></div><button class="btnp sm" data-dpo="' + i + '">Abrir</button></div>';
      }).join('') || '<div class="empty">Nenhum app na lista.</div>') + '</div>' +
      note('Sem root, o Android só deixa fechar outro app pela tela dele no sistema. O Orbit abre a tela certa e marca o que você já fez.'));
    $('dpList').onclick = function (e) {
      var b = e.target.closest('[data-dpo]'); if (!b) return;
      var a = items[+b.dataset.dpo];
      Native.act('openApp', a.pkg);
      b.textContent = 'Feito ✓'; b.className = 'btng sm';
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
