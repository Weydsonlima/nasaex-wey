// Mover um cartão de coluna (ou de lugar na coluna): ordem entre os vizinhos, gatilho "cartão mudou de coluna" e
// registro de atividade. Usado pelo arraste do workspace (`action.reorder`) e pela estação 3D (`orbitaStation.moveCard`).
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { hasMovedColumnWorkflow, sendWorkspaceWorkflowEvent } from "@/inngest/utils";
import { logActivity } from "@/features/admin/lib/activity-logger";

export interface MoveActionInput {
  id: string;
  columnId: string;
  beforeId?: string | null;
  afterId?: string | null;
  organizationId: string;
  user: { id: string; name: string; email: string; image?: string | null };
  /** De onde veio o movimento, para o registro de atividade ("kanban", "orbita-station"). */
  dragSource: string;
}

export type MoveActionResult = { status: "ACTION_NOT_FOUND" } | { status: "COLUMN_NOT_FOUND" } | { status: "MOVED"; action: Prisma.ActionGetPayload<object> };

export async function moveAction(input: MoveActionInput): Promise<MoveActionResult> {
  const { id, columnId, beforeId, afterId } = input;
  const result = await prisma.$transaction(async (tx) => {
    const currentAction = await tx.action.findFirst({ where: { id, workspace: { organizationId: input.organizationId } } });
    if (!currentAction) return { status: "ACTION_NOT_FOUND" as const };
    const previousColumnId = currentAction.columnId;

    // Coluna destino tem que ser do mesmo workspace: sem isso, o id de uma coluna alheia arrasta o card pra fora da org.
    const targetColumn = await tx.workspaceColumn.findFirst({ where: { id: columnId, workspaceId: currentAction.workspaceId }, select: { id: true } });
    if (!targetColumn) return { status: "COLUMN_NOT_FOUND" as const };

    // Vizinhos só contam se forem do mesmo workspace — id de fora não pode servir de âncora nem devolver a ordem de um card alheio.
    const [before, after] = await Promise.all([
      beforeId ? tx.action.findFirst({ where: { id: beforeId, workspaceId: currentAction.workspaceId }, select: { order: true } }) : null,
      afterId ? tx.action.findFirst({ where: { id: afterId, workspaceId: currentAction.workspaceId }, select: { order: true } }) : null,
    ]);

    let newOrder: Prisma.Decimal;
    if (before && after) newOrder = Prisma.Decimal.add(before.order, after.order).div(2);
    else if (before) newOrder = Prisma.Decimal.add(before.order, 1000);
    else if (after) newOrder = Prisma.Decimal.sub(after.order, 1000);
    else newOrder = new Prisma.Decimal(1000);

    const action = await tx.action.update({ where: { id }, data: { columnId, order: newOrder } });
    return { status: "MOVED" as const, action, previousColumnId };
  });
  if (result.status !== "MOVED") return result;

  const isMovedColumn = result.previousColumnId !== columnId;
  if (isMovedColumn) {
    try {
      if (await hasMovedColumnWorkflow(result.action.workspaceId, columnId)) {
        await sendWorkspaceWorkflowEvent({ trigger: "WS_ACTION_MOVED_COLUMN", workspaceId: result.action.workspaceId, actionId: result.action.id, columnId });
      }
    } catch (error) {
      console.error("[workspace-workflow] failed to emit action.moved (reorder)", error);
    }
  }

  await logActivity({
    organizationId: input.organizationId,
    userId: input.user.id,
    userName: input.user.name,
    userEmail: input.user.email,
    userImage: input.user.image ?? null,
    appSlug: "workspace",
    subAppSlug: "workspace-actions",
    featureKey: isMovedColumn ? "workspace.action.moved" : "workspace.action.reordered",
    action: isMovedColumn ? "workspace.action.moved" : "workspace.action.reordered",
    actionLabel: isMovedColumn ? `Moveu a ação "${result.action.title}" entre colunas` : `Reordenou a ação "${result.action.title}" na coluna`,
    resource: result.action.title,
    resourceId: result.action.id,
    metadata: { fromColumnId: result.previousColumnId, toColumnId: columnId, dragSource: input.dragSource },
  });
  return { status: "MOVED", action: result.action };
}
