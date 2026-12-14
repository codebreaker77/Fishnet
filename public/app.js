import { csv, ics, digest } from './exports.js';

const $ = selector => document.querySelector(selector);
const form = $('#search');
const dialog = $('#event-dialog');
const view = $('#view');
const pages = ['ocean', 'list', 'calendar', 'logbook'];
const bookmarkKey = 'fishnet.logbook.v1';
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const timeLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
let events = [];
let saved = readLog();
let statuses = new Map();
let searchController;
let started = false;
let summary = '';
let notice = '';
let searchArea = '';
let selected;
let currentList = [];
let returnFocus;
let checking = false;
let checkMessage = '';
let netSelection = '';

function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(text, className, action) {
  const result = make('button', className, text);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function external(text, url, className = '') {
  const link = make('a', className, text);
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') link.href = parsed.href;
  } catch { /* Missing URLs stay inactive. */ }
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function readLog() {
  try {
    const values = JSON.parse(localStorage.getItem(bookmarkKey) || '[]');
    return Array.isArray(values) ? values.filter(event => event?.id && event.title && Array.isArray(event.sources)) : [];
  } catch {
    return [];
  }
}

function storeLog() {
  try {
    localStorage.setItem(bookmarkKey, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

function same(a, b) {
  return a.id === b.id || a.eventUrl === b.eventUrl ||
    (a.registrationUrl && a.registrationUrl === b.registrationUrl) ||
    a.sources.some(source => b.sources.some(other => other.url === source.url));
}

function formatDate(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Not stated';
  return dateLabel.format(new Date(value));
}

function lastChecked(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Not checked';
  return timeLabel.format(new Date(value)) + ' IST';
}

function page() {
  const active = location.hash.slice(1);
  return pages.includes(active) ? active : 'ocean';
}

function matching() {
  return (page() === 'logbook' ? saved : events).filter(event =>
    (!$('#status-filter').value || $('#status-filter').value === status(event)) &&
    (!$('#mode-filter').value || $('#mode-filter').value === event.mode));
}

function status(event) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric',
    month: '2-digit', day: '2-digit' }).format(new Date());
  if (event.status === 'Open' && ((event.end && event.end < day) || (event.deadline && event.deadline < day))) return 'Closed';
  return event.status;
}

function fish(event) {
  const picture = make('img', 'fish-art');
  const seed = [...event.title].reduce((hash, character) => ((hash << 5) - hash + character.charCodeAt(0)) | 0, 0);
  picture.src = '/assets/fish.webp';
  picture.alt = '';
  picture.loading = 'lazy';
  picture.style.setProperty('--hue', (Math.abs(seed) % 6) * 48 + 'deg');
  picture.style.setProperty('--offset', -(Math.abs(seed) % 7) + 's');
  return picture;
}

function fishTile(event, collection, logbook = false) {
  const tile = button('', 'fish-tile', () => openEvent(event, collection));
  tile.append(fish(event), make('strong', '', event.title), make('small', '',
    logbook && event.deadline ? 'Apply by ' + formatDate(event.deadline) : status(event)));
  return tile;
}

function renderNet(items, focus = false) {
  const net = $('#net-catch');
  net.hidden = !items.length;
  if (net.hidden) return;
  const index = Math.max(0, items.findIndex(event => event.id === netSelection));
  const current = items[index];
  netSelection = current.id;
  const select = event => {
    netSelection = event.id;
    renderNet(items, true);
  };
  const prev = button('‹', 'net-arrow', () => select(items[index - 1]));
  const next = button('›', 'net-arrow', () => select(items[index + 1]));
  prev.setAttribute('aria-label', 'Previous hackathon');
  next.setAttribute('aria-label', 'Next hackathon');
  prev.disabled = index === 0;
  next.disabled = index === items.length - 1;
  const label = button(current.title, 'net-title', () => openEvent(current, items));
  label.title = current.title;
  $('#net-preview').replaceChildren(make('p', 'net-date', [formatDate(current.start), current.locality].filter(Boolean).join(' · ')),
    prev, label, next);
  const offset = Math.floor(index / 6) * 6;
  $('#net-fish').replaceChildren(...items.slice(offset, offset + 6).map(event => {
    const sprite = button('', 'net-fish-button', () => select(event));
    sprite.setAttribute('aria-label', event.title);
    sprite.setAttribute('aria-pressed', String(event.id === current.id));
    sprite.append(fish(event));
    return sprite;
  }));
  $('#net-references').replaceChildren(make('span', '', 'References'),
    ...current.sources.map(source => external(source.name + ' ↗', source.listingUrl || source.url)));
  if (focus) $('#net-fish [aria-pressed="true"]').focus({ preventScroll: true });
}

function logbook(items) {
  const scroll = make('section', 'log-scroll');
  scroll.setAttribute('aria-label', 'Saved fish');
  scroll.append(make('h3', '', 'Saved hackathons'));
  const strip = make('div', 'log-inner');
  strip.append(...items.map(event => fishTile(event, items, true)));
  const controls = make('div', 'log-nav');
  for (const [text, direction] of [['Previous fish', -1], ['Next fish', 1]]) {
    controls.append(button(text, 'secondary', () => strip.scrollBy({
      left: direction * (strip.firstElementChild?.offsetWidth || 150),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    })));
  }
  scroll.append(strip, controls);
  return scroll;
}

function row(event, items) {
  const article = make('article', 'list-row');
  const details = make('div');
  details.append(make('h3', '', event.title), make('p', '', [formatDate(event.start),
    event.mode || 'Mode not stated', event.locality,
    status(event), event.eligibility].filter(Boolean).join(' · ')));
  const open = button('Details', 'secondary', () => openEvent(event, items));
  open.setAttribute('aria-label', 'Details for ' + event.title);
  article.append(details, open);
  return article;
}

function calendar(items) {
  const element = make('div', 'calendar');
  const groups = new Map();
  for (const event of [...items].sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'))) {
    const dates = [[event.start, 'Event']];
    if (event.deadline && event.deadline !== event.start) dates.push([event.deadline, 'Registration deadline']);
    for (const [day, label] of dates) {
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push([event, label]);
    }
  }
  for (const [day, entries] of [...groups].sort(([a], [b]) => (a || '9999').localeCompare(b || '9999'))) {
    const section = make('section');
    section.append(make('h3', '', day ? formatDate(day) + ' · IST' : 'Date not stated'));
    for (const [event, label] of entries) {
      const entry = row(event, items);
      entry.firstChild.append(make('small', '', label));
      section.append(entry);
    }
    element.append(section);
  }
  return element;
}

function render() {
  const active = page();
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#' + active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const items = matching();
  const log = active === 'logbook';
  const base = log ? saved : events;
  const count = items.length;
  renderNet(active === 'ocean' ? items : []);
  const unit = log ? 'saved hackathon' : 'result';
  $('#view-title').textContent = active[0].toUpperCase() + active.slice(1);
  $('#summary').textContent = base.length || (started && !log) ?
    count + ' ' + unit + (count === 1 ? '' : 's') + (!log && searchArea ? ' · ' + searchArea : '') : '';
  $('#feedback').textContent = notice;
  $('#feedback').hidden = !notice;
  $('#coverage').hidden = log || !started;
  $('#new-search').hidden = !started && active === 'ocean';
  $('#cancel').hidden = !searchController;
  $('#tools').hidden = !base.length;
  const map = $('#source-list');
  map.replaceChildren(...[...statuses].map(([name, data]) => {
    const item = make('div', 'source');
    item.append(make('strong', '', name), make('small', '', [data.state,
      Number.isInteger(data.count) ? data.count + ' found' : '', data.detail].filter(Boolean).join(' · ')));
    return item;
  }));
  $('#coverage-note').textContent = summary;
  if (!count) {
    view.replaceChildren(make('p', 'empty', base.length ? 'No results match these filters.' : log
      ? 'Your Logbook is empty. Save an event from its fish detail to find it here later.'
      : searchController ? 'Fish will appear here as the sources are checked.'
      : started ? 'No matching events to display. Check source coverage or try changing your search.'
      : 'Search above to find upcoming hackathons and tech events.'));
    return;
  }
  if (log) view.replaceChildren(logbook(items));
  else if (active === 'calendar') view.replaceChildren(calendar(items));
  else if (active === 'list') {
    const list = make('div', 'list-view');
    list.append(...items.map(event => row(event, items)));
    view.replaceChildren(list);
  } else {
    const field = make('div', 'ocean-field');
    field.append(...items.map(event => fishTile(event, items)));
    view.replaceChildren(field);
  }
}

function openEvent(event, collection) {
  checkMessage = '';
  selected = event;
  currentList = collection;
  if (!dialog.open) returnFocus = document.activeElement;
  renderEvent();
  if (!dialog.open) dialog.showModal();
}

function moveEvent(direction) {
  const index = currentList.indexOf(selected) + direction;
  if (currentList[index]) {
    openEvent(currentList[index], currentList);
    $('#event-title').focus();
  }
}

function renderEvent() {
  const event = selected;
  const wasSaved = saved.some(item => same(item, event));
  const selectedStatus = status(event);
  const detail = make('article', 'event-detail');
  const top = make('div', 'event-top');
  top.append(make('span', '', event.type), button('Close ×', 'close', () => dialog.close()));
  const focus = make('div', 'fish-focus');
  focus.append(fish(event));
  const info = make('div', 'event-info');
  const title = make('h2', '', event.title);
  title.id = 'event-title';
  title.tabIndex = -1;
  info.append(title, make('span', 'badge' + (selectedStatus === 'Open' ? ' is-open' : ''), selectedStatus),
    make('span', 'badge', event.eligibility), make('p', '', event.reason));
  if (event.description) info.append(make('p', '', event.description));
  const fields = make('dl', 'details');
  const values = {
    Dates: [formatDate(event.start), event.end && event.end !== event.start ? formatDate(event.end) : ''].filter(Boolean).join(' – '),
    'Apply by': formatDate(event.deadline), Organiser: event.organiser, Mode: event.mode,
    Location: [...new Set([event.venue, event.locality, event.region].filter(Boolean))].join(', '),
    'Team size': event.teamSize, Fee: event.fee, Prizes: event.prize, Themes: event.tags?.join(', '), 'Last checked': lastChecked(event.checkedAt)
  };
  for (const [label, value] of Object.entries(values)) {
    const item = make('div');
    item.append(make('dt', '', label), make('dd', '', value || 'Not stated'));
    fields.append(item);
  }
  info.append(fields);
  const actions = make('div', 'event-actions');
  actions.append(external('Open event page ↗', event.eventUrl, 'primary'));
  if (event.registrationUrl && event.registrationUrl !== event.eventUrl && ['Open', 'Unverified'].includes(selectedStatus))
    actions.append(external(selectedStatus === 'Open' ? 'Registration ↗' : 'Check registration ↗', event.registrationUrl, 'secondary'));
  if (event.registrationUrl && event.ticket) {
    const refresh = button(checking ? 'Checking…' : 'Recheck registration', 'secondary', checkRegistration);
    refresh.disabled = checking;
    actions.append(refresh);
  }
  info.append(actions);
  if (checkMessage) {
    const message = make('p', '', checkMessage);
    message.setAttribute('role', 'status');
    info.append(message);
  }
  const evidence = make('details', 'evidence');
  evidence.append(make('summary', '', 'References and ranking'));
  if (event.eligibilityText) evidence.append(make('p', '', 'Published eligibility — ' + event.eligibilityText));
  if (event.evidence) evidence.append(make('p', '', 'Registration evidence — ' + event.evidence));
  evidence.append(make('p', '', event.ranking));
  const refs = make('ul');
  for (const source of event.sources) {
    const reference = make('li');
    reference.append(external(source.name + ' ↗', source.url));
    refs.append(reference);
  }
  evidence.append(refs);
  info.append(evidence);
  const controls = make('div', 'event-controls');
  const bookmark = button(wasSaved ? '★ Saved · Remove' : '☆ Save to Logbook', 'secondary', () => {
    saved = wasSaved ? saved.filter(item => !same(item, event)) : [event, ...saved];
    checkMessage = storeLog() ? (wasSaved ? 'Removed from the Logbook.' : 'Saved to the Logbook.') :
      'Browser storage is unavailable. This change will last only for this session.';
    render();
    renderEvent();
    $('#event-content [aria-pressed]').focus();
  });
  bookmark.setAttribute('aria-pressed', String(wasSaved));
  const previous = button('← Previous', 'fish-step', () => moveEvent(-1));
  const next = button('Next →', 'fish-step', () => moveEvent(1));
  previous.disabled = currentList.indexOf(event) < 1 || checking;
  next.disabled = currentList.indexOf(event) >= currentList.length - 1 || checking;
  controls.append(bookmark, previous, next);
  detail.append(top, focus, info, controls);
  $('#event-content').replaceChildren(detail);
}

async function checkRegistration() {
  const event = selected;
  checking = true;
  checkMessage = '';
  renderEvent();
  try {
    const { registrationUrl, title, ticket, deadline, end } = event;
    const response = await fetch('/api/recheck', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationUrl, title, ticket, deadline, end })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    for (const item of new Set([event, ...events.filter(item => same(item, event)), ...saved.filter(item => same(item, event))]))
      Object.assign(item, { status: data.status, checkedAt: data.checkedAt, evidence: data.evidence });
    storeLog();
    checkMessage = 'Registration status updated.';
  } catch (error) {
    checkMessage = error.message || 'Registration could not be rechecked.';
  } finally {
    checking = false;
    render();
    if (dialog.open && selected === event) renderEvent();
  }
}

async function* stream(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += value || '';
      const lines = pending.split('\n');
      pending = lines.pop();
      if (done) lines.push(pending);
      for (const line of lines) if (line.trim()) yield JSON.parse(line);
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

function preferences() {
  return Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
}

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function editSearch() {
  const hero = $('.hero');
  hero.classList.remove('cast-start', 'casting', 'has-cast');
  $('#cast-status').hidden = true;
  form.inert = false;
  $('#location').focus();
}

async function playCast(controller, location) {
  const hero = $('.hero');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  form.inert = true;
  hero.classList.add('cast-start');
  $('#cast-title').textContent = 'Searching nearby…';
  $('#cast-location').textContent = location;
  $('#view-catch').hidden = true;
  if (!reduce) await wait(210);
  if (controller.signal.aborted) return;
  hero.classList.add('casting');
  $('#cast-status').hidden = false;
  if (!reduce) await wait(1880);
  hero.classList.replace('casting', 'has-cast');
}

form.addEventListener('submit', async submission => {
  submission.preventDefault();
  if (searchController) return;
  const input = preferences();
  if (input.location.length < 2) {
    const field = $('#location');
    field.setCustomValidity('Enter a city or town.');
    field.reportValidity();
    return;
  }
  const controller = new AbortController();
  searchController = controller;
  started = true;
  events = [];
  netSelection = '';
  statuses = new Map();
  notice = 'Casting the net…';
  summary = '';
  searchArea = '';
  form.querySelector('[type=submit]').disabled = true;
  $('#status-filter').value = '';
  $('#mode-filter').value = '';
  location.hash = 'ocean';
  const animation = playCast(controller, input.location);
  render();
  let complete = false;
  try {
    const response = await fetch('/api/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal: controller.signal
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || (response.status === 404 ?
        'This deployment is serving the site without its search worker. Check /api/health on the same address.' :
        'Search returned HTTP ' + response.status + '.'));
    }
    if (!response.headers.get('Content-Type')?.includes('application/x-ndjson') || !response.body) {
      throw new Error('This deployment returned a webpage instead of live results. Check /api/health on the same address.');
    }
    for await (const message of stream(response.body)) {
      if (message.type === 'start') {
        statuses = new Map(message.sources.map(name => [name, { state: 'Queued' }]));
        searchArea = message.location || input.location;
        $('#cast-location').textContent = searchArea;
      }
      if (message.type === 'source') {
        statuses.set(message.name, message);
        const checked = [...statuses.values()].filter(source => !['Queued', 'Searching'].includes(source.state)).length;
        notice = checked + ' of ' + statuses.size + ' sources checked or attempted.';
      }
      if (message.type === 'results') {
        events = message.events;
        if (events.length) {
          $('#cast-title').textContent = events.length + (events.length === 1 ? ' event found' : ' events found');
          $('#view-catch').hidden = false;
        }
      }
      if (message.type === 'done') {
        complete = true;
        const limited = [...statuses.values()].some(source => source.state !== 'Checked');
        const unavailable = [...statuses.values()].every(source => ['Unavailable', 'Blocked'].includes(source.state));
        notice = events.length ? 'Search complete.' : unavailable ?
          'The sources did not respond. See coverage for the failure details.' : 'Search finished without matching events.';
        $('#cast-title').textContent = events.length ? 'The catch is in' : unavailable ? 'Sources unavailable' : 'No nearby matches';
        $('#view-catch').hidden = false;
        if (message.count < 15 || message.represented < 3) {
          summary = 'Found ' + message.count + ' distinct events across ' + message.represented + ' sources. ' +
            (limited ? 'Some sources were unavailable or partially checked. See coverage above.' :
              'The checked sources returned fewer matches for this search window and filters.');
        }
      }
      render();
    }
    if (!complete) notice = 'The search ended early. Results received so far are still available.';
  } catch (error) {
    notice = controller.signal.aborted ? 'Search stopped. Results received so far are still available.' :
      error.message || 'Search could not finish.';
    await animation;
    if (!$('.hero').classList.contains('casting') && !$('.hero').classList.contains('has-cast')) editSearch();
    if (!controller.signal.aborted) {
      $('#cast-title').textContent = 'Search unavailable';
      render();
      $('#feedback').scrollIntoView({ block: 'nearest' });
    }
  } finally {
    searchController = undefined;
    form.querySelector('[type=submit]').disabled = false;
    render();
  }
});

$('#filters-button').addEventListener('click', () => {
  const filters = $('#filters');
  filters.hidden = !filters.hidden;
  $('#filters-button').setAttribute('aria-expanded', String(!filters.hidden));
});
$('#location').addEventListener('input', event => event.target.setCustomValidity(''));
form.addEventListener('invalid', event => {
  if (event.target.closest('#filters') && $('#filters').hidden) $('#filters-button').click();
}, true);
$('#cancel').addEventListener('click', () => searchController?.abort());
$('#new-search').addEventListener('click', editSearch);
$('#view-catch').addEventListener('click', () => {
  if (page() !== 'ocean') location.hash = 'ocean';
  $('#results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
});
$('#status-filter').addEventListener('change', render);
$('#mode-filter').addEventListener('change', render);
window.addEventListener('hashchange', () => {
  $('#status-filter').value = '';
  $('#mode-filter').value = '';
  if (page() !== 'ocean') $('#results').scrollIntoView();
  render();
});
window.addEventListener('storage', event => {
  if (event.key === bookmarkKey) { saved = readLog(); render(); }
});
dialog.addEventListener('close', () => {
  if (returnFocus?.isConnected) returnFocus.focus();
  else {
    $('#view-title').tabIndex = -1;
    $('#view-title').focus();
  }
});
dialog.addEventListener('keydown', event => {
  if (checking) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    moveEvent(event.key === 'ArrowLeft' ? -1 : 1);
  }
});

function download(content, type, extension) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = make('a');
  link.href = url;
  link.download = 'fishnet-events.' + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelectorAll('[data-export]').forEach(control => control.addEventListener('click', async () => {
  const items = matching().map(event => {
    const { ticket, ...fields } = event;
    return { ...fields, status: status(event) };
  });
  if (!items.length) {
    notice = 'There are no matching events to export.';
  } else if (control.dataset.export === 'csv') download(csv(items), 'text/csv;charset=utf-8', 'csv');
  else if (control.dataset.export === 'json') download(JSON.stringify(items, null, 2), 'application/json', 'json');
  else if (control.dataset.export === 'ics') {
    if (items.some(event => event.start && event.status !== 'Cancelled')) download(ics(items), 'text/calendar', 'ics');
    else notice = 'There are no dated events to export to a calendar.';
  } else {
    const text = digest(items);
    try {
      await navigator.clipboard.writeText(text);
      notice = 'Digest copied.';
    } catch {
      download(text, 'text/plain;charset=utf-8', 'txt');
      notice = 'Digest downloaded.';
    }
  }
  render();
}));

render();
