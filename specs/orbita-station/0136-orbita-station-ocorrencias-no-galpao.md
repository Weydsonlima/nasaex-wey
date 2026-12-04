# 0136 — Órbita Station: ocorrências de estoque no galpão

- **Status:** implementado (2026-11-04); conferido no navegador o filtro, a cor da caixa e o painel. CA-1 (cor da etiqueta sem filtro) ainda não conferido
- **Origem:** P1 da auditoria do gêmeo digital ([docs/orbita-station-auditoria-digital-twin.md](../../docs/orbita-station-auditoria-digital-twin.md))
- **Depende de:** spec `wms-p1-ocorrencias` no repo do NERP (ocorrências, bloqueado, perdas)

## 1. Problema

O galpão 3D não mostra a mercadoria com problema. Uma avaria registrada no NERP continua igual às outras caixas, e quem olha a sala não sabe que aquele lote está bloqueado, quem achou o problema nem quanto custa.

## 2. O que já existe e é reaproveitado

- **Leitura do galpão:** `wms.getWarehouse` já manda, desde o P1 do NERP:
  - `occurrences`: tipo, origem, quantidade, endereço, custo, situação e primeiro nome de quem registrou;
  - `losses`: bloqueado agora e perdas do mês;
  - `blockedQuantity` e `availableStock` por produto.
- **Filtro com destaque:** o mesmo filtro com destaque da validade (spec 0134): o resto fica translúcido e as caixas encontradas pulsam.
- **Atualização:** a versão do galpão (spec 0135) já muda quando uma ocorrência muda.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Etiqueta:** o endereço com ocorrência aberta fica com a etiqueta na cor do tipo, no lugar da cor da validade. Cores: avaria vermelho-escuro, vencido preto, bloqueio cinza, quarentena roxo, devolução azul. As caixas não mudam de quantidade, porque o saldo físico não mudou. |
| RF-2 | **Filtros:** cada tipo com ocorrência aberta vira um filtro, com a contagem. Ligado, as caixas desses endereços pulsam na cor do tipo e o resto fica translúcido. |
| RF-3 | **Painel do endereço:** mostra cada ocorrência do lote: tipo, situação, quantidade, origem, custo, quem registrou e quando. Tem "Abrir no NERP", que leva às ocorrências do galpão. |
| RF-4 | **Indicador:** "Bloqueado: R$ X" e "Perdas no mês: R$ Y" ao lado dos indicadores do galpão. |
| RF-5 | **Só leitura:** registrar, aprovar e recuperar ficam no NERP. |

## 4. Segurança de dados

- O Station recebe o primeiro nome de quem registrou e o custo somado por ocorrência. Nada de e-mail, telefone, margem ou preço de venda.
- Quem pode ver a sala NERP vê os custos, a mesma regra da leitura do galpão.

## 5. Critérios de aceite

- [ ] **CA-1:** avaria registrada no NERP → a etiqueta do endereço fica vermelho-escura na próxima versão do galpão. (A caixa em destaque na cor da avaria foi conferida; a etiqueta sem filtro é pequena demais para conferir pela câmera.)
- [x] **CA-2:** filtro "Avaria" → só as caixas com avaria aparecem, pulsando.
- [x] **CA-3:** descarte aprovado no NERP → a ocorrência some do galpão; as perdas do mês sobem.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Implementado: `lib/nerp-occurrences.ts`, `colorByShelfId` na vista do galpão (`engine/nerp-warehouse.ts`), filtros, indicador e painel em `components/nerp-warehouse-overlay.tsx`. |
| 2026-11-04 | Spec criada junto com a implementação. A ocorrência pulsa só com o filtro ligado: pulsar sempre deixaria o galpão inteiro em modo de destaque. Sem filtro, ela aparece na cor da etiqueta. |
