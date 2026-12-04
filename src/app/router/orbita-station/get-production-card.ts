import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { getUserPermissionsForApps } from "@/features/permissions/server/app-permission";
import prisma from "@/lib/prisma";
import { answerText, blockIdsByField, checklistBlocks, parseAnswers, splitCardTitle, type ChecklistField } from "./checklist";

/** Campos que já viram seções do painel; os demais aparecem em "Outras respostas". */
const SECTION_FIELDS: readonly ChecklistField[] = ["vehicle", "client", "plate", "color", "km", "orderNumber", "date", "todo", "why", "suggestion", "phone", "howFound", "photos"];

/**
 * Detalhes de um veículo da sala de Produção (spec 0131): carro, O.S. do checklist, cliente e atalho para o chat.
 * Lido só ao clicar no carro. Só para membros do workspace do cartão; o chat e o telefone, só com acesso ao chat
 * do funil do lead (é dado pessoal).
 */
export const getProductionCard = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/orbita-station/production-card", summary: "Detalhes de um veículo da sala de Produção" })
  .input(z.object({ cardId: z.string().min(1).max(64) }))
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa para entrar na estação." });
    const userId = context.user.id;

    const card = await prisma.action.findFirst({
      where: { id: input.cardId, workspace: { organizationId, members: { some: { userId } } } },
      select: {
        id: true,
        title: true,
        workspaceId: true,
        createdAt: true,
        column: { select: { name: true } },
        lead: {
          select: {
            id: true,
            name: true,
            trackingId: true,
            conversation: { select: { id: true } },
            tracking: { select: { participants: { where: { userId }, select: { userId: true } } } },
          },
        },
        formResponse: { select: { id: true, jsonResponse: true, form: { select: { name: true, jsonBlock: true } } } },
      },
    });
    if (!card) throw errors.NOT_FOUND({ message: "Este veículo não está num workspace que você acompanha." });

    const permissions = await getUserPermissionsForApps(organizationId, userId, ["chat"]);
    const canChat = permissions?.chat?.canView === true && (card.lead?.tracking?.participants.length ?? 0) > 0;

    const blocks = card.formResponse ? checklistBlocks(card.formResponse.form.jsonBlock) : [];
    const fieldIds = blockIdsByField(blocks);
    const answers = card.formResponse ? parseAnswers(card.formResponse.jsonResponse) : {};
    const answer = (field: ChecklistField) => answerText(answers, fieldIds[field]);
    const fromTitle = splitCardTitle(card.title);
    const sectionIds = new Set(SECTION_FIELDS.map((field) => fieldIds[field]).filter(Boolean));
    const photosAnswer = fieldIds.photos ? answers[fieldIds.photos] : null;
    const photoKeys = (typeof photosAnswer === "string" ? photosAnswer.split(",") : []).map((key) => key.trim()).filter(Boolean).slice(0, 8);

    return {
      cardId: card.id,
      workspaceId: card.workspaceId,
      columnName: card.column?.name ?? null,
      since: card.createdAt.toISOString(),
      vehicle: fromTitle.plate ? fromTitle.vehicle : (answer("vehicle") ?? fromTitle.vehicle),
      plate: (answer("plate") ?? fromTitle.plate)?.toUpperCase() ?? null,
      color: answer("color"),
      km: answer("km"),
      order: {
        number: answer("orderNumber"),
        date: answer("date"),
        todo: answer("todo"),
        why: answer("why"),
        suggestion: answer("suggestion"),
        photoKeys,
      },
      client: {
        name: answer("client") ?? card.lead?.name ?? null,
        howFound: answer("howFound"),
        phone: canChat ? answer("phone") : null,
      },
      chat: canChat && card.lead?.conversation ? { conversationId: card.lead.conversation.id } : null,
      checklist: card.formResponse
        ? {
            responseId: card.formResponse.id,
            formName: card.formResponse.form.name,
            otherAnswers: blocks
              .filter((block) => !sectionIds.has(block.id))
              .flatMap((block) => {
                const text = answerText(answers, block.id);
                return text ? [{ label: block.label, value: text.slice(0, 300) }] : [];
              })
              .slice(0, 20),
          }
        : null,
    };
  });
