import * as assert from 'assert';
import { FrontendController } from '../src/frontend/frontend.controller';

/**
 * Integration guard for the merged HTML presentation controller (UI-01 phương án 2).
 *
 * `app.controller.ts` was removed: it was never registered in any module
 * (AppModule has no `controllers` array), so it was dead code duplicating the
 * same 7 routes as `frontend.controller.ts`.
 *
 * This spec locks the behaviour that must survive the merge:
 *  - every presentation route still exists exactly once,
 *  - the JWT-verified session check is the one in effect (a forged/garbage
 *    cookie must NOT be treated as a valid session),
 *  - unauthenticated users are redirected to /login and their cookies cleared.
 */

/** Minimal express-like request/response doubles. */
function makeReq(overrides: any = {}) {
  return { query: {}, cookies: {}, hostname: 'localhost', ...overrides } as any;
}

function makeRes() {
  const res: any = {
    headers: {} as Record<string, string>,
    cookies: [] as any[],
    body: undefined as any,
    statusCode: 200,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    clearCookie(name: string, opts?: any) {
      this.cookies.push({ name, opts });
    },
    redirect(url: string) {
      this.body = { redirect: url };
      return this;
    },
    json(payload: any) {
      this.body = { json: payload };
      return this;
    },
    send(payload: any) {
      this.body = { send: payload };
      return this;
    },
  };
  return res;
}

/** A JwtService double: only tokens signed with the real secret verify. */
function makeJwt(valid: string[]) {
  return {
    verify(token: string) {
      if (!valid.includes(token)) {
        throw new Error('invalid signature');
      }
      return { sub: 'probe-user' };
    },
  } as any;
}

const VALID_TOKEN = 'a'.repeat(40); // >20 chars so length gate passes
const GARBAGE_TOKEN = 'not-a-real-jwt-token-at-all-but-long-enough';

const controller = new FrontendController(makeJwt([VALID_TOKEN]));

// ---------------------------------------------------------------------------
// 1. Route inventory: exactly the 7 presentation routes + root
// ---------------------------------------------------------------------------
const routes: string[] = [];
for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(controller))) {
  if (key === 'constructor') continue;
  const fn = (controller as any)[key];
  if (typeof fn !== 'function') continue;
  const meta = Reflect.getMetadata('path', fn);
  const methodCode = Reflect.getMetadata('method', fn);
  if (meta === undefined) continue;
  const method = methodCode === 1 ? 'POST' : 'GET';
  routes.push(`${method}:${meta}`);
}

const expected = [
  'GET:/',
  'GET:login',
  'GET:dashboard',
  'GET:control-panel',
  'GET:reset-session',
  'POST:reset-session',
  'GET:auth/clear-session',
  'GET:manager',
  'GET:ops',
].sort();

assert.deepStrictEqual(
  routes.slice().sort(),
  expected,
  `Presentation route set changed. Got: ${JSON.stringify(routes.slice().sort())}`,
);

// ---------------------------------------------------------------------------
// 2. Unauthenticated access is rejected (JWT verify is in effect)
// ---------------------------------------------------------------------------
{
  const res = makeRes();
  (controller as any).getDashboardPage(makeReq({ cookies: { access_token: GARBAGE_TOKEN } }), res);
  assert.deepStrictEqual(res.body, { redirect: '/login' }, 'Garbage token must redirect to /login');
  assert.ok(res.cookies.length > 0, 'Invalid session must clear cookies');
}

{
  const res = makeRes();
  (controller as any).getControlPanelPage(makeReq({ cookies: { access_token: GARBAGE_TOKEN } }), res);
  assert.deepStrictEqual(res.body, { redirect: '/login' }, 'Garbage token must redirect to /login');
}

{
  const res = makeRes();
  (controller as any).getDashboardPage(makeReq(), res);
  assert.deepStrictEqual(res.body, { redirect: '/login' }, 'No cookie must redirect to /login');
}

// ---------------------------------------------------------------------------
// 3. Authenticated access renders the control panel
// ---------------------------------------------------------------------------
{
  const res = makeRes();
  (controller as any).getDashboardPage(makeReq({ cookies: { access_token: VALID_TOKEN } }), res);
  assert.ok(res.body && res.body.send, 'Authenticated /dashboard must render HTML');
  assert.ok(String(res.body.send).includes('<div id="app"'), 'Control panel HTML expected');
  assert.strictEqual(res.headers['Content-Type'], 'text/html; charset=utf-8');
}

{
  const res = makeRes();
  (controller as any).getControlPanelPage(makeReq({ cookies: { lorawan_token: VALID_TOKEN } }), res);
  assert.ok(res.body && res.body.send, 'Authenticated /control-panel must render HTML');
}

// ---------------------------------------------------------------------------
// 4. Root redirect depends on a VALID token (this is what app.controller lost)
// ---------------------------------------------------------------------------
{
  const res = makeRes();
  (controller as any).root(makeReq({ cookies: { access_token: GARBAGE_TOKEN } }), res);
  assert.deepStrictEqual(res.body, { redirect: '/login' }, 'Garbage token at / must go to /login');
}
{
  const res = makeRes();
  (controller as any).root(makeReq({ cookies: { access_token: VALID_TOKEN } }), res);
  assert.deepStrictEqual(res.body, { redirect: '/dashboard' }, 'Valid token at / must go to /dashboard');
}
{
  const res = makeRes();
  (controller as any).root(makeReq({ query: { logout: '1' }, cookies: { access_token: VALID_TOKEN } }), res);
  assert.deepStrictEqual(res.body, { redirect: '/login?cleared=1' }, 'Logout must clear session');
  assert.ok(res.cookies.length > 0, 'Logout must clear cookies');
}

// ---------------------------------------------------------------------------
// 5. Session reset + ops/manager redirects
// ---------------------------------------------------------------------------
{
  const res = makeRes();
  (controller as any).resetSessionPost(res);
  assert.deepStrictEqual(res.body, { json: { success: true, message: 'Session cleared successfully' } });
}
{
  const res = makeRes();
  (controller as any).getOpsRedirect(makeReq({ hostname: 'core.local' }), res);
  assert.deepStrictEqual(res.body, { redirect: 'http://core.local:3099/manager' });
}
{
  const res = makeRes();
  (controller as any).getManagerRedirect(makeReq({ hostname: 'core.local' }), res);
  assert.deepStrictEqual(res.body, { redirect: 'http://core.local:3099/manager' });
}

console.log('FrontendController merged-routes guard verified (9 routes, JWT session check, redirects, session reset).');
