/**
 * Lints a snippet with one of the repository's own rules and nothing else, so a rule's test sees only that rule.
 */
import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { vikha } from '../../lint/plugin.ts';

/** One linter for every probe: it holds no state between calls. */
const linter = new Linter();

/**
 * What the rule `vikha/<rule>` reports in a snippet, one `line:messageId` per finding, in source order.
 *
 * @remarks
 * A `.ts` name is parsed by typescript-eslint's parser, any other by ESLint's own. A snippet that does not parse
 * comes back as `line:fatal`, so a broken probe cannot pass for a clean one. A disable directive that disables
 * nothing is not reported: the probes hold directives only to show the rule lets them be.
 */
export function findings(rule: string, code: string, file = 'probe.test.ts'): string[] {
  return verify(rule, code, file).map(
    (message) => `${String(message.line)}:${message.fatal === true ? 'fatal' : String(message.messageId)}`,
  );
}

/** The text of each message the rule `vikha/<rule>` reports in a snippet, in source order. */
export function texts(rule: string, code: string, file = 'probe.test.ts'): string[] {
  return verify(rule, code, file).map(({ message }) => message);
}

/** The messages of one rule over a snippet. */
function verify(rule: string, code: string, file: string): Linter.LintMessage[] {
  const config: Linter.Config[] = [
    { linterOptions: { reportUnusedDisableDirectives: 'off' } },
    { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
    { files: ['**/*.ts', '**/*.js'], plugins: { vikha }, rules: { [`vikha/${rule}`]: 'error' } },
  ];
  return linter.verify(code, config, file);
}
