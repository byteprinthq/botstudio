#!/usr/bin/env bash
# tests/panel.sh <panel project> [network of its servers]: makes two test servers from our egg, a pretended Zrzur, runs everything, and takes it all away again.
# BOTSX_PW is the password of the made-up user botsxowner, for tests/browser.mjs. The extension must be installed there. KEEP=1 leaves everything for a look at the page; "tests/panel.sh <project> clean" takes it away.
set -u; cd "$(dirname "$0")"; export MSYS_NO_PATHCONV=1
[ $# -ge 1 ] || { sed -n 2,3p "$0"; exit 2; }
box=$1-panel-1; own=$1_default; servers=${2:-pterodactyl_nw}; fake=byteprint-botsx-zrzur
as() { docker exec -u nginx -e BOTSX_ZRZUR=$fake:8080 -e BOTSX_PW "$box" "$@"; }
clean() { as php /tmp/botsx/seed.php remove; docker rm -f $fake >/dev/null 2>&1; docker exec "$box" find /tmp -maxdepth 1 -name 'botsx*' -exec rm -rf {} +; }
if [ "$servers" = clean ]; then clean; exit; fi
docker exec "$box" test -f /app/extensions/botstudio/extension.json || { echo "not run: Bot Studio is not installed on $box"; exit 1; }
[ -n "${KEEP:-}" ] || trap clean EXIT
docker exec "$box" rm -rf /tmp/botsx; docker cp panel "$box:/tmp/botsx" >/dev/null; docker exec "$box" chmod -R a+rX /tmp/botsx
docker rm -f $fake >/dev/null 2>&1
docker create --name $fake --network "$own" --cpu-shares 128 --memory 128m --entrypoint node ghcr.io/pterodactyl/yolks:nodejs_25 /zrzur/zrzur.mjs >/dev/null || exit 1
docker cp panel "$fake:/zrzur" >/dev/null; docker network connect "$servers" $fake; docker start $fake >/dev/null
as php /tmp/botsx/seed.php remove >/dev/null 2>&1
made=$(as timeout 400 php /tmp/botsx/seed.php 2>&1); echo "$made"
[ "$(echo "$made" | grep -c ' installed ')" = 2 ] || { echo "not run: the test servers were not made"; exit 1; }
[ -n "${SEED_ONLY:-}" ] || as timeout 900 php /tmp/botsx/panel.php
