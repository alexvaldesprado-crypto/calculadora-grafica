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

## Despliegue en Google Cloud Run

La app está lista para Cloud Run: el `Dockerfile` escucha en `$PORT` (8080 por defecto),
corre con un usuario sin privilegios y se apaga limpio con SIGTERM.

Requisitos: un proyecto de Google Cloud con **facturación activada** (Cloud Run tiene capa gratuita).
Todo se puede hacer desde [Cloud Shell](https://shell.cloud.google.com), que ya trae `gcloud`.

### Opción A: CI/CD con GitHub Actions (recomendada)

Cada push a `main` ejecuta los tests y, si pasan, despliega en Cloud Run
(`.github/workflows/ci-cd.yml`). Se autentica con **Workload Identity Federation**, sin llaves JSON.

1. En Cloud Shell, clona el repo y ejecuta la configuración única:
   ```bash
   git clone https://github.com/alexvaldesprado-crypto/calculadora-grafica.git
   cd calculadora-grafica
   PROJECT_ID=mi-proyecto bash deploy/setup-gcp.sh
   ```
   (Si el repo es privado, Cloud Shell te pedirá usuario y un token de GitHub; con el repo público no hace falta.)
   El script activa las APIs, crea la cuenta de servicio `github-deployer` con sus permisos y
   conecta GitHub con Google Cloud. Al final imprime 4 valores.
2. En GitHub: **Settings → Secrets and variables → Actions → Variables**, crea
   `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_SERVICE_ACCOUNT` y `GCP_WIF_PROVIDER` con esos valores
   (no son secretos).
3. Ve a **Actions → CI/CD · Cloud Run → Run workflow** (o haz push a `main`).
   El resumen del job muestra la URL pública `https://calculadora-grafica-xxxx.run.app`.

Mientras esas variables no existan, el workflow solo corre los tests y no intenta desplegar.

### Opción B: despliegue manual en un comando

```bash
PROJECT_ID=mi-proyecto bash deploy/deploy-manual.sh
```

Usa `gcloud run deploy --source .`: Cloud Build construye la imagen con el `Dockerfile`
y Cloud Run la publica con acceso público. Imprime la URL al terminar.

### Variables opcionales

| Variable | Por defecto | Uso |
|---|---|---|
| `REGION` | `us-central1` | Región de Cloud Run |
| `SERVICE` | `calculadora-grafica` | Nombre del servicio (despliegue manual) |
| `GITHUB_REPO` | `alexvaldesprado-crypto/calculadora-grafica` | Repo autorizado a desplegar (setup) |

### Problemas comunes

- **`PERMISSION_DENIED` al habilitar APIs**: el proyecto no tiene facturación activada.
- **La URL pide iniciar sesión (403)**: la organización bloquea `allUsers`
  (política *Domain restricted sharing*); un administrador debe permitirlo para Cloud Run.
- **El job de deploy no aparece**: faltan las variables `GCP_*` en GitHub.

## Estructura

```
app/
  main.py         # API FastAPI y archivos estáticos
  evaluator.py    # evaluador matemático seguro (AST)
  static/         # index.html, styles.css, app.js, logo.svg
tests/            # pytest
Dockerfile        # imagen para Cloud Run ($PORT)
.dockerignore / .gcloudignore
deploy/
  setup-gcp.sh      # configuración única de GCP + GitHub
  deploy-manual.sh  # despliegue en un comando
.github/workflows/ci-cd.yml  # tests + deploy a Cloud Run
```

---
Hecho con FastAPI y mucha vibra por el **Grupo 1 Vibe-Coding**.
