// A local message (never sent to the engine): switch the Vapi assistant to a
// new secret once the engine has been sent it.
export const AGENT_SECRET_SWITCH = 'agent.secret-switch';

export interface AgentSecretSwitchPayload {
  agent_id: string;
  business_id: string;
  // The agent.upserted that carries the same secret to the engine.
  upserted_event_id: string;
}

// The handler's view: the payload with the secret the relay merged in.
export interface AgentSecretSwitch extends AgentSecretSwitchPayload {
  webhook_secret: string;
}
