# The engine's tools on a Vapi assistant

What the business service (the portal) sets on every assistant it creates, so
the voice agent can call the engine during a call.

## The tools

[`vapi-tools.json`](vapi-tools.json) holds the three definitions exactly as
they go into the assistant's `model.tools`, inline (Vapi calls these
"transient" tools; they don't appear in the dashboard's Tools tab):

| Tool | Looks up |
|---|---|
| `search_knowledge_base` | the business's knowledge: policies, prices, hours, procedures |
| `search_resolved_cases` | how this business's agents solved a problem like the caller's before |
| `search_call_history` | this caller's name and earlier calls with this agent |

Each takes one argument, `query` (string, required).

Kept in step by two tests: the engine's `test_tool_contract.py` holds the
tools' code to the file, and the portal's `engine-tools.spec.ts` holds
`ENGINE_TOOLS` to it. To change a tool:

1. Change its `definition`; the engine's test now fails and shows the diff.
2. Make the same change in this file, then in the portal's `engine-tools.ts`.
3. Re-sync existing agents (`POST /agents/:id/sync`), which pushes the new
   definitions to their assistants.

## Where Vapi sends the calls

- **URL:** the assistant's `server.url`, the engine's `POST /vapi/webhook`. The
  tools have no server of their own, so they use the assistant's.
- **Secret:** the assistant's `server.headers["X-Vapi-Secret"]`, the agent's own
  random 32-byte secret. The engine also accepts `Authorization: Bearer <secret>`.
- **Messages:** the assistant's `serverMessages` is
  `["tool-calls", "end-of-call-report"]`; the engine ignores anything else.
- The phone number is not on the assistant: its own server (same URL, the
  shared `VAPI_ROUTING_SECRET`) receives the `assistant-request` that picks
  the assistant per call; see "Inbound routing" in
  `docs/tasks/phase-3-node-integration.md`.

## The reply

Always HTTP 200, one entry per tool call, in Vapi's format:

```json
{"results": [{"toolCallId": "call_abc", "result": "…text the agent reads…"}]}
```

- A lookup that finds nothing still has a `result`, saying so.
- A lookup slower than the engine's tool timeout (5 s) answers
  `"I couldn't look that up right now."`, so the caller never hears dead air.
- A call the engine can't serve (unknown tool, a number with no agent) has
  `"error"` in place of `"result"`, with a short fixed reason and no details.
