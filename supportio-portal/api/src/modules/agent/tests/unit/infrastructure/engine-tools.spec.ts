import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { ENGINE_TOOLS } from '@modules/agent/infrastructure/vapi/engine-tools';

// The engine's own copy, which its tests hold its tools to. Read from the
// monorepo, so a tool changed on one side fails here until both agree.
const CONTRACT = resolve(
  __dirname,
  '../../../../../../../../supportio-call-engine/src/application/tools/contract/vapi-tools.json',
);

interface ToolDefinition {
  function: { name: string };
}

const byName = (tools: readonly ToolDefinition[]) =>
  [...tools].sort((a, b) => a.function.name.localeCompare(b.function.name));

describe('ENGINE_TOOLS', () => {
  it('matches the engine’s tool contract', () => {
    const contract = JSON.parse(
      readFileSync(CONTRACT, 'utf8'),
    ) as ToolDefinition[];

    // The order on an assistant doesn't matter; every field does.
    expect(byName(ENGINE_TOOLS)).toEqual(byName(contract));
  });
});
