# Orbit Optimizer (Android)

Otimizador para celulares e PCs fracos. App Android nativo (WebView) que carrega
a interface do Orbit Optimizer embutida no APK.

Versão 2.0:

- Painel **ao vivo** com dados reais do aparelho (RAM, CPU, tela, bateria, temperatura)
  e o **Índice Orbit** (nota 0–100 calculada com essas leituras)
- **Boost e Otimizar reais**: encerram apps em segundo plano e mostram a RAM liberada medida
- 165 funções em 15 categorias. Cada uma é de um tipo:
  **Leitura real**, **Ação**, **Teste**, **Sistema** (abre a tela certa do Android) ou **Em breve**
- Menu novo no PC: barra lateral com nomes, seções, busca **Ctrl+K**, atalhos **Alt+1…6**
  e botão para recolher (`[`)
- Logo em 3D (sem fundo quadrado) e ícone novo do app
- **Desempenho**: Game Boost com ajustes reais (Não perturbe, brilho, tempo de tela,
  sons e vibração de toque, rotação, RAM, cache), **Histórico com Restaurar**,
  **Limpeza de rede** (ping antes/depois) e **Temperaturas** (bateria, CPU, GPU, carcaça, modem)
- **Orbit Legacy**: varredura de 19 verificações do que atrapalha o jogo e do que esquenta
- **Hardware e BIOS (Pro)**: passo a passo, guia em PDF e reinício direto na BIOS (PC)
- **Sem login**: o app abre direto no plano Free. O plano vem de uma **key curta**
  gerada no app **Orbit Keys** (pasta `keygen/`). Ao ativar, as áreas do plano se liberam na hora.
- **Aba Rede**: ping/jitter/perda antes e depois, encerra apps em segundo plano, limpa o cache
  de rede, revalida a conexão quando há falhas, testa DNS (Cloudflare, Google, Quad9) e mostra o Wi-Fi.
- Entrada animada (logo → menu em sequência), pílula deslizante no menu, luz que
  segue o dedo nos cartões, números com pulso — tudo só com opacity/transform
- Modo Jogo / Saturação, DevMode (libera tudo na sessão + diagnóstico), vídeo de abertura

## Chaves e acessos (mude antes de publicar)

- **Chave de ativação do APK:** `alves1kzs`
  - Onde trocar: `app/src/main/assets/js/auth.js`, variável `KEY_TARGET`.
  - O valor é um número (hash) da chave, não a chave em texto. Para gerar o número
    de uma chave nova, rode a função `keyHash("sua-chave")` no console, ou peça pra mim.
- **Admin (cria perfis):** usuário `admin` · senha `orbitdev`
  - Onde trocar: `js/auth.js`, objeto `ADMIN = {userHash, passHash}` (hash gerado com a função `keyHash`).
- **Conta de teste:** usuário `demo` · senha `demo` (remova antes de vender: função `seed()`).

> Aviso honesto: como em qualquer app, chave e senhas dentro do APK podem ser
> extraídas por alguém avançado que descompile o arquivo. Isto é uma trava de
> acesso, não criptografia militar. A proteção forte de verdade só com servidor
> online (próximo passo).

## Como gerar o APK (sem PC, pelo celular)

1. Crie uma conta grátis no GitHub.
2. Crie um repositório novo e envie **todos os arquivos deste projeto** para ele
   (botão "Add file" → "Upload files", mantendo as pastas).
3. O GitHub Actions compila sozinho a cada envio (aba **Actions**).
4. Quando terminar (bolinha verde), baixe o APK:
   - na aba **Releases** → "Orbit Optimizer (última versão)" → `app-debug.apk`; ou
   - na aba **Actions** → último build → **Artifacts** → `orbit-optimizer-debug`.
5. No celular, permita "instalar apps desconhecidos" e instale o APK.

## Como abrir no Android Studio (se tiver PC depois)

Abra a pasta do projeto no Android Studio, deixe sincronizar e rode em
**Build → Build APK(s)**.

## Estrutura

```
app/src/main/
├─ java/com/orbit/optimizer/
│  ├─ MainActivity.kt   casca WebView
│  └─ OrbitBridge.kt    leituras e ações reais do Android (window.OrbitNative)
├─ assets/
│  ├─ index.html        telas (só a estrutura)
│  ├─ css/orbit.css     visual
│  ├─ js/core.js        utilidades
│  ├─ js/native.js      ponte com o Android
│  ├─ js/auth.js        chave, login e Painel do Dev
│  ├─ js/catalog.js     as 165 funções e o que cada uma faz
│  ├─ js/sheets.js      janelas de leitura, testes e ações
│  ├─ js/pages.js       Início, Funções, Modo Jogo, Boost, Planos, Sobre, DevMode
│  ├─ js/performance.js Desempenho, Orbit Legacy, Hardware e BIOS
│  ├─ js/hwguide.js     texto do guia de Hardware e BIOS (tela e PDF)
│  ├─ js/nav.js         menu lateral, busca Ctrl+K, atalhos
│  ├─ js/main.js        abertura e montagem do app
│  ├─ docs/             guia-hardware-bios.pdf e reiniciar-na-bios.bat
│  ├─ img/ fonts/ media/
└─ AndroidManifest.xml  permissões
```

Para transformar uma função "Em breve" em real: em `js/catalog.js` troque o `''`
da função por `i:`, `a:`, `t:` ou `s:` e implemente a leitura/ação correspondente em
`js/sheets.js` (e no `OrbitBridge.kt`, se precisar do Android).

### Permissões novas (2.0)

- `KILL_BACKGROUND_PROCESSES` — Boost (encerrar segundo plano)
- `VIBRATE` — teste de vibração
- `REQUEST_DELETE_PACKAGES` — botão Desinstalar (o Android sempre pede confirmação)
- `WRITE_SETTINGS` e `ACCESS_NOTIFICATION_POLICY` — Game Boost (o usuário libera uma vez em Configurações)
- `<queries>` de apps com ícone — enxergar os apps instalados no Android 11+
  (não usa `QUERY_ALL_PACKAGES`, que a Play Store restringe)

## Config técnica

- Android Gradle Plugin 8.7.3 · Kotlin 2.0.21 · Gradle 8.14.3
- compileSdk 35 · minSdk 24 · targetSdk 35 · Java 17
- Pacote: `com.orbit.optimizer`

Para regerar o PDF depois de mudar o texto do guia: `python3 tools/gerar_guia_pdf.py`.


## Keys (3.0)

- Formato curto: `XXXX-XXXX-XXXX-XXXX` (16 caracteres). Dentro: plano, validade e um ID,
  mais uma autenticação (HMAC-SHA256). Key digitada errada, alterada ou inventada não ativa.
- **Chave mestre** (plano Dev): conferida só por hash (PBKDF2), nunca escrita no código.
- Código das keys: módulo `license/` (Kotlin puro), usado pelos dois apps e testado no
  build (`./gradlew :license:test`).
- O segredo das keys fica em `license/.../Secret.kt`. **O repositório precisa ser privado.**
  Trocar o segredo invalida todas as keys já vendidas.
- O plano ativado fica salvo no Android (`LicenseStore.kt`), fora do alcance da página.
- O APK do **Orbit Keys** só é publicado pelo build quando o repositório é privado.
- Limite: sem servidor, a mesma key funciona em mais de um aparelho até vencer.

## O que cada plano libera

| Plano | Libera |
|---|---|
| Free | Início, Boost, 5 funções |
| Signature | + Rede, Orbit Legacy, 50 funções |
| Premium | + Desempenho/Game Boost, Modo Jogo, Hardware e BIOS, 90 funções |
| Ultimate | tudo, 165 funções, permanente |
| Dev | tudo + DEVMODE (chave mestre) |

Para mudar: `FEATURES` em `assets/js/license.js`.

## Versão 4.0
- **Limpeza** (Signature): análise real do armazenamento com categorias, duplicados por hash,
  APKs instalados, miniaturas, pastas vazias, downloads antigos, arquivos grandes; cache dos apps
  pelo sistema (Android 11+) ou app por app pelo Orbit Assistente. Valor liberado medido.
- **Monitor** (Premium): painel flutuante por cima dos jogos (FPS por captura de tela, Hz, RAM,
  CPU, temperatura, bateria, ping, rede), mira, tela sempre ligada, sessões de jogo e quedas.
- **Automação** (Premium): limpeza agendada, otimizar ao carregar, pouco espaço, relatório
  semanal, lembrete de reiniciar, RAM a cada 2 h, histórico 24 h, alertas e rotina ao ligar;
  perfis Dia/Jogo/Viagem/Noite; bloco nas configurações rápidas, widget e atalhos no ícone.
- **Boost profundo**: no Android 14+ o sistema não deixa apps fecharem outros apps; o Orbit
  Assistente (Acessibilidade) toca em "Forçar parada" por você.
- O app abre deitado, com o layout de PC.

