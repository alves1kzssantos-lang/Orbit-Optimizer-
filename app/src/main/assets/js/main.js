/* =========================================================
   main.js — abertura do app e montagem depois do login
   ========================================================= */

var APP_VERSION = '2.0';

/* ---------- vídeo de abertura → chave → login (igual à 1.0) ---------- */
var vid = $('loadvid'), skip = $('skip'), entered = false;
function afterLoad() { if (entered) return; entered = true; show(isUnlocked() ? 'login' : 'keygate'); }
vid.addEventListener('ended', afterLoad);
vid.play().catch(function () {});
setTimeout(function () { skip.classList.add('show'); }, 1200);
skip.addEventListener('click', afterLoad);
setTimeout(function () { if (!entered) afterLoad(); }, 7000);

/* Enter envia os formulários de chave e login */
$('kg-key').addEventListener('keydown', function (e) { if (e.key === 'Enter') doGate(); });
$('lg-pass').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });

/* ---------- chamado pelo login (auth.js) ---------- */
function initApp() {
  // cartão do usuário
  $('u-name').textContent = cur.name;
  $('u-plan').textContent = PLANLBL[cur.plan] + (cur.plan === 'ult' ? '' : (cur.days > 0 ? ' · ' + cur.days + 'd' : ' · expirado'));
  var av = $('u-av');
  if (cur.avatar) av.innerHTML = '<img src="' + esc(cur.avatar) + '" alt="">';
  else av.textContent = (cur.name[0] || 'U').toUpperCase();

  devUnlocked = false;
  $('devbtn').textContent = 'LIBERAR TUDO E DIAGNOSTICAR';
  $('devfill').style.width = '0'; $('devcount').textContent = 'pronto'; $('devterm').innerHTML = '&gt; aguardando comando';

  $('appVer').textContent = APP_VERSION; $('aboutVer').textContent = APP_VERSION;
  setMini(!!Store.get('orbit_side_mini', false));

  buildNav(); buildTiles(); buildChips(); renderFuncs(); renderPlans(); renderAbout(); renderLastBoost();
  renderHwGuide(); renderHistory(); renderHw();
  var lg = Store.get('orbit_legacy_last', null);
  if (lg) { $('lgScore').textContent = lg.cond; $('lgSummary').textContent = 'última varredura: ' + new Date(lg.at).toLocaleString('pt-BR'); }
  $('navFnCount').textContent = ALL.filter(fnUnlocked).length;
  $('optbtn').onclick = runOptimize;

  setPage(Store.get('orbit_page', 'home'));
  startDash();
}
