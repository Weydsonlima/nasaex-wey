"use client";

import { Crosshair, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { centeredCover, coverSummary, ringCovers, siteAround } from "../layout/site-structure";
import {
  COVER_SIZE_MAX,
  COVER_SIZE_MIN,
  DEFAULT_BAND_HEIGHT_M,
  DEFAULT_BAND_PAINT,
  DEFAULT_WALL_PAINT,
  DEFAULT_EAVE_HEIGHT_M,
  DEFAULT_RING_DEPTH_M,
  DEFAULT_SLOPE_PERCENT,
  DEFAULT_WALL_HEIGHT_M,
  MAX_COVERS,
  ROOF_KINDS,
  ROOF_KIND_LABELS,
  SITE_CORNERS,
  SITE_CORNER_LABELS,
  SITE_GROUNDS,
  SITE_GROUND_LABELS,
  SITE_SIZE_MAX_X,
  SITE_SIZE_MAX_Z,
  SITE_SIZE_MIN,
  STREET_WIDTH_M,
  STREET_WIDTH_MAX_M,
  STREET_WIDTH_MIN_M,
  chamferSizeForWidth,
  type RoofKind,
  type SiteCorner,
  type SiteCover,
  type SiteGround,
  type StationSite,
} from "../lib/site-settings";
import { PLAN_SIDES, PLAN_SIDE_LABELS, type PlanSide, type StationRooms } from "../lib/station-settings";

const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";
const inputClass = "h-8 border-white/20 bg-black/40 text-xs text-white";
const NO_CHAMFER = "none";
const NO_FLOOR = "site";
const NEW_SITE_SIZE = { x: 60, z: 40 };

const formatMeters = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function NumberField({ label, value, min, max, step = 1, onChange, disabled }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void; disabled?: boolean }) {
  return (
    <label className="space-y-1 text-[11px] text-white/70">
      <span>{label}</span>
      <Input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => {
          const parsed = Number(event.target.value);
          if (!Number.isFinite(parsed)) return;
          const rounded = step < 1 ? Math.round(parsed * 10) / 10 : Math.round(parsed);
          onChange(Math.min(max, Math.max(min, rounded)));
        }}
        className={inputClass}
      />
    </label>
  );
}

function CoverCard({ cover, index, site, onChange, onRemove }: { cover: SiteCover; index: number; site: StationSite; onChange: (patch: Partial<SiteCover>) => void; onRemove: () => void }) {
  const summary = coverSummary(cover, site);
  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold">
          Cobertura {index + 1} · {cover.sizeX} × {cover.sizeZ} m
        </p>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" className="size-7" aria-label={`Pôr a cobertura ${index + 1} no centro do terreno`} onClick={() => onChange(centeredCover(site, cover.sizeX, cover.sizeZ))}>
            <Crosshair />
          </Button>
          <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label={`Tirar a cobertura ${index + 1}`} onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Select value={cover.roof} onValueChange={(value) => onChange({ roof: value as RoofKind, highSide: value === "shed" ? (cover.highSide ?? "n") : undefined })}>
          <SelectTrigger aria-label={`Telhado da cobertura ${index + 1}`} className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROOF_KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>
                {ROOF_KIND_LABELS[kind]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {cover.roof === "shed" ? (
          <Select value={cover.highSide ?? "n"} onValueChange={(value) => onChange({ highSide: value as PlanSide })}>
            <SelectTrigger aria-label={`Lado alto da cobertura ${index + 1}`} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLAN_SIDES.map((side) => (
                <SelectItem key={side} value={side}>
                  Alto: {PLAN_SIDE_LABELS[side].toLowerCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="self-center text-[11px] text-white/50">Cumeeira no lado maior</p>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        <NumberField label="X" value={cover.minX} min={-200} max={200} onChange={(minX) => onChange({ minX })} />
        <NumberField label="Y" value={cover.minZ} min={-200} max={200} onChange={(minZ) => onChange({ minZ })} />
        <NumberField label="Largura" value={cover.sizeX} min={COVER_SIZE_MIN} max={COVER_SIZE_MAX} onChange={(sizeX) => onChange({ sizeX })} />
        <NumberField label="Fundo" value={cover.sizeZ} min={COVER_SIZE_MIN} max={COVER_SIZE_MAX} onChange={(sizeZ) => onChange({ sizeZ })} />
        <NumberField label="Beira (m)" value={cover.eaveHeight} min={3} max={8} step={0.1} onChange={(eaveHeight) => onChange({ eaveHeight })} />
        <NumberField label="Caimento %" value={cover.slopePercent} min={5} max={30} onChange={(slopePercent) => onChange({ slopePercent })} />
      </div>
      <label className="space-y-1 text-[11px] text-white/70">
        <span>Piso debaixo da cobertura</span>
        <Select value={cover.floor ?? NO_FLOOR} onValueChange={(value) => onChange({ floor: value === NO_FLOOR ? undefined : (value as SiteGround) })}>
          <SelectTrigger aria-label={`Piso da cobertura ${index + 1}`} className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_FLOOR}>O chão do terreno</SelectItem>
            {SITE_GROUNDS.map((ground) => (
              <SelectItem key={ground} value={ground}>
                {SITE_GROUND_LABELS[ground]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <p className="text-[11px] text-white/60">
        Beira {formatMeters(summary.eave)} m · {cover.roof === "gable" ? "cumeeira" : "lado alto"} {formatMeters(summary.top)} m · {summary.pillars} pilares em perfil I, a cada 4 m no máximo
      </p>
    </div>
  );
}

/**
 * Terreno da planta livre (spec 0147): medida do lote, chão, muro, canto chanfrado e coberturas abertas com pilares.
 * Sem terreno, a estação continua com o terreno calculado pelas salas.
 */
export function SiteFields({ rows, onChange }: { rows: StationRooms; onChange: (rows: StationRooms) => void }) {
  const [ringDepth, setRingDepth] = useState(DEFAULT_RING_DEPTH_M);
  const site = rows.site;
  const setSite = (next: StationSite | undefined) => onChange({ ...rows, site: next });
  const patchSite = (patch: Partial<StationSite>) => site && setSite({ ...site, ...patch });
  const setCover = (index: number, patch: Partial<SiteCover>) => site && patchSite({ covers: site.covers.map((cover, coverIndex) => (coverIndex === index ? { ...cover, ...patch } : cover)) });

  if (!site) {
    const startSite = () => {
      const rooms = [...rows.top, ...rows.bottom].flatMap((room) => (room.plan ? [{ minX: room.plan.minX, maxX: room.plan.minX + room.plan.sizeX, minZ: room.plan.minZ, maxZ: room.plan.minZ + room.plan.sizeZ }] : []));
      setSite({ ...siteAround(rooms, NEW_SITE_SIZE.x, NEW_SITE_SIZE.z), ground: "gravel", wallHeight: DEFAULT_WALL_HEIGHT_M, zincToRoof: true, covers: [] });
    };
    return (
      <div className="space-y-2">
        <p className="text-sm">Terreno</p>
        <p className="text-[11px] text-white/60">Desenhe o terreno de verdade da empresa: medida do lote, chão, muro, portão e coberturas com pilares.</p>
        <Button size="sm" variant="secondary" className="w-full" onClick={startSite}>
          <Plus /> Usar terreno com medida
        </Button>
      </div>
    );
  }

  const coversLeft = MAX_COVERS - site.covers.length;
  const addRing = () => patchSite({ covers: [...site.covers, ...ringCovers(site, ringDepth)].slice(0, MAX_COVERS) });
  const addCover = () =>
    patchSite({ covers: [...site.covers, { ...centeredCover(site, Math.min(20, site.sizeX - 4), Math.min(12, site.sizeZ - 4)), roof: "gable", eaveHeight: DEFAULT_EAVE_HEIGHT_M, slopePercent: DEFAULT_SLOPE_PERCENT }] });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm">Terreno</p>
        <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" onClick={() => setSite(undefined)}>
          Tirar terreno
        </Button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        <NumberField label="Largura (m)" value={site.sizeX} min={SITE_SIZE_MIN} max={SITE_SIZE_MAX_X} onChange={(sizeX) => patchSite({ sizeX })} />
        <NumberField label="Fundo (m)" value={site.sizeZ} min={SITE_SIZE_MIN} max={SITE_SIZE_MAX_Z} onChange={(sizeZ) => patchSite({ sizeZ })} />
        <NumberField label="X" value={site.minX} min={-200} max={200} onChange={(minX) => patchSite({ minX })} />
        <NumberField label="Y" value={site.minZ} min={-200} max={200} onChange={(minZ) => patchSite({ minZ })} />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-1 text-[11px] text-white/70">
          <span>Chão do pátio</span>
          <Select value={site.ground} onValueChange={(value) => patchSite({ ground: value as SiteGround })}>
            <SelectTrigger aria-label="Chão do pátio" className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SITE_GROUNDS.map((ground) => (
                <SelectItem key={ground} value={ground}>
                  {SITE_GROUND_LABELS[ground]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <NumberField label="Altura do muro (m)" value={site.wallHeight} min={2} max={6} step={0.1} onChange={(wallHeight) => patchSite({ wallHeight })} />
        <NumberField label="Calçada em volta (m)" value={site.streetWidth ?? STREET_WIDTH_M} min={STREET_WIDTH_MIN_M} max={STREET_WIDTH_MAX_M} step={0.5} onChange={(streetWidth) => patchSite({ streetWidth })} />
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={site.zincToRoof === true} onChange={(event) => patchSite({ zincToRoof: event.target.checked || undefined })} className="size-4 accent-primary" />
        <span>Fechar com zinco o vão entre o muro e o telhado</span>
      </label>
      <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={!!site.paint} onChange={(event) => patchSite({ paint: event.target.checked ? { wall: DEFAULT_WALL_PAINT, band: DEFAULT_BAND_PAINT } : undefined })} className="size-4 accent-primary" />
          <span>Padrão de pintura das paredes (muro por dentro e por fora, zinco acima dele e contêineres)</span>
        </label>
        {site.paint && (
          <div className="grid grid-cols-[auto_auto_1fr] items-end gap-3">
            <label className="space-y-1 text-[11px] text-white/70">
              <span>Parede</span>
              <input type="color" value={site.paint.wall} aria-label="Cor da parede" onChange={(event) => patchSite({ paint: { ...site.paint!, wall: event.target.value } })} className="block size-8 cursor-pointer rounded border border-white/20 bg-transparent" />
            </label>
            <label className="space-y-1 text-[11px] text-white/70">
              <span>Faixa de baixo</span>
              <input type="color" value={site.paint.band ?? DEFAULT_BAND_PAINT} aria-label="Cor da faixa de baixo" onChange={(event) => patchSite({ paint: { ...site.paint!, band: event.target.value } })} className="block size-8 cursor-pointer rounded border border-white/20 bg-transparent" />
            </label>
            <NumberField label="Altura da faixa (m)" value={site.paint.bandHeight ?? DEFAULT_BAND_HEIGHT_M} min={0.3} max={2} step={0.1} onChange={(bandHeight) => patchSite({ paint: { ...site.paint!, band: site.paint!.band ?? DEFAULT_BAND_PAINT, bandHeight } })} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-[1fr_4.5rem_4.5rem] items-end gap-1.5">
        <label className="space-y-1 text-[11px] text-white/70">
          <span>Canto chanfrado (onde o muro corta o canto)</span>
          <Select
            value={site.chamfer?.corner ?? NO_CHAMFER}
            onValueChange={(value) => patchSite({ chamfer: value === NO_CHAMFER ? undefined : { corner: value as SiteCorner, size: site.chamfer?.size ?? 5 } })}
          >
            <SelectTrigger aria-label="Canto chanfrado" className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CHAMFER}>Nenhum</SelectItem>
              {SITE_CORNERS.map((corner) => (
                <SelectItem key={corner} value={corner}>
                  {SITE_CORNER_LABELS[corner]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {site.chamfer?.setback ? (
          <NumberField
            label="Entrada (m)"
            value={Math.round(site.chamfer.size * Math.SQRT2)}
            min={3}
            max={20}
            onChange={(width) => site.chamfer && patchSite({ chamfer: { ...site.chamfer, size: chamferSizeForWidth(width) } })}
          />
        ) : (
          <NumberField
            label="Tamanho (m)"
            value={site.chamfer?.size ?? 5}
            min={2}
            max={15}
            disabled={!site.chamfer}
            onChange={(size) => site.chamfer && patchSite({ chamfer: { ...site.chamfer, size } })}
          />
        )}
        <NumberField
          label="Para dentro"
          value={site.chamfer?.setback ?? 0}
          min={0}
          max={30}
          disabled={!site.chamfer}
          onChange={(setback) => site.chamfer && patchSite({ chamfer: { ...site.chamfer, size: setback >= 2 ? site.chamfer.size : Math.round(site.chamfer.size), setback: setback >= 2 ? setback : undefined } })}
        />
      </div>
      {site.chamfer && (
        <p className="text-[11px] text-white/60">
          Para dentro 0: o portão fica no canto cortado. Com medida, o portão entra e fica entre as pontas retas das coberturas, que têm essa largura; Entrada é a largura do portão.
        </p>
      )}
      <div className="space-y-2">
        <p className="text-sm">Coberturas</p>
        <p className="text-[11px] text-white/60">Telhado de zinco aberto, com pilares em perfil I recuados 1,5 m da beira. Os números de X e Y são o canto de cima à esquerda, em metros.</p>
        {site.covers.map((cover, index) => (
          <CoverCard
            key={index}
            cover={cover}
            index={index}
            site={site}
            onChange={(patch) => setCover(index, patch)}
            onRemove={() => patchSite({ covers: site.covers.filter((_, coverIndex) => coverIndex !== index) })}
          />
        ))}
        <div className="grid grid-cols-[1fr_4.5rem] items-end gap-1.5">
          <Button size="sm" variant="secondary" disabled={coversLeft < 4} onClick={addRing}>
            <Plus /> Cobertura em volta do muro
          </Button>
          <NumberField label="Fundo (m)" value={ringDepth} min={COVER_SIZE_MIN} max={20} onChange={setRingDepth} />
        </div>
        <Button size="sm" variant="secondary" className="w-full" disabled={coversLeft < 1} onClick={addCover}>
          <Plus /> Cobertura solta (galpão)
        </Button>
      </div>
    </div>
  );
}
