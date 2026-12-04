import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { moveAction } from "@/features/actions/server/lib/move-action";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { parseStationSettings } from "@/features/orbita-station/lib/station-settings";
import prisma from "@/lib/prisma";

/**
 * "Ir para setor" e "Mover de status" do veículo da estação (spec 0131, RF-44). Mexe no workspace de verdade: só membro
 * do workspace do cartão (RNF-8). Com `roomKey`, o cartão vai para a primeira coluna de espera da sala (sem espera, para
 * a primeira de posto); com `columnId`, para essa coluna. Entra no fim da coluna, com a mesma regra do arraste (D-10).
 */
export const moveCard = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/move-card", summary: "Move o cartão de um veículo para outro setor ou coluna" })
  .input(
    z
      .object({
        cardId: z.string().min(1).max(64),
        roomKey: z.string().regex(/^(top|bottom)-\d{1,2}$/).optional(),
        columnId: z.string().min(1).max(64).optional(),
      })
      .refine((input) => !!input.roomKey !== !!input.columnId, "Escolha um setor ou uma coluna."),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa para entrar na estação." });
    const userId = context.user.id;
    // Fica fora da conferência "Editar" do router da estação: quem decide é ser membro do workspace (RNF-8). Ver a
    // estação continua exigido.
    if (!(await hasAppPermission(organizationId, userId, "orbita-station", "canView"))) {
      throw errors.FORBIDDEN({ message: "Seu papel não tem acesso à estação." });
    }

    const card = await prisma.action.findFirst({
      where: { id: input.cardId, isArchived: false, workspace: { organizationId, members: { some: { userId } } } },
      select: { id: true, columnId: true, workspaceId: true, workspace: { select: { columns: { orderBy: { order: "asc" }, select: { id: true } } } } },
    });
    if (!card) throw errors.NOT_FOUND({ message: "Veículo não encontrado, ou você não participa do workspace dele." });

    let columnId = input.columnId;
    if (input.roomKey) {
      const stored = await prisma.orbitaStation.findUnique({ where: { organizationId }, select: { templateKey: true, roomNames: true, rooms: true, version: true } });
      const rooms = stored ? parseStationSettings(stored).rooms : null;
      const [side, indexText] = input.roomKey.split("-") as ["top" | "bottom", string];
      const room = rooms?.[side][Number(indexText)];
      if (!room || room.kind !== "production" || room.workspaceId !== card.workspaceId) {
        throw errors.BAD_REQUEST({ message: "Esse setor não mostra o workspace deste veículo." });
      }
      const roles = room.columnRoles ?? {};
      const columnIds = card.workspace.columns.map((column) => column.id);
      columnId = columnIds.find((id) => roles[id] === "waiting") ?? columnIds.find((id) => roles[id] === "station");
      if (!columnId) throw errors.BAD_REQUEST({ message: "Esse setor ainda não tem colunas do workspace." });
    }
    // Já está lá: nada a fazer (dois cliques seguidos não mexem duas vezes, CB-15).
    if (!columnId || columnId === card.columnId) return { moved: false, columnId: card.columnId };

    const last = await prisma.action.findFirst({ where: { columnId, workspaceId: card.workspaceId, isArchived: false }, orderBy: { order: "desc" }, select: { id: true } });
    const result = await moveAction({
      id: card.id,
      columnId,
      beforeId: last?.id ?? null,
      afterId: null,
      organizationId,
      user: { id: userId, name: context.user.name, email: context.user.email, image: (context.user as { image?: string | null }).image },
      dragSource: "orbita-station",
    });
    if (result.status === "COLUMN_NOT_FOUND") throw errors.BAD_REQUEST({ message: "Essa coluna não é do workspace deste veículo." });
    if (result.status === "ACTION_NOT_FOUND") throw errors.NOT_FOUND({ message: "Veículo não encontrado." });
    return { moved: true, columnId };
  });
