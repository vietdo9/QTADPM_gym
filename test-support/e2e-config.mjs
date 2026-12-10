export const e2eBaseURL = process.env.NHIPTAP_E2E_URL?.replace(/\/+$/, '');

export function assertLocalE2EURL(value = e2eBaseURL) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error('Account E2E tests only run against an HTTP loopback server.');
  }
  return url.origin;
}
