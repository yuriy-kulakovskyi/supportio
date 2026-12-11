import { BrowserRouter, Navigate, Route, Routes } from 'react-router';

import { AgentFormPage } from '@pages/agents/agent-form-page';
import { AgentsPage } from '@pages/agents/agents-page';
import { ApiKeysPage } from '@pages/api-keys/api-keys-page';
import { CallPage } from '@pages/calls/call-page';
import { CallsPage } from '@pages/calls/calls-page';
import { CallerProfilesPage } from '@pages/caller-profiles/caller-profiles-page';
import { EmbedComponentsPage } from '@pages/embed-components/embed-components-page';
import { KnowledgeDocumentPage } from '@pages/knowledge/knowledge-document-page';
import { KnowledgePage } from '@pages/knowledge/knowledge-page';
import { OverviewPage } from '@pages/overview/overview-page';
import { PhoneNumbersPage } from '@pages/phone-numbers/phone-numbers-page';
import { ProfilePage } from '@pages/profile/profile-page';
import { ResolvedCasesPage } from '@pages/resolved-cases/resolved-cases-page';
import { AppShell } from '@widgets/app-shell/app-shell';

// The signed-in portal: one page per module inside the shared shell.
export function PortalRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route element={<OverviewPage />} index />
          <Route element={<PhoneNumbersPage />} path="phone-numbers" />
          <Route element={<AgentsPage />} path="agents" />
          <Route element={<AgentFormPage />} path="agents/new" />
          <Route element={<AgentFormPage />} path="agents/:agentId" />
          <Route element={<KnowledgePage />} path="knowledge" />
          <Route element={<KnowledgeDocumentPage />} path="knowledge/new" />
          <Route
            element={<KnowledgeDocumentPage />}
            path="knowledge/:documentId"
          />
          <Route element={<CallsPage />} path="calls" />
          <Route element={<CallPage />} path="calls/:callId" />
          <Route element={<CallerProfilesPage />} path="caller-profiles" />
          <Route element={<ResolvedCasesPage />} path="resolved-cases" />
          <Route element={<EmbedComponentsPage />} path="embed-components" />
          <Route element={<ApiKeysPage />} path="api-keys" />
          <Route element={<ProfilePage />} path="profile" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
