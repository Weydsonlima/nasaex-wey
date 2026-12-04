import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";
import { moveAction } from "../lib/move-action";

export const reorderAction = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string(),
      columnId: z.string(),
      beforeId: z.string().optional().nullable(),
      afterId: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ input, errors, context }) => {
    const result = await moveAction({
      ...input,
      organizationId: context.org.id,
      user: { id: context.user.id, name: context.user.name, email: context.user.email, image: (context.user as { image?: string | null }).image },
      dragSource: "kanban",
    });
    if (result.status === "ACTION_NOT_FOUND") throw errors.NOT_FOUND({ message: "Ação não encontrada" });
    if (result.status === "COLUMN_NOT_FOUND") throw errors.NOT_FOUND({ message: "Coluna não encontrada" });
    return { action: result.action };
  });
