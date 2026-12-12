#!/usr/bin/env bash
# Copies Sprout Rush to the Pi and installs or updates it. Run in Git Bash from the repo folder:
#   bash deploy/deploy.sh
# Cloudflare caches .js/.css for hours, so the staged index.html gets ?v=<content hash> on every
# local script and stylesheet URL; every change is picked up at once (the HTML itself is not cached).
set -euo pipefail
PI=yeahlolnice@192.168.1.186
FILES="index.html style.css data.js sprites.js audio.js game.js ui.js analytics.js favicon.svg"
cd "$(dirname "$0")/.."
for f in $FILES deploy/install.sh deploy/nginx.conf; do
  [ -f "$f" ] || { echo "missing file: $f" >&2; exit 1; }
done
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp $FILES "$STAGE/"
cp -r deploy "$STAGE/deploy"
for f in $FILES; do
  case "$f" in
    *.js|*.css)
      h=$(md5sum "$f" | cut -c1-8)
      sed -i -E "s#(src|href)=\"$f(\?[^\"]*)?\"#\1=\"$f?v=$h\"#g" "$STAGE/index.html"
      ;;
  esac
done
grep -oE '(src|href)="[a-z]+\.(js|css)\?v=[0-9a-f]+"' "$STAGE/index.html"
tar -C "$STAGE" -czf - $FILES deploy | ssh -o BatchMode=yes "$PI" \
  'rm -rf /tmp/sprout-deploy && mkdir -p /tmp/sprout-deploy && tar -xzf - -C /tmp/sprout-deploy && sudo bash /tmp/sprout-deploy/deploy/install.sh'
