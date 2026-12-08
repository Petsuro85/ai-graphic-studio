// 生成スクリプトの部品：立体の投影（アイソメトリック。gen.iso）。tools/gen.mjs が gen に入れる。作風の部品（tools/recipes/）では kit.iso
//
// gen.iso(ox, oy, scale) → 投影 I。世界の (x, y, z) を紙面へ：x は右下・y は左下・z は上（30度の等角投影。消失点はない）
//   (0, 0, 0) が紙面の (ox, oy)。scale は世界の長さ1あたりの紙面の長さ
// パース（視点）をそろえるため、どの立体も同じ投影の式と同じ光の向き（左上から。上の面が明るく、左の面が中、右の面が暗い）で描く
//   人物の下絵は平面なので、人物は床の上に立てた「板」として置く。下絵は背景と同じ視点（斜め上30度から見下ろす）で生成してもらう
//   （styles/draft_prompts.json の人物の指示文の〈視点〉）
//
// I.p(x, y, z) → [x, y]（紙面）
// I.face(点の並び, 色, attrs) → 面の SVG
// I.shades(色) → { top, left, right }（同じ光の向きの3面の色）
// I.box(x, y, z, 幅 w, 奥行き d, 高さ h, 色 か { top, left, right }, { line }) → 箱（見える3面）
// I.tiles(x, y, z, w, d, n, m, 色1, 色2) → 床の升目（市松）
// I.ellipse(cx, cy, z, r, n) → 床の円の点の並び（紙面では横長の楕円）
// I.cylinder(cx, cy, z, r, h, 色)・I.cone(cx, cy, z, r, h, 色) → 円柱・円錐（木など）
// I.shadow(形, baseX, baseY, { squash, skew, color, opacity }) → 立てた板（人物）の影：足もと（baseX, baseY）を軸に縦に押しつぶして横へ倒す
// I.standOn(形, fx, fy, ax) → [dx, dy]：形のいちばん下（足もと。横は幅の ax の位置）を紙面の点 (fx, fy) に合わせる平行移動
// 奥から手前へ並べる（x + y が小さい順に描く）。重なる箱どうしは、作品で並べる順を決める
// 作り方の元：graphics_workspace/style_cmp_14_iso

const C30 = Math.cos(Math.PI / 6), S30 = 0.5;

export function makeIso(geoOf, el, poly, color) {
  return (ox, oy, scale = 1) => {
    if (![ox, oy, scale].every((v) => typeof v === "number" && Number.isFinite(v)) || !(scale > 0)) throw new Error("gen.iso：原点 (ox, oy) と scale（正の数）を数で書いてください");
    const G = geoOf(), D = (s) => G.d(s);
    const p = (x, y, z = 0) => [ox + (x - y) * C30 * scale, oy + (x + y) * S30 * scale - z * scale];
    const face = (pts, fill, extra = {}) => el("path", { d: poly(pts, true), fill, ...extra });
    const shades = (c) => ({ top: color.shade(c, 0.06), left: c, right: color.shade(c, -0.1) });
    const colorsOf = (c) => {
      if (typeof c === "string") return shades(c);
      if (c && c.top && c.left && c.right) return c;
      throw new Error("gen.iso：箱の色は1色か { top, left, right } で書いてください");
    };
    const box = (x, y, z, w, d, h, c, { line } = {}) => {
      const k = colorsOf(c), at = line ? { stroke: line, "stroke-width": 1.2, "stroke-linejoin": "round" } : {};
      return face([p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)], k.left, at) +
        face([p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)], k.right, at) +
        face([p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)], k.top, at);
    };
    const tiles = (x, y, z, w, d, n, m, c1, c2) => {
      if (!(Number.isInteger(n) && n > 0 && Number.isInteger(m) && m > 0)) throw new Error("gen.iso の tiles：升目の数 n・m は正の整数で書いてください");
      let s = "";
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const xx = x + (w * i) / n, yy = y + (d * j) / m, ww = w / n, dd = d / m; s += face([p(xx, yy, z), p(xx + ww, yy, z), p(xx + ww, yy + dd, z), p(xx, yy + dd, z)], (i + j) % 2 ? c1 : c2); }
      return s;
    };
    const ellipse = (cx, cy, z, r, n = 48) => Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n; return p(cx + r * Math.cos(t), cy + r * Math.sin(t), z); });
    const leftmost = (pts) => pts.reduce((a, q) => (q[0] < a[0] ? q : a)), rightmost = (pts) => pts.reduce((a, q) => (q[0] > a[0] ? q : a));
    const cylinder = (cx, cy, z, r, h, c) => {
      const k = shades(c), bot = ellipse(cx, cy, z, r), top = ellipse(cx, cy, z + h, r), L = leftmost(bot), R = rightmost(bot), hh = h * scale;
      const side = G.unite(G.poly(bot), G.poly([L, R, [R[0], R[1] - hh], [L[0], L[1] - hh]]), G.poly(top));
      return el("path", { d: D(side), fill: k.left }) + el("path", { d: D(G.intersect(side, G.rect((L[0] + R[0]) / 2, -1e4, 2e4, 3e4))), fill: k.right }) + face(top, k.top);
    };
    const cone = (cx, cy, z, r, h, c) => {
      const k = shades(c), base = ellipse(cx, cy, z, r), tip = p(cx, cy, z + h);
      const sh = G.unite(G.poly(base), G.poly([leftmost(base), tip, rightmost(base)]));
      return el("path", { d: D(sh), fill: k.left }) + el("path", { d: D(G.intersect(sh, G.rect(tip[0], -1e4, 2e4, 3e4))), fill: k.right });
    };
    const shadow = (shape, baseX, baseY, { squash = 0.32, skew = 0.9, color: c = "#000000", opacity = 0.18 } = {}) =>
      el("path", { d: D(shape), fill: c, opacity, transform: `matrix(1 0 ${-skew * squash} ${squash} ${+(skew * squash * baseY).toFixed(2)} ${+((1 - squash) * baseY).toFixed(2)})` });
    const standOn = (shape, fx, fy, ax = 0.45) => { const b = G.bounds(shape); return [+(fx - (b.x + b.w * ax)).toFixed(1), +(fy - (b.y + b.h)).toFixed(1)]; };
    return { p, face, shades, box, tiles, ellipse, cylinder, cone, shadow, standOn, scale };
  };
}
