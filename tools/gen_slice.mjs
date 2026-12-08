// 生成スクリプトの部品：絵を切ってずらす（gen.slice）。tools/gen.mjs が gen に入れる。作風の部品（tools/recipes/）では kit.slice
//
// gen.slice(絵, 窓の並び, { rest, area, id }) → SVG の文字
//   絵      …SVG の文字（地＋人物など、切りたいものをまとめて渡す）
//   窓      …[{ clip: 形, dx, dy, deg, c: [x, y], move, svg, extra }]
//     clip  …切り抜く形（gen.geo の形）
//     dx・dy・deg・c …ずらす量・回す角度（c が回す中心。deg を使うときは必須）
//     move  …"中身"（初期）：窓は動かさず、中の絵だけずらす（グリッチの帯）／"面"：窓ごと動かす（切り紙を動かす）
//     svg   …この窓だけ別の絵を入れる（1色の版・モザイクなど。初期は 絵）
//     extra …窓の中で絵の上に重ねるもの（面の陰・縁の線など。move に合わせて一緒に動く）
//   rest    …どの窓にも入らない所を元の位置で描く（初期 true）
//   area    …作品の範囲（初期は紙面全体）。rest はこの3倍の範囲まで描く（ずらしても端が切れない）
//   id      …切り抜きの id の頭（初期は中身から作る。作り直しても同じ・ほかの要素と重ならない）
// 作り方の元：graphics_workspace/style_cmp_9_slice（グリッチアート・サイバーパンク）
// 切り抜き（clipPath）と移動（transform）だけで書く。filter・mix-blend は使わない（PDF でも同じに出る）
import { hash } from "./gen.mjs";

export function makeSlice(geoOf, el, pageArea) {
  return (svg, pieces, { rest = true, area, id } = {}) => {
    if (typeof svg !== "string") throw new Error("gen.slice：切る絵（SVG の文字）を渡してください");
    if (!Array.isArray(pieces)) throw new Error("gen.slice：窓は [{ clip: 形, dx, dy, … }, …] の並びで書いてください");
    const G = geoOf(), a = area ?? pageArea(), r2 = (v) => +(+v).toFixed(2);
    pieces.forEach((p, i) => {
      if (!p || !p.clip) throw new Error(`gen.slice：${i + 1} 番目の窓に clip（切り抜く形）がありません`);
      if (p.move !== undefined && p.move !== "中身" && p.move !== "面") throw new Error(`gen.slice：move は "中身"・"面" のどちらかで書いてください（いまは ${JSON.stringify(p.move)}）`);
      if (p.deg && !(Array.isArray(p.c) && p.c.length === 2)) throw new Error(`gen.slice：${i + 1} 番目の窓は deg（回す角度）を使うので、c（回す中心 [x, y]）も書いてください`);
    });
    const ds = pieces.map((p) => G.d(p.clip));
    const pre = id ?? `sl_${hash(svg.length + "|" + hash(svg) + "|" + ds.join("|") + JSON.stringify(pieces.map((p) => [p.dx, p.dy, p.deg, p.move])) + JSON.stringify(a)).toString(36)}`;
    // 切る絵は定義（defs）に1回だけ置き、残りの所と各窓からは use で呼ぶ（窓ごとに絵を丸ごと写すと SVG が数 MB になる。graphics_review_2026-11-10.md の B15）
    const src = `${pre}_絵`, pic = el("use", { href: `#${src}` });
    let defs = el("g", { id: src }, svg), out = "";
    // 窓だけの絵（p.svg。モザイク・1色の版など）も、同じ中身は1回だけ定義して use で呼ぶ
    const own = new Map(), useOf = (inner) => { if (!own.has(inner)) { const oid = `${pre}_絵${own.size + 1}`; own.set(inner, oid); defs += el("g", { id: oid }, inner); } return el("use", { href: `#${own.get(inner)}` }); };
    if (rest) {
      const big = G.rect(a.x - a.w, a.y - a.h, a.w * 3, a.h * 3), outside = pieces.length ? G.subtract(big, G.unite(...pieces.map((p) => p.clip))) : big;
      defs += el("clipPath", { id: `${pre}_外` }, el("path", { d: G.d(outside) }));
      out += el("g", { "clip-path": `url(#${pre}_外)` }, pic);
    }
    pieces.forEach((p, i) => {
      const cid = `${pre}_${i}`, tf = `translate(${r2(p.dx ?? 0)},${r2(p.dy ?? 0)})` + (p.deg ? ` rotate(${r2(p.deg)},${r2(p.c[0])},${r2(p.c[1])})` : "");
      defs += el("clipPath", { id: cid }, el("path", { d: ds[i] }));
      const inner = p.svg != null ? useOf(p.svg) : pic;
      out += p.move === "面"
        ? el("g", { transform: tf }, el("g", { "clip-path": `url(#${cid})` }, inner) + (p.extra ?? ""))
        : el("g", { "clip-path": `url(#${cid})` }, el("g", { transform: tf }, inner) + (p.extra ?? ""));
    });
    return el("defs", {}, defs) + out;
  };
}
