import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { db } from '../database/db.js';
import { teamIconUpload, TEAM_ICON_DIR } from '../middleware/upload.js';
import { ROOT_DIR, ICON_TO_COMPETITION, COMPETITION_DICTIONARY_MAPPING } from '../config.js';
import { getCanonicalMap, getRuAliasMap, getCanonicalRuName, getRuToEnMap, safeTeamFilename } from '../utils/teamNames.js';

const router = Router();
const NAMES_DIR = path.join(ROOT_DIR, 'names');
const STUB_FILE = '/img/teams/_stub.svg';

// Все команды из словарей /names/*.json (RU -> EN)
function loadDictionaryTeams() {
  const byEn = new Map();
  if (!fs.existsSync(NAMES_DIR)) return byEn;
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
      if (!byEn.has(en)) byEn.set(en, { team_key: en, team_name_ru: ru });
    }
  }
  return byEn;
}

// Имя файла иконки по ключу команды (та же логика, что в scripts/download-team-icons.cjs)
function safeFilename(teamKey) {
  return safeTeamFilename(teamKey);
}

// Иконка команды по файлам на диске (источник истины — img/teams)
function findIconFile(teamKey) {
  const base = safeFilename(teamKey);
  for (const ext of ['png', 'svg']) {
    const f = `${base}.${ext}`;
    if (fs.existsSync(path.join(TEAM_ICON_DIR, f))) return f;
  }
  return null;
}

// GET /api/team-icons/map — публичный маппинг: русское имя команды -> URL иконки
// Покрывает ВСЕ варианты написаний из словарёв + ручные сопоставления (team_icon_aliases).
// Плюс возвращает канонические имена для унификации отображения.
router.get('/api/team-icons/map', (req, res) => {
  try {
    const canonical = getCanonicalMap();          // EN -> каноническое RU
    const ruToEn = getRuAliasMap();                // любое RU -> каноническое RU
    const aliases = loadAliases();                 // ручное RU -> team_key (EN)

    // Сначала иконка по EN-ключу
    const iconByEn = {};
    for (const en of Object.keys(canonical)) {
      const file = findIconFile(en);
      if (file) iconByEn[en] = `/img/teams/${file}`;
    }
    // Ручные загрузки иконок (team_icons.icon_file) перекрывают файл на диске
    for (const r of db.prepare('SELECT team_key, icon_file FROM team_icons WHERE icon_file IS NOT NULL').all()) {
      if (r.icon_file) iconByEn[r.team_key] = `/img/teams/${r.icon_file}`;
    }

    const map = {};
    // Все словарные варианты написаний -> иконка своего EN-ключа
    for (const { ru, en } of iterAllPairs()) {
      if (iconByEn[en]) map[ru] = iconByEn[en];
      else if (!(ru in map)) map[ru] = STUB_FILE;
    }
    // Ручные сопоставления имеют приоритет над словарями
    for (const [ruName, teamKey] of Object.entries(aliases)) {
      map[ruName] = iconByEn[teamKey] || STUB_FILE;
    }

    res.json({
      success: true,
      map,
      stub: STUB_FILE,
      canonical,     // EN -> RU (канон)
      ruAliases: ruToEn, // любое RU -> каноническое RU
      ruToEn: getRuToEnMap(), // любое RU -> EN ключ (для загрузки иконки)
    });
  } catch (error) {
    console.error('❌ /api/team-icons/map:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ===== Ручные сопоставления имён =====

function loadAliases() {
  const out = {};
  try {
    for (const r of db.prepare('SELECT ru_name, team_key FROM team_icon_aliases').all()) {
      out[r.ru_name] = r.team_key;
    }
  } catch {}
  return out;
}

function iterAllPairs() {
  const seen = new Set();
  if (!fs.existsSync(NAMES_DIR)) return [];
  const pairs = [];
  for (const file of fs.readdirSync(NAMES_DIR)) {
    if (!file.endsWith('.json') || file.includes('Players') || file === 'PlayerNames.json') continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(NAMES_DIR, file), 'utf8')); } catch { continue; }
    const teams = data.teams || data || {};
    for (const [ru, en] of Object.entries(teams)) {
      if (typeof en !== 'string' || typeof ru !== 'string') continue;
      const key = ru + '\u0000' + en;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ ru, en });
    }
  }
  return pairs;
}

// PUT /api/admin/team-icons/alias — привязать русское имя к команде
router.put('/api/admin/team-icons/alias', (req, res) => {
  try {
    const { ru_name, team_key } = req.body || {};
    if (!ru_name || !team_key) {
      return res.status(400).json({ success: false, error: 'Нужны ru_name и team_key' });
    }
    db.prepare(`
      INSERT INTO team_icon_aliases (ru_name, team_key, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(ru_name) DO UPDATE SET team_key = excluded.team_key, updated_at = datetime('now')
    `).run(String(ru_name).trim(), String(team_key).trim());
    console.log(`🔗 Сопоставление: "${ru_name}" -> ${team_key}`);
    res.json({ success: true });
  } catch (error) {
    console.error('❌ PUT alias:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE /api/admin/team-icons/alias/:ruName — убрать ручное сопоставление
router.delete('/api/admin/team-icons/alias/:ruName', (req, res) => {
  try {
    db.prepare('DELETE FROM team_icon_aliases WHERE ru_name = ?').run(req.params.ruName);
    res.json({ success: true });
  } catch (error) {
    console.error('❌ DELETE alias:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/admin/team-icons — список команд: превью, статус иконки
router.get('/api/admin/team-icons', (req, res) => {
  try {
    const canonical = getCanonicalMap();   // EN -> каноническое RU
    const aliases = loadAliases();         // ручное RU -> EN

    // Иконка по EN-ключу: файл на диске, затем ручная загрузка из team_icons
    const iconByEn = {};
    for (const en of Object.keys(canonical)) {
      const file = findIconFile(en);
      if (file) iconByEn[en] = file;
    }
    for (const r of db.prepare('SELECT team_key, icon_file FROM team_icons WHERE icon_file IS NOT NULL').all()) {
      if (r.icon_file) iconByEn[r.team_key] = r.icon_file;
    }

    // Строки = каждое русское имя, которое может отображаться в UI
    const rowsByName = new Map();
    const putName = (ruName, teamKey, source) => {
      if (!ruName) return;
      const iconFile = iconByEn[teamKey] || findIconFile(ruName);
      rowsByName.set(ruName, {
        ru_name: ruName,
        team_key: teamKey || null,
        team_name_canonical: teamKey ? (canonical[teamKey] || teamKey) : null,
        icon: iconFile ? `/img/teams/${iconFile}` : STUB_FILE,
        has_icon: !!iconFile,
        source,
      });
    };

    // Словарные варианты написаний
    for (const { ru, en } of iterAllPairs()) putName(ru, en, 'dict');
    // Ручные сопоставления перекрывают словари
    for (const [ruName, teamKey] of Object.entries(aliases)) putName(ruName, teamKey, 'alias');
    // Свои загруженные иконки под конкретное имя
    for (const r of db.prepare('SELECT team_key, icon_file FROM team_icons WHERE icon_file IS NOT NULL').all()) {
      if (rowsByName.has(r.team_key)) {
        const row = rowsByName.get(r.team_key);
        row.icon = `/img/teams/${r.icon_file}`;
        row.has_icon = true;
        if (row.source === 'dict') row.source = 'manual';
      }
    }

    const items = [...rowsByName.values()]
      .sort((a, b) => a.ru_name.localeCompare(b.ru_name, 'ru'));

    // Справочник команд для выпадашки «Сопоставить»
    const teams = Object.entries(canonical).map(([en, ru]) => ({ team_key: en, team_name_ru: ru }))
      .sort((a, b) => a.team_name_ru.localeCompare(b.team_name_ru, 'ru'));

    const withIcon = items.filter((i) => i.has_icon).length;

    // Группировка по активным турнирам — для табов в модалке
    const tournaments = [];
    try {
      const events = db.prepare(`
        SELECT id, name, icon FROM events
        WHERE locked_reason IS NULL AND status != 'completed'
        ORDER BY name
      `).all();
      for (const ev of events) {
        const code = ICON_TO_COMPETITION[ev.icon];
        const dictFile = code && COMPETITION_DICTIONARY_MAPPING[code];
        if (!dictFile) continue;
        let teams = [];
        try {
          const d = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, dictFile), 'utf8'));
          teams = Object.keys(d.teams || d || {});
        } catch {}
        if (!teams.length) continue;
        tournaments.push({ id: ev.id, name: ev.name, teams });
      }
    } catch (e) {
      console.warn('⚠ Не удалось собрать турниры для табов:', e.message);
    }

    res.json({
      success: true,
      items,
      teams,
      tournaments,
      stats: { total: items.length, with_icon: withIcon, stubs: items.length - withIcon },
    });
  } catch (error) {
    console.error('❌ /api/admin/team-icons:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/admin/team-icons/:teamKey — загрузить/заменить иконку (png|svg)
router.post('/api/admin/team-icons/:teamKey', (req, res) => {
  teamIconUpload.single('icon')(req, res, (error) => {
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Файл не получен' });
    }

    try {
      const teamKey = req.params.teamKey;
      const iconFile = req.file.filename;
      // Отображаемое имя присылает клиент; сохранённое — запасной вариант
      const nameRu = req.body.team_name_ru || teamKey;

      // Удаляем все прежние файлы команды (png/svg) кроме только что загруженного
      const base = safeFilename(teamKey);
      for (const f of fs.readdirSync(TEAM_ICON_DIR)) {
        if (f === iconFile || f === '_stub.svg') continue;
        const noExt = f.replace(/\.(png|svg)$/i, '');
        if (noExt === base) {
          try { fs.unlinkSync(path.join(TEAM_ICON_DIR, f)); } catch {}
        }
      }

      db.prepare(`
        INSERT INTO team_icons (team_key, team_name_ru, icon_file, source, updated_at)
        VALUES (?, ?, ?, 'manual', datetime('now'))
        ON CONFLICT(team_key) DO UPDATE SET
          team_name_ru = excluded.team_name_ru,
          icon_file = excluded.icon_file,
          source = 'manual',
          updated_at = datetime('now')
      `).run(teamKey, nameRu, iconFile);

      console.log(`✅ Иконка команды обновлена: ${teamKey} -> ${iconFile}`);
      res.json({ success: true, icon: `/img/teams/${iconFile}` });
    } catch (err) {
      console.error('❌ Загрузка иконки:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });
});

// DELETE /api/admin/team-icons/:teamKey — вернуть заглушку
router.delete('/api/admin/team-icons/:teamKey', (req, res) => {
  try {
    const teamKey = req.params.teamKey;
    const row = db.prepare('SELECT icon_file, team_name_ru FROM team_icons WHERE team_key = ?').get(teamKey);

    // Удаляем все файлы команды на диске
    const base = safeFilename(teamKey);
    for (const f of fs.readdirSync(TEAM_ICON_DIR)) {
      if (f === '_stub.svg') continue;
      if (f.replace(/\.(png|svg)$/i, '') === base) {
        try { fs.unlinkSync(path.join(TEAM_ICON_DIR, f)); } catch {}
      }
    }

    db.prepare(`
      INSERT INTO team_icons (team_key, team_name_ru, icon_file, source, updated_at)
      VALUES (?, ?, NULL, 'stub', datetime('now'))
      ON CONFLICT(team_key) DO UPDATE SET icon_file = NULL, source = 'stub', updated_at = datetime('now')
    `).run(teamKey, row?.team_name_ru || teamKey);

    res.json({ success: true, icon: STUB_FILE });
  } catch (error) {
    console.error('❌ Удаление иконки:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
