// Claude proxy for the language drills. The Anthropic key stays on the server.
import { getStore } from '@netlify/blobs';
import ai from '../lib/ai.js';

export default async (req) => ai.handleAiRequest(req, {
  env: process.env,
  fetchImpl: fetch,
  store: () => getStore({ name: 'rate-limits', consistency: 'strong' }),
});
