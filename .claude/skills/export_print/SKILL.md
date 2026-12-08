---
name: export_print
description: 承認された作品をPDF・PNG・JPGに書き出すときに使う。
---

docs/export.mdを読む。現在の内容への明示承認（「承認します」「書き出してください」など）があるときだけ書き出す。「いいね」なら確かめる。
node tools/build.mjs <作品名>で✕がないことを確かめてから、node tools/export.mjs <作品名>を実行する。承認した文言の控え（approved.json）と違うと止まる。
作品READMEの承認と書き出し、状態（書き出し済み）を更新する（直下READMEは変えない。作品一覧works_indexはexport・completeが作り直す）。初めての書き出しならnode tools/complete.mjs <作品名>でcomplete/へ移す。
書き出したファイルの場所と、印刷のしかた（倍率は「実際のサイズ」か「100%」）またはSNSへの載せ方を伝える。
