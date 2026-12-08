// 作風の部品：パンクデザイン（gen.recipe.punk）。コピー機で刷った白黒の粗い網点の人物を、蛍光色の紙と破いた新聞に切り貼り。コピーの汚れ（黒い点・横すじ）とずれた蛍光色の版
// 作り方の元：graphics_workspace/style_cmp_8_rest の 2
// 条件：paper（紙）・ink（黒）・spot（蛍光色の並び [背景の紙, テープ]）・base（種類ごとの網点の地の濃さ 0〜1。1 でベタ）・k（陰の強さ）・pitch（網点の間隔）
//       offset（蛍光色の版のずれ。0 でなし）・dirt（コピーの汚れの点の数）・streaks（横すじの数）・seedId・area・kinds
export const PUNK_BASE = { 肌: 0.12, 髪: 1, 胴: 0.55, 脚: 0.78, 靴: 0, 道具: 1 };
export function makePunk(kit) {
  return (fig, { paper = "#F2F0EA", ink = "#111111", spot = ["#FF2E93", "#FFE600"], base = {}, k = 0.9, pitch, offset, dirt = 260, streaks = 9, seedId = "コピーの汚れ", area, kinds } = {}) => {
    kit.needFigure(fig, "punk");
    const G = kit.geoOf(), S = kit.screen, el = kit.el, a = kit.areaOf(area, "punk"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette, rand = kit.rng(seedId);
    const B = { ...PUNK_BASE, ...base }, pt = pitch ?? 7 * K, out = [kit.rect(a, paper)];
    const torn = (pts) => { const q = []; for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; for (let s = 0; s < 8; s++) q.push([x0 + ((x1 - x0) * s) / 8 + (rand() - 0.5) * 7 * K, y0 + ((y1 - y0) * s) / 8 + (rand() - 0.5) * 7 * K]); } return G.poly(q); };
    // 蛍光色の紙（人物の後ろに斜め）・破いた新聞（細い線）・蛍光色のテープ
    out.push(kit.path(G.rotate(torn([[X(90), Y(110)], [X(520), Y(110)], [X(520), Y(470)], [X(90), Y(470)]]), -8, [X(300), Y(290)]), { fill: spot[0] }));
    const news = torn([[X(20), Y(400)], [X(260), Y(380)], [X(280), Y(590)], [X(10), Y(600)]]);
    out.push(kit.path(news, { fill: "#E4E1D8" }), S.lines(news, { gap: 4 * K, angle: -4, tone: 0.3, color: ink }));
    out.push(kit.path(G.rotate(G.rect(X(330), Y(40), 260 * K, 34 * K), 12, [X(460), Y(57)]), { fill: spot[1] ?? spot[0] }));
    // 人物：ずれた蛍光色の版 → 白 → 粗い網点（地の濃さ＋陰）→ 太い輪郭
    const off = (offset ?? 7) * K, person = [];
    if (off > 0) person.push(kit.path(G.move(sil, off, off * 0.6), { fill: spot[1] ?? spot[0] }));
    person.push(kit.path(sil, { fill: paper }));
    for (const g of L.list) {
      const b = B[L.kind[g]] ?? 0.5;
      if (b >= 1) { person.push(kit.path(L.shapes[g], { fill: ink })); continue; }
      for (const p of L.parts[g]) { const t = fig.tone(p); person.push(S.dots(fig.parts[p], { pitch: pt, angle: 45, tone: (x, y) => Math.min(1, b + t(x, y) * k), color: ink })); }
    }
    person.push(kit.path(sil, { fill: "none", stroke: ink, "stroke-width": 3.5 * K, "stroke-linejoin": "round" }));
    // コピーの汚れ：小さな黒い点・横すじ（人物の上にも乗る＝前）
    let fg = "";
    for (let i = 0; i < dirt; i++) fg += el("circle", { cx: a.x + rand() * a.w, cy: a.y + rand() * a.h, r: (0.4 + rand() * rand() * 2.2) * K, fill: ink });
    for (let i = 0; i < streaks; i++) { const y = a.y + rand() * a.h; fg += el("rect", { x: a.x, y, width: a.w, height: (0.6 + rand() * 1.6) * K, fill: ink, opacity: +(0.12 + rand() * 0.25).toFixed(2) }); }
    return kit.out(out.join(""), person.join(""), L, fig, fg);
  };
}
