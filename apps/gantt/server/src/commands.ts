// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What `node src/main.ts` does: serve the chart, serve a copy's updater, or one of the commands run once by hand.
 *
 * @remarks
 * `updater` serves the copy's updater (deploy/compose.yaml) instead of the chart.
 * `import-payments` fills the empty database from the PM's payments file; `agent-key [address]` issues the key an agent
 * connects to `/mcp` with (`interface/agentKeyCommand.ts`); `open-by-name <address> <name>` lets a name open a workspace
 * whose owner's account does not get in any more (`interface/openByNameCommand.ts`); `upgrade-plan <from> <to>` answers `deploy/upgrade.sh` the
 * steps a copy takes (`interface/upgradePlan.ts`); `authorize-calendar` asks the PM's
 * consent to read the team's calendars and saves it (compose service `calendar-auth`, which publishes the port).
 */
import type { ErrorReporter, PaymentsFile } from './application/ports.ts';
import { authorize, localServerFlow, STANDARD_OUTPUT, type Flow } from './infrastructure/calendar/consent.ts';
import { fetchSend } from './infrastructure/http.ts';
import { closeWithin, servingUntilClosed, type Serving } from './infrastructure/shutdown.ts';
import { reporterFrom } from './infrastructure/telemetry/reporters.ts';
import { agentKeyCommand } from './interface/agentKeyCommand.ts';
import { logLine } from './interface/log.ts';
import { openByNameCommand } from './interface/openByNameCommand.ts';
import type { Services, ServedWorkspaces } from './interface/services.ts';
import { upgradePlanCommand } from './interface/upgradePlan.ts';
import type { Server } from 'node:http';
import { UpdateRunner } from './application/updating.ts';
import type { Build } from './domain/channels.ts';
import { CachedBuilds } from './infrastructure/imageBuilds.ts';
import { CachedReleases, RegistryReleases } from './infrastructure/registry.ts';
import { EnvFileVersion, ScriptUpgrade, type Script } from './infrastructure/upgradeScript.ts';
import { serveUpdater } from './interface/updater.ts';
import { isOnOwnMachine } from './copySignIn.ts';
import { value, type Env } from './environment.ts';
import { tokenFile } from './parts.ts';
import { imageBuild } from './updateEnvironment.ts';
import { secretIn, start, VERSION_FILE, wire } from './wiring.ts';

/** The upgrade script the updater runs over the copy's folder, and the port it listens on; each may be set. */
export function updaterSetup(env: Env, folder: string): { readonly script: Script; readonly port: number } {
  return {
    script: {
      shell: 'bash',
      path: value(env, 'VIKHA_UPGRADE_SCRIPT', '/app/deploy/upgrade.sh'),
      folder,
      env: {
        VIKHA_COMPOSE_FILE: `${folder}/compose.yaml`,
        VIKHA_HEALTH_URL: value(env, 'VIKHA_HEALTH_URL', 'http://gantt:8080/health'),
      },
    },
    port: Number(value(env, 'PORT', '8090')),
  };
}

/** The build the updater itself is, as its image says it: the app's of the same tag was made from the same tree. */
export function updaterBuild(env: Env): Build {
  return imageBuild(env, VERSION_FILE);
}

/**
 * The updater: the copy's folder (mounted at the path it has on the host), its upgrade script and the shared secret.
 *
 * @throws RangeError when the folder or the secret is not given.
 */
export async function startUpdater(env: Env, reporter: ErrorReporter): Promise<Server> {
  const [folder, secret] = [value(env, 'VIKHA_FOLDER'), secretIn(env, 'VIKHA_UPDATER_SECRET_FILE')];
  if (folder === '' || secret === '') throw new RangeError('the updater needs VIKHA_FOLDER and its secret');
  const { script, port } = updaterSetup(env, folder);
  const upgrade = new ScriptUpgrade(script);
  const registry = new RegistryReleases();
  const [feed, builds] = [new CachedReleases(registry), new CachedBuilds(registry)];
  const runner = new UpdateRunner({
    feed,
    builds,
    own: updaterBuild(env),
    running: new EnvFileVersion(folder),
    upgrade,
    reporter,
  });
  return serveUpdater({ runner, secret, reporter }, port);
}

/** Where the commands say what they did: stderr; a test may read it instead. */
type Say = (line: string) => void;

/** The real consent flow: the address to open is said on stderr. */
const CONSENT: Flow = (clientFile, port) =>
  localServerFlow(clientFile, port, {
    send: fetchSend,
    say: (line) => {
      process.stderr.write(`${line}\n`);
    },
  });

/** The payments file into the books, and what was added or not placed said line by line. */
async function importInto(services: Services, file: PaymentsFile, say: Say): Promise<void> {
  const gaps = await services.money.importFile(file);
  const built = await services.plan.last();
  say(`Imported; ${String(built.plan.payments?.length ?? 0)} payments on the chart.`);
  for (const gap of gaps) say(`  ${gap}`);
}

/** `import-payments`: the PM's payments file into the empty database, once. */
export async function importPayments(env: Env, say: Say): Promise<number> {
  const { services, paymentsFile, db } = await wire(env, reporterFrom(env));
  try {
    await importInto(services, paymentsFile, say);
    return 0;
  } finally {
    await db.destroy();
  }
}

/** A command run over the copy's workspaces, the database left once it ends. */
async function overCopy(env: Env, run: (served: ServedWorkspaces) => Promise<number>): Promise<number> {
  const { served, db } = await wire(env, reporterFrom(env));
  try {
    return await run(served);
  } finally {
    await db.destroy();
  }
}

/** `agent-key [address]`: a new key for a workspace's agents (`interface/agentKeyCommand.ts`). */
function agentKey(args: readonly string[], { env, say }: World): Promise<number> {
  return overCopy(env, (served) => agentKeyCommand(args, served, say));
}

/** `open-by-name <address> <name>`: a name that opens the workspace again (`interface/openByNameCommand.ts`). */
function openByName(args: readonly string[], { env, say }: World): Promise<number> {
  return overCopy(env, (served) => openByNameCommand(args, served, { isOnOwnMachine: isOnOwnMachine(env), say }));
}

/** `authorize-calendar`: the PM's consent to read the calendars, once. */
export async function authorizeCalendar(env: Env, say: Say, flow: Flow = CONSENT): Promise<number> {
  const client = env['GOOGLE_OAUTH_CLIENT_FILE'] ?? '/secrets/google-oauth-client.json';
  const token = tokenFile(env);
  await authorize({ client, token }, Number(env['OAUTH_PORT'] ?? '8765'), flow);
  say(
    token === STANDARD_OUTPUT
      ? 'Printed the token: keep it as secrets/google-calendar-token.json, then docker compose up -d'
      : `Saved ${token}. Restart the chart: docker compose up -d`,
  );
  return 0;
}

/** What the hooks are installed on: the process, or a test's stand-in. */
export interface Hooked {
  on(event: 'uncaughtException' | 'unhandledRejection', listener: (error: unknown) => void): unknown;
  readonly stderr: { write(text: string): unknown };
  exit(code: number): void;
}

/**
 * Errors nobody caught are reported, then handled as Node would: printed, and the process ends with 1.
 *
 * @remarks
 * An exception nobody caught has the source `main`; a promise rejected with no handler, `promise`.
 */
export function installHooks(reporter: ErrorReporter, events: Hooked = process): void {
  const fail = (error: unknown, source: string): void => {
    reporter.report(error, { source });
    const text = error instanceof Error ? (error.stack ?? String(error)) : String(error);
    events.stderr.write(`${text}\n`);
    events.exit(1);
  };
  events.on('uncaughtException', (error) => {
    fail(error, 'main');
  });
  events.on('unhandledRejection', (error) => {
    fail(error, 'promise');
  });
}

/** What a run is given: the environment, where it says what it did, when to stop, and what tests replace. */
interface World {
  readonly env: Env;
  readonly say: Say;
  /** Aborted to stop serving (SIGTERM, SIGINT): the server closes and the run ends with 0. */
  readonly stop: AbortSignal;
  /** The consent flow; the real one in the browser when absent. */
  readonly flow?: Flow;
  /** Where the hooks of errors nobody caught go; the process when absent. */
  readonly events?: Hooked;
  /** What a command reads (the upgrade manifest): standard input, from `main.ts`. */
  readonly input: () => Promise<string>;
  /** Where a command writes its answer (the upgrade plan): standard output, from `main.ts`. */
  readonly print: (text: string) => void;
}

/** `upgrade-plan <from> <to>`: the manifest from the world's input, the plan to its output. */
async function upgradePlan(args: readonly string[], world: World): Promise<number> {
  const io = { input: world.input, print: world.print, say: world.say };
  return upgradePlanCommand(args, io);
}

/** The updater, with nothing to close after it. */
async function updaterUntilClosed(env: Env, reporter: ErrorReporter): Promise<Serving> {
  return servingUntilClosed(await startUpdater(env, reporter), [], reporter);
}

/** What is served: the chart, or the copy's updater. */
type Starting = (env: Env, reporter: ErrorReporter) => Promise<Serving>;

/** How long a stop waits for the answers being written, in milliseconds: well inside the ten seconds Docker gives. */
const GRACE_MS = 5000;

/** Serve until stopped: the hooks installed, the server started, its port logged; closed when the signal says so. */
async function serveUntilStopped(world: World, starting: Starting = start): Promise<number> {
  const reporter = reporterFrom(world.env);
  installHooks(reporter, world.events ?? process);
  const { server, stopped, ending } = await starting(world.env, reporter);
  const address = server.address();
  const what = starting === start ? 'Vikha' : 'The updater';
  logLine('info', `${what} on port ${typeof address === 'object' && address !== null ? String(address.port) : '?'}`);
  const closed = new Promise<void>((resolve) => {
    server.once('close', resolve);
  });
  const close = (): void => {
    ending?.();
    closeWithin(server, GRACE_MS);
  };
  if (world.stop.aborted) close();
  else world.stop.addEventListener('abort', close, { once: true });
  await closed;
  await stopped;
  return 0;
}

/** Serve the chart, or run the command the arguments name; the exit code. */
export async function main(argv: readonly string[], world: World): Promise<number> {
  const command = argv.join(' ');
  if (argv[0] === 'upgrade-plan') return upgradePlan(argv.slice(1), world);
  if (command === 'import-payments') return importPayments(world.env, world.say);
  if (argv[0] === 'agent-key') return agentKey(argv.slice(1), world);
  if (argv[0] === 'open-by-name') return openByName(argv.slice(1), world);
  if (command === 'authorize-calendar') return authorizeCalendar(world.env, world.say, world.flow ?? CONSENT);
  if (command === 'updater') return serveUntilStopped(world, updaterUntilClosed);
  return serveUntilStopped(world);
}
