---
id: 0146
titulo: Galpão sai do Órbita Station e vai para o Station do NERP
dominio: orbita-station
status: em revisão
autor: Weydson (com Claude)
criada: 2026-11-07
atualizada: 2026-11-07
peso: completa
---

# 0146 — O galpão vai para o NERP

> Par no NERP: `specs/station.md` (base do Station do NERP) e `specs/station-galpao.md` (o galpão).

## 1. Contexto

A sala do galpão (tipo `nerp`) lê o WMS do NERP pela ponte (`adapters/ponte-nerp.ts`):
- pergunta a versão a cada 30 s e lê tudo a cada 10 min;
- cada mudança mexe em dois repositórios.

Decisão de 06/11/2026: o NERP ganha o seu próprio Station para o que é produto (WMS, estoque, logística). O Órbita Station fica com clientes e equipe e com a sala de Produção, cujo dado é o workspace.

## 2. O que muda no Órbita

**Fase 1, junto com o Station do NERP**
- **Portal para o NERP.** A sala `nerp` mostra "Ir para o galpão", que abre o NERP já logado em `/station`, usando o login entre os apps com `returnTo` (aceito pelo NERP só como caminho interno).
- **Pontos:** a rota `/api/integrations/nerp/wms-step` passa a aceitar `taskGoalPerDay` no aviso. Quando vier, `award-warehouse-step.ts` usa esse valor e não procura a sala. A resposta inclui os pontos ganhos, para o NERP tocar o efeito.
- **Ranking do mês para o NERP:** rota assinada só de leitura, `/api/integrations/nerp/space-point-ranking`, verificada com `verifyNerpRequest`. Devolve só membros da empresa da chave: primeiro nome, pontos e posição.

**Fase 2, depois da aprovação visual do Station do NERP**
- **Remover o galpão do Órbita**, porque código substituído é apagado:
  - **Motor:** `engine/nerp-warehouse.ts`, `pallet-rack-parts.ts`, `warehouse-signs.ts`, `warehouse-crew.ts`, `task-operators.ts`, `dock-trucks.ts`, `real-truck.ts`, `truck-cabs.ts`, `address-label-texture.ts`, `area-editor.ts`.
  - **Telas:** `components/nerp-warehouse-overlay.tsx`, `nerp-plan-editor.tsx`, `nerp-dock-panel.tsx`, `station-editor-nerp.tsx`, `station-points-burst.tsx` (se só o galpão usar).
  - **Libs:** `lib/nerp-*`, `warehouse-efficiency`, `code128`, `plan-rect`, `truck-dimensions`.
  - **Domínio e integração:** `domain/galpao-v1.ts`, `ports/fonte-do-galpao.ts`, `adapters/ponte-nerp.ts`, `server/fonte-do-galpao.ts`.
  - **API:** procedures `orbitaStation.nerp.*` e os hooks delas.
  - **Trechos NERP** do `station-engine.ts`, da `orbita-station-view.tsx`, do `station-settings.ts` (`nerpWarehouseId`, `taskGoalPerDay`, docas) e do `station-layout.ts`.
- **A sala `nerp` continua existindo como porta.** Ela fica sem o 3D do galpão, para as estações que já a têm não quebrarem.
- **Ficam no Órbita:** o resto do Station, a Produção, a rota `wms-step`, as regras de pontos do galpão (`WMS_POINT_RULES`) e o efeito de pontos do resto da estação.

## 3. Segurança de dados

- O ranking para o NERP só devolve gente da empresa da chave, sem e-mail nem foto.
- O `returnTo` do portal só monta caminhos internos do NERP.

## 4. Critérios de aceite

- [ ] **CA-1:** "Ir para o galpão" abre o `/station` do NERP logado.
- [ ] **CA-2:** um aviso com `taskGoalPerDay` dá o bônus pela meta recebida, sem sala do galpão no Órbita.
- [ ] **CA-3:** o ranking pedido com a chave da empresa A não traz ninguém da empresa B.
- [ ] **CA-4:** depois da fase 2, a estação com uma sala `nerp` gravada abre sem erro e mostra a porta.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-07 | Spec criada. |
| 2026-11-07 | Pontos da fase 1 feitos. O `wms-step` aceita `taskGoalPerDay`; sem o campo, vale a meta da sala NERP daqui. A rota de ranking foi feita como `/api/integrations/nerp/station-points` e devolve o resumo só da própria pessoa: nível, pontos, posição no mês, atividades de hoje e meta batida. Não devolve a lista de outros membros. O portal com `returnTo` ainda falta. |
