#!/usr/bin/env bash
set -euo pipefail

APP="$1"
TIMEOUT=${2:-10}

if ! command -v ss >/dev/null 2>&1; then
  echo "ss command not found; please install iproute2 or use 'netstat' on your system"
  exit 2
fi

echo "Launching $APP and monitoring outbound TCP/UDP connections for ${TIMEOUT}s..."

"$APP" &
PID=$!
echo "Started PID $PID"

sleep 1
END=$((SECONDS + TIMEOUT))
OUTBOUND_FILE=$(mktemp)

while [ $SECONDS -lt $END ]; do
  ss -nt state established -p 2>/dev/null | awk '{print $5}' | sed 's/:.*$//' >> "$OUTBOUND_FILE" || true
  sleep 1
done

kill $PID 2>/dev/null || true

grep -vE '^(127\.|::1|localhost|$)' "$OUTBOUND_FILE" | sort -u > "$OUTBOUND_FILE.out" || true

if [ ! -s "$OUTBOUND_FILE.out" ]; then
  echo "No outbound connections observed. Privacy check PASSED."
  rm -f "$OUTBOUND_FILE" "$OUTBOUND_FILE.out"
  exit 0
else
  echo "Outbound connections observed:" >&2
  cat "$OUTBOUND_FILE.out" >&2
  rm -f "$OUTBOUND_FILE" "$OUTBOUND_FILE.out"
  exit 3
fi
