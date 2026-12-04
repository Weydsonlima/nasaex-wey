// Copiar e colar a estação entre empresas (spec 0148), sem oRPC: as rotas chamam isto e o teste também.
// Tudo é lido ou gravado na empresa passada, que a rota tira da sessão de quem chama (RNF-3).
import { randomUUID } from "node:crypto";
import { ORPCError } from "@orpc/server";
import { findDecorItem } from "@/features/orbita-station/layout/decor-catalog";
import { checkFreePlan } from "@/features/orbita-station/layout/plan-check";
import { resolveLayout } from "@/features/orbita-station/layout/station-layout";
import {
  bindPackageRooms,
  buildStationPackage,
  describePackage,
  missingPackageRefs,
  type PackageWorkspace,
  type StationPackage,
} from "@/features/orbita-station/lib/station-package";
import { parseStationSettings, stationRoomsSchema, type StationRooms } from "@/features/orbita-station/lib/station-settings";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";

/** Quadros do Workspace ligados às salas de Produção, só da empresa, com as colunas na ordem do quadro. */
async function loadLinkedWorkspaces(organizationId: string, rooms: StationRooms | null) {
  const ids = [...new Set((rooms ? [...rooms.top, ...rooms.bottom] : []).flatMap((room) => (room.workspaceId ? [room.workspaceId] : [])))];
  if (!ids.length) return [];
  return prisma.workspace.findMany({
    where: { organizationId, id: { in: ids } },
    select: { id: true, name: true, color: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true, color: true } } },
  });
}

/** "Copiar Órbita" (RF-1, RF-2): o pacote da estação da empresa, sem ids de empresa nem de pessoa. */
export async function exportStationPackage(organizationId: string) {
  const [station, organization] = await Promise.all([
    prisma.orbitaStation.findUnique({ where: { organizationId }, select: { id: true, templateKey: true, roomNames: true, rooms: true, version: true } }),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
  ]);
  if (!station) throw new ORPCError("NOT_FOUND", { message: "Esta empresa ainda não tem estação para copiar." });
  const settings = parseStationSettings(station);
  const [items, workspaces] = await Promise.all([
    prisma.orbitaStationItem.findMany({
      where: { stationId: station.id, organizationId },
      orderBy: { createdAt: "asc" },
      select: { itemKey: true, x: true, z: true, quarterTurns: true, role: true },
    }),
    loadLinkedWorkspaces(organizationId, settings.rooms),
  ]);
  const { stationPackage, dropped } = buildStationPackage({
    sourceName: organization?.name ?? "",
    templateKey: settings.templateKey,
    roomNames: settings.roomNames,
    rooms: settings.rooms,
    items: items.map((item) => ({ itemKey: item.itemKey, x: item.x, z: item.z, quarterTurns: item.quarterTurns, role: item.role })),
    workspaces,
  });
  return { stationPackage, dropped };
}

/** Quadro de destino: o ativo com o mesmo nome (ganha só as colunas que faltam, RF-5/CA-5) ou um novo. */
async function bindWorkspace(tx: Prisma.TransactionClient, organizationId: string, userId: string, workspace: PackageWorkspace) {
  const existing = await tx.workspace.findFirst({
    where: { organizationId, name: workspace.name, isArchived: false },
    orderBy: { createdAt: "asc" },
    select: { id: true, columns: { select: { id: true, name: true, order: true } } },
  });
  const target =
    existing ??
    (await tx.workspace.create({
      data: {
        name: workspace.name,
        color: workspace.color ?? undefined,
        organizationId,
        createdBy: userId,
        members: { create: { userId, role: "OWNER" } },
      },
      select: { id: true, columns: { select: { id: true, name: true, order: true } } },
    }));
  const byName = new Map(target.columns.map((column) => [column.name.trim().toLowerCase(), column.id]));
  let nextOrder = Math.max(0, ...target.columns.map((column) => Number(column.order))) + 1;
  const columnIds = new Map<string, string>();
  for (const column of workspace.columns) {
    let id = byName.get(column.name.trim().toLowerCase());
    if (!id) {
      const created = await tx.workspaceColumn.create({
        data: { name: column.name, color: column.color ?? undefined, order: nextOrder++, workspaceId: target.id },
        select: { id: true },
      });
      id = created.id;
      byName.set(column.name.trim().toLowerCase(), id);
    }
    columnIds.set(column.ref, id);
  }
  return { id: target.id, columnIds, isNew: !existing };
}

/**
 * "Colar Órbita" (RF-3 a RF-7): troca a planta e os móveis da estação da empresa pelos do pacote, recriando os quadros
 * do Workspace. Tudo numa transação: ou fica igual ao arquivo, ou nada muda. `version` = a versão lida (CB-2); `null`
 * cola sem conferir.
 */
export async function importStationPackage(organizationId: string, userId: string, stationPackage: StationPackage, version: number | null) {
  // Tudo o que dá para conferir sem gravar vem antes da transação (RNF-2, CA-3, CA-4).
  const missing = missingPackageRefs(stationPackage);
  if (missing.length) throw new ORPCError("BAD_REQUEST", { message: `O arquivo está incompleto: ${missing.slice(0, 3).join("; ")}.` });
  const unknownItem = stationPackage.items.find((item) => !findDecorItem(item.itemKey));
  if (unknownItem) throw new ORPCError("BAD_REQUEST", { message: `Móvel desconhecido no arquivo: ${unknownItem.itemKey}.` });
  const planProblem = checkFreePlan(resolveLayout(stationPackage.templateKey, stationPackage.roomNames, stationPackage.rooms))[0];
  if (planProblem) throw new ORPCError("BAD_REQUEST", { message: planProblem.message });

  const result = await prisma.$transaction(
    async (tx) => {
      let station = await tx.orbitaStation.findUnique({ where: { organizationId }, select: { id: true, version: true } });
      if (station && version !== null && station.version !== version) return { conflict: true as const };
      if (!station) station = await tx.orbitaStation.create({ data: { organizationId }, select: { id: true, version: true } });

      const workspaceIds = new Map<string, string>();
      const columnIds = new Map<string, string>();
      const createdWorkspaces: string[] = [];
      for (const workspace of stationPackage.workspaces) {
        const bound = await bindWorkspace(tx, organizationId, userId, workspace);
        workspaceIds.set(workspace.ref, bound.id);
        bound.columnIds.forEach((id, ref) => columnIds.set(ref, id));
        if (bound.isNew) createdWorkspaces.push(workspace.name);
      }
      const rooms = stationPackage.rooms ? stationRoomsSchema.parse(bindPackageRooms(stationPackage.rooms, workspaceIds, columnIds)) : null;

      await tx.orbitaStation.update({
        where: { id: station.id },
        data: {
          templateKey: stationPackage.templateKey,
          roomNames: stationPackage.roomNames,
          rooms: rooms ?? Prisma.DbNull,
          furnitureAsItems: true,
          version: { increment: 1 },
        },
      });
      await tx.orbitaStationItem.deleteMany({ where: { stationId: station.id, organizationId } });
      if (stationPackage.items.length) {
        await tx.orbitaStationItem.createMany({
          data: stationPackage.items.map((item) => ({
            organizationId,
            stationId: station.id,
            itemKey: item.itemKey,
            requestKey: randomUUID(),
            x: item.x,
            z: item.z,
            quarterTurns: item.quarterTurns,
            role: item.role ?? null,
            createdById: userId,
            updatedById: userId,
          })),
        });
      }
      return { conflict: false as const, createdWorkspaces };
    },
    { timeout: 20_000 },
  );
  if (result.conflict) {
    throw new ORPCError("CONFLICT", { message: "Outra pessoa alterou a estação enquanto você colava. Abra o colar de novo." });
  }
  const station = await prisma.orbitaStation.findUniqueOrThrow({ where: { organizationId } });
  return { station: parseStationSettings(station), summary: describePackage(stationPackage), createdWorkspaces: result.createdWorkspaces };
}
