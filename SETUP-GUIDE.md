# Set Up a New Repo & Deploy to Render — Step by Step

This guide walks you through creating a **brand-new GitHub repo** with the **correct
folder structure** (the `public/` folder is the key), then deploying to Render for free
with no credit card.

> ⚠️ **The #1 mistake that causes the build error** is putting the website files at the
> repo root instead of inside a `public/` folder. Follow the folder structure exactly.

---

## The folder structure you MUST have

Before anything else, understand the layout. The repo root must look like this:

```
popquiz/                          ← repo root
├── server.js                     ← stays at root
├── package.json                  ← stays at root
├── Dockerfile                    ← stays at root
├── render.yaml                   ← stays at root
├── .dockerignore                 ← stays at root
├── DEPLOY.md                     ← stays at root (optional)
└── public/                       ← THIS FOLDER MUST EXIST
    ├── index.html
    ├── landing.js
    ├── styles.css
    ├── common.js
    ├── intro.js
    ├── favicon.svg
    ├── play.html
    ├── play.js
    ├── admin.html
    ├── admin.js
    ├── screen.html
    └── screen.js
```

**Root files** (11): `server.js`, `package.json`, `Dockerfile`, `render.yaml`, `.dockerignore`, `DEPLOY.md`, `README.md`, `load-test.js`, `smoke-test.js`, `tier-test.js`, `worker.js`, `wrangler.toml`

**Inside `public/`** (12): `index.html`, `landing.js`, `styles.css`, `common.js`, `intro.js`, `favicon.svg`, `play.html`, `play.js`, `admin.html`, `admin.js`, `screen.html`, `screen.js`

---

## Step 1 — Get the files on your computer

1. Download **`popquiz-website.zip`** (the file I gave you earlier).
2. **Extract** it. You get a folder called `popquiz`.
3. **Verify the structure** before going further. Open the `popquiz` folder and confirm:
   - `server.js`, `package.json`, `Dockerfile`, `render.yaml` are at the **top level**.
   - There is a folder called **`public`**, and inside it are the 12 website files.

   If `public` is missing or the website files are at the top level, **stop** — the zip
   didn't extract right. Re-download and re-extract.

## Step 2 — Create a new GitHub repo

1. Go to [github.com](https://github.com) and sign in (or sign up — free).
2. Click the **`+`** (New repository) in the top-right.
3. Fill in:
   - **Repository name:** `MoreGrowPopQuiz` (or whatever you like)
   - **Visibility:** Public
   - Leave "Add a README", ".gitignore", and "license" **unchecked** (you have your own files).
4. Click **Create repository**.

## Step 3 — Upload the files to the new repo

You have two options. **Option A (Git) is more reliable** because it preserves the
`public/` folder exactly.

### Option A — Upload via Git (recommended)

On your computer, open a terminal **inside the `popquiz` folder**:

```bash
cd popquiz

# Initialize git and push everything up
git init
git add .
git commit -m "Initial commit - pop quiz app"

# Push to your new repo (replace with your repo URL)
git remote add origin https://github.com/YOUR-USERNAME/MoreGrowPopQuiz.git
git branch -M main
git push -u origin main
```

When prompted, enter your **GitHub username** and **password** (or a personal access token).

### Option B — Upload via GitHub web interface

1. Go to your new repo on GitHub.
2. Click **`Add file` → `Upload files`**.
3. **Drag the entire `popquiz` folder** into the upload area. GitHub will upload all
   files and **preserve the `public/` folder structure**.
4. Click **Commit changes**.

> ⚠️ If you upload file-by-file and accidentally put the website files at the root,
> you'll get the same build error. Always upload the **whole folder** so `public/`
> stays intact.

## Step 4 — Verify the structure on GitHub

After uploading, open your repo on GitHub and confirm:

1. At the **root**, you see: `server.js`, `package.json`, `Dockerfile`, `render.yaml`, `.dockerignore`.
2. There is a **`public`** folder listed.
3. Click into `public` — you should see the 12 website files.

✅ If `public` is there with the files inside → you're ready.
❌ If the website files are at the root with no `public` folder → delete them and re-upload correctly (Step 3, Option A).

## Step 5 — Connect to Render

1. Go to [render.com](https://render.com) and sign up (**no credit card**).
2. Click **New → Web Service**.
3. Under **Source**, select **GitHub** and pick your new repo (`MoreGrowPopQuiz`).
4. Render will read `render.yaml` and auto-detect the Node setup. It should show:
   - Runtime: **Node**
   - Start command: `node server.js`
   - Build command: none (no dependencies)
5. Click **Create Web Service**. Render builds and deploys.

## Step 6 — Set your host code (environment variable)

This is the env-var step:

1. In the Render dashboard, click your Web Service.
2. Go to **Settings → Environment**.
3. Add a variable:
   - **Key:** `ADMIN_CODE`
   - **Value:** `YourSecretHostCode` (pick something only you know — not `EVENT2026`)
4. Click **Save**. Render redeploys with the new variable.

## Step 7 — Get your link & test

1. Wait for the deployment to finish (status: **Live**).
2. Copy your URL, e.g. `https://moregrowpopquiz-xxxxx.onrender.com`.
3. Open `https://your-url/admin` in a browser.
4. Log in with your host code.
5. Click **🎯 Generate live link** — that's your shareable link.
6. Open the link in a second tab — you should see the **FASCO AUTOMATION → MOREGROW POP QUIZ** intro, then the sign-up page.

## Step 8 — Quick sanity check

- ✅ The intro plays on `/` and `/admin`.
- ✅ You can sign up on `/` and land on `/play`.
- ✅ Dropping a question in `/admin` appears instantly on the `/play` tab.
- ✅ Each player sees **only their own board**.

---

## If the build fails again

Check these, in order:

1. **Is there a `public` folder in the repo?** If not, the structure is wrong — go back to Step 3/4.
2. **Are the website files inside `public/`, not at the root?** If they're at the root, move them into `public/` and push again.
3. **Is `render.yaml` at the repo root?** It must be, so Render uses the Node route.
4. **Build context size** — in the Render logs, look for `transferring context:`. If it's ~17 kB, `public` is missing. If it's ~90 kB+, `public` is included and the build should succeed.

## Remember

- **Host code:** always set your own `ADMIN_CODE` before going live.
- **No `npm install` needed** — the app has zero dependencies.
- **Free tier sleeps after 15 min idle**, but during a live quiz the open connections keep it awake.
