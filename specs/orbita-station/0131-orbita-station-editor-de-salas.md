---
id: 0131
titulo: Órbita Station 3D — editor de salas e uma sala de chat por número
dominio: orbita-station
status: em-revisao
autor: Weydson (com Claude)
criada: 2026-10-31
atualizada: 2026-11-01
branch: feature/W-orbita-station-atendentes-balcao-20261031
pr: —
peso: completa
---

# 0131 — Editor de salas e uma sala de chat por número

## 1. Contexto

Hoje a estação vem de um de 8 modelos fixos (`layout/station-templates.ts`): duas fileiras de salas, cada uma com tipo e largura. O Master só escolhe o modelo e renomeia as salas (`orbita_stations.template_key` e `room_names`). Há uma sala de NasaChat só, que mistura os leads de todos os funis.

O dono do produto quer uma sala de chat **por número de WhatsApp ativo** da empresa, que todos veem mas onde só entra quem participa do funil daquele número. Entre as três soluções apresentadas (automático, editor, ala anexa), escolheu o **editor de salas**: o Master monta a estação.

O que já existe e é reaproveitado:

- **Número ↔ funil:** `WhatsAppInstance.trackingId` é único. Uma sala "por número" é uma sala ligada a um funil com número conectado. Sem tabela de vínculo.
- **Quem participa:** `TrackingParticipant`, o mesmo escopo da fila (spec 0121).
- **Porta trancada:** o motor já tranca sala pela permissão do módulo (spec 0120); passa a trancar também por funil.
- **Item fora da estação:** o motor já avisa quando um item de decoração caiu fora do piso (`decorHidden`, spec 0118 RF-15). Redimensionar não apaga item.
- **Montagem do layout:** `resolveLayout` já monta as salas a partir de listas `[tipo, largura, nome]`. O editor só troca a origem das listas.

## 2. Objetivo

O Master monta a estação da empresa: escolhe um modelo para começar, adiciona, tira, reordena e redimensiona salas em cada fileira e liga cada sala de chat a um número. Cada sala de chat mostra só a fila e os atendentes do seu número.

### Não-objetivos

- Formas de sala diferentes de retângulo.
- (Revisto em 2026-11-01: arrastar salas, mais de duas fileiras e mudar o fundo das salas passaram a ser objetivo; ver seção 12.)

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | O editor da estação (só com **Editar** em `orbita-station`) mostra as duas fileiras como listas. Cada sala tem tipo, nome, largura e, se for de chat, o número. |
| RF-2 | É possível adicionar sala ao fim de uma fileira, tirar, subir/descer na fileira e passar para a outra fileira. |
| RF-3 | Largura em três tamanhos: Pequena, Média e Grande, com os metros por tipo definidos no código (ex.: chat 12/16/24). |
| RF-4 | "Começar de um modelo" copia as fileiras de um dos 8 modelos para o editor, que continua editável. |
| RF-5 | Sala de chat tem um seletor com os números da empresa (`WhatsAppInstance` ativos, com o nome do funil e o número). Pode ficar "Todos os funis", que é o comportamento de hoje. |
| RF-6 | Todos veem todas as salas. A porta de uma sala de chat ligada a um número só abre para quem participa do funil dele (`TrackingParticipant`) **e** tem **Ver** no chat. |
| RF-7 | Cada sala de chat mostra a fila, os atendentes e os guichês só do funil dela (specs 0121 e 0130 por sala). A de "Todos os funis" continua com todos os funis da pessoa. |
| RF-8 | O nome na porta de uma sala ligada a número é, por padrão, o nome do funil; o Master pode renomear. |
| RF-9 | Salvar muda a estação de todos os membros na próxima leitura; quem estiver dentro de uma sala que deixou de existir volta ao Terminal (comportamento atual de `setStation`). |
| RF-10 | Itens de decoração que caírem fora do piso novo não são apagados: ficam guardados e o Master vê o aviso de "itens fora da estação" (comportamento atual). |

### Não-funcionais

- **RNF-1 (segurança):** a lista de números no editor só sai para quem tem **Editar** na estação. A fila de uma sala de chat só sai do servidor para quem participa daquele funil, com o escopo de `organizationId`. Um `trackingId` de outra empresa salvo na estação é ignorado na leitura.
- **RNF-2 (limites):** no máximo 8 salas por fileira, exatamente 1 Terminal (é onde todos chegam), largura total da fileira até 140 m. Validado no servidor.
- **RNF-3 (volume):** a leitura dos indicadores passa a agrupar por funil; as consultas continuam com `take` fixo por sala, no máximo 16 salas.

## 4. Critérios de aceite

- [ ] **CA-1** — Dado o Master no editor, quando adiciona uma sala de chat Grande ligada ao número do funil "Vendas" e salva, então todos os membros veem a sala nova com o nome "Vendas".
- [ ] **CA-2** — Dado um membro que não participa do funil "Vendas", quando chega à porta dessa sala, então ela está trancada; a sala "Todos os funis" continua aberta para ele.
- [ ] **CA-3** — Dado um lead esperando no funil "Vendas", então ele aparece só na sala ligada a "Vendas", não nas outras salas de chat ligadas a outros números.
- [ ] **CA-4** — Dado um item de decoração numa sala que foi tirada, quando o Master salva, então o item some da cena e aparece no aviso de itens fora da estação, sem ser apagado.
- [ ] **CA-5** — Dada uma estação salva com duas salas Terminal, ou com 9 salas numa fileira, então o servidor recusa com mensagem clara.
- [ ] **CA-6** — Dado um usuário sem **Editar**, então o editor não aparece e a lista de números não é enviada.

## 5. Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-1 | Estação antiga (só `template_key`) | Lida como hoje: as fileiras vêm do modelo. A primeira gravação no editor passa a guardar as fileiras. |
| CB-2 | Número desconectado ou apagado depois de ligado a uma sala | A sala continua, ligada ao funil; se o funil foi apagado, vira "Todos os funis". |
| CB-3 | Dois Masters salvando ao mesmo tempo | O segundo recebe conflito de versão (comportamento atual de `updateStation`). |
| CB-4 | Duas salas ligadas ao mesmo número | Permitido; as duas mostram a mesma fila (aviso no editor). |
| CB-5 | Empresa sem número conectado | O seletor mostra só "Todos os funis". |

## 6. Decisões de design

### D-1 — Fileiras guardadas numa coluna `Json` de `orbita_stations`, não numa tabela

Nova coluna `rooms Json?` com `{ top: Room[], bottom: Room[] }`, onde `Room = { kind, size, name?, trackingId? }`, validada por Zod na leitura e na gravação (como `room_names` hoje).

- **Por que não tabela:** as salas só existem como parte da estação, são lidas e gravadas sempre juntas, em ordem, e nunca consultadas sozinhas (S4, item 2). É configuração livre do usuário, o caso aceito para `Json` no S3.
- **Custo aceito:** `trackingId` dentro do `Json` não tem chave estrangeira. A leitura descarta o que não pertence à empresa (RNF-1) e trata funil apagado (CB-2).
- **`room_names` e `template_key`:** continuam para estações que nunca usaram o editor (CB-1). Quando todas tiverem `rooms`, uma migration separada remove as duas colunas (S9).

### D-2 — Tamanho em três passos, não metros livres

Metros livres pediriam regra de encaixe para cada móvel em cada largura. Três tamanhos por tipo, já usados pelos modelos, mantêm os móveis testados.

### D-3 — Indicadores por sala de chat

`getRoomIndicators` passa a devolver `chatRooms: { roomKey, trackingId | null, waiting…, attendants…, servingLeads… }[]`, calculado por funil. O motor desenha fila, balcão e guichês por sala.

## 7. Impacto

- **Schema:** 1 coluna nova (`orbita_stations.rooms`), migration só aditiva.
- **Servidor:** `getStation` (fileiras e acesso por funil), `updateStation` (fileiras validadas), `getRoomIndicators` (por sala), `decor-items` (valida com o layout novo).
- **Motor:** `resolveLayout` a partir das fileiras; fila e balcão por sala; porta trancada por funil.
- **Interface:** editor da estação com as listas.
- **Docs:** `docs/orbita-station-overview.md`.

## 8. Plano de testes

Script `scripts/orbita-station-0131-check.ts` sobre a validação das fileiras (CA-5), o descarte de `trackingId` de outra empresa (RNF-1) e a separação da fila por funil (CA-3). Os demais CAs conferidos na tela.

## 9. Riscos e rollback

- **Decoração:** salas que mudam de tamanho deixam itens fora do piso; mitigado pelo aviso existente (RF-10).
- **Estação comprida:** limite de 8 salas por fileira (RNF-2).
- **Rollback:** reverter o PR; a coluna `rooms` fica sem uso e as estações voltam ao modelo.

## 11. Caso de referência: ALPHA GARAGE (oficina)

O dono do produto pediu que a estação mostre a produção real de uma empresa, com o desenho da empresa servindo de alinhamento entre os setores. A referência é a ALPHA GARAGE (produção), estudada em 2026-10-31 só por leitura.

### 11.1 Como o processo está montado hoje

| Etapa do processo | Onde está no ÓRBITA |
| --- | --- |
| Chegada e atendimento | Funil **1.ATENDIMENTO** ("Início de atendimento / Checklist e O.S"), com etapas por setor: Robô, Mecânica Leve, Mecânica Pesada, Estética Automotiva, Funilaria/Pintura, Reboque, Agendamento, Em Negociação, Checklist Inicial, Finalizados, Repescagem. Chat pelo WhatsApp do funil. |
| Produção dos carros | Workspace **PRODUÇÃO VEÍCULOS LEVES**: Diagnóstico → **uma coluna por mecânico** (Feitosa, Ednilson, Orlando, Neto, Elias, Cleidon) → Conferência Final → Fechamento → Entrega. Cada cartão é um veículo ("MODELO - PLACA"), com foto e o **checklist** (resposta de formulário) ligado. |
| Peças | Funil **ESTOQUE E COMPRAS**: Pedido Aberto → Em Andamento → Peça Recebida. |
| Execução e entrega | Funil **EXECUÇÃO E FECHAMENTO**: Montagem → Teste → Limpeza → Conferência → Pronto → Entregue. |
| Apoio | Funis **FINANCEIRO**, **RECURSOS HUMANOS**, **JURÍDICO**, **ARQUIVADOS** e **ATENDIMENTO INICIAL** (sem etapas). Workspace **ACOMPANHAMENTO** (checklist interno e reuniões de processo). |

### 11.2 Achados que mudam o desenho

- **Os mecânicos não são usuários da plataforma.** Eles existem como **colunas** do workspace; nenhum dos seis nomes está entre os membros. "Um avatar por usuário" não cobre a oficina hoje.
- **O veículo é o cartão**, e o mecânico é a coluna onde o cartão está. Mover o cartão de coluna é o registro real de "quem está com qual carro".
- **Mecânica pesada não tem workspace.** Existe só como etapa do funil de atendimento; a sala de pesados ficaria vazia sem um workspace próprio (ou sem usar a etapa do funil).

### 11.3 Requisitos que entram por causa deste caso

| ID | Requisito |
| --- | --- |
| RF-11 | Novo tipo de sala **Produção**: a sala **é um workspace**, escolhido no editor (como a de chat se liga a um número). |
| RF-12 | Cada coluna de trabalho do workspace vira um **elevador numerado** (1, 2, 3…, na ordem das colunas), com uma placa "Elevador 1 · Feitosa" (número + nome da coluna). O Master marca no editor quais colunas são **pátio de entrada** (ex.: Diagnóstico) e quais são **saída** (ex.: Conferência Final, Fechamento, Entrega). |
| RF-13 | **Carro no elevador:** o primeiro cartão aberto da coluna (pela ordem do workspace) fica em cima do elevador, com o mesmo número do elevador pintado. |
| RF-14 | **Pátio:** os demais cartões da coluna esperam no pátio da sala com o número do elevador para onde vão; os cartões do pátio de entrada esperam sem número ("aguardando diagnóstico"). Quando o cartão sobe na fila da coluna, o carro anda do pátio até o elevador. Os cartões das colunas de saída ficam na vaga de saída, perto da porta. |
| RF-15 | **Mecânico:** ao lado de cada elevador fica o trabalhador da coluna: o avatar do usuário ligado à coluna no editor; sem usuário, um personagem com o nome da coluna (mecânico sem conta). Elevador sem carro: mecânico parado ao lado do elevador vazio. |
| RF-16 | Clicar num carro abre o painel do cartão: título ("MODELO"), elevador e mecânico, há quanto tempo está na coluna, checklist ligado e o botão "Abrir no workspace". A placa só aparece no painel, para membros do workspace. |
| RF-17 | A porta da sala de Produção abre para membros do workspace (mesma regra do workspace). Etiqueta, placa e painel do carro só para quem entra. |
| RF-18 | O que a sala desenha nos postos sai de uma escolha no editor: **Carros**, **Caminhões e tratores** ou **Cargas** (caixas e paletes, para transportadora). Os nomes também são da empresa: posto ("Elevador", "Box", "Doca"), quem trabalha ("Mecânico", "Conferente"), onde aguardam e onde saem. |

| RF-19 | **Etiqueta do carro**, perto dele: número do elevador · veículo · cor · cliente · mecânico (ex.: "2 · Fiat Bravo prata · Maria S. · Ednilson"). Veículo, cliente e placa vêm do **checklist** ligado ao cartão ("Veículo (marca/modelo/ano)", "Nome do cliente", "Placa"); sem checklist, do título do cartão e do lead. Cliente abreviado como na fila (spec 0121). |
| RF-20 | **Placa no carro**, na frente e na traseira, onde fica num carro de verdade; repetida no painel do carro (legível em qualquer zoom). |
| RF-21 | **Cor:** o carro 3D é pintado na cor do campo "Cor" do checklist. O checklist da ALPHA GARAGE ainda não tem esse campo; sem ele, o carro sai numa cor neutra e a etiqueta omite a cor. |

**Visto no checklist da ALPHA GARAGE ("1 - CHECKLIST INICIAL", 2026-10-31):** O.S Nº, Data, Nome do cliente, Telefone, Veículo (marca/modelo/ano), Como nos descobriu, Fotos, Km, Placa, O que fazer, Por que fazer, Sugestão, Checklist de conferência (rápido / veículo no chão / veículo no elevador), Responsável pelo preenchimento. Sem campo de cor. O nome do lead no cartão estava "Sem nome": o nome do cliente confiável é o do checklist.

**Revisão de 2026-10-31 (genérico, sem nada de oficina no código):**

| ID | Requisito |
| --- | --- |
| RF-22 | Cada coluna do workspace mora numa sala de Produção, como **posto** (com quem trabalha nele) ou **espera**; uma coluna fica numa sala só. Quando o cartão muda de coluna, o veículo sai pela porta de uma sala e entra na outra pelo corredor. |
| RF-23 | O posto aparece como **elevador**, **vaga no piso** (lavagem, conferência) ou **mesa** (recepção, O.S.); na mesa a pessoa fica sentada e o cartão aparece como ficha, sem o veículo. Posto sem cartão não tem ninguém. |
| RF-24 | Na planta do editor, arrastar uma sala muda o lugar (inclusive para o outro lado do corredor) e puxar a alça muda a largura (6 a 40 m). |
| RF-25 | Quem edita a estação muda, pelo painel do veículo, a posição do cartão na coluna (a mesma ordem do workspace) e o modelo (título do cartão). A cor continua vindo do campo "Cor" do checklist. |
| RF-26 | O lugar do veículo e o responsável vêm do workspace; os gestos de quem trabalha são ilustrativos, e o painel diz isso. |

### 11.4 Desenho proposto da estação da ALPHA GARAGE

- **Fileira de cima:** Terminal · NasaChat "1.ATENDIMENTO" (número do atendimento) · Recepção/Checklist · Estoque e Compras · Financeiro.
- **Fileira de baixo:** Produção **Leves** (workspace PRODUÇÃO VEÍCULOS LEVES: pátio de entrada = Diagnóstico; elevadores 1 a 6 = Feitosa, Ednilson, Orlando, Neto, Elias, Cleidon; saída = Conferência Final, Fechamento, Entrega) Grande · Produção **Pesados** (workspace a criar) Grande · Estética e Funilaria · Conferência e Entrega · RH e Jurídico.

### 11.5 Custos e pendências deste caso

- **Modelos 3D de veículos** (carro, caminhão, trator): pacote novo de modelos CC0 (ex.: Kenney Car Kit), servido de `public/orbita-station/models`. Precisa de revisão de licença e de peso da página.
- **Sem tabela nova:** colunas, cartões e membros já existem; a ligação sala ↔ workspace e coluna ↔ usuário fica nas fileiras da estação (D-1).
- **Decisão da empresa, não de código:** criar o workspace de pesados e, se quiser avatares reais, dar conta aos mecânicos. Sem isso, a oficina aparece com os nomes das colunas.

## 12. Planta livre (revisão de 2026-11-01)

O dono do produto desenhou a ALPHA GARAGE sobre a foto de satélite (12 áreas: Entrada, Estacionamento, Recepção/Checklist, Comercial, Veículo Leve, três galpões de Veículo Pesado, Higienização, Lanternagem, Sala VIP e Administração). Esse desenho não cabe em "salas acima e abaixo do corredor": os galpões ficam em blocos, há pátio aberto entre eles e a entrada é pela rua, do lado. Quanto mais a estação se parece com o lugar real, menos o time precisa aprender para entender o processo.

Esta seção substitui três não-objetivos da seção 2: arrastar salas, mais de duas fileiras e profundidade fixa. Formas que não são retângulo continuam fora.

### 12.1 O que já existe e é reaproveitado

- **Caminho com desvio:** `layout/path-finding.ts` já faz A* numa grade de 0,4 m sobre o piso. Passa a montar a grade a partir dos retângulos das salas, e não do corredor.
- **Planta do editor:** a planta arrastável da RF-24 já move e redimensiona as salas. Passa a mover nos dois eixos e a puxar a largura e o fundo.
- **Fileiras guardadas em `Json`** (D-1). A planta livre acrescenta campos às mesmas salas, sem tabela e sem coluna nova.
- **Aviso de itens fora da estação** (RF-10), para a decoração que cair fora do piso.

### 12.2 Requisitos

| ID | Requisito |
| --- | --- |
| RF-27 | O editor tem dois modos: **Fileiras** (o de hoje) e **Planta livre**. "Desenhar livre" converte as fileiras atuais em retângulos nas mesmas posições, e a estação continua igual até o Master mexer. Voltar para Fileiras é possível e descarta as posições, com confirmação. |
| RF-28 | Na planta livre, cada sala é um retângulo que se arrasta para qualquer lugar do terreno e se redimensiona na largura e no fundo, encaixando numa grade de 1 m. As medidas aparecem em metros enquanto se arrasta. |
| RF-29 | **Portas:** cada sala tem de 1 a 3 portas, cada uma num lado (em cima, embaixo, esquerda, direita). A principal fica no meio da parede; as extras, numa posição ao longo dela. Todas têm 3 m, a mesma de hoje, por onde o veículo também passa. |
| RF-30 | **A sala se vira para a primeira porta:** os móveis, os postos e as filas são montados com a "frente" no lado da primeira porta e o "fundo" do lado oposto, como hoje. Uma sala com a porta à direita sai girada 90°, com o mesmo arranjo. |
| RF-31 | **Área aberta:** qualquer sala pode ser marcada "sem parede" (pátio, estacionamento, entrada). Fica com piso de pátio, sem parede e sem teto; quem passa entra e sai por qualquer lado. Uma área aberta de Produção funciona como as outras (vagas de espera, postos no piso). |
| RF-32 | **Terreno:** o espaço fora das salas é pátio por onde todos andam. O terreno é o retângulo que envolve todas as salas, com 4 m de margem. |
| RF-33 | **Caminhos:** pessoas e veículos vão de uma sala a outra pelo menor caminho, saindo e entrando pelas portas e desviando de paredes, móveis e veículos parados. O veículo usa uma grade com folga da largura dele, para não raspar em parede nem passar entre carros (regra da RF-22). |
| RF-34 | **Validação ao salvar:** salas não se sobrepõem; toda sala tem ao menos uma porta alcançável a partir do Terminal; nenhuma porta abre de frente para a parede de outra sala, a menos de 1,5 m. O editor marca em vermelho a sala com problema e diz o motivo ("porta bloqueada pela Administração"). |
| RF-35 | **Decoração acompanha a sala:** ao mover uma sala, os itens de decoração dentro dela mudam de lugar junto. Ao diminuir a sala, o que ficar fora do piso vai para o aviso de itens fora da estação, sem ser apagado (RF-10). |
| RF-36 | **Mapa e câmera:** o mapa da estação desenha a planta livre como ela é, com os nomes das salas, e a câmera enquadra o terreno inteiro. |

### 12.3 Não-funcionais

- **RNF-4 (limites):** até 24 salas; cada sala entre 4 e 40 m de largura e de fundo, com mínimo por tipo (ex.: chat com fundo ≥ 10 m para caber a fila); terreno até 160 × 120 m. Validado no servidor.
- **RNF-5 (desempenho):** a grade de caminhos é montada a cada busca, com os móveis pintados direto nela; uma busca leva de 8 a 20 ms numa estação de 10 salas e só acontece num clique ou quando um cartão muda de sala. Com 40 veículos e 30 pessoas andando, a estação mantém 50 quadros por segundo num notebook comum.
- **RNF-6 (segurança):** a planta não muda quem entra em cada sala. A porta trancada por funil (RF-6) e por workspace (RF-17) continua valendo em todas as portas da sala. Salvar continua exigindo **Editar** na estação, com escopo de `organizationId`.

### 12.4 Critérios de aceite

- [ ] **CA-7** — Dada uma estação em fileiras, quando o Master clica em "Desenhar livre" e salva sem mexer, então a estação de todos os membros fica igual à de antes.
- [ ] **CA-8** — Dado o Master na planta livre, quando arrasta a Recepção para o lado da Entrada e põe a porta à direita, então a sala aparece no lugar novo, com o balcão virado para a porta, e o avatar chega até ela pelo pátio.
- [ ] **CA-9** — Dado um cartão que passa da coluna do Leve para a da Higienização, então o veículo sai pela porta larga do Leve, atravessa o pátio sem passar por dentro de outra sala e entra na Higienização.
- [ ] **CA-10** — Dadas duas salas sobrepostas, ou uma sala sem porta alcançável, então o editor marca a sala, não deixa salvar, e o servidor também recusa.
- [ ] **CA-11** — Dado um item de decoração na Sala VIP, quando o Master move a Sala VIP 10 m e salva, então o item continua no mesmo lugar dentro dela.
- [ ] **CA-12** — Dada a planta da ALPHA GARAGE da seção 12.5 montada no editor, então os 12 setores aparecem na mesma disposição do desenho do dono do produto.

### 12.5 Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-6 | Estação antiga, sem posições | Continua em fileiras (CB-1). Nada muda até o Master escolher "Desenhar livre". |
| CB-7 | Sala diminuída e os postos não cabem | Como hoje: aparecem os postos que cabem, e o editor avisa quantos ficaram de fora (`stationCapacity`). |
| CB-8 | Pessoa dentro de uma sala que mudou de lugar | Na próxima leitura, volta ao Terminal (RF-9). |
| CB-9 | Caminho impossível durante o jogo (porta trancada no único caminho) | A pessoa para na porta trancada e vê o aviso de sala trancada; o veículo não é bloqueado por permissão, só por parede. |
| CB-10 | Duas salas de Produção sem pátio entre elas | Permitido se as portas não se bloqueiam (RF-34); o veículo passa de porta a porta. |

### 12.6 Decisões de design

**D-4 — Posições nos mesmos objetos de sala, não em outra estrutura.** Cada sala ganha `plan?: { x, z, width, depth, doors: { side, offset }[], open?: boolean }`, e a estação ganha `mode: "rows" | "free"`. Sem `plan`, a sala segue a fileira (CB-6). Uma lista só de salas evita duas fontes da verdade sobre a mesma sala.

**D-5 — Só retângulos alinhados aos eixos.** Os galpões tortos do desenho (7 e 8) viram retângulos aproximados. Polígono livre pediria colisão, piso, parede e encaixe de móveis para qualquer forma, cerca de três vezes o trabalho, e quase não ajuda a entender o processo. O giro de 90° sai da porta (RF-30), sem campo de rotação.

**D-6 — Um caminho só, para pessoas e veículos.** Em vez de rotas de corredor para pessoas (`planRouteToRoom`, `doorWaypoints`) e outra para veículos (`production-floor`), os dois usam `findPath` sobre a grade da planta; o veículo usa uma grade com folga maior. As rotas de corredor são apagadas no mesmo PR (S9). No modo Fileiras a grade é montada a partir das fileiras convertidas, então existe um motor só, não dois.

**D-7 — Decoração acompanha a sala no servidor.** `updateStation` compara o retângulo antigo e o novo de cada sala e desloca, na mesma transação, os itens que estavam dentro dela. Assim o item não depende de o editor ter feito a conta.

### 12.7 Planta proposta da ALPHA GARAGE

A rua fica à direita e a entrada é pelo lado; os números são os do desenho do dono do produto.

| Nº | Setor | Na estação |
| --- | --- | --- |
| 1 | Entrada | Área aberta, com o **Terminal** junto: é onde todos chegam. |
| 2 | Estacionamento | Área aberta de Produção: espera de Conferência e Entrega. |
| 3 | Recepção / Checklist | Produção com postos de mesa (Diagnóstico, Aelson). |
| 4 | Comercial | Chat do funil 1.ATENDIMENTO, ou Produção com mesa para O.S. e cotação (Vanusa). Decisão da empresa. |
| 5 | Veículo Leve | Produção com elevadores (uma coluna por mecânico). |
| 6, 7, 8 | Veículo Pesado | Três salas de Produção, cada uma com as suas colunas do workspace de pesados (a criar, 11.5). |
| 9 | Higienização / Limpeza | Produção com vagas no piso. |
| 10 | Lanternagem | Produção com vagas no piso. |
| 11 | Sala VIP (espera) | Sala comum de espera, com sofás. |
| 12 | Administração | Sala comum (Financeiro, RH, Jurídico). |

### 12.8 Impacto

- **Schema:** nenhum. Só campos novos dentro de `orbita_stations.rooms`, validados por Zod.
- **Layout (sem Three.js):** `station-layout.ts` passa a montar as salas pelos retângulos, com frente e fundo pela porta; `path-finding.ts` monta a grade pela planta; `room-furniture.ts`, `production-layout.ts` e `decor-placement.ts` passam a trabalhar em coordenadas da sala (girada pela porta).
- **Motor:** paredes com portas em qualquer lado, área aberta, terreno, câmera e mapa; rotas de pessoas e veículos por `findPath`.
- **Servidor:** `updateStation` valida a planta (RF-34, RNF-4) e desloca a decoração (D-7).
- **Interface:** planta do editor com arraste nos dois eixos, alças de largura e fundo, portas e marca de problema.
- **Docs:** `docs/orbita-station-overview.md`.

### 12.9 Plano de testes

`scripts/orbita-station-0131-check.ts` ganha casos para a validação da planta (CA-10), a conversão de fileiras para planta sem mudar as posições (CA-7) e o deslocamento da decoração (CA-11). CA-8, CA-9 e CA-12 conferidos na tela, com a planta da ALPHA GARAGE montada numa empresa de teste.

### 12.10 Riscos e rollback

- **É a maior mudança desde o editor de salas:** toca montagem das salas, móveis, caminhos e editor. Mitigação: o modo Fileiras passa pelo mesmo motor e é conferido primeiro; uma estação em fileiras precisa sair idêntica (CA-7).
- **Móveis em sala girada:** todo móvel passa a ser posicionado em coordenadas da sala. Um móvel esquecido aparece fora do lugar só em sala girada; a conferência visual cobre os 6 tipos de sala nos 4 lados de porta.
- **Desempenho do A\*** com muitos veículos: grade montada uma vez, caminho calculado só quando o cartão muda de coluna (RNF-5).
- **Rollback:** reverter o PR. Estações salvas na planta livre voltam a ser lidas em fileiras, porque o campo `plan` passa a ser ignorado (CB-6).

## 13. Aparência, entradas do terreno, posto e veículo clicáveis, visual de jogo (revisão de 2026-11-01)

Depois de usar a planta livre, o dono do produto pediu cinco coisas: um painel mais limpo, com mais personalização das salas; definir por onde clientes e veículos entram no terreno; configurar elevador e veículo clicando neles; mover o veículo de setor pela estação; e painéis com cara de jogo.

### 13.1 O que já existe e é reaproveitado

- **Configuração da sala no `Json` da estação** (D-1). Aparência, entradas e ajustes de posto entram como campos novos nas mesmas salas, sem tabela.
- **`columnUserIds`:** quem trabalha em cada posto já existe; o painel do posto só o edita.
- **Caminhos:** `findPath` para pessoas e `findVehiclePath` para veículos (seção 12). A entrada do terreno vira mais um ponto de partida e de chegada.
- **Mover o cartão:** `action.reorder` já muda o cartão de coluna e dispara os gatilhos do workspace. O "Ir para setor" usa a mesma regra de ordem e de gatilhos (S5), extraída para um helper, sem uma segunda versão.
- **Painel lateral** (`station-side-panel.tsx`) e painel do veículo (`car-panel.tsx`).

### 13.2 Requisitos

| ID | Requisito |
| --- | --- |
| RF-37 | **Painel do editor enxuto:** na planta livre, a lista de salas sai do painel. A ficha da sala (tipo, nome, número ou workspace, portas, aparência) aparece só quando a sala é escolhida na planta. "Adicionar sala" continua. |
| RF-38 | **Aparência da sala:** cor da parede, cor do piso, tipo de piso (quadriculado, tábuas, bolinhas, liso ou **sem piso**, quando aparece o pátio) e onde o nome da sala aparece: **no piso**, **na parede do fundo** ou em lugar nenhum. Sem escolha, fica como hoje (cores do tipo de sala). |
| RF-39 | **Entradas do terreno:** na borda do terreno, a empresa marca de 1 a 4 entradas, cada uma num lado e numa posição, para **pessoas**, **veículos** ou **os dois**. Na estação aparecem como um portão no muro do terreno. Sem entrada marcada, fica como hoje (o cliente surge na porta da sala). |
| RF-40 | **Cliente chega e sai pela entrada:** lead novo na fila de uma sala de chat surge na entrada de pessoas mais perto e anda até a sala; quando sai (atendido ou fora da fila), anda até a entrada e some. Ao abrir a estação, quem já está na fila aparece direto no lugar, sem desfile. |
| RF-41 | **Veículo chega e sai pela entrada:** cartão novo numa coluna de sala de Produção faz o veículo entrar pela entrada de veículos e dirigir até a vaga; cartão que sai de todas as salas (fechado, arquivado ou numa coluna fora das salas) dirige até a entrada e some. Ao abrir a estação, os veículos aparecem direto no lugar. |
| RF-42 | **Posto clicável:** clicar no posto (elevador, vaga ou mesa) ou na placa dele abre o painel lateral com nome do posto (substitui "Elevador 2"), cor, giro (0°, 90°, 180°, 270°) e a pessoa vinculada (`columnUserIds`). Só quem edita a estação muda; os demais veem. |
| RF-43 | **Painel do veículo:** tipo (sedã, SUV, hatch, van, caminhão, caminhão de carroceria, baú, trator), cor e um ícone de alerta quando o cartão tem descrição no workspace; tocar no ícone mostra a descrição. Tipo e cor escolhidos aqui mandam sobre o que veio do checklist. **Não** tem giro: quem decide o giro é a vaga ou o posto (D-9). |
| RF-44 | **Menu do veículo:** clicar no veículo mostra "Ir para setor" (lista das salas de Produção), "Mover de status" (lista das colunas do workspace) e "Abrir O.S." (o checklist do cartão, ou o cartão no workspace quando não há checklist). "Ir para setor" põe o cartão no fim da primeira coluna de espera daquela sala (sem espera, na primeira coluna de posto) e o veículo dirige até lá pelo pátio (RF-33). |
| RF-45 | **Visual de jogo:** painel lateral, painel do veículo, painel do posto, menu do veículo e editor ganham o estilo de jogo das referências: vidro escuro, borda com brilho, título em selo no topo, números grandes e botões arredondados. Só visual: nenhuma regra muda. |

### 13.3 Segurança

- **RNF-7:** mudar aparência, entradas, posto e tipo/cor do veículo exige **Editar** na estação, com escopo de `organizationId`, como o resto do editor.
- **RNF-8:** "Ir para setor" e "Mover de status" mexem no workspace de verdade. Só **membro do workspace** do cartão pode, conferido no servidor (o mesmo filtro de `getProductionCard`), e a coluna destino precisa ser do mesmo workspace. Quem não é membro não vê os itens do menu.
- **RNF-9:** a descrição do cartão só sai do servidor para membro do workspace (mesma regra do painel do veículo hoje).

### 13.4 Critérios de aceite

- [ ] **CA-13** — Dada uma sala escolhida na planta, quando o Master troca o piso para "tábuas" verde e põe o nome "no piso", então a sala aparece assim para todos e as demais salas não mudam.
- [ ] **CA-14** — Dada uma entrada de pessoas marcada embaixo, quando um lead novo entra na fila do chat, então ele surge no portão e anda até a sala; ao sair da fila, volta ao portão e some.
- [ ] **CA-15** — Dada uma entrada de veículos, quando um cartão é criado na coluna de espera da Recepção, então o veículo entra pelo portão e dirige até a vaga; ao fechar o cartão, sai pelo portão.
- [ ] **CA-16** — Dado o Master clicando no elevador 2, quando muda o nome para "Box rápido", gira 90° e vincula a Carla, então a placa mostra "Box rápido · Carla" e o veículo fica girado no posto.
- [ ] **CA-17** — Dado um membro do workspace, quando escolhe "Ir para setor → Higienização" no veículo, então o cartão vai para a coluna de espera da Higienização no workspace e o veículo dirige até lá.
- [ ] **CA-18** — Dado alguém que não é membro do workspace, então o menu do veículo não tem "Ir para setor" nem "Mover de status", e a chamada direta ao servidor é recusada.

### 13.5 Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-11 | Estação em fileiras | Entradas do terreno não se aplicam (não há muro): o cliente segue surgindo na porta. A aparência das salas vale nos dois modos. |
| CB-12 | Entrada de veículos que não alcança uma sala de Produção | O editor avisa como as portas bloqueadas (RF-34); o veículo usa o caminho de reserva. |
| CB-13 | Ajuste de tipo/cor de um cartão que saiu do workspace | O ajuste é apagado na próxima gravação de ajuste (D-8). |
| CB-14 | Posto girado que não cabe na sala | O giro de 90° troca largura e fundo do posto; se não couber, o editor avisa e o giro não é salvo. |
| CB-15 | Dois cliques em "Ir para setor" | A mesma coluna destino: o segundo não muda nada (idempotente pela coluna). |

### 13.6 Decisões de design

**D-8 — Tipo e cor do veículo guardados na estação, presos ao cartão.** O cartão do workspace não tem campo para tipo nem cor, e criar campos no workspace inteiro para uma tela não compensa (S4). A estação guarda `vehicleOverrides: { [cardId]: { model?, color? } }`, até 500 entradas; a cada gravação, entradas de cartões que não estão mais abertos num workspace ligado são apagadas. **Custo aceito:** é dado do cartão fora do cartão; se o produto ganhar campos personalizados no workspace, o ajuste migra para lá e este campo sai (S9).

**D-9 — Veículo sem giro manual.** O giro vem da vaga ou do posto; um giro manual seria desfeito na primeira vez que o veículo andasse. O posto tem giro (RF-42), e o veículo nele acompanha.

**D-10 — "Ir para setor" reaproveita a regra de mover cartão.** A ordem no fim da coluna, o registro de atividade e os gatilhos do workspace saem de um helper extraído de `action.reorder`, usado pelos dois. Uma procedure nova da estação (`orbitaStation.moveCard`) só acrescenta a conferência de membro do workspace (RNF-8) e a escolha da coluna pela sala.

**D-11 — Visual de jogo com tokens do tema.** Os componentes `GamePanel`, `GameBadge` e `GameButton` (em `components/game-ui.tsx`) usam os tokens do design system e um brilho por variável CSS; nada de cor fixa (regra `orbita/no-hardcoded-color`).

### 13.7 Impacto

- **Schema:** nenhum. Campos novos no `Json` de `orbita_stations.rooms`: `appearance` por sala, `gates` e `vehicleOverrides` na estação, `stationOverrides` por sala de Produção.
- **Servidor:** `updateStation` (validação e poda de `vehicleOverrides`), `orbitaStation.moveCard` (novo, RNF-8), descrição do cartão em `getProductionCard`.
- **Motor:** aparência no `build-structure.ts`; portões e chegada/saída em `chat-room-scene.ts` e `production-floor.ts`; clique no posto e no veículo; giro do posto.
- **Interface:** editor (ficha da sala só na escolha, aparência, entradas), painel do posto, painel e menu do veículo, `game-ui.tsx`.
- **Inngest:** nenhuma função nova.

### 13.8 Plano de testes

CA-13 a CA-18 conferidos na tela na GOTHAN CODEX. CA-18 também com chamada direta ao servidor como usuário sem acesso ao workspace.

### 13.9 Riscos e rollback

- **Desfile ao abrir:** se a regra "só anima o que apareceu depois da primeira leitura" falhar, todo mundo entra pelo portão a cada recarga. Coberto pelo CA-14 com recarga da página.
- **Mover cartão pela estação** é uma escrita real no workspace; por isso só para membro (RNF-8) e pelo mesmo caminho do workspace (D-10).
- **Rollback:** reverter o PR; os campos novos no `Json` passam a ser ignorados.

## 14. Elevador mais fácil de achar, mecânico trabalhando e decoração por ramo (revisão de 2026-11-01)

O dono do produto não achou onde adicionar um elevador. Pediu também mecânicos com mais movimento, com móveis de ferramentas por perto e ferramenta na mão, e abas novas em "Decorar a estação" com acessórios de cada ramo: Oficina, Depósito e Supermercado.

### 14.1 O que já existe e é reaproveitado

- **Elevador = coluna do workspace** marcada como posto numa sala de Produção (RF-22). Continua assim: o número de elevadores é o número de colunas de trabalho, e a estação nunca mostra um elevador que o workspace não tem.
- **Catálogo da decoração** (`layout/decor-catalog.ts`, spec 0118) e a tabela `OrbitaStationItem`. O item guarda só `itemKey`, posição e giro, então item novo é linha no catálogo, sem migration.
- **Personagem com encaixe na mão** (`handslot.r` no modelo KayKit) e animações `Interact`, `Use_Item` e `PickUp` já carregadas em `animations-0.glb`.
- **Rotina do trabalhador** no `production-floor.ts`, com pontos de parada em volta do posto. A rotina nova acrescenta pontos e animações; não cria um segundo sistema.
- **Postos montados em código** (elevador, vaga e mesa, com `primitives.ts`): os itens novos seguem o mesmo jeito.

### 14.2 Requisitos

| ID | Requisito |
| --- | --- |
| RF-46 | **Elevador fácil de achar:** no editor, a opção de papel da coluna mostra o nome do posto da sala ("Elevador", "Vaga", "Mesa" ou o nome escolhido em "Nome do posto") em vez de "Posto". Acima da lista de colunas aparece a dica "Cada coluna marcada como Elevador vira um elevador na sala". Sem nenhuma coluna marcada, a sala mostra esse aviso. |
| RF-47 | **Carrinho de ferramentas do posto:** todo posto do tipo elevador ganha um carrinho de ferramentas ao lado. Ele faz parte do posto: muda de lugar e gira junto com ele (RF-42) e não aparece em "Decorar". |
| RF-48 | **Mecânico trabalhando:** com veículo no posto, o mecânico segura uma ferramenta (chave inglesa) na mão e repete o ciclo: vai ao lado do veículo e trabalha (`Interact`), vai ao carrinho e pega uma ferramenta (`PickUp`), vai para baixo ou para a frente do veículo e trabalha (`Use_Item`). Com o posto vazio, guarda a ferramenta e fica parado ao lado do carrinho. Ele nunca atravessa as colunas do elevador (seção 13). |
| RF-49 | **Abas por ramo em "Decorar a estação":** entram as abas **Oficina**, **Depósito** e **Supermercado**, além das que já existem. |
| RF-50 | **Itens da Oficina:** suporte de ferramentas de parede, bancada com morsa, carrinho de ferramentas, pilha de pneus, compressor e macaco hidráulico. |
| RF-51 | **Itens do Depósito:** palete vazio e palete com carga de 1 a 3 níveis, nos tamanhos PBR (1,0 × 1,2 m), quadrado (1,2 × 1,2 m) e meio palete (0,8 × 1,2 m); estante porta-palete; empilhadeira; mesa de escritório e caixas empilhadas. |
| RF-52 | **Itens do Supermercado:** gôndola, gôndola de ponta, caixa registradora com esteira, carrinho de compras, cesta e geladeira vertical. |
| RF-53 | **Aba sugerida pela sala:** ao abrir "Decorar", a primeira aba é a do ramo da sala onde a pessoa está: Produção de cargas abre o Depósito, Produção de veículos abre a Oficina e o Comercial abre o Supermercado. Fora delas, a Sala de estar de sempre. As outras abas continuam à mão. |
| RF-54 | **Decoração dentro da Produção:** antes a sala de Produção inteira era reservada. Agora ficam livres só a volta de cada posto e o corredor dos veículos da porta até os postos; o resto do piso aceita decoração. Vaga de espera coberta por um item deixa de receber veículo (D-16). Sala salva no formato antigo, sem o papel das colunas, continua toda reservada. |

### 14.3 Segurança

- **RNF-10:** nada muda: pôr, mover e tirar decoração segue a permissão de hoje (spec 0118), com escopo de `organizationId`. O servidor só aceita `itemKey` que existe no catálogo.

### 14.4 Critérios de aceite

- [ ] **CA-19** — Dada uma sala de Produção com posto "Elevador", quando o Master abre a ficha da sala, então a lista de colunas oferece "Elevador" e mostra a dica; ao marcar uma coluna, um elevador novo aparece na sala.
- [ ] **CA-20** — Dado um veículo num elevador, então o mecânico anda entre o veículo e o carrinho com a chave na mão, trabalhando; quando o veículo sai, ele para ao lado do carrinho sem a ferramenta.
- [ ] **CA-21** — Dado o Master movendo ou girando um elevador, então o carrinho de ferramentas vai junto e fica ao lado dele.
- [ ] **CA-22** — Dado o Master em "Decorar a estação", quando escolhe a aba Depósito e põe um "Palete PBR com 2 níveis", então o palete aparece no piso para todos com 1,0 × 1,2 m e duas camadas de carga.
- [ ] **CA-23** — Dado o Master decorando dentro da sala Veículo Leve, então a aba Oficina abre primeiro.

### 14.5 Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-16 | Sala sem espaço para o carrinho ao lado do posto | O carrinho fica do lado com mais espaço; se nenhum couber, ele não é desenhado e o mecânico pega a ferramenta no próprio posto. |
| CB-17 | Posto do tipo vaga ou mesa | Sem carrinho e sem ferramenta na mão: a rotina de hoje continua (a mesa tem o responsável sentado). |
| CB-18 | Item de decoração aposentado no futuro | Segue a regra da spec 0118 (`retired`): continua desenhado onde já foi posto e some da lista. |
| CB-19 | Muitos itens da mesma aba | O limite de itens por estação da spec 0118 vale para todas as abas juntas. |

### 14.6 Decisões de design

**D-12 — Elevador não entra em "Decorar".** Um elevador de enfeite nunca recebe veículo e mostraria uma oficina diferente do workspace. O caminho continua sendo marcar a coluna; o que muda é deixar esse caminho claro (RF-46). Criar a coluna no workspace direto pela estação fica fora: seria escrever no workspace por uma segunda porta (S5).

**D-13 — Palete em tamanhos fixos, não medida livre.** Medida digitada exigiria duas colunas novas em `OrbitaStationItem` (migration) e conferência de encaixe para cada tamanho. Os três tamanhos padrão de palete no Brasil cobrem a maioria dos depósitos, e cada combinação de tamanho e níveis vira um item do catálogo. Se aparecer um cliente que precise de outra medida, a decisão é revista com esse caso na mão.

**D-14 — Itens novos montados em código.** O catálogo hoje só aceita arquivos `.glb`. Os itens de ramo são montados com `primitives.ts`, no mesmo estilo dos postos: sem arquivo novo, sem licença nova e com cores do tema. O catálogo ganha um tipo de item "montado", com uma função que devolve o objeto 3D; os itens `.glb` de hoje não mudam.

**D-16 — Vaga de espera cede para a decoração.** Reservar também as vagas de espera deixava quase nada livre numa oficina cheia, justo onde o suporte de ferramentas faz sentido. A empresa decide: item posto em cima de uma vaga tira aquela vaga da fila de espera, e os veículos usam as outras. **Custo aceito:** com muitas vagas cobertas, sobram menos lugares de espera no desenho; a regra de quem não cabe é a de sempre. Os postos e o corredor da porta continuam reservados, porque mudam com o workspace e os veículos passam por ali.

**D-15 — Carrinho do posto não é decoração.** Ele nasce, se move e some com o posto. Como item de decoração, ficaria para trás quando o posto mudasse de lugar e o mecânico teria de procurá-lo.

### 14.7 Impacto

- **Schema:** nenhum. Nada de migration (D-13).
- **Servidor:** nenhum código novo; a lista aceita de `itemKey` vem do catálogo.
- **Motor:** carrinho e rotina do mecânico no `production-floor.ts`; ferramenta no encaixe da mão em `character.ts`; itens montados num arquivo novo do motor (`engine/trade-decor.ts`), chamado pelo `decor-layer.ts`.
- **Interface:** rótulo e dica no `station-editor-production.tsx`; abas e aba sugerida no `decor-panel.tsx`.
- **Inngest:** nenhuma função nova.
- **Desempenho:** cada item montado usa poucas peças e materiais compartilhados; estação cheia de paletes não pode baixar a fluidez abaixo do RNF-5.

### 14.8 Plano de testes

CA-19 a CA-23 conferidos na tela na GOTHAN CODEX, com a ALPHA GARAGE de referência.

### 14.9 Riscos e rollback

- **Mecânico preso:** a rotina com mais pontos pode cair num ponto sem caminho. Cada ponto passa pelo mesmo teste de piso da seção 12; ponto sem caminho é pulado.
- **Rollback:** reverter o PR. Itens novos já postos ficam com `itemKey` desconhecido e não são desenhados (o código atual já ignora chave fora do catálogo).

## 15. Todo móvel é item, com função nas configurações (revisão de 2026-11-02)

O dono do produto clicou em objetos da estação em "Decorar" e alguns não abriram seleção. São a **mobília automática das salas**, desenhada pelo tipo da sala (`layout/room-furniture.ts` e `engine/furnish-room.ts`) e não gravada peça a peça. A decisão é acabar com ela: **nenhum móvel é fixo**. Todo móvel é um item que a pessoa põe, move, gira e tira, e o que ele faz (onde o atendente senta, onde o cliente espera) é uma **função** escolhida nas configurações do item.

Esta seção é a **etapa 1**: móveis do Atendimento e do escritório. Elevador, vaga e mesa da Produção como móveis com a função "posto da coluna" ficam para a etapa 2, numa seção própria.

### 15.1 O que já existe e é reaproveitado

- **Itens de decoração** (`OrbitaStationItem`, spec 0118): pôr, mover, girar e tirar, com permissão e escopo de organização. Todo móvel passa a ser item desta tabela; não há tabela nova.
- **Catálogo** (`layout/decor-catalog.ts`): já tem as cadeiras, mesas, sofás, cactos e contêineres que a mobília automática usa. Entram só as peças que faltam (balcão de atendimento e marca de fila), montadas em código como os itens da seção 14.
- **Fila e guichês do NasaChat** (`chat-room-scene.ts`, `chat-counter-layer.ts`): a lógica de quem espera, quem é atendido e quem sai continua. Muda só **de onde vêm os lugares**: dos itens com função, e não mais da conta feita pelo tamanho da sala.
- **Painel de item escolhido** em "Decorar" (`decor-panel.tsx`): ganha a parte "Função".

### 15.2 Requisitos

| ID | Requisito |
| --- | --- |
| RF-55 | **Todo móvel é item:** as salas não desenham mais móveis sozinhas. Tudo o que está no piso de uma sala é item: com "Decorar" aberto, qualquer móvel é selecionado no clique e pode ser movido, girado e tirado. Paredes, portas e piso continuam sendo da sala. |
| RF-56 | **Móveis padrão da sala:** sala nova criada no editor nasce com o conjunto padrão do tipo dela (o mesmo de hoje), já como itens e com as funções certas. Trocar o tipo de uma sala não apaga nada; a ficha da sala oferece "Pôr os móveis padrão de <tipo>". |
| RF-57 | **Função do móvel:** o painel do item escolhido mostra "Função", com as opções que servem para ele: **Cadeira de atendente** e **Cadeira de espera** (cadeiras, poltronas e sofás), **Lugar de fila** (marca de fila), **Mesa de trabalho** (mesas) e **Sem função** (todos). A função vale para a sala onde o móvel está; fora de uma sala, só "Sem função". |
| RF-58 | **Cadeira de atendente:** nas configurações, "Quem senta aqui": uma pessoa da empresa ou "Qualquer atendente". Na sala de Atendimento, cada atendente da fila senta na cadeira com o nome dele; quem não tem cadeira própria ocupa uma de "Qualquer atendente", na ordem de hoje. O cliente atendido fica de pé à frente da cadeira, do outro lado do balcão (1,7 m na direção para onde a cadeira olha). |
| RF-59 | **Cadeira de espera e lugar de fila:** a fila usa primeiro os lugares de fila e depois as cadeiras de espera, do mais perto da cadeira de atendente para o mais longe. Mais clientes que lugares: o excedente aparece como "+N", como hoje. |
| RF-60 | **Mesa de trabalho:** nas configurações, "De quem é": uma pessoa da empresa ou ninguém. Com pessoa, a mesa mostra uma plaquinha com o primeiro nome dela. |
| RF-61 | **Avisos no editor:** a ficha de uma sala de Atendimento avisa "Esta sala não tem cadeira de atendente", e também quando há mais atendentes do que cadeiras. Salvar não é bloqueado. |
| RF-62 | **Estações que já existem não mudam de cara:** no deploy, a mobília automática de cada sala vira itens no mesmo lugar, com as funções certas. A estação aparece igual a antes. |

### 15.3 Segurança

- **RNF-11:** a função e "de quem é" seguem a permissão de "Editar" da estação, como mover um item. A pessoa escolhida em "Quem senta aqui" ou "De quem é" precisa ser membro da organização; o servidor confere e recusa outro id.
- **RNF-12:** a plaquinha da mesa e o atendente na cadeira mostram só o primeiro nome, que todos da estação já veem hoje nas etiquetas. Nenhum dado novo aparece para quem olha.

### 15.4 Critérios de aceite

- [ ] **CA-24** — Dado o Master em "Decorar", quando clica no balcão, numa cadeira de espera ou numa mesa de trabalho, então o móvel é selecionado e pode ser movido, girado e tirado.
- [ ] **CA-25** — Dada a sala de Atendimento, quando o Master move uma cadeira de atendente para o outro lado da sala, então o atendente passa a sentar nela e o cliente atendido fica à frente dela.
- [ ] **CA-26** — Dado o Master escolhendo "Quem senta aqui: Ana" numa cadeira, então a Ana senta nela, e não em outra.
- [ ] **CA-27** — Dada uma sala com 3 cadeiras de espera e 5 clientes na fila, então 3 se sentam, do mais perto do balcão para o mais longe, e aparece "+2".
- [ ] **CA-28** — Dada uma sala de Atendimento sem nenhuma cadeira de atendente, então a ficha da sala mostra o aviso do RF-61.
- [ ] **CA-29** — Dada a estação da GOTHAN CODEX antes do deploy, então depois da conversão ela aparece igual, e cada móvel pode ser selecionado.

### 15.5 Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-20 | Sala muda de tamanho e um móvel fica fora do piso | O móvel fica escondido e aparece em "Fora da estação" (spec 0118), com a função guardada. Ao voltar para o piso, a função volta a valer. |
| CB-21 | Pessoa de "Quem senta aqui" sai da empresa | A cadeira passa a valer como "Qualquer atendente". O id fica guardado, sem uso, até alguém mudar. |
| CB-22 | Cadeira de atendente fora da sala de Atendimento | A função fica guardada mas não vale ali: o painel avisa "Esta função só vale na sala de Atendimento". |
| CB-23 | Duas cadeiras com a mesma pessoa | Vale a mais perto do balcão; o painel da outra avisa que a pessoa já tem cadeira. |
| CB-24 | Limite de itens por estação (spec 0118) | A conversão do RF-62 não conta para o limite, para nenhuma estação ficar sem os móveis que já tinha. Itens novos seguem o limite. |

### 15.6 Decisões de design

**D-17 — Um sistema só: tudo é item.** Manter a mobília automática ao lado da decoração exigiria duas regras de seleção, duas de colisão e uma lista de exceções de "o que pode mexer". Com tudo como item, a regra é uma só, e o que hoje é "fixo" vira função. **Custo aceito:** mudar o tamanho da sala não rearruma mais os móveis; quem muda o tamanho arruma os móveis, como numa sala de verdade.

**D-18 — Função em colunas tipadas, não em JSON.** O motor procura "as cadeiras de atendente desta sala" e "a cadeira da Ana" a cada leitura, e o servidor confere a pessoa. Por isso entram duas colunas em `OrbitaStationItem`: `role` (texto com valores fechados: `attendant_seat`, `waiting_seat`, `queue_spot`, `work_desk`; ausente = sem função) e `roleUserId` (opcional, com relação para `User` e `onDelete: SetNull`). Migration aditiva; os itens de hoje ficam sem função.

**D-19 — A sala da função é a sala onde o móvel está.** O item não guarda a sala: ela é achada pela posição, do mesmo jeito que a decoração já decide se está numa sala trancada. Assim, mover o móvel para outra sala muda onde a função vale, sem mais um campo para ficar desatualizado.

### 15.7 Impacto

- **Schema:** colunas `role String?` e `roleUserId String?` em `OrbitaStationItem`, índice `(stationId, role)`. Migration aditiva.
- **Script de conversão (RF-62):** em `scripts/`, roda uma vez por ambiente: para cada estação, gera os itens a partir de `roomFurniture` e grava numa transação só com escritas de banco (regra 18). Idempotente: estação já convertida é pulada (marca `furniture: "items"` no JSON da estação).
- **Servidor:** `orbitaStation.items` aceita `role` e `roleUserId` ao pôr e ao editar, com a conferência do RNF-11. Criar sala no editor grava os móveis padrão junto.
- **Layout:** `room-furniture.ts` deixa de ser usado no desenho e passa a gerar o conjunto padrão de cada tipo (RF-56 e o script).
- **Motor:** `furnish-room.ts` sai do desenho; a fila e os guichês leem os lugares dos itens com função.
- **Interface:** parte "Função" no painel do item; avisos na ficha da sala.
- **Apagar depois do deploy (S9):** o desenho automático de móveis, depois que o script rodar nos dois ambientes.
- **Inngest:** nenhuma função nova.

### 15.8 Plano de testes

CA-24 a CA-29 conferidos na tela na GOTHAN CODEX. O script de conversão roda primeiro no banco de desenvolvimento e é conferido comparando a tela antes e depois.

### 15.9 Riscos e rollback

- **Atendimento sem lugar:** quem apagar as cadeiras de atendente fica sem os bonecos atendendo. O aviso do RF-61 mostra isso na hora, e os números da sala continuam certos (vêm do NasaChat, não dos móveis).
- **Rollback:** reverter o PR volta a mobília automática, e as salas mostram os móveis duas vezes (automáticos e itens). O rollback precisa vir com a remoção dos itens criados pelo script (`scripts/`, pela marca `furniture: "items"`). As colunas novas ficam sem uso até uma migration de remoção.

## 16. Entrada criada junto e Terminal opcional na planta livre (revisão de 2026-11-02)

O dono do produto observou que o Terminal de Chegadas não faz mais sentido depois que a planta livre ganhou entradas de pessoas e de veículos, e perguntou se toda estação já nasce com entrada e saída. Hoje não nasce: os modelos prontos são em fileiras, que não têm muro nem entradas, e ao passar para a planta livre a estação começa sem entrada nenhuma.

### 16.1 O que já existe e é reaproveitado

- **Entradas do terreno** (`rows.gates`, seção 13): lado, posição e quem passa (pessoas, veículos ou os dois). Só existem na planta livre.
- **Terminal** como sala obrigatória: é onde o personagem aparece (`spawnPoint`), o ponto de partida da conferência de caminhos (`plan-check.ts`) e o lugar do indicador "Chegadas de hoje" (`room-indicators.tsx`).
- **Conversão de fileiras para planta livre** (`rowsToFreePlan`).

### 16.2 Requisitos

| ID | Requisito |
| --- | --- |
| RF-63 | **Entrada criada junto:** ao passar para a planta livre, a estação ganha uma entrada para pessoas e veículos no meio do muro de baixo. Ela pode mudar de lado, de posição e de tipo como as outras. |
| RF-64 | **Nunca sem entrada de pessoas:** na planta livre, o editor não deixa tirar nem trocar o tipo da última entrada que deixa pessoas passarem. O botão fica desativado, com a dica "A estação precisa de uma entrada para pessoas". |
| RF-65 | **Terminal opcional na planta livre:** com uma entrada de pessoas, o Terminal deixa de ser obrigatório e pode ser apagado como qualquer sala. Nas fileiras, continua obrigatório. |
| RF-66 | **Sem Terminal:** o personagem aparece logo dentro da entrada de pessoas mais perto do centro do terreno; a conferência de caminhos parte dessa entrada; "Chegadas de hoje" aparece no painel da entrada, aberto ao clicar nela. |

### 16.3 Segurança

- **RNF-13:** nada novo. A configuração continua passando pela validação do servidor (`stationRoomsSchema`), que passa a exigir, na planta livre, ou um Terminal ou uma entrada de pessoas. Uma requisição montada à mão sem os dois é recusada.

### 16.4 Critérios de aceite

- [ ] **CA-30** — Dada uma estação em fileiras, quando o Master passa para a planta livre, então aparece uma entrada para pessoas e veículos no meio do muro de baixo.
- [ ] **CA-31** — Dada a planta livre com uma só entrada de pessoas, então o botão de tirá-la fica desativado e mostra a dica.
- [ ] **CA-32** — Dada a planta livre com entrada de pessoas, quando o Master apaga o Terminal e salva, então a estação salva, o personagem aparece logo dentro da entrada e "Chegadas de hoje" aparece no painel dela.

### 16.5 Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-25 | Estação já na planta livre, sem entrada nenhuma (salva antes desta revisão) | Continua válida enquanto tiver o Terminal. Ao apagar o Terminal, o editor pede antes uma entrada de pessoas. |
| CB-26 | Volta da planta livre para as fileiras sem Terminal | O editor recoloca o Terminal no começo da fileira de cima antes de converter, e avisa. |
| CB-27 | Entrada de pessoas cercada por salas (sem caminho para dentro) | A conferência de caminhos aponta o problema, como já faz com porta bloqueada (RF-34), e o salvar fica bloqueado. |

### 16.6 Decisões de design

**D-20 — Os modelos prontos continuam em fileiras.** Passar todos os modelos para a planta livre faria toda estação nova ter terreno e entrada, mas mudaria o editor que a maioria das empresas usa hoje. Fica para quando a planta livre for o padrão. Até lá, quem quer entradas passa para a planta livre e ganha uma na hora (RF-63).

**D-21 — "Chegadas de hoje" vai para a entrada, não some.** É o único indicador da recepção. Sem Terminal, a entrada de pessoas é onde os clientes chegam na estação, então é o lugar natural dele.

### 16.7 Impacto

- **Schema:** nenhum; o JSON da estação já guarda as entradas.
- **Servidor:** regra nova em `stationRoomsSchema` (Terminal ou entrada de pessoas na planta livre).
- **Layout:** `rowsToFreePlan` cria a entrada; `spawnPoint` e `plan-check.ts` usam a entrada quando não há Terminal.
- **Interface:** bloqueio da última entrada no `station-editor-appearance.tsx`; painel da entrada com "Chegadas de hoje".
- **Inngest:** nenhuma função nova.

### 16.8 Plano de testes

CA-30 a CA-32 conferidos na tela na GOTHAN CODEX, mais um caso para a regra nova do schema (RNF-13), com e sem Terminal.

### 16.9 Riscos e rollback

- **Estação sem Terminal depois de um rollback:** o código antigo espera um Terminal e o personagem apareceria fora do piso. O rollback precisa vir com a recolocação do Terminal nas estações que o apagaram (script em `scripts/`, sem migration).

## 10. Changelog da spec

| Data | Mudança |
| --- | --- |
| 2026-10-31 | Criada. Escolhida a opção "editor de salas" entre as três propostas. |
| 2026-10-31 | Seção 11: caso ALPHA GARAGE (estudo da produção) e salas de Produção ligadas a workspace (RF-11 a RF-17). |
| 2026-10-31 | Sala de Produção = workspace; colunas = elevadores numerados; carro com o número do elevador; pátio para quem aguarda (RF-11 a RF-18). |
| 2026-10-31 | Etiqueta do carro, placa na frente e na traseira e cor vinda do checklist (RF-19 a RF-21). |
| 2026-10-31 | Colunas por sala (posto ou espera), veículo andando entre salas, posto de elevador/vaga/mesa, planta arrastável e posição/modelo pelo painel (RF-22 a RF-26). |
| 2026-10-31 | Veículos do Car Kit da Kenney (CC0) com a carroceria pintada pela paleta; elevador de duas colunas como o ER2500; capô aberto no posto; rotina própria por trabalhador (motor, entra no carro, sobe o elevador, trabalha por baixo, desce); nomes e itens da sala personalizáveis (RF-18); editor com \"Salas acima/abaixo do corredor\" e planta da estação. |
| 2026-11-01 | Seção 12: planta livre (salas em qualquer lugar do terreno, largura e fundo, portas em qualquer lado, área aberta, caminho único por A*), RF-27 a RF-36, e planta proposta da ALPHA GARAGE a partir do desenho do dono do produto. |
| 2026-11-01 | Implementação da seção 12: porta principal sempre no meio da parede e todas as portas com 3 m (RF-29); o mundo usa as coordenadas da planta, sem recentrar, para mover uma sala não deslocar as outras nem a decoração do pátio; RNF-5 com o número medido. |
| 2026-11-01 | Seção 13: aparência das salas, entradas do terreno para pessoas e veículos, posto e veículo clicáveis, "Ir para setor", visual de jogo (RF-37 a RF-45, D-8 a D-11). |
| 2026-11-01 | Implementação da seção 13. `moveCard` fica em `orbitaStation.cards.move`, fora da conferência "Editar" do router da estação (quem decide é ser membro do workspace, RNF-8), e exige "Ver" na estação. A regra de mover cartão saiu de `action.reorder` para `features/actions/server/lib/move-action.ts`, usada pelos dois (D-10). O aviso de posto girado que não cabe (CB-14) ficou para depois: hoje o giro é salvo sem conferir o espaço. |
| 2026-11-01 | RF-44 revisto: clicar na etiqueta ou no veículo 3D abre direto o painel do veículo, que traz "Ir para setor", "Mover de status" e "Abrir O.S." no topo; o menu separado saiu. Etiquetas da Produção encolhem com o zoom e ficam curtas de longe. |
| 2026-11-01 | Prévia 3D no painel do veículo e do posto (`engine/object-preview.ts`): arrastar gira de 15 em 15 graus e esse é o giro na estação. D-9 revisto: o veículo também tem giro, guardado em relação à vaga ou ao posto (`vehicleOverrides.rotation`), e volta a ele sempre que estaciona. Objeto escolhido ganha anel pulsante. A tela da estação usa `overflow-clip` para nunca rolar ao focar um botão. |
| 2026-11-01 | Mover objeto pela estação: botão "Mover" no painel liga uma cópia transparente que segue o mouse; o clique solta e o Esc cancela. Posto muda de lugar dentro da sala dele (`stationOverrides.x/z`, no sistema da sala). Veículo solto em outro posto ou outra sala muda o cartão no workspace; no piso da mesma sala, guarda o lugar de espera (`vehicleOverrides.spot`); veículo num posto não larga o posto. |
| 2026-11-01 | Seção 14: elevador mais fácil de achar no editor, carrinho de ferramentas no posto, mecânico com ferramenta na mão e ciclo de trabalho, abas Oficina, Depósito e Supermercado em "Decorar" com itens montados em código e paletes em tamanhos fixos (RF-46 a RF-53, D-12 a D-15). |
| 2026-11-01 | Implementação da seção 14. O papel da coluna já mostrava o nome do posto; entrou a dica e o aviso de sala sem postos. Carrinho encostado por fora da coluna da direita, no meio do elevador (visto dos dois lados); a volta do mecânico pela direita ficou mais larga para passar por fora dele. Itens de ramo montados em `engine/trade-decor.ts`, com as peças juntadas por material (poucos desenhos por quadro). RF-53 revisto (Comercial abre o Supermercado; cargas, o Depósito) e RF-54/D-16 novos: decoração dentro da Produção, fora dos postos e do corredor. |
| 2026-11-02 | Seção 15 (etapa 1): nenhum móvel é fixo. Toda a mobília vira item, com função escolhida nas configurações (cadeira de atendente, cadeira de espera, lugar de fila, mesa de trabalho); a fila e os guichês do NasaChat seguem os móveis; script converte as estações existentes sem mudar a cara delas (RF-55 a RF-62, D-17 a D-19). Colunas `role` e `roleUserId` em `OrbitaStationItem` (migration aditiva). Substitui a primeira versão da seção, que deixava os móveis com função fixos. |
| 2026-11-02 | Seção 16: planta livre nasce com entrada para pessoas e veículos, nunca fica sem entrada de pessoas, e o Terminal deixa de ser obrigatório nela (RF-63 a RF-66, D-20 e D-21). |
| 2026-11-02 | Implementação da seção 15. A conversão das estações (RF-62) roda na primeira leitura da estação, e não por script: `getStation` e `items.list` chamam `ensureFurnitureItems`, que troca `OrbitaStation.furnitureAsItems` e cria os itens na mesma transação (coluna tipada em vez da marca no JSON, para servir de trava contra conversão dupla). Sala nova e vazia ganha os móveis padrão ao salvar a estação, além do botão "Pôr os móveis padrão" na ficha da sala (por enquanto só na planta livre). O cliente atendido fica a 2,6 m da cadeira de atendente (a distância de antes), não 1,7 m. O aviso "mais atendentes do que cadeiras" do RF-61 fica no "+N atendentes" da própria sala, porque o editor não lê a lista de atendentes. Saíram os cabos de energia do piso do Workspace e o pisca das telas (eram enfeite da sala, sem item equivalente). Móveis convertidos encostados em portas continuam desenhados; só fora do piso ou em sala trancada eles não aparecem, e sala trancada não entra em "Fora da estação". |
