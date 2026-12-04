import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { getUserPermissionsForApps } from "@/features/permissions/server/app-permission";
import prisma from "@/lib/prisma";

const WORKSPACES_READ = 50;

/**
 * O que o editor de salas oferece (spec 0131): números de WhatsApp para as salas de chat, workspaces e colunas para as
 * salas de Produção e as pessoas da empresa para os elevadores. Só para quem pode editar a estação (RNF-1, CA-6).
 */
export const getEditorOptions = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/orbita-station/editor-options", summary: "Números, workspaces e pessoas para o editor de salas" })
  .handler(async ({ context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa para editar a estação." });
    const permissions = await getUserPermissionsForApps(organizationId, context.user.id, ["orbita-station"]);
    if (!permissions?.["orbita-station"]?.canEdit) throw errors.FORBIDDEN({ message: "Só quem pode editar a estação monta as salas." });

    const [instances, workspaces, members] = await Promise.all([
      prisma.whatsAppInstance.findMany({
        where: { organizationId, isActive: true },
        select: { phoneNumber: true, instanceName: true, tracking: { select: { id: true, name: true } } },
      }),
      prisma.workspace.findMany({
        where: { organizationId, isArchived: false },
        orderBy: { order: "asc" },
        take: WORKSPACES_READ,
        select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
      }),
      prisma.member.findMany({ where: { organizationId }, select: { user: { select: { id: true, name: true } } } }),
    ]);
    return {
      numbers: instances.map((instance) => ({
        trackingId: instance.tracking.id,
        label: `${instance.tracking.name} · ${instance.phoneNumber ?? instance.instanceName}`,
        trackingName: instance.tracking.name,
      })),
      workspaces,
      people: members.map((member) => member.user).sort((first, second) => first.name.localeCompare(second.name, "pt-BR")),
    };
  });
