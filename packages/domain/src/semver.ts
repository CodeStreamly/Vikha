// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Product versions as SemVer 2.0.0 orders them: the server, the page and the updater compare them the same way.
 *
 * @remarks
 * Build metadata (`+abc1234`) is ignored when comparing; a pre-release (`-rc.1`) comes before its release.
 */

/** A version read into its parts. */
interface Parts {
  /** Major, minor and patch, as digits. */
  readonly core: readonly string[];
  /** The pre-release's dot-separated identifiers; empty for a release. */
  readonly pre: readonly string[];
}

/** A SemVer version: no leading zeros, an optional pre-release and build metadata. */
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;

/** A published release's tag: the core only, as release-please tags the product. */
const RELEASE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;

/** The version's parts, or null when it is not SemVer. */
function partsOf(version: string): Parts | null {
  const match = SEMVER.exec(version);
  if (match === null) return null;
  const pre = match[4];
  return { core: match.slice(1, 4), pre: pre === undefined ? [] : pre.split('.') };
}

/** Whether the text is a SemVer version. */
export function isVersion(text: string): boolean {
  return SEMVER.test(text);
}

/** Whether the text is a release's version: `0.5.0`, never a pre-release, build or other tag (`latest`). */
export function isRelease(text: string): boolean {
  return RELEASE.test(text);
}

/**
 * The version of the code after a release, before the next one: a pre-release of its next patch, `0.13.3-dev` after
 * `0.13.2`.
 *
 * @throws RangeError when the text is not a release's version.
 */
export function developmentOf(release: string): string {
  if (!isRelease(release)) throw new RangeError(`not a release's version: '${release}'`);
  const patchAt = release.lastIndexOf('.') + 1;
  return `${release.slice(0, patchAt)}${String(Number(release.slice(patchAt)) + 1)}-dev`;
}

/** Negative, zero or positive as the first number is lower, equal or higher. */
function sign(a: number, b: number): number {
  return Math.sign(a - b);
}

/** Two identifiers ordered: numbers by value and before words, words as ASCII text. */
function identifierOrder(a: string, b: string): number {
  const [isNumberA, isNumberB] = [/^\d+$/u.test(a), /^\d+$/u.test(b)];
  if (isNumberA && isNumberB) return sign(Number(a), Number(b));
  if (isNumberA !== isNumberB) return isNumberA ? -1 : 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

/** Two lists of identifiers ordered by their first difference; when one runs out first, it is the lower. */
function identifiersOrder(a: readonly string[], b: readonly string[]): number {
  const [first, ...restA] = a;
  const [second, ...restB] = b;
  if (first === undefined || second === undefined) return sign(a.length, b.length);
  return identifierOrder(first, second) || identifiersOrder(restA, restB);
}

/** Two pre-releases ordered; a release (none) comes after any pre-release of the same core. */
function preOrder(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return sign(b.length, a.length);
  return identifiersOrder(a, b);
}

/**
 * Negative, zero or positive as version `a` is older than, the same as, or newer than `b`.
 *
 * @throws RangeError when either is not a SemVer version.
 */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [partsOf(a), partsOf(b)];
  if (left === null || right === null) throw new RangeError(`not a SemVer version: '${left === null ? a : b}'`);
  return identifiersOrder(left.core, right.core) || preOrder(left.pre, right.pre);
}

/** Whether `candidate` is a newer version than `current`; false when either is not SemVer. */
export function isNewer(candidate: string, current: string): boolean {
  return isVersion(candidate) && isVersion(current) && compareVersions(candidate, current) > 0;
}

/** The newest release among the tags (anything not a release's version is skipped), or null when there is none. */
export function newestRelease(tags: readonly string[]): string | null {
  return tags.filter(isRelease).reduce<string | null>((best, tag) => {
    return best === null || compareVersions(tag, best) > 0 ? tag : best;
  }, null);
}
