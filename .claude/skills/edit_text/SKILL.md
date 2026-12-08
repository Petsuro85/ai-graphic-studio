---
name: edit_text
description: 既存作品の文言・価格・注意書きを直すときに使う。
---

作品のdesign.jsonとdocs/edit.mdだけを読む。直すのはproduct（またはstore・要素のtext）の該当する値だけ。
文言・価格・数字は指示どおりに変え、言い換えたら見せて確かめる。数字や効果の表現を変えたら注意書きの根拠も確かめる。
利用者が新しい文言を確かめたら node tools/approve.mjs <作品名> で承認の控えを更新する。
node tools/build.mjs <作品名>で組み立てと検査をし、review/preview.pngで直した所とまわりを確かめる。
作品READMEの確認の記録と状態を更新し、状態を確認中に戻す。前の承認は引き継がない。
