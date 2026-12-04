/* =========================================================
   core.js — utilidades usadas por todas as telas
   ========================================================= */

var $ = function (id) { return document.getElementById(id); };

/** Escapa texto antes de colocar dentro de innerHTML. */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** Bytes → "1,4 GB". Devolve "—" para valor ausente. */
function fmtBytes(b, dec) {
  if (b == null || !isFinite(b)) return '—';
  var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0, v = Math.abs(b);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  var d = dec != null ? dec : (v < 10 && i > 1 ? 1 : 0);
  return (b < 0 ? '-' : '') + v.toFixed(d).replace('.', ',') + ' ' + u[i];
}

function fmtNum(v, dec) {
  if (v == null || !isFinite(v)) return '—';
  return Number(v).toFixed(dec || 0).replace('.', ',');
}

function fmtDuration(ms) {
  if (ms == null || !isFinite(ms)) return '—';
  var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + m + 'min';
}

function fmtDate(ts) {
  if (!ts) return '—';
  var d = new Date(ts);
  return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

/** Anima um número até "to". Mantém o sufixo e as casas decimais pedidas. */
function countUp(el, to, dur, opts) {
  opts = opts || {};
  if (to == null || !isFinite(to)) { el.textContent = '—'; return; }
  var from = parseFloat(String(el.textContent).replace(',', '.'));
  if (!isFinite(from)) from = 0;
  var st = null, dec = opts.dec || 0, suf = opts.suf || '';
  function step(ts) {
    if (!st) st = ts;
    var p = Math.min(1, (ts - st) / dur), e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmtNum(from + (to - from) * e, dec) + suf;
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

var _toastT = null;
function toast(msg) {
  var t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastT);
  _toastT = setTimeout(function () { t.classList.remove('show'); }, 2600);
}

/** Troca a tela inteira (carregamento, chave, login, admin, app). */
function show(id) {
  ['load', 'app'].forEach(function (s) {
    $(s).classList.toggle('on', s === id);
  });
}

/** localStorage com proteção (pode falhar em modo privado). */
var Store = {
  get: function (k, def) { try { var v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

/** Desenha um gráfico de linha simples num <svg> a partir de uma lista de números. */
function drawSpark(svg, values, color) {
  if (!svg) return;
  var pts = values.filter(function (v) { return v != null && isFinite(v); });
  if (pts.length < 2) { svg.innerHTML = ''; return; }
  var mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), span = (mx - mn) || 1;
  var W = 120, H = 26, step = W / (pts.length - 1);
  var d = pts.map(function (v, i) {
    return (i ? 'L' : 'M') + (i * step).toFixed(1) + ' ' + (H - 3 - (v - mn) / span * (H - 6)).toFixed(1);
  }).join(' ');
  svg.innerHTML = '<path d="' + d + '" fill="none" stroke="' + (color || 'var(--green)') + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
}

/** Ícones de linha usados no menu e nas listas (24×24). */
var ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  funcs: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  game: '<rect x="2" y="7" width="20" height="10" rx="4"/><path d="M7 11v2M6 12h2M15 12h.01M18 12h.01"/>',
  boost: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  plans: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  about: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-5M12 8h.01"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="3"/><rect x="9" y="9" width="6" height="6"/>',
  bat: '<rect x="3" y="7" width="15" height="10" rx="2"/><path d="M21 10v4"/>',
  temp: '<path d="M12 3a2 2 0 0 1 2 2v8a4 4 0 1 1-4 0V5a2 2 0 0 1 2-2z"/>',
  disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  perf: '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
  net: '<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'
};
function svgIcon(name, size) {
  size = size || 20;
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (ICON[name] || '') + '</svg>';
}
