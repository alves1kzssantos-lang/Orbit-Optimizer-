# HANDOFF — Orbit Optimizer 4.0

## Pedido
Aprimorar o Orbit Optimizer (APK Android em WebView) "de outro nível":
menu da versão desktop muito melhor, logos em estilo 3D (não quadradas),
código organizado, prévias em PNG e depois o APK. Não mexer no sistema de
códigos/chave de acesso.

## O que foi feito
- `OrbitBridge.kt` (novo): leituras reais (RAM, /proc/meminfo, CPU por núcleo,
  bateria, armazenamento, estado térmico + previsão, zonas térmicas, rede,
  tráfego, tela, ficha, segurança, apps, permissões, sensores, câmeras, Widevine)
  e ações (boost, limpar cache do Orbit, abrir telas do sistema, abrir/desinstalar
  app, lanterna, vibração, tela ligada, limpar transferência, compartilhar).
- `MainActivity.kt`: registra a ponte como `window.OrbitNative`.
- Manifesto: KILL_BACKGROUND_PROCESSES, VIBRATE, REQUEST_DELETE_PACKAGES, `<queries>`.
- `index.html` dividido em `css/` e `js/`; logo duplicada 4× em base64 virou 1 arquivo.
- Chave, login e Painel do Dev: lógica copiada sem alteração para `js/auth.js`.
- 165 funções: 48 leitura · 10 ação · 18 teste · 23 sistema · 66 em breve.
- Logo 3D (`img/logo-orb.png`) e ícones do launcher em todas as densidades.

## Rodada 2 (Desempenho / Legacy / BIOS)
- Novas telas: Desempenho (Game Boost + Histórico/Restaurar, Limpeza de rede,
  Temperaturas), Orbit Legacy (19 verificações), Hardware e BIOS (Pro: Premium/Ultimate).
- Ponte: getSys/putSys (6 chaves públicas de Settings.System), Não perturbe,
  painel de internet, savePdf (Downloads).
- Admin agora é alves/alves, guardado como hash; dica de login removida;
  conta demo/demo (Ultimate grátis) removida das instalações novas.
- Reiniciar na BIOS: arquivo .bat para Windows (`shutdown /r /fw /t 0`); no
  celular o botão só explica (celular não tem BIOS).

## Rodada 3 (2.2 — sem login, keys assinadas, Orbit Keys)
- Login, chave fixa de ativação e Painel do Dev removidos; app abre direto (Free).
- Keys ORB1.<conteúdo>.<assinatura> (ECDSA P-256, r||s). Optimizer confere em
  OrbitLicense.kt (Android) e WebCrypto (navegador). DEVMODE só no plano Dev.
- Novo módulo keygen/ (Orbit Keys): PIN, gerar, histórico, conferir, enviar.
- Testado: algoritmo raw↔DER com o JDK (300/300); key gerada pelo fluxo do
  Orbit Keys ativa no Optimizer; key adulterada e vencida são recusadas.
- Pendente: segredo ORBIT_SIGNING_KEY no GitHub (o dono precisa criar) e
  repositório privado para baixar o Orbit Keys.

## Rodada 4 (3.0 — keys curtas, chave mestre, aba Rede, planos liberam áreas)
- Keys ECDSA longas (ORB1) removidas. Novo formato XXXX-XXXX-XXXX-XXXX no módulo
  license/ (Kotlin JVM): base32 Crockford, 40 bits de conteúdo mascarado + 40 bits de
  HMAC-SHA256. Chave mestre "alves1kzs" só como PBKDF2 (30 mil iterações).
- Vetores de teste gerados por implementação Python de referência; JUnit em CI.
- Optimizer: LicenseStore (SharedPreferences) guarda o plano; JS só exibe.
  FEATURES por plano com cartão de bloqueio e cadeado no menu; tela de "plano ativado".
- Aba Rede nova (net.js) + ponte: wifi(), revalidateNetwork(), clearWebCache(), copyText().
- Vídeo de abertura: getDefaultVideoPoster transparente + só aparece ao tocar.
- Sem WhatsApp no app e no gerador; gerador abre com a senha (chave mestre).
- Pendente: repositório privado (o segredo das keys só pode subir depois disso);
  assinatura fixa dos APKs (keystore) também depende do repositório privado.

## Rodada 5 (4.0 — limpeza real, monitor fora do app, automações, celular deitado)
Pedido: versão nova com sistemas novos, limpeza que tira "até 1 GB", tudo do APK
funcionando, monitor fora do app com FPS, e o celular deitado com o layout de PC.

Nativo (app/src/main/java/com/orbit/optimizer):
- `ProBridge.kt` = window.OrbitPro (a OrbitBridge da 3.0 continua igual).
- `StorageCleaner.kt`: varre o armazenamento (e SD), categorias junk/thumbs/cache
  (Android/data só até o 10)/apkold/empty/trash/apk/dupmedia/dup/old/large; duplicados
  por tamanho → MD5 parcial → MD5 completo (teto 6 GB). Apaga só o marcado e confere
  tamanho+data antes. Cache dos apps: StorageStatsManager (Acesso ao uso);
  Android 11+: StorageManager.ACTION_CLEAR_APP_CACHE (cache EXTERNO de todos os apps);
  Android 8–10: StorageManager.allocateBytes.
- `MonitorService.kt` (FGS specialUse|mediaProjection) + `MonitorOverlay.kt` (painel
  arrastável, mira em janela não tocável com alpha 0,8) + `FpsMeter.kt` (display virtual
  de 120 px; conta quadros entregues = atualizações da tela) + `ProjectionActivity.kt`.
  Sessões de jogo, quedas, calor por app, alertas, histórico a cada 5 min.
- `Automations.kt` (JobScheduler: clean, charge, space, weekly, reboot, ram, sampler,
  alerts + rotina ao ligar), `BootReceiver.kt`, `BoostTileService.kt`, `RamWidget.kt`,
  `NotifCounterService.kt` (só conta), `ActionReceiver.kt`, `Notifier.kt`, `History.kt`.
- `Booster.kt`: **Android 14+ não deixa killBackgroundProcesses agir em outros apps**
  (mudança para todos os apps no Android 14). Por isso:
- `AssistService.kt` (Acessibilidade "Orbit Assistente"): Boost profundo (toca em
  "Forçar parada" + OK) e cache app por app ("Armazenamento" → "Limpar cache").
  Textos lidos do próprio app Configurações (force_stop, storage_settings_for_app,
  storage_label, clear_cache_btn_text, dlg_ok) + textos fixos pt/en/es. Nunca usa IDs
  de botão da página (só android:id/button1 no diálogo de confirmação).
- `Tasks.kt`: estresse (todos os núcleos), teste de armazenamento, rastreadores (lê a
  tabela de tipos dos .dex), backup de APK (.apks se dividido), microfone, PDF térmico.

Web (assets): telas novas Limpeza (`clean.js`), Monitor (`monitor.js`), Automação
(`auto.js`), Modo Jogo virou lançador com perfil por jogo + Boost profundo (`games.js`),
funções novas (`tools4.js`), peças comuns (`v4core.js`), QR (`js/vendor/qrcode.js`,
qrcode-generator 1.4.4, MIT). Catálogo: 0 "Em breve" (kinds novos p: tela e o: opção).
Landscape: MainActivity `sensorLandscape`; CSS usa a barra completa do PC quando a
tela é deitada e baixa (≤ 600 px de altura).

Verificado nesta rodada:
- CI (GitHub Actions) compilou o Kotlin novo e gerou os 2 APKs.
- Playwright com pontes SIMULADAS (`/home/claude/work/mock4.js`): as 165 funções e as
  13 telas abrem sem erro de JavaScript; prévias em `/home/claude/work/prev4/`.
NÃO verificado: nada rodou num aparelho (FPS, painel, Assistente, limpeza real,
widget, bloco, jobs). Assistente depende do texto dos botões de cada fabricante.

## Verificado
- `node --check` em todos os JS: ok.
- Navegador (Chromium/Playwright), sem ponte: login, todas as telas e todas as
  funções executadas sem erro de JavaScript.
- Com ponte SIMULADA (só para prévias): sem erros; prints em PNG gerados.

## NÃO verificado
- **Kotlin não foi compilado** (o ambiente não tem Android SDK e não acessa
  maven.google.com). Primeiro build real: GitHub Actions (`.github/workflows/build.yml`).
- Nada foi testado num aparelho de verdade.
- Teste de velocidade (speed.cloudflare.com) e de DNS (DoH) dependem de CORS
  desses servidores — não confirmado de dentro do WebView.

## Próximo passo verificável
1. Subir o projeto no GitHub → aba Actions → o build deve ficar verde.
   Se falhar, o log mostra a linha do Kotlin; corrigir e subir de novo.
2. Instalar o APK e conferir: Início mostra RAM/bateria reais e "AO VIVO";
   Boost mostra MB liberados diferentes de zero com apps abertos em segundo plano.

## Pendências conhecidas
- Hash do admin (keyHash) é fraco: com o APK em mãos, alguém pode descobrir a senha por tentativa. Senha mais longa resolve.
- Senhas de perfis ficam em texto puro no localStorage; Painel do Dev monta a
  lista com innerHTML sem escapar o nome.
- Botão DEVMODE aparece para qualquer plano e libera tudo na sessão.
