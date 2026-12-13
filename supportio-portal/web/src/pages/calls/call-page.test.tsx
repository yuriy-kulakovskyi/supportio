import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { getCall } from '@shared/api/activity-api';
import type { Call } from '@shared/api/portal-api.interfaces';
import { getAgent } from '@shared/api/telephony-api';
import { CallPage } from './call-page';

jest.mock('@shared/api/activity-api', () => ({
  getCall: jest.fn(),
}));
jest.mock('@shared/api/telephony-api', () => ({
  getAgent: jest.fn(),
}));

const call: Call = {
  id: 'call-1',
  agentId: 'agent-1',
  callerNumber: '+14155550123',
  callerName: 'Caller',
  calledAt: '2026-12-13T10:00:00.000Z',
  startedAt: null,
  endedAt: null,
  durationSeconds: 30,
  summary:
    '## Outcome\n\n- **Resolved** the issue.\n- Sent a follow-up email.\n\n<img src=x onerror=alert(1)>',
  transcript: null,
  transcriptTruncated: false,
};

describe('CallPage', () => {
  beforeEach(() => {
    jest.mocked(getCall).mockResolvedValue(call);
    jest.mocked(getAgent).mockRejectedValue(new Error('Agent not found'));
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('renders the call summary as formatted Markdown', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/calls/call-1']}>
        <Routes>
          <Route element={<CallPage />} path="calls/:callId" />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Outcome' }),
    ).toBeTruthy();
    expect(screen.getByRole('list').tagName).toBe('UL');
    expect(screen.getByText('Resolved').tagName).toBe('STRONG');
    expect(screen.getByText('Sent a follow-up email.')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });
});
