// One round: asks YouTube about every stream in streams.json, takes off those that are over, adds popular new live ones.
// Writes what it saw to status.json (kept on the `status` branch).
import fs from 'node:fs/promises';
const MIN_WATCHING = 50, PER_PLACE = 10, ADD_PER_ROUND = 8;
const searches = ["Disneyland New Year's Eve live", 'Disneyland fireworks live', "San Diego New Year's Eve live", 'San Diego live cam', "Las Vegas New Year's Eve fireworks live", 'Las Vegas Strip live', "San Francisco New Year's Eve fireworks live", "Seattle Space Needle New Year's live", "Los Angeles New Year's Eve live", "Portland New Year's Eve live", 'CBS 8 San Diego live', 'NBC 7 San Diego live news', 'FOX 5 San Diego live', 'KTLA 5 live', 'NBCLA live news', 'KRON 4 live', 'KTVU live news', 'KING 5 Seattle live', 'KGW News live', 'FOX5 Las Vegas live', '8 News Now Las Vegas live'];
const places = [['Disneyland', /disneyland|california adventure/i], ['San Diego', /san diego/i], ['Las Vegas', /las vegas|vegas strip|fremont street/i], ['San Francisco', /san francisco|embarcadero/i], ['Seattle', /seattle|space needle/i], ['Los Angeles', /los angeles|hollywood|santa monica|venice beach/i], ['Portland', /portland/i]];
const topic = /new year|nye|2027|firework|countdown|live ?cam|webcam|\bcam\b|strip|skyline|disneyland/i;
// Known news channels and official city channels, by exact channel name. They are listed first, whatever their viewer count.
const stations = [
  ['San Diego', /^(CBS 8( San Diego)?|NBC 7 San Diego|FOX 5 San Diego|(ABC )?10 ?News( San Diego)?|KUSI( News)?)$/i],
  ['Los Angeles', /^(KTLA 5|ABC7|NBCLA|FOX 11 Los Angeles|CBS LA|KCAL News)$/i],
  ['San Francisco', /^(KRON 4( News)?|KTVU FOX 2 San Francisco|NBC Bay Area|ABC7 News Bay Area|CBS News Bay Area|KPIX)$/i],
  ['Seattle', /^(KOMO News|KING 5( Seattle)?|FOX 13 Seattle|KIRO 7 News)$/i],
  ['Portland', /^(KGW News|KOIN 6|KATU News|FOX 12 Oregon)$/i],
  ['Las Vegas', /^(KTNV( Channel 13)? Las Vegas|8 News Now.*Las Vegas|FOX5 Las Vegas|News 3 Las Vegas|City of Las Vegas.*)$/i],
];
const national = /^(Associated Press|Reuters|NBC News|ABC News|CBS News|CNN|FOX News|LiveNOW from FOX|NDTV( World)?|BBC News|Sky News|USA TODAY|FOX Weather)$/i;
// Loops of old footage, other parks and things that only mention a place.
// Countdown graphics without a real view.
const blocked = ['o4k6C68yLOI', 'kAiGbZEK4Q0'];
const no = /\bpst\b|pacific (standard )?time|virtual|animated|giveaway|around the world|worldwide|24\/7 countdown|replay|re-?run|recap|music|lofi|slots?|casino|poker|gambl|sermon|church|police|scanner|trump|podcast|paris|tokyo|hong kong|shanghai|florida|orlando|magic kingdom|epcot|walt disney world|maine|20(1\d|2[0-5])\b/i;
const headers = { 'accept-language': 'en-US,en', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', cookie: 'SOCS=CAI' };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// Many requests in a row get cut off, so pause between them and try a failed one twice more.
async function page(url, tries = 3) {
  await wait(700);
  try { return await (await fetch(url, { headers: { ...headers, connection: 'close' }, signal: AbortSignal.timeout(20000) })).text(); }
  catch (e) { if (tries <= 1) throw e; await wait(5000); return page(url, tries - 1); }
}
const text = (t) => t?.simpleText ?? t?.runs?.map((r) => r.text).join('') ?? '';
function* walk(o) { if (o && typeof o === 'object') { yield o; for (const k in o) yield* walk(o[k]); } }
function blob(html, name) {
  const at = html.search(new RegExp(`${name}\\s*=\\s*\\{`)); if (at < 0) return null;
  const start = html.indexOf('{', at); let depth = 0, quoted = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true; else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}
async function check(id) {
  try {
    const html = await page('https://www.youtube.com/watch?v=' + id), p = blob(html, 'ytInitialPlayerResponse'), d = blob(html, 'ytInitialData');
    const v = p?.videoDetails, play = p?.playabilityStatus ?? {};
    const first = [...walk(d)].find((o) => o.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer;
    const count = first?.viewCount?.videoViewCountRenderer, date = text(first?.dateText);
    let state = 'unknown';
    if (v?.isUpcoming || play.status === 'LIVE_STREAM_OFFLINE' || /^Scheduled for/.test(date)) state = 'upcoming';
    else if (v?.isLive || count?.isLive) state = 'live';
    else if (play.status === 'ERROR' || (v && play.status === 'OK') || /^(Streamed live|Premiered)/.test(date)) state = 'over';
    return { id, state, embed: play.playableInEmbed, play: play.status, title: v?.title ?? text(first?.title), by: v?.author, date, views: text(count?.viewCount) };
  } catch (e) { return { id, state: 'unknown', error: String(e) }; }
}
const list = JSON.parse(await fs.readFile('streams.json', 'utf8'));
const before = JSON.parse(await fs.readFile('/tmp/strikes.json', 'utf8').catch(() => '{}')), strikes = {};
const report = { checked: new Date().toISOString(), removed: [], added: [], streams: [], found: {} };
const keep = [];
for (const s of list) {
  if (!s.v) { keep.push(s); continue; }
  const r = await check(s.v); report.streams.push({ name: s.n, ...r });
  // Two rounds in a row, so that one odd answer deletes nothing.
  const bad = r.state === 'over' ? 'over' : r.state === 'live' && r.embed === false ? 'cannot be embedded' : '';
  if (bad) strikes[s.v] = (before[s.v] ?? 0) + 1;
  if (strikes[s.v] >= 2) report.removed.push(`${s.n} (${bad})`); else keep.push(s);
}
await fs.writeFile('/tmp/strikes.json', JSON.stringify(strikes));
const have = new Set(list.map((s) => s.v)), seen = new Map();
for (const q of searches) {
  try {
    const d = blob(await page('https://www.youtube.com/results?sp=EgJAAQ%253D%253D&search_query=' + encodeURIComponent(q)), 'ytInitialData');
    const hits = [...walk(d)].filter((o) => o.videoRenderer).map(({ videoRenderer: r }) => ({ id: r.videoId, title: text(r.title), by: text(r.ownerText), watching: Number((text(r.viewCountText).match(/^([\d,]+) watching/)?.[1] ?? '0').replace(/,/g, '')) }));
    report.found[q] = hits.slice(0, 12).map((h) => `${h.id} | ${h.watching} | ${h.by} | ${h.title}`);
    for (const h of hits) seen.set(h.id, h);
  } catch (e) { report.found[q] = [String(e)]; }
}
for (const h of seen.values()) { h.station = stations.find(([, r]) => r.test(h.by))?.[0]; h.news = Boolean(h.station) || national.test(h.by); }
for (const h of [...seen.values()].sort((a, b) => b.news - a.news || b.watching - a.watching)) {
  if (report.added.length >= ADD_PER_ROUND) break;
  const place = h.station ?? places.find(([, r]) => r.test(h.title))?.[0];
  if (have.has(h.id) || blocked.includes(h.id) || /^(Coder Gautam|ThijmenVC|Turn It Up World|logo blocks|Pinoy Techie|MediaSmart|Norma Geli|Timeless Music|Timeless Hits)$/i.test(h.by) || /cuenta regresiva/i.test(h.title) || !/^[\w-]{11}$/.test(h.id) || !place || (!h.news && h.watching < MIN_WATCHING) || (!h.station && !topic.test(h.title)) || no.test(h.title + ' ' + h.by)) continue;
  if ((!h.news && keep.filter((s) => s.v && s.p === place).length >= PER_PLACE) || keep.some((s) => s.n === h.by)) continue;
  const r = await check(h.id); if (r.state !== 'live' || r.embed === false) continue;
  const at = keep.findLastIndex((s) => s.p === place);
  keep.splice(at < 0 ? keep.length : at + 1, 0, { p: place, n: h.by.slice(0, 40), t: h.title.slice(0, 90), v: h.id, ...(h.news && { o: true }) });
  report.streams.push({ name: h.by, ...r });
  report.added.push(`${h.by} | ${h.title} | ${h.watching}`);
}
// News and official channels (`o`) first, then everybody else. Most watched first in both; pages that open in a tab end their group. `w` is the count, `up` marks one that has not started.
// Counts change all the time, so a new order alone is published only every fifteen minutes: GitHub Pages limits builds.
const last = Object.fromEntries(report.streams.map((x) => [x.id, x]));
for (const s of keep) {
  const x = last[s.v]; if (!x || x.state === 'unknown') continue;
  const n = Number((x.views ?? '').replace(/\D/g, ''));
  if (x.state === 'over') s.w = 0; else if (n) s.w = n;
  if (x.state === 'upcoming') s.up = true; else delete s.up;
}
keep.sort((a, b) => Boolean(b.o) - Boolean(a.o) || (b.v ? b.w ?? 0 : -1) - (a.v ? a.w ?? 0 : -1));
const sorted = Number(await fs.readFile('/tmp/sorted', 'utf8').catch(() => 0));
if (report.added.length || report.removed.length || Date.now() - sorted > 14 * 60e3) {
  await fs.writeFile('streams.json', '[\n' + keep.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n');
  await fs.writeFile('/tmp/sorted', String(Date.now()));
}
await fs.writeFile('/tmp/status.json', JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify({ added: report.added, removed: report.removed }));
