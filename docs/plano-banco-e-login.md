# Plano: banco de dados online e login do CRM

> Escrito em 11/12/2026. Atualizado em 12/12/2026 com as respostas do Bruno e o que já foi feito (seção 0).
> Desenho das telas: [`mock-login.html`](mock-login.html) (abra no navegador) ou a imagem [`mock-login.png`](mock-login.png).
> Contexto: [`plano-implementacao.md`](plano-implementacao.md) (seção 5.1) e [`plano-custos-e-precos.md`](plano-custos-e-precos.md).

## 0. Decisões do Bruno e andamento (12/12/2026)

**Decisões:**
- O login já fica no **lugar definitivo**: `/crm/entrar.html` (e `/crm/nova-senha.html`). Quando o produto
  ganhar domínio próprio, só muda o domínio; as pastas continuam iguais.
- **Caixa e Atendente são papéis diferentes.** O **Caixa** lança pedidos, direciona as entregas, troca mesa
  de lugar e cuida do caixa. O **Atendente** é só do **salão**: lança na mesa e muda de mesa; não mexe com
  entrega. Para o Atendente **cancelar**, precisa da **senha do gerente**.
- **As duas formas de entrar**, escolhidas pelo dono/gerente na configuração: **PIN rápido** (computador
  da loja que fica logado) ou **login individual**. No **celular**, cada pessoa sempre tem o seu login.
- O **entregador** usa o sistema no celular dele.
- **Migração:** o CRM roda num computador só (o do caixa). Hoje o Saipos é usado em 2 computadores (caixa e
  balança/buffet do almoço) e no notebook da dona (configurar e ver lançamentos). Com o banco online,
  os três passam a usar o mesmo CRM; os dados atuais saem do computador do caixa.
- **Sem "Entrar com Google"**: só e-mail e senha cadastrados no sistema.

**Já feito (12/12):**
- Projeto `crm-restaurantes` criado no Supabase (região São Paulo), cadastro aberto **desligado**
  (só entra quem for convidado), endereços de retorno apontando para `/crm/`.
- Tabelas e regras de segurança: [`supabase/`](../supabase/) (`01-tabelas.sql`, `02-seguranca.sql`,
  `03-primeiro-restaurante.sql`). Testado: sem login, o banco **recusa** ler os dados.
- Telas `crm/entrar.html` e `crm/nova-senha.html`; o `crm/index.html` agora exige login e mostra
  nome, papel e o botão **Sair**. Publicado no Netlify.
- Di Itália criado no banco, com o Bruno como **Dono** (convite enviado por e-mail).

**Próximos passos:** etapa 3 (os dados do CRM passam a ser gravados no banco), etapa 4 (migração),
etapa 5 (equipe, convites e menus por papel), etapa 8 (PIN no balcão e tela do entregador).

## 1. Resumo em 1 minuto

- Hoje cada navegador tem **o seu próprio CRM** (os dados ficam no `localStorage`). O pedido lançado no
  computador do balcão não aparece no celular do entregador.
- Com o **banco online (Supabase)**, todos os aparelhos leem e gravam no **mesmo lugar**, ao mesmo tempo.
- Com o **login**, só entra quem tem conta, e cada pessoa vê só o que o **papel** dela permite.
- O endereço continua o mesmo: `diitalia-itaipuacu.netlify.app/crm/`. A diferença é que, sem estar logado,
  a pessoa cai primeiro na tela **"Entrar"**.
- O site do restaurante (a página inicial, na raiz) **não muda**: continua aberto para qualquer cliente.

## 2. Onde fica no site (endereços)

| Endereço | O que é | Precisa de login? |
|---|---|---|
| `/` | Site do restaurante (cardápio, fotos, contato) | Não |
| `/crm/entrar.html` | **Nova** tela de login | Não (é a porta de entrada) |
| `/crm/` | O CRM que já existe | **Sim**: sem login, manda para `entrar.html` |
| `/crm/nova-senha.html` | Criar/trocar senha (link que chega por e-mail) | Não (o link já identifica a pessoa) |

**Por que uma página separada para o login?** Fica mais fácil de entender e de testar: a tela de login é
pequena e não carrega o sistema inteiro. O `crm/index.html` ganha só uma verificação no começo:
"tem alguém logado? Se não, vá para `entrar.html`".

**No futuro (quando vender):** o produto ganha nome e domínio próprios, por exemplo
`app.nomedoproduto.com.br`. Cada restaurante entra pelo mesmo endereço; o login é que diz de qual
restaurante a pessoa é. O site do Di Itália continua separado, como um cliente qualquer.

## 3. Como vai funcionar a entrada (passo a passo)

1. A pessoa abre `/crm/`. O sistema pergunta ao Supabase: "tem sessão aberta neste aparelho?"
2. **Não tem** → vai para **Entrar** (e-mail + senha). Opção "Continuar conectado neste aparelho".
3. **Tem mais de um restaurante** (caso do Bruno, que vai dar suporte aos clientes) → tela
   **"Escolher restaurante"**. Funcionário comum pula esta tela.
4. **Opcional: "Quem está no balcão?"** O computador da loja fica conectado com a conta do restaurante, e cada
   funcionário toca no nome e digita um **PIN de 4 números**. Assim o sistema sabe quem lançou cada pedido,
   sem digitar e-mail toda hora. (O Saipos faz parecido.)
5. Entra no **painel**, com o menu filtrado pelo papel da pessoa.
6. **Esqueci minha senha**: a pessoa digita o e-mail e recebe um link para criar senha nova.
7. **Sair**: botão no cartão de perfil (embaixo do menu), que hoje mostra "Bruno · Administrador".

**Como uma pessoa ganha acesso?** Ninguém se cadastra sozinho. O dono vai em
**Configurações > Equipe e acessos**, digita o e-mail e escolhe o papel. A pessoa recebe um **convite por
e-mail** e cria a senha. Para tirar o acesso (funcionário saiu), o dono desativa com um clique.

## 4. Papéis de usuário (quem vê o quê)

| Tela / ação | Dono | Gerente | Caixa | Atendente (salão) | Cozinha | Entregador |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Quadro de pedidos e novo pedido (balcão/delivery) | ✓ | ✓ | ✓ | – | só ver | – |
| Mesas: lançar e trocar de mesa | ✓ | ✓ | ✓ | ✓ | – | – |
| Direcionar entregas (escolher entregador) | ✓ | ✓ | ✓ | – | – | – |
| Abrir e fechar caixa, sangria | ✓ | ✓ | ✓ | – | – | – |
| Cancelar, desconto alto, desfazer finalização | ✓ | ✓ | com senha do gerente | com senha do gerente | – | – |
| Clientes (ver e cadastrar) | ✓ | ✓ | ✓ | ✓ | – | – |
| Exportar clientes (CSV) | ✓ | ✓ | – | – | – | – |
| Cardápio, complementos, cupons, bairros | ✓ | ✓ | – | – | – | – |
| Faturamento, relatórios, a receber | ✓ | ✓ | – | – | – | – |
| Financeiro (contas, DRE, custos fixos) | ✓ | – | – | – | – | – |
| Equipe, acessos e Configurações | ✓ | – | – | – | – | – |
| Minhas entregas + meu acerto do dia | – | – | – | – | – | ✓ |

- O **Dono** pode tudo, inclusive convidar pessoas e mudar as regras do papel.
- A tabela acima é o **padrão**. Como o CRM é um produto para vários restaurantes, o dono poderá ligar e
  desligar permissões de cada papel (regra do projeto: nada fixo no padrão do Di Itália).
- A "senha do gerente" que já existe continua: o atendente pede ao gerente digitar o PIN dele na hora.

> **Importante (segurança):** esconder o menu não basta, porque quem entende de programação consegue abrir
> as telas "na mão". A proteção de verdade fica **no banco** (seção 5): o banco recusa entregar o
> faturamento para um entregador, mesmo que alguém tente pedir.

## 5. Como fica o banco de dados

### 5.1 Por que Supabase
Já recomendado no plano anterior. Num lugar só ele entrega: **banco** (PostgreSQL), **login** pronto
(e-mail e senha, "esqueci minha senha", convites), **tempo real** (o pedido novo aparece em todos os
aparelhos sem recarregar) e **funções no servidor** (onde depois vai morar a chave do WhatsApp).
O CRM continua **HTML/CSS/JS puro**: basta incluir a biblioteca do Supabase com uma tag `<script>`.
Não precisa de etapa de build (regra 5 do projeto).

### 5.2 Um banco para vários restaurantes ("prédio com apartamentos")
- Tabela **`empresas`**: cada restaurante cliente (Di Itália é a primeira).
- Tabela **`membros`**: liga uma pessoa (usuário do login) a uma empresa, com o **papel** e o PIN.
- Todas as outras tabelas têm a coluna **`empresa_id`**.
- Uma regra do banco chamada **RLS** (*Row Level Security*, "segurança por linha") diz:
  *"só entregue linhas cuja `empresa_id` seja de uma empresa da qual você é membro"*. É a chave do
  apartamento: o usuário do restaurante A nunca vê nada do restaurante B.

### 5.3 Como guardar os dados sem reescrever o CRM inteiro
Hoje o `app.js` trabalha com um objeto `db` que tem listas (`clientes`, `pedidos`, `caixas`...).
Proposta em **duas fases**:

- **Fase 1 (rápida e segura):** uma tabela genérica **`registros`**, com as colunas
  `empresa_id`, `tipo` (ex.: "pedidos"), `id`, `dados` (o objeto inteiro, em formato JSON) e
  `atualizado_em`. Cada cliente, pedido ou prato vira **uma linha**. Assim o código do CRM quase não muda:
  `salvar()` passa a enviar só o que mudou, e `carregar()` busca as linhas da empresa.
  As configurações (`db.config`) ficam numa linha própria.
- **Fase 2 (depois, quando crescer):** as listas mais usadas (`pedidos`, `clientes`) ganham **tabelas
  próprias** com colunas de verdade. Isso deixa os relatórios mais rápidos e é necessário para o iFood
  (o servidor precisa gravar pedidos sozinho).

**Por que não salvar o `db` inteiro numa linha só?** Porque, com dois aparelhos ao mesmo tempo, o último
a salvar **apagaria** o que o outro fez (o caixa lança um pedido e o celular do entregador sobrescreve).
Linha por registro evita isso.

### 5.4 E se a internet cair no restaurante?
- O CRM continua guardando uma **cópia no navegador** (como hoje). Se a internet cair, a tela continua
  funcionando, e o que for lançado fica numa **fila** que é enviada quando a conexão voltar.
- Um aviso no topo mostra: "Sem internet: 3 alterações esperando para enviar".
- Isso vem numa etapa própria (seção 7), porque é a parte mais delicada.

## 6. Migração dos dados que já estão no CRM

1. Antes de tudo: **Configurações > "Baixar cópia (.json)"** em cada computador que usa o CRM (backup).
2. No **primeiro login** do dono, o CRM percebe que existem dados antigos neste navegador e pergunta:
   *"Encontramos dados salvos neste computador (120 clientes, 340 pedidos). Enviar para a nuvem?"*
3. Ao confirmar, cada item vira uma linha no banco, com a `empresa_id` do Di Itália.
4. Os dados de exemplo (criados na primeira abertura) podem ser ignorados na migração.
5. Depois de conferir, o CRM marca que a migração foi feita, para não enviar duas vezes.
   O botão "Importar backup (.json)" continua existindo para casos especiais.

> Se mais de um computador tiver dados diferentes, migramos **um** (o principal) e os outros só fazem
> login. Isso é uma das perguntas do fim.

## 7. Ordem de implementação (cada etapa = commits próprios)

| # | Etapa | O que entrega |
|---|---|---|
| 0 | Bruno cria a conta e o projeto no Supabase | URL e chave pública do projeto |
| 1 | Tabelas `empresas`, `membros`, `registros` + regras RLS | O banco pronto e protegido |
| 2 | Tela `entrar.html` + "esqueci minha senha" + botão Sair | Login funcionando |
| 3 | Trocar `carregar()`/`salvar()` para usar o banco | Mesmos dados em todos os aparelhos |
| 4 | Migração dos dados atuais | Nada se perde |
| 5 | Equipe e acessos (convites, papéis, menu filtrado, RLS por papel) | Cada um vê só o seu |
| 6 | Tempo real no quadro de pedidos | Pedido novo aparece sozinho em todas as telas |
| 7 | Fila offline | Funciona mesmo com a internet caindo |
| 8 | PIN "Quem está no balcão?" e tela do entregador no celular | Opcionais |
| 9 | Testes (5 testadores, como nos outros blocos) e publicação | No ar |

Etapas 1 a 4 já resolvem o principal (login + dados compartilhados). As outras podem vir depois.

## 8. Custos

| Item | Agora (só o Di Itália) | Quando vender |
|---|---|---|
| Supabase | **Grátis** (500 MB, 50 mil usuários/mês) | **Pro US$ 25/mês (≈ R$ 140)** |
| E-mails do login (convites, "esqueci a senha") | Grátis (ex.: Resend ou Brevo, plano grátis) | Grátis até alguns milhares/mês |
| Netlify (hospedagem) | Grátis | Grátis |
| Domínio próprio | Opcional | ≈ R$ 40/ano |

Cuidados do plano grátis:
- O projeto **pausa após 7 dias sem uso**. Como o restaurante usa todo dia, não deve pausar; se pausar,
  é só reativar no painel (os dados não se perdem).
- O grátis **não tem backup automático diário**: manter o "Baixar cópia (.json)" uma vez por semana.
- O envio de e-mail que vem junto do Supabase só manda para os e-mails **da equipe do projeto**, e em pouca
  quantidade. Para convidar funcionários, precisamos ligar um serviço de e-mail (SMTP) próprio, como o
  Resend ou o Brevo, que têm plano grátis.

Fontes: [preços do Supabase](https://supabase.com/pricing),
[limites do plano grátis](https://dev.to/mahdi_benrhouma_fe1c6005/supabase-free-tier-limits-in-2026-what-you-actually-get-and-when-you-will-hit-them-4mhe),
[e-mail do login (SMTP)](https://supabase.com/docs/guides/auth/auth-smtp),
[limites de e-mail](https://supabase.com/docs/guides/auth/rate-limits).

## 9. O que depende do Bruno

1. **Criar a conta no Supabase** (supabase.com, "Start your project", pode entrar com o GitHub).
2. **Criar um projeto** chamado, por exemplo, `crm-restaurantes`, região **South America (São Paulo)**
   (fica mais rápido no Brasil). Guardar a **senha do banco** num lugar seguro (não mandar no chat).
3. Me passar a **URL do projeto** e a **chave pública** ("anon"/"publishable" key). Essas duas podem ficar
   no código sem problema, porque quem protege os dados são as regras RLS.
   **Nunca** mandar a chave `service_role`/"secret": essa é a chave mestra.
4. (Etapa 5) Criar conta no **Resend** ou **Brevo** para os e-mails de convite.
5. Responder as perguntas abaixo.

## 10. Perguntas para o Bruno decidir

1. **Endereço:** tudo bem o login ficar em `/crm/entrar.html` agora, e o domínio próprio só quando o
   produto tiver nome?
2. **Papéis:** a lista (Dono, Gerente, Caixa/Atendente, Cozinha, Entregador) está boa? Falta algum
   (ex.: Garçom, para o futuro do salão)?
3. **PIN no balcão:** quer a tela "Quem está no balcão?" (computador da loja sempre logado, cada um com
   PIN) ou prefere que cada funcionário entre com e-mail e senha?
4. **Entregador no celular:** o entregador vai usar o sistema no celular dele (ver entregas, marcar
   "Entreguei")? Ou por enquanto só o balcão marca?
5. **Migração:** quantos computadores usam o CRM hoje? Qual tem os dados "de verdade" que devem ir para
   a nuvem?
6. **Login com Google:** além de e-mail e senha, quer o botão "Entrar com Google"? (É grátis, só dá um
   pouco mais de configuração.)
7. **Começar quando?** Posso começar pelas etapas 1 a 4 assim que o projeto do Supabase estiver criado.
