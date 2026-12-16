// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-swallowed-error`: a catch clause, a `.catch` handler and a `.then` rejection handler hand the
 * error on.
 */
import { ruleTable } from './probe.ts';

/** Handlers the rule reports, by what they do. */
const REPORTED: [string, string, string[]][] = [
  ['an empty catch', 'try {\n  run();\n} catch (error) {}\n', ['3:swallowed']],
  ['a catch with no binding', 'try {\n  run();\n} catch {\n  fallback();\n}\n', ['3:swallowed']],
  ['a catch that ignores its error', 'try {\n  run();\n} catch (error) {\n  return null;\n}\n', ['3:swallowed']],
  ['a catch that only tests its error', 'try {\n  run();\n} catch (e) {\n  if (e) done();\n}\n', ['3:swallowed']],
  ['a catch calling a method of its error', 'try {\n  run();\n} catch (e) {\n  e.toString();\n}\n', ['3:swallowed']],
  [
    'a catch whose throw sits in a nested function',
    'try {\n  run();\n} catch (e) {\n  later(() => {\n    throw new Error();\n  });\n}\n',
    ['3:swallowed'],
  ],
  ['a .catch returning a fallback', 'load().catch(() => null);\n', ['1:swallowed']],
  ['a .catch ignoring its error', 'load().catch((error) => null);\n', ['1:swallowed']],
  ['a .catch with an empty body', 'load().catch(function (error) {});\n', ['1:swallowed']],
  ['a .then rejection handler that drops it', 'load().then(show, () => undefined);\n', ['1:swallowed']],
  [
    'a named handler that returns only its name',
    'load().catch(function named(e) {\n  return named;\n});\n',
    ['1:swallowed'],
  ],
];

/** Handlers the rule leaves alone, by what they do. */
const ALLOWED: [string, string][] = [
  ['a catch that rethrows', 'try {\n  run();\n} catch (error) {\n  throw error;\n}\n'],
  ['a catch with no binding that throws', 'try {\n  run();\n} catch {\n  throw new Error();\n}\n'],
  ['a catch that reports', 'try {\n  run();\n} catch (error) {\n  reporter.report(error, {});\n}\n'],
  ['a catch returning a failure', 'try {\n  run();\n} catch (error) {\n  return { ok: false, error };\n}\n'],
  ['a catch yielding its error', 'function* g() {\n  try {\n    run();\n  } catch (e) {\n    yield e;\n  }\n}\n'],
  ['a catch wrapping it in a new error', 'try {\n  run();\n} catch (e) {\n  return new Failure(e);\n}\n'],
  ['a .catch that reports', 'load().catch((error) => reporter.report(error, {}));\n'],
  ['a .catch returning it in an object', 'load().catch((unreadable) => ({ unreadable }));\n'],
  ['a .catch handing it to a call in a block', 'load().catch((e) => {\n  show(String(e));\n});\n'],
  ['a .then rejection handler that rethrows', 'load().then(show, (e) => {\n  throw e;\n});\n'],
  ['a .then with one handler', 'load().then(() => null);\n'],
  ['a .catch given a function by name', 'load().catch(onFailure);\n'],
  ['a .catch with no handler', 'load().catch();\n'],
  ['a computed catch', 'load()[name](() => null);\n'],
];

ruleTable('no-swallowed-error', REPORTED, ALLOWED);
