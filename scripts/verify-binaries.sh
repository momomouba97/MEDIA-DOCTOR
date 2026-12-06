#!/usr/bin/env bash
# Prints architecture and minimum macOS version of the bundled ffmpeg/ffprobe.
# Warns (does not fail) when a binary needs a macOS newer than 11 (Big Sur).
set -u
status=0
for f in node_modules/ffmpeg-static/ffmpeg node_modules/ffprobe-static/bin/darwin/x64/ffprobe; do
  echo "=== $f"
  if [ ! -f "$f" ]; then echo "::warning::missing $f"; status=1; continue; fi
  file "$f" || true
  lipo -info "$f" 2>/dev/null || true
  minos=$(otool -l "$f" | awk '/LC_BUILD_VERSION/{b=1} b&&/minos/{print $2; exit} /LC_VERSION_MIN_MACOSX/{v=1} v&&/version/{print $2; exit}')
  echo "minimum macOS: ${minos:-unknown}"
  major=${minos%%.*}
  if [ -n "${major:-}" ] && [ "$major" -gt 11 ] 2>/dev/null; then
    echo "::warning::$f requires macOS $minos — it may not run on macOS 11 (Big Sur)"
  fi
  "$f" -version 2>&1 | head -1 || echo "::warning::$f could not be executed on this runner"
done
exit 0
