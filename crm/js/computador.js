/* =====================================================================
   computador.js  ·  Tela "Este computador" (só no programa do caixa)
   ---------------------------------------------------------------------
   Carregado depois do app.js e do acessos.js. No navegador, não faz nada.

   1. IMPRESSÃO DIRETA: cada setor (Cozinha, Bar...) tem a sua impressora, e a comanda sai sem a
      janela do Windows. O que falhar fica numa lista para imprimir de novo.
   2. CÓPIAS DE SEGURANÇA: mostra as cópias que o programa faz sozinho, escolhe a segunda pasta
      (ex.: pendrive) e restaura.
   3. DADOS: quanto ocupam, onde estão e quantas mudanças esperam para ir à nuvem.
   4. ATUALIZAÇÃO: o programa baixa a versão nova sozinho (programa/src/atualizacao.ts). Aqui só aparece o
      aviso e o botão para instalar na hora; sem clicar, ela entra quando o programa for fechado.

   As escolhas desta tela valem só para este computador (não vão para a nuvem): outro computador
   pode ter outras impressoras.
   ===================================================================== */
(function () {
  if (!window.programa) return;
  const { impressao, copias, atualizacao } = window.programa;
  const T = { impressoras: null, desligadas: [], falhas: [], situacao: null, carregando: false, nova: { fase: 'desligada' } };
  const chaveConfig = () => CHAVE.replace('crm-nuvem-', 'crm-impressoras-');
  const podeRestaurar = () => ['dono', 'gerente'].includes(papelAtual());

  /* ---------- 1. Impressoras ---------- */
  // { "": {impressora, largura, papelDoWindows}, "Bar": {...}, "@cliente": {...} }. O "" é a principal: vale para quem não tem a sua.
  // Papéis pedidos por um celular: nunca abrem a janela do Windows, que travaria a tela do caixa. Sem impressora
  // escolhida, o papel vai para a lista dos que não saíram.
  function imprimirDireto(papeis) {
    const c = lerConfig();
    enviar(papeis.map(p => ({ html: p.html, titulo: p.titulo, destino: p.destino, fonteGrande: !!db.config.comandaFonteGrande, ...(impressoraDe(p.destino, c) || { impressora: '', largura: 80 }) })));
  }
  const lerConfig = () => { try { return JSON.parse(Guarda.ler(chaveConfig()) || '{}'); } catch (e) { return {}; } };
  const gravarConfig = c => Guarda.gravar(chaveConfig(), JSON.stringify(c));
  function impressoraDe(destino, c = lerConfig()) {
    const x = c[destino] && c[destino].impressora ? c[destino] : c[''];
    return x && x.impressora ? { impressora: x.impressora, largura: x.largura === 58 ? 58 : 80, papelDoWindows: !!x.papelDoWindows } : null;
  }
  // Destinos da tela: a principal, cada setor do cardápio e os papéis que não são de preparo.
  const destinos = () => [['', 'Principal', 'usada quando não há outra escolhida'],
    ...[...new Set(db.categorias.map(c => c.setor || 'Cozinha'))].sort().map(s => [s, s, 'comanda de preparo']),
    ['@cliente', 'Cliente e entregador', 'via que vai com o pedido'], ['@caixa', 'Caixa', 'fechamento e parcial']];

  // Devolve os papéis sem impressora escolhida: esses o app.js manda para a janela do Windows, como antes.
  function imprimir(papeis) {
    const c = lerConfig(), sem = papeis.filter(p => !impressoraDe(p.destino, c)), com = papeis.filter(p => !sem.includes(p));
    if (com.length) enviar(com.map(p => ({ html: p.html, titulo: p.titulo, destino: p.destino, fonteGrande: !!db.config.comandaFonteGrande, ...impressoraDe(p.destino, c) })));
    if (com.length && sem.length) avisar(`Sem impressora escolhida para: ${sem.map(p => p.destino || 'Preparo').join(', ')}. Escolha em "Este computador".`, true);
    return sem;
  }
  async function enviar(papeis) {
    let falhas;
    try { falhas = await impressao.enviar(CHAVE, papeis); }
    catch (e) { console.error(e); falhas = papeis.length; }
    await atualizarFalhas();
    if (falhas) { avisar('A impressão falhou. Veja o aviso vermelho no topo.', true); return; }
    avisarDesligadas([...new Set(papeis.map(p => p.impressora))]);
  }
  // O Windows aceita o papel com a impressora desligada e só imprime quando ela volta. Quem está no caixa precisa saber.
  async function avisarDesligadas(usadas) {
    T.desligadas = await impressao.desligadas();
    const off = usadas.filter(i => T.desligadas.includes(i));
    if (off.length) avisar(`A impressora ${off.join(', ')} parece desligada. O papel sai quando ela voltar.`, true);
  }

  /* ---------- Papéis que não saíram ---------- */
  async function atualizarFalhas() {
    T.falhas = await impressao.falhas(CHAVE);
    let el = document.getElementById('avisoImpressao');
    if (!T.falhas.length) { if (el) el.remove(); }
    else {
      if (!el) {
        el = document.createElement('button');
        el.id = 'avisoImpressao'; el.type = 'button'; el.className = 'aviso-impressao'; el.dataset.acao = 'verFalhasImpressao';
        const topo = document.querySelector('.topo');
        topo.insertBefore(el, topo.querySelector('.btn-paleta'));
      }
      el.innerHTML = T.falhas.length === 1 ? '🖨 1<span> papel não saiu</span>' : `🖨 ${T.falhas.length}<span> papéis não saíram</span>`;
    }
    const lista = document.getElementById('listaFalhas');
    if (lista) lista.innerHTML = listaFalhas();
  }
  const listaFalhas = () => T.falhas.map(f => `<div><b>${esc(f.titulo)}</b> · ${horaDe(f.em)} · ${esc(f.impressora)}<p>${esc(f.erro)}</p>
      <div class="botoes"><button type="button" class="btn-ver" data-acao="repetirImpressao" data-id="${f.id}">Imprimir de novo</button>
      <button type="button" class="btn-sec" data-acao="descartarImpressao" data-id="${f.id}">Não precisa mais</button></div></div>`).join('') || '<p class="vazio">Tudo impresso.</p>';

  /* ---------- Versão nova do programa ---------- */
  function mostrarAtualizacao(s) {
    T.nova = s;
    let el = document.getElementById('avisoAtualizacao');
    if (s.fase !== 'pronta') { if (el) el.remove(); }
    else if (!el) {
      el = document.createElement('button');
      el.id = 'avisoAtualizacao'; el.type = 'button'; el.className = 'aviso-atualizacao'; el.dataset.acao = 'instalarAtualizacao';
      el.title = 'Clique para atualizar agora. Se preferir, o programa pergunta de novo ao fechar.';
      el.innerHTML = '⬆<span> Versão nova pronta</span>';
      const topo = document.querySelector('.topo');
      topo.insertBefore(el, topo.querySelector('.btn-paleta'));
    }
    const texto = document.getElementById('textoAtualizacao');
    if (texto) texto.innerHTML = textoAtualizacao();
  }
  function textoAtualizacao() {
    const n = T.nova, quando = n.procuradoEm ? ` Última busca: ${dataBR(isoDe(new Date(n.procuradoEm)))} às ${horaDe(n.procuradoEm)}.` : '';
    return {
      desligada: 'Este programa está em desenvolvimento e não se atualiza sozinho.',
      parada: `O programa procura versões novas sozinho.${quando}`,
      procurando: 'Procurando versão nova...',
      baixando: `Baixando a versão ${esc(n.versao)}: ${n.porcento}%. Pode continuar trabalhando.`,
      pronta: `<b>A versão ${esc(n.versao)} está pronta.</b> Se não for agora, o programa pergunta de novo ao fechar. <button class="btn-ver" data-acao="instalarAtualizacao">Atualizar agora</button>`,
      erro: (n.falha === 'download' ? 'A versão nova não terminou de baixar.' : 'Não deu para procurar versão nova agora.') + ' Confira a internet. O programa tenta de novo sozinho.'
    }[n.fase];
  }

  /* ---------- 2. A tela ---------- */
  async function carregarTela() {
    if (T.carregando) return;
    T.carregando = true;
    try { [T.impressoras, T.situacao] = await Promise.all([impressao.listar(), copias.situacao()]); }
    catch (e) { T.impressoras = T.impressoras || []; avisar('Não foi possível ler os dados deste computador: ' + e.message, true); }
    T.carregando = false;
    if (estado.pagina === 'computador') renderizar();
    impressao.desligadas().then(d => {
      if (JSON.stringify(d) === JSON.stringify(T.desligadas)) return;
      T.desligadas = d;
      if (estado.pagina === 'computador' && !janela.open) renderizar();
    });
  }
  const mb = n => num(n / 1024 / 1024) + ' MB';
  const dataHora = iso => dataBR(iso.slice(0, 10)) + ' às ' + iso.slice(11, 16);

  function linhaImpressora([id, nome, ajuda], c) {
    const x = c[id] || {}, usada = impressoraDe(id, c);
    // Impressora escolhida que não está mais no Windows continua na lista, para a pessoa entender o que houve.
    const lista = [...T.impressoras, ...(x.impressora && !T.impressoras.some(i => i.nome === x.impressora) ? [{ nome: x.impressora, titulo: x.impressora + ' (não encontrada)' }] : [])];
    const opcao = i => `<option value="${esc(i.nome)}" ${i.nome === x.impressora ? 'selected' : ''}>${esc(i.titulo)}${T.desligadas.includes(i.nome) ? ' (desligada)' : ''}</option>`;
    return `<tr><td><b>${esc(nome)}</b><small>${ajuda}</small></td>
      <td><select data-impressora="${esc(id)}" data-campo="impressora" aria-label="Impressora: ${esc(nome)}"><option value="">${id ? 'A mesma da principal' : 'Nenhuma'}</option>${lista.map(opcao).join('')}</select></td>
      <td>${x.impressora ? `<select data-impressora="${esc(id)}" data-campo="largura" aria-label="Largura do papel: ${esc(nome)}"><option value="80" ${x.largura !== 58 ? 'selected' : ''}>80 mm</option><option value="58" ${x.largura === 58 ? 'selected' : ''}>58 mm</option></select>
        <label class="check-linha" style="margin-top:6px" title="Marque se o papel sair cortado ou sobrar muito em branco. Aí vale o tamanho configurado na impressora, no Windows."><input type="checkbox" data-impressora="${esc(id)}" data-campo="papelDoWindows" ${x.papelDoWindows ? 'checked' : ''}> Usar o tamanho do Windows</label>` : ''}</td>
      <td class="acoes">${usada ? `<button class="btn-ver" data-acao="testarImpressora" data-destino="${esc(id)}">Testar</button>` : ''}</td></tr>`;
  }

  PAGINAS.computador = function () {
    const titulo = tituloPagina('Este computador', 'Impressoras, cópias de segurança e dados. Vale só para este computador.');
    if (!T.situacao || T.recarregar) { T.recarregar = false; carregarTela(); if (!T.situacao) return titulo + '<p>Carregando...</p>'; }
    const s = T.situacao, c = lerConfig(), ultima = s.copias[0];
    const setores = destinos().length - 3;
    return titulo + `
      <div class="caixa" style="margin-bottom:16px"><h3>Impressoras</h3>
        <p style="margin-top:0;color:var(--tinta-2);font-size:13px">Aparecem aqui as impressoras instaladas no Windows, de qualquer marca. Escolha a principal; se um setor tiver a sua, escolha também. Sem nenhuma, abre a janela de impressão do Windows. Depois, clique em <b>Testar</b>.</p>
        ${T.impressoras.length ? `<div class="impressoras-grade">${tabela(['Comanda', 'Impressora', 'Largura do papel', ''], destinos().map(d => linhaImpressora(d, c)))}</div>`
          : '<p class="vazio">Nenhuma impressora instalada no Windows. Instale a impressora (com o programa que veio com ela) e volte aqui.</p>'}
        ${setores > 1 && !db.config.imprimirPorSetor && podeRestaurar() ? '<label class="check-linha"><input type="checkbox" data-config-check="imprimirPorSetor"> Ligar uma comanda por setor. Sem isso, o pedido inteiro sai na impressora principal (vale para o restaurante todo).</label>' : ''}
        <div class="botoes-tela" style="margin-top:12px"><button class="btn-sec" data-acao="atualizarComputador">↻ Procurar impressoras de novo</button></div>
      </div>
      ${window.Rede ? Rede.caixaHTML() : ''}
      <div class="config-grade">
        <div class="caixa"><h3>Cópias de segurança</h3>
          <p style="margin-top:0;font-size:13px">${ultima ? `Última cópia: <b>${dataHora(ultima.em)}</b> (${mb(ultima.tamanho)}).` : 'Nenhuma cópia ainda. A primeira sai sozinha em instantes.'}</p>
          <p style="color:var(--tinta-2);font-size:13px">O programa faz uma cópia ao abrir, a cada hora com movimento e ao fechar o caixa.</p>
          <div style="display:flex;flex-direction:column;gap:8px">
            <button class="btn-pri" data-acao="fazerCopia" style="justify-content:center">Fazer uma cópia agora</button>
            ${podeRestaurar() ? '<button class="btn-sec" data-acao="abrirPastaCopias">Abrir a pasta das cópias</button>' : ''}</div>
          <h4 style="margin:16px 0 4px">Segunda cópia (recomendado)</h4>
          ${s.pastaExtra ? `<p class="caminho">${esc(s.pastaExtra)}</p>${s.erroExtra ? `<p class="aviso-sem-pin">⚠ A última cópia não foi para lá: ${esc(s.erroExtra)}.</p>` : ''}`
            : '<p style="margin:0 0 8px;color:var(--tinta-2);font-size:13px">Se este computador quebrar, a cópia que está nele vai junto. Escolha um pendrive ou outro disco. Ela contém dados dos clientes: guarde num lugar seguro.</p>'}
          ${podeRestaurar() ? `<button class="btn-ver" data-acao="escolherPastaExtra">${s.pastaExtra ? 'Trocar a pasta' : 'Escolher a pasta'}</button> ${s.pastaExtra ? '<button class="btn-ver" data-acao="tirarPastaExtra">Parar de copiar para lá</button>' : ''}` : ''}
        </div>
        ${podeRestaurar() ? `<div class="caixa"><h3>Voltar para uma cópia</h3>
          <p style="margin-top:0;color:var(--tinta-2);font-size:13px">Use só se algo importante foi apagado por engano. <b>Tudo o que foi feito depois da cópia é desfeito, aqui e na nuvem.</b> Antes, o programa guarda uma cópia de como está agora.</p>
          ${s.copias.length ? `<div class="campo"><label for="copiaEscolhida">Cópia</label><select id="copiaEscolhida">${s.copias.map(x => `<option value="${x.nome}" ${x.nome === T.copia ? 'selected' : ''}>${dataHora(x.em)}</option>`).join('')}</select></div>` : ''}
          <div style="display:flex;flex-direction:column;gap:8px">
            ${s.copias.length ? '<button class="btn-sec" data-acao="restaurarCopia">Voltar para esta cópia</button>' : ''}
            <button class="btn-sec" data-acao="restaurarArquivo">Usar uma cópia do pendrive...</button></div>
        </div>` : ''}
        <div class="caixa"><h3>Dados e nuvem</h3>
          <div class="resumo-linhas" style="border:0;margin:0 0 8px;padding:0">
            <div><span>Tamanho dos dados</span><span>${mb(s.tamanho)}</span></div>
            <div><span>Esperando para ir à nuvem</span><span>${Nuvem.pendentes || 'nada'}</span></div>
            <div><span>Papéis que não saíram</span><span>${T.falhas.length || 'nenhum'}</span></div>
            <div><span>Versão do programa</span><span>${esc(s.versao)}</span></div></div>
          ${podeRestaurar() ? `<p class="caminho">${esc(s.arquivo)}</p>` : ''}
        </div>
        <div class="caixa"><h3>Atualização do programa</h3>
          <p id="textoAtualizacao" style="margin-top:0;font-size:13px">${textoAtualizacao()}</p>
          ${T.nova.fase === 'desligada' ? '' : `<button class="btn-sec" data-acao="procurarAtualizacao">Procurar agora</button>
          ${podeRestaurar() ? `<label class="check-linha" style="margin-top:12px"><input type="checkbox" id="versoesDeTeste" ${T.nova.versoesDeTeste ? 'checked' : ''}> Receber também as versões de teste. Elas chegam antes, mas podem ter falhas. Desmarque no caixa do dia a dia.</label>` : ''}`}
        </div>
      </div>`;
  };
  // Cada vez que a pessoa entra na tela, os dados são lidos de novo.
  const irParaAnterior = irPara;
  irPara = function (pagina) { if (pagina === 'computador') { T.recarregar = true; T.copia = ''; } return irParaAnterior(pagina); };
  // No menu, logo depois do Resultado do mês.
  MENU.push(['Programa'], ['computador', 'Este computador', 'configuracoes', () => T.falhas.length || '']);

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'copiaEscolhida') { T.copia = el.value; return; }
    if (el.id === 'versoesDeTeste') { if (podeRestaurar()) atualizacao.escolherTeste(el.checked); return; }
    if (el.dataset.impressora === undefined) return;
    const c = lerConfig(), x = c[el.dataset.impressora] = c[el.dataset.impressora] || { largura: 80 };
    x[el.dataset.campo] = el.type === 'checkbox' ? el.checked : el.dataset.campo === 'largura' ? Number(el.value) : el.value;
    gravarConfig(c); renderizar(); avisar('Salvo neste computador.');
  });

  /* ---------- 3. Restaurar ---------- */
  function restaurar(lida, quando = '') {
    if (!lida) return;
    if (!lida.registros.length) return avisar('Esta cópia não tem dados deste restaurante.', true);
    // Quem é caixa ou atendente não recebe tudo da nuvem. Uma cópia feita com esse acesso está incompleta:
    // restaurada pelo dono, apagaria o que falta nela.
    const papelDaCopia = JSON.parse(lida.controle || '{}').papel, meu = window.usuarioAtual && usuarioAtual.papel;
    if (papelDaCopia !== meu) return avisar(`Esta cópia foi feita com outro acesso (${papelDaCopia || 'desconhecido'}). Entre com o mesmo acesso para usá-la.`, true);
    const d = Guarda.dbDosRegistros(lida.registros), n = l => (d[l] || []).length;
    confirmar(quando ? `Voltar para a cópia de ${quando}?` : 'Voltar para esta cópia?', `Ela tem <b>${n('pedidos')}</b> pedidos, <b>${n('clientes')}</b> clientes e <b>${n('cardapio')}</b> pratos. Agora o sistema tem ${db.pedidos.length} pedidos, ${db.clientes.length} clientes e ${db.cardapio.length} pratos.<br><br>O que foi feito depois da cópia será <b>desfeito aqui e na nuvem</b>.`, 'Voltar para a cópia', async () => {
      try {
        await copias.fazer(); // como está agora, para poder desistir
        // A numeração dos pedidos não volta: um número já usado hoje não pode se repetir.
        const { proximoNumero, dataNumero } = db.config;
        Guarda.gravarDb(CHAVE, d);
        carregar();
        if (proximoNumero > db.config.proximoNumero || dataNumero !== db.config.dataNumero) Object.assign(db.config, { proximoNumero, dataNumero });
        estado.rascunho = null; estado.selecionado = null;
        salvar(); irPara('painel'); avisar('Pronto: os dados voltaram para a cópia escolhida.');
      } catch (e) { avisar('Não foi possível voltar para a cópia: ' + e.message, true); }
    });
  }
  // Executa um pedido ao programa e mostra o erro, se houver.
  const tentar = fazer => async el => { try { await fazer(el); } catch (e) { console.error(e); avisar('Não deu certo: ' + e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''), true); } };
  async function mostrarSituacao(s) { T.situacao = { ...T.situacao, ...s }; if (estado.pagina === 'computador') renderizar(); }

  Object.assign(ACOES, {
    procurarAtualizacao: tentar(async () => {
      const s = await atualizacao.procurar();
      avisar(s.fase === 'erro' ? 'Não deu para procurar agora. Confira a internet.' : s.fase === 'procurando' ? 'Ainda estou procurando...' : s.fase === 'baixando' || s.fase === 'pronta' ? `Achei a versão ${s.versao}.` : 'Você já está na versão mais nova.', s.fase === 'erro');
    }),
    instalarAtualizacao: () => confirmar('Atualizar agora?', `O programa fecha, instala a versão ${esc(T.nova.versao)} e abre de novo sozinho. Leva cerca de um minuto.${rascunhoComecado() ? '<br><br><b>Há um pedido sendo montado, que ainda não foi confirmado: ele será perdido.</b>' : ''}`, 'Atualizar', tentar(async () => {
      avisar('Atualizando. O programa já volta...');
      await atualizacao.instalar();
    })),
    atualizarComputador: () => { T.recarregar = true; renderizar(); avisar('Lista atualizada.'); },
    testarImpressora: el => {
      const destino = el.dataset.destino, nome = destinos().find(d => d[0] === destino)[1];
      avisar('Enviando o teste...');
      enviar([{ titulo: 'Teste · ' + nome, destino, fonteGrande: !!db.config.comandaFonteGrande, ...impressoraDe(destino),
        html: `<div class="c"><b>${esc(nomeLoja().toUpperCase())}</b><br>TESTE DE IMPRESSÃO</div><div class="grande">${esc(nome)}</div>
          <div class="l"><span>|◄ borda</span><span>borda ►|</span></div><hr>
          <div class="item"><b>1x Pão de calabresa</b><br>&nbsp;&nbsp;» sem cebola, ação, coração</div>
          <div class="l grande"><span>TOTAL</span><span>${brl(1234.56)}</span></div><hr>
          <div class="c">Se as duas bordas e o total aparecem inteiros, está certo.</div>` }]);
    },
    verFalhasImpressao: () => {
      janelaPersonalizada('Papéis que não saíram', `<div class="lista-papeis largo" id="listaFalhas">${listaFalhas()}</div>`, 'Fechar', () => null);
      // "Cancelar" e "Fechar" fariam a mesma coisa: esconde um deles enquanto esta janela estiver aberta.
      const cancelar = document.querySelector('#formJanela footer .btn-sec');
      cancelar.style.display = 'none';
      janela.addEventListener('close', () => { cancelar.style.display = ''; }, { once: true });
    },
    repetirImpressao: tentar(async el => {
      el.disabled = true;
      const f = T.falhas.find(x => x.id === Number(el.dataset.id)); if (!f) return;
      const certo = await impressao.repetir(f.id, impressoraDe(f.destino) || undefined);
      await atualizarFalhas();
      avisar(certo ? 'Impresso.' : 'Ainda não saiu. Confira a impressora.', !certo);
    }),
    descartarImpressao: tentar(async el => { await impressao.descartar(Number(el.dataset.id)); await atualizarFalhas(); }),
    fazerCopia: tentar(async () => { await mostrarSituacao(await copias.fazer()); avisar(T.situacao.erroExtra ? 'Cópia feita aqui, mas não na segunda pasta.' : 'Cópia feita.', !!T.situacao.erroExtra); }),
    abrirPastaCopias: tentar(async () => { if (podeRestaurar()) await copias.abrirPasta(); }),
    escolherPastaExtra: tentar(async () => { if (!podeRestaurar()) return; const s = await copias.escolherPastaExtra(); if (s) { await mostrarSituacao(s); avisar(s.erroExtra ? 'Não foi possível copiar para lá: ' + s.erroExtra : 'Pronto: as cópias vão também para lá.', !!s.erroExtra); } }),
    tirarPastaExtra: tentar(async () => { if (!podeRestaurar()) return; await copias.tirarPastaExtra(); await mostrarSituacao({ pastaExtra: null, erroExtra: null }); }),
    restaurarCopia: tentar(async () => { if (podeRestaurar()) { const el = document.getElementById('copiaEscolhida'); restaurar(await copias.ler(el.value, CHAVE), el.selectedOptions[0].text); } }),
    restaurarArquivo: tentar(async () => { if (podeRestaurar()) restaurar(await copias.lerArquivo(CHAVE)); })
  });

  // Pedido agendado: a comanda sai sozinha quando chega a hora de começar o preparo.
  // Mais de 2 horas de atraso (programa ficou fechado): não imprime, para não soltar comanda velha.
  function imprimirAgendados() {
    if (!db.config.imprimirAoConfirmar || papelAtual() === 'bloqueado') return;
    const naHora = db.pedidos.filter(p => p.agendadoPara && p.status === 'Em preparo' && !p.comandaSaiu && !pedidoAguardando(p) && Date.now() - inicioPreparo(p) < 2 * 3600000);
    if (!naHora.length || !impressoraDe('')) return;
    naHora.forEach(p => { p.comandaSaiu = true; });
    salvar();
    naHora.forEach(p => imprimir(comandasPreparo(p)));
    avisar(`Hora de preparar: pedido nº ${naHora.map(numeroDe).join(', ')}.`);
  }

  window.Computador = {
    imprimir, imprimirDireto, temImpressora: () => !!impressoraDe(''),
    iniciar() {
      atualizarFalhas(); // papéis que ficaram para trás da última vez
      impressao.aoMudar(atualizarFalhas);
      atualizacao.aoMudar(mostrarAtualizacao);
      atualizacao.situacao().then(mostrarAtualizacao);
      setInterval(imprimirAgendados, 20000);
    },
    async aoFecharCaixa() {
      let erro;
      try { erro = (await copias.fazer()).erroExtra; } catch (e) { erro = e.message; }
      // Espera o aviso do fechamento sair da tela.
      if (erro) setTimeout(() => avisar('Atenção com a cópia de segurança: ' + erro + '.', true), 3000);
    }
  };
})();
