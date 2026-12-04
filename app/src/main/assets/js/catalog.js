/* =========================================================
   catalog.js — as 165 funções
   Cada função: [nome, descrição, o que faz]
   "o que faz":
     i:<leitura>   abre uma janela com dados reais do aparelho
     a:<ação>      executa uma ação real
     s:<tela>      abre a tela certa das Configurações do Android
     t:<teste>     ferramenta/teste que roda dentro do app
     ''            ainda não implementada → aparece como "Em breve"
   A ordem define o plano: 1–5 Free, 6–50 Signature,
   51–90 Premium, 91–165 Ultimate (igual à versão 1.0).
   ========================================================= */

var CATS = [
  ['mem', 'Memória', [
    ['Monitor de RAM ao vivo', 'Livre e usada', 'i:ram'],
    ['Encerrar segundo plano', 'Fecha processos parados', 'a:boost'],
    ['Ranking de memória', 'Apps que mais gastam', ''],
    ['Alerta de RAM baixa', 'Avisa no limite', ''],
    ['Histórico de RAM 24h', 'Gráfico do dia', ''],
    ['Limpar antes do jogo', 'Libera e abre o jogo', ''],
    ['Cache, buffers e swap', 'Detalhe de memória', 'i:meminfo'],
    ['Info de zRAM', 'Tamanho e uso', 'i:meminfo'],
    ['Forçar parada de app', 'Abre a tela do app', 's:apps'],
    ['Widget de RAM', 'Tela inicial', ''],
    ['Compactar memória', 'Reorganiza a RAM', '']]],
  ['cpu', 'CPU', [
    ['Núcleos e clock', 'MHz de cada núcleo', 'i:cpu'],
    ['Governador atual', 'Perfil da CPU', 'i:cpu'],
    ['Detector de throttling', 'Queda por calor', 'i:therm'],
    ['Uso por núcleo', 'Clock ao vivo', 'i:cpu'],
    ['Prioridade de app', 'Foco no app aberto', ''],
    ['Limitar fundo', 'Opções do desenvolvedor', 's:dev'],
    ['Perfil de desempenho', 'Atalho do sistema', 's:battery'],
    ['Info do chip', 'Modelo do SoC', 'i:sys'],
    ['Frequência mínima', 'Leitura do sistema', 'i:cpu'],
    ['Gráfico de carga', 'Últimos 60s', ''],
    ['Afinidade de jogo', 'Reserva núcleos', '']]],
  ['fps', 'Jogos / FPS', [
    ['Game Booster', 'Libera RAM para jogar', 'a:boost'],
    ['Monitor de FPS', 'Sobreposição', ''],
    ['Travar FPS alto', 'Taxa de tela', 's:display'],
    ['Detectar jogos', 'Lista automática', 'i:games'],
    ['Ping em jogo', 'Latência ao vivo', 't:ping'],
    ['Não perturbe', 'Silencia no jogo', 's:dnd'],
    ['Contador de quedas', 'Registra engasgos', ''],
    ['Perfil por jogo', 'Ajustes salvos', ''],
    ['Mira na tela', 'Crosshair', ''],
    ['Tela sempre ligada', 'Durante o jogo', ''],
    ['Painel de jogos', 'Atalho do sistema', '']]],
  ['bat', 'Bateria', [
    ['Saúde da bateria', 'Estado do sistema', 'i:bat'],
    ['Temperatura e volts', 'Ao vivo', 'i:bat'],
    ['Corrente de carga', 'mA e watts', 'i:bat'],
    ['Tempo restante', 'Estimativa de carga', 'i:bat'],
    ['Alerta em 80%', 'Protege a bateria', ''],
    ['Alerta de calor', 'Avisa', ''],
    ['Mais gastam', 'Consumo por app', 's:batteryUsage'],
    ['Economia de energia', 'Atalho do sistema', 's:battery'],
    ['Otimizar por app', 'Atalho do sistema', 's:batteryOpt'],
    ['Histórico de carga', 'Ciclos', ''],
    ['Modo viagem', 'Perfil leve', '']]],
  ['sto', 'Armazenamento', [
    ['Analisador de espaço', 'Total e livre', 'i:sto'],
    ['Arquivos grandes', 'Acima de 100 MB', ''],
    ['Duplicados', 'Por hash', ''],
    ['APKs esquecidos', 'Instaladores', ''],
    ['Downloads antigos', '60+ dias', ''],
    ['Pastas vazias', 'Remove', ''],
    ['Miniaturas em cache', '.thumbnails', ''],
    ['Logs e temporários', '.log e .tmp', ''],
    ['Cache dos apps', 'Atalho do sistema', 's:storage'],
    ['Por tipo', 'Fotos, vídeos, apps', 's:storage'],
    ['Mídias repetidas', 'Fotos e vídeos iguais', '']]],
  ['net', 'Rede', [
    ['Teste de velocidade', 'Download real', 't:speed'],
    ['Ping e jitter', 'Estabilidade', 't:ping'],
    ['Sinal Wi-Fi', 'Força em dBm', 'i:net'],
    ['DNS rápido', 'Configurar DNS privado', 's:wireless'],
    ['Teste de DNS', 'Mais rápido', 't:dns'],
    ['Dados por app', 'Consumo', 's:dataUsage'],
    ['Tráfego ao vivo', 'Velocidade agora', 'i:traffic'],
    ['Sinal móvel', '4G/5G', 'i:net'],
    ['Modo avião', 'Atalho', 's:airplane'],
    ['Histórico', 'Comparativo', ''],
    ['Limpar DNS cache', 'Atalho do sistema', '']]],
  ['disp', 'Tela', [
    ['Taxa de atualização', 'Hz atuais', 'i:disp'],
    ['Pixels mortos', 'Teste em cores', 't:pixels'],
    ['Teste de toque', 'Multitoque', 't:touch'],
    ['Teste de cores', 'Gradientes', 't:gradient'],
    ['Resolução e DPI', 'Dados da tela', 'i:disp'],
    ['Escala de animações', 'Opções do desenvolvedor', 's:dev'],
    ['Tamanho da fonte', 'Atalho do sistema', 's:display'],
    ['Modo escuro', 'Atalho do sistema', 's:display'],
    ['Brilho adaptável', 'Atalho do sistema', 's:display'],
    ['120 Hz forçado', 'Atalho do sistema', 's:display'],
    ['Corretor de burn-in', 'Ciclo de cores', 't:pixels']]],
  ['apps', 'Apps', [
    ['Apps por tamanho', 'Ocupação do APK', 'i:apps'],
    ['Sem uso 30 dias', 'Candidatos', ''],
    ['Desinstalar em lote', 'Confirma 1 a 1', 'i:uninstall'],
    ['Backup de APK', 'Salva instalador', ''],
    ['Iniciam no boot', 'Apps no arranque', 'i:perm.boot'],
    ['Apps de sistema', 'Pela tela do app', 's:apps'],
    ['Atualizados há pouco', '7 dias', 'i:recent'],
    ['Maiores apps', 'Top 10', 'i:top10'],
    ['Permissões por app', 'Resumo', 'i:perm.all'],
    ['Notificam demais', 'Quem mais notifica', ''],
    ['Congelar app', 'Via atalho', 's:apps']]],
  ['sec', 'Privacidade', [
    ['Câmera e microfone', 'Quem acessa', 'i:perm.cammic'],
    ['Localização', 'Apps com GPS', 'i:perm.location'],
    ['Acessibilidade', 'Serviços ligados', 'i:sec'],
    ['Administradores', 'Apps com controle', 'i:sec'],
    ['Sobreposição', 'Desenham na tela', 'i:perm.overlay'],
    ['Fontes desconhecidas', 'Quem instala APK', 'i:perm.installer'],
    ['Bloqueio de tela', 'Está ativo?', 'i:sec'],
    ['Patch de segurança', 'Data', 'i:sec'],
    ['Detecção de root', 'Integridade', 'i:sec'],
    ['Limpar transferência', 'Apaga o copiado', 'a:clip'],
    ['Rastreadores', 'Apps com trackers', '']]],
  ['sys', 'Sistema', [
    ['Ficha do aparelho', 'Modelo e Android', 'i:sys'],
    ['Sensores ao vivo', 'Lista do aparelho', 'i:sens'],
    ['Tempo ligado', 'Desde o boot', 'i:sys'],
    ['Câmeras', 'Resolução', 'i:cam'],
    ['OpenGL e Vulkan', 'Versões', 'i:gfx'],
    ['Widevine', 'Nível de DRM', 'i:drm'],
    ['Kernel e build', 'Versões', 'i:sys'],
    ['Armazenamento e SD', 'Total e livre', 'i:sto'],
    ['Exportar relatório', 'Compartilhar ficha', 'a:report'],
    ['IP e rede local', 'Endereços', 'i:net'],
    ['Reiniciar rápido', 'Atalho do sistema', '']]],
  ['auto', 'Automação', [
    ['Limpeza agendada', 'Diária/semanal', ''],
    ['Otimizar ao carregar', 'No carregador', ''],
    ['Alerta pouco espaço', 'Abaixo de 10%', ''],
    ['Relatório semanal', 'Notificação', ''],
    ['Rotina ao ligar', 'Após reiniciar', ''],
    ['Bloco de atalho', 'Barra de notif.', ''],
    ['Atalhos no ícone', 'Toque longo', ''],
    ['Lembrete reiniciar', 'A cada 7 dias', ''],
    ['Perfis Dia/Jogo', 'Troca rápida', ''],
    ['Carga noturna', 'Lembrete 80%', ''],
    ['Auto game boost', 'Abre o jogo pronto', '']]],
  ['tool', 'Ferramentas', [
    ['Lanterna', 'Liga/desliga', 'a:torch'],
    ['Teste de vibração', 'Padrões', 'a:vibrate'],
    ['Teste de som', 'Esq. e dir.', 't:stereo'],
    ['Teste de microfone', 'Grava e ouve', ''],
    ['Bússola', 'Magnético', 't:compass'],
    ['Nível de bolha', 'Acelerômetro', 't:level'],
    ['Teste de fone', 'P2/USB', ''],
    ['Teste do carregador', 'Watts reais', 'i:bat'],
    ['Teste de câmera', 'Frente e trás', ''],
    ['Cronômetro de uso', 'Tempo', 't:stopwatch'],
    ['QR do aparelho', 'Ficha em QR', '']]],
  ['boostc', 'Boost', [
    ['Boost 1 toque', 'Limpeza geral', 'a:boost'],
    ['Hibernar apps', 'Congela parados', ''],
    ['Matar travados', 'ANR e congelados', ''],
    ['Liberar antes de abrir', 'Pré-carrega jogo', ''],
    ['Modo foco', 'Corta notificações', 's:dnd'],
    ['Limpar RAM agendado', 'A cada 2h', ''],
    ['Boost na notificação', 'Botão fixo', ''],
    ['Reduzir fundo', 'Opções do desenvolvedor', 's:dev'],
    ['Modo ultra', 'Boost + cache', 'a:optimize'],
    ['Boost pós-update', 'Após atualizar', ''],
    ['Limpar recentes', 'Fecha multitarefa', '']]],
  ['thermal', 'Térmico', [
    ['Temperatura ao vivo', 'Bateria e sistema', 'i:therm'],
    ['Alerta térmico', 'Avisa aquecimento', ''],
    ['Histórico de calor', 'Gráfico', ''],
    ['Modo resfriar', 'Pausa fundo', 'a:boost'],
    ['Throttle preditivo', 'Previsão em 10s', 'i:therm'],
    ['Calor por app', 'Quem esquenta', ''],
    ['Limite de carga', 'Para em 80%', ''],
    ['Aviso ao jogar', 'Calor em jogo', ''],
    ['Zonas térmicas', 'Sensores', 'i:zones'],
    ['Pausar sincronias', 'Atalho do sistema', 's:sync'],
    ['Relatório térmico', 'PDF', '']]],
  ['bench', 'Benchmark', [
    ['CPU single-core', 'Nota de 1 núcleo', 't:bcpu'],
    ['CPU multi-core', 'Todos os núcleos', 't:bmulti'],
    ['Memória', 'Velocidade RAM', 't:bmem'],
    ['Armazenamento', 'Leitura/escrita', ''],
    ['GPU', 'Teste gráfico', ''],
    ['Estresse 5 min', 'Estabilidade', ''],
    ['FPS de teste', 'Cena padrão', 't:bfps'],
    ['Comparar aparelhos', 'Ranking', ''],
    ['Pontuação Orbit', 'Nota geral', 't:bscore'],
    ['Histórico', 'Testes salvos', 't:bhist'],
    ['Exportar nota', 'Compartilhar', 'a:sharebench']]]
];

/** Tipos de função: rótulo, fundo e cor do selo. */
var KIND = {
  i: ['Leitura real', 'rgba(57,228,107,.14)', '#7cf29c', 'Ver'],
  a: ['Ação', 'rgba(57,228,107,.14)', '#7cf29c', 'Executar'],
  t: ['Teste', 'rgba(120,200,255,.14)', '#9fd4ff', 'Iniciar'],
  s: ['Sistema', 'rgba(120,160,255,.14)', '#a9c1ff', 'Abrir'],
  x: ['Em breve', 'rgba(150,160,155,.12)', '#9aa79e', 'Em breve']
};
var TIERL = {
  free: ['Free', 'rgba(150,160,155,.16)', '#c9d3cc'],
  sig: ['Signature', 'rgba(120,160,255,.14)', '#a9c1ff'],
  prm: ['Premium', 'rgba(200,130,255,.14)', '#d6a8ff'],
  ult: ['Ultimate', 'rgba(57,228,107,.16)', '#7cf29c']
};

/** Lista plana com número, categoria, plano e tipo de cada função. */
var ALL = (function () {
  var out = [], n = 0;
  CATS.forEach(function (c) {
    c[2].forEach(function (f) {
      n++;
      var doStr = f[2] || '';
      out.push({
        id: 'f' + n, num: n, cat: c[0], catName: c[1], n: f[0], d: f[1],
        kind: doStr ? doStr.charAt(0) : 'x',
        arg: doStr ? doStr.slice(2) : '',
        tier: n <= 5 ? 'free' : (n <= 50 ? 'sig' : (n <= 90 ? 'prm' : 'ult'))
      });
    });
  });
  return out;
})();
