/* =========================================================
   auto.js — tela Automação (Automations.kt)
   Rotinas agendadas, alertas, rotina ao ligar, perfis rápidos,
   bloco nas configurações rápidas, widget e atalhos no ícone.
   ========================================================= */

var AUTO_GROUPS = {
  auList: ['job.clean', 'job.space', 'job.charge', 'job.ram', 'job.reboot', 'job.weekly', 'job.sampler'],
  auAlerts: ['alert.ram', 'alert.heat', 'alert.gameheat', 'alert.charge80', 'alert.night'],
  auBoot: ['boot.routine', 'boot.update', 'boot.monitor', 'notif.boost']
};
OPT_INFO['job.sampler'] = ['Histórico 24 h', 'A cada 15 minutos grava RAM, temperaturas, bateria e espaço livre para os gráficos (fica no aparelho).', 'auto', []];
OPT_INFO['boot.monitor'] = ['Monitor ao ligar', 'Liga o monitor flutuante sozinho depois de reiniciar o celular.', 'auto', ['overlay']];

/** Perfis rápidos: só ajustes públicos do Android (brilho, tempo de tela, sons, Não perturbe). */
var PROFILES = {
  dia: ['Dia', 'Brilho automático, tela apaga em 1 min, sons normais', { mode: 1, timeout: 60000, sound: 1, haptic: 1, dnd: 1 }],
  jogo: ['Jogo', 'Brilho alto fixo, tela não apaga por 10 min, sem sons de toque, Não perturbe (prioridade)', { mode: 0, bright: 230, timeout: 600000, sound: 0, haptic: 0, dnd: 2 }],
  viagem: ['Viagem', 'Brilho baixo, tela apaga em 30 s, sem sons de toque e vibração', { mode: 0, bright: 70, timeout: 30000, sound: 0, haptic: 0, dnd: 1 }],
  noite: ['Noite', 'Brilho mínimo, tela apaga em 30 s, Não perturbe (só alarmes)', { mode: 0, bright: 15, timeout: 30000, sound: 0, haptic: 0, dnd: 4 }]
};

function applyProfile(id) {
  var p = PROFILES[id]; if (!p) return;
  if (!Native.isNative) return toast('Os perfis funcionam no app Android');
  var v = p[2], done = [], miss = [];
  if (Native.act('canWriteSettings')) {
    Native.act('putSys', 'screen_brightness_mode', v.mode);
    if (v.bright != null) Native.act('putSys', 'screen_brightness', v.bright);
    Native.act('putSys', 'screen_off_timeout', v.timeout);
    Native.act('putSys', 'sound_effects_enabled', v.sound);
    Native.act('putSys', 'haptic_feedback_enabled', v.haptic);
    done.push('brilho e tela');
  } else miss.push('write');
  if (Native.act('dndAccess')) { Native.act('setDnd', v.dnd); done.push('Não perturbe'); } else if (v.dnd !== 1) miss.push('dnd');
  Store.set('orbit_profile', { id: id, at: Date.now() });
  Sheet.open('Perfil ' + p[0], '<div class="bigval">' + esc(p[0]) + '<small> ativo</small></div>' + kv('Aplicado', done.join(' · ') || 'nada') +
    (miss.length ? '<div class="warnbox">Faltou permissão para: ' + miss.map(function (m) { return m === 'write' ? 'brilho/tempo de tela' : 'Não perturbe'; }).join(', ') + '</div>' +
      (miss.indexOf('write') >= 0 ? '<button class="btng" onclick="Native.act(\'requestWriteSettings\')">Liberar modificar configurações</button> ' : '') +
      (miss.indexOf('dnd') >= 0 ? '<button class="btng" onclick="Native.act(\'requestDndAccess\')">Liberar Não perturbe</button>' : '') : '') +
    note(p[1] + '. Para voltar, toque no perfil Dia.'));
  if (curPage === 'auto') Auto.render();
}

var Auto = (function () {
  function row(k, it, lim) {
    var info = OPT_INFO[k] || [k, ''], on = it && it.on;
    var last = it && it.last ? 'última vez ' + dayHour(it.last) + (it.res ? ': ' + it.res : '') : '';
    var runnable = k.indexOf('job.') === 0;
    var limTxt = lim && (k === 'job.ram' || k === 'job.charge') ? '<em class="limtag">Android 14+: só limpa o cache do Orbit</em>' : '';
    return '<div class="aurow"><label class="swrow"><div class="st"><b>' + esc(info[0]) + '</b><span>' + esc(info[1]) + '</span>' + limTxt +
      (last ? '<span class="aulast">' + esc(last) + '</span>' : '') + '</div><input type="checkbox" class="sw" data-k="' + k + '"' + (on ? ' checked' : '') + '><i class="swi"></i></label>' +
      (runnable ? '<button class="btng sm" data-aurun="' + k.slice(4) + '">Rodar agora</button>' : '') + '</div>';
  }

  function render() {
    if (!Native.hasPro) {
      ['auList', 'auAlerts', 'auBoot', 'auShortcuts'].forEach(function (id) { $(id).innerHTML = ONLY_APP; });
      renderProfiles();
      return;
    }
    var l = Native.get('autoList') || { items: {} };
    Perms.load();
    Object.keys(AUTO_GROUPS).forEach(function (id) {
      $(id).innerHTML = AUTO_GROUPS[id].map(function (k) { return row(k, l.items[k], l.limited); }).join('');
    });
    $('auPerms').innerHTML = Perms.rows(['notif', 'files', 'battOpt']);
    renderProfiles();
    renderShortcuts();
  }

  function renderProfiles() {
    var cur = Store.get('orbit_profile', null);
    $('auProfiles').innerHTML = '<div class="profgrid">' + Object.keys(PROFILES).map(function (id) {
      var p = PROFILES[id];
      return '<button class="prof' + (cur && cur.id === id ? ' on' : '') + '" data-prof="' + id + '"><b>' + p[0] + '</b><span>' + esc(p[1]) + '</span></button>';
    }).join('') + '</div>' + note('Os perfis mudam só ajustes que o Android deixa um app mudar. Brilho e tempo de tela pedem "Modificar configurações do sistema".');
  }

  function renderShortcuts() {
    var p = Perms.cur;
    $('auShortcuts').innerHTML =
      '<div class="scrow"><div class="st"><b>Bloco "Orbit Boost"</b><span>Nas configurações rápidas (puxe a barra duas vezes)</span></div><button class="btng sm" id="auTile">Adicionar</button></div>' +
      '<div class="scrow"><div class="st"><b>Widget de RAM</b><span>Uso, espaço livre, temperatura e botão Boost</span></div><button class="btng sm" id="auWidget">Colocar na tela</button></div>' +
      '<div class="scrow"><div class="st"><b>Atalhos no ícone</b><span>Toque longo no ícone do Orbit: Boost, Limpeza, Monitor, Jogos</span></div><button class="btng sm" id="auPin">Fixar</button></div>' +
      (p.api < 33 ? note('No seu Android o bloco é adicionado à mão: abra as configurações rápidas, toque no lápis (editar) e arraste "Orbit Boost".') : '');
    $('auTile').onclick = ACTIONS.tile;
    $('auWidget').onclick = ACTIONS.widget;
    $('auPin').onclick = TOOLS.shortcuts;
  }

  function init() {
    var page = $('p-auto');
    page.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.prof) applyProfile(b.dataset.prof);
      else if (b.dataset.aurun) {
        if (!Native.act('autoRun', b.dataset.aurun)) return toast('Outra rotina está rodando');
        toast('Rodando…');
        poll(function () {
          var t = Native.get('taskStatus', 'auto') || {};
          if (t.state === 'run') return false;
          toast(t.result && t.result.text ? t.result.text : 'Pronto');
          render();
          return true;
        }, 600);
      }
    });
  }

  return { render: render, init: init };
})();
