// Contas do terreno (spec 0147), sem Three.js: lote com chanfro, alturas do telhado e lugar dos pilares.
// Rodam no navegador, no servidor (validação) e no script de verificação dos critérios de aceite.
import {
  STREET_WIDTH_M,
  DEFAULT_EAVE_HEIGHT_M,
  DEFAULT_SLOPE_PERCENT,
  PILLAR_INSET_M,
  PILLAR_MAX_SPAN_M,
  siteRect,
  type SiteCorner,
  type SiteCover,
  type SiteRect,
  type StationSite,
} from "../lib/site-settings";

export interface SitePoint {
  x: number;
  z: number;
}

export interface ChamferLine {
  corner: SiteCorner;
  size: number;
  /** Pontas da diagonal do muro, no sentido horário do lote. */
  from: SitePoint;
  to: SitePoint;
  /** Direção para fora do lote, de comprimento 1. */
  outX: number;
  outZ: number;
  /** Portão para dentro: onde as paredes do recuo encontram o muro de fora (`from` e `to` ficam no fundo, no portão). */
  outerFrom?: SitePoint;
  outerTo?: SitePoint;
}

/** Corte de uma cobertura pela parede do recuo da entrada: fica o lado para onde a normal aponta. */
export interface CoverClip {
  point: SitePoint;
  normalX: number;
  normalZ: number;
  /** Encontro de dois telhados num canto do muro: o corte passa pela linha onde as telhas se encontram. */
  isMiter?: boolean;
}

/** Recuo dos pilares encostados no muro: o meio do perfil fica logo dentro da face do muro. */
const PILLAR_AT_WALL_M = 0.3;
const EDGE_ON_WALL_TOLERANCE_M = 0.5;

const SITE_CORNER_ORDER: readonly SiteCorner[] = ["nw", "ne", "se", "sw"];
/** Em cada canto: para onde os dois muros saem dele (no sentido horário) e o lado de fora. */
const CORNER_WALKS: Record<SiteCorner, { alongFrom: SitePoint; alongTo: SitePoint; outX: number; outZ: number }> = {
  nw: { alongFrom: { x: 0, z: 1 }, alongTo: { x: 1, z: 0 }, outX: -1, outZ: -1 },
  ne: { alongFrom: { x: -1, z: 0 }, alongTo: { x: 0, z: 1 }, outX: 1, outZ: -1 },
  se: { alongFrom: { x: 0, z: -1 }, alongTo: { x: -1, z: 0 }, outX: 1, outZ: 1 },
  sw: { alongFrom: { x: 1, z: 0 }, alongTo: { x: 0, z: -1 }, outX: -1, outZ: 1 },
};

function cornerPoint(site: StationSite, corner: SiteCorner): SitePoint {
  const { minX, maxX, minZ, maxZ } = siteRect(site);
  return { x: corner === "nw" || corner === "sw" ? minX : maxX, z: corner === "nw" || corner === "ne" ? minZ : maxZ };
}

const offset = (point: SitePoint, direction: SitePoint, distance: number): SitePoint => ({ x: point.x + direction.x * distance, z: point.z + direction.z * distance });

/**
 * Diagonal do chanfro, onde fica o portão. Sem `setback`, corta o canto do lote. Com `setback`, o portão fica para
 * dentro: o canto do lote vira um recuo de paredes retas (as pontas das coberturas) e o portão fica no fundo dele.
 */
export function chamferLine(site: StationSite): ChamferLine | null {
  if (!site.chamfer) return null;
  const { corner, size, setback } = site.chamfer;
  const walk = CORNER_WALKS[corner];
  const point = cornerPoint(site, corner);
  const half = Math.SQRT1_2;
  const out = { outX: walk.outX * half, outZ: walk.outZ * half };
  if (!setback) return { corner, size, from: offset(point, walk.alongFrom, size), to: offset(point, walk.alongTo, size), ...out };
  const outerFrom = offset(point, walk.alongFrom, size + setback);
  const outerTo = offset(point, walk.alongTo, size + setback);
  return { corner, size, from: offset(outerFrom, walk.alongTo, setback), to: offset(outerTo, walk.alongFrom, setback), outerFrom, outerTo, ...out };
}

/** Contorno do lote no sentido horário (de cima à esquerda), com o canto chanfrado (e o recuo da entrada) cortado. */
export function lotPolygon(site: StationSite): SitePoint[] {
  const cut = chamferLine(site);
  return SITE_CORNER_ORDER.flatMap((corner) => {
    if (cut?.corner !== corner) return [cornerPoint(site, corner)];
    return cut.outerFrom && cut.outerTo ? [cut.outerFrom, cut.from, cut.to, cut.outerTo] : [cut.from, cut.to];
  });
}

export function rectPolygon(rect: SiteRect): SitePoint[] {
  return [
    { x: rect.minX, z: rect.minZ },
    { x: rect.maxX, z: rect.minZ },
    { x: rect.maxX, z: rect.maxZ },
    { x: rect.minX, z: rect.maxZ },
  ];
}

/** Dois polígonos convexos têm área em comum (encostar na borda não conta). */
export function convexOverlap(first: readonly SitePoint[], second: readonly SitePoint[]): boolean {
  if (first.length < 3 || second.length < 3) return false;
  return [first, second].every((polygon) =>
    polygon.every((point, index) => {
      const next = polygon[(index + 1) % polygon.length];
      const axisX = next.z - point.z;
      const axisZ = point.x - next.x;
      const span = (points: readonly SitePoint[]) => points.map((corner) => corner.x * axisX + corner.z * axisZ);
      const firstSpan = span(first);
      const secondSpan = span(second);
      return Math.max(...firstSpan) > Math.min(...secondSpan) + 1e-6 && Math.max(...secondSpan) > Math.min(...firstSpan) + 1e-6;
    }),
  );
}

/**
 * Cobertura que chega no recuo da entrada termina reta na parede do recuo do lado dela (a ponta da cobertura, fechada
 * com muro e zinco, fica ao lado do portão).
 */
function entryClip(cover: SiteCover, site: StationSite | null): CoverClip | null {
  const cut = site ? chamferLine(site) : null;
  if (!site || !cut?.outerFrom || !cut.outerTo) return null;
  const rect = coverRect(cover);
  if (!convexOverlap(rectPolygon(rect), [cut.outerFrom, cut.from, cut.to, cut.outerTo, cornerPoint(site, cut.corner)])) return null;
  const walk = CORNER_WALKS[cut.corner];
  const side = ((rect.minX + rect.maxX) / 2 - (cut.from.x + cut.to.x) / 2) * (cut.from.x - cut.to.x) + ((rect.minZ + rect.maxZ) / 2 - (cut.from.z + cut.to.z) / 2) * (cut.from.z - cut.to.z);
  return side >= 0 ? { point: cut.from, normalX: walk.alongFrom.x, normalZ: walk.alongFrom.z } : { point: cut.to, normalX: walk.alongTo.x, normalZ: walk.alongTo.z };
}

const clipDistance = (clip: CoverClip, point: SitePoint) => (point.x - clip.point.x) * clip.normalX + (point.z - clip.point.z) * clip.normalZ;

const isAcross = (cover: SiteCover) => cover.highSide === "e" || cover.highSide === "w";
const rectHolds = (rect: SiteRect, point: SitePoint) => point.x >= rect.minX - 0.5 && point.x <= rect.maxX + 0.5 && point.z >= rect.minZ - 0.5 && point.z <= rect.maxZ + 0.5;

/**
 * Encontro de telhados nos cantos do muro: duas coberturas de uma água que chegam no mesmo canto, uma em cada muro, são
 * cortadas na linha que vai do canto do muro ao canto de dentro. É ali que as telhas das duas se encontram.
 */
function miterClips(cover: SiteCover, site: StationSite): CoverClip[] {
  if (cover.roof !== "shed") return [];
  const rect = coverRect(cover);
  return SITE_CORNER_ORDER.flatMap((corner) => {
    if (site.chamfer?.corner === corner) return [];
    const point = cornerPoint(site, corner);
    if (!rectHolds(rect, point)) return [];
    const other = site.covers.find((candidate) => candidate.roof === "shed" && isAcross(candidate) !== isAcross(cover) && rectHolds(coverRect(candidate), point));
    if (!other) return [];
    const walk = CORNER_WALKS[corner];
    const depthX = isAcross(cover) ? cover.sizeX : other.sizeX;
    const depthZ = isAcross(cover) ? other.sizeZ : cover.sizeZ;
    const lineX = -walk.outX * depthX;
    const lineZ = -walk.outZ * depthZ;
    const length = Math.hypot(lineX, lineZ) || 1;
    const normal = { normalX: -lineZ / length, normalZ: lineX / length };
    const side = ((rect.minX + rect.maxX) / 2 - point.x) * normal.normalX + ((rect.minZ + rect.maxZ) / 2 - point.z) * normal.normalZ;
    return [{ point, normalX: side >= 0 ? normal.normalX : -normal.normalX, normalZ: side >= 0 ? normal.normalZ : -normal.normalZ, isMiter: true }];
  });
}

/** Cortes de uma cobertura: a parede do recuo da entrada e o encontro com outro telhado nos cantos do muro. */
export function coverClips(cover: SiteCover, site: StationSite | null): CoverClip[] {
  if (!site) return [];
  const entry = entryClip(cover, site);
  return [...(entry ? [entry] : []), ...miterClips(cover, site)];
}

/** Parte do polígono convexo que fica do lado de dentro de todos os cortes. */
export function clipPolygon(polygon: readonly SitePoint[], clips: readonly CoverClip[]): SitePoint[] {
  const clipped = clips.reduce<SitePoint[]>(
    (shape, clip) =>
      shape.flatMap((point, index) => {
        const next = shape[(index + 1) % shape.length];
        const here = clipDistance(clip, point);
        const there = clipDistance(clip, next);
        const kept = here >= 0 ? [point] : [];
        if (here >= 0 === there >= 0) return kept;
        const ratio = here / (here - there);
        return [...kept, { x: point.x + (next.x - point.x) * ratio, z: point.z + (next.z - point.z) * ratio }];
      }),
    [...polygon],
  );
  // Corte que passa por um canto devolve o mesmo ponto duas vezes: fica um só.
  return clipped.filter((point, index) => {
    const previous = clipped[(index + clipped.length - 1) % clipped.length];
    return clipped.length < 2 || Math.hypot(point.x - previous.x, point.z - previous.z) > 1e-6;
  });
}

/** Quanto de um trecho reto (de 0 a 1) fica do lado de dentro de todos os cortes; `null` se nada fica. */
export function clipSpan(from: SitePoint, to: SitePoint, clips: readonly CoverClip[]): [number, number] | null {
  let start = 0;
  let end = 1;
  for (const clip of clips) {
    const here = clipDistance(clip, from);
    const there = clipDistance(clip, to);
    if (here < 0 && there < 0) return null;
    if (here >= 0 && there >= 0) continue;
    const ratio = here / (here - there);
    if (here >= 0) end = Math.min(end, ratio);
    else start = Math.max(start, ratio);
  }
  return end > start ? [start, end] : null;
}

/** Contorno da cobertura no chão: o retângulo dela, cortado pelo recuo da entrada quando encosta nele. */
export function coverOutline(cover: SiteCover, site: StationSite | null): SitePoint[] {
  return clipPolygon(rectPolygon(coverRect(cover)), coverClips(cover, site));
}

function distanceToSegment(x: number, z: number, from: SitePoint, to: SitePoint): number {
  const deltaX = to.x - from.x;
  const deltaZ = to.z - from.z;
  const lengthSquared = deltaX * deltaX + deltaZ * deltaZ || 1;
  const ratio = Math.max(0, Math.min(1, ((x - from.x) * deltaX + (z - from.z) * deltaZ) / lengthSquared));
  return Math.hypot(x - (from.x + deltaX * ratio), z - (from.z + deltaZ * ratio));
}

function lotSide(site: StationSite, x: number, z: number): { isInside: boolean; wallDistance: number } {
  const polygon = lotPolygon(site);
  let isInside = false;
  let wallDistance = Infinity;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const current = polygon[index];
    const before = polygon[previous];
    if (current.z > z !== before.z > z && x < ((before.x - current.x) * (z - current.z)) / (before.z - current.z) + current.x) isInside = !isInside;
    wallDistance = Math.min(wallDistance, distanceToSegment(x, z, before, current));
  }
  return { isInside, wallDistance };
}

/** O ponto está no lote, a pelo menos `margin` metros do muro (o chanfro e o recuo contam). Na borda conta como dentro. */
export function isInsideLot(site: StationSite, x: number, z: number, margin = 0): boolean {
  const { isInside, wallDistance } = lotSide(site, x, z);
  if (margin <= 0) return isInside || wallDistance < 1e-6;
  return isInside && wallDistance >= margin;
}

/** Rua em volta do lote (e o recuo da entrada, que também é rua). */
export function siteStreetRect(site: StationSite): SiteRect {
  const lot = siteRect(site);
  const street = site.streetWidth ?? STREET_WIDTH_M;
  return { minX: lot.minX - street, maxX: lot.maxX + street, minZ: lot.minZ - street, maxZ: lot.maxZ + street };
}

/** O ponto está na rua, do lado de fora do muro, a pelo menos `margin` metros dele e da borda da rua. */
export function isOnStreet(site: StationSite, x: number, z: number, margin = 0): boolean {
  const street = siteStreetRect(site);
  if (x < street.minX + margin || x > street.maxX - margin || z < street.minZ + margin || z > street.maxZ - margin) return false;
  const { isInside, wallDistance } = lotSide(site, x, z);
  return !isInside && wallDistance >= margin;
}

export function coverRect(cover: SiteCover): SiteRect {
  return { minX: cover.minX, maxX: cover.minX + cover.sizeX, minZ: cover.minZ, maxZ: cover.minZ + cover.sizeZ };
}

export function rectsOverlap(first: SiteRect, second: SiteRect): boolean {
  return first.minX < second.maxX && second.minX < first.maxX && first.minZ < second.maxZ && second.minZ < first.maxZ;
}

export function isRectInsideLot(site: StationSite, rect: SiteRect): boolean {
  return (
    isInsideLot(site, rect.minX, rect.minZ) &&
    isInsideLot(site, rect.maxX, rect.minZ) &&
    isInsideLot(site, rect.maxX, rect.maxZ) &&
    isInsideLot(site, rect.minX, rect.maxZ)
  );
}

/** Duas águas: a cumeeira corre ao longo do lado maior (RF-6). */
function ridgeAlongX(cover: SiteCover): boolean {
  return cover.sizeX >= cover.sizeZ;
}

/** Vão que a água vence: na uma água, de um lado ao outro; na duas águas, da beira até a cumeeira. */
function slopeRun(cover: SiteCover): number {
  if (cover.roof === "gable") return (ridgeAlongX(cover) ? cover.sizeZ : cover.sizeX) / 2;
  const highSide = cover.highSide ?? "n";
  return highSide === "n" || highSide === "s" ? cover.sizeZ : cover.sizeX;
}

/** Altura da beira baixa e do ponto mais alto (lado alto da uma água ou cumeeira), em metros (RF-8). */
export function coverHeights(cover: SiteCover): { eave: number; top: number } {
  const top = cover.eaveHeight + (slopeRun(cover) * cover.slopePercent) / 100;
  return { eave: cover.eaveHeight, top: Math.round(top * 100) / 100 };
}

/** Altura do telhado sobre um ponto da cobertura (fora dela, o valor da borda mais perto). */
export function roofHeightAt(cover: SiteCover, x: number, z: number): number {
  const rect = coverRect(cover);
  const clampedX = Math.min(rect.maxX, Math.max(rect.minX, x));
  const clampedZ = Math.min(rect.maxZ, Math.max(rect.minZ, z));
  const slope = cover.slopePercent / 100;
  const { top } = coverHeights(cover);
  if (cover.roof === "gable") {
    const fromRidge = ridgeAlongX(cover) ? Math.abs(clampedZ - (rect.minZ + rect.maxZ) / 2) : Math.abs(clampedX - (rect.minX + rect.maxX) / 2);
    return top - fromRidge * slope;
  }
  const fromHigh = { n: clampedZ - rect.minZ, s: rect.maxZ - clampedZ, w: clampedX - rect.minX, e: rect.maxX - clampedX }[cover.highSide ?? "n"];
  return top - fromHigh * slope;
}

/** Posições ao longo de uma linha: recuo de 1,5 m nas pontas e vão máximo de 4 m em partes iguais (D-4). */
export function pillarStations(from: number, to: number): number[] {
  const usable = to - from - 2 * PILLAR_INSET_M;
  if (usable <= 0) return [(from + to) / 2];
  const spans = Math.max(1, Math.ceil(usable / PILLAR_MAX_SPAN_M - 1e-9));
  return Array.from({ length: spans + 1 }, (_, index) => from + PILLAR_INSET_M + (usable * index) / spans);
}

function isEdgeOnWall(site: StationSite | null, axis: "x" | "z", value: number): boolean {
  if (!site) return false;
  const lot = siteRect(site);
  const edges = axis === "x" ? [lot.minX, lot.maxX] : [lot.minZ, lot.maxZ];
  return edges.some((edge) => Math.abs(edge - value) <= EDGE_ON_WALL_TOLERANCE_M);
}

/** As linhas de pilares (e a onda da telha) correm ao longo de x: paralelas à cumeeira ou ao lado alto. */
export function pillarLinesAlongX(cover: SiteCover): boolean {
  return cover.roof === "gable" ? ridgeAlongX(cover) : cover.highSide === "n" || cover.highSide === "s" || !cover.highSide;
}

/**
 * Linhas de pilares paralelas a um eixo (RF-9): recuadas 1,5 m de cada beira livre; a beira encostada no muro leva os
 * pilares junto ao muro. Cobertura estreita demais para duas linhas fica com uma só, no meio (CB-5).
 */
export function coverPillars(cover: SiteCover, site: StationSite | null): SitePoint[] {
  const rect = coverRect(cover);
  const linesAlongX = pillarLinesAlongX(cover);
  const [acrossFrom, acrossTo] = linesAlongX ? [rect.minZ, rect.maxZ] : [rect.minX, rect.maxX];
  const acrossAxis = linesAlongX ? "z" : "x";
  const insetOf = (edge: number) => (cover.roof === "shed" && isEdgeOnWall(site, acrossAxis, edge) ? PILLAR_AT_WALL_M : PILLAR_INSET_M);
  const first = acrossFrom + insetOf(acrossFrom);
  const last = acrossTo - insetOf(acrossTo);
  // Entre a primeira e a última linha, linhas a mais para o vão ficar o mais perto possível de 4 m (malha do galpão).
  const crossSpans = Math.max(1, Math.round((last - first) / PILLAR_MAX_SPAN_M));
  const lines = last - first < 1 ? [(acrossFrom + acrossTo) / 2] : Array.from({ length: crossSpans + 1 }, (_, index) => first + ((last - first) * index) / crossSpans);
  const stations = linesAlongX ? pillarStations(rect.minX, rect.maxX) : pillarStations(rect.minZ, rect.maxZ);
  const clips = coverClips(cover, site);
  // Na parede do recuo o pilar fica 0,3 m para dentro; no encontro de telhados, o pilar em cima da linha fica.
  return lines
    .flatMap((across) => stations.map((along) => (linesAlongX ? { x: along, z: across } : { x: across, z: along })))
    .filter((point) => clips.every((clip) => clipDistance(clip, point) >= (clip.isMiter ? -1e-6 : PILLAR_AT_WALL_M)));
}

/** Resumo para o editor (RF-13). */
export function coverSummary(cover: SiteCover, site: StationSite | null): { eave: number; top: number; pillars: number } {
  return { ...coverHeights(cover), pillars: coverPillars(cover, site).length };
}

/**
 * Cobertura em volta do muro (RF-7): as quatro faixas vão até os cantos e se encontram na diagonal (`miterClips`).
 * No canto chanfrado a faixa de cima ou de baixo vai até a ponta do chanfro (muro e telhado chegam no portão); a lateral
 * para no fim do fundo da faixa, para as duas não se sobreporem.
 */
export function ringCovers(site: StationSite, depth: number, eaveHeight = DEFAULT_EAVE_HEIGHT_M, slopePercent = DEFAULT_SLOPE_PERCENT): SiteCover[] {
  const { minX, maxX, minZ, maxZ } = siteRect(site);
  const cut = site.chamfer?.corner;
  const isSetBack = !!site.chamfer?.setback;
  // Portão para dentro: as duas faixas entram um pouco no recuo e o corte apara a ponta na parede dele.
  const cornerStop = isSetBack ? Math.floor((site.chamfer?.size ?? 0) + (site.chamfer?.setback ?? 0)) : Math.ceil(site.chamfer?.size ?? 0);
  const sideStop = isSetBack ? cornerStop : depth;
  const base = { roof: "shed" as const, eaveHeight, slopePercent };
  const band = (fromX: number, toX: number, fromZ: number, toZ: number, highSide: "n" | "s" | "e" | "w"): SiteCover[] =>
    toX - fromX >= 3 && toZ - fromZ >= 3 ? [{ ...base, highSide, minX: fromX, minZ: fromZ, sizeX: toX - fromX, sizeZ: toZ - fromZ }] : [];
  const topFrom = cut === "nw" ? minX + cornerStop : minX;
  const topTo = cut === "ne" ? maxX - cornerStop : maxX;
  const bottomFrom = cut === "sw" ? minX + cornerStop : minX;
  const bottomTo = cut === "se" ? maxX - cornerStop : maxX;
  return [
    ...band(topFrom, topTo, minZ, minZ + depth, "n"),
    ...band(bottomFrom, bottomTo, maxZ - depth, maxZ, "s"),
    ...band(minX, minX + depth, cut === "nw" ? minZ + sideStop : minZ, cut === "sw" ? maxZ - sideStop : maxZ, "w"),
    ...band(maxX - depth, maxX, cut === "ne" ? minZ + sideStop : minZ, cut === "se" ? maxZ - sideStop : maxZ, "e"),
  ];
}

/** Lote novo em volta das salas que já existem, com folga (o dono ajusta a medida depois). */
export function siteAround(rooms: readonly SiteRect[], sizeX: number, sizeZ: number): Pick<StationSite, "minX" | "minZ" | "sizeX" | "sizeZ"> {
  if (!rooms.length) return { minX: -Math.round(sizeX / 2), minZ: -Math.round(sizeZ / 2), sizeX, sizeZ };
  const centerX = (Math.min(...rooms.map((room) => room.minX)) + Math.max(...rooms.map((room) => room.maxX))) / 2;
  const centerZ = (Math.min(...rooms.map((room) => room.minZ)) + Math.max(...rooms.map((room) => room.maxZ))) / 2;
  return { minX: Math.round(centerX - sizeX / 2), minZ: Math.round(centerZ - sizeZ / 2), sizeX, sizeZ };
}

/** Cobertura no centro do lote (o galpão central da Alpha Garage fica assim). */
export function centeredCover(site: StationSite, sizeX: number, sizeZ: number): Pick<SiteCover, "minX" | "minZ" | "sizeX" | "sizeZ"> {
  const { minX, maxX, minZ, maxZ } = siteRect(site);
  return { minX: Math.round((minX + maxX - sizeX) / 2), minZ: Math.round((minZ + maxZ - sizeZ) / 2), sizeX, sizeZ };
}

/** Problemas do terreno que impedem gravar (RF-10, CB-3). Salas fora do lote são conferidas por quem tem as salas. */
export function siteProblems(site: StationSite): string[] {
  const problems: string[] = [];
  if (site.chamfer && (site.chamfer.size + (site.chamfer.setback ?? 0)) * 2 > Math.min(site.sizeX, site.sizeZ)) problems.push("O canto chanfrado ficou maior que o terreno.");
  const outlines = site.covers.map((cover) => coverOutline(cover, site));
  outlines.forEach((outline, index) => {
    if (outline.length < 3 || !outline.every((point) => isInsideLot(site, point.x, point.z))) problems.push(`A cobertura ${index + 1} passa do muro.`);
  });
  for (let first = 0; first < outlines.length; first++) {
    for (let second = first + 1; second < outlines.length; second++) {
      if (convexOverlap(outlines[first], outlines[second])) problems.push(`As coberturas ${first + 1} e ${second + 1} estão uma em cima da outra.`);
    }
  }
  return problems;
}
