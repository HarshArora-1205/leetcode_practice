#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSION=$(node -pe "require('$REPO_ROOT/package.json').version" 2>/dev/null || echo "0.14.1")
VSIX_PATH="$REPO_ROOT/leetcode-practice-$VERSION.vsix"

if [ ! -f "$VSIX_PATH" ]; then
  echo "Error: $VSIX_PATH not found." >&2
  exit 1
fi

INSTALLED=0
for cli in antigravity-ide antigravity code; do
  if command -v "$cli" >/dev/null 2>&1; then
    echo "Installing LeetCode Practice using $cli..."
    "$cli" --install-extension "$VSIX_PATH" --force
    INSTALLED=1
  fi
done

if [ "$INSTALLED" -eq 0 ]; then
  echo "Error: antigravity-ide, antigravity, or code CLI not found in PATH." >&2
  exit 1
fi

echo "Done! Reload your IDE window to activate LeetCode Practice."
