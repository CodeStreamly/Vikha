// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The development server names the command that rebuilds its image when the code imports a package the image lacks.
 *
 * @remarks
 * `compose.yaml` mounts the checkout's sources over an image whose packages were installed from the `pnpm-lock.yaml`
 * it was built from, so a package added since is not in it, and the server would stop on a bare
 * `ERR_MODULE_NOT_FOUND`. Loaded first by `node --import` in the development `gantt` service only (#325); a released
 * image never loads it.
 */
import { registerHooks, type ResolveFnOutput, type ResolveHookContext } from 'node:module';

/** The command that rebuilds the development image from the checkout's lock file. */
export const REBUILD = 'docker compose -f apps/gantt/compose.yaml up -d --build';

/** Node's own resolver, the next in the chain. */
type NextResolve = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput;

/** Whether a specifier names a package: not a path of our own, a package's `#` import or an address (`node:`). */
function isPackage(specifier: string): boolean {
  return !/^(?:[./#]|[a-z]+:)/iu.test(specifier);
}

/** Whether Node found nothing under the name. */
function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND';
}

/** Resolve as Node does; a package Node cannot find fails with the command that installs it in the image. */
export function hintRebuild(specifier: string, context: ResolveHookContext, nextResolve: NextResolve): ResolveFnOutput {
  try {
    return nextResolve(specifier, context);
  } catch (error) {
    if (isPackage(specifier) && isNotFound(error)) {
      const said = `The package ${specifier} is not installed in the development image, which is older than pnpm-lock.yaml`;
      throw new Error(`${said}: run \`${REBUILD}\``, { cause: error });
    }
    throw error;
  }
}

registerHooks({ resolve: hintRebuild });
