# Two directions, each with a dead-letter queue: a message that fails
# maxReceiveCount times moves there instead of being retried forever.

locals {
  # Kept as long as SQS allows, so a dead letter can still be inspected.
  dlq_retention_seconds = 14 * 24 * 60 * 60
}

# Portal → engine: agent.upserted, agent.deleted, knowledge.updated.
resource "aws_sqs_queue" "engine_inbound_dlq" {
  name                      = "${local.prefix}-engine-inbound-dlq"
  message_retention_seconds = local.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.use_kms ? null : true
  kms_master_key_id         = local.queue_kms_key_id
}

resource "aws_sqs_queue" "engine_inbound" {
  name = "${local.prefix}-engine-inbound"
  # A knowledge snapshot embeds for a while before the engine deletes it.
  visibility_timeout_seconds = 300
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = var.use_kms ? null : true
  kms_master_key_id          = local.queue_kms_key_id

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.engine_inbound_dlq.arn
    maxReceiveCount     = 5
  })
}

resource "aws_sqs_queue_redrive_allow_policy" "engine_inbound_dlq" {
  queue_url = aws_sqs_queue.engine_inbound_dlq.id

  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.engine_inbound.arn]
  })
}

# Engine → portal: call.recorded. Its handler is quick, so a shorter timeout.
resource "aws_sqs_queue" "portal_inbound_dlq" {
  name                      = "${local.prefix}-portal-inbound-dlq"
  message_retention_seconds = local.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.use_kms ? null : true
  kms_master_key_id         = local.queue_kms_key_id
}

resource "aws_sqs_queue" "portal_inbound" {
  name                       = "${local.prefix}-portal-inbound"
  visibility_timeout_seconds = 60
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = var.use_kms ? null : true
  kms_master_key_id          = local.queue_kms_key_id

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.portal_inbound_dlq.arn
    maxReceiveCount     = 5
  })
}

resource "aws_sqs_queue_redrive_allow_policy" "portal_inbound_dlq" {
  queue_url = aws_sqs_queue.portal_inbound_dlq.id

  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.portal_inbound.arn]
  })
}
