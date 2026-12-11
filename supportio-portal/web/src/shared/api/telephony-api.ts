import type {
  Agent,
  AgentInput,
  AvailableNumber,
  PhoneNumber,
} from '@shared/api/portal-api.interfaces';
import { request } from '@shared/api/portal-api';
import { toQuery } from '@shared/api/query';

const id = (value: string) => encodeURIComponent(value);

export function searchAvailableNumbers(criteria: {
  country: string;
  areaCode?: string;
  contains?: string;
}): Promise<AvailableNumber[]> {
  return request(`/phone-numbers/available${toQuery(criteria)}`);
}

export function rentPhoneNumber(number: string): Promise<PhoneNumber> {
  return request('/phone-numbers', {
    method: 'POST',
    data: JSON.stringify({ number }),
  });
}

export function releasePhoneNumber(
  phoneNumberId: string,
): Promise<PhoneNumber> {
  return request(`/phone-numbers/${id(phoneNumberId)}`, { method: 'DELETE' });
}

export function listAgents(): Promise<Agent[]> {
  return request('/agents');
}

export function getAgent(agentId: string): Promise<Agent> {
  return request(`/agents/${id(agentId)}`);
}

export function createAgent(input: AgentInput): Promise<Agent> {
  return request('/agents', { method: 'POST', data: JSON.stringify(input) });
}

export function updateAgent(
  agentId: string,
  changes: Partial<AgentInput>,
): Promise<Agent> {
  return request(`/agents/${id(agentId)}`, {
    method: 'PATCH',
    data: JSON.stringify(changes),
  });
}

export function syncAgent(agentId: string): Promise<Agent> {
  return request(`/agents/${id(agentId)}/sync`, { method: 'POST' });
}

export function deleteAgent(agentId: string): Promise<Agent> {
  return request(`/agents/${id(agentId)}`, { method: 'DELETE' });
}
