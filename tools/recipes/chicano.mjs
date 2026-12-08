// 作風の部品：チカーノ・アート（gen.recipe.chicano）。黒の地に、人物の後ろから広がる細い光の線と、下の雲。人物は灰色の階調を細い線の網で作る（ブラック＆グレーの刺青の陰影）。白い縁で黒の地から浮かせる
// 作り方の元：graphics_workspace/style_cmp_8_rest の 5
// 条件：background（地）・colors（種類ごとの灰色）・hatch（陰の線 { gap, angle, k }）・line（輪郭の色）・width・halo（白い縁の色／false）
//       rays（光の線の本数／false）・clouds（雲の色／false）・area・kinds
export const CHICANO_COLORS = { 肌: "#D9D9D9", 髪: "#111111", 胴: "#5A5A5A", 脚: "#3A3A3A", 靴: "#EDEDED", 道具: "#111111" };
export function makeChicano(kit) {
  return (fig, { background = "#0B0B0B", colors = {}, hatch = {}, line = "#050505", width, halo = "#F2F2F2", rays = 72, clouds = "#8C8C8C", area, kinds } = {}) => {
    kit.needFigure(fig, "chicano");
    if (rays !== false && !(Number.isInteger(rays) && rays >= 8 && rays <= 360)) throw new Error("gen.recipe.chicano：rays（光の線の本数）は 8〜360 の整数か false で書いてください");
    const G = kit.geoOf(), S = kit.screen, el = kit.el, a = kit.areaOf(area, "chicano"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const C = kit.colorsFor(L, { ...CHICANO_COLORS, ...colors }, "chicano"), out = [kit.rect(a, background)], sb = G.bounds(sil), cx = sb.x + sb.w / 2, cy = sb.y + sb.h * 0.45;
    if (rays) {
      // 光の線：中心から外へ、近いほど明るい（太い線から細い線へ2段）
      let s = ""; for (let i = 0; i < rays; i++) { const t = (i / rays) * Math.PI * 2, r1 = 900 * K; s += el("line", { x1: cx, y1: cy, x2: cx + Math.cos(t) * r1, y2: cy + Math.sin(t) * r1 }); }
      out.push(el("circle", { cx, cy, r: 260 * K, fill: "#262626" }), el("circle", { cx, cy, r: 200 * K, fill: "#333333" }));
      out.push(el("g", { stroke: "#9A9A9A", "stroke-width": 0.8 * K, opacity: 0.55 }, s));
    }
    if (clouds) {
      // 雲：下に並ぶ丸の集まり。上の縁は白く、下へ細い線の網で暗く
      const cl = G.unite(...[[60, 590, 70], [150, 560, 62], [240, 585, 66], [330, 555, 70], [420, 580, 64], [510, 560, 72], [590, 590, 60]].map(([x, y, r]) => G.circle(X(x), Y(y), r * K)));
      out.push(kit.path(cl, { fill: clouds }), S.lines(cl, { gap: 2.6 * K, angle: 0, tone: (x, y) => Math.min(0.85, Math.max(0, (y - Y(500)) / (110 * K))), color: background }), kit.path(cl, { fill: "none", stroke: "#F2F2F2", "stroke-width": 1.5 * K }));
    }
    // 人物：白い縁 → 灰色の塗り → 細い線の網の陰 → 細い黒の輪郭
    const H = { gap: 2.6 * K, angle: -35, k: 1.25, ...hatch }, person = [];
    if (halo) person.push(kit.halo(sil, halo, 6 * K));
    person.push(kit.fills(L, C));
    for (const g of L.list) {
      if (L.kind[g] === "髪") continue;
      for (const p of L.parts[g]) { const t = fig.tone(p); person.push(S.lines(fig.parts[p], { gap: H.gap, angle: H.angle, tone: (x, y) => Math.min(0.9, t(x, y) * H.k), color: line })); }
    }
    person.push(kit.outline(L, line, width ?? 1.6 * K));
    return kit.out(out.join(""), person.join(""), L, fig);
  };
}
