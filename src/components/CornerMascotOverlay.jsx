import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export default function CornerMascotOverlay() {
  const containerRef = useRef(null);
  const [isTapped, setIsTapped] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let disposed = false;
    let frameId = null;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.pointerEvents = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 1.0, 2.5);
    camera.lookAt(0, 0.5, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 2.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-2, 5, 4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.9);
    fill.position.set(3, 2, -3);
    scene.add(fill);

    let model = null;

    const disposeScene = root => {
      root.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        const materials = object.material
          ? (Array.isArray(object.material) ? object.material : [object.material])
          : [];
        materials.forEach(material => {
          Object.values(material).forEach(value => {
            if (value && value.isTexture) value.dispose();
          });
          material.dispose();
        });
      });
    };

    const resize = () => {
      const width = container.clientWidth || 122;
      const height = container.clientHeight || 142;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (model) renderer.render(scene, camera);
    };

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(resize)
      : null;
    observer?.observe(container);
    resize();

    const loader = new GLTFLoader();
    loader.load('/models/mascot.glb', gltf => {
      if (disposed) {
        disposeScene(gltf.scene);
        return;
      }
      model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
      const scale = 1 / maxDimension;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
      scene.add(model);
      resize();
      frameId = window.requestAnimationFrame(() => {
        if (!disposed) renderer.render(scene, camera);
      });
    }, undefined, error => {
      if (!disposed) console.error('Corner mascot model failed to load', error);
    });

    return () => {
      disposed = true;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      observer?.disconnect();
      disposeScene(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="corner-mascot-overlay"
    >
      <button
        type="button"
        className={`corner-mascot-hitbox${isTapped ? ' is-tapped' : ''}`}
        aria-label="マスコット"
        onClick={() => setIsTapped(true)}
        onAnimationEnd={() => setIsTapped(false)}
      >
        <div ref={containerRef} className="corner-mascot-canvas" aria-hidden="true" />
      </button>
    </div>
  );
}
