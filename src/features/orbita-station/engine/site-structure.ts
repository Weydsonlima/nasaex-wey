// Terreno da planta livre em 3D (spec 0147): chão do lote, rua em volta, muro branco, zinco acima do muro, telhados de
// zinco e estrutura em perfil I. As contas (alturas, pilares) vêm de `layout/site-structure.ts`.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DEFAULT_BAND_HEIGHT_M, PILLAR_PROFILE, type SiteCover, type SiteGround, type SiteRect, type StationSite } from "../lib/site-settings";
import {
  clipPolygon,
  clipSpan,
  coverClips,
  coverHeights,
  coverOutline,
  coverPillars,
  coverRect,
  lotPolygon,
  pillarLinesAlongX,
  rectPolygon,
  roofHeightAt,
  siteStreetRect,
  type CoverClip,
  type SitePoint,
} from "../layout/site-structure";
import type { GateLayout, Obstacle } from "../layout/station-layout";
import { canvasTexture, litMaterial } from "./materials";
import { buildSigns } from "./site-signs";

/** Telhado que o motor deixa transparente quando o personagem está debaixo dele ou no mapa. */
export interface RoofVisual {
  rect: SiteRect;
  material: THREE.MeshStandardMaterial;
  opacity: number;
  /** Folga em volta do retângulo em que o telhado já some (cobertura aberta: 1 m; teto de contêiner: 0). */
  margin?: number;
}

export interface BuiltSite {
  obstacles: Obstacle[];
  roofs: RoofVisual[];
}

const GROUND_TOP = 0.24;
const GROUND_BOTTOM = -0.16;
const WALL_THICKNESS_M = 0.2;
const RIBS_PER_METER = 4;
/** Folga do pilar para quem anda: um pouco mais que meio perfil. */
const PILLAR_HALF_M = 0.12;
/** Viga e calha ficam abaixo da telha: encostadas nela, apareciam como riscos por cima do telhado. */
const UNDER_ROOF_GAP_M = 0.08;
const BEAM_HEIGHT_M = 0.3;
const RAFTER_DEPTH_M = 0.18;

/**
 * O piso da cobertura fica 8 mm acima do chão do lote e abaixo do piso das salas (0,25 m): mais alto, ele ficava na
 * mesma altura das marcações de vaga e as duas superfícies piscavam uma sobre a outra.
 */
const COVER_FLOOR_RAISE_M = 0.008;
/** Distância para dentro do muro em que se confere se há cobertura (os pilares de muro ficam a 0,3 m). */
const ZINC_PROBE_M = 0.3;

const GROUND_TILE_M: Record<SiteGround, number> = { gravel: 3, paving: 2, concrete: 4, grass: 4 };

/** Sorteio repetível: o chão fica igual toda vez que a estação abre. */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function groundTexture(ground: SiteGround): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const random = seededRandom(ground.length * 7919);
  const fill = (color: string) => {
    context.fillStyle = color;
    context.fillRect(0, 0, size, size);
  };
  if (ground === "gravel") {
    fill("#9d978d");
    for (let index = 0; index < 2600; index++) {
      const shade = 110 + Math.floor(random() * 110);
      context.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
      context.beginPath();
      context.ellipse(random() * size, random() * size, 1 + random() * 2.6, 1 + random() * 2, random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
  } else if (ground === "paving") {
    fill("#8e8f92");
    const brick = size / 8;
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        const shade = 150 + Math.floor(random() * 30);
        context.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
        const offset = row % 2 === 0 ? 0 : brick / 2;
        context.fillRect(((column * brick + offset) % size) + 1.5, row * brick + 1.5, brick - 3, brick - 3);
        if (offset > 0 && column === 7) context.fillRect(1.5, row * brick + 1.5, brick / 2 - 3, brick - 3);
      }
    }
  } else if (ground === "concrete") {
    fill("#b9b8b3");
    for (let index = 0; index < 1800; index++) {
      const shade = 160 + Math.floor(random() * 50);
      context.fillStyle = `rgba(${shade},${shade},${shade - 4},0.5)`;
      context.fillRect(random() * size, random() * size, 2, 2);
    }
    context.fillStyle = "#8f8e8a";
    context.fillRect(0, 0, size, 2);
    context.fillRect(0, 0, 2, size);
  } else {
    fill("#5d8f3d");
    for (let index = 0; index < 3000; index++) {
      const green = 110 + Math.floor(random() * 80);
      context.fillStyle = `rgb(${50 + Math.floor(random() * 40)},${green},${40 + Math.floor(random() * 30)})`;
      context.fillRect(random() * size, random() * size, 1.5, 3);
    }
  }
  return canvasTexture(canvas);
}

/** Uma onda da telha trapezoidal, repetida pelo UV. */
/** `isPainted`: chapa pintada, quase sem sombra na onda (a do zinco natural escurecia o branco para cinza). */
function corrugatedTexture(isPainted = false): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 4;
  const context = canvas.getContext("2d")!;
  const gradient = context.createLinearGradient(0, 0, 64, 0);
  const stops: [number, string][] = isPainted
    ? [[0, "#e2e2e2"], [0.18, "#ffffff"], [0.32, "#f6f6f6"], [0.5, "#f6f6f6"], [0.68, "#ececec"], [1, "#e2e2e2"]]
    : [[0, "#9aa1a8"], [0.18, "#e4e8ec"], [0.32, "#c9ced3"], [0.5, "#c9ced3"], [0.68, "#b3b9bf"], [1, "#9aa1a8"]];
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 4);
  return canvasTexture(canvas);
}

function ownedMaterial(parameters: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const material = litMaterial(parameters);
  if (parameters.map) material.userData.ownsMap = true;
  return material;
}

/** O ponto está dentro do polígono convexo, a pelo menos `margin` metros de cada borda. */
function isInsideConvex(polygon: readonly SitePoint[], point: SitePoint, margin: number): boolean {
  const sides = polygon.map((from, index) => {
    const to = polygon[(index + 1) % polygon.length];
    const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    return ((to.x - from.x) * (point.z - from.z) - (to.z - from.z) * (point.x - from.x)) / length;
  });
  return sides.every((side) => side >= margin) || sides.every((side) => side <= -margin);
}

/** Placa reta no chão com o desenho preso ao mundo (UV em metros ÷ tamanho do ladrilho). Os buracos são os fossos das docas. */
function addSlab(root: THREE.Group, polygon: readonly SitePoint[], top: number, bottom: number, material: THREE.Material, tileM: number, holes: readonly SiteRect[]) {
  const shape = new THREE.Shape(polygon.map((point) => new THREE.Vector2(point.x, -point.z)));
  holes.forEach((hole) => shape.holes.push(new THREE.Path(rectPolygon(hole).reverse().map((point) => new THREE.Vector2(point.x, -point.z)))));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bottom, 0);
  const uv = geometry.getAttribute("uv");
  for (let vertex = 0; vertex < uv.count; vertex++) uv.setXY(vertex, uv.getX(vertex) / tileM, uv.getY(vertex) / tileM);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  root.add(mesh);
}

/** Caixa entre dois pontos, só no trecho que fica do lado de dentro do corte da cobertura. */
function clippedBox(from: THREE.Vector3, to: THREE.Vector3, width: number, height: number, clips: readonly CoverClip[]): THREE.BufferGeometry[] {
  const span = clipSpan({ x: from.x, z: from.z }, { x: to.x, z: to.z }, clips);
  if (!span || (span[1] - span[0]) * from.distanceTo(to) < 0.2) return [];
  return [boxBetween(from.clone().lerp(to, span[0]), from.clone().lerp(to, span[1]), width, height)];
}

/** Caixa no mundo: começo e fim no piso (x, z), base e altura, largura para os lados. Vira geometria solta para mesclar. */
function boxBetween(from: THREE.Vector3, to: THREE.Vector3, width: number, height: number): THREE.BufferGeometry {
  const length = from.distanceTo(to);
  const geometry = new THREE.BoxGeometry(width, height, length).toNonIndexed();
  const holder = new THREE.Object3D();
  holder.position.copy(from).add(to).multiplyScalar(0.5);
  holder.lookAt(to);
  holder.updateMatrix();
  geometry.applyMatrix4(holder.matrix);
  return geometry;
}

/** Perfil I W 8" em pé, de 1 m de altura (escala no eixo y): mesas de 102 mm, altura de 203 mm. */
function pillarGeometry(): THREE.BufferGeometry {
  const halfWidth = PILLAR_PROFILE.width / 2;
  const halfDepth = PILLAR_PROFILE.depth / 2;
  const flange = PILLAR_PROFILE.flange;
  const halfWeb = PILLAR_PROFILE.web / 2;
  const shape = new THREE.Shape([
    new THREE.Vector2(-halfWidth, -halfDepth),
    new THREE.Vector2(halfWidth, -halfDepth),
    new THREE.Vector2(halfWidth, -halfDepth + flange),
    new THREE.Vector2(halfWeb, -halfDepth + flange),
    new THREE.Vector2(halfWeb, halfDepth - flange),
    new THREE.Vector2(halfWidth, halfDepth - flange),
    new THREE.Vector2(halfWidth, halfDepth),
    new THREE.Vector2(-halfWidth, halfDepth),
    new THREE.Vector2(-halfWidth, halfDepth - flange),
    new THREE.Vector2(-halfWeb, halfDepth - flange),
    new THREE.Vector2(-halfWeb, -halfDepth + flange),
    new THREE.Vector2(-halfWidth, -halfDepth + flange),
  ]);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Telhado: quadriláteros seguindo a altura de cada canto; a onda da telha corre ao longo da beira. */
function roofGeometry(cover: SiteCover, clips: readonly CoverClip[]): THREE.BufferGeometry {
  const rect = coverRect(cover);
  const isRidgeAlongX = cover.sizeX >= cover.sizeZ;
  const ribsAlongX = pillarLinesAlongX(cover);
  const strips: SiteRect[] =
    cover.roof === "gable"
      ? isRidgeAlongX
        ? [
            { ...rect, maxZ: (rect.minZ + rect.maxZ) / 2 },
            { ...rect, minZ: (rect.minZ + rect.maxZ) / 2 },
          ]
        : [
            { ...rect, maxX: (rect.minX + rect.maxX) / 2 },
            { ...rect, minX: (rect.minX + rect.maxX) / 2 },
          ]
      : [rect];
  const positions: number[] = [];
  const uvs: number[] = [];
  strips.forEach((strip) => {
    const corners = clipPolygon(rectPolygon(strip), clips);
    const point = (corner: SitePoint) => [corner.x, roofHeightAt(cover, corner.x, corner.z), corner.z];
    const uvOf = (corner: SitePoint) => (ribsAlongX ? [corner.x * RIBS_PER_METER, corner.z] : [corner.z * RIBS_PER_METER, corner.x]);
    for (let index = 1; index < corners.length - 1; index++) {
      [corners[0], corners[index], corners[index + 1]].forEach((corner) => {
        positions.push(...point(corner));
        uvs.push(...uvOf(corner));
      });
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Peças de aço de uma cobertura: pilares, viga em cada linha, terças nas estações dos pilares e calha na beira baixa. */
function coverSteel(cover: SiteCover, site: StationSite, pillar: THREE.BufferGeometry, obstacles: Obstacle[]): THREE.BufferGeometry[] {
  const rect = coverRect(cover);
  const pillars = coverPillars(cover, site);
  const pieces: THREE.BufferGeometry[] = [];
  const linesAlongX = pillarLinesAlongX(cover);
  const clips = coverClips(cover, site);
  pillars.forEach((point) => {
    const top = roofHeightAt(cover, point.x, point.z) - BEAM_HEIGHT_M - UNDER_ROOF_GAP_M;
    const geometry = pillar.clone();
    geometry.scale(1, top - GROUND_TOP, 1);
    if (!linesAlongX) geometry.rotateY(Math.PI / 2);
    geometry.translate(point.x, GROUND_TOP, point.z);
    pieces.push(geometry.toNonIndexed());
    obstacles.push({ x: point.x, z: point.z, halfWidth: PILLAR_HALF_M, halfDepth: PILLAR_HALF_M });
  });
  const lineKey = (point: SitePoint) => (linesAlongX ? point.z : point.x);
  const lines = [...new Set(pillars.map(lineKey))];
  lines.forEach((line) => {
    const onLine = pillars.filter((point) => lineKey(point) === line);
    const height = roofHeightAt(cover, onLine[0].x, onLine[0].z) - BEAM_HEIGHT_M / 2 - UNDER_ROOF_GAP_M;
    const from = linesAlongX ? new THREE.Vector3(rect.minX + 0.3, height, line) : new THREE.Vector3(line, height, rect.minZ + 0.3);
    const to = linesAlongX ? new THREE.Vector3(rect.maxX - 0.3, height, line) : new THREE.Vector3(line, height, rect.maxZ - 0.3);
    pieces.push(...clippedBox(from, to, 0.14, BEAM_HEIGHT_M, clips));
  });
  // Terças de borda a borda, logo abaixo da telha, em cada estação de pilar (na duas águas, quebradas na cumeeira).
  const stations = [...new Set(pillars.map((point) => (linesAlongX ? point.x : point.z)))];
  const acrossStops = (): number[] => {
    const [from, to] = linesAlongX ? [rect.minZ, rect.maxZ] : [rect.minX, rect.maxX];
    return cover.roof === "gable" ? [from, (from + to) / 2, to] : [from, to];
  };
  stations.forEach((station) => {
    const stops = acrossStops().map((across) => {
      const x = linesAlongX ? station : across;
      const z = linesAlongX ? across : station;
      return new THREE.Vector3(x, roofHeightAt(cover, x, z) - RAFTER_DEPTH_M / 2 - UNDER_ROOF_GAP_M, z);
    });
    for (let index = 0; index < stops.length - 1; index++) pieces.push(...clippedBox(stops[index], stops[index + 1], 0.1, RAFTER_DEPTH_M, clips));
  });
  return pieces;
}

/** Calhas nas beiras baixas, cumeeira na duas águas. */
function coverTrim(cover: SiteCover, clips: readonly CoverClip[]): THREE.BufferGeometry[] {
  const rect = coverRect(cover);
  const { eave, top } = coverHeights(cover);
  const along = (fixed: number, isAlongX: boolean, height: number, width: number, depth: number) =>
    isAlongX
      ? clippedBox(new THREE.Vector3(rect.minX, height, fixed), new THREE.Vector3(rect.maxX, height, fixed), width, depth, clips)
      : clippedBox(new THREE.Vector3(fixed, height, rect.minZ), new THREE.Vector3(fixed, height, rect.maxZ), width, depth, clips);
  if (cover.roof === "gable") {
    const isRidgeAlongX = cover.sizeX >= cover.sizeZ;
    const [low, high] = isRidgeAlongX ? [rect.minZ, rect.maxZ] : [rect.minX, rect.maxX];
    return [...along(low, isRidgeAlongX, eave - 0.07 - UNDER_ROOF_GAP_M, 0.16, 0.14), ...along(high, isRidgeAlongX, eave - 0.07 - UNDER_ROOF_GAP_M, 0.16, 0.14), ...along((low + high) / 2, isRidgeAlongX, top + 0.04, 0.3, 0.06)];
  }
  const lowEdge = { n: rect.maxZ, s: rect.minZ, w: rect.maxX, e: rect.minX }[cover.highSide ?? "n"];
  const isAlongX = cover.highSide === "n" || cover.highSide === "s" || !cover.highSide;
  return along(lowEdge, isAlongX, eave - 0.07 - UNDER_ROOF_GAP_M, 0.16, 0.14);
}

/**
 * Zinco entre o topo do muro e o telhado (RF-4): em cada trecho do muro (lados do lote e paredes do recuo da
 * entrada) que tem a cobertura logo por dentro, uma chapa da altura do muro até a altura do telhado.
 */
function zincAboveWall(cover: SiteCover, site: StationSite, face: "outer" | "inner" = "outer"): THREE.BufferGeometry[] {
  const rect = coverRect(cover);
  const polygon = lotPolygon(site);
  return polygon.flatMap((start, index) => {
    const end = polygon[(index + 1) % polygon.length];
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    if (length < 0.5) return [];
    const directionX = (end.x - start.x) / length;
    const directionZ = (end.z - start.z) / length;
    // O contorno roda no sentido horário: o lado de dentro fica à direita de quem anda por ele.
    const inwardX = -directionZ;
    const inwardZ = directionX;
    const probeX = start.x + inwardX * ZINC_PROBE_M;
    const probeZ = start.z + inwardZ * ZINC_PROBE_M;
    let from = 0;
    let to = length;
    const narrow = (origin: number, direction: number, min: number, max: number) => {
      if (Math.abs(direction) < 1e-9) {
        if (origin < min || origin > max) to = -1;
        return;
      }
      const first = (min - origin) / direction;
      const second = (max - origin) / direction;
      from = Math.max(from, Math.min(first, second));
      to = Math.min(to, Math.max(first, second));
    };
    narrow(probeX, directionX, rect.minX, rect.maxX);
    narrow(probeZ, directionZ, rect.minZ, rect.maxZ);
    if (to - from < 0.5) return [];
    // No canto onde dois telhados se encontram, cada cobertura fecha só o trecho do muro que é dela.
    const probeAt = (distance: number) => ({ x: probeX + directionX * distance, z: probeZ + directionZ * distance });
    const kept = clipSpan(probeAt(from), probeAt(to), coverClips(cover, site));
    if (!kept) return [];
    [from, to] = [from + (to - from) * kept[0], from + (to - from) * kept[1]];
    if (to - from < 0.5) return [];
    const span = to - from;
    const pointAt = (distance: number) => ({ x: start.x + directionX * (from + distance), z: start.z + directionZ * (from + distance) });
    const heightAt = (distance: number) => {
      const point = pointAt(distance);
      return roofHeightAt(cover, point.x + inwardX * 0.01, point.z + inwardZ * 0.01);
    };
    const samples = [0, 0.25, 0.5, 0.75, 1].map((ratio) => span * ratio);
    const outline = [new THREE.Vector2(0, site.wallHeight), new THREE.Vector2(span, site.wallHeight), ...[...samples].reverse().map((distance) => new THREE.Vector2(distance, heightAt(distance)))];
    if (outline.slice(2).every((point) => point.y <= site.wallHeight + 0.05)) return [];
    const geometry = new THREE.ShapeGeometry(new THREE.Shape(outline));
    const uv = geometry.getAttribute("uv");
    for (let vertex = 0; vertex < uv.count; vertex++) uv.setXY(vertex, uv.getX(vertex) * RIBS_PER_METER, uv.getY(vertex));
    const origin = pointAt(0);
    const holder = new THREE.Object3D();
    // A chapa de fora fica na face externa do muro; a de dentro (pintada), 2 cm para dentro dela.
    const shift = face === "outer" ? -WALL_THICKNESS_M / 2 : -WALL_THICKNESS_M / 2 + 0.02;
    holder.position.set(origin.x + inwardX * shift, 0, origin.z + inwardZ * shift);
    holder.rotation.y = Math.atan2(-directionZ, directionX);
    holder.updateMatrix();
    geometry.applyMatrix4(holder.matrix);
    return [geometry.toNonIndexed()];
  });
}

/** Muro do lote com os vãos dos portões, cada lado e o chanfro. */
function wallPieces(site: StationSite, gates: readonly GateLayout[]): { walls: THREE.BufferGeometry[]; bands: THREE.BufferGeometry[] } {
  const polygon = lotPolygon(site);
  const pieces: THREE.BufferGeometry[] = [];
  const bands: THREE.BufferGeometry[] = [];
  const bandHeight = site.paint?.band ? Math.min(site.wallHeight, site.paint.bandHeight ?? DEFAULT_BAND_HEIGHT_M) : 0;
  polygon.forEach((from, index) => {
    const to = polygon[(index + 1) % polygon.length];
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const directionX = (to.x - from.x) / length;
    const directionZ = (to.z - from.z) / length;
    // O contorno roda no sentido horário: o lado de fora fica à esquerda de quem anda por ele.
    const outX = directionZ;
    const outZ = -directionX;
    const openings = gates
      .flatMap((gate) => {
        const along = (gate.x - from.x) * directionX + (gate.z - from.z) * directionZ;
        const across = (gate.x - from.x) * outX + (gate.z - from.z) * outZ;
        return Math.abs(across) < 0.5 && along > 0 && along < length ? [[along - gate.width / 2 - 0.2, along + gate.width / 2 + 0.2] as const] : [];
      })
      .sort((first, second) => first[0] - second[0]);
    let start = -0.1;
    [...openings, [length + 0.1, length + 0.1] as const].forEach(([openFrom, openTo]) => {
      if (openFrom - start > 0.1) {
        const shift = (distance: number) =>
          new THREE.Vector3(from.x + directionX * distance + outX * (WALL_THICKNESS_M / 2), 0, from.z + directionZ * distance + outZ * (WALL_THICKNESS_M / 2));
        const begin = shift(start);
        const end = shift(openFrom);
        const wallHeight = site.wallHeight;
        pieces.push(boxBetween(begin.clone().setY(wallHeight / 2 + 0.1), end.clone().setY(wallHeight / 2 + 0.1), WALL_THICKNESS_M, wallHeight));
        // Faixa de pintura na parte de baixo: um pouco mais grossa que o muro, para aparecer por dentro e por fora.
        if (bandHeight > 0) bands.push(boxBetween(begin.clone().setY(bandHeight / 2 + 0.1), end.clone().setY(bandHeight / 2 + 0.1), WALL_THICKNESS_M + 0.03, bandHeight));
      }
      start = openTo;
    });
  });
  return { walls: pieces, bands };
}

function addMerged(root: THREE.Group, pieces: THREE.BufferGeometry[], material: THREE.Material, castShadow = true) {
  if (!pieces.length) return;
  const geometry = mergeGeometries(pieces.map((piece) => (piece.index ? piece.toNonIndexed() : piece)), false);
  pieces.forEach((piece) => piece.dispose());
  if (!geometry) return;
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  root.add(mesh);
}

/**
 * Monta o chão, o muro e as coberturas do terreno. O casco por baixo, os fossos das docas e os portões continuam com
 * `build-structure.ts`, que já sabe desviar dos fossos.
 */
export function buildSite(root: THREE.Group, site: StationSite, gates: readonly GateLayout[], pits: readonly SiteRect[]): BuiltSite {
  addSlab(root, lotPolygon(site), GROUND_TOP, GROUND_BOTTOM, ownedMaterial({ map: groundTexture(site.ground), roughness: 0.95 }), GROUND_TILE_M[site.ground], pits);
  // A rua fica 3 cm abaixo do lote: debaixo dele ela não aparece e não pisca.
  addSlab(root, rectPolygon(siteStreetRect(site)), GROUND_TOP - 0.03, GROUND_BOTTOM - 0.01, ownedMaterial({ map: groundTexture("paving"), roughness: 0.9 }), GROUND_TILE_M.paving, pits);

  const wall = wallPieces(site, gates);
  addMerged(root, wall.walls, ownedMaterial({ color: site.paint?.wall ?? "#f3f2ee", roughness: 0.85 }));
  if (site.paint?.band) addMerged(root, wall.bands, ownedMaterial({ color: site.paint.band, roughness: 0.8 }));
  const zincTexture = corrugatedTexture();
  const zincWall = ownedMaterial({ color: "#d9dde1", map: zincTexture, metalness: 0.55, roughness: 0.45, side: THREE.DoubleSide });
  // Com padrão de pintura, o fechamento acima do muro é pintado só por dentro: por fora continua zinco natural.
  const zincInside = site.paint ? ownedMaterial({ color: site.paint.wall, map: corrugatedTexture(true), metalness: 0.05, roughness: 0.75, side: THREE.DoubleSide }) : null;
  const zincInsidePieces: THREE.BufferGeometry[] = [];
  const steel = ownedMaterial({ color: "#3b4148", metalness: 0.55, roughness: 0.45 });
  const trim = ownedMaterial({ color: "#8d949b", metalness: 0.5, roughness: 0.4 });

  const obstacles: Obstacle[] = [];
  const roofs: RoofVisual[] = [];
  const pillar = pillarGeometry();
  const steelPieces: THREE.BufferGeometry[] = [];
  const trimPieces: THREE.BufferGeometry[] = [];
  const zincPieces: THREE.BufferGeometry[] = [];
  const floorMaterials = new Map<SiteGround, THREE.MeshStandardMaterial>();
  site.covers.forEach((cover) => {
    if (cover.floor && cover.floor !== site.ground) {
      // Piso da cobertura um pouco acima do chão do lote, para não piscar junto com ele.
      // `polygonOffset`: com só 8 mm de diferença, garante que o piso da cobertura ganhe do chão do lote de longe.
      const material =
        floorMaterials.get(cover.floor) ?? ownedMaterial({ map: groundTexture(cover.floor), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      floorMaterials.set(cover.floor, material);
      const outline = coverOutline(cover, site);
      // Fosso (doca ou valeta) que cabe inteiro debaixo da cobertura fura o piso dela também.
      const holes = pits.filter((pit) => rectPolygon(pit).every((corner) => isInsideConvex(outline, corner, 0.05)));
      addSlab(root, outline, GROUND_TOP + COVER_FLOOR_RAISE_M, GROUND_TOP - 0.02, material, GROUND_TILE_M[cover.floor], holes);
    }
    steelPieces.push(...coverSteel(cover, site, pillar, obstacles));
    trimPieces.push(...coverTrim(cover, coverClips(cover, site)));
    if (site.zincToRoof) zincPieces.push(...zincAboveWall(cover, site));
    if (site.zincToRoof && zincInside) zincInsidePieces.push(...zincAboveWall(cover, site, "inner"));
    // Um material por telhado: o motor deixa só aquele transparente quando o personagem entra debaixo dele.
    const material = ownedMaterial({ color: "#d9dde1", map: zincTexture.clone(), metalness: 0.55, roughness: 0.45, side: THREE.DoubleSide, transparent: true });
    material.map!.needsUpdate = true;
    const mesh = new THREE.Mesh(roofGeometry(cover, coverClips(cover, site)), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    roofs.push({ rect: coverRect(cover), material, opacity: 1 });
  });
  pillar.dispose();
  addMerged(root, steelPieces, steel);
  addMerged(root, trimPieces, trim);
  addMerged(root, zincPieces, zincWall);
  if (zincInside) addMerged(root, zincInsidePieces, zincInside, false);
  obstacles.push(...buildSigns(root, site));
  return { obstacles, roofs };
}
