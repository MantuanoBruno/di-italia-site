/* =====================================================================
   garcom.js  ·  Tela do garçom, no navegador do celular
   ---------------------------------------------------------------------
   Esta página vem do computador do caixa e só conversa com ele (programa/src/rede.ts e crm/js/rede.js).

   Como um pedido é enviado:
     1. Os itens ficam num RASCUNHO da mesa, guardado no celular (fechar a página não perde).
     2. "Enviar" troca o rascunho por um ENVIO na fila, com um número que não se repete (uid).
     3. A fila tenta entregar ao caixa até conseguir. Só quando ele responde que gravou aparece "Enviado".
        Se a resposta se perder, o envio vai de novo com o mesmo uid, e o caixa não grava duas vezes.
     4. Se o caixa recusar (ex.: prato esgotado), os itens voltam para o rascunho, com o motivo.
   ===================================================================== */
'use strict';
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const hora = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// (crypto.randomUUID não existe em páginas http; getRandomValues existe.)
const novoUid = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

/* ---------- 1. O que fica guardado no celular ---------- */
const CHAVE = 'garcom';
const vazio = () => ({ chave: '', sessao: '', nome: '', cardapio: null, rascunhos: {}, fila: [] });
let G = vazio();
let semEspaco = false; // o que está na memória é mais novo do que o guardado
function lerGuardado() { if (semEspaco) return; try { G = { ...vazio(), ...JSON.parse(localStorage.getItem(CHAVE) || '{}') }; } catch (e) { /* começa do zero */ } }
lerGuardado();
// Duas abas abertas no mesmo celular: a que ficou para trás lê o que a outra gravou, para não apagar a fila dela.
window.addEventListener('storage', e => { if (e.key === CHAVE) { lerGuardado(); mostrarAviso(); } });
function guardar() {
  try { localStorage.setItem(CHAVE, JSON.stringify(G)); semEspaco = false; }
  catch (e) { semEspaco = true; recado('O celular está sem espaço: não feche esta página antes de enviar.', true); }
}

/* ---------- 2. Conversa com o caixa ---------- */
let semContato = '';
class Falha extends Error { constructor(mensagem, codigo) { super(mensagem); this.codigo = codigo; } }
// Devolve a resposta do caixa. Sem contato, dá Falha com código 'rede'.
async function pedir(acao, dados = {}) {
  let r, corpo;
  const corte = new AbortController(), prazo = setTimeout(() => corte.abort(), 20000); // (AbortSignal.timeout não existe em celular antigo)
  try {
    r = await fetch('/api/' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Garcom': '1', 'X-Aparelho': G.chave, 'X-Sessao': G.sessao }, body: JSON.stringify(dados), signal: corte.signal });
    corpo = await r.json();
  } catch (e) { contato(false); throw new Falha('Sem contato com o caixa.', 'rede'); }
  finally { clearTimeout(prazo); }
  if (r.status >= 500) { contato(false, corpo.erro); throw new Falha(corpo.erro || 'O caixa não respondeu.', 'rede'); }
  contato(true);
  if (!r.ok) {
    if (corpo.codigo === 'aparelho') { G.chave = ''; G.sessao = ''; guardar(); ir('parear'); }
    if (corpo.codigo === 'pin') { G.sessao = ''; guardar(); if (T.nome !== 'pin') ir('pin'); }
    throw new Falha(corpo.erro, corpo.codigo);
  }
  if (corpo.esperando && T.nome !== 'esperando') { ir('esperando'); throw new Falha('Esperando a autorização.', 'esperando'); }
  return corpo;
}
function contato(tem, motivo) {
  semContato = tem ? '' : motivo || 'Sem contato com o caixa. Confira se o celular está no Wi-Fi do restaurante.';
  mostrarAviso();
}
function mostrarAviso() {
  const n = G.fila.length, el = $('avisoRede'), voltou = comErro();
  el.hidden = !(semContato || n || voltou.length);
  el.textContent = [n ? (n === 1 ? '1 pedido AINDA NÃO foi enviado.' : `${n} pedidos AINDA NÃO foram enviados.`) + ' Não feche esta página.' : '',
    voltou.length ? `NÃO ENVIADO: mesa ${voltou.map(r => r.mesa).join(', ')}. Toque para ver.` : '', semContato].filter(Boolean).join(' ');
  document.documentElement.style.setProperty('--faixa', el.offsetHeight + 'px'); // o cabeçalho fixo fica logo abaixo da faixa
}
const comErro = () => Object.values(G.rascunhos).filter(r => r.erro && r.itens.length);
let timerRecado;
function recado(texto, ruim = false) {
  const el = $('recado');
  el.textContent = texto; el.className = 'mostrar' + (ruim ? ' ruim' : '');
  clearTimeout(timerRecado); timerRecado = setTimeout(() => { el.className = ''; }, ruim ? 6000 : 3000);
}

/* ---------- 3. Fila de envio ---------- */
let enviando = false, timerFila;
async function enviarFila() {
  if (enviando || !G.fila.length || !G.sessao) return;
  enviando = true; clearTimeout(timerFila);
  try {
    while (G.fila.length) {
      const e = G.fila[0], r = await pedir('lancar', e.dados);
      if (r.tentarDeNovo) { contato(false, r.erro); throw new Falha(r.erro, 'rede'); }
      if (!G.fila.some(x => x.dados.uid === e.dados.uid)) continue; // outra aba já resolveu este
      G.fila = G.fila.filter(x => x.dados.uid !== e.dados.uid);
      if (r.erro) devolver(e, r); else recado(`✓ Enviado para a mesa ${r.mesa}`);
      guardar(); mostrarAviso();
      if (T.nome === 'enviando' && T.uid === e.dados.uid) { if (r.erro) ir('carrinho', { mesa: e.mesa, contaId: e.dados.contaId }); else ir('conta', { id: r.id, mesa: r.mesa }); }
      else if (['mesas', 'conta', 'carrinho'].includes(T.nome)) { if (r.erro) desenhar(); atualizar(); }
    }
  } catch (erro) { if (!(erro instanceof Falha)) throw erro; }
  finally {
    enviando = false; mostrarAviso();
    if (T.nome === 'enviando') desenhar();
    if (G.fila.length && G.sessao) timerFila = setTimeout(enviarFila, 3000);
  }
}
// Põe os itens de um rascunho em outra chave, junto com o que já houver nela. Nenhum recado se perde.
function juntarRascunho(k, r) {
  const d = G.rascunhos[k], recados = [r.obs, d && d.obs].filter(Boolean);
  G.rascunhos[k] = !d ? r : { ...d, itens: [...r.itens, ...d.itens], obs: [...new Set(recados)].join(' / ').slice(0, 200), nome: d.nome || r.nome, erro: r.erro || d.erro };
}
// A conta em que estes itens iam entrar fechou: eles passam para a conta que a recebeu ou para a mesa.
function soltarRascunho(contaId, erro, paraConta = '') {
  const r = G.rascunhos[contaId]; if (!r) return;
  delete G.rascunhos[contaId];
  if (T.contaId === contaId) T.contaId = paraConta;
  if (r.itens.length) juntarRascunho(chaveMesa(r.mesa, paraConta), { ...r, contaId: paraConta, erro });
  guardar();
}
// O caixa recusou: os itens voltam para o rascunho da mesa, com o motivo.
function devolver(e, r) {
  if (r.precos) e.rascunho.itens.forEach((i, n) => { i.preco = r.precos[n]; });
  if (r.codigo === 'fechada') { soltarRascunho(e.dados.contaId, r.erro); e.dados.contaId = ''; } // enviar de novo abre outra conta
  juntarRascunho(chaveMesa(e.mesa, e.dados.contaId), { ...e.rascunho, contaId: e.dados.contaId, erro: r.erro });
  recado(r.erro, true);
}
const chaveMesa = (mesa, contaId) => contaId || 'mesa:' + semAcento(mesa).trim();
function rascunho() {
  const k = chaveMesa(T.mesa, T.contaId);
  return G.rascunhos[k] || (G.rascunhos[k] = { mesa: T.mesa, contaId: T.contaId || '', pessoas: T.pessoas || 1, nome: '', obs: '', itens: [], erro: '' });
}
const totalDe = r => r.itens.reduce((s, i) => s + i.preco * i.qtd, 0), quantos = r => r.itens.reduce((s, i) => s + i.qtd, 0);
function enviarPedido() {
  const r = rascunho();
  if (!r.itens.length) return;
  const dados = { uid: novoUid(), autor: G.nome, mesa: r.mesa, contaId: r.contaId, pessoas: r.pessoas, nome: r.nome, obs: r.obs, itens: r.itens.map(({ pratoId, tam, sabores, ops, etapas, qtd, obs, preco }) => ({ pratoId, tam, sabores, ops, etapas, qtd, obs, preco })) };
  G.fila.push({ mesa: r.mesa, dados, rascunho: { ...r, erro: '' } });
  delete G.rascunhos[chaveMesa(r.mesa, r.contaId)];
  guardar(); // na fila antes de tentar: se a página fechar agora, nada se perde
  ir('enviando', { uid: dados.uid, mesa: r.mesa }); enviarFila();
}

/* ---------- 4. Telas ---------- */
let T = { nome: '' }, salao = null, conta = null, pessoas = null;
const topo = (titulo, sub = '', voltar = 'mesas') => `<header class="topo">${voltar ? `<button class="redondo" data-ir="${voltar}" aria-label="Voltar">←</button>` : ''}<div><h1>${esc(titulo)}</h1>${sub ? `<small>${sub}</small>` : ''}</div>`;
const TELAS = {
  parear: () => `<div class="centro"><h1>Garçom</h1><p>Para usar este celular, peça ao gerente para abrir <b>Este computador &gt; Colocar um celular</b> no caixa.</p>
    <label class="campo">Código que aparece no caixa<input id="codigo" class="codigo" inputmode="numeric" maxlength="6" autocomplete="off" value="${esc(T.codigo || '')}"></label>
    <label class="campo">Nome deste celular<input id="nomeCelular" maxlength="40" autocomplete="off" placeholder="Ex.: Celular da Ana"></label>
    <p class="erro" role="alert">${esc(T.erro || '')}</p><button class="btn pri" data-fazer="parear">Pedir autorização</button></div>`,
  esperando: () => '<div class="centro"><h1>Quase lá</h1><p>Agora o gerente precisa autorizar este celular na tela do caixa.</p><p>Esta página continua sozinha.</p></div>',
  pin: () => {
    if (!pessoas) return '<div class="centro"><p>Carregando...</p><button class="link" data-fazer="recarregarPessoas">Tentar de novo</button></div>';
    if (!T.pessoa) return `<div class="centro"><h1>Quem é você?</h1>${pessoas.length ? `<div class="pessoas">${pessoas.map(p => `<button class="btn" data-pessoa="${esc(p.id)}">${esc(p.nome)}</button>`).join('')}</div>` : '<p>Ninguém tem PIN ainda. No caixa, cadastre em <b>Equipe e acessos</b>.</p>'}<button class="link" data-fazer="recarregarPessoas">Atualizar a lista</button></div>`;
    return `<div class="centro"><h1>${esc(pessoas.find(p => p.id === T.pessoa).nome)}</h1><label class="campo">PIN<input id="pin" class="codigo" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label>
      <p class="erro" role="alert">${esc(T.erro || '')}</p><button class="btn pri" data-fazer="entrar" ${T.ocupado ? 'disabled' : ''}>${T.ocupado ? 'Conferindo...' : 'Entrar'}</button><button class="link" data-fazer="outraPessoa">Não sou eu</button></div>`;
  },
  mesas: () => {
    const s = salao, cab = topo('Mesas', esc(G.nome), '') + '<button class="redondo" data-fazer="sair" aria-label="Sair">⎋</button></header>';
    if (!s) return cab + '<p>Carregando...</p>';
    const comecada = (mesa, id) => (G.rascunhos[chaveMesa(mesa, id)] || { itens: [] }).itens.length;
    const cartao = c => `<button class="mesa ${c.pediu ? 'conta' : 'ocupada'} ${/^\d+$/.test(c.mesa) ? '' : 'nome'} ${comecada(c.mesa, c.id) ? 'comecada' : ''}" data-conta="${esc(c.id)}" data-mesa="${esc(c.mesa)}" aria-label="Mesa ${esc(c.mesa)}, ${brl(c.total)}"><b>${esc(c.mesa)}</b><small>${brl(c.total)}</small><small>${c.pediu ? 'pediu a conta' : esc(c.nome) || hora(c.desde)}</small></button>`;
    const numeradas = [];
    for (let n = 1; n <= s.quantidade; n++) {
      const l = s.contas.filter(c => mesma(c.mesa, n));
      numeradas.push(...(l.length ? l.map(cartao) : [`<button class="mesa ${comecada(n, '') ? 'comecada' : ''}" data-livre="${n}" aria-label="Mesa ${n}, livre"><b>${n}</b><small>livre</small></button>`]));
    }
    const outras = s.contas.filter(c => !/^\d+$/.test(c.mesa) || Number(c.mesa) > s.quantidade).map(cartao);
    return cab + (s.aviso ? `<p class="nota">${esc(s.aviso)}</p>` : '') + porEnviar() + `<div class="mesas">${outras.join('')}${numeradas.join('')}</div><button class="btn" data-ir="mesaNome">Outra mesa, com nome</button>`;
  },
  mesaNome: () => topo('Outra mesa') + `</header><label class="campo">Nome da mesa<input id="nomeMesa" maxlength="12" autocomplete="off" placeholder="Ex.: Varanda"></label><p class="erro" role="alert">${esc(T.erro || '')}</p><button class="btn pri" data-fazer="abrirNome">Continuar</button>`,
  pessoas: () => topo(`Mesa ${T.mesa}`, 'Mesa livre') + `</header><h2>Quantas pessoas?</h2><div class="pessoas">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<button class="btn" data-pessoas="${n}">${n}</button>`).join('')}</div>
    <label class="campo">Mais de 8<input id="quantas" type="number" inputmode="numeric" min="1" max="200"></label><button class="btn" data-fazer="quantas">Continuar</button>`,
  conta: () => {
    const c = conta, cab = topo(`Mesa ${T.mesa}`, c ? `${c.pessoas} pessoa(s)${c.nome ? ' · ' + esc(c.nome) : ''} · desde ${hora(c.desde)}` : '') + '</header>';
    if (!c) return cab + '<p>Carregando...</p>';
    const r = G.rascunhos[chaveMesa(c.mesa, c.id)];
    return cab + (r && r.itens.length ? `<p class="nota">Há ${quantos(r)} item(ns) começado(s) que ainda não foram enviados. <button class="btn" data-ir="carrinho">Ver e enviar</button></p>` : '') +
      `<button class="btn pri" data-ir="cardapio">+ Lançar itens</button><h2>Já pedido</h2>
      <div class="lista">${c.lista.map(i => `<button class="linha" data-item="${esc(i.id)}"><span><b>${i.qtd}× ${esc(i.nome)}</b><small>${[...i.detalhes, i.obs, hora(i.em) + (i.por ? ' · ' + i.por : '')].filter(Boolean).map(esc).join('<br>')}</small></span><span class="valor">${brl(i.preco * i.qtd)}</span></button>`).join('') || '<p>Nenhum item.</p>'}</div>
      <div class="totais"><div><span>Itens</span><span>${brl(c.subtotal)}</span></div>${c.servico ? `<div><span>Serviço</span><span>${brl(c.servico)}</span></div>` : ''}<div class="total"><span>Total</span><span>${brl(c.total)}</span></div></div>
      ${c.lista.length ? `<button class="btn" data-fazer="pedirConta" ${T.ocupado ? 'disabled' : ''}>🖨 ${c.pediu ? 'Imprimir a conta de novo' : 'Pedir a conta'}</button><p><small>Para cancelar um item, toque nele.</small></p>` : ''}`;
  },
  cancelar: () => {
    const i = conta && conta.lista.find(x => x.id === T.item);
    if (!i) return topo('Cancelar item', '', 'conta') + '</header><p>Este item já saiu da conta.</p>';
    return topo('Cancelar item', `Mesa ${esc(T.mesa)}`, 'conta') + `</header><p><b>${esc(i.nome)}</b></p>
      ${i.qtd > 1 ? `<label class="campo">Quantos (de ${i.qtd})<input id="cQtd" type="number" inputmode="numeric" min="1" max="${i.qtd}" value="${esc(T.qtd || 1)}"></label>` : ''}
      <label class="campo">Motivo<select id="cMotivo"><option value="">Escolha...</option>${conta.motivos.map(m => `<option ${m === T.motivo ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
      <label class="campo">Senha do gerente<input id="cSenha" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label>
      <p class="erro" role="alert">${esc(T.erro || '')}</p><button class="btn pri" data-fazer="cancelar" ${T.ocupado ? 'disabled' : ''}>Cancelar o item</button>`;
  },
  cardapio: () => {
    const r = rascunho(), c = G.cardapio;
    if (!c) return topo(`Mesa ${T.mesa}`) + '</header><p>Baixando o cardápio...</p>';
    if (!c.categorias.some(x => x.nome === T.categoria)) T.categoria = (c.categorias[0] || {}).nome;
    return topo(`Mesa ${T.mesa}`, T.contaId ? 'Lançar itens' : `${r.pessoas} pessoa(s)`, T.contaId ? 'conta' : 'mesas') + `</header>
      <input id="busca" class="busca" type="search" placeholder="Procurar prato ou código" autocomplete="off" value="${esc(T.busca || '')}">
      <nav class="categorias" ${T.busca ? 'hidden' : ''}>${c.categorias.map(x => `<button class="${x.nome === T.categoria ? 'ativa' : ''}" data-categoria="${esc(x.nome)}">${esc(x.emoji)} ${esc(x.nome)}</button>`).join('')}</nav>
      <div class="lista" id="pratos">${listaDePratos()}</div>${peDoPedido(r)}`;
  },
  montar: () => {
    const m = T.m, p = m.p, tam = p.tamanhos.find(t => t.nome === m.tam);
    const opcao = (tipo, grupo, valor, marcada, texto, extra = '') => `<label class="opcao"><input type="${tipo}" name="${esc(grupo)}" value="${esc(valor)}" ${marcada ? 'checked' : ''}><span>${esc(texto)}</span>${extra ? `<small>${extra}</small>` : ''}</label>`;
    const regra = g => (g.min > 0 ? (g.min === g.max ? `escolha ${g.max}` : `escolha de ${g.min} a ${g.max}`) : `opcional, até ${g.max}`);
    const grupo = (titulo, ajuda, dentro) => `<fieldset class="grupo"><legend>${esc(titulo)}</legend><small>${ajuda}</small>${dentro}</fieldset>`;
    return topo(p.nome, '', 'cardapio') + `</header>${p.descricao ? `<p class="descricao">${esc(p.descricao)}</p>` : ''}` +
      (p.tamanhos.length ? grupo('Tamanho', 'escolha 1', p.tamanhos.map(t => opcao('radio', 'tam', t.nome, t.nome === m.tam, t.nome, p.combo ? '' : brl(t.preco))).join('')) : '') +
      (tam && tam.sabores > 1 ? grupo('Sabores', `escolha até ${tam.sabores}`, saboresDe(p, m.tam).map(x => opcao('checkbox', 'sabor', x.id, m.sabores.includes(x.id), x.nome, brl(precoDoTamanho(x, m.tam)))).join('')) : '') +
      p.etapas.map((e, i) => grupo(e.nome, regra(e), e.itens.map(x => opcao(e.max === 1 && e.min === 1 ? 'radio' : 'checkbox', 'etapa:' + i, x.id, (m.etapas[i] || []).includes(x.id), x.nome)).join(''))).join('') +
      p.grupos.map(g => grupo(g.nome, regra(g), g.opcoes.map(o => opcao(g.max === 1 && g.min === 1 ? 'radio' : 'checkbox', 'grupo:' + g.id, o.nome, (m.ops[g.id] || []).includes(o.nome), o.nome, o.preco ? '+ ' + brl(o.preco) : '')).join(''))).join('') +
      `<label class="campo">Observação<input id="mObs" maxlength="200" autocomplete="off" placeholder="Ex.: sem cebola" value="${esc(m.obs)}"></label>
      <div class="qtd meio"><button data-mqtd="-1" aria-label="Diminuir">−</button><b>${m.qtd}</b><button data-mqtd="1" aria-label="Aumentar">+</button></div>
      <p class="erro" role="alert">${esc(T.erro || '')}</p><div class="pe"><button class="btn pri" data-fazer="colocar">Colocar no pedido · ${brl(precoDe(m) * m.qtd)}</button></div>`;
  },
  carrinho: () => {
    const r = rascunho();
    return topo(`Mesa ${T.mesa}`, 'Confira antes de enviar', 'cardapio') + `</header>${r.erro ? `<p class="nota alerta" role="alert">${esc(r.erro)}</p>` : ''}
      <div class="lista">${r.itens.map((i, n) => `<div class="item"><div class="linha"><div><b>${esc(i.nome)}</b><small>${i.detalhes.map(esc).join('<br>')}</small></div><span class="valor">${brl(i.preco * i.qtd)}</span></div>
        <input data-obs="${n}" maxlength="200" autocomplete="off" placeholder="Observação (ex.: sem cebola)" aria-label="Observação de ${esc(i.nome)}" value="${esc(i.obs)}">
        <div class="qtd"><button class="link" data-tirar="${n}">${T.tirar === i ? 'tirar mesmo?' : 'tirar'}</button><span class="qtd"><button data-menos="${n}" aria-label="Diminuir">−</button><b>${i.qtd}</b><button data-mais="${n}" aria-label="Aumentar">+</button></span></div></div>`).join('') || '<p>Nenhum item. Volte e escolha os pratos.</p>'}</div>
      ${r.contaId ? '' : `<label class="campo">Nome do cliente (opcional)<input data-campo="nome" maxlength="40" autocomplete="off" value="${esc(r.nome)}"></label>`}
      <label class="campo">Recado para a cozinha (opcional)<input data-campo="obs" maxlength="200" autocomplete="off" placeholder="Ex.: trazer as entradas primeiro" value="${esc(r.obs)}"></label>
      ${r.itens.length ? `<button class="link" data-fazer="apagarRascunho">${T.apagar ? 'Toque de novo para apagar tudo' : 'Apagar este pedido'}</button><div class="pe"><button class="btn pri" data-fazer="enviar">Enviar para a cozinha · ${brl(totalDe(r))}</button></div>` : ''}`;
  },
  enviando: () => `<div class="centro"><h1>${semContato ? 'Ainda NÃO enviado' : 'Enviando...'}</h1><p>${semContato ? `O pedido da mesa ${esc(T.mesa)} está guardado neste celular e vai sozinho quando o contato com o caixa voltar. Se for urgente, avise a cozinha.` : `Mesa ${esc(T.mesa)}`}</p>${semContato ? '<button class="btn pri" data-fazer="tentarAgora">Tentar agora</button><button class="btn" data-ir="mesas">Voltar para as mesas</button>' : ''}</div>`
};
const saboresDe = (p, tam) => G.cardapio.pratos.filter(x => x.disponivel && !x.combo && x.categoria === p.categoria && x.tamanhos.some(t => semAcento(t.nome) === semAcento(tam))).sort((a, b) => (b.id === p.id) - (a.id === p.id));
const precoDoTamanho = (p, tam) => (p.tamanhos.find(t => semAcento(t.nome) === semAcento(tam)) || {}).preco || 0;
// Mesma conta de precoMontado() do app.js, só para mostrar: o preço que vale é o que o caixa calcula.
function precoDe(m) {
  const precos = m.sabores.map(id => G.cardapio.pratos.find(x => x.id === id)).filter(Boolean).map(x => precoDoTamanho(x, m.tam));
  const base = !m.p.tamanhos.length ? m.p.preco : !precos.length ? 0 : m.p.regra === 'maior' ? Math.max(...precos) : precos.reduce((s, x) => s + x, 0) / precos.length;
  const extras = m.p.grupos.reduce((s, g) => s + (m.ops[g.id] || []).reduce((t, nome) => t + ((g.opcoes.find(o => o.nome === nome) || {}).preco || 0), 0), 0);
  return Math.round((base + extras) * 100) / 100;
}
const precisaMontar = p => p.tamanhos.length || p.grupos.length || p.etapas.length;
// O cardápio mudou: os itens que ainda não foram enviados mostram o preço novo.
function atualizarPrecos() {
  for (const i of Object.values(G.rascunhos).flatMap(r => r.itens)) {
    const p = G.cardapio.pratos.find(x => x.id === i.pratoId);
    if (p) i.preco = precoDe({ p, tam: i.tam || '', sabores: i.sabores || [], ops: i.ops || {} });
  }
}
// Pedidos começados ou devolvidos: ficam no alto das mesas até alguém enviar ou apagar.
const porEnviar = () => Object.entries(G.rascunhos).filter(([, r]) => r.itens.length).map(([k, r]) => `<button class="btn ${r.erro ? 'recusado' : ''}" data-rascunho="${esc(k)}">Mesa ${esc(r.mesa)}: ${quantos(r)} item(ns) não enviado(s)${r.erro ? `<small>${esc(r.erro)}</small>` : ''}</button>`).join('');
const nomeDaMesa = t => { const n = String(t).trim().replace(/^mesa\s+/i, ''); return /^\d+$/.test(n) ? String(Number(n)) : n; };
const mesma = (a, b) => semAcento(nomeDaMesa(a)).replace(/\s/g, '') === semAcento(nomeDaMesa(b)).replace(/\s/g, '');
const precoTexto = p => (p.tamanhos.length ? p.tamanhos.map(t => `${esc(t.nome)} ${brl(t.preco)}`).join(' · ') : brl(p.preco));
function listaDePratos() {
  const r = rascunho(), t = semAcento(T.busca).trim(), palavras = t.split(/\s+/);
  const l = G.cardapio.pratos.filter(p => (t ? (/^\d+$/.test(t) && Number(p.codigo) === Number(t)) || palavras.every(x => semAcento(p.nome).includes(x)) : p.categoria === T.categoria)).sort((a, b) => b.disponivel - a.disponivel);
  return l.map(p => {
    const n = r.itens.filter(i => i.pratoId === p.id).reduce((s, i) => s + i.qtd, 0);
    return `<button class="linha ${p.disponivel ? '' : 'esgotado'}" data-prato="${esc(p.id)}" ${p.disponivel ? '' : 'disabled'}><span><b>${esc(p.nome)}</b><small>${p.disponivel ? precoTexto(p) : 'Esgotado'}</small></span>${n ? `<span class="ja">${n}</span>` : ''}</button>`;
  }).join('') || '<p>Nenhum prato encontrado.</p>';
}
const peDoPedido = r => (r.itens.length ? `<div class="pe" id="pe"><button class="btn pri" data-ir="carrinho">Ver o pedido (${quantos(r)}) · ${brl(totalDe(r))}</button></div>` : '<div id="pe"></div>');

function desenhar() {
  $('tela').innerHTML = TELAS[T.nome]();
  const ativa = document.querySelector('.categorias .ativa');
  if (ativa) ativa.parentElement.scrollLeft = ativa.offsetLeft - 60;
  mostrarAviso();
}
let trocouEm = 0, tocando = false;
function ir(nome, dados = {}) {
  trocouEm = Date.now();
  // Voltar para a conta ou o cardápio continua na mesma mesa.
  const fica = { mesa: T.mesa, contaId: T.contaId, pessoas: T.pessoas, categoria: T.categoria };
  if (T.nome === 'conta') fica.contaId = conta ? conta.id : T.id;
  T = { ...fica, ...dados, nome };
  if (nome === 'conta') { T.id = T.id || T.contaId; if (conta && conta.id !== T.id) conta = null; }
  if (nome === 'pin') carregarPessoas();
  desenhar(); window.scrollTo(0, 0); atualizar();
}
// Busca no caixa o que a tela mostra. Chamada ao entrar na tela e a cada 4 segundos.
let atualizando = false;
async function atualizar() {
  if (atualizando || document.hidden) return;
  atualizando = true;
  const tela = T;
  try {
    if (T.nome === 'pin') { if (!pessoas) await carregarPessoas(); }
    else if (T.nome === 'esperando') { const r = await pedir('pessoas'); if (!r.esperando && T === tela) ir('pin'); }
    else if (T.nome === 'mesas' || T.nome === 'cardapio') {
      const s = await pedir('mesas'), mudou = JSON.stringify(s) !== JSON.stringify(salao);
      if (tocando) return; // redesenhar com o dedo na tela perderia o toque
      salao = s;
      // Contas que fecharam com itens começados aqui: eles voltam para a mesa, à vista.
      const soltos = Object.values(G.rascunhos).filter(r => r.contaId && !s.contas.some(c => c.id === r.contaId));
      soltos.forEach(r => soltarRascunho(r.contaId, r.erro || 'A conta desta mesa já foi fechada.'));
      if (!G.cardapio || G.cardapio.versao !== s.cardapio) { G.cardapio = await pedir('cardapio'); atualizarPrecos(); guardar(); if (T === tela && T.nome === 'cardapio') { if ($('pratos')) $('pratos').innerHTML = listaDePratos(); else desenhar(); } }
      if (T === tela && T.nome === 'mesas' && (mudou || soltos.length)) desenhar();
    } else if (T.nome === 'conta') {
      const r = await pedir('conta', { id: T.id });
      if (T !== tela || tocando) return;
      if (r.codigo === 'fechada') {
        soltarRascunho(T.id, r.erro, r.paraConta); conta = null;
        recado(r.paraConta ? 'Esta conta foi juntada em outra mesa.' : r.erro, true);
        if (r.paraConta) ir('conta', { id: r.paraConta, contaId: r.paraConta }); else ir('mesas', { contaId: '' });
        return;
      }
      let mudou = JSON.stringify(r) !== JSON.stringify(conta);
      conta = r; T.mesa = r.mesa; T.contaId = r.id;
      // Itens começados quando a mesa ainda estava livre passam para a conta que alguém abriu nela.
      const livre = chaveMesa(r.mesa, ''), daConta = chaveMesa(r.mesa, r.id), sobra = G.rascunhos[livre];
      if (sobra) { delete G.rascunhos[livre]; if (sobra.itens.length) juntarRascunho(daConta, { ...sobra, contaId: r.id }); guardar(); mudou = true; }
      if (mudou) desenhar();
    }
  } catch (e) { if (!(e instanceof Falha)) console.error(e); }
  finally { atualizando = false; if (T !== tela && ['mesas', 'conta', 'cardapio'].includes(T.nome)) setTimeout(atualizar, 0); }
}
async function carregarPessoas() {
  try { const r = await pedir('pessoas'); if (r.pessoas) pessoas = r.pessoas; } catch (e) { /* o aviso já está na tela */ }
  if (T.nome === 'pin' && !T.pessoa) desenhar();
}

/* ---------- 5. Toques ---------- */
const valor = id => ($(id) ? $(id).value : '');
function abrirMesa(digitada) {
  const mesa = nomeDaMesa(digitada), aberta = salao && salao.contas.find(c => mesma(c.mesa, mesa));
  if (aberta) return ir('conta', { id: aberta.id, mesa: aberta.mesa, contaId: aberta.id });
  if (/^\d+$/.test(mesa) && salao && (Number(mesa) < 1 || Number(mesa) > salao.quantidade)) return recado(`As mesas vão de 1 a ${salao.quantidade}.`, true);
  const r = G.rascunhos[chaveMesa(mesa, '')];
  if (r && r.itens.length) return ir('carrinho', { mesa: String(mesa), contaId: '' });
  ir('pessoas', { mesa: String(mesa), contaId: '' });
}
const abrirRascunho = r => ir('carrinho', { mesa: r.mesa, contaId: r.contaId, pessoas: r.pessoas });
function comecar(n) {
  if (!Number.isInteger(n) || n < 1 || n > 200) return recado('Digite um número de 1 a 200.', true);
  T.pessoas = n; rascunho().pessoas = n; guardar(); ir('cardapio', { pessoas: n });
}
function tocarPrato(id) {
  const p = G.cardapio.pratos.find(x => x.id === id); if (!p) return;
  if (precisaMontar(p)) return ir('montar', { busca: '', m: { p, tam: (p.tamanhos[0] || {}).nome || '', sabores: p.tamanhos.length ? [p.id] : [], ops: {}, etapas: {}, qtd: 1, obs: '' } });
  const r = rascunho(), igual = r.itens.find(i => i.pratoId === id && !i.obs && !i.detalhes.length);
  if (igual) igual.qtd = Math.min(99, igual.qtd + 1); else r.itens.push({ pratoId: id, nome: p.nome, preco: p.preco, qtd: 1, obs: '', detalhes: [] });
  r.erro = ''; guardar();
  $('pratos').innerHTML = listaDePratos(); $('pe').outerHTML = peDoPedido(r);
}
function colocarMontado() {
  const m = T.m, p = m.p;
  m.obs = valor('mObs').trim();
  const falta = [...p.etapas.map((e, i) => [e, m.etapas[i] || []]), ...p.grupos.map(g => [g, m.ops[g.id] || []])].find(([g, l]) => l.length < g.min || l.length > g.max);
  const tam = p.tamanhos.find(t => t.nome === m.tam);
  T.erro = p.tamanhos.length && !tam ? 'Escolha o tamanho.' : tam && !m.sabores.length ? 'Escolha o sabor.' : tam && m.sabores.length > tam.sabores ? `Este tamanho aceita até ${tam.sabores} sabores.`
    : falta ? `Em "${falta[0].nome}", ${falta[1].length > falta[0].max ? `escolha no máximo ${falta[0].max}` : `escolha pelo menos ${falta[0].min}`}.` : '';
  if (T.erro) { desenhar(); recado(T.erro, true); return; }
  const nomes = ids => ids.map(id => (G.cardapio.pratos.find(x => x.id === id) || {}).nome || '');
  const r = rascunho();
  r.itens.push({ pratoId: p.id, tam: m.tam, sabores: m.sabores, ops: m.ops, etapas: m.etapas, qtd: m.qtd, obs: m.obs, preco: precoDe(m), nome: m.sabores.length > 1 ? `${p.categoria}: ${m.tam} ${m.sabores.length} sabores` : (tam ? nomes(m.sabores)[0] : p.nome) + (m.tam ? ` · ${m.tam}` : ''),
    detalhes: [...(m.sabores.length > 1 ? nomes(m.sabores).map(n => `1/${m.sabores.length} ${n}`) : []), ...Object.values(m.etapas).flatMap(nomes), ...Object.values(m.ops).flat()] });
  r.erro = ''; guardar(); recado('No pedido.'); ir('cardapio');
}
const FAZER = {
  async parear() {
    const codigo = valor('codigo').replace(/\D/g, ''), nome = valor('nomeCelular').trim();
    if (codigo.length !== 6) { T.erro = 'O código tem 6 números.'; T.codigo = codigo; return desenhar(); }
    try { const r = await pedir('parear', { codigo, nome: nome || 'Celular' }); G.chave = r.chave; G.sessao = ''; guardar(); ir('esperando'); }
    catch (e) { T.erro = e.message; T.codigo = ''; desenhar(); if ($('nomeCelular')) $('nomeCelular').value = nome; }
  },
  outraPessoa() { ir('pin'); },
  recarregarPessoas() { carregarPessoas(); },
  async entrar() {
    const pin = valor('pin'), pessoa = T.pessoa;
    if (T.ocupado) return;
    if (pin.length < 4) { T.erro = 'O PIN tem pelo menos 4 números.'; desenhar(); $('pin').focus(); return; }
    T.ocupado = true; desenhar();
    let r;
    try { r = await pedir('entrar', { pessoa, pin }); } catch (e) { r = { motivo: e.message }; }
    if (T.nome !== 'pin') return;
    T.ocupado = false;
    if (!r.ok) { T.erro = r.motivo; desenhar(); $('pin').focus(); return; }
    G.sessao = r.sessao; G.nome = r.nome; guardar(); ir('mesas', { pessoa: '' }); enviarFila();
  },
  async sair() {
    if (G.fila.length) return recado('Há pedido que ainda não foi enviado. Espere enviar antes de sair.', true);
    await pedir('sair').catch(() => {});
    G.sessao = ''; G.nome = ''; guardar(); ir('pin');
  },
  abrirNome() { const n = valor('nomeMesa').trim(); if (!n) { T.erro = 'Digite o nome da mesa.'; return desenhar(); } abrirMesa(n); },
  quantas() { comecar(Number(valor('quantas'))); },
  colocar: colocarMontado,
  enviar: enviarPedido,
  tentarAgora: enviarFila,
  apagarRascunho() { if (!T.apagar) { T.apagar = true; return desenhar(); } delete G.rascunhos[chaveMesa(T.mesa, T.contaId)]; guardar(); recado('Pedido apagado. Nada foi enviado.'); ir(T.contaId ? 'conta' : 'mesas', { id: T.contaId }); },
  async pedirConta() {
    T.ocupado = true; desenhar();
    try { const r = await pedir('pedirConta', { id: conta.id }); recado(r.erro || '✓ A conta está saindo no caixa.', !!r.erro); }
    catch (e) { recado(e.message, true); }
    T.ocupado = false; if (T.nome === 'conta') { desenhar(); atualizar(); }
  },
  async cancelar() {
    if (T.ocupado) return;
    const i = conta.lista.find(x => x.id === T.item);
    Object.assign(T, { qtd: $('cQtd') ? Number(valor('cQtd')) : i.qtd, motivo: valor('cMotivo'), uid: T.uid || novoUid(), erro: '' });
    const senha = valor('cSenha');
    if (!Number.isInteger(T.qtd) || T.qtd < 1 || T.qtd > i.qtd) T.erro = `Digite quantos, de 1 a ${i.qtd}.`; else if (!T.motivo) T.erro = 'Escolha o motivo.'; else if (!senha) T.erro = 'Peça ao gerente para digitar a senha.';
    if (T.erro) return desenhar();
    T.ocupado = true; desenhar();
    let r;
    try { r = await pedir('estornar', { uid: T.uid, id: conta.id, item: T.item, qtd: T.qtd, motivo: T.motivo, senha }); } catch (e) { r = { erro: e.message + ' O item NÃO foi confirmado como cancelado.' }; }
    if (T.nome !== 'cancelar') return;
    T.ocupado = false;
    if (r.erro) { T.erro = r.erro; return desenhar(); }
    recado(`✓ Cancelado: ${r.qtd}× ${i.nome}. A cozinha foi avisada.`); ir('conta', { id: conta.id });
  }
};
document.addEventListener('click', e => {
  if (Date.now() - trocouEm < 350) return; // toque repetido: era para a tela anterior, não para esta
  if (e.target.id === 'avisoRede' && comErro().length) return abrirRascunho(comErro()[0]);
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset, r = d.mais || d.menos || d.tirar ? rascunho() : null;
  if (d.ir) ir(d.ir, d.ir === 'mesas' ? { contaId: '', pessoas: 0 } : {});
  else if (d.fazer) FAZER[d.fazer]();
  else if (d.pessoa) { ir('pin', { pessoa: d.pessoa }); $('pin').focus(); }
  else if (d.conta) ir('conta', { id: d.conta, mesa: d.mesa, contaId: d.conta });
  else if (d.rascunho) abrirRascunho(G.rascunhos[d.rascunho]);
  else if (d.livre) abrirMesa(d.livre);
  else if (d.pessoas) comecar(Number(d.pessoas));
  else if (d.item) ir('cancelar', { item: d.item });
  else if (d.categoria) { T.categoria = d.categoria; document.querySelectorAll('.categorias button').forEach(x => x.classList.toggle('ativa', x === b)); $('pratos').innerHTML = listaDePratos(); window.scrollTo(0, 0); }
  else if (d.prato) tocarPrato(d.prato);
  else if (d.mqtd) { T.m.obs = valor('mObs'); T.m.qtd = Math.min(99, Math.max(1, T.m.qtd + Number(d.mqtd))); desenhar(); }
  else if (r) {
    const n = Number(d.mais || d.menos || d.tirar), i = r.itens[n];
    if (d.mais) i.qtd = Math.min(99, i.qtd + 1); else if (d.menos && i.qtd > 1) i.qtd--; else if (d.tirar) { if (T.tirar !== i) { T.tirar = i; return desenhar(); } r.itens.splice(n, 1); }
    r.erro = ''; guardar(); desenhar();
  }
});
document.addEventListener('input', e => {
  const el = e.target, d = el.dataset;
  if (el.id === 'busca') { T.busca = el.value; document.querySelector('.categorias').hidden = !!el.value; $('pratos').innerHTML = listaDePratos(); }
  else if (d.obs !== undefined) { rascunho().itens[Number(d.obs)].obs = el.value; guardar(); }
  else if (d.campo) { rascunho()[d.campo] = el.value; guardar(); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (T.nome !== 'montar' || !el.name) return;
  const m = T.m, [tipo, id] = el.name.split(':'), marcados = [...document.querySelectorAll('.opcao input')].filter(x => x.name === el.name && x.checked).map(x => x.value);
  m.obs = valor('mObs'); T.erro = '';
  // Passou do máximo: o último toque não vale.
  const maximo = tipo === 'sabor' ? m.p.tamanhos.find(t => t.nome === m.tam).sabores : tipo === 'etapa' ? m.p.etapas[id].max : tipo === 'grupo' ? m.p.grupos.find(g => g.id === id).max : 0;
  if (maximo && marcados.length > maximo) { recado(`Escolha no máximo ${maximo}. Desmarque um para trocar.`, true); return desenhar(); }
  if (tipo === 'tam') {
    m.tam = el.value;
    const cabem = m.sabores.filter(s => saboresDe(m.p, m.tam).some(x => x.id === s)).slice(0, m.p.tamanhos.find(t => t.nome === m.tam).sabores);
    m.sabores = cabem.length ? cabem : [m.p.id];
  }
  else if (tipo === 'sabor') m.sabores = marcados;
  else if (tipo === 'etapa') m.etapas[id] = marcados;
  else m.ops[id] = marcados;
  desenhar();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const b = { parear: 'parear', pin: 'entrar', mesaNome: 'abrirNome', pessoas: 'quantas', cancelar: 'cancelar' }[T.nome];
  if (b) FAZER[b](); else e.target.blur(); // fecha o teclado do celular
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lerGuardado(); atualizar(); enviarFila(); } });
document.addEventListener('pointerdown', () => { tocando = true; }, true);
for (const fim of ['pointerup', 'pointercancel']) document.addEventListener(fim, () => setTimeout(() => { tocando = false; }, 50), true);
// O botão Voltar do celular volta uma tela, como a seta do alto. Na primeira tela, sai.
history.pushState(1, '');
window.addEventListener('popstate', () => {
  const seta = document.querySelector('.topo [data-ir]'), destino = seta ? seta.dataset.ir : T.nome === 'enviando' ? 'mesas' : T.nome === 'pin' && T.pessoa ? 'pin' : '';
  if (!destino) return history.back();
  history.pushState(1, ''); ir(destino, destino === 'mesas' ? { contaId: '', pessoas: 0 } : {});
});
window.addEventListener('online', () => { atualizar(); enviarFila(); });
setInterval(atualizar, 4000);

/* ---------- 6. Início ---------- */
const codigoDoQR = location.hash.slice(1).replace(/\D/g, '');
if (codigoDoQR) history.replaceState(null, '', location.pathname);
if (G.chave) { ir(G.sessao ? 'mesas' : 'pin'); enviarFila(); } else ir('parear', { codigo: codigoDoQR });
