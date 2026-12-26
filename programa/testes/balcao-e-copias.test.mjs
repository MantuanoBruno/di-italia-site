// PIN sem internet e cópias de segurança.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { comPrograma, entrar, esperar, novaPasta, apagarPasta } from './apoio.mjs';

const ANA = { id: 'ana', nome: 'Ana Dona', papel: 'dono', ativo: true, tem_pin: true, equipe_id: null };
const BETO = { id: 'beto', nome: 'Beto Caixa', papel: 'caixa', ativo: true, tem_pin: true, equipe_id: 'e2' };
const CAIO = { id: 'caio', nome: 'Caio Salão', papel: 'atendente', ativo: true, tem_pin: true, equipe_id: null };
const nomesNoPainel = tela => tela.locator('.balcao-pessoa').allInnerTexts().then(l => l.map(t => t.split('\n').find(x => x.length > 1)));
async function digitar(tela, id, pin) {
  await tela.click(`.balcao-pessoa[data-id="${id}"]`);
  for (const n of pin) await tela.click(`.balcao-teclado [data-t="${n}"]`);
  await tela.click('.balcao-teclado [data-t="OK"]');
}
const operador = tela => tela.evaluate(() => (window.operadorAtual || {}).papel);

comPrograma('quem já usou o PIN aqui usa o mesmo PIN sem internet; os outros não viram dono', async ({ banco, abrir, pastas }) => {
  banco.pessoasComPin = [ANA, BETO, CAIO];
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(() => { Balcao.salvarConfig({ ativo: true, minutos: 0 }); Balcao.pedirPin(); });
  await digitar(a.tela, 'ana', '9731');
  await esperar(async () => await operador(a.tela) === 'dono');
  await esperar(() => a.tela.evaluate(async () => (await programa.pin.pessoas(usuarioAtual.empresaId)).length === 1));
  await a.mudarInternet(false);
  await a.fechar();

  // O PIN não aparece em lugar nenhum do arquivo.
  assert.ok(!readFileSync(path.join(pastas[0], 'dados', 'sistema.db'), 'latin1').includes('9731'));

  const b = await abrir();
  await b.tela.waitForSelector('.balcao-teclado', { timeout: 20000 });
  assert.deepEqual(await nomesNoPainel(b.tela), ['Ana', 'Beto', 'Caio']);
  await digitar(b.tela, 'ana', '1111');
  await b.tela.waitForSelector('#balcaoErro:has-text("PIN errado")');
  assert.equal(await operador(b.tela), 'bloqueado');
  await digitar(b.tela, 'ana', '9731');
  await esperar(async () => await operador(b.tela) === 'dono');
  // Beto nunca usou o PIN aqui: entra pelo nome, só com as telas do dia a dia.
  await b.tela.evaluate(() => Balcao.pedirPin());
  await b.tela.click('.balcao-pessoa[data-id="beto"]');
  await esperar(async () => await operador(b.tela) === 'caixa');
  assert.equal(await b.tela.evaluate(() => paginaPermitida('dre')), false);
});

comPrograma('PIN sem internet bloqueia depois de 5 erros, mesmo reabrindo o programa', async ({ banco, abrir }) => {
  banco.pessoasComPin = [ANA];
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(async () => {
    Balcao.salvarConfig({ ativo: true, minutos: 0 });
    Guarda.gravar(Balcao.chaveLista(), JSON.stringify([{ id: 'ana', nome: 'Ana Dona', papel: 'dono' }]));
    await programa.pin.guardar(usuarioAtual.empresaId, 'ana', '9731');
    for (let i = 0; i < 3; i++) await programa.pin.conferir(usuarioAtual.empresaId, 'ana', '0000');
  });
  await a.mudarInternet(false);
  await a.fechar();
  const b = await abrir();
  await b.tela.waitForSelector('.balcao-teclado', { timeout: 20000 });
  const r = await b.tela.evaluate(async () => { const f = p => programa.pin.conferir(usuarioAtual.empresaId, 'ana', p); return [await f('0000'), await f('0000'), await f('9731')]; });
  assert.match(r[0].motivo, /restantes: 1/);
  assert.match(r[1].motivo, /1 minuto/);
  assert.equal(r[2].ok, false); // PIN certo, mas ainda bloqueado
});

comPrograma('quem saiu da equipe perde o PIN guardado', async ({ banco, abrir }) => {
  banco.pessoasComPin = [ANA, BETO];
  const a = await abrir();
  await entrar(a.tela);
  const pessoas = () => a.tela.evaluate(() => programa.pin.pessoas(usuarioAtual.empresaId));
  await a.tela.evaluate(async () => {
    Balcao.salvarConfig({ ativo: true, minutos: 0 });
    await programa.pin.guardar(usuarioAtual.empresaId, 'ana', '9731'); await programa.pin.guardar(usuarioAtual.empresaId, 'beto', '2468');
  });
  assert.equal((await pessoas()).length, 2);
  banco.pessoasComPin = [ANA, { ...BETO, ativo: false }];
  await a.tela.evaluate(() => Balcao.pedirPin());
  await esperar(async () => (await pessoas()).join() === 'ana');
});

comPrograma('travar pelo PIN fecha a janela aberta e devolve o pedido que estava pela metade', async ({ banco, abrir }) => {
  banco.pessoasComPin = [ANA];
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(() => {
    db.pedidos.push({ id: 'p1', numero: 1, tipo: 'Balcão', status: 'Em preparo', data: hoje(), criadoEm: new Date().toISOString(), prometidoPara: new Date().toISOString(), horarios: {}, itens: [{ nome: 'Pizza', qtd: 1, preco: 40 }], pagamentos: [], subtotal: 40, total: 40 }); salvar();
    ACOES.editarPedido({ dataset: { id: 'p1' } });
    estado.rascunho.obs = 'sem cebola';
    abrirFormulario('clientes');
    Balcao.salvarConfig({ ativo: true, minutos: 0 }); Balcao.pedirPin();
  });
  await a.tela.waitForSelector('.balcao-teclado');
  assert.equal(await a.tela.evaluate(() => janela.open), false);
  await a.tela.keyboard.press('Control+k');
  assert.equal(await a.tela.evaluate(() => janela.open), false);
  await digitar(a.tela, 'ana', '9731');
  await esperar(async () => await operador(a.tela) === 'dono');
  assert.deepEqual(await a.tela.evaluate(() => [estado.pagina, estado.rascunho && estado.rascunho.obs]), ['novoPedido', 'sem cebola']);
});

comPrograma('quem entrou com PIN sem internet e saiu da equipe é bloqueado quando ela volta', async ({ banco, abrir }) => {
  banco.pessoasComPin = [ANA, BETO];
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(() => { Balcao.salvarConfig({ ativo: true, minutos: 0 }); Balcao.vigiar(); Balcao.pedirPin(); });
  await digitar(a.tela, 'ana', '9731');
  await esperar(async () => await operador(a.tela) === 'dono');
  // O PIN é embaralhado e gravado logo depois de entrar: num computador lento leva um instante.
  await esperar(() => a.tela.evaluate(async () => (await window.programa.pin.pessoas(usuarioAtual.empresaId)).length > 0));
  await a.mudarInternet(false);
  await a.tela.evaluate(() => Balcao.pedirPin());
  await a.tela.waitForSelector('#balcaoPede:has-text("Sem internet")');
  await digitar(a.tela, 'ana', '9731');
  await esperar(async () => await operador(a.tela) === 'dono');
  banco.pessoasComPin = [BETO];
  await a.mudarInternet(true);
  await esperar(async () => await operador(a.tela) === 'bloqueado');
  await a.tela.waitForSelector('.balcao-pessoa');
  assert.deepEqual(await nomesNoPainel(a.tela), ['Beto']);
});

comPrograma('nome de categoria com código não roda na tela', async ({ abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  const rodou = await a.tela.evaluate(async () => {
    const mau = '<img src=x onerror="window.invadiu=1">';
    db.categorias.push({ id: 'mau', nome: mau, emoji: mau, setor: mau }); db.cardapio.push({ id: 'pr', nome: mau, categoria: mau, preco: 1, disponivel: true }); db.formas.push({ id: 'fm', nome: mau, ativo: true, usos: ['Balcão', 'Delivery'] });
    db.canais.push({ id: 'cm', nome: mau, ativo: true, usos: ['Balcão', 'Delivery'] }); db.equipe.push({ id: 'em', nome: mau, cargo: 'Entregador', ativo: true }); db.fornecedores.push({ id: 'fo', nome: mau });
    salvar();
    for (const p of Object.keys(PAGINAS)) { irPara(p); await new Promise(r => setTimeout(r, 60)); }
    return !!window.invadiu;
  });
  assert.equal(rodou, false);
});

comPrograma('cópia de segurança: faz, copia para a segunda pasta e volta no tempo', async ({ banco, abrir, pastas }) => {
  const pendrive = novaPasta();
  try {
    const a = await abrir();
    await entrar(a.tela);
    // Fechar o caixa faz a cópia sozinho. A escolha da pasta é uma janela do Windows: aqui, já respondida.
    await a.programa.evaluate(({ dialog }, pasta) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [pasta] }); }, pendrive);
    await a.tela.evaluate(() => { db.clientes.push({ id: 'x1', nome: 'Antes' }); db.config.proximoNumero = 5; db.config.dataNumero = hoje(); salvar(); irPara('computador'); });
    await a.tela.click('text=Escolher a pasta');
    await esperar(() => readdirSync(pendrive).some(n => /^copia-.*\.db$/.test(n)));
    await a.tela.waitForSelector('#copiaEscolhida');
    await esperar(() => banco.registros.has('clientes|x1'));
    await a.tela.evaluate(() => { db.clientes = db.clientes.filter(c => c.id !== 'x1'); db.clientes.push({ id: 'x2', nome: 'Depois' }); db.config.proximoNumero = 9; salvar(); });
    await esperar(() => banco.registros.get('clientes|x1')?.apagado);
    await new Promise(r => setTimeout(r, 1100)); // o nome da cópia muda a cada segundo
    await a.tela.click('text=Voltar para esta cópia');
    await a.tela.click('#janelaOk');
    await esperar(() => a.tela.evaluate(() => db.clientes.some(c => c.id === 'x1') && !db.clientes.some(c => c.id === 'x2')));
    assert.equal(await a.tela.evaluate(() => db.config.proximoNumero), 9); // o número do pedido não volta
    await esperar(() => !banco.registros.get('clientes|x1').apagado && banco.registros.get('clientes|x2').apagado);
    assert.equal(readdirSync(path.join(pastas[0], 'copias')).filter(n => n.endsWith('.db')).length, 2); // a de antes de voltar também ficou

    // Pendrive tirado: a cópia daqui sai, e o programa avisa.
    rmSync(pendrive, { recursive: true });
    await new Promise(r => setTimeout(r, 1100));
    const s = await a.tela.evaluate(() => programa.copias.fazer());
    assert.match(s.erroExtra, /pendrive/);
    assert.equal(s.copias.length, 3);
  } finally { if (existsSync(pendrive)) apagarPasta(pendrive); }
});

comPrograma('não deixa o dono voltar para uma cópia incompleta, feita com o acesso de atendente', async ({ banco, abrir }) => {
  banco.papel = 'atendente';
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(() => programa.copias.fazer());
  banco.papel = 'dono';
  await a.tela.evaluate(() => Sessao.sair()).catch(() => {});
  await entrar(a.tela);
  await a.tela.evaluate(() => irPara('computador'));
  await a.tela.click('text=Voltar para esta cópia');
  await a.tela.waitForSelector('#aviso:has-text("outro acesso")');
  assert.equal(await a.tela.evaluate(() => janela.open), false);
});

comPrograma('só as telas do programa podem usar a ponte com o computador', async ({ abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  // A página escondida da impressão não recebe a ponte.
  await a.tela.evaluate(() => { Guarda.gravar(CHAVE.replace('nuvem', 'impressoras'), JSON.stringify({ '': { impressora: 'Não existe' } })); imprimir([{ html: 'x', destino: '', titulo: 't' }]); });
  await a.tela.waitForSelector('#avisoImpressao');
  const pontes = await a.programa.evaluate(({ BrowserWindow }) => Promise.all(BrowserWindow.getAllWindows().map(async j => [j.webContents.getURL().split('/').pop().split('#')[0], await j.webContents.executeJavaScript('typeof window.programa')])));
  assert.deepEqual(Object.fromEntries(pontes), { 'index.html': 'object', 'comanda.html': 'undefined' });
  assert.match(await a.tela.evaluate(() => programa.copias.ler('../../segredo.db', CHAVE).catch(e => e.message)), /inválido/);
});
