# Órbita Station 3D — visão geral

Escritório virtual em 3D em que cada sala corresponde a um módulo da plataforma. É um produto **novo**, sem relação com a Space Station 2D (`src/features/space-station/`, em Phaser). Os dois não compartilham código, dados nem specs.

| Item | Onde |
| --- | --- |
| Rota | `/orbita-station`, em `src/app/(platform)/orbita-station/page.tsx`. Exige login e não aparece no menu até a etapa 2. |
| Domínio | `src/features/orbita-station/` |
| Modelos 3D | `public/orbita-station/models/` (créditos e licenças em `CREDITS.txt`, todos CC0) |
| Protótipo (referência temporária) | [docs/orbita-station/prototipo/](orbita-station/prototipo/README.md): fonte da versão 33. **Apagar** quando o que ainda só existe nele estiver portado (lista no README da pasta) |
| Specs | [0117 — etapa 1](../specs/orbita-station/0117-orbita-station-3d-etapa-1.md) · [0119 — etapa 2](../specs/orbita-station/0119-orbita-station-etapa-2-estacao-da-empresa.md) · [0120 — etapa 3](../specs/orbita-station/0120-orbita-station-etapa-3-salas-ligadas-aos-modulos.md) · [0121 — etapa 4](../specs/orbita-station/0121-orbita-station-etapa-4-dados-reais-nas-salas.md) · [0118 — loja](../specs/orbita-station/0118-loja-orbita-itens-na-estacao.md) |

## Etapas

| Etapa | O que entra | Status |
| --- | --- | --- |
| 1 (spec 0117) | Estação do protótipo como código do app, sem banco: modelos de estação, personagem, câmera, acabamento | 🚧 em construção |
| 2 (spec 0119) | Estação da empresa no banco, avatar no servidor, colegas ao vivo (LiveKit), permissões, link no menu | 🚧 pronta, PR #482 |
| 3 (spec 0120) | Salas ligadas aos módulos: porta trancada pela matriz de permissões, botão de proximidade (E), painel da sala e do colega, aceno, portal na chegada e saída dos colegas | 🚧 implementada, em revisão |
| 4 (spec 0121) | Dados reais nas salas (`getRoomIndicators`, a cada 30 s), "O que pede atenção" e a fila de leads do NasaChat em 3D, com portal | 🚧 implementada, em revisão |
| 5 (spec 0118) | Modo Decorar: 30 itens grátis colocados, movidos, girados e tirados, com a posição validada no servidor (`orbita_station_items`). A Loja Órbita com STARS ficou para depois | 🚧 implementada, em revisão |
| Polimento (sem spec: só visual e presença) | Emotes ao vivo (acenar, pular, cumprimentar, susto), poeira ao andar, "Zzz" de quem está em outra aba, fundos e poses no estúdio, miniaturas no estúdio e no modo Decorar | 🚧 implementado, em revisão. Sentar nas cadeiras ficou de fora: o pacote não tem animação de sentar |
| Atendentes no balcão (spec 0130) | Atendentes do Rodízio sentados nos postos do NasaChat e o lead que cada um atende agora no guichê em frente (resposta humana nos últimos 30 min), fora da fila | 🚧 implementado, sem PR |
| Editor de salas (spec 0131) | Master monta as duas fileiras (modelo como ponto de partida, tamanhos P/M/G, até 8 salas por fileira, um Terminal); sala de chat ligada a um número (porta por funil, fila e balcão do funil); sala de Produção ligada a um workspace (colunas = elevadores numerados, pátio de entrada e saída, carros com placa e cor do checklist, mecânico ao lado) | 🚧 implementado, sem PR |
| Sala NERP · Galpão (spec 0134) | Galpão do WMS do NERP em escala real, busca, validade, calculadora, docas e caminhões das cargas | 🚧 implementado, sem PR |
| Planta do terreno (spec 0147) | Lote com medida e canto chanfrado, chão (brita, calçamento, concreto, grama), muro com altura, zinco entre o muro e o telhado, coberturas abertas de uma e duas águas com pilares em perfil I (recuo de 1,5 m, vão até 4 m), portão no chanfro ou para dentro dele (entre as pontas retas das coberturas), com largura, piso próprio debaixo de cada cobertura, contêiner de 20 pés. Zoom afasta até a estação inteira; visão em 1ª e 3ª pessoa. Telhado fica transparente com o personagem debaixo e no mapa | 🚧 implementado, sem PR |
| Gêmeo digital (auditoria) | Diagnóstico e prioridades P0–P3 em [orbita-station-auditoria-digital-twin.md](orbita-station-auditoria-digital-twin.md). P0 (spec 0135): estado do dado (atualizado, desatualizado, ilustrativo) e leitura só quando o galpão muda | 🚧 P0 em execução |
| Final | Remover a Space Station 2D (`src/features/space-station/`, rotas, permissão `space-station` e, em migration separada depois do deploy, as tabelas `SpaceStation*` e afins) | ⬜ quando o 3D estiver pronto |

O tempo real da etapa 2 usa um servidor do LiveKit nosso, na VPS: ver [livekit-self-hosted.md](livekit-self-hosted.md).
| Loja (spec 0118) | Comprar itens com STARS e posicioná-los | ⬜ depende da etapa 2 |

## Estrutura

```
src/features/orbita-station/
├── layout/      # funções puras (sem Three.js nem DOM): modelos de estação, tipos de sala, montagem e colisão
├── engine/      # Three.js puro: StationEngine, estrutura, móveis, personagem, acabamento, biblioteca de modelos
├── components/  # React: canvas, interface, joystick
├── store/       # Zustand da interface
└── lib/         # preferências no navegador (Zod), visual do avatar
```

## API do motor (`engine/station-engine.ts`)

A interface só fala com o motor por estes métodos e eventos. O motor não importa React.

| Método | O que faz |
| --- | --- |
| `start()` | Baixa os modelos, monta a estação e começa o loop. |
| `setStation(key, roomNames)` | Remonta as salas com outro modelo ou outros nomes. |
| `walkToRoom(key)` / `walkToColleague(id)` | Anda sozinho até a sala (para na porta se ela estiver trancada) ou até perto do colega. |
| `colleagues()` / `isRoomOpenForMe(key)` | Colegas presentes, com a sala e se estão numa sala trancada para quem olha; e se uma sala está aberta. |
| `wave(colleagueId?)` / `remoteWave(id)` | Aceno do próprio personagem (e do colega com quem fala) ou de um colega. |
| `setWaitingLeads(leads, overflow)` / `queueLabels()` | Fila de leads do NasaChat: quem entra chega pelo portal e quem sai vai embora por ele; posições das etiquetas de espera e do "+N". |
| `setDecorItems(items)` / `setDecorMode(on, followCenter)` | Itens de decoração do servidor e o modo Decorar (no toque, a prévia segue o centro da tela). |
| `startDecorPlacement(key, movingId?)` / `rotateDecorPlacement()` / `confirmDecorPlacement()` / `cancelDecorPlacement()` | A prévia do item: escolher, girar, soltar e cancelar. |
| `playEmote(key)` / `remoteEmote(id, key)` / `setRemoteAway(id, isAway)` | Emotes (`lib/emotes.ts`) e o "Zzz" de quem está em outra aba. |
| `decorThumbnail(key)` / `characterThumbnail(look, region)` | Miniaturas, desenhadas por um palco próprio (`engine/thumbnail-stage.ts`) e guardadas em cache. |
| `firstRoomOfKind(kind)` | Primeira sala de um tipo no modelo atual (o "O que pede atenção" usa para levar até ela). |
| `setLook(look)` | Troca o visual do personagem. |
| `setQuality("medio" \| "leve")` | Liga ou desliga o brilho. |
| `setMoveInput(x, y)` | Joystick de toque, de -1 a 1. |
| `zoomBy(factor)` | Aproxima ou afasta a câmera, dentro do limite. |
| `captureImage()` | PNG da tela atual. |
| `dispose()` | Libera tudo: GPU, contexto WebGL, eventos. |

| Evento (`onEvent`) | Quando |
| --- | --- |
| `ready` | A estação está montada e o personagem nasceu. |
| `roomChange` | O personagem entrou numa sala ou no corredor (`room: null`). |
| `interactionChange` | Mudou a ação do botão de proximidade: colega perto, porta trancada à frente, a sala atual, ou nenhuma. |
| `lockedDoor` | O personagem esbarrou numa porta trancada (no máximo a cada ~2 s). |
| `decorPlacement` / `decorConfirm` / `decorPick` / `decorHidden` | A prévia mudou; o clique pediu para soltar; um item foi clicado no modo Decorar; itens ficaram fora da estação. |
| `qualityChange` | O nível gráfico mudou (inclusive a queda automática para "leve"). |
| `error` | Os modelos 3D não carregaram. |

## Decisões que não devem ser revertidas sem argumento novo

- **Three.js puro, não `@react-three/fiber`** (0117, D-2): portar a lógica validada custa menos que reescrever tudo em formato declarativo.
- **Modelos como arquivos estáticos** (0117, D-4), carregados uma vez. Os móveis da cena são clones que dividem a geometria (`userData.sharesGeometry`), então `disposeObject` não libera a geometria deles.
- **Luzes multiplicadas por π** em relação ao protótipo: desde a r155 o Three.js usa unidades físicas.
- **Reflexo pela cena com `scene.environmentIntensity = 0,22`**: desde a r163 o `envMapIntensity` do material é ignorado quando o reflexo vem de `scene.environment`. Material que precisa de outra intensidade recebe o mapa direto (`bindEnvironment` no motor). Sem isso, a cena fica ~4,5x mais clara.
- **Porta trancada vem da permissão do módulo** (0120, D-1): o app da matriz de cada tipo de sala fica em `layout/room-kinds.ts` (`accessApp` e `links`). Não existe lista de acesso por sala.
- **Móveis fixos numa lista pura** (`layout/room-furniture.ts`, 0118 D-7): colisão, caminho, desenho e a validação da decoração no servidor leem a mesma. Mudar um móvel de lugar é mudar ali.
- **Decoração numa tabela, não num JSON** (0118, D-1): cada item é uma linha com versão, para duas pessoas poderem mexer ao mesmo tempo sem uma apagar o trabalho da outra.
- **"Ir até" por A* numa grade de 0,4 m** (`layout/path-finding.ts`): desvia de paredes, móveis e salas trancadas, e depois corta os degraus por linha de visão. O destino continua o dos pontos de porta (`planRouteToRoom`), que segue como reserva se não houver caminho. Calcula uma vez por clique (~2 ms).
- **"Lead aguardando" é o critério dos alertas** (0121, D-1): `waitingLeadWhere` em `src/features/alerts/lib/waiting-lead.ts`, compartilhado com o detector `lead-waiting`. Nunca `statusFlow = WAITING`, que fica parado depois do atendimento.
- **A trava é só visual** (0120, D-3): a posição de quem está numa sala trancada chega igual ao navegador; ela só não é desenhada. Quem protege os dados é a permissão de cada módulo.
- **Tamanho zero do canvas é ignorado** até ele ganhar tamanho. No protótipo isso deixava a tela preta para sempre (0117, CB-2).

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-10-27 | Criado com a primeira parte da etapa 1: estrutura, móveis, personagem, câmera, acabamento e rota. |
| 2026-10-28 | Estúdio do personagem (prévia em `engine/studio-preview.ts`, abre sozinho na primeira visita) e modo mapa (tecla M, clique na sala leva o personagem até ela). Novos métodos do motor: `setMode`, `setPaused`, `walkToRoom`, `roomLabels`, `openStudio`. |
| 2026-10-28 | Etapa 2, parte sem tempo real: tabela `orbita_stations`, coluna `user.orbita_avatar`, procedures `orbitaStation.getStation` / `updateStation` / `avatar.save`, app `orbita-station` na matriz (só o Master por padrão), editor da estação e app na página Apps. |
| 2026-10-29 | Fonte do protótipo (versão 33) guardado em `docs/orbita-station/prototipo/` como referência temporária, com a lista do que falta portar e o aviso de remoção. |
| 2026-10-29 | Etapa 3 (spec 0120): `getStation` devolve `appAccess`, portas trancadas, botão de proximidade, painéis da sala e do colega, aceno (mensagem `emote`), portal (`engine/portal.ts`). |
| 2026-10-29 | Etapa 4 (spec 0121): `getRoomIndicators` (chat, chegadas, tarefas, financeiro, agenda e Forge, cada um só com Ver no módulo), painel "O que pede atenção", indicadores no painel da sala, fila de leads em 3D com portal e painel do lead. |
| 2026-10-29 | "Ir até" desvia dos móveis: A* numa grade sobre o piso, usado em `walkToRoom` e `walkToColleague`. Antes era só uma linha reta entre os pontos de porta, que prendia nas mesas. |
| 2026-10-29 | Etapa 5 (spec 0118): modo Decorar com 30 itens grátis (`DECOR_CATALOG`), tabela `orbita_station_items`, procedures `items.list/place/move/pickUp`, regra de posição pura (`layout/decor-placement.ts`), móveis fixos extraídos para `layout/room-furniture.ts`, `engine/decor-layer.ts` e o aviso `items` pelo LiveKit. A loja com STARS ficou para depois. |
| 2026-10-29 | Polimento: emotes com clipes do pacote (`CharacterRig.playOnce`), poses no estúdio (`setPose`), partículas (`engine/particles.ts`), mensagens `emote` (com chave) e `away` na presença, miniaturas (`engine/thumbnail-stage.ts`), fundo e pose do estúdio guardados no navegador (`lib/studio-preferences.ts`). O `CharacterFactory` deixou de guardar todo personagem criado. |
| 2026-10-31 | Atendentes no balcão (spec 0130): `getRoomIndicators` devolve `chat.attendants` e `chat.servingLeads` (`src/app/router/orbita-station/chat-counter.ts`) e tira da fila quem está num guichê; `engine/chat-counter-layer.ts` senta os atendentes (`CharacterRig.setSeated`, pernas dobradas nos ossos); `setCounterAttendants`, `counterLabels` e `servingLabels` no motor; `components/counter-labels.tsx`. |
| 2026-10-31 | Editor de salas (spec 0131): coluna `orbita_stations.rooms` (fileiras validadas em `lib/station-settings.ts`), `resolveLayout` aceita as fileiras, `getEditorOptions`, `updateStation` com `rooms`, acesso por funil e workspace em `getStation.roomAccess`, `getRoomIndicators.chatRooms` e `.production` (`production-room.ts`). Motor: `engine/chat-room-scene.ts` (uma fila e um balcão por sala de chat), `engine/production-scene.ts` e `layout/production-layout.ts` (elevadores, pátio, veículos), tipo de sala `production`; interface: `station-editor.tsx`, `station-editor-production.tsx`, `production-labels.tsx`, painel do veículo. Decoração bloqueada nas salas de Produção. |
| 2026-11-01 | Planta livre (spec 0131, seção 12): `StationRooms.mode` e `StationRoom.plan` (sem migration), sala com sistema próprio (`localToWorld`, `roomYaw`, `RoomLayout.doors`, `depth`, `isOpenAir`), `StationLayout.mode`/`grounds`/`bounds`, `floorAt`; `layout/free-plan.ts` (fileiras ↔ planta), `layout/plan-check.ts` (porta bloqueada e sala sem caminho, no editor e no `updateStation`), `findVehiclePath` e `reachableFrom` em `path-finding.ts`; pátio em `build-structure.ts`; `components/station-editor-plan.tsx` e `station-editor-rows-map.tsx`. `updateStation` move a decoração junto com a sala, na mesma transação. |
| 2026-11-01 | Seção 13 da spec 0131: aparência da sala (`appearance`: cor da parede, piso, nome no piso ou na parede), portões do terreno (`gates`, `StationLayout.gates`, `nearestGate`, `gateInside`; cliente e veículo chegam e saem por eles, a primeira leitura aparece no lugar), posto clicável (`stationOverrides`, `components/station-post-panel.tsx`), veículo com tipo e cor da estação (`vehicleOverrides`, podados no `updateStation`), alerta com a descrição do cartão, menu do veículo (`components/car-menu.tsx`: Ir para setor, Mover de status, Abrir O.S.) com `orbitaStation.cards.move`, e visual de jogo (`components/game-ui.tsx`). |
| 2026-11-01 | Spec 0131, seção 14: carrinho de ferramentas em cada elevador, mecânico com chave na mão e ida ao carrinho, abas Oficina/Depósito/Supermercado no Decorar (itens montados em código, `engine/trade-decor.ts`; paletes PBR, quadrado e meio, de 0 a 3 níveis), aba sugerida pela sala e decoração liberada na Produção fora dos postos e do corredor. |
| 2026-11-02 | Spec 0131, seção 15 (etapa 1): toda a mobília das salas virou item da estação (`OrbitaStationItem`), com função opcional em `role` (`attendant_seat`, `waiting_seat`, `queue_spot`, `work_desk`) e `roleUserId`; `OrbitaStation.furnitureAsItems` marca a conversão, feita na primeira leitura (`server/furniture-items.ts`, chamada por `getStation` e `items.list`). Móveis padrão de cada tipo em `layout/default-furniture.ts`, desenhados em `engine/room-pieces.ts`; `engine/furnish-room.ts` foi apagado. Atendentes sentam nas cadeiras de atendente e a fila usa marcas de fila e cadeiras de espera. Procedures novas: `items.setRole` e `items.placeDefaults`; sala nova e vazia ganha os móveis padrão ao salvar. Migration `20261102120000_orbita_station_furniture_items`. |
| 2026-11-04 | Spec 0139: galpão misto do NERP no 3D. Faixa azul com o produto fixo em cada endereço de picking, longarina do pulmão mais escura, seção "Picking" no painel (abaixo do mínimo, fora do lugar) e papel do endereço no painel do endereço. Contrato Galpão v1 com `role`, `fixedProductId`, mínimo e máximo nas células (opcionais). |
| 2026-11-04 | Sinalização do endereçamento no galpão (`engine/warehouse-signs.ts`): placa da rua em poste nas duas cabeceiras de cada rua, placa verde do prédio no alto de cada porta-palete (dos dois lados) e número do nível no montante. Só desenho, a partir do endereço do NERP. |
| 2026-11-04 | Spec 0138: editor da planta do galpão no Órbita (`components/nerp-plan-editor.tsx`, `engine/area-editor.ts`, `lib/plan-rect.ts`). Move, redimensiona, gira, cria e apaga áreas e a pista; grava no NERP pela porta da fonte (`salvarAreas` → `wms.saveAreas`), com versão por área contra conflito. Nada é guardado no Órbita. |
| 2026-11-04 | Visual game no Station (aprovado em mock): `components/station-game.css` (classes `sg-*`, cores como variáveis só na estação): barra de cima com botões de relevo e contagem, quadro da sala, painel do galpão com abas Galpão/Docas/Tarefas (docas saíram da janela solta para a aba), linhas com ponto luminoso e pílula, botões Encostar/Liberar/Abrir no NERP e popup do endereço com borda luminosa. |
| 2026-11-04 | Pessoas de roupa comum (spec 0142): `engine/character.ts` monta todo mundo com os modelos Quaternius Ultimate Modular Men/Women (CC0, `public/orbita-station/models/people/`, 8 GLB enxutos), 1,80 m; `lib/people-models.ts` diz o material da camisa de cada modelo; visual ganha `model` e `shirt` opcionais (antigos recebem modelo fixo pelas cores). Estúdio: modelo, cor da camisa, pele e cabelo. KayKit Adventurers e capacete Órbita removidos. |
| 2026-11-04 | Visão do avatar (spec 0141): botão do olho e tecla V alternam para a primeira pessoa (`engine/first-person.ts`: câmera a 1,65 m); ↑/↓ andam, ←/→ giram, arrastar olha em volta. Nomes só até 14 m. Docas na sala do galpão (spec 0140, `components/nerp-dock-panel.tsx`, rota `nerp-docks.ts`). |
| 2026-11-04 | Galpão espelhado do ERP (Armazém Carvalho): a placa de nível no porta-palete segue a máscara do galpão (`firstLevelNumber` em `domain/galpao-v1.ts`; `NIVEL0` = chão é o nível 0). Prédio com `rotation` 180 (pares do outro lado da rua) gira pelo centro como os demais. |
| 2026-11-04 | Rampa rebaixada das docas: o pátio desce 1,1 m na frente das docas (`dockPits` e `DOCK_PIT_*` em `layout/station-layout.ts`, `buildDockPit` em `engine/build-structure.ts`), com fundo plano de 12,5 m (até o bitruck), rampa de 8 m (16%), muros de arrimo, guarda-corpo e piso do pátio recortado em volta. O caminhão encosta no fundo com o baú no nível do galpão; para-choques no muro e aba do nivelador sobre o vão. O terreno cresce para caber o fosso, que é obstáculo para quem anda. Portas traseiras abertas com barras de trava. Doca com vão livre de 3,2 m (`DOCK_DOOR_HEIGHT`), acima da parede da sala, para passar o baú mais alto. Todo baú tem o piso na altura da doca. O nome da doca do NERP sai do piso e vai numa placa amarela na viga, nas duas faces. |
| 2026-11-04 | Caminhões da doca no tamanho real: cabine baixada (Quaternius CC0 nas leves; J-Toastie CC-BY nas pesadas e no cavalo da carreta, `engine/truck-cabs.ts`) e baú desenhado na medida interna padrão do tipo (`lib/truck-dimensions.ts`, `engine/real-truck.ts`), com eixos por tipo e portas traseiras abertas para o galpão. Os carros do Car Kit seguem só na Produção. A medida por veículo vem com a spec wms-p2b do NERP. |
| 2026-11-04 | Avatar em escala real: 1,80 m da sola ao capacete (`AVATAR_HEIGHT_M` em `engine/character.ts`), cabeça 45% e coxa alongada 35% sobre o KayKit; sentado a perna volta ao tamanho do pacote para caber nas cadeiras. |
| 2026-11-04 | Gêmeo digital P0–P2a (specs 0135, 0136, 0137): estado do dado e leitura só quando o galpão muda; ocorrências no galpão; fonte do galpão por port e adapter (`ports/fonte-do-galpao.ts`, `adapters/ponte-nerp.ts`, contrato `domain/galpao-v1.ts`) e operador real pelas tarefas do WMS (`engine/task-operators.ts`). |
| 2026-11-04 | Spec 0134, seção 8: docas de caminhão na parede da sala NERP (`plan.docks`, campos no editor, `buildDock` em `engine/build-structure.ts`) e um caminhão de ré por carga aberta no WMS do NERP (`engine/dock-trucks.ts`, campo `loads` do contrato), com painel dos pedidos e "Abrir no NERP". |
| 2026-11-03 | Spec 0134: sala **NERP · Galpão** (`nerp`). Desenha o galpão do WMS do NERP em escala real: porta-paletes, paletes e caixas no tamanho da caixa do produto, em `InstancedMesh` (`engine/nerp-warehouse.ts`). Na sala aparecem busca de produto (FEFO), indicadores de validade 15/30/60 e de estoque baixo, painel do endereço e calculadora de eficiência de espaço (`components/nerp-warehouse-overlay.tsx`, `lib/warehouse-efficiency.ts`). Leitura pela integração de Satélites (`src/http/nerp/wms`, rotas `orbitaStation.nerp.warehouses` e `orbitaStation.nerp.warehouse`). Sala NERP vai até 120 m de lado na planta livre. Botão "Girar em 3D" no canto (giro da câmera). Sem migration no Órbita. |
| 2026-11-03 | Spec 0134, ajustes: treliça lateral e trilho do nível do chão nos porta-paletes; etiqueta de endereço 20 × 8 cm com QR para o WMS do NERP em cada longarina (`engine/address-label-texture.ts`, `lib/code128.ts`); pino de localização só no endereço da busca; contorno pulsante na cor da validade; pinça do trackpad em toda a tela e zoom até 6×. |
| 2026-11-03 | Spec 0134, equipe e processo: equipamentos (empilhadeira, retrátil, manual, transpaleteira) e bancada de separação no Decorar, com as funções `equipment_operator` e `stock_worker` e a pessoa no item (`engine/warehouse-crew.ts`, avatar em `items.list`); pintura de piso das áreas da planta do NERP (faixa, nome, zebrado, setas do fluxo); busca do galpão por endereço. Porta-palete real (longarina por vão, travessas, sapatas, palete de madeira montado) e sala NERP travada no tamanho do galpão. |
| 2026-11-05 | Spec 0143: pontos por etapa do galpão. O NERP avisa cada etapa concluída (tarefa, carga carregada/entregue, compra recebida, ocorrência) em `POST /api/integrations/nerp/wms-step`, assinado, e o Órbita dá os pontos uma vez por etapa (`awardPoints` com `externalRef`, que agora também grava o `orgId`). Regras `wms_step_*` e `wms_daily_goal` na categoria "Galpão" do Space Points (`lib/warehouse-points.ts`). Meta de tarefas por pessoa por dia na sala NERP (`taskGoalPerDay`), escolhida no editor. Efeito no Station: moedas e aviso, confete na meta, chip de tarefas dourado e brilho sobre o boneco para os colegas (mensagem `spark` no LiveKit, `particles.sparkle`). Specs 0144 (pessoas vinculadas) escrita, sem código. |
| 2026-11-07 | Spec 0146, primeira fase (galpão indo para o Station do NERP). O `wms-step` aceita a meta do dia vinda do NERP (`taskGoalPerDay`). Rota nova `POST /api/integrations/nerp/station-points`, assinada: devolve o resumo de pontos de um membro da empresa da chave (`server/station-points-summary.ts`), para a barra do Station do NERP. |
| 2026-11-18 | Planta do terreno (spec 0147): `lib/site-settings.ts` (schema do `site` dentro de `rooms`, sem migration), `layout/site-structure.ts` (chanfro, alturas, pilares, cobertura em volta do muro), `engine/site-structure.ts` (chão, rua, muro, zinco, telhados, aço mesclado), portão com `width` e `side: "chamfer"`, `components/station-editor-site.tsx`, contêiner no catálogo. Verificação: `scripts/orbita-site-check.ts`. Ajustes do mesmo dia: portão para dentro (`chamfer.setback`, ponta da cobertura aparada por `coverClip`), piso da cobertura (`cover.floor`), zoom até a estação inteira e 3ª pessoa (`StationViewMode` `third`); rua pisável e portão sem travessa, ponto de chegada na planta (`rooms.spawn`, Terminal opcional), pilares W 8" em malha de 4 m; postos do tipo valeta e rampa de lavagem na Produção, setor sem piso (`plan.bare`), sala em formato de contêiner (`appearance.shell`). |
| 2026-11-19 | Régua (`engine/measure-tool.ts`): botão ao lado do zoom; dois cliques em qualquer superfície (chão, pilar, parede, telhado) desenham uma cota com o valor em metros, Shift no segundo clique mede só a altura, Esc desliga. Só na tela de quem mede, nada é gravado; até 12 medidas por vez. Evento `measure` do motor. |
| 2026-11-19 | Copiar e colar a estação entre empresas (spec 0148): "Copiar Órbita" baixa um arquivo com planta, móveis e quadros do Workspace (sem cartões, sem ids da empresa); "Colar Órbita" troca a estação inteira numa transação, recriando ou reaproveitando os quadros pelo nome, depois de baixar a estação atual como segurança. Rotas `stationPackage.copyPackage` e `pastePackage` (canEdit). Verificação: `scripts/orbita-package-check.ts`. |
