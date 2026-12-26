import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { comPrograma, crmAberto, entrar, esperar } from './apoio.mjs';

const { caminhoDoArquivo } = createRequire(import.meta.url)('../compilado/arquivos.js');

const clientes = tela => tela.evaluate(() => db.clientes.map(c => c.nome));
const novoCliente = (tela, nome) => tela.evaluate(n => { db.clientes.push({ id: novoId(), nome: n, telefone: '21988880000' }); salvar(); }, nome);

test('só entrega arquivos de dentro da pasta do CRM', () => {
  const pasta = process.platform === 'win32' ? 'C:\\programa\\crm' : '/programa/crm';
  assert.ok(caminhoDoArquivo(pasta, 'app://crm/js/nuvem.js').endsWith('nuvem.js'));
  assert.ok(caminhoDoArquivo(pasta, 'app://crm/').endsWith('index.html'));
  assert.equal(caminhoDoArquivo(pasta, 'app://outro/index.html'), null);
  assert.equal(caminhoDoArquivo(pasta, 'app://crm/%00'), null);
  assert.equal(caminhoDoArquivo(pasta, 'app://crm/%E0%A4%A'), null);
  for (const fuga of ['app://crm/../../segredo.txt', 'app://crm/%2e%2e/%2e%2e/segredo.txt', 'app://crm/..%2f..%2fsegredo.txt', 'app://crm/..%5c..%5csegredo.txt']) {
    const r = caminhoDoArquivo(pasta, fuga);
    assert.ok(r === null || r.startsWith(pasta), fuga + ' saiu da pasta: ' + r);
  }
});

comPrograma('primeira vez sem internet: mostra a tela de entrar com o visual completo', async ({ banco, abrir }) => {
  banco.internet = false;
  const { tela } = await abrir();
  await tela.waitForURL(/entrar\.html/);
  await tela.waitForFunction(() => document.fonts.ready.then(() => document.fonts.check('600 16px Inter')));
  const letras = await tela.evaluate(async () => { await document.fonts.load('700 20px "Cormorant Garamond"'); return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')); });
  assert.ok(letras.includes('Inter') && letras.includes('Cormorant Garamond'), 'letras carregadas: ' + letras);
});

comPrograma('entra com internet, fecha e abre de novo sem internet com os mesmos dados', async ({ banco, abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  assert.deepEqual(await clientes(a.tela), ['Cliente da Nuvem']);
  await a.fechar();

  banco.internet = false;
  const b = await abrir();
  await crmAberto(b.tela);
  assert.deepEqual(await clientes(b.tela), ['Cliente da Nuvem']);
  assert.equal(await b.tela.evaluate(() => usuarioAtual.papel), 'dono');
  assert.match(await b.tela.textContent('#statusNuvem'), /Sem internet/);

  // Trabalha sem internet, fecha o programa e abre de novo: nada se perde.
  await novoCliente(b.tela, 'Cliente Sem Internet');
  await b.fechar();
  const c = await abrir();
  await crmAberto(c.tela);
  assert.deepEqual(await clientes(c.tela), ['Cliente da Nuvem', 'Cliente Sem Internet']);

  // A internet volta: a mudança sobe sozinha, uma vez só.
  await c.mudarInternet(true);
  const naNuvem = () => [...banco.registros.values()].filter(l => l.tipo === 'clientes').map(l => l.dados.nome);
  await esperar(() => naNuvem().includes('Cliente Sem Internet'));
  assert.deepEqual(naNuvem(), ['Cliente da Nuvem', 'Cliente Sem Internet']);
  await esperar(async () => /Salvo na nuvem/.test(await c.tela.textContent('#statusNuvem')));
});

comPrograma('abre sem internet mesmo com o login vencido, e não perde o que falta enviar', async ({ banco, abrir }) => {
  banco.segundosDeLogin = 1; // vence logo depois de entrar
  const a = await abrir();
  await entrar(a.tela);
  await a.mudarInternet(false);
  await novoCliente(a.tela, 'Feito Com Login Vencido');
  await a.fechar();

  const b = await abrir();
  await crmAberto(b.tela);
  assert.ok((await clientes(b.tela)).includes('Feito Com Login Vencido'));
  banco.segundosDeLogin = 3600;
  await b.mudarInternet(true);
  await esperar(() => [...banco.registros.values()].some(l => l.dados.nome === 'Feito Com Login Vencido'));
});

comPrograma('sem internet, cada papel continua vendo só o seu menu', async ({ banco, abrir }) => {
  banco.papel = 'atendente';
  const a = await abrir();
  await entrar(a.tela);
  const menu = t => t.$$eval('#menu [data-pagina]', b => b.map(x => x.dataset.pagina));
  const comInternet = await menu(a.tela);
  assert.ok(!comInternet.includes('dre'));
  await a.fechar();
  banco.internet = false;
  const b = await abrir();
  await crmAberto(b.tela);
  assert.deepEqual(await menu(b.tela), comInternet);
});

comPrograma('quem perdeu o acesso sai do CRM quando a internet volta', async ({ banco, abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await a.fechar();
  banco.internet = false;
  const b = await abrir();
  await crmAberto(b.tela);
  banco.temAcesso = false;
  await b.mudarInternet(true);
  await b.tela.waitForURL(/entrar\.html/, { timeout: 30000 });
});

comPrograma('depois de sair, não abre os dados sem internet', async ({ banco, abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(() => { void Sessao.sair(); });
  await a.tela.waitForURL(/entrar\.html/);
  await a.fechar();
  banco.internet = false;
  const b = await abrir();
  await b.tela.waitForURL(/entrar\.html/);
});

comPrograma('links de fora não abrem dentro do programa e o e-mail aponta para o site', async ({ abrir }) => {
  const { programa, tela } = await abrir();
  await entrar(tela);
  await programa.evaluate(({ shell }) => { globalThis.abertos = []; shell.openExternal = async u => { globalThis.abertos.push(u); }; });
  await tela.evaluate(() => { window.open('https://wa.me/5521999990000'); window.open('file:///etc/passwd'); location.href = 'https://exemplo.com/'; });
  await esperar(() => programa.evaluate(() => globalThis.abertos.length === 2), 5000);
  assert.deepEqual(await programa.evaluate(() => globalThis.abertos), ['https://wa.me/5521999990000', 'https://exemplo.com/']);
  assert.match(tela.url(), /^app:\/\/crm\//);
  assert.equal(programa.windows().length, 1);
  assert.equal(await tela.evaluate(() => Sessao.enderecoNovaSenha()), 'https://diitalia-itaipuacu.netlify.app/crm/nova-senha.html');
  assert.equal(await tela.evaluate(() => typeof require + typeof process), 'undefinedundefined');
});

comPrograma('o programa se identifica para o servidor sem acentos, seja qual for o nome dele', async ({ abrir }) => {
  const { programa, tela } = await abrir();
  await tela.waitForSelector('#email'); // já parou de trocar de página
  const texto = await tela.evaluate(() => navigator.userAgent);
  assert.match(texto, /^[\x20-\x7e]+$/);
  assert.match(texto, / SistemaRestaurante\/[\d.]+ Chrome\//);
  assert.equal(await programa.evaluate(({ session }) => session.defaultSession.getUserAgent()), texto);
});
