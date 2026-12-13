// ===== Иконки команд: публичный маппинг RU имя -> URL =====
// Кэшируется на весь сеанс, чтобы не дёргать API при каждом рендере.

let iconMap = null;      // { 'Арсенал': '/img/teams/arsenal.png', ... }
let stubUrl = '/img/teams/_stub.svg';
let canonicalMap = null; // { 'Tottenham': 'Тоттенхем', ... } — EN -> каноническое RU
let ruToEn = null;       // { 'Тоттенхем': 'Tottenham', ... } — RU -> EN ключ
let loading = null;      // Promise загрузки (защита от параллельных запросов)

async function ensureLoaded() {
  if (iconMap) return iconMap;
  if (!loading) {
    loading = fetch('/api/team-icons/map')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.map) {
          iconMap = data.map;
          if (data.stub) stubUrl = data.stub;
          canonicalMap = data.canonical || null;
          ruToEn = data.ruToEn || null;
        } else {
          iconMap = {};
        }
        return iconMap;
      })
      .catch(() => {
        iconMap = {};
        return iconMap;
      });
  }
  return loading;
}

/** Английский ключ команды по любому русскому написанию (для загрузки иконки). */
export function getEnKeyForName(ruName) {
  if (!ruName || !ruToEn) return ruName;
  return ruToEn[ruName] || ruName;
}

// Каноническое русское имя для английского названия (единое написание по всему сайту)
export async function getCanonicalTeamName(enName) {
  await ensureLoaded();
  if (!enName || !canonicalMap) return enName;
  return canonicalMap[enName] || enName;
}

// Мгновенный вариант после предзагрузки
export function getCanonicalTeamNameSync(enName) {
  if (!enName || !canonicalMap) return enName;
  return canonicalMap[enName] || enName;
}

// URL иконки по русскому имени команды (или заглушка)
export async function getTeamIcon(ruName) {
  await ensureLoaded();
  if (!ruName) return stubUrl;
  return iconMap[ruName] || stubUrl;
}

// Мгновенный вариант после предзагрузки (не ждёт)
export function getTeamIconSync(ruName) {
  if (!iconMap) return stubUrl;
  return iconMap[ruName] || stubUrl;
}

// Предзагрузка маппинга (вызывать при старте приложения)
export async function preloadTeamIcons() {
  await ensureLoaded();
}

// <img> для имени команды: async-подстановка src после загрузки маппинга
export function teamIconImg(ruName, { size = 28, cls = '', alt = '' } = {}) {
  return `<img class="team-icon ${cls}" alt="${alt}" width="${size}" height="${size}"
    style="width:${size}px;height:${size}px;object-fit:contain;flex-shrink:0;"
    data-team-icon="${(ruName || '').replace(/"/g, '&quot;')}" src="${stubUrl}">`;
}

// Заполнить src у всех <img data-team-icon> внутри контейнера.
// Заглушки помечаем data-stub="1" — по ним может кликнуть админ.
export async function fillTeamIcons(root = document) {
  await ensureLoaded();
  root.querySelectorAll('img[data-team-icon]').forEach((img) => {
    const name = img.getAttribute('data-team-icon');
    const src = iconMap[name] || stubUrl;
    img.src = src;
    if (src === stubUrl) img.setAttribute('data-stub', '1');
    else img.removeAttribute('data-stub');
  });
}

// js/bracket.js — обычный скрипт без модулей, поэтому кладём хелперы в window
window.teamIconImg = teamIconImg;
window.fillTeamIcons = fillTeamIcons;

// ===== Общий диалог загрузки иконки (используется и в админке, и по клику на заглушку) =====

const MAX_ICON_DIM = 200;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Ужимаем PNG вписыванием в MAX_ICON_DIM (без апскейла). SVG не трогаем — вектор.
async function resizeImageFile(file) {
  const isSvg = /svg/i.test(file.type || '') || /\.svg$/i.test(file.name || '');
  if (isSvg) return { file, origW: null, origH: null, w: null, h: null, resized: false };

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { file, origW: null, origH: null, w: null, h: null, resized: false };
  }

  const origW = bitmap.width;
  const origH = bitmap.height;

  if (origW <= MAX_ICON_DIM && origH <= MAX_ICON_DIM) {
    bitmap.close?.();
    return { file, origW, origH, w: origW, h: origH, resized: false };
  }

  const scale = Math.min(MAX_ICON_DIM / origW, MAX_ICON_DIM / origH);
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { file, origW, origH, w: origW, h: origH, resized: false };

  const newName = String(file.name || 'icon').replace(/\.\w+$/, '') + '.png';
  return { file: new File([blob], newName, { type: 'image/png' }), origW, origH, w, h, resized: true };
}

/**
 * Открыть диалог загрузки иконки для команды.
 * @param {string} displayName — имя, которое показываем (обычно русское)
 * @param {string} [enKey] — английский ключ для имени файла; по умолчанию ищем сами
 * @returns {Promise<boolean>} — true, если иконка загружена
 */
export function openIconUploadForTeam(displayName, enKey) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.png,.svg,image/png,image/svg+xml';

    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return resolve(false);

      let img;
      try {
        img = await resizeImageFile(file);
      } catch (err) {
        console.warn('⚠ Не удалось ужать изображение:', err);
        img = { file, origW: null, origH: null, w: null, h: null, resized: false };
      }

      const targetKey = enKey || getEnKeyForName(displayName);
      const f = img.file;
      const url = URL.createObjectURL(f);
      const sizeKb = (f.size / 1024).toFixed(1);
      const dimNote = img.origW
        ? (img.resized ? `будет ${img.w}×${img.h} (было ${img.origW}×${img.origH})` : `${img.origW}×${img.origH}`)
        : 'SVG';

      const box = document.createElement('div');
      box.className = 'modal';
      box.style.display = 'flex';
      box.innerHTML = `
        <div class="modal-content" style="max-width: 380px">
          <div class="modal-header">
            <h2>Загрузить иконку?</h2>
            <button class="modal-close" data-act="cancel">×</button>
          </div>
          <div class="modal-body" style="text-align:center">
            <img src="${url}" alt="" class="team-icon-confirm-preview">
            <div style="color:#e0e6f0;font-size:0.95em;margin:10px 0 4px">${esc(displayName)}</div>
            <div style="color:#8a94a6;font-size:0.8em">${esc(f.name)} · ${sizeKb} КБ · ${dimNote}</div>
            ${img.resized ? `<div style="color:#e8a33d;font-size:0.78em;margin-top:4px">Изображение ужато до максимума ${MAX_ICON_DIM}×${MAX_ICON_DIM}</div>` : ''}
            <div class="form-actions" style="margin-top:16px;justify-content:center">
              <button class="form-btn-submit" data-act="ok">Загрузить</button>
              <button class="form-btn-cancel" data-act="cancel">Отмена</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(box);

      const close = (result) => {
        URL.revokeObjectURL(url);
        box.remove();
        resolve(result);
      };

      box.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act) {
          if (e.target === box) close(false);
          return;
        }
        if (act === 'cancel') return close(false);
        if (act === 'ok') {
          const fd = new FormData();
          fd.append('team_name_ru', displayName || targetKey);
          fd.append('icon', f);
          try {
            const resp = await fetch(`/api/admin/team-icons/${encodeURIComponent(targetKey)}`, {
              method: 'POST',
              body: fd,
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Ошибка загрузки');
            // Сразу подменяем в кэше, чтобы обновление было без перезапроса
            await ensureLoaded();
            iconMap[displayName] = data.icon || iconMap[displayName];
            close(true);
          } catch (err) {
            alert('Ошибка: ' + err.message);
          }
        }
      });
    };

    // Отмена диалога выбора файла
    input.addEventListener('cancel', () => resolve(false));
    input.click();
  });
}
