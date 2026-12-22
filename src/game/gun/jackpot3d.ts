// 獲得枚数の大告知（本物の 3D: three.js + 物理ベースの金属 + ブルーム後処理）
// - 数字は「段になった縁」を実際の立体（ベベル量の違う 4 層の押し出し）で作り、環境の光を映す金属で描く
// - 背景は爆発光のシェーダー（外へ流れる光の筋・火炎のゆらぎ・白熱した中心）
// - 鏡の破片（実際に周囲を映す鏡面＋発光する細い縁）、髪の毛ほどの光の糸、火花、金貨
// - 最後にブルーム（光のにじみ）・色収差・周辺減光で仕上げる
// 全画面の閃光は着弾と確定の 2 回のみ（1 秒に 3 回未満）
type T3 = typeof import('three');
type V3 = import('three').Vector3;

const FONT_URL = `${import.meta.env.BASE_URL}fonts/jp-black.typeface.json`;
const ITALIC = 0.2;          // 斜体の傾き
const UNIT_SCALE = 0.62;     // 「枚」の大きさ（数字比）

interface Layer { depth: number; bevel: number; z: number; mats: number }
// 奥（厚い本体）→ 手前（顔）。外側ほど太らせて「段の縁」を作る
const LAYERS: Layer[] = [
  // 奥へ段々に重なる本体（焦げ茶の厚板と細い金の稜線を交互に＝奥行きの段）
  { depth: 0.15, bevel: 0.15, z: -0.86, mats: 0 },
  { depth: 0.02, bevel: 0.15, z: -0.66, mats: 5 },
  { depth: 0.15, bevel: 0.15, z: -0.6, mats: 0 },
  { depth: 0.02, bevel: 0.15, z: -0.4, mats: 5 },
  { depth: 0.15, bevel: 0.15, z: -0.34, mats: 0 },
  { depth: 0.02, bevel: 0.15, z: -0.14, mats: 5 },
  { depth: 0.07, bevel: 0.13, z: -0.08, mats: 0 },
  { depth: 0.07, bevel: 0.115, z: 0.0, mats: 1 },   // 外縁（明るい金）
  { depth: 0.07, bevel: 0.08, z: 0.08, mats: 2 },   // 溝（暗い焦げ茶）
  { depth: 0.07, bevel: 0.045, z: 0.16, mats: 3 },  // 内縁（白金）
  { depth: 0.06, bevel: 0.012, z: 0.24, mats: 4 },  // 顔（磨いた金・細かい格子）
];

interface Opts { title?: string; onLand?: () => void; onTick?: (k: number) => void; onFinal?: () => void }

interface Shard { m: import('three').Mesh; v: V3; w: V3; life: number }
interface Coin { p: V3; v: V3; rx: number; ry: number; wx: number; wy: number; s: number }

export class Jackpot3D {
  private cv: HTMLCanvasElement;
  private title: HTMLDivElement;
  private ready = false;
  private loading: Promise<boolean> | null = null;
  private running = false;
  // three.js
  private T!: T3;
  private R!: import('three').WebGLRenderer;
  private scene!: import('three').Scene;
  private cam!: import('three').PerspectiveCamera;
  private composer!: import('three/examples/jsm/postprocessing/EffectComposer.js').EffectComposer;
  private bloom!: import('three/examples/jsm/postprocessing/UnrealBloomPass.js').UnrealBloomPass;
  private grade!: import('three/examples/jsm/postprocessing/ShaderPass.js').ShaderPass;
  private bgMat!: import('three').ShaderMaterial;
  private threadMat!: import('three').ShaderMaterial;
  private threads!: import('three').LineSegments;
  private sparkMat!: import('three').ShaderMaterial;
  private sparks!: import('three').Points;
  private sparkV!: Float32Array;
  private ring!: import('three').Mesh;
  private ring2!: import('three').Mesh;
  private numGroup!: import('three').Group;
  private numInner!: import('three').Group;
  private sweep!: import('three').RectAreaLight;
  private key!: import('three').SpotLight;
  private mats!: import('three').Material[][];
  private glyphGeo = new Map<string, { geos: import('three').BufferGeometry[]; adv: number }>();
  private font!: import('three/examples/jsm/loaders/FontLoader.js').Font;
  private TextGeometry!: typeof import('three/examples/jsm/geometries/TextGeometry.js').TextGeometry;
  private shards: Shard[] = [];
  private shardGroup!: import('three').Group;
  private coins!: import('three').InstancedMesh;
  private coinList: Coin[] = [];
  private W = 742; private H = 770;
  private numY = 0;    // 数字の中心（ワールド Y）
  private shown = '';

  constructor(private host: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.className = 'jp3d';
    this.title = document.createElement('div'); this.title.className = 'jp3d-title';
    host.append(this.cv, this.title);
  }

  get ok() { return this.ready; }

  preload(): Promise<boolean> {
    if (!this.loading) this.loading = this.init().catch(e => { console.warn('3D 大告知 無効', e); return false; });
    return this.loading;
  }

  private async init(): Promise<boolean> {
    const T = this.T = await import('three');
    const [{ FontLoader }, { TextGeometry }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }, { RectAreaLightUniformsLib }] = await Promise.all([
      import('three/examples/jsm/loaders/FontLoader.js'),
      import('three/examples/jsm/geometries/TextGeometry.js'),
      import('three/examples/jsm/postprocessing/EffectComposer.js'),
      import('three/examples/jsm/postprocessing/RenderPass.js'),
      import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
      import('three/examples/jsm/postprocessing/ShaderPass.js'),
      import('three/examples/jsm/postprocessing/OutputPass.js'),
      import('three/examples/jsm/lights/RectAreaLightUniformsLib.js'),
    ]);
    this.TextGeometry = TextGeometry;
    this.font = await new Promise((res, rej) => new FontLoader().load(FONT_URL, res, undefined, rej));
    RectAreaLightUniformsLib.init();

    this.W = this.host.clientWidth || 742; this.H = this.host.clientHeight || 770;
    const R = this.R = new T.WebGLRenderer({ canvas: this.cv, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    const pr = Math.min(1.5, Math.max(1, (window.devicePixelRatio || 1) * 0.75));
    R.setPixelRatio(pr); R.setSize(this.W, this.H, false);
    R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.0; R.outputColorSpace = T.SRGBColorSpace;
    R.setClearColor(0x000000, 0);

    const scene = this.scene = new T.Scene();
    const cam = this.cam = new T.PerspectiveCamera(28, this.W / this.H, 0.1, 200);
    cam.position.set(0, 0, 16);
    // 画面上の位置（上から 225px）をワールド座標に
    const visH = 2 * 16 * Math.tan((28 / 2) * Math.PI / 180);
    this.numY = (0.5 - 225 / this.H) * visH;

    // ---- 反射の環境（スタジオの白いソフトボックス＋爆発の橙＋暗い床）----
    const env = new T.Scene();
    const box = (w: number, h: number, c: [number, number, number], p: [number, number, number], ry = 0, rx = 0) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(...c), side: T.DoubleSide }));
      m.position.set(...p); m.rotation.set(rx, ry, 0); env.add(m);
    };
    env.background = new T.Color(0.03, 0.008, 0.0);
    box(40, 40, [0.9, 0.2, 0.02], [0, 0, -14]);                  // 背面: 爆発の橙
    box(30, 5, [2.6, 2.1, 1.5], [0, 9, -2], 0, Math.PI / 2);      // 天井の白い帯（上面の強いハイライト）
    box(2.5, 20, [3.0, 2.5, 1.9], [-10, 2, 4], Math.PI / 2);              // 左の縦長ソフトボックス
    box(3, 16, [2.2, 0.8, 0.12], [11, 0, 3], -Math.PI / 2);        // 右の橙のリム
    box(30, 30, [0.08, 0.015, 0.0], [0, -10, 0], 0, -Math.PI / 2); // 床（暗い赤銅）
    box(5, 1.5, [3.2, 2.7, 2.0], [3, -1, 14], Math.PI);                   // 正面の小さな白（縁のキラッ）
    // 正面側（カメラの後ろ）の大きな金のグラデーション: 文字の「顔」が映す光。上が明るい黄金、下が濃い橙
    {
      const g = new T.PlaneGeometry(40, 24, 1, 12), col: number[] = [];
      const pa = g.getAttribute('position');
      for (let i = 0; i < pa.count; i++) { const k = (pa.getY(i) + 12) / 24; col.push(0.5 + 1.6 * k ** 1.4, 0.15 + 1.3 * k ** 1.6, 0.02 + 0.45 * k ** 3); }
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })); m.position.set(0, 2, 15); m.rotation.y = Math.PI; env.add(m);
    }
    const pm = new T.PMREMGenerator(R);
    scene.environment = pm.fromScene(env, 0.02).texture;
    pm.dispose();

    // ---- ライト（動くスポット＋光の帯が表面を走る面光源）----
    scene.add(new T.AmbientLight(0xffd8a0, 0.15));
    const key = this.key = new T.SpotLight(0xffe2b0, 90, 40, 0.5, 0.6, 1.6); key.position.set(-6, 6, 10); scene.add(key, key.target);
    const rim = new T.PointLight(0xff5a00, 60, 30, 1.6); rim.position.set(7, -3, 3); scene.add(rim);
    const sweep = this.sweep = new T.RectAreaLight(0xfff6e0, 0, 1.2, 14); sweep.position.set(-12, this.numY, 4); sweep.lookAt(0, this.numY, 0); scene.add(sweep);

    // ---- マテリアル（物理ベースの金属）----
    const grid = this.gridTexture();
    const M = (o: import('three').MeshPhysicalMaterialParameters) => new T.MeshPhysicalMaterial({ metalness: 1, envMapIntensity: 1.0, ...o });
    this.mats = [
      // [前後の面, 側面]
      [M({ color: 0x1a0802, roughness: 0.5 }), M({ color: 0x4a2008, roughness: 0.3 })],
      [M({ color: 0xffd050, roughness: 0.14 }), M({ color: 0xffd458, roughness: 0.12 })],
      [new T.MeshStandardMaterial({ color: 0x1c0a02, metalness: 0.3, roughness: 0.55 }), new T.MeshStandardMaterial({ color: 0x2a1004, metalness: 0.4, roughness: 0.5 })],
      [M({ color: 0xffeaa8, roughness: 0.08 }), M({ color: 0xffe08a, roughness: 0.08 })],
      [M({ color: 0xffe070, roughness: 0.16, roughnessMap: grid, bumpMap: grid, bumpScale: 0.35 }), M({ color: 0xffd060, roughness: 0.1 })],
      [M({ color: 0xffb030, roughness: 0.12 }), M({ color: 0xffc040, roughness: 0.12 })],   // 奥の金の稜線
    ];

    // ---- 背景（爆発光シェーダー。HDR で中心は 1 を超える明るさ＝ブルームが掛かる）----
    this.bgMat = new T.ShaderMaterial({
      depthWrite: false, depthTest: false,
      uniforms: { uT: { value: 0 }, uPow: { value: 0 }, uBoom: { value: 0 }, uAsp: { value: this.W / this.H }, uC: { value: new T.Vector2(0.5, 1 - 225 / this.H) }, uReel: { value: 1 - 400 / this.H } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
      fragmentShader: BG_FRAG,
    });
    const bg = new T.Mesh(new T.PlaneGeometry(2, 2), this.bgMat); bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);

    // ---- 光の衝撃リング ----
    const ringMat = () => new T.MeshBasicMaterial({ color: new T.Color(3.2, 2.2, 1.0), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.ring = new T.Mesh(new T.RingGeometry(0.96, 1, 160), ringMat()); this.ring.position.set(0, this.numY, -1); scene.add(this.ring);
    this.ring2 = new T.Mesh(new T.RingGeometry(0.97, 1, 160), ringMat()); this.ring2.position.set(0, this.numY, -0.5); scene.add(this.ring2);

    // ---- 髪の毛ほどの光の糸（中心から螺旋を描いて伸び、頭から尾へ光が流れる）----
    {
      const N = 110, SEG = 72, pos: number[] = [], uu: number[] = [], seed: number[] = [];
      for (let i = 0; i < N; i++) {
        const a0 = Math.random() * Math.PI * 2, curl = (Math.random() - 0.5) * 2.2, len = 7 + Math.random() * 9, z0 = -2 - Math.random() * 3;
        const s = Math.random();
        let prev: number[] | null = null;
        for (let j = 0; j <= SEG; j++) {
          const u = j / SEG, r = 0.4 + u * len, a = a0 + curl * u * u;
          const p = [Math.cos(a) * r, this.numY + Math.sin(a) * r * 0.62, z0 + u * (3 + s * 6)];
          if (prev) { pos.push(...prev, ...p); uu.push((j - 1) / SEG, u); seed.push(s, s); }
          prev = p;
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('aU', new T.Float32BufferAttribute(uu, 1));
      g.setAttribute('aS', new T.Float32BufferAttribute(seed, 1));
      this.threadMat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
        uniforms: { uT: { value: 0 }, uA: { value: 0 } },
        vertexShader: `attribute float aU; attribute float aS; varying float vU; varying float vS; void main(){ vU=aU; vS=aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform float uT; uniform float uA; varying float vU; varying float vS;
          void main(){
            float h = fract(uT * (0.35 + vS * 0.5) + vS * 7.13) * 1.5;
            float tail = 0.22 + vS * 0.3;
            float k = smoothstep(h - tail, h, vU) * step(vU, h);
            float glow = k * k * (1.0 - vU * 0.55);
            vec3 c = mix(vec3(3.2, 1.4, 0.35), vec3(4.0, 3.4, 2.4), k);
            gl_FragColor = vec4(c * glow * uA, 1.0);
          }`,
      });
      this.threads = new T.LineSegments(g, this.threadMat); this.threads.frustumCulled = false; scene.add(this.threads);
    }

    // ---- 火花（加算合成の点。HDR で光る）----
    {
      const N = 700, p = new Float32Array(N * 3), c = new Float32Array(N), sz = new Float32Array(N);
      this.sparkV = new Float32Array(N * 4);
      for (let i = 0; i < N; i++) { c[i] = Math.random(); sz[i] = 0.5 + Math.random() * 1.5; }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(p, 3));
      g.setAttribute('aC', new T.BufferAttribute(c, 1));
      g.setAttribute('aSz', new T.BufferAttribute(sz, 1));
      this.sparkMat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
        uniforms: { uA: { value: 0 }, uPx: { value: this.H * pr / 770 } },
        vertexShader: `attribute float aC; attribute float aSz; varying float vC; uniform float uPx;
          void main(){ vC = aC; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSz * uPx * 26.0 / -mv.z; }`,
        fragmentShader: `uniform float uA; varying float vC;
          void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); float core = exp(-r*r*90.0); float halo = exp(-r*r*14.0)*0.35;
            vec3 col = mix(vec3(3.5,1.3,0.25), vec3(4.0,3.6,2.8), vC);
            gl_FragColor = vec4(col * (core + halo) * uA, 1.0); }`,
      });
      this.sparks = new T.Points(g, this.sparkMat); this.sparks.frustumCulled = false; scene.add(this.sparks);
    }

    // ---- 鏡の破片（周囲を映す鏡面＋光る縁）----
    this.shardGroup = new T.Group(); scene.add(this.shardGroup);
    const mirror = new T.MeshPhysicalMaterial({ color: 0xfff0dc, metalness: 1, roughness: 0.03, envMapIntensity: 1.4, side: T.DoubleSide, transparent: true, opacity: 1 });
    const tint = new T.MeshPhysicalMaterial({ color: 0xffa040, metalness: 1, roughness: 0.06, envMapIntensity: 1.2, side: T.DoubleSide, transparent: true, opacity: 1 });
    for (let i = 0; i < 70; i++) {
      const L = 0.12 + Math.random() * 0.55, Wd = 0.03 + Math.random() * L * 0.35, n = 5 + (Math.random() < 0.5 ? 1 : 0);
      const sh = new T.Shape();
      for (let j = 0; j < n; j++) {
        const t = j / n * Math.PI * 2, rr = 0.7 + Math.random() * 0.45;
        const x = Math.cos(t) * L / 2 * rr, y = Math.sin(t) * Wd / 2 * rr * (j % 2 ? 1.3 : 0.8);
        if (j) sh.lineTo(x, y); else sh.moveTo(x, y);
      }
      const geo = new T.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false });
      const m = new T.Mesh(geo, (i % 4 ? mirror : tint).clone());
      const edge = new T.LineSegments(new T.EdgesGeometry(geo), new T.LineBasicMaterial({ color: new T.Color(3.4, 2.6, 1.7), transparent: true, blending: T.AdditiveBlending, toneMapped: false }));
      m.add(edge);
      m.visible = false;
      this.shardGroup.add(m);
      this.shards.push({ m, v: new T.Vector3(), w: new T.Vector3(), life: 0 });
    }

    // ---- 金貨（縁が盛り上がったコイン）----
    {
      const pts = [[0, -0.05], [0.36, -0.05], [0.42, -0.03], [0.44, 0], [0.42, 0.03], [0.36, 0.05], [0.3, 0.035], [0.29, 0.03], [0, 0.03]].map(([x, y]) => new T.Vector2(x, y));
      const g = new T.LatheGeometry(pts, 40); g.rotateX(Math.PI / 2);
      this.coins = new T.InstancedMesh(g, new T.MeshPhysicalMaterial({ color: 0xffc860, metalness: 1, roughness: 0.12, clearcoat: 1, envMapIntensity: 1.2 }), 90);
      this.coins.count = 0; this.coins.frustumCulled = false; scene.add(this.coins);
    }

    // ---- 数字 ----
    this.numGroup = new T.Group(); this.numInner = new T.Group(); this.numGroup.add(this.numInner);
    this.numGroup.position.set(0, this.numY, 0); scene.add(this.numGroup);

    // ---- 後処理: ブルーム → トーンマップ → 色収差・周辺減光・閃光・透過 ----
    const rt = new T.WebGLRenderTarget(this.W * pr, this.H * pr, { type: T.HalfFloatType, samples: 4 });
    const composer = this.composer = new EffectComposer(R, rt);
    composer.setPixelRatio(pr); composer.setSize(this.W, this.H);
    const rp = new RenderPass(scene, cam); rp.clearAlpha = 0; composer.addPass(rp);
    this.bloom = new UnrealBloomPass(new T.Vector2(this.W / 2, this.H / 2), 0.35, 0.22, 1.7);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uCA: { value: 0.002 }, uFlash: { value: 0 }, uReel: { value: 1 - 400 / this.H }, uFade: { value: 1 }, uT: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: GRADE_FRAG,
    });
    composer.addPass(this.grade);

    // 数字の字形を先に作っておく（初回の引っかかり防止）
    for (const ch of '0123456789+枚') this.glyph(ch);
    this.cv.style.visibility = 'hidden';
    this.ready = true;
    return true;
  }

  /** 顔の細かい格子（光の反射に微細なムラを出す） */
  private gridTexture() {
    const T = this.T, c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d')!;
    x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#3a3a3a'; x.lineWidth = 1;
    for (let i = 0; i <= 256; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
    x.strokeStyle = '#7a7a7a';
    for (let i = -256; i <= 256; i += 32) { x.beginPath(); x.moveTo(i, 256); x.lineTo(i + 256, 0); x.stroke(); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1.6, 1.6);
    return t;
  }

  /** 1 文字分の層ジオメトリ（斜体・キャッシュ） */
  private glyph(ch: string) {
    const hit = this.glyphGeo.get(ch); if (hit) return hit;
    const T = this.T, size = ch === '枚' ? UNIT_SCALE : 1;
    const shear = new T.Matrix4().set(1, ITALIC, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const geos = LAYERS.map(L => {
      const b = L.bevel * (ch === '枚' ? 0.6 : 1);
      // 面の輪郭そのものを外へ広げる（bevelOffset）＋縁だけ小さく面取り → 平らな段の縁ができる
      const bs = Math.min(0.022, b);
      const g = new this.TextGeometry(ch, { font: this.font, size, depth: L.depth, curveSegments: ch === '枚' ? 5 : 7, bevelEnabled: true, bevelThickness: bs * 0.8, bevelSize: bs, bevelOffset: b - bs, bevelSegments: 2 });
      g.applyMatrix4(shear); g.translate(0, 0, L.z);
      return g;
    });
    const gl = (this.font.data.glyphs as Record<string, { ha: number }>)[ch];
    const adv = gl ? gl.ha / this.font.data.resolution * size : size * 0.6;
    const r = { geos, adv: adv * (ch === '枚' ? 1.0 : 0.98) + (ch === '枚' ? 0.16 : 0.27) };
    this.glyphGeo.set(ch, r);
    return r;
  }

  /** 表示する文字列の組み直し（数え上げ中は数字だけ差し替え） */
  private layout(s: string) {
    if (s === this.shown) return;
    this.shown = s;
    const T = this.T, g = this.numInner;
    while (g.children.length) g.remove(g.children[0]);
    let x = 0;
    const parts: { ch: string; x: number }[] = [];
    for (const ch of s) { const G = this.glyph(ch); parts.push({ ch, x: x + (ch === '枚' ? 0.08 : 0) }); x += G.adv + (ch === '枚' ? 0.08 : 0); }
    for (const p of parts) {
      const G = this.glyph(p.ch);
      G.geos.forEach((geo, li) => { const m = new T.Mesh(geo, this.mats[LAYERS[li].mats]); m.position.x = p.x; m.position.y = p.ch === '枚' ? -0.02 : 0; g.add(m); });
    }
    g.position.set(-x / 2 + 0.05, -0.36, 0);
    // 画面幅に収める
    const visW = 2 * 16 * Math.tan((28 / 2) * Math.PI / 180) * (this.W / this.H);
    this.fit = Math.min(visW * 0.9 / (x + 0.5), 3.0);
  }
  private fit = 2;
  private lowQ = false; private fPrev = 0; private fSum = 0; private fN = 0;

  /** 大告知を再生（終了まで待つ）。準備できていなければ false */
  async play(n: number, tier: number, o: Opts = {}): Promise<boolean> {
    if (!this.ready || this.running) return false;
    this.running = true;
    const T = this.T;
    const ANT = [120, 420, 480, 600][tier], CNT = [380, 820, 1080, 1350][tier];
    const DUR = [1900, 3100, 3800, 4600][tier];
    this.cv.style.visibility = 'visible'; this.cv.style.opacity = '1';
    this.title.textContent = o.title ?? ''; this.title.className = 'jp3d-title' + (o.title ? ' on' : '');
    this.shown = ''; this.layout('+0枚');
    for (const s of this.shards) { s.m.visible = false; s.life = 0; }
    this.coinList = []; this.coins.count = 0;
    const sp = this.sparks.geometry.getAttribute('position') as import('three').BufferAttribute;
    const nS = sp.count;
    for (let i = 0; i < nS; i++) { sp.setXYZ(i, 0, -999, 0); this.sparkV[i * 4 + 3] = -1; }
    sp.needsUpdate = true;
    let landed = false, final = false, tf = 0, lastShown = -1, lastTick = 0;
    this.fPrev = 0; this.fSum = 0; this.fN = 0;
    let trauma = 0;
    const t0 = performance.now();
    // 検証用: window.__jpStep=true で 1 フレーム 1/60 秒の固定刻み、__jpHold=ms でその時刻に止める
    const W_ = window as unknown as { __jpStep?: boolean; __jpHold?: number; __jpAt?: number };
    let vf = 0;
    await new Promise<void>(done => {
      const frame = (rnow: number) => {
        let now = rnow;
        if ((W_ as { __jpBloom?: number }).__jpBloom !== undefined) this.bloom.enabled = (W_ as { __jpBloom?: number }).__jpBloom! > 0;
        if (W_.__jpStep) {
          const hold = W_.__jpHold ?? Infinity;
          if (vf * 1000 / 60 < hold) vf++;
          now = t0 + vf * 1000 / 60; W_.__jpAt = vf * 1000 / 60;
          if (vf * 1000 / 60 >= hold) { this.composer.render(); requestAnimationFrame(frame); return; }
        }
        const e = now - t0, sec = e / 1000;
        // 端末が重いときは自動で画質を下げる（にじみを止め、解像度を落とす）
        if (!W_.__jpStep && !this.lowQ) {
          if (this.fPrev) { this.fSum += rnow - this.fPrev; this.fN++; }
          this.fPrev = rnow;
          if (this.fN === 14 && this.fSum / this.fN > 34) { this.lowQ = true; this.bloom.enabled = false; this.composer.setPixelRatio(0.75); this.composer.setSize(this.W, this.H); }
        }
        const out = Math.min(1, Math.max(0, (DUR - e) / 320));
        // 溜め → 着弾
        const pow = e < ANT ? 0.15 + 0.6 * (e / ANT) : 1;
        if (!landed && e >= ANT) {
          landed = true; o.onLand?.(); trauma = 0.55 + tier * 0.15;
          this.burstShards(tier); this.burstSparks(0.8 + tier * 0.25);
        }
        const ea = e - ANT;
        // 数え上げ
        let val = 0;
        if (landed) {
          const kc = Math.min(1, ea / CNT);
          val = kc >= 1 ? n : Math.floor(n * (1 - (1 - kc) ** 2.2));
          if (val !== lastShown) { if (lastShown >= 0 && val !== n && now - lastTick > 45) { o.onTick?.(kc); lastTick = now; } lastShown = val; this.layout(`+${val}枚`); }
          if (kc >= 1 && !final) { final = true; tf = now; o.onFinal?.(); trauma = Math.max(trauma, 0.45 + tier * 0.12); this.dropCoins([12, 30, 50, 80][tier]); this.burstSparks(0.6 + tier * 0.2); }
        }
        // 数字の動き: 奥から飛び込み → 一瞬止め → わずかに戻って着地、確定で再度ドン
        let sc = 0.001;
        if (landed) sc = ea < 90 ? 2.8 - (ea / 90) * 1.75 : ea < 170 ? 1.05 : ea < 330 ? 1.05 - (ea - 170) / 160 * 0.05 : 1;
        if (final) sc *= 1 + 0.12 * Math.max(0, 1 - (now - tf) / 260);
        sc *= this.fit * (1 + 0.012 * Math.sin(sec * 6));
        this.numGroup.scale.setScalar(sc);
        this.numGroup.rotation.set(-0.24 + 0.03 * Math.sin(sec * 1.3), -0.3 + 0.06 * Math.sin(sec * 0.9), 0.015);
        this.numGroup.visible = landed;
        // ライト: スポットがゆっくり回り、面光源の帯が左右に走る
        this.key.position.set(-6 + 3 * Math.sin(sec * 1.4), 6, 10);
        this.key.target.position.set(0, this.numY, 0);
        const sw = ((sec * 0.75) % 1.6) / 1.6;
        this.sweep.position.set(-12 + 24 * sw, this.numY + 1, 4); this.sweep.lookAt(0, this.numY, 0);
        this.sweep.intensity = sw < 0.95 ? 10 : 0;
        // カメラの揺れ（揺れ量は trauma の二乗）
        trauma = Math.max(0, trauma - 1.6 / 60);
        const sh = trauma * trauma;
        this.cam.position.set((Math.random() - 0.5) * 0.5 * sh, (Math.random() - 0.5) * 0.5 * sh, 16 - (landed ? 0.6 * Math.min(1, ea / 2000) : 0));
        this.cam.rotation.z = (Math.random() - 0.5) * 0.03 * sh;
        // リング
        this.ringAnim(this.ring, landed ? ea : -1, 1);
        this.ringAnim(this.ring2, final ? now - tf : -1, 1.35);
        // 背景・糸・火花・破片・金貨
        this.bgMat.uniforms.uT.value = sec; this.bgMat.uniforms.uPow.value = pow;
        this.bgMat.uniforms.uBoom.value = landed ? Math.max(0, 1 - ea / 700) + (final ? Math.max(0, 1 - (now - tf) / 600) * 0.7 : 0) : 0;
        this.threadMat.uniforms.uT.value = sec; this.threadMat.uniforms.uA.value = (landed ? 1 : 0.4 * pow) * out;
        this.stepSparks(1 / 60); this.sparkMat.uniforms.uA.value = out;
        this.stepShards(1 / 60, out);
        this.stepCoins(1 / 60);
        // 後処理
        const flash = (landed ? Math.max(0, 1 - ea / 140) * 0.75 : 0) + (final ? Math.max(0, 1 - (now - tf) / 160) * 0.45 : 0);
        this.grade.uniforms.uFlash.value = flash;
        this.grade.uniforms.uCA.value = 0.0015 + 0.008 * sh;
        this.grade.uniforms.uFade.value = out;
        this.grade.uniforms.uT.value = sec;
        this.bloom.strength = 0.32 + 0.4 * (landed ? Math.max(0, 1 - ea / 500) : 0) + 0.04 * Math.sin(sec * 10);
        this.composer.render();
        if (e < DUR) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    this.cv.style.visibility = 'hidden'; this.title.className = 'jp3d-title';
    this.running = false;
    return true;
  }

  private ringAnim(r: import('three').Mesh, t: number, big: number) {
    const m = r.material as import('three').MeshBasicMaterial;
    if (t < 0 || t > 650) { m.opacity = 0; return; }
    const k = t / 650; const s = (1.5 + 9 * (1 - (1 - k) ** 3)) * big;
    r.scale.set(s, s * 0.6, 1); m.opacity = (1 - k) * 0.95;
  }

  private burstSparks(mult: number) {
    const sp = this.sparks.geometry.getAttribute('position') as import('three').BufferAttribute;
    const n = Math.floor(sp.count * Math.min(1, 0.5 * mult)); let k = 0;
    for (let i = 0; i < sp.count && k < n; i++) {
      if (this.sparkV[i * 4 + 3] > 0) continue;
      const a = Math.random() * Math.PI * 2, el = (Math.random() - 0.3) * 0.9, spd = 4 + Math.random() * 14;
      sp.setXYZ(i, (Math.random() - 0.5) * 0.6, this.numY + (Math.random() - 0.5) * 0.4, 0.5);
      this.sparkV[i * 4] = Math.cos(a) * spd; this.sparkV[i * 4 + 1] = Math.sin(a) * spd * 0.7; this.sparkV[i * 4 + 2] = el * spd;
      this.sparkV[i * 4 + 3] = 0.6 + Math.random() * 1.2; k++;
    }
    sp.needsUpdate = true;
  }
  private stepSparks(dt: number) {
    const sp = this.sparks.geometry.getAttribute('position') as import('three').BufferAttribute;
    const V = this.sparkV;
    for (let i = 0; i < sp.count; i++) {
      if (V[i * 4 + 3] <= 0) { if (V[i * 4 + 3] > -1) { sp.setY(i, -999); V[i * 4 + 3] = -1; } continue; }
      V[i * 4 + 3] -= dt; V[i * 4] *= 0.965; V[i * 4 + 1] = V[i * 4 + 1] * 0.965 - 9 * dt; V[i * 4 + 2] *= 0.965;
      sp.setXYZ(i, sp.getX(i) + V[i * 4] * dt, sp.getY(i) + V[i * 4 + 1] * dt, sp.getZ(i) + V[i * 4 + 2] * dt);
    }
    sp.needsUpdate = true;
  }

  private burstShards(tier: number) {
    const n = [26, 44, 58, 70][tier];
    this.shards.forEach((s, i) => {
      if (i >= n) { s.m.visible = false; return; }
      const a = Math.random() * Math.PI * 2, spd = 3 + Math.random() * 9;
      s.m.position.set((Math.random() - 0.5) * 1.2, this.numY + (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.6);
      s.v.set(Math.cos(a) * spd, Math.sin(a) * spd * 0.72, 1 + Math.random() * 7);
      s.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8);
      s.m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const k = 0.7 + Math.random() * 1.6; s.m.scale.set(k, k, 1);
      s.life = 2.2 + Math.random() * 1.2; s.m.visible = true;
    });
  }
  private stepShards(dt: number, out: number) {
    for (const s of this.shards) {
      if (!s.m.visible) continue;
      s.life -= dt; if (s.life <= 0) { s.m.visible = false; continue; }
      s.v.multiplyScalar(0.975); s.v.y -= 1.2 * dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
      const a = Math.min(1, s.life / 0.6) * out;
      (s.m.material as import('three').MeshPhysicalMaterial).opacity = a;
      ((s.m.children[0] as import('three').LineSegments).material as import('three').LineBasicMaterial).opacity = a;
    }
  }

  private dropCoins(n: number) {
    const T = this.T;
    for (let i = 0; i < n; i++) this.coinList.push({
      p: new T.Vector3((Math.random() - 0.5) * 10, this.numY + 4 + Math.random() * 5, -3.5 + Math.random() * 2),
      v: new T.Vector3((Math.random() - 0.5) * 1.5, -2 - Math.random() * 3, 0),
      rx: Math.random() * 6, ry: Math.random() * 6, wx: 4 + Math.random() * 8, wy: (Math.random() - 0.5) * 6, s: 0.35 + Math.random() * 0.3,
    });
  }
  private stepCoins(dt: number) {
    const T = this.T, M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3();
    let k = 0;
    for (const c of this.coinList) {
      c.v.y -= 9 * dt; c.p.addScaledVector(c.v, dt); c.rx += c.wx * dt; c.ry += c.wy * dt;
      if (c.p.y < this.numY - 14) continue;
      Q.setFromEuler(E.set(c.rx, c.ry, 0)); S.setScalar(c.s);
      M.compose(c.p, Q, S); this.coins.setMatrixAt(k++, M);
      if (k >= 90) break;
    }
    this.coins.count = k; this.coins.instanceMatrix.needsUpdate = true;
  }
}

// ---- 背景の爆発光 ----
const BG_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uT, uPow, uBoom, uAsp, uReel;
uniform vec2 uC;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main(){
  vec2 d = vUv - uC; d.x *= uAsp; d.y *= 1.25;
  float r = length(d), a = atan(d.y, d.x);
  // ベース（暗い赤銅 → 橙）
  vec3 col = mix(vec3(0.62, 0.17, 0.02), vec3(0.06, 0.01, 0.0), smoothstep(0.0, 0.85, r));
  // 火炎のゆらぎ（外へ流れる）
  float f = fbm(vec2(a * 3.0, r * 6.0 - uT * 1.6));
  float f2 = fbm(vec2(a * 9.0 + 3.0, r * 14.0 - uT * 3.0));
  col += vec3(0.55, 0.16, 0.02) * pow(f, 2.5) * smoothstep(0.9, 0.1, r);
  col *= 0.6 + 0.6 * f2;
  // 暗い岩肌のような煙（文字の背後のコントラスト）
  float rock = fbm(vec2(a * 5.0 + 1.7, r * 9.0 - uT * 0.9));
  col *= mix(1.0, 0.25, smoothstep(0.45, 0.75, rock) * smoothstep(0.12, 0.4, r));
  // 太い光の放射（ゆっくり回る）
  float rays = pow(abs(sin(a * 14.0 + uT * 0.25 + f * 1.5)), 22.0) + 0.6 * pow(abs(sin(a * 31.0 - uT * 0.18)), 48.0);
  col += vec3(0.9, 0.42, 0.08) * rays * smoothstep(0.9, 0.05, r) * 0.6;
  // 外へ飛ぶ細い光の筋（高速で流れる点線＝光速の線）
  float bins = 260.0, ab = (a + 3.14159) / 6.28318 * bins, id = floor(ab), fa = fract(ab);
  float thin = smoothstep(0.5, 0.0, abs(fa - 0.5) * (7.0 + h1(id) * 12.0));
  float spd = 0.6 + h1(id + 3.0) * 1.6;
  float dash = fract(r * (1.5 + h1(id + 7.0) * 2.5) - uT * spd - h1(id + 11.0));
  float streak = thin * smoothstep(0.0, 0.06, dash) * smoothstep(0.5, 0.12, dash) * step(0.6, h1(id + 19.0)) * smoothstep(0.1, 0.35, r);
  col += vec3(2.2, 1.3, 0.55) * streak * (0.5 + 1.2 * uBoom);
  // 白熱した中心（HDR。ここだけ強くにじむ）
  col += vec3(2.6, 1.6, 0.7) * exp(-r * 11.0) * (0.5 + 1.4 * uBoom);
  col += vec3(0.5, 0.2, 0.03) * exp(-r * 3.5);
  col *= uPow;
  // リールの手前は筋と中心光だけ残して暗く（後で透過させる）
  float reel = smoothstep(uReel + 0.02, uReel - 0.10, vUv.y);
  col *= mix(1.0, 0.06, reel);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---- 仕上げ: 色収差・周辺減光・閃光・フィルム粒子・リール部分の透過 ----
const GRADE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform float uCA, uFlash, uReel, uFade, uT;
varying vec2 vUv;
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 c = vUv - 0.5;
  vec2 o = c * uCA * 2.0;
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 col = vec3(texture2D(tDiffuse, vUv + o).r, base.g, texture2D(tDiffuse, vUv - o).b);
  col *= 1.0 - 0.45 * pow(length(c * vec2(1.0, 0.9)) * 1.25, 2.6);
  col += (h2(vUv * 911.0 + uT) - 0.5) * 0.025;
  col = mix(col, vec3(1.0, 0.97, 0.88), uFlash);
  // リールの部分は明るさを不透明度にして、リールが透けて見えるように（光だけが重なる）
  float reel = smoothstep(uReel + 0.02, uReel - 0.10, vUv.y);
  float lum = max(col.r, max(col.g, col.b));
  float a = mix(1.0, clamp(lum * lum * lum * 1.1, 0.0, 1.0), reel) * uFade;
  gl_FragColor = vec4(col * uFade, a);
}`;
