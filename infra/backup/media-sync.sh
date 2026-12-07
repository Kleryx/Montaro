#!/bin/sh
# Copie (rclone) a bucket-ului de media într-un bucket de rezervă. `copy` nu șterge nimic din
# destinație: un fișier șters din greșeală în sursă rămâne în rezervă.
set -eu

for name in MEDIA_SRC_ENDPOINT MEDIA_SRC_BUCKET MEDIA_SRC_ACCESS_KEY MEDIA_SRC_SECRET_KEY \
  MEDIA_DST_ENDPOINT MEDIA_DST_BUCKET MEDIA_DST_ACCESS_KEY MEDIA_DST_SECRET_KEY; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then
    echo "media-sync: lipsește $name" >&2
    exit 2
  fi
done

export RCLONE_CONFIG_SRC_TYPE=s3 RCLONE_CONFIG_SRC_PROVIDER=Other
export RCLONE_CONFIG_SRC_ENDPOINT="$MEDIA_SRC_ENDPOINT"
export RCLONE_CONFIG_SRC_ACCESS_KEY_ID="$MEDIA_SRC_ACCESS_KEY"
export RCLONE_CONFIG_SRC_SECRET_ACCESS_KEY="$MEDIA_SRC_SECRET_KEY"
export RCLONE_CONFIG_DST_TYPE=s3 RCLONE_CONFIG_DST_PROVIDER=Other
export RCLONE_CONFIG_DST_ENDPOINT="$MEDIA_DST_ENDPOINT"
export RCLONE_CONFIG_DST_ACCESS_KEY_ID="$MEDIA_DST_ACCESS_KEY"
export RCLONE_CONFIG_DST_SECRET_ACCESS_KEY="$MEDIA_DST_SECRET_KEY"

exec rclone copy "SRC:$MEDIA_SRC_BUCKET" "DST:$MEDIA_DST_BUCKET" --checksum --fast-list --stats-one-line -v
