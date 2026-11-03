#!/bin/bash
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
case "$cmd" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac
cd "$CLAUDE_PROJECT_DIR" || exit 0
if [ ! -f package.json ] || ! grep -q '"check"' package.json; then
  exit 0
fi
if ! out=$(pnpm -s check 2>&1); then
  echo "pnpm check failed — fix it before committing:" >&2
  printf '%s\n' "$out" | tail -n 60 >&2
  exit 2
fi
exit 0
