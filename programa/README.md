# Programa do caixa

O sistema do restaurante (nome temporário: *Sistema de gestão de restaurante com PDV e CRM integrado*) como programa de computador. Ele abre e funciona sem internet.

As telas são as mesmas da pasta [`crm/`](../crm/). Esta pasta só tem o que transforma o CRM em programa.

| Arquivo | O que faz |
|---|---|
| `src/principal.ts` | Abre a janela e decide o que a página pode fazer no computador |
| `src/arquivos.ts` | Entrega as telas do CRM, guardadas no próprio computador (`app://crm/`) |
| `src/precarga.ts` e `src/ponte.ts` | A ponte entre a página e o computador: a página só consegue pedir o que está ali |
| `src/banco.ts` | O banco de dados deste computador (SQLite, um arquivo só) |
| `src/copias.ts` | Cópias de segurança automáticas e a volta para uma cópia |
| `src/impressao.ts` | Imprime direto na impressora de cada setor |
| `src/pin.ts` | Confere o PIN sem internet |
| `src/atualizacao.ts` | Procura, baixa e instala a versão nova |
| `testes/` | Abrem o programa de verdade, com um Supabase de mentira, e desligam a internet |
| `icone/` | Ícone do programa |

## Comandos

Precisa do [Node.js](https://nodejs.org) 24 ou mais novo. Rode dentro desta pasta:

```bash
npm install          # baixa as ferramentas (só na primeira vez)
npm run abrir        # abre o programa
npm run testar       # roda os testes automáticos
npm run instalador   # gera o instalador do Windows na pasta instalador/
```

As ferramentas de desenvolvedor só aparecem no programa instalado se ele for aberto com `--suporte`.

## Como sai uma versão nova

O programa instalado procura a versão nova ao abrir e a cada 3 horas, na página
[Releases](https://github.com/MantuanoBruno/di-italia-site/releases). Ele baixa sem atrapalhar e só troca quando a pessoa
clica em "Versão nova pronta" ou aceita a pergunta ao fechar. Antes de trocar, faz uma cópia de segurança dos dados.

1. Mude o número em `version`, no `package.json` (ex.: 0.3.0 → 0.3.1), e rode `npm install` para atualizar o `package-lock.json`.
2. No Pull Request, o GitHub testa tudo num Windows, inclusive uma atualização de verdade. Se passar, publica como versão de
   **teste** (Pre-release). Só recebem os programas com "Receber também as versões de teste" ligado em **Este computador**. Enquanto a versão
   começa com 0, isso já vem ligado.
3. Quando o Pull Request entra na `main`, a mesma versão vira a **oficial**. Se o código mudou depois do teste, é preciso um número novo.

A página Releases é pública, como o repositório.

## Como funciona sem internet

1. Na primeira vez, a pessoa entra com internet. O login, o papel e os dados ficam guardados no computador.
2. Sem internet, o sistema abre com o que está guardado. O aviso no topo mostra quantas alterações esperam envio.
3. Quando a internet volta, o que falta é enviado, e o acesso da pessoa é conferido de novo.

## Onde ficam os dados

No Windows, em `%APPDATA%\sistema-restaurante`:

- `dados/sistema.db`: o banco. Cada cliente, prato ou pedido é uma linha. Quando a tela diz que salvou, já está no disco.
- `copias/`: as cópias de segurança. O programa faz uma ao abrir, a cada hora com movimento e ao fechar o caixa. Ficam as
  12 mais novas e a última de cada um dos últimos 30 dias. Em **Este computador** dá para escolher uma segunda pasta.

Se o arquivo de dados estragar, o programa volta sozinho para a última cópia boa e compara com a nuvem antes de enviar.
Desinstalar o programa não apaga essa pasta. Os arquivos têm dados pessoais dos clientes: cuidado com quem tem acesso a eles.

## Impressão

Em **Este computador**, escolha a impressora principal e, se quiser, uma para cada setor. Servem as impressoras instaladas no
Windows, de qualquer marca, com papel de 58 ou 80 mm. Sem impressora escolhida, abre a janela de impressão, como no navegador.
"Impresso" quer dizer que o Windows aceitou o papel: com a impressora desligada, ele espera na fila do Windows.

## Celulares dos garçons

Em **Este computador > Celulares dos garçons**: ligar, mostrar o QR Code, autorizar e tirar o acesso. O Windows pergunta uma vez se
pode liberar a rede: responda **Sim**. Como funciona por dentro: `docs/rede-e-garcom.md`.

## Limites desta versão

- iFood, 99Food e Brendi ainda não entram sozinhos: a integração com cada um ainda não existe.
- Sem internet, o PIN só funciona para quem já o usou neste computador com internet. Os outros tocam no nome e entram só com
  as telas do dia a dia. Uma troca de PIN feita em outro aparelho só vale aqui depois de usada com internet.
- Se dois aparelhos mudarem o mesmo cliente ou pedido, vale o último que enviar. No cardápio e nos preços, vale o da nuvem.
- O garçom no celular depende deste computador ligado, com o sistema aberto (ver `docs/rede-e-garcom.md`).
- Se faltar espaço no disco, o aviso no topo diz que não está gravando; o que foi feito continua na tela e vai para a nuvem.
- O instalador não é assinado: o Windows mostra um aviso na primeira vez.
