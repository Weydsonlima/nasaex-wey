import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { avatarLookSchema } from "@/features/orbita-station/lib/avatar-look";
import { ITEM_ROLES, ROLES_WITH_PERSON, itemAcceptsRole, type ItemRole } from "@/features/orbita-station/layout/decor-catalog";
import { MAX_ITEMS_PER_STATION, PLACEMENT_PROBLEM_TEXT, createPlacementContext, decorObstacle, validatePlacement, type PlacedDecor } from "@/features/orbita-station/layout/decor-placement";
import { defaultRoomPieces } from "@/features/orbita-station/layout/default-furniture";
import { ensureFurnitureItems, pieceRows } from "@/features/orbita-station/server/furniture-items";
import { ROOM_APP_KEYS, ROOM_KINDS } from "@/features/orbita-station/layout/room-kinds";
import { resolveLayout } from "@/features/orbita-station/layout/station-layout";
import { parseStationSettings } from "@/features/orbita-station/lib/station-settings";
import { getUserPermissionsForApps } from "@/features/permissions/server/app-permission";
import prisma from "@/lib/prisma";

// Decoração da estação (spec 0118). Por enquanto todo item é grátis. Os nomes caem em "Ver" (list) e "Editar"
// (place, move, pickUp) na dedução da matriz — de propósito: "add"/"delete" pediriam Criar/Excluir (D-6).

const coordinate = z.number().finite().min(-200).max(200);
const placementInput = { x: coordinate, z: coordinate, quarterTurns: z.number().int().min(0).max(3) };
const itemSelect = {
  id: true,
  itemKey: true,
  x: true,
  z: true,
  quarterTurns: true,
  version: true,
  updatedAt: true,
  role: true,
  roleUserId: true,
  roleUser: { select: { name: true, orbitaAvatar: true } },
} as const;
const ITEMS_READ_LIMIT = MAX_ITEMS_PER_STATION + 50;

type ItemRow = { id: string; itemKey: string; x: number; z: number; quarterTurns: number; version: number; updatedAt: Date; role: string | null; roleUserId: string | null; roleUser: { name: string; orbitaAvatar: unknown } | null };

/** Item como a tela usa: a função tipada e só o primeiro nome de quem está ligado a ela (spec 0131, RNF-12). */
function toItem(row: ItemRow) {
  const { roleUser, role, ...rest } = row;
  return {
    ...rest,
    role: ITEM_ROLES.includes(role as ItemRole) ? (role as ItemRole) : null,
    roleUserName: roleUser?.name.trim().split(/\s+/)[0] ?? null,
    // Operador e estoquista do galpão aparecem com o avatar deles (spec 0134); sem avatar salvo, o motor usa o padrão.
    roleUserLook: avatarLookSchema.safeParse(roleUser?.orbitaAvatar).data ?? null,
  };
}

function requireOrganization(organizationId: string | null | undefined) {
  if (!organizationId) throw new ORPCError("FORBIDDEN", { message: "Escolha uma empresa para decorar a estação." });
  return organizationId;
}

/** Estação, itens colocados e as salas abertas para quem grava: tudo que a regra de posição precisa. */
async function loadPlacementState(organizationId: string, userId: string) {
  const [station, permissions] = await Promise.all([
    prisma.orbitaStation.findUnique({ where: { organizationId }, select: { id: true, templateKey: true, roomNames: true, rooms: true, version: true, furnitureAsItems: true } }),
    getUserPermissionsForApps(organizationId, userId, ROOM_APP_KEYS),
  ]);
  if (!station) throw new ORPCError("NOT_FOUND", { message: "A estação desta empresa ainda não foi criada." });
  const items = await prisma.orbitaStationItem.findMany({ where: { stationId: station.id }, select: itemSelect, take: ITEMS_READ_LIMIT });
  const settings = parseStationSettings(station);
  const layout = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms);
  const isRoomOpen = (room: { kind: keyof typeof ROOM_KINDS }) => {
    const accessApp = ROOM_KINDS[room.kind].accessApp;
    return accessApp === null || permissions?.[accessApp]?.canView === true;
  };
  const placementContext = (placed: readonly PlacedDecor[]) => createPlacementContext(layout, placed, isRoomOpen, station.furnitureAsItems);
  return { station, items, layout, isRoomOpen, placementContext };
}

function rejectPlacement(problem: keyof typeof PLACEMENT_PROBLEM_TEXT): never {
  throw new ORPCError("BAD_REQUEST", { message: PLACEMENT_PROBLEM_TEXT[problem], data: { problem } });
}

/** Itens da estação da empresa ativa. */
export const listItems = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/orbita-station/items", summary: "Itens de decoração da estação 3D" })
  .handler(async ({ context }) => {
    const organizationId = requireOrganization(context.session.activeOrganizationId);
    await ensureFurnitureItems(organizationId, context.user.id);
    const station = await prisma.orbitaStation.findUnique({ where: { organizationId }, select: { id: true } });
    if (!station) return { items: [] };
    const rows = await prisma.orbitaStationItem.findMany({ where: { stationId: station.id }, select: itemSelect, orderBy: { createdAt: "asc" }, take: ITEMS_READ_LIMIT });
    return { items: rows.map(toItem) };
  });

/** Coloca um item novo (RF-2). A mesma `requestKey` devolve o mesmo item, sem duplicar (RF-4). */
export const placeItem = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/items", summary: "Coloca um item de decoração na estação 3D" })
  .input(z.object({ requestKey: z.string().uuid(), itemKey: z.string().min(1).max(80), ...placementInput }))
  .handler(async ({ input, context }) => {
    const organizationId = requireOrganization(context.session.activeOrganizationId);
    const existing = await prisma.orbitaStationItem.findUnique({
      where: { organizationId_requestKey: { organizationId, requestKey: input.requestKey } },
      select: itemSelect,
    });
    if (existing) {
      if (existing.itemKey !== input.itemKey) throw new ORPCError("CONFLICT", { message: "Pedido repetido com outro item.", data: { problem: "REQUEST_KEY_REUSED" } });
      return { item: toItem(existing) };
    }

    const { station, items, placementContext } = await loadPlacementState(organizationId, context.user.id);
    if (items.length >= MAX_ITEMS_PER_STATION) {
      throw new ORPCError("BAD_REQUEST", {
        message: `A estação já tem ${MAX_ITEMS_PER_STATION} itens. Tire algum para colocar outro.`,
        data: { problem: "LIMIT_REACHED" },
      });
    }
    const result = validatePlacement(placementContext(items), input);
    if (!result.ok) rejectPlacement(result.problem);

    try {
      const item = await prisma.orbitaStationItem.create({
        data: {
          organizationId,
          stationId: station.id,
          itemKey: input.itemKey,
          requestKey: input.requestKey,
          x: input.x,
          z: input.z,
          quarterTurns: input.quarterTurns,
          createdById: context.user.id,
          updatedById: context.user.id,
        },
        select: itemSelect,
      });
      return { item: toItem(item) };
    } catch (error) {
      // Dois envios da mesma chave ao mesmo tempo (CB-1): o segundo devolve o que o primeiro criou.
      if ((error as { code?: string } | null)?.code !== "P2002") throw error;
      const item = await prisma.orbitaStationItem.findUniqueOrThrow({
        where: { organizationId_requestKey: { organizationId, requestKey: input.requestKey } },
        select: itemSelect,
      });
      return { item: toItem(item) };
    }
  });

/** Move ou gira um item. Grava só com a versão lida; se alguém mexeu antes, `CONFLICT` com o item atual (D-2). */
export const moveItem = base
  .use(requiredAuthMiddleware)
  .route({ method: "PATCH", path: "/orbita-station/items/{id}", summary: "Move um item de decoração da estação 3D" })
  .input(z.object({ id: z.string().min(1), version: z.number().int().min(0), ...placementInput }))
  .handler(async ({ input, context }) => {
    const organizationId = requireOrganization(context.session.activeOrganizationId);
    const { items, placementContext } = await loadPlacementState(organizationId, context.user.id);
    const current = items.find((item) => item.id === input.id);
    if (!current) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    const result = validatePlacement(placementContext(items), {
      itemKey: current.itemKey,
      x: input.x,
      z: input.z,
      quarterTurns: input.quarterTurns,
      ignoreId: current.id,
    });
    if (!result.ok) rejectPlacement(result.problem);

    const { count } = await prisma.orbitaStationItem.updateMany({
      where: { id: input.id, organizationId, version: input.version },
      data: { x: input.x, z: input.z, quarterTurns: input.quarterTurns, updatedById: context.user.id, version: { increment: 1 } },
    });
    const row = await prisma.orbitaStationItem.findFirst({ where: { id: input.id, organizationId }, select: itemSelect });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    const item = toItem(row);
    if (count === 0) throw new ORPCError("CONFLICT", { message: "Outra pessoa mexeu neste item antes de você.", data: { item } });
    return { item };
  });

/** Tira o item da estação. Grátis, então ele é apagado (RF-8). */
export const pickUpItem = base
  .use(requiredAuthMiddleware)
  .route({ method: "DELETE", path: "/orbita-station/items/{id}", summary: "Tira um item de decoração da estação 3D" })
  .input(z.object({ id: z.string().min(1), version: z.number().int().min(0) }))
  .handler(async ({ input, context }) => {
    const organizationId = requireOrganization(context.session.activeOrganizationId);
    const { count } = await prisma.orbitaStationItem.deleteMany({ where: { id: input.id, organizationId, version: input.version } });
    if (count > 0) return { id: input.id };
    const row = await prisma.orbitaStationItem.findFirst({ where: { id: input.id, organizationId }, select: itemSelect });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    throw new ORPCError("CONFLICT", { message: "Outra pessoa mexeu neste item antes de você.", data: { item: toItem(row) } });
  });

/**
 * Função do móvel (spec 0131, RF-57): cadeira de atendente, de espera, lugar de fila ou mesa de trabalho. A pessoa de
 * "Quem senta aqui" / "De quem é" precisa ser membro da empresa (RNF-11). Mesma conferência de versão do mover.
 */
export const setItemRole = base
  .use(requiredAuthMiddleware)
  .route({ method: "PATCH", path: "/orbita-station/items/{id}/role", summary: "Muda a função de um móvel da estação 3D" })
  .input(
    z.object({
      id: z.string().min(1),
      version: z.number().int().min(0),
      role: z.enum(ITEM_ROLES as [ItemRole, ...ItemRole[]]).nullable(),
      roleUserId: z.string().min(1).max(64).nullable(),
    }),
  )
  .handler(async ({ input, context }) => {
    const organizationId = requireOrganization(context.session.activeOrganizationId);
    const current = await prisma.orbitaStationItem.findFirst({ where: { id: input.id, organizationId }, select: { itemKey: true } });
    if (!current) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    if (!itemAcceptsRole(current.itemKey, input.role)) throw new ORPCError("BAD_REQUEST", { message: "Este móvel não aceita essa função." });
    const roleUserId = input.role && ROLES_WITH_PERSON.includes(input.role) ? input.roleUserId : null;
    if (roleUserId) {
      const member = await prisma.member.findFirst({ where: { organizationId, userId: roleUserId }, select: { id: true } });
      if (!member) throw new ORPCError("BAD_REQUEST", { message: "Essa pessoa não é desta empresa." });
    }

    const { count } = await prisma.orbitaStationItem.updateMany({
      where: { id: input.id, organizationId, version: input.version },
      data: { role: input.role, roleUserId, updatedById: context.user.id, version: { increment: 1 } },
    });
    const row = await prisma.orbitaStationItem.findFirst({ where: { id: input.id, organizationId }, select: itemSelect });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    const item = toItem(row);
    if (count === 0) throw new ORPCError("CONFLICT", { message: "Outra pessoa mexeu neste item antes de você.", data: { item } });
    return { item };
  });

/**
 * "Pôr os móveis padrão" de uma sala (spec 0131, RF-56): os mesmos móveis que a sala nasce tendo. Móvel que cairia em
 * cima de outro item fica de fora; o resto entra. Conta para o limite de itens da estação.
 */
export const placeRoomDefaults = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/items/room-defaults", summary: "Põe os móveis padrão numa sala da estação 3D" })
  .input(z.object({ roomKey: z.string().regex(/^(top|bottom)-\d{1,2}$/) }))
  .handler(async ({ input, context }) => {
    const organizationId = requireOrganization(context.session.activeOrganizationId);
    const { station, items, layout } = await loadPlacementState(organizationId, context.user.id);
    const room = layout.rooms.find((candidate) => candidate.key === input.roomKey);
    if (!room) throw new ORPCError("NOT_FOUND", { message: "Sala não encontrada. Salve a estação antes." });
    const taken = items.map((item) => decorObstacle(item)).filter((obstacle) => obstacle !== null);
    const pieces = defaultRoomPieces(room).filter((piece) => {
      const obstacle = decorObstacle({ id: "", itemKey: piece.itemKey, x: piece.x, z: piece.z, quarterTurns: piece.quarterTurns });
      if (!obstacle) return true;
      return !taken.some((other) => Math.abs(other.x - obstacle.x) < other.halfWidth + obstacle.halfWidth && Math.abs(other.z - obstacle.z) < other.halfDepth + obstacle.halfDepth);
    });
    if (items.length + pieces.length > MAX_ITEMS_PER_STATION) {
      throw new ORPCError("BAD_REQUEST", { message: `A estação chegaria a mais de ${MAX_ITEMS_PER_STATION} itens. Tire alguns antes.`, data: { problem: "LIMIT_REACHED" } });
    }
    const rows = pieceRows(pieces, { organizationId, stationId: station.id, userId: context.user.id });
    if (rows.length) await prisma.orbitaStationItem.createMany({ data: rows });
    return { placed: rows.length, skipped: defaultRoomPieces(room).length - rows.length };
  });
