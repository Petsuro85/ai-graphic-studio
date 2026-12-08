// 紙面の大きさ（紙面の単位。印刷用は mm、画面用は px）。components/engine.js の pageSize と同じ規則（試験が一致を確かめる）
//   widthPx・heightPx があればそれ → widthMm・heightMm があればそれ（向きで入れ替えない）→ size（A3・A4・A5）を向きで入れ替える
// engine.js はブラウザで動くので読み込めない。Node 側の道具（generate・split_svg・works_index・gen.field）はこれを使う
export const SIZES = { A3: [297, 420], A4: [210, 297], A5: [148, 210] };
export function pageSize(f = {}) {
  if (f.widthPx) return [f.widthPx, f.heightPx];
  if (f.widthMm) return [f.widthMm, f.heightMm];
  const s = SIZES[f.size];
  if (!s) return [0, 0];
  return f.orientation === "landscape" ? [s[1], s[0]] : [s[0], s[1]];
}
