"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EditorOptions } from "../hooks/use-orbita-station";
import {
  PRODUCTION_DEFAULT_LABELS,
  PRODUCTION_ITEMS,
  PRODUCTION_ITEM_LABELS,
  PRODUCTION_STATION_STYLES,
  PRODUCTION_STATION_STYLE_LABELS,
  type ProductionItems,
  type ProductionStationStyle,
  type StationRoom,
} from "../lib/station-settings";

type ColumnRole = "none" | "station" | "waiting";

const NO_PERSON = "__none__";
const STATION_DEFAULT_LABEL: Record<ProductionStationStyle, string> = { lift: "Elevador", bay: "Vaga", pit: "Valeta", ramp: "Rampa", booth: "Cabine", desk: "Mesa" };
const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";

/**
 * Campos da sala de Produção (spec 0131): o workspace, como o posto aparece, o que é desenhado e, para cada coluna,
 * se ela mora nesta sala como posto (com quem trabalha nele) ou como espera. `usedElsewhere`: colunas que já estão em
 * outra sala (uma coluna mora numa sala só).
 */
export function ProductionRoomFields({
  room,
  options,
  usedElsewhere,
  onChange,
}: {
  room: StationRoom;
  options: EditorOptions | undefined;
  usedElsewhere: ReadonlySet<string>;
  onChange: (patch: Partial<StationRoom>) => void;
}) {
  const workspace = options?.workspaces.find((candidate) => candidate.id === room.workspaceId);
  const items: ProductionItems = room.items ?? "cars";
  const style: ProductionStationStyle = room.stationStyle ?? "lift";
  const roles = room.columnRoles ?? {};
  const stationName = room.stationLabel ?? STATION_DEFAULT_LABEL[style];
  const workerName = room.workerLabel ?? (style === "desk" ? "Responsável" : PRODUCTION_DEFAULT_LABELS[items].worker);
  const stationNumbers = new Map(
    (workspace?.columns ?? []).filter((column) => roles[column.id] === "station").map((column, index) => [column.id, index + 1] as const),
  );

  const setRole = (columnId: string, role: ColumnRole) => {
    const next = { ...roles };
    if (role === "none") delete next[columnId];
    else next[columnId] = role;
    // Formato novo: os campos antigos de entrada e saída deixam de valer.
    onChange({ columnRoles: next, entryColumnIds: undefined, exitColumnIds: undefined });
  };
  const setPerson = (columnId: string, userId: string) => {
    const next = { ...(room.columnUserIds ?? {}) };
    if (userId === NO_PERSON) delete next[columnId];
    else next[columnId] = userId;
    onChange({ columnUserIds: next });
  };

  return (
    <div className="space-y-2">
      <Select value={room.workspaceId ?? ""} onValueChange={(value) => onChange({ workspaceId: value, columnRoles: {}, columnUserIds: {}, entryColumnIds: undefined, exitColumnIds: undefined })}>
        <SelectTrigger aria-label="Workspace da sala" className={selectClass}>
          <SelectValue placeholder="Escolha o workspace" />
        </SelectTrigger>
        <SelectContent>
          {options?.workspaces.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label className="flex items-center justify-between gap-2 text-xs">
        <span>Uniforme de quem trabalha nos postos (cor da camisa)</span>
        <span className="flex items-center gap-1.5">
          <input
            type="color"
            value={room.workerShirt ?? "#00304b"}
            aria-label="Cor da camisa do uniforme"
            onChange={(event) => onChange({ workerShirt: event.target.value })}
            className="size-7 cursor-pointer rounded border border-white/20 bg-transparent"
          />
          {room.workerShirt && (
            <button type="button" className="text-[11px] text-white/60 underline" onClick={() => onChange({ workerShirt: undefined })}>
              Sem uniforme
            </button>
          )}
        </span>
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <Select value={style} onValueChange={(value) => onChange({ stationStyle: value as ProductionStationStyle })}>
          <SelectTrigger aria-label="Como o posto aparece" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRODUCTION_STATION_STYLES.map((key) => (
              <SelectItem key={key} value={key}>
                {PRODUCTION_STATION_STYLE_LABELS[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={items} onValueChange={(value) => onChange({ items: value as ProductionItems })}>
          <SelectTrigger aria-label="O que aparece nos postos" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRODUCTION_ITEMS.map((key) => (
              <SelectItem key={key} value={key}>
                {PRODUCTION_ITEM_LABELS[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-0.5">
          <span className="text-[11px] text-white/60">Nome do posto</span>
          <Input
            value={room.stationLabel ?? ""}
            placeholder={STATION_DEFAULT_LABEL[style]}
            maxLength={24}
            onChange={(event) => onChange({ stationLabel: event.target.value.trim() ? event.target.value : undefined })}
            className="h-8 border-white/20 bg-black/40 text-xs text-white"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[11px] text-white/60">Quem trabalha no posto</span>
          <Input
            value={room.workerLabel ?? ""}
            placeholder={workerName}
            maxLength={24}
            onChange={(event) => onChange({ workerLabel: event.target.value.trim() ? event.target.value : undefined })}
            className="h-8 border-white/20 bg-black/40 text-xs text-white"
          />
        </label>
      </div>
      {workspace && (
        <div className="space-y-1.5">
          <p className="text-xs text-white/60">Colunas do workspace nesta sala</p>
          <p className="text-[11px] text-white/50">
            Cada coluna marcada como <b>{stationName}</b> vira um posto na sala. Para ter mais um, crie a coluna no workspace e marque aqui.
          </p>
          {stationNumbers.size === 0 && (
            <p className="rounded-md bg-warning/15 px-2 py-1 text-[11px] text-warning">Nenhuma coluna marcada como {stationName}: a sala fica sem postos.</p>
          )}
          {workspace.columns.map((column) => {
            const role: ColumnRole = roles[column.id] ?? "none";
            const isElsewhere = role === "none" && usedElsewhere.has(column.id);
            return (
              <div key={column.id} className="grid grid-cols-[1fr_8rem] items-center gap-1.5">
                <span className={`truncate text-xs ${isElsewhere ? "text-white/40" : ""}`}>
                  {role === "station" ? <b className="mr-1 text-warning">{stationNumbers.get(column.id)}</b> : null}
                  {column.name}
                  {isElsewhere ? " (em outra sala)" : ""}
                </span>
                <Select value={role} disabled={isElsewhere} onValueChange={(value) => setRole(column.id, value as ColumnRole)}>
                  <SelectTrigger aria-label={`Papel da coluna ${column.name}`} className={selectClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Fora desta sala</SelectItem>
                    <SelectItem value="station">{stationName}</SelectItem>
                    <SelectItem value="waiting">Espera</SelectItem>
                  </SelectContent>
                </Select>
                {role === "station" && (
                  <div className="col-span-2">
                    <Select value={room.columnUserIds?.[column.id] ?? NO_PERSON} onValueChange={(value) => setPerson(column.id, value)}>
                      <SelectTrigger aria-label={`Quem trabalha no posto ${column.name}`} className={selectClass}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_PERSON}>
                          {workerName} sem conta ({column.name})
                        </SelectItem>
                        {options?.people.map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
