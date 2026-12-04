"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { orpc } from "@/lib/orpc";

export function useOrbitaStation() {
  return useQuery({ ...orpc.orbitaStation.getStation.queryOptions(), staleTime: Infinity, refetchOnWindowFocus: false });
}

/** Indicadores das salas (spec 0121, D-2): a cada 30 s, só com a aba visível. Em erro, mantém os últimos dados (CB-4). */
export function useOrbitaRoomIndicators() {
  return useQuery({
    ...orpc.orbitaStation.getRoomIndicators.queryOptions(),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}

export type RoomIndicators = NonNullable<ReturnType<typeof useOrbitaRoomIndicators>["data"]>;
export type WaitingLead = NonNullable<RoomIndicators["chat"]>["leads"][number];
export type ServingLead = NonNullable<RoomIndicators["chat"]>["servingLeads"][number];
export type ChatBlock = NonNullable<RoomIndicators["chat"]>;
export type ProductionCard = RoomIndicators["production"][string]["cards"][number];

/** Blocos de chat da leitura: o de todos os funis e o de cada sala ligada a um número (spec 0131). */
export function allChatBlocks(indicators: RoomIndicators | undefined): ChatBlock[] {
  if (!indicators) return [];
  return [...(indicators.chat ? [indicators.chat] : []), ...Object.values(indicators.chatRooms ?? {})] as ChatBlock[];
}

/** Lead da fila ou de um guichê em qualquer sala de chat. */
export function findChatLead(indicators: RoomIndicators | undefined, leadId: string): WaitingLead | ServingLead | undefined {
  for (const block of allChatBlocks(indicators)) {
    const lead = block.leads.find((candidate) => candidate.id === leadId) ?? block.servingLeads.find((candidate) => candidate.id === leadId);
    if (lead) return lead;
  }
  return undefined;
}

export function useUpdateOrbitaStation() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.updateStation.mutationOptions(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getStation.key() });
      // Salas de chat e de Produção novas pedem os blocos delas (spec 0131).
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getRoomIndicators.key() });
      // Sala nova ganha os móveis padrão e sala movida leva os móveis junto (spec 0131, seção 15).
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() });
    },
  });
}

/** "Copiar Órbita" (spec 0148): busca o pacote da estação na hora do clique. */
export function useCopyOrbitaStation() {
  return useMutation(orpc.orbitaStation.stationPackage.copyPackage.mutationOptions());
}

/** "Colar Órbita" (spec 0148): troca a estação inteira; a planta, os móveis e os quadros são lidos de novo. */
export function usePasteOrbitaStation() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.stationPackage.pastePackage.mutationOptions(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getStation.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getRoomIndicators.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getEditorOptions.key() });
    },
  });
}

/** Números, workspaces e pessoas do editor de salas (spec 0131). Só busca com o editor aberto. */
export function useOrbitaEditorOptions(enabled: boolean) {
  return useQuery({ ...orpc.orbitaStation.getEditorOptions.queryOptions(), enabled, staleTime: 60_000 });
}

export type EditorOptions = NonNullable<ReturnType<typeof useOrbitaEditorOptions>["data"]>;

/** Galpões do WMS do NERP para escolher na sala NERP (spec 0134). */
export function useOrbitaNerpWarehouses(enabled: boolean) {
  return useQuery({ ...orpc.orbitaStation.nerp.warehouses.queryOptions(), enabled, staleTime: 60_000 });
}

const NERP_VERSION_INTERVAL_MS = 30_000;
const NERP_RETRY_INTERVAL_MS = 10_000;
/** Leitura completa mesmo sem mudança de versão: pega o que a versão aproximada do NERP não enxerga. */
const NERP_FULL_READ_MS = 10 * 60_000;

/**
 * Galpão da sala NERP (specs 0134 e 0135). Pergunta a versão a cada 30 s e só baixa o galpão quando ela muda. As
 * perguntas só rodam com a pessoa na sala ou com um painel do galpão aberto (`isActive`); fora disso fica o último
 * galpão lido. Falha na leitura não apaga o galpão: `snapshot` é o último que veio certo e `isOffline` avisa.
 */
export function useOrbitaNerpWarehouse(roomKey: string | null, isActive: boolean) {
  const input = { roomKey: roomKey ?? "" };
  const versionQuery = useQuery({
    ...orpc.orbitaStation.nerp.warehouseVersion.queryOptions({ input }),
    enabled: !!roomKey && isActive,
    refetchInterval: (query) => (query.state.data?.status === "connected" ? NERP_VERSION_INTERVAL_MS : NERP_RETRY_INTERVAL_MS),
    staleTime: 0,
  });
  const version = versionQuery.data?.version ?? null;
  const warehouseOptions = orpc.orbitaStation.nerp.warehouse.queryOptions({ input });
  const warehouseQuery = useQuery({
    ...warehouseOptions,
    queryKey: [...warehouseOptions.queryKey, version],
    // Fora da sala lê uma vez (o galpão aparece no mapa da estação); dentro, a cada versão nova.
    // Na sala, espera a primeira versão para não baixar o galpão duas vezes ao entrar.
    enabled: !!roomKey && (!isActive || versionQuery.isFetched),
    staleTime: NERP_FULL_READ_MS,
    // Leitura que falhou (NERP lento ou fora) tenta de novo logo, mesmo fora da sala: sem isso o galpão some até a próxima versão.
    refetchInterval: (query) => (query.state.data?.status === "error" || query.state.status === "error" ? NERP_RETRY_INTERVAL_MS : isActive ? NERP_FULL_READ_MS : false),
    placeholderData: keepPreviousData,
  });

  // Último galpão que veio certo: guardado no estado durante a renderização (padrão do React para "valor anterior").
  const [lastGood, setLastGood] = useState<{ data: NonNullable<typeof warehouseQuery.data>; syncedAt: number } | null>(null);
  const data = warehouseQuery.data;
  if (data?.status === "connected" && data.snapshot && lastGood?.data !== data) {
    setLastGood({ data, syncedAt: warehouseQuery.dataUpdatedAt });
  }
  const isVersionOk = versionQuery.data?.status === "connected" && !versionQuery.isError;
  const isOffline =
    (!!data && data.status === "error") || warehouseQuery.isError || (versionQuery.isFetched && !isVersionOk && versionQuery.data?.status !== "unlinked");
  const syncedAt = Math.max(lastGood?.syncedAt ?? 0, isVersionOk && !isOffline ? versionQuery.dataUpdatedAt : 0);
  return {
    data: lastGood?.data ?? data,
    message: data?.message ?? null,
    isOffline,
    syncedAt: syncedAt || null,
  };
}

/** Grava as áreas do editor da planta no NERP (spec 0138) e relê a versão e o galpão da sala. */
export function useSaveNerpWarehouseAreas() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.nerp.saveAreas.mutationOptions(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.nerp.warehouseVersion.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.nerp.warehouse.key() });
    },
  });
}

/** Áreas do processo que faltam no galpão, com o lugar proposto pelo NERP (não grava). */
export function useProposeNerpMissingAreas() {
  return useMutation(orpc.orbitaStation.nerp.missingAreas.mutationOptions());
}

/** Docas da sala do galpão (spec 0140): buscadas só com o painel de docas aberto. */
export function useNerpDockBoard(roomKey: string, enabled: boolean) {
  return useQuery({ ...orpc.orbitaStation.nerp.docks.queryOptions({ input: { roomKey } }), enabled, staleTime: 0 });
}

/** Encostar e liberar mexem no galpão: relê as docas, a versão e o galpão para o caminhão aparecer ou sair. */
function useDockMutationOptions() {
  const queryClient = useQueryClient();
  return {
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.nerp.docks.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.nerp.warehouseVersion.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.nerp.warehouse.key() });
    },
  };
}

export function useDockNerpVehicle() {
  return useMutation({ ...orpc.orbitaStation.nerp.dockVehicle.mutationOptions(), ...useDockMutationOptions() });
}

export function useReleaseNerpDock() {
  return useMutation({ ...orpc.orbitaStation.nerp.releaseDock.mutationOptions(), ...useDockMutationOptions() });
}

export type NerpWarehouseRoomData = NonNullable<ReturnType<typeof useOrbitaNerpWarehouse>["data"]>;

/** Detalhes de um veículo da sala de Produção (spec 0131): buscados só com o painel dele aberto. */
export function useOrbitaProductionCard(cardId: string | null) {
  return useQuery({
    ...orpc.orbitaStation.getProductionCard.queryOptions({ input: { cardId: cardId ?? "" } }),
    enabled: !!cardId,
    staleTime: 30_000,
  });
}

export type ProductionCardDetails = NonNullable<ReturnType<typeof useOrbitaProductionCard>["data"]>;

/** Token da sala de tempo real. Pedido sob demanda (na conexão e em cada reconexão), sem cache. */
export function useFetchOrbitaJoinToken() {
  const queryClient = useQueryClient();
  return () => queryClient.fetchQuery({ ...orpc.orbitaStation.getJoinToken.queryOptions(), staleTime: 0 });
}

export function useSaveOrbitaAvatar() {
  return useMutation(orpc.orbitaStation.avatar.save.mutationOptions());
}

/** Itens de decoração da estação (spec 0118). Relidos ao receber o aviso `items` dos colegas (RF-14). */
export function useOrbitaStationItems() {
  return useQuery({ ...orpc.orbitaStation.items.list.queryOptions(), staleTime: Infinity, refetchOnWindowFocus: false });
}

export function usePlaceOrbitaItem() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.items.place.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() }),
  });
}

export function useMoveOrbitaItem() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.items.move.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() }),
  });
}

export function usePickUpOrbitaItem() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.items.pickUp.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() }),
  });
}

/** Função do móvel (spec 0131, RF-57): cadeira de atendente, de espera, lugar de fila ou mesa de trabalho. */
export function useSetOrbitaItemRole() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.items.setRole.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() }),
  });
}

/** "Pôr os móveis padrão" de uma sala (spec 0131, RF-56). */
export function usePlaceOrbitaRoomDefaults() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orbitaStation.items.placeDefaults.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() }),
  });
}

/** Relê os itens: depois do aviso de um colega pela sala do LiveKit. */
export function useRefreshOrbitaItems() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.items.list.key() });
}

export type StationDecorItem = NonNullable<ReturnType<typeof useOrbitaStationItems>["data"]>["items"][number];

/**
 * Muda a posição do cartão na coluna do workspace a partir da estação (spec 0131): a mesma ordem que o workspace usa.
 * `beforeId`/`afterId`: os cartões que ficam antes e depois na posição nova.
 */
export function useReorderProductionCard() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.action.reorder.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getRoomIndicators.key() }),
  });
}

/** "Ir para setor" e "Mover de status" do veículo (spec 0131, RF-44): muda o cartão no workspace de verdade. */
export function useMoveProductionCard() {
  const queryClient = useQueryClient();
  const indicatorsKey = orpc.orbitaStation.getRoomIndicators.queryKey();
  return useMutation({
    ...orpc.orbitaStation.cards.move.mutationOptions(),
    // Com a coluna já conhecida, o veículo vai para ela na hora (fim da fila); se o servidor recusar, volta.
    onMutate: async ({ cardId, columnId }) => {
      if (!columnId) return { previous: undefined };
      await queryClient.cancelQueries({ queryKey: indicatorsKey });
      const previous = queryClient.getQueryData<RoomIndicators>(indicatorsKey);
      if (previous) queryClient.setQueryData<RoomIndicators>(indicatorsKey, moveCardInIndicators(previous, cardId, columnId));
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(indicatorsKey, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getRoomIndicators.key() }),
  });
}

function moveCardInIndicators(indicators: RoomIndicators, cardId: string, columnId: string): RoomIndicators {
  const production = Object.fromEntries(
    Object.entries(indicators.production).map(([workspaceId, block]) => {
      const card = block.cards.find((candidate) => candidate.id === cardId);
      if (!card) return [workspaceId, block];
      const others = block.cards.filter((candidate) => candidate.id !== cardId);
      return [workspaceId, { ...block, cards: [...others, { ...card, columnId }] }];
    }),
  );
  return { ...indicators, production };
}

/** Corrige o modelo no título do cartão ("MODELO - PLACA"): o veículo da estação sai do título. */
export function useRenameProductionCard() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.action.update.mutationOptions(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getRoomIndicators.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.orbitaStation.getProductionCard.key() });
    },
  });
}
