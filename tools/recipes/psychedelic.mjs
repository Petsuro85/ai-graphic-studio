// 作風の部品：サイケデリック（gen.recipe.psychedelic）。人物の輪郭から波打つ縞が広がる（縁までの距離＋ノイズのゆらぎを等間隔の段で塗り分け）。人物は蛍光色の平塗りと輪郭
// 作り方の元：graphics_workspace/style_cmp_1_kick の 8
// 条件：stripes（縞の色の並び）・ramp（隣どうしの色の間を何段で補うか。2 以上でなめらかな流れ。リキッド・デザイン）
//       band（縞の幅）・warp（ゆらぎの強さ）・wobble（細かい波の強さ）・scale（ゆらぎの大きさ）・seedId（ゆらぎの種の名前）
//       colors（人物の種類ごとの色）・line・width（人物の輪郭）・area・kinds
//       inside（人物の中を平塗りでなく線の網にする { base: 地の色, color, gap, angle, tone }。外の曲がった縞と向きの違う直線で図と地が反転して見える。オプ・アート。
//               このときの輪郭は人物全体の外側だけ）
// 作り方の元（ramp・inside）：graphics_workspace/style_cmp_3_stripes
// 人物のすぐまわり（band の 2.5 倍まで）はゆらぎを弱め、人物の形にそった縞にする
export const PSY_STRIPES = ["#FF2E88", "#FF8A00", "#FFE600", "#2EE59D", "#00B3FF", "#8A2BE2"];
export const PSY_COLORS = { 肌: "#FFF3B0", 髪: "#8A2BE2", 胴: "#FF2E88", 脚: "#00B3FF", 靴: "#FFFFFF", 道具: "#1A0033" };
// 色の並びの隣どうしの間を steps 段で補う（最後の色から最初の色へも戻る。縞が一周してもつながる）
const rampColors = (cols, steps) => {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  return cols.flatMap((c, i) => { const a = rgb(c), b = rgb(cols[(i + 1) % cols.length]); return Array.from({ length: steps }, (_, k) => hex(a.map((v, j) => v + ((b[j] - v) * k) / steps))); });
};
export function makePsychedelic(kit) {
  return (fig, { stripes: stripes0 = PSY_STRIPES, ramp = 1, band, warp, wobble, scale, seedId = "サイケの揺らぎ", colors = {}, line = "#1A0033", width, inside, area, kinds } = {}) => {
    kit.needFigure(fig, "psychedelic");
    if (!Array.isArray(stripes0) || stripes0.length < 2) throw new Error("gen.recipe.psychedelic：stripes（縞の色）は2色以上の並びで書いてください");
    if (!(Number.isInteger(ramp) && ramp >= 1 && ramp <= 20)) throw new Error("gen.recipe.psychedelic：ramp（色の間を補う段の数）は 1〜20 の整数で書いてください");
    const stripes = ramp > 1 ? rampColors(stripes0, ramp) : stripes0;
    const G = kit.geoOf(), F = kit.fieldOf(), a = kit.areaOf(area, "psychedelic"), size = Math.max(a.w, a.h), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const C = kit.colorsFor(L, { ...PSY_COLORS, ...colors }, "psychedelic");
    const bw = band ?? size / 30, wp = warp ?? bw * 1.7, wb = wobble ?? bw * 0.3, sc = scale ?? (size * 110) / 600, m = bw * 2;
    const step = Math.max(1, size / 200);
    const d = F.distance((x, y) => G.contains(sil, [x, y]), { box: { x: a.x - m, y: a.y - m, w: a.w + m * 2, h: a.h + m * 2 }, step });
    const n = kit.noise(seedId);
    const f = (x, y) => { const v = d(x, y), k = Math.min(1, Math.max(0, (v - bw * 0.3) / (bw * 2.5))); return v + k * (n.fbm(x / sc, y / sc, 3) * wp + Math.sin((x + y) / (bw * 2.25)) * wb); };
    const out = [kit.rect(a, stripes[0])], N = Math.ceil((size * 1.5) / bw), box = { x: a.x - bw / 2, y: a.y - bw / 2, w: a.w + bw, h: a.h + bw };
    for (let i = N; i >= 1; i--) { const s = F.shape((x, y) => f(x, y) - i * bw, { box, step }); if (s) out.push(kit.path(s, { fill: stripes[i % stripes.length] })); }
    const w = width ?? size / 150;
    if (inside) {
      // 人物の中：地の色＋向きの違うまっすぐな線の網。輪郭は人物全体の外側だけ（手足の境目に線を入れない）
      const person = kit.path(sil, { fill: inside.base ?? "#F4F2EA" }) + kit.screen.lines(sil, { gap: inside.gap ?? bw * 0.45, angle: inside.angle ?? 45, tone: inside.tone ?? 0.5, color: inside.color ?? line }) +
        (w > 0 ? kit.path(sil, { fill: "none", stroke: line, "stroke-width": w, "stroke-linejoin": "round" }) : "");
      return kit.out(out.join(""), person, L, fig);
    }
    return kit.out(out.join(""), kit.fills(L, C) + kit.outline(L, line, w), L, fig);
  };
}
