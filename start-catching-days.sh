#!/bin/sh
# Catching Days launcher for macOS and Linux: starts the local server (Python 3
# or Node.js) and opens the app. Keep this window open while you use it;
# closing it stops the server. Your data is in focus-data.json either way.
#   ./start-catching-days.sh          (or double-click "Start Catching Days.command" on a Mac)
#   PORT=8766 ./start-catching-days.sh
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-8765}"
PAGE="catching-days.html"
URL="http://127.0.0.1:$PORT/$PAGE"

if [ ! -f "$PAGE" ]; then
  echo "  Could not find $PAGE in this folder. Keep this script next to it."
  exit 1
fi

open_app() {
  if [ -n "$CD_OPEN" ]; then $CD_OPEN "$URL"
  elif command -v open >/dev/null 2>&1 && [ "$(uname)" = Darwin ]; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1
  else echo "  Open $URL in your browser."
  fi
}

up() {
  if command -v curl >/dev/null 2>&1; then curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/"
  else python3 -c "import urllib.request,sys; urllib.request.urlopen(sys.argv[1],timeout=2)" "http://127.0.0.1:$PORT/" >/dev/null 2>&1
  fi
}

# already running? just open the app (a second server on the same port would fail anyway)
if up; then open_app; exit 0; fi

if command -v python3 >/dev/null 2>&1 && [ -f server.py ]; then SERVE="python3 server.py $PORT"
elif command -v node >/dev/null 2>&1 && [ -f server.js ]; then SERVE="node server.js $PORT"
else
  echo
  echo "  Neither Python 3 nor Node.js was found, so the app's server can't start."
  echo "  Install Python from https://www.python.org/downloads/ (or Node.js from"
  echo "  https://nodejs.org) and run this again."
  echo
  exit 1
fi

echo
echo "  Catching Days"
echo "  ------------------------------------------------"
echo "  Opening  $URL"
echo
echo "  KEEP THIS WINDOW OPEN while you study."
echo "  Closing it stops the app. Your data is unaffected."
echo "  ------------------------------------------------"
echo

# open the browser once the server answers
( i=0; while [ $i -lt 40 ]; do if up; then open_app; exit 0; fi; sleep 0.25; i=$((i+1)); done
  echo "  The server didn't answer. If port $PORT is busy, run: PORT=8766 $0" ) &

exec $SERVE
