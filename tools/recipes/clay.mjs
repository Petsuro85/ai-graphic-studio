// 作風の部品：クレイモーフィズム（gen.recipe.clay）。パステルの粘土。縁だけ丸く上は平らな立体（gen.volume）に、やわらかい陰・小さなつや・ぼかした落ち影。地に粘土の玉
// 作り方の元：graphics_workspace/style_cmp_10_volume の 1
// 条件：background・blobs（地の粘土の玉 [[x, y, 半径, 色], …]。600px 四方での値／false）・colors（種類ごとの色）
//       light（光の向き [x, y, z]）・round（丸みの深さ。600px 四方での値）・steps（陰の段の数）・gloss（つや { power, at, opacity }／false）
//       shadow（落ち影 { color, opacity, dx, dy, blur }／false）・area・kinds
import { hash } from "../gen.mjs";
import { stepsOf } from "../gen_volume.mjs";
export const CLAY_COLORS = { 肌: "#FFC9A8", 髪: "#7B6CF6", 胴: "#FF8FB1", 脚: "#6EC6FF", 靴: "#FFFFFF", 道具: "#7B6CF6" };
export function makeClay(kit) {
  return (fig, { background = "#ECE6FF", blobs = [[95, 120, 52, "#FFD66E"], [520, 470, 70, "#9EE6C8"], [500, 110, 30, "#FF8FB1"], [110, 500, 36, "#6EC6FF"]],
    colors = {}, light = [-0.45, -0.6, 0.66], round = 26, steps = 14, gloss = {}, shadow = {}, area, kinds } = {}) => {
    kit.needFigure(fig, "clay");
    if (!(Number.isInteger(steps) && steps >= 2 && steps <= 40)) throw new Error("gen.recipe.clay：steps（陰の段の数）は 2〜40 の整数で書いてください");
    if (blobs !== false && !(Array.isArray(blobs) && blobs.every((b) => Array.isArray(b) && b.length === 4))) throw new Error("gen.recipe.clay：blobs は [[x, y, 半径, 色], …] か false で書いてください");
    const G = kit.geoOf(), el = kit.el, Cl = kit.color, a = kit.areaOf(area, "clay"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds);
    const C = kit.colorsFor(L, { ...CLAY_COLORS, ...colors }, "clay"), lv = stepsOf(steps), st = 2 * K;
    const id = `cl_${hash(JSON.stringify([a, background, light, shadow])).toString(36)}`;
    const lit = (V) => V.light(light, { ambient: 0.18, gain: 0.82 });
    // 粘土の色：暗い側は少し濃く鮮やかに → 本来の色（0.7）→ 明るい側は少し明るく淡く
    const clayColor = (base) => (t) => (t < 0.7 ? Cl.mix(Cl.shade(base, -0.2, 1.1), base, t / 0.7) : Cl.mix(base, Cl.shade(base, 0.09, 0.8), (t - 0.7) / 0.3));
    const gl = gloss ? { power: gloss.power ?? 24, at: gloss.at ?? 0.5, opacity: gloss.opacity ?? 0.55 } : null;
    const sh = shadow ? { color: shadow.color ?? "#6B5CB8", opacity: shadow.opacity ?? 0.3, dx: (shadow.dx ?? 12) * K, dy: (shadow.dy ?? 18) * K, blur: (shadow.blur ?? 9) * K } : null;
    const blur = (fid, sd) => el("filter", { id: fid, x: "-30%", y: "-30%", width: "160%", height: "160%" }, el("feGaussianBlur", { stdDeviation: sd }));
    let defs = sh ? blur(`${id}_影`, sh.blur) + blur(`${id}_影小`, 5 * K) : "";
    let bg = kit.rect(a, background);
    if (blobs) for (const [x, y, r, c] of blobs) {
      const V = kit.volume(G.circle(X(x), Y(y), r * K), { step: st });
      if (sh) bg += el("ellipse", { cx: X(x) + 8 * K, cy: Y(y) + 12 * K, rx: r * K, ry: r * K * 0.92, fill: sh.color, opacity: 0.25, filter: `url(#${id}_影小)` });
      bg += V.paint(lit(V), lv, clayColor(c));
      if (gl) { const hi = V.bands(V.gloss(light, gl.power), [Math.min(0.95, gl.at + 0.05)])[0]; if (hi && !G.isEmpty(hi)) bg += el("path", { d: G.d(hi), fill: "#FFFFFF", opacity: Math.min(1, gl.opacity + 0.05) }); }
    }
    let body = sh ? el("path", { d: G.d(G.move(fig.silhouette, sh.dx, sh.dy)), fill: sh.color, opacity: sh.opacity, filter: `url(#${id}_影)` }) : "";
    for (const g of L.list) {
      const V = kit.volume(L.shapes[g], { step: st, round: round * K });
      body += V.paint(lit(V), lv, clayColor(C[L.kind[g]]));
      if (gl) { const hi = V.bands(V.gloss(light, gl.power), [gl.at])[0]; if (hi && !G.isEmpty(hi)) body += el("path", { d: G.d(hi), fill: "#FFFFFF", opacity: gl.opacity }); }
    }
    return kit.out((defs ? el("defs", {}, defs) : "") + bg, body, L, fig);
  };
}
