/* =====================================================================
   atualizacao.ts  ·  O programa se atualiza sozinho
   ---------------------------------------------------------------------
   As versões ficam em github.com/MantuanoBruno/di-italia-site/releases. O programa procura ao abrir e a cada
   3 horas, baixa em segundo plano e NUNCA fecha no meio do trabalho: a versão nova entra quando a pessoa clica em
   "Atualizar agora" ou aceita a pergunta que aparece ao fechar. Sem internet, nada acontece e ele tenta depois.

   Ao fechar, ele pergunta em vez de instalar escondido: quem fecha o caixa costuma desligar o computador logo depois,
   e desligar no meio da troca deixaria o computador sem o programa.

   "Versões de teste" são as que ainda não foram aprovadas (na página do GitHub, "Pre-release").
   ===================================================================== */
import { app, dialog, type BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import { autoUpdater } from 'electron-updater';
import type { Banco } from './banco';

export type Situacao = {
  fase: 'desligada' | 'parada' | 'procurando' | 'baixando' | 'pronta' | 'erro';
  versao: string;            // a versão nova (vazio se não há)
  porcento: number;
  procuradoEm: string;       // última busca que deu certo
  versoesDeTeste: boolean;
  falha: '' | 'busca' | 'download'; // o que não deu certo, na fase 'erro'
};

const CHAVE_TESTE = 'programa-versoes-de-teste';
const CADA = 3 * 3600_000, PRIMEIRA = 15_000, PARADA_DEMAIS = 3 * 60_000; // ms
// O GitHub ainda não tem nenhuma versão publicada desse tipo: não é erro, é só "nada novo".
const SEM_VERSAO = ['ERR_UPDATER_NO_PUBLISHED_VERSIONS', 'ERR_UPDATER_LATEST_VERSION_NOT_FOUND', 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'ERR_XML_MISSED_ELEMENT'];

export class Atualizacao {
  private s: Situacao;
  private arquivo = '';            // o instalador baixado
  private ultimoSinal = 0;         // quando a busca ou o download andou pela última vez
  private instalando = false;
  private desligando = false;      // o Windows está desligando
  private cancelar: (() => void) | null = null;

  // "copiar" faz a cópia de segurança dos dados, sempre antes de trocar de versão.
  constructor(private banco: Banco, private copiar: () => Promise<unknown>, private aoMudar: (s: Situacao) => void) {
    const escolha = banco.lerGuardado(CHAVE_TESTE);
    // Sem escolha feita: antes da versão 1.0, o programa todo ainda é teste.
    const versoesDeTeste = escolha === null ? app.getVersion().startsWith('0.') : escolha === 'sim';
    this.s = { fase: app.isPackaged ? 'parada' : 'desligada', versao: '', porcento: 0, procuradoEm: '', versoesDeTeste, falha: '' };
  }

  situacao(): Situacao { return { ...this.s }; }

  private mudar(novo: Partial<Situacao>): void {
    Object.assign(this.s, novo);
    this.ultimoSinal = Date.now();
    this.aoMudar(this.situacao());
  }

  vigiar(): void {
    if (!app.isPackaged) return;
    autoUpdater.logger = console;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.disableWebInstaller = true;
    autoUpdater.allowPrerelease = this.s.versoesDeTeste;
    autoUpdater.on('update-available', (v) => this.mudar({ fase: 'baixando', versao: v.version, porcento: 0 }));
    autoUpdater.on('download-progress', (p) => {
      const porcento = Math.floor(p.percent);
      if (porcento !== this.s.porcento) this.mudar({ porcento });
    });
    autoUpdater.on('update-downloaded', (v) => {
      this.arquivo = v.downloadedFile;
      this.mudar({ fase: 'pronta', versao: v.version, porcento: 100 });
    });
    autoUpdater.on('update-not-available', () => this.mudar({ fase: 'parada', versao: '' }));
    autoUpdater.on('error', (erro) => {
      console.error('Atualização:', erro);
      this.instalando = false;
      if (this.s.fase === 'pronta') return;
      const falha = this.s.fase === 'baixando' ? 'download' : 'busca';
      const nadaNovo = falha === 'busca' && SEM_VERSAO.includes((erro as { code?: string }).code ?? '');
      this.mudar({ fase: nadaNovo ? 'parada' : 'erro', versao: '', falha: nadaNovo ? '' : falha });
    });
    setTimeout(() => void this.procurar(), PRIMEIRA);
    setInterval(() => void this.procurar(), CADA);
    // Conexão que trava sem cair: desiste, para a próxima busca começar do zero.
    setInterval(() => {
      if (!['procurando', 'baixando'].includes(this.s.fase) || Date.now() - this.ultimoSinal < PARADA_DEMAIS) return;
      this.cancelar?.();
      // O electron-updater devolve sempre a mesma busca enquanto ela não termina, e esta não vai terminar: esquece a antiga.
      Object.assign(autoUpdater, { checkForUpdatesPromise: null, downloadPromise: null });
      this.mudar({ fase: 'erro', versao: '', falha: this.s.fase === 'baixando' ? 'download' : 'busca' });
    }, 30_000);
  }

  // Ao fechar com uma versão pronta, pergunta. Se o Windows está desligando, fecha direto: ele mataria o instalador.
  cuidarDoFechamento(janela: BrowserWindow): void {
    let perguntando = false, podeFechar = false;
    const desligar = () => { this.desligando = true; setTimeout(() => { this.desligando = false; }, 30_000); };
    janela.on('query-session-end', desligar);
    janela.on('session-end', desligar);
    janela.on('close', (evento) => {
      if (podeFechar || this.desligando || this.instalando || this.s.fase !== 'pronta') return;
      evento.preventDefault();
      if (perguntando) return;
      perguntando = true;
      void dialog.showMessageBox(janela, {
        type: 'question', title: 'Versão nova pronta', message: `A versão ${this.s.versao} está pronta. Atualizar antes de fechar?`,
        detail: 'Leva cerca de um minuto. O programa abre de novo quando termina: só depois disso desligue o computador.',
        buttons: ['Atualizar', 'Fechar sem atualizar', 'Cancelar'], defaultId: 0, cancelId: 2, noLink: true,
      }).then(async ({ response }) => {
        perguntando = false;
        if (response === 0) await this.instalar();
        else if (response === 1) { podeFechar = true; janela.close(); }
      }).catch((erro: unknown) => dialog.showErrorBox('Não deu para atualizar', `${erro instanceof Error ? erro.message : erro}\n\nO programa continua na versão atual.`));
    });
  }

  async procurar(): Promise<Situacao> {
    if (!['desligada', 'procurando', 'baixando', 'pronta'].includes(this.s.fase)) {
      this.mudar({ fase: 'procurando', falha: '' });
      try {
        const achado = await autoUpdater.checkForUpdates();
        this.mudar({ procuradoEm: new Date().toISOString() });
        this.cancelar = () => achado?.cancellationToken?.cancel();
        achado?.downloadPromise?.catch(() => { /* o evento 'error' já avisou */ });
      } catch { /* o evento 'error' já avisou */ }
    }
    return this.situacao();
  }

  escolherTeste(sim: boolean): Promise<Situacao> {
    this.banco.guardar(CHAVE_TESTE, sim ? 'sim' : 'nao');
    autoUpdater.allowPrerelease = sim;
    this.mudar({ versoesDeTeste: sim });
    // Não quer mais versões de teste: esquece a que foi achada e procura de novo, só entre as oficiais.
    if (!sim && ['baixando', 'pronta'].includes(this.s.fase)) {
      this.cancelar?.();
      this.mudar({ fase: 'parada', versao: '', porcento: 0 });
    }
    return this.procurar();
  }

  // Copia os dados, fecha, instala sem perguntas e abre de novo. Se a cópia falhar (disco cheio), não atualiza.
  async instalar(): Promise<void> {
    if (this.s.fase !== 'pronta' || this.instalando) return;
    if (!existsSync(this.arquivo)) {
      this.mudar({ fase: 'parada', versao: '' });
      void this.procurar();
      throw new Error('O arquivo da versão nova sumiu deste computador. Já estou baixando de novo.');
    }
    this.instalando = true;
    try { await this.copiar(); } catch (erro) { this.instalando = false; throw erro; }
    autoUpdater.quitAndInstall(true, true);
  }
}
