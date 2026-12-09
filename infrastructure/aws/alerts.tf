# A message in a dead-letter queue means a receiver failed it five times: a
# person has to look. CloudWatch puts every alarm state change on
# EventBridge's default bus; a rule picks ours and emails them through SNS.

locals {
  dead_letter_queues = {
    engine = aws_sqs_queue.engine_inbound_dlq.name
    portal = aws_sqs_queue.portal_inbound_dlq.name
  }
}

resource "aws_cloudwatch_metric_alarm" "dead_letters" {
  for_each = local.dead_letter_queues

  alarm_name        = "${local.prefix}-${each.key}-dead-letters"
  alarm_description = "Messages failed five times and wait in ${each.value}."
  namespace         = "AWS/SQS"
  metric_name       = "ApproximateNumberOfMessagesVisible"
  dimensions        = { QueueName = each.value }
  statistic         = "Maximum"
  period            = 300
  # One period is enough: a dead letter never goes away by itself.
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  # An idle queue sends no data points; that is the good case.
  treat_missing_data = "notBreaching"
}

resource "aws_sns_topic" "alerts" {
  name = "${local.prefix}-alerts"
}

# Confirm it from the email AWS sends; nothing arrives before that.
resource "aws_sns_topic_subscription" "alerts_email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_event_rule" "alarms" {
  name        = "${local.prefix}-alarms"
  description = "Supportio ${local.environment} alarms going into ALARM."

  event_pattern = jsonencode({
    source        = ["aws.cloudwatch"]
    "detail-type" = ["CloudWatch Alarm State Change"]
    resources     = [for alarm in aws_cloudwatch_metric_alarm.dead_letters : alarm.arn]
    detail        = { state = { value = ["ALARM"] } }
  })
}

resource "aws_cloudwatch_event_target" "alarms_to_email" {
  rule = aws_cloudwatch_event_rule.alarms.name
  arn  = aws_sns_topic.alerts.arn

  # A readable line instead of the raw event.
  input_transformer {
    input_paths = {
      alarm  = "$.detail.alarmName"
      reason = "$.detail.state.reason"
      time   = "$.time"
    }
    input_template = "\"Supportio ${local.environment} alert at <time>: <alarm>. <reason> Check the dead-letter queue in the AWS console.\""
  }
}

# EventBridge may publish to the topic, for this rule only.
data "aws_iam_policy_document" "alerts_topic" {
  statement {
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.alerts.arn]

    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com"]
    }

    condition {
      test     = "ArnEquals"
      variable = "aws:SourceArn"
      values   = [aws_cloudwatch_event_rule.alarms.arn]
    }
  }
}

resource "aws_sns_topic_policy" "alerts" {
  arn    = aws_sns_topic.alerts.arn
  policy = data.aws_iam_policy_document.alerts_topic.json
}
