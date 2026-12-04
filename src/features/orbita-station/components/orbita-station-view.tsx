"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./station-game.css";
import { Armchair, Bell, Camera, Eraser, Eye, Map as MapIcon, Minus, PencilRuler, Plus, RotateCcw, Ruler, SlidersHorizontal, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { DecorPlacementState } from "../engine/decor-layer";
import {
  StationEngine,
  WebGLUnavailableError,
  type CarLabel,
  type LiftLabel,
  type ChatRoomInput,
  type ColleagueInfo,
  type ProductionRoomInput,
  type StationEngineEvent,
  type StationInteraction,
  type StationViewMode,
} from "../engine/station-engine";
import {
  useFetchOrbitaJoinToken,
  useMoveOrbitaItem,
  useMoveProductionCard,
  allChatBlocks,
  findChatLead,
  type ProductionCard,
  useOrbitaRoomIndicators,
  useOrbitaStation,
  useOrbitaStationItems,
  usePickUpOrbitaItem,
  useSetOrbitaItemRole,
  useOrbitaEditorOptions,
  usePlaceOrbitaItem,
  useRefreshOrbitaItems,
  useSaveOrbitaAvatar,
  useUpdateOrbitaStation,
  type StationDecorItem,
} from "../hooks/use-orbita-station";
import { defaultLook, type AvatarLook } from "../lib/avatar-look";
import { EMOTES, type EmoteKey } from "../lib/emotes";
import { clearLegacyPreferences, readLegacyAvatarLook } from "../lib/station-preferences";
import type { RoomNames, StationRooms, StationSettings } from "../lib/station-settings";
import { StationPresence, type PresenceStatus } from "../realtime/station-presence";
import { useOrbitaStationStore } from "../store/use-orbita-station-store";
import { StationStatsBar, type MyWarehouseTasks } from "./station-stats-bar";
import { StationPointsBurst } from "./station-points-burst";
import { AvatarStudio } from "./avatar-studio";
import { ColleagueNameLabels } from "./colleague-name-labels";
import { InteractionPrompt } from "./interaction-prompt";
import { AttentionPanel } from "./attention-panel";
import { suggestedDecorCategory, type ItemRole } from "../layout/decor-catalog";
import { DecorPanel, PlacementBar } from "./decor-panel";
import { EmoteMenu } from "./emote-menu";
import { CounterLabels } from "./counter-labels";
import { ProductionLabels } from "./production-labels";
import { QueueLabels } from "./queue-labels";
import { NerpWarehouseOverlay } from "./nerp-warehouse-overlay";
import { Rotate3dIcon } from "./rotate-3d-icon";
import { attentionItems, type AttentionItem } from "./room-indicators";
import { StationSidePanel, type SidePanelTarget } from "./station-side-panel";
import { StationEditor } from "./station-editor";
import { worldToLocal } from "../layout/station-layout";
import { StationMapLabels } from "./station-map-labels";
import { TouchJoystick } from "./touch-joystick";

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest("input, select, textarea") !== null);

function CenteredMessage({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="grid h-dvh w-full place-items-center bg-black p-6 text-white">
      <div className="max-w-sm rounded-2xl bg-white/5 p-6 text-center">
        <p className="font-semibold">{title}</p>
        <p className="mt-2 text-sm text-white/70">{detail}</p>
      </div>
    </div>
  );
}

/** Carrega a estação da empresa e o avatar do servidor antes de montar o motor (spec 0119). */
export function OrbitaStationView({ userId }: { userId: string }) {
  const stationQuery = useOrbitaStation();
  if (stationQuery.isPending) {
    return (
      <div className="grid h-dvh w-full place-items-center bg-black text-white">
        <div className="flex items-center gap-3 text-sm">
          <Spinner /> Carregando a estação da empresa…
        </div>
      </div>
    );
  }
  if (stationQuery.isError) {
    return <CenteredMessage title="Não foi possível abrir a estação" detail={stationQuery.error.message} />;
  }
  return (
    <StationExperience
      userId={userId}
      initialStation={stationQuery.data.station}
      serverAvatar={stationQuery.data.avatar}
      canEdit={stationQuery.data.canEdit}
      appAccess={stationQuery.data.appAccess}
      roomAccess={stationQuery.data.roomAccess}
      organizationName={stationQuery.data.organizationName}
    />
  );
}

interface StationExperienceProps {
  userId: string;
  initialStation: StationSettings;
  serverAvatar: AvatarLook | null;
  canEdit: boolean;
  organizationName: string;
  appAccess: Readonly<Record<string, boolean>>;
  roomAccess: { trackingIds: readonly string[]; workspaceIds: readonly string[] };
}

/** Estação ainda não salva, mostrada na tela enquanto o editor ou um painel está aberto. */
interface StationDraft {
  templateKey: string;
  rooms: StationRooms | null;
  /** Objeto solto (já vai ser salvo): mostra sem a espera de quem ainda está mexendo. */
  isInstant?: boolean;
}

const DRAFT_PREVIEW_DELAY_MS = 250;
const VIEW_MODE_ORDER: readonly StationViewMode[] = ["top", "avatar", "third"];
const VIEW_MODE_NEXT_LABEL: Record<StationViewMode, string> = { top: "Visão em 1ª pessoa", avatar: "Visão em 3ª pessoa", third: "Voltar à vista de cima" };
/** Vista de cima → 1ª pessoa → 3ª pessoa → vista de cima. */
const nextViewMode = (current: StationViewMode): StationViewMode => VIEW_MODE_ORDER[(VIEW_MODE_ORDER.indexOf(current) + 1) % VIEW_MODE_ORDER.length];

function StationExperience({ userId, initialStation, serverAvatar, canEdit, appAccess, roomAccess, organizationName }: StationExperienceProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<StationEngine | null>(null);
  const [readyEngine, setReadyEngine] = useState<StationEngine | null>(null);
  const [station, setStation] = useState(initialStation);
  // Rascunho do editor ou de um painel: a estação mostra a mudança antes de salvar e volta à salva quando ele some.
  const [draftStation, setDraftStation] = useState<StationDraft | null>(null);
  const shownStationRef = useRef<StationDraft & { roomNames: RoomNames }>(initialStation);
  // Muda a cada estação remontada: fila e pátio são refeitos com as salas novas.
  const [layoutVersion, setLayoutVersion] = useState(0);
  // Ordem do primeiro visual: o do servidor; senão o que a etapa 1 guardou no navegador (migrado uma vez); senão o padrão.
  const [initialLook] = useState(() => ({ legacy: readLegacyAvatarLook(userId), fromServer: serverAvatar }));
  const [look, setLook] = useState<AvatarLook>(() => initialLook.fromServer ?? initialLook.legacy ?? defaultLook(userId));
  const [hasSavedLook, setHasSavedLook] = useState(() => Boolean(initialLook.fromServer ?? initialLook.legacy));
  const [studioLook, setStudioLook] = useState<AvatarLook | null>(null);
  // A view só roda no navegador (import dinâmico sem SSR), então dá para ler o tipo de tela já no primeiro render.
  const [isTouch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const { status, errorMessage, currentRoom, quality, panel, setStatus, setCurrentRoom, setQuality, setPanel } = useOrbitaStationStore();
  const saveAvatar = useSaveOrbitaAvatar();
  const updateStation = useUpdateOrbitaStation();
  const moveCard = useMoveProductionCard();
  // Modo mover (seção 13): o aviso no topo fica enquanto a cópia transparente segue o mouse.
  const [movingMode, setMovingMode] = useState<"click" | "drag" | null>(null);
  const [isOrbitMode, setIsOrbitMode] = useState(false);
  /** Botão "Edições": recolhe mapa, visão, emojis, decorar, personagem e editar; avisos e print ficam sempre à mostra. */
  const [isToolbarOpen, setIsToolbarOpen] = useState(false);
  /** Régua: ligada, os cliques na cena medem em vez de andar. */
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measure, setMeasure] = useState<{ pending: boolean; distance: number | null }>({ pending: false, distance: null });
  /** Vista de cima, primeira pessoa (spec 0141) ou terceira pessoa. O V e o botão do olho passam de uma para a outra. */
  const [viewMode, setViewMode] = useState<StationViewMode>("top");
  /** Tarefas de quem está na estação, do WMS do NERP: feitas hoje de todas começadas hoje. */
  const [myTasks, setMyTasks] = useState<MyWarehouseTasks | null>(null);
  const handleWarehouseTasks = useCallback(
    (tasks: { inProgress: { assigneeId: string | null }[]; doneTodayByAssignee: { assigneeId: string | null; done: number }[] } | null) => {
      if (!tasks) return setMyTasks(null);
      const done = tasks.doneTodayByAssignee.find((row) => row.assigneeId === userId)?.done ?? 0;
      const doing = tasks.inProgress.filter((task) => task.assigneeId === userId).length;
      setMyTasks({ done, total: done + doing });
    },
    [userId],
  );
  /** Meta do dia batida nesta sessão: o chip de tarefas fica dourado (spec 0143, RF-4). */
  const [isTaskGoalReached, setIsTaskGoalReached] = useState(false);
  const handlePointsAward = useCallback((isGoal: boolean) => {
    engineRef.current?.playSparkle();
    presenceRef.current?.publishSparkle();
    if (isGoal) setIsTaskGoalReached(true);
  }, []);
  const [nerpShelfId, setNerpShelfId] = useState<string | null>(null);
  const [nerpLoadId, setNerpLoadId] = useState<string | null>(null);
  const itemsQuery = useOrbitaStationItems();
  const decorItems = itemsQuery.data?.items;
  const placeItem = usePlaceOrbitaItem();
  const moveItem = useMoveOrbitaItem();
  const pickUpItem = usePickUpOrbitaItem();
  const setItemRole = useSetOrbitaItemRole();
  // Pessoas para "Quem senta aqui" e "De quem é" (spec 0131, seção 15): só quem decora a estação precisa.
  const editorOptions = useOrbitaEditorOptions(canEdit && panel === "decor");
  const refreshItems = useRefreshOrbitaItems();
  const [placement, setPlacement] = useState<DecorPlacementState | null>(null);
  const [selectedDecorId, setSelectedDecorId] = useState<string | null>(null);
  const [hiddenDecorIds, setHiddenDecorIds] = useState<ReadonlySet<string>>(new Set());
  // Um pedido por item escolhido: clicar "Soltar aqui" de novo depois de uma falha de rede não duplica (RF-4).
  const placementRequestKeyRef = useRef<string>("");
  const confirmPlacementRef = useRef<(state: DecorPlacementState) => void>(() => {});
  const refreshItemsRef = useRef(refreshItems);
  const fetchJoinToken = useFetchOrbitaJoinToken();
  const presenceRef = useRef<StationPresence | null>(null);
  const [presence, setPresence] = useState<{ status: PresenceStatus; colleagueCount: number }>({ status: "connecting", colleagueCount: 0 });
  const [interaction, setInteraction] = useState<StationInteraction | null>(null);
  const [sideTarget, setSideTarget] = useState<SidePanelTarget | null>(null);
  const [isAttentionOpen, setIsAttentionOpen] = useState(false);
  const indicatorsQuery = useOrbitaRoomIndicators();
  const indicators = indicatorsQuery.data;
  // Itens pendentes calculados na hora da última leitura: a lista muda a cada 30 s, junto com os dados (spec 0121, D-2).
  const attention = attentionItems(indicators, indicatorsQuery.dataUpdatedAt);
  // A presença vive fora do React e lê o estado mais recente por estas referências.
  const lookRef = useRef(look);
  const stationRef = useRef(station);
  const fetchJoinTokenRef = useRef(fetchJoinToken);
  useEffect(() => {
    lookRef.current = look;
    stationRef.current = station;
    fetchJoinTokenRef.current = fetchJoinToken;
    refreshItemsRef.current = refreshItems;
  });

  // Migração da etapa 1 (RF-5): o avatar do navegador sobe uma vez, sem sobrescrever um que já esteja no servidor.
  useEffect(() => {
    const { legacy, fromServer } = initialLook;
    if (!legacy) return;
    if (fromServer) {
      clearLegacyPreferences(userId);
      return;
    }
    saveAvatar.mutate({ look: legacy, onlyIfEmpty: true }, { onSuccess: () => clearLegacyPreferences(userId) });
    // Roda uma vez por montagem: `saveAvatar` muda de identidade a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLook, userId]);

  const persistLook = useCallback(
    (nextLook: AvatarLook) => {
      setLook(nextLook);
      setHasSavedLook(true);
      saveAvatar.mutate({ look: nextLook, onlyIfEmpty: false }, { onError: () => toast.error("Não foi possível salvar o personagem. Tente de novo.") });
    },
    [saveAvatar],
  );

  const openStudio = useCallback(() => {
    setStudioLook(look);
    engineRef.current?.setMode("play");
    engineRef.current?.setPaused(true);
    setPanel("studio");
  }, [look, setPanel]);

  const closePanel = useCallback(() => {
    // Primeira visita: quem fecha o estúdio sem salvar fica com o visual sugerido, e ele não reabre sozinho.
    if (panel === "studio" && !hasSavedLook) persistLook(look);
    engineRef.current?.setPaused(false);
    engineRef.current?.setMode("play");
    setPanel("none");
  }, [panel, hasSavedLook, look, persistLook, setPanel]);

  const toggleMap = useCallback(() => {
    const isOpening = panel !== "map";
    engineRef.current?.setMode(isOpening ? "map" : "play");
    setPanel(isOpening ? "map" : "none");
  }, [panel, setPanel]);

  useEffect(() => {
    setStatus("loading");
    setPanel("none");
    let engine: StationEngine;
    try {
      engine = new StationEngine(hostRef.current!, {
        templateKey: initialStation.templateKey,
        roomNames: initialStation.roomNames,
        rooms: initialStation.rooms,
        look,
        appAccess,
        roomAccess,
        onEvent: (event) => {
          if (event.type === "ready") {
            setReadyEngine(engine);
            setStatus("ready");
            const stationPresence = new StationPresence({
              engine,
              fetchTicket: () => fetchJoinTokenRef.current(),
              getLook: () => lookRef.current,
              onStatus: (presenceStatus, colleagueCount) => setPresence({ status: presenceStatus, colleagueCount }),
              // Outro membro salvou a estação: aplica se for mais nova que a que está na tela (RF-3).
              onStationChanged: (next) => {
                if (next.version <= stationRef.current.version) return;
                stationRef.current = next;
                setStation(next);
                void refreshItemsRef.current();
              },
              onItemsChanged: () => void refreshItemsRef.current(),
            });
            presenceRef.current = stationPresence;
            void stationPresence.start();
            if (!hasSavedLook) {
              setStudioLook(look);
              engine.setPaused(true);
              setPanel("studio");
            }
          }
          if (event.type === "error") setStatus("error", event.message);
          if (event.type === "roomChange") setCurrentRoom(event.room);
          if (event.type === "measure") setMeasure((current) => ({ pending: event.pending, distance: event.distance ?? (event.pending ? current.distance : null) }));
          if (event.type === "interactionChange") setInteraction(event.interaction);
          if (event.type === "lockedDoor") toast.error(`Porta trancada: você não tem acesso a ${event.room.name}`);
          if (event.type === "qualityChange") setQuality(event.tier);
          if (event.type === "decorPlacement") setPlacement(event.state);
          if (event.type === "decorConfirm") confirmPlacementRef.current(event.state);
          if (event.type === "decorPick") setSelectedDecorId(event.id);
          if (event.type === "decorHidden") setHiddenDecorIds(new Set(event.ids));
          if (event.type === "carPick" || event.type === "postPick") productionPickRef.current(event);
          if (event.type === "moveStart") setMovingMode(event.isDrag ? "drag" : "click");
          if (event.type === "moveEnd") setMovingMode(null);
          if (event.type === "moveBlocked") toast.error("Lugar ocupado: solte num espaço livre, longe de pessoas e objetos.");
          if (event.type === "moveDrop") moveDropRef.current(event);
          if (event.type === "nerpCellPick") {
            setNerpShelfId(event.shelfId);
            setNerpLoadId(null);
          }
          if (event.type === "dockTruckPick") {
            setNerpLoadId(event.loadId);
            setNerpShelfId(null);
          }
        },
      });
    } catch (error) {
      setStatus(error instanceof WebGLUnavailableError ? "no-webgl" : "error", "Não foi possível abrir a estação 3D.");
      return;
    }
    engineRef.current = engine;
    void engine.start();
    return () => {
      presenceRef.current?.stop();
      presenceRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // O motor nasce uma vez com o estado inicial; mudanças depois vão por setStation/setLook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, setStatus, setCurrentRoom, setQuality, setPanel]);

  // O rascunho espera a pessoa parar de mexer: remontar a estação a cada tecla pesa.
  useEffect(() => {
    if (!readyEngine) return;
    const shown = { ...(draftStation ?? station), roomNames: station.roomNames };
    const last = shownStationRef.current;
    if (last.templateKey === shown.templateKey && last.rooms === shown.rooms && last.roomNames === shown.roomNames) return;
    const timer = setTimeout(
      () => {
        shownStationRef.current = shown;
        readyEngine.setStation(shown.templateKey, shown.roomNames, shown.rooms);
        setLayoutVersion((version) => version + 1);
      },
      draftStation && !draftStation.isInstant ? DRAFT_PREVIEW_DELAY_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [readyEngine, draftStation, station]);

  useEffect(() => {
    readyEngine?.setOrbitMode(isOrbitMode);
  }, [readyEngine, isOrbitMode]);

  useEffect(() => {
    readyEngine?.setMeasureMode(isMeasuring);
    setMeasure({ pending: false, distance: null });
  }, [readyEngine, isMeasuring]);

  useEffect(() => {
    readyEngine?.setViewMode(viewMode);
  }, [readyEngine, viewMode]);

  // Pinça do trackpad por cima de etiquetas e painéis: sem isto o Chrome dá zoom na página inteira. Na cena, o próprio
  // motor já trata. O Safari manda a pinça como "gesture".
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !readyEngine) return;
    const isOnScene = (target: EventTarget | null) => target instanceof HTMLCanvasElement;
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || isOnScene(event.target)) return;
      event.preventDefault();
      readyEngine.zoomByWheel(event);
    };
    let lastScale = 1;
    const handleGestureStart = (event: Event) => {
      event.preventDefault();
      lastScale = 1;
    };
    const handleGestureChange = (event: Event) => {
      event.preventDefault();
      const scale = (event as Event & { scale?: number }).scale ?? 1;
      readyEngine.zoomBy(scale / lastScale);
      lastScale = scale;
    };
    root.addEventListener("wheel", handleWheel, { passive: false });
    root.addEventListener("gesturestart", handleGestureStart);
    root.addEventListener("gesturechange", handleGestureChange);
    return () => {
      root.removeEventListener("wheel", handleWheel);
      root.removeEventListener("gesturestart", handleGestureStart);
      root.removeEventListener("gesturechange", handleGestureChange);
    };
  }, [readyEngine]);

  // Sala NERP (spec 0134): uma por estação nesta versão; o galpão é lido do WMS do NERP.
  // `layoutVersion` muda a cada setStation: é o sinal de que as salas do motor mudaram.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nerpRoomKey = useMemo(() => (readyEngine ? (readyEngine.roomsOfKind("nerp")[0]?.key ?? null) : null), [readyEngine, layoutVersion]);

  // Fila, balcão e guichês de cada sala de NasaChat (specs 0121, 0130 e 0131): a sala ligada a um número recebe o
  // bloco do funil dela; a sala sem número, o de todos os funis da pessoa. Refeito a cada leitura e a cada estação nova.
  useEffect(() => {
    // Antes da primeira leitura não manda nada: a primeira leitura aparece no lugar, sem desfile pela entrada.
    if (!readyEngine || !indicators) return;
    const inputs = new Map<string, ChatRoomInput>();
    readyEngine.roomsOfKind("chat").forEach((room) => {
      const trackingId = room.config?.trackingId;
      const block = trackingId ? indicators?.chatRooms?.[trackingId] : indicators?.chat;
      if (!block) return;
      inputs.set(room.key, {
        waiting: block.leads,
        overflow: Math.max(0, block.waitingCount - block.leads.length),
        serving: block.servingLeads,
        attendants: block.attendants,
      });
    });
    readyEngine.setChatRooms(inputs, userId);
  }, [readyEngine, indicators, userId, layoutVersion]);

  // Salas de Produção (spec 0131, seção 11): cada uma recebe o workspace dela a cada leitura e a cada estação nova.
  useEffect(() => {
    if (!readyEngine || !indicators) return;
    const inputs = new Map<string, ProductionRoomInput>();
    readyEngine.roomsOfKind("production").forEach((room) => {
      const workspaceId = room.config?.workspaceId;
      const block = workspaceId ? indicators?.production?.[workspaceId] : undefined;
      if (block) inputs.set(room.key, block);
    });
    readyEngine.setProductionRooms(inputs);
  }, [readyEngine, indicators, layoutVersion]);

  const productionCards = useMemo(() => {
    const cards = new Map<string, { card: ProductionCard; workspaceId: string }>();
    Object.entries(indicators?.production ?? {}).forEach(([workspaceId, block]) => block.cards.forEach((card) => cards.set(card.id, { card, workspaceId })));
    return cards;
  }, [indicators]);

  // Decoração (spec 0118): o motor desenha o que o servidor tem; a cada lista nova, confere o que ficou fora da estação.
  useEffect(() => {
    if (!readyEngine || !decorItems) return;
    readyEngine.setDecorItems(decorItems);
  }, [readyEngine, decorItems]);

  // Qualquer outro painel (mapa, estúdio, editor) encerra o modo Decorar no motor.
  useEffect(() => {
    engineRef.current?.setDecorMode(panel === "decor", isTouch);
  }, [panel, isTouch]);

  const toggleDecor = () => {
    const isOpening = panel !== "decor";
    if (panel === "map") toggleMap();
    setSideTarget(null);
    setIsAttentionOpen(false);
    setSelectedDecorId(null);
    setPanel(isOpening ? "decor" : "none");
  };

  const chooseDecor = (itemKey: string, movingId: string | null = null) => {
    placementRequestKeyRef.current = crypto.randomUUID();
    setSelectedDecorId(null);
    void engineRef.current?.startDecorPlacement(itemKey, movingId);
  };

  const afterItemsChanged = () => {
    presenceRef.current?.publishItemsChanged();
  };

  const showItemError = (error: Error) => {
    toast.error(error.message);
    void refreshItems();
  };

  const confirmPlacement = (state: DecorPlacementState) => {
    const onSuccess = () => {
      engineRef.current?.cancelDecorPlacement();
      afterItemsChanged();
    };
    if (state.movingId) {
      const current = decorItems?.find((item) => item.id === state.movingId);
      if (!current) return;
      moveItem.mutate({ id: current.id, version: current.version, x: state.x, z: state.z, quarterTurns: state.quarterTurns }, { onSuccess, onError: showItemError });
      return;
    }
    placeItem.mutate(
      { requestKey: placementRequestKeyRef.current, itemKey: state.itemKey, x: state.x, z: state.z, quarterTurns: state.quarterTurns },
      { onSuccess, onError: showItemError },
    );
  };
  useEffect(() => {
    confirmPlacementRef.current = confirmPlacement;
  });

  const rotateItem = (item: StationDecorItem) => {
    moveItem.mutate(
      { id: item.id, version: item.version, x: item.x, z: item.z, quarterTurns: (item.quarterTurns + 1) % 4 },
      { onSuccess: afterItemsChanged, onError: showItemError },
    );
  };

  const removeItem = (item: StationDecorItem) => {
    pickUpItem.mutate(
      { id: item.id, version: item.version },
      {
        onSuccess: () => {
          setSelectedDecorId(null);
          afterItemsChanged();
        },
        onError: showItemError,
      },
    );
  };

  const changeItemRole = (item: StationDecorItem, role: ItemRole | null, roleUserId: string | null) => {
    setItemRole.mutate({ id: item.id, version: item.version, role, roleUserId }, { onSuccess: afterItemsChanged, onError: showItemError });
  };

  const isDecorBusy = placeItem.isPending || moveItem.isPending || pickUpItem.isPending || setItemRole.isPending;
  const decorThumbnailOf = useCallback((itemKey: string) => engineRef.current?.decorThumbnail(itemKey) ?? Promise.resolve(null), []);

  const openSidePanel = (target: SidePanelTarget | null) => {
    setIsAttentionOpen(false);
    setSideTarget(target);
  };

  const pickLead = (leadId: string) => {
    const lead = findChatLead(indicators, leadId);
    openSidePanel({ type: "lead", id: leadId, name: lead?.name ?? "Cliente" });
  };

  const pickCar = (label: CarLabel, card: { id: string; vehicle: string }, workspaceId: string) => {
    openSidePanel({ type: "car", id: card.id, name: card.vehicle, workspaceId, columnId: label.columnId, placeText: label.placeText, workerName: label.workerName, workerTitle: label.workerTitle });
  };

  const pickPost = (label: LiftLabel) => {
    const [title, workerName = ""] = label.text.split(" · ");
    openSidePanel({ type: "post", roomKey: label.roomKey, columnId: label.columnId, title, workerName });
  };

  // Clique no veículo ou no posto 3D (o motor avisa): abre o mesmo painel da etiqueta.
  const pickProduction = (event: { type: "carPick"; cardId: string } | { type: "postPick"; roomKey: string; columnId: string }) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (event.type === "postPick") {
      const label = engine.liftLabels().find((candidate) => candidate.roomKey === event.roomKey && candidate.columnId === event.columnId);
      if (label) pickPost(label);
      return;
    }
    const entry = productionCards.get(event.cardId);
    const label = engine.carLabels().find((candidate) => candidate.cardId === event.cardId);
    if (entry && label) pickCar(label, entry.card, entry.workspaceId);
  };
  // Objeto solto no modo mover (seção 13). Posto: novo lugar na sala dele. Veículo: outro posto ou outra sala mudam o
  // cartão no workspace; o piso da mesma sala guarda o lugar enquanto ele espera. Veículo num posto não larga o posto.
  const dropObject = (event: Extract<StationEngineEvent, { type: "moveDrop" }>) => {
    const rooms = station.rooms;
    const roundMeters = (value: number) => Math.round(value * 10) / 10;
    if (event.target.type === "post") {
      const { roomKey, columnId } = event.target;
      if (!canEdit || !rooms) return toast.error("Só quem edita a estação muda os postos de lugar.");
      if (event.roomKey !== roomKey || !event.room) return toast.error("O posto fica dentro da sala dele: solte no piso da mesma sala.");
      const local = worldToLocal(event.room, event.x, event.z);
      const [side, indexText] = roomKey.split("-") as ["top" | "bottom", string];
      const nextRooms = {
        ...rooms,
        [side]: rooms[side].map((room, index) =>
          index === Number(indexText)
            ? { ...room, stationOverrides: { ...room.stationOverrides, [columnId]: { ...room.stationOverrides?.[columnId], x: roundMeters(local.x), z: roundMeters(local.z) } } }
            : room,
        ),
      };
      return saveDroppedRooms(nextRooms);
    }
    const { cardId } = event.target;
    const entry = productionCards.get(cardId);
    if (!entry) return;
    const onError = (error: Error) => toast.error(error.message);
    if (!event.roomKey) return toast.error("Solte o veículo dentro de uma sala de Produção.");
    if (event.stationColumnId && event.stationColumnId !== entry.card.columnId) {
      return moveCard.mutate({ cardId, columnId: event.stationColumnId }, { onError });
    }
    if (event.roomKey !== event.currentRoomKey) {
      // Mesma regra do servidor ("Ir para setor"): primeira coluna de espera da sala, senão a primeira de posto. Com a
      // coluna já escolhida aqui, o veículo vai para o setor na hora.
      const roles = event.room?.config?.columnRoles ?? {};
      const columns = indicators?.production?.[entry.workspaceId]?.columns ?? [];
      const columnId = columns.find((column) => roles[column.id] === "waiting")?.id ?? columns.find((column) => roles[column.id] === "station")?.id;
      if (!columnId || event.room?.config?.workspaceId !== entry.workspaceId) return toast.error("Esse setor não mostra o workspace deste veículo.");
      return moveCard.mutate({ cardId, columnId }, { onError });
    }
    if (event.isOnStation) return toast.info("O veículo está no posto. Para tirá-lo, solte em outro posto ou em outra sala.");
    if (!canEdit || !rooms || !event.room) return toast.error("Só quem edita a estação muda o lugar de espera do veículo.");
    const local = worldToLocal(event.room, event.x, event.z);
    const current = rooms.vehicleOverrides?.[cardId];
    saveDroppedRooms({
      ...rooms,
      vehicleOverrides: { ...rooms.vehicleOverrides, [cardId]: { ...current, spot: { roomKey: event.room.key, x: roundMeters(local.x), z: roundMeters(local.z) } } },
    });
  };
  const moveDropRef = useRef(dropObject);
  const productionPickRef = useRef(pickProduction);
  useEffect(() => {
    productionPickRef.current = pickProduction;
    moveDropRef.current = dropObject;
  });

  const pickAttention = (item: AttentionItem) => {
    const room = engineRef.current?.firstRoomOfKind(item.roomKind);
    setIsAttentionOpen(false);
    if (!room) return;
    engineRef.current?.walkToRoom(room.key);
    setSideTarget({ type: "room", room });
  };

  // Emote: anima aqui e avisa os colegas. O limite de um a cada 2 s vale para os dois (spec 0120, RNF-4).
  const playEmote = (key: EmoteKey) => {
    if (presenceRef.current?.publishEmote(key) ?? true) engineRef.current?.playEmote(key);
  };
  const playEmoteRef = useRef(playEmote);
  useEffect(() => {
    playEmoteRef.current = playEmote;
  });

  // Botão de proximidade (spec 0120, RF-5): "Falar com" acena dos dois lados e abre o colega; o resto abre a sala.
  const runInteraction = useCallback(() => {
    if (!interaction) return;
    if (interaction.kind === "colleague") {
      if (presenceRef.current?.publishEmote("wave") ?? true) engineRef.current?.wave(interaction.id);
      setSideTarget({ type: "colleague", id: interaction.id, name: interaction.name });
      return;
    }
    if (interaction.kind === "lead") {
      setSideTarget({ type: "lead", id: interaction.id, name: interaction.name });
      return;
    }
    setSideTarget({ type: "room", room: interaction.room });
  }, [interaction]);

  useEffect(() => {
    if (status !== "ready") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || panel === "studio" || panel === "editor") return;
      const key = event.key.toLowerCase();
      // Esc que o motor já usou para cancelar o modo mover não fecha o painel.
      if (key === "escape" && event.defaultPrevented) return;
      if (panel === "decor") {
        if (key === "r" && placement) engineRef.current?.rotateDecorPlacement();
        if (key === "escape") {
          if (placement) engineRef.current?.cancelDecorPlacement();
          else if (selectedDecorId) setSelectedDecorId(null);
          else toggleDecor();
        }
        return;
      }
      if (key === "m") {
        setSideTarget(null);
        toggleMap();
      }
      if (key === "v" && panel === "none" && !event.repeat) setViewMode(nextViewMode);
      if (key === "escape" && isMeasuring) {
        setIsMeasuring(false);
        return;
      }
      if (key === "escape" && panel === "map") toggleMap();
      if (key === "escape" && panel === "none") {
        setSideTarget(null);
        setIsAttentionOpen(false);
      }
      if (key === "e" && panel === "none" && !event.repeat) runInteraction();
      const emote = EMOTES[Number(key) - 1];
      if (emote && panel === "none" && !event.repeat) playEmoteRef.current(emote.key);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // `toggleDecor` muda a cada render; o efeito já roda de novo pelas outras dependências.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, panel, toggleMap, runInteraction, placement, selectedDecorId, isMeasuring]);

  const saveLook = (nextLook: AvatarLook) => {
    persistLook(nextLook);
    presenceRef.current?.publishLook(nextLook);
    engineRef.current?.setLook(nextLook);
    engineRef.current?.setPaused(false);
    setPanel("none");
  };

  const applyStation = (next: StationSettings) => {
    setStation(next);
    setDraftStation(null);
  };
  const previewRooms = useCallback(
    (rooms: StationRooms | null) => setDraftStation(rooms ? { templateKey: station.templateKey, rooms } : null),
    [station.templateKey],
  );

  const saveStation = (templateKey: string, roomNames: RoomNames, rooms: StationRooms, options: { isQuiet?: boolean; onFailure?: () => void } = {}) => {
    updateStation.mutate(
      { templateKey, roomNames, rooms, version: station.version },
      {
        onSuccess: ({ station: saved }) => {
          applyStation(saved);
          presenceRef.current?.publishStation(saved);
          if (options.isQuiet) return;
          setPanel("none");
          toast.success("Estação atualizada para toda a empresa.");
        },
        onError: (error) => {
          options.onFailure?.();
          // Outra pessoa salvou antes (CB-2): mostra a versão nova em vez de sobrescrever o trabalho dela.
          const conflictStation = (error as { data?: { station?: StationSettings } }).data?.station;
          if (conflictStation) applyStation(conflictStation);
          toast.error(error.message);
        },
      },
    );
  };

  // Objeto solto na estação: aparece no lugar novo na hora e volta se o servidor recusar.
  const saveDroppedRooms = (rooms: StationRooms) => {
    setDraftStation({ templateKey: station.templateKey, rooms, isInstant: true });
    saveStation(station.templateKey, station.roomNames, rooms, { isQuiet: true, onFailure: () => setDraftStation(null) });
  };

  const pickRoom = (roomKey: string) => {
    engineRef.current?.walkToRoom(roomKey);
    toggleMap();
  };

  // Colega escolhido na lista do mapa: fecha o mapa e abre o painel dele (o painel só aparece fora do mapa).
  const pickColleague = (colleague: ColleagueInfo) => {
    toggleMap();
    openSidePanel({ type: "colleague", id: colleague.id, name: colleague.name });
  };

  const walkToRoom = (roomKey: string) => {
    engineRef.current?.walkToRoom(roomKey);
    setSideTarget(null);
  };

  const walkToColleague = (id: string) => {
    engineRef.current?.walkToColleague(id);
    setSideTarget(null);
  };

  const downloadCapture = async () => {
    const image = await engineRef.current?.captureImage();
    if (!image) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(image);
    link.download = `orbita-station-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div ref={rootRef} className="sg relative h-dvh w-full overflow-clip bg-black text-white">
      <StationPointsBurst onAward={handlePointsAward} />
      {/* overflow-clip, não hidden: com hidden o navegador rolava a estação para fora da tela ao focar uma etiqueta ou um
          campo do painel (tela preta). A estação nunca rola. */}
      <div ref={hostRef} className="absolute inset-0" />

      {status === "loading" && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="flex items-center gap-3 rounded-full bg-black/40 px-5 py-3 text-sm backdrop-blur">
            <Spinner /> Montando a estação…
          </div>
        </div>
      )}
      {(status === "no-webgl" || status === "error") && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div className="max-w-sm rounded-2xl bg-black/50 p-6 text-center backdrop-blur">
            <p className="font-semibold">
              {status === "no-webgl" ? "Seu navegador não consegue mostrar a estação 3D" : errorMessage}
            </p>
            <p className="mt-2 text-sm text-white/70">
              {status === "no-webgl"
                ? "A estação precisa de WebGL 2. Atualize o navegador ou ative a aceleração de hardware nas configurações."
                : "Recarregue a página. Se continuar, avise o suporte."}
            </p>
          </div>
        </div>
      )}

      {status === "ready" && readyEngine && panel === "map" && <StationMapLabels engine={readyEngine} onPickRoom={pickRoom} onPickColleague={pickColleague} />}
      {status === "ready" && readyEngine && panel !== "map" && panel !== "studio" && <ColleagueNameLabels engine={readyEngine} />}
      {/* No mapa só os nomes das salas: de longe as etiquetas de pessoas e veículos se amontoam. Fora do mapa, a oficina
          tem etiquetas também vista do corredor. */}
      {movingMode && (
        <div className="pointer-events-auto absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-primary/60 bg-background/85 px-4 py-2 text-sm font-semibold shadow-[0_0_24px_-4px_color-mix(in_oklab,var(--primary)_70%,transparent)] backdrop-blur-xl">
          {movingMode === "drag" ? "Solte onde ele vai ficar" : "Clique onde ele vai ficar"}
          <button type="button" className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" onClick={() => engineRef.current?.cancelMove()}>
            Cancelar (Esc)
          </button>
        </div>
      )}
      {status === "ready" && readyEngine && productionCards.size > 0 && (panel === "none" || panel === "map") && (
        // Arrastando um objeto, as etiquetas não pegam o mouse: soltar em cima de uma não abre o painel dela.
        <div className={movingMode ? "pointer-events-none [&_*]:!pointer-events-none" : undefined}>
          <ProductionLabels
            engine={readyEngine}
            cards={productionCards}
            showCars
            onPickCar={pickCar}
            onPickPost={pickPost}
          />
        </div>
      )}
      {status === "ready" && readyEngine && nerpRoomKey && (
        <NerpWarehouseOverlay
          engine={readyEngine}
          roomKey={nerpRoomKey}
          isInside={panel === "none" && currentRoom?.kind === "nerp"}
          selectedShelfId={nerpShelfId}
          onSelectShelf={setNerpShelfId}
          selectedLoadId={nerpLoadId}
          onSelectLoad={setNerpLoadId}
          canEdit={canEdit}
          onTasksChange={handleWarehouseTasks}
        />
      )}
      {status === "ready" && readyEngine && allChatBlocks(indicators).length > 0 && panel === "none" && currentRoom?.kind === "chat" && (
        <>
          <QueueLabels engine={readyEngine} leads={allChatBlocks(indicators).flatMap((block) => block.leads)} onPickLead={pickLead} />
          <CounterLabels engine={readyEngine} servingLeads={allChatBlocks(indicators).flatMap((block) => block.servingLeads)} onPickLead={pickLead} />
        </>
      )}

      {presence.status === "replaced" && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-black/70 p-6 backdrop-blur-sm">
          <div className="max-w-sm space-y-4 rounded-2xl bg-black/60 p-6 text-center">
            <p className="font-semibold">A estação foi aberta em outra aba</p>
            <p className="text-sm text-white/70">Você só aparece para os colegas numa aba por vez.</p>
            <Button onClick={() => window.location.reload()}>Usar esta aba</Button>
          </div>
        </div>
      )}

      {status === "ready" && panel !== "studio" && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-4">
            <div className="sg-panel pointer-events-auto px-4 py-2">
              {organizationName && <p className="sg-heading truncate">{organizationName}</p>}
              {panel === "map" ? (
                <>
                  <p className="sg-muted text-xs font-bold uppercase tracking-wider">Mapa da estação</p>
                  <p className="text-lg font-black leading-tight">Escolha uma sala para ir até ela</p>
                </>
              ) : (
                <>
                  <p className="sg-muted text-xs font-bold uppercase tracking-wider">{currentRoom ? (currentRoom.module === "—" ? "Sala" : currentRoom.module) : "Circulação"}</p>
                  <p className="text-lg font-black leading-tight">{currentRoom ? currentRoom.name : "Corredor"}</p>
                </>
              )}
            </div>
            {panel !== "map" && <StationStatsBar userId={userId} myTasks={myTasks} isTaskGoalReached={isTaskGoalReached} />}
            <div className="pointer-events-auto flex items-center gap-2.5">
              <button
                type="button"
                className="sg-icon-btn"
                aria-label={`O que pede atenção (${attention.length})`}
                aria-pressed={isAttentionOpen}
                onClick={() => {
                  if (panel === "map") toggleMap();
                  setSideTarget(null);
                  setIsAttentionOpen(!isAttentionOpen);
                }}
              >
                <Bell />
                {attention.length > 0 && <span className="sg-count">{attention.length}</span>}
              </button>
              <button
                type="button"
                className="sg-icon-btn"
                aria-label={isToolbarOpen ? "Recolher as edições" : "Edições: mapa, visão, emojis, decorar, personagem e editar"}
                title={isToolbarOpen ? "Recolher" : "Edições"}
                aria-expanded={isToolbarOpen}
                aria-pressed={isToolbarOpen}
                onClick={() => setIsToolbarOpen((isOpen) => !isOpen)}
              >
                <SlidersHorizontal />
              </button>
              {isToolbarOpen && (
                <>
                <button type="button" className="sg-icon-btn" aria-label="Mapa da estação (M)" aria-pressed={panel === "map"} onClick={toggleMap}>
                  <MapIcon />
                </button>
                <button
                  type="button"
                  className="sg-icon-btn"
                  aria-label={`${VIEW_MODE_NEXT_LABEL[viewMode]} (V)`}
                  title={`${VIEW_MODE_NEXT_LABEL[viewMode]} (V)`}
                  aria-pressed={viewMode !== "top"}
                  onClick={() => setViewMode(nextViewMode)}
                >
                  <Eye />
                </button>
                {panel === "none" && <EmoteMenu showKeys={!isTouch} onEmote={playEmote} />}
                {canEdit && (
                  <button type="button" className="sg-icon-btn" aria-label="Decorar a estação" aria-pressed={panel === "decor"} onClick={toggleDecor}>
                    <Armchair />
                  </button>
                )}
                <button type="button" className="sg-icon-btn" aria-label="Estúdio do personagem" onClick={openStudio}>
                  <UserRound />
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className="sg-icon-btn"
                    aria-label="Editar a estação"
                    aria-pressed={panel === "editor"}
                    onClick={() => setPanel(panel === "editor" ? "none" : "editor")}
                  >
                    <PencilRuler />
                  </button>
                )}
                </>
              )}
              <button type="button" className="sg-icon-btn" aria-label="Baixar print da cena" onClick={downloadCapture}>
                <Camera />
              </button>
            </div>
          </div>

          <div className="pointer-events-none absolute bottom-0 right-0 flex flex-col items-end gap-2 p-4">
            {isMeasuring && (
              <div className="pointer-events-auto max-w-64 rounded-xl bg-black/60 p-3 text-xs text-white backdrop-blur" aria-live="polite">
                <p className="font-semibold">Régua</p>
                <p className="mt-1 text-white/80">
                  {measure.pending
                    ? "Agora clique no segundo ponto. Segure Shift para medir só a altura."
                    : "Clique no primeiro ponto: chão, pilar, parede ou telhado. Arraste para mover a vista."}
                </p>
                {measure.distance !== null && !measure.pending && (
                  <p className="mt-1 text-base font-bold">{measure.distance.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m</p>
                )}
                <div className="mt-2 flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => engineRef.current?.clearMeasurements()}>
                    <Eraser /> Limpar
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setIsMeasuring(false)}>
                    Fechar
                  </Button>
                </div>
              </div>
            )}
            <div className="pointer-events-auto flex flex-col items-end gap-1">
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant={isMeasuring ? "default" : "secondary"}
                  aria-label="Régua: medir distâncias"
                  aria-pressed={isMeasuring}
                  title={isMeasuring ? "Régua ligada: clique em dois pontos para medir (Esc desliga)" : "Régua: medir distâncias"}
                  onClick={() => setIsMeasuring((isOn) => !isOn)}
                >
                  <Ruler />
                </Button>
                {isOrbitMode && (
                  <Button size="icon" variant="secondary" aria-label="Voltar à vista padrão" title="Voltar à vista padrão" onClick={() => engineRef.current?.resetCameraAngle()}>
                    <RotateCcw />
                  </Button>
                )}
                <Button
                  size="icon"
                  variant={isOrbitMode ? "default" : "secondary"}
                  aria-label="Girar a vista em 3D"
                  aria-pressed={isOrbitMode}
                  title={isOrbitMode ? "Girar em 3D ligado: arraste para girar a estação" : "Girar a vista em 3D"}
                  onClick={() => setIsOrbitMode((isOn) => !isOn)}
                >
                  <Rotate3dIcon className="size-6" />
                </Button>
              </div>
              <Button size="icon" variant="secondary" aria-label="Aproximar" onClick={() => engineRef.current?.zoomBy(1.15)}>
                <Plus />
              </Button>
              <Button size="icon" variant="secondary" aria-label="Afastar" onClick={() => engineRef.current?.zoomBy(1 / 1.15)}>
                <Minus />
              </Button>
            </div>
            <span className="rounded-full bg-black/40 px-3 py-1 text-xs text-white/80 backdrop-blur" aria-live="polite">
              {presence.status === "connected"
                ? presence.colleagueCount === 0
                  ? "Só você na estação"
                  : `${presence.colleagueCount} ${presence.colleagueCount === 1 ? "colega" : "colegas"} na estação`
                : presence.status === "connecting"
                  ? "Conectando aos colegas…"
                  : "Colegas indisponíveis agora"}
            </span>
            <button
              type="button"
              className="pointer-events-auto rounded-full bg-black/40 px-3 py-1 text-xs text-white/80 backdrop-blur"
              onClick={() => engineRef.current?.setQuality(quality === "medio" ? "leve" : "medio")}
            >
              Gráfico: {quality === "medio" ? "médio" : "leve"}
            </button>
          </div>

          {isTouch ? (
            <div className="pointer-events-none absolute bottom-0 left-0 p-6">
              <TouchJoystick onMove={(x, y) => engineRef.current?.setMoveInput(x, y)} />
            </div>
          ) : (
            <p className="pointer-events-none absolute bottom-4 left-4 rounded-full bg-black/40 px-3 py-1 text-xs text-white/80 backdrop-blur">
              WASD ou setas para andar · E interage · M abre o mapa · roda do mouse para aproximar
            </p>
          )}

          {panel === "none" && interaction && !sideTarget && (
            <div className="pointer-events-none absolute inset-x-0 bottom-28 flex justify-center px-4 sm:bottom-16">
              <InteractionPrompt interaction={interaction} showKey={!isTouch} onRun={runInteraction} />
            </div>
          )}
        </>
      )}

      {status === "ready" && readyEngine && (panel === "none" || panel === "map") && sideTarget && (
        <StationSidePanel
          engine={readyEngine}
          target={sideTarget}
          currentRoom={currentRoom}
          appAccess={appAccess}
          indicators={indicators}
          isIndicatorsStale={indicatorsQuery.isError}
          canEdit={canEdit}
          rooms={station.rooms}
          isSaving={updateStation.isPending}
          onSaveRooms={(rooms) => saveStation(station.templateKey, station.roomNames, rooms)}
          onPreviewRooms={previewRooms}
          onWalkToRoom={walkToRoom}
          onWalkToColleague={walkToColleague}
          onPickLead={pickLead}
          onClose={() => setSideTarget(null)}
        />
      )}

      {status === "ready" && panel === "none" && isAttentionOpen && (
        <AttentionPanel
          items={attention}
          updatedAt={indicators?.generatedAt ?? null}
          isStale={indicatorsQuery.isError}
          onPick={pickAttention}
          onClose={() => setIsAttentionOpen(false)}
        />
      )}

      {status === "ready" && panel === "decor" && canEdit && (
        <DecorPanel
          items={decorItems ?? []}
          hiddenIds={hiddenDecorIds}
          selectedId={selectedDecorId}
          isBusy={isDecorBusy}
          onChoose={(itemKey) => chooseDecor(itemKey)}
          onMove={(item) => chooseDecor(item.itemKey, item.id)}
          onRotate={rotateItem}
          onPickUp={removeItem}
          onDeselect={() => setSelectedDecorId(null)}
          onClose={toggleDecor}
          thumbnailOf={decorThumbnailOf}
          initialCategory={suggestedDecorCategory(currentRoom)}
          people={editorOptions.data?.people ?? []}
          onSetRole={changeItemRole}
        />
      )}
      {status === "ready" && panel === "decor" && placement && (
        <div className="pointer-events-none absolute inset-x-0 bottom-28 flex justify-center px-4 sm:bottom-16 sm:right-80">
          <PlacementBar
            state={placement}
            isBusy={isDecorBusy}
            onRotate={() => engineRef.current?.rotateDecorPlacement()}
            onConfirm={() => engineRef.current?.confirmDecorPlacement()}
            onCancel={() => engineRef.current?.cancelDecorPlacement()}
          />
        </div>
      )}

      {status === "ready" && panel === "editor" && canEdit && (
        <StationEditor station={station} isSaving={updateStation.isPending} onSave={saveStation} onPreview={setDraftStation} onClose={() => setPanel("none")} />
      )}

      {status === "ready" && readyEngine && panel === "studio" && studioLook && (
        <AvatarStudio engine={readyEngine} initialLook={studioLook} onSave={saveLook} onClose={closePanel} />
      )}
    </div>
  );
}
