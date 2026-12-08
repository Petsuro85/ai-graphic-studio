// 作風の部品：わびさび（gen.recipe.wabisabi）。和紙の地に、途切れた墨の円（円相）と朱の印。人物は淡くにじむ塗り＋途切れて太さの揺れる墨の輪郭（かすれ）
// 作り方の元：graphics_workspace/style_cmp_8_rest の 4
// 条件：paper（和紙）・ink（墨）・colors（種類ごとの淡い色）・brush（輪郭の筆の太さ）・gaps（輪郭の途切れの多さ 0〜1）・bleed（にじみのずれ）
//       enso（円相 { r, open: 開いた角度, size }／false）・seal（印の色／false）・fibers（和紙の繊維の数）・seedId・area・kinds
export const WABI_COLORS = { 肌: "#EBDDCB", 髪: "#3A3632", 胴: "#A9B39A", 脚: "#C7B9A6", 靴: "#EEE8DC", 道具: "#3A3632" };
export function makeWabisabi(kit) {
  return (fig, { paper = "#EEE8DC", ink = "#2B2926", colors = {}, brush, gaps = 0.55, bleed, enso = {}, seal = "#B83A2E", fibers = 40, seedId = "わびさびの筆", area, kinds } = {}) => {
    kit.needFigure(fig, "wabisabi");
    if (!(gaps >= 0 && gaps < 1)) throw new Error("gen.recipe.wabisabi：gaps（輪郭の途切れの多さ）は 0 以上 1 未満で書いてください");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "wabisabi"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette, rand = kit.rng(seedId), n = kit.noise(seedId);
    const C = kit.colorsFor(L, { ...WABI_COLORS, ...colors }, "wabisabi"), out = [kit.rect(a, paper)];
    // 和紙の繊維：細く薄い曲線
    let fb = ""; for (let i = 0; i < fibers; i++) { const x = a.x + rand() * a.w, y = a.y + rand() * a.h, t = rand() * Math.PI, l = (10 + rand() * 30) * K; fb += el("path", { d: `M${x},${y} q${Math.cos(t + 0.6) * l * 0.5},${Math.sin(t + 0.6) * l * 0.5} ${Math.cos(t) * l},${Math.sin(t) * l}` }); }
    out.push(el("g", { fill: "none", stroke: "#DCD3C2", "stroke-width": 0.8 * K }, fb));
    const sb = G.bounds(sil), cx = sb.x + sb.w / 2, cy = sb.y + sb.h / 2;
    if (enso) {
      // 円相：始めは太く、終わりはかすれて細く。少しずらして2回重ね、筆の毛のむらを出す
      const r = (enso.r ?? 245) * K, open = ((enso.open ?? 40) * Math.PI) / 180, start = -Math.PI / 2 + 0.4, size = (enso.size ?? 38) * K;
      for (const [dr, sz, op] of [[0, size, 0.85], [size * 0.18, size * 0.55, 0.5]]) {
        const pts = []; for (let i = 0; i <= 90; i++) { const t = start + (i / 90) * (Math.PI * 2 - open), rr = r + dr + n.at(i / 12, 3) * 4 * K; pts.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]); }
        out.push(el("path", { d: kit.brush(pts, { size: sz, taper: [size * 0.4, size * 6], thinning: 0.7 }), fill: ink, opacity: op }));
      }
    }
    if (seal) {
      // 朱の印：四角に紙の色の彫り（文字は入れない）
      const s = 46 * K, x = X(530) - s / 2, y = Y(540) - s / 2;
      out.push(el("rect", { x, y, width: s, height: s, rx: 3 * K, fill: seal }), el("g", { fill: "none", stroke: paper, "stroke-width": 3 * K }, el("rect", { x: x + 6 * K, y: y + 6 * K, width: s - 12 * K, height: s - 12 * K }) + el("path", { d: `M${x + s / 2},${y + 10 * K} V${y + s - 10 * K} M${x + 12 * K},${y + s / 2} H${x + s - 12 * K}` })));
    }
    // 人物：にじみ（少しずらした薄い塗り）→ 塗り → 墨の輪郭（途切れ・太さの揺れ）
    const bl = bleed ?? 3 * K, bw = brush ?? 3.4 * K, person = [];
    person.push(L.list.map((g) => kit.path(G.move(L.shapes[g], bl, bl * 0.6), { fill: C[L.kind[g]], opacity: 0.45 })).join(""));
    person.push(L.list.map((g) => kit.path(L.shapes[g], { fill: C[L.kind[g]], opacity: 0.88 })).join(""));
    for (const g of L.list) {
      const pts = G.along(L.shapes[g], { spacing: 4 * K });
      let i = 0;
      while (i < pts.length - 2) {
        // 一筆の長さはまちまち。筆圧は入りと抜きで細く、途中もノイズで太さが大きく揺れる。途切れ（かすれ）は gaps の割合で入る
        const len = 6 + Math.floor(rand() * 22), seg = pts.slice(i, i + len).map((p) => [p.x, p.y]);
        if (seg.length >= 3) person.push(el("path", { d: kit.brush(seg.map(([x, y], j) => [x, y, Math.sin((Math.PI * j) / (seg.length - 1)) * (0.35 + 0.65 * (0.5 + 0.5 * n.at(x / (25 * K), y / (25 * K))))]), { size: bw, taper: [bw, bw * 3], thinning: 0.8 }), fill: ink }));
        i += len + (rand() < gaps ? 2 + Math.floor(rand() * 6) : 0);
      }
    }
    return kit.out(out.join(""), person.join(""), L, fig);
  };
}
