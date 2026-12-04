// Veículos e cargas da sala de Produção (spec 0131): Car Kit da Kenney (CC0), baixado só quando a estação tem uma sala
// de Produção. A carroceria é pintada na cor do checklist trocando a célula dela na paleta, com o mesmo degradê.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VEHICLE_MODELS, type VehicleModel } from "../lib/station-settings";
import { litMaterial } from "./materials";

export { VEHICLE_MODELS, type VehicleModel };

const VEHICLES_URL = "/orbita-station/models/vehicles";
const PALETTE_COLUMNS = 8;
const PALETTE_ROWS = 4;

export interface VehicleTemplate {
  root: THREE.Group;
  /** Medidas depois da escala, com a frente apontando para +z. */
  width: number;
  length: number;
  height: number;
  bodyCell: number | null;
  /** Modelo realista (materiais próprios, sem a paleta do Car Kit): a pintura é a malha chamada "body". */
  isRealistic: boolean;
  /** Cor original da pintura do modelo realista. */
  paintColor: string | null;
}

/**
 * Modelos realistas por tipo: GLB do Sketchfab (ver CREDITS.txt) com textura e materiais próprios, frente em +z. Não
 * passam pela paleta do Car Kit nem recebem a cor do cartão (a pintura está na textura). Os tipos fora desta lista
 * seguem com o Car Kit; picape e ônibus só existem aqui.
 */
const REALISTIC_FILES: Partial<Record<VehicleModel, string>> = {
  sedan: "real/sedan.glb",
  "hatchback-sports": "real/hatchback.glb",
  suv: "real/suv.glb",
  pickup: "real/pickup.glb",
  van: "real/van.glb",
  truck: "real/truck.glb",
  delivery: "real/delivery.glb",
  bus: "real/bus.glb",
  tow: "real/tow.glb",
};

/**
 * Comprimento de cada tipo no mundo, em metros: o tamanho real (os modelos realistas vêm em escala 1:1; largura e
 * altura acompanham a proporção do modelo). Antes eram ~25% menores, e um SUV batia no ombro de uma pessoa de 1,80 m.
 */
const TARGET_LENGTH: Record<VehicleModel, number> = {
  sedan: 4.9,
  suv: 5.2,
  pickup: 5.8,
  "hatchback-sports": 3.9,
  van: 5.2,
  truck: 6,
  "truck-flat": 6.5,
  delivery: 5.9,
  bus: 11,
  tow: 7,
  tractor: 4.2,
  box: 0.8,
};

function cellOf(u: number, v: number): number {
  const column = Math.min(PALETTE_COLUMNS - 1, Math.max(0, Math.floor(u * PALETTE_COLUMNS)));
  const row = Math.min(PALETTE_ROWS - 1, Math.max(0, Math.floor(v * PALETTE_ROWS)));
  return row * PALETTE_COLUMNS + column;
}

export class VehicleLibrary {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<VehicleModel, VehicleTemplate>();
  private loading: Promise<void> | null = null;
  private palette: ImageBitmap | null = null;
  private baseMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly paintedMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly realisticMaterials = new Set<THREE.Material>();
  private isDisposed = false;

  /** Baixa tudo uma vez; um modelo que falha só não aparece (vira a caixa de reserva da cena). */
  load(): Promise<void> {
    this.loading ??= this.loadAll();
    return this.loading;
  }

  template(model: VehicleModel): VehicleTemplate | null {
    return this.templates.get(model) ?? null;
  }

  /** Cor média da pintura original do modelo: o capô aberto sai da mesma cor do carro. */
  bodyColor(model: VehicleModel): string | null {
    const template = this.templates.get(model);
    if (template?.isRealistic) return template.paintColor;
    const bodyCell = template?.bodyCell ?? null;
    if (bodyCell === null || !this.palette) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const cellWidth = this.palette.width / PALETTE_COLUMNS;
    const cellHeight = this.palette.height / PALETTE_ROWS;
    context.drawImage(this.palette, (bodyCell % PALETTE_COLUMNS) * cellWidth, Math.floor(bodyCell / PALETTE_COLUMNS) * cellHeight, cellWidth, cellHeight, 0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${red}, ${green}, ${blue})`;
  }

  /** Material da paleta com a carroceria do modelo pintada na cor pedida (`null` = cor original). */
  material(model: VehicleModel, color: string | null): THREE.MeshStandardMaterial | null {
    // Modelo realista fica com os materiais dele; a cor do cartão entra por `paintBody`.
    if (this.templates.get(model)?.isRealistic) return null;
    const base = this.baseMaterial;
    const bodyCell = this.templates.get(model)?.bodyCell ?? null;
    if (!base || !color || bodyCell === null || !this.palette) return base;
    const key = `${bodyCell}|${color}`;
    const cached = this.paintedMaterials.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = this.palette.width;
    canvas.height = this.palette.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(this.palette, 0, 0);
    const cellWidth = canvas.width / PALETTE_COLUMNS;
    const cellHeight = canvas.height / PALETTE_ROWS;
    const left = (bodyCell % PALETTE_COLUMNS) * cellWidth;
    const top = Math.floor(bodyCell / PALETTE_COLUMNS) * cellHeight;
    const pixels = context.getImageData(left, top, cellWidth, cellHeight);
    const target = new THREE.Color(color);
    let lightSum = 0;
    for (let i = 0; i < pixels.data.length; i += 4) lightSum += pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2];
    const averageLight = lightSum / (pixels.data.length / 4) || 1;
    // Mantém o degradê da célula: cada pixel recebe a cor nova na proporção do seu brilho.
    for (let i = 0; i < pixels.data.length; i += 4) {
      const shade = Math.min(1.6, (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / averageLight);
      pixels.data[i] = Math.min(255, target.r * 255 * shade);
      pixels.data[i + 1] = Math.min(255, target.g * 255 * shade);
      pixels.data[i + 2] = Math.min(255, target.b * 255 * shade);
    }
    context.putImageData(pixels, left, top);
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.push(texture);
    const material = litMaterial({ map: texture, roughness: 0.45, metalness: 0.2 });
    material.userData.shared = true;
    this.paintedMaterials.set(key, material);
    return material;
  }

  /** Pinta a carroceria de uma cópia de modelo realista na cor do cartão (`null` = cor original). */
  paintBody(copy: THREE.Object3D, model: VehicleModel, color: string | null) {
    if (!color || !this.templates.get(model)?.isRealistic) return;
    copy.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.name !== "body" || !(object.material instanceof THREE.MeshStandardMaterial)) return;
      const key = `real|${model}|${color}`;
      let painted = this.paintedMaterials.get(key);
      if (!painted) {
        painted = object.material.clone();
        painted.color.set(color);
        painted.userData.shared = true;
        this.paintedMaterials.set(key, painted);
      }
      object.material = painted;
    });
  }

  dispose() {
    this.isDisposed = true;
    this.realisticMaterials.forEach((material) => {
      Object.values(material).forEach((value) => value instanceof THREE.Texture && value.dispose());
      material.dispose();
    });
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedTextures.forEach((texture) => texture.dispose());
    this.paintedMaterials.forEach((material) => material.dispose());
    this.baseMaterial?.dispose();
    this.palette?.close();
  }

  private async loadAll() {
    const response = await fetch(`${VEHICLES_URL}/Textures/colormap.png`);
    if (!response.ok) throw new Error(`Falha ao baixar a paleta dos veículos (${response.status})`);
    const palette = await createImageBitmap(await response.blob());
    if (this.isDisposed) return palette.close();
    this.palette = palette;
    const texture = new THREE.Texture(palette);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.ownedTextures.push(texture);
    this.baseMaterial = litMaterial({ map: texture, roughness: 0.45, metalness: 0.2 });
    this.baseMaterial.userData.shared = true;
    await Promise.all(VEHICLE_MODELS.map((model) => this.loadModel(model).catch((error) => console.warn(`[orbita-station] veículo ${model} indisponível`, error))));
  }

  private async loadModel(model: VehicleModel) {
    const realisticFile = REALISTIC_FILES[model];
    if (realisticFile) {
      const loaded = await this.loader.loadAsync(`${VEHICLES_URL}/${realisticFile}`).catch(() => null);
      if (this.isDisposed) return;
      // Sem o arquivo realista, o tipo volta para o modelo do Car Kit.
      if (loaded) return this.addRealistic(model, loaded.scene);
    }
    const gltf = await this.loader.loadAsync(`${VEHICLES_URL}/${model}.glb`);
    if (this.isDisposed) return;
    const scene = gltf.scene;
    const cellCounts = new Map<number, number>();
    let frontZ = 0;
    scene.traverse((object) => {
      if (/wheel-front/.test(object.name)) frontZ += object.position.z;
      if (!(object instanceof THREE.Mesh)) return;
      this.ownedGeometries.add(object.geometry);
      (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: THREE.Material) => material.dispose());
      object.material = this.baseMaterial!;
      object.castShadow = true;
      object.userData.sharesGeometry = true;
      const uv = object.geometry.getAttribute("uv");
      if (object.name !== "body" || !uv) return;
      for (let i = 0; i < uv.count; i++) {
        const cell = cellOf(uv.getX(i), uv.getY(i));
        cellCounts.set(cell, (cellCounts.get(cell) ?? 0) + 1);
      }
    });
    // A pintura é a célula mais usada da carroceria fora dos cinzas e do vidro (os pneus e o para-brisa).
    const ignored = new Set([0, 1, 17, 18, 19, 20, 21, 22]);
    const bodyCell = [...cellCounts.entries()].filter(([cell]) => !ignored.has(cell)).sort((first, second) => second[1] - first[1])[0]?.[0] ?? null;
    const holder = new THREE.Group();
    holder.add(scene);
    if (frontZ < 0) scene.rotation.y = Math.PI;
    const box = new THREE.Box3().setFromObject(holder);
    const size = box.getSize(new THREE.Vector3());
    const length = Math.max(size.z, 0.01);
    const scale = TARGET_LENGTH[model] / length;
    scene.scale.multiplyScalar(scale);
    const scaledBox = new THREE.Box3().setFromObject(holder);
    const center = scaledBox.getCenter(new THREE.Vector3());
    scene.position.x -= center.x;
    scene.position.z -= center.z;
    scene.position.y -= scaledBox.min.y;
    const scaledSize = scaledBox.getSize(new THREE.Vector3());
    this.templates.set(model, { root: holder, width: scaledSize.x, length: scaledSize.z, height: scaledSize.y, bodyCell, isRealistic: false, paintColor: null });
  }

  private addRealistic(model: VehicleModel, scene: THREE.Group) {
    let paintColor: string | null = null;
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      this.ownedGeometries.add(object.geometry);
      object.castShadow = true;
      object.userData.sharesGeometry = true;
      const material = object.material as THREE.MeshStandardMaterial;
      material.userData.shared = true;
      this.realisticMaterials.add(material);
      if (object.name === "body") paintColor = `#${material.color.getHexString()}`;
    });
    const holder = new THREE.Group();
    holder.add(scene);
    const box = new THREE.Box3().setFromObject(holder);
    scene.scale.multiplyScalar(TARGET_LENGTH[model] / Math.max(box.getSize(new THREE.Vector3()).z, 0.01));
    const scaledBox = new THREE.Box3().setFromObject(holder);
    const center = scaledBox.getCenter(new THREE.Vector3());
    scene.position.x -= center.x;
    scene.position.z -= center.z;
    scene.position.y -= scaledBox.min.y;
    const scaledSize = scaledBox.getSize(new THREE.Vector3());
    this.templates.set(model, { root: holder, width: scaledSize.x, length: scaledSize.z, height: scaledSize.y, bodyCell: null, isRealistic: true, paintColor });
  }
}

/** Modelo do Car Kit pelo nome do veículo no cartão: "VW GOL" vira hatch, "HILUX" vira SUV, "SCANIA" vira caminhão. */
export function modelForVehicle(vehicle: string, items: "cars" | "heavy" | "cargo", seed: number): VehicleModel {
  if (items === "cargo") return "box";
  const name = vehicle.toLowerCase();
  if (/guincho|reboque|plataforma|\btow\b/.test(name)) return "tow";
  if (items === "heavy") {
    if (/trator|tractor|colheit|retro/.test(name)) return "tractor";
    if (/[oô]nibus|\bbus\b/.test(name)) return "bus";
    if (/ba[uú]|entrega|delivery/.test(name)) return "delivery";
    // Os dois caminhões realistas; o de carroceria do Car Kit continua disponível pela escolha manual no painel.
    return seed % 2 === 0 ? "truck" : "delivery";
  }
  if (/[oô]nibus|\bbus\b|micro-?[oô]nibus/.test(name)) return "bus";
  if (/van|sprinter|master|ducato|kombi|furg/.test(name)) return "van";
  if (/hilux|s10|ranger|toro|strada|saveiro|amarok|frontier|l200|montana|picape|pickup/.test(name)) return "pickup";
  if (/compass|renegade|tracker|creta|t-?cross|kicks|hr-?v|suv|duster|ecosport/.test(name)) return "suv";
  if (/gol|onix|hb20|ka|mobi|uno|sandero|polo|fox|celta|argo|kwid|up|march|fiesta|palio|bravo|civic|golf/.test(name)) return "hatchback-sports";
  return "sedan";
}
