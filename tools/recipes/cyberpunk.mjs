// 作風の部品：サイバーパンク（gen.recipe.cyberpunk）。夜の街並み（窓の明かり・縦の看板）＋雨。人物は暗い平塗り＋ネオンの輪郭＋色の版のずれ。地と人物をグリッチアートと同じ切り方（ふぞろいな横の帯・四角い欠け・モザイク・帯ごとの色の版のずれ）で切る。走査線を全体に重ねる
// 作り方の元：graphics_workspace/style_cmp_5_neon の 3、帯のずれは style_cmp_9_slice の 2（2026-11-09 に [[上端, 高さ, 横のずれ], …] の軽い帯から置き換え）
// 条件：background・city（街並み { colors: [奥, 手前], windows: [窓の色…], signs: [看板の色…] }／false）・rain（雨 { color, count }／false）
//       colors（人物の種類ごとの色）・neon（まとまりの輪郭の色）・rim（人物全体の外側の色）・core（芯の色）・width
//       split（色の版のずれ { colors: [左, 右], offset }／false。glitch があるときは帯ごとにずれが変わり、offset の初期は 5、ないときは 7）
//       glitch（帯のずれ { count, blocks, mosaic: { cell }／false, lines, seedId }／false。切り方は recipes/glitch.mjs の cutGlitch。地も切るので、地の絵は 人物 にも入る）
//       scan（走査線 { gap, opacity }／false。前 に入る）・seedId（街並み・雨の種の名前）・area・kinds
import { cutGlitch } from "./glitch.mjs";
import { makePixel } from "./pixel.mjs";
export const CYBER_COLORS = { 肌: "#2A2F5E", 髪: "#FF2E88", 胴: "#1A1C40", 脚: "#24285A", 靴: "#3A3F75", 道具: "#0E0F2A" };
export function makeCyberpunk(kit) {
  const pixel = makePixel(kit);
  return (fig, { background = "#070818", city = {}, rain = {}, colors = {}, neon = "#00F0FF", rim = "#FF2E88", core = "#E8FDFF", width,
    split = {}, glitch = {}, scan = {}, seedId = "街並み", area, kinds } = {}) => {
    kit.needFigure(fig, "cyberpunk");
    if (glitch !== false && !(glitch && typeof glitch === "object" && !Array.isArray(glitch))) throw new Error("gen.recipe.cyberpunk：glitch は { count, blocks, mosaic, lines, seedId } か false で書いてください（[[上端, 高さ, 横のずれ], …] の書き方は 2026-11-09 にやめました）");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "cyberpunk"), { Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const C = kit.colorsFor(L, { ...CYBER_COLORS, ...colors }, "cyberpunk"), rand = kit.rng(seedId), out = [kit.rect(a, background)];
    if (city) {
      const cols = city.colors ?? ["#1A1C44", "#0E0F2A"], wins = city.windows ?? ["#29F4FF", "#FFD23F"], signs = city.signs ?? ["#FF2E88", "#29F4FF"];
      // 奥（低い・窓が多い）→ 手前（高い）の2列
      [[cols[0], 160, 360, 0.25], [cols[1] ?? cols[0], 220, 460, 0.18]].forEach(([col, hMin, hMax, win]) => {
        let x = a.x - 10 * K;
        while (x < a.x + a.w) {
          const w = (40 + rand() * 70) * K, h = (hMin + rand() * (hMax - hMin)) * K * (a.h / Math.min(a.w, a.h)), y = a.y + a.h - h;
          out.push(el("rect", { x, y, width: w, height: h, fill: col }));
          for (let wy = y + 10 * K; wy < a.y + a.h - 8 * K; wy += 11 * K) for (let wx = x + 6 * K; wx < x + w - 6 * K; wx += 9 * K) if (rand() < win) out.push(el("rect", { x: wx, y: wy, width: 4 * K, height: 5 * K, fill: rand() < 0.7 ? wins[0] : wins[1] ?? wins[0], opacity: +(0.55 + rand() * 0.4).toFixed(2) }));
          if (rand() < 0.35) out.push(el("rect", { x: x + w * 0.3, y: y + 20 * K, width: 10 * K, height: (60 + rand() * 60) * K, fill: signs[rand() < 0.5 ? 0 : 1] ?? signs[0], opacity: 0.85 }));
          x += w + 4 * K;
        }
      });
    }
    if (rain) {
      let s = ""; const n = rain.count ?? Math.round((160 * a.w * a.h) / 360000);
      for (let i = 0; i < n; i++) { const x = a.x + rand() * (a.w + 100 * K), y = a.y + rand() * a.h; s += el("line", { x1: x, y1: y, x2: x - 8 * K, y2: y + 26 * K }); }
      out.push(el("g", { stroke: rain.color ?? "#9FE8FF", "stroke-width": K, "stroke-opacity": 0.25 }, s));
    }
    // 人物：暗い平塗り＋ネオンの輪郭。glitch がなければ色の版のずれ（左・右に少しずらした人物全体）を後ろに置く
    const w = width ?? 1.6 * K, sc = split ? split.colors ?? ["#00F0FF", "#FF003C"] : null;
    const body = kit.neonFigure(sil, L, C, { rim, neon, core, width: w });
    let person, front = "";
    if (glitch) {
      // 地と人物をまとめて帯・欠けで切る（色の版は帯ごとにずれが変わる）
      const mz = glitch.mosaic === false ? null : pixel(fig, { area: a, cell: glitch.mosaic?.cell ?? 10 * K, sky: false, stars: 0, sun: false, ground: false, outline: neon, colors: C, kinds }).人物;
      const g = cutGlitch(kit, a, { under: background, ground: out.join(""), person: body, sil, plates: sc, offset: split?.offset ?? 5, mosaic: mz,
        count: glitch.count ?? 14, blocks: glitch.blocks ?? 7, lines: glitch.lines === undefined ? neon : glitch.lines, seedId: glitch.seedId ?? "帯のずれ" }, "cyberpunk");
      person = g.人物; front = g.前;
    } else {
      const off = (split && split.offset != null ? split.offset : 7) * K;
      person = (sc ? kit.splitPlates(sil, sc, off, 0.75) : "") + body;
    }
    let fg = "";
    if (scan) {
      const gap = (scan.gap ?? 4) * K; let s = "";
      for (let y = a.y; y < a.y + a.h; y += gap) s += el("rect", { x: a.x, y, width: a.w, height: gap * 0.35 });
      fg = el("g", { fill: "#000000", opacity: scan.opacity ?? 0.22 }, s);
    }
    return kit.out(out.join(""), person, L, fig, front + fg);
  };
}
