# Deploy Pop Quiz Live — Free Options

This app is **zero-dependency** (no `npm install`, no database to set up). It runs on
any machine with Node.js 18+. Below are the best free ways to deploy, from simplest
(in-person event) to fully public (free cloud).

> **🏆 Top recommendation: Render (Option B)** — free, no credit card, runs your
> Node app as-is with an environment-variables UI for your host code, and auto-HTTPS.
> Oracle (Option C) also works but requires a card at signup.

---

## Option A — Laptop + Same Wi-Fi (simplest, for in-room events)

No cloud, no cost, lowest latency. Best when everyone is in the same room.

1. On the host machine, open a terminal and go into the folder:
   ```bash
   cd popquiz
   node server.js
   ```
   You'll see: `Pop Quiz Live running on http://0.0.0.0:3000`

2. Find your laptop's **local IP** (on the same Wi-Fi as everyone):
   - **Windows:** Command Prompt → `ipconfig` → the **IPv4 Address** (e.g. `192.168.1.45`)
   - **Mac:** hold `Option` and click the Wi-Fi icon → the IP (e.g. `192.168.1.45`)
   - **Linux:** `hostname -I`

3. The **join link** (click Generate live link in the admin console) becomes:
   ```
   http://192.168.1.45:3000/
   ```
   Send that to everyone in the room. They sign up and play on the same Wi-Fi.

> ✅ Free, instant, no setup. ✅ Best for a single room.
> ⚠️ Only people on that Wi-Fi can join.

---

## Option B — Render Free Tier (⭐ best free public deployment, no card)

**This is the recommended public deployment.** Render runs your Node server as a real
process (SSE, live state, and the timer all work), gives you an environment-variables
UI for your host code, and gives you a free `https://` link. **No credit card needed.**

### 1. Put the app on GitHub
Render connects to GitHub. Create a free GitHub account, make a new repo, and upload
the `popquiz` folder (or `git init` + `git push` if you know Git). The repo must
contain: `server.js`, `public/`, `package.json`, and `render.yaml`.

### 2. Connect to Render
1. Go to [render.com](https://render.com) → sign up (no card) → **New → Web Service**.
2. Connect your GitHub repo and select the `popquiz` repo.
3. Render reads `render.yaml` and auto-detects Node. It runs your `start` script
   (`node server.js`) with zero build steps (the app has no dependencies).

### 3. Set your host code (environment variables)
In the Render dashboard → your Web Service → **Settings → Environment**, set:
```
ADMIN_CODE = YourSecretHostCode
```
(Override the `EVENT2026` default in `render.yaml`.) This is the env-var UI that
makes Render a good fit — no code or config file changes needed.

### 4. Deploy & get your link
Render builds and deploys automatically. You get a URL like:
```
https://popquiz-xyz.onrender.com
```
Open `https://popquiz-xyz.onrender.com/admin`, log in with your host code, click
**Generate live link**, and share it.

> ✅ Free, no card, real Node process, auto-HTTPS, env-var UI.
> ⚠️ Free tier sleeps after 15 min of no traffic — but during a live quiz the open
> SSE streams on every phone keep it continuously active, so it stays awake mid-event.
> The only cold start is if you open the link after it's been idle (first load ~30–50s).

---

## Option C — Oracle Cloud Free Tier (needs a card)

Oracle gives an **always-free** ARM virtual machine (4 cores, 24 GB RAM). It's the
most powerful free option, but **signup requires a credit card** for verification.
Use this only if Render's sleep behavior bothers you and you're okay adding a card.

### 1. Sign up for Oracle Cloud
Go to [cloud.oracle.com](https://cloud.oracle.com) → sign up → use the **Always Free**
ARM Ampere shape (A.I. Ampere VM, 4 cores / 24 GB — free forever). **A card is
required for signup verification.**

### 2. Connect to your server
Once the instance is running, connect via SSH (use the private key you created):
```bash
ssh -i your-key.pem opc@YOUR_SERVER_PUBLIC_IP
```

### 3. Install Node.js on the server
```bash
sudo apt update
sudo apt install -y nodejs npm
# If the distro's Node is old, use NodeSource for Node 20:
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # should print v20.x
```

### 4. Copy your app to the server
**On your local machine, zip the app:**
```bash
cd popquiz
zip -r popquiz.zip . -x "*.log" -x "data/*"
```
Then on the server:
```bash
sudo apt install -y unzip
unzip popquiz.zip -d /opt/popquiz
cd /opt/popquiz
```

### 5. Run it as a background service (so it stays on + restarts on reboot)
```bash
sudo tee /etc/systemd/system/popquiz.service > /dev/null <<'EOF'
[Unit]
Description=Pop Quiz Live
After=network.target

[Service]
WorkingDirectory=/opt/popquiz
Environment=ADMIN_CODE=YourSecretHostCode
Environment=PORT=3000
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable popquiz
sudo systemctl start popquiz
sudo systemctl status popquiz   # should say "active (running)"
```

### 6. Open the port
```bash
sudo ufw allow 3000/tcp      # or your firewall's equivalent
```

### 7. Your public link
```bash
curl ifconfig.me
```
Your join link is:
```
http://YOUR_PUBLIC_IP:3000/
```
Open `/admin` there, log in with your host code, click **Generate live link**, and share it.

> ✅ Always free, public, survives reboots, no sleep. ⚠️ Card required at signup.

---

## Before any public deploy: change your host code

Never leave the default `EVENT2026` on a public server. Set your own:

- **Laptop / Oracle:** set `ADMIN_CODE=...` in the environment (see the systemd
  service above, or `ADMIN_CODE=Secret node server.js`).
- **Render:** add `ADMIN_CODE` as an env var in the dashboard (Settings → Environment).

Then log into `/admin` with your new code.

---

## Files you need

Everything is in the `popquiz/` folder. To move it anywhere, just copy/zip the whole
folder. The only files that matter at runtime:

| File | Purpose |
|---|---|
| `server.js` | The Node server (API, SSE, scoring, static files) |
| `public/` | All the web pages (HTML, CSS, JS, intro) |
| `data/db.json` | Auto-created on first run — stores players & scores |
| `package.json` | Defines the `npm start` script |
| `render.yaml` | Render deployment config (Option B) |

`package.json` has **no dependencies**, so you don't even need `npm install` — just
`node server.js`.

## Quick verify after deploy

Once it's running, open the URL and confirm:
- `/` loads and the **FASCO AUTOMATION → MOREGROW POP QUIZ** intro plays.
- `/admin` logs in with your host code.
- A second browser tab to `/` can sign up and see only its own board.
- Dropping a question in `/admin` appears instantly on the player's `/play` tab.
