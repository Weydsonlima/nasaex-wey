"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpDown, Check, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrbitaEditorOptions, type EditorOptions } from "../hooks/use-orbita-station";
import { freePlanToRows, newPlannedRoom, overlappingRoomKeys, rowsToFreePlan } from "../layout/free-plan";
import { checkFreePlan } from "../layout/plan-check";
import { ROOM_KINDS, type RoomKindKey } from "../layout/room-kinds";
import { resolveLayout } from "../layout/station-layout";
import { STATION_TEMPLATES } from "../layout/station-templates";
import {
  MAX_FREE_ROOMS,
  MAX_ROOMS_PER_ROW,
  ROOM_NAME_MAX_LENGTH,
  ROOM_SIZES,
  ROOM_SIZE_LABELS,
  isContainerRoom,
  minRoomDepth,
  planWidthDepth,
  roomsFromTemplate,
  stationRoomsSchema,
  type RoomNames,
  type StationRoom,
  type StationRooms,
  type StationSettings,
} from "../lib/station-settings";
import { GameBadge } from "./game-ui";
import { AppearanceFields, GatesFields } from "./station-editor-appearance";
import { FreePlanEditor, PlanRoomFields, type RoomRef } from "./station-editor-plan";
import { RoomsMinimap } from "./station-editor-rows-map";
import { RoomFurnitureBox } from "./room-furniture-box";
import { ProductionRoomFields } from "./station-editor-production";
import { NerpRoomFields } from "./station-editor-nerp";
import { SiteFields } from "./station-editor-site";
import { StationPackageFields } from "./station-editor-package";

type Side = keyof StationRooms;

const SIDE_LABELS: Record<Side, string> = { top: "Salas acima do corredor", bottom: "Salas abaixo do corredor" };
const ALL_FUNNELS = "__all__";
const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";

interface StationEditorProps {
  station: StationSettings;
  isSaving: boolean;
  onSave: (templateKey: string, roomNames: RoomNames, rooms: StationRooms) => void;
  /** Rascunho válido mostrado na estação antes de salvar; `null` volta ao salvo. */
  onPreview: (draft: { templateKey: string; rooms: StationRooms } | null) => void;
  onClose: () => void;
}

/**
 * Editor de salas da estação da empresa (spec 0131): começa de um modelo e monta as duas fileiras, com tamanho,
 * nome, número de WhatsApp das salas de chat e workspace das salas de Produção. Só aparece para quem tem "Editar".
 */
export function StationEditor({ station, isSaving, onSave, onPreview, onClose }: StationEditorProps) {
  const [templateKey, setTemplateKey] = useState(station.templateKey);
  const [rows, setRows] = useState<StationRooms>(() => station.rooms ?? roomsFromTemplate(station.templateKey, station.roomNames));
  const [initialRows] = useState(rows);
  const options = useOrbitaEditorOptions(true);
  const isFree = rows.mode === "free";
  const validation = useMemo(() => stationRoomsSchema.safeParse(rows), [rows]);
  // Porta bloqueada e sala sem caminho (RF-34): só dá para conferir com a estação montada.
  const planProblems = useMemo(
    () => (isFree && validation.success ? checkFreePlan(resolveLayout(templateKey, {}, validation.data)) : []),
    [isFree, validation, templateKey],
  );
  const problem = validation.success ? (planProblems[0]?.message ?? null) : validation.error.issues[0]?.message;
  const problemKeys = useMemo(
    () => new Set([...planProblems.map((planProblem) => planProblem.roomKey), ...(isFree ? overlappingRoomKeys(rows) : [])]),
    [planProblems, isFree, rows],
  );
  const roomCount = rows.top.length + rows.bottom.length;

  // A estação mostra a planta enquanto ela é editada; com um erro de preenchimento, fica a última versão válida.
  const isChanged = rows !== initialRows || templateKey !== station.templateKey;
  useEffect(() => {
    if (!isChanged) return onPreview(null);
    if (validation.success) onPreview({ templateKey, rooms: validation.data });
  }, [isChanged, validation, templateKey, onPreview]);
  useEffect(() => () => onPreview(null), [onPreview]);
  // Planta livre: a ficha só da sala escolhida na planta (RF-37).
  const [selected, setSelected] = useState<RoomRef | null>(null);
  const selectedRoom = selected ? rows[selected.side][selected.index] : undefined;
  // A sala escolhida já montada, para contar os móveis dela (spec 0131, seção 15).
  const selectedLayoutRoom = useMemo(
    () => (selected && validation.success ? resolveLayout(templateKey, {}, validation.data).rooms.find((room) => room.key === `${selected.side}-${selected.index}`) : undefined),
    [selected, validation, templateKey],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Esc numa lista aberta fecha só a lista.
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("[role=listbox]")) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const updateRow = (side: Side, change: (rooms: StationRoom[]) => StationRoom[]) => setRows((current) => ({ ...current, [side]: change([...current[side]]) }));
  const updateRoom = (side: Side, index: number, patch: Partial<StationRoom>) =>
    updateRow(side, (rooms) => rooms.map((room, roomIndex) => (roomIndex === index ? withMinDepth({ ...room, ...patch }) : room)));
  const moveRoom = (side: Side, index: number, offset: -1 | 1) =>
    updateRow(side, (rooms) => {
      const target = index + offset;
      if (target < 0 || target >= rooms.length) return rooms;
      [rooms[index], rooms[target]] = [rooms[target], rooms[index]];
      return rooms;
    });
  const switchRow = (side: Side, index: number) =>
    setRows((current) => {
      const other: Side = side === "top" ? "bottom" : "top";
      if (current[other].length >= MAX_ROOMS_PER_ROW) return current;
      return { ...current, [side]: current[side].filter((_, roomIndex) => roomIndex !== index), [other]: [...current[other], current[side][index]] };
    });
  const startFromTemplate = (key: string) => {
    setTemplateKey(key);
    setRows(isFree ? rowsToFreePlan(key, roomsFromTemplate(key)) : roomsFromTemplate(key));
  };
  const switchMode = (nextIsFree: boolean) => {
    if (nextIsFree === isFree) return;
    if (nextIsFree) return setRows(rowsToFreePlan(templateKey, rows));
    if (window.confirm("Voltar para as fileiras descarta as posições da planta. Continuar?")) setRows(freePlanToRows(rows));
  };
  const addFreeRoom = () => {
    const side: Side = rows.top.length <= rows.bottom.length ? "top" : "bottom";
    updateRow(side, (rooms) => [...rooms, newPlannedRoom(rows, "chat")]);
    setSelected({ side, index: rows[side].length });
  };

  return (
    <div role="dialog" aria-label="Editar a estação" className="absolute inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-primary/60 bg-background/80 shadow-[0_0_32px_-6px_color-mix(in_oklab,var(--primary)_70%,transparent)] backdrop-blur-xl sm:inset-y-3 sm:right-3 sm:rounded-3xl sm:border">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 p-4">
        <div>
          <GameBadge>Editor</GameBadge>
          <h2 className="mt-1 text-lg font-semibold">Salas da estação</h2>
          <p className="text-xs text-white/60">Vale para todos os membros.</p>
        </div>
        <Button size="icon" variant="ghost" aria-label="Fechar o editor" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        <div className="space-y-2">
          <p className="text-sm">Começar de um modelo</p>
          <Select value={templateKey} onValueChange={startFromTemplate}>
            <SelectTrigger aria-label="Começar de um modelo" className="w-full border-white/20 bg-black/40 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATION_TEMPLATES.map((template) => (
                <SelectItem key={template.key} value={template.key}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-white/60">Trocar o modelo refaz as salas abaixo; ajuste depois o que quiser.</p>
        </div>
        <StationPackageFields version={station.version} onPasted={onClose} />
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/5 p-1" role="radiogroup" aria-label="Como as salas ficam">
          {([false, true] as const).map((option) => (
            <button
              key={String(option)}
              type="button"
              role="radio"
              aria-checked={isFree === option}
              onClick={() => switchMode(option)}
              className={`rounded-md px-2 py-1.5 text-xs ${isFree === option ? "bg-white text-black" : "text-white/70 hover:bg-white/10"}`}
            >
              {option ? "Planta livre" : "Fileiras"}
            </button>
          ))}
        </div>
        {isFree ? (
          <FreePlanEditor rows={rows} problemKeys={problemKeys} selected={selected} onSelect={setSelected} onChange={setRows} />
        ) : (
          <RoomsMinimap rows={rows} onChange={setRows} />
        )}
        {isFree ? (
          <section className="space-y-3">
            {selected && selectedRoom ? (
              <>
                {selectedRoom.plan && (
                  <PlanRoomFields
                    room={selectedRoom}
                    plan={selectedRoom.plan}
                    onChange={(patch) => updateRoom(selected.side, selected.index, { plan: { ...selectedRoom.plan!, ...patch } })}
                  />
                )}
                <RoomCard
                  room={selectedRoom}
                  isFree
                  options={options.data}
                  usedElsewhere={columnsOutside(rows, selected.side, selected.index)}
                  isFirst
                  isLast
                  onChange={(patch) => updateRoom(selected.side, selected.index, patch)}
                  onMove={() => undefined}
                  onSwitchRow={() => undefined}
                  onRemove={() => {
                    updateRow(selected.side, (rooms) => rooms.filter((_, roomIndex) => roomIndex !== selected.index));
                    setSelected(null);
                  }}
                />
                {selectedLayoutRoom && <RoomFurnitureBox room={selectedLayoutRoom} isSaved={!isChanged} />}
              </>
            ) : (
              <p className="text-xs text-white/60">Toque numa sala da planta para ver e mudar o tipo, o nome, as portas e a aparência dela.</p>
            )}
            <Button size="sm" variant="secondary" className="w-full" disabled={roomCount >= MAX_FREE_ROOMS} onClick={addFreeRoom}>
              <Plus /> Adicionar sala
            </Button>
            <SiteFields rows={rows} onChange={setRows} />
            <GatesFields
              gates={rows.gates ?? []}
              hasChamfer={!!rows.site?.chamfer}
              onChange={(gates) => setRows((current) => ({ ...current, gates: gates.length ? gates : undefined }))}
            />
          </section>
        ) : (
          (["top", "bottom"] as const).map((side) => (
            <section key={side} className="space-y-2">
              <p className="text-sm font-semibold">{SIDE_LABELS[side]}</p>
              {rows[side].map((room, index) => (
                <RoomCard
                  key={`${side}-${index}`}
                  room={room}
                  isFree={false}
                  options={options.data}
                  usedElsewhere={columnsOutside(rows, side, index)}
                  isFirst={index === 0}
                  isLast={index === rows[side].length - 1}
                  onChange={(patch) => updateRoom(side, index, patch)}
                  onMove={(offset) => moveRoom(side, index, offset)}
                  onSwitchRow={() => switchRow(side, index)}
                  onRemove={() => updateRow(side, (rooms) => rooms.filter((_, roomIndex) => roomIndex !== index))}
                />
              ))}
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                disabled={rows[side].length >= MAX_ROOMS_PER_ROW}
                onClick={() => updateRow(side, (rooms) => [...rooms, { kind: "chat", size: "m" }])}
              >
                <Plus /> Adicionar sala
              </Button>
            </section>
          ))
        )}
      </div>
      <div className="space-y-2 border-t border-white/10 p-4">
        {problem && <p className="text-xs text-destructive">{problem}</p>}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={isSaving || !!problem} onClick={() => onSave(templateKey, station.roomNames, rows)}>
            <Check /> Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Na planta livre, trocar o tipo pode pedir mais fundo (a fila do chat, o pátio da Produção): a sala cresce para trás. */
function withMinDepth(room: StationRoom): StationRoom {
  if (!room.plan) return room;
  const missing = minRoomDepth(room.kind, room.plan.open, isContainerRoom(room)) - planWidthDepth(room.plan).depth;
  if (missing <= 0) return room;
  const isDoorNorthSouth = room.plan.door === "n" || room.plan.door === "s";
  return { ...room, plan: isDoorNorthSouth ? { ...room.plan, sizeZ: room.plan.sizeZ + missing } : { ...room.plan, sizeX: room.plan.sizeX + missing } };
}

/** Colunas de workspace já colocadas em outras salas: uma coluna mora numa sala só. */
function columnsOutside(rows: StationRooms, side: Side, index: number): Set<string> {
  const used = new Set<string>();
  (["top", "bottom"] as const).forEach((otherSide) =>
    rows[otherSide].forEach((room, roomIndex) => {
      if (otherSide === side && roomIndex === index) return;
      Object.keys(room.columnRoles ?? {}).forEach((columnId) => used.add(columnId));
    }),
  );
  return used;
}

function RoomCard({
  room,
  isFree,
  options,
  usedElsewhere,
  isFirst,
  isLast,
  onChange,
  onMove,
  onSwitchRow,
  onRemove,
}: {
  room: StationRoom;
  /** Planta livre: tamanho e lugar saem da planta, não dos botões. */
  isFree: boolean;
  options: EditorOptions | undefined;
  usedElsewhere: ReadonlySet<string>;
  isFirst: boolean;
  isLast: boolean;
  onChange: (patch: Partial<StationRoom>) => void;
  onMove: (offset: -1 | 1) => void;
  onSwitchRow: () => void;
  onRemove: () => void;
}) {
  const kind = ROOM_KINDS[room.kind];
  // Trocar o tipo limpa o que era do tipo anterior (número, workspace, colunas).
  const changeKind = (next: RoomKindKey) =>
    onChange({
      kind: next,
      trackingId: undefined,
      workspaceId: undefined,
      nerpWarehouseId: undefined,
      taskGoalPerDay: undefined,
      items: undefined,
      stationLabel: undefined,
      workerLabel: undefined,
      entryLabel: undefined,
      exitLabel: undefined,
      entryColumnIds: undefined,
      exitColumnIds: undefined,
      columnUserIds: undefined,
    });
  const number = options?.numbers.find((candidate) => candidate.trackingId === room.trackingId);

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: kind.color }} />
        <Select value={room.kind} onValueChange={(value) => changeKind(value as RoomKindKey)}>
          <SelectTrigger aria-label="Tipo da sala" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(ROOM_KINDS) as RoomKindKey[]).map((key) => (
              <SelectItem key={key} value={key}>
                {ROOM_KINDS[key].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!isFree && (
          <Select value={room.size} onValueChange={(value) => onChange({ size: value as StationRoom["size"], width: undefined })}>
            <SelectTrigger aria-label="Tamanho da sala" className={`${selectClass} w-28 shrink-0`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROOM_SIZES.map((size) => (
                <SelectItem key={size} value={size}>
                  {ROOM_SIZE_LABELS[size]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <Input
        value={room.name ?? ""}
        placeholder={number?.trackingName ?? kind.label}
        maxLength={ROOM_NAME_MAX_LENGTH}
        aria-label="Nome da sala"
        onChange={(event) => onChange({ name: event.target.value.trim() ? event.target.value : undefined })}
        className="h-8 border-white/20 bg-black/40 text-xs text-white"
      />
      {room.kind === "chat" && (
        <Select value={room.trackingId ?? ALL_FUNNELS} onValueChange={(value) => onChange({ trackingId: value === ALL_FUNNELS ? undefined : value })}>
          <SelectTrigger aria-label="Número de WhatsApp da sala" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FUNNELS}>Todos os funis</SelectItem>
            {options?.numbers.map((option) => (
              <SelectItem key={option.trackingId} value={option.trackingId}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {room.kind === "production" && <ProductionRoomFields room={room} options={options} usedElsewhere={usedElsewhere} onChange={onChange} />}
      {room.kind === "nerp" && <NerpRoomFields room={room} onChange={onChange} />}
      <AppearanceFields room={room} onChange={onChange} />
      <div className="flex items-center justify-end gap-1">
        {!isFree && (
          <>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Mover para a esquerda" disabled={isFirst} onClick={() => onMove(-1)}>
              <ArrowLeft />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Mover para a direita" disabled={isLast} onClick={() => onMove(1)}>
              <ArrowRight />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Passar para o outro lado do corredor" onClick={onSwitchRow}>
              <ArrowUpDown />
            </Button>
          </>
        )}
        <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label="Tirar a sala" onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}
