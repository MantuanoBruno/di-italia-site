// Caixa rápido: tudo pelo teclado, sem mouse.
import assert from 'node:assert/strict';
import { comPrograma, entrar, esperar } from './apoio.mjs';

const TAM = [{ nome: 'Média', preco: 40, sabores: 1 }, { nome: 'Grande', preco: 60, sabores: 2 }];
// Cardápio pequeno e conhecido, com bairro e formas de pagamento.
async function preparar(banco, abrir, abrirCaixa = true) {
  const g = (t, o) => banco.gravar(t, o.id, o);
  g('categorias', { id: 'c1', nome: 'Pizzas', emoji: '🍕', setor: 'Cozinha', ordem: 1, grupoIds: ['g1'] });
  g('categorias', { id: 'c2', nome: 'Bebidas', emoji: '🥤', setor: 'Bar', ordem: 2, grupoIds: [] });
  g('grupos', { id: 'g1', nome: 'Borda', min: 0, max: 1, ativo: true, opcoes: [{ nome: 'Catupiry', preco: 8 }, { nome: 'Cheddar', preco: 7 }] });
  g('cardapio', { id: 'p4', nome: 'Calabresa', codigoCurto: 4, categoria: 'Pizzas', preco: '', tamanhos: TAM, regraSabores: 'maior', disponivel: true });
  g('cardapio', { id: 'p7', nome: 'Portuguesa', codigoCurto: 7, categoria: 'Pizzas', preco: '', tamanhos: [TAM[0], { ...TAM[1], preco: 70 }], regraSabores: 'maior', disponivel: true });
  g('cardapio', { id: 'p20', nome: 'Guaraná', codigoCurto: 20, categoria: 'Bebidas', preco: 8, disponivel: true });
  g('cardapio', { id: 'p21', nome: 'Água', codigoCurto: 21, categoria: 'Bebidas', preco: 5, disponivel: false });
  g('bairros', { id: 'b1', nome: 'Itaocaia', taxa: 9, valorEntregador: 0, ativo: true });
  g('formas', { id: 'f1', nome: 'Dinheiro', usos: ['Balcão', 'Delivery'], ativo: true, dinheiro: true, conferir: true, prazo: 0, taxa: 0 });
  g('formas', { id: 'f2', nome: 'Pix', usos: ['Balcão', 'Delivery'], ativo: true, prazo: 0, taxa: 0 });
  for (const [id, nome] of [['k1', 'Presencial'], ['k2', 'Telefone'], ['k3', 'WhatsApp'], ['k4', 'Brendi']]) g('canais', { id, nome, usos: id === 'k1' ? ['Balcão'] : ['Balcão', 'Delivery'], ativo: true, comissao: 0 });
  g('equipe', { id: 'e1', nome: 'João Moto', cargo: 'Entregador', vinculo: 'Funcionário fixo', ativo: true });
  const { tela } = await abrir();
  await entrar(tela);
  await tela.keyboard.press('F1');
  await tela.waitForSelector('#rapidoEntrada:focus');
  // Digita cada resposta e dá Enter. Só teclado: nenhum teste daqui usa clique.
  const digitar = async (...respostas) => { for (const r of respostas) { if (r) await tela.keyboard.type(r); await tela.keyboard.press('Enter'); } };
  const pergunta = () => tela.innerText('.rapido-titulo');
  const aviso = () => tela.innerText('#rapidoErro');
  const pedido = () => tela.evaluate(() => db.pedidos.at(-1));
  // Caixa fechado: ao escolher Balcão ele pede para abrir (só o troco) e segue para o pedido.
  if (abrirCaixa) {
    await digitar('1');
    await tela.waitForSelector('#janela[open]');
    await digitar('50');
    await tela.waitForSelector('.rapido-titulo:has-text("Nome ou telefone")');
    await tela.keyboard.press('F2');
  }
  return { tela, digitar, pergunta, aviso, pedido };
}

comPrograma('delivery de cliente novo com pizza meio a meio, só no teclado', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta, pedido } = await preparar(banco, abrir);
  await digitar('2', '21988112233', 'Carla Nova', 'Rua das Flores', '12', 'casa 2', 'itao', '');
  assert.equal(await pergunta(), 'Código ou nome do prato');
  // Só a Grande aceita dois sabores: não pergunta o tamanho. Borda 1, uma unidade.
  await digitar('4/7', '1', '');
  await digitar('2*20');
  await tela.keyboard.press('F8');
  await digitar('bem gelado');
  await digitar('', '1', '200');
  assert.match(await pergunta(), /103,00/);
  await digitar('');
  await esperar(async () => await pergunta() === 'O que vamos fazer?');
  const p = await pedido(), c = await tela.evaluate(() => db.clientes.find(x => x.nome === 'Carla Nova'));
  assert.equal(p.total, 70 + 8 + 16 + 9);
  assert.deepEqual(p.itens[0].sabores, ['Calabresa', 'Portuguesa']);
  assert.equal(p.itens[1].qtd, 2);
  assert.equal(p.itens[1].obs, 'bem gelado');
  assert.deepEqual([p.tipo, p.canal, p.clienteId, p.trocoPara], ['Delivery', 'Telefone', c.id, 200]);
  assert.equal(p.endereco.bairroId, 'b1');
  assert.deepEqual([c.telefone, c.rua], ['(21) 98811-2233', 'Rua das Flores']);

  // O mesmo cliente liga de novo: o endereço e a taxa já vêm.
  await digitar('2', '988112233');
  assert.equal(await pergunta(), 'Entregar onde?');
  await digitar('', '20', '3', '', '2', '');
  await esperar(async () => (await pedido()).id !== p.id);
  assert.equal((await pedido()).total, 24 + 9);
  assert.equal(await tela.evaluate(() => db.clientes.filter(x => x.nome === 'Carla Nova').length), 1);
});

comPrograma('balcão, desfazer, tirar item, desconto e erros de digitação', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta, aviso, pedido } = await preparar(banco, abrir);
  await digitar('9');
  assert.match(await aviso(), /número da lista/);
  await tela.keyboard.press('Escape');
  await digitar('1', 'Marcela', '99');
  assert.match(await aviso(), /Não há prato com o código 99/);
  await tela.keyboard.press('Escape');
  await digitar('21');
  assert.match(await aviso(), /esgotado/);
  await tela.keyboard.press('Escape');
  await digitar('4', '1', '', '2');              // Média, sem borda, 2 unidades
  await digitar('guar', '');                      // pelo nome
  assert.equal(await tela.evaluate(() => rasc().itens.length), 2);
  await tela.keyboard.press('F2');                // desfaz a quantidade: o guaraná sai
  assert.match(await pergunta(), /Guaraná: quantidade/);
  await digitar('5');
  await tela.keyboard.press('F4');
  await digitar('2');
  assert.deepEqual(await tela.evaluate(() => rasc().itens.map(i => i.nome)), ['Calabresa · Média']);
  await tela.keyboard.press('F3');
  await digitar('10%', 'cliente antigo');
  await tela.keyboard.press('F5');
  await tela.keyboard.type('portu');
  assert.match(await tela.innerText('#rapidoLista'), /Grande R\$\s?70,00/);
  await tela.keyboard.press('Enter');
  await digitar('', '3', '1', '1', '30', '50');   // divide: 30 em dinheiro (troco para 50) e o resto no Pix
  await digitar('');
  await esperar(async () => await pergunta() === 'O que vamos fazer?');
  const p = await pedido();
  assert.deepEqual([p.nomeAvulso, p.total, p.desconto, p.motivoAjuste, p.canal], ['Marcela', 72, 8, 'cliente antigo', 'Presencial']);
  assert.deepEqual(p.pagamentos, [{ forma: 'Dinheiro', valor: 30 }, { forma: 'Pix', valor: 42 }]);
  // Enter segurado não atravessa as perguntas.
  await tela.keyboard.type('1');
  await tela.keyboard.down('Enter'); await tela.keyboard.down('Enter'); await tela.keyboard.down('Enter'); await tela.keyboard.up('Enter');
  assert.equal(await pergunta(), 'Nome ou telefone do cliente');
});

comPrograma('receber: troca o pagamento, escolhe o entregador e finaliza pelo número', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta, aviso } = await preparar(banco, abrir);
  banco.gravar('clientes', 'cli1', { id: 'cli1', nome: 'Cliente da Nuvem', telefone: '21999990000' });
  await digitar('2', '999990000', 'Rua A', '1', '', '1', 'perto da praça', '20', '', '', '2', '');
  await digitar('4', '77');
  assert.match(await aviso(), /Nenhum pedido/);
  await tela.keyboard.press('Escape');
  const n = await tela.evaluate(() => db.pedidos.at(-1).numero);
  await digitar(String(n));
  assert.match(await pergunta(), /Cliente da Nuvem/);
  await digitar('3', '1', '', '');                // pagamento: Dinheiro, sem troco, salvar
  await esperar(async () => /Cliente da Nuvem/.test(await pergunta()));
  assert.equal(await tela.evaluate(() => db.pedidos.at(-1).pagamentos[0].forma), 'Dinheiro');
  await digitar('1');
  assert.match(await pergunta(), /Quem entrega/);
  await digitar('1');
  await esperar(() => tela.evaluate(() => db.pedidos.at(-1).status === 'Finalizado'));
  assert.deepEqual(await tela.evaluate(() => db.vendas.filter(v => v.pedidoId === db.pedidos.at(-1).id).map(v => [v.valor, v.forma])), [[17, 'Dinheiro']]);
  assert.equal(await tela.evaluate(() => db.pedidos.length), 1);
});

comPrograma('canal: no pedido à mão só aparecem os atendidos pela equipe; os automáticos ficam à parte', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir, false);
  await tela.evaluate(() => irPara('novoPedido'));
  assert.deepEqual(await tela.locator('.abas-tipo button').allInnerTexts(), ['Balcão', 'Delivery', 'Mesa']);
  await tela.click('.abas-tipo button:has-text("Delivery")');
  assert.deepEqual(await tela.locator('.campo .canais-botoes button').allInnerTexts(), ['Telefone', 'WhatsApp']);
  await tela.click('.canais-botoes button:has-text("WhatsApp")');
  assert.equal(await tela.evaluate(() => rasc().canal), 'WhatsApp');
  await tela.click('.apps-na-mao summary');
  await tela.click('.apps-na-mao button:has-text("Brendi")');
  assert.deepEqual(await tela.evaluate(() => [rasc().tipo, rasc().canal]), ['Delivery', 'Brendi']);
  await tela.click('.apps-na-mao button:has-text("iFood")');
  assert.deepEqual(await tela.evaluate(() => [rasc().tipo, canaisDoTipo(rasc().tipo)[0]]), ['iFood', 'iFood']);
  await tela.click('.abas-tipo button:has-text("Balcão")');
  assert.equal(await tela.evaluate(() => rasc().canal), 'Presencial');
  // Editar o canal Brendi sem mexer em nada não pode transformá-lo em canal da equipe.
  await tela.evaluate(() => abrirFormulario('canais', db.canais.find(c => c.nome === 'Brendi')));
  assert.equal(await tela.isChecked('#campo-automatico'), true);
  await tela.evaluate(() => janela.close());
});

comPrograma('códigos: numera só quem não tem, e não deixa repetir', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir, false);
  await tela.evaluate(() => { db.cardapio.find(p => p.id === 'p4').codigoCurto = ''; db.cardapio.find(p => p.id === 'p20').codigoCurto = ''; irPara('cardapio'); });
  await tela.click('[data-acao="numerarPratos"]');
  await tela.click('#janelaOk');
  assert.deepEqual(await tela.evaluate(() => Object.fromEntries(db.cardapio.map(p => [p.id, p.codigoCurto]))), { p4: 1, p7: 7, p20: 2, p21: 21 });
  await tela.evaluate(() => abrirFormulario('cardapio', db.cardapio.find(p => p.id === 'p7')));
  await tela.fill('#campo-codigoCurto', '21');
  await tela.click('#janelaOk');
  assert.match(await tela.innerText('#janelaErro'), /já é do prato "Água"/);
});

comPrograma('versão nova: o aviso aparece e some conforme o programa manda', async ({ banco, abrir }) => {
  const { tela, programa } = await abrir();
  await entrar(tela);
  const mandar = s => programa.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows()[0].webContents.send('atualizacao:mudou', x), { versao: '9.9.9', porcento: 100, procuradoEm: '', versoesDeTeste: true, ...s });
  await mandar({ fase: 'pronta' });
  await tela.waitForSelector('#avisoAtualizacao');
  await tela.click('#avisoAtualizacao');
  assert.match(await tela.innerText('#janelaCorpo'), /9\.9\.9/);
  await tela.evaluate(() => janela.close());
  await mandar({ fase: 'parada' });
  await tela.waitForSelector('#avisoAtualizacao', { state: 'detached' });
});

comPrograma('abrir o caixa pelo teclado: o número digitado é o troco', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir);
  assert.deepEqual(await tela.evaluate(() => [caixaAberto().trocoInicial, /\d/.test(caixaAberto().responsavel), !!caixaAberto().responsavel]), [50, false, true]);
});

comPrograma('voltar e corrigir: não duplica o cliente, e o valor errado não gruda no certo', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta, aviso, pedido } = await preparar(banco, abrir);
  await digitar('2', '+55 21 98811-2233', 'Carla', 'Rua X', '12', '', 'itao', '');
  assert.equal(await pergunta(), 'Código ou nome do prato');
  await tela.keyboard.press('F2');
  await digitar('casa azul');                      // corrige a referência
  assert.equal(await pergunta(), 'Código ou nome do prato');
  assert.deepEqual(await tela.evaluate(() => db.clientes.filter(c => c.nome === 'Carla').map(c => [c.telefone, c.referencia])), [['(21) 98811-2233', 'casa azul']]);
  await digitar('0');
  assert.match(await aviso(), /Não há prato com o código 0/);
  await digitar('99', '4', '1', '', '');           // 99 não existe; o 4 entra no lugar, não vira 994
  await digitar('', '1', '20', '50');              // Dinheiro: 20 é pouco para 49; 50 entra no lugar
  assert.match(await tela.innerText('#rapidoErro'), /troco para R\$\s?50,00/);
  await digitar('');
  await esperar(async () => !!(await pedido()));
  assert.deepEqual([(await pedido()).trocoPara, (await pedido()).canal], [50, 'Telefone']);
});

comPrograma('observação, desconto em % e divisão acompanham as mudanças do pedido', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta, pedido } = await preparar(banco, abrir);
  await digitar('1', '', '20', '', '4', '1', '', '', '20', '2');
  await tela.keyboard.press('F8'); await tela.keyboard.press('F8');
  await digitar('bem gelado');                     // só nos 2 guaranás que acabaram de entrar
  assert.deepEqual(await tela.evaluate(() => rasc().itens.map(i => [i.nome, i.qtd, i.obs])), [['Guaraná', 1, ''], ['Calabresa · Média', 1, ''], ['Guaraná', 2, 'bem gelado']]);
  await tela.keyboard.press('F3');
  await digitar('10%', 'amigo', '20', '10');       // mais 10 guaranás: o desconto continua 10%
  assert.equal(await tela.evaluate(() => rasc().desconto), 14.4);
  await digitar('', '3', '1', '1', '30', '');      // R$ 30 em dinheiro e o resto no Pix
  await tela.keyboard.press('F4');
  await digitar('1');                              // tira 11 guaranás
  assert.match(await pergunta(), /Confirmar o pedido de R\$\s?50,40/);
  await digitar('');
  await esperar(async () => !!(await pedido()));
  assert.deepEqual((await pedido()).pagamentos, [{ forma: 'Dinheiro', valor: 30 }, { forma: 'Pix', valor: 20.4 }]);
});

comPrograma('pedido mudado em outro computador não é recebido nem apagado por engano', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta, aviso } = await preparar(banco, abrir);
  await digitar('1', 'Ana', '20', '', '', '2', '', '1', 'Bia', '20', '', '', '2', '');
  await esperar(() => tela.evaluate(() => db.pedidos.length === 2));
  await digitar('4', '1');
  await tela.evaluate(() => { mudarEtapa(db.pedidos[0], 'Finalizado'); salvar(); });
  await digitar('2');
  assert.match(await aviso(), /já está finalizado/);
  assert.deepEqual(await tela.evaluate(() => [db.pedidos[0].status, db.vendas.length]), ['Finalizado', 1]);
  // Com as setas: um pedido que chega no meio não troca a linha escolhida.
  await tela.keyboard.press('ArrowDown');
  await tela.evaluate(() => { db.pedidos.push({ ...structuredClone(db.pedidos[1]), id: 'px', numero: 9, nomeAvulso: 'Zeca', criadoEm: new Date(Date.now() + 1000).toISOString() }); });
  await digitar('');
  assert.match(await pergunta(), /Bia/);
  // Trocar o pagamento quando outro aparelho pôs um item: avisa e não grava por cima.
  await digitar('3', '1', '');
  await tela.evaluate(() => { const p = db.pedidos[1]; p.itens.push({ nome: 'Sobremesa', qtd: 1, preco: 20 }); p.total = 28; });
  await digitar('');
  assert.match(await aviso(), /mudado em outro computador/);
  assert.equal(await tela.evaluate(() => db.pedidos[1].itens.length), 2);
});

comPrograma('continua o pedido da outra tela perguntando o que falta, e não o perde ao trocar um pagamento', async ({ banco, abrir }) => {
  const { tela, digitar, pergunta } = await preparar(banco, abrir);
  await digitar('1', 'Ana', '20', '', '', '2', '');
  await esperar(() => tela.evaluate(() => db.pedidos.length === 1));
  await tela.evaluate(() => { irPara('novoPedido'); mudarTipoRascunho(rasc(), 'Delivery'); colocarSimples(rasc(), db.cardapio.find(p => p.id === 'p20'), 1); renderizar(); });
  await tela.keyboard.press('F1');
  await digitar('4', '1', '3', '1', '', '');       // troca o pagamento do pedido da Ana
  await esperar(async () => /Ana/.test(await pergunta()));
  assert.equal(await tela.evaluate(() => db.pedidos[0].pagamentos[0].forma), 'Dinheiro');
  await tela.keyboard.press('Escape');
  await digitar('8');
  assert.equal(await pergunta(), 'Telefone do cliente');
  assert.equal(await tela.evaluate(() => rasc().itens.length), 1);
});

comPrograma('canal do balcão é sempre Balcão, a ordem das formas não muda e o atendente não perde vendas', async ({ banco, abrir }) => {
  const { tela } = await preparar(banco, abrir);
  const r = await tela.evaluate(() => {
    db.canais.reverse(); db.formas.reverse();
    const canal = canalSugerido('Balcão'), formas = formasDoTipo('Balcão');
    const x = novoRascunho('Delivery'); Object.assign(x, { canal: 'Brendi', canalEscolhido: true }); mudarTipoRascunho(x, 'Balcão');
    const papel = usuarioAtual.papel; usuarioAtual.papel = 'atendente';
    const atendente = antesDeAvancar({ numero: 1 }, 'Finalizado'); usuarioAtual.papel = papel;
    return { canal, formas, depoisDoBrendi: x.canal, atendente };
  });
  assert.deepEqual([r.canal, r.depoisDoBrendi, r.formas], ['Presencial', 'Presencial', ['Dinheiro', 'Pix']]);
  assert.match(r.atendente, /não recebe pagamentos/);
});

comPrograma('bairro: nome igual vem primeiro; apagado, pergunta de novo', async ({ banco, abrir }) => {
  banco.gravar('bairros', 'b0', { id: 'b0', nome: 'Barra de Itaocaia', taxa: 12, valorEntregador: 0, ativo: true });
  banco.gravar('clientes', 'cb', { id: 'cb', nome: 'Davi', telefone: '21977776666', rua: 'Rua N', numeroCasa: '3', bairroId: 'sumiu' });
  const { tela, digitar, pergunta, pedido } = await preparar(banco, abrir);
  await digitar('2', '977776666', '');
  assert.equal(await pergunta(), 'Bairro');
  await digitar('itaocaia', '', '20', '', '', '2', '');
  await esperar(async () => !!(await pedido()));
  assert.equal((await pedido()).taxaEntrega, 9);
  assert.deepEqual(await tela.evaluate(() => { const c = db.clientes.find(x => x.id === 'cb'); return [c.bairroId, (c.outrosEnderecos || []).length]; }), ['b1', 0]);
});
