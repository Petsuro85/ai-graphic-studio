// 作風の部品：ポップアート（gen.recipe.pop）。原色の平塗り・太い黒の輪郭・地の網点（ベンデイ・ドット）・陰は黒の網点
// 作り方の元：graphics_workspace/style_cmp_1_kick の 4
// 条件：colors（種類ごとの色）・ink（輪郭と陰の色）・width（輪郭の太さ）・background（地の色）
//       dots（地の網点 { color, pitch, angle, tone }。false でなし）・except（地の網点を置かない形。作品の爆発など）
//       face（顔の網点 { color, pitch, angle, tone }。false でなし）・shade（陰の網点を置く種類と条件 { kinds, pitch, angle }）・area・kinds
export const POP_COLORS = { 肌: "#FFD9B8", 髪: "#111111", 胴: "#1E4FCF", 脚: "#E2231A", 靴: "#FFFFFF", 道具: "#111111" };
export function makePop(kit) {
  return (fig, { colors = {}, ink = "#111111", width, background = "#FFD400", dots = {}, except, face = {}, shade = {}, area, kinds } = {}) => {
    kit.needFigure(fig, "pop");
    const G = kit.geoOf(), S = kit.screen, a = kit.areaOf(area, "pop"), size = Math.max(a.w, a.h), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const C = kit.colorsFor(L, { ...POP_COLORS, ...colors }, "pop");
    let ground = kit.rect(a, background);
    if (dots !== false) {
      const bg = G.subtract(G.rect(a.x, a.y, a.w, a.h), sil, ...[].concat(except || []));
      ground += S.dots(bg, { pitch: dots.pitch ?? size / 37.5, angle: dots.angle ?? 45, tone: dots.tone ?? 0.3, color: dots.color ?? "#E2231A" });
    }
    const faceDots = face !== false && L.shapes.頭 ? S.dots(L.shapes.頭, { pitch: face.pitch ?? size / 75, angle: face.angle ?? 45, tone: face.tone ?? 0.22, color: face.color ?? dots.color ?? "#E2231A" }) : "";
    const shadeDots = (shade.kinds ?? ["脚", "胴"]).flatMap((k) => kit.partsOfKind(L, k)).map((p) => S.dots(fig.parts[p], { pitch: shade.pitch ?? (size * 7) / 600, angle: shade.angle ?? 15, tone: fig.tone(p), color: ink })).join("");
    return kit.out(ground, kit.fills(L, C) + faceDots + shadeDots + kit.outline(L, ink, width ?? size / 100), L, fig);
  };
}
