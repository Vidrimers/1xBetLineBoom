// Единый источник имён команд: канонические русские названия + все варианты написаний.
// Словари /names/*.json содержат РАЗНЫЕ написания одного клуба в разных лигах
// (напр. Тоттенхем в АПЛ/ЛЧ и Тоттенхэм в ЛЕ/ЛК), поэтому нужен один канон.
import fs from 'fs';
import path from 'path';
import { ROOT_DIR } from '../config.js';

const NAMES_DIR = path.join(ROOT_DIR, 'names');

// Приоритет словарёв для выбора канонического написания.
// Чем раньше в списке — тем «правильнее» считается имя.
const DICT_PRIORITY = [
  'PremierLeague.json',
  'LeagueOfChampionsTeams.json',
  'Bundesliga.json',
  'LaLiga.json',
  'SerieA.json',
  'Ligue1.json',
  'Eredivisie.json',
  'RussianPremierLeague.json',
  'EuropaLeague.json',
  'ConferenceLeague.json',
  'Countries.json',
];

function readDict(file) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(NAMES_DIR, file), 'utf8'));
    return data.teams || data || {};
  } catch {
    return {};
  }
}

// Все пары (ru, en) из всех словарей, в порядке приоритета
function* iterPairs() {
  const seen = new Set();
  for (const file of DICT_PRIORITY) {
    const teams = readDict(file);
    for (const [ru, en] of Object.entries(teams)) {
      if (typeof en !== 'string' || typeof ru !== 'string') continue;
      const key = `${ru}\u0000${en}`;
      if (seen.has(key)) continue;
      seen.add(key);
      yield { ru, en, file };
    }
  }
  // Подстраховка: файлы, не вошедшие в приоритет (если появятся новые)
  if (!fs.existsSync(NAMES_DIR)) return;
  for (const file of fs.readdirSync(NAMES_DIR)) {
    if (!file.endsWith('.json') || file.includes('Players') || file === 'PlayerNames.json') continue;
    if (DICT_PRIORITY.includes(file)) continue;
    const teams = readDict(file);
    for (const [ru, en] of Object.entries(teams)) {
      if (typeof en !== 'string' || typeof ru !== 'string') continue;
      const key = `${ru}\u0000${en}`;
      if (seen.has(key)) continue;
      seen.add(key);
      yield { ru, en, file };
    }
  }
}

let cache = null;

function build() {
  // en -> каноническое ru (первое по приоритету)
  const canonicalEnToRu = new Map();
  // все варианты ru -> en
  const ruToEn = new Map();
  // en -> все известные ru
  const enToRuVariants = new Map();

  for (const { ru, en } of iterPairs()) {
    if (!canonicalEnToRu.has(en)) canonicalEnToRu.set(en, ru);
    if (!ruToEn.has(ru)) ruToEn.set(ru, en);
    if (!enToRuVariants.has(en)) enToRuVariants.set(en, new Set());
    enToRuVariants.get(en).add(ru);
  }

  cache = { canonicalEnToRu, ruToEn, enToRuVariants };
  return cache;
}

function data() {
  return cache || build();
}

/** Каноническое русское имя для английского названия. */
export function getCanonicalRuName(enName) {
  if (!enName) return enName;
  return data().canonicalEnToRu.get(enName) || enName;
}

/** Английское имя для любого русского написания. */
export function getEnNameForRu(ruName) {
  if (!ruName) return ruName;
  return data().ruToEn.get(ruName) || ruName;
}

/** Все известные русские написания английского имени. */
export function getRuVariants(enName) {
  const set = data().enToRuVariants.get(enName);
  return set ? [...set] : (enName ? [enName] : []);
}

/** Карта «любое русское написание -> каноническое русское имя». */
export function getRuAliasMap() {
  const { ruToEn, canonicalEnToRu } = data();
  const out = {};
  for (const [ru, en] of ruToEn.entries()) {
    out[ru] = canonicalEnToRu.get(en) || ru;
  }
  return out;
}

/** Карта «каноническое английское имя -> каноническое русское». */
export function getCanonicalMap() {
  return Object.fromEntries(data().canonicalEnToRu.entries());
}

/** Сбросить кэш (после правки словарёв на лету). */
export function resetTeamNamesCache() {
  cache = null;
}
