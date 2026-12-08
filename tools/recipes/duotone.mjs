// 作風の部品：デュオトーン（gen.recipe.duotone）。明るい色と暗い色の2版だけを乗算で重ねる。地は暗い色の細い線で一段暗く、人物の陰は暗い色の網点
// 作り方の元：graphics_workspace/style_cmp_1_kick の 5
// 条件：light・dark（2色）・paper（紙。paperKinds の種類は紙の色のまま残す）・paperKinds（初期は靴）
//       lines（地の線 { gap, angle, tone }。false でなし）・solid（暗い色のベタにする種類。初期は髪）・flat（一様な網点の濃さ { 種類: 濃さ }）
//       shade（陰の網点 { pitch, angle, k }）・hatch（線の網を重ねる種類 { 種類: { gap, angle, tone } }）・area・kinds
export function makeDuotone(kit) {
  return (fig, { light = "#FF5C8A", dark = "#25236B", paper = "#FFFFFF", paperKinds = ["靴"], lines = {}, solid = ["髪"], flat = { 胴: 0.55 }, shade = {}, hatch, area, kinds } = {}) => {
    kit.needFigure(fig, "duotone");
    const G = kit.geoOf(), S = kit.screen, a = kit.areaOf(area, "duotone"), size = Math.max(a.w, a.h), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const pitch = shade.pitch ?? size / 100, angle = shade.angle ?? 45, k = shade.k ?? 1.3;
    hatch ??= { 脚: { gap: (6 * size) / 600, angle: 70, tone: 0.42 } };   // 脚の線の間隔の初期値は範囲の大きさに合わせる（600px 四方で 6）
    const keep = L.list.filter((g) => paperKinds.includes(L.kind[g])).map((g) => kit.path(L.shapes[g], { fill: paper })).join("");
    const ground = kit.rect(a, paper) + S.plate(kit.rect(a, light) + keep) +
      (lines !== false ? S.plate(S.lines(G.subtract(G.rect(a.x, a.y, a.w, a.h), sil), { gap: lines.gap ?? (size * 7) / 600, angle: lines.angle ?? -20, tone: lines.tone ?? 0.32, color: dark })) : "");
    const inner = [
      ...L.list.filter((g) => solid.includes(L.kind[g])).map((g) => kit.path(L.shapes[g], { fill: dark })),
      ...kit.flatDots(L, flat, { pitch, angle, color: dark }),
      ...kit.toneDots(fig, L.list.filter((g) => !solid.includes(L.kind[g])).flatMap((g) => L.parts[g]), { pitch, angle, color: dark, k }),
      ...Object.entries(hatch).flatMap(([kind, h]) => kit.partsOfKind(L, kind).map((p) => S.lines(fig.parts[p], { gap: h.gap, angle: h.angle, tone: h.tone, color: dark }))),
    ].join("");
    return kit.out(ground, S.plate(inner), L, fig);
  };
}
