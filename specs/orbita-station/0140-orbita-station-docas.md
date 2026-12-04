---
id: 0140
titulo: Docas na sala do galpão — encostar e liberar veículo pelo Station
dominio: orbita-station
status: implementando
autor: Weydson (com Claude)
criada: 2026-11-04
atualizada: 2026-11-04
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: leve
---

# 0140 — Docas na sala do galpão

## 1. Contexto

O caminhão só aparecia na doca depois de desenhar a doca no NERP e abrir a carga em Entregas: 4 passos em 3 telas. O pedido: na própria sala, associar um caminhão ou van a um motorista e a uma doca.

## 2. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Botão "Docas"** no painel do galpão: lista as docas da sala (as portas configuradas no editor), livre ou com o veículo. |
| RF-2 | **Encostar:** doca livre → escolher veículo (ou "novo": placa e tipo) e motorista (ou "novo": nome e CLT/terceiro, ou "sem motorista") → o caminhão aparece de ré na doca. |
| RF-3 | **Liberar:** doca ocupada → "Liberar doca" → o caminhão sai. |
| RF-4 | **Quem guarda é o NERP** (spec `wms-patio-pelo-orbita` lá): o Station grava pela ponte da empresa, sem cópia no Órbita. Docas que não existem na planta do NERP são criadas por ele. |

## 3. Segurança de dados

- Qualquer pessoa com acesso à estação usa as docas; o NERP confere se ela é membro da empresa.
- Do motorista o Station recebe só nome e sobrenome abreviado e o vínculo; nada de telefone ou documento.
- A sala e o galpão vêm do que está gravado na estação, nunca do navegador.

## 4. Critérios de aceite

- [ ] **CA-1:** encostar com veículo e motorista da lista → caminhão na doca em até uma leitura.
- [ ] **CA-2:** veículo e motorista novos → criados no NERP e o caminhão aparece.
- [ ] **CA-3:** liberar → o caminhão some da doca.
- [ ] **CA-4:** recusa do NERP (doca ocupada, veículo em outra doca) → mensagem na tela.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada. |
