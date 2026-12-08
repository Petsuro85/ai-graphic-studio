// 作風の部品：ステンドグラス（gen.recipe.glass。ゴシック・デザイン）。人物をまとまりごとにガラスの色面（ボロノイ）に分け、色を少しずつ変えて太い鉛線で囲む。地は尖ったアーチの窓と石の壁、頭の後ろに放射の後光
// 作り方の元：graphics_workspace/style_cmp_6_cells の 2（蹴り上げた足が窓の外にはみ出すのも、そのまま面白さとして残した）
// ボロノイ（各点にいちばん近い範囲）は、点の数が 100 前後なので、ほかの点との垂直二等分線で箱を切って求める（d3-delaunay は使わない）
// 条件：colors（種類ごとのガラスの色）・gap（種類ごとの色面の間隔 { 種類: 長さ }。600px 四方での値）・spread（色面ごとの明るさのばらつき）・shade（陰で暗くする強さ）
//       lead（鉛線の色）・width（色面の鉛線の太さ）・window（窓 { glass: [地のガラスの色…], accents: [まれに入る色…], gap, stone, joint, rim }／false）
//       halo（後光 [色, 色]／false）・seedId・area・kinds
// 窓の枠の線は 前 に入る（人物の上に重ねる）
export const GLASS_COLORS = { 肌: "#F0C08A", 髪: "#7A2E16", 胴: "#A3182F", 脚: "#1F7A4D", 靴: "#E8D58A", 道具: "#4A3B6B" };
const GLASS_GAP = { 肌: 30, 髪: 26, 胴: 34, 脚: 36, 靴: 30, 道具: 30 };
// 点の並び → 各点の領域（多角形）。箱を、ほかの点との垂直二等分線で順に切る
export const voronoiCells = (pts, box) => pts.map((p, i) => {
  let poly = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
  for (let j = 0; j < pts.length && poly.length; j++) {
    if (j === i) continue;
    const q = pts[j], nx = q[0] - p[0], ny = q[1] - p[1], c = (nx * (p[0] + q[0])) / 2 + (ny * (p[1] + q[1])) / 2, side = (v) => nx * v[0] + ny * v[1] - c, next = [];
    for (let k = 0; k < poly.length; k++) {
      const A = poly[k], B = poly[(k + 1) % poly.length], sa = side(A), sb = side(B);
      if (sa <= 0) next.push(A);
      if ((sa <= 0) !== (sb <= 0)) { const t = sa / (sa - sb); next.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
    }
    poly = next;
  }
  return poly;
}).filter((q) => q.length >= 3);
export function makeGlass(kit) {
  return (fig, { colors = {}, gap = {}, spread = 0.07, shade = 0.18, lead = "#17120E", width, window: win = {}, halo = ["#E8B830", "#F2CF5B"], seedId = "ガラス", area, kinds } = {}) => {
    kit.needFigure(fig, "glass");
    const G = kit.geoOf(), el = kit.el, Cl = kit.color, a = kit.areaOf(area, "glass"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const C = kit.colorsFor(L, { ...GLASS_COLORS, ...colors }, "glass"), GP = { ...GLASS_GAP, ...gap }, rand = kit.rng(seedId), lw = width ?? 3 * K;
    // 箱の中に、ゆらした格子の点を置く（inside の中だけ）
    const jitter = (b, g, inside) => { const pts = []; for (let y = b.y + g / 2; y < b.y + b.h; y += g) for (let x = b.x + g / 2; x < b.x + b.w; x += g) { const p = [x + (rand() - 0.5) * g * 0.8, y + (rand() - 0.5) * g * 0.8]; if (inside(p)) pts.push(p); } return pts; };
    const cells = (shape, g) => { const b = G.bounds(shape), pts = jitter(b, g, (p) => G.contains(shape, p)); if (pts.length < 2) return [[shape, [b.x + b.w / 2, b.y + b.h / 2]]];
      return voronoiCells(pts, { x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 }).map((poly) => [G.intersect(G.poly(poly), shape), [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length]]).filter(([s]) => s && !G.isEmpty(s)); };
    const glassPath = (s, fill, w) => kit.path(s, { fill, stroke: lead, "stroke-width": w, "stroke-linejoin": "round" });
    const ground = [], fg = [];
    if (win) {
      const stone = win.stone ?? "#2B2622", joint = win.joint ?? "#3A342E", glass = win.glass ?? ["#1C3F94", "#244FA8", "#163070", "#2C5DB8"], accents = win.accents ?? ["#9B1B30", "#D9A520"];
      ground.push(kit.rect(a, stone));
      // 石の目地（互い違いのれんが）
      const bw = 60 * K, bh = 30 * K; let s = "";
      for (let r = 0, y = a.y; y < a.y + a.h; y += bh, r++) for (let x = a.x - (r % 2 ? 0 : bw / 2); x < a.x + a.w; x += bw) s += el("rect", { x, y, width: bw, height: bh });
      ground.push(el("g", { fill: "none", stroke: joint, "stroke-width": 2 * K }, s));
      // 尖ったアーチ：左右の端を中心にした2つの円の重なりの上半分＋下の四角
      const x0 = X(50), w = (a.w * 500) / 600, ys = Y(455), bottom = Y(585);
      const shape = G.unite(G.intersect(G.circle(x0 + w, ys, w), G.circle(x0, ys, w), G.rect(x0, a.y - a.h, w, ys - a.y + a.h)), G.rect(x0, ys - 1, w, bottom - ys + 1));
      const b = { x: x0, y: a.y, w, h: bottom - a.y }, pts = jitter(b, (win.gap ?? 62) * K, (p) => G.contains(shape, p));
      for (const poly of voronoiCells(pts, { x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 })) {
        const c = G.intersect(G.poly(poly), shape);
        if (!c || G.isEmpty(c)) continue;
        const r = rand(), base = r < 0.08 ? accents[0] : r < 0.14 ? accents[1] ?? accents[0] : glass[Math.floor(rand() * glass.length)];
        ground.push(glassPath(c, Cl.shade(base, (rand() - 0.5) * 0.08), 4 * K));
      }
      fg.push(kit.path(shape, { fill: "none", stroke: lead, "stroke-width": 12 * K, "stroke-linejoin": "round" }) + kit.path(shape, { fill: "none", stroke: win.rim ?? "#8C7A5E", "stroke-width": 3 * K, "stroke-linejoin": "round" }));
    }
    // 後光：頭の後ろの円を放射に 12 に分ける
    if (halo && fig.parts.頭) {
      const hb = G.bounds(fig.parts.頭), hc = [hb.x + hb.w / 2, hb.y + hb.h / 2], hr = Math.max(hb.w, hb.h) * 1.05;
      for (let i = 0; i < 12; i++) {
        const t0 = (i / 12) * Math.PI * 2, t1 = ((i + 1) / 12) * Math.PI * 2;
        ground.push(glassPath(G.intersect(G.circle(hc[0], hc[1], hr), G.poly([hc, [hc[0] + Math.cos(t0) * hr * 2, hc[1] + Math.sin(t0) * hr * 2], [hc[0] + Math.cos(t1) * hr * 2, hc[1] + Math.sin(t1) * hr * 2]])), halo[i % halo.length], lw));
      }
    }
    // 人物：まとまりごとの色面。明るさをばらし、陰（gen.figure の tone）の濃い所を暗く
    const person = [];
    for (const g of L.list) {
      const tf = L.parts[g].map((p) => [fig.parts[p], fig.tone(p)]), tone = (x, y) => { const h = tf.find(([s]) => G.contains(s, [x, y])); return h ? h[1](x, y) : 0; };
      for (const [s, [cx, cy]] of cells(L.shapes[g], GP[L.kind[g]] * K)) person.push(glassPath(s, Cl.shade(C[L.kind[g]], (rand() - 0.5) * 2 * spread - tone(cx, cy) * shade), lw));
    }
    person.push(kit.outline(L, lead, lw * 5 / 3), kit.path(sil, { fill: "none", stroke: lead, "stroke-width": lw * 7 / 3, "stroke-linejoin": "round" }));
    return kit.out(ground.join(""), person.join(""), L, fig, fg.join(""));
  };
}
