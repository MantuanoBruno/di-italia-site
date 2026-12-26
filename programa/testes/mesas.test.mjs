// Mesas: conta que vai recebendo itens, transferência, estorno, fechamento e dois computadores na mesma mesa.
import assert from 'node:assert/strict';
import { comPrograma, crmAberto, entrar, esperar } from './apoio.mjs';

async function preparar(banco, abrir, config = {}) {
  const g = (t, o) => banco.gravar(t, o.id, o);
  g('categorias', { id: 'c1', nome: 'Massas', emoji: '🍝', setor: 'Cozinha', ordem: 1, grupoIds: [] });
  g('categorias', { id: 'c2', nome: 'Bebidas', emoji: '🥤', setor: 'Bar', ordem: 2, grupoIds: [] });
  g('cardapio', { id: 'p4', nome: 'Lasanha', codigoCurto: 4, categoria: 'Massas', preco: 50, disponivel: true });
  g('cardapio', { id: 'p20', nome: 'Guaraná', codigoCurto: 20, categoria: 'Bebidas', preco: 8, disponivel: true });
  g('formas', { id: 'f1', nome: 'Dinheiro', usos: ['Balcão', 'Delivery'], ativo: true, dinheiro: true, conferir: true, prazo: 0, taxa: 0 });
  g('formas', { id: 'f2', nome: 'Pix', usos: ['Balcão', 'Delivery'], ativo: true, conferir: true, prazo: 0, taxa: 0 });
  g('caixas', { id: 'cx1', data: new Date().toLocaleDateString('sv'), abertoEm: new Date().toISOString(), responsavel: 'Teste', trocoInicial: 100, movimentos: [], fechadoEm: '' });
  banco.gravar('config', 'config', { nomeRestaurante: 'Cantina Teste', nomeUsuario: 'Teste', mesas: 12, ...config });
  const { tela, ...resto } = await abrir();
  await entrar(tela);
  await tela.evaluate(() => { window.papeis = []; imprimir = l => papeis.push(...l.map(x => x.html)); irPara('mesas'); });
  return { tela, ...resto };
}
const conta = (tela, mesa) => tela.evaluate(m => structuredClone(Mesas.contaDa(m) || null), mesa);
const resumo = p => p.itens.map(i => [i.nome, i.qtd]);
// Lança pela tela: toca na mesa, nos pratos e em "Lançar na mesa".
async function lancar(tela, mesa, pratos, pessoas) {
  await tela.click(`.mapa-mesas [aria-label^="Mesa ${mesa},"]`);
  if (await tela.isVisible('[data-acao="mesaLancar"]')) await tela.click('[data-acao="mesaLancar"]');
  if (pessoas) await tela.fill('[data-rasc="pessoas"]', String(pessoas));
  for (const p of pratos) await tela.click(`.prato-add[data-id="${p}"]`);
  await tela.click('[data-acao="confirmarPedido"]');
  await tela.waitForSelector('.mapa-mesas');
}
const ok = tela => tela.click('#janelaOk');
const erro = tela => tela.innerText('#janelaErro');

comPrograma('fecha a mesa com itens transferidos e um estorno, com o valor certo no caixa', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir, { pinGerente: '4321', imprimirAoConfirmar: true });
  await lancar(tela, 5, ['p4', 'p4', 'p20', 'p20', 'p20'], 4);
  await lancar(tela, 5, ['p4']);
  let p = await conta(tela, 5);
  assert.deepEqual([p.itens.length, p.pessoas, p.subtotal, p.taxaServico, p.total], [3, 4, 174, 17.4, 191.4]);
  // Só o que é novo sai para o preparo: 2 papéis no primeiro lançamento (Cozinha e Bar) e 1 no segundo.
  await esperar(() => tela.evaluate(() => papeis.length === 3));
  assert.match(await tela.evaluate(() => papeis[2]), /MESA 5[\s\S]*1x Lasanha/);

  // Transfere 2 guaranás para a mesa 8, que estava livre.
  await tela.click('[data-acao="mesaTransferir"]');
  await tela.fill('.linha-transferir:has-text("Guaraná") input', '2');
  await tela.fill('#mesaDestino', '08');
  await ok(tela);
  assert.deepEqual(resumo(await conta(tela, 8)), [['Guaraná', 2]]);
  assert.equal((await conta(tela, 8)).itens[0].deMesa, '5');

  // Estorno: motivo e senha do gerente são obrigatórios.
  await tela.click('.item-mini:has-text("Lasanha") [data-acao="mesaEstornar"] >> nth=0');
  await ok(tela);
  assert.match(await erro(tela), /motivo/);
  await tela.selectOption('#estMotivo', 'Demora no preparo');
  await ok(tela);
  assert.match(await erro(tela), /Senha do gerente/);
  await tela.fill('#pinGerente', '4321');
  await ok(tela);
  p = await conta(tela, 5);
  assert.deepEqual([p.subtotal, p.total], [108, 118.8]);
  assert.match(await tela.innerText('.estornado'), /Lasanha[\s\S]*Demora no preparo[\s\S]*senha do gerente/);
  await esperar(() => tela.evaluate(() => /CANCELAR/.test(papeis.at(-1))));

  // Conta parcial: papel com serviço e valor por pessoa; a mesa muda de cor.
  await tela.click('[data-acao="imprimirPedido"][data-via="conta"]');
  assert.match(await tela.evaluate(() => papeis.at(-1)), /CONFERÊNCIA[\s\S]*2x Lasanha[\s\S]*Serviço[\s\S]*118,80[\s\S]*Por pessoa \(4\)[\s\S]*29,70/);
  await tela.waitForSelector('.cartao-mesa.conta');

  // O cliente recusa a taxa e paga metade no Pix; no dinheiro há troco.
  await tela.click('[data-acao="mesaFechar"]');
  await tela.click('[data-fc="servico"]');
  await tela.click('[data-acao="mesaPagMais"]');
  await tela.fill('[data-fc="valor"][data-n="1"]', '60');
  await tela.fill('[data-fc="recebido"]', '40');
  await ok(tela);
  assert.match(await erro(tela), /menor que/);
  await tela.fill('[data-fc="recebido"]', '50');
  assert.match(await tela.innerText('#fcTotais'), /108,00[\s\S]*Troco[\s\S]*2,00/);
  await ok(tela);
  await tela.waitForSelector('#janela', { state: 'hidden' });
  const f = await tela.evaluate(() => ({ p: db.pedidos.find(x => x.mesa === '5'), v: db.vendas.map(x => [x.forma, x.valor, x.canal, x.caixaId]), esperado: esperadoCaixa(caixaAberto()).map(x => [x.forma, x.esperado]) }));
  assert.deepEqual([f.p.status, f.p.total, f.p.taxaServico], ['Finalizado', 108, 0]);
  assert.deepEqual(f.v, [['Dinheiro', 48, 'Salão', 'cx1'], ['Pix', 60, 'Salão', 'cx1']]);
  assert.deepEqual(f.esperado, [['Dinheiro', 148], ['Pix', 60]]);

  // Reabrir desfaz o recebimento e pede a senha.
  await tela.click('[data-acao="voltarPedido"]');
  await tela.fill('#pinGerente', '4321');
  await ok(tela);
  assert.equal((await conta(tela, 5)).total, 108);
  assert.equal(await tela.evaluate(() => db.vendas.length), 0);
  await esperar(() => [...banco.registros.values()].some(r => r.tipo === 'pedidos' && r.dados.mesa === '5' && r.dados.status === 'Em preparo' && r.dados.historico.some(h => h.texto === 'Conta reaberta')));
});

comPrograma('juntar, trocar de mesa, dividir por pessoa, desconto e mesa vazia', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir, { pinGerente: '4321' });
  await lancar(tela, 1, ['p4'], 2);
  await lancar(tela, 2, ['p20'], 1);
  // Mesa 2 vai para a 1 (ocupada): as contas viram uma, e não conta como cancelamento.
  await tela.click('[data-acao="mesaTrocar"]');
  await tela.fill('#mesaDestino', '99');
  await ok(tela);
  assert.match(await erro(tela), /12 mesas/);
  await tela.fill('#mesaDestino', '1');
  await ok(tela);
  let p = await conta(tela, 1);
  assert.deepEqual([p.pessoas, p.total, await conta(tela, 2)], [3, 63.8, null]);
  await tela.evaluate(() => irPara('relPedidos'));
  assert.match(await tela.innerText('.kpi.destaque'), /0 cancelado/);
  await tela.evaluate(() => irPara('mesas'));
  // Mesa livre: a conta só muda de lugar.
  await tela.click('[aria-label^="Mesa 1,"]');
  await tela.click('[data-acao="mesaTrocar"]');
  await tela.fill('#mesaDestino', 'Varanda');
  await ok(tela);
  p = await conta(tela, 'varanda');
  assert.equal(p.mesa, 'Varanda');
  // Três pessoas dividem igual, com desconto que pede a senha: 58 − 8 = 50, + 10% = 55.
  await tela.click('[data-acao="mesaFechar"]');
  await tela.fill('#fcDesconto', '8');
  await ok(tela);
  assert.match(await erro(tela), /motivo do desconto/);
  await tela.fill('#fcMotivo', 'aniversário');
  await tela.click('[data-acao="mesaPagDividir"]');
  await ok(tela);
  assert.match(await erro(tela), /senha do gerente/);
  await tela.fill('#pinGerente', '4321');
  await ok(tela);
  await tela.waitForSelector('#janela', { state: 'hidden' });
  assert.deepEqual(await tela.evaluate(() => db.vendas.map(v => v.valor)), [18.33, 18.33, 18.34]);
  // Estornou tudo: a mesa é liberada sem cobrar.
  await lancar(tela, 3, ['p20']);
  await tela.click('[data-acao="mesaEstornar"]');
  await tela.selectOption('#estMotivo', 'Lançado errado');
  await tela.fill('#pinGerente', '4321');
  await ok(tela);
  await tela.click('[data-acao="mesaLiberar"]');
  await ok(tela);
  assert.equal(await conta(tela, 3), null);
});

comPrograma('mesas só pelo teclado no Caixa rápido', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir);
  await tela.keyboard.press('F1');
  await tela.waitForSelector('#rapidoEntrada:focus');
  const digitar = async (...respostas) => { for (const r of respostas) { if (r) await tela.keyboard.type(r); await tela.keyboard.press('Enter'); } };
  const pergunta = () => tela.innerText('.rapido-titulo');
  await digitar('3', '40');
  assert.match(await tela.innerText('#rapidoErro'), /12 mesas/);
  await tela.keyboard.press('Escape');
  await digitar('7', '2', '4', '', '3*20', '');
  assert.equal(await pergunta(), 'O que vamos fazer?');
  let p = await conta(tela, 7);
  assert.deepEqual([p.pessoas, resumo(p)], [2, [['Lasanha', 1], ['Guaraná', 3]]]);
  // Mais uma lasanha na mesma mesa, a conta com F7 e um estorno com F4.
  await digitar('3', '7', '1', '4', '', '');
  assert.equal((await conta(tela, 7)).itens.length, 3);
  await digitar('3', '7');
  await tela.keyboard.press('F7');
  assert.match(await tela.evaluate(() => papeis.at(-1)), /CONFERÊNCIA[\s\S]*2x Lasanha/);
  await tela.keyboard.press('F4');
  await digitar('2');
  await tela.waitForSelector('#janela[open]');
  await tela.fill('#estQtd', '2');
  await tela.selectOption('#estMotivo', 'Cliente desistiu');
  await tela.press('#estDetalhe', 'Enter');
  await tela.waitForSelector('#janela', { state: 'hidden' });
  await esperar(async () => /118,80/.test(await pergunta()));
  await tela.waitForSelector('#rapidoEntrada:focus'); // a janela fechou e o cursor voltou para o campo
  // Fecha em dinheiro com troco.
  await digitar('3', '1', '150');
  assert.match(await tela.innerText('#rapidoErro'), /31,20/);
  await digitar('');
  assert.equal(await pergunta(), 'O que vamos fazer?');
  p = await tela.evaluate(() => db.pedidos[0]);
  assert.deepEqual([p.status, p.total, p.pagamentos, p.trocoPara], ['Finalizado', 118.8, [{ forma: 'Dinheiro', valor: 118.8 }], 150]);
});

comPrograma('dois computadores na mesma mesa: nenhum item se perde', async ({ banco, abrir }) => {
  const um = await preparar(banco, abrir);
  await lancar(um.tela, 4, ['p4'], 2);
  await esperar(() => [...banco.registros.values()].some(r => r.tipo === 'pedidos'));
  const dois = await abrir(1);
  await entrar(dois.tela);
  await dois.tela.evaluate(() => { imprimir = () => {}; irPara('mesas'); });
  // Os dois sem internet: cada um lança e o segundo ainda estorna a lasanha.
  await um.mudarInternet(false); await dois.mudarInternet(false);
  await lancar(um.tela, 4, ['p20']);
  await lancar(dois.tela, 4, ['p4', 'p4']);
  await dois.tela.click('[data-acao="mesaEstornar"] >> nth=0');
  await dois.tela.selectOption('#estMotivo', 'Item em falta');
  await ok(dois.tela);
  await um.mudarInternet(true); await dois.mudarInternet(true);
  const certo = JSON.stringify([['Guaraná', 1], ['Lasanha', 2]]), itens = async t => JSON.stringify(resumo(await conta(t, 4)).sort());
  await esperar(async () => await itens(um.tela) === certo && await itens(dois.tela) === certo, 60000);
  assert.equal((await conta(um.tela, 4)).total, 118.8);

  // O primeiro fecha a conta enquanto o segundo, sem internet, lança mais um: a venda fica certa e o item não some.
  await dois.mudarInternet(false);
  await lancar(dois.tela, 4, ['p20']);
  banco.internet = true;
  await um.tela.click('.cartao-mesa.ocupada');
  await um.tela.click('[data-acao="mesaFechar"]');
  await ok(um.tela);
  await esperar(() => [...banco.registros.values()].some(r => r.tipo === 'pedidos' && r.dados.status === 'Finalizado'));
  await dois.mudarInternet(true);
  const situacao = t => t.evaluate(() => JSON.stringify([db.vendas.map(v => v.valor), db.pedidos.map(p => [p.status, p.total, p.itens.length])]));
  const final = JSON.stringify([[118.8], [['Finalizado', 118.8, 2], ['Em preparo', 8.8, 1]]]);
  await esperar(async () => await situacao(um.tela) === final && await situacao(dois.tela) === final, 60000);
});

comPrograma('atendente lança e transfere, mas não recebe; a conta continua depois de reabrir o programa', async ({ banco, abrir }) => {
  banco.papel = 'atendente';
  const { tela, matar } = await preparar(banco, abrir);
  await lancar(tela, 9, ['p4'], 2);
  assert.equal(await tela.isVisible('[data-acao="mesaFechar"]'), false);
  await new Promise(r => setTimeout(r, 2500)); // o login leva até 1 s para ir ao disco
  await matar();
  const { tela: outra } = await abrir();
  await crmAberto(outra);
  assert.deepEqual(resumo(await conta(outra, 9)), [['Lasanha', 1]]);
});

// Dois computadores com a mesma mesa aberta, os dois já com a conta na tela.
async function doisComputadores(banco, abrir, pratos) {
  const um = await preparar(banco, abrir);
  await lancar(um.tela, 4, pratos, 2);
  await esperar(() => [...banco.registros.values()].some(r => r.tipo === 'pedidos'));
  const dois = await abrir(1);
  await entrar(dois.tela);
  await dois.tela.evaluate(() => { imprimir = () => {}; irPara('mesas'); });
  return [um, dois];
}
const fechar = async (tela, mesa, forma) => {
  await tela.click(`.mapa-mesas [aria-label^="Mesa ${mesa},"]`);
  await tela.click('[data-acao="mesaFechar"]');
  await tela.selectOption('[data-fc="forma"]', forma);
  await ok(tela);
  await tela.waitForSelector('#janela', { state: 'hidden' });
};
const contas = t => t.evaluate(() => JSON.stringify([db.vendas.map(v => [v.forma, v.valor]).sort(), db.pedidos.map(p => [p.mesa, p.status, p.total]).sort()]));

comPrograma('os dois recebem a mesma conta sem internet: fica uma venda só, com aviso', async ({ banco, abrir }) => {
  const [um, dois] = await doisComputadores(banco, abrir, ['p4', 'p4']);
  await um.mudarInternet(false); await dois.mudarInternet(false);
  await lancar(dois.tela, 4, ['p20']); // o segundo recebe um item a mais
  await fechar(um.tela, 4, 'Pix');
  // O segundo divide em duas formas: são duas vendas, contra uma do primeiro.
  await dois.tela.click('.cartao-mesa.ocupada');
  await dois.tela.click('[data-acao="mesaFechar"]');
  await dois.tela.click('[data-acao="mesaPagMais"]');
  await dois.tela.fill('[data-fc="valor"][data-n="1"]', '18.80');
  await ok(dois.tela);
  await um.mudarInternet(true); await dois.mudarInternet(true);
  const certo = JSON.stringify([[['Dinheiro', 100], ['Pix', 18.8]], [['4', 'Finalizado', 118.8]]]);
  await esperar(async () => await contas(um.tela) === certo && await contas(dois.tela) === certo, 60000);
  assert.match(await um.tela.evaluate(() => db.pedidos[0].historico.map(h => h.texto).join()), /também foi recebida em outro computador \(R\$\s110,00 em Pix\)/);
  await esperar(() => { const v = [...banco.registros.values()].filter(r => r.tipo === 'vendas' && !r.apagado); return v.length === 2 && v.reduce((s, r) => s + r.dados.valor, 0) === 118.8; }, 60000);
});

comPrograma('item levado para outra mesa num computador e pago no outro não é cobrado duas vezes', async ({ banco, abrir }) => {
  const [um, dois] = await doisComputadores(banco, abrir, ['p4', 'p20']);
  await um.mudarInternet(false); await dois.mudarInternet(false);
  await fechar(um.tela, 4, 'Pix');
  await dois.tela.click('.cartao-mesa.ocupada');
  await dois.tela.click('[data-acao="mesaTransferir"]');
  await dois.tela.fill('.linha-transferir:has-text("Lasanha") input', '1');
  await dois.tela.fill('#mesaDestino', '6');
  await ok(dois.tela);
  await lancar(dois.tela, 6, ['p20']);
  await um.mudarInternet(true); await dois.mudarInternet(true);
  const certo = JSON.stringify([[['Pix', 63.8]], [['4', 'Finalizado', 63.8], ['6', 'Em preparo', 8.8]]]);
  await esperar(async () => await contas(um.tela) === certo && await contas(dois.tela) === certo, 60000);
  assert.match(await um.tela.evaluate(() => Mesas.contaDa(6).baixas[0].motivo), /Já cobrado na mesa 4/);
});

comPrograma('relógio errado, troca de mesa e lançamento ao mesmo tempo', async ({ banco, abrir }) => {
  const [um, dois] = await doisComputadores(banco, abrir, ['p4']);
  // O segundo está com o relógio 2 horas adiantado e lança; o primeiro muda a mesa e fecha a conta depois.
  await dois.tela.evaluate(() => { const D = Date; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + 7200000])); } static now() { return D.now() + 7200000; } }; });
  await dois.mudarInternet(false);
  await lancar(dois.tela, 4, ['p20']);
  banco.internet = true;
  await um.tela.click('.cartao-mesa.ocupada');
  await um.tela.click('[data-acao="mesaTrocar"]');
  await um.tela.fill('#mesaDestino', '11');
  await ok(um.tela);
  await dois.mudarInternet(true);
  const situacao = t => t.evaluate(() => db.pedidos.map(p => [p.mesa, p.total, p.status].join()).join());
  await esperar(async () => await situacao(um.tela) === '11,63.8,Em preparo' && await situacao(dois.tela) === '11,63.8,Em preparo', 60000);
  await fechar(um.tela, 11, 'Pix');
  await esperar(async () => await situacao(dois.tela) === '11,63.8,Finalizado', 60000);
  await dois.tela.evaluate(() => Nuvem.enviarAgora());
  assert.equal(await situacao(um.tela), '11,63.8,Finalizado');
});

comPrograma('conta: desconto sempre pede a senha, centavos fecham e o recebido não é desfeito', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir, { pinGerente: '4321', descontoLivre: 0, taxaServicoPct: 0 });
  await lancar(tela, 1, ['p4', 'p20'], 3);
  await tela.click('[data-acao="mesaFechar"]');
  await tela.fill('#fcDesconto', '8');
  await tela.fill('#fcMotivo', 'cortesia');
  await ok(tela);
  await tela.fill('#pinGerente', '4321');
  await ok(tela);
  await tela.waitForSelector('#janela', { state: 'hidden' });
  assert.equal(await tela.evaluate(() => db.vendas[0].valor), 50);
  await tela.click('[data-acao="voltarPedido"]');
  await tela.fill('#pinGerente', '4321');
  await ok(tela);
  // A lasanha vai para outra mesa: os R$ 8 viram 100% de desconto. Pede a senha de novo, na tela e no teclado.
  await tela.click('[data-acao="mesaTransferir"]');
  await tela.fill('.linha-transferir:has-text("Lasanha") input', '0.5');
  await tela.fill('#mesaDestino', '2');
  await ok(tela);
  assert.match(await erro(tela), /número inteiro/);
  await tela.fill('.linha-transferir:has-text("Lasanha") input', '1');
  await ok(tela);
  await tela.click('[data-acao="mesaFechar"]');
  await ok(tela);
  assert.match(await erro(tela), /senha do gerente/);
  assert.match(await tela.evaluate(() => Mesas.receber(Mesas.fechamentoSimples(Mesas.contaDa(1), 'Pix'))), /senha do gerente/);
  await tela.fill('#pinGerente', '4321');
  // Divisão por pessoa acompanha o desconto, e valores com 3 casas são arredondados antes de somar.
  await tela.fill('#fcDesconto', '2');
  await tela.click('[data-acao="mesaPagDividir"]');
  await tela.fill('#fcDesconto', '3');
  assert.deepEqual(await tela.$$eval('[data-fc="valor"]', l => l.map(x => x.value)), ['1.66', '1.66', '']);
  await tela.fill('[data-fc="valor"][data-n="0"]', '1.666');
  await ok(tela);
  await tela.waitForSelector('#janela', { state: 'hidden' });
  assert.deepEqual(await tela.evaluate(() => db.vendas.map(v => v.valor)), [1.67, 1.66, 1.67]);
  // O pagamento já foi marcado como recebido: não deixa reabrir.
  await tela.evaluate(() => { db.recebiveis.push({ id: 'r1', vendaId: db.vendas[0].id, recebido: true, valor: 1.67 }); });
  await tela.click('[data-acao="voltarPedido"]');
  assert.match(await tela.innerText('#aviso'), /marcado como recebido/);
});

comPrograma('os dois levam o mesmo item para mesas diferentes: ele fica numa só', async ({ banco, abrir }) => {
  const [um, dois] = await doisComputadores(banco, abrir, ['p4', 'p20']);
  await um.mudarInternet(false); await dois.mudarInternet(false);
  for (const [t, mesa] of [[um.tela, '6'], [dois.tela, '7']]) {
    await t.click('.mapa-mesas [aria-label^="Mesa 4,"]');
    await t.click('[data-acao="mesaTransferir"]');
    await t.fill('.linha-transferir:has-text("Lasanha") input', '1');
    await t.fill('#mesaDestino', mesa);
    await ok(t);
  }
  await um.mudarInternet(true); await dois.mudarInternet(true);
  const total = t => t.evaluate(() => JSON.stringify(Mesas.abertas().map(p => [p.mesa, p.total]).sort()));
  await esperar(async () => await total(um.tela) === await total(dois.tela) && JSON.parse(await total(um.tela)).reduce((s, x) => s + x[1], 0) === 63.8, 60000);
});

comPrograma('mesas: nome no teclado, tecla trocada, cliente tirado, cozinha só vê e Enter segurado', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir, { teclas: { desconto: 'F7' }, imprimirAoConfirmar: true });
  await lancar(tela, 1, ['p4']);
  await tela.evaluate(() => { const p = Mesas.contaDa(1); p.mesa = 'Varanda'; p.nomeAvulso = 'Marcela'; salvar(); irPara('rapido'); });
  await tela.waitForSelector('#rapidoEntrada:focus');
  // Parte do nome abre a mesa ocupada, em vez de criar outra. F7 é do desconto: a conta ganhou outra tecla.
  await tela.keyboard.type('3'); await tela.keyboard.press('Enter');
  await tela.keyboard.type('var'); await tela.keyboard.press('Enter');
  assert.match(await tela.innerText('.rapido-titulo'), /Varanda/);
  assert.match(await tela.innerText('.rapido-teclas'), /F9\s*Imprimir a conta/);
  // Enter segurado na janela de fechamento não recebe sozinho.
  await tela.evaluate(() => ACOES.mesaFechar({ dataset: { id: Mesas.abertas()[0].id } }));
  await tela.focus('#janelaOk');
  await tela.evaluate(() => { const e = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }); window.segurou = !document.activeElement.dispatchEvent(e); });
  assert.equal(await tela.evaluate(() => segurou), true);
  await tela.keyboard.press('Escape');
  // O fechamento da janela termina um instante depois da tecla.
  await tela.waitForFunction(() => !janela.open);
  await tela.waitForTimeout(200);
  // Conta fechada em outro computador enquanto a pessoa olhava: diz o que houve.
  await tela.evaluate(() => { mudarEtapa(Mesas.abertas()[0], 'Cancelado'); renderizar(); });
  assert.match(await tela.innerText('#rapidoErro'), /Varanda já não está aberta/);
  // Tira o cliente da conta pelo lançamento.
  await tela.evaluate(() => { mudarEtapa(db.pedidos[0], 'Em preparo'); irPara('mesas'); });
  await tela.click('.cartao-mesa.ocupada');
  await tela.click('[data-acao="mesaLancar"]');
  await tela.fill('[data-rasc="nomeAvulso"]', '');
  await tela.fill('[data-rasc="pessoas"]', '');
  await tela.click('.prato-add[data-id="p20"]');
  await tela.click('[data-acao="confirmarPedido"]');
  assert.deepEqual(await tela.evaluate(() => [db.pedidos[0].nomeAvulso, db.pedidos[0].pessoas]), ['', 1]);
  // Cancelar a conta inteira avisa o preparo.
  await tela.click('[data-acao="cancelarPedido"]');
  await tela.selectOption('#motivoCanc', { index: 1 });
  await ok(tela);
  await esperar(() => tela.evaluate(() => /CANCELAR[\s\S]*Lasanha/.test(papeis.join())));
  // A cozinha vê a conta, mas não mexe.
  await tela.evaluate(() => { mudarEtapa(db.pedidos[0], 'Em preparo'); window.operadorAtual = { papel: 'cozinha', nome: 'Cida' }; estado.selecionado = { tipo: 'pedidos', id: db.pedidos[0].id }; irPara('pedidos'); });
  assert.equal(await tela.isVisible('[data-acao="mesaLancar"]'), false);
  assert.match(await tela.innerText('#detalhes'), /Mesa Varanda/);
});

comPrograma('mesas: a conta que cresce na pergunta final não é recebida sem a pessoa ver', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir);
  const lancarPorFora = () => tela.evaluate(() => { const c = Mesas.contaDa(5); Mesas.gravar({ mesa: '5', contaId: c ? c.id : '', pessoas: 4, clienteId: '', nomeAvulso: '', obs: '', itens: [{ pratoId: 'p20', nome: 'Guaraná', preco: 8, qtd: 5, setor: 'Bar' }] }); renderizar(); });
  await lancarPorFora();
  await tela.evaluate(() => irPara('rapido'));
  await tela.waitForSelector('#rapidoEntrada:focus');
  for (const t of ['3', '5']) { await tela.keyboard.type(t); await tela.keyboard.press('Enter'); }
  await tela.click('.rapido-lista >> text=Fechar a conta');
  await tela.click('.rapido-lista >> text=Pix');
  assert.match(await tela.innerText('.rapido-titulo'), /44,00/);
  await lancarPorFora(); // um celular lança, e a tela se redesenha sozinha com o total novo
  await tela.keyboard.press('Enter');
  assert.match(await tela.innerText('#rapidoErro'), /era R\$\s44,00, agora são R\$\s88,00/);
  assert.equal((await conta(tela, 5)).status, 'Em preparo');
  await tela.keyboard.press('Enter');
  assert.equal(await conta(tela, 5), null);
  // Meio centavo sobe, como na conta feita à mão.
  assert.deepEqual(await tela.evaluate(() => [arred(20.025), arred(1.005), arred(-20.025), arred(8)]), [20.03, 1.01, -20.03, 8]);
});
