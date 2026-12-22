// Buscador de plugins: los que sus autores publican en GitHub con las etiquetas de Stream Deck.
const { t } = require('./ui/i18n');

const REPO = /^[\w.-]+\/[\w.-]+$/;
// shortcut: 8 consultas de 100; GitHub admite 10 por minuto sin cuenta. Si hay más plugins, faltan los menos votados.
const PAGES = [['streamdeck-plugin', 5], ['stream-deck-plugin', 3]].flatMap(([topic, pages]) => Array.from({ length: pages }, (_, i) => [topic, i + 1]));
const MAX_AGE = 3600e3;
const MAX_SIZE = 500e6;

module.exports = (fetch) => {
  let cache;

  async function api(path) {
    let response;
    try {
      response = await fetch(`https://api.github.com/${path}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'streamdeck-universal' }, signal: AbortSignal.timeout(20e3) });
    } catch {
      throw new Error(t('No se pudo conectar con GitHub. Comprueba tu conexión.'));
    }
    if (response.status === 403 || response.status === 429) throw new Error(t('GitHub ha recibido demasiadas consultas. Prueba dentro de un rato.'));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(t('GitHub ha respondido con un error ({0}).', response.status));
    return response.json();
  }

  async function list() {
    if (cache && Date.now() - cache.at < MAX_AGE) return cache.plugins;
    const pages = await Promise.all(PAGES.map(([topic, page]) => api(`search/repositories?q=topic:${topic}+archived:false&sort=stars&per_page=100&page=${page}`)));
    const found = new Map(pages.flatMap((page) => page?.items || []).map((r) => [r.full_name, {
      repo: r.full_name, name: r.name, owner: r.owner.login, about: r.description || '', stars: r.stargazers_count, updated: r.pushed_at,
    }]));
    const plugins = [...found.values()].sort((a, b) => b.stars - a.stars);
    cache = { at: Date.now(), plugins };
    return plugins;
  }

  // Descarga el plugin de la última versión publicada.
  async function download(repo) {
    if (!REPO.test(repo)) throw new Error(t('Este proyecto no publica ningún plugin para descargar.'));
    const files = ((await api(`repos/${repo}/releases/latest`))?.assets || []).filter((a) => /\.streamDeckPlugin$/i.test(a.name));
    const file = files.find((a) => !/mac|osx|darwin/i.test(a.name)) || files[0];
    if (!file) throw new Error(t('Este proyecto no publica ningún plugin para descargar.'));
    if (file.size > MAX_SIZE || !file.browser_download_url.startsWith('https://github.com/')) throw new Error(t('No se pudo descargar el plugin.'));
    const response = await fetch(file.browser_download_url, { signal: AbortSignal.timeout(300e3) }).catch(() => null);
    if (!response?.ok) throw new Error(t('No se pudo descargar el plugin.'));
    return Buffer.from(await response.arrayBuffer());
  }

  return { list, download };
};
module.exports.REPO = REPO;
