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

export class Impressao {
  private janela: BrowserWindow | null = null;
  private fila: Promise<unknown> = Promise.resolve();

  constructor(private readonly banco: Banco) {
    // Estava imprimindo quando o programa fechou: não dá para saber se saiu.
    banco.sql.prepare("UPDATE impressoes SET erro = 'O programa fechou antes de a impressora confirmar. Confira se o papel já saiu.' WHERE erro IS NULL").run();
  }

  async listar(pagina: WebContents): Promise<{ nome: string; titulo: string }[]> {
    return (await pagina.getPrintersAsync()).map((i) => ({ nome: i.name, titulo: i.displayName || i.name }));
  }

  /** Anota os papéis e imprime um de cada vez, na ordem. Devolve quantos falharam. */
  async enviar(restaurante: string, papeis: Papel[]): Promise<number> {
    const anotar = this.banco.sql.prepare('INSERT INTO impressoes (restaurante, papel, criado_em) VALUES (?, ?, ?)');
    const agora = new Date().toISOString();
    const ids = this.banco.transacao(() => papeis.map((p) => Number(anotar.run(restaurante, JSON.stringify(p), agora).lastInsertRowid)));
    let falhas = 0;
    for (const id of ids) if (!(await this.tentar(id))) falhas++;
    return falhas;
  }

  /** Imprime de novo um papel que falhou. "impressora" troca a impressora (ex.: a da cozinha quebrou). */
  async repetir(id: number, novo?: Pick<Papel, 'impressora' | 'largura' | 'papelDoWindows'>): Promise<boolean> {
    const linha = this.banco.sql.prepare('SELECT papel FROM impressoes WHERE id = ? AND erro IS NOT NULL').get(id);
    if (!linha) return true;
    const papel = { ...JSON.parse(String(linha.papel)), ...novo };
    this.banco.sql.prepare('UPDATE impressoes SET erro = NULL, papel = ? WHERE id = ?').run(JSON.stringify(papel), id);
    return this.tentar(id);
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

  private tentar(id: number): Promise<boolean> {
    const vez = this.fila.then(async () => {
      const linha = this.banco.sql.prepare('SELECT papel FROM impressoes WHERE id = ?').get(id);
      if (!linha) return true;
      try {
        await this.imprimir(JSON.parse(String(linha.papel)) as Papel);
        this.banco.sql.prepare('DELETE FROM impressoes WHERE id = ?').run(id);
        return true;
      } catch (erro) {
        this.banco.sql.prepare('UPDATE impressoes SET erro = ? WHERE id = ?').run(erro instanceof Error ? erro.message : String(erro), id);
        return false;
      }
    });
    this.fila = vez.catch(() => {});
    return vez;
  }

  private async imprimir(papel: Papel): Promise<void> {
    const pagina = (await this.abrirJanela()).webContents;
    if (!(await this.listar(pagina)).some((i) => i.nome === papel.impressora)) {
      throw new Error(`A impressora "${papel.impressora}" não está instalada neste computador.`);
    }
    // Desenha o papel e mede a altura, em pixels (96 pixels = 25,4 mm).
    const altura = await pagina.executeJavaScript(`mostrarPapel(${JSON.stringify({ html: papel.html, largura: papel.largura, fonteGrande: papel.fonteGrande })})`) as number;
    const mm = Math.ceil(altura * 25.4 / 96) + 3;
    await new Promise<void>((certo, errado) => {
      const prazo = setTimeout(() => {
        this.janela?.destroy(); // trava de vez? A próxima impressão começa numa janela nova.
        errado(new Error('A impressora não respondeu. Confira se o papel saiu antes de imprimir de novo.'));
      }, LIMITE);
      pagina.print({
        silent: true,
        deviceName: papel.impressora,
        margins: { marginType: 'none' },
        color: false,
        // Folha mais larga do que alta poderia sair deitada: a altura mínima é um pouco maior que a largura.
        ...(papel.papelDoWindows ? { usePrinterDefaultPageSize: true } : { pageSize: { width: papel.largura * 1000, height: Math.max(mm, papel.largura + 2) * 1000 } }),
      }, (deuCerto, motivo) => {
        clearTimeout(prazo);
        if (deuCerto) certo(); else errado(new Error('O Windows não aceitou a impressão' + (motivo ? ` (${motivo}).` : '.')));
      });
    });
  }

  private async abrirJanela(): Promise<BrowserWindow> {
    if (this.janela && !this.janela.isDestroyed() && !this.janela.webContents.isCrashed()) return this.janela;
    this.janela?.destroy();
    const janela = new BrowserWindow({ show: false, width: 400, height: 800, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
    await janela.loadURL(`${ORIGEM}/comanda.html`);
    this.janela = janela;
    return janela;
  }

  fechar(): void { this.janela?.destroy(); }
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
