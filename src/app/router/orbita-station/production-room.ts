// Salas de Produção da estação (spec 0131, seção 11): colunas do workspace viram elevadores e cartões viram veículos.
import { avatarLookSchema, defaultLook } from "@/features/orbita-station/lib/avatar-look";
import { shortLeadName } from "@/features/orbita-station/lib/short-name";
import type { StationRoom } from "@/features/orbita-station/lib/station-settings";
import prisma from "@/lib/prisma";
import { answerText, blockIdsByField, checklistBlocks, parseAnswers, splitCardTitle } from "./checklist";

const CARDS_READ_PER_WORKSPACE = 120;

/** Pessoas ligadas aos elevadores no editor (RF-15): nome e visual da estação. Só membros da empresa. */
async function loadWorkers(organizationId: string, rooms: readonly StationRoom[]) {
  const userIds = [...new Set(rooms.flatMap((room) => Object.values(room.columnUserIds ?? {})))];
  if (!userIds.length) return {};
  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, members: { some: { organizationId } } },
    select: { id: true, name: true, orbitaAvatar: true },
  });
  return Object.fromEntries(
    users.map((user) => {
      const look = avatarLookSchema.safeParse(user.orbitaAvatar);
      return [user.id, { name: user.name, look: look.success ? look.data : defaultLook(user.id) }];
    }),
  );
}

const DESCRIPTION_MAX_LENGTH = 400;

/** Texto puro da descrição do cartão: o editor grava JSON do TipTap ou HTML; o alerta do veículo mostra só o texto. */
function descriptionText(raw: string | null): string | null {
  if (!raw?.trim()) return null;
  let text = raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    const parts: string[] = [];
    const collect = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const record = node as Record<string, unknown>;
      if (typeof record.text === "string") parts.push(record.text);
      if (Array.isArray(record.content)) {
        record.content.forEach(collect);
        if (record.type === "paragraph") parts.push("\n");
      }
    };
    collect(parsed);
    if (parts.length) text = parts.join("");
  } catch {
    text = raw.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "");
  }
  const clean = text.replace(/\n{3,}/g, "\n\n").trim();
  return clean ? clean.slice(0, DESCRIPTION_MAX_LENGTH) : null;
}

export async function loadProductionBlocks(organizationId: string, userId: string, rooms: readonly StationRoom[]) {
  const workspaceIds = [...new Set(rooms.flatMap((room) => (room.workspaceId ? [room.workspaceId] : [])))];
  const [workspaces, workers] = await Promise.all([
    prisma.workspace.findMany({
      where: { organizationId, id: { in: workspaceIds }, isArchived: false, members: { some: { userId } } },
      select: { id: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
    }),
    loadWorkers(organizationId, rooms),
  ]);
  const blocks = await Promise.all(
    workspaces.map(async (workspace) => {
      const cards = await prisma.action.findMany({
        where: { workspaceId: workspace.id, isArchived: false, columnId: { not: null } },
        orderBy: { order: "asc" },
        take: CARDS_READ_PER_WORKSPACE,
        select: {
          id: true,
          title: true,
          description: true,
          columnId: true,
          formResponseId: true,
          createdAt: true,
          lead: { select: { name: true } },
          formResponse: { select: { jsonResponse: true, form: { select: { jsonBlock: true } } } },
        },
      });
      return {
        workspaceId: workspace.id,
        columns: workspace.columns,
        workers,
        cards: cards.map((card) => {
          const fromTitle = splitCardTitle(card.title);
          const fieldIds = card.formResponse ? blockIdsByField(checklistBlocks(card.formResponse.form.jsonBlock)) : {};
          const answers = card.formResponse ? parseAnswers(card.formResponse.jsonResponse) : {};
          const answer = (field: "vehicle" | "client" | "plate" | "color") => answerText(answers, fieldIds[field]);
          const clientName = answer("client") ?? card.lead?.name ?? null;
          return {
            id: card.id,
            columnId: card.columnId!,
            // O título do cartão é o que a equipe mantém (e o que a estação corrige); o checklist fica de reserva.
            vehicle: fromTitle.plate ? fromTitle.vehicle : (answer("vehicle") ?? fromTitle.vehicle),
            plate: (answer("plate") ?? fromTitle.plate)?.toUpperCase() ?? null,
            color: answer("color"),
            client: clientName ? shortLeadName(clientName) : null,
            // O cartão não guarda quando mudou de coluna: o tempo é desde que entrou na oficina.
            since: card.createdAt.toISOString(),
            hasChecklist: !!card.formResponse,
            checklistId: card.formResponseId,
            // Só membros do workspace recebem o bloco (filtro acima), então a descrição vai junto (RNF-9).
            description: descriptionText(card.description),
          };
        }),
      };
    }),
  );
  return Object.fromEntries(blocks.map((block) => [block.workspaceId, block]));
}
