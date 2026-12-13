// ===== Иконки команд: публичный маппинг RU имя -> URL =====
// Кэшируется на весь сеанс, чтобы не дёргать API при каждом рендере.

let iconMap = null;      // { 'Арсенал': '/img/teams/arsenal.png', ... }
let stubUrl = '/img/teams/_stub.svg';
let canonicalMap = null; // { 'Tottenham': 'Тоттенхем', ... } — EN -> каноническое RU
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

// Заполнить src у всех <img data-team-icon> внутри контейнера
export async function fillTeamIcons(root = document) {
  await ensureLoaded();
  root.querySelectorAll('img[data-team-icon]').forEach((img) => {
    const name = img.getAttribute('data-team-icon');
    img.src = iconMap[name] || stubUrl;
  });
}
