// 作風の部品：グリッチアート（gen.recipe.glitch）。暗い地に太陽と遠近の線＋明るい平塗りの人物（ligne）を、ふぞろいな横の帯・四角い欠けで切ってずらす
//   帯ごとに色の版（人物の形を2色で左右に）のずれを変える・1色の版だけの帯（版の抜け）・モザイク（pixel）の帯と欠け・細い横線（前）
// 作り方の元：graphics_workspace/style_cmp_9_slice の 1
// 地もずれるので、地の絵（太陽・線・作品の飾り decor）は 人物 の中に入る。地 は下敷きの色だけ（作品の飾りを地と一緒に切るときは decor に渡す）
// 条件：background（下敷きの色）・sun（{ x, y, r, color }。600px 四方での値／false）・grid（遠近の線 { top, color }／false）・decor（地と一緒に切る作品の飾り。SVG の文字）
//       colors（種類ごとの色）・line（輪郭の色）・width・area・kinds
//       plates（色の版 [左, 右]／false）・offset（色の版のずれの基本。帯の中ではさらに 0〜18 足す）・count（横の帯の数の上限）・blocks（四角い欠けの数）
//       mosaic（モザイク { cell }／false）・lines（細い横線の色／false。前 に入る）・seedId（帯・欠けの種の名前）
// 切り方（cutGlitch）はサイバーパンク（cyberpunk の glitch）でも使う
import { makeLigne } from "./ligne.mjs";
import { makePixel } from "./pixel.mjs";
export const GLITCH_COLORS = { 肌: "#FFD2B0", 髪: "#2A1F3D", 胴: "#FFE14D", 脚: "#3D7BFF", 靴: "#FFFFFF", 道具: "#1D1D1B" };

// 帯・欠けで切る。ground（地の絵）・person（人物）・sil（人物全体の形）・plates（色の版の2色か null）・mosaic（モザイクの人物の SVG か null）
// 返す値：{ 人物: 切った絵, 前: 細い横線 }
export function cutGlitch(kit, a, { under, ground, person, sil, plates, offset, mosaic, count, blocks, lines, seedId }, name) {
  const G = kit.geoOf(), el = kit.el, { Y, K } = kit.scaler(a), rand = kit.rng(seedId), r2 = (v) => +v.toFixed(2);
  if (!(Number.isInteger(count) && count >= 0 && count <= 60)) throw new Error(`gen.recipe.${name}：帯の数 count は 0〜60 の整数で書いてください`);
  if (!(Number.isInteger(blocks) && blocks >= 0 && blocks <= 40)) throw new Error(`gen.recipe.${name}：四角い欠けの数 blocks は 0〜40 の整数で書いてください`);
  if (plates && !(Array.isArray(plates) && plates.length === 2)) throw new Error(`gen.recipe.${name}：色の版 plates は [左の色, 右の色] か false で書いてください`);
  // 下敷きは作品の範囲の3倍（ずらした帯の端に紙の色が出ないように）
  const base = el("rect", { x: a.x - a.w, y: a.y - a.h, width: a.w * 3, height: a.h * 3, fill: under }) + ground;
  const platesAt = (o) => (plates ? kit.splitPlates(sil, plates, o, 0.85) : "");
  const pic = (o) => base + platesAt(o) + person;
  const wide = (y, h) => G.rect(a.x - a.w, y, a.w * 3, h);
  // 横の帯：高さ 2〜40、ずれ 6〜70（600px 四方での値）。上から間を空けて並べる
  const pieces = [];
  let y = 40 + rand() * 30;
  while (y < 580 && pieces.length < count) {
    const h = rand() < 0.35 ? 2 + rand() * 5 : 8 + rand() * 32, dx = (rand() < 0.5 ? -1 : 1) * (6 + rand() ** 2 * 64);
    const kind = rand();
    if (kind < 0.18 && plates) {
      // 版の抜け：1色の版だけの帯
      const c = plates[rand() < 0.5 ? 0 : 1];
      pieces.push({ clip: wide(Y(y), h * K), dx: dx * K, svg: base + el("path", { d: G.d(sil), fill: c }) });
    } else if (kind < 0.3 && mosaic) {
      pieces.push({ clip: wide(Y(y), h * K), dx: dx * 0.3 * K, svg: base + mosaic });
    } else {
      pieces.push({ clip: wide(Y(y), h * K), dx: dx * K, svg: pic((offset + rand() * 18) * K) });
    }
    y += h + 4 + rand() * 34;
  }
  // 四角い欠け：人物のまわりの小さな四角を縦横にずらす（はじめの2つはモザイク）。帯と重なるものは置かない
  const b = G.bounds(sil);
  for (let i = 0; i < blocks; i++) {
    const w = (14 + rand() * 60) * K, h = (8 + rand() * 30) * K, x = b.x + rand() * (b.w - w), yy = b.y + rand() * (b.h - h);
    const clip = G.rect(x, yy, w, h);
    if (pieces.some((p) => !G.isEmpty(G.intersect(p.clip, clip)))) continue;
    pieces.push(i < 2 && mosaic ? { clip, svg: base + mosaic } : { clip, dx: (rand() - 0.5) * 50 * K, dy: (rand() - 0.5) * 16 * K, svg: pic(offset * K) });
  }
  let fg = "";
  if (lines) for (let i = 0; i < 5; i++) { const ly = 60 + rand() * 480; fg += el("rect", { x: a.x, y: r2(Y(ly)), width: a.w, height: (rand() < 0.5 ? 1 : 2) * K, fill: lines, opacity: 0.55 }); }
  return { 人物: kit.slice(pic(offset * K), pieces, { area: a }), 前: fg };
}

export function makeGlitch(kit) {
  const ligne = makeLigne(kit), pixel = makePixel(kit);
  return (fig, { background = "#14121F", sun = {}, grid = {}, decor = "", colors = {}, line = "#0B0A12", width, area, kinds,
    plates = ["#FF1F4B", "#00E5FF"], offset = 6, count = 16, blocks = 9, mosaic = {}, lines = "#FFFFFF", seedId = "グリッチ" } = {}) => {
    kit.needFigure(fig, "glitch");
    const el = kit.el, a = kit.areaOf(area, "glitch"), { X, Y, K } = kit.scaler(a), C = { ...GLITCH_COLORS, ...colors };
    const body = ligne(fig, { area: a, background: null, line, width, colors: C, kinds });
    // 地：下敷き＋太陽＋遠近の線（地平線の下の横線は下ほど間が広い・放射の線）
    let ground = el("rect", { x: a.x, y: a.y, width: a.w, height: a.h, fill: background });
    if (sun) ground += el("circle", { cx: X(sun.x ?? 300), cy: Y(sun.y ?? 250), r: (sun.r ?? 190) * K, fill: sun.color ?? "#FF3D7F" });
    if (grid) {
      const top = grid.top ?? 470, gc = grid.color ?? "#5CF2FF";
      for (let i = 0; i < 9; i++) ground += el("rect", { x: a.x, y: Y(top + i * i * 2.2), width: a.w, height: 1.5 * K, fill: gc, opacity: 0.6 });
      for (let i = -6; i <= 6; i++) ground += el("line", { x1: X(300 + i * 18), y1: Y(top), x2: X(300 + i * 110), y2: Y(600), stroke: gc, "stroke-width": 1.5 * K, opacity: 0.6 });
    }
    ground += decor;
    const mz = mosaic ? pixel(fig, { area: a, cell: mosaic.cell ?? 12 * K, sky: false, stars: 0, sun: false, ground: false, colors: C, kinds }).人物 : null;
    const g = cutGlitch(kit, a, { under: background, ground, person: body.人物, sil: fig.silhouette, plates: plates || null, offset, mosaic: mz, count, blocks, lines, seedId }, "glitch");
    return kit.out(kit.rect(a, background), g.人物, kit.limbs(fig, kinds), fig, g.前);
  };
}
