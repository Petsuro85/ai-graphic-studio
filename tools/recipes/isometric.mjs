// 作風の部品：アイソメトリック（gen.recipe.isometric）。背景と物を立体の投影（gen.iso）で描き、人物は床の上に立てた板として置く
//   kind "箱庭"：浮かぶ島（土の箱・芝の升目・段・木・箱）と雲。人物は平塗り（ligne・輪郭なし）で、床に楕円の影
//   kind "舞台"：暗い升目の床に段の舞台と光の柱。人物は粘土の陰（clay）で、舞台の上面へ斜めに影
//   kind "街"  ：窓のある建物の箱を並べた街を見下ろし、上を跳ぶ人物（ligne）。手前の建物は人物の前（前）に重ねる
// 作り方の元：graphics_workspace/style_cmp_14_iso の 1〜3
// 人物の大きさと位置は、渡す人物（gen.figure の box）で決める。箱庭・舞台は足もとを床の点に合わせて動かす（街は動かさない）
//   見本の box（600px 四方）：箱庭 { x: 170, y: 30, w: 290, h: 290 }・舞台 { x: 140, y: 20, w: 300, h: 300 }・街 { x: 120, y: 20, w: 360, h: 360 }
// パース（視点）：背景は斜め上30度から見下ろす。人物の下絵も同じ視点で生成してもらう（styles/draft_prompts.json の〈視点〉）
// 条件：kind・colors（人物の種類ごとの色）・background（地の色）・seedId（街の建物の種の名前）・area・kinds
//       箱庭：clouds（雲／false）／舞台：light（光の柱／false）・shadow（人物の影／false）／街：palette（建物の色の並び）・front（手前の建物を人物の前に／false）
export const ISO_COLORS = {
  箱庭: { 肌: "#F6CFAE", 髪: "#5A3420", 胴: "#4F7BD9", 脚: "#2E3E6E", 靴: "#FFFFFF", 道具: "#1D1D1B" },
  街: { 肌: "#F6CFAE", 髪: "#1F1A2E", 胴: "#EE6B7A", 脚: "#2E3E6E", 靴: "#FFFFFF", 道具: "#1D1D1B" },
};
export const ISO_PALETTE = ["#5B8DEF", "#F28C5B", "#58C4A6", "#F2C14E", "#B48CE0", "#EE6B7A"];
import { makeLigne } from "./ligne.mjs";
import { makeClay } from "./clay.mjs";
export function makeIsometric(kit) {
  const ligne = makeLigne(kit), clay = makeClay(kit);
  return (fig, { kind = "箱庭", colors = {}, background, seedId, area, kinds, clouds = true, light = true, shadow = true, palette = ISO_PALETTE, front = true } = {}) => {
    kit.needFigure(fig, "isometric");
    kit.oneOf(kind, ["箱庭", "舞台", "街"], "isometric", "kind");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "isometric"), { X, Y, K } = kit.scaler(a), sil = fig.silhouette;
    const D = (s) => G.d(s), move = (dx, dy, svg) => el("g", { transform: `translate(${dx},${dy})` }, svg);
    // 人物を床に立たせて動かしたときは、返す形（silhouette・groups）も同じだけ動かす（飾り・吹き出しを人物に合わせて置けるように）
    const moved = (r, dx, dy) => ({ groups: Object.fromEntries(Object.entries(r.groups || {}).map(([k, v]) => [k, v ? G.move(v, dx, dy) : v])), silhouette: G.move(sil, dx, dy) });

    if (kind === "箱庭") {
      const I = kit.iso(X(300), Y(300), K), p = I.p;
      let ground = kit.rect(a, background ?? "#E8F1F8");
      ground += I.box(-150, -150, -120, 300, 300, 100, { top: "#9BD08A", left: "#C7926A", right: "#A9764F" });
      ground += I.tiles(-150, -150, -20, 300, 300, 6, 6, "#A7D896", "#93C982");
      ground += I.box(60, 150, -120, 60, 40, 100, "#D8D2C6") + I.box(60, 190, -120, 60, 40, 66, "#D8D2C6") + I.box(60, 230, -120, 60, 40, 33, "#D8D2C6");
      ground += I.cylinder(-110, -100, -20, 8, 30, "#8A5A3C") + I.cone(-110, -100, 10, 30, 80, "#4FA86A");
      ground += I.box(90, -120, -20, 40, 40, 40, "#F2C14E") + I.box(100, -110, 20, 20, 20, 20, "#F28C5B");
      ground += I.cylinder(-120, 90, -20, 9, 26, "#8A5A3C") + I.cone(-120, 90, 6, 26, 64, "#3E9A5C");
      const [fx, fy] = p(-10, 10, -20), [tx, ty] = I.standOn(sil, fx, fy - 40 * K);
      ground += el("path", { d: kit.poly(I.ellipse(-10, 10, -20, 52), true), fill: "#000000", opacity: 0.15 });
      const r = ligne(fig, { area: a, background: null, width: 0, colors: { ...ISO_COLORS.箱庭, ...colors }, kinds });
      let fg = "";
      if (clouds) for (const [x, y, k] of [[90, 90, 1], [500, 130, 0.8], [520, 470, 0.7]]) { const kk = k * K; fg += el("path", { d: D(G.unite(G.circle(X(x), Y(y), 22 * kk), G.circle(X(x) + 24 * kk, Y(y) - 8 * kk, 26 * kk), G.circle(X(x) + 50 * kk, Y(y), 20 * kk), G.rect(X(x), Y(y), 50 * kk, 18 * kk))), fill: "#FFFFFF" }); }
      return { ...moved(r, tx, ty), 地: ground, 人物: move(tx, ty, r.人物), 前: fg };
    }

    if (kind === "舞台") {
      const I = kit.iso(X(300), Y(330), K), p = I.p;
      let ground = kit.rect(a, background ?? "#2E2A4F");
      ground += I.tiles(-260, -260, 0, 520, 520, 8, 8, "#3B3666", "#433D73");
      ground += I.box(-130, -130, 0, 260, 260, 30, { top: "#F1D6E8", left: "#C99BC0", right: "#A9779F" });
      ground += I.box(-90, -90, 30, 180, 180, 30, { top: "#FBE6F1", left: "#E0B4D2", right: "#C18EB3" });
      ground += I.box(130, -40, 0, 50, 80, 15, { top: "#F1D6E8", left: "#C99BC0", right: "#A9779F" });
      const [fx, fy] = p(0, 0, 60), r = clay(fig, { area: a, blobs: false, shadow: false, colors, kinds }), b = G.bounds(sil), [tx, ty] = I.standOn(sil, fx, fy);
      const person = move(tx, ty, (shadow ? I.shadow(sil, b.x + b.w * 0.45, b.y + b.h, { color: "#6E3F66", opacity: 0.35 }) : "") + r.人物);
      const fg = light ? el("path", { d: kit.poly([[X(230), Y(0)], [X(370), Y(0)], [X(420), Y(380)], [X(180), Y(380)]], true), fill: "#FFFFFF", opacity: 0.06 }) : "";
      return { ...moved(r, tx, ty), 地: ground, 人物: person, 前: fg };
    }

    // 街
    if (!(Array.isArray(palette) && palette.length >= 1)) throw new Error("gen.recipe.isometric：palette（建物の色の並び）を1色以上で書いてください");
    const I = kit.iso(X(300), Y(250), 0.9 * K), p = I.p, rand = kit.rng(seedId ?? "街");
    let back = kit.rect(a, background ?? "#FCE9C8"), fg = "";
    const blocks = [];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      if (rand() < 0.15) continue;
      blocks.push({ x: i * 70 - 25, y: j * 70 - 25, w: 50, d: 50, h: 30 + rand() ** 2 * 160, c: palette[Math.floor(rand() * palette.length)] });
    }
    blocks.sort((u, v) => u.x + u.y - (v.x + v.y));
    back += I.face([p(-260, -260, 0), p(260, -260, 0), p(260, 260, 0), p(-260, 260, 0)], "#D9CBB0");
    const windows = (bk) => {
      let w = "";
      const nz = Math.max(1, Math.floor(bk.h / 24));
      for (let c = 0; c < 3; c++) for (let z = 0; z < nz; z++) { const x0 = bk.x + 6 + c * 14, z0 = 8 + z * 24; w += I.face([p(x0, bk.y + bk.d, z0), p(x0 + 8, bk.y + bk.d, z0), p(x0 + 8, bk.y + bk.d, z0 + 12), p(x0, bk.y + bk.d, z0 + 12)], "#FFF6D8", { opacity: 0.85 }); }
      return w;
    };
    for (const bk of blocks) { const svg = I.box(bk.x, bk.y, 0, bk.w, bk.d, bk.h, bk.c) + windows(bk); if (front && bk.x + bk.y > 140) fg += svg; else back += svg; }
    back += el("ellipse", { cx: X(300), cy: Y(470), rx: 120 * K, ry: 40 * K, fill: "#000000", opacity: 0.12 });
    const r = ligne(fig, { area: a, background: null, width: 3 * K, line: "#1F1A2E", colors: { ...ISO_COLORS.街, ...colors }, kinds });
    return { groups: r.groups, silhouette: sil, 地: back, 人物: r.人物, 前: fg };
  };
}
