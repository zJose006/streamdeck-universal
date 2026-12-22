// OBS de mentira con el protocolo obs-websocket 5, para las pruebas.
const { createHash } = require('node:crypto');
const { WebSocketServer } = require('ws');

const sha = (text) => createHash('sha256').update(text).digest('base64');
module.exports = (password, port = 0) => {
  const obs = {
    calls: [], logins: 0, record: false, paused: false, stream: false, camera: false, replay: null, scene: 's1', muted: { mic: false, pc: false },
  };
  const answers = {
    GetSceneList: () => ({ currentProgramSceneUuid: obs.scene, scenes: [{ sceneUuid: 's2', sceneName: 'Pausa' }, { sceneUuid: 's1', sceneName: 'Juego' }] }),
    GetRecordStatus: () => ({ outputActive: obs.record, outputPaused: obs.paused }),
    GetStreamStatus: () => ({ outputActive: obs.stream }),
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
