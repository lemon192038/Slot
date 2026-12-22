// IRON SIGHT: ジャッジGでサークルにバレットが止まったときの「スナイプ」演出（オリジナル）
// 暗転 → 画面の端から渦を描いてエネルギーが集まり球体に → 光が増すにつれ、球が3D狙撃銃の銃口にあると分かる
// → 「撃て!」→ 画面スライドで引き金 → 3カメ（一人称・三人称・正面）で発射 → 回転しながら空気を裂いて飛ぶ弾
// → 報酬の文字を弾が貫通して終わり
import { sound } from '../audio.ts';
import { glyphHTML } from './win3d.ts';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** 横向きの狙撃銃（銃口が左）。円筒は縦グラデーション＋スペキュラ、樹脂はマット、エッジにリムライト */
export const SNIPER_SVG = `<svg class="sn-svg" viewBox="0 0 1000 300" xmlns="http://www.w3.org/2000/svg">
<defs>
  <linearGradient id="snMetal" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#3a424c"/><stop offset=".16" stop-color="#9aa6b3"/><stop offset=".28" stop-color="#f4f8fc"/>
    <stop offset=".38" stop-color="#7d8894"/><stop offset=".62" stop-color="#262b32"/><stop offset=".86" stop-color="#14171b"/><stop offset="1" stop-color="#4b5866"/>
  </linearGradient>
  <linearGradient id="snDark" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4a525c"/><stop offset=".22" stop-color="#2a3038"/><stop offset=".5" stop-color="#16191d"/><stop offset="1" stop-color="#08090b"/>
  </linearGradient>
  <linearGradient id="snTan" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#d6c29a"/><stop offset=".12" stop-color="#b59d72"/><stop offset=".55" stop-color="#8a7552"/><stop offset=".9" stop-color="#5a4b34"/><stop offset="1" stop-color="#7d6a4c"/>
  </linearGradient>
  <linearGradient id="snRubber" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#2b2b2b"/><stop offset=".5" stop-color="#111"/><stop offset="1" stop-color="#333"/>
  </linearGradient>
  <radialGradient id="snLens" cx=".4" cy=".35" r=".7">
    <stop offset="0" stop-color="#e8fbff"/><stop offset=".18" stop-color="#7fd8ff"/><stop offset=".5" stop-color="#2a4fa8"/><stop offset=".8" stop-color="#3a1f6a"/><stop offset="1" stop-color="#05060a"/>
  </radialGradient>
  <linearGradient id="snBrass" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff0b8"/><stop offset=".4" stop-color="#d6a640"/><stop offset="1" stop-color="#6e4a12"/>
  </linearGradient>
  <linearGradient id="snSheen" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <pattern id="snKnurl" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="5" height="5" fill="#2b2620"/><rect width="2.4" height="2.4" fill="#6b5a40"/>
  </pattern>
  <filter id="snWhite"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
  <mask id="snMask" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="300"><use href="#snGun" filter="url(#snWhite)"/></mask>
  <filter id="snSoft" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
</defs>
<g id="snGun">
<!-- 接地影 -->
<ellipse cx="520" cy="262" rx="420" ry="16" fill="#000" opacity=".55" filter="url(#snSoft)"/>
<!-- 二脚（折りたたみ） -->
<g>
  <rect x="330" y="160" width="150" height="9" rx="4" fill="url(#snDark)"/>
  <rect x="340" y="169" width="130" height="5" rx="2.5" fill="url(#snMetal)"/>
  <circle cx="472" cy="164" r="8" fill="url(#snMetal)" stroke="#0a0b0d" stroke-width="1.5"/>
  <rect x="326" y="158" width="12" height="18" rx="5" fill="#111"/>
</g>
<!-- 銃身（フルート加工） -->
<path d="M70 130 L440 133 L440 147 L70 150 Z" fill="url(#snMetal)"/>
<g stroke="#11151a" stroke-width="1.6" opacity=".75"><line x1="110" y1="136" x2="290" y2="137"/><line x1="110" y1="144" x2="290" y2="143"/></g>
<g stroke="#e9f1f8" stroke-width=".9" opacity=".5"><line x1="110" y1="134.5" x2="290" y2="135.5"/><line x1="110" y1="142.5" x2="290" y2="141.5"/></g>
<!-- マズルブレーキ -->
<g>
  <rect x="14" y="123" width="62" height="34" rx="5" fill="url(#snMetal)" stroke="#0b0d10" stroke-width="2"/>
  <g fill="#07080a"><rect x="22" y="128" width="9" height="24" rx="3"/><rect x="37" y="128" width="9" height="24" rx="3"/><rect x="52" y="128" width="9" height="24" rx="3"/></g>
  <g fill="#cfd8e2" opacity=".45"><rect x="22" y="128" width="9" height="3" rx="1.5"/><rect x="37" y="128" width="9" height="3" rx="1.5"/><rect x="52" y="128" width="9" height="3" rx="1.5"/></g>
  <rect x="8" y="128" width="9" height="24" rx="3" fill="url(#snDark)"/>
  <circle class="sn-bore" cx="10" cy="140" r="4" fill="#000"/>
</g>
<!-- ハンドガード（M-LOKスロット） -->
<path d="M290 116 L560 112 L560 166 L290 163 Q282 140 290 116 Z" fill="url(#snDark)" stroke="#05060a" stroke-width="2"/>
<g fill="#050608" stroke="#3a434d" stroke-width=".8">
  <rect x="312" y="131" width="34" height="9" rx="4.5"/><rect x="360" y="131" width="34" height="9" rx="4.5"/><rect x="408" y="130" width="34" height="9" rx="4.5"/><rect x="456" y="130" width="34" height="9" rx="4.5"/><rect x="504" y="129" width="34" height="9" rx="4.5"/>
  <rect x="312" y="147" width="34" height="8" rx="4"/><rect x="360" y="147" width="34" height="8" rx="4"/><rect x="408" y="147" width="34" height="8" rx="4"/><rect x="456" y="147" width="34" height="8" rx="4"/>
</g>
<path d="M292 118 L558 114" stroke="#8fa0b2" stroke-width="2" opacity=".55"/>
<!-- 上部レール -->
<rect x="300" y="104" width="430" height="10" fill="url(#snDark)"/>
<g fill="#0a0c0f"><rect x="306" y="104" width="6" height="5"/><rect x="320" y="104" width="6" height="5"/><rect x="334" y="104" width="6" height="5"/><rect x="348" y="104" width="6" height="5"/><rect x="362" y="104" width="6" height="5"/><rect x="376" y="104" width="6" height="5"/><rect x="390" y="104" width="6" height="5"/><rect x="404" y="104" width="6" height="5"/><rect x="418" y="104" width="6" height="5"/><rect x="432" y="104" width="6" height="5"/><rect x="446" y="104" width="6" height="5"/><rect x="460" y="104" width="6" height="5"/><rect x="474" y="104" width="6" height="5"/><rect x="488" y="104" width="6" height="5"/><rect x="502" y="104" width="6" height="5"/><rect x="516" y="104" width="6" height="5"/><rect x="530" y="104" width="6" height="5"/><rect x="544" y="104" width="6" height="5"/><rect x="558" y="104" width="6" height="5"/><rect x="572" y="104" width="6" height="5"/><rect x="586" y="104" width="6" height="5"/><rect x="600" y="104" width="6" height="5"/><rect x="614" y="104" width="6" height="5"/><rect x="628" y="104" width="6" height="5"/><rect x="642" y="104" width="6" height="5"/><rect x="656" y="104" width="6" height="5"/><rect x="670" y="104" width="6" height="5"/><rect x="684" y="104" width="6" height="5"/><rect x="698" y="104" width="6" height="5"/><rect x="712" y="104" width="6" height="5"/></g>
<!-- マガジン -->
<path d="M598 164 L652 164 L648 222 Q646 230 636 230 L612 230 Q602 230 601 222 Z" fill="url(#snDark)" stroke="#040506" stroke-width="2"/>
<rect x="604" y="176" width="40" height="4" rx="2" fill="#3a434d"/><rect x="604" y="196" width="40" height="4" rx="2" fill="#3a434d"/>
<!-- レシーバー -->
<path d="M556 110 L726 110 Q734 110 734 120 L734 162 Q734 168 726 168 L556 168 Z" fill="url(#snMetal)" stroke="#0a0c0f" stroke-width="2"/>
<rect x="600" y="122" width="96" height="16" rx="3" fill="#0b0d10"/>
<rect x="604" y="125" width="88" height="10" rx="2" fill="url(#snMetal)" opacity=".85"/>
<path d="M560 114 L728 114" stroke="#fff" stroke-width="2.5" opacity=".55"/>
<g fill="#1a1e24" stroke="#9aa6b3" stroke-width=".8"><circle cx="572" cy="154" r="4"/><circle cx="716" cy="154" r="4"/></g>
<!-- ボルトハンドル -->
<path d="M694 136 Q712 140 718 162 L726 186" stroke="url(#snMetal)" stroke-width="7" fill="none" stroke-linecap="round"/>
<circle cx="728" cy="194" r="12" fill="url(#snMetal)" stroke="#0a0c0f" stroke-width="2"/>
<circle cx="724" cy="190" r="4" fill="#fff" opacity=".7"/>
<!-- スコープ（マウントリング・タレット・対物/接眼レンズ） -->
<g>
  <rect x="505" y="84" width="26" height="24" rx="3" fill="url(#snDark)"/><rect x="655" y="84" width="26" height="24" rx="3" fill="url(#snDark)"/>
  <rect x="502" y="62" width="32" height="30" rx="5" fill="url(#snDark)" stroke="#05060a" stroke-width="1.5"/>
  <rect x="652" y="62" width="32" height="30" rx="5" fill="url(#snDark)" stroke="#05060a" stroke-width="1.5"/>
  <path d="M470 64 L760 64 L760 86 L470 86 Z" fill="url(#snMetal)"/>
  <path d="M420 50 L476 58 L476 92 L420 100 Z" fill="url(#snMetal)" stroke="#0a0c0f" stroke-width="2"/>
  <ellipse cx="420" cy="75" rx="8" ry="25" fill="url(#snLens)" stroke="#0a0c0f" stroke-width="2"/>
  <ellipse class="sn-glint" cx="417" cy="66" rx="2.5" ry="7" fill="#fff" opacity=".9"/>
  <rect x="572" y="36" width="30" height="28" rx="4" fill="url(#snMetal)" stroke="#0a0c0f" stroke-width="1.5"/>
  <g stroke="#14181d" stroke-width="1.4"><line x1="577" y1="38" x2="577" y2="62"/><line x1="582" y1="38" x2="582" y2="62"/><line x1="587" y1="38" x2="587" y2="62"/><line x1="592" y1="38" x2="592" y2="62"/><line x1="597" y1="38" x2="597" y2="62"/></g>
  <rect x="568" y="32" width="38" height="7" rx="3" fill="url(#snDark)"/>
  <circle cx="620" cy="75" r="10" fill="url(#snMetal)" stroke="#0a0c0f" stroke-width="1.5"/>
  <path d="M740 58 L792 54 L792 96 L740 92 Z" fill="url(#snDark)" stroke="#05060a" stroke-width="2"/>
  <rect x="748" y="56" width="5" height="38" fill="#3a434d"/><rect x="760" y="56" width="5" height="38" fill="#3a434d"/>
  <path d="M474 66 L758 66" stroke="#fff" stroke-width="2" opacity=".7"/>
</g>
<!-- シャーシ・ストック（タン） -->
<path d="M730 112 L840 108 L960 98 L992 96 L992 202 L960 200 L890 186 Q860 176 838 176 L800 176 L770 168 L734 168 Z" fill="url(#snTan)" stroke="#2e261a" stroke-width="2.5"/>
<path d="M860 130 L950 124 Q958 124 958 132 L958 160 Q958 168 950 168 L880 166 Q858 160 856 146 Z" fill="#0a0908" opacity=".85"/>
<path d="M820 94 L948 86 Q956 86 956 94 L956 104 L820 110 Z" fill="url(#snTan)" stroke="#2e261a" stroke-width="2"/>
<rect x="874" y="98" width="10" height="16" rx="2" fill="url(#snMetal)"/>
<path d="M734 114 L990 100" stroke="#f3e6c8" stroke-width="2" opacity=".6"/>
<rect x="988" y="90" width="12" height="116" rx="4" fill="url(#snRubber)" stroke="#000" stroke-width="1.5"/>
<!-- ピストルグリップ -->
<path d="M770 166 L812 166 Q818 168 822 180 L846 244 Q850 256 838 258 L812 260 Q800 260 797 250 L772 184 Z" fill="url(#snKnurl)" stroke="#1e1912" stroke-width="2.5"/>
<path d="M776 170 L808 170 L832 236" stroke="#d6c29a" stroke-width="2" fill="none" opacity=".5"/>
<!-- トリガーガード -->
<path d="M704 168 L704 196 Q704 214 724 214 L768 214 Q778 214 778 204 L778 168" stroke="url(#snMetal)" stroke-width="6" fill="none"/>
<!-- 引き金（ピボット 730,170） -->
<g class="sn-trig"><path d="M726 168 Q738 172 740 186 Q741 198 732 206 L728 203 Q734 194 732 184 Q730 176 722 172 Z" fill="url(#snBrass)" stroke="#3a2608" stroke-width="1.5"/></g>
</g>
<!-- 照明が走る光沢（銃のシルエットでマスク） -->
<g mask="url(#snMask)"><rect class="sn-sheen" x="-260" y="0" width="200" height="300" fill="url(#snSheen)"/></g>
</svg>`;


/** 銃側面（3カメの三人称用）: ID衝突を避けて別IDに置換 */
const SIDE_SVG = SNIPER_SVG.replace(/sn([A-Z])/g, 'c2$1').replace('class="sn-svg"', 'class="c2-svg"').replace('class="sn-trig"', 'class="c2-trig"').replace('class="sn-bore"', 'class="c2-bore"');

/** 飛翔する弾（参考画像の形: 黒い先端・銅の弾頭・くすんだネック・真鍮のケース・リム）。ライフリング痕が回転する */
export const BULLET_SVG = `<svg class="bl-svg" viewBox="0 0 700 130" xmlns="http://www.w3.org/2000/svg">
<defs>
  <linearGradient id="blCu" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#5a2410"/><stop offset=".14" stop-color="#b8643c"/><stop offset=".3" stop-color="#ffd2b4"/><stop offset=".42" stop-color="#e39068"/>
    <stop offset=".72" stop-color="#9a4a26"/><stop offset="1" stop-color="#3e1606"/>
  </linearGradient>
  <linearGradient id="blBr" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#5a420a"/><stop offset=".12" stop-color="#c9a136"/><stop offset=".26" stop-color="#fff6c4"/><stop offset=".4" stop-color="#e8c458"/>
    <stop offset=".7" stop-color="#a98318"/><stop offset=".92" stop-color="#5e4508"/><stop offset="1" stop-color="#8a6a16"/>
  </linearGradient>
  <linearGradient id="blNk" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#3c382c"/><stop offset=".28" stop-color="#d8d2b8"/><stop offset=".5" stop-color="#8d866a"/><stop offset="1" stop-color="#2e2a1e"/>
  </linearGradient>
  <radialGradient id="blTip" cx=".6" cy=".35" r=".7"><stop offset="0" stop-color="#666"/><stop offset=".5" stop-color="#1a1a1a"/><stop offset="1" stop-color="#000"/></radialGradient>
  <pattern id="blRifle" width="40" height="26" patternUnits="userSpaceOnUse" patternTransform="skewX(-35)">
    <rect width="40" height="26" fill="none"/><rect x="0" y="0" width="40" height="3" fill="#3e1606" opacity=".55"/><rect x="0" y="3" width="40" height="1.5" fill="#ffd8c0" opacity=".35"/>
    <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="0 26" dur=".09s" repeatCount="indefinite" additive="sum"/>
  </pattern>
  <pattern id="blCase" width="120" height="86" patternUnits="userSpaceOnUse">
    <rect width="120" height="86" fill="none"/><rect x="20" y="8" width="70" height="2" fill="#5e4508" opacity=".35"/><rect x="40" y="50" width="50" height="2" fill="#fff6c4" opacity=".3"/>
    <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="0 86" dur=".12s" repeatCount="indefinite"/>
  </pattern>
  <clipPath id="blCuClip"><path d="M20 52 Q90 36 212 38 L212 92 Q90 94 20 78 Z"/></clipPath>
  <clipPath id="blBodyClip"><path d="M330 22 L656 22 L656 108 L330 108 Z"/></clipPath>
</defs>
<path d="M20 52 Q90 36 212 38 L212 92 Q90 94 20 78 Z" fill="url(#blCu)"/>
<g clip-path="url(#blCuClip)"><rect x="0" y="30" width="220" height="70" fill="url(#blRifle)"/></g>
<ellipse cx="18" cy="65" rx="14" ry="13" fill="url(#blTip)"/>
<path d="M210 38 L286 38 L286 92 L210 92 Z" fill="url(#blNk)"/>
<path d="M286 38 L330 22 L330 108 L286 92 Z" fill="url(#blBr)"/>
<path d="M330 22 L656 22 L656 108 L330 108 Z" fill="url(#blBr)"/>
<g clip-path="url(#blBodyClip)"><rect x="330" y="22" width="326" height="86" fill="url(#blCase)"/></g>
<rect x="656" y="30" width="10" height="70" fill="#6e5310"/>
<path d="M666 16 L682 16 Q688 16 688 24 L688 106 Q688 114 682 114 L666 114 Z" fill="url(#blBr)" stroke="#5e4508" stroke-width="1.5"/>
</svg>`;

/** オーバーレイのDOM（.cabinet 直下に置く） */
export const SNIPE_FX = `<div class="snipe-fx">
  <div class="sn-black"></div>
  <div class="sn-scene">
    <div class="sn-stage"><div class="sn-rig">${SNIPER_SVG}</div></div>
    <div class="sn-dark"></div>
    <canvas class="sn-cv" width="860" height="1440"></canvas>
    <div class="sn-orb"><i></i></div>
    <div class="sn-text"><span>撃て!</span><small>SLIDE TO FIRE</small><b class="sn-hint"><i></i></b></div>
  </div>
  <div class="sn-cams">
    <div class="cam c1"><div class="cam-in"><div class="c1-sky"></div><div class="c1-target"></div>
      <div class="c1-scope"><i class="c1-h"></i><i class="c1-v"></i><i class="c1-ring"></i></div><div class="c1-barrel"></div><i class="c1-flash"></i></div><label>CAM 1</label></div>
    <div class="cam c2"><div class="cam-in"><div class="c2-rig">${SIDE_SVG}<i class="c2-flash"></i></div><i class="c2-smoke s1"></i><i class="c2-smoke s2"></i><i class="c2-smoke s3"></i></div><label>CAM 2</label></div>
    <div class="cam c3"><div class="cam-in"><div class="c3-brake"><i class="c3-bore"></i><i class="c3-port l"></i><i class="c3-port r"></i></div><i class="c3-flash"></i><i class="c3-round"></i></div><label>CAM 3</label></div>
  </div>
  <div class="sn-fly">
    <canvas class="fly-cv" width="860" height="1440"></canvas>
    <div class="fly-reward"><span class="rw-top"></span><span class="rw-bot"></span><i class="rw-hole"></i><small class="rw-sub"></small></div>
    <div class="fly-bullet"><i class="vx v1"></i><i class="vx v2"></i><i class="vx v3"></i><i class="vx v4"></i><i class="fly-cone"></i>${BULLET_SVG}</div>
  </div>
  <div class="sn-white"></div>
</div>`;

type Pt = { x: number; y: number };

/** 画面の端から渦を描いて pt に集まるエネルギー（加算合成）。stop() まで弱く回り続ける */
function swirl(cv: HTMLCanvasElement, pt: () => Pt, color: string, ms: number) {
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  const mk = () => ({ a: Math.random() * Math.PI * 2, r: 700 + Math.random() * 500, sp: .7 + Math.random() * .6, s: 1 + Math.random() * 2.8, d: Math.random() * .5, t0: 0 });
  const P = Array.from({ length: 320 }, mk);
  let run = true; const t0 = performance.now();
  const step = (now: number) => {
    if (!run) return;
    const t = (now - t0) / ms; const c = pt();
    // 残像は透明方向へフェード（下の銃を隠さない）
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,.24)'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of P) {
      // t>1 以降は粒を端から再投入して流れ続ける（チャージ維持）
      let k = (t - p.d - p.t0) / (1 - p.d) * p.sp;
      if (k > 1) { Object.assign(p, mk(), { t0: t - .1, d: 0, r: 500 + Math.random() * 300, sp: 1.4 }); k = 0; }
      if (k < 0) continue;
      const e = k * k;
      const r = p.r * (1 - e), a = p.a + e * 5.2;     // 渦を描いて中心へ
      const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r * .85;
      const al = Math.min(1, k * 4) * (t > 1 ? .5 : 1);
      ctx.strokeStyle = color.replace('A', String(al)); ctx.lineWidth = p.s;
      const a2 = a - .08, r2 = r * 1.05;
      ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a2) * r2, c.y + Math.sin(a2) * r2 * .85); ctx.lineTo(x, y); ctx.stroke();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return () => { run = false; ctx.clearRect(0, 0, W, H); };
}

/** 弾の飛翔: 中心から放射状に流れる風切り線（前進している感） */
function streaks(cv: HTMLCanvasElement, ms: number) {
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height, cx = W * .55, cy = H * .5;
  const L = Array.from({ length: 140 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random() * 600, v: 18 + Math.random() * 40, w: .6 + Math.random() * 2 }));
  const t0 = performance.now();
  return new Promise<void>(res => {
    const step = (now: number) => {
      const t = (now - t0) / ms;
      ctx.globalCompositeOperation = 'source-over';
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 900);
      g.addColorStop(0, '#0d2238'); g.addColorStop(1, '#02050a');
      ctx.fillStyle = g; ctx.globalAlpha = .55; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      for (const l of L) {
        l.r += l.v * (1 + l.r / 300);
        if (l.r > 1100) { l.r = Math.random() * 80; l.a = Math.random() * Math.PI * 2; }
        const x1 = cx + Math.cos(l.a) * l.r, y1 = cy + Math.sin(l.a) * l.r;
        const x0 = cx + Math.cos(l.a) * l.r * .82, y0 = cy + Math.sin(l.a) * l.r * .82;
        ctx.strokeStyle = `rgba(170,220,255,${Math.min(.8, l.r / 600)})`; ctx.lineWidth = l.w;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      if (t < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
}

/** 要素の中心を .cabinet の座標系（拡大縮小前）で求める */
function centerIn(el: Element, cab: HTMLElement): Pt {
  const a = el.getBoundingClientRect(), b = cab.getBoundingClientRect();
  const k = b.width / cab.offsetWidth || 1;
  return { x: (a.left + a.width / 2 - b.left) / k, y: (a.top + a.height / 2 - b.top) / k };
}

export interface SnipeOpts {
  gold: boolean;
  reward: string;            // 貫通される報酬の文字（例: +100枚 / ナイトレイド）
  sub?: string;              // 小さく添える文字（例: WIN）
  vibe?: (p: number[]) => void;
  /** 「撃て!」でスライド待ちになったら呼ぶ。渡された fire() をキー（T/PUSH/Space）からも呼べる */
  onArm?: (fire: (() => void) | null) => void;
}

/** スナイプ演出（約10秒＋スライド待ち。8秒スライドがなければ自動発射） */
export async function playSnipe(cab: HTMLElement, o: SnipeOpts) {
  const fx = cab.querySelector<HTMLElement>('.snipe-fx')!;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => fx.querySelector<T>(s)!;
  const cv = $<HTMLCanvasElement>('.sn-cv');
  fx.className = 'snipe-fx';
  fx.dataset.c = o.gold ? 'gold' : 'cyan';
  const rw = glyphHTML(o.reward, 'chrome');   // 数字は 3D グリフ
  $('.rw-top').innerHTML = rw; $('.rw-bot').innerHTML = rw; $('.rw-sub').textContent = o.sub ?? 'WIN';
  void fx.offsetWidth;

  // 1) 台ごと暗転・無音
  sound.bgm('NONE');
  fx.classList.add('on');
  sound.snipeDark();
  await sleep(420);

  // 2) 渦を描いて集まるエネルギー → 球体。球は銃口（銃はまだ闇の中）
  const bore = $('.sn-bore');
  const muzzle = () => centerIn(bore, cab);
  const m0 = muzzle();
  fx.style.setProperty('--mx', `${m0.x}px`); fx.style.setProperty('--my', `${m0.y}px`);
  const col = o.gold ? 'rgba(255,210,90,A)' : 'rgba(110,225,255,A)';
  const stopSwirl = swirl(cv, muzzle, col, 2300);
  fx.classList.add('charge');
  sound.riser(2.6);
  // 3) 光が増すにつれ、球が狙撃銃の銃口にあると分かる
  const dark = $('.sn-dark'); const t0 = performance.now();
  await new Promise<void>(res => {
    const f = (now: number) => {
      const t = Math.min(1, (now - t0) / 3000);
      const r = Math.max(0, (t - .3) / .7) ** 1.4 * 820;
      const m = muzzle();
      dark.style.background = `radial-gradient(circle at ${m.x}px ${m.y}px, rgba(0,0,0,0) ${r * .35}px, rgba(0,0,0,.55) ${r * .7 + 20}px, rgba(0,0,0,.97) ${r + 60}px)`;
      fx.style.setProperty('--lit', String(.05 + t * .95));
      if (t < 1) requestAnimationFrame(f); else res();
    };
    requestAnimationFrame(f);
  });
  fx.classList.add('lit');
  sound.stepup(5);
  await sleep(500);

  // 4) 「撃て!」→ 画面スライドで発射（キー・ライフルでも可、8秒で自動）
  fx.classList.add('arm');
  sound.cutin(); o.vibe?.([30]);
  await new Promise<void>(res => {
    let done = false, sx = 0, sy = 0, down = false;
    const fire = () => { if (done) return; done = true; clearTimeout(auto); fx.removeEventListener('pointerdown', pd); fx.removeEventListener('pointermove', pm); fx.removeEventListener('pointerup', pu); o.onArm?.(null); res(); };
    const pd = (e: PointerEvent) => { down = true; sx = e.clientX; sy = e.clientY; };
    const pm = (e: PointerEvent) => { if (down && Math.hypot(e.clientX - sx, e.clientY - sy) > 45) fire(); };
    const pu = () => { down = false; };
    fx.addEventListener('pointerdown', pd); fx.addEventListener('pointermove', pm); fx.addEventListener('pointerup', pu);
    const auto = window.setTimeout(fire, 8000);
    o.onArm?.(fire);
  });

  // 5) 引き金を引く（引き金へ寄る）
  fx.classList.remove('arm'); fx.classList.add('pull');
  sound.lever();
  await sleep(450);
  fx.classList.add('pulled');
  await sleep(260);
  stopSwirl();

  // 6) 発射の瞬間を 3 カメで（一人称・三人称・正面）
  fx.classList.add('cams');
  sound.snipeShot(); o.vibe?.([90, 40, 60]);
  await sleep(200); sound.stopSpecial();
  await sleep(200); sound.stopSpecial();
  await sleep(1150);

  // 7) 回転しながら空気を裂いて飛ぶ弾 → 報酬の文字を貫通
  fx.classList.add('fly');
  sound.riser(1.6);
  const fly = streaks($<HTMLCanvasElement>('.fly-cv'), 2900);
  await sleep(1500);
  fx.classList.add('approach');
  await sleep(950);
  fx.classList.add('pierce');
  sound.snipeShot(); o.vibe?.([60]);
  await fly;
  await sleep(500);

  // 8) 白フラッシュで抜ける（この後の精算で WIN）
  fx.classList.add('white');
  await sleep(450);
  fx.className = 'snipe-fx';
  fx.style.removeProperty('--lit');
}
