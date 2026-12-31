// Test-server preload. Subscriber transports deliberately use canonical provider URLs.
// Redirect only the two synthetic adapters and refuse every other external fetch.
if (process.env.NODE_ENV !== 'test' || !process.env.OPRUN_TEST_READINESS) throw Error('Test server only');
const local = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input.url || input);
  if (url.hostname === '127.0.0.1') return local(input, init);
  const route = url.origin === 'https://api.telnyx.com' && url.pathname.startsWith('/v2/')
    ? '/telnyx' + url.pathname.slice(3)
    : url.origin === 'https://api.resend.com' ? '/resend' + url.pathname : null;
  const base = process.env.COMMS_MOCK_BASE;
  if (!route || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error('External fetch refused');
  return local(base + route + url.search, { ...init, redirect: 'error' });
};
