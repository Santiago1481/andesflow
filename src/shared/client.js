'use strict';

class UpstreamError extends Error {
  constructor(message, { status, data, response } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.data = data;
    this.response = response;
  }
}

/** Cliente HTTP JSON con timeout (Timeout Pattern). */
async function request(method, url, { body, headers = {}, timeoutMs = 2000 } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  return { status: res.status, ok: res.ok, data, headers: res.headers };
}

module.exports = { request, UpstreamError };
