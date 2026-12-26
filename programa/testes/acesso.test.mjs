// Várias pessoas e computadores: troca de usuário, papéis, PIN, restaurantes. Cada um vê só o que pode, sem perder nada.
import assert from 'node:assert/strict';
import { comPrograma, crmAberto, entrar, esperar } from './apoio.mjs';

const novoCliente = (tela, nome) => tela.evaluate(n => { db.clientes.push({ id: novoId(), nome: n, telefone: '21988880000' }); salvar(); }, nome);
const aviso = tela => tela.textContent('#statusNuvem');
const naNuvem = banco => [...banco.registros.values()].filter(l => l.tipo === 'clientes' && !l.apagado).map(l => l.dados.nome);
const salvoNaNuvem = tela => esperar(async () => /Salvo na nuvem/.test(await aviso(tela)));

comPrograma('configurações mudadas em dois computadores: ficam as duas mudanças', async ({ banco, abrir }) => {
  const a = await abrir(0), b = await abrir(1);
  await entrar(a.tela); await entrar(b.tela);
  await a.tela.evaluate(() => { proximoNumeroPedido(); salvar(); });
  await salvoNaNuvem(a.tela);
  await b.tela.evaluate(() => Nuvem.buscarAgora());
  // Só o computador A fica sem internet: dois pedidos feitos nele, enquanto B muda o nome do restaurante.
  await a.programa.context().setOffline(true);
  await a.tela.evaluate(() => { proximoNumeroPedido(); proximoNumeroPedido(); salvar(); });
  const numero = await a.tela.evaluate(() => db.config.proximoNumero);
  await b.tela.evaluate(() => { db.config.nomeRestaurante = 'Nome Novo'; db.config.pinGerente = '4321'; salvar(); });
  await esperar(() => banco.registros.get('config|config').dados.nomeRestaurante === 'Nome Novo');
  await a.programa.context().setOffline(false);
  await esperar(() => banco.registros.get('config|config').dados.proximoNumero === numero);
  const final = banco.registros.get('config|config').dados;
  assert.equal(final.nomeRestaurante, 'Nome Novo');
  assert.equal(final.pinGerente, '4321');
  assert.equal(await a.tela.evaluate(() => db.config.nomeRestaurante), 'Nome Novo');
});

comPrograma('mudança do dono sem internet não se perde quando um atendente entra depois', async ({ banco, abrir }) => {
  banco.gravar('cardapio', 'p1', { id: 'p1', nome: 'Lasanha', preco: 50 });
  const { tela, mudarInternet } = await abrir();
  await entrar(tela);
  await mudarInternet(false);
  await tela.evaluate(() => { db.cardapio[0].preco = 60; salvar(); });
  await tela.evaluate(() => { void Sessao.sair(); });
  await tela.waitForURL(/entrar\.html/);
  await mudarInternet(true);

  banco.papel = 'atendente';
  banco.recusar = l => l.tipo === 'cardapio' && banco.papel === 'atendente';
  await entrar(tela);
  assert.equal(await tela.evaluate(() => db.cardapio[0].preco), 50);
  await tela.evaluate(() => { void Sessao.sair(); });

  banco.papel = 'dono';
  await entrar(tela);
  await esperar(() => banco.registros.get('cardapio|p1').dados.preco === 60);
  assert.equal(await tela.evaluate(() => db.cardapio[0].preco), 60);
});

comPrograma('papel rebaixado enquanto estava sem internet: a mudança feita antes fica guardada', async ({ banco, abrir }) => {
  banco.gravar('cardapio', 'p1', { id: 'p1', nome: 'Lasanha', preco: 50 });
  const a = await abrir();
  await entrar(a.tela);
  await a.fechar();
  banco.internet = false;
  const b = await abrir();
  await crmAberto(b.tela);
  await b.tela.evaluate(() => { db.cardapio[0].preco = 60; salvar(); });
  banco.papel = 'atendente';
  banco.recusar = l => l.tipo === 'cardapio' && banco.papel === 'atendente';
  await b.mudarInternet(true);
  await esperar(() => b.tela.evaluate(() => window.usuarioAtual && usuarioAtual.papel === 'atendente' && !usuarioAtual.offline && Nuvem.ativo && Nuvem.pendentes === 0).catch(() => false));
  await crmAberto(b.tela);
  banco.papel = 'dono';
  await b.tela.reload();
  await crmAberto(b.tela);
  await esperar(() => banco.registros.get('cardapio|p1').dados.preco === 60);
});

comPrograma('a rede cai logo depois de outra pessoa entrar: não mostra os dados que só o dono via', async ({ banco, abrir }) => {
  banco.gravar('contas', 'c1', { id: 'c1', descricao: 'Aluguel', valor: 5000 });
  const { tela } = await abrir();
  await entrar(tela);
  await tela.evaluate(() => { void Sessao.sair(); });
  banco.papel = 'atendente';
  await tela.waitForURL(/entrar\.html/);
  banco.regra = p => p.caminho.endsWith('/registros') ? 502 : null;
  await tela.fill('#email', 'teste@exemplo.com');
  await tela.fill('#senha', 'senha-de-teste');
  await tela.click('#btnEntrar');
  await tela.waitForSelector('#painelEntrada', { timeout: 20000 });
  assert.equal(await tela.evaluate(() => db), null);
});

comPrograma('"Sair" sem internet sai de verdade', async ({ abrir }) => {
  const { tela, mudarInternet } = await abrir();
  await entrar(tela);
  await mudarInternet(false);
  await tela.evaluate(() => { void Sessao.sair(); });
  await tela.waitForURL(/entrar\.html/);
  await mudarInternet(true);
  await tela.goto('app://crm/index.html', { waitUntil: 'commit', timeout: 5000 }).catch(() => {});
  await tela.waitForURL(/entrar\.html/);
  assert.equal(await tela.evaluate(() => Object.keys(localStorage).filter(c => /auth-token/.test(c)).length), 0);
});

comPrograma('login recusado pelo servidor: pede para entrar de novo e guarda o que falta enviar', async ({ banco, abrir }) => {
  banco.segundosDeLogin = 1;
  const { tela, mudarInternet } = await abrir();
  await entrar(tela);
  await mudarInternet(false);
  await novoCliente(tela, 'Antes De Entrar De Novo');
  banco.loginRevogado = true;
  await mudarInternet(true);
  await esperar(async () => /Entre de novo para enviar/.test(await aviso(tela)));
  banco.segundosDeLogin = 3600;
  await tela.click('#statusNuvem');
  await entrar(tela);
  await esperar(() => naNuvem(banco).includes('Antes De Entrar De Novo'));
});

comPrograma('modo balcão sem internet: não libera as telas do dono', async ({ banco, abrir }) => {
  banco.pessoasComPin = [
    { id: 'a', nome: 'Ana', papel: 'dono', ativo: true, tem_pin: true },
    { id: 'b', nome: 'Beto', papel: 'caixa', ativo: true, tem_pin: true }
  ];
  const { tela, mudarInternet } = await abrir();
  await entrar(tela);
  await tela.evaluate(() => { Balcao.salvarConfig({ ativo: true, minutos: 2 }); return Balcao.pedirPin(); });
  assert.equal(await tela.locator('.balcao-pessoa').count(), 2);
  assert.equal(await tela.evaluate(() => papelAtual()), 'bloqueado');
  assert.equal(await tela.locator('#menu button').count(), 0);

  await mudarInternet(false);
  await tela.reload();
  await tela.waitForSelector('.balcao-pessoa');
  assert.equal(await tela.locator('.balcao-pessoa').count(), 1); // só o Beto
  await tela.click('.balcao-pessoa');
  assert.equal(await tela.evaluate(() => papelAtual()), 'caixa');
  await tela.evaluate(() => irPara('dre'));
  assert.notEqual(await tela.evaluate(() => estado.pagina), 'dre');

  // A internet voltou: pede o PIN.
  await mudarInternet(true);
  await tela.waitForSelector('.balcao-teclado');
  await tela.click('.balcao-pessoa[data-id="a"]');
  await tela.keyboard.type('1234');
  await tela.keyboard.press('Enter');
  await esperar(() => tela.evaluate(() => papelAtual() === 'dono'));
  assert.equal(await tela.evaluate(() => document.querySelector('.app').inert), false);
});

comPrograma('troca de restaurante sem internet, e volta', async ({ banco, abrir }) => {
  banco.restaurantes = [banco.restaurantes[0], { id: '33333333-3333-4333-8333-333333333333', nome: 'Segunda Casa' }];
  const { tela, mudarInternet } = await abrir();
  const escolher = async nome => { await tela.click(`.restaurante:has-text("${nome}")`); await crmAberto(tela); };
  await tela.waitForURL(/entrar\.html/);
  await tela.fill('#email', 'teste@exemplo.com');
  await tela.fill('#senha', 'senha-de-teste');
  await tela.click('#btnEntrar');
  await escolher('Segunda Casa');
  await tela.click('text=Trocar restaurante');
  await escolher('Cantina Teste');
  await mudarInternet(false);
  await tela.click('text=Trocar restaurante');
  await escolher('Segunda Casa');
  assert.equal(await tela.evaluate(() => usuarioAtual.empresa), 'Segunda Casa');
});
