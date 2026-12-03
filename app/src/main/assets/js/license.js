/* =========================================================
   license.js — plano do usuário por KEY (sem login)

   O app abre direto no plano Free. Uma key gerada no app
   "Orbit Keys" libera o plano, com nome do usuário e validade.

   Formato da key:  ORB1.<conteúdo>.<assinatura>
   Conteúdo (JSON): { v, n: nome, u: usuário, c: contato,
                      p: plano, e: vence (dia), i: emitida (dia), k: id }
   "dia" = dias desde 01/01/1970 (UTC). e = 0 → permanente.

   A assinatura é conferida no Android (OrbitLicense.kt). No
   navegador/PC usa o WebCrypto com a mesma chave pública.
   ========================================================= */

var PLANLBL = { free: 'Free', sig: 'Signature', prm: 'Premium', ult: 'Ultimate', dev: 'Dev' };
function planRank(p) { return { free: 0, sig: 1, prm: 2, ult: 3, dev: 4 }[p] || 0; }

var cur = null;   // usuário atual: { name, user, contact, plan, days, permanent, keyId, avatar }

var License = (function () {
  var PUBLIC_KEY_B64 = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE0me6mQYx5EKDw3RWJS3XAErXk+y7c6QubqnQsKX5M2LKBesTTd3AuHXzZz2MZ1RrOeq52S9RJavhUcAK/d2E1w==';

  function today() { return Math.floor(Date.now() / 86400000); }
  function clean(k) { return String(k || '').replace(/\s+/g, ''); }
  function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** Confere a assinatura. cb(payload | null). */
  function verify(key, cb) {
    key = clean(key);
    var parts = key.split('.');
    if (parts.length !== 3 || parts[0] !== 'ORB1') return cb(null);
    if (Native.isNative) return cb(Native.act('verifyKey', key));
    // navegador: WebCrypto (precisa de contexto seguro: https ou arquivo local)
    var subtle = window.crypto && window.crypto.subtle;
    if (!subtle) return cb(null);
    try {
      subtle.importKey('spki', b64urlToBytes(PUBLIC_KEY_B64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')),
        { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
        .then(function (pub) {
          return subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64urlToBytes(parts[2]),
            new TextEncoder().encode(parts[0] + '.' + parts[1]));
        })
        .then(function (ok) {
          if (!ok) return cb(null);
          cb(JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1]))));
        })
        .catch(function () { cb(null); });
    } catch (e) { cb(null); }
  }

  /** Converte o conteúdo da key no usuário atual. */
  function toUser(p, key) {
    var perm = !p.e || p.p === 'ult' || p.p === 'dev';
    return {
      name: p.n || 'Usuário Orbit', user: p.u || '', contact: p.c || '',
      plan: PLANLBL[p.p] ? p.p : 'free',
      days: perm ? 0 : Math.max(0, p.e - today()),
      permanent: perm, expired: !perm && p.e < today(),
      keyId: p.k || '', issued: p.i || 0, key: key, avatar: ''
    };
  }

  function guest() { return { name: 'Visitante', user: '', contact: '', plan: 'free', days: 0, permanent: true, expired: false, keyId: '', key: '', avatar: '' }; }

  /** Carrega a key salva (se houver) e define cur. cb(cur, avisoOuNull). */
  function load(cb) {
    var key = Store.get('orbit_license', '');
    if (!key) { cur = guest(); return cb(cur, null); }
    verify(key, function (p) {
      if (!p) { Store.set('orbit_license', ''); cur = guest(); return cb(cur, 'A key salva não é válida e foi removida.'); }
      var u = toUser(p, key);
      if (u.expired) { cur = guest(); cur.expiredName = u.name; return cb(cur, 'Sua key venceu. Resgate uma nova em Planos.'); }
      cur = u; cb(cur, null);
    });
  }

  /** Resgata uma key digitada. cb(ok, mensagem). */
  function redeem(key, cb) {
    key = clean(key);
    if (!key) return cb(false, 'Cole a key.');
    verify(key, function (p) {
      if (!p) return cb(false, 'Key inválida. Confira se copiou inteira.');
      var u = toUser(p, key);
      if (u.expired) return cb(false, 'Esta key já venceu.');
      Store.set('orbit_license', key);
      cur = u;
      cb(true, 'Plano ' + PLANLBL[u.plan] + ' ativado para ' + u.name + '.');
    });
  }

  function remove() { Store.set('orbit_license', ''); cur = guest(); }

  return { load: load, redeem: redeem, remove: remove, verify: verify };
})();
