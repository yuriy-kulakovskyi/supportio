output "environment" {
  value = local.environment
}

output "region" {
  value = var.region
}

# AWS_REGION and the queue URLs go into each service's .env file.
output "engine_inbound_queue_url" {
  description = "SQS_ENGINE_INBOUND_QUEUE_URL (portal) / SQS_INBOUND_QUEUE_URL (engine)."
  value       = aws_sqs_queue.engine_inbound.url
}

output "portal_inbound_queue_url" {
  description = "SQS_PORTAL_INBOUND_QUEUE_URL (portal) / SQS_OUTBOUND_QUEUE_URL (engine)."
  value       = aws_sqs_queue.portal_inbound.url
}

output "engine_inbound_dlq_url" {
  value = aws_sqs_queue.engine_inbound_dlq.url
}

output "portal_inbound_dlq_url" {
  value = aws_sqs_queue.portal_inbound_dlq.url
}

output "knowledge_bucket" {
  description = "S3_KNOWLEDGE_BUCKET for both services."
  value       = aws_s3_bucket.knowledge.bucket
}

output "engine_user" {
  value = aws_iam_user.engine.name
}

output "portal_user" {
  value = aws_iam_user.portal.name
}

# Only with create_access_keys. Read one with:
#   terraform output -raw portal_secret_access_key
output "engine_access_key_id" {
  value = var.create_access_keys ? aws_iam_access_key.engine[0].id : null
}

output "engine_secret_access_key" {
  value     = var.create_access_keys ? aws_iam_access_key.engine[0].secret : null
  sensitive = true
}

output "portal_access_key_id" {
  value = var.create_access_keys ? aws_iam_access_key.portal[0].id : null
}

output "portal_secret_access_key" {
  value     = var.create_access_keys ? aws_iam_access_key.portal[0].secret : null
  sensitive = true
}

output "alerts_topic" {
  value = aws_sns_topic.alerts.arn
}
