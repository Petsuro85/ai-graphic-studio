// 作風の部品：木版画（gen.recipe.woodcut）。墨の地に白い放射の彫り跡。人物は紙の色で、陰は墨の線の網（陰ほど太い）。差し色を1色
// 作り方の元：graphics_workspace/style_cmp_1_kick の 3
// 条件：ink（墨）・paper（紙）・accent（差し色。初期は胴）・colors（種類ごとの色。上の3色で決まる初期値を変える）
//       rays（彫り跡の放射：{ center: [x, y], step: 角度の間隔, width: 1本の角度, hole: 中心の抜き, opacity }。false でなし）
//       halo（人物のまわりの紙の色の縁の太さ）・hatch（種類ごとの陰の線の網 { 種類: { gap, angle, k } }）・width（輪郭の太さ）・area・kinds
const HATCH = { 肌: { gap: 5, angle: -35, k: 1.4 }, 脚: { gap: 6, angle: 60, k: 1.6 }, 胴: { gap: 5, angle: -35, k: 1.4 }, 靴: { gap: 5, angle: 20, k: 1.4 } };
export function makeWoodcut(kit) {
  return (fig, { ink = "#17130F", paper = "#EFE5CF", accent = "#C4382B", colors = {}, rays = {}, halo, hatch = {}, width, area, kinds } = {}) => {
    kit.needFigure(fig, "woodcut");
    const G = kit.geoOf(), S = kit.screen, a = kit.areaOf(area, "woodcut"), size = Math.max(a.w, a.h), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const C = kit.colorsFor(L, { 肌: paper, 髪: ink, 胴: accent, 脚: paper, 靴: paper, 道具: ink, ...colors }, "woodcut");
    let ground = kit.rect(a, ink);
    if (rays !== false) {
      // 放射線：中心の穴の縁から外へ伸びる細い四角を1本の path に並べる（重ならないので足し算は要らない）。人物は不透明に上へ重なるので引かない
      //   （以前は三角形を足し合わせて穴と人物を引いていて、図形の計算に 15 秒ほどかかった。graphics_review_2026-11-10.md の B15）
      const sb = G.bounds(sil), c = rays.center ?? [sb.x + sb.w / 2, sb.y + sb.h / 2], step = rays.step ?? 7, wd = rays.width ?? 1.6, far = size * 2, hole = rays.hole ?? size / 15, d = [];
      const at = (r, t) => [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
      for (let deg = 0; deg < 360; deg += step) { const t = (deg * Math.PI) / 180, t2 = ((deg + wd) * Math.PI) / 180; d.push(kit.poly([at(hole, t), at(far, t), at(far, t2), at(hole, t2)], true)); }
      ground += kit.el("path", { d: d.join(" "), fill: paper, opacity: rays.opacity ?? 0.85 });
    }
    // 陰の線の間隔の初期値は 600px 四方で決めた数なので、範囲の大きさに合わせる（A4 の mm でも同じ細かさ）。hatch に書いた値は紙面の単位のまま
    const H = { ...Object.fromEntries(Object.entries(HATCH).map(([k, h]) => [k, { ...h, gap: (h.gap * size) / 600 }])), ...hatch }, hw = halo ?? (size * 7) / 300;
    const shade = Object.keys(H).map((kind) => kit.partsOfKind(L, kind).map((p) => { const t = fig.tone(p), h = H[kind]; return S.lines(fig.parts[p], { gap: h.gap, angle: h.angle, tone: (x, y) => Math.min(0.9, t(x, y) * h.k), color: ink }); }).join("")).join("");
    const person = kit.halo(sil, paper, hw) + kit.fills(L, C) + shade + kit.outline(L, ink, width ?? size / 150);
    return kit.out(ground, person, L, fig);
  };
}
