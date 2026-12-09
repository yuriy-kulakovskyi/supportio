// The tools the call engine answers on its webhook, set on every assistant.
// The engine owns them: a copy of its contract,
// supportio-call-engine/src/application/tools/contract/vapi-tools.json,
// which engine-tools.spec.ts holds this to. After a change, re-sync existing
// agents so their assistants get it.
export const ENGINE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description:
        "Look up company-specific facts in this agent's knowledge " +
        'base: policies, pricing, hours, procedures, product ' +
        'details, account rules. Call it whenever answering needs ' +
        'information about THIS company that you were not told in ' +
        'your instructions. Do NOT call it for greetings, small ' +
        'talk, general world knowledge, or anything already ' +
        'covered by your instructions.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              "The caller's question, rephrased as a " +
              'standalone search query.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_resolved_cases',
      description:
        'Look up how this support team PREVIOUSLY SOLVED a problem ' +
        "like the caller's, drawing on the resolved cases of all " +
        'past callers of this business. Use it when the caller ' +
        'reports a problem, fault or blocker and you need a known ' +
        'fix or workaround. ' +
        'Do NOT use it for company facts such as policies, pricing ' +
        'or hours -- that is search_knowledge_base -- and NOT for ' +
        'what THIS caller said on earlier calls, which is ' +
        'search_call_history.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'The problem the caller is reporting, as a ' +
              'standalone search query.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_call_history',
      description:
        'Recall who THIS caller is -- including their name -- and ' +
        'what they discussed on previous calls. Use it when they ' +
        'ask whether you remember them or their name, when they ' +
        "refer to an earlier conversation ('as I said last time', " +
        "'about my previous request', 'did you sort out my " +
        "issue'), or when knowing their history would change your " +
        'answer. Do NOT use it for company facts -- that is ' +
        'search_knowledge_base -- and not for anything said ' +
        'earlier in THIS call, which you already know.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'What to look for in their past calls, as a ' +
              'standalone search query.',
          },
        },
        required: ['query'],
      },
    },
  },
] as const;
