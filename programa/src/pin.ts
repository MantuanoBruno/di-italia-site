/* =====================================================================
   pin.ts  ·  Confere o PIN sem internet
   ---------------------------------------------------------------------
   Quando o PIN é aceito com internet, o programa guarda aqui um "embaralhado" dele (hash scrypt):
   dá para conferir se o PIN digitado é o mesmo, mas não dá para ler o PIN de volta.
   Como um PIN de 4 números teria só 10 mil tentativas, o embaralhado ainda é trancado com a chave
   do próprio Windows (safeStorage): copiado para outro computador, o arquivo não serve para nada.
   ===================================================================== */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { safeStorage } from 'electron';
import type { Banco } from './banco';

const LIMITE_ERROS = 5;
const ESPERA = 60_000; // ms bloqueado depois de errar 5 vezes (igual ao banco online)
const embaralhar = promisify<string, Buffer, number, Buffer>(scrypt);

export type Resposta = { ok: boolean; motivo?: string; semPin?: boolean };

export class Pins {
  private vez: Promise<unknown> = Promise.resolve();

  constructor(private readonly banco: Banco) {}

  /** Pessoas com PIN guardado neste computador. */
  pessoas(restaurante: string): string[] {
    return this.banco.sql.prepare('SELECT pessoa FROM acessos WHERE restaurante = ?').all(restaurante).map((l) => String(l.pessoa));
  }

  async guardar(restaurante: string, pessoa: string, pin: string): Promise<void> {
    // Sem a chave do sistema, prefere não guardar: a pessoa continua usando o PIN com internet.
    if (!/^\d{4,8}$/.test(pin) || !(await safeStorage.isAsyncEncryptionAvailable())) return;
    const sal = randomBytes(16);
    const texto = sal.toString('hex') + ':' + (await embaralhar(pin, sal, 32)).toString('hex');
    this.banco.sql.prepare(`INSERT INTO acessos (restaurante, pessoa, segredo) VALUES (?, ?, ?)
      ON CONFLICT DO UPDATE SET segredo = excluded.segredo, erros = 0, bloqueado_ate = 0`).run(restaurante, pessoa, await safeStorage.encryptStringAsync(texto));
  }

  /** Esquece quem não tem mais acesso. "manter" = pessoas ativas com PIN, segundo o banco online. */
  manterSo(restaurante: string, manter: string[]): void {
    for (const pessoa of this.pessoas(restaurante)) if (!manter.includes(pessoa)) this.esquecer(restaurante, pessoa);
  }
  esquecer(restaurante: string, pessoa: string): void {
    this.banco.sql.prepare('DELETE FROM acessos WHERE restaurante = ? AND pessoa = ?').run(restaurante, pessoa);
  }

  /** O servidor recusou este PIN. Se é o que está guardado aqui, foi trocado em outro aparelho: não vale mais. */
  async esquecerSeFor(restaurante: string, pessoa: string, pin: string): Promise<void> {
    const linha = this.banco.sql.prepare('SELECT segredo FROM acessos WHERE restaurante = ? AND pessoa = ?').get(restaurante, pessoa);
    if (linha && await this.ehEste(linha.segredo as Uint8Array, pin).catch(() => true)) this.esquecer(restaurante, pessoa);
  }

  private async ehEste(segredo: Uint8Array, pin: string): Promise<boolean> {
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(segredo));
    const [sal, esperado] = result.split(':').map((x) => Buffer.from(x, 'hex'));
    return timingSafeEqual(await embaralhar(pin, sal, 32), esperado);
  }

  /** Uma conferência por vez, para o limite de erros valer mesmo com pedidos ao mesmo tempo. */
  conferir(restaurante: string, pessoa: string, pin: string): Promise<Resposta> {
    if (typeof pin !== 'string') throw new Error('PIN inválido');
    const resposta = this.vez.then(() => this.conferirAgora(restaurante, pessoa, pin));
    this.vez = resposta.catch(() => {});
    return resposta;
  }

  private async conferirAgora(restaurante: string, pessoa: string, pin: string): Promise<Resposta> {
    const linha = this.banco.sql.prepare('SELECT segredo, bloqueado_ate FROM acessos WHERE restaurante = ? AND pessoa = ?').get(restaurante, pessoa);
    if (!linha) return { ok: false, semPin: true };
    const falta = Number(linha.bloqueado_ate) - Date.now();
    if (falta > 0) return { ok: false, motivo: `Muitas tentativas. Espere ${Math.ceil(falta / 1000)} segundos.` };
    // Conta a tentativa antes de conferir: fechar o programa no meio não dá tentativas de graça.
    const erros = Number(this.banco.sql.prepare('UPDATE acessos SET erros = erros + 1 WHERE restaurante = ? AND pessoa = ? RETURNING erros').get(restaurante, pessoa)?.erros);
    let certo: boolean;
    try {
      certo = await this.ehEste(linha.segredo as Uint8Array, pin);
    } catch {
      // A chave do Windows mudou (outro computador ou usuário): este PIN guardado não serve mais.
      this.esquecer(restaurante, pessoa);
      return { ok: false, semPin: true };
    }
    const bloquear = !certo && erros >= LIMITE_ERROS;
    if (certo || bloquear) {
      this.banco.sql.prepare('UPDATE acessos SET erros = 0, bloqueado_ate = ? WHERE restaurante = ? AND pessoa = ?').run(bloquear ? Date.now() + ESPERA : 0, restaurante, pessoa);
    }
    if (certo) return { ok: true };
    return { ok: false, motivo: bloquear ? 'Muitas tentativas. Espere 1 minuto.' : `PIN errado. Tentativas restantes: ${LIMITE_ERROS - erros}.` };
  }
}
