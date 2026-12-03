/* =========================================================
   auth.js — chave de ativação, login e Painel do Dev
   Lógica mantida exatamente como na versão 1.0 (só foi
   movida do index.html para este arquivo).
   ========================================================= */

/* ===== key gate (chave de ativação) ===== */
var KEY_TARGET=1297352124;
function keyHash(s){var h=0;for(var i=0;i<s.length;i++){h=((h*131)+s.charCodeAt(i))>>>0;}return h;}
function isUnlocked(){try{return localStorage.getItem('orbit_unlocked')==='1';}catch(e){return false;}}
function doGate(){var v=(document.getElementById('kg-key').value||'').trim(),err=document.getElementById('kg-err');if(keyHash(v)===KEY_TARGET){try{localStorage.setItem('orbit_unlocked','1');}catch(e){}err.textContent='';show('login');}else{err.textContent='Chave inválida. Acesso negado.';}}

/* ===== storage / users ===== */
/* Admin: usuário e senha guardados só como hash (não aparecem no código nem na tela). */
var ADMIN={userHash:3041520733,passHash:3041520733};
function loadUsers(){try{return JSON.parse(localStorage.getItem('orbit_users')||'{}');}catch(e){return {};}}
function saveUsers(u){try{localStorage.setItem('orbit_users',JSON.stringify(u));}catch(e){}}
/* Conta demo removida: ela dava o plano Ultimate para qualquer um que digitasse demo/demo. */
function planRank(p){return {free:0,sig:1,prm:2,ult:3}[p]||0;}
function daysLeft(u){if(u.plan==='ult')return Infinity;var d=u.days-Math.floor((Date.now()-u.createdAt)/86400000);return d;}
function effPlan(u){if(u.plan==='ult')return 'ult';return daysLeft(u)>0?u.plan:'free';}
var PLANLBL={free:'Free',sig:'Signature',prm:'Premium',ult:'Ultimate'};

/* ===== login ===== */
var cur=null;
function doLogin(){var us=document.getElementById('lg-user').value.trim(),pw=document.getElementById('lg-pass').value,err=document.getElementById('lg-err');err.textContent='';
if(keyHash(us.toLowerCase())===ADMIN.userHash&&keyHash(pw)===ADMIN.passHash){show('admin');renderAdmin();return;}
var u=loadUsers()[us.toLowerCase()];
if(!u||u.pass!==pw){err.textContent='Usuário ou senha incorretos.';return;}
cur={user:us.toLowerCase(),name:u.name,plan:effPlan(u),rawplan:u.plan,days:daysLeft(u),avatar:u.avatar};
show('app');initApp();}
function logout(){cur=null;document.getElementById('lg-user').value='';document.getElementById('lg-pass').value='';show('login');}

/* ===== admin ===== */
function createProfile(){var name=val('ad-name'),user=val('ad-user').toLowerCase(),pass=val('ad-pass'),plan=val('ad-plan'),days=parseInt(val('ad-days'))||30,err=document.getElementById('ad-err');err.textContent='';
if(!name||!user||!pass){err.textContent='Preencha nome, usuário e senha.';return;}
var u=loadUsers();if(u[user]){err.textContent='Esse usuário já existe.';return;}
var ph=document.getElementById('ad-photo').files[0];
function finish(av){u[user]={name:name,pass:pass,plan:plan,days:days,createdAt:Date.now(),avatar:av||''};saveUsers(u);['ad-name','ad-user','ad-pass'].forEach(function(i){document.getElementById(i).value='';});document.getElementById('ad-photo').value='';renderAdmin();}
if(ph){var r=new FileReader();r.onload=function(){finish(r.result);};r.readAsDataURL(ph);}else finish('');}
function delProfile(user){var u=loadUsers();delete u[user];saveUsers(u);renderAdmin();}
function renderAdmin(){var u=loadUsers(),keys=Object.keys(u),list=document.getElementById('ad-list');document.getElementById('ad-count').textContent=keys.length;list.innerHTML='';
var TC={free:['Free','#c9d3cc','rgba(150,160,155,.16)'],sig:['Signature','#a9c1ff','rgba(120,160,255,.14)'],prm:['Premium','#d6a8ff','rgba(200,130,255,.14)'],ult:['Ultimate','#7cf29c','rgba(57,228,107,.16)']};
keys.forEach(function(k){var p=u[k],dl=daysLeft(p),dtxt=p.plan==='ult'?'permanente':(dl>0?dl+' dias restantes':'expirado');var av=p.avatar?'<img class="adav" src="'+p.avatar+'">':'<div class="adav">'+(p.name[0]||'?').toUpperCase()+'</div>';
var row=document.createElement('div');row.className='adprofile';row.innerHTML=av+'<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:14px">'+p.name+'</div><div class="muted">@'+k+' · senha: '+p.pass+'</div><div style="margin-top:4px"><span class="tagplan" style="color:'+TC[p.plan][1]+';background:'+TC[p.plan][2]+'">'+TC[p.plan][0]+'</span> <span class="muted">'+dtxt+'</span></div></div><button class="delb">✕</button>';
row.querySelector('.delb').onclick=function(){delProfile(k);};list.appendChild(row);});}
function val(id){return document.getElementById(id).value;}
