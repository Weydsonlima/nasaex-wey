# Auditoria Master — Órbita Station como gêmeo digital

> Diagnóstico de 2026-11-04 do Órbita Station (`/orbita-station`) e do WMS do NERP contra o adendo da Auditoria Master.
> Aprovado pelo produto em 2026-11-04. P0 em execução: spec `specs/orbita-station/0135-orbita-station-estado-do-dado.md` (Órbita) e `specs/wms-p0-fidelidade.md` (NERP).
> Este documento é a referência das próximas fases (P1 a P3). Ao concluir um item, marque aqui e registre o PR.

## 1. Diagnóstico atual (resumo)

O Station já mostra dado real em quase todas as salas de negócio:
- **Terminal:** chegadas de leads.
- **Chat:** fila e atendentes.
- **Agenda:** compromissos.
- **Financeiro:** contas a receber.
- **Workspace:** ações.
- **Vendas:** propostas e contratos.
- **Produção:** cards viram carros.
- **NERP:** galpão, endereços, lotes, validade e cargas nas docas.

Pontos fracos:

1. **O NERP não tem a verdade operacional que o Station precisa mostrar.**
   - Não existe estoque reservado, bloqueado, em quarentena ou avariado.
   - Não existe tarefa de separação, conferência ou armazenagem.
   - A quantidade por endereço **não acompanha o saldo**: venda e compra não baixam endereço, e o "endereçar" não confere se a soma passa do saldo.
   - O galpão 3D pode mostrar caixas que já foram vendidas.
2. **O Station não diz o que é fato e o que é ilustração.**
   - Operadores, mecânicos e paletes de decoração parecem reais, mas não estão ligados a nada.
   - Só o painel de atenção mostra "Atualizado às". Quando o NERP falha, o galpão **some** em vez de aparecer como desatualizado.
3. **Sincronização só por leitura a cada 60 s.**
   - Não há evento do NERP para o Órbita sobre estoque ou carga.
   - Não há proteção contra repetição de requisição.
   - Não há versão do contrato.

## 2. Mapa de integração NERP × Station

| Canal | Direção | Como | Usado pelo Station |
| --- | --- | --- | --- |
| Chave por empresa (HMAC S2S, `src/http/nerp`) | Órbita → NERP | HTTP assinado; escopos fail-closed em `s2s-scopes.ts` | Sim: `wms.listWarehouses` e `wms.getWarehouse` (escopo `stocks:rw`) |
| Conexão em Satélites | Órbita ↔ NERP | Troca de código → `PlatformIntegration` | Credencial da chave acima |
| Sync de login | Ambos | `SYNC_SHARED_SECRET`, `/api/sync/*` | Não |
| Pedidos do catálogo / carteira | NERP → Órbita | POST assinado + Inngest com dedup | Não |
| Tempo real | — | Não existe entre os sistemas. O Station usa LiveKit só para presença | — |

## 3. Matriz dos dados reais representados

| No Station | Origem | Atualiza | Precisão / risco |
| --- | --- | --- | --- |
| Porta-paletes, níveis, endereços | NERP `Planogram`/`Fixture`/`Shelf` + `FloorPlan` | 60 s | Fiel (medidas reais) |
| Caixas no endereço, lote, validade | `PlanogramItem` (quantidade, lote, validade) | 60 s | **Pode divergir do saldo:** endereço não baixa com venda |
| Estoque baixo | `Product.currentStock` × `minStock` (+ saldo da filial do Winthor) | 60 s | Saldo global, não por galpão |
| Não endereçado | Saldo − soma endereçada | 60 s | Errado quando o endereço está desatualizado |
| Avarias / Vencidos | Áreas da planta (endereço comum) | 60 s | Só lugar; sem motivo, responsável, aprovação nem custo |
| Caminhão na doca | `DeliveryLoad` aberta | 60 s | "Carregado" é clique manual; sem conferência de itens, sem quem fez e quando por etapa |
| Peso da carga | soma de `grossWeightG` dos itens | 60 s | 0 kg quando o produto não tem peso; sem volume nem paletes |
| Operadores e estoquistas | Item de decoração com pessoa | Ao editar | **Ilustrativo:** posição fixa, sem tarefa |
| Fila do chat, atendentes | Leads, consultores | 30 s | Fiel |
| Carros da Produção | Cards do workspace | 30 s | Fiel na coluna; gestos ilustrativos |

## 4. Funcionalidades 3D: ilustrativas × funcionais

- **Funcionais (escrevem dado):** mover card da Produção (`cards.move`, `action.reorder`, `action.update`), editor, decoração e avatar.
- **Funcionais (só leitura):** painéis de sala, do lead, do endereço e da carga; busca do galpão; filtros; calculadora (simulação editável, não grava).
- **Ilustrativas:** rotinas de mecânico, elevador e carrinho; operadores e estoquistas parados; avatar dos leads; portais; partículas; paletes e caixas da decoração (cores aleatórias). O caminhão é estático: não há animação de carregamento.
- **Divergências achadas (fora deste escopo, reportar à parte):**
  - o responsável do posto da Produção vem do editor, não do card;
  - "Na oficina há" usa a criação do card, não o tempo na coluna;
  - a leitura do galpão roda mesmo com a pessoa fora da sala.

## 5. Lacunas de sincronização

- Só há leitura periódica: 60 s no galpão e 30 s nos indicadores. Nada é empurrado.
- Não há marca de versão: o Station baixa o galpão inteiro a cada minuto, mesmo sem mudança.
- Não há ID de evento nem proteção contra repetição: requisição assinada válida pode ser reenviada em 5 min.
- Quando o NERP cai, o galpão some (devia ficar visível como "dados de HH:MM").
- Não há "atualizado às" no galpão, nas salas nem nos caminhões.

## 6. Lacunas de rastreabilidade

- `StockMovement` existe e funciona como livro-razão, mas não registra endereço de origem e destino, lote nem código de motivo. O endereço vai em texto nas observações.
- Mover entre endereços grava `TRANSFERENCIA` com saldo igual antes e depois. Isso está correto, mas sem origem e destino estruturados.
- Avaria, descarte, devolução e quarentena não têm responsável, data, motivo, situação, aprovação nem custo. `DEVOLUCAO` existe no enum, mas nunca é gravado.
- A carga não registra quem passou cada etapa nem quando, exceto saída e entrega.

## 7. Lacunas de WMS e logística

| Processo | Existe? |
| --- | --- |
| Galpão, ruas, porta-paletes, endereços, lote, validade | ✅ |
| Recebimento de compra (`Purchase` → `COMPRA`) | ✅ sem conferência por item nem endereçamento automático |
| Inventário (`InventoryCount`) | ✅ por produto, não por endereço |
| Estoque reservado / bloqueado / quarentena / avariado | ❌ (venda confirmada já baixa o saldo) |
| Ocorrências (avaria, vencido, descarte, devolução) com fluxo | ❌ |
| Endereço sincronizado com o saldo | ❌ |
| Tarefas (armazenar, repor, separar, conferir, embalar) com responsável e tempos | ❌ |
| Carga: volume, paletes, sequência, conferência de carregamento | ❌ (só peso e situação) |
| Rota, paradas, GPS, previsão de chegada, comprovante | ❌ |
| Eventos operacionais saindo do NERP | ❌ (só sync de login e pedidos do catálogo) |

## 8. Requisitos para o gêmeo digital

1. **Todo objeto real tem a identidade do NERP:** id do endereço, item, carga e tarefa. Já vale para endereço e carga.
2. **Todo dado mostra o estado:**
   - **confirmado:** registro do NERP;
   - **estimado:** cálculo, como peso sem medida ou "não endereçado";
   - **simulado:** calculadora ou cenário;
   - **desconhecido:** sem fonte;
   - **desatualizado:** passou do tempo de leitura ou o NERP caiu.
3. **Pessoas e equipamentos** só se movem quando houver tarefa iniciada no NERP. Sem dado, ficam marcados como "posição ilustrativa". Localização física só com fonte (leitor de QR no endereço, GPS).
4. **Caminhão "carregado"** só depois da conferência confirmada; "pedido vinculado" é outra coisa.
5. **Simulação** nunca grava no NERP. Para virar real, abre a tela de operação do NERP.

## 9. Arquitetura recomendada

- **NERP é a única fonte.** O Órbita não guarda cópia de estoque nem de carga: lê e desenha.
- **Fase curta, sem infraestrutura nova:**
  - o galpão ganha uma **versão** (maior `updatedAt` dos itens, cargas e ocorrências);
  - o Station pergunta "mudou?" e só baixa o galpão inteiro quando mudou;
  - o último dado fica na tela, marcado como desatualizado.
- **Eventos (só quando houver o segundo consumidor):**
  - **Formato:** os eventos operacionais (`stock.moved`, `product.damaged`, `shipment.loaded`…) saem do próprio livro-razão e das tabelas de ocorrência e carga, com id único, versão e data.
  - **Entrega:** pelo padrão que já funciona, POST assinado com dedup, como `orbita-order-delivery`. É agrupado por empresa (debounce) e não gera uma execução do Inngest por movimento.
  - **No Órbita:** o recebimento usa dedup como o `SocialInboundEvent` e avisa quem está no Station por LiveKit. Assim o Station relê na hora.
- **Segurança:** ID único por requisição na chave S2S, para impedir reenvio. Os dados pessoais seguem como hoje: só primeiro nome, nada de telefone ou documento.

**Não recomendo:**
- **Barramento de eventos genérico agora:** custa tabela, Inngest e manutenção sem um segundo consumidor.
- **Copiar o estoque para o Órbita:** seriam duas verdades.

### Clientes em outro ERP/WMS (Winthor/TOTVS, Oracle e outros)

**Decisão (refinada em 2026-11-04 na revisão do P2a): um Station só para todos os clientes.**
- **O NERP é a ponte:** entrega um contrato genérico do galpão, o "Galpão v1", venha o dado do WMS do NERP ou do ERP do cliente.
- **No NERP,** o WMS vira núcleo hexagonal: um port de leitura e outro de comandos, com um adapter nativo e um adapter de espelho do ERP.
- **No Órbita,** o Station lê por um port, e a ponte NERP é só um adapter.
- **As tabelas são genéricas:** cada conceito tem colunas tipadas, mais `source` e `externalId`.
- Detalhes em `specs/wms-p2a-tarefas.md` no NERP.

**Como era antes do ajuste:** o NERP como hub de integração e o Station falando só com o NERP. O Station nunca conecta direto no Winthor nem em outro ERP.
- **Como o dado chega:** o ERP do cliente entra no NERP pelo mapeamento que já existe:
  - `features/mapeamento-banco`, com os tipos em `TIPOS_DO_NERP`;
  - o MCP "nerp", que descobre as tabelas e salva o mapeamento;
  - o sync `erp-sync`, que lê o Oracle sempre somente leitura, a cada 15 min das 6h às 22h, mais uma passada às 3h.
- **Como o Station lê:** pelo mesmo contrato `wms.getWarehouse`, sem saber de onde veio o dado.
- **O que falta para o WMS:**
  - novos tipos de mapeamento: `endereco` (Winthor `PCENDERECO`), `lote` (`PCLOTE`), `estoque_endereco`, `carregamento` (`PCCARREG`), `veiculo` (`PCVEICUL`) e `motorista` (`PCEMPR`);
  - os nomes de tabela são o ponto de partida e são conferidos no banco de cada cliente antes de mapear, porque cada Winthor é configurado de um jeito.
- **Quem manda no dado:**
  - na empresa em outro WMS, o dado é **espelho só de leitura** no NERP, com a origem marcada (ex.: "Winthor") e o horário da última sincronização;
  - registrar ocorrência, separar e conferir continuam no sistema dela; o NERP não escreve no ERP do cliente;
  - na tela, as ações do WMS do NERP ficam desligadas para o galpão espelhado.
- **No Station:**
  - o estado do dado (P0) mostra "dados do Winthor de HH:MM";
  - entre uma sincronização e outra, o galpão fica até 15 min atrás do real. É o limite honesto sem integração por evento com o ERP do cliente.
- **Por que não ligar o Station direto em cada ERP:** seria uma integração por ERP dentro do Órbita, com regra duplicada e senha de banco de cliente em mais um sistema.
- **Ordem sugerida:** fechar o P2a no NERP nativo e depois fazer o espelho do Winthor (endereço, lote e saldo por endereço), começando pela org de teste que já tem o Winthor ligado.

## 10. Priorização

**P0 — Verdade e honestidade do que já existe (sem tabela nova)** ✅ implementado em 2026-11-04, sem PR (specs 0135 e `wms-p0-fidelidade`)
1. **Station: estado do dado.**
   - "Atualizado às" no galpão, nas salas e nos caminhões.
   - Se o NERP cair, manter o último galpão com o aviso "desatualizado" em vez de apagar.
   - Selo "ilustrativo" em operadores, estoquistas e rotinas da Produção.
2. **NERP: endereço × saldo.**
   - O "endereçar" e o "mover" recusam quantidade acima do saldo livre de endereço.
   - O galpão mostra a divergência quando a soma dos endereços passa do saldo, por exemplo depois de uma venda.
   - Nada ajusta saldo sozinho.
3. **NERP: carga com quem e quando.**
   - Colunas `loadingStartedAt`, `loadedAt`, `loadedById` e `dispatchedById` na `DeliveryLoad`.
   - "Carregado" exige confirmação.
   - O caminhão no Station diz "pedidos vinculados" até lá.
4. **Leitura econômica:** versão do galpão e pergunta "mudou?", só com a pessoa na sala.

**P1 — Ocorrências e estoque com estado** ✅ implementado em 2026-11-04, sem PR (`specs/wms-p1-ocorrencias.md` no NERP, spec 0136 no Órbita). A proteção contra reenvio saiu do P1 e vira spec de segurança própria.
1. **Tabela `StockOccurrence`** (avaria, vencido, bloqueado, quarentena, devolução, descarte). Justifica tabela: tem ciclo de vida próprio e N por produto.
   - **Campos:** origem (recebimento, armazenagem, separação, transporte), endereço, lote, quantidade, motivo, responsável, situação, custo (`costPrice` × quantidade).
   - **Fluxo:** inspeção → bloqueio → aprovação → descarte (`PERDA`) ou recuperação.
   - **Efeito no saldo:** "bloqueado" sai do disponível sem alterar o saldo físico; o descarte só baixa saldo quando aprovado.
2. **`StockMovement` ganha colunas** de endereço de origem e destino, lote e código de motivo, sem tabela nova.
3. **Station:** endereços e áreas com ocorrência aberta piscam na cor da ocorrência; o painel mostra origem, responsável e custo.
4. **Proteção contra reenvio** na chave S2S.

**P2 — Tarefas e carga de verdade** (dividido em P2a tarefas, P2b carga, P2c reserva). P2a: ✅ implementado em 2026-11-04, sem PR (`specs/wms-p2a-tarefas.md` no NERP, spec 0137 no Órbita). P2b: 📋 spec escrita em 2026-11-04 (`specs/wms-p2b-carga.md` no NERP: medidas do baú, cubagem, paletes, sequência e caminhão desenhado no código), aguardando revisão.
1. **Tarefa de armazém** (armazenar, repor, separar, conferir, embalar, carregar) com responsável, prioridade, fila, início, fim e atraso. Separação puxada pela carga.
2. **Carga:**
   - volume (m³) e paletes no veículo e na carga;
   - sequência de carregamento;
   - conferência item a item;
   - ocupação por peso e volume contra o limite.
3. **Reserva de estoque** ao confirmar venda. Mexe no fluxo de venda; precisa de spec própria.
4. **Station:** operadores andam até o endereço da tarefa **iniciada**, sem inventar posição; produtividade por pessoa; fila de tarefas nas áreas.
5. **Eventos NERP → Órbita** (seção 9), se a leitura com versão não bastar.

**P3 — Fora do galpão e simulação**
1. **Rota, paradas, GPS do motorista** (rota planejada × posição real × estimada), previsão de chegada e comprovante de entrega.
2. **Simulações rotuladas como simuladas:**
   - ocupação futura, ruptura e reposição;
   - equipe necessária, recebimentos e expedição;
   - impacto de atraso de fornecedor e de perdas.
3. **Impacto financeiro** de perdas e vencimentos no painel (cruzando `PaymentEntry` e as ocorrências).
