// Pacote da estação (spec 0148): o arquivo do "Copiar Órbita" / "Colar Órbita". Sem banco: o servidor e o editor usam
// as mesmas regras. Quadros e colunas do Workspace vão com uma referência do arquivo (`ref`), nunca com o id do banco.
import { z } from "zod";
import { ITEM_ROLES } from "../layout/decor-catalog";
import { MAX_ITEMS_PER_STATION } from "../layout/decor-placement";
import { roomNamesSchema, stationRoomsSchema, templateKeySchema, type RoomNames, type StationRoom, type StationRooms } from "./station-settings";

export const STATION_PACKAGE_FORMAT = "orbita-station-package";
export const STATION_PACKAGE_VERSION = 1;
export const MAX_PACKAGE_WORKSPACES = 12;
const MAX_PACKAGE_COLUMNS = 60;
const COORD_LIMIT = 500;

const refSchema = z.string().regex(/^[wc]\d{1,3}$/, "Referência inválida no arquivo");
const colorSchema = z.string().max(20).nullable().optional();

export const packageItemSchema = z.object({
  itemKey: z.string().min(1).max(80),
  x: z.number().min(-COORD_LIMIT).max(COORD_LIMIT),
  z: z.number().min(-COORD_LIMIT).max(COORD_LIMIT),
  quarterTurns: z.number().int().min(0).max(3),
  role: z.enum(ITEM_ROLES as [string, ...string[]]).nullable().optional(),
});
export type PackageItem = z.infer<typeof packageItemSchema>;

export const packageWorkspaceSchema = z.object({
  ref: refSchema,
  name: z.string().trim().min(1).max(120),
  color: colorSchema,
  columns: z.array(z.object({ ref: refSchema, name: z.string().trim().min(1).max(120), color: colorSchema })).max(MAX_PACKAGE_COLUMNS),
});
export type PackageWorkspace = z.infer<typeof packageWorkspaceSchema>;

export const stationPackageSchema = z.object({
  format: z.literal(STATION_PACKAGE_FORMAT),
  version: z.literal(STATION_PACKAGE_VERSION),
  exportedAt: z.string().max(40),
  /** Só para mostrar no resumo do colar ("copiado de Alpha Garage"). */
  sourceName: z.string().max(120).optional(),
  templateKey: templateKeySchema,
  roomNames: roomNamesSchema,
  /** Planta com `workspaceId` e ids de coluna trocados pelas referências do arquivo. */
  rooms: stationRoomsSchema.nullable(),
  items: z.array(packageItemSchema).max(MAX_ITEMS_PER_STATION),
  workspaces: z.array(packageWorkspaceSchema).max(MAX_PACKAGE_WORKSPACES),
});
export type StationPackage = z.infer<typeof stationPackageSchema>;

export interface SourceWorkspace {
  id: string;
  name: string;
  color: string | null;
  columns: readonly { id: string; name: string; color: string | null }[];
}

/** Troca ids de coluna por outros (ida: banco → referência; volta: referência → banco). Coluna sem par sai. */
function remapRoomColumns(room: StationRoom, mapColumn: (id: string) => string | undefined): StationRoom {
  const remapRecord = <Value>(record: Record<string, Value> | undefined) =>
    record ? Object.fromEntries(Object.entries(record).flatMap(([id, value]) => (mapColumn(id) ? [[mapColumn(id)!, value]] : []))) : undefined;
  const remapList = (list: readonly string[] | undefined) => (list ? list.flatMap((id) => (mapColumn(id) ? [mapColumn(id)!] : [])) : undefined);
  return {
    ...room,
    columnRoles: remapRecord(room.columnRoles),
    stationOverrides: remapRecord(room.stationOverrides),
    entryColumnIds: remapList(room.entryColumnIds),
    exitColumnIds: remapList(room.exitColumnIds),
  };
}

const withoutUndefined = <Value extends object>(value: Value): Value =>
  Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Value;

/**
 * Monta o pacote da estação de origem (RF-1, RF-2). Tira o que só vale na empresa de origem (número de WhatsApp, galpão
 * do NERP, pessoa de cada posto, ajustes de cartões) e devolve a lista do que saiu, para o resumo.
 */
export function buildStationPackage(input: {
  sourceName: string;
  templateKey: string;
  roomNames: RoomNames;
  rooms: StationRooms | null;
  items: readonly PackageItem[];
  workspaces: readonly SourceWorkspace[];
}): { stationPackage: StationPackage; dropped: string[] } {
  const dropped: string[] = [];
  const workspaceRef = new Map<string, string>();
  const columnRef = new Map<string, string>();
  const workspaces: PackageWorkspace[] = input.workspaces.map((workspace, workspaceIndex) => {
    workspaceRef.set(workspace.id, `w${workspaceIndex + 1}`);
    return {
      ref: `w${workspaceIndex + 1}`,
      name: workspace.name,
      color: workspace.color,
      columns: workspace.columns.map((column) => {
        const ref = `c${columnRef.size + 1}`;
        columnRef.set(column.id, ref);
        return { ref, name: column.name, color: column.color };
      }),
    };
  });
  const sanitize = (room: StationRoom): StationRoom => {
    const label = room.name ?? room.kind;
    if (room.trackingId) dropped.push(`${label}: número de WhatsApp`);
    if (room.nerpWarehouseId) dropped.push(`${label}: galpão do NERP`);
    if (room.columnUserIds && Object.keys(room.columnUserIds).length) dropped.push(`${label}: pessoas ligadas aos postos`);
    const { trackingId: _tracking, nerpWarehouseId: _warehouse, columnUserIds: _people, ...rest } = room;
    if (!rest.workspaceId) return rest;
    const ref = workspaceRef.get(rest.workspaceId);
    if (!ref) {
      dropped.push(`${label}: quadro do Workspace`);
      const { workspaceId: _workspace, ...withoutWorkspace } = rest;
      return remapRoomColumns(withoutWorkspace, () => undefined);
    }
    return withoutUndefined(remapRoomColumns({ ...rest, workspaceId: ref }, (id) => columnRef.get(id)));
  };
  const rooms = input.rooms
    ? withoutUndefined({ ...input.rooms, top: input.rooms.top.map(sanitize), bottom: input.rooms.bottom.map(sanitize), vehicleOverrides: undefined })
    : null;
  return {
    stationPackage: {
      format: STATION_PACKAGE_FORMAT,
      version: STATION_PACKAGE_VERSION,
      exportedAt: new Date().toISOString(),
      sourceName: input.sourceName.slice(0, 120),
      templateKey: input.templateKey,
      roomNames: input.roomNames,
      rooms,
      items: [...input.items],
      workspaces,
    },
    dropped,
  };
}

/** Referências de quadro e coluna usadas pelas salas e que não estão no arquivo (CA-3). */
export function missingPackageRefs(stationPackage: StationPackage): string[] {
  const workspaceRefs = new Set(stationPackage.workspaces.map((workspace) => workspace.ref));
  const columnRefs = new Set(stationPackage.workspaces.flatMap((workspace) => workspace.columns.map((column) => column.ref)));
  const rooms = stationPackage.rooms ? [...stationPackage.rooms.top, ...stationPackage.rooms.bottom] : [];
  return rooms.flatMap((room) => {
    const used = [
      ...Object.keys(room.columnRoles ?? {}),
      ...Object.keys(room.stationOverrides ?? {}),
      ...(room.entryColumnIds ?? []),
      ...(room.exitColumnIds ?? []),
    ].filter((ref) => !columnRefs.has(ref));
    const label = room.name ?? room.kind;
    return [...(room.workspaceId && !workspaceRefs.has(room.workspaceId) ? [`${label}: quadro ${room.workspaceId}`] : []), ...used.map((ref) => `${label}: coluna ${ref}`)];
  });
}

/** Planta do arquivo com as referências trocadas pelos ids da empresa de destino (RF-5). */
export function bindPackageRooms(rooms: StationRooms, workspaceIds: ReadonlyMap<string, string>, columnIds: ReadonlyMap<string, string>): StationRooms {
  const bind = (room: StationRoom): StationRoom => {
    if (!room.workspaceId) return room;
    return withoutUndefined(remapRoomColumns({ ...room, workspaceId: workspaceIds.get(room.workspaceId) }, (ref) => columnIds.get(ref)));
  };
  return { ...rooms, top: rooms.top.map(bind), bottom: rooms.bottom.map(bind) };
}

/** Resumo do arquivo para a confirmação do colar (RF-3). */
export function describePackage(stationPackage: StationPackage) {
  const rooms = stationPackage.rooms ? [...stationPackage.rooms.top, ...stationPackage.rooms.bottom] : [];
  return {
    sourceName: stationPackage.sourceName ?? null,
    exportedAt: stationPackage.exportedAt,
    roomCount: rooms.length,
    itemCount: stationPackage.items.length,
    hasSite: !!stationPackage.rooms?.site,
    workspaces: stationPackage.workspaces.map((workspace) => ({ name: workspace.name, columnCount: workspace.columns.length })),
  };
}
