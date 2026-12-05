/* =========================================================
   Orbit Keys — gerar, guardar e conferir keys do Orbit Optimizer
   As keys são criadas no Android (módulo :license). Aqui fica a tela.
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
function today() { return N ? N.today() : Math.floor(Date.now() / 86400000); }
/** Dia (desde 1970, UTC) → dd/mm/aaaa */
function dayStr(d) { var t = new Date(d * 86400000); return ('0' + t.getUTCDate()).slice(-2) + '/' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '/' + t.getUTCFullYear(); }
var _tt; function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(_tt); _tt = setTimeout(function () { t.classList.remove('show'); }, 2300); }
function copy(text, msg) {
  if (N) N.copy(text); else if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {});
  toast(msg || 'Copiado');
}
function share(text) { if (N) N.share(text); else copy(text, 'Mensagem copiada'); }

/* =========================================================
   ACESSO — senha (a chave mestre)
   ========================================================= */
var Lock = (function () {
  function tryOpen() {
    var pw = $('pw').value;
    if (!pw) return;
    $('pwGo').disabled = true; $('lockErr').textContent = '';
    setTimeout(function () {                 // deixa a tela atualizar antes do cálculo
      var ok = N ? N.unlock(pw) : false;
      $('pwGo').disabled = false;
      if (ok) { $('pw').value = ''; open(); }
      else {
        $('lockErr').textContent = N ? 'Senha incorreta' : 'Abra pelo app Orbit Keys';
        var f = $('pw'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
      }
    }, 60);
  }
  function open() { $('lock').classList.remove('on'); $('app').classList.add('on'); App.refresh(); }
  function lock() { $('app').classList.remove('on'); $('lock').classList.add('on'); setTimeout(function () { $('pw').focus(); }, 200); }
  $('pwGo').addEventListener('click', tryOpen);
  $('pw').addEventListener('keydown', function (e) { if (e.key === 'Enter') tryOpen(); });
  return { lock: lock };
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
    $('summary').innerHTML = 'Key <b>' + PLAN_NAME[plan] + '</b>' + (name ? ' para <b>' + esc(name) + '</b>' : '') + '<br>' +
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
  ['fName', 'fCustom'].forEach(function (id) { $(id).addEventListener('input', paint); });

  function message(h) {
    return 'Sua key do Orbit Optimizer:\n\n' + h.key + '\n\n' +
      'Plano: ' + PLAN_NAME[h.plan] + '\n' + 'Validade: ' + (h.expiry ? 'até ' + dayStr(h.expiry) : 'permanente') + '\n\n' +
      'Como ativar: abra o Orbit Optimizer › Planos › digite a key › Ativar.';
  }

  $('genBtn').addEventListener('click', function () {
    if (!N) return toast('Abra pelo app Orbit Keys');
    var d = effDays(), t = today(), exp = d === 0 ? 0 : t + d;
    var r = {};
    try { r = JSON.parse(N.create(plan, exp)); } catch (e) { r = { error: 'erro' }; }
    if (!r.key) return toast('Não foi possível criar a key');
    last = { key: r.key, id: r.id, plan: plan, expiry: exp, issued: t, name: $('fName').value.trim(), note: $('fNote').value.trim(), at: Date.now() };
    var h = Store.get('keys_history', []); h.push(last); Store.set('keys_history', h);
    $('rName').textContent = last.name || 'Nova key';
    $('rMeta').textContent = PLAN_NAME[plan] + ' · ' + (exp ? 'até ' + dayStr(exp) : 'permanente') + ' · ID ' + r.id;
    $('rKey').textContent = r.key;
    var box = $('result'); box.classList.add('hidden'); void box.offsetWidth; box.classList.remove('hidden');
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    ['fName', 'fNote'].forEach(function (id) { $(id).value = ''; });
    paint();
  });
  $('rCopy').addEventListener('click', function () { if (last) copy(last.key, 'Key copiada'); });
  $('rCopyMsg').addEventListener('click', function () { if (last) copy(message(last), 'Mensagem copiada'); });
  $('rShare').addEventListener('click', function () { if (last) share(message(last)); });

  /* ---------- histórico ---------- */
  function history() {
    // ignora registros da versão antiga (keys longas), que não valem mais
    return Store.get('keys_history', []).filter(function (x) { return x && typeof x.key === 'string' && x.key.length === 19; });
  }
  function renderHist() {
    var q = $('hSearch').value.trim().toLowerCase(), h = history().slice().reverse(), t = today();
    var active = h.filter(function (x) { return !x.expiry || x.expiry >= t; }).length;
    $('hStats').innerHTML = '<div><b>' + h.length + '</b><span>geradas</span></div><div><b>' + active + '</b><span>ativas</span></div><div><b>' + (h.length - active) + '</b><span>vencidas</span></div>';
    var list = h.filter(function (x) { return !q || ((x.name || '') + ' ' + x.key + ' ' + x.id + ' ' + (x.note || '')).toLowerCase().indexOf(q) >= 0; });
    $('hList').innerHTML = list.length ? list.map(function (x, i) {
      var ok = !x.expiry || x.expiry >= t;
      return '<div class="hi" style="animation-delay:' + Math.min(i, 10) * 35 + 'ms"><div class="top"><b>' + esc(x.name || 'Sem nome') + '</b><span class="pill p-' + x.plan + '">' + PLAN_NAME[x.plan] + '</span></div>' +
        '<div class="hkey mono">' + esc(x.key) + '</div>' +
        '<div class="meta">ID ' + x.id + ' · emitida ' + dayStr(x.issued) + ' · <span class="' + (ok ? 'st-ok' : 'st-bad') + '">' + (x.expiry ? (ok ? 'vence ' : 'venceu ') + dayStr(x.expiry) : 'permanente') + '</span>' +
        (x.note ? '<br>' + esc(x.note) : '') + '</div>' +
        '<div class="acts2"><button class="btng sm" data-a="copy" data-i="' + x.id + '">Copiar key</button><button class="btng sm" data-a="send" data-i="' + x.id + '">Compartilhar</button></div></div>';
    }).join('') : '<div class="empty">' + (h.length ? 'Nada encontrado.' : 'Nenhuma key gerada ainda.') + '</div>';
  }
  $('hSearch').addEventListener('input', renderHist);
  $('hList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var x = history().filter(function (y) { return String(y.id) === b.dataset.i; })[0]; if (!x) return;
    if (b.dataset.a === 'copy') copy(x.key, 'Key copiada'); else share(message(x));
  });
  $('hExport').addEventListener('click', function () {
    var rows = [['nome', 'plano', 'key', 'id', 'emitida', 'vence', 'observacao']].concat(history().map(function (x) {
      return [x.name || '', PLAN_NAME[x.plan], x.key, x.id, dayStr(x.issued), x.expiry ? dayStr(x.expiry) : 'permanente', x.note || ''];
    }));
    share(rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n'));
  });

  /* ---------- conferir ---------- */
  $('cBtn').addEventListener('click', function () {
    var k = $('cKey').value.trim();
    if (!k) return toast('Digite uma key');
    var p = null;
    try { p = JSON.parse(N ? N.verify(k) : '{"error":"invalid"}'); if (p.error) p = null; } catch (e) { p = null; }
    if (!p) { $('cOut').innerHTML = '<div class="verdict bad">✕ Key inválida</div>'; return; }
    var t = today(), ok = !p.expiryDay || p.expiryDay >= t;
    var mine = history().filter(function (x) { return x.id === p.id && x.key === p.key; })[0];
    $('cOut').innerHTML = '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '✓ Key válida' : '⚠ Key válida, mas já venceu') + '</div>' +
      [['Key', p.key], ['Plano', PLAN_NAME[p.plan] || p.plan], ['Validade', p.expiryDay ? dayStr(p.expiryDay) : 'permanente'], ['ID', p.id], ['Cliente', mine ? (mine.name || 'sem nome') : 'não está no histórico deste aparelho']]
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
  $('lockBtn').addEventListener('click', Lock.lock);

  function refresh() {
    $('signStatus').textContent = 'Pronto para gerar';
    $('signStatus').className = 'ok';
    paint();
  }
  return { refresh: refresh };
})();

Lock.lock();
