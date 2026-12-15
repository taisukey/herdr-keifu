# Shared entrypoint logic for open-keifu.sh and stats.sh. Sourced, not
# executed. POSIX sh.
#
# Configuration: environment variables win. When a variable is unset,
# it may come from $HERDR_PLUGIN_CONFIG_DIR/config (herdr sets
# HERDR_PLUGIN_CONFIG_DIR for plugin processes; the fallback path is
# ~/.config/herdr/plugins/config/taisukey.keifu-lineage/config).
# The file is parsed as literal KEY=VALUE lines against a whitelist;
# it is never sourced or evaluated, so it cannot run code. Only the
# keys below are honoured. HERDR_KEIFU_HERMES_REMOTE_CMD is deliberately
# env-only: it is a command, and commands do not belong in a data file.
#
# Example config:
#   HERDR_KEIFU_HERMES_SSH=mx

hk_load_config() {
  _hk_cfg="${HERDR_PLUGIN_CONFIG_DIR:-$HOME/.config/herdr/plugins/config/taisukey.keifu-lineage}/config"
  [ -f "$_hk_cfg" ] || return 0
  while IFS= read -r _hk_line || [ -n "$_hk_line" ]; do
    case "$_hk_line" in
      ''|'#'*) continue ;;
      *=*) ;;
      *) continue ;;
    esac
    _hk_key=${_hk_line%%=*}
    _hk_val=${_hk_line#*=}
    # Strip a trailing CR (CRLF file) and surrounding blanks.
    _hk_val=$(printf '%s' "$_hk_val" | tr -d '\r')
    case "$_hk_val" in
      *[![:print:]]*) continue ;;  # control characters: refuse the line
    esac
    case "$_hk_key" in
      HERDR_KEIFU_HERMES_SSH|HERDR_KEIFU_LIMIT|HERDR_KEIFU_NO_FETCH|\
      HERDR_KEIFU_CLAUDE_DIR|HERDR_KEIFU_OPENCODE_DB|HERDR_KEIFU_GEMINI_DIR|\
      HERDR_KEIFU_CODEX_DIR|HERDR_KEIFU_COPILOT_DIR|HERDR_KEIFU_HERMES_DB|\
      HERDR_KEIFU_SELECT_OUT)
        # Environment wins; config only fills unset/empty variables.
        # The eval strings reference the value by name only; the value
        # itself is never re-parsed, so $(...) in it stays inert text.
        eval "_hk_cur=\${$_hk_key:-}"
        if [ -z "$_hk_cur" ]; then
          eval "$_hk_key=\$_hk_val"
          eval "export $_hk_key"
        fi
        ;;
      *) ;;  # not whitelisted: ignore
    esac
  done < "$_hk_cfg"
}

# Fetch the remote Hermes fragment into $1 when HERDR_KEIFU_HERMES_SSH
# is set. Returns 0 and exports HERDR_KEIFU_REMOTE_JSON on success;
# returns 1 (named on stderr) otherwise. Default off: without the
# variable no outbound connection is made.
# Bounds: host validated (no ssh option injection), BatchMode,
# 5 s connect timeout, 20 s overall watchdog, 8 MiB output cap.
# The user's ssh config still applies for HostName/User/IdentityFile
# (that is how a host alias like "mx" resolves), but command-executing
# config is explicitly disabled on the command line, which ssh reads
# before the config file: ProxyCommand/ProxyJump (a config entry must
# not turn a fragment fetch into running a local command),
# LocalCommand, and port/agent/X11 forwarding. Host-key checking is
# left to the user's known_hosts with BatchMode semantics: an unknown
# or changed host key fails the fetch by name instead of prompting.
hk_fetch_remote() {
  _hk_dest=$1
  [ -n "${HERDR_KEIFU_HERMES_SSH:-}" ] || return 1
  case "$HERDR_KEIFU_HERMES_SSH" in
    -*|*[!A-Za-z0-9._@-]*)
      echo "herdr-keifu: refusing HERDR_KEIFU_HERMES_SSH value (not a plain ssh host)" >&2
      return 1 ;;
  esac
  _hk_cmd="${HERDR_KEIFU_HERMES_REMOTE_CMD:-node \"\$HOME/herdr-keifu/bin/gen-sessions.mjs\" --only hermes}"
  # ssh in the background with a watchdog: ConnectTimeout only bounds
  # connecting, a hung remote command must not hang the pane. The ssh
  # pid is recorded so the watchdog can kill ssh itself, not just head.
  _hk_pidfile="$_hk_dest.pid"
  { ssh -o BatchMode=yes -o ConnectTimeout=5 \
        -o ServerAliveInterval=5 -o ServerAliveCountMax=2 \
        -o ProxyCommand=none -o ProxyJump=none \
        -o PermitLocalCommand=no -o LocalCommand=none \
        -o ClearAllForwardings=yes -o ForwardAgent=no -o ForwardX11=no \
        -- "$HERDR_KEIFU_HERMES_SSH" "$_hk_cmd" 2>/dev/null &
    echo $! > "$_hk_pidfile"
    wait $!
  } | head -c 8388609 > "$_hk_dest" &
  _hk_pid=$!
  ( trap 'kill $! 2>/dev/null; exit 0' TERM
    sleep 20 &
    wait $!
    kill "$_hk_pid" 2>/dev/null
    [ -f "$_hk_pidfile" ] && kill "$(cat "$_hk_pidfile")" 2>/dev/null
  ) &
  _hk_watch=$!
  wait "$_hk_pid" 2>/dev/null
  kill "$_hk_watch" 2>/dev/null
  wait "$_hk_watch" 2>/dev/null
  rm -f "$_hk_pidfile"
  _hk_size=$(wc -c < "$_hk_dest" | tr -d ' ')
  if [ "$_hk_size" -gt 8388608 ]; then
    echo "herdr-keifu: skipping remote hermes fragment from $HERDR_KEIFU_HERMES_SSH (over 8 MiB)" >&2
    rm -f "$_hk_dest"
    return 1
  fi
  if [ ! -s "$_hk_dest" ]; then
    echo "herdr-keifu: skipping remote hermes fragment from $HERDR_KEIFU_HERMES_SSH (fetch failed)" >&2
    rm -f "$_hk_dest"
    return 1
  fi
  HERDR_KEIFU_REMOTE_JSON="$_hk_dest"
  export HERDR_KEIFU_REMOTE_JSON
  return 0
}

# Run keifu-tui on $1, extra args after. Pinned npx fetch, refusable.
hk_run_keifu() {
  if command -v keifu-tui >/dev/null 2>&1; then
    keifu-tui "$@"
  elif [ "${HERDR_KEIFU_NO_FETCH:-}" = "1" ]; then
    echo "herdr-keifu: keifu-tui not found and HERDR_KEIFU_NO_FETCH=1; install @taisukey/keifu-tui@0.12.0 yourself" >&2
    return 1
  else
    echo "herdr-keifu: keifu-tui not found; fetching pinned @taisukey/keifu-tui@0.12.0 via npx (set HERDR_KEIFU_NO_FETCH=1 to refuse)" >&2
    npx -y @taisukey/keifu-tui@0.12.0 "$@"
  fi
}

# Where the pane's selection lands (round-trip). Default: a
# per-instance file selected.<nonce>.json in the plugin config dir,
# so parallel panes never overwrite each other's selection; the
# selected action reads the newest one. HERDR_KEIFU_SELECT_OUT (env
# or config file) overrides with one exact path (sharing that path
# between panes is then the user's choice); "off" disables.
hk_select_out_dir() {
  printf '%s\n' "${HERDR_PLUGIN_CONFIG_DIR:-$HOME/.config/herdr/plugins/config/taisukey.keifu-lineage}"
}
hk_select_out_path() {
  case "${HERDR_KEIFU_SELECT_OUT:-}" in
    off) return 1 ;;
    "")
      _hk_nonce=$(od -An -N6 -tx1 /dev/urandom 2>/dev/null | tr -d ' \n')
      [ -n "$_hk_nonce" ] || _hk_nonce="$$-$(date +%s)"
      printf '%s\n' "$(hk_select_out_dir)/selected.$_hk_nonce.json" ;;
    *) printf '%s\n' "$HERDR_KEIFU_SELECT_OUT" ;;
  esac
}

# Selection-out needs keifu-tui >= 0.13.0. Until that is published the
# pinned npx fetch is 0.12.0, which would refuse the flag, so the pane
# passes --select-out only when the installed binary is new enough.
# Gate on --version semver (a contract), not --help text (wording can
# change); --help grep stays as fallback for unparsable versions.
# When the pin moves to 0.13.0, drop this gate for the npx path.
hk_keifu_supports_select_out() {
  command -v keifu-tui >/dev/null 2>&1 || return 1
  _hk_ver=$(keifu-tui --version 2>/dev/null | sed -n 's/.*\([0-9][0-9]*\)\.\([0-9][0-9]*\)\.\([0-9][0-9]*\).*/\1 \2 \3/p' | head -n 1)
  if [ -n "$_hk_ver" ]; then
    set -- $_hk_ver
    [ "$1" -gt 0 ] && return 0
    [ "$2" -ge 13 ] && return 0
    return 1
  fi
  keifu-tui --help 2>/dev/null | grep -q -- '--select-out'
}
