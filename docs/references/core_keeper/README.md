# Core Keeper 参考画像 (Core Keeper Reference Images)

このフォルダは、AbyssCore のグラフィック品質向上に向けて、Core Keeper の参考画像を整理して保管する場所です。

## フォルダ構成

| フォルダ | 内容 |
|---|---|
| `floors/dirt/` | 土床（Dirt Floor）の参考画像 |
| `floors/stone/` | 石床（Stone Floor）の参考画像 |
| `floors/sand/` | 砂床（Sand Floor）の参考画像 |
| `floors/wood/` | 木床（Wood Floor）の参考画像 |
| `floors/other/` | その他の床（RUIN / ABYSS / GOLD 等）の参考画像 |
| `walls/` | 壁タイルの参考画像 |
| `objects/` | オブジェクト・家具・設備の参考画像 |
| `ores/` | 鉱石ブロックの参考画像 |
| `vegetation/` | 植物・作物・草木の参考画像 |
| `characters/` | プレイヤー・敵・NPC の参考画像 |
| `effects/` | エフェクト・照明・パーティクルの参考画像 |

## ファイル命名ルール

参考画像を保存する際は、以下の命名ルールに従ってください。

```
<カテゴリ>_<素材名>_<バリエーション><拡張子>
```

例：
- `floor_dirt_v01.png` — 土床のバリエーション1
- `wall_stone_brick_v02.jpg` — 石煉瓦壁のバリエーション2
- `ore_copper_v01.png` — 銅鉱石のバリエーション1
- `char_slime_v01.png` — スライムキャラクターのバリエーション1

命名ルール詳細：
- カテゴリは小文字英単語（floor / wall / object / ore / vegetation / character / effect）
- 素材名は小文字英単語＋アンダースコア連結（dirt / stone / sand / wood / copper / slime 等）
- バリエーションは `v` + 2桁数字（v01, v02, ...）
- 拡張子は `.png` / `.jpg` / `.jpeg` / `.webp` を推奨
- スペースは使用せず、単語区切りはアンダースコア `_` を使用

## 利用上の注意

- 本家画像を自動取得・転載しないこと。画像は各自で合法的に入手したもののみ保存する。
- 既存のゲームコード、テクスチャ、セーブデータ、ワールド生成処理は変更しない。
- 画像を使ってテクスチャ制作・改善を行う際は、必ず画像の内容を実際に確認してから作業すること。
- このフォルダ内の画像は参考用であり、ゲーム実行時には読み込まれない。
