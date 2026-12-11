# Plano 2: valores e gastos para colocar no ar e vender

> Escrito em 11/12/2026. Preços pesquisados na web nesta data: confira de novo antes de contratar.
> Valores em dólar convertidos a **US$ 1 ≈ R$ 5,50** (aproximado).
> Onde está escrito **"estimativa"**, o número não veio de uma tabela oficial.
> O que construir e em que ordem está no outro plano: [`plano-implementacao.md`](plano-implementacao.md).

## 1. Resumo em 1 minuto

| Situação | Quanto custa |
|---|---|
| **Hoje** (site + CRM) | **R$ 0/mês** em serviços + o seu plano do Claude |
| **Abrir a empresa e começar** (uma vez) | **≈ R$ 700 a R$ 3.300** |
| **Manter o produto no ar** (por mês, com contador) | **≈ R$ 350 a R$ 550** (+ R$ 120 com nota fiscal) |
| **Di Itália usando o sistema novo** (por mês) | **≈ R$ 0 a R$ 156** (Saipos: R$ 240,79) |
| **Preço sugerido de venda** | R$ 99 a R$ 149/mês (+ R$ 59 nota fiscal) |
| **Ponto de equilíbrio** | **4 clientes** a R$ 149 |

## 2. Tabelas de custos

### 2.1 O que se gasta HOJE (site + CRM)

| Item | Custo mensal | Observação |
|---|---|---|
| Hospedagem Netlify (site + CRM) | R$ 0 | Plano grátis |
| GitHub (repositório) | R$ 0 | Plano grátis |
| Domínio | R$ 0 | Usa `diitalia-itaipuacu.netlify.app` |
| WhatsApp (abre o WhatsApp Web) | R$ 0 | Atendente aperta Enter |
| Assinatura do Claude | **preencha: R$ ___** | Valor do seu plano |
| **Total em serviços hoje** | **R$ 0 + seu plano do Claude** | |

### 2.2 Custos para criar o produto (pagos uma vez)

| Item | Valor | Observação |
|---|---|---|
| Abertura de CNPJ (ME) | Estimativa R$ 0 a R$ 1.000 | Muitos contadores abrem grátis se você fechar o mensal |
| Domínio `.com.br` (1º ano) | ≈ R$ 40 | |
| Advogado: termos de uso, privacidade, contrato | Estimativa R$ 500 a R$ 1.500 | Pode começar com modelos e revisar depois |
| Certificado A1 do próprio CNPJ (se precisar emitir nota da assinatura) | R$ 165 a R$ 280 | Contador confirma |
| Logo / identidade visual do produto | R$ 0 a R$ 500 | Opcional no começo |
| **Total para começar** | **≈ R$ 700 a R$ 3.300** | |

### 2.3 Custos fixos mensais do produto (pagos pelo Bruno, valem para todos os clientes)

| Item | Mensal | Observação |
|---|---|---|
| Supabase Pro (banco, login, servidor) | ≈ R$ 140 | US$ 25 |
| Netlify | R$ 0 | Grátis até um bom volume de acessos |
| Domínio | ≈ R$ 4 | R$ 40 ÷ 12 |
| Contador | Estimativa R$ 200 a R$ 400 | |
| Emissor NFC-e (Focus "Start", até 3 restaurantes) | R$ 119,90 | Só quando vender o módulo fiscal |
| Assinatura do Claude | R$ ___ (seu plano) | Ferramenta de desenvolvimento |
| **Total (sem o Claude)** | **≈ R$ 344 a R$ 544** | ≈ R$ 464 a R$ 664 com o módulo fiscal |

### 2.4 Custos variáveis (por restaurante cliente, por mês)

| Item | Por restaurante | Quem paga |
|---|---|---|
| Mensagens WhatsApp | R$ 0 a ≈ R$ 70 | **O restaurante paga direto à Meta** |
| Cobrança da assinatura (Asaas, Pix/boleto) | R$ 1,59 | Bruno |
| CNPJ extra no emissor de NFC-e (a partir do 4º) | R$ 39,90 + notas extras | Bruno (repassar no preço do módulo fiscal) |
| Imposto sobre a venda (Simples Nacional) | Estimativa 6% a 15,5% do preço | Bruno; o contador define a faixa |
| Certificado A1 do restaurante | R$ 165 a R$ 280/ano | **O restaurante** |
| Tempo de suporte | Estimativa 1 a 2 h/mês | Bruno |

### 2.5 Custo do próprio Di Itália usando o sistema novo

| Item | Mensal |
|---|---|
| Supabase (plano grátis basta para 1 restaurante usando todo dia) | R$ 0 |
| WhatsApp API | R$ 0 a R$ 70 |
| NFC-e (Focus "Retail", 1 CNPJ) | R$ 62,90 (se emitir pelo sistema) |
| Certificado A1 | ≈ R$ 14 a R$ 23 (R$ 165 a R$ 280 ÷ 12) |
| **Total** | **≈ R$ 0 a R$ 156/mês**, contra **R$ 240,79/mês** do Saipos no plano mensal |

## 3. Preço das mensagens do WhatsApp (Brasil, desde 01/10/2026)

Cobrança por mensagem entregue. Cada restaurante cliente paga a Meta **direto, no cartão dele**.

| Tipo de mensagem | Preço por mensagem | Quando é grátis |
|---|---|---|
| Utilidade (ex.: "seu pedido saiu") | R$ 0,035 | Grátis se o cliente falou com você nas últimas 24 h |
| Marketing (promoções) | R$ 0,3217 | Nunca |
| Autenticação (códigos) | R$ 0,035 | — |
| Atendimento (resposta livre) | R$ 0,035 | 1.000 grátis por número por mês |

**Exemplo Di Itália:** 1.000 pedidos/mês × 2 mensagens = 2.000 mensagens × R$ 0,035 = **até R$ 70/mês**.
Se o cliente pediu pelo WhatsApp (janela de 24 h aberta), essas mensagens saem **de graça**.
Pedidos do iFood não entram aqui: o iFood não passa o telefone real do cliente.

Fontes: [preços Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing),
[valores em R$](https://chatmaxima.com/whatsapp-api-pricing/brazil/).

## 4. Montando a tabela de preço

**Concorrentes (preço mensal, pesquisa 2026):** Saipos R$ 240,79; Consumer R$ 99,90 a R$ 359,90
(tem plano grátis até 200 pedidos); Anota AI R$ 99,99 (até 150 pedidos); Goomer a partir de R$ 99,90.
[Fonte](https://hackceleration.com/pt/labs/melhor/pdv-para-restaurante).

**Fórmula simples:**

```
preço mínimo por restaurante = (custos fixos ÷ nº de clientes) + custos variáveis por cliente
preço de venda              = preço mínimo ÷ (1 − imposto − margem desejada)
```

**Exemplo com 10 restaurantes, sem módulo fiscal, preço R$ 149/mês:**

| Linha | Valor |
|---|---|
| Receita (10 × R$ 149) | R$ 1.490 |
| Imposto (estimativa 6%) | − R$ 89 |
| Asaas (10 × R$ 1,59) | − R$ 16 |
| Custos fixos (Supabase + domínio + contador R$ 300) | − R$ 444 |
| **Sobra (antes do seu plano do Claude e do seu tempo)** | **≈ R$ 941/mês** |

Ponto de equilíbrio: R$ 444 ÷ (R$ 149 − 6% − R$ 1,59) ≈ **3,2 → a partir de 4 clientes** o produto se paga.

**Sugestão de planos (para discutir):**

| Plano | Preço sugerido | O que inclui |
|---|---|---|
| Essencial | R$ 99/mês | Pedidos balcão/delivery, entregadores, clientes, caixa, WhatsApp automático |
| Completo | R$ 149/mês | Essencial + iFood + 99Food + estoque + equipe + relatórios |
| Módulo fiscal | + R$ 59/mês | NFC-e (até 500 notas; acima disso, cobrança por nota) |

Como o Saipos cobra R$ 240,79, dá para anunciar "o mesmo do dia a dia por menos" e ainda ter margem.

## 5. Próximo passo sugerido

1. Preencher o valor do seu plano do Claude na tabela 2.1.
2. Pedir orçamento a 1 ou 2 contadores (abertura de CNPJ + mensalidade) e trocar as estimativas pelos valores reais.
3. Escolher o nome do produto e registrar o domínio.
