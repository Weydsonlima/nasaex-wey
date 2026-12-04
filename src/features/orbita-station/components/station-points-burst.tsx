"use client";

// Efeito de jogo quando a pessoa ganha pontos no galpão (spec 0143, RF-4): moedas subindo e o aviso; meta do dia
// batida, confete. Escuta o evento que o provedor do Space Points dispara a cada "points:updated" do Pusher.
import { useEffect, useRef, useState } from "react";
import {
  SPACE_POINT_UPDATED_EVENT,
  type SpacePointUpdatedDetail,
} from "@/features/space-point/components/space-point-provider";
import { WMS_DAILY_GOAL_ACTION, WMS_STEPS, WMS_STEP_LABELS, isWmsAction, wmsStepAction } from "../lib/warehouse-points";
import { PointsIcon } from "./game-icons";

const BURST_MS = 2600;
const GOAL_BURST_MS = 4200;
const COIN_COUNT = 6;
const CONFETTI_COUNT = 36;

interface Burst {
  id: number;
  points: number;
  label: string;
  isGoal: boolean;
}

function labelOfAction(action: string): string {
  const step = WMS_STEPS.find((candidate) => wmsStepAction(candidate) === action);
  return step ? WMS_STEP_LABELS[step] : "Etapa concluída";
}

export function StationPointsBurst({ onAward }: { onAward: (isGoal: boolean) => void }) {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const nextId = useRef(0);
  const onAwardRef = useRef(onAward);
  useEffect(() => {
    onAwardRef.current = onAward;
  });

  useEffect(() => {
    const handleUpdate = (event: Event) => {
      const detail = (event as CustomEvent<SpacePointUpdatedDetail>).detail;
      if (!detail || !isWmsAction(detail.action) || detail.spAwarded <= 0) return;
      const isGoal = detail.action === WMS_DAILY_GOAL_ACTION;
      const burst = { id: nextId.current++, points: detail.spAwarded, label: isGoal ? "" : labelOfAction(detail.action), isGoal };
      setBursts((current) => [...current.slice(-2), burst]);
      onAwardRef.current(isGoal);
      window.setTimeout(() => setBursts((current) => current.filter((candidate) => candidate.id !== burst.id)), isGoal ? GOAL_BURST_MS : BURST_MS);
    };
    window.addEventListener(SPACE_POINT_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(SPACE_POINT_UPDATED_EVENT, handleUpdate);
  }, []);

  if (bursts.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden" aria-live="polite">
      {bursts.map((burst) =>
        burst.isGoal ? (
          <div key={burst.id}>
            <div className="sg-confetti">
              {Array.from({ length: CONFETTI_COUNT }, (_, index) => (
                <span key={index} style={{ left: `${(index * 97) % 100}%`, animationDelay: `${(index % 9) * 0.08}s` }} />
              ))}
            </div>
            <div className="sg-burst sg-burst-goal">
              <PointsIcon className="size-12" />
              <span>
                <strong>Meta do dia batida!</strong>
                <span className="block text-sm">+{burst.points} de bônus</span>
              </span>
            </div>
          </div>
        ) : (
          <div key={burst.id} className="sg-burst">
            <span className="sg-coins">
              {Array.from({ length: COIN_COUNT }, (_, index) => (
                <PointsIcon key={index} className="sg-coin" />
              ))}
            </span>
            <strong>+{burst.points} pontos</strong>
            <span className="sg-muted">· {burst.label}</span>
          </div>
        ),
      )}
    </div>
  );
}
