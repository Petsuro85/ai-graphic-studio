// 作風の部品：アフロフューチャリズム（gen.recipe.afrofuturism）。深い紫の地に、繰り返し文様の帯（三角・縞・菱形・点）を沈め、人物の後ろに同心円。人物は鮮やかな平塗り＋太めの輪郭（ligne）
// 作り方の元：graphics_workspace/style_cmp_7_grounds の 5
// 条件：background（地）・palette（文様の色 { gold, orange, teal, pink, cream }）・row（文様の帯の高さ。600px 四方での値）・dim（文様を地の色で沈める濃さ 0〜1）
//       rings（同心円の色の並び。外から／false）・colors・line・width（初期 3）・area・kinds
import { makeLigne } from "./ligne.mjs";
export const AFRO_PALETTE = { gold: "#F2B705", orange: "#E4572E", teal: "#00A6A6", pink: "#E83F8C", cream: "#F6E7C8" };
export function makeAfrofuturism(kit) {
  const ligne = makeLigne(kit);
  return (fig, { background = "#1E0B36", palette = {}, row = 40, dim = 0.45, rings, colors = {}, line = "#140726", width, area, kinds } = {}) => {
    kit.needFigure(fig, "afrofuturism");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "afrofuturism"), { K } = kit.scaler(a), C = { ...AFRO_PALETTE, ...palette }, out = [kit.rect(a, background)];
    const poly = (list, fill) => el("polygon", { points: list.map((p) => p.map((v) => +v.toFixed(2)).join(",")).join(" "), fill });
    const H = row * K, u = 20 * K;
    // 文様の帯：上から 三角 → 縞 → 菱形 → 点 をくり返す
    for (let r = 0, y = a.y; y < a.y + a.h; y += H, r++) {
      const kind = r % 4;
      if (kind === 0) for (let i = 0, x = a.x; x < a.x + a.w; x += 2 * u, i++) out.push(poly([[x, y + H], [x + u, y + 4 * K], [x + 2 * u, y + H]], i % 2 ? C.gold : C.orange));
      if (kind === 1) for (let i = 0, x = a.x; x < a.x + a.w; x += u, i++) out.push(el("rect", { x, y: y + 8 * K, width: u / 2, height: H - 16 * K, fill: [C.teal, C.pink, C.cream][i % 3] }));
      if (kind === 2) for (let x = a.x; x < a.x + a.w + 2 * u; x += 2 * u) { out.push(poly([[x, y + 4 * K], [x + 18 * K, y + H / 2], [x, y + H - 4 * K], [x - 18 * K, y + H / 2]], C.teal)); out.push(poly([[x, y + 13 * K], [x + 7 * K, y + H / 2], [x, y + H - 13 * K], [x - 7 * K, y + H / 2]], C.gold)); }
      if (kind === 3) for (let x = a.x + u / 2; x < a.x + a.w; x += u) out.push(el("circle", { cx: x, cy: y + H / 2, r: 4 * K, fill: C.cream }));
    }
    if (dim > 0) out.push(el("rect", { x: a.x, y: a.y, width: a.w, height: a.h, fill: background, opacity: dim }));
    // 人物の後ろの同心円（宇宙の光輪）と、その間の細い線
    const rc = rings === undefined ? [C.pink, C.orange, C.gold] : rings;
    if (rc) {
      const sb = G.bounds(fig.silhouette), cx = sb.x + sb.w / 2, cy = sb.y + sb.h / 2;
      rc.forEach((c, i) => out.push(el("circle", { cx, cy, r: (230 - i * 40) * K, fill: c, opacity: 0.9 })));
      for (let i = 0; i < rc.length - 1; i++) out.push(el("circle", { cx, cy, r: (210 - i * 40) * K, fill: "none", stroke: background, "stroke-width": 3 * K }));
    }
    const r = ligne(fig, { area: a, background: null, line, width: width ?? 3 * K, colors: { 肌: "#7B4A2D", 髪: "#140726", 胴: C.teal, 脚: "#3B1F6B", 靴: C.cream, 道具: "#140726", ...colors }, kinds });
    return { ...r, 地: out.join(""), 前: "", get silhouette() { return fig.silhouette; } };
  };
}
