"use client";

import { useEffect, useState } from "react";
import type { CounterLabel, ServingLabel, StationEngine } from "../engine/station-engine";
import type { ServingLead } from "../hooks/use-orbita-station";
import { firstName } from "./interaction-prompt";

/** Nomes dos atendentes do balcão e "com <atendente>" por cima de cada lead no guichê (spec 0130, RF-4 e RF-5). */
export function CounterLabels({
  engine,
  servingLeads,
  onPickLead,
}: {
  engine: StationEngine;
  servingLeads: readonly ServingLead[];
  onPickLead: (leadId: string) => void;
}) {
  const [counterLabels, setCounterLabels] = useState<CounterLabel[]>([]);
  const [servingLabels, setServingLabels] = useState<ServingLabel[]>([]);

  useEffect(() => {
    let frameId = requestAnimationFrame(function follow() {
      setCounterLabels(engine.counterLabels());
      setServingLabels(engine.servingLabels());
      frameId = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frameId);
  }, [engine]);

  return (
    <div className="pointer-events-none absolute inset-0">
      {counterLabels.map((label) =>
        label.kind === "attendant" ? (
          <span
            key={label.userId}
            className="absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground shadow"
            style={{ left: label.x, top: label.y }}
          >
            {firstName(label.name)}
          </span>
        ) : (
          <span
            key="overflow"
            className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold backdrop-blur"
            style={{ left: label.x, top: label.y }}
          >
            +{label.count} atendentes
          </span>
        ),
      )}
      {servingLabels.map((label) => {
        const lead = servingLeads.find((candidate) => candidate.id === label.id);
        if (!lead) return null;
        return (
          <button
            key={label.id}
            type="button"
            onClick={() => onPickLead(lead.id)}
            aria-label={`${lead.name}, em atendimento com ${lead.attendantName}`}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-success px-2 py-0.5 text-xs font-semibold text-black shadow"
            style={{ left: label.x, top: label.y }}
          >
            com {firstName(lead.attendantName)}
          </button>
        );
      })}
    </div>
  );
}
