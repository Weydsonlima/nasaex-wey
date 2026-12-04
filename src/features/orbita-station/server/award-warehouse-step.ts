// Etapa do galpão avisada pelo NERP vira pontos para quem fez, e a meta do dia da sala NERP dá o bônus (spec 0143).
import "server-only";
import { awardPoints } from "@/app/router/space-point/utils";
import { resolveLayout } from "@/features/orbita-station/layout/station-layout";
import { parseStationSettings } from "@/features/orbita-station/lib/station-settings";
import {
  WMS_DAILY_GOAL_ACTION,
  WMS_POINT_RULES,
  WMS_STEP_LABELS,
  WMS_TASK_STEPS,
  wmsStepAction,
  type WmsStepPayload,
} from "@/features/orbita-station/lib/warehouse-points";
import prisma from "@/lib/prisma";

const BUSINESS_TIME_ZONE = "America/Sao_Paulo";
const BUSINESS_UTC_OFFSET = "-03:00";

export type AwardWarehouseStepResult =
  | { status: "unknown_member" }
  | { status: "already_received" }
  | { status: "awarded"; points: number; goalReached: boolean };

/** Regras do galpão nascem na primeira etapa; depois o gestor muda o valor nas configurações do Space Points. */
async function ensureWmsRule(action: string) {
  const defaults = WMS_POINT_RULES.find((rule) => rule.action === action);
  if (!defaults) return;
  const { category: _category, ...data } = defaults;
  await prisma.spacePointRule.upsert({ where: { action }, create: data, update: {} });
}

/** Membro da empresa pelo id (sync de login) ou pelo e-mail; de fora da empresa não pontua. */
async function memberUserId(organizationId: string, payload: WmsStepPayload) {
  const member = await prisma.member.findFirst({
    where: {
      organizationId,
      OR: [{ userId: payload.userId }, ...(payload.userEmail ? [{ user: { email: payload.userEmail.toLowerCase() } }] : [])],
    },
    select: { userId: true },
  });
  return member?.userId ?? null;
}

async function taskGoalOfWarehouse(organizationId: string, warehouseId: string): Promise<number | null> {
  const station = await prisma.orbitaStation.findUnique({
    where: { organizationId },
    select: { templateKey: true, roomNames: true, rooms: true, version: true },
  });
  if (!station) return null;
  const settings = parseStationSettings(station);
  const room = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms).rooms.find(
    (candidate) => candidate.kind === "nerp" && candidate.config?.nerpWarehouseId === warehouseId,
  );
  return room?.config?.taskGoalPerDay ?? null;
}

export function businessDay(now: Date) {
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(now);
  return { dayKey, startsAt: new Date(`${dayKey}T00:00:00${BUSINESS_UTC_OFFSET}`) };
}

async function awardDailyGoalIfReached(organizationId: string, userId: string, warehouseId: string, goalFromNerp: number | null | undefined): Promise<boolean> {
  // A meta mora no Station do NERP e vem no aviso; a da sala NERP daqui só vale enquanto o NERP não manda (spec 0146).
  const goal = goalFromNerp !== undefined ? goalFromNerp : await taskGoalOfWarehouse(organizationId, warehouseId);
  if (!goal) return false;
  const { dayKey, startsAt } = businessDay(new Date());
  const doneToday = await prisma.spacePointTransaction.count({
    where: {
      orgId: organizationId,
      userPoint: { userId },
      createdAt: { gte: startsAt },
      rule: { action: { in: WMS_TASK_STEPS.map(wmsStepAction) } },
      metadata: { path: ["warehouseId"], equals: warehouseId },
    },
  });
  if (doneToday < goal) return false;
  await ensureWmsRule(WMS_DAILY_GOAL_ACTION);
  const bonus = await awardPoints(
    userId,
    organizationId,
    WMS_DAILY_GOAL_ACTION,
    `Meta do dia batida: ${goal} tarefas`,
    { warehouseId, goal },
    { externalRef: `meta:${warehouseId}:${dayKey}` },
  );
  return bonus.points > 0;
}

export async function awardWarehouseStep(organizationId: string, payload: WmsStepPayload): Promise<AwardWarehouseStepResult> {
  const userId = await memberUserId(organizationId, payload);
  if (!userId) return { status: "unknown_member" };

  const action = wmsStepAction(payload.step);
  await ensureWmsRule(action);
  const label = WMS_STEP_LABELS[payload.step];
  const award = await awardPoints(
    userId,
    organizationId,
    action,
    payload.saleNumber ? `${label} · pedido ${payload.saleNumber}` : label,
    { wmsStep: payload.step, refId: payload.refId, warehouseId: payload.warehouseId ?? null, saleNumber: payload.saleNumber ?? null },
    { externalRef: `${payload.step}:${payload.refId}` },
  );
  if (award.points === 0) return { status: "already_received" };

  const isTaskStep = WMS_TASK_STEPS.includes(payload.step);
  const goalReached = isTaskStep && payload.warehouseId ? await awardDailyGoalIfReached(organizationId, userId, payload.warehouseId, payload.taskGoalPerDay) : false;
  return { status: "awarded", points: award.points, goalReached };
}
