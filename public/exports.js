const headers = ['title','organiser','type','start','end','deadline','mode','venue','region','eligibility',
  'reason','eligibilityText','teamSize','fee','prize','tags','eventUrl','registrationUrl','sources','checkedAt','status','ranking'];

function csvCell(value) {
  let text = Array.isArray(value) ? value.map(item => item?.url || item).join(', ') : String(value ?? '');
  if (/^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function csv(events) {
  return [headers.join(','), ...events.map(event => headers.map(name => csvCell(event[name])).join(','))].join('\r\n');
}

function icsText(value) {
  return String(value ?? '').replaceAll('\\', '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
}

function fold(line) {
  const encoder = new TextEncoder();
  let characters = '';
  let length = 0;
  let result = '';
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (length + size > 75) {
      result += characters + '\r\n';
      characters = ' ';
      length = 1;
    }
    characters += character;
    length += size;
  }
  return result + characters;
}

export function ics(events, now = new Date()) {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
  const calendar = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fishnet//Hackathon Radar//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    if (!event.start || event.status === 'Cancelled') continue;
    const end = new Date(Date.parse(event.end || event.start) + 86400000).toISOString().slice(0, 10);
    calendar.push('BEGIN:VEVENT', 'UID:' + icsText(event.id) + '@fishnet', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + event.start.replaceAll('-', ''), 'DTEND;VALUE=DATE:' + end.replaceAll('-', ''),
      'SUMMARY:' + icsText(event.title), 'DESCRIPTION:' + icsText([event.registrationUrl || event.eventUrl,
        event.deadline && 'Registration deadline: ' + event.deadline].filter(Boolean).join('\n')),
      'URL:' + event.eventUrl, 'END:VEVENT');
  }
  return [...calendar, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

export function digest(events) {
  return ['Fishnet — Hackathon digest', ...events.map(event =>
    [event.title + ' · ' + (event.start || 'Date not stated'), 'Registration: ' + event.status +
      (event.deadline ? ' · Apply by ' + event.deadline : ''), event.registrationUrl || event.eventUrl].join('\n'))].join('\n\n');
}
