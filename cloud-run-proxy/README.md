# jp-vertex-proxy (Cloud Run)

Lightweight zero-dependency Node.js proxy forwarding requests from `jp-scenario-lab` (Web AI Assistant & local generation scripts) to Google Cloud **Vertex AI** (`aiplatform.googleapis.com`) and **Cloud Text-to-Speech** (`texttospeech.googleapis.com`) using Cloud Run's built-in Metadata Server service-account credentials (zero static key files).

## Deploy

```bash
gcloud run deploy jp-vertex-proxy \
  --project=gen-lang-client-0449214252 \
  --source=. \
  --region=asia-northeast1 \
  --allow-unauthenticated \
  --service-account=jp-scenario-lab-vertex@gen-lang-client-0449214252.iam.gserviceaccount.com \
  --set-env-vars="GCP_PROJECT_ID=gen-lang-client-0449214252,GCP_LOCATION=global,ALLOWED_ORIGINS=https://d0ngwenb0.github.io;http://localhost:5173;http://127.0.0.1:5173,PROXY_PASSCODE=<YOUR_PASSCODE>" \
  --max-instances=3 \
  --min-instances=0 \
  --memory=512Mi \
  --timeout=180
```
