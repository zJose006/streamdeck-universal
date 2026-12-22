// OBS de mentira con el protocolo obs-websocket 5, para las pruebas.
const { createHash } = require('node:crypto');
const { WebSocketServer } = require('ws');

const sha = (text) => createHash('sha256').update(text).digest('base64');
module.exports = (password, port = 0) => {
  const obs = {
    calls: [], logins: 0, record: false, paused: false, stream: false, camera: false, replay: null, scene: 's1', muted: { mic: false, pc: false }, db: { mic: -10, pc: -59 },
    scenes: [{ sceneUuid: 's2', sceneName: 'Pausa' }, { sceneUuid: 's1', sceneName: 'Juego' }],
    studio: false, preview: null, shown: true, filter: false, profile: 'Directo', collection: 'Principal', shots: [], chapters: true, // chapters: false, si no graba en MP4 híbrido
  };
  const answers = {
    GetSceneList: () => ({ currentProgramSceneUuid: obs.scene, scenes: obs.scenes }),
    GetRecordStatus: () => ({ outputActive: obs.record, outputPaused: obs.paused, outputDuration: 65000 }),
    GetStreamStatus: () => ({ outputActive: obs.stream, outputDuration: 3725000, outputSkippedFrames: 7 }),
    GetStats: () => ({ cpuUsage: 3.4, activeFps: 59.94 }),
    GetInputVolume: ({ inputUuid }) => (inputUuid in obs.db ? { inputVolumeDb: obs.db[inputUuid] } : 604),
    SetInputVolume: ({ inputUuid, inputVolumeDb }) => { obs.db[inputUuid] = inputVolumeDb; },
    GetStudioModeEnabled: () => ({ studioModeEnabled: obs.studio }),
    SetStudioModeEnabled: ({ studioModeEnabled }) => { obs.studio = studioModeEnabled; },
    SetCurrentPreviewScene: ({ sceneUuid }) => { obs.preview = sceneUuid; },
    TriggerStudioModeTransition: () => { if (!obs.studio) return 506; obs.scene = obs.preview; },
    GetSceneItemList: ({ sceneUuid }) => ({ sceneItems: sceneUuid === 's1' ? [{ sceneItemId: 4, sourceName: 'Webcam' }, { sceneItemId: 7, sourceName: 'Alertas' }] : [] }),
    GetSceneItemEnabled: ({ sceneItemId }) => (sceneItemId === 4 ? { sceneItemEnabled: obs.shown } : 600),
    SetSceneItemEnabled: ({ sceneItemEnabled }) => { obs.shown = sceneItemEnabled; },
    GetSourceFilterList: ({ sourceUuid }) => ({ filters: sourceUuid === 'mic' ? [{ filterName: 'Ruido | fondo' }] : [] }),
    GetSourceFilter: ({ filterName }) => (filterName === 'Ruido | fondo' ? { filterEnabled: obs.filter } : 600),
    SetSourceFilterEnabled: ({ filterEnabled }) => { obs.filter = filterEnabled; },
    GetRecordDirectory: () => ({ recordDirectory: 'C:/Videos' }),
    SaveSourceScreenshot: (data) => { obs.shots.push(data); },
    CreateRecordChapter: () => (obs.chapters ? undefined : 702),
    GetProfileList: () => ({ currentProfileName: obs.profile, profiles: ['Directo', 'Grabar'] }),
    SetCurrentProfile: ({ profileName }) => { obs.profile = profileName; },
    GetSceneCollectionList: () => ({ currentSceneCollectionName: obs.collection, sceneCollections: ['Principal', 'Podcast'] }),
    SetCurrentSceneCollection: ({ sceneCollectionName }) => { obs.collection = sceneCollectionName; },
    StopReplayBuffer: () => { obs.replay = false; },
    GetVirtualCamStatus: () => ({ outputActive: obs.camera }),
    GetReplayBufferStatus: () => (obs.replay == null ? 604 : { outputActive: obs.replay }),
    GetInputList: () => ({ inputs: [{ inputUuid: 'mic', inputName: 'Micro' }, { inputUuid: 'pc', inputName: 'Audio del PC' }, { inputUuid: 'img', inputName: 'Imagen' }] }),
    GetInputMute: ({ inputUuid }) => (inputUuid in obs.muted ? { inputMuted: obs.muted[inputUuid] } : 604),
    ToggleRecord: () => { obs.record = !obs.record; },
    ToggleRecordPause: () => { if (!obs.record) return 501; obs.paused = !obs.paused; },
    ToggleStream: () => { obs.stream = !obs.stream; },
    ToggleVirtualCam: () => { obs.camera = !obs.camera; },
    StartReplayBuffer: () => { obs.replay = true; },
    SaveReplayBuffer: () => {},
    SetCurrentProgramScene: ({ sceneUuid }) => { obs.scene = sceneUuid; },
    ToggleInputMute: ({ inputUuid }) => { obs.muted[inputUuid] = !obs.muted[inputUuid]; },
  };
  const server = new WebSocketServer({ host: '127.0.0.1', port });
  obs.event = () => { for (const client of server.clients) client.send(JSON.stringify({ op: 5, d: { eventType: 'x' } })); };
  obs.port = () => server.address().port;
  obs.ready = new Promise((resolve) => server.once('listening', resolve));
  obs.close = () => { for (const client of server.clients) client.terminate(); return new Promise((resolve) => server.close(resolve)); };
  server.on('connection', (socket) => {
    const authentication = password ? { challenge: 'reto', salt: 'sal' } : undefined;
    let inside = false;
    socket.send(JSON.stringify({ op: 0, d: { rpcVersion: 1, authentication } }));
    socket.on('message', (data) => {
      const { op, d } = JSON.parse(data);
      if (op === 1) {
        obs.logins++;
        if (password && d.authentication !== sha(`${sha(`${password}sal`)}reto`)) return socket.close(4009);
        inside = true;
        return socket.send(JSON.stringify({ op: 2, d: {} }));
      }
      if (!inside) return socket.close(4007);
      if (!d.requestType.startsWith('Get')) obs.calls.push(d.requestType);
      const answer = answers[d.requestType](d.requestData);
      const code = typeof answer === 'number' ? answer : 100;
      socket.send(JSON.stringify({ op: 7, d: { requestId: d.requestId, requestStatus: { result: code === 100, code }, responseData: code === 100 ? answer : undefined } }));
      if (code === 100 && !d.requestType.startsWith('Get')) obs.event();
    });
  });
  return obs;
};
