# Only with use_kms: otherwise the queues use SQS-managed keys.
resource "aws_kms_key" "queues" {
  count = var.use_kms ? 1 : 0

  description             = "Supportio ${local.environment} queues"
  deletion_window_in_days = 7
  enable_key_rotation     = true
}

resource "aws_kms_alias" "queues" {
  count = var.use_kms ? 1 : 0

  name          = "alias/${local.prefix}-queues"
  target_key_id = aws_kms_key.queues[0].key_id
}

locals {
  queue_kms_key_id = var.use_kms ? aws_kms_key.queues[0].arn : null
}
