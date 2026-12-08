// 生成スクリプトの部品：形・人物をゆがめる（gen.warp）。tools/gen.mjs が gen に入れる。作風の部品（tools/recipes/）では kit.warp
//
// 写し（点 (x, y) → [x, y]）を作り、形や人物にかける
//   gen.warp.swirl(cx, cy, 角度, 半径)        …渦：中心ほど大きく回る（角度はラジアン。半径の外へ行くほど弱まる）
//   gen.warp.wave(ax, lx, ay, ly)             …波：x を振幅 ax・波長 lx で、y を振幅 ay・波長 ly で揺らす
//   gen.warp.lean(cx, cy, sx, sy, shear)      …傾けて伸ばす：中心から横 sx 倍・縦 sy 倍、上ほど右へ shear だけずらす
//   gen.warp.chain(写し, 写し, …)              …順にかける
//   gen.warp.inverse(写し)                     …逆の写し（点の繰り返しで求める。ゆがみが弱いうちは収まる）
// gen.warp.shape(形, 写し, { maxSeg })         …形をゆがめる（長い辺は先に細かく分ける。分けないと辺の途中がゆがまない）
// gen.warp.figure(人物, 写し)                  …gen.figure の人物の部位・まとまり・人物全体・関節・末端・陰の濃さをまとめてゆがめる
//   返した人物は、どの作風の部品（gen.recipe.*）にもそのまま渡せる。陰の濃さは逆の写しで元の人物から読む（作り直しが少し遅くなる）
// 作り方の元：graphics_workspace/style_cmp_12_warp（表現主義のうねり・木版）
// 部位ごとに角ばらせる（折れ線にしてゆらす）案は、部位の境目に隙間が出るので採らなかった（2026-11-09）

export function makeWarp(geoOf, px) {
  const need = (f, name) => { if (typeof f !== "function") throw new Error(`gen.warp.${name}：写し（(x, y) → [x, y] の関数）を渡してください`); return f; };
  const num = (vals, name) => { if (!vals.every((v) => typeof v === "number" && Number.isFinite(v))) throw new Error(`gen.warp.${name}：数で書いてください`); };
  const shape = (s, f, { maxSeg = px ? 6 : 1 } = {}) => {
    need(f, "shape");
    if (!s) return s;
    if (typeof s.clone !== "function") throw new Error("gen.warp.shape：ゆがめる形（gen.geo の形）を渡してください");
    const c = s.clone({ insert: false });
    for (const p of c.children ?? [c]) {
      if (p.length > 0 && Math.ceil(p.length / maxSeg) > p.segments.length) p.flatten(maxSeg / 2);
      // flatten は曲線しか分けないので、まっすぐな長い辺も maxSeg ごとに分ける
      for (let i = 0; i < p.curves.length; i++) { const cv = p.curves[i]; if (cv.length > maxSeg) cv.divideAt(cv.length / Math.ceil(cv.length / maxSeg)); }
      for (const seg of p.segments) {
        const x = seg.point.x, y = seg.point.y, [nx, ny] = f(x, y);
        const hi = f(x + seg.handleIn.x, y + seg.handleIn.y), ho = f(x + seg.handleOut.x, y + seg.handleOut.y);
        seg.point.x = nx; seg.point.y = ny;
        seg.handleIn.x = hi[0] - nx; seg.handleIn.y = hi[1] - ny; seg.handleOut.x = ho[0] - nx; seg.handleOut.y = ho[1] - ny;
      }
    }
    return c;
  };
  const inverse = (f) => { need(f, "inverse"); return (x, y) => { let qx = x, qy = y; for (let i = 0; i < 12; i++) { const [fx, fy] = f(qx, qy); qx -= fx - x; qy -= fy - y; } return [qx, qy]; }; };
  const figure = (src, f) => {
    if (!src || !src.parts || typeof src.groups !== "function") throw new Error("gen.warp.figure：gen.figure（人物）か gen.motif（人物以外）で取り出した形を渡してください");
    need(f, "figure");
    const inv = inverse(f), mapPt = (p) => f(p[0], p[1]), mapShape = (s) => shape(s, f);
    const parts = Object.fromEntries(Object.entries(src.parts).map(([k, s]) => [k, mapShape(s)]));
    let sil;
    return {
      photo: src.photo, colors: src.colors, options: src.options, warped: true, limbGroups: src.limbGroups, limbKinds: src.limbKinds,
      again: (o) => figure(src.again(o), f),
      parts,
      groups: (spec) => Object.fromEntries(Object.entries(src.groups(spec)).map(([g, s]) => [g, mapShape(s)])),
      get silhouette() { return (sil ??= mapShape(src.silhouette)); },
      joints: Object.fromEntries(Object.entries(src.joints || {}).map(([k, j]) => [k, { ...j, at: mapPt(j.at) }])),
      tips: Object.fromEntries(Object.entries(src.tips || {}).map(([k, p]) => [k, mapPt(p)])),
      tone: (k, t) => { const g = src.tone(k, t); return (x, y) => g(...inv(x, y)); },
    };
  };
  return {
    shape, figure, inverse,
    swirl: (cx, cy, ang, R) => { num([cx, cy, ang, R], "swirl"); return (x, y) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), a = ang * Math.exp(-((r / R) ** 2)), c = Math.cos(a), s = Math.sin(a); return [cx + dx * c - dy * s, cy + dx * s + dy * c]; }; },
    wave: (ax, lx, ay, ly) => { num([ax, lx, ay, ly], "wave"); return (x, y) => [x + ax * Math.sin(y / lx), y + ay * Math.sin(x / ly)]; },
    lean: (cx, cy, sx, sy, shear) => { num([cx, cy, sx, sy, shear], "lean"); return (x, y) => [cx + (x - cx) * sx + (cy - y) * shear, cy + (y - cy) * sy]; },
    chain: (...fs) => { fs.forEach((f) => need(f, "chain")); return (x, y) => fs.reduce((p, f) => f(p[0], p[1]), [x, y]); },
  };
}
