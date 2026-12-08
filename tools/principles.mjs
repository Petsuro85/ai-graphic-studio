// 原則の検査：docs/principles.md の点検表のうち、機械で測れるものを測って注意（△）にする（Windows / Mac 共通）
// build.mjs が自由構成（design.mode が free）の作品で呼ぶ。型（スタイル × 型）の作品は測らない。
// 測るもの（注意の名前）：
//   階層      … 主役（design.principles.focus）より目に入る強さが大きい要素がないか（強さ＝見えている面積 × 地との色の差）
//   図と地    … 主役の輪郭のうち、内と外の色の差が小さく地に溶けている所の割合
//   重心      … 紙面の重さ（地のいちばん多い色との差 × 面積）の中心が、左右・上下に寄りすぎていないか
//   文字の太さ … 紙面の主役になる大きさの文字が極太（800 以上）でないか
//   和欧      … 大きな文字の同じ行に、和文と欧文の単語が同じ大きさ・同じ書体で並んでいないか
//   空白      … 文言の中の全角の空白・続けた半角の空白で間を空けていないか
//   整列      … 文字・写真の端が、ほかの要素の端とわずかに（紙面の幅の 0.25〜1.2%）ずれていないか
//   色の数    … 色の系統（色相のまとまり）が多すぎないか
//   補色      … 明るさが同じ補色が隣り合って、ちらつく所がないか
// 意図して外すときは design.principles.ok に注意の名前を並べる（例：["重心"]）。理由は作品 README の「確認の記録」に書く
import { decodePng } from "./png.mjs";

export const PRINCIPLE_KINDS = ["階層", "図と地", "重心", "文字の太さ", "和欧", "空白", "整列", "色の数", "補色"];
// 確認の目安（しきい値）。docs/principles.md の数と合わせる
export const LIMITS = {
  balanceX: 0.1,      // 重心の左右の偏り（紙面の幅に対する割合）
  balanceY: 0.18,     // 重心の上下の偏り（紙面の高さに対する割合）
  edgeWeak: 0.35,     // 主役の輪郭のうち、地に溶けている割合
  edgeDE: 10,         // 輪郭の内と外の色の差（Lab の ΔE）がこれより小さいと「溶けている」
  heavy: 800,         // 極太とみなす太さ
  bigType: 0.1,       // 紙面の主役になる文字の大きさ（紙面の幅に対する割合。A4 縦で約 60pt）
  mixType: 0.05,      // 和欧の主従を見る文字の大きさ（同。A4 縦で約 30pt）
  alignMin: 0.0025,   // 端のずれ：これより小さいずれは揃っているとみなす
  alignMax: 0.012,    // 端のずれ：これより大きいずれは意図してずらしたとみなす
  hueFamilies: 3,     // 色の系統がこれより多いと注意
  vibrate: 0.002,     // ちらつく所が紙面のこの割合を超えると注意
  vibrateHue: 90,     // 補色とみなす色相の差（Lab の色相で。赤と緑は約 95°、青と橙は約 115°）
};

// PRINCIPLES_DEBUG=1 で測った値を出す（しきい値を決めるとき用）
const dbg = (...xs) => { if (process.env.PRINCIPLES_DEBUG) console.error("  [原則]", ...xs); };
const GROUND_TYPES = new Set(["rays", "dots", "stripes", "waves", "gradient", "scatter"]);
const TEXT_TYPES = new Set(["text", "price", "number", "badge", "ribbon", "list"]);

// sRGB → Lab（D65）
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function toLab({ w, h, data }) {
  const L = new Float32Array(w * h), A = new Float32Array(w * h), B = new Float32Array(w * h), al = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = lin(data[i * 4]), g = lin(data[i * 4 + 1]), b = lin(data[i * 4 + 2]);
    const x = fLab((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = fLab(r * 0.2126 + g * 0.7152 + b * 0.0722), z = fLab((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z); al[i] = data[i * 4 + 3];
  }
  return { w, h, L, A, B, al };
}
const dE = (p, i, q, j) => Math.hypot(p.L[i] - q.L[j], p.A[i] - q.A[j], p.B[i] - q.B[j]);
const median = (arr) => { const s = Float32Array.from(arr).sort(); return s[s.length >> 1]; };
const pct = (x) => `${Math.round(x * 100)}%`;

// 方眼のマス（確認画面の「方眼」と同じ A1〜）の名前
const cellNamer = (W, H, k, w, h) => {
  const cell = 35 * k, nc = Math.max(2, Math.round(W / cell)), nr = Math.max(2, Math.round(H / cell));
  return (px, py) => String.fromCharCode(65 + Math.min(nc - 1, Math.floor((px / w) * nc))) + (Math.min(nr - 1, Math.floor((py / h) * nr)) + 1);
};
const topCells = (counts, n = 3) => [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c).join("・");

// 一部の要素だけを見せて撮る。ids が null なら全部。alpha が true なら背景を透明にする（要素の形を取る）
async function shoot(page, ids, alpha) {
  await page.evaluate((ids) => {
    for (const g of document.querySelectorAll("svg [data-el]")) g.style.visibility = !ids || ids.includes(g.id) ? "" : "hidden";
  }, ids);
  return toLab(decodePng(Buffer.from(await page.screenshot({ omitBackground: alpha }))));
}

// page：組み立てた画面（lib.mjs の renderDesign）。横 600px に合わせて測るので、後で確認画像を撮る前に大きさを戻すこと。elements：組み立ての要素の一覧（id・type・x・y・w・h）
export async function principleWarnings(page, design, elements, W, H) {
  if (design.design?.mode !== "free") return [];
  const pr = design.design.principles || {}, ok = new Set(pr.ok || []), out = [];
  const warn = (kind, msg) => { if (!ok.has(kind)) out.push({ id: `原則：${kind}`, msg }); };
  for (const x of pr.ok || []) if (!PRINCIPLE_KINDS.includes(x)) out.push({ id: "原則", msg: `design.principles.ok の「${x}」は検査の名前ではありません（${PRINCIPLE_KINDS.join("・")}）` });
  // 横 600px（縮小画像と同じ）で測る
  await page.setViewport({ width: 600, height: Math.round((600 * H) / W) });
  const k = await page.evaluate(() => { const s = document.querySelector("svg"); Object.assign(s.style, { width: "600px", height: "auto", display: "block" }); return +(s.getAttribute("data-scale") || 1); });
  const area = W * H, els = elements.filter((e) => e.w > 0 && e.h > 0);
  const focus = [pr.focus].flat().filter(Boolean);
  // 地：模様の部品と、紙面の8割以上を覆う要素（主役は除く。斜めに置いた大きな写真の枠は紙面いっぱいになることがある）
  const isGround = (e) => !focus.includes(e.id) && (GROUND_TYPES.has(e.type) || e.w * e.h >= 0.8 * area);
  const byId = new Map(design.layers.flatMap((l) => l.elements || []).map((e) => [e.id, e]));

  try {
    const C = await shoot(page, null, false), n = C.w * C.h, sx = C.w / W, cellOf = cellNamer(W, H, k, C.w, C.h);

    // ─── 重心：地のいちばん多い色（中央値）との差を重さにして、重さの中心を出す ───
    {
      const bg = { L: [median(C.L)], A: [median(C.A)], B: [median(C.B)] };
      let sw = 0, mx = 0, my = 0;
      for (let y = 0; y < C.h; y++) for (let x = 0; x < C.w; x++) {
        const i = y * C.w + x, wgt = dE(C, i, bg, 0);
        if (wgt < 4) continue;
        sw += wgt; mx += wgt * (x / C.w - 0.5); my += wgt * (y / C.h - 0.5);
      }
      if (sw > n * 2) {
        const dx = mx / sw, dy = my / sw;
        dbg("重心", dx.toFixed(3), dy.toFixed(3));
        if (Math.abs(dx) > LIMITS.balanceX) warn("重心", `紙面の重さが${dx > 0 ? "右" : "左"}に寄っています（重さの中心が中央から紙面の幅の ${pct(Math.abs(dx))}）。重い要素を中央へ寄せるか、${dx > 0 ? "左" : "右"}側に小さく濃い受け手（文字・ロゴ）を置くか、光・地の明るさで重さを移してください（docs/principles.md の重心）`);
        if (Math.abs(dy) > LIMITS.balanceY) warn("重心", `紙面の重さが${dy > 0 ? "下" : "上"}に寄っています（重さの中心が中央から紙面の高さの ${pct(Math.abs(dy))}）。意図した偏りでなければ、${dy > 0 ? "上" : "下"}側に受け手を置いてください（docs/principles.md の重心）`);
      }
    }

    // ─── 色の数・補色 ───
    {
      const bins = new Float32Array(24);
      let tot = 0;
      for (let i = 0; i < n; i++) {
        const ch = Math.hypot(C.A[i], C.B[i]);
        if (ch < 20) continue;
        bins[Math.floor(((Math.atan2(C.B[i], C.A[i]) * 180) / Math.PI + 360) % 360 / 15)] += ch; tot += ch;
      }
      if (tot > 0) {
        // 色相を 15° の帯に分け、全体の 5% 以上ある帯のうち、隣り合うものはまとめて1系統と数える（なだらかに色相が変わるグラデーションは1系統）
        const on = [...bins].map((v) => v / tot >= 0.05);
        let fam = 0;
        for (let b = 0; b < 24; b++) if (on[b] && !on[(b + 23) % 24]) fam++;
        if (on.every(Boolean)) fam = 1;
        dbg("色の数", fam);
        if (fam > LIMITS.hueFamilies) warn("色の数", `色の系統が ${fam} つあります。KV・世界観を見せる紙面なら、商品から取った1〜2系統がめやすです（写真の色も数えています。元気な POP で意図したものなら、そのままでよい）`);
      }
      const cells = new Map();
      let vib = 0;
      for (let y = 0; y < C.h - 2; y++) for (let x = 0; x < C.w - 2; x++) {
        const i = y * C.w + x;
        if (Math.hypot(C.A[i], C.B[i]) < 35) continue;
        for (const j of [i + 2, i + 2 * C.w]) {
          if (Math.hypot(C.A[j], C.B[j]) < 35 || Math.abs(C.L[i] - C.L[j]) > 8) continue;
          const d = Math.abs(Math.atan2(C.B[i], C.A[i]) - Math.atan2(C.B[j], C.A[j])) * 180 / Math.PI;
          if (Math.min(d, 360 - d) > LIMITS.vibrateHue) { vib++; const c = cellOf(x, y); cells.set(c, (cells.get(c) || 0) + 1); break; }
        }
      }
      dbg("補色", (vib / n).toFixed(4));
      if (vib > n * LIMITS.vibrate) warn("補色", `明るさが同じ補色（赤と緑・青と橙など）が隣り合って、ちらついて見える所があります（方眼 ${topCells(cells)}）。片方の明るさを変えるか、間に白・黒の細い縁を入れてください`);
    }

    // ─── 階層・図と地：主役（focus）が必要 ───
    const missing = focus.filter((id) => !els.some((e) => e.id === id));
    if (!focus.length) warn("階層", `主役の要素が書かれていないので、階層と図と地を測っていません。design.json の design.principles.focus に、いちばん伝えたいことを見せる要素の名前を書いてください（例：{ "focus": "商品写真" }）`);
    else if (missing.length) warn("階層", `主役の要素「${missing.join("・")}」がありません（design.principles.focus の名前を、名札の名前に合わせてください）`);
    else {
      const G = await shoot(page, els.filter(isGround).map((e) => e.id), false);
      const F = await shoot(page, focus, true);
      // 目に入る強さ：要素の形の範囲で、紙面（重なった物も含めて見えている色）と地との色の差を合計する（紙面の画素数で割る）
      const strength = (E) => {
        let s = 0;
        for (let i = 0; i < n; i++) if (E.al[i] >= 128) s += dE(C, i, G, i);
        return s / n;
      };
      const fs = strength(F);
      const fb = (() => { const fe = els.filter((e) => focus.includes(e.id)); const x0 = Math.min(...fe.map((e) => e.x)), y0 = Math.min(...fe.map((e) => e.y)); return { x: x0, y: y0, w: Math.max(...fe.map((e) => e.x + e.w)) - x0, h: Math.max(...fe.map((e) => e.y + e.h)) - y0 }; })();
      const inside = (e, b) => Math.max(0, Math.min(e.x + e.w, b.x + b.w) - Math.max(e.x, b.x)) * Math.max(0, Math.min(e.y + e.h, b.y + b.h) - Math.max(e.y, b.y)) >= 0.85 * e.w * e.h;
      const cands = els.filter((e) => !focus.includes(e.id) && !isGround(e) && e.w * e.h >= 0.003 * area && !inside(e, fb))
        .sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 24);
      const over = [];
      for (const e of cands) {
        const s = strength(await shoot(page, [e.id], true));
        if (s >= fs) over.push([e.id, s / Math.max(fs, 1e-9)]);
      }
      over.sort((a, b) => b[1] - a[1]);
      dbg("階層", fs.toFixed(2), JSON.stringify(over.map(([i, r]) => [i, +r.toFixed(2)])));
      if (over.length) warn("階層", `主役「${focus.join("・")}」より目に入る強さが大きい要素があります：${over.slice(0, 3).map(([id, r]) => `「${id}」（約 ${r.toFixed(1)} 倍）`).join("・")}。脇役を薄く・小さくするか、主役の明暗の差を上げてください（強さ＝見えている面積 × 地との色の差。docs/principles.md の階層）`);

      // 図と地：主役の形の縁で、1画素内側と2画素外側の色を比べる（紙面の端で切れている縁は数えない）
      let edge = 0, weak = 0, fill = 0;
      for (let i = 0; i < n; i++) if (F.al[i] >= 128) fill++;
      const cells = new Map();
      for (let y = 5; y < C.h - 5; y++) for (let x = 5; x < C.w - 5; x++) {
        const i = y * C.w + x;
        if (F.al[i] < 128) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const o = (y + dy) * C.w + x + dx;
          if (F.al[o] >= 128) continue;
          // 内側（1〜3画素）と外側（2〜4画素）の平均の色を比べる（縞・網点の主役でも、模様の隙間を拾わない）
          const ins = [1, 2, 3].map((t) => (y - t * dy) * C.w + x - t * dx), outs = [2, 3, 4].map((t) => (y + t * dy) * C.w + x + t * dx);
          if (ins.some((j) => F.al[j] < 128) || outs.some((j) => F.al[j] >= 128)) break;
          const avg = (js) => ({ L: [js.reduce((a, j) => a + C.L[j], 0) / 3], A: [js.reduce((a, j) => a + C.A[j], 0) / 3], B: [js.reduce((a, j) => a + C.B[j], 0) / 3] });
          edge++;
          if (dE(avg(ins), 0, avg(outs), 0) < LIMITS.edgeDE) { weak++; const c = cellOf(x, y); cells.set(c, (cells.get(c) || 0) + 1); }
          break;
        }
      }
      dbg("図と地", edge, (fill / Math.max(edge, 1)).toFixed(1), (weak / Math.max(edge, 1)).toFixed(2));
      // 細い線だけでできた主役（線画・縞）は、線の縁がすべて輪郭になるので測らない（面積 ÷ 輪郭の長さが 3 画素未満）
      if (edge > 20 && fill / edge >= 3 && weak / edge > LIMITS.edgeWeak) warn("図と地", `主役「${focus.join("・")}」の輪郭の約 ${pct(weak / edge)} が地に溶けています（方眼 ${topCells(cells)} が多い）。主役の後ろの地だけ明暗を逆にする（光を当てる・影を落とす）か、輪郭の外に細い光の縁を付けてください（docs/principles.md の図と地）`);
    }

    // ─── 文字組み：組み上がった文字の大きさ・太さ・中身を読む ───
    const runs = await page.evaluate(() => [...document.querySelectorAll("svg [data-el]")].map((g) => ({
      id: g.id, type: g.dataset.el,
      spans: [...g.querySelectorAll("text")].filter((t) => !/_(影|縁\d*|立体_\d+)$/.test(t.id)).flatMap((t) => [...t.querySelectorAll("tspan[font-size]")].map((s) => ({
        size: +s.getAttribute("font-size") || 0, weight: +s.getAttribute("font-weight") || 400, family: s.getAttribute("font-family"), text: s.textContent,
      }))),
    })).filter((x) => x.spans.length));
    const heavy = [], mixed = [];
    for (const r of runs) {
      if (!TEXT_TYPES.has(r.type)) continue;
      const big = r.spans.filter((s) => s.size >= LIMITS.bigType * W);
      if (big.some((s) => s.weight >= LIMITS.heavy)) heavy.push(`「${r.id}」（${Math.max(...big.map((s) => s.weight))}）`);
      if (byId.get(r.id)?.clip) continue;   // 同じ文言を clip で分けて見せる要素（大きな和文と小さな欧文を2つの要素で組む代わり）は数えない
      for (const s of r.spans.filter((s) => s.size >= LIMITS.mixType * W))
        if (/[぀-ヿ㐀-鿿]/.test(s.text) && /[A-Za-z]{2,}/.test(s.text)) { mixed.push(`「${r.id}」`); break; }
    }
    if (heavy.length) warn("文字の太さ", `大きな文字が極太です：${heavy.join("・")}。紙面の主役になる大きさは、太さ 400〜700 がめやす（元気な POP で意図したものなら、そのままでよい。docs/parts.md の文字組みのめやす）`);
    if (mixed.length) warn("和欧", `大きな文字の同じ行に、和文と欧文が同じ大きさ・同じ書体で並んでいます：${[...new Set(mixed)].join("・")}。主従を決めてください（text の runs で欧文だけ小さく・字間を広げる、など。docs/parts.md の文字組みのめやす）`);
    const spaced = [];
    for (const r of runs) if (r.type === "text" && !Array.isArray(lookup(design, byId.get(r.id)?.bind)) && r.spans.some((s) => /　| {2,}/.test(s.text))) spaced.push(`「${r.id}」`);
    if (spaced.length) warn("空白", `文言の中の空白文字で間を空けています：${spaced.join("・")}。空白の幅は書体で変わり揃わないので、要素を分けて位置で空けるか letterSpacing で空けてください（文言を変えるときは利用者に確かめる）`);

    // ─── 整列：文字・写真の左端・右端・中心の、わずかなずれ ───
    {
      const cand = els.filter((e) => (TEXT_TYPES.has(e.type) || e.type === "image" || e.type === "illustration") && !isGround(e) && !byId.get(e.id)?.rotate
        && e.x > 0.5 * k && e.y > 0.5 * k && e.x + e.w < W - 0.5 * k && e.y + e.h < H - 0.5 * k);
      // 文字は揃えの向き（align）の端だけを比べる（左揃えなら左端）。写真・絵は左端・右端・中心のどれも比べる
      const edges = (e) => {
        const all = { 左端: e.x, 右端: e.x + e.w, 中心: e.x + e.w / 2 };
        if (!TEXT_TYPES.has(e.type) || byId.get(e.id)?.vertical) return all;   // 縦組みの文字は列の左右の端・中心のどれも比べる
        const a = byId.get(e.id)?.align ?? (e.type === "price" ? "right" : "left");
        const kName = { left: "左端", right: "右端", center: "中心" }[a] || "左端";
        return { [kName]: all[kName] };
      };
      const found = [];
      for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) {
        const ea = edges(cand[a]), eb = edges(cand[b]);
        for (const na of Object.keys(ea)) {
          if (eb[na] === undefined) continue;
          const d = Math.abs(ea[na] - eb[na]);
          if (d > LIMITS.alignMin * W && d < LIMITS.alignMax * W) found.push([d, `「${cand[a].id}」と「${cand[b].id}」の${na}（${d.toFixed(1)}${design.format.unit === "px" ? "px" : "mm"}）`]);
        }
      }
      found.sort((x, y) => x[0] - y[0]);
      if (found.length) warn("整列", `端がわずかにずれています：${found.slice(0, 3).map((x) => x[1]).join("・")}${found.length > 3 ? ` ほか ${found.length - 3} か所` : ""}。余白の線に揃えるか、はっきりずらしてください（docs/principles.md の整列）`);
    }
  } finally {
    await page.evaluate(() => { for (const g of document.querySelectorAll("svg [data-el]")) g.style.visibility = ""; });
  }
  return out;
}

// bind（"product.name" など）の値を design から引く
function lookup(design, bind) {
  if (!bind) return undefined;
  return bind.split(".").reduce((v, key) => (v == null ? v : v[key]), design);
}
