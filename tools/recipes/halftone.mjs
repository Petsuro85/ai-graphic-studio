// 作風の部品：ハーフトーン（gen.recipe.halftone）。墨1色の網点の大きさだけで明暗を作る（新聞・コミック）
// 作り方の元：graphics_workspace/style_cmp_1_kick の 7
// 条件：ink・paper・base（種類ごとの地の濃さ 0〜1）・shade（縁の陰の強さ）・pitch・angle
//       fade（地の網点 { from: [x, y], tone, reach }。from から離れるほど薄い。false でなし）・anchor（from・reach を書かないときの起点。"主役"＝主役の左下から主役の大きさで・"範囲"＝範囲の左下から）・width（人物の輪郭。0 でなし）・area・kinds
export const HALFTONE_BASE = { 髪: 0.85, 胴: 0.55, 脚: 0.32, 肌: 0.06, 靴: 0.03, 道具: 0.85 };
export function makeHalftone(kit) {
  return (fig, { ink = "#1A1A1A", paper = "#F2EEE4", base = {}, shade = 0.8, pitch, angle = 45, fade = {}, anchor = "主役", width, area, kinds } = {}) => {
    kit.needFigure(fig, "halftone");
    const G = kit.geoOf(), S = kit.screen, a = kit.areaOf(area, "halftone"), size = Math.max(a.w, a.h), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const B = { ...HALFTONE_BASE, ...base }, p = pitch ?? (size * 6.5) / 600;
    let ground = kit.rect(a, paper);
    if (fade !== false) {
      // 網点のかたまりの起点：主役の左下（光と反対の足もと）から、主役の大きさに合わせて薄れる（anchor "範囲" なら範囲の左下から）
      const sb = kit.anchorBox(anchor, sil, "halftone");
      const from = fade.from ?? (sb ? [sb.x, sb.y + sb.h] : [a.x, a.y + a.h]), t0 = fade.tone ?? 0.42, reach = fade.reach ?? (sb ? Math.max(sb.w, sb.h) * 1.2 : size * 1.5);
      ground += S.dots(G.subtract(G.rect(a.x, a.y, a.w, a.h), sil), { pitch: (size * 8) / 600, angle, tone: (x, y) => Math.max(0, t0 - Math.hypot(x - from[0], y - from[1]) / reach), color: ink });
    }
    const dots = L.list.flatMap((g) => L.parts[g].map((pt) => { const t = fig.tone(pt), b = B[L.kind[g]] ?? 0.3; return S.dots(fig.parts[pt], { pitch: p, angle, tone: (x, y) => Math.min(0.95, b + (1 - b) * t(x, y) * shade), color: ink }); })).join("");
    const w = width ?? (size * 1.6) / 600;
    return kit.out(ground, dots + (w > 0 ? kit.path(sil, { fill: "none", stroke: ink, "stroke-width": w }) : ""), L, fig);
  };
}
