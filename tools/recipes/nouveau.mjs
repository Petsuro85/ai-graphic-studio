// 作風の部品：アール・ヌーヴォー（gen.recipe.nouveau）。影の側が太い輪郭（筆の線）＋落ち着いた平塗り＋後光の円＋植物の曲線＋額縁
// 作り方の元：graphics_workspace/style_cmp_4_nouveau（ユーゲント・シュティールは条件の組 jugendstil）
// 条件：colors（種類ごとの色）・line（輪郭の色）・width（細い輪郭の太さ）・swell（影の側の太り。light の反対へずらした形 − 元の形を輪郭の色で塗る）・light（光の向き）
//       background・frame（"arch" 上が丸い額縁／"square" 四角＋市松の縁／false）・frameFill（額縁の外の色）
//       halo（後光 { color, ring }／false）・stems（"whiplash" むち打つ茎・葉・花／"straight" 左右対称の直線の茎と丸い葉／false）・plant（茎・葉の色）・accent（花・飾りの色）
//       hairLines（髪の縁から内側へ入る線の深さの並び。例 [6, 12]。false でなし）・area・kinds
// 額縁は 前 に入る（人物の上に重ねる）
export const NOUVEAU_COLORS = { 肌: "#F2D6B8", 髪: "#B5532F", 胴: "#7E8F5A", 脚: "#C9A15B", 靴: "#EFE3C8", 道具: "#3B2A1E" };
export function makeNouveau(kit) {
  return (fig, { colors = {}, line = "#3B2A1E", width, swell, light = [-0.6, -0.8], background = "#EFE3C8", frame = "arch", frameFill = "#C9A15B",
    halo = {}, stems = "whiplash", plant = "#6F7F4A", accent = "#C7745A", hairLines = [6, 12], area, kinds } = {}) => {
    kit.needFigure(fig, "nouveau");
    kit.oneOf(frame, ["arch", "square", false], "nouveau", "frame");
    kit.oneOf(stems, ["whiplash", "straight", false], "nouveau", "stems");
    if (hairLines !== false && !(Array.isArray(hairLines) && hairLines.every((v) => typeof v === "number" && v > 0))) throw new Error("gen.recipe.nouveau：hairLines は内側へ入る深さ（正の数）の並びか false で書いてください（例：[6, 12]）");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "nouveau"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette, sb = G.bounds(sil);
    const C = kit.colorsFor(L, { ...NOUVEAU_COLORS, ...colors }, "nouveau"), w = width ?? 2 * K, sw = swell ?? 4.5 * K;
    const ground = [kit.rect(a, background)], fg = [];
    // 後光：人物の上半分の後ろに大きな円（同心の細い線と小さな円の輪）
    if (halo) {
      const cx = sb.x + sb.w * 0.52, cy = sb.y + sb.h * 0.4, r = 216 * K, ring = halo.ring ?? "#F4EAD2";
      ground.push(el("circle", { cx, cy, r, fill: halo.color ?? "#E3C98F" }), el("circle", { cx, cy, r: r - 10 * K, fill: "none", stroke: line, "stroke-width": 1.5 * K }), el("circle", { cx, cy, r: r - 34 * K, fill: "none", stroke: line, "stroke-width": K }));
      for (let i = 0; i < 36; i++) { const t = (i / 36) * Math.PI * 2; ground.push(el("circle", { cx: cx + Math.cos(t) * (r - 22 * K), cy: cy + Math.sin(t) * (r - 22 * K), r: 4.5 * K, fill: ring, stroke: line, "stroke-width": K })); }
    }
    const pt = (p) => [X(p[0]), Y(p[1])];
    if (stems === "whiplash") {
      const stem = (pts, size) => el("path", { d: kit.brush(pts.map(pt), { size: size * K, taper: [10 * K, 60 * K], thinning: 0.5 }), fill: plant });
      const leaf = (x, y, deg, s) => { const [px, py] = pt([x, y]), q = s * K; return kit.path(G.rotate(G.smooth([[px, py], [px + q * 0.5, py - q * 0.22], [px + q, py], [px + q * 0.5, py + q * 0.22]]), deg, [px, py]), { fill: plant, stroke: line, "stroke-width": 1.2 * K }); };
      const flower = (x, y, r0) => { const [px, py] = pt([x, y]), r = r0 * K; let s = ""; for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2 - Math.PI / 2; s += el("circle", { cx: px + Math.cos(t) * r, cy: py + Math.sin(t) * r, r: r * 0.75, fill: accent, stroke: line, "stroke-width": 1.2 * K }); } return s + el("circle", { cx: px, cy: py, r: r * 0.55, fill: halo ? halo.ring ?? "#F4EAD2" : background, stroke: line, "stroke-width": 1.2 * K }); };
      ground.push(stem([[60, 600], [40, 470], [95, 380], [55, 280], [80, 170], [150, 120]], 13), stem([[90, 600], [120, 500], [70, 430], [110, 330]], 8),
        stem([[540, 600], [565, 470], [505, 380], [550, 270], [520, 170], [450, 120]], 13), stem([[510, 600], [480, 500], [530, 430], [490, 330]], 8));
      ground.push(leaf(52, 445, -150, 46), leaf(88, 330, -20, 40), leaf(63, 230, -160, 38), leaf(548, 445, -30, 46), leaf(512, 330, 200, 40), leaf(537, 230, -20, 38));
      ground.push(flower(150, 120, 11), flower(450, 120, 11), flower(110, 330, 8), flower(490, 330, 8));
    } else if (stems === "straight") {
      for (const x of [62, 538]) {
        ground.push(el("rect", { x: X(x) - 3 * K, y: Y(150), width: 6 * K, height: 420 * K, fill: plant }));
        for (let i = 0; i < 4; i++) ground.push(el("circle", { cx: X(x), cy: Y(170 + i * 46), r: 16 * K, fill: i % 2 ? accent : plant, stroke: line, "stroke-width": 1.5 * K }));
      }
    }
    if (frame === "arch") {
      // アーチの上は半円。横長の範囲では半円が下に抜けるので、高さの半分までの半楕円にする（縦長・正方形は今までどおりの半円）
      const m = 18 * K, rx = (a.w - m * 2) / 2, r = Math.min(rx, (a.h - m * 2) / 2);
      const inner = G.unite(G.rect(a.x + m, a.y + m + r, a.w - m * 2, Math.max(1, a.h - m * 2 - r)), G.ellipse(a.x + a.w / 2, a.y + m + r, rx, r));
      fg.push(kit.path(G.subtract(G.rect(a.x - 5, a.y - 5, a.w + 10, a.h + 10), inner), { fill: frameFill }), kit.path(inner, { fill: "none", stroke: line, "stroke-width": 6 * K }));
      fg.push(kit.path(G.scale(inner, (a.w - m * 2 - 22 * K) / (a.w - m * 2), (a.h - m * 2 - 22 * K) / (a.h - m * 2), [a.x + a.w / 2, a.y + a.h / 2]), { fill: "none", stroke: line, "stroke-width": 1.5 * K }));
    } else if (frame === "square") {
      const b = 34 * K, nx = Math.round(a.w / (17 * K)), ny = Math.round(a.h / (17 * K)), cw = a.w / nx, ch = a.h / ny;
      fg.push(kit.path(G.subtract(G.rect(a.x, a.y, a.w, a.h), G.rect(a.x + b, a.y + b, a.w - b * 2, a.h - b * 2)), { fill: frameFill }));
      // 市松の縁：外周の升目を1つおきに差し色で
      for (let i = 0; i < nx; i++) for (const j of [0, ny - 1]) if ((i + j) % 2 === 0) fg.push(el("rect", { x: a.x + i * cw, y: a.y + j * ch, width: cw, height: ch, fill: accent }));
      for (let j = 1; j < ny - 1; j++) for (const i of [0, nx - 1]) if ((i + j) % 2 === 0) fg.push(el("rect", { x: a.x + i * cw, y: a.y + j * ch, width: cw, height: ch, fill: accent }));
      fg.push(el("rect", { x: a.x + b, y: a.y + b, width: a.w - b * 2, height: a.h - b * 2, fill: "none", stroke: line, "stroke-width": 4 * K }));
      fg.push(el("rect", { x: a.x + b + 9 * K, y: a.y + b + 9 * K, width: a.w - b * 2 - 18 * K, height: a.h - b * 2 - 18 * K, fill: "none", stroke: line, "stroke-width": 1.5 * K }));
    }
    // 人物：平塗り → 髪の流れ → 影の側の太り → 細い輪郭
    const person = [kit.fills(L, C)];
    const hair = L.list.filter((g) => L.kind[g] === "髪").map((g) => L.shapes[g]);
    if (hairLines && hair.length) {
      // 髪の縁から内側へ一定の深さの線（縁までの距離の等高線）。細い毛先の束では線が消え、太い所だけに入る。等高線は階段になるので曲線で当てはめる
      const F = kit.fieldOf();
      for (const h of hair) {
        const hb = G.bounds(h), m = 4 * K, box = { x: hb.x - m, y: hb.y - m, w: hb.w + m * 2, h: hb.h + m * 2 }, step = Math.max(0.5, K);
        const dist = F.distance((x, y) => G.contains(h, [x, y]), { box, step });
        for (const s of F.levels(dist, hairLines.map((v) => -v * K), { box, step, minArea: 30 * K * K })) if (s) person.push(kit.path(G.simplify(s, 2.5 * K), { fill: "none", stroke: line, "stroke-width": 1.2 * K, "stroke-linejoin": "round", opacity: 0.85 }));
      }
    }
    const n = Math.hypot(light[0], light[1]) || 1, dx = (-light[0] / n) * sw, dy = (-light[1] / n) * sw;
    if (sw > 0) for (const g of L.list) { const s = G.subtract(G.move(L.shapes[g], dx, dy), L.shapes[g]); if (s && !G.isEmpty(s)) person.push(kit.path(s, { fill: line })); }
    person.push(kit.outline(L, line, w));
    return kit.out(ground.join(""), person.join(""), L, fig, fg.join(""));
  };
}
