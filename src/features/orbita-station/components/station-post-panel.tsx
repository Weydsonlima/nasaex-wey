"use client";

import { useEffect, useState } from "react";
import { Check, Move, RotateCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrbitaEditorOptions } from "../hooks/use-orbita-station";
import type { StationEngine } from "../engine/station-engine";
import { STATION_ROTATIONS, type StationRoom, type StationRooms } from "../lib/station-settings";
import { GameBadge, GameButton } from "./game-ui";
import { ObjectPreviewBox } from "./object-preview-box";

const NO_PERSON = "__none__";
const STATION_COLORS = ["#d42a2a", "#f07b2c", "#f2c230", "#2f9e5b", "#2f6fd6", "#7b4fd6", "#9aa3ad", "#2a2c31"] as const;

export interface PostTarget {
  roomKey: string;
  columnId: string;
  /** Nome que aparece hoje na placa ("Elevador 2"). */
  title: string;
  workerName: string;
}

/** Sala da estação pela chave (`top-0`, `bottom-2`). */
function roomByKey(rooms: StationRooms, roomKey: string): { side: "top" | "bottom"; index: number; room: StationRoom } | null {
  const [side, indexText] = roomKey.split("-") as ["top" | "bottom", string];
  const index = Number(indexText);
  const room = rooms[side]?.[index];
  return room ? { side, index, room } : null;
}

/**
 * Painel do posto (spec 0131, RF-42): nome, cor, giro e a pessoa que trabalha nele. Quem não edita a estação só vê.
 * Grava a estação inteira, como o editor, com a mesma conferência de versão.
 */
export function PostPanel({
  engine,
  target,
  rooms,
  canEdit,
  isSaving,
  onSave,
  onPreview,
}: {
  engine: StationEngine;
  target: PostTarget;
  rooms: StationRooms | null;
  canEdit: boolean;
  isSaving: boolean;
  onSave: (rooms: StationRooms) => void;
  /** Rascunho mostrado na estação antes de salvar; `null` volta ao salvo. */
  onPreview: (rooms: StationRooms | null) => void;
}) {
  const found = rooms ? roomByKey(rooms, target.roomKey) : null;
  const override = found?.room.stationOverrides?.[target.columnId] ?? {};
  const [label, setLabel] = useState(override.label ?? "");
  const [color, setColor] = useState<string | undefined>(override.color);
  const [rotation, setRotation] = useState(override.rotation ?? 0);
  const [userId, setUserId] = useState(found?.room.columnUserIds?.[target.columnId] ?? NO_PERSON);
  const options = useOrbitaEditorOptions(canEdit);
  const savedUserId = found?.room.columnUserIds?.[target.columnId] ?? NO_PERSON;
  const isChanged =
    label.trim() !== (override.label ?? "") || color !== override.color || rotation !== (override.rotation ?? 0) || userId !== savedUserId;

  const nextRooms = (): StationRooms | null => {
    if (!rooms || !found) return null;
    const nextOverride = { ...(label.trim() ? { label: label.trim() } : {}), ...(color ? { color } : {}), ...(rotation ? { rotation } : {}) };
    const stationOverrides = { ...(found.room.stationOverrides ?? {}) };
    if (Object.keys(nextOverride).length) stationOverrides[target.columnId] = nextOverride;
    else delete stationOverrides[target.columnId];
    const columnUserIds = { ...(found.room.columnUserIds ?? {}) };
    if (userId === NO_PERSON) delete columnUserIds[target.columnId];
    else columnUserIds[target.columnId] = userId;
    const room: StationRoom = { ...found.room, stationOverrides, columnUserIds };
    return { ...rooms, [found.side]: rooms[found.side].map((candidate, index) => (index === found.index ? room : candidate)) };
  };

  // A estação mostra o nome, a cor, o giro e a pessoa escolhidos antes de salvar; fechar o painel desfaz.
  useEffect(() => {
    onPreview(isChanged ? nextRooms() : null);
    // `nextRooms` é refeito a cada render; o que importa são as escolhas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label, color, rotation, userId, isChanged, onPreview]);
  useEffect(() => () => onPreview(null), [onPreview]);

  if (!rooms || !found) return <p className="text-sm text-white/70">Este posto não está mais na estação.</p>;

  const save = () => {
    const next = nextRooms();
    if (next) onSave(next);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <GameBadge>Posto</GameBadge>
        <h2 className="text-xl font-semibold leading-tight">{label.trim() || target.title}</h2>
        <p className="text-sm text-white/60">{target.workerName}</p>
      </div>
      <ObjectPreviewBox
        engine={engine}
        target={{ type: "post", roomKey: target.roomKey, columnId: target.columnId }}
        rotation={rotation}
        onRotate={canEdit ? setRotation : undefined}
      />
      {canEdit ? (
        <>
          <label className="block space-y-1">
            <span className="text-xs text-white/60">Nome do posto</span>
            <Input value={label} maxLength={24} placeholder={target.title} onChange={(event) => setLabel(event.target.value)} className="h-9 border-white/20 bg-black/40 text-white" />
          </label>
          <div className="space-y-1">
            <span className="text-xs text-white/60">Cor</span>
            <div className="flex flex-wrap gap-2">
              {STATION_COLORS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-label={`Cor ${option}`}
                  aria-pressed={color === option}
                  onClick={() => setColor(color === option ? undefined : option)}
                  className={`size-8 rounded-full border-2 ${color === option ? "border-white" : "border-white/20"}`}
                  style={{ background: option }}
                />
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs text-white/60">Giro</span>
            <div className="grid grid-cols-4 gap-1.5">
              {STATION_ROTATIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={rotation === option}
                  onClick={() => setRotation(option)}
                  className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs ${rotation === option ? "border-primary bg-primary/20" : "border-white/15 bg-white/5"}`}
                >
                  <RotateCw className="size-3" style={{ transform: `rotate(${option}deg)` }} /> {option}°
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-white/60">Quem trabalha aqui</span>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger aria-label="Quem trabalha no posto" className="h-9 w-full border-white/20 bg-black/40 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PERSON}>Sem conta (nome da coluna)</SelectItem>
                {options.data?.people.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <GameButton className="w-full" disabled={isSaving} onClick={save}>
            <Check className="size-4" /> Salvar o posto
          </GameButton>
          <GameButton className="w-full" onClick={() => engine.startMove({ type: "post", roomKey: target.roomKey, columnId: target.columnId })}>
            <Move className="size-4" /> Mover na sala
          </GameButton>
        </>
      ) : (
        <p className="text-xs text-white/60">Só quem edita a estação muda o nome, a cor, o giro e quem trabalha no posto.</p>
      )}
    </div>
  );
}
