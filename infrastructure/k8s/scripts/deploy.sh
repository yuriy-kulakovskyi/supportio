#!/usr/bin/env bash
# Deploys one version of everything to the cluster:
#   infrastructure/k8s/scripts/deploy.sh <commit sha>
# The images must already be on GHCR (CI pushes them for every commit on
# main). Order: databases, Redis and config first, then both migrations, and
# only after they succeeded the API, the worker and the portal. A failed
# migration stops the deploy before any app changes.
set -euo pipefail

tag=${1:?usage: deploy.sh <commit sha>}
context=${KUBE_CONTEXT:-docker-desktop}
namespace=supportio
k8s_dir=$(cd "$(dirname "$0")/.." && pwd)
work="$k8s_dir/.deploy"

k() { kubectl --context "$context" "$@"; }

# Pins every image to this tag in a throwaway overlay over prod, so the
# tracked kustomization never changes per deploy.
rm -rf "$work" && mkdir -p "$work"
cat > "$work/kustomization.yaml" <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../overlays/prod
images:
  - name: ghcr.io/yuriy-kulakovskyi/supportio-call-engine
    newTag: "$tag"
  - name: ghcr.io/yuriy-kulakovskyi/supportio-portal-api
    newTag: "$tag"
  - name: ghcr.io/yuriy-kulakovskyi/supportio-portal-migrate
    newTag: "$tag"
  - name: ghcr.io/yuriy-kulakovskyi/supportio-portal-web
    newTag: "$tag"
EOF

# A Job can't be changed in place; the last deploy's ones go first.
if k get namespace "$namespace" >/dev/null 2>&1; then
  k -n "$namespace" delete job engine-migrate portal-migrate --ignore-not-found --wait
fi

echo "==> Databases, Redis, config and migrations ($tag)"
k apply -k "$work" -l 'supportio.rollout!=after-migrate'

wait_for_job() {
  local job=$1 deadline=$((SECONDS + 900))
  while ((SECONDS < deadline)); do
    if [[ $(k -n "$namespace" get job "$job" -o jsonpath='{.status.succeeded}') == 1 ]]; then
      echo "    $job: done"
      return
    fi
    if [[ $(k -n "$namespace" get job "$job" -o jsonpath='{.status.conditions[?(@.type=="Failed")].status}') == True ]]; then
      echo "    $job failed; the apps were not touched. Its last output:" >&2
      k -n "$namespace" logs "job/$job" --tail=40 >&2 || true
      exit 1
    fi
    sleep 5
  done
  echo "    $job: no result after 15 minutes" >&2
  exit 1
}

echo "==> Waiting for the migrations"
wait_for_job engine-migrate
wait_for_job portal-migrate

echo "==> Apps"
k apply -k "$work" -l 'supportio.rollout=after-migrate'
# portal-web went out with the first apply (it needs no migration); it is
# waited for here, with the rest.
for deployment in engine-api engine-worker portal-api portal-web; do
  k -n "$namespace" rollout status "deployment/$deployment" --timeout=10m
done

rm -rf "$work"
echo "==> Deployed $tag"
