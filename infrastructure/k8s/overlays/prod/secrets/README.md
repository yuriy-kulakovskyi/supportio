# Production secrets

Everything in this folder except this file is git-ignored. Create the files
below, `chmod 600` them, and never commit them. `kubectl kustomize` (and so
`deploy.sh`) fails if one is missing. Values are `KEY=value`, one per line,
no quotes.

## `engine-db.env` and `portal-db.env`
Each database's own credentials. Keep the password URL-safe (letters and
digits only): the pods put it into `DATABASE_URL` as it is.
```
POSTGRES_USER=supportio
POSTGRES_PASSWORD=<long random letters and digits>
POSTGRES_DB=supportio            # supportio_portal in portal-db.env
```
Changing them later doesn't change an existing database: Postgres reads them
only when it first creates its data folder.

## `engine.env`
```
GROQ_API_KEY=
VAPI_ROUTING_SECRET=             # the same value as in portal.env
AWS_ACCESS_KEY_ID=               # the supportio-prod-engine user's key
AWS_SECRET_ACCESS_KEY=
SQS_INBOUND_QUEUE_URL=           # terraform output (workspace prod): engine_inbound_queue_url
SQS_OUTBOUND_QUEUE_URL=          # portal_inbound_queue_url
S3_KNOWLEDGE_BUCKET=             # knowledge_bucket
```

## `portal.env`
```
ALT_AUTH_API_KEY=
VERIFY_TOKEN_URL=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
VAPI_API_KEY=
VAPI_ROUTING_SECRET=             # the same value as in engine.env
ENGINE_WEBHOOK_URL=https://<your ngrok domain>/vapi/webhook
AWS_ACCESS_KEY_ID=               # the supportio-prod-portal user's key
AWS_SECRET_ACCESS_KEY=
SQS_ENGINE_INBOUND_QUEUE_URL=    # engine_inbound_queue_url
SQS_PORTAL_INBOUND_QUEUE_URL=    # portal_inbound_queue_url
S3_KNOWLEDGE_BUCKET=             # knowledge_bucket
```

## `ghcr.dockerconfigjson`
Lets the cluster pull the private images. Needs a GitHub token (classic) with
only `read:packages`:
```bash
kubectl create secret docker-registry ghcr-pull --dry-run=client -o jsonpath='{.data.\.dockerconfigjson}' \
  --docker-server=ghcr.io --docker-username=<github user> --docker-password=<token> \
  | base64 -d > ghcr.dockerconfigjson
```
