// 作風の部品：リーニュ・クレール（gen.recipe.ligne）。均一な太さの輪郭＋平塗り。陰は付けない
// 作り方の元：graphics_workspace/style_cmp_1_kick の 2
// 条件：colors（種類ごとの色）・line（輪郭の色）・width（輪郭の太さ）・background（地の色。null で地なし）・area・kinds
export const LIGNE_COLORS = { 肌: "#F6CFAE", 髪: "#5A3420", 胴: "#D9362B", 脚: "#2C5BA6", 靴: "#FFFFFF", 道具: "#1D1D1B" };
export function makeLigne(kit) {
  return (fig, { colors = LIGNE_COLORS, line = "#1D1D1B", width, background = "#BFE4F2", area, kinds } = {}) => {
    kit.needFigure(fig, "ligne");
    const a = kit.areaOf(area, "ligne"), L = kit.limbs(fig, kinds), C = kit.colorsFor(L, { ...LIGNE_COLORS, ...colors }, "ligne");
    const w = width ?? Math.max(a.w, a.h) / 187.5;
    return kit.out(background ? kit.rect(a, background) : "", kit.fills(L, C) + kit.outline(L, line, w), L, fig);
  };
}
