# Programa do caixa

O sistema do restaurante (nome temporário: *Sistema de gestão de restaurante com PDV e CRM integrado*) como programa de computador. Ele abre e funciona sem internet.

As telas são as mesmas da pasta [`crm/`](../crm/). Esta pasta só tem o que transforma o CRM em programa.

| Arquivo | O que faz |
|---|---|
| `src/principal.ts` | Abre a janela e decide o que a página pode fazer no computador |
| `src/arquivos.ts` | Entrega as telas do CRM, guardadas no próprio computador (`app://crm/`) |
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

O instalador também é gerado pelo GitHub em cada Pull Request (aba **Actions**, em **Artifacts**).

## Como funciona sem internet

1. Na primeira vez, a pessoa entra com internet. O login, o papel e os dados ficam guardados no computador.
2. Sem internet, o sistema abre com o que está guardado. O aviso no topo mostra quantas alterações esperam envio.
3. Quando a internet volta, o que falta é enviado, e o acesso da pessoa é conferido de novo.

## Limites desta versão

- Os dados ainda ficam no armazenamento do navegador embutido, que tem tamanho limitado. O SQLite entra na próxima parte.
- O PIN do modo balcão ainda é conferido pela internet. Sem ela, a pessoa toca no nome e entra só com as telas do
  dia a dia; as de dono e gerente esperam a internet voltar.
- Numa queda de energia, pode se perder o último segundo de trabalho.
- Se dois computadores mudarem o mesmo cliente ou pedido, vale o último que enviar.
- O instalador não é assinado: o Windows mostra um aviso na primeira vez.
