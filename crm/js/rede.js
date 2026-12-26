/* =====================================================================
   rede.js  ·  Celulares dos garçons (só no programa do caixa)
   ---------------------------------------------------------------------
   Carregado antes do computador.js. No navegador, não faz nada.

   O celular fala com o programa (programa/src/rede.ts), que confere o aparelho e o PIN e repassa o pedido para cá.
   Aqui ele vira um lançamento normal na mesa, com as mesmas regras do caixa (js/mesas.js), e a comanda sai.

   1. RESPOSTAS: o que cada pedido do celular faz (objeto RESPOSTAS).
   2. TELA: a caixa "Celulares dos garçons" em "Este computador" (ligar, QR Code, autorizar, tirar, testar).

   Regra de ouro: o celular só mostra "Enviado" depois que esta página gravou. Se a resposta se perder no caminho,
   ele envia de novo com o mesmo número de envio ("uid"), e o caixa percebe que já gravou.
   ===================================================================== */
(function () {
  if (!window.programa) return;
  const { rede } = window.programa;
  const PAPEIS = ['dono', 'gerente', 'caixa', 'atendente'];
  const R = { s: null, firewall: null, teste: null, qr: false, perguntando: null, html: '' };

  /* ---------- 1. O que os celulares pedem ---------- */
  const resumoDaConta = p => ({ id: p.id, mesa: p.mesa, total: p.total, itens: qtdItens(p), pessoas: p.pessoas, nome: p.clienteId ? nomeCliente(p.clienteId) : p.nomeAvulso || '', pediu: Mesas.pediuConta(p), desde: p.criadoEm });
  // O cardápio no formato da tela do garçom: tudo o que ela precisa para montar um item.
  function cardapio() {
    return {
      categorias: nomesCategorias().filter(c => db.cardapio.some(p => p.categoria === c)).map(c => ({ nome: c, emoji: emojiCat(c) })),
      pratos: [...db.cardapio].sort((a, b) => a.nome.localeCompare(b.nome)).map(p => ({
        id: p.id, nome: p.nome, descricao: p.descricao || '', codigo: codigoDe(p), categoria: p.categoria, preco: Number(p.preco) || 0, disponivel: !!p.disponivel, combo: !!ehCombo(p),
        regra: p.regraSabores || 'media', tamanhos: tamanhosDe(p).map(t => ({ nome: t.nome, preco: Number(t.preco), sabores: Number(t.sabores) || 1 })),
        grupos: gruposDe(p).map(g => ({ id: g.id, nome: g.nome, min: Number(g.min) || 0, max: Number(g.max) || 0, opcoes: (g.opcoes || []).map(o => ({ nome: o.nome, preco: Number(o.preco) || 0 })) })),
        etapas: ehCombo(p) ? (p.etapas || []).map(e => ({ nome: e.nome, min: Number(e.min) || 0, max: Number(e.max) || 0, itens: opcoesDaEtapa(e).map(x => ({ id: x.id, nome: x.nome })) })) : []
      }))
    };
  }
  let versao = { texto: '', numero: '' }; // muda quando o cardápio muda: o celular baixa de novo
  function versaoDoCardapio() {
    const texto = JSON.stringify(cardapio());
    if (texto !== versao.texto) versao = { texto, numero: novoId() };
    return versao.numero;
  }
  // Confere de novo tudo o que veio do celular: o cardápio pode ter mudado depois que ele baixou.
  const texto = (v, tamanho) => (typeof v === 'string' ? v.trim().slice(0, tamanho) : '');
  function montarItem(x) {
    const p = buscarPor('cardapio', x.pratoId), qtd = x.qtd, obs = texto(x.obs, 200);
    if (!p) return { erro: 'Um dos pratos saiu do cardápio. Tire do pedido e envie de novo.' };
    if (!p.disponivel) return { erro: `${p.nome} está esgotado.` };
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 99) return { erro: `Confira a quantidade de ${p.nome}.` };
    if (!precisaMontar(p)) return { item: { pratoId: p.id, nome: p.nome, preco: Number(p.preco), qtd, obs, setor: setorCat(p.categoria) } };
    const lista = v => (Array.isArray(v) ? [...new Set(v.map(String))] : []), tam = String(x.tam || '');
    const m = { p, tam, qtd, obs, sabores: lista(x.sabores), ops: {}, etapas: {} };
    if (tamanhosDe(p).length) {
      const possiveis = saboresPossiveis(p, tam).map(s => s.id);
      if (!m.sabores.length) m.sabores = [p.id];
      if (m.sabores.some(id => !possiveis.includes(id))) return { erro: `Um sabor de ${p.nome} acabou ou não tem esse tamanho.` };
      if (m.sabores.length > (Number((tamanhoDe(p, tam) || {}).sabores) || 1)) return { erro: `${p.nome}: sabores demais para esse tamanho.` };
    } else m.sabores = [p.id];
    for (const g of gruposDe(p)) {
      m.ops[g.id] = lista((x.ops || {})[g.id]);
      if (m.ops[g.id].some(nome => !(g.opcoes || []).some(o => o.nome === nome))) return { erro: `As opções de ${p.nome} mudaram. Tire do pedido e coloque de novo.` };
    }
    if (ehCombo(p)) for (const [i, e] of (p.etapas || []).entries()) {
      m.etapas[i] = lista((x.etapas || {})[i]);
      if (m.etapas[i].some(id => !opcoesDaEtapa(e).some(o => o.id === id))) return { erro: `Um item de ${p.nome} acabou. Tire do pedido e coloque de novo.` };
    }
    const r = itemMontado(m);
    return r.erro ? { erro: `${p.nome}: ${r.erro}` } : r;
  }
  const uidValido = u => typeof u === 'string' && /^[\w-]{12,60}$/.test(u);
  const NAO_GRAVOU = 'O computador do caixa não está conseguindo gravar. Avise quem está no caixa.';
  // salvar() mostra o problema na tela do caixa; aqui o celular também precisa saber.
  function gravouMesmo() { try { Guarda.gravarDb(CHAVE, db); return true; } catch (e) { return false; } }

  // O papel só sai depois de gravar: senão, uma queda no meio faria o celular reenviar e a cozinha receber duas comandas.
  // Os envios gravados cujo papel ainda não foi para a impressora ficam anotados, também no disco: { uid: {obs, quem} }.
  const PAPEIS_DEVIDOS = 'crm-papeis-devidos', antesDaQueda = new Set();
  let devidos = {};
  try { devidos = JSON.parse(Guarda.ler(PAPEIS_DEVIDOS) || '{}'); Object.keys(devidos).forEach(u => antesDaQueda.add(u)); } catch (e) { /* sem anotação */ }
  function anotarPapel(uid, dados) {
    if (dados) devidos[uid] = dados; else delete devidos[uid];
    try { Guarda.gravar(PAPEIS_DEVIDOS, JSON.stringify(devidos)); } catch (e) { /* disco cheio: vale a anotação da memória */ }
  }
  function imprimirDevido(uid, p, itens) {
    const d = devidos[uid]; if (!d) return;
    if (itens.length) Computador.imprimirDireto(comandasPreparo({ ...p, itens, obs: d.obs, quem: d.quem, ...(antesDaQueda.has(uid) ? { avisoComanda: '*** CONFIRA: PODE SER REPETIDA ***' } : {}) }));
    antesDaQueda.delete(uid); anotarPapel(uid, null);
  }
  const estornosSemPapel = new Map(); // estornos que o disco não gravou: uid -> o que imprimir quando gravar
  // O aviso do celular espera a vez: não pode apagar o troco que o caixa está lendo.
  function avisarNoCaixa(...aviso) {
    if (document.getElementById('aviso').classList.contains('mostrar')) setTimeout(avisarNoCaixa, 700, ...aviso); else avisar(...aviso);
  }

  const RESPOSTAS = {
    pessoas: async () => ({ restaurante: nomeLoja(), pessoas: (await Balcao.pessoasDoCelular()).filter(p => PAPEIS.includes(p.papel)).map(p => ({ id: p.id, nome: p.nome })) }),
    entrar: async ({ pessoa, pin }) => {
      const r = await Balcao.conferirPinDoCelular(pessoa, pin);
      if (!r.ok) return { ok: false, motivo: r.motivo };
      if (!PAPEIS.includes(r.papel)) return { ok: false, motivo: 'Seu acesso não lança pedidos nas mesas.' };
      return { ok: true, quem: { pessoa, nome: r.nome, papel: r.papel } };
    },
    mesas: () => ({ restaurante: nomeLoja(), quantidade: Number(db.config.mesas) || 0, contas: Mesas.abertas().map(resumoDaConta), cardapio: versaoDoCardapio(), aviso: precisaAbrirCaixa() ? 'O caixa está fechado. Peça para abrir antes de lançar.' : '' }),
    cardapio: () => ({ versao: versaoDoCardapio(), ...cardapio() }),
    conta: ({ id }) => {
      const p = Mesas.buscarConta(id);
      if (!p) return { erro: 'Esta conta não existe mais.', codigo: 'fechada' };
      if (!pedidoAberto(p)) return { erro: 'Esta conta já foi fechada.', codigo: 'fechada', paraConta: p.juntadaEm || '' };
      return { ...resumoDaConta(p), numero: numeroDe(p), subtotal: p.subtotal, servico: Number(p.taxaServico) || 0, motivos: db.config.motivosEstorno || [],
        lista: p.itens.map(i => ({ id: i.id, nome: i.nome, qtd: i.qtd, preco: i.preco, detalhes: detalheItemLinhas(i), obs: i.obs || '', em: i.em, por: i.por || '' })) };
    },
    lancar: ({ uid, mesa, contaId, pessoas, nome, obs, itens, autor }) => {
      if (!uidValido(uid) || !Array.isArray(itens) || !itens.length || !['string', 'number'].includes(typeof mesa)) return { erro: 'Pedido inválido.' };
      if (itens.length > 60) return { erro: 'O pedido passou de 60 linhas. Envie em duas partes.' };
      // O PIN venceu com pedido na fila e outra pessoa entrou no celular: a comanda diz as duas.
      const quem = window.pedidoDoCelular, dequem = texto(autor, 40);
      if (dequem && dequem !== quem.nome) window.pedidoDoCelular = { ...quem, nome: `${dequem} (enviado por ${quem.nome})` };
      const ja = db.pedidos.find(p => ehMesa(p) && p.lancamentos.some(l => l.id === uid + '-0'));
      if (ja) {
        if (!gravouMesmo()) return { erro: NAO_GRAVOU, tentarDeNovo: true };
        imprimirDevido(uid, ja, ja.itens.filter(i => i.id.startsWith(uid + '-')));
        return { ok: true, repetido: true, id: ja.id, mesa: ja.mesa };
      }
      const prontos = [];
      for (const [indice, x] of itens.entries()) { const r = montarItem(x || {}); if (r.erro) return { erro: r.erro, indice }; prontos.push(r.item); }
      // O garçom diz ao cliente o preço que está vendo: se mudou, ele precisa saber antes.
      const mudou = prontos.findIndex((i, n) => typeof itens[n].preco === 'number' && arred(itens[n].preco) !== arred(i.preco));
      if (mudou >= 0) return { erro: `O preço de ${prontos[mudou].nome} mudou para ${brl(prontos[mudou].preco)}. Confira e envie de novo.`, precos: prontos.map(i => i.preco) };
      antesDaQueda.delete(uid); // nem chegou a gravar antes: é a primeira vez
      anotarPapel(uid, { obs: texto(obs, 200), quem: quemEstaUsando() });
      const aberta = contaId ? Mesas.buscarConta(contaId) : Mesas.contaDa(mesa);
      const r = Mesas.gravar({ mesa, contaId: contaId || '', antes: aberta && { pessoas: aberta.pessoas, clienteId: aberta.clienteId, nomeAvulso: aberta.nomeAvulso }, pessoas: aberta ? aberta.pessoas : pessoas,
        clienteId: aberta ? aberta.clienteId : '', nomeAvulso: aberta ? aberta.nomeAvulso : texto(nome, 40), obs: texto(obs, 200), itens: prontos }, prontos.map((_, i) => `${uid}-${i}`));
      if (r.erro) { anotarPapel(uid, null); return { erro: r.erro, ...(r.fechada ? { codigo: 'fechada' } : {}) }; }
      // Não gravou no disco: o item já está na tela do caixa, mas o celular continua tentando até gravar de verdade.
      if (!gravouMesmo()) return { erro: NAO_GRAVOU, tentarDeNovo: true };
      imprimirDevido(uid, r.p, r.novos);
      avisarNoCaixa(`${r.por}, pelo celular: ${num(qtdItens({ itens: r.novos }))} item(ns) na mesa ${r.p.mesa}.`);
      return { ok: true, id: r.p.id, mesa: r.p.mesa };
    },
    // Item que já foi para a cozinha: só com a senha do gerente.
    estornar: ({ uid, id, item, qtd, motivo, senha }) => {
      const p = Mesas.buscarConta(id), porque = texto(motivo, 100);
      if (!uidValido(uid)) return { erro: 'Pedido inválido.' };
      const concluir = (qtdFeita, repetido) => {
        if (!gravouMesmo()) return { erro: NAO_GRAVOU + ' O item ainda NÃO foi cancelado: tente de novo.' };
        const papel = estornosSemPapel.get(uid);
        if (papel) { Computador.imprimirDireto(papel); estornosSemPapel.delete(uid); }
        return { ok: true, repetido, qtd: qtdFeita };
      };
      const feita = p && p.baixas.find(b => b.id === uid);
      if (feita) return concluir(feita.qtd, true);
      if (!p || !pedidoAberto(p)) return { erro: 'Esta conta já foi fechada.', codigo: 'fechada' };
      if (!temPin()) return { erro: 'O restaurante ainda não tem senha do gerente. Peça o cancelamento no caixa.' };
      if (!porque) return { erro: 'Escolha o motivo.' };
      if (!Number.isInteger(qtd)) return { erro: 'Digite uma quantidade inteira.' };
      // O limite de erros é por celular (rede.ts), para um celular não travar a senha no caixa.
      if (texto(senha, 8) !== String(db.config.pinGerente)) {
        avisarNoCaixa(`Senha do gerente errada no celular de ${quemEstaUsando()}.`, true);
        return { erro: 'Senha do gerente incorreta.', senhaErrada: true };
      }
      const r = Mesas.gravarEstorno(p, item, qtd, porque, 'senha do gerente', uid);
      if (r.erro) return { erro: r.erro };
      estornosSemPapel.set(uid, Mesas.papelCancelar(p, [r.item], porque + (r.item.deMesa ? ` (pedido na mesa ${r.item.deMesa})` : '')));
      avisarNoCaixa(`${quemEstaUsando()}, pelo celular: cancelou ${num(r.item.qtd)}x ${r.item.nome} da mesa ${p.mesa}.`, true);
      return concluir(qtd, false);
    },
    pedirConta: ({ id }) => {
      const p = Mesas.buscarConta(id);
      if (!p || !pedidoAberto(p)) return { erro: 'Esta conta já foi fechada.', codigo: 'fechada' };
      if (!p.itens.length) return { erro: 'A conta não tem itens.' };
      Mesas.contaPedida(p);
      Computador.imprimirDireto([{ html: comandaHTML(p, 'conta'), destino: '@cliente', titulo: `Conta da mesa ${p.mesa}` }]);
      avisarNoCaixa(`A mesa ${p.mesa} pediu a conta (${quemEstaUsando()}, pelo celular).`);
      return { ok: true };
    }
  };
  async function atender(acao, dados, quem) {
    if (!RESPOSTAS[acao]) return { erro: 'Pedido desconhecido.' };
    try {
      if (!quem) return await RESPOSTAS[acao](dados || {});
      // Enquanto grava, "quem está usando" é o garçom, e não quem está no computador. É tudo de uma vez, sem esperas no meio.
      window.pedidoDoCelular = quem;
      const r = RESPOSTAS[acao](dados || {});
      if (r.ok && !r.repetido) Nuvem.redesenhar();
      return r;
    } catch (e) {
      console.error('Celular:', acao, e);
      return { erro: 'O caixa não conseguiu fazer isso. Tente de novo.', tentarDeNovo: true };
    } finally { window.pedidoDoCelular = null; }
  }

  /* ---------- 2. A caixa na tela "Este computador" ---------- */
  const podeMexer = () => ['dono', 'gerente'].includes(papelAtual());
  const endereco = () => `http://${R.s.endereco}:${R.s.porta}`;
  function qrSVG(texto) { const q = qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 6, margin: 12, scalable: true }); }
  const AVISO_FIREWALL = {
    bloqueado: 'O Windows ainda não deixa os celulares falarem com este computador. Clique no botão e responda <b>Sim</b> à pergunta do Windows.',
    'rede-publica': 'O Windows acha que esta é uma rede pública e bloqueia os celulares. Em Configurações do Windows > Rede e Internet, abra a rede do restaurante e marque <b>Rede privada</b>.'
  };
  function caixaHTML() {
    const s = R.s;
    if (!s) return '';
    const topo = `<div class="caixa" id="caixaRede" style="margin-bottom:16px"><h3>Celulares dos garçons</h3>
      <p style="margin-top:0;color:var(--tinta-2);font-size:13px">O garçom lança na mesa pelo próprio celular, sem instalar nada e sem internet: basta o celular estar no Wi-Fi do restaurante. Este computador precisa ficar ligado, com o sistema aberto. A comanda do que o garçom lança sai sempre na cozinha.</p>`;
    if (!s.ligada) return topo + (podeMexer() ? '<button class="btn-pri" data-acao="redeLigar">Ligar os celulares</button>' : '<p>Só o dono ou o gerente liga.</p>') + '</div>';
    const firewall = AVISO_FIREWALL[R.firewall], esperando = s.aparelhos.filter(a => !a.autorizado), certos = s.aparelhos.filter(a => a.autorizado);
    return topo + `
      ${s.erro ? `<p class="nota alerta">${esc(s.erro)}</p>` : !s.endereco ? '<p class="nota alerta">Este computador não está em nenhuma rede. Ligue o cabo ou o Wi-Fi do restaurante.</p>' : ''}
      ${firewall ? `<p class="nota alerta">${firewall}</p>${R.firewall === 'bloqueado' && podeMexer() ? '<p><button class="btn-pri" data-acao="redeFirewall">Liberar no Windows</button></p>' : ''}` : ''}
      ${Computador.temImpressora() ? '' : '<p class="nota alerta">Escolha a impressora principal, acima. Sem ela, o que o garçom lança fica na lista de papéis que não saíram.</p>'}
      <div class="resumo-linhas" style="border:0;margin:0 0 10px;padding:0">
        <div><span>Endereço para os celulares</span><span>${s.enderecos.length > 1 ? `<select id="redeEndereco" aria-label="Endereço" ${podeMexer() ? '' : 'disabled'}>${s.enderecos.map(e => `<option value="${esc(e.endereco)}" ${e.endereco === s.endereco ? 'selected' : ''}>${esc(e.endereco)} (${esc(e.placa)})</option>`).join('')}</select>` : `<b>${s.endereco ? endereco() : '—'}</b>`}</span></div>
        <div><span>Teste da rede</span><span>${R.teste === null ? '—' : R.teste ? '✓ este computador está respondendo' : 'este computador não respondeu'}</span></div></div>
      ${esperando.map(a => `<div class="nota alerta rede-pedido"><span><b>${esc(a.nome)}</b> quer usar o sistema.</span>${podeMexer() ? `<span><button class="btn-pri" data-acao="redeAutorizar" data-id="${a.id}">Autorizar</button> <button class="btn-sec" data-acao="redeRemover" data-id="${a.id}">Recusar</button></span>` : '<span>Peça ao gerente para autorizar.</span>'}</div>`).join('')}
      ${certos.length ? tabela(['Celular', 'Último a entrar', 'Último uso', ''], certos.map(a => `<tr><td><b>${esc(a.nome)}</b><small>${a.comPin ? 'em uso' : 'esperando o PIN'}</small></td><td>${esc(a.quem || '—')}</td><td>${dataBR(isoDe(new Date(a.ultimo)))} às ${horaDe(a.ultimo)}</td><td class="acoes">${podeMexer() ? `<button class="btn-ver" data-acao="redeRemover" data-id="${a.id}">Tirar acesso</button>` : ''}</td></tr>`)) : '<p class="vazio">Nenhum celular autorizado ainda.</p>'}
      ${podeMexer() ? `<div class="botoes-tela" style="margin-top:12px"><button class="btn-pri" data-acao="redeQR">+ Colocar um celular</button> <button class="btn-sec" data-acao="redeTestar">Testar a rede</button> <button class="btn-sec" data-acao="redeDesligar">Desligar os celulares</button></div>` : ''}
      <details style="margin-top:12px;font-size:13px"><summary>O celular não abre a página?</summary><ol style="padding-left:18px;margin:8px 0 0">
        <li>Confira se o celular está no <b>mesmo Wi-Fi</b> deste computador. A rede de visitantes não serve.</li>
        <li>Desligue os <b>dados móveis</b> do celular: sem internet no Wi-Fi, ele troca sozinho para o 4G.</li>
        <li>Um segundo roteador precisa estar em <b>modo ponto de acesso (AP)</b>, senão ele cria outra rede.</li>
        <li>No roteador, reserve um <b>endereço fixo</b> para este computador, para o endereço acima não mudar.</li>
        <li>Teste também com um celular no Wi-Fi dos clientes: ele <b>não pode</b> conseguir abrir o endereço.</li></ol></details>
    </div>`;
  }
  function corpoQR() {
    const s = R.s, esperando = s.aparelhos.find(a => !a.autorizado);
    if (esperando) return `<p class="largo" style="margin:0"><b>${esc(esperando.nome)}</b> está pedindo para usar o sistema. É o celular de quem está aí com você?</p>
      <div class="campo largo"><label for="redeNome">Nome do celular</label><input id="redeNome" type="text" maxlength="40" value="${esc(esperando.nome)}"></div>
      <p class="largo" style="margin:0"><button type="button" class="btn-ver" data-acao="redeRemover" data-id="${esperando.id}">Não conheço este celular: recusar</button></p>`;
    return `<div class="largo rede-qr">${s.codigo ? `<div class="qr">${qrSVG(`${endereco()}/#${s.codigo}`)}</div>` : '<p>O código venceu. Feche e abra de novo.</p>'}
      <ol><li>Ligue o celular no <b>Wi-Fi do restaurante</b>.</li><li>Aponte a câmera para o código e abra o endereço.</li><li>Escreva o nome no celular. O pedido aparece aqui para autorizar.</li></ol>
      <p>Sem câmera: abra <b>${endereco()}</b> no navegador e digite o código <b class="codigo-rede">${esc(s.codigo)}</b>. Vale por 10 minutos.</p></div>`;
  }
  function desenharQR() {
    const esperando = R.s.aparelhos.find(a => !a.autorizado);
    const mostrar = esperando ? esperando.id : R.s.codigo;
    if (mostrar === R.perguntando) return; // a pessoa pode estar escrevendo o nome
    R.perguntando = mostrar;
    document.getElementById('janelaCorpo').innerHTML = corpoQR();
    document.getElementById('janelaOk').textContent = esperando ? 'Autorizar' : 'Pronto';
  }
  async function atualizar(completo = false) {
    R.s = await rede.situacao();
    if (R.qr && janela.open) desenharQR();
    if (completo && R.s.ligada) {
      [R.firewall, R.teste] = await Promise.all([rede.firewall(), rede.testar()]);
    }
    desenhar();
  }
  // Só troca o que mudou, e mantém as dicas abertas.
  function desenhar() {
    const el = document.getElementById('caixaRede'), html = caixaHTML();
    if (estado.pagina !== 'computador' || !el || (html === R.html && el.children.length)) return;
    const aberto = el.querySelector('details[open]');
    el.outerHTML = R.html = html;
    if (aberto) document.querySelector('#caixaRede details').open = true;
  }
  // Quem recebe os pedidos dos celulares é o caixa principal: numera 1, 2, 3, sem letra.
  function virarPrincipal() {
    if (ehCaixaPrincipal()) return;
    db.config.caixaPrincipal = idDoAparelho(); salvar();
  }
  const tentar = fazer => async el => { try { await fazer(el); } catch (e) { console.error(e); avisar('Não deu certo: ' + e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''), true); } };

  Object.assign(ACOES, {
    redeLigar: tentar(async () => {
      if (!podeMexer()) return;
      // Antes de abrir a rede: assim o Windows não faz a pergunta dele, que é fácil de responder errado.
      if (await rede.firewall() === 'bloqueado') { avisar('O Windows vai pedir permissão. Responda "Sim".'); await rede.liberarFirewall().catch(e => console.warn(e)); }
      R.s = await rede.ligar(true); R.firewall = null;
      virarPrincipal();
      await atualizar(true); avisar(R.s.erro || 'Pronto. Agora coloque o primeiro celular.', !!R.s.erro);
    }),
    redeDesligar: () => podeMexer() && confirmar('Desligar os celulares?', 'Os garçons deixam de lançar pelo celular até você ligar de novo. Os celulares autorizados continuam na lista.', 'Desligar', tentar(async () => { R.s = await rede.ligar(false); desenhar(); })),
    redeFirewall: tentar(async () => { avisar('O Windows vai pedir permissão. Responda "Sim".'); await rede.liberarFirewall(); await atualizar(true); avisar(R.firewall === 'bloqueado' ? 'Ainda está bloqueado. É preciso responder "Sim" à pergunta do Windows.' : 'Liberado.', R.firewall === 'bloqueado'); }),
    redeTestar: tentar(async () => { avisar('Testando...'); await atualizar(true); avisar(R.teste ? 'Este computador está respondendo. Agora abra o endereço no celular.' : 'Este computador não respondeu. Veja as dicas abaixo.', !R.teste); }),
    redeQR: tentar(async () => {
      if (!podeMexer()) return;
      R.s = await rede.novoCodigo();
      if (!R.s.endereco) { rede.esconderCodigo(); return avisar('Ligue este computador na rede do restaurante primeiro.', true); }
      R.qr = true; R.perguntando = null;
      janelaPersonalizada('Colocar um celular', '', 'Pronto', () => {
        const nome = document.getElementById('redeNome');
        if (!nome) return null;
        rede.autorizar(R.perguntando, nome.value).then(() => avisar('Celular autorizado. Agora a pessoa digita o PIN.'));
        return null;
      });
      desenharQR();
      const vence = setTimeout(atualizar, 10 * 60000 + 1000); // o código venceu: a janela diz
      janela.addEventListener('close', () => { clearTimeout(vence); R.qr = false; rede.esconderCodigo(); }, { once: true });
    }),
    redeAutorizar: tentar(async el => { if (podeMexer()) { await rede.autorizar(el.dataset.id, ''); avisar('Celular autorizado. Agora a pessoa digita o PIN.'); } }),
    redeRemover: el => {
      if (!podeMexer()) return;
      const a = R.s.aparelhos.find(x => x.id === el.dataset.id); if (!a) return;
      const tirar = tentar(async () => { await rede.remover(a.id); avisar(a.autorizado ? `${a.nome} não acessa mais.` : 'Recusado.'); });
      if (a.autorizado) confirmar(`Tirar o acesso de ${a.nome}?`, 'O celular para de funcionar no sistema na hora. Para voltar, precisa ser autorizado de novo.', 'Tirar acesso', tirar); else tirar();
    }
  });
  document.addEventListener('change', tentar(async e => { if (e.target.id === 'redeEndereco' && podeMexer()) { R.s = await rede.escolherEndereco(e.target.value); await atualizar(true); } }));
  const irParaAnterior = irPara;
  irPara = function (pagina) { const r = irParaAnterior(pagina); if (estado.pagina === 'computador') atualizar(true).catch(e => console.warn(e)); return r; };

  window.Rede = {
    get ligada() { return !!(R.s && R.s.ligada); },
    caixaHTML: () => (R.html = caixaHTML()) || '<div id="caixaRede"></div>',
    async iniciar() {
      rede.atender(atender);
      rede.aoMudar(async () => {
        const antes = R.s ? R.s.aparelhos.filter(a => !a.autorizado).length : 0;
        await atualizar();
        const agora = R.s.aparelhos.filter(a => !a.autorizado).length;
        if (agora > antes && !R.qr) avisar('Um celular pediu para usar o sistema. Veja em "Este computador".');
      });
      await rede.pronta(CHAVE);
      await atualizar();
      if (R.s.ligada && !db.config.caixaPrincipal) virarPrincipal();
      // O endereço pode mudar (outro Wi-Fi), e a equipe pode mudar em outro aparelho.
      setInterval(() => { if (R.s.ligada && estado.pagina === 'computador') atualizar(); }, 15000);
      setInterval(() => { if (R.s.ligada && navigator.onLine) Balcao.pessoasDoCelular(); }, 5 * 60000);
    }
  };
})();
