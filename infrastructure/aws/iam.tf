# One user per service, each allowed exactly its side of the contract and
# nothing else. Access keys: see create_access_keys and README.md.

locals {
  # Reading a queue: long-poll, delete after commit, extend the visibility
  # while a long message is still being processed.
  consume_actions = [
    "sqs:ReceiveMessage",
    "sqs:DeleteMessage",
    "sqs:ChangeMessageVisibility",
    "sqs:GetQueueAttributes",
  ]
  # KMS-encrypted queues also need the key: decrypt to read, a data key to send.
  kms_actions = ["kms:Decrypt", "kms:GenerateDataKey"]
}

# ---- Call engine -------------------------------------------------------------

resource "aws_iam_user" "engine" {
  name = "${local.prefix}-engine"
}

data "aws_iam_policy_document" "engine" {
  statement {
    sid       = "ConsumeEngineInbound"
    actions   = local.consume_actions
    resources = [aws_sqs_queue.engine_inbound.arn]
  }

  statement {
    sid       = "SendToPortal"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.portal_inbound.arn]
  }

  statement {
    sid       = "ReadKnowledgeSnapshots"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.knowledge.arn}/*"]
  }

  dynamic "statement" {
    for_each = var.use_kms ? [1] : []
    content {
      sid       = "UseQueueKey"
      actions   = local.kms_actions
      resources = [aws_kms_key.queues[0].arn]
    }
  }
}

resource "aws_iam_user_policy" "engine" {
  name   = "${local.prefix}-engine"
  user   = aws_iam_user.engine.name
  policy = data.aws_iam_policy_document.engine.json
}

# ---- Portal ------------------------------------------------------------------

resource "aws_iam_user" "portal" {
  name = "${local.prefix}-portal"
}

data "aws_iam_policy_document" "portal" {
  statement {
    sid       = "SendToEngine"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.engine_inbound.arn]
  }

  statement {
    sid       = "ConsumePortalInbound"
    actions   = local.consume_actions
    resources = [aws_sqs_queue.portal_inbound.arn]
  }

  statement {
    sid       = "WriteKnowledgeSnapshots"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.knowledge.arn}/*"]
  }

  dynamic "statement" {
    for_each = var.use_kms ? [1] : []
    content {
      sid       = "UseQueueKey"
      actions   = local.kms_actions
      resources = [aws_kms_key.queues[0].arn]
    }
  }
}

resource "aws_iam_user_policy" "portal" {
  name   = "${local.prefix}-portal"
  user   = aws_iam_user.portal.name
  policy = data.aws_iam_policy_document.portal.json
}

# ---- Optional access keys (secrets end up in the state) ---------------------

resource "aws_iam_access_key" "engine" {
  count = var.create_access_keys ? 1 : 0
  user  = aws_iam_user.engine.name
}

resource "aws_iam_access_key" "portal" {
  count = var.create_access_keys ? 1 : 0
  user  = aws_iam_user.portal.name
}
