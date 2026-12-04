// Régua do Station: dois cliques em qualquer superfície da cena dão a distância entre eles, desenhada como uma cota
// (linha branca com batentes nas pontas e o valor em metros). Só na tela de quem mede; nada é gravado.
import * as THREE from "three";

const LINE_RADIUS_M = 0.025;
const STOP_LENGTH_M = 0.35;
const LABEL_HEIGHT_PX = 30;
const MAX_MEASUREMENTS = 12;

interface Measurement {
  group: THREE.Group;
  label: THREE.Sprite;
  aspect: number;
}

function formatMeters(distance: number): string {
  return `${distance.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
}

function labelSprite(text: string): { sprite: THREE.Sprite; aspect: number } {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = 'bold 64px "Helvetica Neue", Helvetica, Arial, sans-serif';
  context.font = font;
  const width = Math.ceil(context.measureText(text).width) + 56;
  canvas.width = width;
  canvas.height = 96;
  context.font = font;
  context.fillStyle = "rgba(17, 24, 39, 0.82)";
  context.beginPath();
  context.roundRect(0, 0, width, 96, 26);
  context.fill();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, width / 2, 52);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 1001;
  return { sprite, aspect: width / 96 };
}

export class MeasureTool {
  readonly group = new THREE.Group();
  private readonly lineMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true });
  private readonly pointMaterial = new THREE.MeshBasicMaterial({ color: 0x3de0f0, depthTest: false, depthWrite: false, transparent: true });
  private readonly cylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
  private readonly sphere = new THREE.SphereGeometry(1, 14, 10);
  private readonly measurements: Measurement[] = [];
  private start: THREE.Vector3 | null = null;
  private startMarker: THREE.Mesh | null = null;

  constructor() {
    this.group.name = "measure-tool";
    this.group.renderOrder = 1000;
  }

  /** Clique na cena: o primeiro marca o começo; o segundo fecha a medida. `isVertical` mede só a altura a partir do começo. */
  addPoint(point: THREE.Vector3, isVertical: boolean): number | null {
    if (!this.start) {
      this.start = point.clone();
      this.startMarker = this.marker(point);
      this.group.add(this.startMarker);
      return null;
    }
    const from = this.start;
    const to = isVertical ? new THREE.Vector3(from.x, point.y, from.z) : point.clone();
    if (this.startMarker) this.disposeMesh(this.startMarker);
    this.start = null;
    this.startMarker = null;
    const distance = from.distanceTo(to);
    if (distance < 0.01) return null;
    this.measurements.push(this.buildMeasurement(from, to, distance));
    while (this.measurements.length > MAX_MEASUREMENTS) this.disposeMeasurement(this.measurements.shift()!);
    return distance;
  }

  get hasPendingPoint() {
    return this.start !== null;
  }

  clear() {
    this.measurements.splice(0).forEach((measurement) => this.disposeMeasurement(measurement));
    if (this.startMarker) this.disposeMesh(this.startMarker);
    this.start = null;
    this.startMarker = null;
  }

  /** O valor fica do mesmo tamanho na tela com qualquer zoom e câmera. */
  update(camera: THREE.Camera, viewHeightPx: number) {
    if (!this.measurements.length || viewHeightPx <= 0) return;
    let height: number;
    if (camera instanceof THREE.OrthographicCamera) height = (LABEL_HEIGHT_PX * (camera.top - camera.bottom)) / camera.zoom / viewHeightPx;
    else height = (LABEL_HEIGHT_PX * 2) / (viewHeightPx * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5]);
    this.measurements.forEach((measurement) => measurement.label.scale.set(height * measurement.aspect, height, 1));
  }

  dispose() {
    this.clear();
    this.lineMaterial.dispose();
    this.pointMaterial.dispose();
    this.cylinder.dispose();
    this.sphere.dispose();
    this.group.removeFromParent();
  }

  private marker(point: THREE.Vector3): THREE.Mesh {
    const mesh = new THREE.Mesh(this.sphere, this.pointMaterial);
    mesh.scale.setScalar(0.09);
    mesh.position.copy(point);
    mesh.renderOrder = 1000;
    return mesh;
  }

  private bar(from: THREE.Vector3, to: THREE.Vector3, radius: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.cylinder, this.lineMaterial);
    const length = from.distanceTo(to);
    mesh.scale.set(radius, length, radius);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    mesh.renderOrder = 1000;
    return mesh;
  }

  private buildMeasurement(from: THREE.Vector3, to: THREE.Vector3, distance: number): Measurement {
    const group = new THREE.Group();
    group.add(this.bar(from, to, LINE_RADIUS_M));
    // Batentes nas pontas, de lado em relação à linha (como numa cota).
    const along = to.clone().sub(from).normalize();
    const reference = Math.abs(along.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const across = new THREE.Vector3().crossVectors(along, reference).normalize().multiplyScalar(STOP_LENGTH_M / 2);
    [from, to].forEach((end) => {
      group.add(this.bar(end.clone().sub(across), end.clone().add(across), LINE_RADIUS_M));
      group.add(this.marker(end));
    });
    const { sprite, aspect } = labelSprite(formatMeters(distance));
    sprite.position.copy(from).add(to).multiplyScalar(0.5);
    group.add(sprite);
    this.group.add(group);
    return { group, label: sprite, aspect };
  }

  private disposeMesh(mesh: THREE.Object3D) {
    mesh.removeFromParent();
  }

  private disposeMeasurement(measurement: Measurement) {
    measurement.group.removeFromParent();
    measurement.label.material.map?.dispose();
    measurement.label.material.dispose();
  }
}
