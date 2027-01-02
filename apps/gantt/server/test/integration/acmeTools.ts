// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every tool Acme's agent calls, by name and with what it sends, while Quillbrook sits beside it (`acmeCalls.ts` calls
 * them): each aims at the ids both workspaces hold.
 */
import { makeAgentCost, makeAgentReceipt } from '../factories.ts';
import { makePaymentSent } from '../openPayments.ts';
import { FIRST_ID } from '../timeOff.ts';

/** A tool's name and what it is called with. */
type ToolCall = readonly [string, Readonly<Record<string, unknown>>];

/** The tools of the statuses and types: each list read, given an entry, that renamed and removed. */
function workCalls(): ToolCall[] {
  const why = { by: 'dev-1', comment: 'agreed' };
  return [
    ['read_statuses_and_types', {}],
    ['add_status', { name: 'On hold', means: 'waiting', ...why }],
    ['change_status', { status: 'On hold', name: 'Parked', ...why }],
    ['remove_status', { status: 'Parked', ...why }],
    ['add_type', { name: 'Shoot', level: 'task', statuses: null, ...why }],
    ['change_type', { type: 'Shoot', name: 'Filming', ...why }],
    ['remove_type', { type: 'Filming', ...why }],
  ];
}

/** The tools of the priorities: one added, renamed, put first, its tasks read and it removed, and «Harbor» given two. */
function priorityCalls(): ToolCall[] {
  const why = { by: 'dev-1', comment: 'agreed' };
  const moves = [{ from: 'normal', to: 'low' }];
  return [
    ['add_priority', { name: 'Critical', color: 'red', ...why }],
    ['change_priority', { priority: 'Critical', name: 'Urgent', ...why }],
    ['order_priorities', { order: ['Urgent'], ...why }],
    ['read_tasks_having', { list: 'priorities', entry: 'Urgent' }],
    ['remove_priority', { priority: 'Urgent', ...why }],
    ['choose_priorities', { project: 'Harbor', priorities: ['high', 'low'], moves, ...why }],
  ];
}

/**
 * The tools of the projects and tasks kept in Vikha: a project made, the tracker's to pick from, the website coded anew, a task made, and the first
 * one found, read, changed and commented on.
 */
function projectCalls(): ToolCall[] {
  const [task, by] = ['WORK-1', 'dev-1'];
  return [
    ['create_project', { name: 'Pier', by, comment: 'agreed' }],
    ['read_tracker_projects', {}],
    ['change_project', { project: 'acmewebsite', code: 'STORE', by, comment: 'agreed' }],
    ['find_tasks', { words: task }],
    ['read_task', { task }],
    ['create_task', { title: 'Cart', project: 'Harbor', by, comment: 'agreed' }],
    ['change_task', { task, status: 'In Progress', by, comment: 'agreed' }],
    ['comment_task', { task, text: 'Started', by }],
  ];
}

/** The tools of the people: a card, a day off asked for, and one that is not there changed, decided on and taken back. */
function peopleCalls(): ToolCall[] {
  const [timeOff, why] = [FIRST_ID, { by: 'dev-1', comment: 'agreed' }];
  return [
    ['change_person', { person: 'dev-1', role: 'Lead', ...why }],
    ['add_time_off', { person: 'dev-1', from: '2026-12-21', ...why }],
    ['change_time_off', { timeOff, note: 'Trip', ...why }],
    ['decide_time_off', { timeOff, decision: 'approve', ...why }],
    ['withdraw_time_off', { timeOff, ...why }],
  ];
}

/**
 * The tools of the money: a receipt and a procurement recorded, each changed, removed and brought back, a payment's
 * terms changed and put back, and money that is not late said not to have come.
 */
function moneyCalls(): ToolCall[] {
  const [payment, cost, why] = ['PL-1', 'CO-001', { by: 'dev-1', comment: 'agreed' }];
  const receipt = { date: '2026-12-02', amount: 100 };
  return [
    ['record_receipt', { ...makeAgentReceipt() }],
    ['change_receipt', { payment, receipt, amount: 100, ...why }],
    ['remove_receipt', { payment, receipt, ...why }],
    ['restore_receipt', { payment, ...why }],
    ['change_payment', { payment, title: 'Kick-off', ...why }],
    ['restore_payment', { payment, step: 0, ...why }],
    ['say_money_not_come', { payment, ...why }],
    ['add_payment', { ...makePaymentSent(), ...why }],
    ['take_out_payment', { payment: 'PL-3', kind: 'wontCome', ...why }],
    ['record_cost', { ...makeAgentCost() }],
    ['change_cost', { cost, note: 'Agreed', ...why }],
    ['remove_cost', { cost, ...why }],
    ['restore_cost', { cost, ...why }],
  ];
}

/** Each tool an agent calls, by name, with what it sends. */
export function toolCalls(): ToolCall[] {
  return [
    ['read_workspaces', {}],
    ['read_plan', {}],
    ['read_payments', {}],
    ['read_costs', {}],
    ['read_people', {}],
    ['read_rate', { date: '2026-12-02', currency: 'EUR' }],
    ['read_updates', {}],
    ['refresh_plan', {}],
    ['read_tracker_match', {}],
    ['match_tracker_person', { person: null, comment: '' }],
    ...moneyCalls(),
    ['switch_check', { rule: 'overdue', project: null, to: 'off', by: 'dev-1', comment: 'agreed' }],
    ['dismiss_problem', { problem: 'overdue:NO-1', by: 'dev-1', comment: 'agreed' }],
    ['mark_task', { task: 'AC-3', mark: 'shared', by: 'dev-1', comment: 'agreed' }],
    ...workCalls(),
    ...priorityCalls(),
    ...projectCalls(),
    ...peopleCalls(),
    ['save_copy', { of: 'workspace' }],
    ['start_update', { version: '9.9.9' }],
    ['delete_workspace', {}],
  ];
}
