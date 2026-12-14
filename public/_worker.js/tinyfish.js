const tinyAgent = 'https://agent.tinyfish.ai/v1/automation/run-sse';
const tinySearch = 'https://api.search.tinyfish.ai';
const tinyFetch = 'https://api.fetch.tinyfish.ai';

export async function* readEvents(body, sse = false) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let data = [];
  try {
    while (true) {
      const chunk = await reader.read();
      buffer += chunk.value || '';
      const lines = buffer.split('\n');
      buffer = lines.pop();
      if (chunk.done) lines.push(buffer, '');
      for (const row of lines) {
        const line = row.trimEnd();
        if (!sse && line) yield JSON.parse(line);
        if (sse && line.startsWith('data:')) data.push(line.slice(5).trimStart());
        if (sse && !line && data.length) {
          const value = data.join('\n');
          data = [];
          if (value !== '[DONE]') yield JSON.parse(value);
        }
      }
      if (chunk.done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function httpError(status) {
  if (status === 401 || status === 403) return 'TinyFish rejected the request. Check the API key and its permissions.';
  if (status === 402) return 'The TinyFish allowance or wallet balance is exhausted.';
  if (status === 429) return 'TinyFish is rate limited. Try again shortly.';
  return 'TinyFish responded with HTTP ' + status + '.';
}

export async function discover(key, source, terms, signal, period = '') {
  const endpoint = new URL(tinySearch);
  endpoint.searchParams.set('query', 'site:' + source.domain + ' (hackathon OR "tech workshop" OR "coding competition") ' +
    terms + (period ? ' (' + period + ')' : ' upcoming'));
  const response = await fetch(endpoint, { signal, headers: { 'X-API-Key': key } });
  if (!response.ok) throw new Error(httpError(response.status));
  const payload = await response.json();
  const rows = payload.results ?? payload.data?.results ?? payload.data;
  if (!Array.isArray(rows)) return [];
  return rows.map(row => typeof row.url === 'string' && !row.url.includes('://') ? 'https://' + row.url : row.url).filter(url => {
    try {
      const target = new URL(url);
      return target.protocol === 'https:' &&
        (target.hostname === source.domain || target.hostname.endsWith('.' + source.domain) || target.hostname === source.alias);
    } catch {
      return false;
    }
  }).map(url => {
    const target = new URL(url);
    if (target.hostname === source.alias) target.hostname = source.domain;
    return target.href;
  }).slice(0, 4);
}

export async function readRegistrationPage(key, url, signal) {
  const response = await fetch(tinyFetch, {
    method: 'POST', headers: { 'X-API-Key': key, 'Content-Type': 'application/json' },
    signal, body: JSON.stringify({ urls: [url], format: 'markdown', ttl: 0 })
  });
  if (!response.ok) throw new Error(httpError(response.status));
  const payload = await response.json();
  const result = payload.results?.[0];
  if (!result || typeof result.text !== 'string') return null;
  return { text: result.text, title: result.title || '', url: result.final_url || url };
}

export async function runAgent(key, url, goal, outputSchema, signal) {
  const response = await fetch(tinyAgent, {
    method: 'POST',
    headers: { 'X-API-Key': key, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    signal,
    body: JSON.stringify({
      url, goal, browser_profile: 'lite', use_vault: false, use_profile: false,
      output_schema: outputSchema
    })
  });
  if (!response.ok) throw new Error(httpError(response.status));
  if (!response.body) throw new Error('TinyFish did not start an event stream.');
  for await (const message of readEvents(response.body, true)) {
    if (message.type === 'COMPLETE') {
      if (message.status !== 'COMPLETED') throw new Error('TinyFish could not complete the source check.');
      const result = message.resultJson ?? message.result_json ?? message.result;
      if (!result) throw new Error('TinyFish returned no structured result.');
      return typeof result === 'string' ? JSON.parse(result) : result;
    }
    if (message.type === 'ERROR') throw new Error('TinyFish could not read the source.');
  }
  throw new Error('TinyFish ended the stream before returning results.');
}
