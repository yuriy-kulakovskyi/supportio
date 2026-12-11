/// <reference types="node" />
import { TextDecoder, TextEncoder } from 'node:util';

// jsdom has no TextEncoder/TextDecoder; React Router uses them on import.
Object.assign(globalThis, { TextDecoder, TextEncoder });
