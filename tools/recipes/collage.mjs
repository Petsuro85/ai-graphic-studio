// 作風の部品：コラージュ（gen.recipe.collage）。クラフト紙の地に、ちぎった色紙・新聞の切れ端を重ねる。人物は紙の切り抜き（白い縁＋落ち影）で、胴は雑誌の網点・脚は縞の紙。手と足をテープで留める
// 作り方の元：graphics_workspace/style_cmp_8_rest の 1
// 条件：background（台紙）・papers（切れ端の色の並び）・scraps（切れ端の数）・border（人物の白い縁の色）・edge（縁の太さ）・shadow（落ち影の濃さ 0〜1。0 でなし）
//       tape（テープの色／false）・colors（種類ごとの紙の色）・ink（網点・縞の色）・seedId・area・kinds
export const COLLAGE_COLORS = { 肌: "#F2D2B6", 髪: "#2B2522", 胴: "#E9C46A", 脚: "#2A9D8F", 靴: "#F7F3EA", 道具: "#2B2522" };
export function makeCollage(kit) {
  return (fig, { background = "#CDB89A", papers = ["#E76F51", "#94D2BD", "#F4A261", "#264653", "#E9D8A6", "#8AB17D"], scraps = 7, border = "#FFFFFF", edge, shadow = 0.28,
    tape = "#F3E9C6", colors = {}, ink = "#3A2E28", seedId = "コラージュの紙", area, kinds } = {}) => {
    kit.needFigure(fig, "collage");
    if (!Array.isArray(papers) || !papers.length) throw new Error("gen.recipe.collage：papers（切れ端の色）は1色以上の並びで書いてください");
    const G = kit.geoOf(), S = kit.screen, el = kit.el, a = kit.areaOf(area, "collage"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette, rand = kit.rng(seedId);
    const C = kit.colorsFor(L, { ...COLLAGE_COLORS, ...colors }, "collage"), out = [kit.rect(a, background)];
    // ちぎった紙：四角の縁を細かくゆらして回す（ちぎれ目）
    const torn = (cx, cy, w, h, deg) => {
      const pts = [], n = 10, j = () => (rand() - 0.5) * 6 * K;
      for (let i = 0; i < n; i++) pts.push([cx - w / 2 + (w * i) / n, cy - h / 2 + j()]);
      for (let i = 0; i < n; i++) pts.push([cx + w / 2 + j(), cy - h / 2 + (h * i) / n]);
      for (let i = 0; i < n; i++) pts.push([cx + w / 2 - (w * i) / n, cy + h / 2 + j()]);
      for (let i = 0; i < n; i++) pts.push([cx - w / 2 + j(), cy + h / 2 - (h * i) / n]);
      return G.rotate(G.poly(pts), deg, [cx, cy]);
    };
    const drop = (shape) => (shadow > 0 ? kit.path(G.move(shape, 4 * K, 5 * K), { fill: "#000000", opacity: shadow }) : "");
    for (let i = 0; i < scraps; i++) {
      const s = torn(X(40 + rand() * 520), Y(40 + rand() * 520), (140 + rand() * 200) * K, (80 + rand() * 140) * K, (rand() - 0.5) * 50), c = papers[i % papers.length];
      out.push(drop(s), kit.path(s, { fill: c }));
      // 新聞の切れ端：細い線の網（1枚おき）
      if (i % 2 === 0) out.push(S.lines(s, { gap: 5 * K, angle: 0, tone: 0.18, color: ink }));
    }
    // 人物：落ち影 → 白い縁（切り抜き）→ 紙の色 → 網点・縞 → テープ
    const ew = edge ?? 12 * K, person = [drop(sil), kit.path(sil, { fill: border, stroke: border, "stroke-width": ew, "stroke-linejoin": "round" }), kit.fills(L, C)];
    for (const g of L.list) {
      if (L.kind[g] === "胴") person.push(S.dots(L.shapes[g], { pitch: 6 * K, angle: 30, tone: 0.3, color: ink }));
      if (L.kind[g] === "脚") person.push(S.lines(L.shapes[g], { gap: 9 * K, angle: 70, tone: 0.3, color: "#F7F3EA" }));
    }
    if (tape) for (const p of [fig.tips.指先A, fig.tips.つま先B].filter(Boolean)) {
      const t = G.rotate(G.rect(p[0] - 30 * K, p[1] - 9 * K, 60 * K, 18 * K), (rand() - 0.5) * 70, p);
      person.push(kit.path(t, { fill: tape, opacity: 0.8 }));
    }
    return kit.out(out.join(""), person.join(""), L, fig);
  };
}
