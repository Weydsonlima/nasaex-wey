"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrbitaNerpWarehouses } from "../hooks/use-orbita-station";
import { ROOM_KINDS } from "../layout/room-kinds";
import { coverOutline, coverPillars, coverRect, lotPolygon, pillarLinesAlongX } from "../layout/site-structure";
import { resolveGate } from "../layout/station-layout";
import { siteRect, type SiteCover, type StationSite } from "../lib/site-settings";
import { CONTAINER_SIZE_MIN, PLAN_SIDES, PLAN_SIDE_LABELS, PLAN_SIZE_MIN, isContainerRoom, planSizeMaxOf, planWidthDepth, type PlanSide, type RoomPlan, type StationRoom, type StationRooms } from "../lib/station-settings";

type Side = "top" | "bottom";
export type RoomRef = { side: Side; index: number };
type DragMode = "move" | "resize-x" | "resize-z";

const MARGIN_M = 4;
const DOOR_M = 3;
const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";

interface Frame {
  minX: number;
  minZ: number;
  width: number;
  height: number;
}

function frameOf(rows: StationRooms): Frame {
  const plans = [...rows.top, ...rows.bottom].flatMap((room) => (room.plan ? [room.plan] : []));
  const rects = plans.map((plan) => ({ minX: plan.minX, maxX: plan.minX + plan.sizeX, minZ: plan.minZ, maxZ: plan.minZ + plan.sizeZ }));
  if (rows.site) rects.push(siteRect(rows.site));
  if (!rects.length) return { minX: -20, minZ: -15, width: 40, height: 30 };
  const minX = Math.min(...rects.map((rect) => rect.minX)) - MARGIN_M;
  const minZ = Math.min(...rects.map((rect) => rect.minZ)) - MARGIN_M;
  const maxX = Math.max(...rects.map((rect) => rect.maxX)) + MARGIN_M;
  const maxZ = Math.max(...rects.map((rect) => rect.maxZ)) + MARGIN_M;
  return { minX, minZ, width: maxX - minX, height: maxZ - minZ };
}

const GROUND_FILL: Record<StationSite["ground"], string> = { gravel: "#9d978d", paving: "#8e8f92", concrete: "#b9b8b3", grass: "#5d8f3d" };

/** Lote, coberturas e pilares na planta (spec 0147, RF-13). A cobertura arrasta como as salas. */
function SiteDrawing({ site, onCoverDown }: { site: StationSite; onCoverDown: (event: ReactPointerEvent, index: number) => void }) {
  return (
    <g>
      <polygon
        points={lotPolygon(site)
          .map((point) => `${point.x},${point.z}`)
          .join(" ")}
        fill={GROUND_FILL[site.ground]}
        fillOpacity={0.35}
        stroke="#ffffff"
        strokeWidth={0.5}
        pointerEvents="none"
      />
      {site.covers.map((cover, index) => (
        <CoverDrawing key={index} cover={cover} index={index} site={site} onPointerDown={(event) => onCoverDown(event, index)} />
      ))}
    </g>
  );
}

function CoverDrawing({ cover, index, site, onPointerDown }: { cover: SiteCover; index: number; site: StationSite; onPointerDown: (event: ReactPointerEvent) => void }) {
  const rect = coverRect(cover);
  const isAlongX = pillarLinesAlongX(cover);
  const centerX = (rect.minX + rect.maxX) / 2;
  const centerZ = (rect.minZ + rect.maxZ) / 2;
  const fontSize = Math.max(1, Math.min(2, Math.min(cover.sizeX, cover.sizeZ) / 3));
  return (
    <g>
      <polygon points={coverOutline(cover, site).map((point) => `${point.x},${point.z}`).join(" ")} fill={cover.floor ? GROUND_FILL[cover.floor] : "#c9ced3"} fillOpacity={cover.floor ? 0.7 : 0.45} stroke="#e4e8ec" strokeWidth={0.2} className="cursor-grab" onPointerDown={onPointerDown} />
      {cover.roof === "gable" && (
        <line x1={isAlongX ? rect.minX : centerX} x2={isAlongX ? rect.maxX : centerX} y1={isAlongX ? centerZ : rect.minZ} y2={isAlongX ? centerZ : rect.maxZ} stroke="#ffffff" strokeWidth={0.2} strokeDasharray="1 0.6" pointerEvents="none" />
      )}
      {coverPillars(cover, site).map((point, pillarIndex) => (
        <rect key={pillarIndex} x={point.x - 0.2} y={point.z - 0.2} width={0.4} height={0.4} fill="#3b4148" pointerEvents="none" />
      ))}
      <text x={centerX} y={centerZ + fontSize / 3} fontSize={fontSize} textAnchor="middle" fill="#ffffff" pointerEvents="none">
        {index + 1}
      </text>
    </g>
  );
}

/** Vão de uma porta no desenho: um traço branco na parede. */
function doorMark(plan: RoomPlan, side: PlanSide, offset: number) {
  const isNorthSouth = side === "n" || side === "s";
  const half = (isNorthSouth ? plan.sizeX : plan.sizeZ) / 2 - DOOR_M / 2 - 0.4;
  const along = Math.max(-Math.max(0, half), Math.min(Math.max(0, half), offset));
  const centerX = plan.minX + plan.sizeX / 2;
  const centerZ = plan.minZ + plan.sizeZ / 2;
  if (isNorthSouth) {
    const z = side === "n" ? plan.minZ : plan.minZ + plan.sizeZ;
    return { x1: centerX + along - DOOR_M / 2, x2: centerX + along + DOOR_M / 2, y1: z, y2: z };
  }
  const x = side === "w" ? plan.minX : plan.minX + plan.sizeX;
  return { x1: x, x2: x, y1: centerZ + along - DOOR_M / 2, y2: centerZ + along + DOOR_M / 2 };
}

/**
 * Planta livre (spec 0131, seção 12): cada sala é um retângulo no terreno. Arrastar move (grade de 1 m); as alças da
 * direita e de baixo mudam a largura e o fundo. A sala escolhida mostra a porta, as portas extras e se é área aberta.
 */
export function FreePlanEditor({
  rows,
  problemKeys,
  selected,
  onSelect,
  onChange,
}: {
  rows: StationRooms;
  problemKeys: ReadonlySet<string>;
  selected: RoomRef | null;
  onSelect: (ref: RoomRef | null) => void;
  onChange: (rows: StationRooms) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const setSelected = onSelect;
  const [drag, setDrag] = useState<{ ref: RoomRef; mode: DragMode; grabX: number; grabZ: number; start: RoomPlan; frame: Frame } | null>(null);
  const [coverDrag, setCoverDrag] = useState<{ index: number; grabX: number; grabZ: number; startX: number; startZ: number; frame: Frame } | null>(null);
  const [spawnDragFrame, setSpawnDragFrame] = useState<Frame | null>(null);
  // Durante o arraste o enquadramento fica parado; senão a planta "fugiria" do ponteiro.
  const frame = drag?.frame ?? coverDrag?.frame ?? spawnDragFrame ?? frameOf(rows);

  const pointOf = (event: ReactPointerEvent) => {
    const svg = svgRef.current!;
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, z: 0 };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: point.x, z: point.y };
  };
  const roomOf = (ref: RoomRef): StationRoom | undefined => rows[ref.side][ref.index];
  // Sala NERP não fica menor que o galpão escolhido: os porta-paletes têm medida fixa e todos precisam caber.
  const hasNerpRoom = [...rows.top, ...rows.bottom].some((room) => room.kind === "nerp" && room.nerpWarehouseId);
  const nerpWarehouses = useOrbitaNerpWarehouses(hasNerpRoom).data?.warehouses ?? [];
  const minSizeOf = (room: StationRoom | undefined, axis: "x" | "z") => {
    const warehouse = room?.kind === "nerp" ? nerpWarehouses.find((candidate) => candidate.id === room.nerpWarehouseId) : undefined;
    if (room && isContainerRoom(room)) return CONTAINER_SIZE_MIN;
    if (!warehouse) return PLAN_SIZE_MIN;
    return Math.max(PLAN_SIZE_MIN, Math.ceil(axis === "x" ? warehouse.widthM : warehouse.lengthM));
  };
  const updatePlan = (ref: RoomRef, patch: Partial<RoomPlan>) =>
    onChange({ ...rows, [ref.side]: rows[ref.side].map((room, index) => (index === ref.index && room.plan ? { ...room, plan: { ...room.plan, ...patch } } : room)) });

  const startDrag = (event: ReactPointerEvent, ref: RoomRef, mode: DragMode) => {
    const plan = roomOf(ref)?.plan;
    if (!plan) return;
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    const point = pointOf(event);
    setSelected(ref);
    setDrag({ ref, mode, grabX: point.x, grabZ: point.z, start: plan, frame });
  };
  const startCoverDrag = (event: ReactPointerEvent, index: number) => {
    const cover = rows.site?.covers[index];
    if (!cover) return;
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    const point = pointOf(event);
    setSelected(null);
    setCoverDrag({ index, grabX: point.x, grabZ: point.z, startX: cover.minX, startZ: cover.minZ, frame });
  };
  const startSpawnDrag = (event: ReactPointerEvent) => {
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    setSelected(null);
    setSpawnDragFrame(frame);
  };
  const handleMove = (event: ReactPointerEvent) => {
    if (spawnDragFrame) {
      const point = pointOf(event);
      const spawn = { x: Math.round(point.x), z: Math.round(point.z) };
      if (rows.spawn?.x !== spawn.x || rows.spawn.z !== spawn.z) onChange({ ...rows, spawn });
      return;
    }
    if (coverDrag && rows.site) {
      const point = pointOf(event);
      const minX = coverDrag.startX + Math.round(point.x - coverDrag.grabX);
      const minZ = coverDrag.startZ + Math.round(point.z - coverDrag.grabZ);
      const current = rows.site.covers[coverDrag.index];
      if (!current || (current.minX === minX && current.minZ === minZ)) return;
      onChange({ ...rows, site: { ...rows.site, covers: rows.site.covers.map((cover, index) => (index === coverDrag.index ? { ...cover, minX, minZ } : cover)) } });
      return;
    }
    if (!drag) return;
    const point = pointOf(event);
    const deltaX = Math.round(point.x - drag.grabX);
    const deltaZ = Math.round(point.z - drag.grabZ);
    const room = roomOf(drag.ref);
    const sizeMax = planSizeMaxOf(room?.kind ?? "common");
    const clampSize = (size: number, axis: "x" | "z") => Math.min(sizeMax, Math.max(minSizeOf(room, axis), size));
    const patch: Partial<RoomPlan> =
      drag.mode === "move"
        ? { minX: drag.start.minX + deltaX, minZ: drag.start.minZ + deltaZ }
        : drag.mode === "resize-x"
          ? { sizeX: clampSize(drag.start.sizeX + deltaX, "x") }
          : { sizeZ: clampSize(drag.start.sizeZ + deltaZ, "z") };
    const current = roomOf(drag.ref)?.plan;
    if (current && Object.entries(patch).every(([key, value]) => current[key as keyof RoomPlan] === value)) return;
    updatePlan(drag.ref, patch);
  };
  const endDrag = () => {
    setDrag(null);
    setCoverDrag(null);
    setSpawnDragFrame(null);
  };
  const hasTerminal = [...rows.top, ...rows.bottom].some((room) => room.kind === "terminal");
  const addSpawn = () => onChange({ ...rows, spawn: { x: Math.round(frame.minX + frame.width / 2), z: Math.round(frame.minZ + frame.height / 2) } });

  const all = (["top", "bottom"] as const).flatMap((side) => rows[side].map((room, index) => ({ room, ref: { side, index } })));

  return (
    <div className="space-y-2">
      <p className="text-sm">Planta da estação</p>
      <p className="text-[11px] text-white/60">
        Arraste uma sala para qualquer lugar; puxe as alças brancas para mudar a largura e o fundo. Toque numa sala para ver e mudar tudo dela. As coberturas cinzas do terreno também arrastam.
      </p>
      <svg
        ref={svgRef}
        viewBox={`${frame.minX} ${frame.minZ} ${frame.width} ${frame.height}`}
        className="w-full touch-none select-none rounded-lg bg-black/40"
        role="img"
        aria-label="Planta livre da estação vista de cima"
        onPointerMove={handleMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onPointerDown={() => setSelected(null)}
      >
        {rows.site && <SiteDrawing site={rows.site} onCoverDown={startCoverDrag} />}
        {(rows.gates ?? []).map((gate, index) => {
          const color = gate.use === "people" ? "#3de0f0" : gate.use === "vehicles" ? "#ffa53d" : "#43d17a";
          if (rows.site) {
            const placed = resolveGate(gate, siteRect(rows.site), rows.site)[0];
            if (!placed) return null;
            const halfWidth = placed.width / 2;
            return (
              <line
                key={`gate-${index}`}
                x1={placed.x - placed.outZ * halfWidth}
                x2={placed.x + placed.outZ * halfWidth}
                y1={placed.z + placed.outX * halfWidth}
                y2={placed.z - placed.outX * halfWidth}
                stroke={color}
                strokeWidth={1.2}
                pointerEvents="none"
              />
            );
          }
          if (gate.side === "chamfer") return null;
          const isNorthSouth = gate.side === "n" || gate.side === "s";
          const edge = isNorthSouth ? frame.width : frame.height;
          const along = Math.max(-(edge / 2 - 2.5), Math.min(edge / 2 - 2.5, gate.offset));
          const x = isNorthSouth ? frame.minX + frame.width / 2 + along : gate.side === "w" ? frame.minX : frame.minX + frame.width;
          const z = isNorthSouth ? (gate.side === "n" ? frame.minZ : frame.minZ + frame.height) : frame.minZ + frame.height / 2 + along;
          return (
            <line
              key={`gate-${index}`}
              x1={isNorthSouth ? x - 2 : x}
              x2={isNorthSouth ? x + 2 : x}
              y1={isNorthSouth ? z : z - 2}
              y2={isNorthSouth ? z : z + 2}
              stroke={color}
              strokeWidth={1.2}
              pointerEvents="none"
            />
          );
        })}
        {all.map(({ room, ref }) => {
          const plan = room.plan;
          if (!plan) return null;
          const key = `${ref.side}-${ref.index}`;
          const isSelected = selected?.side === ref.side && selected.index === ref.index;
          const hasProblem = problemKeys.has(key);
          const label = room.name ?? ROOM_KINDS[room.kind].label;
          const fontSize = Math.max(1.1, Math.min(2.2, plan.sizeX / 7));
          return (
            <g key={key}>
              <rect
                x={plan.minX}
                y={plan.minZ}
                width={plan.sizeX}
                height={plan.sizeZ}
                fill={ROOM_KINDS[room.kind].color}
                fillOpacity={plan.open ? 0.35 : 0.85}
                stroke={hasProblem ? "#ff4d4f" : isSelected ? "#fff" : plan.open ? ROOM_KINDS[room.kind].color : "rgba(0,0,0,0.35)"}
                strokeWidth={hasProblem || isSelected ? 0.5 : 0.25}
                strokeDasharray={plan.open ? "1 0.6" : undefined}
                className="cursor-grab"
                onPointerDown={(event) => startDrag(event, ref, "move")}
              />
              {[{ side: plan.door, offset: 0 }, ...(plan.extraDoors ?? [])].map((door, index) => (
                <line key={index} {...doorMark(plan, door.side, door.offset)} stroke={index === 0 ? "#ffffff" : "#ffe58a"} strokeWidth={0.8} pointerEvents="none" />
              ))}
              <text x={plan.minX + plan.sizeX / 2} y={plan.minZ + plan.sizeZ / 2} fontSize={fontSize} textAnchor="middle" fill="#111" pointerEvents="none">
                {label.slice(0, Math.max(3, Math.floor(plan.sizeX / (fontSize * 0.6))))}
              </text>
              <text x={plan.minX + plan.sizeX / 2} y={plan.minZ + plan.sizeZ / 2 + fontSize * 1.1} fontSize={fontSize * 0.75} textAnchor="middle" fill="#111" fillOpacity={0.7} pointerEvents="none">
                {plan.sizeX} × {plan.sizeZ} m
              </text>
              <rect
                x={plan.minX + plan.sizeX - 0.7}
                y={plan.minZ + plan.sizeZ / 2 - 1.5}
                width={0.7}
                height={3}
                rx={0.3}
                fill="#fff"
                fillOpacity={0.85}
                className="cursor-ew-resize"
                aria-label={`Mudar a largura de ${label}`}
                onPointerDown={(event) => startDrag(event, ref, "resize-x")}
              />
              <rect
                x={plan.minX + plan.sizeX / 2 - 1.5}
                y={plan.minZ + plan.sizeZ - 0.7}
                width={3}
                height={0.7}
                rx={0.3}
                fill="#fff"
                fillOpacity={0.85}
                className="cursor-ns-resize"
                aria-label={`Mudar o fundo de ${label}`}
                onPointerDown={(event) => startDrag(event, ref, "resize-z")}
              />
            </g>
          );
        })}
        {rows.spawn && (
          <g className="cursor-grab" onPointerDown={startSpawnDrag}>
            <circle cx={rows.spawn.x} cy={rows.spawn.z} r={1.6} fill="#43d17a" fillOpacity={0.35} stroke="#43d17a" strokeWidth={0.3} />
            <circle cx={rows.spawn.x} cy={rows.spawn.z} r={0.6} fill="#ffffff" />
          </g>
        )}
      </svg>
      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
        <p className="text-[11px] text-white/70">
          {rows.spawn
            ? "Ponto de chegada: o círculo verde. Arraste para onde o personagem deve aparecer ao abrir a página."
            : "Ponto de chegada: no Terminal de Chegada. Escolha um ponto na planta para não precisar do Terminal."}
        </p>
        {rows.spawn ? (
          <Button size="sm" variant="ghost" className="shrink-0 text-destructive" disabled={!hasTerminal} title={hasTerminal ? undefined : "Sem Terminal de Chegada, a estação precisa do ponto"} onClick={() => onChange({ ...rows, spawn: undefined })}>
            <Trash2 /> Tirar
          </Button>
        ) : (
          <Button size="sm" variant="secondary" className="shrink-0" onClick={addSpawn}>
            <MapPin /> Escolher
          </Button>
        )}
      </div>
    </div>
  );
}

export function PlanRoomFields({ room, plan, onChange }: { room: StationRoom; plan: RoomPlan; onChange: (patch: Partial<RoomPlan>) => void }) {
  const extraDoors = plan.extraDoors ?? [];
  const { width, depth } = planWidthDepth(plan);
  const setExtraDoor = (index: number, patch: Partial<(typeof extraDoors)[number]>) =>
    onChange({ extraDoors: extraDoors.map((door, doorIndex) => (doorIndex === index ? { ...door, ...patch } : door)) });

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <p className="text-xs font-semibold">
        {room.name ?? ROOM_KINDS[room.kind].label} · {width} m de largura × {depth} m de fundo
      </p>
      <label className="flex items-center justify-between gap-2 text-xs">
        <span className="text-white/70">Porta principal (a sala se vira para ela)</span>
        <Select value={plan.door} onValueChange={(value) => onChange({ door: value as PlanSide })}>
          <SelectTrigger aria-label="Lado da porta principal" className={`${selectClass} w-32`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PLAN_SIDES.map((side) => (
              <SelectItem key={side} value={side}>
                {PLAN_SIDE_LABELS[side]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      {!plan.open && (
        <label className="flex items-center justify-between gap-2 text-xs">
          <span>Porta principal fora do meio (m)</span>
          <Input
            type="number"
            value={plan.doorOffset ?? 0}
            aria-label="Deslocamento da porta principal, em metros"
            onChange={(event) => {
              const offset = Math.round(Number(event.target.value));
              if (Number.isFinite(offset)) onChange({ doorOffset: offset || undefined });
            }}
            className="h-8 w-20 border-white/20 bg-black/40 text-xs text-white"
          />
        </label>
      )}
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={plan.open === true} onChange={(event) => onChange({ open: event.target.checked || undefined })} className="size-4 accent-primary" />
        <span>Área aberta, sem parede (pátio, estacionamento, entrada)</span>
      </label>
      {plan.open && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={plan.bare === true} onChange={(event) => onChange({ bare: event.target.checked || undefined })} className="size-4 accent-primary" />
          <span>Sem piso: fica o chão do terreno e só aparece um brilho quando alguém entra</span>
        </label>
      )}
      {extraDoors.map((door, index) => (
        <div key={index} className="grid grid-cols-[1fr_5rem_auto] items-center gap-1.5">
          <Select value={door.side} onValueChange={(value) => setExtraDoor(index, { side: value as PlanSide })}>
            <SelectTrigger aria-label={`Lado da porta extra ${index + 1}`} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLAN_SIDES.map((side) => (
                <SelectItem key={side} value={side}>
                  Porta extra: {PLAN_SIDE_LABELS[side].toLowerCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="number"
            value={door.offset}
            step={1}
            aria-label={`Deslocamento da porta extra ${index + 1}, em metros`}
            onChange={(event) => setExtraDoor(index, { offset: Math.round(Number(event.target.value) || 0) })}
            className="h-8 border-white/20 bg-black/40 text-xs text-white"
          />
          <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label={`Tirar a porta extra ${index + 1}`} onClick={() => onChange({ extraDoors: extraDoors.filter((_, doorIndex) => doorIndex !== index) })}>
            <Trash2 />
          </Button>
        </div>
      ))}
      {extraDoors.length < 2 && (
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange({ extraDoors: [...extraDoors, { side: plan.door === "e" ? "w" : "e", offset: 0 }] })}>
          <Plus /> Porta extra
        </Button>
      )}
      {extraDoors.length > 0 && <p className="text-[11px] text-white/50">O número move a porta extra ao longo da parede, em metros (negativo: para a esquerda ou para cima).</p>}
    </div>
  );
}
