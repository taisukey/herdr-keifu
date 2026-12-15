# herdr-keifu

エージェントのセッション系譜を herdr のペインで
[keifu-tui](https://www.npmjs.com/package/@taisukey/keifu-tui) に開く
herdr プラグインです。文法は1つ。道具は小さく、それぞれ1つの仕事。
データはそのまま渡ります。

席は、いつものターミナルの中で系譜を確認することです。描く道具で、
エージェントを運転する道具ではありません。

## 必要なもの

- herdr >= 0.9.0
- `PATH` 上の Node >= 18（生成スクリプトも keifu-tui も Node で動きます）
- keifu-tui：`PATH` に無ければ、版を固定した
  `@taisukey/keifu-tui@0.12.0` を `npx` で取得し、その旨を stderr に
  出します。取得を拒否するには `HERDR_KEIFU_NO_FETCH=1` を設定して、
  自分で導入してください。

## 導入

```sh
herdr plugin install taisukey/herdr-keifu
herdr plugin list
```

herdr プラグイン全般と同じく、導入前に `herdr-plugin.toml` を読んで
ください。この manifest は actions と panes の宣言だけで、build も
startup も無く、導入時に何も実行されません。

## 使い方

「keifu lineage」ペインを開くか、`~/.config/herdr/config.toml` で
アクションにキーを割り当てます。

```toml
[[keys.command]]
key = "prefix+alt+k"
command = "taisukey.keifu-lineage.open"
```

ペイン内は keifu-tui のキーが効きます。矢印で移動、Enter で根にし直し、
`/` で検索、`?` でヘルプ、`q` で終了です。

## 現状を正直に

アダプタは6つ入り、1つの系譜へ統合されます。

| エージェント | 読む場所 | 備考 |
|---|---|---|
| Claude Code | `~/.claude/projects/` | セッションID、開始時刻、cwd |
| Opencode | `~/.local/share/opencode/opencode.db` の session 表 | Node >= 22.5（`node:sqlite`）が必要。古い Node では名前付きで飛ばします |
| Gemini（Antigravity CLI） | `~/.gemini/antigravity-cli/conversations/` | ファイル名と日付だけ。中身は開きません |
| Codex CLI | `~/.codex/sessions/` の rollout ファイル | 冒頭の `session_meta` 行だけ |
| Copilot CLI | `~/.copilot/session-state/<id>/workspace.yaml` | id、cwd、created_at。セッション名は読み出しません |
| Hermes | `~/.hermes/state.db` の sessions 表 | Node >= 22.5 が必要。ローカル、または SSH 経由のリモート断片（下記） |

いずれも構造メタデータ（セッションID、開始時刻、プロジェクト、記録が
あれば親）だけで、会話本文もタイトルも出力へ一切入れません。既定で
エージェントごとの直近50セッション（`HERDR_KEIFU_LIMIT`）、壊れた
ファイルや行は名前付きで飛ばします。セッションが無ければ架空サンプルへ
落ち、その旨を stderr に出します。Web エージェント（ChatGPT、
ブラウザ版 Gemini）の記録は提供側にあり自分のマシンには無いため、
読める物が無く対象外です。手元にセッション記録が無いハーネス
（Pi、OpenClaw、Aider 等）は、実物が現れるまでアダプタを作りません。
形式の推測はしません。

別マシンの Hermes（既定オフ）: `HERDR_KEIFU_HERMES_SSH` に ssh の
ホスト名を設定すると、ペインがそのマシンから系譜の断片を取りに行き、
ローカルの系譜へ統合して、終了時に削除します。相手のマシンにはこの
プラグインを `~/herdr-keifu` に置いておく必要があります（コマンドは
`HERDR_KEIFU_HERMES_REMOTE_CMD` で上書き可能）。断片は相手側で
`node bin/gen-sessions.mjs --only hermes` が構造メタデータだけで
作ります。日付は断片の `meta.day0` で揃えます。取得に失敗したら
名前付きで飛ばし、ペインはローカルの系譜で開きます。変数を設定
しなければ、外への接続は一切しません。

往復については、`stats` アクションが系譜へ質問して答えを出します。
選択したノードをエージェントへ返すには keifu-tui 本体に選択を外へ出す口が
要りますが、まだありません。線引きは
[docs/roundtrip.md](docs/roundtrip.md) に書きました。

## データ

すべて自分のマシンの中に留まります。系譜 JSON は権限600の一時ファイルに
書かれ、ペイン終了時に削除されます。取得したリモート断片も同様です。
どこへもアップロードされません。ネットワークアクセスは、上記の任意の
版固定 `npx` 取得と、`HERDR_KEIFU_HERMES_SSH` を設定した時だけの、
自分のマシンへの ssh 断片取得だけです。

設定: 環境変数が優先で、未設定の分はプラグインの設定ファイル
`$(herdr plugin config-dir taisukey.keifu-lineage)/config` から
`KEY=VALUE` 形式で読めます。

```ini
HERDR_KEIFU_HERMES_SSH=mx
```

設定ファイルは白名簿で解析するだけで、実行はしません。
`HERDR_KEIFU_HERMES_REMOTE_CMD` はコマンドなので環境変数のみです。

堅牢化の要点: 入力には上限があります（トランスクリプトは冒頭だけ読む、
走査件数、断片の大きさとノード・辺の数、日付と時刻の範囲）。出力文字列
からは制御文字を取り除くので、細工した id やラベルでターミナルへ
エスケープを注入できません。自己辺と循環を作る辺は名前付きで落とします。
SQLite は私用の一時ディレクトリへコピーして開きます（その場で
読み取り専用に開くと `-shm`/`-wal` が生まれるため）。一時ファイルは
`mktemp` の権限600、ssh 取得はホスト検証（オプション注入の拒否）、
BatchMode、20秒の見張り、8 MiB 上限付きです。

## herdr 無しで試す

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.12.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## やらない事

- build / startup フック無し。導入時に何も実行されません。
- トランスクリプト本文は読みません。メタデータのみです。エージェントへの
  書き戻し無し、任意の版固定取得以外のネットワーク呼び出し無し。
- 画面の運転はしません。系譜を見せるだけで、セッションを操作しません。

MIT。[LICENSE](LICENSE) を参照してください。English: [README.md](README.md)。
