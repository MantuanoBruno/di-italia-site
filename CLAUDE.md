# CLAUDE.md — Site Di Itália Itaipuaçu

Este arquivo guarda as regras do projeto e explica como ele funciona.
O Claude lê este arquivo no início de cada conversa. Mantenha-o curto (máximo 200 linhas):
se um assunto crescer muito, crie um arquivo em `docs/` e apenas aponte para ele aqui.

## Sobre o projeto

- Site institucional do restaurante **Di Itália**, cantina italiana em Itaipuaçu (Maricá, RJ).
- Dono do projeto: Bruno (GitHub `MantuanoBruno`), iniciante em programação, estudando para migrar de carreira.
- Site no ar: https://diitalia-itaipuacu.netlify.app
- Repositório: https://github.com/MantuanoBruno/di-italia-site

## Regras do projeto

1. **Toda nova funcionalidade ou alteração vira um commit no GitHub.**
   Ao terminar uma mudança, faça o commit e o `git push` para a branch `main`
   (ou abra um Pull Request, se o Bruno pedir revisão antes).
2. **Mensagens de commit em português**, curtas e no imperativo, dizendo *o que* mudou.
   Ex.: `Adiciona seção de avaliações`, `Corrige link do WhatsApp no rodapé`.
3. **Um commit por assunto.** Não misture várias mudanças sem relação no mesmo commit.
4. **Fale com o Bruno em português e de forma didática**: explique o porquê das escolhas,
   em linguagem simples, como para alguém que está aprendendo.
5. **Mantenha o site simples**: HTML, CSS e JavaScript puros, sem frameworks nem etapa de build,
   a menos que o Bruno peça outra coisa.
   Exceção: a pasta `programa/` usa TypeScript, que precisa ser compilado.
6. **Teste antes de publicar**: abra o `index.html` no navegador (computador e celular)
   e confira se nada quebrou.
7. **Atualize este CLAUDE.md** quando uma regra ou o funcionamento do projeto mudar.

## Como o projeto está organizado

```
di-italia-site/
├── index.html   # o site inteiro: HTML + CSS (<style>) + JavaScript (<script>)
├── crm/         # CRM interno do restaurante (ver seção "CRM" abaixo)
│   ├── index.html  # estrutura da tela (menu, área central, painel de detalhes)
│   ├── style.css   # visual (mesmas cores do site)
│   ├── app.js      # toda a lógica, comentada por seções numeradas
│   └── img/        # imagens do CRM
├── programa/    # o CRM como programa de computador, sem internet (Electron + TypeScript; ver programa/README.md)
├── CLAUDE.md    # este arquivo: regras e instruções do projeto
└── README.md    # apresentação do projeto para quem visita o repositório
```

- **Imagens embutidas**: as fotos estão dentro do HTML em formato *data URI* (`data:image/...;base64,...`).
  Por isso o arquivo é grande (~850 KB). Cuidado ao abrir/editar: procure pelo texto, não role o arquivo.
  Se for adicionar muitas imagens novas, considere criar uma pasta `img/` e usar arquivos separados.

### Seções da página (ids usados no menu)

| id            | Conteúdo                                   |
|---------------|--------------------------------------------|
| `inicio`      | Destaque inicial (hero)                     |
| `sobre`       | História do restaurante                     |
| `cardapio`    | Cardápio                                    |
| `experiencia` | A experiência no restaurante                |
| `galeria`     | Galeria de fotos                            |
| `contato`     | Endereço, horários e contato                |

### Identidade visual (variáveis CSS em `:root`)

- Cores: `--creme #f7f1e8`, `--tinta #1d1a17`, `--verde #2f4a3a`, `--vermelho #9e2b25`, `--ouro #b8925a`.
- Fontes: `--serif` (títulos) e `--sans` (textos).
- Use sempre as variáveis em vez de escrever as cores direto no código.

### Contatos usados no site

- WhatsApp: `wa.me/5521989924294` (os links já levam mensagens prontas no parâmetro `?text=`).
- Instagram: `instagram.com/ditaliaitaipuacu`.

## Sistema de gestão (pasta `crm/`)
Nome temporário nas telas: "Sistema de gestão de restaurante com PDV e CRM integrado" (`js/nome-sistema.js` e `productName` em
`programa/package.json`; pastas e chaves continuam `crm`). App interno: clientes, reservas, cardápio, estoque, funcionários e prestadores,
faltas, faturamento (dia/semana/mês) e pagamentos a receber (maquininha, iFood, 99Food).

- **Dados no banco online** (Supabase, tabela `registros`): `js/nuvem.js` baixa tudo ao abrir, envia só o que
  mudou após cada `salvar()` (compara "impressões digitais" de cada item) e busca novidades a cada 10 s.
  Cópia local por restaurante (`crm-nuvem-<empresa>`; `CHAVE` vira essa) para abrir rápido e funcionar sem internet.
  Dados do restaurante só passam por `Guarda` (`js/guarda.js`): SQLite no programa, `localStorage` no navegador. Dados antigos (`diitalia-crm-v1`) são oferecidos na 1ª entrada do dono (migração,
  com cópia .json automática). Sem login/biblioteca, o app volta ao modo local antigo.
- A primeira abertura cria **dados de exemplo**. Layout em 3 colunas: menu verde, centro, painel "Detalhes" à direita.
- `app.js`: cada cadastro é descrito no objeto `ENT` (campos + validações); cada página é uma função
  em `PAGINAS`; botões usam `data-acao` e as ações ficam em `ACOES`. Para um campo novo, edite `ENT`.
- **Produto geral**: o CRM vai servir a vários restaurantes. Nada fixo no padrão do Di Itália:
  formas de pagamento, caixa, cardápio etc. devem ser configuráveis (o Saipos é a referência).
- **Formas de pagamento** (`db.formas`, página `#formas`): principais já prontas + personalizadas.
  Cada forma tem `usos` (tipos de pedido), `recebivel`/`origem`/`prazo`/`taxa` e `conferir` (entra no caixa).
  Venda numa forma `recebivel` cria um pagamento a receber: data = venda + prazo, líquido = bruto − taxa.
- **Caixa do dia** (`db.caixas`, página `#caixa`): abertura com troco, sangria, reforço e fechamento
  contando cada forma `conferir` (diferença = contado − esperado). Venda finalizada ganha `caixaId`.
  Config: `caixaObrigatorio` (bloqueia pedido novo e finalizar sem caixa), `fechamentoCego`, `trocoInicial`.
- **Cardápio configurável**: `db.categorias` (com `setor` de preparo; comanda sai uma por setor se
  `config.imprimirPorSetor`), `db.grupos` (complementos com `min`/`max` e opções com preço extra).
  Prato: `tamanhos` [{nome, preco, sabores}] (sabores > 1 = meio a meio; outros sabores = pratos da mesma
  categoria com o mesmo tamanho), `regraSabores` ('media' ou 'maior'), `grupoIds`, ou `tipoProduto: 'Combo'`
  com `etapas` [{nome, categoria, min, max}]. No Novo pedido, `abrirMontador()` monta o item; o item guarda
  `tamanho`, `sabores`, `opcoes` e `combo` (texto pronto em `detalheItemLinhas()`).
  Categorias e Complementos ficam em abas do Cardápio (`abasCardapio()`). `gruposDe(p)` junta os `grupoIds` da categoria e do prato.
- Testar: abrir `crm/index.html` no navegador (computador e celular, onde as tabelas viram cartões).
- No Netlify, o CRM fica em `/crm/` (marcado `noindex`).
- **Login (Supabase)**: `crm/entrar.html` (entrar, esqueci a senha, escolher restaurante) e `crm/nova-senha.html`
  (link do convite/recuperação). `js/entrada-crm.js` no `index.html` manda para `entrar.html` sem login.
  `js/sessao.js` = objeto `Sessao`; `js/supabase-config.js` = URL + chave pública; biblioteca em `js/vendor/`.
  Banco: `supabase/*.sql` (empresas, membros com papel, registros + RLS por papel em `pode()`).
  Papéis: dono, gerente, caixa, atendente (salão), cozinha, entregador. Cadastro aberto desligado: só convite.
  `app.js` só liga via `iniciarCRM()`, chamado pelo `entrada-crm.js` depois do login e de baixar os dados.
- **Papéis, Equipe e acessos e modo balcão** (`js/acessos.js`, SQL `supabase/04-pin-e-equipe.sql`): `PAGINAS_DO_PAPEL`
  filtra menu, Ctrl K e `irPara` (envolve funções do app.js). Página `#acessos` lista membros (RPC `equipe_acessos`),
  dono adiciona pessoa só-PIN, edita papel/ativo/`equipe_id`. PIN: hash bcrypt, conferido no banco (`conferir_pin`,
  bloqueia 1 min após 5 erros). Modo balcão é por aparelho (`crm-balcao-<empresa>`); `operadorAtual` = quem digitou o
  PIN; pedido novo grava `lancadoPor`.
- **Convites por e-mail** (SQL `05-convites.sql` + Edge Function `supabase/functions/convidar-membro`, publicada pelo painel
  com "Verify JWT" desligado): só o dono convida; a função usa a chave secreta (nunca no site), confere o login, e liga a
  conta ao restaurante. E-mail sai pelo SMTP do Brevo (Supabase > Auth > SMTP); modelos de e-mail traduzidos no painel.
- **Programa do caixa** (`programa/`): abre as mesmas telas de `crm/` por `app://crm/`, sem internet. Testes: `npm run testar`.
  Nuvem: só o erro 42501 é "sem permissão"; qualquer outro deixa a mudança pendente. `config` é juntada campo a campo.
  Sem rede, `Sessao.exigirLogin()` devolve o perfil guardado (`crm-perfil`) com `offline: true`; `Nuvem` só envia com login válido.
  As telas não podem depender da internet: fontes em `crm/fontes/`, bibliotecas em `js/vendor/`. Recurso externo novo é
  bloqueado pela regra de segurança em `programa/src/arquivos.ts`. A página fala com o computador só por `window.programa`.
  Tela `#computador` (`js/computador.js`): impressoras por setor (`imprimir()` recebe `{html, destino, titulo}`), cópias, atualização.
  **Versão nova**: mude `version` em `programa/package.json`; o PR publica a de teste e a `main` a oficial (ver programa/README.md). Se um cadastro de `VALE_O_DA_NUVEM` mudou nos dois lados, fica o da nuvem.

### Pedidos e entregas (substitui o Saipos no delivery e balcão)

- Telas: `#rapido`, `#pedidos` (quadro), `#novoPedido`, `#bairros` (taxas), `#acerto` (entregadores), `#relPedidos`.
- **Caixa rápido** (`js/rapido.js`): o pedido todo pelo teclado, uma pergunta por vez (`PASSOS`), usando o mesmo rascunho e as mesmas
  regras do Novo pedido. F1 abre, F2/Esc volta; teclas trocáveis em `config.teclas`. Prato tem `codigoCurto` (4, 4/7, 2*4).
- **Mesas** (`js/mesas.js`, `#mesas`): a conta é um pedido tipo Mesa que recebe itens até fechar. Nunca mude `itens` direto: leia `docs/mesas.md`.
- **Garçom no celular** (`crm/garcom/`, `js/rede.js`, `programa/src/rede.ts`): rede do restaurante, sem internet; leia `docs/rede-e-garcom.md`. Número na tela: `numeroDe(p)`.
- Dados: listas `pedidos`, `bairros` e `acertos` no `db`. Tipos: Balcão, Delivery, Mesa, iFood e 99Food (Retirada é antigo).
  Etapas: Em preparo → Pronto → Saiu para entrega → Entregue → Finalizado (ou Cancelado).
- Numeração: `config.proximoNumero` recomeça em 1 a cada dia (`config.dataNumero`).
- Ao **finalizar**, o pedido vira uma venda por forma de pagamento (e recebível, se for o caso).
  Voltar etapa desfaz essas vendas.
- Taxa do bairro: o cliente paga `taxa`; o entregador recebe `entregador` (0 = fica com a taxa toda).
- Acerto: entregas + diárias (só Prestador, por dia trabalhado e não pago) − dinheiro em mãos.
- Impressão: `comandaHTML()` monta a comanda de 72 mm em `#impressao` (só ela aparece no `@media print`).
- No navegador, o limite é ~5 MB: Configurações tem "Arquivar pedidos antigos" (baixa .json e remove do app).
- **Canais** (`db.canais`, `#canais`): de onde veio o pedido, com `usos` e `comissao` (%). iFood/99Food são o próprio tipo. O canal já
  vem marcado (`canalSugerido()`); à mão só os da equipe (`canaisManuais()`: balcão, telefone, WhatsApp). Os `automatico` ficam à parte.
- **Senha do gerente** (`config.pinGerente`, 4 a 8 números): pedida para cancelar, reabrir cancelado,
  desfazer finalização e desconto acima de `descontoLivre` %. Com senha, a caixa das opções em
  Configurações fica travada (`estado.pinLiberado`). `checarPin()` bloqueia 1 min após 5 erros.
  Cancelamento guarda `motivoCancelamento` (da lista `config.motivosCancelamento`) e `detalheCancelamento`.
- **Cupons** (`db.cupons`, página `#cupons`): % ou R$ sobre os itens, mínimo, validade, limite, 1 por
  cliente, só 1º pedido. `erroCupom()` valida; mudar tipo/itens chama `revalidarCupom()`. Editar um
  pedido mantém o cupom original mesmo se ele foi desativado depois (`cupomMantido()`).
- **Entregador padrão** (`config.entregadorPadraoId`): já vem marcado nos pedidos Delivery.
- **Clientes**: endereço principal + `outrosEnderecos` (endereço novo de um delivery é salvo sozinho;
  `chaveEnd()` evita duplicar). Tabela com ticket médio e última compra; botão exporta CSV (`;`, Excel).
- **Turnos** (`db.turnos`, em Configurações): não podem se cruzar; `turnoDe()` aceita passar da meia-noite.
  O Relatório de pedidos (`#relPedidos`) filtra De/Até e mostra tempo por etapa, atrasos, turno,
  dia da semana, canal (com comissão), bairro, pratos e motivos de cancelamento.
- **Restaurante** (Configurações): `nomeRestaurante`, `nomeUsuario`, `cidade` e `rodapeComanda` entram
  no menu, saudação, comandas, WhatsApp e mapa (`nomeLoja()`, `atualizarMarca()`). "Começar do zero"
  apaga tudo (inclusive cardápio e bairros) para um restaurante novo.
- **Quadro**: `numeracaoContinua`, `mostrarCronometro`, `confirmarFinalizar`. **Agendados** (`agendadoPara`):
  ficam na faixa "Agendados" até `inicioPreparo(p)` (horário − tempo de preparo), `pedidoAguardando(p)`.
- **Pagamento**: forma com `acrescimoPct` (só se pago numa forma só) → `p.acrescimoForma`; `caixinha` (gorjeta).
- **Entrega**: `config.modoTaxa` 'bairro' ou 'distancia' (`db.faixas` por km, `taxaBase()`), `pedidoMinimoDelivery`,
  `freteGratisAcima`. Taxa digitada à mão vira `taxaManual`.
- **Clientes**: `segmentoCliente()` (Contato, Novato, Recorrente, Fiel, Em risco, Perdido; regras em config).
- **Cashback** (`cashbackAtivo/Pct/Validade/Minimo`): ganha ao finalizar (`p.cashbackGanho`, `cashbackVence`),
  usa no carrinho (`p.cashbackUsado`); `saldoCashback()` lê os pedidos em ordem e gasta o que vence antes.
- **Comanda**: `comandaPrecos`, `comandaTelefone`, `comandaEndCozinha`, `comandaFonteGrande`, `comandaVias`;
  `incentivoApps`/`incentivoTexto` imprime convite para pedir direto nos pedidos iFood/99.
- **Relatório**: compara com o período anterior do mesmo tamanho; `curvaCardapio()` (Campeão, Promissor...).
- **Financeiro**: `db.contas` (a pagar), `db.fornecedores`, `db.custosFixos` ("Lançar custos fixos" do mês),
  `resultadoDoMes()` = DRE (vendas − taxas − comissões − variáveis = margem − fixos) e ponto de equilíbrio.
  Fixo/variável vem de `tipoCusto()` (escolha da conta ou da categoria).
- **Ctrl K** (`abrirPaleta()`): vai para telas, clientes, pedidos e pratos.

### Plano para virar produto (SaaS)

- `docs/plano-implementacao.md`: APIs (WhatsApp, iFood, 99Food), banco + login (Supabase),
  NFC-e, impressão, LGPD e ordem das etapas (papelada → banco/login → WhatsApp → iFood).
- `docs/plano-custos-e-precos.md`: gastos de hoje, para abrir, para manter, e tabela de preço.
- `docs/plano-banco-e-login.md`: banco online (Supabase) + login, papéis, migração do localStorage;
  mock das telas em `docs/mock-login.html` (.png). Seção 0 = decisões do Bruno e andamento.
- `docs/estudo-brendi.md`: o que a Brendi tem, comparação com Saipos e CRM, o que copiar (grupos A/B/C).

## Como publicar (deploy)

Hoje a publicação é **manual** no Netlify:

1. Faça o commit e o push da mudança no GitHub (regra 1).
2. Entre em https://app.netlify.com, abra o projeto **diitalia-itaipuacu**.
3. Vá na aba **Deploys** e use **"Drop new files"**, arrastando a pasta com o `index.html`.
4. Abra https://diitalia-itaipuacu.netlify.app e confira se a mudança apareceu.

> Melhoria possível: conectar o Netlify ao repositório, para cada push na `main` publicar sozinho.

## Comandos Git do dia a dia

```bash
git add index.html              # escolher o que vai no commit
git commit -m "Descreve a mudança"
git push                        # enviar para o GitHub
```
