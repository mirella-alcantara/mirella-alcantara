// Gera assets/status.svg: uma "janela de status" de RPG com dados reais do GitHub.
// Uso: GITHUB_TOKEN=... node scripts/status.mjs [usuario]
// Sem dependências (Node 18+). Roda todo dia pelo workflow .github/workflows/profile.yml.
import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.argv[2] || process.env.PROFILE_USER || "mirella-alcantara";
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!TOKEN) throw new Error("Defina GITHUB_TOKEN");

// ── personalize aqui ──────────────────────────────────────────────
const PERFIL = {
  nome: "Taiane Mirella",
  classe: "Dev em treinamento",
  guilda: "FIAP · ADS",
  titulo: "Invocadora de Reinos",
};
// ──────────────────────────────────────────────────────────────────

const PINK = "#FFB6D5", LILAC = "#B57BFF", LILAC2 = "#7B4CC2", INK = "#07040c";
const SANS = "'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";
const SERIF = "Georgia, 'Times New Roman', serif";

async function gql(query, variables = {}) {
  const r = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
}

const base = await gql(
  `query($u:String!){ user(login:$u){
     createdAt followers{totalCount}
     contributionsCollection{ contributionYears
       contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } } }
     repositories(first:100, ownerAffiliations:OWNER, privacy:PUBLIC, isFork:false, orderBy:{field:PUSHED_AT,direction:DESC}){
       totalCount nodes{ name stargazerCount languages(first:10, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } } }
     pullRequests{totalCount}
   } }`, { u: USER });
const u = base.user;

// total de contribuições de todos os anos
let total = 0;
for (const y of u.contributionsCollection.contributionYears) {
  const d = await gql(
    `query($u:String!,$f:DateTime!,$t:DateTime!){ user(login:$u){ contributionsCollection(from:$f,to:$t){ contributionCalendar{ totalContributions } } } }`,
    { u: USER, f: `${y}-01-01T00:00:00Z`, t: `${y}-12-31T23:59:59Z` });
  total += d.user.contributionsCollection.contributionCalendar.totalContributions;
}

// sequência atual (dias seguidos com contribuição; hoje sem contribuição não quebra)
const days = u.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays);
let streak = 0, best = 0, run = 0;
for (const d of days) { run = d.contributionCount ? run + 1 : 0; best = Math.max(best, run); }
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount) streak++;
  else if (i === days.length - 1) continue;
  else break;
}

// nível: cada nível pede um pouco mais de XP que o anterior
const xpFor = n => Math.round(10 * n * n);
let level = 1;
while (total >= xpFor(level)) level++;
const prev = level === 1 ? 0 : xpFor(level - 1), next = xpFor(level);
const xpPct = Math.min(1, (total - prev) / (next - prev));

const repos = u.repositories.nodes;
const stars = repos.reduce((s, r) => s + r.stargazerCount, 0);
const langs = {};
for (const r of repos) for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
const langTotal = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
const top = Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 5)
  .map(([n, s]) => [n, s / langTotal]);
const quest = repos[0]?.name ?? "—";

// ── SVG ───────────────────────────────────────────────────────────
const W = 900, H = 430;
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const sparkle = (x, y, r, fill = PINK) => {
  const k = r * .18;
  return `<path class="spk" fill="${fill}" d="M${x},${y - r} Q${x + k},${y - k} ${x + r},${y} Q${x + k},${y + k} ${x},${y + r} Q${x - k},${y + k} ${x - r},${y} Q${x - k},${y - k} ${x},${y - r}Z"/>`;
};
const row = (y, k, v) => `<text x="44" y="${y}" font-family="${MONO}" font-size="13" fill="${LILAC}">${k}</text>
<text x="150" y="${y}" font-family="${SANS}" font-size="15" fill="#fff">${esc(v)}</text>`;
const stat = (x, y, label, value) => `<g transform="translate(${x} ${y})">
<rect width="118" height="62" rx="10" fill="${LILAC2}" fill-opacity=".14" stroke="${PINK}" stroke-opacity=".35"/>
<text x="59" y="28" text-anchor="middle" font-family="${SERIF}" font-size="22" font-weight="700" fill="${PINK}" filter="url(#g)">${value}</text>
<text x="59" y="48" text-anchor="middle" font-family="${MONO}" font-size="10.5" letter-spacing="1" fill="#d9c6ec">${label}</text></g>`;
const bars = top.map(([n, p], i) => {
  const y = 112 + i * 44, w = 330, fill = Math.max(6, Math.round(w * p));
  return `<text x="508" y="${y}" font-family="${MONO}" font-size="12.5" fill="#f3e8ff">${esc(n.toUpperCase())}</text>
<text x="${508 + w}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="12.5" fill="${PINK}">${(p * 100).toFixed(1)}%</text>
<rect x="508" y="${y + 8}" width="${w}" height="9" rx="4.5" fill="#ffffff" fill-opacity=".08"/>
<rect class="bar" style="animation-delay:${.2 + i * .15}s" x="508" y="${y + 8}" width="${fill}" height="9" rx="4.5" fill="url(#bar)"/>`;
}).join("\n");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Janela de status: nível ${level}, ${total} contribuições">
<style>
.spk{animation:spk 2.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes spk{0%,100%{opacity:.5;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
.bar{transform-box:fill-box;transform-origin:left;animation:grow 1.4s cubic-bezier(.2,.8,.2,1) both}
@keyframes grow{from{transform:scaleX(0)}}
.scan{animation:scan 5s linear infinite}
@keyframes scan{from{transform:translateY(-40px)}to{transform:translateY(${H}px)}}
.edge{animation:edge 3s ease-in-out infinite}
@keyframes edge{0%,100%{stroke-opacity:.5}50%{stroke-opacity:1}}
.lvl{animation:lvl 3s ease-in-out infinite}
@keyframes lvl{0%,100%{filter:url(#g)}50%{filter:url(#g2)}}
</style>
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d0d33"/><stop offset="1" stop-color="${INK}"/></linearGradient>
<linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="${LILAC}"/><stop offset="1" stop-color="${PINK}"/></linearGradient>
<linearGradient id="scan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PINK}" stop-opacity="0"/><stop offset="1" stop-color="${PINK}" stop-opacity=".08"/></linearGradient>
<filter id="g" x="-30%" y="-50%" width="160%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="g2" x="-30%" y="-50%" width="160%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<clipPath id="c"><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="20"/></clipPath>
</defs>
<g clip-path="url(#c)">
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect class="scan" x="0" y="0" width="${W}" height="40" fill="url(#scan)"/>
<!-- cabeçalho -->
<rect x="0" y="0" width="${W}" height="54" fill="${LILAC2}" fill-opacity=".18"/>
<line x1="0" y1="54" x2="${W}" y2="54" stroke="${PINK}" stroke-opacity=".4"/>
<g transform="translate(26 15)"><rect width="24" height="24" rx="6" fill="none" stroke="${PINK}"/><text x="12" y="17" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="15" fill="${PINK}">!</text></g>
<text x="62" y="33" font-family="${MONO}" font-size="15" letter-spacing="4" fill="#fff">[ SISTEMA ]  JANELA DE STATUS</text>
<text x="${W - 26}" y="33" text-anchor="end" font-family="${MONO}" font-size="11.5" fill="${LILAC}">sincronizado ${new Date().toISOString().slice(0, 10)}</text>

<!-- coluna esquerda -->
${row(96, "NOME", PERFIL.nome)}
${row(124, "CLASSE", PERFIL.classe)}
${row(152, "GUILDA", PERFIL.guilda)}
${row(180, "TÍTULO", PERFIL.titulo)}
${row(208, "MISSÃO", `${quest} (último push)`)}
<text x="44" y="262" font-family="${MONO}" font-size="13" fill="${LILAC}">NÍVEL</text>
<text class="lvl" x="150" y="268" font-family="${SERIF}" font-size="44" font-weight="700" fill="${PINK}">${level}</text>
<text x="${level > 9 ? 212 : 186}" y="266" font-family="${MONO}" font-size="12" fill="#d9c6ec">XP ${total} / ${next}</text>
<rect x="44" y="284" width="400" height="10" rx="5" fill="#fff" fill-opacity=".08"/>
<rect class="bar" x="44" y="284" width="${Math.max(8, Math.round(400 * xpPct))}" height="10" rx="5" fill="url(#bar)"/>
${stat(44, 322, "CONTRIBUIÇÕES", total)}
${stat(172, 322, "SEQUÊNCIA", `${streak}d`)}
${stat(300, 322, "REPOS", u.repositories.totalCount)}
<!-- coluna direita -->
<line x1="474" y1="80" x2="474" y2="${H - 26}" stroke="${PINK}" stroke-opacity=".2"/>
<text x="508" y="86" font-family="${MONO}" font-size="12" letter-spacing="3" fill="${LILAC}">ATRIBUTOS · LINGUAGENS</text>
${bars}
<text x="508" y="${H - 34}" font-family="${MONO}" font-size="11.5" fill="#bfaed3">★ ${stars} estrelas · PRs ${u.pullRequests.totalCount} · melhor sequência ${best}d</text>
</g>
<rect class="edge" x="2" y="2" width="${W - 4}" height="${H - 4}" rx="20" fill="none" stroke="${PINK}" stroke-width="1.6"/>
${sparkle(W / 2, 2, 12)}${sparkle(2, H / 2, 9, LILAC)}${sparkle(W - 2, H / 2, 9, LILAC)}
</svg>`;

mkdirSync(new URL("../assets/", import.meta.url), { recursive: true });
writeFileSync(new URL("../assets/status.svg", import.meta.url), svg);
console.log(`status.svg: nível ${level}, ${total} contribuições, sequência ${streak}d, top ${top.map(t => t[0]).join(", ")}`);
