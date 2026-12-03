#!/usr/bin/env bash
# Configuración ÚNICA de Google Cloud para desplegar desde GitHub Actions.
# Ejecútalo en Cloud Shell (https://shell.cloud.google.com) o con gcloud autenticado:
#   PROJECT_ID=mi-proyecto GITHUB_REPO=usuario/calculadora-grafica bash deploy/setup-gcp.sh
# Se puede volver a ejecutar sin problema: lo que ya existe se reutiliza.
set -euo pipefail

: "${PROJECT_ID:?Define PROJECT_ID, p. ej. PROJECT_ID=mi-proyecto}"
GITHUB_REPO="${GITHUB_REPO:-alexvaldesprado-crypto/calculadora-grafica}"
REGION="${REGION:-us-central1}"
SA_NAME="${SA_NAME:-github-deployer}"
POOL="${POOL:-github}"
PROVIDER="${PROVIDER:-github-provider}"

gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"

echo "▶ Activando APIs…"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

echo "▶ Cuenta de servicio $SA"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create "$SA_NAME" --display-name="GitHub Actions deployer"

for ROLE in roles/run.admin roles/cloudbuild.builds.editor roles/artifactregistry.admin \
            roles/storage.admin roles/iam.serviceAccountUser roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" \
    --role="$ROLE" --condition=None -q >/dev/null
done

echo "▶ Workload Identity Federation para $GITHUB_REPO"
gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global \
  --workload-identity-pool="$POOL" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --location=global --workload-identity-pool="$POOL" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='$GITHUB_REPO'"
gcloud iam service-accounts add-iam-policy-binding "$SA" -q >/dev/null \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$GITHUB_REPO"

cat <<OUT

✅ Listo. Crea estas variables en GitHub
   (repo → Settings → Secrets and variables → Actions → pestaña Variables):

GCP_PROJECT_ID=$PROJECT_ID
GCP_REGION=$REGION
GCP_SERVICE_ACCOUNT=$SA
GCP_WIF_PROVIDER=projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER
OUT
