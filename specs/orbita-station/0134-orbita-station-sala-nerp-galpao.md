# 0134 — Sala NERP: o galpão do WMS do NERP em 3D

- **Status:** em implementação (2026-11-03)
- **Domínio:** orbita-station
- **Depende de:** WMS do NERP (spec `wms-galpao` no repo `nerp-2`, branch `feature/W-nerp-wms-galpao-20261103`) e da integração NERP feita em Satélites.

## 1. Problema

Um cliente distribuidor roda 100% no NERP e quer ver o galpão como ele é:
- porta-paletes endereçados;
- caixas no tamanho real;
- estoque de cada endereço;
- busca de produto;
- avisos de validade (vermelho crítico, laranja médio, amarelo ruim) e de estoque baixo.

Os dados moram no NERP, e cada galpão tem as próprias medidas.

## 2. O que já existe e é reaproveitado

- **WMS do NERP** (spec `wms-galpao`). O galpão é o `FloorPlan` com `purpose = WMS`, as ruas são planogramas WMS e os endereços são prateleiras do planograma. A leitura numa chamada é `wms.getWarehouse`, liberada para a chave do Órbita no escopo `stocks:rw`, que a integração já tem.
- **Integração em Satélites:** credenciais em `PlatformIntegration` (`getNerpConfig`) e cliente assinado em `src/http/nerp/`.
- **Padrão da sala de Produção:** sala ligada a um dado externo pela configuração da sala, camada própria no motor, clique abre painel.
- **`footprintObstacles`:** a base girada do porta-palete vira obstáculo de caminho e colisão.

Nenhuma tabela ou migration no Órbita.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Tipo de sala "NERP · Galpão"** (`nerp`). No editor, a sala escolhe o galpão do WMS do NERP (`nerpWarehouseId` no JSON das salas). Sem NERP em Satélites, mostra "Conecte o NERP em Satélites". |
| RF-2 | **Medidas reais:** na planta livre, escolher o galpão faz a sala assumir a largura e o comprimento dele. A sala NERP vai até 120 m de lado; as outras continuam com 40 m. Os porta-paletes ficam sempre em tamanho real e todos aparecem: no editor, a sala NERP não encolhe abaixo das medidas do galpão escolhido. Sala antiga já menor que o galpão mostra aviso para aumentar. |
| RF-3 | **Porta-paletes:** cada porta-palete fica no lugar e no giro da planta do NERP, com as medidas, os apartamentos e a altura de cada nível vindos do NERP. Montante azul e longarina laranja. Porta-palete sem lugar na planta entra numa fila no fundo do galpão. Corredores, docas e áreas da planta aparecem como faixas no piso. |
| RF-4 | **Caixas reais:** em cada endereço ocupado, um palete com caixas no tamanho da caixa do produto (`pack*Mm`). A quantidade de caixas é a quantidade ÷ `packQty`, empilhada até a altura livre do nível. Produto sem medida usa uma caixa padrão. |
| RF-5 | **Validade por cor:** a etiqueta de cada endereço tem a cor do lote mais grave: vermelho se vencido ou até 15 dias, laranja até 30, amarelo até 60, verde acima disso. |
| RF-6 | **Telas só na sala NERP:** busca, indicadores, painel e calculadora aparecem só com a pessoa dentro da sala NERP. |
| RF-7 | **Busca:** por nome, código ou código de barras. Acende os endereços do produto, apaga o resto e leva a vista ao endereço de validade mais próxima (FEFO). |
| RF-8 | **Indicadores:** contagem de lotes vencidos, até 15, até 30 e até 60 dias, de produtos com estoque baixo (saldo da filial ≤ mínimo) e de não endereçados. Cada indicador funciona como filtro. |
| RF-9 | **Painel do endereço:** ao clicar num endereço aparecem o código, a foto, o produto, o EAN, a quantidade em unidades e caixas, o lote, a validade com cor, o estoque baixo, a falta de medida e o link "Abrir no WMS do NERP". |
| RF-10 | **Calculadora de eficiência de espaço** (fórmulas do artigo da Storage Guarda Tudo): área = utilizada ÷ total; vertical = altura média ÷ altura máxima; geral = média das duas. Valores sugeridos pelo galpão (área da planta, base dos porta-paletes, pé-direito, altura média até o topo da carga) e editáveis para simular. |

## 4. Segurança de dados

- **Nada vem do navegador:** a sala lê o galpão pela chave da própria empresa no NERP, e o galpão vem da sala gravada.
- **Escopo:** a chave só lê (`wms.getWarehouse`/`wms.listWarehouses`).
- **Ver o galpão:** exige `canView` no app `orbita-station`.
- **Listar galpões no editor:** exige `canEdit`.

## 5. Critérios de aceite

- CA-1: sala NERP com galpão escolhido → os porta-paletes aparecem com o número de níveis e apartamentos do NERP.
- CA-2: endereço com lote vencendo em 10 dias → etiqueta vermelha. Em 25 dias → laranja. Em 50 dias → amarela.
- CA-3: busca de um produto → só os endereços dele ficam acesos e a vista vai até o de validade mais próxima.
- CA-4: fora da sala NERP → nenhuma das telas da sala aparece.
- CA-5: calculadora com área 1.000 m², utilizada 400 m², altura média 3 m e máxima 10 m → área 40%, vertical 30%, geral 35%.
- CA-6: sem NERP em Satélites → o editor e a sala avisam, e nada quebra.

## 6. Decisões

- **D-1: O NERP é o dono do galpão.** O Station só desenha e não configura porta-palete, para não haver duas configurações para manter em sincronia.
- **D-2: Uma sala NERP por estação nesta versão.** A primeira sala NERP da estação é a desenhada.
- **D-3: Faixas de validade fixas (15/30/60) nesta versão.** Deixar a faixa editável por empresa fica para depois, com o mesmo valor no NERP.

## 7. Plano de testes

No NERP local (porta 3001) e no Órbita local (porta 3003), com a GOTHAN CODEX ligada ao NERP local em Satélites:
- criar o galpão e as ruas pelo WMS;
- endereçar produtos com lote e validade nas 4 faixas;
- conferir CA-1 a CA-6;
- conferir que cerca de 2.000 caixas não travam a cena.

## 8. Docas e caminhões de entrega (implementado, 2026-11-04)

Depende da spec `wms-entregas` no repo do NERP.

| ID | Requisito |
| --- | --- |
| RF-11 | **Docas na parede:** a sala NERP tem docas (`plan.docks`: parede, quantidade e posição) com um vão de 3,4 m cada. Cada doca tem vedação, porta de enrolar levantada, para-choques, nivelador e faixa zebrada no chão. Na planta livre, uma doca não cai em cima de uma porta da mesma parede. |
| RF-12 | **Caminhão = carga do NERP:** com carga aberta na doca (situação "na doca", "carregando" ou "carregado"), aparece um caminhão encostado de ré, no tipo do veículo (van, baú, truck, carreta), em tamanho real. Sem carga, a doca fica vazia. |
| RF-13 | **Etiqueta do caminhão:** placa, primeiro nome do motorista, "terceiro" quando for o caso, e situação com cor. |
| RF-14 | **Painel do caminhão:** ao clicar, os pedidos da carga (número e primeiro nome do cliente), o peso somado contra a capacidade e "Abrir no NERP". |

- **Segurança:** o Órbita recebe só primeiro nome, vínculo, placa, tipo, situação, número dos pedidos e primeiro nome do cliente. Nada de telefone, documento ou transportadora.
- **CA-7:** carga aberta na Doca 2 no NERP → caminhão na Doca 2 do galpão 3D em até 1 minuto (a sala relê a cada 60 s).
- **CA-8:** carga marcada "saiu" → o caminhão some na próxima leitura.

Como foi feito:
- **Docas:** configuradas no editor da sala NERP ("Docas de caminhão": parede, quantidade, deslocamento). O vão e a doca montada ficam em `engine/build-structure.ts` (`buildDock`). Pessoas não atravessam a doca (a parede continua sendo parede para quem anda).
- **Doca do NERP → doca da sala:** pelo número no nome ("Doca 3" = terceira doca da sala). Só objetos de saída com nome começando por "Doca" contam; "Expedição" não.
- **Caminhões:** `engine/dock-trucks.ts`, modelos do Car Kit já usados na Produção (van, baú = `delivery`, truck, carreta = `truck-flat`), escalados pela largura real do tipo (2,0 a 2,6 m).
- **Painel:** `DockLoadPanel` em `components/nerp-warehouse-overlay.tsx`; aparece também com a pessoa fora da sala, porque o caminhão fica do lado de fora. "Abrir no NERP" leva a `/wms/<galpão>/entregas`.
- **Cor da situação na etiqueta (RF-13):** ficou só em texto; sem cor por situação ainda.

## Changelog

| Data | Mudança |
| --- | --- |
| 2026-11-04 | Seção 8 implementada: docas no editor e na parede, caminhão por carga aberta do NERP (`engine/dock-trucks.ts`, `loads` no contrato `src/http/nerp/wms/schemas.ts`), painel da carga. CA-7 e CA-8 conferidos no navegador. |
| 2026-11-03 | Spec criada junto com a implementação (sala `nerp`, `engine/nerp-warehouse.ts`, `components/nerp-warehouse-overlay.tsx`, `lib/warehouse-efficiency.ts`, rotas `orbitaStation.nerp.warehouses` e `orbitaStation.nerp.warehouse`). |
| 2026-11-03 | Ajustes pedidos no teste:
- **Planta:** segue os eixos do mapa e não gira com a porta.
- **Porta-palete:** treliça nas laterais, trilho baixo no nível do chão e longarina 1 cm à frente do montante (as emendas chuviscavam).
- **Pino de localização:** só no endereço achado pela busca. Contorno pulsando na cor da validade no endereço escolhido.
- **Etiqueta de endereço:** 20 × 8 cm com QR para o WMS do NERP em cada longarina (`engine/address-label-texture.ts`, `lib/code128.ts`); até 600 etiquetas por galpão.
- **Zoom:** pinça do trackpad em toda a tela e zoom máximo 6×.
- **Retry:** nova tentativa em 10 s quando a leitura do NERP falha. |
| 2026-11-03 | Porta-palete com longarina por vão (encaixe na lateral do montante, frente recuada 1,5 cm) e longarina no topo. Com busca ou filtro ligado, a estrutura e o resto da carga ficam translúcidos e as caixas encontradas aparecem na cor da validade, pulsando. Filtro com contagem 0 fica desligado. |
| 2026-11-03 | Porta-palete no padrão da estrutura leve: sapatas, travessas de apoio (3 por vão em cada nível) e, quando o último nível está no topo, a carga fica por cima sem longarina extra. Carga máxima do nível no painel do endereço. Etiqueta: o código é medido e encolhe para caber ao lado da seta (o último número ficava ilegível). |
| 2026-11-03 | Fim da redução de escala: o galpão fica sempre 1:1 e os porta-paletes que não cabem na sala ficam de fora, com aviso da quantidade. |
| 2026-11-03 | Porta-paletes nunca somem nem encolhem: o editor trava a sala NERP no tamanho mínimo do galpão (largura e comprimento); a sala só avisa se já estiver menor. Testado no Chrome: a alça para em 30 × 24 m e aumenta normalmente. |
| 2026-11-03 | Equipe e processo do galpão (aprovado em 03/11):
- **Equipamentos no Decorar (aba Depósito):** empilhadeira, empilhadeira retrátil, empilhadeira manual e transpaleteira, com a função "Operador do equipamento" ("Quem opera").
- **Bancada de separação:** função "Posto de estoquista" ("Quem trabalha aqui").
- **Boneco:** a pessoa aparece no equipamento ou no posto com o avatar dela e o primeiro nome (`engine/warehouse-crew.ts`). O avatar vem em `items.list` (`roleUserLook`).
- **Marcações do piso:** as áreas da planta do NERP viram pintura de piso (`floorMarkingTexture`): faixa na borda, nome pintado (recebimento, separação, expedição, armazenagem), zebrado na área restrita e setas do fluxo nos corredores, apontando para a expedição mais próxima.
- **Busca:** acha também endereço pelo código (com ou sem hífen, ou só o começo).
- **Sem migration:** as funções novas cabem na coluna `role` (texto). |
| 2026-11-03 | Áreas do processo como endereço:
- **Vagas no chão:** recebimento, separação, expedição, avarias e vencidos com vagas de palete pintadas no chão (contorno branco em grade), palete e caixas como no porta-palete, sem estrutura (`floorArea` no contrato do NERP).
- **Fora dos cálculos:** as vagas não entram na área ocupada da calculadora nem no aviso de porta-palete fora da sala.
- **Painel do endereço:** foto do produto (ou ícone), fornecedor e botão "Abrir Força de Vendas" (`/forca-de-vendas/pedidos/novo` no NERP ligado em Satélites). |
