// 作風の部品：コーポレート・メンフィス（gen.recipe.memphis）。形をまとめて細部を減らした平塗り。輪郭も陰もない。現実離れした肌の色
// 作り方の元：graphics_workspace/style_cmp_1_kick の 6（淡い地の丸・波線は作品の飾り）
// 条件：colors（種類ごとの色）・soften（形のまとめ具合。大きいほど単純）・background（地の色。null で地なし）・area・kinds
export const MEMPHIS_COLORS = { 肌: "#6C5CE7", 髪: "#1B1464", 胴: "#FFC048", 脚: "#00B894", 靴: "#FFFFFF", 道具: "#2D3436" };
export function makeMemphis(kit) {
  return (fig, { colors = {}, soften, background = "#F4F0FF", area, kinds } = {}) => {
    kit.needFigure(fig, "memphis");
    const a = kit.areaOf(area, "memphis"), simple = fig.again({ soften: soften ?? (Math.max(a.w, a.h) * 7) / 600 });
    const L = kit.limbs(simple, kinds), C = kit.colorsFor(L, { ...MEMPHIS_COLORS, ...colors }, "memphis");
    return kit.out(background ? kit.rect(a, background) : "", kit.fills(L, C), L, simple);
  };
}
