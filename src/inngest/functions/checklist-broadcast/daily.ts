/**
 * Envio diário do checklist: a cada 15 min, acha os quadros cujo horário chegou e manda
 * o checklist de cada card que entra no recorte (atrasado/vencendo ou qualquer pendência).
 */

import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { DEFAULT_TIME_ZONE } from "@/features/checklist-broadcast/lib/checklist-message";
import {
  isDailyRunDue,
  readLocalClock,
  shouldIncludeInDaily,
} from "@/features/checklist-broadcast/lib/daily-schedule";
import { sendChecklistToGroup } from "@/features/checklist-broadcast/lib/send-checklist";

const MAX_CARDS_PER_WORKSPACE = 40;

export const checklistDailyBroadcast = inngest.createFunction(
  { id: "checklist-broadcast-daily", retries: 1 },
  { cron: "TZ=America/Sao_Paulo */15 * * * *" },
  async ({ step }) => {
    const nowIso = await step.run("read-clock", () => new Date().toISOString());
    const now = new Date(nowIso);
    const clock = readLocalClock(now, DEFAULT_TIME_ZONE);

    const dueWorkspaceIds = await step.run("find-due-workspaces", async () => {
      const candidates = await prisma.workspaceChecklistBroadcast.findMany({
        where: {
          dailyEnabled: true,
          instanceId: { not: null },
          groupJid: { not: null },
          workspace: { isArchived: false },
        },
        select: {
          workspaceId: true,
          dailyEnabled: true,
          dailyTime: true,
          dailyWeekdays: true,
          lastDailyRunOn: true,
        },
      });
      return candidates
        .filter((candidate) => isDailyRunDue(candidate, clock))
        .map((candidate) => candidate.workspaceId);
    });

    let cardsSent = 0;
    for (const workspaceId of dueWorkspaceIds) {
      // Marca antes de enviar: um retry não repete o envio para o grupo do cliente.
      const isClaimed = await step.run(`claim-${workspaceId}`, async () => {
        const claim = await prisma.workspaceChecklistBroadcast.updateMany({
          where: {
            workspaceId,
            OR: [
              { lastDailyRunOn: null },
              { lastDailyRunOn: { not: clock.dateKey } },
            ],
          },
          data: { lastDailyRunOn: clock.dateKey },
        });
        return claim.count > 0;
      });
      if (!isClaimed) continue;

      const actionIds = await step.run(
        `select-cards-${workspaceId}`,
        async () => {
          const settings = await prisma.workspaceChecklistBroadcast.findUnique({
            where: { workspaceId },
            select: { dailyScope: true, attentionWindowDays: true },
          });
          if (!settings) return [];
          const actions = await prisma.action.findMany({
            where: {
              workspaceId,
              isDone: false,
              isArchived: false,
              subActions: { some: { isDone: false } },
            },
            select: {
              id: true,
              subActions: { select: { isDone: true, finishDate: true } },
            },
            orderBy: { dueDate: { sort: "asc", nulls: "last" } },
            take: 200,
          });
          return actions
            .filter((action) =>
              shouldIncludeInDaily(
                action.subActions.map((subAction) => ({
                  isDone: subAction.isDone,
                  finishDate: subAction.finishDate
                    ? new Date(subAction.finishDate)
                    : null,
                })),
                settings.dailyScope,
                {
                  now,
                  timeZone: DEFAULT_TIME_ZONE,
                  attentionWindowDays: settings.attentionWindowDays,
                },
              ),
            )
            .slice(0, MAX_CARDS_PER_WORKSPACE)
            .map((action) => action.id);
        },
      );

      for (const actionId of actionIds) {
        const result = await step.run(`send-${actionId}`, () =>
          sendChecklistToGroup({ actionId, trigger: "DAILY", now }),
        );
        if (result.status === "sent") cardsSent += 1;
        if (
          result.status === "skipped" &&
          result.reason === "insufficient_stars"
        )
          break;
      }
    }

    return { workspaces: dueWorkspaceIds.length, cardsSent };
  },
);
