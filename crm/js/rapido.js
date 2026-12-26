/* =====================================================================
   rapido.js  ·  Tela "Caixa rápido" (#rapido): o caixa todo pelo teclado
   ---------------------------------------------------------------------
   A tela faz UMA pergunta por vez, sempre no mesmo campo, e o Enter avança. Cada pergunta é um "passo"
   do objeto PASSOS. Um passo diz:
     titulo, dica       o que perguntar
     opcoes             lista numerada: a pessoa digita o número (ou clica)
     sugestoes(texto)   lista que muda enquanto digita: setas escolhem, Enter usa a marcada
     enter(texto)       o que fazer com o texto digitado
   As ações devolvem um texto de erro, ou nada quando deu certo.

   O pedido montado aqui é o mesmo rascunho do "Novo pedido" (rasc()), com as mesmas regras de preço,
   taxa, cupom e desconto do app.js. Antes de cada passo guardamos uma "foto": é ela que F2 e Esc devolvem.
   Carregado depois do app.js e do acessos.js.
   ===================================================================== */
(function () {
  /* ---------- 1. Situação da tela ---------- */
  const novo = () => ({ passo: 'inicio', ctx: {}, fotos: [], texto: '', marcada: 0, erro: '', rasc: null });
  let P = novo();
  let guardado = null;   // pedido que estava começado quando a pessoa foi trocar o pagamento de outro
  let criado = '';       // cliente cadastrado neste pedido: refazer uma resposta corrige esse, em vez de cadastrar outro
  const foto = () => structuredClone({ passo: P.passo, ctx: P.ctx, rasc: estado.rascunho || null });
  // Passos que montam um pedido (os outros são menu, consulta e recebimento).
  const NA_CONTA = ['contaMesa', 'mesaEstorno', 'mesaPagar', 'mesaTroco', 'mesaReceber'];
  const FORA_DO_PEDIDO = ['inicio', 'caixa', 'receber', 'pedido', 'finalizar', 'entregador', 'comecado', 'mesa', ...NA_CONTA];
  const montando = () => !FORA_DO_PEDIDO.includes(P.passo) && !(P.passo === 'preco' && FORA_DO_PEDIDO.includes(((P.ctx.voltas || []).at(-1) || {}).passo));

  function ir(passo, ctx) { P.passo = passo; if (ctx) P.ctx = { ...P.ctx, ...ctx }; }
  // Executa uma ação: se der erro mostra e fica no lugar; se der certo, guarda a foto de antes para poder voltar.
  // "atalho": a tecla foi apertada no meio de uma resposta, que não se perde.
  function fazer(acao, atalho = false) {
    if (conferir()) return desenhar(); // mudou em outro computador enquanto a pessoa olhava
    const antes = foto(), tela = P;
    const erro = acao();
    if (P !== tela) return desenhar(); // o pedido terminou: a tela recomeçou
    P.erro = erro || '';
    if (!erro) {
      const mudou = JSON.stringify(foto()) !== JSON.stringify(antes);
      if (mudou) P.fotos.push({ ...antes, texto: atalho ? P.texto : '' });
      P.texto = P.devolver || (atalho && P.passo === antes.passo ? P.texto : '');
      P.devolver = ''; P.marcada = 0;
    }
    P.continua = atalho || P.duvida;
    P.rasc = estado.rascunho || null;
    desenhar();
  }
  function voltar() {
    const f = P.fotos.pop();
    if (!f) { if (P.passo !== 'inicio') P = novo(); if (estado.rascunho && estado.rascunho.editandoId && guardado) { estado.rascunho = guardado; guardado = null; } return desenhar(); }
    estado.rascunho = f.rasc;
    Object.assign(P, { passo: f.passo, ctx: f.ctx, rasc: f.rasc, texto: f.texto || '', marcada: 0, erro: '', duvida: false });
    desenhar();
  }
  const desenhar = () => { if (estado.pagina === 'rapido') renderizar(); };
  const numero = t => { const s = String(t).trim().replace(/^R\$\s*/i, ''); return /^\d{1,3}(\.\d{3})+(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(s) ? arred(Number(/,/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s)) : NaN; };
  const digitos = t => String(t || '').replace(/\D/g, '');

  /* ---------- 2. Teclas de atalho (cada restaurante pode trocar) ---------- */
  const TECLAS = {
    abrir: ['F1', 'Abrir o Caixa rápido'], desfazer: ['F2', 'Desfazer'], desconto: ['F3', 'Desconto'], tirar: ['F4', 'Tirar item'],
    precos: ['F5', 'Preços'], canal: ['F6', 'Trocar canal'], conta: ['F7', 'Imprimir a conta da mesa'], obs: ['F8', 'Observação do item'], obsPedido: ['F10', 'Observação do pedido']
  };
  const TECLAS_LIVRES = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10'];
  // A tecla escolhida pelo restaurante vale. Se ela for a padrão de outra ação que ainda não foi trocada, essa outra fica com uma livre.
  function teclaDe(k) {
    const c = db.config.teclas || {}, escolhidas = Object.values(c), padrao = TECLAS[k][0];
    return c[k] || (escolhidas.includes(padrao) ? TECLAS_LIVRES.find(t => !escolhidas.includes(t) && !Object.values(TECLAS).some(x => x[0] === t)) || '' : padrao);
  }
  // Passo aberto por um atalho no meio do caminho: guarda onde estava para voltar.
  const desvio = passo => { ir(passo, { voltas: [...(P.ctx.voltas || []), { passo: P.passo, texto: P.texto }] }); };
  function retornar() {
    const v = (P.ctx.voltas || []).pop() || { passo: 'item', texto: '' };
    P.devolver = v.texto; ir(v.passo);
    if (['troco', 'confirmar'].includes(v.passo)) refazerPagamento();
  }
  // A mesma tecla duas vezes não pergunta duas vezes.
  const abrirDesvio = (passo, falta) => { if (P.passo === passo || (P.ctx.voltas || []).some(v => v.passo === passo) || (P.passo === 'motivo' && passo === 'desconto')) return; fazer(() => falta || desvio(passo), true); };
  const ATALHOS = {
    desfazer: voltar,
    precos: () => abrirDesvio('preco'),
    desconto: () => montando() && abrirDesvio('desconto', ehMesa(rasc()) ? 'O desconto da mesa é dado ao fechar a conta.' : rasc().itens.length ? '' : 'Coloque um item antes do desconto.'),
    // Na conta aberta, tirar um item é estornar: pede o motivo e fica marcado.
    tirar: () => (P.passo === 'contaMesa' ? fazer(() => ir('mesaEstorno')) : montando() && abrirDesvio('tirar', rasc().itens.length ? '' : 'O pedido ainda não tem itens.')),
    conta: () => NA_CONTA.includes(P.passo) && imprimirConta(),
    obs: () => montando() && abrirDesvio('obs', P.ctx.m || rasc().itens.length ? '' : 'Coloque um item antes da observação.'),
    obsPedido: () => montando() && abrirDesvio('obsPedido'),
    canal: () => montando() && fazer(() => {
      const r = rasc(), l = canaisManuais(r.tipo);
      if (l.length < 2) return 'Só há um canal para este tipo de pedido.';
      r.canal = l[(l.indexOf(r.canal) + 1) % l.length]; r.canalEscolhido = true;
    }, true)
  };

  /* ---------- 3. Começo, cliente e endereço ---------- */
  function comecar(tipo) {
    if (precisaAbrirCaixa()) { P.aoAbrirCaixa = tipo; setTimeout(() => ACOES.abrirCaixa(), 0); return 'O caixa está fechado. Abra o caixa para começar.'; }
    if (rascunhoComecado() || rasc().editandoId) return ir('comecado', { tipo });
    pedidoNovo(tipo);
  }
  // Mesa: livre pergunta as pessoas e abre; ocupada mostra a conta.
  function abrirMesa(m) {
    m = Mesas.arrumarMesa(m);
    const conta = Mesas.contaDa(m), erro = conta ? '' : Mesas.erroDaMesa(m);
    if (erro) return erro;
    if (conta) return ir('contaMesa', { pedidoId: conta.id });
    if (precisaAbrirCaixa()) { setTimeout(() => ACOES.abrirCaixa(), 0); return 'O caixa está fechado. Abra o caixa para começar.'; }
    return lancarNaMesa(Mesas.rascunhoDaMesa(m), 'pessoas');
  }
  function lancarNaMesa(r, passo) {
    if (estado.rascunho && estado.rascunho.itens.length) return `Há um pedido começado (${nomeDoRascunho()}). Termine ou apague em "Continuar o pedido começado" antes.`;
    estado.rascunho = r; criado = ''; P.ctx = {}; ir(passo);
  }
  const nomeDoRascunho = () => (ehMesa(rasc()) ? `mesa ${rasc().mesa}` : rasc().tipo);
  const imprimirConta = () => { if (!pedidoAtual().itens.length) return avisar('A conta não tem itens.', true); ACOES.imprimirPedido({ dataset: { id: P.ctx.pedidoId, via: 'conta' } }); avisar(`Conta da mesa ${pedidoAtual().mesa} enviada para a impressora.`); };
  function pedidoNovo(tipo) { estado.rascunho = novoRascunho(tipo); criado = ''; P.ctx = {}; ir('cliente'); }
  // O que ainda falta responder antes dos itens (pedido começado na tela Novo pedido, endereço incompleto...).
  const bairroVale = id => !!id && !!buscarPor('bairros', id);
  const foraDaArea = r => { const t = taxaBase(r); return !!(t && t.fora); };
  function pendencia(r) {
    if (r.editandoId) return '';
    if (ehMesa(r)) return r.contaId || !Mesas.erroDaMesa(Mesas.arrumarMesa(r.mesa)) ? '' : 'numeroMesa';
    if (r.tipo !== 'Delivery') return r.tipo === 'Balcão' || r.clienteId || r.nomeAvulso ? '' : 'cliente';
    const c = r.clienteId && buscarPor('clientes', r.clienteId);
    if (!c) return 'cliente';
    if (!String(r.endereco.rua).trim()) return enderecosDoCliente(c).length ? 'endereco' : 'rua';
    if (porDistancia()) return !(Number(r.distanciaKm) > 0) || foraDaArea(r) ? 'km' : '';
    return bairroVale(r.endereco.bairroId) ? '' : 'bairro';
  }
  const continuar = () => ir(pendencia(rasc()) || 'item');

  // Tira o +55 (como vem do WhatsApp) e o 0 da frente: é o mesmo telefone.
  const semPrefixo = d => (/^55\d{10,11}$/.test(d) ? d.slice(2) : /^0\d{10,11}$/.test(d) ? d.slice(1) : d);
  const foneDe = c => semPrefixo(digitos(c.telefone));
  const donoDoFone = d => db.clientes.find(c => foneDe(c) === d && c.id !== criado);
  // Telefone digitado sem DDD: usa o DDD da maioria dos clientes.
  function completarTelefone(d) {
    d = semPrefixo(d);
    if (d.length !== 8 && d.length !== 9) return d;
    const n = {};
    db.clientes.forEach(c => { const t = digitos(c.telefone); if (t.length === 10 || t.length === 11) n[t.slice(0, 2)] = (n[t.slice(0, 2)] || 0) + 1; });
    const ddd = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    return ddd ? ddd + d : d;
  }
  const foneBonito = d => (d.length === 10 || d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : d);

  function sugestoesDeCliente(texto) {
    const t = semAcento(texto).trim(), dig = semPrefixo(digitos(texto)), ehFone = dig.length >= 3 && /^[\d\s()+.-]+$/.test(texto), balcao = rasc().tipo !== 'Delivery';
    if (!t) return [];
    const achados = (ehFone ? db.clientes.filter(c => digitos(c.telefone).includes(dig)) : t.length >= 2 ? db.clientes.filter(c => (' ' + semAcento(c.nome)).includes(' ' + t)) : [])
      .sort((a, b) => (ehFone ? digitos(b.telefone).endsWith(dig) - digitos(a.telefone).endsWith(dig) : semAcento(b.nome).startsWith(t) - semAcento(a.nome).startsWith(t)) || a.nome.localeCompare(b.nome)).slice(0, 7)
      .map(c => ({ rot: c.nome, sub: [c.telefone, enderecoTexto(c)].filter(Boolean).join(' · '), acao: () => escolherCliente(c) }));
    const fone = completarTelefone(dig), nome = texto.trim().replace(/\s+/g, ' ');
    const cadastrar = ehFone
      ? { rot: `Cliente novo: ${foneBonito(fone)}`, sub: 'pede o nome' + (balcao ? '' : ' e o endereço'), acao: () => (fone.length < 10 || fone.length > 13 ? 'Digite o telefone completo, com DDD.' : donoDoFone(fone) ? 'Já existe um cliente com esse telefone.' : ir('nome', { novo: { telefone: foneBonito(fone) } })) }
      : { rot: `Cliente novo: ${nome}`, sub: balcao ? 'cadastra só o nome' : 'pede o telefone e o endereço', acao: () => (balcao ? criarCliente({ nome }) : ir('telefone', { novo: { nome } })) };
    // No balcão, o mais comum é só um nome para chamar.
    if (balcao && !ehFone) return [{ rot: `Chamar por "${nome}"`, sub: 'sem cadastrar', acao: () => { rasc().clienteId = ''; rasc().nomeAvulso = nome; ir('item'); } }, ...achados];
    return [...achados, cadastrar];
  }
  // Pedaço de telefone que serve para vários clientes: não escolhe sozinho, para não mandar a pizza para a casa errada.
  const foneIncompleto = (t, l) => { const n = l.length - 1; return /^[\d\s()+.-]+$/.test(t) && semPrefixo(digitos(t)).length < 10 && n > 1 ? `${n} clientes têm esse número. Continue digitando ou use as setas.` : ''; };
  function escolherCliente(c) {
    const r = rasc();
    criado = '';
    escolherClienteRasc(r, c);
    P.ctx.novo = null;
    if (r.tipo !== 'Delivery') return ir('item');
    if (enderecosDoCliente(c).length) ir('endereco'); else comecarEndereco();
  }
  function criarCliente(d) {
    const c = { nome: '', telefone: '', email: '', rua: '', numeroCasa: '', complemento: '', bairroId: '', referencia: '', outrosEnderecos: [], aniversario: '', origem: '', preferencias: '', ...d };
    // A pessoa voltou (F2) depois de cadastrar e está corrigindo: é o mesmo cliente, não outro.
    const anterior = criado && buscarPor('clientes', criado);
    const mesmo = anterior && (semAcento(anterior.nome) === semAcento(c.nome) || (c.telefone && foneDe(anterior) === foneDe(c))) ? anterior : null;
    if (!mesmo) criado = '';
    const erro = ENT.clientes.validar(c, mesmo);
    if (erro) return erro;
    const cliente = mesmo ? Object.assign(mesmo, c) : { id: novoId(), criadoEm: new Date().toISOString(), ...c };
    if (!mesmo) db.clientes.push(cliente);
    criado = cliente.id; salvar();
    escolherClienteRasc(rasc(), cliente);
    P.ctx.novo = null;
    ir('item');
  }
  // Taxa por distância: a km já usada para esse mesmo endereço.
  function distanciaAnterior(e) {
    const p = db.pedidos.findLast(x => x.clienteId === rasc().clienteId && x.endereco && Number(x.distanciaKm) > 0 && chaveEnd(x.endereco) === chaveEnd(e));
    return p ? Number(p.distanciaKm) : 0;
  }
  // Endereço completo: cliente novo é cadastrado agora; do antigo, o endereço vai junto com o pedido.
  function fimDoEndereco() {
    const r = rasc();
    aplicarBairro(r);
    if (porDistancia() && (!(Number(r.distanciaKm) > 0) || foraDaArea(r))) return ir('km');
    if (P.ctx.novo) { const { distanciaKm } = r, erro = criarCliente({ ...P.ctx.novo, ...r.endereco }); r.distanciaKm = distanciaKm; aplicarBairro(r); return erro; }
    ir('item');
  }
  const campoEndereco = (k, titulo, proximo, obrigatorio, dica) => ({
    titulo, dica: dica || (obrigatorio ? '' : 'Enter pula'),
    enter: t => { if (obrigatorio && !t.trim()) return 'Preencha para continuar.'; if (t.trim()) rasc().endereco[k] = t.trim(); return typeof proximo === 'string' ? ir(proximo) : proximo(); }
  });

  /* ---------- 4. Itens ---------- */
  // "4" = prato 4 · "4/7" = meio a meio · "2*4" = duas unidades do 4
  function lerCodigo(texto) {
    const m = /^(?:(\d+)\s*[x*]\s*)?(\d+(?:\s*\/\s*\d+)*)$/i.exec(texto.trim());
    return m && { qtd: m[1] ? Number(m[1]) : null, codigos: m[2].split('/').map(n => Number(n)) };
  }
  const pratosDoCodigo = n => (n ? db.cardapio.filter(p => codigoDe(p) === n) : []); // 0 = prato sem código
  const precoTexto = p => (tamanhosDe(p).length ? tamanhosDe(p).map(t => `${t.nome} ${brl(t.preco)}`).join(' · ') : brl(p.preco));
  const linhaPrato = (p, acao, extra = '') => ({ codigo: codigoDe(p) || '', rot: p.nome + extra, sub: p.disponivel ? precoTexto(p) : 'Esgotado', acao: acao || (() => comecarItem([p])) });
  const acharPratos = texto => {
    const t = semAcento(texto).trim();
    return db.cardapio.filter(p => semAcento(p.nome).includes(t)).sort((a, b) => b.disponivel - a.disponivel || semAcento(b.nome).startsWith(t) - semAcento(a.nome).startsWith(t) || a.nome.localeCompare(b.nome)).slice(0, 9);
  };
  function sugestoesDePrato(texto) {
    if (!texto.trim()) return [];
    const c = lerCodigo(texto);
    if (!c) return /^[\d\s/*x]+$/i.test(texto) ? [] : acharPratos(texto).map(p => linhaPrato(p));
    if (c.codigos.length === 1) return pratosDoCodigo(c.codigos[0]).map(p => linhaPrato(p, () => comecarItem([p], c.qtd), c.qtd ? ` (${c.qtd} unidades)` : ''));
    const sabores = c.codigos.map(n => pratosDoCodigo(n)[0]), repetido = c.codigos.find(n => pratosDoCodigo(n).length > 1);
    if (sabores.some(x => !x)) return [];
    if (repetido) return [{ rot: `Há 2 pratos com o código ${repetido}`, sub: 'acerte em Cardápio', acao: () => `Há 2 pratos com o código ${repetido}. Acerte em Cardápio ("Numerar").` }];
    return [{ codigo: c.codigos.join('/'), rot: sabores.map(p => `${fracao(sabores.length)} ${p.nome}`).join(' + '), sub: c.qtd ? `${c.qtd} unidades` : '', acao: () => comecarItem(sabores, c.qtd) }];
  }
  const tamanhosPossiveis = sabores => tamanhosDe(sabores[0]).filter(t => (Number(t.sabores) || 1) >= sabores.length && sabores.every(s => tamanhoDe(s, t.nome)));
  function comecarItem(sabores, qtd = null) {
    if (qtd !== null && (qtd < 1 || qtd > 999)) return 'A quantidade vai de 1 a 999.';
    const p = sabores[0], fora = sabores.find(s => !s.disponivel);
    if (fora) return `${fora.nome} está esgotado.`;
    if (sabores.length > 1) {
      if (new Set(sabores.map(s => s.id)).size < sabores.length) return 'Os sabores são iguais. Digite só um código.';
      if (sabores.some(s => s.categoria !== p.categoria || ehCombo(s))) return 'Só dá para dividir pratos da mesma categoria.';
      if (!tamanhosPossiveis(sabores).length) return `Nenhum tamanho aceita ${sabores.length} sabores com esses pratos.`;
    }
    P.ctx.m = { p, tam: '', sabores: sabores.map(s => s.id), etapas: {}, ops: {}, qtd: qtd || 1, obs: '' };
    P.ctx.qtdPronta = !!qtd; P.ctx.escolha = 0;
    return seguirItem();
  }
  // Escolhas do prato, uma por vez: etapas do combo e depois os grupos de complementos.
  function escolhasDoPrato(p) {
    return [...(ehCombo(p) ? (p.etapas || []).map((e, i) => ({ nome: e.nome, min: Number(e.min), max: Number(e.max), itens: opcoesDaEtapa(e).map(x => ({ rot: x.nome, valor: x.id })), gravar: (m, v) => { m.etapas[i] = v; } })) : []),
      ...gruposDe(p).map(g => ({ nome: g.nome, min: Number(g.min), max: Number(g.max), itens: (g.opcoes || []).map(o => ({ rot: o.nome, sub: Number(o.preco) ? '+ ' + brl(o.preco) : '', valor: o.nome })), gravar: (m, v) => { m.ops[g.id] = v; } }))];
  }
  // Vai para a próxima pergunta que falta deste item; sem nenhuma, coloca no pedido.
  function seguirItem() {
    const { m } = P.ctx, tams = tamanhosPossiveis(m.sabores.map(id => buscarPor('cardapio', id)));
    if (tams.length && !m.tam) { if (tams.length > 1) return ir('tamanho'); m.tam = tams[0].nome; }
    if (P.ctx.escolha < escolhasDoPrato(m.p).length) return ir('escolha');
    if (!P.ctx.qtdPronta) return ir('qtd');
    return colocarItem();
  }
  function colocarItem() {
    const { m } = P.ctx, r = rasc();
    if (precisaMontar(m.p)) { const { erro, item } = itemMontado(m); if (erro) return erro; r.itens.push(item); P.ctx.ultimo = { n: r.itens.length - 1, somou: 0 }; }
    else {
      const n = r.itens.length, linha = r.itens.indexOf(colocarSimples(r, m.p, m.qtd, m.obs.trim()));
      P.ctx.ultimo = { n: linha, somou: r.itens.length === n ? m.qtd : 0 }; // somou a uma linha que já existia
    }
    P.ctx.m = null;
    refazerDesconto(r);
    ir('item');
  }

  /* ---------- 5. Pagamento e fim do pedido ---------- */
  const totalDo = r => calcularTotais(r).total;
  // Os itens mudaram: o desconto em % acompanha, e um desconto que ficou maior que o pedido sai.
  function refazerDesconto(r) {
    calcularTotais(r);
    if (r.descontoPct && r.desconto === r.descontoCalculado) r.desconto = r.descontoCalculado = arred(r.subtotal * r.descontoPct / 100);
    if (Number(r.desconto) > r.subtotal + Number(r.taxaEntrega || 0) + Number(r.acrescimo || 0)) { r.desconto = 0; r.motivoAjuste = Number(r.acrescimo) ? r.motivoAjuste : ''; avisar('O desconto ficou maior que o pedido e foi tirado.', true); }
    calcularTotais(r);
  }
  // O total mudou depois do pagamento: na divisão, fica o valor que a pessoa digitou e muda "o resto".
  function refazerPagamento() {
    const r = rasc(), total = totalDo(r);
    if (r.forma2 && P.ctx.valor1) {
      if (P.ctx.valor1 >= total) { Object.assign(r, { forma2: '', valor2: 0, trocoPara: 0 }); avisar('O total mudou. Escolha o pagamento de novo.', true); return ir('pagamento'); }
      r.valor2 = arred(total - P.ctx.valor1);
    }
    if (Number(r.trocoPara) && r.trocoPara < emDinheiro(r)) { r.trocoPara = 0; ir('troco'); }
  }
  function escolherForma(forma) {
    const r = rasc();
    Object.assign(r, { forma, forma2: '', valor2: 0, trocoPara: 0 });
    ir(ehDinheiro(forma) && totalDo(r) > 0 ? 'troco' : 'confirmar');
  }
  const emDinheiro = r => { const t = totalDo(r); return ehDinheiro(r.forma) ? arred(t - (r.forma2 ? Number(r.valor2) : 0)) : ehDinheiro(r.forma2) ? Number(r.valor2) : 0; };
  const pagamentoTexto = r => (r.forma2 ? `${r.forma} ${brl(r.total - r.valor2)} + ${r.forma2} ${brl(r.valor2)}` : r.forma) + (Number(r.trocoPara) ? ` · troco para ${brl(r.trocoPara)}` : '');
  function opcoesDePagamento() {
    const r = rasc(), formas = [...new Set([...formasDoTipo(r.tipo), ...(r.editandoId ? [r.forma] : [])])];
    const l = formas.map(x => ({ rot: x, sub: acrescimoDaForma(x) ? `acréscimo de ${num(acrescimoDaForma(x))}%` : '', acao: () => escolherForma(x) }));
    if (formas.length > 1) l.push({ rot: 'Dividir em duas formas', acao: () => ir('forma1') });
    const saldo = r.clienteId && (db.config.cashbackAtivo || r.usarCashback) ? saldoCashback(r.clienteId, r.editandoId).saldo : 0;
    if (saldo > 0) l.push({ rot: r.usarCashback ? 'Não usar o cashback' : 'Usar o cashback', sub: `saldo ${brl(saldo)}`, acao: () => { r.usarCashback = !r.usarCashback; } });
    if (r.cupomCodigo) l.push({ rot: `Tirar o cupom ${r.cupomCodigo}`, acao: () => { r.cupomCodigo = ''; } });
    else if ((db.cupons || []).some(c => c.ativo)) l.push({ rot: 'Cupom de desconto', acao: () => ir('cupom') });
    return l;
  }

  /* ---------- 6. Receber e avançar pedidos ---------- */
  const abertos = () => db.pedidos.filter(pedidoNoQuadro).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const linhaPedido = p => ({ codigo: numeroDe(p), rot: nomeDoPedido(p), sub: `${p.tipo} · ${p.status} · ${brl(p.total)} · ${formasDoPedido(p)} · ${horaDe(p.criadoEm)}`, acao: () => { ir('pedido', { pedidoId: p.id }); } });
  const pedidoAtual = () => buscarPor('pedidos', P.ctx.pedidoId);
  const retrato = p => JSON.stringify([p.status, oQueSeEdita(p)]);
  // "visto" = o pedido como estava na tela quando a pessoa escolheu.
  function avancar(destino, visto, entregadorId = '', perguntou = false) {
    const p = pedidoAtual();
    if (visto && visto !== retrato(p)) return 'O pedido mudou em outro computador. Confira e escolha de novo.';
    if (destino === 'Finalizado' && pedidoAguardando(p)) return 'Este pedido é agendado e ainda não começou. Avance a etapa antes de receber.';
    if (p.tipo === 'Delivery' && !p.entregadorId && !entregadorId && ['Saiu para entrega', 'Entregue', 'Finalizado'].includes(destino)) return ir('entregador', { destino });
    if (destino === 'Finalizado' && db.config.confirmarFinalizar && !perguntou && !antesDeAvancar(p, destino)) return ir('finalizar', { entregadorId });
    const erro = antesDeAvancar(entregadorId ? { ...p, entregadorId } : p, destino);
    if (erro) { if (destino === 'Finalizado' && precisaAbrirCaixa()) setTimeout(() => ACOES.abrirCaixa(), 0); return erro; }
    if (pedidoAguardando(p)) { ACOES.avancarPedido({ dataset: { id: p.id } }); return; }
    if (entregadorId) p.entregadorId = entregadorId;
    mudarEtapa(p, destino); salvar();
    avisar(`Pedido nº ${numeroDe(p)}: ${destino.toLowerCase()}.`);
    // Etapa mudada não volta com F2 (para isso há "Voltar" no quadro de pedidos).
    P = novo();
    if (destino !== 'Finalizado') P.ctx = { pedidoId: p.id };
    P.passo = destino === 'Finalizado' ? (abertos().length ? 'receber' : 'inicio') : 'pedido';
  }

  /* ---------- 7. Os passos ---------- */
  const PASSOS = {
    inicio: () => ({
      titulo: 'O que vamos fazer?', dica: 'Digite o número e Enter',
      opcoes: [
        { rot: 'Balcão', acao: () => comecar('Balcão') },
        { rot: 'Delivery', acao: () => comecar('Delivery') },
        ...(Mesas.usa() ? [{ rot: 'Mesa', sub: `${Mesas.abertas().length} ocupada(s)`, acao: () => ir('mesa') }] : []),
        { rot: 'Receber ou avançar um pedido', sub: `${abertos().length} em andamento`, acao: () => ir('receber') },
        ...(paginaPermitida('caixa') ? [{ rot: 'Caixa do dia', sub: caixaAberto() ? 'aberto' : 'fechado', acao: () => ir('caixa') }] : []),
        { rot: 'Consultar preços', acao: () => desvio('preco') },
        { rot: 'Quadro de pedidos', acao: () => { setTimeout(() => irPara('pedidos'), 0); } },
        ...(rascunhoComecado() ? [{ rot: 'Continuar o pedido começado', sub: `${nomeDoRascunho()} · ${num(qtdItens(estado.rascunho))} item(ns)`, acao: continuar }] : [])
      ]
    }),
    comecado: () => ({
      titulo: `Há um pedido começado, com ${num(qtdItens(rasc()))} item(ns)`,
      opcoes: [{ rot: 'Continuar esse pedido', acao: continuar }, { rot: `Apagar e começar outro (${P.ctx.tipo})`, acao: () => pedidoNovo(P.ctx.tipo) }]
    }),
    caixa: () => {
      const cx = caixaAberto(), janelaDe = (acao, dados = {}) => () => { setTimeout(() => ACOES[acao]({ dataset: dados }), 0); };
      return { titulo: cx ? 'Caixa do dia (aberto)' : 'O caixa está fechado', opcoes: [
        ...(cx ? [{ rot: 'Sangria (retirar dinheiro)', acao: janelaDe('movCaixa', { tipo: 'Sangria' }) }, { rot: 'Reforço (colocar troco)', acao: janelaDe('movCaixa', { tipo: 'Reforço' }) },
          { rot: 'Imprimir parcial', acao: janelaDe('imprimirCaixa', { id: cx.id }) }, { rot: 'Fechar o caixa', acao: janelaDe('fecharCaixa') }] : [{ rot: 'Abrir o caixa', acao: janelaDe('abrirCaixa') }]),
        { rot: 'Ver a tela do caixa', acao: () => { setTimeout(() => irPara('caixa'), 0); } }] };
    },

    mesa: () => ({ titulo: 'Número da mesa', dica: Mesas.abertas().length ? 'As ocupadas estão na lista' : 'Todas as mesas estão livres',
      sugestoes: t => {
        const m = Mesas.arrumarMesa(t), s = semAcento(m), livre = m && !Mesas.contaDa(m) && !Mesas.erroDaMesa(m);
        const ocupadas = Mesas.abertas().filter(p => !s || semAcento(p.mesa).startsWith(s) || (s.length > 1 && semAcento(nomeDoPedido(p)).includes(s))).sort((a, b) => a.mesa.localeCompare(b.mesa, 'pt', { numeric: true }))
            .map(p => ({ codigo: semAcento(p.mesa) === s ? t.trim() : p.mesa, rot: nomeDoPedido(p), sub: `${brl(p.total)} · ${num(qtdItens(p))} item(ns) · desde ${horaDe(p.criadoEm)}${Mesas.pediuConta(p) ? ' · conta pedida' : ''}`, acao: () => ir('contaMesa', { pedidoId: p.id }) }));
        // Digitou parte de um nome que já está numa mesa: ela vem antes de abrir outra.
        const porNome = ocupadas.length && !/^\d+$/.test(m), abrir = livre ? [{ codigo: porNome ? '' : t.trim(), rot: `Abrir a mesa ${m}`, sub: 'livre', acao: () => abrirMesa(m) }] : [];
        return porNome ? [...ocupadas, ...abrir] : [...abrir, ...ocupadas];
      }, soNumeroExato: true, enter: t => abrirMesa(t) }),
    numeroMesa: () => ({ titulo: 'Número da mesa', enter: t => { const m = Mesas.arrumarMesa(t), e = Mesas.erroDaMesa(m); if (e) return e; rasc().mesa = m; ir('item'); } }),
    pessoas: () => ({ titulo: `Mesa ${rasc().mesa}: quantas pessoas?`, dica: 'Enter: 1', enter: t => { const n = t.trim() ? Number(t) : 1; if (!Number.isInteger(n) || n < 1 || n > 200) return 'Digite um número de 1 a 200.'; rasc().pessoas = n; ir('item'); } }),
    contaMesa: () => { const p = pedidoAtual(), janelaDe = acao => () => { setTimeout(() => ACOES[acao]({ dataset: { id: p.id } }), 0); }; return {
      titulo: `${nomeDoPedido(p)}: ${brl(p.total)}`, dica: `${num(qtdItens(p))} item(ns) · ${p.pessoas} pessoa(s)${Mesas.pediuConta(p) ? ' · conta pedida às ' + horaDe(p.contaEm) : ''}`, opcoes: [
        { rot: 'Lançar itens', acao: () => lancarNaMesa(Mesas.rascunhoDaMesa(p.mesa, p), 'item') },
        { rot: 'Imprimir a conta', sub: teclaDe('conta'), acao: () => { imprimirConta(); } },
        ...(loginSemCaixa() ? [] : [{ rot: 'Fechar a conta', acao: () => (p.itens.length ? ir('mesaPagar') : 'A conta não tem itens.') }]),
        { rot: 'Estornar um item', sub: teclaDe('tirar'), acao: () => ir('mesaEstorno') },
        { rot: 'Transferir itens', acao: janelaDe('mesaTransferir') },
        { rot: 'Trocar ou juntar mesa', acao: janelaDe('mesaTrocar') },
        ...(p.itens.length ? [] : [{ rot: 'Liberar a mesa', acao: janelaDe('mesaLiberar') }]),
        { rot: 'Outra mesa', acao: () => ir('mesa') }] }; },
    mesaEstorno: () => ({ titulo: 'Estornar qual item?', dica: pedidoAtual().itens.length ? 'O item continua na conta, marcado com o motivo' : 'A conta não tem itens', opcoes: pedidoAtual().itens.map(i => ({ rot: `${num(i.qtd)}x ${i.nome}`, sub: [...detalheItemLinhas(i), i.obs, brl(i.preco * i.qtd), horaDe(i.em)].filter(Boolean).join(' · '),
      acao: () => { const id = P.ctx.pedidoId; ir('contaMesa'); setTimeout(() => ACOES.mesaEstornar({ dataset: { id, item: i.id } }), 0); } })) }),
    mesaPagar: () => { const p = pedidoAtual(); return { titulo: `Receber ${brl(p.total)} da mesa ${p.mesa}`, dica: Number(p.taxaServico) ? `Já com ${brl(p.taxaServico)} de taxa de serviço` : '', opcoes: [
      ...formasDoTipo('Mesa').map(x => ({ rot: x, sub: acrescimoDaForma(x) ? `acréscimo de ${num(acrescimoDaForma(x))}%` : '', acao: () => ir(ehDinheiro(x) ? 'mesaTroco' : 'mesaReceber', { formaMesa: x, recebido: '', visto: null }) })),
      { rot: 'Dividir, dar desconto ou tirar a taxa de serviço', acao: () => { ir('contaMesa'); setTimeout(() => ACOES.mesaFechar({ dataset: { id: p.id } }), 0); } }] }; },
    mesaTroco: () => { const t = Mesas.simular(Mesas.fechamentoSimples(pedidoAtual(), P.ctx.formaMesa)).total; return { titulo: 'Quanto o cliente deu em dinheiro?', dica: `A conta é ${brl(t)}. Enter sem digitar: valor certo`, enter: x => {
      const n = x.trim() ? numero(x) : 0;
      if (Number.isNaN(n)) return 'Digite um valor. Ex.: 100';
      if (n && n < t) return `É menos que ${brl(t)}. Para dividir o pagamento, volte com Esc.`;
      ir('mesaReceber', { recebido: n ? String(n) : '', visto: t });
    } }; },
    mesaReceber: () => { const p = pedidoAtual(), fc = Mesas.fechamentoSimples(p, P.ctx.formaMesa, P.ctx.recebido), t = Mesas.simular(fc).total, troco = P.ctx.recebido ? arred(Number(P.ctx.recebido) - t) : 0;
      P.ctx.visto ??= t; // o valor que a pessoa viu primeiro: a tela se redesenha sozinha quando um celular lança
      return {
      titulo: `Receber ${brl(t)} em ${P.ctx.formaMesa} e fechar a mesa ${p.mesa}?`, dica: troco > 0 ? `Troco: ${brl(troco)}` : 'Enter confirma, Esc volta', padrao: 1, opcoes: [{ rot: 'Receber e fechar (Enter)', acao: () => {
        const agora = Mesas.simular(fc).total, visto = P.ctx.visto;
        if (agora !== visto) { P.ctx.visto = agora; return `A conta mudou: era ${brl(visto)}, agora são ${brl(agora)}. Confira e confirme de novo.`; }
        const erro = Mesas.receber(fc); if (erro) return erro;
        P = novo();
      } }] }; },

    cliente: () => (rasc().tipo !== 'Delivery'
      ? { titulo: 'Nome ou telefone do cliente', dica: rasc().tipo === 'Balcão' ? 'Enter sem digitar: cliente do balcão, sem nome' : 'O nome que veio no aplicativo', sugestoes: sugestoesDeCliente, antes: foneIncompleto, enter: () => { const r = rasc(); if (r.tipo !== 'Balcão') return 'Digite o nome que veio no aplicativo.'; r.clienteId = ''; r.nomeAvulso = ''; ir('item'); } }
      : { titulo: 'Telefone do cliente', dica: 'Ou parte do nome', sugestoes: sugestoesDeCliente, antes: foneIncompleto, enter: () => 'O delivery precisa do cliente. Digite o telefone ou o nome.' }),
    nome: () => ({ titulo: 'Nome do cliente novo', dica: P.ctx.novo.telefone, enter: t => {
      if (!t.trim()) return 'Digite o nome.';
      P.ctx.novo.nome = t.trim().replace(/\s+/g, ' ');
      return rasc().tipo === 'Delivery' ? comecarEndereco() : criarCliente(P.ctx.novo);
    } }),
    telefone: () => ({ titulo: `Telefone de ${P.ctx.novo.nome}`, dica: 'Enter sem digitar: sem telefone', enter: t => {
      const d = completarTelefone(digitos(t));
      if (t.trim() && (d.length < 10 || d.length > 13)) return 'Digite o telefone completo, com DDD.';
      const dono = d && donoDoFone(d);
      if (dono) return `Esse telefone já é de ${dono.nome}.`;
      P.ctx.novo.telefone = foneBonito(d);
      comecarEndereco();
    } }),
    endereco: () => {
      const l = enderecosDoCliente(buscarPor('clientes', rasc().clienteId));
      return { titulo: 'Entregar onde?', dica: 'Enter: o primeiro', padrao: 1, opcoes: [
        ...l.map(x => ({ rot: enderecoTexto(x), sub: [x.apelido, x.referencia].filter(Boolean).join(' · '), acao: () => { rasc().endereco = Object.fromEntries(CAMPOS_END.map(k => [k, x[k] || ''])); rasc().distanciaKm = distanciaAnterior(x); return bairroVale(x.bairroId) || porDistancia() ? fimDoEndereco() : ir('bairro'); } })),
        { rot: 'Outro endereço', acao: () => comecarEndereco() }] };
    },
    rua: () => campoEndereco('rua', 'Rua da entrega', 'numero', true),
    numero: () => campoEndereco('numeroCasa', 'Número', 'complemento', false, 'Enter pula (sem número)'),
    complemento: () => campoEndereco('complemento', 'Complemento', 'bairro', false, 'Ex.: casa 2, lote 5. Enter pula'),
    bairro: () => {
      const l = opcoesBairro(rasc().endereco).filter(([id]) => id).map(([id, t], i) => ({ id, codigo: i + 1, rot: t, acao: () => { rasc().endereco.bairroId = id; ir('referencia'); } }));
      const vazio = 'Nenhum bairro cadastrado. Cadastre em Taxas de entrega.', nome = x => semAcento(nomeBairro(x.id)).trim();
      // Primeiro o nome igual, depois o que começa com o texto, depois o que só contém.
      const nota = (x, s) => (nome(x) === s ? 0 : nome(x).startsWith(s) ? 1 : 2);
      return { titulo: 'Bairro', dica: porDistancia() ? 'Enter pula' : l.length ? 'Digite o número ou parte do nome' : vazio,
        sugestoes: t => { const s = semAcento(t).trim(), n = l.filter(x => String(x.codigo) === s); return n.length ? n : l.filter(x => semAcento(x.rot).includes(s)).sort((a, b) => nota(a, s) - nota(b, s)); },
        enter: t => (porDistancia() && !t.trim() ? ir('referencia') : l.length ? 'Escolha um bairro da lista.' : vazio) };
    },
    referencia: () => campoEndereco('referencia', 'Ponto de referência', fimDoEndereco, false),
    km: () => ({ titulo: 'Distância em km', dica: Number(rasc().distanciaKm) > 0 && foraDaArea(rasc()) ? `Da última vez foram ${num(rasc().distanciaKm)} km, que hoje está fora da área` : 'Ela define a taxa', enter: t => {
      if (!db.faixas.length) return 'Cadastre as faixas de distância em Taxas de entrega.';
      const n = numero(t); if (!(n > 0)) return 'Digite a distância. Ex.: 2,5';
      const r = rasc(), antes = r.distanciaKm; r.distanciaKm = n;
      const x = taxaBase(r); if (!x || x.fora) { r.distanciaKm = antes; return `${num(n)} km está fora da área de entrega.`; }
      return fimDoEndereco();
    } }),

    item: () => ({
      titulo: 'Código ou nome do prato', dica: rasc().itens.length ? (ehMesa(rasc()) ? `Enter sem digitar: lança na mesa ${rasc().mesa}` : 'Enter sem digitar: vai para o pagamento') : '4 = um prato · 4/7 = meio a meio · 2*4 = duas unidades',
      sugestoes: sugestoesDePrato,
      antes: (t, l) => { const c = lerCodigo(t); return c && c.codigos.length === 1 && l.length > 1 ? `Há ${l.length} com o número ${c.codigos[0]}. Escolha com as setas.` : ''; },
      enter: t => {
        if (!t.trim() && ehMesa(rasc()) && rasc().itens.length) return ACOES.confirmarPedido() || '';
        if (!t.trim()) return rasc().itens.length ? ir('pagamento') : 'Coloque pelo menos um item.';
        const c = lerCodigo(t), faltam = c ? c.codigos.filter(n => !pratosDoCodigo(n).length) : [];
        if (faltam.length) return db.cardapio.some(codigoDe) ? `Não há prato com o código ${faltam.join(' e ')}.` : 'Os pratos ainda não têm código. Numere em Cardápio, ou digite o nome.';
        return 'Nenhum prato encontrado.';
      }
    }),
    tamanho: () => ({ titulo: `${P.ctx.m.p.nome}: tamanho`, opcoes: tamanhosPossiveis(P.ctx.m.sabores.map(id => buscarPor('cardapio', id))).map(t => ({ rot: t.nome, sub: brl(precoMontado({ ...P.ctx.m, tam: t.nome })), acao: () => { P.ctx.m.tam = t.nome; return seguirItem(); } })) }),
    escolha: () => {
      const e = escolhasDoPrato(P.ctx.m.p)[P.ctx.escolha], gravar = v => { e.gravar(P.ctx.m, v); P.ctx.escolha++; return seguirItem(); };
      return { titulo: `${P.ctx.m.p.nome}: ${e.nome}`, varias: true,
        dica: regraTexto(e) + (e.max > 1 ? ' · mais de uma: separe com espaço (1 3)' : '') + (e.min ? '' : ' · Enter pula'),
        opcoes: e.itens.map(x => ({ rot: x.rot, sub: x.sub, acao: () => (e.min > 1 ? `Escolha ${e.min}. Digite os números separados por espaço.` : gravar([x.valor])) })),
        enter: t => {
          const ns = [...new Set(t.trim().split(/[\s,;+]+/).filter(Boolean).map(Number))];
          if (e.min && !e.itens.length) return 'Nenhum item disponível nesta escolha. Volte com Esc e escolha outro prato.';
          if (!ns.length) return e.min ? 'Esta escolha é obrigatória.' : gravar([]);
          if (ns.some(n => !e.itens[n - 1])) return 'Digite só números da lista.';
          if (ns.length < e.min) return `Escolha pelo menos ${e.min}.`;
          if (ns.length > e.max) return `Escolha no máximo ${e.max}.`;
          return gravar(ns.map(n => e.itens[n - 1].valor));
        } };
    },
    qtd: () => ({ titulo: `${P.ctx.m.p.nome}: quantidade`, dica: 'Enter: 1', enter: t => {
      const n = t.trim() ? Number(t) : 1;
      if (!Number.isInteger(n) || n < 1 || n > 999) return 'Digite um número inteiro de 1 a 999.';
      P.ctx.m.qtd = n;
      return colocarItem();
    } }),

    obs: () => {
      const r = rasc(), u = P.ctx.ultimo, alvo = P.ctx.m || (u && r.itens[u.n]) || r.itens.at(-1);
      return { titulo: `Observação: ${P.ctx.m ? P.ctx.m.p.nome : alvo.nome}`, dica: alvo.obs ? `Agora: "${alvo.obs}". Enter sem digitar apaga.` : 'Ex.: sem cebola', enter: t => {
        const obs = t.trim();
        // As unidades acabaram de somar numa linha antiga: a observação vale só para elas, numa linha própria.
        if (obs && !P.ctx.m && u && u.somou && r.itens[u.n] === alvo && alvo.qtd > u.somou) {
          alvo.qtd -= u.somou; r.itens.push({ ...alvo, qtd: u.somou, obs }); P.ctx.ultimo = { n: r.itens.length - 1, somou: 0 };
        } else alvo.obs = obs;
        retornar();
      } };
    },
    obsPedido: () => ({ titulo: 'Observação do pedido', dica: rasc().obs ? `Agora: "${rasc().obs}". Enter sem digitar apaga.` : 'Ex.: entregar no portão de trás', enter: t => { rasc().obs = t.trim(); retornar(); } }),
    tirar: () => ({ titulo: 'Tirar qual item?', opcoes: rasc().itens.map((i, n) => ({ rot: `${num(i.qtd)}x ${i.nome}`, sub: [...detalheItemLinhas(i), i.obs].filter(Boolean).join(' · ') || brl(i.preco * i.qtd), acao: () => {
      const r = rasc(); r.itens.splice(n, 1); P.ctx.ultimo = null; refazerDesconto(r); revalidarCupom(r); if (r.itens.length || P.ctx.m) retornar(); else ir('item', { voltas: [] });
    } })) }),
    desconto: () => ({ titulo: 'Desconto', dica: 'Em reais (10) ou em % (10%). Zero tira o desconto', enter: t => {
      const r = rasc(), pct = /%\s*$/.test(t), n = numero(t.replace('%', ''));
      if (!(n >= 0)) return 'Digite um valor. Ex.: 10 ou 10%';
      if (!n) { r.desconto = 0; r.descontoPct = 0; r.motivoAjuste = ''; return retornar(); }
      calcularTotais(r);
      const v = pct ? arred(r.subtotal * n / 100) : n;
      if (v > r.subtotal + Number(r.taxaEntrega || 0)) return 'O desconto é maior que o pedido.';
      ir('motivo', { desconto: v, descontoPct: pct ? n : 0 });
    } }),
    motivo: () => ({ titulo: `Motivo do desconto de ${brl(P.ctx.desconto)}`, enter: t => { if (!t.trim()) return 'O motivo é obrigatório.'; Object.assign(rasc(), { desconto: P.ctx.desconto, descontoPct: P.ctx.descontoPct, descontoCalculado: P.ctx.desconto, motivoAjuste: t.trim() }); calcularTotais(rasc()); retornar(); } }),
    preco: () => ({ titulo: 'Consultar preço', dica: 'Código ou nome. Enter volta', sugestoes: t => {
      const c = lerCodigo(t); if (!t.trim()) return [];
      const pratos = c ? c.codigos.flatMap(pratosDoCodigo) : acharPratos(t), linhas = pratos.map(p => linhaPrato(p, () => retornar()));
      // Meio a meio: primeiro o preço da pizza dividida, depois o de cada sabor.
      if (c && c.codigos.length > 1 && pratos.length === c.codigos.length && pratos.every(p => p.categoria === pratos[0].categoria && !ehCombo(p))) {
        const ts = tamanhosPossiveis(pratos).map(x => `${x.nome} ${brl(precoMontado({ p: pratos[0], tam: x.nome, sabores: pratos.map(p => p.id), etapas: {}, ops: {}, qtd: 1, obs: '' }))}`);
        if (ts.length) linhas.unshift({ codigo: c.codigos.join('/'), rot: pratos.map(p => `${fracao(pratos.length)} ${p.nome}`).join(' + '), sub: ts.join(' · '), acao: () => retornar() });
      }
      return linhas;
    }, enter: () => retornar() }),

    pagamento: () => ({ titulo: `Pagamento: ${brl(arred(totalDo(rasc()) - (Number(rasc().acrescimoForma) || 0)))}`, dica: 'Número da forma e Enter', opcoes: opcoesDePagamento() }),
    cupom: () => ({ titulo: 'Código do cupom', enter: t => {
      const r = rasc(), cod = normCupom(t); if (!cod) return 'Digite o código.';
      calcularTotais(r); const e = erroCupom(cod, r); if (e) return e;
      r.cupomCodigo = cupomPorCodigo(cod).codigo; ir('pagamento');
    } }),
    forma1: () => ({ titulo: 'Primeira forma de pagamento', opcoes: formasDoTipo(rasc().tipo).map(x => ({ rot: x, acao: () => ir('forma2', { forma1: x }) })) }),
    forma2: () => ({ titulo: `${P.ctx.forma1} e mais qual?`, opcoes: formasDoTipo(rasc().tipo).filter(x => x !== P.ctx.forma1).map(x => ({ rot: x, acao: () => { Object.assign(rasc(), { forma: P.ctx.forma1, forma2: x, valor2: 0, trocoPara: 0 }); ir('valor1'); } })) }),
    valor1: () => ({ titulo: `Quanto em ${rasc().forma}?`, dica: `O resto de ${brl(totalDo(rasc()))} fica em ${rasc().forma2}`, enter: t => {
      const r = rasc(), n = numero(t), total = totalDo(r);
      if (!(n > 0) || n >= total) return `Digite um valor menor que ${brl(total)}.`;
      P.ctx.valor1 = n;
      r.valor2 = arred(total - n);
      ir(emDinheiro(r) > 0 ? 'troco' : 'confirmar');
    } }),
    troco: () => ({ titulo: 'Troco para quanto?', dica: `Em dinheiro: ${brl(emDinheiro(rasc()))}. Enter sem digitar: não precisa`, enter: t => {
      const r = rasc(), n = t.trim() ? numero(t) : 0;
      if (Number.isNaN(n)) return 'Digite um valor. Ex.: 100';
      if (n && n < emDinheiro(r)) return `É menos que os ${brl(emDinheiro(r))} em dinheiro.`;
      r.trocoPara = n; ir('confirmar');
    } }),
    confirmar: () => {
      const r = rasc(), t = totalDo(r), troco = Number(r.trocoPara) - emDinheiro(r);
      return { titulo: `${r.editandoId ? 'Salvar' : 'Confirmar'} o pedido de ${brl(t)}?`, dica: `${pagamentoTexto(r)}${Number(r.trocoPara) && troco > 0 ? ` · levar ${brl(troco)} de troco` : ''}`, padrao: 1,
        opcoes: [{ rot: r.editandoId ? 'Salvar (Enter)' : `Confirmar (Enter)`, sub: !r.editandoId && db.config.imprimirAoConfirmar ? 'imprime a comanda' : '', acao: () => { const f = pendencia(r); if (f) return ir(f); return ACOES.confirmarPedido() || (P.passo === 'confirmar' && janela.open ? 'O desconto precisa da senha do gerente.' : ''); } },
          { rot: 'Trocar o pagamento', acao: () => ir('pagamento') }, { rot: 'Colocar mais itens', acao: () => ir('item') }] };
    },

    receber: () => ({ titulo: 'Número do pedido', dica: abertos().length ? 'Ou parte do nome do cliente' : 'Nenhum pedido em andamento', soNumeroExato: true,
      sugestoes: t => { const s = semAcento(t).trim(); return abertos().filter(p => !s || (/^[a-z]?\d+$/.test(s) ? numeroDe(p).toLowerCase().startsWith(s) : semAcento(nomeDoPedido(p)).includes(s))).sort((a, b) => (String(b.numero) === s) - (String(a.numero) === s)).slice(0, 10).map(linhaPedido); },
      enter: t => (t.trim() ? 'Nenhum pedido em andamento com esse número ou nome.' : 'Digite o número do pedido.') }),
    pedido: () => {
      const p = pedidoAtual(), prox = proximaEtapa(p), visto = retrato(p);
      return { titulo: `Pedido nº ${numeroDe(p)}: ${nomeDoPedido(p)}`, dica: `${p.status} · ${brl(p.total)} em ${formasDoPedido(p)}`, opcoes: [
        ...(loginSemCaixa() ? [] : [{ rot: `Receber e finalizar: ${brl(p.total)} em ${formasDoPedido(p)}`, acao: () => avancar('Finalizado', visto) }]),
        ...(prox && prox !== 'Finalizado' ? [{ rot: rotuloAvancar(prox), acao: () => avancar(prox, visto) }] : []),
        { rot: 'Trocar a forma de pagamento', acao: () => { guardado = rascunhoComecado() && !estado.rascunho.editandoId ? estado.rascunho : null; estado.rascunho = rascunhoDoPedido(pedidoAtual()); ir('pagamento'); } },
        { rot: 'Imprimir a via do cliente', acao: () => { ACOES.imprimirPedido({ dataset: { id: p.id, via: 'conta' } }); } },
        { rot: 'Outro pedido', acao: () => ir('receber') }] };
    },
    entregador: () => ({ titulo: `Quem entrega o pedido nº ${numeroDe(pedidoAtual())}?`, dica: entregadoresAtivos().length ? '' : 'Cadastre um entregador em Funcionários e prestadores.',
      opcoes: entregadoresAtivos().map(x => ({ rot: x.nome, acao: () => avancar(P.ctx.destino, '', x.id) })) }),
    finalizar: () => { const p = pedidoAtual(), visto = retrato(p); return { titulo: `Receber ${brl(p.total)} em ${formasDoPedido(p)}?`, dica: `Pedido nº ${numeroDe(p)}: ${nomeDoPedido(p)}. Enter confirma, Esc volta`, padrao: 1, opcoes: [{ rot: 'Receber e finalizar (Enter)', acao: () => avancar('Finalizado', visto, P.ctx.entregadorId, true) }] }; }
  };
  function comecarEndereco() { const r = rasc(); r.endereco = novoRascunho().endereco; r.distanciaKm = 0; aplicarBairro(r); ir('rua'); }

  /* ---------- 8. Desenho ---------- */
  // O pedido pode ter sido confirmado, apagado ou trocado em outra tela, ou por outro aparelho: aí a tela recomeça.
  // Devolve true quando recomeçou.
  function conferir() {
    const rascunho = estado.rascunho || null;
    const sumiu = montando() && P.passo !== 'inicio' && (!rascunho || rascunho !== P.rasc);
    if (NA_CONTA.includes(P.passo) && !(pedidoAtual() && pedidoAberto(pedidoAtual()))) { // fechada, juntada ou liberada
      const p = pedidoAtual();
      P = novo(); P.passo = 'mesa';
      if (!janela.open) P.erro = `A conta${p ? ' da mesa ' + p.mesa : ''} já não está aberta: foi fechada, juntada ou cancelada em outro computador.`; // com a janela aberta, foi a própria pessoa
      return true;
    }
    const pedidoSumiu = ['pedido', 'entregador', 'finalizar'].includes(P.passo) && !(pedidoAtual() && pedidoAberto(pedidoAtual()));
    if (!sumiu && !pedidoSumiu) return false;
    const p = pedidoSumiu && pedidoAtual();
    P = novo();
    if (pedidoSumiu) { P.passo = 'receber'; P.erro = p ? `O pedido nº ${numeroDe(p)} já está ${p.status.toLowerCase()}: foi mudado em outro computador ou no quadro.` : 'O pedido foi apagado em outro computador.'; }
    return true;
  }
  let atual = null, mostrada = []; // o passo e a lista que estão na tela: é ela que vale para Enter, setas e clique
  function listaDoPasso() {
    if (atual.opcoes) return atual.opcoes.map((o, i) => ({ ...o, codigo: i + 1 }));
    return atual.sugestoes ? atual.sugestoes(P.texto) : [];
  }
  function listaHTML() {
    const l = mostrada = listaDoPasso(), marcar = marcadaVale(), mesma = o => o && o.rot + '|' + o.codigo;
    // Entrou um pedido na lista enquanto a pessoa escolhia com as setas: a marca acompanha a linha.
    if (P.setas && P.linha && !P.andou) { const i = l.findIndex(o => mesma(o) === P.linha); if (i >= 0) P.marcada = i; }
    P.marcada = Math.min(P.marcada, Math.max(0, l.length - 1));
    P.linha = P.setas ? mesma(l[P.marcada]) : ''; P.andou = false;
    return l.map((o, i) => `<button type="button" class="rapido-opcao ${marcar && i === P.marcada ? 'marcada' : ''}" data-acao="rapidoOpcao" data-i="${i}">
      ${o.codigo !== undefined && o.codigo !== '' ? `<kbd>${esc(o.codigo)}</kbd>` : ''}<b>${esc(o.rot)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('');
  }
  // A linha marcada só é usada com Enter se a pessoa digitou algo (sugestões) ou andou com as setas.
  const marcadaVale = () => !!P.setas || !!(!P.duvida && atual.sugestoes && P.texto.trim());
  PAGINAS.rapido = function () {
    conferir();
    atual = PASSOS[P.passo]();
    const r = montando() ? rasc() : null;
    const trilha = r ? [r.editandoId ? 'Trocar pagamento' : ehMesa(r) ? `Mesa ${r.mesa}` : r.tipo, r.editandoId || ehMesa(r) ? '' : rotuloCanal(r.canal), r.clienteId ? nomeCliente(r.clienteId) : r.nomeAvulso || (P.ctx.novo && P.ctx.novo.nome)].filter(Boolean).join(' · ') : 'Caixa rápido';
    const rodape = Object.keys(TECLAS).filter(k => k !== 'abrir' && (NA_CONTA.includes(P.passo) ? ['desfazer', 'conta'].includes(k) || (k === 'tirar' && P.passo === 'contaMesa') : r ? k !== 'conta' && !(ehMesa(r) && ['desconto', 'canal'].includes(k)) : ['precos', 'desfazer'].includes(k)));
    return `<div class="rapido">
      <div class="rapido-topo"><span>${esc(trilha)}</span>${window.navigator.onLine ? '' : '<small>Sem internet: vendendo normalmente</small>'}</div>
      <label class="rapido-titulo" for="rapidoEntrada">${esc(atual.titulo)}</label>
      <input id="rapidoEntrada" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(P.texto)}" aria-describedby="rapidoErro">
      <p id="rapidoErro" class="${P.erro ? 'rapido-erro' : 'rapido-dica'}" role="${P.erro ? 'alert' : 'note'}">${esc(P.erro || atual.dica || '')}</p>
      <div class="rapido-lista" id="rapidoLista">${listaHTML()}</div>
      <div class="rapido-teclas">${rodape.map(k => `<button type="button" data-acao="rapidoTecla" data-k="${k}"><kbd>${teclaDe(k)}</kbd> ${TECLAS[k][1]}</button>`).join('')}
        <button type="button" data-acao="rapidoTecla" data-k="desfazer"><kbd>Esc</kbd> Voltar</button>
        ${!r && paginaPermitida('configuracoes') ? '<button type="button" data-acao="rapidoTrocarTeclas">Trocar as teclas</button>' : ''}</div>
    </div>`;
  };
  function resumoHTML() {
    if (['pedido', 'entregador', 'finalizar', ...NA_CONTA].includes(P.passo)) return detalhePedido(pedidoAtual());
    const fechado = P.passo === 'caixa' && estado.selecionado && estado.selecionado.tipo === 'caixas' && buscarPor('caixas', estado.selecionado.id);
    if (fechado) return detalheCaixa(fechado); // acabou de fechar: a conferência
    if (!montando()) {
      const l = abertos().slice(0, 12);
      return `<div class="detalhes-topo"><h2>Em andamento</h2></div><div class="lista-mini">${l.map(p => `<div class="item-mini"><span class="codigo-prato">${numeroDe(p)}</span><div class="info"><b>${esc(nomeDoPedido(p))}</b><small>${esc(p.tipo)} · ${esc(p.status)}</small></div><span class="val">${brl(p.total)}</span></div>`).join('') || '<p class="vazio">Nenhum pedido em andamento.</p>'}</div>`;
    }
    const r = rasc(), c = r.clienteId && buscarPor('clientes', r.clienteId), e = r.tipo === 'Delivery' ? enderecoTexto(r.endereco) : '';
    return `<div class="detalhes-topo"><h2>${ehMesa(r) ? 'Mesa ' + esc(r.mesa) : 'Pedido'}</h2></div>
      ${c || r.nomeAvulso ? `<div class="cliente-escolhido"><div><b>${esc(c ? c.nome : r.nomeAvulso)}</b>${esc([c && c.telefone, e, r.endereco && e && r.endereco.referencia].filter(Boolean).join(' · '))}${c && c.preferencias ? `<br><small>⚠ ${esc(c.preferencias)}</small>` : ''}</div></div>` : ''}
      <h3>Itens</h3><div class="lista-mini">${r.itens.map(i => `<div class="item-carrinho"><div class="linha1"><b>${num(i.qtd)}x ${esc(i.nome)}${detalheItemHTML(i)}</b><span class="val">${brl(i.preco * i.qtd)}</span></div>${i.obs ? `<small>obs.: ${esc(i.obs)}</small>` : ''}</div>`).join('') || '<p class="vazio" style="padding:14px">Nenhum item ainda.</p>'}</div>
      <div class="resumo-linhas">${totaisCarrinhoHTML(r)}</div>${r.obs ? `<p class="ajuda">Obs. do pedido: ${esc(r.obs)}</p>` : ''}${r.motivoAjuste ? `<p class="ajuda">Desconto: ${esc(r.motivoAjuste)}</p>` : ''}`;
  }
  const detalhesAnterior = desenharDetalhes;
  desenharDetalhes = function () {
    if (estado.pagina !== 'rapido') return detalhesAnterior();
    document.getElementById('detalhes').innerHTML = resumoHTML();
  };
  // O cursor fica sempre no campo: quem está no caixa não precisa do mouse.
  function focar() {
    const el = document.getElementById('rapidoEntrada');
    if (!el || janela.open || papelAtual() === 'bloqueado') return;
    el.focus({ preventScroll: true });
    // Resposta recusada fica selecionada: o próximo número digitado entra no lugar dela, sem grudar.
    if (P.erro && !P.continua) el.select(); else el.setSelectionRange(el.value.length, el.value.length);
  }
  const renderizarAnterior = renderizar;
  renderizar = function () { renderizarAnterior(); if (estado.pagina === 'rapido') focar(); };
  janela.addEventListener('close', () => { if (estado.pagina === 'rapido') {
    const tipo = P.aoAbrirCaixa; P.aoAbrirCaixa = '';
    // Abriu o caixa porque ia lançar um pedido: segue para ele.
    setTimeout(() => { P.erro = ''; if (tipo) P.texto = ''; if (tipo && P.passo === 'inicio' && !precisaAbrirCaixa()) fazer(() => comecar(tipo)); else desenhar(); }, 0);
  } });
  // Pedidos lançados em outros aparelhos aparecem sozinhos (se ninguém estiver digitando).
  setInterval(() => { if (estado.pagina === 'rapido' && !P.texto && !P.erro && !P.setas && !janela.open) desenhar(); }, 10000);
  const irParaAnterior = irPara;
  let aoSair = '';
  irPara = function (pagina) {
    if (estado.pagina === 'rapido' && pagina !== 'rapido') aoSair = JSON.stringify(estado.rascunho || null);
    if (pagina === 'rapido' && estado.pagina !== 'rapido') {
      if (!montando()) estado.selecionado = null;
      // O pedido mudou na outra tela: desfazer a partir das fotos antigas apagaria o que foi feito lá.
      else if (aoSair !== JSON.stringify(estado.rascunho || null)) { P.fotos = []; P.ctx.ultimo = null; }
    }
    return irParaAnterior(pagina);
  };

  /* ---------- 9. Teclado e cliques ---------- */
  function enter() {
    const l = mostrada, t = P.texto.trim(), usarSetas = P.setas; P.setas = false; P.duvida = false;
    if (usarSetas && l[P.marcada]) return fazer(l[P.marcada].acao);
    if (atual.sugestoes) {
      const iguais = t ? l.filter(x => String(x.codigo).toLowerCase() === t.toLowerCase()) : [], alvo = iguais[0] || (t && !(atual.soNumeroExato && /^\d+$/.test(t)) && l[0]);
      const duvida = iguais.length > 1 ? `Há ${iguais.length} com o número ${t}. Escolha com as setas.` : t && atual.antes ? atual.antes(t, l) : '';
      P.duvida = !!duvida;
      return fazer(duvida ? () => duvida : alvo ? alvo.acao : () => atual.enter(P.texto));
    }
    if (atual.opcoes) {
      const n = t ? Number(t) : atual.padrao;
      if (l[n - 1]) return fazer(l[n - 1].acao);
      if (!atual.enter) return fazer(() => (l.length ? 'Digite um número da lista.' : atual.dica || 'Não há opções.'));
    }
    return fazer(() => atual.enter(P.texto));
  }
  document.addEventListener('input', e => {
    if (e.target.id !== 'rapidoEntrada') return;
    Object.assign(P, { texto: e.target.value, marcada: 0, setas: false, duvida: false });
    if (P.erro) { P.erro = ''; const el = document.getElementById('rapidoErro'); el.className = 'rapido-dica'; el.textContent = atual.dica || ''; }
    document.getElementById('rapidoLista').innerHTML = listaHTML();
  });
  document.addEventListener('keydown', e => {
    if (papelAtual() === 'bloqueado' || janela.open || e.ctrlKey || e.altKey || e.metaKey || typeof db !== 'object' || !db) return;
    const acao = Object.keys(TECLAS).find(k => teclaDe(k) === e.key);
    if (acao === 'abrir' && paginaPermitida('rapido')) { e.preventDefault(); if (estado.pagina !== 'rapido') irPara('rapido'); return; }
    if (estado.pagina !== 'rapido') return;
    if (acao) { e.preventDefault(); if (!e.repeat && ATALHOS[acao]) { P.setas = false; ATALHOS[acao](); } return; }
    if (TECLAS_LIVRES.includes(e.key)) { e.preventDefault(); return; } // no navegador, F5 recarregaria a página e o pedido se perderia
    const campo = document.getElementById('rapidoEntrada'), noCampo = document.activeElement === campo;
    if (e.key === 'Escape') { e.preventDefault(); if (P.texto) { P.texto = ''; P.erro = ''; desenhar(); } else voltar(); return; }
    if (!noCampo) { if (e.key.length === 1 && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) focar(); return; }
    // e.repeat: Enter segurado não confirma várias perguntas de uma vez.
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) enter(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const n = mostrada.length; if (!n) return;
      e.preventDefault();
      const estava = marcadaVale();
      P.marcada = estava ? (P.marcada + (e.key === 'ArrowDown' ? 1 : -1) + n) % n : e.key === 'ArrowDown' ? 0 : n - 1;
      P.setas = true; P.andou = true; P.duvida = false;
      document.getElementById('rapidoLista').innerHTML = listaHTML();
      document.querySelector('.rapido-opcao.marcada').scrollIntoView({ block: 'nearest' });
    }
  });
  Object.assign(ACOES, {
    rapidoOpcao: el => { const o = mostrada[Number(el.dataset.i)]; P.setas = false; P.duvida = false; if (o) fazer(o.acao); },
    rapidoTecla: el => { P.setas = false; ATALHOS[el.dataset.k](); focar(); },
    rapidoTrocarTeclas: () => {
      if (!paginaPermitida('configuracoes')) return;
      janelaPersonalizada('Trocar as teclas do Caixa rápido', Object.keys(TECLAS).map(k => `<div class="campo"><label for="tecla-${k}">${TECLAS[k][1]}</label><select id="tecla-${k}">${TECLAS_LIVRES.map(t => `<option ${t === teclaDe(k) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`).join(''), 'Salvar', () => {
        const novas = Object.fromEntries(Object.keys(TECLAS).map(k => [k, document.getElementById('tecla-' + k).value]));
        if (new Set(Object.values(novas)).size < Object.keys(novas).length) return 'Duas ações estão com a mesma tecla.';
        db.config.teclas = novas; salvar(); avisar('Teclas salvas para o restaurante todo.');
      });
    }
  });
  window.Rapido = {
    // Chamado pelo app.js quando o pedido foi gravado.
    // Trocou o pagamento de um pedido que ia receber: volta para ele. Pedido novo: volta ao começo.
    confirmado(p) { const trocou = P.rasc && P.rasc.editandoId === p.id; P = novo(); criado = ''; if (trocou) ir('pedido', { pedidoId: p.id }); },
    // O pedido que estava começado antes de trocar o pagamento de outro (o app.js coloca de volta).
    pedidoGuardado() { const g = guardado; guardado = null; return g; },
    // Modo balcão: entrou outra pessoa. O pedido pela metade continua; o resto recomeça.
    outraPessoa() { if (montando()) Object.assign(P, { texto: '', erro: '', setas: false }); else P = novo(); }
  };

  /* ---------- 10. Menu ---------- */
  MENU.splice(MENU.findIndex(m => m[0] === 'pedidos'), 0, ['rapido', 'Caixa rápido', 'caixa']);
})();
