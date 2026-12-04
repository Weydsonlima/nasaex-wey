// Resumo de pontos para o Station do NERP (spec 0146): nível, pontos, ranking do mês, atividades de hoje e se a meta do
// galpão já foi batida hoje. Só do membro da empresa da chave; nada de outros membros sai daqui além da posição dele.
import "server-only";
import { ensureLevelsSeed, getBadgeUrlMap, periodToDateRange, resolveBadgeUrl } from "@/app/router/space-point/utils";
import { WMS_DAILY_GOAL_ACTION } from "@/features/orbita-station/lib/warehouse-points";
import prisma from "@/lib/prisma";
import { businessDay } from "./award-warehouse-step";

const RANKING_READ = 50;

export type StationPointsSummary = {
  totalPoints: number;
  level: { name: string; badgeUrl: string } | null;
  nextLevel: { name: string; requiredPoints: number } | null;
  progressPct: number;
  monthlyRank: number | null;
  activitiesToday: number;
  isTaskGoalReachedToday: boolean;
};

export async function stationPointsSummary(organizationId: string, userId: string, publicOrigin: string): Promise<StationPointsSummary> {
  await ensureLevelsSeed();
  const { startsAt } = businessDay(new Date());
  const { gte, lte } = periodToDateRange("monthly");
  const [userPoint, levels, badgeMap, monthly] = await Promise.all([
    prisma.userSpacePoint.findUnique({ where: { userId }, select: { id: true, totalPoints: true } }),
    prisma.spacePointLevel.findMany({ orderBy: { order: "asc" }, select: { name: true, requiredPoints: true, badgeNumber: true } }),
    getBadgeUrlMap(),
    prisma.spacePointTransaction.groupBy({
      by: ["userPointId"],
      where: { userPoint: { orgId: organizationId }, createdAt: { gte, lte } },
      _sum: { points: true },
      orderBy: { _sum: { points: "desc" } },
      take: RANKING_READ,
    }),
  ]);
  const totalPoints = userPoint?.totalPoints ?? 0;
  const [activitiesToday, goalToday] = userPoint
    ? await Promise.all([
        prisma.spacePointTransaction.count({ where: { userPointId: userPoint.id, orgId: organizationId, createdAt: { gte: startsAt } } }),
        prisma.spacePointTransaction.count({ where: { userPointId: userPoint.id, orgId: organizationId, createdAt: { gte: startsAt }, rule: { action: WMS_DAILY_GOAL_ACTION } } }),
      ])
    : [0, 0];
  const earned = levels.filter((level) => level.requiredPoints <= totalPoints);
  const current = earned[earned.length - 1] ?? null;
  const next = levels.find((level) => level.requiredPoints > totalPoints) ?? null;
  const base = current?.requiredPoints ?? 0;
  const progressPct = next ? Math.min(100, Math.round(((totalPoints - base) / (next.requiredPoints - base)) * 100)) : 100;
  const rankIndex = userPoint ? monthly.findIndex((row) => row.userPointId === userPoint.id) : -1;
  const badgePath = current ? resolveBadgeUrl(current.badgeNumber, badgeMap) : null;
  return {
    totalPoints,
    // O selo é servido pelo Órbita: o NERP precisa do endereço completo.
    level: current && badgePath ? { name: current.name, badgeUrl: badgePath.startsWith("/") ? `${publicOrigin}${badgePath}` : badgePath } : null,
    nextLevel: next ? { name: next.name, requiredPoints: next.requiredPoints } : null,
    progressPct,
    monthlyRank: rankIndex >= 0 ? rankIndex + 1 : null,
    activitiesToday,
    isTaskGoalReachedToday: goalToday > 0,
  };
}
