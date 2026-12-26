// Celulares dos garçons: autorizar, entrar com PIN, lançar, reenviar e cancelar, com o programa sem internet.
// O "celular" é um navegador de verdade, que fala com o programa pela rede.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { comPrograma, crmAberto, entrar, esperar } from './apoio.mjs';

const ANA = { id: 'ana', nome: 'Ana Dona', papel: 'dono', ativo: true, tem_pin: true, equipe_id: null };
const CAIO = { id: 'caio', nome: 'Caio Salão', papel: 'atendente', ativo: true, tem_pin: true, equipe_id: null };
const RUI = { id: 'rui', nome: 'Rui Moto', papel: 'entregador', ativo: true, tem_pin: true, equipe_id: null };

async function preparar({ banco, abrir }, config = {}) {
  const g = (t, o) => banco.gravar(t, o.id, o);
  banco.pessoasComPin = [ANA, CAIO, RUI];
  g('categorias', { id: 'c1', nome: 'Pizzas', emoji: '🍕', setor: 'Cozinha', ordem: 1, grupoIds: ['g1'] });
  g('categorias', { id: 'c2', nome: 'Bebidas', emoji: '🥤', setor: 'Bar', ordem: 2, grupoIds: [] });
  g('grupos', { id: 'g1', nome: 'Borda', min: 0, max: 1, opcoes: [{ nome: 'Catupiry', preco: 10 }] });
  const tamanhos = (p, m) => [{ nome: 'Pequena', preco: p, sabores: 1 }, { nome: 'Grande', preco: m, sabores: 2 }];
  g('cardapio', { id: 'p1', nome: 'Margherita', codigoCurto: 1, categoria: 'Pizzas', preco: 40, disponivel: true, tamanhos: tamanhos(40, 60), regraSabores: 'maior' });
  g('cardapio', { id: 'p2', nome: 'Calabresa', codigoCurto: 2, categoria: 'Pizzas', preco: 44, disponivel: true, tamanhos: tamanhos(44, 70), regraSabores: 'maior' });
  g('cardapio', { id: 'p20', nome: 'Guaraná', codigoCurto: 20, categoria: 'Bebidas', preco: 8, disponivel: true });
  g('caixas', { id: 'cx1', data: new Date().toLocaleDateString('sv'), abertoEm: new Date().toISOString(), responsavel: 'Teste', trocoInicial: 100, movimentos: [], fechadoEm: '' });
  banco.gravar('config', 'config', { nomeRestaurante: 'Cantina Teste', nomeUsuario: 'Teste', mesas: 12, imprimirPorSetor: true, pinGerente: '4321', ...config });
  const p = await abrir();
  await entrar(p.tela);
  await impressoraDeMentira(p);
  await umaRede(p);
  await p.tela.evaluate(() => irPara('computador'));
  await p.tela.selectOption('select[data-impressora=""][data-campo=impressora]', 'Cozinha');
  return p;
}
const impressoraDeMentira = p => p.programa.evaluate(({ webContents }) => {
  globalThis.saida = [];
  const base = Object.getPrototypeOf(webContents.getAllWebContents()[0]);
  base.getPrintersAsync = async () => [{ name: 'Cozinha', displayName: 'Cozinha', description: '', options: {} }];
  base.print = async function (opcoes, resposta) { globalThis.saida.push(await this.executeJavaScript('document.body.innerText')); resposta(true, ''); };
});
// A rede do computador que roda os testes não importa: o "Wi-Fi do restaurante" é o próprio computador.
const umaRede = p => p.programa.evaluate(() => { process.getBuiltinModule('node:os').networkInterfaces = () => ({ 'Wi-Fi': [{ address: '127.0.0.1', family: 'IPv4', internal: false }] }); });
const papeis = p => p.programa.evaluate(() => globalThis.saida);
const conta = (tela, mesa) => tela.evaluate(m => structuredClone(Mesas.contaDa(m) || null), mesa);

// Celulares: cada um é um navegador limpo.
let navegador;
async function novoCelular(erros = []) {
  navegador ??= await chromium.launch({ args: ['--no-proxy-server'], ...(process.platform === 'linux' ? { executablePath: '/opt/pw-browsers/chromium' } : { channel: 'msedge' }) });
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 780 } }), pagina = await contexto.newPage();
  pagina.setDefaultTimeout(15000);
  // A tela ignora toques nos primeiros instantes (toque repetido): os testes tocam no ritmo de uma pessoa.
  const tocar = pagina.click.bind(pagina);
  pagina.click = async alvo => { await pagina.locator(alvo).first().waitFor(); await pagina.waitForTimeout(400); return tocar(alvo); };
  pagina.on('pageerror', e => erros.push(e.message));
  return pagina;
}
const comRede = (nome, fazer) => comPrograma(nome, async x => { try { await fazer(x); } finally { await navegador?.close(); navegador = undefined; } });

const ligar = async tela => { await tela.click('[data-acao="redeLigar"]'); await tela.waitForSelector('[data-acao="redeQR"]'); };
async function autorizar(tela, cel, nome) {
  await tela.click('[data-acao="redeQR"]');
  const { endereco, porta, codigo } = await tela.evaluate(() => programa.rede.situacao());
  const site = `http://${endereco}:${porta}`;
  await cel.goto(`${site}/#${codigo}`);
  assert.equal(await cel.inputValue('#codigo'), codigo);
  await cel.fill('#nomeCelular', nome);
  await cel.click('[data-fazer="parear"]');
  await tela.waitForSelector('#redeNome');
  assert.equal(await tela.inputValue('#redeNome'), nome);
  await tela.click('#janelaOk');
  await cel.waitForSelector('[data-pessoa]');
  return site;
}
async function entrarComPin(cel, id, pin = '1234') {
  await cel.click(`[data-pessoa="${id}"]`);
  await cel.fill('#pin', pin);
  await cel.click('[data-fazer="entrar"]');
  await cel.waitForSelector('.mesas');
}
const enviar = async cel => { await cel.click('[data-ir="carrinho"]'); await cel.click('[data-fazer="enviar"]'); };

comRede('dois garçons lançam na mesma mesa sem internet, e tudo sai na cozinha', async ({ banco, abrir }) => {
  const p = await preparar({ banco, abrir }), { tela } = p, erros = [];
  await ligar(tela);
  const a = await novoCelular(erros), b = await novoCelular(erros);
  await autorizar(tela, a, 'Celular da Ana');
  // Só aparece quem trabalha nas mesas: o entregador não.
  assert.deepEqual(await a.locator('[data-pessoa]').allInnerTexts(), ['Ana Dona', 'Caio Salão']);
  await entrarComPin(a, 'ana');
  await autorizar(tela, b, 'Celular do Caio');
  await entrarComPin(b, 'caio');

  // Cai a internet: a rede do restaurante continua.
  await p.mudarInternet(false);
  await a.click('[data-livre="5"]');
  await a.click('[data-pessoas="4"]');
  await a.click('[data-prato="p1"]');
  await a.check('input[name="tam"][value="Grande"]');
  await a.check('input[name="sabor"][value="p2"]');
  await a.check('input[value="Catupiry"]');
  await a.fill('#mObs', 'bem assada');
  assert.match(await a.innerText('[data-fazer="colocar"]'), /80,00/);
  await a.click('[data-fazer="colocar"]');
  await enviar(a);
  await a.waitForSelector('.totais');
  let c = await conta(tela, 5);
  assert.deepEqual([c.itens.length, c.pessoas, c.subtotal, c.itens[0].preco, c.itens[0].obs, c.itens[0].por, c.lancadoPor], [1, 4, 80, 80, 'bem assada', 'Ana Dona', 'Ana Dona']);

  // O outro garçom vê a mesa ocupada e lança nela.
  await b.click('[data-conta]');
  await b.click('[data-ir="cardapio"]');
  await b.fill('#busca', 'guar');
  await b.click('[data-prato="p20"]');
  await b.click('[data-prato="p20"]');
  await enviar(b);
  await b.waitForSelector('.totais');
  c = await conta(tela, 5);
  assert.deepEqual(c.itens.map(i => [i.nome, i.qtd, i.por]), [['Pizzas: Grande 2 sabores', 1, 'Ana Dona'], ['Guaraná', 2, 'Caio Salão']]);
  assert.equal((await tela.evaluate(() => db.pedidos.filter(ehMesa).length)), 1);
  await esperar(async () => (await papeis(p)).length === 2);
  const l = await papeis(p);
  assert.match(l[0], /MESA 5[\s\S]*Margherita[\s\S]*bem assada/);
  assert.match(l[1], /MESA 5[\s\S]*2x Guaraná/);
  assert.doesNotMatch(l[1], /Margherita/);
  // A primeira tela se atualiza sozinha, e a conta sai no caixa.
  await a.waitForSelector('text=2× Guaraná');
  await a.click('[data-fazer="pedirConta"]');
  await esperar(async () => (await papeis(p)).length === 3);
  await b.click('[data-ir="mesas"]');
  await b.waitForSelector('.mesa.conta');
  assert.deepEqual(erros, []);
  // O caixa volta a mandar para a nuvem o que os celulares lançaram.
  await p.mudarInternet(true);
  await esperar(() => banco.registros.has('pedidos|' + c.id));
});

comRede('resposta perdida e caixa fechado: o pedido fica no celular e não sai duas vezes', async ({ banco, abrir }) => {
  const p = await preparar({ banco, abrir });
  let { tela } = p;
  await ligar(tela);
  const cel = await novoCelular();
  await autorizar(tela, cel, 'Celular');
  await entrarComPin(cel, 'caio');
  // O caixa grava, mas a resposta não chega ao celular.
  let perdidas = 0;
  await cel.route('**/api/lancar', async r => { await r.fetch(); perdidas++; await r.abort(); }, { times: 1 });
  await cel.click('[data-livre="3"]'); await cel.click('[data-pessoas="2"]');
  await cel.click('[data-categoria="Bebidas"]'); await cel.click('[data-prato="p20"]');
  await enviar(cel);
  await cel.waitForSelector('.totais');
  assert.equal(perdidas, 1);
  assert.deepEqual((await conta(tela, 3)).itens.map(i => i.qtd), [1]);
  await esperar(async () => (await papeis(p)).length === 1);

  // O computador do caixa cai no meio do serviço.
  await p.matar();
  await cel.click('[data-ir="cardapio"]'); await cel.click('[data-prato="p20"]');
  await enviar(cel);
  await cel.waitForSelector('text=Ainda NÃO enviado');
  assert.match(await cel.innerText('#avisoRede'), /1 pedido AINDA NÃO foi enviado/);
  await new Promise(r => setTimeout(r, 2500));
  const q = await abrir();
  await crmAberto(q.tela);
  // O aparelho continua autorizado, mas a pessoa digita o PIN de novo. O pedido guardado vai em seguida.
  await cel.waitForSelector('[data-pessoa]', { timeout: 30000 });
  await cel.reload();
  await entrarComPin(cel, 'caio');
  await esperar(async () => ((await conta(q.tela, 3)) || { itens: [] }).itens.reduce((s, i) => s + i.qtd, 0) === 2);
  await cel.waitForSelector('#avisoRede', { state: 'hidden' });
});

comRede('prato esgotado volta para o garçom; cancelar pede a senha do gerente', async ({ banco, abrir }) => {
  const p = await preparar({ banco, abrir }), { tela } = p;
  await ligar(tela);
  const cel = await novoCelular();
  await autorizar(tela, cel, 'Celular');
  await entrarComPin(cel, 'caio');
  await cel.click('[data-livre="7"]'); await cel.click('[data-pessoas="2"]');
  await cel.click('[data-categoria="Bebidas"]'); await cel.click('[data-prato="p20"]'); await cel.click('[data-prato="p20"]');
  await cel.click('[data-ir="carrinho"]');
  await tela.evaluate(() => { buscarPor('cardapio', 'p20').disponivel = false; salvar(); });
  await cel.click('[data-fazer="enviar"]');
  await cel.waitForSelector('.nota.alerta:has-text("Guaraná está esgotado")');
  assert.equal(await conta(tela, 7), null);
  assert.equal(await cel.locator('.item').count(), 1);
  await tela.evaluate(() => { buscarPor('cardapio', 'p20').disponivel = true; salvar(); });
  await cel.click('[data-fazer="enviar"]');
  await cel.click('[data-item]');
  await cel.selectOption('#cMotivo', { index: 1 });
  await cel.fill('#cSenha', '1111');
  await cel.click('[data-fazer="cancelar"]');
  await cel.waitForSelector('text=Senha do gerente incorreta');
  assert.equal((await conta(tela, 7)).itens[0].qtd, 2);
  await cel.fill('#cSenha', '4321');
  await cel.click('[data-fazer="cancelar"]');
  await cel.waitForSelector('text=1× Guaraná');
  const c = await conta(tela, 7);
  assert.deepEqual([c.itens[0].qtd, c.baixas[0].por, c.baixas[0].autorizou], [1, 'Caio Salão', 'senha do gerente']);
  await esperar(async () => (await papeis(p)).some(t => /CANCELAR/.test(t)));
});

comRede('sem código, autorização e PIN ninguém entra; tirar o acesso vale na hora', async ({ banco, abrir }) => {
  const { tela } = await preparar({ banco, abrir });
  await ligar(tela);
  const cel = await novoCelular(), site = await autorizar(tela, cel, 'Celular');
  const chave = await cel.evaluate(() => G.chave);
  const api = (acao, dados = {}, h = {}) => fetch(`${site}/api/${acao}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-garcom': '1', ...h }, body: JSON.stringify(dados) }).then(async r => [r.status, await r.json()]);
  assert.equal((await api('mesas'))[1].codigo, 'aparelho');
  assert.equal((await api('mesas', {}, { 'x-aparelho': 'inventada' }))[1].codigo, 'aparelho');
  assert.equal((await api('mesas', {}, { 'x-aparelho': chave }))[1].codigo, 'pin');
  assert.equal((await api('parear', { codigo: '000000', nome: 'x' }))[1].erro !== undefined, true);
  // Entregador não entra nas mesas, mesmo com o PIN certo. A API não aceita ação desconhecida.
  assert.equal((await api('entrar', { pessoa: 'rui', pin: '1234' }, { 'x-aparelho': chave }))[1].ok, false);
  assert.ok((await api('apagarTudo', {}, { 'x-aparelho': chave }))[0] >= 400);
  // Só os arquivos da tela do garçom são entregues.
  for (const c of ['/index.html', '/app.js', '/../app.js', '/%2e%2e/app.js', '/js/nuvem.js']) assert.equal((await fetch(site + c)).status, 404, c);
  await entrarComPin(cel, 'caio');
  await tela.click('[data-acao="redeRemover"]');
  await tela.click('#janelaOk');
  await cel.waitForSelector('#codigo');
  const sessao = await cel.evaluate(() => G.sessao);
  assert.equal(sessao, '');
  assert.equal((await api('mesas', {}, { 'x-aparelho': chave }))[1].codigo, 'aparelho');
});

comRede('o que o caixa recusa ou fecha não some do celular', async ({ banco, abrir }) => {
  const { tela } = await preparar({ banco, abrir }), erros = [];
  await ligar(tela);
  const cel = await novoCelular(erros);
  await autorizar(tela, cel, 'Celular');
  await entrarComPin(cel, 'caio');
  const lancar = async (mesa, prato = 'p20') => { await cel.click(`[data-livre="${mesa}"]`); await cel.click('[data-pessoas="2"]'); await cel.click('[data-categoria="Bebidas"]'); await cel.click(`[data-prato="${prato}"]`); };
  await lancar(5); await enviar(cel); await cel.waitForSelector('.totais');
  // Itens começados na mesa 5, e o caixa junta a mesa 5 na 8.
  await cel.click('[data-ir="cardapio"]'); await cel.click('[data-prato="p20"]');
  await cel.click('.topo [data-ir="conta"]'); await cel.click('.topo [data-ir="mesas"]');
  await tela.evaluate(() => { mudarEtapa(Mesas.contaDa(5), 'Cancelado'); salvar(); });
  await cel.waitForSelector('.recusado:has-text("Mesa 5: 1 item(ns)")');
  assert.match(await cel.innerText('#avisoRede'), /NÃO ENVIADO: mesa 5/);
  // O preço mudou depois de escolhido: avisa antes de gravar e mostra o novo.
  await cel.click('[data-rascunho]');
  await cel.route('**/api/mesas', r => r.abort());
  await tela.evaluate(() => { buscarPor('cardapio', 'p20').preco = 12; salvar(); });
  await cel.click('[data-fazer="enviar"]');
  await cel.waitForSelector('.nota.alerta:has-text("mudou para R$")');
  assert.equal(await conta(tela, 5), null);
  assert.match(await cel.innerText('[data-fazer="enviar"]'), /12,00/);
  await cel.unroute('**/api/mesas');
  await cel.click('[data-fazer="enviar"]'); await cel.waitForSelector('.totais');
  assert.equal((await conta(tela, 5)).subtotal, 12);
  assert.equal(await cel.isVisible('#avisoRede'), false);
  // Botão Voltar do celular: volta uma tela, sem sair.
  await cel.goBack().catch(() => {}); await cel.waitForSelector('.mesas');
  // Toque triplo: não atravessa as telas.
  await cel.waitForTimeout(400);
  await cel.locator('[data-livre="9"]').dblclick({ delay: 20 });
  assert.equal(await cel.evaluate(() => T.nome), 'pessoas');
  assert.deepEqual(erros, []);
});

comRede('disco sem gravar: nada sai como certo, e o papel sai uma vez só', async ({ banco, abrir }) => {
  const p = await preparar({ banco, abrir }), { tela } = p;
  await ligar(tela);
  const cel = await novoCelular();
  await autorizar(tela, cel, 'Celular');
  await entrarComPin(cel, 'caio');
  const disco = ligado => tela.evaluate(l => { window.gravarDeVerdade ??= Guarda.gravarDb; Guarda.gravarDb = l ? gravarDeVerdade : () => { throw new Error('disco cheio'); }; }, ligado);
  await cel.click('[data-livre="4"]'); await cel.click('[data-pessoas="2"]'); await cel.click('[data-categoria="Bebidas"]'); await cel.click('[data-prato="p20"]'); await cel.click('[data-prato="p20"]');
  await disco(false);
  await enviar(cel);
  await cel.waitForSelector('text=Ainda NÃO enviado');
  assert.equal((await papeis(p)).length, 0);
  await disco(true);
  await cel.waitForSelector('.totais');
  await esperar(async () => (await papeis(p)).length === 1);
  assert.doesNotMatch((await papeis(p))[0], /REPETIDA/);
  await cel.click('[data-item]');
  await cel.fill('#cQtd', '');
  await cel.selectOption('#cMotivo', { index: 1 }); await cel.fill('#cSenha', '4321');
  await cel.click('[data-fazer="cancelar"]');
  await cel.waitForSelector('text=Digite quantos, de 1 a 2');
  await disco(false);
  await cel.fill('#cQtd', '1'); await cel.fill('#cSenha', '4321'); await cel.click('[data-fazer="cancelar"]');
  await cel.waitForSelector('text=ainda NÃO foi cancelado');
  await disco(true);
  await cel.fill('#cSenha', '4321'); await cel.click('[data-fazer="cancelar"]');
  await cel.waitForSelector('text=1× Guaraná');
  await esperar(async () => (await papeis(p)).filter(t => /CANCELAR/.test(t)).length === 1);
  assert.equal((await conta(tela, 4)).itens[0].qtd, 1);
});

comRede('recarregar o caixa mantém o PIN; desativado e senha errada param só aquele celular', async ({ banco, abrir }) => {
  const { tela } = await preparar({ banco, abrir });
  await ligar(tela);
  const a = await novoCelular(), b = await novoCelular();
  await autorizar(tela, a, 'A'); await entrarComPin(a, 'caio');
  await autorizar(tela, b, 'B'); await entrarComPin(b, 'ana');
  await tela.reload(); await crmAberto(tela);
  await esperar(() => tela.evaluate(() => Rede.ligada));
  await a.click('[data-livre="2"]'); await a.click('[data-pessoas="2"]'); await a.click('[data-categoria="Bebidas"]'); await a.click('[data-prato="p20"]');
  await enviar(a); await a.waitForSelector('.totais');
  // Três senhas erradas: este celular espera; a senha continua valendo no caixa e no outro celular.
  await a.click('[data-item]');
  for (let i = 0; i < 3; i++) { await a.selectOption('#cMotivo', { index: 1 }); await a.fill('#cSenha', '1111'); await a.click('[data-fazer="cancelar"]'); await a.waitForSelector('text=incorreta'); }
  await a.fill('#cSenha', '4321'); await a.click('[data-fazer="cancelar"]');
  await a.waitForSelector('text=Muitas tentativas erradas neste celular');
  assert.equal(await tela.evaluate(() => conferirSenhaDoGerente('4321')), '');
  await b.click('[data-conta]'); await b.click('[data-item]'); await b.selectOption('#cMotivo', { index: 1 }); await b.fill('#cSenha', '4321'); await b.click('[data-fazer="cancelar"]');
  await b.waitForSelector('text=Nenhum item');
  // Caio sai da equipe: o celular dele para na hora, o da Ana continua.
  banco.pessoasComPin = [ANA, { ...CAIO, ativo: false }];
  await tela.evaluate(() => carregarEquipeAcessos());
  await a.click('.topo [data-ir="conta"]');
  await a.waitForSelector('text=Quem é você?');
  await a.waitForFunction(() => document.querySelectorAll('[data-pessoa]').length === 1);
  await b.click('.topo [data-ir="mesas"]'); await b.waitForSelector('.mesas');
});

comRede('caixa principal numera 1, 2, 3 e o outro computador usa uma letra', async ({ banco, abrir, pastas }) => {
  const { tela } = await preparar({ banco, abrir });
  await ligar(tela);
  await esperar(() => banco.registros.get('config|config').dados.caixaPrincipal);
  const dois = await abrir(1);
  await entrar(dois.tela);
  const numero = t => t.evaluate(() => numeroDe(novaNumeracao()));
  assert.equal(await numero(tela), '1');
  const letra = await numero(dois.tela);
  assert.match(letra, /^[A-Z]1$/);
  // Depois de fechar e abrir, a letra é a mesma e nada parece "estragado".
  await dois.fechar();
  const denovo = await abrir(1);
  await crmAberto(denovo.tela);
  assert.equal(await numero(denovo.tela), letra);
  assert.deepEqual(readdirSync(path.join(pastas[1], 'dados')).filter(a => a.includes('estragado')), []);
});
