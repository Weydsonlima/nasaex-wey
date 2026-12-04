---
id: 0138
titulo: Editar as áreas e a pista do galpão pelo Órbita Station
dominio: orbita-station
status: em-revisao
autor: Weydson (com Claude)
criada: 2026-11-04
atualizada: 2026-11-04
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: completa
---

# 0138 — Editar as áreas e a pista do galpão pelo Órbita Station

## 1. Contexto

- **Origem do pedido:** o responsável pelo produto quer mudar o lugar e o tamanho de Recebimento, Separação, Expedição, Avarias, Vencidos e da pista (corredor de empilhadeira) dentro do galpão, olhando para o 3D.
- **Como é hoje:** essas áreas vêm da planta do galpão no NERP (`MapObject` do `FloorPlan`). Só se editam no editor de planta do NERP. No Órbita elas aparecem, mas não dá para mexer.
- **Decisão já tomada:** o editor fica no Órbita (escolha do responsável, 2026-11-04). A recomendação era editar no NERP, para não ter dois editores da mesma planta.

## 2. Objetivo

Quem pode editar a estação muda as áreas e a pista do galpão no próprio 3D. A mudança é gravada **no NERP**, que continua sendo a única fonte da planta.

## 3. Decisões

1. **Nada é guardado no Órbita.**
   - O Órbita desenha, edita e manda a mudança para o NERP pela chave da integração (mesmo caminho da leitura, spec 0137).
   - O NERP valida e grava; o Órbita relê.
   - Não existe cópia da planta no Órbita, então não há duas verdades.
2. **Pela porta da fonte** (`ports/fonte-do-galpao.ts`), com um comando novo `salvarAreas`.
   - O adapter do NERP chama `wms.saveAreas`.
   - Galpão espelhado do ERP não tem a capacidade `estrutura`: o botão nem aparece, e o NERP recusa do mesmo jeito.
3. **Dois editores, uma regra de conflito:**
   - cada área vai com a versão que o Órbita leu;
   - se alguém mudou a área no NERP depois disso, o NERP recusa só aquela área e o Órbita avisa "esta área mudou no NERP; recarreguei".
   - Ninguém sobrescreve o trabalho do outro sem ver.
4. **O que se edita** (tipos da planta do NERP):

   | No Órbita | Tipo no NERP |
   | --- | --- |
   | Recebimento | `ENTRANCE` |
   | Separação | `SECTOR` |
   | Expedição e docas | `EXIT` |
   | Armazenagem | `DEPOSIT` |
   | Avarias, Vencidos, Área restrita | `RESTRICTED_AREA` |
   | Pista / corredor | `AISLE` |

   Porta-paletes, paredes, textos e pinos ficam de fora: porta-palete tem endereço e estoque, e se edita na tela de ruas do WMS.
5. **Órbita edita o visual; o NERP é dono do cálculo** (regra do responsável, 2026-11-04):
   - **No Órbita:** lugar, tamanho, giro, nome e tipo das áreas e da pista, e a aparência (cores, equipamentos do Decorar).
   - **Só no NERP:** quantidade de paletes, produtos, lotes, medidas de produto e de veículo, posições de palete e capacidade. No Órbita esses valores aparecem como leitura, com "Abrir no NERP".
   - **A geometria das áreas vai para o NERP,** porque é ela que dá as vagas do chão de Avarias, Vencidos e Expedição. O NERP recalcula as vagas, e o Órbita nunca manda número de vaga ou de palete.

## 4. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Botão "Editar planta" no painel do galpão. Aparece só para quem pode editar a estação (`orbita-station.canEdit`) e com a capacidade `estrutura`. |
| RF-2 | **Modo de edição:** na câmera de sempre (dá para girar em 3D); clicar seleciona a área; arrastar move; alças nos cantos mudam o tamanho; botão gira 90°. Encaixe de 0,5 m e mínimo de 1 × 1 m. |
| RF-3 | **Painel da área:** nome, tipo (lista do item 3.4), largura e comprimento em metros digitáveis. Botões "Nova área" (nasce no centro da vista) e "Apagar". |
| RF-4 | **Validação antes de salvar:** a área fica dentro do galpão. Área que não é pista não pode cobrir porta-palete; a pista pode passar entre eles. Área inválida fica vermelha e o "Salvar" fica bloqueado com o motivo. |
| RF-5 | **Salvar e Descartar:** "Salvar" manda todas as mudanças de uma vez; "Descartar" volta ao que está no NERP. Sair do modo com mudança pendente pergunta antes. |
| RF-6 | **Conflito:** área mudada no NERP depois da leitura é recusada (seção 3.3). As outras são salvas. |
| RF-7 | **Apagar com estoque:** área com lote endereçado (Avarias e Vencidos guardam estoque) não se apaga; o NERP recusa com "a área tem N lote(s); mova antes". |
| RF-8 | **Docas:** renomear ou apagar uma área "Doca N" avisa que a carga daquela doca muda de lugar no 3D. |

## 5. Critérios de aceite

- [x] **CA-1:** mover a Separação 4 m e salvar → no NERP (editor de planta) ela está no lugar novo; no Órbita continua lá depois de recarregar.
- [x] **CA-2:** mudar o tamanho de uma área com vagas → o NERP refaz as vagas (testado: Recebimento 42 → 30; e recusa com palete na vaga que sairia).
- [ ] **CA-3:** área sobre um porta-palete fica vermelha e não salva; a pista sobre o corredor salva.
- [ ] **CA-4:** mudar a mesma área no NERP e depois salvar no Órbita → aviso de conflito, sem sobrescrever.
- [ ] **CA-5:** apagar Vencidos com lote → recusado com a contagem.
- [ ] **CA-6:** usuário sem `canEdit` não vê o botão; chamada direta à rota → FORBIDDEN.
- [ ] **CA-7:** galpão espelhado do ERP → sem botão; o NERP recusa a gravação.
- [ ] **CA-8:** "Nova área" de Recebimento, salvar → aparece pintada no piso e no editor do NERP.

## 6. Segurança de dados

- **Quem edita:** a rota do Órbita confere `canEdit` da estação (como `nerpWarehouses`).
- **Quem a NERP registra:** o Órbita manda o id de quem editou (o mesmo usuário nos dois sistemas, pelo sync de login). O NERP confere que a pessoa é membro da empresa e grava em `lastEditedById`. Id de fora da empresa é recusado.
- **Escopo:**
  - a chave da empresa só alcança a planta da própria empresa;
  - cada área é conferida contra o `floorPlanId` e o `organizationId` da chave (sem IDOR por id de área).
- **O que vai e volta:** só geometria, tipo e nome. Nenhum dado de cliente.

## 7. O que reaproveita

- **Validação da geometria:** o schema `geometry` RECT do `bulkUpsertMapObjects` do NERP.
- **Leitura:** o polling de versão (spec 0135) faz o Órbita ver a mudança sem nada novo.
- **Pintura das áreas:** a do piso (`buildAreas`), que já redesenha pela leitura.
- **Permissão:** a de editar a estação (`stationPermissions`).

Sem tabela nova, sem função no Inngest e sem flag.

## 8. Riscos

- **Área de doca renomeada:**
  - a carga se liga à doca pelo id da área, não pelo nome, então a carga não se perde;
  - a placa e a posição no 3D seguem o número do nome (RF-8 avisa).
- **Vagas do chão:** o NERP refaz as vagas pelo tamanho novo (spec `wms-planta-pelo-orbita`). Diminuir só tira vagas vazias do fim; com palete numa delas, recusa dizendo quantas vagas manter. Endereço de vaga removida deixa de existir (etiqueta impressa perde o sentido).

## 9. Fora desta spec

- Editar porta-paletes (ruas) pelo Órbita.
- Polígono livre: só retângulo, como o galpão já usa.
- Movimento simulado dos colaboradores e cor das empilhadeiras: pedidos separados, depois desta.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada. |
| 2026-11-04 | Implementada. Mudanças: a câmera não vai para cima (o arraste funciona na vista normal); só a área mexida é conferida, porque faixas de doca antigas têm menos de 1 m e travariam o "Salvar"; o NERP aceita lado a partir de 0,3 m pelo mesmo motivo. Apagar é recusado se a área tem vagas de palete ou carga aberta na doca (mudar o tamanho não corta vaga: o número de vagas é do WMS). |
| 2026-11-04 | Medidas digitadas valem ao sair do campo ou no Enter ("1,5" virava "15"). O ponto de partida do editor é a planta relida do NERP (depois de gravar aparecia "Salvar (1)" sem mudança). Aviso "Recebimento: 42 → 30 vagas" quando o NERP refaz as vagas. |
