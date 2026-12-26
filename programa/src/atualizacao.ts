/* =====================================================================
   atualizacao.ts  ·  O programa se atualiza sozinho
   ---------------------------------------------------------------------
   As versões ficam em github.com/MantuanoBruno/di-italia-site/releases. O programa procura ao abrir e a cada
   3 horas, baixa em segundo plano e NUNCA fecha no meio do trabalho: a versão nova entra quando a pessoa fecha
   o programa, ou na hora, se ela clicar em "Atualizar agora". Sem internet, nada acontece e ele tenta depois.

   "Versões de teste" são as que ainda não foram aprovadas (na página do GitHub, "Pre-release").
   ===================================================================== */
import { app, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { Banco } from './banco';

export type Situacao = {
  fase: 'desligada' | 'parada' | 'procurando' | 'baixando' | 'pronta' | 'erro';
  versao: string;            // a versão nova (vazio se não há)
  porcento: number;
  procuradoEm: string;       // última busca que deu certo
  versoesDeTeste: boolean;
};

const CHAVE_TESTE = 'programa-versoes-de-teste';
const CADA = 3 * 3600_000, PRIMEIRA = 15_000; // ms
// O GitHub ainda não tem nenhuma versão publicada desse tipo: não é erro, é só "nada novo".
const SEM_VERSAO = ['ERR_UPDATER_NO_PUBLISHED_VERSIONS', 'ERR_UPDATER_LATEST_VERSION_NOT_FOUND', 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'ERR_XML_MISSED_ELEMENT'];

export class Atualizacao {
  private s: Situacao;

  constructor(private banco: Banco, private aoMudar: (s: Situacao) => void) {
    const escolha = banco.lerGuardado(CHAVE_TESTE);
    // Sem escolha feita: antes da versão 1.0, o programa todo ainda é teste.
    const versoesDeTeste = escolha === null ? app.getVersion().startsWith('0.') : escolha === 'sim';
    this.s = { fase: app.isPackaged ? 'parada' : 'desligada', versao: '', porcento: 0, procuradoEm: '', versoesDeTeste };
  }

  situacao(): Situacao { return { ...this.s }; }

  private mudar(novo: Partial<Situacao>): void {
    Object.assign(this.s, novo);
    this.aoMudar(this.situacao());
  }

  vigiar(): void {
    if (!app.isPackaged) return;
    autoUpdater.logger = console;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.disableWebInstaller = true;
    autoUpdater.allowPrerelease = this.s.versoesDeTeste;
    autoUpdater.on('update-available', (v) => this.mudar({ fase: 'baixando', versao: v.version, porcento: 0 }));
    autoUpdater.on('download-progress', (p) => {
      const porcento = Math.floor(p.percent);
      if (porcento !== this.s.porcento) this.mudar({ porcento });
    });
    autoUpdater.on('update-downloaded', (v) => this.mudar({ fase: 'pronta', versao: v.version, porcento: 100 }));
    autoUpdater.on('update-not-available', () => this.mudar({ fase: 'parada', versao: '' }));
    autoUpdater.on('error', (erro) => {
      console.error('Atualização:', erro);
      if (this.s.fase !== 'pronta') this.mudar({ fase: SEM_VERSAO.includes((erro as { code?: string }).code ?? '') ? 'parada' : 'erro', versao: '' });
    });
    setTimeout(() => void this.procurar(), PRIMEIRA);
    setInterval(() => void this.procurar(), CADA);
  }

  // O Windows está desligando: ele mataria o instalador no meio e o programa ficaria quebrado. Instala na próxima vez.
  protegerDesligamento(janela: BrowserWindow): void {
    const adiar = () => { autoUpdater.autoInstallOnAppQuit = false; };
    janela.on('query-session-end', adiar);
    janela.on('session-end', adiar);
  }

  async procurar(): Promise<Situacao> {
    if (!['desligada', 'procurando', 'baixando', 'pronta'].includes(this.s.fase)) {
      this.mudar({ fase: 'procurando' });
      try {
        const achado = await autoUpdater.checkForUpdates();
        this.mudar({ procuradoEm: new Date().toISOString() });
        achado?.downloadPromise?.catch(() => { /* o evento 'error' já avisou */ });
      } catch { /* o evento 'error' já avisou */ }
    }
    return this.situacao();
  }

  escolherTeste(sim: boolean): Promise<Situacao> {
    this.banco.guardar(CHAVE_TESTE, sim ? 'sim' : 'nao');
    autoUpdater.allowPrerelease = sim;
    this.mudar({ versoesDeTeste: sim });
    return this.procurar();
  }

  // Fecha, instala sem perguntas e abre de novo.
  instalar(): void {
    if (this.s.fase === 'pronta') autoUpdater.quitAndInstall(true, true);
  }
}
