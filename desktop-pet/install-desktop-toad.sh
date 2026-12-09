#!/bin/sh
# Installs and starts the Catching Days desktop toad on macOS or Linux.
# It downloads Electron (about 100 MB, once), adds a "Catching Days Toad" entry
# to your app menu (Linux) or ~/Applications (Mac), starts the toad, and sets
# it to start when you log in. You can turn that off in the toad's settings.
cd "$(dirname "$0")" || exit 1

if ! command -v npm >/dev/null 2>&1; then
  echo
  echo "  The desktop toad needs Node.js. Install it from https://nodejs.org"
  echo "  then run this again."
  echo
  exit 1
fi

echo
echo "  Getting the toad ready (the first time downloads about 100 MB)..."
echo
if ! npm install --no-audit --no-fund; then
  echo
  echo "  That didn't work. Check your internet connection and try again."
  echo
  exit 1
fi

ELECTRON="$(node -e "process.stdout.write(require('electron'))")" || exit 1
set -- "$(pwd)" --start-at-login --make-shortcut

if [ "$(uname)" = Linux ]; then
  # Wayland won't let a window place itself: run the toad through XWayland.
  if [ "$XDG_SESSION_TYPE" = wayland ] || [ -n "$WAYLAND_DISPLAY" ]; then set -- "$@" --ozone-platform=x11; fi
  # Electron's sandbox needs either a setuid chrome-sandbox or unprivileged user
  # namespaces (Ubuntu 23.10+ blocks those through AppArmor), and never runs as root.
  SANDBOX="$(dirname "$ELECTRON")/chrome-sandbox"
  RESTRICT="$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)"
  if [ "$(id -u)" = 0 ]; then set -- "$@" --no-sandbox
  elif [ ! -u "$SANDBOX" ] && [ "$RESTRICT" = 1 ]; then
    set -- "$@" --no-sandbox
    echo "  Note: this system blocks Electron's sandbox, so the toad runs without it."
    echo "  To keep it, run once:  sudo chown root \"$SANDBOX\" && sudo chmod 4755 \"$SANDBOX\""
    echo "  then run this installer again."
    echo
  fi
fi

nohup "$ELECTRON" "$@" >/dev/null 2>&1 &

echo
echo "  Your toad is on the desktop. Tap it to talk, drag it to move it,"
echo "  and push it against the edge of the screen to hide it."
echo
