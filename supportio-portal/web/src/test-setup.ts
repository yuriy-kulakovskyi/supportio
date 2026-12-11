/// <reference types="node" />
import { TextDecoder, TextEncoder } from 'node:util';

import { configure } from '@testing-library/react';

// jsdom has no TextEncoder/TextDecoder; React Router uses them on import.
Object.assign(globalThis, { TextDecoder, TextEncoder });

// The first test to sign in loads the whole portal chunk (every page, AG Grid
// and AG Charts). With other packages' tests running alongside, that can
// outlast the default 1s wait, so finds wait up to 5s; passing tests are as
// fast as before.
configure({ asyncUtilTimeout: 5000 });
