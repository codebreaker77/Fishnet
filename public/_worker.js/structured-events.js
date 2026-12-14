function* structuredItems(data) {
  if (Array.isArray(data)) {
    for (const child of data) yield* structuredItems(child);
  } else if (data && typeof data === 'object') {
    yield data;
    if (data['@graph']) yield* structuredItems(data['@graph']);
    if (data.mainEntity) yield* structuredItems(data.mainEntity);
    if (data.itemListElement) yield* structuredItems(data.itemListElement);
    if (data.item && typeof data.item === 'object') yield* structuredItems(data.item);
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
      const attendance = String(item.eventAttendanceMode ?? '');
      if (attendance.endsWith('OnlineEventAttendanceMode')) continue;
      const description = typeof item.description === 'string' ? item.description.replace(/<[^>]*>/g, ' ').trim() : '';
      const themes = Array.isArray(item.keywords) ? item.keywords : String(item.keywords ?? '').split(',').map(word => word.trim()).filter(Boolean);
      if (!/hackathon|hackfest|developer|programming|coding|\btech\b|technolog|software|robotics|cyber|\bai\b|build day|buildathon/i
        .test([item.name, description, ...themes, ...kinds].join(' '))) continue;
      const eventStatus = String(item.eventStatus ?? '');
      const cancelled = eventStatus.endsWith('EventCancelled');
      const postponed = eventStatus.endsWith('EventPostponed');
      const offer = [item.offers].flat().find(value => value?.url);
      const closed = String(offer?.availability ?? '').endsWith('SoldOut');
      events.push({
        title: item.name, description, organiser: item.organizer?.name, start: item.startDate, themes,
        end: item.endDate, eventUrl: item.url || url, sourceUrl: url, locality: place.address.addressLocality,
        region: place.address.addressRegion, venue: place.name, registrationUrl: offer?.url || item.url,
        deadline: offer?.validThrough,
        mode: attendance.endsWith('MixedEventAttendanceMode') ? 'Hybrid' : 'On-site',
        registrationStatus: cancelled ? 'cancelled' : postponed ? 'postponed' : closed ? 'closed' : 'unverified',
        registrationEvidence: cancelled ? 'The listing marks this event as cancelled.' :
          closed ? 'The listing marks registration as sold out.' : ''
      });
    }
  }
  return events;
}

export async function readStructuredPages(urls, signal) {
  const results = await Promise.allSettled(urls.map(async url => {
    const response = await fetch(url, {
      redirect: 'manual', headers: { Accept: 'text/html' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(5500)])
    });
    if (!response.ok) return { problem: 'HTTP ' + response.status };
    if (!response.body || !response.headers.get('content-type')?.includes('text/html'))
      return { problem: 'Source did not return HTML' };
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let html = '';
    try {
      while (html.length < 500000) {
        const chunk = await reader.read();
        if (chunk.done) break;
        html += chunk.value;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return { rows: structuredEvents(html, url) };
  }));
  const pages = results.filter(result => result.status === 'fulfilled' && result.value.rows);
  const problems = results.filter(result => result.status === 'rejected' || result.value.problem)
    .map(result => result.status === 'fulfilled' ? result.value.problem :
      String(result.reason?.message || result.reason?.name || 'Network error').slice(0, 140));
  return { rows: pages.flatMap(page => page.value.rows), pagesRead: pages.length, problem: [...new Set(problems)].join('; ') };
}
