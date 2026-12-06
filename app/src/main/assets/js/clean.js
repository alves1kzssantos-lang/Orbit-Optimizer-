/* =========================================================
   clean.js — tela Limpeza (StorageCleaner.kt)
   Analisar → categorias com o que foi achado → marcar → limpar.
   O valor liberado é medido (espaço livre depois − antes).
   ========================================================= */

var CLEAN_CATS = {
  junk: ['Logs e temporários', '.log, .tmp, pastas de cache e downloads incompletos', 'Seguro'],
  thumbs: ['Miniaturas em cache', 'Pastas .thumbnails: a galeria recria quando precisar', 'Seguro'],
  cache: ['Cache dos apps (pasta Android)', 'Android/data/…/cache de cada app', 'Seguro'],
  apkold: ['Instaladores já instalados', 'APKs de apps que você já tem instalados', 'Seguro'],
  empty: ['Pastas vazias', 'Pastas sem nenhum arquivo dentro', 'Seguro'],
  trash: ['Lixeira da galeria', 'Fotos e vídeos que você já apagou (somem sozinhos em 30 dias)', 'Revisar'],
  apk: ['Outros APKs', 'Instaladores de apps que não estão instalados', 'Revisar'],
  dupmedia: ['Mídias repetidas', 'Fotos, vídeos e áudios idênticos — o original fica', 'Revisar'],
  dup: ['Arquivos duplicados', 'Arquivos idênticos byte a byte — o original fica', 'Revisar'],
  old: ['Downloads antigos', 'Na pasta Download há mais de 60 dias', 'Revisar'],
  large: ['Arquivos grandes', 'Acima de 100 MB', 'Revisar']
};

var Clean = (function () {
  var res = null, sel = {}, open = {}, stopPoll = null, sysPoll = false;

  function free() { return Native.get('storageInfo') || Native.get('storage') || {}; }

  function renderHero() {
    var s = free(), used = s.total ? (s.total - s.free) / s.total : 0;
    var r = 54, c = 2 * Math.PI * r;
    $('clRing').innerHTML = '<svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="' + r + '" class="rbg"/><circle cx="64" cy="64" r="' + r + '" class="rfg" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - used)).toFixed(1) + '"/></svg>' +
      '<div class="rin"><b>' + Math.round(used * 100) + '%</b><span>ocupado</span></div>';
    $('clFreeTxt').textContent = s.total ? fmtBytes(s.free) + ' livres de ' + fmtBytes(s.total) : 'Armazenamento';
  }

  function refreshPerms() {
    if (!Native.hasPro) { $('clPerms').innerHTML = '<div class="note">A limpeza mexe nos arquivos do aparelho e funciona no app Android.</div>'; return; }
    var p = Perms.load(), need = ['files'];
    if (p.api >= 26) need.push('usage');
    $('clPerms').innerHTML = Perms.rows(need);
    renderApps();
    renderHero();
  }

  /* ---------- varredura ---------- */
  function scan() {
    if (!Native.hasPro) return toast('A limpeza funciona no app Android');
    var p = Perms.load();
    if (!p.files) { toast('Libere o acesso aos arquivos para a varredura'); Perms.ask('files'); return; }
    if (!Native.act('cleanScan')) { toast('Já existe uma varredura ou limpeza em andamento'); }
    res = null; sel = {};
    $('clCats').innerHTML = ''; $('clBar').classList.add('hidden');
    $('clScan').disabled = true; $('clStop').classList.remove('hidden');
    $('clFound').textContent = '0 B'; $('clFoundSub').textContent = 'procurando…';
    if (stopPoll) stopPoll();
    stopPoll = poll(function () {
      var st = Native.get('cleanStatus') || {};
      var ph = st.phase === 'apps' ? 'lendo o cache dos apps' : (st.phase === 'hash' ? 'comparando arquivos iguais' : 'varrendo pastas');
      $('clFound').textContent = fmtBytes(st.found || 0);
      $('clFoundSub').textContent = ph + ' · ' + (st.scanned || 0).toLocaleString('pt-BR') + ' arquivos';
      $('clPath').textContent = st.dir || '';
      var pct = st.phase === 'hash' && st.hashTotal ? 60 + 38 * st.hashDone / st.hashTotal : (st.phase === 'apps' ? 8 : Math.min(58, 10 + Math.log10(1 + (st.scanned || 0)) * 10));
      $('clFill').style.width = pct + '%';
      if (st.state === 'run') return false;
      $('clScan').disabled = false; $('clStop').classList.add('hidden');
      $('clFill').style.width = '100%';
      if (st.state === 'error') { $('clFoundSub').textContent = 'erro: ' + (st.error || 'desconhecido'); return true; }
      load();
      return true;
    }, 400);
  }

  function load() {
    res = Native.get('cleanResults');
    if (!res || !res.cats) return;
    sel = {};
    res.cats.forEach(function (c) { if (c.def) sel[c.key] = 'all'; });
    $('clFound').textContent = fmtBytes(res.total);
    $('clFoundSub').textContent = res.cats.length + ' categorias · ' + (res.scanned || 0).toLocaleString('pt-BR') + ' arquivos analisados em ' + fmtNum((res.ms || 0) / 1000, 1) + ' s' + (res.partialHash ? ' · duplicados muito grandes ficaram de fora' : '');
    $('clPath').textContent = '';
    $('clWhen').textContent = 'agora';
    Store.set('orbit_clean_last', { at: Date.now(), total: res.total });
    if (res.appCache) renderApps(res.appCache);
    renderCats();
  }

  function selBytes() {
    var t = 0, n = 0;
    (res ? res.cats : []).forEach(function (c) {
      var s = sel[c.key];
      // "all" = tudo que pode sair; c.bytes já não conta os originais dos duplicados
      if (s === 'all') { t += c.bytes; n += c.n - c.items.filter(function (i) { return i.keep; }).length; }
      else if (s && s.length) s.forEach(function (ix) { var it = c.items[ix]; if (it && !it.keep) { t += it.size; n++; } });
    });
    return [t, n];
  }

  function renderCats() {
    if (!res) return;
    if (!res.cats.length) { $('clCats').innerHTML = '<div class="card"><div class="empty">Nada para limpar no armazenamento agora. 🎉</div></div>'; $('clBar').classList.add('hidden'); return; }
    $('clCats').innerHTML = res.cats.map(function (c) {
      var info = CLEAN_CATS[c.key] || [c.key, '', ''], s = sel[c.key], all = s === 'all', some = s && s.length;
      return '<div class="card ccat' + (all || some ? ' on' : '') + '" id="cc-' + c.key + '">' +
        '<div class="cchead" data-cc="' + c.key + '"><label class="ccheck"><input type="checkbox" data-ccall="' + c.key + '"' + (all ? ' checked' : '') + '><i></i></label>' +
        '<div class="cct"><b>' + esc(info[0]) + '</b><span>' + esc(info[1]) + '</span></div>' +
        '<div class="ccv"><b>' + fmtBytes(c.bytes) + '</b><span>' + c.n + ' ' + (c.key === 'empty' ? 'pastas' : 'itens') + ' · <i class="' + (info[2] === 'Seguro' ? 'safe' : 'rev') + '">' + info[2] + '</i></span></div>' +
        '<button class="btng sm" data-ccopen="' + c.key + '">' + (open[c.key] ? 'Fechar' : 'Ver') + '</button></div>' +
        (open[c.key] ? itemsHtml(c) : '') + '</div>';
    }).join('');
    var sb = selBytes();
    $('clBar').classList.remove('hidden');
    $('clSel').textContent = fmtBytes(sb[0]);
    $('clSelN').textContent = sb[1] + ' itens marcados';
    $('clGo').disabled = !sb[1];
  }

  function itemsHtml(c) {
    var s = sel[c.key];
    return '<div class="citems">' + c.items.map(function (it) {
      var on = s === 'all' ? it.pre && !it.keep : (s && s.indexOf(it.i) >= 0);
      return '<label class="citem' + (it.keep ? ' keep' : '') + '">' + (it.keep ? '<span class="kp">fica</span>' : '<input type="checkbox" data-ci="' + c.key + ':' + it.i + '"' + (on ? ' checked' : '') + '>') +
        '<div class="cin"><b>' + esc(it.name) + '</b><span>' + esc((it.note ? it.note + ' · ' : '') + (it.dir || '/')) + (it.mt ? ' · ' + fmtDate(it.mt) : '') + '</span></div>' +
        '<em>' + (it.isDir && c.key === 'empty' ? 'pasta' : fmtBytes(it.size)) + '</em></label>';
    }).join('') + (c.more ? '<div class="note">+ ' + c.more + ' itens menores (entram ao marcar a categoria inteira)</div>' : '') + '</div>';
  }

  function toggleCat(key, on) {
    sel[key] = on ? 'all' : undefined;
    if (!on) delete sel[key];
    renderCats();
  }

  function toggleItem(key, ix, on) {
    var c = res.cats.filter(function (x) { return x.key === key; })[0]; if (!c) return;
    var s = sel[key];
    if (s === 'all') s = c.items.filter(function (i) { return i.pre && !i.keep; }).map(function (i) { return i.i; });
    s = (s || []).filter(function (x) { return x !== ix; });
    if (on) s.push(ix);
    if (s.length) sel[key] = s; else delete sel[key];
    renderCats();
  }

  /* ---------- limpar ---------- */
  function confirmClean() {
    var sb = selBytes();
    if (!sb[1]) return;
    var rev = Object.keys(sel).filter(function (k) { return CLEAN_CATS[k] && CLEAN_CATS[k][2] === 'Revisar'; });
    Sheet.open('Apagar ' + fmtBytes(sb[0]) + '?', '<div class="bigval">' + fmtBytes(sb[0]) + '<small> · ' + sb[1] + ' itens</small></div>' +
      (rev.length ? '<div class="warnbox">Você marcou itens para revisar: ' + rev.map(function (k) { return esc(CLEAN_CATS[k][0]); }).join(', ') + '. Eles vão para sempre (não há lixeira).</div>' : '') +
      note('Só sai o que está marcado. Antes de apagar, o Orbit confere se cada arquivo ainda é o mesmo da varredura. O original de cada duplicado sempre fica.') +
      '<button class="optbtn" id="clConfirm">Apagar agora</button>');
    $('clConfirm').onclick = run;
  }

  function run() {
    var payload = {};
    Object.keys(sel).forEach(function (k) { payload[k] = sel[k]; });
    if (!Native.act('cleanRun', JSON.stringify(payload))) { Sheet.close(); return toast('Faça uma nova análise antes de limpar'); }
    Sheet.body('<div class="bigval" id="clRunV">0%</div><div class="prog"><div class="progfill" id="clRunF"></div></div><div class="muted" style="text-align:center;margin-top:8px" id="clRunS">apagando…</div>');
    poll(function () {
      var st = Native.get('cleanStatus') || {}, c = st.clean || {};
      if (c.total) { var p = Math.round(c.done / c.total * 100); $('clRunV').textContent = p + '%'; $('clRunF').style.width = p + '%'; $('clRunS').textContent = c.done + ' de ' + c.total; }
      if (c.state !== 'done') return false;
      var r = c.result || {};
      $('shTitle').textContent = 'Limpeza concluída';
      Sheet.body('<div class="bigval">' + fmtBytes(r.measured) + '<small> liberados</small></div>' +
        kv('Espaço livre agora', fmtBytes(r.freeAfter), 'ok') + kv('Itens apagados', r.deleted) + kv('Soma dos arquivos', fmtBytes(r.bytes)) +
        (r.failed ? kv('Não apagados', r.failed + ' (mudaram desde a análise ou estão protegidos)', 'warn') : '') +
        note('"Liberados" é medido: espaço livre depois menos antes. Pode diferir da soma dos arquivos porque o Android reserva e reorganiza espaço.') +
        '<button class="btng" style="margin-top:12px" onclick="Sheet.close();Clean.scan()">Analisar de novo</button>');
      res = null; sel = {};
      $('clCats').innerHTML = ''; $('clBar').classList.add('hidden');
      $('clFound').textContent = fmtBytes(r.measured); $('clFoundSub').textContent = 'liberados agora';
      renderHero(); renderHist();
      return true;
    }, 400);
  }

  /* ---------- cache dos apps ---------- */
  function renderApps(ac) {
    var el = $('clApps'); if (!el) return;
    if (!Native.hasPro) { el.innerHTML = '<div class="muted">Funciona no app Android.</div>'; return; }
    var p = Perms.cur, s = Native.get('storageInfo') || {};
    var html = '';
    if (s.cacheBytes != null) html += '<div class="statline"><b>' + fmtBytes(s.cacheBytes) + '</b><span>de cache somando todos os apps</span></div>';
    else html += '<div class="muted" style="margin:6px 0 10px">Libere o Acesso ao uso para ver quanto cache cada app guarda.</div>';
    html += '<div class="acts">';
    if (p.api >= 30) html += '<button class="btnp sm" id="clSys">Limpar cache (sistema)</button>';
    else if (p.api >= 26 && s.reclaimable > 0) html += '<button class="btnp sm" id="clAlloc">Pedir ao Android: ' + fmtBytes(s.reclaimable) + '</button>';
    html += '<button class="btng" id="clDeep">App por app (guiado)</button></div>';
    var apps = ac && ac.apps ? ac.apps.slice(0, 8) : [];
    if (apps.length) html += '<div class="applist" style="margin-top:8px">' + apps.map(function (a) {
      return '<div class="row"><div class="an"><b>' + esc(a.label) + '</b><span>' + fmtBytes(a.cache) + ' de cache</span></div><button class="btng sm" data-pkg="' + esc(a.pkg) + '" data-act="open">Abrir</button></div>';
    }).join('') + '</div>';
    html += note(p.api >= 30 ? 'O botão do sistema limpa a pasta de cache externa de todos os apps de uma vez (o Android confirma). O cache interno de cada app sai app por app: o Orbit abre a tela de cada um e você toca em "Limpar cache".'
      : 'No Android 8–10 o Orbit pede ao sistema para apagar cache acima da reserva dele. O botão guiado abre a tela de cada app para limpar o cache interno.');
    el.innerHTML = html;
    if ($('clSys')) $('clSys').onclick = sysClear;
    if ($('clAlloc')) $('clAlloc').onclick = allocClear;
    $('clDeep').onclick = function () { Boost4.deepOpen('cache'); };
  }

  function sysClear() {
    if (!Perms.load().files) { toast('Primeiro libere o acesso aos arquivos'); Perms.ask('files'); return; }
    if (!Native.act('sysCacheClear')) return toast('Não foi possível abrir a limpeza do sistema');
    sysPoll = true;
  }

  function checkSysCache() {
    if (!sysPoll) return;
    poll(function () {
      var s = Native.get('sysCacheStatus') || {};
      if (s.state === 'run') return false;
      sysPoll = false;
      if (s.state === 'done') {
        Sheet.open('Cache dos apps', '<div class="bigval">' + fmtBytes(s.measured) + '<small> liberados</small></div>' +
          kv('Confirmado no sistema', s.accepted ? 'sim' : 'não') + kv('Espaço livre agora', fmtBytes(s.after), 'ok') +
          note('Valor medido: espaço livre depois menos antes.'));
        renderHero(); refreshPerms();
      }
      return true;
    }, 500);
  }

  function allocClear() {
    if (!Native.act('taskStart', 'alloc', '')) return;
    Sheet.open('Pedindo ao Android', '<div class="bigval">…</div>');
    poll(function () {
      var t = Native.get('taskStatus', 'alloc') || {};
      if (t.state === 'run') return false;
      var r = t.result || {};
      Sheet.body(r.error ? '<div class="empty">' + esc(r.error) + '</div>' : '<div class="bigval">' + fmtBytes(r.measured) + '<small> liberados</small></div>' + kv('O sistema disse que podia liberar', fmtBytes(r.reclaimable)) + note('Medido: espaço livre depois menos antes.'));
      renderHero(); refreshPerms();
      return true;
    }, 500);
  }

  function renderHist() {
    var h = Native.get('cleanHistory') || [];
    var tot = h.reduce(function (a, x) { return a + (x.measured || x.bytes || 0); }, 0);
    $('clHist').innerHTML = h.length ? '<div class="muted" style="margin-bottom:6px">' + h.length + ' limpezas · ' + fmtBytes(tot) + ' no total</div>' + h.slice(-8).reverse().map(function (x) {
      return kv(dayHour(x.at) + (x.auto ? ' · automática' : ''), fmtBytes(x.measured != null ? x.measured : x.bytes) + (x.n ? ' · ' + x.n + ' itens' : ''));
    }).join('') : '<div class="muted">Nenhuma limpeza ainda.</div>';
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    var o = t.closest && t.closest('[data-ccopen]');
    if (o) { open[o.dataset.ccopen] = !open[o.dataset.ccopen]; renderCats(); return; }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset && t.dataset.ccall) toggleCat(t.dataset.ccall, t.checked);
    else if (t.dataset && t.dataset.ci) { var p = t.dataset.ci.split(':'); toggleItem(p[0], +p[1], t.checked); }
  });

  function init() {
    $('clScan').onclick = scan;
    $('clStop').onclick = function () { Native.act('cleanCancel'); };
    $('clGo').onclick = confirmClean;
    $('clAll').onclick = function () { if (!res) return; res.cats.forEach(function (c) { if (CLEAN_CATS[c.key] && CLEAN_CATS[c.key][2] === 'Seguro') sel[c.key] = 'all'; }); renderCats(); };
    $('clNone').onclick = function () { sel = {}; renderCats(); };
  }

  function enter() {
    refreshPerms();
    renderHist();
    var last = Store.get('orbit_clean_last', null);
    if (last && !res) $('clWhen').textContent = 'última análise ' + dayHour(last.at);
    // varredura em andamento (voltou para a tela)
    var st = Native.hasPro ? (Native.get('cleanStatus') || {}) : {};
    if (st.state === 'run') { $('clScan').disabled = true; scan(); }
    else if (st.state === 'done' && !res) load();
  }

  /** Atalho do catálogo: abre a categoria (e analisa se precisar). */
  function focus(key) {
    if (key === 'appcache') { var el = $('clApps'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (!res) { scan(); toast('Analisando… a categoria abre no resultado'); }
    open[key === 'dup' ? 'dup' : key] = true;
    if (key === 'dup') open.dupmedia = true;
    if (res) { renderCats(); var el2 = $('cc-' + key); if (el2) el2.scrollIntoView({ behavior: 'smooth', block: 'start' }); else toast('Nada encontrado nessa categoria'); }
  }

  return { init: init, enter: enter, scan: scan, focus: focus, refreshPerms: refreshPerms, checkSysCache: checkSysCache };
})();
