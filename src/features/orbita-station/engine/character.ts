// Personagem da estação (spec 0142): pessoa de roupa comum e proporção humana (Quaternius Ultimate Modular Men e
// Women, CC0). Todo mundo sai daqui: avatar, colegas, atendentes, mecânicos, leads e operadores do galpão.
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { AvatarLook } from "../lib/avatar-look";
import { PEOPLE_MODELS, personModelOf } from "../lib/people-models";
import { FLOOR_TOP } from "../layout/station-layout";
import type { PeopleAssets } from "./model-library";

/** Altura de uma pessoa no mundo, em metros: a estação toda é em escala real. */
const AVATAR_HEIGHT_M = 1.8;
const SKIN_MATERIALS = /^Skin/;
const HAIR_MATERIALS = /^Hair|^Moustache|^Eyebrows/;
/** Peças do pacote que não são roupa de trabalho (a pistola do terno). */
const HIDDEN_PARTS = /Pistol/;
/** Clipes do pacote antigo que o estúdio e os emotes ainda pedem: cada um vira o equivalente deste pacote. */
const CLIP_ALIASES: Record<string, string> = {
  Idle_A: "Idle",
  Idle_B: "Idle_Neutral",
  Walking_A: "Walk",
  Walking_B: "Walk",
  Running_A: "Run",
  Running_B: "Run",
  Jump_Full_Short: "Roll",
  Jump_Full_Long: "Roll",
  Hit_A: "HitRecieve",
  Hit_B: "HitRecieve",
  Interact: "Interact",
  PickUp: "Interact",
  Use_Item: "Interact",
  Throw: "Interact",
  Spawn_Ground: "Wave",
};
/** Coxas na horizontal e canelas na vertical: o pacote não tem animação de sentar. */
const THIGH_FORWARD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const SHIN_DOWN = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
/** Quanto o quadril desce ao sentar, para caber nas cadeiras da estação (em metros). */
const SEATED_DROP_M = 0.52;

/** Ponto mais baixo dos pés na pose atual, no sistema do pai do modelo (para assentar a sola no chão). */
function lowestSolePoint(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const vertex = new THREE.Vector3();
  let lowest = Number.POSITIVE_INFINITY;
  model.traverse((object) => {
    // Peça com mais de uma cor vira um grupo com o nome da peça e uma malha por cor.
    if (!(object instanceof THREE.SkinnedMesh) || !/_Feet$/.test(object.name) && !/_Feet$/.test(object.parent?.name ?? "")) return;
    object.skeleton.update();
    const position = object.geometry.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
      object.getVertexPosition(index, vertex);
      object.localToWorld(vertex);
      if (model.parent) model.parent.worldToLocal(vertex);
      lowest = Math.min(lowest, vertex.y);
    }
  });
  return Number.isFinite(lowest) ? lowest : 0;
}

export interface CharacterRig {
  root: THREE.Group;
  update: (delta: number, isWalking: boolean) => void;
  /** Aceno (spec 0120, RF-7). */
  wave: () => void;
  /** Toca um clipe uma vez (emote) e volta a parado ou andando. Clipe desconhecido é ignorado. */
  playOnce: (clipName: string) => void;
  /** Pose fixa em laço no lugar de parado/andando (estúdio). `null` volta ao normal. */
  setPose: (clipName: string | null) => void;
  /** Sentado no posto (spec 0130): as pernas dobram por cima da animação parada. */
  setSeated: (isSeated: boolean) => void;
  /** Ferramenta na mão direita (spec 0131, RF-48), em metros; `null` guarda. O objeto continua de quem chamou. */
  holdTool: (tool: THREE.Object3D | null) => void;
}

/**
 * Fábrica de personagens: modelos e materiais são da biblioteca. Pele, cabelo e camisa pintados são cópias guardadas
 * por cor e divididas entre as pessoas (marcadas como compartilhadas): sair de cena não as apaga, só o `dispose`.
 */
export class CharacterFactory {
  private readonly paintedMaterials = new Map<string, THREE.Material>();

  constructor(private readonly assets: PeopleAssets) {}

  build(look: AvatarLook): CharacterRig {
    const modelKey = personModelOf(look);
    const asset = this.assets.models[modelKey];
    const shirtMaterials = new Set<string>(PEOPLE_MODELS.find((model) => model.key === modelKey)?.shirtMaterials ?? []);
    const root = new THREE.Group();
    const model = cloneSkinned(asset.scene) as THREE.Group;
    root.add(model);
    const paint = (material: THREE.Material, color: string) => {
      const key = `${material.uuid}:${color}`;
      const cached = this.paintedMaterials.get(key);
      if (cached) return cached;
      const copy = (material as THREE.MeshStandardMaterial).clone();
      copy.color.set(color);
      copy.userData.shared = true;
      this.paintedMaterials.set(key, copy);
      return copy;
    };
    model.traverse((object) => {
      if (HIDDEN_PARTS.test(object.name)) object.visible = false;
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.frustumCulled = false;
      const isBody = /_Body$/.test(object.name) || /_Body$/.test(object.parent?.name ?? "");
      const recolor = (material: THREE.Material) => {
        if (SKIN_MATERIALS.test(material.name)) return paint(material, look.skin);
        if (HAIR_MATERIALS.test(material.name)) return paint(material, look.hairColor);
        if (isBody && shirtMaterials.has(material.name)) return paint(material, look.shirt ?? look.suit);
        return material;
      };
      object.material = Array.isArray(object.material) ? object.material.map(recolor) : recolor(object.material);
    });
    // Escala real: o modelo é medido de pé e levado a 1,80 m, com a sola no chão.
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const height = box.max.y - box.min.y;
    const scale = height > 0.5 && height < 5 ? AVATAR_HEIGHT_M / height : 1;
    model.scale.setScalar(scale);
    model.position.y = -box.min.y * scale;

    const mixer = new THREE.AnimationMixer(model);
    const actionCache = new Map<string, THREE.AnimationAction>();
    const actionOf = (name: string) => {
      const clipName = CLIP_ALIASES[name] ?? name;
      const cached = actionCache.get(clipName);
      if (cached) return cached;
      const clip = asset.clips.find((candidate) => candidate.name === clipName);
      if (!clip) return null;
      const action = mixer.clipAction(clip);
      actionCache.set(clipName, action);
      return action;
    };
    let current = actionOf("Idle")!;
    current.play();
    // A sola vai em cima do piso da estação (que fica em `FLOOR_TOP`, não no zero), medida já na pose parada: a
    // animação abaixa o corpo em relação à pose de descanso.
    mixer.update(0);
    model.position.y += FLOOR_TOP - lowestSolePoint(model);
    const standingY = model.position.y;
    let pose: string | null = null;
    let oneShot: THREE.AnimationAction | null = null;
    const fadeTo = (next: THREE.AnimationAction) => {
      if (next === current) return;
      next.reset().play();
      current.crossFadeTo(next, 0.2, false);
      current = next;
    };
    mixer.addEventListener("finished", (event) => {
      if (event.action === oneShot) oneShot = null;
    });
    const bone = (name: string) => model.getObjectByName(name);
    const thighs = [bone("UpperLeg.L"), bone("UpperLeg.R")].filter(Boolean) as THREE.Object3D[];
    const shins = [bone("LowerLeg.L"), bone("LowerLeg.R")].filter(Boolean) as THREE.Object3D[];
    const rightHand = bone("Wrist.R");
    let heldTool: THREE.Object3D | null = null;
    let isSeated = false;
    const playOnce = (clipName: string) => {
      const action = actionOf(clipName);
      if (!action) return;
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
      oneShot = action;
      // O mesmo emote de novo: recomeça do início em vez de ignorar.
      if (action === current) action.reset().play();
      else fadeTo(action);
    };
    return {
      root,
      update: (delta, isWalking) => {
        // Emote em andamento manda até acabar; depois volta à pose do estúdio ou a parado/andando.
        if (!oneShot) fadeTo(actionOf(pose ?? (isWalking ? "Walk" : "Idle")) ?? actionOf("Idle")!);
        mixer.update(delta);
        const isSitting = isSeated && !isWalking;
        model.position.y = isSitting ? standingY - SEATED_DROP_M : standingY;
        if (isSitting) {
          thighs.forEach((thigh) => thigh.quaternion.multiply(THIGH_FORWARD));
          shins.forEach((shin) => shin.quaternion.multiply(SHIN_DOWN));
        }
      },
      wave: () => playOnce("Wave"),
      playOnce,
      setPose: (clipName) => {
        pose = clipName && actionOf(clipName) ? clipName : null;
      },
      setSeated: (seated) => {
        isSeated = seated;
      },
      holdTool: (tool) => {
        if (tool === heldTool) return;
        heldTool?.removeFromParent();
        heldTool = tool;
        if (!tool || !rightHand) return;
        // O pulso fica dentro do modelo em escala: desfaz a escala para a ferramenta manter o tamanho real.
        tool.scale.setScalar(1 / scale);
        rightHand.add(tool);
      },
    };
  }

  dispose() {
    this.paintedMaterials.forEach((material) => material.dispose());
    this.paintedMaterials.clear();
  }
}
