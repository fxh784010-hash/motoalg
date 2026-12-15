# FX MOTO ALGERIA — Dedicated Node.js Multiplayer Server (Render)

This standalone backend handles real-time Socket.IO multiplayer matchmaking (`2P` & `4P`), private rooms, countdowns, compact `20 Hz` state synchronization, anti-cheat distance/speed clamping, and reconnection recovery for **FX MOTO ALGERIA**.

## 1. Local Testing

```bash
cd server-multiplayer
npm install
npm test
npm run dev
```

Health check: `http://localhost:3001/health`

## 2. Deploy to Render

1. Push this repository (including `server-multiplayer/`) to GitHub.
2. In **Render Dashboard**, choose **New + -> Web Service** (or **Blueprint** using `server-multiplayer/render.yaml`).
3. Configure:
   - **Root Directory**: `server-multiplayer`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
4. Set environment variable `CLIENT_ORIGINS` to your deployed frontend origin (or `*` while testing).
5. Copy your live Render URL (for example `https://fx-moto-algeria-multiplayer.onrender.com`).

## 3. Connect the Game Client

- Either set `VITE_MULTIPLAYER_SERVER_URL="https://your-service.onrender.com"` in your frontend environment, **or**
- Open **ONLINE** in the game's title screen, paste your Render URL, and click **Connect to Server**.
- Test with **two separate devices or browser sessions** entering the same room or 2P matchmaking queue.
