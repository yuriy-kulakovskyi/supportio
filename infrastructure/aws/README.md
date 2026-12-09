# Supportio on AWS

Terraform for what the portal and the call engine share on AWS, once per environment (`dev`, `prod`). Every name carries the environment (`<env>` below), so a dev worker on a laptop can never take a prod message, and a dev key can't read prod knowledge:

| Resource | Name | Used by |
|---|---|---|
| SQS queue + DLQ | `supportio-<env>-engine-inbound` | portal sends, engine reads (`agent.upserted`, `agent.deleted`, `knowledge.updated`) |
| SQS queue + DLQ | `supportio-<env>-portal-inbound` | engine sends, portal reads (`call.recorded`) |
| S3 bucket | `supportio-<env>-knowledge-<account id>` | portal writes knowledge snapshots, engine reads them |
| IAM user | `supportio-<env>-portal` | the portal at runtime: its side of that environment's queues and bucket only |
| IAM user | `supportio-<env>-engine` | the engine at runtime: the mirror image |
| SNS topic | `supportio-<env>-alerts` | dead-letter alarms, emailed to `alert_email` |

Queues: long polling 20 s, 5 receives before the DLQ, DLQs keep messages 14 days. Encrypted with SQS-managed keys, or a KMS key with `use_kms = true` (about $1 a month per environment). Bucket: private, SSE-S3, objects expire after 30 days.

## Who runs Terraform
An **admin IAM user (or IAM Identity Center role)** of the Supportio account, from your own AWS CLI profile. Never the root account's keys, and never the service users below: they can't create anything, by design.

## Environments are workspaces
The workspace name **is** the environment; there is no variable to get out of step with it. Plans in any other workspace (`default` included) stop with an error.

```bash
cd infrastructure/aws
export AWS_PROFILE=supportio-admin   # your admin profile for this account
terraform init
terraform workspace new dev          # once; later: terraform workspace select dev
terraform apply
terraform output                     # queue URLs and the bucket for the dev .env files

terraform workspace new prod         # the same for prod
terraform apply
```

Check `terraform workspace show` before every apply. The states stay local (`terraform.tfstate.d/<env>/`, git-ignored). Keep them: they are how Terraform knows what it created.

## Service access keys
Off by default (`create_access_keys = false`), so no secret lands in the state. Create one key per service and environment and put it straight into that service's env file:

```bash
aws iam create-access-key --user-name supportio-dev-portal    # → supportio-portal/api/.env.local
aws iam create-access-key --user-name supportio-dev-engine    # → supportio-call-engine/.env
aws iam create-access-key --user-name supportio-prod-portal   # → the prod secrets (infrastructure/k8s)
aws iam create-access-key --user-name supportio-prod-engine   # → the prod secrets (infrastructure/k8s)
```

Each service's env file gets `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, its queue URLs and `S3_KNOWLEDGE_BUCKET` (see the output descriptions for the variable names).
