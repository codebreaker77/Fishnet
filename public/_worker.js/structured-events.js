function* structuredItems(data) {
  if (Array.isArray(data)) {
    for (const child of data) yield* structuredItems(child);
  } else if (data && typeof data === 'object') {
    yield data;
    if (data['@graph']) yield* structuredItems(data['@graph']);
    if (data.mainEntity) yield* structuredItems(data.mainEntity);
  }
}

export function structuredEvents(html, url) {
  const events = [];
  const scripts = html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, script] of scripts) {
    let data;
    try { data = JSON.parse(script); } catch { continue; }
    for (const item of structuredItems(data)) {
      const kinds = [item['@type']].flat();
      if (!kinds.some(kind => typeof kind === 'string' && /Event$/.test(kind)) ||
          typeof item.name !== 'string' || typeof item.startDate !== 'string') continue;
      const place = [item.location].flat().find(location => location?.address?.addressLocality);
      if (!place) continue;
      const description = typeof item.description === 'string' ? item.description.replace(/<[^>]*>/g, ' ').trim() : '';
      if (!/hackathon|hackfest|developer|programming|coding|\btech\b|technolog|software|robotics|developer|cyber|\bai\b/i
        .test(item.name + ' ' + description)) continue;
      const eventStatus = String(item.eventStatus ?? '');
      const cancelled = eventStatus.endsWith('EventCancelled');
      const postponed = eventStatus.endsWith('EventPostponed');
      const offer = [item.offers].flat().find(value => value?.url);
      events.push({
        title: item.name, description, organiser: item.organizer?.name, start: item.startDate,
        end: item.endDate, eventUrl: url, locality: place.address.addressLocality,
        region: place.address.addressRegion, venue: place.name, registrationUrl: offer?.url,
        mode: String(item.eventAttendanceMode ?? '').endsWith('MixedEventAttendanceMode') ? 'Hybrid' : 'On-site',
        registrationStatus: cancelled ? 'cancelled' : postponed ? 'postponed' : 'unverified',
        registrationEvidence: cancelled ? 'The event page marks this event as cancelled.' : ''
      });
    }
  }
  return events;
}

export async function readStructuredEvents(urls, signal) {
  const results = await Promise.allSettled(urls.map(async url => {
    const response = await fetch(url, {
      redirect: 'error', headers: { Accept: 'text/html' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(5500)])
    });
    if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/html')) return [];
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let html = '';
    try {
      while (html.length < 500000) {
        const chunk = await reader.read();
        if (chunk.done) break;
        html += chunk.value;
        if (/<\/head>/i.test(html) && html.includes('ld+json')) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return structuredEvents(html, url);
  }));
  return results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
}
