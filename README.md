# Supportio

An app that lets customers get support from businesses over the phone, answered by AI voice agents.

## What it does

A customer calls a business's support number. Instead of waiting for a human, they talk to an AI voice assistant (powered by [Vapi](https://vapi.ai)). While the call is running, the assistant can look things up:

- **Knowledge base:** the business's own FAQs, policies and docs, so answers are grounded in what the business has actually written, not guesses.
- **Call history:** what this caller asked about before, so they don't have to explain their problem again.
- **Resolved cases:** problems other customers had that the business has already solved, along with how they were solved.

## It learns from every call

When a call ends, Supportio saves the conversation and picks out the issues that were resolved and how they were fixed. Those resolved cases are shared by all the AI agents of the same business, so a problem solved on one call can be answered right away on the next one, by any of the business's agents.

## Who it's for

- **Businesses** that want round-the-clock phone support without a full call center. Each business can run several agents that share what they learn.
- **Customers**, who get quick, consistent answers over a normal phone call without waiting on hold.

## Components

- **supportio-call-engine:** the backend micro-service. It routes each incoming call to the right business's agent, runs the agent's lookups using semantic search over the business's data, records calls and pulls out resolved cases.
