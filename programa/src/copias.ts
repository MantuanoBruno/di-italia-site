/* =====================================================================
   copias.ts  ·  Cópias de segurança do banco deste computador
   ---------------------------------------------------------------------
   O programa copia o arquivo de dados sozinho: ao abrir (se a última cópia for velha), a cada hora
   com movimento e ao fechar o caixa. Se a pessoa escolher uma segunda pasta (um pendrive, por
   exemplo), a cópia vai também para lá. A nuvem continua sendo mais uma cópia.
   ===================================================================== */
import { backup, DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import { conferir, lerGuardado, lerRegistros, type Banco, type Registro } from './banco';

const NOME = /^copia-(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)(\d\d)\.db$/;
const RECENTES = 12; // guarda sempre as últimas 12...
const DIAS = 30;     // ...e a última de cada um dos últimos 30 dias com cópia
const PASTA_EXTRA = 'copias-pasta-extra';

export type Copia = { nome: string; em: string; tamanho: number };
export type Situacao = { pasta: string; pastaExtra: string | null; erroExtra: string | null; copias: Copia[] };

const nomesNaPasta = (pasta: string): string[] =>
  existsSync(pasta) ? readdirSync(pasta).filter((n) => NOME.test(n)).sort().reverse() : [];

/** Caminhos das cópias, da mais nova para a mais velha. */
export const listarCopias = (pasta: string): string[] => nomesNaPasta(pasta).map((n) => path.join(pasta, n));

/** Copia um arquivo sem nunca deixar um pela metade com o nome certo. */
export function copiarInteiro(de: string, para: string): void {
  copyFileSync(de, para + '.parcial');
  renameSync(para + '.parcial', para);
}

function apagarAntigas(pasta: string): void {
  const nomes = nomesNaPasta(pasta), dias = new Set<string>();
  nomes.forEach((nome, i) => {
    const dia = nome.slice(6, 16), primeiraDoDia = !dias.has(dia);
    dias.add(dia);
    if (i >= RECENTES && !(primeiraDoDia && dias.size <= DIAS)) rmSync(path.join(pasta, nome), { force: true });
  });
}

export class Copias {
  private emAndamento: Promise<void> | null = null;
  private gravacoesNaUltima = 0;
  private erroExtra: string | null = null;

  constructor(private readonly banco: Banco, readonly pasta: string) {}

  /** Faz uma cópia agora. Dá erro se a cópia principal falhar; a da segunda pasta só fica anotada. */
  fazer(): Promise<void> {
    this.emAndamento ??= this.copiar().finally(() => { this.emAndamento = null; });
    return this.emAndamento;
  }

  private async copiar(): Promise<void> {
    mkdirSync(this.pasta, { recursive: true });
    const d = new Date(), n = (x: number) => String(x).padStart(2, '0');
    const nome = `copia-${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}.db`;
    const destino = path.join(this.pasta, nome), parcial = destino + '.parcial';
    const gravacoes = this.banco.gravacoes;
    rmSync(parcial, { force: true });
    await backup(this.banco.sql, parcial);
    // Uma cópia que não abre não serve: confere antes de contar com ela.
    const copia = new DatabaseSync(parcial, { readOnly: true });
    try { conferir(copia); } finally { copia.close(); }
    renameSync(parcial, destino);
    this.gravacoesNaUltima = gravacoes;
    apagarAntigas(this.pasta);
    await this.copiarParaExtra(destino, nome);
  }

  private async copiarParaExtra(origem: string, nome: string): Promise<void> {
    const extra = this.pastaExtra;
    this.erroExtra = null;
    if (!extra) return;
    try {
      if (!existsSync(extra)) throw new Error('a pasta não foi encontrada (o pendrive está conectado?)');
      const destino = path.join(extra, nome);
      await copyFile(origem, destino + '.parcial');
      renameSync(destino + '.parcial', destino);
      apagarAntigas(extra);
    } catch (erro) {
      this.erroExtra = erro instanceof Error ? erro.message : String(erro);
    }
  }

  /** Liga as cópias automáticas. */
  vigiar(): void {
    const tentar = () => { this.fazer().catch((erro) => console.error('Não foi possível fazer a cópia de segurança', erro)); };
    const ultima = listarCopias(this.pasta)[0];
    if (!ultima || Date.now() - statSync(ultima).mtimeMs > 6 * 3_600_000) setTimeout(tentar, 20_000);
    setInterval(() => { if (this.banco.gravacoes !== this.gravacoesNaUltima) tentar(); }, 3_600_000);
  }

  get pastaExtra(): string | null { return this.banco.lerGuardado(PASTA_EXTRA); }
  set pastaExtra(pasta: string | null) {
    this.erroExtra = null;
    if (pasta) this.banco.guardar(PASTA_EXTRA, pasta); else this.banco.apagarGuardado(PASTA_EXTRA);
  }

  situacao(): Situacao {
    const copias = listarCopias(this.pasta).map((arquivo) => {
      const nome = path.basename(arquivo), [, a, m, d, h, min, s] = NOME.exec(nome)!;
      return { nome, em: `${a}-${m}-${d}T${h}:${min}:${s}`, tamanho: statSync(arquivo).size };
    });
    return { pasta: this.pasta, pastaExtra: this.pastaExtra, erroExtra: this.erroExtra, copias };
  }

  /** Lê os dados de um restaurante numa cópia desta pasta, sem mudar nada. */
  ler(nome: string, restaurante: string): { registros: Registro[]; controle: string | null } {
    if (!NOME.test(nome)) throw new Error('Nome de cópia inválido');
    return lerCopia(path.join(this.pasta, nome), restaurante);
  }
}

/** "controle" diz, entre outras coisas, com qual papel (dono, caixa...) os dados foram baixados. */
export function lerCopia(arquivo: string, restaurante: string): { registros: Registro[]; controle: string | null } {
  const sql = new DatabaseSync(arquivo, { readOnly: true });
  try {
    conferir(sql);
    return { registros: lerRegistros(sql, restaurante), controle: lerGuardado(sql, restaurante.replace('crm-nuvem-', 'crm-sinc-')) };
  } finally { sql.close(); }
}
