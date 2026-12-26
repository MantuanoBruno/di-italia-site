/* =====================================================================
   principal.ts  ·  Começo do programa do caixa
   ---------------------------------------------------------------------
   O Electron junta duas coisas: um navegador (que mostra as telas) e o
   Node.js (que conversa com o computador). Este arquivo roda na parte do
   Node.js: abre a janela, entrega as telas e decide o que a página pode fazer.
   ===================================================================== */
import { app, BrowserWindow, dialog, Menu, protocol, session, shell } from 'electron';
import path from 'node:path';
import { ESQUEMA, ORIGEM, responder } from './arquivos';
import { Atualizacao } from './atualizacao';
import { abrirOuRecuperar, type Banco } from './banco';
import { Copias, copiarInteiro, listarCopias } from './copias';
import { Impressao } from './impressao';
import { Pins } from './pin';
import { ligarPonte } from './ponte';
import { Perguntas, Rede } from './rede';

// No programa instalado, as telas ficam em resources/crm. Durante o desenvolvimento, na pasta crm/ do projeto.
const PASTA_CRM = app.isPackaged ? path.join(process.resourcesPath, 'crm') : path.join(__dirname, '..', '..', 'crm');

// Pasta onde ficam os dados neste computador. O nome é fixo de propósito: o nome do programa pode mudar,
// mas se esta pasta mudar junto, os dados guardados "somem". Em desenvolvimento usa outra, para não misturar.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? 'sistema-restaurante' : 'sistema-restaurante-desenvolvimento'));
}

// Em cada pedido à internet, o programa se identifica com um texto que inclui o nome dele. Acentos nesse texto chegam
// estragados ao servidor, e o Supabase recusa o login ("Database error granting user"). Por isso vai um nome sem acento.
app.userAgentFallback = app.userAgentFallback.replace(/(like Gecko\)) .*?(?= Chrome\/)/, `$1 SistemaRestaurante/${app.getVersion()}`);

const GRAVAR_A_CADA = 1000; // ms

let janela: BrowserWindow | null = null;
let fecharImpressao = (): void => {};
let atualizacao: Atualizacao | null = null;
let rede: Rede | null = null;

// Precisa vir antes de o programa ficar pronto: faz o app:// se comportar como um site seguro
// (é isso que dá à página um lugar próprio para guardar dados e o login).
protocol.registerSchemesAsPrivileged([
  { scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const ehDoPrograma = (endereco: string) => endereco.startsWith(ORIGEM + '/');

// Links de fora (WhatsApp, mapa) abrem no navegador do computador, nunca dentro do programa.
function abrirFora(endereco: string): void {
  try {
    if (new URL(endereco).protocol === 'https:') void shell.openExternal(endereco);
  } catch { /* endereço inválido: ignora */ }
}

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 380,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f7f1e8',
    webPreferences: {
      // A página não tem acesso direto ao computador (padrões seguros do Electron, escritos para ficar claro).
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'precarga.js'),
      // Com a janela minimizada, o CRM continua enviando os dados no ritmo normal.
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  const pagina = janela.webContents;
  atualizacao?.cuidarDoFechamento(janela);

  pagina.setWindowOpenHandler(({ url }) => {
    abrirFora(url);
    return { action: 'deny' };
  });
  pagina.on('will-navigate', (evento) => {
    if (ehDoPrograma(evento.url)) return;
    evento.preventDefault();
    abrirFora(evento.url);
  });
  // Recarregou ou voltou para a tela de entrar: os celulares esperam o sistema abrir de novo.
  pagina.on('did-start-navigation', (evento) => { if (evento.isMainFrame && !evento.isSameDocument) rede?.paginaSaiu(); });
  // No navegador, o CRM pergunta "Sair do site?" quando falta enviar algo. Aqui pode fechar: o que falta
  // enviar já está gravado neste computador e segue para a nuvem na próxima vez que o programa abrir.
  pagina.on('will-prevent-unload', (evento) => evento.preventDefault());

  // A página travou ou caiu: abre de novo sozinha (no máximo 3 vezes por minuto, para não ficar tentando sem parar).
  let quedas = 0;
  pagina.on('render-process-gone', (_evento, detalhes) => {
    if (detalhes.reason === 'clean-exit' || quedas >= 3) return;
    quedas++;
    setTimeout(() => { quedas--; }, 60_000);
    pagina.reload();
  });

  janela.once('ready-to-show', () => {
    janela?.maximize();
    janela?.show();
  });
  // A janela escondida da impressão fecha junto; senão o programa continuaria aberto sem aparecer.
  janela.on('closed', () => { janela = null; fecharImpressao(); });
  void janela.loadURL(`${ORIGEM}/index.html`);
}

// O menu fica escondido (aparece com a tecla Alt), mas mantém os atalhos funcionando.
function criarMenu(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Programa',
      submenu: [
        { label: 'Recarregar', role: 'reload' },
        { label: 'Tela cheia', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Sair', role: 'quit' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { label: 'Desfazer', role: 'undo' },
        { label: 'Recortar', role: 'cut' },
        { label: 'Copiar', role: 'copy' },
        { label: 'Colar', role: 'paste' },
        { label: 'Selecionar tudo', role: 'selectAll' },
      ],
    },
    {
      label: 'Zoom',
      submenu: [
        { label: 'Aumentar', role: 'zoomIn', accelerator: 'CommandOrControl+=' },
        // O mesmo atalho no teclado numérico e com Shift (ficam fora do menu, mas funcionam).
        { role: 'zoomIn', accelerator: 'CommandOrControl+numadd', visible: false },
        { role: 'zoomIn', accelerator: 'CommandOrControl+Plus', visible: false },
        { role: 'zoomOut', accelerator: 'CommandOrControl+numsub', visible: false },
        { label: 'Diminuir', role: 'zoomOut' },
        { label: 'Tamanho normal', role: 'resetZoom' },
      ],
    },
    // Ferramentas de desenvolvedor pulariam o PIN. No programa instalado, só abrindo com --suporte.
    ...(app.isPackaged && !app.commandLine.hasSwitch('suporte') ? [] : [{ label: 'Suporte', submenu: [{ label: 'Ferramentas de desenvolvedor', role: 'toggleDevTools' as const }] }]),
  ]));
}

// Abre o banco deste computador e liga tudo o que depende dele. Devolve false se não deu para abrir.
function ligarBanco(): boolean {
  const pasta = app.getPath('userData'), pastaCopias = path.join(pasta, 'copias');
  let banco: Banco, recuperado: string | null;
  try {
    ({ banco, recuperado } = abrirOuRecuperar(path.join(pasta, 'dados', 'sistema.db'), () => listarCopias(pastaCopias), copiarInteiro));
  } catch (erro) {
    dialog.showErrorBox('Não foi possível abrir os dados', `${erro instanceof Error ? erro.message : erro}\n\nSe o disco estiver cheio, libere espaço e abra o programa de novo.`);
    return false;
  }
  const copias = new Copias(banco, pastaCopias), impressao = new Impressao(banco, () => janela?.webContents.send('impressao:mudou'));
  atualizacao = new Atualizacao(banco, () => copias.fazer(), (situacao) => janela?.webContents.send('atualizacao:mudou', situacao));
  const perguntas = new Perguntas((...pergunta) => janela?.webContents.send('rede:pedido', ...pergunta));
  rede = new Rede(banco, PASTA_CRM, perguntas.fazer, () => janela?.webContents.send('rede:mudou'));
  ligarPonte({ banco, copias, impressao, pins: new Pins(banco), atualizacao, rede, perguntas });
  copias.vigiar();
  atualizacao.vigiar();
  fecharImpressao = () => impressao.fechar();
  app.on('will-quit', () => { rede?.parar(); banco.fechar(); });
  if (recuperado !== null) {
    void dialog.showMessageBox({
      type: 'warning', title: 'Dados recuperados', message: 'O arquivo de dados deste computador estava estragado.',
      detail: recuperado ? `O programa voltou para a cópia de segurança "${recuperado}". Com internet, o que já estava na nuvem volta sozinho. Confira os últimos pedidos.`
        : 'Não havia cópia de segurança para usar. Conecte à internet: os dados que já estavam na nuvem voltam ao entrar.',
    });
  }
  return true;
}

// Só um programa aberto por vez: dois abertos gravariam por cima um do outro.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.focus();
  });
  void app.whenReady().then(() => {
    if (!ligarBanco()) { app.quit(); return; }
    protocol.handle(ESQUEMA, (pedido) => responder(PASTA_CRM, pedido.url));
    // Sem corretor ortográfico: ele tentaria baixar um dicionário da internet.
    session.defaultSession.setSpellCheckerEnabled(false);
    // Câmera, microfone, localização etc.: o CRM não usa, então nada é permitido.
    session.defaultSession.setPermissionRequestHandler((_pagina, _permissao, resposta) => resposta(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    criarMenu();
    criarJanela();
    // Os dados do restaurante ficam no SQLite (banco.ts). O login fica no navegador por dentro do programa, que
    // demora a gravar no disco: por isso mandamos gravar a cada segundo (só trabalha se algo mudou).
    setInterval(() => session.defaultSession.flushStorageData(), GRAVAR_A_CADA);
  });
  app.on('window-all-closed', () => app.quit());
}
