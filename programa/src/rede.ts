/* =====================================================================
   rede.ts  ·  Os celulares dos garçons conversam com o caixa por aqui
   ---------------------------------------------------------------------
   O programa vira um pequeno site dentro da rede do restaurante. O celular abre http://<endereço do caixa>:8095
   e recebe só a tela do garçom (pasta crm/garcom/). Tudo passa pelo roteador: não precisa de internet.

   Quem sabe as regras (mesas, preços, impressão) é a página do caixa. Este arquivo confere quem está pedindo
   e repassa o pedido para ela (crm/js/rede.js), esperando a resposta.

   Três portas, nesta ordem:
     1. CÓDIGO     só quem está vendo a tela do caixa consegue pedir a autorização (QR Code, vale 10 minutos);
     2. APARELHO   o gerente autoriza cada celular, e pode tirar depois. O celular guarda uma chave sorteada;
     3. PIN        no começo do turno, a pessoa entra com o PIN dela.
   A conversa é http, sem embaralhar: por isso a rede do sistema precisa ter senha que os clientes não conhecem.
   ===================================================================== */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { app } from 'electron';
import type { Banco } from './banco';

const PORTA = 8095, ERROS_SEGUIDOS = 3;
const CODIGO_VALE = 10 * 60_000;
const TURNO = 16 * 3_600_000;     // depois disso, pede o PIN de novo
const LIMITE_RESPOSTA = 15_000;   // ms esperando a página do caixa responder
const TAMANHO_MAXIMO = 64 * 1024;
const NOME_DA_REGRA = 'Sistema do restaurante (celulares dos garçons)';

type Aparelho = { id: string; nome: string; marca: string; restaurante: string; autorizado: boolean; em: string; ultimo: string; quem: string };
type Guardado = { ligada: boolean; porta: number; endereco: string; aparelhos: Aparelho[] };
export type Quem = { pessoa: string; nome: string; papel: string };
type Sessao = Quem & { aparelho: string; ate: number };
type Pedir = (acao: string, dados: unknown, quem: Quem | null) => Promise<Record<string, unknown>>;

/** Erro que vai para o celular: "codigo" diz o que a tela deve fazer (parear de novo, pedir o PIN...). */
class Recusado extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo = '') { super(mensagem); }
}

// Só estes arquivos saem pela rede. Nada do sistema do caixa é entregue aos celulares.
const ARQUIVOS: Record<string, [arquivo: string, tipo: string]> = {
  '/': ['garcom/index.html', 'text/html; charset=utf-8'],
  '/garcom.css': ['garcom/garcom.css', 'text/css; charset=utf-8'],
  '/garcom.js': ['garcom/garcom.js', 'text/javascript; charset=utf-8'],
  '/inter-400.woff2': ['fontes/inter-latin-400-normal.woff2', 'font/woff2'],
  '/inter-700.woff2': ['fontes/inter-latin-700-normal.woff2', 'font/woff2'],
  '/titulo.woff2': ['fontes/cormorant-garamond-latin-700-normal.woff2', 'font/woff2'],
};
// O que um celular com PIN pode pedir à página do caixa.
const ACOES = new Set(['mesas', 'cardapio', 'conta', 'lancar', 'estornar', 'pedirConta']);

const marcaDe = (chave: string) => createHash('sha256').update(chave).digest('hex');
const iguais = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const texto = (v: unknown, tamanho: number) => (typeof v === 'string' ? v.trim().slice(0, tamanho) : '');

/** Endereço de dentro de uma rede local (nunca da internet). */
export function ehDaRedeLocal(endereco: string): boolean {
  const [a, b] = endereco.replace(/^::ffff:/, '').split('.').map(Number);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/** Endereços deste computador na rede, com os mais prováveis primeiro (cabo e Wi-Fi antes de redes virtuais). */
export function enderecosDaRede(placas = os.networkInterfaces()): { endereco: string; placa: string }[] {
  const virtual = /virtual|vethernet|vmware|vbox|docker|wsl|hyper-v|loopback|tailscale|zerotier|vpn|br-/i;
  return Object.entries(placas)
    .flatMap(([placa, l]) => (l ?? []).filter((x) => x.family === 'IPv4' && !x.internal && ehDaRedeLocal(x.address) && !x.address.startsWith('169.254.')).map((x) => ({ endereco: x.address, placa })))
    .sort((a, b) => Number(virtual.test(a.placa)) - Number(virtual.test(b.placa)));
}

export class Rede {
  private servidor: http.Server | null = null;
  private erro = '';
  private ultimo = '';               // o restaurante das sessões abertas: recarregar a tela do caixa não derruba ninguém
  private readonly erros = new Map<string, { seguidos: number; ate: number }>(); // senhas erradas, por aparelho
  private restaurante = '';          // vazio = o caixa não está aberto (tela de entrar, recarregando...)
  private codigo = { valor: '', ate: 0, erros: 0 };
  private readonly sessoes = new Map<string, Sessao>();
  private dados: Guardado;

  constructor(private readonly banco: Banco, private readonly pastaCrm: string, private readonly pedir: Pedir, private readonly aoMudar: () => void) {
    this.dados = { ligada: false, porta: PORTA, endereco: '', aparelhos: [], ...JSON.parse(banco.lerGuardado('rede') ?? '{}') as Partial<Guardado> };
  }

  private gravar(): void { this.banco.guardar('rede', JSON.stringify(this.dados)); }
  private daqui(): Aparelho[] { return this.dados.aparelhos.filter((a) => a.restaurante === this.restaurante); }

  /* ---------- O que a tela "Este computador" usa ---------- */
  /** A página do caixa abriu com este restaurante e já pode responder aos celulares. */
  async pronta(restaurante: string): Promise<void> {
    if (this.ultimo !== restaurante) this.sessoes.clear();
    this.restaurante = this.ultimo = restaurante;
    if (this.dados.ligada) await this.ouvir();
  }
  paginaSaiu(): void { this.restaurante = ''; this.esconderCodigo(); }

  situacao() {
    const enderecos = enderecosDaRede();
    const endereco = enderecos.some((e) => e.endereco === this.dados.endereco) ? this.dados.endereco : enderecos[0]?.endereco ?? '';
    return {
      ligada: this.dados.ligada, ouvindo: !!this.servidor?.listening, erro: this.erro, porta: this.dados.porta, enderecos, endereco,
      codigo: this.codigo.ate > Date.now() ? this.codigo.valor : '',
      aparelhos: this.daqui().map(({ marca: _marca, restaurante: _restaurante, ...a }) => ({ ...a, comPin: [...this.sessoes.values()].some((s) => s.aparelho === a.id && s.ate > Date.now()) })),
    };
  }
  async ligar(sim: boolean): Promise<void> {
    this.dados.ligada = sim; this.gravar();
    if (sim) await this.ouvir(); else this.parar();
  }
  escolherEndereco(endereco: string): void { this.dados.endereco = endereco; this.gravar(); }
  /** Código novo para o QR Code. O anterior deixa de valer. */
  novoCodigo(): void { this.codigo = { valor: String(randomInt(1_000_000)).padStart(6, '0'), ate: Date.now() + CODIGO_VALE, erros: 0 }; }
  esconderCodigo(): void { this.codigo.ate = 0; }

  autorizar(id: string, nome: string): void {
    const a = this.daqui().find((x) => x.id === id);
    if (!a) return;
    a.autorizado = true; a.nome = texto(nome, 40) || a.nome;
    this.gravar(); this.aoMudar();
  }
  remover(id: string): void {
    this.dados.aparelhos = this.dados.aparelhos.filter((x) => x.id !== id);
    for (const [chave, s] of this.sessoes) if (s.aparelho === id) this.sessoes.delete(chave);
    this.gravar(); this.aoMudar();
  }
  /** Quem saiu da equipe ou mudou de papel perde o acesso na hora, mesmo no meio do turno. */
  manterPessoas(pessoas: { pessoa: string; papel: string }[]): void {
    for (const [chave, s] of this.sessoes) if (!pessoas.some((p) => p.pessoa === s.pessoa && p.papel === s.papel)) this.sessoes.delete(chave);
  }

  /** O próprio caixa tenta abrir o endereço que os celulares usam. */
  async testar(): Promise<boolean> {
    if (this.dados.ligada) await this.ouvir(); // a porta podia estar ocupada quando o programa abriu
    const { endereco, porta } = this.situacao();
    if (!endereco) return false;
    return new Promise((responder) => {
      const pedido = http.get({ host: endereco, port: porta, path: '/', timeout: 4000 }, (r) => { r.resume(); responder(r.statusCode === 200); });
      pedido.on('timeout', () => pedido.destroy());
      pedido.on('error', () => responder(false));
    });
  }

  /* ---------- O servidor ---------- */
  private async ouvir(): Promise<void> {
    if (this.servidor) return;
    const servidor = http.createServer((pedido, resposta) => { void this.atender(pedido, resposta); });
    Object.assign(servidor, { requestTimeout: 20_000, headersTimeout: 10_000, maxConnections: 200 });
    this.servidor = servidor;
    await new Promise<void>((pronto) => {
      servidor.once('error', (e: NodeJS.ErrnoException) => {
        this.erro = e.code === 'EADDRINUSE' ? `Outro programa deste computador já usa a porta ${this.dados.porta}.` : `Não foi possível abrir a rede: ${e.message}`;
        this.servidor = null; pronto();
      });
      servidor.listen(this.dados.porta, '0.0.0.0', () => { this.erro = ''; pronto(); });
    });
    this.aoMudar();
  }
  parar(): void {
    this.servidor?.closeAllConnections();
    this.servidor?.close();
    this.servidor = null; this.sessoes.clear();
  }

  private async atender(pedido: IncomingMessage, resposta: ServerResponse): Promise<void> {
    const responder = (status: number, corpo: string | Buffer, tipo: string) => {
      resposta.writeHead(status, {
        'Content-Type': tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      });
      resposta.end(corpo);
    };
    const json = (status: number, corpo: unknown) => responder(status, JSON.stringify(corpo), 'application/json; charset=utf-8');
    try {
      // O endereço precisa ser um número da rede. Um site da internet que "finja" ser o caixa usaria um nome.
      if (!ehDaRedeLocal(pedido.socket.remoteAddress ?? '') || !/^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(pedido.headers.host ?? '')) throw new Recusado(403, 'Endereço não permitido.');
      const caminho = (pedido.url ?? '/').split('?')[0];
      if (pedido.method === 'GET') {
        if (!Object.hasOwn(ARQUIVOS, caminho)) throw new Recusado(404, 'Página não encontrada.');
        const [arquivo, tipo] = ARQUIVOS[caminho];
        responder(200, await readFile(path.join(this.pastaCrm, arquivo)), tipo);
        return;
      }
      // Outro site aberto no celular não consegue mandar este cabeçalho sem permissão, que nunca damos.
      if (pedido.method !== 'POST' || !caminho.startsWith('/api/') || pedido.headers['x-garcom'] !== '1') throw new Recusado(404, 'Pedido desconhecido.');
      json(200, await this.api(caminho.slice(5), await lerCorpo(pedido), pedido));
    } catch (e) {
      if (e instanceof Recusado) json(e.status, { erro: e.message, codigo: e.codigo });
      else { console.error('Rede:', e); json(500, { erro: 'O caixa não conseguiu responder. Tente de novo.' }); }
    }
  }

  private async api(acao: string, dados: Record<string, unknown>, pedido: IncomingMessage): Promise<unknown> {
    if (!this.restaurante) throw new Recusado(503, 'O sistema do caixa não está aberto. Abra e entre no computador do caixa.', 'fechado');
    if (acao === 'parear') return this.parear(dados);

    const marca = marcaDe(String(pedido.headers['x-aparelho'] ?? ''));
    const aparelho = this.daqui().find((a) => iguais(a.marca, marca));
    if (!aparelho) throw new Recusado(401, 'Este celular não está autorizado.', 'aparelho');
    if (!aparelho.autorizado) return { esperando: true, nome: aparelho.nome };
    this.anotarUso(aparelho);

    if (acao === 'pessoas') return this.pedir('pessoas', {}, null);
    if (acao === 'entrar') return this.entrar(aparelho, dados);
    const chave = marcaDe(String(pedido.headers['x-sessao'] ?? '')), sessao = this.sessoes.get(chave);
    if (acao === 'sair') { this.sessoes.delete(chave); this.aoMudar(); return { ok: true }; }
    if (!sessao || sessao.ate < Date.now() || sessao.aparelho !== aparelho.id) throw new Recusado(401, 'Digite o PIN para continuar.', 'pin');
    if (!ACOES.has(acao)) throw new Recusado(404, 'Pedido desconhecido.');
    const quem = { pessoa: sessao.pessoa, nome: sessao.nome, papel: sessao.papel };
    if (acao !== 'estornar') return this.pedir(acao, dados, quem);
    const espera = this.espera(aparelho.id);
    if (espera) return { erro: espera };
    const r = await this.pedir(acao, dados, quem) as { ok?: boolean; senhaErrada?: boolean };
    if (r.senhaErrada) this.errou(aparelho.id); else if (r.ok) this.erros.delete(aparelho.id);
    return r;
  }

  // Quem erra a senha espera, e só no celular que errou: o caixa e os outros celulares continuam trabalhando.
  // Três erros = 1 minuto; se continuar errando, 2, 4, 8... até 1 hora.
  private espera(aparelho: string): string {
    const falta = (this.erros.get(aparelho)?.ate ?? 0) - Date.now();
    return falta > 0 ? `Muitas tentativas erradas neste celular. Espere ${falta > 60_000 ? `${Math.ceil(falta / 60_000)} minutos` : `${Math.ceil(falta / 1000)} segundos`}.` : '';
  }
  private errou(aparelho: string): void {
    const seguidos = (this.erros.get(aparelho)?.seguidos ?? 0) + 1;
    this.erros.set(aparelho, { seguidos, ate: seguidos % ERROS_SEGUIDOS ? 0 : Date.now() + Math.min(60, 2 ** (seguidos / ERROS_SEGUIDOS - 1)) * 60_000 });
  }

  private parear(dados: Record<string, unknown>): unknown {
    const c = this.codigo;
    if (c.ate < Date.now()) throw new Recusado(403, 'O código venceu. Peça um novo na tela do caixa.', 'codigo');
    const digitado = texto(dados.codigo, 6);
    if (!/^\d{6}$/.test(digitado) || !iguais(digitado, c.valor)) {
      if (++c.erros >= 10) c.ate = 0; // tentando adivinhar: precisa de um código novo
      throw new Recusado(403, 'Código errado. Confira na tela do caixa.', 'codigo');
    }
    const chave = randomBytes(32).toString('base64url'), agora = new Date().toISOString();
    // Pedidos que ninguém autorizou não se acumulam.
    const esperando = this.daqui().filter((a) => !a.autorizado);
    if (esperando.length >= 20) throw new Recusado(429, 'Há muitos celulares esperando autorização no caixa.');
    this.dados.aparelhos.push({ id: randomBytes(8).toString('hex'), nome: texto(dados.nome, 40) || 'Celular', marca: marcaDe(chave), restaurante: this.restaurante, autorizado: false, em: agora, ultimo: agora, quem: '' });
    this.gravar(); this.aoMudar();
    return { chave };
  }

  private async entrar(aparelho: Aparelho, dados: Record<string, unknown>): Promise<unknown> {
    const espera = this.espera(aparelho.id);
    if (espera) return { ok: false, motivo: espera };
    const r = await this.pedir('entrar', { pessoa: texto(dados.pessoa, 80), pin: texto(dados.pin, 8) }, null) as { ok?: boolean; motivo?: string; semContar?: boolean; quem?: Quem };
    if (!r.ok || !r.quem) {
      if (!r.semContar) this.errou(aparelho.id);
      return { ok: false, motivo: r.motivo ?? 'PIN errado.' };
    }
    this.erros.delete(aparelho.id);
    for (const [chave, s] of this.sessoes) if (s.aparelho === aparelho.id || s.ate < Date.now()) this.sessoes.delete(chave);
    const sessao = randomBytes(32).toString('base64url');
    this.sessoes.set(marcaDe(sessao), { ...r.quem, aparelho: aparelho.id, ate: Date.now() + TURNO });
    aparelho.quem = r.quem.nome; this.gravar(); this.aoMudar();
    return { ok: true, sessao, nome: r.quem.nome };
  }

  // Grava no máximo uma vez por minuto: os celulares perguntam a cada poucos segundos.
  private anotarUso(a: Aparelho): void {
    const agora = Date.now();
    if (agora - new Date(a.ultimo).getTime() < 60_000) return;
    a.ultimo = new Date(agora).toISOString();
    this.gravar();
  }
}

// Nenhum pedido de verdade passa de 5 níveis; milhares deles travariam a página do caixa.
const fundoDemais = (v: unknown, nivel = 0): boolean => !!v && typeof v === 'object' && (nivel > 8 || Object.values(v).some((x) => fundoDemais(x, nivel + 1)));

async function lerCorpo(pedido: IncomingMessage): Promise<Record<string, unknown>> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of pedido) {
    tamanho += (parte as Buffer).length;
    if (tamanho > TAMANHO_MAXIMO) throw new Recusado(413, 'Pedido grande demais.');
    partes.push(parte as Buffer);
  }
  let corpo: unknown;
  try { corpo = JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); } catch { throw new Recusado(400, 'Pedido inválido.'); }
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo) || fundoDemais(corpo)) throw new Recusado(400, 'Pedido inválido.');
  return corpo as Record<string, unknown>;
}

/* ---------- Página do caixa: pergunta e espera a resposta ---------- */
export class Perguntas {
  private readonly abertas = new Map<number, (r: Record<string, unknown>) => void>();
  private ultima = 0;

  /** "enviar" manda a pergunta para a página. */
  constructor(private readonly enviar: (id: number, acao: string, dados: unknown, quem: Quem | null) => void) {}

  fazer: Pedir = (acao, dados, quem) => new Promise((certo, errado) => {
    const id = ++this.ultima;
    // Se demorar, o celular tenta de novo com o mesmo número de envio: o caixa não grava duas vezes (crm/js/rede.js).
    const relogio = setTimeout(() => { this.abertas.delete(id); errado(new Recusado(503, 'O caixa demorou a responder.', 'fechado')); }, LIMITE_RESPOSTA);
    this.abertas.set(id, (r) => { clearTimeout(relogio); this.abertas.delete(id); certo(r); });
    this.enviar(id, acao, dados, quem);
  });
  responder(id: number, r: unknown): void { this.abertas.get(id)?.((r && typeof r === 'object' ? r : {}) as Record<string, unknown>); }
}

/* ---------- Firewall do Windows ---------- */
const powershell = async (comando: string) => (await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + comando], { timeout: 60_000, windowsHide: true })).stdout.trim();
const aspas = (t: string) => `'${t.replace(/'/g, "''")}'`;

/** 'liberado', 'bloqueado', 'rede-publica' (o Windows trata a rede como de aeroporto) ou '' (não é Windows, não deu para saber). */
export async function situacaoDoFirewall(porta: number): Promise<string> {
  if (process.platform !== 'win32') return '';
  try {
    const r = JSON.parse(await powershell(`$r = Get-NetFirewallRule -DisplayName ${aspas(NOME_DA_REGRA)} -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' -and $_.Action -eq 'Allow' };`
      + `$p = @($r | Get-NetFirewallPortFilter | ForEach-Object { "$($_.LocalPort)" }); $c = @(Get-NetConnectionProfile | ForEach-Object { "$($_.NetworkCategory)" });`
      + 'ConvertTo-Json -Compress @{ portas = $p; redes = $c }')) as { portas: string[]; redes: string[] };
    if (!r.portas.includes(String(porta))) return 'bloqueado';
    return r.redes.length && r.redes.every((x) => x === 'Public') ? 'rede-publica' : 'liberado';
  } catch (e) { console.warn('Firewall:', e); return ''; }
}

/** Pede a permissão de administrador (o Windows pergunta) e libera só este programa, só nesta porta e só na rede particular. */
export async function liberarFirewall(porta: number): Promise<void> {
  if (process.platform !== 'win32') return;
  const exe = aspas(app.getPath('exe')), nome = aspas(NOME_DA_REGRA);
  // Se alguém clicou em "Cancelar" na pergunta do Windows, ficou uma regra de bloqueio para este programa: ela sai.
  const comando = `Get-NetFirewallApplicationFilter -Program ${exe} -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object { $_.Direction -eq 'Inbound' } | Remove-NetFirewallRule;`
    + `Remove-NetFirewallRule -DisplayName ${nome} -ErrorAction SilentlyContinue;`
    + `New-NetFirewallRule -DisplayName ${nome} -Direction Inbound -Action Allow -Program ${exe} -Protocol TCP -LocalPort ${Number(porta)} -Profile Private,Domain -RemoteAddress LocalSubnet`;
  const codificado = Buffer.from(comando, 'utf16le').toString('base64');
  await powershell(`Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${codificado}'`);
}
