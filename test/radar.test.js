import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateInIndia, mergeEvents, registration, searchInput, toEvent } from '../public/_worker.js/events.js';
import { search, recheck } from '../public/_worker.js/api.js';
import { readEvents } from '../public/_worker.js/tinyfish.js';
import { distanceKm, locateEvents } from '../public/_worker.js/locations.js';
import worker from '../public/_worker.js/index.js';
import { structuredEvents } from '../public/_worker.js/structured-events.js';
import { csv, ics } from '../public/exports.js';

const now = new Date('2030-04-01T00:00:00Z');
const input = { location: 'Vellore', interest: 'AI', institution: 'VIT Vellore', year: 2, team: 3, days: 60 };
const signup = 'https://events.example.com/apply';
const source = { name: 'Source A' };
const raw = {
  title: 'AI Build Week', organiser: 'Campus Tech', eventUrl: 'https://listings.example.com/event',
  start: '2030-04-19T23:50:00Z', end: '2030-04-21', deadline: '2030-04-12', themes: ['AI'],
  registrationUrl: signup, checkedUrl: signup, registrationStatus: 'open', registrationEvidence: 'Register now',
  eligibilityText: 'Open to undergraduate students in year 2. Teams of 2 to 4.',
  rules: { years: [2], minTeam: 2, maxTeam: 4 }
};

test('normalizes dates and gates open status on matching runtime evidence', () => {
  assert.equal(dateInIndia(raw.start), '2030-04-20');
  assert.equal(dateInIndia('2030-02-30'), '');
  assert.equal(registration(raw, signup, '2030-04-12', '', '2030-04-01'), 'Open');
  assert.equal(registration({ ...raw, checkedUrl: '' }, signup, '', '', '2030-04-01'), 'Unverified');
  assert.equal(registration({ ...raw, registrationEvidence: 'Registration closed' }, signup, '', '', '2030-04-01'), 'Unverified');
  assert.equal(registration(raw, signup, '2030-03-30', '', '2030-04-01'), 'Closed');
});

test('ranks a matching profile higher and preserves sources for merged events', () => {
  const first = toEvent(raw, source, input, now);
  const second = toEvent({ ...raw, eventUrl: 'https://other.example.com/event' },
    { name: 'Source B' }, { ...input, year: 1, interest: 'design' }, now);
  assert.equal(first.eligibility, 'Eligible');
  assert.equal(second.eligibility, 'Not eligible');
  assert.ok(first.score > second.score);
  assert.equal(mergeEvents([first], [second])[0].sources.length, 2);
  assert.equal(mergeEvents([first], [{ ...second, status: 'Closed' }])[0].status, 'Unverified');
  assert.equal(searchInput({ ...input, days: 'Infinity' }), null);
  assert.equal(searchInput({ location: 'Vellore' }).radius, 100);
  assert.equal(toEvent(raw, source, searchInput({ location: 'Vellore' }), now).eligibility, 'Unclear');
});

test('keeps physical events within the selected radius and shares locality lookups', async t => {
  const origin = { name: 'Vellore', region: 'Tamil Nadu', code: 'IN', latitude: 12.92, longitude: 79.13 };
  const katpadi = { name: 'Katpadi', admin1: 'Tamil Nadu', country_code: 'IN', latitude: 12.98, longitude: 79.13 };
  assert.ok(distanceKm(origin, katpadi) < 10);
  const lookup = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [katpadi] }));
  const locate = locateEvents(origin, 25, new AbortController().signal);
  assert.equal((await locate({ locality: 'Vellore', region: 'Tamil Nadu', mode: 'On-site' })).distanceKm, 0);
  assert.equal(await locate({ locality: 'Vellore', mode: 'Online' }), null);
  const nearby = { locality: 'Katpadi', mode: 'Hybrid' };
  assert.ok((await locate(nearby)).distanceKm > 0);
  await locate(nearby);
  assert.equal(lookup.mock.calls.length, 1);
});

test('SSE reader handles chunked and multiline payloads', async () => {
  const parts = ['data: {"type":\r\n', 'data: "COMPLETE"}\r\n\r\n'];
  const stream = new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
      controller.close();
    }
  });
  const seen = [];
  for await (const item of readEvents(stream, true)) seen.push(item);
  assert.deepEqual(seen, [{ type: 'COMPLETE' }]);
});

test('structured event fallback uses published local event facts without declaring registration open', () => {
  const event = {
    '@type': 'Event', name: 'Campus Coding Hackathon', startDate: '2030-04-20',
    location: { name: 'College Lab', address: { addressLocality: 'Vellore', addressRegion: 'Tamil Nadu' } },
    offers: { url: signup }
  };
  const html = '<script type="application/ld+json">' + JSON.stringify({ '@graph': [{
    '@type': 'ItemList', itemListElement: [{ item: event },
      { item: { ...event, name: 'Online Coding Hackathon', location: { '@type': 'VirtualLocation' } } }]
  }] }) + '</script>';
  const [row, online] = structuredEvents(html, raw.eventUrl);
  assert.equal(online, undefined);
  assert.equal(row.locality, 'Vellore');
  const found = toEvent(row, source, input, now);
  assert.equal(found.status, 'Unverified');
  assert.equal(found.registrationUrl, signup);
});

test('search without a key returns a real setup error and recheck rejects unsigned URLs', async () => {
  const request = (route, data) => new Request('https://fishnet.example.com/api/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  assert.equal((await search({ request: request('search', input), env: {} })).status, 503);
  assert.equal((await recheck({ request: request('recheck', { registrationUrl: signup, title: 'Event' }),
    env: { TINYFISH_API_KEY: 'test-only' } })).status, 400);
});

test('deployment worker serves static assets and maps API routes independently', async () => {
  const base = 'https://fishnet.example.com';
  const env = { ASSETS: { fetch: req => new Response(new URL(req.url).pathname) } };
  const home = await worker.fetch(new Request(base + '/'), env);
  assert.equal(await home.text(), '/');
  const health = await worker.fetch(new Request(base + '/api/health'), env);
  assert.deepEqual(await health.json(), { service: 'fishnet', liveSearchConfigured: false });
  const getSearch = await worker.fetch(new Request(base + '/api/search'), env);
  assert.equal(getSearch.status, 405);
  const searchRequest = new Request(base + '/api/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'Vellore' })
  });
  assert.equal((await worker.fetch(searchRequest, env)).status, 503);
});

test('search reads city listings without waiting for TinyAgent and signs registrations for rechecking', async t => {
  const day = dateInIndia(new Date(Date.now() + 86400000).toISOString());
  const found = { ...raw, start: day, end: day, deadline: day, eventUrl: 'https://devfolio.co/example',
    locality: 'Vellore', region: 'Tamil Nadu', mode: 'On-site' };
  const accesses = [];
  t.mock.method(globalThis, 'fetch', async address => {
    const url = new URL(address);
    if (url.hostname === 'geocoding-api.open-meteo.com') {
      return Response.json({ results: [{ name: 'Vellore', admin1: 'Tamil Nadu', country: 'India',
        country_code: 'IN', latitude: 12.92, longitude: 79.13 }] });
    }
    if (url.hostname === 'api.search.tinyfish.ai') {
      accesses.push(url.searchParams.get('query'));
      return Response.json({ results: url.searchParams.get('query').startsWith('site:devfolio.co') ?
        [{ url: found.eventUrl }] : [] });
    }
    if (url.hostname === 'api.fetch.tinyfish.ai') {
      return Response.json({ results: [{ title: found.title, text: 'Registration is closed', final_url: signup }] });
    }
    assert.notEqual(url.hostname, 'agent.tinyfish.ai');
    if (url.href !== found.eventUrl) return new Response(null, { status: 404 });
    return new Response('<script type="application/ld+json">' + JSON.stringify({
      '@type': 'Event', name: found.title, startDate: day, url: found.eventUrl,
      location: { address: { addressLocality: 'Vellore', addressRegion: 'Tamil Nadu' } },
      offers: { url: signup }
    }) + '</script>', { headers: { 'Content-Type': 'text/html' } });
  });
  const env = { TINYFISH_API_KEY: 'test-only' };
  const request = (route, data) => new Request('https://fishnet.example.com/api/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await search({ request: request('search', input), env });
  const messages = [];
  for await (const message of readEvents(result.body)) messages.push(message);
  assert.equal(accesses.length, 6);
  assert.equal(messages.filter(item => item.type === 'source' && item.state === 'Checked').length, 6);
  assert.equal(messages.at(-1).count, 1);
  const [event] = messages.find(item => item.type === 'results' && item.events.length).events;
  assert.equal(event.status, 'Unverified');
  assert.ok(event.ticket);
  const refresh = await recheck({ request: request('recheck', event), env });
  assert.equal((await refresh.json()).status, 'Closed');
});

test('exports neutralize formulas and write an exclusive all-day calendar end', () => {
  const event = toEvent({ ...raw, title: '=unsafe' }, source, input, now);
  assert.ok(csv([event]).includes('"\'=unsafe"'));
  assert.ok(ics([event], now).includes('DTEND;VALUE=DATE:20300422'));
});
