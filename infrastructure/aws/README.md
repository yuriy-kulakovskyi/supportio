# Supportio on AWS

Terraform for what the portal and the call engine share on AWS (Phase 3, U-2):

| Resource | Name | Used by |
|---|---|---|
| SQS queue + DLQ | `supportio-engine-inbound` | portal sends, engine reads (`agent.upserted`, `agent.deleted`, `knowledge.updated`) |
| SQS queue + DLQ | `supportio-portal-inbound` | engine sends, portal reads (`call.recorded`) |
| S3 bucket | `supportio-knowledge-<account id>` | portal writes knowledge snapshots, engine reads them |
| IAM user | `supportio-portal` | the portal at runtime: its side of the queues and the bucket only |
| IAM user | `supportio-engine` | the engine at runtime: the mirror image |

Queues: long polling 20 s, 5 receives before the DLQ, DLQs keep messages 14 days. Encrypted with SQS-managed keys, or a KMS key with `use_kms = true` (about $1 a month). Bucket: private, SSE-S3, objects expire after 30 days.

## Who runs Terraform
An **admin IAM user (or IAM Identity Center role)** of the Supportio account, from your own AWS CLI profile. Never the root account's keys, and never the service users below: they can't create anything, by design.

```bash
cd infrastructure/aws
export AWS_PROFILE=supportio-admin   # your admin profile for this account
terraform init
terraform plan
terraform apply
terraform output                     # queue URLs and the bucket for the .env files
```

The state stays local (`terraform.tfstate`, git-ignored). Keep it: it is how Terraform knows what it created.

## Service access keys
Off by default (`create_access_keys = false`), so no secret lands in the state. Create one key per service and put it straight into that service's env file:

```bash
aws iam create-access-key --user-name supportio-portal   # → supportio-portal/api/.env.local
aws iam create-access-key --user-name supportio-engine   # → supportio-call-engine/.env
```

Each service's env file gets `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, its queue URLs and `S3_KNOWLEDGE_BUCKET` (see the output descriptions for the variable names).
