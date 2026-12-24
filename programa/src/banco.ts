/* =====================================================================
   banco.ts  ·  O banco de dados deste computador (SQLite)
   ---------------------------------------------------------------------
   SQLite é um banco de dados que mora num arquivo só. Tabelas:
     registros  → os dados do restaurante, um item por linha (igual à tabela do Supabase)
     guardados  → anotações do programa (o que já foi para a nuvem, impressoras escolhidas...)
     acessos    → conferência do PIN sem internet (ver pin.ts)
     impressoes → papéis que ainda não saíram na impressora (ver impressao.ts)

   Tudo é gravado em "transações": ou grava tudo, ou não grava nada.
   Se faltar luz no meio, o arquivo volta sozinho para a última gravação completa.
   ===================================================================== */
import { DatabaseSync } from 'node:sqlite';
import { accessSync, constants, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';

const VERSAO = 1; // aumente quando mudar as tabelas, e trate a versão antiga em criarTabelas()

export type Registro = { tipo: string; id: string; dados: string };
/** [tipo, id, texto do item]. Texto nulo = o item foi apagado. */
export type Mudanca = [tipo: string, id: string, dados: string | null];

export class Banco {
  /** Conta as gravações: serve para saber se há algo novo para copiar (copias.ts). */
  gravacoes = 0;

  private constructor(readonly arquivo: string, readonly sql: DatabaseSync) {}

  /** Abre o banco. Dá erro se o arquivo estiver estragado ou for de uma versão mais nova do programa. */
  static abrir(arquivo: string): Banco {
    mkdirSync(path.dirname(arquivo), { recursive: true });
    const sql = new DatabaseSync(arquivo, { timeout: 5000 });
    try {
      // FULL = só diz "gravado" depois que o disco confirmou. É o que protege contra queda de energia.
      sql.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
      conferir(sql);
      criarTabelas(sql);
      conferirTextos(sql);
    } catch (erro) {
      sql.close();
      throw erro;
    }
    return new Banco(arquivo, sql);
  }

  transacao<T>(fazer: () => T): T {
    this.sql.exec('BEGIN IMMEDIATE');
    try {
      const resultado = fazer();
      this.sql.exec('COMMIT');
      this.gravacoes++;
      return resultado;
    } catch (erro) {
      if (this.sql.isTransaction) this.sql.exec('ROLLBACK');
      throw erro;
    }
  }

  lerGuardado(chave: string): string | null {
    return lerGuardado(this.sql, chave);
  }
  guardar(chave: string, valor: string): void {
    this.sql.prepare('INSERT INTO guardados (chave, valor) VALUES (?, ?) ON CONFLICT DO UPDATE SET valor = excluded.valor').run(chave, valor);
  }
  apagarGuardado(chave: string): void {
    this.sql.prepare('DELETE FROM guardados WHERE chave = ?').run(chave);
  }

  temRegistros(restaurante: string): boolean {
    return !!this.sql.prepare('SELECT 1 FROM registros WHERE restaurante = ? LIMIT 1').get(restaurante);
  }
  lerRegistros(restaurante: string): Registro[] {
    return lerRegistros(this.sql, restaurante);
  }
  /** Grava os itens e, na mesma transação, a anotação do que já foi para a nuvem. */
  gravarRegistros(restaurante: string, mudancas: Mudanca[], anotacao?: { chave: string; texto: string }): void {
    const gravar = this.sql.prepare(`INSERT INTO registros (restaurante, tipo, id, dados, versao, gravado_em) VALUES (?, ?, ?, ?, 1, ?)
      ON CONFLICT DO UPDATE SET dados = excluded.dados, versao = versao + 1, gravado_em = excluded.gravado_em`);
    const apagar = this.sql.prepare('DELETE FROM registros WHERE restaurante = ? AND tipo = ? AND id = ?');
    const agora = new Date().toISOString();
    this.transacao(() => {
      for (const [tipo, id, dados] of mudancas) {
        if (dados === null) apagar.run(restaurante, tipo, id);
        else gravar.run(restaurante, tipo, id, dados, agora);
      }
      if (anotacao) this.guardar(anotacao.chave, anotacao.texto);
    });
  }

  fechar(): void {
    if (this.sql.isOpen) this.sql.close();
  }
}

export const lerGuardado = (sql: DatabaseSync, chave: string): string | null =>
  (sql.prepare('SELECT valor FROM guardados WHERE chave = ?').get(chave)?.valor as string | undefined) ?? null;

// Na ordem em que os itens foram criados.
export const lerRegistros = (sql: DatabaseSync, restaurante: string): Registro[] =>
  sql.prepare('SELECT tipo, id, dados FROM registros WHERE restaurante = ? ORDER BY rowid').all(restaurante) as Registro[];

/** Confere se o arquivo está inteiro. */
export function conferir(sql: DatabaseSync): void {
  const resultado = sql.prepare('PRAGMA quick_check(1)').get()?.quick_check;
  if (resultado !== 'ok') throw new Estragado(String(resultado));
}
/** Confere também o que está escrito: um texto cortado no meio não aparece na conferência do SQLite. */
function conferirTextos(sql: DatabaseSync): void {
  const ruim = sql.prepare(`SELECT 1 FROM registros WHERE NOT json_valid(dados)
    UNION ALL SELECT 1 FROM guardados WHERE chave LIKE 'crm-%' AND NOT json_valid(valor) LIMIT 1`).get();
  if (ruim) throw new Estragado('há textos ilegíveis');
}
class Estragado extends Error {
  constructor(motivo: string) { super('Arquivo de dados estragado: ' + motivo); }
}

export class VersaoMaisNova extends Error {}

function criarTabelas(sql: DatabaseSync): void {
  const versao = Number(sql.prepare('PRAGMA user_version').get()?.user_version);
  if (versao > 1000 || versao < 0) throw new Estragado('versão impossível'); // número sem sentido = defeito, não versão nova
  if (versao > VERSAO) throw new VersaoMaisNova('Os dados deste computador foram gravados por uma versão mais nova do programa. Instale a versão mais nova.');
  sql.exec(`
    BEGIN;
    CREATE TABLE IF NOT EXISTS registros (
      restaurante TEXT NOT NULL, tipo TEXT NOT NULL, id TEXT NOT NULL,
      dados TEXT NOT NULL, versao INTEGER NOT NULL, gravado_em TEXT NOT NULL,
      PRIMARY KEY (restaurante, tipo, id)
    );
    CREATE TABLE IF NOT EXISTS guardados (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS acessos (
      restaurante TEXT NOT NULL, pessoa TEXT NOT NULL, segredo BLOB NOT NULL,
      erros INTEGER NOT NULL DEFAULT 0, bloqueado_ate INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (restaurante, pessoa)
    );
    CREATE TABLE IF NOT EXISTS impressoes (
      id INTEGER PRIMARY KEY, restaurante TEXT NOT NULL, papel TEXT NOT NULL,
      erro TEXT, criado_em TEXT NOT NULL
    );
    PRAGMA user_version = ${VERSAO};
    COMMIT;`);
}

/**
 * Abre o banco. Se o arquivo estiver estragado (disco com defeito, por exemplo), guarda o estragado
 * com outro nome e volta para a cópia de segurança mais nova que abrir.
 * "recuperado" conta de onde vieram os dados, para o programa avisar a pessoa.
 */
export function abrirOuRecuperar(arquivo: string, copias: () => string[], copiar: (de: string, para: string) => void): { banco: Banco; recuperado: string | null } {
  // Arquivo sumido ou vazio, mas com cópias de segurança: não é a primeira vez, é defeito.
  const sumiu = !(statSync(arquivo, { throwIfNoEntry: false })?.size) && copias().length > 0;
  try {
    if (!sumiu) return { banco: Banco.abrir(arquivo), recuperado: null };
  } catch (erro) {
    if (!estaEstragado(erro, arquivo)) throw erro; // ex.: disco cheio ou arquivo em uso. Trocar o arquivo só pioraria.
  }
  const marca = '.estragado-' + Date.now();
  for (const fim of ['', '-wal', '-shm']) if (existsSync(arquivo + fim)) renameSync(arquivo + fim, arquivo + marca + fim);
  for (const copia of copias()) {
    try {
      if (!temDados(copia)) continue;
      copiar(copia, arquivo);
      const banco = Banco.abrir(arquivo);
      // Os dados voltaram no tempo: antes de enviar qualquer coisa, a página compara com a nuvem (js/nuvem.js).
      for (const { restaurante } of banco.sql.prepare('SELECT DISTINCT restaurante FROM registros').all()) banco.guardar('recuperado:' + restaurante, '1');
      return { banco, recuperado: path.basename(copia) };
    } catch { /* esta cópia também não abre: tenta a anterior */ }
  }
  for (const fim of ['', '-wal', '-shm']) if (existsSync(arquivo + fim)) renameSync(arquivo + fim, arquivo + marca + '-copia' + fim);
  return { banco: Banco.abrir(arquivo), recuperado: '' };
}

// Uma cópia vazia abriria como um banco novo, sem nada: não serve.
function temDados(copia: string): boolean {
  const sql = new DatabaseSync(copia, { readOnly: true });
  try { return !!sql.prepare('SELECT 1 FROM registros LIMIT 1').get(); } catch { return false; } finally { sql.close(); }
}

// Erros do SQLite que não são defeito no arquivo: 3 sem permissão, 5 e 6 em uso, 7 sem memória, 10 falha de leitura
// (ex.: disco solto), 13 disco cheio, 14 não deu para abrir. O 8 (só leitura) é defeito se o Windows deixa gravar.
const NAO_E_DEFEITO = [3, 5, 6, 7, 10, 13, 14];
function estaEstragado(erro: unknown, arquivo: string): boolean {
  if (erro instanceof Estragado) return true;
  const codigo = (erro as { errcode?: number }).errcode;
  if (codigo === undefined || NAO_E_DEFEITO.includes(codigo & 0xff)) return false;
  if ((codigo & 0xff) !== 8) return true;
  try { accessSync(arquivo, constants.W_OK); return true; } catch { return false; }
}
