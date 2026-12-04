// Planta das salas de Produção (spec 0131, seção 11), sem Three.js: postos encostados no fundo e vagas de espera perto
// da porta. O espaçamento depende de como o posto aparece (elevador, vaga no piso ou mesa).
import type { SiteRect } from "../lib/site-settings";
import type { ProductionStationStyle } from "../lib/station-settings";
import { fromBackZ, localToWorld, type Obstacle, type RoomLayout } from "./station-layout";

// Elevador de duas colunas tem ~3,4 m de largura; o resto é a volta do trabalhador, sem passar pelo vizinho.
const STATION_SPACING: Record<ProductionStationStyle, number> = { lift: 4.8, bay: 4.4, pit: 4.4, ramp: 4.4, booth: 4.6, desk: 3 };
export const STATION_FROM_BACK: Record<ProductionStationStyle, number> = { lift: 3.4, bay: 3.4, pit: 3.9, ramp: 3.5, booth: 3.4, desk: 2.2 };
/**
 * Rampa de lavagem: dois trilhos com um trecho plano no alto, onde o veículo fica, e a subida do lado da porta.
 * `flatHalf`: meio comprimento do trecho plano; `incline`: comprimento da subida, no chão.
 */
export const WASH_RAMP = { height: 0.85, flatHalf: 2.9, incline: 2.8, trackOffset: 0.8, trackWidth: 0.6 } as const;

/** Altura do veículo sobre a rampa conforme a distância (no chão) até o meio dela. */
export function washRampHeightAt(distance: number): number {
  if (distance <= WASH_RAMP.flatHalf) return WASH_RAMP.height;
  return Math.max(0, WASH_RAMP.height * (1 - (distance - WASH_RAMP.flatHalf) / WASH_RAMP.incline));
}

/**
 * Cabine de pintura com estufa: caixa de painéis brancos em volta do veículo, aberta para o lado da porta da sala.
 * `back` e `front`: quanto a cabine vai para trás e para a frente do meio do posto.
 */
export const PAINT_BOOTH = { width: 3.8, height: 2.9, back: 2.9, front: 3.4 } as const;

/** Valeta de inspeção: fosso estreito no comprimento do veículo, com escada numa ponta. Medidas em metros. */
export const SERVICE_PIT = { length: 5.4, width: 0.9, depth: 1.45 } as const;
// Na espera os veículos ficam de lado (comprimento no eixo x), em duas fileiras, longe dos postos.
// Medidas para veículos em tamanho real (até ~6 m de comprimento e 2,3 m de largura).
const YARD_SPACING = 6.2;
const YARD_ROWS_FROM_BACK = [7.6, 10.2] as const;
/** Faixa livre em frente à porta: a vaga que cairia nela fica sem veículo. */
const YARD_DOOR_LANE_M = 4.5;
const SIDE_MARGIN = 1.2;

export interface FloorSpot {
  x: number;
  z: number;
}

/** Quantos postos cabem na largura da sala. */
export function stationCapacity(room: RoomLayout, style: ProductionStationStyle): number {
  return Math.max(1, Math.floor((room.width - SIDE_MARGIN * 2) / STATION_SPACING[style]));
}

/**
 * Colunas-posto que aparecem na sala: as que têm lugar escolhido (posto arrastado) sempre; as outras, enquanto couberem
 * na largura. Assim um galpão com os postos postos à mão no meio dos vãos dos pilares não perde o último.
 */
export function shownStationColumns<Column extends { id: string }>(
  room: RoomLayout,
  style: ProductionStationStyle,
  columns: readonly Column[],
  places: Readonly<Record<string, { x?: number; z?: number }>> | undefined,
): Column[] {
  const capacity = stationCapacity(room, style);
  const shown: Column[] = [];
  columns.forEach((column) => {
    const place = places?.[column.id];
    if ((place?.x !== undefined && place.z !== undefined) || shown.length < capacity) shown.push(column);
  });
  return shown;
}

/** Posto `index` (da esquerda para a direita), no mundo. */
export function stationSpot(room: RoomLayout, style: ProductionStationStyle, index: number, count: number): FloorSpot {
  const span = (count - 1) * STATION_SPACING[style];
  return localToWorld(room, -span / 2 + index * STATION_SPACING[style], fromBackZ(room, STATION_FROM_BACK[style]));
}

/** Vagas de espera (veículo de lado), em fileiras perto da porta; a vaga em frente à porta fica livre para passar. */
export function yardSpots(room: RoomLayout): FloorSpot[] {
  const columns = Math.max(1, Math.floor((room.width - SIDE_MARGIN * 2) / YARD_SPACING));
  const span = (columns - 1) * YARD_SPACING;
  const spots: FloorSpot[] = [];
  // Sala mais rasa: só as fileiras que cabem antes da porta.
  YARD_ROWS_FROM_BACK.filter((fromBack) => fromBack <= room.depth - 1.8).forEach((fromBack) => {
    for (let column = 0; column < columns; column++) {
      const x = -span / 2 + column * YARD_SPACING;
      if (Math.abs(x) < YARD_DOOR_LANE_M) continue;
      spots.push(localToWorld(room, x, fromBackZ(room, fromBack)));
    }
  });
  return spots;
}

/** Retângulo no sistema da sala (`halfAlong` ao longo da parede da porta), no mundo. */
export function roomAlignedRect(room: RoomLayout, center: FloorSpot, halfAlong: number, halfAcross: number): Obstacle {
  const isTurned = room.axis === "x";
  return { x: center.x, z: center.z, halfWidth: isTurned ? halfAcross : halfAlong, halfDepth: isTurned ? halfAlong : halfAcross };
}

/** Pegada do veículo parado de lado numa vaga de espera. */
export function yardSpotArea(room: RoomLayout, spot: FloorSpot): Obstacle {
  return roomAlignedRect(room, spot, 3, 1.25);
}

/** Fichas em espera numa sala de mesas: numa bancada perto da porta, em grade. */
export function documentSpots(room: RoomLayout): FloorSpot[] {
  const spots: FloorSpot[] = [];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 6; column++) {
      spots.push(localToWorld(room, -room.width / 2 + 1.4 + column * 0.6, fromBackZ(room, Math.min(8.6, room.depth - 3.4) + row * 0.5)));
    }
  }
  return spots;
}

/**
 * Fossos das valetas: um por posto das salas de Produção com posto do tipo valeta. O lugar sai da configuração da sala
 * (posto arrastado ou a posição padrão), então o piso já nasce furado, antes de os cartões do workspace chegarem.
 * O fosso corre no sentido do fundo da sala, como o veículo; posto girado de lado gira o fosso junto.
 */
export function servicePits(rooms: readonly RoomLayout[]): SiteRect[] {
  return rooms.flatMap((room) => {
    const config = room.config;
    if (room.kind !== "production" || config?.stationStyle !== "pit") return [];
    const stationIds = Object.entries(config.columnRoles ?? {})
      .filter(([, role]) => role === "station")
      .map(([columnId]) => ({ id: columnId }));
    const columnIds = shownStationColumns(room, "pit", stationIds, config.stationOverrides).map((column) => column.id);
    return columnIds.map((columnId, index) => {
      const chosen = config.stationOverrides?.[columnId];
      const center = chosen?.x !== undefined && chosen.z !== undefined ? localToWorld(room, chosen.x, chosen.z) : stationSpot(room, "pit", index, columnIds.length);
      const isTurned = Math.round((chosen?.rotation ?? 0) / 90) % 2 === 1;
      const isAlongX = (room.axis === "x") !== isTurned;
      const halfX = (isAlongX ? SERVICE_PIT.length : SERVICE_PIT.width) / 2;
      const halfZ = (isAlongX ? SERVICE_PIT.width : SERVICE_PIT.length) / 2;
      return { minX: center.x - halfX, maxX: center.x + halfX, minZ: center.z - halfZ, maxZ: center.z + halfZ };
    });
  });
}
