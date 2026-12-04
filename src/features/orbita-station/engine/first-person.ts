// Visão do avatar (spec 0141): câmera nos olhos de quem tem 1,80 m, olhando para onde o avatar está virado.
// Na terceira pessoa, a mesma câmera fica atrás e acima do personagem, olhando para a cabeça dele.
import * as THREE from "three";

const EYE_HEIGHT_M = 1.65;
const FIELD_OF_VIEW_DEG = 70;
/** Olhar para cima e para baixo arrastando a vista, sem virar de ponta-cabeça. */
const MAX_PITCH = THREE.MathUtils.degToRad(60);
const LOOK_RADIANS_PER_PX = 0.004;
const THIRD_PERSON_DISTANCE_M = 4.2;
const THIRD_PERSON_TARGET_HEIGHT_M = 1.5;
/** Ângulo de cima para baixo da câmera atrás do personagem, sem arrastar a vista. */
const THIRD_PERSON_ELEVATION = THREE.MathUtils.degToRad(18);

export class FirstPersonView {
  readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, 0.05, 400);
  private pitch = 0;
  private isThirdPerson = false;
  private readonly target = new THREE.Vector3();

  constructor() {
    this.camera.rotation.order = "YXZ";
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Arrastar a vista para cima e para baixo; o giro para os lados é o do próprio avatar. */
  lookUpDown(deltaY: number) {
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaY * LOOK_RADIANS_PER_PX, -MAX_PITCH, MAX_PITCH);
  }

  /** Quanto o arraste para os lados gira o avatar, em radianos. */
  static turnOf(deltaX: number) {
    return -deltaX * LOOK_RADIANS_PER_PX;
  }

  setThirdPerson(isThirdPerson: boolean) {
    this.isThirdPerson = isThirdPerson;
    this.pitch = 0;
  }

  update(position: THREE.Vector3, facing: number) {
    if (this.isThirdPerson) {
      // Arrastar para baixo sobe a câmera (olha mais de cima); para cima, ela desce quase até o chão.
      const elevation = THREE.MathUtils.clamp(THIRD_PERSON_ELEVATION - this.pitch, THREE.MathUtils.degToRad(2), THREE.MathUtils.degToRad(70));
      const behind = THIRD_PERSON_DISTANCE_M * Math.cos(elevation);
      this.target.set(position.x, THIRD_PERSON_TARGET_HEIGHT_M, position.z);
      this.camera.position.set(
        position.x - Math.sin(facing) * behind,
        THIRD_PERSON_TARGET_HEIGHT_M + THIRD_PERSON_DISTANCE_M * Math.sin(elevation),
        position.z - Math.cos(facing) * behind,
      );
      this.camera.lookAt(this.target);
      return;
    }
    this.camera.position.set(position.x, EYE_HEIGHT_M, position.z);
    // `facing` é o ângulo de andar (0 = +z); a câmera olha para -z, então meia volta.
    this.camera.rotation.set(this.pitch, facing + Math.PI, 0);
  }
}
