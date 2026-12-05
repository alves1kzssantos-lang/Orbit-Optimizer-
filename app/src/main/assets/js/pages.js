/* =========================================================
   pages.js — Início, Funções, Modo Jogo, Boost, Planos, Sobre
   e o DEVMODE
   ========================================================= */

var devUnlocked = false;           // DEVMODE libera tudo só nesta sessão
var curCat = 'mem', fFilter = '';
var hist = { ram: [], cpu: [], hz: [], bat: [], temp: [] };
var dashTimer = null;

function fnUnlocked(f) { return devUnlocked || planRank(f.tier) <= planRank(cur.plan); }

/* =========================================================
   ÍNDICE ORBIT — nota 0–100 a partir de leituras reais
   RAM livre (30) · espaço livre (25) · temperatura (25) · bateria (20)
   ========================================================= */
function computeScore() {
  var m = Native.get('memory'), s = Native.get('storage'), b = Native.get('battery'), t = Native.get('thermal');
  if (!m || !s || !b) return { score: null, parts: [] };
  var ram = clamp((m.avail / m.total) / 0.40, 0, 1) * 30;
  var sto = clamp((s.free / s.total) / 0.25, 0, 1) * 25;
  var tc = b.tempC != null ? b.tempC : 35;
  var heat = clamp((45 - tc) / 10, 0, 1) * 25;
  if (t && t.status != null && t.status >= 2) heat *= 0.5;
  var bat = (b.health === 2 || !b.health ? 20 : 10) * ((b.level || 0) > 15 ? 1 : 0.6);
  return {
    score: Math.round(ram + sto + heat + bat),
    parts: [['RAM', ram, 30], ['Espaço', sto, 25], ['Temperatura', heat, 25], ['Bateria', bat, 20]]
  };
}

function renderScore(animate) {
  var sc = computeScore();
  var el = $('score');
  if (sc.score == null) {
    el.textContent = '—';
    $('scoreParts').innerHTML = '<span>Abra no app Android para calcular</span>';
    return sc;
  }
  if (animate) countUp(el, sc.score, 900); else el.textContent = sc.score;
  $('scoreParts').innerHTML = sc.parts.map(function (p) { return '<span>' + p[0] + ' <b>' + Math.round(p[1]) + '</b>/' + p[2] + '</span>'; }).join('');
  var d = new Date(); $('scoreWhen').textContent = 'agora · ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  return sc;
}

/* =========================================================
   INÍCIO — painel ao vivo
   ========================================================= */
var TILES = [
  ['cpu', 'CPU', 'MHz', 'cpu'],
  ['hz', 'Tela', 'Hz', 'screen'],
  ['bat', 'Bateria', '%', 'bat'],
  ['temp', 'Temperatura', '°C', 'temp']
];

function buildTiles() {
  $('tiles').innerHTML = TILES.map(function (t) {
    return '<div class="tile"><div class="tl">' + svgIcon(t[3], 16) + t[1] + '</div><div class="tv"><span id="tv-' + t[0] + '">—</span><small> ' + t[2] + '</small></div><div class="tsub" id="ts-' + t[0] + '"></div><svg class="spark" id="sp-' + t[0] + '" viewBox="0 0 120 26" preserveAspectRatio="none"></svg></div>';
  }).join('');
}

function pushHist(k, v) { hist[k].push(v); if (hist[k].length > 30) hist[k].shift(); }

function refreshDash() {
  var m = Native.get('memory'), c = Native.get('cpu'), d = Native.get('display'), b = Native.get('battery');

  if (m) {
    var used = m.total - m.avail, pct = used / m.total * 100;
    $('ramp').textContent = fmtNum(pct);
    $('ramring').style.strokeDashoffset = 251.3 * (1 - pct / 100);
    $('ramUsed').innerHTML = esc(fmtBytes(used)).replace(/ (\w+)$/, ' <small style="font-size:13px;color:var(--mut)">$1</small>');
    $('ramTotal').textContent = 'de ' + fmtBytes(m.total) + ' em uso';
    $('ramFree').textContent = fmtBytes(m.avail) + ' livres';
    pushHist('ram', pct); drawSpark($('ramSpark'), hist.ram);
  } else {
    $('ramTotal').textContent = 'disponível no app Android';
  }

  var mhz = null;
  if (c && c.perCore && c.perCore.length) {
    var vals = c.perCore.map(function (k) { return k.cur; }).filter(function (v) { return v != null; });
    if (vals.length) mhz = Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length / 1000);
  }
  setTile('cpu', mhz, c ? c.cores + ' núcleos' + (mhz == null && Native.isNative ? ' · clock bloqueado' : '') : '');
  setTile('hz', d && d.refreshHz ? Math.round(d.refreshHz) : null, d && d.modes && d.modes.length > 1 ? 'até ' + Math.round(Math.max.apply(null, d.modes)) + ' Hz' : '');
  setTile('bat', b && b.level != null ? b.level : null, b ? (BAT_STATUS[b.status] || '') : '');
  setTile('temp', b && b.tempC != null ? b.tempC : null, 'bateria', 1);

  var live = Native.isNative;
  $('srcPill').textContent = live ? 'AO VIVO' : 'PRÉVIA';
  $('srcPill').classList.toggle('live', live);
}

function setTile(k, v, sub, dec) {
  var el = $('tv-' + k); if (!el) return;
  var txt = v == null ? '—' : fmtNum(v, dec || 0);
  if (el.textContent !== txt && el.textContent !== '—') { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
  el.textContent = txt;
  $('ts-' + k).textContent = sub || '';
  if (v != null) { pushHist(k, v); drawSpark($('sp-' + k), hist[k]); }
}

function startDash() {
  stopDash();
  refreshDash(); renderScore(true);
  dashTimer = setInterval(function () {
    if (!$('app').classList.contains('on') || document.hidden) return;
    if ($('p-home').classList.contains('on')) refreshDash();
    else if ($('p-perf').classList.contains('on')) renderTemps();
  }, 2000);
}
function stopDash() { clearInterval(dashTimer); dashTimer = null; }

/* ---------- Otimizar agora (passos reais) ---------- */
var optRun = false;
function runOptimize() {
  if (optRun) return;
  if (!Native.isNative) return toast('A otimização funciona no app Android.');
  optRun = true;
  var btn = $('optbtn'), fill = $('optfill'), step = $('optstep');
  btn.disabled = true; btn.textContent = 'Otimizando…';
  $('optprog').classList.remove('hidden');
  var before = renderScore(false).score, cacheFreed = 0;
  function at(p, txt) { fill.style.width = p + '%'; step.textContent = txt; }
  at(10, 'Lendo memória do sistema…');
  setTimeout(function () {
    at(35, 'Encerrando apps em segundo plano…');
    doBoost(function (r) {
      at(75, 'Limpando cache do Orbit…');
      var c = Native.act('clearOwnCache'); cacheFreed = c ? c.freed : 0;
      setTimeout(function () {
        at(100, 'Concluído ✓');
        var after = renderScore(true).score;
        refreshDash();
        $('resTitle').textContent = 'Otimização concluída';
        $('resMsg').textContent = (r && r.freed != null ? fmtBytes(r.freed) + ' de RAM liberados' : 'RAM verificada') +
          ' · ' + fmtBytes(cacheFreed) + ' de cache' +
          (before != null && after != null ? ' · Índice ' + before + ' → ' + after : '');
        setTimeout(function () {
          $('optprog').classList.add('hidden'); fill.style.width = '0';
          btn.disabled = false; btn.innerHTML = svgIcon('boost', 18) + ' Otimizar de novo';
          optRun = false;
        }, 1400);
      }, 500);
    });
  }, 400);
}

/* =========================================================
   FUNÇÕES
   ========================================================= */
function buildChips() {
  $('chips').innerHTML = CATS.map(function (c) {
    return '<button class="chip' + (c[0] === curCat ? ' on' : '') + '" data-cat="' + c[0] + '">' + esc(c[1]) + '</button>';
  }).join('');
  $('legend').innerHTML = ['i', 'a', 't', 'p', 'o', 's', 'x'].filter(function (k) { return ALL.some(function (f) { return f.kind === k; }); }).map(function (k) {
    return '<span class="pill" style="background:' + KIND[k][1] + ';color:' + KIND[k][2] + '">' + KIND[k][0] + '</span>';
  }).join('');
}
$('chips').addEventListener('click', function (e) {
  var b = e.target.closest('.chip'); if (!b) return;
  curCat = b.dataset.cat; buildChips(); renderFuncs();
});
$('fsearch').addEventListener('input', function () { fFilter = this.value.trim().toLowerCase(); renderFuncs(); });

function renderFuncs() {
  var cat = CATS.filter(function (c) { return c[0] === curCat; })[0];
  $('catTitle').textContent = cat ? cat[1] : '';
  var items = ALL.filter(function (f) {
    return f.cat === curCat && (!fFilter || (f.n + ' ' + f.d).toLowerCase().indexOf(fFilter) >= 0);
  });
  var used = Store.get('orbit_used', {});
  $('flist').innerHTML = items.map(function (f, i) {
    var unl = fnUnlocked(f), soon = f.kind === 'x', K = KIND[f.kind], T = TIERL[f.tier];
    var right = !unl
      ? '<svg class="lock" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
      : '<button class="frun" data-fid="' + f.id + '"' + (soon ? ' disabled' : '') + '>' + K[3] + '</button>';
    return '<div class="fr' + (!unl || soon ? ' off' : '') + (used[f.id] && unl ? ' done' : '') + '" style="animation-delay:' + (i * 0.02) + 's">' +
      '<div class="fnum">' + ('00' + f.num).slice(-3) + '</div><div class="fbody"><div class="ffn">' + esc(f.n) + '</div><div class="fdd">' + esc(f.d) + '</div>' +
      '<span class="fb" style="background:' + K[1] + ';color:' + K[2] + '">' + K[0] + '</span><span class="fb" style="background:' + T[1] + ';color:' + T[2] + '">' + T[0] + '</span></div>' + right + '</div>';
  }).join('') || '<div class="empty">Nada encontrado nesta categoria.</div>';
  $('availCount').textContent = ALL.filter(fnUnlocked).length;
}
$('flist').addEventListener('click', function (e) {
  var b = e.target.closest('.frun'); if (!b || b.disabled) return;
  runFunction(ALL.filter(function (f) { return f.id === b.dataset.fid; })[0]);
  setTimeout(renderFuncs, 50);
});

/* =========================================================
   BOOST
   ========================================================= */
var boostRun = false;
$('boostbtn').addEventListener('click', function () {
  if (boostRun) return;
  if (!Native.isNative) return toast('O Boost funciona no app Android.');
  if (Perms.load().limited) { Boost4.deepOpen('stop'); return; }
  boostRun = true;
  var btn = this; btn.disabled = true; $('boostsub').textContent = 'medindo…';
  doBoost(function (r) {
    var c = Native.act('clearOwnCache');
    $('b-ram').textContent = r && r.freed != null ? fmtBytes(r.freed) : '—';
    $('b-apps').textContent = r ? r.apps : '—';
    $('b-cache').textContent = c ? fmtBytes(c.freed) : '—';
    $('boostsub').textContent = 'concluído ✓';
    setTimeout(function () { btn.disabled = false; $('boostsub').textContent = 'toque para turbinar'; boostRun = false; }, 1500);
  });
});

function renderLastBoost() {
  var l = Store.get('orbit_last_boost', null);
  if (l) $('boostNote').textContent = 'Último boost: ' + fmtBytes(l.freed) + ' liberados em ' + new Date(l.at).toLocaleString('pt-BR') + '. O Boost encerra apps em segundo plano e mede a RAM livre antes e depois.';
}

/* =========================================================
   MODO JOGO · prévia de saturação (igual à 1.0)
   ========================================================= */
var gameInit = false, dragC = false;
function drawScene(cv) {
  var ctx = cv.getContext('2d'), w = cv.width = 1024, h = cv.height = 576;
  var sky = ctx.createLinearGradient(0, 0, 0, h * .7); sky.addColorStop(0, '#2ea6e8'); sky.addColorStop(1, '#bfe3f2'); ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(w * .78, h * .2, h * .08, 0, 7); ctx.fill();
  ctx.fillStyle = '#6fae3e'; ctx.beginPath(); ctx.moveTo(0, h * .62); ctx.bezierCurveTo(w * .3, h * .5, w * .6, h * .72, w, h * .58); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
  var cols = ['#e24a4a', '#e8913a', '#e8d23a', '#4ab0e8', '#8a5ae8'];
  for (var i = 0; i < 6; i++) {
    var bx = w * (.08 + i * .15), bw = w * .1, bh = h * (.2 + ((i * 37) % 5) * .06);
    ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(bx, h * .62 - bh, bw, bh);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    for (var y = 0; y < 4; y++) for (var x = 0; x < 2; x++) ctx.fillRect(bx + bw * .2 + x * bw * .4, h * .62 - bh + bh * .15 + y * bh * .2, bw * .2, bh * .1);
  }
  ctx.fillStyle = '#3a3f45'; ctx.fillRect(0, h * .62, w, h * .38);
  ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = h * .012; ctx.setLineDash([h * .05, h * .04]); ctx.beginPath(); ctx.moveTo(0, h * .82); ctx.lineTo(w, h * .82); ctx.stroke(); ctx.setLineDash([]);
}
function applySat() {
  var v = parseInt($('satslider').value, 10);
  $('cafter').style.filter = 'saturate(' + (1 + v / 100 * 1.5) + ') contrast(' + (1 + v / 100 * 0.18) + ') brightness(' + (1 + v / 100 * 0.05) + ')';
  $('intval').textContent = v; $('aftertag').textContent = 'DEPOIS +' + v + '%';
  $('intlabel').textContent = v <= 25 ? 'Suave' : (v <= 50 ? 'Equilibrado' : (v <= 75 ? 'Vívido' : 'Intenso'));
  document.querySelectorAll('#presets .preset').forEach(function (p) { p.classList.toggle('on', parseInt(p.dataset.v, 10) === v); });
}
function setDiv(pct) {
  pct = clamp(pct, 2, 98);
  $('cafter').style.clipPath = 'inset(0 0 0 ' + pct + '%)'; $('divd').style.left = pct + '%'; $('knob').style.left = pct + '%';
}
function initGame() {
  if (gameInit) return; gameInit = true;
  drawScene($('cbefore')); drawScene($('cafter'));
  var pr = [['Suave', '+25% · leve', 25], ['Equilibrado', '+50% · pra maioria', 50], ['Vívido', '+75% · cores fortes', 75], ['Intenso', '+100% · máximo', 100]];
  $('presets').innerHTML = pr.map(function (p) { return '<div class="preset" data-v="' + p[2] + '"><div style="font-weight:700;font-size:13px">' + p[0] + '</div><div class="muted">' + p[1] + '</div></div>'; }).join('');
  $('presets').addEventListener('click', function (e) { var p = e.target.closest('.preset'); if (p) { $('satslider').value = p.dataset.v; applySat(); } });
  $('satslider').oninput = applySat; applySat(); setDiv(50);
  var cmp = $('cmp');
  function move(e) { var r = cmp.getBoundingClientRect(); setDiv((e.clientX - r.left) / r.width * 100); }
  cmp.addEventListener('pointerdown', function (e) { dragC = true; move(e); });
  window.addEventListener('pointermove', function (e) { if (dragC) move(e); });
  window.addEventListener('pointerup', function () { dragC = false; });
}

/* =========================================================
   PLANOS e SOBRE
   ========================================================= */
/* =========================================================
   PLANOS — o que cada plano libera e ativação da key
   ========================================================= */
var PLAN_INFO = [
  ['free', 'Orbit Free', 'Sem key', '5', ['Início ao vivo', 'Boost de RAM', '5 funções'], ''],
  ['sig', 'Orbit Signature', 'Por dias', '50', ['Tudo do Free', 'Limpeza real do armazenamento', 'Rede: limpeza e diagnóstico', 'Orbit Legacy', '50 funções'], ''],
  ['prm', 'Orbit Premium', 'Por dias', '90', ['Tudo do Signature', 'Monitor de FPS por cima dos jogos', 'Modo Jogo com perfil por jogo', 'Automação, alertas e perfis', 'Desempenho e Game Boost', 'Hardware e BIOS', '90 funções'], 'prm'],
  ['ult', 'Orbit Ultimate', 'Permanente', '165', ['Tudo do Premium', 'As 165 funções', 'Sem prazo de validade'], 'ult']
];

function renderPlans() {
  $('planName').textContent = PLANLBL[cur.plan];
  $('planDays').textContent = cur.plan === 'free' ? 'sem key' : (cur.permanent ? 'permanente' : cur.days + ' dia(s) restantes');
  var own = $('keyOwner');
  if (cur.plan !== 'free') {
    own.classList.remove('hidden');
    own.innerHTML = cur.master
      ? 'Chave mestre ativa · plano <b>Dev</b> · acesso total e DEVMODE'
      : 'Plano <b>' + PLANLBL[cur.plan] + '</b> ativo · ' + (cur.permanent ? 'permanente' : 'vence em ' + cur.days + ' dia(s)') +
        '<br><span class="muted">Key ' + esc(maskKey(cur.key)) + ' · ID ' + cur.keyId + '</span>';
  } else own.classList.add('hidden');
  $('keyRemove').classList.toggle('hidden', cur.plan === 'free');
  $('nameInput').value = Store.get('orbit_name', '');
  var P = PLAN_INFO.slice();
  if (cur.plan === 'dev') P.push(['dev', 'Orbit Dev', 'Chave mestre', 'Tudo', ['Acesso total', 'DEVMODE'], 'dev']);
  $('pgrid').innerHTML = P.map(function (p) {
    var mine = p[0] === cur.plan, have = planRank(cur.plan) >= planRank(p[0]);
    return '<div class="pcard ' + p[5] + (mine ? ' cur' : '') + '"><div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1"><div style="font-size:17px;font-weight:800">' + p[1] +
      (mine ? ' <span class="pill" style="background:rgba(57,228,107,.16);color:var(--greenl);vertical-align:middle">SEU PLANO</span>' : '') + '</div><div class="muted">' + p[2] + '</div></div>' +
      '<div style="text-align:right"><div style="font-size:16px;font-weight:800">' + p[3] + '</div><div class="muted" style="font-size:10px">funções</div></div></div>' +
      '<ul class="pfeat">' + p[4].map(function (f) { return '<li class="' + (have ? 'on' : '') + '">' + esc(f) + '</li>'; }).join('') + '</ul></div>';
  }).join('');
}

/* ---------- ativar key ---------- */
function redeemKey() {
  var btn = $('keyRedeem'), msg = $('keyMsg'), before = cur.plan;
  btn.disabled = true; msg.style.color = 'var(--mut)'; msg.textContent = 'Conferindo…';
  // deixa a tela mostrar "Conferindo…" antes do cálculo (a chave mestre leva um instante)
  setTimeout(function () {
    License.activate($('keyInput').value, function (ok, text) {
      btn.disabled = false;
      msg.style.color = ok ? 'var(--greenl)' : 'var(--red)'; msg.textContent = text;
      if (!ok) { var k = $('keyInput'); k.classList.remove('shake'); void k.offsetWidth; k.classList.add('shake'); return; }
      $('keyInput').value = '';
      applyUser();
      showUnlock(before);
    });
  }, 60);
}
$('keyRedeem').addEventListener('click', redeemKey);
$('keyInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') redeemKey(); });
$('keyPaste').addEventListener('click', function () {
  if (navigator.clipboard && navigator.clipboard.readText) {
    navigator.clipboard.readText().then(function (t) { $('keyInput').value = t.trim(); }).catch(function () { $('keyInput').focus(); toast('Segure no campo e toque em Colar'); });
  } else { $('keyInput').focus(); toast('Segure no campo e toque em Colar'); }
});
$('keyRemove').addEventListener('click', function () {
  License.remove(); applyUser(); $('keyMsg').textContent = ''; toast('Key removida. Plano Free.');
});
$('nameSave').addEventListener('click', function () {
  License.setName($('nameInput').value); applyUser(); toast('Nome salvo');
});

/* ---------- tela de "plano liberado" ---------- */
function showUnlock(beforePlan) {
  var plan = cur.plan, unlocked = [];
  Object.keys(FEATURES).forEach(function (k) {
    var f = FEATURES[k];
    if (planRank(plan) >= planRank(f.plan) && planRank(beforePlan) < planRank(f.plan)) unlocked.push(f.name);
  });
  var n = ALL.filter(fnUnlocked).length;
  $('ulPlan').textContent = PLANLBL[plan] + ' ativado';
  $('ulSub').textContent = n + ' funções liberadas' + (cur.permanent ? ' · permanente' : ' · ' + cur.days + ' dia(s)');
  $('ulList').innerHTML = (unlocked.length ? unlocked : ['Seu plano já está ativo']).map(function (t, i) {
    return '<div style="animation-delay:' + (0.55 + i * 0.12) + 's"><span>✓</span>' + esc(t) + '</div>';
  }).join('');
  var sp = '';
  for (var i = 0; i < 18; i++) {
    sp += '<i style="--a:' + (i * 20) + 'deg;--d:' + (90 + (i % 3) * 40) + 'px;animation-delay:' + (0.15 + (i % 6) * 0.04) + 's"></i>';
  }
  $('ulSparks').innerHTML = sp;
  var u = $('unlock'); u.classList.remove('show'); void u.offsetWidth; u.classList.add('show');
}
$('ulGo').addEventListener('click', function () {
  $('unlock').classList.remove('show');
  setPage(cur.plan === 'free' ? 'home' : 'funcs');
});

function renderAbout() {
  var c = { i: 0, a: 0, t: 0, s: 0, p: 0, o: 0, x: 0 };
  ALL.forEach(function (f) { c[f.kind]++; });
  $('aboutCounts').innerHTML = 'Como as 165 funções agem: <b style="color:var(--greenl)">' + (c.i + c.a) + '</b> leem ou agem direto no aparelho, <b style="color:#9fd4ff">' + c.t +
    '</b> são testes e ferramentas que rodam no app, <b style="color:var(--greenl)">' + c.p + '</b> abrem uma tela do Orbit (Limpeza, Monitor, Jogos, Rede), <b style="color:var(--purple)">' + c.o +
    '</b> são rotinas e alertas automáticos e <b style="color:var(--info)">' + c.s + '</b> abrem a tela certa do sistema.' + (c.x ? ' ' + c.x + ' ainda em breve.' : ' Nenhuma "em breve".');
}

/* =========================================================
   DEVMODE — libera tudo nesta sessão + diagnóstico completo
   ========================================================= */
function openDev() { $('devov').classList.add('show'); }
function closeDev() { $('devov').classList.remove('show'); }
var devRun = false;
function runDev() {
  if (devRun) return; devRun = true;
  devUnlocked = true;
  var term = $('devterm'), fill = $('devfill'), lines = [];
  var checks = [
    ['memory', function (d) { return 'RAM ' + fmtBytes(d.avail) + ' livres / ' + fmtBytes(d.total); }],
    ['cpu', function (d) { return 'CPU ' + d.cores + ' núcleos · ' + (d.soc || d.hardware || ''); }],
    ['battery', function (d) { return 'Bateria ' + d.level + '% · ' + fmtNum(d.tempC, 1) + ' °C'; }],
    ['storage', function (d) { return 'Disco ' + fmtBytes(d.free) + ' livres / ' + fmtBytes(d.total); }],
    ['thermal', function (d) { return 'Térmico ' + (d.status != null ? THERM[d.status] : 'n/d'); }],
    ['network', function (d) { return 'Rede ' + (NET_T[d.type] || d.type); }],
    ['display', function (d) { return 'Tela ' + (d.refreshHz ? fmtNum(d.refreshHz) + ' Hz' : '') + ' ' + (d.width ? d.width + '×' + d.height : ''); }],
    ['device', function (d) { return 'Aparelho ' + ((d.manufacturer || '') + ' ' + (d.model || '')).trim() + (d.android ? ' · Android ' + d.android : ''); }],
    ['security', function (d) { return 'Segurança patch ' + d.patch + ' · bloqueio ' + (d.lockScreen ? 'ativo' : 'desligado'); }],
    ['apps', function (d) { return 'Apps ' + d.apps.length + ' com ícone'; }]
  ];
  var i = 0;
  (function next() {
    if (i >= checks.length) {
      lines.push('[OK] 165 funções liberadas nesta sessão');
      term.innerHTML = lines.slice(-7).join('<br>');
      $('devcount').textContent = 'diagnóstico concluído';
      $('devbtn').textContent = 'Tudo liberado ✓';
      renderFuncs(); devRun = false;
      return;
    }
    var c = checks[i++], d = Native.get(c[0]);
    lines.push((d ? '[OK] ' : '[--] ') + esc(d ? c[1](d) : c[0] + ' indisponível aqui'));
    term.innerHTML = lines.slice(-7).join('<br>');
    fill.style.width = (i / checks.length * 100) + '%';
    $('devcount').textContent = i + '/' + checks.length + ' verificações';
    setTimeout(next, 180);
  })();
}
