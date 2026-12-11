# Supportio

An app that lets customers get support from businesses over the phone, answered by AI voice agents.

## What it does

A customer calls a business's support number. Instead of waiting for a human, they talk to an AI voice assistant (powered by [Vapi](https://vapi.ai)). While the call is running, the assistant can look things up:

- **Knowledge base:** the business's own FAQs, policies and docs, so answers are grounded in what the business has actually written, not guesses.
- **Call history:** what this caller asked about before, so they don't have to explain their problem again.
- **Resolved cases:** problems other customers had that the business has already solved, along with how they were solved.

**Bonus:** on the portal, businesses are able to create API keys, which can be used for embed components. Embed components - are the components, which contain business phone number, they have the inside logic, that checks their phone number availability (if an account connected to a phone number is suspended, they inform that phone number can't be placed and is unavailable.)

## It learns from every call

When a call ends, Supportio saves the conversation and picks out the issues that were resolved and how they were fixed. Those resolved cases are shared by all the AI agents of the same business, so a problem solved on one call can be answered right away on the next one, by any of the business's agents.

## Who it's for

- **Businesses** that want round-the-clock phone support without a full call center. Each business can run several agents that share what they learn.
- **Customers**, who get quick, consistent answers over a normal phone call without waiting on hold.

## Components

- **supportio-call-engine:** the backend micro-service. It routes each incoming call to the right business's agent, runs the agent's lookups using semantic search over the business's data, records calls and pulls out resolved cases.

- **supportio-portal:** the monolith app (the second micro-service). It is the portal, where users are able to rent phone numbers, register and setup agents, which will answer users' questions, according to knowledge documents uploaded by businesses through the portal. It is wired by turbo repo config and has 3 main components:

**api** - api of the portal

**web** - ui of the portal

**packages** - folder foe the shared component, which allows businesses to include their phone number on their landings.

## Services communication and project's architecture
From the technical side, supportio is the app, which has Service-Oriented Architecture(SOA) and uses microservices communication. Each service has its own database and transfers needed information sending snapshots using SQS. Communication is asynchronous and is set up by AWS SQS + S3, also there's DLQ set up alongside with EventBridge. SQS uses long polling and sends the message to DLQ after 5 failed attempts. SNS is also set up to send alarms in such cases.

As for architecture, there are bunch of tools used by each service:
**call-engine** uses FastAPI, because it allows to setup agents' logic easily, moreover it uses SQLAlchemy for communication with PostgreSQL database.
**portal** API is written on NestJS + drizzle as orm. Web is written on React + Webpack 5 which allows set up of Module Federation without unwanted bottlenecks.