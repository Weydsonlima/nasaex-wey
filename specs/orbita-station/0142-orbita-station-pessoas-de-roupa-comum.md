---
id: 0142
titulo: Pessoas de roupa comum e proporção humana no lugar do astronauta
dominio: orbita-station
status: implementando
autor: Weydson (com Claude)
criada: 2026-11-04
atualizada: 2026-11-04
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: leve
---

# 0142 — Pessoas de roupa comum

## 1. Contexto

O avatar era o boneco cabeçudo do KayKit com traje de astronauta. O pedido: pessoas com proporção humana, cor de camisa e, depois, a marca da empresa na camisa. Todos de uma vez: avatar, colegas, atendentes, mecânicos, leads e operadores.

## 2. Decisões

- **Pacote:** Quaternius Ultimate Modular Men e Women (CC0). Oito modelos de roupa comum: camiseta, moletom, operário e terno (masculino); camiseta, social, terno e operária (feminino). Os de fantasia ficaram de fora.
- **Arquivos enxutos:** cada GLB leva só as animações usadas (parado, andar, correr, acenar, interagir, susto, rolar): ~1 MB cada, 8 MB no total (eram 24 MB).
- **Sem mudar o banco:** o visual salvo (`orbitaAvatar`) ganha `model` e `shirt`, opcionais. Visual antigo, lead e atendente sem modelo recebem um fixo tirado das cores, e a camisa usa a cor do traje antigo.
- **Um ponto só:** `CharacterFactory.build(look)` continua sendo quem monta todo mundo; só a montagem mudou. O pacote antigo (KayKit Adventurers e o capacete Órbita) saiu do código e da pasta pública.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Todas as pessoas da estação com 1,80 m e roupa comum. |
| RF-2 | Estúdio do personagem: modelo (8, com miniatura), cor da camisa, pele e cor do cabelo. |
| RF-3 | Sentar no posto, segurar ferramenta, acenar e emotes continuam (clipes antigos mapeados para os do pacote). |
| RF-4 | (Próximo passo) logo da empresa na camisa. |

## 4. Segurança de dados

Nada novo sai ou entra: os modelos são arquivos públicos e o visual continua no mesmo campo.

## 5. Critérios de aceite

- [x] **CA-1:** a estação abre com o avatar e as atendentes nos modelos novos.
- [x] **CA-2:** o estúdio mostra os 8 modelos e as cores da camisa.
- [ ] **CA-3:** salvar o modelo e a cor no estúdio e ver os colegas recebendo igual.
- [ ] **CA-4:** mecânico com ferramenta na mão e operador do galpão conferidos.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada e implementada (RF-1 a RF-3). |
