// Draws the two live cards in the profile README (GitHub activity, competitive programming).
// Runs daily from .github/workflows/profile.yml. No dependencies, Node 20+.
// If a source can't be reached, its card is left as it was.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const GITHUB_USER = process.env.GITHUB_REPOSITORY_OWNER || 'JatinRawal30';
const CODEFORCES_HANDLE = 'jatin.rawal.3004';
// CodeChef has no public API, so update this by hand after a rated contest.
const CODECHEF = { rating: 1486, stars: 2 };
const OUT = 'assets/live';

const THEMES = {
  dark: { fg: '#e6edf3', mute: '#8b949e', line: '#30363d', accent: '#3fb950' },
  light: { fg: '#1f2328', mute: '#59636e', line: '#d1d9e0', accent: '#1a7f37' },
};
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => Number(n).toLocaleString('en-US');
const days = (n) => `${num(n)} ${n === 1 ? 'day' : 'days'}`;

function svg(width, height, label, css, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}"><style>text{font-family:${FONT}}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>${body}</svg>\n`;
}

const text = (x, y, size, fill, value, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(value)}</text>`;

// ---------- GitHub ----------

export function streaks(calendarDays) {
  let longest = 0;
  let run = 0;
  for (const d of calendarDays) {
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // A quiet "today" doesn't end the streak until the day is over.
  let i = calendarDays.length - 1;
  if (i >= 0 && calendarDays[i].contributionCount === 0) i--;
  let current = 0;
  while (i >= 0 && calendarDays[i].contributionCount > 0) {
    current++;
    i--;
  }
  return { current, longest };
}

async function fetchGitHub() {
  const query = `query($login:String!){user(login:$login){
    contributionsCollection{totalCommitContributions contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}
    repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){nodes{languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name color}}}}}
  }}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: GITHUB_USER } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(json.errors ?? json)}`);
  const { contributionsCollection: c, repositories } = json.data.user;

  const totals = new Map();
  for (const repo of repositories.nodes)
    for (const { size, node } of repo.languages.edges) {
      const entry = totals.get(node.name) ?? { name: node.name, color: node.color, size: 0 };
      entry.size += size;
      totals.set(node.name, entry);
    }
  const weeks = c.contributionCalendar.weeks;
  return {
    contributions: c.contributionCalendar.totalContributions,
    commits: c.totalCommitContributions,
    weeks: weeks.map((w) => w.contributionDays.reduce((sum, d) => sum + d.contributionCount, 0)),
    ...streaks(weeks.flatMap((w) => w.contributionDays)),
    languages: [...totals.values()].sort((a, b) => b.size - a.size),
  };
}

export function githubCard(data, t) {
  const W = 840;
  let body = '';
  const figures = [
    [num(data.contributions), 'contributions in the last year'],
    [num(data.commits), 'commits'],
    [days(data.current), 'current streak'],
    [days(data.longest), 'longest streak'],
  ];
  const xs = [2, 300, 470, 660];
  figures.forEach(([value, label], i) => {
    body += `<g class="f" style="animation-delay:${i * 0.12}s">${text(xs[i], 36, 34, t.fg, value, 'font-weight="700"')}${text(xs[i], 60, 15, t.mute, label)}</g>`;
  });

  // One bar per week, growing from the baseline.
  const base = 168;
  const tall = 78;
  const max = Math.max(1, ...data.weeks);
  const step = W / data.weeks.length;
  data.weeks.forEach((n, i) => {
    const h = n ? Math.max(4, (n / max) * tall) : 2;
    body += `<rect class="b" style="animation-delay:${(0.3 + i * 0.025).toFixed(3)}s" x="${(i * step + 1).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${(step - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${n ? t.accent : t.line}"/>`;
  });
  body += text(2, base + 22, 14, t.mute, '12 months ago') + text(W - 2, base + 22, 14, t.mute, 'this week', 'text-anchor="end"');

  // Languages by size across public repositories.
  const total = data.languages.reduce((s, l) => s + l.size, 0);
  const top = data.languages.slice(0, 5);
  let x = 0;
  let lx = 2;
  for (const [i, l] of top.entries()) {
    const share = l.size / total;
    const w = share * W;
    const color = l.color || t.mute;
    body += `<rect class="g" style="animation-delay:${1 + i * 0.12}s;transform-origin:${x.toFixed(1)}px 0" x="${x.toFixed(1)}" y="216" width="${Math.max(2, w - 3).toFixed(1)}" height="8" rx="2" fill="${color}"/>`;
    const label = `${l.name} ${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
    body += `<circle cx="${lx + 5}" cy="246" r="5" fill="${color}"/>${text(lx + 17, 251, 15, t.mute, label)}`;
    lx += 17 + label.length * 8.2 + 24;
    x += w;
  }
  const css =
    '.f{animation:f .6s ease-out both}@keyframes f{from{opacity:0;transform:translateY(10px)}}' +
    '.b{transform-box:fill-box;transform-origin:50% 100%;animation:b .7s cubic-bezier(.2,.8,.2,1) both}@keyframes b{from{transform:scaleY(0)}}' +
    '.g{animation:g .7s ease-out both}@keyframes g{from{transform:scaleX(0)}}';
  const label = `${num(data.contributions)} contributions in the last year, ${days(data.current)} current streak, ${days(data.longest)} longest streak. Top languages: ${top.map((l) => l.name).join(', ')}.`;
  return svg(W, 260, label, css, body);
}

// ---------- Codeforces and CodeChef ----------

async function codeforces(method, params) {
  const res = await fetch(`https://codeforces.com/api/${method}?${new URLSearchParams(params)}`);
  const json = await res.json();
  if (json.status !== 'OK') throw new Error(`Codeforces ${method}: ${json.comment}`);
  return json.result;
}

async function fetchCodeforces() {
  const [user] = await codeforces('user.info', { handles: CODEFORCES_HANDLE });
  const history = await codeforces('user.rating', { handle: CODEFORCES_HANDLE });
  const submissions = await codeforces('user.status', { handle: CODEFORCES_HANDLE });
  const solved = new Set(
    submissions.filter((s) => s.verdict === 'OK').map((s) => `${s.problem.contestId ?? s.problem.problemsetName}-${s.problem.index}`),
  );
  return { rating: user.rating, rank: user.rank, solved: solved.size, history: history.map((h) => h.newRating) };
}

export function competitiveCard(cf, t) {
  const W = 840;
  const rank = cf.rank.replace(/\b\w/g, (c) => c.toUpperCase());
  let body = `<g class="f">${text(2, 58, 56, t.fg, cf.rating, 'font-weight="700"')}${text(2, 88, 17, t.fg, `Codeforces, ${rank}`, 'font-weight="600"')}${text(2, 111, 15, t.mute, `${num(cf.solved)} problems solved`)}</g>`;

  // Rating line, starting from the unrated 0, that draws itself and then loops.
  const points = [0, ...cf.history];
  const x0 = 236;
  const x1 = 590;
  const y0 = 122;
  const y1 = 18;
  const max = Math.max(...points);
  const px = (i) => x0 + ((x1 - x0) * i) / (points.length - 1);
  const py = (r) => y0 - ((y0 - y1) * r) / max;
  const at = points.map((r, i) => [px(i).toFixed(1), py(r).toFixed(1)]);
  body += `<path d="M${x0} ${y0}H${x1}" stroke="${t.line}" stroke-width="1.5"/>`;
  body += `<path class="line" pathLength="1" d="M${at.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${t.accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  const [ex, ey] = at.at(-1);
  body += `<circle class="ping" cx="${ex}" cy="${ey}" r="6" fill="none" stroke="${t.accent}" stroke-width="2" style="transform-origin:${ex}px ${ey}px"/><circle class="dot" cx="${ex}" cy="${ey}" r="5.5" fill="${t.accent}"/>`;
  body += text((x0 + x1) / 2, 146, 15, t.mute, `${cf.history.length} rated contests`, 'text-anchor="middle"');

  body += `<g class="f" style="animation-delay:.2s">${text(660, 58, 56, t.fg, CODECHEF.rating, 'font-weight="700"')}${text(660, 88, 17, t.fg, 'CodeChef', 'font-weight="600"')}`;
  for (let i = 0; i < CODECHEF.stars; i++) {
    const cx = 766 + i * 22;
    const star = Array.from({ length: 10 }, (_, k) => {
      const r = k % 2 ? 3.6 : 8.5;
      const a = (Math.PI / 5) * k - Math.PI / 2;
      return `${(cx + r * Math.cos(a)).toFixed(1)} ${(82 + r * Math.sin(a)).toFixed(1)}`;
    });
    body += `<path class="star" style="transform-origin:${cx}px 82px;animation-delay:${i * 0.25}s" fill="${t.accent}" d="M${star.join('L')}z"/>`;
  }
  body += `${text(660, 111, 15, t.mute, 'current rating')}</g>`;
  const css =
    '.f{animation:f .6s ease-out both}@keyframes f{from{opacity:0;transform:translateY(10px)}}' +
    '.line{stroke-dasharray:1;animation:line 9s ease-in-out infinite}@keyframes line{0%{stroke-dashoffset:1}30%,100%{stroke-dashoffset:0}}' +
    '.dot{animation:dot 9s infinite}@keyframes dot{0%,28%{opacity:0}31%,100%{opacity:1}}' +
    '.ping{opacity:0;animation:ping 9s infinite}@keyframes ping{0%,30%{opacity:0;transform:none}31%{opacity:1}45%,100%{opacity:0;transform:scale(3)}}' +
    '.star{animation:star 3s ease-in-out infinite}@keyframes star{0%,60%,100%{transform:none}30%{transform:scale(1.3) rotate(36deg)}}';
  const label = `Codeforces rating ${cf.rating}, ${rank}, ${cf.solved} problems solved, ${cf.history.length} rated contests. CodeChef rating ${CODECHEF.rating}, ${CODECHEF.stars} star.`;
  return svg(W, 156, label, css, body);
}

// ---------- run ----------

async function update(name, load, draw) {
  try {
    const data = await load();
    for (const [theme, t] of Object.entries(THEMES)) writeFileSync(`${OUT}/${name}-${theme}.svg`, draw(data, t));
    console.log(`Updated ${name}`);
  } catch (error) {
    console.log(`::warning::${name} card not updated: ${error.message}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(OUT, { recursive: true });
  await update('github', fetchGitHub, githubCard);
  await update('competitive', fetchCodeforces, competitiveCard);
}
