// 生成スクリプトの部品：下絵から人物を取り出す（gen.figure）。tools/gen.mjs が gen に入れる
//
// 下絵＝関節で区切った塗り分け図（部位ごとに決まった色のベタ・白い背景。docs/art_create.md の「下絵から人物を描く」）
// 形（部位・同じ色で塗るまとまり・人物全体）、関節の点、末端（頭頂・指先・つま先）、部位ごとの陰の濃さを返す
// 作風（gen.recipe）はここで取り出した人物を描く。形の取り方は作風に関係なく共通
//
// - まとまり（group）と人物全体は、部位の形を足し算せず、下絵から1つの形として取り直す（境目が重なる形どうしの計算を避ける。隙間も出ない）
// - 陰の濃さは部位ごとに縁までの距離（gen.field.distance）と光の向き（gen.field.light）から取る。関節のまわりではつながった部位も内側として測る
//   （部位ごとに測ると関節の境目も縁になり、膝・肘に濃い帯が出る。graphics_workspace の draft_verify_6_grain）

// 色の割り当て表（graphics_improvement_plan.md）。A・B はどちらが右かを問わない。髪・道具はなくてもよい
export const FIGURE_COLORS = {
  頭: "#FFE100", 胴: "#2E7D32",
  上腕A: "#E53935", 前腕A: "#FF9800", 手A: "#1A237E",
  上腕B: "#1E40FF", 前腕B: "#00C8FF", 手B: "#D500F9",
  太ももA: "#8E24AA", すねA: "#FF66CC", 足A: "#9E9E9E",
  太ももB: "#6D4C41", すねB: "#A0E000", 足B: "#AD1457",
  髪: "#3E2723", 道具: "#000000",
};
const OPTIONAL = new Set(["髪", "道具"]);
// 関節：名前 → [部位, 部位]（境目の中心が関節の点）
export const FIGURE_JOINTS = {
  首: ["頭", "胴"], 生え際: ["髪", "頭"],
  肩A: ["胴", "上腕A"], 肘A: ["上腕A", "前腕A"], 手首A: ["前腕A", "手A"],
  肩B: ["胴", "上腕B"], 肘B: ["上腕B", "前腕B"], 手首B: ["前腕B", "手B"],
  股A: ["胴", "太ももA"], 膝A: ["太ももA", "すねA"], 足首A: ["すねA", "足A"],
  股B: ["胴", "太ももB"], 膝B: ["太ももB", "すねB"], 足首B: ["すねB", "足B"],
};
// 末端：名前 → [部位, 関節]（部位の縁で、関節からいちばん遠い点）
const TIPS = { 頭頂: ["頭", "首"], 指先A: ["手A", "手首A"], 指先B: ["手B", "手首B"], つま先A: ["足A", "足首A"], つま先B: ["足B", "足首B"] };

// 点 p が、点の並び b のどれかから d 以内にあるかを調べる関数を返す（格子に分けて近い所だけ比べる）
const nearAny = (b, d) => {
  const cell = (p) => `${Math.floor(p[0] / d)},${Math.floor(p[1] / d)}`, grid = new Map();
  for (const q of b) { const k = cell(q); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q); }
  return (p) => { const cx = Math.floor(p[0] / d), cy = Math.floor(p[1] / d);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(`${cx + i},${cy + j}`) || []) if (Math.abs(q[0] - p[0]) < d && Math.abs(q[1] - p[1]) < d) return true;
    return false; };
};
// 関節でつながる部位（FIGURE_JOINTS から）
const NEIGHBORS = {};
for (const [a, b] of Object.values(FIGURE_JOINTS)) { (NEIGHBORS[a] ??= new Set()).add(b); (NEIGHBORS[b] ??= new Set()).add(a); }

// 下絵の崩れを確かめる（graphics_review_2026-11-10.md の B6。崩れた下絵は部位の形がおかしくなっても、取れてしまうことがある）
//   エラー：背景が白（か透明）でない／人物の縁が髪・道具の暗い色で囲まれている（輪郭線・部位の境目の線）
//   注意  ：部位に、関節でつながる部位から離れた大きな塊がある（床の影・別の物を同じ色で塗った）／関節が取れない（A・B の入れ替わり・重なり）
function checkBackground({ src, ph, fn }) {
  // 背景：置いた範囲の縁の少し内側を一周読み、白（各色 225 以上）でも透明でもない所の割合
  const b = ph.box, inset = Math.min(b.w, b.h) * 0.01, n = 60;
  let bad = 0, all = 0;
  for (let i = 0; i < n; i++) for (const [x, y] of [[b.x + inset + ((b.w - 2 * inset) * i) / n, b.y + inset], [b.x + inset + ((b.w - 2 * inset) * i) / n, b.y + b.h - inset], [b.x + inset, b.y + inset + ((b.h - 2 * inset) * i) / n], [b.x + b.w - inset, b.y + inset + ((b.h - 2 * inset) * i) / n]]) {
    const c = ph.colorAt(x, y); all++;
    if (c && [1, 3, 5].some((k) => parseInt(c.slice(k, k + 2), 16) < 225)) bad++;
  }
  if (bad / all > 0.1) throw new Error(`${fn}：下絵 ${src} の背景が白ではありません（縁の ${Math.round((bad / all) * 100)}% が白以外）。背景が純白 #FFFFFF の下絵を作り直してください（灰色・色の付いた背景は、背景が部位の色に読まれて形が崩れます）`);
}
function checkDraft({ src, ph, G, parts, names, edgeOf, outline, joints, touch, warn, silhouette }) {
  // 1. 背景（gen.motif と共通）
  checkBackground({ src, ph, fn: "gen.figure" });
  // 2. 輪郭線：人物全体の縁のうち、髪・道具（暗い色）の部位に接している割合。ふつうは髪の分だけ（数％〜3割）
  const dark = ["髪", "道具"].filter((k) => parts[k]).flatMap((k) => edgeOf(k));
  if (dark.length) {
    const sil = outline(silhouette()), hit = nearAny(dark, touch);
    const share = sil.filter((p) => hit(p)).length / (sil.length || 1);
    if (share > 0.45) throw new Error(`gen.figure：下絵 ${src} の人物の縁の ${Math.round(share * 100)}% が、髪・道具の暗い色で囲まれています。輪郭線や部位の境目の線が描かれていないか、下絵を見てください（輪郭線なしで作り直す）`);
  }
  // 3. 離れた塊：部位の大きな塊（人物全体の 1% 以上）が、関節でつながる部位のどれにも接していない（道具・髪は除く）
  const total = names.reduce((s, k) => s + Math.abs(G.area(parts[k])), 0);
  for (const k of names) {
    if (k === "道具" || k === "髪" || !NEIGHBORS[k]) continue;
    const pieces = G.parts(parts[k]);
    if (pieces.length < 2) continue;
    const near = [...NEIGHBORS[k]].filter((m) => parts[m]).flatMap((m) => edgeOf(m)), hit = nearAny(near, touch);
    for (const piece of pieces) {
      if (Math.abs(G.area(piece)) < total * 0.01) continue;
      if (!outline(piece).some((p) => hit(p))) { warn(`gen.figure：下絵 ${src} の「${k}」に、つながる部位（${[...NEIGHBORS[k]].join("・")}）から離れた塊があります。床の影や別の物が同じ色で塗られていないか、下絵を見てください`); break; }
    }
  }
  // 4. 取れない関節：どちらの部位もあるのに境目が見つからない
  const lost = Object.entries(FIGURE_JOINTS).filter(([nm, [a, c]]) => parts[a] && parts[c] && !joints[nm]).map(([nm, [a, c]]) => `${nm}（${a}・${c}）`);
  if (lost.length) warn(`gen.figure：下絵 ${src} の関節 ${lost.join("、")} が取れません。2つの部位が接していません。A と B の色が入れ替わっていないか、部位が重なって隠れていないかを下絵で確かめてください（陰・末端の位置がずれます）`);
}

// 塗り分け図から形を取り出す芯（gen.figure・gen.motif で共通）。違いは spec に書く
//   spec.fn（エラーの頭）・table(o)（部位 → 色）・optional(o)（なくてよい部位の Set）・joints・tips（関節と末端の表。人物以外は空）
//   check（下絵の崩れの確かめ）・limb(o, names)（作風の部品が塗る「まとまり」と「種類」。null なら作風の部品の初期＝人物の手足）
function makeExtract(design, photoOf, geoOf, fieldOf, warn, spec) {
  const px = design.format?.unit === "px", FN = spec.fn;
  const make = (src, box, o = {}) => {
    const G = geoOf(), F = fieldOf();
    const size = Math.max(box?.w || 0, box?.h || 0);
    const opt = {
      soften: o.soften ?? (px ? 2 : 0.3),
      // 小さな島（縁のにじみ）を混ぜる面積。人物を小さく置くと手・腕まで混ざるので、置く大きさに合わせて小さくする（550px・100mm 以上は 300・7 のまま）
      islands: o.islands ?? (px ? 300 * Math.min(1, (size / 550) ** 2) : 7 * Math.min(1, (size / 100) ** 2)),
      jointR: o.jointR ?? size * 0.05, depth: o.depth ?? size * 0.035, from: o.from ?? 0.12, gamma: o.gamma ?? 1.4, light: o.light ?? [-0.6, -0.8],
    };
    const table = spec.table(o);
    const ph = photoOf(src, box, { trim: false, ...(o.photo || {}) });
    const cut = (samples) => ph.regions({ ...samples, 背景: "#FFFFFF" }, { soften: opt.soften, islands: opt.islands });
    const parts = Object.fromEntries(Object.entries(cut(table)).filter(([k, v]) => k !== "背景" && v && !G.isEmpty(v)));
    const missing = Object.keys(table).filter((k) => !parts[k] && !spec.optional(o).has(k));
    if (missing.length) {
      // 小さく置くと、小さな部位（手・足）が縁のにじみとして周りに混ざって取れない（kick の下絵で 100px・12mm 以下は取れず、120px・16mm は取れた。2026-11-10）
      const small = size < (px ? 160 : 20) ? `。${spec.what}を ${Math.round(size)}${px ? "px" : "mm"} と小さく置いているので、手・足のような小さな部位が取れていないおそれがあります。大きく置いて取り出し、小さくするなら取り出した後に gen.geo.scale で縮めてください` : "";
      throw new Error(`${FN}：下絵 ${src} から取れない部位があります：${missing.join("・")}（色の割り当て表どおりに塗られているか、下絵を見てください${small}）`);
    }
    const names = Object.keys(parts);

    // 関節：2つの部位の縁が接している所（縁の点どうしが 4 画素以内）の中心
    const step = px ? 3 : 0.5, touch = px ? 4 : 0.6;
    const outline = (x) => G.parts(x).flatMap((p) => G.along(p, { spacing: step }).map((q) => [q.x, q.y]));
    const edges = {};
    const edgeOf = (k) => (edges[k] ??= outline(parts[k]));
    const joints = {};
    for (const [nm, [a, b]] of Object.entries(spec.joints)) {
      if (!parts[a] || !parts[b]) continue;
      const pb = edgeOf(b), near = edgeOf(a).filter((p) => pb.some((q) => Math.abs(q[0] - p[0]) < touch && Math.abs(q[1] - p[1]) < touch));
      if (near.length) joints[nm] = { name: nm, a, b, at: [near.reduce((s, p) => s + p[0], 0) / near.length, near.reduce((s, p) => s + p[1], 0) / near.length] };
    }
    const tips = {};
    for (const [nm, [part, from]] of Object.entries(spec.tips)) {
      const j = joints[from]?.at;
      if (!j || !parts[part]) continue;
      tips[nm] = edgeOf(part).reduce((best, p) => (Math.hypot(p[0] - j[0], p[1] - j[1]) > Math.hypot(best[0] - j[0], best[1] - j[1]) ? p : best), j);
    }

    let whole;
    const silhouetteOf = () => (whole ??= cut({ 人物: names.map((k) => table[k]) }).人物);
    // 陰の濃さ（部位ごとに場を一度だけ作る）
    const fields = {};
    const fieldFor = (k) => {
      if (fields[k]) return fields[k];
      const near = Object.values(joints).filter((j) => j.a === k || j.b === k).map((j) => ({ other: j.a === k ? j.b : j.a, c: j.at }));
      // 関節のまわりは人物全体の形で内側を判定する（部位ごとの輪郭の境目には髪の毛ほどの隙間があり、隙間が縁として測られてしまう）
      // ただし、つながっていない部位（関節の近くに重なった別の手足など）は外として測る
      const others = names.filter((n) => n !== k && !near.some((q) => q.other === n));
      const inside = (x, y) => G.contains(parts[k], [x, y]) || (near.some((q) => Math.hypot(x - q.c[0], y - q.c[1]) < opt.jointR) && G.contains(silhouetteOf(), [x, y]) && !others.some((n) => G.contains(parts[n], [x, y])));
      const b = G.bounds(parts[k]), m = opt.jointR;
      return (fields[k] = F.distance(inside, { box: { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 }, step: px ? 2 : 0.3 }));
    };
    spec.check({ src, ph, G, parts, names, edgeOf, outline, joints, touch, warn, silhouette: silhouetteOf });
    const needPart = (k, fn) => { if (!parts[k]) throw new Error(`${FN}.${fn}：部位「${k}」がありません（ある部位：${names.join("・")}）`); return k; };

    const limb = spec.limb ? spec.limb(o, names) : null;
    return {
      photo: ph, colors: table, options: opt,
      // 作風の部品（gen.recipe）が塗る「まとまり」と「種類」。人物（gen.figure）は null で、作風の部品の初期（手足ごと）を使う
      limbGroups: limb?.groups ?? null, limbKinds: limb?.kinds ?? null,
      // 条件を変えて同じ下絵から取り直す（例：again({ soften: 7 }) で細部をまとめた人物）
      again: (o2 = {}) => make(src, box, { ...o, ...o2 }),
      // 部位ごとの形 { 頭: 形, 胴: 形, … }（下絵にない髪・道具は入らない）
      parts,
      // 同じ色で塗るまとまり：{ 名前: [部位, …] } → { 名前: 形 }。下絵から1つの形として取り直す（足し算しない）
      groups: (spec) => {
        const used = new Set(), samples = {};
        for (const [g, ks] of Object.entries(spec || {})) {
          if (!Array.isArray(ks) || !ks.length) throw new Error(`${FN}.groups：「${g}」は部位の並び（例：["胴", "上腕A"]）で書いてください`);
          for (const k of ks) { needPart(k, "groups"); if (used.has(k)) throw new Error(`${FN}.groups：部位「${k}」が2つのまとまりに入っています`); used.add(k); }
          samples[g] = ks.map((k) => table[k]);
        }
        // まとまりに入れなかった部位も見本に残す（残さないと、その部位がいちばん近い色のまとまりに吸い込まれる）
        names.filter((k) => !used.has(k)).forEach((k) => { samples[`\u0000${k}`] = table[k]; });
        const r = cut(samples);
        return Object.fromEntries(Object.keys(spec).map((g) => [g, r[g] || null]));
      },
      // 人物全体の形（下絵から1つの形として取る）
      get silhouette() { return silhouetteOf(); },
      // 関節 { 首: { a, b, at: [x, y] }, … } と 末端 { 頭頂: [x, y], 指先A, 指先B, つま先A, つま先B }
      joints, tips,
      // 陰の濃さ 0〜1：光（light の向きから来る）と反対側の縁ほど濃い。from より薄い所は 0、gamma で縁に寄せる
      tone: (k, t = {}) => {
        needPart(k, "tone");
        const f = fieldFor(k), dir = t.light ?? opt.light, depth = t.depth ?? opt.depth, from = t.from ?? opt.from, gamma = t.gamma ?? opt.gamma;
        return (x, y) => Math.pow(Math.max(0, Math.min(1, (F.light(f, x, y, { dir, depth, base: 0 }) - from) / (1 - from))), gamma);
      },
    };
  };
  return make;
}

export function makeFigure(design, photoOf, geoOf, fieldOf, warn = () => {}) {
  return makeExtract(design, photoOf, geoOf, fieldOf, warn, {
    fn: "gen.figure", what: "人物",
    table: (o) => Object.fromEntries(Object.entries({ ...FIGURE_COLORS, ...(o.colors || {}) }).filter(([, v]) => v)),   // colors で色を足す・変える（null で外す）
    optional: () => OPTIONAL, joints: FIGURE_JOINTS, tips: TIPS, check: checkDraft, limb: null,
  });
}

// 人物以外（商品・物・動物・植物）の塗り分け図の色（styles/draft_prompts.json の motif と同じ。試験で確かめる）
// 互いに離れた色だけ。部分の数だけ前から順に使う
export const MOTIF_COLORS = ["#E53935", "#1E40FF", "#2E7D32", "#FFE100", "#D500F9", "#00C8FF", "#FF9800", "#000000"];
// 部分の種類の初期（前から順）。作風の部品は種類ごとに色を決める（肌・髪・胴・脚・靴・道具）。人物以外では「胴＝主な面・脚＝2番目の面・肌＝明るい面・髪＝暗い面・靴＝小さな面・道具＝黒い面」として使う
export const MOTIF_KINDS = ["胴", "脚", "肌", "髪", "靴", "道具"];

// gen.motif(下絵, 範囲, { parts, kinds, … })：人物以外の塗り分け図から部分の形を取り出す。返り値は gen.figure と同じ形（関節・末端は空）なので、作風の部品にそのまま渡せる
//   parts：部分の名前の並び（色は MOTIF_COLORS を前から順に）か、{ 名前: 色 }。kinds：{ 名前: 種類 }（なければ MOTIF_KINDS を前から順に）
//   optional：なくてよい部分の名前の並び
export function makeMotif(design, photoOf, geoOf, fieldOf, warn = () => {}) {
  const tableOf = (o) => {
    const p = o.parts;
    if (Array.isArray(p) && p.length) {
      if (p.length > MOTIF_COLORS.length) throw new Error(`gen.motif：部分は ${MOTIF_COLORS.length} つまでです（いまは ${p.length}）`);
      return Object.fromEntries(p.map((k, i) => [k, MOTIF_COLORS[i]]));
    }
    if (p && typeof p === "object" && Object.keys(p).length) return { ...p };
    throw new Error("gen.motif：parts に部分の名前の並び（例：[\"本体\", \"ノズル\", \"ラベル\"]）か { 名前: 色 } を書いてください（下絵の指示文の部分と同じ順）");
  };
  return makeExtract(design, photoOf, geoOf, fieldOf, warn, {
    fn: "gen.motif", what: "モチーフ",
    table: tableOf, joints: {}, tips: {},
    optional: (o) => new Set(o.optional || []),
    check: ({ src, ph }) => checkBackground({ src, ph, fn: "gen.motif" }),
    limb: (o, names) => {
      const order = Object.keys(tableOf(o)), kinds = o.kinds || {};
      const bad = Object.keys(kinds).filter((k) => !order.includes(k));
      if (bad.length) throw new Error(`gen.motif：kinds の「${bad.join("・")}」は parts にありません`);
      const wrong = Object.values(kinds).filter((v) => !MOTIF_KINDS.includes(v));
      if (wrong.length) throw new Error(`gen.motif：kinds の種類は ${MOTIF_KINDS.join("・")} のどれかです（いまは ${wrong.join("・")}）`);
      return {
        groups: Object.fromEntries(names.map((k) => [k, [k]])),
        kinds: Object.fromEntries(names.map((k) => [k, kinds[k] ?? MOTIF_KINDS[order.indexOf(k) % MOTIF_KINDS.length]])),
      };
    },
  });
}
