#!/usr/bin/env bash
# check-features.sh — Read-only check of one skill repo's feature list.
#
# A feature list (features.json at the root of a skill repo) names every
# feature of the skill once: who it is for, what it asks, which skill files it
# reads, what it produces, how it runs in a web app (content, tool or
# assistant) and how risky it is. A web app is built from that list, so this
# check is what keeps a skill, its install zip and its web app the same. The
# format is .github/schemas/features.schema.json; docs/feature-lists.md is the
# plain-language guide.
#
# For the checkout at <skill-repo-dir> it checks:
#
#   1. Format. features.json follows the schema: required fields, allowed
#      values, patterns, lengths, no unknown fields. The rules are read from
#      the schema file itself, so the schema and this check cannot drift. (A
#      "patternHint" beside a "pattern" in the schema is the plain-language
#      wording this check prints.)
#   2. List rules. No id or command is used twice; every audience a feature
#      names is defined; a choice input has options; a {placeholder} in a
#      prompt names an input of that feature; every path stays inside the
#      repo; a high-risk assistant feature names its reviewer, and has the
#      sign-off recorded before it is marked verified.
#   3. Files. skill_file, every reference, every evals file, every command
#      source and every cover folder exists in the checkout.
#   4. Commands. Every slash command written in backticks in the
#      command_sources files (`/resume`, `/plan [country]`) is a feature or is
#      listed in command_ignore, and every feature command is found there.
#   5. Cover. Every file in the cover folders belongs to a feature (is in
#      some feature's references) or is listed in cover_ignore, so a new
#      module or template cannot be added without a feature.
#   6. Install zip (with --zip). Every reference and every command source is
#      in the zip, so an installed skill and a web assistant built from the
#      zip read the same files. A path resolves as written, or relative to
#      the folder that holds skill_file (the root of the zip).
#   7. App (with --app). The app's built-feature list names only features on
#      the list, has every feature, and really runs each feature the list
#      calls built or verified. A high-risk assistant feature may run at
#      level 3 only with its sign-off recorded.
#
# The app's built-feature list is a JSON file the app build writes:
#
#   { "skill": "access-to-jobs", "features": { "resume": 3, "eligible": 2 } }
#
# The number is the level the feature runs at: 1 a page with a prompt to
# copy, 2 a tool that uses no AI, 3 the assistant. A feature works when it
# runs at the level its mode needs (content 1, tool 2, assistant 3). Parity
# is the share of features that work.
#
# It never writes to the checkout and needs no network.
#
# Usage:
#   ./check-features.sh [--zip <install.zip>] [--app <built-features.json>]
#                       [--report <file>] [--json <file>]
#                       [--file <features.json>] <skill-repo-dir>
#     --zip     also check the install zip
#     --app     also check the app's built-feature list and report parity
#     --report  also write a markdown report (counts + findings)
#     --json    also write the counts as JSON, for the hub to read
#     --file    the feature list, when it is not <skill-repo-dir>/features.json
#
# Output: one line per finding and a count summary through lib-log (JSON rows
# with LOG_FORMAT=json), plus the markdown report on GITHUB_STEP_SUMMARY when
# set. The report opens with  <!-- check-features skill=NAME findings=N -->.
#
# Exit codes: 0 clean, 1 any finding or an input that cannot be read.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib-log.sh"

USAGE="Usage: check-features.sh [--zip <install.zip>] [--app <built-features.json>] [--report <file>] [--json <file>] [--file <features.json>] <skill-repo-dir>"

ZIP=""
APP=""
REPORT=""
JSON_OUT=""
FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --zip)     ZIP="${2:?--zip needs a file}"; shift 2 ;;
    --app)     APP="${2:?--app needs a file}"; shift 2 ;;
    --report)  REPORT="${2:?--report needs a file}"; shift 2 ;;
    --json)    JSON_OUT="${2:?--json needs a file}"; shift 2 ;;
    --file)    FILE="${2:?--file needs a file}"; shift 2 ;;
    -h|--help) echo "$USAGE"; exit 0 ;;
    --*)       echo "Unknown option: $1" >&2; echo "$USAGE" >&2; exit 1 ;;
    *)         break ;;
  esac
done
REPO_DIR="${1:?$USAGE}"
REPO_DIR="${REPO_DIR%/}"
SCHEMA="${FEATURES_SCHEMA:-$SCRIPT_DIR/../schemas/features.schema.json}"
FILE="${FILE:-$REPO_DIR/features.json}"

log_init "check-features"

command -v jq >/dev/null || { log_error "Required tool not found: jq"; exit 1; }
[ -d "$REPO_DIR" ] || { log_error "Not a folder: $REPO_DIR"; exit 1; }
[ -f "$SCHEMA" ] || { log_error "Schema not found: $SCHEMA"; exit 1; }
[ -f "$FILE" ] || { log_error "No feature list at $FILE. Add features.json to the skill repo (see docs/feature-lists.md in the hub)."; exit 1; }
jq empty "$FILE" 2>/dev/null || { log_error "$(basename "$FILE") is not valid JSON"; exit 1; }
[ "$(jq -r 'type' "$FILE")" = "object" ] || { log_error "$(basename "$FILE") must hold one JSON object"; exit 1; }
if [ -n "$ZIP" ]; then
  [ -f "$ZIP" ] || { log_error "Install zip not found: $ZIP"; exit 1; }
  command -v unzip >/dev/null || { log_error "Required tool not found: unzip (needed for --zip)"; exit 1; }
fi
if [ -n "$APP" ]; then
  [ -f "$APP" ] || { log_error "Built-feature list not found: $APP"; exit 1; }
  jq empty "$APP" 2>/dev/null || { log_error "$(basename "$APP") is not valid JSON"; exit 1; }
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
FOUND="$WORK/findings"
: > "$FOUND"

# finding <message> — record one finding and log it as an error.
finding() {
  printf '%s\n' "$1" >> "$FOUND"
  log_error "$1"
}

# Shared jq helpers: safe access to the list, and the test for a path that
# would leave the repo (absolute, a .. segment, a backslash or a drive letter).
read -r -d '' JQ_LIB <<'JQ' || true
def arr: if type == "array" then . else [] end;
def feats: (.features | arr) | to_entries | map(select(.value | type == "object"));
def who($e): "features[\($e.key)]" + (if ($e.value.id | type) == "string" then " (\($e.value.id))" else "" end);
def bad_path: type == "string" and (startswith("/") or test("(^|/)\\.\\.(/|$)") or test("\\\\") or test("^[A-Za-z]:"));
def safe_paths: arr | map(select(type == "string" and length > 0 and (bad_path | not)));
def norm: sub("^(\\./)+"; "") | gsub("/+"; "/") | sub("/$"; "");
def need: if . == "content" then 1 elif . == "tool" then 2 elif . == "assistant" then 3 else 0 end;
def review($e): ($e.value.review | if type == "object" then . else {} end);
def filled: (. // "") | tostring | length > 0;
JQ

# --- 1. format: a small JSON Schema walk, driven by the schema file ----------

read -r -d '' JQ_FORMAT <<'JQ' || true
def at($p): if $p == "" then "features.json" else $p end;
def sub_path($p; $k): if $p == "" then $k else "\($p).\($k)" end;
def check($s; $path; $root):
  . as $v
  | if ($s | type) != "object" then empty
    elif $s["$ref"] != null then
      check($root["$defs"][($s["$ref"] | ltrimstr("#/$defs/"))]; $path; $root)
    else
      ($v | type) as $t
      | ( if $s.type != null then
            ($s.type | if type == "array" then . else [.] end) as $want
            | if any($want[]; . == $t or (. == "integer" and $t == "number" and ($v | floor) == $v))
              then empty
              else "\(at($path)): must be \($want | join(" or ")), not \($t)" end
          else empty end ),
        ( if ($s | has("const")) and $v != $s.const
          then "\(at($path)): must be \($s.const | tojson)" else empty end ),
        ( if $s.enum != null and (any($s.enum[]; . == $v) | not)
          then "\(at($path)): must be one of \($s.enum | map(tostring) | join(", ")), not \($v | tojson)" else empty end ),
        ( if $t == "string" then
            ( if $s.pattern != null and ($v | test($s.pattern) | not)
              then "\(at($path)): \($v | tojson) must be \($s.patternHint // ("in the form " + $s.pattern))" else empty end ),
            ( if $s.minLength != null and ($v | length) < $s.minLength
              then ( if $s.minLength == 1 then "\(at($path)): must not be empty"
                     else "\(at($path)): is shorter than \($s.minLength) characters" end )
              else empty end ),
            ( if $s.maxLength != null and ($v | length) > $s.maxLength
              then "\(at($path)): is longer than \($s.maxLength) characters" else empty end ),
            ( if $s.format == "date" and ($v | test("^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$") | not)
              then "\(at($path)): must be a date like 2026-12-23" else empty end )
          else empty end ),
        ( if $t == "array" then
            ( if $s.minItems != null and ($v | length) < $s.minItems
              then "\(at($path)): needs at least \($s.minItems) item(s)" else empty end ),
            ( if $s.uniqueItems == true and (($v | unique | length) != ($v | length))
              then "\(at($path)): repeats an item" else empty end ),
            ( if $s.items != null then
                $v | to_entries[] | . as $e | $e.value | check($s.items; "\($path)[\($e.key)]"; $root)
              else empty end )
          else empty end ),
        ( if $t == "object" then
            ( ($s.required // [])[] as $k
              | if ($v | has($k)) then empty else "\(at($path)): is missing \"\($k)\"" end ),
            ( if $s.additionalProperties == false then
                ($v | keys_unsorted[]) as $k
                | if (($s.properties // {}) | has($k)) then empty
                  else "\(at($path)): has a field this format does not know, \"\($k)\"" end
              else empty end ),
            ( (($s.properties // {}) | to_entries[]) as $p
              | if ($v | has($p.key)) then ($v[$p.key] | check($p.value; sub_path($path; $p.key); $root)) else empty end )
          else empty end )
    end;
def feature_id($doc; $i):
  ( $doc.features | if type == "array" then .[$i] else null end
    | if type == "object" then .id else null end
    | if type == "string" then . else null end );
. as $doc
| [ check($schema[0]; ""; $schema[0]) ]
| map( . as $m
       | ([$m | match("^features\\[([0-9]+)\\]")] | if length > 0 then (.[0].captures[0].string | tonumber) else null end) as $i
       | if $i == null then $m
         else ( feature_id($doc; $i) as $id
                | if $id == null then $m else ($m | sub("^features\\[[0-9]+\\]"; "features[\($i)] (\($id))")) end )
         end )
| .[]
JQ

log_info "Checking $(basename "$FILE") against $(basename "$SCHEMA")"
jq -r --slurpfile schema "$SCHEMA" "$JQ_FORMAT" "$FILE" > "$WORK/format"
while IFS= read -r line; do
  [ -n "$line" ] && finding "$line"
done < "$WORK/format"

# --- 2. list rules ------------------------------------------------------------

read -r -d '' JQ_RULES <<'JQ' || true
. as $doc
| ( [feats[] | .value.id | select(type == "string")] | group_by(.) | map(select(length > 1) | .[0])[]
    | "id \"\(.)\" is used by more than one feature" ),
  ( [feats[] | .value.command | select(type == "string")] | group_by(.) | map(select(length > 1) | .[0])[]
    | "command \(.) is used by more than one feature" ),
  ( [($doc.audiences | arr)[] | select(type == "object") | .id | select(type == "string")] as $aud
    | ( $aud | group_by(.) | map(select(length > 1) | .[0])[]
        | "audiences: id \"\(.)\" is defined more than once" ),
      ( feats[] as $e
        | ($e.value.audience | arr)[] | select(type == "string") | . as $a
        | select(any($aud[]; . == $a) | not)
        | "\(who($e)): audience \"\($a)\" is not defined in audiences" ) ),
  ( feats[] as $e
    | ($e.value.inputs | arr | map(select(type == "object"))) as $inputs
    | ( $inputs[] | select((.type == "choice" or .type == "multichoice") and ((.options | arr | length) < 2))
        | "\(who($e)): input \"\(.id // "?")\" is a \(.type), so it needs at least two options" ),
      ( [$inputs[] | .id | select(type == "string")] | group_by(.) | map(select(length > 1) | .[0])[]
        | "\(who($e)): input id \"\(.)\" is used more than once" ),
      ( ($e.value.prompt | if type == "string" then . else "" end) as $p
        | [$p | match("\\{([a-z][a-z0-9_]*)\\}"; "g") | .captures[0].string] | unique[] | . as $ph
        | select(any($inputs[]; .id == $ph) | not)
        | "\(who($e)): the prompt uses {\($ph)}, but the feature has no input with that id" ),
      ( (($e.value.references | arr) + ($e.value.evals | arr))[] | select(bad_path)
        | "\(who($e)): \(tojson) must be a path inside the repo" ),
      ( if $e.value.mode == "assistant" and $e.value.risk == "high" then
          ( if (review($e).role | filled) then empty
            else "\(who($e)): a high-risk assistant feature must name its reviewer in review.role" end ),
          ( if $e.value.status == "verified" and (((review($e).signed_by | filled) and (review($e).signed_on | filled)) | not)
            then "\(who($e)): a high-risk assistant feature cannot be verified until review.signed_by and review.signed_on are filled"
            else empty end )
        else empty end ) ),
  ( (($doc.command_sources | arr) + ($doc.cover | arr) + ($doc.cover_ignore | arr) + [$doc.skill_file])[]
    | select(bad_path) | "\(tojson) must be a path inside the repo" )
JQ

jq -r "$JQ_LIB $JQ_RULES" "$FILE" > "$WORK/rules"
while IFS= read -r line; do
  [ -n "$line" ] && finding "$line"
done < "$WORK/rules"

# --- 3. files -----------------------------------------------------------------

SKILL_FILE=$(jq -r "$JQ_LIB"' [.skill_file] | safe_paths | (.[0] // "SKILL.md") | norm' "$FILE")
[ -f "$REPO_DIR/$SKILL_FILE" ] || finding "skill_file: $SKILL_FILE is not in the repo"

# One "path<TAB>feature ids" row per distinct reference, and the same for evals
# (the part of an evals entry after # is a case id, not part of the path).
jq -r "$JQ_LIB"' [feats[] | .value as $f | ($f.references | safe_paths)[] | {p: norm, id: ($f.id | if type == "string" then . else "?" end)}]
  | group_by(.p)[] | "\(.[0].p)\t\(map(.id) | unique | join(", "))"' "$FILE" > "$WORK/refs"
jq -r "$JQ_LIB"' [feats[] | .value as $f | ($f.evals | safe_paths)[] | {p: (sub("#.*$"; "") | norm), id: ($f.id | if type == "string" then . else "?" end)}]
  | group_by(.p)[] | "\(.[0].p)\t\(map(.id) | unique | join(", "))"' "$FILE" > "$WORK/evals"
jq -r "$JQ_LIB"' (.command_sources | safe_paths)[] | norm' "$FILE" > "$WORK/sources"
jq -r "$JQ_LIB"' (.command_ignore | arr)[] | strings' "$FILE" | LC_ALL=C sort -u > "$WORK/cmd_ignore"
jq -r "$JQ_LIB"' (.cover | safe_paths)[] | norm' "$FILE" > "$WORK/cover"
jq -r "$JQ_LIB"' (.cover_ignore | safe_paths)[] | norm' "$FILE" > "$WORK/cover_ignore"

: > "$WORK/refs_present"
while IFS=$'\t' read -r path ids; do
  [ -n "$path" ] || continue
  if [ -f "$REPO_DIR/$path" ]; then
    printf '%s\t%s\n' "$path" "$ids" >> "$WORK/refs_present"
  else
    finding "references: $path is not in the repo (used by: $ids)"
  fi
done < "$WORK/refs"
while IFS=$'\t' read -r path ids; do
  [ -n "$path" ] || continue
  [ -f "$REPO_DIR/$path" ] || finding "evals: $path is not in the repo (used by: $ids)"
done < "$WORK/evals"

# --- 4. commands --------------------------------------------------------------

# extract_commands <file> — every slash command written in backticks: the span
# must start with /name and go on with nothing, a space, [ or < (arguments).
# A path such as `/v1/health` is not a command.
extract_commands() {
  { grep -oE '`/[a-z][a-z0-9-]*[^`]*`' "$1" || true; } |
    awk '{
      t = substr($0, 2, length($0) - 2)
      if (match(t, /^\/[a-z][a-z0-9-]*/)) {
        cmd = substr(t, 1, RLENGTH); rest = substr(t, RLENGTH + 1)
        if (rest == "" || rest ~ /^[ \[<]/) print cmd
      }
    }'
}

jq -r "$JQ_LIB"' feats[] | select(.value.command | type == "string") | "\(.value.command)\t\(who(.))"' "$FILE" > "$WORK/cmd_rows"
cut -f1 "$WORK/cmd_rows" | LC_ALL=C sort -u > "$WORK/cmd_list"
LC_ALL=C sort -u "$WORK/cmd_list" "$WORK/cmd_ignore" > "$WORK/cmd_known"
COMMANDS_LISTED=$(wc -l < "$WORK/cmd_list" | tr -d ' ')
COMMANDS_IN_SOURCES=0
SOURCE_COUNT=$(wc -l < "$WORK/sources" | tr -d ' ')
: > "$WORK/cmd_src"
: > "$WORK/sources_present"

if [ "$SOURCE_COUNT" -gt 0 ]; then
  while IFS= read -r src; do
    [ -n "$src" ] || continue
    if [ ! -f "$REPO_DIR/$src" ]; then
      finding "command_sources: $src is not in the repo"
      continue
    fi
    printf '%s\n' "$src" >> "$WORK/sources_present"
    extract_commands "$REPO_DIR/$src" | LC_ALL=C sort -u > "$WORK/cmd_one"
    cat "$WORK/cmd_one" >> "$WORK/cmd_src"
    while IFS= read -r cmd; do
      [ -n "$cmd" ] || continue
      finding "commands: $cmd is listed in $src, but no feature has that command (add a feature, or add it to command_ignore)"
    done < <(LC_ALL=C comm -23 "$WORK/cmd_one" "$WORK/cmd_known")
  done < "$WORK/sources"
  LC_ALL=C sort -u "$WORK/cmd_src" -o "$WORK/cmd_src"
  COMMANDS_IN_SOURCES=$(wc -l < "$WORK/cmd_src" | tr -d ' ')
  SOURCES_NAMED=$(paste -sd, "$WORK/sources" | sed 's/,/, /g')
  while IFS=$'\t' read -r cmd who; do
    [ -n "$cmd" ] || continue
    grep -qxF -- "$cmd" "$WORK/cmd_src" || finding "$who: command $cmd is not found in the command sources ($SOURCES_NAMED)"
  done < "$WORK/cmd_rows"
elif [ "$COMMANDS_LISTED" -gt 0 ]; then
  log_info "No command_sources set, so the $COMMANDS_LISTED command(s) on the list are not compared with the skill"
fi

# --- 5. cover -----------------------------------------------------------------

cut -f1 "$WORK/refs" | cat - "$WORK/cover_ignore" | LC_ALL=C sort -u > "$WORK/claimed"
while IFS= read -r dir; do
  [ -n "$dir" ] || continue
  if [ ! -d "$REPO_DIR/$dir" ]; then
    finding "cover: $dir is not a folder in the repo"
    continue
  fi
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    grep -qxF -- "$f" "$WORK/claimed" || finding "cover: $f belongs to no feature (add it to a feature's references, or to cover_ignore)"
  done < <(cd "$REPO_DIR" && find "./$dir" -type f ! -name '.*' | sed 's#^\./##' | LC_ALL=C sort)
done < "$WORK/cover"

# --- 6. install zip -----------------------------------------------------------

ZIP_CHECKED=false
if [ -n "$ZIP" ]; then
  if unzip -Z1 "$ZIP" > "$WORK/zip_all" 2>/dev/null; then
    ZIP_CHECKED=true
    # claude.ai install zips hold one top-level folder; a flat zip has SKILL.md at the top.
    if grep -qxF 'SKILL.md' "$WORK/zip_all"; then
      grep -v '/$' "$WORK/zip_all" | LC_ALL=C sort -u > "$WORK/zip_files" || true
    else
      grep -v '/$' "$WORK/zip_all" | sed -E 's#^[^/]+/##' | LC_ALL=C sort -u > "$WORK/zip_files" || true
    fi
    SKILL_DIR=$(dirname "$SKILL_FILE")
    PREFIX=""
    [ "$SKILL_DIR" != "." ] && PREFIX="$SKILL_DIR/"

    # in_zip <repo-path> — as written, or relative to the folder that holds skill_file.
    in_zip() {
      grep -qxF -- "$1" "$WORK/zip_files" && return 0
      if [ -n "$PREFIX" ] && [ "${1#"$PREFIX"}" != "$1" ]; then
        grep -qxF -- "${1#"$PREFIX"}" "$WORK/zip_files" && return 0
      fi
      return 1
    }

    while IFS=$'\t' read -r path ids; do
      [ -n "$path" ] || continue
      in_zip "$path" || finding "install zip: $path is not in the zip, so an installed skill cannot read it (used by: $ids)"
    done < "$WORK/refs_present"
    while IFS= read -r src; do
      [ -n "$src" ] || continue
      [ "$src" = "$SKILL_FILE" ] && continue
      if ! in_zip "$src"; then
        n=$(extract_commands "$REPO_DIR/$src" | LC_ALL=C sort -u | wc -l | tr -d ' ')
        finding "install zip: command source $src is not in the zip, so an installed skill does not carry its $n slash command(s)"
      fi
    done < "$WORK/sources_present"
  else
    finding "install zip: $(basename "$ZIP") cannot be read as a zip"
  fi
fi

# --- 7. app -------------------------------------------------------------------

read -r -d '' JQ_APP <<'JQ' || true
. as $doc
| $app[0] as $a
| if ($a | type) != "object" or (($a.features | type) != "object") then
    "app: the built-feature list must be an object with a \"features\" object (feature id to level 1, 2 or 3)"
  else
    ( if ($a.skill | type) == "string" and ($doc.skill | type) == "string" and $a.skill != $doc.skill
      then "app: the built-feature list is for \($a.skill), but this feature list is for \($doc.skill)" else empty end ),
    ( [feats[] | .value.id | select(type == "string")] as $ids
      | ( $a.features | keys_unsorted[] | . as $k | select(any($ids[]; . == $k) | not)
          | "app: \"\($k)\" is in the app but not on the feature list" ),
        ( $a.features | to_entries[] | select((.value == 1 or .value == 2 or .value == 3) | not)
          | "app: \"\(.key)\" has level \(.value | tojson); a level is 1, 2 or 3" ) ),
    ( feats[] as $e
      | select(($e.value.id | type) == "string")
      | ($a.features[$e.value.id]) as $lvl
      | ($e.value.mode | need) as $need
      | if $lvl == null then "\(who($e)): is not in the app"
        elif ($lvl == 1 or $lvl == 2 or $lvl == 3) | not then empty
        else
          ( if ($e.value.status == "built" or $e.value.status == "verified") and $need > 0 and $lvl < $need
            then "\(who($e)): is marked \($e.value.status), but the app runs it at level \($lvl); a feature with mode \($e.value.mode) needs level \($need)"
            else empty end ),
          ( if $e.value.mode == "assistant" and $e.value.risk == "high" and $lvl == 3
               and (((review($e).signed_by | filled) and (review($e).signed_on | filled)) | not)
            then "\(who($e)): the app runs this high-risk feature through the assistant, but review.signed_by and review.signed_on are not filled"
            else empty end )
        end )
  end
JQ

APP_CHECKED=false
if [ -n "$APP" ]; then
  APP_CHECKED=true
  jq -r --slurpfile app "$APP" "$JQ_LIB $JQ_APP" "$FILE" > "$WORK/app"
  while IFS= read -r line; do
    [ -n "$line" ] && finding "$line"
  done < "$WORK/app"
fi

# --- summary ------------------------------------------------------------------

FINDINGS=$(wc -l < "$FOUND" | tr -d ' ')

read -r -d '' JQ_SUMMARY <<'JQ' || true
. as $doc
| [feats[] | .value] as $f
| (if $app_checked then ($app[0] | if type == "object" and ((.features | type) == "object") then .features else {} end) else {} end) as $levels
| { skill: ($doc.skill | if type == "string" then . else "" end),
    format: $doc.format,
    updated: ($doc.updated | if type == "string" then . else "" end),
    features: ($f | length),
    by_mode: { content: ([$f[] | select(.mode == "content")] | length),
               tool: ([$f[] | select(.mode == "tool")] | length),
               assistant: ([$f[] | select(.mode == "assistant")] | length) },
    by_risk: { low: ([$f[] | select(.risk == "low")] | length),
               medium: ([$f[] | select(.risk == "medium")] | length),
               high: ([$f[] | select(.risk == "high")] | length) },
    by_status: { planned: ([$f[] | select(.status == "planned")] | length),
                 built: ([$f[] | select(.status == "built")] | length),
                 verified: ([$f[] | select(.status == "verified")] | length) },
    commands: { listed: $commands_listed, in_sources: $commands_in_sources },
    zip_checked: $zip_checked,
    app: ( if $app_checked then
             ([$f[] | select((.id | type) == "string") | select(($levels[.id] // 0) >= 1)] | length) as $in_app
             | ([$f[] | select((.id | type) == "string") | select((.mode | need) > 0 and (($levels[.id] // 0) >= (.mode | need)))] | length) as $working
             | { checked: true, in_app: $in_app, working: $working,
                 parity: (if ($f | length) > 0 then (($working * 100 / ($f | length)) | floor) else 0 end) }
           else { checked: false } end ),
    findings: $findings }
JQ

if [ "$APP_CHECKED" = true ]; then APP_FOR_JQ="$APP"; else APP_FOR_JQ="$WORK/no-app.json"; echo '{}' > "$APP_FOR_JQ"; fi
jq --slurpfile app "$APP_FOR_JQ" \
   --argjson app_checked "$APP_CHECKED" --argjson zip_checked "$ZIP_CHECKED" \
   --argjson commands_listed "$COMMANDS_LISTED" --argjson commands_in_sources "$COMMANDS_IN_SOURCES" \
   --argjson findings "$FINDINGS" \
   "$JQ_LIB $JQ_SUMMARY" "$FILE" > "$WORK/summary.json"

SKILL_NAME=$(jq -r '.skill' "$WORK/summary.json")
TOTAL=$(jq -r '.features' "$WORK/summary.json")
MARKED=$(jq -r '.by_status.built + .by_status.verified' "$WORK/summary.json")

log_info "Features: $TOTAL ($(jq -r '"content \(.by_mode.content), tool \(.by_mode.tool), assistant \(.by_mode.assistant)"' "$WORK/summary.json"))"
log_info "Marked built or verified: $MARKED of $TOTAL"
[ "$SOURCE_COUNT" -gt 0 ] && log_info "Slash commands: $COMMANDS_LISTED on the list, $COMMANDS_IN_SOURCES in the command sources"
[ "$ZIP_CHECKED" = true ] && log_info "Install zip: checked"
if [ "$APP_CHECKED" = true ]; then
  log_info "Working in the app: $(jq -r '"\(.app.working) of \(.features) (\(.app.parity)%)"' "$WORK/summary.json")"
fi

render_report() {
  echo "<!-- check-features skill=$SKILL_NAME findings=$FINDINGS -->"
  echo "## Feature list check: ${SKILL_NAME:-unknown}"
  echo ""
  echo "| What | Count |"
  echo "|:-----|------:|"
  jq -r '
    "| Features | \(.features) |",
    "| Content, tool, assistant | \(.by_mode.content), \(.by_mode.tool), \(.by_mode.assistant) |",
    "| Low, medium, high risk | \(.by_risk.low), \(.by_risk.medium), \(.by_risk.high) |",
    "| Marked built or verified | \(.by_status.built + .by_status.verified) |",
    "| Slash commands on the list | \(.commands.listed) |",
    (if .app.checked then "| In the app | \(.app.in_app) |", "| Working in the app | \(.app.working) (\(.app.parity)%) |" else empty end),
    "| Install zip checked | \(if .zip_checked then "yes" else "no" end) |",
    "| Findings | \(.findings) |"
  ' "$WORK/summary.json"
  echo ""
  if [ "$FINDINGS" -gt 0 ]; then
    echo "### Findings"
    echo ""
    while IFS= read -r line; do
      echo "- $(escape_md "$line")"
    done < "$FOUND"
    echo ""
    echo "Fix the feature list or the skill, then run the check again. The guide is docs/feature-lists.md in the hub repo."
    echo ""
  fi
}

render_report > "$WORK/report.md"
[ -n "$REPORT" ] && cp "$WORK/report.md" "$REPORT"
[ -n "$JSON_OUT" ] && cp "$WORK/summary.json" "$JSON_OUT"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$WORK/report.md" >> "$GITHUB_STEP_SUMMARY"

log_summary

if [ "$FINDINGS" -gt 0 ]; then
  log_error "$FINDINGS finding(s) in the feature list for ${SKILL_NAME:-this skill}"
  exit 1
fi
log_success "Feature list for $SKILL_NAME is clean"
