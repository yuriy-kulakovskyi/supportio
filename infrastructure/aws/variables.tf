variable "region" {
  description = "AWS region for every resource."
  type        = string
  default     = "eu-central-1"
}

variable "use_kms" {
  description = <<-EOT
    Encrypt the queues with a customer-managed KMS key (about $1 a month plus
    requests) instead of SQS-managed keys (free). Both encrypt at rest; KMS
    adds a key policy and audit trail of its own.
  EOT
  type        = bool
  default     = false
}

variable "create_access_keys" {
  description = <<-EOT
    Create an access key for each service user here. Off by default: the
    secret would then live in the Terraform state. When off, create the keys
    with the AWS CLI (see README.md) and put them straight into the .env files.
  EOT
  type        = bool
  default     = false
}

variable "alert_email" {
  description = "Where alerts go (dead letters on either queue). Set in terraform.tfvars."
  type        = string
}
