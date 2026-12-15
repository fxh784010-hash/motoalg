import http from 'node:http';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { Server } from 'socket.io';
import { type MatchSize, MP_EVENTS } from './protocol.js';
import { MultiplayerRoomManager } from './rooms.js';

const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGINS = (process.env.CLIENT_ORIGINS || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();
app.use(
  cors({
    origin: CLIENT_ORIGINS.includes('*') ? true : CLIENT_ORIGINS,
  })
);

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'fx-moto-algeria-multiplayer',
    uptimeSec: Math.round(process.uptime()),
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: CLIENT_ORIGINS.includes('*') ? true : CLIENT_ORIGINS,
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
});

const manager = new MultiplayerRoomManager();

function emitQueueStatus(mode: MatchSize): void {
  const queuedIds = manager.getQueuePlayerIds(mode);
  for (const pid of queuedIds) {
    const sid = manager.getSocketId(pid);
    if (!sid) continue;
    io.to(sid).emit(MP_EVENTS.MATCHMAKING_STATUS, {
      searching: true,
      mode,
      queuedCount: queuedIds.length,
      neededCount: mode,
    });
  }
}

io.on('connection', (socket) => {
  socket.on(MP_EVENTS.PLAYER_HELLO, (payload = {}) => {
    const { session, activeRoom } = manager.handleHello(socket.id, payload);
    if (activeRoom) {
      void socket.join(activeRoom.roomCode);
      io.to(activeRoom.roomCode).emit(MP_EVENTS.ROOM_STATE, activeRoom);
    }
    socket.emit(MP_EVENTS.SESSION_WELCOME, {
      playerId: session.playerId,
      sessionToken: session.sessionToken,
      nickname: session.nickname,
      serverTimeMs: Date.now(),
      activeRoom,
    });
    if (activeRoom?.phase === 'finished') {
      const standings = manager.getRoomResults(activeRoom.roomCode);
      if (standings) {
        socket.emit(MP_EVENTS.RACE_RESULTS, {
          roomCode: activeRoom.roomCode,
          standings,
        });
      }
    }
  });

  socket.on(MP_EVENTS.MATCHMAKING_JOIN, (payload: { mode?: MatchSize; bikeId?: unknown; riderStyle?: unknown; nickname?: unknown } = {}) => {
    const mode: MatchSize = payload.mode === 4 ? 4 : 2;
    const res = manager.joinMatchmaking(
      socket.id,
      mode,
      payload.bikeId,
      payload.riderStyle,
      payload.nickname
    );
    if (res.error) {
      socket.emit(MP_EVENTS.ROOM_ERROR, { code: 'MATCHMAKING_ERR', message: res.error });
      return;
    }
    if (res.matchedRoom) {
      for (const p of res.matchedRoom.players) {
        const sid = manager.getSocketId(p.playerId);
        if (sid) {
          const s = io.sockets.sockets.get(sid);
          void s?.join(res.matchedRoom.roomCode);
          io.to(sid).emit(MP_EVENTS.MATCHMAKING_STATUS, {
            searching: false,
            mode: null,
            queuedCount: 0,
            neededCount: 0,
          });
        }
      }
      io.to(res.matchedRoom.roomCode).emit(MP_EVENTS.ROOM_STATE, res.matchedRoom);
    } else if (res.queuedMode) {
      emitQueueStatus(res.queuedMode);
    }
  });

  socket.on(MP_EVENTS.MATCHMAKING_LEAVE, () => {
    const session = manager.getSessionBySocket(socket.id);
    if (!session) return;
    const removedMode = manager.removeFromQueues(session.playerId);
    socket.emit(MP_EVENTS.MATCHMAKING_STATUS, {
      searching: false,
      mode: null,
      queuedCount: 0,
      neededCount: 0,
    });
    if (removedMode) emitQueueStatus(removedMode);
  });

  socket.on(MP_EVENTS.ROOM_CREATE, (payload: { maxPlayers?: MatchSize; bikeId?: unknown; riderStyle?: unknown; nickname?: unknown } = {}) => {
    const maxPlayers: MatchSize = payload.maxPlayers === 4 ? 4 : 2;
    const res = manager.createRoom(
      socket.id,
      maxPlayers,
      payload.bikeId,
      payload.riderStyle,
      payload.nickname
    );
    if (res.error || !res.room) {
      socket.emit(MP_EVENTS.ROOM_ERROR, { code: 'ROOM_CREATE_ERR', message: res.error || 'Failed to create room.' });
      return;
    }
    void socket.join(res.room.roomCode);
    socket.emit(MP_EVENTS.ROOM_STATE, res.room);
  });

  socket.on(MP_EVENTS.ROOM_JOIN, (payload: { roomCode?: string; bikeId?: unknown; riderStyle?: unknown; nickname?: unknown } = {}) => {
    const res = manager.joinRoom(
      socket.id,
      payload.roomCode,
      payload.bikeId,
      payload.riderStyle,
      payload.nickname
    );
    if (res.error || !res.room) {
      socket.emit(MP_EVENTS.ROOM_ERROR, { code: 'ROOM_JOIN_ERR', message: res.error || 'Failed to join room.' });
      return;
    }
    void socket.join(res.room.roomCode);
    io.to(res.room.roomCode).emit(MP_EVENTS.ROOM_STATE, res.room);
  });

  socket.on(MP_EVENTS.ROOM_LEAVE, () => {
    const { roomCode, roomSnapshot } = manager.leaveRoom(socket.id);
    if (roomCode) {
      void socket.leave(roomCode);
      if (roomSnapshot) {
        io.to(roomCode).emit(MP_EVENTS.ROOM_STATE, roomSnapshot);
      }
    }
  });

  socket.on(MP_EVENTS.ROOM_READY, (payload: { ready?: boolean } = {}) => {
    const res = manager.setReady(socket.id, Boolean(payload.ready));
    if (res.error || !res.room) {
      socket.emit(MP_EVENTS.ROOM_ERROR, { code: 'ROOM_READY_ERR', message: res.error || 'Cannot set ready.' });
      return;
    }
    io.to(res.room.roomCode).emit(MP_EVENTS.ROOM_STATE, res.room);
  });

  socket.on(MP_EVENTS.ROOM_BIKE, (payload: { bikeId?: unknown; riderStyle?: unknown } = {}) => {
    const res = manager.updateBikeAppearance(socket.id, payload.bikeId, payload.riderStyle);
    if (res.error || !res.room) {
      socket.emit(MP_EVENTS.ROOM_ERROR, { code: 'ROOM_BIKE_ERR', message: res.error || 'Cannot update bike.' });
      return;
    }
    io.to(res.room.roomCode).emit(MP_EVENTS.ROOM_STATE, res.room);
  });

  socket.on(MP_EVENTS.ROOM_RESYNC, () => {
    const session = manager.getSessionBySocket(socket.id);
    if (!session?.roomCode) return;
    const snap = manager.getRoomSnapshot(session.roomCode);
    if (snap) {
      void socket.join(snap.roomCode);
      socket.emit(MP_EVENTS.ROOM_STATE, snap);
      if (snap.phase === 'finished') {
        const standings = manager.getRoomResults(snap.roomCode);
        if (standings) {
          socket.emit(MP_EVENTS.RACE_RESULTS, {
            roomCode: snap.roomCode,
            standings,
          });
        }
      }
    }
  });

  socket.on(MP_EVENTS.RACE_STATE, (motion) => {
    manager.applyMotionUpdate(socket.id, motion);
  });

  socket.on(MP_EVENTS.RACE_FINISH_CLAIM, (payload = {}) => {
    const finished = manager.handleFinishClaim(socket.id, payload);
    if (finished) {
      io.to(finished.roomCode).emit(MP_EVENTS.RACE_RESULTS, {
        roomCode: finished.roomCode,
        standings: finished.results,
      });
    }
  });

  socket.on('disconnect', () => {
    const { affectedRoomCode, queueModeChanged } = manager.handleDisconnect(socket.id);
    if (queueModeChanged) emitQueueStatus(queueModeChanged);
    if (affectedRoomCode) {
      const snap = manager.getRoomSnapshot(affectedRoomCode);
      if (snap) io.to(affectedRoomCode).emit(MP_EVENTS.ROOM_STATE, snap);
    }
  });
});

// 20 Hz server broadcast tick for active rooms + countdown + disconnect cleanup
setInterval(() => {
  const tickResult = manager.stepRooms(Date.now());
  for (const c of tickResult.countdownUpdates) {
    io.to(c.roomCode).emit(MP_EVENTS.RACE_COUNTDOWN, c);
  }
  for (const s of tickResult.startedRooms) {
    io.to(s.roomCode).emit(MP_EVENTS.RACE_START, s);
  }
  for (const snap of tickResult.snapshots) {
    io.to(snap.roomCode).emit(MP_EVENTS.RACE_SNAPSHOT, {
      serverTimeMs: snap.serverTimeMs,
      tick: snap.tick,
      racers: snap.racers,
    });
  }
  for (const fin of tickResult.finishedRooms) {
    io.to(fin.roomCode).emit(MP_EVENTS.RACE_RESULTS, fin);
  }
  for (const lobby of tickResult.updatedLobbyRooms) {
    io.to(lobby.roomCode).emit(MP_EVENTS.ROOM_STATE, lobby);
  }
}, 50);

server.listen(PORT, () => {
  console.log(`FX MOTO ALGERIA Multiplayer Server listening on port ${PORT}`);
});
