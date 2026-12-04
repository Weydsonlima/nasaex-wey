# 0137 — Órbita Station: fonte do galpão (port e adapter), Galpão v1 e operador real

- **Status:** implementado (2026-11-04); testado no navegador com o galpão de teste da Gotham
- **Origem:** P2a da auditoria do gêmeo digital ([docs/orbita-station-auditoria-digital-twin.md](../../docs/orbita-station-auditoria-digital-twin.md))
- **Depende de:** spec `wms-p2a-tarefas` no repo do NERP

## 1. Problema

- **O Station falava "NERP":** o schema de leitura tinha os nomes das tabelas do NERP, e a rota chamava o cliente HTTP do NERP direto. Uma empresa que usa outro ERP/WMS (Winthor, por exemplo) exigiria outro caminho, o que levaria a "um Station por cliente".
- **Operadores e estoquistas eram ilustração pura:** ficavam parados no equipamento, sem ligação com trabalho nenhum.

## 2. Decisões

1. **Port e adapter:**
   - a sala do galpão lê pela porta `ports/fonte-do-galpao.ts` (listar galpões, ler galpão, ler versão, endereços de "Abrir no …");
   - a ponte do NERP é o adapter `adapters/ponte-nerp.ts`;
   - `server/fonte-do-galpao.ts` é o único lugar que escolhe a fonte da empresa.
   - Outra ponte, no futuro, é outro adapter, sem mexer no motor nem nas telas.
2. **Contrato Galpão v1** (`domain/galpao-v1.ts`):
   - nomes do negócio (`lotId` em vez de `planogramItemId`), com `contractVersion`, `source` (NERP ou ERP), `sourceSyncedAt`, `capabilities` e `tasks`;
   - versão diferente de 1 vira "versão do NERP incompatível", não um erro genérico;
   - o NERP entrega o mesmo contrato venha o dado do WMS dele ou do espelho do ERP do cliente.
3. **Operador real, sem posição inventada** (`engine/task-operators.ts`):
   - quem está com tarefa em andamento no WMS aparece no corredor, em frente ao endereço do último QR lido, com "QR lido às HH:MM";
   - sem QR lido, aparece na área de destino da tarefa, com "estimado · desde HH:MM";
   - não há GPS dentro do galpão, então não há trajeto: o boneco só fica no ponto conhecido;
   - quem tem tarefa some do equipamento (a equipe ilustrativa); os demais seguem ilustrativos.
4. **Avatar pelo mesmo usuário:**
   - o id de usuário é o mesmo no NERP e no Órbita (sync de login);
   - a rota do galpão devolve o avatar só de quem é membro da empresa (`operatorLooks`).

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Leitura do galpão só pela porta da fonte; o motor e as telas usam só os tipos do Galpão v1. |
| RF-2 | Galpão espelhado do ERP: a linha de estado mostra "espelho do ERP da empresa de HH:MM". |
| RF-3 | Operador com tarefa em andamento no endereço do último QR, ou estimado no destino; sem tarefa, ilustrativo. |
| RF-4 | Fila por tipo de tarefa ("Separação: N na fila · M atrasadas"), quem está trabalhando agora e a contagem do dia por pessoa. Detalhe de desempenho fica no NERP, para o gestor. |

## 4. Segurança de dados

- **Avatar:** só de membros da empresa; um id de fora não revela o avatar de ninguém.
- **O que o Station recebe:** primeiro nome, `userId` e contagem do dia. Nada de tempo médio por pessoa nem de ranking.

## 5. Critérios de aceite

- [x] **CA-1:** o Station desenha o galpão com o contrato v1 (`contractVersion: 1`, `source: NERP`, capacidades).
- [x] **CA-2:** galpão marcado como ERP → a linha de estado mostra "espelho do ERP da empresa de HH:MM".
- [x] **CA-3:** operador com tarefa e QR lido aparece no endereço com "QR lido às HH:MM"; a fila e "Trabalhando agora" aparecem.
- [x] **CA-4:** concluídas as tarefas, a fila some e aparece "Feitas hoje: Dev 4".

## 6. Riscos

- **Tempo da pergunta de versão no NERP:** em dev passou de 1,6 s para 8 s com o Mac carregado. Acima de 10 s o Station mostra "Sem conexão" até a próxima pergunta dar certo, mas o galpão fica na tela. Se repetir em produção, juntar as consultas da versão numa só.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada junto com a implementação (P2a). |
| 2026-11-04 | Indicadores da sala do galpão saíram do topo da tela para um painel lateral à esquerda, recolhível, com seções: Validade, Estoque, Ocorrências e Tarefas, mais o estado do dado e a eficiência. Recolhido, vira o botão "Galpão" e mostra o filtro ligado. A escolha fica guardada no navegador. A busca continua no topo. |
