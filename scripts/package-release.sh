#!/usr/bin/env bash

set -euo pipefail

REPOSITORY_ROOT=$(cd "$(dirname "$0")/.." && pwd)
SOURCE_DIR="$REPOSITORY_ROOT/custom_components/camera_optics"
FRONTEND_DIR="$REPOSITORY_ROOT/dist/frontend"
PACKAGE_DIR="$REPOSITORY_ROOT/dist/package"
ARCHIVE_PATH="$REPOSITORY_ROOT/dist/camera-optics.zip"

if [ ! -f "$FRONTEND_DIR/camera-optics.js" ]; then
  echo "Missing frontend build: $FRONTEND_DIR/camera-optics.js" >&2
  exit 1
fi

if [ ! -f "$FRONTEND_DIR/.vite/manifest.json" ]; then
  echo "Missing Vite asset manifest" >&2
  exit 1
fi

node "$REPOSITORY_ROOT/scripts/check-version.mjs"
node "$REPOSITORY_ROOT/scripts/validate-styles.mjs"
node "$REPOSITORY_ROOT/scripts/validate-third-party-notices.mjs"
node "$REPOSITORY_ROOT/scripts/validate-build.mjs"
node "$REPOSITORY_ROOT/scripts/validate-brand.mjs"

rm -rf "$PACKAGE_DIR"
rm -f "$ARCHIVE_PATH"
mkdir -p "$PACKAGE_DIR/frontend"

rsync -a \
  --exclude 'frontend/' \
  --exclude '__pycache__/' \
  --exclude '*.pyc' \
  "$SOURCE_DIR/" "$PACKAGE_DIR/"
rsync -a "$FRONTEND_DIR/" "$PACKAGE_DIR/frontend/"
cp "$REPOSITORY_ROOT/LICENSE" "$PACKAGE_DIR/LICENSE"
cp "$REPOSITORY_ROOT/THIRD_PARTY_NOTICES.md" "$PACKAGE_DIR/THIRD_PARTY_NOTICES.md"

(
  cd "$PACKAGE_DIR"
  zip -q -r "$ARCHIVE_PATH" .
)

for required in \
  __init__.py \
  manifest.json \
  LICENSE \
  THIRD_PARTY_NOTICES.md \
  brand/icon.png \
  brand/icon@2x.png \
  frontend/camera-optics.js \
  frontend/administration.js \
  frontend/dashboard-navbar.js; do
  if ! unzip -Z1 "$ARCHIVE_PATH" | grep -Fx "$required" >/dev/null; then
    echo "Release archive is missing $required" >&2
    exit 1
  fi
done

if unzip -Z1 "$ARCHIVE_PATH" | grep -E '^(dist|package|custom_components|camera_optics)/' >/dev/null; then
  echo "Release archive contains a forbidden wrapping directory" >&2
  exit 1
fi

echo "Created $ARCHIVE_PATH"
