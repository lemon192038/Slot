// IRON SIGHT: WIN 表示の 3D 文字（WebGL / three.js）。押し出し＋ベベルの立体文字を金属の反射で描く。
// three.js は WIN が初めて出るときに読み込む（初回表示を重くしない）。WebGL が無い端末では 2D 表示にフォールバック。
import fontUrl from 'three/examples/fonts/helvetiker_bold.typeface.json?url';

type Three = typeof import('three');
interface Engine {
  T: Three;
  renderer: import('three').WebGLRenderer;
  scene: import('three').Scene;
  camera: import('three').PerspectiveCamera;
  font: import('three/examples/jsm/loaders/FontLoader.js').Font;
  TextGeometry: typeof import('three/examples/jsm/geometries/TextGeometry.js').TextGeometry;
  key: import('three').PointLight;
  mats: { gold: import('three').Material; goldSide: import('three').Material; chrome: import('three').Material };
}

let enginePromise: Promise<Engine | null> | null = null;

async function loadEngine(canvas: HTMLCanvasElement): Promise<Engine | null> {
  try {
    const T = await import('three');
    const [{ FontLoader }, { TextGeometry }, { RoomEnvironment }] = await Promise.all([
      import('three/examples/jsm/loaders/FontLoader.js'),
      import('three/examples/jsm/geometries/TextGeometry.js'),
      import('three/examples/jsm/environments/RoomEnvironment.js'),
    ]);
    const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = T.SRGBColorSpace;
    const scene = new T.Scene();
    // 反射用の環境マップ（部屋の照明）＋暖色の光で金属のツヤを出す
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.add(new T.AmbientLight(0xffe0b0, 0.25));
    const dir = new T.DirectionalLight(0xfff2d8, 2.4); dir.position.set(-300, 500, 700); scene.add(dir);
    const rim = new T.DirectionalLight(0xff7a20, 2.2); rim.position.set(500, -300, 200); scene.add(rim);
    const key = new T.PointLight(0xffffff, 9, 0, 0); key.position.set(-600, 150, 420); scene.add(key);
    // LCD と同じ 960x540 の座標系になるよう、z=0 の面で 1 単位 = 1px にする
    const camera = new T.PerspectiveCamera(30, 960 / 540, 10, 5000);
    camera.position.set(0, 0, 270 / Math.tan((15 * Math.PI) / 180));
    const font = await new Promise<import('three/examples/jsm/loaders/FontLoader.js').Font>((res, rej) => new FontLoader().load(fontUrl, res, undefined, rej));
    const gold = new T.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.2, envMapIntensity: 1.5 });
    const goldSide = new T.MeshStandardMaterial({ color: 0xd08a1c, metalness: 1, roughness: 0.3, envMapIntensity: 1.3 });
    const chrome = new T.MeshStandardMaterial({ color: 0xeef3f8, metalness: 1, roughness: 0.12, envMapIntensity: 1.6 });
    return { T, renderer, scene, camera, font, TextGeometry, key, mats: { gold, goldSide, chrome } };
  } catch (e) {
    console.warn('3D WIN 無効', e);
    return null;
  }
}

/** 立体の文字メッシュ（中央揃え）。materials[0]=表面、[1]=側面・ベベル */
function textMesh(E: Engine, s: string, size: number, depth: number, bevel: number, face: import('three').Material, side: import('three').Material) {
  const g = new E.TextGeometry(s, { font: E.font, size, depth, curveSegments: 8, bevelEnabled: true, bevelThickness: bevel * 1.4, bevelSize: bevel, bevelSegments: 5 });
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.max.x + b.min.x) / 2, -(b.max.y + b.min.y) / 2, -(b.max.z + b.min.z) / 2);
  const m = new E.T.Mesh(g, [face, side]);
  return { mesh: m, width: b.max.x - b.min.x };
}

export class Win3D {
  private canvas: HTMLCanvasElement;
  private raf = 0;
  private group: import('three').Group | null = null;
  ready = false;
  /** 3D で描いた数字の右端（LCD座標）。2D で「枚」を添える位置に使う */
  numRight = 0;

  constructor(private host: HTMLElement, private lcdCanvas: HTMLCanvasElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'win3d';
    lcdCanvas.insertAdjacentElement('afterend', this.canvas);
    void host;
  }

  /** 先読み（台に座ったとき）。失敗しても 2D 表示で続行 */
  preload() {
    if (!enginePromise) enginePromise = loadEngine(this.canvas);
    void enginePromise.then(E => { this.ready = !!E; });
  }

  private fit(E: Engine) {
    const c = this.lcdCanvas;
    Object.assign(this.canvas.style, { left: `${c.offsetLeft}px`, top: `${c.offsetTop}px`, width: `${c.offsetWidth}px`, height: `${c.offsetHeight}px` });
    E.renderer.setSize(c.offsetWidth, c.offsetHeight, false);
  }

  /**
   * WIN を 3D で表示する。num は数字部分（例 "+100"）。表示できたら true
   * 2D 側は背景・装飾・日本語部分を描き、3D は WIN と数字だけを描く
   */
  show(num: string | null, dur: number): boolean {
    if (!this.ready || !enginePromise) return false;
    void enginePromise.then(E => { if (E) this.play(E, num, dur); });
    return true;
  }

  private play(E: Engine, num: string | null, dur: number) {
    cancelAnimationFrame(this.raf);
    if (this.group) { E.scene.remove(this.group); this.group.traverse(o => { const m = o as import('three').Mesh; if (m.geometry) m.geometry.dispose(); }); }
    this.fit(E);
    const g = new E.T.Group();
    const win = textMesh(E, 'WIN', 150, 46, 7, E.mats.gold, E.mats.goldSide);
    const wg = new E.T.Group(); wg.add(win.mesh); wg.position.set(0, 50, 0); g.add(wg);
    let ng: import('three').Group | null = null;
    if (num) {
      const n = textMesh(E, num, 74, 22, 4.5, E.mats.chrome, E.mats.gold);
      ng = new E.T.Group(); ng.add(n.mesh); ng.position.set(-22, -180, 0); g.add(ng);
      this.numRight = 480 - 22 + n.width / 2 + 10;
    } else this.numRight = 0;
    E.scene.add(g); this.group = g;
    this.canvas.style.opacity = '1';
    const t0 = performance.now();
    const step = (now: number) => {
      const e = now - t0, t = e / dur;
      // 奥から飛び込んで着地 → ゆっくり揺れて立体感と反射の移ろいを見せる
      const k = Math.min(1, e / 260);
      const land = k < 1 ? 1 - (1 - k) ** 3 : 1;
      wg.position.z = (1 - land) * 900;
      wg.rotation.x = -0.18 + (1 - land) * 0.6 + Math.sin(e / 700) * 0.05;
      wg.rotation.y = Math.sin(e / 520) * 0.32 * Math.min(1, e / 500);
      if (ng) {
        const k2 = Math.min(1, Math.max(0, (e - 220) / 260));
        ng.scale.setScalar(0.001 + (1 - (1 - k2) ** 3));
        ng.rotation.x = -0.25; ng.rotation.y = Math.sin(e / 600 + 1) * 0.28;
      }
      // 光源が左右に流れてハイライトが走る
      E.key.position.x = -700 + ((e / 1.6) % 1400);
      this.canvas.style.opacity = String(Math.max(0, Math.min(1, (1 - t) * 6)));
      E.renderer.render(E.scene, E.camera);
      if (t < 1) this.raf = requestAnimationFrame(step);
      else { this.canvas.style.opacity = '0'; E.renderer.clear(); }
    };
    this.raf = requestAnimationFrame(step);
  }
}
