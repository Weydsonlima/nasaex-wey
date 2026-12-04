---
id: 0130
titulo: Órbita Station 3D — atendentes no balcão do NasaChat e o cliente que cada um atende
dominio: orbita-station
status: em-implementacao
autor: Weydson (com Claude)
criada: 2026-10-31
atualizada: 2026-10-31
branch: feature/W-orbita-station-atendentes-balcao-20261031 (a partir de claude/focused-hamilton-2dc35f, PR #482)
pr: —
peso: leve
---

# 0130 — Atendentes no balcão do NasaChat e o cliente que cada um atende

## 1. Contexto

O balcão do NasaChat tem cadeiras vazias. O protótipo v33 punha atendentes inventados nos postos, e a spec 0121 deixou "pessoas sentadas nos postos" para o polimento, que não fez. O dono do produto pediu que a estação mostre o atendimento real: se o Weydson está atendendo a Maria, a estação mostra exatamente isso.

O que já existe e é reaproveitado (S4, S5):

- **Quem atende no chat:** o Rodízio do funil (`TrackingConsultant` ativo). É a mesma lista que distribui os leads, e o protótipo já apontava para ela.
- **Quem atende quem:** `claimLeadForAttendant` (`src/app/router/message/utils.ts`) grava `Lead.responsibleId` e `Lead.lastHumanReplyAt` quando a pessoa responde pela plataforma. `lastHumanReplyAt` nunca é gravado por IA, fluxo ou campanha (spec 0113).
- **Leitura e escopo:** `orbitaStation.getRoomIndicators` (spec 0121), já lido a cada 30 s, com o escopo dos funis em que a pessoa participa e a permissão **Ver** do chat.
- **Fila 3D, portal e personagens:** o motor da estação (spec 0121, RF-10).

Sem tabela, coluna, migration, env var ou função do Inngest.

## 2. Objetivo

Cada atendente aparece sentado no posto dele no balcão do NasaChat, e o cliente que ele atende agora fica de pé no guichê em frente.

### Não-objetivos

- Estado "online/ausente" do atendente fora da estação.
- Ler a conversa dentro da estação (o painel do lead só leva ao chat, como na 0121).
- Clicar no chão para andar.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | **Atendentes do balcão:** os consultores ativos do Rodízio dos funis em que a pessoa participa, mais quem estiver atendendo agora nesses funis sem estar no Rodízio. Cada pessoa aparece uma vez. |
| RF-2 | **Atendendo agora:** o lead tem responsável, esse lead teve resposta humana nos últimos **30 minutos**, tem conversa e não está arquivado, apagado nem finalizado (`statusFlow = FINISHED`). |
| RF-3 | Cada atendente ocupa um posto, na ordem: quem está atendendo primeiro, depois por nome. Atendentes além dos postos não aparecem; o balcão mostra "+N atendentes". |
| RF-4 | O atendente aparece sentado, com o visual salvo dele na estação (ou o padrão) e o primeiro nome por cima. |
| RF-5 | O lead atendido fica de pé no guichê do posto do atendente, com o rótulo "com <primeiro nome>". Clicar abre o painel do lead, com o atendente e o botão "Abrir conversa". |
| RF-6 | O lead atendido sai da fila de espera: um lead nunca aparece nas cadeiras e no guichê ao mesmo tempo. Quem passa da fila para o guichê anda até lá. Quem deixa de ser atendido sai pelo portal (ou volta para a fila, se continuar esperando). |
| RF-7 | Atendendo mais de um lead: o de resposta mais recente fica no guichê; os outros viram "+N" no rótulo. |
| RF-8 | Quem está com a estação aberta (o próprio usuário ou um colega ao vivo) não aparece sentado: aparece andando, como hoje. O lead dele continua no guichê. |

### Não-funcionais

- **RNF-1 (segurança):** a lista só sai do servidor com **Ver** no app `chat`, no escopo dos funis em que a pessoa participa (mesma regra da fila, 0121 RNF-1). Nome do lead sai abreviado ("Maria S.") e nome que é só telefone vira "Cliente"; telefone não sai do servidor.
- **RNF-2 (volume):** duas consultas a mais por leitura, com `take` fixo (50 leads atendidos, 30 consultores).

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um consultor ativo do Rodízio de um funil em que eu participo, quando abro a estação, então ele aparece sentado num posto do balcão com o primeiro nome.
- [ ] **CA-2** — Dado que o Weydson respondeu a Maria pela plataforma há 5 min, quando abro a estação, então a "Maria S." está de pé no guichê do posto dele com "com Weydson", e não está nas cadeiras de espera.
- [ ] **CA-3** — Dado que a última resposta humana à Maria foi há 31 min, então ela não está no guichê.
- [ ] **CA-4** — Dado que o Weydson está com a estação aberta, então ele não aparece sentado, e a Maria continua no guichê dele.
- [ ] **CA-5** — Dado um usuário sem **Ver** no chat, então nenhum atendente nem lead atendido chega ao navegador.

## 5. Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-1 | Resposta dada pelo celular, sem responsável | Grava `lastHumanReplyAt`, mas sem `responsibleId` o lead não tem guichê. Segue na fila se estiver esperando. |
| CB-2 | Responsável que não é membro da empresa ou foi removido | Não entra na lista (só usuários com `Member` na empresa). |
| CB-3 | Funil sem Rodízio e ninguém atendendo | Balcão vazio, como hoje. |
| CB-4 | Visual salvo inválido ou ausente | Usa o visual padrão da pessoa (`defaultLook`). |

## 9. Riscos e rollback

- **Pose sentada feita nos ossos:** o pacote de personagens não tem animação de sentar; as pernas são dobradas depois da animação, como no protótipo. Ângulo errado aparece só no visual, sem efeito em dado.
- **Rollback:** reverter o PR. Nada no banco muda.

## 10. Changelog da spec

| Data | Mudança |
| --- | --- |
| 2026-10-31 | Criada, aprovada no chat pelo Weydson (regra dos 30 minutos). |
