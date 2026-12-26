// Quando algo dá errado (queda de energia, servidor ruim, internet lenta), nada pode se perder.
import assert from 'node:assert/strict';
import { comPrograma, crmAberto, entrar, esperar } from './apoio.mjs';

const pausa = ms => new Promise(r => setTimeout(r, ms));
const clientes = tela => tela.evaluate(() => db.clientes.map(c => c.nome));
const novoCliente = (tela, nome) => tela.evaluate(n => { db.clientes.push({ id: novoId(), nome: n, telefone: '21988880000' }); salvar(); }, nome);
const aviso = tela => tela.textContent('#statusNuvem');
const naNuvem = banco => [...banco.registros.values()].filter(l => l.tipo === 'clientes' && !l.apagado).map(l => l.dados.nome);
const salvoNaNuvem = tela => esperar(async () => /Salvo na nuvem/.test(await aviso(tela)));

comPrograma('queda de energia: o que foi salvo até 2 segundos antes continua lá', async ({ banco, abrir }) => {
  const a = await abrir();
  await entrar(a.tela);
  await a.mudarInternet(false);
  for (let i = 1; i <= 5; i++) { await novoCliente(a.tela, 'Cliente ' + i); await pausa(500); }
  await pausa(2000);
  await a.matar();
  banco.internet = false;
  const b = await abrir();
  await crmAberto(b.tela);
  assert.equal((await clientes(b.tela)).length, 6);
});

comPrograma('a tela caiu: o programa abre de novo sozinho', async ({ abrir }) => {
  const { programa, tela } = await abrir();
  await entrar(tela);
  const pid = () => programa.evaluate(({ BrowserWindow }) => { const p = BrowserWindow.getAllWindows()[0].webContents; return p.isCrashed() ? 0 : p.getOSProcessId(); });
  const antes = await pid();
  await programa.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
  await esperar(async () => { const p = await pid(); return p && p !== antes; }, 15000);
});

for (const codigo of [500, 502, 401, 400]) {
  comPrograma(`servidor responde ${codigo}: a mudança espera e sobe depois`, async ({ banco, abrir }) => {
    const { tela } = await abrir();
    await entrar(tela);
    banco.regra = p => p.metodo === 'POST' && p.caminho.endsWith('/registros') ? codigo : null;
    await novoCliente(tela, 'Não Me Perca');
    await esperar(async () => /\d alteraç(ão|ões) esperando/.test(await aviso(tela)) && banco.pedidosRecebidos.includes('POST /rest/v1/registros'));
    await tela.reload(); // reabrir com o servidor ainda ruim não pode apagar nada
    await crmAberto(tela);
    assert.ok((await clientes(tela)).includes('Não Me Perca'));
    banco.regra = null;
    await esperar(() => naNuvem(banco).includes('Não Me Perca'));
    await salvoNaNuvem(tela);
  });
}

comPrograma('servidor fora do ar ao abrir: usa a cópia deste computador e envia quando ele voltar', async ({ banco, abrir }) => {
  const { tela } = await abrir();
  await entrar(tela);
  banco.regra = p => p.caminho.endsWith('/registros') ? 502 : null;
  await tela.reload();
  await crmAberto(tela);
  await novoCliente(tela, 'Com Servidor Fora');
  await esperar(async () => /Servidor fora do ar/.test(await aviso(tela)));
  banco.regra = null;
  await esperar(() => naNuvem(banco).includes('Com Servidor Fora'));
});

comPrograma('servidor que não responde: o CRM abre mesmo assim', async ({ banco, abrir }) => {
  const { tela } = await abrir();
  await entrar(tela);
  banco.regra = p => p.caminho.endsWith('/registros') ? 'pendurar' : null;
  await tela.reload();
  await crmAberto(tela); // limite de 20 segundos
  assert.deepEqual(await clientes(tela), ['Cliente da Nuvem']);
});

comPrograma('primeira entrada com internet lenta: demora, mas abre', async ({ banco, abrir }) => {
  const { tela, programa } = await abrir();
  await programa.evaluate(({ webContents }) => {
    const anotar = (...x) => (globalThis.passos ??= []).push([Date.now() % 1e6, ...x].join(' '));
    for (const e of ['did-start-navigation', 'did-fail-load', 'did-fail-provisional-load', 'did-navigate']) webContents.getAllWebContents()[0].on(e, (ev, ...x) => anotar(e, ev.url ?? '', ...x));
  });
  banco.regra = p => /user|membros/.test(p.caminho) ? pausa(3500).then(() => null) : null;
  await tela.waitForURL(/entrar\.html/);
  await tela.fill('#email', 'teste@exemplo.com');
  await tela.fill('#senha', 'senha-de-teste');
  await tela.click('#btnEntrar');
  await tela.waitForURL(/index\.html/, { timeout: 30000 }).catch(async erro => {
    // Falhou uma vez no Windows sem dizer por quê: mostra o que estava na tela e o que o servidor recebeu.
    const visto = await tela.evaluate(() => [location.href, document.querySelector('#msgEntrar')?.textContent, document.querySelector('#btnEntrar')?.textContent, document.querySelector('#email')?.value]);
    throw new Error(`${erro.message}\nTela: ${JSON.stringify(visto)}\nPedidos: ${banco.pedidosRecebidos.join(', ')}\nNavegação: ${(await programa.evaluate(() => globalThis.passos ?? [])).join('\n')}`);
  });
  await crmAberto(tela);
  assert.deepEqual(await clientes(tela), ['Cliente da Nuvem']);
});

comPrograma('a troca para a tela do sistema para no meio: tenta de novo sozinha', async ({ abrir }) => {
  const { tela, programa } = await abrir();
  await tela.waitForURL(/entrar\.html/);
  await programa.evaluate(({ webContents }) => { webContents.getAllWebContents()[0].once('will-navigate', e => { globalThis.parou = e.url; e.preventDefault(); }); });
  await tela.fill('#email', 'teste@exemplo.com');
  await tela.fill('#senha', 'senha-de-teste');
  await tela.click('#btnEntrar');
  await crmAberto(tela);
  assert.equal(await programa.evaluate(() => globalThis.parou), 'app://crm/index.html');
});

comPrograma('uma resposta atrasada do servidor não desfaz o que acabou de ser salvo', async ({ banco, abrir }) => {
  const { tela } = await abrir();
  await entrar(tela);
  await pausa(1000);
  banco.gravar('clientes', 'cli1', { id: 'cli1', nome: 'Nome Velho', telefone: '1' });
  const velho = { ...banco.registros.get('clientes|cli1') };
  await tela.evaluate(() => Nuvem.buscarAgora());
  await esperar(async () => (await clientes(tela)).includes('Nome Velho'));
  // A próxima busca sai agora, mas a resposta (antiga) só chega depois do envio.
  const original = banco.atender.bind(banco);
  let atrasou = false;
  banco.atender = async rota => {
    const u = new URL(rota.request().url());
    if (!atrasou && rota.request().method() === 'GET' && u.searchParams.has('atualizado_em')) {
      atrasou = true;
      await pausa(3000);
      return rota.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([velho]) });
    }
    return original(rota);
  };
  const busca = tela.evaluate(() => Nuvem.buscarAgora());
  await esperar(() => atrasou);
  await tela.evaluate(() => { db.clientes[0].nome = 'Nome Novo'; salvar(); });
  await busca;
  assert.deepEqual(await clientes(tela), ['Nome Novo']);
  await pausa(1000);
  assert.deepEqual(naNuvem(banco), ['Nome Novo']);
});

comPrograma('entrar com o servidor fora do ar: a mensagem não culpa a internet', async ({ banco, abrir }) => {
  const { tela, mudarInternet } = await abrir();
  await tela.waitForURL(/entrar\.html/);
  const tentar = async () => {
    await tela.fill('#email', 'teste@exemplo.com');
    await tela.fill('#senha', 'senha-de-teste');
    await tela.click('#btnEntrar');
    await tela.waitForSelector('#btnEntrar:enabled');
    return tela.textContent('#msgEntrar');
  };
  banco.internet = false; // o servidor não responde, mas o computador está conectado
  assert.match(await tentar(), /servidor do sistema não respondeu/);
  await mudarInternet(false);
  assert.match(await tentar(), /Sem conexão com a internet/);
});
