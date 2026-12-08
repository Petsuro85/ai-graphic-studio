// 作風の部品：リゾグラフ（gen.recipe.riso）。tools/gen.mjs が gen.recipe に入れる
//
// gen.figure で下絵から取り出した人物を、色の版（2〜4色）ごとの中身にする。版は乗算で重ねる前提（gen.screen.plate）
// 作品ごとに決めるのは「版の色」と「どのまとまりを、どの版で、どう刷るか」だけ。背景・飾り・文字は作品のスクリプトで足す
// 作り方の元：graphics_workspace/draft_verify_8_riso_kick（2026-11-09 利用者が「いい感じ」と判定）
//
// 使い方：
//   const fig = gen.figure("assets/draft/kick.png", box);
//   const riso = gen.recipe.riso(fig, {
//     inks: { 青: "#2F5BB0", 黄: "#FFE433", 桃: "#FF4FA8", 赤: "#EE3B2E" },
//     paint: {
//       肌: { parts: ["頭", "上腕A", …], layers: [{ ink: "桃", kind: "dots", tone: 0.14, pitch: 8, angle: 45 }, { ink: "桃", kind: "grain", density: 1.2 }] },
//       脚: { parts: ["太ももA", …], layers: [{ ink: "黄", kind: "fill" }, { ink: "赤", kind: "grain", density: 1.3 }] },
//     },
//   });
//   riso.inks.桃 → 桃の版に入れる中身（SVG の文字）。riso.groups.肌 → 肌のまとまりの形。riso.silhouette → 人物全体の形
//
// 刷り方（layers の kind）：
//   fill  …ベタ。版を指定しないまとまり（紙の色のまま）は layers に fill を書かない
//   grain …粒（gen.screen.grain）。tone を書かなければ縁の陰（fig.tone）× density。部位ごとに刷るので関節で途切れない
//   dots  …網点（gen.screen.dots）。tone は数（一様な淡い網）か、書かなければ縁の陰 × density
//   lines …線の網（gen.screen.lines）。tone の扱いは dots と同じ
//   ほかの項目（pitch・angle・gap・rMin・rMax など）はそのまま gen.screen に渡す
const KINDS = new Set(["fill", "grain", "dots", "lines"]);

export function makeRiso(kit) {
  const { geoOf, screen, el } = kit;
  return (fig, { inks, paint } = {}) => {
    const G = geoOf();
    kit.needFigure(fig, "riso");
    if (!inks || !Object.keys(inks).length) throw new Error("gen.recipe.riso：版の色 inks（{ 版の名前: \"#rrggbb\" }）を書いてください");
    if (Object.keys(inks).length > 4) throw new Error(`gen.recipe.riso：版は4色までです（いまは ${Object.keys(inks).length} 色）`);
    if (!paint || !Object.keys(paint).length) throw new Error("gen.recipe.riso：刷り方 paint（{ まとまり: { parts, layers } }）を書いてください");
    for (const [g, p] of Object.entries(paint)) {
      for (const l of p.layers || []) {
        if (!(l.ink in inks)) throw new Error(`gen.recipe.riso：「${g}」の版「${l.ink}」が inks にありません（あるのは ${Object.keys(inks).join("・")}）`);
        if (!KINDS.has(l.kind)) throw new Error(`gen.recipe.riso：「${g}」の刷り方「${l.kind}」は使えません（fill・grain・dots・lines）`);
      }
    }
    const groups = fig.groups(Object.fromEntries(Object.entries(paint).map(([g, p]) => [g, p.parts])));
    const out = Object.fromEntries(Object.keys(inks).map((k) => [k, []]));
    for (const [g, p] of Object.entries(paint)) {
      const shape = groups[g];
      if (!shape) continue;
      for (const l of p.layers || []) {
        const { ink, kind, tone, density = 1, ...rest } = l, color = inks[ink];
        if (kind === "fill") { out[ink].push(el("path", { d: G.d(shape), fill: color })); continue; }
        // 一様な濃さはまとまりの形に1回で。縁の陰は部位ごとに（部位ごとの場で測った濃さを使う）
        if (typeof tone === "number" || typeof tone === "function") { out[ink].push(screen[kind](shape, { ...rest, tone, color })); continue; }
        for (const k of p.parts) {
          const t = fig.tone(k);
          const opts = { ...rest, tone: (x, y) => t(x, y) * density, color };
          if (kind === "grain") opts.seedId ??= `粒:${k}`;
          out[ink].push(screen[kind](fig.parts[k], opts));
        }
      }
    }
    return { inks: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join("")])), groups, get silhouette() { return fig.silhouette; } };
  };
}
