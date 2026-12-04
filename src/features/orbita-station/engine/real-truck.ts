// Caminhão no tamanho real (spec wms-p2b, seção Órbita): cabine baixada na frente e baú desenhado na medida interna do
// tipo, com as portas traseiras abertas. A traseira fica em z = 0 e a frente aponta para +z, para encostar de ré na doca.
import * as THREE from "three";
import type { TruckDimensions } from "../lib/truck-dimensions";
import { glowMaterial, litMaterial } from "./materials";
import type { CabTemplate, MeshPart } from "./truck-cabs";

const WALL_M = 0.05;
const FLOOR_M = 0.12;
const CAB_GAP_M = 0.12;
const RIB_SPACING_M = 0.7;
/** Distância do pino-rei até a frente da carreta. */
const KINGPIN_M = 1.2;
const AXLE_SPACING_M = 1.3;

export interface TruckKit {
  box: THREE.BoxGeometry;
  body: THREE.Material;
  rib: THREE.Material;
  floor: THREE.Material;
  chassis: THREE.Material;
  tailLight: THREE.Material;
}

export function createTruckKit(): TruckKit {
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    body: litMaterial({ color: 0xeef0f4, roughness: 0.6 }),
    rib: litMaterial({ color: 0xc9cdd6, roughness: 0.6 }),
    floor: litMaterial({ color: 0x8a6a48, roughness: 0.9 }),
    chassis: litMaterial({ color: 0x2b2d33, roughness: 0.7, metalness: 0.3 }),
    tailLight: glowMaterial({ color: 0xff3b30 }),
  };
}

export function disposeTruckKit(kit: TruckKit) {
  kit.box.dispose();
  [kit.body, kit.rib, kit.floor, kit.chassis, kit.tailLight].forEach((material) => material.dispose());
}

/** Caixa com o centro em (x, y, z). */
function addBox(group: THREE.Object3D, kit: TruckKit, material: THREE.Material, size: [number, number, number], center: [number, number, number]) {
  const mesh = new THREE.Mesh(kit.box, material);
  mesh.scale.set(...size);
  mesh.position.set(...center);
  mesh.castShadow = true;
  mesh.userData.sharesGeometry = true;
  group.add(mesh);
  return mesh;
}

function addParts(group: THREE.Object3D, parts: MeshPart[], scale: number, position: [number, number, number]) {
  const holder = new THREE.Group();
  parts.forEach((part) => {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = true;
    mesh.userData.sharesGeometry = true;
    holder.add(mesh);
  });
  holder.scale.setScalar(scale);
  holder.position.set(...position);
  group.add(holder);
  return holder;
}

/** Centros dos eixos traseiros, a partir da traseira, num caminhão com baú do comprimento dado. */
function rearAxleCenters(count: number, bodyLength: number, isTrailer: boolean): number[] {
  const groupCenter = isTrailer ? 1.2 + ((count - 1) * AXLE_SPACING_M) / 2 + 0.6 : bodyLength * 0.3;
  return Array.from({ length: count }, (_, index) => groupCenter + (index - (count - 1) / 2) * AXLE_SPACING_M);
}

export interface BuiltTruck {
  root: THREE.Group;
  length: number;
  height: number;
}

/** `cargoFloorY`: altura do piso do baú acima do chão, a mesma da doca, em todos os tipos. */
export function buildRealTruck(dimensions: TruckDimensions, cab: CabTemplate, kit: TruckKit, cargoFloorY: number): BuiltTruck {
  const root = new THREE.Group();
  const scale = dimensions.overallWidthM / Math.max(cab.width, 0.01);
  const wheelDiameter = cab.wheelDiameter * scale;
  const isTrailer = dimensions.cab === "tractor";
  const deckY = cargoFloorY - FLOOR_M;
  const outerWidth = dimensions.bodyWidthM + WALL_M * 2;
  const outerLength = dimensions.bodyLengthM + WALL_M;
  const outerHeight = dimensions.bodyHeightM + WALL_M;
  const floorTop = deckY + FLOOR_M;
  const roofY = floorTop + outerHeight;

  // Baú: piso, teto, laterais e frente. A traseira fica aberta (portas abertas na doca).
  addBox(root, kit, kit.floor, [outerWidth, FLOOR_M, outerLength], [0, deckY + FLOOR_M / 2, outerLength / 2]);
  addBox(root, kit, kit.body, [outerWidth, WALL_M, outerLength], [0, roofY - WALL_M / 2, outerLength / 2]);
  [-1, 1].forEach((side) => addBox(root, kit, kit.body, [WALL_M, outerHeight, outerLength], [side * (outerWidth / 2 - WALL_M / 2), floorTop + outerHeight / 2, outerLength / 2]));
  addBox(root, kit, kit.body, [outerWidth, outerHeight, WALL_M], [0, floorTop + outerHeight / 2, outerLength - WALL_M / 2]);
  // Nervuras nas laterais e moldura da porta.
  const ribCount = Math.max(1, Math.floor(outerLength / RIB_SPACING_M));
  for (let rib = 1; rib < ribCount; rib++) {
    const ribZ = (rib * outerLength) / ribCount;
    [-1, 1].forEach((side) => addBox(root, kit, kit.rib, [0.03, outerHeight, 0.07], [side * (outerWidth / 2 + 0.015), floorTop + outerHeight / 2, ribZ]));
  }
  [-1, 1].forEach((side) => addBox(root, kit, kit.rib, [0.09, outerHeight + 0.04, 0.09], [side * (outerWidth / 2 - 0.02), floorTop + outerHeight / 2, 0.04]));
  addBox(root, kit, kit.rib, [outerWidth + 0.04, 0.12, 0.09], [0, roofY - 0.04, 0.04]);
  // Portas abertas, dobradas contra as laterais, com as barras de trava à mostra.
  const doorWidth = outerWidth / 2;
  [-1, 1].forEach((side) => {
    addBox(root, kit, kit.rib, [0.05, outerHeight - 0.08, doorWidth], [side * (outerWidth / 2 + 0.08), floorTop + outerHeight / 2, doorWidth / 2 + 0.02]);
    [0.3, 0.7].forEach((fraction) => addBox(root, kit, kit.chassis, [0.04, outerHeight - 0.2, 0.05], [side * (outerWidth / 2 + 0.13), floorTop + outerHeight / 2, 0.02 + doorWidth * fraction]));
  });
  // Para-choque, lanternas e longarinas.
  addBox(root, kit, kit.chassis, [outerWidth - 0.2, 0.12, 0.1], [0, deckY - 0.25, -0.02]);
  [-1, 1].forEach((side) => addBox(root, kit, kit.tailLight, [0.18, 0.08, 0.03], [side * (outerWidth / 2 - 0.25), deckY - 0.08, -0.02]));
  const railTop = deckY;
  const railLength = isTrailer ? outerLength - 0.2 : outerLength + CAB_GAP_M + cab.frontAxleZ * scale;
  // Nos leves o baú fica mais alto que as rodas: a longarina desce até elas, sem baú flutuando.
  const railHeight = Math.max(0.22, deckY - wheelDiameter + 0.1);
  [-0.45, 0.45].forEach((railX) => addBox(root, kit, kit.chassis, [0.12, railHeight, railLength], [railX, railTop - railHeight / 2, 0.1 + railLength / 2]));

  rearAxleCenters(dimensions.rearAxles, outerLength, isTrailer).forEach((axleZ) => addParts(root, cab.rearWheel, scale, [0, 0, axleZ]));

  const cabZ = isTrailer ? outerLength - KINGPIN_M - cab.fifthWheelZ * scale : outerLength + CAB_GAP_M;
  addParts(root, cab.cab, scale, [0, 0, cabZ]);
  addParts(root, cab.frontWheel, scale, [0, 0, cabZ]);
  if (!isTrailer) {
    // Bitruck: o segundo eixo dianteiro vai logo atrás do primeiro.
    for (let extra = 1; extra < dimensions.frontAxles; extra++) addParts(root, cab.frontWheel, scale, [0, 0, cabZ - extra * AXLE_SPACING_M]);
  } else {
    // Pés de apoio da carreta, à frente do cavalo.
    [-0.7, 0.7].forEach((legX) => addBox(root, kit, kit.chassis, [0.1, deckY - 0.1, 0.1], [legX, (deckY - 0.1) / 2, outerLength - KINGPIN_M - 1.6]));
  }

  const length = Math.max(outerLength, cabZ + cab.length * scale);
  return {
    root,
    length,
    height: Math.max(roofY, cab.height * scale),
  };
}
