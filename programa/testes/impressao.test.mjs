// Impressão direta: cada setor na sua impressora, sem a janela do Windows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { comPrograma, crmAberto, entrar, esperar, abrirPrograma, BancoFalso, novaPasta, apagarPasta } from './apoio.mjs';

// Troca as impressoras do computador por impressoras de mentira, que guardam o que receberam.
// "quebradas" = nomes que recusam o papel. O PDF usa o mesmo tamanho de folha pedido à impressora.
const impressorasDeMentira = (p, quebradas = []) => p.programa.evaluate(({ webContents }, quebradas) => {
  globalThis.saida = globalThis.saida || [];
  globalThis.quebradas = quebradas;
  const base = Object.getPrototypeOf(webContents.getAllWebContents()[0]);
  base.getPrintersAsync = async () => ['Cozinha POS-80', 'Bar POS-58', 'Caixa'].map(name => ({ name, displayName: name, description: '', options: {} }));
  base.print = async function (opcoes, resposta) {
    if (globalThis.quebradas.includes('trava:' + opcoes.deviceName)) return;
    if (globalThis.quebradas.includes(opcoes.deviceName)) return resposta(false, 'Print job failed');
    const mm = n => n / 25400;
    const pdf = await this.printToPDF({ margins: { top: 0, bottom: 0, left: 0, right: 0 }, pageSize: { width: mm(opcoes.pageSize.width), height: mm(opcoes.pageSize.height) } });
    const medidas = await this.executeJavaScript('({ texto: document.body.innerText, sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth, direita: Math.max(...[...document.querySelectorAll("#papel *")].map(e => e.getBoundingClientRect().right)), largura: document.getElementById("papel").getBoundingClientRect().width })');
    globalThis.saida.push({ opcoes, folhas: (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length, ...medidas });
    resposta(true, '');
  };
}, quebradas);
const saida = p => p.programa.evaluate(() => globalThis.saida);
const escolher = (tela, config) => tela.evaluate(c => Guarda.gravar(CHAVE.replace('nuvem', 'impressoras'), JSON.stringify(c)), config);
const pedido = { id: 'ped1', numero: 7, tipo: 'Balcão', status: 'Em preparo', data: '2026-12-24', criadoEm: '2026-12-24T20:00:00.000Z', prometidoPara: '2026-12-24T20:40:00.000Z', nomeAvulso: 'Maria', subtotal: 80, total: 80, pagamentos: [{ forma: 'Dinheiro', valor: 80 }],
  itens: [{ nome: 'Lasanha à bolonhesa', qtd: 1, preco: 60, setores: ['Cozinha'], obs: 'sem coração de alcachofra' }, { nome: 'Vinho', qtd: 2, preco: 10, setores: ['Bar'] }] };
const lancar = tela => tela.evaluate(p => { db.config.imprimirPorSetor = true; db.pedidos.push(p); salvar(); }, pedido);

comPrograma('cada setor imprime na sua impressora, numa folha só, na largura certa', async ({ abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await impressorasDeMentira(a);
  await lancar(a.tela);
  // Pela tela, como a pessoa faz.
  await a.tela.evaluate(() => irPara('computador'));
  await a.tela.selectOption('select[data-impressora=""][data-campo=impressora]', 'Cozinha POS-80');
  await a.tela.selectOption('select[data-impressora="Bar"][data-campo=impressora]', 'Bar POS-58');
  await a.tela.selectOption('select[data-impressora="Bar"][data-campo=largura]', '58');
  await a.tela.evaluate(() => { imprimir(comandasPreparo(db.pedidos[0])); ACOES.imprimirPedido({ dataset: { id: 'ped1', via: 'cliente' } }); });
  await esperar(async () => (await saida(a)).length === 3);
  const papeis = await saida(a);
  assert.deepEqual(papeis.map(x => x.opcoes.deviceName).sort(), ['Bar POS-58', 'Cozinha POS-80', 'Cozinha POS-80']);
  for (const x of papeis) {
    assert.equal(x.opcoes.silent, true);
    assert.equal(x.folhas, 1, 'a comanda não pode se dividir em duas folhas');
    assert.ok(x.direita <= x.largura - 4, 'texto fora da área impressa');
  }
  const bar = papeis.find(x => x.opcoes.deviceName === 'Bar POS-58');
  assert.equal(bar.opcoes.pageSize.width, 58000);
  assert.match(bar.texto, /Vinho/);
  assert.doesNotMatch(bar.texto, /Lasanha/);
  assert.match(papeis.find(x => /COMANDA · COZINHA/.test(x.texto)).texto, /Lasanha à bolonhesa[\s\S]*sem coração/);
  assert.equal(await a.tela.locator('#avisoImpressao').count(), 0);
});

comPrograma('impressora com problema: o papel fica guardado e sai depois, até em outra impressora', async ({ banco, abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await impressorasDeMentira(a, ['Bar POS-58']);
  await lancar(a.tela);
  await escolher(a.tela, { '': { impressora: 'Cozinha POS-80', largura: 80 }, Bar: { impressora: 'Bar POS-58', largura: 58 }, '@caixa': { impressora: 'Sumiu', largura: 80 } });
  await a.tela.evaluate(() => imprimir(comandasPreparo(db.pedidos[0])));
  await a.tela.waitForSelector('#avisoImpressao:has-text("1 papel não saiu")');
  await esperar(async () => (await saida(a)).length === 1); // a cozinha saiu mesmo assim (cada impressora tem a sua fila)
  // Impressora que não existe mais no Windows.
  await a.tela.evaluate(() => imprimir([{ html: 'x', destino: '@caixa', titulo: 'Caixa' }]));
  await a.tela.waitForSelector('#avisoImpressao:has-text("2 papéis não saíram")');
  await a.mudarInternet(false);
  await new Promise(r => setTimeout(r, 1500)); // o login leva até 1 s para ir ao disco
  await a.matar();

  // Fechou e abriu: o papel continua na lista. A pessoa manda o bar para a cozinha e tenta de novo.
  const b = await abrir();
  await crmAberto(b.tela);
  await impressorasDeMentira(b);
  await b.tela.click('#avisoImpressao');
  await b.tela.waitForSelector('#listaFalhas:has-text("Sumiu")');
  await escolher(b.tela, { '': { impressora: 'Cozinha POS-80', largura: 80 } });
  await b.tela.click('#listaFalhas > div:first-child >> text=Imprimir de novo');
  await esperar(async () => (await saida(b)).length === 1);
  assert.match((await saida(b))[0].texto, /Vinho/);
  assert.equal((await saida(b))[0].opcoes.deviceName, 'Cozinha POS-80');
  await b.tela.waitForSelector('#avisoImpressao:has-text("1 papel não saiu")');
  await b.tela.click('text=Não precisa mais');
  await b.tela.waitForSelector('#listaFalhas:has-text("Tudo impresso")');
  assert.equal(await b.tela.locator('#avisoImpressao').count(), 0);
});

comPrograma('impressora travada não segura as outras, e pedido agendado imprime na hora', async ({ abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await impressorasDeMentira(a, ['trava:Bar POS-58']);
  await lancar(a.tela);
  await escolher(a.tela, { '': { impressora: 'Cozinha POS-80', largura: 80 }, Bar: { impressora: 'Bar POS-58', largura: 58 } });
  await a.tela.evaluate(() => { for (const destino of ['Bar', 'Bar', 'Cozinha']) imprimir([{ html: destino, destino, titulo: destino }]); });
  await esperar(async () => (await saida(a)).length === 1, 5000);
  await a.tela.waitForSelector('#avisoImpressao:has-text("2 papéis não saíram")', { timeout: 40000 });
  await a.tela.evaluate(p => {
    db.config.imprimirAoConfirmar = true;
    db.pedidos.push({ ...p, id: 'ag', numero: 8, itens: [p.itens[0]], horarios: {}, agendadoPara: new Date(Date.now() + 60000).toISOString() }); salvar();
  }, pedido);
  await esperar(async () => (await saida(a)).length === 2, 30000);
  assert.match((await saida(a))[1].texto, /AGENDADO/);
  await new Promise(r => setTimeout(r, 21000));
  assert.equal((await saida(a)).length, 2); // uma vez só
});

comPrograma('sem impressora escolhida, continua abrindo a janela do Windows', async ({ abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await impressorasDeMentira(a);
  await lancar(a.tela);
  const chamou = await a.tela.evaluate(() => { let n = 0; window.print = () => n++; imprimir(comandasPreparo(db.pedidos[0])); return [n, document.querySelectorAll('#impressao .comanda').length]; });
  assert.deepEqual(chamou, [1, 2]);
  assert.equal((await saida(a)).length, 0);
});

// Só no GitHub (Windows): imprime de verdade numa impressora que grava um PDF em CRM_IMPRESSORA_ARQUIVO.
test('imprime de verdade no Windows, sem abrir janela', { skip: !process.env.CRM_IMPRESSORA, timeout: 120000 }, async () => {
  const pasta = novaPasta(), arquivo = process.env.CRM_IMPRESSORA_ARQUIVO;
  rmSync(arquivo, { force: true });
  const a = await abrirPrograma(new BancoFalso(), pasta);
  try {
    await entrar(a.tela);
    await lancar(a.tela);
    await escolher(a.tela, { '': { impressora: process.env.CRM_IMPRESSORA, largura: 80 } });
    await a.tela.evaluate(() => imprimir([comandaDoSetor(db.pedidos[0], 'Cozinha')]));
    await esperar(async () => existsSync(arquivo) && statSync(arquivo).size > 500 && !(await a.tela.evaluate(() => programa.impressao.falhas(CHAVE))).length);
    await new Promise(r => setTimeout(r, 2000));
    const pdf = readFileSync(arquivo, 'latin1');
    console.log('folhas:', (pdf.match(/\/Type\s*\/Page\b/g) || []).length, 'tamanho:', pdf.match(/\/MediaBox\s*\[[^\]]*\]/)?.[0]);
    assert.deepEqual(await a.tela.evaluate(() => programa.impressao.desligadas()).then(l => l.includes(process.env.CRM_IMPRESSORA)), false);
  } finally { await a.fechar().catch(() => {}); apagarPasta(pasta); }
});
