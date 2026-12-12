#!/usr/bin/env bash
# Runs ON THE PI as root (deploy.sh calls it). Safe to run again.
set -euo pipefail

SRC=/tmp/sprout-deploy
APP=/var/www/sprout.yeahlolnice.com
SITE=sprout.yeahlolnice.com
FILES="index.html style.css data.js sprites.js audio.js game.js ui.js analytics.js favicon.svg"

install -d -m 755 "$APP"
for f in $FILES; do
  install -m 644 "$SRC/$f" "$APP/$f"
done
chown -R root:root "$APP"

install -m 644 "$SRC/deploy/nginx.conf" /etc/nginx/sites-available/$SITE
ln -sf /etc/nginx/sites-available/$SITE /etc/nginx/sites-enabled/$SITE

nginx -t
systemctl reload nginx
sleep 1

for f in $FILES; do
  [ "$f" = index.html ] && p= || p=$f
  curl -s -o /dev/null -w "ipv4 /$p: HTTP %{http_code}\n" "http://127.0.0.1:8085/$p"
  curl -s -o /dev/null -w "ipv6 /$p: HTTP %{http_code}\n" "http://[::1]:8085/$p"
done
rm -rf "$SRC"
