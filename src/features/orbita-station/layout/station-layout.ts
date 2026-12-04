// Montagem da estação e regras de onde o personagem pode pisar. Sem Three.js e sem DOM: roda no
// navegador e no servidor (a validação de posição da loja, spec 0118, usa as mesmas funções).
// Cada sala tem um sistema próprio (spec 0131, seção 12): x ao longo da parede da porta, z do fundo para a porta.
// Os móveis são montados nesse sistema e `localToWorld` gira a sala para o lado da porta principal.
import { ROOM_KINDS, type RoomKindKey } from "./room-kinds";
import { findTemplate, type StationTemplate } from "./station-templates";
import { containerDoorWidth, isContainerRoom, planWidthDepth, stationRoomWidth, type GateUse, type PlanSide, type StationGate, type StationRoom, type StationRooms } from "../lib/station-settings";
import { siteRect, type StationSite } from "../lib/site-settings";
import { chamferLine, isInsideLot, isOnStreet } from "./site-structure";

/** Profundidade das salas em fileira, largura do corredor e vão da porta, em metros. */
export const ROOM_DEPTH = 12;
export const HALL_WIDTH = 6;
export const DOOR_WIDTH = 3;
/** Vão da doca de caminhão (baú de 2,5 m com folga) e distância entre o meio de duas docas. */
export const DOCK_WIDTH = 3.4;
export const DOCK_SPACING = 4.2;
/** Rampa rebaixada das docas: o pátio desce até o piso do baú ficar no nível do piso do galpão (altura de doca padrão). */
export const DOCK_PIT_DEPTH = 1.3;
/** Trecho plano no fundo, onde o caminhão para: cabe até o bitruck (baú de 10 m mais a cabine). */
export const DOCK_PIT_FLAT = 12.5;
/** Rampa de subida até o pátio, com 16% de inclinação. */
export const DOCK_PIT_RAMP = 8;
/** Vão livre da porta da doca, do piso do galpão para cima: passa o baú mais alto (2,7 m sobre o nivelador). */
export const DOCK_DOOR_HEIGHT = 3.2;
export const ROOM_GAP_X = 1.4;
export const ROOM_GAP_Z = 1.8;
export const WALL_HEIGHT = 2;
export const FLOOR_TOP = 0.25;
/** Fundo do fosso das docas: o pátio fica 1 cm abaixo do piso das salas. */
export const DOCK_PIT_FLOOR_Y = FLOOR_TOP - 0.01 - DOCK_PIT_DEPTH;
/** Alto da viga da doca: vão livre mais a porta de enrolar recolhida. */
export const DOCK_HEADER_TOP = FLOOR_TOP + DOCK_DOOR_HEIGHT + 1;
export const ROOM_OFFSET_Z = HALL_WIDTH / 2 + ROOM_GAP_Z + ROOM_DEPTH / 2;
export const PLAYER_RADIUS = 0.38;
/** Margem de pátio em volta das salas da planta livre (RF-32). */
export const TERRAIN_MARGIN = 4;
/** Faixa da parede, por fora da sala: ninguém pisa nela. */
const WALL_BAND = 0.45;
const DOOR_INSIDE_REACH = 1.15;
const FREE_DOOR_OUTSIDE_REACH = 0.9;

export type RoomSide = "top" | "bottom";
export type StationMode = "rows" | "free";
export type LocalWall = "front" | "back" | "left" | "right";

export interface Point2 {
  x: number;
  z: number;
}

export interface DoorLayout {
  /** Centro do vão, no mundo, na linha da parede. */
  x: number;
  z: number;
  /** Direção para fora da sala, no mundo (um eixo só). */
  outX: number;
  outZ: number;
  /** Parede e posição ao longo dela no sistema da sala, para o desenho. */
  wall: LocalWall;
  along: number;
  /** Quanto a passagem segue para fora da parede (nas fileiras, até o corredor). */
  outsideReach: number;
  /** Largura do vão: 3 m nas salas comuns, mais estreita no contêiner. */
  width: number;
}

export interface RoomLayout {
  key: string;
  kind: RoomKindKey;
  /** Lista do editor onde a sala está (nas fileiras, também o lado do corredor). */
  side: RoomSide;
  name: string;
  module: string;
  /** Largura ao longo da parede da porta principal e fundo, em metros. */
  width: number;
  depth: number;
  /** Centro da sala no mundo. */
  cx: number;
  cz: number;
  /** Meia largura da sala nos eixos do mundo. */
  halfX: number;
  halfZ: number;
  /** "z": a porta principal olha para ±z (sala sem giro); "x": para ±x (sala girada 90°). */
  axis: "x" | "z";
  /** +1 quando a porta principal fica no lado + do eixo dela. */
  towardDoor: 1 | -1;
  /** Área aberta, sem parede nem teto (RF-31). */
  isOpenAir: boolean;
  /** Área aberta sem piso nem contorno: só um brilho quando alguém entra. */
  isBare?: boolean;
  /** Sala em formato de contêiner: chapa ondulada, sem casco, porta de pessoa. */
  isContainer?: boolean;
  /** A primeira é a principal, centrada na parede da frente. */
  doors: DoorLayout[];
  /** Docas de caminhão (sala NERP): vãos largos na parede, sem porta de passagem. */
  docks?: DoorLayout[];
  /** Configuração do editor de salas (spec 0131): número do chat, workspace da Produção. Ausente em estação de modelo. */
  config?: StationRoom;
}

/** Entrada do terreno (seção 13, RF-39): portão no muro, com a direção para fora do terreno. */
export interface GateLayout {
  x: number;
  z: number;
  outX: number;
  outZ: number;
  use: GateUse;
  /** Largura do vão, em metros. */
  width: number;
}

/** Largura do portão no muro do terreno, em metros. */
export const GATE_WIDTH = 4;

export interface StationLayout {
  template: StationTemplate;
  mode: StationMode;
  rooms: RoomLayout[];
  /** Fileiras: comprimento do corredor. Planta livre: 0. */
  hallLength: number;
  /** Piso fora das salas: o corredor nas fileiras, o pátio do terreno na planta livre. */
  grounds: Obstacle[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Portões do terreno (só na planta livre). */
  gates: GateLayout[];
  /** Terreno com medida, muro e coberturas (spec 0147). `null`: terreno pelas salas, muro baixo de sempre. */
  site: StationSite | null;
  /** Ponto de chegada escolhido na planta livre. `null`: chega no Terminal. */
  spawn: { x: number; z: number } | null;
}

/** Retângulo sólido no piso (centro e meia largura/profundidade). */
/** Fosso na frente de uma fileira de docas, no mundo. Começa colado na parede e segue para fora (`outX`/`outZ`). */
export interface DockPit {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  outX: number;
  outZ: number;
}

export interface Obstacle {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

/** Giro da sala no mundo: some ao giro de um móvel montado no sistema da sala. */
export function roomYaw(room: RoomLayout): number {
  return room.axis === "x" ? Math.PI / 2 : 0;
}

export function localToWorld(room: RoomLayout, localX: number, localZ: number): Point2 {
  return room.axis === "x" ? { x: room.cx + localZ, z: room.cz - localX } : { x: room.cx + localX, z: room.cz + localZ };
}

export function worldToLocal(room: RoomLayout, x: number, z: number): Point2 {
  return room.axis === "x" ? { x: -(z - room.cz), z: x - room.cx } : { x: x - room.cx, z: z - room.cz };
}

/** Deslocamento no sistema da sala virado para o mundo (sem somar o centro). */
export function localDirection(room: RoomLayout, localX: number, localZ: number): Point2 {
  return room.axis === "x" ? { x: localZ, z: -localX } : { x: localX, z: localZ };
}

/** Retângulo montado no sistema da sala, no mundo (na sala girada, largura e fundo trocam de eixo). */
export function localObstacle(room: RoomLayout, localX: number, localZ: number, width: number, depth: number): Obstacle {
  const center = localToWorld(room, localX, localZ);
  return room.axis === "x"
    ? { x: center.x, z: center.z, halfWidth: depth / 2, halfDepth: width / 2 }
    : { x: center.x, z: center.z, halfWidth: width / 2, halfDepth: depth / 2 };
}

/** z local a partir da parede do fundo (oposta à porta principal). */
export function fromBackZ(room: RoomLayout, fromBack: number): number {
  return (-room.towardDoor * room.depth) / 2 + room.towardDoor * fromBack;
}

/** Lado da porta principal → eixo e sentido (a sala se vira para ela, RF-30). */
const SIDE_FRAME: Record<PlanSide, { axis: "x" | "z"; towardDoor: 1 | -1 }> = {
  s: { axis: "z", towardDoor: 1 },
  n: { axis: "z", towardDoor: -1 },
  e: { axis: "x", towardDoor: 1 },
  w: { axis: "x", towardDoor: -1 },
};
const SIDE_NORMAL: Record<PlanSide, Point2> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } };

function wallOfDirection(room: Pick<RoomLayout, "axis" | "towardDoor">, outX: number, outZ: number): LocalWall {
  // Direção do mundo no sistema da sala (inversa de `localDirection`).
  const localX = room.axis === "x" ? -outZ : outX;
  const localZ = room.axis === "x" ? outX : outZ;
  if (localZ !== 0) return Math.sign(localZ) === room.towardDoor ? "front" : "back";
  return localX < 0 ? "left" : "right";
}

/** Largura do vão numa parede da sala: 3 m nas salas comuns; no contêiner, conforme a frente escolhida. */
function doorWidthOn(room: Omit<RoomLayout, "doors">, isOnWidthWall: boolean): number {
  if (!room.isContainer) return DOOR_WIDTH;
  return containerDoorWidth(room.config?.appearance?.front, isOnWidthWall ? room.width : room.depth);
}

function makeDoor(room: Omit<RoomLayout, "doors">, x: number, z: number, outX: number, outZ: number, outsideReach: number): DoorLayout {
  const local = worldToLocal({ ...room, doors: [] }, x, z);
  const wall = wallOfDirection(room, outX, outZ);
  return { x, z, outX, outZ, wall, along: wall === "front" || wall === "back" ? local.x : local.z, outsideReach, width: doorWidthOn(room, wall === "front" || wall === "back") };
}

/**
 * `roomNames`: nomes que a empresa deu às salas, pela chave da sala (spec 0119, RF-2).
 * `stationRooms`: salas do editor (spec 0131); quando existem, mandam no lugar do modelo. Com `mode: "free"`, cada
 * sala fica no lugar da planta (seção 12).
 */
export function resolveLayout(templateKey: string, roomNames: Readonly<Record<string, string>> = {}, stationRooms: StationRooms | null = null): StationLayout {
  const template = findTemplate(templateKey);
  if (stationRooms?.mode === "free" && [...stationRooms.top, ...stationRooms.bottom].every((room) => room.plan)) {
    return resolveFreeLayout(template, stationRooms);
  }
  const rooms: RoomLayout[] = [];
  let hallLength = 0;
  const rowOf = (side: RoomSide): { kind: RoomKindKey; width: number; customName?: string; config?: StationRoom }[] =>
    stationRooms
      ? stationRooms[side].map((room) => ({ kind: room.kind, width: stationRoomWidth(room), customName: room.name, config: room }))
      : template[side].map(([kind, width, customName]) => ({ kind, width, customName }));
  (["top", "bottom"] as const).forEach((side) => {
    const row = rowOf(side);
    const total = row.reduce((sum, room) => sum + room.width, 0) + ROOM_GAP_X * (row.length - 1);
    hallLength = Math.max(hallLength, total);
    let cursor = -total / 2;
    row.forEach(({ kind, width, customName, config }, index) => {
      const towardDoor = side === "top" ? 1 : -1;
      const key = `${side}-${index}`;
      const base: Omit<RoomLayout, "doors"> = {
        key,
        kind,
        side,
        name: (stationRooms ? customName : roomNames[key] ?? customName) ?? ROOM_KINDS[kind].label,
        module: ROOM_KINDS[kind].module,
        width,
        depth: ROOM_DEPTH,
        cx: cursor + width / 2,
        cz: side === "top" ? -ROOM_OFFSET_Z : ROOM_OFFSET_Z,
        halfX: width / 2,
        halfZ: ROOM_DEPTH / 2,
        axis: "z",
        towardDoor,
        isOpenAir: false,
        ...(config ? { config } : {}),
      };
      const doorZ = base.cz + (towardDoor * ROOM_DEPTH) / 2;
      rooms.push({ ...base, doors: [makeDoor(base, base.cx, doorZ, 0, towardDoor, ROOM_GAP_Z + 0.4)] });
      cursor += width + ROOM_GAP_X;
    });
  });
  const halfLength = hallLength / 2;
  return {
    template,
    mode: "rows",
    rooms,
    hallLength,
    grounds: [{ x: 0, z: 0, halfWidth: halfLength + 0.6, halfDepth: HALL_WIDTH / 2 - 0.35 }],
    bounds: { minX: -halfLength - 1, maxX: halfLength + 1, minZ: -(ROOM_OFFSET_Z + ROOM_DEPTH / 2 + 0.5), maxZ: ROOM_OFFSET_Z + ROOM_DEPTH / 2 + 0.5 },
    gates: [],
    site: null,
    spawn: null,
  };
}

function resolveFreeLayout(template: StationTemplate, stationRooms: StationRooms): StationLayout {
  const listed = (["top", "bottom"] as const).flatMap((side) => stationRooms[side].map((room, index) => ({ room, side, key: `${side}-${index}` })));
  const plans = listed.map(({ room }) => room.plan!);
  // O mundo usa as coordenadas da planta: mover uma sala não desloca as outras nem a decoração do pátio.
  const minX = Math.min(...plans.map((plan) => plan.minX)) - TERRAIN_MARGIN;
  const maxX = Math.max(...plans.map((plan) => plan.minX + plan.sizeX)) + TERRAIN_MARGIN;
  const minZ = Math.min(...plans.map((plan) => plan.minZ)) - TERRAIN_MARGIN;
  const maxZ = Math.max(...plans.map((plan) => plan.minZ + plan.sizeZ)) + TERRAIN_MARGIN;
  const rooms = listed.map(({ room, side, key }): RoomLayout => {
    const plan = room.plan!;
    const frame = SIDE_FRAME[plan.door];
    const { width, depth } = planWidthDepth(plan);
    const base: Omit<RoomLayout, "doors"> = {
      key,
      kind: room.kind,
      side,
      name: room.name ?? ROOM_KINDS[room.kind].label,
      module: ROOM_KINDS[room.kind].module,
      width,
      depth,
      cx: plan.minX + plan.sizeX / 2,
      cz: plan.minZ + plan.sizeZ / 2,
      halfX: plan.sizeX / 2,
      halfZ: plan.sizeZ / 2,
      axis: frame.axis,
      towardDoor: frame.towardDoor,
      isOpenAir: plan.open === true,
      isBare: plan.open === true && plan.bare === true,
      isContainer: isContainerRoom(room) && plan.open !== true,
      config: room,
    };
    const doorAt = (doorSide: PlanSide, offset: number) => {
      const normal = SIDE_NORMAL[doorSide];
      const isNorthSouth = normal.z !== 0;
      const isOnWidthWall = isNorthSouth === (base.axis === "z");
      const halfAlong = Math.max(0, (isNorthSouth ? base.halfX : base.halfZ) - doorWidthOn(base, isOnWidthWall) / 2 - 0.4);
      const along = Math.max(-halfAlong, Math.min(halfAlong, offset));
      const x = base.cx + normal.x * base.halfX + (isNorthSouth ? along : 0);
      const z = base.cz + normal.z * base.halfZ + (isNorthSouth ? 0 : along);
      return makeDoor(base, x, z, normal.x, normal.z, FREE_DOOR_OUTSIDE_REACH);
    };
    const doors = [doorAt(plan.door, plan.doorOffset ?? 0), ...(plan.extraDoors ?? []).filter((door) => door.side !== plan.door).map((door) => doorAt(door.side, door.offset))];
    // Docas lado a lado, centradas no deslocamento pedido; uma doca não cai em cima de uma porta da mesma parede.
    const docks = plan.docks
      ? Array.from({ length: plan.docks.count }, (_, index) => {
          const normal = SIDE_NORMAL[plan.docks!.side];
          const isNorthSouth = normal.z !== 0;
          const halfAlong = Math.max(0, (isNorthSouth ? base.halfX : base.halfZ) - DOCK_WIDTH / 2 - 0.4);
          const along = Math.max(-halfAlong, Math.min(halfAlong, plan.docks!.offset + (index - (plan.docks!.count - 1) / 2) * DOCK_SPACING));
          const x = base.cx + normal.x * base.halfX + (isNorthSouth ? along : 0);
          const z = base.cz + normal.z * base.halfZ + (isNorthSouth ? 0 : along);
          return makeDoor(base, x, z, normal.x, normal.z, 0);
        }).filter((dock) => !doors.some((door) => door.wall === dock.wall && Math.abs(door.along - dock.along) < (DOOR_WIDTH + DOCK_WIDTH) / 2))
      : undefined;
    return { ...base, doors, docks };
  });
  // Com terreno medido, o lote manda (spec 0147). Sem ele, o terreno cresce até caber o fosso das docas e a rampa.
  const site = stationRooms.site ?? null;
  const pits = dockPits(rooms);
  const terrain = site
    ? siteRect(site)
    : {
        minX: Math.min(minX, ...pits.map((pit) => pit.minX - 1)),
        maxX: Math.max(maxX, ...pits.map((pit) => pit.maxX + 1)),
        minZ: Math.min(minZ, ...pits.map((pit) => pit.minZ - 1)),
        maxZ: Math.max(maxZ, ...pits.map((pit) => pit.maxZ + 1)),
      };
  return {
    template,
    mode: "free",
    rooms,
    hallLength: 0,
    grounds: [{ x: (terrain.minX + terrain.maxX) / 2, z: (terrain.minZ + terrain.maxZ) / 2, halfWidth: (terrain.maxX - terrain.minX) / 2 - 0.4, halfDepth: (terrain.maxZ - terrain.minZ) / 2 - 0.4 }],
    bounds: terrain,
    gates: (stationRooms.gates ?? []).flatMap((gate) => resolveGate(gate, terrain, site)),
    site,
    spawn: stationRooms.spawn ?? null,
  };
}

/** Portão no muro: no meio de um lado, deslocado, ou no meio do canto chanfrado (spec 0147, RF-5). */
export function resolveGate(gate: StationGate, terrain: StationLayout["bounds"], site: StationSite | null): GateLayout[] {
  const width = gate.width ?? GATE_WIDTH;
  if (gate.side === "chamfer") {
    const cut = site ? chamferLine(site) : null;
    if (!cut) return [];
    return [{ x: (cut.from.x + cut.to.x) / 2, z: (cut.from.z + cut.to.z) / 2, outX: cut.outX, outZ: cut.outZ, use: gate.use, width }];
  }
  const normal = SIDE_NORMAL[gate.side];
  const isNorthSouth = normal.z !== 0;
  const halfEdge = (isNorthSouth ? terrain.maxX - terrain.minX : terrain.maxZ - terrain.minZ) / 2 - width / 2 - 0.5;
  const along = Math.max(-halfEdge, Math.min(halfEdge, gate.offset));
  return [
    {
      x: isNorthSouth ? (terrain.minX + terrain.maxX) / 2 + along : normal.x > 0 ? terrain.maxX : terrain.minX,
      z: isNorthSouth ? (normal.z > 0 ? terrain.maxZ : terrain.minZ) : (terrain.minZ + terrain.maxZ) / 2 + along,
      outX: normal.x,
      outZ: normal.z,
      use: gate.use,
      width,
    },
  ];
}

function isInFootprint(room: RoomLayout, x: number, z: number, margin: number): boolean {
  return Math.abs(x - room.cx) <= room.halfX - margin && Math.abs(z - room.cz) <= room.halfZ - margin;
}

/** Posição em relação à porta: ao longo do vão e para fora da parede (negativo = dentro da sala). */
export function doorOffset(door: DoorLayout, x: number, z: number): { along: number; across: number } {
  const deltaX = x - door.x;
  const deltaZ = z - door.z;
  return { along: door.outX !== 0 ? deltaZ : deltaX, across: deltaX * door.outX + deltaZ * door.outZ };
}

/** Passagem da porta: da soleira dentro da sala até o piso de fora. */
function isInDoorway(door: DoorLayout, x: number, z: number): boolean {
  const { along, across } = doorOffset(door, x, z);
  return Math.abs(along) <= door.width / 2 - 0.4 && across >= -DOOR_INSIDE_REACH && across <= door.outsideReach;
}

/** Sala trancada para a pessoa (spec 0120): o piso dela e a passagem da porta deixam de ser pisáveis. */
export type RoomOpenCheck = (room: RoomLayout) => boolean;
const everyRoomOpen: RoomOpenCheck = () => true;

const WALL_CLEARANCE_M = 0.4;
/** A chapa do contêiner é fina: dá para chegar mais perto da parede do que numa sala comum. */
const CONTAINER_WALL_MARGIN_M = 0.4;

/** Vão do portão: a faixa que atravessa o muro, com folga dos batentes. */
function isInGateway(gate: GateLayout, x: number, z: number): boolean {
  const across = (x - gate.x) * gate.outX + (z - gate.z) * gate.outZ;
  const along = (x - gate.x) * -gate.outZ + (z - gate.z) * gate.outX;
  return Math.abs(across) <= WALL_CLEARANCE_M + 0.2 && Math.abs(along) <= gate.width / 2 - WALL_CLEARANCE_M;
}

export type FloorHit = { room: RoomLayout } | "ground" | null;

/** O que há no ponto: o piso de uma sala (ou a passagem da porta dela), o piso de fora, ou nada (parede, vazio). */
export function floorAt(layout: StationLayout, x: number, z: number, interiorMargin = 0.65): FloorHit {
  for (const room of layout.rooms) {
    if (isInFootprint(room, x, z, room.isOpenAir ? 0.3 : room.isContainer ? Math.min(interiorMargin, CONTAINER_WALL_MARGIN_M) : interiorMargin)) return { room };
    if (!room.isOpenAir && room.doors.some((door) => isInDoorway(door, x, z))) return { room };
  }
  if (layout.rooms.some((room) => !room.isOpenAir && isInFootprint(room, x, z, -WALL_BAND))) return null;
  if (layout.site) {
    if (isInsideLot(layout.site, x, z, WALL_CLEARANCE_M)) return "ground";
    // Fora do muro: a rua calçada é pisável até a borda, e se passa de um lado para o outro pelo vão do portão.
    return isOnStreet(layout.site, x, z, WALL_CLEARANCE_M) || layout.gates.some((gate) => isInGateway(gate, x, z)) ? "ground" : null;
  }
  return layout.grounds.some((ground) => Math.abs(x - ground.x) <= ground.halfWidth && Math.abs(z - ground.z) <= ground.halfDepth) ? "ground" : null;
}

export function isWalkable(layout: StationLayout, x: number, z: number, isRoomOpen: RoomOpenCheck = everyRoomOpen): boolean {
  const hit = floorAt(layout, x, z);
  if (hit === "ground") return true;
  return hit !== null && isRoomOpen(hit.room);
}

export function hitsObstacle(obstacles: readonly Obstacle[], x: number, z: number, radius: number): boolean {
  return obstacles.some((box) => Math.abs(x - box.x) < box.halfWidth + radius && Math.abs(z - box.z) < box.halfDepth + radius);
}

/**
 * Anda eixo por eixo: encostado numa parede, o personagem ainda desliza ao longo dela.
 * `lockedRoom`: a sala trancada em que ele esbarrou neste passo, para a porta tremer.
 */
export function moveWithCollision(
  layout: StationLayout,
  obstacles: readonly Obstacle[],
  position: { x: number; z: number },
  deltaX: number,
  deltaZ: number,
  isRoomOpen: RoomOpenCheck = everyRoomOpen,
): { x: number; z: number; lockedRoom: RoomLayout | null } {
  let { x, z } = position;
  let lockedRoom: RoomLayout | null = null;
  const canStep = (nextX: number, nextZ: number) => {
    if (hitsObstacle(obstacles, nextX, nextZ, PLAYER_RADIUS)) return false;
    const hit = floorAt(layout, nextX, nextZ);
    if (hit === "ground") return true;
    if (!hit) return false;
    if (isRoomOpen(hit.room)) return true;
    lockedRoom = hit.room;
    return false;
  };
  if (canStep(x + deltaX, z)) x += deltaX;
  if (canStep(x, z + deltaZ)) z += deltaZ;
  return { x, z, lockedRoom };
}

export function roomAt(layout: StationLayout, x: number, z: number): RoomLayout | null {
  return layout.rooms.find((room) => isInFootprint(room, x, z, 0)) ?? null;
}

/** Pontos de passagem da porta principal: logo dentro da sala e do lado de fora (no meio do corredor, nas fileiras). */
export function doorWaypoints(room: RoomLayout) {
  const door = room.doors[0];
  const outsideDistance = door.outsideReach > FREE_DOOR_OUTSIDE_REACH ? door.outsideReach + HALL_WIDTH / 2 - 0.4 : 1.6;
  return {
    inside: { x: door.x - door.outX * 1.5, z: door.z - door.outZ * 1.5 },
    outside: { x: door.x + door.outX * outsideDistance, z: door.z + door.outZ * outsideDistance },
  };
}

/** Caminho em linhas retas até dentro de uma sala, pelas portas principais. Reserva para quando o A* não acha caminho. */
export function planRouteToRoom(layout: StationLayout, from: { x: number; z: number }, targetRoom: RoomLayout, stopAtDoor = false): { x: number; z: number }[] {
  const fromRoom = roomAt(layout, from.x, from.z);
  const target = doorWaypoints(targetRoom);
  if (fromRoom?.key === targetRoom.key) return [target.inside];
  const route: { x: number; z: number }[] = [];
  if (fromRoom) {
    const exit = doorWaypoints(fromRoom);
    route.push(exit.inside, exit.outside);
  }
  // Sala trancada: o caminho termina do lado de fora, em frente à porta (spec 0120, RF-4).
  route.push(target.outside);
  if (!stopAtDoor) route.push(target.inside);
  return route;
}

/** Sala trancada cuja porta está logo à frente: o botão de proximidade mostra "Sem acesso". */
export function lockedDoorNear(layout: StationLayout, x: number, z: number, isRoomOpen: RoomOpenCheck): RoomLayout | null {
  return (
    layout.rooms.find(
      (room) =>
        !isRoomOpen(room) &&
        room.doors.some((door) => {
          const { along, across } = doorOffset(door, x, z);
          return Math.abs(along) < door.width && across >= 0 && across <= door.outsideReach + 2.8;
        }),
    ) ?? null
  );
}

/** Ponto logo dentro do portão, no pátio: onde quem chega aparece e para onde quem sai anda. */
export function gateInside(gate: GateLayout): Point2 {
  return { x: gate.x - gate.outX * 1.6, z: gate.z - gate.outZ * 1.6 };
}

/** Portão mais perto de um ponto que serve para pessoas ou para veículos. `null`: a estação não tem. */
export function nearestGate(layout: StationLayout, point: Point2, use: "people" | "vehicles"): GateLayout | null {
  let best: GateLayout | null = null;
  let bestDistance = Infinity;
  layout.gates.forEach((gate) => {
    if (gate.use !== use && gate.use !== "both") return;
    const distance = Math.hypot(gate.x - point.x, gate.z - point.z);
    if (distance < bestDistance) {
      best = gate;
      bestDistance = distance;
    }
  });
  return best;
}

/** Ponto onde o personagem nasce: o centro do círculo do Terminal de Chegada, ou o meio da estação. */
export function spawnPoint(layout: StationLayout): { x: number; z: number } {
  if (layout.spawn) return layout.spawn;
  const terminal = layout.rooms.find((room) => room.kind === "terminal");
  if (!terminal) return { x: (layout.bounds.minX + layout.bounds.maxX) / 2, z: (layout.bounds.minZ + layout.bounds.maxZ) / 2 };
  return localToWorld(terminal, 0, fromBackZ(terminal, 3.4));
}

/** Fossos das docas (rampa rebaixada): um por fileira de docas de sala coberta, da largura das docas mais a folga. */
export function dockPits(rooms: readonly RoomLayout[]): DockPit[] {
  return rooms.flatMap((room) => {
    const docks = room.docks ?? [];
    if (room.isOpenAir || docks.length === 0) return [];
    const { outX, outZ } = docks[0];
    const isAlongX = outZ !== 0;
    const alongs = docks.map((dock) => (isAlongX ? dock.x : dock.z));
    const fromAlong = Math.min(...alongs) - DOCK_WIDTH / 2 - 0.3;
    const toAlong = Math.max(...alongs) + DOCK_WIDTH / 2 + 0.3;
    const start = (isAlongX ? docks[0].z : docks[0].x) + (isAlongX ? outZ : outX) * 0.15;
    const end = start + (isAlongX ? outZ : outX) * (DOCK_PIT_FLAT + DOCK_PIT_RAMP);
    const [outFrom, outTo] = [Math.min(start, end), Math.max(start, end)];
    return [isAlongX ? { minX: fromAlong, maxX: toAlong, minZ: outFrom, maxZ: outTo, outX, outZ } : { minX: outFrom, maxX: outTo, minZ: fromAlong, maxZ: toAlong, outX, outZ }];
  });
}
