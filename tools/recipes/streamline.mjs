// 作風の部品：ストリームライン・モダン（gen.recipe.streamline）。生成りの地に、角の丸い平行な帯・横縞で欠けた円・人物の後ろへ流れる速度線。人物は輪郭なしの平塗り（ligne）
// 作り方の元：graphics_workspace/style_cmp_7_grounds の 2
// 条件：background（地）・bands（平行な帯の色の並び。左下から入って上へ折れる／false）・sun（欠けた円 { color, x, y, r, cuts }。600px 四方での値／false）
//       speed（速度線 { color, gap, width, side: "left"／"right" }／false。人物の縁から後ろへ）・colors・line・width（初期 0＝輪郭なし）・area・kinds
import { makeLigne } from "./ligne.mjs";
export const STREAMLINE_COLORS = { 肌: "#F2C9A0", 髪: "#2B2B2B", 胴: "#2E7F7A", 脚: "#D9502F", 靴: "#FFFFFF", 道具: "#2B2B2B" };
export function makeStreamline(kit) {
  const ligne = makeLigne(kit);
  return (fig, { background = "#F3EBDD", bands = ["#D9502F", "#E8A33D", "#2E7F7A"], sun = {}, speed = {}, colors = {}, line = "#2B2B2B", width = 0, area, kinds } = {}) => {
    kit.needFigure(fig, "streamline");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "streamline"), { X, Y, K } = kit.scaler(a), sil = fig.silhouette, out = [kit.rect(a, background)];
    if (sun) {
      const cx = X(sun.x ?? 440), cy = Y(sun.y ?? 170), r = (sun.r ?? 120) * K, n = sun.cuts ?? 6;
      const cuts = Array.from({ length: n }, (_, i) => G.rect(cx - r, cy + 30 * K + i * 18 * K, r * 2, (4 + i * 1.5) * K));
      out.push(kit.path(n ? G.subtract(G.circle(cx, cy, r), ...cuts) : G.circle(cx, cy, r), { fill: sun.color ?? "#E8A33D" }));
    }
    if (bands && bands.length) bands.forEach((c, i) => {
      const off = i * 26 * K, r = 120 * K - off, y = Y(470) - off, x = X(300);
      out.push(el("path", { d: `M${a.x - 20 * K},${y} L${x - r},${y} A${r},${r} 0 0 0 ${x},${y - r} L${x},${a.y - 20 * K}`, fill: "none", stroke: c, "stroke-width": 16 * K }));
    });
    if (speed) {
      // 行ごとに人物の縁（side の側）を探し、そこから外へ線を引く。長さは行ごとに変える
      const sb = G.bounds(sil), gap = (speed.gap ?? 13) * K, right = speed.side === "right", step = Math.max(0.5, 2 * K);
      let s = "";
      for (let y = sb.y + 10 * K; y < sb.y + sb.h - 10 * K; y += gap) {
        let x = null;
        if (right) { for (let t = sb.x + sb.w; t > sb.x; t -= step) if (G.contains(sil, [t, y])) { x = t; break; } }
        else for (let t = sb.x; t < sb.x + sb.w; t += step) if (G.contains(sil, [t, y])) { x = t; break; }
        if (x === null) continue;
        const len = (40 + ((Math.round((y - a.y) / K) * 37) % 90)) * K, d = right ? 1 : -1;
        s += el("line", { x1: x + d * 8 * K, y1: y, x2: x + d * (8 * K + len), y2: y });
      }
      out.push(el("g", { stroke: speed.color ?? "#2B2B2B", "stroke-width": (speed.width ?? 2.5) * K, "stroke-linecap": "round" }, s));
    }
    const r = ligne(fig, { area: a, background: null, line, width, colors: { ...STREAMLINE_COLORS, ...colors }, kinds });
    return { ...r, 地: out.join(""), 前: "", get silhouette() { return fig.silhouette; } };
  };
}
