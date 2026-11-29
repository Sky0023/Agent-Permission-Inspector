# Agent Permission Inspector

A browser and command-line tool for reviewing MCP configurations before enabling an AI agent integration. It highlights configured access, points to the settings behind each finding, and compares a proposed configuration against a baseline.

## Try the demo

Serve the static browser app from the project folder:

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) and select **Load example**. The proposed example replaces a dedicated folder with a home-directory root and adds an environment variable. The report flags the expanded scope, identifies the contributing settings, and lets you download a JSON report. The same workflow accepts your own configuration via file selection or paste.

## CLI

Node.js 22 or later. Both interfaces use the same dependency-free analyzer.

```sh
node cli.mjs examples/proposed.json --baseline examples/baseline.json
node cli.mjs examples/higgsfield.json
node --test
```

The CLI writes JSON to stdout. Omit the baseline for a standalone inspection. Exit status 1 indicates an input error and 2 indicates incorrect usage.

`examples/higgsfield.json` is a remote-server configuration example for inspecting the Higgsfield MCP endpoint. It contains no credentials; the endpoint returned HTTP 401 when checked without authentication. The inspector analyzes configuration only and does not connect to the endpoint.

## What the analyzer covers

| Surface | What you see |
| --- | --- |
| Local processes | An evidence pointer to the configured launch command and the displayed launcher if recognized |
| Remote connections | The presence of an endpoint and whether it changed |
| Environment | Variable names and changes to configured variables, without values |
| Filesystem | Explicit absolute roots for direct `npx @modelcontextprotocol/server-filesystem` configurations, broad-root findings, and lexical scope differences |
| Other configurations | An unknown filesystem scope when access cannot be inferred from the supported form |

Optional `-y` or `--yes` and plain semantic version pins are supported for the filesystem package. Relative, ambiguous, and network paths are reported as unknown. A finding records configured arguments only. Actual access depends on how the client launches the server, runtime roots, inherited credentials, filesystem links, OS permissions, and other runtime state. The prototype does not validate package identity, inspect installed code, or enforce permissions.

## Data handling

The browser reads configuration locally. There is no backend, analytics, or network API for inputs. Neither interface launches configured processes or contacts configured endpoints. Environment values, endpoint URLs, raw arguments, and custom command strings are omitted from reports. Reports retain recognized folder paths, server labels, and environment names. Review those fields before sharing.

## Source and hosting

- `dist/inspect.mjs` contains the shared parser, rules, and comparison logic.
- `dist/app.mjs` connects the rules to the browser UI.
- `cli.mjs` reads local files and prints JSON.
- `test/inspect.test.mjs` exercises rules, privacy, and the CLI.

Deploy `dist/` to any static web host. For GitHub Pages, copy the contents of `dist/` into a publication branch root and select that branch as the Pages source. The app uses relative asset paths and runs under a repository subpath.

## Portfolio summary

Built Agent Permission Inspector, a browser and CLI tool that compares MCP configurations and flags expanded filesystem scope and credential changes. Implemented evidence-linked findings, redacted JSON reports, and automated regression tests.
