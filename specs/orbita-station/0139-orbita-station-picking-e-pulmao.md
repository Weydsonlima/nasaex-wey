---
id: 0139
titulo: Mostrar picking, pulmão e reposição no galpão do Órbita Station
dominio: orbita-station
status: implementada
autor: Weydson (com Claude)
criada: 2026-11-04
atualizada: 2026-11-04
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: leve
---

# 0139 — Picking, pulmão e reposição no galpão

## 1. Contexto

O NERP passa a ter dois modos de endereçamento por galpão: variável ou misto, com picking fixo embaixo e pulmão em cima (spec `wms-p2c-picking-pulmao` no repo do NERP). O Station precisa mostrar a diferença, porque é ela que o gestor quer ver no gêmeo digital: onde está o lugar de cada produto, o que está abaixo do mínimo e a reposição acontecendo.

## 2. Objetivo

No modo misto, o galpão 3D mostra os endereços de picking com o produto fixo, os de pulmão num tom próprio, o picking abaixo do mínimo e as reposições. No variável, nada muda.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Etiqueta do endereço de picking:** faixa azul com o nome curto do produto fixo, no lugar da etiqueta comum. Picking sem produto fixo mostra "livre". |
| RF-2 | **Pulmão:** a longarina dos níveis de pulmão fica num tom mais escuro, para separar à vista "de pegar" e "de guardar". |
| RF-3 | **Painel lateral:** seção "Picking" com "abaixo do mínimo: N" (filtro que acende esses endereços) e "fora do lugar: N" (lote de outro produto no picking). |
| RF-4 | **Painel do endereço:** papel (picking ou pulmão), produto fixo, mínimo, máximo e saldo, com "Abrir no NERP" para mudar. Nada se edita no Station: produto, mínimo e máximo entram na conta e são do NERP. |
| RF-5 | **Reposição:** a fila "Reposição" aparece na seção Tarefas. Quem está com reposição em andamento aparece no endereço do QR lido, como na separação (spec 0137). |
| RF-6 | **Galpão variável:** sem seção Picking, sem tom de pulmão, tudo como hoje. |

## 4. Segurança de dados

O Station recebe só o id e o nome curto do produto fixo, o mínimo, o máximo e o papel do endereço: dados de estoque, que já recebe. Nada de preço nem de cliente.

## 5. Critérios de aceite

- [x] **CA-1:** galpão misto → endereços de picking com o nome do produto; pulmão com o tom mais escuro.
- [x] **CA-2:** picking abaixo do mínimo → contagem no painel; o filtro acende só esses.
- [x] **CA-3:** reposição em andamento com QR lido → operador no endereço, "Reposição" na fila.
- [x] **CA-4:** galpão variável → igual a hoje.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada. |
| 2026-11-04 | Implementada: faixa azul do picking acima da longarina (`engine/warehouse-signs.ts`), longarina do pulmão mais escura, seção Picking no painel e picking no painel do endereço. CA-3 testado: operador da reposição no pulmão com "QR lido às", em "Trabalhando agora". |
