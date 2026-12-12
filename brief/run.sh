#!/bin/zsh
# The Inference — daily run: fetch fresh data → regenerate → open the brief.
# Invoked by the launchd agent each morning (and runnable by hand).
set -e
BRIEF_ROOT="/Users/apathi/workspace/apify"
NODE="/opt/homebrew/bin/node"
cd "$BRIEF_ROOT"
echo "=== $(date) ==="
"$NODE" brief/fetch.mjs
"$NODE" brief/classify.mjs
"$NODE" brief/youtube.mjs
"$NODE" brief/generate.mjs
/usr/bin/open "brief/out/brief.html"
