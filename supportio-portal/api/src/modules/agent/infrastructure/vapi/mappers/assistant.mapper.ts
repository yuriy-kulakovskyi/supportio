import {
  LLM_MODEL,
  LLM_PROVIDER,
  LLM_TEMPERATURE,
} from '@modules/agent/domain/constants/agent.constants';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { ENGINE_TOOLS } from '@modules/agent/infrastructure/vapi/engine-tools';

// Deepgram's phone-call model; it covers every language in LANGUAGES.
const TRANSCRIBER = { provider: 'deepgram', model: 'nova-2' } as const;

// The engine answers only these two; everything else would be noise.
const SERVER_MESSAGES = ['tool-calls', 'end-of-call-report'];

// The agent's settings as Vapi's assistant body. The description is left
// out: it is context for the call engine, not for the voice agent.
// No `server` here: it carries the secret, which only create and rotation
// know, and tools without a server of their own fall back to it.
export function toAssistantSettings(agent: AgentEntity) {
  const { persona, callSettings } = agent;
  const [voiceProvider, voiceId] = callSettings.voice.split(':');

  return {
    name: persona.name,
    // Without a greeting the model opens the call itself, rather than the
    // caller hearing silence.
    ...(persona.greeting
      ? {
          firstMessage: persona.greeting,
          firstMessageMode: 'assistant-speaks-first',
        }
      : {
          firstMessageMode:
            'assistant-speaks-first-with-model-generated-message',
        }),
    model: {
      provider: LLM_PROVIDER,
      model: LLM_MODEL,
      temperature: LLM_TEMPERATURE,
      messages: [{ role: 'system', content: persona.systemPrompt }],
      tools: ENGINE_TOOLS,
    },
    voice: { provider: voiceProvider, voiceId },
    transcriber: { ...TRANSCRIBER, language: callSettings.language },
    maxDurationSeconds: callSettings.maxCallDuration,
    serverMessages: SERVER_MESSAGES,
    analysisPlan: {
      minMessagesThreshold: 2,
      summaryPrompt:
        "Summarize the call in 2-3 concise bullet points covering the caller's issue and resolution. Return ONLY the results, don't respond like to a human, you are displaying the results to the portal for users to see the call summary",
      structuredDataPrompt:
        "Extract the caller's intent and urgency level from the transcript.",
      structuredDataSchema: {
        type: 'object',
        properties: {
          intent: { type: 'string' },
          urgency: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
          },
        },
        required: ['intent', 'urgency'],
      },
      successEvaluationPrompt:
        "Did the assistant accurately address the caller's main request?",
      successEvaluationRubric: 'PassFail',
    },
  };
}

// The engine reads the secret from this header on every webhook.
export function toServer(engineWebhookUrl: string, webhookSecret: string) {
  return {
    url: engineWebhookUrl,
    headers: { 'X-Vapi-Secret': webhookSecret },
  };
}
