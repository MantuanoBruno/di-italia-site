/* =========================================================
   CRM Di Itália — lógica do aplicativo
   ---------------------------------------------------------
   Como funciona, em poucas palavras:
   1. Todos os dados ficam num único objeto chamado `db`.
   2. Esse objeto é salvo neste aparelho (js/guarda.js), então
      os dados continuam lá quando você fecha e abre a página.
   3. Cada página do menu é uma função que devolve HTML.
   4. Os botões têm um atributo `data-acao`; um único "ouvinte"
      de cliques descobre qual ação executar.
   ========================================================= */
'use strict';

/* ---------- 1. Utilidades (funções pequenas e reutilizáveis) ---------- */
// Onde os dados ficam no navegador. Com login, o js/nuvem.js troca para a cópia do restaurante.
let CHAVE = 'diitalia-crm-v1';
const CHAVE_ANTIGA = 'diitalia-crm-v1'; // dados de antes do banco online (usados na migração)

// Datas sempre no formato "AAAA-MM-DD", no fuso do computador.
function isoDe(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function deISO(s) { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); }
function hoje() { return isoDe(new Date()); }
function somaDias(s, n) { const d = deISO(s); d.setDate(d.getDate() + n); return isoDe(d); }
function mesDe(s) { return s.slice(0, 7); }               // "2026-12-10" -> "2026-12"
function inicioSemana(s) {                                // semana começa na segunda
  const d = deISO(s); const dia = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dia); return isoDe(d);
}
function diasEntre(a, b) { return Math.round((deISO(b) - deISO(a)) / 86400000); }

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIAS_SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dataBR = s => (s ? s.split('-').reverse().join('/') : '—');
const dataCurta = s => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '');
const nomeMes = m => { const [a, mm] = m.split('-'); return MESES[+mm - 1] + '/' + a.slice(2); };
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// O computador guarda 20,025 como 20,02499999...: o empurrãozinho faz o meio centavo subir, como na conta feita à mão.
const arred = v => Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-6) / 100;
const soma = (lista, f) => lista.reduce((t, x) => t + (Number(f(x)) || 0), 0);

// Evita que um texto digitado pelo usuário "quebre" o HTML (segurança).
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function semAcento(s) { return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
// "Mesa 05", "5" e " 5 " são a mesma mesa.
const normMesa = m => semAcento(m).replace(/^mesa\s*/, '').trim().replace(/^0+(?=\d)/, '');
function linkWhats(tel) {
  const n = String(tel || '').replace(/\D/g, '');
  if (n.length < 10) return esc(tel || '—');
  const comPais = n.startsWith('55') ? n : '55' + n;
  return `<a href="https://wa.me/${comPais}" target="_blank" rel="noopener">${esc(tel)}</a>`;
}

/* ---------- 2. Ícones (desenhos SVG simples, em linha) ---------- */
const ICONES = {
  painel: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
  reservas: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  cardapio: '<path d="M6 3v8a2 2 0 0 0 4 0V3M8 11v10M17 21V3c-2.5 1-3.5 4-3.5 8h3.5"/>',
  estoque: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/>',
  equipe: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17c.6-2 1.9-3 3.5-3s2.9 1 3.5 3M15 9h3M15 13h3"/>',
  faltas: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M9.5 13.5l5 5M14.5 13.5l-5 5"/>',
  faturamento: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  recebiveis: '<rect x="2.5" y="6" width="19" height="13" rx="3"/><path d="M2.5 10.5h19M6.5 15h4"/>',
  configuracoes: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  lixo: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  ok: '<path d="m5 12 5 5 9-10"/>',
  mesas: '<path d="M3 9h18M5 9l-1.5 11M19 9l1.5 11M8 9V5h8v4"/>',
  olho: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  zap: '<path d="M4 20l1.4-4.2A8 8 0 1 1 8.6 19z"/>',
  pedidos: '<path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  mapa: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  moto: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l-2-6h-3M13 11l2-4h3M15 7h-2"/>',
  relatorio: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  camadas: '<path d="M12 3 3 8l9 5 9-5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
  caixa: '<rect x="3" y="10" width="18" height="10" rx="2"/><path d="M7 10V5h10v5M3 15h18M10 7.5h4"/>',
  cartao: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6 15h3M12 15h2"/>'
};
function ico(nome) {
  return `<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONES[nome] || ''}</svg></span>`;
}

/* ---------- 3. Listas fixas usadas nos formulários ---------- */
const CARGOS = ['Garçom', 'Gerente', 'Maître', 'Cozinheiro(a)', 'Pizzaiolo', 'Auxiliar de cozinha', 'Caixa', 'Barman', 'Entregador', 'Limpeza', 'Outro'];
const VINCULOS = ['Funcionário fixo', 'Prestador de serviço'];
// Categorias do cardápio: cada restaurante monta as suas (Cardápio > aba Categorias).
// setor = onde o pedido é preparado (Cozinha, Bar, Pizzaria...): a comanda sai separada por setor.
const CATEGORIAS_INICIAIS = [['Entradas', '🥗', 'Cozinha'], ['Massas', '🍝', 'Cozinha'], ['Pizzas', '🍕', 'Cozinha'], ['Risotos', '🍚', 'Cozinha'], ['Carnes', '🥩', 'Cozinha'], ['Sobremesas', '🍰', 'Cozinha'], ['Bebidas', '🥤', 'Bar'], ['Vinhos', '🍷', 'Bar'], ['Combos', '🎁', 'Cozinha']];
const categoriasIniciais = (extras = []) => [...CATEGORIAS_INICIAIS, ...extras.filter(n => n && !CATEGORIAS_INICIAIS.some(c => c[0] === n)).map(n => [n, '🍽️', 'Cozinha'])]
  .map(([nome, emoji, setor], i) => ({ id: novoId(), nome, emoji, setor, ordem: i + 1 }));
const categoriasOrdenadas = () => [...db.categorias].sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.nome.localeCompare(b.nome));
const nomesCategorias = () => categoriasOrdenadas().map(c => c.nome);
const categoriaPorNome = nome => db.categorias.find(c => c.nome === nome);
const emojiCat = nome => (categoriaPorNome(nome) || {}).emoji || '🍽️';
const setorCat = nome => (categoriaPorNome(nome) || {}).setor || 'Cozinha';
const ordemCat = nome => { const i = nomesCategorias().indexOf(nome); return i < 0 ? 999 : i; };

/* Produtos configuráveis (cada restaurante monta do seu jeito):
   - tamanhos: [{ nome, preco, sabores }]: "sabores" = quantos sabores cabem nesse tamanho (pizza meio a meio = 2);
   - regraSabores: com mais de 1 sabor, o preço é a 'media' dos sabores ou o do 'maior' (mais caro);
   - grupoIds: grupos de complementos (borda, ponto da carne, adicionais...) com mínimo e máximo;
   - tipoProduto 'Combo': preço fechado e etapas [{ nome, categoria, min, max }] (ex.: 1 pizza + 1 bebida). */
// Código curto: o número que a pessoa do caixa digita para lançar o prato (Caixa rápido).
const codigoDe = p => Number(p && p.codigoCurto) || 0;
function proximoCodigo() { const usados = new Set(db.cardapio.map(codigoDe)); let n = 1; while (usados.has(n)) n++; return n; }
// Sem código, ou com um código que outro prato já usa (dois computadores numerando ao mesmo tempo): o de id menor fica com ele.
const codigoRepetido = p => !!codigoDe(p) && db.cardapio.some(x => x.id < p.id && codigoDe(x) === codigoDe(p));
const pratosSemCodigo = () => db.cardapio.filter(p => !codigoDe(p) || codigoRepetido(p)).sort((a, b) => ordemCat(a.categoria) - ordemCat(b.categoria) || a.nome.localeCompare(b.nome));
const seloCodigo = p => (codigoDe(p) ? `<span class="codigo-prato" title="Código do prato">${codigoDe(p)}</span> ` : '');
const REGRAS_SABOR = [['media', 'Média dos sabores'], ['maior', 'Sabor mais caro']];
const ehCombo = p => p && p.tipoProduto === 'Combo';
const tamanhosDe = p => (p && !ehCombo(p) && Array.isArray(p.tamanhos) ? p.tamanhos : []);
// Complementos de um prato = os da categoria dele (valem para todos os pratos da categoria) + os do próprio prato.
const gruposDe = p => (!p ? [] : [...new Set([...((categoriaPorNome(p.categoria) || {}).grupoIds || []), ...(p.grupoIds || [])])])
  .map(id => buscarPor('grupos', id)).filter(g => g && g.ativo !== false);
// Quantos pratos usam o grupo (direto ou pela categoria).
const pratosDoGrupo = g => db.cardapio.filter(p => gruposDe(p).some(x => x.id === g.id) || (p.grupoIds || []).includes(g.id));
const precisaMontar = p => !!(tamanhosDe(p).length || gruposDe(p).length || ehCombo(p));
const tamanhoDe = (p, nome) => tamanhosDe(p).find(t => semAcento(t.nome).trim() === semAcento(nome).trim());
// Sabores que podem dividir a pizza: pratos disponíveis da mesma categoria que têm o mesmo tamanho.
const saboresPossiveis = (p, tam) => db.cardapio.filter(x => x.disponivel && !ehCombo(x) && x.categoria === p.categoria && tamanhoDe(x, tam))
  .sort((a, b) => (a.id === p.id ? -1 : b.id === p.id ? 1 : a.nome.localeCompare(b.nome)));
const opcoesDaEtapa = e => db.cardapio.filter(x => x.disponivel && !ehCombo(x) && x.categoria === e.categoria).sort((a, b) => a.nome.localeCompare(b.nome));
const regraTexto = g => (Number(g.min) > 0 ? (Number(g.min) === Number(g.max) ? `escolha ${g.max}` : `escolha de ${g.min} a ${g.max}`) : `até ${g.max}`) + (Number(g.min) > 0 ? ' · obrigatório' : ' · opcional');
const fracao = n => (n === 2 ? '1/2' : n === 3 ? '1/3' : n === 4 ? '1/4' : '1/' + n);
// Linhas que explicam o item (sabores, complementos, combo): aparecem no carrinho, no pedido e na comanda.
// setor (opcional): na comanda de um setor, o combo mostra só as escolhas daquele setor.
const setorDoPrato = (id, padrao = 'Cozinha') => { const x = id && buscarPor('cardapio', id); return x ? setorCat(x.categoria) : padrao; };
function detalheItemLinhas(i, setor = '') {
  const l = [];
  if ((i.sabores || []).length > 1) i.sabores.forEach(sb => l.push(`${fracao(i.sabores.length)} ${sb}`));
  (i.combo || []).filter(c => !setor || !c.pratoId || setorDoPrato(c.pratoId) === setor).forEach(c => l.push(`${c.etapa}: ${c.nome}`));
  (i.opcoes || []).forEach(o => l.push(`+ ${o.nome}${Number(o.preco) ? ' (' + brl(o.preco) + ')' : ''}`));
  return l;
}
const detalheItemHTML = i => { const l = detalheItemLinhas(i); return l.length ? `<span class="detalhe-item">${l.map(esc).join('<br>')}</span>` : ''; };
const precoAPartir = p => (tamanhosDe(p).length ? Math.min(...tamanhosDe(p).map(t => Number(t.preco) || 0)) : Number(p.preco) || 0);
const CATS_ESTOQUE = ['Massas e farinhas', 'Laticínios', 'Carnes', 'Hortifrúti', 'Molhos e conservas', 'Bebidas', 'Vinhos', 'Descartáveis', 'Limpeza', 'Outros'];
const UNIDADES = ['kg', 'g', 'L', 'ml', 'un', 'cx', 'pct', 'garrafa'];
const STATUS_RESERVA = ['Pendente', 'Confirmada', 'Concluída', 'Cancelada'];
const TIPOS_FALTA = ['Falta', 'Falta justificada', 'Atraso', 'Saída antecipada'];
const CANAIS = ['Salão', 'Balcão', 'Delivery próprio', 'iFood', '99Food'];
const classeOrigem = o => 'orig-' + semAcento(o).replace(/[^a-z0-9]/g, '');
const siglaOrigem = o => ({ Maquininha: 'POS', iFood: 'iF', '99Food': '99' }[o] || String(o || '•').slice(0, 2));

// Pedidos: tipos e situações. As 4 primeiras situações são as colunas do quadro.
const TIPOS_PEDIDO = ['Balcão', 'Delivery', 'Mesa', 'iFood', '99Food'];
// Conta juntada em outra mesa ou liberada sem consumo: encerrou, mas não é um cancelamento.
const encerrouSemCancelar = p => !!p.juntadaEm || (ehMesa(p) && p.status === 'Cancelado' && !p.itens.length);
const ehMesa = p => p.tipo === 'Mesa'; // a conta da mesa é um pedido que continua recebendo itens (js/mesas.js)
const COLUNAS_PEDIDO = ['Em preparo', 'Pronto', 'Saiu para entrega', 'Entregue'];
const STATUS_PEDIDO = [...COLUNAS_PEDIDO, 'Finalizado', 'Cancelado'];
const clsStatusPedido = s => ({ 'Em preparo': 'atencao', Pronto: 'ok', 'Saiu para entrega': 'neutro', Entregue: 'ok', Finalizado: 'neutro', Cancelado: 'ruim' }[s] || 'neutro');
const classeTipo = t => 'tipo-' + semAcento(t).replace(/[^a-z0-9]/g, '');

// Formas de pagamento: cada restaurante monta a sua lista (menu Financeiro > Formas de pagamento).
// usos = em quais tipos de pedido a forma aparece; recebivel = o dinheiro cai depois na conta
// (gera um pagamento a receber com prazo e taxa); conferir = entra na conferência do fechamento do caixa.
const USOS_FORMA = ['Balcão', 'Delivery', 'iFood', '99Food'];
function formasIniciais(cfg = CONFIG_PADRAO) {
  const p = Object.assign({}, CONFIG_PADRAO.prazos, cfg.prazos), t = Object.assign({}, CONFIG_PADRAO.taxas, cfg.taxas);
  const forma = (nome, o = {}) => ({ id: novoId(), nome, ativo: true, dinheiro: false, recebivel: false, origem: '', prazo: 0, taxa: 0, conferir: true, usos: ['Balcão', 'Delivery'], ...o });
  return [
    forma('Dinheiro', { dinheiro: true }),
    forma('Pix'),
    forma('Débito', { recebivel: true, origem: 'Maquininha', prazo: p.debito, taxa: t.debito }),
    forma('Crédito', { recebivel: true, origem: 'Maquininha', prazo: p.credito, taxa: t.credito }),
    forma('Vale-refeição', { ativo: false, recebivel: true, origem: 'Vale-refeição', prazo: 30, taxa: 6 }),
    forma('Pago online', { usos: ['Delivery'], conferir: false }),
    forma('Repasse iFood', { recebivel: true, origem: 'iFood', prazo: p.ifood, taxa: t.ifood, usos: ['iFood'], conferir: false }),
    forma('Repasse 99Food', { recebivel: true, origem: '99Food', prazo: p.food99, taxa: t.food99, usos: ['99Food'], conferir: false })
  ];
}
const formaPorNome = nome => db.formas.find(x => x.nome === nome);
// "Dinheiro" é a forma marcada como dinheiro (usada no troco, no caixa e no acerto do entregador).
const ehDinheiro = nome => { const x = formaPorNome(nome); return x ? !!x.dinheiro : nome === 'Dinheiro'; };
// Ordem fixa na tela: a nuvem devolve as listas fora de ordem, e no Caixa rápido "1" precisa ser sempre a mesma forma.
const ORDEM_FORMAS = ['Dinheiro', 'Pix', 'Débito', 'Crédito', 'Vale-refeição', 'Pago online'];
const naOrdem = (lista, conhecidos) => { const n = x => { const i = conhecidos.indexOf(x.nome); return i < 0 ? 999 : i; }; return [...lista].sort((a, b) => n(a) - n(b) || a.nome.localeCompare(b.nome)); };
const formasAtivas = () => naOrdem(db.formas.filter(x => x.ativo), ORDEM_FORMAS);
const acrescimoDaForma = nome => Number((formaPorNome(nome) || {}).acrescimoPct) || 0;
const nomesFormas = () => formasAtivas().map(x => x.nome);
const somaDinheiro = pagamentos => soma((pagamentos || []).filter(x => ehDinheiro(x.forma)), x => x.valor);
// Origens dos pagamentos a receber: as das formas, mais as que já existem nos lançamentos.
const origensRecebiveis = () => [...new Set([...db.formas.filter(x => x.recebivel).map(x => x.origem || x.nome), ...db.recebiveis.map(r => r.origem)])].filter(Boolean);

/* Caixa do dia */
// Um caixa por vez: aberto com o troco inicial, recebe as vendas, sangrias (retiradas) e reforços,
// e no fechamento a pessoa conta o que tem em cada forma. A diferença fica guardada no histórico.
const caixaAberto = () => (db.caixas || []).find(c => !c.fechadoEm);
// Quem entrou com login próprio de atendente, cozinha ou entregador não lê nem grava caixa e vendas no banco (supabase/02-seguranca.sql).
// Para ele o caixa não aparece, e se finalizasse um pedido a venda se perderia. No modo balcão vale o login do computador.
const loginSemCaixa = () => !!window.usuarioAtual && ['atendente', 'cozinha', 'entregador'].includes(window.usuarioAtual.papel);
const precisaAbrirCaixa = () => !!db.config.caixaObrigatorio && !caixaAberto() && !loginSemCaixa();
const LIMITE_CAIXA = 100000; // trava contra erro de digitação (ex.: 10000 no lugar de 100)
const MSG_CAIXA_FECHADO = 'O caixa está fechado. Abra o caixa (menu Caixa do dia) para continuar.';
const vendasDoCaixa = cx => db.vendas.filter(v => v.caixaId === cx.id);
const somaMov = (cx, tipo) => soma((cx.movimentos || []).filter(m => m.tipo === tipo), m => m.valor);
const nomeDinheiro = () => (db.formas.find(x => x.dinheiro) || { nome: 'Dinheiro' }).nome;
// Quanto deveria haver em cada forma conferida. No dinheiro entram também troco, reforços e sangrias.
function esperadoCaixa(cx) {
  const vendas = vendasDoCaixa(cx), din = nomeDinheiro();
  const nomes = [...new Set([din, ...db.formas.filter(x => x.ativo && x.conferir).map(x => x.nome), ...vendas.map(v => v.forma)])]
    .filter(n => { const x = formaPorNome(n); return n === din || !x || x.conferir; });
  return nomes.map(forma => {
    const vs = vendas.filter(v => v.forma === forma);
    let esperado = soma(vs, v => v.valor);
    if (forma === din) esperado += (Number(cx.trocoInicial) || 0) + somaMov(cx, 'Reforço') - somaMov(cx, 'Sangria');
    return { forma, qtd: vs.length, vendido: arred(soma(vs, v => v.valor)), esperado: arred(esperado) };
  });
}
// Diferença do fechamento: contado − esperado (negativo = faltou dinheiro; positivo = sobrou).
const diferencaForma = (cx, forma) => arred((Number((cx.contado || {})[forma]) || 0) - (Number((cx.esperado || {})[forma]) || 0));
const diferencaCaixa = cx => arred(soma(Object.keys(cx.esperado || {}), k => diferencaForma(cx, k)));
const clsDiferenca = v => (Math.abs(v) < 0.005 ? 'ok' : v < 0 ? 'ruim' : 'atencao');
const txtDiferenca = v => (Math.abs(v) < 0.005 ? 'Sem diferença' : v < 0 ? 'Faltou ' + brl(-v) : 'Sobrou ' + brl(v));
const caixaDaVenda = v => v && v.caixaId && buscarPor('caixas', v.caixaId);
// Pedido finalizado num caixa que já foi fechado não pode ser desfeito (mudaria a conferência).
const pedidoEmCaixaFechado = p => (p.vendaIds || []).some(id => { const cx = caixaDaVenda(buscarPor('vendas', id)); return cx && cx.fechadoEm; });
function avisoCaixaHTML() {
  if (!precisaAbrirCaixa()) return '';
  return `<p class="nota alerta">🔒 <b>O caixa está fechado.</b> Abra o caixa para lançar e finalizar pedidos. <button class="btn-pri" data-acao="abrirCaixa" style="margin-left:8px;padding:6px 12px">Abrir caixa</button></p>`;
}

/* Canais de venda: de onde o pedido veio (Telefone, WhatsApp, Site, Brendi...). Cada restaurante monta os seus.
   iFood e 99Food já são o próprio tipo do pedido. comissao = % que o aplicativo cobra (só para o relatório). */
const USOS_CANAL = ['Balcão', 'Delivery'];
const CANAIS_INICIAIS = [['Presencial', ['Balcão']], ['Telefone', ['Balcão', 'Delivery']], ['WhatsApp', ['Balcão', 'Delivery']], ['Site', ['Balcão', 'Delivery']], ['Brendi', ['Balcão', 'Delivery']]];
const canaisIniciais = () => CANAIS_INICIAIS.map(([nome, usos]) => ({ id: novoId(), nome, usos, ativo: true, comissao: 0 }));
const ehApp = t => t === 'iFood' || t === '99Food';
function canaisDoTipo(t) {
  if (ehApp(t)) return [t];
  if (t === 'Mesa') return ['Salão'];
  const l = naOrdem((db.canais || []).filter(c => c.ativo && (c.usos || []).includes(t)), CANAIS_INICIAIS.map(c => c[0])).map(c => c.nome);
  return l.length ? l : ['Presencial'];
}
// Quem lança o pedido à mão só escolhe entre os canais em que alguém da equipe atendeu (balcão, WhatsApp, telefone).
// Os outros (iFood, 99Food, Brendi, site) são automáticos: o pedido já chega com o canal certo.
const CANAIS_ATENDIDOS = /presencial|balcao|salao|telefone|fixo|celular|ligacao|whats|zap/;
const canalAutomatico = c => (c.automatico === undefined ? !CANAIS_ATENDIDOS.test(semAcento(c.nome)) : c.automatico);
const canaisManuais = t => { const l = canaisDoTipo(t), m = l.filter(nome => { const c = db.canais.find(x => x.nome === nome); return !c || !canalAutomatico(c); }); return m.length ? m : [t === 'Balcão' ? 'Presencial' : 'Telefone']; };
const rotuloCanal = nome => (nome === 'Presencial' ? 'Balcão' : nome);
// Canal que já vem marcado: no delivery, o que o cliente usou da última vez (ou o do último delivery lançado).
function canalSugerido(tipo, clienteId = '') {
  const manuais = canaisManuais(tipo);
  if (tipo !== 'Delivery') return manuais[0];
  let geral = '';
  for (let i = db.pedidos.length - 1; i >= 0; i--) {
    const p = db.pedidos[i];
    if (p.tipo !== tipo || !manuais.includes(p.canal)) continue;
    if (!clienteId || p.clienteId === clienteId) return p.canal;
    geral = geral || p.canal;
  }
  return geral || manuais[0];
}
const origemDoPedido = p => p.canal || (ehApp(p.tipo) ? p.tipo : '(não informado)');

/* Cupons de desconto: código, % ou R$ sobre os itens, pedido mínimo, validade, limite de usos,
   1 por cliente e só no primeiro pedido. Os usos são contados nos pedidos (cancelados não contam). */
const normCupom = c => String(c || '').toUpperCase().replace(/\s+/g, '');
const cupomPorCodigo = c => (db.cupons || []).find(x => x.codigo === normCupom(c));
const valorCupom = (c, subtotal) => (!c ? 0 : arred(Math.min(subtotal, c.tipoDesconto === '%' ? subtotal * Number(c.valor) / 100 : Number(c.valor))));
const usosCupom = (codigo, excetoId = '') => db.pedidos.filter(p => p.cupomCodigo === codigo && p.status !== 'Cancelado' && p.id !== excetoId);
const regraCupomTexto = c => [c.tipoDesconto === '%' ? `${num(c.valor)}% nos itens` : `${brl(c.valor)} nos itens`, Number(c.minimo) ? `mínimo ${brl(c.minimo)}` : '', c.primeiroPedido ? 'só 1º pedido' : '', c.umPorCliente ? '1 por cliente' : ''].filter(Boolean).join(' · ');
// Editando um pedido que já tinha esse cupom: ele continua valendo, mesmo que depois tenha sido desativado ou vencido.
const cupomMantido = r => !!(r.editandoId && r.cupomCodigo && r.cupomCodigo === r.cupomOriginal);
// Mudou o tipo do pedido ou os itens: se o cupom deixou de valer, ele sai do carrinho na hora (com aviso).
function revalidarCupom(r) {
  if (!r.cupomCodigo || cupomMantido(r)) return;
  calcularTotais(r);
  const e = erroCupom(r.cupomCodigo, r);
  if (e) { r.cupomCodigo = ''; calcularTotais(r); avisar(e + ' O cupom foi retirado do pedido.', true); }
}
function erroCupom(codigo, r) {
  const c = cupomPorCodigo(codigo);
  if (!c) return `Cupom "${normCupom(codigo)}" não existe.`;
  if (!c.ativo) return `O cupom ${c.codigo} está desativado.`;
  if (c.validade && c.validade < hoje()) return `O cupom ${c.codigo} venceu em ${dataBR(c.validade)}.`;
  if (!(c.usos || []).includes(r.tipo)) return `O cupom ${c.codigo} não vale para pedidos ${r.tipo}.`;
  if (Number(c.minimo) && r.subtotal < Number(c.minimo)) return `O cupom ${c.codigo} pede no mínimo ${brl(c.minimo)} em itens.`;
  if (Number(c.limite) && usosCupom(c.codigo, r.editandoId).length >= Number(c.limite)) return `O cupom ${c.codigo} já foi usado ${c.limite} vez(es), que é o limite.`;
  if (c.umPorCliente || c.primeiroPedido) {
    if (!r.clienteId) return `O cupom ${c.codigo} precisa de um cliente cadastrado no pedido.`;
    if (c.umPorCliente && usosCupom(c.codigo, r.editandoId).some(p => p.clienteId === r.clienteId)) return `Esse cliente já usou o cupom ${c.codigo}.`;
    if (c.primeiroPedido && db.pedidos.some(p => p.clienteId === r.clienteId && p.status !== 'Cancelado' && p.id !== r.editandoId)) return `O cupom ${c.codigo} é só para o primeiro pedido do cliente.`;
  }
  return '';
}

/* Senha (PIN) do gerente: uma trava simples para ações sensíveis. Fica salva só neste navegador. */
const temPin = () => /^\d{4,8}$/.test(String(db.config.pinGerente || ''));
const pedePin = acao => temPin() && !!db.config[acao === 'cancelar' ? 'pinCancelar' : 'pinDesconto'];
const campoPinHTML = () => `<div class="campo"><label for="pinGerente">Senha do gerente <span class="obrig">*</span></label><input id="pinGerente" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></div>`;
// Confere a senha digitada. Depois de 5 erros seguidos, fica bloqueado por 1 minuto (evita ficar "chutando").
const pinTentativas = { erros: 0, ate: 0 };
function checarPin() {
  const el = document.getElementById('pinGerente'); if (!el) return '';
  const erro = conferirSenhaDoGerente(el.value);
  if (erro) el.value = '';
  return erro;
}
// Também usada pelo celular do garçom: o limite de erros é um só.
function conferirSenhaDoGerente(digitada) {
  if (Date.now() < pinTentativas.ate) return `Muitas tentativas erradas. Espere ${Math.ceil((pinTentativas.ate - Date.now()) / 1000)} segundos.`;
  if (digitada.trim() === String(db.config.pinGerente)) { pinTentativas.erros = 0; return ''; }
  if (++pinTentativas.erros >= 5) { pinTentativas.erros = 0; pinTentativas.ate = Date.now() + 60000; return 'Senha errada 5 vezes. Bloqueado por 1 minuto.'; }
  return 'Senha do gerente incorreta.';
}
// Texto do cancelamento: motivo + detalhe (guardados separados para o relatório agrupar pelo motivo).
const textoCancelamento = p => [p.motivoCancelamento, p.detalheCancelamento].filter(Boolean).join(' – ');
// Desconto passa do limite livre? (o limite é % do valor dos itens + taxa + acréscimo)
const descontoPedePin = r => pedePin('desconto') && Number(r.desconto) > 0 && Number(r.desconto) > arred((r.subtotal + Number(r.taxaEntrega || 0) + Number(r.acrescimo || 0)) * (Number(db.config.descontoLivre) || 0) / 100);

/* Turnos (ex.: Almoço 11:00–16:59, Jantar 17:00–23:59). Um turno pode passar da meia-noite (fim menor que início). */
const turnosIniciais = () => [{ id: novoId(), nome: 'Almoço', inicio: '11:00', fim: '16:59' }, { id: novoId(), nome: 'Jantar', inicio: '17:00', fim: '23:59' }];
function turnoDe(iso) {
  const hm = horaDe(iso);
  const t = (db.turnos || []).find(x => (x.inicio <= x.fim ? hm >= x.inicio && hm <= x.fim : hm >= x.inicio || hm <= x.fim));
  return t ? t.nome : 'Fora dos turnos';
}
// Dois turnos se cruzam se algum minuto do dia está nos dois.
const minutosTurno = t => { const m = x => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)), a = m(t.inicio), b = m(t.fim), l = []; for (let i = a; i !== (b + 1) % 1440; i = (i + 1) % 1440) l.push(i); return l; };
const turnosSeCruzam = (t1, t2) => { const s = new Set(minutosTurno(t1)); return minutosTurno(t2).some(m => s.has(m)); };
// Etapas medidas no relatório de tempo: de uma etapa até a seguinte.
const TRECHOS_TEMPO = [['Em preparo', 'Pronto', 'Preparo'], ['Pronto', 'Saiu para entrega', 'Espera pelo entregador'], ['Saiu para entrega', 'Entregue', 'Na rua (entrega)']];
const minutosEntre = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 60000 : NaN);

const NOVO_CLIENTE = '__novo__'; // valor especial do select de clientes na reserva

// Áreas de entrega que o Di Itália já usava no Saipos (taxa do cliente e valor do entregador, em R$).
// Valor do entregador 0 = o entregador fica com a taxa de entrega cobrada do cliente.
const BAIRROS_INICIAIS = [
  ['Chácara de Inoã', 7, 0], ['Cajueiros', 7, 0], ['Chácara 2', 8, 0], ['Jardim Atlântico Oeste', 4, 0],
  ['Jardim Atlântico Central', 7, 0], ['Jardim Atlântico Leste', 8, 0], ['Estrada 2', 10, 0], ['Recanto', 7, 0],
  ['Morada das Águias', 6, 0], ['São Bento', 4, 0], ['São Bento 2', 0, 4], ['Bosque', 0, 0], ['Itaocaia', 9, 0]
];
// Taxa por distância (outra forma de cobrar, escolhida em Taxas de entrega): faixas "até X km".
const FAIXAS_INICIAIS = [[1, 4, 0], [2, 5, 0], [3, 6, 0], [4, 7, 0], [6, 9, 0], [8, 10, 0]];
const faixasIniciais = () => FAIXAS_INICIAIS.map(([ate, taxa, valorEntregador]) => ({ id: novoId(), ate, taxa, valorEntregador }));
const faixasOrdenadas = () => [...(db.faixas || [])].sort((a, b) => a.ate - b.ate);
const faixaDe = km => faixasOrdenadas().find(x => km <= Number(x.ate));
const porDistancia = () => db.config.modoTaxa === 'distancia';
// Taxa "cheia" da entrega (antes do frete grátis) e o que o entregador ganha.
// null = ainda não dá para saber (sem bairro / sem distância); fora = longe demais.
function taxaBase(r) {
  if (porDistancia()) {
    const km = Number(r.distanciaKm);
    if (!(km > 0)) return null;
    const fx = faixaDe(km);
    return fx ? { taxa: Number(fx.taxa) || 0, entregador: Number(fx.valorEntregador) > 0 ? Number(fx.valorEntregador) : Number(fx.taxa) || 0, ficaComTaxa: !(Number(fx.valorEntregador) > 0), rotulo: `até ${num(fx.ate)} km` } : { fora: true };
  }
  const b = r.endereco && r.endereco.bairroId && buscarPor('bairros', r.endereco.bairroId);
  return b ? { taxa: Number(b.taxa) || 0, entregador: Number(b.valorEntregador) > 0 ? Number(b.valorEntregador) : Number(b.taxa) || 0, ficaComTaxa: !(Number(b.valorEntregador) > 0), rotulo: 'bairro' } : null;
}
const freteGratisPara = subtotal => Number(db.config.freteGratisAcima) > 0 && subtotal >= Number(db.config.freteGratisAcima);
const bairrosIniciais = () => BAIRROS_INICIAIS.map(([nome, taxa, valorEntregador]) => ({ id: novoId(), nome, taxa, valorEntregador, ativo: true }));

const CONFIG_PADRAO = {
  // Em quantos dias cada pagamento "cai" na conta, e a taxa cobrada (%).
  // São valores de exemplo: ajuste conforme o contrato do restaurante.
  prazos: { debito: 1, credito: 30, ifood: 30, food99: 7 },
  taxas: { debito: 1.5, credito: 3.2, ifood: 12, food99: 10 },
  metaMensal: 120000,
  tempoEntrega: 45,   // minutos prometidos para o delivery chegar
  tempoRetirada: 15,  // minutos para o pedido de balcão ficar pronto
  proximoNumero: 1,   // número do próximo pedido (volta a 1 todo dia, a não ser que a numeração seja contínua)
  dataNumero: '',
  numeracaoContinua: false,  // true = 1, 2, 3... sem voltar a 1 no dia seguinte
  mesas: 20,                 // quantas mesas o salão tem (0 = o restaurante não usa mesas)
  taxaServicoPct: 10,        // % de serviço sugerida na conta da mesa (o cliente pode recusar)
  mostrarCronometro: true,   // mostra há quanto tempo o pedido está no quadro
  confirmarFinalizar: false, // pergunta "tem certeza?" antes de finalizar um pedido
  caixinhaAtiva: false,      // campo "Caixinha (gorjeta)" no pedido
  // Entrega: cobrar pelo bairro ou pela distância (faixas de km), pedido mínimo e frete grátis.
  modoTaxa: 'bairro',        // 'bairro' ou 'distancia'
  pedidoMinimoDelivery: 0,   // valor mínimo em itens para aceitar delivery (0 = sem mínimo)
  freteGratisAcima: 0,       // itens a partir deste valor não pagam entrega (0 = nunca)
  aceitarAgendamento: true,  // permite marcar dia e hora para o pedido (encomendas)
  // Cashback: o cliente ganha uma % do pedido finalizado e usa como desconto nos próximos.
  cashbackAtivo: false,
  cashbackPct: 5,        // % dos itens (sem a taxa de entrega) que volta para o cliente
  cashbackValidade: 30,  // dias para usar (0 = não vence)
  cashbackMinimo: 0,     // valor mínimo em itens para ganhar (0 = qualquer pedido)
  // Contas a pagar: categorias de gasto (cada restaurante edita a lista).
  categoriasConta: ['Insumos e mercadorias', 'Bebidas', 'Embalagens', 'Gás', 'Aluguel', 'Salários e encargos', 'Água e luz', 'Internet e telefone', 'Sistemas e assinaturas', 'Contador', 'Impostos', 'Marketing', 'Manutenção', 'Outros'],
  // Segmentos de clientes (cada restaurante ajusta os números).
  pedidosFiel: 4,      // a partir de quantos pedidos o cliente é "Fiel"
  diasEmRisco: 45,     // sem comprar há mais que isso = "Em risco"
  diasPerdido: 90,     // sem comprar há mais que isso = "Perdido"
  imprimirAoConfirmar: false, // imprime a comanda da cozinha assim que o pedido é confirmado
  // Caixa do dia: cada restaurante escolhe se é obrigatório abrir o caixa para lançar pedidos.
  caixaObrigatorio: true,
  trocoInicial: 100,       // valor sugerido de troco ao abrir o caixa (R$)
  fechamentoCego: false,   // true = quem fecha conta o dinheiro sem ver o valor esperado
  imprimirPorSetor: true,  // comanda de preparo: uma por setor (Cozinha, Bar...) ou tudo junto
  // O que sai em cada papel (cada restaurante liga e desliga).
  comandaPrecos: true,        // preço de cada item na via do cliente/entregador
  comandaTelefone: true,      // telefone do cliente na via do cliente/entregador
  comandaEndCozinha: false,   // endereço do delivery também na comanda de preparo
  comandaFonteGrande: false,  // letra maior (bom para impressora de cozinha longe)
  comandaVias: 1,             // quantas cópias da via do cliente/entregador
  // Incentivo no pedido do iFood/99: mensagem na via que vai no pacote, chamando para pedir direto.
  incentivoApps: false,
  incentivoTexto: 'Da próxima vez, peça direto com a gente pelo WhatsApp e ganhe 10% de desconto!',
  // Cancelamento e senha do gerente (PIN). Sem PIN cadastrado, nada é pedido.
  motivosEstorno: ['Cliente desistiu', 'Lançado errado', 'Item em falta', 'Demora no preparo', 'Veio errado ou com problema'],
  motivosCancelamento: ['Cliente desistiu', 'Endereço fora da área de entrega', 'Item em falta', 'Pedido duplicado', 'Demora no preparo ou na entrega', 'Erro no pedido'],
  pinGerente: '',
  pinCancelar: true,       // pede o PIN para cancelar pedido ou desfazer finalização
  pinDesconto: true,       // pede o PIN para desconto acima do limite livre
  descontoLivre: 0,        // % de desconto permitido sem PIN
  entregadorPadraoId: '',  // entregador que já vem marcado nos pedidos de delivery
  // Dados do restaurante (o CRM serve para qualquer restaurante: nada de nome fixo no código).
  nomeRestaurante: 'Di Itália',
  cidade: 'Maricá - RJ',          // vai no link do mapa das entregas
  nomeUsuario: 'Bruno',            // aparece na saudação e no menu
  rodapeComanda: 'Grazie e buon appetito!' // última linha da via do cliente
};
const nomeLoja = () => db.config.nomeRestaurante || 'Restaurante';
// Coloca o nome do restaurante e do usuário no menu lateral e no título da aba.
function atualizarMarca() {
  const marca = document.querySelector('.marca strong'); if (marca) marca.textContent = nomeLoja();
  const perfil = document.querySelector('.cartao-perfil strong'), av = document.querySelector('.cartao-perfil .avatar'), u = ((window.operadorAtual || window.usuarioAtual) || {}).nome || db.config.nomeUsuario || 'Administrador';
  if (perfil) perfil.textContent = u; if (av) av.textContent = u.charAt(0).toUpperCase();
  document.title = `${nomeLoja()} · ${window.NOME_SISTEMA}`;
}

/* ---------- 4. Banco de dados no navegador ---------- */
let db;
function bancoVazio() {
  return { versao: 3, clientes: [], reservas: [], cardapio: [], estoque: [], equipe: [], faltas: [], vendas: [], recebiveis: [], bairros: [], faixas: [], pedidos: [], acertos: [], formas: [], caixas: [], categorias: [], grupos: [], canais: [], cupons: [], turnos: [], contas: [], fornecedores: [], custosFixos: [], config: structuredClone(CONFIG_PADRAO) };
}
// Põe o valor padrão nas configurações que ainda não existem (ex.: criadas numa versão nova do sistema).
function completarConfig(c = {}) {
  return Object.assign(structuredClone(CONFIG_PADRAO), c, { prazos: { ...CONFIG_PADRAO.prazos, ...c.prazos }, taxas: { ...CONFIG_PADRAO.taxas, ...c.taxas } });
}
function carregar() {
  try {
    const salvo = Guarda.lerDb(CHAVE);
    if (salvo && salvo.versao) {
      db = Object.assign(bancoVazio(), salvo);
      db.config = completarConfig(salvo.config);
      // Dados de antes dos pedidos (versão 1): ganham os bairros do Saipos como ponto de partida.
      if (!Array.isArray(salvo.bairros)) db.bairros = bairrosIniciais();
      if (!Array.isArray(salvo.faixas)) db.faixas = faixasIniciais();
      if (!Number.isInteger(db.config.proximoNumero) || db.config.proximoNumero < 1) { db.config.proximoNumero = 1; db.config.dataNumero = ''; }
      // Dados de antes das formas configuráveis (versão 2): os prazos e taxas das Configurações viram as formas iniciais.
      if (!Array.isArray(salvo.formas) || !salvo.formas.length) db.formas = formasIniciais(db.config);
      if (!Array.isArray(db.caixas)) db.caixas = [];
      if (!Array.isArray(db.grupos)) db.grupos = [];
      if (!Array.isArray(db.cupons)) db.cupons = [];
      if (!Array.isArray(salvo.turnos)) db.turnos = turnosIniciais();
      if (!Array.isArray(salvo.canais)) db.canais = canaisIniciais();
      // Antes das categorias configuráveis: cria as iniciais (mais as que já estavam nos pratos).
      if (!Array.isArray(salvo.categorias)) db.categorias = categoriasIniciais([...new Set(db.cardapio.map(p => p.categoria))]);
      db.versao = 3;
      return;
    }
  } catch (e) { console.warn('Não foi possível ler os dados salvos', e); }
  db = dadosDeExemplo();
  salvar();
}
function salvar() {
  try { Guarda.gravarDb(CHAVE, db); }
  // No navegador com a nuvem ligada, não caber na cópia local não é problema: o banco online guarda.
  catch (e) {
    if (window.Nuvem) Nuvem.falhouGravar();
    if (Guarda.noPrograma || !(window.Nuvem && Nuvem.ativo)) avisar('NÃO FOI SALVO neste computador: ' + e.message, true);
  }
  // Com o banco online ligado, envia para a nuvem só o que mudou (js/nuvem.js).
  if (window.Nuvem) Nuvem.aposSalvar();
}
const buscarPor = (lista, id) => db[lista].find(x => x.id === id);

/* ---------- 5. Regras de negócio ---------- */

// Uma venda numa forma "que cai depois" (crédito, débito, iFood, vale...) vira um "pagamento a receber".
// O prazo e a taxa vêm do cadastro da forma de pagamento.
function regraRecebivel(venda) {
  const x = formaPorNome(venda.forma);
  if (!x || !x.recebivel) return null; // dinheiro, pix etc. entram na hora
  return { origem: x.origem || x.nome, tipo: x.nome, prazo: x.prazo, taxa: x.taxa };
}
function sincronizarRecebivel(venda) {
  const existente = db.recebiveis.find(r => r.vendaId === venda.id);
  if (existente && existente.recebido) return; // já caiu na conta: não mexe mais
  const regra = regraRecebivel(venda);
  if (!regra) { if (existente) db.recebiveis = db.recebiveis.filter(r => r !== existente); return; }
  const bruto = Number(venda.valor);
  const dados = {
    origem: regra.origem,
    descricao: `${regra.tipo} · ${venda.canal} de ${dataCurta(venda.data)}`,
    dataVenda: venda.data,
    dataPrevista: somaDias(venda.data, Number(regra.prazo) || 0),
    valorBruto: bruto,
    taxa: Number(regra.taxa) || 0,
    valor: arred(bruto * (1 - (Number(regra.taxa) || 0) / 100)),
    vendaId: venda.id
  };
  if (existente) Object.assign(existente, dados);
  else db.recebiveis.push({ id: 'r-' + venda.id, recebido: false, dataRecebido: '', ...dados });
}
const pendentes = () => db.recebiveis.filter(r => !r.recebido);
// Resultado do mês (DRE simples): vendas − taxas − comissões − variáveis = margem − fixos = resultado.
function resultadoDoMes(mes) {
  const receita = soma(db.vendas.filter(v => mesDe(v.data) === mes), v => v.valor);
  const taxas = soma(db.recebiveis.filter(x => x.dataVenda && mesDe(x.dataVenda) === mes), x => Number(x.valorBruto || 0) - Number(x.valor || 0));
  const fin = db.pedidos.filter(p => p.status === 'Finalizado' && mesDe(p.data) === mes);
  const comissoes = soma(fin, p => { const c = db.canais.find(x => x.nome === p.canal && !ehApp(p.tipo)); return p.total * (Number(c && c.comissao) || 0) / 100; });
  const entregadores = soma(fin.filter(p => p.tipo === 'Delivery' || p.entregadorId), p => p.valorEntregador) + soma(db.acertos.filter(a => mesDe(a.criadoEm || '') === mes), a => a.diarias);
  const contas = db.contas.filter(c => mesDe(c.vencimento) === mes);
  const porCatVar = {}, porCatFixo = {};
  contas.forEach(c => { const o = tipoCusto(c) === 'Variável' ? porCatVar : porCatFixo; o[c.categoria] = (o[c.categoria] || 0) + Number(c.valor); });
  const variaveis = entregadores + soma(Object.values(porCatVar), v => v), fixos = soma(Object.values(porCatFixo), v => v);
  const liquida = receita - taxas - comissoes, margem = liquida - variaveis;
  const pctMargem = receita ? margem / receita : 0;
  return { mes, receita, taxas, comissoes, liquida, entregadores, porCatVar, porCatFixo, variaveis, margem, fixos, resultado: margem - fixos,
    pontoEquilibrio: fixos && pctMargem > 0 ? arred(fixos / pctMargem) : 0, abertas: soma(contas.filter(c => !c.pago), c => c.valor) };
}
// Contas a pagar. Custo VARIÁVEL acompanha as vendas (insumos, embalagens, impostos sobre venda);
// custo FIXO é o mesmo todo mês (aluguel, salários). A conta pode escolher, senão vem pela categoria.
const CATS_VARIAVEIS = ['insumos e mercadorias', 'bebidas', 'embalagens', 'gas', 'impostos'];
const tipoCusto = c => c.tipoCusto || (CATS_VARIAVEIS.includes(semAcento(c.categoria || '')) ? 'Variável' : 'Fixo');
const contaVencida = c => !c.pago && c.vencimento < hoje();
const nomeFornecedor = id => (buscarPor('fornecedores', id) || {}).nome || '';
const opcoesCategoriaConta = item => [...new Set([...(Array.isArray(db.config.categoriasConta) ? db.config.categoriasConta : []), 'Outros', ...(item && item.categoria ? [item.categoria] : [])])].map(x => [x, x]);
const opcoesFornecedor = () => [['', '(nenhum)'], ...[...db.fornecedores].sort((a, b) => a.nome.localeCompare(b.nome)).map(x => [x.id, x.nome])];
function statusRecebivel(r) {
  if (r.recebido) return { txt: 'Recebido', cls: 'ok' };
  const d = diasEntre(hoje(), r.dataPrevista);
  if (d < 0) return { txt: `Atrasado ${-d}d`, cls: 'ruim' };
  if (d === 0) return { txt: 'Cai hoje', cls: 'atencao' };
  return { txt: `Em ${d} dia${d > 1 ? 's' : ''}`, cls: 'neutro' };
}
function statusEstoque(i) {
  if (Number(i.quantidade) <= 0) return { txt: 'Em falta', cls: 'ruim' };
  if (Number(i.quantidade) <= Number(i.minimo || 0)) return { txt: 'Baixo', cls: 'atencao' };
  return { txt: 'OK', cls: 'ok' };
}
const clsStatusReserva = s => ({ Confirmada: 'ok', Pendente: 'atencao', Cancelada: 'ruim', Concluída: 'neutro' }[s] || 'neutro');
const clsFalta = t => ({ Falta: 'ruim', 'Falta justificada': 'neutro', Atraso: 'atencao', 'Saída antecipada': 'atencao' }[t] || 'neutro');
const nomeCliente = id => (buscarPor('clientes', id) || {}).nome || '(cliente removido)';
const nomePessoa = id => (buscarPor('equipe', id) || {}).nome || '(pessoa removida)';
const nomeBairro = id => (id && (buscarPor('bairros', id) || {}).nome) || '';
// Opções do campo "Bairro": os atendidos, mais o que já estava escolhido (mesmo se pausado).
const opcoesBairro = item => [['', 'Escolha o bairro...'], ...db.bairros.filter(b => b.ativo || b.id === item?.bairroId)
  .sort((a, b) => a.nome.localeCompare(b.nome)).map(b => [b.id, `${b.nome} · taxa ${brl(b.taxa)}`])];
// Endereços do cliente: o principal (campos do cadastro) + os outros salvos (casa, trabalho...).
const CAMPOS_END = ['rua', 'numeroCasa', 'complemento', 'bairroId', 'referencia'];
const chaveEnd = e => [e.rua, e.numeroCasa, e.complemento, e.bairroId].map(x => semAcento(x).replace(/\s+/g, ' ').trim()).join('|');
function enderecosDoCliente(c) {
  if (!c) return [];
  const principal = c.rua ? [{ apelido: 'Principal', ...Object.fromEntries(CAMPOS_END.map(k => [k, c[k] || ''])) }] : [];
  return [...principal, ...(c.outrosEnderecos || []).filter(e => e && e.rua)];
}
// Resumo de compras do cliente (pedidos que não foram cancelados).
function resumoCliente(c) {
  const ps = db.pedidos.filter(p => p.clienteId === c.id && p.status !== 'Cancelado');
  const total = soma(ps, p => p.total);
  return { n: ps.length, total, ticket: ps.length ? total / ps.length : 0, ultima: ps.map(p => p.data).sort().pop() || '' };
}
// Segmento do cliente, pelo número de pedidos e pelos dias sem comprar.
// Serve para saber com quem falar: agradecer os fiéis, chamar de volta quem sumiu.
const SEGMENTOS = [
  ['Contato', 'neutro', 'Cadastrado, mas ainda não fez pedido'],
  ['Novato', 'atencao', 'Fez 1 pedido'],
  ['Recorrente', 'ok', 'Voltou a comprar, mas ainda não é fiel'],
  ['Fiel', 'ok', 'Compra sempre'],
  ['Em risco', 'atencao', 'Está demorando a voltar'],
  ['Perdido', 'ruim', 'Faz tempo que não compra'],
];
function segmentoCliente(c, rc = resumoCliente(c)) {
  if (!rc.n) return 'Contato';
  const dias = Math.round((deISO(hoje()) - deISO(rc.ultima)) / 86400000);
  const cfg = db.config;
  if (dias > Number(cfg.diasPerdido || 90)) return 'Perdido';
  if (dias > Number(cfg.diasEmRisco || 45)) return 'Em risco';
  if (rc.n >= Number(cfg.pedidosFiel || 4)) return 'Fiel';
  return rc.n === 1 ? 'Novato' : 'Recorrente';
}
const tagSegmento = s => { const x = SEGMENTOS.find(y => y[0] === s) || SEGMENTOS[0]; return `<span class="tag ${x[1]}" title="${x[2]}">${s}</span>`; };
// "Rua das Flores, 12 - casa 2 - Itaocaia"
function enderecoTexto(e) {
  if (!e || !e.rua) return '';
  return [[e.rua, e.numeroCasa].filter(Boolean).join(', '), e.complemento, nomeBairro(e.bairroId)].filter(Boolean).join(' - ');
}

// Faturamento: soma das vendas num intervalo de datas [inicio, fim].
const faturado = (ini, fim) => soma(db.vendas.filter(v => v.data >= ini && v.data <= fim), v => v.valor);

/* Pedidos */
const horaDe = iso => (iso ? new Date(iso).toTimeString().slice(0, 5) : '');
const minutosDesde = iso => Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000));
const pedidoAberto = p => COLUNAS_PEDIDO.includes(p.status);
const pedidoNoQuadro = p => pedidoAberto(p) && !ehMesa(p); // mesa aberta fica na tela Mesas
// Pedido agendado: só entra no quadro quando chega a hora de começar a preparar (horário marcado − tempo de preparo/entrega).
const minutosPreparo = p => Number(p.tipo === 'Balcão' ? db.config.tempoRetirada : db.config.tempoEntrega) || 0;
const inicioPreparo = p => new Date(new Date(p.agendadoPara).getTime() - minutosPreparo(p) * 60000);
const inicioReal = p => (p.agendadoPara && p.horarios && p.horarios['Em preparo']) || p.criadoEm; // agendado conta do início do preparo
const pedidoAguardando = p => !!p.agendadoPara && p.status === 'Em preparo' && Date.now() < inicioPreparo(p);
const textoAgendado = iso => `${dataCurta(isoDe(new Date(iso)))} às ${horaDe(iso)}`;
const pedidoAtrasado = p => pedidoAberto(p) && p.prometidoPara && Date.now() > new Date(p.prometidoPara);
const nomeDoPedido = p => (ehMesa(p) ? nomeDaMesa(p) : p.clienteId ? nomeCliente(p.clienteId) : p.nomeAvulso || (p.tipo === 'Balcão' ? 'Cliente do balcão' : 'Cliente sem cadastro'));
const formasDoPedido = p => (p.pagamentos || []).map(x => x.forma).join(' + ') || '—';
const qtdItens = p => soma(p.itens || [], i => i.qtd);
// Soma o pedido: itens + taxa de entrega + acréscimo − desconto. Nunca fica negativo.
// % de acréscimo da forma no pedido sendo montado. Na edição, mantém o % combinado quando a forma não mudou.
const pctFormaRasc = r => (r.editandoId && r.forma === r.formaOriginal && r.acrescimoPctOriginal != null ? Number(r.acrescimoPctOriginal) : acrescimoDaForma(r.forma));
function calcularTotais(p) {
  p.subtotal = arred(soma(p.itens || [], i => Number(i.preco) * Number(i.qtd)));
  // Pedido sendo montado (delivery): a taxa vem do bairro ou da distância, e zera com o frete grátis.
  // Se a pessoa digitou a taxa à mão (taxaManual), ela é respeitada.
  if (!p.numero && 'forma' in p && p.tipo === 'Delivery' && !p.taxaManual) {
    const t = taxaBase(p);
    if (t) p.taxaEntrega = t.fora ? 0 : freteGratisPara(p.subtotal) ? 0 : t.taxa;
  }
  // Cupom: no pedido sendo montado (sem número) o desconto é recalculado; no pedido salvo fica o valor gravado.
  if (!p.numero) p.descontoCupom = !p.cupomCodigo ? 0 : cupomMantido(p) && !cupomPorCodigo(p.cupomCodigo) ? arred(Math.min(p.subtotal, p.descontoCupomOriginal || 0)) : valorCupom(cupomPorCodigo(p.cupomCodigo), p.subtotal);
  if (ehMesa(p)) p.taxaServico = p.semServico ? 0 : arred(Math.max(0, p.subtotal - Number(p.desconto || 0)) * Number(p.taxaServicoPct || 0) / 100);
  const semCash = Math.max(0, arred(p.subtotal + Number(p.taxaEntrega || 0) + Number(p.taxaServico || 0) + Number(p.acrescimo || 0) - Number(p.desconto || 0) - Number(p.descontoCupom || 0)));
  // Cashback usado: no pedido sendo montado, usa o saldo do cliente (até o valor do pedido).
  if (!p.numero && 'forma' in p) p.cashbackUsado = p.usarCashback && p.clienteId && (db.config.cashbackAtivo || p.editandoId) ? arred(Math.min(saldoCashback(p.clienteId, p.editandoId).saldo, semCash)) : 0;
  const base = Math.max(0, arred(semCash - Number(p.cashbackUsado || 0)));
  // Acréscimo da forma de pagamento (ex.: +5% no vale): só quando o pedido é pago numa forma só.
  if (!p.numero && 'forma' in p) p.acrescimoForma = !p.forma2 ? arred(base * pctFormaRasc(p) / 100) : 0;
  // Caixinha (gorjeta): valor a mais que o cliente quis deixar.
  p.total = arred(base + Number(p.acrescimoForma || 0) + Number(p.caixinha || 0));
  return p;
}
// Saldo de cashback do cliente. Lê os pedidos em ordem: cada pedido finalizado gera um crédito
// (que vence em cashbackVence) e cada uso gasta primeiro o crédito que vence antes.
function saldoCashback(clienteId, excetoId = '') {
  const eventos = [];
  db.pedidos.forEach(p => {
    if (p.clienteId !== clienteId || p.id === excetoId || p.status === 'Cancelado') return;
    if (Number(p.cashbackUsado) > 0) eventos.push({ t: p.criadoEm, uso: Number(p.cashbackUsado) });
    if (Number(p.cashbackGanho) > 0 && p.status === 'Finalizado') eventos.push({ t: p.criadoEm, ganho: Number(p.cashbackGanho), vence: p.cashbackVence || '' });
  });
  eventos.sort((a, b) => String(a.t).localeCompare(String(b.t)) || (a.ganho ? -1 : 1));
  const creditos = [];
  const valido = (c, quando) => !c.vence || c.vence >= String(quando).slice(0, 10);
  eventos.forEach(e => {
    if (e.ganho) return creditos.push({ v: e.ganho, vence: e.vence });
    let falta = e.uso;
    creditos.filter(c => valido(c, e.t)).sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999')).forEach(c => { const x = Math.min(c.v, falta); c.v -= x; falta -= x; });
  });
  const vivos = creditos.filter(c => c.v > 0.004 && valido(c, hoje()));
  const proximo = vivos.filter(c => c.vence).sort((a, b) => a.vence.localeCompare(b.vence))[0];
  return { saldo: arred(soma(vivos, c => c.v)), vence: proximo ? proximo.vence : '', valorVence: proximo ? arred(proximo.v) : 0 };
}
// Trava: reabrir um cancelado cujo cashback já foi gasto em outro pedido, ou desfazer/cancelar
// um finalizado cujo cashback ganho já foi usado, deixaria desconto sem saldo.
function erroCashbackAoMexer(p) {
  if (!p.clienteId) return '';
  if (p.status === 'Cancelado' && Number(p.cashbackUsado) > 0 && saldoCashback(p.clienteId, p.id).saldo + 0.004 < Number(p.cashbackUsado))
    return `Este pedido usou ${brl(p.cashbackUsado)} de cashback, mas esse saldo já foi gasto em outro pedido. Para reabrir, faça um pedido novo.`;
  if (p.status === 'Finalizado' && Number(p.cashbackGanho) > 0 && saldoCashback(p.clienteId).saldo + 0.004 < Number(p.cashbackGanho))
    return `O cashback que este pedido gerou (${brl(p.cashbackGanho)}) já foi usado pelo cliente. Por isso ele não pode ser desfeito nem cancelado.`;
  return '';
}
// O pagamento já caiu na conta: desfazer a venda deixaria um recebido sem venda.
const erroAoDesfazer = p => erroCashbackAoMexer(p) || (p.status === 'Finalizado' && db.recebiveis.some(r => r.recebido && (p.vendaIds || []).includes(r.vendaId))
  ? 'O pagamento deste pedido já foi marcado como recebido. Em "A receber", clique em "Desfazer" nele antes.' : '');
// Quanto o pedido gera de cashback (só cliente cadastrado, fora iFood/99, que têm o cliente deles).
function cashbackDoPedido(p) {
  const c = db.config;
  if (!c.cashbackAtivo || !p.clienteId || ehApp(p.tipo)) return 0;
  const base = Math.max(0, Number(p.subtotal || 0) - Number(p.desconto || 0) - Number(p.descontoCupom || 0) - Number(p.cashbackUsado || 0));
  if (Number(p.subtotal || 0) < Number(c.cashbackMinimo || 0)) return 0;
  return arred(base * Number(c.cashbackPct || 0) / 100);
}
// Número do pedido: 1, 2, 3... e volta a 1 no dia seguinte (como nos sistemas de restaurante).
// Com a numeração contínua (configurável), o número só cresce.
// O caixa principal usa 1, 2, 3... Quem lança em outro aparelho usa uma letra (K1, K2), para dois pedidos nunca saírem
// com o mesmo número, mesmo sem internet. Só vale depois que um programa é escolhido como caixa principal.
const numeroDe = p => (p.letra || '') + p.numero;
const LETRAS = 'BCDEFGHJKLMNPQRSTUVWXYZ';
// Anotação que é só deste aparelho: criada na primeira vez e repetida sempre.
function anotacaoDoAparelho(chave, criar) {
  let v = JSON.parse(Guarda.ler(chave) || 'null');
  if (!v) Guarda.gravar(chave, JSON.stringify(v = criar()));
  return v;
}
const idDoAparelho = () => anotacaoDoAparelho('crm-aparelho', novoId);
const ehCaixaPrincipal = () => !!db.config.caixaPrincipal && db.config.caixaPrincipal === idDoAparelho();
function letraDoAparelho() {
  if (!db.config.caixaPrincipal || ehCaixaPrincipal()) return '';
  return anotacaoDoAparelho('crm-letra', () => LETRAS[Math.floor(Math.random() * LETRAS.length)]);
}
// { numero, letra } do próximo pedido deste aparelho.
function novaNumeracao() {
  const letra = letraDoAparelho();
  if (!letra) return { numero: proximoNumeroPedido(), letra };
  const usados = db.pedidos.filter(p => p.letra === letra && (db.config.numeracaoContinua || isoDe(new Date(p.criadoEm)) === hoje()));
  return { numero: Math.max(0, ...usados.map(p => p.numero)) + 1, letra };
}
function proximoNumeroPedido() {
  const c = db.config;
  if (!c.numeracaoContinua && c.dataNumero !== hoje()) c.proximoNumero = 1;
  c.dataNumero = hoje();
  // Uma mesa aberta antes da meia-noite continua com o número dela: ele não pode sair de novo.
  const emUso = new Set(db.pedidos.filter(p => !p.letra && pedidoAberto(p)).map(p => p.numero));
  while (emUso.has(c.proximoNumero)) c.proximoNumero++;
  return c.proximoNumero++;
}
// Caminho de cada pedido no quadro. O balcão (e o app sem entregador nosso) pula "Saiu para entrega".
const vaiComEntregador = p => p.tipo === 'Delivery' || !!p.entregadorId;
const etapasDoPedido = p => ehMesa(p) ? ['Em preparo', 'Finalizado'] : STATUS_PEDIDO.filter(st => st !== 'Cancelado' && (st !== 'Saiu para entrega' || vaiComEntregador(p)));
function proximaEtapa(p) { const e = etapasDoPedido(p); const i = e.indexOf(p.status); return i >= 0 ? e[i + 1] || '' : ''; }
function etapaAnterior(p) {
  if (p.status === 'Cancelado') return STATUS_PEDIDO.filter(st => st !== 'Cancelado' && p.horarios && p.horarios[st]).pop() || 'Em preparo';
  const e = etapasDoPedido(p); const i = e.indexOf(p.status); return i > 0 ? e[i - 1] : '';
}
const rotuloAvancar = st => ({ Pronto: 'Marcar como pronto', 'Saiu para entrega': 'Saiu para entrega', Entregue: 'Marcar como entregue', Finalizado: 'Finalizar pedido' }[st] || st);
const podeCancelar = p => p.status === 'Em preparo' || p.status === 'Pronto';

// Formas de pagamento que cada tipo de pedido aceita (marcadas em "Aparece em" no cadastro da forma).
function formasDoTipo(t) {
  if (t === 'Mesa') t = 'Balcão'; // quem paga a mesa está no restaurante: as formas são as do balcão
  const l = formasAtivas().filter(x => (x.usos || []).includes(t)).map(x => x.nome);
  return l.length ? l : (nomesFormas().length ? nomesFormas() : ['Dinheiro']);
}
// Tipos que a tela "Novo pedido" oferece. Os de aplicativo ficam em "Lançar pedido de aplicativo à mão".
const TIPOS_NOVO_PEDIDO = USOS_CANAL;
// Rascunho = o pedido sendo montado, antes de confirmar. Fica só na memória da tela.
function novoRascunho(tipo = 'Balcão') {
  return {
    tipo, clienteId: '', nomeAvulso: '', telefoneAvulso: '',
    endereco: { rua: '', numeroCasa: '', complemento: '', referencia: '', bairroId: '' },
    itens: [], taxaEntrega: 0, valorEntregador: 0, desconto: 0, acrescimo: 0, motivoAjuste: '', caixinha: 0, acrescimoForma: 0,
    forma: formasDoTipo(tipo)[0], forma2: '', valor2: 0, trocoPara: 0, obs: '', editandoId: '', canal: canalSugerido(tipo)
  };
}
const rasc = () => (estado.rascunho ||= novoRascunho());
// Há um pedido novo começado (cliente ou itens) que seria perdido?
const rascunhoComecado = () => { const r = estado.rascunho; return !!r && !!(r.itens.length || r.clienteId || r.nomeAvulso); };

/* ---------- 6. Definição de cada cadastro (campos do formulário) ---------- */
// Cada "entidade" descreve: nome, campos do formulário e regras extras.
const ENT = {
  clientes: {
    nome: 'cliente', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Nome completo', tipo: 'text', obrig: true, largo: true },
      { k: 'telefone', label: 'Telefone / WhatsApp', tipo: 'tel', ajuda: 'Ex.: (21) 99999-0000' },
      { k: 'email', label: 'E-mail', tipo: 'email' },
      { k: 'rua', label: 'Endereço de entrega (rua)', tipo: 'text', largo: true, ajuda: 'Usado nos pedidos de delivery.' },
      { k: 'numeroCasa', label: 'Número', tipo: 'text' },
      { k: 'complemento', label: 'Complemento', tipo: 'text', ajuda: 'Ex.: casa 2, lote 5, quadra 10' },
      { k: 'bairroId', label: 'Bairro', tipo: 'select', opcoes: opcoesBairro },
      { k: 'referencia', label: 'Ponto de referência', tipo: 'text', ajuda: 'Ex.: em frente à padaria' },
      { k: 'outrosEnderecos', label: 'Outros endereços de entrega', tipo: 'lista', textoAdd: 'Adicionar endereço',
        colunas: [{ k: 'apelido', label: 'Nome', ph: 'Ex.: Trabalho' }, { k: 'rua', label: 'Rua' }, { k: 'numeroCasa', label: 'Nº' }, { k: 'complemento', label: 'Compl.' },
          { k: 'bairroId', label: 'Bairro', tipo: 'select', opcoes: atual => db.bairros.filter(b => b.ativo || b.id === atual).map(b => [b.id, b.nome + (b.ativo ? '' : ' (pausado)')]) }, { k: 'referencia', label: 'Referência' }],
        ajuda: 'Endereços novos usados num delivery são salvos aqui sozinhos.' },
      { k: 'aniversario', label: 'Aniversário', tipo: 'date' },
      { k: 'origem', label: 'Como conheceu', tipo: 'select', opcoes: ['', 'Instagram', 'Indicação', 'Google', 'iFood', 'Passou na frente', 'Outro'] },
      { k: 'preferencias', label: 'Preferências e observações', tipo: 'textarea', largo: true, ajuda: 'Ex.: alergia a camarão, gosta da mesa perto da fonte.' }
    ],
    validar(d, item) {
      if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) return 'E-mail inválido.';
      const tel = String(d.telefone || '').replace(/\D/g, '');
      if (d.telefone && (tel.length < 10 || tel.length > 13)) return 'Telefone inválido: use DDD + número.';
      if (tel && db.clientes.some(c => c.id !== item?.id && String(c.telefone || '').replace(/\D/g, '') === tel)) return 'Já existe um cliente com esse telefone.';
      if ((d.outrosEnderecos || []).some(e => !e.rua)) return 'Todo endereço extra precisa da rua.';
    },
    aoExcluir(item) { db.reservas = db.reservas.filter(r => r.clienteId !== item.id); },
    avisoExcluir(item) {
      const n = db.reservas.filter(r => r.clienteId === item.id).length, p = db.pedidos.filter(x => x.clienteId === item.id).length;
      return [n ? `As ${n} reserva(s) desse cliente também serão apagadas.` : '', p ? `Os ${p} pedido(s) dele continuam no histórico como "(cliente removido)".` : ''].filter(Boolean).join(' ');
    },
    texto: c => [c.nome, c.telefone, c.email, c.preferencias, c.origem, ...enderecosDoCliente(c).map(e => e.rua + ' ' + nomeBairro(e.bairroId))].join(' ')
  },
  reservas: {
    nome: 'reserva', artigo: 'Nova',
    campos: [
      { k: 'clienteId', label: 'Cliente', tipo: 'select', obrig: true, largo: true, opcoes: () => [['', 'Escolha o cliente...'], [NOVO_CLIENTE, '+ Cadastrar cliente novo'], ...[...db.clientes].sort((a, b) => a.nome.localeCompare(b.nome)).map(c => [c.id, c.nome])], ajuda: 'Não está na lista? Escolha "+ Cadastrar cliente novo" e preencha aqui mesmo.' },
      { k: 'data', label: 'Data', tipo: 'date', obrig: true, padrao: hoje },
      { k: 'hora', label: 'Horário', tipo: 'time', obrig: true, padrao: () => '20:00' },
      { k: 'pessoas', label: 'Nº de pessoas', tipo: 'number', obrig: true, min: 1, step: 1, padrao: () => 2 },
      { k: 'mesa', label: 'Mesa', tipo: 'text', ajuda: 'Opcional. Ex.: 12 ou Varanda 3' },
      { k: 'status', label: 'Situação', tipo: 'select', opcoes: STATUS_RESERVA, padrao: () => 'Confirmada' },
      { k: 'ocasiao', label: 'Ocasião', tipo: 'select', opcoes: ['', 'Aniversário', 'Jantar romântico', 'Negócios', 'Família', 'Confraternização'] },
      { k: 'obs', label: 'Observações', tipo: 'textarea', largo: true }
    ],
    validar(d, item) {
      if (!Number.isInteger(Number(d.pessoas)) || Number(d.pessoas) < 1) return 'O número de pessoas deve ser um inteiro maior que zero.';
      if (Number(d.pessoas) > 200) return 'Número de pessoas muito alto. Confira o valor.';
      if (d.mesa && d.status !== 'Cancelada') {
        const choque = db.reservas.find(r => r.id !== item?.id && r.status !== 'Cancelada' && r.data === d.data && r.hora === d.hora && normMesa(r.mesa) === normMesa(d.mesa));
        if (choque) return `A mesa ${d.mesa} já está reservada para ${nomeCliente(choque.clienteId)} nesse dia e horário.`;
      }
    },
    texto: r => [nomeCliente(r.clienteId), r.mesa, r.status, r.obs, r.ocasiao, dataBR(r.data)].join(' '),
    // Bloco extra do formulário: cadastrar o cliente sem sair da reserva.
    extraHTML: aberto => `
      <div class="novo-cliente" id="blocoNovoCliente" ${aberto ? '' : 'hidden'}>
        <p class="titulo">Novo cliente (vai aparecer também na tela Clientes)</p>
        <div class="campo"><label for="nc-nome">Nome completo <span class="obrig">*</span></label><input id="nc-nome" type="text"></div>
        <div class="campo"><label for="nc-telefone">Telefone / WhatsApp</label><input id="nc-telefone" type="tel" placeholder="(21) 99999-0000"></div>
        <div class="campo largo"><label for="nc-email">E-mail</label><input id="nc-email" type="email"></div>
      </div>`,
    // Antes das validações da reserva: confere os dados do cliente novo.
    antesValidar(d) {
      if (d.clienteId !== NOVO_CLIENTE) return;
      const cli = {
        nome: document.getElementById('nc-nome').value.trim(),
        telefone: document.getElementById('nc-telefone').value.trim(),
        email: document.getElementById('nc-email').value.trim(),
        aniversario: '', origem: '', preferencias: ''
      };
      if (!cli.nome) { document.getElementById('nc-nome').focus(); return 'Preencha o nome do cliente novo.'; }
      const erro = ENT.clientes.validar(cli, null);
      if (erro) return 'Cliente novo: ' + erro;
      d.novoCliente = cli;
    },
    // Tudo certo com a reserva: agora sim cria o cliente e liga à reserva.
    depoisValidar(d) {
      if (!d.novoCliente) return;
      const cli = { id: novoId(), criadoEm: new Date().toISOString(), ...d.novoCliente };
      db.clientes.push(cli);
      d.clienteId = cli.id;
      delete d.novoCliente;
    }
  },
  cardapio: {
    nome: 'prato', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Nome do prato', tipo: 'text', obrig: true, largo: true },
      { k: 'codigoCurto', label: 'Código', tipo: 'number', min: 1, step: 1, padrao: () => proximoCodigo(), ajuda: 'Número para lançar o prato pelo teclado, no Caixa rápido.' },
      { k: 'categoria', label: 'Categoria', tipo: 'select', opcoes: item => [...new Set([...nomesCategorias(), ...(item && item.categoria ? [item.categoria] : [])])], obrig: true, ajuda: 'Crie e organize as categorias em Cardápio > aba Categorias.' },
      { k: 'tipoProduto', label: 'Tipo', tipo: 'select', opcoes: [['Simples', 'Produto'], ['Combo', 'Combo']], padrao: () => 'Simples', ajuda: 'Combo = preço fechado e o cliente escolhe os itens (ex.: pizza + refri).' },
      { k: 'preco', label: 'Preço (R$)', tipo: 'number', min: 0, step: 0.01, ajuda: 'Produto com tamanhos: deixe em branco, vale o preço de cada tamanho.' },
      { k: 'tamanhos', label: 'Tamanhos (opcional)', tipo: 'lista', mostrarSe: 'tipoProduto=Simples', textoAdd: 'Adicionar tamanho',
        colunas: [{ k: 'nome', label: 'Tamanho', ph: 'Ex.: Grande' }, { k: 'preco', label: 'Preço (R$)', tipo: 'number', step: 0.01 }, { k: 'sabores', label: 'Até quantos sabores', tipo: 'number', step: 1, min: 1, ph: '1' }],
        ajuda: 'Ex.: Média (1 sabor), Grande (2 sabores = meio a meio). Os outros sabores são os pratos da mesma categoria com o mesmo tamanho.' },
      { k: 'regraSabores', label: 'Preço com mais de um sabor', tipo: 'select', opcoes: REGRAS_SABOR, padrao: () => 'media', mostrarSe: 'tipoProduto=Simples' },
      { k: 'etapas', label: 'Etapas do combo', tipo: 'lista', mostrarSe: 'tipoProduto=Combo', textoAdd: 'Adicionar etapa',
        colunas: [{ k: 'nome', label: 'Etapa', ph: 'Ex.: Escolha a pizza' }, { k: 'categoria', label: 'Itens da categoria', tipo: 'select', opcoes: () => nomesCategorias() }, { k: 'min', label: 'Mínimo', tipo: 'number', step: 1, ph: '1' }, { k: 'max', label: 'Máximo', tipo: 'number', step: 1, ph: '1' }] },
      { k: 'grupoIds', label: 'Complementos que o cliente pode escolher', tipo: 'multi', opcoes: () => db.grupos.map(g => [g.id, `${g.nome} (${regraTexto(g)})`]), ajuda: 'Só os complementos deste prato. Os da categoria já entram sozinhos. Crie os grupos em Cardápio > aba Complementos.' },
      { k: 'descricao', label: 'Descrição', tipo: 'textarea', largo: true },
      { k: 'disponivel', label: 'Disponível hoje', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d, item) {
      if (d.codigoCurto && (!Number.isInteger(d.codigoCurto) || d.codigoCurto > 9999)) return 'O código deve ser um número inteiro de 1 a 9999.';
      const mesmo = d.codigoCurto && d.codigoCurto !== codigoDe(item) && db.cardapio.find(p => p.id !== item?.id && codigoDe(p) === d.codigoCurto);
      if (mesmo) return `O código ${d.codigoCurto} já é do prato "${mesmo.nome}". O próximo livre é ${proximoCodigo()}.`;
      const n = v => (v === '' || v === undefined ? NaN : Number(v));
      d.grupoIds = (d.grupoIds || []).filter(id => buscarPor('grupos', id));
      if (d.tipoProduto === 'Combo') {
        if (d.tamanhos.length) return 'Combo não tem tamanhos. Apague as linhas de tamanho (mude o tipo para "Produto" para vê-las) ou mantenha como Produto.';
        if (!(n(d.preco) > 0)) return 'Coloque o preço do combo.';
        if (!d.etapas.length) return 'Adicione pelo menos uma etapa ao combo (ex.: Escolha a pizza).';
        for (const e of d.etapas) {
          e.min = Number.isNaN(n(e.min)) ? 1 : n(e.min); e.max = Number.isNaN(n(e.max)) ? Math.max(1, e.min) : n(e.max);
          if (!e.nome) return 'Toda etapa do combo precisa de um nome.';
          if (!categoriaPorNome(e.categoria)) return `Escolha a categoria da etapa "${e.nome}".`;
          if (![e.min, e.max].every(Number.isInteger) || e.min < 0 || e.max < 1 || e.min > e.max || e.max > 20) return `Na etapa "${e.nome}", mínimo e máximo devem ser inteiros (mínimo ≤ máximo, máximo de 1 a 20).`;
        }
        return;
      }
      d.tipoProduto = 'Simples'; d.etapas = [];
      for (const t of d.tamanhos) {
        t.sabores = Number.isNaN(n(t.sabores)) ? 1 : n(t.sabores); t.preco = n(t.preco);
        if (!t.nome) return 'Todo tamanho precisa de um nome.';
        if (!(t.preco > 0)) return `Coloque o preço do tamanho "${t.nome}".`;
        if (!Number.isInteger(t.sabores) || t.sabores < 1 || t.sabores > 8) return `No tamanho "${t.nome}", a quantidade de sabores deve ser de 1 a 8.`;
      }
      if (new Set(d.tamanhos.map(t => semAcento(t.nome).trim())).size < d.tamanhos.length) return 'Há dois tamanhos com o mesmo nome.';
      if (d.tamanhos.length) d.preco = Math.min(...d.tamanhos.map(t => t.preco));
      else if (!(n(d.preco) > 0)) return 'O preço precisa ser maior que zero.';
      if (!REGRAS_SABOR.some(r => r[0] === d.regraSabores)) d.regraSabores = 'media';
    },
    texto: p => [p.nome, p.categoria, p.descricao, ...tamanhosDe(p).map(t => t.nome)].join(' ')
  },
  categorias: {
    nome: 'categoria', artigo: 'Nova',
    campos: [
      { k: 'nome', label: 'Nome', tipo: 'text', obrig: true, ajuda: 'Ex.: Pizzas, Lanches, Açaí, Bebidas.' },
      { k: 'emoji', label: 'Ícone (emoji)', tipo: 'text', padrao: () => '🍽️' },
      { k: 'setor', label: 'Setor de preparo', tipo: 'text', obrig: true, padrao: () => 'Cozinha', ajuda: 'Onde é preparado: Cozinha, Bar, Pizzaria, Copa... A comanda sai separada por setor.' },
      { k: 'ordem', label: 'Ordem no cardápio', tipo: 'number', min: 0, step: 1, padrao: () => db.categorias.length + 1 },
      { k: 'grupoIds', label: 'Complementos de todos os pratos desta categoria', tipo: 'multi', opcoes: () => db.grupos.map(g => [g.id, `${g.nome} (${regraTexto(g)})`]), ajuda: 'Ex.: "Borda recheada" na categoria Pizzas vale para todas as pizzas. Crie os grupos na aba Complementos.' }
    ],
    validar(d, item) {
      d.nome = d.nome.replace(/\s+/g, ' '); d.setor = d.setor.replace(/\s+/g, ' ');
      d.grupoIds = (d.grupoIds || []).filter(id => buscarPor('grupos', id));
      d.emoji = [...(d.emoji || '')].slice(0, 2).join('') || '🍽️';
      d.ordem = Number(d.ordem) || 0;
      if (db.categorias.some(c => c.id !== item?.id && semAcento(c.nome) === semAcento(d.nome))) return 'Já existe uma categoria com esse nome.';
    },
    // Renomear a categoria leva os pratos junto.
    depoisValidar(d, item) {
      if (!item || item.nome === d.nome) return;
      db.cardapio.forEach(p => { if (p.categoria === item.nome) p.categoria = d.nome; (p.etapas || []).forEach(e => { if (e.categoria === item.nome) e.categoria = d.nome; }); });
    },
    podeExcluir: c => {
      const n = db.cardapio.filter(p => p.categoria === c.nome).length;
      if (n) return `A categoria "${c.nome}" tem ${n} prato(s). Mude os pratos de categoria antes de excluir.`;
      const combos = db.cardapio.filter(p => (p.etapas || []).some(e => e.categoria === c.nome));
      return combos.length ? `A categoria "${c.nome}" é usada no combo "${combos[0].nome}". Mude a etapa do combo antes de excluir.` : '';
    },
    texto: c => [c.nome, c.setor].join(' ')
  },
  grupos: {
    nome: 'grupo de complementos', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Nome do grupo', tipo: 'text', obrig: true, largo: true, ajuda: 'Como aparece para quem monta o pedido. Ex.: Borda recheada, Ponto da carne, Adicionais.' },
      { k: 'min', label: 'Mínimo de escolhas', tipo: 'number', min: 0, step: 1, padrao: () => 0, ajuda: '0 = opcional; 1 ou mais = obrigatório.' },
      { k: 'max', label: 'Máximo de escolhas', tipo: 'number', min: 1, step: 1, padrao: () => 1 },
      { k: 'opcoes', label: 'Opções', tipo: 'lista', textoAdd: 'Adicionar opção', colunas: [{ k: 'nome', label: 'Opção', ph: 'Ex.: Catupiry' }, { k: 'preco', label: 'Preço extra (R$)', tipo: 'number', step: 0.01, ph: '0,00' }] },
      { k: 'ativo', label: 'Ativo (aparece ao montar o pedido)', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d, item) {
      d.nome = d.nome.replace(/\s+/g, ' ');
      d.min = Number(d.min) || 0; d.max = Number(d.max) || 1;
      if (db.grupos.some(g => g.id !== item?.id && semAcento(g.nome) === semAcento(d.nome))) return 'Já existe um grupo com esse nome.';
      if (!Number.isInteger(d.min) || !Number.isInteger(d.max) || d.min > d.max) return 'Mínimo e máximo devem ser números inteiros, com o mínimo menor ou igual ao máximo.';
      if (!d.opcoes.length) return 'Adicione pelo menos uma opção.';
      for (const o of d.opcoes) {
        o.preco = o.preco === '' ? 0 : Number(o.preco);
        if (!o.nome) return 'Toda opção precisa de um nome.';
        if (!(o.preco >= 0)) return `O preço da opção "${o.nome}" não pode ser negativo.`;
      }
      if (new Set(d.opcoes.map(o => semAcento(o.nome).trim())).size < d.opcoes.length) return 'Há duas opções com o mesmo nome.';
      if (d.min > d.opcoes.length) return `O mínimo (${d.min}) é maior que o número de opções (${d.opcoes.length}).`;
      if (d.max > d.opcoes.length) return `O máximo (${d.max}) é maior que o número de opções (${d.opcoes.length}).`;
    },
    aoExcluir(g) { [...db.cardapio, ...db.categorias].forEach(p => { if (p.grupoIds) p.grupoIds = p.grupoIds.filter(id => id !== g.id); }); },
    avisoExcluir: g => { const n = pratosDoGrupo(g).length; return n ? `Ele sai de ${n} prato(s). Dica: para só esconder, edite e desmarque "Ativo".` : ''; },
    texto: g => [g.nome, ...(g.opcoes || []).map(o => o.nome)].join(' ')
  },
  estoque: {
    nome: 'item de estoque', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Item', tipo: 'text', obrig: true, largo: true },
      { k: 'categoria', label: 'Categoria', tipo: 'select', opcoes: CATS_ESTOQUE, obrig: true },
      { k: 'unidade', label: 'Unidade', tipo: 'select', opcoes: UNIDADES, obrig: true },
      { k: 'quantidade', label: 'Quantidade atual', tipo: 'number', obrig: true, min: 0, step: 0.01 },
      { k: 'minimo', label: 'Estoque mínimo', tipo: 'number', min: 0, step: 0.01, ajuda: 'Abaixo disso o item aparece como "Baixo".', padrao: () => 0 },
      { k: 'custo', label: 'Custo por unidade (R$)', tipo: 'number', min: 0, step: 0.01 },
      { k: 'fornecedor', label: 'Fornecedor', tipo: 'text' }
    ],
    validar(d) {
      if (Number(d.quantidade) < 0) return 'A quantidade não pode ser negativa.';
      if (Number(d.minimo) < 0) return 'O estoque mínimo não pode ser negativo.';
      if (Number(d.custo) < 0) return 'O custo não pode ser negativo.';
    },
    texto: i => [i.nome, i.categoria, i.fornecedor].join(' ')
  },
  equipe: {
    nome: 'pessoa da equipe', artigo: 'Nova',
    campos: [
      { k: 'nome', label: 'Nome completo', tipo: 'text', obrig: true, largo: true },
      { k: 'cargo', label: 'Função', tipo: 'select', opcoes: CARGOS, obrig: true },
      { k: 'vinculo', label: 'Vínculo', tipo: 'select', opcoes: VINCULOS, obrig: true, ajuda: 'Prestador = freelancer / diarista.' },
      { k: 'telefone', label: 'Telefone / WhatsApp', tipo: 'tel' },
      { k: 'valor', label: 'Salário mensal ou valor da diária (R$)', tipo: 'number', min: 0, step: 0.01 },
      { k: 'documento', label: 'CPF ou CNPJ', tipo: 'text' },
      { k: 'pix', label: 'Chave Pix', tipo: 'text' },
      { k: 'inicio', label: 'Início no restaurante', tipo: 'date' },
      { k: 'ativo', label: 'Ativo (trabalhando atualmente)', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d) {
      if (Number(d.valor) < 0) return 'O valor não pode ser negativo.';
      const tel = String(d.telefone || '').replace(/\D/g, '');
      if (d.telefone && (tel.length < 10 || tel.length > 13)) return 'Telefone inválido: use DDD + número.';
    },
    aoExcluir(item) { db.faltas = db.faltas.filter(f => f.funcionarioId !== item.id); },
    avisoExcluir(item) {
      const n = db.faltas.filter(f => f.funcionarioId === item.id).length;
      const ent = db.pedidos.filter(p => p.entregadorId === item.id && !p.acertoId && (p.status === 'Entregue' || p.status === 'Finalizado')).length;
      return [n ? `As ${n} falta(s) registradas dessa pessoa também serão apagadas.` : '', ent ? `Ela tem ${ent} entrega(s) ainda não acertada(s); elas continuam no Acerto como "(pessoa removida)".` : '', n || ent ? 'Dica: em vez de excluir, você pode desmarcar "Ativo".' : ''].filter(Boolean).join(' ');
    },
    texto: p => [p.nome, p.cargo, p.vinculo, p.telefone, p.documento].join(' ')
  },
  faltas: {
    nome: 'ocorrência', artigo: 'Nova',
    campos: [
      { k: 'funcionarioId', label: 'Pessoa', tipo: 'select', obrig: true, largo: true, opcoes: item => [['', 'Escolha...'], ...db.equipe.filter(p => p.ativo || p.id === item?.funcionarioId).sort((a, b) => a.nome.localeCompare(b.nome)).map(p => [p.id, `${p.nome} · ${p.cargo}`])] },
      { k: 'data', label: 'Data', tipo: 'date', obrig: true, padrao: hoje },
      { k: 'tipo', label: 'Tipo', tipo: 'select', opcoes: TIPOS_FALTA, obrig: true },
      { k: 'obs', label: 'Motivo / observação', tipo: 'textarea', largo: true, ajuda: 'Ex.: atestado médico, chegou 40 min atrasado.' }
    ],
    validar(d, item) {
      if (d.data > hoje()) return 'Não é possível registrar falta em data futura.';
      if (db.faltas.some(f => f.id !== item?.id && f.funcionarioId === d.funcionarioId && f.data === d.data && f.tipo === d.tipo)) return 'Essa ocorrência já foi registrada para essa pessoa nesse dia.';
    },
    texto: f => [nomePessoa(f.funcionarioId), f.tipo, f.obs, dataBR(f.data)].join(' ')
  },
  vendas: {
    nome: 'lançamento de faturamento', artigo: 'Novo',
    campos: [
      { k: 'data', label: 'Data', tipo: 'date', obrig: true, padrao: hoje },
      { k: 'valor', label: 'Valor (R$)', tipo: 'number', obrig: true, min: 0.01, step: 0.01 },
      { k: 'canal', label: 'Canal de venda', tipo: 'select', opcoes: CANAIS, obrig: true },
      { k: 'forma', label: 'Forma de pagamento', tipo: 'select', opcoes: item => [...new Set([...nomesFormas(), ...(item && item.forma ? [item.forma] : [])])], obrig: true, ajuda: 'Formas que "caem depois" (crédito, débito, iFood...) geram um pagamento a receber automaticamente.' },
      { k: 'obs', label: 'Observação', tipo: 'text', largo: true, ajuda: 'Ex.: fechamento do caixa do jantar.' }
    ],
    validar(d) {
      if (!(Number(d.valor) > 0)) return 'O valor precisa ser maior que zero.';
      if (d.data > hoje()) return 'Não é possível lançar faturamento em data futura.';
      if (d.canal === 'iFood' && !['Repasse iFood'].includes(d.forma)) return 'Vendas do canal iFood devem usar a forma "Repasse iFood".';
      if (d.canal === '99Food' && !['Repasse 99Food'].includes(d.forma)) return 'Vendas do canal 99Food devem usar a forma "Repasse 99Food".';
      if (d.forma === 'Repasse iFood' && d.canal !== 'iFood') return '"Repasse iFood" só vale para o canal iFood.';
      if (d.forma === 'Repasse 99Food' && d.canal !== '99Food') return '"Repasse 99Food" só vale para o canal 99Food.';
    },
    depoisSalvar(v) {
      // Lançamento de hoje feito com o caixa aberto entra nesse caixa (só na primeira vez que é salvo).
      if (!('caixaId' in v)) v.caixaId = v.data === hoje() && caixaAberto() ? caixaAberto().id : '';
      sincronizarRecebivel(v);
    },
    aoExcluir(item) { db.recebiveis = db.recebiveis.filter(r => !(r.vendaId === item.id && !r.recebido)); },
    avisoExcluir(item) {
      const r = db.recebiveis.find(x => x.vendaId === item.id);
      const ped = item.pedidoId ? ' Esse lançamento veio de um pedido finalizado: o pedido continua no histórico.' : '';
      if (!r) return ped.trim();
      if (ped) return (r.recebido ? 'O pagamento já foi marcado como recebido.' : 'O pagamento a receber ligado a ele também será apagado.') + ped;
      return r.recebido ? 'O pagamento dessa venda já foi marcado como recebido e continuará em "A receber > Recebidos".' : 'O pagamento a receber ligado a essa venda também será apagado.';
    },
    texto: v => [v.canal, v.forma, v.obs, dataBR(v.data)].join(' ')
  },
  bairros: {
    nome: 'bairro', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Bairro ou área', tipo: 'text', obrig: true, largo: true },
      { k: 'taxa', label: 'Taxa de entrega (R$)', tipo: 'number', obrig: true, min: 0, step: 0.01, padrao: () => 0, ajuda: 'O que o cliente paga pela entrega.' },
      { k: 'valorEntregador', label: 'Valor do entregador (R$)', tipo: 'number', min: 0, step: 0.01, padrao: () => 0, ajuda: 'Deixe 0 para o entregador ficar com a taxa.' },
      { k: 'ativo', label: 'Atendemos este bairro', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d, item) {
      d.valorEntregador = Number(d.valorEntregador) || 0;
      if (Number(d.taxa) < 0 || d.valorEntregador < 0) return 'Os valores não podem ser negativos.';
      if (Number(d.taxa) > 500 || d.valorEntregador > 500) return 'Valor muito alto para uma entrega. Confira.';
      if (db.bairros.some(b => b.id !== item?.id && semAcento(b.nome).trim() === semAcento(d.nome).trim())) return 'Já existe um bairro com esse nome.';
    },
    aoExcluir(item) { db.clientes.forEach(c => [c, ...(c.outrosEnderecos || [])].forEach(e => { if (e.bairroId === item.id) e.bairroId = ''; })); },
    avisoExcluir(item) {
      const c = db.clientes.filter(x => x.bairroId === item.id || (x.outrosEnderecos || []).some(e => e.bairroId === item.id)).length, p = db.pedidos.filter(x => x.endereco && x.endereco.bairroId === item.id).length;
      return c || p ? `${c} cliente(s) e ${p} pedido(s) usam este bairro e vão ficar sem bairro. Dica: edite e desmarque "Atendemos este bairro" para só pausar.` : '';
    },
    texto: b => b.nome
  },
  faixas: {
    nome: 'faixa de distância', artigo: 'Nova',
    campos: [
      { k: 'ate', label: 'Até quantos km', tipo: 'number', obrig: true, min: 0.1, step: 0.1, ajuda: 'Ex.: 3 = entregas de mais de (faixa anterior) até 3 km.' },
      { k: 'taxa', label: 'Taxa de entrega (R$)', tipo: 'number', obrig: true, min: 0, step: 0.01, padrao: () => 0 },
      { k: 'valorEntregador', label: 'Valor do entregador (R$)', tipo: 'number', min: 0, step: 0.01, padrao: () => 0, ajuda: 'Deixe 0 para o entregador ficar com a taxa.' }
    ],
    validar(d, item) {
      d.ate = Number(d.ate); d.taxa = Number(d.taxa) || 0; d.valorEntregador = Number(d.valorEntregador) || 0;
      if (!(d.ate > 0) || d.ate > 200) return 'A distância deve ficar entre 0,1 e 200 km.';
      if (d.taxa < 0 || d.valorEntregador < 0) return 'Os valores não podem ser negativos.';
      if (d.taxa > 500 || d.valorEntregador > 500) return 'Valor muito alto para uma entrega. Confira.';
      if (db.faixas.some(x => x.id !== item?.id && Number(x.ate) === d.ate)) return `Já existe a faixa "até ${num(d.ate)} km".`;
    },
    texto: x => `até ${x.ate} km`
  },
  formas: {
    nome: 'forma de pagamento', artigo: 'Nova',
    campos: [
      { k: 'nome', label: 'Nome', tipo: 'text', obrig: true, largo: true, ajuda: 'Ex.: Alelo, Pix da loja, Cartão na entrega, Fiado.' },
      { k: 'ativo', label: 'Ativa (aparece nos pedidos e no faturamento)', tipo: 'checkbox', padrao: () => true },
      { k: 'usos', label: 'Aparece nos pedidos do tipo', tipo: 'multi', opcoes: USOS_FORMA, padrao: () => ['Balcão', 'Delivery'], ajuda: 'Desmarque tudo para usar só em "Lançar faturamento".' },
      { k: 'recebivel', label: 'O dinheiro cai depois na conta (gera um pagamento a receber)', tipo: 'checkbox' },
      { k: 'origem', label: 'Quem paga', tipo: 'text', ajuda: 'Só para formas que caem depois. Ex.: Maquininha, iFood, Alelo.' },
      { k: 'prazo', label: 'Dias para cair na conta', tipo: 'number', min: 0, step: 1, padrao: () => 0 },
      { k: 'taxa', label: 'Taxa cobrada (%)', tipo: 'number', min: 0, step: 0.01, padrao: () => 0 },
      { k: 'acrescimoPct', label: 'Acréscimo cobrado do cliente (%)', tipo: 'number', min: 0, step: 0.01, padrao: () => 0, ajuda: 'Opcional. Ex.: 5% a mais no vale-refeição. Vale quando o pedido é pago só nessa forma.' },
      { k: 'conferir', label: 'Conferir no fechamento do caixa', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d, item) {
      d.nome = d.nome.replace(/\s+/g, ' ');
      d.prazo = Number(d.prazo) || 0; d.taxa = Number(d.taxa) || 0;
      if (db.formas.some(x => x.id !== item?.id && semAcento(x.nome).trim() === semAcento(d.nome).trim())) return 'Já existe uma forma de pagamento com esse nome.';
      if (!Number.isInteger(d.prazo) || d.prazo > 365) return 'O prazo deve ser um número inteiro de dias (0 a 365).';
      if (d.taxa > 100) return 'A taxa deve ficar entre 0 e 100%.';
      d.acrescimoPct = Number(d.acrescimoPct) || 0;
      if (d.acrescimoPct < 0 || d.acrescimoPct > 20) return 'O acréscimo cobrado do cliente deve ficar entre 0 e 20%.';
      if (d.recebivel && !d.origem) d.origem = d.nome;
      if (!d.recebivel) { d.origem = ''; d.prazo = 0; d.taxa = 0; }
    },
    // Renomear a forma atualiza os lançamentos e pedidos que já usavam o nome antigo.
    depoisValidar(d, item) {
      if (!item || item.nome === d.nome) return;
      const de = item.nome, para = d.nome;
      db.vendas.forEach(v => { if (v.forma === de) v.forma = para; });
      db.pedidos.forEach(p => (p.pagamentos || []).forEach(x => { if (x.forma === de) x.forma = para; }));
      db.recebiveis.forEach(r => { if (r.descricao && r.descricao.startsWith(de + ' · ')) r.descricao = para + r.descricao.slice(de.length); if (r.origem === de && d.origem === para) r.origem = para; });
      if (estado.rascunho) { if (estado.rascunho.forma === de) estado.rascunho.forma = para; if (estado.rascunho.forma2 === de) estado.rascunho.forma2 = para; }
    },
    depoisSalvar(x) {
      if (x.dinheiro === undefined) x.dinheiro = false;
      // Prazo ou taxa mudaram: os pagamentos a receber ainda não recebidos dessa forma são recalculados.
      db.vendas.filter(v => v.forma === x.nome).forEach(sincronizarRecebivel);
    },
    podeExcluir: x => (x.dinheiro ? 'A forma "Dinheiro" não pode ser excluída: ela é usada no troco e no caixa. Se o restaurante não aceita dinheiro, desmarque "Ativa".' : ''),
    avisoExcluir: x => {
      const n = db.vendas.filter(v => v.forma === x.nome).length;
      return `${n ? `${n} lançamento(s) antigos com essa forma continuam no histórico. ` : ''}Dica: edite e desmarque "Ativa" para só esconder.`;
    },
    texto: x => [x.nome, x.origem, (x.usos || []).join(' ')].join(' ')
  },
  turnos: {
    nome: 'turno', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Nome do turno', tipo: 'text', obrig: true, largo: true, ajuda: 'Ex.: Almoço, Jantar, Madrugada.' },
      { k: 'inicio', label: 'Começa às', tipo: 'time', obrig: true },
      { k: 'fim', label: 'Termina às', tipo: 'time', obrig: true, ajuda: 'Pode passar da meia-noite (ex.: 18:00 às 02:00).' }
    ],
    validar(d, item) {
      if (db.turnos.some(t => t.id !== item?.id && semAcento(t.nome) === semAcento(d.nome))) return 'Já existe um turno com esse nome.';
      if (d.inicio === d.fim) return 'O início e o fim do turno não podem ser iguais.';
      const outro = db.turnos.find(t => t.id !== item?.id && turnosSeCruzam(t, d));
      if (outro) return `Esse horário cruza com o turno "${outro.nome}" (${outro.inicio} às ${outro.fim}). Cada pedido entra em um turno só: ajuste os horários.`;
    },
    texto: t => t.nome
  },
  contas: {
    nome: 'conta a pagar', artigo: 'Nova',
    campos: [
      { k: 'nome', label: 'Descrição', tipo: 'text', obrig: true, largo: true, ajuda: 'Ex.: Compra de farinha, Conta de luz de dezembro.' },
      { k: 'valor', label: 'Valor (R$)', tipo: 'number', obrig: true, min: 0.01, step: 0.01 },
      { k: 'vencimento', label: 'Vencimento', tipo: 'date', obrig: true, padrao: () => hoje() },
      { k: 'categoria', label: 'Categoria', tipo: 'select', opcoes: opcoesCategoriaConta, obrig: true },
      { k: 'tipoCusto', label: 'Tipo de custo', tipo: 'select', opcoes: [['', 'Automático (pela categoria)'], ['Variável', 'Variável (acompanha as vendas)'], ['Fixo', 'Fixo (igual todo mês)']], ajuda: 'Usado no Resultado do mês (DRE).' },
      { k: 'fornecedorId', label: 'Fornecedor', tipo: 'select', opcoes: opcoesFornecedor },
      { k: 'pago', label: 'Já está paga', tipo: 'checkbox' },
      { k: 'dataPagamento', label: 'Paga em', tipo: 'date', ajuda: 'Em branco = hoje, se marcar "Já está paga".' },
      { k: 'forma', label: 'Pago com', tipo: 'text', ajuda: 'Ex.: Pix, boleto, dinheiro do caixa.' },
      { k: 'obs', label: 'Observação', tipo: 'text', largo: true }
    ],
    validar(d) {
      if (d.pago && !d.dataPagamento) d.dataPagamento = hoje();
      if (!d.pago) d.dataPagamento = '';
      if (d.dataPagamento && d.dataPagamento > hoje()) return 'A data de pagamento não pode ser no futuro.';
    },
    texto: c => [c.nome, c.categoria, nomeFornecedor(c.fornecedorId), c.obs].join(' ')
  },
  fornecedores: {
    nome: 'fornecedor', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Nome', tipo: 'text', obrig: true, largo: true },
      { k: 'telefone', label: 'Telefone / WhatsApp', tipo: 'tel' },
      { k: 'categoria', label: 'O que fornece', tipo: 'select', opcoes: opcoesCategoriaConta },
      { k: 'obs', label: 'Observação', tipo: 'text', largo: true, ajuda: 'Ex.: entrega às terças, pedido mínimo, chave Pix.' }
    ],
    validar(d, item) { if (db.fornecedores.some(x => x.id !== item?.id && semAcento(x.nome) === semAcento(d.nome))) return 'Já existe um fornecedor com esse nome.'; },
    aoExcluir(f) { [...db.contas, ...db.custosFixos].forEach(c => { if (c.fornecedorId === f.id) c.fornecedorId = ''; }); },
    texto: f => [f.nome, f.telefone, f.categoria, f.obs].join(' ')
  },
  custosFixos: {
    nome: 'custo fixo', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Descrição', tipo: 'text', obrig: true, largo: true, ajuda: 'Ex.: Aluguel, Contador, Internet.' },
      { k: 'valor', label: 'Valor por mês (R$)', tipo: 'number', obrig: true, min: 0.01, step: 0.01 },
      { k: 'dia', label: 'Dia do vencimento', tipo: 'number', obrig: true, min: 1, step: 1, padrao: () => 10, ajuda: 'De 1 a 31 (em meses mais curtos, vence no último dia).' },
      { k: 'categoria', label: 'Categoria', tipo: 'select', opcoes: opcoesCategoriaConta, obrig: true },
      { k: 'fornecedorId', label: 'Fornecedor', tipo: 'select', opcoes: opcoesFornecedor },
      { k: 'ativo', label: 'Ativo', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d) { if (!Number.isInteger(d.dia) || d.dia > 31) return 'O dia do vencimento deve ser de 1 a 31.'; },
    texto: c => [c.nome, c.categoria].join(' ')
  },
  cupons: {
    nome: 'cupom', artigo: 'Novo',
    campos: [
      { k: 'codigo', label: 'Código', tipo: 'text', obrig: true, ajuda: 'O que o cliente fala ou digita. Ex.: BEMVINDO10.' },
      { k: 'tipoDesconto', label: 'Tipo de desconto', tipo: 'select', opcoes: [['%', 'Porcentagem (%)'], ['R$', 'Valor fixo (R$)']], padrao: () => '%' },
      { k: 'valor', label: 'Desconto (% ou R$)', tipo: 'number', obrig: true, min: 0.01, step: 0.01 },
      { k: 'minimo', label: 'Pedido mínimo em itens (R$)', tipo: 'number', min: 0, step: 0.01, padrao: () => 0 },
      { k: 'validade', label: 'Válido até', tipo: 'date', ajuda: 'Em branco = sem data para acabar.' },
      { k: 'limite', label: 'Limite de usos', tipo: 'number', min: 0, step: 1, padrao: () => 0, ajuda: '0 = sem limite.' },
      { k: 'usos', label: 'Vale para pedidos do tipo', tipo: 'multi', opcoes: USOS_CANAL, padrao: () => ['Balcão', 'Delivery'] },
      { k: 'umPorCliente', label: 'Só 1 uso por cliente', tipo: 'checkbox' },
      { k: 'primeiroPedido', label: 'Só no primeiro pedido do cliente', tipo: 'checkbox' },
      { k: 'ativo', label: 'Ativo', tipo: 'checkbox', padrao: () => true },
      { k: 'descricao', label: 'Descrição (para a equipe)', tipo: 'text', largo: true, ajuda: 'Ex.: campanha do Instagram de dezembro.' }
    ],
    validar(d, item) {
      d.codigo = normCupom(d.codigo);
      if (!/^[A-Z0-9_-]{3,20}$/.test(d.codigo)) return 'O código deve ter de 3 a 20 letras ou números, sem espaços.';
      if (db.cupons.some(c => c.id !== item?.id && c.codigo === d.codigo)) return 'Já existe um cupom com esse código.';
      d.valor = Number(d.valor); d.minimo = Number(d.minimo) || 0; d.limite = Number(d.limite) || 0;
      if (d.tipoDesconto === '%' && d.valor > 100) return 'A porcentagem deve ficar entre 0 e 100%.';
      if (!Number.isInteger(d.limite)) return 'O limite de usos deve ser um número inteiro.';
      if (!d.usos.length) return 'Marque em qual tipo de pedido o cupom vale.';
      if (d.validade && d.validade < hoje() && d.ativo) return `A data "Válido até" (${dataBR(d.validade)}) já passou: o cupom não poderia ser usado. Mude a data ou desmarque "Ativo".`;
    },
    depoisValidar(d, item) { if (item && item.codigo !== d.codigo) db.pedidos.forEach(p => { if (p.cupomCodigo === item.codigo) p.cupomCodigo = d.codigo; }); },
    avisoExcluir: c => { const n = usosCupom(c.codigo).length; return n ? `Ele já foi usado em ${n} pedido(s), que continuam no histórico. Dica: desmarque "Ativo" para só desligar.` : ''; },
    texto: c => [c.codigo, c.descricao].join(' ')
  },
  canais: {
    nome: 'canal de venda', artigo: 'Novo',
    campos: [
      { k: 'nome', label: 'Nome do canal', tipo: 'text', obrig: true, largo: true, ajuda: 'De onde o pedido chega. Ex.: WhatsApp, Telefone, Site próprio, Brendi, Instagram.' },
      { k: 'usos', label: 'Aparece nos pedidos do tipo', tipo: 'multi', opcoes: USOS_CANAL, padrao: () => ['Balcão', 'Delivery'] },
      { k: 'comissao', label: 'Comissão cobrada pelo canal (%)', tipo: 'number', min: 0, step: 0.01, padrao: () => 0, ajuda: 'Para plataformas que cobram por pedido. Usado só no relatório (custo estimado).' },
      { k: 'automatico', label: 'Automático: o pedido chega sozinho (site ou aplicativo)', tipo: 'checkbox', ler: canalAutomatico },
      { k: 'ativo', label: 'Ativo', tipo: 'checkbox', padrao: () => true }
    ],
    validar(d, item) {
      d.nome = d.nome.replace(/\s+/g, ' '); d.comissao = Number(d.comissao) || 0;
      if (ehApp(d.nome) || db.canais.some(c => c.id !== item?.id && semAcento(c.nome) === semAcento(d.nome))) return (ehApp(d.nome) ? `${d.nome} já é um tipo de pedido, não precisa de canal.` : 'Já existe um canal com esse nome.');
      if (d.comissao > 100) return 'A comissão deve ficar entre 0 e 100%.';
      if (!d.usos.length) return 'Marque em qual tipo de pedido o canal aparece.';
    },
    depoisValidar(d, item) {
      if (!item || item.nome === d.nome) return;
      db.pedidos.forEach(p => { if (p.canal === item.nome) p.canal = d.nome; });
      if (estado.rascunho && estado.rascunho.canal === item.nome) estado.rascunho.canal = d.nome;
    },
    avisoExcluir: c => { const n = db.pedidos.filter(p => p.canal === c.nome).length; return n ? `${n} pedido(s) antigos continuam com o canal "${c.nome}" no histórico. Dica: desmarque "Ativo" para só esconder.` : ''; },
    texto: c => [c.nome, (c.usos || []).join(' ')].join(' ')
  },
  caixas: {
    nome: 'abertura de caixa', artigo: 'Nova', foco: 'trocoInicial', // o nome já vem preenchido
    campos: [
      { k: 'responsavel', label: 'Quem está abrindo o caixa', tipo: 'text', obrig: true, largo: true },
      { k: 'trocoInicial', label: 'Troco inicial na gaveta (R$)', tipo: 'number', min: 0, step: 0.01, obrig: true, padrao: () => Number(db.config.trocoInicial) || 0, ajuda: 'Conte o dinheiro que já está na gaveta antes de começar.' }
    ],
    validar(d, item) {
      if (Number(d.trocoInicial) > LIMITE_CAIXA) return `O troco inicial parece alto demais (máximo ${brl(LIMITE_CAIXA)}). Confira o valor digitado.`;
      if (!item && caixaAberto()) return 'Já existe um caixa aberto. Feche o caixa atual antes de abrir outro.';
      if (!item) { d.abertoEm = new Date().toISOString(); d.data = hoje(); d.movimentos = []; d.fechadoEm = ''; }
    },
    texto: c => [dataBR(c.data), c.responsavel, c.responsavelFechamento, c.obs].join(' ')
  },
  pedidos: {
    nome: 'pedido', artigo: 'Novo',
    campos: [], // pedidos têm tela própria ("Novo pedido"); aqui fica só a busca
    texto: p => [numeroDe(p), p.tipo, origemDoPedido(p), p.status, nomeDoPedido(p), enderecoTexto(p.endereco), formasDoPedido(p), p.entregadorId ? nomePessoa(p.entregadorId) : '', (p.itens || []).map(i => i.nome).join(' ')].join(' ')
  },
  recebiveis: {
    nome: 'pagamento a receber', artigo: 'Novo',
    campos: [
      { k: 'origem', label: 'Origem', tipo: 'select', opcoes: item => [...new Set([...origensRecebiveis(), ...(item && item.origem ? [item.origem] : [])])], obrig: true },
      { k: 'dataPrevista', label: 'Previsão de cair na conta', tipo: 'date', obrig: true },
      { k: 'valor', label: 'Valor líquido (R$)', tipo: 'number', obrig: true, min: 0.01, step: 0.01, ajuda: 'O que vai cair de fato, já sem a taxa.' },
      { k: 'descricao', label: 'Descrição', tipo: 'text', largo: true },
      { k: 'recebido', label: 'Já caiu na conta', tipo: 'checkbox' }
    ],
    validar(d) { if (!(Number(d.valor) > 0)) return 'O valor precisa ser maior que zero.'; },
    depoisSalvar(r) {
      if (r.recebido && !r.dataRecebido) r.dataRecebido = hoje();
      if (!r.recebido) r.dataRecebido = '';
    },
    texto: r => [r.origem, r.descricao, dataBR(r.dataPrevista)].join(' ')
  }
};

/* ---------- 7. Estado da tela (o que está selecionado agora) ---------- */
const estado = {
  pagina: 'painel',
  busca: '',
  periodo: 'dia',
  filtros: {},
  selecionado: null, // { tipo: 'clientes' | 'equipe' | 'pedidos', id }
  rascunho: null     // o pedido que está sendo montado na tela "Novo pedido"
};
const f = (k, padrao) => (estado.filtros[k] ?? padrao);
function filtrarBusca(tipo, lista) {
  const termo = semAcento(estado.busca).trim();
  if (!termo) return lista;
  return lista.filter(x => semAcento(ENT[tipo].texto(x)).includes(termo));
}

/* ---------- 8. Menu ---------- */
const MENU = [
  ['Visão geral'],
  ['painel', 'Painel', 'painel'],
  ['Pedidos e entregas'],
  ['pedidos', 'Pedidos', 'pedidos', () => db.pedidos.filter(pedidoNoQuadro).length || ''],
  ['bairros', 'Taxas de entrega', 'mapa'],
  ['acerto', 'Acerto de entregadores', 'moto'],
  ['canais', 'Canais de venda', 'mapa'],
  ['cupons', 'Cupons', 'cartao'],
  ['relPedidos', 'Relatório de pedidos', 'relatorio'],
  ['Atendimento'],
  ['clientes', 'Clientes', 'clientes'],
  ['reservas', 'Reservas', 'reservas', () => db.reservas.filter(r => r.data === hoje() && r.status !== 'Cancelada').length || ''],
  ['Cozinha'],
  ['cardapio', 'Cardápio', 'cardapio'],
  ['estoque', 'Estoque', 'estoque', () => db.estoque.filter(i => statusEstoque(i).cls !== 'ok').length || ''],
  ['Equipe'],
  ['equipe', 'Funcionários e prestadores', 'equipe'],
  ['faltas', 'Faltas e atrasos', 'faltas'],
  ['Financeiro'],
  ['caixa', 'Caixa do dia', 'caixa', () => (caixaAberto() ? '' : db.config.caixaObrigatorio ? 'fechado' : '')],
  ['faturamento', 'Faturamento', 'faturamento'],
  ['recebiveis', 'A receber', 'recebiveis', () => pendentes().filter(r => r.dataPrevista < hoje()).length || ''],
  ['formas', 'Formas de pagamento', 'cartao'],
  ['contas', 'Contas a pagar', 'relatorio', () => db.contas.filter(contaVencida).length || ''],
  ['dre', 'Resultado do mês (DRE)', 'faturamento']
];
function desenharMenu() {
  document.getElementById('menu').innerHTML = MENU.map(m => {
    if (m.length === 1) return `<div class="grupo">${m[0]}</div>`;
    const [id, txt, icone, selo] = m;
    const n = selo ? selo() : '';
    const ativo = estado.pagina === id || (estado.pagina === 'novoPedido' && id === (estado.rascunho && ehMesa(estado.rascunho) ? 'mesas' : 'pedidos')) || (id === 'cardapio' && PAGINAS_CARDAPIO.some(x => x[0] === estado.pagina));
    return `<button data-acao="ir" data-pagina="${id}" class="${ativo ? 'ativo' : ''}" ${ativo ? 'aria-current="page"' : ''}>${ico(icone)}<span>${txt}</span>${n ? `<span class="selo">${n}</span>` : ''}</button>`;
  }).join('');
}

/* ---------- 9. Pedaços de HTML reutilizáveis ---------- */
function kpi(rotulo, valor, sub = '', cls = '') {
  return `<div class="kpi ${cls}"><small>${rotulo}</small><strong>${valor}</strong><span>${sub}</span></div>`;
}
function variacao(atual, anterior) {
  if (!anterior) return 'sem comparação';
  const p = ((atual - anterior) / anterior) * 100;
  return `<span class="${p >= 0 ? 'sobe' : 'desce'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1).replace('.', ',')}%</span>`;
}
const comparar = (atual, anterior, rotulo) => anterior ? variacao(atual, anterior) + ' vs. ' + rotulo : 'sem dados de ' + rotulo + ' para comparar';
// Curva do cardápio: separa os pratos em Campeões (15% que mais faturam), Promissores (15% seguintes),
// Pouco resultado (o resto que vendeu) e Sem venda (ativos no cardápio que não saíram no período).
const CLASSES_CURVA = [
  ['Campeão', 'ok', 'Os 15% de pratos que mais faturaram: nunca deixe faltar'],
  ['Promissor', 'atencao', 'Os 15% seguintes: bons candidatos a destaque e promoção'],
  ['Pouco resultado', 'neutro', 'Vendem pouco: reveja preço, foto ou se vale manter'],
  ['Sem venda', 'ruim', 'Ativos no cardápio, mas não saíram no período'],
];
const tagCurva = k => { const x = CLASSES_CURVA.find(y => y[0] === k); return `<span class="tag ${x[1]}" title="${x[2]}">${k}</span>`; };
function curvaCardapio(pedidos) {
  const o = {};
  pedidos.flatMap(p => p.itens || []).forEach(i => {
    const prato = i.pratoId && buscarPor('cardapio', i.pratoId);
    const k = prato ? prato.id : 'n:' + i.nome;
    o[k] ||= { nome: prato ? prato.nome : i.nome, qtd: 0, v: 0, precoCardapio: prato ? ((prato.tamanhos || []).length ? 'varios' : Number(prato.preco)) : null };
    o[k].qtd += Number(i.qtd) || 0; o[k].v += (Number(i.preco) || 0) * (Number(i.qtd) || 0);
  });
  const lista = Object.values(o).sort((a, b) => b.v - a.v || b.qtd - a.qtd);
  const total = soma(lista, x => x.v), n = lista.length;
  const corte1 = Math.max(1, Math.ceil(n * 0.15)), corte2 = corte1 + Math.ceil(n * 0.15);
  lista.forEach((x, i) => { x.pct = total ? x.v / total * 100 : 0; x.classe = i < corte1 ? 'Campeão' : i < corte2 ? 'Promissor' : 'Pouco resultado'; });
  const vendidos = new Set(Object.keys(o));
  db.cardapio.filter(p => p.ativo !== false && p.disponivel !== false && !vendidos.has(p.id))
    .forEach(p => lista.push({ nome: p.nome, qtd: 0, v: 0, pct: 0, classe: 'Sem venda', precoCardapio: (p.tamanhos || []).length ? 'varios' : Number(p.preco) }));
  return pedidos.length ? lista : [];
}
function botoesLinha(tipo, id) {
  return `<button class="btn-mini" data-acao="editar" data-tipo="${tipo}" data-id="${id}" aria-label="Editar">${ico('editar')}</button>` +
         `<button class="btn-mini perigo" data-acao="excluir" data-tipo="${tipo}" data-id="${id}" aria-label="Excluir">${ico('lixo')}</button>`;
}
function tabela(cabecalho, linhas, vazio = 'Nada por aqui ainda.') {
  if (!linhas.length) return `<div class="tabela-caixa"><div class="vazio"><b>${estado.busca ? 'Nenhum resultado para a busca' : 'Lista vazia'}</b>${estado.busca ? 'Tente outro termo.' : vazio}</div></div>`;
  return `<div class="tabela-caixa"><table><thead><tr>${cabecalho.map(c => `<th class="${c.startsWith('#') ? 'num' : ''}">${c.replace(/^#/, '')}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`;
}
// Cardápio, Categorias e Complementos ficam juntos, em abas, dentro do Cardápio.
const PAGINAS_CARDAPIO = [['cardapio', '🍽 Produtos'], ['categorias', '🗂 Categorias'], ['complementos', '➕ Complementos']];
const abasCardapio = atual => `<div class="abas abas-cardapio">${PAGINAS_CARDAPIO.map(([p, t]) => `<button class="${p === atual ? 'ativo' : ''}" data-acao="ir" data-pagina="${p}">${t}</button>`).join('')}</div>`;
function tituloPagina(titulo, sub, botao) {
  return `<div class="titulo-pagina"><div><h1>${titulo}</h1><p>${sub}</p></div>${botao || ''}</div>`;
}
const botaoNovo = (tipo, txt) => `<button class="btn-pri" data-acao="novo" data-tipo="${tipo}">+ ${txt}</button>`;
function seletorMes(chave) {
  return `<label>Mês <input type="month" data-filtro="${chave}" value="${f(chave, '') || mesDe(hoje())}"></label>`;
}

// 1500 -> "1,5 mil"; 2000000 -> "2 mi"
function compacto(v) {
  const f1 = x => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  if (v >= 1e9) return f1(v / 1e9) + ' bi';
  if (v >= 1e6) return f1(v / 1e6) + ' mi';
  if (v >= 1e3) return f1(v / 1e3) + ' mil';
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}
/* Gráfico de barras em SVG (uma série só: não precisa de legenda) */
function graficoBarras(pontos) {
  const L = 640, A = 230, esq = 56, dir = 8, topo = 12, base = 28;
  const max = Math.max(...pontos.map(p => p.valor), 100);
  // Escolhe um "degrau" redondo para o eixo (1, 2, 2,5 ou 5 × 10^n).
  const bruto = max / 4, pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * pot).find(v => v >= bruto);
  const teto = passo * 4;
  const largura = (L - esq - dir) / pontos.length;
  const barra = Math.max(4, Math.min(34, largura * 0.62));
  const y = v => topo + (A - topo - base) * (1 - v / teto);
  let svg = '';
  for (let i = 0; i <= 4; i++) {
    const v = (teto / 4) * i, yy = y(v);
    svg += `<line class="grade" x1="${esq}" x2="${L - dir}" y1="${yy}" y2="${yy}"/>`;
    svg += `<text x="${esq - 8}" y="${yy + 4}" text-anchor="end">${compacto(v)}</text>`;
  }
  const pular = Math.ceil(pontos.length / (window.innerWidth <= 860 ? 7 : 14)); // menos rótulos no celular
  pontos.forEach((p, i) => {
    const cx = esq + largura * i + largura / 2, x = cx - barra / 2, y0 = y(0), y1 = y(p.valor);
    const alt = y0 - y1, r = Math.min(4, alt, barra / 2);
    const caminho = alt <= 0 ? '' : `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + barra - r} Q${x + barra},${y1} ${x + barra},${y1 + r} V${y0} Z`;
    const dica = `<b>${brl(p.valor)}</b>${esc(p.dica)}`;
    svg += `<rect class="alvo" x="${esq + largura * i}" y="${topo}" width="${largura}" height="${A - topo - base}" data-dica="${esc(dica)}"/>`;
    if (caminho) svg += `<path class="barra ${p.atual ? 'atual' : ''}" d="${caminho}" data-dica="${esc(dica)}"/>`;
    if (i % pular === 0 || i === pontos.length - 1) svg += `<text x="${cx}" y="${A - 8}" text-anchor="middle">${esc(p.rotulo)}</text>`;
  });
  return `<svg viewBox="0 0 ${L} ${A}" role="img" aria-label="Gráfico de faturamento">${svg}</svg>`;
}
function serieFaturamento(periodo) {
  const h = hoje(), pts = [];
  if (periodo === 'dia') {
    for (let i = 13; i >= 0; i--) {
      const d = somaDias(h, -i);
      pts.push({ rotulo: dataCurta(d), valor: faturado(d, d), dica: `${DIAS_SEM[deISO(d).getDay()]}, ${dataBR(d)}`, atual: i === 0 });
    }
  } else if (periodo === 'semana') {
    const s0 = inicioSemana(h);
    for (let i = 7; i >= 0; i--) {
      const ini = somaDias(s0, -7 * i), fim = somaDias(ini, 6);
      pts.push({ rotulo: dataCurta(ini), valor: faturado(ini, fim), dica: `Semana de ${dataCurta(ini)} a ${dataCurta(fim)}`, atual: i === 0 });
    }
  } else {
    const d = deISO(h);
    for (let i = 11; i >= 0; i--) {
      const m = isoDe(new Date(d.getFullYear(), d.getMonth() - i, 1)).slice(0, 7);
      pts.push({ rotulo: nomeMes(m), valor: soma(db.vendas.filter(v => mesDe(v.data) === m), v => v.valor), dica: `Mês de ${nomeMes(m)}`, atual: i === 0 });
    }
  }
  return pts;
}
function barrasH(itens) {
  const total = soma(itens, i => i[1]) || 1, max = Math.max(...itens.map(i => i[1]), 1);
  return `<div class="barras-h">${itens.map(([nome, v]) => `
    <div class="linha"><span>${esc(nome)}</span><div class="trilho"><i style="width:${(v / max) * 100}%"></i></div>
    <span class="valor">${brl(v)}<small>${Math.round((v / total) * 100)}%</small></span></div>`).join('')}</div>`;
}
const agrupar = (lista, chave, valor, ordem) => (ordem || [...new Set(lista.map(x => x[chave]))]).map(k => [k, soma(lista.filter(x => x[chave] === k), valor)]).filter(x => x[1] > 0);

// A lista de "A receber" que aparece na tela (abas + origem + busca).
function listaRecebiveis() {
  const h = hoje(), sit = f('recSit', 'pendentes'), origem = f('recOrigem', '');
  const lista = db.recebiveis.filter(r => (!origem || r.origem === origem) &&
    (sit === 'todos' || (sit === 'pendentes' && !r.recebido) || (sit === 'recebidos' && r.recebido) || (sit === 'atrasados' && !r.recebido && r.dataPrevista < h)));
  return filtrarBusca('recebiveis', lista);
}

/* ---------- 10. Páginas ---------- */
const PAGINAS = {
  painel() {
    const h = hoje(), sem = inicioSemana(h), mes = h.slice(0, 8) + '01';
    const ontem = somaDias(h, -1);
    const semPassIni = somaDias(sem, -7), semPassFim = somaDias(h, -7);
    const dH = deISO(h);
    const mesPassIni = isoDe(new Date(dH.getFullYear(), dH.getMonth() - 1, 1));
    const ultimoDiaMesPass = new Date(dH.getFullYear(), dH.getMonth(), 0).getDate();
    const mesPassFim = isoDe(new Date(dH.getFullYear(), dH.getMonth() - 1, Math.min(dH.getDate(), ultimoDiaMesPass)));
    const fHoje = faturado(h, h), fSem = faturado(sem, h), fMes = faturado(mes, h);
    const resHoje = db.reservas.filter(r => r.data === h && r.status !== 'Cancelada');
    const pessoasHoje = soma(resHoje, r => r.pessoas);
    const meta = Number(db.config.metaMensal) || 0;
    const periodos = [['dia', 'Diário'], ['semana', 'Semanal'], ['mes', 'Mensal']];
    const vendasMes = db.vendas.filter(v => v.data >= mes && v.data <= h);
    const baixos = db.estoque.filter(i => statusEstoque(i).cls !== 'ok');
    const esgotados = db.cardapio.filter(p => !p.disponivel);
    return `
      <div class="banner">
        <div>
          <h1>${new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite'}${db.config.nomeUsuario ? ', ' + esc(db.config.nomeUsuario) : ''}!</h1>
          <p>Hoje, ${DIAS_SEM[dH.getDay()]} ${dataBR(h)}: <b>${resHoje.length} reserva(s)</b> para <b>${pessoasHoje} pessoa(s)</b>. <b>${db.pedidos.filter(pedidoAberto).length} pedido(s)</b> em andamento. ${caixaAberto() ? `Caixa aberto desde ${horaDe(caixaAberto().abertoEm)}.` : '<b>Caixa fechado.</b>'} ${baixos.length ? `${baixos.length} item(ns) de estoque pedem atenção.` : 'Estoque em dia.'}</p>
          <button class="btn-claro" data-acao="ir" data-pagina="novoPedido">+ Novo pedido</button>
          ${caixaAberto() ? '' : '<button class="btn-claro" data-acao="abrirCaixa" style="margin-left:6px">Abrir caixa</button>'}
          <button class="btn-claro" data-acao="novo" data-tipo="reservas" style="margin-left:6px">+ Nova reserva</button>
          <button class="btn-claro" data-acao="novo" data-tipo="vendas" style="margin-left:6px">+ Lançar faturamento</button>
        </div>
        <img src="img/pizza.jpg" alt="">
      </div>

      <div class="kpis">
        ${kpi('Faturamento de hoje', brl(fHoje), comparar(fHoje, faturado(ontem, ontem), 'ontem'), 'destaque')}
        ${kpi('Nesta semana', brl(fSem), comparar(fSem, faturado(semPassIni, semPassFim), 'semana passada'))}
        ${kpi('Neste mês', brl(fMes), comparar(fMes, faturado(mesPassIni, mesPassFim), 'mês passado'))}
        ${kpi('Meta do mês', meta ? Math.round((fMes / meta) * 100) + '%' : '—', meta ? `de ${brl(meta)}` : 'defina em Configurações')}
      </div>

      <div class="secao-titulo">
        <h2>Faturamento</h2>
        <div class="abas" role="tablist">${periodos.map(([k, t]) => `<button role="tab" aria-selected="${estado.periodo === k}" class="${estado.periodo === k ? 'ativo' : ''}" data-acao="periodo" data-valor="${k}">${t}</button>`).join('')}</div>
      </div>
      <div class="grafico-caixa">
        <div class="legenda-graf"><span>${{ dia: 'Últimos 14 dias', semana: 'Últimas 8 semanas (segunda a domingo)', mes: 'Últimos 12 meses' }[estado.periodo]} · a barra vermelha é o período atual · passe o mouse para ver o valor</span></div>
        ${graficoBarras(serieFaturamento(estado.periodo))}
      </div>

      <div class="duas-colunas" style="margin-top:18px">
        <div class="caixa"><h3>Faturamento do mês por canal</h3>${vendasMes.length ? barrasH(agrupar(vendasMes, 'canal', v => v.valor, CANAIS)) : '<p class="vazio">Sem vendas neste mês.</p>'}</div>
        <div class="caixa"><h3>Atenção hoje</h3>
          <div class="lista-mini">
            ${baixos.slice(0, 4).map(i => `<div class="item-mini"><div class="info"><b>${esc(i.nome)}</b><small>${num(i.quantidade)} ${esc(i.unidade)} (mínimo ${num(i.minimo)})</small></div><span class="tag ${statusEstoque(i).cls}">${statusEstoque(i).txt}</span></div>`).join('')}
            ${esgotados.slice(0, 3).map(p => `<div class="item-mini"><div class="info"><b>${esc(p.nome)}</b><small>Cardápio</small></div><span class="tag ruim">Esgotado</span></div>`).join('')}
            ${!baixos.length && !esgotados.length ? '<p class="vazio">Tudo certo por aqui. ✅</p>' : ''}
          </div>
          ${baixos.length > 4 ? `<button class="link" data-acao="ir" data-pagina="estoque" style="margin-top:10px">+${baixos.length - 4} no estoque →</button> ` : ''}
          ${esgotados.length > 3 ? `<button class="link" data-acao="ir" data-pagina="cardapio" style="margin-top:10px">+${esgotados.length - 3} no cardápio →</button>` : ''}
        </div>
      </div>`;
  },

  clientes() {
    const segF = f('cliSeg', '');
    const segDe = new Map(db.clientes.map(c => [c.id, segmentoCliente(c)]));
    const lista = filtrarBusca('clientes', db.clientes.filter(c => !segF || segDe.get(c.id) === segF)).sort((a, b) => a.nome.localeCompare(b.nome));
    const h = hoje();
    const mesAtual = h.slice(5, 7);
    const aniversariantes = db.clientes.filter(c => c.aniversario && c.aniversario.slice(5, 7) === mesAtual);
    const linhas = lista.map(c => {
      const res = db.reservas.filter(r => r.clienteId === c.id && r.status !== 'Cancelada');
      const ultima = res.filter(r => r.data <= h).map(r => r.data).sort().pop();
      const rc = resumoCliente(c);
      return `<tr class="clicavel" data-acao="detalhe" data-tipo="clientes" data-id="${c.id}">
        <td><b>${esc(c.nome)}</b><small>${esc(c.email || '')}</small></td>
        <td>${tagSegmento(segDe.get(c.id))}</td>
        <td>${linkWhats(c.telefone)}</td>
        <td>${c.aniversario ? dataCurta(c.aniversario) : '—'}</td>
        <td class="num">${res.length}</td>
        <td class="num">${rc.n}</td>
        <td class="num">${rc.n ? brl(rc.ticket) : '—'}</td>
        <td>${rc.ultima ? dataBR(rc.ultima) : '—'}${ultima ? `<small>visita ${dataBR(ultima)}</small>` : ''}</td>
        <td class="acoes">${botoesLinha('clientes', c.id)}</td></tr>`;
    });
    return tituloPagina('Clientes', `Quem frequenta o ${esc(nomeLoja())}. Clique numa linha para ver o histórico.`, botaoNovo('clientes', 'Novo cliente')) +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Clientes cadastrados', db.clientes.length)}
        ${kpi('Aniversariantes do mês', aniversariantes.length, aniversariantes.slice(0, 3).map(c => esc(c.nome.split(' ')[0])).join(', '))}
        ${kpi('Com reserva futura', new Set(db.reservas.filter(r => r.data >= h && r.status !== 'Cancelada').map(r => r.clienteId)).size)}
      </div>` +
      `<div class="chips">${[['', 'Todos', db.clientes.length], ...SEGMENTOS.map(([s]) => [s, s, [...segDe.values()].filter(x => x === s).length])].map(([k, t, n]) => `<button class="chip ${segF === k ? 'ativo' : ''}" data-acao="filtro" data-chave="cliSeg" data-valor="${k}" title="${esc((SEGMENTOS.find(x => x[0] === k) || [])[2] || 'Todos os clientes')}">${t} <small>(${n})</small></button>`).join('')}</div>
      <div class="filtros"><button class="btn-sec" data-acao="exportarClientes">⬇ Baixar planilha (CSV)</button><span class="ajuda">Abre no Excel ou no Google Planilhas. Baixa só o segmento escolhido.</span>
        <details class="ajuste-seg"><summary>Regras dos segmentos</summary>
          <label>Fiel a partir de <input type="number" min="2" step="1" data-config="pedidosFiel" value="${db.config.pedidosFiel}" style="width:60px"> pedidos</label>
          <label>Em risco após <input type="number" min="1" step="1" data-config="diasEmRisco" value="${db.config.diasEmRisco}" style="width:60px"> dias sem comprar</label>
          <label>Perdido após <input type="number" min="1" step="1" data-config="diasPerdido" value="${db.config.diasPerdido}" style="width:60px"> dias</label>
        </details></div>` +
      tabela(['Cliente', 'Segmento', 'WhatsApp', 'Aniversário', '#Reservas', '#Pedidos', '#Ticket médio', 'Última compra', ''], linhas, 'Cadastre o primeiro cliente no botão acima.');
  },

  reservas() {
    const h = hoje();
    const quando = f('resQuando', 'proximas');
    const status = f('resStatus', '');
    const dia = f('resDia', h);
    let lista = db.reservas.filter(r => {
      if (status && r.status !== status) return false;
      if (quando === 'proximas') return r.data >= h;
      if (quando === 'dia') return r.data === dia;
      if (quando === 'passadas') return r.data < h;
      return true;
    });
    lista = filtrarBusca('reservas', lista).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora) * (quando === 'passadas' ? -1 : 1));
    const doDia = db.reservas.filter(r => r.data === h && r.status !== 'Cancelada');
    const linhas = lista.map(r => `<tr>
      <td><b>${dataBR(r.data)}</b><small>${DIAS_SEM[deISO(r.data).getDay()]} · ${esc(r.hora)}</small></td>
      <td><button class="link" style="font-size:13.5px;color:var(--tinta)" data-acao="detalhe" data-tipo="clientes" data-id="${r.clienteId}"><b>${esc(nomeCliente(r.clienteId))}</b></button><small>${esc([r.ocasiao, r.obs].filter(Boolean).join(' · '))}</small></td>
      <td class="num">${r.pessoas}</td>
      <td>${esc(r.mesa || '—')}</td>
      <td><select data-acao-mudar="statusReserva" data-id="${r.id}" aria-label="Situação da reserva">${STATUS_RESERVA.map(s => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select> <span class="tag ${clsStatusReserva(r.status)}">${r.status}</span></td>
      <td class="acoes">${botoesLinha('reservas', r.id)}</td></tr>`);
    return tituloPagina('Agenda de reservas', 'Controle das mesas reservadas.', botaoNovo('reservas', 'Nova reserva')) +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Reservas hoje', doDia.length, `${soma(doDia, r => r.pessoas)} pessoas esperadas`, 'destaque')}
        ${kpi('Pendentes de confirmação', db.reservas.filter(r => r.status === 'Pendente' && r.data >= h).length, 'a partir de hoje')}
        ${kpi('Próximos 7 dias', db.reservas.filter(r => r.data >= h && r.data <= somaDias(h, 7) && r.status !== 'Cancelada').length, 'reservas ativas')}
      </div>
      <div class="filtros">
        <div class="abas">${[['proximas', 'Próximas'], ['dia', 'Um dia'], ['passadas', 'Passadas'], ['todas', 'Todas']].map(([k, t]) => `<button class="${quando === k ? 'ativo' : ''}" data-acao="filtro" data-chave="resQuando" data-valor="${k}">${t}</button>`).join('')}</div>
        ${quando === 'dia' ? `<label>Dia <input type="date" data-filtro="resDia" value="${dia}"></label>` : ''}
        <label>Situação <select data-filtro="resStatus"><option value="">Todas</option>${STATUS_RESERVA.map(s => `<option ${s === status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>` +
      tabela(['Data', 'Cliente', '#Pessoas', 'Mesa', 'Situação', ''], linhas, 'Nenhuma reserva nesse filtro.');
  },

  cardapio() {
    const cat = f('catCardapio', '');
    const disp = f('dispCardapio', '');
    let lista = db.cardapio.filter(p => (!cat || p.categoria === cat) && (disp === '' || String(!!p.disponivel) === disp));
    lista = filtrarBusca('cardapio', lista).sort((a, b) => ordemCat(a.categoria) - ordemCat(b.categoria) || a.nome.localeCompare(b.nome));
    const chips = [['', 'Todos', '🍽', db.cardapio.length], ...nomesCategorias().map(c => [c, c, emojiCat(c), db.cardapio.filter(p => p.categoria === c).length])];
    const disponiveis = db.cardapio.filter(p => p.disponivel).length;
    return tituloPagina('Cardápio', `${disponiveis} de ${db.cardapio.length} pratos disponíveis hoje.`, `<div style="display:flex;gap:8px;flex-wrap:wrap">${db.cardapio.some(codigoDe) ? '<button class="btn-sec" data-acao="imprimirCodigos">🖨 Lista de códigos</button>' : ''}${botaoNovo('cardapio', 'Novo prato')}</div>`) + abasCardapio('cardapio') +
      (pratosSemCodigo().length ? `<p class="nota">🔢 ${pratosSemCodigo().length} prato(s) sem código. Com o código, o caixa lança o prato digitando só um número. <button class="btn-ver" data-acao="numerarPratos">Numerar</button></p>` : '') +
      `<div class="chips">${chips.map(([k, t, e, n]) => `<button class="chip ${cat === k ? 'ativo' : ''}" data-acao="filtro" data-chave="catCardapio" data-valor="${esc(k)}"><b>${esc(e)}</b>${esc(t)} <small>(${n})</small></button>`).join('')}</div>
      <div class="filtros"><div class="abas">${[['', 'Todos'], ['true', 'Disponíveis'], ['false', 'Esgotados']].map(([k, t]) => `<button class="${disp === k ? 'ativo' : ''}" data-acao="filtro" data-chave="dispCardapio" data-valor="${k}">${t}</button>`).join('')}</div></div>` +
      (lista.length ? `<div class="grade-pratos">${lista.map(p => `
        <article class="prato ${p.disponivel ? '' : 'esgotado'}">
          <div class="selo-cat" aria-hidden="true">${esc(emojiCat(p.categoria))}</div>
          <div class="corpo">
            <h3>${seloCodigo(p)}${esc(p.nome)}</h3>
            <p>${esc(p.descricao || p.categoria)}</p>
            ${ehCombo(p) ? `<p class="config-prato"><span class="tag neutro">Combo</span> ${(p.etapas || []).map(e => esc(e.nome)).join(' + ')}</p>` : ''}
            ${tamanhosDe(p).length ? `<p class="config-prato">${tamanhosDe(p).map(t => `${esc(t.nome)} ${brl(t.preco)}${t.sabores > 1 ? ` <small>(até ${t.sabores} sabores)</small>` : ''}`).join(' · ')}</p>` : ''}
            ${gruposDe(p).length ? `<p class="config-prato">➕ ${gruposDe(p).map(g => esc(g.nome)).join(', ')}</p>` : ''}
            <div class="rodape">
              <span class="preco">${tamanhosDe(p).length ? '<small>a partir de</small> ' : ''}${brl(precoAPartir(p))}</span>
              <span>
                <button class="btn-mini" data-acao="alternarPrato" data-id="${p.id}" title="Mudar disponibilidade"><span class="tag ${p.disponivel ? 'ok' : 'ruim'}">${p.disponivel ? 'Disponível' : 'Esgotado'}</span></button>
                ${botoesLinha('cardapio', p.id)}
              </span>
            </div>
          </div>
        </article>`).join('')}</div>` : tabela([], [], 'Nenhum prato nesse filtro.'));
  },

  contas() {
    const aba = f('contasAba', 'contas');
    const abas = `<div class="abas abas-cardapio">${[['contas', '🧾 Contas'], ['custosFixos', '📌 Custos fixos'], ['fornecedores', '🚚 Fornecedores']].map(([k, t]) => `<button class="${aba === k ? 'ativo' : ''}" data-acao="filtro" data-chave="contasAba" data-valor="${k}">${t}</button>`).join('')}</div>`;
    const h = hoje(), mes = f('contasMes', '') || mesDe(h);
    if (aba === 'fornecedores') {
      const lista = filtrarBusca('fornecedores', [...db.fornecedores]).sort((a, b) => a.nome.localeCompare(b.nome));
      return tituloPagina('Fornecedores', 'De quem o restaurante compra.', botaoNovo('fornecedores', 'Novo fornecedor')) + abas +
        tabela(['Fornecedor', 'WhatsApp', 'Fornece', '#Gasto no ano', ''], lista.map(x => `<tr><td><b>${esc(x.nome)}</b>${x.obs ? `<small>${esc(x.obs)}</small>` : ''}</td><td>${linkWhats(x.telefone)}</td><td>${esc(x.categoria || '—')}</td>
          <td class="num">${brl(soma(db.contas.filter(c => c.fornecedorId === x.id && c.vencimento.slice(0, 4) === h.slice(0, 4)), c => c.valor))}</td><td class="acoes">${botoesLinha('fornecedores', x.id)}</td></tr>`), 'Nenhum fornecedor cadastrado.');
    }
    if (aba === 'custosFixos') {
      const lista = filtrarBusca('custosFixos', [...db.custosFixos]).sort((a, b) => a.dia - b.dia);
      return tituloPagina('Custos fixos', 'Contas que se repetem todo mês. Um clique lança todas como contas a pagar do mês.', botaoNovo('custosFixos', 'Novo custo fixo')) + abas +
        `<div class="filtros">${seletorMes('contasMes')}<button class="btn-sec" data-acao="lancarFixos">📌 Lançar os custos fixos de ${nomeMes(mes)}</button><span class="ajuda">Não lança de novo o que já foi lançado no mês.</span></div>` +
        `<div class="kpis" style="margin-bottom:18px">${kpi('Total por mês', brl(soma(db.custosFixos.filter(c => c.ativo), c => c.valor)), `${db.custosFixos.filter(c => c.ativo).length} custo(s) ativo(s)`, 'destaque')}</div>` +
        tabela(['Custo', 'Categoria', 'Dia', '#Valor', 'Situação', ''], lista.map(c => `<tr><td><b>${esc(c.nome)}</b>${c.fornecedorId ? `<small>${esc(nomeFornecedor(c.fornecedorId))}</small>` : ''}</td><td>${esc(c.categoria)}</td><td>dia ${c.dia}</td><td class="num">${brl(c.valor)}</td>
          <td>${c.ativo ? (db.contas.some(x => x.custoFixoId === c.id && mesDe(x.vencimento) === mes) ? '<span class="tag ok">Lançado</span>' : '<span class="tag atencao">Falta lançar</span>') : '<span class="tag neutro">Desativado</span>'}</td><td class="acoes">${botoesLinha('custosFixos', c.id)}</td></tr>`), 'Cadastre aluguel, salários, internet...');
    }
    const sit = f('contasSit', '');
    const doMes = db.contas.filter(c => mesDe(c.vencimento) === mes);
    const vencidas = db.contas.filter(contaVencida);
    let lista = sit === 'vencidas' ? vencidas : doMes.filter(c => !sit || (sit === 'pagas' ? c.pago : !c.pago));
    lista = filtrarBusca('contas', lista).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const semana = somaDias(h, 7);
    const linhas = lista.map(c => `<tr>
      <td><b>${esc(c.nome)}</b><small>${esc([nomeFornecedor(c.fornecedorId), c.obs].filter(Boolean).join(' · '))}</small></td>
      <td>${esc(c.categoria)}<small>${esc(tipoCusto(c))}</small></td>
      <td>${dataBR(c.vencimento)}</td>
      <td class="num">${brl(c.valor)}</td>
      <td>${c.pago ? `<span class="tag ok">Paga</span><small>${dataBR(c.dataPagamento)}${c.forma ? ' · ' + esc(c.forma) : ''}</small>` : contaVencida(c) ? '<span class="tag ruim">Vencida</span>' : c.vencimento <= semana ? '<span class="tag atencao">Vence logo</span>' : '<span class="tag neutro">A pagar</span>'}</td>
      <td class="acoes"><button class="btn-ver" data-acao="pagarConta" data-id="${c.id}">${c.pago ? 'Desfazer' : '✓ Pagar'}</button>${botoesLinha('contas', c.id)}</td></tr>`);
    return tituloPagina('Contas a pagar', 'Fornecedores, aluguel, salários, impostos... Tudo o que sai, para fechar o resultado do mês.', botaoNovo('contas', 'Nova conta')) + abas +
      (vencidas.length ? `<p class="nota alerta">⚠ ${vencidas.length} conta(s) vencida(s), somando ${brl(soma(vencidas, c => c.valor))}. <button class="link" data-acao="filtro" data-chave="contasSit" data-valor="vencidas">ver</button></p>` : '') +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Total do mês', brl(soma(doMes, c => c.valor)), `${doMes.length} conta(s) em ${nomeMes(mes)}`, 'destaque')}
        ${kpi('Já pago', brl(soma(doMes.filter(c => c.pago), c => c.valor)))}
        ${kpi('Falta pagar', brl(soma(doMes.filter(c => !c.pago), c => c.valor)), `${brl(soma(db.contas.filter(c => !c.pago && c.vencimento >= h && c.vencimento <= semana), c => c.valor))} nos próximos 7 dias`)}
      </div>
      <div class="filtros">${seletorMes('contasMes')}
        <div class="abas">${[['', 'Todas do mês'], ['abertas', 'A pagar'], ['pagas', 'Pagas'], ['vencidas', 'Vencidas (todas)']].map(([k, t]) => `<button class="${sit === k ? 'ativo' : ''}" data-acao="filtro" data-chave="contasSit" data-valor="${k}">${t}</button>`).join('')}</div>
        <details class="ajuste-seg"><summary>Categorias</summary><textarea rows="6" data-config-lista="categoriasConta" style="width:260px">${esc((Array.isArray(db.config.categoriasConta) ? db.config.categoriasConta : []).join('\n'))}</textarea><span class="ajuda">Uma por linha.</span></details>
      </div>` +
      tabela(['Conta', 'Categoria', 'Vencimento', '#Valor', 'Situação', ''], linhas, 'Nenhuma conta nesse mês. Lance as compras e os custos fixos (aba "Custos fixos").');
  },

  dre() {
    const mes = f('dreMes', '') || mesDe(hoje());
    const r = resultadoDoMes(mes), ant = resultadoDoMes(mesDe(somaDias(mes + '-01', -1)));
    const pct = v => r.receita ? ` <small>${(v / r.receita * 100).toFixed(1).replace('.', ',')}%</small>` : '';
    const L = (rot, v, cls = '', sinal = '−') => `<div class="${cls}"><span>${rot}</span><span>${v ? (sinal ? sinal + ' ' : '') + brl(v) : '—'}${pct(v)}</span></div>`;
    const cats = lista => Object.entries(lista).sort((a, b) => b[1] - a[1]).map(([k, v]) => L('&nbsp;&nbsp;' + esc(k), v, 'sub')).join('');
    const falta = r.pontoEquilibrio ? Math.max(0, r.pontoEquilibrio - r.receita) : 0;
    return tituloPagina('Resultado do mês (DRE)', 'Quanto entrou, quanto saiu e quanto sobrou. As contas entram pelo mês do vencimento.') +
      `<div class="filtros">${seletorMes('dreMes')}<button class="link" data-acao="ir" data-pagina="contas">lançar contas →</button></div>
      <div class="kpis" style="margin-bottom:18px">
        ${kpi('Vendas', brl(r.receita), comparar(r.receita, ant.receita, nomeMes(ant.mes)), 'destaque')}
        ${kpi('Margem de contribuição', brl(r.margem), r.receita ? `${(r.margem / r.receita * 100).toFixed(1).replace('.', ',')}% das vendas` : '')}
        ${kpi(r.resultado >= 0 ? 'Lucro' : 'Prejuízo', brl(Math.abs(r.resultado)), ant.receita || ant.fixos ? `no mês anterior: ${brl(ant.resultado)}` : '', r.resultado >= 0 ? '' : 'alerta')}
        ${kpi('Ponto de equilíbrio', r.pontoEquilibrio ? brl(r.pontoEquilibrio) : '—', r.pontoEquilibrio ? (falta ? `faltam ${brl(falta)} em vendas para empatar` : 'já passou: o mês está pagando as contas ✔') : !r.receita && r.fixos ? 'sem vendas no mês' : r.fixos ? 'a margem está negativa' : db.custosFixos.some(c => c.ativo) ? 'lance os custos fixos do mês em Contas a pagar' : 'cadastre os custos fixos')}
      </div>
      <div class="duas-colunas">
        <div class="caixa"><h3>Demonstrativo de ${nomeMes(mes)}</h3><div class="resumo-linhas dre">
          ${L('Vendas (faturamento)', r.receita, '', '')}
          ${L('Taxas de cartão e aplicativos', r.taxas)}
          ${L('Comissões dos canais', r.comissoes)}
          ${L('= Receita líquida', r.liquida, 'total', '')}
          ${L('Custos variáveis', r.variaveis)}
          ${L('&nbsp;&nbsp;Entregadores (entregas e diárias)', r.entregadores, 'sub')}${cats(r.porCatVar)}
          ${L('= Margem de contribuição', r.margem, 'total', '')}
          ${L('Custos fixos', r.fixos)}${cats(r.porCatFixo)}
          ${L(r.resultado >= 0 ? '= Lucro do mês' : '= Prejuízo do mês', Math.abs(r.resultado), 'total ' + (r.resultado >= 0 ? 'positivo' : 'negativo'), '')}
        </div>
        ${r.abertas ? `<p class="ajuda">Inclui ${brl(r.abertas)} em contas ainda não pagas.</p>` : ''}</div>
        <div class="caixa"><h3>Como ler</h3>
          <p style="margin-top:0;font-size:13.5px;color:var(--tinta-2)"><b>Margem de contribuição</b> é o que sobra de cada venda depois dos custos que crescem junto com ela (ingredientes, embalagens, taxas, entregadores). É com ela que se pagam os custos fixos.</p>
          <p style="font-size:13.5px;color:var(--tinta-2)"><b>Ponto de equilíbrio</b> = custos fixos ÷ margem (%). É quanto o restaurante precisa vender no mês para não ter prejuízo.</p>
          ${r.pontoEquilibrio ? `<div class="barra-meta"><span style="width:${Math.min(100, r.receita / r.pontoEquilibrio * 100).toFixed(0)}%"></span></div><p class="ajuda">${(r.receita / r.pontoEquilibrio * 100).toFixed(0)}% do ponto de equilíbrio.</p>` : ''}
          <p style="font-size:13px;color:var(--tinta-3)">Os entregadores vêm dos pedidos entregues e dos acertos: não lance de novo como conta.</p>
        </div>
      </div>`;
  },

  cupons() {
    const lista = filtrarBusca('cupons', [...db.cupons]).sort((a, b) => a.codigo.localeCompare(b.codigo));
    const linhas = lista.map(c => {
      const usos = usosCupom(c.codigo), vencido = c.validade && c.validade < hoje();
      return `<tr>
      <td><b>${esc(c.codigo)}</b>${c.descricao ? `<small>${esc(c.descricao)}</small>` : ''}</td>
      <td>${regraCupomTexto(c)}<small>${(c.usos || []).map(esc).join(', ')}</small></td>
      <td class="num">${usos.length}${Number(c.limite) ? ' / ' + c.limite : ''}<small>${brl(soma(usos, p => p.descontoCupom))} em descontos</small></td>
      <td>${c.validade ? dataBR(c.validade) : 'sem prazo'}</td>
      <td>${!c.ativo ? '<span class="tag neutro">Desativado</span>' : vencido ? '<span class="tag ruim">Vencido</span>' : Number(c.limite) && usos.length >= c.limite ? '<span class="tag atencao">Esgotado</span>' : '<span class="tag ok">Ativo</span>'}</td>
      <td class="acoes">${botoesLinha('cupons', c.id)}</td></tr>`;
    });
    return tituloPagina('Cupons de desconto', 'Códigos que o atendente aplica no Novo pedido. O desconto vale sobre os itens (sem a taxa de entrega).', botaoNovo('cupons', 'Novo cupom')) +
      `<p class="nota">💡 Cupom não precisa da senha do gerente: as regras dele (mínimo, validade, limite) já fazem o controle.</p>` +
      tabela(['Cupom', 'Regra', '#Usos', 'Validade', 'Situação', ''], linhas, 'Nenhum cupom cadastrado.');
  },

  canais() {
    const lista = filtrarBusca('canais', [...db.canais]);
    const mes = mesDe(hoje());
    const linhas = lista.map(c => `<tr>
      <td><b>${esc(c.nome)}</b></td>
      <td>${(c.usos || []).map(esc).join(', ')}<small>${canalAutomatico(c) ? 'automático' : 'atendido pela equipe'}</small></td>
      <td class="num">${Number(c.comissao) ? num(c.comissao) + '%' : '—'}</td>
      <td class="num">${db.pedidos.filter(p => p.canal === c.nome && mesDe(p.data) === mes && p.status !== 'Cancelado').length}</td>
      <td>${c.ativo ? '<span class="tag ok">Ativo</span>' : '<span class="tag neutro">Desativado</span>'}</td>
      <td class="acoes">${botoesLinha('canais', c.id)}</td></tr>`);
    return tituloPagina('Canais de venda', 'De onde os pedidos chegam. Usado no relatório.', botaoNovo('canais', 'Novo canal')) +
      `<p class="nota">💡 iFood e 99Food já são tipos de pedido. Os canais <b>atendidos pela equipe</b> (balcão, WhatsApp, telefone) aparecem ao lançar um pedido. Os <b>automáticos</b> (Brendi, site) não aparecem, porque o pedido já chega com o canal. A comissão serve para o relatório mostrar quanto cada canal custa.</p>` +
      tabela(['Canal', 'Aparece em', '#Comissão', '#Pedidos no mês', 'Situação', ''], linhas, 'Cadastre os canais no botão acima.');
  },

  complementos() {
    const lista = filtrarBusca('grupos', [...db.grupos]).sort((a, b) => a.nome.localeCompare(b.nome));
    const linhas = lista.map(g => `<tr>
      <td><b>${esc(g.nome)}</b><small>${regraTexto(g)}</small></td>
      <td><span>${(g.opcoes || []).map(o => `${esc(o.nome)}${Number(o.preco) ? ' <small style="display:inline;margin:0">+' + brl(o.preco) + '</small>' : ''}`).join(', ')}</span></td>
      <td class="num">${pratosDoGrupo(g).length}${db.categorias.some(c => (c.grupoIds || []).includes(g.id)) ? `<small>via ${db.categorias.filter(c => (c.grupoIds || []).includes(g.id)).map(c => esc(c.nome)).join(', ')}</small>` : ''}</td>
      <td>${g.ativo !== false ? '<span class="tag ok">Ativo</span>' : '<span class="tag neutro">Desativado</span>'}</td>
      <td class="acoes">${botoesLinha('grupos', g.id)}</td></tr>`);
    return tituloPagina('Complementos', 'Grupos de escolhas que podem ser ligados a vários pratos: borda, ponto da carne, adicionais, molhos...', botaoNovo('grupos', 'Novo grupo')) + abasCardapio('complementos') +
      `<p class="nota">💡 Depois de criar o grupo, ligue ele a uma <b>categoria</b> (vale para todos os pratos dela, na aba Categorias) ou a um <b>prato</b> só (na aba Produtos). Mínimo 0 = opcional; mínimo 1 = o atendente é obrigado a escolher.</p>` +
      tabela(['Grupo', 'Opções', '#Pratos', 'Situação', ''], linhas, 'Nenhum grupo de complementos ainda.');
  },

  categorias() {
    const lista = filtrarBusca('categorias', categoriasOrdenadas());
    const linhas = lista.map(c => `<tr>
      <td><b>${esc(c.emoji)} ${esc(c.nome)}</b></td>
      <td>${esc(c.setor)}</td>
      <td class="num">${db.cardapio.filter(p => p.categoria === c.nome).length}</td>
      <td>${(c.grupoIds || []).map(id => buscarPor('grupos', id)).filter(Boolean).map(g => esc(g.nome)).join(', ') || '—'}</td>
      <td class="num">${num(c.ordem)}</td>
      <td class="acoes">${botoesLinha('categorias', c.id)}</td></tr>`);
    const setores = [...new Set(db.categorias.map(c => c.setor))];
    return tituloPagina('Categorias do cardápio', 'Como o cardápio é dividido e em que setor cada categoria é preparada.', botaoNovo('categorias', 'Nova categoria')) + abasCardapio('categorias') +
      `<p class="nota">💡 Setores em uso: <b>${setores.map(esc).join(', ') || '—'}</b>. A comanda de preparo sai uma por setor (ex.: bebidas vão para o Bar, pratos para a Cozinha).</p>` +
      tabela(['Categoria', 'Setor', '#Pratos', 'Complementos', '#Ordem', ''], linhas, 'Cadastre as categorias no botão acima.');
  },

  estoque() {
    const so = f('estoqueBaixo', '');
    const cat = f('estoqueCat', '');
    let lista = db.estoque.filter(i => (!so || statusEstoque(i).cls !== 'ok') && (!cat || i.categoria === cat));
    lista = filtrarBusca('estoque', lista).sort((a, b) => a.nome.localeCompare(b.nome));
    const baixos = db.estoque.filter(i => statusEstoque(i).cls !== 'ok');
    const linhas = lista.map(i => {
      const st = statusEstoque(i);
      return `<tr>
        <td><b>${esc(i.nome)}</b><small>${esc(i.categoria)}${i.fornecedor ? ' · ' + esc(i.fornecedor) : ''}</small></td>
        <td><span class="qtd"><button class="btn-bola verde" data-acao="ajustarEstoque" data-id="${i.id}" data-valor="-1" aria-label="Diminuir 1">−</button><span>${num(i.quantidade)} ${esc(i.unidade)}</span><button class="btn-bola" data-acao="ajustarEstoque" data-id="${i.id}" data-valor="1" aria-label="Aumentar 1">+</button></span></td>
        <td class="num">${num(i.minimo)} ${esc(i.unidade)}</td>
        <td class="num">${i.custo ? brl(i.custo) : '—'}</td>
        <td><span class="tag ${st.cls}">${st.txt}</span></td>
        <td class="acoes">${botoesLinha('estoque', i.id)}</td></tr>`;
    });
    return tituloPagina('Estoque', 'O que tem na despensa e na adega.', botaoNovo('estoque', 'Novo item')) +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Itens cadastrados', db.estoque.length)}
        ${kpi('Abaixo do mínimo', baixos.length, baixos.length ? 'precisam de reposição' : 'tudo em dia', baixos.length ? 'alerta' : '')}
        ${kpi('Valor em estoque', brl(soma(db.estoque, i => Number(i.quantidade) * Number(i.custo || 0))), 'quantidade × custo')}
      </div>
      <div class="filtros">
        <label><input type="checkbox" data-filtro="estoqueBaixo" ${so ? 'checked' : ''}> Só itens baixos ou em falta</label>
        <label>Categoria <select data-filtro="estoqueCat"><option value="">Todas</option>${CATS_ESTOQUE.map(c => `<option ${c === cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      </div>` +
      tabela(['Item', 'Quantidade', '#Mínimo', '#Custo/un.', 'Situação', ''], linhas, 'Nenhum item nesse filtro.');
  },

  equipe() {
    const vinc = f('vinculo', '');
    const mostrarInativos = f('inativos', '');
    const mes = mesDe(hoje());
    let lista = db.equipe.filter(p => (!vinc || p.vinculo === vinc) && (mostrarInativos || p.ativo));
    lista = filtrarBusca('equipe', lista).sort((a, b) => a.nome.localeCompare(b.nome));
    const ativos = db.equipe.filter(p => p.ativo);
    const linhas = lista.map(p => {
      const faltasMes = db.faltas.filter(x => x.funcionarioId === p.id && mesDe(x.data) === mes);
      return `<tr class="clicavel" data-acao="detalhe" data-tipo="equipe" data-id="${p.id}">
        <td><b>${esc(p.nome)}</b><small>${p.inicio ? 'desde ' + dataBR(p.inicio) : ''}</small></td>
        <td>${esc(p.cargo)}</td>
        <td><span class="tag ${p.vinculo === 'Funcionário fixo' ? 'ok' : 'atencao'}">${p.vinculo === 'Funcionário fixo' ? 'Fixo' : 'Prestador'}</span></td>
        <td>${linkWhats(p.telefone)}</td>
        <td class="num">${p.valor ? brl(p.valor) + `<small>${p.vinculo === 'Funcionário fixo' ? 'por mês' : 'por diária'}</small>` : '—'}</td>
        <td class="num">${faltasMes.length ? `<span class="tag ${faltasMes.some(x => x.tipo === 'Falta') ? 'ruim' : 'atencao'}">${faltasMes.length}</span>` : '0'}</td>
        <td>${p.ativo ? '<span class="tag ok">Ativo</span>' : '<span class="tag neutro">Inativo</span>'}</td>
        <td class="acoes">${botoesLinha('equipe', p.id)}</td></tr>`;
    });
    const porCargo = ['Garçom', 'Gerente', 'Maître'].map(c => `${ativos.filter(p => p.cargo === c).length} ${c.toLowerCase()}${ativos.filter(p => p.cargo === c).length === 1 ? '' : (c === 'Maître' ? 's' : c === 'Garçom' ? 'ns' : 's')}`).join(' · ').replace('garçomns', 'garçons');
    return tituloPagina('Funcionários e prestadores', `Quem trabalha no ${esc(nomeLoja())}: equipe fixa e prestadores de serviço (garçons, gerente, entregadores...).`, botaoNovo('equipe', 'Cadastrar pessoa')) +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Equipe ativa', ativos.length, porCargo)}
        ${kpi('Funcionários fixos', ativos.filter(p => p.vinculo === 'Funcionário fixo').length)}
        ${kpi('Prestadores de serviço', ativos.filter(p => p.vinculo === 'Prestador de serviço').length)}
        ${kpi('Folha fixa mensal', brl(soma(ativos.filter(p => p.vinculo === 'Funcionário fixo'), p => p.valor)), 'só salários dos fixos')}
      </div>
      <div class="filtros">
        <div class="abas">${[['', 'Todos'], ['Funcionário fixo', 'Funcionários fixos'], ['Prestador de serviço', 'Prestadores']].map(([k, t]) => `<button class="${vinc === k ? 'ativo' : ''}" data-acao="filtro" data-chave="vinculo" data-valor="${k}">${t}</button>`).join('')}</div>
        <label><input type="checkbox" data-filtro="inativos" ${mostrarInativos ? 'checked' : ''}> Mostrar inativos</label>
      </div>` +
      tabela(['Nome', 'Função', 'Vínculo', 'WhatsApp', '#Valor', '#Faltas no mês', 'Situação', ''], linhas, 'Cadastre a equipe no botão acima.');
  },

  faltas() {
    const mes = f('faltasMes', '') || mesDe(hoje());
    const pessoa = f('faltasPessoa', '');
    let lista = db.faltas.filter(x => mesDe(x.data) === mes && (!pessoa || x.funcionarioId === pessoa));
    lista = filtrarBusca('faltas', lista).sort((a, b) => b.data.localeCompare(a.data));
    const doMes = db.faltas.filter(x => mesDe(x.data) === mes);
    const linhas = lista.map(x => `<tr>
      <td><b>${dataBR(x.data)}</b><small>${DIAS_SEM[deISO(x.data).getDay()]}</small></td>
      <td><button class="link" style="font-size:13.5px;color:var(--tinta)" data-acao="detalhe" data-tipo="equipe" data-id="${x.funcionarioId}"><b>${esc(nomePessoa(x.funcionarioId))}</b></button><small>${esc((buscarPor('equipe', x.funcionarioId) || {}).cargo || '')}</small></td>
      <td><span class="tag ${clsFalta(x.tipo)}">${x.tipo}</span></td>
      <td>${esc(x.obs || '—')}</td>
      <td class="acoes">${botoesLinha('faltas', x.id)}</td></tr>`);
    const ranking = agrupar(doMes.map(x => ({ ...x, n: 1 })), 'funcionarioId', x => x.n).sort((a, b) => b[1] - a[1]);
    return tituloPagina('Faltas e atrasos', 'Anote faltas, atrasos e saídas antecipadas da equipe.', botaoNovo('faltas', 'Anotar falta')) +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Faltas', doMes.filter(x => x.tipo === 'Falta').length, 'sem justificativa', doMes.some(x => x.tipo === 'Falta') ? 'alerta' : '')}
        ${kpi('Faltas justificadas', doMes.filter(x => x.tipo === 'Falta justificada').length)}
        ${kpi('Atrasos e saídas', doMes.filter(x => x.tipo === 'Atraso' || x.tipo === 'Saída antecipada').length)}
        ${kpi('Mais ocorrências no mês', ranking[0] ? esc(nomePessoa(ranking[0][0]).split(' ')[0]) : '—', ranking[0] ? `${ranking[0][1]} ocorrência(s)` : 'nenhuma ocorrência')}
      </div>
      <div class="filtros">
        ${seletorMes('faltasMes')}
        <label>Pessoa <select data-filtro="faltasPessoa"><option value="">Todas</option>${[...db.equipe].sort((a, b) => a.nome.localeCompare(b.nome)).map(p => `<option value="${p.id}" ${p.id === pessoa ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
      </div>` +
      tabela(['Data', 'Pessoa', 'Tipo', 'Observação', ''], linhas, 'Nenhuma ocorrência nesse mês. 👏');
  },

  faturamento() {
    const mes = f('fatMes', '') || mesDe(hoje());
    const canal = f('fatCanal', '');
    // O filtro de canal vale para a tabela e para os números da página.
    const doMes = db.vendas.filter(v => mesDe(v.data) === mes && (!canal || v.canal === canal));
    let lista = filtrarBusca('vendas', doMes).sort((a, b) => b.data.localeCompare(a.data));
    const [a, m] = mes.split('-').map(Number);
    const mesAnt = isoDe(new Date(a, m - 2, 1)).slice(0, 7);
    const totalMes = soma(doMes, v => v.valor);
    const totalAnt = soma(db.vendas.filter(v => mesDe(v.data) === mesAnt && (!canal || v.canal === canal)), v => v.valor);
    const diasComVenda = new Set(doMes.map(v => v.data)).size;
    const melhorDia = Object.entries(doMes.reduce((o, v) => ((o[v.data] = (o[v.data] || 0) + Number(v.valor)), o), {})).sort((x, y) => y[1] - x[1])[0];
    const linhas = lista.map(v => {
      const r = db.recebiveis.find(x => x.vendaId === v.id);
      return `<tr>
        <td><b>${dataBR(v.data)}</b><small>${DIAS_SEM[deISO(v.data).getDay()]}</small></td>
        <td>${esc(v.canal)}</td><td>${esc(v.forma)}</td>
        <td class="num"><b>${brl(v.valor)}</b></td>
        <td>${r ? `<span class="tag ${statusRecebivel(r).cls}">${statusRecebivel(r).txt}</span>` : '<span class="tag ok">Na hora</span>'}</td>
        <td>${esc(v.obs || '')}</td>
        <td class="acoes">${botoesLinha('vendas', v.id)}</td></tr>`;
    });
    return tituloPagina('Faturamento', 'Lançamentos de vendas (fechamento de caixa por forma de pagamento).', botaoNovo('vendas', 'Lançar faturamento')) +
      `<div class="filtros">${seletorMes('fatMes')}
        <label>Canal <select data-filtro="fatCanal"><option value="">Todos</option>${CANAIS.map(c => `<option ${c === canal ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
      <div class="kpis" style="margin-bottom:18px">
        ${kpi(canal ? `Total do mês · ${esc(canal)}` : 'Total do mês', brl(totalMes), comparar(totalMes, totalAnt, nomeMes(mesAnt)), 'destaque')}
        ${kpi('Média por dia aberto', brl(diasComVenda ? totalMes / diasComVenda : 0), `${diasComVenda} dia(s) com venda`)}
        ${kpi('Melhor dia', melhorDia ? brl(melhorDia[1]) : '—', melhorDia ? dataBR(melhorDia[0]) : '')}
        ${kpi('Delivery (iFood + 99)', brl(soma(doMes.filter(v => v.canal === 'iFood' || v.canal === '99Food'), v => v.valor)), totalMes ? Math.round((soma(doMes.filter(v => v.canal === 'iFood' || v.canal === '99Food'), v => v.valor) / totalMes) * 100) + '% do total' : '')}
      </div>
      <div class="duas-colunas" style="margin-bottom:18px">
        <div class="caixa"><h3>Por canal</h3>${doMes.length ? barrasH(agrupar(doMes, 'canal', v => v.valor, CANAIS)) : '<p class="vazio">Sem vendas.</p>'}</div>
        <div class="caixa"><h3>Por forma de pagamento</h3>${doMes.length ? barrasH(agrupar(doMes, 'forma', v => v.valor)) : '<p class="vazio">Sem vendas.</p>'}</div>
      </div>` +
      tabela(['Data', 'Canal', 'Forma', '#Valor', 'Recebimento', 'Obs.', ''], linhas, 'Nenhum lançamento nesse mês.');
  },

  recebiveis() {
    const h = hoje();
    const sit = f('recSit', 'pendentes');
    const origem = f('recOrigem', '');
    const lista = listaRecebiveis().sort((a, b) => sit === 'recebidos' ? (b.dataRecebido || '').localeCompare(a.dataRecebido || '') : a.dataPrevista.localeCompare(b.dataPrevista));
    const pend = pendentes();
    const atrasados = pend.filter(r => r.dataPrevista < h);
    const prox7 = pend.filter(r => r.dataPrevista >= h && r.dataPrevista <= somaDias(h, 7));
    const linhas = lista.slice(0, 300).map(r => {
      const st = statusRecebivel(r);
      return `<tr>
        <td><span class="item-mini"><span class="icone-orig ${classeOrigem(r.origem)}" style="width:34px;height:34px;border-radius:10px">${siglaOrigem(r.origem)}</span><span class="info"><b>${esc(r.origem)}</b><small>${esc(r.descricao || '')}</small></span></span></td>
        <td>${dataBR(r.dataPrevista)}</td>
        <td class="num">${r.valorBruto ? brl(r.valorBruto) : '—'}<small>${r.taxa ? 'taxa ' + num(r.taxa) + '%' : ''}</small></td>
        <td class="num"><b>${brl(r.valor)}</b></td>
        <td><span class="tag ${st.cls}">${st.txt}</span>${r.recebido && r.dataRecebido ? `<small>em ${dataBR(r.dataRecebido)}</small>` : ''}</td>
        <td class="acoes">${r.recebido
          ? `<button class="btn-mini" data-acao="desfazerRecebido" data-id="${r.id}">Desfazer</button>`
          : `<button class="btn-mini" data-acao="marcarRecebido" data-id="${r.id}">${ico('ok')} Caiu</button>`}
          ${botoesLinha('recebiveis', r.id)}</td></tr>`;
    });
    return tituloPagina('Pagamentos a receber', 'O que ainda vai cair na conta: maquininhas, iFood e 99Food.', botaoNovo('recebiveis', 'Adicionar manualmente')) +
      `<p class="nota">💡 Cada venda numa forma que "cai depois" (crédito, débito, iFood, 99...) cria aqui um pagamento a receber, com o prazo e a taxa definidos em <button class="link" style="color:inherit;text-decoration:underline" data-acao="ir" data-pagina="formas">Formas de pagamento</button>. Quando o dinheiro cair na conta, clique em <b>Caiu</b>.</p>
      <div class="kpis" style="margin-bottom:18px">
        ${kpi('Total a receber', brl(soma(pend, r => r.valor)), `${pend.length} pagamento(s)`, 'destaque')}
        ${kpi('Atrasados', brl(soma(atrasados, r => r.valor)), `${atrasados.length} já deveriam ter caído`, atrasados.length ? 'alerta' : '')}
        ${kpi('Próximos 7 dias', brl(soma(prox7, r => r.valor)), `${prox7.length} pagamento(s)`)}
        ${origensRecebiveis().filter(o => pend.some(r => r.origem === o)).slice(0, 4).map(o => kpi(o, brl(soma(pend.filter(r => r.origem === o), r => r.valor)), 'pendente')).join('')}
      </div>
      <div class="filtros">
        <div class="abas">${[['pendentes', 'Pendentes'], ['atrasados', 'Atrasados'], ['recebidos', 'Recebidos'], ['todos', 'Todos']].map(([k, t]) => `<button class="${sit === k ? 'ativo' : ''}" data-acao="filtro" data-chave="recSit" data-valor="${k}">${t}</button>`).join('')}</div>
        <label>Origem <select data-filtro="recOrigem"><option value="">Todas</option>${origensRecebiveis().map(o => `<option ${o === origem ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
        ${sit !== 'recebidos' && lista.some(r => !r.recebido && r.dataPrevista <= h) ? `<button class="btn-ver" data-acao="receberVencidos">${ico('ok')} Marcar vencidos da lista como recebidos</button>` : ''}
      </div>` +
      tabela(['Origem', 'Previsão', '#Bruto', '#Líquido', 'Situação', ''], linhas, 'Nada a receber nesse filtro.') +
      (lista.length > 300 ? `<p class="nota" style="margin-top:10px">Mostrando os 300 primeiros de ${lista.length}. Use os filtros para refinar.</p>` : '');
  },

  pedidos() {
    const h = hoje();
    const tipo = f('pedTipo', '');
    const entF = f('pedEnt', '');
    const doTipo = p => (!tipo || (tipo === 'Apps' ? (p.tipo === 'iFood' || p.tipo === '99Food') : p.tipo === tipo)) && (!entF || p.entregadorId === entF);
    const todosAbertos = filtrarBusca('pedidos', db.pedidos.filter(p => pedidoNoQuadro(p) && doTipo(p))).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
    const agendados = todosAbertos.filter(pedidoAguardando).sort((a, b) => a.agendadoPara.localeCompare(b.agendadoPara));
    const abertos = todosAbertos.filter(p => !pedidoAguardando(p));
    const deHoje = db.pedidos.filter(p => p.data === h && p.status !== 'Cancelado' && !(ehMesa(p) && pedidoAberto(p)));
    const atrasados = db.pedidos.filter(pedidoAtrasado);
    const colAtiva = f('pedColuna', 'Em preparo');
    const diaFim = f('pedDia', h);
    const encerrados = filtrarBusca('pedidos', db.pedidos.filter(p => !pedidoAberto(p) && !encerrouSemCancelar(p) && p.data === diaFim && doTipo(p))).sort((a, b) => b.numero - a.numero);
    const sel = estado.selecionado && estado.selecionado.tipo === 'pedidos' ? estado.selecionado.id : '';
    const cartao = p => {
      const min = minutosDesde(p.agendadoPara ? p.horarios['Em preparo'] : p.criadoEm);
      const tempo = pedidoAguardando(p) ? `<span class="tempo" title="Entra no quadro nesse horário">começa ${horaDe(inicioPreparo(p).toISOString())}</span>`
        : db.config.mostrarCronometro ? `<span class="tempo" title="Feito às ${horaDe(p.criadoEm)}">${min < 60 ? min + ' min' : Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0')}</span>` : `<span class="tempo">${horaDe(p.criadoEm)}</span>`;
      return `<article class="cartao-pedido ${pedidoAtrasado(p) ? 'atrasado' : ''} ${sel === p.id ? 'sel' : ''}" data-acao="detalhe" data-tipo="pedidos" data-id="${p.id}" tabindex="0" role="button" aria-label="Pedido nº ${numeroDe(p)}, ${esc(nomeDoPedido(p))}">
        <header><b>nº ${numeroDe(p)}</b><span class="tag-tipo ${classeTipo(p.tipo)}">${esc(p.tipo)}</span>${p.canal && !ehApp(p.tipo) ? `<span class="tag-canal">${esc(p.canal)}</span>` : ''}${tempo}</header>
        <strong>${esc(nomeDoPedido(p))}</strong>
        ${p.agendadoPara ? `<small>🗓 Agendado: ${textoAgendado(p.agendadoPara)}</small>` : ''}
        <small>${p.tipo === 'Delivery' ? esc(nomeBairro(p.endereco && p.endereco.bairroId) || 'sem bairro') : `${qtdItens(p)} item(ns)`}${p.entregadorId ? ' · 🛵 ' + esc(nomePessoa(p.entregadorId).split(' ')[0]) : ''}</small>
        <footer><span>${brl(p.total)}</span><small>${esc(formasDoPedido(p))}</small></footer>
        ${pedidoAtrasado(p) ? `<em>Passou do horário (${horaDe(p.prometidoPara)})</em>` : `<em class="ok">Previsto ${horaDe(p.prometidoPara)}</em>`}
        ${proximaEtapa(p) ? `<button class="btn-avancar" data-acao="avancarPedido" data-id="${p.id}" title="${rotuloAvancar(proximaEtapa(p))}">${{ Pronto: 'Pronto', 'Saiu para entrega': 'Saiu', Entregue: 'Entregue', Finalizado: 'Finalizar' }[proximaEtapa(p)]} →</button>` : ''}
      </article>`;
    };
    const colunas = COLUNAS_PEDIDO.map(c => {
      const lista = abertos.filter(p => p.status === c);
      return `<section class="coluna-pedidos ${colAtiva === c ? 'ativa' : ''}"><h3>${c}<span>${lista.length}</span></h3>${lista.map(cartao).join('') || '<p class="vazio">Nenhum pedido.</p>'}</section>`;
    }).join('');
    const linhasFim = encerrados.map(p => `<tr class="clicavel" data-acao="detalhe" data-tipo="pedidos" data-id="${p.id}">
      <td><b>nº ${numeroDe(p)}</b><small>${horaDe(p.criadoEm)}</small></td>
      <td>${esc(nomeDoPedido(p))}<small>${esc(p.tipo)}${p.tipo === 'Delivery' ? ' · ' + esc(nomeBairro(p.endereco && p.endereco.bairroId)) : ''}</small></td>
      <td>${esc(formasDoPedido(p))}</td>
      <td class="num"><b>${brl(p.total)}</b></td>
      <td><span class="tag ${clsStatusPedido(p.status)}">${p.status}</span>${p.status === 'Cancelado' && p.motivoCancelamento ? `<small>${esc(textoCancelamento(p))}</small>` : ''}</td></tr>`);
    return tituloPagina('Pedidos', 'Balcão, delivery e aplicativos. Clique num pedido para ver os detalhes.', PAGINAS.novoPedido ? `<button class="btn-pri" data-acao="ir" data-pagina="novoPedido">+ Novo pedido</button>` : '') + avisoCaixaHTML() +
      `<div class="kpis" style="margin-bottom:18px">
        ${kpi('Em andamento', db.pedidos.filter(p => pedidoNoQuadro(p) && !pedidoAguardando(p)).length, db.pedidos.some(pedidoAguardando) ? `+ ${db.pedidos.filter(pedidoAguardando).length} agendado(s)` : 'pedidos no quadro', 'destaque')}
        ${kpi('Atrasados', atrasados.length, atrasados.length ? 'passaram do horário previsto' : 'nenhum atraso', atrasados.length ? 'alerta' : '')}
        ${kpi('Pedidos hoje', deHoje.length, `${db.pedidos.filter(p => p.data === h && p.status === 'Cancelado' && !encerrouSemCancelar(p)).length} cancelado(s)`)}
        ${kpi('Vendido hoje', brl(soma(deHoje, p => p.total)), deHoje.length ? 'ticket médio ' + brl(soma(deHoje, p => p.total) / deHoje.length) : '')}
      </div>
      <div class="filtros">
        <div class="abas">${[['', 'Todos'], ['Delivery', 'Delivery'], ['Balcão', 'Balcão'], ...(Mesas.usa() ? [['Mesa', 'Mesas fechadas']] : []), ['Apps', 'iFood e 99']].map(([k, t]) => `<button class="${tipo === k ? 'ativo' : ''}" data-acao="filtro" data-chave="pedTipo" data-valor="${k}">${t}</button>`).join('')}</div>
        <label>Entregador <select data-filtro="pedEnt"><option value="">Todos</option>${entregadoresAtivos().map(x => `<option value="${x.id}" ${x.id === entF ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
 <label title="Já vem marcado nos novos pedidos de delivery">Entregador padrão <select data-config-sel="entregadorPadraoId"><option value="">Nenhum</option>${entregadoresAtivos().map(x => `<option value="${x.id}" ${x.id === entregadorPadrao() ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
        <label>Entrega em <input type="number" min="0" step="1" data-config="tempoEntrega" value="${db.config.tempoEntrega}" style="width:70px"> min</label>
        <label>Retirada em <input type="number" min="0" step="1" data-config="tempoRetirada" value="${db.config.tempoRetirada}" style="width:70px"> min</label>
      </div>
      <div class="abas abas-colunas">${COLUNAS_PEDIDO.map(c => `<button class="${colAtiva === c ? 'ativo' : ''}" data-acao="filtro" data-chave="pedColuna" data-valor="${c}">${c} (${abertos.filter(p => p.status === c).length})${abertos.some(p => p.status === c && pedidoAtrasado(p)) ? ' <span class="ponto-atraso" title="Tem pedido atrasado">●</span>' : ''}</button>`).join('')}</div>
      ${agendados.length ? `<div class="secao-titulo"><h2>🗓 Agendados (${agendados.length})</h2><span class="ajuda">Entram em "Em preparo" sozinhos quando chegar a hora de começar.</span></div>
      <div class="lista-agendados">${agendados.map(cartao).join('')}</div>` : ''}
      <div class="quadro">${colunas}</div>
      <div class="secao-titulo"><h2>Finalizados e cancelados</h2><div class="filtros" style="margin:0"><label>Dia <input type="date" data-filtro="pedDia" value="${diaFim}"></label></div></div>` +
      tabela(['Pedido', 'Cliente', 'Pagamento', '#Total', 'Situação'], linhasFim, 'Nenhum pedido encerrado nesse dia.');
  },

  novoPedido() {
    const r = rasc();
    const cat = f('npCat', '');
    const lista = filtrarBusca('cardapio', db.cardapio.filter(p => !cat || p.categoria === cat))
      .sort((a, b) => ordemCat(a.categoria) - ordemCat(b.categoria) || a.nome.localeCompare(b.nome));
    const chips = [['', 'Todos', '🍽'], ...nomesCategorias().filter(c => db.cardapio.some(p => p.categoria === c)).map(c => [c, c, emojiCat(c)])];
    const editando = r.editandoId && buscarPor('pedidos', r.editandoId);
    calcularTotais(r);
    return tituloPagina(editando ? `Editar pedido nº ${numeroDe(editando)}` : ehMesa(r) ? `Lançar na mesa${r.mesa ? ' ' + esc(r.mesa) : ''}` : 'Novo pedido', 'Clique nos pratos para colocar no pedido. O resumo fica à direita.', ehMesa(r) ? '<button class="btn-sec" data-acao="ir" data-pagina="mesas">← Voltar às mesas</button>' : '<button class="btn-sec" data-acao="ir" data-pagina="pedidos">← Voltar ao quadro</button>') + (editando ? '' : avisoCaixaHTML()) +
      `<div class="chips">${chips.map(([k, t, e]) => `<button class="chip ${cat === k ? 'ativo' : ''}" data-acao="filtro" data-chave="npCat" data-valor="${esc(k)}"><b>${esc(e)}</b>${esc(t)}</button>`).join('')}</div>` +
      (lista.length ? `<div class="grade-add">${lista.map(p => {
        const noPedido = soma(r.itens.filter(i => i.pratoId === p.id), i => i.qtd);
        return `<button class="prato-add" data-acao="addItem" data-id="${p.id}" ${p.disponivel ? '' : 'disabled'}>
          <span class="selo-cat" aria-hidden="true">${esc(emojiCat(p.categoria))}</span>
          <span class="info"><b>${seloCodigo(p)}${esc(p.nome)}</b><small>${p.disponivel ? (tamanhosDe(p).length ? 'a partir de ' : '') + brl(precoAPartir(p)) + (ehCombo(p) ? ' · combo' : '') : 'Esgotado'}</small></span>
          ${noPedido ? `<span class="no-pedido">${num(noPedido)}</span>` : '<span class="mais">+</span>'}
        </button>`;
      }).join('')}</div>` : tabela([], [], 'Nenhum prato encontrado.')) +
      `<button class="barra-carrinho" data-acao="verCarrinho">Ver pedido · ${num(qtdItens(r))} item(ns) · <b>${brl(r.total)}</b></button>`;
  },

  acerto() {
    const h = hoje();
    const de = f('acDe', h), ate = f('acAte', h);
    const linhas = calcularAcertos(de, ate).map(a => `<tr>
      <td><button class="link" style="font-size:13.5px;color:var(--tinta)" data-acao="detalhe" data-tipo="equipe" data-id="${a.pessoa.id}"><b>${esc(a.pessoa.nome)}</b></button><small>${a.pessoa.vinculo === 'Prestador de serviço' ? `diária ${brl(a.pessoa.valor)}` : 'fixo (sem diária)'}</small></td>
      <td class="num">${a.entregas}</td>
      <td class="num">${brl(a.porEntrega)}</td>
      <td class="num">${a.dias.length}<small>${brl(a.diarias)}</small></td>
      <td class="num">${a.dinheiro ? '− ' + brl(a.dinheiro) : brl(0)}</td>
      <td class="num"><b style="color:${a.total < 0 ? 'var(--vermelho)' : 'inherit'}">${brl(a.total)}</b><small>${a.total < 0 ? 'ele devolve ao caixa' : ''}</small></td>
      <td class="acoes">${a.entregas ? `<button class="btn-mini" data-acao="registrarAcerto" data-id="${a.pessoa.id}" title="Registrar pagamento">${ico('ok')} Pagar</button>` : ''}</td></tr>`);
    const feitos = [...db.acertos].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 50);
    const linhasFeitos = feitos.map(a => `<tr>
      <td><b>${esc(nomePessoa(a.entregadorId))}</b><small>pago em ${dataBR(isoDe(new Date(a.criadoEm)))}</small></td>
      <td>${a.de === a.ate ? dataBR(a.de) : `${dataCurta(a.de)} a ${dataBR(a.ate)}`}</td>
      <td class="num">${a.entregas}</td>
      <td class="num"><b>${brl(a.total)}</b></td>
      <td class="acoes"><button class="btn-mini perigo" data-acao="desfazerAcerto" data-id="${a.id}">Desfazer</button></td></tr>`);
    const atalhos = [['Hoje', h, h], ['Ontem', somaDias(h, -1), somaDias(h, -1)], ['Esta semana', inicioSemana(h), h], ['Este mês', h.slice(0, 8) + '01', h]];
    return tituloPagina('Acerto de entregadores', 'Quanto pagar a cada entregador: diária + valor por entrega − dinheiro que ele recebeu na rua.') +
      `<p class="nota">💡 Entram as entregas <b>entregues ou finalizadas</b> no período que ainda não foram acertadas. O valor por entrega vem do bairro (veja <button class="link" style="color:inherit;text-decoration:underline" data-acao="ir" data-pagina="bairros">Bairros e taxas</button>). A diária vale para prestadores e conta 1 por dia trabalhado. O dinheiro que o cliente pagou ao entregador é descontado, porque ficou com ele.</p>
      <div class="filtros">
        <div class="abas">${atalhos.map(([t, a, b]) => `<button class="${de === a && ate === b ? 'ativo' : ''}" data-acao="periodoAcerto" data-de="${a}" data-ate="${b}">${t}</button>`).join('')}</div>
        <label>De <input type="date" data-filtro="acDe" value="${de}"></label>
        <label>Até <input type="date" data-filtro="acAte" value="${ate}"></label>
      </div>` +
      tabela(['Entregador', '#Entregas', '#Por entrega', '#Diárias', '#Dinheiro em mãos', '#A pagar', ''], linhas, 'Cadastre entregadores em Funcionários (função "Entregador").') +
      `<div class="secao-titulo"><h2>Pagamentos registrados</h2></div>` +
      tabela(['Entregador', 'Período', '#Entregas', '#Valor', ''], linhasFeitos, 'Nenhum acerto registrado ainda.');
  },

  relPedidos() {
    const h = hoje(), iniMes = h.slice(0, 8) + '01';
    const de = f('relDe', iniMes), ate = f('relAte', h);
    const doMes = db.pedidos.filter(p => p.data >= de && p.data <= ate);
    const validos = doMes.filter(p => p.status !== 'Cancelado');
    const cancelados = doMes.filter(p => p.status === 'Cancelado' && !encerrouSemCancelar(p));
    const total = soma(validos, p => p.total);
    // Tempo de entrega: da criação até "Entregue", só delivery.
    const tempos = validos.filter(p => p.tipo === 'Delivery' && p.horarios && p.horarios.Entregue).map(p => (new Date(p.horarios.Entregue) - new Date(inicioReal(p))) / 60000).filter(m => m >= 0 && m < 600);
    const tempoMedio = tempos.length ? Math.round(soma(tempos, m => m) / tempos.length) : 0;
    const porBairro = Object.values(validos.filter(p => p.tipo === 'Delivery').reduce((o, p) => {
      const k = (p.endereco && p.endereco.bairroId) || '';
      o[k] ||= { nome: nomeBairro(k) || '(sem bairro)', n: 0, v: 0, taxa: 0 };
      o[k].n++; o[k].v += p.total; o[k].taxa += Number(p.taxaEntrega) || 0; return o;
    }, {})).sort((a, b) => b.v - a.v);
    // Período anterior do mesmo tamanho (ex.: 1 a 10 deste mês x os 10 dias antes), para comparar.
    const nDias = Math.max(1, Math.round((deISO(ate) - deISO(de)) / 86400000) + 1);
    const antDe = somaDias(de, -nDias), antAte = somaDias(de, -1);
    const anteriores = db.pedidos.filter(p => p.data >= antDe && p.data <= antAte && p.status !== 'Cancelado');
    const totalAnt = soma(anteriores, p => p.total);
    const rotAnt = `${dataCurta(antDe)} a ${dataCurta(antAte)}`;
    const curva = curvaCardapio(validos);
    const porCanal = Object.values(validos.reduce((o, p) => {
      const k = origemDoPedido(p), c = db.canais.find(x => x.nome === k);
      o[k] ||= { nome: k, n: 0, v: 0, comissao: 0 };
      o[k].n++; o[k].v += p.total; o[k].comissao += p.total * (Number(c && c.comissao) || 0) / 100; return o;
    }, {})).sort((a, b) => b.v - a.v);
    const porTurno = [...(db.turnos || []).map(t => t.nome), 'Fora dos turnos'].map(nome => {
      const ps = validos.filter(p => turnoDe(inicioReal(p)) === nome);
      return { nome, n: ps.length, v: soma(ps, p => p.total) };
    }).filter(t => t.n || t.nome !== 'Fora dos turnos');
    const tempoTrechos = TRECHOS_TEMPO.map(([a, b, nome]) => {
      const ms = validos.map(p => minutosEntre((p.horarios || {})[a], (p.horarios || {})[b])).filter(m => m >= 0 && m < 600);
      return { nome, n: ms.length, media: ms.length ? Math.round(soma(ms, m => m) / ms.length) : 0, max: ms.length ? Math.round(Math.max(...ms)) : 0 };
    });
    // Atrasado: ficou pronto/entregue depois do previsto, ou ainda está aberto e o horário já passou.
    const agoraISO = new Date().toISOString();
    const atrasados = validos.filter(p => { if (!p.prometidoPara) return false; const fim = (p.horarios || {})[p.tipo === 'Delivery' ? 'Entregue' : 'Pronto']; return fim ? fim > p.prometidoPara : pedidoAberto(p) && agoraISO > p.prometidoPara; }).length;
    const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    const porDiaSemana = [1, 2, 3, 4, 5, 6, 0].map(d => [DIAS[d], soma(validos.filter(p => deISO(p.data).getDay() === d), p => p.total)]).filter(x => x[1] > 0);
    const motivos = Object.entries(cancelados.reduce((o, p) => ((o[p.motivoCancelamento || '(sem motivo)'] = (o[p.motivoCancelamento || '(sem motivo)'] || 0) + 1), o), {})).sort((a, b) => b[1] - a[1]);
    const atalho = (rot, a, b) => `<button class="${de === a && ate === b ? 'ativo' : ''}" data-acao="periodoRel" data-de="${a}" data-ate="${b}">${rot}</button>`;
    const dH = deISO(h), iniMesPass = isoDe(new Date(dH.getFullYear(), dH.getMonth() - 1, 1)), fimMesPass = isoDe(new Date(dH.getFullYear(), dH.getMonth(), 0));
    return tituloPagina('Relatório de pedidos', 'Como foram os pedidos no período: canais, turnos, tempos, bairros e pratos.') +
      `<div class="filtros">
        <div class="abas">${atalho('Hoje', h, h)}${atalho('7 dias', somaDias(h, -6), h)}${atalho('Este mês', iniMes, h)}${atalho('Mês passado', iniMesPass, fimMesPass)}</div>
        <label>De <input type="date" data-filtro="relDe" value="${de}"></label>
        <label>Até <input type="date" data-filtro="relAte" value="${ate}"></label>
      </div>
      ${de > ate ? '<p class="aviso-sem-pin">⚠ A data "De" está depois da data "Até". Troque as datas para ver os pedidos.</p>' : ''}
      <div class="kpis" style="margin-bottom:18px">
        ${kpi('Pedidos', validos.length, `${cancelados.length} cancelado(s) · ${comparar(validos.length, anteriores.length, rotAnt)}`, 'destaque')}
        ${kpi('Vendido em pedidos', brl(total), comparar(total, totalAnt, rotAnt) + (soma(validos, p => p.caixinha) ? ` · inclui ${brl(soma(validos, p => p.caixinha))} de caixinha` : '') + (soma(validos, p => p.taxaServico || 0) ? ` · inclui ${brl(soma(validos, p => p.taxaServico || 0))} de taxa de serviço` : ''))}
        ${kpi('Ticket médio', validos.length ? brl(total / validos.length) : '—', validos.length && anteriores.length ? comparar(total / validos.length, totalAnt / anteriores.length, rotAnt) : '')}
        ${kpi('Tempo médio do delivery', tempoMedio ? tempoMedio + ' min' : '—', tempos.length ? `do pedido até a entrega (${tempos.length} ${tempos.length === 1 ? 'entrega' : 'entregas'})` : 'sem entregas no período')}
      </div>
      <div class="duas-colunas" style="margin-bottom:18px">
        <div class="caixa"><h3>Tempo por etapa</h3>
          <div class="resumo-linhas" style="border:0;margin:0;padding:0">${tempoTrechos.map(t => `<div><span>${t.nome}<small style="display:block;color:var(--tinta-3)">${t.n ? `${t.n} pedido(s) · pior: ${t.max} min` : 'sem pedidos'}</small></span><span><b>${t.n ? t.media + ' min' : '—'}</b></span></div>`).join('')}
          <div><span>Passaram do horário previsto</span><span><b>${atrasados}</b> de ${validos.length}</span></div></div>
        </div>
        <div class="caixa"><h3>Vendas por turno <button class="link" data-acao="novo" data-tipo="turnos">+ turno</button></h3>
          ${tabela(['Turno', '#Pedidos', '#Vendido', '#Ticket'], porTurno.map(t => { const tt = (db.turnos || []).find(x => x.nome === t.nome); return `<tr><td><b>${esc(t.nome)}</b>${tt ? `<small>${tt.inicio} às ${tt.fim}</small>` : ''}</td><td class="num">${t.n}</td><td class="num">${brl(t.v)}</td><td class="num">${t.n ? brl(t.v / t.n) : '—'}</td></tr>`; }), 'Cadastre os turnos.')}
          ${(db.turnos || []).length ? `<p style="font-size:12px;margin:8px 0 0">Editar: ${db.turnos.map(t => `<button class="link" data-acao="editar" data-tipo="turnos" data-id="${t.id}">${esc(t.nome)}</button>`).join(' · ')}</p>` : ''}
        </div>
      </div>
      <div class="duas-colunas" style="margin-bottom:18px">
        <div class="caixa"><h3>Vendido por tipo de pedido</h3>${validos.length ? barrasH(agrupar(validos, 'tipo', p => p.total, TIPOS_PEDIDO)) : '<p class="vazio">Sem pedidos no período.</p>'}
          <h3 style="margin-top:16px">Por dia da semana</h3>${porDiaSemana.length ? barrasH(porDiaSemana) : '<p class="vazio">—</p>'}</div>
        <div class="caixa"><h3>Cancelamentos</h3>${motivos.length ? `<div class="resumo-linhas" style="border:0;margin:0;padding:0">${motivos.map(([m, n]) => `<div><span>${esc(m)}</span><span>${n}</span></div>`).join('')}</div>` : '<p class="vazio">Nenhum cancelamento. 👏</p>'}</div>
      </div>
      <div class="secao-titulo"><h2>Vendas por canal</h2><button class="link" data-acao="ir" data-pagina="canais">configurar canais →</button></div>` +
      tabela(['Canal', '#Pedidos', '#Vendido', '#Ticket médio', '#Comissão estimada'], porCanal.map(c => `<tr><td><b>${esc(c.nome)}</b></td><td class="num">${c.n}</td><td class="num">${brl(c.v)}</td><td class="num">${brl(c.v / c.n)}</td><td class="num">${c.comissao ? brl(c.comissao) : '—'}</td></tr>`), 'Nenhum pedido no período.') +
      `<div class="secao-titulo"><h2>Delivery por bairro</h2></div>` +
      tabela(['Bairro', '#Pedidos', '#Vendido', '#Taxas cobradas'], porBairro.map(b => `<tr><td><b>${esc(b.nome)}</b></td><td class="num">${b.n}</td><td class="num">${brl(b.v)}</td><td class="num">${brl(b.taxa)}</td></tr>`), 'Nenhum delivery no período.') +
      `<div class="secao-titulo"><h2>Curva do cardápio</h2><span class="ajuda">Ordenado pelo faturamento. Campeões = 15% melhores pratos; Promissores = os 15% seguintes.</span></div>
      <div class="chips">${CLASSES_CURVA.map(([k, cls, t]) => `<span class="chip" title="${t}"><span class="tag ${cls}">${k}</span> <small>${curva.filter(x => x.classe === k).length} prato(s)</small></span>`).join('')}</div>` +
      tabela(['Prato', 'Classe', '#Unidades', '#Faturamento', '#% do total', '#Preço no cardápio', '#Preço médio vendido'], curva.map(i => `<tr><td><b>${esc(i.nome)}</b></td><td>${tagCurva(i.classe)}</td><td class="num">${num(i.qtd)}</td><td class="num">${brl(i.v)}</td><td class="num">${i.pct.toFixed(1).replace('.', ',')}%</td><td class="num">${i.precoCardapio == null ? '—' : i.precoCardapio === 'varios' ? 'vários' : brl(i.precoCardapio)}</td><td class="num">${i.qtd ? brl(i.v / i.qtd) : '—'}</td></tr>`), 'Nenhum pedido no período.');
  },

  bairros() {
    const lista = filtrarBusca('bairros', [...db.bairros]).sort((a, b) => a.nome.localeCompare(b.nome));
    const ativos = db.bairros.filter(b => b.ativo);
    const linhas = lista.map(b => `<tr>
      <td><b>${esc(b.nome)}</b></td>
      <td class="num">${brl(b.taxa)}</td>
      <td class="num">${Number(b.valorEntregador) > 0 ? brl(b.valorEntregador) : `${brl(b.taxa)}<small>fica com a taxa</small>`}</td>
      <td>${b.ativo ? '<span class="tag ok">Atendido</span>' : '<span class="tag neutro">Pausado</span>'}</td>
      <td class="acoes">${botoesLinha('bairros', b.id)}</td></tr>`);
    const taxas = ativos.map(b => Number(b.taxa));
    const c = db.config, dist = porDistancia();
    const regras = `<div class="caixa" style="margin-bottom:18px"><h3>Como cobrar a entrega</h3>
        <div class="grade-3">
          <div class="campo"><label for="cfg-modoTaxa">Taxa calculada por</label><select id="cfg-modoTaxa" data-config-opcao="modoTaxa"><option value="bairro" ${!dist ? 'selected' : ''}>Bairro</option><option value="distancia" ${dist ? 'selected' : ''}>Distância (faixas de km)</option></select></div>
          <div class="campo"><label for="cfg-pedidoMinimoDelivery">Pedido mínimo em itens (R$)</label><input id="cfg-pedidoMinimoDelivery" type="number" min="0" step="0.01" data-config="pedidoMinimoDelivery" value="${c.pedidoMinimoDelivery}"><span class="ajuda">0 = sem mínimo.</span></div>
          <div class="campo"><label for="cfg-freteGratisAcima">Frete grátis com itens a partir de (R$)</label><input id="cfg-freteGratisAcima" type="number" min="0" step="0.01" data-config="freteGratisAcima" value="${c.freteGratisAcima}"><span class="ajuda">0 = nunca. O entregador continua ganhando o valor dele.</span></div>
        </div></div>`;
    const faixas = faixasOrdenadas().map((x, i, l) => `<tr><td><b>${i ? `de ${num(l[i - 1].ate)} até ${num(x.ate)} km` : `até ${num(x.ate)} km`}</b></td><td class="num">${brl(x.taxa)}</td><td class="num">${Number(x.valorEntregador) > 0 ? brl(x.valorEntregador) : `${brl(x.taxa)}<small>fica com a taxa</small>`}</td><td class="acoes">${botoesLinha('faixas', x.id)}</td></tr>`);
    const blocoFaixas = `<div class="secao-titulo"><h2>Faixas de distância</h2>${botaoNovo('faixas', 'Nova faixa')}</div>
      <p class="nota">📏 No pedido, digite a distância até o cliente (dá para ver no Google Maps). A taxa sai da faixa. Acima da maior faixa, o endereço fica <b>fora da área</b>.</p>` +
      tabela(['Distância', '#Taxa do cliente', '#Entregador recebe', ''], faixas, 'Cadastre as faixas (ex.: até 2 km, até 4 km...).');
    return tituloPagina('Taxas de entrega', `Onde o ${esc(nomeLoja())} entrega e quanto custa a entrega.`, botaoNovo(dist ? 'faixas' : 'bairros', dist ? 'Nova faixa' : 'Novo bairro')) + regras +
      (dist ? blocoFaixas + `<div class="secao-titulo"><h2>Bairros (para o endereço)</h2>${botaoNovo('bairros', 'Novo bairro')}</div><p class="nota">Cobrando por distância, o bairro é opcional no pedido e serve só para o endereço e os relatórios.</p>` : '') +
      `<p class="nota">💡 A <b>taxa</b> é cobrada do cliente e entra sozinha no pedido de delivery quando você escolhe o bairro. O <b>valor do entregador</b> é quanto ele ganha por entrega naquele bairro (usado no acerto). Com valor 0, ele fica com a própria taxa.</p>
      <div class="kpis" style="margin-bottom:18px">
        ${kpi('Bairros atendidos', ativos.length, `${db.bairros.length - ativos.length} pausado(s)`)}
        ${kpi('Menor taxa', taxas.length ? brl(Math.min(...taxas)) : '—')}
        ${kpi('Maior taxa', taxas.length ? brl(Math.max(...taxas)) : '—')}
      </div>` +
      tabela(['Bairro', '#Taxa do cliente', '#Entregador recebe', 'Situação', ''], linhas, 'Cadastre os bairros atendidos no botão acima.');
  },

  caixa() {
    const cx = caixaAberto();
    const sel = estado.selecionado && estado.selecionado.tipo === 'caixas' ? estado.selecionado.id : '';
    let topo;
    if (cx) {
      const linhas = esperadoCaixa(cx);
      const vendido = soma(vendasDoCaixa(cx), v => v.valor);
      const abertos = db.pedidos.filter(pedidoAberto).length;
      const din = linhas.find(l => l.forma === nomeDinheiro());
      topo = `<div class="kpis" style="margin-bottom:18px">
          ${kpi('Caixa aberto', horaDe(cx.abertoEm), `${dataBR(cx.data)} · ${esc(cx.responsavel)}`, 'destaque')}
          ${kpi('Vendido neste caixa', brl(vendido), `${vendasDoCaixa(cx).length} lançamento(s)`)}
          ${kpi('Dinheiro na gaveta', db.config.fechamentoCego ? '•••' : din ? brl(din.esperado) : '—', `troco ${brl(cx.trocoInicial)} · sangrias ${brl(somaMov(cx, 'Sangria'))}`)}
          ${kpi('Pedidos no quadro', abertos, abertos ? 'ainda não finalizados' : 'nenhum em andamento', abertos ? 'alerta' : '')}
        </div>
        <div class="acoes-caixa">
          <button class="btn-sec" data-acao="movCaixa" data-tipo="Sangria">− Sangria (retirada)</button>
          <button class="btn-sec" data-acao="movCaixa" data-tipo="Reforço">+ Reforço (troco)</button>
          <button class="btn-sec" data-acao="imprimirCaixa" data-id="${cx.id}">🖨 Imprimir parcial</button>
          <button class="btn-pri" data-acao="fecharCaixa">Fechar caixa</button>
        </div>
        <div class="duas-colunas">
          <div><h2 class="h2-caixa">Por forma de pagamento</h2>${tabela(['Forma', '#Vendas', '#Vendido', '#Esperado'], linhas.map(l => `<tr><td><b>${esc(l.forma)}</b>${l.forma === nomeDinheiro() ? '<small>vendas + troco + reforços − sangrias</small>' : ''}</td><td class="num">${l.qtd}</td><td class="num">${brl(l.vendido)}</td><td class="num"><b>${db.config.fechamentoCego ? '•••' : brl(l.esperado)}</b></td></tr>`))}
            ${(() => { const fora = vendasDoCaixa(cx).filter(v => { const x = formaPorNome(v.forma); return x && !x.conferir; }); return fora.length ? `<p class="nota" style="margin-top:10px">Fora da conferência (pagos online ou repasses): ${brl(soma(fora, v => v.valor))} em ${fora.length} lançamento(s).</p>` : ''; })()}</div>
          <div><h2 class="h2-caixa">Sangrias e reforços</h2>${tabela(['Hora', 'Tipo', 'Motivo', '#Valor', ''], (cx.movimentos || []).map(m => `<tr><td>${horaDe(m.em)}</td><td><span class="tag ${m.tipo === 'Sangria' ? 'ruim' : 'ok'}">${m.tipo}</span></td><td>${esc(m.motivo)}</td><td class="num">${m.tipo === 'Sangria' ? '− ' : ''}${brl(m.valor)}</td><td class="acoes"><button class="btn-icone" data-acao="excluirMov" data-id="${m.id}" title="Apagar (lançado errado)" aria-label="Apagar ${m.tipo.toLowerCase()}">✕</button></td></tr>`), 'Nenhuma retirada ou reforço.')}</div>
        </div>`;
    } else {
      const ult = [...db.caixas].sort((a, b) => b.abertoEm.localeCompare(a.abertoEm))[0];
      topo = `<div class="caixa caixa-fechada">
          <h3>🔒 Caixa fechado</h3>
          <p>${db.config.caixaObrigatorio ? 'É preciso abrir o caixa para lançar e finalizar pedidos.' : 'Abrir o caixa é opcional neste restaurante (Configurações), mas ajuda a conferir o dinheiro no fim do dia.'}
          ${ult ? ` Último caixa: ${dataBR(ult.data)}, fechado às ${horaDe(ult.fechadoEm)} por ${esc(ult.responsavelFechamento || ult.responsavel)} (<span class="tag ${clsDiferenca(diferencaCaixa(ult))}">${txtDiferenca(diferencaCaixa(ult))}</span>).` : ''}</p>
          <button class="btn-pri" data-acao="abrirCaixa">Abrir caixa</button>
        </div>`;
    }
    const de = f('cxDe', somaDias(hoje(), -30)), ate = f('cxAte', hoje()), soDif = f('cxDif', '');
    const hist = filtrarBusca('caixas', db.caixas.filter(c => c.fechadoEm && c.data >= de && c.data <= ate && (!soDif || Math.abs(diferencaCaixa(c)) >= 0.005)))
      .sort((a, b) => b.abertoEm.localeCompare(a.abertoEm));
    const linhasHist = hist.map(c => { const d = diferencaCaixa(c); return `<tr class="clicavel ${sel === c.id ? 'sel' : ''}" data-acao="detalhe" data-tipo="caixas" data-id="${c.id}">
      <td><b>${dataBR(c.data)}</b><small>${horaDe(c.abertoEm)} às ${horaDe(c.fechadoEm)}</small></td>
      <td>${esc(c.responsavel)}${c.responsavelFechamento && c.responsavelFechamento !== c.responsavel ? `<small>fechou: ${esc(c.responsavelFechamento)}</small>` : ''}</td>
      <td class="num">${brl(c.vendido)}</td>
      <td class="num">${brl(soma(Object.values(c.contado || {}), v => v))}</td>
      <td><span class="tag ${clsDiferenca(d)}">${txtDiferenca(d)}</span></td></tr>`; });
    const comDif = hist.filter(c => Math.abs(diferencaCaixa(c)) >= 0.005);
    return tituloPagina('Caixa do dia', 'Abertura com troco, sangrias, reforços e fechamento conferido forma por forma.') + topo +
      `<div class="secao-titulo"><h2>Caixas fechados</h2>
        <div class="filtros" style="margin:0">
          <label>De <input type="date" data-filtro="cxDe" value="${de}"></label>
          <label>Até <input type="date" data-filtro="cxAte" value="${ate}"></label>
          <label class="check-linha" style="margin:0"><input type="checkbox" data-filtro="cxDif" ${soDif ? 'checked' : ''}> Só com diferença</label>
        </div></div>
      <p class="nota">${hist.length} caixa(s) no período. ${comDif.length ? `<b>${comDif.length} com diferença</b>, somando ${brl(soma(comDif, diferencaCaixa))}.` : 'Nenhuma diferença.'} Clique num caixa para ver a conferência.</p>` +
      tabela(['Dia', 'Responsável', '#Vendido', '#Contado', 'Diferença'], linhasHist, 'Nenhum caixa fechado nesse período.');
  },

  formas() {
    const lista = filtrarBusca('formas', [...db.formas]);
    const linhas = lista.map(x => `<tr>
      <td><b>${esc(x.nome)}</b>${x.dinheiro ? '<small>usada no troco e no caixa</small>' : ''}</td>
      <td>${(x.usos || []).length ? (x.usos || []).map(esc).join(', ') : '<small>só no faturamento</small>'}</td>
      <td>${x.recebivel ? `${esc(x.origem || x.nome)}<small>cai em ${num(x.prazo)} dia(s) · taxa ${num(x.taxa)}%</small>` : 'Na hora'}${Number(x.acrescimoPct) ? `<small>cliente paga +${num(x.acrescimoPct)}%</small>` : ''}</td>
      <td>${x.conferir ? 'Sim' : 'Não'}</td>
      <td>${x.ativo ? '<span class="tag ok">Ativa</span>' : '<span class="tag neutro">Desativada</span>'}</td>
      <td class="acoes">${botoesLinha('formas', x.id)}</td></tr>`);
    return tituloPagina('Formas de pagamento', 'As formas que o restaurante aceita, onde aparecem e quando o dinheiro cai na conta.', botaoNovo('formas', 'Nova forma')) +
      `<p class="nota">💡 As formas mais comuns já vêm prontas. Crie as suas (ex.: Alelo, Cartão na entrega, Fiado) e desative as que o restaurante não usa. Os <b>prazos e taxas são exemplos</b>: confira no contrato da maquininha e dos aplicativos.</p>` +
      tabela(['Forma', 'Aparece em', 'Recebimento', 'Confere no caixa', 'Situação', ''], linhas, 'Cadastre as formas de pagamento no botão acima.');
  },

  configuracoes() {
    const c = db.config;
    const campo = (k, rotulo, v, extra = '') => `<div class="campo"><label for="cfg-${k}">${rotulo}</label><input id="cfg-${k}" type="number" min="0" step="0.01" data-config="${k}" value="${v}" ${extra}></div>`;
    const txt = (k, rotulo, ph = '') => `<div class="campo"><label for="cfg-${k}">${rotulo}</label><input id="cfg-${k}" type="text" maxlength="60" data-config-texto="${k}" value="${esc(c[k] || '')}" placeholder="${ph}"></div>`;
    return tituloPagina('Configurações', 'Restaurante, formas de pagamento, caixa, senha, impressão e cópia de segurança dos dados.') +
      `<div class="config-grade">
        <div class="caixa"><h3>Restaurante</h3>
          ${txt('nomeRestaurante', 'Nome do restaurante', 'Ex.: Burger da Praça')}
          ${txt('nomeUsuario', 'Seu nome (aparece na saudação)')}
          ${txt('cidade', 'Cidade - UF (para o mapa das entregas)', 'Ex.: Maricá - RJ')}
          ${txt('rodapeComanda', 'Mensagem no fim da via do cliente', 'Ex.: Obrigado e volte sempre!')}
        </div>
        <div class="caixa"><h3>Turnos</h3>
          <p style="margin-top:0;color:var(--tinta-2);font-size:13px">Usados no Relatório de pedidos (vendas por turno).</p>
          <div class="resumo-linhas" style="border:0;margin:0 0 8px;padding:0">${(db.turnos || []).map(t => `<div><span><button class="link" data-acao="editar" data-tipo="turnos" data-id="${t.id}">${esc(t.nome)}</button></span><span>${t.inicio} às ${t.fim}</span></div>`).join('') || '<p class="vazio">Nenhum turno.</p>'}</div>
          <button class="btn-ver" data-acao="novo" data-tipo="turnos">+ Novo turno</button>
        </div>
        <div class="caixa"><h3>Formas de pagamento</h3>
          <p style="margin-top:0;color:var(--tinta-2);font-size:13px">${formasAtivas().length} forma(s) ativa(s): ${formasAtivas().map(x => esc(x.nome)).join(', ') || 'nenhuma'}. Os prazos e taxas da maquininha e dos aplicativos ficam no cadastro de cada forma.</p>
          <button class="btn-ver" data-acao="ir" data-pagina="formas">Editar formas de pagamento</button>
        </div>
        <div class="caixa"><h3>Quadro de pedidos</h3>
          <label class="check-linha" style="margin-top:0"><input type="checkbox" data-config-check="numeracaoContinua" ${c.numeracaoContinua ? 'checked' : ''}> Numeração contínua (não volta a 1 a cada dia)</label>
          <label class="check-linha"><input type="checkbox" data-config-check="mostrarCronometro" ${c.mostrarCronometro ? 'checked' : ''}> Mostrar há quantos minutos o pedido está no quadro</label>
          <label class="check-linha"><input type="checkbox" data-config-check="confirmarFinalizar" ${c.confirmarFinalizar ? 'checked' : ''}> Perguntar antes de finalizar um pedido</label>
          <label class="check-linha"><input type="checkbox" data-config-check="caixinhaAtiva" ${c.caixinhaAtiva ? 'checked' : ''}> Campo de caixinha (gorjeta) no pedido</label>
          <label class="check-linha"><input type="checkbox" data-config-check="aceitarAgendamento" ${c.aceitarAgendamento ? 'checked' : ''}> Aceitar pedidos agendados (dia e hora marcados)</label>
          <p style="margin:10px 0 0;color:var(--tinta-2);font-size:13px">${letraDoAparelho() ? `Outro computador é o caixa principal. Os pedidos feitos neste aparelho saem com a letra <b>${letraDoAparelho()}</b> (${letraDoAparelho()}1, ${letraDoAparelho()}2...), para nunca repetir o número do caixa.` : `Próximo número: <b>${c.numeracaoContinua || c.dataNumero === hoje() ? c.proximoNumero : 1}</b>.`}</p>
        </div>
        <div class="caixa"><h3>Mesas</h3>
          ${campo('mesas', 'Quantas mesas o salão tem', c.mesas, 'step="1"').replace('step="0.01" ', '')}
          <p class="ajuda" style="margin:-6px 0 10px">0 = o restaurante não usa mesas.</p>
          ${campo('taxaServicoPct', 'Taxa de serviço sugerida (%)', c.taxaServicoPct)}
          <div class="campo"><label for="cfg-estornos">Motivos de estorno (um por linha)</label><textarea id="cfg-estornos" rows="4" data-config-lista="motivosEstorno">${esc((c.motivosEstorno || []).join('\n'))}</textarea></div>
          <p class="ajuda" style="margin:0">A taxa vale para as mesas abertas daqui em diante. O cliente pode recusar: tire na conta da mesa. As formas de pagamento são as do Balcão.</p>
        </div>
        <div class="caixa"><h3>🪙 Cashback</h3>
          <label class="check-linha" style="margin-top:0"><input type="checkbox" data-config-check="cashbackAtivo" ${c.cashbackAtivo ? 'checked' : ''}> Dar cashback aos clientes cadastrados</label>
          <div style="margin-top:8px">
            <div class="campo"><label for="cfg-cbPct">% que volta</label><input id="cfg-cbPct" type="number" min="0" max="50" step="0.5" data-config="cashbackPct" value="${c.cashbackPct}"></div>
            <div class="campo"><label for="cfg-cbVal">Vale por (dias)</label><input id="cfg-cbVal" type="number" min="0" step="1" data-config="cashbackValidade" value="${c.cashbackValidade}"><span class="ajuda">0 = não vence.</span></div>
            <div class="campo"><label for="cfg-cbMin">Pedido mínimo (R$)</label><input id="cfg-cbMin" type="number" min="0" step="0.01" data-config="cashbackMinimo" value="${c.cashbackMinimo}"></div>
          </div>
          <p style="margin:8px 0 0;color:var(--tinta-2);font-size:13px">O cliente ganha ao <b>finalizar</b> o pedido (sobre os itens, sem a entrega) e usa como desconto nos próximos. iFood e 99Food não geram cashback. Vale para pedidos com cliente escolhido (Delivery e Balcão).</p>
        </div>
        <div class="caixa"><h3>Caixa do dia</h3>
          <label class="check-linha" style="margin-top:0"><input type="checkbox" data-config-check="caixaObrigatorio" ${c.caixaObrigatorio ? 'checked' : ''}> Obrigatório abrir o caixa para lançar e finalizar pedidos</label>
          <label class="check-linha"><input type="checkbox" data-config-check="fechamentoCego" ${c.fechamentoCego ? 'checked' : ''}> Fechamento às cegas (quem fecha não vê o valor esperado)</label>
          ${campo('trocoInicial', 'Troco inicial sugerido (R$)', c.trocoInicial)}
        </div>
        <div class="caixa"><h3>Cancelamento e senha do gerente</h3>
          ${(() => {
            // Com senha cadastrada, esta caixa fica travada: só o gerente (com a senha) muda a proteção.
            const trava = temPin() && !estado.pinLiberado, dis = trava ? 'disabled' : '';
            return `${trava ? `<p style="margin-top:0;font-size:13px;color:var(--tinta-2)">🔒 Protegido pela senha do gerente.</p><button class="btn-sec" data-acao="liberarPin">Desbloquear para alterar</button>`
              : `<div class="campo"><label for="cfg-pin">${temPin() ? 'Trocar a senha do gerente' : 'Criar senha do gerente'} (4 a 8 números)</label><input id="cfg-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" data-config-texto="pinGerente" value="" placeholder="${temPin() ? 'Digite a nova senha' : 'Sem senha'}"></div>
                ${temPin() ? '<button class="link" data-acao="removerPin">Remover a senha</button>' : '<p class="aviso-sem-pin">⚠ Sem senha: cancelamentos e descontos não pedem autorização.</p>'}`}
            <label class="check-linha"><input type="checkbox" data-config-check="pinCancelar" ${c.pinCancelar ? 'checked' : ''} ${dis}> Pedir a senha para cancelar, estornar item de mesa, reabrir ou desfazer finalização</label>
            <label class="check-linha"><input type="checkbox" data-config-check="pinDesconto" ${c.pinDesconto ? 'checked' : ''} ${dis}> Pedir a senha para desconto acima do limite livre</label>
            ${campo('descontoLivre', 'Desconto livre, sem senha (%)', c.descontoLivre, dis)}`;
          })()}
          <div class="campo" style="margin-top:10px"><label for="cfg-motivos">Motivos de cancelamento (um por linha, até 30)</label><textarea id="cfg-motivos" rows="5" data-config-lista="motivosCancelamento">${esc((c.motivosCancelamento || []).join('\n'))}</textarea><span class="ajuda">"Outro motivo" sempre aparece, com texto livre.</span></div>
        </div>
        <div class="caixa"><h3>Impressão</h3>
          ${window.programa ? '<button class="btn-ver" data-acao="ir" data-pagina="computador" style="margin-bottom:12px">🖨 Escolher as impressoras deste computador</button>' : ''}
          <label class="check-linha" style="margin-top:0"><input type="checkbox" data-config-check="imprimirPorSetor" ${c.imprimirPorSetor ? 'checked' : ''}> Uma comanda de preparo por setor (ex.: Cozinha e Bar em papéis separados)</label>
          <label class="check-linha"><input type="checkbox" data-config-check="imprimirAoConfirmar" ${c.imprimirAoConfirmar ? 'checked' : ''}> Imprimir a comanda de preparo ao confirmar o pedido</label>
          <label class="check-linha"><input type="checkbox" data-config-check="comandaPrecos" ${c.comandaPrecos !== false ? 'checked' : ''}> Preço de cada item na via do cliente</label>
          <label class="check-linha"><input type="checkbox" data-config-check="comandaTelefone" ${c.comandaTelefone !== false ? 'checked' : ''}> Telefone do cliente na via do cliente</label>
          <label class="check-linha"><input type="checkbox" data-config-check="comandaEndCozinha" ${c.comandaEndCozinha ? 'checked' : ''}> Endereço do delivery também na comanda de preparo</label>
          <label class="check-linha"><input type="checkbox" data-config-check="comandaFonteGrande" ${c.comandaFonteGrande ? 'checked' : ''}> Letra maior nas comandas</label>
          <div class="campo" style="margin-top:8px"><label for="cfg-vias">Cópias da via do cliente/entregador</label><input id="cfg-vias" type="number" min="1" max="3" step="1" data-config="comandaVias" value="${c.comandaVias || 1}" style="width:80px"></div>
          <h4 style="margin:14px 0 4px">Incentivo nos pedidos do iFood e 99Food</h4>
          <label class="check-linha" style="margin-top:0"><input type="checkbox" data-config-check="incentivoApps" ${c.incentivoApps ? 'checked' : ''}> Imprimir uma mensagem na via que vai no pacote</label>
          <div class="campo"><label for="cfg-incentivo">Mensagem</label><textarea id="cfg-incentivo" rows="2" maxlength="200" data-config-texto="incentivoTexto">${esc(c.incentivoTexto || '')}</textarea><span class="ajuda">Ex.: chame o cliente para pedir direto (WhatsApp, site ou cardápio online) com um cupom. Assim você não paga a comissão do app no próximo pedido.</span></div>
          <p style="margin:10px 0 0;color:var(--tinta-2);font-size:13px">O setor de cada prato vem da categoria dele (<button class="link" data-acao="ir" data-pagina="categorias">Categorias</button>).</p>
        </div>
        <div class="caixa"><h3>Meta</h3>
          ${campo('metaMensal', 'Meta de faturamento mensal (R$)', c.metaMensal)}
        </div>
        <div class="caixa"><h3>Espaço e pedidos antigos</h3>
          ${(() => {
            const usado = new Blob([JSON.stringify(db)]).size, limite = 5 * 1024 * 1024;
            const antigos = pedidosParaArquivar();
            return (Guarda.noPrograma ? `<p style="margin-top:0;color:var(--tinta-2);font-size:13px">Os dados ocupam <b>${num(usado / 1024 / 1024)} MB</b> neste computador. No programa não há limite de 5 MB: só arquive se quiser um sistema mais enxuto.</p>` : `<p style="margin-top:0;color:var(--tinta-2);font-size:13px">O navegador guarda cerca de <b>5 MB</b> por site. Usado agora: <b>${num(usado / 1024 / 1024)} MB</b> (${Math.round((usado / limite) * 100)}%).</p>
              <div class="barras-h" style="margin-bottom:12px"><div class="linha" style="grid-template-columns:1fr"><div class="trilho"><i style="width:${Math.min(100, (usado / limite) * 100)}%;${usado / limite > 0.8 ? 'background:var(--vermelho)' : ''}"></i></div></div></div>`) + `
              <p style="margin:0 0 10px;color:var(--tinta-2);font-size:13px">Pedidos encerrados antes de ${dataBR(inicioArquivo())}: <b>${antigos.length}</b>. Arquivar baixa uma cópia deles e tira do CRM. O Faturamento não muda.</p>
              <button class="btn-sec" data-acao="arquivarPedidos" ${antigos.length ? '' : 'disabled'}>🗄 Arquivar pedidos antigos</button>`;
          })()}
        </div>
        <div class="caixa"><h3>Cópia de segurança</h3>
          <p style="margin-top:0;color:var(--tinta-2);font-size:13px">${Guarda.noPrograma ? 'O programa já faz cópias sozinho (veja em <button class="link" data-acao="ir" data-pagina="computador">Este computador</button>). Aqui você baixa uma cópia avulsa, em .json.' : window.usuarioAtual ? 'Os dados ficam na nuvem, com uma cópia neste navegador. Baixe uma cópia de vez em quando, por garantia.' : 'Os dados ficam salvos <b>só neste navegador</b>. Baixe uma cópia de vez em quando (ou para levar a outro computador).'}</p>
          <div style="display:flex;flex-direction:column;gap:8px">
            <button class="btn-ver" data-acao="exportar">⬇ Baixar cópia (.json)</button>
            <button class="btn-sec" data-acao="importar">⬆ Restaurar de uma cópia</button>
            <button class="btn-sec" data-acao="exemplo">↺ Recarregar dados de exemplo</button>
            <button class="btn-sec" data-acao="apagarTudo" style="color:var(--vermelho)">✕ Apagar todos os dados</button>
            <button class="btn-sec" data-acao="comecarDoZero" style="color:var(--vermelho)">✕ Começar do zero (restaurante novo)</button>
          </div>
        </div>
      </div>`;
  }
};

/* ---------- 11. Painel da direita ("Detalhes") ---------- */
// "Olhinho": esconde os valores do painel A receber. A escolha fica salva no navegador.
const CHAVE_OCULTAR = 'diitalia-crm-ocultar-valores';
let valoresOcultos = localStorage.getItem(CHAVE_OCULTAR) === '1';
const valorPainel = v => (valoresOcultos ? 'R$ •••••' : brl(v));
function desenharDetalhes() {
  const el = document.getElementById('detalhes');
  const s = estado.selecionado;
  if (estado.pagina === 'novoPedido') return (el.innerHTML = carrinhoHTML(rasc()));
  if (s && s.tipo === 'clientes' && buscarPor('clientes', s.id)) return (el.innerHTML = detalheCliente(buscarPor('clientes', s.id)));
  if (s && s.tipo === 'equipe' && buscarPor('equipe', s.id)) return (el.innerHTML = detalhePessoa(buscarPor('equipe', s.id)));
  if (s && s.tipo === 'pedidos' && buscarPor('pedidos', s.id)) return (el.innerHTML = detalhePedido(buscarPor('pedidos', s.id)));
  if (s && s.tipo === 'caixas' && buscarPor('caixas', s.id)) return (el.innerHTML = detalheCaixa(buscarPor('caixas', s.id)));
  estado.selecionado = null;
  const h = hoje();
  const pend = pendentes().sort((a, b) => a.dataPrevista.localeCompare(b.dataPrevista));
  const total = soma(pend, r => r.valor);
  const atrasado = soma(pend.filter(r => r.dataPrevista < h), r => r.valor);
  const sem7 = soma(pend.filter(r => r.dataPrevista >= h && r.dataPrevista <= somaDias(h, 7)), r => r.valor);
  const resHoje = db.reservas.filter(r => r.data === h && r.status !== 'Cancelada').sort((a, b) => a.hora.localeCompare(b.hora));
  el.innerHTML = `
    <div class="detalhes-topo"><h2>Detalhes</h2><span class="bandeira" aria-hidden="true" style="width:26px;height:26px;border-width:0"><i></i><i></i><i></i></span></div>
    <h3 style="margin-top:0">A receber</h3>
    <div class="cartao-saldo">
      <div class="linha-saldo">
        <small>Total pendente</small>
        <button class="btn-olho" data-acao="alternarValores" aria-pressed="${valoresOcultos}" aria-label="${valoresOcultos ? 'Mostrar valores' : 'Esconder valores'}" title="${valoresOcultos ? 'Mostrar valores' : 'Esconder valores'}">${ico(valoresOcultos ? 'olhoFechado' : 'olho')}</button>
      </div>
      <strong>${valorPainel(total)}</strong>
      <div class="botoes">
        <button data-acao="ir" data-pagina="recebiveis">Ver pagamentos</button>
        <button data-acao="novo" data-tipo="vendas">+ Faturamento</button>
      </div>
    </div>
    <h3>Próximos repasses <button class="link" data-acao="ir" data-pagina="recebiveis">ver todos</button></h3>
    <div class="lista-mini">
      ${pend.slice(0, 5).map(r => `
        <div class="item-mini">
          <span class="icone-orig ${classeOrigem(r.origem)}">${siglaOrigem(r.origem)}</span>
          <div class="info"><b>${esc(r.origem)} · ${valorPainel(r.valor)}</b><small>${dataBR(r.dataPrevista)} · <span class="tag ${statusRecebivel(r).cls}" style="padding:1px 7px">${statusRecebivel(r).txt}</span></small></div>
          <button class="btn-bola verde" data-acao="marcarRecebido" data-id="${r.id}" title="Marcar como recebido" aria-label="Marcar como recebido">✓</button>
        </div>`).join('') || '<p class="vazio">Nada pendente. 🎉</p>'}
    </div>
    <div class="resumo-linhas">
      <div><span>Atrasados</span><span>${valorPainel(atrasado)}</span></div>
      <div><span>Próximos 7 dias</span><span>${valorPainel(sem7)}</span></div>
      <div class="total"><span>Total a receber</span><span>${valorPainel(total)}</span></div>
    </div>
    <h3>Reservas de hoje <button class="link" data-acao="irReservasHoje">ver agenda</button></h3>
    <div class="lista-mini">
      ${resHoje.map(r => `
        <div class="item-mini">
          <span class="icone-orig orig-reserva">${esc(r.hora)}</span>
          <div class="info"><b>${esc(nomeCliente(r.clienteId))}</b><small>${r.pessoas} pessoa(s)${r.mesa ? ' · mesa ' + esc(r.mesa) : ''}</small></div>
          <span class="tag ${clsStatusReserva(r.status)}">${r.status}</span>
        </div>`).join('') || '<p class="vazio">Nenhuma reserva para hoje.</p>'}
    </div>
    <button class="btn-pri" data-acao="novo" data-tipo="reservas">+ Nova reserva</button>`;
}
function detalheCaixa(cx) {
  const ult = [...db.caixas].sort((a, b) => b.abertoEm.localeCompare(a.abertoEm))[0];
  const d = diferencaCaixa(cx);
  return `
    <div class="detalhes-topo"><h2>Caixa de ${dataCurta(cx.data)}</h2><button class="btn-icone" data-acao="fecharDetalhe" aria-label="Fechar detalhes">✕</button></div>
    <div class="resumo-linhas" style="margin-top:0">
      <div><span>Aberto</span><span>${horaDe(cx.abertoEm)} · ${esc(cx.responsavel)}</span></div>
      <div><span>Fechado</span><span>${horaDe(cx.fechadoEm)} · ${esc(cx.responsavelFechamento || '')}</span></div>
      <div><span>Troco inicial</span><span>${brl(cx.trocoInicial)}</span></div>
      <div><span>Vendido</span><span>${brl(cx.vendido)}</span></div>
    </div>
    <h3>Conferência</h3>
    ${tabela(['Forma', '#Esperado', '#Contado', '#Dif.'], Object.keys(cx.esperado || {}).map(k => { const df = diferencaForma(cx, k); return `<tr><td>${esc(k)}</td><td class="num">${brl(cx.esperado[k])}</td><td class="num">${brl((cx.contado || {})[k])}</td><td class="num"><span class="tag ${clsDiferenca(df)}">${Math.abs(df) < 0.005 ? 'ok' : brl(df)}</span></td></tr>`; }))}
    <div class="resumo-linhas"><div class="total"><span>Resultado</span><span class="tag ${clsDiferenca(d)}">${txtDiferenca(d)}</span></div></div>
    ${(cx.movimentos || []).length ? `<h3>Sangrias e reforços</h3><div class="lista-mini">${cx.movimentos.map(m => `<div class="item-mini"><div class="info"><b>${m.tipo} · ${brl(m.valor)}</b><small>${horaDe(m.em)} · ${esc(m.motivo)}</small></div></div>`).join('')}</div>` : ''}
    ${cx.obs ? `<h3>Observação</h3><p style="margin:0;font-size:13px">${esc(cx.obs)}</p>` : ''}
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px">
      <button class="btn-sec" style="justify-content:center" data-acao="imprimirCaixa" data-id="${cx.id}">🖨 Imprimir fechamento</button>
      ${ult === cx && !caixaAberto() ? `<button class="btn-sec" style="justify-content:center" data-acao="reabrirCaixa" data-id="${cx.id}">Reabrir este caixa</button>` : ''}
    </div>`;
}
function detalheCliente(c) {
  const res = db.reservas.filter(r => r.clienteId === c.id).sort((a, b) => b.data.localeCompare(a.data));
  return `
    <div class="detalhes-topo"><h2>Cliente</h2><button class="btn-icone" data-acao="fecharDetalhe" aria-label="Fechar detalhes">✕</button></div>
    <div class="ficha">
      <div class="avatar-g">${esc(c.nome[0] || '?')}</div>
      <h4>${esc(c.nome)}</h4>
      <dl>
        <dt>Segmento</dt><dd>${tagSegmento(segmentoCliente(c))}</dd>
        ${db.config.cashbackAtivo || saldoCashback(c.id).saldo ? (s => `<dt>Cashback</dt><dd><b>${brl(s.saldo)}</b>${s.vence ? `<br><small>${brl(s.valorVence)} vence em ${dataBR(s.vence)}</small>` : ''}</dd>`)(saldoCashback(c.id)) : ''}
        <dt>WhatsApp</dt><dd>${linkWhats(c.telefone)}</dd>
        <dt>E-mail</dt><dd>${esc(c.email || '—')}</dd>
        <dt>Endereço</dt><dd>${esc(enderecoTexto(c) || '—')}${c.referencia ? `<br><small>Ref.: ${esc(c.referencia)}</small>` : ''}${(c.outrosEnderecos || []).map(e => `<br><small>${e.apelido ? '<b>' + esc(e.apelido) + ':</b> ' : ''}${esc(enderecoTexto(e))}</small>`).join('')}</dd>
        <dt>Aniversário</dt><dd>${c.aniversario ? dataBR(c.aniversario) : '—'}</dd>
        <dt>Conheceu por</dt><dd>${esc(c.origem || '—')}</dd>
        <dt>Preferências</dt><dd>${esc(c.preferencias || '—')}</dd>
      </dl>
    </div>
    ${pedidosDoClienteHTML(c)}
    <h3>Reservas (${res.length})</h3>
    <div class="lista-mini">${res.map(r => `
      <div class="item-mini"><span class="icone-orig orig-reserva">${dataCurta(r.data)}</span>
      <div class="info"><b>${esc(r.hora)} · ${r.pessoas} pessoa(s)</b><small>${esc([r.mesa ? 'mesa ' + r.mesa : '', r.ocasiao].filter(Boolean).join(' · ') || '—')}</small></div>
      <span class="tag ${clsStatusReserva(r.status)}">${r.status}</span></div>`).join('') || '<p class="vazio">Sem reservas ainda.</p>'}</div>
    <button class="btn-pri" data-acao="novaReservaPara" data-id="${c.id}">+ Reserva para ${esc(c.nome.split(' ')[0])}</button>
    <button class="btn-sec" style="width:100%;justify-content:center;margin-top:8px" data-acao="editar" data-tipo="clientes" data-id="${c.id}">Editar cliente</button>`;
}
function detalhePedido(p) {
  if (ehMesa(p)) return Mesas.detalhe(p);
  const cli = p.clienteId ? buscarPor('clientes', p.clienteId) : null;
  const tel = cli ? cli.telefone : p.telefoneAvulso;
  const end = p.endereco || {};
  const linhaTotal = (rot, v, cls = '') => `<div class="${cls}"><span>${rot}</span><span>${v}</span></div>`;
  return `
    <div class="detalhes-topo"><h2>Pedido nº ${numeroDe(p)}</h2><button class="btn-icone" data-acao="fecharDetalhe" aria-label="Fechar detalhes">✕</button></div>
    <div class="ficha">
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><span class="tag-tipo ${classeTipo(p.tipo)}">${esc(p.tipo)}</span><span class="tag ${clsStatusPedido(p.status)}">${p.status}</span>${pedidoAtrasado(p) ? '<span class="tag ruim">Atrasado</span>' : ''}</div>
      <h4>${esc(nomeDoPedido(p))}</h4>
      <dl>
        <dt>Telefone</dt><dd>${linkWhats(tel)}</dd>
        ${p.tipo === 'Delivery' ? `<dt>Endereço</dt><dd>${esc(enderecoTexto(end) || '—')}${end.referencia ? `<br><small>Ref.: ${esc(end.referencia)}</small>` : ''}${end.rua ? `<br><a href="${linkMapa(end)}" target="_blank" rel="noopener">Abrir no mapa</a>` : ''}</dd>` : ''}
        <dt>Canal</dt><dd>${esc(origemDoPedido(p))}</dd>
        <dt>Feito às</dt><dd>${horaDe(p.criadoEm)} de ${dataBR(isoDe(new Date(p.criadoEm)))}</dd>
        ${p.agendadoPara ? `<dt>Agendado</dt><dd><b>${textoAgendado(p.agendadoPara)}</b>${pedidoAguardando(p) ? `<br><small>Entra no quadro às ${horaDe(inicioPreparo(p).toISOString())}</small>` : ''}</dd>` : ''}
        ${pedidoAberto(p) ? `<dt>Previsto</dt><dd>${horaDe(p.prometidoPara)}</dd>` : ''}
        ${p.entregadorId ? `<dt>Entregador</dt><dd>${esc(nomePessoa(p.entregadorId))}</dd>` : ''}
        ${p.obs ? `<dt>Observação</dt><dd>${esc(p.obs)}</dd>` : ''}
        ${p.status === 'Cancelado' ? `<dt>Motivo</dt><dd>${esc(textoCancelamento(p) || '—')}</dd>` : ''}
      </dl>
    </div>
    <h3>Itens (${qtdItens(p)})</h3>
    <div class="lista-mini">${(p.itens || []).map(i => `
      <div class="item-mini"><span class="icone-orig orig-reserva">${num(i.qtd)}×</span>
      <div class="info"><b>${esc(i.nome)}</b>${detalheItemHTML(i)}<small>${brl(i.preco)} cada${i.obs ? ' · ' + esc(i.obs) : ''}</small></div>
      <span class="val">${brl(i.preco * i.qtd)}</span></div>`).join('')}</div>
    <div class="resumo-linhas">
      ${linhaTotal('Itens', brl(p.subtotal))}
      ${Number(p.taxaEntrega) ? linhaTotal('Taxa de entrega', brl(p.taxaEntrega)) : ''}
      ${Number(p.acrescimo) ? linhaTotal('Acréscimo', brl(p.acrescimo)) : ''}
      ${Number(p.desconto) ? linhaTotal('Desconto', '− ' + brl(p.desconto)) : ''}
      ${Number(p.descontoCupom) ? linhaTotal('Cupom ' + esc(p.cupomCodigo), '− ' + brl(p.descontoCupom)) : ''}
      ${Number(p.cashbackUsado) ? linhaTotal('Cashback usado', '− ' + brl(p.cashbackUsado)) : ''}
      ${Number(p.acrescimoForma) ? linhaTotal('Acréscimo da forma de pagamento', brl(p.acrescimoForma)) : ''}
      ${Number(p.caixinha) ? linhaTotal('Caixinha', brl(p.caixinha)) : ''}
      ${p.motivoAjuste && (Number(p.acrescimo) || Number(p.desconto)) ? `<div><small>Motivo: ${esc(p.motivoAjuste)}</small></div>` : ''}
      ${linhaTotal('Total', brl(p.total), 'total')}
      ${(p.pagamentos || []).map(x => linhaTotal(esc(x.forma), brl(x.valor))).join('')}
      ${Number(p.cashbackGanho) ? linhaTotal('🪙 Cashback ganho', brl(p.cashbackGanho) + (p.cashbackVence ? ` <small>até ${dataBR(p.cashbackVence)}</small>` : '')) : ''}
      ${Number(p.trocoPara) ? linhaTotal('Troco para ' + brl(p.trocoPara), 'levar ' + brl(Number(p.trocoPara) - somaDinheiro(p.pagamentos))) : ''}
    </div>
    ${entregaPedidoHTML(p)}
    <h3>Linha do tempo</h3>
    <div class="resumo-linhas" style="border:0;margin:0;padding:0">${p.lancadoPor ? linhaTotal('Lançado por', esc(p.lancadoPor)) : ''}${STATUS_PEDIDO.filter(st => p.horarios && p.horarios[st]).map(st => linhaTotal(st, horaDe(p.horarios[st]))).join('')}</div>
    ${botoesPedidoHTML(p)}`;
}
// Entregador padrão (Pedidos > "Entregador padrão"): só vale se ainda estiver ativo.
const entregadorPadrao = () => { const id = db.config.entregadorPadraoId; return id && entregadoresAtivos().some(x => x.id === id) ? id : ''; };
const entregadoresAtivos = () => db.equipe.filter(x => x.ativo && x.cargo === 'Entregador').sort((a, b) => a.nome.localeCompare(b.nome));
// Link do WhatsApp com a mensagem já escrita.
function linkWhatsTexto(tel, texto) {
  const n = String(tel || '').replace(/\D/g, '');
  if (n.length < 10) return '';
  return `https://wa.me/${n.startsWith('55') ? n : '55' + n}?text=${encodeURIComponent(texto)}`;
}
function mensagemEntregador(p) {
  const c = p.clienteId && buscarPor('clientes', p.clienteId), e = p.endereco || (c && c.rua ? c : {});
  const dinheiro = somaDinheiro(p.pagamentos);
  return [`*Pedido nº ${numeroDe(p)} · ${nomeLoja()}*`, `Cliente: ${nomeDoPedido(p)}${c && c.telefone ? ' · ' + c.telefone : p.telefoneAvulso ? ' · ' + p.telefoneAvulso : ''}`,
    e.rua ? `Endereço: ${enderecoTexto(e)}` : '', e.referencia ? `Referência: ${e.referencia}` : '', e.rua ? `Mapa: ${linkMapa(e)}` : '',
    `Itens: ${(p.itens || []).map(i => `${num(i.qtd)}x ${i.nome}${detalheItemLinhas(i).length ? ' [' + detalheItemLinhas(i).join('; ') + ']' : ''}${i.obs ? ' (' + i.obs + ')' : ''}`).join(', ')}`,
    `*Total: ${brl(p.total)}* · ${formasDoPedido(p)}`,
    dinheiro ? `Receber em dinheiro: ${brl(dinheiro)}${Number(p.trocoPara) > dinheiro ? ` · troco para ${brl(p.trocoPara)} (levar ${brl(p.trocoPara - dinheiro)})` : ''}` : '',
    p.obs ? `Obs.: ${p.obs}` : ''].filter(Boolean).join('\n');
}
function mensagemCliente(p) {
  const nome = nomeDoPedido(p).split(' ')[0];
  if (p.status === 'Saiu para entrega') return `Olá, ${nome}! Seu pedido nº ${numeroDe(p)} do ${nomeLoja()} saiu para entrega${p.entregadorId ? ' com ' + nomePessoa(p.entregadorId).split(' ')[0] : ''}. Total: ${brl(p.total)}. Bom apetite! 😋`;
  if (p.status === 'Pronto' && !vaiComEntregador(p)) return `Olá, ${nome}! Seu pedido nº ${numeroDe(p)} do ${nomeLoja()} está pronto para retirada. 🛍`;
  if (p.status === 'Entregue' || p.status === 'Finalizado') return `Olá, ${nome}! Obrigado pelo pedido nº ${numeroDe(p)} no ${nomeLoja()}. Esperamos que tenha gostado! 😊`;
  return `Olá, ${nome}! Recebemos seu pedido nº ${numeroDe(p)} no ${nomeLoja()} (${brl(p.total)}). Previsão: ${horaDe(p.prometidoPara)}. Obrigado!`;
}
function entregaPedidoHTML(p) {
  if (p.tipo === 'Balcão') return '';
  const lista = entregadoresAtivos();
  const pessoa = p.entregadorId && buscarPor('equipe', p.entregadorId);
  const cli = p.clienteId && buscarPor('clientes', p.clienteId);
  const linkEnt = pessoa && linkWhatsTexto(pessoa.telefone, mensagemEntregador(p));
  const linkCli = linkWhatsTexto(cli ? cli.telefone : p.telefoneAvulso, mensagemCliente(p));
  const larg = 'style="width:100%;justify-content:center;margin-top:8px"';
  let html = '<h3>Entrega</h3>';
  if (pedidoAberto(p)) {
    html += lista.length || pessoa
      ? `<div class="campo"><label for="entregadorPedido">Entregador</label><select id="entregadorPedido" data-acao-mudar="entregadorPedido" data-id="${p.id}">
          <option value="">${p.tipo === 'Delivery' ? 'Escolha o entregador...' : 'Entrega do aplicativo'}</option>
          ${[...lista, ...(pessoa && !lista.includes(pessoa) ? [pessoa] : [])].map(x => `<option value="${x.id}" ${x.id === p.entregadorId ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
          ${p.entregadorId && Number(p.valorEntregador) ? `<span class="ajuda">Ganha ${brl(p.valorEntregador)} por esta entrega.</span>` : ''}</div>`
      : `<p class="nota">Nenhum entregador cadastrado. Cadastre em <button class="link" style="color:inherit;text-decoration:underline" data-acao="ir" data-pagina="equipe">Funcionários</button> com a função "Entregador".</p>`;
  } else if (pessoa) html += `<p style="margin:0 0 4px;font-size:13px">Entregue por <b>${esc(pessoa.nome)}</b>${Number(p.valorEntregador) ? ` · ganha ${brl(p.valorEntregador)}` : ''}.</p>`;
  if (linkEnt && pedidoAberto(p)) html += `<a class="btn-ver" ${larg} href="${linkEnt}" target="_blank" rel="noopener">${ico('zap')} Enviar pedido ao entregador</a>`;
  else if (pessoa && pedidoAberto(p)) html += '<p class="ajuda">O entregador não tem telefone no cadastro.</p>';
  if (linkCli) html += `<a class="btn-sec" ${larg} href="${linkCli}" target="_blank" rel="noopener">${ico('zap')} Avisar o cliente no WhatsApp</a>`;
  return html;
}
// Impressão: monta a comanda numa área escondida e chama a impressão do navegador.
// Setor de preparo do item: vem da categoria atual do prato (o combo pode ir para vários setores).
function setoresDoItem(i) {
  if ((i.combo || []).some(c => c.pratoId)) return [...new Set(i.combo.map(c => setorDoPrato(c.pratoId, (i.setores || [])[0])))];
  if (Array.isArray(i.setores) && i.setores.length) return i.setores;
  const prato = i.pratoId && buscarPor('cardapio', i.pratoId);
  return [prato ? setorCat(prato.categoria) : i.setor || 'Cozinha'];
}
const setoresDoPedido = p => [...new Set((p.itens || []).flatMap(setoresDoItem))];
// Comandas de preparo: uma por setor (ou uma só, se a configuração mandar tudo junto).
// "destino" diz para qual impressora vai, quando o programa imprime direto (js/computador.js).
function comandasPreparo(p) {
  const setores = setoresDoPedido(p);
  if (!db.config.imprimirPorSetor || setores.length <= 1) return [{ ...comandaDoSetor(p, setores.length === 1 ? setores[0] : ''), ...(db.config.imprimirPorSetor ? {} : { destino: '' }) }];
  return setores.map(st => comandaDoSetor(p, st));
}
const comandaDoSetor = (p, setor) => ({ html: comandaHTML(p, 'cozinha', setor), destino: setor, titulo: `Pedido ${numeroDe(p)} · ${setor || 'Preparo'}` });
function comandaHTML(p, via, setor = '') {
  const c = p.clienteId && buscarPor('clientes', p.clienteId), e = p.endereco || {};
  const L = (a, b = '') => `<div class="l"><span>${a}</span><span>${b}</span></div>`;
  const cab = `<div class="c"><b>${esc(nomeLoja().toUpperCase())}</b><br>${via === 'cozinha' ? 'COMANDA · ' + esc((setor || 'PREPARO').toUpperCase()) : p.tipo === 'Delivery' ? 'VIA DO ENTREGADOR' : ehMesa(p) ? (pedidoAberto(p) ? 'CONFERÊNCIA DA CONTA' : 'CONTA FECHADA') : 'VIA DO CLIENTE'}</div>
    <div class="grande">${ehMesa(p) ? 'MESA ' + esc(String(p.mesa).toUpperCase()) : 'PEDIDO Nº ' + numeroDe(p)}</div>${p.avisoComanda ? `<div class="grande">${esc(p.avisoComanda)}</div>` : ''}
    ${ehMesa(p) ? L('Conta nº ' + numeroDe(p), `${dataCurta(hoje())} ${horaDe(new Date().toISOString())}`) + (via === 'cozinha' ? '' : L('Aberta às ' + horaDe(p.criadoEm), `${p.pessoas} pessoa(s)`)) + '<hr>' : `${L(esc(p.tipo.toUpperCase()) + (p.canal && !ehApp(p.tipo) ? ' · ' + esc(p.canal) : ''), `${dataCurta(isoDe(new Date(p.criadoEm)))} ${horaDe(p.criadoEm)}`)}${p.agendadoPara ? L('<b>AGENDADO</b>', `<b>${textoAgendado(p.agendadoPara)}</b>`) : pedidoAberto(p) ? L('Previsto', horaDe(p.prometidoPara)) : ''}<hr>`}`;
  if (via === 'cozinha') {
    const itens = (p.itens || []).filter(i => !setor || !db.config.imprimirPorSetor || setoresDoItem(i).includes(setor));
    const st = db.config.imprimirPorSetor ? setor : '';
    return cab + itens.map(i => `<div class="item"><b>${num(i.qtd)}x ${esc(i.nome)}</b>${detalheItemLinhas(i, st).map(l => `<br>&nbsp;&nbsp;${esc(l)}`).join('')}${i.obs ? `<br>&nbsp;&nbsp;» ${esc(i.obs)}` : ''}</div>`).join('') +
      (p.obs ? `<hr><b>OBS:</b> ${esc(p.obs)}` : '') + `<hr><div class="c">${esc(ehMesa(p) ? p.quem || '' : nomeDoPedido(p))}</div>` +
      (db.config.comandaEndCozinha && p.tipo === 'Delivery' ? `<div class="c">${esc(enderecoTexto(e))}</div>` : '');
  }
  const dinheiro = somaDinheiro(p.pagamentos);
  const precos = db.config.comandaPrecos !== false;
  return cab + `<b>${esc(nomeDoPedido(p))}</b>${db.config.comandaTelefone !== false ? `<br>${esc((c && c.telefone) || p.telefoneAvulso || '')}` : ''}` +
    (p.tipo === 'Delivery' ? `<br>${esc(enderecoTexto(e))}${e.referencia ? `<br>Ref.: ${esc(e.referencia)}` : ''}` : '') + '<hr>' +
    (ehMesa(p) ? Mesas.itensAgrupados(p) : p.itens || []).map(i => L(`${num(i.qtd)}x ${esc(i.nome)}${i.obs ? ` (${esc(i.obs)})` : ''}`, precos ? brl(i.preco * i.qtd) : '') + detalheItemLinhas(i).map(l => `<div>&nbsp;&nbsp;${esc(l)}</div>`).join('')).join('') + '<hr>' +
    L('Itens', brl(p.subtotal)) + (Number(p.taxaEntrega) ? L('Entrega', brl(p.taxaEntrega)) : '') +
    (ehMesa(p) && Number(p.desconto) ? L('Desconto', '- ' + brl(p.desconto)) : '') + (Number(p.taxaServico) ? L(`Serviço (${num(p.taxaServicoPct)}%, opcional)`, brl(p.taxaServico)) : '') + (Number(p.acrescimo) ? L('Acréscimo', brl(p.acrescimo)) : '') + (Number(p.desconto) && !ehMesa(p) ? L('Desconto', '- ' + brl(p.desconto)) : '') + (Number(p.descontoCupom) ? L('Cupom ' + esc(p.cupomCodigo), '- ' + brl(p.descontoCupom)) : '') + (Number(p.cashbackUsado) ? L('Cashback', '- ' + brl(p.cashbackUsado)) : '') +
    (Number(p.acrescimoForma) ? L('Acréscimo pagamento', brl(p.acrescimoForma)) : '') + (Number(p.caixinha) ? L('Caixinha', brl(p.caixinha)) : '') +
    `<div class="l grande"><span>TOTAL</span><span>${brl(p.total)}</span></div>` +
    (ehMesa(p) && p.pessoas > 1 ? L(`Por pessoa (${p.pessoas})`, brl(p.total / p.pessoas)) : '') +
    (p.pagamentos || []).map(x => L(esc(x.forma), brl(x.valor))).join('') +
    (Number(p.trocoPara) > dinheiro && dinheiro ? ehMesa(p) ? L('Recebido ' + brl(p.trocoPara), 'troco ' + brl(p.trocoPara - dinheiro)) : L('Troco para ' + brl(p.trocoPara), 'levar ' + brl(p.trocoPara - dinheiro)) : '') +
    (p.obs ? `<hr><b>OBS:</b> ${esc(p.obs)}` : '') + (p.entregadorId ? `<hr>Entregador: ${esc(nomePessoa(p.entregadorId))}` : '') +
    (db.config.rodapeComanda ? `<hr><div class="c">${esc(db.config.rodapeComanda)}</div>` : '') +
    (db.config.incentivoApps && ehApp(p.tipo) && db.config.incentivoTexto ? `<hr><div class="c incentivo"><b>${esc(db.config.incentivoTexto)}</b></div>` : '');
}
// papeis: lista de { html, destino, titulo }.
function imprimir(papeis) {
  // No programa, o que tem impressora escolhida sai direto. Só o resto abre a janela do Windows.
  if (window.Computador) papeis = Computador.imprimir(papeis);
  if (!papeis.length) return;
  // Vários papéis (ex.: uma comanda por setor): cada um sai numa folha.
  document.getElementById('impressao').innerHTML = papeis.map(x => `<div class="comanda ${db.config.comandaFonteGrande ? 'fonte-grande' : ''}">${x.html}</div>`).join('');
  window.print();
}
// Fechamento (ou parcial) do caixa no mesmo papel de 72 mm da comanda.
function caixaHTML(cx) {
  const L = (a, b = '') => `<div class="l"><span>${a}</span><span>${b}</span></div>`;
  const fechado = !!cx.fechadoEm;
  const linhas = fechado ? Object.keys(cx.esperado || {}).map(k => ({ forma: k, esperado: cx.esperado[k] })) : esperadoCaixa(cx);
  return `<div class="c"><b>${esc(nomeLoja().toUpperCase())}</b><br>${fechado ? 'FECHAMENTO DE CAIXA' : 'CAIXA PARCIAL'}</div><hr>` +
    L('Aberto', `${dataCurta(cx.data)} ${horaDe(cx.abertoEm)}`) + L('Por', esc(cx.responsavel)) +
    (fechado ? L('Fechado', `${dataCurta(isoDe(new Date(cx.fechadoEm)))} ${horaDe(cx.fechadoEm)}`) + L('Por', esc(cx.responsavelFechamento || '')) : L('Impresso', horaDe(new Date().toISOString()))) + '<hr>' +
    L('Troco inicial', brl(cx.trocoInicial)) + L('Reforços', brl(somaMov(cx, 'Reforço'))) + L('Sangrias', '- ' + brl(somaMov(cx, 'Sangria'))) +
    L('Vendido', brl(fechado ? cx.vendido : soma(vendasDoCaixa(cx), v => v.valor))) + '<hr>' +
    linhas.map(l => fechado
      ? `<b>${esc(l.forma)}</b>` + L('&nbsp;Esperado', brl(l.esperado)) + L('&nbsp;Contado', brl((cx.contado || {})[l.forma])) + L('&nbsp;Diferença', brl(diferencaForma(cx, l.forma)))
      : L(esc(l.forma), db.config.fechamentoCego ? '•••' : brl(l.esperado))).join('') +
    (fechado ? `<hr><div class="l grande"><span>RESULTADO</span><span>${brl(diferencaCaixa(cx))}</span></div>` : '') +
    (cx.obs ? `<hr><b>OBS:</b> ${esc(cx.obs)}` : '') + '<hr><br><br>______________________<br>Assinatura';
}
// Janela com conteúdo próprio (sangria, fechamento...). "acao" devolve um texto de erro ou nada.
function janelaPersonalizada(titulo, corpoHTML, textoOk, acao) {
  janela.classList.remove('confirmacao');
  document.getElementById('aviso').className = 'aviso';
  document.getElementById('janelaTitulo').textContent = titulo;
  document.getElementById('janelaCorpo').innerHTML = corpoHTML;
  document.getElementById('janelaErro').textContent = '';
  document.getElementById('janelaOk').textContent = textoOk;
  aoConfirmarJanela = acao;
  janela.showModal();
  const primeiro = janela.querySelector('.janela-corpo input, .janela-corpo textarea');
  if (primeiro) primeiro.focus();
}
/* ---------- Busca rápida (Ctrl + K): vai para qualquer tela, cliente, pedido ou prato ---------- */
const TELAS_EXTRAS = [['novoPedido', 'Novo pedido', 'Pedidos e entregas'], ['configuracoes', 'Configurações', 'Geral'], ['categorias', 'Categorias do cardápio', 'Cozinha'], ['complementos', 'Complementos', 'Cozinha'], ['caixa', 'Abrir ou fechar o caixa', 'Financeiro']];
function resultadosPaleta(q) {
  const t = semAcento(q.trim()), dig = q.replace(/\D/g, '');
  const telas = [];
  let grupo = '';
  MENU.forEach(m => { if (m.length === 1) grupo = m[0]; else telas.push([m[0], m[1], grupo]); });
  const res = [...telas, ...TELAS_EXTRAS].filter(([, nome, g]) => !t || semAcento(nome + ' ' + g).includes(t)).map(([p, nome, g]) => ({ rot: nome, sub: g, pagina: p, icone: '📄' }));
  if (!t) return res.slice(0, 12);
  db.clientes.filter(c => semAcento(c.nome).includes(t) || (dig.length >= 4 && String(c.telefone || '').replace(/\D/g, '').includes(dig))).slice(0, 6)
    .forEach(c => res.push({ rot: c.nome, sub: 'Cliente · ' + (c.telefone || segmentoCliente(c)), pagina: 'clientes', tipo: 'clientes', id: c.id, icone: '👤' }));
  db.pedidos.filter(p => (/^[a-z]?\d+$/i.test(q.trim()) && numeroDe(p) === q.trim().toUpperCase()) || semAcento(nomeDoPedido(p)).includes(t))
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 6)
    .forEach(p => res.push({ rot: `Pedido nº ${numeroDe(p)} · ${nomeDoPedido(p)}`, sub: `${dataBR(p.data)} · ${p.status} · ${brl(p.total)}`, pagina: 'pedidos', tipo: 'pedidos', id: p.id, icone: '🧾' }));
  db.cardapio.filter(p => semAcento(p.nome).includes(t)).slice(0, 5)
    .forEach(p => res.push({ rot: p.nome, sub: `Cardápio · ${p.categoria}`, pagina: 'cardapio', busca: p.nome, icone: '🍽' }));
  return res.slice(0, 20);
}
function desenharPaleta() {
  const el = document.getElementById('paletaLista'); if (!el) return;
  const r = resultadosPaleta(document.getElementById('paleta').value);
  el.innerHTML = r.map((x, i) => `<button class="paleta-item ${i === 0 ? 'ativo' : ''}" data-acao="paletaIr" data-pagina="${x.pagina}" data-tipo="${x.tipo || ''}" data-id="${x.id || ''}" data-busca="${esc(x.busca || '')}"><span>${x.icone}</span><b>${esc(x.rot)}</b><small>${esc(x.sub)}</small></button>`).join('') || '<p class="vazio">Nada encontrado.</p>';
}
function abrirPaleta() {
  janelaPersonalizada('Ir para...', `<div class="campo largo"><input id="paleta" type="search" placeholder="Tela, cliente, telefone, nº do pedido ou prato" autocomplete="off" aria-label="Buscar em todo o sistema"></div><div id="paletaLista" class="paleta-lista largo"></div>`, 'Abrir', () => {
    const b = document.querySelector('#paletaLista .paleta-item.ativo') || document.querySelector('#paletaLista .paleta-item');
    if (!b) return 'Nada encontrado.';
    setTimeout(() => ACOES.paletaIr(b), 0); return null;
  });
  desenharPaleta();
}
const valorCampo = id => { const el = document.getElementById(id); return el && el.value !== '' ? arred(Number(el.value)) : NaN; };
function botoesPedidoHTML(p) {
  const prox = proximaEtapa(p), ant = etapaAnterior(p);
  const larg = 'style="width:100%;justify-content:center;margin-top:8px"';
  return `<div class="acoes-pedido">
    ${p.status === 'Finalizado' ? `<p class="nota" style="margin:0">✓ Lançado no <button class="link" style="color:inherit;text-decoration:underline" data-acao="ir" data-pagina="faturamento">Faturamento</button> (${(p.vendaIds || []).filter(id => buscarPor('vendas', id)).length} lançamento(s)). Cartão e repasses aparecem em A receber.</p>` : ''}
    ${prox ? `<button class="btn-pri" data-acao="avancarPedido" data-id="${p.id}">${rotuloAvancar(prox)} →</button>` : ''}
    ${p.status === 'Cancelado' ? `<button class="btn-sec" ${larg} data-acao="voltarPedido" data-id="${p.id}">Reabrir pedido</button>` : ant ? `<button class="btn-sec" ${larg} data-acao="voltarPedido" data-id="${p.id}">← Voltar para "${ant}"</button>` : ''}
    ${pedidoAberto(p) ? `<button class="btn-sec" ${larg} data-acao="editarPedido" data-id="${p.id}">Editar itens e pagamento</button>` : ''}
    <div class="grade-2" style="margin-top:8px">
      <button class="btn-sec" style="justify-content:center" data-acao="imprimirPedido" data-via="cozinha" data-id="${p.id}" title="Comanda de preparo${setoresDoPedido(p).length > 1 && db.config.imprimirPorSetor ? ': uma por setor' : ''}">🖨 ${setoresDoPedido(p).length === 1 ? esc(setoresDoPedido(p)[0]) : 'Preparo'}</button>
      <button class="btn-sec" style="justify-content:center" data-acao="imprimirPedido" data-via="conta" data-id="${p.id}">🖨 ${p.tipo === 'Delivery' ? 'Entregador' : 'Cliente'}</button>
    </div>
    ${setoresDoPedido(p).length > 1 && db.config.imprimirPorSetor ? `<div class="setores-impressao">Só um setor: ${setoresDoPedido(p).map(st => `<button class="link" data-acao="imprimirPedido" data-via="cozinha" data-setor="${esc(st)}" data-id="${p.id}">${esc(st)}</button>`).join(' · ')}</div>` : ''}
    ${podeCancelar(p) ? `<button class="btn-sec" ${larg} style="width:100%;justify-content:center;margin-top:8px;color:var(--vermelho)" data-acao="cancelarPedido" data-id="${p.id}">✕ Cancelar pedido</button>` : ''}
  </div>`;
}
// Muda a situação do pedido e anota o horário.
function mudarEtapa(p, nova) {
  const voltando = p.status === 'Cancelado' || STATUS_PEDIDO.indexOf(nova) < STATUS_PEDIDO.indexOf(p.status);
  if (p.status === 'Finalizado') desfazerFinalizacao(p);
  if (voltando) { delete p.horarios[p.status]; if (p.status === 'Cancelado') { p.motivoCancelamento = ''; p.detalheCancelamento = ''; } } // apaga o horário da etapa desfeita
  else p.horarios[nova] = new Date().toISOString();
  p.status = nova;
  if (ehMesa(p)) Mesas.marcar(p, 'situacao');
  if (nova === 'Finalizado') finalizarPedido(p);
}
// Pedido finalizado vira lançamento no Faturamento (um por forma de pagamento).
// Crédito, débito e repasses geram o pagamento a receber pela regra que já existia.
const canalDoPedido = p => ({ Balcão: 'Balcão', Delivery: 'Delivery próprio', iFood: 'iFood', '99Food': '99Food' }[p.tipo] || 'Salão');
function finalizarPedido(p) {
  desfazerFinalizacao(p); // nunca lança duas vezes
  if (ehMesa(p)) p.data = hoje(); // a conta aberta antes da meia-noite é uma venda do dia em que foi paga
  p.cashbackGanho = cashbackDoPedido(p);
  p.cashbackVence = p.cashbackGanho && Number(db.config.cashbackValidade) > 0 ? somaDias(hoje(), Number(db.config.cashbackValidade)) : '';
  p.caixaId = (caixaAberto() || {}).id || '';
  p.vendaIds = vendasDoPedido(p).map(v => { db.vendas.push(v); sincronizarRecebivel(v); return v.id; });
}
// As vendas de um pedido finalizado saem só do que está gravado nele. O id também vem do pedido: se dois aparelhos
// sem internet finalizarem o mesmo pedido, sai uma venda só.
const vendasDoPedido = p => (p.pagamentos || []).filter(x => Number(x.valor) > 0).map((x, i) => ({ id: `v-${p.id}-${i + 1}`, criadoEm: p.horarios.Finalizado || new Date().toISOString(), data: p.data > hoje() ? hoje() : p.data,
  valor: arred(Number(x.valor)), canal: canalDoPedido(p), forma: x.forma, obs: `Pedido nº ${numeroDe(p)} · ${nomeDoPedido(p)}`, pedidoId: p.id, caixaId: p.caixaId || '' }));
// O pedido ganhou outra situação ao juntar o que dois aparelhos fizeram: as vendas passam a ser as da situação que valeu.
function acertarVendas(p) {
  const certas = p.status === 'Finalizado' ? vendasDoPedido(p) : [], ids = certas.map(v => v.id);
  db.vendas.filter(v => v.pedidoId === p.id && !ids.includes(v.id)).forEach(v => { ENT.vendas.aoExcluir(v); db.vendas = db.vendas.filter(x => x !== v); });
  certas.forEach(v => {
    const atual = buscarPor('vendas', v.id);
    if (atual) Object.assign(atual, v); else db.vendas.push(v);
    sincronizarRecebivel(v);
  });
}
function desfazerFinalizacao(p) {
  (p.vendaIds || []).forEach(id => {
    const v = buscarPor('vendas', id);
    if (v) { ENT.vendas.aoExcluir(v); db.vendas = db.vendas.filter(x => x !== v); }
  });
  p.vendaIds = [];
  p.cashbackGanho = 0; p.cashbackVence = '';
}
// Janela simples que pede um texto (ex.: motivo do cancelamento).
function pedirTexto(titulo, rotulo, textoOk, acao) {
  janela.classList.remove('confirmacao');
  document.getElementById('janelaTitulo').textContent = titulo;
  document.getElementById('janelaCorpo').innerHTML = `<div class="campo largo"><label for="textoJanela">${rotulo} <span class="obrig">*</span></label><textarea id="textoJanela" rows="3"></textarea></div>`;
  document.getElementById('janelaErro').textContent = '';
  document.getElementById('janelaOk').textContent = textoOk;
  aoConfirmarJanela = () => {
    const t = document.getElementById('textoJanela').value.trim();
    if (!t) return 'Escreva o motivo.';
    acao(t); return null;
  };
  janela.showModal();
  document.getElementById('textoJanela').focus();
}
/* ---------- Montador do item (tamanho, sabores, complementos, combo) ---------- */
let montador = null; // { p, tam, sabores: [ids], ops: { grupoId: [nomes] }, etapas: { i: [ids] }, qtd, obs }
function abrirMontador(p) {
  const tam = tamanhosDe(p).length ? tamanhosDe(p)[0].nome : ''; // já começa no primeiro tamanho
  montador = { p, tam, sabores: [p.id], ops: {}, etapas: {}, qtd: 1, obs: '' };
  janelaPersonalizada(p.nome, montadorHTML(), 'Colocar no pedido', confirmarMontador);
}
function precoMontado(m) {
  const p = m.p;
  let base = Number(p.preco) || 0;
  if (tamanhosDe(p).length) {
    const precos = m.sabores.map(id => tamanhoDe(buscarPor('cardapio', id) || {}, m.tam)).filter(Boolean).map(t => Number(t.preco));
    if (!precos.length) base = 0;
    else base = p.regraSabores === 'maior' ? Math.max(...precos) : soma(precos, x => x) / precos.length;
  }
  const extras = soma(gruposDe(p), g => soma((m.ops[g.id] || []).map(nome => (g.opcoes || []).find(o => o.nome === nome)).filter(Boolean), o => o.preco));
  return arred(base + extras);
}
function montadorHTML() {
  const m = montador, p = m.p, tams = tamanhosDe(p), tamSel = tamanhoDe(p, m.tam);
  const escolha = (tipo, nome, valor, marcado, texto, extra = '') => `<label class="opcao-montador"><input type="${tipo}" name="${nome}" value="${esc(valor)}" ${marcado ? 'checked' : ''}> <span>${texto}</span>${extra}</label>`;
  const partes = [];
  const leg = (titulo, regra) => `<legend>${titulo}</legend><p class="regra">${regra}</p>`;
  if (p.descricao) partes.push(`<p class="ajuda largo" style="margin:0">${esc(p.descricao)}</p>`);
  if (tams.length) partes.push(`<fieldset class="grupo-montador">${leg('Tamanho', 'escolha 1 · obrigatório')}${tams.map(t => escolha('radio', 'mtTam', t.nome, m.tam === t.nome, esc(t.nome) + (t.sabores > 1 ? ` <small>até ${t.sabores} sabores</small>` : ''), `<b>${brl(t.preco)}</b>`)).join('')}</fieldset>`);
  if (tamSel && tamSel.sabores > 1) {
    partes.push(`<fieldset class="grupo-montador">${leg('Sabores', `até ${tamSel.sabores} · preço ${p.regraSabores === 'maior' ? 'do sabor mais caro' : 'pela média dos sabores'}`)}${saboresPossiveis(p, m.tam).map(x => escolha('checkbox', 'mtSab', x.id, m.sabores.includes(x.id), esc(x.nome), `<b>${brl(tamanhoDe(x, m.tam).preco)}</b>`)).join('')}</fieldset>`);
  }
  if (ehCombo(p)) (p.etapas || []).forEach((e, i) => {
    const unico = Number(e.min) === 1 && Number(e.max) === 1;
    partes.push(`<fieldset class="grupo-montador">${leg(esc(e.nome), regraTexto(e))}${opcoesDaEtapa(e).map(x => escolha(unico ? 'radio' : 'checkbox', 'mtEt-' + i, x.id, (m.etapas[i] || []).includes(x.id), esc(x.nome))).join('') || '<p class="vazio">Nenhum item disponível nessa categoria.</p>'}</fieldset>`);
  });
  gruposDe(p).forEach(g => {
    const unico = Number(g.min) === 1 && Number(g.max) === 1;
    partes.push(`<fieldset class="grupo-montador">${leg(esc(g.nome), regraTexto(g))}${(g.opcoes || []).map(o => escolha(unico ? 'radio' : 'checkbox', 'mtG-' + g.id, o.nome, (m.ops[g.id] || []).includes(o.nome), esc(o.nome), Number(o.preco) ? `<b>+ ${brl(o.preco)}</b>` : '')).join('')}</fieldset>`);
  });
  partes.push(`<div class="campo largo"><label for="mtObs">Observação</label><input id="mtObs" type="text" value="${esc(m.obs)}" placeholder="Ex.: sem cebola, bem passada"></div>
    <div class="largo rodape-montador"><div class="campo"><label for="mtQtd">Quantidade</label><input id="mtQtd" type="number" min="1" step="1" value="${m.qtd}"></div>
    <div class="preco-montador">Preço do item: <b id="mtPreco">${brl(precoMontado(m) * Math.max(1, Number(m.qtd) || 1))}</b></div></div>`);
  return partes.join('');
}
// Lê o que está marcado na janela para dentro do "montador".
function lerMontador() {
  const m = montador, corpo = document.getElementById('janelaCorpo');
  const marcados = nome => [...corpo.querySelectorAll(`input[name="${nome}"]:checked`)].map(i => i.value);
  m.tam = marcados('mtTam')[0] || m.tam;
  if (corpo.querySelector('input[name="mtSab"]')) m.sabores = marcados('mtSab');
  gruposDe(m.p).forEach(g => { m.ops[g.id] = marcados('mtG-' + g.id); });
  (m.p.etapas || []).forEach((e, i) => { m.etapas[i] = marcados('mtEt-' + i); });
  m.qtd = Number(document.getElementById('mtQtd').value);
  m.obs = document.getElementById('mtObs').value;
}
function aoMudarMontador(el) {
  if (!montador || !document.getElementById('janelaCorpo').contains(el)) return false;
  // Limite de escolhas: com máximo 1 a nova escolha troca a anterior; acima do máximo, não deixa marcar.
  if (el.type === 'checkbox' && el.checked) {
    const g = el.name.startsWith('mtG-') ? buscarPor('grupos', el.name.slice(4)) : null;
    const max = el.name === 'mtSab' ? (tamanhoDe(montador.p, montador.tam) || {}).sabores : g ? Number(g.max) : el.name.startsWith('mtEt-') ? Number((montador.p.etapas[Number(el.name.slice(5))] || {}).max) : 0;
    const marcados = [...document.querySelectorAll(`#janelaCorpo input[name="${el.name}"]:checked`)];
    if (max === 1) marcados.filter(x => x !== el).forEach(x => { x.checked = false; });
    else if (max && marcados.length > max) { el.checked = false; avisar(`Escolha no máximo ${max}.`, true); }
  }
  lerMontador();
  if (el.name === 'mtTam') {
    // Mudou o tamanho: os sabores escolhidos que não existem nesse tamanho saem.
    const tam = tamanhoDe(montador.p, montador.tam);
    montador.sabores = montador.sabores.filter(id => tamanhoDe(buscarPor('cardapio', id) || {}, montador.tam)).slice(0, tam ? tam.sabores : 1);
    // Tamanho de 1 sabor: volta para o sabor do prato clicado (é o que aparece no nome e no preço).
    if (!montador.sabores.length || (tam && tam.sabores === 1)) montador.sabores = [montador.p.id];
    document.getElementById('janelaCorpo').innerHTML = montadorHTML();
  } else document.getElementById('mtPreco').textContent = brl(precoMontado(montador) * Math.max(1, montador.qtd || 1));
  return true;
}
function confirmarMontador() {
  lerMontador();
  const { erro, item } = itemMontado(montador);
  if (erro) return erro;
  rasc().itens.push(item);
  montador = null;
  renderizar();
  avisar(`${item.nome} no pedido.`);
  return null;
}
// Prato sem escolhas: soma ao que já está no pedido ou entra como item novo. Devolve a linha do pedido.
function colocarSimples(r, p, qtd, obs = '') {
  const igual = !obs && r.itens.find(i => i.pratoId === p.id && !i.obs && !detalheItemLinhas(i).length && !i.tamanho);
  if (igual) { igual.qtd += qtd; return igual; }
  const item = { pratoId: p.id, nome: p.nome, preco: Number(p.preco), qtd, obs, setor: setorCat(p.categoria) }; // guarda uma cópia do nome e do preço
  r.itens.push(item);
  return item;
}
// Confere as escolhas e monta o item do pedido. Devolve { erro } ou { item }. Também usado pelo Caixa rápido.
function itemMontado(m) {
  const erro = erroDoMontador(m);
  if (erro) return { erro };
  const p = m.p, tam = tamanhoDe(p, m.tam);
  const sabores = m.sabores.map(id => buscarPor('cardapio', id)).filter(Boolean);
  const variosSabores = tam && sabores.length > 1;
  const item = {
    pratoId: tam && sabores.length === 1 ? sabores[0].id : p.id, qtd: m.qtd, obs: m.obs.trim(), preco: precoMontado(m), setor: setorCat(p.categoria),
    nome: variosSabores ? `${p.categoria}: ${tam.nome} ${sabores.length} sabores` : (sabores[0] && tam ? sabores[0].nome : p.nome) + (tam ? ` · ${tam.nome}` : ''),
    tamanho: tam ? tam.nome : '',
    sabores: variosSabores ? sabores.map(x => x.nome) : [],
    opcoes: gruposDe(p).flatMap(g => (m.ops[g.id] || []).map(nome => { const o = g.opcoes.find(x => x.nome === nome); return { grupo: g.nome, nome, preco: Number(o && o.preco) || 0 }; })),
    combo: ehCombo(p) ? (p.etapas || []).flatMap((e, i) => (m.etapas[i] || []).map(id => ({ etapa: e.nome, nome: (buscarPor('cardapio', id) || {}).nome || '', pratoId: id }))) : []
  };
  return { item };
}
function erroDoMontador(m) {
  const p = m.p, tam = tamanhoDe(p, m.tam);
  if (tamanhosDe(p).length && !tam) return 'Escolha o tamanho.';
  if (tam && tam.sabores > 1) {
    if (!m.sabores.length) return 'Escolha pelo menos um sabor.';
    if (m.sabores.length > tam.sabores) return `O tamanho ${tam.nome} aceita até ${tam.sabores} sabores.`;
  }
  for (const g of gruposDe(p)) {
    const n = (m.ops[g.id] || []).length;
    if (n < Number(g.min)) return `Em "${g.nome}", escolha ${Number(g.min) === 1 ? 'uma opção' : 'pelo menos ' + g.min + ' opções'}.`;
    if (n > Number(g.max)) return `Em "${g.nome}", escolha no máximo ${g.max}.`;
  }
  if (ehCombo(p)) for (const [i, e] of (p.etapas || []).entries()) {
    const n = (m.etapas[i] || []).length;
    if (n < Number(e.min)) return `Em "${e.nome}", escolha ${Number(e.min) === 1 ? 'um item' : 'pelo menos ' + e.min + ' itens'}.`;
    if (n > Number(e.max)) return `Em "${e.nome}", escolha no máximo ${e.max}.`;
  }
  if (!Number.isInteger(m.qtd) || m.qtd < 1 || m.qtd > 999) return 'A quantidade deve ser um número inteiro de 1 a 999.';
  return '';
}

const abasTipoPedido = r => [...TIPOS_NOVO_PEDIDO, ...(Mesas.usa() ? ['Mesa'] : [])].map(t => `<button class="${r.tipo === t ? 'ativo' : ''}" data-acao="tipoPedido" data-valor="${t}">${t}</button>`).join('');
// O "carrinho" do Novo pedido, no painel da direita.
function carrinhoHTML(r) {
  if (ehMesa(r)) return Mesas.carrinho(r);
  calcularTotais(r);
  // Na edição, a forma já usada continua na lista mesmo se foi desativada depois.
  const formas = [...new Set([...formasDoTipo(r.tipo), ...(r.editandoId ? [r.forma, r.forma2].filter(Boolean) : [])])];
  const campo = (rotulo, html, cls = '') => `<div class="campo ${cls}"><label>${rotulo}</label>${html}</div>`;
  const inp = (k, tipo = 'text', extra = '') => `<input type="${tipo}" data-rasc="${k}" value="${tipo === 'number' && !Number(r[k]) ? '' : esc(r[k] ?? '')}" ${extra.includes('placeholder') ? '' : `placeholder="${tipo === 'number' ? '0,00' : ''}"`} ${tipo === 'number' ? 'min="0" step="0.01" inputmode="decimal"' : ''} ${extra}>`;
  return `
    <div class="detalhes-topo"><h2>${r.editandoId ? 'Editando' : 'Pedido'}</h2>${r.itens.length || r.editandoId ? `<button class="link" data-acao="limparPedido">${r.editandoId ? 'descartar edição' : 'limpar'}</button>` : ''}</div>
    ${r.editandoId ? '' : `<div class="abas abas-tipo">${abasTipoPedido(r)}</div>`}
    <div class="carrinho">
      ${canaisCarrinhoHTML(r)}
      ${clienteDoCarrinhoHTML(r, campo, inp)}
      <h3>Itens</h3>
      <div class="lista-mini">${r.itens.map((i, n) => `
        <div class="item-carrinho">
          <div class="linha1"><b>${esc(i.nome)}${detalheItemHTML(i)}</b><span class="val">${brl(i.preco * i.qtd)}</span></div>
          <div class="linha2">
            <span class="qtd"><button class="btn-bola verde" data-acao="qtdItem" data-i="${n}" data-valor="-1" aria-label="Diminuir">−</button><span>${num(i.qtd)}</span><button class="btn-bola" data-acao="qtdItem" data-i="${n}" data-valor="1" aria-label="Aumentar">+</button></span>
            <input type="text" placeholder="Observação (ex.: sem cebola)" data-rasc-item="obs" data-i="${n}" value="${esc(i.obs)}" aria-label="Observação do item">
          </div>
        </div>`).join('') || '<p class="vazio" style="padding:14px">Clique nos pratos ao lado para adicionar.</p>'}</div>
      <h3>Pagamento</h3>
      <div class="grade-2">
        ${campo('Desconto (R$)', inp('desconto', 'number'))}
        ${campo('Acréscimo (R$)', inp('acrescimo', 'number'))}
        ${campo('Motivo do desconto ou acréscimo', inp('motivoAjuste', 'text', 'placeholder="Obrigatório se houver desconto ou acréscimo"'), 'largo')}
        ${campo(r.forma2 ? 'Forma 1' : 'Forma de pagamento', `<select data-rasc="forma">${formas.map(x => `<option ${x === r.forma ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`)}
        ${db.config.caixinhaAtiva || Number(r.caixinha) ? campo('Caixinha / gorjeta (R$)', inp('caixinha', 'number')) : ''}
        ${acrescimoDaForma(r.forma) || acrescimoDaForma(r.forma2) ? `<p class="ajuda largo" style="margin:0">${r.forma2 ? `Com o pagamento dividido, o acréscimo de ${esc(acrescimoDaForma(r.forma) ? r.forma : r.forma2)} não é cobrado.` : `${esc(r.forma)} tem acréscimo de ${num(acrescimoDaForma(r.forma))}% para o cliente.`}</p>` : ''}
        ${ehDinheiro(r.forma) || ehDinheiro(r.forma2) ? campo('Troco para (R$)', inp('trocoPara', 'number', 'placeholder="Ex.: 100"')) : ''}
        ${r.forma2 ? campo('Forma 2', `<select data-rasc="forma2">${['', ...formas].map(x => `<option value="${esc(x)}" ${x === r.forma2 ? 'selected' : ''}>${esc(x || '(não dividir)')}</option>`).join('')}</select>`) + campo('Valor na forma 2 (R$)', inp('valor2', 'number')) : ''}
        ${r.cupomCodigo ? `<div class="cupom-aplicado largo">🎟 Cupom <b>${esc(r.cupomCodigo)}</b> · − ${brl(r.descontoCupom)} <button class="link" data-acao="removerCupom">remover</button></div>`
          : (db.cupons || []).some(c => c.ativo) ? campo('Cupom de desconto', `<div class="linha-cupom"><input type="text" id="cupomEntrada" placeholder="Código" autocomplete="off" style="text-transform:uppercase"><button class="btn-sec" data-acao="aplicarCupom">Aplicar</button></div>`, 'largo') : ''}
        ${cashbackCarrinhoHTML(r)}
        ${formas.length > 1 && !r.forma2 ? `<button class="link-novo largo" data-acao="dividirPagamento">+ Dividir em duas formas de pagamento</button>` : ''}
        ${db.config.aceitarAgendamento || r.agendadoPara ? campo('Agendar para (opcional)', `<input type="datetime-local" data-rasc="agendadoPara" value="${esc(r.agendadoPara || '')}">`, 'largo') : ''}
        ${campo('Observação do pedido', `<textarea data-rasc="obs" rows="2" placeholder="Ex.: entregar no portão de trás">${esc(r.obs)}</textarea>`, 'largo')}
      </div>
      <div class="resumo-linhas" id="carrinhoTotais">${totaisCarrinhoHTML(r)}</div>
      ${r.editandoId ? '' : `<label class="check-linha"><input type="checkbox" data-config-check="imprimirAoConfirmar" ${db.config.imprimirAoConfirmar ? 'checked' : ''}> Imprimir a comanda de preparo ao confirmar</label>`}
      <button class="btn-pri" data-acao="confirmarPedido">${r.editandoId ? 'Salvar alterações' : 'Confirmar pedido'}</button>
    </div>`;
}
// Canal em botões: só os atendidos pela equipe, com um já marcado. Os pedidos de aplicativo ficam recolhidos,
// para o dia em que a integração estiver fora do ar (ou enquanto ela não existe).
function canaisCarrinhoHTML(r) {
  const botao = (tipo, canal, texto) => `<button type="button" class="${r.tipo === tipo && (ehApp(tipo) || r.canal === canal) ? 'ativo' : ''}" data-acao="canalPedido" data-tipo="${esc(tipo)}" data-canal="${esc(canal)}">${esc(texto)}</button>`;
  const original = r.editandoId && (buscarPor('pedidos', r.editandoId) || {}).canal;
  const manuais = canaisManuais(r.tipo), tipoDoCanal = r.editandoId ? r.tipo : 'Delivery';
  const apps = [...(r.editandoId ? [] : ['iFood', '99Food'].map(t => [t, t])), ...db.canais.filter(c => c.ativo && canalAutomatico(c) && (r.editandoId ? (c.usos || []).includes(r.tipo) : (c.usos || []).some(u => USOS_CANAL.includes(u)))).map(c => [r.editandoId || !c.usos.includes('Delivery') ? r.editandoId ? r.tipo : c.usos[0] : 'Delivery', c.nome])];
  // Editando um pedido de um canal que foi desativado: ele continua na lista.
  if (original && !ehApp(original) && !manuais.includes(original) && !apps.some(a => a[1] === original)) manuais.push(original);
  const noApp = ehApp(r.tipo) || !manuais.includes(r.canal);
  if (r.editandoId && ehApp(r.tipo)) return '';
  return (ehApp(r.tipo) ? '' : `<div class="campo"><label>Pedido por</label><div class="canais-botoes">${manuais.map(x => botao(r.tipo, x, rotuloCanal(x))).join('')}</div></div>`) +
    `<details class="apps-na-mao" ${noApp ? 'open' : ''}><summary>Lançar pedido de aplicativo à mão</summary><div class="canais-botoes">${apps.map(([t, c]) => botao(t, c, c)).join('')}</div></details>`;
}
function cashbackCarrinhoHTML(r) {
  if (!r.clienteId || (!db.config.cashbackAtivo && !r.usarCashback)) return '';
  const s = saldoCashback(r.clienteId, r.editandoId);
  if (!(s.saldo > 0) && !r.usarCashback) return '';
  return `<label class="check-linha largo"><input type="checkbox" data-rasc="usarCashback" ${r.usarCashback ? 'checked' : ''}> 🪙 Usar cashback (saldo ${brl(s.saldo)}${s.vence ? `, ${brl(s.valorVence)} vence em ${dataBR(s.vence)}` : ''})</label>`;
}
function clienteDoCarrinhoHTML(r, campo, inp) {
  const c = r.clienteId && buscarPor('clientes', r.clienteId);
  let html = r.tipo === 'Balcão' || ehMesa(r) ? '<h3>Cliente <small style="font-weight:400">(opcional: escolha um cadastrado para histórico e cashback)</small></h3>' : '<h3>Cliente</h3>';
  if (c) {
    const n = db.pedidos.filter(p => p.clienteId === c.id && p.status !== 'Cancelado').length;
    html += `<div class="cliente-escolhido"><div><b>${esc(c.nome)}</b>${esc(c.telefone || 'sem telefone')} · ${n ? n + ' pedido(s) antes' : 'primeiro pedido'}${c.preferencias ? `<br><small>⚠ ${esc(c.preferencias)}</small>` : ''}</div><button class="link" data-acao="trocarCliente">trocar</button></div>`;
  } else {
    html += `<div class="campo"><label for="buscaClienteRasc">Telefone ou nome do cliente</label><input id="buscaClienteRasc" type="search" autocomplete="off" value="${esc(r.buscaCliente || '')}" placeholder="Digite e escolha na lista"></div>
      <div class="busca-cliente" id="resultadosCliente">${resultadosClienteHTML(r.buscaCliente || '')}</div>`;
    if (r.tipo === 'Balcão') html += `<div class="grade-2" style="margin-top:8px">${campo('Ou só o nome para chamar', inp('nomeAvulso', 'text', 'placeholder="Ex.: Marcela"'))}${campo('Telefone (opcional)', inp('telefoneAvulso', 'tel'))}</div>`;
    else if (r.tipo !== 'Delivery') html += `<div class="grade-2" style="margin-top:8px">${campo('Ou só o nome do cliente', inp('nomeAvulso', 'text', 'placeholder="Nome que veio no app"'), 'largo')}</div>`;
  }
  if (r.tipo === 'Delivery') {
    const e = r.endereco;
    const ie = (k, rot, cls = '', extra = '') => campo(rot, `<input type="text" data-rasc-end="${k}" value="${esc(e[k] || '')}" ${extra}>`, cls);
    const salvos = enderecosDoCliente(c);
    const atual = salvos.findIndex(x => chaveEnd(x) === chaveEnd(e));
    html += `<h3>Entrega</h3><div class="grade-2">
      ${salvos.length > 1 ? campo('Endereço salvo', `<select id="endSalvo">${salvos.map((x, i) => `<option value="${i}" ${i === atual ? 'selected' : ''}>${esc((x.apelido ? x.apelido + ': ' : '') + enderecoTexto(x))}</option>`).join('')}${atual < 0 ? '<option value="" selected>Outro (digitado abaixo)</option>' : ''}</select>`, 'largo') : ''}
      ${ie('rua', 'Rua', 'largo')}
      ${ie('numeroCasa', 'Número')}${ie('complemento', 'Complemento')}
      ${campo('Bairro', `<select data-rasc-end="bairroId">${opcoesBairro(e).map(([v, t]) => `<option value="${esc(v)}" ${v === e.bairroId ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`, 'largo')}
      ${ie('referencia', 'Ponto de referência', 'largo')}
      ${porDistancia() ? campo('Distância (km)', inp('distanciaKm', 'number', 'placeholder="Ex.: 2,5"')) : ''}
      ${(() => { const t = taxaBase(r); const info = !t ? '' : t.fora ? ' <small style="color:var(--vermelho)">· fora da área</small>' : ` <small>· ${t.rotulo === 'bairro' ? 'bairro' : t.rotulo}: ${brl(t.taxa)}${freteGratisPara(r.subtotal) && !r.taxaManual ? ' · frete grátis' : ''}</small>`; return campo(`Taxa de entrega (R$)${info}`, inp('taxaEntrega', 'number')); })()}
      ${Number(db.config.pedidoMinimoDelivery) > r.subtotal ? `<p class="ajuda largo" style="margin:0">Pedido mínimo para entrega: ${brl(db.config.pedidoMinimoDelivery)} em itens.</p>` : ''}
    </div>`;
  }
  return html;
}
// Lista de clientes encontrados pelo telefone ou nome digitado.
function resultadosClienteHTML(termo) {
  const t = semAcento(termo).trim(), dig = termo.replace(/\D/g, '');
  const novo = `<button class="link-novo" data-acao="cadastrarClienteRasc">+ Cadastrar cliente novo${t ? ` (“${esc(termo.trim())}”)` : ''}</button>`;
  if (t.length < 2) return novo;
  const achados = db.clientes.filter(c => (dig.length >= 4 && String(c.telefone || '').replace(/\D/g, '').includes(dig)) || semAcento(c.nome).includes(t)).slice(0, 6);
  return achados.map(c => `<button class="opcao-cliente" data-acao="escolherCliente" data-id="${c.id}"><span><b>${esc(c.nome)}</b><br><small>${esc(c.telefone || 'sem telefone')}</small></span><small>${esc(nomeBairro(c.bairroId))}</small></button>`).join('') +
    (achados.length ? '' : '<small style="color:var(--tinta-3)">Nenhum cliente encontrado.</small>') + novo;
}
// Coloca a taxa e o valor do entregador do bairro escolhido.
function aplicarBairro(r) {
  r.taxaManual = false;
  if (!taxaBase(r)) r.taxaEntrega = 0;
  calcularTotais(r);
}
function escolherClienteRasc(r, c) {
  r.clienteId = c.id; r.buscaCliente = ''; r.nomeAvulso = '';
  if (!r.canalEscolhido && !ehApp(r.tipo)) r.canal = canalSugerido(r.tipo, c.id);
  if (r.tipo === 'Delivery') {
    // Sempre troca o endereço pelo do cliente escolhido (vazio se ele não tiver), para não herdar o do anterior.
    r.endereco = { rua: c.rua || '', numeroCasa: c.numeroCasa || '', complemento: c.complemento || '', referencia: c.referencia || '', bairroId: c.bairroId || '' };
    aplicarBairro(r);
  }
}
function totaisCarrinhoHTML(r) {
  calcularTotais(r);
  const l = (a, b, cls = '') => `<div class="${cls}"><span>${a}</span><span>${b}</span></div>`;
  const dinheiro = ehDinheiro(r.forma) ? r.total - (r.forma2 ? Number(r.valor2) || 0 : 0) : ehDinheiro(r.forma2) ? Number(r.valor2) || 0 : 0;
  return l(`Itens (${num(qtdItens(r))})`, brl(r.subtotal)) +
    (Number(r.taxaEntrega) ? l('Taxa de entrega', brl(r.taxaEntrega)) : '') +
    (Number(r.acrescimo) ? l('Acréscimo', brl(r.acrescimo)) : '') +
    (Number(r.desconto) ? l('Desconto', '− ' + brl(r.desconto)) : '') +
    (Number(r.descontoCupom) ? l('Cupom ' + esc(r.cupomCodigo), '− ' + brl(r.descontoCupom)) : '') +
    (Number(r.cashbackUsado) ? l('Cashback', '− ' + brl(r.cashbackUsado)) : '') +
    (Number(r.acrescimoForma) ? l(`Acréscimo ${esc(r.forma)} (${num(acrescimoDaForma(r.forma))}%)`, brl(r.acrescimoForma)) : '') +
    (Number(r.caixinha) ? l('Caixinha', brl(r.caixinha)) : '') +
    l('Total', brl(r.total), 'total') +
    (r.forma2 ? l(esc(r.forma), brl(r.total - (Number(r.valor2) || 0))) + l(esc(r.forma2), brl(r.valor2)) : '') +
    (Number(r.trocoPara) > dinheiro && dinheiro > 0 ? l('Troco a levar', brl(Number(r.trocoPara) - dinheiro)) : '');
}
// Confere o rascunho e transforma em pedido de verdade.
function confirmarRascunho() {
  const r = rasc();
  if (ehMesa(r)) return Mesas.lancar(r);
  calcularTotais(r);
  if (r.editandoId) {
    const original = buscarPor('pedidos', r.editandoId);
    if (!original || !pedidoAberto(original)) {
      estado.rascunho = null; renderizar();
      return 'Esse pedido não pode mais ser editado (foi finalizado, cancelado ou apagado). A edição foi descartada.';
    }
    if (r.visto && r.visto !== oQueSeEdita(original)) return `O pedido nº ${numeroDe(original)} foi mudado em outro computador enquanto estava aberto aqui. Abra o pedido de novo para não apagar essa mudança.`;
  }
  if (!r.editandoId && precisaAbrirCaixa()) return MSG_CAIXA_FECHADO;
  if (!r.itens.length) return 'Coloque pelo menos um item no pedido.';
  if (r.itens.some(i => !(Number(i.qtd) > 0))) return 'Há item com quantidade inválida.';
  for (const k of ['desconto', 'acrescimo', 'trocoPara', 'valor2', 'taxaEntrega', 'caixinha']) if (!(Number(r[k] || 0) >= 0)) return 'Os valores não podem ser negativos.';
  if (Number(r.desconto) > r.subtotal + Number(r.taxaEntrega || 0) + Number(r.acrescimo || 0)) return 'O desconto é maior que o valor do pedido.';
  if ((Number(r.desconto) || Number(r.acrescimo)) && !String(r.motivoAjuste).trim()) return 'Escreva o motivo do desconto ou do acréscimo.';
  if (!Number(r.desconto) && !Number(r.acrescimo)) r.motivoAjuste = '';
  if (!(r.total > 0) && !(Number(r.cashbackUsado) > 0 && r.total === 0)) return 'O total do pedido precisa ser maior que zero.';
  const erroCliente = validarClienteDoRascunho(r);
  if (erroCliente) return erroCliente;
  if (r.cupomCodigo && !cupomMantido(r)) { const e = erroCupom(r.cupomCodigo, r); if (e) return e + ' Remova o cupom para continuar.'; }
  let pagamentos = [{ forma: r.forma, valor: r.total }];
  if (r.forma2) {
    const v2 = arred(Number(r.valor2) || 0);
    if (r.forma2 === r.forma) return 'As duas formas de pagamento são iguais. Escolha formas diferentes ou não divida.';
    if (!(v2 > 0) || v2 >= r.total) return 'O valor da forma 2 precisa ser maior que zero e menor que o total.';
    pagamentos = [{ forma: r.forma, valor: arred(r.total - v2) }, { forma: r.forma2, valor: v2 }];
  }
  const emDinheiro = somaDinheiro(pagamentos);
  if (Number(r.trocoPara) && !emDinheiro) r.trocoPara = 0;
  if (Number(r.trocoPara) && Number(r.trocoPara) < emDinheiro) return `O "troco para" (${brl(r.trocoPara)}) é menor que o valor em dinheiro (${brl(emDinheiro)}).`;
  const agora = new Date();
  // Agendamento: data e hora no futuro (até 60 dias).
  let agendadoPara = String(r.agendadoPara || '');
  if (agendadoPara) {
    const quando = new Date(agendadoPara);
    if (Number.isNaN(quando.getTime())) return 'Data do agendamento inválida.';
    const original = r.editandoId && buscarPor('pedidos', r.editandoId);
    if (!(original && original.agendadoPara === agendadoPara)) {
      if (quando.getTime() < agora.getTime() + 5 * 60000) return 'O agendamento precisa ser para daqui a pelo menos 5 minutos. Para agora, deixe o campo em branco.';
      if (quando.getTime() > agora.getTime() + 60 * 86400000) return 'Dá para agendar no máximo 60 dias à frente.';
    }
  }
  const dados = {
    tipo: r.tipo, clienteId: r.clienteId, nomeAvulso: String(r.nomeAvulso).trim(), telefoneAvulso: String(r.telefoneAvulso).trim(),
    endereco: r.tipo === 'Delivery' ? { ...r.endereco } : null, distanciaKm: r.tipo === 'Delivery' ? arred(Number(r.distanciaKm) || 0) : 0,
    itens: r.itens.map(i => ({ ...i, obs: String(i.obs || '').trim() })),
    taxaEntrega: arred(Number(r.taxaEntrega) || 0), valorEntregador: arred(Number(r.valorEntregador) || 0),
    desconto: arred(Number(r.desconto) || 0), acrescimo: arred(Number(r.acrescimo) || 0), motivoAjuste: String(r.motivoAjuste).trim(),
    pagamentos, trocoPara: arred(Number(r.trocoPara) || 0), obs: String(r.obs).trim(),
    canal: ehApp(r.tipo) ? r.tipo : r.canal || canaisDoTipo(r.tipo)[0],
    agendadoPara, caixinha: arred(Number(r.caixinha) || 0), acrescimoForma: arred(Number(r.acrescimoForma) || 0), acrescimoPct: r.forma2 ? 0 : pctFormaRasc(r),
    cupomCodigo: r.cupomCodigo || '', descontoCupom: r.descontoCupom || 0, cashbackUsado: arred(Number(r.cashbackUsado) || 0), numero: 1 // numero provisório: não recalcula o cupom (já calculado no carrinho)
  };
  calcularTotais(dados); delete dados.numero;
  let p = r.editandoId && buscarPor('pedidos', r.editandoId);
  // Na edição, o valor do entregador só é recalculado em delivery ainda não acertado.
  if (p && (p.acertoId || dados.tipo !== 'Delivery')) dados.valorEntregador = p.valorEntregador || 0;
  if (p) {
    const mudouAgenda = (p.agendadoPara || '') !== agendadoPara;
    Object.assign(p, dados);
    // Mudou o agendamento na edição: refaz a previsão e a data do pedido.
    if (mudouAgenda && p.status === 'Em preparo') {
      p.prometidoPara = agendadoPara ? new Date(agendadoPara).toISOString() : new Date(agora.getTime() + minutosPreparo(p) * 60000).toISOString();
      p.data = agendadoPara ? agendadoPara.slice(0, 10) : hoje();
      p.horarios['Em preparo'] = agendadoPara ? inicioPreparo(p).toISOString() : agora.toISOString();
    }
  } else {
    const min = minutosPreparo(r);
    const inicio = agendadoPara ? new Date(Math.max(agora.getTime(), new Date(agendadoPara).getTime() - Number(min || 0) * 60000)) : agora;
    p = { id: novoId(), ...novaNumeracao(), data: agendadoPara ? agendadoPara.slice(0, 10) : hoje(), criadoEm: agora.toISOString(), status: 'Em preparo', lancadoPor: quemEstaUsando(),
      prometidoPara: agendadoPara ? new Date(agendadoPara).toISOString() : new Date(agora.getTime() + Number(min || 0) * 60000).toISOString(), horarios: { 'Em preparo': inicio.toISOString() },
      entregadorId: r.tipo === 'Delivery' ? entregadorPadrao() : '', motivoCancelamento: '', vendaIds: [], acertoId: '', ...dados };
    db.pedidos.push(p);
  }
  aposConfirmarRascunho(r, p);
  salvar();
  const editou = !!r.editandoId;
  if (!editou && db.config.imprimirAoConfirmar && !pedidoAguardando(p)) setTimeout(() => imprimir(comandasPreparo(p)), 50);
  estado.rascunho = (editou && window.Rapido && Rapido.pedidoGuardado()) || novoRascunho(r.tipo);
  estado.selecionado = { tipo: 'pedidos', id: p.id };
  if (estado.pagina === 'rapido') { Rapido.confirmado(p); irPara('rapido'); } // Caixa rápido: pronto para o próximo
  else irPara('pedidos');
  avisar(editou ? `Pedido nº ${numeroDe(p)} atualizado.` : p.agendadoPara ? `Pedido nº ${numeroDe(p)} agendado para ${textoAgendado(p.agendadoPara)}.` : `Pedido nº ${numeroDe(p)} criado!`);
  return null;
}
const chaveEntrega = r => [r.endereco && r.endereco.bairroId, Number(r.distanciaKm) || 0, arred(Number(r.taxaEntrega) || 0)].join('|');
function validarClienteDoRascunho(r) {
  if (r.tipo === 'Delivery') {
    if (!r.clienteId || !buscarPor('clientes', r.clienteId)) return 'Escolha o cliente do delivery (ou cadastre um novo).';
    if (!String(r.endereco.rua).trim()) return 'Preencha a rua da entrega.';
    if (porDistancia()) {
      if (!(Number(r.distanciaKm) > 0)) return 'Digite a distância da entrega em km (ela define a taxa).';
      if (Number(r.distanciaKm) > 200) return 'Distância muito alta. Confira o número de km.';
    } else if (!r.endereco.bairroId || (!r.editandoId && !buscarPor('bairros', r.endereco.bairroId))) return 'Escolha o bairro da entrega (ele define a taxa).';
    const t = taxaBase(r);
    if (t && t.fora && !db.faixas.length) return 'Cadastre as faixas de distância em Taxas de entrega (ou volte a cobrar por bairro).';
    if (t && t.fora) return `${num(r.distanciaKm)} km está fora da área de entrega (a maior faixa é até ${num((faixasOrdenadas().pop() || { ate: 0 }).ate)} km).`;
    // Na edição, o mínimo só vale se os itens diminuíram (pedido antigo não fica preso a uma regra nova).
    const minimoVale = !r.editandoId || r.subtotal < Number(r.subtotalOriginal || 0);
    if (minimoVale && Number(db.config.pedidoMinimoDelivery) > 0 && r.subtotal < Number(db.config.pedidoMinimoDelivery)) return `O pedido mínimo para entrega é ${brl(db.config.pedidoMinimoDelivery)} em itens (faltam ${brl(db.config.pedidoMinimoDelivery - r.subtotal)}).`;
    // Valor do entregador: o do bairro/faixa; com valor 0 ele fica com a taxa cheia (mesmo com frete grátis para o cliente).
    // Na edição, sem mudar endereço, distância nem taxa, o entregador mantém o valor que já tinha.
    if (r.editandoId && r.chaveEntregaOriginal === chaveEntrega(r)) r.valorEntregador = Number(r.entregadorOriginal) || 0;
    // Taxa digitada à mão num bairro/faixa em que o entregador "fica com a taxa": ele recebe a taxa digitada.
    else r.valorEntregador = t ? (t.ficaComTaxa && r.taxaManual ? Number(r.taxaEntrega) || 0 : t.entregador) : Number(r.taxaEntrega) || 0;
  } else if (r.tipo !== 'Balcão') {
    if (!r.clienteId && !String(r.nomeAvulso).trim()) return 'Escolha o cliente ou digite o nome que veio no aplicativo.';
  }
  if (r.tipo !== 'Delivery') { r.taxaEntrega = 0; r.valorEntregador = 0; }
  return '';
}
function aposConfirmarRascunho(r, p) {
  // Primeiro delivery de um cliente sem endereço: guarda o endereço no cadastro dele.
  const c = p.clienteId && buscarPor('clientes', p.clienteId);
  if (c && p.tipo === 'Delivery' && !c.rua) Object.assign(c, p.endereco);
  // Endereço que já estava no cadastro, só sem o bairro: completa, em vez de guardar repetido.
  else if (c && p.tipo === 'Delivery' && p.endereco && p.endereco.bairroId && [c, ...(c.outrosEnderecos || [])].some(e => {
    if (!e.rua || (e.bairroId && buscarPor('bairros', e.bairroId)) || chaveEnd({ ...e, bairroId: p.endereco.bairroId }) !== chaveEnd(p.endereco)) return false;
    e.bairroId = p.endereco.bairroId; return true;
  })) { /* completado */ }
  // Endereço novo para esse cliente: guarda em "Outros endereços" para a próxima vez.
  else if (c && p.tipo === 'Delivery' && p.endereco && p.endereco.rua && !enderecosDoCliente(c).some(x => chaveEnd(x) === chaveEnd(p.endereco))) {
    c.outrosEnderecos = [...(c.outrosEnderecos || []), { apelido: '', ...Object.fromEntries(CAMPOS_END.map(k => [k, p.endereco[k] || ''])) }];
  }
}

// Link do Google Maps para o endereço do pedido (abre no celular do entregador também).
function linkMapa(e) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([[e.rua, e.numeroCasa].filter(Boolean).join(', '), nomeBairro(e.bairroId), db.config.cidade || ''].filter(Boolean).join(', '));
}
function pedidosDoClienteHTML(c) {
  const ps = db.pedidos.filter(p => p.clienteId === c.id && p.status !== 'Cancelado').sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  if (!ps.length) return '';
  return `<h3>Pedidos (${ps.length})</h3><div class="resumo-linhas" style="border:0;margin:0 0 4px;padding:0"><div><span>Total gasto</span><span>${brl(soma(ps, p => p.total))}</span></div><div><span>Ticket médio</span><span>${brl(soma(ps, p => p.total) / ps.length)}</span></div><div><span>Última compra</span><span>${dataBR(ps[0].data)}</span></div></div>
    <div class="lista-mini">${ps.slice(0, 5).map(p => `<div class="item-mini"><span class="icone-orig orig-reserva">${dataCurta(p.data)}</span><div class="info"><b>nº ${numeroDe(p)} · ${esc(p.tipo)}</b><small>${esc((p.itens || []).map(i => num(i.qtd) + '× ' + i.nome).join(', '))}</small></div><span class="val">${brl(p.total)}</span></div>`).join('')}</div>`;
}
function detalhePessoa(p) {
  const fs = db.faltas.filter(x => x.funcionarioId === p.id).sort((a, b) => b.data.localeCompare(a.data));
  return `
    <div class="detalhes-topo"><h2>Equipe</h2><button class="btn-icone" data-acao="fecharDetalhe" aria-label="Fechar detalhes">✕</button></div>
    <div class="ficha">
      <div class="avatar-g" style="background:var(--vermelho)">${esc(p.nome[0] || '?')}</div>
      <h4>${esc(p.nome)}</h4>
      <span class="tag ${p.vinculo === 'Funcionário fixo' ? 'ok' : 'atencao'}">${esc(p.cargo)} · ${esc(p.vinculo)}</span>
      <dl>
        <dt>WhatsApp</dt><dd>${linkWhats(p.telefone)}</dd>
        <dt>${p.vinculo === 'Funcionário fixo' ? 'Salário' : 'Diária'}</dt><dd>${p.valor ? brl(p.valor) : '—'}</dd>
        <dt>CPF/CNPJ</dt><dd>${esc(p.documento || '—')}</dd>
        <dt>Pix</dt><dd>${esc(p.pix || '—')}</dd>
        <dt>Desde</dt><dd>${p.inicio ? dataBR(p.inicio) : '—'}</dd>
        <dt>Situação</dt><dd>${p.ativo ? 'Ativo' : 'Inativo'}</dd>
      </dl>
    </div>
    <h3>Faltas e atrasos (${fs.length})</h3>
    <div class="lista-mini">${fs.map(x => `
      <div class="item-mini"><span class="icone-orig orig-reserva">${dataCurta(x.data)}</span>
      <div class="info"><b>${esc(x.tipo)}</b><small>${esc(x.obs || '—')}</small></div></div>`).join('') || '<p class="vazio">Nenhuma ocorrência. 👏</p>'}</div>
    ${p.ativo ? `<button class="btn-pri" data-acao="faltaPara" data-id="${p.id}">Anotar falta</button>` : ''}
    <button class="btn-sec" style="width:100%;justify-content:center;margin-top:8px" data-acao="editar" data-tipo="equipe" data-id="${p.id}">Editar cadastro</button>`;
}

/* ---------- 12. Desenhar a tela ---------- */
function renderizar() {
  atualizarMarca();
  desenharMenu();
  const conteudo = document.getElementById('conteudo');
  const rolagem = conteudo.scrollTop;
  conteudo.innerHTML = PAGINAS[estado.pagina]();
  conteudo.scrollTop = rolagem;
  // No celular as tabelas viram "cartões": cada célula ganha o nome da coluna.
  conteudo.querySelectorAll('table').forEach(t => {
    const nomes = [...t.querySelectorAll('thead th')].map(th => th.textContent);
    t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (nomes[i]) td.dataset.rotulo = nomes[i]; }));
  });
  desenharDetalhes();
  document.getElementById('btnNovoTopo').hidden = !TIPO_DA_PAGINA[estado.pagina] && estado.pagina !== 'pedidos';
}
const TIPO_DA_PAGINA = { contas: 'contas', cupons: 'cupons', canais: 'canais', complementos: 'grupos', categorias: 'categorias', formas: 'formas', bairros: 'bairros', clientes: 'clientes', reservas: 'reservas', cardapio: 'cardapio', estoque: 'estoque', equipe: 'equipe', faltas: 'faltas', faturamento: 'vendas', recebiveis: 'recebiveis', painel: 'vendas' };

/* ---------- 13. Formulário genérico (janela) ---------- */
const janela = document.getElementById('janela');
janela.addEventListener('close', () => { montador = null; }); // fechou a janela: esquece o item que estava sendo montado
let aoConfirmarJanela = null;

function campoHTML(c, valor, item) {
  const id = 'campo-' + c.k;
  const req = c.obrig ? 'required' : '';
  const rotulo = `<label for="${id}">${c.label}${c.obrig ? ' <span class="obrig">*</span>' : ''}</label>`;
  const ajuda = c.ajuda ? `<span class="ajuda">${c.ajuda}</span>` : '';
  let input;
  if (c.tipo === 'checkbox') {
    return `<div class="campo check largo"><input type="checkbox" id="${id}" name="${c.k}" ${valor ? 'checked' : ''}><label for="${id}">${c.label}</label></div>`;
  } else if (c.tipo === 'multi') {
    const marcados = Array.isArray(valor) ? valor.map(String) : [];
    const ops = (typeof c.opcoes === 'function' ? c.opcoes(item) : c.opcoes).map(o => Array.isArray(o) ? o : [o, o]);
    return `<fieldset class="campo largo multi"><legend>${c.label}</legend><div class="opcoes-multi">${ops.map(([v, t], i) => `<label><input type="checkbox" name="${c.k}" value="${esc(v)}" id="${id}-${i}" ${marcados.includes(String(v)) ? 'checked' : ''}> ${esc(t)}</label>`).join('') || '<small>Nenhuma opção cadastrada ainda.</small>'}</div>${ajuda}</fieldset>`;
  } else if (c.tipo === 'lista') {
    // Tabela editável: uma linha por tamanho, opção ou etapa. "+ Adicionar" copia o modelo (template).
    const celula = (col, l) => {
      const v = l[col.k] ?? '';
      if (col.tipo === 'select') return `<select data-col="${col.k}" aria-label="${esc(col.label)}"><option value="">Escolha...</option>${col.opcoes(v).map(o => (Array.isArray(o) ? o : [o, o])).map(([ov, ot]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ot)}</option>`).join('')}</select>`;
      const extra = col.tipo === 'number' ? `min="${col.min ?? 0}" step="${col.step ?? 'any'}" inputmode="decimal"` : '';
      return `<input data-col="${col.k}" type="${col.tipo || 'text'}" value="${esc(v)}" placeholder="${esc(col.ph || '')}" aria-label="${esc(col.label)}" ${extra}>`;
    };
    const linha = (l = {}) => `<tr>${c.colunas.map(col => `<td data-rotulo="${esc(col.label)}">${celula(col, l)}</td>`).join('')}<td><button type="button" class="btn-icone" data-acao="removerLinhaLista" aria-label="Remover linha">✕</button></td></tr>`;
    return `<fieldset class="campo largo lista" data-lista="${c.k}"><legend>${c.label}</legend>
      <table class="tab-lista"><thead><tr>${c.colunas.map(col => `<th>${col.label}</th>`).join('')}<th></th></tr></thead><tbody>${(Array.isArray(valor) ? valor : []).map(linha).join('')}</tbody></table>
      <template>${linha()}</template><button type="button" class="link-novo" data-acao="addLinhaLista">+ ${c.textoAdd || 'Adicionar linha'}</button>${ajuda}</fieldset>`;
  } else if (c.tipo === 'select') {
    const ops = (typeof c.opcoes === 'function' ? c.opcoes(item) : c.opcoes).map(o => Array.isArray(o) ? o : [o, o || '—']);
    input = `<select id="${id}" name="${c.k}" ${req}>${ops.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(valor ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  } else if (c.tipo === 'textarea') {
    input = `<textarea id="${id}" name="${c.k}" ${req}>${esc(valor)}</textarea>`;
  } else {
    const extra = c.tipo === 'number' ? `min="${c.min ?? ''}" step="${c.step ?? 'any'}" inputmode="decimal"` : '';
    input = `<input id="${id}" name="${c.k}" type="${c.tipo}" value="${esc(valor)}" ${req} ${extra}>`;
  }
  return `<div class="campo ${c.largo ? 'largo' : ''}">${rotulo}${input}${ajuda}</div>`;
}

function abrirFormulario(tipo, item, valoresIniciais = {}, depoisDeSalvar = null) {
  const def = ENT[tipo];
  const novo = !item;
  const base = item || {};
  janela.classList.remove('confirmacao');
  document.getElementById('janelaTitulo').textContent = (novo ? def.artigo + ' ' : 'Editar ') + def.nome;
  document.getElementById('janelaOk').textContent = novo ? 'Cadastrar' : 'Salvar alterações';
  // Reserva nova e nenhum cliente cadastrado: já abre o cadastro de cliente novo.
  if (novo && tipo === 'reservas' && !db.clientes.length && !valoresIniciais.clienteId) valoresIniciais = { ...valoresIniciais, clienteId: NOVO_CLIENTE };
  const partes = def.campos.map(c => {
    let v = base[c.k];
    if (c.ler && !novo) v = c.ler(item); // valor que ainda não foi gravado no cadastro
    if (novo) v = valoresIniciais[c.k] ?? (c.padrao ? c.padrao() : (c.tipo === 'select' && !c.obrig ? '' : (c.tipo === 'select' ? (typeof c.opcoes === 'function' ? '' : c.opcoes[0]) : '')));
    const h = campoHTML(c, v, item);
    return c.mostrarSe ? `<div class="cond" data-mostrar-se="${c.mostrarSe}">${h}</div>` : h;
  });
  if (def.extraHTML) partes.splice(1, 0, def.extraHTML(valoresIniciais.clienteId === NOVO_CLIENTE));
  document.getElementById('janelaCorpo').innerHTML = partes.join('');
  document.getElementById('janelaErro').textContent = '';
  aplicarMostrarSe();

  aoConfirmarJanela = () => {
    const form = document.getElementById('formJanela');
    const dados = {};
    for (const c of def.campos) {
      const el = form.elements[c.k];
      if (c.tipo === 'multi') { dados[c.k] = [...form.querySelectorAll(`input[name="${c.k}"]:checked`)].map(i => i.value); continue; }
      if (c.tipo === 'lista') {
        dados[c.k] = [...form.querySelectorAll(`fieldset[data-lista="${c.k}"] tbody tr`)].map(tr => {
          const o = {};
          c.colunas.forEach(col => { const v = tr.querySelector(`[data-col="${col.k}"]`).value.trim(); o[col.k] = col.tipo === 'number' && v !== '' ? arred(Number(v)) : v; });
          return o;
        }).filter(o => c.colunas.some(col => o[col.k] !== ''));
        if (c.colunas.some(col => col.tipo === 'number') && dados[c.k].some(o => c.colunas.some(col => col.tipo === 'number' && o[col.k] !== '' && !Number.isFinite(o[col.k])))) return `Há um número inválido em "${c.label}".`;
        continue;
      }
      if (c.tipo === 'checkbox') dados[c.k] = el.checked;
      else if (c.tipo === 'number') dados[c.k] = el.value === '' ? '' : arred(Number(el.value)); // 2 casas decimais
      else dados[c.k] = el.value.trim();
      if (c.obrig && (dados[c.k] === '' || dados[c.k] === null)) { el.focus(); return `Preencha o campo "${c.label}".`; }
      if (c.tipo === 'number' && el.value !== '' && !Number.isFinite(dados[c.k])) { el.focus(); return `"${c.label}" precisa ser um número.`; }
      if (c.tipo === 'number' && dados[c.k] !== '' && c.min !== undefined && dados[c.k] < c.min) { el.focus(); return `"${c.label}" deve ser no mínimo ${String(c.min).replace('.', ',')}.`; }
      if (c.tipo === 'number' && el.validity && el.validity.badInput) { el.focus(); return `"${c.label}" precisa ser um número.`; }
    }
    const erroAntes = def.antesValidar && def.antesValidar(dados, item);
    if (erroAntes) return erroAntes;
    const erro = def.validar && def.validar(dados, item);
    if (erro) return erro;
    const criouCliente = !!dados.novoCliente;
    if (def.depoisValidar) def.depoisValidar(dados, item);
    let registro;
    if (novo) { registro = { id: novoId(), criadoEm: new Date().toISOString(), ...dados }; db[tipo].push(registro); }
    else { registro = Object.assign(item, dados); }
    if (def.depoisSalvar) def.depoisSalvar(registro);
    const aviso = depoisDeSalvar && depoisDeSalvar(registro); // pode devolver um aviso próprio
    salvar();
    renderizar();
    avisar(typeof aviso === 'string' ? aviso : criouCliente ? 'Reserva e cliente novo cadastrados!' : novo ? 'Cadastrado com sucesso!' : 'Alterações salvas!');
    return null;
  };
  janela.showModal();
  const primeiro = janela.querySelector('.janela-corpo input, .janela-corpo select, .janela-corpo textarea');
  const foco = def.foco && document.getElementById('formJanela').elements[def.foco];
  if (foco) { foco.focus(); foco.select(); } else if (primeiro) primeiro.focus();
}

// Campos que só aparecem conforme outro campo (ex.: "Etapas do combo" só quando o tipo é Combo).
function aplicarMostrarSe() {
  const form = document.getElementById('formJanela');
  form.querySelectorAll('[data-mostrar-se]').forEach(el => {
    const [k, v] = el.dataset.mostrarSe.split('=');
    const campo = form.elements[k];
    el.hidden = !!campo && campo.value !== v;
  });
}

function confirmar(titulo, mensagem, textoOk, acao) {
  janela.classList.add('confirmacao');
  document.getElementById('janelaTitulo').textContent = titulo;
  document.getElementById('janelaCorpo').innerHTML = `<p style="margin:0">${mensagem}</p>`;
  document.getElementById('janelaErro').textContent = '';
  document.getElementById('janelaOk').textContent = textoOk;
  aoConfirmarJanela = () => { acao(); return null; };
  janela.showModal();
  document.getElementById('janelaOk').focus();
}

document.getElementById('formJanela').addEventListener('submit', e => {
  e.preventDefault();
  if (!aoConfirmarJanela) return janela.close();
  const erro = aoConfirmarJanela();
  if (erro) { document.getElementById('janelaErro').textContent = erro; return; }
  aoConfirmarJanela = null;
  janela.close();
});

// Enter segurado não confirma duas janelas seguidas nem aperta o mesmo botão várias vezes.
janela.addEventListener('keydown', e => { if (e.key === 'Enter' && e.repeat && e.target.tagName !== 'TEXTAREA') e.preventDefault(); });

/* ---------- 14. Avisos rápidos ---------- */
let timerAviso;
function avisar(msg, erro = false) {
  const el = document.getElementById('aviso');
  el.textContent = msg;
  el.className = 'aviso mostrar' + (erro ? ' erro' : '');
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.className = 'aviso'), 2600);
}

/* ---------- 15. Ações dos botões ---------- */
function irPara(pagina) {
  if (!PAGINAS[pagina]) pagina = 'painel';
  // Saiu da tela de edição sem salvar: a edição é descartada (o próximo "Novo pedido" começa limpo).
  if (!['novoPedido', 'rapido'].includes(pagina) && estado.rascunho && estado.rascunho.editandoId) estado.rascunho = null;
  if (pagina !== estado.pagina) estado.pinLiberado = false; // saiu das Configurações: trava a senha de novo
  estado.pagina = pagina;
  estado.busca = '';
  document.getElementById('busca').value = '';
  document.body.classList.remove('menu-aberto');
  if (location.hash !== '#' + pagina) history.replaceState(null, '', '#' + pagina);
  renderizar();
  document.getElementById('conteudo').scrollTop = 0;
  window.scrollTo(0, 0);
}
// Arquivo: pedidos encerrados há mais de 3 meses saem do CRM (o navegador tem pouco espaço).
const inicioArquivo = () => { const d = deISO(hoje()); return isoDe(new Date(d.getFullYear(), d.getMonth() - 3, 1)); };
const pedidosParaArquivar = () => db.pedidos.filter(p => !pedidoAberto(p) && p.data < inicioArquivo());
function baixarJSON(dados, nome) {
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Acerto: para cada entregador, as entregas do período que ainda não foram pagas.
function calcularAcertos(de, ate) {
  if (de > ate) [de, ate] = [ate, de];
  const doPeriodo = db.pedidos.filter(p => p.entregadorId && !p.acertoId && (p.status === 'Entregue' || p.status === 'Finalizado') && p.data >= de && p.data <= ate);
  const pessoas = [...new Set([...entregadoresAtivos().map(x => x.id), ...doPeriodo.map(p => p.entregadorId)])]
    .map(id => buscarPor('equipe', id) || { id, nome: '(pessoa removida)', vinculo: '', valor: 0 }); // excluída: as entregas continuam aparecendo
  return pessoas.map(pessoa => {
    const ps = doPeriodo.filter(p => p.entregadorId === pessoa.id);
    // Dias cuja diária já foi paga num acerto anterior não contam de novo.
    const pagos = new Set(db.acertos.filter(a => a.entregadorId === pessoa.id).flatMap(a => a.diasPagos || []));
    const dias = [...new Set(ps.map(p => p.data))].filter(d => !pagos.has(d)).sort();
    const porEntrega = arred(soma(ps, p => p.valorEntregador));
    const diarias = pessoa.vinculo === 'Prestador de serviço' ? arred(dias.length * (Number(pessoa.valor) || 0)) : 0;
    // Dinheiro que o cliente do delivery pagou na mão do entregador.
    const dinheiro = arred(soma(ps.filter(p => p.tipo === 'Delivery'), p => somaDinheiro(p.pagamentos)));
    return { pessoa, pedidos: ps, entregas: ps.length, dias, porEntrega, diarias, dinheiro, total: arred(porEntrega + diarias - dinheiro), de, ate };
  }).sort((a, b) => b.entregas - a.entregas || a.pessoa.nome.localeCompare(b.pessoa.nome));
}
function antesDeAvancar(p, prox) {
  if (prox === 'Finalizado' && loginSemCaixa()) return 'Seu acesso não recebe pagamentos. Peça para quem está no caixa finalizar este pedido.';
  if (prox === 'Finalizado' && precisaAbrirCaixa()) return MSG_CAIXA_FECHADO;
  if (prox === 'Saiu para entrega' && !p.entregadorId) return `Escolha o entregador do pedido nº ${numeroDe(p)} no painel ao lado.`;
  return '';
}
// Valor do entregador num pedido de aplicativo entregue por nós: usa o bairro do cliente.
function valorEntregadorApp(p) {
  const c = p.clienteId && buscarPor('clientes', p.clienteId);
  const b = c && c.bairroId && buscarPor('bairros', c.bairroId);
  return b ? (Number(b.valorEntregador) > 0 ? Number(b.valorEntregador) : Number(b.taxa) || 0) : 0;
}
function mudarTipoRascunho(r, tipo) {
  r.tipo = tipo;
  if (!r.canalEscolhido || !(r.editandoId ? canaisDoTipo(tipo) : canaisManuais(tipo)).includes(r.canal)) { r.canal = ehApp(tipo) ? tipo : canalSugerido(tipo, r.clienteId); r.canalEscolhido = false; }
  if (!formasDoTipo(tipo).includes(r.forma)) r.forma = formasDoTipo(tipo)[0];
  if (r.forma2 && !formasDoTipo(tipo).includes(r.forma2)) { r.forma2 = ''; r.valor2 = 0; }
  aoMudarTipoRascunho(r);
  calcularTotais(r);
  revalidarCupom(r);
}
function aoMudarTipoRascunho(r) {
  if (r.tipo === 'Delivery') {
    const c = r.clienteId && buscarPor('clientes', r.clienteId);
    if (c && !r.endereco.rua) escolherClienteRasc(r, c);
    aplicarBairro(r);
  } else r.taxaEntrega = 0;
  // Desconto e pagamento da mesa são vistos só no fechamento da conta.
  if (ehMesa(r)) Object.assign(r, { desconto: 0, acrescimo: 0, motivoAjuste: '', cupomCodigo: '', usarCashback: false, caixinha: 0, forma2: '', valor2: 0, trocoPara: 0, agendadoPara: '' });
}
function marcarRecebido(r, sim) {
  r.recebido = sim;
  r.dataRecebido = sim ? hoje() : '';
}

// Pedido já criado de volta para a montagem (editar itens e pagamento).
// Resumo do que a edição grava por cima: se mudar enquanto alguém edita, a edição não pode apagar a novidade.
const oQueSeEdita = p => JSON.stringify([p.tipo, p.clienteId || '', p.canal || '', p.total, p.desconto || 0, p.obs || '', (p.endereco || {}).rua || '', (p.itens || []).map(i => [i.nome, i.qtd, i.preco, i.obs || '', detalheItemLinhas(i)]), (p.pagamentos || []).map(x => [x.forma, x.valor])]);
function rascunhoDoPedido(p) {
  const [p1, p2] = p.pagamentos || [];
  const r = {
    ...novoRascunho(p.tipo), visto: oQueSeEdita(p), tipo: p.tipo, clienteId: p.clienteId, nomeAvulso: p.nomeAvulso || '', telefoneAvulso: p.telefoneAvulso || '',
    endereco: { ...novoRascunho().endereco, ...(p.endereco || {}) }, itens: p.itens.map(i => ({ ...i })),
    taxaEntrega: p.taxaEntrega, taxaManual: true, distanciaKm: Number(p.distanciaKm) || 0, desconto: p.desconto, acrescimo: p.acrescimo, motivoAjuste: p.motivoAjuste || '', caixinha: Number(p.caixinha) || 0,
    forma: p1 ? p1.forma : formasDoTipo(p.tipo)[0], forma2: p2 ? p2.forma : '', valor2: p2 ? p2.valor : 0, trocoPara: p.trocoPara || 0, obs: p.obs || '', agendadoPara: p.agendadoPara || '', editandoId: p.id, canal: p.canal || canaisDoTipo(p.tipo)[0], canalEscolhido: true, cupomCodigo: p.cupomCodigo || '',
    usarCashback: Number(p.cashbackUsado) > 0, entregadorOriginal: Number(p.valorEntregador) || 0, subtotalOriginal: Number(p.subtotal) || 0,
    formaOriginal: p1 ? p1.forma : '', acrescimoPctOriginal: p.acrescimoPct ?? null, cupomOriginal: p.cupomCodigo || '', descontoCupomOriginal: Number(p.descontoCupom) || 0, descontoAutorizado: Number(p.desconto) || 0
  };
  r.chaveEntregaOriginal = chaveEntrega(r);
  return r;
}

const ACOES = {
  ir: el => irPara(el.dataset.pagina),
  abrirMenu: () => document.body.classList.add('menu-aberto'),
  fecharMenu: () => document.body.classList.remove('menu-aberto'),
  novo: el => abrirFormulario(el.dataset.tipo),
  novoDaPagina: () => (estado.pagina === 'pedidos' ? irPara('novoPedido') : TIPO_DA_PAGINA[estado.pagina] && abrirFormulario(TIPO_DA_PAGINA[estado.pagina])),
  editar: el => { const item = buscarPor(el.dataset.tipo, el.dataset.id); if (item) abrirFormulario(el.dataset.tipo, item); },
  excluir: el => {
    const tipo = el.dataset.tipo, item = buscarPor(tipo, el.dataset.id);
    if (!item) return;
    const def = ENT[tipo];
    const bloqueio = def.podeExcluir && def.podeExcluir(item);
    if (bloqueio) return avisar(bloqueio, true);
    const extra = def.avisoExcluir ? def.avisoExcluir(item) : '';
    const nome = item.nome || (tipo === 'faixas' ? `a faixa até ${num(item.ate)} km` : tipo === 'reservas' ? `a reserva de ${nomeCliente(item.clienteId)} em ${dataBR(item.data)}` : tipo === 'faltas' ? `a ocorrência de ${nomePessoa(item.funcionarioId)} em ${dataBR(item.data)}` : tipo === 'vendas' ? `o lançamento de ${brl(item.valor)} em ${dataBR(item.data)}` : `o pagamento de ${brl(item.valor)}`);
    confirmar('Excluir?', `Tem certeza que deseja excluir <b>${esc(nome)}</b>? ${esc(extra)}<br><br>Essa ação não pode ser desfeita.`, 'Sim, excluir', () => {
      if (def.aoExcluir) def.aoExcluir(item);
      db[tipo] = db[tipo].filter(x => x.id !== item.id);
      if (estado.selecionado && estado.selecionado.id === item.id) estado.selecionado = null;
      salvar(); renderizar(); avisar('Excluído.');
    });
  },
  abrirPaleta: () => abrirPaleta(),
  paletaIr: el => {
    if (janela.open) janela.close();
    const { pagina, tipo, id, busca } = el.dataset;
    irPara(pagina);
    if (busca) { estado.busca = busca; document.getElementById('busca').value = busca; renderizar(); }
    if (tipo && id) { estado.selecionado = { tipo, id }; desenharDetalhes(); }
  },
  detalhe: el => {
    estado.selecionado = { tipo: el.dataset.tipo, id: el.dataset.id };
    desenharDetalhes();
    if (window.innerWidth <= 1240) document.getElementById('detalhes').scrollIntoView({ behavior: 'smooth' });
  },
  alternarValores: () => {
    valoresOcultos = !valoresOcultos;
    localStorage.setItem(CHAVE_OCULTAR, valoresOcultos ? '1' : '0');
    desenharDetalhes();
  },
  fecharDetalhe: () => { estado.selecionado = null; desenharDetalhes(); if (window.innerWidth <= 1240) document.getElementById('conteudo').scrollIntoView({ behavior: 'smooth' }); },
  novaReservaPara: el => abrirFormulario('reservas', null, { clienteId: el.dataset.id }),
  faltaPara: el => abrirFormulario('faltas', null, { funcionarioId: el.dataset.id }),
  irReservasHoje: () => { estado.filtros.resQuando = 'dia'; estado.filtros.resDia = hoje(); irPara('reservas'); },
  periodo: el => { estado.periodo = el.dataset.valor; renderizar(); },
  filtro: el => { estado.filtros[el.dataset.chave] = el.dataset.valor; renderizar(); },
  numerarPratos: () => {
    const l = pratosSemCodigo();
    confirmar('Numerar os pratos?', `${l.length} prato(s) ganham um código, na ordem do cardápio: <b>${esc(l[0].nome)}</b> será o ${proximoCodigo()}. Os que já têm um código só deles não mudam. Depois dá para trocar cada um em "Editar".`, 'Numerar', () => {
      l.forEach(p => { p.codigoCurto = proximoCodigo(); });
      salvar(); renderizar(); avisar('Pratos numerados. Imprima a lista de códigos para deixar no caixa.');
    });
  },
  imprimirCodigos: () => {
    const grupos = nomesCategorias().map(c => [c, db.cardapio.filter(p => p.categoria === c && codigoDe(p)).sort((a, b) => codigoDe(a) - codigoDe(b))]).filter(g => g[1].length);
    imprimir([{ titulo: 'Lista de códigos', destino: '@caixa', html: `<div class="c"><b>${esc(nomeLoja().toUpperCase())}</b><br>CÓDIGOS DOS PRATOS</div>` +
      grupos.map(([c, l]) => `<hr><b>${esc(c.toUpperCase())}</b>${l.map(p => `<div class="l"><span><b>${codigoDe(p)}</b> ${esc(p.nome)}</span></div>`).join('')}`).join('') }]);
  },
  alternarPrato: el => {
    const p = buscarPor('cardapio', el.dataset.id); if (!p) return;
    p.disponivel = !p.disponivel; salvar(); renderizar();
    avisar(`${p.nome}: ${p.disponivel ? 'disponível' : 'esgotado'}.`);
  },
  ajustarEstoque: el => {
    const i = buscarPor('estoque', el.dataset.id); if (!i) return;
    const nova = arred(Number(i.quantidade) + Number(el.dataset.valor));
    if (nova < 0) return avisar('A quantidade não pode ficar negativa.', true);
    i.quantidade = nova; salvar(); renderizar();
  },
  marcarRecebido: el => { const r = buscarPor('recebiveis', el.dataset.id); if (!r) return; marcarRecebido(r, true); salvar(); renderizar(); avisar(`${brl(r.valor)} marcado como recebido.`); },
  desfazerRecebido: el => { const r = buscarPor('recebiveis', el.dataset.id); if (!r) return; marcarRecebido(r, false); salvar(); renderizar(); avisar('Voltou para pendente.'); },
  receberVencidos: () => {
    // Usa exatamente a lista que está na tela (respeita abas, origem e busca).
    const h = hoje();
    const alvo = listaRecebiveis().filter(r => !r.recebido && r.dataPrevista <= h);
    confirmar('Marcar como recebidos?', `${alvo.length} pagamento(s) com previsão até hoje, somando <b>${brl(soma(alvo, r => r.valor))}</b>, serão marcados como recebidos. Confira no extrato antes!`, 'Marcar todos', () => {
      alvo.forEach(r => marcarRecebido(r, true)); salvar(); renderizar(); avisar(`${alvo.length} pagamento(s) marcados.`);
    });
  },
  addItem: el => {
    const p = buscarPor('cardapio', el.dataset.id); if (!p || !p.disponivel) return;
    if (precisaMontar(p)) return abrirMontador(p);
    colocarSimples(rasc(), p, 1);
    renderizar();
  },
  qtdItem: el => {
    const r = rasc(), i = r.itens[Number(el.dataset.i)]; if (!i) return;
    i.qtd += Number(el.dataset.valor);
    if (i.qtd <= 0) r.itens.splice(Number(el.dataset.i), 1);
    revalidarCupom(r);
    renderizar();
  },
  tipoPedido: el => { mudarTipoRascunho(rasc(), el.dataset.valor); renderizar(); },
  canalPedido: el => {
    const r = rasc();
    if (r.tipo !== el.dataset.tipo) mudarTipoRascunho(r, el.dataset.tipo);
    r.canal = el.dataset.canal; r.canalEscolhido = true;
    renderizar();
  },
  avancarPedido: el => {
    const p = buscarPor('pedidos', el.dataset.id); if (!p) return;
    const prox = proximaEtapa(p); if (!prox) return;
    if (ehMesa(p)) return ACOES.mesaFechar(el);
    const erro = antesDeAvancar(p, prox);
    if (erro) { estado.selecionado = { tipo: 'pedidos', id: p.id }; renderizar(); return avisar(erro, true); }
    const fazer = () => { mudarEtapa(p, prox); salvar(); renderizar(); avisar(`Pedido nº ${numeroDe(p)}: ${prox.toLowerCase()}.`); };
    if (pedidoAguardando(p)) return confirmar(`Começar o pedido nº ${numeroDe(p)} agora?`, `Ele está agendado para ${textoAgendado(p.agendadoPara)}. Avançar agora tira o pedido da faixa de agendados.`, 'Começar agora', () => {
      p.horarios['Em preparo'] = new Date().toISOString(); if (p.data > hoje()) p.data = hoje(); fazer();
    });
    // Configurável: perguntar antes de finalizar (o pedido vira lançamento no Faturamento).
    if (prox === 'Finalizado' && db.config.confirmarFinalizar) return confirmar(`Finalizar o pedido nº ${numeroDe(p)}?`, `${brl(p.total)} em ${esc(formasDoPedido(p))} vão para o Faturamento${p.entregadorId ? ` (entregador: ${esc(nomePessoa(p.entregadorId))})` : ''}.`, 'Finalizar', fazer);
    fazer();
  },
  voltarPedido: el => {
    const p = buscarPor('pedidos', el.dataset.id); if (!p) return;
    const ant = etapaAnterior(p); if (!ant) return;
    if (ehMesa(p)) return Mesas.reabrir(p);
    const eCb = erroAoDesfazer(p); if (eCb) return avisar(eCb, true);
    if (p.status === 'Finalizado' && pedidoEmCaixaFechado(p)) return avisar(`O caixa em que o pedido nº ${numeroDe(p)} foi finalizado já foi fechado. Reabra esse caixa para desfazer.`, true);
    const fazer = () => { mudarEtapa(p, ant); salvar(); renderizar(); avisar(`Pedido nº ${numeroDe(p)} voltou para "${ant}".`); };
    if (p.status === 'Cancelado' && pedePin('cancelar')) return janelaPersonalizada('Reabrir pedido?', `<p class="largo" style="margin:0">O pedido nº ${numeroDe(p)} volta para "${ant}".</p>${campoPinHTML()}`, 'Reabrir', () => { const e = checarPin(); if (e) return e; fazer(); return null; });
    if (p.status === 'Finalizado' && pedePin('cancelar')) janelaPersonalizada('Desfazer finalização?', `<p class="largo" style="margin:0">O pedido nº ${numeroDe(p)} volta para o quadro e o lançamento dele sai do Faturamento.</p>${campoPinHTML()}`, 'Sim, desfazer', () => { const e = checarPin(); if (e) return e; fazer(); return null; });
    else if (p.status === 'Finalizado') confirmar('Desfazer finalização?', `O pedido nº ${numeroDe(p)} volta para o quadro e o lançamento dele sai do Faturamento.`, 'Sim, desfazer', fazer);
    else fazer();
  },
  cancelarPedido: el => {
    const p = buscarPor('pedidos', el.dataset.id); if (!p || !podeCancelar(p)) return;
    const eCb = erroCashbackAoMexer(p); if (eCb) return avisar(eCb, true);
    const motivos = db.config.motivosCancelamento || [];
    janelaPersonalizada(ehMesa(p) ? `Cancelar a conta da mesa ${p.mesa}?` : `Cancelar pedido nº ${numeroDe(p)}?`,
      `<div class="campo largo"><label for="motivoCanc">Motivo <span class="obrig">*</span></label><select id="motivoCanc"><option value="">Escolha o motivo...</option>${motivos.map(m => `<option>${esc(m)}</option>`).join('')}<option value="__outro">Outro motivo</option></select></div>
      <div class="campo largo"><label for="detalheCanc">Detalhe <small>(obrigatório em "Outro motivo")</small></label><textarea id="detalheCanc" rows="2"></textarea></div>
      ${pedePin('cancelar') ? campoPinHTML() : ''}`,
      ehMesa(p) ? 'Cancelar a conta' : 'Cancelar pedido', () => {
        const m = document.getElementById('motivoCanc').value, det = document.getElementById('detalheCanc').value.trim();
        if (!m) return 'Escolha o motivo do cancelamento.';
        if (m === '__outro' && !det) return 'Escreva o motivo do cancelamento.';
        const e = checarPin(); if (e) return e;
        const p = buscarPor('pedidos', el.dataset.id); // pode ter mudado enquanto a janela estava aberta
        if (!p || !podeCancelar(p)) return 'Este pedido mudou em outro computador e não pode mais ser cancelado.';
        mudarEtapa(p, 'Cancelado'); p.motivoCancelamento = m === '__outro' ? 'Outro motivo' : m; p.detalheCancelamento = det;
        if (ehMesa(p)) Mesas.avisarPreparo(p, p.itens, textoCancelamento(p));
        salvar(); renderizar(); avisar(ehMesa(p) ? `Conta da mesa ${p.mesa} cancelada.` : `Pedido nº ${numeroDe(p)} cancelado.`);
      });
  },
  editarPedido: el => {
    const p = buscarPor('pedidos', el.dataset.id); if (!p || !pedidoAberto(p)) return;
    if (ehMesa(p)) return ACOES.mesaLancar(el);
    estado.rascunho = rascunhoDoPedido(p);
    irPara('novoPedido');
  },
  escolherCliente: el => { const c = buscarPor('clientes', el.dataset.id); if (c) { escolherClienteRasc(rasc(), c); renderizar(); } },
  trocarCliente: () => { const r = rasc(); r.clienteId = ''; r.endereco = novoRascunho().endereco; if (r.tipo === 'Delivery') aplicarBairro(r); renderizar(); setTimeout(() => { const i = document.getElementById('buscaClienteRasc'); if (i) i.focus(); }, 0); },
  cadastrarClienteRasc: () => {
    const r = rasc(), termo = (r.buscaCliente || '').trim(), dig = termo.replace(/\D/g, '');
    const iniciais = dig.length >= 8 ? { telefone: termo } : termo ? { nome: termo } : {};
    if (r.tipo === 'Delivery' && r.endereco.rua) Object.assign(iniciais, r.endereco);
    abrirFormulario('clientes', null, iniciais, c => escolherClienteRasc(r, c));
  },
  dividirPagamento: () => { const r = rasc(); r.forma2 = formasDoTipo(r.tipo).find(x => x !== r.forma) || ''; desenharDetalhes(); },
  limparPedido: () => {
    const r = rasc();
    confirmar(r.editandoId ? 'Descartar edição?' : 'Limpar pedido?', r.editandoId ? 'As alterações feitas neste pedido serão descartadas.' : 'Todos os itens e dados deste pedido serão apagados.', 'Sim', () => {
      estado.rascunho = novoRascunho(r.editandoId ? 'Balcão' : r.tipo); renderizar();
    });
  },
  liberarPin: () => janelaPersonalizada('Desbloquear opções da senha', `<p class="largo" style="margin:0">Digite a senha do gerente para alterar a senha e as proteções.</p>${campoPinHTML()}`, 'Desbloquear', () => {
    const e = checarPin(); if (e) return e;
    estado.pinLiberado = true; renderizar(); return null;
  }),
  removerPin: () => {
    if (!estado.pinLiberado) return;
    confirmar('Remover a senha do gerente?', 'Sem senha, qualquer pessoa pode cancelar pedidos e dar descontos sem autorização.', 'Remover', () => {
      db.config.pinGerente = ''; salvar(); renderizar(); avisar('Senha do gerente removida: nada mais pede senha.');
    });
  },
  periodoRel: el => { estado.filtros.relDe = el.dataset.de; estado.filtros.relAte = el.dataset.ate; renderizar(); },
  aplicarCupom: () => {
    const r = rasc(), cod = normCupom(document.getElementById('cupomEntrada').value);
    if (!cod) return avisar('Digite o código do cupom.', true);
    calcularTotais(r);
    const e = erroCupom(cod, r); if (e) return avisar(e, true);
    r.cupomCodigo = cupomPorCodigo(cod).codigo; calcularTotais(r); renderizar();
    avisar(r.total > 0 ? `Cupom ${r.cupomCodigo} aplicado: − ${brl(r.descontoCupom)}.` : `Cupom ${r.cupomCodigo} aplicado, mas o total ficou em R$ 0,00 e o pedido não pode ser confirmado assim.`, !(r.total > 0));
  },
  removerCupom: () => { const r = rasc(); r.cupomCodigo = ''; calcularTotais(r); renderizar(); },
  confirmarPedido: () => {
    const r = rasc(); calcularTotais(r);
    // Desconto acima do limite: o gerente digita a senha antes de confirmar (vale para esse valor de desconto).
    if (descontoPedePin(r) && r.descontoAutorizado !== Number(r.desconto)) {
      return janelaPersonalizada('Autorizar desconto', `<p class="largo" style="margin:0">Desconto de <b>${brl(r.desconto)}</b> precisa da autorização do gerente.</p>${campoPinHTML()}`, 'Autorizar', () => {
        const e = checarPin(); if (e) return e;
        r.descontoAutorizado = Number(r.desconto);
        setTimeout(() => { const erro = confirmarRascunho(); if (erro) avisar(erro, true); }, 0);
        return null;
      });
    }
    const erro = confirmarRascunho(); if (erro) avisar(erro, true);
    return erro;
  },
  periodoAcerto: el => { estado.filtros.acDe = el.dataset.de; estado.filtros.acAte = el.dataset.ate; renderizar(); },
  registrarAcerto: el => {
    const a = calcularAcertos(f('acDe', hoje()), f('acAte', hoje())).find(x => x.pessoa.id === el.dataset.id);
    if (!a || !a.entregas) return;
    const msg = `${a.entregas} entrega(s): ${brl(a.porEntrega)} + ${a.dias.length} diária(s) ${brl(a.diarias)}${a.dinheiro ? ` − ${brl(a.dinheiro)} em dinheiro que ficou com ele` : ''} = <b>${brl(a.total)}</b>.<br><br>${a.total < 0 ? `${esc(a.pessoa.nome)} deve devolver <b>${brl(-a.total)}</b> ao caixa.` : `Confirme depois de pagar ${esc(a.pessoa.nome)}.`} Essas entregas não entram mais nos próximos acertos.`;
    confirmar(`Acerto de ${a.pessoa.nome}`, msg, 'Registrar pagamento', () => {
      const reg = { id: novoId(), criadoEm: new Date().toISOString(), entregadorId: a.pessoa.id, de: a.de, ate: a.ate, entregas: a.entregas, porEntrega: a.porEntrega, dias: a.dias.length, diasPagos: a.pessoa.vinculo === 'Prestador de serviço' ? a.dias : [], diarias: a.diarias, dinheiroEmMaos: a.dinheiro, total: a.total, pedidoIds: a.pedidos.map(p => p.id) };
      db.acertos.push(reg);
      a.pedidos.forEach(p => { p.acertoId = reg.id; });
      salvar(); renderizar(); avisar(`Acerto de ${a.pessoa.nome} registrado.`);
    });
  },
  desfazerAcerto: el => {
    const a = buscarPor('acertos', el.dataset.id); if (!a) return;
    confirmar('Desfazer acerto?', `As ${a.entregas} entrega(s) de ${esc(nomePessoa(a.entregadorId))} voltam a aparecer como não pagas.`, 'Desfazer', () => {
      db.pedidos.forEach(p => { if (p.acertoId === a.id) p.acertoId = ''; });
      db.acertos = db.acertos.filter(x => x !== a);
      salvar(); renderizar(); avisar('Acerto desfeito.');
    });
  },
  addLinhaLista: el => {
    const fs = el.closest('fieldset'), tb = fs.querySelector('tbody');
    tb.insertAdjacentHTML('beforeend', fs.querySelector('template').innerHTML);
    const ultimo = tb.lastElementChild.querySelector('input'); if (ultimo) ultimo.focus();
  },
  removerLinhaLista: el => el.closest('tr').remove(),
  abrirCaixa: () => {
    if (caixaAberto()) return irPara('caixa');
    const ult = [...db.caixas].sort((a, b) => b.abertoEm.localeCompare(a.abertoEm))[0];
    abrirFormulario('caixas', null, { responsavel: quemEstaUsando() || (ult ? ult.responsavel : '') }, cx => { estado.selecionado = null; return `Caixa aberto com ${brl(cx.trocoInicial)} de troco.`; });
  },
  movCaixa: el => {
    const cx = caixaAberto(); if (!cx) return avisar(MSG_CAIXA_FECHADO, true);
    const tipo = el.dataset.tipo, sangria = tipo === 'Sangria';
    const din = esperadoCaixa(cx).find(l => l.forma === nomeDinheiro());
    janelaPersonalizada(sangria ? 'Sangria (retirar dinheiro do caixa)' : 'Reforço (colocar troco no caixa)',
      `<div class="grade-2 grade-1-celular">
        <div class="campo"><label for="movValor">Valor (R$) <span class="obrig">*</span></label><input id="movValor" type="number" min="0.01" step="0.01"></div>
        <div class="campo"><label for="movMotivo">Motivo <span class="obrig">*</span></label><input id="movMotivo" type="text" placeholder="${sangria ? 'Ex.: depósito, pagamento do gás, acerto do entregador' : 'Ex.: troco extra'}"></div>
      </div>${sangria && din && !db.config.fechamentoCego ? `<p class="ajuda" style="margin:6px 0 0">Dinheiro esperado na gaveta agora: <b>${brl(din.esperado)}</b>.</p>` : ''}`,
      sangria ? 'Registrar sangria' : 'Registrar reforço', () => {
        const valor = valorCampo('movValor'), motivo = document.getElementById('movMotivo').value.trim();
        if (!(valor > 0)) return 'Digite um valor maior que zero.';
        if (valor > LIMITE_CAIXA) return `Valor alto demais (máximo ${brl(LIMITE_CAIXA)}). Confira o valor digitado.`;
        if (!motivo) return 'Escreva o motivo.';
        if (sangria && din && valor > din.esperado + 0.005) return db.config.fechamentoCego ? 'Esse valor é maior que o dinheiro que deveria estar no caixa.' : `Não há ${brl(valor)} em dinheiro no caixa (esperado: ${brl(din.esperado)}).`;
        cx.movimentos.push({ id: novoId(), tipo, valor, motivo, em: new Date().toISOString() });
        salvar(); renderizar(); avisar(`${tipo} de ${brl(valor)} registrad${sangria ? 'a' : 'o'}.`);
      });
  },
  fecharCaixa: () => {
    const cx = caixaAberto(); if (!cx) return;
    const linhas = esperadoCaixa(cx), cego = !!db.config.fechamentoCego;
    const abertos = db.pedidos.filter(pedidoAberto).length;
    janelaPersonalizada('Fechar caixa',
      (abertos ? `<p class="nota alerta" style="margin-bottom:12px">⚠ Há <b>${abertos} pedido(s) ou mesa(s)</b> ainda não finalizados. Eles entram no próximo caixa quando forem finalizados.</p>` : '') +
      `<p style="margin:0 0 10px;font-size:13px;color:var(--tinta-2)">${cego ? 'Conte o que tem em cada forma e digite abaixo. O sistema mostra a diferença depois de fechar.' : 'Conte o que tem em cada forma e digite abaixo. O valor esperado aparece ao lado.'} No <b>${esc(nomeDinheiro())}</b>, conte a gaveta inteira, <b>com o troco inicial</b> (${brl(cx.trocoInicial)}).</p>
      <div class="grade-2">${linhas.map((l, i) => `<div class="campo"><label for="cont-${i}">${esc(l.forma)} <span class="obrig">*</span>${cego ? '' : ` <small style="font-weight:400">esperado ${brl(l.esperado)}</small>`}</label><input id="cont-${i}" type="number" min="0" step="0.01"></div>`).join('')}</div>
      <div class="grade-2">
        <div class="campo"><label for="cxResp">Quem está fechando <span class="obrig">*</span></label><input id="cxResp" type="text" value="${esc(cx.responsavel)}"></div>
        <div class="campo"><label for="cxObs">Observação</label><input id="cxObs" type="text" placeholder="Ex.: faltou R$ 10 do troco"></div>
      </div>`,
      'Fechar caixa', () => {
        const contado = {}, esperado = {};
        for (const [i, l] of linhas.entries()) {
          const v = valorCampo('cont-' + i);
          if (!Number.isFinite(v) || v < 0) { document.getElementById('cont-' + i).focus(); return `Digite o valor contado em "${l.forma}" (0 se não tiver nada).`; }
          if (v > LIMITE_CAIXA * 10) { document.getElementById('cont-' + i).focus(); return `O valor contado em "${l.forma}" parece alto demais. Confira o que foi digitado.`; }
          contado[l.forma] = v; esperado[l.forma] = l.esperado;
        }
        const resp = document.getElementById('cxResp').value.trim();
        if (!resp) return 'Escreva quem está fechando o caixa.';
        Object.assign(cx, { contado, esperado, vendido: arred(soma(vendasDoCaixa(cx), v => v.valor)), fechadoEm: new Date().toISOString(), responsavelFechamento: resp, obs: document.getElementById('cxObs').value.trim() });
        estado.selecionado = { tipo: 'caixas', id: cx.id };
        salvar(); renderizar();
        if (window.Computador) Computador.aoFecharCaixa(); // cópia de segurança
        const d = diferencaCaixa(cx);
        const dd = diferencaForma(cx, nomeDinheiro());
        avisar('Caixa fechado. ' + txtDiferenca(d) + (Math.abs(dd - d) >= 0.005 ? ` (no ${nomeDinheiro()}: ${txtDiferenca(dd).replace(/^./, x => x.toLowerCase())})` : '') + '. Veja a conferência ao lado.', d < -0.005 || dd < -0.005);
      });
  },
  excluirMov: el => {
    const cx = caixaAberto(), m = cx && (cx.movimentos || []).find(x => x.id === el.dataset.id); if (!m) return;
    confirmar(`Apagar ${m.tipo.toLowerCase()}?`, `${m.tipo} de ${brl(m.valor)} (${esc(m.motivo)}) sai do caixa. Use só se foi lançada errado.`, 'Apagar', () => {
      cx.movimentos = cx.movimentos.filter(x => x !== m); salvar(); renderizar(); avisar(`${m.tipo} apagad${m.tipo === 'Sangria' ? 'a' : 'o'}.`);
    });
  },
  reabrirCaixa: el => {
    const cx = buscarPor('caixas', el.dataset.id); if (!cx || !cx.fechadoEm) return;
    if (caixaAberto()) return avisar('Já existe um caixa aberto. Feche-o antes de reabrir outro.', true);
    confirmar('Reabrir caixa?', `O caixa de ${dataBR(cx.data)} volta a ficar aberto e a conferência feita no fechamento é descartada.`, 'Reabrir', () => {
      cx.fechadoEm = ''; cx.contado = {}; cx.esperado = {}; cx.responsavelFechamento = ''; cx.obs = ''; delete cx.vendido;
      estado.selecionado = null; salvar(); renderizar(); avisar('Caixa reaberto.');
    });
  },
  imprimirCaixa: el => { const cx = buscarPor('caixas', el.dataset.id); if (cx) imprimir([{ html: caixaHTML(cx), destino: '@caixa', titulo: 'Caixa de ' + dataBR(cx.data) }]); },
  imprimirPedido: el => {
    const p = buscarPor('pedidos', el.dataset.id); if (!p) return;
    if (ehMesa(p) && el.dataset.via !== 'cozinha') Mesas.contaPedida(p);
    if (el.dataset.via === 'cozinha') imprimir(el.dataset.setor ? [comandaDoSetor(p, el.dataset.setor)] : comandasPreparo(ehMesa(p) ? { ...p, avisoComanda: '(REPETIDA)' } : p));
    else imprimir(Array(Math.min(3, Math.max(1, Number(db.config.comandaVias) || 1))).fill({ html: comandaHTML(p, el.dataset.via), destino: '@cliente', titulo: `Pedido ${numeroDe(p)} · Via do cliente` }));
  },
  verCarrinho: () => document.getElementById('detalhes').scrollIntoView({ behavior: 'smooth' }),
  fecharJanela: () => { aoConfirmarJanela = null; montador = null; janela.close(); },
  exportarClientes: () => {
    // Planilha com ";" e acentos (BOM) para abrir certo no Excel em português.
    const cel = v => { const t = String(v ?? ''); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const num2 = v => String(arred(v)).replace('.', ',');
    const segF = f('cliSeg', '');
    const cab = ['Nome', 'Segmento', 'Telefone', 'E-mail', 'Endereço', 'Bairro', 'Outros endereços', 'Aniversário', 'Como conheceu', 'Pedidos', 'Total gasto', 'Ticket médio', 'Última compra', 'Reservas', 'Preferências'];
    const lista = db.clientes.filter(c => !segF || segmentoCliente(c) === segF);
    const linhas = [...lista].sort((a, b) => a.nome.localeCompare(b.nome)).map(c => {
      const rc = resumoCliente(c);
      return [c.nome, segmentoCliente(c, rc), c.telefone, c.email, enderecoTexto({ ...c, bairroId: '' }), nomeBairro(c.bairroId), (c.outrosEnderecos || []).map(enderecoTexto).join(' / '), c.aniversario ? dataBR(c.aniversario) : '', c.origem,
        rc.n, num2(rc.total), num2(rc.ticket), rc.ultima ? dataBR(rc.ultima) : '', db.reservas.filter(r => r.clienteId === c.id && r.status !== 'Cancelada').length, c.preferencias].map(cel).join(';');
    });
    const blob = new Blob(['\ufeff' + [cab.join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `clientes-${hoje()}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    avisar(`Planilha com ${lista.length} cliente(s) baixada.`);
  },
  exportar: () => { baixarJSON(db, `crm-${semAcento(nomeLoja()).replace(/[^a-z0-9]+/g, '-')}-${hoje()}.json`); avisar('Cópia baixada.'); },
  arquivarPedidos: () => {
    const antigos = pedidosParaArquivar(); if (!antigos.length) return;
    confirmar('Arquivar pedidos antigos?', `${antigos.length} pedido(s) encerrados antes de ${dataBR(inicioArquivo())} serão <b>baixados num arquivo</b> e tirados do sistema. Guarde o arquivo. O Faturamento e os acertos continuam iguais.`, 'Baixar e arquivar', () => {
      baixarJSON({ tipo: 'arquivo-de-pedidos', geradoEm: new Date().toISOString(), pedidos: antigos }, `pedidos-arquivados-ate-${inicioArquivo()}.json`);
      const ids = new Set(antigos.map(p => p.id));
      db.pedidos = db.pedidos.filter(p => !ids.has(p.id));
      salvar(); renderizar(); avisar(`${antigos.length} pedido(s) arquivados.`);
    });
  },
  importar: () => document.getElementById('arquivoImportar').click(),
  exemplo: () => confirmar('Recarregar exemplo?', 'Isso <b>substitui todos os dados atuais</b> pelos dados de exemplo. Baixe uma cópia antes se precisar.', 'Recarregar', () => {
    db = dadosDeExemplo(); salvar(); irPara('painel'); avisar('Dados de exemplo carregados.');
  }),
  // Restaurante novo: apaga TUDO (inclusive cardápio, categorias, bairros, cupons e configurações).
  // Ficam só as formas de pagamento principais, os canais básicos e os turnos padrão, para começar a usar.
  comecarDoZero: () => janelaPersonalizada('Começar do zero?', `<p class="largo" style="margin:0">Apaga <b>tudo</b> ${ondeFicamOsDados()}, inclusive cardápio, categorias, complementos, bairros, cupons, senha e configurações. Baixe uma cópia antes se precisar.</p>
      <div class="campo largo"><label for="zeroNome">Nome do novo restaurante <span class="obrig">*</span></label><input id="zeroNome" type="text" maxlength="60"></div>
      <div class="campo largo"><label for="zeroCidade">Cidade - UF</label><input id="zeroCidade" type="text" maxlength="60" placeholder="Ex.: Niterói - RJ"></div>`, 'Apagar e começar', () => {
    const nome = document.getElementById('zeroNome').value.trim().replace(/\s+/g, ' ');
    if (!nome) return 'Digite o nome do restaurante.';
    db = bancoVazio();
    Object.assign(db.config, { nomeRestaurante: nome, cidade: document.getElementById('zeroCidade').value.trim(), nomeUsuario: '', rodapeComanda: 'Obrigado e volte sempre!', motivosCancelamento: [...CONFIG_PADRAO.motivosCancelamento] });
    db.formas = formasIniciais(); db.canais = canaisIniciais().filter(c => c.nome !== 'Brendi'); db.turnos = turnosIniciais();
    estado.rascunho = null; estado.selecionado = null; salvar(); atualizarMarca(); irPara('categorias');
    avisar(`Pronto! Comece cadastrando as categorias e o cardápio do ${nome}.`);
    return null;
  }),
  pagarConta: el => {
    const c = buscarPor('contas', el.dataset.id); if (!c) return;
    c.pago = !c.pago; c.dataPagamento = c.pago ? hoje() : '';
    salvar(); renderizar(); avisar(c.pago ? `"${c.nome}" marcada como paga.` : 'Pagamento desfeito.');
  },
  lancarFixos: () => {
    const mes = f('contasMes', '') || mesDe(hoje());
    const [a, m] = mes.split('-').map(Number), ultimo = new Date(a, m, 0).getDate();
    const novos = db.custosFixos.filter(c => c.ativo && !db.contas.some(x => x.custoFixoId === c.id && mesDe(x.vencimento) === mes));
    if (!novos.length) return avisar(db.custosFixos.some(c => c.ativo) ? `Os custos fixos de ${nomeMes(mes)} já foram lançados.` : db.custosFixos.length ? 'Nenhum custo fixo ativo.' : 'Cadastre os custos fixos primeiro.', true);
    novos.forEach(c => db.contas.push({ id: novoId(), criadoEm: new Date().toISOString(), nome: c.nome, valor: c.valor, vencimento: `${mes}-${String(Math.min(Number(c.dia) || 1, ultimo)).padStart(2, '0')}`,
      categoria: c.categoria, tipoCusto: 'Fixo', fornecedorId: c.fornecedorId || '', pago: false, dataPagamento: '', forma: '', obs: '', custoFixoId: c.id }));
    salvar(); estado.filtros.contasAba = 'contas'; renderizar();
    avisar(`${novos.length} conta(s) de ${nomeMes(mes)} lançada(s): ${brl(soma(novos, c => c.valor))}.`);
  },
  apagarTudo: () => confirmar('Apagar tudo?', 'Todos os clientes, reservas, pedidos, caixas, pratos do cardápio, estoque, equipe, contas a pagar e lançamentos serão apagados <b>' + ondeFicamOsDados() + '</b>. As configurações, os bairros, as formas de pagamento, as categorias, os complementos, os canais, os cupons, os turnos, os fornecedores e os custos fixos são mantidos.', 'Apagar tudo', () => {
    const cfg = db.config, bairros = db.bairros, formas = db.formas, categorias = db.categorias, grupos = db.grupos, canais = db.canais, cupons = db.cupons, turnos = db.turnos, faixas = db.faixas, fornecedores = db.fornecedores, custosFixos = db.custosFixos; db = bancoVazio(); db.faixas = faixas; db.fornecedores = fornecedores; db.custosFixos = custosFixos; db.canais = canais; db.cupons = cupons; db.turnos = turnos; db.config = cfg; db.bairros = bairros; db.formas = formas; db.categorias = categorias; db.grupos = grupos;
    db.config.proximoNumero = 1; db.config.dataNumero = ''; estado.rascunho = null; estado.selecionado = null; salvar(); irPara('painel'); avisar('Dados apagados.');
  })
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-acao]');
  if (!el || el.disabled) return;
  // Clique num link (WhatsApp) dentro de uma linha clicável: deixa o link funcionar.
  if (e.target.closest('a') && el.contains(e.target.closest('a'))) return;
  const acao = ACOES[el.dataset.acao];
  if (acao) { e.preventDefault(); acao(el, e); }
});

// Fecha a janela ao clicar fora dela.
janela.addEventListener('click', e => { if (e.target === janela) { aoConfirmarJanela = null; janela.close(); } });

// Mudanças em filtros, configurações e situação da reserva.
// Campos do carrinho (Novo pedido): digitar atualiza só os totais, para não perder o foco.
function valorRasc(el) { return el.type === 'number' ? (el.value === '' ? 0 : arred(Number(el.value))) : el.value; }
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'paleta') { desenharPaleta(); return; }
  if (el.id === 'mtQtd' && montador) { lerMontador(); document.getElementById('mtPreco').textContent = brl(precoMontado(montador) * Math.max(1, montador.qtd || 1)); return; }
  if (el.dataset.rasc && el.tagName !== 'SELECT') {
    rasc()[el.dataset.rasc] = valorRasc(el);
    if (el.dataset.rasc === 'taxaEntrega') rasc().taxaManual = true;
    const t = document.getElementById('carrinhoTotais'); if (t) t.innerHTML = totaisCarrinhoHTML(rasc());
    const barra = document.querySelector('.barra-carrinho b'); if (barra) barra.textContent = brl(rasc().total);
  } else if (el.dataset.rascItem) {
    const i = rasc().itens[Number(el.dataset.i)]; if (i) i[el.dataset.rascItem] = el.value;
  } else if (el.dataset.rascEnd) {
    rasc().endereco[el.dataset.rascEnd] = el.value;
  } else if (el.id === 'buscaClienteRasc') {
    rasc().buscaCliente = el.value;
    document.getElementById('resultadosCliente').innerHTML = resultadosClienteHTML(el.value);
  }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (aoMudarMontador(el)) return;
  if (el.closest && el.closest('#formJanela') && el.tagName === 'SELECT') aplicarMostrarSe();
  if (el.dataset.configCheck) {
    if (['pinCancelar', 'pinDesconto'].includes(el.dataset.configCheck) && temPin() && !estado.pinLiberado) { el.checked = !el.checked; return; }
    db.config[el.dataset.configCheck] = el.checked; salvar(); desenharMenu(); return;
  }
  if (el.dataset.configTexto === 'pinGerente') {
    const v = el.value.trim();
    if (temPin() && !estado.pinLiberado) return;
    if (!v) return;
    if (!/^\d{4,8}$/.test(v)) { el.value = ''; return avisar('A senha deve ter de 4 a 8 números.', true); }
    db.config.pinGerente = v; estado.pinLiberado = true; salvar(); renderizar(); return avisar('Senha do gerente salva. Guarde bem: sem ela não dá para mudar estas opções.');
  }
  if (el.dataset.configTexto) {
    db.config[el.dataset.configTexto] = el.value.trim().replace(/\s+/g, ' '); salvar(); atualizarMarca(); return avisar('Salvo.');
  }
  if (el.dataset.configSel) { db.config[el.dataset.configSel] = el.value; salvar(); return avisar(el.value ? `Entregador padrão: ${nomePessoa(el.value)}.` : 'Sem entregador padrão.'); }
  if (el.dataset.configLista) {
    const vistos = new Set(), todos = el.value.split('\n').map(x => x.trim().replace(/\s+/g, ' ')).filter(x => x && !vistos.has(semAcento(x)) && vistos.add(semAcento(x)));
    const l = todos.slice(0, 30);
    db.config[el.dataset.configLista] = l; el.value = l.join('\n'); salvar();
    return avisar(todos.length > 30 ? `Lista salva só com os 30 primeiros (${todos.length - 30} ficaram de fora).` : 'Lista salva.', todos.length > 30);
  }
  if (el.dataset.rascEnd === 'bairroId') {
    const r = rasc(); r.endereco.bairroId = el.value; aplicarBairro(r); renderizar(); return;
  }
  if (el.dataset.rasc === 'usarCashback') { const r = rasc(); r.usarCashback = el.checked; calcularTotais(r); renderizar(); return; }
  if (el.dataset.rasc === 'distanciaKm') { const r = rasc(); r.distanciaKm = valorRasc(el); aplicarBairro(r); renderizar(); return; }
  if (el.dataset.configOpcao) { db.config[el.dataset.configOpcao] = el.value; salvar(); renderizar(); return avisar('Configuração salva.'); }
  if (el.dataset.rasc) {
    rasc()[el.dataset.rasc] = valorRasc(el);
    // Campos que mudam o que aparece no carrinho: redesenha o painel.
    if (el.tagName === 'SELECT') {
      if (el.dataset.rasc === 'forma2' && !el.value) rasc().valor2 = 0;
      renderizar();
    }
    return;
  }
  if (el.id === 'endSalvo' && el.value !== '') {
    const r = rasc(), x = enderecosDoCliente(buscarPor('clientes', r.clienteId))[Number(el.value)];
    if (x) { r.endereco = Object.fromEntries(CAMPOS_END.map(k => [k, x[k] || ''])); aplicarBairro(r); renderizar(); }
    return;
  }
  if (el.id === 'campo-clienteId') {
    // Mostra ou esconde o mini cadastro de cliente dentro da reserva.
    const bloco = document.getElementById('blocoNovoCliente');
    if (bloco) { bloco.hidden = el.value !== NOVO_CLIENTE; if (!bloco.hidden) document.getElementById('nc-nome').focus(); }
    return;
  }
  if (el.dataset.filtro) {
    estado.filtros[el.dataset.filtro] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value;
    renderizar();
  } else if (el.dataset.config) {
    const v = Number(el.value);
    const [g, k] = el.dataset.config.split('.');
    let erro = '';
    if (el.value === '' || !Number.isFinite(v) || v < 0) erro = 'Use um número maior ou igual a zero.';
    else if (g === 'taxas' && v > 100) erro = 'A taxa deve ficar entre 0 e 100%.';
    else if (g === 'prazos' && (!Number.isInteger(v) || v > 365)) erro = 'O prazo deve ser um número inteiro de dias (0 a 365).';
    else if (g.startsWith('tempo') && (!Number.isInteger(v) || v > 600)) erro = 'Use um número inteiro de minutos (0 a 600).';
    else if (g === 'descontoLivre' && temPin() && !estado.pinLiberado) { renderizar(); return; }
    else if (g === 'mesas' && (!Number.isInteger(v) || v > 500)) erro = 'Use um número inteiro de mesas (0 a 500).';
    else if (g === 'taxaServicoPct' && v > 30) erro = 'A taxa de serviço deve ficar entre 0 e 30%.';
    else if (g === 'descontoLivre' && v > 100) erro = 'O desconto livre deve ficar entre 0 e 100%.';
    else if (g === 'comandaVias' && (!Number.isInteger(v) || v < 1 || v > 3)) erro = 'Use de 1 a 3 cópias.';
    else if (g === 'cashbackPct' && v > 50) erro = 'O cashback deve ficar entre 0 e 50%.';
    else if (g === 'cashbackValidade' && (!Number.isInteger(v) || v > 3650)) erro = 'Use um número inteiro de dias.';
    else if (['pedidosFiel', 'diasEmRisco', 'diasPerdido'].includes(g) && (!Number.isInteger(v) || v < 1 || v > 3650)) erro = 'Use um número inteiro maior que zero.';
    else if (g === 'pedidosFiel' && v < 2) erro = 'Para ser fiel, o cliente precisa de pelo menos 2 pedidos.';
    else if (g === 'diasEmRisco' && v >= Number(db.config.diasPerdido)) erro = '"Em risco" precisa ser menor que "Perdido".';
    else if (g === 'diasPerdido' && v <= Number(db.config.diasEmRisco)) erro = '"Perdido" precisa ser maior que "Em risco".';
    if (erro) { avisar(erro, true); renderizar(); return; }
    if (k) db.config[g][k] = v; else db.config[g] = v;
    salvar(); avisar('Configuração salva.');
  } else if (el.dataset.acaoMudar === 'entregadorPedido') {
    const p = buscarPor('pedidos', el.dataset.id); if (!p) return;
    if (!el.value && p.status === 'Saiu para entrega') { renderizar(); return avisar('O pedido já saiu para entrega. Para tirar o entregador, volte o pedido para "Pronto" antes.', true); }
    p.entregadorId = el.value;
    if (p.tipo !== 'Delivery') p.valorEntregador = el.value ? valorEntregadorApp(p) : 0;
    salvar(); renderizar();
    avisar(el.value ? `Pedido nº ${numeroDe(p)}: entregador ${nomePessoa(el.value)}.` : `Pedido nº ${numeroDe(p)}: sem entregador.`);
  } else if (el.dataset.acaoMudar === 'statusReserva') {
    const r = buscarPor('reservas', el.dataset.id);
    if (!r) return;
    if (el.value !== 'Cancelada' && r.mesa) {
      const choque = db.reservas.find(x => x.id !== r.id && x.status !== 'Cancelada' && x.data === r.data && x.hora === r.hora && normMesa(x.mesa) === normMesa(r.mesa));
      if (choque) { avisar(`A mesa ${r.mesa} já está reservada nesse horário.`, true); renderizar(); return; }
    }
    r.status = el.value; salvar(); renderizar(); avisar(`Reserva: ${r.status}.`);
  }
});

// Busca do topo: filtra a lista da página atual enquanto você digita.
document.getElementById('busca').addEventListener('input', e => { estado.busca = e.target.value; renderizar(); });

// Confere se cada registro da cópia tem datas e valores válidos.
function validarCopia(d) {
  const ehData = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const ehNum = v => Number.isFinite(Number(v)) && v !== '' && v !== null;
  const regras = {
    clientes: x => typeof x.nome === 'string' && x.nome,
    reservas: x => ehData(x.data) && typeof x.hora === 'string' && ehNum(x.pessoas),
    cardapio: x => typeof x.nome === 'string' && ehNum(x.preco) &&
      [x.tamanhos, x.etapas, x.grupoIds].every(l => l === undefined || Array.isArray(l)) &&
      (x.tamanhos || []).every(t => t && typeof t === 'object' && typeof t.nome === 'string' && ehNum(t.preco)) &&
      (x.etapas || []).every(e => e && typeof e === 'object' && typeof e.nome === 'string'),
    estoque: x => typeof x.nome === 'string' && ehNum(x.quantidade),
    equipe: x => typeof x.nome === 'string' && x.nome,
    faltas: x => ehData(x.data) && x.funcionarioId,
    vendas: x => ehData(x.data) && ehNum(x.valor),
    recebiveis: x => ehData(x.dataPrevista) && ehNum(x.valor),
    bairros: x => typeof x.nome === 'string' && x.nome && ehNum(x.taxa),
    faixas: x => ehNum(x.ate) && ehNum(x.taxa),
    pedidos: x => ehData(x.data) && ehNum(x.total) && ehNum(x.numero) && typeof x.criadoEm === 'string' && TIPOS_PEDIDO.includes(x.tipo) && STATUS_PEDIDO.includes(x.status) &&
      Array.isArray(x.itens) && x.itens.every(i => i && typeof i === 'object' && typeof i.nome === 'string' && ehNum(i.preco) && ehNum(i.qtd)) &&
      Array.isArray(x.pagamentos || []) && (x.pagamentos || []).every(pg => pg && typeof pg.forma === 'string' && ehNum(pg.valor)),
    acertos: x => x.entregadorId && ehNum(x.total),
    formas: x => typeof x.nome === 'string' && x.nome && Array.isArray(x.usos || []) && ehNum(x.prazo || 0) && ehNum(x.taxa || 0),
    categorias: x => typeof x.nome === 'string' && x.nome,
    canais: x => typeof x.nome === 'string' && x.nome && Array.isArray(x.usos || []),
    turnos: x => typeof x.nome === 'string' && /^\d{2}:\d{2}$/.test(x.inicio) && /^\d{2}:\d{2}$/.test(x.fim),
    cupons: x => typeof x.codigo === 'string' && x.codigo && ehNum(x.valor) && Array.isArray(x.usos || []),
    grupos: x => typeof x.nome === 'string' && x.nome && Array.isArray(x.opcoes) && x.opcoes.every(o => o && typeof o === 'object' && typeof o.nome === 'string'),
    contas: x => typeof x.nome === 'string' && x.nome && ehData(x.vencimento) && ehNum(x.valor),
    fornecedores: x => typeof x.nome === 'string' && x.nome,
    custosFixos: x => typeof x.nome === 'string' && x.nome && ehNum(x.valor) && ehNum(x.dia),
    caixas: x => ehData(x.data) && typeof x.abertoEm === 'string' && ehNum(x.trocoInicial) && Array.isArray(x.movimentos || []) && (x.movimentos || []).every(m => m && typeof m === 'object' && ehNum(m.valor))
  };
  for (const [lista, ok] of Object.entries(regras)) {
    if (d[lista] === undefined && ['bairros', 'faixas', 'pedidos', 'acertos', 'formas', 'caixas', 'categorias', 'grupos', 'canais', 'cupons', 'turnos', 'contas', 'fornecedores', 'custosFixos'].includes(lista)) continue; // cópias antigas não têm
    if (!Array.isArray(d[lista])) throw new Error(`a lista "${lista}" está com formato inválido`);
    const i = d[lista].findIndex(x => !x || typeof x !== 'object' || !x.id || !ok(x));
    if (i >= 0) throw new Error(`registro ${i + 1} de "${lista}" está incompleto ou com data/valor inválido`);
  }
}

// Restaurar de uma cópia (.json).
document.getElementById('arquivoImportar').addEventListener('change', async e => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  try {
    const dados = JSON.parse(await arq.text());
    const listas = ['clientes', 'reservas', 'cardapio', 'estoque', 'equipe', 'faltas', 'vendas', 'recebiveis'];
    if (!dados || typeof dados !== 'object' || !listas.every(k => Array.isArray(dados[k]))) throw new Error('arquivo não parece uma cópia deste sistema');
    validarCopia(dados);
    confirmar('Restaurar cópia?', `A cópia tem ${dados.clientes.length} clientes, ${dados.reservas.length} reservas e ${dados.vendas.length} lançamentos. Ela vai <b>substituir</b> os dados atuais.`, 'Restaurar', () => {
      Guarda.gravarDb(CHAVE, { ...dados, versao: dados.versao || 1 });
      carregar(); salvar(); irPara('painel'); avisar('Cópia restaurada!');
    });
  } catch (err) { avisar('Não foi possível ler o arquivo: ' + err.message, true); }
});

// Dica (tooltip) do gráfico.
const dica = document.getElementById('dica');
document.addEventListener('mousemove', e => {
  const alvo = e.target.closest && e.target.closest('[data-dica]');
  if (!alvo) { dica.hidden = true; return; }
  dica.innerHTML = alvo.dataset.dica;
  dica.hidden = false;
  const x = Math.min(e.clientX + 14, window.innerWidth - dica.offsetWidth - 8);
  dica.style.left = x + 'px';
  dica.style.top = (e.clientY - dica.offsetHeight - 12) + 'px';
});

// Atalho: tecla "/" foca a busca.
document.addEventListener('keydown', e => {
  if (window.papelAtual && papelAtual() === 'bloqueado') return; // esperando o PIN: nenhum atalho funciona
  // Enter ou espaço num cartão focado (ex.: pedido no quadro) funciona como clique.
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-acao][tabindex]')) { e.preventDefault(); e.target.click(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!janela.open) abrirPaleta(); return; }
  if (document.getElementById('paleta') && document.activeElement && document.activeElement.id === 'paleta' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const itens = [...document.querySelectorAll('#paletaLista .paleta-item')], i = itens.findIndex(x => x.classList.contains('ativo'));
    if (!itens.length) return;
    const n = (i + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
    itens.forEach((x, k) => x.classList.toggle('ativo', k === n)); itens[n].scrollIntoView({ block: 'nearest' }); return;
  }
  if (e.key === '/' && !janela.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); document.getElementById('busca').focus(); }
});
// A cada minuto, atualiza o tempo dos pedidos no quadro (se ninguém estiver digitando).
setInterval(() => {
  if (estado.pagina === 'pedidos' && !janela.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) renderizar();
}, 60000);
window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (p && p !== estado.pagina) irPara(p); });
// Se outra aba mudar os dados, atualiza esta também.
window.addEventListener('storage', e => { if (e.key === CHAVE) { carregar(); renderizar(); } });

/* ---------- 16. Dados de exemplo (para você ver o CRM funcionando) ---------- */
function dadosDeExemplo() {
  const d = bancoVazio();
  const h = hoje();
  let semente = 7;
  const aleat = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const id = () => novoId();

  const clientes = [
    ['Mariana Costa', '(21) 98811-2233', 'mariana.costa@email.com', '1988-12-18', 'Instagram', 'Prefere mesa perto da fonte. Ama tiramisù.'],
    ['Ricardo Almeida', '(21) 99702-4411', 'ricardo.a@email.com', '1979-03-02', 'Indicação', 'Vinho tinto seco, sempre o Chianti.'],
    ['Fernanda e Paulo Souza', '(21) 98123-5566', '', '1990-07-21', 'Google', 'Vêm com 2 crianças: separar cadeirão.'],
    ['Juliana Martins', '(21) 97456-8899', 'ju.martins@email.com', '1995-12-29', 'Instagram', 'Alergia a camarão.'],
    ['Antônio Ferreira', '(21) 99234-7788', '', '1962-05-14', 'Passou na frente', 'Cliente da casa desde a inauguração.'],
    ['Camila Rocha', '(21) 98567-1122', 'camila.rocha@email.com', '1993-09-08', 'iFood', 'Conheceu pelo delivery. Vegetariana.'],
    ['Eduardo Lima', '(21) 99876-3344', 'edu.lima@email.com', '1985-01-25', 'Indicação', 'Faz reuniões de negócios no almoço.'],
    ['Patrícia Gomes', '(21) 98345-6677', '', '1971-12-05', 'Instagram', '']
  ].map(([nome, telefone, email, aniversario, origem, preferencias]) => ({ id: id(), nome, telefone, email, aniversario, origem, preferencias }));
  d.clientes = clientes;
  d.bairros = bairrosIniciais();
  d.faixas = faixasIniciais();
  d.categorias = categoriasIniciais();
  d.canais = canaisIniciais();
  d.turnos = turnosIniciais();
  d.cupons = [
    { id: id(), codigo: 'BEMVINDO10', tipoDesconto: '%', valor: 10, minimo: 0, validade: '', limite: 0, usos: ['Balcão', 'Delivery'], umPorCliente: true, primeiroPedido: true, ativo: true, descricao: 'Primeiro pedido de cliente novo' },
    { id: id(), codigo: 'PIZZA15', tipoDesconto: 'R$', valor: 15, minimo: 100, validade: somaDias(h, 20), limite: 50, usos: ['Delivery'], umPorCliente: false, primeiroPedido: false, ativo: true, descricao: 'Campanha do Instagram' }
  ];
  d.formas = formasIniciais(d.config);
  const enderecos = [
    ['Rua Doutor Franco Montoro', '69', '', 'Jardim Atlântico Central', 'Perto da praça'],
    ['Rua Dois', '14', 'Lote 3', 'Jardim Atlântico Oeste', ''],
    ['Avenida Carlos Marighella', '1200', 'Casa 2', 'Itaocaia', 'Em frente ao mercado'],
    ['Rua 46', '88', '', 'Recanto', ''],
    ['Estrada de Itaipuaçu', '501', '', 'Cajueiros', 'Portão verde'],
    ['Rua Cinco', '7', 'Quadra 12', 'Morada das Águias', ''],
    ['', '', '', '', ''],
    ['Rua Trinta e Dois', '250', '', 'São Bento', '']
  ];
  clientes.forEach((c, i) => {
    const [rua, numeroCasa, complemento, bairro, referencia] = enderecos[i];
    Object.assign(c, { rua, numeroCasa, complemento, referencia, bairroId: (d.bairros.find(b => b.nome === bairro) || {}).id || '' });
  });

  const resv = [
    [0, 0, '20:00', 2, '7', 'Confirmada', 'Jantar romântico'], [1, 0, '20:30', 4, '12', 'Confirmada', ''],
    [2, 0, '19:30', 5, 'Varanda 2', 'Pendente', 'Família'], [3, 1, '21:00', 2, '4', 'Confirmada', 'Aniversário'],
    [4, 2, '13:00', 3, '10', 'Pendente', ''], [6, 3, '12:30', 6, '15', 'Confirmada', 'Negócios'],
    [5, 5, '20:00', 8, 'Salão VIP', 'Pendente', 'Aniversário'], [7, -2, '20:00', 2, '7', 'Concluída', ''],
    [0, -9, '21:00', 2, '3', 'Concluída', ''], [1, -5, '20:00', 3, '12', 'Cancelada', ''], [4, -14, '13:00', 2, '10', 'Concluída', '']
  ];
  d.reservas = resv.map(([c, dia, hora, pessoas, mesa, status, ocasiao]) => ({ id: id(), clienteId: clientes[c].id, data: somaDias(h, dia), hora, pessoas, mesa, status, ocasiao, obs: '' }));

  d.cardapio = [
    ['Bruschetta da Nonna', 'Entradas', 32, 'Pão italiano, tomate, manjericão e azeite extravirgem.', true],
    ['Burrata com tomates confit', 'Entradas', 58, 'Burrata cremosa, pesto e torradas.', true],
    ['Antepasto Di Itália', 'Entradas', 69, 'Seleção de frios, queijos, azeitonas e berinjela.', true],
    ['Fettuccine Alfredo', 'Massas', 64, 'Massa fresca ao molho de manteiga e parmesão.', true],
    ['Spaghetti alla Carbonara', 'Massas', 68, 'Guanciale, pecorino, gema e pimenta-do-reino.', true],
    ['Lasanha à Bolonhesa', 'Massas', 72, 'Camadas de massa fresca, ragù e bechamel.', true],
    ['Pizza Margherita', 'Pizzas', 62, 'Molho de tomate, muçarela de búfala e manjericão.', true],
    ['Pizza Calabresa', 'Pizzas', 59, 'Calabresa artesanal, cebola roxa e azeitonas.', true],
    ['Pizza Quattro Formaggi', 'Pizzas', 68, 'Muçarela, gorgonzola, parmesão e provolone.', false],
    ['Pizza Portuguesa', 'Pizzas', 64, 'Presunto, ovo, cebola, ervilha e azeitonas.', true],
    ['Pizza Frango com Catupiry', 'Pizzas', 61, 'Frango desfiado e Catupiry original.', true],
    ['Refrigerante lata', 'Bebidas', 7, '350 ml: Coca-Cola, Guaraná ou Sprite.', true],
    ['Combo Pizza + Refri', 'Combos', 69.9, 'Uma pizza grande de 1 sabor e um refrigerante lata.', true],
    ['Risoto de Funghi', 'Risotos', 78, 'Arroz arbóreo, funghi secchi e parmesão.', true],
    ['Filé ao Molho Madeira', 'Carnes', 89, 'Medalhão de filé com fettuccine na manteiga.', true],
    ['Tiramisù', 'Sobremesas', 29, 'Clássico italiano com café e mascarpone.', true],
    ['Panna Cotta', 'Sobremesas', 26, 'Com calda de frutas vermelhas.', true],
    ['Água com gás', 'Bebidas', 7, '500 ml.', true],
    ['Chianti DOCG (garrafa)', 'Vinhos', 149, 'Toscana, Sangiovese.', true]
  ].map(([nome, categoria, preco, descricao, disponivel]) => ({ id: id(), nome, categoria, preco, descricao, disponivel, tipoProduto: 'Simples', tamanhos: [], regraSabores: 'media', etapas: [], grupoIds: [] }));
  // Exemplos de produtos configuráveis: grupos de complementos, pizzas com tamanhos (meio a meio na grande) e um combo.
  d.grupos = [
    ['Borda recheada', 0, 1, [['Catupiry', 12], ['Cheddar', 12], ['Chocolate', 15]]],
    ['Ponto da carne', 1, 1, [['Mal passado', 0], ['Ao ponto', 0], ['Bem passado', 0]]],
    ['Adicionais', 0, 3, [['Parmesão extra', 6], ['Bacon', 8], ['Cogumelos', 9]]]
  ].map(([nome, min, max, ops]) => ({ id: id(), nome, min, max, ativo: true, opcoes: ops.map(([n, preco]) => ({ nome: n, preco })) }));
  const [gBorda, gPonto, gAdic] = d.grupos;
  // Complementos ligados à categoria: valem para todos os pratos dela.
  [['Pizzas', gBorda], ['Carnes', gPonto], ['Massas', gAdic]].forEach(([nome, g]) => { const c = d.categorias.find(x => x.nome === nome); if (c) c.grupoIds = [g.id]; });
  d.cardapio.forEach(p => {
    if (p.categoria === 'Pizzas') {
      p.tamanhos = [{ nome: 'Média', preco: p.preco - 14, sabores: 1 }, { nome: 'Grande', preco: p.preco, sabores: 2 }];
      p.preco = p.preco - 14;
    }
    if (p.categoria === 'Combos') { p.tipoProduto = 'Combo'; p.etapas = [{ nome: 'Pizza grande', categoria: 'Pizzas', min: 1, max: 1 }, { nome: 'Bebida', categoria: 'Bebidas', min: 1, max: 1 }]; }
  });

  d.estoque = [
    ['Farinha tipo 00', 'Massas e farinhas', 'kg', 42, 20, 9.8, 'Distribuidora Molino'],
    ['Muçarela de búfala', 'Laticínios', 'kg', 3.5, 5, 68, 'Laticínios Serra'],
    ['Parmesão', 'Laticínios', 'kg', 6, 3, 89, 'Laticínios Serra'],
    ['Creme de leite', 'Laticínios', 'L', 12, 6, 14, 'Atacadão'],
    ['Filé mignon', 'Carnes', 'kg', 8, 6, 79, 'Açougue Central'],
    ['Guanciale', 'Carnes', 'kg', 0, 1, 120, 'Empório Itália'],
    ['Tomate italiano', 'Hortifrúti', 'kg', 15, 10, 8.5, 'CEASA'],
    ['Manjericão fresco', 'Hortifrúti', 'pct', 4, 6, 4, 'CEASA'],
    ['Polpa de tomate San Marzano', 'Molhos e conservas', 'un', 30, 12, 18, 'Empório Itália'],
    ['Arroz arbóreo', 'Massas e farinhas', 'kg', 10, 5, 32, 'Empório Itália'],
    ['Azeite extravirgem', 'Molhos e conservas', 'L', 5, 4, 62, 'Empório Itália'],
    ['Chianti DOCG', 'Vinhos', 'garrafa', 14, 6, 82, 'Importadora Vino'],
    ['Água com gás 500 ml', 'Bebidas', 'un', 96, 48, 1.9, 'Atacadão'],
    ['Embalagem de pizza', 'Descartáveis', 'un', 60, 100, 1.2, 'Embalagens RJ']
  ].map(([nome, categoria, unidade, quantidade, minimo, custo, fornecedor]) => ({ id: id(), nome, categoria, unidade, quantidade, minimo, custo, fornecedor }));

  d.equipe = [
    ['Giovanni Rossi', 'Gerente', 'Funcionário fixo', '(21) 99111-2020', 4800, '2021-03-01'],
    ['Lúcia Batista', 'Maître', 'Funcionário fixo', '(21) 99222-3030', 3600, '2022-01-10'],
    ['Marcos Vieira', 'Garçom', 'Funcionário fixo', '(21) 99333-4040', 2100, '2023-05-15'],
    ['Ana Clara Dias', 'Garçom', 'Prestador de serviço', '(21) 99444-5050', 150, '2025-11-01'],
    ['Rafael Nunes', 'Garçom', 'Prestador de serviço', '(21) 99555-6060', 150, '2026-02-20'],
    ['Sérgio Pacheco', 'Pizzaiolo', 'Funcionário fixo', '(21) 99666-7070', 3200, '2021-03-01'],
    ['Teresa Moura', 'Cozinheiro(a)', 'Funcionário fixo', '(21) 99777-8080', 3000, '2022-08-01'],
    ['Diego Santana', 'Maître', 'Prestador de serviço', '(21) 99888-9090', 220, '2026-06-01'],
    ['Matheus Lima', 'Entregador', 'Prestador de serviço', '(21) 99123-4567', 70, '2025-09-01'],
    ['Cícero Alves', 'Entregador', 'Prestador de serviço', '(21) 99765-4321', 70, '2026-01-15']
  ].map(([nome, cargo, vinculo, telefone, valor, inicio]) => ({ id: id(), nome, cargo, vinculo, telefone, valor, inicio, documento: '', pix: '', ativo: true }));

  const eq = d.equipe;
  d.faltas = [
    [2, -3, 'Atraso', 'Chegou 35 min atrasado (ônibus).'], [3, -6, 'Falta', 'Não avisou.'],
    [6, -10, 'Falta justificada', 'Atestado médico.'], [4, -1, 'Saída antecipada', 'Problema familiar.'],
    [2, -35, 'Falta', '']
  ].map(([p, dia, tipo, obs]) => ({ id: id(), funcionarioId: eq[p].id, data: somaDias(h, dia), tipo, obs }));

  d.pedidos = pedidosDeExemplo(d);

  // Faturamento: um lançamento por forma de pagamento em cada dia aberto (terça a domingo).
  const prazos = d.config.prazos, taxas = d.config.taxas;
  for (let i = 420; i >= 0; i--) {
    const dia = somaDias(h, -i);
    const sem = deISO(dia).getDay();
    if (sem === 1) continue; // segunda: fechado
    const fds = sem === 0 || sem === 5 || sem === 6 ? 1.7 : 1;
    const sazonal = 1 + 0.12 * Math.sin((deISO(dia).getMonth() / 12) * Math.PI * 2);
    const base = 2600 * fds * sazonal;
    const partes = [['Salão', 'Crédito', 0.36], ['Salão', 'Débito', 0.16], ['Salão', 'Pix', 0.14], ['Salão', 'Dinheiro', 0.05], ['iFood', 'Repasse iFood', 0.17], ['99Food', 'Repasse 99Food', 0.07], ['Delivery próprio', 'Pix', 0.05]];
    for (const [canal, forma, peso] of partes) {
      const valor = arred(base * peso * (0.75 + aleat() * 0.5));
      d.vendas.push({ id: id(), data: dia, canal, forma, valor, obs: '' });
    }
  }
  // Gera os pagamentos a receber (como o app faz a cada lançamento).
  const db0 = db; db = d;
  d.pedidos.filter(p => p.status === 'Finalizado').forEach(p => finalizarPedido(p));
  d.vendas.forEach(sincronizarRecebivel);
  caixasDeExemplo(d, eq);
  db = db0;
  // O que já passou da data é considerado recebido, menos dois atrasados de propósito.
  let atrasadosDeProposito = 0;
  d.recebiveis.forEach(r => {
    if (r.dataPrevista < h) {
      if (atrasadosDeProposito < 2 && r.origem === 'iFood' && diasEntre(r.dataPrevista, h) <= 3) { atrasadosDeProposito++; return; }
      r.recebido = true; r.dataRecebido = r.dataPrevista;
    }
  });
  // Mantém só os últimos 120 dias de recebidos para o arquivo não ficar enorme.
  d.recebiveis = d.recebiveis.filter(r => !r.recebido || r.dataPrevista >= somaDias(h, -120));
  // Contas a pagar de exemplo: fornecedores, custos fixos lançados e compras (~30% das vendas).
  d.fornecedores = [['Distribuidora Bella Massa', 'Insumos e mercadorias', 'Entrega às terças e sextas'], ['Laticínios Serra Verde', 'Insumos e mercadorias', ''],
    ['Adega Mar & Vinho', 'Bebidas', ''], ['Embalagens Maricá', 'Embalagens', 'Pedido mínimo R$ 300'], ['Gás Itaipuaçu', 'Gás', '']]
    .map(([nome, categoria, obs], i) => ({ id: id(), nome, telefone: `(21) 9${8800 + i}-${1000 + i * 37}`, categoria, obs }));
  const forn = nome => d.fornecedores.find(x => x.nome.startsWith(nome)).id;
  d.custosFixos = [['Aluguel', 'Aluguel', 8500, 5], ['Salários e encargos', 'Salários e encargos', 14200, 5], ['Água e luz', 'Água e luz', 2300, 12],
    ['Internet e telefone', 'Internet e telefone', 220, 15], ['Sistemas e assinaturas', 'Sistemas e assinaturas', 540, 10], ['Contador', 'Contador', 900, 10]]
    .map(([nome, categoria, valor, dia]) => ({ id: id(), nome, categoria, valor, dia, fornecedorId: '', ativo: true }));
  d.contas = [];
  [mesDe(somaDias(h.slice(0, 8) + '01', -1)), mesDe(h)].forEach(mes => {
    const [a, m] = mes.split('-').map(Number), ultimo = new Date(a, m, 0).getDate();
    d.custosFixos.forEach(c => { const venc = `${mes}-${String(Math.min(c.dia, ultimo)).padStart(2, '0')}`; d.contas.push({ id: id(), nome: c.nome, valor: c.valor, vencimento: venc, categoria: c.categoria, tipoCusto: 'Fixo', fornecedorId: '', pago: venc < h, dataPagamento: venc < h ? venc : '', forma: 'Pix', obs: '', custoFixoId: c.id }); });
    const vendasMes = soma(d.vendas.filter(v => mesDe(v.data) === mes), v => v.valor);
    [['Compra de massas e farinha', 'Distribuidora', 'Insumos e mercadorias', 0.12], ['Queijos e laticínios', 'Laticínios', 'Insumos e mercadorias', 0.1], ['Vinhos e refrigerantes', 'Adega', 'Bebidas', 0.06],
      ['Caixas de pizza e embalagens', 'Embalagens', 'Embalagens', 0.02], ['Botijões de gás', 'Gás', 'Gás', 0.015]].forEach(([nome, f0, categoria, pct], i) => {
      const dia = Math.min(ultimo, 3 + i * 5), venc = `${mes}-${String(dia).padStart(2, '0')}`;
      d.contas.push({ id: id(), nome, valor: arred(Math.max(150, vendasMes * pct)), vencimento: venc, categoria, tipoCusto: '', fornecedorId: forn(f0), pago: venc < somaDias(h, -1), dataPagamento: venc < somaDias(h, -1) ? venc : '', forma: 'Boleto', obs: '' });
    });
  });
  void prazos; void taxas;
  return d;
}

// Caixas dos últimos dias (fechados, alguns com diferença, como acontece na vida real) e o de hoje aberto.
function caixasDeExemplo(d, eq) {
  const h = hoje(), quem = [eq[0].nome, eq[1].nome];
  const hora = (dia, hh, mm) => { const x = deISO(dia); x.setHours(hh, mm, 0, 0); return x.toISOString(); };
  const difs = [0, -12.5, 0, 4, -112.59, 0, -3.2, 0, 0];
  let k = 0;
  for (let i = 9; i >= 0; i--) {
    const dia = somaDias(h, -i);
    if (deISO(dia).getDay() === 1) continue; // segunda: fechado
    const cx = { id: novoId(), criadoEm: hora(dia, 11, 0), data: dia, abertoEm: hora(dia, 11, 0), responsavel: quem[k % 2], trocoInicial: 100, movimentos: [], fechadoEm: '' };
    if (k % 3 === 1) cx.movimentos.push({ id: novoId(), tipo: 'Sangria', valor: 150, motivo: 'Pagamento do gás', em: hora(dia, 15, 20) });
    if (k % 4 === 2) cx.movimentos.push({ id: novoId(), tipo: 'Reforço', valor: 50, motivo: 'Troco extra', em: hora(dia, 19, 5) });
    d.caixas.push(cx);
    d.vendas.filter(v => v.data === dia).forEach(v => { v.caixaId = cx.id; });
    if (i > 0) {
      const linhas = esperadoCaixa(cx), dif = difs[k % difs.length];
      cx.esperado = {}; cx.contado = {};
      linhas.forEach(l => { cx.esperado[l.forma] = l.esperado; cx.contado[l.forma] = arred(l.esperado + (l.forma === nomeDinheiro() ? dif : 0)); });
      Object.assign(cx, { vendido: arred(soma(vendasDoCaixa(cx), v => v.valor)), fechadoEm: hora(dia, 23, 40), responsavelFechamento: quem[k % 2], obs: dif < -50 ? 'Diferença grande: conferir comandas do salão.' : '' });
    }
    k++;
  }
}

// Pedidos de exemplo: alguns no quadro agora e outros já encerrados nos últimos dias.
function pedidosDeExemplo(d) {
  const agora = Date.now(), min = 60000;
  const cli = d.clientes, ent = d.equipe.filter(p => p.cargo === 'Entregador');
  const prato = nome => d.cardapio.find(p => p.nome === nome);
  const item = (nome, qtd, obs = '') => { const p = prato(nome); return { pratoId: p.id, nome: p.nome, preco: p.preco, qtd, obs }; };
  const lista = [];
  let numero = 1;
  const novo = (o) => {
    const criado = new Date(o.criado);
    const data = isoDe(criado);
    const b = o.cliente !== undefined && o.tipo === 'Delivery' ? d.bairros.find(x => x.id === cli[o.cliente].bairroId) : null;
    const p = {
      id: novoId(), numero: o.numero || numero++, data, criadoEm: criado.toISOString(), tipo: o.tipo, status: o.status,
      clienteId: o.cliente !== undefined ? cli[o.cliente].id : '', nomeAvulso: o.nomeAvulso || '', telefoneAvulso: '',
      endereco: o.cliente !== undefined && o.tipo === 'Delivery' ? { rua: cli[o.cliente].rua, numeroCasa: cli[o.cliente].numeroCasa, complemento: cli[o.cliente].complemento, referencia: cli[o.cliente].referencia, bairroId: cli[o.cliente].bairroId } : null,
      itens: o.itens, taxaEntrega: b ? b.taxa : 0, valorEntregador: b ? (Number(b.valorEntregador) > 0 ? b.valorEntregador : b.taxa) : 0,
      desconto: 0, acrescimo: 0, motivoAjuste: '', trocoPara: o.troco || 0, entregadorId: o.ent !== undefined ? ent[o.ent].id : '',
      obs: o.obs || '', motivoCancelamento: o.motivo || '', horarios: {}, vendaIds: [], acertoId: '',
      canal: ehApp(o.tipo) ? o.tipo : o.canal || (o.tipo === 'Balcão' ? 'Presencial' : ['WhatsApp', 'Brendi', 'Telefone', 'Brendi', 'WhatsApp'][numero % 5])
    };
    calcularTotais(p);
    p.pagamentos = [{ forma: o.forma, valor: p.total }];
    p.prometidoPara = new Date(criado.getTime() + (p.tipo === 'Delivery' ? d.config.tempoEntrega : d.config.tempoRetirada) * min).toISOString();
    // Horários de cada etapa, espaçados alguns minutos.
    const passos = p.status === 'Cancelado' ? ['Em preparo', 'Cancelado'] : STATUS_PEDIDO.slice(0, STATUS_PEDIDO.indexOf(p.status) + 1).filter(st => st !== 'Saiu para entrega' || p.tipo === 'Delivery');
    passos.forEach((st, i) => { p.horarios[st] = new Date(Math.min(agora, criado.getTime() + i * 12 * min)).toISOString(); });
    lista.push(p);
  };
  // Encerrados nos últimos 30 dias (para os relatórios terem o que mostrar).
  let semente = 3;
  const aleat = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const nomes = ['Spaghetti alla Carbonara', 'Pizza Margherita', 'Pizza Calabresa', 'Lasanha à Bolonhesa', 'Fettuccine Alfredo', 'Risoto de Funghi', 'Tiramisù', 'Água com gás'];
  for (let dia = 30; dia >= 1; dia--) {
    const base = new Date(); base.setDate(base.getDate() - dia); base.setHours(19, 0, 0, 0);
    if (base.getDay() === 1) continue; // segunda: fechado
    numero = 1;
    const n = 2 + Math.floor(aleat() * 4);
    for (let k = 0; k < n; k++) {
      const tipo = ['Delivery', 'Delivery', 'Balcão', 'iFood'][Math.floor(aleat() * 4)];
      const c = Math.floor(aleat() * 6);
      const itens = [item(nomes[Math.floor(aleat() * 6)], 1 + Math.floor(aleat() * 2))];
      if (aleat() > 0.5) itens.push(item(nomes[6 + Math.floor(aleat() * 2)], 1));
      const cancelado = aleat() > 0.93;
      novo({ criado: base.getTime() + k * 25 * min - (k % 3 === 1 ? 6.5 * 60 * min : 0), tipo, status: cancelado ? 'Cancelado' : 'Finalizado', motivo: cancelado ? 'Cliente desistiu' : '',
        cliente: tipo === 'Balcão' ? undefined : c, nomeAvulso: tipo === 'Balcão' ? 'Balcão' : '', itens,
        forma: tipo === 'iFood' ? 'Repasse iFood' : ['Pix', 'Dinheiro', 'Crédito', 'Débito'][Math.floor(aleat() * 4)], ent: tipo === 'Delivery' ? Math.floor(aleat() * 2) : undefined });
    }
  }
  // De hoje: o quadro já aparece com pedidos em cada coluna.
  numero = 1;
  const hj = [
    { m: 95, tipo: 'Delivery', status: 'Finalizado', cliente: 1, itens: [item('Pizza Margherita', 1), item('Água com gás', 2)], forma: 'Pix', ent: 0 },
    { m: 80, tipo: 'Balcão', status: 'Finalizado', nomeAvulso: 'Seu Jorge', itens: [item('Lasanha à Bolonhesa', 1)], forma: 'Débito' },
    { m: 62, tipo: 'Delivery', status: 'Entregue', cliente: 0, itens: [item('Spaghetti alla Carbonara', 2), item('Tiramisù', 1)], forma: 'Dinheiro', troco: 200, ent: 0 },
    { m: 48, tipo: 'Delivery', status: 'Saiu para entrega', cliente: 3, itens: [item('Pizza Calabresa', 1)], forma: 'Crédito', ent: 1, obs: 'Levar a maquininha' },
    { m: 44, tipo: 'iFood', status: 'Saiu para entrega', cliente: 5, itens: [item('Risoto de Funghi', 1)], forma: 'Repasse iFood', ent: 0 },
    { m: 31, tipo: 'Delivery', status: 'Pronto', cliente: 2, itens: [item('Lasanha à Bolonhesa', 2), item('Panna Cotta', 2)], forma: 'Pix' },
    { m: 22, tipo: 'Balcão', status: 'Pronto', nomeAvulso: 'Marcela', itens: [item('Pizza Margherita', 1)], forma: 'Dinheiro' },
    { m: 12, tipo: 'Delivery', status: 'Em preparo', cliente: 4, itens: [item('Filé ao Molho Madeira', 1), item('Bruschetta da Nonna', 1, 'sem alho')], forma: 'Dinheiro', troco: 150 },
    { m: 6, tipo: '99Food', status: 'Em preparo', cliente: 7, itens: [item('Fettuccine Alfredo', 1)], forma: 'Repasse 99Food' },
    { m: 3, tipo: 'Delivery', status: 'Em preparo', cliente: 6, itens: [item('Pizza Calabresa', 2)], forma: 'Pix', obs: 'Sem cebola numa delas' }
  ];
  // Cliente 6 não tem endereço no exemplo: usa um avulso.
  hj.forEach(o => novo({ ...o, criado: agora - o.m * min }));
  const semEnd = lista[lista.length - 1];
  semEnd.endereco = { rua: 'Rua Vinte', numeroCasa: '33', complemento: '', referencia: '', bairroId: d.bairros.find(b => b.nome === 'Bosque').id };
  d.config.dataNumero = hoje(); d.config.proximoNumero = hj.length + 1;
  // Entregas de mais de uma semana atrás já foram acertadas (pagas).
  const limite = somaDias(hoje(), -7);
  ent.forEach(pe => {
    const ps = lista.filter(p => p.entregadorId === pe.id && p.status === 'Finalizado' && p.data < limite);
    if (!ps.length) return;
    const dias = new Set(ps.map(p => p.data)).size;
    const porEntrega = arred(soma(ps, p => p.valorEntregador)), diarias = dias * pe.valor;
    const dinheiro = arred(soma(ps.filter(p => p.tipo === 'Delivery'), p => soma(p.pagamentos.filter(x => x.forma === 'Dinheiro'), x => x.valor)));
    const a = { id: novoId(), criadoEm: new Date(Date.now() - 7 * 86400000).toISOString(), entregadorId: pe.id, de: ps[0].data, ate: ps[ps.length - 1].data, entregas: ps.length, porEntrega, dias, diasPagos: [...new Set(ps.map(p => p.data))], diarias, dinheiroEmMaos: dinheiro, total: arred(porEntrega + diarias - dinheiro), pedidoIds: ps.map(p => p.id) };
    d.acertos.push(a);
    ps.forEach(p => { p.acertoId = a.id; });
  });
  return lista;
}

// Nome de quem está usando agora (login ou PIN do balcão). Fica gravado no pedido em "lancadoPor".
function quemEstaUsando() {
  const o = window.pedidoDoCelular || window.operadorAtual || window.usuarioAtual; // pedidoDoCelular: ver js/rede.js
  return o ? o.nome : '';
}

// Texto usado nos avisos de apagar: com banco online, apagar vale para todos os aparelhos.
function ondeFicamOsDados() { return window.Nuvem && Nuvem.ativo ? 'de todos os aparelhos (banco online)' : 'deste navegador'; }

/* ---------- 17. Início ---------- */
// Com login, quem chama iniciarCRM() é o js/entrada-crm.js, depois de baixar os dados do banco.
let crmIniciado = false;
function iniciarCRM() {
  if (crmIniciado) return;
  crmIniciado = true;
  document.querySelectorAll('[data-ico]').forEach(el => { el.outerHTML = ico(el.dataset.ico); });
  carregar();
  irPara(location.hash.slice(1) || 'painel');
}
if (!window.CRM_ESPERAR_LOGIN) iniciarCRM();
