---
id: 0141
titulo: Visão do avatar — andar pela estação em primeira pessoa
dominio: orbita-station
status: implementando
autor: Weydson (com Claude)
criada: 2026-11-04
atualizada: 2026-11-04
branch: feature/W-trafego-melhorias-trafego-20261103
pr:
peso: leve
---

# 0141 — Visão do avatar

## 1. Contexto

A estação só tem a vista de cima. O pedido: caminhar pelo espaço na visão do avatar, com as setas do teclado. É a primeira de duas entregas; a segunda troca o personagem (proporção humana, cor da camisa, logo da empresa).

## 2. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Botão "Visão do avatar"** na barra de cima (e tecla **V**) alterna entre a vista de cima e a primeira pessoa. |
| RF-2 | **Câmera nos olhos** (1,65 m do chão), olhando para onde o avatar está virado. O corpo do próprio avatar some. |
| RF-4 | **Setas do teclado:** ↑/W anda para frente, ↓/S para trás, ←/A e →/D giram. No celular, o joystick faz o mesmo. Arrastar a vista olha em volta. |
| RF-5 | **Tudo continua funcionando:** colisão com paredes, porta-paletes e caminhões; clique em endereço, caminhão e colega; mapa (M) volta à vista de cima enquanto estiver aberto. |

## 3. Segurança de dados

Nada novo sai ou entra: só muda a câmera no navegador.

## 4. Critérios de aceite

- [x] **CA-1:** V → primeira pessoa; V de novo → vista de cima, no mesmo lugar.
- [x] **CA-2:** ↑ anda para frente; ← gira.
- [ ] **CA-3:** encostado na parede ou no porta-palete, não atravessa.
- [ ] **CA-4:** clique num endereço do galpão em primeira pessoa abre o painel dele.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada. |
| 2026-11-04 | Implementada. Mãos e setas na tela tiradas a pedido: fica só a câmera nos olhos e as setas do teclado. |
