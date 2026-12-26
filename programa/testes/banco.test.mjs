// O banco deste computador (SQLite): gravação, dados da versão antiga e arquivo estragado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { comPrograma, crmAberto, entrar, esperar, novaPasta, apagarPasta } from './apoio.mjs';

const exigir = createRequire(import.meta.url);
const { Banco, abrirOuRecuperar } = exigir('../compilado/banco.js');
const { copiarInteiro } = exigir('../compilado/copias.js');
const CHAVE = 'crm-nuvem-11111111-1111-4111-8111-111111111111';
const arquivoDe = pasta => path.join(pasta, 'dados', 'sistema.db');
const nomes = tela => tela.evaluate(() => db.clientes.map(c => c.nome));
const noDisco = (pasta, tipo) => {
  const sql = new DatabaseSync(arquivoDe(pasta), { readOnly: true });
  try { return sql.prepare('SELECT dados FROM registros WHERE tipo = ? ORDER BY rowid').all(tipo).map(l => JSON.parse(l.dados)); } finally { sql.close(); }
};
// Estraga o arquivo no meio, como um disco com defeito.
const estragar = arquivo => { const b = readFileSync(arquivo); b.fill(0x5a, 0, Math.min(b.length, 40000)); writeFileSync(arquivo, b); };

test('grava tudo ou nada', () => {
  const pasta = novaPasta(), banco = Banco.abrir(path.join(pasta, 'a.db'));
  try {
    banco.gravarRegistros('r', [['clientes', '1', '{"id":"1"}']]);
    assert.throws(() => banco.gravarRegistros('r', [['clientes', '2', '{"id":"2"}'], ['clientes', '3', undefined]]));
    assert.deepEqual(banco.lerRegistros('r').map(l => l.id), ['1']);
    banco.gravarRegistros('r', [['clientes', '1', null]]);
    assert.equal(banco.temRegistros('r'), false);
  } finally { banco.fechar(); apagarPasta(pasta); }
});

test('arquivo vazio, sumido, de cabeça trocada ou com texto cortado: volta para a última cópia boa', () => {
  const pasta = novaPasta(), arquivo = path.join(pasta, 'a.db'), boa = path.join(pasta, 'boa.db'), vazia = path.join(pasta, 'vazia.db');
  const feitoErrado = {
    vazio: () => writeFileSync(arquivo, ''),
    sumido: () => rmSync(arquivo),
    byte18: () => { const b = readFileSync(arquivo); b[18] = 9; b[19] = 9; writeFileSync(arquivo, b); },
    byte47: () => { const b = readFileSync(arquivo); b[47] = 77; writeFileSync(arquivo, b); },
    byte60: () => { const b = readFileSync(arquivo); b.fill(0x5a, 60, 64); writeFileSync(arquivo, b); },
    texto: () => { const b = readFileSync(arquivo), i = b.indexOf('{"id":"1"'); b[i] = 0x20; writeFileSync(arquivo, b); },
  };
  try {
    const b = Banco.abrir(boa); b.gravarRegistros('r', [['clientes', '1', '{"id":"1","nome":"Ana"}']]); b.sql.exec('PRAGMA journal_mode = DELETE'); b.fechar();
    writeFileSync(vazia, '');
    for (const [nome, estragar] of Object.entries(feitoErrado)) {
      for (const fim of ['', '-wal', '-shm']) rmSync(arquivo + fim, { force: true });
      copiarInteiro(boa, arquivo);
      estragar();
      const { banco, recuperado } = abrirOuRecuperar(arquivo, () => [vazia, boa], copiarInteiro);
      assert.equal(recuperado, 'boa.db', nome);
      assert.equal(banco.lerRegistros('r').length, 1, nome);
      assert.equal(banco.lerGuardado('recuperado:r'), '1', nome);
      banco.fechar();
    }
  } finally { apagarPasta(pasta); }
});

test('não abre dados de uma versão mais nova, e não os troca por uma cópia', () => {
  const pasta = novaPasta(), arquivo = path.join(pasta, 'a.db');
  try {
    const sql = new DatabaseSync(arquivo); sql.exec('PRAGMA user_version = 99'); sql.close();
    assert.throws(() => abrirOuRecuperar(arquivo, () => { throw new Error('não era para procurar cópias'); }, copiarInteiro), /versão mais nova/);
  } finally { apagarPasta(pasta); }
});

comPrograma('cada item vira uma linha no arquivo, e já está no disco quando salvar() termina', async ({ abrir, pastas }) => {
  const a = await abrir();
  await entrar(a.tela);
  await new Promise(r => setTimeout(r, 2500)); // o login (não os dados) leva até 1 s para ir ao disco
  await a.tela.evaluate(() => { db.clientes.push({ id: 'novo', nome: 'Gravado Na Hora' }); salvar(); });
  await a.matar();
  assert.deepEqual(noDisco(pastas[0], 'clientes').map(c => c.nome), ['Cliente da Nuvem', 'Gravado Na Hora']);
  const b = await abrir();
  await crmAberto(b.tela);
  assert.ok((await nomes(b.tela)).includes('Gravado Na Hora'));
  // Apagar e esvaziar também ficam certos depois de reabrir.
  await b.mudarInternet(false);
  await b.tela.evaluate(() => { db.clientes = []; db.turnos = []; salvar(); });
  await b.fechar();
  const c = await abrir();
  await crmAberto(c.tela);
  assert.deepEqual(await c.tela.evaluate(() => [db.clientes.length, db.turnos.length]), [0, 0]);
});

comPrograma('traz os dados da versão antiga do programa (localStorage) sem perder o que faltava enviar', async ({ banco, abrir, pastas }) => {
  const a = await abrir();
  await entrar(a.tela);
  await a.mudarInternet(false);
  await a.tela.evaluate(() => { db.clientes.push({ id: 'velho', nome: 'Da Versão Antiga' }); salvar(); });
  // Deixa este computador como a versão 0.1.1 deixava: tudo no localStorage e nenhum banco.
  await a.tela.evaluate(chave => {
    const sinc = chave.replace('nuvem', 'sinc');
    localStorage.setItem(chave, JSON.stringify(db));
    // As marcas daquela versão eram feitas com os campos na ordem em que estavam.
    const velha = t => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
    const c = JSON.parse(programa.banco.ler(sinc)); delete c.formato;
    const item = k => { const [tipo, id] = k.split('|'); return tipo === 'config' ? db.config : db[tipo].find(x => x.id === id); };
    c.marcas = c.marcas.map(([k]) => [k, velha(JSON.stringify(item(k)))]);
    localStorage.setItem(sinc, JSON.stringify(c));
  }, CHAVE);
  await a.fechar();
  rmSync(path.join(pastas[0], 'dados'), { recursive: true });

  const b = await abrir();
  await crmAberto(b.tela);
  assert.deepEqual(await nomes(b.tela), ['Cliente da Nuvem', 'Da Versão Antiga']);
  assert.equal(await b.tela.evaluate(c => localStorage.getItem(c), CHAVE), null);
  assert.ok(existsSync(path.join(pastas[0], 'copias', `antes-do-banco-${CHAVE}.json`)));
  const enviadas = [];
  banco.recusar = l => { enviadas.push(l.tipo + '|' + l.id); return false; };
  await b.mudarInternet(true);
  await esperar(() => [...banco.registros.values()].some(l => l.dados.nome === 'Da Versão Antiga'));
  assert.ok(enviadas.includes('clientes|velho') && !enviadas.includes('clientes|cli1'), 'só envia o que faltava: ' + enviadas);
});

comPrograma('guarda bem mais do que os 5 MB do navegador', async ({ banco, abrir }) => {
  banco.internet = true;
  const a = await abrir();
  await entrar(a.tela);
  await a.mudarInternet(false);
  const ms = await a.tela.evaluate(() => {
    for (let i = 0; i < 20000; i++) db.pedidos.push({ id: 'p' + i, numero: i, status: 'Finalizado', data: '2025-01-01', criadoEm: '2025-01-01T12:00:00.000Z', tipo: 'Balcão', itens: [], pagamentos: [], obs: 'x'.repeat(700) });
    salvar();
    db.clientes.push({ id: 'depois', nome: 'Depois De Um Ano' });
    const t = performance.now(); salvar(); return performance.now() - t;
  });
  console.log(`# salvar um item com 20 mil pedidos guardados: ${Math.round(ms)} ms`);
  assert.ok(ms < 1500, 'demorou ' + ms);
  await a.fechar();
  const b = await abrir();
  await crmAberto(b.tela);
  assert.equal(await b.tela.evaluate(() => db.pedidos.length), 20000);
});

comPrograma('arquivo estragado: volta para a cópia de segurança e não desfaz na nuvem o que era mais novo', async ({ banco, abrir, pastas }) => {
  const a = await abrir();
  await entrar(a.tela);
  await a.mudarInternet(false);
  await a.tela.evaluate(async () => {
    db.clientes.push({ id: 'c1', nome: 'Versão Velha' }, { id: 'c2', nome: 'Só Neste Computador' }); salvar();
    await programa.copias.fazer();
  });
  // Depois da cópia, o cliente c1 muda e chega à nuvem.
  await a.tela.evaluate(() => { db.clientes.find(c => c.id === 'c1').nome = 'Versão Nova'; salvar(); });
  await a.fechar();
  banco.gravar('clientes', 'c1', { id: 'c1', nome: 'Versão Nova' });
  estragar(arquivoDe(pastas[0]));

  const b = await abrir();
  await crmAberto(b.tela);
  assert.ok((await nomes(b.tela)).includes('Versão Velha')); // sem internet, trabalha com a cópia
  assert.ok(readdirSync(path.join(pastas[0], 'dados')).some(n => n.includes('estragado')));
  await b.mudarInternet(true);
  await esperar(async () => (await nomes(b.tela)).includes('Versão Nova') && banco.registros.has('clientes|c2'));
  assert.equal(banco.registros.get('clientes|c1').dados.nome, 'Versão Nova');
  assert.equal(await b.tela.evaluate(c => Guarda.foiRecuperado(c), CHAVE), false);
});

comPrograma('prato mudado aqui sem internet e também na nuvem: fica o da nuvem', async ({ banco, abrir }) => {
  banco.gravar('cardapio', 'p1', { id: 'p1', nome: 'Lasanha', preco: 40, categoria: 'Massas' });
  banco.gravar('cardapio', 'p2', { id: 'p2', nome: 'Nhoque', preco: 30, categoria: 'Massas' });
  const a = await abrir();
  await entrar(a.tela);
  await a.mudarInternet(false);
  await a.tela.evaluate(() => { db.cardapio.find(p => p.id === 'p1').preco = 41; db.cardapio.find(p => p.id === 'p2').preco = 33; salvar(); });
  banco.gravar('cardapio', 'p1', { id: 'p1', nome: 'Lasanha', preco: 45, categoria: 'Massas' });
  await a.mudarInternet(true);
  await esperar(async () => banco.registros.get('cardapio|p2').dados.preco === 33 && await a.tela.evaluate(() => db.cardapio.find(p => p.id === 'p1').preco) === 45);
  assert.equal(banco.registros.get('cardapio|p1').dados.preco, 45);
});

comPrograma('se não conseguir gravar no disco, avisa e não apaga o pedido da nuvem depois', async ({ banco, abrir, pastas }) => {
  const a = await abrir();
  await entrar(a.tela);
  await new Promise(r => setTimeout(r, 1500));
  // Outro programa segura o arquivo por mais tempo do que o sistema espera.
  const outro = new DatabaseSync(arquivoDe(pastas[0]));
  outro.exec('BEGIN IMMEDIATE');
  await a.tela.evaluate(() => { db.clientes.push({ id: 'travado', nome: 'Com o disco travado' }); salvar(); });
  await a.tela.waitForSelector('#statusNuvem:has-text("NÃO está gravando")');
  await esperar(() => banco.registros.has('clientes|travado'));
  await a.matar();
  outro.exec('ROLLBACK'); outro.close();
  const b = await abrir();
  await crmAberto(b.tela);
  await esperar(async () => (await nomes(b.tela)).includes('Com o disco travado'));
  assert.equal(banco.registros.get('clientes|travado').apagado, false);
});

comPrograma('sangria com a janela aberta enquanto os dados chegam da nuvem não se perde', async ({ banco, abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await a.tela.evaluate(() => {
    db.caixas.push({ id: 'cx1', data: hoje(), abertoEm: new Date().toISOString(), responsavel: 'Ana', trocoInicial: 200, movimentos: [], fechadoEm: '' }); salvar();
    ACOES.movCaixa({ dataset: { tipo: 'Sangria' } });
  });
  await a.tela.fill('#movValor', '50'); await a.tela.fill('#movMotivo', 'Gás');
  await esperar(() => banco.registros.has('caixas|cx1'));
  // Muda também na nuvem, para a busca trazer o item de novo com a janela aberta.
  banco.gravar('caixas', 'cx1', { ...banco.registros.get('caixas|cx1').dados, obs: 'de outro aparelho' });
  await esperar(() => a.tela.evaluate(() => db.caixas[0].obs === 'de outro aparelho'));
  await a.tela.click('#janelaOk');
  assert.equal(await a.tela.evaluate(() => db.caixas[0].movimentos.length), 1);
  await esperar(() => banco.registros.get('caixas|cx1').dados.movimentos.length === 1);
});

comPrograma('o mesmo pedido finalizado em dois computadores sem internet vira uma venda só', async ({ banco, abrir }) => {
  banco.gravar('formas', 'f1', { id: 'f1', nome: 'Dinheiro', ativo: true, usos: ['Balcão'], conferir: true });
  banco.gravar('pedidos', 'p1', { id: 'p1', numero: 1, tipo: 'Balcão', status: 'Entregue', data: '2026-12-24', criadoEm: '2026-12-24T20:00:00.000Z', horarios: {}, itens: [], subtotal: 50, total: 50, pagamentos: [{ forma: 'Dinheiro', valor: 50 }], vendaIds: [] });
  const a = await abrir(), b = await abrir(1);
  await entrar(a.tela); await entrar(b.tela);
  await a.mudarInternet(false); await b.mudarInternet(false);
  for (const x of [a, b]) await x.tela.evaluate(() => { mudarEtapa(db.pedidos[0], 'Finalizado'); salvar(); });
  await a.mudarInternet(true); await b.mudarInternet(true);
  await esperar(() => banco.registros.get('pedidos|p1').dados.status === 'Finalizado');
  await new Promise(r => setTimeout(r, 12000));
  assert.equal([...banco.registros.values()].filter(l => l.tipo === 'vendas' && !l.apagado).length, 1);
  assert.equal(await b.tela.evaluate(() => db.vendas.length), 1);
});

comPrograma('configuração padrão de um computador não apaga a escolha feita em outro', async ({ banco, abrir }) => {
  const a = await abrir(), b = await abrir(1);
  await entrar(a.tela); await entrar(b.tela);
  await a.tela.evaluate(() => { db.config.rodapeComanda = 'Volte sempre, amigo!'; salvar(); });
  await esperar(() => banco.registros.get('config|config').dados.rodapeComanda === 'Volte sempre, amigo!');
  await b.tela.evaluate(() => { db.config.proximoNumero = 4; db.config.dataNumero = hoje(); salvar(); });
  await esperar(() => banco.registros.get('config|config').dados.proximoNumero === 4 && banco.registros.get('config|config').dados.rodapeComanda === 'Volte sempre, amigo!');
  await new Promise(r => setTimeout(r, 11000));
  assert.equal(await b.tela.evaluate(() => db.config.rodapeComanda), 'Volte sempre, amigo!');
});
