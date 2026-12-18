# @reed-io/dsh-workspace-move

**English** · [简体中文](README.md)

Move a DeepSeek Harness workspace — the folder itself, everything inside it, the
workspaces registered inside it, and the sessions stored for it — to another
place on disk, from the workspace menu. It behaves like `mv`: one target path, one
atomic result. Changing the folder name renames the workspace at the same time.

## What a move carries

| Carried with the workspace | How |
| --- | --- |
| The workspace folder and its whole tree | One rename on the same volume; copy, verify, then delete the source across volumes. |
| Workspaces registered inside that folder | Their registered paths are rewritten to follow the folder. Registrations, titles and session lists are kept. |
| Sessions listed in the workspace | Each session log moves to the destination project directory and its stored `cwd` header is rewritten in place, so history and titles are kept byte for byte. |
| The workspace title | Only when the moving folder also renames the workspace and the title was still the folder name. |

Nothing else moves. The source folder is deleted only when the move emptied it,
and its parent folder is never touched.

## Use it

Right-click a workspace in the sidebar (or use its `…` button) and choose
**Move workspace…**. Pick the destination folder in the built-in browser, type
the folder name the workspace should have there, check the resulting location,
and confirm.

Use **↑** before the address bar to go up. At a filesystem root it opens
**All drives**; choose a drive to continue browsing.
You can also enter a full destination-parent path in the address bar and press Enter
or **Go**. Wait for the folder and final-location preview to load before choosing
**Move**. Directories come from the machine running the Harness host.

A move is refused, with a reason, when:

- a workspace folder already exists at the destination — pick another name;
- the destination is inside the workspace, or the workspace is inside the
  destination's own path;
- any of the sessions still has work running — stop them first;
- the name is not a legal folder name on this platform.

After a successful move the toast offers **Undo**, and the workspace menu offers
**Undo last move** while the move is still the most recent one of this run. Undo
is kept in memory only: it lasts until DeepSeek Harness restarts.

A move either completes or fails as a whole. If any step fails, the plugin rolls
back the folder, the registrations and every session it had already touched, and
reports the failure.

## Agent tool

The same engine is one tool, so an agent can do it too:

```text
move_workspace(workspaceId, targetParent, folderName?)
```

`folderName` defaults to the current folder name. The tool reports the final
destination, how many sessions and nested workspaces came along, and whether the
move can still be undone.

## Behaviour notes

- The move runs in the Host process, which owns both the workspace registry and
  the session store; the browser only drives it.
- Sessions are rewritten in place: only the compressed header frame carrying
  `cwd` is re-encoded, every event frame is copied byte for byte.
- A moved session is re-attached to its workspace after its log has landed at the
  new path, so the workspace keeps its session order.
- Running DeepSeek Harness does not need a restart after a move for the moved
  sessions to be usable; a session that is itself currently running cannot be
  moved, which the running-work check enforces.

## Platforms

Windows, macOS and Linux run the same code path (CI runs one suite on all three),
and the behaviour follows the filesystem the plugin actually finds itself on:

| Case | Behaviour |
| --- | --- |
| Same volume | `rename`, atomic, links and modes stay as they were |
| Across volumes / devices | copy → verify entry by entry (name, kind, size, link text) → delete the source; any mismatch rolls the whole move back |
| Volume case sensitivity | probed at run time, so a case-only rename (`proj` → `Proj`) works on both kinds of volume |
| Symbolic links | moved as links: never followed, never expanded; the copy branch recreates them and compares the link text, so dangling links stay dangling |
| Executable bits | preserved by the copy branch |
| Folder-name rules | Windows refuses `\ : * ? " < > \|`, reserved device names, trailing dots and spaces; POSIX only refuses `/` and control characters |
| File-name encoding | taken as the filesystem stores it, with no extra normalisation or case rewriting |

## Requirements

- DeepSeek Harness `>=0.2.0-rc.1 <0.3.0-0` or `^0.3.0-rc.1` (the 0.3.x line)
- Node `^22.19.0 || >=24.0.0`
- Verified against `0.2.2-rc.3` and `0.3.0-rc.1`: unit and end-to-end suites pass,
  and the real-host chain (`test/chain.mjs`) drove an actual `dsh web` host on both
  lines; CI runs the 0.3.0-rc.1 chain.
- Host and browser on the same machine: the destination dialog talks to the Host
  over a loopback-only route. Running the `web` profile inside WSL satisfies this
  with WSL mirrored networking (`networkingMode=mirrored`).

## Install

Requires a running DeepSeek Harness. Replace `desktop` with the profile you use
(`web`, `desktop`, …).

```bash
dsh plugin --profile desktop add @reed-io/dsh-workspace-move@latest
```

Or add the bundle to a profile's `dsh.profile.bundles` and restart DeepSeek
Harness. After installing, reload the page (`Ctrl+R`) so the sidebar picks up the
new menu entries.

## Development

```bash
npm run build     # src/client.js -> lib/client.js (browser bundle)
npm run check     # build, then verify the client bundle contract and containment
npm test          # unit tests: path encoding, folder rules, session log rewriting
npm run test:e2e  # end to end: real Cordis services plus a scratch session store
npm run test:chain # real host: boot an isolated dsh web and move over HTTP
npm run clean:scratch # remove any dshwm-* scratch directories the tests left behind
```

Tests never create a temporary directory by hand: they call `scratch()` from
`test/support/scratch.mjs`, which registers it and deletes it in `finally`, failing
the run if anything survives. Every test script then runs `scripts/scratch.mjs
check`, which looks for `dshwm-*` directories across the system temp directory,
each Windows drive root, and `/dev/shm` plus `/mnt/*` on POSIX — the safety net for
runs that were killed before their teardown could execute.

`lib/client.js` is generated — edit `src/client.js` instead. The Host half
(`lib/*.js` except `client.js`) is plain ESM, loaded straight by Node.

The two end-to-end runs split the work: `test/e2e.mjs` swaps the Host for test
doubles, runs fast and runs on every platform; `test/chain.mjs` uses the real
`dsh` CLI with an isolated `DSH_HOME` — install the bundle, create a session, boot
the Host, then drive move and undo over HTTP. It is slow and runs only on macOS and
Linux in CI, which is the only way the macOS code path gets exercised without a
Mac. Both need the Harness packages resolvable from `node_modules`, so neither
ships in the published package.

## Publishing

Publishing a GitHub Release whose tag is `v` plus the `package.json` `version` (for example
`v0.2.6`) runs `.github/workflows/publish.yml`: it checks that the tag matches the version, runs
the tests and build, then runs `npm publish`. Prerelease releases do not publish to npm.

Publishing uses npm Trusted Publishing (OIDC), so no npm token is stored in the repository. Before
the first run, add a GitHub Actions trusted publisher on npmjs.com under
`@reed-io/dsh-workspace-move` → Settings → Trusted publishing:

- Organization or user: `ame-code`
- Repository: `dsh-workspace-move`
- Workflow filename: `publish.yml`
- Allowed actions: allow `npm publish`

A new trusted publisher must complete its first publish within 2 days or it expires.

## License

MIT
