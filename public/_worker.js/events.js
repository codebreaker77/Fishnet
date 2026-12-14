const text = (value, limit = 350) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const words = value => [...new Set(String(value).toLowerCase().match(/[a-z0-9+#]+/g) ?? [])];
const normalize = value => words(value).join(' ');
const ist = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

export function dateInIndia(value) {
  if (typeof value !== 'string') return '';
  if (/^\d{4}-\d\d-\d\d$/.test(value)) {
    const parsed = new Date(value);
    return Number.isFinite(+parsed) && parsed.toISOString().startsWith(value) ? value : '';
  }
  if (!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)) return '';
  const parsed = new Date(value);
  return Number.isFinite(+parsed) ? ist.format(parsed) : '';
}

export function publicUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^(?:[a-z\d-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
        /\.(?:local|internal|test|invalid|localhost|example|onion)$/i.test(url.hostname)) return '';
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return '';
  }
}

export function searchInput(value) {
  if (!value || typeof value !== 'object') return null;
  const days = Number(value.days || 60);
  const radius = Number(value.radius || 100);
  const year = Number(value.year || 0);
  const team = Number(value.team || 0);
  const interest = text(value.interest, 160);
  const institution = text(value.institution, 120);
  const location = text(value.location, 120);
  if (location.length < 2 || !Number.isInteger(days) || days < 1 || days > 120 ||
      ![25, 50, 100, 150, 250].includes(radius) ||
      !Number.isInteger(year) || year < 0 || year > 8 ||
      !Number.isInteger(team) || team < 0 || team > 20) return null;
  const mode = ['Online', 'Hybrid', 'On-site'].includes(value.mode) ? value.mode : '';
  return { location, interest, institution, radius, days, year, team, mode };
}

function eligibility(raw, rules, input) {
  const requirements = text(raw.eligibilityText, 900);
  if (!requirements) return { eligibility: 'Unclear', reason: 'The source did not publish eligibility rules.' };
  const institutions = Array.isArray(rules.institutions) ? rules.institutions.filter(item => typeof item === 'string' && item) : [];
  const years = Array.isArray(rules.years) ? rules.years.filter(n => Number.isInteger(n) && n > 0) : [];
  const institution = normalize(input.institution);
  const matchesInstitution = institutions.some(value => normalize(value) === institution ||
    (institution.includes('vellore') && /^(vit vellore|vellore institute of technology( vellore)?)$/.test(normalize(value))));
  if (institutions.length && institution && !matchesInstitution)
    return { eligibility: 'Not eligible', reason: 'The event names institutions other than yours.' };
  if (years.length && input.year && !years.includes(input.year))
    return { eligibility: 'Not eligible', reason: 'Your study year is outside the published eligibility rules.' };
  if (input.team && ((rules.minTeam > 0 && input.team < rules.minTeam) || (rules.maxTeam > 0 && input.team > rules.maxTeam)))
    return { eligibility: 'Not eligible', reason: 'Your team size is outside the published limits.' };
  if (rules.unknownRestriction || /(?:invite.only|women only|gender|age limit|citizenship|residen(?:t|cy))/i.test(requirements))
    return { eligibility: 'Unclear', reason: 'The source lists a requirement that cannot be confirmed from your profile.' };
  if ((institutions.length && !institution) || (years.length && !input.year) ||
      ((rules.minTeam > 0 || rules.maxTeam > 0) && !input.team))
    return { eligibility: 'Unclear', reason: 'Add your student or team details in Filters to check the published restrictions.' };
  if (rules.openToStudents === true || rules.openToAll === true || institutions.length || years.length) {
    return { eligibility: rules.openToAll || institutions.length || years.length ? 'Eligible' : 'Likely eligible',
      reason: 'Your profile matches the student or participation rules stated by the organiser.' };
  }
  return { eligibility: 'Unclear', reason: 'The published rules do not confirm that your profile qualifies.' };
}

export function registration(raw, registeredUrl, deadline, end, today) {
  const evidence = text(raw.registrationEvidence, 280);
  const checkedUrl = publicUrl(raw.checkedUrl);
  if (raw.registrationStatus === 'cancelled' && evidence) return 'Cancelled';
  if (raw.registrationStatus === 'postponed' && evidence) return 'Unverified';
  if ((deadline && deadline < today) || (end && end < today) ||
      (raw.registrationStatus === 'closed' && evidence)) return 'Closed';
  const closedText = /\b(?:closed|unavailable|sold out|ended|waitlist|coming soon|opens on|opens soon|not open)\b/i;
  const positiveText = /\b(?:register|registration|apply|application|rsvp|sign up|join event|participate|get ticket)\b/i;
  return registeredUrl && checkedUrl === registeredUrl && raw.registrationStatus === 'open' &&
    evidence && positiveText.test(evidence) && !closedText.test(evidence) ? 'Open' : 'Unverified';
}

export function toEvent(raw, source, input, now = new Date()) {
  if (!raw || typeof raw !== 'object') return null;
  const title = text(raw.title, 180);
  const eventUrl = publicUrl(raw.eventUrl);
  if (!title || !eventUrl) return null;
  const start = dateInIndia(raw.start);
  const endDate = dateInIndia(raw.end);
  const end = endDate && endDate >= start ? endDate : start;
  const deadline = dateInIndia(raw.deadline);
  const today = ist.format(now);
  const until = ist.format(new Date(+now + input.days * 86400000));
  if ((end && end < today) || (start && start > until)) return null;
  const registrationUrl = publicUrl(raw.registrationUrl);
  const status = start || raw.registrationStatus === 'cancelled' || raw.registrationStatus === 'closed'
    ? registration(raw, registrationUrl, deadline, end, today) : 'Unverified';
  const mode = ['Online', 'Hybrid', 'On-site'].includes(raw.mode) ? raw.mode : '';
  const region = text(raw.region, 120);
  if (input.mode && mode && mode !== input.mode) return null;
  const tags = Array.isArray(raw.themes) ? raw.themes.map(word => text(word, 50)).filter(Boolean).slice(0, 10) : [];
  const result = eligibility(raw, raw.rules ?? {}, input);
  const vocabulary = words([title, ...tags, text(raw.description)].join(' '));
  const matched = words(input.interest).filter(word => word.length > 1 && vocabulary.includes(word));
  const remaining = deadline ? Math.round((Date.parse(deadline) - Date.parse(today)) / 86400000) : null;
  const prize = text(raw.prize);
  const fee = text(raw.fee);
  const effort = (fee && /^free\b/i.test(fee) ? 2 : 0) + (mode === 'Online' ? 2 : 0);
  const score = matched.length * 14 + ({ Eligible: 18, 'Likely eligible': 11, Unclear: 0, 'Not eligible': -40 })[result.eligibility] +
    (status === 'Open' ? 24 : status === 'Unverified' ? 0 : -40) +
    (remaining !== null && remaining >= 0 && status === 'Open' ? Math.max(0, 12 - remaining) : 0) +
    (prize && !/^not stated$/i.test(prize) ? 1 : 0) + effort;
  return {
    title, id: eventUrl, organiser: text(raw.organiser, 150), start, end, deadline, remaining, mode, region,
    locality: text(raw.locality, 100),
    type: text(raw.type, 60) || 'Tech event', venue: text(raw.venue), tags, fee, prize, status, score,
    description: text(raw.description, 700), eligibilityText: text(raw.eligibilityText, 900),
    teamSize: text(raw.teamSize, 100), ...result,
    ranking: [matched.length ? 'Matches ' + matched.join(', ') : 'No direct topic match',
      result.eligibility, status === 'Open' && remaining !== null ? remaining + ' days to apply' : status,
      effort ? 'Lower participation effort' : '', prize && !/^not stated$/i.test(prize) ? 'Prize listed' : ''].filter(Boolean).join(' · '),
    eventUrl, registrationUrl, evidence: text(raw.registrationEvidence, 280),
    sources: [{ name: source.name, url: eventUrl, listingUrl: publicUrl(raw.sourceUrl) || eventUrl }], checkedAt: now.toISOString()
  };
}

function sameEvent(a, b) {
  if (a.eventUrl === b.eventUrl || (a.registrationUrl && a.registrationUrl === b.registrationUrl)) return true;
  const left = words(a.title);
  const right = words(b.title);
  const shared = left.filter(word => right.includes(word)).length;
  if (shared / Math.max(left.length, right.length, 1) < 0.75) return false;
  const sameOrganiser = a.organiser && normalize(a.organiser) === normalize(b.organiser);
  const nearby = a.start && b.start && Math.abs(Date.parse(a.start) - Date.parse(b.start)) <= 7 * 86400000;
  return Boolean((sameOrganiser && nearby) || (a.start && a.start === b.start && shared === left.length && shared === right.length));
}

export function mergeEvents(existing, incoming) {
  const output = [...existing];
  for (const event of incoming) {
    const index = output.findIndex(item => sameEvent(item, event));
    if (index < 0) {
      output.push(event);
      continue;
    }
    const previous = output[index];
    const winner = event.score > previous.score ? event : previous;
    const sources = [...new Map([...previous.sources, ...event.sources].map(item => [item.url + item.name, item])).values()];
    const disagreement = [previous.status, event.status].includes('Open') &&
      [previous.status, event.status].some(status => status === 'Closed' || status === 'Cancelled');
    output[index] = { ...winner, id: previous.id, sources };
    if (disagreement) {
      output[index].status = 'Unverified';
      output[index].evidence = 'Sources disagree about whether registration is open. Check the official page.';
      output[index].ranking = winner.ranking + ' · Conflicting registration reports';
    }
  }
  return output.sort((a, b) => b.score - a.score ||
    (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.title.localeCompare(b.title));
}
