// Shared helpers for the Pages Functions. Not a route: it exports no onRequest.
export const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json',
};

export const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: HEADERS });

export const preflight = (request) =>
  request.method === 'OPTIONS' ? new Response(null, { status: 204, headers: HEADERS }) : null;

// External generation is disabled in the commercial release.
export async function callAI() { throw new Error('EXTERNAL_AI_DISABLED'); }
export function friendlyError() { return 'External AI is unavailable in this release.'; }
