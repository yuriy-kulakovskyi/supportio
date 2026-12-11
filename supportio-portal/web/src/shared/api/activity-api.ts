import type {
  Call,
  CallerProfile,
  CallSummary,
  Page,
  ResolvedCase,
} from '@shared/api/portal-api.interfaces';
import { request } from '@shared/api/portal-api';
import { toQuery } from '@shared/api/query';

const id = (value: string) => encodeURIComponent(value);

// The API's page cap for calls, caller profiles and resolved cases.
export const PAGE_SIZE_MAX = 100;

export function listCalls(filter: {
  agentId?: string;
  callerProfileId?: string;
  from?: string;
  cursor?: string;
  limit?: number;
}): Promise<Page<CallSummary>> {
  return request(`/calls${toQuery(filter)}`);
}

export function getCall(callId: string): Promise<Call> {
  return request(`/calls/${id(callId)}`);
}

export function listCallerProfiles(filter: {
  search?: string;
  cursor?: string;
  limit?: number;
}): Promise<Page<CallerProfile>> {
  return request(`/caller-profiles${toQuery(filter)}`);
}

export function deleteCallerProfile(profileId: string): Promise<CallerProfile> {
  return request(`/caller-profiles/${id(profileId)}`, { method: 'DELETE' });
}

export function listResolvedCases(filter: {
  agentId?: string;
  search?: string;
  cursor?: string;
  limit?: number;
}): Promise<Page<ResolvedCase>> {
  return request(`/bottlenecks${toQuery(filter)}`);
}

export function deleteResolvedCase(caseId: string): Promise<ResolvedCase> {
  return request(`/bottlenecks/${id(caseId)}`, { method: 'DELETE' });
}
