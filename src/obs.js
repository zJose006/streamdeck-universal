// OBS por su servidor WebSocket (obs-websocket 5, incluido en OBS desde la versión 28). Solo se conecta a este PC.
const path = require('node:path');
const { createHash } = require('node:crypto');
const WebSocket = require('ws');
const { t } = require('./ui/i18n');

const sha = (text) => createHash('sha256').update(text).digest('base64');
const EVENTS = 1 | 2 | 4 | 8 | 32 | 64 | 128 | 1024; // generales, configuración, escenas, fuentes, filtros, salidas, elementos e interfaz; sin los medidores de volumen
const RETRY = 5000;
const NOT_RUNNING = 501;
const NO_STUDIO = 506;
const QUIET = -60; // dB; por debajo se pasa a silencio
const STATS_EVERY = 2000;
const both = (url) => { const i = url.indexOf('|'); return [url.slice(0, i), url.slice(i + 1)]; };
const ERRORS = {
  closed: 'OBS no responde. Abre OBS y activa Herramientas > Ajustes del servidor WebSocket > Habilitar servidor WebSocket',
  password: 'OBS no acepta la contraseña. Escríbela en los ajustes de esta tecla',
};

module.exports = (getPassword, port = 4455) => {
  // status: closed, connected o password. Lo demás, solo con conexión.
  const state = { status: 'closed', scenes: [], inputs: [] };
  const pending = new Map(); // id -> { resolve, reject }
  let socket, connecting, timer, refreshing, wanted = false, lastId = 0, statsAt = 0;
  let watched = { items: [], filters: [] }; // solo se lee el estado de los que hay a la vista: puede haber cientos
  let onChange = () => {};

  const request = (requestType, requestData) => new Promise((resolve, reject) => {
    const requestId = String(++lastId);
    const timeout = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error(t('OBS no ha contestado a tiempo')));
    }, 5000);
    pending.set(requestId, {
      resolve: (data) => { clearTimeout(timeout); resolve(data); },
      reject: (error) => { clearTimeout(timeout); reject(error); },
    });
    socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
  });
  const optional = (...args) => request(...args).catch(() => null);

  // Ante cualquier cambio se vuelve a leer todo: son pocas peticiones locales y no hay que seguir cada evento.
  async function refresh() {
    const enabled = async (urls, read) => Object.fromEntries(await Promise.all(urls.map(async (url) => [url, await read(...both(url))])));
    const [scenes, record, stream, camera, replay, list, studio, profiles, collections, items, filters] = await Promise.all([
      request('GetSceneList'), request('GetRecordStatus'), request('GetStreamStatus'),
      optional('GetVirtualCamStatus'), optional('GetReplayBufferStatus'), request('GetInputList'),
      optional('GetStudioModeEnabled'), optional('GetProfileList'), optional('GetSceneCollectionList'),
      enabled(watched.items, async (sceneUuid, id) => (await optional('GetSceneItemEnabled', { sceneUuid, sceneItemId: Number(id) }))?.sceneItemEnabled),
      enabled(watched.filters, async (sourceUuid, filterName) => (await optional('GetSourceFilter', { sourceUuid, filterName }))?.filterEnabled),
    ]);
    // Las fuentes sin sonido contestan con un error.
    const inputs = await Promise.all(list.inputs.map(async ({ inputUuid, inputName }) => {
      const [mute, volume] = await Promise.all([optional('GetInputMute', { inputUuid }), optional('GetInputVolume', { inputUuid })]);
      return mute && { url: inputUuid, title: inputName, muted: mute.inputMuted, db: volume?.inputVolumeDb ?? -100 };
    }));
    Object.assign(state, {
      scene: scenes.currentProgramSceneUuid,
      scenes: scenes.scenes.map((s) => ({ url: s.sceneUuid, title: s.sceneName })).reverse(), // OBS las da de abajo arriba
      inputs: inputs.filter(Boolean),
      record: record.outputActive, paused: record.outputPaused, stream: stream.outputActive,
      camera: camera?.outputActive, replay: replay?.outputActive, studio: studio?.studioModeEnabled,
      recordTime: record.outputDuration, streamTime: stream.outputDuration, readAt: Date.now(),
      profile: profiles?.currentProfileName, collection: collections?.currentSceneCollectionName, items, filters,
    });
    onChange();
  }
  const refreshSoon = () => {
    refreshing ||= setTimeout(() => {
      refreshing = null;
      if (state.status === 'connected') refresh().catch((error) => console.error('obs:', error.message));
    }, 60);
  };

  function lost(own, code) {
    if (own !== socket) return;
    socket = null;
    for (const { reject } of pending.values()) reject(new Error(t(ERRORS.closed)));
    pending.clear();
    for (const name of Object.keys(state)) delete state[name];
    Object.assign(state, { status: code === 4009 ? 'password' : 'closed', scenes: [], inputs: [] });
    onChange();
    retry();
  }

  const connect = () => {
    if (state.status === 'connected') return Promise.resolve();
    connecting ||= new Promise((resolve, reject) => {
      const own = new WebSocket(`ws://127.0.0.1:${port}`, { handshakeTimeout: 3000 });
      socket = own;
      own.on('error', () => {}); // después siempre llega `close`
      own.on('close', (code) => {
        lost(own, code);
        reject(new Error(t(ERRORS[state.status] || ERRORS.closed)));
      });
      own.on('message', (data) => {
        let message;
        try { message = JSON.parse(data); } catch { return own.close(); } // en ese puerto hay otra cosa
        const { op, d } = message;
        if (op === 0) {
          const auth = d.authentication;
          const authentication = auth && sha(sha(getPassword() + auth.salt) + auth.challenge);
          own.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, authentication, eventSubscriptions: EVENTS } }));
        } else if (op === 2) {
          state.status = 'connected';
          refresh().then(resolve, (error) => { reject(error); own.close(); });
        } else if (op === 5) refreshSoon();
        else if (op === 7) {
          const answer = pending.get(d.requestId);
          pending.delete(d.requestId);
          const { result, code, comment } = d.requestStatus;
          if (result) answer?.resolve(d.responseData || {});
          else answer?.reject(Object.assign(new Error(t('OBS ha rechazado la orden ({0})', comment || code)), { code }));
        }
      });
    }).finally(() => { connecting = null; });
    return connecting;
  };

  // Con la contraseña mal no se insiste: OBS avisaría en cada intento.
  function retry() {
    clearTimeout(timer);
    if (wanted && state.status === 'closed') timer = setTimeout(() => connect().catch(() => {}), RETRY);
  }

  const order = async (...args) => { await connect(); return request(...args); };
  const fail = (message, code = NOT_RUNNING) => (error) => { throw error.code === code ? new Error(message) : error; };
  async function readStats() {
    statsAt = Date.now();
    const [stats, stream] = await Promise.all([optional('GetStats'), optional('GetStreamStatus')]);
    if (stats && stream && state.status === 'connected') state.stats = { cpu: stats.cpuUsage, fps: stats.activeFps, lost: stream.outputSkippedFrames };
  }
  const named = (names) => names.map((name) => ({ url: name, title: name }));
  // Todo lo que puede llevar filtros: las escenas y las fuentes, con sonido o sin él.
  async function sources() {
    await connect();
    const { inputs } = await request('GetInputList');
    return [...state.scenes, ...inputs.map(({ inputUuid, inputName }) => ({ url: inputUuid, title: inputName }))];
  }

  return {
    state,
    set onChange(listener) { onChange = listener; },
    connect,
    // Se intenta conectar solo mientras hay teclas de OBS a la vista. `keys`: sus { action, settings }.
    watch(on, keys = []) {
      const next = { items: keys.map((k) => k.settings.item?.url).filter(Boolean), filters: keys.map((k) => k.settings.filter?.url).filter(Boolean) };
      if (JSON.stringify(next) !== JSON.stringify(watched)) {
        watched = next;
        refreshSoon();
      }
      if (state.status === 'connected' && keys.some((k) => k.action === 'obsStats') && Date.now() - statsAt >= STATS_EVERY) readStats();
      if (on === wanted) return;
      wanted = on;
      if (on && state.status === 'closed') connect().catch(() => {});
      else retry();
    },
    // Con otra contraseña hay que entrar de nuevo.
    async reconnect() {
      const old = socket;
      if (old) {
        lost(old);
        old.terminate();
        await connecting?.catch(() => {});
      }
      state.status = 'closed';
      return connect();
    },
    record: () => order('ToggleRecord'),
    pause: () => order('ToggleRecordPause').catch(fail(t('OBS no está grabando'))),
    stream: () => order('ToggleStream'),
    camera: () => order('ToggleVirtualCam'),
    async replay(toggle) {
      await connect();
      if (state.replay == null) throw new Error(t('Activa el búfer de repetición en OBS: Ajustes > Salida'));
      return request(!state.replay ? 'StartReplayBuffer' : toggle ? 'StopReplayBuffer' : 'SaveReplayBuffer');
    },
    async scene(sceneUuid, preview) {
      await connect();
      return request(preview && state.studio ? 'SetCurrentPreviewScene' : 'SetCurrentProgramScene', { sceneUuid });
    },
    mute: (inputUuid) => order('ToggleInputMute', { inputUuid }),
    async volume(inputUuid, up) {
      const db = (await order('GetInputVolume', { inputUuid })).inputVolumeDb ?? -100;
      // Subir no pasa de 0 dB, para no saturar, pero tampoco baja lo que ya estuviera por encima.
      const next = up ? (db < QUIET ? QUIET : Math.max(db, Math.min(0, db + 3))) : (db <= QUIET ? -100 : Math.max(QUIET, db - 3));
      return request('SetInputVolume', { inputUuid, inputVolumeDb: next });
    },
    async item(url) {
      const [sceneUuid, id] = both(url);
      const target = { sceneUuid, sceneItemId: Number(id) };
      const { sceneItemEnabled } = await order('GetSceneItemEnabled', target);
      return request('SetSceneItemEnabled', { ...target, sceneItemEnabled: !sceneItemEnabled });
    },
    async filter(url) {
      const [sourceUuid, filterName] = both(url);
      const { filterEnabled } = await order('GetSourceFilter', { sourceUuid, filterName });
      return request('SetSourceFilterEnabled', { sourceUuid, filterName, filterEnabled: !filterEnabled });
    },
    async studio() {
      const { studioModeEnabled } = await order('GetStudioModeEnabled');
      return request('SetStudioModeEnabled', { studioModeEnabled: !studioModeEnabled });
    },
    transition: () => order('TriggerStudioModeTransition').catch(fail(t('Activa antes el modo estudio'), NO_STUDIO)),
    // Sin fuente, la escena que está al aire. Va a la carpeta de grabaciones de OBS.
    async screenshot(sourceUuid) {
      const { recordDirectory } = await order('GetRecordDirectory');
      const now = new Date();
      const stamp = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 23).replace('T', ' ').replace(/[:.]/g, '-');
      return request('SaveSourceScreenshot', { sourceUuid: sourceUuid || state.scene, imageFormat: 'png', imageFilePath: path.join(recordDirectory, `OBS ${stamp}.png`) });
    },
    async chapter() {
      await connect();
      if (!state.record) throw new Error(t('OBS no está grabando'));
      return request('CreateRecordChapter').catch((error) => { throw error.code ? new Error(t('Las marcas de capítulo necesitan OBS 30.2 o posterior y grabar en MP4 híbrido')) : error; });
    },
    profile: (profileName) => order('SetCurrentProfile', { profileName }),
    collection: (sceneCollectionName) => order('SetCurrentSceneCollection', { sceneCollectionName }),
    // Listas para elegir en los ajustes: { url, title, label? }. `label` es lo que se lee en la lista.
    lists: {
      obsSources: sources,
      async obsItems() {
        await connect();
        const lists = await Promise.all(state.scenes.map(async (scene) => (await request('GetSceneItemList', { sceneUuid: scene.url })).sceneItems.reverse()
          .map((item) => ({ url: `${scene.url}|${item.sceneItemId}`, title: item.sourceName, label: `${scene.title}: ${item.sourceName}` }))));
        return lists.flat();
      },
      async obsFilters() {
        const lists = await Promise.all((await sources()).map(async (source) => ((await optional('GetSourceFilterList', { sourceUuid: source.url }))?.filters || [])
          .map(({ filterName }) => ({ url: `${source.url}|${filterName}`, title: filterName, label: `${source.title}: ${filterName}` }))));
        return lists.flat();
      },
      obsProfiles: async () => named((await order('GetProfileList')).profiles),
      obsCollections: async () => named((await order('GetSceneCollectionList')).sceneCollections),
    },
    stop() {
      wanted = false;
      clearTimeout(timer);
      socket?.terminate();
    },
  };
};
