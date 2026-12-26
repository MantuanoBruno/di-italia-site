/* =====================================================================
   impressao.ts  ·  Imprime direto, sem a janela do Windows
   ---------------------------------------------------------------------
   Cada papel é desenhado numa janela escondida (crm/comanda.html), medido e enviado para a
   impressora escolhida. Usa o programa da impressora instalado no Windows, por isso serve para
   qualquer marca. O papel fica anotado no banco até a impressora aceitar: se falhar, ou se o
   programa fechar no meio, ele aparece na lista "não saiu" para imprimir de novo.
   ===================================================================== */
import { BrowserWindow, type WebContents } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ORIGEM } from './arquivos';
import type { Banco } from './banco';

const LIMITE = 30_000; // ms: sem resposta da impressora depois disso, conta como falha

export type Papel = {
  html: string;
  destino: string;          // setor, '@cliente' ou '@caixa' (js/computador.js)
  titulo: string;           // ex.: "Pedido 12 · Cozinha"
  impressora: string;       // nome da impressora no Windows
  largura: 58 | 80;         // mm do papel
  papelDoWindows: boolean;  // usa o tamanho configurado no Windows, em vez de medir a comanda
  fonteGrande: boolean;
};
export type Falha = { id: number; titulo: string; destino: string; impressora: string; erro: string; em: string };

// Cada impressora tem a sua fila e a sua janela escondida: se a do bar travar, a da cozinha continua.
type Fila = { vez: Promise<unknown>; janela: BrowserWindow | null; travouEm: number };

export class Impressao {
  private readonly filas = new Map<string, Fila>();

  /** "aoMudar" é chamado quando a lista de papéis que não saíram pode ter mudado. */
  constructor(private readonly banco: Banco, private readonly aoMudar: () => void) {
    // Estava imprimindo quando o programa fechou: não dá para saber se saiu.
    banco.sql.prepare("UPDATE impressoes SET erro = 'O programa fechou antes de a impressora confirmar. Confira se o papel já saiu.' WHERE erro IS NULL").run();
  }

  async listar(pagina: WebContents): Promise<{ nome: string; titulo: string }[]> {
    return (await pagina.getPrintersAsync()).map((i) => ({ nome: i.name, titulo: i.displayName || i.name }));
  }

  /** Anota os papéis e imprime, na ordem, em cada impressora. Devolve quantos falharam. */
  async enviar(restaurante: string, papeis: Papel[]): Promise<number> {
    const anotar = this.banco.sql.prepare('INSERT INTO impressoes (restaurante, papel, criado_em) VALUES (?, ?, ?)');
    const agora = new Date().toISOString();
    const ids = this.banco.transacao(() => papeis.map((p) => Number(anotar.run(restaurante, JSON.stringify(p), agora).lastInsertRowid)));
    return (await Promise.all(ids.map((id, i) => this.tentar(id, papeis[i].impressora)))).filter((saiu) => !saiu).length;
  }

  /** Imprime de novo um papel que falhou. "impressora" troca a impressora (ex.: a da cozinha quebrou). */
  async repetir(id: number, novo?: Pick<Papel, 'impressora' | 'largura' | 'papelDoWindows'>): Promise<boolean> {
    const linha = this.banco.sql.prepare('SELECT papel FROM impressoes WHERE id = ? AND erro IS NOT NULL').get(id);
    if (!linha) return true;
    const papel: Papel = { ...JSON.parse(String(linha.papel)), ...novo };
    this.banco.sql.prepare('UPDATE impressoes SET erro = NULL, papel = ? WHERE id = ?').run(JSON.stringify(papel), id);
    return this.tentar(id, papel.impressora);
  }

  descartar(id: number): void {
    this.banco.sql.prepare('DELETE FROM impressoes WHERE id = ? AND erro IS NOT NULL').run(id);
  }

  falhas(restaurante: string): Falha[] {
    return this.banco.sql.prepare('SELECT id, papel, erro, criado_em FROM impressoes WHERE restaurante = ? AND erro IS NOT NULL ORDER BY id').all(restaurante).map((l) => {
      const papel = JSON.parse(String(l.papel)) as Papel;
      return { id: Number(l.id), titulo: papel.titulo, destino: papel.destino, impressora: papel.impressora, erro: String(l.erro), em: String(l.criado_em) };
    });
  }

  private tentar(id: number, impressora: string): Promise<boolean> {
    let fila = this.filas.get(impressora);
    if (!fila) this.filas.set(impressora, fila = { vez: Promise.resolve(), janela: null, travouEm: 0 });
    const f = fila, pedidoEm = Date.now();
    const vez = f.vez.then(async () => {
      const linha = this.banco.sql.prepare('SELECT papel FROM impressoes WHERE id = ?').get(id);
      if (!linha) return true;
      try {
        // Já estava na fila quando a impressora travou: não espera mais 30 segundos por cada papel.
        if (pedidoEm <= f.travouEm) throw new Error('A impressora não está respondendo.');
        await comLimite(this.imprimir(JSON.parse(String(linha.papel)) as Papel, f), () => {
          f.travouEm = Date.now();
          f.janela?.destroy(); // a próxima impressão começa numa janela nova
        });
        this.banco.sql.prepare('DELETE FROM impressoes WHERE id = ?').run(id);
        return true;
      } catch (erro) {
        this.banco.sql.prepare('UPDATE impressoes SET erro = ? WHERE id = ?').run(erro instanceof Error ? erro.message : String(erro), id);
        return false;
      } finally { this.aoMudar(); }
    });
    f.vez = vez.catch(() => {});
    return vez;
  }

  private async imprimir(papel: Papel, fila: Fila): Promise<void> {
    if (!papel.impressora) throw new Error('Nenhuma impressora escolhida. Escolha em "Este computador" e imprima de novo.');
    const pagina = (await this.abrirJanela(fila)).webContents;
    if (!(await this.listar(pagina)).some((i) => i.nome === papel.impressora)) {
      throw new Error(`A impressora "${papel.impressora}" não está instalada neste computador.`);
    }
    // Desenha o papel e mede a altura, em pixels (96 pixels = 25,4 mm).
    const altura = await pagina.executeJavaScript(`mostrarPapel(${JSON.stringify({ html: papel.html, largura: papel.largura, fonteGrande: papel.fonteGrande })})`) as number;
    const mm = Math.ceil(altura * 25.4 / 96) + 3;
    await new Promise<void>((certo, errado) => {
      pagina.print({
        silent: true,
        deviceName: papel.impressora,
        margins: { marginType: 'none' },
        color: false,
        // Folha mais larga do que alta poderia sair deitada: a altura mínima é um pouco maior que a largura.
        ...(papel.papelDoWindows ? { usePrinterDefaultPageSize: true } : { pageSize: { width: papel.largura * 1000, height: Math.max(mm, papel.largura + 2) * 1000 } }),
      }, (deuCerto, motivo) => {
        if (!deuCerto) console.error('Impressão recusada:', papel.impressora, motivo);
        if (deuCerto) certo(); else errado(new Error('O Windows não aceitou a impressão. Confira se a impressora está ligada e com papel.'));
      });
    });
  }

  private async abrirJanela(fila: Fila): Promise<BrowserWindow> {
    if (fila.janela && !fila.janela.isDestroyed() && !fila.janela.webContents.isCrashed()) return fila.janela;
    fila.janela?.destroy();
    fila.janela = new BrowserWindow({ show: false, width: 400, height: 800, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
    await fila.janela.loadURL(`${ORIGEM}/comanda.html`);
    return fila.janela;
  }

  fechar(): void { for (const f of this.filas.values()) f.janela?.destroy(); }
}

/** Espera no máximo LIMITE. Passou disso, chama "aoTravar" e conta como falha. */
async function comLimite<T>(tarefa: Promise<T>, aoTravar: () => void): Promise<T> {
  let relogio: NodeJS.Timeout | undefined;
  tarefa.catch(() => {}); // se falhar depois do prazo, já foi tratada
  try {
    return await Promise.race([tarefa, new Promise<never>((_certo, errado) => {
      relogio = setTimeout(() => { aoTravar(); errado(new Error('A impressora não respondeu. Confira se o papel saiu antes de imprimir de novo.')); }, LIMITE);
    })]);
  } finally { clearTimeout(relogio); }
}

/**
 * O Windows aceita o papel mesmo com a impressora desligada e o guarda na fila dele. Aqui perguntamos quais
 * impressoras o Windows vê como desligadas, para avisar quem está no caixa. Nem toda impressora informa isso.
 */
export async function impressorasDesligadas(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  try {
    const comando = '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Printer | Where-Object { $_.WorkOffline -or $_.PrinterStatus -eq 7 } | ForEach-Object { $_.Name }';
    const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', comando], { timeout: 15_000, windowsHide: true });
    return stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  } catch { return []; }
}
