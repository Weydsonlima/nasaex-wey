---
id: 0145
titulo: Pedido andando pelas áreas do galpão e pelas salas do Station, pelo que acontece no NERP ou no ERP
dominio: orbita-station
status: em revisão
autor: Weydson (com Claude)
criada: 2026-11-05
atualizada: 2026-11-05
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: completa
---

# 0145 — Pedidos pelas áreas

> Entrega C do plano "Station como caçada por pontos". Par no NERP: `specs/wms-pedidos-do-erp.md` (Winthor) e, para o
> WMS do próprio NERP, a leitura das vendas com tarefas (mesma forma de cartão).

## 1. Contexto

O galpão agora nasce com as áreas Recebimento, Separação, Expedição, Avarias e Vencidos (spec `wms-areas-padrao` do NERP). Elas só fazem sentido se mostrarem o que está acontecendo: que pedido está sendo separado, quem está separando e o que já está pronto para sair.

## 2. O que muda no Station

- **Na área:** cada pedido da etapa aparece como uma pilha de caixas com a etiqueta do número. Se o ERP ou o NERP disser a vaga, a pilha fica nela.
- **Cartão do pedido** (clique na pilha), com:
  - cliente e vendedor;
  - separador e conferente;
  - itens com quantidade;
  - endereços atuais (um pedido pode ocupar várias vagas);
  - prazo de entrega e peso para cubagem;
  - motorista e caminhão.
- **Contadores na aba Galpão:** "Em separação 12 · Aguardando conferência 4 · Prontos para sair 3", que filtram as pilhas.
- **Fora do galpão:** as salas de negócio (Atendimento, Vendas, Financeiro, Fiscal) mostram a fila de pedidos da etapa delas. Isso vale só para pedido do NERP, que tem essas etapas registradas. Fica para a segunda fase desta spec.

## 3. Origem dos dados

| Galpão | De onde vem o pedido |
| --- | --- |
| WMS do NERP | `Sale` (CONFIRMED / PROCESSING) com as tarefas de separação e conferência e a carga |
| Espelho do ERP (Carvalho) | Leitura só de leitura do Winthor/SWMS, pelo mapeamento (spec do NERP) |

## 4. Segurança de dados

- Nome completo do cliente só para quem tem o app de vendas. Os outros veem o primeiro nome e o número do pedido.
- Nada de telefone, documento ou endereço do cliente no Station.
- O Oracle continua só de leitura.

## 5. Critérios de aceite

- [ ] **CA-1:** pedido em separação aparece na área Separação, com o cartão completo.
- [ ] **CA-2:** pedido muda de área quando muda de etapa (leitura a cada 60 s com alguém na sala).
- [ ] **CA-3:** quem não tem o app de vendas vê só o primeiro nome do cliente.
- [ ] **CA-4:** se o NERP ou o ERP cai, as pilhas da última leitura ficam na tela, marcadas como desatualizadas.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-05 | Spec criada. |
