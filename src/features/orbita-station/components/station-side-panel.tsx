"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ExternalLink, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ColleagueInfo, StationEngine } from "../engine/station-engine";
import { findChatLead, type ProductionCard, type RoomIndicators } from "../hooks/use-orbita-station";
import type { StationRooms } from "../lib/station-settings";
import { CarPanel } from "./car-panel";
import { PostPanel, type PostTarget } from "./station-post-panel";
import { ROOM_KINDS } from "../layout/room-kinds";
import type { RoomLayout } from "../layout/station-layout";
import { formatWait, waitSecondsSince } from "../lib/wait-time";
import { firstName } from "./interaction-prompt";
import { RoomIndicatorsSection, channelLabel } from "./room-indicators";

export type SidePanelTarget =
  | { type: "room"; room: RoomLayout }
  | { type: "colleague"; id: string; name: string }
  | { type: "lead"; id: string; name: string }
  | { type: "car"; id: string; name: string; workspaceId: string; columnId: string; placeText: string; workerName: string | null; workerTitle: string }
  | ({ type: "post" } & PostTarget);

/** Salas cujo painel mostra números lidos dos módulos (spec 0121). */
const KINDS_WITH_INDICATORS = new Set<RoomLayout["kind"]>(["chat", "terminal", "workspace", "finance", "agenda", "meeting", "sales", "production"]);

const TARGET_LABELS: Record<SidePanelTarget["type"], string> = { room: "Sala", colleague: "Colega", lead: "Cliente aguardando", car: "Veículo", post: "Posto" };

interface StationSidePanelProps {
  engine: StationEngine;
  target: SidePanelTarget;
  currentRoom: RoomLayout | null;
  appAccess: Readonly<Record<string, boolean>>;
  indicators: RoomIndicators | undefined;
  /** A última leitura dos indicadores falhou: o painel avisa que os números são da leitura anterior (spec 0135, RF-6). */
  isIndicatorsStale: boolean;
  /** Quem edita a estação (Master, ou quem a matriz liberar) também ajusta posição e modelo do veículo. */
  canEdit: boolean;
  /** Salas da estação e gravação: o painel do posto e o do veículo mudam a configuração da estação (RF-42, RF-43). */
  rooms: StationRooms | null;
  isSaving: boolean;
  onSaveRooms: (rooms: StationRooms) => void;
  /** Rascunho do posto ou do veículo, mostrado na estação antes de salvar; `null` volta ao salvo. */
  onPreviewRooms: (rooms: StationRooms | null) => void;
  onWalkToRoom: (roomKey: string) => void;
  onWalkToColleague: (id: string) => void;
  onPickLead: (leadId: string) => void;
  onClose: () => void;
}

/** Relógio de um segundo para as esperas na tela. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);
  return now;
}

/** Colegas mudam de sala o tempo todo: o painel relê do motor a cada meio segundo, sem guardar cópia. */
function useColleagues(engine: StationEngine) {
  const [colleagues, setColleagues] = useState<ColleagueInfo[]>(() => engine.colleagues());
  useEffect(() => {
    const timer = setInterval(() => setColleagues(engine.colleagues()), 500);
    return () => clearInterval(timer);
  }, [engine]);
  return colleagues;
}

/** Painel lateral da sala ou do colega (spec 0120, RF-6 e RF-7). Fecha com Esc pela tela da estação. */
export function StationSidePanel({
  engine,
  target,
  currentRoom,
  appAccess,
  indicators,
  isIndicatorsStale,
  canEdit,
  rooms,
  isSaving,
  onSaveRooms,
  onPreviewRooms,
  onWalkToRoom,
  onWalkToColleague,
  onPickLead,
  onClose,
}: StationSidePanelProps) {
  const colleagues = useColleagues(engine);
  // Veículo ou posto escolhido ganha o anel pulsante na estação enquanto o painel está aberto.
  const selectionKey = target.type === "car" ? `car:${target.id}` : target.type === "post" ? `post:${target.roomKey}:${target.columnId}` : null;
  useEffect(() => {
    if (!selectionKey) return;
    const [type, first, second] = selectionKey.split(":");
    engine.setSelection(type === "car" ? { type: "car", cardId: first } : { type: "post", roomKey: first, columnId: second });
    return () => engine.setSelection(null);
  }, [engine, selectionKey]);
  const now = useNow();

  return (
    <aside className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 max-h-[70dvh] overflow-y-auto rounded-t-3xl border-t border-primary/60 bg-background/75 p-5 shadow-[0_0_32px_-6px_color-mix(in_oklab,var(--primary)_70%,transparent)] backdrop-blur-xl sm:inset-y-3 sm:right-3 sm:left-auto sm:bottom-3 sm:max-h-none sm:w-80 sm:rounded-3xl sm:border">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-white/60">{TARGET_LABELS[target.type]}</span>
        <Button size="sm" variant="ghost" className="text-white/80" onClick={onClose}>
          Fechar <X />
        </Button>
      </div>
      {target.type === "room" ? (
        <RoomPanel
          engine={engine}
          room={target.room}
          colleagues={colleagues}
          isHere={currentRoom?.key === target.room.key}
          appAccess={appAccess}
          onWalkToRoom={onWalkToRoom}
          indicatorsSection={
            indicators && (
              <>
                <RoomIndicatorsSection kind={target.room.kind} indicators={indicators} now={now} onPickLead={onPickLead} />
                {target.room.kind === "production" && (
                  <p className="text-[11px] text-white/50">Gestos dos mecânicos são ilustrativos: só o lugar de cada carro vem do workspace.</p>
                )}
                {KINDS_WITH_INDICATORS.has(target.room.kind) && (
                  <p className="text-[11px] text-white/45">
                    {isIndicatorsStale ? "Sem conexão: dados de " : "Atualizado às "}
                    {new Date(indicators.generatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                )}
              </>
            )
          }
        />
      ) : target.type === "colleague" ? (
        <ColleaguePanel colleague={colleagues.find((colleague) => colleague.id === target.id)} name={target.name} onWalkToColleague={onWalkToColleague} />
      ) : target.type === "post" ? (
        <PostPanel key={`${target.roomKey}:${target.columnId}`} engine={engine} target={target} rooms={rooms} canEdit={canEdit} isSaving={isSaving} onSave={onSaveRooms} onPreview={onPreviewRooms} />
      ) : target.type === "car" ? (
        <CarPanel
          engine={engine}
          target={target}
          card={indicators?.production?.[target.workspaceId]?.cards.find((card) => card.id === target.id)}
          columnCards={indicators?.production?.[target.workspaceId]?.cards.filter((card) => card.columnId === target.columnId) ?? []}
          canEdit={canEdit}
          now={now}
          rooms={rooms}
          isSaving={isSaving}
          onSaveRooms={onSaveRooms}
          onPreviewRooms={onPreviewRooms}
          columns={indicators?.production?.[target.workspaceId]?.columns ?? []}
        />
      ) : (
        <LeadPanel
          lead={findChatLead(indicators, target.id)}
          name={target.name}
          now={now}
        />
      )}
    </aside>
  );
}

function RoomPanel({
  engine,
  room,
  colleagues,
  isHere,
  appAccess,
  onWalkToRoom,
  indicatorsSection,
}: {
  engine: StationEngine;
  room: RoomLayout;
  colleagues: ColleagueInfo[];
  isHere: boolean;
  appAccess: Readonly<Record<string, boolean>>;
  onWalkToRoom: (roomKey: string) => void;
  indicatorsSection: ReactNode;
}) {
  const kind = ROOM_KINDS[room.kind];
  const header = (
    <>
      <h2 className="text-xl font-semibold leading-tight">{room.name}</h2>
      {room.module !== "—" && <p className="text-sm text-white/60">{room.module}</p>}
    </>
  );
  if (!engine.isRoomOpenForMe(room.key)) {
    return (
      <div className="space-y-4">
        {header}
        <p className="flex gap-2 rounded-xl bg-destructive/20 p-3 text-sm text-white">
          <Lock className="mt-0.5 size-4 shrink-0" />
          Você não tem acesso a esta sala. Peça a um Master para liberar.
        </p>
      </div>
    );
  }
  const present = colleagues.filter((colleague) => colleague.room?.key === room.key);
  const links = kind.links.filter((link) => appAccess[link.appKey]);
  return (
    <div className="space-y-5">
      {header}
      {indicatorsSection}
      <section>
        <p className="mb-2 text-xs uppercase tracking-wider text-white/60">Pessoas aqui</p>
        <ul className="space-y-1 text-sm">
          {isHere && <li>Você</li>}
          {present.map((colleague) => (
            <li key={colleague.id}>{colleague.name}</li>
          ))}
          {!isHere && present.length === 0 && <li className="text-white/50">Ninguém na sala agora.</li>}
        </ul>
      </section>
      {links.length > 0 && (
        <div className="flex flex-col gap-2">
          {links.map((link) => (
            <Button key={link.href} asChild>
              {/* Aba nova: a estação continua aberta e conectada aos colegas nesta (spec 0120, D-4). */}
              <a href={link.href} target="_blank" rel="noopener noreferrer">
                Abrir {link.label} <ExternalLink />
              </a>
            </Button>
          ))}
        </div>
      )}
      {!isHere && (
        <Button variant="secondary" className="w-full" onClick={() => onWalkToRoom(room.key)}>
          Ir até a sala
        </Button>
      )}
    </div>
  );
}

function ColleaguePanel({ colleague, name, onWalkToColleague }: { colleague: ColleagueInfo | undefined; name: string; onWalkToColleague: (id: string) => void }) {
  const place = !colleague ? "Saiu da estação" : colleague.isRestricted ? "Em sala restrita" : (colleague.room?.name ?? "Corredor");
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold leading-tight">{colleague?.name ?? name}</h2>
      <p className="text-sm">
        <span className="text-white/60">Onde está: </span>
        {place}
      </p>
      {colleague && !colleague.isRestricted && (
        <Button variant="secondary" className="w-full" onClick={() => onWalkToColleague(colleague.id)}>
          Ir até {firstName(colleague.name)}
        </Button>
      )}
    </div>
  );
}

type ChatBlock = NonNullable<RoomIndicators["chat"]>;
type PanelLead = ChatBlock["leads"][number] | ChatBlock["servingLeads"][number];

/** Lead da fila ou de um guichê (specs 0121, RF-11, e 0130, RF-5): nome curto, canal, espera e quem atende. */
function LeadPanel({ lead, name, now }: { lead: PanelLead | undefined; name: string; now: number }) {
  if (!lead) {
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-semibold leading-tight">{name}</h2>
        <p className="text-sm text-white/70">Já foi respondido ou saiu da fila.</p>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold leading-tight">{lead.name}</h2>
      <div className="space-y-1 text-sm">
        <p>
          <span className="text-white/60">Canal: </span>
          {channelLabel(lead.channel)}
        </p>
        {"attendantName" in lead ? (
          <p>
            <span className="text-white/60">Em atendimento com: </span>
            <b>{lead.attendantName}</b>
          </p>
        ) : (
          <p>
            <span className="text-white/60">Esperando há: </span>
            <b className="tabular-nums">{formatWait(waitSecondsSince(lead.waitingSince, now))}</b>
          </p>
        )}
      </div>
      <Button asChild className="w-full">
        {/* Aba nova: a estação continua aberta e conectada aos colegas nesta (spec 0120, D-4). */}
        <a href={`/tracking-chat/${lead.conversationId}`} target="_blank" rel="noopener noreferrer">
          Abrir conversa <ExternalLink />
        </a>
      </Button>
    </div>
  );
}

