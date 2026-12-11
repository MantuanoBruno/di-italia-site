# Plano 1: implementação técnica (o que construir e em que ordem)

> Escrito em 11/12/2026, com pesquisa na web nesta data. Regras das plataformas mudam: confira antes de cada etapa.
> Os valores (quanto custa cada coisa) estão no outro plano: [`plano-custos-e-precos.md`](plano-custos-e-precos.md).

## 1. Resumo em 1 minuto

- Hoje o CRM guarda tudo no navegador (`localStorage`), sem login, e só funciona num computador por vez.
- Para virar um sistema "parecido com o Saipos, mas no nosso modelo", faltam **3 peças técnicas grandes**:
  1. **Servidor + banco de dados online + login** (sem isso, nenhuma API funciona com segurança).
  2. **Integrações**: WhatsApp (oficial da Meta), iFood e 99Food.
  3. **Nota fiscal (NFC-e)** e impressão automática de comandas.
- O que mais demora **não é código**: é aprovação (Meta, iFood, 99Food) e documentação (CNPJ). Por isso essas
  coisas devem começar **já**, em paralelo com a programação.

> Por que o servidor vem antes do WhatsApp? Para mandar mensagem pela API oficial, o sistema usa uma
> **chave secreta** (token) da Meta. Se essa chave ficar no navegador, qualquer pessoa que abrir o site
> pode copiá-la e mandar mensagens em nome do restaurante. A chave precisa morar num servidor, e o
> servidor precisa saber **quem** está pedindo (login). Por isso o "passo 2" começa pelo banco + login.

## 2. API do WhatsApp (WhatsApp Business Platform / Cloud API, da Meta)

**O que resolve:** hoje o CRM abre o WhatsApp Web com a mensagem pronta e o atendente aperta Enter.
Com a API, a mensagem "Pedido confirmado" e "Saiu para entrega" sai sozinha.
A Meta cobra por mensagem (valores no plano de custos).

**Requisitos (dependem do Bruno):**
- Conta no **Meta Business** (Gerenciador de Negócios) e **verificação da empresa** (nome, endereço, CNPJ,
  site; às vezes pedem documento).
- Um número de telefone. Novidade boa: a **"coexistência"** permite usar **o mesmo número** do WhatsApp
  Business do celular também na API (o número precisa estar ativo há pelo menos 7 dias; o app precisa ser
  aberto a cada 13 dias; listas de transmissão deixam de funcionar).
- Um **cartão de crédito** cadastrado na Meta para pagar as mensagens.
- **Modelos de mensagem (templates)** aprovados pela Meta: "pedido confirmado", "saiu para entrega".
  A aprovação costuma ser rápida, mas o texto precisa ser de utilidade, não de propaganda.

**Para vender a outros restaurantes:** o Bruno vira **"Tech Provider"** da Meta. Passos: criar um app na Meta,
verificar a empresa, passar pela **revisão do app** (2 vídeos mostrando o envio e a criação de um modelo) e
pedir acesso avançado às permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
Depois, cada restaurante conecta **o próprio número** com um botão ("Embedded Signup") e **paga a Meta
direto, no cartão dele**. Assim o custo do WhatsApp **não sai do bolso do Bruno**.

Fontes: [preços Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing),
[valores em R$](https://chatmaxima.com/whatsapp-api-pricing/brazil/),
[Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers),
[coexistência](https://docs.360dialog.com/docs/resources/phone-numbers/coexistence).

## 3. API do iFood (Portal do Desenvolvedor iFood)

**O que resolve:** o pedido do iFood cai sozinho no quadro de pedidos (hoje é lançado à mão), o restaurante
confirma, despacha e cancela pelo nosso sistema.

**Como funciona:**
- Cadastro no **portal developer.ifood.com.br**. Para o app de produção é preciso **conta profissional (CNPJ)**;
  CPF não é aceito.
- O iFood dá uma **loja de teste**. Constrói-se a integração e depois passa por **homologação** (o iFood testa
  o fluxo de verdade). Módulos obrigatórios primeiro: **Order** (pedidos) e **Events** (avisos).
  Depois, opcionais: **Catalog** (cardápio), **Review** (avaliações), **Merchant** (loja aberta/fechada).
- Regras técnicas que a homologação cobra: consultar novos eventos **a cada 30 segundos** (ou receber por
  webhook), **confirmar o recebimento** de cada evento, e **aceitar o pedido em até 8 minutos**
  (se não, o iFood cancela sozinho). O fluxo de **cancelamento** é o que mais reprova.
- Para vender: o app é do tipo **"centralizado"** (uma credencial do Bruno para todos os restaurantes;
  cada restaurante autoriza a conexão no Portal do Parceiro).
- **Custo:** não encontrei taxa pública para integradores. **Prazo:** não há prazo oficial publicado;
  relatos de desenvolvedores falam em semanas e mais de uma tentativa.

**Consequência importante:** isso exige um **servidor ligado 24 h** (o navegador do balcão não pode ser
quem consulta o iFood a cada 30 s).

Fontes: [requisitos e regras](https://github.com/Alorencatto/pratio/issues/128),
[relato de homologação](https://dev.to/felipebufelli/integracao-com-o-ifood-o-bug-que-ficou-escondido-por-semanas-e-a-investigacao-que-terminou-numa-30hf),
[portal](https://developer.ifood.com.br/en-US/).

## 4. API da 99Food (via Open Delivery)

- A 99Food (e a Keeta) concluíram em nov/2025 a integração ao **Open Delivery**, um padrão aberto criado pela
  **Abrasel** com mais de 100 empresas de software. A ideia: o sistema implementa **um padrão** e recebe
  pedidos de vários apps (99Food, Keeta e outros que aderirem).
- Para o restaurante, a ativação costuma ser: ter conta ativa na 99Food, pedir a conexão ao sistema, autorizar
  a loja e ligar o código de cada produto do cardápio.
- **A confirmar:** o passo a passo para uma empresa de software nova ser credenciada (contato com a 99Food/Abrasel).
  Vale fazer isso **depois do iFood**, porque o iFood traz a maior parte dos pedidos.

Fontes: [Mobile Time](https://www.mobiletime.com.br/noticias/07/11/2025/99food-keeta-open-delivery/),
[exemplo de ativação](https://ajuda.cardapioweb.com/automacao/integracoes/99-food.md).

## 5. O que mais falta para o sistema ficar "totalmente operacional"

### 5.1 Servidor, banco de dados e login (a base de tudo)
- **Recomendação: Supabase.** Ele entrega, num só lugar: banco de dados (PostgreSQL), **login** (e-mail e senha),
  **funções no servidor** (onde ficam as chaves secretas do WhatsApp e do iFood) e **agendador** (para
  consultar o iFood a cada 30 s). O front continua em **HTML/CSS/JS puro** (regra 5 do projeto): só
  trocamos o `localStorage` por chamadas ao Supabase.
- **Multiempresa (multi-tenant):** cada tabela ganha uma coluna `empresa_id`. Uma regra do banco (chamada
  *Row Level Security*) garante que o usuário do restaurante A **nunca** vê os dados do restaurante B.
  Pense em um prédio: um único banco, mas cada restaurante só tem a chave do próprio apartamento.
- **Perfis de acesso:** dono, gerente, caixa, entregador (cada um vê só o que precisa).
- **Preço:** plano grátis (500 MB, pausa após 1 semana **sem uso**) serve para testes e até para o Di Itália
  sozinho; para vender, plano **Pro US$ 25/mês (≈ R$ 140)**. [Fonte](https://supabase.com/pricing).
- **Migração:** um botão "importar backup (.json)" leva os dados atuais do CRM para o banco.

### 5.2 Hospedagem e domínio
- O front continua no **Netlify (grátis)**. Melhoria: conectar o Netlify ao GitHub (cada push publica sozinho).
- **Domínio próprio do produto** (ex.: `nomedoproduto.com.br`): ≈ R$ 40/ano. O produto precisa de um
  **nome e marca próprios**, separados do Di Itália.

### 5.3 Nota fiscal (NFC-e, o "cupom fiscal eletrônico")
- Usar uma **API de emissão** (ex.: Focus NFe) em vez de falar direto com a SEFAZ, que é complexo e muda com a
  **reforma tributária** (novos campos de IBS/CBS a partir de 2026/2027; a API cuida disso).
- **Preços Focus NFe:** plano para 1 CNPJ "Retail" **R$ 62,90/mês** (500 NFC-e, R$ 0,055 cada extra);
  para vários restaurantes, "Start" **R$ 119,90/mês** (3 CNPJs, R$ 39,90 por CNPJ extra, R$ 0,11 por nota
  acima de 100 por CNPJ). [Fonte](https://focusnfe.com.br/precos/).
- **Cada restaurante precisa** (depende dele e do contador): inscrição estadual, **certificado digital A1**
  (R$ 165 a R$ 280/ano, [fonte](https://rolmyjuncontabilidade.com.br/certificado-digital/certificado-digital-preco/)),
  **CSC** gerado no site da SEFAZ-RJ e as regras de imposto dos produtos definidas pelo contador.
- Sugestão comercial: vender a nota fiscal como **módulo opcional** (cobrado à parte), porque o custo varia
  com o número de notas de cada restaurante.

### 5.4 Impressão automática de comandas
- **Opção barata (recomendada para começar):** abrir o Chrome do balcão com a opção `--kiosk-printing`.
  Assim a comanda imprime direto, **sem a janela de "Imprimir"**. Custo zero.
- Opção futura: um pequeno programa instalado no computador do balcão que recebe os pedidos e imprime
  (necessário se o pedido do iFood precisar imprimir mesmo com a tela fechada).

### 5.5 Cobrança da assinatura (o Bruno recebendo dos restaurantes)
- **Asaas:** sem mensalidade; Pix ou boleto **R$ 1,59** por cobrança (R$ 0,79 nos 3 primeiros meses);
  cartão recorrente **2,99% + R$ 0,49**. Emite cobrança automática todo mês e pode bloquear o acesso
  de quem não pagou. [Fonte](https://www.asaas.com/precos-e-taxas). Alternativa: Mercado Pago Assinaturas.

### 5.6 LGPD e contratos
- O sistema guarda dados pessoais (nome, telefone, endereço dos clientes). Na LGPD, o **restaurante é o
  "controlador"** e o Bruno é o **"operador"**. Precisa de:
  - **Termos de uso** e **Política de privacidade** do produto.
  - **Contrato com cada restaurante** dizendo o que o Bruno faz com os dados (só operar o sistema).
  - Segurança: login com senha, acesso por perfil, **backup diário** (o Supabase Pro já faz).
  - **Guardar registros de acesso por 6 meses** (Marco Civil da Internet, art. 15).
  - Canal para o titular pedir para ver ou apagar seus dados.
- Vale uma consulta com advogado para os modelos de contrato (custo único, estimativa R$ 500 a R$ 1.500).

### 5.7 Outras peças de um produto "de verdade"
- Tela de **cadastro de novo restaurante** (onboarding) e período de teste grátis.
- **Painel do Bruno** (quem são os clientes, quem pagou, quem está bloqueado).
- **Suporte**: um WhatsApp de suporte e um manual simples.
- **Monitoramento de erros** (saber quando algo quebrou antes do cliente reclamar).
- Futuro: garçons/mesas, cardápio digital próprio (pedido online sem taxa de app).

### 5.8 Achados da 2ª pesquisa no Saipos (11/12/2026)
Relatório completo: [Saipos x CRM: o que falta e o que melhorar](https://claude.ai/artifact/SvSg5hQuza1qhq5GbBnB8X).
O que dá para fazer **já, sem servidor**, em ordem:
1. **Caixa do dia** (abertura, sangria, reforço, fechamento conferido por forma de pagamento): no Saipos,
   todos os fechamentos de 01 a 10/12 tiveram diferença.
2. **Complementos, pizza grande meio a meio e combos** (os pedidos reais usam muito; rever a decisão do plano 1).
3. **Canal Brendi** (9 de 26 pedidos de entrega em 10–11/12) e formas "Pago online" e "Maquininha com entregador".
4. **Motivos de cancelamento prontos e PIN do gerente** para cancelar e dar desconto.
5. **Contas a pagar e fornecedores**.
6. **Relatórios**: tempo por etapa (mín./méd./máx.), vendas por período com canal e turno, itens vendidos.
Para a fase online, somar à lista de integrações a **Brendi** (perguntar se tem API ou Open Delivery).

## 6. O que depende do Bruno (não dá para fazer por código)

| O quê | Para quê | Quanto demora / custa |
|---|---|---|
| **CNPJ da empresa de software** (provavelmente ME no Simples Nacional; MEI não permite essa atividade, confirme com contador) | Vender o produto, Meta Tech Provider, iFood produção | Dias a semanas; contador mensal |
| **Contador** | Abrir CNPJ, impostos, regras da NFC-e | Estimativa R$ 200 a R$ 400/mês |
| **Conta Meta Business + verificação** | WhatsApp API | Dias (às vezes pede documento) |
| **Cartão de crédito na Meta** | Pagar mensagens | — |
| **Conta no portal iFood Developer (CNPJ)** | Integração iFood | Homologação: semanas |
| **Contato com 99Food / Open Delivery** | Integração 99Food | A confirmar |
| **Nome e domínio do produto** | Marca para anunciar | ≈ R$ 40/ano |
| **Conta Supabase e conta Asaas** | Banco e cobrança | Minutos |
| **Do Di Itália:** inscrição estadual, certificado A1, CSC da SEFAZ | NFC-e | R$ 165 a R$ 280/ano |

> Dica: para testar o WhatsApp e o iFood **no próprio Di Itália**, dá para usar o **CNPJ do restaurante**
> enquanto o CNPJ da empresa de software não sai. Para **vender** a outros, use o CNPJ novo.

## 7. Ordem das etapas (cada etapa = commits no GitHub)

| Etapa | O que é | Depende de | Tempo estimado de programação |
|---|---|---|---|
| **0. Papelada (em paralelo, começa já)** | CNPJ, contador, Meta Business, cadastro iFood Developer | Bruno | — |
| **1. Banco + login** | Supabase, tabelas com `empresa_id`, login, importar backup do CRM | Conta Supabase | 2 a 3 semanas |
| **2. WhatsApp automático** | Função no servidor + modelos "confirmado" e "saiu para entrega" | Etapa 1 + Meta verificada | 1 semana |
| **3. Impressão automática** | Chrome em modo quiosque no balcão | — | 1 dia |
| **4. iFood** | Receber, confirmar, despachar, cancelar; homologação | Etapa 1 + conta iFood | 3 a 5 semanas + homologação |
| **5. NFC-e** | Emissão ao finalizar o pedido | Etapa 1 + contador + certificado | 2 semanas |
| **6. Produto vendável** | Cadastro de restaurante, assinatura Asaas, termos/LGPD, painel do Bruno | CNPJ novo | 3 semanas |
| **7. 99Food / Open Delivery** | Receber pedidos da 99Food (e Keeta) | Credenciamento | 3 semanas |
| **8. Piloto** | 1 a 3 restaurantes conhecidos usando de graça por 1 mês | Etapas 1 a 6 | — |

> Os tempos são **estimativas** para um ritmo de estudo e trabalho com o Claude, não promessas.

## 8. Próximo passo sugerido

1. Bruno: começar a **papelada da etapa 0** (contador/CNPJ, Meta Business, cadastro no iFood Developer).
2. Claude + Bruno: começar a **etapa 1** (Supabase e login), que destrava o WhatsApp automático.
