---
id: 0143
titulo: Pontos por etapa da operação e meta do dia escolhida pelo gestor, com efeito de jogo no Station
dominio: orbita-station
status: aprovada
autor: Weydson (com Claude)
criada: 2026-11-05
atualizada: 2026-11-05
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: leve
---

# 0143 — Pontos por etapa e meta do dia

> Entrega A do plano "Station como caçada por pontos". As outras: B (pessoas vinculadas, spec 0144), C (pedido andando
> pelas salas, 0145) e D (alertas e aviso de vencimento, 0146). A troca de pontos por folga ou comissão ficou fora (seção 8).

## 1. Contexto

A ideia é que o Station vire uma caçada por pontos: quanto mais organizada a operação, mais pontos ganha quem participa. Cada etapa da operação feita no NERP dá pontos a quem fez. Quando a pessoa bate a meta do dia escolhida pelo gestor, o Station comemora.

## 2. O que reaproveita

- **Space Points:** `SpacePointRule`, `UserSpacePoint`, `SpacePointTransaction`, `awardPoints`, níveis, selos e ranking.
- **Canal assinado NERP → Órbita:** `verifyNerpRequest`, o mesmo dos pedidos do catálogo.
- **Mesma pessoa nos dois sistemas:** o sync de login usa o mesmo id de usuário no NERP e no Órbita.
- **Configuração da estação** (`OrbitaStation.rooms`), que já é por empresa e só quem edita a estação muda.
- **Barra de indicadores, ícones de jogo** e a **sala do LiveKit** (mensagem de emote).

Nada de cron, Inngest, tabela ou migration.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Pontos por etapa.** Cada etapa concluída no NERP dá pontos a quem fez. Valores iniciais: separação +10, conferência +10, carregamento +10, reposição +5, armazenagem +5, entrega +15, recebimento de compra +10, ocorrência registrada (avaria ou vencido) +5. As regras são `wms_step_<etapa>` e o valor é editável no Space Points. |
| RF-2 | **Uma vez por etapa.** A mesma etapa nunca pontua duas vezes, mesmo que o aviso chegue repetido. A chave é `externalRef` = `<etapa>:<id>`. |
| RF-3 | **Meta do dia por galpão, escolhida pelo gestor.** No editor da estação, a sala NERP ganha o campo "Meta de tarefas por pessoa por dia" (1 a 500; vazio = sem meta). Quando a pessoa chega na meta, entra o bônus da regra `wms_daily_goal` (+50), uma vez por dia. |
| RF-4 | **Efeito para quem fez.** Moedas subindo e o aviso "+10 pontos · Separação concluída". Ao bater a meta: confete, "Meta do dia batida! +50 de bônus" e o chip de tarefas fica dourado. |
| RF-5 | **Efeito para os colegas.** Um brilho aparece em cima do boneco de quem pontuou, enviado pela sala do LiveKit (como os emotes). |
| RF-6 | **Sem travar o NERP.** Se o Órbita estiver fora do ar, a etapa conclui do mesmo jeito; só aquele ponto não entra. |

## 4. Como funciona

1. **No NERP** (spec `wms-pontos-pelo-orbita`):
   - depois de gravar cada etapa, o NERP manda ao Órbita `{ step, refId, userId, userEmail, warehouseId, saleNumber?, occurredAt }`;
   - o aviso vai assinado, com tempo máximo de 3 s e sem nova tentativa;
   - o NERP manda o aviso quando:
     - uma tarefa é concluída;
     - uma carga é carregada ou entregue;
     - uma compra é recebida;
     - uma ocorrência é registrada.
2. **No Órbita**, a rota `POST /api/integrations/nerp/wms-step` faz, em ordem:
   1. confere a assinatura e acha a empresa;
   2. acha a pessoa pelo id e, se não achar, pelo e-mail. Ela precisa ser membro da empresa;
   3. chama `awardPoints` com a regra da etapa e o `externalRef`. Se essa etapa já pontuou, responde "já recebida" e para;
   4. se a etapa é uma tarefa, conta as tarefas do dia da pessoa naquele galpão e compara com a meta da sala NERP. Ao chegar na meta, chama `awardPoints("wms_daily_goal")` com `externalRef` = `meta:<galpão>:<dia>`.
3. **`awardPoints`:**
   - ganha o parâmetro opcional `externalRef`. Se já existe transação da pessoa com o mesmo `metadata.externalRef`, não pontua de novo;
   - passa a gravar o `orgId` na transação.
4. **No Station:**
   - a barra de indicadores relê os pontos a cada 30 s com a estação aberta;
   - quando entra ponto novo de etapa, aparecem o efeito e o aviso. Quando entra o bônus da meta, aparece o confete;
   - o navegador de quem pontuou avisa a sala do LiveKit, e os colegas veem o brilho.

## 5. Decisões

- **D-1 Meta na sala NERP, não na regra.** As regras do Space Points valem para todas as empresas (não têm `orgId`). A meta precisa ser de cada empresa, então mora na configuração da sala NERP (`taskGoalPerDay`). Assim não precisa de migration, e cada galpão pode ter a sua meta.
- **D-2 Bônus igual para todos.** O valor do bônus vem da regra global `wms_daily_goal`. Se uma empresa pedir um valor próprio, isso entra na sala junto com a meta.
- **D-3 Uma vez por etapa:** a conferência é pelo `metadata.externalRef` nas transações da pessoa, numa consulta pequena por pessoa.

## 6. Segurança de dados

- **Assinatura:** só o NERP com a chave da empresa consegue dar pontos.
- **Pessoa:** só pontua quem é membro da empresa da chave. Id ou e-mail de fora é ignorado e não revela se a pessoa existe.
- **Dados:** o aviso leva só a etapa, o id dela, o galpão, o número do pedido e o id/e-mail de quem fez. Nada de cliente, valor ou endereço.
- **Colegas:** o brilho no LiveKit mostra só que a pessoa pontuou, sem valor nem tarefa.
- **Meta:** só quem edita a estação muda a meta (permissão `orbita-station.canEdit`).

## 7. Critérios de aceite

- [ ] **CA-1:** uma separação concluída no NERP dá +10 pontos para quem fez, e o aviso aparece no Station dela.
- [ ] **CA-2:** o mesmo aviso chegando duas vezes pontua uma vez só.
- [ ] **CA-3:** quando a pessoa chega na meta da sala, entram o bônus +50 e o confete, uma vez por dia. Sala sem meta não dá bônus.
- [ ] **CA-4:** com o Órbita fora do ar, a etapa conclui no NERP normalmente.
- [ ] **CA-5:** assinatura errada ou pessoa de outra empresa → o aviso é recusado e ninguém pontua.
- [ ] **CA-6:** o colega na estação vê o brilho em cima de quem pontuou.
- [ ] **CA-7:** carregamento, entrega, recebimento e ocorrência também pontuam, cada um uma vez.

## 8. Fora desta spec

- **Troca de pontos por folga ou comissão.** É regra de RH: com CLT, um prêmio pago com frequência pode passar a contar como salário, com encargos e risco trabalhista. Por enquanto a empresa decide fora do sistema, olhando o ranking. O prêmio do ranking (`SpacePointRankingPrize`) já existe como texto. Antes de virar código, a decisão passa pelo contador ou pelo jurídico.
- **Colaborador sem login** (motorista, estoquista do Winthor): fica na spec 0144.

## 9. Dívida assumida

- **Ponto perdido com o Órbita fora:** não há nova tentativa, uma escolha para não usar Inngest. Se virar problema, entra uma fila.
- **Conferência de repetição pelo `metadata` (JSON):** funciona no volume de hoje. Com muito volume, vira uma coluna `externalRef` com índice único na transação.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-05 | Spec criada. |
| 2026-11-05 | Pontos por todas as etapas (não só tarefas). Meta escolhida pelo gestor na sala NERP (as regras são globais). `awardPoints` com `externalRef` e `orgId`. Troca de pontos fica fora. |
