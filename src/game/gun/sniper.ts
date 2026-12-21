// IRON SIGHT: ジャッジGでサークルにバレットが止まったときの「スナイプ」演出（オリジナル）
// 台ごと暗転 → 中央へ光が集まる → 光に照らされて狙撃銃が浮かび上がる → 「発射!」で横スライドして引き金
// → スナイプ弾が飛ぶ → 白フラッシュ → （この後の精算で WIN）
import { sound } from '../audio.ts';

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

/** オーバーレイのDOM（.cabinet 直下に置く） */
export const SNIPE_FX = `<div class="snipe-fx">
  <div class="sn-black"></div>
  <canvas class="sn-cv" width="860" height="1440"></canvas>
  <div class="sn-glow"></div>
  <div class="sn-stage"><div class="sn-cam">${SNIPER_SVG}<i class="sn-flash"></i></div></div>
  <div class="sn-text"><span>発射!</span><small>FIRE</small></div>
  <div class="sn-trail"><i></i></div>
  <div class="sn-white"></div>
</div>`;

/** 中央に向かって光の粒が集まる（加算合成） */
function gather(cv: HTMLCanvasElement, cx: number, cy: number, color: string, ms: number) {
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  const P = Array.from({ length: 220 }, () => {
    const a = Math.random() * Math.PI * 2, r = 380 + Math.random() * 600;
    return { a, r, sp: 0.6 + Math.random() * 0.8, s: 1 + Math.random() * 2.6, d: Math.random() * 0.35 };
  });
  const t0 = performance.now();
  return new Promise<void>(res => {
    const step = (now: number) => {
      const t = (now - t0) / ms;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (const p of P) {
        const k = Math.min(1, Math.max(0, (t - p.d) / (1 - p.d)) * p.sp);
        const e = k * k * k;                     // 加速しながら中心へ
        const r = p.r * (1 - e), a = p.a + e * 1.4; // わずかに渦を巻く
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.62;
        const al = Math.min(1, k * 3) * (1 - Math.max(0, k - 0.92) * 12);
        if (al <= 0) continue;
        ctx.fillStyle = color.replace('A', String(al));
        ctx.beginPath(); ctx.arc(x, y, p.s * (1 + e), 0, Math.PI * 2); ctx.fill();
      }
      // 中心の光核
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 30 + 160 * t);
      g.addColorStop(0, color.replace('A', String(Math.min(1, t * 1.2))));
      g.addColorStop(1, color.replace('A', '0'));
      ctx.fillStyle = g; ctx.fillRect(cx - 220, cy - 220, 440, 440);
      if (t < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
}

/**
 * スナイプ演出を再生（約4.8秒）。cab = .cabinet、screen = .screen（銃はその中央の高さに出す）
 * gold: 7停止など上位の命中なら金色の光
 */
export async function playSnipe(cab: HTMLElement, screen: HTMLElement, gold: boolean, vibe?: (p: number[]) => void) {
  const fx = cab.querySelector<HTMLElement>('.snipe-fx')!;
  const cv = fx.querySelector<HTMLCanvasElement>('.sn-cv')!;
  void screen;
  const cy = cab.offsetHeight * 0.4, cx = cab.offsetWidth / 2;
  fx.style.setProperty('--cy', `${cy}px`);
  fx.dataset.c = gold ? 'gold' : 'cyan';
  fx.className = 'snipe-fx';
  cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height);
  void fx.offsetWidth;
  // 1) 台ごと暗転＋無音
  sound.bgm('NONE');
  fx.classList.add('on');
  sound.snipeDark();
  await sleep(450);
  // 2) 中央へ光が集まる
  sound.riser(1.9);
  const col = gold ? 'rgba(255,214,90,A)' : 'rgba(120,230,255,A)';
  const g = gather(cv, cx, cy, col, 1900);
  await sleep(900);
  // 3) 光に照らされて銃が浮かび上がる
  fx.classList.add('reveal');
  await g;
  sound.stepup(4);
  await sleep(1100);
  // 4) 「発射!」→ 画面が横スライドして引き金に寄る → 引き金が引かれる
  fx.classList.add('fire');
  sound.cutin();
  vibe?.([40]);
  await sleep(520);
  fx.classList.add('pull');
  sound.lever();
  await sleep(260);
  // 5) 発砲: 銃口へスライドバック、マズルフラッシュとスナイプ弾
  fx.classList.add('shot');
  sound.snipeShot();
  vibe?.([90, 40, 60]);
  await sleep(650);
  // 6) 白フラッシュで抜ける（この後の精算で WIN）
  fx.classList.add('white');
  await sleep(420);
  fx.className = 'snipe-fx';
}
