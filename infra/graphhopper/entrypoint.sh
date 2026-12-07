#!/bin/sh
# `server` (implicit) pornește serviciul; `import` construiește graful din /data și se oprește.
# Orice altă comandă rulează ca atare.
set -eu
case "${1:-server}" in
  server | import)
    command="${1:-server}"
    [ "$#" -gt 0 ] && shift
    exec java ${JAVA_OPTS:-} -jar /graphhopper/graphhopper-web.jar "$command" /graphhopper/config.yml "$@"
    ;;
  *)
    exec "$@"
    ;;
esac
