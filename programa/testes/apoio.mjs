// Apoio dos testes: abre o programa de verdade e finge ser o Supabase (nenhum teste toca no banco real).
import test from 'node:test';
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const caminhoElectron = createRequire(import.meta.url)('electron');
// O Postgres (jsonb) devolve os campos em outra ordem: primeiro os de nome mais curto. O banco falso faz igual.
const ordemDoBanco = v => Array.isArray(v) ? v.map(ordemDoBanco) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(c => [c, ordemDoBanco(v[c])])) : v;
const PASTA = path.join(import.meta.dirname, '..');
const EMPRESA = '11111111-1111-4111-8111-111111111111';
const USUARIO = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'teste@exemplo.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };

export class BancoFalso {
  internet = true;      // false = nenhum pedido chega ao servidor
  papel = 'dono';
  temAcesso = true;
  loginRevogado = false; // true = o servidor recusa renovar o login
  recusar = () => false; // recebe a linha enviada; true = "sem permissão", como as regras do banco
  regra = null;          // simula falhas: recebe {metodo, caminho}; devolve um código de erro, 'pendurar' ou nada
  pessoasComPin = [];
  restaurantes = [{ id: EMPRESA, nome: 'Cantina Teste' }];
  segundosDeLogin = 3600;
  registros = new Map();
  pedidosRecebidos = [];

  constructor() {
    this.gravar('config', 'config', { nomeRestaurante: 'Cantina Teste', nomeUsuario: 'Teste' });
    this.gravar('clientes', 'cli1', { id: 'cli1', nome: 'Cliente da Nuvem', telefone: '21999990000' });
  }
  gravar(tipo, id, dados, apagado = false) {
    this.registros.set(tipo + '|' + id, { empresa_id: EMPRESA, tipo, id, dados: ordemDoBanco(dados), apagado, atualizado_em: new Date().toISOString() });
  }
  sessao() {
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + this.segundosDeLogin;
    return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USUARIO.id, exp, role: 'authenticated' })}.assinatura`, token_type: 'bearer', expires_in: this.segundosDeLogin, expires_at: exp, refresh_token: 'renovar', user: USUARIO };
  }
  async atender(rota) {
    if (!this.internet) return rota.abort('internetdisconnected');
    const pedido = rota.request(), url = new URL(pedido.url());
    const responder = (corpo, status = 200) => rota.fulfill({
      status, contentType: 'application/json', body: JSON.stringify(corpo),
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    });
    if (pedido.method() === 'OPTIONS') return responder({});
    this.pedidosRecebidos.push(pedido.method() + ' ' + url.pathname);
    const falha = this.regra && await this.regra({ metodo: pedido.method(), caminho: url.pathname });
    if (falha === 'pendurar') return;
    if (falha) return responder({ code: 'XX000', message: 'erro do servidor' }, falha);
    if (url.pathname === '/auth/v1/token' && this.loginRevogado && url.search.includes('refresh_token')) return responder({ code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
    if (url.pathname === '/rest/v1/rpc/equipe_acessos') return responder(this.pessoasComPin);
    if (url.pathname === '/rest/v1/rpc/conferir_pin') return responder({ ok: true, ...this.pessoasComPin.find(p => p.id === JSON.parse(pedido.postData()).m) });
    if (url.pathname === '/auth/v1/token') return responder(this.sessao());
    if (url.pathname === '/auth/v1/user') return responder(USUARIO);
    if (url.pathname === '/auth/v1/logout') return responder({});
    if (url.pathname === '/rest/v1/membros') return responder(this.temAcesso ? this.restaurantes.map(r => ({ id: 'm-' + r.id, nome: 'Pessoa Teste', papel: this.papel, equipe_id: null, empresa_id: r.id, empresas: { nome: r.nome, cidade: 'Maricá', config: {} } })) : []);
    if (url.pathname === '/rest/v1/registros') {
      if (pedido.method() === 'POST') {
        const recebidas = JSON.parse(pedido.postData());
        if (recebidas.some(l => this.recusar(l))) return responder({ code: '42501', message: 'new row violates row-level security policy for table "registros"' }, 403);
        for (const l of recebidas) this.gravar(l.tipo, l.id, l.dados, l.apagado);
        return responder([], 201);
      }
      const desde = (url.searchParams.get('atualizado_em') || '').replace('gte.', '');
      let linhas = [...this.registros.values()].filter(l => !desde || l.atualizado_em >= desde);
      const tipo = url.searchParams.get('tipo');
      if (tipo) linhas = linhas.filter(l => 'eq.' + l.tipo === tipo);
      const ids = (url.searchParams.get('id') || '').match(/^in\.\((.*)\)$/);
      if (ids) linhas = linhas.filter(l => ids[1].replace(/"/g, '').split(',').includes(l.id));
      if (url.searchParams.get('apagado') === 'eq.false') linhas = linhas.filter(l => !l.apagado);
      const inicio = Number(url.searchParams.get('offset') || 0);
      return responder(linhas.slice(inicio, inicio + Number(url.searchParams.get('limit') || 1000)));
    }
    return responder([]);
  }
}

export const novaPasta = () => mkdtempSync(path.join(os.tmpdir(), 'crm-teste-'));
export const apagarPasta = p => rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

/** Abre o programa. "dados" é a pasta onde ele guarda tudo (a mesma pasta = o mesmo computador). */
export async function abrirPrograma(banco, dados) {
  const programa = await _electron.launch({
    executablePath: process.env.CRM_EXECUTAVEL || caminhoElectron,
    // O endereço do Supabase leva a lugar nenhum: nem o primeiro carregamento chega ao banco real (só o próprio computador fica de fora).
    args: [...(process.env.CRM_EXECUTAVEL ? [] : [PASTA]), '--user-data-dir=' + dados, '--no-proxy-server', '--host-resolver-rules=MAP * 127.0.0.1:9, EXCLUDE 127.0.0.1', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]
  });
  const contexto = programa.context();
  await contexto.route(/^https?:/, r => banco.atender(r));
  const tela = await programa.firstWindow();
  // As regras acima só valem para pedidos feitos depois delas: recarrega para todos passarem por aqui.
  await contexto.setOffline(!banco.internet);
  await tela.goto('app://crm/index.html', { waitUntil: 'commit', timeout: 5000 }).catch(() => {});
  return {
    programa, tela,
    async mudarInternet(ligada) { banco.internet = ligada; await contexto.setOffline(!ligada); },
    // Mata o programa sem aviso, como numa queda de energia.
    async matar() {
      // No Windows, programa.process() é só o terminal que abriu o programa: pergunta o número do processo de verdade.
      const pid = await programa.evaluate(() => process.pid);
      process.kill(pid, 'SIGKILL');
      await esperar(() => { try { process.kill(pid, 0); return false; } catch { return true; } }, 10000);
    },
    fechar: () => programa.close()
  };
}

export async function entrar(tela) {
  await tela.waitForURL(/entrar\.html/);
  await tela.fill('#email', 'teste@exemplo.com');
  await tela.fill('#senha', 'senha-de-teste');
  await tela.click('#btnEntrar');
  await crmAberto(tela);
}
// Cada teste usa "computadores" novos (pastas de dados vazias): abrir() é o primeiro, abrir(1) é o segundo.
export function comPrograma(nome, fazer) {
  test(nome, { timeout: 120000 }, async () => {
    const pastas = [novaPasta(), novaPasta()], banco = new BancoFalso(), abertos = [];
    const abrir = async (computador = 0) => { const p = await abrirPrograma(banco, pastas[computador]); abertos.push(p); return p; };
    try { await fazer({ banco, abrir, pastas }); }
    finally { for (const p of abertos) await p.fechar().catch(() => {}); pastas.forEach(apagarPasta); }
  });
}
export async function crmAberto(tela) {
  await tela.waitForURL(/index\.html/, { timeout: 20000 });
  await tela.waitForFunction(() => !document.documentElement.classList.contains('verificando') && document.querySelector('#menu button'), null, { timeout: 20000 });
}
export const esperar = async (condicao, ms = 40000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (await condicao()) return; await new Promise(r => setTimeout(r, 200)); }
  throw new Error('A condição esperada não aconteceu em ' + ms + ' ms');
};
