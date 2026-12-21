// One signed, content-pinned, create-only data migration. Remove the entry point after import.
import editor from './author-auth.mjs';
import { gamePlanOperation } from './game-plans.mjs';
export { AuthorSessions, OwnerPosts, SketchQuestions, SketchReviews } from './author-auth.mjs';

const endpoint = 'https://imjae-blog-author.imjae-game-dev-notes.workers.dev/_maintenance/one-plan';
const expires = Date.parse('2026-12-21T03:29:55.303Z');
const verificationKey = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEkjDjZvolz1Lq5kRkyIlRzj5R9pAoxrhuTFT/R6pgrvnxVs0I3iqN62fnp7Q8NbZDR36ysgSOr2Lrh1WXugGcVw==';
const expectedDigest = 'H9hRvF5eS4jH4GDu75L11CSmfLvzLIWJaLRF/XPXV+A=';
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const reply = (status, result) => new Response(result ? JSON.stringify(result) : null, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'application/json' }
});

async function migrate(request, env) {
  const sig = request.headers.get('X-Plan-Signature') || '';
  if (request.method !== 'POST' || Date.now() >= expires || env.ALLOWED_GITHUB_ID !== '37284282' ||
      !env.OWNER_POSTS || !env.GITHUB_CLIENT_SECRET || !env.AUTHOR_SESSIONS ||
      ['Origin', 'Cookie', 'Content-Encoding'].some(h => request.headers.has(h)) ||
      request.headers.get('Content-Type') !== 'application/json' ||
      request.headers.get('Content-Length') !== '18647' || !/^[a-zA-Z0-9+/]{86}==$/.test(sig)) return reply(403);
  const bytes = await request.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  if (btoa(String.fromCharCode(...new Uint8Array(digest))) !== expectedDigest) return reply(403);
  const key = await crypto.subtle.importKey('spki', decode(verificationKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decode(sig), bytes)) return reply(403);

  const { title, folder, body, documentId, audience } = JSON.parse(new TextDecoder().decode(bytes));
  if (audience !== endpoint || !/^[a-f0-9-]{36}$/.test(documentId)) return reply(403);
  const run = (op, args = {}) => gamePlanOperation(env, op, { id: 'oms', section: 'plans', ...args });
  async function matches() {
    const list = await run('game-plan-list');
    if (!list.ok) throw new Error('list');
    return (await list.json()).documents.filter(d => d.id === documentId || d.title === title);
  }
  const before = await matches();
  if (before.length > 1) return reply(409);
  if (!before.length) {
    if (Date.now() >= expires) return reply(403);
    const saved = await run('game-plan-document-save', { documentId, title, folder, body, version: 0 });
    if (saved.status !== 201) return reply(saved.status === 409 ? 409 : 503);
  }

  // Validate the durable record and its separate index. Never return private content.
  const rows = await matches();
  const row = rows[0];
  if (rows.length !== 1 || row.title !== title || row.folder !== folder ||
      row.id !== (before[0]?.id ?? documentId)) return reply(409);
  const response = await run('game-plan-document-get', { documentId: row.id });
  if (!response.ok) return reply(503);
  const record = await response.json();
  if (record.id !== row.id || record.version !== row.version || record.title !== title ||
      record.folder !== folder || record.body !== body) return reply(409);
  return reply(before.length ? 200 : 201, { id: row.id, version: row.version, verified: true });
}

export default {
  async fetch(request, env, ctx) {
    if (request.url !== endpoint) return editor.fetch(request, env, ctx);
    try { return await migrate(request, env); } catch { return reply(503); }
  }
};
