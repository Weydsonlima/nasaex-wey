---
id: 0147
titulo: Órbita Station 3D — planta do terreno (lote, muro, coberturas abertas e pilares)
dominio: orbita-station
status: implementada
autor: Weydson (com Claude)
criada: 2026-11-18
atualizada: 2026-11-18
branch: feature/W-orbita-station-atendentes-balcao-20261031
pr: —
peso: completa
---

# 0147 — Planta do terreno: lote, muro, coberturas abertas e pilares

## 1. Contexto

A Alpha Garage (oficina, cliente da consultoria) quer o espaço real dela no Station 3D, a partir de um croqui feito à mão: lote de 69 × 59 m, muro em volta, cobertura de 7 m encostada no muro, galpão central de 35 × 15 m, portão de 6 m no canto da frente, contêiner perto do portão e pátio de brita. Baias, elevadores e salas serão posicionados depois pelo próprio dono, com as ferramentas que já existem.

Hoje o Station não consegue desenhar isso:

- **O terreno sai das salas.** `resolveLayout` (`layout/station-layout.ts`) calcula o terreno pelo retângulo que envolve as salas da planta livre. Não há como dizer "o lote tem 69 × 59 m".
- **Só existem salas fechadas.** Toda sala tem paredes (`WALL_HEIGHT = 2`) e porta. Não há cobertura aberta, telhado, pilar, piso de brita ou calçamento.
- **Portão só no meio de um lado** (`gateSchema`: lado + deslocamento). Não há canto chanfrado.

O que já existe e é reaproveitado:

- **Onde guardar:** `orbita_stations.rooms` (Json validado com Zod em `lib/station-settings.ts`) já guarda as salas, os portões (`gates`) e os ajustes de veículos. A planta do terreno entra no mesmo objeto. **Sem tabela e sem migration.**
- **Quem grava:** `orbitaStation.updateStation` (`src/app/router/orbita-station/update-station.ts`), com a permissão de Master e o escopo da organização que já tem, e o controle de versão (`version`) contra gravação simultânea.
- **Portões e muro:** `buildStation` (`engine/build-structure.ts`) já levanta o muro do terreno e abre os portões.
- **Contêiner:** entra no catálogo de itens (`layout/decor-catalog.ts`) como item montado em código (`model: null`, spec 0131 D-14). O dono põe e move com o modo Decorar, como qualquer móvel.

## 2. Objetivo

O Master desenha o terreno real da empresa no Station — medida do lote, chão, muro, portões e coberturas abertas com pilares — e as salas e itens de sempre passam a ser postos dentro dele.

### Não-objetivos

- Posicionar baias, elevadores e salas da Alpha Garage: o dono faz depois, com o editor de salas (spec 0131) e o modo Decorar (spec 0118).
- Cálculo estrutural. Os pilares seguem a regra de distribuição desta spec; não há dimensionamento de perfil, carga ou fundação.
- Lote que não seja retângulo (com no máximo um canto chanfrado). Terreno em L, curvo ou com desnível fica para outra spec, se aparecer o caso.
- Telhado sobre sala fechada. As salas continuam com o acabamento de hoje.
- Criar a Alpha Garage por código. A planta dela é montada pelo editor e gravada como dado da organização dela (D-1).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A planta livre ganha um **terreno** opcional (`site`): largura e fundo do lote em metros inteiros (10 a 160 × 10 a 120, os limites de `PLAN_TERRAIN_MAX_*`). Com terreno, o lote é ele; sem terreno, vale a regra de hoje (envolve as salas). |
| RF-2 | Um canto do lote pode ser **chanfrado** (`chamfer`: canto `ne`/`nw`/`se`/`sw` e tamanho de 2 a 15 m). O muro corta o canto em diagonal. |
| RF-3 | **Chão** do lote: `brita`, `calcamento`, `concreto` ou `grama`. Fora do muro o motor desenha uma faixa de calçamento (a rua), só visual. |
| RF-4 | **Muro**: altura de 2 a 6 m (padrão 3 m), branco. Opção "fechar até o telhado em zinco": onde uma cobertura encosta no muro, o vão entre o topo do muro e o telhado é fechado com chapa de zinco. |
| RF-5 | **Portão no chanfro**: além dos lados, o portão pode ficar no canto chanfrado (`side: "chamfer"`), com a largura informada (padrão 6 m, máximo o tamanho do chanfro). |
| RF-6 | **Coberturas** (`covers`, até 12): retângulo na planta (`minX`, `minZ`, `sizeX`, `sizeZ`, em metros inteiros) com o tipo de telhado: `uma-agua` (lado alto `highSide`: `n`/`s`/`e`/`w`, normalmente o lado encostado no muro; cai para o lado oposto) ou `duas-aguas` (cumeeira no meio, ao longo do lado maior). Telhado em zinco. |
| RF-7 | **Cobertura encostada no muro todo** (atalho): um botão "Cobertura em volta do muro" cria quatro coberturas `uma-agua` com a profundidade escolhida (padrão 7 m), uma por lado, emendadas nos cantos e interrompidas no portão. Depois de criadas, são coberturas comuns e podem ser editadas uma a uma. |
| RF-8 | **Alturas e caimento** (D-3): beira baixa padrão 4,5 m e caimento padrão 10%, ambos editáveis por cobertura (beira de 3 a 8 m, caimento de 5% a 30%). A altura alta é calculada: na `uma-agua`, beira + profundidade × caimento; na `duas-aguas`, beira + meio vão × caimento. |
| RF-9 | **Pilares em perfil I**, gerados sozinhos (o Master não posiciona um por um): linhas de pilares recuadas 1,5 m de cada beira livre do telhado; ao longo de cada linha, vão máximo de 4,0 m, distribuído em partes iguais (D-4). Na `uma-agua`, a linha do lado do muro fica encostada no muro e segura o zinco do vão. |
| RF-10 | As **salas** da planta livre e os **itens** do modo Decorar continuam funcionando e podem ficar debaixo das coberturas. Sala fora do lote é marcada em vermelho na planta, como já acontece com salas sobrepostas (RF-34 da 0131). |
| RF-11 | **Colisão**: o avatar não atravessa muro nem pilar; passa debaixo das coberturas. |
| RF-14 | **Telhado na vista de cima**: o telhado em que o personagem está debaixo fica quase transparente; no mapa, todos ficam translúcidos; na visão do avatar ficam inteiros. Sem isso, a cobertura esconderia elevadores e carros. |
| RF-12 | **Contêiner** no catálogo de itens (categoria Oficina): 6,06 × 2,44 m (20 pés), montado em código, azul. Itens não têm cor própria; trocar a cor fica para quando houver pedido. |
| RF-13 | O editor mostra a planta vista de cima com o lote, o chanfro, os portões, as coberturas e os pilares, e os números (medidas, beira, altura alta, quantidade de pilares) de cada cobertura selecionada. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Pilares, vigas, terças, calhas e chapas do muro mesclados numa malha por material (como os itens de `trade-decor.ts`): a Alpha Garage gera cerca de 100 pilares e fica em uma chamada de desenho por material; cada telhado é uma malha própria para poder ficar transparente sozinho. |
| RNF-2 | Montar o terreno não pode deixar a abertura da estação mais lenta que 200 ms além do que é hoje, num celular médio. |
| RNF-3 | Estação gravada antes desta spec abre igual a hoje (sem `site`). Nenhuma conversão de dado. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um terreno de 69 × 59 m sem salas, quando a estação abre, então o muro tem exatamente 69 × 59 m por fora e o chão é de brita.
- [ ] **CA-2** — Dado o canto `se` chanfrado em 8 m com portão de 6 m no chanfro, quando a estação abre, então o muro corta o canto em diagonal, o portão fica no meio do chanfro e o avatar entra e sai por ele.
- [ ] **CA-3** — Dado "Cobertura em volta do muro" com 7 m, quando aplicado, então surgem quatro coberturas de uma água de 7 m de fundo, emendadas nos cantos, sem cobrir o portão.
- [ ] **CA-4** — Dada uma cobertura `uma-agua` de 7 m com beira 4,5 m e caimento 10%, então a altura junto ao muro é 5,2 m, a beira baixa fica do lado do pátio e o vão entre o muro de 3 m e o telhado é fechado com zinco.
- [ ] **CA-5** — Dado o galpão `duas-aguas` de 35 × 15 m com beira 4,5 m e caimento 10%, então a cumeeira corre ao longo dos 35 m a 5,25 m de altura.
- [ ] **CA-6** — Dado o galpão de 35 × 15 m, então há duas linhas de pilares a 1,5 m das beiras de 35 m (12 m entre as linhas), com 9 pilares cada (8 vãos de 4,0 m, os pilares das pontas a 1,5 m das empenas): 18 pilares.
- [ ] **CA-7** — Dada uma linha de pilares de 64 m, então os vãos têm exatamente 4,0 m (17 pilares). Dada uma linha de 10 m, então os vãos são de 3,33 m. Nenhum vão passa de 4,0 m.
- [ ] **CA-8** — Dada uma estação gravada antes desta spec, quando abre, então fica igual a antes (mesmo terreno, mesmo muro, mesmos portões).
- [ ] **CA-9** — Dado um usuário de outra organização, quando envia `updateStation` com o id da estação da Alpha Garage, então recebe erro e nada é gravado (escopo de organização que já existe, conferido com teste).
- [ ] **CA-10** — Dado um pedido com lote de 500 m ou 200 coberturas, quando enviado, então o Zod recusa com mensagem em português e nada é gravado.
- [ ] **CA-11** — Dado o contêiner posto pelo modo Decorar debaixo da cobertura, então ele aparece com 6,06 × 2,44 m e o avatar não o atravessa.
- [ ] **CA-12** — Dada a planta da Alpha Garage (seção 11), quando o dono abre a estação, então o espaço confere com o croqui: lote, portão no canto, cobertura de 7 m em volta, galpão central no centro do lote e brita no pátio.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Estação sem `site` (todas as de hoje) | Terreno calculado pelas salas, como hoje (RNF-3). |
| CB-2 | Sala ou item posto fora do lote depois de diminuir o lote | Sala marcada em vermelho e gravação recusada com mensagem; item fica escondido e avisado (`decorHidden`, já existe). Nada é apagado. |
| CB-3 | Duas coberturas sobrepostas | Recusado com mensagem. A "Cobertura em volta do muro" já sai sem sobreposição: faixas de cima e de baixo de ponta a ponta, laterais entre elas. |
| CB-4 | Cobertura `uma-agua` que não encosta em nenhum muro | Permitida (puxadinho solto): o motor põe as duas linhas de pilares recuadas 1,5 m, sem zinco de vão. |
| CB-5 | Linha de pilares menor que 3 m (cobertura estreita) | Uma linha de pilares só, no meio, com vãos de até 4 m. |
| CB-6 | Portão no chanfro maior que o chanfro | Zod recusa: "o portão não cabe no canto". |
| CB-7 | Terreno sem Terminal de Chegada | Mantém a regra de hoje: a estação precisa de exatamente um Terminal (o avatar nasce nele). |
| CB-8 | Dois Masters editando a planta ao mesmo tempo | O controle de versão que já existe (`version`) devolve CONFLICT para o segundo. |
| CB-9 | Sala de Produção (elevadores) debaixo da cobertura | Funciona como hoje. A sala continua com paredes; a opção de sala sem paredes, se o dono pedir, é outra spec. |
| CB-10 | Celular fraco com muitos pilares | Malha mesclada (RNF-1). |

## 6. Decisões de design

### D-1 — Planta da Alpha Garage é dado, não código

- **Escolha:** o recurso é genérico (qualquer empresa desenha o terreno dela). A Alpha Garage é montada pelo editor e gravada na organização dela.
- **Descartada:** um modelo fixo "alpha-garage" em `station-templates.ts`. Seria um `if` por cliente no código: toda oficina nova dependeria de dev.
- **Consequência:** sai um pouco mais de trabalho agora (editor do terreno), mas a próxima oficina não custa nada.

### D-2 — Terreno no mesmo Json da planta, sem tabela

- **Escolha:** `site` dentro de `orbita_stations.rooms`, validado por Zod.
- **Por que Json aqui:** é configuração livre do desenho, lida inteira e nunca filtrada, somada ou ordenada pelo banco — o caso em que Json é aceito (S3 do CLAUDE.md). Os portões e as salas já vivem nele.
- **Descartadas:** tabela `OrbitaStationCover` (cada cobertura não tem ciclo de vida próprio nem é consultada sozinha); coluna nova `site Json` (dividiria a planta em dois campos com o mesmo controle de versão).
- **Consequência:** sem migration; o Zod é a única barreira de tamanho (CA-10).

### D-3 — Alturas e caimento padrão

- **Caimento 10%.** Para telha de aço trapezoidal (o "zinco" de cobertura), os fabricantes pedem no mínimo entre 5% e 10%, conforme o perfil e o comprimento da água, em linha com a NBR 14514. Adotamos 10%: atende qualquer perfil comum nas águas desta obra (7 m e 7,5 m) e evita retorno de água com vento.
- **Beira baixa 4,5 m.** Um elevador automotivo de duas colunas levanta o carro a cerca de 1,9 m; com um utilitário de 1,9 m de altura em cima, o conjunto chega perto de 4,0 m. 4,5 m dá folga para a oficina usar elevador em qualquer ponto debaixo da cobertura.
- **Água da cobertura do muro cai para o pátio**, não para o muro: a calha fica do lado de dentro, sem jogar água no vizinho nem na rua.
- **Resultado na Alpha Garage:** cobertura de 7 m vai de 4,5 m (pátio) a 5,2 m (muro); galpão 35 × 15 m com beira 4,5 m e cumeeira 5,25 m; vão de zinco acima do muro de 3,0 a 5,2 m.
- **Editável** por cobertura (RF-8): se o engenheiro da obra definir outro valor, o dono troca.

### D-4 — Regra dos pilares

- **Escolha:** pilares recuados 1,5 m das beiras livres; ao longo da linha, **vão máximo de 4,0 m em partes iguais** (número de vãos = comprimento útil ÷ 4, arredondado para cima). Linha de 64 m dá 16 vãos de 4,0 m; linha de 10 m dá 3 vãos de 3,33 m.
- **Descartada:** vão sempre exato de 4,0 m com a sobra numa ponta. Deixaria o último pilar fora do recuo de 1,5 m ou com balanço diferente em cada ponta.
- **A confirmar com o dono:** se a obra real usa vão exato de 4,0 m, troca-se a regra; o restante desta spec não muda.

### D-5 — Zinco do vão acima do muro como chapa ondulada vertical

- **Escolha:** o fechamento entre o topo do muro e o telhado é desenhado como chapa de zinco ondulada, na vertical, presa na linha de pilares do muro.
- **A confirmar:** "calandrado" pode ser chapa curvada (arco). Se for, o fechamento vira uma faixa curva; só muda a peça desenhada.

## 7. Impacto

- [ ] Schema / migration — **não**: o terreno entra no Json `rooms` que já existe.
- [x] Procedures oRPC — `updateStation` passa a aceitar `site` no mesmo contrato (campo opcional); `getStation` devolve.
- [ ] Realtime — não.
- [ ] Automações (Inngest) — não.
- [ ] Env vars novas — não.
- [ ] Breaking change — não (RNF-3).
- [x] Documentação — `docs/orbita-station-overview.md` (etapa nova na tabela, API do motor, changelog).

Arquivos principais: `lib/station-settings.ts` (schema `siteSchema`), `layout/station-layout.ts` (terreno pelo lote, chanfro, portão no chanfro), `layout/site-structure.ts` (novo, funções puras: coberturas, alturas, pilares), `engine/site-structure.ts` (novo, Three.js: telhado, zinco, pilares I, chão), `engine/build-structure.ts` (muro chanfrado e altura do muro), `components/station-editor-plan.tsx` (editor do terreno), `layout/decor-catalog.ts` (contêiner).

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1 a CA-8, CA-10, CB-3, CB-6, RF-10 | automatizado | `pnpm tsx scripts/orbita-site-check.ts` (o projeto ainda não tem runner de teste, Regra 20). Todos passam. |
| CA-9 | automatizado | Chamada de `updateStation` com sessão de outra organização. |
| CA-1, CA-2, CA-3, CA-8, CA-11, CA-12 | manual | Abrir `/orbita-station` com a estação da Alpha Garage e com uma estação antiga, conferir medidas pela planta do editor e andar com o avatar. |

## 9. Riscos e rollback

- **Risco:** muitos pilares e chapas pesarem no celular. Mitigação: `InstancedMesh` (RNF-1), medir antes de entregar.
- **Risco:** o croqui ter sido mal lido (portão no canto, cobertura nos quatro lados). Mitigação: planta conferida com o dono antes do código (seção 11) e editável depois.
- **Rollback:** reverter o PR. O `z.object` de hoje descarta campo desconhecido, então estações com `site` gravado voltam a abrir com o terreno calculado pelas salas. O `site` some na próxima gravação feita pelo editor antigo.

## 10. Segurança de dados

- Grava pela procedure que já existe, com a permissão de Master e o escopo `organizationId` dela (CA-9). Nenhuma rota nova.
- O terreno não tem dado pessoal nem de cliente: só medidas e tipos.
- Limites no Zod (lote, quantidade de coberturas, alturas) impedem que um pedido montado à mão trave a estação de todos os colegas (CA-10).

## 11. Planta da Alpha Garage (dado a montar pelo editor)

Lido do croqui do dono em 2026-11-18 e conferido com ele na conversa.

| Item | Valor |
| --- | --- |
| Lote | 69 m (fundo e frente) × 59 m (laterais) |
| Canto chanfrado | Canto da frente onde ficam portão e contêiner; tamanho a ajustar para o portão caber |
| Portão | 6 m, no chanfro, uso "Pessoas e veículos" |
| Chão | Brita no pátio; calçamento nas duas ruas e brita na frente do portão (faixas externas, só visual) |
| Muro | 3 m, branco, fechado em zinco até o telhado onde há cobertura |
| Cobertura em volta do muro | 7 m de fundo, uma água para o pátio, beira 4,5 m, alta 5,2 m |
| Galpão central | 35 × 15 m, duas águas, cumeeira ao longo dos 35 m (paralela à frente de 69 m), beira 4,5 m, cumeeira 5,25 m, no centro do lote. Folga até as coberturas do muro: 10 m nas laterais, 15 m na frente e no fundo |
| Contêiner | 20 pés, na cobertura do lado direito, junto ao portão |
| Baias, elevadores, salas | O dono posiciona depois |

## 12. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-11-18 | Weydson (com Claude) | Criada a partir do croqui da Alpha Garage. Galpão central corrigido pelo dono de 13 × 12 m para 35 × 15 m. |
| 2026-11-18 | Weydson (com Claude) | Implementada. Mudanças: RNF-1 usa malha mesclada em vez de `InstancedMesh`; contêiner com cor fixa (RF-12); sobreposição de coberturas sempre recusada (CB-3); RF-14 (telhado transparente na vista de cima). No canto chanfrado, as faixas em volta do muro param a 7 m do canto, deixando o quadrado do portão aberto. |
| 2026-11-18 | Weydson (com Claude) | Ajustes pedidos pelo dono depois de ver em 3D. (1) Portão para dentro: `chamfer.setback` transforma o canto do lote num recuo de paredes retas e põe o portão na diagonal do fundo dele (na Alpha Garage: portão de 6 m, recuo de 7 m). As coberturas que chegam no recuo terminam retas na parede dele (`coverClip`), fechadas com muro e zinco: são as duas pontas ao lado do portão. `chamfer.size` passou a aceitar decimal. CA-11. Três leituras erradas do croqui foram feitas e desfeitas no mesmo dia (recuo com paredinhas, portão no canto de fora, corredor na diagonal até a rua). (2) `cover.floor`: piso próprio debaixo de uma cobertura (concreto sob o galpão central, sobre a brita). (3) Zoom da vista de cima afasta até caber a estação inteira. (4) Visão em 3ª pessoa, além da 1ª (spec 0141): o V e o botão do olho passam por cima → 1ª → 3ª. |
| 2026-11-18 | Weydson (com Claude) | Segunda rodada de ajustes do dono. (1) No terreno com muro o portão é só o vão: sem travessa, batentes nem faixa no chão. A rua calçada é pisável até a borda e se passa pelo vão do portão (CA-13). (2) Ponto de chegada: `rooms.spawn` escolhe na planta onde o personagem aparece; com ele o Terminal de Chegada é opcional e a planta livre com terreno pode não ter sala (CA-14). (3) Viga e calha 8 cm abaixo da telha: encostadas, apareciam como riscos no telhado. (4) Pilares em perfil W 8" 200 × 19,3 (203 × 102 mm) e em malha: além do vão de 4 m ao longo da cobertura, linhas a mais na largura para o vão ficar o mais perto de 4 m (galpão de 15 m: 4 linhas). D-4 muda: nas faixas de 7 m a largura fica num vão só de 5,2 m, para não pôr pilar no meio das baias. CA-6 atualizado (36 pilares). |
| 2026-11-18 | Weydson (com Claude) | Encontro dos telhados nos cantos: na cobertura em volta do muro as quatro faixas vão até os cantos e, nos cantos sem portão, são cortadas na linha do canto do muro ao canto de dentro (`miterClips`), onde as telhas das duas se encontram. Vale para quaisquer duas coberturas de uma água que cheguem no mesmo canto, uma em cada muro. Piso de concreto em todas as coberturas da Alpha Garage. |
| 2026-11-18 | Weydson (com Claude) | Setores da Alpha Garage montados como dado (D-1), sem código novo: quadro "Oficina Alpha Garage" no Workspace (22 colunas, uma por posto) e 9 áreas de Produção abertas na planta: Pátio, Mecânica Leve (4 elevadores), Elétrica, Bomba, Câmbio e Pintura na cobertura do fundo; Mecânica Pesada (2 valetas) na cobertura da esquerda; Galpão de Pesados (8 boxes) no galpão central; Lavagem (2 vagas) na cobertura da frente. Os postos ficam no meio dos vãos entre pilares. Ferramentaria com móveis do catálogo e segundo contêiner. Faltam as peças novas: valeta, rampa de lavagem, cabine de pintura, ônibus e contêiner-escritório. |
| 2026-11-18 | Weydson (com Claude) | Valeta: novo tipo de posto da sala de Produção (`stationStyle: "pit"`, spec 0131). O fosso (5,4 × 0,9 × 1,45 m, com escada e faixa amarela) sai da configuração da sala (`servicePits`), fura o piso do lote, o piso da cobertura e o casco, e barra quem anda. Limites: a sala precisa de piso "Sem piso" (o piso da sala cobriria o fosso) e o fosso só fura o concreto da cobertura quando cabe inteiro debaixo dela. Mecânica Pesada da Alpha Garage passou a usar. |
| 2026-11-18 | Weydson (com Claude) | Setores no tamanho exato das coberturas, como o dono desenhou no editor: área aberta de Produção aceita fundo a partir de 6 m (`minRoomDepth(kind, isOpenArea)`; era 12 m, o que impedia salvar um setor de 7 m). Posto com lugar escolhido aparece mesmo acima da capacidade da largura (`shownStationColumns`): o galpão de 35 m guarda os 8 boxes. |
| 2026-11-18 | Weydson (com Claude) | (1) Setor sem piso: `plan.bare` numa área aberta tira o piso, o casco e o meio-fio da sala; fica o chão do terreno e uma mancha da cor do setor acende e apaga quando alguém entra. Opção no painel da sala, abaixo de "Área aberta". Com isso a valeta aparece (antes o piso da sala a cobria). (2) Rampa de lavagem: tipo de posto `ramp` (spec 0131), dois trilhos de aço a 0,85 m com subida do lado da porta; o veículo sobe e desce conforme a distância ao meio da rampa. Lavagem da Alpha Garage passou a usar. |
| 2026-11-18 | Weydson (com Claude) | (1) Sala em formato de contêiner: `appearance.shell: "container"` (spec 0131). Qualquer tipo de sala fechada vira um contêiner de 6 × 3 m: chapa ondulada na cor da parede, longarinas e cantos de aço, sem casco, porta de pessoa de 1,6 m (a largura da porta passou a morar em `DoorLayout.width`). O mínimo de 6 m de lado continua para salas comuns (`refineFreePlan`). Contêiner nasce sem móveis padrão. Na Alpha Garage, os dois contêineres-móvel deram lugar a três áreas: Recepção e Comercial, Administração e Financeiro, Sala VIP e Reunião. (2) Piso da cobertura baixou para 8 mm acima do lote: a 3 cm ele ficava na altura das marcações de vaga e as duas superfícies piscavam. |
| 2026-11-18 | Weydson (com Claude) | Contêiner refeito pelos modelos do dono: teto de chapa que some com o personagem dentro e no mapa (`RoofVisual.margin`); frente escolhida em `appearance.front` — `sliding` (porta de vidro de correr de 2,2 m com caixilho escuro e a folha de chapa estacionada no trilho de fora) ou `glass` (parede da porta toda de vidro, as duas folhas do meio abrem); longarinas e cantos na cor do contêiner; `plan.doorOffset` desloca a porta principal do meio da parede. Na Alpha Garage os três ficaram encostados em fila: dois verdes com porta de correr e a Sala VIP branca com frente de vidro. |
| 2026-11-18 | Weydson (com Claude) | Teste de veículos realistas (pedido do dono, que achou o Car Kit infantil): Hilux no tipo `suv` e cavalo Scania no tipo `truck`, baixados do 3D Warehouse em Collada e convertidos fora do projeto para GLB de ~50 mil triângulos e 2,4 a 3 MB cada (`REALISTIC_FILES` em `vehicle-library.ts`; sem o arquivo, o tipo volta ao Car Kit). Ficam com os materiais próprios; a cor do cartão pinta a malha `body`; sem o capô aberto no elevador. Pendências: licença do 3D Warehouse não é CC0 (ver CREDITS.txt) e precisa ser conferida antes de produção; faltam sedã, van e ônibus; tamanho no mundo segue o do Car Kit. |
| 2026-11-18 | Weydson (com Claude) | Teste de veículos realistas desfeito: reduzidos a 15% dos triângulos e sem textura, a Hilux e o Scania ficaram amassados e manchados. Os arquivos saíram e `REALISTIC_FILES` ficou vazio (o Car Kit voltou). O caminho de carga de modelo realista continua no código para a próxima tentativa, com modelos que já venham prontos em GLB. |
| 2026-11-18 | Weydson (com Claude) | Veículos realistas, segunda tentativa: modelos do Sketchfab já em GLB, com textura e feitos para tempo real (CC BY, créditos em CREDITS.txt). Sedã, hatch, SUV, picape e van saem do "Generic passenger car pack" (um arquivo por carro, ~550 kB e ~6 mil triângulos); caminhão e baú são os LCT 3000 (2,2 MB); ônibus é o Generic Town Bus (2,9 MB). Tipos novos de veículo: `pickup` e `bus`. Sem conversão destrutiva: só separar o pacote, endireitar e passar a textura para WebP de até 1024 px. Limites: a cor do cartão não pinta esses modelos (a pintura está na textura), o trator e o caminhão de carroceria continuam do Car Kit, e o tamanho no mundo segue a escala antiga. |
| 2026-11-18 | Weydson (com Claude) | Padrão de pintura das paredes: `site.paint` (cor da parede, cor e altura da faixa de baixo). O muro leva a cor por dentro e por fora, com a faixa nas duas faces; o fechamento de zinco acima do muro é pintado só por dentro (por fora segue zinco natural); os contêineres do terreno levam a mesma faixa. Teto nenhum é pintado (o do contêiner fica zinco natural). Alpha Garage: branco com faixa azul de 1 m; os três contêineres passaram a brancos. |
| 2026-11-18 | Weydson (com Claude) | (1) Largura da calçada: `site.streetWidth` (1 a 12 m; ausente = 6 m), com campo no editor. Alpha Garage: 3 m. (2) Placas do terreno: `site.signs` (até 8), do tipo `wall` (imagem na parede, a marca) ou `totem` (poste com a placa dos dois lados). A imagem é só arquivo de `public/orbita-station/signs/` (endereço de fora é recusado); a proporção vem da imagem. Sem tela de edição ainda: as placas entram como dado. Alpha Garage: a marca nas duas paredes ao lado do portão e o totem de 6 m (Bosch Service, Car Service, Alpha Garage) na calçada, com imagens geradas do vetor da marca. |
| 2026-11-18 | Weydson (com Claude) | Padronização Bosch Car Service na Alpha Garage, pelo manual "Bosch Car Service Ready Reckoner" (cores Teal 0/48/75, Blue 76/144/205, Red 226/0/21). Novo tipo de placa `label` (texto branco sobre cor, desenhado em canvas, sem arquivo) e limite de 24 placas. Dado da Alpha Garage: faixa da parede no azul da marca, emblema Bosch Service ao lado da marca nas duas paredes da entrada, pilone na cor Teal no lugar do totem de três placas e 12 placas de sinalização interna (setores, contêineres e banheiros). Não aplicado: uniforme, veículos adesivados, quadros de parede, bandeiras e papelaria. Emblema e pilone são redesenhos aproximados, não os arquivos oficiais da Bosch. |
| 2026-11-18 | Weydson (com Claude) | Uniforme por sala de Produção: `workerShirt` (spec 0131) põe quem trabalha nos postos no modelo de operário, com a camisa na cor escolhida, inclusive a pessoa ligada ao posto. Campo no editor da sala. Alpha Garage: polo no Teal da Bosch em todos os setores. Limite: os modelos de pessoa só deixam pintar a camisa; a calça fica a do modelo. |
| 2026-11-18 | Weydson (com Claude) | (1) Sala em alvenaria: `appearance.shell: "masonry"` (parede lisa pintada na cor do terreno, com a faixa, sem teto nem longarinas) e `appearance.height` (altura da parede do módulo). As paredes viradas para a câmera somem com o personagem dentro e no mapa, pelo mesmo mecanismo dos telhados. Módulo com "Sem piso" fica direto no chão do terreno. O editor troca a caixa "Formato de contêiner" pela escolha "Formato da sala". (2) Peças novas no catálogo (Sala): mesa de refeitório com bancos, balcão com micro-ondas e bebedouro. (3) Uniforme passa a usar o modelo de camiseta: o de operário trazia colete e capacete, que o dono pediu para tirar. (4) Alpha Garage: Refeitório e Descanso de 7 × 14 m, fechado em alvenaria, na cobertura da esquerda. |
| 2026-11-18 | Weydson (com Claude) | Veículos em tamanho real (`TARGET_LENGTH`): sedã 4,9 m, hatch 3,9, SUV 5,2, picape 5,8, van 5,2, caminhões 5,9 a 6,5, ônibus 11, trator 4,2 (antes ~25% menores). O hatch passou a usar o carro compacto do pacote. Ajustes que vêm junto, em `production-layout.ts`: postos mais longe do fundo (3,4 m), vagas de espera para 6 m de comprimento (espaçamento 6,2 m, fileiras a 7,6 e 10,2 m, faixa livre de 4,5 m em frente à porta), rampa de lavagem e cabine de pintura mais compridas. Efeito em outras estações: salas de Produção passam a ter menos vagas de espera por fileira. Alpha Garage: postos da cobertura do fundo e da Lavagem reposicionados para o veículo não entrar na parede. |
| 2026-11-18 | Weydson (com Claude) | Tipo de veículo `tow` (reboque de plataforma, 7 m): o reboque do "Generic civil service vehicles pack", com a pintura amarela trocada por branco, a faixa da cabine em marinho e a marca da Alpha Garage nas duas portas. Cartões com "guincho", "reboque" ou "plataforma" no nome usam esse modelo. Dívida: o arquivo leva a marca de um cliente e é servido para todas as empresas; o certo é a marca vir da empresa (ou o reboque sair sem marca) antes de ir para produção. |
| 2026-11-18 | Weydson (com Claude) | (1) Cabine de pintura com estufa: tipo de posto `booth` (spec 0131): painéis brancos, teto translúcido com luminárias, portas abertas para a entrada do veículo, piso gradeado, estufa e chaminé em cima; o pintor anda por dentro. Pintura da Alpha Garage passou a usar. (2) Frente de contêiner `solid`: porta lisa de 1,2 m. Banheiro da Alpha Garage: módulo branco de 3 × 4 m ao lado da Sala VIP, tipo de sala `restroom`, com cabines e pia do catálogo. (3) Chapa pintada com onda mais clara: o branco saía cinza por causa da sombra da textura do zinco. |
