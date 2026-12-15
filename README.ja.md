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
| Gemini（Antigravity CLI） | `~/.gemini/antigravity-cli/conversations/` | 実験的: ファイル名と日付だけ。中身は開きません。形式は1台で確認した物です |
| Codex CLI | `~/.codex/sessions/` の rollout ファイル | 冒頭の `session_meta` 行だけ |
| Copilot CLI | `~/.copilot/session-state/<id>/workspace.yaml` | id、cwd、created_at。セッション名は拾わず、保持もしません |
| Hermes | `~/.hermes/state.db` の sessions 表 | Node >= 22.5 が必要。ローカル、または SSH 経由のリモート断片（下記） |

いずれも構造メタデータ（セッションID、開始時刻、プロジェクト、記録が
あれば親）だけを拾います。トランスクリプトは冒頭だけを走査してその欄を
拾う形で、会話本文もタイトルも保持も出力もしません。既定で
エージェントごとの直近50セッション（`HERDR_KEIFU_LIMIT`）で、上限で
系譜が欠ける時はその旨を stderr に名前付きで出します。壊れた
ファイルや行は名前付きで飛ばします。開始時刻が1990〜2100の範囲外の
記録は壊れた物として扱います。1990年はどのエージェントハーネスより
前で、上限は記録の秒・ミリ秒の取り違えを捕まえるためです。セッションが無ければ架空サンプルへ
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
しなければ、外への接続は一切しません。ホスト名の解決
（HostName / User / IdentityFile）には自分の ssh 設定が効きますが、
コマンドを実行する設定は取得時に明示的に無効化します。
ProxyCommand / ProxyJump、LocalCommand、転送系を切るので、設定の
1行が断片取得をローカルコマンド実行に変える事はありません。
ホスト鍵は通常どおり `known_hosts` で確認し、未知・変更時は
BatchMode のため問い合わせず、名前付きで取得を失敗させます。

往復については、`stats` アクションが系譜へ質問して答えを出し、ペインは
選んだノードをファイルで返します。keifu-tui 0.13.0 以上が入っておれば、
ペインを `q` で閉じた時に選択ノードが JSON 1行
（`{"schema":1,"selected":"<id>","node":{...}}`、権限600）でプラグイン
config ディレクトリのインスタンス別 `selected.<nonce>.json` へ書かれます。
並行ペイン同士で上書きし合う事はありません。起動時に既存の対象ファイルは
削除され、ファイルが無い事が「まだ選択なし」の合図です。SIGKILL の後でも
古い選択は生き残りません。Ctrl-C は `{"schema":1,"selected":null}` を
明示的に書き、古い選択を新しい物と誤読させません。置き場所は
`HERDR_KEIFU_SELECT_OUT`（環境変数またはプラグイン config ファイル）で
1つのパスへ固定でき、`off` で無効化できます。`selected` アクションは
最新の選択ファイルを検証して出し、無い場合・キャンセルの場合・不正な場合も
名前付きで知らせます。keifu-tui 0.13.0 の公開までは npx の版固定は
0.12.0 のままで、ペインは選択返し無しで開き、その旨を stderr へ出します。
版固定は 0.13.0 公開と同時に上げます。詳細は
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

堅牢化の要点: 入力には上限があります（トランスクリプトは冒頭だけ走査、
走査件数、断片の大きさとノード・辺の数とネスト深さ、日付と時刻の範囲）。
出力文字列は文字の白名簿（文字・結合文字・数字・句読点・記号・空白）
を通すので、細工した id やラベルでターミナルへエスケープを注入
できません。自己辺と循環を作る辺は名前付きで落とし、出力順は決定的
です（同じ入力なら同じ JSON）。SQLite は `-wal` ごと私用の一時
ディレクトリへコピーして開きます。その場で読み取り専用に開くと
`-shm`/`-wal` が生まれ、`node:sqlite` の backup API もその場開きが
前提のためです。コピー中に WAL が動いたら再試行し、忙しいままなら
名前付きで stderr に出します（最近のセッションが静かに消える形を
残しません）。コピーは `PRAGMA quick_check` を通す必要があります。
一時ファイルは `mktemp` の権限600、ssh 取得はホスト検証
（オプション注入の拒否）、BatchMode、プロキシ・ローカルコマンドと
転送の無効化、20秒の見張り、8 MiB 上限付きです。

## herdr 無しで試す

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.12.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## やらない事

- build / startup フック無し。導入時に何も実行されません。
- 会話本文もタイトルも保持も出力もしません。構造メタデータのみです。
  エージェントへの書き戻し無し、任意の版固定取得と、明示設定時の
  ssh 断片取得以外のネットワーク呼び出し無し。
- 画面の運転はしません。系譜を見せるだけで、セッションを操作しません。

MIT。[LICENSE](LICENSE) を参照してください。English: [README.md](README.md)。
