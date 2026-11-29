# Gaadi Kahan Hai?

Voice-first dispatch for small construction-material businesses in India: the owner speaks
orders, truck assignments, bills and dispatch updates in Hindi/Hinglish with the Wispr Flow app,
and the app creates the records, bills and messages. **Works fully without any API keys.**

## Run with Docker (judges)

```bash
docker compose up --build
```

Then open http://localhost:3000. No `.env` file or keys are needed.

## Developer setup (teammates)

1. Install [nvm](https://github.com/nvm-sh/nvm) (macOS/Linux) or
   [nvm-windows](https://github.com/coreybutler/nvm-windows) (Windows), and
   [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Clone the repo:
   ```bash
   git clone https://github.com/Anya-Gupta-05/Gaadi-Kahan-Hai-.git gaadi-kahan-hai && cd gaadi-kahan-hai
   ```
3. Use the pinned Node version:
   ```bash
   nvm install && nvm use        # Node 22 from .nvmrc
   ```
   On nvm-windows, which does not read `.nvmrc`, run `nvm install 22` and `nvm use 22`.
4. Install exact package versions:
   ```bash
   npm ci                        # exact versions from package-lock.json
   ```
5. Check your environment matches:
   ```bash
   npm run lock:check            # must print all PASS
   ```
6. Start the dev server:
   ```bash
   npm run dev                   # http://localhost:3000
   ```

Other commands: `npm run lint`, `npm test`, `npm run build`.

## Adding a package

```bash
npm install <pkg>               # exact version is saved automatically (.npmrc save-exact)
npm run lock:write              # update requirements.lock
```

Then commit `package.json`, `package-lock.json` and `requirements.lock` together.
`requirements.lock` is a readable summary of the environment; `package-lock.json` is what
`npm ci` actually installs from.

## Try it with Wispr Flow

Coming in Phase 4.
