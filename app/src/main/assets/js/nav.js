/* =========================================================
   nav.js — barra lateral, troca de telas, busca rápida (Ctrl+K)
   e atalhos de teclado
   ========================================================= */

var PAGES = [
  // id, nome, subtítulo, ícone, seção
  ['home', 'Início', 'Leitura ao vivo do aparelho', 'home', 'Principal'],
  ['clean', 'Limpeza', 'Lixo, duplicados e cache dos apps', 'clean', 'Principal'],
  ['boost', 'Boost', 'Libera RAM de verdade', 'boost', 'Principal'],
  ['monitor', 'Monitor', 'FPS e desempenho por cima dos jogos', 'monitor', 'Principal'],
  ['game', 'Modo Jogo', 'Seus jogos com boost, perfil e sessões', 'game', 'Principal'],
  ['perf', 'Desempenho', 'Game Boost, temperaturas e histórico', 'perf', 'Principal'],
  ['net', 'Rede', 'Limpeza e diagnóstico da conexão', 'net', 'Principal'],
  ['legacy', 'Orbit Legacy', 'Varredura do que atrapalha e esquenta', 'scan', 'Principal'],
  ['funcs', 'Funções', '165 funções em 15 categorias', 'funcs', 'Ferramentas'],
  ['auto', 'Automação', 'Rotinas, alertas, perfis e atalhos', 'auto', 'Ferramentas'],
  ['hw', 'Hardware e BIOS', 'Passo a passo para PC · Pro', 'chip', 'Guias'],
  ['plans', 'Planos', 'Seu acesso', 'plans', 'Conta'],
  ['about', 'Sobre', 'Versão e atalhos', 'about', 'Conta']
];
var curPage = 'home';

function buildNav() {
  var html = '', sec = '';
  PAGES.forEach(function (p, i) {
    if (p[4] !== sec) { sec = p[4]; html += '<div class="side-sec">' + sec + '</div>'; }
    var locked = FEATURES[p[0]] && !canUse(p[0]);
    html += '<button class="nav-item' + (p[0] === curPage ? ' on' : '') + (locked ? ' locked' : '') + '" data-tab="' + p[0] + '" data-tip="' + p[1] + (locked ? ' · ' + PLANLBL[FEATURES[p[0]].plan] : '') + '" aria-label="' + p[1] + '">' +
      svgIcon(p[3], 20) + '<span class="nl">' + p[1] + '</span>' +
      (locked ? '<span class="nlock" title="Plano ' + PLANLBL[FEATURES[p[0]].plan] + '">' + svgIcon('lock', 13) + '</span>'
        : p[0] === 'funcs' ? '<span class="ncount" id="navFnCount"></span>'
        : i < 9 ? '<span class="nk kbd">Alt ' + (i + 1) + '</span>' : '') +
      (FEATURES[p[0]] ? '<span class="nlockdot"></span>' : '') + '</button>';
  });
  $('navItems').innerHTML = '<div id="navPill"></div>' + html;
  // ordem da animação de entrada do menu
  var k = 0;
  document.querySelectorAll('#side .side-head, #side .side-search, #side .side-sec, #side .nav-item, #side .side-foot')
    .forEach(function (el) { el.style.setProperty('--i', k++); });
}

/** Leva a pílula verde até o item ativo. */
function movePill() {
  var pill = $('navPill'), on = document.querySelector('.nav-item.on');
  if (!pill || !on) return;
  pill.style.height = on.offsetHeight + 'px';
  pill.style.transform = 'translate3d(0,' + on.offsetTop + 'px,0)';
}
addEventListener('resize', function () { requestAnimationFrame(movePill); });

/* =========================================================
   BLOQUEIO POR PLANO — cada tela com data-feature mostra um
   cartão de "recurso do plano X" enquanto o plano não cobre
   ========================================================= */
function applyGate(section) {
  if (!section) return;
  var f = section.getAttribute('data-feature'); if (!f) return;
  var locked = !canUse(f), info = FEATURES[f];
  var gate = section.querySelector(':scope > .gatecard');
  if (locked && !gate) {
    gate = document.createElement('div');
    gate.className = 'card gatecard';
    section.insertBefore(gate, section.firstChild);
  }
  if (gate) {
    gate.innerHTML = '<div class="gicon">' + svgIcon('lock', 26) + '</div><div class="gtitle">' + esc(info.name) + ' é do plano ' + PLANLBL[info.plan] + '</div>' +
      '<div class="gdesc">' + esc(info.desc) + '. Ative uma key ' + PLANLBL[info.plan] + ' ou superior para liberar.</div>' +
      '<button class="btnp gbtn" data-goplans="1">Ativar key</button>';
  }
  section.classList.toggle('is-locked', locked);
}
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-goplans]');
  if (b) { setPage('plans'); setTimeout(function () { $('keyInput').focus(); }, 350); }
});

/** Leva para Planos explicando qual plano libera o recurso. */
function askUpgrade(feature) {
  var info = FEATURES[feature];
  toast(info.name + ': disponível no plano ' + PLANLBL[info.plan]);
  setPage(feature === 'perf' ? 'perf' : feature);
}

/** Faz os blocos da tela subirem em sequência. */
function animateIn(section) {
  var items = section.querySelectorAll(':scope > *, :scope > .grid > *, :scope > #hwBody > *, :scope > #hwGuide > *');
  var k = 0;
  items.forEach(function (el) {
    if (el.classList.contains('grid') || el.id === 'hwBody' || el.id === 'hwGuide') return;
    el.classList.remove('rise'); el.style.setProperty('--i', Math.min(k++, 12));
  });
  void section.offsetWidth; // reinicia a animação
  items.forEach(function (el) { if (!el.classList.contains('grid') && el.id !== 'hwBody' && el.id !== 'hwGuide') el.classList.add('rise'); });
}

function setPage(id) {
  var p = PAGES.filter(function (x) { return x[0] === id; })[0]; if (!p) return;
  curPage = id;
  document.querySelectorAll('.nav-item').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === id); });
  document.querySelectorAll('.page').forEach(function (s) { s.classList.toggle('on', s.id === 'p-' + id); });
  $('pageTitle').textContent = p[1]; $('pageSub').textContent = p[2];
  var ttl = document.querySelector('.top .ttl'); ttl.classList.remove('swap'); void ttl.offsetWidth; ttl.classList.add('swap');
  $('main').scrollTop = 0;
  applyGate($('p-' + id));
  movePill();
  animateIn($('p-' + id));
  if (id === 'home') refreshDash();
  if (id === 'game' && canUse('game')) { initGame(); Games.render(); }
  if (id === 'clean' && canUse('clean')) Clean.enter();
  if (id === 'monitor' && canUse('monitor')) Mon.enter();
  if (id === 'auto' && canUse('auto')) Auto.render();
  if (id === 'boost') Boost4.render();
  if (id === 'funcs') renderFuncs();
  if (id === 'perf') { renderTemps(); renderHistory(); }
  if (id === 'net') initNet();
  if (id === 'hw') renderHw();
  Store.set('orbit_page', id);
}

$('navItems').addEventListener('click', function (e) {
  var b = e.target.closest('.nav-item'); if (b) setPage(b.dataset.tab);
});
$('sideUser').addEventListener('click', function () { setPage('plans'); setTimeout(function () { $('keyInput').focus(); }, 350); });

/* ---------- recolher a barra (desktop) ---------- */
function setMini(on) { $('app').classList.toggle('mini', on); Store.set('orbit_side_mini', on); }
$('sideCollapse').addEventListener('click', function () { setMini(!$('app').classList.contains('mini')); });

/* ---------- dica ao passar o mouse quando a barra está só com ícones ---------- */
(function () {
  var tip = $('tip');
  function railMode() { return !isDesk() || $('app').classList.contains('mini'); }
  $('side').addEventListener('mouseover', function (e) {
    var b = e.target.closest('[data-tip]'); if (!b || !railMode()) return;
    var r = b.getBoundingClientRect();
    tip.textContent = b.dataset.tip; tip.style.left = (r.right + 10) + 'px'; tip.style.top = (r.top + r.height / 2 - 14) + 'px';
    tip.classList.add('show');
  });
  $('side').addEventListener('mouseout', function () { tip.classList.remove('show'); });
})();

/* =========================================================
   BUSCA RÁPIDA — telas, ações e as 165 funções
   ========================================================= */
var Palette = (function () {
  var items = [], sel = 0;
  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function entries() {
    var list = PAGES.map(function (p, i) { return { g: 'Telas', t: p[1], s: p[2], ic: String(i + 1), run: function () { setPage(p[0]); } }; });
    list.push({ g: 'Ações', t: 'Otimizar agora', s: 'Boost + cache + nova nota', ic: '⚡', run: function () { ACTIONS.optimize(); } });
    list.push({ g: 'Ações', t: 'Pontuação Orbit', s: 'Benchmark completo', ic: '★', run: function () { TOOLS.bscore(); } });
    list.push({ g: 'Ações', t: 'Resgatar key', s: 'Ativar plano com a key recebida', ic: '⚿', run: function () { setPage('plans'); setTimeout(function () { $('keyInput').focus(); }, 350); } });
    list.push({ g: 'Ações', t: 'Exportar relatório', s: 'Ficha completa do aparelho', ic: '↗', run: function () { ACTIONS.report(); } });
    ALL.forEach(function (f) {
      list.push({ g: 'Funções', t: f.n, s: f.catName + ' · ' + f.d + ' · ' + KIND[f.kind][0] + (fnUnlocked(f) ? '' : ' · ' + TIERL[f.tier][0]), ic: ('00' + f.num).slice(-3), run: function () { runFunction(f); } });
    });
    return list;
  }

  function render(q) {
    var nq = norm(q || ''), all = entries();
    items = !nq ? all.filter(function (e) { return e.g !== 'Funções'; })
      : all.filter(function (e) { return norm(e.t + ' ' + e.s).indexOf(nq) >= 0; }).slice(0, 40);
    sel = 0;
    var html = '', g = '';
    items.forEach(function (e, i) {
      if (e.g !== g) { g = e.g; html += '<div class="palgrp">' + g + '</div>'; }
      html += '<div class="palit' + (i === sel ? ' sel' : '') + '" data-i="' + i + '"><div class="pi">' + esc(e.ic) + '</div><div class="pt"><b>' + esc(e.t) + '</b><span>' + esc(e.s) + '</span></div></div>';
    });
    $('palRes').innerHTML = html || '<div class="empty">Nada encontrado</div>';
  }
  function move(d) {
    if (!items.length) return;
    sel = (sel + d + items.length) % items.length;
    document.querySelectorAll('.palit').forEach(function (el) { el.classList.toggle('sel', +el.dataset.i === sel); });
    var el = document.querySelector('.palit.sel'); if (el) el.scrollIntoView({ block: 'nearest' });
  }
  function pick(i) { var e = items[i]; close(); if (e) e.run(); }
  function open() { if (!$('app').classList.contains('on')) return; $('pal').classList.add('show'); $('palInput').value = ''; render(''); setTimeout(function () { $('palInput').focus(); }, 30); }
  function close() { $('pal').classList.remove('show'); }

  $('palInput').addEventListener('input', function () { render(this.value); });
  $('palInput').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
  });
  $('palRes').addEventListener('click', function (e) { var it = e.target.closest('.palit'); if (it) pick(+it.dataset.i); });
  $('pal').addEventListener('click', function (e) { if (e.target === $('pal')) close(); });
  return { open: open, close: close, isOpen: function () { return $('pal').classList.contains('show'); } };
})();

$('sideSearch').addEventListener('click', Palette.open);
$('topSearch').addEventListener('click', Palette.open);

/* ---------- fechar janelas ---------- */
$('shClose').addEventListener('click', function () { Sheet.close(); });
$('sheetov').addEventListener('click', function (e) { if (e.target === $('sheetov')) Sheet.close(); });
$('devov').addEventListener('click', function (e) { if (e.target === $('devov')) closeDev(); });

/* ---------- atalhos de teclado ---------- */
document.addEventListener('keydown', function (e) {
  if (!$('app').classList.contains('on')) return;
  var typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); Palette.isOpen() ? Palette.close() : Palette.open(); return; }
  if (e.key === 'Escape') {
    if (Palette.isOpen()) Palette.close();
    else if ($('fs').classList.contains('show')) $('fsClose').click();
    else if (Sheet.isOpen()) Sheet.close();
    else closeDev();
    return;
  }
  if (typing) return;
  if (e.altKey && e.key >= '1' && e.key <= '9' && PAGES[+e.key - 1]) { e.preventDefault(); setPage(PAGES[+e.key - 1][0]); }
  else if (e.key === '[' && isDesk()) setMini(!$('app').classList.contains('mini'));
  else if (e.key === '/') { e.preventDefault(); Palette.open(); }
});
