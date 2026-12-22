// OBS por su servidor WebSocket (obs-websocket 5, incluido en OBS desde la versión 28). Solo se conecta a este PC.
const { createHash } = require('node:crypto');
const WebSocket = require('ws');

const sha = (text) => createHash('sha256').update(text).digest('base64');
const EVENTS = 1 | 2 | 4 | 8 | 64; // generales, configuración, escenas, fuentes y salidas; sin los medidores de volumen
const RETRY = 5000;
const NOT_RUNNING = 501;
const HOW = 'Abre OBS y activa Herramientas > Ajustes del servidor WebSocket > Habilitar servidor WebSocket';
const ERRORS = {
  closed: `OBS no responde. ${HOW}`,
  password: 'OBS no acepta la contraseña. Escríbela en los ajustes de esta tecla',
};

module.exports = (getPassword, port = 4455) => {
  // status: closed, connected o password. Lo demás, solo con conexión.
  const state = { status: 'closed', scenes: [], inputs: [] };
  const pending = new Map(); // id -> { resolve, reject }
  let socket, connecting, timer, refreshing, wanted = false, lastId = 0;
  let onChange = () => {};

  const request = (requestType, requestData) => new Promise((resolve, reject) => {
    const requestId = String(++lastId);
    const timeout = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error('OBS no ha contestado a tiempo'));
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
    const [scenes, record, stream, camera, replay, list] = await Promise.all([
      request('GetSceneList'), request('GetRecordStatus'), request('GetStreamStatus'),
      optional('GetVirtualCamStatus'), optional('GetReplayBufferStatus'), request('GetInputList'),
    ]);
    // Las fuentes sin sonido contestan con un error.
    const inputs = await Promise.all(list.inputs.map(async ({ inputUuid, inputName }) => {
      const mute = await optional('GetInputMute', { inputUuid });
      return mute && { url: inputUuid, title: inputName, muted: mute.inputMuted };
    }));
    Object.assign(state, {
      scene: scenes.currentProgramSceneUuid,
      scenes: scenes.scenes.map((s) => ({ url: s.sceneUuid, title: s.sceneName })).reverse(), // OBS las da de abajo arriba
      inputs: inputs.filter(Boolean),
      record: record.outputActive, paused: record.outputPaused, stream: stream.outputActive,
      camera: camera?.outputActive, replay: replay?.outputActive,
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
    for (const { reject } of pending.values()) reject(new Error(ERRORS.closed));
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
        reject(new Error(ERRORS[state.status] || ERRORS.closed));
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
          else answer?.reject(Object.assign(new Error(`OBS ha rechazado la orden (${comment || code})`), { code }));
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
  const fail = (message) => (error) => { throw error.code === NOT_RUNNING ? new Error(message) : error; };

  return {
    state,
    set onChange(listener) { onChange = listener; },
    connect,
    // Se intenta conectar solo mientras hay teclas de OBS a la vista.
    watch(on) {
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
    pause: () => order('ToggleRecordPause').catch(fail('OBS no está grabando')),
    stream: () => order('ToggleStream'),
    camera: () => order('ToggleVirtualCam'),
    async replay() {
      await connect();
      if (state.replay == null) throw new Error('Activa el búfer de repetición en OBS: Ajustes > Salida');
      return request(state.replay ? 'SaveReplayBuffer' : 'StartReplayBuffer');
    },
    scene: (sceneUuid) => order('SetCurrentProgramScene', { sceneUuid }),
    mute: (inputUuid) => order('ToggleInputMute', { inputUuid }),
    stop() {
      wanted = false;
      clearTimeout(timer);
      socket?.terminate();
    },
  };
};
