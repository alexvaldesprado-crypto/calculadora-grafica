#!/usr/bin/env bash
# Despliegue manual (sin GitHub Actions) desde Cloud Shell o tu equipo con gcloud:
#   PROJECT_ID=mi-proyecto bash deploy/deploy-manual.sh
# Cloud Build construye la imagen con el Dockerfile y Cloud Run la publica.
set -euo pipefail

: "${PROJECT_ID:?Define PROJECT_ID, p. ej. PROJECT_ID=mi-proyecto}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-calculadora-grafica}"
cd "$(dirname "$0")/.."

gcloud config set project "$PROJECT_ID" >/dev/null
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

gcloud run deploy "$SERVICE" \
  --source . \
  --region "$REGION" \
  --allow-unauthenticated \
  --port 8080 \
  --memory 512Mi \
  --max-instances 3

URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
echo "✅ Desplegado: $URL"
curl -fsS "$URL/api/health" && echo
