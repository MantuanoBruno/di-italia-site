// Teste de verdade da atualização, só no Windows do GitHub: instala o programa, publica uma versão maior num servidor
// daqui mesmo, deixa ele achar, baixar, instalar e reabrir sozinho, e confere que os dados continuam lá.
// Uso: node testes/atualizacao.instalado.mjs <instalador atual> <pasta com a versão maior e o latest.yml>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BancoFalso, abrirPrograma, entrar, esperar, novaPasta } from './apoio.mjs';

const [instalador, pastaNova] = process.argv.slice(2);
const servidor = http.createServer((pedido, r) => {
  const arquivo = path.join(pastaNova, path.basename(decodeURIComponent(new URL(pedido.url, 'http://x').pathname)));
  console.log('Pediram:', path.basename(arquivo));
  if (!existsSync(arquivo)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-length': statSync(arquivo).size });
  createReadStream(arquivo).pipe(r);
});
await new Promise(pronto => servidor.listen(8765, '127.0.0.1', pronto));

// Só para o usuário atual, como no computador do caixa (o usuário do GitHub é administrador). O instalador escolhe o nome da pasta.
execFileSync(instalador, ['/S', '/currentuser']);
const raiz = path.join(process.env.LOCALAPPDATA, 'Programs'), pastas = () => (existsSync(raiz) ? readdirSync(raiz) : []);
const achar = () => pastas().map(p => path.join(raiz, p)).find(p => existsSync(path.join(p, 'SistemaRestaurante.exe')));
await esperar(achar, 60000).catch(e => { throw new Error(`Não achei o programa instalado em ${raiz}: ${pastas().join(', ') || 'vazia'}. ${e.message}`); });
const pasta = achar(), exe = path.join(pasta, 'SistemaRestaurante.exe');
console.log('Instalado em', pasta);
writeFileSync(path.join(pasta, 'resources', 'app-update.yml'), 'provider: generic\nurl: http://127.0.0.1:8765\nupdaterCacheDirName: crm-restaurante-updater\n');

process.env.CRM_EXECUTAVEL = exe;
const banco = new BancoFalso(), dados = novaPasta(), versao = p => p.programa.evaluate(({ app }) => app.getVersion());
const a = await abrirPrograma(banco, dados);
await entrar(a.tela);
const antes = await versao(a);
await a.tela.evaluate(() => { db.clientes.push({ id: 'antes', nome: 'Cliente de antes' }); salvar(); });
await a.tela.waitForSelector('#avisoAtualizacao', { timeout: 120000 }).catch(async e => { throw new Error(`${e.message}\nAtualização: ${JSON.stringify(await a.tela.evaluate(() => window.programa.atualizacao.situacao()))}`); });
console.log('Versão nova baixada. Atualizando a', antes);
await a.tela.click('#avisoAtualizacao');
const fechou = new Promise(r => a.programa.once('close', r));
await a.tela.click('#janelaOk');
await fechou;

// O instalador reabre o programa sozinho (na pasta de dados normal). Espera e fecha, para abrir o nosso.
const rodando = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq SistemaRestaurante.exe', '/NH']).toString().includes('SistemaRestaurante');
await esperar(rodando, 120000);
await new Promise(r => setTimeout(r, 5000));
execFileSync('taskkill', ['/F', '/T', '/IM', 'SistemaRestaurante.exe']);
await esperar(() => !rodando(), 20000);

const b = await abrirPrograma(banco, dados);
await b.tela.waitForFunction(() => typeof db === 'object' && db && db.clientes.length, null, { timeout: 30000 });
const depois = await versao(b);
assert.notEqual(depois, antes);
assert.equal(depois, '99.0.0');
assert.ok(await b.tela.evaluate(() => db.clientes.some(c => c.id === 'antes')), 'os dados continuam depois da atualização');
await b.fechar();
servidor.close();
console.log(`Atualizou de ${antes} para ${depois}, com os dados no lugar.`);
process.exit(0);
