"use client";

import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrbitaNerpWarehouses } from "../hooks/use-orbita-station";
import { TASK_GOAL_PER_DAY_MAX } from "../lib/warehouse-points";
import { MAX_DOCKS, PLAN_SIDES, PLAN_SIDE_LABELS, WAREHOUSE_PLAN_SIZE_MAX, type PlanSide, type StationRoom } from "../lib/station-settings";

const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";
const NO_DOCKS = "none";

/** Sala NERP (spec 0134): o galpão do WMS que ela desenha. Na planta livre, escolher o galpão traz as medidas reais dele. */
export function NerpRoomFields({ room, onChange }: { room: StationRoom; onChange: (patch: Partial<StationRoom>) => void }) {
  const { data, isLoading } = useOrbitaNerpWarehouses(true);
  const warehouses = data?.warehouses ?? [];
  const chosen = warehouses.find((warehouse) => warehouse.id === room.nerpWarehouseId);

  const choose = (warehouseId: string) => {
    const warehouse = warehouses.find((candidate) => candidate.id === warehouseId);
    const fit = (meters: number) => Math.min(WAREHOUSE_PLAN_SIZE_MAX, Math.max(6, Math.ceil(meters)));
    onChange({
      nerpWarehouseId: warehouseId,
      ...(warehouse && room.plan ? { plan: { ...room.plan, sizeX: fit(warehouse.widthM), sizeZ: fit(warehouse.lengthM) } } : {}),
    });
  };

  if (data?.status === "disconnected") {
    return (
      <p className="rounded-lg bg-white/5 p-2 text-[11px] text-white/70">
        O NERP não está conectado.{" "}
        <Link href="/integrations" className="underline">
          Conecte em Satélites
        </Link>{" "}
        para escolher o galpão.
      </p>
    );
  }

  return (
    <div className="space-y-1">
      <Select value={room.nerpWarehouseId ?? ""} onValueChange={choose} disabled={isLoading || warehouses.length === 0}>
        <SelectTrigger aria-label="Galpão do NERP" className={selectClass}>
          <SelectValue placeholder={isLoading ? "Lendo os galpões do NERP…" : "Escolha o galpão do NERP"} />
        </SelectTrigger>
        <SelectContent>
          {warehouses.map((warehouse) => (
            <SelectItem key={warehouse.id} value={warehouse.id}>
              {warehouse.name} · {warehouse.widthM} × {warehouse.lengthM} m
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {data?.status === "error" && <p className="text-[11px] text-destructive">{data.message}</p>}
      {data?.status === "connected" && warehouses.length === 0 && <p className="text-[11px] text-white/60">Nenhum galpão no WMS do NERP ainda.</p>}
      {chosen && (
        <p className="text-[11px] text-white/60">
          {chosen.storeName} · pé-direito {chosen.ceilingHeightM ?? "?"} m · {chosen.streetCount} {chosen.streetCount === 1 ? "rua" : "ruas"}
          {room.plan ? "" : ". Na planta livre a sala assume as medidas reais do galpão."}
        </p>
      )}
      <label className="block pt-1 text-[11px] text-white/60">
        Meta de tarefas por pessoa por dia
        <Input
          type="number"
          min={1}
          max={TASK_GOAL_PER_DAY_MAX}
          placeholder="Sem meta"
          value={room.taskGoalPerDay ?? ""}
          className={selectClass}
          onChange={(event) => {
            const goal = Math.round(Number(event.target.value));
            onChange({ taskGoalPerDay: goal >= 1 ? Math.min(TASK_GOAL_PER_DAY_MAX, goal) : undefined });
          }}
        />
      </label>
      {room.plan && <DockFields room={room} onChange={onChange} />}
    </div>
  );
}

/** Docas de caminhão (spec 0134, seção 8): parede, quantidade e deslocamento. Cada carga aberta no NERP vira um caminhão na doca. */
function DockFields({ room, onChange }: { room: StationRoom; onChange: (patch: Partial<StationRoom>) => void }) {
  const plan = room.plan!;
  const docks = plan.docks;
  const setDocks = (next: typeof docks) => onChange({ plan: { ...plan, docks: next } });
  const clampInt = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(value) || 0)));

  return (
    <div className="space-y-1 pt-1">
      <p className="text-[11px] text-white/60">Docas de caminhão</p>
      <Select value={docks?.side ?? NO_DOCKS} onValueChange={(side) => setDocks(side === NO_DOCKS ? undefined : { side: side as PlanSide, count: docks?.count ?? 5, offset: docks?.offset ?? 0 })}>
        <SelectTrigger aria-label="Parede das docas" className={selectClass}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_DOCKS}>Sem docas</SelectItem>
          {PLAN_SIDES.map((side) => (
            <SelectItem key={side} value={side}>
              Parede: {PLAN_SIDE_LABELS[side].toLowerCase()}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {docks && (
        <div className="grid grid-cols-2 gap-1">
          <label className="text-[11px] text-white/60">
            Quantidade
            <Input type="number" min={1} max={MAX_DOCKS} value={docks.count} className={selectClass} onChange={(event) => setDocks({ ...docks, count: clampInt(event.target.value, 1, MAX_DOCKS) })} />
          </label>
          <label className="text-[11px] text-white/60">
            Deslocamento (m)
            <Input
              type="number"
              value={docks.offset}
              className={selectClass}
              onChange={(event) => setDocks({ ...docks, offset: clampInt(event.target.value, -WAREHOUSE_PLAN_SIZE_MAX, WAREHOUSE_PLAN_SIZE_MAX) })}
            />
          </label>
        </div>
      )}
      {docks && <p className="text-[11px] text-white/50">No NERP, desenhe as docas na planta como saída com o nome &quot;Doca 1&quot;, &quot;Doca 2&quot;…</p>}
    </div>
  );
}
