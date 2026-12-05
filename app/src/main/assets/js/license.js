/* =========================================================
   license.js — plano do usuário (sem login)

   O app abre no plano Free. Uma key curta (XXXX-XXXX-XXXX-XXXX),
   gerada no app Orbit Keys, libera o plano. A chave mestre libera
   o plano Dev.

   A conferência e o plano salvo ficam no Android
   (LicenseStore.kt + módulo :license). Esta página só mostra o
   resultado: não dá para liberar plano mexendo aqui.
   ========================================================= */

var PLANLBL = { free: 'Free', sig: 'Signature', prm: 'Premium', ult: 'Ultimate', dev: 'Dev' };
function planRank(p) { return { free: 0, sig: 1, prm: 2, ult: 3, dev: 4 }[p] || 0; }

/** Plano mínimo de cada área do app. */
var FEATURES = {
  clean:   { plan: 'sig', name: 'Limpeza', desc: 'Varredura real do armazenamento: lixo, miniaturas, APKs, duplicados e cache dos apps' },
  net:     { plan: 'sig', name: 'Rede', desc: 'Limpeza e diagnóstico da conexão, DNS e Wi-Fi' },
  monitor: { plan: 'prm', name: 'Monitor', desc: 'Painel flutuante com FPS, RAM, CPU, temperatura e ping por cima dos jogos' },
  auto:    { plan: 'prm', name: 'Automação', desc: 'Rotinas automáticas, alertas, perfis, bloco, widget e atalhos' },
  legacy:  { plan: 'sig', name: 'Orbit Legacy', desc: 'Varredura do que atrapalha o jogo e do que esquenta' },
  perf:    { plan: 'prm', name: 'Desempenho', desc: 'Game Boost com ajustes reais, temperaturas e histórico' },
  game:    { plan: 'prm', name: 'Modo Jogo', desc: 'Seus jogos com boost, perfil por jogo, sessões e mira' },
  hw:      { plan: 'prm', name: 'Hardware e BIOS', desc: 'Passo a passo para PC, guia em PDF e BIOS' },
  devmode: { plan: 'dev', name: 'DEVMODE', desc: 'Diagnóstico completo e acesso total' }
};
function canUse(feature) {
  var f = FEATURES[feature];
  return !f || devUnlocked || planRank(cur.plan) >= planRank(f.plan);
}

/** Usuário atual: { plan, permanent, days, keyId, key, master, name } */
var cur = null;

var License = (function () {
  function fromNative(r) {
    r = r || { plan: 'free' };
    var plan = PLANLBL[r.plan] ? r.plan : 'free';
    return {
      plan: plan,
      permanent: r.permanent !== false,
      days: r.daysLeft != null && r.daysLeft >= 0 ? r.daysLeft : 0,
      keyId: r.id || 0,
      key: r.key || '',
      master: !!r.master,
      name: Store.get('orbit_name', '') || (plan === 'free' ? 'Visitante' : 'Membro ' + PLANLBL[plan])
    };
  }

  /** Lê o plano salvo no aparelho. cb(cur, aviso | null) */
  function load(cb) {
    var r = Native.isNative ? Native.get('license') : null;
    cur = fromNative(r);
    var warn = null;
    if (r && r.warning === 'expired') warn = 'Sua key ' + (PLANLBL[r.expiredPlan] || '') + ' venceu. Ative uma nova em Planos.';
    else if (r && r.warning === 'invalid') warn = 'A key salva não é válida. Ative de novo em Planos.';
    cb(cur, warn);
  }

  /** Ativa uma key ou a chave mestre. cb(ok, mensagem) */
  function activate(input, cb) {
    input = String(input || '').trim();
    if (!input) return cb(false, 'Digite ou cole a key.');
    if (!Native.isNative) return cb(false, 'A ativação funciona no app Android.');
    var r = Native.act('activateKey', input);
    if (!r) return cb(false, 'Não foi possível ativar agora. Tente de novo.');
    if (!r.ok) {
      return cb(false, r.reason === 'expired' ? 'Esta key já venceu.' : 'Key inválida. Confira as letras e os números.');
    }
    cur = fromNative(r);
    cb(true, 'Plano ' + PLANLBL[cur.plan] + ' ativado.');
  }

  function remove() {
    if (Native.isNative) Native.act('removeKey');
    cur = fromNative({ plan: 'free' });
  }

  function setName(n) {
    Store.set('orbit_name', String(n || '').trim().slice(0, 24));
    cur.name = Store.get('orbit_name', '') || (cur.plan === 'free' ? 'Visitante' : 'Membro ' + PLANLBL[cur.plan]);
  }

  return { load: load, activate: activate, remove: remove, setName: setName };
})();

/** Key com o meio escondido: ABCD-••••-••••-WXYZ */
function maskKey(k) { return k && k.length === 19 ? k.slice(0, 4) + '-••••-••••-' + k.slice(15) : ''; }
