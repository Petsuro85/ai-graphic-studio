// 作風の部品：Y2K のクローム（gen.recipe.chrome）。人物全体を丸い金属の管（gen.volume）にし、面の向きで空と地面を映す（地平線の暗い線がくっきり）・強いつや・4つ角のきらめき。地は空色の段と泡
// 作り方の元：graphics_workspace/style_cmp_10_volume の 2
// 人物は種類ごとの色を使わず、全身が同じ金属（kinds は手足のまとまりの分け方にだけ効く）
// 条件：background（地の色の段 [上, 中, 下]）・bubbles（泡 [[x, y, 半径], …]／false）・sparkles（きらめき [[x, y, 大きさ], …]／false。前 に入る）
//       sky（映る空 [上の端, 正面]）・horizon（地平線 { at, width, color }。at は映り込みの上下 0〜1 の位置）・ground（映る地面 [地平線の側, 下の端]）
//       steps（{ sky, ground } 段の数）・light（つやの光の向き）・gloss（つや { power, at }／false）・shadow（落ち影 { color, opacity, dy }／false）・area・kinds
import { hash } from "../gen.mjs";
import { stepsOf } from "../gen_volume.mjs";
export function makeChrome(kit) {
  return (fig, { background = ["#9FD3FF", "#E9F1FF", "#F6D9FF"], bubbles = [[90, 110, 46], [520, 150, 28], [470, 500, 60], [130, 470, 22]],
    sparkles = [[208, 132, 22], [430, 92, 16], [300, 300, 13], [196, 420, 18], [60, 300, 12], [560, 330, 16], [330, 560, 10]],
    sky = ["#2F6FD6", "#F2F9FF"], horizon = {}, ground = ["#4A3D44", "#E3DCD8"], steps = {}, light = [-0.4, -0.7, 0.6], gloss = {}, shadow = {}, area, kinds } = {}) => {
    kit.needFigure(fig, "chrome");
    if (!(Array.isArray(background) && background.length === 3)) throw new Error("gen.recipe.chrome：background は地の色の段 [上, 中, 下] で書いてください");
    const h0 = horizon.at ?? 0.6, h1 = h0 + (horizon.width ?? 0.04);
    if (!(h0 > 0 && h1 < 1)) throw new Error("gen.recipe.chrome：horizon.at（地平線の位置）と width は、合わせて 0〜1 の間に収めてください");
    const G = kit.geoOf(), el = kit.el, Cl = kit.color, a = kit.areaOf(area, "chrome"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), st = 2 * K;
    const id = `ch_${hash(JSON.stringify([a, background])).toString(36)}`;
    // 映り込み：0（上の空）〜 h0（正面より少し下まで空）→ 地平線の暗い線 → 地面
    const env = (t) => {
      if (t < h0) return Cl.mix(sky[0], sky[1], (t / h0) ** 1.4);
      if (t < h1) return horizon.color ?? "#1E1A22";
      return Cl.mix(ground[0], ground[1], ((t - h1) / (1 - h1)) ** 0.8);
    };
    const lv = [...stepsOf(steps.sky ?? 12, 0, h0), h0, h1, ...stepsOf(steps.ground ?? 10, h1, 1)];
    const gl = gloss ? { power: gloss.power ?? 60, at: gloss.at ?? 0.45 } : null;
    let bg = el("defs", {}, el("linearGradient", { id: `${id}_空`, x1: 0, y1: 0, x2: 0, y2: 1 }, el("stop", { offset: 0, "stop-color": background[0] }) + el("stop", { offset: 0.6, "stop-color": background[1] }) + el("stop", { offset: 1, "stop-color": background[2] })));
    bg += kit.rect(a, `url(#${id}_空)`);
    if (bubbles) for (const [x, y, r] of bubbles) bg += el("circle", { cx: X(x), cy: Y(y), r: r * K, fill: "#FFFFFF", "fill-opacity": 0.25, stroke: "#FFFFFF", "stroke-width": 2 * K, "stroke-opacity": 0.8 }) + el("circle", { cx: X(x) - r * K * 0.35, cy: Y(y) - r * K * 0.4, r: r * K * 0.18, fill: "#FFFFFF", opacity: 0.8 });
    let body = shadow ? el("path", { d: G.d(G.move(fig.silhouette, 0, (shadow.dy ?? 10) * K)), fill: shadow.color ?? "#3A4F8F", opacity: shadow.opacity ?? 0.18 }) : "";
    for (const g of L.list) {
      const V = kit.volume(L.shapes[g], { step: st });
      body += V.paint(V.reflect(), lv, (t) => env(t === 0 ? 0 : t + 1e-6));
      if (gl) { const hi = V.bands(V.gloss(light, gl.power), [gl.at])[0]; if (hi && !G.isEmpty(hi)) body += el("path", { d: G.d(hi), fill: "#FFFFFF" }); }
    }
    // 4つ角のきらめき（前）
    const star = (x, y, r) => el("path", { d: `M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} Z`, fill: "#FFFFFF" });
    const fg = sparkles ? sparkles.map(([x, y, r]) => star(X(x), Y(y), r * K)).join("") : "";
    return kit.out(bg, body, L, fig, fg);
  };
}
