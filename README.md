# PCS: Personal Cloud Storage

Reach the disks and folders of your own computers from anywhere — browser, phone or TV — without
opening ports on your router.

- **Backend** (`backend/`, NestJS + PostgreSQL): accounts, sign-in sessions, pairing, sharing, uploads, and
  a built-in WebSocket **relay** to the computers.
- **Agent** (`client-service/`, Node): runs on each computer, connects out to the relay and serves its
  shared disks and folders (listing, streaming, previews, file operations, uploads).
- **App** (`frontend/`, Expo / React Native): one codebase for the web, Android, iOS and Android TV.

## Running it locally

```bash
npm install
npm run db              # local Postgres (data in .local/pgdata), no install or admin rights needed
npm run dev:backend     # API + relay on :3001; applies pending migrations on startup
npm run dev:frontend    # web app on :19006; sign up, then add a computer
npm run agent           # only on other computers: prints a pairing code (the server's own computer needs none)
```

Settings and details: [CURRENT_PROJECT_STATUS.md](CURRENT_PROJECT_STATUS.md) ("Running it locally").

## Phone and TV apps

Built with EAS: see [docs/MOBILE_BUILDS.md](docs/MOBILE_BUILDS.md) (Android, iOS, Android TV / Google TV)
and [docs/IOS_BUILD.md](docs/IOS_BUILD.md) (free Xcode build).

## Tests

```bash
cd backend && npx jest           # backend unit + integration
cd client-service && npx jest    # agent
cd frontend && npx jest          # app
npm run e2e:smoke                # real Postgres + backend + agent, end to end
```

## Documentation

- [CURRENT_PROJECT_STATUS.md](CURRENT_PROJECT_STATUS.md): what works, test status, remaining work
- [docs/AI_AGENT_CONTEXT.md](docs/AI_AGENT_CONTEXT.md): architecture, protocol, API, codebase map, change log
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/MOBILE_BUILDS.md](docs/MOBILE_BUILDS.md), [docs/IOS_BUILD.md](docs/IOS_BUILD.md)

## License

MIT
