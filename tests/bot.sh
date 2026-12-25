#!/usr/bin/env bash
# The bot and its modules against the pretended Zrzur of @zrzur/sdk. Needs a folder with node_modules/@zrzur/sdk and api/openapi.json (BOT_SDK).
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
sdk=${BOT_SDK:-$here/../../tmp-botstudio/sdk}
native() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
mkdir -p "$sdk/tests"
# The tests find the library from beside it.
rm -rf "$sdk/tests/bot"; cp -r "$here/tests/bot" "$sdk/tests/bot"
export BOT_TESTS=$(native "$sdk/tests") BOT_BASE=$(native "$here/resources/bot/js") ZRZUR_API_DOC=$(native "$sdk/api/openapi.json") BOT_BASE_PY=$(native "$here/resources/bot/py") BOT_EXTENSION=$(native "$here")
export BOT_PYTHON=${BOT_PYTHON:-$(python -c 'import sys; print(sys.executable)' 2>/dev/null || python3 -c 'import sys; print(sys.executable)' 2>/dev/null || true)}
cd "$sdk/tests/bot"
exec node --test --test-concurrency=2 --test-timeout=60000 ${@:-*.test.mjs}
