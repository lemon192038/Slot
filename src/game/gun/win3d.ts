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
    void loadGlyphs();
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

// ---- 3D 数字（グリフアトラス） ----
// 数字・記号を three.js で一度だけ立体レンダリングして画像にし、液晶の 2D 描画から貼り付ける（毎フレームの WebGL は不要）
export type GlyphKind = 'gold' | 'silver' | 'red' | 'chrome';
export interface Glyph { img: HTMLCanvasElement; adv: number; url?: string }
export const GLYPHS: Partial<Record<GlyphKind, Map<string, Glyph>>> = {};
export const GLYPH_CHARS = '0123456789+-,.';
/** フレーム（フォントサイズ比）: 左右余白 / ベースラインから上端 / 下端 / 数字の中心 */
export const G = { S: 120, RES: 2, PAD: 0.28, TOP: 1.2, BOT: 0.4, MID: 0.36 };

let glyphPromise: Promise<boolean> | null = null;
export function loadGlyphs(): Promise<boolean> {
  if (!glyphPromise) glyphPromise = buildGlyphs().catch(e => { console.warn('3D 数字 無効', e); return false; });
  return glyphPromise;
}

async function buildGlyphs(): Promise<boolean> {
  const T = await import('three');
  const [{ FontLoader }, { TextGeometry }, { RoomEnvironment }] = await Promise.all([
    import('three/examples/jsm/loaders/FontLoader.js'),
    import('three/examples/jsm/geometries/TextGeometry.js'),
    import('three/examples/jsm/environments/RoomEnvironment.js'),
  ]);
  const font = await new Promise<import('three/examples/jsm/loaders/FontLoader.js').Font>((res, rej) => new FontLoader().load(fontUrl, res, undefined, rej));
  const cv = document.createElement('canvas');
  const r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.2; r.outputColorSpace = T.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  const scene = new T.Scene();
  const pm = new T.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.add(new T.AmbientLight(0xffffff, 0.3));
  const d1 = new T.DirectionalLight(0xfff2d8, 2.6); d1.position.set(-2, 3, 4); scene.add(d1);
  const d2 = new T.DirectionalLight(0xffb060, 1.6); d2.position.set(3, -2, 1); scene.add(d2);
  const M = (color: number, rough: number, metal = 1) => new T.MeshStandardMaterial({ color, metalness: metal, roughness: rough, envMapIntensity: 1.6 });
  const kinds: Record<GlyphKind, [import('three').Material, import('three').Material]> = {
    gold: [M(0xffc94a, 0.18), M(0xb06a16, 0.3)],
    silver: [M(0xf2f6fa, 0.1), M(0x4a5a72, 0.28)],
    red: [M(0xff4a2a, 0.22, 0.9), M(0x8a1600, 0.3)],
    chrome: [M(0xeef3f8, 0.1), M(0xd49a2a, 0.25)],
  };
  const { S, RES, PAD, TOP, BOT, MID } = G;
  for (const k of Object.keys(kinds) as GlyphKind[]) {
    const map = new Map<string, Glyph>();
    for (const ch of GLYPH_CHARS) {
      const geo = new TextGeometry(ch, { font, size: S * 0.78, depth: S * 0.26, curveSegments: 8, bevelEnabled: true, bevelThickness: S * 0.05, bevelSize: S * 0.035, bevelSegments: 4 });
      geo.computeBoundingBox();
      const b = geo.boundingBox!;
      const w = Math.max(S * 0.2, b.max.x - b.min.x);
      geo.translate(-b.min.x - w / 2, -MID * S, -(b.max.z + b.min.z) / 2);
      const mesh = new T.Mesh(geo, kinds[k]);
      const grp = new T.Group(); grp.add(mesh); grp.position.set(w / 2, MID * S, 0); grp.rotation.set(-0.3, -0.36, 0);
      scene.add(grp);
      const fw = w + 2 * PAD * S, fh = (TOP + BOT) * S;
      r.setSize(Math.ceil(fw * RES), Math.ceil(fh * RES), false);
      const cam = new T.OrthographicCamera(-PAD * S, w + PAD * S, TOP * S, -BOT * S, -1000, 1000);
      r.render(scene, cam);
      const img = document.createElement('canvas'); img.width = cv.width; img.height = cv.height;
      img.getContext('2d')!.drawImage(cv, 0, 0);
      map.set(ch, { img, adv: (w + S * 0.05) / S });
      scene.remove(grp); geo.dispose();
    }
    GLYPHS[k] = map;
  }
  // 「WIN」の立体画像（スナイプ演出で撃ち抜いて粉砕する的）。I の中心位置も記録する
  {
    const WS = 220, pad = WS * 0.3;
    const geo = new TextGeometry('WIN', { font, size: WS, depth: WS * 0.28, curveSegments: 10, bevelEnabled: true, bevelThickness: WS * 0.05, bevelSize: WS * 0.035, bevelSegments: 5 });
    geo.computeBoundingBox();
    const b = geo.boundingBox!, w = b.max.x - b.min.x, h = b.max.y - b.min.y;
    geo.translate(-b.min.x - w / 2, -b.min.y - h / 2, -(b.max.z + b.min.z) / 2);
    const mesh = new T.Mesh(geo, [M(0xf5a51e, 0.22), M(0x8a4a08, 0.32)]);
    const grp = new T.Group(); grp.add(mesh); grp.position.set(w / 2, h / 2, 0); grp.rotation.set(-0.2, -0.16, 0);
    scene.add(grp);
    r.setSize(Math.ceil((w + 2 * pad) * RES), Math.ceil((h + 2 * pad) * RES), false);
    r.render(scene, new T.OrthographicCamera(-pad, w + pad, h + pad, -pad, -2000, 2000));
    const img = document.createElement('canvas'); img.width = cv.width; img.height = cv.height;
    const ic = img.getContext('2d')!; ic.drawImage(cv, 0, 0);
    // 正面が白飛びしやすいので金のグラデーションを乗算して色味を締める（上は明るく、中央に濃い帯、下で照り返し）
    const tg = ic.createLinearGradient(0, img.height * .25, 0, img.height * .78);
    tg.addColorStop(0, '#fff0b0'); tg.addColorStop(.42, '#ffc23a'); tg.addColorStop(.55, '#c06a08'); tg.addColorStop(.75, '#ffb820'); tg.addColorStop(1, '#ffe08a');
    ic.globalCompositeOperation = 'multiply'; ic.fillStyle = tg; ic.fillRect(0, 0, img.width, img.height);
    ic.globalCompositeOperation = 'destination-in'; ic.drawImage(cv, 0, 0); ic.globalCompositeOperation = 'source-over';
    const gl = (font.data as unknown as { glyphs: Record<string, { ha: number; x_min: number; x_max: number }>; resolution: number });
    const sc = WS / gl.resolution;
    const ix = sc * (gl.glyphs.W.ha + (gl.glyphs.I.x_min + gl.glyphs.I.x_max) / 2) - b.min.x;
    WORD_WIN = { img, ix: (ix + pad) * RES, iy: (pad + h / 2) * RES };
    scene.remove(grp); geo.dispose();
  }
  r.dispose(); r.forceContextLoss();
  return true;
}
/** 立体の「WIN」画像と、I の中心（画像ピクセル座標） */
export let WORD_WIN: { img: HTMLCanvasElement; ix: number; iy: number } | null = null;

/** DOM 用: 3D 数字を <img> に置き換えた HTML（数字以外はそのまま）。フォントサイズに追従する */
export function glyphHTML(s: string, kind: GlyphKind): string {
  const map = GLYPHS[kind];
  const esc = (t: string) => t.replace(/[&<>"]/g, m => `&#${m.charCodeAt(0)};`);
  if (!map) return esc(s);
  return s.split(/([0-9+\-,.]+)/).map(seg => {
    if (!/[0-9]/.test(seg)) return esc(seg);
    return [...seg].map(ch => {
      const g = map.get(ch)!;
      g.url ??= g.img.toDataURL();
      const wEm = g.img.width / G.RES / G.S;
      return `<img class="g3d" src="${g.url}" alt="${ch}" style="height:${G.TOP + G.BOT}em;width:${wEm}em;vertical-align:${-G.BOT}em;margin:0 ${g.adv - wEm + G.PAD}em 0 ${-G.PAD}em">`;
    }).join('');
  }).join('');
}
