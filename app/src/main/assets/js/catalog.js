/* =========================================================
   catalog.js — as 165 funções
   Cada função: [nome, descrição, o que faz]
   "o que faz":
     i:<leitura>   abre uma janela com dados reais do aparelho
     a:<ação>      executa uma ação real
     s:<tela>      abre a tela certa das Configurações do Android
     t:<teste>     ferramenta/teste que roda dentro do app
     p:<tela>      abre uma tela do Orbit (ex.: p:clean.dup abre a Limpeza nos duplicados)
     o:<opção>     liga/desliga uma rotina, alerta ou ajuste do monitor
   A ordem define o plano: 1–5 Free, 6–50 Signature,
   51–90 Premium, 91–165 Ultimate (igual à versão 1.0).
   ========================================================= */

var CATS = [
  ['mem', 'Memória', [
    ['Monitor de RAM ao vivo', 'Livre e usada', 'i:ram'],
    ['Encerrar segundo plano', 'Fecha processos parados', 'a:boost'],
    ['Mais usados hoje', 'Tempo de uso por app', 'i:usage'],
    ['Alerta de RAM cheia', 'Avisa acima de 90%', 'o:alert.ram'],
    ['Histórico de RAM 24h', 'Gráfico do dia', 'i:hist.ram'],
    ['Limpar antes do jogo', 'Libera e abre o jogo', 'p:game'],
    ['Cache, buffers e swap', 'Detalhe de memória', 'i:meminfo'],
    ['Info de zRAM', 'Tamanho e uso', 'i:meminfo'],
    ['Forçar parada de app', 'Abre a tela do app', 's:apps'],
    ['Widget de RAM', 'Tela inicial', 'a:widget'],
    ['Limite de RAM do sistema', 'Quando o Android fecha apps', 'i:lowmem']]],
  ['cpu', 'CPU', [
    ['Núcleos e clock', 'MHz de cada núcleo', 'i:cpu'],
    ['Governador atual', 'Perfil da CPU', 'i:cpu'],
    ['Detector de throttling', 'Queda por calor', 'i:therm'],
    ['Uso por núcleo', 'Clock ao vivo', 'i:cpu'],
    ['Clusters da CPU', 'Núcleos grandes e pequenos', 'i:clusters'],
    ['Limitar fundo', 'Opções do desenvolvedor', 's:dev'],
    ['Perfil de desempenho', 'Atalho do sistema', 's:battery'],
    ['Info do chip', 'Modelo do SoC', 'i:sys'],
    ['Frequência mínima', 'Leitura do sistema', 'i:cpu'],
    ['Gráfico de carga', 'Últimos 60s', 't:cpugraph'],
    ['Teste de throttling', 'CPU sob carga 60s', 't:stress60']]],
  ['fps', 'Jogos / FPS', [
    ['Game Booster', 'Libera RAM para jogar', 'a:boost'],
    ['Monitor de FPS', 'Sobreposição', 'p:monitor'],
    ['Travar FPS alto', 'Taxa de tela', 's:display'],
    ['Detectar jogos', 'Lista automática', 'i:games'],
    ['Ping em jogo', 'Latência ao vivo', 't:ping'],
    ['Não perturbe', 'Silencia no jogo', 's:dnd'],
    ['Contador de quedas', 'Registra engasgos', 'i:sessions'],
    ['Perfil por jogo', 'Ajustes salvos', 'p:game'],
    ['Mira na tela', 'Crosshair', 'o:cross'],
    ['Tela sempre ligada', 'Durante o jogo', 'o:keepOn'],
    ['Painel de jogos', 'Seus jogos com boost', 'p:game']]],
  ['bat', 'Bateria', [
    ['Saúde da bateria', 'Estado do sistema', 'i:bat'],
    ['Temperatura e volts', 'Ao vivo', 'i:bat'],
    ['Corrente de carga', 'mA e watts', 'i:bat'],
    ['Tempo restante', 'Estimativa de carga', 'i:bat'],
    ['Alerta em 80%', 'Protege a bateria', 'o:alert.charge80'],
    ['Alerta de calor', 'Avisa acima de 42 °C', 'o:alert.heat'],
    ['Mais gastam', 'Consumo por app', 's:batteryUsage'],
    ['Economia de energia', 'Atalho do sistema', 's:battery'],
    ['Otimizar por app', 'Atalho do sistema', 's:batteryOpt'],
    ['Histórico de carga', 'Ciclos e nível', 'i:hist.bat'],
    ['Modo viagem', 'Perfil leve', 'a:profile.viagem']]],
  ['sto', 'Armazenamento', [
    ['Analisador de espaço', 'Total e livre', 'i:sto'],
    ['Arquivos grandes', 'Acima de 100 MB', 'p:clean.large'],
    ['Duplicados', 'Por hash', 'p:clean.dup'],
    ['APKs esquecidos', 'Instaladores', 'p:clean.apk'],
    ['Downloads antigos', '60+ dias', 'p:clean.old'],
    ['Pastas vazias', 'Remove', 'p:clean.empty'],
    ['Miniaturas em cache', '.thumbnails', 'p:clean.thumbs'],
    ['Logs e temporários', '.log e .tmp', 'p:clean.junk'],
    ['Cache dos apps', 'Atalho do sistema', 's:storage'],
    ['Por tipo', 'Fotos, vídeos, apps', 's:storage'],
    ['Mídias repetidas', 'Fotos e vídeos iguais', 'p:clean.dupmedia']]],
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
    ['Histórico', 'Comparativo', 'p:net'],
    ['Limpar cache de rede', 'Revalida a conexão', 'p:net']]],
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
    ['Sem uso 30 dias', 'Candidatos', 'i:unused'],
    ['Desinstalar em lote', 'Confirma 1 a 1', 'i:uninstall'],
    ['Backup de APK', 'Salva instalador', 't:backup'],
    ['Iniciam no boot', 'Apps no arranque', 'i:perm.boot'],
    ['Apps de sistema', 'Pela tela do app', 's:apps'],
    ['Atualizados há pouco', '7 dias', 'i:recent'],
    ['Maiores apps', 'Top 10', 'i:top10'],
    ['Permissões por app', 'Resumo', 'i:perm.all'],
    ['Notificam demais', 'Quem mais notifica', 'i:notifs'],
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
    ['Rastreadores', 'Apps com trackers', 't:trackers']]],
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
    ['Atualização do sistema', 'Procurar update', 's:sysupdate']]],
  ['auto', 'Automação', [
    ['Limpeza agendada', 'Todo dia', 'o:job.clean'],
    ['Otimizar ao carregar', 'No carregador', 'o:job.charge'],
    ['Alerta pouco espaço', 'Abaixo de 10%', 'o:job.space'],
    ['Relatório semanal', 'Notificação', 'o:job.weekly'],
    ['Rotina ao ligar', 'Após reiniciar', 'o:boot.routine'],
    ['Bloco de atalho', 'Barra de notif.', 'a:tile'],
    ['Atalhos no ícone', 'Toque longo', 't:shortcuts'],
    ['Lembrete reiniciar', 'A cada 7 dias', 'o:job.reboot'],
    ['Perfis Dia/Jogo', 'Troca rápida', 't:profiles'],
    ['Carga noturna', 'Lembrete 80%', 'o:alert.night'],
    ['Auto game boost', 'Ao abrir um jogo', 'o:autoBoost']]],
  ['tool', 'Ferramentas', [
    ['Lanterna', 'Liga/desliga', 'a:torch'],
    ['Teste de vibração', 'Padrões', 'a:vibrate'],
    ['Teste de som', 'Esq. e dir.', 't:stereo'],
    ['Teste de microfone', 'Grava e ouve', 't:mic'],
    ['Bússola', 'Magnético', 't:compass'],
    ['Nível de bolha', 'Acelerômetro', 't:level'],
    ['Teste de fone', 'P2/USB/Bluetooth', 'i:audio'],
    ['Teste do carregador', 'Watts reais', 'i:bat'],
    ['Teste de câmera', 'Frente e trás', 't:camera'],
    ['Cronômetro de uso', 'Tempo', 't:stopwatch'],
    ['QR do aparelho', 'Ficha em QR', 't:qr']]],
  ['boostc', 'Boost', [
    ['Boost 1 toque', 'Limpeza geral', 'a:boost'],
    ['Hibernar apps', 'Parados há 3+ dias', 'a:hibernate'],
    ['Encerrar tudo em 2º plano', 'Inclui apps sem ícone', 'a:boostall'],
    ['Liberar antes de abrir', 'Boost e abre o jogo', 'p:game'],
    ['Modo foco', 'Corta notificações', 's:dnd'],
    ['Limpar RAM agendado', 'A cada 2h', 'o:job.ram'],
    ['Boost na notificação', 'Botão fixo', 'o:notif.boost'],
    ['Reduzir fundo', 'Opções do desenvolvedor', 's:dev'],
    ['Modo ultra', 'Boost + cache', 'a:optimize'],
    ['Boost pós-update', 'Após atualizar o sistema', 'o:boot.update'],
    ['Limpar cache de todos os apps', 'Pelo sistema ou app por app', 'p:clean.appcache']]],
  ['thermal', 'Térmico', [
    ['Temperatura ao vivo', 'Bateria e sistema', 'i:therm'],
    ['Alerta térmico', 'Avisa aquecimento', 'o:alert.heat'],
    ['Histórico de calor', 'Gráfico', 'i:hist.temp'],
    ['Modo resfriar', 'Pausa fundo', 'a:boost'],
    ['Throttle preditivo', 'Previsão em 10s', 'i:therm'],
    ['Calor por app', 'Quem esquenta', 'i:appheat'],
    ['Limite de carga', 'Alerta 80% + sistema', 't:chargelimit'],
    ['Aviso ao jogar', 'Calor em jogo', 'o:alert.gameheat'],
    ['Zonas térmicas', 'Sensores', 'i:zones'],
    ['Pausar sincronias', 'Atalho do sistema', 's:sync'],
    ['Relatório térmico', 'PDF', 't:pdf']]],
  ['bench', 'Benchmark', [
    ['CPU single-core', 'Nota de 1 núcleo', 't:bcpu'],
    ['CPU multi-core', 'Todos os núcleos', 't:bmulti'],
    ['Memória', 'Velocidade RAM', 't:bmem'],
    ['Armazenamento', 'Leitura/escrita', 't:bstorage'],
    ['GPU', 'Teste gráfico', 't:bgpu'],
    ['Estresse 5 min', 'Estabilidade', 't:stress'],
    ['FPS de teste', 'Cena padrão', 't:bfps'],
    ['Comparar testes', 'Seus resultados', 't:bcompare'],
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
  p: ['Tela Orbit', 'rgba(57,228,107,.14)', '#7cf29c', 'Abrir'],
  o: ['Automático', 'rgba(214,168,255,.14)', '#d6a8ff', 'Ajustar'],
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
