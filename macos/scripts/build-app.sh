#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MACOS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${MACOS_DIR}/.." && pwd)"

SKIP_WEB=0
BUILD_CONFIG="release"
OUTPUT_DIR="${MACOS_DIR}/build"
APP_NAME="DeskLive.app"

usage() {
  cat <<'EOF'
Usage: build-app.sh [options]

Options:
  --skip-web          Skip building frontend dist/ (still copies dist/ if already present)
  --debug             Build Swift binary in debug configuration (default: release)
  --output <dir>      Output directory for DeskLive.app (default: macos/build)
  -h, --help          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-web)
      SKIP_WEB=1
      shift
      ;;
    --debug)
      BUILD_CONFIG="debug"
      shift
      ;;
    --output)
      if [[ $# -lt 2 ]]; then
        echo "Error: --output requires a directory argument" >&2
        exit 1
      fi
      OUTPUT_DIR="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

echo "==> [DeskLive] Repo root: ${REPO_ROOT}"
echo "==> [DeskLive] Swift config: ${BUILD_CONFIG}"

# 1. Build frontend dist/ unless --skip-web
DIST_DIR="${REPO_ROOT}/dist"
if [[ "${SKIP_WEB}" -eq 0 ]]; then
  if [[ -f "${REPO_ROOT}/package.json" ]]; then
    echo "==> [DeskLive] Building web frontend..."
    if [[ ! -d "${REPO_ROOT}/node_modules" ]]; then
      if command -v bun >/dev/null 2>&1 && [[ -f "${REPO_ROOT}/bun.lock" ]]; then
        (cd "${REPO_ROOT}" && bun install)
      elif command -v npm >/dev/null 2>&1; then
        (cd "${REPO_ROOT}" && npm install)
      else
        echo "Error: neither npm nor bun found in PATH to install frontend dependencies." >&2
        exit 1
      fi
    fi

    if command -v npm >/dev/null 2>&1; then
      (cd "${REPO_ROOT}" && npm run build)
    elif command -v bun >/dev/null 2>&1; then
      (cd "${REPO_ROOT}" && bun run build)
    else
      echo "Error: neither npm nor bun found in PATH to build frontend." >&2
      exit 1
    fi
  else
    echo "Warning: package.json not found at ${REPO_ROOT}, skipping web build."
  fi
else
  echo "==> [DeskLive] --skip-web specified; skipping frontend build."
fi

# 2. Compile Swift binary
echo "==> [DeskLive] Building Swift target DeskLiveApp (${BUILD_CONFIG})..."
swift build --package-path "${MACOS_DIR}" -c "${BUILD_CONFIG}" --product DeskLiveApp

BIN_DIR="$(swift build --package-path "${MACOS_DIR}" -c "${BUILD_CONFIG}" --show-bin-path)"
SWIFT_BINARY="${BIN_DIR}/DeskLiveApp"

if [[ ! -x "${SWIFT_BINARY}" ]]; then
  echo "Error: compiled binary not found at ${SWIFT_BINARY}" >&2
  exit 1
fi

# 3. Assemble DeskLive.app bundle
APP_BUNDLE="${OUTPUT_DIR}/${APP_NAME}"
CONTENTS_DIR="${APP_BUNDLE}/Contents"
MACOS_BIN_DIR="${CONTENTS_DIR}/MacOS"
RESOURCES_DIR="${CONTENTS_DIR}/Resources"
WEB_RESOURCES_DIR="${RESOURCES_DIR}/web"

echo "==> [DeskLive] Assembling ${APP_BUNDLE}..."
rm -rf "${APP_BUNDLE}"
mkdir -p "${MACOS_BIN_DIR}" "${WEB_RESOURCES_DIR}"

# Copy executable
cp "${SWIFT_BINARY}" "${MACOS_BIN_DIR}/DeskLiveApp"
chmod +x "${MACOS_BIN_DIR}/DeskLiveApp"

# Copy and validate Info.plist
INFO_PLIST_SRC="${MACOS_DIR}/Resources/Info.plist"
if [[ ! -f "${INFO_PLIST_SRC}" ]]; then
  echo "Error: Info.plist template missing at ${INFO_PLIST_SRC}" >&2
  exit 1
fi
cp "${INFO_PLIST_SRC}" "${CONTENTS_DIR}/Info.plist"
if command -v plutil >/dev/null 2>&1; then
  plutil -lint "${CONTENTS_DIR}/Info.plist" >/dev/null
fi

# Copy app icon if present
APP_ICON_SRC="${MACOS_DIR}/Resources/AppIcon.icns"
if [[ -f "${APP_ICON_SRC}" ]]; then
  echo "==> [DeskLive] Embedding app icon ${APP_ICON_SRC}"
  cp "${APP_ICON_SRC}" "${RESOURCES_DIR}/AppIcon.icns"
fi

# Create PkgInfo
printf 'APPL????' > "${CONTENTS_DIR}/PkgInfo"

# Copy built web assets if dist/index.html exists
if [[ -f "${DIST_DIR}/index.html" ]]; then
  echo "==> [DeskLive] Copying web assets from ${DIST_DIR} -> ${WEB_RESOURCES_DIR}"
  cp -R "${DIST_DIR}/." "${WEB_RESOURCES_DIR}/"
else
  echo "==> [DeskLive] Note: ${DIST_DIR}/index.html not found; Contents/Resources/web created empty (runtime will fallback to repo dist/ when available)."
fi

# Ad-hoc sign so macOS Gatekeeper / Accessibility permissions identify the app bundle consistently
if command -v codesign >/dev/null 2>&1; then
  echo "==> [DeskLive] Applying ad-hoc code signature..."
  if ! codesign --force --deep --sign - "${APP_BUNDLE}" 2>/dev/null; then
    echo "Warning: ad-hoc codesign skipped (non-fatal)."
  fi
fi

echo "==> [DeskLive] Build complete: ${APP_BUNDLE}"
echo "    Run with: open \"${APP_BUNDLE}\""
