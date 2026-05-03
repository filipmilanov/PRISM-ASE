import "./style.css";

import {
  AmbientLight,
  Box3,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App root not found");
}

app.innerHTML = `
  <div class="shell">
    <canvas class="canvas"></canvas>
    <div class="hud">
      <h1>Mesh Viewer</h1>
      <div id="badges" class="badges"></div>
      <button id="dropzone" class="dropzone" type="button">
        <strong>Drop a .glb mesh here</strong>
        <span>or click to open a file dialog</span>
      </button>
      <input id="fileInput" type="file" accept=".glb,model/gltf-binary" hidden />
      <div id="status" class="status">Waiting for a .glb file.</div>
      <p>Drag to orbit, scroll to zoom.</p>
    </div>
    <div class="frame-hint">ROS REP-103 coordinate frame | press 'c' to toggle</div>
  </div>
`;

const canvas = document.querySelector<HTMLCanvasElement>(".canvas");
const badgesEl = document.querySelector<HTMLDivElement>("#badges");
const dropzone = document.querySelector<HTMLButtonElement>("#dropzone");
const fileInput = document.querySelector<HTMLInputElement>("#fileInput");
const statusEl = document.querySelector<HTMLDivElement>("#status");

if (!canvas || !badgesEl || !dropzone || !fileInput || !statusEl) {
  throw new Error("Viewer controls not found");
}

const canvasEl = canvas;
const badgesElEl = badgesEl;
const dropzoneEl = dropzone;
const fileInputEl = fileInput;
const statusElEl = statusEl;

const scene = new Scene();
scene.background = new Color(0x090a0c);
scene.up.set(0, 0, 1);

const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.001, 1000);
camera.up.set(0, 0, 1);
camera.position.set(0.35, 0.48, 0.16);

const renderer = new WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = SRGBColorSpace;

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.05, 0);
controls.enableDamping = true;
controls.maxDistance = 10;

scene.add(new AmbientLight(0xffffff, 1.2));

const keyLight = new DirectionalLight(0xfff1dc, 2.2);
keyLight.position.set(3, 4, 2);
scene.add(keyLight);

const rimLight = new DirectionalLight(0x9fc3ff, 0.9);
rimLight.position.set(-4, 1, -3);
scene.add(rimLight);

const grid = new GridHelper(4, 40, 0x33404a, 0x182026);
grid.rotation.x = Math.PI / 2;
grid.position.z = 0;
scene.add(grid);

const originFrame = new Object3D();
originFrame.visible = false;
scene.add(originFrame);

type OriginFramePart = {
  shaft: Mesh;
  head: Mesh;
  label: Sprite;
  direction: Vector3;
  totalLength: number;
};

const originFrameParts: OriginFramePart[] = [];

const ORIGIN_FRAME_AXIS_WIDTH_PX = 3.0;
const ORIGIN_FRAME_ARROW_WIDTH_PX = 12.0;
const ORIGIN_FRAME_ARROW_HEIGHT_RATIO = 0.5;
const ORIGIN_FRAME_LABEL_FONT_PX = 72.0;
const ORIGIN_FRAME_LABEL_OFFSET_PX = 10.0;
const ORIGIN_FRAME_LABEL_TEXTURE_SCALE = 8.0;

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

let activeRoot: Object3D | null = null;
let dragDepth = 0;

function setStatus(message: string, isError = false) {
  statusElEl.textContent = message;
  statusElEl.classList.toggle("error", isError);
}

function clearModel() {
  if (!activeRoot) {
    return;
  }

  scene.remove(activeRoot);
  activeRoot.traverse((obj: Object3D & { geometry?: { dispose?: () => void }; material?: { dispose?: () => void } | Array<{ dispose?: () => void }> }) => {
    if ("geometry" in obj && obj.geometry) {
      obj.geometry.dispose?.();
    }
    if ("material" in obj && obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        material.dispose?.();
      }
    }
  });
  activeRoot = null;
  originFrame.visible = false;
}

function setDropActive(active: boolean) {
  dropzoneEl.classList.toggle("active", active);
}

function renderExtensions(extensions: string[]) {
  badgesElEl.replaceChildren();
  for (const extension of extensions) {
    const badge = document.createElement("div");
    badge.className = "badge";
    badge.textContent = extension;
    badgesElEl.appendChild(badge);
  }
}

function fitCameraToObject(object: Object3D) {
  const box = new Box3().setFromObject(object);
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const distance = maxDim > 0 ? maxDim * 1.4 : 1;

  controls.target.copy(center);
  camera.position.set(center.x + distance, center.y + distance * 0.45, center.z + distance * 0.65);
  camera.near = Math.max(distance / 1000, 0.0001);
  camera.far = Math.max(distance * 1000, 100);
  camera.updateProjectionMatrix();
  controls.update();
}

function clearObjectChildren(object: Object3D) {
  while (object.children.length > 0) {
    const child = object.children[0];
    child.traverse((node) => {
      const meshNode = node as Object3D & {
        geometry?: { dispose?: () => void };
        material?: { dispose?: () => void; map?: { dispose?: () => void } } | Array<{ dispose?: () => void; map?: { dispose?: () => void } }>;
      };
      meshNode.geometry?.dispose?.();
      if (meshNode.material) {
        const materials = Array.isArray(meshNode.material) ? meshNode.material : [meshNode.material];
        for (const material of materials) {
          material.map?.dispose?.();
          material.dispose?.();
        }
      }
    });
    object.remove(child);
  }
}

function makeLabelSprite(text: string, color: string) {
  const canvas = document.createElement("canvas");
  const textureFontPx = Math.round(ORIGIN_FRAME_LABEL_FONT_PX * ORIGIN_FRAME_LABEL_TEXTURE_SCALE);
  canvas.height = Math.max(128, textureFontPx * 2);
  canvas.width = canvas.height * 2;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D context not available");
  }

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(0, 0, 0, 0)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = `bold ${textureFontPx}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = Math.max(4, Math.round(textureFontPx * 0.1));
  context.strokeStyle = "rgba(0, 0, 0, 0.75)";
  context.fillStyle = color;
  context.strokeText(text, canvas.width / 2, canvas.height / 2);
  context.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new Sprite(material);
  return sprite;
}

function addAxisFrameAxis(
  parent: Object3D,
  label: string,
  color: number,
  direction: Vector3,
  totalLength: number,
) : OriginFramePart {
  const shaftLength = totalLength * 0.82;
  const headLength = totalLength * 0.18;
  const axisColor = new Color(color);
  const shaftMaterial = new MeshBasicMaterial({ color: axisColor });
  const headMaterial = new MeshBasicMaterial({ color: axisColor });
  const shaft = new Mesh(new CylinderGeometry(1.0, 1.0, 1.0, 16), shaftMaterial);
  const head = new Mesh(new ConeGeometry(1.0, 1.0, 18), headMaterial);
  const labelSprite = makeLabelSprite(label, `#${axisColor.getHexString()}`);

  const axisDir = direction.clone().normalize();
  const shaftMid = axisDir.clone().multiplyScalar(shaftLength * 0.5);
  const headCenter = axisDir.clone().multiplyScalar(shaftLength + headLength * 0.5);
  const labelPosition = axisDir.clone().multiplyScalar(totalLength * 1.04);

  shaft.position.copy(shaftMid);
  shaft.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axisDir);
  head.position.copy(headCenter);
  head.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axisDir);
  labelSprite.position.copy(labelPosition);

  parent.add(shaft);
  parent.add(head);
  parent.add(labelSprite);

  return { shaft, head, label: labelSprite, direction: axisDir, totalLength };
}

function rayDistanceToBoxAlongAxis(box: Box3, axis: "x" | "y" | "z") {
  const origin = 0;
  const min = axis === "x" ? box.min.x : axis === "y" ? box.min.y : box.min.z;
  const max = axis === "x" ? box.max.x : axis === "y" ? box.max.y : box.max.z;

  if (min > origin) {
    return min - origin;
  }
  if (max >= origin) {
    return max - origin;
  }
  return 0;
}

function updateOriginFrame(object: Object3D) {
  const box = new Box3().setFromObject(object);
  const dX = rayDistanceToBoxAlongAxis(box, "x");
  const dY = rayDistanceToBoxAlongAxis(box, "y");
  const dZ = rayDistanceToBoxAlongAxis(box, "z");
  const axisLength = Math.max(dX, dY, dZ) * 1.33;
  if (axisLength <= 0) {
    originFrame.visible = false;
    return;
  }

  clearObjectChildren(originFrame);
  originFrameParts.length = 0;

  originFrameParts.push(addAxisFrameAxis(originFrame, "X", 0xff0000, new Vector3(1, 0, 0), axisLength));
  originFrameParts.push(addAxisFrameAxis(originFrame, "Y", 0x00ff00, new Vector3(0, 1, 0), axisLength));
  originFrameParts.push(addAxisFrameAxis(originFrame, "Z", 0x0000ff, new Vector3(0, 0, 1), axisLength));
  originFrame.position.set(0, 0, 0);
  originFrame.visible = true;
  updateOriginFrameScreenSpace();
}

function updateOriginFrameScreenSpace() {
  if (!originFrame.visible || originFrameParts.length === 0) {
    return;
  }

  const viewportHeight = Math.max(1, renderer.domElement.clientHeight);
  const distance = Math.max(camera.position.distanceTo(originFrame.position), 1e-6);
  const worldPerPixel = (2 * distance * Math.tan((camera.fov * Math.PI) / 360.0)) / viewportHeight;

  const shaftRadius = worldPerPixel * (ORIGIN_FRAME_AXIS_WIDTH_PX * 0.5);
  const headRadius = worldPerPixel * (ORIGIN_FRAME_ARROW_WIDTH_PX * 0.5);
  const labelHeight = worldPerPixel * ORIGIN_FRAME_LABEL_FONT_PX;
  const labelOffset = worldPerPixel * ORIGIN_FRAME_LABEL_OFFSET_PX;

  for (const part of originFrameParts) {
    const axisLength = part.totalLength;
    const shaftWorldLength = axisLength * 0.82;
    const headWorldLength = axisLength * 0.18 * ORIGIN_FRAME_ARROW_HEIGHT_RATIO;

    part.shaft.scale.set(shaftRadius, shaftWorldLength, shaftRadius);
    part.head.scale.set(headRadius, headWorldLength, headRadius);
    part.shaft.position.copy(part.direction.clone().multiplyScalar(shaftWorldLength * 0.5));
    part.head.position.copy(part.direction.clone().multiplyScalar(shaftWorldLength + headWorldLength * 0.5));
    part.label.position.copy(part.direction.clone().multiplyScalar(axisLength + labelOffset));
    part.label.scale.set(labelHeight, labelHeight, 1.0);
  }
}

async function loadModel(data: ArrayBuffer, label: string) {
  setStatus(`Loading ${label}...`);
  clearModel();

  try {
    const gltf = await loader.parseAsync(data, "");
    const root = gltf.scene;
    activeRoot = root;
    scene.add(root);
    fitCameraToObject(root);
    updateOriginFrame(root);
    const extensions = Array.from(
      new Set([...(gltf.parser.json.extensionsUsed ?? []), ...(gltf.parser.json.extensionsRequired ?? [])]),
    );
    renderExtensions(extensions);
    setStatus(`Loaded ${label}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setStatus(message, true);
  }
}

function isGlbFile(file: File) {
  return file.name.toLowerCase().endsWith(".glb") || file.type === "model/gltf-binary";
}

async function loadFile(file: File) {
  if (!isGlbFile(file)) {
    setStatus("Please choose a .glb file.", true);
    return;
  }

  const data = await file.arrayBuffer();
  await loadModel(data, file.name);
}

function handleFileDrop(event: DragEvent) {
  event.preventDefault();
  dragDepth = 0;
  setDropActive(false);
  const file = getDroppedGlbFile(event.dataTransfer);
  if (file) {
    void loadFile(file);
  }
}

function getDroppedGlbFile(dataTransfer: DataTransfer | null) {
  if (!dataTransfer) {
    return null;
  }

  for (const file of Array.from(dataTransfer.files)) {
    if (isGlbFile(file)) {
      return file;
    }
  }

  for (const item of Array.from(dataTransfer.items ?? [])) {
    if (item.kind !== "file") {
      continue;
    }
    const file = item.getAsFile();
    if (file && isGlbFile(file)) {
      return file;
    }
  }

  return null;
}

dropzoneEl.addEventListener("click", () => {
  fileInputEl.click();
});

fileInputEl.addEventListener("change", () => {
  const file = fileInputEl.files?.[0];
  fileInputEl.value = "";
  if (file) {
    void loadFile(file);
  }
});

dropzoneEl.addEventListener("dragenter", (event) => {
  event.preventDefault();
  dragDepth += 1;
  setDropActive(true);
});

dropzoneEl.addEventListener("dragover", (event) => {
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "copy";
  }
});

dropzoneEl.addEventListener("dragleave", (event) => {
  event.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    setDropActive(false);
  }
});

dropzoneEl.addEventListener("drop", (event) => {
  handleFileDrop(event);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "c" && event.key !== "C") {
    return;
  }
  if (!originFrame.children.length) {
    return;
  }
  originFrame.visible = !originFrame.visible;
});

document.addEventListener("dragenter", (event) => {
  event.preventDefault();
  setDropActive(true);
}, true);

document.addEventListener("dragover", (event) => {
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "copy";
  }
}, true);

document.addEventListener("drop", (event) => {
  handleFileDrop(event as DragEvent);
}, true);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

function animate() {
  updateOriginFrameScreenSpace();
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();
