// 作風の部品：ピクセルアート（gen.recipe.pixel）。人物を格子に落とし、升目ごとに部位の色で塗る。陰の側は一段暗く、輪郭は人物の外側の升目、手前の部位との境目は二段暗く
// 作り方の元：graphics_workspace/style_cmp_6_cells の 1
//   1 升を 3×3 の点で調べ、hits 点以上かかるまとまりのうち手前のものの色にする（中心の1点だけで決めると、升目より細い前腕・手・足首が抜ける）
//   輪郭を内側の升目に置くと、升目1〜2個幅の部位が輪郭だけになる。外側に置く
// 条件：cell（升目の大きさ。初期は 600px 四方で 8px）・colors（種類ごとの色）・outline（輪郭の升目の色）・shadow（陰の濃さの境 0〜1）・dark（陰の明るさの差。OKLCH の L）・hits（1〜9）
//       sky（空の段の色。上から／false）・stars（星の数）・sun（{ x, y, r, color }。600px 四方での値／false）・ground（{ top, color, light, dark }／false）・seedId・area・kinds
// 返す値に 升目(形, 色)（形を同じ格子の升目に落とした SVG。雲などの飾りを作品で足す）が入る
export const PIXEL_COLORS = { 肌: "#F6C7A0", 髪: "#7A3B2E", 胴: "#E2483D", 脚: "#3F6FD8", 靴: "#FFFFFF", 道具: "#1B1830" };
export function makePixel(kit) {
  return (fig, { cell, colors = {}, outline = "#1B1830", shadow = 0.35, dark = -0.12, hits = 2,
    sky = ["#2B2D6E", "#3A3F94", "#5A5FC0", "#8A7FD6", "#E58FB5", "#F7C08A"], stars = 40, sun = {}, ground = {}, seedId = "星", area, kinds } = {}) => {
    kit.needFigure(fig, "pixel");
    if (!(Number.isInteger(hits) && hits >= 1 && hits <= 9)) throw new Error("gen.recipe.pixel：hits（升目の中の 3×3 の点のうち、何点かかれば塗るか）は 1〜9 の整数で書いてください");
    const G = kit.geoOf(), el = kit.el, Cl = kit.color, a = kit.areaOf(area, "pixel"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds);
    const C = kit.colorsFor(L, { ...PIXEL_COLORS, ...colors }, "pixel"), cs = cell ?? 8 * K;
    if (!(cs > 0)) throw new Error("gen.recipe.pixel：cell（升目の大きさ）は正の数で書いてください");
    const nx = Math.ceil(a.w / cs), ny = Math.ceil(a.h / cs), order = L.list, grid = new Array(nx * ny).fill(null), tones = {}, sub = [1 / 6, 3 / 6, 5 / 6];
    const sb = G.bounds(fig.silhouette);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = a.x + i * cs, y0 = a.y + j * cs;
      if (x0 + cs < sb.x || x0 > sb.x + sb.w || y0 + cs < sb.y || y0 > sb.y + sb.h) continue;
      const count = new Map();
      for (const sy of sub) for (const sx of sub) {
        const p = [x0 + sx * cs, y0 + sy * cs];
        for (let k = order.length - 1; k >= 0; k--) if (G.contains(L.shapes[order[k]], p)) { count.set(k, (count.get(k) ?? 0) + 1); break; }
      }
      const ks = [...count].filter(([, n]) => n >= hits).map(([k]) => k);
      if (!ks.length) continue;
      const k = Math.max(...ks), g = order[k], c = [x0 + cs / 2, y0 + cs / 2];
      const p = L.parts[g].find((q) => G.contains(fig.parts[q], c)) ?? L.parts[g][0];
      grid[j * nx + i] = { g, k, t: (tones[p] ??= fig.tone(p))(c[0], c[1]) };
    }
    const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? null : grid[j * nx + i]);
    const shade = new Map(), sh = (c, d) => { const key = c + d; if (!shade.has(key)) shade.set(key, Cl.shade(c, d)); return shade.get(key); };
    const colorOf = (i, j) => {
      const c = at(i, j), nb = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)];
      if (!c) return nb.some((n) => n) ? outline : null;
      const base = C[L.kind[c.g]];
      if (nb.some((n) => n && n.k > c.k && L.kind[n.g] !== L.kind[c.g])) return sh(base, dark * 1.8);
      return c.t > shadow ? sh(base, dark) : base;
    };
    // 横に続く同じ色の升目を1つの四角にまとめる
    const runs = (fn) => { const out = []; for (let j = 0; j < ny; j++) { let i = 0; while (i < nx) { const c = fn(i, j); let e = i + 1; while (e < nx && fn(e, j) === c) e++; if (c) out.push(el("rect", { x: a.x + i * cs, y: a.y + j * cs, width: (e - i) * cs, height: cs, fill: c })); i = e; } } return out.join(""); };
    // 形を同じ格子の升目に落とす（升目の中心が形の中なら塗る）
    const 升目 = (shape, fill) => { const b = G.bounds(shape); return runs((i, j) => { const x = a.x + (i + 0.5) * cs, y = a.y + (j + 0.5) * cs; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && G.contains(shape, [x, y]) ? fill : null; }); };
    const out = [];
    if (sky && sky.length) {
      // 段の境目も升目にそろえる
      const top = ground ? Y(ground.top ?? 470) : a.y + a.h, rowsPer = Math.max(1, Math.round((top - a.y) / cs / sky.length));
      sky.forEach((c, i) => { const y = a.y + i * rowsPer * cs, h = i === sky.length - 1 ? a.y + a.h - y : rowsPer * cs; out.push(el("rect", { x: a.x, y, width: a.w, height: h, fill: c })); });
    }
    if (stars > 0) { const rand = kit.rng(seedId); for (let i = 0; i < stars; i++) out.push(el("rect", { x: a.x + Math.floor((rand() * a.w) / cs) * cs, y: a.y + Math.floor((rand() * a.h * 0.33) / cs) * cs, width: cs, height: cs, fill: rand() < 0.3 ? "#FFE08A" : "#FFFFFF" })); }
    if (sun) out.push(升目(G.circle(X(sun.x ?? 470), Y(sun.y ?? 360), (sun.r ?? 70) * K), sun.color ?? "#FFE08A"));
    if (ground) {
      const gy = a.y + Math.round((Y(ground.top ?? 470) - a.y) / cs) * cs;
      out.push(el("rect", { x: a.x, y: gy, width: a.w, height: a.y + a.h - gy, fill: ground.color ?? "#3E8E5A" }), el("rect", { x: a.x, y: gy, width: a.w, height: cs, fill: ground.light ?? "#6CC27A" }));
      for (let i = 0, x = a.x; x < a.x + a.w; x += cs * 5, i++) if (gy + cs * (4 + (i % 3) * 4) <= a.y + a.h) out.push(el("rect", { x: x + cs, y: gy + cs * (3 + (i % 3) * 4), width: cs * 2, height: cs, fill: ground.dark ?? "#2E6B44" }));
    }
    const r = kit.out(out.join(""), runs(colorOf), L, fig);
    r.升目 = 升目;
    return r;
  };
}
