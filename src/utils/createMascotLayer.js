import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MercatorCoordinate } from 'mapbox-gl/esm';

const TAU = Math.PI * 2;
const INITIAL_ROTATE_X = Math.PI / 2 - (68 * Math.PI) / 180;

const matches = (name, terms) => terms.some(term => term.test(name));
const LEG = [/leg/i, /thigh/i, /upleg/i, /lowleg/i, /calf/i, /knee/i, /ankle/i, /foot/i, /shin/i];
const ARM = [/arm/i, /shoulder/i, /upperarm/i, /lowerarm/i, /forearm/i, /wrist/i, /hand/i];
const EAR = [/ear/i];
const HEAD = [/head/i, /neck/i, /face/i, /cheek/i];

export function createMascotLayer(id = 'current-location-mascot', options = {}) {
  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',
    map: null,
    renderer: null,
    scene: null,
    camera: null,
    root: null,
    model: null,
    overlayCanvas: null,
    rendererWidth: 0,
    rendererHeight: 0,
    bones: { legs: [], arms: [], ears: [] },
    baseRotations: new Map(),
    location: null,
    heading: 0,
    targetHeading: 0,
    rotateX: INITIAL_ROTATE_X,
    handleRotateKey: null,
    lastLocation: null,
    lastMoveAt: 0,
    walkBlend: 0,
    startedAt: performance.now(),
    loadFailed: false,
    loadLogged: false,
    renderLogged: false,
    visible: true,

    onAdd(map, _gl) {
      this.map = map;
      this.handleRotateKey = event => {
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target;
        if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '')) return;
        const key = event.key.toLowerCase();
        if (key === 'o') this.rotateX += 0.05;
        else if (key === 'p') this.rotateX -= 0.05;
        else return;
        console.log('[Mascot3D] rotateX:', this.rotateX);
        this.map?.triggerRepaint();
      };
      window.addEventListener('keydown', this.handleRotateKey);
      this.scene = new THREE.Scene();
      this.camera = new THREE.Camera();
      this.root = new THREE.Group();
      this.scene.add(this.root);
      this.scene.add(new THREE.AmbientLight(0xffffff, 2.0));
      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(-2, 5, 4);
      this.scene.add(key);
      const fill = new THREE.DirectionalLight(0xffffff, 0.8);
      fill.position.set(3, 2, -3);
      this.scene.add(fill);

      const canvas = document.createElement('canvas');
      canvas.className = 'mascot-overlay-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      canvas.style.zIndex = '10000';
      canvas.style.background = 'transparent';
      const canvasContainer = map.getCanvasContainer();
      if (canvasContainer) canvasContainer.appendChild(canvas);
      this.overlayCanvas = canvas;

      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      this.renderer.autoClear = false;
      this.renderer.setPixelRatio(1);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;

      new GLTFLoader().load('/models/mascot.glb', gltf => {
        this.model = gltf.scene;
        this.model.traverse(object => {
          if (!object.isBone) return;
          const name = object.name || '';
          if (matches(name, HEAD)) return;
          if (matches(name, EAR)) this.bones.ears.push(object);
          else if (matches(name, LEG)) this.bones.legs.push(object);
          else if (matches(name, ARM)) this.bones.arms.push(object);
          this.baseRotations.set(object, object.rotation.clone());
        });
        const bounds = new THREE.Box3().setFromObject(this.model);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
        const modelScale = 1 / maxDimension;
        this.model.scale.setScalar(modelScale);
        this.model.position.set(-center.x * modelScale, -bounds.min.y * modelScale, -center.z * modelScale);
        this.root.add(this.model);
        if (!this.loadLogged) {
          console.log('[createMascotLayer] rendered at:', this.location?.[0], this.location?.[1]);
          this.loadLogged = true;
        }
        this.map.triggerRepaint();
        options.onModelLoaded?.(gltf);
      }, undefined, error => {
        this.loadFailed = true;
        console.error('Mascot model failed to load', error);
        options.onModelError?.(error);
      });
    },

    setLocation(coordinate, walking) {
      if (!coordinate || !Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])) return;
      const next = [coordinate[0], coordinate[1]];
      if (this.lastLocation) {
        const [lng1, lat1] = this.lastLocation;
        const [lng2, lat2] = next;
        const dLng = (lng2 - lng1) * Math.cos((lat1 + lat2) * Math.PI / 360);
        const dLat = lat2 - lat1;
        if (Math.hypot(dLng, dLat) > 1e-8) {
          this.targetHeading = Math.atan2(dLng, dLat);
          this.lastMoveAt = performance.now();
        }
      }
      if (walking) this.lastMoveAt = performance.now();
      this.lastLocation = next;
      this.location = next;
      this.map?.triggerRepaint();
    },

    syncRendererSize() {
      if (!this.renderer || !this.map || !this.overlayCanvas) return;
      const mapCanvas = this.map.getCanvas();
      const width = mapCanvas?.width || Math.max(1, Math.round(mapCanvas?.clientWidth || 1));
      const height = mapCanvas?.height || Math.max(1, Math.round(mapCanvas?.clientHeight || 1));
      if (this.rendererWidth !== width || this.rendererHeight !== height) {
        this.renderer.setSize(width, height, false);
        this.rendererWidth = width;
        this.rendererHeight = height;
      }
    },

    render(gl, matrix) {
      if (!this.renderer) return;
      this.syncRendererSize();
      this.renderer.clear();
      if (!this.visible || !this.location || !this.root) return;
      const now = performance.now();
      const elapsed = (now - this.startedAt) / 1000;
      const moving = now - this.lastMoveAt < 1500;
      const t = elapsed * 8.5;
      this.walkBlend += ((moving ? 1 : 0) - this.walkBlend) * 0.08;
      const walkBlend = this.walkBlend;
      // Keep the face toward the camera (screen bottom), with only a small turn into the walk.
      const cameraHeading = (this.map.getBearing() * Math.PI) / 180 + Math.PI;
      let walkDelta = (this.targetHeading - cameraHeading + Math.PI) % TAU;
      if (walkDelta < 0) walkDelta += TAU;
      walkDelta -= Math.PI;
      const desiredHeading = cameraHeading + THREE.MathUtils.clamp(walkDelta, -Math.PI / 9, Math.PI / 9) * walkBlend;
      const alpha = 1 - Math.exp(-0.12);
      let delta = (desiredHeading - this.heading + Math.PI) % TAU;
      if (delta < 0) delta += TAU;
      delta -= Math.PI;
      this.heading += delta * alpha;

      this.baseRotations.forEach((base, bone) => {
        const isLeg = this.bones.legs.includes(bone);
        const isArm = this.bones.arms.includes(bone);
        const isEar = this.bones.ears.includes(bone);
        if (isLeg) bone.rotation.x = base.x + Math.sin(t + (this.bones.legs.indexOf(bone) % 2) * Math.PI) * 0.42 * walkBlend;
        if (isArm) bone.rotation.x = base.x - Math.sin(t + (this.bones.arms.indexOf(bone) % 2) * Math.PI) * 0.22 * walkBlend;
        if (isEar) {
          bone.rotation.x = base.x + Math.sin(t - 0.6) * 0.09 * walkBlend;
          bone.rotation.z = base.z + Math.sin(t - 0.6) * 0.07 * walkBlend;
        }
      });

      const [lng, lat] = this.location;
      const mercator = MercatorCoordinate.fromLngLat({ lng, lat }, 0);
      const meterScale = mercator.meterInMercatorCoordinateUnits();
      // Keep the avatar close to 60 CSS pixels tall at the default zoom while
      // bounding its real-world size to a readable 25–35 metres.
      const zoom = this.map.getZoom();
      const targetMeters = THREE.MathUtils.clamp(30 * Math.pow(2, 17 - zoom), 25, 35);
      const modelScale = meterScale * targetMeters;
      const projection = new THREE.Matrix4().fromArray(matrix);
      const modelMatrix = new THREE.Matrix4()
        .makeTranslation(mercator.x, mercator.y, mercator.z)
        .multiply(new THREE.Matrix4().makeRotationZ(this.heading))
        .multiply(new THREE.Matrix4().makeRotationX(this.rotateX))
        .multiply(new THREE.Matrix4().makeScale(modelScale, modelScale, modelScale));
      this.camera.projectionMatrix = projection.multiply(modelMatrix);
      this.root.position.y = moving
        ? Math.abs(Math.sin(t)) * 0.12
        : Math.sin(elapsed * 1.6) * 0.025;
      this.root.rotation.z = this.bones.legs.length || this.bones.arms.length
        ? 0
        : Math.sin(t) * 0.10 * walkBlend;

      if (!this.renderLogged) {
        console.log('[createMascotLayer] rendered at:', lng, lat);
        this.renderLogged = true;
      }
      this.renderer.render(this.scene, this.camera);
      this.map.triggerRepaint();
    },

    mapboxMercator(location) {
      return MercatorCoordinate.fromLngLat(location);
    },

    onRemove() {
      if (this.handleRotateKey) window.removeEventListener('keydown', this.handleRotateKey);
      this.handleRotateKey = null;
      this.renderer?.dispose();
      this.scene?.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
      });
      if (this.overlayCanvas?.parentNode) this.overlayCanvas.parentNode.removeChild(this.overlayCanvas);
      this.overlayCanvas = null;
      this.renderer = null;
      this.map = null;
    }
  };
  return layer;
}