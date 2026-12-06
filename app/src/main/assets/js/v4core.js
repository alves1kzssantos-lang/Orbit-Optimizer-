/* =========================================================
   v4core.js — peças da versão 4 usadas por várias telas:
   ícones novos, gráfico de linhas, linhas de permissão,
   chaves liga/desliga, links "p:" e opções "o:" do catálogo,
   e a abertura por atalho/notificação (orbitGo / orbitResume).
   ========================================================= */

ICON.clean = '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>';
ICON.monitor = '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M6 13l3-4 3 3 3-5 3 4M8 21h8"/>';
ICON.auto = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M19 3v4h-4"/>';
ICON.gauge = '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>';

/* ---------- permissões ---------- */
var PERM_TXT = {
  overlay: ['Sobrepor a outros apps', 'Para desenhar o monitor por cima dos jogos'],
  usage: ['Acesso ao uso', 'Para saber qual app está aberto, apps sem uso e o cache de cada app'],
  files: ['Acesso aos arquivos', 'Para achar e apagar lixo, miniaturas, APKs e duplicados'],
  notif: ['Notificações', 'Para os alertas, rotinas e o aviso do monitor'],
  listener: ['Acesso às notificações', 'Para contar quem mais notifica (o texto não é lido)'],
  assist: ['Orbit Assistente', 'Acessibilidade: toca em "Forçar parada" e "Limpar cache" por você'],
  mic: ['Microfone', 'Só para o teste de microfone'],
  write: ['Modificar configurações', 'Para brilho e tempo de tela nos perfis'],
  battOpt: ['Sem limite de bateria', 'Para o monitor e as rotinas não serem fechados pelo sistema']
};

var Perms = {
  cur: {},
  load: function () { this.cur = Native.get('perms') || {}; return this.cur; },
  /** Lista de linhas "liberado / liberar" para as permissões pedidas. */
  rows: function (keys) {
    var p = this.cur;
    return '<div class="permlist">' + keys.map(function (k) {
      var on = !!p[k], t = PERM_TXT[k];
      return '<div class="permrow' + (on ? ' ok' : '') + '"><span class="pdot"></span><div class="pt"><b>' + esc(t[0]) + '</b><span>' + esc(t[1]) + '</span></div>' +
        (on ? '<span class="pok">liberado</span>' : '<button class="btng sm" data-perm="' + k + '">Liberar</button>') + '</div>';
    }).join('') + '</div>';
  },
  ask: function (k) {
    if (!Native.hasPro) return toast('Disponível no app Android');
    if (k === 'write') { Native.act('requestWriteSettings'); return; }
    Native.act('requestPerm', k);
    if (k === 'assist') toast('Ative "Orbit Assistente". Se aparecer "configuração restrita", veja a dica na tela Boost.');
  }
};
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-perm]');
  if (b) Perms.ask(b.dataset.perm);
});
// Perms.cur.write vem de outra chamada (OrbitBridge)
(function () {
  var load = Perms.load;
  Perms.load = function () { var p = load.call(Perms); p.write = !!Native.act('canWriteSettings'); return p; };
})();

/* ---------- chave liga/desliga ---------- */
function swHtml(id, on, label, sub, extraAttr) {
  return '<label class="swrow"><div class="st"><b>' + esc(label) + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>' +
    '<input type="checkbox" class="sw" ' + (extraAttr || '') + ' data-k="' + esc(id) + '"' + (on ? ' checked' : '') + '><i class="swi"></i></label>';
}

/* ---------- gráfico de linhas (SVG) ---------- */
/**
 * series: [{ v: [[x, y], ...], color, name }]
 * opts: { h, yMin, yMax, unit, xFmt(x), yFmt(y), area }
 */
function lineChart(el, series, opts) {
  if (!el) return;
  opts = opts || {};
  var W = 640, H = opts.h || 200, L = 40, R = 10, T = 10, B = 24;
  var xs = [], ys = [];
  series.forEach(function (s) { s.v.forEach(function (p) { if (p[1] != null && isFinite(p[1])) { xs.push(p[0]); ys.push(p[1]); } }); });
  if (xs.length < 2) { el.innerHTML = '<div class="empty">' + (opts.empty || 'Ainda sem dados suficientes.') + '</div>'; return; }
  var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
  var y0 = opts.yMin != null ? Math.min(opts.yMin, Math.min.apply(null, ys)) : Math.min.apply(null, ys);
  var y1 = opts.yMax != null ? Math.max(opts.yMax, Math.max.apply(null, ys)) : Math.max.apply(null, ys);
  if (y1 - y0 < 1e-9) { y1 += 1; y0 -= 1; }
  var pad = (y1 - y0) * 0.08;
  if (opts.yMin == null || y0 < opts.yMin) y0 -= pad;
  if (opts.yMax == null || y1 > opts.yMax) y1 += pad;
  function X(v) { return L + (v - x0) / ((x1 - x0) || 1) * (W - L - R); }
  function Y(v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); }
  var g = '';
  for (var k = 0; k <= 4; k++) {
    var yv = y0 + (y1 - y0) * k / 4, yy = Y(yv);
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" class="cg"/>' +
      '<text x="' + (L - 6) + '" y="' + (yy + 3).toFixed(1) + '" class="ct" text-anchor="end">' + esc(opts.yFmt ? opts.yFmt(yv) : fmtNum(yv)) + '</text>';
  }
  var xl = opts.xFmt || function (v) { return v; };
  g += '<text x="' + L + '" y="' + (H - 6) + '" class="ct">' + esc(xl(x0)) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" class="ct" text-anchor="end">' + esc(xl(x1)) + '</text>';
  var paths = series.map(function (s) {
    var d = '', first = true;
    s.v.forEach(function (p) {
      if (p[1] == null || !isFinite(p[1])) { first = true; return; }
      d += (first ? 'M' : 'L') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1) + ' ';
      first = false;
    });
    return '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
  }).join('');
  var legend = series.length > 1 ? '<div class="clegend">' + series.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div>' : '';
  el.innerHTML = '<svg class="lchart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + g + paths + '</svg>' + legend;
}

function hhmm(ts) { var d = new Date(ts); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
function dayHour(ts) { var d = new Date(ts); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + hhmm(ts); }

/** Repete fn a cada "ms" até fn devolver true ou a tela trocar. */
function poll(fn, ms, page) {
  var stop = false;
  (function tick() {
    if (stop) return;
    if (page && curPage !== page && !Sheet.isOpen()) return;
    var done = false;
    try { done = fn(); } catch (e) { done = true; }
    if (!done) setTimeout(tick, ms);
  })();
  return function () { stop = true; };
}

/* =========================================================
   CATÁLOGO: p:<tela>[.<foco>] e o:<opção>
   ========================================================= */
function openPageLink(arg) {
  var parts = String(arg).split('.'), page = parts[0], focus = parts[1];
  setPage(page);
  if (focus && page === 'clean' && typeof Clean !== 'undefined') setTimeout(function () { Clean.focus(focus); }, 350);
}

/** Opções do catálogo: monitor (cross, keepOn, autoBoost) ou rotinas/alertas (Automations). */
var OPT_INFO = {
  'cross': ['Mira na tela', 'Mostra uma mira fixa no centro da tela por cima do jogo. O toque passa direto para o jogo. Estilo, cor e tamanho ficam na tela Monitor.', 'mon', ['overlay']],
  'keepOn': ['Tela sempre ligada', 'Enquanto o monitor flutuante estiver na tela, o celular não apaga sozinho.', 'mon', ['overlay']],
  'autoBoost': ['Auto game boost', 'Quando um jogo abre, o Orbit encerra os apps em segundo plano na hora (Android 7–13). Precisa do Acesso ao uso para saber que um jogo abriu e do monitor ligado.', 'mon', ['usage', 'overlay']],
  'alert.ram': ['Alerta de RAM cheia', 'Avisa quando a RAM passa de 90% por 20 segundos. Funciona com o monitor ligado.', 'auto', ['notif']],
  'alert.heat': ['Alerta de calor', 'Avisa quando a bateria passa de 42 °C (na hora com o monitor ligado; sem ele, conferido a cada 15 min).', 'auto', ['notif']],
  'alert.charge80': ['Alerta em 80%', 'Avisa quando a carga chega a 80% para você tirar da tomada (na hora com o monitor; sem ele, a cada 15 min).', 'auto', ['notif']],
  'alert.night': ['Carga noturna', 'Entre 22h e 6h, se estiver carregando e passar de 80%, avisa uma vez por noite.', 'auto', ['notif']],
  'alert.gameheat': ['Aviso de calor no jogo', 'Durante um jogo, avisa no painel flutuante quando a bateria passa de 40 °C.', 'auto', ['notif', 'overlay', 'usage']],
  'job.clean': ['Limpeza agendada', 'Uma vez por dia apaga logs, temporários, miniaturas e pastas vazias, e avisa quanto liberou.', 'auto', ['files', 'notif']],
  'job.charge': ['Otimizar ao carregar', 'No carregador, a cada hora: encerra apps em segundo plano (Android 7–13) e limpa o cache do Orbit.', 'auto', []],
  'job.space': ['Alerta de pouco espaço', 'A cada 6 h confere o espaço livre e avisa abaixo de 10% (ou 1,5 GB).', 'auto', ['notif']],
  'job.weekly': ['Relatório semanal', 'Uma vez por semana: espaço livre, limpezas feitas, temperatura média e tempo de jogo.', 'auto', ['notif']],
  'job.reboot': ['Lembrete de reiniciar', 'Avisa quando o celular está ligado há 7 dias ou mais.', 'auto', ['notif']],
  'job.ram': ['Limpar RAM a cada 2 h', 'Encerra apps em segundo plano a cada 2 horas (Android 7–13).', 'auto', []],
  'boot.routine': ['Rotina ao ligar', 'Uns 30 s depois de ligar o celular: boost, limpeza rápida e um resumo na notificação.', 'auto', ['notif']],
  'boot.update': ['Boost pós-update', 'Depois de uma atualização do Android, faz a limpeza e o boost no primeiro boot.', 'auto', ['notif']],
  'notif.boost': ['Boost na notificação', 'Deixa um cartão fixo na barra com os botões Boost, Limpar e Monitor.', 'auto', ['notif']]
};

function openOption(key) {
  var info = OPT_INFO[key];
  if (!info) return;
  if (!Native.hasPro) return Sheet.open(info[0], '<div class="muted" style="line-height:1.6">' + esc(info[1]) + '</div>' + ONLY_APP);
  function render() {
    Perms.load();
    var on;
    if (info[2] === 'mon') on = !!(Native.get('monitorConfig') || {})[key];
    else { var l = Native.get('autoList') || {}; on = !!(l.items && l.items[key] && l.items[key].on); }
    var lim = (key === 'job.ram' || key === 'job.charge' || key === 'autoBoost') && Perms.cur.limited;
    Sheet.body('<div class="muted" style="line-height:1.6;margin-bottom:10px">' + esc(info[1]) + '</div>' +
      swHtml(key, on, on ? 'Ligado' : 'Desligado', lim ? 'No Android 14+ o sistema não deixa fechar outros apps: esta parte não age, o resto continua.' : '') +
      (info[3].length ? Perms.rows(info[3]) : '') +
      (info[2] === 'mon' ? '<button class="btng" style="margin-top:12px" onclick="Sheet.close();setPage(\'monitor\')">Abrir a tela Monitor</button>' : '<button class="btng" style="margin-top:12px" onclick="Sheet.close();setPage(\'auto\')">Ver todas as automações</button>'));
  }
  Sheet.open(info[0], '', { live: render, every: 4000 });
}
document.addEventListener('change', function (e) {
  var t = e.target;
  if (!t.classList || !t.classList.contains('sw') || !t.dataset.k || t.dataset.scope === 'local') return;
  var k = t.dataset.k, info = OPT_INFO[k];
  if (!info) return;
  if (info[2] === 'mon') { var c = {}; c[k] = t.checked; Native.act('setMonitorConfig', JSON.stringify(c)); }
  else Native.act('autoSet', k, t.checked);
  if (t.checked && info[3].indexOf('notif') >= 0 && !(Perms.load().notif)) Native.act('requestPerm', 'notif');
  var lbl = t.closest('.swrow') && t.closest('.swrow').querySelector('.st b');
  if (lbl && /^(Ligado|Desligado)$/.test(lbl.textContent)) lbl.textContent = t.checked ? 'Ligado' : 'Desligado';
  toast(info[0] + (t.checked ? ': ligado' : ': desligado'));
});

/* =========================================================
   Abertura por atalho, notificação, bloco ou Assistente
   ========================================================= */
window.orbitGo = function (page, run) {
  if (!page || !$('app').classList.contains('on')) { window._pendingGo = [page, run]; return; }
  Sheet.close();
  setPage(page);
  if (run === 'boost') setTimeout(function () { if (Perms.load().limited) Boost4.deepOpen('stop'); else $('boostbtn').click(); }, 500);
  if (run === 'scan' && typeof Clean !== 'undefined') setTimeout(Clean.scan, 500);
  if (run === 'assist') setTimeout(function () { Boost4.assistResult(); }, 600);
};
/** Botão voltar do Android: fecha janela/tela aberta; senão o app vai para o 2º plano. */
window.orbitBack = function () {
  if (Sheet.isOpen()) { Sheet.close(); return true; }
  var fs = $('fs'); if (fs && fs.classList.contains('show')) { $('fsClose').click(); return true; }
  if (typeof curPage !== 'undefined' && curPage !== 'home') { setPage('home'); return true; }
  return false;
};
window.orbitResume = function () {
  Perms.load();
  if (typeof curPage === 'undefined') return;
  if (curPage === 'clean' && typeof Clean !== 'undefined') Clean.refreshPerms();
  if (curPage === 'monitor' && typeof Mon !== 'undefined') Mon.refresh();
  if (curPage === 'auto' && typeof Auto !== 'undefined') Auto.render();
  if (curPage === 'boost' && typeof Boost4 !== 'undefined') Boost4.render();
  if (curPage === 'game' && typeof Games !== 'undefined') Games.render(true);
  if (typeof Clean !== 'undefined') Clean.checkSysCache();
};
/** Chamado pelo main.js depois da entrada: abre a tela pedida pelo atalho. */
function takeLaunch() {
  var l = Native.hasPro ? Native.get('takeLaunch') : null;
  if (l && l.page) setTimeout(function () { window.orbitGo(l.page, l.run); }, 300);
  else if (window._pendingGo) { var g = window._pendingGo; window._pendingGo = null; setTimeout(function () { window.orbitGo(g[0], g[1]); }, 300); }
}

/* landscape no celular = layout de PC (a barra lateral completa) */
function isDesk() { return innerWidth >= 1024 || (innerWidth >= 640 && innerHeight <= 600 && innerWidth > innerHeight); }
