# 0135 — Órbita Station: estado do dado e leitura só quando muda

- **Status:** implementado (2026-11-04); CA-1 e CA-3 ainda não testados
- **Origem:** P0 da auditoria do gêmeo digital ([docs/orbita-station-auditoria-digital-twin.md](../../docs/orbita-station-auditoria-digital-twin.md))
- **Depende de:** spec `wms-p0-fidelidade` no repo do NERP

## 1. Problema

O Station mostra dado real e ilustração do mesmo jeito. Quem olha não tem como saber:
- se o número é de agora ou de 10 minutos atrás;
- se o operador parado na empilhadeira está mesmo trabalhando;
- se o caminhão "carregado" foi conferido.

Quando o NERP cai, o galpão some, em vez de ficar visível como desatualizado. A sala NERP também relê o galpão inteiro a cada 60 s, mesmo sem mudança e com a pessoa fora da sala.

## 2. O que já existe e é reaproveitado

- **"Atualizado às":** já existe no painel de atenção (`attention-panel.tsx`), calculado a partir de `generatedAt` dos indicadores. O mesmo padrão vai para o painel da sala e para o galpão.
- **Leitura do galpão:** `orbitaStation.nerp.warehouse`, que pega o galpão da sala gravada no servidor. A rota nova de versão segue o mesmo caminho e o mesmo escopo.
- **Rótulos do motor:** `deskNameTag` e a etiqueta do caminhão.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Estado do galpão:** a barra da sala NERP mostra "Atualizado às HH:MM". Sem conexão com o NERP, mostra "Sem conexão com o NERP: dados de HH:MM", e o galpão continua desenhado com o último dado. |
| RF-2 | **Leitura só quando muda:** o Station pergunta a versão do galpão (`wms.getWarehouseVersion`) a cada 30 s e baixa o galpão só quando a versão muda, ou no máximo a cada 10 min. As duas leituras rodam só com a pessoa dentro da sala NERP ou com um painel do galpão aberto. Fora disso, nada é lido. |
| RF-3 | **Divergência:** o produto com os endereços acima do saldo aparece no indicador "Endereço acima do saldo" (filtro) e no painel do endereço, com os dois números. |
| RF-4 | **Carga confirmada:** o caminhão sem conferência mostra "Pedidos vinculados". O caminhão com carga confirmada no NERP mostra "Carga conferida por Fulano às HH:MM". |
| RF-5 | **Ilustrativo marcado:** a legenda da sala NERP diz que pessoas e equipamentos estão em "posição ilustrativa, sem tarefa no NERP". O painel da sala de Produção diz que os gestos dos mecânicos são ilustrativos e que só a posição do carro vem do workspace. |
| RF-6 | **Painel da sala:** o painel lateral de qualquer sala com indicadores mostra "Atualizado às HH:MM" ou "Sem conexão: dados de HH:MM". |

## 4. Segurança de dados

- **Versão do galpão:** traz só datas e contagens, e passa pela mesma checagem de membro e acesso à sala da leitura do galpão.
- **Carga:** o Station recebe só o primeiro nome de quem confirmou.

## 5. Critérios de aceite

- [ ] **CA-1:** com o NERP desligado, o galpão continua desenhado e aparece "Sem conexão com o NERP: dados de HH:MM".
- [x] **CA-2:** sem mudança no NERP, a rede mostra só a chamada de versão a cada 30 s. Depois de uma mudança no NERP (descarte aprovado), o galpão foi baixado de novo sozinho em até 30 s.
- [ ] **CA-3:** fora da sala NERP, sem painel do galpão aberto, nenhuma leitura do galpão.
- [x] **CA-4:** carga sem conferência → "Pedidos vinculados"; conferida no NERP → "Carga conferida por Fulano às HH:MM".
- [x] **CA-5:** produto com endereços acima do saldo → indicador e aviso no painel.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Spec criada a partir do P0 da auditoria do gêmeo digital. |
| 2026-11-04 | Implementado: `getNerpWarehouseVersionRoom` (`orbitaStation.nerp.warehouseVersion`), `useOrbitaNerpWarehouse(roomKey, isActive)` com versão a cada 30 s e leitura completa a cada 10 min, último galpão mantido em falha, linha de estado e legenda na sala NERP, filtro de divergência, etiqueta e painel da carga conferida, "Atualizado às" no painel das salas e aviso de gestos ilustrativos na Produção. Fora da sala o galpão é lido uma vez (aparece no mapa) e não é relido. |
