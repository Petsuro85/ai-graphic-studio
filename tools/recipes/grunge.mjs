// 作風の部品：グランジデザイン（gen.recipe.grunge）。くすんだ地に汚れのしみ・ひっかき傷・はね。人物は縁を荒らした平塗りに、すり切れ（明るい粒）と汚れ（暗い粒）
// 作り方の元：graphics_workspace/style_cmp_8_rest の 3
// 条件：background（地）・stains（しみの色 [明るい, 暗い]）・colors（種類ごとの色）・line（輪郭の色）・rough（縁の荒れの大きさ）・wear（すり切れの濃さ 0〜1）
//       scratches（ひっかき傷の数）・splatter（はねの数）・seedId・area・kinds
export const GRUNGE_COLORS = { 肌: "#D8C3A5", 髪: "#22201B", 胴: "#8E3B2E", 脚: "#4A5A6A", 靴: "#E0D8C8", 道具: "#22201B" };
export function makeGrunge(kit) {
  return (fig, { background = "#3E3B32", stains = ["#4A463A", "#34322A"], colors = {}, line = "#1A1915", rough, wear = 0.35, scratches = 26, splatter = 5, seedId = "グランジの汚れ", area, kinds } = {}) => {
    kit.needFigure(fig, "grunge");
    const G = kit.geoOf(), F = kit.fieldOf(), S = kit.screen, el = kit.el, a = kit.areaOf(area, "grunge"), { K } = kit.scaler(a), L = kit.limbs(fig, kinds), rand = kit.rng(seedId), n = kit.noise(seedId);
    const C = kit.colorsFor(L, { ...GRUNGE_COLORS, ...colors }, "grunge"), out = [kit.rect(a, background)], step = Math.max(1, 3 * K), sc = 140 * K;
    // しみ：ノイズの高い所を明るく、低い所を暗く
    const box = { x: a.x, y: a.y, w: a.w, h: a.h };
    const hi = F.shape((x, y) => 0.32 - n.fbm(x / sc, y / sc, 5), { box, step }), lo = F.shape((x, y) => n.fbm(x / sc + 7, y / sc + 3, 5) + 0.34, { box, step });
    if (hi) out.push(kit.path(hi, { fill: stains[0] }));
    if (lo) out.push(kit.path(lo, { fill: stains[1] ?? stains[0] }));
    let sx = ""; for (let i = 0; i < scratches; i++) { const x = a.x + rand() * a.w, y = a.y + rand() * a.h, len = (20 + rand() * 90) * K, t = (rand() - 0.5) * 0.6 + (rand() < 0.5 ? 0 : Math.PI / 2); sx += el("line", { x1: x, y1: y, x2: x + Math.cos(t) * len, y2: y + Math.sin(t) * len, "stroke-width": (0.5 + rand()) * K }); }
    out.push(el("g", { stroke: "#B9B09A", opacity: 0.45 }, sx));
    for (let i = 0; i < splatter; i++) { const cx = a.x + rand() * a.w, cy = a.y + rand() * a.h; for (let j = 0; j < 12; j++) { const r = rand() * 34 * K, t = rand() * Math.PI * 2; out.push(el("circle", { cx: cx + Math.cos(t) * r, cy: cy + Math.sin(t) * r, r: (1 + rand() * (j ? 3 : 9)) * K, fill: stains[1] ?? stains[0] })); } }
    // 人物：まとまりごとに縁までの距離＋細かいノイズで縁を荒らす
    const rg = rough ?? 3.5 * K, rs = 9 * K, rough1 = (shape) => {
      const b = G.bounds(shape), m = rg * 2 + 2, bb = { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 }, st = Math.max(0.75, K);
      const d = F.distance((x, y) => G.contains(shape, [x, y]), { box: bb, step: st });
      return F.shape((x, y) => d(x, y) + n.fbm(x / rs, y / rs, 3) * rg, { box: bb, step: st }) ?? shape;
    };
    const R = Object.fromEntries(L.list.map((g) => [g, rough1(L.shapes[g])]));
    const person = [L.list.map((g) => kit.path(R[g], { fill: C[L.kind[g]] })).join(""), L.list.map((g) => kit.path(R[g], { fill: "none", stroke: line, "stroke-width": 2.2 * K, "stroke-linejoin": "round" })).join("")];
    // すり切れ（明るい粒）・汚れ（暗い粒）：ノイズの濃さで偏らせる
    const sil = fig.silhouette, ws = 60 * K;
    if (wear > 0) {
      person.push(S.grain(sil, { pitch: 2.6 * K, rMin: 0.5 * K, rMax: 1.3 * K, color: "#EFE8D8", seedId: `${seedId}:明`, tone: (x, y) => Math.max(0, n.fbm(x / ws, y / ws, 3)) * wear * 2 }));
      person.push(S.grain(sil, { pitch: 2.6 * K, rMin: 0.5 * K, rMax: 1.2 * K, color: "#1A1915", seedId: `${seedId}:暗`, tone: (x, y) => Math.max(0, -n.fbm(x / ws + 11, y / ws, 3)) * wear * 1.6 }));
    }
    return kit.out(out.join(""), person.join(""), L, fig);
  };
}
