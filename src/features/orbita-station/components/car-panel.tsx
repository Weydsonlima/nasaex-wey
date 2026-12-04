"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, ClipboardList, ExternalLink, Loader2, MessageCircle, Move, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConstructUrl } from "@/hooks/use-construct-url";
import { useMoveProductionCard, useOrbitaProductionCard, useRenameProductionCard, useReorderProductionCard, type ProductionCard } from "../hooks/use-orbita-station";
import { VEHICLE_MODELS, VEHICLE_MODEL_LABELS, type StationRooms, type VehicleModel, type VehicleOverride } from "../lib/station-settings";
import { formatWait, waitSecondsSince } from "../lib/wait-time";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { StationEngine } from "../engine/station-engine";
import { GameBadge, GameButton } from "./game-ui";
import { ObjectPreviewBox } from "./object-preview-box";

interface CarTarget {
  id: string;
  name: string;
  workspaceId: string;
  columnId: string;
  placeText: string;
  workerName: string | null;
  workerTitle: string;
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <p>
      <span className="text-white/60">{label}: </span>
      {value}
    </p>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1 text-sm">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">{title}</h3>
      {children}
    </section>
  );
}

function Photo({ photoKey }: { photoKey: string }) {
  const url = useConstructUrl(photoKey);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md">
      {/* eslint-disable-next-line @next/next/no-img-element -- foto do checklist em bucket externo, sem otimização do Next */}
      <img src={url} alt="Foto do checklist" className="aspect-square w-full object-cover" />
    </a>
  );
}

/**
 * Painel do veículo da sala de Produção (spec 0131): carro, O.S. do checklist, cliente e atalho para o chat. Os
 * detalhes chegam só ao abrir; a placa e o telefone vêm do servidor apenas para quem pode vê-los.
 */
export function CarPanel({
  engine,
  target,
  card,
  columnCards,
  canEdit,
  now,
  rooms,
  isSaving,
  onSaveRooms,
  onPreviewRooms,
  columns,
}: {
  engine: StationEngine;
  target: CarTarget;
  card: ProductionCard | undefined;
  /** Cartões da mesma coluna, na ordem do workspace. */
  columnCards: readonly ProductionCard[];
  canEdit: boolean;
  now: number;
  rooms: StationRooms | null;
  isSaving: boolean;
  onSaveRooms: (rooms: StationRooms) => void;
  onPreviewRooms: (rooms: StationRooms | null) => void;
  /** Colunas do workspace do cartão, para "Mover de status". */
  columns: readonly { id: string; name: string }[];
}) {
  const details = useOrbitaProductionCard(card ? target.id : null);
  if (!card) {
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-semibold leading-tight">{target.name}</h2>
        <p className="text-sm text-white/70">Este veículo saiu da oficina.</p>
      </div>
    );
  }
  const data = details.data;
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <GameBadge>{target.placeText}</GameBadge>
        <h2 className="text-xl font-semibold leading-tight">{data?.vehicle ?? card.vehicle}</h2>
      </div>
      {canEdit && rooms ? (
        <VehicleLook key={card.id} engine={engine} cardId={card.id} rooms={rooms} isSaving={isSaving} onSaveRooms={onSaveRooms} onPreviewRooms={onPreviewRooms} />
      ) : (
        <ObjectPreviewBox engine={engine} target={{ type: "car", cardId: card.id }} rotation={rooms?.vehicleOverrides?.[card.id]?.rotation ?? 0} />
      )}
      <GameButton className="w-full" onClick={() => engine.startMove({ type: "car", cardId: card.id })}>
        <Move className="size-4" /> Mover o veículo
      </GameButton>
      <CarActions card={card} workspaceId={target.workspaceId} rooms={rooms} columns={columns} />
      {card.description && (
        <section className="space-y-1 rounded-2xl border border-destructive/60 bg-destructive/15 p-3 text-sm">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-destructive">
            <TriangleAlert className="size-4" /> Descrição no workspace
          </h3>
          <p className="whitespace-pre-line">{card.description}</p>
        </section>
      )}
      {canEdit && <CarAdjustments card={card} columnCards={columnCards} />}
      <Section title="Veículo">
        <Row label="Placa" value={(data?.plate ?? card.plate) && <b className="font-mono">{data?.plate ?? card.plate}</b>} />
        <Row label="Cor" value={data?.color ?? card.color} />
        <Row label="Km" value={data?.km} />
        <Row label="Onde está" value={target.placeText} />
        <Row label={target.workerTitle} value={target.workerName} />
        <Row label="Na oficina há" value={<b className="tabular-nums">{formatWait(waitSecondsSince(card.since, now))}</b>} />
      </Section>
      {details.isPending && (
        <p className="flex items-center gap-2 text-sm text-white/60">
          <Loader2 className="size-4 animate-spin" /> Carregando a O.S.…
        </p>
      )}
      {details.isError && <p className="text-sm text-destructive">{details.error.message}</p>}
      {data && (
        <>
          <Section title="Cliente">
            <Row label="Nome" value={data.client.name} />
            <Row label="Como chegou" value={data.client.howFound} />
            <Row label="Telefone" value={data.client.phone} />
            {data.chat && (
              <Button asChild size="sm" className="mt-2 w-full">
                {/* Aba nova: a estação continua aberta e conectada aos colegas nesta (spec 0120, D-4). */}
                <a href={`/tracking-chat/${data.chat.conversationId}`} target="_blank" rel="noopener noreferrer">
                  <MessageCircle /> Conversar com o cliente
                </a>
              </Button>
            )}
          </Section>
          {data.checklist && (
            <Section title={`O.S. · ${data.checklist.formName}`}>
              <Row label="Número" value={data.order.number} />
              <Row label="Data" value={data.order.date} />
              <Row label="O que fazer" value={data.order.todo} />
              <Row label="Por que fazer" value={data.order.why} />
              <Row label="Sugestão" value={data.order.suggestion} />
              {data.order.photoKeys.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {data.order.photoKeys.map((photoKey) => (
                    <Photo key={photoKey} photoKey={photoKey} />
                  ))}
                </div>
              )}
              {data.checklist.otherAnswers.map((answer) => (
                <Row key={answer.label} label={answer.label} value={answer.value} />
              ))}
              <Button asChild size="sm" variant="secondary" className="mt-2 w-full">
                <a href={`/formulario/checklist/${data.checklist.responseId}`} target="_blank" rel="noopener noreferrer">
                  <ClipboardList /> Abrir o checklist completo
                </a>
              </Button>
            </Section>
          )}
        </>
      )}
      <Button asChild className="w-full">
        <a href={`/workspaces/${target.workspaceId}`} target="_blank" rel="noopener noreferrer">
          Abrir no workspace <ExternalLink />
        </a>
      </Button>
      <p className="text-[11px] text-white/50">O lugar do veículo e o responsável vêm do workspace; os gestos de quem trabalha são ilustrativos.</p>
    </div>
  );
}

/** Salas de Produção ligadas ao workspace do cartão, com a chave da sala (`top-2`). */
function sectorsOf(rooms: StationRooms | null, workspaceId: string): { roomKey: string; name: string }[] {
  if (!rooms) return [];
  return (["top", "bottom"] as const).flatMap((side) =>
    rooms[side].flatMap((room, index) => (room.kind === "production" && room.workspaceId === workspaceId ? [{ roomKey: `${side}-${index}`, name: room.name ?? "Produção" }] : [])),
  );
}

const PICK = "__pick__";

/**
 * Ações do veículo no painel (spec 0131, RF-44): as mesmas do menu da etiqueta. Mover vale só para membro do workspace;
 * o servidor confere (RNF-8).
 */
function CarActions({ card, workspaceId, rooms, columns }: { card: ProductionCard; workspaceId: string; rooms: StationRooms | null; columns: readonly { id: string; name: string }[] }) {
  const move = useMoveProductionCard();
  const sectors = sectorsOf(rooms, workspaceId);
  const moveTo = (input: { roomKey: string } | { columnId: string }, label: string) =>
    move.mutate(
      { cardId: card.id, ...input },
      { onSuccess: ({ moved }) => toast.success(moved ? `${card.vehicle} indo para ${label}.` : `${card.vehicle} já está em ${label}.`), onError: (error) => toast.error(error.message) },
    );
  const orderHref = card.checklistId ? `/formulario/checklist/${card.checklistId}` : `/workspaces/${workspaceId}`;

  return (
    <section className="space-y-2">
      {sectors.length > 1 && (
        <Select value={PICK} disabled={move.isPending} onValueChange={(roomKey) => moveTo({ roomKey }, sectors.find((sector) => sector.roomKey === roomKey)?.name ?? "o setor")}>
          <SelectTrigger aria-label="Ir para setor" className="h-10 w-full rounded-full border-primary/60 bg-primary/15 font-bold text-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={PICK} disabled>
              Ir para setor…
            </SelectItem>
            {sectors.map((sector) => (
              <SelectItem key={sector.roomKey} value={sector.roomKey}>
                {sector.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Select value={PICK} disabled={move.isPending} onValueChange={(columnId) => moveTo({ columnId }, columns.find((column) => column.id === columnId)?.name ?? "a coluna")}>
        <SelectTrigger aria-label="Mover de status" className="h-10 w-full rounded-full border-primary/60 bg-primary/15 font-bold text-white">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={PICK} disabled>
            Mover de status…
          </SelectItem>
          {columns.map((column) => (
            <SelectItem key={column.id} value={column.id} disabled={column.id === card.columnId}>
              {column.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <GameButton className="w-full" onClick={() => window.open(orderHref, "_blank", "noopener,noreferrer")}>
        <ClipboardList className="size-4" /> Abrir O.S.
      </GameButton>
    </section>
  );
}

const VEHICLE_COLORS = ["#f2f2f0", "#c0c6cf", "#2a2c31", "#c9302c", "#2f6fd6", "#2f9e5b", "#f2c230", "#6b4a2f"] as const;
const FROM_CHECKLIST = "__checklist__";

/**
 * Tipo e cor do veículo escolhidos na estação (spec 0131, RF-43 e D-8). Mandam sobre o checklist só na estação; são
 * apagados quando o cartão sai do workspace.
 */
function VehicleLook({
  engine,
  cardId,
  rooms,
  isSaving,
  onSaveRooms,
  onPreviewRooms,
}: {
  engine: StationEngine;
  cardId: string;
  rooms: StationRooms;
  isSaving: boolean;
  onSaveRooms: (rooms: StationRooms) => void;
  onPreviewRooms: (rooms: StationRooms | null) => void;
}) {
  const current = rooms.vehicleOverrides?.[cardId] ?? {};
  const [model, setModel] = useState<VehicleModel | undefined>(current.model);
  const [color, setColor] = useState<string | undefined>(current.color);
  const [rotation, setRotation] = useState(current.rotation ?? 0);
  const isChanged = model !== current.model || color !== current.color || rotation !== (current.rotation ?? 0);

  const nextRooms = (): StationRooms => {
    // A vaga escolhida arrastando o veículo continua; o painel só muda tipo, cor e giro.
    const override: VehicleOverride = {
      ...(current.spot ? { spot: current.spot } : {}),
      ...(model ? { model } : {}),
      ...(color ? { color } : {}),
      ...(rotation ? { rotation } : {}),
    };
    const vehicleOverrides = { ...(rooms.vehicleOverrides ?? {}) };
    if (Object.keys(override).length) vehicleOverrides[cardId] = override;
    else delete vehicleOverrides[cardId];
    return { ...rooms, vehicleOverrides };
  };
  const save = () => onSaveRooms(nextRooms());

  // A estação mostra o tipo, a cor e o giro escolhidos antes de salvar; fechar o painel desfaz.
  useEffect(() => {
    onPreviewRooms(isChanged ? nextRooms() : null);
    // `nextRooms` é refeito a cada render; o que importa são as escolhas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, color, rotation, isChanged, onPreviewRooms]);
  useEffect(() => () => onPreviewRooms(null), [onPreviewRooms]);

  return (
    <section className="space-y-2 rounded-2xl border border-primary/40 bg-primary/5 p-3 text-sm">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">Como aparece na estação</h3>
      <ObjectPreviewBox engine={engine} target={{ type: "car", cardId }} rotation={rotation} onRotate={setRotation} />
      <Select value={model ?? FROM_CHECKLIST} onValueChange={(value) => setModel(value === FROM_CHECKLIST ? undefined : (value as VehicleModel))}>
        <SelectTrigger aria-label="Tipo de veículo" className="h-9 w-full border-white/20 bg-black/40 text-white">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={FROM_CHECKLIST}>Tipo pelo nome do veículo</SelectItem>
          {VEHICLE_MODELS.map((option) => (
            <SelectItem key={option} value={option}>
              {VEHICLE_MODEL_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex flex-wrap items-center gap-2">
        {VEHICLE_COLORS.map((option) => (
          <button
            key={option}
            type="button"
            aria-label={`Cor ${option}`}
            aria-pressed={color === option}
            onClick={() => setColor(color === option ? undefined : option)}
            className={`size-7 rounded-full border-2 ${color === option ? "border-white" : "border-white/20"}`}
            style={{ background: option }}
          />
        ))}
        {color && (
          <button type="button" className="text-[11px] text-white/60 underline" onClick={() => setColor(undefined)}>
            Cor do checklist
          </button>
        )}
      </div>
      <GameButton className="w-full" disabled={!isChanged || isSaving} onClick={save}>
        <Check className="size-4" /> Salvar tipo, cor e giro
      </GameButton>
    </section>
  );
}

/**
 * Ajustes de quem edita a estação (spec 0131): a posição na fila muda a ordem real do cartão na coluna do workspace, e o
 * modelo corrige o título do cartão. A cor vem do campo "Cor" do checklist: muda-se lá, para não haver duas cores.
 */
function CarAdjustments({ card, columnCards }: { card: ProductionCard; columnCards: readonly ProductionCard[] }) {
  const reorder = useReorderProductionCard();
  const rename = useRenameProductionCard();
  const [model, setModel] = useState(card.vehicle);
  const position = columnCards.findIndex((candidate) => candidate.id === card.id);

  const move = (offset: -1 | 1) => {
    const others = columnCards.filter((candidate) => candidate.id !== card.id);
    const targetIndex = position + offset;
    // Na lista sem o cartão, ele entra entre `others[targetIndex - 1]` e `others[targetIndex]`.
    reorder.mutate(
      { id: card.id, columnId: card.columnId, beforeId: others[targetIndex - 1]?.id ?? null, afterId: others[targetIndex]?.id ?? null },
      { onError: (error) => toast.error(error.message) },
    );
  };
  const saveModel = () => {
    const vehicle = model.trim();
    if (!vehicle || vehicle === card.vehicle) return;
    rename.mutate(
      { actionId: card.id, title: card.plate ? `${vehicle} - ${card.plate}` : vehicle },
      { onSuccess: () => toast.success("Modelo atualizado no cartão."), onError: (error) => toast.error(error.message) },
    );
  };

  return (
    <section className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span>
          Posição na fila: <b>{position + 1}</b> de {columnCards.length}
        </span>
        <div className="flex gap-1">
          <Button size="icon" variant="secondary" className="size-7" aria-label="Subir na fila" disabled={position <= 0 || reorder.isPending} onClick={() => move(-1)}>
            <ArrowUp />
          </Button>
          <Button
            size="icon"
            variant="secondary"
            className="size-7"
            aria-label="Descer na fila"
            disabled={position < 0 || position >= columnCards.length - 1 || reorder.isPending}
            onClick={() => move(1)}
          >
            <ArrowDown />
          </Button>
        </div>
      </div>
      <div className="flex gap-1.5">
        <Input value={model} maxLength={60} aria-label="Modelo do veículo" onChange={(event) => setModel(event.target.value)} className="h-8 border-white/20 bg-black/40 text-xs text-white" />
        <Button size="sm" variant="secondary" disabled={rename.isPending || !model.trim() || model.trim() === card.vehicle} onClick={saveModel}>
          <Check /> Salvar
        </Button>
      </div>
      <p className="text-[11px] text-white/60">O modelo corrige o título do cartão no workspace. Tipo e cor só da estação ficam em &quot;Como aparece na estação&quot;.</p>
    </section>
  );
}
