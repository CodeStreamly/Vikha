// components/index.d.ts - the types of window.Vikha: the contract the developer ports from. Put together from project/src/types.
// Documentation: each props interface is `<Component>Props`; the summary is one sentence (docs/tsdoc.md).

import type { Context, ReactElement, ReactNode } from 'react';

// src/types/agents.d.ts - the agents: runs, limits, spending, what they deliver to GitHub, the assistant, the connected clients.

/** #460: an account on GitHub that lets Vikha in; `state` - in force, paused there, waiting for its owner, or a right not accepted. */
export interface GithubAccount { login: string; kind: 'org' | 'user'; /** All its repositories, or `count` chosen ones. */ all: boolean; count: number; state: 'on' | 'paused' | 'asked' | 'rights'; /** Its page on GitHub, where access is changed. */ url: string }
/** A project's management plan (GanttPlans): what it does differently; null - inherited. */
/** Proof that work is done (GanttDelivery). */
export interface DeliveryEvidence { kind: 'command' | 'scenario' | 'link' | 'person'; text: string; exit?: number }
/** A story's delivery by agents (GanttDelivery): route, stations, plan rows, questions, decisions; its runs are in `data.runs`. */
/** An agent's run, one record in `data.runs` that every view reads (GanttRuns): a station's run of a story, a run a person's own agent reports, a run Vikha started. */
export interface GanttAgentRun { id: string; key: string; project: string; /** One of the workspace's agents (`data.agents`); null - a person's own agent, named by `tool`. */ agent: string | null; /** The tool a person's own agent ran in (Claude Code, Codex...); null for a workspace agent. */ tool: string | null; /** Who it worked for and who answers for it. */ person: string; at: string; model: string | null; /** Null - the run reported no usage («not reported», never a zero). */ tokens: { in: number; out: number } | null; minutes: number; paid: 'key' | 'subscription'; /** Money spent on a key; null without the money area or on a subscription. */ cost: number | null; /** A subscription run's list price; never added to money spent. */ estimate: number | null; /** The delivery station it ran for; null - none. */ station: string | null;
  /** A run Vikha started: */ state?: 'queued' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed' | 'refused'; step?: string; /** The story's question it waits on. */ question?: string; pr?: { number: number; url: string }; /** A failed run's reason, or a refused run's: repo | cap | parallel. */ why?: string; stopped?: { by: string; at: string } }
/** Team → Runs: the host's stop and «Runs at once». */
export interface RunsEdit { onStop: (runs: { key: string; id: string }[]) => Promise<unknown>; onParallel: (n: number | null) => Promise<unknown> }
export interface GanttDelivery { key: string; project: string; route: 'full' | 'fast'; routeWhy: string; outcomes: string[]; whole: { reason: 'useless'; by: string; at: string } | null;
  stations: { id: string; state: 'done' | 'now' | 'skipped'; at: string; by: string; findings: { p0: number; p1: number; p2: number } | null; evidence: DeliveryEvidence | null; reason?: string }[];
  rows: { id: string; layer: 'db' | 'domain' | 'app' | 'infra' | 'ui'; unit: string | null; file: string; action: 'create' | 'modify' | 'delete'; what: string; ac: string[]; tracer: boolean; done: boolean; at: string | null; evidence: DeliveryEvidence | null; jira: string | null }[];
  questions: { id: string; text: string; options: { text: string; cost: 'small' | 'medium' | 'large'; often: 'rare' | 'sometimes' | 'often' }[]; recommended: number; blocks: boolean; station: string; asked: IsoDate; answer: number | null; by: string | null; at: string | null; note: string }[];
  decisions: { id: string; text: string; by: string; product: boolean; station: string; at: string; confirmed: { by: string; at: string } | null }[];
  log: PaymentLogEntry[] }
/** An AI agent: a resource with money, never hours; a person answers for it. */
export type AiModel = 'fable' | 'opus' | 'sonnet' | 'haiku';
export type AiEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
/** A workspace's «AI and agents» (AiRows): off by default; Anthropic by the workspace's Claude subscription. */
/** One automation (GanttAutomations): a trigger, the projects, an action, where it is said. */
export interface GanttAutomation { id: string | null; template: string | null; on: boolean; trigger: 'weekly' | 'daily' | 'problem'; /** A GanttRules rule id. */ kind: string | null; /** null - every project. */ project: string | null; action: 'draftReport' | 'digest' | 'remind' | 'task'; channel: 'inapp' | 'mail' | 'slack' }
export interface WorkspaceAi { on: boolean; provider: 'anthropic'; account?: { email: string; plan: string } | null; model?: AiModel; effort?: AiEffort; /** What every agent reads before it works. */ guide?: string; /** Propose tasks from meetings. */ meetings?: boolean; /** Who sees an agent's sessions: the project's team (default) or only who started it. */ sessions?: 'team' | 'own'; /** «Code»: where agents may work, the coding agents, the hand-off (CodeRows). */ code?: Partial<AgentCode> | null }
export interface GanttAgent { id: string; name: string; tool: string; accountable: string; projects: string[]; note: string; /** Its own; absent - the workspace's. */ model?: AiModel; effort?: AiEffort; /** What it may read and whether it proposes or changes (default: tasks and plan, proposes). */ may?: { read: ('tasks' | 'plan' | 'reports' | 'risks' | 'meetings')[]; change: 'propose' } }
/** An own task (kept in our database; Jira items are never written). */
/** A workspace's own setup (GanttSetup): where its tasks come from and how they read; the token is never sent back, only `tokenSet`. */
/** A branch in a connected repository. */
export interface GanttBranch { repo: string; name: string; url: string }
/** A pull request. */
export interface GanttPull { repo: string; number: number; title: string; url: string; state: 'draft' | 'open' | 'merged' | 'closed'; branch: string; author: string; /** The author's person id; null for an agent. */ person?: string | null; /** The tool that wrote it, and the person it worked for. */ agent?: string | null; for?: string | null; opened: string; /** When it left draft. */ ready?: string | null; merged: string | null; reviewers?: { person: string; state: 'asked' | 'approved' | 'changes' }[]; /** How many times changes were requested. */ changes?: number }
/** The limits' saving: `caps` false - the caps read only (no money right to change). */
export interface AgentLimitsEdit extends EditWriter { caps?: boolean; onSave: (limits: GanttAgentLimits, change: { action: string; summary: string; comment: string }) => Promise<GanttAgentLimits> }
export interface GanttReviewEntry { pull: GanttPull; key: string; item: unknown; project: string; since: string; days: number; late: boolean; author: { person: string | null; agent: string | null; for: string | null }; reviewers: { person: string; state: 'asked' | 'approved' | 'changes' }[]; asked: string[]; changes: number; state: 'changes' | 'waiting' | 'approved' | 'none' }
/** One agent run for spending: on the workspace's key (paid, a cost) or a subscription (an estimate); `tokensIn` null - not reported. */
/** A run as GanttSpend gives it: the record of `data.runs`, a workspace agent's named in `tool`. */
export type GanttRunUsage = GanttAgentRun & { tool: string };
/** A spending cap: the amount a month and the share at which it warns. */
export interface GanttCap { amount: number; warn: number }
/** The agents' limits by level; null - no limit. A person's own limit wins over the team's, the team's over the workspace's. */
export interface GanttAgentLimits { hold: { workspace: number | null; people: Record<string, number> }; cap: { workspace: GanttCap | null; projects: Record<string, GanttCap>; people: Record<string, GanttCap> }; lapse: { workspace: number; teams: Record<string, number>; people: Record<string, number> }; parallel: number | null }
/** A cap's state this month: `amount` null - the viewer has no money area, only the state. */
export interface GanttCapState { level?: 'workspace' | 'team' | 'project' | 'person'; id?: string | null; amount: number | null; warn: number; spent?: number; share?: number; state: 'ok' | 'warning' | 'reached' }
/** Spending summed: runs, minutes, tokens, paid and estimated apart, runs not reported. */
export interface GanttSpendSum { runs: number; minutes: number; tokensIn: number; tokensOut: number; spent: number; estimate: number; unreported: number; keyRuns: number; subRuns: number }
/** A merged pull request of a task: its wait from ready to merged (days) and who wrote it. */
export interface GanttFlowEntry { pull: GanttPull; key: string; project: string; days: number; who: 'agent' | 'person' | 'together' }
/** The runs of one task, person or project, with their sums. */
export interface GanttSpendGroup { id: string; runs: GanttRunUsage[]; total: GanttSpendSum }
/** A commit: the whole message, trailers included. */
export interface GanttCommit { repo: string; sha: string; message: string; author: string; at: string; url: string; pr: number | null }
/** What the host reads from GitHub (read only). */
/** A task held by a coding agent on behalf of a person (GanttClaims). */
export interface AgentClaim { key: string; agent: string; person: string; at: string; last?: string | null; report?: string | null; components?: string[]; via?: 'mcp' | 'github' | 'vikha'; /** With `via: 'vikha'`, the run that holds it. */ run?: string | null; pr?: { repo: string; number: number } | null }
/** The workspace's «Code» settings (CodeRows): where agents may work, the coding agents, the hand-off. */
export interface AgentCode { repos: string[]; agents: ('copilot' | 'claude' | 'codex')[]; agent: 'copilot' | 'claude' | 'codex' | null; column: string | null; handoff: boolean; prHours: number }
/** The host's side of AgentWork: the «Code» settings, «Not for agents», «Hand to an agent». */
export interface AgentWorkHost { code: Partial<AgentCode> | null; onMark?: ((key: string, off: boolean) => Promise<unknown>) | null; onHand?: ((key: string, agent: string) => Promise<unknown>) | null; /** «Run an agent here» (#291): the run the host started. */ onRun?: ((key: string, agentId: string) => Promise<unknown>) | null; /** A going run stopped from the task. */ onStop?: ((runs: { key: string; id: string }[]) => Promise<unknown>) | null; /** Who starts a run: the caps are counted for them. */ author?: string | null }
/** An AI client allowed into the workspace, with who allowed it (ClientGrants, #296). */
export interface ClientGrant { id: string; client: 'claude' | 'chatgpt' | 'code' | 'other'; name?: string; person: string | null; at: string; last: string | null; rights: 'read' | 'propose'; removed?: boolean; /** A removed person's name: they are not among the people. */ personName?: string }
/** The host's grants: the list and its actions. */
export interface ClientGrantsHost { list: ClientGrant[]; onAllow?: ((id: string) => Promise<unknown>) | null; onDisconnect?: ((id: string) => Promise<unknown>) | null }
/** A task's readiness for an agent (GanttClaims.ready). */
export interface AgentReady { ok: boolean; off: boolean; missing: ('criteria' | 'repo' | 'estimate' | 'size')[]; estimate: number | null; size: number }
export interface GanttCodeData { repos: { name: string; url: string; live?: boolean; at?: string; why?: 'local' | 'rights' }[]; syncedAt: string; branches: GanttBranch[]; pulls: GanttPull[]; commits: GanttCommit[] }
/** The host's «Ask the agent» (AgentAsk): a run proposes changes; each waits for a person's yes. */
/** The agents' runs this month (Q). */
export interface AgentUsage { runs: number; minutes: number; cost: number | null; currency: string }
export interface AgentRun { ai: WorkspaceAi; onStart: (key: string, ask: 'plan' | 'split' | 'estimate' | 'status', agentId: string) => Promise<{ proposed: number }>; onStop: ((key: string) => Promise<unknown>) | null }
/** A suggestion for one empty field of a new item: what the agent read, in one line. */
export interface ItemSuggestion { field: 'epic' | 'parent' | 'assignee' | 'start' | 'due' | 'blocks'; value: string | string[]; why: string }
/** The host's agent: suggestions for a new item's empty fields. */
/** A project's brief (M). */
export interface ProjectBrief { name: string; text: string; start: IsoDate }
/** The agent's draft of a project from its brief. */
export interface ProjectDraft { charter: { purpose: string; objectives: string[]; scope: string; outOfScope: string }; milestones: { title: string; due: IsoDate; tasks: { title: string; estimate: number; due: IsoDate }[] }[] }
export type SuggestFn = (draft: Partial<GanttItem>) => Promise<ItemSuggestion[]>;
interface AssistantThread { id: string | null; folder: string; by: string | null; title: string; at: string; model: string; effort: string; via: 'key' | 'own' | null; skill?: string; messages: AssistantMessage[] }
/** One message: text, a `propose_change` tool call, or the person's answer to it as a tool result. */
interface AssistantMessage { role: 'user' | 'assistant'; at?: string; model?: string; context?: AssistantContext | null; usage?: { input: number; output: number; cacheRead: number; cost: number | null }; content: ({ type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: AssistantChange } | { type: 'tool_result'; tool_use_id: string; content: AssistantAnswer })[] }
/** The screen a question was asked from. */
interface AssistantContext { view: string; project: string | null; item: string | null }
/** A change the assistant proposes. */
interface AssistantChange { key: string; field: 'start' | 'due' | 'assignee' | 'status' | 'estimate'; from: unknown; to: unknown; why?: string }
/** The person's answer to a proposal; `fact` is what Vikha read back after applying. */
interface AssistantAnswer { state: 'applied' | 'rejected'; to?: unknown; at?: string; fact?: string | null }
/** A proposal with its answer (GanttAssistant.proposals). */
interface AssistantProposalState { id: string; input: AssistantChange; state: 'open' | 'applied' | 'rejected'; to?: unknown; fact?: string | null }
/** A thread saved as a skill. */
interface AssistantSkill { id: string | null; name: string; prompt: string; folder: string; model: string; effort: string; run: 'hand' | 'daily' | 'weekly'; share: 'own' | 'team'; by: string | null; from: string | null; lastRun: string | null }
/** A person's own Claude subscription, through Claude Code on their computer. */
interface ClaudeOwn { account: { email: string; plan: string } | null; device?: string; online?: boolean; /** Their own mailboxes may go to their subscription (confirmed: training off in claude.ai). */ mail?: boolean }
/** A person's own Fireflies (G-7): every meeting copied by default, or only chosen ones. */
export interface FirefliesState { account: { email: string } | null; mode: 'all' | 'chosen'; chosen: string[]; recent: { id: string; title: string; at: string }[]; lastAt?: string | null; count?: number }
/** #167: a client the person added Vikha to (Claude, ChatGPT, Claude Code) and what it may do. */
export interface McpClient { id: string; client: 'claude' | 'chatgpt' | 'code' | 'other'; /** The name it registered with (unchecked); the label of an `other` client. */ name?: string; account: string; at: string; last?: string | null; rights: 'read' | 'propose' }
/** #167: Vikha's connector address and the person's connected clients. */
export interface McpState { url: string; clients: McpClient[] }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  GanttAssistant: { FOLDER_WS: string; RUNS: AssistantSkill['run'][]; SHARES: AssistantSkill['share'][]; FIELDS: AssistantChange['field'][]; folders(data: GanttDataShape, threads: AssistantThread[]): { id: string; project: unknown; threads: number }[]; inFolder(threads: AssistantThread[], folder: string): AssistantThread[]; folderOf(data: GanttDataShape, ctx: AssistantContext | null): string; contextOf(data: GanttDataShape, route: GanttRoute): AssistantContext; proposals(t: AssistantThread): AssistantProposalState[]; waiting(threads: AssistantThread[]): number; cost(t: AssistantThread): { input: number; output: number; money: number | null }; answer(t: AssistantThread, id: string, content: AssistantAnswer): AssistantThread; start(folder: string, by: string | null, text: string, ctx: AssistantContext | null, model: string, effort: string, via: 'key' | 'own' | null, at: string): AssistantThread; add(t: AssistantThread, text: string, ctx: AssistantContext | null, at: string): AssistantThread; skillFrom(t: AssistantThread): AssistantSkill; skillsIn(skills: AssistantSkill[], folder: string, person: string | null): AssistantSkill[]; via(ai: Record<string, unknown> | null, mine: ClaudeOwn | null): 'key' | 'own' | null; canTeam(ai: Record<string, unknown> | null): boolean };
  GanttClaims: { LAPSE_DEFAULT: number; PR_HOURS: number; SOON_MIN: number; NEEDS: AgentReady['missing']; lapseHours(data: GanttDataShape, person: string): number; of(data: GanttDataShape, key: string): AgentClaim | null; held(data: GanttDataShape): AgentClaim[]; heldBy(data: GanttDataShape, person: string): AgentClaim[]; left(data: GanttDataShape, c: AgentClaim): number; state(data: GanttDataShape, c: AgentClaim): 'held' | 'soon' | 'lapsed'; parts(data: GanttDataShape, c: AgentClaim): string[]; collisions(data: GanttDataShape, key: string): { key: string; claim: AgentClaim; components: string[] }[]; ended(data: GanttDataShape, key: string): NonNullable<GanttDataShape['claimLog']>; estimateOf(data: GanttDataShape, item: GanttItem): number | null; eligible(data: GanttDataShape, item: GanttItem): boolean; ready(data: GanttDataShape, item: GanttItem, code?: Partial<AgentCode> | null): AgentReady | null; refusal(data: GanttDataShape, item: GanttItem, code: Partial<AgentCode> | null, agent?: string | null): 'off' | 'notReady' | 'held' | 'repo' | 'agent' | 'noAgent' | null; minutesBetween(a: string, b: string): number };
  GanttSpend: { PAID: string[]; FORECAST_DAYS: number; BY: ('task' | 'person' | 'project')[]; runs(data: GanttDataShape): GanttRunUsage[]; sum(list: GanttRunUsage[]): GanttSpendSum; between(list: GanttRunUsage[], from: IsoDate, to: IsoDate): GanttRunUsage[]; month(data: GanttDataShape): { from: IsoDate; to: IsoDate; days: number; day: number }; by(data: GanttDataShape, what: 'task' | 'person' | 'project', from: IsoDate, to: IsoDate): GanttSpendGroup[]; monthSpent(data: GanttDataShape, f?: { person?: string; project?: string; people?: string[] }): number; forecast(data: GanttDataShape, f?: { person?: string; project?: string; people?: string[] }): number };
  GanttLimits: { WARN: number; LAPSE: number; LEVELS: string[]; get(data: GanttDataShape): GanttAgentLimits; teamsOf(data: GanttDataShape, person: string): { id: string; name: string }[]; hold(data: GanttDataShape, person: string): { limit: number | null; level: 'person' | 'team' | 'workspace' | 'none'; id: string | null }; held(data: GanttDataShape, person: string): number; cap(data: GanttDataShape, level: string, id: string | null): GanttCap | null; capState(data: GanttDataShape, level: string, id: string | null): GanttCapState | null; capsFor(data: GanttDataShape, person: string, project?: string | null): GanttCapState[]; refusal(data: GanttDataShape, person: string, project?: string | null): GanttCapState | null };
  GanttRuns: { RUN_STATES: NonNullable<GanttAgentRun['state']>[]; GOING: NonNullable<GanttAgentRun['state']>[]; REFUSALS: ('repo' | 'cap' | 'parallel')[]; all(data: GanttDataShape): GanttAgentRun[]; going(r: GanttAgentRun): boolean; parallel(data: GanttDataShape): number | null; question(data: GanttDataShape, run: GanttAgentRun): unknown; list(data: GanttDataShape, filters?: Partial<Filters> | null): { going: GanttAgentRun[]; ended: GanttAgentRun[] }; totals(runs: GanttAgentRun[]): { going: number; waiting: number; cost: number; minutes: number }; stopped(list: GanttAgentRun[], named: { key: string; id: string }[], by: string, at: string): GanttAgentRun[]; ofTask(data: GanttDataShape, key: string): GanttAgentRun[]; busy(data: GanttDataShape): number; refusal(data: GanttDataShape, item: GanttItem, code: Partial<AgentCode> | null, person: string | null): 'repo' | 'cap' | 'parallel' | null; started(list: GanttAgentRun[], key: string, project: string | null, run: Omit<GanttAgentRun, 'key' | 'project'>): GanttAgentRun[] };
  GanttFlow: { PACE_WEEKS: number; STALL_WEEKS: number; WHO: GanttFlowEntry['who'][]; merged(data: GanttDataShape, from?: IsoDate | null, to?: IsoDate | null): GanttFlowEntry[]; median(xs: number[]): number | null; flow(list: GanttFlowEntry[]): { merged: number; median: number | null; agent: number; person: number; together: number; back: number; backShare: number | null }; pace(data: GanttDataShape, project: string): number[]; forecast(data: GanttDataShape, epic: string): GanttMilestoneForecast };
  GanttCodeReview: { SLOW_DAYS: number; STATES: GanttReviewEntry['state'][]; connected(data: GanttDataShape): boolean; queue(data: GanttDataShape): GanttReviewEntry[]; asked(data: GanttDataShape, person: string): GanttReviewEntry[] };
  GanttCode: { CONVENTION: { branch: string; agentBranch: string; commit: string; trailer: string }; STATES: GanttPull['state'][]; AGENTS: { tool: string; match: RegExp }[]; keysIn(data: GanttDataShape, text: string): string[]; trailers(message: string): { name: string; value: string }[]; subject(c: GanttCommit): string; aiOf(c: GanttCommit): { tool: string; model: string | null; how: 'assisted' | 'coauthor' | 'agent' } | null; sessionOf(c: GanttCommit): string | null; keysOf(data: GanttDataShape, item: GanttItem): string[]; forItem(data: GanttDataShape, item: GanttItem): { branches: GanttBranch[]; pulls: GanttPull[]; commits: GanttCommit[] } | null; agents(list: GanttCommit[]): { tool: string; n: number }[]; suggestions(data: GanttDataShape, item: GanttItem): ({ kind: 'ai'; agents: { tool: string; n: number }[] } | { kind: 'review' | 'done'; pr: GanttPull })[] };
  GanttReview: { BANDS: [string, number, number][]; STILL_DAYS: number; accuracy(data: GanttDataShape, person: string, days?: number): { n: number; bands: Record<string, number>; median: number | null; parkinson: boolean; ai: { with: number | null; without: number | null } }; similar(data: GanttDataShape, item: Partial<GanttItem>): { n: number; median: number; keys: string[] } | null; idle(data: GanttDataShape, person: string, days?: number): { afterDone: { key: string; hours: number; from: IsoDate }[]; still: { key: string; since: IsoDate; days: number }[] } };
  GanttAutomations: { TRIGGERS: GanttAutomation['trigger'][]; ACTIONS: GanttAutomation['action'][]; CHANNELS: GanttAutomation['channel'][]; KINDS: string[]; TEMPLATES: { id: string; icon: string; trigger: GanttAutomation['trigger']; kind: string | null; action: GanttAutomation['action']; channel: GanttAutomation['channel'] }[]; all(ws: WorkspaceSetup | null): GanttAutomation[]; fromTemplate(t: { id: string; trigger: GanttAutomation['trigger']; kind: string | null; action: GanttAutomation['action']; channel: GanttAutomation['channel'] }): GanttAutomation; blank(): GanttAutomation; needsKind(a: GanttAutomation): boolean; reads(a: GanttAutomation): string[]; changes(a: GanttAutomation): 'draft' | 'task' | 'none'; check(a: GanttAutomation): Record<string, string | null>; dryRun(data: GanttDataShape, a: GanttAutomation): { count: number; names: string[]; problems: GanttWarning[] }; save(list: GanttAutomation[], a: GanttAutomation): GanttAutomation[] };
}

// src/types/chart.d.ts - the chart: its rows, marks, axis, figures and trends.

/** TrendChart's props; see its TSDoc. */
export interface TrendChartProps {
  /** In order of x; a `null` value is no point: a line starts and stops where its values do. */ points: Array<{ x: DayNum } & Record<string, number | null>>;
  series: TrendSeries[]; /** Day number of the today line. */ today?: DayNum; /** Plot and axes, px. */ height?: number;
  format: (v: number) => string; formatX: (x: DayNum) => string; ticksX?: DayNum[]; tipTitle: (x: DayNum) => string;
  /** The chart's accessible name. */ label: string; legend?: boolean;
  /** Gaps as shapes: filled where the upper point key is above the lower; `bad` - an overrun (soft danger), `range` - a forecast's range (chart-range). */ bands?: { lower: string; upper: string; tone: 'bad' | 'range'; label: string }[];
  /** Horizontal references with their words (the budget). `name` - its legend words, else `label`. */ refs?: { y: number; label: string; name?: string }[];
  /** Diamonds on the x axis (milestones), named in the tooltip of their week; `late` in the danger tone. */ marks?: { x: DayNum; title: string; late?: boolean }[];
  /** Rows added to the tooltip at point i (the week's SPI and CPI with their words). */ tipRows?: (i: number) => { label: string; value: string; word?: string | null; tone?: 'good' | 'warn' | 'bad' | null }[];
}
/** EvmCard's props; see its TSDoc. */
export interface EvmCardProps {
  /** From `GanttRules.evm`; `null` draws nothing. */ evm: EvmFigures | null;
  /** The scope after «Earned value ·». */ title?: string;
  /** The plan's day, for the curve's today line. */ today: IsoDate;
  /** A project's buffer (GanttRules.buffer, E4): a line under the figures. */ buffer?: { hours: number; used: number; usedPct: number; donePct: number; zone: 'good' | 'warning' | 'bad' } | null;
  /** Item panel: figures only, no curve. */ compact?: boolean;
}
export interface SprintBarProps { start: IsoDate; due: IsoDate; name: string; state: JiraSprint['state']; label: string; from: DayNum; ppd: number; onOpen?: (() => void) | null }
export interface VersionMarkProps { release: IsoDate; name: string; state: 'released' | 'late' | 'open'; label: string; /** Where the lane's next mark stands: the name ends before it. */ nextAt?: number | null; from: DayNum; ppd: number; onOpen?: (() => void) | null }
/** Bars by category with one value axis. */
export interface BarChartProps { categories: { key: string; label: string }[]; series: { key: string; label: string; tone: 'in' | 'out' | 'value'; values: (number | null)[] }[]; horizontal?: boolean; lossTone?: boolean; format: (v: number) => string; height?: number; label: string; legend?: boolean }
/** A grid of tone cells: rows by columns. */
export interface HeatChartProps { rows: { key: string; label: string }[]; cols: { key: string; label: string; now?: boolean }[]; cell: (r: { key: string; label: string }, c: { key: string; label: string; now?: boolean }) => { text: string; tone: 'under' | 'ok' | 'over' | null; tip?: string } | null; height?: number; label: string; legend?: { tone: 'under' | 'ok' | 'over'; label: string }[] }
/** ChartWindow: a chart in its own window, its figures on top. */
export interface ChartWindowProps { title: string; figures: ReactNode; onClose: () => void; children: ReactNode }
/** A whole number within bounds, written with its unit. */
export interface PaymentMarkerProps { solid: IsoDate | null; contract?: IsoDate; tone: GanttPaymentInfo['tone']; tailFrom?: IsoDate | null; /** A prepayment's tail: from the coin to the start of the milestone's work. */ tailTo?: IsoDate | null; late?: number; /** Overdue: today and the days since its expected day; a red line from the coin to today. */ owedTo?: IsoDate | null; owedDays?: number; /** Px to the right, for coins on the same day. */ nudge?: number; amount?: string | null; amountBelow?: boolean; /** Px from the coin to the last one of its group: the amount starts after it. */ amountAfter?: number; /** Times the invoice task's due date moved: «2×» on the coin. */ moves?: number; label: string; onOpen?: () => void; selected?: boolean; flash?: boolean; from: DayNum; ppd: number }
/** The two-tier time scale. */
export interface TimeScaleProps { from: DayNum; to: DayNum; ppd: number; zoom: Zoom; today: IsoDate }
/** Weekend shading and week lines. */
export interface NonWorkingDaysProps { from: DayNum; to: DayNum; ppd: number; height: number }
/** The line on today. */
export interface TodayLineProps { from: DayNum; ppd: number; today: IsoDate; height: number }
/** One item's bar. */
export interface GanttBarProps {
  start: IsoDate | null; due: IsoDate | null; from: DayNum; ppd: number; cat: StatusCat; status: JiraStatus;
  progress?: number | null; summary?: boolean; critical?: boolean; baseline?: { start: IsoDate | null; due: IsoDate | null } | null;
  shift?: number; selected?: boolean; flash?: boolean; closed?: boolean; /** Where the dates come from when the item has none of its own («the parent’s dates»): a dashed bar. */ inherited?: string | null; onOpen?: () => void; label?: string;
  /** Its parent's end: the days after it are hatched in the danger ink. */ past?: { due: IsoDate; name: string } | null;
  /** Its date limits; `early` / `late` - the bar is outside them. */ limits?: { notBefore: IsoDate | null; notAfter: IsoDate | null; early: boolean; late: boolean } | null;
}
/** A milestone diamond. */
export interface MilestoneProps { /** O: its name beside the diamond (the milestones lane). */ name?: string; due: IsoDate | null; from: DayNum; ppd: number; late?: boolean; risk?: boolean; quiet?: boolean; baselineDue?: IsoDate | null; onOpen?: () => void; label?: string; selected?: boolean; flash?: boolean }
/** The «Blocks» arrows. */
export interface DependencyLayerProps { links: { from: string; to: string; fromName: string; toName: string; critical?: boolean; broken?: boolean; x1: number; y1: number; x2: number; y2: number }[]; width: number; height: number }
/** A person's weekly load. */
export interface LoadStripProps { weeks: WeekLoad[]; from: DayNum; ppd: number }
/** The chart. */
export interface GanttGridProps { /** A gear at the heading's end that sets the list up. */ setup?: { label: string; onClick: () => void } | null; rows: GanttRow[]; from: DayNum; to: DayNum; zoom: Zoom; today: IsoDate; links: { from: string; to: string; critical?: boolean; broken?: boolean }[]; onOpen?: (key: string) => void; selectedKey?: string | null; flashKey?: string | null; /** The label column's heading. */ corner?: string; /** The heading's «Fold all» (open: any top row open) / «Unfold all». */ /** The list's fold control (DepthButton's props). */ foldAll?: DepthButtonProps | null; tree?: boolean; /** Figure columns at the label column's right end (Portfolio: SPI, CPI); each heading carries an InfoTip with `tip`. */ columns?: { key: string; label: string; tip?: string; width: number }[] }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  TimeScale(p: TimeScaleProps): ReactElement;
  NonWorkingDays(p: NonWorkingDaysProps): ReactElement;
  TodayLine(p: TodayLineProps): ReactElement;
  GanttBar(p: GanttBarProps): ReactElement[];
  Milestone(p: MilestoneProps): ReactElement[];
  DependencyLayer(p: DependencyLayerProps): ReactElement;
  LoadStrip(p: LoadStripProps): ReactElement;
  PaymentMarker(p: PaymentMarkerProps): ReactElement[] | null;
  GanttGrid(p: GanttGridProps): ReactElement;
  /** GanttGrid's rows on a phone: a list with the dates and figures in words. */ GanttList(p: Partial<GanttGridProps> & { rows: GanttRow[]; today: IsoDate }): ReactElement;
  GanttChart(p: GanttGridProps): ReactElement;
  useShowSummary(): boolean;
  SprintBar(p: SprintBarProps): ReactElement;
  VersionMark(p: VersionMarkProps): ReactElement;
  ChartWindow(p: ChartWindowProps): ReactElement;
  PhaseProgress(p: { parts: { done: number; doing: number; blocked: number; todo: number } }): ReactElement | null;
  EvmCurve(p: { evm: EvmCardProps["evm"]; today: IsoDate; height: string }): ReactElement | null;
  BarChart(p: BarChartProps): ReactElement | null;
  HeatChart(p: HeatChartProps): ReactElement | null;
  makeAxis(from: DayNum, to: DayNum, ppd: number, hidden: Set<DayNum> | null): GanttAxis;
  useAxis(from: DayNum, ppd: number): GanttAxis;
  GanttAxisContext: Context<GanttAxis | null>;
  EvmCard(p: EvmCardProps): ReactElement;
  TrendChart(p: TrendChartProps): ReactElement | null;
  /** What the views share: filters, range, compared plan, links. */
      /** The list column's width the viewer drags (GanttGrid reads it; GanttApp provides it from Settings). */
      GanttLayoutContext: Context<{ /** The views' summary shown (Settings `summary`). */ summary?: boolean; /** Settings `weekends`. */ weekends?: 'show' | 'hide' | 'logged'; /** The weekend days with hours logged. */ logged?: Set<DayNum>; labelW: number | null; onLabelW: (w: number | null) => void; colW?: Record<string, number>; onColW?: (key: string, w: number | null) => void } | null>;
  /** The chart's sizes, read from the tokens (--label-w, --row-h, --row-h-person). */
      chartSizes(): { labelW: number; rowH: number; rowHPerson: number };
  ZOOM_PPD: Record<Zoom, number>;
}

// src/types/jira.d.ts - Jira: what is read from it, how its types, statuses and fields are matched.

export type JiraStatus = 'To Do' | 'In Progress' | 'In Review' | 'Blocked' | 'Done' | 'Canceled';
/** One row of the chart, as a view builds it for GanttGrid. */
/** #413: a sprint and a version as Jira keeps them; a day may be missing. */
export interface JiraSprint { id: string; project: string; name: string; state: 'active' | 'future' | 'closed'; start: IsoDate | null; due: IsoDate | null; goal?: string }
export interface JiraVersion { id: string; project: string; name: string; release: IsoDate | null; released: boolean; note?: string }
export type JiraSetKind = 'sprint' | 'version';
/** A sprint or a version with its tasks counted (GanttSets). */
export type JiraSet = Partial<JiraSprint> & Partial<JiraVersion> & { id: string; project: string; name: string; kind: JiraSetKind; state: string; items: GanttItem[]; total: number; done: number; left: number };
/** A link of a task in Jira besides «blocks»; one to a task outside the plan carries its title and status. */
export interface JiraLink { type: string; key: string; title?: string; status?: string }
/** What happened to a task in Jira at one moment; `field` - the item's own field when Vikha has it (`due`, `start`, `status`…). */
export interface JiraHistoryEntry { at: string; by: { id?: string; name?: string; /** #414: a rule of Jira's automation did it; `rule` - which, when Jira says. */ automation?: boolean; rule?: string } | null; changes: { field?: string; name: string; from: string | null; to: string | null }[] }
/** A task's history in Jira, a page at a time, the newest first. */
export type JiraHistoryHost = (key: string, page: { after: string | null }) => Promise<{ entries: JiraHistoryEntry[]; next?: string | null }>;
/** What the host read of a tracker. */
/** #414: a rule of Jira's own automation, read only. `trigger` and `does` - its kind and the detail as Jira keeps it; an unknown kind is said as «another». */
export interface JiraRule { id: string; name: string; on: boolean; /** Jira project keys; null - every project. */ projects: string[] | null; trigger: { type: 'created' | 'moved' | 'changed' | 'comment' | 'schedule' | 'sprint' | 'version' | 'manual' | string; text?: string }; does: { type: 'message' | 'task' | 'move' | 'assign' | 'edit' | 'comment' | 'web' | string; text?: string }[]; /** The matter it watches, as a Vikha automation's `kind`; null - none of them. */ about?: string | null; /** How it tells of it. */ way?: 'message' | 'task' | null; /** Its page in Jira. */ url?: string | null }
/** #437: how the team keeps its work in Jira, counted by the host; `way` - `jira`, `epic` or a field's id. */
export interface JiraShapeRead { ways: { id: string; kind: 'jira' | 'field' | 'epic'; name?: string; /** The share of tasks that have it, 0 to 1. */ filled: number; /** The share of sub-tasks that say what their parent says. */ same?: number | null }[];
  found: Record<string, { id: string; name: string; tasks: number; assigned: string[]; logged: string[]; last: string | null }[]>; epics: { id: string; name: string; in: Record<string, string>; tasks: number; due: string | null }[];
  none?: Record<string, { key: string; title: string }[]>; differs?: Record<string, { key: string; title: string; own: string; parent: string }[]> }
export interface TrackerMeta { /** #437: what a project may be here. */ shape?: JiraShapeRead; /** #30: the tracker's fields Vikha has no row for, `types` by name (absent - every type): a project moved out of it brings them. */ own?: { id: string; name: string; kind: WorkField['kind']; options?: string[]; types?: string[] }[]; /** The rules of Jira's own automation, read only. */ automations?: JiraRule[]; who?: string; /** #410: whose key it is; `app` - a service account's. */ me?: { name: string; app?: boolean }; /** When it was read. */ readAt?: string; /** Each chosen project's task types; a count is null when it could not be read. */ types?: { project: string; id: string; name: string; level: 'over' | 'task' | 'sub'; statuses: number | null; fields: number | null; /** #445: how many tasks it has. */ tasks?: number }[]; /** What came since the last refresh; `ask` - it needs a person's answer. */ fresh?: { kind: 'type' | 'status' | 'field'; name: string; ask: boolean }[]; /** What could not be read: the key lacks a right (its name as Jira writes it), or the read stopped halfway. */ unread?: { what: 'types' | 'statuses' | 'fields' | 'people' | 'automations'; project?: string; /** `key` - a key with scopes cannot read automations. */ why: 'right' | 'failed' | 'key'; right?: string }[]; projects?: { key: string; name: string }[]; fields?: { id: string; name: string; kind: 'option' | 'date' | 'number' }[]; /** What Jira may say of how an item ended. */ resolutions?: { name: string }[]; statuses?: { name: string; category: 'new' | 'indeterminate' | 'done' }[]; people?: { jira?: { /** The account's id. */ id?: string; /** null: Jira hides it. */ email: string | null; name: string; /** An app, not a person: never asked about. */ app?: boolean }[]; calendar?: { email: string; name: string }[]; signIn?: { email: string; name: string }[] } }
/** #410: reading Jira: at rest, under way, or stopped with a reason. */
export interface JiraReading { state: 'idle' | 'reading' | 'failed'; why?: string }
export type TestJira = (c: { site: string; email: string; token?: string }) => Promise<{ who: string; projects: { key: string; name: string }[] }>;
export type JiraMetaFn = (jira: WorkspaceSetup['jira'], projects: 'all' | string[]) => Promise<TrackerMeta>;
/** What a status says of the work: the board's column, the load, the rules and the reports read this, never the word. */
export type WorkMeaning = 'backlog' | 'todo' | 'progress' | 'review' | 'waiting' | 'blocked' | 'done' | 'canceled';
/** A task status of the workspace's own; `name` null - one Vikha always had, written in the page's language. */
export interface WorkStatus { id: string; name: string | null; means: WorkMeaning }
/** A task type of the workspace's own: its level, and the ids of its statuses (null - every one). */
/** #445: what a task type is: work, a question to somebody, a change request, nothing to count (GanttKinds). */
export type ItemMeans = 'work' | 'question' | 'change' | 'none';
export interface WorkType { id: string; name: string | null; level: 'over' | 'task' | 'sub'; statuses: string[] | null; /** #445: of a task type; absent - work. */ means?: ItemMeans }
/** A field of the workspace's own on its tasks: the choices of a list as words, the ids of the types that have it (null - every one). */
export interface WorkField { id: string; name: string; kind: 'text' | 'long' | 'number' | 'date' | 'option' | 'options' | 'person'; options?: string[]; types: string[] | null; required?: boolean }
export interface WorkLists { statuses: WorkStatus[]; types: WorkType[]; fields?: WorkField[] }
export interface WorkChange { action: 'work.add' | 'work.edit' | 'work.remove'; list: 'statuses' | 'types' | 'fields'; id: string; /** Where the removed one's tasks go; null - it had none. */ to?: string | null; by?: string | null; comment: string; summary: string }
/** #274: one of the people a connected tracker brings in, as it gives them. */
export type TrackerPerson = { id: string; name: string; email?: string | null; picture?: string | null };
/** #411: a move Jira allows for a task now: where it leads (`column` - what the workspace says that status means) and what Jira asks for on the way. */
export interface JiraMove { id: string; to: { name: string; column: GanttTask['status'] | 'canceled' }; fields?: { id: string; name: string; kind: 'option' | 'text'; required: boolean; options?: { value: string; label: string }[] }[] }
/** #411: the host's side of moving a Jira task: `onMove` keeps its promise when Jira has moved it; a rejection is Jira's reason. */
export interface JiraMoveHost { moves: (key: string) => Promise<JiraMove[]>; onMove: (key: string, move: JiraMove, values: Record<string, string>) => Promise<unknown> }
/** #412: a field of a Jira task as its type has it: `other` - a kind Vikha has no control for (`text`: what Jira shows); `vikha` - the task's own row that holds it already. */
export interface JiraField { id: string; name: string; kind: 'option' | 'options' | 'date' | 'number' | 'text' | 'other'; value: unknown; text?: string; required: boolean; /** Jira lets this person change it. */ edit: boolean; options?: { value: string; label: string }[]; long?: boolean; vikha?: 'due' | 'start' | 'assignee' }
export interface JiraFieldChange { id: string; from: unknown; to: unknown }
/** #412: a rejected save carries `conflict: JiraFieldClash[]` when the fields were changed in Jira after they were read. */
export interface JiraFieldClash { id: string; value: unknown; text?: string }
export interface JiraFieldsHost { fields: (key: string) => Promise<{ fields: JiraField[]; edit?: boolean }>; /** Absent - read only, `off` says why. */ onFields?: ((key: string, changes: JiraFieldChange[]) => Promise<unknown>) | null; off?: 'sync' | 'view' }
/** The line that says older data is shown. */
/** #456: why the last sync failed: the server's fixed kind beside its English sentence, shown while a kind has no text of its own. */
export interface SyncWhy { kind: 'signIn' | 'access' | 'missing' | 'busy' | 'silent' | 'unreadable' | 'other' | (string & {}); message?: string | null }
/** #268: what onRefresh resolves when no tracker is connected (or a rejection carrying `notConnected: true`): a calm line, the plan kept. */
export interface GanttNotConnected { notConnected: true }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  /** Jira's sprints, versions, components and history in the plan (#413). */ GanttSets: { list(data: GanttDataShape, kind: JiraSetKind, project: string): JiraSet[]; of(data: GanttDataShape, kind: JiraSetKind, id: string): JiraSet | null; tracks<T extends { start: IsoDate | null; due: IsoDate | null }>(sprints: T[]): T[][]; components(data: GanttDataShape): string[]; componentsOf(data: GanttDataShape, item: GanttItem): string[]; history(own: unknown[], jira: JiraHistoryEntry[], more?: boolean): { at: string; source: 'jira' | 'vikha' }[] };
  /** The fields of a Jira task (#412): the filled first, a value in words, what stops a save, what is sent, Jira's newer values taken in. */ GanttFields: { split(fields: JiraField[] | null, form?: boolean): { filled: JiraField[]; empty: JiraField[] }; text(f: JiraField, value?: unknown): string; editable(f: JiraField): boolean; problem(f: JiraField, value: unknown): string | null; changes(fields: JiraField[], values: Record<string, unknown>): JiraFieldChange[]; rebase(fields: JiraField[], clash: JiraFieldClash[]): JiraField[]; open(clash: JiraFieldClash[], answers: Record<string, 'mine' | 'theirs'>): JiraFieldClash[]; settled(values: Record<string, unknown>, answers: Record<string, 'mine' | 'theirs'>): Record<string, unknown> };
  GanttWork: { KINDS: WorkField['kind'][]; fieldsOf(data: any, item: any): JiraField[]; MEANINGS: Record<WorkMeaning, { status: string; column: string | null }>; STATUSES: WorkStatus[]; TYPES: WorkType[]; of(data: any): WorkLists; put(work: WorkLists, id: string): Pick<GanttItem, 'state' | 'status' | 'statusName' | 'column'>;
        stateOf(work: WorkLists, item: any): WorkStatus; kindOf(work: WorkLists, item: any): WorkType; baseOf(type: WorkType): GanttItem['type']; statusesFor(work: WorkLists, type: string, state?: string): WorkStatus[]; meaning(list: WorkStatus[], means: string): WorkStatus; named<T>(data: T): T;
        problem(work: WorkLists, list: 'statuses' | 'types' | 'fields', draft: any): Record<string, string>; keep(work: WorkLists, list: 'statuses' | 'types' | 'fields', id: string): { why: 'last' | 'type'; type: string | null } | null; used(data: any, list: 'statuses' | 'types' | 'fields', id: string): GanttItem[]; targets(data: any, list: 'statuses' | 'types' | 'fields', id: string): (WorkStatus | WorkType | WorkField)[];
        save(data: any, list: 'statuses' | 'types' | 'fields', draft: any): { work: WorkLists; items: GanttItem[]; moved: string[] }; remove(data: any, list: 'statuses' | 'types' | 'fields', id: string, to: string | null): { work: WorkLists; items: GanttItem[]; moved: string[] }; columnOf(status: WorkStatus): string; toColumn(work: WorkLists, item: any, column: string): WorkStatus | null; carry(data: any, project: string, fields?: TrackerMeta['own']): { work?: WorkLists; items: GanttItem[]; adds: { statuses: string[]; types: string[]; fields: string[] } }; match(work: WorkLists, list: 'statuses' | 'types' | 'fields', word: string, means: string): string };
  /** #437: what is a project, a client and a milestone in a connected Jira. */
      GanttShape: { QUIET_DAYS: number; clientStart(name: string): string | null; guess(shape: JiraShapeRead): { id: string; sure: boolean }; wayOf(ws: Partial<WorkspaceSetup>, shape: JiraShapeRead): string;
        projects(ws: Partial<WorkspaceSetup>, shape: JiraShapeRead, today: string): { id: string; name: string; tasks: number; assigned: string[]; logged: string[]; last: string | null; on: boolean; client: string | null; quiet: boolean; fresh: boolean }[];
        asks(ws: Partial<WorkspaceSetup>, shape?: JiraShapeRead): { way: boolean; fresh: string[] }; epics(ws: Partial<WorkspaceSetup>, shape: JiraShapeRead): { id: string; name: string; project: string | null; milestone: boolean }[];
        change(shape: JiraShapeRead, way: string, have: { name: string }[]): { n: number; same: string[]; apart: string[]; fresh: string[] }; types(ws: Partial<WorkspaceSetup>, types: TrackerMeta['types']): { name: string; means: ItemMeans; why: 'said' | 'name' | 'plain'; n: number }[];
        kept(ws: Partial<WorkspaceSetup>, shape: JiraShapeRead | undefined, today: string, types?: TrackerMeta['types']): Partial<WorkspaceSetup['jira']> };
}

// src/types/kit.d.ts - the kit: the atoms and small parts every screen is built from.

export interface SummaryBarProps { items: SummaryItem[]; label?: string; /** The view's controls, on the right. */ children?: ReactNode }
export interface MonthTableProps<M extends { from: DayNum; to: DayNum } = { from: DayNum; to: DayNum }> { label: ReactNode; months: M[]; rows: MonthRow<M>[]; currency: string; today: IsoDate; /** A month left out (counted under the table). */ hide?: ((m: M) => boolean) | null; note?: ReactNode }
export interface PrefProps { name: ReactNode; hint?: ReactNode; optional?: boolean; error?: string | null; field?: boolean; children: ReactNode | ((a: { id: string; describedBy?: string; invalid: boolean }) => ReactNode) }
/** One icon of the kit: a 16px stroke glyph in the current text colour. */
/** One icon of the kit: a Lucide glyph (ISC) in the current text colour, icon-l by default, an icon-line stroke at any size. */
export interface IconProps { name: string; /** A step of the icon scale (tokens icon-xs ... icon-xxl); `l` by default. */ size?: 'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl'; label?: string }
/** The one button of the kit: every text action on the page. */
export interface ButtonProps { kind?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost'; /** Sends its form. */ submit?: boolean; /** The name for readers where the same word stands on many rows; begins with the visible words. */ label?: string; icon?: string; href?: string; onClick?: () => void; busy?: boolean; pressed?: boolean; /** A disclosure: the part it shows in place is open (aria-expanded). */ expanded?: boolean; /** Only the icon shows (the label stays for readers): `true` below 1300px, `'narrow'` below 1180px. */ compact?: boolean | 'narrow'; title?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean; children: ReactNode }
/** A row of named figures. */
export interface FiguresProps { items: { key: string; label: string; value: string; tip?: string; tone?: 'good' | 'warn' | 'bad' | null; word?: string | null; sub?: string | null }[]; label?: string; size?: 's' | 'm' }
export interface ActionMenuProps { /** The button's name, with what it acts on. */ label: string; items: ActionMenuItem[]; onPick: (id: string) => void; defaultOpen?: boolean; /** Text on the button with a chevron, instead of «…». */ trigger?: string | null; /** #324: the button is a side-menu row with this icon; `folded` - the icon alone. */ side?: { icon?: string; /** In place of the icon. */ node?: ReactNode; /** Its second line. */ sub?: string | null; /** An icon at its end. */ end?: string; /** What it leads to is open. */ current?: boolean; folded?: boolean } | null; /** The button is this node alone. */ face?: ReactNode; /** Over the items: whom or what the menu is about. */ head?: ReactNode }
/** DepthButton: how deep a nesting list is open (1…levels), stepped one level per press. */
export interface DepthButtonProps { depth: number; levels: 2 | 3; /** What the next press does, by the depth it goes to. */ nameOf: (next: number) => string; onStep: (next: number) => void }
export interface IconButtonProps { icon: string; label: string; onClick?: () => void; disabled?: boolean; pressed?: boolean; /** A count on its corner; the caller puts it in `label` too. */ badge?: number; /** A link that opens in a new tab. */ href?: string }
/** The kit's base of every pressable surface: a plain `type="button"` that draws nothing of its own; other props go to the button. */
export interface PressableProps { className?: string; /** The name for readers, when the surface shows no words. */ label?: string; /** Its tooltip. */ tip?: string; children?: ReactNode; [prop: string]: unknown }
/** A row that shows or hides a part below it. */
export interface DisclosureProps { label: ReactNode; open: boolean; onToggle: () => void; /** The id of the part it shows. */ controls?: string; /** A quiet line after the label. */ meta?: ReactNode }
/** A box ticked or not. */
export interface CheckboxProps { checked: boolean; onChange: (checked: boolean) => void; /** The name for readers when the row's words are not its label. */ label?: string; disabled?: boolean }
/** A slider along a range of whole steps. */
export interface SliderProps { label: string; value: number; min: number; max: number; onChange: (n: number) => void; /** What the value means, read out instead of the number. */ valueText?: string }
export interface FileButtonProps { id: string; label: string; accept?: string; onFile: (file: File | null | undefined) => void; disabled?: boolean; invalid?: boolean; /** The picked file's name. */ name?: string | null }
export interface SplitterProps { label: string; value: number; min: number; max: number; onDrag?: (w: number | null) => void; /** It sizes the pane after it: dragging left widens. */ reverse?: boolean; onChange: (w: number) => void; onReset?: () => void; hint?: string; className?: string; style?: Record<string, string | number>; /** No line of its own at rest: the pane's border is the line. */ quiet?: boolean }
/** A switch among two to five options, one always chosen. */
/** InfoTip's props: a plain-words explanation of a term. */
export interface InfoTipProps { label: string; text: string }
export interface SegmentedProps<V extends string = string> { options: { value: V; label: string; /** Its full name: read out and its tooltip, where the label is short. */ name?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean }[]; value: V; onChange: (v: V) => void; label: string }
/** A labelled choice among many. */
/** The kit's own dropdown; an `all` first option is the unfiltered one. */
export interface SelectProps { label: string; options: { value: string; label: string; hint?: string; /** A shorter name for the closed button, when the label is too long for it. */ chosen?: string; /** More words the search finds it by. */ search?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean }[]; value: string; onChange: (v: string, typed?: string) => void; /** With `search`: what was typed or pasted as a choice of its own, or null. */ typed?: (text: string) => { value: string; label: string; hint?: string } | null; defaultOpen?: boolean; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean; /** The label is read out, not shown (the value names itself). */ hideLabel?: boolean; /** A long list: a search field on top of it, this its placeholder. */ search?: string }
export interface TextInputProps { id?: string; describedBy?: string; invalid?: boolean; value: string; onChange: (v: string) => void; onBlur?: () => void; placeholder?: string; multiline?: boolean; readOnly?: boolean; autoFocus?: boolean; maxLength?: number; label?: string; onKeyDown?: (e: KeyboardEvent) => void; rows?: number; /** `secret`: a token or a password, hidden and never autofilled. */ kind?: 'text' | 'email' | 'url' | 'address' | 'secret'; autoComplete?: string; /** Fixed words on either side of what is typed. */ before?: string; after?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean }
/** `onChange` gets `null` for empty and `NaN` for what is not a number. */
export interface NumberInputProps { id?: string; describedBy?: string; invalid?: boolean; value: number | null; onChange: (v: number | null) => void; decimals?: number; suffix?: string; readOnly?: boolean; autoFocus?: boolean; /** What an empty field stands for (the default), greyed. */ placeholder?: string; /** Its accessible name where no Pref names it (a table cell). */ label?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean }
export interface DateFieldProps { id?: string; describedBy?: string; invalid?: boolean; value: IsoDate | null; onChange: (v: IsoDate) => void; min?: IsoDate; max?: IsoDate; today?: IsoDate; readOnly?: boolean; placeholder?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean }
export interface StepperProps { label: string; value: number; min: number; max: number; onChange: (v: number) => void; format?: (v: number) => string; step?: number }
/** An on/off switch with its label. */
export interface FilterChipProps { label: string; checked?: boolean; onChange?: (checked: boolean) => void; icon?: string; /** A suggestion chip: pressed once, no state. */ onPick?: () => void }
export interface ToggleProps { label: string; checked: boolean; onChange: (checked: boolean) => void; /** In a row whose name says it: the label for readers only. */ hideLabel?: boolean; /** Set elsewhere: shown, not changed (the row's hint says where). */ disabled?: boolean }
/** A Jira status as a pill. */
export interface StatusPillProps { status: JiraStatus; /** #411: Jira's own word for it, when the task's type calls it otherwise. */ name?: string | null }
/** A short mark on a row. */
export interface TagProps { /** One status set for every screen. */ tone?: 'neutral' | 'info' | 'good' | 'warning' | 'danger'; children: ReactNode }
/** A number beside the label it counts. */
export interface CounterProps { value?: number; tone?: 'danger' | 'neutral' | 'accent' | 'warning'; /** The small badge: a dot, `label` (or the value) read out. */ dot?: boolean; /** Pinned to the positioned parent's top end, ringed, hidden from readers. */ over?: boolean; /** What a dot says to readers. */ label?: string }
/** A person as initials in a circle. */
/** The Vikha mark: the cube on its tile, or its outline in one colour. */
export interface AppMarkProps { size?: 's' | 'm' | 'l'; tone?: 'color' | 'mono'; /** The reader's name when it stands alone; without it, decorative. */ label?: string }
export interface AvatarProps { person: GanttPerson | null; size?: 's' | 'm' }
/** A grey placeholder block. */
export interface SkelProps { /** A CSS length or a size token's name. */ w?: string; /** A size token's name; skel-text by default. */ h?: string }
/** The body of a view that has nothing to draw. */
export interface StateViewProps { kind: 'empty' | 'noMatch' | 'error' | 'offline' | 'notConnected'; title?: string; body?: string; actionLabel?: string; onAction?: () => void; /** #324, `error`: the failed request's code. */ code?: string | null; /** #324, `error`: «Report this problem». */ reportLabel?: string; onReport?: (() => void) | null }
export interface StatusStripProps { /** #398, `owner`: the new owner's name, said to the former one; `was` - the former one's, said to the new. */ owner?: string | null; was?: string; /** `stale` - the data is older than the workspace allows (since, hours, reason). */ since?: string; hours?: number; reason?: string | SyncWhy | null; kind: '' | 'refreshFailed' | 'offline' | 'update' | 'archive' | 'stale' | 'noTracker' | 'owner'; asOf?: string; /** `update`: the newer version, its notes, and «Not now». */ version?: string; /** `update` with no `onAction`: this page's version - a reload already asked for did not open `version`. */ current?: string | null; notesUrl?: string | null; onDismiss?: () => void; payAsOf?: string | null; actionLabel?: string; onAction?: () => void }
/** The chart while the mirror is read. */
export interface ChartSkeletonProps { rows?: number }
export interface SearchFieldProps { label: string; value: string; onChange: (v: string) => void }
export interface CopyButtonProps { text: string; label?: string; kind?: 'primary' | 'secondary' | 'ghost'; compact?: boolean }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  /** A popover's place: the page's top layer (a portal into `.vk-app`), so nothing it sits in draws over it. */ Layer(p: { anchor: { current: Element | null } | null; children: ReactNode }): ReactNode;
  Icon(p: IconProps): ReactElement;
  ICON_NODES: Record<string, [string, Record<string, string>][]>;
  ICON_SOURCE: { name: string; version: string; licence: string; url: string };
  Pressable(p: PressableProps): ReactElement;
  Disclosure(p: DisclosureProps): ReactElement;
  Checkbox(p: CheckboxProps): ReactElement;
  Slider(p: SliderProps): ReactElement;
  FileButton(p: FileButtonProps): ReactElement;
  Button(p: ButtonProps): ReactElement;
  IconButton(p: IconButtonProps): ReactElement;
  ActionMenu(p: ActionMenuProps): ReactElement;
  DepthButton(p: DepthButtonProps): ReactElement;
  Splitter(p: SplitterProps): ReactElement;
  Segmented(p: SegmentedProps): ReactElement;
  InfoTip(p: InfoTipProps): ReactElement;
  CopyButton(p: CopyButtonProps): ReactElement;
  Select(p: SelectProps): ReactElement;
  /** Places a popover against the window beside its anchor; null until placed. */ usePlaced(open: boolean, anchor: { current: HTMLElement | null }, pop: { current: HTMLElement | null }, opts?: { /** A spacing token: the gap to the anchor. */ gap?: string; /** A spacing token: moves it that far to the left. */ dx?: string; match?: boolean; fit?: boolean; onLost?: () => void }): { left: number; top: number; maxHeight?: number; minWidth?: number } | null;
  Toggle(p: ToggleProps): ReactElement;
  InlineLink(p: { /** In the app: a button. */ onClick?: (() => void) | null; /** An address: a link. */ href?: string; /** Opens in a new tab. */ external?: boolean; children?: ReactNode }): ReactElement;
  DataTable<R = any>(p: { /** The table's name for readers. */ label: string; nameLabel: string; name: (row: R) => { id?: string; title: ReactNode; sub?: ReactNode; onOpen?: () => void }; cols: { key: string; label: string; num?: boolean; tip?: string | null; /** A band begins here. */ start?: boolean; cell: (row: R) => ReactNode; /** A second, quiet line under the value. */ sub?: (row: R) => ReactNode; tone?: (row: R) => 'loss' | 'gain' | null; groupCell?: (group: { key: string; title: ReactNode; rows: R[] }) => ReactNode; totalCell?: ReactNode; totalTone?: 'loss' | 'gain' | null }[]; rows?: R[]; groups?: { key: string; title: ReactNode; note?: ReactNode; rows: R[] }[]; rowKey: (row: R) => string; selectedKey?: string | null; ended?: (row: R) => boolean; bands?: { label: ReactNode; span: number }[]; total?: { label: ReactNode } | null }): ReactElement;
  Lead(p: { children?: ReactNode }): ReactElement;
  ToneText(p: { /** `danger` (late, overdue - the default), `warning`, `good`. */ tone?: 'danger' | 'warning' | 'good'; children?: ReactNode }): ReactElement;
  /** A figure in the mono face; `strong` - a total; `tone` - loss or gain. */ Num(p: { strong?: boolean; tone?: 'loss' | 'gain' | null; children?: ReactNode }): ReactElement;
  /** Secondary words in the muted ink. */ Meta(p: { /** A line of its own (a paragraph). */ block?: boolean; children?: ReactNode }): ReactElement;
  Checklist(p: { label: string; items: ChecklistItem[]; mode: 'read' | 'check' | 'edit'; onChange: (items: ChecklistItem[]) => void; addLabel?: string; readOnly?: boolean; empty?: string; error?: string | null }): ReactElement;
  /** A weighted scoring matrix: options in columns, criteria in rows, the totals (multicriteria decision analysis). */ ScoreMatrix<O extends { id: string; scores?: (number | null)[] } = { id: string; scores?: (number | null)[] }>(p: { label: string; criteria: { name: string; weight: number }[]; options: O[]; head: (o: O, i: number) => ReactNode; rows?: { key: string; name: ReactNode; cell: (o: O, i: number) => ReactNode }[]; score: (o: O) => number | null; chosen?: string | null; best?: string | null; mode: 'read' | 'edit'; onChange?: (x: { criteria: { name: string; weight: number }[]; options: O[] }) => void; newOption?: () => O; max?: number; readOnly?: boolean; error?: string | null }): ReactElement;
  SearchField(p: SearchFieldProps): ReactElement;
  FilterChip(p: FilterChipProps): ReactElement;
  Stepper(p: StepperProps): ReactElement;
  StatusPill(p: StatusPillProps): ReactElement;
  Tag(p: TagProps): ReactElement;
  /** #337: the «Soon» mark (Tag, info) the parts draw when the page passes `soon`. */ SoonMark(): ReactElement;
  Counter(p: CounterProps): ReactElement;
  Avatar(p: AvatarProps): ReactElement;
  AppMark(p: AppMarkProps): ReactElement;
  Skel(p: SkelProps): ReactElement;
  /** A size token's value in px (`tokenPx('sp-8')` = 8), a duration's in ms; read from the stylesheet. */ tokenPx(name: string): number;
  tokenMs(name: string): number;
  /** A token's value as written, for an SVG attribute. */ tokenRaw(name: string): string;
  StateView(p: StateViewProps): ReactElement;
  StatusStrip(p: StatusStripProps): ReactElement | null;
  Toast(p: { toast: { id: number; text: string; kind?: ToastKind; action?: { label: string; run: () => void } | null } | null; onDone: (id: number) => void }): ReactElement;
  ChartSkeleton(p: ChartSkeletonProps): ReactElement;
  TextInput(p: TextInputProps): ReactElement;
  NumberInput(p: NumberInputProps): ReactElement;
  DateField(p: DateFieldProps): ReactElement;
  parseNumber(text: string, lang: Lang): number | null;
  SavedSwitch(p: { name: string; hint?: string; on: boolean; onSave: (on: boolean) => Promise<unknown> }): ReactElement;
  SummaryBar(p: SummaryBarProps): ReactElement;
  Figures(p: FiguresProps): ReactElement;
  MonthTable(p: MonthTableProps<any>): ReactElement;
  MultiSelect(p: { label: string; options: { value: string; label: string; hint?: string; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean }[]; values: string[]; onChange: (v: string[]) => void; /** A filter: nothing chosen means all, said as a value. */ allLabel?: string; /** A choice still to make, faint. */ placeholder?: string; readOnly?: boolean; /** A card or a test shows the list open. */ defaultOpen?: boolean }): ReactElement;
  /** A row that opens what it names: a key or icon, the title and a line under it, an aside. */ ListRow(p: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; subTone?: 'danger' | null; aside?: ReactNode; compact?: boolean; /** The title wraps: a sentence. */ wrap?: boolean; /** #444: the row's own menu beside it, outside its press. */ act?: ReactNode; /** Absent: a plain row, its aside may hold a button. */ onClick?: () => void }): ReactElement;
  /** A section's title: a card's (m) or a page's (l), an aside quieter after it. */ SectionTitle(p: { size?: 'm' | 'l'; level?: 2 | 3; id?: string; aside?: ReactNode; children?: ReactNode }): ReactElement;
  /** What is wrong: under a field, or a banner of its own. */ FieldError(p: { id?: string; banner?: boolean; children?: ReactNode }): ReactElement;
  Pref(p: PrefProps): ReactElement;
  ReadRow(p: { name: ReactNode; hint?: ReactNode; children: ReactNode }): ReactElement;
  PrefGroup(p: { title?: ReactNode; /** Said in place of the card when the group has nothing. */ empty?: string | null; children?: ReactNode }): ReactElement;
}

// src/types/money.d.ts - the money: payments, costs, rates, budgets, fees, acceptance, points.

/** The plan the page draws: the mirror's items plus the three sources of our own. */
/** One payment of the PM's local file me/finance/payments.json. */
export interface GanttPayment {
  id: string; project: string; title: string;
  /** The milestone epic that triggers it; `null` for an advance or a monthly fee, due by its contract date. */
  epic: string | null;
  /** The invoice task's key in Jira (type Task, label `invoice`); `null` before Jira or when it is missing. */
  task: string | null;
  amount: number; currency: 'USD' | 'EUR' | string; /** null - no day is agreed. */ dueByContract: IsoDate | null;
  /** A milestone payment's kind: `after` (default) on acceptance - the milestone's date or the day it closed + `termsDays`; `before` a prepayment for its work, due by `dueByContract`. A milestone may have several (50/50 and so on). Work may start before a prepayment comes. */
  trigger?: 'before' | 'after';
  /** Days after acceptance (`after` only). */
  termsDays: number;
  invoices: { number: string; date: IsoDate; amount: number }[];
  /** #444: a person said the money has not come, as of that day (payment.notCome; taken back - payment.unsaid). */
  notCome?: { date: IsoDate; by: string } | null;
  /** #447: the day of the money a person confirmed (payment.forecast). */
  forecast?: { day: IsoDate; by: string; on: IsoDate } | null;
  /** #447: only its days are known, the amount is closed for the viewer's role (`payDays`). */
  closed?: boolean;
  /**
   * Money received, in the contract currency. `rate`: reporting-currency units per unit on that day (none when the
   * contract is in the reporting currency; `null` when not yet written: the warning noRate). `converted`: what was
   * exchanged and at the bank's rate.
   */
  received: { date: IsoDate; amount: number; /** The invoice it paid (its number); none: filled into the invoices oldest first. */ invoice?: string | null; rate?: number | null; /** Where the rate came from: the NBU's official rate of that day, or typed by hand (the bank's). */ rateSource?: 'nbu' | 'manual'; converted?: { date: IsoDate; amount: number; rate: number }[] }[];
  /** Every change, as the host keeps it (newest last); absent for a payment from before the log. */
  log?: PaymentLogEntry[];
}
/** One change of a payment: when (Kyiv, «2026-12-03T14:05»), who (a person id), what, and why. */
export interface PaymentLogEntry { at: string; by: string; action: PaymentAction; summary: string; comment: string; /** `false`: the step names no sum, so a role with closed amounts reads it too. */ money?: boolean; /** The fields as they were before a payment.edit - the step can be restored. */ before?: Partial<GanttPayment>; /** #458: the same fields after it; absent - read from the later steps. */ after?: Partial<GanttPayment> }
/** The page records only money received; payments, invoices and terms come from the contracts. */
export type PaymentAction = 'receipt.add' | 'receipt.edit' | 'receipt.delete' | 'receipt.restore' | 'payment.edit' | 'payment.restore' | 'payment.assign' | 'payment.forecast' | 'payment.notCome' | 'payment.unsaid';
/** What the receipt form sends with a payment: the page adds `by`; the host adds `at` and keeps it in the payment's log. */
export interface PaymentChange { action: PaymentAction; by: string; comment: string; summary: string; before?: Partial<GanttPayment> }
/** One line of a payments file - its project by name, code or a former name. */
export interface PaymentFileRow { id?: string; project: string; title: string; amount: number; currency: string; dueByContract: string | null }
/** A procurement (GanttCosts, «Procurement»): a tool or subscription, a contractor, a one-off purchase; a project's own (direct) or shared (indirect). */
export interface GanttCost { id: string | null; /** `fee`: a commission or referral fee paid out of what came in (an expense of obtaining a contract; revenue stays gross). */ kind: 'tool' | 'contractor' | 'other' | 'fee' | 'overhead'; /** An overhead only: what it is for. */ category?: 'rent' | 'bank' | 'accounting' | 'legal' | 'taxes' | 'office' | 'other'; title: string; /** A fee: to whom (optional). */ vendor: string; /** The project it serves; null: shared by the company. A fee tied to payments: the project of the largest share. */ project: string | null; /** A fee only: the client payments it was paid for, one or several; its cost goes to their projects by the money each brought. */ payments?: string[]; /** A fee: the agreement it was paid under (GanttFees), or null - a one-off. */ rule?: string | null; /** A one-off in another currency: the rate of its day (NBU, or typed). */ rate?: number | null; rateSource?: 'nbu' | 'manual'; /** The make-or-buy decision it carries out (GanttSourcing). */ sourcing?: string; amount: number; currency: string; billing: 'month' | 'year' | 'once'; /** First day; a one-off's payment day. */ from: IsoDate; /** Last day; null until cancelled (and for a one-off). */ to: IsoDate | null; seats: number | null; owner: string | null; note: string; log: { at: string; by: string; action: string; summary: string; comment: string }[] }
export interface CostChange { action: 'cost.add' | 'cost.edit' | 'cost.delete' | 'cost.restore'; by: string; comment: string; summary: string }
/** A person's pay from a day (our database, GanttFinance): by the hour, or a monthly salary; a history, so a raise never reprices the past. */
export interface GanttRate { id: string | null; person: string; basis: 'hour' | 'month'; amount: number; currency: string; from: IsoDate; log: PaymentLogEntry[] }
/** A project's budget: the cost baseline - what its work and purchases may cost in all. */
export interface GanttBudget { project: string; amount: number; currency: string; /** Its split over the milestones (G-2): an epic key → its share, in the budget's currency. */ milestones?: Record<string, number>; /** Inside the budget, for the known risks. */ contingency?: number; /** Above the budget, for what nobody foresaw. */ management?: number; log: PaymentLogEntry[] }
export interface RateChange { action: 'rate.add' | 'rate.edit' | 'rate.delete' | 'rate.restore'; by: string; comment: string; summary: string }
export interface BudgetChange { action: 'budget.set'; by: string; comment: string; summary: string }
export type FinancePeriod = 'month' | 'quarter' | 'year' | 'all';
/** A project's forecast to its end (GanttFinance.forecast). */
export interface FinanceForecast { actual: number; remainingLabour: number; remainingHours: number; unratedHours: number; remainingDirect: number; eac: number; end: IsoDate; bac: number | null; vac: number | null; contract: number; forecastMargin: number | null }
/** A project's P&L row for a period (GanttFinance.pnl). */
export interface FinanceRow { project: GanttProject; /** Has revenue (GanttFinance.paid); an unpaid project has costs only. */ paid: boolean; received: number; estimated: boolean; hours: number; labour: number; unrated: number; /** Non-billable hours and what they cost (inside labour). */ nbHours: number; nbCost: number; /** Labour holds a PM's split by hand: an estimate. */ split: boolean; direct: number; shared: number; cost: number; margin: number; marginPct: number | null; forecast: FinanceForecast }
/** A project's P&L for a period split by its milestones (GanttFinance.byMilestone). */
export interface FinanceByMilestone { from: DayNum; to: DayNum; rows: { key: string; item: GanttItem | null; kind: 'milestone' | 'outside' | 'loe'; received: number; estimated: boolean; hours: number; labour: number; unrated: number; shared: number; cost: number; margin: number; marginPct: number | null }[]; direct: number; total: { received: number; cost: number; margin: number } }
/** A milestone's share of its project's budget and its forecast (GanttFinance.milestoneBudget). */
export interface MilestoneBudget { bac: number | null; actual: number; left: number; leftHours: number; unratedHours: number; eac: number; vac: number | null }
/** A bonus (GanttPayroll): labour on its day, a project's or the company's. */
export interface GanttBonus { id: string; person: string; amount: number; currency: string; date: IsoDate; project: string | null; note: string; log: PaymentLogEntry[] }
/** A payout of pay (GanttPayroll) for a month. */
export interface GanttPayout { id: string; person: string; month: string; amount: number; currency: string; date: IsoDate; note: string; log: PaymentLogEntry[] }
/** A commission agreement (GanttFees): a share or a sum of every receipt from a client's projects. */
export interface GanttFeeRule { id: string; payee: string; /** The payee's person in the stakeholder register. */ contact?: string | null; basis: 'percent' | 'fixed'; percent: number | null; amount: number | null; currency: string | null; projects: string[]; from: IsoDate; until: IsoDate | null; note: string; log: PaymentLogEntry[] }
/** A milestone's acceptance (GanttAcceptance; project practice, the client accepts the result): one per epic key. */
export interface GanttAcceptanceRecord { /** #447: a client's own version: each point's words and whether it is ready, nothing else. */ plain?: boolean; milestone: string; criteria: AcceptancePoint[]; state: 'draft' | 'submitted' | 'accepted' | 'rejected'; /** A stakeholder id. */ to: string | null; submitted: IsoDate | null; decided: IsoDate | null; remarks: string; link: string; log: PaymentLogEntry[] }
/** #447: one thing the client checks before they pay; `free` - by the contract it does not hold the payment; `proposal` - an agent's, a person confirms it. */
export interface AcceptancePoint extends ChecklistItem { id?: string; tasks?: string[]; free?: boolean; change?: string | null; waits?: { who: string | null; need: string; since: IsoDate } | null; evidence?: { link?: string; note?: string; by: string; on: IsoDate } | null; proposal?: { agent: string; link?: string; note?: string; on?: IsoDate } | null }
export type PointState = 'changed' | 'client' | 'none' | 'doing' | 'ready';
export interface PointHolder { why: 'change' | 'client' | 'question' | 'task' | 'check' | 'nobody' | 'noTask'; who: string | null; client: boolean; need: string | null; since: IsoDate | null; days: number | null; key: string | null }
export interface PointsSeen { at?: IsoDate; day: IsoDate | null; points: { [id: string]: { state: PointState; who: string | null } } }
export interface PaymentRead { points: (AcceptancePoint & { state: PointState; holder: PointHolder | null; day: IsoDate | null; again: IsoDate | null; orphan: boolean })[]; slow: (AcceptancePoint & { holder: PointHolder | null }) | null; shown: IsoDate | null; day: IsoDate | null; silent: IsoDate | null; answer: IsoDate | null; unknown: boolean; fixed: boolean; sent: boolean; confirmed: GanttPayment['forecast']; stale: boolean; ready: number; total: number }
/** One item's money for all time (GanttFinance.itemMoney). */
export interface ItemMoney { hours: number; labour: number; unrated: number; shared: number; cost: number; received: number | null; receivedBy: 'payments' | 'estimate' | null; margin: number | null; marginPct: number | null }
/** Money in and out of one calendar month (GanttFinance.months). */
export interface FinanceMonth { from: DayNum; to: DayNum; inflow: number; labour: number; /** The company's bench; 0 for a project. */ bench: number; direct: number; shared: number; outflow: number; net: number; cum: number; estimated: boolean }
export type RateWriter = EditWriter & { onSave: (rate: GanttRate, change: Omit<RateChange, 'by'>) => Promise<GanttRate> };
/** usePayDraft's result: pay edited in place in the people's setup, saved together with one comment. */
export interface PayDraft { valueOf(personId: string): { basis: 'hour' | 'month'; amount: number | null; currency: string; from: string | null }; set(personId: string, field: 'basis' | 'amount' | 'currency' | 'from', value: unknown): void; kindOf(personId: string): 'new' | 'fix' | null; dropped(rateId: string): boolean; toggleDrop(rateId: string): void; count: number; form: unknown; err(personId: string, field: 'amount' | 'from'): string | null; submit: (e?: unknown) => void; discard(): void }
/** A row of MonthTable: how to read a month into a figure, and how to show it. */
export interface MonthRow<M> { key: string; label: ReactNode; value: (m: M) => number | null; signed?: boolean; approx?: (m: M) => boolean; tone?: (m: M) => 'loss' | 'gain' | 'overdue' | null; muted?: boolean; strong?: boolean }
export interface CostEdit { people: GanttPerson[]; author: string | null; onAuthor: ((id: string) => void) | null; getRate?: PaymentEdit['getRate']; onSave: (next: GanttCost, change: Omit<CostChange, 'by'>) => Promise<GanttCost> }
/** A payment read: dates, state and marker tone (`GanttPay.info`). */
export interface GanttPaymentInfo {
  expected: IsoDate | null; solid: IsoDate | null; contract: IsoDate; late: number; received: number; share: number;
  state: 'paid' | 'partly' | 'invoiced' | 'none'; tone: 'paid' | 'invoiced' | 'none' | 'unconfirmed' | 'overdue'; overdue: boolean; overdueDays: number; /** #444: its day has passed and it is not known whether the money came. */ unconfirmed: boolean; /** Days since its day, overdue or not confirmed. */ waitDays: number;
  task: GanttItem | null; epic: GanttItem | null; moves: number;
  /** Each receipt read: its $ value at its day's rate (planning rate, `rateMissing`, when none), conversions with their realised exchange difference `fx`, and what is still `held` in the contract currency. */
  receipts: { index: number; date: IsoDate; amount: number; invoice: string | null; rate: number | null; rateSource: 'nbu' | 'manual' | null; usd: number; rateMissing: boolean; held: number;
    conversions: { date: IsoDate; amount: number; rate: number; usd: number; fx: number }[] }[];
  receivedUsd: number; fx: number; held: number; rateMissing: number;
}
/** A month of the Payments view's month table, in the reporting currency (USD). */
export interface MoneyMonth { from: DayNum; to: DayNum; contract: number; /** Still to come: due that month, not received, not overdue. */ expected: number; received: number; /** Commissions and referral fees paid out of what came in (GanttCosts kind fee), by their day. */ paidOut: number; /** received − paidOut: «Net». */ net: number; /** Still out of payments due that month whose day has passed (never in `expected`). */ overdue: number; /** Realised exchange differences of the month's conversions. */ fx: number; /** A receipt in it has no recorded rate (counted at the planning rate). */ estimated: boolean; /** Nothing by contract, expected or received: labelled «no payments». */ empty: boolean }
/** A receivable the chart cannot place on a project row or a month: `noProject` (filed under a client that is not a project in Jira), `noDate` (no date by contract and no invoice date). */
export interface UnplacedPayment { id: string; /** The client or project name it was filed under. */ label: string; title: string; amount: number; currency: string; dueByContract: IsoDate | null; received: GanttPayment['received']; /** Every change, kept off the chart too (#458). */ log?: PaymentLogEntry[]; reason: 'noProject' | 'noDate' }
/** The PM's split of a person's salary month over the projects, by hand (GanttFinance.monthSplit): the rest is the bench. */
export interface GanttShare { id: string | null; person: string; /** «2026-11». */ month: string; /** Each project's share of the month's pay, 0…1; the sum at most 1. */ split: Record<string, number>; note?: string; log: PaymentLogEntry[] }
/** What the page hands its payment panels when it can save (GanttApp builds it from its props). */
export interface PaymentEdit {
  onSave: (next: GanttPayment, change: Omit<PaymentChange, 'by'>) => Promise<GanttPayment>;
  getRate?: (date: IsoDate, currency: string) => Promise<number | null>;
  people: GanttPerson[];
  author: string | null;
  /** Absent when the host knows who is entering. */
  onAuthor?: ((id: string | null) => void) | null;
}
/** useDayRate's result: the day's rate of money in another currency. */
export interface DayRate { foreign: boolean; rate: { v: number | null; src: 'nbu' | 'manual' }; setRate(r: { v: number | null; src: 'nbu' | 'manual' }): void; nbu: { v?: number | null; loading: boolean; off: boolean } }
/** The day a payment is expected and what it is counted from (`GanttPay.expectedDue`, `GanttDomain.expectedDue`). */
export interface ExpectedDue {
  /** Null for a payment on acceptance with no day to count from. */ day: IsoDate | null;
  /** `contract`: a prepayment or a payment of no milestone; `invoice`: its first invoice; `accepted`: the day the client accepted; `forecast`: the milestone's close or due day. */ basis: 'contract' | 'invoice' | 'accepted' | 'forecast';
  /** The day `day` is counted from (terms are added to it); null by contract. */ from: IsoDate | null;
}

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  /** The chart's rules as pure functions; nothing is stored, everything is recomputed on load. */
      /** The one seam the domain's rules are read through: the host's rule when GanttApp's `rules` passes it, else the bundle's own. */
      /** #447: what a client checks before they pay, who holds it, the day the money comes. */
      GanttPoints: { STATES: PointState[]; works(data: GanttDataShape, day: number): boolean; workAfter(data: GanttDataShape, from: IsoDate, days: number): IsoDate; list(data: GanttDataShape, milestone: string): AcceptancePoint[]; stateOf(data: GanttDataShape, point: AcceptancePoint): PointState; holder(data: GanttDataShape, point: AcceptancePoint): PointHolder | null; orphan(data: GanttDataShape, point: AcceptancePoint): boolean; recheck(data: GanttDataShape, point: AcceptancePoint): IsoDate | null; readyDay(data: GanttDataShape, point: AcceptancePoint): IsoDate | null; apart(data: GanttDataShape, milestone: string): GanttItem[];
        money(data: GanttDataShape, payment: GanttPayment, shown: IsoDate): { answer: IsoDate; answered: IsoDate; silent: IsoDate | null }; forecast(data: GanttDataShape, payment: GanttPayment): { points: AcceptancePoint[]; slow: PaymentRead['slow']; shown: IsoDate | null; sent: IsoDate | null; answer: IsoDate | null; answered: IsoDate | null; silent: IsoDate | null } | null; read(data: GanttDataShape, payment: GanttPayment): PaymentRead | null; contract(data: GanttDataShape, project: string): { currency: string; total: number; came: number; left: number }[]; seen(data: GanttDataShape, payment: GanttPayment): PointsSeen | null; since(data: GanttDataShape, payment: GanttPayment, was: PointsSeen | null): { days: number | null; from: IsoDate | null; to: IsoDate | null; points: { id: string; text: string; was: PointState | null; now: PointState; wasWho: string | null; who: string | null }[] } | null; next(data: GanttDataShape, project: string): GanttPayment | null };
  /** Payments: dates, state, month totals and the four payment warnings; amounts only from the local file. */
      /** The reporting currency, the planning rates, the calendar months (shared by payments and procurements). */
      GanttMoney: { reporting(data: GanttDataShape): string; toReporting(data: GanttDataShape, amount: number, currency: string): number; currencies(data: GanttDataShape): string[]; monthsBetween(from: DayNum, to: DayNum): { from: DayNum; to: DayNum }[] };
  /** Procurements: per project (direct) and shared (indirect), what they cost a month in the reporting currency. */
      GanttFinance: { gateLabour(data: GanttDataShape, pid: string): { hours: number; money: number }; budgetBasis(data: GanttDataShape, pid: string): { hoursProject: boolean; labour: number; gateHours: number; gateMoney: number; agents: number; runCap: number | null; purchases: number; shared: number; total: number; contract: number }; agentCost(data: GanttDataShape, pid: string, from: DayNum, to: DayNum): number; agentLeft(data: GanttDataShape, pid: string, milestone?: string): { cost: number; stories: number; basis: number | null }; BASES: GanttRate['basis'][]; PERIODS: FinancePeriod[]; rates(data: GanttDataShape): GanttRate[]; ratesOf(data: GanttDataShape, person: string): GanttRate[]; rateOn(data: GanttDataShape, person: string, day: IsoDate): GanttRate | null;
        hourly(data: GanttDataShape, r: GanttRate | null): number; monthHours(data: GanttDataShape, person: string): number; impliedHourly(data: GanttDataShape, person: string, r: Pick<GanttRate, 'amount' | 'currency'>): number;
        labour(data: GanttDataShape, from: DayNum, to: DayNum): { hours: number; cost: number; unrated: number; idle: number; bench: number; benchHours: number; nbHours: number; nbCost: number; byPerson: Record<string, { hours: number; billable: number; available: number; bench: number; benchHours: number }>; byProject: Record<string, { hours: number; cost: number; unrated: number; nbHours?: number; nbCost?: number; estimate?: boolean; /** A PM's split on a project the person logged nothing on: on no item. */ unkeyed?: number }>; byKey: Record<string, { hours: number; cost: number; unrated: number }> }; milestoneOf(data: GanttDataShape, key: string): string | null; byMilestone(data: GanttDataShape, project: string, period: FinancePeriod): FinanceByMilestone; itemMoney(data: GanttDataShape, key: string): ItemMoney | null; workLeft(data: GanttDataShape, pick: (it: GanttItem) => boolean): { hours: number; labour: number; unrated: number }; milestoneBudget(data: GanttDataShape, key: string): MilestoneBudget | null; budgetSplit(data: GanttDataShape, project: string): { rows: (MilestoneBudget & { item: GanttItem })[]; split: number; contingency: number; rest: number } | null; reserves(data: GanttDataShape, project: string): { contingency: number; management: number; drawnC: number; drawnM: number; leftC: number; leftM: number; register: number; total: number } | null;
        sharedSplit(data: GanttDataShape, from: DayNum, to: DayNum): { byProject: Record<string, number>; byKey: Record<string, number>; total: number; procurement: number; idle: number; unallocated: number };
        directCost(data: GanttDataShape, pid: string, from: DayNum, to: DayNum): number; received(data: GanttDataShape, pid: string, from: DayNum, to: DayNum): { sum: number; estimated: boolean };
        span(data: GanttDataShape, period: FinancePeriod): { from: DayNum; to: DayNum }; budgetOf(data: GanttDataShape, pid: string): GanttBudget | null; forecast(data: GanttDataShape, pid: string): FinanceForecast;
        pnl(data: GanttDataShape, period: FinancePeriod, opts?: { project?: string | string[] }): { from: DayNum; to: DayNum; rows: FinanceRow[]; total: Omit<FinanceRow, 'project' | 'forecast' | 'paid'>; /** The paid projects' sums and the unpaid ones'. */ paid: Omit<FinanceRow, 'project' | 'forecast' | 'paid'>; unpaid: Omit<FinanceRow, 'project' | 'forecast' | 'paid'>; /** The company: everything received less all pay (the bench too), purchases, commissions and overhead. */ company: { received: number; estimated: boolean; pay: number; other: number; cost: number; net: number; netPct: number | null; bench: number; benchHours: number }; bench: number; benchHours: number; unallocated: number; idle: number; sharedProcurement: number };
        months(data: GanttDataShape, period: FinancePeriod, opts?: { project?: string | string[] }): FinanceMonth[];
        edit: { saveRate(list: GanttRate[], r: GanttRate): GanttRate[]; dropRate(list: GanttRate[], id: string): GanttRate[]; saveBudget(list: GanttBudget[], b: GanttBudget): GanttBudget[] };
        /** A project with revenue (a contract, payments) - or the mark the plan keeps on it without money. */ paid(data: GanttDataShape, pid: string | null): boolean; /** The worklog's own mark, else the project's rule. */ billable(data: GanttDataShape, w: { key: string; billable?: boolean | null }): boolean; /** A person's hours available in a stretch of a month (the norm less time off). */ available(data: GanttDataShape, person: string, m: { from: DayNum; to: DayNum }, a: DayNum, b: DayNum): number; shareOf(data: GanttDataShape, person: string, month: string): GanttShare | null; monthSplit(data: GanttDataShape, person: string, m: { from: DayNum; to: DayNum }, a: DayNum, b: DayNum, pay: number, hoursByProject: Record<string, number>): { byProject: Record<string, number>; bench: number; estimate: boolean }; utilization(data: GanttDataShape, from: DayNum, to: DayNum): { person: string; available: number; hours: number; billable: number; nonBillable: number; utilization: number | null; benchHours: number }[]; editShare: { save(list: GanttShare[], x: GanttShare): GanttShare[]; drop(list: GanttShare[], id: string): GanttShare[] } };
  GanttPayroll: { bonuses(data: GanttDataShape): GanttBonus[]; payouts(data: GanttDataShape): GanttPayout[]; monthKey(iso: IsoDate): string; month(key: string): { key: string; from: DayNum; to: DayNum }; months(data: GanttDataShape): string[]; people(data: GanttDataShape, key: string): GanttPerson[]; of(data: GanttDataShape, person: string, key: string): { person: string; key: string; rate: unknown; hours: number; unrated: number; work: number; byProject: Record<string, { hours: number; cost: number }>; bonuses: GanttBonus[]; bonus: number; payouts: GanttPayout[]; paid: number; due: number; owed: number; closed: boolean }; summary(data: GanttDataShape, key: string, only?: string[] | null): { due: number; paid: number; owed: number; bonus: number; people: number }; unpaid(data: GanttDataShape): { person: string; key: string; owed: number }[]; defaultMonth(data: GanttDataShape): string; bonusCost(data: GanttDataShape, from: DayNum, to: DayNum): { byProject: Record<string, number>; company: number }; edit: { save<T extends { id: string | null }>(list: T[], x: T): T[]; drop<T extends { id: string | null }>(list: T[], id: string): T[] } };
  GanttFees: { BASES: GanttFeeRule['basis'][]; all(data: GanttDataShape): GanttFeeRule[]; byId(data: GanttDataShape, id: string): GanttFeeRule | null; runs(r: GanttFeeRule, day: IsoDate): boolean; state(data: GanttDataShape, r: GanttFeeRule): 'active' | 'planned' | 'ended'; accrued(data: GanttDataShape, r: GanttFeeRule): { payment: string; title: string; project: string; date: IsoDate; received: number; currency: string; fee: number; feeCurrency: string; feeUsd: number }[]; payouts(data: GanttDataShape, r: GanttFeeRule): GanttCost[]; oneOffs(data: GanttDataShape): GanttCost[]; totals(data: GanttDataShape, r: GanttFeeRule, period?: { from: DayNum; to: DayNum }): { accrued: number; paid: number; owed: number }; owedIn(data: GanttDataShape, r: GanttFeeRule): { amount: number; currency: string }; summary(data: GanttDataShape, period: { from: DayNum; to: DayNum }, projects?: string[] | null): { owed: number; accrued: number; paid: number; share: number | null; active: number }; owing(data: GanttDataShape): { rule: GanttFeeRule; owed: number }[]; edit: { save(list: GanttFeeRule[], r: GanttFeeRule): GanttFeeRule[]; drop(list: GanttFeeRule[], id: string): GanttFeeRule[] } };
  GanttAcceptance: { /** The working days a project's client has to answer (its plan's). */ limit(data: GanttDataShape, pid: string): number;  STATES: GanttAcceptanceRecord['state'][]; STAGES: ('working' | 'ready' | 'submitted' | 'rejected' | 'accepted')[]; /** Working days a client may take before it is late. */ WAIT: number; /** Days before a due day by which criteria should be agreed. */ SOON: number; verified(data: GanttDataShape, key: string): boolean; needsCriteria(data: GanttDataShape, ms: GanttItem): boolean; all(data: GanttDataShape): GanttAcceptanceRecord[]; of(data: GanttDataShape, key: string): GanttAcceptanceRecord | null; milestones(data: GanttDataShape): GanttItem[]; stage(data: GanttDataShape, ms: GanttItem): 'working' | 'ready' | 'submitted' | 'rejected' | 'accepted'; waiting(data: GanttDataShape, ms: GanttItem): number | null; criteria(data: GanttDataShape, key: string): { met: number; total: number }; payments(data: GanttDataShape, key: string): GanttPayment[]; summary(data: GanttDataShape, list: GanttItem[]): { ready: number; submitted: number; late: number; rejected: number; accepted: number; noCriteria: number }; edit: { save(list: GanttAcceptanceRecord[], a: GanttAcceptanceRecord): GanttAcceptanceRecord[] } };
  GanttCosts: { KINDS: GanttCost['kind'][]; /** The kinds «Procurement» lists. */ PROCUREMENT: GanttCost['kind'][]; CATEGORIES: NonNullable<GanttCost['category']>[]; BILLING: GanttCost['billing'][]; all(data: GanttDataShape): GanttCost[]; byId(data: GanttDataShape, id: string): GanttCost | null; forProject(data: GanttDataShape, pid: string): GanttCost[]; shared(data: GanttDataShape): GanttCost[]; state(data: GanttDataShape, c: GanttCost): 'planned' | 'active' | 'ended' | 'paid'; perMonth(data: GanttDataShape, c: GanttCost): number; inMonth(data: GanttDataShape, c: GanttCost, from: DayNum, to: DayNum): number; months(data: GanttDataShape, from: DayNum, to: DayNum, opts?: { project?: string | string[]; kinds?: GanttCost['kind'][] }): { from: DayNum; to: DayNum; direct: number; shared: number; total: number }[]; thisMonth(data: GanttDataShape, opts?: { project?: string | string[]; kinds?: GanttCost['kind'][] }): { from: DayNum; to: DayNum; direct: number; shared: number; total: number }; onceUsd(data: GanttDataShape, c: GanttCost): number; /** Where a cost goes: `{projectId: share}`, empty when shared. */ shares(data: GanttDataShape, c: Pick<GanttCost, 'kind' | 'project'> & { payments?: string[] }): Record<string, number>; fees(data: GanttDataShape, opts?: { project?: string | 'all'; payment?: string }): GanttCost[]; edit: { save(list: GanttCost[], c: GanttCost): GanttCost[]; drop(list: GanttCost[], id: string): GanttCost[] } };
  GanttPay: { info(data: GanttDataShape, p: GanttPayment): GanttPaymentInfo; /** The bundle's own expected day; parts read it through GanttDomain.expectedDue. */ expectedDue(data: GanttDataShape, p: GanttPayment): ExpectedDue; 
        /** The payment with one receipt added (no index), replaced or removed; pure. */
        edit: { receipt(p: GanttPayment, r: GanttPayment['received'][number], index?: number | null): GanttPayment; dropReceipt(p: GanttPayment, index: number): GanttPayment; }; toUsd(data: GanttDataShape, amount: number, currency: string): number; receiptUsd(data: GanttDataShape, p: GanttPayment, r: GanttPayment['received'][number]): number | null; overdue(data: GanttDataShape, opts?: { project?: string | 'all' }): { usd: number; count: number; oldestDays: number; ids: string[] }; /** #444: past its day, not known whether the money came. */ unconfirmed(data: GanttDataShape, opts?: { project?: string | 'all' }): { usd: number; count: number; oldestDays: number; ids: string[] }; reporting(data: GanttDataShape): string; forProject(data: GanttDataShape, pid: string): GanttPayment[]; forEpic(data: GanttDataShape, key: string): GanttPayment[]; byKey(data: GanttDataShape, key: string): GanttPayment | null; months(data: GanttDataShape, from: DayNum, to: DayNum, opts?: { project?: string | 'all' }): MoneyMonth[]; warnings(data: GanttDataShape): GanttWarning[] };
}

// src/types/people.d.ts - the people: who they are, their time off and calendar, teams, access, invitations.

/** A person's card (PersonDialog): role, email, chat, time zone for everyone; agreement and terms only with the money right. */
export interface PersonCard { role?: string; email?: string; chat?: string; tz?: string; contract?: 'none' | 'contractor' | 'employee' | 'other'; contractFrom?: IsoDate | null; contractTo?: IsoDate | null; terms?: string; log?: { at: string; by: string; action: string; summary: string; comment: string }[] }
export interface GanttPerson { id: string; name: string; short: string; /** Hours a week, from the morning bot's config. */ norm: number; /** Hours a month set in Settings (via `GanttView.withSettings`): the load's norm when present. */ hoursMonth?: number; /** The person's card: shared fields, and those only the money right sees. */ card?: PersonCard; /** #424: their own working week, the earliest first; none: Monday to Friday. */ weeks?: PersonWeekRecord[]; /** #425: the country whose public holidays are their days off, the earliest first; none: the workspace's. */ countries?: { from: IsoDate; country: string | null }[]; /** #426: the days of leave a year; none: not counted. Sent to the person and to those who may edit time off. */ leave?: { days: number } | null }
/** #424: the hours of each day, Monday first (0: not worked), from a day until the next record's. */
/** One public holiday; its name in words, or by language. */
export interface PublicHoliday { date: IsoDate; name: string | { ru: string; uk: string; en: string } }
/** The countries' lists, the workspace's country, the days it works on all the same (`off`) and the days it adds (`own`). */
export interface PublicHolidays { country: string; lists: Record<string, PublicHoliday[]>; off: IsoDate[]; own: PublicHoliday[] }
export interface PersonWeekRecord { from: IsoDate; hours: number[] }
/** A person's time off (GanttTimeOff): asked for, decided on. The kind, the note, the reason and the log reach only the person and those who decide. */
export interface GanttTimeOffRecord { id?: string; person: string; from: IsoDate; to: IsoDate; hours?: number | null; kind?: 'leave' | 'sick' | 'unpaid' | 'other'; note?: string; state?: 'asked' | 'approved' | 'declined' | 'withdrawn'; reason?: string; asked?: IsoDate; by?: string | null; /** #427: it came from the team's calendar as a request. */ source?: 'calendar' | null; log?: PaymentLogEntry[]  }
/** A member's own Google Calendar sync (GanttComms): only their items are pushed. */
export interface GanttCalendar { connected: boolean; account: string; name: string; push: { plan: boolean; contacts: boolean; tasks: boolean }; pull: boolean; syncedAt: string | null }
/** A workspace's team (G-17, #288): its people, its lead, its agents' own limits. */
export interface WorkspaceTeam { id: string; name: string; /** One of the members. */ lead: string | null; members: string[]; /** Tasks the team's agents may hold at once; null - no limit. */ claimLimit: number | null; /** A month's spending cap in the reporting currency, warned at a share; null - no cap. */ cap: { amount: number; warn: number } | null }
/** The owner's «Teams»: each change saved at once; a removal answered by «Undo» in the host's toast. */
export interface TeamsEdit { onSave: (team: WorkspaceTeam, change: { action: 'team.add' | 'team.edit'; comment: string; summary: string }) => Promise<WorkspaceTeam>; onRemove: (team: WorkspaceTeam, change: { action: 'team.delete'; comment: string; summary: string }) => Promise<WorkspaceTeam> }
/** #427: the team's calendar. `right`: Vikha may write there or only read; `events`: time off already in it. */
export interface TeamCalendar { on: boolean; account: string; calendars: { id: string; name: string; right: 'write' | 'read'; events?: number }[]; id: string | null; syncedAt?: string | null; /** Why it is not written; the right to read only is in `calendars`. */ why?: 'down' | null; /** Time off that is not in the calendar yet. */ unwritten?: number }
/** A person of a workspace's team and their accounts in each place (linked by e-mail, or by hand). */
export interface SetupPerson { id: string; name: string; email: string; /** In Vikha's team. */ on?: boolean; accounts: { jira: string | null; calendar: string | null; signIn: string | null } | null }
/** A secondary button that picks a file. */
/** A picture's size in its own pixels. */
export interface PictureSize { w: number; h: number }
/** The visible square of a picture (GanttPicture). */
export interface PictureView { x: number; y: number; z: number }
/** The owner's edit of «Team and access». */
export interface TeamEdit { onContacts?: (() => Promise<AccountContact[]>) | null; onDomain?: ((on: boolean) => Promise<unknown>) | null; onSave: (m: WorkspaceMember, change: MemberChange) => Promise<WorkspaceMember>; /** #390: several people at once; the members made, each with its `link`. */ onInvite: (f: { emails: string[]; role: AccessRole }) => Promise<WorkspaceMember[]>; /** A fresh link and a new term. */ onInviteAgain: (m: WorkspaceMember) => Promise<unknown>; /** The one link for many. */ onLink?: (() => Promise<unknown>) | null; onLinkOff: (link: InviteLink) => Promise<unknown>; }
export type AccessRole = 'owner' | 'manager' | 'member' | 'finance' | 'client';
/** What a person's access is set by. */
export type AccessArea = 'tasks' | 'meetings' | 'chart' | 'load' | 'timeOff' | 'money' | 'people' | 'settings' | 'log';
export type AccessLevel = 'none' | 'view' | 'edit';
/** A person's access: the areas and projects changed by hand over their role's template (GanttAccess.effective merges them). */
export interface MemberAccess { areas?: Partial<Record<AccessArea, AccessLevel>>; projects?: 'all' | string[] }
/** A person in a workspace (GanttData `members`): their role, access and state; one who left keeps their history. */
/** #390: the one link that brings many in as team members. */
export interface InviteLink { id: string; url: string; by: string | null; made: IsoDate; until: IsoDate }
/** #390: an address typed or pasted, and what it is to the workspace. */
export interface InviteItem { text: string; state: 'ok' | 'wrong' | 'member' | 'invited' }
/** #391: a person of the account's address book, as the host gives them. */
export interface AccountContact { name: string; email: string; picture?: string | null }
/** #389: whether anyone with a verified address at the company's domain may join. */
export interface JoinDomain { /** The mail domain, `lumen.example`. */ name: string; on: boolean }
/** What the invitations are read from. */
export type InviteData = Pick<GanttDataShape, 'today'> & Partial<Pick<GanttDataShape, 'members' | 'inviteLinks' | 'stakeholders'>> & { joinDomain?: JoinDomain | null; people?: { id: string; name: string }[] };
/** #390: the last step of a new workspace, its first teammates. */
export interface WorkspaceTeamHost { /** The owner's address. */ email: string; today: IsoDate; onInvite: TeamEdit['onInvite']; onInviteAgain: (m: WorkspaceMember) => Promise<WorkspaceMember>; onWithdraw: (m: WorkspaceMember) => Promise<unknown>; onLink?: (() => Promise<InviteLink>) | null; onLinkOff: (link: InviteLink) => Promise<unknown>; /** The people of the account's address book, read when the person asks to pick from it. */ onContacts?: (() => Promise<AccountContact[]>) | null; /** #389: the owner's company domain; none for a public mail service. */ domain?: string | null; onDomain?: ((on: boolean) => Promise<unknown>) | null }
export interface WorkspaceMember { /** The team person, or null for one not on the team yet (kept by `email`). */ person: string | null; /** The address they sign in with; the key when `person` is null. */ email?: string; role: AccessRole; access?: MemberAccess; state: 'invited' | 'active' | 'left'; /** #390: who invited them; kept once they come in. */ by?: string | null; /** The invitation's last day and its link. */ until?: IsoDate; link?: string; invited?: IsoDate; joined?: IsoDate; left?: IsoDate | null }
/** A change of a member. */
export interface MemberChange { action: 'member.edit' | 'member.delete' | 'member.restore' | 'workspace.handover'; by?: string | null; comment: string; summary: string }
/** What the steps give the host: `address` is the workspace's own part, `person` null where `you` was left out. */
/** #393: what a person's teammates see of them; `picture` an image address or null - the first letters of the name. */
export interface PersonFace { name: string; picture: string | null }
/** #393: one of the two changed. */
export type PersonFacePatch = { name: string } | { picture: string | null };

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  /** Which part of a picked picture is seen (#434): `{x, y, z}` - the square's middle in the picture's pixels and how many times it is enlarged. */ GanttPicture: { TYPES: string[]; MAX_BYTES: number; MAX_ZOOM: number; refuse(file: { type: string; size: number }): string | null; side(size: PictureSize, z: number, whole?: boolean): number; start(size: PictureSize, whole?: boolean): PictureView; move(size: PictureSize, view: PictureView, dx: number, dy: number, whole?: boolean): PictureView; zoom(size: PictureSize, view: PictureView, z: number, whole?: boolean): PictureView; turn(size: PictureSize, view: PictureView): { size: PictureSize; view: PictureView }; place(size: PictureSize, view: PictureView, whole?: boolean): { x: number; y: number; w: number; h: number }; out(side: number): number };
  GanttAccess: { AREAS: AccessArea[]; LEVELS: AccessLevel[]; /** Areas with fewer levels: `log` is none or view. */ AREA_LEVELS: Partial<Record<AccessArea, AccessLevel[]>>; /** The levels a role can be given in an area: a client only reads. */ levels(role: AccessRole, area: AccessArea): AccessLevel[]; /** A client's answer as it is sent: the record's key and the decision only. */ decision(list: 'acceptance' | 'changeRequests' | 'charters', record: object): object; /** The stored records after a client's answer: the decision taken, the rest as stored. */ decided<T>(data: GanttDataShape, list: 'acceptance' | 'changeRequests' | 'charters', records: T[], saved: object, member: WorkspaceMember): T[]; /** Whether that answer may be taken: theirs, waiting, a state it may go to. */ mayDecide(data: GanttDataShape, list: 'acceptance' | 'changeRequests' | 'charters', records: object[], answer: object, member: WorkspaceMember): boolean; /** A record saved by a role that sees no sums, with the stored sums back in it. */ kept<T extends object>(member: WorkspaceMember, list: string, records: T[], saved: T): T; ROLES: Record<AccessRole, { areas: Record<AccessArea, AccessLevel>; projects: 'all' | string[] }>; GIVEN: AccessRole[]; /** The views a client opens. */ CLIENT_VIEWS: View[]; VIEW_AREA: Record<View, AccessArea>; template(role: AccessRole): { areas: Record<AccessArea, AccessLevel>; projects: 'all' | string[] }; /** A member's key: the person's id, else `email:` and their address. */ key(m: WorkspaceMember | null): string; /** By person, key or e-mail; `own` - the row the host hands over, null: nobody yet (#457). */ of(members: WorkspaceMember[] | null, who: string | null, own?: WorkspaceMember | null): WorkspaceMember | null; is(m: WorkspaceMember | null, who: string | null): boolean; effective(m: WorkspaceMember): { areas: Record<AccessArea, AccessLevel>; projects: 'all' | string[] }; level(m: WorkspaceMember | null, area: AccessArea): AccessLevel; can(m: WorkspaceMember | null, area: AccessArea, need?: 'view' | 'edit'): boolean; sees(m: WorkspaceMember | null, project: string): boolean; opens(m: WorkspaceMember | null, view: View): boolean; apply(data: GanttDataShape, m: WorkspaceMember | null): GanttDataShape & { money: boolean; access: WorkspaceMember | null } };
  GanttInvite: { /** The members with those just invited, each address once (#461). */ joined(members: WorkspaceMember[], made: WorkspaceMember[], data: InviteData): WorkspaceMember[]; read(text: string, items: InviteItem[], data: InviteData): InviteItem[]; ready(items: InviteItem[]): string[]; over(x: { until?: IsoDate | null }, today: IsoDate): boolean; find(contacts: AccountContact[], query: string, data: InviteData): { name: string; email: string; picture: string | null; state: InviteItem['state'] }[]; lists(data: InviteData): { waiting: WorkspaceMember[]; accepted: WorkspaceMember[]; links: InviteLink[] } };
  GanttLeave: { byYear(data: GanttDataShape, t: GanttTimeOffRecord): Record<string, number>; daysOf(data: GanttDataShape, t: GanttTimeOffRecord): number; balance(data: GanttDataShape, person: string, year: number, but?: string | null): { year: number; days: number; used: number; waiting: number; left: number } | null; over(data: GanttDataShape, t: GanttTimeOffRecord): { year: number; asks: number; left: number }[] };
  GanttHolidays: { ofSetup(data: GanttDataShape, ws: WorkspaceSetup | null): PublicHolidays; ownCountry(p: GanttPerson | null, n: DayNum): string | null; country(data: GanttDataShape, p: GanttPerson | null, n: DayNum): string | null; on(data: GanttDataShape, p: GanttPerson | null, n: DayNum): PublicHoliday | null; days(data: GanttDataShape): DayNum[]; nameOf(L: unknown, x: PublicHoliday | null): string; between(data: GanttDataShape, p: GanttPerson | null, a: DayNum, b: DayNum): PublicHoliday[]; listed(data: GanttDataShape, h: Partial<PublicHolidays> | null, from: IsoDate): (PublicHoliday & { own: boolean; off: boolean })[]; set(p: GanttPerson, from: IsoDate, code: string | null): { from: IsoDate; country: string | null }[] };
  GanttWeek: { MAX: number; at(p: GanttPerson, n: DayNum): PersonWeekRecord | null; later(p: GanttPerson, n: DayNum): PersonWeekRecord[]; hours(p: GanttPerson, n: DayNum): number; works(p: GanttPerson, n: DayNum): boolean; days(p: GanttPerson | undefined, a: DayNum, b: DayNum): number; free(p: GanttPerson, a: DayNum, b: DayNum): Set<DayNum>; shown(p: GanttPerson, n: DayNum): number[]; total(hours: number[]): number; groups(hours: number[]): { a: number; b: number; hours: number }[]; same(a: number[], b: number[]): boolean; set(p: GanttPerson, from: IsoDate, hours: number[]): PersonWeekRecord[] };
  GanttTimeOff: { KINDS: string[]; STATES: string[]; stateOf(t: GanttTimeOffRecord): string; taken(t: GanttTimeOffRecord): boolean; all(data: GanttDataShape): GanttTimeOffRecord[]; byId(data: GanttDataShape, id: string): GanttTimeOffRecord | null; waiting(data: GanttDataShape): GanttTimeOffRecord[]; ahead(data: GanttDataShape, person: string): GanttTimeOffRecord[]; days(t: GanttTimeOffRecord, person: GanttPerson | undefined, data: GanttDataShape): number; impact(data: GanttDataShape, t: GanttTimeOffRecord, opts?: object): { items: GanttItem[]; milestones: GanttItem[]; weeks: { monday: number; without: object; with: object }[] }; edit: { save(list: GanttTimeOffRecord[], x: GanttTimeOffRecord): GanttTimeOffRecord[]; drop(list: GanttTimeOffRecord[], id: string): GanttTimeOffRecord[] } };
}

// src/types/plan.d.ts - the plan: items, projects, dates, the rules and problems, the page's address, the texts' helpers.

/** An ISO day in Kyiv time, «2026-12-01». */
export type IsoDate = string;
/** Days since 1970-01-01; two of them subtract to a whole number of days. */
export type DayNum = number;
export type Lang = 'ru' | 'uk' | 'en';
export type ItemType = 'epic' | 'story' | 'task' | 'bug' | 'subtask';
export type StatusCat = 'todo' | 'progress' | 'done';
export type Zoom = 'day' | 'week' | 'month' | 'quarter';
export type View = 'knowledge' | 'portfolio' | 'tasks' | 'meetings' | 'charts' | 'project' | 'people' | 'payments' | 'costs' | 'finance' | 'changes' | 'clients' | 'risks' | 'issues' | 'acceptance' | 'fees' | 'pay' | 'otherCosts' | 'comms' | 'charters' | 'requests' | 'requirements' | 'quality' | 'team' | 'reports' | 'scope' | 'staffing' | 'sourcing' | 'review' | 'spend' | 'flow';
/** A side-menu entry with no screen yet, shown inactive (NAV_SOON): none now, every entry has its screen. */
export type NavSoon = never;
/** A side-menu group: a area of project practice. */
export type NavDomain = 'governance' | 'scope' | 'schedule' | 'finance' | 'stakeholders' | 'resources' | 'risk';
export type RuleId = 'afterMilestone' | 'afterParent' | 'outsideLimits' | 'beforeBlocker' | 'noMilestoneDate' | 'overdue' | 'parentMismatch'
  | 'noEstimate' | 'overNorm' | 'dayOff' | 'blockedLong' | 'lowSpi' | 'lowCpi' | 'payOverdue' | 'payUnconfirmed' | 'invoiceNow' | 'invoiceDate' | 'noInvoiceTask' | 'noRate' | 'overBudget' | 'hoursMissing';
/** One Jira item as the mirror jira/raw holds it. */
export interface GanttItem {
  /** The Jira key, «LW-117». */
  key: string;
  type: ItemType;
  title: string;
  /** The project id from the Jira field «Project» (a custom field set in the workspace's settings); a sub-task takes its parent's. */
  project: string;
  parent: string | null;
  /** The epic (milestone) the item belongs to. */
  epic: string | null;
  /** #446: the request it was made from. */
  request?: string | null;
  /** The «<Project> — LOE» epic: a lane with no dates, never a milestone. */
  loe?: boolean;
  /** An invoice task (label `invoice`): a payment, not work; the work rules skip it. */
  invoice?: boolean;
  labels?: string[];
  /** Start date (customfield_10015); `null` is drawn as a gap. */
  start: IsoDate | null;
  due: IsoDate | null;
  /** What its status means in Vikha. */
  status: JiraStatus;
  cat: StatusCat;
  /** #411: Jira's own word for the status, when its type's workflow calls it otherwise. */
  statusName?: string | null;
  /** The workspace's own status and type of a task kept in Vikha (GanttWork, ids of its lists), and the type's word. */
  state?: string | null; kind?: string | null; kindName?: string | null;
  /** The workspace's own fields by id (WorkField): a list's choice as its word, a person by id, several as an array. */
  values?: Record<string, string | number | string[] | null>;
  /** #411: a status that means Backlog or Waiting stands in that column of the board. */
  column?: 'backlog' | 'waiting' | null;
  /** #411: why it was closed, as Jira says it. */
  resolution?: string | null;
  /** #445: what its type in the tracker means; absent - work. Of a question: who asked it (a person id), who must answer (a name; absent - the assignee), since when. */
  means?: ItemMeans; reporter?: string | null; to?: string | null; since?: IsoDate | null;
  /** #445: of a change request: who asks for it (a client's person id). */
  requester?: string | null;
  /** On Blocked: when it became blocked and the comment saying what blocks it. */
  blockedSince?: IsoDate;
  blockedNote?: string | null;
  /** A person id: Jira's Assignee, on a sub-task too; the load counts by it. Shown as «Owner» on a story or a task, «Assignee» on a sub-task; a milestone shows none. */
  assignee: string | null;
  /** A milestone's «Owner», optional (a person id). */
  owner?: string | null;
  /** «Start no earlier than»: the earliest start Jira allows (ISO), optional. */
  notBefore?: IsoDate | null;
  /** «Finish no later than»: the latest finish Jira allows (ISO), optional. */
  notAfter?: IsoDate | null;
  /** Hours, sub-tasks only; `null` where nothing was estimated. Money lives only in `payments`. */
  estimate: number | null;
  spent: number | null;
  /** Keys this item blocks (the «Blocks» link, finish-to-start). */
  blocks: string[];
  created: IsoDate;
  closed: IsoDate | null;
  /** Every change of its dates in Jira's history, oldest first. */
  /** Every change: Jira's - the dates; a task kept in Vikha (GanttItems) - each field it changed, with the comment. */
  history: { field: 'start' | 'due' | 'notBefore' | 'notAfter' | 'title' | 'type' | 'epic' | 'parent' | 'status' | 'blockedNote' | 'assignee' | 'owner' | 'estimate' | 'remaining' | 'blocks' | 'description' | 'own'; /** `own` - a field of the workspace's own: its name, the values in words. */ name?: string; from: unknown; to: unknown; by: string | null; /** An agent made the change for `by` (its id): marked «Agent», with «Restore». */ agent?: string | null; at: string; comment?: string | null }[];
  /** A task kept in Vikha: what it is about. */
  description?: string | null;
  /** Done with AI (E5): the month's review splits by it. */
  ai?: boolean | null;
  /** For coding agents (GanttClaims): acceptance criteria, one per line. */
  criteria?: string[] | null;
  /** The repository its code lives in, `owner/name`. */
  repo?: string | null;
  /** The parts of the product it touches (the collision warning, #284). */
  components?: string[] | null;
  /** `false` - «Not for agents», a person's choice; `agentsBy` who chose it. */
  agents?: false | null;
  agentsBy?: { by: string | null; at: string } | null;
  /** A sub-task kept in Vikha: the day its original estimate was fixed - the work started with it (J2). */
  estimateAt?: IsoDate | null;
  /** A started sub-task kept in Vikha: the hours left; changes with a reason, the estimate stays. */
  remaining?: number | null;
  /** A task kept in Vikha: its comments, oldest first (never changed afterwards). */
  comments?: { at: string; by: string; text: string }[];
}
export interface GanttProject { /** #460: the repositories with its code, `owner/name`; never sent to a client. */ repos?: string[];  /** Stable across refreshes; lowercase letters, digits and «-», starting with a letter or digit (`[a-z0-9][a-z0-9-]*`): it goes into the address (`fp=<id>`). */ id: string; /** Whether the project is paid, kept on a plan without money (GanttAccess.apply); else GanttFinance.paid reads the payments. */ paid?: boolean; name: string; /** From the Confluence page «Which project goes first?», 1–10, 10 first; 0 = no priority yet (shown as «no priority», after the ranked projects, by name). */ priority: number; team: string[]; /** How the project is run: `dated` (default) works to dates; `ongoing` is work with no end date (outsourcing by the month or hour, our own product) - its undated milestones are no problem and its schedule (SPI) is not judged. Settings `deadlines` overrides it. */ deadlines?: 'dated' | 'ongoing' }
/** #444: a check switched off or on, for a project or (null) the whole workspace. */
export interface CheckRecord { rule: string; project: string | null; on: boolean; by?: string; at?: string; comment?: string }
/** #444: a problem said not to be one, with the facts it rested on; `returned` - taken back. */
export interface DismissRecord { id: string; rule: string; project: string | null; facts: string; returned?: boolean; by?: string; at?: string; comment?: string }
/** #444: what a person says of a task so that a check leaves it alone. */
export type ItemMark = 'noDate' | 'shared';
/** A name a project had, and the day it stopped (null - the client's own name for it). */
export interface FormerName { name: string; until: string | null }
/** An approved baseline of the plan: a name and a moment; the plan is rebuilt from Jira's history when compared. */
export interface GanttBaseline { id: string | null; name: string; at: string; by?: string }
export interface BaselineChange { action: 'baseline.add'; by: string; comment: string; summary: string }
/** A figure on top of a view. */
export interface SummaryItem { key: string; label: string; value: ReactNode; /** What the term means (an InfoTip). */ tip?: string; tone?: 'good' | 'bad' | null; /** A small line under the figure. */ sub?: ReactNode }
/** Earned value of a scope, in hours (`GanttRules.evm`). Indices are `null` until their base is 0.5 h. */
export interface EvmFigures {
  /** A mixed scope (D2): the projects measured by plan rows, named, with their own earned value by units. */ apart?: { projects: string[]; names: string[]; units: EvmFigures | null } | null;
  /** Budget at completion: the scope's estimates, each counted once. */ bac: number;
  /** Planned value today: estimates spread over their items' working days. */ pv: number;
  /** Earned value today by the 20/80 rule: 20% of an estimate when its work starts, 100% when Done. */ ev: number;
  /** Actual hours: the scope's Jira worklogs, by everyone who logged. */ ac: number;
  /** The scope is only ongoing work: no schedule to judge, so `spi` and `sv` are null. */ ongoing: boolean;
  /** The scope's dated milestones (none for the company or one item): where the curve meets what was promised. */ milestones: { key: string; title: string; x: DayNum; late: boolean }[];
  /** Schedule variance, EV - PV, of the dated work only; null for ongoing work. */ sv: number | null;
  /** Cost (hours) variance, EV - AC. */ cv: number;
  /** Schedule performance index, EV / PV, of the dated work only (ongoing work, like level of effort, says nothing about the schedule). */ spi: number | null;
  /** Cost (hours) performance index, EV / AC. */ cpi: number | null;
  /** Estimate at completion, BAC / CPI. */ eac: number | null;
  /** Estimate to complete, EAC - AC (not below 0). */ etc: number | null;
  /** Variance at completion, BAC - EAC: below 0 is over the estimate. */ vac: number | null;
  /** Done, EV / BAC in whole percent. */ pct: number;
  /** One point a week from the scope's first Monday: PV for every week, EV and AC up to the current week. */
  curve: { monday: DayNum; pv: number; ev: number | null; ac: number | null }[];
}
/** A line of TrendChart. */
export interface TrendSeries { key: string; label: string; /** Named at the line's end, e.g. «PV». */ short: string; tone: 'plan' | 'earned' | 'actual' | 'forecast'; /** The words at the line's end instead of `short` («EAC 864 h / +225 h», two lines). */ end?: string }
export interface GanttPlan { /** Chains of change requests (GanttChains). */ chainRoot?: ChainRules['chainRoot'] | null; newWork?: ChainRules['newWork'] | null; clientHours?: ChainRules['clientHours'] | null; chainWarn?: number | null; project: string; approach?: 'predictive' | 'adaptive' | 'hybrid' | null; spiLimit?: number | null; cpiLimit?: number | null; blockedLimit?: number | null; acceptanceWait?: number | null; changeWait?: number | null; /** #447: working days after which silence is an acceptance by the contract. */ silenceWait?: number | null; changeBoard?: 'sponsor' | 'sponsorPm' | 'board' | null; /** How the contract pays: a fixed price (an approved change needs an amendment) or time and materials. */ contract?: 'fixed' | 'tm' | null; budgetTolerance?: number | null; funding?: 'advance' | 'milestones' | 'monthly' | 'time' | 'internal' | null; fundingNote?: string | null; raciRequired?: boolean | null; assessEvery?: number | null; riskAppetite?: 'low' | 'medium' | 'high' | null; reviewEvery?: number | null; /** 3.1: hours (earned value by hours) or none (by units). */ estimates?: 'hours' | 'none' | null; /** 3.1: the project buffer, % of the estimates (critical chain, E4). */ buffer?: number | null; /** A person's hours per gate and per question (D3). */ gateHours?: number | null; /** What becomes of the time AI frees (E5). */ aiTime?: 'next' | 'none' | null; /** How a story is delivered: as usual, or by agents through stations (GanttDelivery). */ pipeline?: 'none' | 'stations' | null; /** Where a person acts before the work goes on. */ gates?: ('questions' | 'priority' | 'manual' | 'merge' | 'deploy')[] | null; /** What buys an independent check. */ panelOn?: ('migration' | 'contract' | 'money' | 'access')[] | null; /** The highest risk an agent's work closes alone. */ agentAlone?: 'none' | 'low' | 'ordinary' | null; /** Working days a station or a question may wait for a person. */ humanWait?: number | null; /** The most one agent run may cost (reporting currency). */ runCap?: number | null; /** 1.2: where the project's tasks are kept - Jira (read), Vikha, or Vikha with a copy in Jira. */ tracker?: 'jira' | 'vikha' | 'mirror' | null; log: PaymentLogEntry[] }
export interface GanttDataShape {
  /** #425: the public holidays by country, and the workspace's changes to them. */
  holidays?: PublicHolidays;
  /** #447: the payments of a role with closed amounts, their days only. */
  payDays?: GanttPayment[];
  /** #445: records whose type is no work, as they came; the questions among them. Both are set by GanttKinds.part. */
  aside?: GanttItem[]; questions?: ItemQuestion[];
  /** #444: decisions about the checks and about problems that are not ones, each list only added to (GanttChecks). */
  checks?: CheckRecord[]; dismissed?: DismissRecord[];
  /** #444: what people said of tasks so that the checks understand them, by the task's key. */
  marks?: Record<string, Partial<Record<ItemMark, boolean>>>;
  /** Every agent run, one record each (GanttRuns): delivery, Team → Runs, a task's run, spending and caps read this list. */
  runs?: GanttAgentRun[];
  /** The agents' limits and spending caps (GanttLimits); absent - nothing is limited. */
  agentLimits?: GanttAgentLimits;
  /** The company whose workspace this is (the sample: invented). */
  company?: WorkspaceCompany;
  /** The sample's activity log. */
  activity?: ActivityLogEntry[];
  /** The sample's workspaces for the switcher (invented). */
  workspaces?: Workspace[];
  /** Who is in this workspace and what each sees and changes (GanttAccess); none - the owner's alone. */
  members?: WorkspaceMember[]; /** #390: links for many in force. */ inviteLinks?: InviteLink[]; /** #389: absent for a public mail service and a copy entered by name. */ joinDomain?: JoinDomain | null;
  /** G-17 (#288): the workspace's teams (GanttTeam); a filter, never access. */
  teams?: WorkspaceTeam[];
  /** The workspace's own task statuses and types (GanttWork); absent - what Vikha always had. */
  work?: WorkLists;
  /** Set by GanttAccess.apply: false - the viewer has no money area, the plan holds none. */
  money?: boolean;
  /** Set by GanttSetup.applySource: Jira switched off with «Archive» - its items shown read only. */
  jiraReadOnly?: boolean;
  /** The manager's own tasks (our database; the task board). */
  tasks?: GanttTask[];
  /** The task spaces: personal and shared to-do lists, seen by their members only (GanttTasks.spacesOf). */
  spaces?: TaskSpace[];
  /** Meetings with their transcripts (GanttMeetings); the page draws only those the viewer may see. */
  meetings?: GanttMeeting[];
  today: IsoDate;
  /** When the export script last pulled Jira into the mirror, «2026-12-01T14:30». */
  asOf: string;
  /** The zone of the plan's own times, sent to everyone: a person who may not read the setup has it from here (#455). */ sync?: { timezone?: string | null } | null;
  /** When the local payments file was last read, «2026-12-01T14:32». */
  paymentsAsOf?: string;
  /** Hours logged in Jira, one entry per worklog (the last 26 weeks): the People view's past weeks. */
  worklogs?: { person: string; date: IsoDate; hours: number; key: string; /** the time tracker's worklog category where the source gives one: billable or not; absent - the project decides (GanttFinance.billable). */ billable?: boolean | null; /** Written in Vikha (GanttTime): its id, when it was entered, from the timer or by hand. */ id?: string | null; enteredAt?: string | null; source?: 'timer' | 'manual' | null; note?: string | null }[]; /** The people's running timers (GanttTime): one per person. */ timers?: GanttTimer[]; /** The PM's split of a salary's month by hand (an estimate in the P&L). */ shares?: GanttShare[]; /** The projects' management plans. */ plans?: GanttPlan[];
  /** Our payments database; absent, the chart has no payments. */
  payments?: GanttPayment[];
  /** Procurements from our database (GanttCosts). */
  costs?: GanttCost[];
  /** People's pay with its history (our database). */
  rates?: GanttRate[];
  /** Projects' budgets (cost baselines). */
  budgets?: GanttBudget[];
  /** The stakeholder register (GanttStakeholders; G-7): the clients' people and others outside the team. */
  stakeholders?: GanttStakeholder[];
  /** The risk register (GanttRisks; G-3): threats and opportunities. */
  risks?: GanttRisk[];
  /** The issue log (GanttIssues): occurred risks and unforeseen trouble. */
  issues?: GanttIssue[];
  /** Acceptance of the milestones (GanttAcceptance): criteria, hand-over, the client's decision. */
  acceptance?: GanttAcceptanceRecord[];
  /** Commission agreements (GanttFees). */
  feeRules?: GanttFeeRule[];
  /** Bonuses and payouts (GanttPayroll). */
  bonuses?: GanttBonus[];
  /** Communications (GanttComms): the plan, its sends, the calendar and its events. */
  commPlan?: GanttCommItem[];
  commLog?: GanttCommSend[];
  /** Staffing needs (GanttStaffing). */
  staffing?: GanttStaffingRequest[];
  sourcing?: GanttSourcingDecision[];
  delivery?: GanttDelivery[];
  agents?: GanttAgent[];
  /** Scope statements and baselines (GanttScope). */
  scope?: GanttScopeRecord[];
  /** Status reports (GanttReports). */
  statusReports?: GanttStatusReport[];
  /** Change requests (GanttChanges). */
  changeRequests?: GanttChangeRequest[];
  /** The code behind the tasks, read from the connected GitHub (GanttCode); absent - not connected. */
  code?: GanttCodeData | null;
  /** The tasks held by coding agents (GanttClaims, #276, #278, #281). */
  claims?: AgentClaim[];
  /** Claims that ended. */
  claimLog?: { key: string; agent: string; person: string; at: string; end: string; why: 'lapsed' | 'released' | 'done' }[];
  /** Requirements (GanttRequirements). */
  /** #448: sources of knowledge and the facts read from them, as this person may see them. */
  sources?: KnowledgeSource[]; facts?: KnowledgeFact[]; /** #449: where two sources say different things. */ differences?: SourceDifference[];
  requirements?: GanttRequirement[];
  /** Quality audits (GanttQuality). */
  audits?: GanttAudit[];
  /** The responsibility matrix, team charters and team assessments (GanttTeam). */
  raci?: GanttRaciRow[];
  teamCharters?: GanttTeamCharter[];
  assessments?: GanttAssessment[];
  /** The projects' charters and closes (GanttCharters). */
  charters?: GanttCharter[];
  /** The projects' phases and gates (GanttPhases). */
  phases?: GanttPhases[];
  /** The lessons learned register (GanttCharters). */
  lessons?: GanttLesson[];
  /** Each member's own Google Calendar sync, by person id. */
  calendars?: Record<string, GanttCalendar>;
  /** Meetings from the members' calendars; `calendar` - whose; `people` - e-mails. */
  calendarEvents?: { id: string; title: string; at: string; minutes: number; people: string[]; project: string | null; calendar?: string }[];
  payroll?: GanttPayout[];
  /** Approved baselines of the plan. */
  baselines?: GanttBaseline[];
  /** Payments the chart cannot place: no project in Jira, or no date at all. Listed under the Payments view's month table, never in a month. */
  unplaced?: UnplacedPayment[];
  /** The database's settings: the reporting currency, the PLANNING rates to it (plans and forecasts only) and the share received that counts as paid. */
  finance?: { reporting: string; rates: Record<string, number>; paidShare: number; /** #444: the source of payments the workspace trusts, named beside an amount in a problem (absent - Vikha's own payments); `upTo` - the day it is complete to: a payment due by then that it does not hold is known not to have come. */ source?: { name: string; upTo?: IsoDate | null } | null };
  /** The first day Jira's change history covers. */
  historyStart: IsoDate;
  jiraBase: string;
  people: GanttPerson[];
  /** The team's time off calendar. `hours`: null = whole days (from..to); a number = away for part of one day (from === to): the hours it takes, capped by the host at the working day (norm ÷ 5). */
  timeOff: GanttTimeOffRecord[];
  projects: GanttProject[];
  items: GanttItem[];
  byKey: Record<string, GanttItem>;
}
/** One broken rule, as data; `GanttRules.warningText` writes it in the page's language. */
export interface GanttWarning {
  id: string;
  rule: RuleId;
  /** The sentence key under `warn.` (a rule may have two, as parentMismatch does). */
  msg: string;
  args: Record<string, string | number | null>;
  key?: string;
  project?: string;
  person?: string;
  monday?: DayNum;
  /** A payment warning: the payment's id (`key` is its invoice task's, when it has one). */
  payment?: string;
  /** overBudget: the project whose budget the forecast is over. */
  budget?: string;
  /** payUnpaid, hoursMissing: the month («2026-11»). */
  month?: string;
}
export interface WeekLoad { monday: DayNum; planned: number; /** Hours logged in Jira that week (worklogs). */ logged: number; /** The week has ended: it reads by `logged`. */ past: boolean; /** This week: logged so far against the plan. */ current: boolean; /** Where the logged hours went, most first. */ items: { key: string; hours: number }[]; /** The week's norm, less whole days off and part-day absences. */ norm: number; offDays: number; /** Hours away on part of a day this week. */ offHours: number; /** The hours the week reads by, as % of its norm; null with no norm. */ util: number | null; /** Underload / within the norm / overload by Settings' loadUnder and loadOver; null with no hours and no norm. */ tone: 'under' | 'ok' | 'over' | null; /** tone === 'over'. */ over: boolean }
export interface Filters { /** G-17: the teams kept - their people's work; empty - every team. */ team?: string[]; /** The task board's search: cards whose title or key holds it (`q=`). */ text?: string; /** The projects kept; empty - all. */ project: string[]; /** The people kept; empty - everyone. */ person: string[]; /** The statuses kept; empty - any. */ status: ('todo' | 'progress' | 'blocked' | 'done')[]; /** G-16: who holds the task - an agent, or a person while it is in progress; empty - anyone. */ held?: ('agent' | 'person')[]; onlyProblems: boolean; /** Milestones with a payment and their invoice tasks. */ onlyPayments?: boolean; /** Only the projects run to dates (not ongoing work). */ onlyDated?: boolean; /** People: every person open with their work («Unfold all»); address `sub=1`. */ subtasks?: boolean; /** Project: `milestones` - the milestones alone; `items` - with their tasks (address `depth=open`); `subtasks` - down to the sub-tasks (`depth=all`); null - the viewer's Settings `depth`. */ depth?: 'milestones' | 'items' | 'subtasks' | null; /** Tasks: «Mine» (own) and «Jira»; empty - both; address `src=`. */ source?: ('own' | 'jira')[] }
export interface GanttRow {
  id: string;
  /** `milestones` - the Project view's milestones lane on top (O). */
  kind: 'project' | 'epic' | 'item' | 'subtask' | 'lane' | 'milestones' | 'person' | 'payrow';
  /** A milestone's phase progress (PhaseProgress, O). */
  parts?: { done: number; doing: number; blocked: number; todo: number } | null;
  /** The item key, when the row is an item. */
  key?: string;
  /** A name a problem line can point at when the row has no item key («person:u2»). */
  anchor?: string;
  depth?: number;
  label: string;
  meta?: string;
  /** The meta in full, as its tooltip, when `meta` is written short. */
  metaTitle?: string;
  person?: GanttPerson | null;
  warn?: number;
  tag?: { tone: TagProps['tone']; text: string } | null;
  dim?: boolean;
  foldable?: boolean;
  folded?: boolean;
  onToggle?: () => void;
  onLabelClick?: () => void;
  bar?: Omit<GanttBarProps, 'from' | 'ppd' | 'onOpen' | 'label'> | null;
  milestones?: Omit<MilestoneProps, 'from' | 'ppd' | 'onOpen' | 'label'>[] & { key: string; title: string; name?: string }[];
  /** #413: the sprints and the versions of a lane. */
  sprints?: (Omit<SprintBarProps, 'from' | 'ppd'> & { id: string })[]; versions?: (Omit<VersionMarkProps, 'from' | 'ppd'> & { id: string })[];
  load?: WeekLoad[];
  /** Payment coins on the lane (`GanttView.payMarker`). */
  pays?: (Omit<PaymentMarkerProps, 'from' | 'ppd' | 'onOpen'> & { id: string; task: string | null })[];
  offDays?: Set<DayNum>;
  /** The weekdays the row's person does not work (`GanttWeek.free`): shaded like a weekend. */
  notWorked?: Set<DayNum>;
  /** The row's figure cells by column key (GanttGridProps.columns): the text, its tone (icon + colour) and the tone's word for readers. */
  cols?: Record<string, { text: string; tone: 'good' | 'warn' | 'bad' | null; word: string | null }> | null;
  /** Absences for part of a day (`GanttRules.partOff`): a hatch over that share of the day. */
  partOff?: Map<DayNum, { hours: number; note: string | null; share: number }>;
  /** Whose time off the hatch is, and the day's note, for its tooltip. */
  offName?: string;
  offNote?: ((day: DayNum) => string | null) | null;
}
/** A square button that shows only an icon. */
/** The timeline's day axis: a day's place in pixels, hidden days taking no width. */
export interface GanttAxis { from: DayNum; to: DayNum; ppd: number; x(n: DayNum): number; end(n: DayNum): number; mid(n: DayNum): number; w(a: DayNum, b: DayNum): number; width: number; hidden(n: DayNum): boolean; seams: DayNum[] }
/** A milestone's likely range from the real pace: `state` late (even the earliest day is after the plan), risk, stalled, none (no pace), ok, done. */
export interface GanttMilestoneForecast { left: number; planned: IsoDate | null; from: IsoDate | null; to: IsoDate | null; state: 'late' | 'risk' | 'stalled' | 'none' | 'ok' | 'done'; weeks: number[]; pace: number }
/** ActionMenu's items: an action, a heading over the ones after it, or a line. */
export type ActionMenuItem = { id: string; label: string; icon?: string; /** The shortcut shown, and as aria-keyshortcuts. */ keys?: { shown: string; aria: string }; /** A radio item: true marks the current choice. */ checked?: boolean; /** A second, muted line. */ hint?: string | null; disabled?: boolean; /** #337: the page cannot do this yet - inactive, focusable (aria-disabled), marked «Soon», «Coming later» on pointing and focus; the prototype never sets it. */ soon?: boolean } | { title: string } | { sep: true };
/** What a Toast says happened: done, deleted (with Undo), failed (with Try again). */
export type ToastKind = 'done' | 'deleted' | 'failed';
/** What an editing window needs from its host to show who is entering: `PaymentEdit` and `CostDialogProps['edit']` both carry it. */
export interface EditWriter { /** The viewer owns the workspace (#377). */ owner?: boolean; people: GanttPerson[]; author: string | null; /** Absent when the host knows who is entering. */ onAuthor?: ((id: string | null) => void) | null }
/** The form state from `useEditForm` that ChangeGroup and EditFoot read. */
export interface EditFormState { comment: string; setComment: (v: string) => void; saving: boolean; failure: string | null; err: (field: string) => string | null; leave: (field: string) => () => void }
/** The host's saving of a task kept in Vikha (GanttItems): `item.create`, `item.edit`, `item.comment`. */
export type ItemEdit = EditWriter & { onSave: (x: GanttItem, change: { action: 'item.create' | 'item.edit' | 'item.comment'; summary: string; comment: string }) => Promise<GanttItem | null> };
/** The side menu of a settings page: folded and its width, the app menu's own two settings. */
export interface SettingsMenuProps { rail?: boolean; onRail?: ((rail: boolean) => void) | null; width?: number | null; onWidth?: ((px: number | null) => void) | null }
/** A task a slip moves (N): its due from → to, by days. */
export interface SlipMove { key: string; title: string; from: IsoDate; to: IsoDate; days: number }
/** What a slip pushes (GanttWhatIf.slip). */
export interface SlipResult { moved: SlipMove[]; milestones: { key: string; title: string; due: IsoDate; to: IsoDate; days: number }[]; project: { from: IsoDate; to: IsoDate; days: number }; critical: boolean }
/** One language's words and formats, from `useI18n()`. */
export interface GanttLang { lang: Lang; /** The Intl locale: ru-RU, uk-UA, en-US. */ locale: string; /** A time on the viewer's clock (their time zone; GanttApp's page gives it; else as given). */ at(iso: string): string; t(key: string, vars?: Record<string, string | number>): string; plural(n: number, forms: { ru: [string, string, string]; uk?: [string, string, string]; en: [string, string] }): string; fmtDate(iso: IsoDate | null, o?: { year?: boolean; short?: boolean }): string; fmtMonth(n: DayNum, short?: boolean): string; dayLetter(n: DayNum): string; fmtQuarter(q: number, year: number): string; fmtMonthText(n: DayNum): string; fmtShift(days: number): string; fmtDays(n: number): string; fmtHours(h: number | null): string; /** A count grouped the language's way. */ /** A number grouped the language's way, up to `digits` decimals (`fixed` - all of them); a true minus sign; null - a dash. */ fmtNum(n: number | null, digits?: number, fixed?: boolean): string; /** A share (0.52) as a percent, up to `digits` decimals; null - a dash. */ fmtPct(share: number | null, digits?: number): string; fmtMoney(amount: number, currency: string, o?: { compact?: boolean }): string }
interface ViewProps { data: GanttDataShape; filters: Filters; zoom: Zoom; compare: IsoDate | null; warnings: GanttWarning[]; selectedKey?: string | null; flashKey?: string | null; onOpen: (key: string) => void; empty?: ReactElement }
/** What the host's Refresh or Retry returns: the new plan and, if they differ from the plan's own, the pull times. */
export interface GanttLoadResult { data: GanttDataShape; mirrorAsOf?: string; paymentsAsOf?: string }
/** Options every rule check gets: Settings' limits with the defaults filled in (`GanttRules.DEFAULTS`). */
export interface GanttCheckOptions { blockedLimit: number; hoursMissing: number; lateDays: number; horizonWeeks: number; loadUnder: number; loadOver: number; reviewHours: number }
/**
 * The domain's rules the product passes to GanttApp (`rules`), each under the name and with the inputs and outputs of the
 * bundle's own (GanttRules, GanttPay). A rule passed is the only one the page uses (GanttDomain); one left out is the
 * bundle's own. Order the product moves them in: weeklyLoad with checks.overNorm; expectedDue with checks.payOverdue,
 * invoiceNow, invoiceDate, noInvoiceTask, noRate; evm with checks.overBudget, lowEvm; isOverdue with checks.blockedLong,
 * overdue and the date rules; the rest, then criticalPath. A name the seam does not know throws.
 */
export interface GanttRulesHost {
  weeklyLoad?: (data: GanttDataShape, personId: string, mondays: DayNum[], opts?: { loadUnder?: number; loadOver?: number }) => WeekLoad[];
  expectedDue?: (data: GanttDataShape, payment: GanttPayment) => ExpectedDue;
  evm?: (data: GanttDataShape, scope: { all: true } | { project: string | string[] } | { epic: string } | { key: string }) => EvmFigures | null;
  criticalPath?: (data: GanttDataShape, epicKey: string) => Set<string>;
  isOverdue?: (data: GanttDataShape, item: GanttItem) => boolean;
  /** A rule's problems by its id: they replace every problem of that rule the bundle would find. */
  checks?: Partial<Record<RuleId, (data: GanttDataShape, opts: GanttCheckOptions) => GanttWarning[]>>;
}
/** The page's route, kept in the address (`#/project/p3?item=LW-120&settings=1`). */
export interface GanttRoute { view: View; item: string | null; /** #433: the record is open as a page, not as a window over its list. */ page?: boolean; /** The assistant's panel (`ask=`): a thread's id, `1`, `new`, `list`, `skills`, `skill:<thread>`; null - closed. */ ask?: string | null; /** Open, or open on one rule only (`problems=payOverdue`). */ problems: boolean | RuleId; settings: false | SettingsTab; /** `unplaced=1`: the list of payments the chart cannot place (Payments). */ unplaced: boolean; compare: IsoDate | null; zoom: Zoom; /** «Finance»' period (`period=`, quarter by default). */ period: FinancePeriod; /** `baseline=1`: the window that fixes a baseline. */ baseline: boolean; /** `setup=projects|people`: a list's setup window. */ setup: false | SetupList; filters: Filters }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  /** The kit's icon names, and where the glyphs come from (Lucide, ISC). */ ICON_NAMES: string[];
  GanttWhatIf: { can(data: GanttDataShape, key: string): boolean; slip(data: GanttDataShape, key: string, days: number): SlipResult; MAX: number };
  GanttItems: { AGENTS_TYPES: GanttItem['type'][]; STATUSES: string[]; TYPES: GanttItem['type'][]; FIELDS: string[]; DAYS: string[]; catOf(status: string): 'todo' | 'progress' | 'done'; editable(data: GanttDataShape, it: GanttItem | null): boolean; FROM_JIRA: Record<string, string>; statusOf(status: string): string; movePreview(data: GanttDataShape, pid: string): { milestones: number; tasks: number; subtasks: number; worklogs: number; hours: number; statuses: { from: string; to: string; n: number }[]; noEstimate: number; unknown: number }; estimated(data: GanttDataShape, it: Partial<GanttItem>): number | null; needsEstimate(data: GanttDataShape, old: GanttItem | null, v: Partial<GanttItem>): boolean; locked(it: GanttItem | null): boolean; leftOf(it: GanttItem | null): number | null; canCreate(data: GanttDataShape, pid: string | null): boolean; nextKey(data: GanttDataShape): string; blank(data: GanttDataShape, at?: ItemFormProps['at']): Partial<GanttItem>; milestones(data: GanttDataShape, pid: string): GanttItem[]; parents(data: GanttDataShape, pid: string): GanttItem[]; check(data: GanttDataShape, v: Partial<GanttItem>): Record<string, string>; apply(data: GanttDataShape, old: GanttItem | null, v: Partial<GanttItem>, change?: { by?: string | null; at?: string; comment?: string | null }): GanttItem; comment(it: GanttItem, text: string, by: string, at: string): GanttItem; changed(old: GanttItem | null, next: GanttItem): string[]; save(list: GanttItem[], it: GanttItem): GanttItem[] };
  /** The sample plan (invented names and dates, the real shape). */
      GanttData: GanttDataShape;
  /** #445: the plan sorted by what each type means. */
      GanttKinds: { MEANS: ItemMeans[]; guess(name: string): ItemMeans; meansOf(data: GanttDataShape, item: GanttItem): ItemMeans; whole(data: GanttDataShape): GanttItem[]; part(data: GanttDataShape): GanttDataShape; find(data: GanttDataShape, key: string): GanttItem | null;
        open(data: GanttDataShape, key: string): GanttDataShape; put(data: GanttDataShape, item: GanttItem): GanttDataShape; said(record: GanttItem | ItemQuestion | GanttChangeRequest): { type: string; status: string; means: ItemMeans } };
  /** #444: what the team decided about the checks and about problems that are not ones. */
      GanttChecks: { OFTEN: number; areaOf(rule: string): 'money' | 'chart'; facts(w: GanttWarning): string; isOff(data: GanttDataShape, rule: string, project: string | null): boolean; off(data: GanttDataShape): CheckRecord[];
        open(data: GanttDataShape, warnings: GanttWarning[]): GanttWarning[]; split(data: GanttDataShape, warnings: GanttWarning[]): { open: GanttWarning[]; dismissed: { warning: GanttWarning; record: DismissRecord }[] }; suggested(data: GanttDataShape): { rule: string; n: number }[] };
  GanttDomain: {
        /** The plan with the host's rules on it (a new object); the plan itself with none. Throws on a rule name it does not know. */
        carry(data: GanttDataShape, rules: GanttRulesHost | null): GanttDataShape;
        /** The rules a plan reads from the host: names, `checks.<rule>` for checks; empty for the bundle's own. */
        fromHost(data: GanttDataShape): string[];
        weeklyLoad(data: GanttDataShape, personId: string, mondays: DayNum[], opts?: { loadUnder?: number; loadOver?: number }): WeekLoad[];
        expectedDue(data: GanttDataShape, payment: GanttPayment): ExpectedDue;
        evm(data: GanttDataShape, scope: { all: true } | { project: string | string[] } | { epic: string } | { key: string }): EvmFigures | null;
        criticalPath(data: GanttDataShape, epicKey: string): Set<string>;
        isOverdue(data: GanttDataShape, item: GanttItem): boolean;
        /** Every problem: the bundle's checks, each rule the host checks replaced by its own. */
        warnings(data: GanttDataShape, opts?: Partial<GanttCheckOptions>): GanttWarning[];
        RULES: ('weeklyLoad' | 'expectedDue' | 'evm' | 'criticalPath' | 'isOverdue')[];
      };
  GanttRules: {
        /** A project's buffer (critical chain, E4), or null with none. */
        buffer(data: GanttDataShape, pid: string): { hours: number; used: number; usedPct: number; donePct: number; zone: 'good' | 'warning' | 'bad' } | null;
        /** Past its due day and not done (the overdue rule; the status report's count). */
        isOverdue(data: GanttDataShape, item: GanttItem): boolean;
        progress(data: GanttDataShape, item: GanttItem): { est: number; spent: number; ratio: number } | null;
        criticalPath(data: GanttDataShape, epicKey: string): Set<string>;
        placeOf(data: GanttDataShape, item: GanttItem): { start: IsoDate; due: IsoDate; from: 'own' | 'parent' | 'epic' } | null; weeklyLoad(data: GanttDataShape, personId: string, mondays: DayNum[], opts?: { loadUnder?: number; loadOver?: number }): WeekLoad[];
        warnings(data: GanttDataShape, opts?: { blockedLimit?: number; hoursMissing?: number; horizonWeeks?: number }): GanttWarning[];
        warningText(data: GanttDataShape, w: GanttWarning, L: GanttLang): string;
        /** The people with open work assigned to them (Jira's Assignee). */
        assigned(data: GanttDataShape): GanttPerson[];
        /** Earned value in hours (20/80 earning rule) for the company, a project, a milestone or an item with its sub-tasks; null with no estimates. */
        evm(data: GanttDataShape, scope: { all: true } | { project: string | string[] } | { epic: string } | { key: string }): EvmFigures | null;
        /** SPI and CPI below this (0.9) are a problem (lowSpi, lowCpi) and are drawn in the danger ink. */
        EVM_LIMIT: number;
        /** An index's status: good (≥ 1), warn (EVM_LIMIT…1), bad (below), null with none. */
        evmTier(x: number | null): 'good' | 'warn' | 'bad' | null;
        /** #444: whether an item carries a mark, a sub-task its parent's `shared` too. */ marked(data: GanttDataShape, item: GanttItem, mark: ItemMark): boolean;
        /** Whether a project is ongoing work with no end date. */ ongoing(data: GanttDataShape, projectId: string): boolean;
        /** Whole days off (part-day absences are not in it). */
        offDays(data: GanttDataShape, personId: string): Set<DayNum>;
        /** Absences for part of a day by day: the hours, the note, the share of the working day. */
        partOff(data: GanttDataShape, personId: string): Map<DayNum, { hours: number; note: string | null; share: number }>;
        timeOffIn(data: GanttDataShape, personId: string, from: IsoDate, to: IsoDate): { from: IsoDate; to: IsoDate; note: string | null; hours?: number | null }[];
        offNote(data: GanttDataShape, personId: string, day: DayNum): string | null;
        kids(data: GanttDataShape, key: string): GanttItem[];
        planAt(data: GanttDataShape, iso: IsoDate): Record<string, { start: IsoDate | null; due: IsoDate | null; existed: boolean; closedAfter: boolean }>;
        changes(data: GanttDataShape, from: IsoDate, to: IsoDate): ChangesListProps['rows'];
        milestoneMoves(epic: GanttItem): { first: IsoDate | null; current: IsoDate | null; moves: number };
        shift(a: IsoDate | null, b: IsoDate | null): number | null;
        DEFAULTS: { blockedLimit: number; /** The share (%) of a salary's available hours its month must log (hoursMissing). */ hoursMissing: number; horizonWeeks: number };
      };
  GanttPlans: { TRACKERS: ('jira' | 'vikha' | 'mirror')[]; CONTRACTS: ('fixed' | 'tm')[]; tracker(data: GanttDataShape, pid: string): 'jira' | 'vikha' | 'mirror'; ownTasks(data: GanttDataShape, pid: string | null): boolean; APPROACHES: string[]; BOARDS: string[]; FUNDING: string[]; APPETITES: string[]; HIGH_FROM: Record<string, number>; DEFAULTS: Record<string, unknown>; FIELDS: string[]; saved(data: GanttDataShape, pid: string): GanttPlan | null; of(data: GanttDataShape, pid: string, inherit?: Record<string, unknown>): Record<string, any> & { project: string; own: Record<string, boolean> }; get(data: GanttDataShape, pid: string | null, k: string, inherit?: Record<string, unknown>): any; highFrom(data: GanttDataShape, pid: string): number; edit: { save(list: GanttPlan[], p: GanttPlan): GanttPlan[] } };
  /** The page's words: `make(lang)` is one language, cached; GanttApp passes it down through the context. */
      GanttI18n: { make(l: Lang): GanttLang; LANGS: Lang[]; /** Each language's name in itself. */ LANG_NAMES: Record<Lang, string>; /** The Intl locale of each. */ LOCALE: Record<Lang, string> };
  GanttI18nContext: unknown;
  /** The current language in any component; Russian outside a provider. */
      useI18n(): GanttLang;
  /** For a component that is the whole page: also says its language on the document. */ usePageI18n(): GanttLang;
  /** The plan's lookups, built once per plan object. */
      GanttIndex: { of(data: GanttDataShape): { kids(key: string): GanttItem[]; subtasksUnder(key: string): GanttItem[]; blockersOf(key: string): GanttItem[]; memo<T>(name: string, key: string, compute: () => T): T }; /** The projects a scope names: null for all, else ids. */ projects(scope?: string | string[] | 'all' | null): string[] | null };
  /** Calendar arithmetic; the words for dates are in `GanttLang`. */
      GanttDates: { dayNum(iso: IsoDate | null): DayNum | null; isoOf(n: DayNum): IsoDate; addDays(iso: IsoDate, n: number): IsoDate; weekday(n: DayNum): number; isWeekend(n: DayNum): boolean; mondayOf(n: DayNum): DayNum; workingDays(a: DayNum, b: DayNum): number; fmtTime(iso: string): string; /** A wall-clock time of one zone on another's clock. */ toZone(iso: string, from: string, to: string): string; todayOn(today: IsoDate, asOf: string | null, from: string, to: string): IsoDate; /** Hours to the minute between two times on the clock of `tz` (#455). */ hoursAge(from: string | null, to: string | null, tz?: string): number; /** The same in whole hours. */ hoursBetween(from: string | null, to: string | null, tz?: string): number; [k: string]: unknown };
}

// src/types/registers.d.ts - the registers of a project: issues, risks, changes, lessons, phases, sources, requirements, quality, stakeholders.

/** An issue (GanttIssues): something that happened and must be dealt with. */
export interface GanttIssue { id: string; title: string; project: string | null; risk: string | null; owner: string | null; raised: IsoDate; due: IsoDate | null; priority: 'high' | 'normal' | 'low'; state: 'open' | 'resolved'; resolution: string; resolved: IsoDate | null; cost: number | null; note: string; log: PaymentLogEntry[] }
/** A communications plan item (GanttComms). */
export interface GanttCommItem { id: string; title: string; kind: 'report' | 'update' | 'meeting' | 'review'; to: string[]; project: string | null; channel: string; every: number; start: IsoDate; until: IsoDate | null; owner: string | null; note: string; log: PaymentLogEntry[] }
/** A send of the plan (GanttComms). */
export interface GanttCommSend { id: string | null; plan: string; day: IsoDate; done: IsoDate; by: string; note: string }
/** A project's charter and close (GanttCharters): one per project. */
export interface GanttCharter { project: string; /** In a client's plan while it closes: whether every check passes. */ ready?: boolean; state: 'draft' | 'approved' | 'closing' | 'closed'; purpose: string; objectives: { text: string; met: boolean }[]; scope: string; outOfScope: string; risk: string; /** The assumption log; `met` - confirmed. */ assumptions: { text: string; met: boolean }[]; /** A stakeholder's id. */ sponsor: string | null; /** A member's id. */ manager: string | null; agreement: string; /** The expected benefit in money (the business case's figure); gone from a plan without money. */ benefit?: { amount: number; currency: string; by: IsoDate | null; note: string } | null; approvedBy: string | null; approved: IsoDate | null; handedTo: string | null; handedOn: IsoDate | null; handover: string; summary: string; closedBy: string | null; closed: IsoDate | null; log: PaymentLogEntry[] }
/** A lesson learned (GanttCharters): what worked (`keep`) or what to do differently (`change`). */
export interface GanttLesson { /** Where it showed: an issue, an acceptance, a change request; `ref` its id. */ source?: 'issue' | 'acceptance' | 'request' | null; ref?: string | null; id: string; project: string; kind: 'keep' | 'change'; area: 'governance' | 'scope' | 'schedule' | 'finance' | 'stakeholders' | 'resources' | 'risk'; text: string; action: string; /** The rule it produced and where it lives. */ rule?: string | null; /** The day to see whether the rule holds. */ checkOn?: IsoDate | null; check?: { held: boolean; on: IsoDate; by: string; note: string } | null; by: string; on: IsoDate; log: PaymentLogEntry[] }
/** A criterion of a phase (GanttPhases): `check` - Vikha reads it from the project; null - a person says, `text` is their wording. */
export interface GanttPhaseCriterion { id: string; check: 'charter' | 'requirements' | 'budget' | 'risks' | 'accepted' | 'changes' | 'issues' | 'paid' | 'lessons' | null; text: string; state: 'open' | 'met' | 'notMet' | 'na'; proof: { kind: 'doc' | 'deliverable' | 'figure' | 'word'; text: string; url: string } | null; by: string | null; on: IsoDate | null }
/** A phase of a project (project practice). */
export interface GanttPhase { id: string; name: string; state: 'next' | 'now' | 'paused' | 'done' | 'ended'; start: IsoDate | null; due: IsoDate | null; /** The milestones whose acceptance is this phase's result; none - all of the project's. */ milestones: string[]; entry: GanttPhaseCriterion[]; exit: GanttPhaseCriterion[] }
/** What was decided at a phase gate. */
export type GanttPhaseChoice = 'go' | 'goIf' | 'stay' | 'repeat' | 'pause' | 'resume' | 'end';
/** A gate's decision, kept for good: `decidedBy` a stakeholder or a member, `by` who wrote it down, how many criteria were met then. */
export interface GanttPhaseDecision { id: string; phase: string | null; choice: GanttPhaseChoice; reason: string; decidedBy: string; by: string; on: IsoDate; met: number; total: number; /** The assistant wrote the reason's words, a person took them (#416). */ drafted?: boolean }
/** What a project went on to its next phase with, still to be done. */
export interface GanttPhaseCondition { id: string; decision: string; text: string; owner: string; due: IsoDate; done: { by: string; on: IsoDate } | null }
/** A project's phases, their gates' decisions and conditions; one record a project. */
export interface GanttPhases { project: string; phases: GanttPhase[]; decisions: GanttPhaseDecision[]; conditions: GanttPhaseCondition[]; log: PaymentLogEntry[] }
/** What the assistant relied on: a record of the project by its id, or a document by its address. */
export type GanttPhaseSource = { kind: 'item' | 'risk' | 'issue' | 'request' | 'meeting' | 'lesson'; id: string } | { kind: 'doc'; text: string; url: string };
/** The assistant's draft of what a gate misses; nothing is saved until a person accepts it. */
export type GanttPhaseDraft = { id: string; /** Why it is offered. */ why?: string } & ({ kind: 'criteria'; milestone: string; items: string[] } | { kind: 'risk'; title: string; cause?: string; effect?: string; plan?: string }
  | { kind: 'lesson'; text: string; action?: string } | { /** The reason's words, never the choice. */ kind: 'summary'; text: string });
/** The assistant's check of a gate (GanttPhaseCheck, #416): read with the asking person's own rights, written nowhere. */
export interface GanttPhaseAnswer { /** When it read the project. */ at?: string | null; answers: { criterion: string; phase?: string; /** «met» with no source the person can open is shown as «cannot tell». */ says: 'met' | 'notMet' | 'unknown'; why?: string; sources?: GanttPhaseSource[]; /** What it lacks to tell. */ needs?: string }[]; drafts?: GanttPhaseDraft[] }
/** A gate as it stands: the phase being left, the next one, the criteria of both with what Vikha read. */
export interface GanttPhaseGate { phase: GanttPhase | null; next: GanttPhase | null; rows: (Omit<GanttPhaseCriterion, 'state'> & { state: GanttPhaseCriterion['state'] | 'hidden'; side: 'entry' | 'exit'; phase: string; auto: boolean; n?: number | null; total?: number | null })[]; met: number; total: number; missing: GanttPhaseGate['rows'] }
/** A check before a project's close (GanttCharters.checks). */
export interface GanttCloseCheck { key: 'accepted' | 'requirements' | 'changes' | 'paid' | 'fees' | 'costs' | 'open' | 'objectives' | 'lessons' | 'handover'; ok: boolean; n: number | null; total: number | null; risks?: number; issues?: number }
/** A change request (GanttChanges). */
export interface GanttChangeRequest { /** In a client's plan: it replaced work already done (the hours are not theirs to see). */ redone?: boolean; /** #445: a request kept in the tracker as a task of its own type: the tracker's words beside the decision. */ tracker?: { type: string; status: string; url: string | null }; /** The work it covers (Jira keys), joining the scope baseline when applied; null - its milestone's added work. */ items?: string[] | null; id: string; project: string; milestone: string | null; title: string; reason: string; /** What it does to the agreed scope; absent on an old record - `add`. */ kind?: 'add' | 'substitute' | 'remove' | 'clarify' | 'new'; /** Its place in its contract line's chain (GanttChains): the earlier request whose result it changes; null - the line as signed. */ changes?: string | null; /** The request whose change it takes back. */ reverses?: string | null; /** Story points [was, now]. */ sp?: [number | null, number | null] | null; /** Hours on its own items. */ spent?: number | null; /** Hours of the version it replaces thrown away. */ thrown?: number | null; /** How its work is paid. */ billing?: 'none' | 'billed' | 'decide'; /** The day work on it began. */ started?: string | null; /** New work approved: the requirement (contract line) it opened. */ opens?: string | null; /** Whether the contract covers it: `yes` - work within the scope, not a change; absent - `no`. */ contract?: 'no' | 'disputed' | 'yes'; /** The contract's clause or requirement (required for `disputed`, `yes`). */ clause?: string | null; /** A substitution: what the contract names, what comes in its place, the proof they are equal (required to approve). */ from?: string | null; to?: string | null; evidence?: string | null; /** The amendment or change order that changed the contract (its name or a link). */ amendment?: string | null; /** The requirement it changes (GanttRequirements id). */ requirement?: string | null; source: 'client' | 'acceptance' | 'issue' | 'risk' | 'quality' | 'scope' | 'schedule' | 'finance' | 'team'; ref: string | null; /** A stakeholder's or member's id. */ requester: string | null; raised: IsoDate; /** Below zero only for a substitution or a removal: a shorter plan. */ days: number | null; /** Reporting currency; below zero only for a substitution or a removal: a saving. */ cost: number | null; scope: string; /** #446: the hours of the person who would do it; nothing is offered or approved without it. */ estimate?: { hours: number; by: string | null; on: IsoDate | null } | null; /** The older request this one stands in place of; the newer one that came in its place. */ replaces?: string | null; replacedBy?: string | null; /** The task it became once approved. */ task?: string | null; /** The reply to who asked when it is declined or put off; a person sends it. */ message?: string | null; state: 'proposed' | 'assessing' | 'offered' | 'approved' | 'rejected' | 'deferred' | 'replaced' | 'done'; decidedBy: string | null; decided: IsoDate | null; decision: string; /** What its approval changed in the plan. */ applied?: { budget: number | null; baseline: string | null }; log: PaymentLogEntry[] }
/** A status report (GanttReports): a project's week, a draft or sent. */
export interface GanttStatusReport { id: string; project: string; from: IsoDate; to: IsoDate; state: 'draft' | 'sent'; status: 'good' | 'warning' | 'bad' | 'none'; note: string; asks: string; sent: IsoDate | null; recipients: string[]; figures: { status: string; spi: number | null; cpi: number | null; eac: number | null; bac: number | null } | null; log: PaymentLogEntry[] }
/** A staffing need (GanttStaffing). */
export interface GanttStaffingRequest { id: string; project: string; role: string; /** Hours a week. */ hours: number; from: IsoDate; to: IsoDate; person: string | null; state: 'open' | 'assigned' | 'cancelled'; note: string; /** The make-or-buy decision it carries out (GanttSourcing). */ sourcing?: string; log: PaymentLogEntry[] }
/** A make-or-buy decision (GanttSourcing; project practice, make or buy). */
export interface GanttSourcingOption { id: string; source: 'make' | 'buy'; vendor: string | null; /** Null without money access. */ amount: number | null; currency: string | null; /** Make: our hours. */ hours: number | null; /** One per criterion, 1-5 or null. */ scores: (number | null)[]; note: string }
export interface GanttSourcingDecision { id: string; project: string; need: string; needBy: IsoDate | null; criteria: { name: string; weight: number }[]; options: GanttSourcingOption[]; state: 'analysis' | 'decided' | 'cancelled'; chosen: string | null; reason: string; decidedBy: string | null; decidedOn: IsoDate | null; risks: string[]; note: string; log: PaymentLogEntry[] }
/** A project's scope statement and baseline (GanttScope). */
export interface GanttScopeRecord { project: string; description: string; deliverables: { text: string }[]; exclusions: string; constraints: string; baseline: { at: string; by: string | null; items: string[] } | null; log: PaymentLogEntry[] }
/** A requirement (GanttRequirements), traced to a milestone and Jira work. */
/** The workspace's rules for chains of change requests (Settings → Rules); a project's plan may say otherwise. */
export interface ChainRules { chainRoot: 'requirement' | 'milestone'; newWork: 'line' | 'agreement'; clientHours: 'hide' | 'show'; chainWarn: number }
/** A contract line's history (GanttChains.history). */
export interface ChainHistory { line: { id: string; kind: 'requirement' | 'milestone'; title: string; project: string; baseline: { sp: number; hours: number; spent?: number } | null }; steps: { request: GanttChangeRequest; replaced: GanttChangeRequest | null }[]; totals: { changes: number; spSigned: number | null; spNow: number | null; hoursSigned: number | null; hoursActual: number; hoursThrown: number; billed: number; decide: number }; warnings: { key: 'many' | 'back' | 'early'; n?: number; limit?: number; id?: string; of?: string }[] }
/** #448: what a fact read from a source of knowledge may be. */
export type FactKind = 'agreement' | 'decision' | 'date' | 'sum' | 'contact' | 'question';
/** #448: a place outside Vikha where people keep what they know about projects; Vikha only reads it. */
export interface KnowledgeSource { /** Reduced for reading: opened to this person's role, not theirs to change. */ reads?: boolean; id: string; name: string; kind: 'git'; repo: string; /** Absent - the whole repository. */ folder: string | null; projects: string[]; /** #460: about the whole company. */ company?: boolean; /** Who linked it. */ by: string; /** The roles it is opened to; none - the person who linked it and the owner. */ open: ('manager' | 'member' | 'finance')[]; every: 'hour' | 'day' | 'week'; readAt: string | null; /** Facts new at the last reading. */ came: number; state: 'on' | 'check' | 'failed'; why: string | null; /** Places left out: they hold passwords, keys, bank or identity details. */ skipped: number; parts: { path: string; n: number; as: FactKind | 'none'; why?: string; example?: string; /** The person's word over `as`. */ said?: FactKind | 'none' | null }[]; log?: { at: string; by: string; action: string; summary: string; comment: string }[] }
/** #448: one fact read from a source, with the place it came from. */
/** #449: the kinds of fact two sources may differ about; where a fact may be kept. */
export type DifferenceAbout = 'scope' | 'price' | 'received' | 'work' | 'promise';
 export type DifferenceFrom = 'contract' | 'payments' | 'tracker' | 'notes';
/** #449: the workspace's rules of trust: the source trusted first for a kind, the days after which a fact is old. */
export interface TrustRules { trust?: { [about: string]: DifferenceFrom }; factAge?: number }
/** What one source says; `closed` - it is there, but not for this person to read. */
export interface DifferenceSide { from?: DifferenceFrom; text?: string; value?: string; money?: { amount: number; currency: string } | null; on?: IsoDate; by?: string; fact?: string; url?: string; closed?: true }
/** #449: two sources say different things about a project; `closed` - a side is closed to the viewer, `who` can settle it. */
export interface SourceDifference { id: string; project: string; about: DifferenceAbout; title: string | null; ref: { view: string; item: string } | null; since: IsoDate; sides: DifferenceSide[]; asked: { who: string; by: string; on: IsoDate } | null;
  settled: { from?: DifferenceFrom; by: string; on: IsoDate; why?: string; /** What every side said then. */ was?: string } | null; closed?: true; who?: string[]; log?: { at: string; by: string; action: string; summary: string; comment: string }[] }
export interface KnowledgeFact { id: string; source: string; /** Null - about the company. */ project: string | null; kind: FactKind; text: string; money?: { amount: number; currency: string } | null; date?: IsoDate | null; how: 'ai' | 'plain'; state: 'proposed' | 'confirmed' | 'dropped'; place: { path: string; line?: number | null; url: string | null }; on: IsoDate; who: string; /** The day it was found deleted in its source. */ gone?: IsoDate | null; /** Its source's, once that is unlinked. */ from?: { name: string; by: string; open: string[] }; log?: { at: string; by: string; action: string; summary: string; comment: string }[] }
export interface GanttRequirement { id: string; project: string; text: string; priority: 'must' | 'should' | 'could' | 'wont'; /** A stakeholder's id. */ source: string | null; milestone: string | null; /** Jira keys. */ items: string[]; state: 'proposed' | 'agreed' | 'dropped'; note: string; /** The contract line as signed: its size, estimate and the hours spent on it (GanttChains). */ baseline?: { sp: number; hours: number; spent?: number } | null; log: PaymentLogEntry[] }
/** A quality audit or review (GanttQuality). */
export interface GanttAudit { id: string; project: string; milestone: string | null; kind: 'audit' | 'review' | 'test'; title: string; date: IsoDate; by: string | null; checks: { text: string; met: boolean }[]; findings: string; action: string; log: PaymentLogEntry[] }
/** A milestone's row of the responsibility assignment matrix (GanttTeam). */
export interface GanttRaciRow { milestone: string; roles: Record<string, 'R' | 'A' | 'C' | 'I'>; log: PaymentLogEntry[] }
/** A project's team charter (GanttTeam). */
export interface GanttTeamCharter { project: string; agreements: { text: string }[]; decisions: string; conflicts: string; hours: string; log: PaymentLogEntry[] }
/** A team performance assessment (GanttTeam): the team's, not a person's. */
export interface GanttAssessment { id: string; project: string; date: IsoDate; by: string | null; stage: 'forming' | 'storming' | 'norming' | 'performing' | 'adjourning'; scores: { delivery: number; collaboration: number; communication: number }; strengths: string; improve: string; log: PaymentLogEntry[] }
/** A condition met or not (Checklist). */
export interface ChecklistItem { text: string; met: boolean }
/** A risk (GanttRisks): a threat or an opportunity, scored probability × impact (1-5 each). */
export interface GanttRisk { id: string; kind: 'threat' | 'opportunity'; title: string; cause: string; effect: string; project: string | null; milestone: string | null; /** Per cent, 1-99; the step is read from it. */ chance: number | null; probability: number; impact: number; /** The impact in money (the reporting currency) and in days. */ cost: number | null; days: number | null; response: 'escalate' | 'avoid' | 'transfer' | 'mitigate' | 'accept' | 'exploit' | 'share' | 'enhance'; plan: string; trigger: string; owner: string | null; state: 'open' | 'watching' | 'occurred' | 'closed'; review: IsoDate | null; log: PaymentLogEntry[] }
/** An engagement level (the engagement assessment matrix). */
export type StakeholderLevel = 'unaware' | 'resistant' | 'neutral' | 'supportive' | 'leading';
/** A stakeholder (GanttStakeholders): a client's person or anyone outside the team a project depends on. */
export interface GanttStakeholder { id: string; name: string; org: string; role: string; projects: string[]; email: string; phone: string; telegram: string; slack: string; channel: 'email' | 'telegram' | 'slack' | 'phone' | 'meeting'; power: 'high' | 'low'; interest: 'high' | 'low'; now: StakeholderLevel; wanted: StakeholderLevel; /** Days between contacts; null - when there is a reason. */ every: number | null; lastContact: IsoDate | null; /** The member who keeps the contact: their reminders go to their calendar. */ owner?: string | null; note: string; log: PaymentLogEntry[] }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  GanttChains: { BILLING: ('none' | 'billed' | 'decide')[]; ROOTS: ChainRules['chainRoot'][]; NEW_WORK: ChainRules['newWork'][]; CLIENT_HOURS: ChainRules['clientHours'][]; FOLD: number; setting(data: GanttDataShape, pid: string, k: keyof ChainRules, rules?: Partial<ChainRules> | null): any; isNew(c: GanttChangeRequest): boolean; rootOf(data: GanttDataShape, c: GanttChangeRequest, rules?: Partial<ChainRules> | null): string | null; line(data: GanttDataShape, id: string): ChainHistory['line'] | null; requests(data: GanttDataShape, id: string, rules?: Partial<ChainRules> | null): GanttChangeRequest[]; place(data: GanttDataShape, c: GanttChangeRequest, rules?: Partial<ChainRules> | null): { root: string; index: number; count: number; prev: GanttChangeRequest | null; next: GanttChangeRequest | null } | null; history(data: GanttDataShape, id: string, rules?: Partial<ChainRules> | null): ChainHistory | null; warnings(data: GanttDataShape, line: ChainHistory['line'], list: GanttChangeRequest[], rules?: Partial<ChainRules> | null): ChainHistory['warnings']; brief(data: GanttDataShape, id: string, rules?: Partial<ChainRules> | null): ChainHistory['totals'] | null; earlier(data: GanttDataShape, c: Partial<GanttChangeRequest>, rules?: Partial<ChainRules> | null): GanttChangeRequest[]; fold<T>(steps: T[], open: boolean): { shown: T[]; folded: number }; yes(c: GanttChangeRequest): boolean };
  GanttComms: { KINDS: GanttCommItem['kind'][]; EVERY: number[]; AHEAD: number; BACK: number; plan(data: GanttDataShape): GanttCommItem[]; byId(data: GanttDataShape, id: string): GanttCommItem | null; log(data: GanttDataShape): GanttCommSend[]; days(p: GanttCommItem, from: IsoDate, to: IsoDate): IsoDate[]; sent(data: GanttDataShape, id: string, day: IsoDate): GanttCommSend | null; next(data: GanttDataShape, p: GanttCommItem): IsoDate | null; calendar(data: GanttDataShape, person?: string | null): GanttCalendar; events(data: GanttDataShape, person?: string | null): NonNullable<GanttDataShape['calendarEvents']>; allEvents(data: GanttDataShape): NonNullable<GanttDataShape['calendarEvents']>; attendee(data: GanttDataShape, email: string): string; touches(data: GanttDataShape, s: GanttStakeholder): { day: IsoDate; via: 'plan' | 'event'; ref?: string; title: string }[]; nextMeeting(data: GanttDataShape, s: GanttStakeholder): NonNullable<GanttDataShape['calendarEvents']>[number] | null; agenda(data: GanttDataShape, viewer?: string | null): { key: string; kind: 'plan' | 'contact' | 'task' | 'event'; day: IsoDate; at?: string; title: string; who: string[]; channel: string | null; project: string | null; ref: string; done: boolean; late: boolean; synced: boolean; checkOn?: boolean }[]; summary(data: GanttDataShape, viewer?: string | null): { today: number; late: number; week: number; plan: number }; late(data: GanttDataShape): { plan: GanttCommItem; day: IsoDate }[]; edit: { save<T extends { id: string | null }>(list: T[], x: T): T[]; drop<T extends { id: string | null }>(list: T[], id: string): T[] } };
  GanttZones: { ROWS: { zone: string; also: string[]; alone?: boolean }[]; RU: string[]; rowOf(zone: string): { zone: string; also: string[]; alone?: boolean } | null; minutes(zone: string, at?: Date | null): number; offsetText(zone: string, at?: Date | null): string; label(L: unknown, zone: string, at?: Date | null, short?: boolean): string; value(zone: string | null): string | null; options(L: unknown, at?: Date | null, keep?: string | null): { value: string; label: string; search: string }[]; browser(): string | null };
  GanttSourcing: { STATES: GanttSourcingDecision['state'][]; SOURCES: ('make' | 'buy')[]; SOON: number; SCORE: [number, number]; CRITERIA: { key: string; weight: number }[]; all(data: GanttDataShape): GanttSourcingDecision[]; byId(data: GanttDataShape, id: string): GanttSourcingDecision | null; score(rec: { criteria: { name: string; weight: number }[] }, opt: { scores?: (number | null)[] }): number | null; best(rec: GanttSourcingDecision): GanttSourcingOption | null; chosen(rec: GanttSourcingDecision): GanttSourcingOption | null; result(data: GanttDataShape, rec: GanttSourcingDecision): { cost: GanttCost | null; staffing: GanttStaffingRequest | null }; late(data: GanttDataShape, rec: GanttSourcingDecision): boolean; idle(data: GanttDataShape, rec: GanttSourcingDecision): boolean; summary(data: GanttDataShape, list?: GanttSourcingDecision[]): { analysis: number; late: number; decided: number; make: number; buy: number; idle: number }; edit: { save(list: GanttSourcingDecision[], r: GanttSourcingDecision): GanttSourcingDecision[]; drop(list: GanttSourcingDecision[], id: string): GanttSourcingDecision[] } };
  GanttStaffing: { STATES: GanttStaffingRequest['state'][]; SOON: number; all(data: GanttDataShape): GanttStaffingRequest[]; byId(data: GanttDataShape, id: string): GanttStaffingRequest | null; gap(data: GanttDataShape, r: GanttStaffingRequest): boolean; mondays(from: IsoDate, to: IsoDate): DayNum[]; free(data: GanttDataShape, personId: string, from: IsoDate, to: IsoDate): { free: number; weeks: number; perWeek: number; offDays: number }; candidates(data: GanttDataShape, r: GanttStaffingRequest): { person: GanttPerson; free: number; weeks: number; perWeek: number; offDays: number; fits: boolean; onTeam: boolean }[]; summary(data: GanttDataShape, list?: GanttStaffingRequest[]): { open: number; gaps: number; assigned: number; hours: number }; edit: { save(list: GanttStaffingRequest[], r: GanttStaffingRequest): GanttStaffingRequest[]; drop(list: GanttStaffingRequest[], id: string): GanttStaffingRequest[] } };
  GanttScope: { of(data: GanttDataShape, pid: string): GanttScopeRecord | null; milestones(data: GanttDataShape, pid: string): GanttItem[]; work(data: GanttDataShape, key: string): GanttItem[]; projectWork(data: GanttDataShape, pid: string): GanttItem[]; added(data: GanttDataShape, pid: string): GanttItem[]; crept(data: GanttDataShape, pid: string): GanttItem[]; entry(data: GanttDataShape, key: string): { milestone: GanttItem; work: GanttItem[]; done: number; added: GanttItem[]; crept: GanttItem[]; requirements: GanttRequirement[]; criteria: { text: string; met: boolean }[]; accountable: string[]; budget: number | null; changes: GanttChangeRequest[] } | null; projects(data: GanttDataShape): GanttDataShape['projects']; summary(data: GanttDataShape, list?: { id: string }[]): { projects: number; baselined: number; statements: number; added: number; crept: number }; edit: { save(list: GanttScopeRecord[], s: GanttScopeRecord): GanttScopeRecord[] } };
  GanttReports: { AREAS: ('schedule' | 'cost' | 'scope' | 'risk')[]; TONES: ('good' | 'warning' | 'bad')[]; DAYS: number; AHEAD: number; worst(list: string[]): 'good' | 'warning' | 'bad' | 'none'; week(data: GanttDataShape): { from: IsoDate; to: IsoDate }; build(data: GanttDataShape, pid: string): { from: IsoDate; to: IsoDate; status: 'good' | 'warning' | 'bad' | 'none'; areas: Record<'schedule' | 'cost' | 'scope' | 'risk', { status: 'good' | 'warning' | 'bad' | 'none'; [k: string]: unknown }> }; all(data: GanttDataShape): GanttStatusReport[]; forProject(data: GanttDataShape, pid: string): GanttStatusReport[]; current(data: GanttDataShape, pid: string): GanttStatusReport | null; lastSent(data: GanttDataShape, pid: string): GanttStatusReport | null; since(data: GanttDataShape, pid: string): number | null; projects(data: GanttDataShape): GanttDataShape['projects']; planSend(data: GanttDataShape, pid: string): { plan: GanttCommItem; day: IsoDate } | null; /** Whether the plan is a client's. */ forClient(data: GanttDataShape): boolean; /** What a reader sees: the team this week's built report; a client the last one sent, frozen. */ view(data: GanttDataShape, pid: string): { rep: any | null; cur: GanttStatusReport | null; frozen: boolean }; summary(data: GanttDataShape, list?: { id: string }[]): { bad: number; warning: number; good: number; toSend: number }; edit: { save(list: GanttStatusReport[], r: GanttStatusReport): GanttStatusReport[] } };
  GanttChanges: { /** The working days a project's requests may wait (its plan's). */ limit(data: GanttDataShape, pid: string): number; KINDS: NonNullable<GanttChangeRequest['kind']>[]; CONTRACT: NonNullable<GanttChangeRequest['contract']>[]; kindOf(c: Partial<GanttChangeRequest>): NonNullable<GanttChangeRequest['kind']>; contractOf(c: Partial<GanttChangeRequest>): NonNullable<GanttChangeRequest['contract']>; /** Its days and money may go below zero. */ canSave(c: Partial<GanttChangeRequest>): boolean; /** The contract covers it: not a change. */ inScope(c: Partial<GanttChangeRequest>): boolean; needsClause(c: Partial<GanttChangeRequest>): boolean; /** The project's contract by its plan. */ contractType(data: GanttDataShape, pid: string): 'fixed' | 'tm'; /** Approved on a fixed-price contract, changes the days or money, no amendment (changeUnsigned). */ unsigned(data: GanttDataShape, c: GanttChangeRequest): boolean; /** A substitution only with its proof. */ estimated(c: Partial<GanttChangeRequest>): boolean; /** The team's own initiative. */ own(c: Partial<GanttChangeRequest>): boolean; tasksOf(c: Partial<GanttChangeRequest>): string[]; /** Hours logged on its tasks. */ hours(data: GanttDataShape, c: GanttChangeRequest): number; /** Hours logged on a request nobody accepted (changeWork). */ unaccepted(data: GanttDataShape, c: GanttChangeRequest): boolean; /** A period's requests: how many came, how each ended, the hours they added, the team's own apart. */ period(data: GanttDataShape, list: GanttChangeRequest[], span: { from: DayNum; to: DayNum }): { came: number; open: number; late: number; approved: number; rejected: number; deferred: number; replaced: number; added: number; own: number; ownHours: number }; TONE: Record<GanttChangeRequest['state'], string>; canApprove(c: Partial<GanttChangeRequest>): boolean; forRequirement(data: GanttDataShape, rid: string): GanttChangeRequest[]; /** Approved or done and not work the contract covers: it changes the baselines. */ changed(c: GanttChangeRequest): boolean; sign(n: number): '+' | '−' | ''; daysText(L: unknown, n: number): string; moneyText(L: unknown, n: number, cur: string): string;  STATES: GanttChangeRequest['state'][]; SOURCES: GanttChangeRequest['source'][]; OPEN: GanttChangeRequest['state'][]; WAIT: number; all(data: GanttDataShape): GanttChangeRequest[]; byId(data: GanttDataShape, id: string): GanttChangeRequest | null; forProject(data: GanttDataShape, pid: string): GanttChangeRequest[]; open(c: GanttChangeRequest): boolean; waiting(data: GanttDataShape, c: GanttChangeRequest): number | null; late(data: GanttDataShape, c: GanttChangeRequest): boolean; approvedImpact(data: GanttDataShape, pid: string): { days: number; cost: number; count: number }; summary(data: GanttDataShape, list?: GanttChangeRequest[]): { open: number; late: number; approved: number; rejected: number; days: number; cost: number }; sort(data: GanttDataShape, list: GanttChangeRequest[]): GanttChangeRequest[]; edit: { save(list: GanttChangeRequest[], x: GanttChangeRequest): GanttChangeRequest[]; drop(list: GanttChangeRequest[], id: string): GanttChangeRequest[] } };
  /** #448: sources of knowledge and their facts. */
      GanttDifferences: { ABOUT: DifferenceAbout[]; FROM: DifferenceFrom[]; TRUST: { [about in DifferenceAbout]: DifferenceFrom }; AGE: number; all(data: GanttDataShape): SourceDifference[]; byId(data: GanttDataShape, id: string): SourceDifference | null; trusted(rules: TrustRules | null | undefined, about: DifferenceAbout): DifferenceFrom;
        mark(x: SourceDifference): string; open(x: SourceDifference): boolean; state(x: SourceDifference): 'open' | 'asked' | 'settled'; sides(rules: TrustRules | null | undefined, x: SourceDifference): DifferenceSide[]; waiting(data: GanttDataShape): SourceDifference[]; /** The open ones about one record. */ about(data: GanttDataShape, view: string, item: string): SourceDifference[]; ofFact(data: GanttDataShape, id: string): SourceDifference[];
        settle(x: SourceDifference, from: DifferenceFrom, by: string, on: IsoDate, why: string): SourceDifference; ask(x: SourceDifference, who: string, by: string, on: IsoDate): SourceDifference; /** Days since a fact was written or confirmed, null while it is not old. */ old(data: GanttDataShape, rules: TrustRules | null | undefined, fact: { on: IsoDate; checked?: IsoDate }): number | null;
        seen(data: GanttDataShape, member: WorkspaceMember, inProject: (id: string) => boolean, money: boolean, owners: string[]): SourceDifference[]; edit: { save(list: SourceDifference[], x: SourceDifference): SourceDifference[]; drop(list: SourceDifference[], id: string): SourceDifference[] } };
  GanttSources: { KINDS: FactKind[]; EVERY: KnowledgeSource['every'][]; OPEN_TO: KnowledgeSource['open']; all(data: GanttDataShape): KnowledgeSource[]; byId(data: GanttDataShape, id: string): KnowledgeSource | null; facts(data: GanttDataShape): KnowledgeFact[]; fact(data: GanttDataShape, id: string): KnowledgeFact | null; forProject(data: GanttDataShape, projectId: string): KnowledgeFact[]; touches(s: KnowledgeSource, inP: (id: string | null) => boolean): boolean; sourcesOf(data: GanttDataShape, projectId: string): KnowledgeSource[]; waits(fact: KnowledgeFact): boolean; waiting(data: GanttDataShape): KnowledgeFact[]; summary(data: GanttDataShape, list?: KnowledgeFact[]): { total: number; proposed: number; gone: number; sources: number; failed: number }; sort(list: KnowledgeFact[]): KnowledgeFact[]; parts(source: KnowledgeSource): (KnowledgeSource['parts'][number] & { means: FactKind | 'none' })[]; taken(source: KnowledgeSource): number;
        seenBy(source: { by: string; open?: string[] } | null | undefined, member: WorkspaceMember): boolean; /** Whether a member may read a fact: its source, its project and, for an amount, the right to amounts. */ reads(data: GanttDataShape, member: WorkspaceMember, inProject: (id: string) => boolean, money: boolean, fact: KnowledgeFact | null | undefined): boolean; /** Who may change, open or unlink it. */ owns(source: { by: string } | null | undefined, member?: WorkspaceMember | null): boolean; seen(data: GanttDataShape, member: WorkspaceMember, inProject: (id: string) => boolean, money: boolean): { sources: KnowledgeSource[]; facts: KnowledgeFact[] }; /** The repositories a person may link: every one to a `keeper` of the connections, else those of the projects they see. */ /** What was typed or pasted as a repository, or null. */ place(text: string): { repo: string; folder: string | null } | null; repos(data: GanttDataShape, connected: string[], keeper: boolean): string[]; /** A reading as a person may see it: without amounts no words of the source. */ reading<R extends Partial<Pick<KnowledgeSource, 'parts'>>>(r: R, money: boolean): R; edit: { save<T extends { id: string }>(list: T[], x: T): T[]; drop<T extends { id: string }>(list: T[], id: string): T[]; unlink(data: GanttDataShape, id: string, keep: boolean): { sources: KnowledgeSource[]; facts: KnowledgeFact[] } } };
  GanttRequirements: { PRIORITIES: GanttRequirement['priority'][]; STATES: GanttRequirement['state'][]; TRACE: ('unplanned' | 'planned' | 'building' | 'built' | 'accepted')[]; all(data: GanttDataShape): GanttRequirement[]; byId(data: GanttDataShape, id: string): GanttRequirement | null; forProject(data: GanttDataShape, pid: string): GanttRequirement[]; items(data: GanttDataShape, r: GanttRequirement): GanttItem[]; trace(data: GanttDataShape, r: GanttRequirement): 'unplanned' | 'planned' | 'building' | 'built' | 'accepted'; untraced(data: GanttDataShape, r: GanttRequirement): boolean; summary(data: GanttDataShape, list?: GanttRequirement[]): { total: number; must: number; untraced: number; accepted: number; proposed: number }; sort(list: GanttRequirement[]): GanttRequirement[]; ofMilestone(data: GanttDataShape, key: string): GanttRequirement[]; edit: { save(list: GanttRequirement[], x: GanttRequirement): GanttRequirement[]; drop(list: GanttRequirement[], id: string): GanttRequirement[] } };
  GanttQuality: { KINDS: GanttAudit['kind'][]; all(data: GanttDataShape): GanttAudit[]; byId(data: GanttDataShape, id: string): GanttAudit | null; forProject(data: GanttDataShape, pid: string): GanttAudit[]; count(a: GanttAudit): { met: number; total: number }; passed(a: GanttAudit): boolean; open(a: GanttAudit): boolean; report(data: GanttDataShape, pid: string): { firstPass: number; accepted: number; rejected: number; bugsOpen: number; bugs: number; audits: number; auditsPassed: number; last: IsoDate | null }; summary(data: GanttDataShape, pids?: string[]): { audits: number; passed: number; open: number; bugsOpen: number; firstPass: number; accepted: number }; edit: { save(list: GanttAudit[], x: GanttAudit): GanttAudit[]; drop(list: GanttAudit[], id: string): GanttAudit[] } };
  GanttTeam: { ROLES: ('R' | 'A' | 'C' | 'I')[]; STAGES: GanttAssessment['stage'][]; SCORES: ('delivery' | 'collaboration' | 'communication')[]; SCALE: number[]; row(data: GanttDataShape, key: string): GanttRaciRow | null; milestones(data: GanttDataShape, pid: string): GanttItem[]; people(data: GanttDataShape, pid: string): GanttPerson[]; byRole(r: { roles: Record<string, string> } | null): { R: string[]; A: string[]; C: string[]; I: string[] }; noA(r: GanttRaciRow | null): boolean | null; matrix(data: GanttDataShape, pid: string): { rows: number; set: number; broken: number }; charter(data: GanttDataShape, pid: string): GanttTeamCharter | null; assessments(data: GanttDataShape): GanttAssessment[]; assessment(data: GanttDataShape, id: string): GanttAssessment | null; latest(data: GanttDataShape, pid: string): GanttAssessment | null; mean(a: GanttAssessment | null): number | null; edit: { saveRow(list: GanttRaciRow[], r: GanttRaciRow): GanttRaciRow[]; saveCharter(list: GanttTeamCharter[], c: GanttTeamCharter): GanttTeamCharter[]; saveAssessment(list: GanttAssessment[], a: GanttAssessment): GanttAssessment[]; dropAssessment(list: GanttAssessment[], id: string): GanttAssessment[]; saveTeam(list: WorkspaceTeam[], t: WorkspaceTeam): WorkspaceTeam[]; dropTeam(list: WorkspaceTeam[], id: string): WorkspaceTeam[] }; teams(data: GanttDataShape): WorkspaceTeam[]; team(data: GanttDataShape, id: string): WorkspaceTeam | null; teamsOf(data: GanttDataShape, personId: string): WorkspaceTeam[]; teamPeople(data: GanttDataShape, ids: string[] | null): string[] | null; withTeams(data: GanttDataShape, filters: Filters): Filters };
  GanttStart: { accounts(workspaces: Workspace[] | null, account?: WorkspaceChoiceProps['account']): { who: string; workspaces: Workspace[] }[]; address(w: Pick<Workspace, 'url'>): string };
  GanttPhaseCheck: { SAYS: ('met' | 'notMet' | 'unknown')[]; read(data: GanttDataShape, project: string, answer: GanttPhaseAnswer | null): { at: string | null; rows: (GanttPhaseGate['rows'][number] & { says: 'met' | 'notMet' | 'unknown'; why: string; needs: string; hidden: boolean; sources: { kind: GanttPhaseSource['kind']; id: string | null; text: string; url: string | null }[] })[]; drafts: GanttPhaseDraft[] }; source(data: GanttDataShape, s: GanttPhaseSource): { kind: GanttPhaseSource['kind']; id: string | null; text: string; url: string | null } | null; record(data: GanttDataShape, project: string, draft: GanttPhaseDraft, author: string): GanttRisk | GanttLesson | GanttAcceptanceRecord };
  GanttPhases: { CHECKS: NonNullable<GanttPhaseCriterion['check']>[]; PROOFS: ('doc' | 'deliverable' | 'figure' | 'word')[]; STATES: GanttPhaseCriterion['state'][]; of(data: GanttDataShape, project: string): GanttPhases | null; gate(data: GanttDataShape, project: string): GanttPhaseGate | null; choices(data: GanttDataShape, project: string): GanttPhaseChoice[]; decide(data: GanttDataShape, project: string, d: { choice: GanttPhaseChoice; reason: string; decidedBy: string; by: string; on: IsoDate; conditions?: { text: string; owner: string; due: IsoDate }[] }): GanttPhases; late(data: GanttDataShape): { project: string; condition: GanttPhaseCondition }[]; stage(data: GanttDataShape, project: string): 'none' | 'on' | 'over'; summary(data: GanttDataShape, projects: GanttProject[]): { on: number; ready: number; paused: number; late: number; none: number } };
  GanttCharters: { STATES: GanttCharter['state'][]; STAGES: ('none' | GanttCharter['state'])[]; KINDS: GanttLesson['kind'][]; AREAS: GanttLesson['area'][]; CHECKS: GanttCloseCheck['key'][]; all(data: GanttDataShape): GanttCharter[]; of(data: GanttDataShape, pid: string): GanttCharter | null; ongoing(p: { deadlines?: string }): boolean; projects(data: GanttDataShape): GanttDataShape['projects']; stage(data: GanttDataShape, pid: string): 'none' | GanttCharter['state']; count(list?: { met: boolean }[]): { met: number; total: number }; lessons(data: GanttDataShape): GanttLesson[]; lesson(data: GanttDataShape, id: string): GanttLesson | null; lessonsOf(data: GanttDataShape, pid: string): GanttLesson[]; milestones(data: GanttDataShape, pid: string): GanttItem[]; schedule(data: GanttDataShape, pid: string): { count: number; from: IsoDate | null; to: IsoDate | null }; checks(data: GanttDataShape, pid: string): GanttCloseCheck[]; ready(data: GanttDataShape, pid: string): boolean; report(data: GanttDataShape, pid: string): { milestones: { accepted: number; total: number }; planned: IsoDate | null; actual: IsoDate | null; budget: number | null; cost: number; received: number; margin: number; objectives: { met: number; total: number }; risks: { occurred: number; total: number }; issues: number }; started(data: GanttDataShape, pid: string): boolean; needsCharter(data: GanttDataShape, p: { id: string; deadlines?: string }): boolean; closeDue(data: GanttDataShape, p: { id: string; deadlines?: string }): boolean; summary(data: GanttDataShape, list?: { id: string }[]): { none: number; draft: number; approved: number; closing: number; closed: number; needs: number }; lessonSummary(list: GanttLesson[]): { total: number; keep: number; change: number; projects: number }; runDays(data: GanttDataShape, c: GanttCharter | null): number | null; edit: { save(list: GanttCharter[], c: GanttCharter): GanttCharter[]; saveLesson(list: GanttLesson[], l: GanttLesson): GanttLesson[]; dropLesson(list: GanttLesson[], id: string): GanttLesson[] } };
  GanttIssues: { PRIORITIES: GanttIssue['priority'][]; STATES: GanttIssue['state'][]; all(data: GanttDataShape): GanttIssue[]; byId(data: GanttDataShape, id: string): GanttIssue | null; ofRisk(data: GanttDataShape, riskId: string): GanttIssue | null; late(data: GanttDataShape, x: Pick<GanttIssue, 'state' | 'due'>): boolean; sort(list: GanttIssue[]): GanttIssue[]; drawn(data: GanttDataShape, project: string | null): { contingency: number; management: number }; summary(data: GanttDataShape, list?: GanttIssue[]): { open: number; late: number; high: number; fromRisks: number }; edit: { save(list: GanttIssue[], x: GanttIssue): GanttIssue[]; drop(list: GanttIssue[], id: string): GanttIssue[] } };
  GanttRisks: { /** A risk's zone on its project's appetite. */ zone(data: GanttDataShape, r: GanttRisk): 'high' | 'medium' | 'low';  stepOf(pct: number): number; chanceOf(r: Pick<GanttRisk, 'chance' | 'probability'>): number; emv(r: Pick<GanttRisk, 'chance' | 'probability' | 'cost'>): number; exposure(data: GanttDataShape, project: string | null): { threats: number; opportunities: number; reserve: number; priced: number; unpriced: number }; KINDS: GanttRisk['kind'][]; RESPONSES: Record<GanttRisk['kind'], GanttRisk['response'][]>; STATES: GanttRisk['state'][]; SCALE: number[]; HIGH: number; MEDIUM: number; all(data: GanttDataShape): GanttRisk[]; byId(data: GanttDataShape, id: string): GanttRisk | null; score(r: Pick<GanttRisk, 'probability' | 'impact'>): number; level(score: number): 'low' | 'medium' | 'high'; live(r: Pick<GanttRisk, 'state'>): boolean; reviewDue(data: GanttDataShape, r: Pick<GanttRisk, 'state' | 'review'>): boolean; sort(list: GanttRisk[]): GanttRisk[]; matrix(list: GanttRisk[], kind: GanttRisk['kind']): Record<number, Record<number, GanttRisk[]>>; summary(data: GanttDataShape, list?: GanttRisk[]): { threats: number; opportunities: number; high: number; reviews: number; occurred: number }; edit: { save(list: GanttRisk[], r: GanttRisk): GanttRisk[]; drop(list: GanttRisk[], id: string): GanttRisk[] } };
  GanttStakeholders: { LEVELS: StakeholderLevel[]; CHANNELS: GanttStakeholder['channel'][]; CADENCE: (number | null)[]; QUADRANTS: string[]; SOON: number; all(data: GanttDataShape): GanttStakeholder[]; byId(data: GanttDataShape, id: string): GanttStakeholder | null; byEmail(data: GanttDataShape, email: string): GanttStakeholder | null; lastTouch(data: GanttDataShape, s: GanttStakeholder): { day: IsoDate; via: 'hand' | 'plan' | 'event'; ref?: string; title?: string } | null; quadrant(s: GanttStakeholder): 'closely' | 'satisfied' | 'informed' | 'monitor'; gap(s: GanttStakeholder): number; nextContact(data: GanttDataShape, s: GanttStakeholder): IsoDate | null; due(data: GanttDataShape, s: GanttStakeholder): 'overdue' | 'today' | 'soon' | 'later' | null; queue(data: GanttDataShape): GanttStakeholder[]; byOrg(list: GanttStakeholder[]): { org: string; people: GanttStakeholder[] }[]; summary(data: GanttDataShape, list?: GanttStakeholder[]): { people: number; overdue: number; soon: number; gaps: number }; edit: { save(list: GanttStakeholder[], s: GanttStakeholder): GanttStakeholder[]; drop(list: GanttStakeholder[], id: string): GanttStakeholder[] } };
}

// src/types/screens.d.ts - the screens: each view and the page that holds them.

export interface FinanceViewProps { data: GanttDataShape; filters: Filters; /** Chosen in the top bar. */ period: FinancePeriod; onProject: (id: string) => void; /** `fin:<project>`. */ selectedKey?: string | null }
export interface CostsViewProps { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; /** Absent: the view only reads. */ onAdd?: (() => void) | null; empty?: ReactElement }
/** The Portfolio view. */
export interface PortfolioViewProps extends ViewProps, SetupProp { onProject: (id: string) => void }
/** The Project view. */
export interface ProjectViewProps extends ViewProps, SetupProp { /** The projects shown, in priority order: the chosen ones, else every shown project. */ projectIds: string[]; unfolded: Set<string>; onToggle: (key: string) => void; /** The fold button's next depth (milestones → items → sub-tasks → milestones); kept for the viewer. */ onDepth?: (depth: 'milestones' | 'items' | 'subtasks') => void }
/** The People view. */
export interface PeopleViewProps extends ViewProps, SetupProp { /** Settings' thresholds for the load's tones. */ loadLimits?: { loadUnder: number; loadOver: number }; /** Exceptions to the level: `person:<id>` flips that person. */ unfolded?: Set<string>; onToggle?: (key: string) => void; /** «Fold all» → false, «Unfold all» → true. */ onFoldAll?: (open: boolean) => void }
/** The Changes view. */
export interface ChangesViewProps { data: GanttDataShape; filters: Filters; compare: IsoDate | null; onOpen: (key: string) => void; empty?: ReactElement }
/** The whole page. */
/** The Payments view. */
/** Money by month in one place: overdue, expected, received, by contract (and exchange differences when there are any), one column per month. */
export interface PaymentsViewProps extends SetupProp { data: GanttDataShape; filters: Filters; zoom: Zoom; warnings: GanttWarning[]; selectedKey?: string | null; flashKey?: string | null; onOpen: (key: string) => void; onProject: (id: string) => void; /** The overdue row's head: open the list of overdue payments. */ onOverdue?: () => void; /** #444: the head of the row «not confirmed»: open their list. */ onUnconfirmed?: () => void; /** The «Not on the chart» line: open their list. */ onUnplaced?: () => void; /** «Compare with the file». */ onImport?: (() => void) | null; /** The «Sent on» row's head: opens «Procurement» (commissions are recorded there). */ onPaidOut?: (() => void) | null; empty?: ReactElement; /** From the settings, default `show`. */ emptyMonths?: 'show' | 'hide'; /** From the settings, default `count`. */ hiddenMoney?: 'count' | 'skip' }
export interface LandingPageProps {
  /** Draws the live app for the window, opened on that view (GanttApp with the demo data and `startView`). */
  renderView?: ((view: View) => ReactNode) | null;
  /** Opens the whole demo: the first screen's main act and the window's «open full screen». */
  onDemo?: (() => void) | null;
  lang?: string; onLang?: ((lang: string) => void) | null; dark?: boolean; onTheme?: ((dark: boolean) => void) | null;
  /** The addresses the page links to; one left out is not drawn. */
  links?: { repo?: string; guide?: string; docs?: string; board?: string; changes?: string; licence?: string };
}
export interface GanttAppProps extends WorkspaceHostProps {
  /** The domain's rules the product computes (GanttDomain); absent - every rule is the bundle's own. Pass the same object while they stay the same. */
  rules?: GanttRulesHost | null;
  /** #296: every AI client allowed in, with who allowed it; allowing one as oneself, disconnecting one. */
  grants?: ClientGrant[] | null;
  onGrantAllow?: ((id: string) => Promise<Partial<ClientGrant> | null>) | null;
  onGrantDisconnect?: ((id: string) => Promise<unknown>) | null;
  /** #281, #282: a ready task handed to the coding agent on GitHub; a promise of its claim. */
  onHandToAgent?: ((key: string, agent: string) => Promise<AgentClaim>) | null;
  /** Recording own tasks (the task board): created, changed, moved; resolves with the saved one (its id and log). Without it the board only reads. */
  onTaskSave?: (task: GanttTask, change: TaskChange) => Promise<GanttTask>;
  onCommSave?: (x: GanttCommItem, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttCommItem>;
  onCommSent?: (x: GanttCommSend, change: { action: 'comm.sent'; summary: string; comment: string; by?: string }) => Promise<GanttCommSend>;
  onCalendarSave?: (x: GanttCalendar, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttCalendar>;
  /** #448: a source linked, changed or read again; what the host reads there; unlinked; a fact decided. */
  /** #449: a side taken with why, or a named person asked. */ onDifferenceSave?: (x: SourceDifference, change: { action: 'diff.settle' | 'diff.ask'; summary: string; comment: string }) => Promise<SourceDifference>;
  onSourceSave?: (x: KnowledgeSource, change: { action: string; summary: string; comment: string; by?: string }) => Promise<{ source: KnowledgeSource; facts?: KnowledgeFact[] }>; onSourceRead?: (x: KnowledgeSource) => Promise<Pick<KnowledgeSource, 'parts' | 'skipped' | 'readAt' | 'came'>>; onSourceUnlink?: (x: KnowledgeSource, keep: boolean, change: { action: string; summary: string; comment: string; by?: string }) => Promise<unknown>; onFactSave?: (x: KnowledgeFact, change: { action: string; summary: string; comment: string; by?: string }) => Promise<KnowledgeFact>;
  onSourcingSave?: (x: GanttSourcingDecision, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttSourcingDecision>; /** A timer started or stopped (GanttTime). */ onTimerSave?: (x: GanttTimer, change: { action: 'timer.start' | 'timer.stop'; summary: string; comment: string; by: string }) => Promise<GanttTimer>; /** A worklog written in Vikha, from the timer or by hand. */ onWorklogSave?: (x: NonNullable<GanttDataShape['worklogs']>[number], change: { action: 'worklog.add'; summary: string; comment: string; by: string }) => Promise<NonNullable<GanttDataShape['worklogs']>[number]>; /** A task kept in Vikha created, changed, commented (GanttItems; its project's plan tracker vikha or mirror). */ onItemSave?: (x: GanttItem, change: { action: 'item.create' | 'item.edit' | 'item.comment'; summary: string; comment: string; by: string }) => Promise<GanttItem | null>; /** A story's delivery: answers, confirmations, «keep whole» (GanttDelivery). */ onDeliverySave?: (x: GanttDelivery, change: { action: string; summary: string; comment: string; by: string }) => Promise<GanttDelivery>;
  onStaffingSave?: (x: GanttStaffingRequest, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttStaffingRequest>;
  onScopeSave?: (x: GanttScopeRecord, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttScopeRecord>;
  onReportSave?: (x: GanttStatusReport, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttStatusReport>;
  onChangeSave?: (x: GanttChangeRequest, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttChangeRequest>;
  onRequirementSave?: (x: GanttRequirement, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttRequirement>;
  onAuditSave?: (x: GanttAudit, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttAudit>;
  onRaciSave?: (x: GanttRaciRow, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttRaciRow>;
  onTeamCharterSave?: (x: GanttTeamCharter, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttTeamCharter>;
  onAssessmentSave?: (x: GanttAssessment, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttAssessment>;
  onCharterSave?: (c: GanttCharter, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttCharter>;
  /** «Phases» → «Check with the assistant» (#416): what it found for each criterion of the project's gate, and its drafts. Nothing is saved by it. */
  onPhaseCheck?: (project: string) => Promise<GanttPhaseAnswer>;
  /** «Start and close» → «Phases» (GanttPhases): `phase.add`, `phase.plan`, `phase.criterion`, `phase.decide`, `phase.done`; resolves to the saved record. Jira is never written. */
  onPhasesSave?: (r: GanttPhases, change: { action: string; summary: string; comment: string }) => Promise<GanttPhases>;
  onLessonSave?: (l: GanttLesson, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttLesson>;
  onCalendarSync?: (person: string) => Promise<{ syncedAt: string }>;
  onCalendarConnect?: (person: string) => Promise<Partial<GanttCalendar>>;
  /** «AI and agents»: the host signs the workspace in to its Claude subscription (OAuth); a promise of who and which plan. */
  onConnectAi?: (key: string) => Promise<{ key: string; org: string }>;
  /** #167: Vikha in the viewer's own Claude or ChatGPT: the address and their clients, and a change of them. #269: followed when it changes (it may come after the first draw). */
  mcp?: McpState | null;
  onMcpSave?: (next: McpState) => Promise<unknown>;
  /** #165: a project's shared mailbox connected in Google's window. */
  onMailbox?: (address: string) => Promise<{ address: string }>;
  /** #165: the viewer's own mailboxes, their sign-in in Google's window and their save. */
  mail?: MailBoxes | null;
  /** #168, #172: a team's own copy's apps at Google and Slack; absent - Vikha's hosted apps. */
  ownApps?: OwnApps | null;
  /** #175: the viewer's own Slack sign-ins, with Slack's own sign-in and saving. */
  slackMe?: SlackMe | null;
  onSlackSignIn?: (id: string) => Promise<{ name: string }>;
  onSlackMeSave?: (next: SlackMe) => Promise<unknown>;
  onMailConnect?: () => Promise<{ address: string; at?: string }>;
  onMailSave?: (next: MailBoxes) => Promise<unknown>;
  /** The in-app assistant: this person's threads and skills, their own Claude, the host's calls (AssistantPanel). */
  /** The activity log: the entries this person may see, Undo and the owner's CSV (ActivityView, `#/log`). */
  activity?: { entries: ActivityLogEntry[]; onUndo?: ((e: ActivityLogEntry) => Promise<unknown>) | null; /** #290: the owner's export of the filtered list, as CSV or JSON lines; only in a copy with the commercial part. */ onExport?: ((list: ActivityLogEntry[], format: 'csv' | 'jsonl') => Promise<{ n: number }>) | null } | null;
  assistant?: { threads: AssistantThread[]; skills: AssistantSkill[]; mine: ClaudeOwn | null; onSend: (t: AssistantThread, pick: { model: string; effort: string }) => Promise<AssistantThread>; onAnswer: (t: AssistantThread, id: string, a: { state: 'applied' | 'rejected'; to: unknown }) => Promise<AssistantThread>; onStop?: () => void; onSkillSave: (s: AssistantSkill) => Promise<AssistantSkill>; onSkillRun: (s: AssistantSkill) => Promise<AssistantThread>; onConnect?: () => Promise<{ email: string; plan: string; device?: string }>; onMineSave?: (next: ClaudeOwn) => Promise<unknown> } | null;
  /** «Ask the agent» on a story: a promise of how many changes it proposes. */
  onAgentRun?: (key: string, ask: 'plan' | 'split' | 'estimate' | 'status', agentId: string) => Promise<{ proposed: number }>;
  /** The run on that story stopped. */
  onAgentStop?: (key: string) => Promise<unknown>;
  /** Team → Runs: the runs named are stopped (GanttRuns). */
  onRunStop?: (runs: { key: string; id: string }[]) => Promise<{ at?: string } | unknown>;
  /** How many runs Vikha may keep going at once; null - no limit. */
  onRunsAtOnce?: (n: number | null) => Promise<unknown>;
  /** «Run an agent here» on a task (AgentWork, #291): the run started, or refused (`state: 'refused'`, its `why`). */
  onRunStart?: ((key: string, agentId: string) => Promise<Omit<GanttAgentRun, 'key' | 'project'>>) | null;
  /** The status report's «Draft with the agent»: a promise of the note's text. */
  onDraftNote?: (projectId: string) => Promise<string>;
  /** L: a new task's «Suggest the rest». */
  onSuggest?: SuggestFn;
  /** M: «New project from a brief» - the agent's draft. */
  onDraftProject?: (brief: ProjectBrief) => Promise<ProjectDraft>;
  /** M: the project created from the reviewed draft. */
  onCreateProject?: (brief: ProjectBrief, draft: ProjectDraft) => Promise<{ projectId: string | null }>;
  onBonusSave?: (x: GanttBonus, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttBonus>;
  /** #444: a decision about a check (check.off / check.on / check.keep) or a problem (problem.dismiss / problem.return); resolves with the record, its `by`, `at` and `comment`. */ onProblemSave?: (x: CheckRecord | DismissRecord, change: { action: string; summary: string; comment: string; by: string }) => Promise<CheckRecord | DismissRecord>;
  /** #444: a mark on a task set or taken off (item.mark). */ onMarkSave?: (x: { key: string; mark: ItemMark; on: boolean }, change: { action: string; summary: string; comment: string; by: string }) => Promise<unknown>;
  onPayrollSave?: (x: GanttPayout, change: { action: string; summary: string; comment: string; by?: string }) => Promise<GanttPayout>; /** A project's management plan changed (plan.edit); resolves with the saved plan. */ onPlanSave?: (x: GanttPlan, change: { action: string; summary: string; comment: string; by: string }) => Promise<GanttPlan>; /** A salary's month split over the projects by hand (share.set / share.delete); resolves with the saved split. */ onShareSave?: (x: GanttShare, change: { action: string; summary: string; comment: string; by: string }) => Promise<GanttShare>;
  onFeeRuleSave?: (x: GanttFeeRule, change: { action: 'feeRule.add' | 'feeRule.edit' | 'feeRule.delete' | 'feeRule.restore'; summary: string; comment: string; by?: string }) => Promise<GanttFeeRule>;
  onAcceptanceSave?: (x: GanttAcceptanceRecord, change: { action: 'acceptance.edit' | 'acceptance.submit' | 'acceptance.accept' | 'acceptance.reject' | 'acceptance.check'; summary: string; comment: string; by?: string }) => Promise<GanttAcceptanceRecord>;
  /** Time off asked for, entered, decided on, changed or withdrawn. */
  onTimeOffSave?: (x: GanttTimeOffRecord, change: { action: 'timeOff.ask' | 'timeOff.add' | 'timeOff.approve' | 'timeOff.decline' | 'timeOff.edit' | 'timeOff.withdraw'; summary: string; comment: string; by?: string }) => Promise<GanttTimeOffRecord>;
  onIssueSave?: (x: GanttIssue, change: { action: 'issue.add' | 'issue.edit' | 'issue.resolve' | 'issue.delete' | 'issue.restore'; summary: string; comment: string; by?: string }) => Promise<GanttIssue>;
  onRiskSave?: (r: GanttRisk, change: { action: 'risk.add' | 'risk.edit' | 'risk.delete' | 'risk.restore'; summary: string; comment: string; by?: string }) => Promise<GanttRisk>;
  onStakeholderSave?: (s: GanttStakeholder, change: { action: 'stakeholder.add' | 'stakeholder.edit' | 'stakeholder.contact' | 'stakeholder.delete' | 'stakeholder.restore'; summary: string; comment: string; by?: string }) => Promise<GanttStakeholder>;
  /** The company using this workspace (its settings): its name and logo at the side menu's top; `accent` sets the page's accent. Else the plan's own. */
  company?: WorkspaceCompany | null;
  /** Recording money received (without it the page only reads payments): the payment with one receipt added, fixed or removed, and the change; resolves to the saved payment with its log; a rejection's message shows in the form. */
  onPaymentSave?: (payment: GanttPayment, change: PaymentChange) => Promise<GanttPayment>;
  /** The payments file read again (its lines), and the differences taken saved as one step. */
  onPaymentsFile?: () => Promise<PaymentFileRow[]>;
  onPaymentsImport?: (r: { add: PaymentFileRow[]; change: GanttPayment[] }, change: { action: 'payments.import'; by?: string | null; comment: string; summary: string }) => Promise<{ added: GanttPayment[]; changed: GanttPayment[] }>;
  /** A project's name, code and former names; a project kept only in Vikha (`own`). */
  onGithub?: () => Promise<{ accounts: GithubAccount[]; repos: string[] }>;
  /** #427: the calendar service's own sign-in. */ onTeamCalendar?: () => Promise<Pick<TeamCalendar, 'account' | 'calendars'>>;
  onProjectSave?: (project: { id: string | null; name: string; code?: string; own?: boolean; formerNames: FormerName[]; start?: string; deadline?: string | null }, change: { action: 'project.add' | 'project.edit'; by?: string | null; comment: string; summary: string; before?: unknown }) => Promise<{ id: string; name: string }>;
  /** The wall-clock now (ISO) and why the last sync failed - for the freshness strip. */
  now?: string;
  syncError?: string | SyncWhy | null;
  /** #453: the host's own message over the plan, once for each `id`; `failed` (default) stays until closed. */
  notice?: { id: string | number; text: string; kind?: 'done' | 'failed' } | null;
  /** A Jira card carried to another column on the task board (Settings jiraSync `both`): move the issue to `status` in Jira; resolves with the item as Jira has it now; a rejection puts the card back with the message on it. */
  onJiraStatus?: (key: string, status: string, change: { by: string | null; from: string; to: string; /** #411: the move's id and what Jira asked for on it. */ move?: string; fields?: Record<string, string> }) => Promise<Partial<GanttItem> | null>;
  /** #411: the moves Jira allows for a task now, asked each time. */
  onJiraMoves?: (key: string) => Promise<JiraMove[]>;
  /** #413: a task's history in Jira, asked for when the person wants it. */ onJiraHistory?: JiraHistoryHost;
  /** #412: the fields of a task's type in Jira now, and writing them; `onJiraFieldsSave` resolves with what changed in the item Vikha keeps. */
  onJiraFields?: JiraFieldsHost['fields']; onJiraFieldsSave?: (key: string, changes: JiraFieldChange[], change: { by: string | null }) => Promise<Partial<GanttItem> | null>;
  /** A person's card changed in its window; resolves with the person as saved. */
  /** #394: the hosted Vikha only. */
  newsMail?: NewsChoice | null;
  /** #391: the address book of the owner's account; access is asked when this is called. */
  onContacts?: () => Promise<AccountContact[]>;
  /** #389: the owner lets the company's domain in, or stops it (`joinDomain` of the data). */
  onDomainJoin?: (on: boolean, change: { by: string | null }) => Promise<unknown>;
  /** #393: the viewer's own name or photo, changed by themselves in «My settings»; the host refuses anyone else's. */
  onProfileSave?: (person: string, patch: PersonFacePatch) => Promise<unknown>;
  onPersonSave?: (person: GanttPerson, change: { action: 'person.edit'; by?: string | null; comment: string; summary: string }) => Promise<GanttPerson>;
  /** The viewer may see money (rates, agreements, terms): a card's «Closed» is drawn only then, or for oneself. */
  seeMoney?: boolean;
  /** The viewer's own notes on people, and saving them; no one else ever gets them. */
  personNotes?: Record<string, { text: string; at: string }>; onNoteSave?: (personId: string, text: string) => Promise<unknown>;
  /** Who is looking (a person id; default `author`): only their task spaces are drawn, another space's tasks are left out of the plan. */
  viewer?: string | null;
  /** #457: the viewer's own row, on the team or known by e-mail alone; null - not known yet, no rights are assumed; left out - found in `data.members` by `viewer`. */
  member?: WorkspaceMember | null;
  /** The workspace's setup and saving it (the switcher's «Workspace settings», `setup=workspace[:part]`). */
  /** #387: what follows a workspace's own part of its address, and whether another one is free. */ workspaceAddress?: { ending: string; onCheck?: (address: string) => Promise<{ ok: boolean }> } | null;
  workspaceSetup?: WorkspaceSetup | null; onWorkspaceSave?: (ws: WorkspaceSetup, change: { action: 'workspace.edit'; by?: string | null; comment: string; summary: string }) => Promise<WorkspaceSetup>;
  /** Testing a Jira connection and reading a project's fields, statuses and people; what the host already read. */
  onTestJira?: TestJira; onJiraMeta?: JiraMetaFn; jiraMeta?: TrackerMeta | null;
  /** The owner's backup: when the last was saved (null - never) and saving one (the host makes the file). */
  backupAt?: string | null; onBackup?: () => Promise<BackupResult>;
  /** A meeting added, opened wider or back, a proposal taken or rejected; resolves with the saved meeting. */
  onMeetingSave?: (m: GanttMeeting, change: { action: 'meeting.add' | 'meeting.open' | 'meeting.proposal'; by?: string | null; comment: string; summary: string }) => Promise<GanttMeeting>;
  /** The AI reads a meeting's transcript; resolves with its proposals. Offered only while the workspace's AI is on with a key. */
  onPropose?: (meetingId: string) => Promise<MeetingProposal[]>;
  /** The owner's «Team and access»: a member changed, removed, given back, or the workspace handed over; resolves with the saved member. */
  onMemberSave?: (m: WorkspaceMember, change: MemberChange) => Promise<WorkspaceMember>;
  /** G-17: the owner's «Teams»: a team added, changed, removed or restored (team.*). */
  /** G-18: the company's sign-in, only in a copy with the commercial part. */
  sso?: SsoHost | null;
  onTeamSave?: (team: WorkspaceTeam, change: { action: string; comment: string; summary: string }) => Promise<WorkspaceTeam>;
  onWorkSave?: (work: WorkLists, change: WorkChange) => Promise<unknown>;
  /** An invitation by link; resolves with the member (invited), the person made for them (or null) and the link. */
  /** #390: several people invited at once; the host sends no mail, each member comes back with its `link`. */
  onInvite?: (f: { emails: string[]; role: AccessRole }, change: { by: string | null }) => Promise<WorkspaceMember[]>;
  onInviteAgain?: (m: WorkspaceMember, change: { by: string | null }) => Promise<WorkspaceMember>;
  onInviteLink?: (change: { by: string | null }) => Promise<InviteLink>;
  onInviteLinkOff?: (link: InviteLink, change: { by: string | null }) => Promise<unknown>;
  /** The owner's «Sources»: those projects' Jira tasks become Vikha tasks (their key kept; nothing written to Jira). */
  onMoveFromJira?: (projectIds: string[], change: { by: string | null; tracker: 'vikha' | 'mirror'; /** #30: the workspace's lists with what the projects bring; null - nothing comes along. */ work: WorkLists | null }) => Promise<{ plans: GanttPlan[]; /** The tasks as the host keeps them now, their own fields filled. */ items?: GanttItem[] }>;
  /** «Export everything» in «Data and backups». */
  onExport?: (format: 'csv' | 'json') => Promise<{ file: string }>;
  /** This page's Vikha (SemVer; 0.x - beta): «About Vikha» in Settings; a copy a team runs itself adds how it updates (VikhaUpdateInfo). */
  version?: (VikhaVersion & VikhaUpdateInfo) | null;
  /** «Update to …» in Settings (a person who may change the workspace's settings): the host saves a copy of the data, downloads the release, restarts, reporting each step in `version.update`; the page reloads onto the new version, or the old one is back (rolledBack). */
  onUpdate?: (() => void) | null;
  /** #230: «Check for updates» in Settings: the host looks for a newer release and gives it in `version.latest`; rejects with the reason. */
  onUpdateCheck?: (() => Promise<unknown>) | null;
  /** #374: «Update channel» in Settings: the host keeps the choice with who made it and gives it back in `version.channel`; rejects with the reason. */
  onUpdateChannel?: ((channel: 'stable' | 'edge') => Promise<unknown>) | null;
  /** #232: where the author takes support (one record on the host): «Support the author» in Settings → «About Vikha». */
  support?: VikhaSupport | null;
  /** What the server runs now: newer than `version.current`, a quiet strip «Vikha 0.5.0 is ready» with «Reload». */
  available?: { version: string; notesUrl?: string | null } | null;
  /** The strip's «Reload»; without it the page reloads itself. */
  onReload?: (() => void) | null;
  /** «Sign out» in the workspace switcher. */
  onSignOut?: (() => void) | null;
  /** #265: who is signed in - the side menu's «You», «Sign out» and Settings → «You» show it. */
  account?: SignedInAccount | null;
  /** #274: who the viewer is among the connected tracker's people; the workspace menu opens TrackerMatch in a window to change or undo it. */
  match?: { tracker: string; people: TrackerPerson[]; current?: string | null; /** #410: the match came from the person's own key: Jira named its owner. */ byKey?: boolean; onMatch: (id: string | null) => Promise<unknown> } | null;
  /** #276: the agents' limits and caps saved; resolves with what was kept. */
  /** #324: how a person reaches Vikha's developers; where problems go is `workspaceSetup.problems`, or `feedback.problems` for a member who may not read the setup (#338). */
  feedback?: FeedbackHost | null;
  /** #324: the failed read's request code, on the error screen and in the report. */
  errorCode?: string | null;
  onLimitsSave?: ((limits: GanttAgentLimits, change: { action: 'limits.edit'; by?: string | null; comment: string; summary: string }) => Promise<GanttAgentLimits>) | null;
  /** #266: the owner's «Delete the workspace» in the workspace settings; the host reloads into the sign-in page after it. */
  /** #386: «Delete the example», offered to the owner while the workspace still holds the example it started from; rejects with the reason. */
  onExampleDelete?: (() => Promise<unknown>) | null;
  /** #398: the workspace handed to an active member in one act; both members as they are after it. Absent on a copy entered by name. */
  onHandover?: ((person: string, by: { by: string | null }) => Promise<WorkspaceMember[]>) | null;
  /** #398: the owner changed and this viewer, one of the two, has not closed the strip that says so. */
  ownerNews?: { from: string; to: string } | null;
  /** #447: what the viewer saw of each payment the last time. */
  paySeen?: { [payment: string]: PointsSeen };
  onPaySeen?: (payment: string, seen: PointsSeen) => void;
  onOwnerSeen?: () => void;
  /** #398: the viewer leaves the workspace; the host then takes them to their other workspaces. */
  onLeave?: (() => Promise<unknown>) | null;
  /** #399: where the viewer is signed in; given to nobody else. */
  sessions?: SignInPlace[] | null;
  onSessionEnd?: ((id: string) => Promise<unknown>) | null;
  onWorkspaceDelete?: ((workspace: { id: string | null; name: string }) => Promise<WorkspaceDeleteResult>) | null;
  /** A task space made or changed in its window; resolves with the saved space (its id and log). */
  onSpaceSave?: (space: TaskSpace, change: { action: 'space.add' | 'space.edit'; by?: string | null; comment: string; summary: string }) => Promise<TaskSpace>;
  /** Recording procurements; resolves with the saved one (its id and log). */
  onCostSave?: (cost: GanttCost, change: CostChange) => Promise<GanttCost>;
  /** Recording people's pay («Finance»; without it the pay window only reads); resolves with the saved rate (its id and log; for rate.delete the host removes it). */
  onRateSave?: (rate: GanttRate, change: RateChange) => Promise<GanttRate>;
  /** Setting a project's budget; resolves with the saved budget and its log. */
  onBudgetSave?: (budget: GanttBudget, change: BudgetChange) => Promise<GanttBudget>;
  /** Fixing an approved baseline; resolves with the saved one (its id, `at` as the host stamped it, `by`). */
  onBaselineSave?: (baseline: GanttBaseline, change: BaselineChange) => Promise<GanttBaseline>;
  /** The NBU official rate of that day, crossed to USD per 1 unit; `null` when the NBU has none. */
  getRate?: (date: IsoDate, currency: string) => Promise<number | null>;
  /** Who is entering, when the host knows (a person id); else asked once and kept in this browser. */
  author?: string | null;
  /** #378: `false` - no tracker is connected: an empty plan says so and leads to the task sources. */ trackerConnected?: boolean;
  /** Read Jira and payments again; pending = Refresh spins, resolve = the new plan drawn (route, panel, filters, zoom kept), reject = older plan kept and the strip says the refresh failed; `{notConnected: true}` (or a rejection with it) = no tracker connected, a calm line with «Connect a tracker». */ onRefresh?: () => Promise<GanttLoadResult | GanttNotConnected>; /** The error state's retry, same contract: loading, then ready or error. */ onRetry?: () => Promise<GanttLoadResult>; /** The view it opens on when `useHash` is false (the product page's live window); `portfolio` by default. */ startView?: View; /** A new object is drawn at once with its own asOf / paymentsAsOf. */ data?: GanttDataShape; dataState?: 'ready' | 'loading' | 'empty' | 'error'; strip?: '' | 'refreshFailed' | 'offline'; refreshFails?: boolean; /** When the export script last pulled Jira (`2026-12-01T16:05`); Refresh shows it. */ mirrorAsOf?: string | null; /** The same for the payments file. */ paymentsAsOf?: string | null; settings?: Partial<GanttSettingsShape>; /** Hears every settings change; may return the save's promise: a rejection whose `conflict` is true (someone saved first, HTTP 409) shows «Reload» (`onReload`), any other «Try again». */ onSettings?: (s: GanttSettingsShape & { dark: boolean }) => void | Promise<unknown>; useHash?: boolean }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  MineCount(p: { open: number; shown: number; left: { why: string; n: number }[]; rest: boolean; onRest: (on: boolean) => void; onAll?: (() => void) | null }): ReactElement;
  TasksView(p: { data: GanttDataShape; filters: Filters; /** The board's own bar: search (`filters.text`) and the people as avatars (`filters.person`). */ onFilters?: ((f: Filters) => void) | null; lanes: 'project' | 'person' | 'priority' | 'component' | 'due'; /** #443: every filter off; the backlog shown. */ onClear?: () => void; onBacklog?: () => void; /** The folded columns (Settings boardCols) and their change. */ shutCols?: string[]; onShutCols?: (cols: string[]) => void; /** The column open on a phone, which shows one at a time (#421); null: the first that holds a card. */ column?: string | null; onColumn?: (column: string) => void; selectedKey?: string | null; onOpen: (id: string) => void; onMove?: ((id: string, to: TaskPlace) => Promise<GanttTask | null> | void) | null; /** Two-way Jira (Settings jiraSync `both`): a Jira card carried to another column. */ onJiraMove?: ((key: string, to: { column: GanttTask['status'] }) => Promise<unknown>) | null; /** Where Jira lets an item move now, with the fields a move asks for. */ jiraMoves?: ((key: string) => Promise<JiraMove[]>) | null; onJiraPick?: ((key: string) => void) | null; /** A card of a task kept in Vikha carried to another column: its status saved here. */ onItemMove?: ((key: string, to: { column: GanttTask['status'] }) => Promise<unknown>) | null; /** The viewer's own order of Jira cards (Settings jiraRank) and its change: a cell's Jira keys in their new order. */ jiraOrder?: Record<string, number>; onJiraOrder?: (keys: string[]) => void; /** The folded lanes' keys, kept by the host (the viewer's settings). */ folded?: string[]; onFolded?: (keys: string[]) => void; /** A card renamed or flagged from its menu. */ onPatch?: ((id: string, patch: Partial<Pick<GanttTask, 'title' | 'priority'>>) => void) | null; /** The quick add at a cell's foot. */ onQuickAdd?: ((f: { title: string; status: GanttTask['status']; project?: string | null; owner?: string | null; due?: IsoDate | null; priority?: GanttTask['priority'] }) => void) | null; /** A short note that something went (copied), or failed. */ onNote?: (text: string, kind?: ToastKind) => void; /** Every card's sub-tasks open by default (the viewer's setting), and its change. */ subsAll?: boolean; onSubsAll?: (open: boolean) => void; /** «Backlog» shown as a column (the host's top bar switches it). */ backlogOpen?: boolean; onAdd?: (() => void) | null; empty?: ReactNode; /** Which board: null the project tasks', else a space's. */ space?: string | null; /** «My tasks»: the person whose private and assigned tasks are shown. */ mine?: string | null; /** The viewer's follow-ups on project cards (GanttTasks.followUps). */ follows?: Record<string, { task: GanttTask; space: TaskSpace }[]> | null; /** A space card's «Hand to the project»; a rejection shows on the card. */ onHandoff?: ((id: string) => Promise<unknown>) | null; /** Each card's agent state: the «Code» settings and what a refused hand-off lacked, by key. */ agents?: { code: Partial<AgentCode> | null; missed?: Record<string, string[]> } | null }): ReactElement | null;
  TaskCard(p: { data: GanttDataShape; card: TaskCardData; showProject?: boolean; showOwner?: boolean; onOpen: (id: string) => void; onGrab?: (e: PointerEvent, card: TaskCardData) => void; onStep?: ((card: TaskCardData, how: 'left' | 'right' | 'up' | 'down' | 'top' | 'bottom' | string) => void) | null; /** No column moves (a Jira card while Jira is read-only): only up and down. */ fixed?: boolean; onPatch?: ((card: TaskCardData, patch: Partial<Pick<GanttTask, 'title' | 'priority'>>) => void) | null; onCopy?: ((text: string, what: string) => void) | null; subsOpen?: boolean; onSubs?: (id: string) => void; /** Its place among the own cards of its cell. */ place?: { n: number; total: number } | null; /** Its last move (or hand-over) did not save. */ failed?: { why: string; handoff?: boolean } | null; onRetry?: (card: TaskCardData) => void; refused?: boolean; selected?: boolean; ghost?: boolean; /** The viewer's follow-ups on this project card. */ follows?: { task: GanttTask; space: TaskSpace }[] | null; onHandoff?: ((card: TaskCardData) => void) | null; agents?: { code: Partial<AgentCode> | null; missed?: Record<string, string[]> } | null }): ReactElement;
  MeetingsView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; line?: number | null; viewer: string | null; onOpen: (id: string) => void; onTask: (id: string) => void; onAdd?: (() => void) | null; onAccept?: ((meetingId: string, proposalId: string, where: 'mine' | 'project') => Promise<unknown>) | null; onReject?: ((meetingId: string, proposalId: string, back: boolean) => Promise<unknown>) | null; onPropose?: ((meetingId: string) => Promise<unknown>) | null; onAiSetup?: (() => void) | null; aiProvider?: string | null; onWiden?: ((meetingId: string, open: 'participants' | 'workspace') => void) | null; /** G-7: a copied meeting's proposed projects confirmed or changed. */ onProject?: ((meetingId: string, projects: string[]) => Promise<unknown>) | null; empty?: ReactNode; /** The panes' widths (Settings panes) and their change. */ panes?: { meetList?: number; meetProps?: number }; onPanes?: (p: { meetList?: number; meetProps?: number }) => void }): ReactElement | null;
  ProposalCard(p: { data: GanttDataShape; meeting: GanttMeeting; p: MeetingProposal; like: GanttTask | null; mine: TaskSpace | null; onLine: (i: number) => void; onAccept?: ((where: 'mine' | 'project') => Promise<unknown>) | null; onReject?: ((back: boolean) => Promise<unknown>) | null; onTask: (id: string) => void }): ReactElement;
  ganttIsDocument(route: GanttRoute): boolean;
  LandingPage(p: LandingPageProps): ReactElement;
  PhoneView(p: { data: GanttDataShape; viewer: string; space: string | null; onOpen: (id: string) => void; onAdd?: (() => void) | null }): ReactElement;
  taskOwner(data: GanttDataShape, L: unknown, id: string | null): { id: string; name: string; short: string } | null;
  ChartsView(p: { data: GanttDataShape; filters: Filters }): ReactElement;
  ChartCard(p: { title: string; note?: string; figures: { key: string; label: string; value: string; tone?: 'bad' | null }[]; chart: (height: string) => ReactNode; empty?: string | null }): ReactElement;
  PortfolioView(p: PortfolioViewProps): ReactElement | null;
  ProjectView(p: ProjectViewProps): ReactElement | null;
  CostsView(p: CostsViewProps): ReactElement | null;
  RisksView(p: { data: GanttDataShape; /** The side shown: threats or opportunities. */ side?: 'threat' | 'opportunity'; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  IssuesView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  CommsView(p: { data: GanttDataShape; viewer?: string | null; show?: 'agenda' | 'plan'; filters: Filters; selectedKey?: string | null; onOpen: (row: { kind: string; ref: string }) => void; onSent?: ((planId: string, day: IsoDate) => void) | null; empty?: ReactElement | null }): ReactElement | null;
  StaffingView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  SourcingView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  ScopeView(p: { data: GanttDataShape; show?: 'wbs' | 'baseline'; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  ReportsView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  ChangeRequestsView(p: { /** A contract line's history (LineDialog). */ onLine?: ((id: string) => void) | null; rules?: ChainRules | null; data: GanttDataShape; filters: Filters; /** The period of the figures and the decided ones; everything waiting stays. */ period?: FinancePeriod; /** A client looks: no hours spent, no word of an estimate not offered. */ client?: boolean; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  RequirementsView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  QualityView(p: { data: GanttDataShape; /** `audits` (default) or `report`. */ show?: 'audits' | 'report'; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  /** #286, #287: how work flows (ready to merged, who wrote it, came back) and each milestone's likely range. */ FlowView(p: { data: GanttDataShape; period: 'month' | 'quarter' | 'year' | 'all'; filters: Filters; onOpen?: ((key: string) => void) | null; empty?: ReactElement | null }): ReactElement | null;
  /** #293: the agents' spending by task, person or project over a period; spent and estimate apart. */ SpendView(p: { data: GanttDataShape; by: 'task' | 'person' | 'project'; period: 'month' | 'quarter' | 'year' | 'all'; filters: Filters; onOpen?: ((key: string) => void) | null; /** The workspace's «Limits and caps» (absent - no «Change»). */ onLimits?: (() => void) | null; empty?: ReactElement | null }): ReactElement | null;
  spendTokens(L: unknown, t: GanttSpendSum): string;
  tokenCount(L: unknown, n: number): string;
  spendGroups(list: GanttRunUsage[], by: 'task' | 'person' | 'project', S: unknown): GanttSpendGroup[];
  /** «Waiting for review»: open pull requests linked to tasks, oldest first. */ ReviewView(p: { data: GanttDataShape; filters: Filters; onOpen?: ((key: string) => void) | null; /** GitHub is not connected: opens the workspace's sources. */ onConnect?: (() => void) | null; empty?: ReactElement | null }): ReactElement | null;
  TeamView(p: { data: GanttDataShape; show?: 'raci' | 'charter' | 'agents' | 'assess' | 'needs' | 'runs'; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null; /** Team → Runs: stop and «Runs at once» (absent - read only). */ runs?: RunsEdit | null }): ReactElement | null;
  CharterView(p: { data: GanttDataShape; /** `projects` (default), `phases` or `lessons`. */ show?: 'projects' | 'phases' | 'lessons'; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  OtherCostsView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  PayView(p: { data: GanttDataShape; /** «2026-11»; by default the earliest ended month with pay owed, else the last ended one. */ month?: string | null; filters: Filters; selectedKey?: string | null; onOpen: (person: string) => void; empty?: ReactElement | null }): ReactElement | null;
  payRate(L: unknown, r: { basis: 'hour' | 'month'; amount: number; currency: string }): string;
  FeesView(p: { data: GanttDataShape; /** month, quarter, year, all. */ period?: string; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  AcceptanceView(p: { data: GanttDataShape; /** `open` - what needs a step; `all` - every milestone. */ show?: 'open' | 'all'; filters: Filters; selectedKey?: string | null; onOpen: (key: string) => void; empty?: ReactElement | null }): ReactElement | null;
  ClientsView(p: { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  FinanceView(p: FinanceViewProps): ReactElement;
  PeopleView(p: PeopleViewProps): ReactElement | null;
  PaymentsView(p: PaymentsViewProps): ReactElement | null;
  ChangesView(p: ChangesViewProps): ReactElement | null;
  GanttApp(p: GanttAppProps): ReactElement;
  GanttView: { /** What a list filter keeps: null for all, else the values. */ chosen<T extends string>(list?: T[] | T | 'all' | null): T[] | null; context(data: GanttDataShape, o: { filters: Filters; compare?: IsoDate | null; warnings?: GanttWarning[]; L?: GanttLang }): unknown; visibleWarnings(data: GanttDataShape, w: GanttWarning[], f: Filters): GanttWarning[]; linksFor(data: GanttDataShape, keys: string[], critical: Set<string>): GanttGridProps['links']; payMarker(data: GanttDataShape, p: GanttPayment, L: GanttLang, o?: { amount?: boolean; tail?: boolean }): NonNullable<GanttRow['pays']>[number]; /** The plan without the projects the settings hide; `full` keeps the whole plan. */ /** The plan with Settings' priorities and hours a month applied. */ withSettings(data: GanttDataShape, s: GanttSettingsShape): GanttDataShape; visiblePlan(data: GanttDataShape, s: GanttSettingsShape): GanttDataShape & { full: GanttDataShape; hiddenCount: number; hiddenIds: string[]; switchedOff: number }; /** Drops problems about hidden projects. */ onlyVisible(plan: GanttDataShape & { hiddenIds?: string[] }, w: GanttWarning[]): GanttWarning[]; /** Projects in priority order: ranked (1…100) highest first, then those with 0 (no priority yet), each group by name. */ byPriority<T extends { name: string; priority: number }>(list: T[], prioOf?: (p: T) => number): T[] };
  KnowledgeView(p: { data: GanttDataShape; filters: Filters; show: 'open' | 'all' | 'diffs' | 'sources'; rules?: TrustRules; selectedKey?: string | null; onOpen: (id: string) => void; empty?: ReactElement | null }): ReactElement | null;
  parseGanttRoute(hash: string): GanttRoute;
  ganttRouteHash(r: GanttRoute): string;
}

// src/types/settings.d.ts - the settings and the door: signing in, setting up, connections, the workspace's and one's own settings.

export interface JiraSetsDialogProps { data: GanttDataShape; project: string; kind?: JiraSetKind | null; id?: string | null; onPick: (kind: JiraSetKind | null, id?: string) => void; onOpen: (key: string) => void; onClose: () => void }
export interface HelpMenuProps { /** The side menu is a rail: the icon alone. */ folded?: boolean; /** Reports off: only Documentation. */ off?: boolean; docs?: string | null; onPick: (kind: 'problem' | 'idea' | 'security' | 'about') => void; defaultOpen?: boolean }
/** #397: «About Vikha», for everyone; `help.kind` - a form shown as a state of the window. */
export interface AboutDialogProps { version?: (VikhaVersion & VikhaUpdateInfo) | null; ready?: VersionPartProps['ready']; support?: VikhaSupport | null; help?: { feedback: FeedbackHost & { where?: WorkspaceProblems }; env?: FeedbackFormProps['env']; kind: 'problem' | 'idea' | 'security' | null; onKind: (kind: 'problem' | 'idea' | 'security' | null) => void } | null; onClose: () => void }
/** #397: «Version» in the workspace's settings; without `onSettings` - a person who only reads - the version alone. */
export interface VersionPartProps { version: VikhaVersion & VikhaUpdateInfo; /** #223: a newer version the server already runs; `stuck` (#218) - a reload already asked for still opened `current`. */ ready?: { version: string; current: string; stuck?: boolean; onReload: () => void } | null; onUpdate?: (() => void) | null; /** #230: rejects with the reason. */ onUpdateCheck?: (() => Promise<unknown>) | null; /** #374: rejects with the reason. */ onUpdateChannel?: ((channel: 'stable' | 'edge') => Promise<unknown>) | null; settings?: GanttSettingsShape; onSettings?: ((s: GanttSettingsShape) => void) | null }
export interface FeedbackFormProps { kind: 'problem' | 'idea' | 'security'; feedback: FeedbackHost & { where?: WorkspaceProblems }; /** The page's own version and clock. */ env?: { version?: string; build?: string; now?: string }; /** The error it was opened from. */ code?: string | null; onKind: (kind: 'problem' | 'idea' | 'security') => void; /** Its own window. */ onClose?: (() => void) | null; /** Inside Settings: «About Vikha». */ onBack?: (() => void) | null }
/** #388: the start page's list; an empty list says the account has no workspace. */
export interface WorkspaceChoiceProps { workspaces: Workspace[]; invitations?: WorkspaceInvitation[]; /** The workspaces this person may join without an invitation. */ open?: OpenWorkspace[]; onJoin?: (id: string) => unknown; /** Who signed in. */ account?: { name?: string | null; email?: string | null } | null; /** A promise keeps the row busy; its rejection is said above the list. */ onPick: (id: string) => Promise<unknown> | void; onAccept?: (id: string) => Promise<unknown> | void; onNew?: (() => void) | null; /** «Use another account». */ onOther?: (() => void) | null }
/** #274: «Which of these is you?» - the viewer picks themselves among the tracker's people; a match, not a sign-in. */
export interface TrackerMatchProps { /** The tracker's name, as the workspace calls it: «Jira». */ tracker: string; people: TrackerPerson[]; /** The id already matched. */ current?: string | null; /** A promise; `null` undoes the match; a rejection is the server's refusal. */ onMatch: (id: string | null) => Promise<unknown>; /** «Skip for now»; absent - no such button. */ onSkip?: (() => void) | null; /** Inside a window: no title of its own. */ bare?: boolean }
export interface SignInProps { /** The workspaces this person may join without an invitation. */ open?: OpenWorkspace[]; onJoin?: (id: string) => unknown; /** #263: Google answered, but the account is not in this workspace's team (a copy on the internet). */ refused?: { email: string; name?: string | null; picture?: string | null; /** The workspace's name. */ workspace?: string | null; /** The server's own sentence, shown under the lead. */ why?: string | null } | null; /** #274: after entering on a copy with a connected tracker - «Which of these is you?». */ match?: { tracker: string; people: TrackerPerson[]; current?: string | null; onMatch: (id: string | null) => Promise<unknown>; onSkip?: (() => void) | null } | null; /** #238: the ways this copy offers, drawn in the order name, google; a way the page does not know is left out. */ ways?: SignInWay[] | null; /** #266: the copy has no workspace yet - whoever signs in first owns it and starts on the demo. */ emptyCopy?: boolean; invite?: { workspace: WorkspaceCompany; role: AccessRole; by: string; /** The address the invitation went to: the Google account to choose. */ email?: string } | null; /** The same as a lone `google` way. */ onGoogle?: (() => Promise<unknown> | void) | null; /** Why the last sign-in failed: the server's sentence, shown as it came (`AccessDenied` in the page's words). */ error?: 'AccessDenied' | string | null; /** Who runs Vikha and its documents, on Vikha's own domain; privacy and terms are required (GDPR Art. 13, Google OAuth verification). */ legal?: { operator?: string; privacyUrl: string; termsUrl: string; cookiesUrl?: string; imprintUrl?: string; supportEmail?: string } | null; /** The page's language, before anyone is known. */ lang?: Lang; onLang?: ((lang: Lang) => void) | null; /** Signed in: the list to open one from (WorkspaceChoice). */ workspaces?: Workspace[] | null; invitations?: WorkspaceInvitation[]; account?: WorkspaceChoiceProps['account']; onPick?: WorkspaceChoiceProps['onPick']; onAccept?: WorkspaceChoiceProps['onAccept']; onNew?: (() => void) | null; onOther?: (() => void) | null }
export interface TermsPageProps { documents: TermsDocument[]; /** Ask about news by e-mail. */ news?: boolean; /** Keeps who agreed, when and to which versions; `news` only when it was asked, no answer is false. */ onAgree: (given: { documents: { id: TermsDocument['id']; version: IsoDate }[]; news?: boolean }) => Promise<unknown>; onOther?: () => void }
export interface JoinPageProps { workspace: { name: string }; /** From their sign-in. */ person: { name: string; picture?: string | null } | null; /** Opens the workspace; a rejection keeps what was typed. */ onJoin: (face: PersonFace) => Promise<unknown> }
export interface ProfileRowsProps { person: { name: string; short: string; picture?: string | null }; email: string | null; onSave: (patch: PersonFacePatch) => Promise<unknown> }
/** WorkspaceSteps' props (#386). */
export interface WorkspaceStepsProps { /** All by default; a copy entered by name leaves out `you`. */ steps?: WorkspaceStep[]; /** What an address ends with, `.vikha.local`. */ ending: string; person?: { name: string; picture?: string | null } | null; /** `ok: false`: taken or kept for Vikha; a rejection lets the person go on. */ onCheckAddress?: (address: string) => Promise<{ ok: boolean }>; /** Makes the workspace and opens it; rejects with an Error, `field: 'address'` when the address was taken meanwhile. */ onFinish: (made: NewWorkspace) => Promise<unknown>; /** #390: the last step, once the workspace is made; none - a copy entered by name. */ team?: WorkspaceTeamHost | null; /** The workspace is made and the page was loaded again: opens on the team's step. */ created?: { name: string; address: string } | null; /** With `team`: opens the workspace. */ onOpen?: () => void; /** Absent on a new copy. */ onCancel?: () => void }
/** The frame of a settings page (#433, #409): the way back, whose settings these are, the sections, the open one. */
export interface SettingsFrameProps extends SettingsMenuProps { label: string; mark?: ReactNode; name: string; note: string; onBack: () => void; backTo?: string | null; /** #421: a section was chosen; without it a narrow window shows the list of them. */ picked?: boolean; onList?: (() => void) | null; /** The open page has its own way back. */ deeper?: boolean; sections: { id: string; icon: string; label: string; lacks?: boolean }[]; current: string; onPick: (id: string) => void; title: string; children: ReactNode }
export interface OwnSettingsPageProps extends SettingsMenuProps { /** #433: the view the way back leads to, by name. */ backTo?: string | null; /** #394: the hosted Vikha only. */ leave?: LeaveRowsProps | null; signIns?: { list: SignInPlace[]; onEnd: (id: string) => Promise<unknown>; onEndOthers: () => Promise<unknown> } | null; news?: NewsChoice | null; /** #393: the viewer's own name and photo are changed here. */ onProfile?: ((patch: PersonFacePatch) => Promise<unknown>) | null; /** #265: who is signed in - «You» shows their photo, name and e-mail. */ account?: SignedInAccount | null; /** #175: the viewer's own Slack sign-ins. */ slackMe?: { value: SlackMe | null; onSignIn: (id: string) => Promise<{ name: string }>; onSave: (next: SlackMe) => Promise<unknown>; sub?: { mail: boolean } | null } | null; /** #167: Vikha in the viewer's own Claude or ChatGPT. */ mcp?: { value: McpState | null; onSave: (next: McpState) => Promise<unknown>; allowed?: boolean } | null; /** #165: the viewer's own mailboxes. */ mail?: { value: MailBoxes | null; onConnect: () => Promise<{ address: string; at?: string }>; onSave: (next: MailBoxes) => Promise<unknown>; sub?: { mail: boolean } | null } | null; /** G-7: the viewer's own Fireflies; absent - no «Connections». */ fireflies?: { value: FirefliesState | null; onConnect: () => Promise<{ email: string; recent?: FirefliesState['recent'] }>; onSave: (next: FirefliesState) => Promise<unknown>; allowed?: boolean } | null; settings: GanttSettingsShape; onSettings: (s: GanttSettingsShape) => void; onClose: () => void; tab: SettingsTab; onTab: (t: SettingsTab) => void; /** «You»: who enters changes here; without `onAuthor` the host knows. */ who?: EditWriter | null; /** The zone used when the viewer chose none (their card's, else the workspace's): «Time zone» is offered. */ tzAuto?: string | null; /** #397: that zone is their card's, not the workspace's. */ tzCard?: boolean }
export interface ProjectsSetupDialogProps { settings: GanttSettingsShape; onSettings: (s: GanttSettingsShape) => void; onClose: () => void; /** The plan as loaded, with every project. */ data: GanttDataShape }
export interface PeopleSetupDialogProps extends ProjectsSetupDialogProps { /** Rates saved from the rows (usePayDraft); absent - the pay is only read. */ edit?: RateWriter | null }
export interface ToggleListProps { rows: { id: string; name: string }[]; off: Set<string>; onOff: (ids: string[]) => void; cols: { key: string; label: string; /** What the column means: an InfoTip in its head. */ tip?: string; field: (row: any, errId?: string) => ReactNode }[]; sort: unknown; errOf: (row: any) => string | null; /** A quiet line under the name. */ noteOf?: (row: any) => string | null; /** Shown under the row (an inline expansion). */ detail?: (row: any) => ReactNode | null; /** Scrolls sideways when the columns do not fit. */ wide?: boolean; findLabel: string; nameLabel: string; nameTip?: string; noMatch: string }
/** ClientConsent's props: Vikha's own sign-in window for an outside AI client (#167). */
export interface ClientConsentProps { client: { kind: McpClient['client'] | 'other'; name: string } | null; person?: { name: string; email: string | null } | null; workspaces: { id: string; name: string }[]; workspace?: string | null; /** The client's rights the last time; `read` by default. */ rights?: McpClient['rights']; /** The host finishes the OAuth flow and sends the person back to the client. */ onAllow: (choice: { workspace: string | null; rights: McpClient['rights'] }) => Promise<unknown>; /** The host answers the client `access_denied`. */ onCancel?: (() => void) | null; /** The host's answer: the workspace turned outside clients off, or the flow failed. */ state?: 'off' | 'failed' | null; why?: string | null }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  HelpMenu(p: HelpMenuProps): ReactElement;
  AboutDialog(p: AboutDialogProps): ReactElement;
  VersionPart(p: VersionPartProps): ReactElement;
  RulesPart(p: { settings: GanttSettingsShape; onSettings: (s: GanttSettingsShape) => void }): ReactElement;
  ProblemsRows(p: { ws: WorkspaceSetup; putIn: (key: string, patch: Record<string, unknown>) => void; lock?: boolean; error?: string | null; onLeave?: () => void }): ReactElement;
  FeedbackForm(p: FeedbackFormProps): ReactElement;
  feedbackDetails(env: FeedbackFormProps['env'] & { code?: string | null }, nav: { userAgent?: string; width?: number; height?: number; hash?: string }): FeedbackDetail[];
  feedbackRoute(hash: string): string;
  feedbackIssueUrl(repo: string, f: { what?: string; should?: string; steps?: string }, details: FeedbackDetail[], cutNote: string): { url: string; cut: boolean };
  feedbackMailUrl(email: string, title: string, text: string, pasteNote: string): { url: string; cut: boolean };
  feedbackIdeaUrl(repo: string, idea: { title?: string; text?: string }): string;
  /** A workspace made step by step (#386). */ WorkspaceSteps(p: WorkspaceStepsProps): ReactElement;
  WORKSPACE_STEPS: WorkspaceStep[];
  /** The first visit after an invitation: one's name and photo (#393). */ JoinPage(p: JoinPageProps): ReactElement;
  ProfileRows(p: ProfileRowsProps): ReactElement;
  /** The hosted Vikha's documents before the first workspace, and once they change (#394). */ TermsPage(p: TermsPageProps): ReactElement;
  NewsRow(p: NewsChoice & { email: string }): ReactElement;
  /** An invitation's link opened by somebody signed in (#461); `problem` - the host's fixed kind of a refusal, `message` its sentence for a kind with no text. */ InvitePage(p: { invite?: { workspace: { name: string; logo?: string | null }; role: AccessRole; by: string } | null; account: { name?: string | null; email?: string | null } | null; problem?: 'used' | 'withdrawn' | 'expired' | 'unknown' | 'otherAddress' | 'unproven' | (string & {}) | null; message?: string | null; home?: { name: string } | null; onJoin: () => Promise<unknown>; onOther: () => void; onHome: () => void }): ReactElement;
  /** The page at an address with no workspace (#385). */ NoWorkspacePage(p: { /** The address opened, `acme.vikha.local`. */ address: string; onHome: () => void }): ReactElement;
  JiraSetsDialog(p: JiraSetsDialogProps): ReactElement;
  AI_PROVIDERS: 'anthropic'[];
  AI_MODELS: AiModel[];
  AI_EFFORTS: AiEffort[];
  AI_SESSIONS: ('team' | 'own')[];
  AI_EFFORT_NOTE: Partial<Record<AiEffort, string>>;
  AI_DEFAULT: { model: AiModel; effort: AiEffort };
  AiRows(p: { ws: WorkspaceSetup; put: (patch: Partial<WorkspaceSetup>) => void; lock?: boolean; onConnectAi?: ((key: string) => Promise<{ key: string; org: string }>) | null; /** D: the host connects the workspace's Slack. */ onSlack?: (() => Promise<{ team: string; channels: string[] }>) | null; /** #165: the host connects a project's shared mailbox in Google's window. */ onMailbox?: ((address: string) => Promise<{ address: string }>) | null; /** The agents' runs this month. */ usage?: AgentUsage | null; /** #296: the AI clients allowed in. */ grants?: ClientGrantsHost | null; /** The plan: people for the grants, `code.repos` for «Code». */ data?: GanttDataShape | null }): ReactElement;
  /** The address a window opens at; with it a Dialog offers «Open in a new tab» (F). */ FieldRows(p: { id: string; fields: JiraField[] }): ReactElement;
  FieldControl(p: { a: { id?: string; invalid?: boolean }; f: JiraField; value: unknown; onChange: (v: any) => void; onLeave: () => void; today: string; lock?: boolean }): ReactElement;
  /** #410: what Vikha read from Jira. */ JiraMoveDialog(p: { data: GanttDataShape; itemKey: string; host: JiraMoveHost; column?: string | null; onClose: () => void; onCancel?: () => void; onMoved?: () => void }): ReactElement;
  JiraValues(p: { item: GanttItem; host: JiraFieldsHost; onEdit: () => void }): ReactElement;
  JiraValuesDialog(p: { data: GanttDataShape; itemKey: string; host: JiraFieldsHost; onClose: () => void; onCancel: () => void; onSaved: () => void }): ReactElement;
  JiraRead(p: { ws: WorkspaceSetup; meta: TrackerMeta | null; reading: JiraReading; onAgain?: (() => void) | null }): ReactElement;
  SetupSection(p: { ownApps?: OwnApps | null; /** #410: the state of reading Jira, reading it again, who the viewer is in Jira and changing that. */ reading?: JiraReading; onAgain?: (() => void) | null; me?: { name: string | null; byKey?: boolean } | null; onMe?: (() => void) | null; part: 'workspace' | 'source' | 'jira' | 'read' | 'fields' | 'statuses' | 'matched' | 'types' | 'team' | 'extras' | 'ai' | 'automations' | 'data'; ws: WorkspaceSetup; onChange: (ws: WorkspaceSetup) => void; meta?: TrackerMeta; test?: { state: 'idle' | 'testing' | 'ok' | 'fail'; who?: string; why?: string }; onTest?: () => void; lock?: boolean; errors?: Record<string, string | null>; onLeave?: (field: string) => void; inSettings?: boolean; backup?: { at: string | null; today: IsoDate; onSave: () => Promise<BackupResult> } | null; onConnectAi?: ((key: string) => Promise<{ key: string; org: string }>) | null; /** D: the host connects the workspace's Slack. */ onSlack?: (() => Promise<{ team: string; channels: string[] }>) | null; /** #165: the host connects a project's shared mailbox in Google's window. */ onMailbox?: ((address: string) => Promise<{ address: string }>) | null; usage?: AgentUsage | null; /** #296: the AI clients allowed in. */ grants?: ClientGrantsHost | null }): ReactElement;
  BackupRows(p: { backup: { at: string | null; today: IsoDate; onSave: () => Promise<BackupResult> }; ws?: WorkspaceSetup; put?: (patch: Partial<WorkspaceSetup>) => void; lock?: boolean }): ReactElement;
  SetupWizard(p: { initial?: WorkspaceSetup; onTestJira?: TestJira; onJiraMeta?: JiraMetaFn; onFinish: (ws: WorkspaceSetup) => Promise<unknown>; onDemo?: () => void; onCancel?: () => void }): ReactElement;
  FirstLoad(p: { name: string; done: number; total: number | null; failed?: string | null; onRetry?: () => void; onDemo?: () => void }): ReactElement;
  /** #409: the workspace's settings, a page of six sections. */ WorkspaceSettingsPage(p: { /** #398: the owner's: the active members to choose from, and the act. */ work?: Pick<WorkRowsProps, 'data' | 'edit'> | null; handover?: { members: { value: string; label: string }[]; onHandover: (person: string) => Promise<unknown> } | null; setup: WorkspaceSetup; onClose: () => void; /** The view «Back» leads to, in words. */ backTo?: string | null; /** The side menu folded to its icons, and its width: the app menu's own two settings. */ rail?: boolean; onRail?: (rail: boolean) => void; width?: number | null; onWidth?: (px: number | null) => void; ownApps?: OwnApps | null; onTestJira?: TestJira; onJiraMeta?: JiraMetaFn; meta?: TrackerMeta | null; /** The section, one of its parts or a service that is open (the route's `setup=workspace:<part>`). */ part?: string; onPart?: (part: string) => void; edit?: { people: GanttPerson[]; author: string | null; onAuthor?: ((id: string | null) => void) | null; onSave: (ws: WorkspaceSetup, change: { action: 'workspace.edit'; comment: string; summary: string }) => Promise<WorkspaceSetup> } | null; /** The owner's «Data and backups»; with `onExport` - «Export everything». */ backup?: { at: string | null; today: IsoDate; onSave: () => Promise<BackupResult>; onExport?: ((format: 'csv' | 'json') => Promise<{ file: string }>) | null } | null; /** «Sources»: the plan's projects and moving their Jira tasks into Vikha. */ projects?: { id: string; name: string }[]; onMove?: ((projectIds: string[], tracker: 'vikha' | 'mirror') => Promise<{ count: number }>) | null; /** The plan: each project's tracker and what moving it takes (J5). */ moveData?: GanttDataShape | null; /** «Team and access». */ access?: { data: GanttDataShape; viewer: string | null; edit?: TeamEdit | null } | null; /** G-17: «Teams». */ teams?: { data: GanttDataShape; edit?: TeamsEdit | null } | null; /** G-18: «Company sign-in». */ sso?: SsoHost | null; /** «AI and agents»: the host's sign-in to the workspace's Claude subscription. */ onConnectAi?: ((key: string) => Promise<{ key: string; org: string }>) | null; /** D: the host connects the workspace's Slack. */ onSlack?: (() => Promise<{ team: string; channels: string[] }>) | null; /** #460: GitHub's own page; answers all that is open now. */ onGithub?: (() => Promise<{ accounts: GithubAccount[]; repos: string[] }>) | null; onProject?: ((id: string) => void) | null; /** #165: the host connects a project's shared mailbox in Google's window. */ onMailbox?: ((address: string) => Promise<{ address: string }>) | null; /** The agents' runs this month. */ usage?: AgentUsage | null; /** #266: the workspace, for its delete. */ workspace?: { id: string | null; name: string } | null; /** #266: the owner's «Delete the workspace», last in «Data and backups». */ onDelete?: ((workspace: { id: string | null; name: string }) => Promise<WorkspaceDeleteResult>) | null; /** #296: the AI clients allowed in, with who allowed each. */ grants?: ClientGrantsHost | null; /** #276: «Limits and caps», after «AI and agents» (AgentLimits). */ limits?: { data: GanttDataShape; edit?: AgentLimitsEdit | null } | null; /** #397: «Rules», only for who may change the workspace's settings. */ rules?: { settings: GanttSettingsShape; onSettings: (s: GanttSettingsShape) => void } | null; /** #397: «Version». */ version?: VersionPartProps | null; /** #397: whose settings these are, over the parts. */ company?: WorkspaceCompany | null; /** #387: the saved address and its check. */ address?: { value: string; ending: string; /** Whether the viewer is the owner: nobody else changes it. */ owner?: boolean; onCheck?: (address: string) => Promise<{ ok: boolean }> } | null; onExampleDelete?: (() => Promise<unknown>) | null }): ReactElement;
  /** #387: the workspace's icon, name and address. */ WorkspaceIdentityRows(p: { name: string; logo: string | null; address?: string; ending: string; was: string; state: 'idle' | 'checking' | 'free' | 'taken' | 'unknown'; onChange: (patch: { name?: string; address?: string; logo?: string | null }) => void; errors?: { name?: string | null; address?: string | null }; onLeave: (key: string) => void; lock?: boolean; /** The viewer is not the owner: the address is read only and says who changes it. */ ownerOnly?: boolean }): ReactElement;
  /** #397: the workspace settings' address without the right to them. */ WorkspaceSetupRefused(p: { onClose: () => void }): ReactElement;
  /** #276, #283: the agents' limits and caps in the workspace's settings. */ AgentLimits(p: { data: GanttDataShape; edit?: AgentLimitsEdit | null }): ReactElement;
  /** #283: a cap near or reached, one line each, the reached first. */ CapNotice(p: { data: GanttDataShape; caps: GanttCapState[]; onLimits?: (() => void) | null }): ReactElement | null;
  capWords(L: unknown, data: GanttDataShape, c: GanttCapState): string;
  limitWord(L: unknown, kind: 'hold' | 'cap' | 'lapse' | 'parallel', v: number | null, cur: string): string;
  TeamAccess(p: { data: GanttDataShape; viewer: string | null; edit?: TeamEdit | null }): ReactElement;
  TeamsRows(p: { data: GanttDataShape; edit?: TeamsEdit | null; onAccess?: (() => void) | null }): ReactElement;
  TEAM_BLANK: Omit<WorkspaceTeam, 'id'> & { id: null };
  SsoRows(p: { ws: WorkspaceSetup; put: (patch: Partial<WorkspaceSetup>) => void; lock?: boolean; sso: SsoHost }): ReactElement;
  SSO_MODES: WorkspaceSso['mode'][];
  AccessCell(p: { level: AccessLevel; label: string }): ReactElement;
  AREA_ICON: Record<AccessArea, string>;
  SignIn(p: SignInProps): ReactElement;
  /** The languages the product page is offered in. */ LANDING_LANGS: ('en' | 'uk')[];
  LandingBar(p: { links?: { id: string; label: string }[]; lang?: string; /** The languages offered (LANDING_LANGS by default). */ langs?: string[]; onLang?: ((lang: string) => void) | null; dark?: boolean; onTheme?: ((dark: boolean) => void) | null; repoUrl?: string | null }): ReactElement;
  LandingHero(p: { eyebrow?: string; title: string; lead?: string; primary?: LandingAct | null; secondary?: LandingAct | null; note?: string; children?: ReactNode }): ReactElement;
  ProductWindow(p: { label: string; address?: string; onOpen?: (() => void) | null; note?: string; children?: ReactNode }): ReactElement;
  FactsRow(p: { facts: { icon: string; title: string; text: string }[] }): ReactElement;
  LandingSection(p: { id: string; title: string; lead?: string; tone?: 'sunk'; children?: ReactNode }): ReactElement;
  FeatureGrid(p: { items: { id: string; icon: string; title: string; text: string; view?: View | null }[]; onShow?: ((view: View) => void) | null }): ReactElement;
  LandingFaq(p: { items: { id: string; q: string; a: string }[]; open?: string[] }): ReactElement;
  InstallSteps(p: { steps: { title: string; text: string; copy?: { text: string; label: string } | null }[]; link?: { label: string; href: string } | null }): ReactElement;
  LandingFoot(p: { note?: string; links?: { label: string; href: string }[]; children?: ReactNode }): ReactElement;
  LinkPreview(p: { picture?: string | null; title: string; line?: string }): ReactElement;
  SIGNIN_WAYS: SignInWay['id'][];
  CardField(p: { label: string; hint?: string | null; error?: string | null; children: (a11y: { id: string; describedBy?: string; invalid: boolean }) => ReactNode }): ReactElement;
  NameEntry(p: { onEnter: (who: { name: string }) => Promise<unknown>; first?: boolean }): ReactElement;
  TrackerMatch(p: TrackerMatchProps): ReactElement;
  WorkspaceDelete(p: { workspace?: { id: string | null; name: string } | null; onDelete: (workspace: { id: string | null; name: string }) => Promise<WorkspaceDeleteResult>; onCancel: () => void; bare?: boolean }): ReactElement;
  WorkspaceDeleteRows(p: { workspace: { id: string | null; name: string }; onDelete: (workspace: { id: string | null; name: string }) => Promise<WorkspaceDeleteResult> }): ReactElement;
  WorkspaceDeletePage(p: { workspace?: { id: string | null; name: string } | null; person?: { name: string; email: string | null } | null; role?: AccessRole | null; onDelete: (workspace: { id: string | null; name: string }) => Promise<WorkspaceDeleteResult>; onCancel?: (() => void) | null }): ReactElement;
  GoogleButton(p: { label?: string; onClick: () => void; busy?: boolean }): ReactElement;
  Connectors(p: { ws: WorkspaceSetup; onChange: (ws: WorkspaceSetup) => void; lock?: boolean; /** #409: the list of services, each a row that opens its page. */ onOpen?: ((id: string) => void) | null; /** One service's card alone, on its page. */ only?: string | null; /** With `only` jira: «Leaving Jira step by step» alone. */ leaving?: boolean; /** What still needs setting up, for the list. */ lack?: { jira?: boolean }; /** #168, #172: a team's own copy's apps. */ ownApps?: OwnApps | null; /** D: the host connects the workspace's Slack. */ onSlack?: (() => Promise<{ team: string; channels: string[] }>) | null; /** #460: GitHub's own page; answers all that is open now. */ onGithub?: (() => Promise<{ accounts: GithubAccount[]; repos: string[] }>) | null; onProject?: ((id: string) => void) | null; /** #165: the host connects a project's shared mailbox in Google's window. */ onMailbox?: ((address: string) => Promise<{ address: string }>) | null; projects?: { id: string; name: string }[]; onMove?: ((projectIds: string[], tracker: 'vikha' | 'mirror') => Promise<{ count: number }>) | null; /** The plan: each project's tracker and what moving it takes (J5). */ moveData?: GanttDataShape | null }): ReactElement;
  ClaudeRows(p: { claude: ClaudeOwn | null; onConnect: () => Promise<{ email: string; plan: string; device?: string }>; onSave: (next: ClaudeOwn) => Promise<unknown>; allowed?: boolean; askMail?: boolean }): ReactElement;
  CLAUDE_PRIVACY_URL: string;
  CONNECTORS: { id: string; icon: string; soon?: boolean }[];
  SlackRows(p: { slack: WorkspaceSlack; put: (patch: Partial<WorkspaceSlack>) => void; lock?: boolean; projects?: { id: string; name: string }[]; /** The workspace's API key is set: Slack may be read. */ keyOk?: boolean; /** Another Slack workspace connected in Slack's window. */ onAnother?: (() => void) | null; busy?: boolean }): ReactElement;
  MailRows(p: { mail: MailBoxes | null; onConnect: () => Promise<{ address: string; at?: string }>; onSave: (next: MailBoxes) => Promise<unknown>; /** The viewer's own Claude subscription: null - none; `mail` - «My mail» on. */ sub?: { mail: boolean } | null }): ReactElement;
  ClientRows(p: { mcp: McpState | null; onSave: (next: McpState) => Promise<unknown>; allowed?: boolean }): ReactElement;
  MCP_CLIENTS: McpClient['client'][];
  MCP_RIGHTS: McpClient['rights'][];
  ClientConsent(p: ClientConsentProps): ReactElement;
  CONSENT_STATES: ('ask' | 'busy' | 'allowed' | 'cancelled' | 'off' | 'failed')[];
  ProjectMailRows(p: { mail: MailBoxes | null | undefined; put: (patch: Partial<MailBoxes>) => void; lock?: boolean; projects?: { id: string; name: string }[]; onConnect: (address: string) => Promise<{ address: string }>; keyOk?: boolean; /** False: the team's Google client is not tested yet. */ ready?: boolean }): ReactElement;
  GoogleClientRows(p: { google: OwnGoogleClient | null | undefined; put: (patch: Partial<OwnGoogleClient>) => void; lock?: boolean; redirect: string; onTest: OwnApps['onTestGoogle'] }): ReactElement;
  SlackAppRows(p: { app: OwnSlackApp | null | undefined; put: (patch: Partial<OwnSlackApp>) => void; lock?: boolean; redirect: string; name?: string; onTest: OwnApps['onTestSlack']; title?: string; onCancel?: (() => void) | null }): ReactElement;
  SlackMeRows(p: { slack: SlackMe | null; onSignIn: (id: string) => Promise<{ name: string }>; onSave: (next: SlackMe) => Promise<unknown>; sub?: { mail: boolean } | null }): ReactElement;
  GOOGLE_AUDIENCES: OwnGoogleClient['audience'][];
  GOOGLE_STEPS: string[];
  SLACK_APP_STEPS: string[];
  slackManifest(redirect: string, name?: string): string;
  SecretRow(p: { name: string; hint?: string; value?: string; saved?: boolean; onChange: (v: string) => void; lock?: boolean }): ReactElement;
  CopyRow(p: { name: string; hint?: string; text: string; shown?: string }): ReactElement;
  TestRow(p: { state: string; okText: string; why?: string; onTest: () => void; lock?: boolean; ready: boolean }): ReactElement;
  SLACK_ALERTS: WorkspaceSlack['alerts'][];
  FirefliesRows(p: { ff: FirefliesState | null; onConnect: () => Promise<{ email: string; recent?: FirefliesState['recent'] }>; onSave: (next: FirefliesState) => Promise<unknown>; allowed?: boolean }): ReactElement;
  FIREFLIES_MODES: FirefliesState['mode'][];
  SOURCE_OFF: ('hide' | 'archive' | 'copy')[];
  useSetupMeta(ws: WorkspaceSetup, onTestJira?: TestJira, onJiraMeta?: JiraMetaFn, initial?: TrackerMeta | null): { test: { state: string; who?: string; why?: string }; meta: TrackerMeta; run: () => Promise<void> };
  setupErrors(part: string, ws: WorkspaceSetup): Record<string, string | null>;
  SETUP_COLUMNS: string[];
  SETUP_ICON: Record<string, string>;
  SpaceDialog(p: { data: GanttDataShape; spaceId: string; onClose: () => void; edit?: { people: GanttPerson[]; author: string | null; onAuthor?: ((id: string | null) => void) | null; onSave: (next: TaskSpace, change: { action: 'space.add' | 'space.edit'; comment: string; summary: string }) => Promise<TaskSpace> } | null; onSaved?: (space: TaskSpace) => void; /** Who is looking: a new space starts with them. */ viewer?: string | null }): ReactElement;
  OwnSettingsPage(p: OwnSettingsPageProps): ReactElement;
  ProjectsSetupDialog(p: ProjectsSetupDialogProps): ReactElement;
  PeopleSetupDialog(p: PeopleSetupDialogProps): ReactElement;
  ToggleList(p: ToggleListProps): ReactElement;
  ProjectDialog(p: { data: GanttDataShape; projectId: string; warnings?: GanttWarning[]; onClose: () => void; onGo?: (view: string, item: string | null) => void }): ReactElement;
  TemplateTile(p: { icon: string; title: string; text: string; trigger: string; action: string; onUse?: () => void }): ReactElement;
  AutomationRows(p: { ws: WorkspaceSetup; put: (patch: Partial<WorkspaceSetup>) => void; lock?: boolean; plan?: GanttDataShape | null; aiOn?: boolean; /** #414: what was read of Jira; none - no Jira. */ jira?: { meta: TrackerMeta; reading: { state: 'idle' | 'reading' | 'failed'; why?: string }; onAgain?: () => void } | null }): ReactElement;
  JiraRules(p: { ws: WorkspaceSetup; jira: { meta: TrackerMeta; reading: { state: 'idle' | 'reading' | 'failed'; why?: string }; onAgain?: () => void }; lock?: boolean }): ReactElement;
  MeansSelect(p: { name: string; value: ItemMeans; onChange: (means: ItemMeans) => void }): ReactElement;
  MeansMove(p: { name: string; n: number; to: ItemMeans }): ReactElement;
  FactDialog(p: { data: GanttDataShape; factId: string; rules?: TrustRules; onDifference?: ((id: string) => void) | null; onClose: () => void; onSource?: (id: string) => void; edit?: (EditWriter & { onSave: (x: KnowledgeFact, change: { action: string; summary: string; comment: string }) => Promise<KnowledgeFact> }) | null }): ReactElement;
  SourceDialog(p: { data: GanttDataShape; sourceId: string; defaults?: Partial<KnowledgeSource> | null; repos: string[]; onRepos?: (() => void) | null; onRead?: ((x: KnowledgeSource) => Promise<Pick<KnowledgeSource, 'parts' | 'skipped' | 'readAt' | 'came'>>) | null; onUnlink?: ((x: KnowledgeSource, keep: boolean, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null; onFacts?: () => void; onClose: () => void; edit?: (EditWriter & { onSave: (x: KnowledgeSource, change: { action: string; summary: string; comment: string }) => Promise<{ source: KnowledgeSource; facts?: KnowledgeFact[] }> }) | null }): ReactElement;
  WorkspaceChoice(p: WorkspaceChoiceProps): ReactElement;
  InvitePeople(p: { data: InviteData; edit: Pick<TeamEdit, 'onInvite' | 'onLink' | 'onLinkOff' | 'onContacts' | 'onDomain'> }): ReactElement;
  InviteList(p: { data: InviteData; nameOf: (m: WorkspaceMember) => string; edit: { onAgain: (m: WorkspaceMember) => Promise<unknown>; onWithdraw: (m: WorkspaceMember) => Promise<unknown> } }): ReactElement | null;
}

// src/types/tasks.d.ts - the tasks and the meetings: a task, its board, repeats, time spent.

/** An AI's proposal from a meeting, for a person to confirm. */
export interface MeetingProposal { id: string; kind: 'action' | 'decision' | 'risk' | 'question'; text: string; owner: string | null; due: IsoDate | null; /** Its line's index in the transcript. */ line: number; state: 'open' | 'mine' | 'project' | 'rejected'; /** The task made from it. */ task: string | null }
/** A meeting and its text transcript. */
export interface GanttMeeting { /** G-7: `proposed` - its projects proposed by Vikha (copied from Fireflies), waiting for a person's yes; absent - confirmed. */ projectState?: 'proposed' | 'confirmed'; id: string | null; title: string; /** A recurring meeting's series id. */ series: string | null; at: string; minutes: number; projects: string[]; people: string[]; addedBy: string | null; /** Who sees it: its participants (the default) or the whole workspace. */ open: 'participants' | 'workspace'; source: string; lines: { at: string; who: string; text: string }[]; /** Null while the AI has not read it. */ proposals: MeetingProposal[] | null; log?: { at: string; by: string; action: string; summary: string; comment: string }[] }
/** A task space: a to-do list of its own - personal (one member) or shared; only its members see it or its tasks. */
export interface TaskSpace { id: string | null; /** `personal` - a person's private tasks («My tasks»); `board` - a private board with chosen members. */ kind: 'personal' | 'board'; name: string; /** Person ids; the owner is one of them. */ members: string[]; /** Who may rename it and change its members. */ owner: string; log?: { at: string; by: string; action: string; summary: string; comment: string }[] }
export interface GanttTask { id: string | null; title: string; /** A person id, or `agent`. */ owner: string | null; project: string | null; status: 'backlog' | 'todo' | 'progress' | 'waiting' | 'blocked' | 'done' | 'canceled'; due: IsoDate | null; kind: 'do' | 'ask' | 'follow'; priority: 'high' | 'normal' | 'low'; /** When to check on a waiting task. */ checkOn: IsoDate | null; /** Reminders sent. */ pings: number; sentOn: IsoDate | null; channel: string; link: string; jiraKey: string; /** Task ids. */ blocks: string[]; after: string[]; note: string; /** When it went to «Done». */ doneOn?: IsoDate; /** Its place in its column, smaller higher (moving a card rewrites its rank only). */ rank?: number; /** How it repeats (GanttRepeat); null - once. */ repeat?: RepeatRule | null; /** The first task of its repeats: every time of one series shares it. */ series?: string; /** Its space's id; null or absent - a project task, on the project tasks' board for the whole team. */ space?: string | null; /** A follow-up's project task (its id) - the viewer's mark on that card. */ follows?: string; /** Made from a meeting: the meeting and the line. */ source?: { meeting: string; line: number } | null; log: { at: string; by: string; action: string; summary: string; comment: string }[] }
/** A repeating task's rule (GanttRepeat): Google Calendar's repeats. */
export interface RepeatRule { unit: 'day' | 'week' | 'month' | 'year'; every: number; /** Week: 0 Monday … 6 Sunday. */ weekdays: number[]; /** Month: its date, first or last working day, k-th weekday. */ monthly: 'date' | 'first' | 'last' | 'nth'; ends: 'never' | 'on' | 'after'; until: IsoDate | null; count: number | null; /** Times made so far, the first included. */ made: number; /** The day it first fell on. */ anchor: IsoDate }
/** A card on the task board. */
export interface TaskCardData { id: string; source: 'own' | 'jira'; /** A plan item's card: where its project keeps it (GanttPlans tracker) - vikha and mirror move here, jira by two-way Jira only. */ kept?: 'jira' | 'vikha' | 'mirror'; column: GanttTask['status']; title: string; owner: string | null; project: string | null; due: IsoDate | null; task?: GanttTask; item?: GanttItem; /** #445: a question kept in the tracker. */ question?: ItemQuestion; /** #443: no work to move (a milestone, a payment, a task for meeting hours), shown only when asked. */ rest?: boolean }
/** The «The change» of an own task. */
export interface TaskChange { action: 'task.add' | 'task.edit' | 'task.move' | 'task.delete' | 'task.restore'; summary: string; comment: string; by?: string }
/** Where a card is moved on the board (GanttTasks.edit.place): its column, the own task it now stands above (null - last), and a new project or owner when it went to another lane. */
export interface TaskPlace { column: GanttTask['status']; before?: string | null; project?: string | null; owner?: string | null }
/** #445: a question kept in the tracker as a task of its own type: who asked, who must answer, since when, by when, what it holds; the tracker's own type and status. */
export interface ItemQuestion { key: string; means: 'question'; title: string; project: string; epic: string | null; type: string; status: string; by: string | null; to: string | null; person: string | null; since: IsoDate | null; due: IsoDate | null; blocks: string[]; done: boolean; closed: IsoDate | null; url: string | null }
/** A person's running timer on a task (GanttTime). */
export interface GanttTimer { id: string | null; person: string; key: string; startedAt: string; stopped?: boolean }
/** The host's time-writing for the signed-in person (GanttTime): start, stop and write, a worklog by hand. */
export interface ItemTimeEdit { author: string; onStart: (key: string) => Promise<unknown>; onStop: () => Promise<unknown>; onLog: (v: { key: string; hours: number; date: IsoDate }) => Promise<unknown> }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  GanttTime: { MAX_HOURS: number; running(data: GanttDataShape, person: string | null): GanttTimer | null; minutes(t: GanttTimer, nowMs: number): number; hoursOf(min: number): number; clock(min: number): string; of(data: GanttDataShape, key: string): NonNullable<GanttDataShape['worklogs']>; make(v: { person: string; key: string; date: IsoDate; hours: number; source?: 'timer' | 'manual'; note?: string; enteredAt: string }): NonNullable<GanttDataShape['worklogs']>[number]; check(v: { hours: number | null; date: IsoDate | null }, today: IsoDate): Record<string, string>; spend(it: GanttItem, wl: { hours: number }): GanttItem; lateDays(wl: { date: IsoDate; enteredAt?: string | null }): number | null; edit: { save<T extends { id: string | null }>(list: T[], x: T): T[]; drop<T extends { id: string | null }>(list: T[], x: T): T[] } };
  GanttMeetings: { KINDS: MeetingProposal['kind'][]; visible(data: GanttDataShape, person: string | null): GanttMeeting[]; series(data: GanttDataShape, id: string): GanttMeeting[]; previous(list: GanttMeeting[], m: GanttMeeting): GanttMeeting | null; similar(tasks: GanttTask[] | undefined, text: string): GanttTask | null; taskOf(m: GanttMeeting, p: MeetingProposal, where: { space?: string | null }): GanttTask; stamp(sec: number): string; parse(text: string, people: GanttPerson[]): GanttMeeting['lines'] };
  GanttTasks: { COLUMNS: GanttTask['status'][]; OWN_ONLY: GanttTask['status'][]; JIRA: Record<string, GanttTask['status']>; /** The Jira status a carried Jira card gets in a column. */ STATUS_OF: Partial<Record<GanttTask['status'], string>>; takes(card: TaskCardData, column: GanttTask['status']): boolean; jiraMove(item: GanttItem, column: GanttTask['status'], today: IsoDate): GanttItem; KINDS: GanttTask['kind'][]; PRIORITIES: GanttTask['priority'][]; DONE_DAYS: number; AGENT: string; cards(data: GanttDataShape, space?: string | null, mine?: string | null, /** #443: with what is no work to move. */ rest?: boolean): TaskCardData[]; /** #443: a person's open items «My tasks» leaves out, by reason. */ leftOut(data: GanttDataShape, person: string): { why: 'milestones' | 'payments' | 'meetings'; n: number }[]; DUE: ('late' | 'today' | 'week' | 'later' | 'none' | 'done')[]; /** A card's due day, or a waiting one's «check on» day when it comes first. */ dueDay(card: TaskCardData): IsoDate | null; dueLane(data: GanttDataShape, card: TaskCardData): 'late' | 'today' | 'week' | 'later' | 'none' | 'done'; spacesOf(data: GanttDataShape, person: string | null): TaskSpace[]; followUps(data: GanttDataShape, person: string | null): Record<string, { task: GanttTask; space: TaskSpace }[]>; handoff(t: GanttTask): { project: GanttTask; follow: GanttTask }; filter(list: TaskCardData[], filters: Filters): TaskCardData[]; lanes(data: GanttDataShape, list: TaskCardData[], by: 'project' | 'person', names: (key: string) => string, jiraOrder?: Record<string, number>): { key: string; label: string; cards: TaskCardData[] }[]; late(data: GanttDataShape, card: TaskCardData): false | 'due' | 'check'; rankOf(t: GanttTask): number; column(tasks: GanttTask[], column: GanttTask['status'], except?: string | null): GanttTask[]; edit: { save(list: GanttTask[], t: GanttTask): GanttTask[]; endRank(tasks: GanttTask[], column: GanttTask['status'], id?: string | null): number; place(tasks: GanttTask[], id: string, to: TaskPlace, today: IsoDate): GanttTask | null } };
  GanttRepeat: { UNITS: RepeatRule['unit'][]; MONTHLY: RepeatRule['monthly'][]; PRESETS: string[]; preset(name: string, due: IsoDate): RepeatRule | null; presetOf(rule: RepeatRule | null): string; nextAfter(rule: RepeatRule, anchor: IsoDate, after: DayNum, made: number): DayNum | null; complete(task: GanttTask, today: IsoDate): { done: GanttTask; follow: GanttTask | null }; describe(rule: RepeatRule | null, anchor: IsoDate | null, L: GanttLang): string };
}

// src/types/windows.d.ts - the windows and the page's frame: the record windows, the side menu, the bars, the forms' parts.

export interface PayPeriodsProps { data: GanttDataShape; person: { id: string; name: string }; /** Absent: only reads. */ pay?: PayDraft | null }
export interface ProjectFinanceDialogProps { data: GanttDataShape; projectId: string; period: FinancePeriod; onClose: () => void; /** An unpaid project's charter: opens it (absent - no link). */ onCharter?: ((projectId: string) => void) | null; /** A forecast over the budget: a new change request with these fields (absent - no button). */ onChangeRequest?: ((defaults: Partial<GanttChangeRequest>) => void) | null; /** Absent: the window only reads. */ edit?: (EditWriter & { onSave: (budget: GanttBudget, change: Omit<BudgetChange, 'by'>) => Promise<GanttBudget> }) | null }
export interface BaselineDialogProps { data: GanttDataShape; onClose: () => void; onSaved: (b: GanttBaseline) => void; edit: EditWriter & { onSave: (b: GanttBaseline, change: Omit<BaselineChange, 'by'>) => Promise<GanttBaseline> } }
export interface CostDialogProps { data: GanttDataShape; /** A procurement's id, or `new`. */ costId: string; onClose: () => void; /** Absent: the window only shows. */ edit?: CostEdit | null; /** A new one's first values (a payment's window: a commission tied to it; a «buy» decision: its vendor and price). */ defaults?: Partial<GanttCost>; /** Opens the make-or-buy decision it carries out. */ onSourcing?: ((id: string) => void) | null }
/** #397: the person's own menu under their photo. */
export interface PersonMenuProps { person: { name: string; short: string; picture?: string | null }; account?: SignedInAccount | null; onSettings: () => void; /** #274: who they are in the connected tracker (`name` null: not matched yet). */ match?: { tracker: string; name: string | null } | null; onMatch?: (() => void) | null; onSignOut?: (() => void) | null; /** «About Vikha», where there is no «Help and feedback»: a phone. */ onAbout?: (() => void) | null; folded?: boolean; /** Their settings are open. */ current?: boolean; /** The button is the photo alone. */ phone?: boolean; defaultOpen?: boolean }
export interface WorkRowsProps { list: 'statuses' | 'types' | 'fields'; data: GanttDataShape; edit?: { onSave: (draft: WorkStatus | WorkType | WorkField, list: 'statuses' | 'types' | 'fields') => Promise<unknown>; onRemove: (entry: WorkStatus | WorkType | WorkField, list: 'statuses' | 'types' | 'fields', to: string | null) => Promise<unknown> } | null }
export interface WorkspaceSwitcherProps { company?: WorkspaceCompany | null; workspaces: Workspace[]; current: string; switching?: string | null; onSwitch: (id: string) => void; /** «Workspace settings». */ onSettings?: (() => void) | null; onAdd?: () => void; onSignIn?: (id: string) => void; /** #392: «Invite people to …», only for who may manage people. */ onInvite?: (() => void) | null; folded?: boolean; defaultOpen?: boolean }
export interface UnplacedDialogProps { data: GanttDataShape; onClose: () => void; /** Assign a payment to a project, or set its date (writer + onSave). */ edit?: { author: string | null; onSave: (next: unknown, change: PaymentChange) => Promise<unknown> } | null; /** «New project in Vikha…», its name filled. */ onNewProject?: ((name: string) => void) | null }
export interface PaymentDialogProps { data: GanttDataShape; payment: GanttPayment; warnings: GanttWarning[]; onOpen: (key: string) => void; onClose: () => void; /** Absent: the window only reads. */ edit?: PaymentEdit | null; /** The host's procurement saving: «Commissions out of this payment» open and add there; absent - only read. */ costEdit?: CostEdit | null }
export interface ChangeGroupProps { form: EditFormState; edit: EditWriter; /** The comment may stay empty. */ optional?: boolean; /** False: nothing changed yet - not drawn. */ dirty?: boolean }
export interface EditFootProps { form?: EditFormState | null; left?: ReactNode; submitLabel?: string | null; submitIcon?: string; danger?: boolean; onSubmit?: (() => void) | null; onCancel?: (() => void) | null }
export interface ChangeLogProps { data: GanttDataShape; log: PaymentLogEntry[]; /** Unfolded at first (folded to one line by default). */ open?: boolean; /** #458: a step's words in the reader's language; null - the words kept with it. */ say?: (step: PaymentLogEntry) => string | null; /** «Restore» on a step that kept `before`. */ onRestore?: ((step: PaymentLogEntry) => void) | null }
/** «More details»: the fields a record seldom needs, folded under one row (progressive disclosure). */
export interface MoreGroupProps { label?: string; /** What is set inside, named on the folded row. */ filled?: string; open?: boolean; children: ReactNode }
/** The page header. */
export interface AppSidebarProps extends WorkspaceHostProps { /** #421: on a phone or a tablet the open menu lies over the page. */ over?: { phone: boolean; open: boolean; onOpen: (open: boolean) => void } | null; /** #324: «Help and feedback» above the account row; `open` - its menu open on load. */ help?: { off?: boolean; docs?: string | null; onPick: (kind: 'problem' | 'idea' | 'security' | 'about') => void; open?: boolean } | null; /** #392: the workspace menu's «Invite people to …». */ onInvite?: (() => void) | null; /** #265: who is signed in - the person's menu shows their photo, name and e-mail. */ account?: SignedInAccount | null; onSignOut?: (() => void) | null; /** #274: who the viewer is in the connected tracker, for the person's menu. */ match?: { tracker: string; name: string | null } | null; onMatch?: (() => void) | null; /** Per entry: always shown, shown while something waits there, or under «More» (Settings navShow; E). */ navShow?: Partial<Record<View | NavSoon, 'always' | 'news' | 'hide'>>; /** How an entry shows what waits: a number or a dot (Settings navBadge). */ navBadge?: 'count' | 'dot'; /** What waits in each place, counted by the host. */ news?: Partial<Record<View, number>> | null; /** The viewer's running timer at the foot (SideTimer); a click opens the task. */ timer?: { key: string; title: string; startedAt: string } | null; onTimer?: (() => void) | null; /** The folded groups (the viewer's own setting). */ navFolded?: NavDomain[]; onNavFold?: (groups: NavDomain[]) => void; /** The workspace's company at the top. */ company?: WorkspaceCompany | null; view: View; /** The views to offer (grouped by NAV_GROUPS). */ views?: View[]; onView: (v: View) => void; problems: number; problemsOpen?: boolean; /** «Activity log», the foot's first entry: its page `#/log`; `logOpen` - that page is shown; none: no entry. */ logOpen?: boolean; onLog?: (() => void) | null; onProblems: () => void; asOf: string; /** «14:32»: the payments file. */ payAsOf?: string | null; refreshing?: boolean; onRefresh: () => void; /** Who enters changes here; null: the row says «Settings» alone. */ you?: { name: string; short: string } | null; settingsOpen?: boolean; onSettings: () => void; /** Folded to its icons (the viewer's own setting; open by default). Only its button opens and folds it; the page always moves beside it. */ rail?: boolean; onRail: (rail: boolean) => void; /** The open menu's width (Settings `sideW`), null for the design's; dragged at its edge. */ width?: number | null; onWidth?: (w: number | null) => void; /** The switcher's «Workspace settings». */ onWorkspaceSettings?: (() => void) | null; /** The viewer's task spaces, a group after «Governance». */ spaces?: TaskSpace[]; /** The open space (on «Tasks»). */ space?: string | null; onSpace?: (id: string) => void; /** «My tasks» at the top. */ onMine?: (() => void) | null; /** «New board». */ onAddSpace?: (() => void) | null; /** The NAV_SOON entries this person will be able to open (their area, NAV_SOON_AREA); the rest are not in the menu. */ soon?: NavSoon[] }
/** The shared filters, zoom and Compare. */
export interface FilterBarProps { data: GanttDataShape; /** The view's name, the page's heading (on every view). */ title?: string; /** The summary shown; «Summary» toggles it (`onSummary` absent - a view with no summary). */ summary?: boolean; onSummary?: ((open: boolean) => void) | null; /** The view's own controls (Finance's period). */ tools?: ReactNode; /** The view's main action, last («Add a procurement»). */ action?: ReactNode; filters: Filters; onFilters: (f: Filters) => void; zoom: Zoom; onZoom: (z: Zoom) => void; comparing: boolean; onCompare: () => void; showZoom?: boolean; /** «Only payments» chip (not on People and Payments). */ showPayments?: boolean; /** False on «Procurement»: only the project and person selects. */ showPlan?: boolean; /** false on «Finance». */ showPerson?: boolean; /** Projects hidden by the settings; above 0 a «Hidden projects: N» button shows. */ hidden?: number; /** That button: open the settings. */ onHidden?: () => void ; /** «Tasks»: the source filter (Mine / Jira) and the assistant among the people. */ showSource?: boolean }
/** The compare bar. */
export interface CompareBarProps { date: IsoDate; min: IsoDate; max: IsoDate; onDate: (d: IsoDate) => void; counts: { later: number; earlier: number; added: number; closed: number }; onClose: () => void; baselines?: GanttBaseline[]; /** Opens BaselineDialog; absent - no «Fix the plan». */ onFix?: (() => void) | null }
/** A panel over the chart's right edge. */
/** Dialog's props: a modal window with its parts on the left. */
export interface DialogProps { title: ReactNode; /** The part list's name for readers. */ label?: string; /** #397: whose settings these are and who sees them, over the list. */ whose?: { mark?: ReactNode; name: string; note?: string } | null; nav?: { value: string; label: string; icon: string; /** The part still lacks something: a dot, and these words for readers. */ dot?: string | null }[]; value?: string; onNav?: (v: string) => void; onClose: () => void; /** The window's buttons, under the body. */ foot?: ReactNode; /** Without the list: 1080 px for a table of many columns (instead of 720). */ wide?: boolean; children: ReactNode }
/** Everything about one item. */
export interface ItemDialogProps { /** #444: a milestone that lives without a date, a task shared by the team; absent - read only. */ onMark?: ((key: string, mark: ItemMark, on: boolean) => Promise<unknown>) | null; /** #413: opens the task's sprint or version. */ onSet?: ((project: string, kind: JiraSetKind, id: string) => void) | null; /** #411: «Move» on a task kept in Jira, #412: its type's fields; absent - not offered. */ jira?: (Partial<JiraMoveHost> & Partial<JiraFieldsHost> & { history?: JiraHistoryHost }) | null; /** Opens a question on the item (`id`), or starts one with its key (`id` null). */ onQuestion?: ((id: string | null, key: string) => void) | null; /** Opens a new change request with these fields (absent - no button). */ onChangeRequest?: ((defaults: Partial<GanttChangeRequest>) => void) | null; /** A milestone: opens its acceptance. */ onAcceptance?: (key: string) => void; data: GanttDataShape; itemKey: string; warnings: GanttWarning[]; onOpen: (key: string) => void; onClose: () => void; /** A delivery's answers, confirmations, «keep whole» (absent - read only). */ delivery?: (EditWriter & { onSave: (x: GanttDelivery, change: { action: string; summary: string; comment: string }) => Promise<GanttDelivery> }) | null; /** A task kept in Vikha: «Edit» and its comments (absent - read only). */ edit?: ItemEdit | null; /** «Add a task» / «Add a sub-task» under this item. */ onNew?: ((at: { parent: string }) => void) | null; /** A sub-task kept in Vikha: its timer and a worklog by hand (absent - its worklogs only). */ time?: ItemTimeEdit | null; /** «Ask the agent» on a story (absent - not drawn). */ agentRun?: AgentRun | null; /** «For agents» on a story, task or bug kept in Vikha (absent - not drawn). */ agentWork?: AgentWorkHost | null }
export interface ItemFormProps { data: GanttDataShape; /** A saved item; absent - a new one at `at`. */ itemKey?: string | null; at?: { project?: string | null; type?: GanttItem['type']; epic?: string | null; parent?: string | null } | null; edit: ItemEdit | null; onClose: () => void; /** Back to the item's window (a new one closes). */ onCancel?: () => void; onSaved?: (key: string) => void; /** G: «Open» on the toast after a task made with «Add another». */ onOpen?: ((key: string) => void) | null; /** L: the agent's suggestions for a new item (absent - none). */ suggest?: { onSuggest: SuggestFn } | null }
export interface ItemCommentsProps { data: GanttDataShape; item: GanttItem; edit?: ItemEdit | null }
/** Every problem, grouped by rule. */
export interface ProblemsDialogProps { warnings: GanttWarning[]; data: GanttDataShape; onGo: (w: GanttWarning) => void; onClose: () => void ; /** List only this rule's problems. */ only?: RuleId | null; onAll?: () => void;
  /** #444: the problems somebody said are not ones, folded under the list. */ dismissed?: { warning: GanttWarning; record: DismissRecord }[];
  /** #444: switching a check off, saying a problem is not one, and both ways back; absent - the list only reads. `everywhere` - this person may switch a check off for the whole workspace. */
  edit?: { onSave: (x: CheckRecord | DismissRecord, change: { action: string; summary: string; comment: string; by?: string }) => Promise<unknown>; author: string; people?: { id: string; name: string }[]; onAuthor?: (id: string) => void; everywhere?: boolean; can?: (rule: string) => boolean } | null;
  /** #444: opens the rules' limits; absent - changing a limit is not offered. */ onLimits?: () => void }
export interface HandoverRowsProps { workspace: { id: string | null; name: string }; members: { value: string; label: string }[]; onHandover: (person: string) => Promise<unknown> }
export interface LeaveRowsProps { workspace: string; owner: boolean; onLeave: () => Promise<unknown>; onHandover: () => void; onDelete: () => void }
export interface SignInRowsProps { sessions: SignInPlace[]; onEnd: (id: string) => Promise<unknown>; onEndOthers: () => Promise<unknown> }
export interface ChangesListProps { rows: (GanttItem['history'][number] & { key: string; project: string; title: string; type: ItemType })[]; data: GanttDataShape; onOpen: (key: string) => void; from: IsoDate; to: IsoDate }
/** The key to the chart's marks. */
export interface LegendProps { compare?: boolean; payments?: boolean; people?: boolean; /** The Project view: date limits and days past a parent's end. */ items?: boolean; /** False: a viewer without money - no payment mark. */ money?: boolean }

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  PersonMenu(p: PersonMenuProps): ReactElement;
  WorkspaceMark(p: { company?: WorkspaceCompany | null; size?: 's' | 'm' | 'l' }): ReactElement;
  WorkspaceSwitcher(p: WorkspaceSwitcherProps): ReactElement;
  AppSidebar(p: AppSidebarProps): ReactElement;
  NAV_GROUPS: [NavDomain, (View | NavSoon | 'problems')[]][];
  NAV_SOON: NavSoon[];
  VIEW_ICON: Record<View | NavSoon | 'problems', string>;
  FilterBar(p: FilterBarProps): ReactElement;
  FilterPanel(p: { anchor: { current: HTMLElement | null }; onClose: () => void; onReset?: (() => void) | null; children: ReactNode }): ReactElement;
  CompareBar(p: CompareBarProps): ReactElement;
  ChangeLog(p: ChangeLogProps): ReactElement;
  DecideForm(p: { title: ReactNode; lead: ReactNode; label: string; required?: boolean; submitLabel?: string; submitIcon?: string; danger?: boolean; onSubmit: (text: string) => Promise<unknown>; onCancel: () => void; onClose: () => void }): ReactElement;
  MoreGroup(p: MoreGroupProps): ReactElement;
  useSheetMode(isNew: boolean): [boolean, (v: boolean) => void];
  useDirty(v: unknown, /** The saved record in the form's shape: compared with it instead of the first values. */ base?: unknown): boolean;
  ChangeGroup(p: ChangeGroupProps): ReactElement;
  EditFoot(p: EditFootProps): ReactElement;
  PersonDialog(p: { data: GanttDataShape; personId: string; /** Who looks: their own card shows them their own time off and days left (#426). */ viewer?: string | null; onClose: () => void; /** A task the month's review names. */ onOpen?: ((key: string) => void) | null; edit?: { people: GanttPerson[]; author: string | null; onAuthor?: ((id: string | null) => void) | null; onSave: (next: GanttPerson, change: { action: 'person.edit'; comment: string; summary: string }) => Promise<GanttPerson> } | null; seeMoney?: boolean; notes?: { text: string; at: string } | null; onNote?: ((text: string) => Promise<unknown>) | null }): ReactElement;
  PERSON_CONTRACTS: string[];
  TaskDialog(p: { data: GanttDataShape; taskId: string; onClose: () => void; edit?: { people: GanttPerson[]; author: string | null; onAuthor?: ((id: string | null) => void) | null; onSave: (next: GanttTask, change: TaskChange) => Promise<GanttTask> } | null; defaults?: Partial<GanttTask>; /** The viewer's spaces, offered in «Where». */ spaces?: TaskSpace[]; /** A task from a meeting: back to its line. */ onSource?: (s: { meeting: string; line: number }) => void }): ReactElement;
  MeetingDialog(p: { data: GanttDataShape; onClose: () => void; edit?: { people: GanttPerson[]; author: string | null; onAuthor?: ((id: string | null) => void) | null; onSave: (m: GanttMeeting, change: { action: 'meeting.add'; comment: string; summary: string }) => Promise<GanttMeeting> } | null; onSaved?: (m: GanttMeeting) => void }): ReactElement;
  stampSec(at: string): number;
  AgentAsk(p: { data: GanttDataShape; itemKey: string; ai: WorkspaceAi; run?: AgentRun | null }): ReactElement | null;
  AuthorMark(p: { data: GanttDataShape; by: string | null; agent?: string | null }): ReactElement;
  WorkRows(p: WorkRowsProps): ReactElement;
  workStatusName(L: any, s: WorkStatus): string;
  workTypeName(L: any, t: WorkType): string;
  HandoverRows(p: HandoverRowsProps): ReactElement;
  LeaveRows(p: LeaveRowsProps): ReactElement;
  SignInRows(p: SignInRowsProps): ReactElement;
  WindowPlaceContext: Context<WindowPlace>;
  /** #433: what is typed on a page and not saved. */ UnsavedContext: Context<UnsavedPage | null>;
  useUnsaved(moved: boolean): void;
  LeaveBar(): ReactElement | null;
  chainBrief(L: unknown, t: ChainHistory['totals']): string;
  ChainRows(p: { data: GanttDataShape; request: GanttChangeRequest; rules?: Partial<ChainRules> | null; onRequest?: ((id: string) => void) | null; onLine?: ((id: string) => void) | null }): ReactElement | null;
  ChainFields(p: { data: GanttDataShape; v: Partial<GanttChangeRequest>; set: (k: string) => (x: unknown) => void; lock?: boolean; rules?: Partial<ChainRules> | null }): ReactElement | null;
  ChainStep(p: { data: GanttDataShape; step: { request?: GanttChangeRequest; signed?: ChainHistory['line']; replaced: GanttChangeRequest | null }; client?: boolean; showThrown?: boolean; onRequest?: ((id: string) => void) | null; /** Opens the task it became. */ onItem?: ((key: string) => void) | null }): ReactElement;
  LineDialog(p: { data: GanttDataShape; lineId: string; rules?: Partial<ChainRules> | null; /** A client looks: their version only. */ client?: boolean; onClose: () => void; onItem?: ((key: string) => void) | null; onRequest?: ((id: string) => void) | null; onRequirement?: ((id: string) => void) | null }): ReactElement;
  WhatIf(p: { data: GanttDataShape; itemKey: string; onApply?: ((moved: SlipMove[]) => Promise<unknown>) | null; onChangeRequest?: ((cr: Record<string, unknown>) => void) | null; onOpen?: ((key: string) => void) | null }): ReactElement | null;
  ActivityView(p: { data: GanttDataShape; entries: ActivityLogEntry[]; today: IsoDate; viewer: string | null; all: boolean; money: boolean; filters: Filters; at: string; onAt: (next: string) => void; onOpen?: ((e: ActivityLogEntry) => void) | null; onUndo?: ((e: ActivityLogEntry) => Promise<unknown>) | null }): ReactElement;
  logFilters(f: ActivityFilters, filters: Filters | null): ActivityFilters;
  ActivityEntry(p: Record<string, unknown>): ReactElement;
  AssistantButton(p: { onClick: () => void; waiting?: number; refocus?: { current: boolean } }): ReactElement;
  AssistantProposal(p: { data: GanttDataShape; proposal: AssistantProposalState; onAnswer: (a: { state: 'applied' | 'rejected'; to: unknown }) => Promise<unknown>; onOpen?: ((key: string) => void) | null; canEdit?: boolean }): ReactElement;
  AssistantPanel(p: { data: GanttDataShape; viewer: string | null; ai: Record<string, unknown> | null; via: 'key' | 'own' | null; threads: AssistantThread[]; skills: AssistantSkill[]; context: AssistantContext | null; at: string; onAt: (next: string) => void; onClose: () => void; onSend: (t: AssistantThread, pick: { model: string; effort: string }) => Promise<AssistantThread>; onStop?: (() => void) | null; onAnswer: (t: AssistantThread, id: string, a: { state: 'applied' | 'rejected'; to: unknown }) => Promise<AssistantThread>; canEdit?: ((key: string) => boolean) | null; onSkillSave: (s: AssistantSkill) => Promise<AssistantSkill>; onSkillRun: (s: AssistantSkill) => Promise<AssistantThread>; onOpen?: ((key: string) => void) | null; onSettings: (where: 'connections' | 'workspace') => void; mayWorkspace?: boolean }): ReactElement;
  AsMessages(p: Record<string, unknown>): ReactElement;
  AsComposer(p: Record<string, unknown>): ReactElement;
  AsSkillForm(p: Record<string, unknown>): ReactElement;
  AS_MODELS: string[];
  AS_EFFORTS: string[];
  asContext(L: unknown, data: GanttDataShape, ctx: AssistantContext | null): string | null;
  asValue(L: unknown, data: GanttDataShape, field: string, v: unknown): string;
  asPlace(at: string | null): { mode: 'thread' | 'list' | 'skills' | 'skill'; thread: string | null };
  /** #421: the menu at the foot of a phone. */ PhoneNav(p: { views: View[]; view: View | null; mine?: boolean; problems?: number; problemsOpen?: boolean; onMine?: (() => void) | null; onView: (view: View) => void; onProblems?: (() => void) | null; menu: boolean; onMenu: (open: boolean) => void }): ReactElement;
  /** #421: the page's shape in this window. */ useWindowShape(): 'phone' | 'tablet' | 'desk';
  /** #421: whether the window is narrower than a breakpoint token. */ useUnder(name: 'bp-phone' | 'bp-dialog' | 'bp-tablet'): boolean;
  Dialog(p: DialogProps): ReactElement;
  ItemDialog(p: ItemDialogProps): ReactElement | null;
  CODING_AGENTS: { id: AgentCode['agents'][number]; how: 'assign' | 'mention' }[];
  CODE_DEFAULT: AgentCode;
  ClientGrants(p: { data: GanttDataShape; grants: ClientGrantsHost | null; lock?: boolean }): ReactElement;
  AgentWork(p: { data: GanttDataShape; itemKey: string; work: AgentWorkHost | null }): ReactElement | null;
  AgentCardMark(p: { data: GanttDataShape; item: GanttItem; code: Partial<AgentCode> | null; missed?: string[] | null }): ReactElement | null;
  /** G-16: who holds a task on the chart, `{tip, hit}`; null - no agent holds it. */ agentHeld(L: unknown, data: GanttDataShape, key: string): { tip: string; hit: boolean } | null;
  CodeRows(p: { ws: WorkspaceSetup; put: (patch: Partial<WorkspaceSetup>) => void; lock?: boolean; repos?: GanttCodeData['repos'] | null }): ReactElement;
  PaymentDialog(p: PaymentDialogProps): ReactElement;
  UnplacedDialog(p: UnplacedDialogProps): ReactElement;
  FeeRows(p: { data: GanttDataShape; list: GanttCost[]; onOpen?: ((id: string) => void) | null; onAdd?: (() => void) | null }): ReactElement;
  DayRateRows(p: { day: DayRate; date: IsoDate | null; amount: number | null; currency: string; data: GanttDataShape; error?: string | null; lock?: boolean }): ReactElement | null;
  useDayRate(data: GanttDataShape, date: IsoDate | null, currency: string, getRate?: PaymentEdit['getRate'], keep?: { date: IsoDate; rate?: number | null; rateSource?: 'nbu' | 'manual'; currency?: string } | null): DayRate;
  ProblemsDialog(p: ProblemsDialogProps): ReactElement;
  ChangesList(p: ChangesListProps): ReactElement;
  Legend(p: LegendProps): ReactElement;
  CommDialog(p: { data: GanttDataShape; planId: string; onClose: () => void; onStakeholder?: (id: string) => void; edit?: (EditWriter & { onSave: (x: GanttCommItem, change: { action: string; summary: string; comment: string }) => Promise<GanttCommItem>; onSent?: (planId: string, day: IsoDate) => unknown }) | null }): ReactElement;
  CalendarDialog(p: { data: GanttDataShape; /** Whose calendar: the signed-in member. */ viewer?: string | null; onClose: () => void; edit?: (EditWriter & { onSave: (x: GanttCalendar, change: { action: string; summary: string; comment: string }) => Promise<unknown>; onSync?: (() => Promise<unknown>) | null; onConnect?: (() => Promise<unknown>) | null }) | null }): ReactElement;
  /** A project's management plan to read and change. */ PlanDialog(p: { data: GanttDataShape; projectId: string; /** The workspace's rules it inherits: Settings' blockedLimit and chain rules. */ inherit?: { blockedLimit?: number } & Partial<ChainRules>; onClose: () => void; onProject?: ((id: string) => void) | null; edit?: (EditWriter & { onSave: (x: GanttPlan, change: { action: string; summary: string; comment: string }) => Promise<GanttPlan> }) | null }): ReactElement;
  StaffingDialog(p: { data: GanttDataShape; requestId: string; defaults?: Partial<GanttStaffingRequest> | null; onClose: () => void; onPerson?: (id: string) => void; /** Opens the make-or-buy decision it carries out. */ onSourcing?: ((id: string) => void) | null; edit?: (EditWriter & { onSave: (x: GanttStaffingRequest, change: { action: string; summary: string; comment: string }) => Promise<GanttStaffingRequest> }) | null }): ReactElement;
  ItemForm(p: ItemFormProps): ReactElement;
  BriefDialog(p: { data: GanttDataShape; ai?: WorkspaceAi | null; onDraft: (brief: ProjectBrief) => Promise<ProjectDraft>; onCreate: (brief: ProjectBrief, draft: ProjectDraft) => Promise<{ projectId: string | null }>; onCreated: (projectId: string | null) => void; onClose: () => void }): ReactElement;
  ItemSuggest(p: { data: GanttDataShape; draft: Partial<GanttItem>; onSuggest: SuggestFn; onAccept: (patch: Partial<GanttItem>) => void; lock?: boolean }): ReactElement;
  PersonReview(p: { data: GanttDataShape; personId: string; onOpen?: ((key: string) => void) | null }): ReactElement | null;
  ItemComments(p: ItemCommentsProps): ReactElement;
  ItemTime(p: { data: GanttDataShape; item: GanttItem; time?: ItemTimeEdit | null }): ReactElement;
  /** The code behind a task and what it suggests; null when GitHub is not connected. */ ItemCode(p: { data: GanttDataShape; item: GanttItem; edit?: ItemEdit | null }): ReactElement | null;
  SideTimer(p: { timer: { key: string; title: string; startedAt: string }; onOpen: () => void; tip: (text: string) => string | undefined }): ReactElement;
  DeliveryGroups(p: { data: GanttDataShape; itemKey: string; edit?: (EditWriter & { onSave: (x: GanttDelivery, change: { action: string; summary: string; comment: string }) => Promise<GanttDelivery> }) | null }): ReactElement | null;
  AgentDialog(p: { data: GanttDataShape; agentId: string; onClose: () => void; onItem?: (key: string) => void; onPerson?: (id: string) => void; /** The workspace's defaults (model, effort). */ ai?: WorkspaceAi | null }): ReactElement;
  SourcingDialog(p: { data: GanttDataShape; decisionId: string; defaults?: Partial<GanttSourcingDecision> | null; onClose: () => void; /** «Request people» for a «make» decision: a new staffing need with these fields. */ onStaffing?: ((d: Partial<GanttStaffingRequest>) => void) | null; /** «Order» for a «buy» decision: a new procurement with these fields. */ onCost?: ((d: Partial<GanttCost>) => void) | null; onOpen?: (view: string, id: string) => void; edit?: (EditWriter & { onSave: (x: GanttSourcingDecision, change: { action: string; summary: string; comment: string }) => Promise<GanttSourcingDecision> }) | null }): ReactElement;
  WbsDialog(p: { data: GanttDataShape; milestone: string; onClose: () => void; onItem?: (key: string) => void; onGo?: (view: string, id: string) => void }): ReactElement;
  ScopeDialog(p: { /** Opens a new change request with these fields (absent - no button). */ onChangeRequest?: ((defaults: Partial<GanttChangeRequest>) => void) | null; data: GanttDataShape; projectId: string; onClose: () => void; onItem?: (key: string) => void; edit?: (EditWriter & { onSave: (x: GanttScopeRecord, change: { action: string; summary: string; comment: string }) => Promise<GanttScopeRecord> }) | null }): ReactElement;
  ReportDialog(p: { data: GanttDataShape; projectId: string; onClose: () => void; /** «Draft with the agent»: a promise of the note's text (absent - no button). */ onDraft?: ((projectId: string) => Promise<string>) | null; onGo?: (view: string) => void; /** Whether the reader opens that view (a client does not). */ canGo?: (view: View) => boolean; edit?: (EditWriter & { onSave: (x: GanttStatusReport, change: { action: string; summary: string; comment: string }) => Promise<GanttStatusReport>; onCommSent?: ((planId: string, day: IsoDate) => unknown) | null }) | null }): ReactElement;
  ChangeRequestDialog(p: { /** Starts a request in place of this one (absent - no button). */ onReplace?: ((request: GanttChangeRequest) => void) | null; /** The workspace's chain rules. */ rules?: ChainRules | null; /** Another request on its line. */ onRequest?: ((id: string) => void) | null; /** The line's history (LineDialog). */ onLine?: ((id: string) => void) | null; /** Offers «Record a lesson» with these fields (project practice; absent - none). */ onLesson?: ((defaults: Partial<GanttLesson>) => void) | null; /** Opens the requirement it changes (absent - its name only). */ onRequirement?: ((id: string) => void) | null; data: GanttDataShape; /** A client's decisions only (no `edit`). */ decide?: (EditWriter & { onSave: (x: GanttChangeRequest, change: { action: string; summary: string; comment: string }) => Promise<GanttChangeRequest> }) | null; requestId: string; defaults?: Partial<GanttChangeRequest> | null; onClose: () => void; onItem?: (key: string) => void; edit?: (EditWriter & { onSave: (x: GanttChangeRequest, change: { action: string; summary: string; comment: string }) => Promise<GanttChangeRequest>; /** An approval adds the cost to the budget. */ onBudget?: ((b: unknown, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null; /** An approval fixes a baseline. */ onBaseline?: ((b: { id: string | null; name: string; at: string }, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null; /** An approval takes the work it covers into the scope baseline. */ onScope?: ((s: GanttScopeRecord, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null }) | null }): ReactElement;
  RequirementDialog(p: { /** Its chain of changes (LineDialog). */ onLine?: ((id: string) => void) | null; rules?: ChainRules | null; data: GanttDataShape; reqId: string; defaults?: Partial<GanttRequirement> | null; onClose: () => void; onItem?: (key: string) => void; /** Opens a change request that changes it. */ onRequest?: ((id: string) => void) | null; edit?: (EditWriter & { onSave: (x: GanttRequirement, change: { action: string; summary: string; comment: string }) => Promise<GanttRequirement> }) | null }): ReactElement;
  AuditDialog(p: { data: GanttDataShape; auditId: string; defaults?: Partial<GanttAudit> | null; onClose: () => void; onItem?: (key: string) => void; onChangeRequest?: ((d: Partial<GanttChangeRequest>) => void) | null; edit?: (EditWriter & { onSave: (x: GanttAudit, change: { action: string; summary: string; comment: string }) => Promise<GanttAudit> }) | null }): ReactElement;
  RaciDialog(p: { data: GanttDataShape; milestone: string; onClose: () => void; onItem?: (key: string) => void; edit?: (EditWriter & { onSave: (x: GanttRaciRow, change: { action: string; summary: string; comment: string }) => Promise<GanttRaciRow> }) | null }): ReactElement;
  TeamCharterDialog(p: { data: GanttDataShape; projectId: string; onClose: () => void; edit?: (EditWriter & { onSave: (x: GanttTeamCharter, change: { action: string; summary: string; comment: string }) => Promise<GanttTeamCharter> }) | null }): ReactElement;
  AssessmentDialog(p: { data: GanttDataShape; assessmentId: string; defaults?: Partial<GanttAssessment> | null; onClose: () => void; edit?: (EditWriter & { onSave: (x: GanttAssessment, change: { action: string; summary: string; comment: string }) => Promise<GanttAssessment> }) | null }): ReactElement;
  CharterDialog(p: { data: GanttDataShape; /** A client's decisions only (no `edit`). */ decide?: (EditWriter & { onSave: (x: GanttCharter, change: { action: string; summary: string; comment: string }) => Promise<GanttCharter> }) | null; projectId: string; onClose: () => void; /** Opens a view filtered to this project. */ onGo?: (view: string) => void; onLesson?: (id: string) => void; onStakeholder?: (id: string) => void; edit?: (EditWriter & { onSave: (x: GanttCharter, change: { action: string; summary: string; comment: string }) => Promise<GanttCharter> }) | null }): ReactElement;
  PhaseDialog(p: { data: GanttDataShape; projectId: string; onClose: () => void; /** Opens what a criterion is read from. */ onGo?: (check: NonNullable<GanttPhaseCriterion['check']>) => void; edit?: (EditWriter & { onSave: (x: GanttPhases, change: { action: string; summary: string; comment: string }) => Promise<GanttPhases> }) | null; /** «Check with the assistant» (#416), while the workspace's agents are on. */ assist?: { onCheck: (project: string) => Promise<GanttPhaseAnswer>; saves: { risk?: ((r: GanttRisk, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null; lesson?: ((r: GanttLesson, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null; criteria?: ((r: GanttAcceptanceRecord, change: { action: string; summary: string; comment: string }) => Promise<unknown>) | null }; onOpen: (kind: Exclude<GanttPhaseSource['kind'], 'doc'>, id: string) => void } | null }): ReactElement;
  LessonDialog(p: { data: GanttDataShape; lessonId: string; defaults?: Partial<GanttLesson> | null; onClose: () => void; onProject?: (id: string) => void; edit?: (EditWriter & { onSave: (x: GanttLesson, change: { action: string; summary: string; comment: string }) => Promise<GanttLesson> }) | null }): ReactElement;
  PayDialog(p: { data: GanttDataShape; person: string; month: string; onClose: () => void; /** Opens the people's setup, where rates are changed. */ onRate?: (() => void) | null; edit?: (EditWriter & { onBonus: (x: GanttBonus, change: { action: string; summary: string; comment: string }) => Promise<GanttBonus>; onPayout: (x: GanttPayout, change: { action: string; summary: string; comment: string }) => Promise<GanttPayout>; /** A salary's month split by hand; absent - no «Split the month». */ onShare?: ((x: GanttShare, change: { action: string; summary: string; comment: string }) => Promise<GanttShare>) | null }) | null }): ReactElement;
  FeeRuleDialog(p: { data: GanttDataShape; ruleId: string; onClose: () => void; /** Opens the payee's person in the register. */ onContact?: (id: string) => void; onPay?: ((d: Partial<GanttCost> & { rule: string }) => void) | null; onCost?: (id: string) => void; edit?: (EditWriter & { onSave: (x: GanttFeeRule, change: { action: string; summary: string; comment: string }) => Promise<GanttFeeRule> }) | null }): ReactElement;
  AcceptanceDialog(p: { /** Offers «Record a lesson» with these fields (project practice; absent - none). */ onLesson?: ((defaults: Partial<GanttLesson>) => void) | null; data: GanttDataShape; /** A client's decisions only (no `edit`). */ decide?: (EditWriter & { onSave: (x: GanttAcceptanceRecord, change: { action: string; summary: string; comment: string }) => Promise<GanttAcceptanceRecord> }) | null; /** The epic's key. */ milestone: string; onClose: () => void; onItem?: (key: string) => void; /** A sent-back milestone: a new task to fix the remarks. */ onFix?: ((d: { title: string; project: string; jiraKey: string; note: string; priority: 'high' }) => void) | null; /** A sent-back milestone whose remarks ask for more: a new change request. */ onChangeRequest?: ((d: Partial<GanttChangeRequest>) => void) | null; edit?: (EditWriter & { onSave: (x: GanttAcceptanceRecord, change: { action: string; summary: string; comment: string }) => Promise<GanttAcceptanceRecord> }) | null }): ReactElement;
  TimeOffDialog(p: { data: GanttDataShape; offId: string; viewer: string; decide: boolean; limits?: object; defaults?: Partial<GanttTimeOffRecord>; edit?: object | null; onOpen?: (key: string) => void; onClose: () => void }): ReactElement;
  TimeOffWaiting(p: { data: GanttDataShape; viewer: string; decide: boolean; onOpen: (id: string) => void }): ReactElement | null;
  IssueDialog(p: { /** Offers «Record a lesson» with these fields (project practice; absent - none). */ onLesson?: ((defaults: Partial<GanttLesson>) => void) | null; /** Opens a new change request with these fields (absent - no button). */ onChangeRequest?: ((defaults: Partial<GanttChangeRequest>) => void) | null; data: GanttDataShape; issueId: string; defaults?: Partial<GanttIssue> | null; onClose: () => void; onRisk?: (id: string) => void; edit?: (EditWriter & { onSave: (x: GanttIssue, change: { action: string; summary: string; comment: string }) => Promise<GanttIssue> }) | null }): ReactElement;
  RiskDialog(p: { /** Opens a new change request with these fields (absent - no button). */ onChangeRequest?: ((defaults: Partial<GanttChangeRequest>) => void) | null; data: GanttDataShape; riskId: string; defaults?: Partial<GanttRisk>; onClose: () => void; /** «It happened»: log an issue from it. */ onOccurred?: ((r: GanttRisk) => void) | null; onIssue?: (id: string) => void; edit?: (EditWriter & { onSave: (r: GanttRisk, change: { action: string; summary: string; comment: string }) => Promise<GanttRisk> }) | null }): ReactElement;
  StakeholderDialog(p: { data: GanttDataShape; stakeholderId: string; onClose: () => void; edit?: (EditWriter & { onSave: (s: GanttStakeholder, change: { action: string; summary: string; comment: string }) => Promise<GanttStakeholder> }) | null }): ReactElement;
  usePayDraft(data: GanttDataShape, edit?: RateWriter | null): PayDraft;
  PayPeriods(p: PayPeriodsProps): ReactElement;
  ProjectFinanceDialog(p: ProjectFinanceDialogProps): ReactElement;
  BaselineDialog(p: BaselineDialogProps): ReactElement;
  CostDialog(p: CostDialogProps): ReactElement;
  /** A titled card of ListRow rows. */ ListGroup(p: { title: ReactNode; children?: ReactNode }): ReactElement;
  /** A record's problems above its cards: the rule's name, what is wrong. */ WarningList(p: { items: { key: string; title: string; text: ReactNode }[] }): ReactElement | null;
  PointsGroup(p: { data: GanttDataShape; milestone: string; onPoint?: (id: string | null) => void }): ReactElement;
  PointWindow(p: { data: GanttDataShape; milestone: string; id: string | null; edit: any; onBack: () => void; onClose: () => void }): ReactElement;
  MoneyDay(p: { data: GanttDataShape; payment: GanttPayment; read: PaymentRead; onConfirm?: () => void; busy?: boolean; error?: string | null }): ReactElement | null;
  PointsSince(p: { data: GanttDataShape; payment: GanttPayment; was: PointsSeen | null }): ReactElement | null;
  PaymentsBrief(p: { data: GanttDataShape; projects: GanttProject[]; onOpen: (id: string) => void }): ReactElement;
  NAV_SOON_AREA: Record<NavSoon, AccessArea>;
  DifferenceDialog(p: { data: GanttDataShape; diffId: string; rules?: TrustRules; people: { id: string; name: string }[]; onClose: () => void; edit?: (EditWriter & { onSave: (x: SourceDifference, change: { action: string; summary: string; comment: string }) => Promise<unknown> }) | null }): ReactElement;
}

// src/types/workspace.d.ts - the workspace: its setup, versions, sign-in ways, its log, what the host gives the page.

/** G-18 (#289): the host's company sign-in: Vikha's addresses for the provider and its calls. */
export interface SsoHost { acs: string; entityId: string; scimUrl: string; /** The provider's last change. */ last?: { at: string; people: number; added: number; removed: number } | null; onCheck: (metadataUrl: string) => Promise<{ issuer: string; certUntil: IsoDate }>; onTest: () => Promise<{ name: string; email: string }>; /** A new SCIM token, shown once. */ onToken: () => Promise<{ token: string; at: string }> }
/** A workspace's company sign-in as saved with its settings. */
export interface WorkspaceSso { mode: 'off' | 'beside' | 'only'; metadataUrl: string; domains: string; testedAt?: string | null; scim?: { tokenAt?: string | null } }
/** #324: where the workspace's problems go - Vikha's GitHub (the default), a page of its own, its admin's e-mail, or nowhere. */
export interface WorkspaceProblems { to: 'github' | 'link' | 'email' | 'off'; /** `to: link` - the team's own form. */ link?: string; /** `to: email` - the admin's address. */ email?: string }
/** #324: how a person reaches Vikha's developers - the host's addresses; `draft` - words kept for a form. */
export interface FeedbackHost { /** Vikha's repository on GitHub: its bug form, Discussions → Ideas, private vulnerability reporting. */ repo: string; /** The documentation; none - no «Documentation». */ docs?: string | null; /** The address SECURITY.md names. */ securityEmail?: string | null; draft?: { what?: string; should?: string; steps?: string; title?: string; text?: string } | null; /** #338: where problems go, read by the host for every member (a member without the settings' view right too); the viewer's own `workspaceSetup.problems` wins when given. */ problems?: WorkspaceProblems | null }
/** #324: one technical detail of a report, shown with a tick. */
export interface FeedbackDetail { id: 'version' | 'build' | 'date' | 'browser' | 'system' | 'screen' | 'route' | 'code'; value: string }
export interface WorkspaceSetup { /** #427: the team's calendar; `calendar` stays the address of one that is only read. */ teamCalendar?: TeamCalendar | null; /** #425: its changes to its country's public holidays (`holidays`). */ daysOff?: { off: IsoDate[]; own: PublicHoliday[] }; /** #387: its icon, an image address; null - the first letter of its name. */ logo?: string | null; /** #387: its own part of its address, `lumen-works`. */ address?: string; /** #324: where problems go. */ problems?: WorkspaceProblems; /** G-18 (#289): the company's sign-in. */ sso?: WorkspaceSso | null; /** How long the activity log keeps its entries, in days or `forever` (default 365). */ logKeep?: '90' | '365' | '1095' | 'forever'; /** #168: a team's own copy - its own Google OAuth client. */ google?: OwnGoogleClient; /** Slack: the news out (D). */ slack?: WorkspaceSlack; /** #165: the shared mailboxes of projects and campaigns. */ mail?: MailBoxes; /** G-7: whether people may connect their own Fireflies (on by default). */ fireflies?: { on: boolean }; /** The workspace's automations. */ automations?: GanttAutomation[]; /** GitHub: the code behind the tasks (read only). */ github?: { on: boolean; repos: string[]; /** The GitHub accounts it is connected to. */ accounts?: GithubAccount[] }; name: string; source: 'jira' | 'vikha'; jira: { site: string; email: string; /** Only while it is typed. */ token?: string; tokenSet: boolean; /** #410: the day the key ends, as the person said it (Jira does not tell). */ until?: IsoDate | null; /** #410: the projects Vikha reads: all, those that come later too, or their keys. */ projects?: 'all' | string[]; /** Before #410: the one project; still read, never written. */ project?: string | null; /** #410: the Jira accounts of people who are not in the team. */ apart?: string[]; /** #437: what the person said of this Jira: the way (`jira`, `epic` or a field's id), ids left out, ids seen when it was saved, clients, milestones, types kept out of progress. */ way?: string; leftOut?: string[]; known?: string[]; clients?: Record<string, string | null>; milestones?: Record<string, boolean>; /** #445: what a task type means, by its name. */ means?: Record<string, ItemMeans>; /** Switched off: what became of its tasks (Connectors). */ off?: 'hide' | 'archive' | 'copy' | null }; /** A field id; null - no such field; absent - Vikha asked and nobody answered yet. */ fields: { project?: string | null; start?: string | null; due?: string | null; estimate?: string | null }; /** A tracker status → a board column (or `canceled`: not shown). Absent - asked, not answered: its tasks stand in the column of its Jira category and are not counted as done. A workspace with statuses of its own (`work`): the id of one of them. */ statuses: Record<string, string>; /** #241: a tracker's type to the id of the workspace's own. */ types?: Record<string, string>; /** #411: what each Jira resolution says of a closed task. */ resolutions?: Record<string, 'done' | 'canceled'>; team: SetupPerson[]; /** The time-off calendar's iCal address. */ calendar: string; priorities: string; currency: string; tz: string; /** A country code, or `none`. */ holidays: string; /** The workspace's own model key for the meetings' proposals (the key only while typed). */ ai?: WorkspaceAi }
/** A backup just saved: the file's name and what it holds. */
export interface BackupResult { file: string; items: number; payments: number; people: number; at: string }
/** A workspace's company, from its settings; any part may be empty. */
export interface WorkspaceCompany { name: string; logo: string | null; accent: string | null }
/** A workspace the viewer is in (the switcher's rows). */
export interface Workspace { id: string; name: string; logo: string | null; /** #392: its full link, shown without the scheme and copied from its menu; none - no address row. */ url?: string | null; /** The address the viewer signs in with there; null: entered by name, none is shown (#377). */ email: string | null; /** The workspaces of one company and its subsidiaries share it. */ group?: string; /** Something new there. */ attention?: boolean; /** Its sign-in ran out: the row leads to signing in. */ expired?: boolean; /** The viewer's role there: `owner` - one they made. */ role?: AccessRole; /** #388: how many people are in it. */ members?: number; /** When the viewer last signed in there. */ lastIn?: IsoDate | null; /** The name entered on one's own machine, where there is no e-mail. */ person?: string }
/** #388: an invitation to a workspace, not accepted yet. */
export interface WorkspaceInvitation { id: string; name: string; logo?: string | null; by: string; /** The account it went to. */ email?: string | null }
/** A role: only a template of areas (GanttAccess.ROLES); the owner then changes each person's areas and projects. */
/** A Vikha build: the product version (SemVer), the short commit, when it was built, its release notes' address. */
export interface VikhaVersion { current: string; build: string; builtAt: string; notesUrl?: string | null }
/** #265: who is signed in - their account's name, e-mail and photo (null: none; initials then). */
export interface SignedInAccount { name: string; /** Null: entered by name, no address of their own - none is shown (#377). */ email: string | null; picture: string | null }
/** One way a copy offers to sign in; a new way is one more entry. `google`: a copy on the internet; `name`: a copy on the person's own machine (#238). */
export type SignInWay = { id: 'google'; onStart: () => Promise<unknown> | void } | { id: 'name'; onEnter: (who: { name: string }) => Promise<unknown> };
/** #266: the answer to a workspace's delete: done, or refused with the server's reason (a rejection means the same). */
export type WorkspaceDeleteResult = { ok: true } | { ok: false; error: string };
/** #389: a workspace open to the domain of the account's address, not joined yet. */
export interface OpenWorkspace { id: string; name: string; logo?: string | null; domain: string; members?: number }
/** The steps of making a workspace (#386). */
export type WorkspaceStep = 'company' | 'you' | 'start' | 'team';
/** #394: a document of the hosted Vikha; `changed`: a new version of one agreed to before. */
export interface TermsDocument { id: 'terms' | 'privacy' | 'cookies'; url: string; /** The day it is in force from. */ version: IsoDate; changed?: boolean }
/** #394: whether the viewer gets Vikha's news by e-mail. */
export interface NewsChoice { on: boolean; onSave: (on: boolean) => Promise<unknown> }
export interface NewWorkspace { name: string; address: string; person: PersonFace | null; start: 'example' | 'empty' }
/** The switcher's props as AppSidebar and GanttApp take them. */
export interface WorkspaceHostProps { workspaces?: Workspace[]; workspace?: string; switching?: string | null; onWorkspace?: (id: string) => void; /** «New workspace»: the host opens its page of WorkspaceSteps (#386). */ onAddWorkspace?: () => void; onSignIn?: (id: string) => void }
/** The table of date changes. */
/** The viewer's settings, kept in this browser. */
export interface GanttSettingsShape { /** The age in hours from which the data is stale: the strip shows (#455). */ staleHours?: number; /** The viewer's own: per side-menu entry, `always` (default), `news` or `hide` (E). */ navShow?: Partial<Record<View | NavSoon, 'always' | 'news' | 'hide'>>; /** The viewer's own: an entry's news as a number (default) or a dot. */ navBadge?: 'count' | 'dot'; /** The side menu's folded groups; the viewer's own. */ navFolded?: NavDomain[]; /** The viewer's own (this browser). */ lang: Lang; /** The viewer's own (this browser). */ theme: 'light' | 'dark' | 'system'; /** 1-20 working days, default 3. */ blockedLimit: number; /** The share (%) of a salary's available hours its month must log (hoursMissing). */ hoursMissing: number; /** The workspace's chain rules (GanttChains); 2-20 changes, default 3. */ chainRoot: ChainRules['chainRoot']; newWork: ChainRules['newWork']; clientHours: ChainRules['clientHours']; chainWarn: number; /** 1-26 weeks, default 6. */ horizonWeeks: number; /** Weekends on the day scale: shown (default), hidden, or only those with hours logged. */ weekends: 'show' | 'hide' | 'logged'; /** What the task board may do to Jira: `read` (default) or `both` - a Jira card carried between columns changes its Jira status. Shared. */ jiraSync: 'read' | 'both'; /** Months without payments in the Payments view, default `show`. */ emptyMonths: 'show' | 'hide'; /** Projects switched off by hand (ids); their rows, problems and filter entries go. */ hiddenProjects: string[]; /** Projects with no open work, default `show`. */ emptyProjects: 'show' | 'hide'; /** Hidden projects' payments in the Payments totals: `count` (default, a receivable stays one) or `skip`. A person's load always counts every project. */ hiddenMoney: 'count' | 'skip'; /** People switched off by hand (ids): out of People, the person filter, the load and the people rules; their items and names in the history stay. */ hiddenPeople: string[]; /** People's ids in the order dragged in Settings: People and the person filter follow it. */ peopleOrder: string[]; /** A project's priority set in Settings: 1…100 (100 first), no two alike; 0 = no priority yet (any number of projects; they come after the ranked ones, by name); else the plan's own. */ priorities: Record<string, number>; /** A project's mode set here: `{id: 'dated' | 'ongoing'}`; one not named keeps the plan's. */ deadlines: Record<string, 'dated' | 'ongoing'>; /** Per person, set in Settings: `hours` a month (0…300), their load's norm, else the bot's weekly norm; `rate` an hour in the reporting currency (0…1000), else the plan's own. */ people: Record<string, { hours?: number }>; /** A week's load below this % of its norm is underload (0…95, default 70). */ loadUnder: number; /** Above this % it is overload and an overNorm problem (100…200, default 100). */ loadOver: number; /** The viewer's own: the chart list's name column in px (200…720), null for the design's. */ labelW: number | null; /** The viewer's own: the list's figure columns' widths by key, 56…240 px. */ colW: Record<string, number>; /** The viewer's own: the open side menu's width in px (side-w-min…side-w-max), null for the design's. */ sideW: number | null; /** The viewer's own: the widths panes were dragged to (Meetings' list and proposals). */ panes: { meetList?: number; meetProps?: number }; /** The viewer's own: the side menu folded to its icons (default false). */ rail: boolean; /** The viewer's own: the views' summary shown (default true). */ summary: boolean; /** The viewer's own: the task board's folded lanes by lane kind. */ boardFolded: { project: string[]; person: string[]; priority: string[]; due?: string[] }; /** The viewer's own time zone (IANA), null - their card's, else the workspace's. */ tz: string | null; /** The viewer's own status digest (J): their projects' reports in one letter. */ digest: 'off' | 'daily' | 'weekly'; /** The viewer's own: the task board's folded columns. */ boardCols: string[]; /** The viewer's own: the board's column open on a phone (#421). */ boardCol?: string | null; /** The viewer's own: the board's «Backlog» column shown (default false: hidden). */ boardBacklog: boolean; /** The viewer's own: every card's sub-tasks open (default false). */ boardSubs: boolean; /** The viewer's own: how deep the Project view opens (default `milestones`). */ depth: 'milestones' | 'items' | 'subtasks'; /** The viewer's own order of Jira cards in the board's cells (never written to Jira). */ jiraRank: Record<string, number> }
/** Settings in the side panel. */
/** A browser a person is signed in with (#399); `lastAt` in the viewer's zone, `YYYY-MM-DDTHH:MM`; `here` - this one. */
export interface SignInPlace { id: string; browser: string; system: string; lastAt: string; here?: boolean }
/** Where a record or a document is drawn (#433): `page` - a page beside the side menu with the way back to `back`; `onPage` - a window that can become a page. */
export interface WindowPlace { href?: string | null; page?: boolean; back?: string; onPage?: () => void }
/** What was typed on the open page and not saved: leaving it asks first (#433). */
export interface UnsavedPage { touched: { current: boolean }; fns: Set<() => boolean>; asking: boolean; stay: () => void; go: () => void }
export type SetupList = 'projects' | 'people';
/** A thread of the in-app assistant: the model API's messages, kept per person and folder (GanttAssistant). */
/** One entry of the activity log: who did what, when, to what, with before and after. */
interface ActivityLogEntry { id: string; at: string; kind: 'data' | 'agent' | 'access' | 'settings' | 'sync' | 'system' | 'error'; level: 'info' | 'warn' | 'error'; by: string | null; agent?: { name: string; client?: string; chat?: string; chatTitle?: string; tool?: string } | null; confirmedBy?: { person: string; at: string } | null; project?: string | null; space?: string | null; object?: { type: string; key?: string; title: string } | null; action: string; changes?: { field: string; type?: string; from: unknown; to: unknown; closed?: boolean }[]; result?: Record<string, number> | null; why?: string | null; code?: string | null; group?: string | null; security?: boolean; undone?: boolean }
/** The activity log's filters, kept in the address's `log=`. */
interface ActivityFilters { period: string; who: string[]; kind: string[]; project: string[]; level: 'all' | 'warn' | 'error'; q: string; quick: 'mine' | 'agents' | 'errors' | null }
/** The workspace's Slack (D): where the news goes. */
/** #168: a team's own Google OAuth client (the secret only while typed). */
export interface OwnGoogleClient { audience: 'internal' | 'testing' | 'external'; clientId: string; secret?: string; secretSet: boolean; ok: { project: string } | null }
/** #172, #173: a team's own Slack app for one Slack workspace, approved by its admin (secrets only while typed). */
export interface OwnSlackApp { clientId: string; secret?: string; signing?: string; secretSet: boolean; admin: boolean; ok: { team: string } | null }
/** #175: the viewer's own sign-in to each connected Slack. */
export interface SlackMe { spaces: { id: string; team: string; approved: boolean; client: boolean; me: { name: string } | null }[] }
/** #168, #172: a team's own copy - where Google and Slack send a person back, and the host's checks of its apps. */
export interface OwnApps { googleRedirect: string; slackRedirect: string; onTestGoogle: (c: { clientId: string; secret?: string; audience: OwnGoogleClient['audience'] }) => Promise<{ project: string }>; onTestSlack: (c: { clientId: string; secret?: string; signing?: string }) => Promise<{ team: string }> }
export interface WorkspaceSlack { /** #172: the team's own app for this Slack. */ app?: OwnSlackApp | null; on: boolean; team?: string; channel?: string; channels?: string[]; /** A project's own channel by its id; none - the workspace's. */ projects?: Record<string, string | null>; reports?: boolean; alerts?: 'off' | 'important' | 'all'; agent?: boolean; /** #166: the channels the assistant and the team's agents may read (only on the workspace's key). */ read?: string[]; /** #166: other Slack workspaces (a client's, a partner's), each with its project, channels and its admin's consent. */ others?: { team: string; project: string | null; read: string[]; consent: boolean; app?: OwnSlackApp | null }[] }
/** #165: a Google mailbox Vikha reads: a person's own, or the workspace's tied to a project and maybe a campaign. */
export interface MailBox { address: string; at?: string | null; project?: string; campaign?: string | null }
/** #165: a list of mailboxes (a person's own, or the workspace's shared ones). */
export interface MailBoxes { boxes: MailBox[] }
export type SettingsTab = 'app' | 'menu' | 'connections';
/** The gear in a list's corner (Portfolio, Project, Payments: the projects; People: the people). */
export interface SetupProp { onSetup?: (() => void) | null }
/** A copy of Vikha a team runs on its own machine: how it updates and where an update stands (UpdateRows in Settings). */
/** #232: one way to support Vikha's author: the coin, its network and the wallet address (USDT, TRC20, T…). */
export interface VikhaSupport { coin: string; network: string; address: string }
/** CopyButton's props: the text to copy, the button's words (default «Copy»). */
export interface LandingAct { label: string; icon?: string; onClick: () => void }
export interface VikhaUpdateInfo {
  /** `button` - the update service is installed: «Update to …»; `command` - it is not: «Updated by command» and the guide. Absent - no «Updates» at all (a hosted Vikha). */
  by?: 'button' | 'command';
  /** The newest release; null, or the running one, when none is newer. */
  latest?: { version: string; notesUrl?: string | null; /** It needs a person's steps; never installed at night; «What to do» opens its notes. */ manual?: boolean } | null;
  /** Night updates (`by: 'button'`). `locked` - the copy's own file sets them, `on` its value (the switch shown disabled); otherwise the shared setting `autoUpdate` says. `last` - the last night update: the version and when (ISO). #216: `missed` - the version a night should have installed and did not (the machine was off or asleep); null when none was missed. */
  night?: { locked?: boolean; on?: boolean; last?: { version: string; at: string } | null; missed?: string | null } | null;
  /** #374: which versions this copy takes: `stable` - releases, `edge` - every change on main. `locked` - the copy's own file sets it (said, not offered); `by`, `at` - the name of who chose it and when (ISO). Absent - no «Update channel». An Edge build's version, here and in `current`, is its tag `edge-<short commit>`; the page says «Edge (3f9a1c2)». */
  channel?: { value: 'stable' | 'edge'; locked?: boolean; by?: string | null; at?: string | null } | null;
  /** The guide to updating by command (`by: 'command'`). */
  guideUrl?: string | null;
  /** The run: a step while it runs (the page shows it until it reloads), then how it ended. Null - none running or just ended. */
  update?: { step: 'backup' | 'download' | 'restart'; /** The version it goes to. */ version: string }
    | { outcome: 'done'; /** The version before. */ from: string }
    | { outcome: 'rolledBack'; /** The version it tried; `current` is back. */ version: string }
    | null;
}

/** What `window.Vikha` holds of it. */
export interface VikhaKit {
  /** A workspace's own part of its address (#386): made from a name, and what is wrong with one (a key of i18n.js). */ GanttAddress: { MAX: number; from(name: string): string; problem(address: string): string | null };
  GanttActivity: { KINDS: ActivityLogEntry['kind'][]; LEVELS: ActivityLogEntry['level'][]; LEVEL_PICKS: ActivityFilters['level'][]; PERIODS: string[]; QUICK: NonNullable<ActivityFilters['quick']>[]; RETENTION: string[]; RETENTION_DEFAULT: string; EXPORT_MAX: number; FILTERS: ActivityFilters; seesAll(m: WorkspaceMember | null): boolean; visible(entries: ActivityLogEntry[], viewer: string | null, m: WorkspaceMember | null, spaces?: TaskSpace[] | null): ActivityLogEntry[]; filter(entries: ActivityLogEntry[], f: ActivityFilters, today: IsoDate, viewer: string | null): ActivityLogEntry[]; changed(f: ActivityFilters): boolean; days(list: ActivityLogEntry[]): { day: IsoDate; rows: { id: string; entries: ActivityLogEntry[] }[] }[]; related(entries: ActivityLogEntry[], e: ActivityLogEntry | null): ActivityLogEntry[]; undoable(e: ActivityLogEntry | null): boolean; encode(f: ActivityFilters, at: string | null): string; decode(s: string | null): { filters: ActivityFilters; at: string | null }; csv(list: ActivityLogEntry[], nameOf: (id: string) => string): string; dayOf(e: ActivityLogEntry): IsoDate };
  GanttSetup: { /** #435: the services that are on, in the order of «Connections». */ connected(ws: Partial<WorkspaceSetup>): string[]; SOURCES: ('jira' | 'vikha')[]; STEPS: string[]; SKIPPABLE: string[]; FIELDS: { key: string; kind: string }[]; CURRENCIES: string[]; COUNTRIES: string[]; steps(source: string): string[]; blank(): WorkspaceSetup; noSecrets(ws: WorkspaceSetup, kept?: boolean): WorkspaceSetup; guessField(fields: TrackerMeta['fields'], key: string): string | null; fieldFits(fields: TrackerMeta['fields'], key: string): NonNullable<TrackerMeta['fields']>; guessResolution(name: string): 'done' | 'canceled' | null; meaningOf(ws: Partial<WorkspaceSetup>, status: { name: string; category?: string }, resolution?: string | null, work?: WorkLists | null): GanttTask['status'] | 'canceled'; guessColumn(status: { name: string; category?: string }): GanttTask['status']; columnSure(status: { name: string; category?: string }): boolean; projectsOf(ws: WorkspaceSetup): 'all' | string[]; accountKey(account: { id?: string; email: string | null }): string; matched(ws: WorkspaceSetup, meta?: TrackerMeta | null): Record<'fields' | 'statuses' | 'people', { total: number; ask: string[] }>; mapStatuses(statuses: TrackerMeta['statuses'], chosen?: Record<string, string>, work?: WorkLists | null): Record<string, GanttTask['status']>; linkAccounts(person: SetupPerson, found: NonNullable<TrackerMeta['people']>): { jira: string | null; calendar: string | null; signIn: string | null }; unlinked(team: SetupPerson[], found: NonNullable<TrackerMeta['people']>, place: 'jira' | 'calendar' | 'signIn'): { id?: string; email: string | null; name: string }[]; missing(ws: WorkspaceSetup): Record<string, boolean>; withGuesses(ws: WorkspaceSetup, meta?: TrackerMeta | null, work?: WorkLists | null): WorkspaceSetup; jiraOff(ws: WorkspaceSetup | null): 'hide' | 'archive' | 'copy' | null; applySource<T extends { items: unknown[] }>(data: T, ws: WorkspaceSetup | null): T & { jiraReadOnly?: boolean } };
  /** The viewer's settings: bounds, defaults, read and kept in this browser. */
      GanttSettings: { DEFAULTS: GanttSettingsShape; BOUNDS: { blockedLimit: [number, number]; hoursMissing: [number, number]; horizonWeeks: [number, number]; hoursMonth: [number, number]; loadUnder: [number, number]; loadOver: [number, number]; labelW: [number, number]; colW: [number, number]; sideW: [number, number] }; /** `lang`, `theme`, `labelW`, `colW`, `sideW`, `rail`, `summary`: always this browser's. */ PERSONAL: string[]; clamp(s: Partial<GanttSettingsShape>): GanttSettingsShape; load(): GanttSettingsShape; save(s: Partial<GanttSettingsShape>): void; personal(s: GanttSettingsShape): Pick<GanttSettingsShape, 'lang' | 'theme'>; shared(s: GanttSettingsShape): Omit<GanttSettingsShape, 'lang' | 'theme'> };
}

declare global {
  interface Window {
    /** The design system: every component, the sample data and the rules. */
    Vikha: VikhaKit;
  }
}
