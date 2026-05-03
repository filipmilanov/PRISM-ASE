const http = require("http");

const bind = process.env.PIXELSTREAMING_BIND || "127.0.0.1";
const httpPort = Number(process.env.CIRRUS_HTTP_PORT || 80);
const streamerPort = Number(process.env.PS_PORT || process.env.STREAMER_PORT || 8888);
const authUser = process.env.CIRRUS_AUTH_USER || "";
const authPassword = process.env.CIRRUS_AUTH_PASSWORD || "";

if (bind === "0.0.0.0" && (!authUser || !authPassword)) {
  console.error("SIGNALLING_FAILED: reason=public_bind_without_auth");
  process.exit(94);
}

const { WebSocketServer } = require("ws");

let streamer = null;
let nextPlayerId = 100;
const players = new Map();
const peerConnectionOptions = {
  // Keep Chrome on a Pixel Streaming-compatible SDP shape.
  bundlePolicy: "max-bundle",
  iceCandidatePoolSize: 0,
  rtcpMuxPolicy: "require",
  offerExtmapAllowMixed: false,
};

function authorized(req) {
  if (!authUser && !authPassword) return true;
  const header = req.headers.authorization || "";
  const expected = "Basic " + Buffer.from(`${authUser}:${authPassword}`).toString("base64");
  return header === expected;
}

function sendJson(ws, message) {
  if (ws && ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function parseMessage(data, from) {
  try {
    return JSON.parse(data.toString());
  } catch (err) {
    console.error(`SIGNALLING_WARN: invalid_json from=${from} error=${err.message}`);
    return null;
  }
}

function sanitizeSdp(sdp) {
  if (typeof sdp !== "string") {
    return sdp;
  }
  // UE 4.27's Pixel Streaming WebRTC stack rejects Chrome's
  // "a=extmap-allow-mixed" SDP attribute with a parse error/crash.
  return sdp
    .split("\r\n")
    .filter((line) => line !== "a=extmap-allow-mixed")
    .join("\r\n");
}

function streamerStatus() {
  return streamer && streamer.readyState === streamer.OPEN ? "connected" : "disconnected";
}

function playerHtml() {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>FSDS Pixel Streaming</title>
  <style>
    html, body { margin: 0; width: 100%; height: 100%; background: #050505; color: #eee; font-family: system-ui, sans-serif; }
    #remoteVideo { width: 100vw; height: 100vh; object-fit: contain; background: #000; display: block; }
    #status { position: fixed; left: 12px; bottom: 12px; padding: 6px 8px; background: rgba(0,0,0,.65); border-radius: 4px; font-size: 13px; }
    #connect { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 10px 14px; font-size: 15px; }
  </style>
</head>
<body>
  <video id="remoteVideo" autoplay playsinline muted controls></video>
  <button id="connect">Connect</button>
  <div id="status">Waiting for FSDS stream</div>
  <script src="/player.js"></script>
</body>
</html>
`;
}

function playerJs() {
  return `"use strict";
const video = document.getElementById("remoteVideo");
const statusEl = document.getElementById("status");
const connectButton = document.getElementById("connect");
let ws = null;
let pc = null;
let dataChannel = null;
let receivedConfig = false;
let streamerReady = false;
let offerSent = false;
const pendingCandidates = [];

function setStatus(text) {
  statusEl.textContent = text;
}

function wsUrl() {
  const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
  return scheme + "//" + window.location.host + "/player";
}

async function flushCandidates() {
  while (pendingCandidates.length && pc && pc.remoteDescription) {
    await pc.addIceCandidate(pendingCandidates.shift());
  }
}

async function handleCandidate(candidate) {
  if (!candidate || !pc) return;
  if (!pc.remoteDescription) {
    pendingCandidates.push(candidate);
    return;
  }
  await pc.addIceCandidate(candidate);
}

function send(message) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

async function createPeerConnection() {
  if (pc) {
    return;
  }
  pc = new RTCPeerConnection(${JSON.stringify(peerConnectionOptions)});
  dataChannel = pc.createDataChannel("cirrus");
  dataChannel.onopen = () => setStatus("Connected");
  pc.ontrack = (event) => {
    video.srcObject = event.streams[0];
    video.play().catch(() => {});
  };
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      send({ type: "iceCandidate", candidate: event.candidate });
    }
  };
  pc.onconnectionstatechange = () => setStatus("WebRTC " + pc.connectionState);
  pc.oniceconnectionstatechange = () => setStatus("ICE " + pc.iceConnectionState);
}

async function sendOffer() {
  if (!pc || offerSent || !streamerReady || !receivedConfig) {
    return;
  }
  // UE 4.27 Pixel Streaming expects the receive-only offer shape.
  // Explicit transceivers push Chrome toward an incompatible SDP shape that
  // causes the simulator's WebRTC stack to churn and crash on connect.
  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
  await pc.setLocalDescription(offer);
  send({ type: "offer", sdp: offer.sdp });
  offerSent = true;
}

async function connect() {
  receivedConfig = false;
  streamerReady = false;
  offerSent = false;
  dataChannel = null;
  if (pc) {
    try {
      pc.close();
    } catch (_) {
      // Ignore close errors during reconnect cleanup.
    }
    pc = null;
  }
  connectButton.hidden = true;
  setStatus("Connecting to signalling");
  ws = new WebSocket(wsUrl());
  ws.onopen = async () => {
    setStatus("Waiting for streamer");
  };
  ws.onclose = () => {
    setStatus("Signalling disconnected");
    connectButton.hidden = false;
    receivedConfig = false;
    streamerReady = false;
    offerSent = false;
    pc = null;
    dataChannel = null;
  };
  ws.onerror = () => setStatus("Signalling error");
  ws.onmessage = async (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "config") {
      receivedConfig = true;
      await createPeerConnection();
      await sendOffer();
      return;
    }
    if (message.type === "answer") {
      await pc.setRemoteDescription({ type: "answer", sdp: message.sdp });
      await flushCandidates();
    } else if (message.type === "offer") {
      await pc.setRemoteDescription({ type: "offer", sdp: message.sdp });
      await flushCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      send({ type: "answer", sdp: answer.sdp });
    } else if (message.type === "iceCandidate") {
      await handleCandidate(message.candidate);
    } else if (message.type === "streamerDisconnected") {
      streamerReady = false;
      setStatus("Streamer disconnected");
    } else if (message.type === "streamerConnected") {
      streamerReady = true;
      setStatus("Streamer connected");
      await createPeerConnection();
      await sendOffer();
    } else if (message.type === "error") {
      setStatus(message.message || "Pixel Streaming error");
    }
  };
}

connectButton.addEventListener("click", connect);
setStatus("Click Connect when FSDS is ready");
`;
}

const httpServer = http.createServer((req, res) => {
  if (!authorized(req)) {
    res.writeHead(401, { "WWW-Authenticate": "Basic realm=\"fsds\"" });
    res.end("authentication required\n");
    return;
  }

  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      status: "ok",
      streamer: streamerStatus(),
      players: players.size,
      httpPort,
      streamerPort,
    }) + "\n");
    return;
  }

  if (req.url === "/player.js") {
    res.writeHead(200, { "content-type": "application/javascript" });
    res.end(playerJs());
    return;
  }

  res.writeHead(200, { "content-type": "text/html" });
  res.end(playerHtml());
});

const playerServer = new WebSocketServer({ noServer: true });
httpServer.on("upgrade", (req, socket, head) => {
  if (!authorized(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  playerServer.handleUpgrade(req, socket, head, (ws) => {
    playerServer.emit("connection", ws, req);
  });
});

playerServer.on("connection", (ws) => {
  const playerId = nextPlayerId++;
  players.set(playerId, ws);
  console.log(`SIGNALLING_PLAYER_CONNECTED: id=${playerId}`);

  if (!streamer || streamer.readyState !== streamer.OPEN) {
    sendJson(ws, { type: "error", message: "FSDS streamer is not connected yet" });
  } else {
    sendJson(ws, { type: "config", peerConnectionOptions });
    sendJson(ws, { type: "streamerConnected" });
    sendJson(streamer, { type: "playerConnected", playerId, dataChannel: true, sfu: false });
  }

  ws.on("message", (data) => {
    const message = parseMessage(data, `player-${playerId}`);
    if (!message || !streamer || streamer.readyState !== streamer.OPEN) return;
    if (["offer", "answer", "iceCandidate", "stats"].includes(message.type)) {
      message.playerId = playerId;
      if (typeof message.sdp === "string") {
        message.sdp = sanitizeSdp(message.sdp);
      }
      sendJson(streamer, message);
    }
  });

  ws.on("close", () => {
    players.delete(playerId);
    console.log(`SIGNALLING_PLAYER_DISCONNECTED: id=${playerId}`);
    sendJson(streamer, { type: "playerDisconnected", playerId });
  });
});

const streamerServer = new WebSocketServer({ host: bind, port: streamerPort });
  streamerServer.on("connection", (ws, req) => {
  if (streamer && streamer.readyState === streamer.OPEN) {
    ws.close(1013, "streamer already connected");
    return;
  }
  streamer = ws;
  console.log(`SIGNALLING_STREAMER_CONNECTED: remote=${req.socket.remoteAddress}`);
  for (const [playerId, player] of players) {
    sendJson(player, { type: "config", peerConnectionOptions });
    sendJson(player, { type: "streamerConnected" });
    sendJson(ws, { type: "playerConnected", playerId, dataChannel: true, sfu: false });
  }

  ws.on("message", (data) => {
    const message = parseMessage(data, "streamer");
    if (!message) return;
    if (message.type === "disconnectPlayer" && players.has(message.playerId)) {
      players.get(message.playerId).close(4000, message.reason || "streamer requested disconnect");
      return;
    }
    if (message.playerId && players.has(message.playerId)) {
      if (typeof message.sdp === "string") {
        message.sdp = sanitizeSdp(message.sdp);
      }
      sendJson(players.get(message.playerId), message);
      return;
    }
    for (const player of players.values()) {
      if (typeof message.sdp === "string") {
        message.sdp = sanitizeSdp(message.sdp);
      }
      sendJson(player, message);
    }
  });

  ws.on("close", () => {
    if (streamer === ws) streamer = null;
    console.log("SIGNALLING_STREAMER_DISCONNECTED");
    for (const player of players.values()) {
      sendJson(player, { type: "streamerDisconnected" });
    }
  });
});

httpServer.listen(httpPort, bind, () => {
  console.log(`SIGNALLING_READY: bind=${bind} http_port=${httpPort} streamer_port=${streamerPort}`);
});
