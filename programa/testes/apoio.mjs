// Apoio dos testes: abre o programa de verdade e finge ser o Supabase (nenhum teste toca no banco real).
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const caminhoElectron = createRequire(import.meta.url)('electron');
const PASTA = path.join(import.meta.dirname, '..');
const EMPRESA = '11111111-1111-4111-8111-111111111111';
const USUARIO = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'teste@exemplo.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };

export class BancoFalso {
  internet = true;      // false = nenhum pedido chega ao servidor
  papel = 'dono';
  temAcesso = true;
  segundosDeLogin = 3600;
  registros = new Map();
  pedidosRecebidos = [];

  constructor() {
    this.gravar('config', 'config', { nomeRestaurante: 'Cantina Teste', nomeUsuario: 'Teste' });
    this.gravar('clientes', 'cli1', { id: 'cli1', nome: 'Cliente da Nuvem', telefone: '21999990000' });
  }
  gravar(tipo, id, dados, apagado = false) {
    this.registros.set(tipo + '|' + id, { empresa_id: EMPRESA, tipo, id, dados, apagado, atualizado_em: new Date().toISOString() });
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
    if (url.pathname === '/auth/v1/token') return responder(this.sessao());
    if (url.pathname === '/auth/v1/user') return responder(USUARIO);
    if (url.pathname === '/auth/v1/logout') return responder({});
    if (url.pathname === '/rest/v1/membros') return responder(this.temAcesso ? [{ id: 'm1', nome: 'Pessoa Teste', papel: this.papel, equipe_id: null, empresa_id: EMPRESA, empresas: { nome: 'Cantina Teste', cidade: 'Maricá', config: {} } }] : []);
    if (url.pathname === '/rest/v1/registros') {
      if (pedido.method() === 'POST') {
        for (const l of JSON.parse(pedido.postData())) this.gravar(l.tipo, l.id, l.dados, l.apagado);
        return responder([], 201);
      }
      const desde = (url.searchParams.get('atualizado_em') || '').replace('gte.', '');
      let linhas = [...this.registros.values()].filter(l => !desde || l.atualizado_em >= desde);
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
    // O endereço do Supabase leva a lugar nenhum: nem o primeiro carregamento chega ao banco real.
    args: [...(process.env.CRM_EXECUTAVEL ? [] : [PASTA]), '--user-data-dir=' + dados, '--no-proxy-server', '--host-resolver-rules=MAP * 127.0.0.1:9', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]
  });
  const contexto = programa.context();
  await contexto.route(/^https?:/, r => banco.atender(r));
  const tela = await programa.firstWindow();
  // As regras acima só valem para pedidos feitos depois delas: recarrega para todos passarem por aqui.
  await contexto.setOffline(!banco.internet);
  await tela.goto('app://crm/index.html').catch(() => {});
  return {
    programa, tela,
    async mudarInternet(ligada) { banco.internet = ligada; await contexto.setOffline(!ligada); },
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
export async function crmAberto(tela) {
  await tela.waitForURL(/index\.html/, { timeout: 20000 });
  await tela.waitForFunction(() => !document.documentElement.classList.contains('verificando') && document.querySelector('#menu button'), null, { timeout: 20000 });
}
export const esperar = async (condicao, ms = 40000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (await condicao()) return; await new Promise(r => setTimeout(r, 200)); }
  throw new Error('A condição esperada não aconteceu em ' + ms + ' ms');
};
