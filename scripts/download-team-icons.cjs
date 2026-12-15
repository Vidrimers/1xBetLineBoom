// Скачивание иконок команд из football-data.org в img/teams/ + таблицу team_icons
// Запуск: node scripts/download-team-icons.cjs
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DB_PATH = path.join(ROOT, '1xBetLineBoom.db');
const TEAMS_DIR = path.join(ROOT, 'img', 'teams');
const NAMES_DIR = path.join(ROOT, 'names');
const BASE = 'https://api.football-data.org/v4';

// Ключ берём ТОЛЬКО из окружения / .env — никогда не хардкодим в репозиторий.
function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnvFile();

const API_KEY = process.env.FOOTBALL_DATA_API_KEY;
if (!API_KEY) {
  console.error('❌ Не задан FOOTBALL_DATA_API_KEY. Добавьте его в .env: FOOTBALL_DATA_API_KEY=<ваш ключ>');
  process.exit(1);
}

const LEAGUES = [
  ['PL', 'Premier League'],
  ['BL1', 'Bundesliga'],
  ['PD', 'La Liga'],
  ['SA', 'Serie A'],
  ['FL1', 'Ligue 1'],
  ['DED', 'Eredivisie'],
  ['CL', 'Champions League'],
  ['WC', 'World Cup'],
  ['EC', 'Euro'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Служебные слова клубных названий — не участвуют в сопоставлении.
// ВАЖНО: city/united/town остаются значимыми — различают команды!
const STOPWORDS = new Set([
  'fc', 'afc', 'cf', 'sc', 'sv', 'fsv', 'vfb', 'tsg', 'rcd', 'ssc', 'sk', 'fk',
  'nk', 'gk', 'gnk', 'cp', 'bv', 'msv', 'ac', 'as', 'us', 'ss', 'bsc', 'cd',
  'ud', 'sd', 'rc', 'club', 'clube', 'de', 'of', 'and', 'the',
  'calcio', 'balompie', 'futbol', 'football',
]);

// Разбиение имени на значимые токены: "FC Bayern München" -> [bayern, munchen]
// Сразу применяем алиасы разных написаний одного клуба
function tokenize(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
    .map((t) => ALIASES[t] || t);
}

// Псевдонимы токенов: разные написания одного клуба
const ALIASES = {
  inter: 'internazionale',
  lyon: 'lyonnais',
  wolves: 'wolverhampton',
  rennes: 'rennais',
  spurs: 'tottenham',
  gladbach: 'monchengladbach',
};

function safeFilename(teamKey) {
  return String(teamKey)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function tokenSetKey(tokens) {
  return [...new Set(tokens)].sort().join('|');
}

// Собираем EN-имена команд из словарей /names/*.json (RU -> EN)
function loadOurTeams() {
  const byKey = new Map(); // en (как в словаре) -> { en, ru }
  for (const file of fs.readdirSync(NAMES_DIR)) {
    if (!file.endsWith('.json') || file.includes('Players') || file === 'PlayerNames.json') continue;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(path.join(NAMES_DIR, file), 'utf8'));
    } catch {
      continue;
    }
    const teams = data.teams || data || {};
    for (const [ru, en] of Object.entries(teams)) {
      if (!en || typeof en !== 'string') continue;
      const tk = tokenSetKey(tokenize(en));
      if (!tk) continue;
      if (!byKey.has(en)) byKey.set(en, { en, ru, tokens: tokenize(en) });
    }
  }
  return byKey;
}

async function getTeams(code) {
  const r = await fetch(`${BASE}/competitions/${code}/teams`, {
    headers: { 'X-Auth-Token': API_KEY },
  });
  if (!r.ok) return { error: `HTTP ${r.status}` };
  return r.json();
}

async function downloadFile(url, dest) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf.length;
}

async function main() {
  if (!fs.existsSync(TEAMS_DIR)) fs.mkdirSync(TEAMS_DIR, { recursive: true });

  const Database = require('better-sqlite3');
  const db = new Database(DB_PATH);
  db.prepare(`
    CREATE TABLE IF NOT EXISTS team_icons (
      team_key TEXT PRIMARY KEY,
      team_name_ru TEXT,
      icon_file TEXT,
      source TEXT DEFAULT 'api',
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `).run();

  const ourTeams = loadOurTeams();
  console.log(`Загружено ${ourTeams.size} команд из словарей`);

  const upsert = db.prepare(`
    INSERT INTO team_icons (team_key, team_name_ru, icon_file, source, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(team_key) DO UPDATE SET
      team_name_ru = excluded.team_name_ru,
      icon_file = excluded.icon_file,
      source = excluded.source,
      updated_at = datetime('now')
  `);

  // 1. Собираем всех команд football-data
  const fdTeams = [];
  for (const [code, label] of LEAGUES) {
    const d = await getTeams(code);
    if (d.error) {
      console.log(`[${label}] ошибка: ${d.error}`);
      await sleep(6500);
      continue;
    }
    for (const t of d.teams || []) {
      if (!t.crest) continue;
      fdTeams.push({ name: t.name, crest: t.crest, label });
    }
    console.log(`[${label}] ${(d.teams || []).length} команд`);
    await sleep(6500);
  }

  // Индекс наших команд по множеству токенов
  const byTokenKey = new Map();
  for (const [en, info] of ourTeams.entries()) {
    const tk = tokenSetKey(info.tokens);
    if (!tk) continue;
    if (!byTokenKey.has(tk)) byTokenKey.set(tk, []);
    byTokenKey.get(tk).push(en);
  }

  const usedEn = new Set();
  const matches = []; // { en, fdName, crest, exact }

  // 2. Проход 1: точное совпадение множеств токенов
  for (const t of fdTeams) {
    const tk = tokenSetKey(tokenize(t.name));
    const candidates = byTokenKey.get(tk) || [];
    const free = candidates.find((en) => !usedEn.has(en));
    if (free) {
      usedEn.add(free);
      matches.push({ en: free, fdName: t.name, crest: t.crest, exact: true });
    }
  }

  // 3. Проход 2: включение множеств токенов (Tottenham Hotspur -> Tottenham)
  for (const t of fdTeams) {
    if (matches.some((m) => m.crest === t.crest && m.fdName === t.name)) continue;
    const fdSet = new Set(tokenize(t.name));
    if (!fdSet.size) continue;

    let best = null;
    for (const [en, info] of ourTeams.entries()) {
      if (usedEn.has(en)) continue;
      const ourSet = new Set(info.tokens);
      if (!ourSet.size) continue;
      const ourInFd = [...ourSet].every((x) => fdSet.has(x));
      const fdInOur = [...fdSet].every((x) => ourSet.has(x));
      if (!ourInFd && !fdInOur) continue;
      const diff = Math.abs(fdSet.size - ourSet.size);
      if (!best || diff < best.diff) best = { en, diff };
    }
    if (best) {
      usedEn.add(best.en);
      matches.push({ en: best.en, fdName: t.name, crest: t.crest, exact: false });
    }
  }

  console.log(`\nСовпадений: ${matches.length} (точных: ${matches.filter((m) => m.exact).length})`);

  // 4. Скачиваем файлы
  let downloaded = 0;
  for (const m of matches) {
    const info = ourTeams.get(m.en);
    const ext = /\.svg(\?|$)/i.test(m.crest) ? 'svg' : 'png';
    const filename = `${safeFilename(m.en)}.${ext}`;
    const dest = path.join(TEAMS_DIR, filename);
    if (fs.existsSync(dest)) {
      upsert.run(info.en, info.ru, filename, 'api');
      continue;
    }
    try {
      await downloadFile(m.crest, dest);
      downloaded++;
      upsert.run(info.en, info.ru, filename, 'api');
      console.log(`  ✓ ${info.en} <- ${m.fdName}`);
    } catch (e) {
      console.log(`  ✗ ${info.en}: ${e.message}`);
    }
    await sleep(100);
  }

  // 5. Остальные — заглушки
  let stubs = 0;
  for (const [en, info] of ourTeams.entries()) {
    if (!usedEn.has(en)) {
      upsert.run(info.en, info.ru, null, 'stub');
      stubs++;
    }
  }

  console.log(`\nИтого: скачано ${downloaded}, заглушек ${stubs}`);
  db.close();
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
