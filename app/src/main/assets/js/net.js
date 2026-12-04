/* =========================================================
   net.js — aba Rede: diagnóstico e limpeza da conexão

   O que é medido de verdade:
   · latência (ping), variação (jitter) e perda, com pedidos HTTPS
     curtos a servidores do Google e da Cloudflare
   · tempo de resposta dos DNS públicos (Cloudflare, Google, Quad9)
   · Wi-Fi: sinal, faixa (2,4 / 5 / 6 GHz) e velocidade do link

   O que a limpeza faz no aparelho (sem root):
   · encerra apps em segundo plano que podem estar usando a rede
   · limpa o cache de rede do Orbit
   · se a medição encontrou falhas, pede ao Android para revalidar a conexão
   ========================================================= */

var NET_PROBES = [
  'https://www.google.com/generate_204',
  'https://www.cloudflare.com/cdn-cgi/trace',
  'https://connectivitycheck.gstatic.com/generate_204'
];
var DNS_SERVERS = [
  { name: 'Cloudflare', host: 'one.one.one.one', url: 'https://cloudflare-dns.com/dns-query?ct=application/dns-json&type=A&name=' },
  { name: 'Google', host: 'dns.google', url: 'https://dns.google/resolve?type=A&name=' },
  { name: 'Quad9', host: 'dns.quad9.net', url: 'https://dns.quad9.net:5053/dns-query?type=A&name=' }
];

/** Um pedido curto com limite de tempo. Resolve com ms ou null (falhou/expirou). */
function probe(url, timeoutMs) {
  return new Promise(function (resolve) {
    var done = false, ctrl = window.AbortController ? new AbortController() : null;
    var t0 = performance.now();
    var timer = setTimeout(function () { if (!done) { done = true; if (ctrl) ctrl.abort(); resolve(null); } }, timeoutMs || 2500);
    fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + '_=' + Date.now(), { mode: 'no-cors', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function () { if (!done) { done = true; clearTimeout(timer); resolve(performance.now() - t0); } })
      .catch(function () { if (!done) { done = true; clearTimeout(timer); resolve(null); } });
  });
}

/** n pedidos em sequência; devolve { ping, jitter, loss, first, samples } */
function measureLatency(n, onTick) {
  var times = [], fails = 0, first = null, i = 0;
  return new Promise(function (resolve) {
    (function next() {
      if (i >= n) {
        var ok = times.slice().sort(function (a, b) { return a - b; });
        var med = ok.length ? ok[Math.floor(ok.length / 2)] : null, j = 0;
        for (var k = 1; k < times.length; k++) j += Math.abs(times[k] - times[k - 1]);
        return resolve({
          ping: med, jitter: times.length > 1 ? j / (times.length - 1) : null,
          loss: n ? fails / n * 100 : 0, first: first, samples: times.length
        });
      }
      var url = NET_PROBES[i % NET_PROBES.length];
      i++;
      probe(url, 2500).then(function (ms) {
        if (ms == null) fails++;
        else if (first == null) first = ms;      // 1º pedido: inclui DNS + abertura da conexão
        else times.push(ms);
        if (onTick) onTick(i, n, ms);
        setTimeout(next, 120);
      });
    })();
  });
}

/** Melhor tempo de 3 consultas de nome aleatório em cada DNS. */
function measureDns() {
  return Promise.all(DNS_SERVERS.map(function (d) {
    var best = null, k = 0;
    return new Promise(function (resolve) {
      (function rep() {
        if (k >= 3) return resolve({ name: d.name, host: d.host, ms: best });
        k++;
        probe(d.url + 'o' + Math.random().toString(36).slice(2, 9) + '.example.com', 3000).then(function (ms) {
          if (ms != null && (best == null || ms < best)) best = ms;
          rep();
        });
      })();
    });
  }));
}

function netGrade(m) {
  if (!m || m.ping == null) return ['Sem conexão', 'bad', 0];
  var p = m.ping, j = m.jitter || 0, l = m.loss || 0;
  if (p < 60 && j < 15 && l === 0) return ['Excelente para jogar', 'ok', 4];
  if (p < 100 && j < 30 && l <= 5) return ['Boa para jogar', 'ok', 3];
  if (p < 160 && l <= 10) return ['Regular: pode ter atrasos', 'warn', 2];
  return ['Ruim para jogos online', 'bad', 1];
}

function bandOf(mhz) { return !mhz ? null : mhz < 3000 ? '2,4 GHz' : mhz < 5925 ? '5 GHz' : '6 GHz'; }

/* ---------- painel ---------- */
function showGauge(m) {
  var ping = m && m.ping != null ? m.ping : null;
  $('gPing').textContent = ping == null ? '—' : fmtNum(ping);
  // 0 ms = arco vazio, 200 ms ou mais = cheio; a cor diz se está bom
  var frac = ping == null ? 0 : clamp(ping / 200, 0.04, 1);
  var g = netGrade(m), arc = $('gArc');
  arc.style.strokeDashoffset = 100 - frac * 100;
  arc.style.stroke = g[1] === 'ok' ? 'var(--green)' : (g[1] === 'warn' ? 'var(--warn)' : 'var(--red)');
  $('netVerdict').innerHTML = ping == null && !m ? 'Toque em <b>Limpar e otimizar</b> para medir' : '<span class="' + g[1] + '">' + esc(g[0]) + '</span>';
  $('nsJit').textContent = m && m.jitter != null ? fmtNum(m.jitter) + ' ms' : '—';
  $('nsLoss').textContent = m ? fmtNum(m.loss) + '%' : '—';
  $('nsFirst').textContent = m && m.first != null ? fmtNum(m.first) + ' ms' : '—';
}

function renderConn() {
  var n = Native.get('network');
  $('netType').textContent = n ? (NET_T[n.type] || n.type) : (navigator.onLine ? 'Online' : 'Offline');
  $('netType').className = 'netpill' + (n && n.type === 'none' ? ' bad' : '');
  renderWifi();
}

function renderWifi() {
  var box = $('wifiBox');
  if (!Native.isNative) { box.innerHTML = '<div class="empty">Os detalhes do Wi-Fi aparecem no app Android.</div>'; return; }
  var w = Native.get('wifi'), n = Native.get('network');
  if (!w || !w.connected) {
    box.innerHTML = kv('Conexão', n ? (NET_T[n.type] || n.type) : '—') +
      (n && n.downKbps ? kv('Banda estimada', fmtNum(n.downKbps / 1000, 1) + ' Mbps') : '') +
      note(n && n.type === 'cell' ? 'Nos dados móveis o ping costuma ser maior. Para jogar, prefira um Wi-Fi 5 GHz.' : 'Conecte-se a um Wi-Fi para ver sinal, faixa e velocidade.');
    return;
  }
  var bars = '';
  for (var i = 0; i < 4; i++) bars += '<i class="' + (w.level != null && w.level > i ? 'on' : '') + '" style="height:' + (6 + i * 4) + 'px"></i>';
  var band = bandOf(w.freqMhz), tips = [];
  if (band === '2,4 GHz') tips.push('Você está no 2,4 GHz. Se o roteador tiver uma rede 5 GHz, use ela para jogar: menos interferência e ping mais estável.');
  if (w.rssi != null && w.rssi < -70) tips.push('Sinal fraco: chegue mais perto do roteador ou tire obstáculos do caminho.');
  box.innerHTML = '<div class="wifisig"><div class="bars">' + bars + '</div><div><b>' + (w.rssi != null ? w.rssi + ' dBm' : '—') + '</b><span>' +
    (w.rssi == null ? '' : w.rssi >= -55 ? 'sinal excelente' : w.rssi >= -67 ? 'sinal bom' : w.rssi >= -75 ? 'sinal fraco' : 'sinal ruim') + '</span></div></div>' +
    kv('Faixa', band) + kv('Velocidade do link', w.linkMbps ? w.linkMbps + ' Mbps' : null) +
    (w.rxMbps ? kv('Recebendo / enviando', w.rxMbps + ' / ' + (w.txMbps || '—') + ' Mbps') : '') +
    (tips.length ? note(tips.join(' ')) : note('Wi-Fi em boas condições para jogar.'));
}

function renderDns(list) {
  var box = $('dnsBox');
  if (!list) { box.innerHTML = '<div class="empty">Roda junto com a limpeza.</div>'; return; }
  var ok = list.filter(function (d) { return d.ms != null; }).sort(function (a, b) { return a.ms - b.ms; });
  if (!ok.length) { box.innerHTML = '<div class="empty">Não foi possível testar os DNS agora.</div>'; return; }
  var best = ok[0], n = Native.get('network');
  box.innerHTML = list.map(function (d) {
    return kv(d.name, d.ms != null ? fmtNum(d.ms) + ' ms' : 'falhou', d === best ? 'ok' : '');
  }).join('') +
    '<div class="dnsbest"><span>Mais rápido daqui</span><b class="mono">' + esc(best.host) + '</b></div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btng sm" id="dnsCopy">Copiar endereço</button><button class="btng sm" id="dnsOpen">Abrir configurações</button></div>' +
    note('No Android: Configurações › Rede e internet › DNS privado › "Nome do host do provedor" › cole o endereço. ' +
      (n && n.privateDns ? 'Seu DNS privado já está ligado.' : 'Hoje seu DNS privado está desligado.'));
  $('dnsCopy').onclick = function () {
    if (Native.isNative) Native.act('copyText', best.host);
    else if (navigator.clipboard) navigator.clipboard.writeText(best.host).catch(function () {});
    toast('Endereço copiado: ' + best.host);
  };
  $('dnsOpen').onclick = function () { if (!Native.openSettings('wireless')) toast('Abra as configurações de rede do aparelho'); };
}

/* ---------- etapas ---------- */
var NET_STEPS = [
  'Diagnóstico da conexão',
  'Medindo a latência (antes)',
  'Encerrando apps em segundo plano',
  'Limpando o cache de rede do Orbit',
  'Revalidando a conexão',
  'Testando servidores DNS',
  'Medindo a latência (depois)'
];
function stepsHtml() {
  return NET_STEPS.map(function (t, i) {
    return '<div class="step" id="ns' + i + '"><span class="sdot"></span><div class="stxt"><b>' + esc(t) + '</b><span class="sdet" id="nsd' + i + '"></span></div></div>';
  }).join('');
}
function stepState(i, state, detail) {
  var el = $('ns' + i); if (!el) return;
  el.className = 'step ' + state;
  if (detail != null) $('nsd' + i).textContent = detail;
}

/* ---------- limpeza completa ---------- */
var netRunning = false;
function runNetClean() {
  if (netRunning) return;
  if (!canUse('net')) return askUpgrade('net');
  netRunning = true;
  var btn = $('netRun'); btn.disabled = true; btn.lastChild.textContent = ' Otimizando…';
  $('netSteps').innerHTML = stepsHtml();
  $('netResult').classList.add('hidden');
  var res = { at: Date.now() };

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  Promise.resolve()
    .then(function () {                                  // 1. diagnóstico
      stepState(0, 'run');
      renderConn();
      var n = Native.get('network');
      res.type = n ? n.type : (navigator.onLine ? 'online' : 'none');
      stepState(0, 'done', n ? (NET_T[n.type] || n.type) + (n.signalDbm != null ? ' · ' + n.signalDbm + ' dBm' : '') : 'conexão do navegador');
      return wait(250);
    })
    .then(function () {                                  // 2. latência antes
      stepState(1, 'run');
      return measureLatency(12, function (i, n) { $('nsd1').textContent = i + '/' + n + ' pedidos'; });
    })
    .then(function (m) {
      res.before = m; showGauge(m);
      stepState(1, m.ping == null ? 'warn' : 'done', m.ping == null ? 'sem resposta dos servidores' :
        fmtNum(m.ping) + ' ms · jitter ' + fmtNum(m.jitter) + ' ms · perda ' + fmtNum(m.loss) + '%');
      stepState(2, 'run');                               // 3. segundo plano
      if (!Native.isNative) { stepState(2, 'skip', 'disponível no app Android'); return null; }
      return new Promise(function (r) { doBoost(r); });
    })
    .then(function (b) {
      if (b) stepState(2, 'done', b.apps + ' apps verificados · ' + fmtBytes(b.freed) + ' de RAM');
      else if (Native.isNative) stepState(2, 'warn', 'não foi possível encerrar agora');
      stepState(3, 'run');                               // 4. cache de rede
      if (Native.isNative) {
        Native.act('clearWebCache');
        var c = Native.act('clearOwnCache');
        stepState(3, 'done', c ? fmtBytes(c.freed) + ' liberados' : 'feito');
      } else stepState(3, 'skip', 'disponível no app Android');
      return wait(300);
    })
    .then(function () {                                  // 5. revalidar só se houve falha
      stepState(4, 'run');
      var bad = !res.before || res.before.ping == null || res.before.loss > 0;
      if (!bad) { stepState(4, 'done', 'conexão estável, não precisou'); return wait(200); }
      if (Native.isNative && Native.act('revalidateNetwork')) {
        stepState(4, 'run', 'o Android está testando a conexão…');
        return wait(3000).then(function () { stepState(4, 'done', 'conexão revalidada pelo sistema'); });
      }
      stepState(4, 'warn', 'use "Reconectar rede" nas ações rápidas');
      return wait(200);
    })
    .then(function () {                                  // 6. DNS
      stepState(5, 'run');
      return measureDns();
    })
    .then(function (d) {
      res.dns = d; renderDns(d);
      var ok = d.filter(function (x) { return x.ms != null; }).sort(function (a, b) { return a.ms - b.ms; });
      stepState(5, ok.length ? 'done' : 'warn', ok.length ? 'mais rápido: ' + ok[0].name + ' (' + fmtNum(ok[0].ms) + ' ms)' : 'sem resposta');
      stepState(6, 'run');                               // 7. latência depois
      return measureLatency(12, function (i, n) { $('nsd6').textContent = i + '/' + n + ' pedidos'; });
    })
    .then(function (m) {
      res.after = m; showGauge(m);
      stepState(6, m.ping == null ? 'warn' : 'done', m.ping == null ? 'sem resposta dos servidores' :
        fmtNum(m.ping) + ' ms · jitter ' + fmtNum(m.jitter) + ' ms · perda ' + fmtNum(m.loss) + '%');
      showNetResult(res);
      var h = Store.get('orbit_net_hist', []);
      h.push({ at: res.at, type: res.type, b: res.before, a: res.after });
      Store.set('orbit_net_hist', h.slice(-15));
      renderNetHist();
      $('netWhen').textContent = 'agora';
    })
    .catch(function () { toast('A limpeza parou: verifique a conexão'); })
    .then(function () { btn.disabled = false; btn.lastChild.textContent = ' Limpar e otimizar de novo'; netRunning = false; });
}

function showNetResult(r) {
  var b = r.before || {}, a = r.after || {}, box = $('netResult');
  function row(label, x, y, unit, lowerIsBetter) {
    if (x == null && y == null) return '';
    var mx = Math.max(x || 0, y || 0, 1), better = x != null && y != null && (lowerIsBetter ? y < x : y > x);
    var diff = x != null && y != null ? Math.round(y - x) : null;
    return '<div class="cmp-row"><div class="cmp-l">' + label + '</div>' +
      '<div class="cmp-bars"><div class="cb before" style="width:' + ((x || 0) / mx * 100) + '%"><span>' + (x != null ? fmtNum(x) + unit : '—') + '</span></div>' +
      '<div class="cb after" style="width:' + ((y || 0) / mx * 100) + '%"><span>' + (y != null ? fmtNum(y) + unit : '—') + '</span></div></div>' +
      '<div class="cmp-d ' + (diff == null ? '' : better ? 'ok' : (diff === 0 ? '' : 'warn')) + '">' + (diff == null ? '' : diff === 0 ? 'igual' : (diff > 0 ? '+' : '') + fmtNum(diff) + unit) + '</div></div>';
  }
  var g = netGrade(a);
  box.innerHTML = '<div class="clabel"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 6L9 17l-5-5"/></svg> Resultado<span class="sp"></span><span class="legend2"><i class="lb"></i>antes <i class="la"></i>depois</span></div>' +
    row('Ping', b.ping, a.ping, ' ms', true) + row('Jitter', b.jitter, a.jitter, ' ms', true) + row('Perda', b.loss, a.loss, '%', true) +
    '<div class="netfinal ' + g[1] + '">' + esc(g[0]) + '</div>' +
    note('A internet em si vem do seu provedor: a limpeza tira o que atrapalha dentro do aparelho e escolhe o melhor caminho. Se o ping continuar alto, use "Reconectar rede" ou o DNS mais rápido.');
  box.classList.remove('hidden');
}

function renderNetHist() {
  var h = Store.get('orbit_net_hist', []).slice().reverse();
  $('netHist').innerHTML = h.length ? h.map(function (x) {
    var b = x.b || {}, a = x.a || {};
    return '<div class="kv"><div class="k">' + new Date(x.at).toLocaleString('pt-BR') + ' · ' + esc(NET_T[x.type] || x.type || '') + '</div><div class="v">' +
      (b.ping != null ? fmtNum(b.ping) : '—') + ' → <span class="' + netGrade(a)[1] + '">' + (a.ping != null ? fmtNum(a.ping) : '—') + ' ms</span></div></div>';
  }).join('') : '<div class="empty">Nenhum teste ainda.</div>';
}

function initNet() {
  renderConn(); renderNetHist();
  var h = Store.get('orbit_net_hist', []);
  if (h.length) { showGauge(h[h.length - 1].a); $('netWhen').textContent = 'último: ' + new Date(h[h.length - 1].at).toLocaleString('pt-BR'); }
  else showGauge(null);
  if (!$('netSteps').innerHTML) $('netSteps').innerHTML = stepsHtml();
  if (!$('dnsBox').innerHTML) renderDns(null);
}

$('netRun').addEventListener('click', runNetClean);
$('netHistClear').addEventListener('click', function () { Store.set('orbit_net_hist', []); renderNetHist(); });
$('qaReconnect').addEventListener('click', function () { if (Native.isNative) Native.act('openInternetPanel'); else toast('Disponível no app Android'); });
$('qaSpeed').addEventListener('click', function () { TOOLS.speed(); });
$('qaData').addEventListener('click', function () { if (!Native.openSettings('dataUsage')) toast('Disponível no app Android'); });
$('qaNetSettings').addEventListener('click', function () { if (!Native.openSettings('wireless')) toast('Disponível no app Android'); });
