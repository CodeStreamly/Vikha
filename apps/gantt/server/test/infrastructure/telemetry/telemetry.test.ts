// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Error reports leave scrubbed: as one JSON line on stderr, and as an OpenTelemetry span when an endpoint is set.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { SpanStatusCode } from '@opentelemetry/api';
import { OtelReporter, providerFrom } from '../../../src/infrastructure/telemetry/otel.ts';
import { Reporters, reporterFrom } from '../../../src/infrastructure/telemetry/reporters.ts';
import { frames, StderrReporter } from '../../../src/infrastructure/telemetry/stderr.ts';
import { makeEmail } from '../../factories.ts';
import { KeptReports } from '../../serving.ts';

/** The error the telemetry tests report: money and an email in its message. */
function refuse(): never {
  throw new RangeError(`refused 1200 USD for ${makeEmail()}`);
}

/** That error, thrown and caught, with its stack. */
function raised(): unknown {
  try {
    refuse();
  } catch (error: unknown) {
    return error;
  }
}

/** The one line a stderr reporter wrote for this report. */
function lineOf(error: unknown, context: Record<string, string>): Record<string, unknown> {
  const written: string[] = [];
  new StderrReporter({ write: (text: string) => written.push(text) }).report(error, context);
  assert.equal(written.length, 1);
  const value: unknown = JSON.parse(written[0] ?? '');
  assert.ok(typeof value === 'object' && value !== null && written[0]?.endsWith('\n') === true);
  return Object.fromEntries(Object.entries(value));
}

test('the stderr line is JSON and scrubbed', () => {
  const line = lineOf(raised(), { request_id: 'req-00000001', token: 't0k' });
  assert.deepEqual([line['level'], line['request_id'], line['error']], ['error', 'req-00000001', 'RangeError']);
  assert.equal(line['message'], 'refused [money] for [email]');
  assert.deepEqual(line['context'], { request_id: 'req-00000001', token: '[secret]' });
  assert.match(String(line['time']), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}\+00:00$/u);
});

test('a report of an error says what caused it, scrubbed too', () => {
  const line = lineOf(new Error('the tracker did not answer', { cause: raised() }), {});
  assert.equal(line['message'], 'the tracker did not answer, caused by: refused [money] for [email]');
});

test('the frames name the functions, innermost last', () => {
  const names = frames(raised()).map((frame) => frame.split(' in ').at(-1));
  assert.deepEqual(names.slice(-2), ['raised', 'refuse']);
});

test('a value thrown that is not an error has no frames and is named Error', () => {
  const line = lineOf('plain', {});
  assert.deepEqual([line['frames'], line['error'], line['message'], line['request_id']], [[], 'Error', 'plain', '']);
});

test('what is told as an error in an object of its own is said by its words, any other object as JSON', () => {
  const said = [{ message: 'no connection is free', code: 'XX000' }, { code: 'XX000' }, { message: 7 }, null];
  assert.deepEqual(
    said.map((told) => lineOf(told, {})['message']),
    ['no connection is free', '{"code":"XX000"}', '{"message":7}', 'null'],
  );
});

test('the endpoint decides whether spans are sent', async () => {
  const reporters = [
    reporterFrom({}),
    reporterFrom({ VIKHA_TELEMETRY_ENDPOINT: '' }),
    reporterFrom({ VIKHA_TELEMETRY_ENDPOINT: 'http://127.0.0.1:4318/v1/traces' }),
    reporterFrom({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318' }),
  ];
  assert.deepEqual(
    reporters.map((reporter) => [reporter instanceof StderrReporter, reporter instanceof Reporters]),
    [
      [true, false],
      [true, false],
      [false, true],
      [false, true],
    ],
  );
  await providerFrom({ OTEL_SERVICE_NAME: 'vikha-test' }).shutdown();
  await providerFrom({ VIKHA_TELEMETRY_ENDPOINT: 'http://127.0.0.1:4318/v1/traces' }).shutdown();
});

test('reporters hand each report to every one', () => {
  const first = new KeptReports();
  const second = new KeptReports();
  const error = new Error('x');
  new Reporters(first, second).report(error, { source: 'main' });
  assert.deepEqual([first.reports, second.reports], [[[error, { source: 'main' }]], [[error, { source: 'main' }]]]);
});

test('a report is a span with a scrubbed exception event', () => {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
  new OtelReporter(provider).report(raised(), { request_id: 'req-00000001', path: '/api/x' });
  new OtelReporter(provider).report('plain', {});
  const [span, plain] = exporter.getFinishedSpans();
  const event = span?.events[0]?.attributes ?? {};
  assert.deepEqual([span?.name, span?.status.code], ['vikha.error', SpanStatusCode.ERROR]);
  assert.deepEqual(span?.attributes, { 'vikha.request_id': 'req-00000001', 'vikha.path': '/api/x' });
  assert.equal(event['exception.message'], 'refused [money] for [email]');
  assert.ok(!String(event['exception.stacktrace']).includes('dana@acme.example'));
  assert.equal(plain?.events[0]?.attributes?.['exception.stacktrace'], '');
});

test('an error whose stack is gone has no frames on stderr and an empty stack trace in its span', () => {
  const error = new TypeError('lost');
  delete error.stack;
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
  new OtelReporter(provider).report(error, {});
  const event = exporter.getFinishedSpans()[0]?.events[0]?.attributes ?? {};
  assert.deepEqual(frames(error), []);
  assert.deepEqual([event['exception.type'], event['exception.stacktrace']], ['TypeError', '']);
});

test('a frame with no function name is read as the module itself', () => {
  const error = new Error('top level');
  error.stack = 'Error: top level\n    at /srv/vikha/src/main.ts:3:7';
  assert.deepEqual(frames(error), ['/srv/vikha/src/main.ts:3 in <module>']);
});
