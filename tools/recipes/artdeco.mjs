// 作風の部品：アール・デコ（gen.recipe.artdeco）。紺の地に、下の中央から広がる金の細い放射線・段々の半円・上の隅の扇・角を切り欠いた二重の額縁。人物は平塗り＋金の輪郭（ligne）
// 作り方の元：graphics_workspace/style_cmp_7_grounds の 1（紺の髪が紺の地に溶けるので、輪郭は金）
// 条件：background（地）・gold（金）・band（半円の段の色）・rays（放射線の本数／false）・arcs（段々の半円／false）・fans（上の隅の扇／false）・frame（額縁／false。前 に入る）
//       anchor（半円と放射線の中心。"主役"＝主役の足もとの中央・"範囲"＝範囲の下の中央）・colors（種類ごとの色）・line（人物の輪郭の色。初期は金）・width・area・kinds
import { makeLigne } from "./ligne.mjs";
export const ARTDECO_COLORS = { 肌: "#F1E3C6", 髪: "#0B1426", 胴: "#0F6E6A", 脚: "#C9A227", 靴: "#F1E3C6", 道具: "#0B1426" };
export function makeArtdeco(kit) {
  const ligne = makeLigne(kit);
  return (fig, { background = "#13213C", gold = "#C9A227", band = "#1C2E52", rays = 36, arcs = true, fans = true, frame = true, anchor = "主役", colors = {}, line, width, area, kinds } = {}) => {
    kit.needFigure(fig, "artdeco");
    if (rays !== false && !(Number.isInteger(rays) && rays >= 4 && rays <= 120)) throw new Error("gen.recipe.artdeco：rays（放射線の本数）は 4〜120 の整数か false で書いてください");
    const el = kit.el, a = kit.areaOf(area, "artdeco"), { X, Y, K } = kit.scaler(a), out = [kit.rect(a, background)];
    // 半円と放射線の中心：主役の足もとの中央（anchor "範囲" なら範囲の下の中央）
    const sb = kit.anchorBox(anchor, fig.silhouette, "artdeco"), cx = sb ? sb.x + sb.w / 2 : X(300), cy = sb ? Math.min(a.y + a.h, sb.y + sb.h) : Y(600);
    if (arcs) [300, 255, 210, 165].forEach((r, i) => out.push(el("circle", { cx, cy, r: r * K, fill: i % 2 ? background : band, stroke: gold, "stroke-width": 2 * K })));
    if (rays) {
      let s = "";
      for (let k = 0; k <= rays; k++) { const t = Math.PI + (k / rays) * Math.PI, r0 = 170 * K, r1 = 900 * K; s += el("line", { x1: cx + Math.cos(t) * r0, y1: cy + Math.sin(t) * r0, x2: cx + Math.cos(t) * r1, y2: cy + Math.sin(t) * r1, "stroke-width": (k % 3 === 0 ? 2.2 : 0.9) * K }); }
      out.push(el("g", { stroke: gold, opacity: 0.8 }, s));
    }
    if (fans) for (const [fx, sgn] of [[X(34), 1], [X(566), -1]]) {
      const fy = Y(34);
      for (let i = 0; i < 4; i++) { const r = (70 - i * 16) * K; out.push(el("path", { d: `M${fx},${fy} L${fx + sgn * r},${fy} A${r},${r} 0 0 ${sgn > 0 ? 1 : 0} ${fx},${fy + r} Z`, fill: i % 2 ? background : gold, stroke: gold, "stroke-width": 1.2 * K })); }
    }
    let fg = "";
    if (frame) {
      // 角を切り欠いた二重の額縁
      const notch = (m0, c0, w) => { const m = m0 * K, c = c0 * K, x0 = a.x + m, y0 = a.y + m, x1 = a.x + a.w - m, y1 = a.y + a.h - m;
        return el("polygon", { points: [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]].map((p) => p.map((v) => +v.toFixed(2)).join(",")).join(" "), fill: "none", stroke: gold, "stroke-width": w * K }); };
      fg = notch(16, 26, 3) + notch(26, 30, 1.2);
    }
    const r = ligne(fig, { area: a, background: null, line: line ?? gold, width: width ?? 2.2 * K, colors: { ...ARTDECO_COLORS, ...colors }, kinds });
    return { ...r, 地: out.join(""), 前: fg, get silhouette() { return fig.silhouette; } };
  };
}
