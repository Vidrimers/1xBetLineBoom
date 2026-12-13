import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { db } from '../database/db.js';
import { teamIconUpload, TEAM_ICON_DIR } from '../middleware/upload.js';
import { ROOT_DIR } from '../config.js';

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
  return String(teamKey)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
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
// Используется на фронте, чтобы в любой точке UI подставить иконку по имени команды
router.get('/api/team-icons/map', (req, res) => {
  try {
    const dict = loadDictionaryTeams(); // en -> { team_key, team_name_ru }
    const rows = db.prepare('SELECT team_key, team_name_ru, icon_file FROM team_icons').all();

    const map = {};
    const put = (ruName, iconFile) => {
      if (!ruName) return;
      map[ruName] = iconFile ? `/img/teams/${iconFile}` : STUB_FILE;
    };

    // Словари: русское имя -> иконка по EN-ключу
    for (const [en, info] of dict.entries()) {
      put(info.team_name_ru, findIconFile(en));
    }

    // Ручные записи БД могут добавлять имена вне словарей
    for (const r of rows) {
      const iconFile = findIconFile(r.team_key) || r.icon_file;
      put(r.team_name_ru || r.team_key, iconFile);
    }

    res.json({ success: true, map, stub: STUB_FILE });
  } catch (error) {
    console.error('❌ /api/team-icons/map:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/admin/team-icons — список команд: превью, статус иконки
router.get('/api/admin/team-icons', (req, res) => {
  try {
    const dict = loadDictionaryTeams();
    const rows = db.prepare('SELECT team_key, team_name_ru, icon_file, source, updated_at FROM team_icons').all();
    const byKey = new Map(rows.map((r) => [r.team_key, r]));

    const seen = new Set();
    const items = [];

    // Ручные переопределения из БД идут первыми (могут быть вне словарей)
    for (const r of rows) {
      seen.add(r.team_key);
      // Файл на диске — источник истины; запись БД подсказывает имя/статус
      const onDisk = findIconFile(r.team_key);
      const iconFile = onDisk || r.icon_file;
      items.push({
        team_key: r.team_key,
        team_name_ru: r.team_name_ru || r.team_key,
        icon: iconFile ? `/img/teams/${iconFile}` : STUB_FILE,
        has_icon: !!iconFile,
        source: iconFile ? (r.source || 'api') : 'stub',
        updated_at: r.updated_at,
      });
    }

    // Остальные команды из словарей
    for (const [en, info] of dict.entries()) {
      if (seen.has(en)) continue;
      const onDisk = findIconFile(en);
      items.push({
        team_key: en,
        team_name_ru: info.team_name_ru,
        icon: onDisk ? `/img/teams/${onDisk}` : STUB_FILE,
        has_icon: !!onDisk,
        source: onDisk ? 'api' : 'none',
        updated_at: null,
      });
    }

    items.sort((a, b) => a.team_name_ru.localeCompare(b.team_name_ru, 'ru'));
    res.json({ success: true, items });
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
      const existing = db.prepare('SELECT team_name_ru FROM team_icons WHERE team_key = ?').get(teamKey);
      const nameRu = existing?.team_name_ru || req.body.team_name_ru || teamKey;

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
