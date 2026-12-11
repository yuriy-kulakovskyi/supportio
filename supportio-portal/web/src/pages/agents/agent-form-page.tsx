import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'react-toastify';

import { listPhoneNumbers } from '@shared/api/portal-api';
import type { Agent, AgentInput } from '@shared/api/portal-api.interfaces';
import {
  createAgent,
  getAgent,
  listAgents,
  updateAgent,
} from '@shared/api/telephony-api';
import {
  AGENT_LANGUAGES,
  AGENT_VOICES,
  DEFAULT_CALL_MINUTES,
  DEFAULT_LANGUAGE,
  DEFAULT_VOICE,
  MAX_CALL_MINUTES,
  MIN_CALL_MINUTES,
  NAME_MAX_LENGTH,
  voiceLabel,
} from '@shared/config/agent.constants';
import { errorMessage } from '@shared/lib/errors';
import { useAsync } from '@shared/lib/use-async';
import { primaryButton, secondaryButton } from '@shared/ui/button';
import { FIELD, FIELD_LABEL, HINT, TEXTAREA } from '@shared/ui/form';
import { ArrowLeftIcon } from '@shared/ui/icons';
import { LoadState, PageHeader, Panel, Pill } from '@shared/ui/page';

import { SYNC_PILL } from '@pages/agents/agents-page';

interface FormData {
  agent: Agent | null;
  // Numbers this agent may answer: free ones, plus its own.
  numbers: { id: string; number: string }[];
}

async function loadForm(agentId: string | undefined): Promise<FormData> {
  const [agent, numbers, agents] = await Promise.all([
    agentId ? getAgent(agentId) : Promise.resolve(null),
    listPhoneNumbers(),
    listAgents(),
  ]);
  const taken = new Set(
    agents.filter((a) => a.id !== agentId).map((a) => a.phoneNumberId),
  );
  return {
    agent,
    numbers: numbers
      .filter((n) => !n.releasedAt && !taken.has(n.id))
      .map(({ id, number }) => ({ id, number })),
  };
}

export function AgentFormPage() {
  const { agentId } = useParams();
  const form = useAsync(() => loadForm(agentId), [agentId]);

  return (
    <>
      <Link
        className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        to="/agents"
      >
        <ArrowLeftIcon size={14} /> Agents
      </Link>
      {!form.data ? (
        <LoadState error={form.error} onRetry={form.reload} />
      ) : (
        // Keyed, so the fields start from the loaded agent.
        <AgentForm data={form.data} key={form.data.agent?.id ?? 'new'} />
      )}
    </>
  );
}

function AgentForm({ data }: { data: FormData }) {
  const navigate = useNavigate();
  const { agent, numbers } = data;
  const [values, setValues] = useState<AgentInput>(() => ({
    phoneNumberId: agent?.phoneNumberId ?? numbers[0]?.id ?? '',
    name: agent?.name ?? '',
    systemPrompt: agent?.systemPrompt ?? '',
    description: agent?.description ?? null,
    greeting: agent?.greeting ?? null,
    voice: agent?.voice ?? DEFAULT_VOICE,
    language: agent?.language ?? DEFAULT_LANGUAGE,
    maxCallDuration: agent?.maxCallDuration ?? DEFAULT_CALL_MINUTES * 60,
  }));
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof AgentInput>(key: K, value: AgentInput[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const input: AgentInput = {
        ...values,
        description: values.description?.trim() || null,
        greeting: values.greeting?.trim() || null,
      };
      if (agent) await updateAgent(agent.id, input);
      else await createAgent(input);
      toast.success(agent ? 'Agent saved.' : 'Agent created.');
      void navigate('/agents');
    } catch (error) {
      toast.error(errorMessage(error, 'The agent could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        actions={
          agent && (
            <Pill tone={SYNC_PILL[agent.syncStatus].tone}>
              {SYNC_PILL[agent.syncStatus].label}
            </Pill>
          )
        }
        description={
          agent
            ? 'Changes go live on the agent’s next call.'
            : 'The agent starts answering its number once it is live.'
        }
        title={agent ? agent.name : 'New agent'}
      />
      <form
        className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
        onSubmit={(event) => void submit(event)}
      >
        <Panel title="Persona">
          <div className="grid gap-4">
            <label className={FIELD_LABEL}>
              Name
              <input
                className={FIELD}
                maxLength={NAME_MAX_LENGTH}
                onChange={(event) => set('name', event.target.value)}
                placeholder="e.g. Front desk"
                required
                value={values.name}
              />
            </label>
            <label className={FIELD_LABEL}>
              <span>
                Description{' '}
                <span className="font-normal text-muted">(optional)</span>
              </span>
              <input
                className={FIELD}
                onChange={(event) => set('description', event.target.value)}
                placeholder="What this agent is for"
                value={values.description ?? ''}
              />
            </label>
            <label className={FIELD_LABEL}>
              <span>
                Greeting{' '}
                <span className="font-normal text-muted">(optional)</span>
              </span>
              <input
                className={FIELD}
                onChange={(event) => set('greeting', event.target.value)}
                placeholder="e.g. Thanks for calling Acme, how can I help?"
                value={values.greeting ?? ''}
              />
            </label>
            <div className="grid gap-1.5">
              <label className={FIELD_LABEL}>
                Instructions
                <textarea
                  aria-describedby="instructions-hint"
                  className={`${TEXTAREA} min-h-56`}
                  onChange={(event) => set('systemPrompt', event.target.value)}
                  placeholder="How the agent should behave, what it may and may not do, and when to hand over."
                  required
                  value={values.systemPrompt}
                />
              </label>
              <span className={HINT} id="instructions-hint">
                Your knowledge documents are added to this automatically.
              </span>
            </div>
          </div>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Call settings">
            <div className="grid gap-4">
              <div className="grid gap-1.5">
                <label className={FIELD_LABEL}>
                  Phone number
                  <select
                    aria-describedby={
                      numbers.length ? undefined : 'number-hint'
                    }
                    className={FIELD}
                    onChange={(event) =>
                      set('phoneNumberId', event.target.value)
                    }
                    required
                    value={values.phoneNumberId}
                  >
                    {!numbers.length && (
                      <option value="">No free numbers</option>
                    )}
                    {numbers.map((number) => (
                      <option key={number.id} value={number.id}>
                        {number.number}
                      </option>
                    ))}
                  </select>
                </label>
                {!numbers.length && (
                  <span className={HINT} id="number-hint">
                    <Link className="text-accent" to="/phone-numbers">
                      Rent a number
                    </Link>{' '}
                    first: each agent answers its own.
                  </span>
                )}
              </div>
              <label className={FIELD_LABEL}>
                Voice
                <select
                  className={FIELD}
                  onChange={(event) => set('voice', event.target.value)}
                  value={values.voice}
                >
                  {AGENT_VOICES.map((voice) => (
                    <option key={voice} value={voice}>
                      {voiceLabel(voice)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={FIELD_LABEL}>
                Language
                <select
                  className={FIELD}
                  onChange={(event) => set('language', event.target.value)}
                  value={values.language}
                >
                  {AGENT_LANGUAGES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={FIELD_LABEL}>
                Longest call (minutes)
                <input
                  className={FIELD}
                  max={MAX_CALL_MINUTES}
                  min={MIN_CALL_MINUTES}
                  onChange={(event) =>
                    set(
                      'maxCallDuration',
                      Math.round(Number(event.target.value) * 60),
                    )
                  }
                  required
                  type="number"
                  value={values.maxCallDuration / 60}
                />
              </label>
            </div>
          </Panel>
          <div className="flex gap-3">
            <button
              className={primaryButton}
              disabled={saving || !values.phoneNumberId}
              type="submit"
            >
              {saving ? 'Saving…' : agent ? 'Save agent' : 'Create agent'}
            </button>
            <Link className={secondaryButton} to="/agents">
              Cancel
            </Link>
          </div>
        </div>
      </form>
    </>
  );
}
