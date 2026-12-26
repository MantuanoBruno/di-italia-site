/* =====================================================================
   mesas.js  ·  Tela "Mesas" (#mesas) e tudo da conta da mesa
   ---------------------------------------------------------------------
   A conta da mesa é um pedido do tipo "Mesa" que continua recebendo itens até ser fechada. Por isso ela já
   entra no caixa, no faturamento e nos relatórios como qualquer outro pedido.

   Dentro do pedido, três listas SÓ CRESCEM (nada é apagado nem mudado depois):
     lancamentos  cada item enviado para o preparo: quem, quando e quanto
     baixas       unidades que saíram de um lançamento: estorno (com motivo) ou transferência
     historico    o que aconteceu com a conta, em texto
   "itens" (o que está sendo cobrado) é sempre calculado: lançamentos menos baixas.
   Vantagem: se dois computadores mexerem na mesma mesa ao mesmo tempo, basta somar as listas dos dois
   (juntarVersoes, usada pelo nuvem.js) e nenhum item se perde.
   Carregado depois do app.js.
   ===================================================================== */
const nomeDaMesa = p => `Mesa ${p.mesa}${p.clienteId ? ' · ' + nomeCliente(p.clienteId) : p.nomeAvulso ? ' · ' + p.nomeAvulso : ''}`;
(function () {
  /* ---------- 1. Contas ---------- */
  const agora = () => new Date().toISOString();
  const usa = () => Number(db.config.mesas) > 0 || abertas().length > 0;
  const abertas = () => db.pedidos.filter(p => ehMesa(p) && pedidoAberto(p)).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  // "05" e "5" são a mesma mesa; "5A" e "Varanda" também valem.
  const arrumarMesa = m => { const t = String(m ?? '').trim().replace(/^mesa\s*(?=\S)/i, '').replace(/\s+/g, ' '); return /^\d+$/.test(t) ? String(Number(t)) : t; };
  const semEspaco = m => normMesa(arrumarMesa(m)).replace(/\s/g, '');
  const mesma = (a, b) => semEspaco(a) === semEspaco(b);
  const contaDa = (mesa, excetoId = '') => abertas().find(p => p.id !== excetoId && mesma(p.mesa, mesa));
  function erroDaMesa(m) {
    if (!m) return 'Digite o número da mesa.';
    if (!/^[\p{L}\d]/u.test(m) || /^mesa$/i.test(m)) return 'Digite o número ou o nome da mesa.';
    if (m.length > 12) return 'O nome da mesa pode ter até 12 letras.';
    if (/^\d+$/.test(m) && (Number(m) < 1 || Number(m) > Number(db.config.mesas))) return `A mesa ${m} não existe: o salão tem ${num(db.config.mesas)} mesas. Para mudar, veja Configurações > Mesas.`;
    return '';
  }
  // Refaz os itens cobrados e o total a partir das listas.
  function recalcular(p) {
    p.itens = p.lancamentos.map(l => ({ ...l, qtd: arred(l.qtd - soma(p.baixas.filter(b => b.lancId === l.id), b => b.qtd)) })).filter(i => i.qtd > 0);
    return calcularTotais(p);
  }
  const anotar = (p, texto) => p.historico.push({ id: novoId(), em: agora(), por: quemEstaUsando(), texto });
  // Dados simples, em grupos. Cada grupo conta quantas vezes mudou ("000003|hora"): se dois computadores mudarem a
  // mesma conta, vale o lado que mudou mais vezes. Não depende de os relógios estarem iguais (a hora só desempata).
  const GRUPOS = { mesa: ['mesa'], pessoas: ['pessoas'], cliente: ['clienteId', 'nomeAvulso'], servico: ['semServico'], conta: ['contaEm', 'contaTotal'], ajuste: ['desconto', 'motivoAjuste'] };
  function marcar(p, grupo) { const n = parseInt((p.versoes || {})[grupo], 10) || 0; p.versoes = { ...p.versoes, [grupo]: `${String(n + 1).padStart(6, '0')}|${agora()}` }; }
  function mudar(p, dados) {
    Object.entries(GRUPOS).forEach(([g, campos]) => { if (campos.some(c => c in dados && dados[c] !== p[c])) marcar(p, g); });
    Object.assign(p, dados); recalcular(p);
  }
  // A conta foi impressa e continua com o mesmo valor. Lançou ou tirou algo depois: precisa imprimir de novo.
  const pediuConta = p => !!p.contaEm && p.contaTotal === p.total;
  // Cozinha e entregador podem abrir uma conta pela busca (Ctrl K), mas só para ver.
  const podeMexer = () => !window.paginaPermitida || paginaPermitida('mesas');
  function abrirConta(mesa, dados = {}) {
    const em = agora();
    const p = { id: novoId(), ...novaNumeracao(), tipo: 'Mesa', mesa, pessoas: 1, canal: 'Salão', data: hoje(), criadoEm: em, versoes: {}, status: 'Em preparo', horarios: { 'Em preparo': em },
      lancadoPor: quemEstaUsando(), clienteId: '', nomeAvulso: '', telefoneAvulso: '', endereco: null, obs: '', prometidoPara: '', agendadoPara: '', entregadorId: '', valorEntregador: 0, acertoId: '',
      taxaEntrega: 0, taxaServicoPct: Number(db.config.taxaServicoPct) || 0, semServico: false, desconto: 0, acrescimo: 0, motivoAjuste: '', cupomCodigo: '', descontoCupom: 0, cashbackUsado: 0, caixinha: 0, acrescimoForma: 0, acrescimoPct: 0,
      contaEm: '', contaTotal: 0, pagamentos: [], trocoPara: 0, vendaIds: [], motivoCancelamento: '', itens: [], lancamentos: [], baixas: [], historico: [], ...dados };
    db.pedidos.push(p);
    return p;
  }
  const estornosDe = p => p.baixas.filter(b => b.tipo === 'estorno').map(b => ({ ...b, item: p.lancamentos.find(l => l.id === b.lancId) || { nome: 'Item', preco: 0 } }));
  // Na conta impressa, o mesmo prato pedido três vezes sai numa linha só.
  function itensAgrupados(p) {
    const o = new Map();
    p.itens.forEach(i => { const k = JSON.stringify([i.nome, i.preco, i.obs || '', detalheItemLinhas(i)]); if (o.has(k)) o.get(k).qtd += i.qtd; else o.set(k, { ...i }); });
    return [...o.values()];
  }
  const buscarConta = id => { const p = buscarPor('pedidos', id); return p && ehMesa(p) ? p : null; };
  const contaAberta = id => { const p = buscarConta(id); return p && pedidoAberto(p) ? p : null; };
  const FECHADA = 'Esta conta já foi fechada ou mudou em outro computador. Confira a mesa.';

  /* ---------- 2. Lançar itens ---------- */
  function rascunhoDaMesa(mesa = '', conta = null) {
    const r = novoRascunho('Mesa');
    // "antes": como a conta estava ao abrir. Só o que a pessoa trocar aqui é gravado nela.
    return Object.assign(r, { mesa, antes: conta && { pessoas: conta.pessoas, clienteId: conta.clienteId, nomeAvulso: conta.nomeAvulso }, pessoas: conta ? conta.pessoas : '', contaId: conta ? conta.id : '', clienteId: conta ? conta.clienteId : '', nomeAvulso: conta ? conta.nomeAvulso : '' });
  }
  // Grava os itens na conta (abre uma, se a mesa está livre). Usado pelas telas e pelo celular do garçom (rede.js).
  // "ids" = ids já escolhidos para os lançamentos. Devolve { erro } ou { p, novos, nova, obs, por }.
  function gravar(r, ids = []) {
    if (precisaAbrirCaixa()) return { erro: MSG_CAIXA_FECHADO };
    const mesa = arrumarMesa(r.mesa), pessoas = Number(r.pessoas) || 1;
    let p = r.contaId ? contaAberta(r.contaId) : contaDa(mesa);
    if (r.contaId && !p) { r.contaId = ''; return { erro: `A conta da mesa ${mesa} foi fechada enquanto você lançava. Confirme de novo para abrir outra conta.`, fechada: true }; }
    const erro = p ? '' : erroDaMesa(mesa);
    if (erro) return { erro };
    if (!Number.isInteger(pessoas) || pessoas < 1 || pessoas > 200) return { erro: 'O número de pessoas vai de 1 a 200.' };
    if (!r.itens.length) return { erro: 'Coloque pelo menos um item.' };
    if (r.itens.some(i => !(Number(i.qtd) > 0))) return { erro: 'Há item com quantidade inválida.' };
    const nova = !p, em = agora(), por = quemEstaUsando(), obs = String(r.obs || '').trim();
    if (nova) p = abrirConta(mesa, { pessoas });
    const novos = r.itens.map((i, n) => ({ ...i, id: ids[n] || novoId(), obs: String(i.obs || '').trim(), em, por }));
    p.lancamentos.push(...novos);
    if (obs) anotar(p, `Recado para o preparo: ${obs}`);
    const antes = (r.contaId && r.antes) || { pessoas: 0, clienteId: '', nomeAvulso: '' }, clienteId = r.clienteId || '', nomeAvulso = clienteId ? '' : String(r.nomeAvulso || '').trim();
    mudar(p, { ...(clienteId !== antes.clienteId || nomeAvulso !== antes.nomeAvulso ? { clienteId, nomeAvulso } : {}), ...(Number(r.pessoas) && pessoas !== antes.pessoas ? { pessoas } : {}) });
    salvar();
    return { p, novos, nova, obs, por };
  }
  // Chamado pelo confirmarRascunho() do app.js. Devolve um texto de erro, ou null quando deu certo.
  function lancar(r) {
    const { erro, p, novos, nova, obs, por } = gravar(r);
    if (erro) return erro;
    if (db.config.imprimirAoConfirmar) setTimeout(() => imprimir(comandasPreparo({ ...p, itens: novos, obs, quem: por })), 50);
    estado.rascunho = novoRascunho('Balcão');
    estado.selecionado = { tipo: 'pedidos', id: p.id };
    if (estado.pagina === 'rapido') { Rapido.confirmado(p); irPara('rapido'); } else irPara('mesas');
    avisar(`Mesa ${p.mesa}: ${num(qtdItens({ itens: novos }))} item(ns) lançado(s)${nova ? ', conta aberta' : ''}. Total ${brl(p.total)}.`);
    return null;
  }
  function notaDaConta(r) {
    const conta = r.contaId ? contaAberta(r.contaId) : r.mesa && contaDa(r.mesa);
    return conta ? `<p class="nota">A conta já está aberta: ${num(qtdItens(conta))} item(ns), ${brl(conta.total)}. Os itens abaixo entram nela.</p>` : '';
  }
  // O carrinho do Novo pedido, quando o tipo é Mesa: sem pagamento, que só acontece ao fechar a conta.
  function carrinho(r) {
    calcularTotais(r);
    const campo = (rotulo, html, cls = '') => `<div class="campo ${cls}"><label>${rotulo}</label>${html}</div>`;
    const inp = (k, tipo = 'text', extra = '') => `<input type="${tipo}" data-rasc="${k}" value="${esc(r[k] ?? '')}" ${extra}>`;
    const conta = r.contaId && contaAberta(r.contaId);
    return `<div class="detalhes-topo"><h2>${conta ? 'Mesa ' + esc(conta.mesa) : 'Mesa'}</h2>${r.itens.length ? '<button class="link" data-acao="limparPedido">limpar</button>' : ''}</div>
      ${r.contaId ? '' : `<div class="abas abas-tipo">${abasTipoPedido(r)}</div>`}
      <div class="carrinho">
        <div class="grade-2">
          ${r.contaId ? '' : campo('Mesa <span class="obrig">*</span>', inp('mesa', 'text', 'maxlength="12" autocomplete="off" placeholder="Ex.: 5"'))}
          ${campo('Pessoas', inp('pessoas', 'number', 'min="1" step="1" placeholder="1"'))}
        </div>
        <div id="mesaNota">${notaDaConta(r)}</div>
        ${clienteDoCarrinhoHTML(r, campo, (k, tipo, extra) => inp(k, tipo, extra)).replace('opcional: escolha um cadastrado para histórico e cashback', 'opcional').replace('Nome que veio no app', 'Ex.: Marcela')}
        <h3>Itens novos</h3>
        <div class="lista-mini">${r.itens.map((i, n) => `<div class="item-carrinho">
          <div class="linha1"><b>${esc(i.nome)}${detalheItemHTML(i)}</b><span class="val">${brl(i.preco * i.qtd)}</span></div>
          <div class="linha2"><span class="qtd"><button class="btn-bola verde" data-acao="qtdItem" data-i="${n}" data-valor="-1" aria-label="Diminuir">−</button><span>${num(i.qtd)}</span><button class="btn-bola" data-acao="qtdItem" data-i="${n}" data-valor="1" aria-label="Aumentar">+</button></span>
          <input type="text" placeholder="Observação (ex.: sem cebola)" data-rasc-item="obs" data-i="${n}" value="${esc(i.obs)}" aria-label="Observação do item"></div></div>`).join('') || '<p class="vazio" style="padding:14px">Clique nos pratos ao lado para adicionar.</p>'}</div>
        ${campo('Recado para o preparo', `<textarea data-rasc="obs" rows="2" placeholder="Ex.: trazer as entradas primeiro">${esc(r.obs)}</textarea>`)}
        <div class="resumo-linhas" id="carrinhoTotais">${totaisCarrinhoHTML(r)}</div>
        <label class="check-linha"><input type="checkbox" data-config-check="imprimirAoConfirmar" ${db.config.imprimirAoConfirmar ? 'checked' : ''}> Imprimir a comanda de preparo ao lançar</label>
        <button class="btn-pri" data-acao="confirmarPedido">Lançar na mesa</button>
      </div>`;
  }

  /* ---------- 3. Transferir, juntar e estornar ---------- */
  // Passa unidades de uma conta para outra. partes = [{ id do lançamento, qtd }].
  function passarItens(p, destino, partes) {
    partes.forEach(({ id, qtd }) => {
      const l = p.lancamentos.find(x => x.id === id);
      const baixa = { id: novoId(), lancId: id, qtd, tipo: 'saida', para: destino.id, em: agora(), por: quemEstaUsando() };
      p.baixas.push(baixa);
      destino.lancamentos.push({ ...l, id: novoId(), qtd, deMesa: p.mesa, deConta: p.id, deLanc: id, deBaixa: baixa.id });
    });
    recalcular(p); recalcular(destino);
  }
  // A conta ficou sem nada porque tudo foi para outra: encerra, sem contar como cancelamento.
  function encerrarJuntada(p, destino) {
    mudarEtapa(p, 'Cancelado');
    Object.assign(p, { juntadaEm: destino.id, motivoCancelamento: `Juntada na mesa ${destino.mesa}` });
  }
  const textoItens = (p, partes) => partes.map(x => `${num(x.qtd)}x ${p.lancamentos.find(l => l.id === x.id).nome}`).join(', ');
  function transferir(p, partes, mesa) {
    if (!partes.length) return 'Escolha quantas unidades de cada item vão para a outra mesa.';
    for (const x of partes) {
      const i = p.itens.find(y => y.id === x.id);
      if (!i || !(x.qtd > 0) || x.qtd > i.qtd) return `Confira a quantidade${i ? ` de ${i.nome} (há ${num(i.qtd)})` : ': a conta mudou'}.`;
      if (!Number.isInteger(x.qtd) && x.qtd !== i.qtd) return `Digite um número inteiro de ${i.nome}.`;
    }
    mesa = arrumarMesa(mesa);
    if (mesma(mesa, p.mesa)) return 'A mesa de destino é a mesma.';
    let destino = contaDa(mesa, p.id);
    const erro = destino ? '' : erroDaMesa(mesa);
    if (erro) return erro;
    if (!destino) destino = abrirConta(mesa, { semServico: p.semServico, taxaServicoPct: p.taxaServicoPct });
    const texto = textoItens(p, partes);
    passarItens(p, destino, partes);
    anotar(p, `Foi para a mesa ${destino.mesa}: ${texto}`); anotar(destino, `Veio da mesa ${p.mesa}: ${texto}`);
    if (!p.itens.length) encerrarJuntada(p, destino);
    estado.selecionado = { tipo: 'pedidos', id: p.itens.length ? p.id : destino.id };
    salvar(); renderizar(); avisar(`Transferido para a mesa ${destino.mesa}: ${texto}.`);
  }
  // Mesa livre: a conta só muda de lugar. Mesa ocupada: as duas viram uma.
  function trocarMesa(p, mesa) {
    mesa = arrumarMesa(mesa);
    const destino = contaDa(mesa, p.id);
    if (!destino && mesma(mesa, p.mesa)) return 'A conta já está nessa mesa.'; // duas contas na mesma mesa: junta
    const erro = destino ? '' : erroDaMesa(mesa);
    if (erro) return erro;
    const antes = p.mesa;
    let recado = '';
    if (!destino) { mudar(p, { mesa }); anotar(p, `Mudou da mesa ${antes} para a ${mesa}`); }
    else {
      passarItens(p, destino, p.itens.map(i => ({ id: i.id, qtd: i.qtd })));
      mudar(destino, { pessoas: Math.min(200, destino.pessoas + p.pessoas), ...(!destino.clienteId && !destino.nomeAvulso ? { clienteId: p.clienteId, nomeAvulso: p.nomeAvulso } : {}), ...(Number(p.desconto) ? { desconto: arred(Number(destino.desconto || 0) + Number(p.desconto)), motivoAjuste: [destino.motivoAjuste, p.motivoAjuste].filter(Boolean).join(' + ') } : {}) });
      if (!!p.semServico !== !!destino.semServico) { recado = ` Atenção: a taxa de serviço ficou ${destino.semServico ? 'recusada' : 'cobrada'}, como na mesa ${destino.mesa}.`; anotar(destino, `A taxa de serviço tinha sido ${p.semServico ? 'recusada' : 'cobrada'} na mesa ${antes}`); }
      anotar(destino, `Juntou a conta da mesa ${antes} (nº ${numeroDe(p)})`); anotar(p, `Juntada na mesa ${destino.mesa} (nº ${numeroDe(destino)})`);
      encerrarJuntada(p, destino);
    }
    estado.selecionado = { tipo: 'pedidos', id: (destino || p).id };
    salvar(); renderizar(); avisar(destino ? `Mesa ${antes} juntada com a ${destino.mesa}. Total ${brl(destino.total)}.${recado}` : `A conta da mesa ${antes} agora está na mesa ${mesa}.`);
  }
  // O preparo fica sabendo do que não é mais para fazer, no mesmo papel e na mesma impressora do pedido.
  const papelCancelar = (p, itens, motivo) => comandasPreparo({ ...p, itens, obs: motivo, avisoComanda: '*** CANCELAR ***', quem: quemEstaUsando() });
  function avisarPreparo(p, itens, motivo) {
    if (db.config.imprimirAoConfirmar && itens.length) { const papeis = papelCancelar(p, itens, motivo); setTimeout(() => imprimir(papeis), 50); }
  }
  // Só grava. Devolve { erro } ou { item } (o que saiu, já com a quantidade).
  function gravarEstorno(p, id, qtd, motivo, autorizou, idBaixa = novoId()) {
    const i = p.itens.find(x => x.id === id);
    if (!i) return { erro: 'Este item já saiu da conta.' };
    if (!(qtd > 0) || qtd > i.qtd) return { erro: `Digite de 1 a ${num(i.qtd)}.` };
    p.baixas.push({ id: idBaixa, lancId: id, qtd, tipo: 'estorno', motivo, em: agora(), por: quemEstaUsando(), autorizou });
    recalcular(p);
    salvar();
    return { item: { ...i, qtd } };
  }
  function estornar(p, id, qtd, motivo, autorizou) {
    const { erro, item: i } = gravarEstorno(p, id, qtd, motivo, autorizou);
    if (erro) return erro;
    avisarPreparo(p, [i], motivo + (i.deMesa ? ` (pedido na mesa ${i.deMesa})` : ''));
    renderizar(); avisar(`Estornado: ${num(qtd)}x ${i.nome}. Total da mesa ${p.mesa}: ${brl(p.total)}.`);
  }
  // Chamado quando a conta é impressa: a mesa muda de cor no mapa.
  function contaPedida(p) { if (pedidoAberto(p) && !pediuConta(p)) { mudar(p, { contaEm: agora(), contaTotal: p.total }); salvar(); setTimeout(window.pedidoDoCelular ? Nuvem.redesenhar : renderizar, 0); } }

  /* ---------- 4. Fechar e reabrir a conta ---------- */
  let F = null; // o fechamento aberto na janela: { id, linhas: [{ forma, valor }], recebido, desconto, motivo, semServico, visto }
  // A conta como ficaria com o que está digitado (sem mexer na de verdade).
  function simular(fc) {
    const p = calcularTotais({ ...buscarConta(fc.id), desconto: arred(Number(fc.desconto) || 0), semServico: fc.semServico, acrescimoForma: 0 });
    const pct = fc.linhas.length === 1 ? acrescimoDaForma(fc.linhas[0].forma) : 0; // mesma regra dos outros pedidos
    if (pct) { p.acrescimoForma = arred(p.total * pct / 100); p.acrescimoPct = pct; calcularTotais(p); }
    return p;
  }
  // Uma linha em branco recebe o que falta. Devolve { erro } ou { pagamentos, dinheiro, troco }.
  function acertarPagamentos(fc, total) {
    fc = { ...fc, linhas: fc.linhas.map(l => ({ ...l, valor: l.valor === '' ? '' : arred(Number(l.valor)) })) }; // centavos inteiros antes de somar
    const vazias = fc.linhas.filter(l => l.valor === ''), pago = arred(soma(fc.linhas, l => Number(l.valor) || 0)), falta = arred(total - pago);
    if (fc.linhas.some(l => l.valor !== '' && !(Number(l.valor) > 0))) return { erro: 'Há um valor de pagamento inválido.' };
    if (!total) return { pagamentos: [], dinheiro: 0, troco: 0 };
    if (vazias.length > 1) return { erro: 'Só uma forma de pagamento pode ficar sem valor (ela recebe o resto).' };
    if (vazias.length ? falta <= 0 : falta) return { erro: falta < 0 || !falta ? (falta ? `Os pagamentos passam ${brl(-falta)} do total.` : 'Os outros pagamentos já cobrem a conta: tire a forma sem valor.') : `Faltam ${brl(falta)}.` };
    const pagamentos = fc.linhas.map(l => ({ forma: l.forma, valor: l.valor === '' ? falta : arred(Number(l.valor)) })), dinheiro = arred(somaDinheiro(pagamentos)), recebido = Number(fc.recebido) || 0;
    if (dinheiro && fc.recebido !== '' && recebido < dinheiro) return { erro: `O dinheiro recebido (${brl(recebido)}) é menor que ${brl(dinheiro)}.` };
    return { pagamentos, dinheiro, troco: dinheiro && recebido ? arred(recebido - dinheiro) : 0 };
  }
  const linha = (a, b, cls = '') => `<div class="${cls}"><span>${a}</span><span>${b}</span></div>`;
  const linhasDeTotal = p => linha(`Itens (${num(qtdItens(p))})`, brl(p.subtotal)) + (Number(p.desconto) ? linha(`Desconto${p.motivoAjuste ? ` <small>(${esc(p.motivoAjuste)})</small>` : ''}`, '− ' + brl(p.desconto)) : '') +
    (Number(p.taxaServico) ? linha(`Taxa de serviço (${num(p.taxaServicoPct)}%)`, brl(p.taxaServico)) : p.semServico && p.taxaServicoPct ? linha('Taxa de serviço', 'recusada') : '') +
    (Number(p.acrescimoForma) ? linha('Acréscimo da forma de pagamento', brl(p.acrescimoForma)) : '') + linha('Total', brl(p.total), 'total') + (p.pessoas > 1 ? linha(`Por pessoa (${p.pessoas})`, brl(p.total / p.pessoas)) : '');
  function totaisFechamento() {
    const p = simular(F), a = acertarPagamentos(F, p.total);
    return linhasDeTotal(p) + (a.erro ? `<p class="erro-pagamento">${esc(a.erro)}</p>` : a.pagamentos.length > 1 ? a.pagamentos.map(x => linha(esc(x.forma), brl(x.valor))).join('') : '') + (a.troco ? linha('Troco', brl(a.troco), 'total') : '');
  }
  function corpoFechamento(comPin = false) {
    const p = buscarConta(F.id), formas = formasDoTipo('Mesa'), temDinheiro = F.linhas.some(l => ehDinheiro(l.forma));
    return `<div id="fecharMesa" class="largo">
      ${F.linhas.map((l, n) => `<div class="linha-pagamento">
        <select data-fc="forma" data-n="${n}" aria-label="Forma de pagamento ${n + 1}">${formas.map(x => `<option ${x === l.forma ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <input data-fc="valor" data-n="${n}" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(l.valor)}" placeholder="${F.linhas.length > 1 ? 'o resto' : 'tudo'}" aria-label="Valor ${n + 1}">
        ${F.linhas.length > 1 ? `<button type="button" class="btn-icone" data-acao="mesaPagTirar" data-n="${n}" aria-label="Tirar esta forma">✕</button>` : ''}</div>`).join('')}
      <p style="margin:2px 0 12px;display:flex;gap:14px;flex-wrap:wrap"><button type="button" class="link-novo" data-acao="mesaPagMais">+ Outra forma de pagamento</button>${p.pessoas > 1 ? `<button type="button" class="link-novo" data-acao="mesaPagDividir">Dividir igual entre ${p.pessoas} pessoas</button>` : ''}</p>
      <div class="grade-2">
        ${temDinheiro ? `<div class="campo largo"><label for="fcRecebido">Dinheiro recebido (para calcular o troco)</label><input id="fcRecebido" data-fc="recebido" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(F.recebido)}" placeholder="Valor certo"></div>` : ''}
        <div class="campo"><label for="fcDesconto">Desconto (R$)</label><input id="fcDesconto" data-fc="desconto" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(F.desconto)}" placeholder="0,00"></div>
        <div class="campo"><label for="fcMotivo">Motivo do desconto</label><input id="fcMotivo" data-fc="motivo" type="text" maxlength="80" value="${esc(F.motivo)}"></div>
      </div>
      ${p.taxaServicoPct ? `<label class="check-linha"><input type="checkbox" data-fc="servico" ${F.semServico ? '' : 'checked'}> Cobrar a taxa de serviço de ${num(p.taxaServicoPct)}% (desmarque se o cliente recusar)</label>` : ''}
      ${comPin ? campoPinHTML() : ''}
      <div class="resumo-linhas" id="fcTotais">${totaisFechamento()}</div></div>`;
  }
  // Refaz a janela sem perder o lugar do cursor (quem usa só o teclado).
  function redesenharFechamento(comPin = !!document.getElementById('pinGerente')) {
    const { fc, n, acao } = document.activeElement.dataset || {}, pin = (document.getElementById('pinGerente') || {}).value || '';
    document.getElementById('janelaCorpo').innerHTML = corpoFechamento(comPin);
    if (pin) document.getElementById('pinGerente').value = pin;
    const el = (fc && janela.querySelector(`[data-fc="${fc}"]${n ? `[data-n="${n}"]` : ''}`)) || (acao && janela.querySelector(`.janela-corpo [data-acao="${acao}"]`)) || janela.querySelector('[data-fc="valor"]');
    el.focus();
  }
  // Cada pessoa paga uma parte igual; os centavos que sobram ficam na última. Refeito quando o total muda.
  function dividirIgual() {
    const n = F.dividido, forma = F.linhas[0].forma, total = simular({ ...F, linhas: [{ forma }, { forma }] }).total, parte = Math.floor(Math.round(total * 100) / n) / 100;
    F.linhas = Array.from({ length: n }, (_, i) => ({ forma: (F.linhas.length === n ? F.linhas[i] : F.linhas[0]).forma, valor: i < n - 1 ? String(parte) : '' }));
  }
  function conferirFechamento(fc) {
    const desconto = Number(fc.desconto) || 0, s = simular(fc);
    if (desconto < 0 || desconto > s.subtotal) return 'O desconto não pode ser maior que os itens.';
    if (desconto && !fc.motivo.trim()) return 'Escreva o motivo do desconto.';
    return acertarPagamentos(fc, s.total).erro || '';
  }
  // Recebe e fecha. Usado pela janela e pelo Caixa rápido. Devolve um texto de erro, ou nada.
  // "autorizado": a senha do gerente para o desconto já foi conferida.
  function receber(fc, autorizado = false) {
    const p = contaAberta(fc.id);
    if (!p) return FECHADA;
    const erro = antesDeAvancar(p, 'Finalizado') || conferirFechamento(fc);
    if (erro) return erro;
    const s = simular(fc), a = acertarPagamentos(fc, s.total), desconto = arred(Number(fc.desconto) || 0);
    if (descontoPedePin(s) && !autorizado) return 'O desconto desta conta precisa da senha do gerente. Feche por "Dividir, dar desconto...".';
    if (fc.semServico && !p.semServico) anotar(p, 'Taxa de serviço recusada pelo cliente');
    mudar(p, { desconto, motivoAjuste: desconto ? fc.motivo.trim() : '', semServico: fc.semServico, acrescimoForma: s.acrescimoForma, acrescimoPct: s.acrescimoPct || 0, pagamentos: a.pagamentos, trocoPara: a.troco ? Number(fc.recebido) : 0 });
    anotar(p, `Conta fechada: ${brl(p.total)}${a.pagamentos.length ? ' em ' + formasDoPedido(p) : ''}`);
    p.fechamentoId = p.historico.at(-1).id;
    mudarEtapa(p, 'Finalizado');
    estado.selecionado = { tipo: 'pedidos', id: p.id };
    salvar(); renderizar(); avisar(`Mesa ${p.mesa} fechada: ${brl(p.total)}.${a.troco ? ` Troco: ${brl(a.troco)}.` : ''}`);
  }
  // O fechamento mais comum: tudo numa forma só.
  const fechamentoSimples = (p, forma, recebido = '') => ({ id: p.id, linhas: [{ forma, valor: '' }], recebido, desconto: p.desconto || '', motivo: p.motivoAjuste || '', semServico: p.semServico });
  function fechar(p) {
    const erro = antesDeAvancar(p, 'Finalizado');
    if (erro) { avisar(erro, true); if (precisaAbrirCaixa()) ACOES.abrirCaixa(); return; }
    if (!p.itens.length) return avisar('A conta não tem itens. Use "Liberar a mesa".', true);
    F = { ...fechamentoSimples(p, formasDoTipo('Mesa')[0]), visto: p.total };
    janelaPersonalizada(`Fechar a conta da mesa ${p.mesa}`, corpoFechamento(), 'Receber e fechar', () => {
      const atual = contaAberta(F.id);
      if (!atual) return FECHADA;
      if (F.visto !== atual.total) { F.visto = atual.total; if (F.dividido) dividirIgual(); redesenharFechamento(); return `A conta mudou enquanto esta janela estava aberta: agora são ${brl(simular(F).total)}. Confira e confirme de novo.`; }
      const s = simular(F), erroDaConta = conferirFechamento(F);
      if (erroDaConta) return erroDaConta;
      if (descontoPedePin(s)) { // sempre: a conta pode ter diminuído depois da última autorização
        if (!document.getElementById('pinGerente')) { redesenharFechamento(true); document.getElementById('pinGerente').focus(); return 'Este desconto precisa da senha do gerente.'; }
        const e = checarPin(); if (e) return e;
      }
      return receber(F, true) || null;
    });
    janela.querySelector('[data-fc="valor"]').focus();
  }
  function reabrir(p) {
    if (p.juntadaEm) return avisar('Esta conta foi juntada em outra mesa. Transfira os itens de volta pela outra conta.', true);
    if (loginSemCaixa() && p.status === 'Finalizado') return avisar('Seu acesso não mexe em pagamentos. Peça para quem está no caixa reabrir a conta.', true);
    const outra = contaDa(p.mesa, p.id);
    if (outra) return avisar(`A mesa ${p.mesa} já tem outra conta aberta (nº ${numeroDe(outra)}). Feche ou mude de mesa essa conta antes.`, true);
    const erro = (podeMexer() ? '' : 'Seu acesso não mexe nas mesas.') || erroAoDesfazer(p) || (p.status === 'Finalizado' && pedidoEmCaixaFechado(p) ? 'O caixa em que esta conta foi recebida já foi fechado. Reabra esse caixa antes.' : '');
    if (erro) return avisar(erro, true);
    janelaPersonalizada(`Reabrir a conta da mesa ${p.mesa}?`, `<p class="largo" style="margin:0">${p.status === 'Finalizado' ? `O recebimento de ${brl(p.total)} sai do Faturamento e a` : 'A'} mesa volta a aceitar itens.</p>${pedePin('cancelar') ? campoPinHTML() : ''}`, 'Reabrir', () => {
      const e = checarPin(); if (e) return e;
      p = buscarConta(p.id); // pode ter mudado enquanto a janela estava aberta
      if (!p || pedidoAberto(p) || erroAoDesfazer(p) || contaDa(p.mesa, p.id)) return FECHADA;
      mudarEtapa(p, 'Em preparo');
      mudar(p, { pagamentos: [], trocoPara: 0, acrescimoForma: 0, acrescimoPct: 0, contaEm: '', contaTotal: 0 });
      anotar(p, 'Conta reaberta');
      salvar(); renderizar(); avisar(`Conta da mesa ${p.mesa} reaberta.`); return null;
    });
  }

  /* ---------- 5. Juntar o que dois computadores fizeram na mesma mesa ---------- */
  const DA_SITUACAO = ['status', 'data', 'horarios', 'pagamentos', 'trocoPara', 'vendaIds', 'caixaId', 'fechamentoId', 'motivoCancelamento', 'detalheCancelamento', 'cashbackGanho', 'cashbackVence', 'acrescimoForma', 'acrescimoPct', 'juntadaEm'];
  const unir = (a = [], b = []) => [...new Map([...a, ...b].map(x => [x.id, x])).values()].sort((x, y) => String(x.em).localeCompare(String(y.em)) || x.id.localeCompare(y.id));
  const versao = (p, g) => String((p.versoes || {})[g] || '');
  // Recebeu o dinheiro sem que o outro lado soubesse?
  const recebeuSozinho = (p, outro) => p.status === 'Finalizado' && !outro.historico.some(h => h.id === p.fechamentoId);
  function situacaoQueVale(a, b) {
    const ra = recebeuSozinho(a, b), rb = recebeuSozinho(b, a);
    if (ra !== rb) return ra ? a : b; // dinheiro recebido vale mais que conta aberta ou cancelada
    if (ra) return a.total !== b.total ? (a.total > b.total ? a : b) : a.fechamentoId > b.fechamentoId ? a : b;
    return versao(a, 'situacao') > versao(b, 'situacao') ? a : b;
  }
  // Os dois lados fazem a mesma conta e chegam ao mesmo resultado. Devolve { conta, sobra, avisos }.
  // sobra = conta nova, com os itens que o lado que fechou a mesa não conhecia.
  function juntarVersoes(local, remota) {
    [local, remota] = [structuredClone(local), structuredClone(remota)];
    const vale = situacaoQueVale(local, remota), outra = vale === local ? remota : local, avisos = [];
    const conta = { ...vale, versoes: {}, historico: unir(local.historico, remota.historico) };
    [...Object.keys(GRUPOS), 'situacao'].forEach(g => { conta.versoes[g] = versao(local, g) > versao(remota, g) ? versao(local, g) : versao(remota, g); });
    if (pedidoAberto(vale)) {
      Object.entries(GRUPOS).forEach(([g, campos]) => { const lado = versao(local, g) > versao(remota, g) ? local : remota; campos.forEach(c => { conta[c] = lado[c]; }); });
      Object.assign(conta, { lancamentos: unir(local.lancamentos, remota.lancamentos), baixas: unir(local.baixas, remota.baixas) });
      return { conta: recalcular(conta), sobra: null, avisos };
    }
    const notar = (id, em, texto) => { if (!conta.historico.some(h => h.id === id)) { conta.historico.push({ id, em, por: '', texto }); avisos.push(`Mesa ${conta.mesa}: ${texto}`); } };
    const pagouDuas = vale.status === 'Finalizado' && recebeuSozinho(outra, vale);
    if (pagouDuas) notar('dup-' + outra.fechamentoId, outra.horarios.Finalizado, `esta conta também foi recebida em outro computador (${brl(outra.total)} em ${formasDoPedido(outra)}). Ficou só o recebimento de ${brl(vale.total)} em ${formasDoPedido(vale)}: confira o caixa.`);
    const conhecidos = new Set(vale.lancamentos.map(l => l.id)), baixasDaqui = new Set(vale.baixas.map(b => b.id));
    if (vale.status === 'Finalizado') outra.baixas.filter(b => b.tipo === 'estorno' && conhecidos.has(b.lancId) && !baixasDaqui.has(b.id))
      .forEach(b => notar('dup-' + b.id, b.em, `${num(b.qtd)}x ${vale.lancamentos.find(l => l.id === b.lancId).nome} foi estornado em outro computador, mas a conta já tinha sido recebida com ele.`));
    conta.historico = unir(conta.historico);
    const lancamentos = pedidoAberto(outra) || pagouDuas ? outra.lancamentos.filter(l => !conhecidos.has(l.id)) : [];
    if (!lancamentos.length) return { conta, sobra: null, avisos };
    const ids = new Set(lancamentos.map(l => l.id)), em = lancamentos[0].em;
    const sobra = { ...outra, id: `${outra.id}-${lancamentos[0].id}`, lancamentos, baixas: outra.baixas.filter(b => ids.has(b.lancId)), criadoEm: em, status: 'Em preparo', horarios: { 'Em preparo': em }, versoes: {}, fechamentoId: '', caixaId: '', contaEm: '', contaTotal: 0,
      pagamentos: [], trocoPara: 0, vendaIds: [], desconto: 0, motivoAjuste: '', acrescimoForma: 0, acrescimoPct: 0, cashbackGanho: 0, cashbackVence: '',
      historico: [{ id: 'h-' + lancamentos[0].id, em, por: '', texto: `Itens lançados enquanto a conta nº ${numeroDe(vale)} era fechada em outro computador` }] };
    recalcular(sobra);
    return { conta, sobra: sobra.itens.length ? sobra : null, avisos };
  }
  // O mesmo item em duas contas: a mesa de origem foi paga com ele, ou os dois computadores o levaram para mesas
  // diferentes. Sai da conta de destino (com o motivo escrito); se ela já foi paga, fica o aviso no histórico.
  function tirarRepetidos() {
    db.pedidos.filter(ehMesa).forEach(d => d.lancamentos.filter(l => l.deBaixa).forEach(l => {
      const o = buscarConta(l.deConta), original = o && o.lancamentos.find(x => x.id === l.deLanc), id = 'dup-' + l.id;
      if (!original || d.baixas.some(b => b.id === id) || d.historico.some(h => h.id === id)) return;
      const minha = o.baixas.find(b => b.id === l.deBaixa);
      let demais = 0;
      if (!minha) demais = o.status === 'Finalizado' ? l.qtd : 0;
      else {
        let resta = original.qtd;
        for (const b of o.baixas.filter(x => x.lancId === original.id).sort((x, y) => (y.tipo === 'estorno') - (x.tipo === 'estorno') || String(x.em).localeCompare(String(y.em)) || x.id.localeCompare(y.id))) {
          if (b === minha) { demais = arred(b.qtd - Math.min(b.qtd, Math.max(0, resta))); break; }
          resta -= b.qtd;
        }
      }
      if (!(demais > 0)) return;
      const motivo = minha ? `Também saiu da mesa ${o.mesa} em outro computador` : `Já cobrado na mesa ${o.mesa} (conta nº ${numeroDe(o)})`, vivo = d.itens.find(i => i.id === l.id);
      if (pedidoAberto(d) && vivo) { d.baixas.push({ id, lancId: l.id, qtd: Math.min(demais, vivo.qtd), tipo: 'estorno', motivo, em: l.em, por: '' }); recalcular(d); }
      else if (d.status !== 'Cancelado') d.historico.push({ id, em: l.em, por: '', texto: `Confira: ${num(demais)}x ${l.nome} pode ter sido cobrado duas vezes. ${motivo}.` });
      else return;
      avisar(`Mesa ${d.mesa}: ${num(demais)}x ${l.nome} estava em duas contas. ${motivo}.`, true);
    }));
  }
  // Chamada pelo nuvem.js depois de receber contas: acerta itens repetidos e as vendas das contas que mudaram de situação.
  function depoisDeReceber(ids) {
    tirarRepetidos();
    if (!loginSemCaixa()) ids.forEach(id => { const p = buscarConta(id); if (p) acertarVendas(p); });
  }

  /* ---------- 6. Tela e painel de detalhes ---------- */
  const tempoDe = iso => { const m = minutosDesde(iso); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  function mapa() {
    const l = abertas(), usadas = new Set(), cartoes = [];
    const ocupada = p => { usadas.add(p.id); return { ordem: p.mesa, busca: nomeDaMesa(p) + ' ' + p.itens.map(i => i.nome).join(' '), html: `<article class="cartao-mesa ${pediuConta(p) ? 'conta' : 'ocupada'} ${estado.selecionado && estado.selecionado.id === p.id ? 'sel' : ''}" data-acao="detalhe" data-tipo="pedidos" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(nomeDaMesa(p))}, ${brl(p.total)}">
      <header><b>${esc(p.mesa)}</b><span>${tempoDe(p.criadoEm)}</span></header>
      <small>${p.pessoas} pessoa(s)${p.clienteId || p.nomeAvulso ? ' · ' + esc(p.clienteId ? nomeCliente(p.clienteId) : p.nomeAvulso) : ''}</small>
      <footer>${brl(p.total)}</footer>${pediuConta(p) ? '<em>Conta pedida</em>' : p.itens.length ? '' : '<em>Sem itens</em>'}</article>` }; };
    for (let n = 1; n <= Number(db.config.mesas || 0); n++) {
      const contas = l.filter(p => mesma(p.mesa, n));
      if (contas.length) { cartoes.push(...contas.map(ocupada)); continue; }
      const reserva = db.reservas.filter(r => r.data === hoje() && !['Cancelada', 'Concluída'].includes(r.status) && r.mesa && mesma(r.mesa, n) && r.hora >= horaDe(new Date(Date.now() - 3600000).toISOString())).sort((a, b) => a.hora.localeCompare(b.hora))[0];
      cartoes.push({ busca: 'livre ' + n, html: `<button class="cartao-mesa livre" data-acao="mesaAbrir" data-mesa="${n}" aria-label="Mesa ${n}, livre"><header><b>${n}</b></header><small>${reserva ? `Reserva às ${esc(reserva.hora)}` : 'Livre'}</small></button>` });
    }
    // Mesas com nome ("Varanda", "5A") ou acima da quantidade configurada.
    cartoes.push(...l.filter(p => !usadas.has(p.id)).map(ocupada));
    const t = semAcento(arrumarMesa(estado.busca));
    return cartoes.filter(c => !t || semAcento(c.busca).includes(t) || String(c.ordem || '') === t);
  }
  PAGINAS.mesas = function () {
    const l = abertas(), h = hoje();
    const fechadas = db.pedidos.filter(p => ehMesa(p) && p.data === h && p.status === 'Finalizado').sort((a, b) => String(b.horarios.Finalizado).localeCompare(String(a.horarios.Finalizado)));
    const repetida = l.find(p => contaDa(p.mesa, p.id));
    return tituloPagina('Mesas', 'Toque numa mesa livre para abrir a conta, ou numa ocupada para lançar, transferir e fechar.', `<button class="btn-pri" data-acao="mesaAbrir" data-mesa="">+ Lançar numa mesa</button>`) + avisoCaixaHTML() +
      (repetida ? `<p class="nota alerta">A mesa <b>${esc(repetida.mesa)}</b> tem duas contas abertas (aconteceu em computadores diferentes). Para juntar, abra uma delas, use "Trocar ou juntar mesa" e digite o mesmo número.</p>` : '') +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Mesas ocupadas', l.length, `de ${num(db.config.mesas)}`, 'destaque')}
        ${kpi('Pessoas agora', num(soma(l, p => p.pessoas)))}
        ${kpi('Em aberto', brl(soma(l, p => p.total)), l.filter(pediuConta).length ? `${l.filter(pediuConta).length} com a conta pedida` : '')}
        ${kpi('Fechadas hoje', brl(soma(fechadas, p => p.total)), `${fechadas.length} conta(s)`)}
      </div>
      <div class="mapa-mesas">${mapa().map(c => c.html).join('') || '<p class="vazio">Nenhuma mesa. Diga quantas o salão tem em Configurações > Mesas.</p>'}</div>
      <div class="secao-titulo"><h2>Contas fechadas hoje</h2></div>` +
      tabela(['Mesa', 'Fechada às', 'Pagamento', '#Total'], fechadas.map(p => `<tr class="clicavel" data-acao="detalhe" data-tipo="pedidos" data-id="${p.id}"><td><b>${esc(nomeDaMesa(p))}</b><small>conta nº ${numeroDe(p)}</small></td><td>${horaDe(p.horarios.Finalizado)}</td><td>${esc(formasDoPedido(p))}</td><td class="num"><b>${brl(p.total)}</b></td></tr>`), 'Nenhuma conta fechada hoje.');
  };
  function detalhe(p) {
    const aberta = pedidoAberto(p), mexe = aberta && podeMexer(), dia = isoDe(new Date(p.criadoEm)), estornos = estornosDe(p), larg = 'style="width:100%;justify-content:center;margin-top:8px"';
    const situacao = p.juntadaEm ? ['neutro', 'Juntada'] : aberta ? (pediuConta(p) ? ['atencao', 'Conta pedida'] : ['ok', 'Aberta']) : p.status === 'Finalizado' ? ['neutro', 'Fechada'] : ['ruim', 'Cancelada'];
    const botao = (acao, texto, cls = 'btn-sec', extra = larg) => `<button class="${cls}" ${extra} data-acao="${acao}" data-id="${p.id}">${texto}</button>`;
    return `<div class="detalhes-topo"><h2>Mesa ${esc(p.mesa)}</h2><button class="btn-icone" data-acao="fecharDetalhe" aria-label="Fechar detalhes">✕</button></div>
      <div class="ficha">
        <div style="display:flex;gap:6px;margin-bottom:8px"><span class="tag-tipo tipo-mesa">Conta nº ${numeroDe(p)}</span><span class="tag ${situacao[0]}">${situacao[1]}</span></div>
        <dl><dt>Aberta às</dt><dd>${horaDe(p.criadoEm)}${dia !== hoje() ? ' de ' + dataBR(dia) : ''}${p.lancadoPor ? ' por ' + esc(p.lancadoPor) : ''}</dd>
          ${p.clienteId || p.nomeAvulso ? `<dt>Cliente</dt><dd>${esc(p.clienteId ? nomeCliente(p.clienteId) : p.nomeAvulso)}</dd>` : ''}
          <dt>Pessoas</dt><dd>${mexe ? `<input type="number" min="1" max="200" step="1" value="${p.pessoas}" data-mesa-pessoas="${p.id}" aria-label="Pessoas na mesa" style="width:76px">` : p.pessoas}</dd>
          ${p.status === 'Cancelado' ? `<dt>Motivo</dt><dd>${esc(textoCancelamento(p))}</dd>` : ''}</dl>
      </div>
      ${mexe ? botao('mesaLancar', '+ Lançar itens', 'btn-pri', 'style="width:100%;justify-content:center"') : ''}
      <h3>Itens (${num(qtdItens(p))})</h3>
      <div class="lista-mini">${p.itens.map(i => `<div class="item-mini"><span class="icone-orig orig-reserva">${num(i.qtd)}×</span>
        <div class="info"><b>${esc(i.nome)}</b>${detalheItemHTML(i)}<small>${horaDe(i.em)}${i.por ? ' · ' + esc(i.por) : ''}${i.deMesa ? ' · veio da mesa ' + esc(i.deMesa) : ''}${i.obs ? ' · ' + esc(i.obs) : ''}</small></div>
        <span class="val">${brl(i.preco * i.qtd)}${mexe ? `<br><button class="link" data-acao="mesaEstornar" data-id="${p.id}" data-item="${i.id}" aria-label="Estornar ${esc(i.nome)}">estornar</button>` : ''}</span></div>`).join('') || '<p class="vazio">Nenhum item.</p>'}
        ${estornos.map(b => `<div class="item-mini estornado"><span class="icone-orig orig-reserva">${num(b.qtd)}×</span><div class="info"><b><s>${esc(b.item.nome)}</s></b><small>Estornado às ${horaDe(b.em)}${b.por ? ' por ' + esc(b.por) : ''}: ${esc(b.motivo)}${b.autorizou ? ' · autorizado com a ' + esc(b.autorizou) : ''}</small></div><span class="val"><s>${brl(b.item.preco * b.qtd)}</s></span></div>`).join('')}</div>
      <div class="resumo-linhas">${linhasDeTotal(p)}${(p.pagamentos || []).map(x => linha(esc(x.forma), brl(x.valor))).join('')}${Number(p.trocoPara) ? linha('Dinheiro recebido', brl(p.trocoPara)) + linha('Troco', brl(p.trocoPara - somaDinheiro(p.pagamentos))) : ''}</div>
      ${mexe && p.taxaServicoPct ? `<label class="check-linha"><input type="checkbox" data-mesa-servico="${p.id}" ${p.semServico ? '' : 'checked'}> Cobrar a taxa de serviço</label>` : ''}
      <div class="acoes-pedido">
        ${mexe && p.itens.length ? (loginSemCaixa() ? '' : botao('mesaFechar', 'Fechar a conta →', 'btn-pri', '')) + `<button class="btn-sec" ${larg} data-acao="imprimirPedido" data-via="conta" data-id="${p.id}">🖨 Imprimir a conta para conferir</button>
          ${botao('mesaTransferir', 'Transferir itens')}` : ''}
        ${mexe ? botao('mesaTrocar', 'Trocar ou juntar mesa') : ''}
        ${mexe && !p.itens.length ? botao('mesaLiberar', 'Liberar a mesa') : ''}
        ${!aberta && !p.juntadaEm && podeMexer() ? (p.status === 'Finalizado' ? `<button class="btn-sec" ${larg} data-acao="imprimirPedido" data-via="conta" data-id="${p.id}">🖨 Imprimir a conta</button>` : '') + botao('voltarPedido', 'Reabrir a conta') : ''}
        ${p.itens.length ? `<button class="btn-sec" ${larg} data-acao="imprimirPedido" data-via="cozinha" data-id="${p.id}">🖨 Repetir a comanda de preparo</button>` : ''}
        ${mexe && p.itens.length ? `<button class="btn-sec" style="width:100%;justify-content:center;margin-top:8px;color:var(--vermelho)" data-acao="cancelarPedido" data-id="${p.id}">✕ Cancelar a conta inteira</button>` : ''}
      </div>
      ${p.historico.length ? `<h3>Histórico</h3><div class="historico-mesa">${[...p.historico].reverse().map(x => `<p><b>${horaDe(x.em)}</b> ${esc(x.texto)}${x.por ? ` <small>(${esc(x.por)})</small>` : ''}</p>`).join('')}</div>` : ''}`;
  }

  /* ---------- 7. Ações ---------- */
  const comConta = fazer => el => { if (!podeMexer()) return avisar('Seu acesso não mexe nas mesas.', true); const p = contaAberta(el.dataset.id); return p ? fazer(p, el) : (avisar(FECHADA, true), renderizar()); };
  // Um pedido começado (balcão, delivery) não some ao tocar numa mesa: pergunta antes.
  function comecarLancamento(r) {
    const ir = () => { estado.rascunho = r; irPara('novoPedido'); };
    const atual = estado.rascunho;
    if (atual && atual.tipo === 'Mesa' && atual.itens.length && mesma(atual.mesa, r.mesa)) return irPara('novoPedido');
    if (rascunhoComecado() && atual.itens.length) return confirmar('Apagar o pedido começado?', `Há um pedido${ehMesa(atual) ? ` da mesa ${esc(atual.mesa || '?')}` : ` de ${esc(atual.tipo)}`} com ${num(qtdItens(atual))} item(ns) que ainda não foi confirmado.`, 'Apagar e seguir', ir);
    ir();
  }
  const campoMesa = (rotulo, ajuda) => `<div class="campo largo"><label for="mesaDestino">${rotulo} <span class="obrig">*</span></label><input id="mesaDestino" type="text" maxlength="12" autocomplete="off"><span class="ajuda">${ajuda}</span></div>`;
  const ocupadasTexto = p => { const l = abertas().filter(x => x !== p).map(x => esc(x.mesa)); return l.length ? `Ocupadas agora: ${l.join(', ')}.` : 'Nenhuma outra mesa ocupada.'; };
  Object.assign(ACOES, {
    mesaAbrir: el => { if (precisaAbrirCaixa()) return avisar(MSG_CAIXA_FECHADO, true); comecarLancamento(rascunhoDaMesa(el.dataset.mesa || '')); },
    mesaLancar: comConta(p => comecarLancamento(rascunhoDaMesa(p.mesa, p))),
    mesaFechar: comConta(fechar),
    mesaTrocar: comConta(p => janelaPersonalizada(`Mesa ${p.mesa}: trocar ou juntar`, campoMesa('Ir para a mesa', `Mesa livre: a conta muda de lugar. Mesa ocupada: as duas contas viram uma. ${ocupadasTexto(p)}`), 'Confirmar', () => { const atual = contaAberta(p.id); return atual ? trocarMesa(atual, document.getElementById('mesaDestino').value) || null : FECHADA; })),
    mesaTransferir: comConta(p => janelaPersonalizada(`Transferir itens da mesa ${p.mesa}`,
      `<div class="largo">${p.itens.map(i => `<div class="linha-transferir"><label for="tr-${i.id}"><b>${esc(i.nome)}</b><small>${[detalheItemLinhas(i).join(' · '), brl(i.preco) + ' cada'].filter(Boolean).map(esc).join(' · ')}</small></label><input id="tr-${i.id}" type="number" min="0" max="${i.qtd}" step="1" value="0"><span>de ${num(i.qtd)}</span></div>`).join('')}
        <button type="button" class="link-novo" data-acao="mesaTransferirTudo">Marcar tudo</button></div>` + campoMesa('Para a mesa', `Também serve para separar a conta: use um nome novo, como "${esc(p.mesa)}A". ${ocupadasTexto(p)}`), 'Transferir', () => {
        const atual = contaAberta(p.id); if (!atual) return FECHADA;
        const partes = [...document.querySelectorAll('[id^="tr-"]')].map(el => ({ id: el.id.slice(3), qtd: el.value === '' ? 0 : Number(el.value) })).filter(x => x.qtd !== 0);
        return transferir(atual, partes, document.getElementById('mesaDestino').value) || null;
      })),
    mesaTransferirTudo: () => document.querySelectorAll('[id^="tr-"]').forEach(el => { el.value = el.max; }),
    mesaEstornar: comConta((p, el) => {
      const i = p.itens.find(x => x.id === el.dataset.item); if (!i) return renderizar();
      janelaPersonalizada(`Estornar ${i.nome}`, `<p class="largo" style="margin:0">Mesa ${esc(p.mesa)}. O item sai do total, mas fica marcado na conta com o motivo e a hora.</p>
        ${i.qtd !== 1 ? `<div class="campo"><label for="estQtd">Quantas unidades (de ${num(i.qtd)})</label><input id="estQtd" type="number" min="1" max="${i.qtd}" step="1" value="1"></div>` : ''}
        <div class="campo ${i.qtd === 1 ? 'largo' : ''}"><label for="estMotivo">Motivo <span class="obrig">*</span></label><select id="estMotivo"><option value="">Escolha...</option>${(db.config.motivosEstorno || []).map(m => `<option>${esc(m)}</option>`).join('')}<option value="__outro">Outro motivo</option></select></div>
        <div class="campo largo"><label for="estDetalhe">Detalhe <small>(obrigatório em "Outro motivo")</small></label><input id="estDetalhe" type="text" maxlength="100"></div>${pedePin('cancelar') ? campoPinHTML() : ''}`, 'Estornar', () => {
        const atual = contaAberta(p.id); if (!atual) return FECHADA;
        const m = document.getElementById('estMotivo').value, det = document.getElementById('estDetalhe').value.trim(), q = document.getElementById('estQtd'), qtd = q ? Number(q.value) : i.qtd;
        const vivo = atual.itens.find(x => x.id === i.id);
        if (!vivo || !Number.isInteger(qtd) && qtd !== vivo.qtd || !(qtd > 0) || qtd > vivo.qtd) return `Digite de 1 a ${num(vivo ? vivo.qtd : 0)}.`;
        if (!m) return 'Escolha o motivo do estorno.';
        if (m === '__outro' && !det) return 'Escreva o motivo do estorno.';
        const e = checarPin(); if (e) return e;
        return estornar(atual, i.id, qtd, m === '__outro' ? det : [m, det].filter(Boolean).join(' – '), pedePin('cancelar') ? 'senha do gerente' : '') || null;
      });
      if (i.qtd === 1) document.getElementById('estMotivo').focus();
    }),
    mesaLiberar: comConta(p => confirmar(`Liberar a mesa ${p.mesa}?`, 'A conta está sem itens e será encerrada sem cobrança.', 'Liberar', () => {
      p = contaAberta(p.id);
      if (!p || p.itens.length) return avisar(FECHADA, true);
      mudarEtapa(p, 'Cancelado'); p.motivoCancelamento = 'Conta sem consumo'; estado.selecionado = null; salvar(); renderizar(); avisar(`Mesa ${p.mesa} livre.`);
    })),
    mesaPagMais: () => { F.dividido = 0; F.linhas.push({ forma: formasDoTipo('Mesa').find(x => !F.linhas.some(l => l.forma === x)) || F.linhas[0].forma, valor: '' }); redesenharFechamento(); janela.querySelector(`[data-fc="forma"][data-n="${F.linhas.length - 1}"]`).focus(); },
    mesaPagTirar: el => { F.dividido = 0; F.linhas.splice(Number(el.dataset.n), 1); if (F.linhas.length === 1) F.linhas[0].valor = ''; redesenharFechamento(); },
    mesaPagDividir: () => { F.dividido = buscarConta(F.id).pessoas; dividirIgual(); redesenharFechamento(); }
  });
  function aoMudarFechamento(e) {
    const el = e.target, k = el.dataset && el.dataset.fc;
    if (!k || !F) return;
    if (k === 'servico') F.semServico = !el.checked;
    else if (k === 'forma' || k === 'valor') F.linhas[Number(el.dataset.n)][k] = el.value;
    else F[k] = el.value;
    if (k === 'valor') F.dividido = 0;
    else if (F.dividido && (k === 'servico' || k === 'desconto')) { dividirIgual(); janela.querySelectorAll('[data-fc="valor"]').forEach((x, n) => { x.value = F.linhas[n].valor; }); }
    if (k === 'forma' && e.type === 'change') return redesenharFechamento();
    document.getElementById('fcTotais').innerHTML = totaisFechamento();
  }
  document.addEventListener('input', aoMudarFechamento);
  document.addEventListener('change', aoMudarFechamento);
  // A cada letra, e não ao sair do campo: o aviso que aparece empurraria o botão que a pessoa está clicando.
  document.addEventListener('input', e => {
    if (e.target.dataset && e.target.dataset.rasc === 'mesa') { rasc().contaId = ''; document.getElementById('mesaNota').innerHTML = notaDaConta(rasc()); }
  });
  document.addEventListener('change', e => {
    const el = e.target, { mesaPessoas, mesaServico } = el.dataset || {};
    const p = contaAberta(mesaPessoas || mesaServico); if (!p) return;
    if (mesaPessoas) {
      const n = Number(el.value);
      if (!Number.isInteger(n) || n < 1 || n > 200) { renderizar(); return avisar('O número de pessoas vai de 1 a 200.', true); }
      mudar(p, { pessoas: n });
    } else { mudar(p, { semServico: !el.checked }); anotar(p, el.checked ? 'Taxa de serviço cobrada de novo' : 'Taxa de serviço recusada pelo cliente'); }
    salvar(); setTimeout(renderizar, 250); // o clique que tirou o cursor do campo ainda precisa achar o botão
  });

  /* ---------- 8. Menu e o que os outros arquivos usam ---------- */
  MENU.splice(MENU.findIndex(m => m[0] === 'pedidos'), 0, ['mesas', 'Mesas', 'mesas', () => abertas().length || '']);
  // Restaurante sem mesas (0 em Configurações) não vê a tela no menu.
  const desenharMenuAnterior = desenharMenu;
  desenharMenu = function () { desenharMenuAnterior(); const b = document.querySelector('#menu [data-pagina="mesas"]'); if (b && !usa()) b.remove(); };
  window.Mesas = { usa, marcar, pediuConta, avisarPreparo, depoisDeReceber, gravar, gravarEstorno, papelCancelar, buscarConta, estornosDe, abertas, contaDa, arrumarMesa, erroDaMesa, rascunhoDaMesa, lancar, carrinho, detalhe, simular, receber, fechamentoSimples, reabrir, contaPedida, itensAgrupados, juntarVersoes };
})();
