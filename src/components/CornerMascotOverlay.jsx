import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useTranslation } from '../contexts/LanguageContext';

const FACTS = [
  ['昔の大阪の港「難波津」は交易で栄えたんだ。水運のおかげで、明治の頃には「水の都」と呼ばれていたよ。', 'Osaka’s old port, Naniwazu, thrived on trade. Thanks to its waterways, the city was called the “City of Water” by the Meiji era.', '大阪古港“难波津”曾是繁荣的贸易据点。得益于水运，大阪在明治时期被称为“水之都”。', '옛 오사카의 항구 나니와즈는 교역의 중심지였어. 수운 덕분에 메이지 시대에는 ‘물의 도시’라고 불렸지.'],
  ['昔の大阪には街じゅうに橋が架かっていて、「浪華八百八橋」と呼ばれていたんだ。', 'Bridges once spanned Osaka in every direction, earning it the nickname “Naniwa’s 808 Bridges.”', '过去大阪街巷间桥梁众多，因此有“浪华八百八桥”之称。', '옛 오사카에는 다리가 온 도시를 잇고 있어 ‘나니와의 808개 다리’라고 불렸어.'],
  ['堂島川や道頓堀川などがつながって、カタカナの「ロ」の形をした「水の回廊」になっているよ。', 'Several rivers connect to form a “Water Corridor” shaped like the katakana character ロ.', '堂岛川、道顿堀川等河流相连，形成了片假名“ロ”字形的“水之回廊”。', '도지마강과 도톤보리강 등이 이어져 가타카나 ‘ロ’ 모양의 ‘물의 회랑’을 이루고 있어.'],
  ['川に囲まれた中之島には、大小あわせて20以上もの橋が架かっているんだって。', 'More than 20 bridges, large and small, lead to Nakanoshima, an island surrounded by rivers.', '被河流环绕的中之岛，大小桥梁加起来竟有20多座。', '강으로 둘러싸인 나카노시마에는 크고 작은 다리가 20개 넘게 놓여 있대.'],
  ['八軒家浜という名前は、江戸時代に船宿が八軒あったことに由来するんだよ。', 'Hachikenyahama takes its name from the eight boat inns that stood here in the Edo period.', '八轩家滨这个名字，源自江户时代这里曾有八家船宿。', '핫켄야하마라는 이름은 에도 시대에 이곳에 여덟 곳의 선박 여관이 있었던 데서 왔어.'],
  ['天神祭の船渡御は天神橋から始まるよ。天神橋・天満橋・難波橋は「難波三大橋」と呼ばれているんだ。', 'The Tenjin Festival’s boat procession begins at Tenjin Bridge. Tenjin, Temma, and Naniwa bridges are called the “Three Great Bridges of Naniwa.”', '天神祭的船渡御从天神桥启程。天神桥、天满桥和难波桥被称为“难波三大桥”。', '덴진마쓰리의 후나토교는 덴진바시에서 시작해. 덴진바시·덴마바시·나니와바시는 ‘나니와 3대 다리’라고 불려.'],
  ['東横堀川の真上には阪神高速1号線が通っているから、「屋根のある川」みたいな景色が見られるよ。', 'The Hanshin Expressway runs directly above Higashi-Yokobori River, making it look like a river with a roof.', '阪神高速1号线从东横堀川正上方经过，因此这里有“有屋顶的河流”般的独特景色。', '히가시요코보리강 바로 위로 한신고속도로 1호선이 지나가서 ‘지붕 있는 강’ 같은 풍경을 볼 수 있어.'],
  ['本町橋は1913年に架け替えられた、大阪市内で現役最古の橋。市の指定文化財でもあるよ。', 'Hommachi Bridge, rebuilt in 1913, is the oldest bridge still in use in Osaka City and a city-designated cultural property.', '本町桥于1913年重建，是大阪市内现役最古老的桥，也是市指定文化财。', '혼마치바시는 1913년에 다시 놓인 오사카 시내 현존 최고(最古)의 다리야. 시 지정 문화재이기도 해.'],
  ['東横堀川の「本町の曲がり」は流れが急で、昔は「河童に引き込まれる」という言い伝えもあったんだって。', 'The current at the bend called “Hommachi no Magari” was so swift that people once told tales of kappa pulling people under.', '东横堀川“本町弯道”水流湍急，过去还流传着会被河童拖入水中的传说。', '히가시요코보리강의 ‘혼마치 굽이’는 물살이 빨라서, 옛날에는 갓파가 사람을 끌어당긴다는 전설도 있었대.'],
  ['東横堀川や道頓堀川では、満潮時に水門を開けて大川の水を取り込み、引き潮時に閉めて水質を守っているよ。', 'At high tide, gates let clean water from the Okawa flow into Higashi-Yokobori and Dotonbori rivers; they close at low tide to help protect water quality.', '东横堀川和道顿堀川在涨潮时开闸引入大川的清水，退潮时关闸以保护水质。', '히가시요코보리강과 도톤보리강은 만조 때 수문을 열어 오카와의 깨끗한 물을 들이고, 썰물 때 닫아 수질을 지켜.'],
];

export default function CornerMascotOverlay() {
  const { language, t } = useTranslation();
  const containerRef = useRef(null);
  const overlayRef = useRef(null);
  const [isTapped, setIsTapped] = useState(false);
  const [factIndex, setFactIndex] = useState('intro');

  useEffect(() => {
    if (factIndex === null) return undefined;
    const closeOnOutsideTap = event => {
      if (!overlayRef.current?.contains(event.target)) setFactIndex(null);
    };
    document.addEventListener('pointerdown', closeOnOutsideTap);
    const timeout = window.setTimeout(() => setFactIndex(null), 12000);
    return () => { document.removeEventListener('pointerdown', closeOnOutsideTap); window.clearTimeout(timeout); };
  }, [factIndex]);

  const showNextFact = () => {
    setIsTapped(true);
    setFactIndex(current => {
      if (current === null || current === 'intro') return Math.floor(Math.random() * FACTS.length);
      return (current + 1 + Math.floor(Math.random() * (FACTS.length - 1))) % FACTS.length;
    });
  };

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
    // Aim slightly higher so the model's feet sit at the bottom edge of the canvas.
    camera.lookAt(0, 0.62, 0);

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
      ref={overlayRef}
    >
      {factIndex !== null && <aside className="mascot-fact-bubble" aria-live="polite">
        <span className="mascot-fact-label">{language === 'ja' ? '水都大阪の豆知識' : language === 'zh' ? '水都大阪小知识' : language === 'ko' ? '물의 도시 오사카 이야기' : 'Osaka water city fact'}</span>
        <p>{factIndex === 'intro' ? t('ぼくをタップすると水都大阪の豆知識を知ることができるよ！') : FACTS[factIndex][['ja', 'en', 'zh', 'ko'].indexOf(language)]}</p>
        <button type="button" className="mascot-fact-close" aria-label={language === 'ja' ? '閉じる' : language === 'zh' ? '关闭' : language === 'ko' ? '닫기' : 'Close'} onClick={() => setFactIndex(null)}>×</button>
      </aside>}
      <button
        type="button"
        className={`corner-mascot-hitbox${isTapped ? ' is-tapped' : ''}`}
        aria-label="マスコット"
        onClick={showNextFact}
        onAnimationEnd={() => setIsTapped(false)}
      >
        <div ref={containerRef} className="corner-mascot-canvas" aria-hidden="true" />
      </button>
    </div>
  );
}
