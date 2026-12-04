// Placas do terreno (spec 0147): a marca pintada numa parede e o totem (poste com a placa em cima, dos dois lados).
// A imagem dita a proporção: a largura vem da planta e a altura sai dela quando a imagem termina de carregar.
import * as THREE from "three";
import type { Obstacle } from "../layout/station-layout";
import { SIGN_LABEL_COLOR, type SiteSign, type StationSite } from "../lib/site-settings";
import { canvasTexture, litMaterial } from "./materials";
import { addBox } from "./primitives";

const FACING_YAW: Record<SiteSign["facing"], number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
const WALL_SIGN_CENTER_M = 2.1;
const TOTEM_HEIGHT_M = 6;
const POLE_M = 0.16;
const GROUND_Y = 0.24;
/** Placa de sinalização: largura ÷ altura. */
const LABEL_ASPECT = 4;

/** Texto branco em negrito sobre a cor da placa, encolhido até caber na largura. */
function labelTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024 / LABEL_ASPECT;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  let size = 150;
  do {
    context.font = `bold ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    size -= 6;
  } while (context.measureText(text).width > canvas.width - 90 && size > 40);
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 6);
  return canvasTexture(canvas, false);
}

export function buildSigns(root: THREE.Group, site: StationSite): Obstacle[] {
  const obstacles: Obstacle[] = [];
  const loader = new THREE.TextureLoader();
  const pole = litMaterial({ color: 0x23262c, roughness: 0.6, metalness: 0.5 });
  (site.signs ?? []).forEach((sign) => {
    const holder = new THREE.Group();
    holder.position.set(sign.x, 0, sign.z);
    holder.rotation.y = FACING_YAW[sign.facing];
    root.add(holder);
    if (sign.kind === "label") {
      // Placa de sinalização: chapa fina com o texto na frente.
      const height = sign.width / LABEL_ASPECT;
      const label = litMaterial({ color: 0xffffff, map: labelTexture(sign.text ?? "", sign.color ?? SIGN_LABEL_COLOR), roughness: 0.6 });
      label.userData.ownsMap = true;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(sign.width, height), label);
      board.position.set(0, sign.height ?? WALL_SIGN_CENTER_M, 0.04);
      holder.add(board);
      addBox(holder, sign.width, height, 0.03, pole, 0, sign.height ?? WALL_SIGN_CENTER_M, 0.02);
      return;
    }
    if (!sign.image) return;
    const image = sign.image;
    const material = litMaterial({ color: 0xffffff, roughness: 0.7, transparent: true, alphaTest: 0.05 });
    material.userData.ownsMap = true;
    const isTotem = sign.kind === "totem";
    const top = isTotem ? (sign.height ?? TOTEM_HEIGHT_M) : 0;
    // Uma face na parede; duas no totem, uma de cada lado do poste, para ler dos dois lados.
    const faces = (isTotem ? [1, -1] : [1]).map((side) => {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      face.position.z = side * (isTotem ? POLE_M / 2 + 0.03 : 0.03);
      face.rotation.y = side > 0 ? 0 : Math.PI;
      face.visible = false;
      face.castShadow = isTotem;
      holder.add(face);
      return face;
    });
    if (isTotem) {
      addBox(holder, POLE_M, top - GROUND_Y, POLE_M, pole, 0, GROUND_Y + (top - GROUND_Y) / 2, 0);
      obstacles.push({ x: sign.x, z: sign.z, halfWidth: 0.2, halfDepth: 0.2 });
    }
    loader.load(image, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      material.map = texture;
      material.needsUpdate = true;
      const height = (sign.width * texture.image.height) / texture.image.width;
      const centerY = isTotem ? top - height / 2 : (sign.height ?? WALL_SIGN_CENTER_M);
      faces.forEach((face) => {
        face.scale.set(sign.width, height, 1);
        face.position.y = centerY;
        face.visible = true;
      });
    });
  });
  return obstacles;
}
