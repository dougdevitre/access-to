#!/usr/bin/env bash
# model-conformance.sh — Read-only scan for Claude model names that differ
# from the shared setting in .github/config/models.json.
#
# Every Access To app and service should call the same Claude models, so cost,
# quality and a model's end date are handled once. The shared setting names
# one model per job ("answers", "checks"). This scan finds every Claude model
# name written in a repo's files and reports the ones that are not in the
# setting. It is a scan, not a judgement: it reports what the files contain,
# and it never changes a child repo.
#
# Two ways to run it:
#
#   1. Every public repo in repos.json (the hub excepted), through `gh api`:
#        ./model-conformance.sh [--report <file>] [repos-file]
#      One request for the repo, one for an archive of its default branch.
#      A repo marked "visibility": "private" in repos.json, or private on
#      GitHub, is never downloaded and never described, because this report
#      goes into a public issue. It is listed under "Not reported here".
#
#   2. One checkout on disk, with no network (a repo's own CI, or a private
#      repo):
#        ./model-conformance.sh --checkout <folder> [--repo <name>] [--report <file>]
#      --repo defaults to the folder's name. It selects the exceptions.
#
# What counts as a model name: "claude-", then a family from the setting's
# "families" list and a version (claude-sonnet-5-6, claude-opus-4-20250514),
# or the older order (claude-3-5-sonnet-20241022). "claude-code", or
# "claude-sonnet" with no version, is not one.
#
# Each name found is one of:
#   shared     a model in the setting, or a dated snapshot of one
#   allowed    the setting has an exception for this repo, model and path
#   different  anything else: a finding
#
# Files skipped: binary files, symlinks, .git/, node_modules/, and any path
# that matches "ignore_paths" (shell patterns; "*" also matches "/").
#
# The shared models end too. From "warn_days" before a role's
# "retires_no_sooner_than", way 1 reports that role as a finding, so its
# replacement is chosen and tested before requests start to fail. Way 2 does
# not: a child repo's CI should not fail on a date it cannot change.
# MODEL_CONFORMANCE_TODAY=YYYY-MM-DD replaces today's date (for tests).
#
# Output: a table through lib-log (one JSON row per repo with LOG_FORMAT=json),
# plus the markdown report on GITHUB_STEP_SUMMARY when set. The report opens
# with  <!-- model-conformance findings=N errors=N skipped=N private=N -->
# for workflows.
#
# Exit codes: 0 clean (private and skipped repos allowed), 1 any finding, or
# any repo that should have been readable could not be read.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib-log.sh"

log_init "model-conformance"

REPORT=""
CHECKOUT=""
REPO_NAME=""
while [ $# -gt 0 ]; do
  case "$1" in
    --report) REPORT="${2:?--report needs a file}"; shift 2 ;;
    --checkout) CHECKOUT="${2:?--checkout needs a folder}"; shift 2 ;;
    --repo) REPO_NAME="${2:?--repo needs a name}"; shift 2 ;;
    --*) log_error "Unknown option: $1"; exit 1 ;;
    *) break ;;
  esac
done
REPOS_FILE="${1:-$SCRIPT_DIR/../config/repos.json}"
CONFIG="${MODEL_CONFORMANCE_CONFIG:-$SCRIPT_DIR/../config/models.json}"
TODAY="${MODEL_CONFORMANCE_TODAY:-$(date -u '+%Y-%m-%d')}"

[ -f "$CONFIG" ] || { log_error "Config not found: $CONFIG"; exit 1; }
TOOLS="jq grep tar"
if [ -n "$CHECKOUT" ]; then
  [ -d "$CHECKOUT" ] || { log_error "Checkout folder not found: $CHECKOUT"; exit 1; }
else
  [ -f "$REPOS_FILE" ] || { log_error "Repos config not found: $REPOS_FILE"; exit 1; }
  TOOLS="gh $TOOLS"
fi
for tool in $TOOLS; do
  command -v "$tool" >/dev/null || { log_error "Required tool not found: $tool"; exit 1; }
done
[[ "$TODAY" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { log_error "MODEL_CONFORMANCE_TODAY must be YYYY-MM-DD, got: $TODAY"; exit 1; }

# The config must be valid and carry everything the scan reads: a typo here
# would otherwise pass every repo, or flag every one.
if ! jq -e '
    (.roles | type == "object" and length > 0)
    and all(.roles[];
            type == "object"
            and (.model | type == "string" and test("^claude-[a-z0-9-]+$"))
            and ((.use // "") | type == "string")
            and ((.retires_no_sooner_than // "2000-01-01") | type == "string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")
                 and ((. + "T00:00:00Z") | fromdateiso8601 | type == "number")))
    and (.families | type == "array" and length > 0 and all(.[]; type == "string" and test("^[a-z]+$")))
    and ((.ignore_paths // []) | type == "array" and all(.[]; type == "string" and length > 0))
    and ((.exceptions // []) | type == "array"
         and all(.[]; type == "object"
                      and all(.repo, .model, .reason; type == "string" and length > 0)
                      and ((.path // "*") | type == "string" and length > 0)))
    and ((.warn_days // 90) | type == "number" and . >= 0 and . == floor)
  ' "$CONFIG" >/dev/null 2>&1; then
  log_error "Invalid config: $CONFIG (needs roles, each with a model like claude-sonnet-5-6 and an optional retires_no_sooner_than date as YYYY-MM-DD; a non-empty families list of lowercase names; optional ignore_paths; optional exceptions, each with repo, model and reason; optional warn_days, a whole number)"
  exit 1
fi

# One pattern for every model name, built from the families in the config.
#   older order: claude-3-5-sonnet-20241022, claude-3-opus-latest
#   newer order: claude-sonnet-5-6, claude-opus-4-20250514, claude-mythos-preview
FAMILY="($(jq -r '.families | join("|")' "$CONFIG"))"
MODEL_RE="claude-(([0-9]+-){1,2}${FAMILY}(-[0-9]+|-latest)?|${FAMILY}((-[0-9]+)+(-latest)?|-preview))"

# A model in the config that the pattern cannot find would never be seen in a
# repo either, so a misspelled family or model stops the scan here.
while IFS= read -r M; do
  grep -qxE -- "$MODEL_RE" <<<"$M" || { log_error "Invalid config: \"$M\" is not a model name this scan can find (check its spelling and the families list)"; exit 1; }
done < <(jq -r '.roles[].model, ((.exceptions // [])[].model)' "$CONFIG")

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
RESULTS="$WORK/results.jsonl"
: > "$RESULTS"
: > "$WORK/used-exceptions"
jq -r '.roles[].model' "$CONFIG" | sort -u > "$WORK/shared"
jq -r '(.ignore_paths // [])[]' "$CONFIG" > "$WORK/ignore"
jq -r '(.exceptions // []) | to_entries[] | [.key, .value.repo, .value.model, (.value.path // "*")] | @tsv' "$CONFIG" > "$WORK/exceptions"

FINDINGS=0
ERRORS=0
SKIPPED=0
PRIVATE=0

# --- fetch layer: the only place that talks to GitHub ------------------------

api() { gh api "$1"; }

# fetch_tree <repo> <branch> <dest> — the branch's files, unpacked into dest.
# GitHub's archive holds one top folder; it is dropped.
fetch_tree() {
  mkdir -p "$3"
  api "repos/$OWNER/$1/tarball/$2" > "$WORK/$1.tar.gz" || return 1
  tar -xzf "$WORK/$1.tar.gz" -C "$3" --strip-components=1 --no-same-owner || return 1
  rm -f "$WORK/$1.tar.gz"
}

# --- the scan ----------------------------------------------------------------

# ignored <path> — true when the path matches an ignore_paths pattern.
ignored() {
  local p
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    # shellcheck disable=SC2254  # the pattern is meant to be a pattern
    case "$1" in $p) return 0 ;; esac
  done < "$WORK/ignore"
  return 1
}

# is_shared <model> — true for a model in the setting or a dated snapshot of one.
is_shared() {
  local m
  while IFS= read -r m; do
    [ "$1" = "$m" ] && return 0
    [[ "$1" =~ ^${m}-[0-9]{8}$ ]] && return 0
  done < "$WORK/shared"
  return 1
}

# exception_for <repo> <path> <model> — prints the index of the first
# exception that covers this name; returns 1 when none does.
exception_for() {
  local idx r m p
  while IFS=$'\t' read -r idx r m p; do
    [ "$r" = "$1" ] && [ "$m" = "$3" ] || continue
    # shellcheck disable=SC2254
    case "$2" in $p) echo "$idx"; return 0 ;; esac
  done < "$WORK/exceptions"
  return 1
}

# scan_tree <repo> <dir> — prints the repo's result JSON. grep -r does not
# follow symlinks inside the tree, and -I leaves binary files out.
scan_tree() {
  local repo="$1" dir="$2" hits="$WORK/hits.tsv" row path line model kind idx
  : > "$hits"
  while IFS= read -r row; do
    model="${row##*:}"; row="${row%:*}"
    line="${row##*:}"; path="${row%:*}"; path="${path#./}"
    [[ "$line" =~ ^[0-9]+$ ]] || continue
    ignored "$path" && continue
    idx=""
    if is_shared "$model"; then kind="shared"
    elif idx=$(exception_for "$repo" "$path" "$model"); then kind="allowed"; echo "$idx" >> "$WORK/used-exceptions"
    else kind="different"; fi
    printf '%s\t%s\t%s\t%s\t%s\n' "${path//$'\t'/ }" "$line" "$model" "$kind" "$idx" >> "$hits"
  done < <(cd "$dir" && grep -rInoE --exclude-dir=.git --exclude-dir=node_modules -e "$MODEL_RE" . 2>/dev/null || true)
  jq -Rsc --arg r "$repo" '
    [split("\n")[] | select(length > 0) | split("\t")
     | {path: .[0], line: (.[1] | tonumber), model: .[2], kind: .[3]}
       + (if (.[4] // "") != "" then {exception: (.[4] | tonumber)} else {} end)]
    | sort_by(.path, .line, .model) as $h
    | {repo: $r,
       status: (if any($h[]; .kind == "different") then "findings" else "ok" end),
       found: ($h | length),
       shared: ([$h[] | select(.kind == "shared")] | length),
       allowed: ([$h[] | select(.kind == "allowed")] | length),
       different: ([$h[] | select(.kind == "different")] | length),
       models: ([$h[].model] | unique),
       hits: [$h[] | select(.kind != "shared")]}' "$hits"
}

# record <result-json> — log one scanned repo and keep its row.
record() {
  local s
  s=$(jq -r '.status' <<<"$1")
  log_action "scan" "$(jq -r '.repo' <<<"$1")" "$s" "$(jq -r '"\(.found) model name(s): \(.shared) shared, \(.allowed) allowed, \(.different) different"' <<<"$1")"
  [ "$s" = "ok" ] || FINDINGS=$((FINDINGS + 1))
  echo "$1" >> "$RESULTS"
}

# --- main --------------------------------------------------------------------

if [ -n "$CHECKOUT" ]; then
  REPOS=("${REPO_NAME:-$(basename "$(cd "$CHECKOUT" && pwd)")}")
  log_info "Scanning the checkout at $CHECKOUT as ${REPOS[0]} (read-only, no network)"
  R=$(scan_tree "${REPOS[0]}" "$CHECKOUT")
  record "$R"
else
  OWNER=$(jq -r '.owner' "$REPOS_FILE")
  mapfile -t REPOS < <(jq -r '.repos[] | select(type == "object" and .role != "hub") | .name' "$REPOS_FILE")
  log_info "Scanning ${#REPOS[@]} repos under $OWNER (read-only)"
  for REPO in "${REPOS[@]}"; do
    # The name becomes part of an API path and of a folder under the work dir.
    if ! [[ "$REPO" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
      log_error "Not a repo name in $REPOS_FILE: $REPO"
      ERRORS=$((ERRORS + 1))
      jq -nc '{repo: "(not a repo name)", status: "error"}' >> "$RESULTS"
      continue
    fi
    if [ "$(jq -r --arg n "$REPO" '[.repos[] | select(type == "object" and .name == $n) | .visibility // "public"][0]' "$REPOS_FILE")" = "private" ]; then
      log_action "scan" "$REPO" "private" "not downloaded: this report is public"
      PRIVATE=$((PRIVATE + 1))
      jq -nc --arg r "$REPO" '{repo: $r, status: "private"}' >> "$RESULTS"
      continue
    fi
    if ! META=$(api "repos/$OWNER/$REPO" 2>"$WORK/err"); then
      if grep -q 'HTTP 404' "$WORK/err"; then
        log_warn "$REPO: not readable with this token; skipped"
        SKIPPED=$((SKIPPED + 1))
        jq -nc --arg r "$REPO" '{repo: $r, status: "skipped", note: "not readable with this token"}' >> "$RESULTS"
      else
        log_error "$REPO: could not read repo: $(cat "$WORK/err")"
        ERRORS=$((ERRORS + 1))
        jq -nc --arg r "$REPO" '{repo: $r, status: "error"}' >> "$RESULTS"
      fi
      continue
    fi
    if [ "$(jq -r '.private' <<<"$META")" = "true" ]; then
      log_warn "$REPO: private on GitHub but not marked \"visibility\": \"private\" in repos.json; not downloaded"
      PRIVATE=$((PRIVATE + 1))
      jq -nc --arg r "$REPO" '{repo: $r, status: "private"}' >> "$RESULTS"
      continue
    fi
    BRANCH=$(jq -r '.default_branch' <<<"$META")
    if ! fetch_tree "$REPO" "$BRANCH" "$WORK/tree/$REPO" 2>"$WORK/err"; then
      log_error "$REPO: could not download the $BRANCH branch: $(cat "$WORK/err")"
      ERRORS=$((ERRORS + 1))
      jq -nc --arg r "$REPO" '{repo: $r, status: "error"}' >> "$RESULTS"
      rm -rf "$WORK/tree/$REPO" "$WORK/$REPO.tar.gz"
      continue
    fi
    R=$(scan_tree "$REPO" "$WORK/tree/$REPO")
    record "$R"
    rm -rf "$WORK/tree/$REPO"
  done
fi

# The shared models and their end dates. A role is "due" from warn_days before
# its date; only the all-repos run counts that as a finding.
jq -c --arg t "$TODAY" '
  (.warn_days // 90) as $w
  | .roles | to_entries[]
  | {role: .key, model: .value.model, use: (.value.use // ""), date: (.value.retires_no_sooner_than // null)}
  | if .date then
      . + {days: ((((.date + "T00:00:00Z") | fromdateiso8601) - (($t + "T00:00:00Z") | fromdateiso8601)) / 86400 | floor)}
      | . + {due: (.days <= $w)}
    else . + {days: null, due: false} end' "$CONFIG" > "$WORK/roles.jsonl"
DUE=0
if [ -z "$CHECKOUT" ]; then
  DUE=$(jq -s '[.[] | select(.due)] | length' "$WORK/roles.jsonl")
  FINDINGS=$((FINDINGS + DUE))
  while IFS= read -r ROW; do
    log_warn "$(jq -r '"The shared model for \(.role), \(.model), can be retired from \(.date) (\(if .days >= 0 then "\(.days) day(s) away" else "\(-.days) day(s) ago" end))"' <<<"$ROW")"
  done < <(jq -c 'select(.due)' "$WORK/roles.jsonl")
fi

# Exceptions that covered nothing in a repo this run scanned: the repo was
# fixed, or the exception is misspelled. A note, not a finding.
jq -Rsc '[split("\n")[] | select(length > 0) | tonumber] | unique' "$WORK/used-exceptions" > "$WORK/used.json"
jq -sc '[.[] | select(.status == "ok" or .status == "findings") | .repo]' "$RESULTS" > "$WORK/scanned.json"
jq -c --slurpfile used "$WORK/used.json" --slurpfile scanned "$WORK/scanned.json" '
  (.exceptions // []) | to_entries[]
  | select((.key as $k | $used[0] | index($k)) == null)
  | select(.value.repo as $r | $scanned[0] | index($r))
  | .value' "$CONFIG" > "$WORK/unused.jsonl"

# --- output ------------------------------------------------------------------

if [ "$LOG_FORMAT" = "json" ]; then
  while IFS= read -r row; do
    _log_json "info" "result $(jq -r '.repo' <<<"$row")" "$(jq -c '.' <<<"$row" | sed 's/^{//; s/}$//')"
  done < "$RESULTS"
else
  log_info "$(printf '%-22s %-9s %-6s %-7s %-8s %s' REPO STATUS FOUND SHARED ALLOWED DIFFERENT)"
  while IFS= read -r row; do
    log_info "$(printf '%-22s %-9s %-6s %-7s %-8s %s' \
      "$(jq -r '.repo' <<<"$row")" "$(jq -r '.status' <<<"$row")" "$(jq -r '.found // "-"' <<<"$row")" \
      "$(jq -r '.shared // "-"' <<<"$row")" "$(jq -r '.allowed // "-"' <<<"$row")" "$(jq -r '.different // "-"' <<<"$row")")"
  done < "$RESULTS"
fi

# Paths come from other repos and go into a public issue: keep them inside
# their code span and short.
JQ_SAFE='def safe: gsub("`"; "\u0027") | gsub("[\\r\\n|]"; " ") | .[0:200];'

render_report() {
  echo "<!-- model-conformance findings=$FINDINGS errors=$ERRORS skipped=$SKIPPED private=$PRIVATE -->"
  echo "## Claude model names"
  echo ""
  if [ -n "$CHECKOUT" ]; then
    echo "_Scanned $(date -u '+%Y-%m-%d %H:%M UTC'): one checkout, ${REPOS[0]} (read-only). Shared setting: \`.github/config/models.json\` in the hub._"
  else
    echo "_Scanned $(date -u '+%Y-%m-%d %H:%M UTC') across ${#REPOS[@]} repos (read-only). Shared setting: \`.github/config/models.json\`._"
  fi
  echo ""
  echo "| Job | Shared model | Retires no sooner than |"
  echo "|-----|--------------|------------------------|"
  jq -r --arg checkout "$CHECKOUT" '
    (if .date == null then "not set"
     elif $checkout != "" then .date
     elif .days >= 0 then "\(.date) (\(.days) days away)"
     else "\(.date) (\(-.days) days ago)" end) as $when
    | (if .use != "" then "\(.role): \(.use)" else .role end) as $job
    | "| \($job) | `\(.model)` | \($when) |"' "$WORK/roles.jsonl"
  echo ""
  echo "| Repo | Model names found | Shared | Allowed | Different |"
  echo "|------|-------------------|--------|---------|-----------|"
  jq -r '
    if .status == "private" then "| \(.repo) | not reported here (private) | — | — | — |"
    elif .status == "skipped" then "| \(.repo) | skipped (\(.note)) | — | — | — |"
    elif .status == "error" then "| \(.repo) | error | — | — | — |"
    else "| \(.repo) | \(.found) | \(.shared) | \(.allowed) | \(.different) |"
    end' "$RESULTS"
  echo ""
  if [ "$FINDINGS" -gt 0 ]; then
    echo "### Findings"
    echo ""
    if [ "$DUE" -gt 0 ]; then
      jq -r --arg src "$(jq -r '.source // ""' "$CONFIG")" '
        select(.due)
        | "- The shared model for **\(.role)**, `\(.model)`, can be retired from \(.date), which \(if .days >= 0 then "is \(.days) day(s) away" else "was \(-.days) day(s) ago" end). Check the date\(if $src != "" then " at \($src)" else "" end). If it has moved, update `retires_no_sooner_than` in `.github/config/models.json`. If it has not, choose the replacement, run each app'"'"'s tests and evaluation sets on it, then change the setting."' "$WORK/roles.jsonl"
      echo ""
    fi
    if [ "$(jq -s '[.[] | select(.status == "findings")] | length' "$RESULTS")" -gt 0 ]; then
      echo "Each line below names a model that is not in the shared setting. This is what the files contain, not a judgement of it. The fix is a pull request in that repo that uses the shared model for the job. If the difference is on purpose, add an exception with a reason to \`.github/config/models.json\` in the hub repo instead."
      echo ""
      jq -r "$JQ_SAFE"'
        select(.status == "findings")
        | ([.hits[] | select(.kind == "different")] | group_by([.path, .model])
           | map({path: .[0].path, model: .[0].model, lines: ([.[].line] | unique)})
           | sort_by(.path, .lines[0], .model)) as $g
        | "**\(.repo)**\n",
          ($g[0:25][] | "- `\(.path | safe)` line\(if (.lines | length) > 1 then "s" else "" end) \(.lines | map(tostring) | join(", ")): `\(.model)`"),
          (if ($g | length) > 25 then "- and \(($g | length) - 25) more place(s); run the scan on a checkout for the full list" else empty end),
          ""' "$RESULTS"
    fi
  fi
  if [ "$(jq -s '[.[] | (.allowed // 0)] | add // 0' "$RESULTS")" -gt 0 ]; then
    echo "### Allowed on purpose"
    echo ""
    jq -r --slurpfile cfg "$CONFIG" "$JQ_SAFE"'
      select((.allowed // 0) > 0) | .repo as $r
      | ([.hits[] | select(.kind == "allowed")] | group_by([.path, .model]))[]
      | "- \($r) `\(.[0].path | safe)`: `\(.[0].model)`. \($cfg[0].exceptions[.[0].exception].reason)"' "$RESULTS"
    echo ""
  fi
  if [ -s "$WORK/unused.jsonl" ]; then
    echo "### Exceptions that matched nothing"
    echo ""
    jq -r '"- \(.repo): `\(.model)`\(if .path then " in `\(.path)`" else "" end). The repo no longer names it there; remove the exception from `.github/config/models.json`."' "$WORK/unused.jsonl"
    echo ""
  fi
  if [ "$PRIVATE" -gt 0 ]; then
    echo "### Not reported here"
    echo ""
    jq -r 'select(.status == "private") | "- \(.repo): private"' "$RESULTS"
    echo ""
    echo "This report is public, so private repos are never downloaded for it. Each one can run the scan on its own checkout: \`model-conformance.sh --checkout <folder>\`."
    echo ""
  fi
  if [ "$SKIPPED" -gt 0 ]; then
    echo "### Not checked"
    echo ""
    jq -r 'select(.status == "skipped") | "- \(.repo): \(.note)"' "$RESULTS"
    echo ""
  fi
  if [ "$ERRORS" -gt 0 ]; then
    echo "### Errors"
    echo ""
    jq -r 'select(.status == "error") | "- \(.repo): could not be read (see the run log)"' "$RESULTS"
    echo ""
  fi
}

render_report > "$WORK/report.md"
[ -n "$REPORT" ] && cp "$WORK/report.md" "$REPORT"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$WORK/report.md" >> "$GITHUB_STEP_SUMMARY"

log_info "findings=$FINDINGS errors=$ERRORS skipped=$SKIPPED private=$PRIVATE"
log_summary

if [ "$FINDINGS" -gt 0 ] || [ "$ERRORS" -gt 0 ]; then
  [ "$FINDINGS" -gt 0 ] && log_error "$FINDINGS finding(s): a repo names a model outside the shared setting, or a shared model is near its end date; see the table above"
  exit 1
fi
