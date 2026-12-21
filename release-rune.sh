#!/bin/bash

# This packages Windows, Linux and macOS releases of a demo with WebDemoRune
# (https://github.com/jumalauta/webdemorune): a native launcher dialog drawn with Rune,
# then the demo in the system web view.
#
# Usage: ./release-rune.sh [demo data directory]
#   e.g. ./release-rune.sh public/data/demo-jml-leArt
# The optional directory's contents are copied into each release's demo/data/.
#
# Environment:
#   PLATFORMS="macos"        build only some of: windows linux macos android (default: the
#                            first three). android makes dist/release-rune/android.apk and needs
#                            the Android SDK and a JDK 17+ (see the WebDemoRune README); its
#                            application id is ANDROID_PACKAGE, by default made from DEMO_TITLE
#                            or else the data directory's name, and its signing key is set as
#                            the zip's build-apk.sh describes
#   WEBDEMORUNE_DIST=<dir>   take webdemorune-<platform>.zip from a local WebDemoRune build
#                            (its dist/ directory) instead of downloading the pinned release
#   DEMO_TITLE="My Demo"     set the launcher and window title in webdemorune.xml
#   CODESIGN_IDENTITY=<id>   macOS host only: sign the finished .app with this identity, e.g.
#                            "Developer ID Application: ...". Otherwise the .app gets an ad hoc
#                            signature (codesign on macOS, rcodesign elsewhere): without one,
#                            macOS calls a downloaded copy "damaged"

set -euo pipefail

WEBDEMORUNE_VERSION="v0.1.1"
WEBDEMORUNE_URL="https://github.com/jumalauta/WebDemoRune/releases/download/${WEBDEMORUNE_VERSION}"
# From the SHA256SUMS of WebDemoRune ${WEBDEMORUNE_VERSION}; update them with the version.
WEBDEMORUNE_SHA256SUM_WINDOWS="f60c7811059141f25956a323cd1c4c9391818348af75482db73c2cec35a858b6"
WEBDEMORUNE_SHA256SUM_LINUX="ea5d986c695f4e70fb2b205c7fecaf79a824eaa5d468824a5241b9c02322475b"
WEBDEMORUNE_SHA256SUM_ANDROID=""
WEBDEMORUNE_SHA256SUM_MACOS="822a968d010463777d277df3c79ad4cd8895acbed878c06e3071e4b95e1b4173"

PLATFORMS="${PLATFORMS:-windows linux macos}"
DATA_DIR="${1:-}"
RELEASE_DIR="dist/release-rune"

# rcodesign (https://github.com/indygreg/apple-platform-rs) ad hoc signs the macOS app where
# Apple's codesign isn't available, such as in the devcontainer.
RCODESIGN_VERSION="0.29.0"
RCODESIGN_SHA256SUM_AARCH64="4af92c87ddf52f5f2d1258a3b4e56c7dcb8f1b2468df744976c5f139e031961f"
RCODESIGN_SHA256SUM_X86_64="dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002"

pinned_sha256() {
  case "$1" in
    windows) echo "${WEBDEMORUNE_SHA256SUM_WINDOWS}" ;;
    linux) echo "${WEBDEMORUNE_SHA256SUM_LINUX}" ;;
    macos) echo "${WEBDEMORUNE_SHA256SUM_MACOS}" ;;
    android) echo "${WEBDEMORUNE_SHA256SUM_ANDROID}" ;;
  esac
}

# Where the runtime zip keeps demo/ and webdemorune.xml
resources_dir() {
  case "$1" in
    macos) echo "WebDemoRune.app/Contents/Resources" ;;
    *) echo "." ;;
  esac
}

sha256_check() {
  if command -v sha256sum >/dev/null; then
    echo "$1  $2" | sha256sum -c -
  else
    echo "$1  $2" | shasum -a 256 -c -
  fi
}

# Prints the path of an rcodesign binary, downloading the pinned one on first use.
rcodesign_bin() {
  if command -v rcodesign >/dev/null; then
    command -v rcodesign
    return
  fi
  local arch sum name dir
  arch=$(uname -m)
  case "$arch" in
    aarch64 | arm64) arch=aarch64 sum="$RCODESIGN_SHA256SUM_AARCH64" ;;
    x86_64) sum="$RCODESIGN_SHA256SUM_X86_64" ;;
    *) echo "no rcodesign for $arch; sign the macOS app on a Mac" >&2; return 1 ;;
  esac
  name="apple-codesign-${RCODESIGN_VERSION}-${arch}-unknown-linux-musl"
  dir="${TMPDIR}/rcodesign"
  mkdir -p "$dir"
  if [ ! -x "${dir}/${name}/rcodesign" ]; then
    download "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign%2F${RCODESIGN_VERSION}/${name}.tar.gz" "${dir}/${name}.tar.gz" >&2
    (cd "$dir" && sha256_check "$sum" "${name}.tar.gz" >&2 && tar xzf "${name}.tar.gz")
  fi
  echo "${dir}/${name}/rcodesign"
}

download() {
  if command -v wget >/dev/null; then
    wget -q -O "$2" "$1"
  else
    curl -fsSL -o "$2" "$1"
  fi
}

for platform in $PLATFORMS; do
  case "$platform" in
    windows | linux | macos | android) ;;
    *)
      echo "Unknown platform '$platform' in PLATFORMS (windows, linux, macos, android)" >&2
      exit 1
      ;;
  esac
done

if [ -n "$DATA_DIR" ] && [ ! -d "$DATA_DIR" ]; then
  echo "Demo data directory '$DATA_DIR' does not exist" >&2
  exit 1
fi

rm -fr dist/
#this canbe used to check if build works: npx vite preview
NODE_ENV=exe npx vite build

rm -rf dist/data_*
rm -rf dist/testdata*
rm -f dist/playlist.js

CURRENT_DIR=$(pwd)
if [ -n "$DATA_DIR" ]; then
  DATA_DIR=$(cd "$DATA_DIR" && pwd)
fi
if [ -n "${WEBDEMORUNE_DIST:-}" ]; then
  WEBDEMORUNE_DIST=$(cd "$WEBDEMORUNE_DIST" && pwd)
fi

TMPDIR=$(mktemp -d)
trap 'rm -fr "$TMPDIR"' EXIT
echo "Preparing release in $TMPDIR"

mkdir -p "${CURRENT_DIR}/${RELEASE_DIR}"

for platform in $PLATFORMS; do
  RUNE_DIR="webdemorune-${platform}"
  RUNE_ZIP="${RUNE_DIR}.zip"

  cd "$TMPDIR"
  if [ -n "${WEBDEMORUNE_DIST:-}" ]; then
    echo "Using local ${WEBDEMORUNE_DIST}/${RUNE_ZIP}"
    cp "${WEBDEMORUNE_DIST}/${RUNE_ZIP}" .
  else
    SHA256SUM=$(pinned_sha256 "$platform")
    if [ -z "$SHA256SUM" ]; then
      echo "No pinned SHA-256 for ${RUNE_ZIP}: set WEBDEMORUNE_SHA256SUM_$(echo "$platform" | tr "[:lower:]" "[:upper:]") in $0, or use WEBDEMORUNE_DIST" >&2
      exit 1
    fi
    download "${WEBDEMORUNE_URL}/${RUNE_ZIP}" "${RUNE_ZIP}"
    sha256_check "$SHA256SUM" "${RUNE_ZIP}"
  fi
  unzip -q -o "${RUNE_ZIP}"
  rm -f "${RUNE_ZIP}"

  RESOURCES="${RUNE_DIR}/$(resources_dir "$platform")"

  # remove old project contents
  rm -fr "${RESOURCES}/demo"
  mkdir -p "${RESOURCES}/demo"
  mkdir -p "${RESOURCES}/demo/data"

  # copy the build output, but never the 'data' directory
  find "${CURRENT_DIR}/dist" -mindepth 1 -maxdepth 1 ! -name data ! -name "$(basename "$RELEASE_DIR")" \
    -exec cp -r {} "${RESOURCES}/demo/" \;

  if [ -n "$DATA_DIR" ]; then
    cp -R "${DATA_DIR}/." "${RESOURCES}/demo/data/"
  fi

  if [ -n "${DEMO_TITLE:-}" ]; then
    # escape for XML, then for sed's replacement
    TITLE_XML=$(printf '%s' "$DEMO_TITLE" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g')
    TITLE_SED=$(printf '%s' "$TITLE_XML" | sed -e 's/[\/&|]/\\&/g')
    sed -i.bak "s|<title>.*</title>|<title>${TITLE_SED}</title>|" "${RESOURCES}/webdemorune.xml"
    rm -f "${RESOURCES}/webdemorune.xml.bak"
  fi

  if [ "$platform" = android ]; then
    # An APK can't be edited in place: the zip's build-apk.sh makes it from demo/ and the xml.
    if [ -z "${ANDROID_PACKAGE:-}" ] && [ -z "${DEMO_TITLE:-}" ] && [ -n "$DATA_DIR" ]; then
      part=$(basename "$DATA_DIR" | tr '[:upper:]' '[:lower:]' | sed -e 's/[^a-z0-9]\{1,\}/_/g' -e 's/^_//' -e 's/_$//')
      case "$part" in "") part=demo ;; [0-9]*) part="d$part" ;; esac
      export ANDROID_PACKAGE="org.jumalauta.webdemorune.$part"
    fi
    chmod 755 "${RUNE_DIR}/build-apk.sh"
    "${RUNE_DIR}/build-apk.sh" "${RUNE_DIR}" "${CURRENT_DIR}/${RELEASE_DIR}/android.apk"
    cd "$CURRENT_DIR"
    continue
  fi

  # unzip implementations differ in restoring permissions
  case "$platform" in
    macos) chmod 755 "${RUNE_DIR}/WebDemoRune.app/Contents/MacOS/webdemorune" ;;
    linux) chmod 755 "${RUNE_DIR}/webdemorune" ;;
  esac

  # Signing seals the demo files too, so it can only happen now, after they are in place. The
  # demo changed the app's files, so its previous seal no longer holds.
  if [ "$platform" = macos ]; then
    APP="${RUNE_DIR}/WebDemoRune.app"
    if [ -n "${CODESIGN_IDENTITY:-}" ]; then
      # notarization needs a secure timestamp; ad hoc signatures ("-") cannot have one
      TIMESTAMP="--timestamp"
      [ "$CODESIGN_IDENTITY" = "-" ] && TIMESTAMP="--timestamp=none"
      codesign --force --deep --options runtime "$TIMESTAMP" --sign "$CODESIGN_IDENTITY" "$APP"
      codesign --verify --deep --strict "$APP"
    elif command -v codesign >/dev/null; then
      codesign --force --sign - "$APP"
      codesign --verify --strict "$APP"
    else
      RCODESIGN=$(rcodesign_bin)
      "$RCODESIGN" sign "$APP" >/dev/null
    fi
  fi

  rm -fr "${CURRENT_DIR:?}/${RELEASE_DIR}/${platform:?}"
  mv "${RUNE_DIR}" "${CURRENT_DIR}/${RELEASE_DIR}/${platform}"

  if command -v zip >/dev/null; then
    (cd "${CURRENT_DIR}/${RELEASE_DIR}" && rm -f "${platform}.zip" && zip -qry "${platform}.zip" "${platform}")
  fi
  cd "$CURRENT_DIR"
done

echo "Releases are in ${RELEASE_DIR}/:"
for platform in $PLATFORMS; do
  if [ "$platform" = android ]; then
    echo "  ${RELEASE_DIR}/android.apk (made with the data: rerun to change it)"
    continue
  fi
  dir="${RELEASE_DIR}/${platform}/$(resources_dir "$platform")/demo/data/"
  echo "  ${dir//\/.\//\/}"
done
if [ -z "$DATA_DIR" ]; then
  echo "Copy your 'data' directory contents into each demo/data/ above."
fi
echo "Title and options are in webdemorune.xml next to each demo/."
