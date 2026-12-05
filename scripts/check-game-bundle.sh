#!/usr/bin/env bash
# O assador (render/bake) e o three-mesh-bvh nunca entram no build de produção. Rodar depois de `pnpm build`.
set -euo pipefail
cd "$(dirname "$0")/.."
hits=$(grep -rlE "__CRIPTA_ASSADOR__|three-mesh-bvh|MeshBVH" .next/static .next/server 2>/dev/null || true)
if [ -n "$hits" ]; then
  echo "o assador vazou para o build:"
  echo "$hits"
  exit 1
fi
echo "ok: nada do assador no build"
