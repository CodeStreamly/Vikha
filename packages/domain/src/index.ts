// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The types and rules the server and the page share: the plan's shapes, money, a person's load, a payment's expected
 * day, earned value, the critical path, what is overdue, the plan's problems, who a plan names, a filtered plan, a
 * workspace's statuses, types and priorities, what a role opens and who may give it, a task kept in Vikha, the day a
 * task's work began, the links between tasks, product versions, the page a sign-in comes back to, steps run one after
 * another and a value as text to compare.
 */
export {
  decimal,
  major,
  money,
  moneyFromDecimal,
  moneyOf,
  roundHalfEven,
  type Money,
  type RateSource,
} from './money.ts';
export { addDays, dayNumber, isoDay } from './days.ts';
export type * from './answers.ts';
export { canonical } from './canonical.ts';
export { criticalPathOf } from './criticalPath.ts';
export { earnedFiguresOf, type EarnedFigures } from './earnedFigures.ts';
export type { ValueScope } from './earnedWork.ts';
export { loadOf, overCapacity, type LoadRules, type LoadTone, type OverCapacity, type WeekLoad } from './load.ts';
export { leaveYearsOf, type LeaveYear } from './leaveDays.ts';
export { loadRulesOf } from './loadRules.ts';
export { HOLIDAY_COUNTRIES, NO_HOLIDAYS } from './holidays.ts';
export type { PublicHoliday, PublicHolidays, WorkspaceHolidays } from './holidays.ts';
export { isOverdue, overdueSince } from './overdue.ts';
export { expectedDue, isPaid, lateSince, type DueBasis, type ExpectedDue } from './paymentDue.ts';
export { AMOUNT_WHYS, isExpected, OUT_KINDS } from './unsettled.ts';
export type * from './unsettled.ts';
export { authorsIn, peopleHolding, withAuthors } from './peopleNamed.ts';
export type * from './agentKey.ts';
export type * from './charter.ts';
export { NO_SECRET_KEPT, TRIAL_FAILURES } from './copySignIn.ts';
export type * from './copySignIn.ts';
export { COST_CATEGORIES, COST_KINDS } from './cost.ts';
export type * from './cost.ts';
export { ITEM_MARKS } from './decisions.ts';
export type * from './decisions.ts';
export type * from './exported.ts';
export type * from './history.ts';
export type * from './links.ts';
export { LINK_KINDS, linkKindOf, linkNote, linkSaid, type ReadyLinkKind } from './linkKinds.ts';
export { linkCircle, linkRefusal, linkTwice, takesLinks } from './linkRefusal.ts';
export type { AskedLink, LinkRefusal, LinkRights } from './linkRefusal.ts';
export { holdsOf, isLinkOpen, isOver, keysAfter, keysBefore, linksAmong, linksIn, waitsOf } from './planLinks.ts';
export type { HeldEnds, LinkedItem, LinkedPlan, LinkSeen, PlanLinks, ReadLink } from './planLinks.ts';
export type * from './plan.ts';
export { AGREEMENT_FIELDS, CONTRACT_KINDS } from './personCard.ts';
export type * from './personCard.ts';
export { PROBLEM_RULES, type Problem, type ProblemRule } from './problem.ts';
export { keptProblems } from './problemFilter.ts';
export { problemsOf } from './problems.ts';
export { itemByKey } from './planFacts.ts';
export { areaOfRule, dismissalsOf, factsOfProblem, openProblems } from './problemDecisions.ts';
export { problemSettingsOf } from './problemSettings.ts';
export * from './planSync.ts';
export type * from './project.ts';
export { taskPlacesOf, type TaskPlaces } from './taskPlaces.ts';
export { filterPlan, isFiltering, type LeftOut, type PlanFilter } from './planFilter.ts';
export { FOR_CLIENTS, MINE, ROLE_KINDS, ROLES_READY } from './roleKinds.ts';
export type * from './roleKinds.ts';
export { isReadyRole, readyRole, roleBy, roleDiff, roleMark, roleRow, roleSettled, rolesOf } from './roles.ts';
export type * from './roles.ts';
export {
  AREAS_BY_HAND,
  everyProject,
  isClientMember,
  PROJECT_TO_COME,
  rolesKept,
  spaceTold,
  workspaceMember,
} from './memberRoles.ts';
export type * from './memberRoles.ts';
export { gives, may, peopleFor, projectsFor, seesProjectByRoles, type RightSource } from './rights.ts';
export { adds, assigns, beyond, changesRole, type RoleLack } from './rolesGiven.ts';
export { memberBack, memberGiven, memberMoved } from './membersKept.ts';
export { alters, passes, removes, type AccessFinding } from './rolesPassed.ts';
export type * from './settings.ts';
export type * from './teamCalendar.ts';
export { Serial, SharedStep } from './serial.ts';
export { isTaken, TIME_OFF_ACTIONS, TIME_OFF_KINDS, TIME_OFF_LINE_KINDS, TIME_OFF_STATES } from './timeOff.ts';
export type * from './timeOff.ts';
export { CONSENT_PAGE, isPageKept, isViewNamed } from './signInPages.ts';
export { LAST_RELEASE } from './release.ts';
export { compareVersions, developmentOf, isNewer, isRelease, isVersion, newestRelease } from './semver.ts';
export { keyFrom, latinIn } from './projectKey.ts';
export type * from './updates.ts';
export type * from './access.ts';
export { askedOf, FIXED_PARTS, USUAL_AI, USUAL_PROBLEMS } from './workspace.ts';
export type * from './task.ts';
export { dayBegan, isOfWork, isUnbegun, type StatusMove, type WorkKnown } from './taskDays.ts';
export { isUnbegunNow, workBegan, type WorkStanding } from './workBegan.ts';
export { commonSpelling, labelsInUse, labelsKept } from './taskLabels.ts';
export {
  drawnMeaning,
  drawnType,
  EMPTY_TASK,
  hoursLeft,
  isEstimateFixed,
  TASK_FIELDS,
  taskChanged,
  taskKept,
  taskProblems,
  type MeaningDrawn,
  type TaskProblem,
  type TaskWrong,
} from './taskRules.ts';
export { PRIORITY_COLORS } from './priorities.ts';
export type * from './priorities.ts';
export {
  choiceProblem,
  choiceTrimmed,
  choiceWithout,
  fitPriority,
  nearPriority,
  prioritiesOrdered,
  prioritiesThere,
  priorityOf,
  priorityProblem,
  priorityWith,
  priorityWithout,
  priorityWord,
  USUAL_PRIORITIES,
  type ChoiceProblem,
  type PriorityProblem,
} from './priorityRules.ts';
export { WORK_LEVELS, WORK_MEANINGS } from './work.ts';
export type * from './work.ts';
export {
  compared,
  meaningStuck,
  removalStuck,
  removalTargets,
  STATUS_MEANS,
  TASK_STATUSES,
  trimmedWork,
  USUAL_WORK,
  workInOrder,
  workProblem,
  workWith,
  workWithout,
  type WorkProblem,
  type WorkStuck,
} from './workRules.ts';
export type * from './workspace.ts';
export {
  oneProject,
  projectsIn,
  projectsText,
  type TrackerAsked,
  type TrackerProjects,
  type TrackerListed,
  type TrackerProjectListed,
  type TrackerSeen,
} from './trackerProjects.ts';
