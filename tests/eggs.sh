#!/usr/bin/env bash
# Both eggs as Wings runs them: the install script in its container, then the start line in the real image, once without a token,
# once against a pretended Zrzur, and a clean stop. Needs Docker; everything it makes is called botsx-egg-*.
set -u
here=$(cd "$(dirname "$0")/.." && pwd)
work=${EGG_WORK:-$here/../../tmp-botstudio/eggs}
native() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
export MSYS_NO_PATHCONV=1
bad=0; ok() { if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; bad=1; fi; }
mkdir -p "$work"
limits="--cpu-shares 128 --memory 384m --pids-limit 256"
sweep() { docker rm -f botsx-egg-world botsx-egg-run >/dev/null 2>&1; docker volume rm botsx-egg-data >/dev/null 2>&1; docker network rm botsx-egg-net >/dev/null 2>&1; }
trap sweep EXIT; sweep
docker network create botsx-egg-net >/dev/null

for one in "${@:-javascript python}"; do for kind in $one; do
    egg="$(native "$here/eggs/zrzur-bot-$kind.json")"
    read_egg() { node -e "const e=JSON.parse(require('fs').readFileSync(process.argv[1]));process.stdout.write(String(eval(process.argv[2])))" "$egg" "$1"; }
    read_egg 'e.scripts.installation.script' > "$work/install-$kind.sh"
    image=${EGG_IMAGE:-$(read_egg 'Object.values(e.docker_images)[0]')}
    main=$(read_egg "e.variables.find(v=>v.env_variable==='BOT_FILE').default_value")
    docker volume create botsx-egg-data >/dev/null
    install() { docker run --rm $limits -v "$(native "$work/install-$kind.sh"):/mnt/install/install.sh:ro" -v botsx-egg-data:/mnt/server "$(read_egg e.scripts.installation.container)" "$(read_egg e.scripts.installation.entrypoint)" /mnt/install/install.sh > "$work/install-$kind.log" 2>&1; }
    look() { docker run --rm --memory 64m -v botsx-egg-data:/data node:22-alpine sh -c "$1"; }
    install; ok "$kind: the install ends well" "[ $? = 0 ] && grep -q 'The bot is ready' '$work/install-$kind.log'"
    ok "$kind: the bot is there" "look 'test -f /data/$main && test -f /data/README.md && test -f /data/.gitignore'"
    look "echo '// mine' >> /data/$main; rm /data/README.md; chown -R 988:988 /data"
    install; ok "$kind: a second install changes nothing of mine and brings back what is missing" "look 'grep -q mine /data/$main && test -f /data/README.md'"
    look "sed -i '/^\/\/ mine/d' /data/$main; chown -R 988:988 /data"

    line=$(read_egg 'e.startup')
    start() { docker run -d --name botsx-egg-run --network botsx-egg-net $limits --user 988:988 --read-only --tmpfs /tmp:rw,size=64m -v botsx-egg-data:/home/container -e STARTUP="$line" -e BOT_FILE="$main" "$@" "$image" >/dev/null; }
    wait_for() { for _ in $(seq 60); do docker logs botsx-egg-run 2>&1 | grep -q "$1" && return 0; [ "$(docker inspect -f '{{.State.Running}}' botsx-egg-run)" = true ] || { sleep 1; docker logs botsx-egg-run 2>&1 | grep -q "$1"; return; }; sleep 1; done; return 1; }
    start; ok "$kind: without a token it says so and ends" "wait_for 'There is no token yet' && sleep 2 && [ \$(docker inspect -f '{{.State.Running}} {{.State.ExitCode}}' botsx-egg-run | tr -d ' ') = false1 ]"
    docker rm -f botsx-egg-run >/dev/null

    docker run -d --name botsx-egg-world --network botsx-egg-net --memory 128m -v "$(native "$here/tests/bot/pretend.mjs"):/w/pretend.mjs:ro" node:22-alpine node /w/pretend.mjs >/dev/null
    token="zrzur_bot_01KG0000000000000000000001.$(printf 'x%.0s' $(seq 48))"
    start -e ZRZUR_BOT_TOKEN="$token" -e ZRZUR_API_URL=http://botsx-egg-world:8080 -e ZRZUR_WS_URL=ws://botsx-egg-world:8080
    done_text=$(read_egg 'JSON.parse(e.config.startup).done[0]')
    ok "$kind: comes online, in the words the egg waits for" "wait_for '$done_text'"
    sleep 1
    docker logs botsx-egg-run > "$work/run-$kind.log" 2>&1
    ok "$kind: the token is not in the console" "! grep -q '$token' '$work/run-$kind.log'"
    ok "$kind: memory in use: $(docker stats --no-stream --format '{{.MemUsage}}' botsx-egg-run)" true
    at=$(date +%s); docker kill --signal SIGINT botsx-egg-run >/dev/null; wait_for 'Stopped\.'
    ok "$kind: stops cleanly in $(( $(date +%s) - at )) s" "[ \$(docker inspect -f '{{.State.Running}} {{.State.ExitCode}}' botsx-egg-run | tr -d ' ') = false0 ]"
    docker logs botsx-egg-world > "$work/world-$kind.log" 2>&1
    ok "$kind: said goodbye to Zrzur" "grep -q goodbye '$work/world-$kind.log'"
    docker rm -f botsx-egg-run botsx-egg-world >/dev/null

    look "rm -rf /data/* /data/.[a-z]*; echo '{}' > /data/package.json; echo mine > /data/$main"
    install; ok "$kind: a bot of somebody's own is left alone" "look 'test \$(ls -A /data | wc -l) = 2 && grep -q mine /data/$main'"
    docker volume rm botsx-egg-data >/dev/null
done; done
exit $bad
