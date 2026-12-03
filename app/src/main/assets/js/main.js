/* =========================================================
   main.js — abertura do app (sem login)
   vídeo → entrada animada → menu
   ========================================================= */

var APP_VERSION = '2.2';

/* ---------- vídeo de abertura ---------- */
var vid = $('loadvid'), skip = $('skip'), entered = false;
function afterLoad() {
  if (entered) return; entered = true;
  License.load(function (u, warn) {
    initApp();
    playEntrance();
    if (warn) setTimeout(function () { toast(warn); }, 1600);
  });
}
vid.addEventListener('ended', afterLoad);
vid.play().catch(function () {});
setTimeout(function () { skip.classList.add('show'); }, 1200);
skip.addEventListener('click', afterLoad);
setTimeout(function () { if (!entered) afterLoad(); }, 7000);

/* ---------- entrada: logo → menu em sequência ---------- */
function playEntrance() {
  var boot = $('boot');
  boot.classList.add('on');
  show('app');
  $('load').classList.remove('on');
  setTimeout(function () {
    boot.classList.add('out');
    $('app').classList.add('enter');
    movePill();
    animateIn($('p-' + curPage));
    setTimeout(function () { boot.classList.remove('on', 'out'); $('app').classList.remove('enter'); }, 1400);
  }, 1300);
}

/* ---------- usuário atual na tela ---------- */
function applyUser() {
  $('u-name').textContent = cur.name;
  $('u-plan').textContent = PLANLBL[cur.plan] + (cur.plan === 'free' ? ' · toque para ativar' : (cur.permanent ? '' : ' · ' + cur.days + 'd'));
  $('u-av').textContent = (cur.name[0] || 'O').toUpperCase();
  $('devBtn').classList.toggle('hidden', cur.plan !== 'dev');
  if (cur.plan !== 'dev') devUnlocked = false;
  $('navFnCount').textContent = ALL.filter(fnUnlocked).length;
  renderPlans(); renderFuncs(); renderHw();
}

/* ---------- monta o app ---------- */
function initApp() {
  devUnlocked = false;
  $('devbtn').textContent = 'LIBERAR TUDO E DIAGNOSTICAR';
  $('devfill').style.width = '0'; $('devcount').textContent = 'pronto'; $('devterm').innerHTML = '&gt; aguardando comando';

  $('appVer').textContent = APP_VERSION; $('aboutVer').textContent = APP_VERSION;
  setMini(!!Store.get('orbit_side_mini', false));

  buildNav(); buildTiles(); buildChips(); renderAbout(); renderLastBoost();
  renderHwGuide(); renderHistory();
  applyUser();
  var lg = Store.get('orbit_legacy_last', null);
  if (lg) { $('lgScore').textContent = lg.cond; $('lgSummary').textContent = 'última varredura: ' + new Date(lg.at).toLocaleString('pt-BR'); }
  $('optbtn').onclick = runOptimize;

  setPage(Store.get('orbit_page', 'home'));
  startDash();
}

/* ---------- luz que acompanha o dedo/mouse nos cartões ---------- */
(function () {
  var last = null, scheduled = false;
  document.addEventListener('pointermove', function (e) {
    last = e;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      var el = last.target.closest && last.target.closest('.card, .tile, .fr');
      if (!el) return;
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (last.clientX - r.left) + 'px');
      el.style.setProperty('--my', (last.clientY - r.top) + 'px');
    });
  }, { passive: true });
})();
