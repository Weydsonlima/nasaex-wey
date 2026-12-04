import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { checkFreePlan } from "@/features/orbita-station/layout/plan-check";
import { resolveLayout, roomAt, type StationLayout } from "@/features/orbita-station/layout/station-layout";
import { parseStationSettings, roomNamesSchema, stationRoomsSchema, templateKeySchema, type StationRooms } from "@/features/orbita-station/lib/station-settings";
import { defaultRoomPieces } from "@/features/orbita-station/layout/default-furniture";
import { isInsideRoom, pieceRows } from "@/features/orbita-station/server/furniture-items";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";

/** Número, workspace e pessoa ligados às salas precisam ser desta empresa: id de fora não é gravado (spec 0131, RNF-1). */
async function assertRoomLinksBelongTo(organizationId: string, rooms: StationRooms): Promise<boolean> {
  const all = [...rooms.top, ...rooms.bottom];
  const trackingIds = [...new Set(all.flatMap((room) => (room.trackingId ? [room.trackingId] : [])))];
  const workspaceIds = [...new Set(all.flatMap((room) => (room.workspaceId ? [room.workspaceId] : [])))];
  const userIds = [...new Set(all.flatMap((room) => Object.values(room.columnUserIds ?? {})))];
  const [trackingCount, workspaceCount, memberCount] = await Promise.all([
    trackingIds.length ? prisma.tracking.count({ where: { organizationId, id: { in: trackingIds } } }) : 0,
    workspaceIds.length ? prisma.workspace.count({ where: { organizationId, id: { in: workspaceIds } } }) : 0,
    userIds.length ? prisma.member.count({ where: { organizationId, userId: { in: userIds } } }) : 0,
  ]);
  return trackingCount === trackingIds.length && workspaceCount === workspaceIds.length && memberCount === userIds.length;
}

/** Ajustes de tipo e cor de cartões que não estão mais abertos num workspace ligado saem ao gravar (D-8). */
async function pruneVehicleOverrides(organizationId: string, rooms: StationRooms): Promise<StationRooms> {
  const cardIds = Object.keys(rooms.vehicleOverrides ?? {});
  if (!cardIds.length) return rooms;
  const workspaceIds = [...rooms.top, ...rooms.bottom].flatMap((room) => (room.workspaceId ? [room.workspaceId] : []));
  const openCards = await prisma.action.findMany({
    where: { id: { in: cardIds }, workspaceId: { in: workspaceIds }, workspace: { organizationId }, isArchived: false, columnId: { not: null } },
    select: { id: true },
  });
  const openIds = new Set(openCards.map((card) => card.id));
  return { ...rooms, vehicleOverrides: Object.fromEntries(Object.entries(rooms.vehicleOverrides ?? {}).filter(([cardId]) => openIds.has(cardId))) };
}

/**
 * Itens de decoração que estavam dentro de uma sala que mudou de lugar vão junto com ela (spec 0131, D-7). Item fora de
 * qualquer sala (no corredor, no pátio) fica onde estava. Sala que sumiu ou mudou de chave: o item fica no lugar e, se
 * cair fora do piso, entra no aviso de itens fora da estação (RF-10).
 */
function decorShifts(before: StationLayout, after: StationLayout, items: readonly { id: string; x: number; z: number }[]) {
  return items.flatMap((item) => {
    const room = roomAt(before, item.x, item.z);
    const moved = room ? after.rooms.find((candidate) => candidate.key === room.key && candidate.kind === room.kind) : undefined;
    if (!room || !moved || (moved.cx === room.cx && moved.cz === room.cz)) return [];
    return [{ id: item.id, x: item.x + moved.cx - room.cx, z: item.z + moved.cz - room.cz }];
  });
}

/**
 * Troca o modelo e os nomes das salas da estação da empresa (spec 0119, RF-2). Exige "Editar" no app
 * `orbita-station` — conferido pelo `appRouterPermission` do router. Grava só se a versão lida ainda for a atual (CB-2).
 */
export const updateStation = base
  .use(requiredAuthMiddleware)
  .route({ method: "PATCH", path: "/orbita-station", summary: "Atualiza o modelo e os nomes das salas da estação 3D" })
  .input(
    z.object({
      templateKey: templateKeySchema,
      roomNames: roomNamesSchema,
      /** Fileiras do editor de salas (spec 0131). `null` volta a estação ao modelo. */
      rooms: stationRoomsSchema.nullable().optional(),
      version: z.number().int().min(0),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa para editar a estação." });

    if (input.rooms && !(await assertRoomLinksBelongTo(organizationId, input.rooms))) {
      throw errors.BAD_REQUEST({ message: "Um número, workspace ou pessoa escolhido não pertence a esta empresa." });
    }
    const rooms = input.rooms ? await pruneVehicleOverrides(organizationId, input.rooms) : input.rooms;
    const after = resolveLayout(input.templateKey, input.roomNames, rooms ?? null);
    const planProblem = checkFreePlan(after)[0];
    if (planProblem) throw errors.BAD_REQUEST({ message: planProblem.message });

    const current = await prisma.orbitaStation.findUnique({
      where: { organizationId },
      select: { id: true, templateKey: true, roomNames: true, rooms: true, version: true, furnitureAsItems: true },
    });
    if (!current) throw errors.NOT_FOUND({ message: "A estação desta empresa ainda não foi criada." });
    const before = parseStationSettings(current);
    const beforeLayout = resolveLayout(before.templateKey, before.roomNames, before.rooms);
    const items = await prisma.orbitaStationItem.findMany({ where: { stationId: current.id }, select: { id: true, x: true, z: true } });
    const shifts = decorShifts(beforeLayout, after, items);
    // Sala nova (ou que trocou de tipo) e vazia nasce com os móveis padrão do tipo dela (spec 0131, RF-56).
    const shiftById = new Map(shifts.map((shift) => [shift.id, shift]));
    const itemsAfter = items.map((item) => shiftById.get(item.id) ?? item);
    const newRoomPieces = current.furnitureAsItems
      ? after.rooms
          .filter((room) => !beforeLayout.rooms.some((old) => old.key === room.key && old.kind === room.kind))
          .filter((room) => !itemsAfter.some((item) => isInsideRoom(room, item)))
          .flatMap((room) => defaultRoomPieces(room))
      : [];

    const count = await prisma.$transaction(async (tx) => {
      const { count: updated } = await tx.orbitaStation.updateMany({
        where: { organizationId, version: input.version },
        data: {
          templateKey: input.templateKey,
          roomNames: input.roomNames,
          ...(rooms !== undefined ? { rooms: rooms ?? Prisma.DbNull } : {}),
          version: { increment: 1 },
        },
      });
      if (updated === 0) return 0;
      for (const shift of shifts) {
        await tx.orbitaStationItem.updateMany({ where: { id: shift.id, stationId: current.id }, data: { x: shift.x, z: shift.z, version: { increment: 1 } } });
      }
      if (newRoomPieces.length) await tx.orbitaStationItem.createMany({ data: pieceRows(newRoomPieces, { organizationId, stationId: current.id, userId: context.user.id }) });
      return updated;
    });
    const station = await prisma.orbitaStation.findUnique({ where: { organizationId } });
    if (!station) throw errors.NOT_FOUND({ message: "A estação desta empresa ainda não foi criada." });
    if (count === 0) {
      throw new ORPCError("CONFLICT", {
        message: "Outra pessoa alterou a estação antes de você. Veja a versão nova e tente de novo.",
        data: { station: parseStationSettings(station) },
      });
    }
    return { station: parseStationSettings(station) };
  });
