/* =========================================================
   hwguide.js — conteúdo do passo a passo de Hardware e BIOS
   Fonte única: a tela usa este texto e o PDF (docs/) é gerado
   a partir dele pelo script tools/gerar_guia_pdf.py.
   ========================================================= */

var HW_GUIDE = [
  { t: 'Antes de começar', list: [
    'Tire foto de cada tela da BIOS antes de mudar algo: é o seu "restaurar".',
    'Mude uma opção por vez e teste o PC antes de mexer na próxima.',
    'Não mexa em voltagens se não souber o que está fazendo.'
  ] },
  { t: 'Como entrar na BIOS', list: [
    'Pelo Windows (funciona em qualquer PC com UEFI): Configurações › Sistema › Recuperação › Inicialização avançada › Reiniciar agora › Solucionar problemas › Opções avançadas › Configurações de Firmware UEFI.',
    'Ou use o botão "Reiniciar direto na BIOS" do Orbit no computador.',
    'Pela tecla: ligue o PC e aperte várias vezes a tecla da sua marca:'
  ], table: [
    ['ASUS', 'Del ou F2'], ['Gigabyte / Aorus', 'Del'], ['MSI', 'Del'], ['ASRock', 'F2 ou Del'],
    ['Dell', 'F2'], ['HP', 'Esc e depois F10'], ['Lenovo (notebook)', 'F2 ou Fn+F2'], ['Lenovo (desktop)', 'F1'],
    ['Acer', 'F2 ou Del'], ['Samsung', 'F2']
  ] },
  { t: 'Memória RAM na velocidade certa', list: [
    'Ative o perfil XMP (Intel) ou EXPO (AMD com DDR5). Em placas ASUS para AMD pode aparecer como DOCP.',
    'Fica em menus como "Ai Tweaker", "OC" ou "Extreme Tweaker".',
    'Confira no Windows: Gerenciador de Tarefas › Desempenho › Memória › Velocidade.'
  ] },
  { t: 'Placa de vídeo', list: [
    'Resizable BAR: ative "Above 4G Decoding" e "Re-Size BAR Support" se a placa suportar (ex.: RTX 30 ou mais nova, RX 6000 ou mais nova, Intel Arc).',
    'Essa opção exige o Windows instalado em modo UEFI. Se ele foi instalado em modo legado (CSM), não desligue o CSM.',
    'Instale o driver de vídeo pelo site oficial da NVIDIA, AMD ou Intel.'
  ] },
  { t: 'Windows pronto para jogar', list: [
    'Modo de Jogo ligado: Configurações › Jogos › Modo de Jogo.',
    'Agendamento de GPU acelerado por hardware: Configurações › Sistema › Tela › Gráficos.',
    'Monitor na taxa máxima: Configurações › Sistema › Tela › Tela avançada › Taxa de atualização.',
    'Plano de energia em Alto desempenho (ou "Melhor desempenho" no modo de energia), principalmente com o notebook na tomada.'
  ] },
  { t: 'Temperatura e limpeza', list: [
    'Em jogo, CPU em torno de 80–85 °C e GPU em torno de 80 °C é comum. Acima de 90 °C o tempo todo indica refrigeração ruim.',
    'Limpe a poeira das ventoinhas e do dissipador com ar comprimido, com o PC desligado da tomada.',
    'Em notebooks com alguns anos de uso, a troca da pasta térmica costuma baixar bem a temperatura.',
    'Na BIOS, deixe as ventoinhas em modo automático ou "Standard"; não desligue as proteções de temperatura.'
  ] },
  { t: 'Atualizar a BIOS', list: [
    'Só atualize se a nova versão corrigir algo que você precisa (estabilidade, suporte a processador novo).',
    'Baixe apenas do site da fabricante da placa-mãe ou do notebook, para o modelo exato.',
    'Nunca desligue o PC durante a atualização. Em notebook, deixe na tomada.'
  ] },
  { t: 'Se algo der errado', list: [
    'Entre na BIOS e use "Load Optimized Defaults" / "Restaurar padrões" e salve.',
    'Se o PC não liga a imagem: desligue da tomada e faça o "Clear CMOS" (botão na placa ou jumper, veja o manual).',
    'Depois volte as opções uma por uma, testando a cada mudança.'
  ] }
];

function renderHwGuide() {
  $('hwGuide').innerHTML = HW_GUIDE.map(function (s, i) {
    return '<div class="card guide"><h3><span class="n">' + (i + 1) + '</span>' + esc(s.t) + '</h3><ul>' +
      s.list.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      (s.table ? '<table>' + s.table.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>' : '') + '</div>';
  }).join('');
}

if (typeof module !== 'undefined') module.exports = HW_GUIDE;
