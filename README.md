# Calculadora Gráfica · Grupo 1 Vibe-Coding

<img src="app/static/logo.svg" width="96" alt="Logo Grupo 1 Vibe-Coding">

Calculadora científica con graficador de funciones, hecha en el taller de vibe coding.
Backend en **Python + FastAPI**, interfaz web moderna (tema claro/oscuro, responsive)
y despliegue continuo en **Google Cloud Run** con **GitHub Actions**.

## Funciones

- Calculadora científica: `+ − × ÷ ^ mod n!`, `sin cos tan asin acos atan`, `sqrt cbrt exp ln log10 log2 abs floor ceil`, constantes `pi`, `e`.
- Multiplicación implícita: `2pi`, `3(2+1)`, `2x`.
- Graficador de hasta 5 funciones a la vez (p. ej. `sin(x)`, `x^2`), con zoom con la rueda, arrastre, coordenadas al pasar el cursor y descarga en PNG.
- Historial de cálculos y botón **Ans**.
- Evaluación **segura**: no usa `eval`. La expresión se analiza con `ast` y solo se permiten números, `x`, constantes y una lista cerrada de funciones, con límites de longitud, complejidad y exponente.

## API REST

Documentación interactiva en `/docs` (Swagger) y `/redoc`.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| GET | `/api/health` | | `{"status": "ok"}` |
| GET | `/api/functions` | | funciones y constantes disponibles |
| POST | `/api/calculate` | `{"expression": "2^10 + sqrt(16)"}` | `{"expression": "...", "result": 1028}` |
| POST | `/api/operation` | `{"a": 5, "b": 2, "op": "power"}` (`add`, `subtract`, `multiply`, `divide`, `power`, `modulo`) | `{"result": 25, ...}` |
| POST | `/api/plot` | `{"expressions": ["sin(x)", "x^2"], "x_min": -10, "x_max": 10, "points": 400}` | series de puntos `[x, y]` (`y = null` donde no está definida) |

```bash
curl -X POST localhost:8080/api/calculate -H 'Content-Type: application/json' -d '{"expression":"sin(pi/2)"}'
```

## Ejecutar en local

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8080
# abre http://localhost:8080
pytest -q
```

Con Docker:

```bash
docker build -t calculadora-grafica .
docker run -p 8080:8080 calculadora-grafica
```

## Despliegue en Google Cloud Run (CI/CD)

Cada push a `main` ejecuta los tests y, si pasan, despliega en Cloud Run con
`.github/workflows/ci-cd.yml`. El despliegue usa **Workload Identity Federation**
(sin llaves JSON). Configuración única:

```bash
# 1. Variables (cambia PROJECT_ID y GITHUB_REPO)
export PROJECT_ID=mi-proyecto-gcp
export REGION=us-central1
export GITHUB_REPO=mi-usuario/calculadora-grafica
export PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud config set project $PROJECT_ID

# 2. Activar APIs
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com iamcredentials.googleapis.com

# 3. Cuenta de servicio para GitHub Actions
gcloud iam service-accounts create github-deployer --display-name="GitHub Actions deployer"
SA=github-deployer@$PROJECT_ID.iam.gserviceaccount.com
for ROLE in roles/run.admin roles/cloudbuild.builds.editor roles/artifactregistry.admin \
            roles/storage.admin roles/iam.serviceAccountUser roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$SA" --role="$ROLE" --condition=None
done

# 4. Workload Identity Federation para GitHub
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers create-oidc github-provider \
  --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$GITHUB_REPO'"
gcloud iam service-accounts add-iam-policy-binding $SA \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$GITHUB_REPO"

# 5. Imprime los valores para GitHub
echo "GCP_PROJECT_ID=$PROJECT_ID"
echo "GCP_REGION=$REGION"
echo "GCP_SERVICE_ACCOUNT=$SA"
echo "GCP_WIF_PROVIDER=projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github-provider"
```

6. En GitHub: **Settings → Secrets and variables → Actions → Variables**, crea las 4 variables
   `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_SERVICE_ACCOUNT` y `GCP_WIF_PROVIDER` con los valores impresos.
7. Ve a **Actions → CI/CD · Cloud Run → Run workflow** (o haz push a `main`). Al terminar,
   el resumen del job muestra la URL pública `https://calculadora-grafica-xxxx.run.app`.

> Si la organización de Google Cloud bloquea `--allow-unauthenticated`
> (política *Domain restricted sharing*), un administrador debe permitir `allUsers` para Cloud Run.

## Estructura

```
app/
  main.py         # API FastAPI y archivos estáticos
  evaluator.py    # evaluador matemático seguro (AST)
  static/         # index.html, styles.css, app.js, logo.svg
tests/            # pytest
Dockerfile
.github/workflows/ci-cd.yml
```

---
Hecho con FastAPI y mucha vibra por el **Grupo 1 Vibe-Coding**.
