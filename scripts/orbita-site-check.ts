// Verificação dos critérios de aceite da spec 0147 (planta do terreno). Rodar: pnpm tsx scripts/orbita-site-check.ts
import { centeredCover, chamferLine, convexOverlap, coverOutline, lotPolygon, coverHeights, coverPillars, isInsideLot, isRectInsideLot, pillarStations, ringCovers, rectsOverlap, coverRect } from "../src/features/orbita-station/layout/site-structure";
import { floorAt, resolveLayout } from "../src/features/orbita-station/layout/station-layout";
import { stationRoomsSchema, type StationRooms } from "../src/features/orbita-station/lib/station-settings";
import type { SiteCover, StationSite } from "../src/features/orbita-station/lib/site-settings";

let failures = 0;
function check(id: string, isOk: boolean, detail: string) {
  if (!isOk) failures++;
  console.log(`${isOk ? "PASSOU" : "FALHOU"} ${id} — ${detail}`);
}
const near = (first: number, second: number) => Math.abs(first - second) < 0.011;

const site: StationSite = { minX: 0, minZ: 0, sizeX: 69, sizeZ: 59, ground: "gravel", wallHeight: 3, zincToRoof: true, chamfer: { corner: "se", size: 5 }, covers: [] };
const ring = ringCovers(site, 7);
const shed: SiteCover = ring[0];
const central: SiteCover = { ...centeredCover(site, 35, 15), roof: "gable", eaveHeight: 4.5, slopePercent: 10 };
const alphaSite: StationSite = { ...site, covers: [...ring, central] };
const terminal = { kind: "terminal" as const, size: "m" as const, plan: { minX: 20, minZ: 10, sizeX: 10, sizeZ: 10, door: "s" as const } };
const rows: StationRooms = { mode: "free", top: [terminal], bottom: [], gates: [{ side: "chamfer", offset: 0, use: "both", width: 6 }], site: alphaSite };

const layout = resolveLayout("completo", {}, rows);
check("CA-1", layout.bounds.minX === 0 && layout.bounds.maxX === 69 && layout.bounds.minZ === 0 && layout.bounds.maxZ === 59 && layout.site?.ground === "gravel", "lote de 69 × 59 m vira o terreno, com brita");

const gate = layout.gates[0];
check(
  "CA-2",
  !!gate && near(gate.x, 66.5) && near(gate.z, 56.5) && near(gate.outX, Math.SQRT1_2) && gate.width === 6 && floorAt(layout, 64, 54) === "ground" && floorAt(layout, 68.5, 58.5) === "ground" && floorAt(layout, 69, 30) === null,
  "portão de 6 m no meio do chanfro, virado para fora; o canto cortado é rua e o muro barra",
);

const ringSite: StationSite = { ...site, covers: ring };
const ringOutlines = ring.map((cover) => coverOutline(cover, ringSite));
const ringOverlaps = ringOutlines.some((first, index) => ringOutlines.slice(index + 1).some((second) => convexOverlap(first, second)));
const topOutline = ringOutlines[0];
const isMitered = topOutline.some((point) => near(point.x, 7) && near(point.z, 7)) && topOutline.some((point) => near(point.x, 62) && near(point.z, 7)) && topOutline.some((point) => near(point.x, 0) && near(point.z, 0));
const cut = chamferLine(site)!;
const bottomBand = ring.find((cover) => cover.highSide === "s")!;
const reachesGate = near(bottomBand.minX + bottomBand.sizeX, cut.to.x) && ring.every((cover) => isRectInsideLot(site, coverRect(cover)));
check("CA-3", ring.length === 4 && ring.every((cover) => cover.roof === "shed") && !ringOverlaps && reachesGate && isMitered, "4 coberturas de uma água de 7 m, sem sobrepor; nos cantos se encontram na diagonal; a de baixo chega na ponta do portão");

const shedHeights = coverHeights(shed);
check("CA-4", near(shedHeights.eave, 4.5) && near(shedHeights.top, 5.2) && shed.highSide === "n", `uma água de 7 m: beira ${shedHeights.eave} m, junto ao muro ${shedHeights.top} m`);

const gableHeights = coverHeights(central);
check("CA-5", near(gableHeights.top, 5.25) && central.sizeX === 35, `galpão 35 × 15 m: cumeeira ${gableHeights.top} m ao longo dos 35 m`);

const centralPillars = coverPillars(central, alphaSite);
const lines = [...new Set(centralPillars.map((point) => point.z))].sort((first, second) => first - second);
const firstLine = centralPillars.filter((point) => point.z === lines[0]).map((point) => point.x);
const spans = firstLine.slice(1).map((x, index) => x - firstLine[index]);
check(
  "CA-6",
  centralPillars.length === 36 && lines.length === 4 && near(lines[1] - lines[0], 4) && near(lines[0] - central.minZ, 1.5) && spans.every((span) => near(span, 4)) && near(firstLine[0] - central.minX, 1.5),
  `galpão central: ${centralPillars.length} pilares em malha, ${lines.length} linhas a ${lines[1] - lines[0]} m, vãos de ${spans[0]} m`,
);

const sixtyFour = pillarStations(0, 64 + 3);
const ten = pillarStations(0, 10 + 3);
const maxSpan = (stations: number[]) => Math.max(...stations.slice(1).map((station, index) => station - stations[index]));
check("CA-7", sixtyFour.length === 17 && near(maxSpan(sixtyFour), 4) && ten.length === 4 && near(maxSpan(ten), 10 / 3), "linha de 64 m: 17 pilares a 4 m; linha de 10 m: vãos de 3,33 m");

const oldRows: StationRooms = { mode: "free", top: [terminal], bottom: [], gates: [{ side: "s", offset: 0, use: "both" }] };
const oldLayout = resolveLayout("completo", {}, oldRows);
check("CA-8", oldLayout.site === null && oldLayout.bounds.minX === 16 && oldLayout.bounds.maxX === 34 && oldLayout.gates[0]?.width === 4, "estação sem terreno: terreno pelas salas e portão de 4 m, como antes");

const huge = stationRoomsSchema.safeParse({ ...rows, site: { ...alphaSite, sizeX: 500 } });
const manyCovers = stationRoomsSchema.safeParse({ ...rows, site: { ...alphaSite, covers: Array.from({ length: 200 }, () => central) } });
check("CA-10", !huge.success && !manyCovers.success && stationRoomsSchema.safeParse(rows).success, "lote de 500 m e 200 coberturas são recusados; a planta da Alpha Garage passa");

const bigGate = stationRoomsSchema.safeParse({ ...rows, gates: [{ side: "chamfer", offset: 0, use: "both", width: 8 }] });
check("CB-6", !bigGate.success && bigGate.error.issues.some((issue) => issue.message.includes("não cabe")), "portão maior que o chanfro é recusado");

const overlapping = stationRoomsSchema.safeParse({ ...rows, site: { ...alphaSite, covers: [central, central] } });
check("CB-3", !overlapping.success, "duas coberturas uma em cima da outra são recusadas");

const roomOutside = stationRoomsSchema.safeParse({ ...rows, top: [{ ...terminal, plan: { ...terminal.plan, minX: 65 } }] });
check("RF-10", !roomOutside.success && isInsideLot(alphaSite, 34, 29), "sala fora do muro é recusada");

const setBackSite: StationSite = { ...site, chamfer: { corner: "se", size: 4.24, setback: 7 }, covers: [] };
const setBackRing = ringCovers(setBackSite, 7);
const setBackRows: StationRooms = { ...rows, site: { ...setBackSite, covers: [...setBackRing, { ...central, floor: "concrete" }] } };
const setBackGate = resolveLayout("completo", {}, setBackRows).gates[0];
const bottomOutline = coverOutline(setBackRing.find((cover) => cover.highSide === "s")!, setBackSite);
const parsedSetBack = stationRoomsSchema.safeParse(setBackRows);
check(
  "CA-11",
  lotPolygon(setBackSite).length === 7 &&
    !!setBackGate && near(setBackGate.x, 59.88) && near(setBackGate.z, 49.88) && setBackGate.width === 6 &&
    !isInsideLot(setBackSite, 64, 55) && isInsideLot(setBackSite, 58, 48) && isInsideLot(setBackSite, 56, 57) && isInsideLot(setBackSite, 67, 46) && !isInsideLot(setBackSite, 60, 57) && !isInsideLot(setBackSite, 67, 50) &&
    bottomOutline.some((point) => near(point.x, 57.76) && near(point.z, 52)) && bottomOutline.some((point) => near(point.x, 57.76) && near(point.z, 59)) &&
    parsedSetBack.success,
  `portão de 6 m para dentro, entre as pontas retas das duas coberturas${parsedSetBack.success ? "" : ` (${parsedSetBack.error.issues.map((issue) => issue.message).join("; ")})`}`,
);

const setBackLayout = resolveLayout("completo", {}, setBackRows);
const noTerminal = stationRoomsSchema.safeParse({ ...setBackRows, top: [], spawn: { x: 55, z: 45 } });
const noArrival = stationRoomsSchema.safeParse({ ...setBackRows, top: [] });
const spawnOnWall = stationRoomsSchema.safeParse({ ...setBackRows, top: [], spawn: { x: 69, z: 20 } });
check(
  "CA-13",
  floorAt(setBackLayout, 60, 50) === "ground" && floorAt(setBackLayout, 64, 55) === "ground" && floorAt(setBackLayout, 73, 63) === "ground" && floorAt(setBackLayout, 76, 30) === null && floorAt(setBackLayout, 69, 20) === null && floorAt(setBackLayout, 61.9, 47.9) === null,
  "o personagem atravessa o vão do portão e anda pela rua até a borda; o muro e o batente continuam barrando",
);
check(
  "CA-14",
  noTerminal.success && !noArrival.success && !spawnOnWall.success && noTerminal.success && resolveLayout("completo", {}, noTerminal.data).spawn?.x === 55,
  "com ponto de chegada, a estação dispensa o Terminal; sem os dois, é recusada; ponto em cima do muro é recusado",
);

if (failures) {
  console.log(`\n${failures} critério(s) falharam.`);
  process.exit(1);
}
console.log("\nTodos os critérios passaram.");
