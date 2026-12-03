/* =========================================================
   Orbit Keys — gerar, guardar e conferir keys do Orbit Optimizer
   A assinatura acontece no Android (KeySigner.kt). Aqui fica a tela.
   ========================================================= */

var $ = function (id) { return document.getElementById(id); };
var N = (typeof window.KeysNative !== 'undefined') ? window.KeysNative : null;

var PLANS = [['sig', 'Signature'], ['prm', 'Premium'], ['ult', 'Ultimate'], ['dev', 'Dev']];
var PLAN_NAME = { free: 'Free', sig: 'Signature', prm: 'Premium', ult: 'Ultimate', dev: 'Dev' };
var DAYS = [[7, '7 dias'], [15, '15 dias'], [30, '30 dias'], [60, '60 dias'], [90, '90 dias'], [-1, 'Outro'], [0, 'Permanente']];

var Store = {
  get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function today() { return Math.floor(Date.now() / 86400000); }
/** Dia (desde 1970, UTC) → dd/mm/aaaa */
function dayStr(d) { var t = new Date(d * 86400000); return ('0' + t.getUTCDate()).slice(-2) + '/' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '/' + t.getUTCFullYear(); }
var _tt; function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(_tt); _tt = setTimeout(function () { t.classList.remove('show'); }, 2300); }
function copy(text, msg) {
  if (N) N.copy(text); else if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {});
  toast(msg || 'Copiado');
}
function share(text) { if (N) N.share(text); else copy(text, 'Mensagem copiada'); }

/* =========================================================
   PIN
   ========================================================= */
var Pin = (function () {
  var typed = '', mode = 'enter', first = '';
  function hash(pin, cb) {
    var salt = 'orbit-keys-v1:';
    if (N) return cb(N.sha256(salt + pin));
    if (window.crypto && crypto.subtle) {
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + pin)).then(function (b) {
        cb(Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''));
      });
    } else cb(salt + pin);
  }
  function dots() { document.querySelectorAll('#dots i').forEach(function (d, i) { d.classList.toggle('on', i < typed.length); }); }
  function fail(msg) { $('lockErr').textContent = msg; var d = $('dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); typed = ''; setTimeout(dots, 250); }
  function setMode(m) {
    mode = m; typed = ''; dots(); $('lockErr').textContent = '';
    $('lockTitle').textContent = m === 'enter' ? 'Orbit Keys' : 'Crie seu PIN';
    $('lockSub').textContent = m === 'enter' ? 'Digite seu PIN' : (m === 'new' ? 'Escolha 4 números para proteger o app' : 'Repita o PIN');
  }
  function done() {
    if (mode === 'enter') {
      hash(typed, function (h) { if (h === Store.get('keys_pin', '')) open(); else fail('PIN incorreto'); });
    } else if (mode === 'new') { first = typed; setMode('confirm'); }
    else if (mode === 'confirm') {
      if (typed !== first) { setMode('new'); return fail('Os PINs não batem. Tente de novo.'); }
      hash(typed, function (h) { Store.set('keys_pin', h); toast('PIN salvo'); open(); });
    }
  }
  function press(k) {
    if (k === 'del') { typed = typed.slice(0, -1); return dots(); }
    if (typed.length >= 4) return;
    typed += k; dots();
    if (typed.length === 4) setTimeout(done, 120);
  }
  function open() { $('lock').classList.remove('on'); $('app').classList.add('on'); App.refresh(); }
  function lock() { $('app').classList.remove('on'); $('lock').classList.add('on'); setMode(Store.get('keys_pin', '') ? 'enter' : 'new'); }
  $('pad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(function (k) {
    return k === '' ? '<span></span>' : '<button class="' + (k === 'del' ? 'ghost' : '') + '" data-k="' + k + '">' + (k === 'del' ? 'Apagar' : k) + '</button>';
  }).join('');
  $('pad').addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  document.addEventListener('keydown', function (e) {
    if (!$('lock').classList.contains('on')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del');
  });
  return { lock: lock, reset: function () { Store.set('keys_pin', ''); lock(); } };
})();

/* =========================================================
   GERAR
   ========================================================= */
var App = (function () {
  var plan = 'prm', days = 30, last = null;

  $('fPlan').innerHTML = PLANS.map(function (p) { return '<button data-p="' + p[0] + '">' + p[1] + '</button>'; }).join('');
  $('fDays').innerHTML = DAYS.map(function (d) { return '<button data-d="' + d[0] + '">' + d[1] + '</button>'; }).join('');

  function effDays() {
    if (days === -1) { var v = parseInt($('fCustom').value, 10); return isFinite(v) && v > 0 ? Math.min(v, 3650) : 30; }
    return days;
  }
  function paint() {
    document.querySelectorAll('#fPlan button').forEach(function (b) { b.classList.toggle('on', b.dataset.p === plan); });
    document.querySelectorAll('#fDays button').forEach(function (b) { b.classList.toggle('on', +b.dataset.d === days); });
    $('customRow').classList.toggle('hidden', days !== -1);
    var d = effDays(), name = $('fName').value.trim();
    $('summary').innerHTML = 'Key <b>' + PLAN_NAME[plan] + '</b> para <b>' + (esc(name) || '—') + '</b>' +
      ($('fUser').value.trim() ? ' (@' + esc($('fUser').value.trim().replace(/^@/, '')) + ')' : '') + '<br>' +
      (d === 0 ? 'Válida para sempre' : 'Válida por ' + d + ' dia(s), até <b>' + dayStr(today() + d) + '</b>') +
      (plan === 'dev' ? '<br><span style="color:var(--gold)">Plano Dev libera tudo e o DEVMODE. Use só para você.</span>' : '');
  }
  $('fPlan').addEventListener('click', function (e) {
    var b = e.target.closest('[data-p]'); if (!b) return;
    plan = b.dataset.p;
    if (plan === 'ult' || plan === 'dev') days = 0;
    paint();
  });
  $('fDays').addEventListener('click', function (e) { var b = e.target.closest('[data-d]'); if (b) { days = +b.dataset.d; paint(); } });
  ['fName', 'fUser', 'fCustom'].forEach(function (id) { $(id).addEventListener('input', paint); });

  function randomId() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '', r = new Uint8Array(6);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : r.forEach(function (_, i) { r[i] = Math.random() * 256; });
    for (var i = 0; i < 6; i++) out += a[r[i] % a.length];
    return out;
  }

  function message(h) {
    var p = h.payload;
    return 'Olá, ' + p.n + '! Aqui está sua key do Orbit Optimizer.\n\n' +
      'Plano: ' + PLAN_NAME[p.p] + '\n' + 'Validade: ' + (p.e ? 'até ' + dayStr(p.e) : 'permanente') + '\n\n' +
      h.key + '\n\n' +
      'Como ativar: abra o Orbit Optimizer › Planos › Resgatar key › cole a key e toque em Ativar.';
  }

  $('genBtn').addEventListener('click', function () {
    var name = $('fName').value.trim();
    if (!name) { $('fName').focus(); return toast('Digite o nome do cliente'); }
    if (!N || !N.canSign()) return toast('Este app não tem a chave de assinatura');
    var d = effDays(), t = today();
    var payload = { v: 1, n: name, u: $('fUser').value.trim().replace(/^@/, ''), c: $('fContact').value.trim(), p: plan, e: d === 0 ? 0 : t + d, i: t, k: randomId() };
    var key = N.sign(JSON.stringify(payload));
    if (!key) return toast('Não foi possível assinar a key');
    last = { key: key, payload: payload, note: $('fNote').value.trim(), at: Date.now() };
    var h = Store.get('keys_history', []); h.push(last); Store.set('keys_history', h);
    $('rName').textContent = name;
    $('rMeta').textContent = PLAN_NAME[plan] + ' · ' + (payload.e ? 'até ' + dayStr(payload.e) : 'permanente') + ' · ID ' + payload.k;
    $('rKey').textContent = key;
    var r = $('result'); r.classList.add('hidden'); void r.offsetWidth; r.classList.remove('hidden');
    r.scrollIntoView({ behavior: 'smooth', block: 'start' });
    ['fName', 'fUser', 'fContact', 'fNote'].forEach(function (id) { $(id).value = ''; });
    paint();
  });
  $('rCopy').addEventListener('click', function () { if (last) copy(last.key, 'Key copiada'); });
  $('rCopyMsg').addEventListener('click', function () { if (last) copy(message(last), 'Mensagem copiada'); });
  $('rShare').addEventListener('click', function () { if (last) share(message(last)); });

  /* ---------- histórico ---------- */
  function renderHist() {
    var q = $('hSearch').value.trim().toLowerCase(), h = Store.get('keys_history', []).slice().reverse(), t = today();
    var active = h.filter(function (x) { return !x.payload.e || x.payload.e >= t; }).length;
    $('hStats').innerHTML = '<div><b>' + h.length + '</b><span>geradas</span></div><div><b>' + active + '</b><span>ativas</span></div><div><b>' + (h.length - active) + '</b><span>vencidas</span></div>';
    var list = h.filter(function (x) { var p = x.payload; return !q || (p.n + ' ' + p.u + ' ' + p.c + ' ' + p.k + ' ' + (x.note || '')).toLowerCase().indexOf(q) >= 0; });
    $('hList').innerHTML = list.length ? list.map(function (x, i) {
      var p = x.payload, ok = !p.e || p.e >= t;
      return '<div class="hi" style="animation-delay:' + Math.min(i, 10) * 35 + 'ms"><div class="top"><b>' + esc(p.n) + '</b><span class="pill p-' + p.p + '">' + PLAN_NAME[p.p] + '</span></div>' +
        '<div class="meta">' + (p.u ? '@' + esc(p.u) + ' · ' : '') + (p.c ? esc(p.c) + ' · ' : '') + 'ID ' + esc(p.k) + '<br>' +
        'Emitida ' + dayStr(p.i) + ' · <span class="' + (ok ? 'st-ok' : 'st-bad') + '">' + (p.e ? (ok ? 'vence ' : 'venceu ') + dayStr(p.e) : 'permanente') + '</span>' +
        (x.note ? '<br>' + esc(x.note) : '') + '</div>' +
        '<div class="acts2"><button class="btng sm" data-a="send" data-i="' + esc(p.k) + '">Enviar</button><button class="btng sm" data-a="copy" data-i="' + esc(p.k) + '">Copiar key</button></div></div>';
    }).join('') : '<div class="empty">' + (h.length ? 'Nada encontrado.' : 'Nenhuma key gerada ainda.') + '</div>';
  }
  $('hSearch').addEventListener('input', renderHist);
  $('hList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var x = Store.get('keys_history', []).filter(function (y) { return y.payload.k === b.dataset.i; })[0]; if (!x) return;
    if (b.dataset.a === 'copy') copy(x.key, 'Key copiada'); else share(message(x));
  });
  $('hExport').addEventListener('click', function () {
    var rows = [['nome', 'usuario', 'contato', 'plano', 'emitida', 'vence', 'id', 'observacao', 'key']].concat(Store.get('keys_history', []).map(function (x) {
      var p = x.payload; return [p.n, p.u, p.c, PLAN_NAME[p.p], dayStr(p.i), p.e ? dayStr(p.e) : 'permanente', p.k, x.note || '', x.key];
    }));
    share(rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n'));
  });

  /* ---------- conferir ---------- */
  $('cBtn').addEventListener('click', function () {
    var k = $('cKey').value.trim();
    if (!k) return toast('Cole uma key');
    var raw = N ? N.verify(k) : '{"error":"invalid"}', p = null;
    try { p = JSON.parse(raw); if (p.error) p = null; } catch (e) { p = null; }
    if (!p) { $('cOut').innerHTML = '<div class="verdict bad">✕ Key inválida ou alterada</div>'; return; }
    var t = today(), ok = !p.e || p.e >= t;
    $('cOut').innerHTML = '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '✓ Assinatura válida' : '⚠ Assinatura válida, mas a key venceu') + '</div>' +
      [['Nome', p.n], ['Usuário', p.u ? '@' + p.u : '—'], ['Contato', p.c || '—'], ['Plano', PLAN_NAME[p.p] || p.p], ['Emitida', dayStr(p.i)], ['Validade', p.e ? dayStr(p.e) : 'permanente'], ['ID', p.k]]
        .map(function (r) { return '<div class="kv"><div class="k">' + r[0] + '</div><div class="v">' + esc(r[1]) + '</div></div>'; }).join('');
  });

  /* ---------- abas ---------- */
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-t]'); if (!b) return;
    document.querySelectorAll('#tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
    document.querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x.id === 't-' + b.dataset.t); });
    if (b.dataset.t === 'hist') renderHist();
    $('app').querySelector('.main').scrollTop = 0;
  });
  $('lockBtn').addEventListener('click', Pin.lock);
  $('pinChange').addEventListener('click', function () { Pin.reset(); });

  function refresh() {
    var can = N && N.canSign();
    $('signStatus').textContent = can ? 'Assinatura pronta' : 'Sem chave de assinatura neste build';
    $('signStatus').className = can ? 'ok' : 'bad';
    $('genBtn').disabled = !can;
    paint();
  }
  return { refresh: refresh };
})();

Pin.lock();
