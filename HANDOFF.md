# HANDOFF — Orbit Optimizer 2.0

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
