"use client";

// Indicadores de jogo do Station (aprovados em 04/11/2026): nível, pontos, ranking e atividades vêm do Space Points
// (o sistema de pontos que o Órbita já tem); tarefas vêm do WMS do NERP, quando a pessoa tem tarefa no galpão.
import { useSpacePoint, useSpacePointRanking } from "@/features/space-point/hooks/use-space-point";
import { ActivityIcon, PointsIcon, RankingIcon, TasksIcon } from "./game-icons";

export interface MyWarehouseTasks {
  done: number;
  total: number;
}

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
/** A rota de pontos devolve as 10 últimas movimentações: dez hoje vira "10+". */
const RECENT_LIMIT = 10;

export function StationStatsBar({
  userId,
  myTasks,
  isTaskGoalReached = false,
}: {
  userId: string;
  myTasks: MyWarehouseTasks | null;
  isTaskGoalReached?: boolean;
}) {
  const { data: points } = useSpacePoint();
  const { data: ranking } = useSpacePointRanking("monthly");
  if (!points) return null;
  const myRank = ranking?.find((row) => row.userId === userId)?.rank ?? null;
  const activitiesToday = points.recentTransactions.filter((transaction) => isToday(transaction.createdAt)).length;
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-2">
      {points.currentLevel && (
        <div className="sg-stat" title={points.nextLevel ? `Próximo nível: ${points.nextLevel.name} (${points.progressPct}%)` : "Nível máximo"}>
          {/* eslint-disable-next-line @next/next/no-img-element -- selo SVG do Space Points, servido de /public */}
          <img className="sg-stat-icon rounded-full" src={points.currentLevel.badgeUrl} alt="" />
          <span>
            <span className="sg-stat-label">Nível</span>
            <span className="sg-stat-value">{points.currentLevel.name}</span>
          </span>
        </div>
      )}
      <div className="sg-stat">
        <PointsIcon className="sg-stat-icon" />
        <span>
          <span className="sg-stat-label">Pontos</span>
          <span className="sg-stat-value">{points.totalPoints.toLocaleString("pt-BR")}</span>
        </span>
      </div>
      <div className="sg-stat" title="Ranking do mês na empresa">
        <RankingIcon className="sg-stat-icon" rank={myRank} />
        <span>
          <span className="sg-stat-label">Ranking</span>
          <span className="sg-stat-value">{myRank ? `${myRank}º lugar` : "—"}</span>
        </span>
      </div>
      <div className="sg-stat">
        <ActivityIcon className="sg-stat-icon" />
        <span>
          <span className="sg-stat-label">Atividades hoje</span>
          <span className="sg-stat-value">{activitiesToday >= RECENT_LIMIT ? `${RECENT_LIMIT}+` : activitiesToday}</span>
        </span>
      </div>
      {myTasks && myTasks.total > 0 && (
        <div className={isTaskGoalReached ? "sg-stat sg-stat-gold" : "sg-stat"} title={isTaskGoalReached ? "Meta do dia batida!" : "Suas tarefas no galpão hoje: feitas de começadas"}>
          <TasksIcon className="sg-stat-icon" />
          <span>
            <span className="sg-stat-label">Tarefas</span>
            <span className="sg-stat-value">
              {myTasks.done} de {myTasks.total}
            </span>
            <span className="sg-progress">
              <span style={{ width: `${Math.round((myTasks.done / myTasks.total) * 100)}%` }} />
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
