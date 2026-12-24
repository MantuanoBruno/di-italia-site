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

O instalador também é gerado pelo GitHub em cada Pull Request (aba **Actions**, em **Artifacts**).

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

## Limites desta versão

- Sem internet, o PIN só funciona para quem já o usou neste computador com internet. Os outros tocam no nome e entram só com
  as telas do dia a dia. Uma troca de PIN feita em outro aparelho só vale aqui depois de usada com internet.
- Se dois aparelhos mudarem o mesmo cliente ou pedido, vale o último que enviar. No cardápio e nos preços, vale o da nuvem.
- Dois aparelhos lançando pedidos, um deles sem internet, podem repetir o número do pedido (os dois pedidos ficam guardados).
- Se faltar espaço no disco, o aviso no topo diz que não está gravando; o que foi feito continua na tela e vai para a nuvem.
- O instalador não é assinado: o Windows mostra um aviso na primeira vez.
