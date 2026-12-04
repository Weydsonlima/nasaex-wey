---
id: 0148
titulo: Copiar e colar a Órbita Station entre empresas
dominio: orbita-station
status: implementada
autor: Weydson (com Claude)
criada: 2026-11-19
atualizada: 2026-11-19
branch: feature/W-orbita-station-atendentes-balcao-20261031
pr:
peso: leve
---

# 0148 — Copiar e colar a Órbita Station entre empresas

## 1. Contexto

A estação da Alpha Garage foi montada na empresa de desenvolvimento (spec 0147): terreno, coberturas, setores, contêineres,
placas, pintura, móveis e o quadro "Oficina" do Workspace que põe os carros nos postos. Ela precisa ir igual para a
empresa de produção do cliente. Refazer à mão leva horas e erra; escrever direto no banco de produção é proibido. O mesmo
vai se repetir com cada cliente novo da consultoria: monta-se a estação no ambiente de teste e passa-se para a empresa real.

## 2. Objetivo

Quem edita a estação baixa um arquivo com tudo o que se vê nela e, em outra empresa, cola esse arquivo e a estação fica igual.

### Não-objetivos

- Cartões do Workspace (os carros de exemplo): só o quadro e as colunas vão; os carros aparecem quando a equipe lançar as OS reais.
- Ligações com coisas que só existem na empresa de origem: número de WhatsApp das salas de chat, galpão do NERP e a pessoa
  ligada a cada posto. Saem do arquivo e o colar diz quais ficaram para religar.
- Avatares, presença, pontos, metas e histórico.
- Copiar direto de uma empresa para outra sem arquivo (exigiria acesso às duas ao mesmo tempo).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | "Copiar Órbita" baixa um arquivo `.json` com a planta (`rooms`), o modelo, os nomes das salas, os móveis (tipo, lugar, giro e função) e os quadros do Workspace ligados às salas de Produção (nome, cor e colunas). |
| RF-2 | O arquivo não leva id de empresa nem de pessoa. Quadros e colunas vão com uma referência interna (`ref`), não o id do banco. |
| RF-3 | "Colar Órbita" lê o arquivo, mostra o resumo (salas, móveis, quadros, ligações que não vão) e só troca a estação depois da confirmação. |
| RF-4 | Antes de trocar, o colar baixa a estação atual da empresa como arquivo de segurança: colar de volta desfaz. |
| RF-5 | Ao colar, cada quadro do arquivo é recriado na empresa de destino: se já houver um quadro ativo com o mesmo nome, ele é reaproveitado e ganha só as colunas que faltam; senão, é criado com quem colou como dono. As salas passam a apontar para os ids novos (quadro e colunas). |
| RF-6 | Colar substitui a planta e todos os móveis da estação de destino. Cria a estação se a empresa ainda não tiver uma. |
| RF-7 | Tudo grava numa transação só: ou a estação fica igual ao arquivo, ou nada muda. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Copiar e colar exigem "Editar" no app Órbita Station (os dois nomes caem em `canEdit` na matriz de permissões). |
| RNF-2 | O arquivo é conferido inteiro no servidor: formato e versão, planta pelo `stationRoomsSchema`, regras da planta livre (`checkFreePlan`), tipos de móvel do catálogo, no máximo 300 móveis e 12 quadros. |
| RNF-3 | Tudo é gravado na empresa ativa de quem cola; nada do arquivo escolhe a empresa. |

## 4. Critérios de aceite

- [x] **CA-1** — Dada a estação da Alpha Garage de desenvolvimento, quando copio, então o arquivo tem a planta, todos os móveis e o quadro "Oficina Alpha Garage" com as 22 colunas, sem cartões, sem id de empresa e sem `columnUserIds`, `trackingId`, `nerpWarehouseId` ou `vehicleOverrides`.
- [x] **CA-2** — Dado esse arquivo, quando colo numa empresa sem o quadro, então o quadro é criado com as 22 colunas e cada sala de Produção aponta para ele, com `columnRoles` e `stationOverrides` nas colunas novas.
- [x] **CA-3** — Dado um arquivo com uma sala apontando para uma coluna que não está no arquivo, quando colo, então nada é gravado e aparece o motivo.
- [x] **CA-4** — Dado um arquivo com móvel de tipo inexistente, mais de 300 móveis ou planta inválida, quando colo, então nada é gravado.
- [x] **CA-5** — Dada uma empresa que já tem o quadro com o mesmo nome, quando colo, então ele é reaproveitado e só as colunas que faltam são criadas.

## 5. Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-1 | Arquivo de versão mais nova do Station (com campos que este servidor não conhece) | O `stationRoomsSchema` recusa ou descarta o desconhecido: colar só depois de o código da origem estar no destino (PR mergeado). |
| CB-2 | Alguém salva a estação de destino entre o resumo e a confirmação | Colar confere a versão lida; se mudou, recusa e pede para colar de novo. |
| CB-3 | Quadro reaproveitado com outras colunas a mais | As colunas a mais ficam; só as do arquivo são ligadas às salas. |
| CB-4 | Estação de destino com móveis | Todos saem e entram os do arquivo (o arquivo de segurança do RF-4 guarda os antigos). |

## 9. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-11-19 | Weydson (com Claude) | Criada e implementada. Decisão do dono: cartões do Workspace não vão (só o quadro). Lógica em `features/orbita-station/server/station-package.ts`, regras do arquivo em `lib/station-package.ts`, rotas `orbitaStation.stationPackage.copyPackage` e `pastePackage`, botões no topo do editor da estação. Verificação: `scripts/orbita-package-check.ts` (cola numa empresa de teste e apaga no fim), CA-1 a CA-5 e CB-2 passando. |
