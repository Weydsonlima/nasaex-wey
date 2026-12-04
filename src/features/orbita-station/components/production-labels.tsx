"use client";

import { useEffect, useState } from "react";
import { ClipboardList, TriangleAlert } from "lucide-react";
import type {
  CarLabel,
  LiftLabel,
  StationEngine,
} from "../engine/station-engine";
import type { ProductionCard } from "../hooks/use-orbita-station";
import { firstName } from "./interaction-prompt";

/** De longe a etiqueta fica curta (posto e veículo); de perto, com cor, cliente e quem trabalha. */
const COMPACT_BELOW = 0.7;

function carTag(
  label: CarLabel,
  card: ProductionCard,
  isCompact: boolean,
): string {
  if (isCompact)
    return [label.tagPrefix, card.vehicle].filter(Boolean).join(" · ");
  const vehicle = [card.vehicle, card.color].filter(Boolean).join(" ");
  return [
    label.tagPrefix,
    vehicle,
    card.client,
    label.workerName && firstName(label.workerName),
  ]
    .filter(Boolean)
    .join(" · ");
}

function postTag(text: string, isCompact: boolean): string {
  return isCompact ? text.split(" · ")[0] : text;
}

/**
 * Etiquetas da sala de Produção (spec 0131, RF-12 e RF-19): "Elevador 2 · Ednilson" sobre cada posto e, perto de cada
 * veículo, número do posto · veículo e cor · cliente · quem trabalha. Os nomes vêm da sala (Doca, Conferente...).
 */
export function ProductionLabels({
  engine,
  cards,
  showCars,
  onPickCar,
  onPickPost,
}: {
  engine: StationEngine;
  cards: ReadonlyMap<string, { card: ProductionCard; workspaceId: string }>;
  /** No mapa só os postos: as etiquetas dos veículos se amontoam de longe. */
  showCars: boolean;
  onPickCar: (
    label: CarLabel,
    card: ProductionCard,
    workspaceId: string,
  ) => void;
  /** Clique na placa do posto abre o painel dele (RF-42). */
  onPickPost: (label: LiftLabel) => void;
}) {
  const [liftLabels, setLiftLabels] = useState<LiftLabel[]>([]);
  const [carLabels, setCarLabels] = useState<CarLabel[]>([]);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    let frameId = requestAnimationFrame(function follow() {
      setLiftLabels(engine.liftLabels());
      setCarLabels(showCars ? engine.carLabels() : []);
      setScale(Math.round(engine.labelScale() * 20) / 20);
      frameId = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frameId);
  }, [engine, showCars]);

  const isCompact = scale < COMPACT_BELOW;
  // Encolhe a partir da ponta de baixo (o ponto que fica sobre o objeto).
  const sizing = {
    transform: `translate(-50%, -100%) scale(${scale})`,
    transformOrigin: "50% 100%",
  };

  return (
    <div className="pointer-events-none absolute inset-0">
      {liftLabels.map((label) => (
        <button
          key={label.key}
          type="button"
          onClick={() => onPickPost(label)}
          aria-label={`Abrir o posto ${label.text}`}
          className="pointer-events-auto absolute whitespace-nowrap rounded-md bg-warning px-2 py-0.5 text-xs font-bold text-black shadow hover:ring-2 hover:ring-white"
          style={{ left: label.x, top: label.y, ...sizing }}
        >
          {postTag(label.text, isCompact)}
        </button>
      ))}
      {carLabels.map((label) => {
        const entry = cards.get(label.cardId);
        if (!entry) return null;
        return (
          <button
            key={label.cardId}
            type="button"
            onClick={() => onPickCar(label, entry.card, entry.workspaceId)}
            aria-label={`${entry.card.vehicle}: ${label.placeText}`}
            className="pointer-events-auto absolute flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-background/80 px-2 py-0.5 text-xs font-semibold text-foreground shadow backdrop-blur"
            style={{ left: label.x, top: label.y, ...sizing }}
          >
            {/* Carro com checklist (O.S.): o ícone avisa que o painel tem o formulário e o chat do cliente. */}
            {entry.card.hasChecklist && (
              <ClipboardList
                aria-label="Tem checklist"
                className="size-3.5 shrink-0 text-warning"
              />
            )}
            {/* Descrição no workspace: o alerta mostra o texto ao passar o mouse e no painel (RF-43). */}
            {entry.card.description && (
              <span title={entry.card.description} className="inline-flex">
                <TriangleAlert
                  aria-label="Tem descrição no workspace"
                  className="size-3.5 shrink-0 text-destructive"
                />
              </span>
            )}
            {carTag(label, entry.card, isCompact)}
          </button>
        );
      })}
    </div>
  );
}
