// 作風の部品：バロック（gen.recipe.baroque）。強い明暗（テネブリズム）。人物全体を丸い立体（gen.volume）にし、強い光を一方から当てる。陰の側は地の闇に溶け、光の当たる所だけが浮かぶ
// 作り方の元：graphics_workspace/style_cmp_10_volume の 3。装飾は区分3「装飾文様」で足す予定
// 条件：background（闇の色）・glow（地の光の側の明るみ { cx, cy, r, colors: [中心, 中ほど] }。0〜1 の割合／false）・colors（種類ごとの色）
//       light（光の向き [x, y, z]）・power（明暗の強さ。大きいほど陰が広い）・gain・mid（本来の色になる明るさ 0〜1）・warm（光の色）・steps（段の数）・area・kinds
import { hash } from "../gen.mjs";
import { stepsOf } from "../gen_volume.mjs";
export const BAROQUE_COLORS = { 肌: "#E9B98F", 髪: "#3A2414", 胴: "#9E1F1A", 脚: "#2E3E6E", 靴: "#E8DCC4", 道具: "#3A2414" };
export function makeBaroque(kit) {
  return (fig, { background = "#120C08", glow = {}, colors = {}, light = [-0.75, -0.55, 0.38], power = 1.4, gain = 1.15, mid = 0.62, warm = "#FFE9C2", steps = 16, area, kinds } = {}) => {
    kit.needFigure(fig, "baroque");
    if (!(Number.isInteger(steps) && steps >= 2 && steps <= 40)) throw new Error("gen.recipe.baroque：steps（段の数）は 2〜40 の整数で書いてください");
    if (!(mid > 0 && mid < 1)) throw new Error("gen.recipe.baroque：mid（本来の色になる明るさ）は 0〜1 の間で書いてください");
    const el = kit.el, Cl = kit.color, a = kit.areaOf(area, "baroque"), { K } = kit.scaler(a), L = kit.limbs(fig, kinds);
    const C = kit.colorsFor(L, { ...BAROQUE_COLORS, ...colors }, "baroque"), lv = stepsOf(steps), st = 2 * K;
    const id = `ba_${hash(JSON.stringify([a, background, glow])).toString(36)}`;
    // 暗い側は闇そのもの → mid で本来の色 → 明るい所は少し明るく、光の色に寄せる
    const color = (base) => (t) => (t < mid ? Cl.mix(background, base, (t / mid) ** 1.3) : Cl.mix(base, Cl.mix(Cl.shade(base, 0.12, 0.9), warm, 0.25), (t - mid) / (1 - mid)));
    let bg;
    if (glow) {
      const gc = glow.colors ?? ["#4A3220", "#1E140D"];
      bg = el("defs", {}, el("radialGradient", { id: `${id}_光`, cx: glow.cx ?? 0.32, cy: glow.cy ?? 0.3, r: glow.r ?? 0.75 }, el("stop", { offset: 0, "stop-color": gc[0] }) + el("stop", { offset: 0.55, "stop-color": gc[1] }) + el("stop", { offset: 1, "stop-color": background }))) + kit.rect(a, `url(#${id}_光)`);
    } else bg = kit.rect(a, background);
    let body = "";
    for (const g of L.list) { const V = kit.volume(L.shapes[g], { step: st }); body += V.paint(V.light(light, { gain, power }), lv, color(C[L.kind[g]])); }
    return kit.out(bg, body, L, fig);
  };
}
