---
id: 0144
titulo: Vincular colaboradores, motoristas e funcionários do NERP e do Winthor aos usuários do Órbita
dominio: orbita-station
status: em revisão
autor: Weydson (com Claude)
criada: 2026-11-05
atualizada: 2026-11-05
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: leve
---

# 0144 — Pessoas vinculadas

> Entrega B do plano "Station como caçada por pontos". Ela vem depois da 0143. Par no NERP: `specs/wms-pessoas-vinculadas.md`.

## 1. Contexto

Para pontuar e mostrar quem fez cada etapa, cada pessoa da operação precisa ser um usuário do Órbita: estoquista, separador, conferente e motorista. Hoje:

- **Quem tem login** no NERP já é o mesmo usuário no Órbita: o sync de login usa o mesmo id.
- **`Collaborator` do NERP** (motorista, ajudante) não tem login nem ligação com usuário nenhum.
- **Funcionário do Winthor** (separador, conferente) não existe no NERP.

## 2. O que reaproveita

- O **sync de login** NERP ↔ Órbita, que usa o mesmo id de usuário nos dois.
- **`ExternalSeller`** (NERP): já liga o vendedor do Winthor (`CODUSUR`) a um `Member`. É o mesmo problema com outro tipo de pessoa. Por isso a ideia é generalizar esse padrão, não criar um segundo.
- **Tela de colaboradores** do NERP (`router/wms/drivers.ts` e o cadastro de colaborador).

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Colaborador com usuário.** O cadastro do colaborador no NERP ganha o campo "Usuário do Órbita", opcional, com uma lista dos membros da empresa. Um usuário só pode estar ligado a um colaborador por empresa. |
| RF-2 | **Funcionário do Winthor.** O colaborador ganha "Código no ERP" (a matrícula do PCEMPR). O mapeamento do banco pode trazer os funcionários do Winthor como colaboradores (só leitura no Oracle), sem sobrescrever o que já foi cadastrado no NERP. |
| RF-3 | **Quem pontua.** Etapa feita por um colaborador com usuário pontua para o usuário. Colaborador sem usuário aparece com o nome no Station, mas não pontua. |
| RF-4 | **Motorista.** Carga entregue pontua para o usuário do motorista, quando ele tem um. |
| RF-5 | **Vínculo pela tela do Órbita.** Na aba Tarefas do galpão, o Master vê "Pessoas sem usuário" e liga cada uma a um membro. |

## 4. Mudanças de banco (NERP, com o ok do dev)

- `Collaborator.userId String?`, com `@@unique([organizationId, userId])` e `onDelete: SetNull`.
- `Collaborator.externalCode String?`, com `@@unique([organizationId, externalCode])`.

## 5. Segurança de dados

- **Membros da empresa:** a lista de usuários mostra só os membros da empresa, e o NERP confere isso de novo antes de gravar.
- **Matrícula do Winthor:** vai só o código e o nome, sem CPF nem salário.

## 6. Critérios de aceite

- [ ] **CA-1:** um motorista ligado a um usuário entrega a carga → o usuário ganha os pontos de entrega.
- [ ] **CA-2:** um colaborador sem usuário aparece em "Pessoas sem usuário" e não pontua.
- [ ] **CA-3:** ligar o mesmo usuário a dois colaboradores da empresa é recusado.
- [ ] **CA-4:** a importação de funcionários do Winthor não apaga nem sobrescreve um colaborador já cadastrado.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-05 | Spec criada. |
