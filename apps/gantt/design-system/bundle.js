/* @ds-bundle: {"format":4,"namespace":"ConeRedGantt","components":[{"name":"Avatar"},{"name":"Button"},{"name":"Counter"},{"name":"DateField"},{"name":"FilterChip"},{"name":"Icon"},{"name":"IconButton"},{"name":"InfoTip"},{"name":"NumberInput"},{"name":"SearchField"},{"name":"Skel"},{"name":"StatusPill"},{"name":"Tag"},{"name":"TextInput"},{"name":"Toggle"},{"name":"ChangeLog"},{"name":"ChartSkeleton"},{"name":"DependencyLayer"},{"name":"GanttBar"},{"name":"LoadStrip"},{"name":"Milestone"},{"name":"MonthTable"},{"name":"NonWorkingDays"},{"name":"PaymentMarker"},{"name":"Pref"},{"name":"Segmented"},{"name":"Select"},{"name":"StateView"},{"name":"StatusStrip"},{"name":"Stepper"},{"name":"SummaryBar"},{"name":"TimeScale"},{"name":"Toast"},{"name":"TodayLine"},{"name":"TrendChart"},{"name":"AppSidebar"},{"name":"BaselineDialog"},{"name":"ChangesList"},{"name":"CompareBar"},{"name":"CostDialog"},{"name":"Dialog"},{"name":"EvmCard"},{"name":"FilterBar"},{"name":"GanttGrid"},{"name":"ItemDialog"},{"name":"Legend"},{"name":"PaymentDialog"},{"name":"PeopleSetupDialog"},{"name":"ProblemsDialog"},{"name":"ProjectFinanceDialog"},{"name":"ProjectsSetupDialog"},{"name":"SettingsDialog"},{"name":"UnplacedDialog"},{"name":"ChangesView"},{"name":"CostsView"},{"name":"FinanceView"},{"name":"GanttApp"},{"name":"PaymentsView"},{"name":"PeopleView"},{"name":"PortfolioView"},{"name":"ProjectView"}]} */
/* CONE RED Gantt - the design system in one file. Compiled from project/src (sections marked `// src/<path>`). */
(function () {
'use strict';
const NS = {};

// src/data/dates.js
/**
 * Calendar arithmetic every chart part shares; the words for dates live in i18n.js.
 *
 * @remarks
 * Dates are ISO day strings ('2026-12-01') in Kyiv time; a day is the unit of the chart. Day numbers count from
 * 1970-01-01 so two dates subtract to a whole number of days. Weeks start on Monday; Saturday and Sunday are the
 * shaded days.
 * @module
 */

/**
 * The day number of an ISO date, counted from 1970-01-01.
 *
 * @remarks
 * A missing date gives `null`, so a caller can tell «no date» from «day zero».
 */
function dayNum(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/** The ISO date of a day number. */
function isoOf(n) {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

/** The ISO date `days` after `iso` (negative goes back). */
function addDays(iso, days) {
  return isoOf(dayNum(iso) + days);
}

/** Day of the week of a day number: 0 Monday … 6 Sunday. */
function weekday(n) {
  return (((n + 3) % 7) + 7) % 7;
}

/** True on Saturday and Sunday: the shaded days of the Kyiv calendar. */
function isWeekend(n) {
  return weekday(n) >= 5;
}

/** The Monday on or before a day number. */
function mondayOf(n) {
  return n - weekday(n);
}

/** Working days from `a` to `b`, both included; weekends do not count. */
function workingDays(a, b) {
  let c = 0;
  for (let n = a; n <= b; n++) if (!isWeekend(n)) c++;
  return c;
}

/** A time of day from an ISO date-time: «14:30». */
function fmtTime(isoDateTime) {
  return isoDateTime.slice(11, 16);
}

/** The date helpers as one namespace on `window.ConeRedGantt`: day numbers, ISO dates, weekdays and working days. */
const GanttDates = { dayNum, isoOf, addDays, weekday, isWeekend, mondayOf, workingDays, fmtTime };
NS.GanttDates = GanttDates;

// src/data/i18n.js
/**
 * Every word the page shows, in Russian (the default) and English, and the formats for dates, days, hours and money.
 *
 * @remarks
 * Language. Russian is the interface's language; English is a switch (Settings → «Язык», kept in this browser).
 * Jira's own words stay as Jira has them: keys (`CR-117`), item titles, the «— LOE» and «— Meetings» names; Jira
 * statuses are shown in the page's language («В работе» / «In Progress»). Names keep the spelling Jira and
 * Confluence give them («Granat», «Dialog — Website», «Nijat Mammadov»), in Latin inside Russian text too.
 *
 * Words. Plain words, sentence case («Только проблемы», never all caps). A warning names the item, the date and the
 * rule it breaks («Срок вт 8 дек — позже вехи «Дизайн» (пт 4 дек)»), never «Ошибка в данных». Buttons are verbs
 * («Обновить», «Сравнить», «Открыть в Jira», «Сбросить фильтры», «Попробовать снова»). A gap is named in the label
 * column or the item's window («без срока: 2», «Нет оценки», «Нет исполнителя»), never written over the timeline, and never a
 * dash where a word is due. No exclamation marks, no jokes.
 * Russian «ёлочки» around names, English “curly quotes”; the em dash between clauses; «ё» where it belongs.
 * Plurals: `plural(n, {ru: [one, few, many], en: [one, other]})` - «1 веха, 2 вехи, 5 вех».
 *
 * Formats (each follows the page's language):
 *
 * | Value | Russian | English | Where |
 * | --- | --- | --- | --- |
 * | `fmtDate` | ср 2 дек | Wed 2 Dec | rows, panels; `{year}` adds the year, `{short}` drops the weekday |
 * | `fmtWeek` | 1–7 дек, 30 ноя – 6 дек | 1–7 Dec | a week column on the week zoom: the whole range, never only its Monday |
 * | `fmtMonth` | Декабрь 2026 | Dec 2026 | the scale's top tier; `short`: the standalone «май» (not the «мая» of a date) |
 * | `fmtMonthText` | декабрь 2026 | December 2026 | a month inside a sentence, lowercase in Russian |
 * | `dayLetter` | пн | Mo | under a date on the day scale; lowercase in Russian |
 * | `fmtShift` | +3 дн., −1 дн. | +3 d | a mark on the chart; a true minus sign |
 * | `fmtDays` | 15 дней | 15 days | inside a sentence, in full |
 * | `fmtHours` | 12 ч, 7,5 ч | 12 h, 7.5 h | one decimal at most |
 * | `fmtMoney` | 12 000 € | €12,000 | amount with its currency, no decimals; `{compact}`: «18 тыс. $» / «$18K»; `{exact}`: cents when it has them («4 985,50 €», the payment panel) |
 * | a time | 14:30 | 14:30 | 24-hour, Kyiv time («Jira на 14:30») |
 *
 * Money appears only on payments (coins, the Payments view and its month table, the payment window), procurements
 * (the Закупки view and its window) and «Финансы» (the P&L, pay, budgets), never converted silently: a total across
 * currencies says it is in the reporting currency at the planning rates. Pay appears only in «Финансы».
 * Numbers in tables use the mono face with tabular figures (`.cr-num`).
 *
 * @invariant No component writes a visible word of its own: it asks `useI18n().t(key)`, so switching the language
 * changes the whole page at once and a missing translation shows as its key, never as the other language.
 * @invariant The language travels through React context, never a module variable: two pages (or a page and a card)
 * on one screen can each speak their own language.
 * @module
 */

/** The page's words in Russian (the default) and English, and `make(lang)` that turns them into one language. */
const GanttI18n = (function () {
  const S = {
    ru: {
      'brand.product': 'Гант',
      'view.label': 'Вид', 'view.portfolio': 'Портфель', 'view.project': 'Проект', 'view.people': 'Люди', 'view.changes': 'Изменения', 'view.payments': 'Оплаты',
      'form.optional': 'необязательно', 'form.pickDate': 'Выберите дату', 'form.prevMonth': 'Предыдущий месяц', 'form.nextMonth': 'Следующий месяц', 'form.today': 'Сегодня',
      'form.comment': 'Комментарий', 'form.commentHint': 'Зачем изменение — останется в истории.', 'form.author': 'Кто вносит', 'form.authorPick': 'Выберите себя',
      'form.save': 'Сохранить', 'form.cancel': 'Отмена', 'form.delete': 'Удалить',
      'form.failed': 'Не сохранилось: {why}. Всё введённое осталось в форме — попробуйте ещё раз.', 'form.failedUnknown': 'сервер не ответил', 'form.g.change': 'Изменение',
      'err.date': 'Выберите дату.', 'err.future': 'Не позже сегодняшнего дня ({date}).', 'err.amount': 'Сумма — число больше нуля.',
      'err.rate': 'Курс — число больше нуля.', 'err.comment': 'Напишите, зачем изменение.', 'err.author': 'Выберите, кто вносит.', 
      'err.number': 'Здесь нужно число.',
      'pay.markPaid': 'Оплачено', 'pay.recv.title': 'Оплачено', 'pay.recv.titleEdit': 'Поступление {date}',
      'pay.recv.when': 'Когда оплачено', 'pay.recv.amount': 'Сумма', 'pay.recv.amountHint': 'Осталось получить {open}. Меньше — частичная оплата.',
      'pay.recv.rate': 'Курс к доллару', 'pay.recv.rateSuffix': '$ за 1 {cur}', 'pay.recv.inUsdCalc': '{amount} × {rate}', 'pay.recv.lead': '{title} · по договору {amount}',
      'pay.g.payment': 'Оплата', 'pay.g.receipt': 'Поступление', 'pay.recv.total': 'Итого получено', 'pay.recv.totalOf': '{sum} из {total} · {pct}%',
      'pay.rate.nbu': 'курс НБУ на {date}', 'pay.rate.manual': 'введён вручную', 'pay.rate.loading': 'Берём курс НБУ на {date}…',
      'pay.rate.none': 'У НБУ нет курса на {date} — впишите курс банка.', 'pay.rate.off': 'Курс НБУ сейчас не получить — впишите курс банка.',
      'pay.rate.hint': 'Официальный курс НБУ на этот день. Банк дал другой — впишите его.', 'pay.rate.back': 'Вернуть курс НБУ ({rate})',
      'pay.rateSrc.nbu': 'НБУ', 'pay.rateSrc.manual': 'вручную', 'pay.rateSrc.nbuTip': 'Курс НБУ на день оплаты', 'pay.rateSrc.manualTip': 'Курс введён вручную',
      'pay.rowEdit': 'Изменить: {what}', 'pay.rowDelete': 'Удалить: {what}',
      'pay.recv.delTitle': 'Удалить поступление {amount} от {date}?', 'pay.recv.delBody': 'Сумма уйдёт из «Получено» и из итогов месяца.',
      'pay.log': 'История изменений', 'pay.log.empty': 'Изменений ещё не было.', 'pay.log.when': '{date}, {time}',
      'log.receipt.add': 'Получено {amount} {date}{inv}{rate}', 'log.receipt.edit': 'Изменено поступление {date}: {what}', 'log.receipt.delete': 'Удалено поступление {amount} от {date}',
      'log.inv': ' по счёту {n}', 'log.rate': ' · курс {rate} ({src})', 'log.change': '{field} {from} → {to}', 'log.none': '—',
      'log.f.date': 'дата', 'log.f.amount': 'сумма', 'log.f.rate': 'курс', 'log.nothing': 'без изменений полей',
      'header.payAsOf': 'Оплаты на {time}', 'header.payAsOfTitle': 'Когда в последний раз читали базу оплат',
      'filter.onlyPayments': 'Только оплаты',
      'pay.tone.none': 'Счёт не выставлен', 'pay.tone.invoiced': 'Счёт выставлен', 'pay.tone.partly': 'Оплачено частично', 'pay.tone.paid': 'Оплачено', 'pay.tone.overdue': 'Просрочено',
      'pay.late': '+{n} дн.', 'pay.marker': '{title}: {amount}, {state}, {date}', 'pay.contractMark': 'По договору: {date}',
      'pay.row': '{received} из {total}', 'pay.money': 'Деньги по месяцам', 
      'pay.kpi.overdue': 'Просрочено', 'evm.title': 'Освоенный объём · {scope}', 'evm.company': 'Компания', 'evm.ofMilestone': 'веха', 'evm.ofItem': 'задача с подзадачами', 'evm.note': 'в часах, правило 20/80',
      'evm.pv': 'План (PV)', 'evm.ev': 'Освоено (EV)', 'evm.ac': 'Факт (AC)', 'evm.spi': 'SPI', 'evm.cpi': 'CPI', 'evm.eac': 'Прогноз (EAC)', 'evm.pct': 'Готово', 'evm.eacOf': '{eac} из {bac}', 'evm.curve': 'План, освоено и факт по неделям',
      'evm.week': 'Неделя с {date}', 'tip.what': 'Что такое «{name}»',
      'evm.tip.pv': 'Сколько работы по плану уже должно быть сделано к сегодняшнему дню. Считается в часах оценки задач, разложенных по их датам.', 'evm.tip.ev': 'Сколько работы сделано на самом деле, в часах оценки. Начатая задача засчитывается на 20% своей оценки, закрытая — на 100%.',
      'evm.tip.ac': 'Сколько часов люди на самом деле списали в Jira на эти задачи.', 'evm.tip.spi': 'Идём ли по графику: освоено ÷ план. 1 — ровно по плану, больше 1 — опережаем, от 0,9 до 1 — немного отстаём, меньше 0,9 — серьёзно отстаём.', 'evm.tip.cpi': 'Укладываемся ли в оценку часов: освоено ÷ факт. 1 — тратим ровно столько, сколько оценили; больше 1 — быстрее оценки; меньше 0,9 — тратим заметно больше.',
      'evm.st.spi.good': 'по плану', 'evm.st.spi.warn': 'отстаём', 'evm.st.spi.bad': 'сильно отстаём', 'evm.st.cpi.good': 'в оценке', 'evm.st.cpi.warn': 'перерасход', 'evm.st.cpi.bad': 'большой перерасход', 'evm.st.over': 'перерасход {h}',
      'evm.tip.eac': 'Сколько часов уйдёт на всю работу, если дальше пойдёт так же, как шло: вся оценка ÷ CPI. Если число больше оценки — будет перерасход.', 'evm.tip.pct': 'Какая часть всей оценённой работы уже сделана: освоено ÷ вся оценка.',
      'rule.lowSpi': 'Веха отстаёт от плана', 'rule.lowCpi': 'Веха съедает больше часов, чем оценено', 'warn.lowSpi': 'SPI {spi}: освоено {ev} из плановых {pv}', 'warn.lowCpi': 'CPI {cpi}: освоено {ev} за {ac} факта',
      'pay.unplaced': 'Не на графике: {n} на {sum}', 'pay.unplacedTitle': 'Не на графике', 'pay.unplaced.noProject': 'Нет проекта в Jira', 'pay.unplaced.noDate': 'Нет даты', 'pay.unplaced.noDateCell': 'нет даты', 'pay.unplaced.got': 'пришло {sum}', 'pay.unplaced.none': 'Все оплаты на графике.', 'pay.m.expected': 'Ожидается', 'pay.m.received': 'Получено', 'pay.m.contract': 'По договору', 
      'pay.amount': 'Сумма по договору', 'pay.contractDate': 'Дата по договору', 'pay.expected': 'Ожидается', 'pay.expectedHow': 'веха {ms} + {days}',
      'pay.paidOn': 'Оплачено', 'pay.terms': 'Условия', 'pay.termsDays': '{days} после вехи', 'pay.termsBefore': 'предоплата, до начала работ по вехе', 'pay.invoices': 'Счета', 'pay.noInvoices': 'Счёт ещё не выставлен.',
      'pay.received': 'Получено', 'pay.noReceived': 'Денег ещё не было.', 'pay.taskDue': 'Срок в Jira', 'pay.noTask': 'Нет задачи-счёта в Jira',
      'pay.moves': 'Срок в Jira переносили {n}×', 'pay.movesBadge': '{n}×', 'pay.movesTip': 'Срок переносили {n}×: {path}', 'pay.movesTitle': 'Переносы срока · {n}×', 'pay.milestone': 'Веха', 'pay.beforeJira': 'До Jira: только в базе оплат',
      'pay.emptyTitle': 'Оплат нет', 'pay.emptyBody': 'В базе оплат нет ни одной записи для этих фильтров.',
      'legend.payNone': 'Счёт не выставлен', 'legend.payInvoiced': 'Выставлен или частично', 'legend.payPaid': 'Оплачено', 'legend.payOverdue': 'Просрочено', 'legend.payContract': 'Дата по договору', 'legend.payment': 'Оплата после вехи',
      'rule.invoiceNow': 'Пора выставить счёт', 'rule.payOverdue': 'Оплата просрочена', 'rule.invoiceDate': 'Срок счёта не по договору', 'rule.noInvoiceTask': 'Нет задачи-счёта',
      'warn.invoiceNow': 'Веха «{ms}» закрыта, а задача-счёт ещё в To Do', 'warn.payOverdue': 'Просрочено на {days}: ожидалась {date}',
      'warn.invoiceDate': 'В Jira срок {due}, а по вехе и условиям — {expected}', 'warn.noInvoiceTask': 'У вехи «{ms}» есть оплата в базе, но нет задачи-счёта в Jira',
      'header.problems': 'Проблемы', 'header.asOf': 'Jira на {time}', 'header.asOfTitle': 'Когда скрипт выгрузки в последний раз забрал данные из Jira в зеркало', 'header.refresh': 'Обновить',
      'header.lang': 'Язык',
      'settings.title': 'Настройки', 'settings.lang': 'Язык', 'settings.theme': 'Тема',
      'settings.theme.light': 'Светлая', 'settings.theme.dark': 'Тёмная', 'settings.theme.system': 'Как в системе',
      'settings.horizon': 'Горизонт проверки загрузки',
      'settings.blockedHint': 'Сколько рабочих дней задача может стоять в Blocked, прежде чем станет проблемой.',
      'settings.horizonHint': 'На сколько недель вперёд загрузка сверяется с нормой. Не больше полугода.',
     
      'rule.noRate': 'Нет курса на день оплаты', 'warn.noRate': 'Получено {amount} {date}, а курс этого дня не записан',
      'grid.inherited.parent': 'даты задачи-родителя', 'grid.inherited.epic': 'даты вехи', 'grid.foldAll': 'Свернуть все', 'grid.unfoldAll': 'Развернуть все', 'grid.timeOffOf': '{name}: {note}', 'item.timeOff': 'Отсутствие', 'item.placedOn': 'на диаграмме — {what}', 'item.timeOffLine': '{name}: {dates} · {note}',
      'pay.group': '{n} · {sum}', 'pay.kpi.overdueOpen': 'Показать просроченные оплаты', 'problems.only': 'Показаны только: {rule}', 'problems.all': 'Все проблемы',
      'pay.inUsd': 'В $', 'pay.rateMissing': 'нет курса', 'pay.rateMissingTip': 'У НБУ не было курса на этот день, и вручную его не вписали; пока посчитано по плановому. Исправить — в строке поступления.',
      'pay.converted': 'обмен {date}: {amount} по {rate} = {usd}', 'pay.fx': 'курсовая разница {fx}', 'pay.held': 'не обменяно {amount}',
      'pay.receivedFx': '{usd} по курсам дней оплаты', 'pay.fxTotal': 'курсовая разница {fx}', 
      'pay.table.fx': 'Курсовая разница', 
      'settings.projectsHint': 'Выключенный проект пропадает из портфеля, выбора проекта, фильтра, оплат, подзадач в «Людях» и проблем. Включите — вернётся.',
      'settings.projectsFind': 'Найти проект', 'settings.projectsShown': 'Показано {n} из {total}', 'settings.projectsAll': 'Все', 'settings.projectsNone': 'Ни одного', 'settings.projectsNoMatch': 'Нет проекта с таким названием.',
      'settings.emptyProjects': 'Пустые проекты', 'settings.emptyProjectsHint': 'Проект без вех и без открытых задач. Скрытые считаются в «Скрыто проектов» над диаграммой.',
      'settings.hiddenMoney': 'Деньги выключенных проектов', 'settings.hiddenMoney.count': 'Учитывать', 'settings.hiddenMoney.skip': 'Не учитывать',
      'settings.hiddenMoneyHint': 'Долг клиента не исчезает, когда проект скрыт, поэтому по умолчанию его оплаты остаются в итогах «Оплат» с пометкой. Загрузка людей всегда считает все проекты.',
      'grid.weekLogged': 'Неделя с {date}: списано {text}', 'legend.loadFact': 'Списано', 'legend.loadPlan': 'Запланировано', 'settings.tabs': 'Разделы настроек', 'settings.tab.app': 'Приложение', 'settings.tab.rules': 'Правила', 'settings.colPerson': 'Человек', 'settings.colHours': 'Часов в месяц', 'settings.hoursOf': 'Часов в месяц: {name}', 'setup.projects': 'Настройка проектов', 'setup.people': 'Настройка людей', 'setup.payHint': 'Новая ставка действует с даты в «С» (по умолчанию — сегодня); дата уже существующей ставки — её исправление. Ставки сохраняются вместе, с комментарием.', 'cost.kind.fee': 'Комиссия', 'cost.f.payments': 'За какие оплаты', 'cost.f.paymentsHint': 'Оплаты клиентов, за которые отправлена комиссия; можно несколько. Расход делится между их проектами.', 'cost.f.paymentsNone': 'Не выбраны', 'cost.f.vendorFee': 'Кому', 'cost.f.feeProjectHint': 'Без выбранных оплат — расход этого проекта или общий.', 'cost.f.feeSplit': 'Делится по проектам: {split}', 'cost.feesOf': 'Комиссии с этой оплаты', 'cost.addFee': 'Добавить комиссию', 'cost.feeNone': 'Комиссий с этой оплаты нет.', 'form.chosenN': 'Выбрано: {n}', 'cost.fee.titleHint': 'Например: «Агентские 10%», «Рефералка за двух клиентов»', 'pay.m.paidOut': 'Отправлено', 'pay.m.paidOutOpen': 'Комиссии и рефералки — в «Закупках»', 'pay.m.net': 'Чистыми', 'setup.leadProjects': 'Какие проекты показываются, в каком порядке (перетащите за ⠿) и с каким приоритетом. Всё применяется сразу.', 'setup.lead': 'Кто показывается, в каком порядке (перетащите за ⠿), норма часов и оплата. Видимость, порядок и часы применяются сразу.', 'setup.col.basis': 'Как платим', 'setup.col.amount': 'Сумма', 'setup.col.currency': 'Валюта', 'setup.col.from': 'С', 'setup.col.periods': 'Периоды', 'setup.pay.basisOf': 'Как платим: {name}', 'setup.pay.amountOf': 'Сумма: {name}', 'setup.pay.currencyOf': 'Валюта: {name}', 'setup.pay.fromOf': 'С какого дня: {name}', 'setup.pay.new': 'Новая ставка с {date}', 'setup.pay.fix': 'Исправление ставки с {date}', 'setup.pay.periodsOf': 'Периоды оплаты: {name}', 'setup.pay.drop': 'Удалить ставку {what}', 'setup.pay.undrop': 'Вернуть', 'setup.pay.dropped': 'будет удалена', 'setup.pay.changes': 'Ставки: изменено {n}', 'setup.pay.discard': 'Отменить изменения', 'grid.colResize': 'Ширина колонки «{name}»', 'filter.button': 'Фильтры', 'filter.reset': 'Сбросить', 'filter.done': 'Готово', 'filter.summary': 'Сводка', 'nav.label': 'Разделы', 'nav.plan': 'План', 'nav.money': 'Деньги', 'nav.fold': 'Свернуть меню', 'nav.unfold': 'Развернуть меню', 'nav.who': 'Кто вы?', 'nav.data': 'Данные', 'nav.times': 'Jira {jira} · оплаты {pay}', 'nav.timesJira': 'Jira {jira}', 'settings.you': 'Вы', 'settings.youHint': 'От вашего имени вносятся оплаты, закупки и ставки.', 'settings.colPay': 'Оплата', 'settings.payOf': 'Оплата: {name}', 'settings.hoursHint': 'Часы в месяц — норма загрузки по рабочим дням месяца; серое число — норма по умолчанию. По ним же зарплата переводится в час для прогноза.', 'settings.peopleFind': 'Найти человека', 'settings.peopleNoMatch': 'Никого не нашлось', 'settings.peopleOrderHint': 'Порядок — перетаскиванием за ⠿: так люди идут в «Людях» и в фильтре.', 'settings.movedTo': '«{name}»: место {n} из {total}', 'settings.prioRange': 'Целое число от 0 до 100', 'settings.prioTaken': 'Уже у «{name}»', 'settings.outOfRange': 'От {lo} до {hi}', 'settings.dragOf': 'Перетащить «{name}»; стрелки ↑ ↓ меняют место', 'settings.priorityOf': 'Приоритет: {name}', 'settings.colProject': 'Проект', 'settings.colPriority': 'Приоритет', 'settings.priorityHint': 'Порядок — перетаскиванием за ⠿ или числом приоритета от 1 до 100: чем больше, тем выше проект в Портфеле, выборе проекта и Оплатах; повторяться числа не могут. Пустое поле или 0 — приоритет не задан: такие проекты идут после остальных, по имени.', 'settings.priorityNone': 'не задан', 'settings.peopleHint': 'Выключенный человек пропадает из «Людей», фильтра по человеку, загрузки и проблем по загрузке и отсутствиям. Его задачи и его имя в истории остаются.',
      'filter.hidden': 'Скрыто проектов: {n}', 'filter.hiddenTip': 'Какие проекты скрыты — в настройке проектов (шестерёнка в углу списка)', 'pay.kpi.withHidden': 'включая оплаты {n}',
      'settings.emptyMonths': 'Месяцы без оплат', 'settings.emptyMonths.show': 'Показывать', 'settings.emptyMonths.hide': 'Скрывать',
      'settings.emptyMonthsHint': 'Месяц, где ничего нет по договору, ничего не ожидается и ничего не пришло. Показанный — столбец прочерков в таблице по месяцам; скрытые она считает под собой.',
      'pay.hiddenMonths': 'Скрыто месяцев без оплат: {n}. Показать — в настройках → «Правила».',
      'meta.noDue': 'без срока: {n}',
      'stepper.less': 'Меньше', 'stepper.more': 'Больше',
      'compare.baseline': 'Базовый план', 'compare.aDay': 'Любой день', 'baseline.fix': 'Зафиксировать план', 'baseline.fixTip': 'Сохранить сегодняшний план как утверждённый: с ним можно будет сравнивать', 'baseline.title': 'Зафиксировать базовый план', 'baseline.lead': 'Базовый план — утверждённая версия графика (PMBOK). Сохраняется имя и момент; сам план восстанавливается из истории Jira, когда вы с ним сравниваете.', 'baseline.g': 'Базовый план', 'baseline.name': 'Название', 'baseline.nameHint': 'Например: «Подписан договор», «План на январь»', 'baseline.at': 'Момент', 'baseline.now': 'План на сегодня, {date}', 'baseline.list': 'Уже зафиксированы', 'baseline.none': 'Базовых планов ещё нет.', 'baseline.save': 'Зафиксировать', 'baseline.err.name': 'Назовите базовый план.', 'log.baseline.add': 'Базовый план «{name}» на {date}', 'compare.dayBack': 'На день раньше', 'compare.dayOn': 'На день позже',
      'filter.toolbar': 'Фильтры', 'filter.project': 'Проект', 'filter.allProjects': 'Все проекты', 'filter.person': 'Человек', 'filter.everyone': 'Все люди',
      'filter.status': 'Статус', 'filter.anyStatus': 'Любой статус', 'filter.todo': 'К выполнению', 'filter.progress': 'В работе', 'filter.blocked': 'Заблокировано', 'filter.done': 'Готово',
      'filter.onlyProblems': 'Только проблемы', 'zoom.label': 'Масштаб', 'zoom.day': 'День', 'zoom.week': 'Неделя', 'zoom.month': 'Месяц', 'zoom.quarter': 'Квартал',
      'compare.button': 'Сравнить', 'compare.region': 'Сравнение с прошлым днём', 'compare.with': 'Сравнить с', 'compare.slider': 'День для сравнения',
      'compare.later': 'позже', 'compare.earlier': 'раньше', 'compare.new': 'новых', 'compare.closed': 'закрыто', 'compare.historyFrom': 'История с {date}', 'compare.stop': 'Закончить сравнение',
      'panel.close': 'Закрыть', 'dialog.full': 'На весь экран', 'dialog.window': 'Обычный размер', 'item.epicMilestone': 'Эпик-веха', 'item.epicLoe': 'LOE-эпик', 'item.story': 'История', 'item.task': 'Задача', 'item.bug': 'Баг', 'item.subtask': 'Подзадача',
      'item.project': 'Проект', 'item.parent': 'Родитель', 'item.milestone': 'Веха', 'item.assignee': 'Исполнитель', 'item.noAssignee': 'Нет исполнителя',
      'item.start': 'Начало', 'item.due': 'Срок', 'item.hours': 'Часы', 'item.hoursOf': '{spent} из {est} · {pct}%', 'item.noEstimate': 'Нет оценки',
      'item.moves': 'Переносы вехи', 'item.mm.first': 'Первый срок', 'item.mm.now': 'Срок сейчас', 'item.mm.count': 'Переносов', 'item.mm.times': '{n}×', 'item.mm.never': 'не переносилась', 'item.g.main': 'Задача',
      'item.blockedBy': 'Блокируется', 'item.blocks': 'Блокирует', 'item.items': 'Задачи', 'item.subtasks': 'Подзадачи',
      'item.history': 'История дат', 'item.noHistory': 'Даты не менялись с {date}.', 'item.openJira': 'Открыть в Jira',
      'field.due': 'Срок', 'field.start': 'Начало',
      'problems.title': 'Проблемы', 'problems.none': 'В том, что показывают фильтры, ни одно правило не нарушено.',
      'rule.afterMilestone': 'Кончается после своей вехи', 'rule.afterParent': 'Подзадача кончается после родителя', 'rule.beforeBlocker': 'Начинается раньше блокирующей',
      'rule.noMilestoneDate': 'Веха без срока', 'rule.overdue': 'Просрочено и не готово', 'rule.parentMismatch': 'Задача и подзадачи расходятся',
      'rule.noEstimate': 'В работе без оценки', 'rule.overNorm': 'Выше недельной нормы', 'rule.dayOff': 'Запланировано на выходной', 'rule.blockedLong': 'Слишком долго заблокировано',
      'warn.afterMilestone': 'Срок {due} — позже вехи «{ms}» ({msDue})', 'warn.afterParent': 'Срок {due} — позже родителя {parent} ({parentDue})',
      'warn.beforeBlocker': 'Начало {start} — раньше, чем кончится блокирующая {blocker} ({blockerDue})', 'warn.noMilestoneDate': 'У вехи «{ms}» нет срока',
      'warn.overdue': 'Просрочено с {due}, статус «{status}»', 'warn.doneOpenSub': 'Готово в Jira, но подзадача ещё открыта', 'warn.subsDoneOpen': 'Все подзадачи готовы, а задача — нет',
      'warn.noEstimate': 'В работе, но без оценки', 'warn.dayOff': 'Запланировано на выходной: {person}, {date}',
      'warn.blockedLong': 'Заблокировано {days} при пороге {limit}: {note}', 'warn.dayOffMany': 'Запланировано на выходные дни: {person}, {days} с {date}', 'warn.noBlockNote': 'нет комментария, что блокирует', 'warn.overNorm': '{planned} ч на неделе с {week}, норма {norm} ч',
      'changes.period': '{n} с {from} по {to}', 'changes.when': 'Когда', 'changes.item': 'Задача', 'changes.project': 'Проект', 'changes.date': 'Дата',
      'changes.from': 'Было', 'changes.to': 'Стало', 'changes.shift': 'Сдвиг', 'changes.who': 'Кто', 'changes.removed': 'убран',
      'changes.emptyTitle': 'В этом периоде даты не менялись', 'changes.emptyBody': 'Здесь появится каждое изменение дат в Jira с дня сравнения.',
      'legend.label': 'Легенда', 'legend.todo': 'К выполнению', 'legend.progress': 'В работе', 'legend.blocked': 'Заблокировано', 'legend.done': 'Готово',
      'legend.critical': 'Критический путь', 'legend.milestone': 'Веха', 'legend.late': 'Опаздывает или под риском', 'legend.today': 'Сегодня', 'legend.compared': 'План на день сравнения',
      'grid.item': 'Задача', 'grid.project': 'Проект', 'grid.person': 'Человек', 'grid.timeline': 'Шкала времени', 'grid.timeOff': 'Отсутствие',
      'grid.show': 'Показать подзадачи: {name}', 'grid.hide': 'Скрыть подзадачи: {name}', 'grid.problems': 'Проблем: {n}', 'grid.load': 'Часы на неделю',
      'grid.milestone': 'Веха {name}, срок {due}', 'grid.lateMark': ', опаздывает', 'grid.riskMark': ', под риском', 'grid.blocks': '{a} блокирует {b}',
      'grid.week': 'Неделя с {date}: запланировано {text}', 'grid.weekNow': 'Эта неделя: списано {logged}{items}, запланировано {planned}, норма {norm}', 'grid.hoursOff': ', отсутствие: {n}', 'grid.partOffOf': '{name}: нет {hours} — {note}', 'grid.daysOff': ', дней отсутствия: {n}',
      'meta.noPriority': 'приоритет не задан', 'view.costs': 'Закупки',
      'view.finance': 'Финансы', 'fin.period': 'Период', 'fin.period.month': 'Месяц', 'fin.period.quarter': 'Квартал', 'fin.period.year': 'Год', 'fin.period.all': 'Всё время', 'fin.sum.received': 'Получено', 'fin.sum.cost': 'Затраты', 'fin.sum.margin': 'Маржа', 'fin.sum.marginOf': '{pct} от поступлений', 'fin.sum.hours': 'Часы', 'fin.tip.received': 'Деньги, которые пришли от клиентов за период, по курсу дня оплаты. Считаем по факту поступления, а не по счетам.', 'fin.tip.cost': 'Труд, закупки проектов и общие расходы за период.', 'fin.tip.margin': 'Получено минус затраты. Процент — от того, что получено.', 'fin.tip.labour': 'Во что обошлась работа. Почасовым — часы из Jira × ставка того дня. На зарплате — зарплата месяца делится по проектам пропорционально часам, которые человек списал на каждый.', 'fin.tip.direct': 'Расходы проекта: его закупки (инструменты, подрядчики, разовые покупки) и отправленное за него — рефералки, агентские.', 'fin.tip.shared': 'Общие закупки, отправленное без проекта и зарплата, не ушедшая ни в один проект (PM, руководство, время между проектами), — делятся по проектам каждый месяц пропорционально часам.', 'fin.tip.budget': 'Базовый план затрат (PMBOK): сколько работа и закупки проекта могут стоить всего. Задаётся в окне проекта.', 'fin.tip.eac': 'Прогноз затрат к концу проекта: уже потрачено + оставшиеся оценки задач по сегодняшним ставкам исполнителей + закупки проекта до его последнего срока.', 'fin.tip.vac': 'Бюджет минус прогноз. Меньше нуля — проект обойдётся дороже утверждённого.', 'fin.hint.shared': 'Общие закупки, выплаты и зарплата вне проектов, по часам', 'fin.hint.eac': 'Потрачено + остаток по оценкам + закупки до конца', 'fin.hint.vac': 'Бюджет минус прогноз', 'fin.projects': 'Проекты', 'fin.projectsNote': '{period}; бюджет и прогноз — до конца проекта', 'fin.toEnd': 'До конца проекта', 'fin.toEndOf': 'До конца проекта · {date}', 'fin.total': 'Итого', 'fin.col.received': 'Получено', 'fin.col.hours': 'Часы', 'fin.col.labour': 'Труд', 'fin.col.direct': 'Прямые', 'fin.col.shared': 'Общие', 'fin.col.margin': 'Маржа', 'fin.col.pct': '%', 'fin.col.budget': 'Бюджет', 'fin.col.eac': 'Прогноз', 'fin.col.vac': 'Отклонение', 'fin.unallocated': 'Общие расходы {sum} не распределены: в эти месяцы не списано ни часа', 'fin.unrated': '{hours} без ставки — не посчитаны в труде', 'fin.months': 'Деньги по месяцам', 'fin.m.in': 'Поступления', 'fin.m.labour': 'Труд', 'fin.m.direct': 'Прямые расходы', 'fin.m.shared': 'Общие', 'fin.m.net': 'Сальдо', 'fin.m.cum': 'Нарастающим итогом', 'fin.pay': 'Оплата людей', 'fin.basis.hour': 'В час', 'fin.basis.month': 'В месяц', 'fin.rate.hour': '{money} в час', 'fin.rate.month': '{money} в месяц', 'fin.rate.none': 'нет ставки', 'fin.rate.planned': 'начнётся', 'fin.rate.noneYet': 'Ставки ещё нет: часы этого человека не попадают в труд.', 'fin.rate.new': 'Новая ставка', 'fin.rate.since': 'С {from}', 'fin.rate.span': '{from} – {to}', 'fin.rate.titleNew': 'Новая ставка · {name}', 'fin.rate.titleEdit': 'Исправить ставку · {name}', 'fin.rate.delTitle': 'Удалить ставку {rate} с {date}?', 'fin.rate.delBody': 'Часы этих дней пересчитаются по предыдущей ставке или останутся без ставки.', 'fin.g.pay': 'Оплата', 'fin.g.periods': 'Оплата по периодам', 'fin.g.budget': 'Бюджет', 'fin.f.basis': 'Как платим', 'fin.f.basisHint': 'Почасово — часы × ставка. Зарплата — делится по проектам по часам месяца.', 'fin.f.rate': 'Ставка в час', 'fin.f.salary': 'Зарплата в месяц', 'fin.f.implied': '≈ {rate} в час при {hours} ч в месяц', 'fin.f.from': 'С', 'fin.f.fromHint': 'С этого дня. Прошлое не пересчитывается.', 'fin.err.sameDay': 'С этого дня уже есть ставка — исправьте её.', 'fin.notFound': 'Этого уже нет в данных.', 'fin.budget.set': 'Задать бюджет', 'fin.budget.edit': 'Изменить бюджет', 'fin.budget.title': 'Бюджет · {name}', 'fin.budget.none': 'не задан', 'fin.budget.lead': 'Бюджет — сколько работа и закупки проекта могут стоить всего (базовый план затрат). С ним сравнивается прогноз.', 'fin.budget.hint': 'Прогноз сейчас: {eac}', 'fin.fc.actual': 'Затрачено всего', 'fin.fc.work': 'Осталось работы', 'fin.fc.workHint': '{hours} по оценкам × ставки исполнителей', 'fin.fc.direct': 'Закупки до конца', 'fin.fc.contract': 'По договорам', 'fin.fc.margin': 'Прогноз маржи', 'fin.fc.marginHint': 'По договорам минус прогноз затрат', 'log.rate.add': '{name}: {rate} с {date}', 'log.rate.edit': '{name}: {what}', 'log.rate.delete': '{name}: удалена ставка {rate} с {date}', 'log.budget.set': 'Бюджет {amount}', 'log.budget.edit': 'Бюджет {from} → {to}', 'log.f.basis': 'как платим',
      'cost.panel': 'Закупка', 'cost.add': 'Добавить закупку', 'cost.addShort': 'Добавить', 'cost.g.what': 'Что покупаем', 'cost.g.money': 'Сколько и когда', 'cost.g.who': 'Кто отвечает', 'cost.f.perMonthHint': 'Считается само, в {cur}', 'cost.f.seatsHint': 'Если платим за места или лицензии', 'cost.shared': 'Общие — вся компания', 'cost.sharedNote': 'не делятся по проектам, пока их не распределит P&L', 'cost.notFound': 'Такой закупки нет: её могли удалить.', 'cost.emptyTitle': 'Закупок пока нет', 'cost.emptyBody': 'Здесь будут инструменты, подрядчики и покупки: по проектам и общие на всю компанию.', 'cost.kind.tool': 'Инструмент', 'cost.kind.contractor': 'Подрядчик', 'cost.kind.other': 'Разовая покупка', 'cost.billing.month': 'Каждый месяц', 'cost.billing.year': 'Раз в год', 'cost.billing.once': 'Разово', 'cost.amount.month': '{money} в месяц', 'cost.amount.year': '{money} в год', 'cost.amount.once': '{money} разово', 'cost.since': 'с {date}', 'cost.per.month': 'в месяц', 'cost.per.year': 'в год', 'cost.per.once': 'разово', 'cost.seats': 'мест: {n}', 'cost.state.active': 'Действует', 'cost.state.planned': 'Запланирована', 'cost.state.ended': 'Закончилась', 'cost.state.paid': 'Оплачена', 'cost.col.what': 'Закупка', 'cost.col.month': 'В месяц', 'cost.col.dates': 'Срок', 'cost.sum.total': 'Всего за {month}', 'cost.sum.direct': 'По проектам', 'cost.sum.shared': 'Общие', 'cost.sum.sharedTip': 'Косвенные затраты (PMBOK): то, что служит всей компании, а не одному проекту, — Jira, почта, общие подписки. В «Финансах» они делятся по проектам пропорционально часам; здесь — отдельно.', 'cost.sum.active': 'Действующих', 'cost.form.add': 'Новая закупка', 'cost.f.title': 'Что покупаем', 'cost.f.titleHint': 'Как в счёте или на странице подписки: «Claude Team», «Иллюстрации для лендинга»', 'cost.f.vendor': 'Поставщик', 'cost.f.kind': 'Тип', 'cost.f.project': 'Относится к', 'cost.f.directHint': 'Прямая затрата проекта', 'cost.f.sharedHint': 'Служит всей компании; по проектам распределится позже, в P&L', 'cost.f.amount': 'Сумма', 'cost.f.currency': 'Валюта', 'cost.f.billing': 'Как платим', 'cost.f.from': 'С', 'cost.f.paidOn': 'Дата оплаты', 'cost.f.to': 'По', 'cost.f.toHint': 'Пусто — пока не отменим', 'cost.f.toClear': 'Убрать дату окончания', 'cost.f.seats': 'Мест', 'cost.f.owner': 'Ответственный', 'cost.f.ownerNone': 'Не выбран', 'cost.f.note': 'Заметка', 'cost.err.title': 'Напишите, что покупаем', 'cost.err.amount': 'Сумма — 0 или больше', 'cost.err.to': 'Не раньше даты начала', 'cost.err.seats': 'Целое число, 1 или больше', 'cost.del.title': 'Удалить «{title}»?', 'cost.del.body': 'Закупка исчезнет из списка и из сумм по месяцам. История изменений останется в базе.', 'log.cost.add': 'Добавлена: {title}, {amount}, {where}', 'log.cost.edit': 'Изменено: {what}', 'log.cost.delete': 'Удалена: {title}, {amount}', 'log.f.title': 'название', 'log.f.vendor': 'поставщик', 'log.f.kind': 'тип', 'log.f.project': 'к чему относится', 'log.f.from': 'с', 'log.f.to': 'по', 'log.f.seats': 'мест', 'log.f.owner': 'ответственный', 'log.f.note': 'заметка', 'toast.deleted': 'Удалено: {what}', 'load.under': 'Недогруз', 'load.ok': 'В норме', 'load.over': 'Перегруз', 'settings.loadUnder': 'Недогруз — ниже', 'settings.loadUnderHint': 'Доля нормы недели, ниже которой у человека есть свободные часы (обычно 70–80 %).', 'settings.loadOver': 'Перегруз — выше', 'settings.loadOverHint': 'Доля нормы недели, выше которой человек перегружен; такие недели попадают в проблемы.', 'grid.labelResize': 'Ширина списка', 'grid.labelResizeHint': 'Тяните, или ← → с клавиатуры; двойной щелчок — как было', 'toast.close': 'Закрыть', 'toast.saved': 'Сохранено: {what}', 'toast.refreshed': 'Данные обновлены', 'grid.prio': 'Приор.', 'grid.prioTip': 'Приоритет проекта: со страницы «Which project goes first?» или из Настроек. Чем больше, тем выше проект в списке. «—» — приоритет ещё не задан: такие проекты идут после остальных.', 'meta.milestones': '{n}', 'meta.late': 'в риске: {n}', 'meta.due': 'срок {date}', 'meta.moved': 'перенос {n}×', 'meta.noDue': 'нет срока', 'meta.ongoing': 'без срока', 'chart.marks': 'Вехи', 'evm.band.over': 'Перерасход', 'evm.band.range': 'Диапазон прогноза', 'evm.budget': 'Бюджет {h}', 'evm.budgetName': 'Бюджет', 'evm.eacEnd': 'EAC {eac}\n+{over}', 'evm.rangeVal': '{lo} – {hi}', 'chart.keys': 'стрелки ← → показывают значения по точкам, Home и End — первую и последнюю, Esc скрывает', 'filter.onlyDated': 'Только со сроком', 'settings.colDeadline': 'Срок', 'settings.deadlineOf': 'Срок проекта «{name}»', 'deadline.dated': 'К сроку', 'deadline.ongoing': 'Без срока', 'settings.deadlineHint': '«К сроку» — проект с датами: у вех есть сроки, Портфель показывает, успевает ли он; веха без срока — проблема. «Без срока» — работа без даты окончания: аутсорс помесячно или по часам, наш продукт; делаем, когда есть время. Вехи без сроков у неё — не проблема, график (SPI) не оценивается; часы, загрузка, CPI и оплаты считаются как обычно.', 
      'tag.new': 'новая', 'tag.closed': 'закрыта', 'tag.canceled': 'отменена',
      'state.emptyTitle': 'В Jira CR пока ничего нет', 'state.emptyBody': 'Задачи появятся после следующей выгрузки зеркала Jira.',
      'state.noMatchTitle': 'Под фильтры ничего не подходит', 'state.noMatchBody': 'Поменяйте фильтр или сбросьте все, чтобы увидеть весь план.', 'state.clearFilters': 'Сбросить фильтры',
      'state.errorTitle': 'Не получилось прочитать зеркало Jira', 'state.errorBody': 'График читает jira/raw на этом компьютере. Запустите скрипт выгрузки и попробуйте снова.', 'state.retry': 'Попробовать снова',
      'state.offlineTitle': 'Нет соединения', 'state.offlineBody': 'График не достучался до зеркала. В Jira ничего не изменилось.', 'state.loading': 'План загружается',
      'strip.refreshFailed': 'Не получилось обновить · показаны данные: {what}. Нажмите «Обновить», чтобы попробовать снова.', 'strip.offline': 'Нет соединения · показаны данные: {what}',
      'status.To Do': 'К выполнению', 'status.In Progress': 'В работе', 'status.In Review': 'На проверке', 'status.Blocked': 'Заблокировано', 'status.Done': 'Готово', 'status.Canceled': 'Отменено',
      'date.none': 'Нет даты', 'date.noShift': 'без сдвига', 'date.shift': '{sign}{n} дн.', 'hours.unit': 'ч',
    },
    en: {
      'brand.product': 'Gantt',
      'view.label': 'View', 'view.portfolio': 'Portfolio', 'view.project': 'Project', 'view.people': 'People', 'view.changes': 'Changes', 'view.payments': 'Payments',
      'form.optional': 'optional', 'form.pickDate': 'Pick a date', 'form.prevMonth': 'Previous month', 'form.nextMonth': 'Next month', 'form.today': 'Today',
      'form.comment': 'Comment', 'form.commentHint': 'Why the change: it stays in the history.', 'form.author': 'Who is entering', 'form.authorPick': 'Choose yourself',
      'form.save': 'Save', 'form.cancel': 'Cancel', 'form.delete': 'Delete',
      'form.failed': 'Not saved: {why}. Everything you entered is still in the form; try again.', 'form.failedUnknown': 'the server did not answer', 'form.g.change': 'The change',
      'err.date': 'Pick a date.', 'err.future': 'Not after today ({date}).', 'err.amount': 'The amount is a number above zero.',
      'err.rate': 'The rate is a number above zero.', 'err.comment': 'Say why the change.', 'err.author': 'Choose who is entering.', 
      'err.number': 'A number goes here.',
      'pay.markPaid': 'Paid', 'pay.recv.title': 'Paid', 'pay.recv.titleEdit': 'Money received {date}',
      'pay.recv.when': 'When paid', 'pay.recv.amount': 'Amount', 'pay.recv.amountHint': '{open} is still to come. Less is a part payment.',
      'pay.recv.rate': 'Rate to the dollar', 'pay.recv.rateSuffix': '$ per 1 {cur}', 'pay.recv.inUsdCalc': '{amount} × {rate}', 'pay.recv.lead': '{title} · {amount} by contract',
      'pay.g.payment': 'The payment', 'pay.g.receipt': 'The receipt', 'pay.recv.total': 'Received in total', 'pay.recv.totalOf': '{sum} of {total} · {pct}%',
      'pay.rate.nbu': 'NBU rate for {date}', 'pay.rate.manual': 'entered by hand', 'pay.rate.loading': 'Getting the NBU rate for {date}…',
      'pay.rate.none': 'The NBU has no rate for {date}; type the bank’s rate.', 'pay.rate.off': 'The NBU rate cannot be reached now; type the bank’s rate.',
      'pay.rate.hint': 'The NBU official rate for that day. If the bank gave another, type it.', 'pay.rate.back': 'Use the NBU rate ({rate})',
      'pay.rateSrc.nbu': 'NBU', 'pay.rateSrc.manual': 'by hand', 'pay.rateSrc.nbuTip': 'The NBU rate for the payment day', 'pay.rateSrc.manualTip': 'Rate entered by hand',
      'pay.rowEdit': 'Edit: {what}', 'pay.rowDelete': 'Delete: {what}',
      'pay.recv.delTitle': 'Delete the receipt of {amount} on {date}?', 'pay.recv.delBody': 'The amount leaves “Received” and the month’s totals.',
      'pay.log': 'History of changes', 'pay.log.empty': 'No changes yet.', 'pay.log.when': '{date}, {time}',
      'log.receipt.add': 'Received {amount} on {date}{inv}{rate}', 'log.receipt.edit': 'Receipt of {date} changed: {what}', 'log.receipt.delete': 'Receipt of {amount} on {date} deleted',
      'log.inv': ' for invoice {n}', 'log.rate': ' · rate {rate} ({src})', 'log.change': '{field} {from} → {to}', 'log.none': '—',
      'log.f.date': 'date', 'log.f.amount': 'amount', 'log.f.rate': 'rate', 'log.nothing': 'no field changed',
      'header.payAsOf': 'Payments as of {time}', 'header.payAsOfTitle': 'When the payments database was last read',
      'filter.onlyPayments': 'Only payments',
      'pay.tone.none': 'Not invoiced', 'pay.tone.invoiced': 'Invoiced', 'pay.tone.partly': 'Partly paid', 'pay.tone.paid': 'Paid', 'pay.tone.overdue': 'Overdue',
      'pay.late': '+{n} d', 'pay.marker': '{title}: {amount}, {state}, {date}', 'pay.contractMark': 'By contract: {date}',
      'pay.row': '{received} of {total}', 'pay.money': 'Money by month', 
      'pay.kpi.overdue': 'Overdue', 'evm.title': 'Earned value · {scope}', 'evm.company': 'Company', 'evm.ofMilestone': 'milestone', 'evm.ofItem': 'item with sub-tasks', 'evm.note': 'in hours, 20/80 rule',
      'evm.pv': 'Planned (PV)', 'evm.ev': 'Earned (EV)', 'evm.ac': 'Actual (AC)', 'evm.spi': 'SPI', 'evm.cpi': 'CPI', 'evm.eac': 'Forecast (EAC)', 'evm.pct': 'Done', 'evm.eacOf': '{eac} of {bac}', 'evm.curve': 'Planned, earned and actual by week',
      'evm.week': 'Week of {date}', 'tip.what': 'What is {name}',
      'evm.tip.pv': 'How much work the plan says should be done by today, in estimated hours spread over the items’ dates.', 'evm.tip.ev': 'How much work is actually done, in estimated hours. A started item counts 20% of its estimate, a closed one 100%.',
      'evm.tip.ac': 'How many hours people actually logged in Jira on these items.', 'evm.tip.spi': 'Are we on schedule: earned ÷ planned. 1 is on plan, above 1 ahead, 0.9 to 1 a little behind, below 0.9 well behind.', 'evm.tip.cpi': 'Are we within the estimated hours: earned ÷ actual. 1 is exactly as estimated, above 1 faster, below 0.9 clearly more hours than estimated.',
      'evm.st.spi.good': 'on plan', 'evm.st.spi.warn': 'behind', 'evm.st.spi.bad': 'well behind', 'evm.st.cpi.good': 'within estimate', 'evm.st.cpi.warn': 'over estimate', 'evm.st.cpi.bad': 'well over estimate', 'evm.st.over': '{h} over',
      'evm.tip.eac': 'How many hours all the work will take if it goes on as it has: the whole estimate ÷ CPI. Above the estimate means an overrun.', 'evm.tip.pct': 'How much of all the estimated work is done: earned ÷ the whole estimate.',
      'rule.lowSpi': 'Milestone behind its plan', 'rule.lowCpi': 'Milestone over its estimated hours', 'warn.lowSpi': 'SPI {spi}: earned {ev} of {pv} planned', 'warn.lowCpi': 'CPI {cpi}: earned {ev} for {ac} logged',
      'pay.unplaced': 'Not on the chart: {n} for {sum}', 'pay.unplacedTitle': 'Not on the chart', 'pay.unplaced.noProject': 'No project in Jira', 'pay.unplaced.noDate': 'No date', 'pay.unplaced.noDateCell': 'no date', 'pay.unplaced.got': '{sum} received', 'pay.unplaced.none': 'Every payment is on the chart.', 'pay.m.expected': 'Expected', 'pay.m.received': 'Received', 'pay.m.contract': 'By contract', 
      'pay.amount': 'Amount by contract', 'pay.contractDate': 'Date by contract', 'pay.expected': 'Expected', 'pay.expectedHow': 'milestone {ms} + {days}',
      'pay.paidOn': 'Paid', 'pay.terms': 'Terms', 'pay.termsDays': '{days} after the milestone', 'pay.termsBefore': 'prepayment, before the milestone’s work', 'pay.invoices': 'Invoices', 'pay.noInvoices': 'Not invoiced yet.',
      'pay.received': 'Received', 'pay.noReceived': 'No money yet.', 'pay.taskDue': 'Due in Jira', 'pay.noTask': 'No invoice task in Jira',
      'pay.moves': 'Due date in Jira moved {n}×', 'pay.movesBadge': '{n}×', 'pay.movesTip': 'Due date moved {n}×: {path}', 'pay.movesTitle': 'Due date moves · {n}×', 'pay.milestone': 'Milestone', 'pay.beforeJira': 'Before Jira: in the payments database only',
      'pay.emptyTitle': 'No payments', 'pay.emptyBody': 'The payments database has no record for these filters.',
      'legend.payNone': 'Not invoiced', 'legend.payInvoiced': 'Invoiced or partly paid', 'legend.payPaid': 'Paid', 'legend.payOverdue': 'Overdue', 'legend.payContract': 'Date by contract', 'legend.payment': 'Payment after a milestone',
      'rule.invoiceNow': 'Time to invoice', 'rule.payOverdue': 'Payment overdue', 'rule.invoiceDate': 'Invoice due date off the contract', 'rule.noInvoiceTask': 'No invoice task',
      'warn.invoiceNow': 'Milestone “{ms}” is closed, but its invoice task is still To Do', 'warn.payOverdue': 'Overdue by {days}: expected {date}',
      'warn.invoiceDate': 'Due {due} in Jira, but {expected} by the milestone and terms', 'warn.noInvoiceTask': 'Milestone “{ms}” has a payment in the database but no invoice task in Jira',
      'header.problems': 'Problems', 'header.asOf': 'Jira as of {time}', 'header.asOfTitle': 'When the export script last pulled Jira into the mirror', 'header.refresh': 'Refresh',
      'header.lang': 'Language',
      'settings.title': 'Settings', 'settings.lang': 'Language', 'settings.theme': 'Theme',
      'settings.theme.light': 'Light', 'settings.theme.dark': 'Dark', 'settings.theme.system': 'As the system',
      'settings.horizon': 'Load check horizon',
      'settings.blockedHint': 'How many working days an item may stay Blocked before it is a problem.',
      'settings.horizonHint': 'How many weeks ahead the load is checked against the norm. Half a year at most.',
     
      'rule.noRate': 'No rate for the payment day', 'warn.noRate': '{amount} received {date}, but that day’s rate is not recorded',
      'grid.inherited.parent': 'the parent’s dates', 'grid.inherited.epic': 'the milestone’s dates', 'grid.foldAll': 'Fold all', 'grid.unfoldAll': 'Unfold all', 'grid.timeOffOf': '{name}: {note}', 'item.timeOff': 'Time off', 'item.placedOn': 'on the chart: {what}', 'item.timeOffLine': '{name}: {dates} · {note}',
      'pay.group': '{n} · {sum}', 'pay.kpi.overdueOpen': 'Show overdue payments', 'problems.only': 'Showing only: {rule}', 'problems.all': 'All problems',
      'pay.inUsd': 'In $', 'pay.rateMissing': 'no rate', 'pay.rateMissingTip': 'The NBU had no rate for that day and none was typed; counted at the planning rate for now. Fix it in the receipt’s row.',
      'pay.converted': 'converted {date}: {amount} at {rate} = {usd}', 'pay.fx': 'exchange difference {fx}', 'pay.held': 'not converted {amount}',
      'pay.receivedFx': '{usd} at the payment days’ rates', 'pay.fxTotal': 'exchange difference {fx}', 
      'pay.table.fx': 'Exchange difference', 
      'settings.projectsHint': 'A project switched off leaves the portfolio, the project picker, the filter, payments, sub-tasks in People and problems. Switch it on and it comes back.',
      'settings.projectsFind': 'Find a project', 'settings.projectsShown': '{n} of {total} shown', 'settings.projectsAll': 'All', 'settings.projectsNone': 'None', 'settings.projectsNoMatch': 'No project by that name.',
      'settings.emptyProjects': 'Empty projects', 'settings.emptyProjectsHint': 'A project with no milestones and no open items. Hidden ones count in “Projects hidden” above the chart.',
      'settings.hiddenMoney': 'Money of switched-off projects', 'settings.hiddenMoney.count': 'Count', 'settings.hiddenMoney.skip': 'Leave out',
      'settings.hiddenMoneyHint': 'A client’s debt does not vanish when its project is hidden, so by default its payments stay in the Payments totals, marked. People’s load always counts every project.',
      'grid.weekLogged': 'Week of {date}: logged {text}', 'legend.loadFact': 'Logged', 'legend.loadPlan': 'Planned', 'settings.tabs': 'Settings sections', 'settings.tab.app': 'App', 'settings.tab.rules': 'Rules', 'settings.colPerson': 'Person', 'settings.colHours': 'Hours a month', 'settings.hoursOf': 'Hours a month: {name}', 'setup.projects': 'Set up projects', 'setup.people': 'Set up people', 'setup.payHint': 'A new rate applies from the «From» day (today unless you pick one); an existing rate’s own day fixes that rate. Rates are saved together, with a comment.', 'cost.kind.fee': 'Commission', 'cost.f.payments': 'For which payments', 'cost.f.paymentsHint': 'The client payments the fee was paid for; one or several. The cost is split between their projects.', 'cost.f.paymentsNone': 'None chosen', 'cost.f.vendorFee': 'To', 'cost.f.feeProjectHint': 'With no payment chosen: this project’s cost, or shared.', 'cost.f.feeSplit': 'Split by projects: {split}', 'cost.feesOf': 'Commissions out of this payment', 'cost.addFee': 'Add a commission', 'cost.feeNone': 'No commission out of this payment.', 'form.chosenN': '{n} chosen', 'cost.fee.titleHint': 'For example: «Agency 10%», «Referral for two clients»', 'pay.m.paidOut': 'Paid out', 'pay.m.paidOutOpen': 'Commissions and referral fees - in Procurement', 'pay.m.net': 'Net', 'setup.leadProjects': 'Which projects show, in what order (drag ⠿) and with what priority. Everything applies at once.', 'setup.lead': 'Who shows, in what order (drag ⠿), the hours norm and pay. Showing, order and hours apply at once.', 'setup.col.basis': 'Paid', 'setup.col.amount': 'Amount', 'setup.col.currency': 'Currency', 'setup.col.from': 'From', 'setup.col.periods': 'Periods', 'setup.pay.basisOf': 'Paid: {name}', 'setup.pay.amountOf': 'Amount: {name}', 'setup.pay.currencyOf': 'Currency: {name}', 'setup.pay.fromOf': 'From which day: {name}', 'setup.pay.new': 'New rate from {date}', 'setup.pay.fix': 'Fixing the rate from {date}', 'setup.pay.periodsOf': 'Pay periods: {name}', 'setup.pay.drop': 'Delete the rate {what}', 'setup.pay.undrop': 'Restore', 'setup.pay.dropped': 'to be deleted', 'setup.pay.changes': 'Rates: {n} changed', 'setup.pay.discard': 'Discard changes', 'grid.colResize': 'Width of the «{name}» column', 'filter.button': 'Filters', 'filter.reset': 'Reset', 'filter.done': 'Done', 'filter.summary': 'Summary', 'nav.label': 'Sections', 'nav.plan': 'Plan', 'nav.money': 'Money', 'nav.fold': 'Fold the menu', 'nav.unfold': 'Unfold the menu', 'nav.who': 'Who are you?', 'nav.data': 'Data', 'nav.times': 'Jira {jira} · payments {pay}', 'nav.timesJira': 'Jira {jira}', 'settings.you': 'You', 'settings.youHint': 'Payments, purchases and rates are entered in your name.', 'settings.colPay': 'Pay', 'settings.payOf': 'Pay: {name}', 'settings.hoursHint': 'Hours a month is the load norm over the month’s working days; a grey number is the default. Finance also uses it to price a salary by the hour in forecasts.', 'settings.peopleFind': 'Find a person', 'settings.peopleNoMatch': 'Nobody found', 'settings.peopleOrderHint': 'Set the order by dragging ⠿: People and the person filter follow it.', 'settings.movedTo': '{name}: place {n} of {total}', 'settings.prioRange': 'A whole number from 0 to 100', 'settings.prioTaken': 'Already {name}’s', 'settings.outOfRange': 'From {lo} to {hi}', 'settings.dragOf': 'Drag {name}; ↑ ↓ move it', 'settings.priorityOf': 'Priority: {name}', 'settings.colProject': 'Project', 'settings.colPriority': 'Priority', 'settings.priorityHint': 'Set the order by dragging ⠿ or by a priority from 1 to 100: the higher, the earlier the project in Portfolio, the project picker and Payments; no two numbers alike. An empty field or 0 means no priority yet: such projects come after the others, by name.', 'settings.priorityNone': 'not set', 'settings.peopleHint': 'A person switched off leaves People, the person filter, the load and the load and time-off problems. Their items and their name in the history stay.',
      'filter.hidden': 'Projects hidden: {n}', 'filter.hiddenTip': 'Which projects are hidden: in the projects’ setup (the gear in the list’s corner)', 'pay.kpi.withHidden': 'including payments of {n}',
      'settings.emptyMonths': 'Months without payments', 'settings.emptyMonths.show': 'Show', 'settings.emptyMonths.hide': 'Hide',
      'settings.emptyMonthsHint': 'A month with nothing by contract, nothing expected and nothing received. Shown, it is a column of dashes in the money table; hidden, the table counts them under it.',
      'pay.hiddenMonths': 'Months without payments hidden: {n}. Show them in Settings → Rules.',
      'meta.noDue': '{n} without a due date',
      'stepper.less': 'Less', 'stepper.more': 'More',
      'compare.baseline': 'Baseline', 'compare.aDay': 'Any day', 'baseline.fix': 'Fix the plan', 'baseline.fixTip': 'Save today’s plan as approved: you can compare with it later', 'baseline.title': 'Fix a baseline', 'baseline.lead': 'A baseline is an approved version of the schedule (PMBOK). Its name and moment are saved; the plan itself is rebuilt from Jira’s history whenever you compare with it.', 'baseline.g': 'Baseline', 'baseline.name': 'Name', 'baseline.nameHint': 'For example: “Contract signed”, “Plan for January”', 'baseline.at': 'Moment', 'baseline.now': 'Today’s plan, {date}', 'baseline.list': 'Already fixed', 'baseline.none': 'No baselines yet.', 'baseline.save': 'Fix', 'baseline.err.name': 'Name the baseline.', 'log.baseline.add': 'Baseline “{name}” on {date}', 'compare.dayBack': 'A day earlier', 'compare.dayOn': 'A day later',
      'filter.toolbar': 'Filters', 'filter.project': 'Project', 'filter.allProjects': 'All projects', 'filter.person': 'Person', 'filter.everyone': 'Everyone',
      'filter.status': 'Status', 'filter.anyStatus': 'Any status', 'filter.todo': 'To Do', 'filter.progress': 'In progress', 'filter.blocked': 'Blocked', 'filter.done': 'Done',
      'filter.onlyProblems': 'Only problems', 'zoom.label': 'Zoom', 'zoom.day': 'Day', 'zoom.week': 'Week', 'zoom.month': 'Month', 'zoom.quarter': 'Quarter',
      'compare.button': 'Compare', 'compare.region': 'Compare with a past day', 'compare.with': 'Compare with', 'compare.slider': 'Day to compare with',
      'compare.later': 'later', 'compare.earlier': 'earlier', 'compare.new': 'new', 'compare.closed': 'closed', 'compare.historyFrom': 'History starts {date}', 'compare.stop': 'Stop comparing',
      'panel.close': 'Close', 'dialog.full': 'Full screen', 'dialog.window': 'Normal size', 'item.epicMilestone': 'Milestone epic', 'item.epicLoe': 'LOE epic', 'item.story': 'Story', 'item.task': 'Task', 'item.bug': 'Bug', 'item.subtask': 'Sub-task',
      'item.project': 'Project', 'item.parent': 'Parent', 'item.milestone': 'Milestone', 'item.assignee': 'Assignee', 'item.noAssignee': 'No assignee',
      'item.start': 'Start', 'item.due': 'Due', 'item.hours': 'Hours', 'item.hoursOf': '{spent} of {est} · {pct}%', 'item.noEstimate': 'No estimate',
      'item.moves': 'Milestone moves', 'item.mm.first': 'First due date', 'item.mm.now': 'Due now', 'item.mm.count': 'Moves', 'item.mm.times': '{n}×', 'item.mm.never': 'never moved', 'item.g.main': 'The item',
      'item.blockedBy': 'Blocked by', 'item.blocks': 'Blocks', 'item.items': 'Items', 'item.subtasks': 'Sub-tasks',
      'item.history': 'History of its dates', 'item.noHistory': 'No date changes since {date}.', 'item.openJira': 'Open in Jira',
      'field.due': 'Due', 'field.start': 'Start',
      'problems.title': 'Problems', 'problems.none': 'No rule is broken in what the filters show.',
      'rule.afterMilestone': 'Ends after its milestone', 'rule.afterParent': 'Sub-task ends after its parent', 'rule.beforeBlocker': 'Starts before its blocker ends',
      'rule.noMilestoneDate': 'Milestone with no due date', 'rule.overdue': 'Overdue and not done', 'rule.parentMismatch': 'Item and sub-tasks disagree',
      'rule.noEstimate': 'In progress with no estimate', 'rule.overNorm': 'Over the weekly norm', 'rule.dayOff': 'Planned on a day off', 'rule.blockedLong': 'Blocked too long',
      'warn.afterMilestone': 'Ends {due}, after its milestone “{ms}” ({msDue})', 'warn.afterParent': 'Ends {due}, after its parent {parent} ({parentDue})',
      'warn.beforeBlocker': 'Starts {start}, before {blocker} that blocks it ends ({blockerDue})', 'warn.noMilestoneDate': 'Milestone “{ms}” has no due date',
      'warn.overdue': 'Overdue since {due}, status {status}', 'warn.doneOpenSub': 'Done in Jira, but a sub-task is still open', 'warn.subsDoneOpen': 'Every sub-task is done, but the item is not',
      'warn.noEstimate': 'In progress with no estimate', 'warn.dayOff': 'Planned on {person}’s day off ({date})',
      'warn.blockedLong': 'Blocked for {days}, limit {limit}: {note}', 'warn.dayOffMany': 'Planned over {person}’s days off: {days} from {date}', 'warn.noBlockNote': 'no comment says what blocks it', 'warn.overNorm': '{planned} h planned in the week of {week}, norm {norm} h',
      'changes.period': '{n} from {from} to {to}', 'changes.when': 'When', 'changes.item': 'Item', 'changes.project': 'Project', 'changes.date': 'Date',
      'changes.from': 'From', 'changes.to': 'To', 'changes.shift': 'Shift', 'changes.who': 'Who', 'changes.removed': 'removed',
      'changes.emptyTitle': 'No date changes in this period', 'changes.emptyBody': 'Every date change made in Jira since the compared day shows here.',
      'legend.label': 'Legend', 'legend.todo': 'To Do', 'legend.progress': 'In progress', 'legend.blocked': 'Blocked', 'legend.done': 'Done',
      'legend.critical': 'Critical path', 'legend.milestone': 'Milestone', 'legend.late': 'Late or at risk', 'legend.today': 'Today', 'legend.compared': 'Compared day',
      'grid.item': 'Item', 'grid.project': 'Project', 'grid.person': 'Person', 'grid.timeline': 'Timeline', 'grid.timeOff': 'Time off',
      'grid.show': 'Show sub-tasks of {name}', 'grid.hide': 'Hide sub-tasks of {name}', 'grid.problems': '{n} problems', 'grid.load': 'Planned hours per week',
      'grid.milestone': 'Milestone {name}, due {due}', 'grid.lateMark': ', late', 'grid.riskMark': ', at risk', 'grid.blocks': '{a} blocks {b}',
      'grid.week': 'Week of {date}: planned {text}', 'grid.weekNow': 'This week: logged {logged}{items}, planned {planned}, norm {norm}', 'grid.hoursOff': ', away: {n}', 'grid.partOffOf': '{name}: away {hours} — {note}', 'grid.daysOff': ', {n} day(s) off',
      'meta.noPriority': 'no priority', 'view.costs': 'Procurement',
      'view.finance': 'Finance', 'fin.period': 'Period', 'fin.period.month': 'Month', 'fin.period.quarter': 'Quarter', 'fin.period.year': 'Year', 'fin.period.all': 'All time', 'fin.sum.received': 'Received', 'fin.sum.cost': 'Costs', 'fin.sum.margin': 'Margin', 'fin.sum.marginOf': '{pct} of what came in', 'fin.sum.hours': 'Hours', 'fin.tip.received': 'Money that came from clients in the period, at the payment day’s rate. Counted when the money arrives, not by invoices.', 'fin.tip.cost': 'Labour, project purchases and overhead in the period.', 'fin.tip.margin': 'Received minus costs. The percent is of what came in.', 'fin.tip.labour': 'What the work cost. Hourly people: Jira hours × that day’s rate. Salaried people: the month’s salary split over the projects by the hours they logged on each.', 'fin.tip.direct': 'The project’s own costs: its purchases (tools, contractors, one-off buys) and money paid out for it - referral shares, agency fees.', 'fin.tip.shared': 'Shared purchases, money paid out with no project, and pay that went to no project (the PM, management, time between projects), split over the projects every month by hours.', 'fin.tip.budget': 'The cost baseline (PMBOK): what the project’s work and purchases may cost in all. Set in the project’s window.', 'fin.tip.eac': 'Forecast cost at completion: spent so far + the tasks’ remaining estimates at their assignees’ rates today + the project’s purchases until its last due date.', 'fin.tip.vac': 'Budget minus forecast. Below zero, the project will cost more than approved.', 'fin.hint.shared': 'Shared purchases, payouts and pay on no project, by hours', 'fin.hint.eac': 'Spent + remaining estimates + purchases to the end', 'fin.hint.vac': 'Budget minus forecast', 'fin.projects': 'Projects', 'fin.projectsNote': '{period}; budget and forecast to the project’s end', 'fin.toEnd': 'To the end', 'fin.toEndOf': 'To the end · {date}', 'fin.total': 'Total', 'fin.col.received': 'Received', 'fin.col.hours': 'Hours', 'fin.col.labour': 'Labour', 'fin.col.direct': 'Direct', 'fin.col.shared': 'Overhead', 'fin.col.margin': 'Margin', 'fin.col.pct': '%', 'fin.col.budget': 'Budget', 'fin.col.eac': 'Forecast', 'fin.col.vac': 'Variance', 'fin.unallocated': 'Overhead {sum} not split: no hours were logged in those months', 'fin.unrated': '{hours} with no rate — not counted in labour', 'fin.months': 'Money by month', 'fin.m.in': 'In', 'fin.m.labour': 'Labour', 'fin.m.direct': 'Direct costs', 'fin.m.shared': 'Overhead', 'fin.m.net': 'Net', 'fin.m.cum': 'Running total', 'fin.pay': 'People’s pay', 'fin.basis.hour': 'Hourly', 'fin.basis.month': 'Monthly', 'fin.rate.hour': '{money} an hour', 'fin.rate.month': '{money} a month', 'fin.rate.none': 'no rate', 'fin.rate.planned': 'upcoming', 'fin.rate.noneYet': 'No rate yet: this person’s hours are not in labour.', 'fin.rate.new': 'New rate', 'fin.rate.since': 'From {from}', 'fin.rate.span': '{from} – {to}', 'fin.rate.titleNew': 'New rate · {name}', 'fin.rate.titleEdit': 'Fix the rate · {name}', 'fin.rate.delTitle': 'Delete the rate {rate} from {date}?', 'fin.rate.delBody': 'Those days’ hours are counted at the rate before, or stay without a rate.', 'fin.g.pay': 'Pay', 'fin.g.periods': 'Pay by period', 'fin.g.budget': 'Budget', 'fin.f.basis': 'Paid', 'fin.f.basisHint': 'Hourly: hours × rate. Salary: split over the projects by the month’s hours.', 'fin.f.rate': 'Rate an hour', 'fin.f.salary': 'Salary a month', 'fin.f.implied': '≈ {rate} an hour at {hours} h a month', 'fin.f.from': 'From', 'fin.f.fromHint': 'From this day. The past is not recounted.', 'fin.err.sameDay': 'A rate already starts that day — fix that one.', 'fin.notFound': 'This is no longer in the data.', 'fin.budget.set': 'Set the budget', 'fin.budget.edit': 'Change the budget', 'fin.budget.title': 'Budget · {name}', 'fin.budget.none': 'not set', 'fin.budget.lead': 'The budget is what the project’s work and purchases may cost in all (the cost baseline). The forecast is measured against it.', 'fin.budget.hint': 'Forecast now: {eac}', 'fin.fc.actual': 'Spent in all', 'fin.fc.work': 'Work left', 'fin.fc.workHint': '{hours} by estimates × the assignees’ rates', 'fin.fc.direct': 'Purchases to the end', 'fin.fc.contract': 'By contracts', 'fin.fc.margin': 'Forecast margin', 'fin.fc.marginHint': 'By contracts minus forecast cost', 'log.rate.add': '{name}: {rate} from {date}', 'log.rate.edit': '{name}: {what}', 'log.rate.delete': '{name}: rate {rate} from {date} deleted', 'log.budget.set': 'Budget {amount}', 'log.budget.edit': 'Budget {from} → {to}', 'log.f.basis': 'paid',
      'cost.panel': 'Procurement', 'cost.add': 'Add a procurement', 'cost.addShort': 'Add', 'cost.g.what': 'What we buy', 'cost.g.money': 'How much and when', 'cost.g.who': 'Who looks after it', 'cost.f.perMonthHint': 'Worked out, in {cur}', 'cost.f.seatsHint': 'When we pay per seat or licence', 'cost.shared': 'Shared — the whole company', 'cost.sharedNote': 'not split by project until the P&L spreads them', 'cost.notFound': 'There is no such procurement: it may have been deleted.', 'cost.emptyTitle': 'No procurements yet', 'cost.emptyBody': 'Tools, contractors and purchases will be here: per project and shared by the company.', 'cost.kind.tool': 'Tool', 'cost.kind.contractor': 'Contractor', 'cost.kind.other': 'One-off purchase', 'cost.billing.month': 'Monthly', 'cost.billing.year': 'Yearly', 'cost.billing.once': 'Once', 'cost.amount.month': '{money} a month', 'cost.amount.year': '{money} a year', 'cost.amount.once': '{money} once', 'cost.since': 'since {date}', 'cost.per.month': 'a month', 'cost.per.year': 'a year', 'cost.per.once': 'once', 'cost.seats': '{n} seats', 'cost.state.active': 'Active', 'cost.state.planned': 'Planned', 'cost.state.ended': 'Ended', 'cost.state.paid': 'Paid', 'cost.col.what': 'Procurement', 'cost.col.month': 'A month', 'cost.col.dates': 'Term', 'cost.sum.total': 'Total for {month}', 'cost.sum.direct': 'Per project', 'cost.sum.shared': 'Shared', 'cost.sum.sharedTip': 'Indirect costs (PMBOK): what serves the whole company, not one project — Jira, mail, shared subscriptions. In Finance they are split over the projects by hours; here they stay apart.', 'cost.sum.active': 'Active', 'cost.form.add': 'New procurement', 'cost.f.title': 'What we buy', 'cost.f.titleHint': 'As on the invoice or the subscription page: «Claude Team», «Landing page illustrations»', 'cost.f.vendor': 'Vendor', 'cost.f.kind': 'Type', 'cost.f.project': 'Belongs to', 'cost.f.directHint': 'A direct cost of the project', 'cost.f.sharedHint': 'Serves the whole company; spread over the projects later, in the P&L', 'cost.f.amount': 'Amount', 'cost.f.currency': 'Currency', 'cost.f.billing': 'How we pay', 'cost.f.from': 'From', 'cost.f.paidOn': 'Paid on', 'cost.f.to': 'To', 'cost.f.toHint': 'Empty: until cancelled', 'cost.f.toClear': 'Remove the end date', 'cost.f.seats': 'Seats', 'cost.f.owner': 'Owner', 'cost.f.ownerNone': 'Not set', 'cost.f.note': 'Note', 'cost.err.title': 'Say what we buy', 'cost.err.amount': 'The amount is 0 or more', 'cost.err.to': 'Not before the start date', 'cost.err.seats': 'A whole number, 1 or more', 'cost.del.title': 'Delete «{title}»?', 'cost.del.body': 'The procurement leaves the list and the month totals. Its history stays in the database.', 'log.cost.add': 'Added: {title}, {amount}, {where}', 'log.cost.edit': 'Changed: {what}', 'log.cost.delete': 'Deleted: {title}, {amount}', 'log.f.title': 'title', 'log.f.vendor': 'vendor', 'log.f.kind': 'type', 'log.f.project': 'belongs to', 'log.f.from': 'from', 'log.f.to': 'to', 'log.f.seats': 'seats', 'log.f.owner': 'owner', 'log.f.note': 'note', 'toast.deleted': 'Deleted: {what}', 'load.under': 'Underload', 'load.ok': 'Within the norm', 'load.over': 'Overload', 'settings.loadUnder': 'Underload — below', 'settings.loadUnderHint': 'The share of the week\'s norm below which a person has free hours (usually 70–80%).', 'settings.loadOver': 'Overload — above', 'settings.loadOverHint': 'The share of the week\'s norm above which a person is overloaded; such weeks go to Problems.', 'grid.labelResize': 'List width', 'grid.labelResizeHint': 'Drag, or ← → on the keyboard; double-click to reset', 'toast.close': 'Close', 'toast.saved': 'Saved: {what}', 'toast.refreshed': 'Data refreshed', 'grid.prio': 'Prio.', 'grid.prioTip': 'The project\'s priority: from the page «Which project goes first?» or from Settings. The higher, the earlier in the list. «—» means no priority yet: such projects come after the others.', 'meta.milestones': '{n}', 'meta.late': 'at risk: {n}', 'meta.due': 'due {date}', 'meta.moved': 'moved {n}×', 'meta.noDue': 'no due date', 'meta.ongoing': 'no deadline', 'chart.marks': 'Milestones', 'evm.band.over': 'Overrun', 'evm.band.range': 'Forecast range', 'evm.budget': 'Budget {h}', 'evm.budgetName': 'Budget', 'evm.eacEnd': 'EAC {eac}\n+{over}', 'evm.rangeVal': '{lo} – {hi}', 'chart.keys': 'the ← → keys show the values point by point, Home and End the first and last, Esc hides them', 'filter.onlyDated': 'Only with deadlines', 'settings.colDeadline': 'Deadline', 'settings.deadlineOf': 'Deadline of “{name}”', 'deadline.dated': 'Dated', 'deadline.ongoing': 'Ongoing', 'settings.deadlineHint': 'Dated: a project with dates - its milestones have due dates, Portfolio shows whether it is on time; a milestone with no date is a problem. Ongoing: work with no end date - outsourcing by the month or hour, our own product; done when there is time. Its milestones need no dates, its schedule (SPI) is not judged; hours, load, CPI and payments count as usual.', 
      'tag.new': 'new', 'tag.closed': 'closed', 'tag.canceled': 'canceled',
      'state.emptyTitle': 'Nothing in Jira CR yet', 'state.emptyBody': 'Items appear here after the next pull of the Jira mirror.',
      'state.noMatchTitle': 'No items match these filters', 'state.noMatchBody': 'Change a filter or clear them to see the whole plan.', 'state.clearFilters': 'Clear filters',
      'state.errorTitle': 'Couldn’t read the Jira mirror', 'state.errorBody': 'The chart reads jira/raw on this machine. Run the pull script, then try again.', 'state.retry': 'Try again',
      'state.offlineTitle': 'No connection', 'state.offlineBody': 'The chart could not reach the mirror. Nothing has changed in Jira.', 'state.loading': 'Loading the plan',
      'strip.refreshFailed': 'Couldn’t refresh · showing {what}. Refresh to try again.', 'strip.offline': 'No connection · showing {what}',
      'status.To Do': 'To Do', 'status.In Progress': 'In Progress', 'status.In Review': 'In Review', 'status.Blocked': 'Blocked', 'status.Done': 'Done', 'status.Canceled': 'Canceled',
      'date.none': 'No date', 'date.noShift': 'no change', 'date.shift': '{sign}{n} d', 'hours.unit': 'h',
    },
  };
  const CAL = {
    ru: { wd: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'], wdShort: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'], mon: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], monName: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'], monText: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'], q: 'кв.', monScale: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'] },
    en: { wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], wdShort: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], monName: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], monText: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], q: 'Q', monScale: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] },
  };
  const cache = {};

  /**
   * The words and formats of one language, as one object the page passes down through context.
   *
   * @remarks
   * `make(lang)` returns `{lang, t, plural, cal, fmtDate, fmtMonth, dayLetter, fmtShift, fmtHours, fmtQuarter}`:
   * - `t(key, vars)` - the word; `{name}` in it is replaced from `vars`; a missing key shows as itself
   * - `plural(n, {ru: [one, few, many], en: [one, other]})` - «1 веха, 2 вехи, 5 вех»
   * - `fmtDate(iso, {year, short})` - «ср 2 дек» / «Wed 2 Dec»; a missing date writes «Нет даты»
   * - `fmtMonth(dayNum, short)`, `dayLetter(dayNum)` (two letters: «пн» / «Mo»), `fmtQuarter(q, year)` - the scale's words
   * - `fmtShift(days)` - a mark's shift, short: «+3 дн.» / «+3 d», a true minus sign; `fmtHours(h)` - «7,5 ч» / «7.5 h»
 * - `fmtDays(n)` - days inside a sentence, in full: «15 дней» / «15 days»; `fmtMonthText(n)` - «декабрь 2026»
 * - `fmtMoney(amount, currency, {compact})` - «12 000 €» / «€12,000»; compact «18 тыс. $» / «$18K»
   * Objects are cached, so the same language is the same object and context consumers do not redraw for nothing.
   */
  function make(lang) {
    const l = S[lang] ? lang : 'ru';
    if (cache[l]) return cache[l];
    const words = S[l], c = CAL[l];
    const D = NS.GanttDates;
    const t = (key, vars) => {
      let s = words[key];
      if (s == null) return key;
      if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : vars[k]));
      return s;
    };
    const plural = (n, forms) => {
      const f = forms[l];
      if (l === 'en') return n + ' ' + (n === 1 ? f[0] : f[1]);
      const a = Math.abs(n) % 100, b = a % 10;
      return n + ' ' + (a > 10 && a < 20 ? f[2] : b === 1 ? f[0] : b >= 2 && b <= 4 ? f[1] : f[2]);
    };
    const fmtDate = (iso, opts) => {
      if (!iso) return t('date.none');
      const o = opts || {};
      const n = D.dayNum(iso);
      const d = new Date(n * 86400000);
      const body = d.getUTCDate() + ' ' + c.mon[d.getUTCMonth()] + (o.year ? ' ' + d.getUTCFullYear() : '');
      return o.short ? body : c.wd[D.weekday(n)] + ' ' + body;
    };
    // a week on the scale: «1–7 дек» inside one month, «30 ноя – 6 дек» across two (the en dash, spaced only across)
    const fmtWeek = (n) => {
      const a = new Date(n * 86400000), b = new Date((n + 6) * 86400000);
      if (a.getUTCMonth() === b.getUTCMonth()) return l === 'en' ? a.getUTCDate() + '–' + b.getUTCDate() + ' ' + c.mon[b.getUTCMonth()] : a.getUTCDate() + '–' + b.getUTCDate() + ' ' + c.mon[b.getUTCMonth()];
      return a.getUTCDate() + ' ' + c.mon[a.getUTCMonth()] + ' – ' + b.getUTCDate() + ' ' + c.mon[b.getUTCMonth()];
    };
    const fmtMonth = (n, short) => {
      const d = new Date(n * 86400000);
      // on the scale a month stands alone: «май», not the «мая» of a date
      return short ? c.monScale[d.getUTCMonth()] : c.monName[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
    };
    const dayLetter = (n) => c.wdShort[D.weekday(n)];
    // a month inside a sentence: lowercase in Russian, the full name in English («декабрь 2026» / «December 2026»)
    const fmtMonthText = (n) => { const d = new Date(n * 86400000); return c.monText[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
    // a number of calendar days in a sentence: the full plural («15 дней» / «15 days»)
    const fmtDays = (n) => plural(n, { ru: ['день', 'дня', 'дней'], en: ['day', 'days'] });
    const fmtQuarter = (q, year) => (l === 'ru' ? q + ' ' + c.q : 'Q' + q) + ' ' + year;
    const fmtShift = (days) => {
      if (!days) return t('date.noShift');
      return t('date.shift', { sign: days > 0 ? '+' : '−', n: Math.abs(days) });
    };
    const fmtHours = (h) => {
      if (h == null) return t('item.noEstimate');
      const v = String(Math.round(h * 10) / 10);
      return (l === 'ru' ? v.replace('.', ',') : v) + ' ' + t('hours.unit');
    };
    // money: «12 000 €» / «€12,000»; compact for a row's label: «18 тыс. $» / «$18K»
    const fmtMoney = (amount, currency, opts) => {
      const o = opts || {};
      try {
        return new Intl.NumberFormat(l === 'ru' ? 'ru-RU' : 'en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol',
          // `exact`: the cents a payment really has («4 985,50 $»), where one record is read (the payment and procurement windows)
          maximumFractionDigits: o.exact ? 2 : 0, notation: o.compact ? 'compact' : 'standard' }).format(amount);
      } catch (e) { return Math.round(amount) + ' ' + currency; }
    };
    cache[l] = { lang: l, t, plural, cal: c, fmtDate, fmtWeek, fmtMonth, fmtMonthText, dayLetter, fmtQuarter, fmtShift, fmtDays, fmtHours, fmtMoney };
    return cache[l];
  }

  return { make, LANGS: ['ru', 'en'] };
})();

/** The language the page draws in, passed down from GanttApp; Russian when nothing provides one. */
const GanttI18nContext = React.createContext(null);

/**
 * The current language's words and formats, for any component below a `GanttI18nContext` provider.
 *
 * @remarks
 * Outside a provider (a component card, a test) it answers in Russian, the page's default.
 */
function useI18n() {
  return React.useContext(GanttI18nContext) || GanttI18n.make('ru');
}

Object.assign(NS, { GanttI18n, GanttI18nContext, useI18n });

// src/data/ganttIndex.js
/**
 * The plan's lookups, built once per plan and reused by every rule and view.
 *
 * @remarks
 * Every view asks «children of X», «sub-tasks under X», «the plan on day D», «the critical path of epic E» many times
 * per render. Each answer is computed once per plan object and kept here, keyed by the plan, so a real Jira of
 * thousands of items costs one pass, not one pass per row.
 * @module
 */

/**
 * Lookups over one plan, cached per plan object.
 *
 * @remarks
 * `GanttIndex.of(data)` returns:
 * - `kids(key)` - the item's direct children; `subtasksUnder(key)` - every sub-task below it, at any depth
 * - `blockersOf(key)` - the items whose «Blocks» link points at it
 * - `memo(name, key, compute)` - a value computed once per plan and key (plans of past days, critical paths)
 *
 * A new plan (after «Обновить» reads the mirror) is a new object, so its index is built afresh; the old one is
 * dropped with it.
 */
const GanttIndex = (function () {
  const cache = new WeakMap();
  /**
   * The plan's index, built once per plan object: `{kids, subtasksUnder, blockersOf, memo}`.
   *
   * @remarks
   * `kids(key)` - direct children; `subtasksUnder(key)` - every sub-task below; `blockersOf(key)` - the items that block
   * it; `memo(name, key, compute)` - a per-plan cache for derived figures.
   */
  function of(data) {
    let ix = cache.get(data);
    if (ix) return ix;
    const kidsOf = {}, blockersOf = {}, store = {}, under = {};
    data.items.forEach((i) => {
      if (i.parent) (kidsOf[i.parent] = kidsOf[i.parent] || []).push(i);
      i.blocks.forEach((b) => { (blockersOf[b] = blockersOf[b] || []).push(i); });
    });
    const kids = (key) => kidsOf[key] || [];
    function subtasksUnder(key) {
      if (under[key]) return under[key];
      const out = [];
      kids(key).forEach((c) => { if (c.type === 'subtask') out.push(c); else out.push.apply(out, subtasksUnder(c.key)); });
      under[key] = out;
      return out;
    }
    function memo(name, key, compute) {
      const m = (store[name] = store[name] || {});
      if (!(key in m)) m[key] = compute();
      return m[key];
    }
    ix = { kids, subtasksUnder, blockersOf: (key) => blockersOf[key] || [], memo };
    cache.set(data, ix);
    return ix;
  }
  /**
   * The projects a scope names, for every figure that can be narrowed to some projects: `null` for all of them
   * (nothing, `'all'` or an empty list), else a list of ids. A filter holds a list; an older caller may still pass one id.
   */
  function projects(scope) {
    if (scope == null || scope === 'all') return null;
    const ids = Array.isArray(scope) ? scope : [scope];
    return ids.length ? ids : null;
  }
  return { of, projects };
})();

NS.GanttIndex = GanttIndex;

// src/data/ganttSettings.js
/**
 * The settings: language, theme, the two limits the warnings use, and what the page shows (months without payments,
 * projects switched off, empty projects).
 * @module
 */

/**
 * The settings a viewer changes in «Настройки», with their bounds, defaults and their place in the browser.
 *
 * @remarks
 * - `lang` - `ru` (default) or `en`; the viewer's own (below)
 * - `theme` - `light` (default), `dark` or `system` (follows the computer); the viewer's own
 * - `blockedLimit` - working days an item may stay Blocked before it is a problem: 1…20, default 3
 * - `horizonWeeks` - how many weeks ahead the load is checked against the norm: 1…26 (half a year), default 6
 * - `loadUnder`, `loadOver` - a week's load as a share of its norm: below `loadUnder` % it is underload (free hours),
 *   above `loadOver` % overload, between them within the norm. 0…95 (default 70) and 100…200 (default 100): the
 *   usual resource-heatmap band (70–80 % is the sustainable utilisation; above 100 % is over capacity)
 * - `labelW` - the width of the chart's list column's name part in pixels, 200…720, or null (the design's 320/400); dragged by
 *   the viewer at the column's edge
 * - `colW` - the chart list's figure columns' widths by key (`{prio: 80}`), 56…240 px each; dragged at a column's
 *   edge; the viewer's own
 * - `summary` - the views' summary shown under the top bar (earned value, money by month, totals; default true); the
 *   viewer's own
 * - `rail` - the side menu folded to its icons (default false: open, with the names); the viewer's own
 * - `emptyMonths` - months without payments in the Payments view's month table: `show` (default, a column of dashes)
 *   or `hide` (the table drops those columns and says how many it hid)
 * - `hiddenProjects` - ids of projects switched off (default none: every project shows until someone switches it off).
 *   A switched-off project leaves the Portfolio, the Project picker and filter, the Payments rows, People's sub-task
 *   rows and Problems; the filter bar says how many are switched off and opens Settings
 * - `emptyProjects` - `show` (default) or `hide`: a project with no milestones and no open items
 * - `hiddenMoney` - `count` (default) or `skip`: whether money of switched-off projects stays in the Payments
 *   totals. Counted by default, because what a client owes does not stop being owed when a project leaves the view
 *   (a receivable is the company's, not a view's); the view then says «включая оплаты 1 скрытого проекта». A person's load
 *   always counts the work of every project: hiding a project does not make anyone free
 *
 * - `hiddenPeople` - people switched off by hand (ids): accounts that never work on the plan (the Jira automation bot,
 *   a founder who only moves dates). A switched-off person leaves the People view, the Person filter, the load and the
 *   people rules (overNorm, dayOff); their items stay where they are, and their name stays wherever it is a fact
 *   (an item's assignee, who moved a date, who entered a payment)
 * - `deadlines` - how a project is run, set here: `{<project id>: 'dated' | 'ongoing'}` - `dated` works to dates (its
 *   milestones have due dates, «on time / late» applies), `ongoing` is work with no end date (outsourcing paid by the
 *   month or hour, our own product): its undated milestones are not a problem and its schedule is not judged. A project
 *   not named keeps the plan's own (`GanttProject.deadlines`, `dated` by default).
 * - `priorities` - a project's priority set here, `{<project id>: 0…100}` (100 goes first): the order of Portfolio, the
 *   Project picker and filter, Payments and Settings' list. A project with none keeps the plan's own (the priority page
 *   «Which project goes first?»). No two projects share one of 1…100; 0 means no priority yet («приоритет не задан»),
 *   which any number of projects may hold: they come after the ranked ones, by name. Shared like every setting the host keeps, so the whole
 *   team sees one order
 * - `peopleOrder` - people's ids in the order set by dragging in Settings: the order of the People view and the person
 *   filter; anyone not in it follows in the plan's order
 *
 * - `people` - per person, `{<person id>: {hours?: 0…300}}`: `hours` - working hours a month, their load's norm,
 *   spread over the month's working days (a week's norm is its working days' share, less days off); none keeps the
 *   morning bot's weekly norm. (Pay is not a setting: it is kept with its history in «Финансы», `rates`.)
 *
 * Where they live: `lang`, `theme`, `labelW`, `colW`, `rail` and `summary` (`PERSONAL`) are the viewer's own and always stay in this browser. The rest is
 * shared: with a `settings` prop the host keeps it (one set for everyone who opens the Gantt, on the server) and saves
 * what `onSettings` hands back (`shared(s)`); without it, `load()` / `save(s)` keep it in this browser too.
 * `clamp(s)` brings any value back inside its bounds. Nothing is ever written to Jira.
 *
 * @invariant a setting that cannot be read (private mode, a blocked storage) falls back to its default; the page
 *   never fails because of it.
 */
const GanttSettings = (function () {
  const KEY = 'coneRedGantt.settings';
  const px = (name) => (NS.tokenPx ? NS.tokenPx(name) : 0);
  /**
   * The range of each number setting, both ends included. The two widths (`labelW`, `colW`) come from the size tokens
   * label-w-min/max and col-w-min/max; before the stylesheet has loaded they are [0, 0] and a stored width is kept as it is.
   */
  const BOUNDS = { blockedLimit: [1, 20], horizonWeeks: [1, 26], hoursMonth: [0, 300], loadUnder: [0, 95], loadOver: [100, 200],
    get labelW() { return [px('label-w-min'), px('label-w-max')]; }, get colW() { return [px('col-w-min'), px('col-w-max')]; } };
  const within = ([lo, hi], v) => (hi ? Math.min(hi, Math.max(lo, v)) : v);
  /**
   * The viewer's own settings (language, theme, the width of the chart's list column, the side menu folded to its
   * icons): kept in this browser even when
   * the host keeps the rest for everyone.
   */
  const PERSONAL = ['lang', 'theme', 'labelW', 'colW', 'rail', 'summary'];
  /**
   * The settings a first visit starts with.
   */
  const DEFAULTS = { lang: 'ru', theme: 'light', blockedLimit: 3, horizonWeeks: 6, emptyMonths: 'show', hiddenProjects: [], emptyProjects: 'show', hiddenMoney: 'count', hiddenPeople: [], priorities: {}, deadlines: {}, people: {}, peopleOrder: [], loadUnder: 70, loadOver: 100, labelW: null, colW: {}, rail: false, summary: true };
  /**
   * A settings object made safe: defaults filled in, numbers rounded into BOUNDS, priorities kept 0-100 and unique from 1
   * up (a repeated one is dropped; 0, no priority yet, may repeat).
   */
  function clamp(s) {
    const o = Object.assign({}, DEFAULTS, s || {});
    if (['ru', 'en'].indexOf(o.lang) < 0) o.lang = DEFAULTS.lang;
    if (['light', 'dark', 'system'].indexOf(o.theme) < 0) o.theme = DEFAULTS.theme;
    if (['show', 'hide'].indexOf(o.emptyMonths) < 0) o.emptyMonths = DEFAULTS.emptyMonths;
    if (['show', 'hide'].indexOf(o.emptyProjects) < 0) o.emptyProjects = DEFAULTS.emptyProjects;
    if (['count', 'skip'].indexOf(o.hiddenMoney) < 0) o.hiddenMoney = DEFAULTS.hiddenMoney;
    o.hiddenProjects = Array.isArray(o.hiddenProjects) ? o.hiddenProjects.filter((x) => typeof x === 'string') : [];
    o.hiddenPeople = Array.isArray(o.hiddenPeople) ? o.hiddenPeople.filter((x) => typeof x === 'string') : [];
    // a project's priority: a whole number 0…100; no two the same from 1 up (a repeat is dropped: that project keeps the
    // plan's own); 0 is «no priority yet», which several projects may hold
    const pr = {};
    const used = new Set();
    const dl = {};
    if (o.deadlines && typeof o.deadlines === 'object') Object.keys(o.deadlines).forEach((id) => { if (o.deadlines[id] === 'dated' || o.deadlines[id] === 'ongoing') dl[id] = o.deadlines[id]; });
    o.deadlines = dl;
    if (o.priorities && typeof o.priorities === 'object') Object.keys(o.priorities).forEach((id) => {
      const v = Number(o.priorities[id]);
      if (Number.isInteger(v) && v >= 0 && v <= 100 && (v === 0 || !used.has(v))) { pr[id] = v; used.add(v); }
    });
    o.priorities = pr;
    // a person's working hours a month: a whole number within its bounds; anything else is dropped (the bot's norm)
    const pp = {};
    if (o.people && typeof o.people === 'object') Object.keys(o.people).forEach((id) => {
      const x = o.people[id] || {};
      const h = Number(x.hours);
      const e = {};
      if (x.hours != null && Number.isInteger(h) && h >= BOUNDS.hoursMonth[0] && h <= BOUNDS.hoursMonth[1]) e.hours = h;
      if (Object.keys(e).length) pp[id] = e;
    });
    o.people = pp;
    o.peopleOrder = Array.isArray(o.peopleOrder) ? o.peopleOrder.filter((x, k, a) => typeof x === 'string' && a.indexOf(x) === k) : [];
    // the list column's width: a whole number of pixels within its bounds, or null (the design's own width)
    const lw = Math.round(Number(o.labelW));
    o.rail = o.rail === true;
    o.summary = o.summary !== false;
    // a figure column's width (Приор., SPI, CPI): whole pixels within its bounds, by the column's key
    const cw = {};
    if (o.colW && typeof o.colW === 'object') Object.keys(o.colW).forEach((k) => { const v = Math.round(Number(o.colW[k])); if (isFinite(v)) cw[k] = within(BOUNDS.colW, v); });
    o.colW = cw;
    o.labelW = o.labelW != null && isFinite(lw) ? within(BOUNDS.labelW, lw) : null;
    ['blockedLimit', 'horizonWeeks', 'loadUnder', 'loadOver'].forEach((k) => {
      const v = Math.round(Number(o[k]));
      o[k] = isFinite(v) ? Math.min(BOUNDS[k][1], Math.max(BOUNDS[k][0], v)) : DEFAULTS[k];
    });
    return o;
  }
  /**
   * The settings kept in this browser, clamped; the defaults when there are none or storage is blocked.
   */
  function load() {
    try { return clamp(JSON.parse(window.localStorage.getItem(KEY) || '{}')); } catch (e) { return clamp({}); }
  }
  /**
   * Keeps the settings in this browser, clamped; a blocked storage keeps them for this visit only.
   */
  function save(s) {
    try { window.localStorage.setItem(KEY, JSON.stringify(clamp(s))); } catch (e) { /* kept for this visit only */ }
  }
  /** The viewer's own settings (language, theme) out of a full set. */
  function personal(s) { const o = {}; PERSONAL.forEach((k) => { o[k] = s[k]; }); return o; }
  /** The shared settings: everything but the viewer's own. */
  function shared(s) { const o = Object.assign({}, s); PERSONAL.forEach((k) => { delete o[k]; }); return o; }
  return { DEFAULTS, BOUNDS, PERSONAL, clamp, load, save, personal, shared };
})();

NS.GanttSettings = GanttSettings;

// src/data/ganttData.js
/**
 * The sample data every screen draws, in the real shape of the chart's sources.
 *
 * @remarks
 * Where the product reads each part (the page never calls Jira and holds no token; the local server does):
 *
 * | What | Source |
 * | --- | --- |
 * | Items, dates, parents, links, statuses, worklogs, estimates, change history | a small local server on the PM's Mac (Docker, OrbStack: https://gantt.cone-red.local) that pulls Jira CR itself on «Обновить» - incremental, by the updated stamp, with the change history - and hands the plan to `GanttApp` through `onRefresh`; «Jira на HH:MM» is the time of that pull (`asOf`), never the page's clock |
 * | Project of an item | Jira field «Project» (customfield_10044); sub-tasks take it from the parent |
 * | Start date | customfield_10015 |
 * | A person's rate: their pay for an hour, with the day it starts (a history: `rates`) | our database on the same local server, entered in the people's setup, in each person's row (PeopleSetupDialog) |
 * | A project's budget (cost baseline) | our database, set in the «Финансы» view (`budgets`) |
 * | Approved baselines of the plan (a name and a moment) | our database, fixed from «Сравнить» (`baselines`) |
 * | People, languages, weekly norm | the morning bot's config (cr-pm-bot); the People view, the Person filter and the load list whoever has open work assigned (Jira's Assignee) |
 * | Time off | the shared calendar «CONE RED — Time off» (Google Calendar API): whole days, or `hours` for part of one day (the event's hours, capped at the working day); hatched on the person's rows, lowers the week's norm |
 * | Hours logged | Jira worklogs, one entry per worklog (`worklogs: [{person, date, hours, key}]`, the last 26 weeks): the People view's past weeks and this week so far |
 * | Project priority | Confluence «Which project goes first?» (10 = first; 0 = not set yet, after the ranked ones): the order of Portfolio and Payments |
 * | Payments: amounts, the date by contract, terms, invoices, money received with its day's rate (NBU, or typed) and its conversions, the history of changes, the reporting currency, planning rates, the 95% «paid» share | our payments database on the same local server (never Jira, never git), entered by the team in the payment panel; joined to Jira by the invoice task key; «Оплаты на HH:MM» is when it was last read or saved |
 * | Procurements: tools and subscriptions, contractors, purchases, commissions and referral fees (tied to the client payments they were paid for) - each a project's own or shared, with amount, billing, dates, seats, owner, note and history | our database on the same local server, entered in the «Закупки» view (`costs`, GanttCosts) |
 * | A payment's due day and state | its invoice task in Jira: type Task, label `invoice`, in the milestone's epic, assignee the PM; To Do / In Progress / Done = not invoiced / invoiced / paid |
 *
 * Jira conventions the chart depends on: one epic = one milestone; each project has one «<Project> — LOE» epic with
 * no dates; estimates and hours live on sub-tasks, one per person; Blocked is its own status with a comment saying
 * what blocks it; «Blocks» is finish-to-start.
 *
 * In this sample, project names, priorities, milestone titles and people are CR's own (Jira and Confluence); every
 * date, task, hour and amount is invented. It is generated from a fixed seed, so every load draws the same plan, and
 * every warning rule is seeded at least once so a review sees them all.
 * @module
 */

/**
 * The sample plan: projects, people, time off and every Jira item, with the change history of its dates.
 *
 * @remarks
 * Fields of an item (`GanttItem` in index.d.ts):
 * - `key`, `type` (epic, story, task, bug, subtask), `title`, `project` (the field «Project»), `parent`, `epic`
 * - `loe` - the «<Project> — LOE» epic: a lane with no dates, never a milestone
 * - `start`, `due` - ISO dates or `null` (a gap is drawn as a gap)
 * - `status` and `cat` (todo, progress, done) - the Jira status and its category; `blockedNote` on Blocked
 * - `assignee` - a person id: Jira's Assignee (on a sub-task too); the load counts by it
 * - `estimate`, `spent` - hours, sub-tasks only; `null` where nothing was estimated
 * - `blocks` - keys this item blocks (the «Blocks» link, finish-to-start)
 * - `created`, `closed` - ISO dates; `history` - every date change: `{field, from, to, by, at}`
 *
 * `asOf` is the time the mirror last pulled Jira (the export script's run), not the time the page read the mirror.
 * The load is by assignment (Jira's Assignee), never by who logs hours; a person with no open work assigned is not in
 * the People view.
 *
 * @invariant amounts exist only in our database (payments, procurements, rates, budgets); Jira items carry hours, never
 *   money.
 */
const GanttData = (function () {
  const D = NS.GanttDates;
  let seed = 20261201;
  function rnd() {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function int(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }

  const today = '2026-12-01';
  const asOf = '2026-12-01T14:30';
  const historyStart = '2026-11-09';
  const jiraBase = 'https://cone-red.atlassian.net/browse/';

  // People as Jira names them (assignees in CR); norms are invented. The load counts by Assignee.
  const people = [
    { id: 'u1', name: 'Takhir', short: 'TA', norm: 40 },
    { id: 'u2', name: 'Nijat Mammadov', short: 'NM', norm: 40 },
    { id: 'u3', name: 'Martin Mourzenkov', short: 'MM', norm: 40 },
    { id: 'u4', name: 'Stanislau Stankevich', short: 'SS', norm: 40 },
    { id: 'u5', name: 'Alim Selemetov', short: 'AS', norm: 40 },
    { id: 'u6', name: 'Michael G.', short: 'MG', norm: 32 },
    { id: 'u7', name: 'Dima Levin', short: 'DL', norm: 40 },
    { id: 'u8', name: 'Alexey Korobeinikov', short: 'AK', norm: 40 },
    // the PM: holds every LOE lane, its meetings and the invoice tasks; logs no hours
    { id: 'u9', name: 'Ievgen Chugunov', short: 'IC', norm: 40 },
  ];

  const timeOff = [
    { person: 'u4', from: '2026-12-03', to: '2026-12-03', note: 'Day off' },
    // away for part of a day: `hours` (the host reads the calendar event's hours, capped at the working day)
    { person: 'u2', from: '2026-12-02', to: '2026-12-02', note: 'Appointment', hours: 2 },
    { person: 'u5', from: '2026-12-09', to: '2026-12-09', note: 'Doctor', hours: 3 },
    { person: 'u6', from: '2027-01-04', to: '2027-01-08', note: 'Vacation' },
    { person: 'u1', from: '2027-01-21', to: '2027-01-22', note: 'Day off' },
  ];

  // Projects as the Jira field «Project» names them; priority from Confluence «Which project goes first?» (10 = first).
  // Milestone titles are the real epics' titles in CR; their dates here are invented.
  const projects = [
    { id: 'p1', name: 'Dialog — Website', priority: 9, team: ['u4', 'u3', 'u1'], off: 0,
      epics: ['Living site launched', 'Donations, shop, donor account and projects', 'AI guide, research, advocacy and events', 'Mascot in every hall, five coins, Join bot and video thank-you'] },
    { id: 'p2', name: 'Move Plus — GEO', priority: 7, team: ['u2', 'u5', 'u6'], off: 7,
      epics: ['Pages 1–2 published with the owner\'s OK', 'Day-30 measurement of visibility in AI answers', 'Launch Review with the client'] },
    { id: 'p3', name: 'Biohackers World — GEO', priority: 7, team: ['u2', 'u5', 'u3'], off: -7,
      epics: ['Countersigned contract and strategy with Mick', 'Baseline of ChatGPT answers before the test', 'First two pages live', 'Second report: before and after, against the signed targets', 'Tracked orders before the Miami event'] },
    { id: 'p4', name: 'LocalBest', priority: 5, team: ['u2', 'u5', 'u6'], off: 14,
      epics: ['Outreach plan for 129 business owners', 'Network sites sell the packs and show the LocalBest score'] },
    { id: 'p5', name: 'Granat', priority: 10, team: ['u1', 'u3', 'u6'], off: 0,
      epics: ['Voice map prototype', 'First show: voice recording in the choir bot', 'Show 2', 'Stage 1 result', 'Light PWA for Moshe\'s meetings before Christmas', 'MVP: voice recording, common choir and voice map in the trip countries'] },
    { id: 'p6', name: 'Abe', priority: 0, team: ['u1', 'u6', 'u4'], off: 7, deadlines: 'ongoing', epics: ['Requested pages, paid access and analytics'] },
    { id: 'p7', name: 'Dialog — Agents', priority: 9, team: ['u4', 'u2', 'u1'], off: -3,
      epics: ['Director makes videos from a topic to a finished clip', 'Secretary: morning brief, calendar, Drive search and reply drafts', 'Own window for working with the agents, not Telegram', 'Client content never lost: no deletion, nightly backups, restore'] },
    { id: 'p8', name: 'KeepPet', priority: 0, team: ['u6', 'u3', 'u1'], off: 21, deadlines: 'ongoing', epics: ['Features the client asks for, until milestones are agreed'] },
  ];

  const childNames = {
    story: ['Landing page', 'Sign-up', 'Pricing page', 'Search results', 'Account settings', 'Checkout', 'Reports screen', 'Welcome email'],
    task: ['Set up hosting', 'Write the test plan', 'Prepare assets', 'Proofread the copy', 'Set up analytics', 'Data import', 'Accessibility check', 'Release notes'],
    bug: ['Mobile menu broken', 'Wrong currency format', 'Slow first load', 'Form loses input'],
  };

  const items = [];
  let n = 100;
  const nextKey = () => 'CR-' + (n++);

  const startDay = (n) => n + (D.weekday(n) === 5 ? 2 : D.weekday(n) === 6 ? 1 : 0);
  const dueDay = (n) => n - (D.weekday(n) === 5 ? 1 : D.weekday(n) === 6 ? 2 : 0);

  function statusFor(start, due) {
    if (due && D.dayNum(due) < D.dayNum(today)) return 'Done';
    if (start && D.dayNum(start) <= D.dayNum(today)) return pick(['In Progress', 'In Progress', 'In Review']);
    return 'To Do';
  }
  function catOf(status) {
    if (status === 'Done' || status === 'Canceled') return 'done';
    if (status === 'To Do') return 'todo';
    return 'progress';
  }

  projects.forEach((p, pi) => {
    // the LOE lane: one undated epic with the «— Meetings» task
    const loeKey = nextKey();
    items.push({ key: loeKey, type: 'epic', loe: true, title: p.name + ' — LOE', project: p.id, parent: null, epic: null,
      start: null, due: null, status: 'In Progress', assignee: 'u9', estimate: null, spent: null, blocks: [], created: '2026-11-09', closed: null, history: [] });
    items.push({ key: nextKey(), type: 'task', title: p.name + ' — Meetings', project: p.id, parent: loeKey, epic: loeKey,
      start: null, due: null, status: 'In Progress', assignee: 'u9', estimate: null, spent: null, blocks: [], created: '2026-11-09', closed: null, history: [] });

    let cursor = D.dayNum('2026-11-09') + p.off;
    let prevEpic = null;
    for (let m = 0; m < p.epics.length; m++) {
      const len = int(12, 20);
      cursor = startDay(cursor);
      const eStart = D.isoOf(cursor);
      const eDue = D.isoOf(dueDay(cursor + len));
      const epic = { key: nextKey(), type: 'epic', title: p.epics[m], project: p.id, parent: null, epic: null,
        start: eStart, due: eDue, status: 'To Do', assignee: p.team[0], estimate: null, spent: null, blocks: [], created: '2026-11-09', closed: null, history: [] };
      items.push(epic);
      if (prevEpic) prevEpic.blocks.push(epic.key);
      prevEpic = epic;

      const kids = int(3, 5);
      const step = Math.max(2, Math.floor(len / kids));
      let prevChild = null;
      for (let c = 0; c < kids; c++) {
        const type = c === kids - 1 && rnd() < 0.3 ? 'bug' : (rnd() < 0.55 ? 'story' : 'task');
        const s = startDay(cursor + c * step);
        const dur = Math.min(int(step, step + 3), len - c * step);
        const cStart = D.isoOf(s);
        const cDue = D.isoOf(dueDay(Math.min(s + Math.max(dur, 2), cursor + len)));
        const child = { key: nextKey(), type, title: pick(childNames[type]), project: p.id, parent: epic.key, epic: epic.key,
          start: cStart, due: cDue, status: statusFor(cStart, cDue), assignee: null, estimate: null, spent: null, blocks: [],
          created: rnd() < 0.15 ? D.isoOf(D.dayNum('2026-11-16') + int(0, 10)) : '2026-11-10', closed: null, history: [] };
        if (prevChild && rnd() < 0.65 && D.dayNum(prevChild.due) < D.dayNum(child.start)) prevChild.blocks.push(child.key);
        items.push(child);
        prevChild = child;
        // sub-tasks: one per person working on it
        const who = rnd() < 0.5 ? [p.team[c % 3]] : [p.team[c % 3], p.team[(c + 1) % 3]];
        child.assignee = who[0];
        who.forEach((u) => {
          const est = int(1, 4) * 4;
          const cat = catOf(child.status);
          const frac = cat === 'done' ? 1 : cat === 'todo' ? 0 :
            Math.max(0.1, (D.dayNum(today) - D.dayNum(cStart)) / Math.max(1, D.dayNum(cDue) - D.dayNum(cStart)));
          items.push({ key: nextKey(), type: 'subtask', title: child.title + ' · ' + people.find((x) => x.id === u).name.split(' ')[0],
            project: p.id, parent: child.key, epic: epic.key, start: cStart, due: cDue, status: child.status, assignee: u,
            estimate: est, spent: Math.round(est * frac * (cat === 'done' ? (0.8 + rnd() * 0.4) : 1)), blocks: [],
            created: child.created, closed: null, history: [] });
        });
      }
      cursor += len + int(1, 3);
    }
  });

  const byKey = {};
  items.forEach((it) => { byKey[it.key] = it; it.cat = catOf(it.status); });
  // the hours logged in Jira (worklogs): each sub-task's spent hours spread over its working days up to today
  const worklogs = [];
  items.filter((it) => it.spent && it.assignee && it.start).forEach((it) => {
    const a = D.dayNum(it.start), b = Math.min(D.dayNum(it.due || today), D.dayNum(today));
    const days = [];
    for (let n = a; n <= b; n++) if (!D.isWeekend(n)) days.push(n);
    if (!days.length) return;
    // whole half-hours a day, the remainder on the last day, so the worklogs add up to the item's spent hours as in Jira
    const per = Math.floor((it.spent / days.length) * 2) / 2;
    days.forEach((n, k) => {
      const hours = k === days.length - 1 ? Math.round((it.spent - per * (days.length - 1)) * 100) / 100 : per;
      if (hours > 0) worklogs.push({ person: it.assignee, date: D.isoOf(n), hours, key: it.key });
    });
  });
  const kidsOf = (k) => items.filter((it) => it.parent === k);
  const projectItems = (pid) => items.filter((it) => it.project === pid);
  const firstOf = (pid, pred) => projectItems(pid).find(pred);

  // ── seeds: each warning rule (ganttRules.js), at least once ───────────────────────────────────────
  // 1. an item ends after its milestone (Birch)
  (function () {
    const ep = firstOf('p2', (i) => i.type === 'epic' && !i.loe && D.dayNum(i.due) > D.dayNum(today));
    const ch = kidsOf(ep.key).pop();
    ch.history.push({ field: 'due', from: ch.due, to: D.addDays(ep.due, 4), by: 'u5', at: '2026-11-27' });
    ch.due = D.addDays(ep.due, 4);
    kidsOf(ch.key).forEach((s) => { s.due = ch.due; });
  })();
  // 2. a sub-task ends after its parent (Copper)
  (function () {
    const ch = firstOf('p3', (i) => i.type !== 'epic' && i.type !== 'subtask' && i.cat !== 'done' && D.dayNum(i.due) > D.dayNum(today));
    const sub = kidsOf(ch.key)[0];
    const late = D.isoOf(startDay(D.dayNum(ch.due) + 2));
    sub.history.push({ field: 'due', from: sub.due, to: late, by: 'u5', at: '2026-11-30' });
    sub.due = late;
  })();
  // 3. an item starts before an item that blocks it ends (Aurora)
  (function () {
    const cands = projectItems('p1').filter((i) => i.type !== 'epic' && i.type !== 'subtask' && !i.loe && i.due && D.dayNum(i.due) > D.dayNum(today));
    const a = cands.find((i) => i.blocks.length) || cands[0];
    if (!a.blocks.length) {
      const sib = cands.find((x) => x.epic === a.epic && x !== a && D.dayNum(x.start) > D.dayNum(a.start));
      a.blocks.push(sib.key);
    }
    const b = byKey[a.blocks[0]];
    const ns = D.addDays(a.due, -3);
    b.history.push({ field: 'start', from: b.start, to: ns, by: 'u1', at: '2026-11-25' });
    b.start = ns;
    kidsOf(b.key).forEach((s) => { s.start = ns; });
  })();
  // 4. a milestone epic with no due date (Fjord)
  (function () {
    const eps = projectItems('p6').filter((i) => i.type === 'epic' && !i.loe);
    const ep = eps[eps.length - 1];
    ep.history.push({ field: 'due', from: ep.due, to: null, by: 'u2', at: '2026-11-28' });
    ep.due = null;
  })();
  // 5. overdue and not done (Ember, Harbor)
  ['p5', 'p8'].forEach((pid, i) => {
    const ch = firstOf(pid, (x) => x.type !== 'epic' && x.type !== 'subtask' && x.status === 'Done' && D.dayNum(x.due) > D.dayNum('2026-11-20'));
    if (!ch) return;
    ch.status = i ? 'In Review' : 'In Progress';
    kidsOf(ch.key).forEach((s) => { s.status = ch.status; s.spent = Math.round(s.estimate * 0.7); });
  });
  // 6. done in Jira while a sub-task is still open (Delta)
  (function () {
    const ch = firstOf('p4', (x) => x.type !== 'epic' && x.type !== 'subtask' && x.status !== 'Done' && kidsOf(x.key).length);
    ch.status = 'Done';
    ch.closed = '2026-11-30';
  })();
  // 7. in progress with no dates, and in progress with no estimate (Ember)
  (function () {
    const ch = firstOf('p5', (x) => x.type === 'task' && x.status !== 'Done' && !x.loe && !/— Meetings$/.test(x.title) && x.start);
    if (ch) {
      ch.status = 'In Progress';
      ch.history.push({ field: 'start', from: ch.start, to: null, by: 'u3', at: '2026-11-26' });
      ch.history.push({ field: 'due', from: ch.due, to: null, by: 'u3', at: '2026-11-26' });
      ch.start = null; ch.due = null;
      kidsOf(ch.key).forEach((s) => { s.start = null; s.due = null; s.status = 'In Progress'; });
    }
    const sub = firstOf('p5', (x) => x.type === 'subtask' && x.status === 'In Progress' && x.start);
    if (sub) { sub.estimate = null; }
  })();
  // 8. a person over their weekly norm (Nijat, week of 7 Dec)
  (function () {
    const host = firstOf('p1', (x) => x.type !== 'epic' && x.type !== 'subtask' && !x.loe && x.due && D.dayNum(x.due) >= D.dayNum('2026-12-09') && D.dayNum(x.start) <= D.dayNum('2026-12-07'));
    items.push({ key: nextKey(), type: 'subtask', title: host.title + ' · Nijat (API)', project: 'p1', parent: host.key, epic: host.epic,
      start: '2026-12-07', due: host.due, status: 'To Do', assignee: 'u2', estimate: 48, spent: 0, blocks: [], created: '2026-11-29', closed: null, history: [] });
  })();
  // 9. work planned on a person's day off (Stas, 3 Dec)
  (function () {
    const fits = (x) => x.type !== 'epic' && x.type !== 'subtask' && !x.loe && x.start && x.due && D.dayNum(x.start) <= D.dayNum('2026-12-03') && D.dayNum(x.due) >= D.dayNum('2026-12-03');
    const host = firstOf('p5', fits) || firstOf('p2', fits) || firstOf('p8', fits);
    items.push({ key: nextKey(), type: 'subtask', title: host.title + ' · Stas (review)', project: host.project, parent: host.key, epic: host.epic,
      start: '2026-12-03', due: '2026-12-03', status: 'To Do', assignee: 'u4', estimate: 6, spent: 0, blocks: [], created: '2026-11-30', closed: null, history: [] });
  })();
  // 10. blocked for more than three working days (Grove)
  (function () {
    const ch = firstOf('p7', (x) => x.type !== 'epic' && x.type !== 'subtask' && !x.loe && x.start && x.status !== 'Done' && D.dayNum(x.start) <= D.dayNum(today));
    if (!ch) return;
    ch.status = 'Blocked';
    ch.blockedSince = '2026-11-24';
    ch.blockedNote = 'Waiting for the client\'s brand files.';
    kidsOf(ch.key).forEach((s) => { s.status = 'Blocked'; });
  })();
  // a canceled item, still shown as closed when compared
  (function () {
    const ch = firstOf('p3', (x) => x.type === 'task' && x.status === 'To Do');
    if (!ch) return;
    ch.status = 'Canceled'; ch.closed = '2026-11-24';
    kidsOf(ch.key).forEach((s) => { s.status = 'Canceled'; s.closed = '2026-11-24'; });
  })();

  // ── history: date changes made in Jira since 9 Nov ──────────────────────────────────────────────────
  items.forEach((it) => {
    if (it.status === 'Done' && !it.closed) it.closed = it.due;
    if (!it.due || it.loe || it.type === 'subtask' || it.history.length || rnd() > (it.type === 'epic' ? 0.55 : 0.3)) return;
    const moves = it.type === 'epic' ? int(1, 3) : 1;
    let cur = it.due;
    const changes = [];
    for (let i = 0; i < moves; i++) {
      const shift = pick([2, 3, 5, 7, -2, 4]);
      const from = D.addDays(cur, -shift);
      changes.unshift({ field: 'due', from, to: cur, by: pick(projects.find((p) => p.id === it.project).team),
        at: D.addDays('2026-11-11', int(0, 19)) });
      cur = from;
    }
    changes.sort((a, b) => (a.at < b.at ? -1 : 1));
    // chain from → to in time order
    for (let i = changes.length - 1; i > 0; i--) changes[i - 1].to = changes[i].from;
    it.history = changes.concat(it.history).sort((a, b) => (a.at < b.at ? -1 : 1));
  });

  items.forEach((it) => { it.cat = catOf(it.status); });
  // epics take their status from their children
  items.filter((i) => i.type === 'epic' && !i.loe).forEach((ep) => {
    const ks = kidsOf(ep.key).filter((k) => k.status !== 'Canceled');
    ep.status = ks.length && ks.every((k) => k.cat === 'done') ? 'Done' : ks.some((k) => k.cat !== 'todo') ? 'In Progress' : 'To Do';
    ep.cat = catOf(ep.status);
    if (ep.status === 'Done') ep.closed = ep.due;
  });

  // ── payments: our payments database on the local server, joined to Jira by the invoice task ─────────
  // Amounts, rates and dates here are invented. Invoice tasks: type Task, label invoice, in the milestone's epic,
  // assignee the PM; Due date = the day the money should arrive; To Do = not invoiced, In Progress = invoiced,
  // Done = paid in full. A payment with no epic of a milestone (an advance, a monthly fee) is due by its contract date.
  const paymentsAsOf = '2026-12-01T14:32';
  // reporting: the currency every total is in; rates: the PLANNING rates (the cost baseline's, for plans and
  // forecasts only); paidShare: the share of the amount that counts as paid in full
  const finance = { reporting: 'USD', rates: { USD: 1, EUR: 1.08 }, paidShare: 0.95 };
  // procurements (GanttCosts): tools, contractors and purchases, each a project's own or shared by the company; invented
  const costs = [
    { id: 'COST-1', kind: 'tool', title: 'Jira Software, Free', vendor: 'Atlassian', project: null, amount: 0, currency: 'USD', billing: 'month', from: '2025-09-01', to: null, seats: 10, owner: 'u9', note: 'Бесплатный план до 10 человек', log: [] },
    { id: 'COST-2', kind: 'tool', title: 'Claude Team', vendor: 'Anthropic', project: null, amount: 150, currency: 'USD', billing: 'month', from: '2026-06-01', to: null, seats: 5, owner: 'u9', note: '', log: [] },
    { id: 'COST-3', kind: 'tool', title: 'Google Workspace Business', vendor: 'Google', project: null, amount: 84, currency: 'USD', billing: 'month', from: '2025-09-01', to: null, seats: 7, owner: 'u9', note: '', log: [] },
    { id: 'COST-4', kind: 'tool', title: 'Ahrefs Standard', vendor: 'Ahrefs', project: null, amount: 2990, currency: 'USD', billing: 'year', from: '2026-03-01', to: '2027-02-28', seats: null, owner: 'u2', note: 'Годовой план, для всех GEO-проектов', log: [] },
    { id: 'COST-5', kind: 'tool', title: 'Figma Professional', vendor: 'Figma', project: 'p1', amount: 45, currency: 'USD', billing: 'month', from: '2026-10-01', to: null, seats: 3, owner: 'u4', note: '', log: [] },
    { id: 'COST-6', kind: 'tool', title: 'Vercel Pro', vendor: 'Vercel', project: 'p5', amount: 20, currency: 'USD', billing: 'month', from: '2026-08-15', to: null, seats: 1, owner: 'u1', note: 'Хостинг сайта', log: [] },
    { id: 'COST-7', kind: 'tool', title: 'Semrush Guru', vendor: 'Semrush', project: 'p2', amount: 250, currency: 'USD', billing: 'month', from: '2026-09-01', to: '2027-01-31', seats: null, owner: 'u2', note: '', log: [] },
    { id: 'COST-8', kind: 'other', title: 'Кредиты Seedance на ролики', vendor: 'Seedance', project: 'p7', amount: 200, currency: 'USD', billing: 'once', from: '2026-11-20', to: null, seats: null, owner: 'u4', note: '', log: [] },
    { id: 'COST-9', kind: 'contractor', title: 'Иллюстрации для лендинга', vendor: 'ФОП Коваленко', project: 'p3', amount: 1200, currency: 'EUR', billing: 'once', from: '2026-12-15', to: null, seats: null, owner: 'u3', note: 'По счёту после сдачи', log: [] },
  ];
  const epicOf = (pid, n) => items.filter((i) => i.project === pid && i.type === 'epic' && !i.loe)[n];
  const loeOf = (pid) => items.find((i) => i.project === pid && i.loe);
  const payments = [];
  let pn = 1;
  function pay(o) {
    const p = Object.assign({ id: 'PAY-' + (pn++), epic: null, trigger: 'after', task: null, termsDays: 0, invoices: [], received: [] }, o);
    if (o.taskStatus) {
      const host = p.epic ? byKey[p.epic] : loeOf(p.project);
      const t = { key: nextKey(), type: 'task', invoice: true, labels: ['invoice'], title: 'Invoice: ' + p.title, project: p.project,
        parent: host.key, epic: host.key, start: null, due: o.taskDue, status: o.taskStatus, assignee: 'u9', estimate: null, spent: null,
        blocks: [], created: o.taskCreated || '2026-11-12', closed: o.taskStatus === 'Done' ? o.taskClosed : null, history: o.taskHistory || [] };
      items.push(t);
      byKey[t.key] = t;
      p.task = t.key;
    }
    ['taskStatus', 'taskDue', 'taskCreated', 'taskClosed', 'taskHistory'].forEach((k) => delete p[k]);
    payments.push(p);
    return p;
  }
  // Granat, USD, 7 days after the milestone
  pay({ project: 'p5', title: 'Advance', amount: 10000, currency: 'USD', dueByContract: '2026-10-10',
    invoices: [{ number: 'CR-2026-031', date: '2026-10-03', amount: 10000 }], received: [{ date: '2026-10-24', amount: 10000 }] });
  pay({ project: 'p5', title: 'MVP start', amount: 12000, currency: 'USD', dueByContract: '2026-11-16',
    invoices: [{ number: 'CR-2026-044', date: '2026-11-09', amount: 12000 }], taskStatus: 'In Progress', taskDue: '2026-11-16', taskCreated: '2026-11-09',
    taskHistory: [{ field: 'due', from: '2026-11-09', to: '2026-11-12', by: 'u9', at: '2026-11-09' }, { field: 'due', from: '2026-11-12', to: '2026-11-16', by: 'u9', at: '2026-11-12' }] });
  pay({ project: 'p5', title: epicOf('p5', 0).title, epic: epicOf('p5', 0).key, termsDays: 7, amount: 6000, currency: 'USD', dueByContract: '2026-11-30',
    taskStatus: 'To Do', taskDue: '2026-12-03' });
  pay({ project: 'p5', title: epicOf('p5', 1).title, epic: epicOf('p5', 1).key, termsDays: 7, amount: 8000, currency: 'USD', dueByContract: '2026-12-18',
    taskStatus: 'To Do', taskDue: '2026-12-18' });
  pay({ project: 'p5', title: epicOf('p5', 3).title, epic: epicOf('p5', 3).key, termsDays: 7, amount: 15000, currency: 'USD', dueByContract: '2027-01-15',
    taskStatus: 'To Do', taskDue: '2027-01-22', taskHistory: [{ field: 'due', from: '2027-01-15', to: '2027-01-22', by: 'u9', at: '2026-11-27' }] });
  pay({ project: 'p5', title: epicOf('p5', 5).title, epic: epicOf('p5', 5).key, termsDays: 7, amount: 20000, currency: 'USD', dueByContract: '2027-02-25' });
  // Dialog — Website, EUR, 14 days
  pay({ project: 'p1', title: epicOf('p1', 0).title, epic: epicOf('p1', 0).key, termsDays: 14, amount: 10000, currency: 'EUR', dueByContract: '2026-12-07',
    invoices: [{ number: 'CR-2026-047', date: '2026-11-24', amount: 10000 }],
    // three receipts: one converted to USD the next day at the bank's rate, one held in EUR, one whose rate is not yet
    // written down (a gap the chart names, never fills)
    received: [
      { date: '2026-11-26', amount: 4000, invoice: 'CR-2026-047', rate: 1.0863, rateSource: 'nbu', converted: [{ date: '2026-11-27', amount: 4000, rate: 1.0821 }] },
      { date: '2026-11-30', amount: 3000, invoice: 'CR-2026-047', rate: 1.0849, rateSource: 'manual', converted: [] },
      { date: '2026-12-01', amount: 1000, invoice: 'CR-2026-047', rate: null, converted: [] }],
    // the history the server keeps: who changed what, when and why
    log: [
      { at: '2026-11-24T10:12', by: 'u9', action: 'invoice.add', summary: 'Выставлен счёт CR-2026-047 от 24 ноя на 10 000 €', comment: 'Первая веха сдана, счёт отправлен клиенту' },
      { at: '2026-11-26T16:40', by: 'u9', action: 'receipt.add', summary: 'Получено 4 000 € 26 ноя по счёту CR-2026-047 · курс 1,0863 (НБУ)', comment: 'Частичная оплата, остальное обещали до конца месяца' },
      { at: '2026-11-30T12:05', by: 'u9', action: 'receipt.add', summary: 'Получено 3 000 € 30 ноя по счёту CR-2026-047 · курс 1,0849 (вручную)', comment: 'Курс банка, а не НБУ' },
      { at: '2026-12-01T09:30', by: 'u9', action: 'receipt.add', summary: 'Получено 1 000 € 1 дек по счёту CR-2026-047', comment: 'Курса НБУ на 1 дек ещё нет' }],
    taskStatus: 'In Progress', taskDue: '2026-12-07', taskCreated: '2026-11-10' });
  pay({ project: 'p1', title: epicOf('p1', 1).title, epic: epicOf('p1', 1).key, termsDays: 14, amount: 12000, currency: 'EUR', dueByContract: '2026-12-21',
    taskStatus: 'To Do', taskDue: '2026-12-25', taskHistory: [{ field: 'due', from: '2026-12-21', to: '2026-12-25', by: 'u9', at: '2026-11-25' }] });
  pay({ project: 'p1', title: epicOf('p1', 2).title, epic: epicOf('p1', 2).key, termsDays: 14, amount: 9000, currency: 'EUR', dueByContract: '2027-01-08',
    taskStatus: 'To Do', taskDue: '2027-01-12' });
  pay({ project: 'p1', title: epicOf('p1', 3).title, epic: epicOf('p1', 3).key, termsDays: 14, amount: 9000, currency: 'EUR', dueByContract: '2027-01-25',
    taskStatus: 'To Do', taskDue: '2027-01-25' });
  // Dialog — Agents, EUR: the first milestone paid 50/50 - an advance before the work starts, the rest 14 days after it
  pay({ project: 'p7', title: epicOf('p7', 0).title + ' · advance 50%', epic: epicOf('p7', 0).key, trigger: 'before', amount: 3500, currency: 'EUR', dueByContract: '2026-11-02',
    invoices: [{ number: 'CR-2026-036', date: '2026-10-28', amount: 3500 }], received: [{ date: '2026-11-02', amount: 3500, rate: 1.0841, rateSource: 'nbu', converted: [] }],
    taskStatus: 'Done', taskDue: '2026-11-02', taskCreated: '2026-10-28', taskClosed: '2026-11-02' });
  pay({ project: 'p7', title: epicOf('p7', 0).title + ' · 50% on acceptance', epic: epicOf('p7', 0).key, termsDays: 14, amount: 3500, currency: 'EUR', dueByContract: '2026-12-07',
    taskStatus: 'To Do', taskDue: '2026-12-07' });
  pay({ project: 'p7', title: epicOf('p7', 1).title, epic: epicOf('p7', 1).key, termsDays: 14, amount: 8000, currency: 'EUR', dueByContract: '2026-12-22',
    taskStatus: 'To Do', taskDue: '2026-12-22' });
  // Biohackers World — GEO, USD, 10 days
  pay({ project: 'p3', title: epicOf('p3', 0).title, epic: epicOf('p3', 0).key, termsDays: 10, amount: 5000, currency: 'USD', dueByContract: '2026-11-28',
    invoices: [{ number: 'CR-2026-041', date: '2026-11-18', amount: 5000 }], received: [{ date: '2026-11-26', amount: 4985 }],
    taskStatus: 'Done', taskDue: '2026-11-28', taskClosed: '2026-11-26' });
  pay({ project: 'p3', title: epicOf('p3', 1).title, epic: epicOf('p3', 1).key, termsDays: 10, amount: 6000, currency: 'USD', dueByContract: '2026-12-19',
    taskStatus: 'To Do', taskDue: '2026-12-19' });
  pay({ project: 'p3', title: epicOf('p3', 2).title, epic: epicOf('p3', 2).key, termsDays: 10, amount: 6000, currency: 'USD', dueByContract: '2027-01-02',
    taskStatus: 'To Do', taskDue: '2027-01-02' });
  // Move Plus — GEO, USD, a monthly fee due on the 5th: one invoice task per month
  pay({ project: 'p2', title: 'Monthly fee · October', amount: 3000, currency: 'USD', dueByContract: '2026-10-05',
    invoices: [{ number: 'CR-2026-029', date: '2026-10-01', amount: 3000 }], received: [{ date: '2026-10-08', amount: 3000 }] });
  pay({ project: 'p2', title: 'Monthly fee · November', amount: 3000, currency: 'USD', dueByContract: '2026-11-05',
    invoices: [{ number: 'CR-2026-038', date: '2026-11-02', amount: 3000 }], received: [{ date: '2026-11-12', amount: 2970 }],
    taskStatus: 'Done', taskDue: '2026-11-05', taskCreated: '2026-11-10', taskClosed: '2026-11-12' });
  pay({ project: 'p2', title: 'Monthly fee · December', amount: 3000, currency: 'USD', dueByContract: '2026-12-05',
    invoices: [{ number: 'CR-2026-049', date: '2026-11-28', amount: 3000 }], taskStatus: 'In Progress', taskDue: '2026-12-05' });
  pay({ project: 'p2', title: 'Monthly fee · January', amount: 3000, currency: 'USD', dueByContract: '2027-01-05',
    taskStatus: 'To Do', taskDue: '2027-01-05' });
  items.forEach((it) => { if (it.invoice) it.cat = catOf(it.status); });

  items.forEach((it) => { byKey[it.key] = it; });
  // receivables the chart cannot place: filed under a client that is not a CR project, or with no date at all
  const unplaced = [
    { id: 'UNP-1', label: 'Creditor Group', title: 'Discovery workshop', amount: 4000, currency: 'USD', dueByContract: '2026-12-15', received: [], reason: 'noProject' },
    { id: 'UNP-2', label: 'Granat', title: 'Extra design round', amount: 1500, currency: 'EUR', dueByContract: null, received: [], reason: 'noDate' }];
  // commissions and referral fees paid out of what came in (invented): procurements of kind fee - a one-off, on the
  // day it was paid, tied to the client payments it was paid for; the referral covers two clients one person brought
  const feeOf = (pid, n) => (payments.filter((x) => x.project === pid && x.received.length)[n || 0] || {}).id;
  costs.push(
    { id: 'COST-10', kind: 'fee', title: 'Агентские 10% · Dialog — Website', vendor: 'Agency Nord', project: 'p1', payments: [feeOf('p1')], amount: 400, currency: 'EUR', rate: 1.0855, rateSource: 'nbu',
      billing: 'once', from: '2026-11-28', to: null, seats: null, owner: 'u9', note: '10% агентских с первой оплаты',
      log: [{ at: '2026-11-28T11:20', by: 'u9', action: 'cost.add', summary: 'Добавлена закупка «Агентские 10% · Dialog — Website» · 400 € разово · Dialog — Website', comment: 'По договору с агентством' }] },
    { id: 'COST-11', kind: 'fee', title: 'Рефералка за двух клиентов', vendor: '', project: 'p3', payments: [feeOf('p3'), feeOf('p2', 1)], amount: 300, currency: 'USD',
      billing: 'once', from: '2026-11-14', to: null, seats: null, owner: 'u9', note: '',
      log: [{ at: '2026-11-14T15:02', by: 'u9', action: 'cost.add', summary: 'Добавлена закупка «Рефералка за двух клиентов» · 300 $ разово · Biohackers World — GEO', comment: 'Один человек привёл двух клиентов, одна выплата' }] });
  // rates: how each person is paid, from a day - by the hour, or a monthly salary - in USD; a history, so a raise does
  // not reprice the past (invented; from November, when the sample's worklogs begin). The PM is on a salary and logs no hours: his pay is overhead, split by hours.
  const PAY = { u1: ['month', 3200], u2: ['hour', 30], u3: ['month', 3400], u4: ['hour', 35], u5: ['hour', 28], u6: ['hour', 45],
    u7: ['month', 3000], u8: ['month', 3800], u9: ['month', 2800] };
  const say = (basis, amount, from) => (basis === 'hour' ? 'Ставка ' + amount + ' $ в час' : 'Зарплата ' + amount.toLocaleString('ru-RU') + ' $ в месяц') + ' с ' + from;
  const rates = Object.keys(PAY).map((pid, k) => ({ id: 'RATE-' + (k + 1), person: pid, basis: PAY[pid][0], amount: PAY[pid][1], currency: 'USD', from: '2026-11-01',
    log: [{ at: '2026-10-30T10:00', by: 'u9', action: 'rate.add', summary: say(PAY[pid][0], PAY[pid][1], '1 ноя 2026'), comment: 'Из договоров' }] }));
  // a raise: Nijat from 16 November
  rates.push({ id: 'RATE-10', person: 'u2', basis: 'hour', amount: 34, currency: 'USD', from: '2026-11-16',
    log: [{ at: '2026-11-14T12:00', by: 'u9', action: 'rate.add', summary: say('hour', 34, '16 ноя 2026'), comment: 'Пересмотр после испытательного' }] });
  // budgets: the cost baseline the PM set for some projects (work and purchases in all), in USD (invented)
  const budgets = [
    { project: 'p1', amount: 32000, currency: 'USD', log: [{ at: '2026-10-01T11:00', by: 'u9', action: 'budget.set', summary: 'Бюджет 32 000 $', comment: 'По смете к договору' }] },
    { project: 'p5', amount: 18000, currency: 'USD', log: [{ at: '2026-10-15T11:00', by: 'u9', action: 'budget.set', summary: 'Бюджет 18 000 $', comment: 'Смета MVP' }] },
  ];
  // approved baselines: a name and the moment the PM fixed the plan as approved (compared from «Сравнить»); the first
  // is older than the history the sample keeps, so it is listed but cannot be rebuilt
  const baselines = [
    { id: 'BL-1', name: 'Старт Q4', at: '2026-10-01T09:00', by: 'u9' },
    { id: 'BL-2', name: 'Kickoff Granat', at: '2026-11-10T10:00', by: 'u9' },
    { id: 'BL-3', name: 'План на декабрь', at: '2026-11-24T16:00', by: 'u9' },
  ];

  return { today, asOf, paymentsAsOf, historyStart, jiraBase, people, timeOff, worklogs, unplaced, payments, finance, costs, rates, budgets, baselines, projects: projects.map(({ id, name, priority, team, deadlines }) => ({ id, name, priority, team, deadlines: deadlines || 'dated' })), items, byKey };
})();

NS.GanttData = GanttData;

// src/data/ganttMoney.js
/**
 * Money the Gantt counts in one currency: the reporting currency, the planning rates, the calendar months.
 *
 * @remarks
 * PMBOK Guide, 8th edition (2025), the Finance performance domain: the cost baseline names its currency and the
 * planning rates it is built at, and every total is in that one currency. Here that is `data.finance`: `reporting`
 * (USD unless the database says otherwise) and `rates` (what one unit of each currency is worth in it, for plans and
 * forecasts). Money received keeps its own day's rate (GanttPay); this module is for what is planned, expected or
 * bought. Payments (GanttPay) and procurements (GanttCosts) both count through it, so a month means the same in each.
 * @module
 */
const GanttMoney = (function () {
  /** The reporting currency: every total is in it (USD unless the finance data says otherwise). */
  const reporting = (data) => (data.finance && data.finance.reporting) || 'USD';

  /** An amount in the reporting currency at the planning rate of its currency (1 when the rate is unknown). */
  function toReporting(data, amount, currency) {
    if (currency === reporting(data)) return amount;
    return amount * ((data.finance && data.finance.rates && data.finance.rates[currency]) || 1);
  }

  /** The currencies an amount may be entered in: the reporting one first, then those with a planning rate. */
  function currencies(data) {
    const r = reporting(data);
    return [r].concat(Object.keys((data.finance && data.finance.rates) || {}).filter((c) => c !== r));
  }

  /** The calendar months that touch a span of day numbers: `[{from, to}]`, each month's first and last day. */
  function monthsBetween(from, to) {
    const out = [];
    const d0 = new Date(from * 86400000);
    let y = d0.getUTCFullYear(), m = d0.getUTCMonth();
    for (;;) {
      const a = Math.round(Date.UTC(y, m, 1) / 86400000);
      if (a > to) break;
      out.push({ from: a, to: Math.round(Date.UTC(y, m + 1, 1) / 86400000) - 1 });
      m += 1;
      if (m === 12) { m = 0; y += 1; }
    }
    return out;
  }

  return { reporting, toReporting, currencies, monthsBetween };
})();

NS.GanttMoney = GanttMoney;

// src/data/ganttPayments.js
/**
 * What the chart computes about money: each payment's dates and state, the month totals and the four payment
 * warnings.
 *
 * @remarks
 * A payment joins two sources: its invoice task in Jira (when the money should arrive) and our payments database on the
 * local server (amounts, the date by contract, terms, invoices, money received, the history of changes). Payments,
 * invoices and terms are fixed from the contracts; in the Gantt a person only records that money came («Оплачено»)
 * and fixes such a record; Jira is never written. Paid = received ≥ the paid
 * share (95%) of the amount; less is «оплачено частично».
 *
 * Milestone payments (PMBOK Guide 8th ed., 2025, Finance domain and its procurement guidance: a payment schedule tied
 * to deliverables and their acceptance). A payment of
 * a milestone is one of two kinds (`trigger`), and one milestone may have several (50/50, 30/70, an advance and two
 * acceptance parts - whatever the contract says):
 *
 * | `trigger` | Means | Expected day | Drawn |
 * | --- | --- | --- | --- |
 * | `after` (default) | paid on acceptance: the epic is Done in Jira | the milestone's Due date, or the day it closed, plus `termsDays` | a coin after the diamond, a dotted tail from the diamond to it |
 * | `before` | a prepayment (advance) for the milestone's work | its date by contract | a coin before the work, a dotted tail from it to the milestone's start |
 *
 * Work on a milestone may start before its prepayment comes (the PO, 3 Dec 2026): a missing advance is a problem only
 * once its own date passes (payOverdue), never a block on the work. A payment with no milestone (a monthly fee) is
 * due by its contract date.
 *
 * How the design draws it: a coin of one size for every amount - empty = not invoiced, half = invoiced or partly
 * paid, full green = paid, full red with «!» = overdue. It stands on the day the money came when paid, else on its
 * expected day - an overdue payment too, which keeps its own date and draws a red line to today with its age
 * («+15 дн.»); it is never moved to today. The expected day (the milestone's Due date or the day it closed, plus terms; with no milestone,
 * the date by contract). Late against the contract: a dashed ghost coin on the date by contract and «+17 дн.». A
 * payment moved two times or more carries «2×»; the moves are listed in its panel. Portfolio and Project draw a
 * dotted tail from the milestone to its coin; a payment with no milestone (an advance, a monthly fee) is a coin on its
 * own day.
 *
 * Currencies and rates. Totals are in the reporting currency (`finance.reporting`, USD); a contract may be in another
 * (EUR). Three rates, each recorded once and never mixed (the Finance domain's cost baseline names the rate and the
 * procedure for currency fluctuations; IAS 21 records a foreign-currency transaction at the spot rate of its date and
 * treats a later settlement at another rate as an exchange difference):
 *
 * | Rate | Where it is written | Used for |
 * | --- | --- | --- |
 * | Planning | `finance.rates` (one per currency) | money not yet received: by contract, expected, forecasts |
 * | Receipt day | each `received[i].rate`: units of reporting currency per unit, on the day the money came. Prefilled with the NBU official rate of that day (crossed to USD) and fixed then, never fetched again; the person may type the rate the bank gave instead (`rateSource: 'manual'`) | money received: «Получено» in the month table, the panel |
 * | Conversion | each `received[i].converted[j]`: `{date, amount, rate}`, the bank's real rate | what the money became in USD; the difference to the receipt-day value is the realised exchange difference |
 *
 * Money received but not yet converted is held in its currency and shown so («не обменяно 3 000 €»), never revalued.
 * A receipt in another currency without its rate is a gap: its amount shows in its own currency, totals use the
 * planning rate and say so, and the warning noRate asks for the rate (rare: only when the NBU had no rate for that day
 * when it was entered; the person types the bank's rate by editing the receipt).
 *
 * Warnings: payOverdue (past its expected day, not paid in full), invoiceNow (milestone closed, invoice task still
 * To Do), invoiceDate (the task's due date differs from milestone + terms), noInvoiceTask (a milestone payment with no
 * invoice task), noRate (money received in another currency with no rate written for its day). In the Payments view
 * the header counts only these.
 *
 * Commissions and referral fees paid out of what came in are procurements of kind `fee` (GanttCosts): revenue stays
 * gross; the month table nets them as the company's ledger does («Получено» − «Отправлено» = «Чистыми»).
 *
 * @invariant Jira is read, never written: a date that disagrees is a warning, never a correction. The page writes only
 * money received, by a person, through the receipt form, with their name and a comment; every change lands in the
 * payment's `log`.
 * @module
 */

/**
 * Payments as pure functions over a `GanttData`-shaped plan with `payments` and `finance`.
 *
 * @remarks
 * - `info(data, p)` - one payment read: `{expected, solid, contract, late, received, share, state, tone, overdue,
 *   task, epic, moves}`, kept per plan
 *   - `expected` - the milestone's Due date (or the day it closed) + terms; with no milestone, the date by contract
 *   - `state` - `paid` (received >= the paid share, 95%), `partly`, `invoiced`, `none`
 *   - `tone` - what the marker shows: `paid`, `invoiced` (also partly), `none`, `overdue` (past expected, not paid)
 *   - `solid` - where the solid marker stands: the day the last money came when paid, else `expected` (overdue too)
 *   - `late` - days from the date by contract to `solid`; 0 when on time or early
 *   - `receipts` - each receipt read: `{index, date, amount, invoice, rate, rateSource, usd, rateMissing, conversions: [{date, amount, rate, usd,
 *     fx}], held}`; `usd` at the receipt-day rate (the planning rate when the rate is missing), `fx` the realised
 *     exchange difference of a conversion, `held` the amount not yet converted, in the contract currency
 *   - `receivedUsd` (at receipt-day rates), `fx` (sum of realised differences), `held` (not converted, contract
 *     currency), `rateMissing` (receipts without a rate)
 * - `edit.receipt(p, r, index?)`, `edit.dropReceipt(p, index)` - the payment with one receipt added, replaced or
 *   removed (pure; dates kept in order)
 * - `forProject(data, pid)`, `forEpic(data, epicKey)`, `byKey(data, key)` - payments found by project, milestone
 *   or key (a payment's id or its invoice task's key)
 * - amounts not yet received count at the planning rates (GanttMoney.toReporting), never money received
 * - `receiptUsd(data, p, r)` - one receipt in the reporting currency at its day's rate (`null` without a rate)
 * - `months(data, from, to, {project})` - per month, in USD, for one project or all: `contract` (by the date by contract,
 *   planning rates), `received` (by the day money came, at that day's rate), `expected` (what is still to come, due in
 *   that month and not overdue), `overdue` (what is still out of payments due in that month whose day has passed),
 *   `paidOut` (commissions and referral fees paid out of what came in - GanttCosts `fee` - by their day, a project's
 *   share of them for one project), `net` (received − paid out: «Чистыми», as the company's ledger),
 *   `fx` (realised exchange differences, by the day of conversion), `estimated` (a receipt in it has no rate),
 *   `empty` (none of these: shown as «нет оплат»). Expected never holds overdue money.
 * - `overdue(data, {project})` - `{usd, count, oldestDays, ids}`: everything past its expected day and not paid
 * - `warnings(data)` - `invoiceNow`, `payOverdue`, `invoiceDate`, `noInvoiceTask`, `noRate` (the ganttPayments module)
 *
 * @invariant amounts and exchange rates come only from our payments database (a receipt's rate is the NBU rate of
 * its day, fetched once by the local server when it is entered, or the one the person typed); Jira holds none.
 */
const GanttPay = (function () {
  const D = NS.GanttDates;
  const ix = (data) => NS.GanttIndex.of(data);

  // the reporting currency and the planning rates are GanttMoney's, shared with the procurements
  const M = NS.GanttMoney;
  const reporting = M.reporting;
  const toUsd = M.toReporting;

  /** One receipt at its own day's rate; the reporting currency needs none; `null` when the rate is not written. */
  function receiptUsd(data, p, r) {
    if (p.currency === reporting(data)) return r.amount;
    return r.rate ? r.amount * r.rate : null;
  }

  function readReceipts(data, p) {
    return p.received.map((r, index) => {
      const same = p.currency === reporting(data);
      const known = receiptUsd(data, p, r);
      const usd = known == null ? toUsd(data, r.amount, p.currency) : known;
      const conversions = same ? [] : (r.converted || []).map((c) => {
        const got = c.amount * c.rate;
        // realised exchange difference: what the money became, against its value on the day it came
        return { date: c.date, amount: c.amount, rate: c.rate, usd: got, fx: r.rate ? got - c.amount * r.rate : 0 };
      });
      const held = same ? 0 : r.amount - conversions.reduce((a, c) => a + c.amount, 0);
      return { index, date: r.date, amount: r.amount, invoice: r.invoice || null, rate: same ? 1 : r.rate || null,
        rateSource: same ? null : r.rate ? r.rateSource || 'nbu' : null, usd, rateMissing: !same && known == null, conversions, held };
    });
  }

  /**
   * Everything a payment's marker, panel and rules need: `{expected, solid, contract, late, received, share, state, tone,
   * overdue, task, epic, moves, …}`. Memoised per plan.
   *
   * @remarks
   * `expected` is the contract date for a prepayment and follows the milestone for a payment on acceptance; `receipts`
   * are read at their own days' rates, with the realised exchange difference of each conversion.
   */
  function info(data, p) {
    return ix(data).memo('pay', p.id, () => {
      const T = D.dayNum(data.today);
      const task = p.task ? data.byKey[p.task] : null;
      const epic = p.epic ? data.byKey[p.epic] : null;
      let expected = p.dueByContract;
      // a prepayment is due by its contract date, before the milestone's work; a payment on acceptance follows the milestone
      if (epic && p.trigger !== 'before') {
        const base = epic.cat === 'done' && epic.closed ? epic.closed : epic.due;
        expected = base ? D.addDays(base, p.termsDays || 0) : null;
      }
      const received = p.received.reduce((s, r) => s + r.amount, 0);
      const share = p.amount ? received / p.amount : 0;
      const paidShare = (data.finance && data.finance.paidShare) || 0.95;
      const lastPaid = p.received.reduce((a, r) => (!a || r.date > a ? r.date : a), null);
      const state = share >= paidShare ? 'paid' : received > 0 ? 'partly' : (p.invoices.length || (task && task.status === 'In Progress')) ? 'invoiced' : 'none';
      const overdue = state !== 'paid' && !!expected && D.dayNum(expected) < T;
      // paid: the day the money came; else the expected day - overdue too: it keeps its date, never moved to today
      const solid = state === 'paid' ? lastPaid : expected;
      const tone = overdue ? 'overdue' : state === 'paid' ? 'paid' : state === 'none' ? 'none' : 'invoiced';
      const late = solid && p.dueByContract ? Math.max(0, D.dayNum(solid) - D.dayNum(p.dueByContract)) : 0;
      const moves = task ? task.history.filter((h) => h.field === 'due').length : 0;
      const receipts = readReceipts(data, p);
      const sum = (f) => receipts.reduce((a, x) => a + f(x), 0);
      return { expected, solid, contract: p.dueByContract, late, received, share, state, tone, overdue, task, epic, moves,
        overdueDays: overdue ? T - D.dayNum(expected) : 0, receipts, receivedUsd: sum((x) => x.usd),
        fx: sum((x) => x.conversions.reduce((a, c) => a + c.fx, 0)), held: sum((x) => x.held),
        rateMissing: receipts.filter((x) => x.rateMissing).length };
    });
  }

  const all = (data) => data.payments || [];
  /**
   * A project's payments.
   */
  const forProject = (data, pid) => all(data).filter((p) => p.project === pid);
  /**
   * The payments tied to a milestone (its epic key).
   */
  const forEpic = (data, key) => all(data).filter((p) => p.epic === key);
  /**
   * A payment by its id or by its invoice task's key; `null` when there is none.
   */
  const byKey = (data, key) => all(data).find((p) => p.id === key || p.task === key) || null;

  const scoped = (data, o) => { const ids = NS.GanttIndex.projects(o && o.project); return all(data).filter((p) => !ids || ids.includes(p.project)); };

  /**
   * The money by calendar month between two day numbers: `[{from, to, contract, expected, received, overdue, fx,
   * estimated, empty}]` in the reporting currency.
   *
   * @remarks
   * `opts.project` (an id or a list) narrows it to those projects. `estimated` marks a month with a receipt whose rate is not written;
   * `empty` a month with nothing in it.
   */
  function months(data, from, to, opts) {
    const out = M.monthsBetween(from, to).map((m) => Object.assign(m, { contract: 0, expected: 0, received: 0, paidOut: 0, net: 0, overdue: 0, fx: 0, estimated: false, empty: false }));
    const at = (iso) => { const n = D.dayNum(iso); return out.find((m) => n >= m.from && n <= m.to); };
    scoped(data, opts).forEach((p) => {
      const i = info(data, p);
      const usd = (x) => toUsd(data, x, p.currency);
      const c = p.dueByContract && at(p.dueByContract); if (c) c.contract += usd(p.amount);
      // expected = the money that came in that month + what is still out, on the day it is now expected;
      // so a month never shows more received than expected, and a paid payment counts where the money landed
      // money received counts at its own day's rate; its conversions' exchange differences in the month they happened
      i.receipts.forEach((r) => {
        const m = at(r.date);
        if (m) { m.received += r.usd; if (r.rateMissing) m.estimated = true; }
        r.conversions.forEach((c) => { const mc = at(c.date); if (mc) mc.fx += c.fx; });
      });
      // what is still out counts in the month it is due: as expected while its day is ahead, as overdue once passed
      const rest = i.state === 'paid' ? 0 : Math.max(0, p.amount - i.received);
      const e = rest && i.expected && at(i.expected);
      if (e) { if (i.overdue) e.overdue += usd(rest); else e.expected += usd(rest); }
    });
    // commissions and referral fees paid out of what came in (GanttCosts, kind fee): by their day, at its rate; «Чистыми» = received − paid out
    NS.GanttCosts.fees(data, opts).forEach((c) => {
      const m = at(c.from);
      if (!m) return;
      const ids = NS.GanttIndex.projects(opts && opts.project), s = NS.GanttCosts.shares(data, c);
      const share = ids ? ids.reduce((a, id) => a + (s[id] || 0), 0) : 1;
      m.paidOut += NS.GanttCosts.onceUsd(data, c) * share;
      if (c.currency !== reporting(data) && !c.rate) m.estimated = true;
    });
    out.forEach((m) => { m.net = m.received - m.paidOut; m.empty = !m.contract && !m.expected && !m.received && !m.paidOut && !m.overdue && !m.fx; });
    return out;
  }

  /** Everything past its expected day and not paid in full, for one project or all: the sum, the count, the oldest. */
  function overdueOf(data, opts) {
    const T = D.dayNum(data.today);
    const list = scoped(data, opts).filter((p) => info(data, p).overdue);
    return {
      usd: list.reduce((a, p) => a + toUsd(data, Math.max(0, p.amount - info(data, p).received), p.currency), 0),
      count: list.length,
      oldestDays: list.reduce((a, p) => Math.max(a, T - D.dayNum(info(data, p).expected)), 0),
      ids: list.map((p) => p.id),
    };
  }

  /**
   * A payment with one receipt added, replaced or removed - what the receipt form sends to the host. Pure: the
   * payment passed in is not changed; receipts stay in date order.
   */
  const edit = {
    receipt(p, r, index) {
      const received = p.received.slice();
      if (index == null) received.push(r); else received[index] = r;
      return Object.assign({}, p, { received: received.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) });
    },
    dropReceipt(p, index) { return Object.assign({}, p, { received: p.received.filter((r, k) => k !== index) }); },
  };

  /**
   * The payment problems: `invoiceNow`, `payOverdue`, `invoiceDate`, `noInvoiceTask` and `noRate`, in the shape of
   * GanttRules.warnings (plus `payment`, the payment's id).
   */
  function warnings(data) {
    const out = [];
    const add = (rule, p, args) => out.push({ id: rule + ':' + p.id, rule, msg: rule, key: p.task || null, payment: p.id, project: p.project, args: args || {} });
    all(data).forEach((p) => {
      const i = info(data, p);
      if (p.trigger !== 'before' && i.epic && i.epic.cat === 'done' && i.task && i.task.status === 'To Do') add('invoiceNow', p, { ms: i.epic.title });
      if (i.overdue && !(i.task && i.task.status === 'Done')) add('payOverdue', p, { n: i.overdueDays, date: i.expected });
      if (i.task && i.expected && i.task.due && i.task.due !== i.expected) add('invoiceDate', p, { due: i.task.due, expected: i.expected });
      if (i.epic && !i.task) add('noInvoiceTask', p, { ms: i.epic.title });
      i.receipts.filter((r) => r.rateMissing).forEach((r) => out.push({ id: 'noRate:' + p.id + ':' + r.date, rule: 'noRate', msg: 'noRate',
        key: p.task || null, payment: p.id, project: p.project, args: { date: r.date, amount: r.amount, currency: p.currency } }));
    });
    return out;
  }

  return { info, edit, receiptUsd, overdue: overdueOf, forProject, forEpic, byKey, months, warnings };
})();

NS.GanttPay = GanttPay;

// src/data/ganttCosts.js
/**
 * Procurement: what the company buys from outside to do the projects - tools and subscriptions, contractors, one-off
 * purchases - and what it costs a month.
 *
 * @remarks
 * PMBOK Guide, 8th edition (2025): procurement - what is bought from a seller under an agreement (who sells it, what,
 * for how much, from when to when) and is followed until it closes - and the Finance performance domain, where a
 * cost is **direct** when it serves one project alone and **indirect** (overhead) when it serves the whole company
 * and is shared. Here a procurement belongs to a project (`project` set: direct) or is shared (`project` null:
 * indirect, «Общие»). The shared ones are split over the projects by the hours logged on each, month by month (the
 * PO, 4 Dec 2026), in GanttFinance; this module keeps them apart and never divides them.
 *
 * | Field | Means |
 * | --- | --- |
 * | `kind` | `tool` (a tool or subscription), `contractor` (a contractor or a service), `other` (a one-off purchase), `fee` (a commission or referral fee paid out of what came in) |
 * | `title`, `vendor` | what it is («Claude Team») and who sells it («Anthropic») |
 * | `project` | the project it serves (direct), or `null`: shared by the company (indirect) |
 * | `amount`, `currency`, `billing` | what is paid and how often: `month`, `year`, or `once` |
 * | `from`, `to` | the agreement's first day and, when it ends, its last (`null`: until cancelled); a one-off is paid on `from` |
 * | `seats` | how many seats or licences, when it is sold by the seat (`null` otherwise) |
 * | `owner` | who looks after it (a person id) |
 * | `note`, `log` | a free note, and every change with who and why (as payments) |
 * | `rate`, `rateSource` | a one-off in another currency: the rate of its day (the NBU's, or typed), as a receipt's; without it, the planning rate |
 * | `payments` | a fee only: the client payments it was paid for - one or several (one person brought two clients, one fee covers both) |
 *
 * Commissions and referral fees (`fee`), by the PO's direction of 4 Dec 2026: the company does the work itself, so it
 * is the principal and revenue stays gross (IFRS 15 B34–B36); a fee to whoever brought the client is an expense of
 * obtaining the contract (IFRS 15.91–94), counted on the day it was paid. It is a one-off; to whom it went is optional;
 * what matters is which client payments it was paid for. Its cost goes to those payments' projects in proportion to
 * the money each brought (`shares`); with no payment named, to its own project, else it is shared. The Payments
 * view's month table subtracts the fees («Отправлено» → «Чистыми», as the company's ledger); «Финансы» counts them as
 * direct costs.
 *
 * A month's cost is in the reporting currency at the planning rates (GanttMoney, as for payments): a monthly
 * agreement counts its amount in every month it runs, a yearly one a twelfth, a one-off its whole amount in its month.
 * The state: `planned` (it starts after today), `active`, `ended` (its last day has passed); a one-off whose day has
 * come is `paid`.
 *
 * The page writes procurements into our database on the local server, never Jira; each change carries its author and
 * a required comment (GanttApp `onCostSave`), through its window (CostDialog).
 * @module
 */
const GanttCosts = (function () {
  const D = NS.GanttDates;
  /** The kinds of procurement, in the order the form offers them. */
  const KINDS = ['tool', 'contractor', 'other', 'fee'];
  /** How often an agreement is paid, in the order the form offers them. */
  const BILLING = ['month', 'year', 'once'];

  /** Every procurement of the plan. */
  const all = (data) => data.costs || [];
  /** A procurement by its id; `null` when there is none. */
  const byId = (data, id) => all(data).find((c) => c.id === id) || null;
  /** The costs of one project (direct): its own, and fees paid for its client payments (`shares` says how much of each). */
  const forProject = (data, pid) => all(data).filter((c) => shares(data, c)[pid]);
  /** The shared costs (indirect: the whole company) - those no project takes a share of. */
  const shared = (data) => all(data).filter((c) => !Object.keys(shares(data, c)).length);

  const M = NS.GanttMoney;
  const toReporting = M.toReporting;

  /** `planned` (starts after today), `active`, `ended` (its last day has passed); a one-off once its day has come: `paid`. */
  function state(data, c) {
    const T = D.dayNum(data.today);
    if (D.dayNum(c.from) > T) return 'planned';
    if (c.billing === 'once') return 'paid';
    return c.to && D.dayNum(c.to) < T ? 'ended' : 'active';
  }

  /** What a recurring agreement costs a month in the reporting currency: a yearly one a twelfth; 0 for a one-off. */
  function perMonth(data, c) {
    if (c.billing === 'once') return 0;
    const v = toReporting(data, c.amount, c.currency);
    return c.billing === 'year' ? v / 12 : v;
  }

  /** A one-off in the reporting currency: at the rate of its day when written (a fee, a purchase paid abroad), else the planning rate. */
  function onceUsd(data, c) {
    if (c.currency === M.reporting(data)) return c.amount;
    return c.rate ? c.amount * c.rate : toReporting(data, c.amount, c.currency);
  }

  /** What a procurement costs in one calendar month (day numbers of its first and last day), reporting currency. */
  function inMonth(data, c, a, b) {
    const s = D.dayNum(c.from), e = c.to ? D.dayNum(c.to) : Infinity;
    if (c.billing === 'once') return s >= a && s <= b ? onceUsd(data, c) : 0;
    return s <= b && e >= a ? perMonth(data, c) : 0;
  }

  /**
   * The costs by calendar month between two day numbers: `[{from, to, direct, shared, total}]`, reporting currency.
   *
   * @remarks
   * `opts.project` (a project id or a list) narrows the direct costs to those projects (the shared ones stay: they serve
   * every project).
   */
  function months(data, from, to, opts) {
    const ids = NS.GanttIndex.projects(opts && opts.project);
    const part = (s) => (ids ? ids.reduce((a, id) => a + (s[id] || 0), 0) : 1);
    const pick = (c) => !ids || !Object.keys(shares(data, c)).length || part(shares(data, c)) > 0;
    const list = all(data).filter(pick);
    return M.monthsBetween(from, to).map((m) => {
      let direct = 0, sh = 0;
      list.forEach((c) => {
        const v = inMonth(data, c, m.from, m.to);
        if (!v) return;
        const s = shares(data, c), ks = Object.keys(s);
        if (!ks.length) { sh += v; return; }
        direct += v * part(s);
      });
      return { from: m.from, to: m.to, direct, shared: sh, total: direct + sh };
    });
  }

  /**
   * Where a cost goes, as `{projectId: share}` adding up to 1; empty for a shared cost. A fee paid for client payments
   * goes to their projects by the money each brought (received, else by contract); any other cost to its project.
   */
  function shares(data, c) {
    if (c.kind === 'fee' && c.payments && c.payments.length) {
      const by = {};
      c.payments.forEach((id) => {
        const p = NS.GanttPay.byKey(data, id);
        if (!p) return;
        const i = NS.GanttPay.info(data, p);
        by[p.project] = (by[p.project] || 0) + (i.receivedUsd || toReporting(data, p.amount, p.currency) || 1);
      });
      const sum = Object.keys(by).reduce((a, k) => a + by[k], 0);
      if (sum) { Object.keys(by).forEach((k) => { by[k] /= sum; }); return by; }
    }
    return c.project ? { [c.project]: 1 } : {};
  }

  /** The fees (commissions, referrals) - for some projects (by their shares) or all, or tied to one client payment; newest first. */
  function fees(data, o) {
    const ids = NS.GanttIndex.projects(o && o.project);
    return all(data).filter((c) => c.kind === 'fee' && (!o || ((!ids || ids.some((id) => shares(data, c)[id])) && (!o.payment || (c.payments || []).indexOf(o.payment) >= 0))))
      .sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : 0));
  }

  /** The current month's costs (`months` for the month of today). */
  function thisMonth(data, opts) {
    const T = D.dayNum(data.today);
    return months(data, T, T, opts)[0];
  }

  /**
   * The changes the page makes, each returning the new list: a procurement saved (added or replaced by id) or dropped.
   */
  const edit = {
    save(list, c) { return (list || []).some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : (list || []).concat([c]); },
    drop(list, id) { return (list || []).filter((x) => x.id !== id); },
  };

  return { KINDS, BILLING, all, byId, forProject, shared, state, perMonth, inMonth, onceUsd, shares, fees, months, thisMonth, edit };
})();

NS.GanttCosts = GanttCosts;

// src/data/ganttFinance.js
/**
 * Project finances: what a project brought in, what its work and purchases cost, what is left - and where it is heading.
 *
 * @remarks
 * PMBOK Guide, 8th edition (2025), the Finance performance domain: estimate costs, set the budget (the cost baseline:
 * the approved, time-phased cost of the project, without the management reserve), then monitor and control finances -
 * actual against planned, a forecast at completion, and the variance. Here, in the reporting currency (GanttMoney):
 *
 * | Figure | What it is | From |
 * | --- | --- | --- |
 * | Получено (revenue) | money that came for the project's payments, at the receipt days' rates (cash basis) | `payments` (GanttPay) |
 * | Труд (labour) | what the people's work cost, by how each is paid (the PO, 4 Dec 2026): by the hour - hours logged × the rate that day; a monthly salary - the month's pay split over the projects by the hours that person logged on each that month | Jira worklogs, `rates` |
 * | Прямые расходы | the project's own procurements in the period, and its share of the commissions and referral fees paid for its client payments (IFRS 15.91: a cost to obtain a contract; revenue stays gross) | `costs` (GanttCosts: `forProject`, `shares`) |
 * | Общие (overhead) | the shared procurements (a fee with no payment and no project among them), and the monthly pay that went to no project (the PM, management, time between projects), split over the projects month by month by the hours logged on each that month (the PO: by hours) | `costs` without a project, `rates` |
 * | Маржа | revenue − labour − direct − shared; its % of revenue | |
 * | Бюджет (BAC) | the cost baseline the PM sets for the project: what its work and purchases may cost in all | `budgets` |
 * | Прогноз (EAC) | cost so far (all time) + the hours still estimated × their assignee's rate today (a salary as pay ÷ the person's hours a month) + the project's own procurements still to be paid until its last due date | |
 * | Отклонение (VAC) | BAC − EAC: below zero, the project will cost more than approved | |
 * | Прогноз маржи | the contracts' total − EAC | `payments` |
 *
 * Hours logged by a person with no rate on that day are counted as hours and named («нет ставки»), never priced at
 * zero silently. Shared costs of a month with no hours logged stay «не распределено». Everything is computed: the
 * page writes only rates and budgets (each change with who and why, as payments and procurements), never Jira.
 * @module
 */
const GanttFinance = (function () {
  const D = NS.GanttDates, M = NS.GanttMoney;

  /** How a person is paid: by the hour (`hour`: hours logged × rate) or a monthly salary (`month`). */
  const BASES = ['hour', 'month'];
  /** Every rate, oldest first: `[{id, person, basis, amount, currency, from, log}]` - a person's pay from a day, by the hour or by the month. */
  const rates = (data) => (data.rates || []).slice().sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  /** A person's rates, oldest first. */
  const ratesOf = (data, person) => rates(data).filter((r) => r.person === person);
  /** The rate a person had on a day (the latest that started on or before it); `null` when none had started. */
  function rateOn(data, person, iso) {
    let found = null;
    ratesOf(data, person).forEach((r) => { if (r.from <= iso) found = r; });
    return found;
  }
  /** A rate's amount (an hour's or a month's pay) in the reporting currency at the planning rates. */
  const hourly = (data, r) => (r ? M.toReporting(data, r.amount, r.currency) : 0);

  /** The project an hour logged on an item belongs to (the item's «Project»); `null` for an item no longer in the plan. */
  const projectOf = (data, key) => (data.byKey[key] ? data.byKey[key].project : null);

  /** The days of a calendar month (`{from, to}` day numbers). */
  const daysIn = (m) => m.to - m.from + 1;
  /** A person's working hours a month: Settings' own (`hoursMonth`), else the weekly norm × 52 ÷ 12. */
  const monthHours = (data, person) => {
    const p = data.people.find((x) => x.id === person);
    return p && p.hoursMonth ? p.hoursMonth : ((p && p.norm) || 40) * 52 / 12;
  };
  /** What a person's monthly pay is worth an hour when it has to be priced by the hour (a forecast): pay ÷ their hours a month. */
  const impliedHourly = (data, person, r) => hourly(data, r) / monthHours(data, person);

  /**
   * The work of one stretch inside one calendar month `m` (day numbers `a`…`b`): `{hours, cost, unrated, idle,
   * byProject: {id: {hours, cost, unrated}}}`.
   *
   * @remarks
   * Hourly pay: each worklog's hours × the rate on its day. Monthly pay: the month's pay for the days of the stretch
   * (a month's pay ÷ its days, day by day, so a raise mid-month counts from its day) is split over the projects by the
   * hours that person logged in the stretch; with no hours logged it is `idle` - paid, on no project (it joins the
   * shared costs).
   */
  function stretch(data, m, a, b) {
    const out = { hours: 0, cost: 0, unrated: 0, idle: 0, byProject: {} };
    const at = (pid) => out.byProject[pid] || (out.byProject[pid] = { hours: 0, cost: 0, unrated: 0 });
    const monthly = {};
    (data.worklogs || []).forEach((w) => {
      const n = D.dayNum(w.date);
      if (n < a || n > b) return;
      const pid = projectOf(data, w.key);
      if (!pid) return;
      const r = rateOn(data, w.person, w.date);
      const p = at(pid);
      p.hours += w.hours; out.hours += w.hours;
      if (!r) { p.unrated += w.hours; out.unrated += w.hours; return; }
      if (r.basis === 'month') { const x = monthly[w.person] || (monthly[w.person] = { hours: 0, byProject: {} }); x.hours += w.hours; x.byProject[pid] = (x.byProject[pid] || 0) + w.hours; return; }
      const c = w.hours * hourly(data, r); p.cost += c; out.cost += c;
    });
    // monthly pay: day by day, the rate of that day, split by the hours of the stretch
    const people = {};
    rates(data).forEach((r) => { if (r.basis === 'month') people[r.person] = true; });
    Object.keys(people).forEach((person) => {
      let pay = 0;
      for (let n = a; n <= b; n++) { const r = rateOn(data, person, D.isoOf(n)); if (r && r.basis === 'month') pay += hourly(data, r) / daysIn(m); }
      if (!pay) return;
      const x = monthly[person];
      if (!x || !x.hours) { out.idle += pay; return; }
      Object.keys(x.byProject).forEach((pid) => { const c = pay * x.byProject[pid] / x.hours; at(pid).cost += c; out.cost += c; });
    });
    return out;
  }

  /**
   * The work between two day numbers: `{hours, cost, unrated, idle, byProject: {id: {hours, cost, unrated}}}` -
   * `cost` the pay it took (hourly and monthly, see `stretch`), `unrated` the hours logged with no rate, `idle` the
   * monthly pay of stretches with no hours logged.
   */
  function labour(data, from, to) {
    const out = { hours: 0, cost: 0, unrated: 0, idle: 0, byProject: {} };
    M.monthsBetween(from, to).forEach((m) => {
      const s = stretch(data, m, Math.max(m.from, from), Math.min(m.to, to));
      ['hours', 'cost', 'unrated', 'idle'].forEach((k) => { out[k] += s[k]; });
      Object.keys(s.byProject).forEach((pid) => {
        const p = out.byProject[pid] || (out.byProject[pid] = { hours: 0, cost: 0, unrated: 0 });
        ['hours', 'cost', 'unrated'].forEach((k) => { p[k] += s.byProject[pid][k]; });
      });
    });
    return out;
  }

  /**
   * Month by month between two day numbers, the shared costs split over the projects by the hours logged on each that
   * month: `{byProject: {id: amount}, total, procurement, idle, unallocated}`.
   *
   * @remarks
   * The shared costs of a month are the shared procurements and the monthly pay that went to no project (`idle`: the
   * PM, management, a week between projects) - the company's overhead. A month with no hours logged at all keeps them
   * `unallocated`.
   */
  function sharedSplit(data, from, to) {
    const out = { byProject: {}, total: 0, procurement: 0, idle: 0, unallocated: 0 };
    M.monthsBetween(from, to).forEach((m) => {
      const a = Math.max(m.from, from), b = Math.min(m.to, to);
      // a month only partly in the span takes the share of its days that are
      const bought = NS.GanttCosts.shared(data).reduce((s, c) => s + NS.GanttCosts.inMonth(data, c, m.from, m.to), 0) * (b - a + 1) / daysIn(m);
      const h = stretch(data, m, a, b);
      const cost = bought + h.idle;
      if (!cost) return;
      out.total += cost; out.procurement += bought; out.idle += h.idle;
      if (!h.hours) { out.unallocated += cost; return; }
      Object.keys(h.byProject).forEach((pid) => { out.byProject[pid] = (out.byProject[pid] || 0) + cost * h.byProject[pid].hours / h.hours; });
    });
    return out;
  }

  /**
   * A project's direct costs between two day numbers: its own procurements (a month only partly in the span by its
   * share of days) and its share of the fees paid for its client payments (GanttCosts.shares), on their day.
   */
  function directCost(data, pid, from, to) {
    let sum = 0;
    M.monthsBetween(from, to).forEach((m) => {
      const a = Math.max(m.from, from), b = Math.min(m.to, to);
      NS.GanttCosts.forProject(data, pid).forEach((c) => {
        const v = NS.GanttCosts.inMonth(data, c, m.from, m.to);
        // a one-off counts whole in the span that holds its day; a recurring one by the share of the month's days
        const share = NS.GanttCosts.shares(data, c)[pid] || 0;
        sum += share * (c.billing === 'once' ? (D.dayNum(c.from) >= a && D.dayNum(c.from) <= b ? v : 0) : v * (b - a + 1) / (m.to - m.from + 1));
      });
    });
    return sum;
  }

  /** Money that came for a project between two day numbers, at the receipt days' rates. */
  function received(data, pid, from, to) {
    let sum = 0, estimated = false;
    NS.GanttPay.forProject(data, pid).forEach((p) => {
      NS.GanttPay.info(data, p).receipts.forEach((r) => {
        const n = D.dayNum(r.date);
        if (n >= from && n <= to) { sum += r.usd; if (r.rateMissing) estimated = true; }
      });
    });
    return { sum, estimated };
  }

  /** The first day anything was logged, received or bought: where «всё время» starts. */
  function firstDay(data) {
    const days = [].concat((data.worklogs || []).map((w) => w.date), (data.costs || []).map((c) => c.from),
      ...(data.payments || []).map((p) => p.received.map((r) => r.date))).filter(Boolean).sort();
    return days.length ? D.dayNum(days[0]) : D.dayNum(data.today);
  }

  /**
   * The span of a period up to today: `month` (this calendar month), `quarter`, `year`, `all` (from the first record).
   * Returns `{from, to}` as day numbers.
   */
  function span(data, period) {
    const T = D.dayNum(data.today);
    const d = new Date(T * 86400000);
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    const start = period === 'month' ? Date.UTC(y, m, 1) : period === 'quarter' ? Date.UTC(y, m - (m % 3), 1) : period === 'year' ? Date.UTC(y, 0, 1) : null;
    return { from: start == null ? firstDay(data) : Math.round(start / 86400000), to: T };
  }

  /** The budget (cost baseline) the PM set for a project; `null` when none is set. */
  const budgetOf = (data, pid) => (data.budgets || []).find((b) => b.project === pid) || null;

  /**
   * A project's forecast at completion: `{actual, remainingLabour, remainingHours, unratedHours, remainingDirect, eac,
   * bac, vac, contract, forecastMargin, end}`.
   *
   * @remarks
   * `actual` is every cost so far (labour, direct, its share of the shared ones); the rest is the open sub-tasks'
   * estimates still unspent at their assignee's rate today, and the project's own procurements from tomorrow to its
   * last due date (`end`). `bac`, `vac` are `null` with no budget.
   */
  function forecast(data, pid) {
    const T = D.dayNum(data.today), F = firstDay(data);
    const lab = labour(data, F, T).byProject[pid] || { cost: 0 };
    const actual = lab.cost + directCost(data, pid, F, T) + (sharedSplit(data, F, T).byProject[pid] || 0);
    let remainingLabour = 0, remainingHours = 0, unratedHours = 0, end = T;
    data.items.forEach((it) => {
      if (it.project !== pid) return;
      if (it.due && D.dayNum(it.due) > end) end = D.dayNum(it.due);
      if (it.cat === 'done' || it.estimate == null) return;
      const left = Math.max(0, it.estimate - (it.spent || 0));
      if (!left) return;
      remainingHours += left;
      const r = it.assignee ? rateOn(data, it.assignee, data.today) : null;
      if (r) remainingLabour += left * (r.basis === 'month' ? impliedHourly(data, it.assignee, r) : hourly(data, r)); else unratedHours += left;
    });
    const remainingDirect = end > T ? directCost(data, pid, T + 1, end) : 0;
    const eac = actual + remainingLabour + remainingDirect;
    const b = budgetOf(data, pid);
    const contract = NS.GanttPay.forProject(data, pid).reduce((s, p) => s + M.toReporting(data, p.amount, p.currency), 0);
    return { actual, remainingLabour, remainingHours, unratedHours, remainingDirect, eac, end: D.isoOf(end),
      bac: b ? M.toReporting(data, b.amount, b.currency) : null, vac: b ? M.toReporting(data, b.amount, b.currency) - eac : null,
      contract, forecastMargin: contract ? contract - eac : null };
  }

  /**
   * The projects' P&L for a period: `{rows: [{project, received, estimated, hours, labour, unrated, direct, shared,
   * cost, margin, marginPct, forecast}], total: {…}, unallocated}`, projects in the plan's order (the view sorts them).
   *
   * @remarks
   * `opts.project` (an id or a list) narrows the rows to those projects (the shared costs are still split over all of them).
   */
  function pnl(data, period, opts) {
    const s = span(data, period);
    const lab = labour(data, s.from, s.to), sh = sharedSplit(data, s.from, s.to);
    const only = NS.GanttIndex.projects(opts && opts.project);
    const pick = (p) => !only || only.includes(p.id);
    const rows = data.projects.filter(pick).map((p) => {
      const rec = received(data, p.id, s.from, s.to), l = lab.byProject[p.id] || { hours: 0, cost: 0, unrated: 0 };
      const direct = directCost(data, p.id, s.from, s.to), shared = sh.byProject[p.id] || 0;
      const cost = l.cost + direct + shared;
      return { project: p, received: rec.sum, estimated: rec.estimated, hours: l.hours, labour: l.cost, unrated: l.unrated, direct, shared, cost,
        margin: rec.sum - cost, marginPct: rec.sum ? (rec.sum - cost) / rec.sum : null, forecast: forecast(data, p.id) };
    });
    const add = (k) => rows.reduce((a, r) => a + r[k], 0);
    const total = { received: add('received'), estimated: rows.some((r) => r.estimated), hours: add('hours'), labour: add('labour'), unrated: add('unrated'),
      direct: add('direct'), shared: add('shared'), cost: add('cost') };
    total.margin = total.received - total.cost;
    total.marginPct = total.received ? total.margin / total.received : null;
    return { from: s.from, to: s.to, rows, total, unallocated: sh.unallocated, idle: sh.idle, sharedProcurement: sh.procurement };
  }

  /**
   * Money in and out by calendar month in a period: `[{from, to, inflow, labour, direct, shared, outflow, net, cum,
   * estimated}]` - what came, what the work and the purchases cost, the difference and its running sum.
   *
   * @remarks
   * `opts.project` (an id or a list) narrows it to those projects: their receipts, their labour, their own procurements
   * and their share of the shared ones.
   */
  function months(data, period, opts) {
    const s = span(data, period);
    const only = NS.GanttIndex.projects(opts && opts.project);
    let cum = 0;
    return M.monthsBetween(s.from, s.to).map((m) => {
      const a = Math.max(m.from, s.from), b = Math.min(m.to, s.to);
      const ids = only || data.projects.map((p) => p.id);
      let inflow = 0, estimated = false;
      ids.forEach((pid) => { const r = received(data, pid, a, b); inflow += r.sum; if (r.estimated) estimated = true; });
      const lab = labour(data, a, b);
      const labourCost = only ? only.reduce((x, pid) => x + (lab.byProject[pid] || { cost: 0 }).cost, 0) : lab.cost;
      const direct = ids.reduce((x, pid) => x + directCost(data, pid, a, b), 0);
      const sh = sharedSplit(data, a, b);
      const shared = only ? only.reduce((x, pid) => x + (sh.byProject[pid] || 0), 0) : sh.total;
      const outflow = labourCost + direct + shared;
      cum += inflow - outflow;
      return { from: m.from, to: m.to, inflow, labour: labourCost, direct, shared, outflow, net: inflow - outflow, cum, estimated };
    });
  }

  /**
   * The changes the page makes, each returning the new list: a rate saved (added or replaced by id) or dropped; a
   * project's budget saved.
   */
  const edit = {
    saveRate(list, r) { return (list || []).some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : (list || []).concat([r]); },
    dropRate(list, id) { return (list || []).filter((x) => x.id !== id); },
    saveBudget(list, b) { return (list || []).some((x) => x.project === b.project) ? list.map((x) => (x.project === b.project ? b : x)) : (list || []).concat([b]); },
  };

  return { BASES, rates, ratesOf, rateOn, hourly, monthHours, impliedHourly, labour, sharedSplit, directCost, received, span, budgetOf, forecast, pnl, months, edit, PERIODS: ['month', 'quarter', 'year', 'all'] };
})();

NS.GanttFinance = GanttFinance;

// src/data/ganttRules.js
/**
 * What the chart computes from the data: filters, progress, the critical path, the warnings, each person's load and
 * the plan as it stood on a past day.
 *
 * @remarks
 * How Jira CR maps to the chart: project → epic → story / task / bug → sub-task is the label column; a bar runs from
 * Start date to Due date, whole days, both ends included; an epic's Due date is its milestone (one epic = one
 * milestone); the «<Project> — LOE» epic is a dateless lane, never a milestone; «Blocks» is a finish-to-start arrow;
 * progress is hours spent over estimate, summed from sub-tasks.
 *
 * Critical path, per milestone: the chain of «Blocks» links into the item that finishes last before the milestone,
 * taking at each step back the predecessor that finishes last.
 *
 * The compared plan («Сравнить», a past day no earlier than the start of Jira history): every item's dates as they
 * stood at the end of that day, rebuilt from its change history; items created since are «новая», closed since
 * «закрыта»; deleted items leave no history.
 *
 * Warnings (each is an icon on its row and a line in «Проблемы»; a line opens its row, which scrolls into view and
 * pulses once):
 *
 * | Rule | Broken when |
 * | --- | --- |
 * | afterMilestone | an item ends after its epic's due date |
 * | afterParent | a sub-task ends after its parent |
 * | beforeBlocker | an item starts on or before the day an open item that blocks it ends |
 * | noMilestoneDate | a milestone epic of a project run to dates has no due date (LOE epics and ongoing projects are exempt) |
 * | overdue | the due date has passed and the status is not done |
 * | parentMismatch | an item is done while a sub-task is open, or every sub-task is done and the item is not |
 * | noEstimate | a sub-task is in progress with no original estimate |
 * | overNorm | a person's week is overloaded: its hours above `loadOver` % of the norm (Settings, default 100), within the horizon (Settings 1-26 weeks, default 6). Underload is shown on the strip, never a problem |
 * | dayOff | a working day of an item with its own dates falls on its assignee's day off (the shared calendar «CONE RED — Time off») |
 * | blockedLong | an item has been Blocked longer than the limit (Settings 1-20 working days, default 3) |
 * | lowSpi | a milestone's work is behind its plan: SPI = EV / PV below 0.9, once 8 h or more was planned |
 * | lowCpi | a milestone's work costs more hours than estimated: CPI = EV / AC below 0.9, once 8 h or more was logged |
 * | payOverdue, invoiceNow, invoiceDate, noInvoiceTask, noRate | the payment rules, in ganttPayments.js |
 *
 * Dates are optional below the milestone: a story, task, bug or sub-task may have its own dates or none, and both are
 * normal. One without stands on its parent's dates (a sub-task), else its milestone's (`placeOf`), drawn as a dashed
 * bar; nothing on the chart calls it a gap. A milestone epic of a dated project has a date (else noMilestoneDate); the LOE
 * epic never has one and is a plain lane with nothing written on it.
 *
 * Projects and ongoing work (PMBOK: a project is a temporary endeavour with a definite start and end; ongoing work -
 * operations - has no end date, and a portfolio holds both). A project is `dated` (the default) or `ongoing`
 * (`GanttProject.deadlines`; Settings → Projects): outsourcing paid by the month or hour, or our own product, worked
 * on when there is time. Its milestones may have no date and that is no problem (no noMilestoneDate); a date someone
 * did set still counts (overdue, afterMilestone). Its schedule is not judged: as with level-of-effort work, whose SPI
 * says nothing, its work stays out of SPI and SV - a scope of only ongoing work has none, and a mixed one (the
 * company) computes them from the dated work alone, so ongoing work never flatters or hides the schedule. Hours, the
 * load, CPI and the estimate at completion apply to both.
 *
 * An invoice task is a payment, not work: the work rules skip it. Load is by assignment (Jira's Assignee), never by
 * who logs hours: for each open item assigned to the person with an estimate, the remaining hours spread evenly over
 * its working days where `placeOf` puts it; a parent's own estimate counts only when none of its sub-tasks carries
 * one, so nothing counts twice. A week's norm is the person's hours a month from Settings spread over that month's working days (a week across two
 * months takes its share of each), else their weekly norm from the bot; either less their days off. A week that has ended
 * reads by the hours logged in Jira (`worklogs`: the fact); this week and later by that plan; overNorm warns only on
 * the plan (a past week cannot be fixed).
 *
 * Earned value (PMI, The Standard for Earned Value Management; PMBOK Guide 8th ed., 2025, the Finance and Schedule performance domains), in HOURS, never
 * money (the chart reads hours; money is «Финансы»'s - GanttFinance). At four levels: the company (Portfolio, every project shown summed: the
 * portfolio roll-up), a project (Project view), a milestone (its row and panel; the problems lowSpi and lowCpi), and
 * one story or task with its sub-tasks (its panel):
 *
 * | Figure | Is | From |
 * | --- | --- | --- |
 * | BAC | the budget at completion: every estimate in scope, counted once | Original estimate (sub-tasks; a parent's own only when no sub-task has one) |
 * | PV | planned value by today: each estimate spread evenly over its working days | Start and Due (an item without them on its parent's or milestone's, `placeOf`) |
 * | EV | earned value by the fixed-formula rule 20/80 (PMI's X/Y percent method for short work packages): 20% of an item's estimate when its work starts, 100% when it is Done; never «almost done» by feel | the first hour logged on it (else its start once it is in work), Jira status Done and the day it closed |
 * | AC | actual hours: every hour logged on the scope's items, by anyone | Jira worklogs |
 * | SV, CV | EV − PV, EV − AC | |
 * | SPI, CPI | EV / PV, EV / AC: 1 is on plan; below 0.9 is a problem (lowSpi, lowCpi) | |
 * | EAC, ETC, VAC | BAC / CPI (the hours it will take at today's efficiency), EAC − AC, BAC − EAC | |
 *
 * A task estimated at 4 h and logged at 3 h when Done earns 4: CPI above 1, good. People log hours on any item, their
 * own or not: AC counts them all, wherever they were logged.
 *
 * @invariant Everything here is a pure function of the data the mirror read; nothing is stored, and the critical
 * path and the warnings are recomputed on every load.
 * @module
 */

/**
 * The chart's rules as pure functions over a `GanttData`-shaped plan.
 *
 * @remarks
 * - `progress(item)` - hours spent over hours estimated, from the sub-tasks under the item; `null` with no estimate
 * - `criticalPath(data, epicKey)` - the longest «Blocks» chain into that milestone, as a set of keys
 * - `warnings(data, opts)` - every broken rule, one row per item and rule (the table in this module), as data:
 *   `{rule, msg, args}`; `opts.blockedLimit` (working days, default 3, 1-20) and `opts.horizonWeeks` (default 6,
 *   1-26) come from the user's settings
 * - `warningText(data, w, L)` - a warning's sentence in the language `L` (from `useI18n`)
 * - `weeklyLoad(data, personId, mondays)` - per week against the person's norm: `planned` (open estimates) and
 *   `logged` (Jira worklogs, with the `items` they went to); `past` marks a week that has ended, read by `logged`;
 *   `current` this week, read by both (logged so far against the plan)
 * - `placeOf(data, item)` - where it stands: own dates, else (a sub-task) its parent's, else its milestone's
 * - `timeOffIn(data, personId, from, to)`, `offNote(data, personId, day)` - a person's time off in a span, a day's note
 * - `offDays(data, personId)`, `partOff(data, personId)` - the whole days off, and the absences for part of a day
 *   (`timeOff[].hours`): a part-day absence takes its hours off that day's capacity, never the whole day
 * - `assigned(data)` - the people with open work assigned to them (Jira's Assignee): the People view and its filter
 * - `planAt(data, iso)` - every item's dates as they stood at the end of that day, from Jira's change history
 * - `changes(data, fromIso, toIso)` - every date change in the period, newest first
 * - `milestoneMoves(epic)` - first due date, current due date, how many times it moved
 *
 * @invariant the chart writes nothing back: none of these functions changes the data it is given.
 */
const GanttRules = (function () {
  const D = NS.GanttDates;
  /**
   * The rules' defaults: `blockedLimit` (working days a Blocked item may wait) and `horizonWeeks` (how many weeks ahead
   * the load is checked). Settings may change both.
   */
  const DEFAULTS = { blockedLimit: 3, horizonWeeks: 6, loadUnder: 70, loadOver: 100 };
  /**
   * The control threshold for SPI and CPI: an index below 0.9 (10 % off) is a problem.
   */
  const EVM_LIMIT = 0.9;
  // the earning rule: 20/80 - a fifth of an item's estimate is earned when its work starts, the rest when it is Done
  const EVM_START = 0.2;
  const ix = (data) => NS.GanttIndex.of(data);
  /**
   * An item's direct children in the plan, from the index.
   */
  const kids = (data, key) => ix(data).kids(key);

  /**
   * An item's hours: estimate and spent summed over its sub-tasks (or itself, for a sub-task) as `{est, spent, ratio}`;
   * `null` when nothing under it is estimated.
   *
   * @remarks
   * `ratio` is spent ÷ estimate, capped at 1: the bar's fill.
   */
  function progress(data, item) {
    const subs = item.type === 'subtask' ? [item] : ix(data).subtasksUnder(item.key);
    const est = subs.reduce((s, x) => s + (x.estimate || 0), 0);
    if (!est) return null;
    const spent = subs.reduce((s, x) => s + (x.spent || 0), 0);
    return { est, spent, ratio: Math.min(1, spent / est) };
  }

  /**
   * A milestone's critical path: the keys of the chain of blockers that ends with its item finishing last (a `Set`).
   *
   * @remarks
   * Each step back takes the blocker that finishes last; sub-tasks, canceled items and undated items take no part.
   * Memoised per plan.
   */
  function criticalPath(data, epicKey) {
    return ix(data).memo('critical', epicKey, () => criticalPathOf(data, epicKey));
  }

  function criticalPathOf(data, epicKey) {
    const inEpic = data.items.filter((i) => i.epic === epicKey && i.type !== 'subtask' && i.start && i.due && i.status !== 'Canceled');
    if (!inEpic.length) return new Set();
    const keys = new Set(inEpic.map((i) => i.key));
    const preds = {};
    inEpic.forEach((i) => i.blocks.forEach((b) => { if (keys.has(b)) (preds[b] = preds[b] || []).push(i); }));
    // the chain ends at the item that finishes last; each step back takes the predecessor that finishes last
    let end = inEpic.reduce((a, b) => (D.dayNum(b.due) > D.dayNum(a.due) ? b : a));
    const path = new Set([end.key]);
    while (preds[end.key] && preds[end.key].length) {
      end = preds[end.key].reduce((a, b) => (D.dayNum(b.due) > D.dayNum(a.due) ? b : a));
      if (path.has(end.key)) break;
      path.add(end.key);
    }
    return path;
  }

  /**
   * A person's whole days off as a `Set` of day numbers, from the plan's time off. Memoised per plan.
   *
   * @remarks
   * An absence for part of a day (`hours` set) is not a day off: it is in {@link partOff}.
   */
  function offDays(data, personId) {
    return ix(data).memo('off', personId, () => {
      const s = new Set();
      data.timeOff.filter((t) => t.person === personId && t.hours == null).forEach((t) => {
        for (let n = D.dayNum(t.from); n <= D.dayNum(t.to); n++) s.add(n);
      });
      return s;
    });
  }

  /**
   * A person's absences for part of a day: a `Map` of day number to `{hours, note, share}`. Memoised per plan.
   *
   * @remarks
   * `hours` is what the absence takes from that day (two on one day are summed, capped at the working day: the weekly
   * norm ÷ 5); `share` is that part of the working day, 0…1 (the height of its hatch); `note` is the calendar's words.
   */
  function partOff(data, personId) {
    return ix(data).memo('partOff', personId, () => {
      const m = new Map();
      const person = data.people.find((p) => p.id === personId);
      const day = person && person.norm ? person.norm / 5 : 8;
      (data.timeOff || []).filter((t) => t.person === personId && t.hours != null && t.hours > 0).forEach((t) => {
        const n = D.dayNum(t.from);
        const was = m.get(n);
        const hours = Math.min(day, (was ? was.hours : 0) + t.hours);
        m.set(n, { hours, note: was && was.note ? was.note + ', ' + (t.note || '') : t.note || null, share: hours / day });
      });
      return m;
    });
  }

  /** A person's time off that overlaps a span (ISO from-to, both included): `[{from, to, note, hours}]`, earliest first. */
  function timeOffIn(data, personId, from, to) {
    if (!personId || !from || !to) return [];
    const a = D.dayNum(from), b = D.dayNum(to);
    return (data.timeOff || []).filter((t) => t.person === personId && D.dayNum(t.from) <= b && D.dayNum(t.to) >= a)
      .sort((x, y) => (x.from < y.from ? -1 : 1));
  }

  /** The calendar's words for one day off of a person («Vacation»), or null. */
  function offNote(data, personId, n) {
    const t = (data.timeOff || []).find((x) => x.person === personId && D.dayNum(x.from) <= n && D.dayNum(x.to) >= n);
    return t ? t.note || null : null;
  }

  /** Open work for the load: not an epic, not an invoice task, not done or canceled. */
  const isWork = (i) => i.type !== 'epic' && !i.invoice && i.cat !== 'done' && i.status !== 'Canceled';
  /** The people with open work assigned to them, in the people list's order; not those Settings switches off. */
  function assigned(data) {
    return ix(data).memo('assigned', '', () => {
      const ids = new Set(data.items.filter((i) => isWork(i) && i.assignee).map((i) => i.assignee));
      const off = new Set(data.hiddenPeople || []);
      return data.people.filter((p) => ids.has(p.id) && !off.has(p.id));
    });
  }

  /**
   * Where an item stands on the timeline: its own dates when it has both; without them a sub-task takes its parent's,
   * and any item its milestone epic's (start to due). `{start, due, from: 'own' | 'parent' | 'epic'}`, or null when
   * none has both dates. Items with and without dates are both normal in Jira CR.
   */
  function placeOf(data, i) {
    if (i.start && i.due) return { start: i.start, due: i.due, from: 'own' };
    if (i.type === 'epic') return null;
    const parent = i.type === 'subtask' && i.parent && data.byKey[i.parent];
    if (parent && parent.start && parent.due) return { start: parent.start, due: parent.due, from: 'parent' };
    const epic = i.epic && data.byKey[i.epic];
    if (epic && !epic.loe && epic.start && epic.due) return { start: epic.start, due: epic.due, from: 'epic' };
    return null;
  }

  /**
   * A person's load per week: for each Monday in `weeks`, `{monday, planned, logged, past, current, items, norm,
   * offDays, offHours, util, tone, over}`.
   *
   * @remarks
   * `planned` spreads each assigned, estimated item's remaining hours evenly over its working days (a parent's estimate
   * counts only when none of its sub-tasks has one); `logged` is the hours logged in Jira that week (`items` by key).
   * A week that has ended (`past`) reads by `logged`; this week (`current`) by both - logged so far against the plan;
   * later weeks by `planned`. `norm` is the person's hours a month spread over each month's working days when set,
   * else the weekly norm, less whole days off (`offDays`) and the hours of part-day absences (`offHours`). `over`:
   * the hours the week reads by (this week: the larger of logged and planned) as a share of the norm, in % (`util`), give
   * its `tone`: `under` below `opts.loadUnder` (default 70), `over` above `opts.loadOver` (default 100), else `ok`;
   * a week with no norm (all days off) is `over` when it holds hours, else has no tone. `over` is `tone === 'over'`.
   */
  function weeklyLoad(data, personId, weeks, opts) {
    const lim = Object.assign({}, DEFAULTS, opts || {});
    const off = offDays(data, personId);
    const part = partOff(data, personId);
    // what is assigned to the person and estimated, where placeOf puts it; a parent's estimate only when no sub-task has one
    const subs = data.items.filter((i) => isWork(i) && i.assignee === personId && i.estimate && placeOf(data, i)
      && (i.type === 'subtask' || !kids(data, i.key).some((s) => s.estimate)))
      .map((i) => Object.assign({}, i, placeOf(data, i)));
    const person = data.people.find((p) => p.id === personId);
    return weeks.map((mon) => {
      let planned = 0;
      subs.forEach((s) => {
        const a = D.dayNum(s.start), b = D.dayNum(s.due);
        const days = Math.max(1, D.workingDays(a, b));
        const left = Math.max(0, s.estimate - (s.spent || 0));
        const perDay = left / days;
        for (let n = Math.max(a, mon); n <= Math.min(b, mon + 6); n++) if (!D.isWeekend(n)) planned += perDay;
      });
      let offInWeek = 0, partHours = 0;
      for (let n = mon; n < mon + 5; n++) {
        if (off.has(n)) offInWeek++;
        else if (part.has(n)) partHours += part.get(n).hours;
      }
      // the norm: the hours a month set in Settings, spread over the month's working days, else the bot's weekly norm
      let norm;
      if (person.hoursMonth != null) {
        norm = 0;
        for (let n = mon; n < mon + 5; n++) {
          if (off.has(n)) continue;
          const d = new Date(n * 86400000);
          const m0 = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 86400000);
          const m1 = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0) / 86400000);
          norm += person.hoursMonth / Math.max(1, D.workingDays(m0, m1));
        }
        norm = Math.max(0, Math.round((norm - partHours) * 10) / 10);
      } else norm = Math.max(0, Math.round((person.norm * (5 - offInWeek) / 5 - partHours) * 10) / 10);
      // a week that has ended reads by the hours logged in Jira (the fact); this week by both; later weeks by the plan
      const thisMon = D.mondayOf(D.dayNum(data.today));
      const past = mon + 7 <= thisMon;
      const current = mon === thisMon;
      const logs = (data.worklogs || []).filter((w) => w.person === personId && D.dayNum(w.date) >= mon && D.dayNum(w.date) < mon + 7);
      const logged = Math.round(logs.reduce((a, w) => a + w.hours, 0) * 10) / 10;
      const byKey = {};
      logs.forEach((w) => { byKey[w.key] = (byKey[w.key] || 0) + w.hours; });
      const items = Object.keys(byKey).map((key) => ({ key, hours: byKey[key] })).sort((a, b) => b.hours - a.hours);
      const plan = Math.round(planned * 10) / 10;
      const shown = past ? logged : current ? Math.max(logged, plan) : plan;
      const util = norm > 0 ? Math.round((shown / norm) * 100) : null;
      const tone = util == null ? (shown > 0 ? 'over' : null) : util > lim.loadOver ? 'over' : util < lim.loadUnder ? 'under' : 'ok';
      return { monday: mon, planned: plan, logged, past, current, items, norm, offDays: offInWeek, offHours: Math.round(partHours * 10) / 10,
        util, tone, over: tone === 'over' };
    });
  }

  /**
   * Earned value analysis in hours for a scope - the whole company (every project in `data`), a project, a milestone (its
   * epic) or one item with its sub-tasks: `scope` = `{all: true}`, `{project}`, `{epic}` or `{key}`. The company's
   * figures are the projects' summed, and its indices are computed from those sums (never an average of the projects'
   * indices), as a portfolio roll-up of earned value is. Returns `{ongoing, milestones, bac, pv, ev, ac, sv, cv, spi, cpi, eac, etc, vac, pct,
   * curve: [{monday, pv, ev?, ac?}]}` - `ongoing`: the scope is only ongoing work, so `spi` and `sv` are `null`; in a
   * mixed scope they come from its dated work alone; `milestones` - the scope's dated milestones `[{key, title, x (day), late}]` (indices `null` until their base is 0.5 h or more), or `null` when nothing in the
   * scope is estimated. The rules are in the module comment (Earned value).
   */
  function evm(data, scope) {
    const pids = scope.project != null ? NS.GanttIndex.projects(scope.project) : null;
    const key = scope.all ? 'all' : scope.key || scope.epic || (pids ? pids.join(',') : 'all');
    return ix(data).memo('evm', (scope.all ? '' : scope.key ? 'k:' : scope.epic ? 'e:' : 'p:') + key, () => {
      const T = D.dayNum(data.today);
      const inScope = (i) => i.type !== 'epic' && !i.invoice && i.status !== 'Canceled'
        && (scope.all ? true : scope.key ? i.key === scope.key || i.parent === scope.key : scope.epic ? i.epic === scope.epic : !pids || pids.includes(i.project));
      const all = data.items.filter(inScope);
      // the budget: each estimate once - a sub-task's, or a parent's own when none of its sub-tasks has one
      const keys = new Set(all.map((i) => i.key));
      const logs = (data.worklogs || []).filter((w) => keys.has(w.key));
      const firstLog = {};
      logs.forEach((w) => { const n = D.dayNum(w.date); if (firstLog[w.key] == null || n < firstLog[w.key]) firstLog[w.key] = n; });
      const work = all.filter((i) => i.estimate && (i.type === 'subtask' || !kids(data, i.key).some((s) => s.estimate)))
        .map((i) => {
          const p = placeOf(data, i);
          const a = p ? D.dayNum(p.start) : null, b = p ? D.dayNum(p.due) : null;
          // 20/80: a fifth is earned the day the work starts (its first logged hour, else its start once it is in work),
          // the rest the day it is Done (the day it closed, else its due day)
          const doneOn = i.cat === 'done' ? D.dayNum(i.closed || (p && p.due) || data.today) : null;
          const begun = i.cat === 'progress' || i.cat === 'done' || i.status === 'Blocked';
          const startOn = firstLog[i.key] != null ? firstLog[i.key] : begun ? Math.min(T, a != null ? a : T) : null;
          return { est: i.estimate, a, b, days: p ? Math.max(1, D.workingDays(a, b)) : 1, doneOn, startOn, dated: !ongoing(data, i.project) };
        });
      if (!work.length) return null;
      const bac = work.reduce((s, w) => s + w.est, 0);
      // planned value by day n: each estimate spread evenly over its working days; one with no dates is planned on its milestone's, else today
      const pvAt = (n, only) => work.reduce((s, w) => {
        if (only && !w.dated) return s;
        if (w.a == null) return s + (n >= T ? w.est : 0);
        if (n >= w.b) return s + w.est;
        if (n < w.a) return s;
        return s + w.est * D.workingDays(w.a, n) / w.days;
      }, 0);
      const evAt = (n, only) => work.reduce((s, w) => s + (only && !w.dated ? 0 : w.doneOn != null && w.doneOn <= n ? w.est : w.startOn != null && w.startOn <= n ? w.est * EVM_START : 0), 0);
      const acAt = (n) => logs.reduce((s, w) => s + (D.dayNum(w.date) <= n ? w.hours : 0), 0);
      const r1 = (v) => Math.round(v * 10) / 10;
      const pv = r1(pvAt(T)), ev = r1(evAt(T)), ac = r1(acAt(T));
      // the schedule from the dated work alone (ongoing work, like level of effort, says nothing about it)
      const anyDated = work.some((w) => w.dated), allDated = work.every((w) => w.dated);
      const pvD = allDated ? pv : r1(pvAt(T, true)), evD = allDated ? ev : r1(evAt(T, true));
      const spi = anyDated && pvD >= 0.5 ? Math.round((evD / pvD) * 100) / 100 : null;
      const cpi = ac >= 0.5 ? Math.round((ev / ac) * 100) / 100 : null;
      const eac = cpi ? r1(bac / cpi) : null;
      // the curve, week by week: the plan from the first planned day to the last; earned and actual up to today
      const firsts = work.filter((w) => w.a != null).map((w) => w.a).concat(logs.map((w) => D.dayNum(w.date)));
      const lasts = work.filter((w) => w.b != null).map((w) => w.b).concat([T]);
      const curve = [];
      if (firsts.length) {
        const end = Math.max.apply(null, lasts);
        for (let m = D.mondayOf(Math.min.apply(null, firsts)); m <= end + 6; m += 7) {
          const n = m + 6;
          curve.push({ monday: m, pv: r1(pvAt(n)), ev: n - 6 <= T ? r1(evAt(Math.min(n, T))) : null, ac: n - 6 <= T ? r1(acAt(Math.min(n, T))) : null });
        }
      }
      // the milestones of the scope with a date: where the curve meets what was promised
      // (not for the company: dozens of diamonds say nothing; nor for one item)
      const milestones = scope.key || scope.all ? [] : data.items.filter((e) => e.type === 'epic' && !e.loe && e.due && e.status !== 'Canceled'
        && (scope.all ? true : scope.epic ? e.key === scope.epic : !pids || pids.includes(e.project)))
        .map((e) => ({ key: e.key, title: e.title, x: D.dayNum(e.due), late: D.dayNum(e.due) < T && e.cat !== 'done' }))
        .sort((x, y) => x.x - y.x);
      return { ongoing: !anyDated, milestones, bac: r1(bac), pv, ev, ac, sv: anyDated ? r1(evD - pvD) : null, cv: r1(ev - ac), spi, cpi, eac, etc: eac != null ? r1(Math.max(0, eac - ac)) : null,
        vac: eac != null ? r1(bac - eac) : null, pct: bac ? Math.round((ev / bac) * 100) : 0, curve };
    });
  }

  /**
   * The plan's problems: `[{id, rule, key, project, msg, args}]`, one per rule broken by an item.
   *
   * @remarks
   * `opts` - `blockedLimit`, `horizonWeeks` (DEFAULTS otherwise). The rules are the table in the file comment; invoice
   * tasks are left to the payment rules (GanttPay.warnings).
   */
  function warnings(data, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const out = [];
    const T = D.dayNum(data.today);
    const add = (rule, item, msg, args) => out.push({ id: rule + ':' + item.key + (msg ? ':' + msg : ''), rule, key: item.key, project: item.project, msg: msg || rule, args: args || {} });
    // an invoice task is a payment, not work: the payment rules (GanttPay) speak for it
    const live = data.items.filter((i) => i.status !== 'Canceled' && !i.invoice);
    live.forEach((i) => {
      const parent = i.parent && data.byKey[i.parent];
      const epic = i.epic && data.byKey[i.epic];
      if (i.type !== 'epic' && i.type !== 'subtask' && epic && !epic.loe && epic.due && i.due && D.dayNum(i.due) > D.dayNum(epic.due))
        add('afterMilestone', i, null, { due: i.due, ms: epic.title, msDue: epic.due });
      if (i.type === 'subtask' && parent && parent.due && i.due && D.dayNum(i.due) > D.dayNum(parent.due))
        add('afterParent', i, null, { due: i.due, parent: parent.key, parentDue: parent.due });
      if (i.type !== 'subtask' && i.start) ix(data).blockersOf(i.key).filter((b) => b.status !== 'Canceled' && b.due && b.cat !== 'done').forEach((b) => {
        if (D.dayNum(i.start) <= D.dayNum(b.due)) add('beforeBlocker', i, null, { start: i.start, blocker: b.key, blockerDue: b.due });
      });
      if (i.type === 'epic' && !i.loe && !i.due && !ongoing(data, i.project)) add('noMilestoneDate', i, null, { ms: i.title });
      if (i.type !== 'subtask' && !i.loe && i.due && D.dayNum(i.due) < T && i.cat !== 'done')
        add('overdue', i, null, { due: i.due, status: i.status });
      if (i.type !== 'subtask' && i.type !== 'epic') {
        const subs = kids(data, i.key).filter((s) => s.status !== 'Canceled');
        if (i.cat === 'done' && subs.some((s) => s.cat !== 'done')) add('parentMismatch', i, 'doneOpenSub');
        if (i.cat !== 'done' && subs.length && subs.every((s) => s.cat === 'done')) add('parentMismatch', i, 'subsDoneOpen');
      }
      if (i.cat === 'progress' && !i.loe && i.type !== 'epic' && !/— Meetings$/.test(i.title)) {
        if (i.type === 'subtask' && i.estimate == null) add('noEstimate', i);
      }
      // work planned on its assignee's day off: any item with its own dates (an item on its parent's or milestone's dates
      // does not count: those dates are not a plan for that person's days)
      if (i.type !== 'epic' && i.cat !== 'done' && i.start && i.due && i.assignee) {
        // any working day of the sub-task that falls on its person's day off, not only the first and the last
        const off = offDays(data, i.assignee);
        const hit = [];
        for (let n = D.dayNum(i.start); n <= D.dayNum(i.due); n++) if (!D.isWeekend(n) && off.has(n)) hit.push(n);
        if (hit.length) add('dayOff', i, hit.length > 1 ? 'dayOffMany' : null, { person: i.assignee, date: D.isoOf(hit[0]), n: hit.length });
      }
      if (i.status === 'Blocked' && i.type !== 'subtask' && i.blockedSince) {
        const wd = D.workingDays(D.dayNum(i.blockedSince) + 1, T);
        if (wd > o.blockedLimit) add('blockedLong', i, null, { n: wd, limit: o.blockedLimit, note: i.blockedNote || null });
      }
    });
    // earned value per milestone: behind the plan (SPI) or over its hours (CPI), below the usual 0.9 control threshold
    live.filter((e) => e.type === 'epic' && !e.loe && e.cat !== 'done').forEach((e) => {
      const v = evm(data, { epic: e.key });
      if (!v) return;
      if (v.spi != null && v.pv >= 8 && v.spi < EVM_LIMIT) add('lowSpi', e, null, { ms: e.title, spi: v.spi, ev: v.ev, pv: v.pv });
      if (v.cpi != null && v.ac >= 8 && v.cpi < EVM_LIMIT) add('lowCpi', e, null, { ms: e.title, cpi: v.cpi, ev: v.ev, ac: v.ac });
    });
    // over the weekly norm: one row per person with assigned work and week, within the horizon
    const weeks = Math.min(26, Math.max(1, Math.round(o.horizonWeeks)));
    const mondays = [];
    for (let m = D.mondayOf(T); m < D.mondayOf(T) + 7 * weeks; m += 7) mondays.push(m);
    assigned(data).forEach((p) => weeklyLoad(data, p.id, mondays, o).forEach((w) => {
      if (w.over) out.push({ id: 'overNorm:' + p.id + ':' + w.monday, rule: 'overNorm', msg: 'overNorm', person: p.id, monday: w.monday,
        args: { planned: Math.round(w.current ? Math.max(w.logged, w.planned) : w.planned), week: D.isoOf(w.monday), norm: Math.round(w.norm) } });
    }));
    if (NS.GanttPay) out.push.apply(out, NS.GanttPay.warnings(data));
    return out;
  }

  /** A warning's sentence in the language `L`: dates formatted, a person's id written as their name. */
  function warningText(data, w, L) {
    const a = Object.assign({}, w.args);
    ['due', 'msDue', 'parentDue', 'start', 'blockerDue', 'date', 'expected'].forEach((k) => { if (a[k]) a[k] = L.fmtDate(a[k]); });
    if (a.week) a.week = L.fmtDate(a.week, { short: true });
    if (a.person) { const p = data.people.find((x) => x.id === a.person); a.person = p ? p.name : a.person; }
    if (a.status) a.status = L.t('status.' + a.status);
    if (w.rule === 'blockedLong' && !a.note) a.note = L.t('warn.noBlockNote');
    const wd = { ru: ['рабочий день', 'рабочих дня', 'рабочих дней'], en: ['working day', 'working days'] };
    if (w.rule === 'blockedLong') { a.days = L.plural(a.n, wd); a.limit = L.plural(a.limit, wd); }
    if (w.msg === 'dayOffMany') a.days = L.plural(a.n, wd);
    if (w.rule === 'payOverdue') a.days = L.plural(a.n, { ru: ['день', 'дня', 'дней'], en: ['day', 'days'] });
    if (w.rule === 'noRate') a.amount = L.fmtMoney(a.amount, a.currency);
    if (w.rule === 'lowSpi' || w.rule === 'lowCpi') {
      const f = (x) => new Intl.NumberFormat(L.lang === 'ru' ? 'ru-RU' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
      ['spi', 'cpi'].forEach((k) => { if (a[k] != null) a[k] = f(a[k]); });
      ['ev', 'pv', 'ac'].forEach((k) => { if (a[k] != null) a[k] = L.fmtHours(a[k]); });
    }
    return L.t('warn.' + w.msg, a);
  }

  /**
   * The plan as it stood on a day (ISO): each item's `{start, due, existed, closedAfter}` by key, rebuilt from its
   * history. Memoised per plan and day; used to compare with a past day.
   */
  function planAt(data, iso) {
    return ix(data).memo('planAt', iso, () => planAtOf(data, iso));
  }

  function planAtOf(data, d) {
    const plan = {};
    data.items.forEach((i) => {
      const at = { start: i.start, due: i.due };
      const later = i.history.filter((h) => h.at > d);
      ['start', 'due'].forEach((f) => {
        const first = later.find((h) => h.field === f);
        if (first) at[f] = first.from;
      });
      plan[i.key] = { start: at.start, due: at.due, existed: i.created <= d, closedAfter: !!(i.closed && i.closed > d) };
    });
    return plan;
  }

  /**
   * Every change of dates and status between two moments (ISO, the first excluded), newest first, each with its item's
   * key, project, title and type.
   */
  function changes(data, fromIso, toIso) {
    const out = [];
    data.items.forEach((i) => i.history.forEach((h) => {
      if (h.at > fromIso && h.at <= toIso) out.push(Object.assign({ key: i.key, project: i.project, title: i.title, type: i.type }, h));
    }));
    return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }

  /**
   * How a milestone's due date moved: `{first, current, moves}` (its first due date, the current one, how many moves).
   */
  function milestoneMoves(epic) {
    const dues = epic.history.filter((h) => h.field === 'due');
    return { first: dues.length ? dues[0].from : epic.due, current: epic.due, moves: dues.length };
  }

  /**
   * The days from one ISO date to another (positive: later); `null` when either is missing.
   */
  function shift(a, b) {
    if (!a || !b) return null;
    return D.dayNum(b) - D.dayNum(a);
  }

  /**
   * An earned-value index's status: `good` (1 or more), `warn` (from {@link EVM_LIMIT} to 1: to watch), `bad` (below
   * it: a problem); `null` with no index. Every place that shows SPI or CPI (EvmCard, the Portfolio's columns) reads
   * it from here, always with its icon and word, never the colour alone.
   */
  const evmTier = (x) => (x == null ? null : x >= 1 ? 'good' : x >= EVM_LIMIT ? 'warn' : 'bad');

  /** Whether a project is ongoing work with no end date (`deadlines: 'ongoing'`), not a project run to dates. */
  function ongoing(data, pid) {
    const p = data.projects.find((x) => x.id === pid);
    return !!p && p.deadlines === 'ongoing';
  }

  return { ongoing, evmTier, progress, criticalPath, weeklyLoad, placeOf, warnings, warningText, planAt, changes, milestoneMoves, shift, offDays, partOff, timeOffIn, offNote, kids, assigned, evm, EVM_LIMIT, DEFAULTS };
})();

NS.GanttRules = GanttRules;

// src/components/iconNodes.js
// https://lucide.dev/license). Do not edit by hand: change MAP in the tool and run it again.
/** Each icon's SVG nodes by its name in the design system, as `[tag, attributes]` pairs. */
const ICON_NODES = {"chevronRight":[["path",{"d":"m9 18 6-6-6-6"}]],"chevronDown":[["path",{"d":"m6 9 6 6 6-6"}]],"chevronLeft":[["path",{"d":"m15 18-6-6 6-6"}]],"refresh":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"close":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"external":[["path",{"d":"M15 3h6v6"}],["path",{"d":"M10 14 21 3"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"}]],"alert":[["path",{"d":"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"}],["path",{"d":"M12 9v4"}],["path",{"d":"M12 17h.01"}]],"diamond":[["path",{"d":"M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0Z"}]],"calendar":[["path",{"d":"M8 2v3"}],["path",{"d":"M16 2v3"}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2"}],["path",{"d":"M3 9h18"}]],"history":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}],["path",{"d":"M12 7v5l4 2"}]],"link":[["path",{"d":"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13"}],["path",{"d":"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11"}],["path",{"d":"m9 15 6-6"}]],"person":[["path",{"d":"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"}],["circle",{"cx":"12","cy":"7","r":"4"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]],"blocked":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M4.929 4.929 19.07 19.071"}]],"layers":[["path",{"d":"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"}],["path",{"d":"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"}],["path",{"d":"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"}]],"folder":[["path",{"d":"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"}]],"people":[["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"}],["path",{"d":"M16 3.128a4 4 0 0 1 0 7.744"}],["path",{"d":"M22 21v-2a4 4 0 0 0-3-3.87"}],["circle",{"cx":"9","cy":"7","r":"4"}]],"list":[["path",{"d":"M3 5h.01"}],["path",{"d":"M3 12h.01"}],["path",{"d":"M3 19h.01"}],["path",{"d":"M8 5h13"}],["path",{"d":"M8 12h13"}],["path",{"d":"M8 19h13"}]],"compare":[["path",{"d":"M8 3 4 7l4 4"}],["path",{"d":"M4 7h16"}],["path",{"d":"m16 21 4-4-4-4"}],["path",{"d":"M20 17H4"}]],"sun":[["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],"moon":[["path",{"d":"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"}]],"filter":[["path",{"d":"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"}]],"settings":[["path",{"d":"M10 5H3"}],["path",{"d":"M12 19H3"}],["path",{"d":"M14 3v4"}],["path",{"d":"M16 17v4"}],["path",{"d":"M21 12h-9"}],["path",{"d":"M21 19h-5"}],["path",{"d":"M21 5h-7"}],["path",{"d":"M8 10v4"}],["path",{"d":"M8 12H3"}]],"flask":[["path",{"d":"M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"}],["path",{"d":"M6.453 15h11.094"}],["path",{"d":"M8.5 2h7"}]],"flag":[["path",{"d":"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"}]],"gear":[["path",{"d":"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"minus":[["path",{"d":"M5 12h14"}]],"plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"offline":[["path",{"d":"M12 20h.01"}],["path",{"d":"M8.5 16.429a5 5 0 0 1 7 0"}],["path",{"d":"M5 12.859a10 10 0 0 1 5.17-2.69"}],["path",{"d":"M19 12.859a10 10 0 0 0-2.007-1.523"}],["path",{"d":"M2 8.82a15 15 0 0 1 4.177-2.643"}],["path",{"d":"M22 8.82a15 15 0 0 0-11.288-3.764"}],["path",{"d":"m2 2 20 20"}]],"coins":[["path",{"d":"M13.744 17.736a6 6 0 1 1-7.48-7.48"}],["path",{"d":"M15 6h1v4"}],["path",{"d":"m6.134 14.768.866-.5 2 3.464"}],["circle",{"cx":"16","cy":"8","r":"6"}]],"today":[["path",{"d":"M8 2v3"}],["path",{"d":"M16 2v3"}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M8 13h.01"}],["path",{"d":"M12 13h.01"}],["path",{"d":"M16 13h.01"}],["path",{"d":"M8 17h.01"}],["path",{"d":"M12 17h.01"}],["path",{"d":"M16 17h.01"}]],"search":[["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":"11","cy":"11","r":"8"}]],"eyeOff":[["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],"pencil":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}],["path",{"d":"m15 5 4 4"}]],"trash":[["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],"banknote":[["rect",{"width":"20","height":"12","x":"2","y":"6","rx":"2"}],["circle",{"cx":"12","cy":"12","r":"2"}],["path",{"d":"M6 12h.01M18 12h.01"}]],"trendDown":[["path",{"d":"M16 17h6v-6"}],["path",{"d":"m22 17-8.5-8.5-5 5L2 7"}]],"foldAll":[["path",{"d":"m7 20 5-5 5 5"}],["path",{"d":"m7 4 5 5 5-5"}]],"unfoldAll":[["path",{"d":"m7 15 5 5 5-5"}],["path",{"d":"m7 9 5-5 5 5"}]],"grip":[["circle",{"cx":"9","cy":"12","r":"1"}],["circle",{"cx":"9","cy":"5","r":"1"}],["circle",{"cx":"9","cy":"19","r":"1"}],["circle",{"cx":"15","cy":"12","r":"1"}],["circle",{"cx":"15","cy":"5","r":"1"}],["circle",{"cx":"15","cy":"19","r":"1"}]],"sliders":[["path",{"d":"M10 8h4"}],["path",{"d":"M12 21v-9"}],["path",{"d":"M12 8V3"}],["path",{"d":"M17 16h4"}],["path",{"d":"M19 12V3"}],["path",{"d":"M19 21v-5"}],["path",{"d":"M3 14h4"}],["path",{"d":"M5 10V3"}],["path",{"d":"M5 21v-7"}]],"monitor":[["rect",{"width":"20","height":"14","x":"2","y":"3","rx":"2"}],["line",{"x1":"8","x2":"16","y1":"21","y2":"21"}],["line",{"x1":"12","x2":"12","y1":"17","y2":"21"}]],"info":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],"arrowDown":[["path",{"d":"M12 5v14"}],["path",{"d":"m19 12-7 7-7-7"}]],"arrowUp":[["path",{"d":"m5 12 7-7 7 7"}],["path",{"d":"M12 19V5"}]],"expand":[["path",{"d":"M15 3h6v6"}],["path",{"d":"m21 3-7 7"}],["path",{"d":"m3 21 7-7"}],["path",{"d":"M9 21H3v-6"}]],"collapse":[["path",{"d":"m14 10 7-7"}],["path",{"d":"M20 10h-6V4"}],["path",{"d":"m3 21 7-7"}],["path",{"d":"M4 14h6v6"}]],"gantt":[["path",{"d":"M10 6h8"}],["path",{"d":"M12 16h6"}],["path",{"d":"M3 3v16a2 2 0 0 0 2 2h16"}],["path",{"d":"M8 11h7"}]],"cart":[["path",{"d":"m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18"}],["path",{"d":"M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25"}],["circle",{"cx":"18","cy":"20","r":"2"}],["circle",{"cx":"8","cy":"20","r":"2"}]],"wallet":[["path",{"d":"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"}],["path",{"d":"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"}]],"panelClose":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M9 3v18"}],["path",{"d":"m16 15-3-3 3-3"}]],"panelOpen":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M9 3v18"}],["path",{"d":"m14 9 3 3-3 3"}]]};
/** Where the icons come from: the set, its version and licence. */
const ICON_SOURCE = { name: 'Lucide', version: '1.87.0', licence: 'ISC', url: 'https://lucide.dev' };
NS.ICON_NODES = ICON_NODES;
NS.ICON_SOURCE = ICON_SOURCE;

// src/components/kitIcons.jsx
/**
 * The icon set: Lucide glyphs (ISC), drawn inline. The shapes come from src/components/iconNodes.js, generated by
 * tools/gen-icons.js; only icons the kit names are in it.
 * @module
 */

/**
 * One icon of the kit: a Lucide glyph in the current text colour, 16px by default, with a 1.5px line at any size.
 *
 * @remarks
 * Props:
 * - `name` - a key of the icon set (`chevronRight`, `refresh`, `alert`, `diamond`, `external` …; `NS.ICON_NAMES`)
 * - `size` - a step of the icon scale: `xs` `s` `m` `l` (default) `xl` `xxl` - tokens icon-xs ... icon-xxl
 * - `label` - when given, the icon is announced with it; without one it is decoration and hidden from readers
 *
 * The glyphs are drawn on Lucide's 24-unit grid; the stroke is scaled so the line stays icon-line at every size, the
 * weight of the kit's text. A new icon: add it to MAP in tools/gen-icons.js and run the tool, never draw one by hand.
 *
 * Used in: Inside Button, IconButton, row warnings, problem lines, state views.
 *
 * @invariant an icon never carries meaning alone: a status, a warning or a link always has its words too.
 */
function Icon({ name, size, label }) {
  const node = NS.ICON_NODES[name];
  if (!node) return null;
  const s = NS.tokenPx('icon-' + (size || 'l'));
  return (
    React.createElement('svg', { className: "cr-icon", width: s || undefined, height: s || undefined, viewBox: "0 0 24 24"   , fill: "none", stroke: "currentColor",
      strokeWidth: s ? (NS.tokenPx('icon-line') * 24) / s : undefined, strokeLinecap: "round", strokeLinejoin: "round",
      role: label ? 'img' : undefined, 'aria-label': label || undefined, 'aria-hidden': label ? undefined : 'true',}
      , node.map(([tag, attrs], i) => React.createElement(tag, Object.assign({ key: i }, attrs)))
    )
  );
}

NS.Icon = Icon;
NS.ICON_NAMES = Object.keys(NS.ICON_NODES);

// src/components/kitAtoms.jsx
/**
 * The kit's atoms: button, icon button, segmented switch, select, stepper, toggle, filter chip, pills, tags, counter,
 * avatar, skeleton.
 *
 * @remarks
 * One control per job, everywhere on the page:
 *
 * | Job | Control | Where |
 * | --- | --- | --- |
 * | The one main act of the page | `Button kind="primary"` | «Обновить» |
 * | Any other act | `Button` (secondary or ghost) | «Сравнить», «Проблемы», «Сбросить фильтры» |
 * | A mode on and off | `Button` with `pressed` | «Сравнить», «Проблемы» |
 * | Leave for Jira | `Button` with `href` (new tab) | «Открыть в Jira» |
 * | Close a panel or a bar | `IconButton icon="close"` | windows (Dialog), the compare bar |
 * | Save a form; confirm a removal | `Button kind="primary" submit`; `Button kind="danger" submit` | payment forms |
 * | One of 2-5 options, one always chosen | `Segmented` (a `Select` below 1180px for the zoom) | views, zoom; language and theme |
 * | One of many | `Select`, the kit's own list, never the browser's | project, person, status |
 * | A whole number within bounds | `Stepper` | Settings: blocked limit, load horizon |
 * | Apply or lift a filter | `FilterChip` | «Только проблемы», «Только оплаты» |
 * | A setting on or off | `Toggle` | the prototype's Tweaks |
 * | Pick a past day | ‹ day › buttons and a range slider; no browser date picker | the compare bar |
 *
 * The chart has no edit controls (nothing drags, resizes or links; Jira is changed in Jira): the page writes only money
 * received and procurements, each in its window (Dialog with Pref rows - PaymentDialog, CostDialog; fields in
 * kitFields.jsx). No disabled controls (a control that cannot act is not drawn; a step button at its bound and a day
 * out of bounds in the calendar stay, disabled, so the control keeps its shape), no side panels (an item, problems,
 * Settings open in a window too; ✕, Esc or a click on the scrim closes it; a removal is confirmed inside its window),
 * and no second control for a job
 * that has one. Segmented or Select: up to five options on one line, Segmented. FilterChip or Toggle: a filter
 * on the content, FilterChip; a setting that takes effect at once, Toggle.
 *
 * States: one state-layer rule (Material 3) for every control - hover lays the control's own text colour over it at
 * 8%, a press at 12% and a 97% scale; a toggled state has its own colour. Corners are concentric (Apple HIG): a shape
 * inside another has the outer radius minus the gap (the segmented thumb is `r-control − 2px`).
 *
 * @invariant A screen never draws a control of its own; a new kind of choice gets a new atom here first. No control
 * is left to the browser's look: a native select, date picker or number input reads differently per browser.
 * @module
 */

/**
 * The one button of the kit: every text action on the page.
 *
 * @remarks
 * Props:
 * - `kind` - `primary` (the one main act of a view or a form: Refresh, «Сохранить»), `secondary` (default), `ghost`
 *   (quiet, in a bar or panel), `danger` (the act that removes something, only inside its own confirmation: «Удалить»)
 * - `submit` - the button sends its form (Enter in a field presses it too)
 * - `icon` - an icon name drawn before the label
 * - `href` - makes it a link that opens in a new tab (Open in Jira); `onClick` otherwise
 * - `busy` - the act is running: the label stays, the icon spins, the button does not take a second press
 * - `pressed` - for a button that switches a mode on (Compare): drawn held down while on
 * - `compact` - in a bar that may run short of room: below 1300px wide only the icon shows; the label stays for
 *   readers and as the tooltip
 *
 * Used in: Header (Проблемы, Обновить), filter bar (Сравнить), item panel (Открыть в Jira), state views (Сбросить
 * фильтры, Попробовать снова).
 */
function Button({ kind, icon, href, onClick, busy, pressed, compact, children, title, submit }) {
  const cls = 'cr-btn cr-btn--' + (kind || 'secondary') + (busy ? ' is-busy' : '') + (pressed ? ' is-pressed' : '') + (compact === 'narrow' ? ' cr-btn--compact-narrow' : compact ? ' cr-btn--compact' : '');
  const body = [icon ? React.createElement(Icon, { key: "i", name: icon,} ) : null, React.createElement('span', { key: "t", className: "cr-btn__label",}, children)];
  if (href) return React.createElement('a', { className: cls, href: href, target: "_blank", rel: "noopener noreferrer" , 'data-tip': title,}, body);
  return (
    React.createElement('button', { type: submit ? 'submit' : 'button', className: cls, onClick: busy ? undefined : onClick, 'aria-busy': busy || undefined,
      'aria-pressed': pressed == null ? undefined : !!pressed, 'data-tip': title,}, body)
  );
}

/**
 * A square button that shows only an icon, for acts every reader knows by their glyph (close, fold).
 *
 * @remarks
 * Props: `icon`, `label` (required: the button's name for readers and its tooltip), `onClick`, `disabled`,
 * `pressed` - for one that opens a panel (Settings): drawn held down while the panel is open.
 *
 * States: default, hover, pressed, focus.
 *
 * Used in: Closing a window or the compare bar.
 */
function IconButton({ icon, label, onClick, disabled, pressed }) {
  return (
    React.createElement('button', { type: "button", className: 'cr-iconbtn' + (pressed ? ' is-pressed' : ''), onClick: onClick, 'aria-label': label, 'data-tip': label,
      disabled: disabled, 'aria-pressed': pressed == null ? undefined : !!pressed,}
      , React.createElement(Icon, { name: icon,} )
    )
  );
}

/** Each token's number once read. */
const tokenCache = {};
/**
 * A token's value as a number, read from the page's stylesheet: px for a size (`tokenPx('sp-8')` is 8), ms for a
 * duration (`tokenMs('dur-move')`). For the few places that must hand a number to code - a popover's placement, a
 * chart library's props, an icon's line width - so even those take their sizes from tokens.json, never a literal.
 *
 * @remarks
 * Read once per token after the stylesheet has loaded (cached); 0 before that.
 */
function tokenPx(name) {
  if (name in tokenCache) return tokenCache[name];
  const raw = tokenRaw(name);
  const v = parseFloat(raw);
  if (!raw || isNaN(v)) return 0;
  tokenCache[name] = /ms$/.test(raw) ? v : /s$/.test(raw) ? v * 1000 : v;
  return tokenCache[name];
}
/** A duration token in ms (`tokenMs('dur-move')`); the same reader as tokenPx. */
const tokenMs = tokenPx;
/** A token's value as written (`tokenRaw('dash-plan')` is «5 4»): for an SVG attribute, which cannot read var(). */
function tokenRaw(name) {
  return typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim();
}

/**
 * Places a popover against the window (fixed) beside what opened it, so it never widens or scrolls the box it sits in
 * - a window's scrolling body, a table, a card.
 *
 * @remarks
 * Arguments: `open`, `anchor` and `pop` (refs: what opens it, the popover), `opts`: `gap` (a spacing token's name between them, sp-4),
 * `dx` (moves it sideways), `match` (at least the anchor's width), `fit` (a list: at most list-max-h, cut to the room on its
 * side; it scrolls inside), `onLost` (said when a page scroll or a resize takes the anchor away: a tooltip closes;
 * without it the popover follows its anchor). Below the anchor when it fits there, else on the roomier side; kept sp-8
 * inside the window. A transformed ancestor (a window opening, a card's stage) moves what «fixed» means: it measures
 * where 0,0 lands first. Returns the popover's `style` (null until placed: draw it hidden until then).
 */
function usePlaced(open, anchor, pop, opts) {
  const o = opts || {};
  const [pos, setPos] = React.useState(null);
  const lost = React.useRef(o.onLost);
  lost.current = o.onLost;
  React.useLayoutEffect(() => {
    if (!open || !anchor.current || !pop.current) { setPos(null); return undefined; }
    const place = () => {
      const el = pop.current, a = anchor.current;
      if (!el || !a) return;
      const b = a.getBoundingClientRect();
      el.style.left = '0px'; el.style.top = '0px'; el.style.maxHeight = 'none';
      if (o.match) el.style.minWidth = b.width + 'px';
      const z = el.getBoundingClientRect();
      const gap = tokenPx(o.gap || 'sp-4'), edge = tokenPx('sp-8');
      const below = window.innerHeight - b.bottom - gap - edge, above = b.top - gap - edge;
      const down = z.height <= below || below >= above;
      const room = Math.min(o.fit ? tokenPx('list-max-h') : Infinity, Math.max(tokenPx('list-min-h'), down ? below : above));
      const h = o.fit ? Math.min(z.height, room) : z.height;
      const left = Math.max(edge, Math.min(b.left + (o.dx ? -tokenPx(o.dx) : 0), window.innerWidth - z.width - edge));
      setPos({ left: left - z.left, top: (down ? b.bottom + gap : b.top - gap - h) - z.top, maxHeight: o.fit ? room : undefined, minWidth: o.match ? b.width : undefined });
    };
    place();
    const moved = (e) => { if (pop.current && e && e.target && pop.current.contains(e.target)) return; if (lost.current) lost.current(); else place(); };
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    return () => { window.removeEventListener('scroll', moved, true); window.removeEventListener('resize', moved); };
  }, [open]);
  return pos;
}

/**
 * A small «i» beside a term that says in plain words what the term means, on hover, on focus or on a tap.
 *
 * @remarks
 * Props: `label` (the button's name: «Что такое «SPI»»), `text` (the explanation, one or two plain sentences).
 * WAI-ARIA tooltip: the explanation is the button's description (`aria-describedby`), so a screen reader reads it on
 * focus; it shows while the pointer is over the button or the button has focus, and a tap toggles it on a touch
 * screen; Esc hides it; scrolling hides it. It opens below the «i» (above it when there is no room) and moves left to
 * stay inside the window; it is placed against the window, so it never widens or scrolls the box it sits in (a window's
 * body, a card). 16 px glyph in the muted ink,
 * a 24 px target.
 *
 * States: rest, hover/focus (the explanation shown).
 *
 * Used in: EvmCard, beside each figure's name (PV, EV, AC, SPI, CPI, EAC, done).
 */
function InfoTip({ label, text }) {
  const id = React.useId ? 'tip' + React.useId().replace(/:/g, '') : 'tip-' + label;
  const [open, setOpen] = React.useState(false);
  const btn = React.useRef(null);
  const ref = React.useRef(null);
  // open, the explanation is placed against the window (fixed), so it never widens or scrolls what it sits in; closed,
  // it takes no room at all (it stays in the page for readers: aria-describedby); a scroll or a resize closes it
  const pos = usePlaced(open, btn, ref, { gap: 'sp-6', dx: 'sp-8', onLost: () => setOpen(false) });
  return (
    React.createElement('span', { className: "cr-info", onMouseEnter: () => setOpen(true), onMouseLeave: () => setOpen(false),}
      , React.createElement('button', { type: "button", ref: btn, className: "cr-info__btn", 'aria-label': label, 'aria-describedby': id,
        onFocus: () => setOpen(true), onBlur: () => setOpen(false), onClick: () => setOpen((v) => !v),
        onKeyDown: (e) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); } },}
        , React.createElement(Icon, { name: "info", size: "m",} ))
      , React.createElement('span', { role: "tooltip", id: id, ref: ref, className: 'cr-info__tip' + (open ? ' is-open' : '') + (pos ? ' is-placed' : ''), style: pos || undefined,}, text)
    )
  );
}

// @nocard - a page-wide layer with no look of its own: its tooltip is InfoTip's popover
/**
 * The page's tooltips: any element with `data-tip` shows that text in a small popover - InfoTip's look - instead of
 * the browser's own `title` (slow, unstyled, and never shown on a touch screen or to the keyboard).
 *
 * @remarks
 * No props; GanttApp mounts it once inside `.cr-app`, and it listens to the whole page.
 * - Pointer: shows after a short rest (300 ms) on the element; moving to the next tipped element while one shows
 *   swaps at once; leaving hides it.
 * - Keyboard: a focused element with a tip shows it at once (focus-visible only); Esc hides it first (WCAG 1.4.13).
 * - Touch: a tap shows the tapped element's tip (its own action still happens); a tap elsewhere hides it.
 * - Scrolling hides it. It opens above the element, centred, below it when there is no room, and stays inside the
 *   window. The text may hold line breaks.
 *
 * `data-tip-clip` on a one-line text that may be cut off (a row's note): its tip shows only while it is cut off.
 *
 * The popover is visual: what it says is the element's `aria-label` or its visible text, so readers lose nothing.
 *
 * Used in: GanttApp. Elements: the bars, milestones, coins, load cells, time-off hatches, row notes and problem marks,
 * IconButton and Button (`title` prop), the header's «Jira на …», the payment table's rate marks, the setup lists' grips.
 */
function TipLayer() {
  const ref = React.useRef(null);
  const cur = React.useRef(null);
  const timer = React.useRef(0);
  const [tip, setTip] = React.useState(null);
  const [pos, setPos] = React.useState(null);
  React.useEffect(() => {
    const scope = (ref.current && ref.current.closest('.cr-app')) || document;
    const find = (t) => (t && t.closest ? t.closest('[data-tip]') : null);
    const show = (el) => {
      const text = el.getAttribute('data-tip');
      // a clipped text's tip (`data-tip-clip`) shows only while the text is cut off
      if (!text || (el.hasAttribute('data-tip-clip') && el.scrollWidth <= el.clientWidth)) return;
      cur.current = el;
      setTip({ text, r: el.getBoundingClientRect() });
    };
    const hide = () => { clearTimeout(timer.current); if (cur.current) { cur.current = null; setTip(null); } };
    const over = (e) => {
      if (e.pointerType === 'touch') return;
      const el = find(e.target);
      if (el === cur.current) return;
      clearTimeout(timer.current);
      if (!el) { hide(); return; }
      if (cur.current) show(el); else timer.current = setTimeout(() => show(el), 300);
    };
    const out = (e) => { const el = find(e.target); if (el && el !== find(e.relatedTarget)) { clearTimeout(timer.current); if (cur.current === el) hide(); } };
    const focus = (e) => { const el = find(e.target); if (el && e.target.matches && e.target.matches(':focus-visible')) show(el); };
    const down = (e) => { const el = find(e.target); if (e.pointerType === 'touch' && el) show(el); else hide(); };
    const key = (e) => { if (e.key === 'Escape' && cur.current) { e.stopPropagation(); hide(); } };
    scope.addEventListener('pointerover', over);
    scope.addEventListener('pointerout', out);
    scope.addEventListener('focusin', focus);
    scope.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      clearTimeout(timer.current);
      scope.removeEventListener('pointerover', over);
      scope.removeEventListener('pointerout', out);
      scope.removeEventListener('focusin', focus);
      scope.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);
  // placed after it is drawn: above the element, centred; below when there is no room; inside the window
  const box = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!tip || !box.current) { setPos(null); return; }
    const b = box.current.getBoundingClientRect(), r = tip.r, gap = tokenPx('sp-6'), edge = tokenPx('sp-8');
    const left = Math.max(edge, Math.min(window.innerWidth - edge - b.width, r.left + r.width / 2 - b.width / 2));
    const top = r.top - gap - b.height >= edge ? r.top - gap - b.height : Math.min(window.innerHeight - edge - b.height, r.bottom + gap);
    setPos({ left, top });
  }, [tip]);
  return (
    React.createElement('div', { ref: ref, className: "cr-tiplayer", 'aria-hidden': "true",}
      , tip ? React.createElement('div', { ref: box, className: 'cr-tip' + (pos ? ' is-open' : ''), style: pos || { left: 0, top: 0 },}, tip.text) : null
    )
  );
}

/**
 * A switch among two to five views or scales, one always chosen (the views, the zoom).
 *
 * @remarks
 * Props: `options` (`[{value, label}]`), `value`, `onChange(value)`, `label` (the group's name for readers).
 *
 * Used in: The views in the header (Портфель · Проект · Люди · Изменения), the zoom (День · Неделя · Месяц ·
 * Квартал), the theme and the language in Settings.
 */
function Segmented({ options, value, onChange, label }) {
  // the chosen option sits on a thumb that slides to the next choice on a spring (Apple's segmented control, M3's
  // connected button group); the first paint places it without moving
  const ref = React.useRef(null);
  const [thumb, setThumb] = React.useState(null);
  const placed = React.useRef(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const put = () => {
      const on = el.querySelector('.cr-seg__opt.is-on');
      if (!on) { setThumb(null); return; }
      setThumb({ x: on.offsetLeft, w: on.offsetWidth, animate: placed.current });
      placed.current = true;
    };
    put();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { placed.current = false; put(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, options.length]);
  return (
    React.createElement('div', { className: "cr-seg", role: "radiogroup", 'aria-label': label, ref: ref,}
      , thumb ? React.createElement('span', { className: 'cr-seg__thumb' + (thumb.animate ? ' is-moving' : ''), 'aria-hidden': "true",
        style: { width: thumb.w, transform: 'translateX(' + thumb.x + 'px)' },} ) : null
      , options.map((o) => (
        React.createElement('button', { key: o.value, type: "button", role: "radio", 'aria-checked': o.value === value,
          className: 'cr-seg__opt' + (o.value === value ? ' is-on' : ''), onClick: () => onChange(o.value),}
          , o.label
        )
      ))
    )
  );
}

/**
 * A labelled choice among many (a project, a person, a status): a button that opens the kit's own list under it.
 *
 * @remarks
 * Props: `label` (shown before the value), `options` (`[{value, label, hint}]`), `value`, `onChange(value)`,
 * `defaultOpen` (a card or a test shows the list open). When the first option's value is `all` it is the unfiltered one («Все проекты»): a line sets it apart, and any
 * other value marks the control as set. Without an `all` option (the Project view's project) nothing is «set».
 * Marked up as the WAI-ARIA select-only combobox: the button is `role="combobox"`, the list `role="listbox"`, and
 * the active option is `aria-activedescendant` while focus stays on the button. Keyboard: Enter, Space or ↓ opens it on the chosen option; ↑ ↓ Home End move; Enter picks; Esc and
 * Tab close it; typing a letter jumps to the next option that starts with it. A click outside closes it.
 *
 * Used in: The Project, Person and Status filters; the open project in the Project view.
 *
 * @invariant the list is drawn by the kit, never by the browser: the same look, words and keys in every browser,
 *   in both themes and both languages.
 */
function Select({ label, options, value, onChange, defaultOpen }) {
  const [open, setOpen] = React.useState(!!defaultOpen);
  const [active, setActive] = React.useState(0);
  const ref = React.useRef(null);
  const listRef = React.useRef(null);
  const btnRef = React.useRef(null);
  // the list lies over everything (fixed), never inside the box the select sits in - a window's body does not grow a scroll
  const pos = usePlaced(open, btnRef, listRef, { match: true, fit: true });
  const id = (React.useId ? React.useId() : React.useMemo(() => 'cr-sel-' + Math.random().toString(36).slice(2, 8), [])).replace(/:/g, '');
  const cur = Math.max(0, options.findIndex((o) => o.value === value));
  const hasAll = options[0].value === 'all';
  const show = (i) => { setActive(i == null ? cur : i); setOpen(true); };
  const pick = (i) => { setOpen(false); if (options[i] && options[i].value !== value) onChange(options[i].value); ref.current && ref.current.querySelector('button').focus(); };
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  React.useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.children[active];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [open, active]);
  const key = (e) => {
    const n = options.length;
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(n - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(n - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
    else if (e.key.length === 1) {
      const ch = e.key.toLowerCase();
      for (let k = 1; k <= n; k++) { const i = (active + k) % n; if (String(options[i].label).toLowerCase().startsWith(ch)) { setActive(i); break; } }
    }
  };
  return (
    React.createElement('div', { className: 'cr-select' + (hasAll && value !== 'all' ? ' is-set' : '') + (open ? ' is-open' : ''), ref: ref,}
      , React.createElement('button', { type: "button", role: "combobox", ref: btnRef, className: "cr-select__btn", 'aria-haspopup': "listbox", 'aria-expanded': open, 'aria-controls': id,
        'aria-labelledby': id + '-label ' + id + '-value', 'aria-activedescendant': open ? id + '-' + active : undefined,
        onClick: () => (open ? setOpen(false) : show()), onKeyDown: key,}
        , React.createElement('span', { className: "cr-select__label", id: id + '-label',}, label)
        , React.createElement('span', { className: "cr-select__value", id: id + '-value',}, options[cur].label)
        , React.createElement(Icon, { name: "chevronDown", size: "m",} )
      )
      , open ? (
        React.createElement('ul', { className: 'cr-select__list' + (pos ? ' is-placed' : ''), role: "listbox", id: id, 'aria-label': label, ref: listRef, style: pos || undefined,}
          , options.map((o, i) => (
            React.createElement('li', { key: o.value, id: id + '-' + i, role: "option", 'aria-selected': i === cur,
              className: 'cr-select__opt' + (i === active ? ' is-active' : '') + (i === cur ? ' is-chosen' : '') + (hasAll && i === 0 ? ' is-all' : ''),
              onMouseEnter: () => setActive(i), onMouseDown: (e) => e.preventDefault(), onClick: () => pick(i),}
              , React.createElement('span', { className: "cr-select__check",}, i === cur ? React.createElement(Icon, { name: "check", size: "m",} ) : null)
              , React.createElement('span', { className: "cr-select__optlabel",}, o.label)
              , o.hint ? React.createElement('span', { className: "cr-select__hint",}, o.hint) : null
            )
          ))
        )
      ) : null
    )
  );
}

/**
 * A search box that narrows a list as one types (the projects or the people in their setup): the kit's own field, never the browser's
 * styled input.
 *
 * @remarks
 * Props: `label` (the field's name for readers and its placeholder), `value`, `onChange(value)`. A magnifier leads; a
 * clear button (✕) appears once something is typed; Esc clears it too (without closing the panel around it).
 *
 * States: empty, typed (with clear), focus.
 *
 * Used in: ToggleList: the projects' and the people's setup.
 */
function SearchField({ label, value, onChange }) {
  return (
    React.createElement('div', { className: "cr-search",}
      , React.createElement(Icon, { name: "search", size: "m",} )
      , React.createElement('input', { type: "search", className: "cr-search__input", value: value, placeholder: label, 'aria-label': label,
        onChange: (e) => onChange(e.target.value),
        onKeyDown: (e) => { if (e.key === 'Escape' && value) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onChange(''); } },} )
      , value ? React.createElement('button', { type: "button", className: "cr-search__clear", onClick: () => onChange(''), 'aria-label': "✕",}, React.createElement(Icon, { name: "close", size: "m",} )) : null
    )
  );
}

/**
 * An on/off switch with its label, for a filter that is either applied or not («Only problems»).
 *
 * @remarks
 * Props: `label`, `checked`, `onChange(checked)`.
 *
 * States: off, on, focus.
 *
 * Used in: The prototype's Tweaks; any future setting that is on or off. Filters are FilterChips.
 */
function Toggle({ label, checked, onChange }) {
  return (
    React.createElement('label', { className: 'cr-toggle' + (checked ? ' is-on' : ''),}
      , React.createElement('input', { type: "checkbox", role: "switch", checked: checked, onChange: (e) => onChange(e.target.checked),} )
      , React.createElement('span', { className: "cr-toggle__track", 'aria-hidden': "true",}, React.createElement('span', { className: "cr-toggle__thumb",} ))
      , React.createElement('span', { className: "cr-toggle__label",}, label)
    )
  );
}

/**
 * A whole number stepped down and up within bounds, with its unit written after it (a limit in days, a horizon in weeks).
 *
 * @remarks
 * Props: `label` (the setting's name for readers), `value`, `min`, `max`, `onChange(value)`, `format(value)` - the
 * value with its unit («3 рабочих дня»); `step` (1 by default). Arrow keys step it, Home and End jump to the bounds.
 * A button at a bound is disabled, so the value never leaves `min`-`max`.
 *
 * Used in: Settings: «Слишком долго заблокировано» (1–20 working days, default 3), «Горизонт проверки загрузки»
 * (1–26 weeks, default 6).
 */
function Stepper({ label, value, min, max, onChange, format, step }) {
  const L = useI18n();
  const st = step || 1;
  const set = (v) => onChange(Math.min(max, Math.max(min, v)));
  const key = (e) => {
    const map = { ArrowUp: value + st, ArrowRight: value + st, ArrowDown: value - st, ArrowLeft: value - st, Home: min, End: max };
    if (e.key in map) { e.preventDefault(); set(map[e.key]); }
  };
  return (
    React.createElement('div', { className: "cr-stepper", role: "spinbutton", tabIndex: 0, 'aria-label': label, 'aria-valuenow': value, 'aria-valuemin': min,
      'aria-valuemax': max, 'aria-valuetext': format ? format(value) : String(value), onKeyDown: key,}
      , React.createElement('button', { type: "button", className: "cr-stepper__btn", tabIndex: -1, 'aria-label': L.t('stepper.less'), disabled: value <= min, onClick: () => set(value - st),}, React.createElement(Icon, { name: "minus", size: "m",} ))
      , React.createElement('span', { className: "cr-stepper__value",}, format ? format(value) : value)
      , React.createElement('button', { type: "button", className: "cr-stepper__btn", tabIndex: -1, 'aria-label': L.t('stepper.more'), disabled: value >= max, onClick: () => set(value + st),}, React.createElement(Icon, { name: "plus", size: "m",} ))
    )
  );
}

/**
 * A filter that is either applied or not, as a chip in a bar of filters («Только проблемы», «Только оплаты»).
 *
 * @remarks
 * Props: `label`, `checked`, `onChange(checked)`, `icon` (optional, before the label). A toggle button
 * (`aria-pressed`): on, it is filled with the accent's soft colour and shows a tick, so the state never rests on
 * colour alone. Material 3 calls this a filter chip; Apple, a toggle button in a toolbar. A setting that takes
 * effect across the page (Settings) stays a Toggle or a Segmented.
 *
 * Used in: «Только проблемы», «Только оплаты» in the filter bar.
 */
function FilterChip({ label, checked, onChange, icon }) {
  return (
    React.createElement('button', { type: "button", className: 'cr-chip' + (checked ? ' is-on' : ''), 'aria-pressed': !!checked, onClick: () => onChange(!checked),}
      , checked ? React.createElement(Icon, { name: "check", size: "m",} ) : icon ? React.createElement(Icon, { name: icon, size: "m",} ) : null
      , React.createElement('span', null, label)
    )
  );
}

/**
 * Each Jira status's category: `todo`, `progress`, `blocked`, `done` or `canceled`.
 *
 * @remarks
 * StatusPill colours a status by it; In Review counts as in progress.
 */
const STATUS_CAT = { 'To Do': 'todo', 'In Progress': 'progress', 'In Review': 'progress', Blocked: 'blocked', Done: 'done', Canceled: 'canceled' };

/**
 * A Jira status as a pill, coloured by its category.
 *
 * @remarks
 * Props: `status` - the Jira status name, written in the page's language. To Do is neutral, In Progress and In Review blue, Blocked amber,
 * Done green, Canceled struck through. The name is always written: the colour only repeats it.
 *
 * Used in: ItemDialog: the item's title, its linked items and sub-tasks.
 */
function StatusPill({ status }) {
  const L = useI18n();
  const cat = STATUS_CAT[status] || 'todo';
  return React.createElement('span', { className: 'cr-status cr-status--' + cat,}, L.t('status.' + status));
}

/**
 * A short mark on a row: what changed since the compared day, or what kind of row it is.
 *
 * @remarks
 * Props: `tone` - `new`, `closed`, `moved` (a later date), `earlier`, `critical`, `good` (a status that is fine: a
 * procurement in force), `neutral`; `children` - the words.
 *
 * States: one per tone; a tag is never a button.
 *
 * Used in: Rows while comparing («новая», «закрыта»), the compare bar's counts, the changes table's shift, a
 * procurement's state («Действует», «Запланирована», «Закончилась»).
 */
function Tag({ tone, children }) {
  return React.createElement('span', { className: 'cr-tag cr-tag--' + (tone || 'neutral'),}, children);
}

/**
 * A number in a pill, beside the label it counts («Problems 21»).
 *
 * @remarks
 * Props: `value`, `tone` - `danger` when the count is of problems and above zero, `neutral` otherwise.
 *
 * Used in: «Проблемы 21» in the header and the problems window's title.
 */
function Counter({ value, tone }) {
  return React.createElement('span', { className: 'cr-counter cr-counter--' + (value ? tone || 'neutral' : 'neutral'),}, value);
}

/**
 * A person as their initials in a circle; the full name is the tooltip and the reader's label.
 *
 * @remarks
 * Props: `person` (`{name, short}`), `size` - `s` (20px, in rows) or `m` (28px, default).
 *
 * Used in: Row labels in the Project view (the assignee, where no name stands beside it).
 */
function Avatar({ person, size }) {
  const L = useI18n();
  if (!person) return React.createElement('span', { className: 'cr-avatar cr-avatar--' + (size || 'm') + ' is-none', 'data-tip': L.t('item.noAssignee'), 'aria-label': L.t('item.noAssignee'),}, "–");
  return React.createElement('span', { className: 'cr-avatar cr-avatar--' + (size || 'm'), 'data-tip': person.name, 'aria-label': person.name,}, person.short);
}

/**
 * A grey placeholder block shown where a value is still loading.
 *
 * @remarks
 * Props: `w` - a CSS length or a size token's name; `h` - a size token's name (skel-text by default). A skeleton has the size of what it stands for, so nothing jumps when it lands.
 *
 * States: a soft light passes over it (a shimmer); still under reduced motion.
 *
 * Used in: ChartSkeleton.
 */
function Skel({ w, h }) {
  const v = (x) => (/^[a-z]/.test(x) ? 'var(--' + x + ')' : x);
  return React.createElement('span', { className: "cr-skel", style: { width: w ? v(w) : '100%', height: v(h || 'skel-text') }, 'aria-hidden': "true",} );
}

/**
 * A choice of several from a list (the projects, people or statuses a filter keeps; the client payments a fee was paid
 * for): the Select's button, a list of checkboxes.
 *
 * @remarks
 * Props: `label` (the control's name, shown in the button as Select shows it; a Settings row hides it, the row names
 * it), `options` (`[{value, label, hint}]`), `values` (the chosen ones), `onChange(values)`, `allLabel` (a filter:
 * nothing chosen means all, said as a value - «Все проекты»), or `placeholder` (a choice still to make, in the faint ink of
 * an empty field), `readOnly`. The button says the one choice, or «Выбрано: 2»; the list (Material's menu with checkboxes; WAI-ARIA listbox,
 * `aria-multiselectable`) stays open while choosing: a click or Space toggles the active option, ↑ ↓ Home End move,
 * Esc, Tab or a click outside close it. It lies over the window (usePlaced), never inside its scroll.
 *
 * Used in: FilterBar (projects, people, statuses), CostDialog («Из каких оплат» of a fee).
 */
function MultiSelect({ label, options, values, onChange, allLabel, placeholder, readOnly }) {
  const L = useI18n();
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const ref = React.useRef(null);
  const btnRef = React.useRef(null);
  const listRef = React.useRef(null);
  const pos = usePlaced(open, btnRef, listRef, { match: true, fit: true });
  const id = (React.useId ? React.useId() : React.useMemo(() => 'cr-ms-' + Math.random().toString(36).slice(2, 8), [])).replace(/:/g, '');
  const chosen = values || [];
  const toggle = (i) => { const v = options[i].value; onChange(chosen.indexOf(v) >= 0 ? chosen.filter((x) => x !== v) : chosen.concat([v])); };
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target) && !(listRef.current && listRef.current.contains(e.target))) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const key = (e) => {
    const n = options.length;
    if (!open) { if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key) && !readOnly) { e.preventDefault(); setOpen(true); } return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(n - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(n - 1); }
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (n) toggle(active); }
  };
  const one = chosen.length === 1 ? options.find((o) => o.value === chosen[0]) : null;
  const text = !chosen.length ? allLabel || placeholder || '—' : one ? one.label : L.t('form.chosenN', { n: chosen.length });
  return (
    React.createElement('div', { className: 'cr-select cr-select--multi' + (chosen.length ? ' is-set' : '') + (open ? ' is-open' : ''), ref: ref,}
      , React.createElement('button', { type: "button", role: "combobox", ref: btnRef, className: "cr-select__btn", 'aria-haspopup': "listbox", 'aria-expanded': open, 'aria-controls': id,
        'aria-labelledby': id + '-label ' + id + '-value', 'aria-activedescendant': open ? id + '-' + active : undefined, disabled: readOnly,
        onClick: () => setOpen((o) => !o), onKeyDown: key,}
        , React.createElement('span', { className: "cr-select__label", id: id + '-label',}, label)
        , React.createElement('span', { className: 'cr-select__value' + (chosen.length || allLabel ? '' : ' is-placeholder'), id: id + '-value',}, text)
        , React.createElement(Icon, { name: "chevronDown", size: "m",} )
      )
      , open ? (
        React.createElement('ul', { className: 'cr-select__list' + (pos ? ' is-placed' : ''), role: "listbox", 'aria-multiselectable': "true", id: id, 'aria-label': label, ref: listRef, style: pos || undefined,}
          , options.map((o, i) => {
            const on = chosen.indexOf(o.value) >= 0;
            return (
              React.createElement('li', { key: o.value, id: id + '-' + i, role: "option", 'aria-selected': on,
                className: 'cr-select__opt' + (i === active ? ' is-active' : '') + (on ? ' is-chosen' : ''),
                onMouseEnter: () => setActive(i), onMouseDown: (e) => e.preventDefault(), onClick: () => toggle(i),}
                , React.createElement('span', { className: 'cr-select__box' + (on ? ' is-on' : ''), 'aria-hidden': "true",}, on ? React.createElement(Icon, { name: "check", size: "s",} ) : null)
                , React.createElement('span', { className: "cr-select__optlabel",}, o.label)
                , o.hint ? React.createElement('span', { className: "cr-select__hint",}, o.hint) : null
              ));
          })
        )
      ) : null
    )
  );
}

Object.assign(NS, { tokenPx, tokenMs, tokenRaw, usePlaced, Button, IconButton, Segmented, Select, MultiSelect, Toggle, SearchField, FilterChip, Stepper, StatusPill, Tag, Counter, Avatar, Skel, STATUS_CAT, InfoTip, TipLayer });

// src/components/kitFields.jsx
/**
 * The kit's form fields: the row a field sits in, text, number and money inputs, and the kit's own date picker.
 *
 * @remarks
 * The page writes into our own database (never Jira): money that came for a payment, and procurements. These are the
 * only inputs it draws, and every form is a window of Pref rows, so every form reads the same:
 *
 * | Job | Control | Where |
 * | --- | --- | --- |
 * | A field with its name, hint and error | `Pref` (`field`) around one input, in a `PrefGroup` card | Settings, PaymentDialog, CostDialog |
 * | A line or a few lines of text | `TextInput` (`multiline` for the comment) | the comment |
 * | A number with its unit after it | `NumberInput` (`decimals`, `suffix`) | amount «10 000 €», rate «1,0749 $ за 1 EUR» |
 * | A day | `DateField`: the kit's own calendar, never the browser's | «Когда оплачено» |
 *
 * Rules (NN/g form guidelines, the system-settings pattern): the name sits on the left of its field and stays, every
 * field in one column so they line up; a hint under the name says what to enter; an error under the field says what
 * to fix and is announced to readers (`aria-describedby`,
 * `aria-invalid`); a field is checked when the person leaves it or presses «Сохранить», never at each keystroke. A
 * required field says so in its label only when the form has optional ones too. Numbers are typed the way the page's
 * language writes them («10 000,50» in Russian) and shown back formatted when the field is left.
 *
 * While a form saves, its fields are read-only (not disabled: they stay readable and focusable).
 * @invariant no input is left to the browser's look: no native date picker, no number spinner.
 * @module
 */

let fieldSeq = 0;
/** A stable id for a field (React's useId where it exists). */
function useFieldId(prefix) {
  const r = React.useRef(null);
  const id = React.useId ? React.useId() : null;
  if (!r.current) r.current = (id ? id.replace(/:/g, '') : 'f' + (++fieldSeq)) + '-' + prefix;
  return r.current;
}


/**
 * One row of a grouped card (the system-settings pattern): its name and a hint on the left, its control on the right.
 *
 * @remarks
 * Props: `name`, `hint` (a line under the name), `optional` (writes «необязательно» after it), `error` (under the
 * control, in red, with `aria-invalid` on it), `field` (the control is a form field: it takes a fixed column, so every
 * field of a window lines up under the one above, and fills it), `children` - the control, or a function that draws it
 * with `{id, describedBy, invalid}`, so the name is its label for readers.
 *
 * States: rest, with error.
 *
 * Used in: SettingsDialog (every setting), CostDialog and PaymentDialog (every field and every read-only row).
 */
function Pref({ name, hint, optional, error, field, children }) {
  const L = useI18n();
  const id = useFieldId('pf');
  const draws = typeof children === 'function';
  const a11y = { id, describedBy: error ? id + '-err' : hint ? id + '-hint' : undefined, invalid: !!error };
  const Name = draws ? 'label' : 'span';
  return (
    React.createElement('div', { className: 'cr-pref' + (field ? ' is-field' : '') + (error ? ' is-invalid' : ''),}
      , React.createElement('div', { className: "cr-pref__text",}
        , React.createElement(Name, { className: "cr-pref__name", htmlFor: draws ? id : undefined,}, name, optional ? React.createElement('span', { className: "cr-pref__opt",}, " · "  , L.t('form.optional')) : null)
        , hint ? React.createElement('span', { className: "cr-pref__hint", id: id + '-hint',}, hint) : null
      )
      , React.createElement('div', { className: "cr-pref__ctl",}
        , draws ? children(a11y) : children
        , error ? React.createElement('p', { className: "cr-pref__err", id: id + '-err', role: "alert",}, React.createElement(Icon, { name: "alert", size: "s",} ), error) : null
      )
    )
  );
}

// @nocard - shown in Pref's card, as the card its rows sit in
/**
 * A card of Pref rows with an optional heading above it.
 *
 * @remarks
 * Props: `title` (the group's name, a small heading over the card), `empty` (a line said in place of the card when
 * the group has nothing: «Счёт ещё не выставлен.»), `children` (Pref rows).
 *
 * Used in: SettingsDialog, CostDialog, PaymentDialog.
 */
function PrefGroup({ title, empty, children }) {
  return (
    React.createElement('section', { className: "cr-prefgroup",}
      , title ? React.createElement('h3', { className: "cr-prefgroup__title",}, title) : null
      , empty ? React.createElement('p', { className: "cr-prefs__lead cr-prefgroup__empty" ,}, empty) : React.createElement('div', { className: "cr-prefs",}, children)
    )
  );
}

// @nocard - shown in Pref's card, as a row of a window that only reads
/**
 * A row that only reads: the name on the left, the value in the field column, so it lines up with the fields.
 *
 * @remarks
 * Props: `name`, `hint` (a line under the name: who, how it is worked out), `children` (the value).
 *
 * Used in: ItemDialog, PaymentDialog, UnplacedDialog, CostDialog (a value worked out).
 */
function ReadRow({ name, hint, children }) {
  return React.createElement(Pref, { name: name, hint: hint, field: true,}, React.createElement('div', { className: "cr-pref__value",}, children));
}

/**
 * A text input, one line or several.
 *
 * @remarks
 * Props: `id`, `describedBy`, `invalid` (from `Pref`), `value`, `onChange(text)`, `onBlur`, `placeholder`,
 * `multiline` (a few lines that grow, for the comment), `readOnly` (while saving), `autoFocus`, `maxLength`.
 *
 * States: rest, focus, invalid, read-only.
 */
function TextInput({ id, describedBy, invalid, value, onChange, onBlur, placeholder, multiline, readOnly, autoFocus, maxLength }) {
  const p = { id, className: 'cr-input' + (multiline ? ' cr-input--multi' : ''), value: value || '', placeholder, readOnly,
    autoFocus, maxLength, 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined,
    onChange: (e) => onChange(e.target.value), onBlur };
  return multiline ? React.createElement('textarea', { rows: 3, ...p,} ) : React.createElement('input', { type: "text", autoComplete: "off", ...p,} );
}

/** «10 000,50» / «10,000.50» → 10000.5; spaces and NBSP ignored; '' → null; anything else that is not a number → NaN. */
function parseNumber(text, lang) {
  const s = String(text == null ? '' : text).replace(/[\s  ]/g, '');
  if (!s) return null;
  let t = s;
  // Russian groups thousands with spaces, so a dot or a comma is the decimal mark («1,0863» = «1.0863»)
  if (lang === 'ru') t = t.replace(',', '.');
  else t = t.replace(/,/g, '');
  return /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
}

/**
 * A number typed the way the page's language writes it, with its unit after it.
 *
 * @remarks
 * Props: `id`, `describedBy`, `invalid`, `value` (a number or `null`), `onChange(number | null | NaN)` (NaN: what is
 * typed is not a number; the form says so), `decimals` (shown when the field is left: 2 for money, 4 for a rate, 0 for
 * days), `suffix` («€», «$ за 1 €», «дней»), `readOnly`, `autoFocus`, `placeholder` (what an empty field stands for:
 * the default it falls back to, in the muted ink).
 * Typed «10000» reads back «10 000» once the field is left; while typing nothing is reformatted under the cursor.
 *
 * States: rest, focus, invalid, read-only.
 */
function NumberInput({ id, describedBy, invalid, value, onChange, decimals, suffix, readOnly, autoFocus, placeholder }) {
  const L = useI18n();
  const fmt = (v) => (v == null || Number.isNaN(v) ? '' : new Intl.NumberFormat(L.lang === 'ru' ? 'ru-RU' : 'en-US',
    { minimumFractionDigits: 0, maximumFractionDigits: decimals == null ? 2 : decimals }).format(v));
  const [text, setText] = React.useState(() => fmt(value));
  const focused = React.useRef(false);
  // a value set from outside (a rate fetched for a new day) shows at once, unless the person is typing
  React.useEffect(() => { if (!focused.current) setText(fmt(value)); }, [value, L.lang]);
  return (
    React.createElement('div', { className: 'cr-input cr-input--num' + (readOnly ? ' is-readonly' : ''),}
      , React.createElement('input', { id: id, type: "text", inputMode: "decimal", autoComplete: "off", value: text, readOnly: readOnly, autoFocus: autoFocus, placeholder: placeholder,
        'aria-describedby': describedBy, 'aria-invalid': invalid || undefined,
        onFocus: () => { focused.current = true; },
        onChange: (e) => { setText(e.target.value); onChange(parseNumber(e.target.value, L.lang)); },
        onBlur: () => { focused.current = false; const v = parseNumber(text, L.lang); if (v != null && !Number.isNaN(v)) setText(fmt(v)); },} )
      , suffix ? React.createElement('span', { className: "cr-input__suffix", 'aria-hidden': "true",}, suffix) : null
    )
  );
}

/**
 * The kit's date picker: a button that shows the day, and a month calendar under it.
 *
 * @remarks
 * Props: `id`, `describedBy`, `invalid` (from `Pref`), `value` (ISO or `null`), `onChange(iso)`, `min`, `max` (ISO;
 * days outside are shown but cannot be picked), `today` (ISO: the plan's today, ringed), `readOnly`, `placeholder`.
 *
 * The calendar (WAI-ARIA APG «Date Picker Dialog»): a popover with the month, ‹ › to step months, the days in a grid
 * starting on Monday, weekends shaded as on the chart, today ringed, the chosen day filled, «Сегодня» under it. Keys:
 * arrows move a day or a week, PageUp/PageDown a month, Home/End the week's ends, Enter or Space picks, Esc closes
 * (and only the calendar, not the panel around it). Focus goes to the chosen day (or today) when it opens and back to
 * the button when it closes; a click outside closes it.
 *
 * States: empty, set, open, invalid, read-only; a day out of bounds.
 *
 * Used in: «Когда оплачено» (max = today).
 * @invariant the browser's own date picker is never drawn: it reads differently in every browser and language.
 */
function DateField({ id, describedBy, invalid, value, onChange, min, max, today, readOnly, placeholder }) {
  const L = useI18n();
  const D = NS.GanttDates;
  const [open, setOpen] = React.useState(false);
  const T = D.dayNum(today) || Math.floor(Date.now() / 86400000);
  const lo = min ? D.dayNum(min) : -Infinity, hi = max ? D.dayNum(max) : Infinity;
  const clamp = (n) => Math.min(hi, Math.max(lo, n));
  const [active, setActive] = React.useState(() => clamp(D.dayNum(value) || T));
  const ref = React.useRef(null);
  const btnRef = React.useRef(null);
  const gridRef = React.useRef(null);
  const calRef = React.useRef(null);
  // the calendar lies over everything (fixed), never inside the box the field sits in
  const pos = usePlaced(open, btnRef, calRef, {});
  const first = (n) => { const d = new Date(n * 86400000); return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 86400000); };
  const addMonths = (n, k) => {
    const d = new Date(n * 86400000);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + k;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Math.round(Date.UTC(y, m, Math.min(d.getUTCDate(), last)) / 86400000);
  };
  const show = () => { if (readOnly) return; setActive(clamp(D.dayNum(value) || T)); setOpen(true); };
  const close = (refocus) => { setOpen(false); if (refocus && btnRef.current) btnRef.current.focus(); };
  const pick = (n) => { if (n < lo || n > hi) return; onChange(D.isoOf(n)); close(true); };
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  // the active day holds the focus (a roving tab stop)
  React.useEffect(() => {
    if (!open || !gridRef.current) return;
    const b = gridRef.current.querySelector('[data-day="' + active + '"]');
    if (b) b.focus({ preventScroll: true });
  }, [open, active]);
  const key = (e) => {
    const map = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let n = null;
    if (e.key in map) n = active + map[e.key];
    else if (e.key === 'PageUp') n = addMonths(active, -1);
    else if (e.key === 'PageDown') n = addMonths(active, 1);
    else if (e.key === 'Home') n = active - D.weekday(active);
    else if (e.key === 'End') n = active + 6 - D.weekday(active);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); return; }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close(true); return; }
    else if (e.key === 'Tab') return;
    if (n != null) { e.preventDefault(); setActive(clamp(n)); }
  };
  // the month on show, Monday-first weeks covering it
  const m0 = first(active), m1 = first(addMonths(m0, 1)) - 1;
  const start = m0 - D.weekday(m0), end = m1 + 6 - D.weekday(m1);
  const weeks = [];
  for (let w = start; w <= end; w += 7) weeks.push([0, 1, 2, 3, 4, 5, 6].map((k) => w + k));
  return (
    React.createElement('div', { className: 'cr-datefield' + (open ? ' is-open' : '') + (invalid ? ' is-invalid' : ''), ref: ref,}
      , React.createElement('button', { type: "button", id: id, ref: btnRef, className: 'cr-input cr-datefield__btn' + (readOnly ? ' is-readonly' : ''),
        'aria-haspopup': "dialog", 'aria-expanded': open, 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined,
        onClick: () => (open ? close() : show()),
        onKeyDown: (e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); show(); } },}
        , React.createElement('span', { className: value ? '' : 'cr-datefield__ph',}, value ? L.fmtDate(value, { year: true }) : (placeholder || L.t('form.pickDate')))
        , React.createElement(Icon, { name: "calendar", size: "m",} )
      )
      , open ? (
        React.createElement('div', { className: 'cr-cal' + (pos ? ' is-placed' : ''), ref: calRef, style: pos || undefined, role: "dialog", 'aria-modal': "false", 'aria-label': L.fmtMonthText(m0), onKeyDown: key,}
          , React.createElement('div', { className: "cr-cal__head",}
            , React.createElement(IconButton, { icon: "chevronLeft", label: L.t('form.prevMonth'), onClick: () => setActive(clamp(addMonths(active, -1))),} )
            , React.createElement('span', { className: "cr-cal__title", 'aria-live': "polite",}, L.fmtMonthText(m0))
            , React.createElement(IconButton, { icon: "chevronRight", label: L.t('form.nextMonth'), onClick: () => setActive(clamp(addMonths(active, 1))),} )
          )
          , React.createElement('table', { className: "cr-cal__grid", role: "grid", ref: gridRef,}
            , React.createElement('thead', null, React.createElement('tr', null, weeks[0].map((n) => React.createElement('th', { key: n, scope: "col", abbr: L.cal.wd[D.weekday(n)],}, L.dayLetter(n)))))
            , React.createElement('tbody', null, weeks.map((w) => (
              React.createElement('tr', { key: w[0],}, w.map((n) => {
                const out = n < lo || n > hi;
                const cls = 'cr-cal__day' + (n < m0 || n > m1 ? ' is-other' : '') + (D.isWeekend(n) ? ' is-weekend' : '') + (n === T ? ' is-today' : '')
                  + (value && n === D.dayNum(value) ? ' is-chosen' : '') + (n === active ? ' is-active' : '');
                return (
                  React.createElement('td', { key: n, role: "gridcell", 'aria-selected': !!value && n === D.dayNum(value),}
                    , React.createElement('button', { type: "button", className: cls, 'data-day': n, tabIndex: n === active ? 0 : -1, disabled: out,
                      'aria-label': L.fmtDate(D.isoOf(n), { year: true }) + (n === T ? ' · ' + L.t('form.today') : ''),
                      onClick: () => pick(n),}, new Date(n * 86400000).getUTCDate())
                  )
                );
              })))))
          )
          , T >= lo && T <= hi ? React.createElement('div', { className: "cr-cal__foot",}, React.createElement(Button, { kind: "ghost", onClick: () => pick(T),}, L.t('form.today'))) : null
        )
      ) : null
    )
  );
}

Object.assign(NS, { Pref, PrefGroup, ReadRow, TextInput, NumberInput, DateField, parseNumber });

// src/components/kitStates.jsx
/**
 * The screen states every view shares: loading, empty, no match, error, and the one strip for kept content.
 *
 * @remarks
 * | State | When | What the page shows |
 * | --- | --- | --- |
 * | Loading | first read of the mirror, and after «Попробовать снова» | `ChartSkeleton`: the scale and rows as blocks of their real size |
 * | Empty | the mirror holds no items | `StateView kind="empty"`: «В Jira CR пока ничего нет» and where items come from; no button |
 * | No match | the filters leave no row | `StateView kind="noMatch"` with «Сбросить фильтры» (a filter result keeps its way out) |
 * | Error | the mirror could not be read | `StateView kind="error"` with «Попробовать снова» and what to do (run the pull script) |
 * | Populated | the plan is drawn | the view |
 *
 * Kept content is populated: when Refresh fails the chart keeps what it read last and ONE strip under the bars
 * (`StatusStrip`) says so, naming both times («Jira на 14:30 · Оплаты на 14:32»). It has no button: «Обновить» in
 * the header is the retry, and the strip clears on the next good read. Offline reads the same way with its own words.
 * A Refresh never blanks the page: the button spins and the chart stays; only the first load and a retry after an
 * error show the skeleton. Nothing is ever written over the timeline in place of a mark: an item without its own dates
 * stands dashed on its parent's or milestone's; a milestone without a due date draws no diamond (its label notes
 * «без срока», Problems names it); no estimate, no fill.
 *
 * @invariant A view never draws a state of its own, and no state offers an edit: a change is made in Jira
 * («Открыть в Jira») and shows after «Обновить».
 * @module
 */

/**
 * The body of a view that has nothing to draw: empty, error or offline, in one shape.
 *
 * @remarks
 * Props:
 * - `kind` - `empty`, `noMatch` (filters left nothing), `error` (the mirror could not be read), `offline`
 * - `title`, `body` - the words; each kind has its own default
 * - `actionLabel`, `onAction` - only for `noMatch` (Clear filters), `error` and `offline` (Retry)
 *
 * Used in: Every view (the kitStates module).
 *
 * @invariant an empty state carries no button: it says what will appear and where it comes from.
 */
function StateView({ kind, title, body, actionLabel, onAction }) {
  const L = useI18n();
  const icon = { empty: 'layers', noMatch: 'filter', error: 'alert', offline: 'offline' }[kind];
  const D = { icon, title: L.t('state.' + kind + 'Title'), body: L.t('state.' + kind + 'Body') };
  const act = kind === 'empty' ? null : actionLabel;
  return (
    React.createElement('div', { className: 'cr-state cr-state--' + kind, role: kind === 'error' ? 'alert' : undefined,}
      , React.createElement('span', { className: "cr-state__icon",}, React.createElement(Icon, { name: D.icon, size: "xxl",} ))
      , React.createElement('h2', { className: "cr-state__title",}, title || D.title)
      , React.createElement('p', { className: "cr-state__body",}, body || D.body)
      , act ? React.createElement(Button, { kind: "secondary", icon: kind === 'noMatch' ? null : 'refresh', onClick: onAction,}, act) : null
    )
  );
}

/**
 * The one line under the header that says the chart shows older data than it tried to read.
 *
 * @remarks
 * Props: `kind` - `refreshFailed` or `offline`; `asOf` - the time of the Jira data still shown («14:30»); `payAsOf` - the payments database's, when there is one.
 * It carries no button: «Обновить» in the header is the retry. Nothing is shown when `kind` is empty.
 *
 * Used in: Under the filter bar, after a failed Обновить.
 */
function StatusStrip({ kind, asOf, payAsOf }) {
  const L = useI18n();
  if (!kind) return null;
  // the data shown is named as the header names it: Jira, and the payments when the page has them
  const what = L.t('header.asOf', { time: asOf }) + (payAsOf ? ' · ' + L.t('header.payAsOf', { time: payAsOf }) : '');
  const text = L.t('strip.' + kind, { time: asOf, what });
  return React.createElement('div', { className: 'cr-strip cr-strip--' + kind, role: "status",}, React.createElement(Icon, { name: kind === 'offline' ? 'offline' : 'alert', size: "m",} ), text);
}

/**
 * A short note at the foot of the page that something just went through: a payment saved, the data refreshed.
 *
 * @remarks
 * Props: `toast` - `{id, text}` or `null` (a new `id` shows a new note); `onDone()` - it has gone (time ran out, or ✕).
 * It stays 5 s, longer while the pointer is over it or it has focus; ✕ closes it at once. One at a time: a newer
 * note replaces the one shown. It says only what succeeded - a failure stays where it happened (the form keeps its
 * message; a failed Обновить is the StatusStrip), so nothing important is ever only in a note that leaves.
 * A live region (`role="status"`) is always on the page, so a reader hears each note once.
 *
 * Look: the inverse of the page (ink ground, surface text), a check, the text, ✕; it rises from the foot and fades
 * (still under reduced motion), above the legend, over panels and the Settings window.
 *
 * States: hidden, shown.
 *
 * Used in: GanttApp: after a receipt is saved, changed or deleted («Сохранено: …»), and after Обновить brings new data.
 */
function Toast({ toast, onDone }) {
  const L = useI18n();
  const [held, setHeld] = React.useState(false);
  React.useEffect(() => {
    if (!toast || held) return undefined;
    const t = setTimeout(onDone, 5000);
    return () => clearTimeout(t);
  }, [toast && toast.id, held]);
  return (
    React.createElement('div', { className: "cr-toasts", role: "status", 'aria-live': "polite",}
      , toast ? (
        React.createElement('div', { key: toast.id, className: "cr-toast", onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false),
          onFocus: () => setHeld(true), onBlur: () => setHeld(false),}
          , React.createElement(Icon, { name: "check", size: "l",} )
          , React.createElement('span', { className: "cr-toast__text",}, toast.text)
          , React.createElement('button', { type: "button", className: "cr-toast__close", 'aria-label': L.t('toast.close'), onClick: onDone,}, React.createElement(Icon, { name: "close", size: "m",} ))
        )) : null
    )
  );
}

Object.assign(NS, { StateView, StatusStrip, Toast });

/**
 * The chart while the mirror is being read: the scale and rows as grey blocks of their real size.
 *
 * @remarks
 * Props: `rows` - how many rows to draw (12 by default). Shown on the first load and after Retry; a Refresh keeps the
 * chart on screen and only spins the button.
 *
 * States: loading only.
 *
 * Used in: First load and after «Попробовать снова». A Refresh keeps the chart and only spins its button.
 */
function ChartSkeleton({ rows }) {
  const L = useI18n();
  const n = rows || 12;
  const out = [];
  for (let i = 0; i < n; i++) {
    const left = 8 + ((i * 37) % 50);
    out.push(
      React.createElement('div', { key: i, className: "cr-skelrow",}
        , React.createElement('div', { className: "cr-skelrow__label",}, React.createElement(Skel, { w: i % 3 ? '58%' : '74%', h: "skel-text",} ))
        , React.createElement('div', { className: "cr-skelrow__lane",}, React.createElement('span', { className: "cr-skelrow__bar", style: { left: left + '%', width: (12 + (i * 13) % 22) + '%' },}, React.createElement(Skel, { h: "bar-h",} )))
      )
    );
  }
  return React.createElement('div', { className: "cr-skelgrid", 'aria-busy': "true", 'aria-label': L.t('state.loading'),}, React.createElement('div', { className: "cr-skelgrid__head",}, React.createElement(Skel, { w: "skel-head-w", h: "skel-text",} )), out);
}

NS.ChartSkeleton = ChartSkeleton;

// src/components/kitFigures.jsx
/**
 * The kit's figures: a row of totals on top of a view, and a table of money by month.
 *
 * @remarks
 * One look for numbers wherever they are read: totals in the mono face with tabular figures, a term's meaning behind
 * its InfoTip, a loss in the danger ink, a zero as a dash. The views that count money (Payments, Закупки, Финансы)
 * draw their totals and their months with these two, never a table of their own.
 *
 * | Job | Molecule | Where |
 * | --- | --- | --- |
 * | The few totals a view answers with, on top | `SummaryBar` | Закупки (this month), Финансы (the period) |
 * | Money by calendar month: rows the view chooses, one column a month, this month marked | `MonthTable` | Payments, Финансы |
 * @module
 */

/**
 * The totals on top of a view: a row of figures, each with its name (and its InfoTip), and the view's own controls
 * on the right.
 *
 * @remarks
 * Props: `items` (`[{key, label, value, tip, tone, sub}]`: `value` already formatted; `tip` - what the term means, an
 * InfoTip; `tone` `loss` (the danger ink) or `gain`; `sub` - a small line under the figure: «28 % от поступлений»),
 * `label` (the row's name for readers), `children` (controls: a period switch, «Добавить закупку»).
 *
 * States: rest; a figure in loss.
 *
 * Used in: CostsView, FinanceView.
 */
function SummaryBar({ items, label, children }) {
  const L = useI18n();
  return (
    React.createElement('header', { className: "cr-summary",}
      , React.createElement('dl', { className: "cr-summary__figs", 'aria-label': label,}
        , items.map((it) => (
          React.createElement('div', { key: it.key,}
            , React.createElement('dt', null, it.label, it.tip ? React.createElement(InfoTip, { label: L.t('tip.what', { name: it.label }), text: it.tip,} ) : null)
            , React.createElement('dd', { className: 'cr-num' + (it.tone ? ' is-' + it.tone : ''),}, it.value)
            , it.sub ? React.createElement('dd', { className: "cr-summary__sub",}, it.sub) : null
          )))
      )
      , children ? React.createElement('div', { className: "cr-summary__acts",}, children) : null
    )
  );
}

/**
 * Money by calendar month in one table: the rows a view chooses, one column a month, the current month marked.
 *
 * @remarks
 * Props: `label` (the table's name, written in its corner), `months` (`[{from, to, …}]` - day numbers and whatever
 * the rows read), `rows` (`[{key, label, value(m), signed, approx(m), tone(m), muted, strong}]`: `label` a text or a
 * node (a button); `value` a number in `currency`; `signed` writes +/−; `approx` marks «≈»; `tone` gives a cell
 * `loss`, `gain` or `overdue`; `muted` a quiet row; `strong` a total row), `currency`, `today`, `hide(m)` (a month
 * left out: the Settings' «Месяцы без оплат»; the hidden ones are counted under the table), `note` (a line under it).
 *
 * The current month opens in view with the month before it beside the row names; earlier months are a scroll to the
 * left, the names stay. A zero is a dash. Figures in the mono face, tabular.
 *
 * States: rest, some months hidden, a cell in loss / gain / overdue, an approximate cell.
 *
 * Used in: PaymentsView («Деньги по месяцам»: overdue, expected, received, paid out, net, by contract, exchange difference),
 * FinanceView (in and out by month).
 */
function MonthTable({ label, months, rows, currency, today, hide, note }) {
  const L = useI18n();
  const T = NS.GanttDates.dayNum(today);
  const shown = hide ? months.filter((m) => !hide(m)) : months;
  const hidden = months.length - shown.length;
  const isNow = (m) => T >= m.from && T <= m.to;
  const fmt = (v, signed) => (v == null || Math.abs(v) < 0.5 ? '—' : (signed ? (v > 0 ? '+' : '−') : v < 0 ? '−' : '') + L.fmtMoney(Math.abs(v), currency));
  // the current month opens in view, with the month before it beside the row names
  const scroller = React.useRef(null);
  React.useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const now = el.querySelector('th.is-now');
    const head = el.querySelector('th.cr-mtable__name');
    if (now && head) el.scrollLeft = Math.max(0, now.offsetLeft - head.offsetWidth - (now.previousElementSibling && now.previousElementSibling !== head ? now.previousElementSibling.offsetWidth : 0));
  }, [months.length]);
  return (
    React.createElement('section', { className: "cr-mtable", 'aria-label': typeof label === 'string' ? label : undefined,}
      , React.createElement('div', { className: "cr-mtable__scroll", ref: scroller,}
        , React.createElement('table', null
          , React.createElement('thead', null, React.createElement('tr', null, React.createElement('th', { scope: "col", className: "cr-mtable__name",}, label)
            , shown.map((m) => React.createElement('th', { key: m.from, scope: "col", className: 'cr-num' + (isNow(m) ? ' is-now' : ''),}, L.fmtMonthText(m.from)))))
          , React.createElement('tbody', null
            , rows.map((r) => (
              React.createElement('tr', { key: r.key, className: (r.muted ? 'is-muted' : '') + (r.strong ? ' is-strong' : ''),}
                , React.createElement('th', { scope: "row", className: "cr-mtable__name",}, r.label)
                , shown.map((m) => {
                  const v = r.value(m), tone = r.tone ? r.tone(m) : null;
                  return React.createElement('td', { key: m.from, className: 'cr-num' + (isNow(m) ? ' is-now' : '') + (tone ? ' is-' + tone : ''),}
                    , r.approx && r.approx(m) && v != null && Math.abs(v) >= 0.5 ? '≈ ' : '', fmt(v, r.signed));
                })
              )))
          )
        )
      )
      , note || hidden ? React.createElement('p', { className: "cr-mtable__note",}, note, note && hidden ? ' · ' : '', hidden ? L.t('pay.hiddenMonths', { n: hidden }) : null) : null
    )
  );
}

Object.assign(NS, { SummaryBar, MonthTable });

// src/chart/trendChart.jsx
/**
 * The design system's charts: lines over time drawn with Apache ECharts 6 (Apache-2.0, `window.echarts`, a tree-shaken
 * build packed in `components/lib/`; the host provides the same build), wrapped so that a screen never touches the
 * library.
 *
 * @remarks
 * | Rule | How |
 * | --- | --- |
 * | One look | every colour, size and font is a token, read from the chart's own place on the page (`getComputedStyle`) when its option is built and again when the theme changes, so the dark theme needs nothing here; labels in IBM Plex Sans, figures in IBM Plex Mono |
 * | Dataviz | one y axis; 2 px lines (trend-line); a recessive grid of horizontal lines only; a legend under the chart and each line named at its end (the library's end labels, moved apart where they meet); never a number on every point |
 * | Tones | `plan` (dashed muted ink), `earned` (the progress blue), `actual` (ink), `forecast` (dotted muted ink). The assessment colours good / warning / danger are statuses and never a series |
 * | Gaps as shapes | a band (`bands`) fills the room between two values where the upper is above the lower - an overrun in the soft danger tone, a forecast's range in the soft neutral (chart-range) - and is named in the legend, so a gap reads as a shape, never by colour alone; a reference (`refs`: the budget) is a thin dashed line with its name and value; marks (`marks`: milestones) sit on the x axis as small diamonds, a late one in the danger tone, named in the tooltip of their week |
 * | Interaction | hovering shows a crosshair and the tooltip with every series' value at that point (`cr-ctip`), the extra rows the chart's owner adds (`tipRows`) and the marks of that week; a line under the pointer is emphasised and the others dim; the keyboard reaches the same tooltip - focus the chart, ← → move a point, Home / End to the first and last, Esc hides it - and a live region reads it; a today line; the chart fills its container's width and follows its resizes |
 * | Accessibility | the library's aria description on, the chart's `label` as its name, the keys said in its description |
 * | Motion | lines draw in once (dur-move); nothing moves under `prefers-reduced-motion` |
 * | Text first | a chart never says a figure that is not also written beside it (the card that holds it) |
 *
 * One wrapper owns the library: it starts the chart when it is drawn, gives it its option on every change, resizes it
 * with its box (ResizeObserver), rebuilds the option when the theme changes, and disposes of it when it goes. The
 * library may be replaced: only this file names it.
 *
 * @module
 */

/** The ink of each series kind, as tokens: plan and forecast muted, earned in the progress fill, actual in the text ink. */
const CHART_TONE = { plan: 'ink-muted', earned: 'bar-progress-fill', actual: 'ink', forecast: 'ink-muted' };
/** The dash of each series kind that is not solid: plan dashed, forecast dotted (tokens dash-plan, dash-forecast). */
const CHART_DASH = { plan: 'dash-plan', forecast: 'dash-forecast' };

/** A curve longer than this many points (half a year of weeks) gets the range slider; it opens a quarter either side of today. */
const CHART_ZOOM_FROM = 26, CHART_ZOOM_SPAN = 13 * 7;
/** Each band tone's fill, as tokens: an overrun in the soft danger tone (a status, named in the legend), a range neutral. */
const CHART_BAND = { bad: 'danger-soft', range: 'chart-range' };
/** A round value at or above m, halving evenly into the axis's two steps: 1, 1.5, 2, 3, 4, 5, 6 or 8 times a power of ten (1650 → 2000, 384 → 400). */
const chartCeil = (m) => {
  if (!(m > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(m)));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((v) => v >= m);
};
/** Text made safe for the tooltip's HTML. */
const chartText = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Lines over time with one y axis: the design system's line chart.
 *
 * @remarks
 * Props: `points` (`[{x, <series key>: number | null}]`, x a day number, in order), `series`
 * (`[{key, label, short, tone}]`: `short` names the line at its end, «PV»; `tone` `plan` | `earned` | `actual` |
 * `forecast`), `today` (a day number: the today line), `height` (px, the plot and its axes; the legend adds a line),
 * `format(value)` (the y axis and the tooltip, e.g. hours), `formatX(x)` (the x axis ticks), `ticksX` (the x
 * values that get a tick, e.g. the first of each month), `tipTitle(x)` (the tooltip's heading), `label` (the chart's
 * accessible name), `legend` (default true). A series may carry `end` (the words at its end instead of `short`, e.g.
 * «EAC 864 ч · +225 ч»).
 *
 * Also: `bands` (`[{lower, upper, tone, label}]` - point keys; filled where upper > lower; tone `bad` | `range`),
 * `refs` (`[{y, label}]` - horizontal references with their words, e.g. the budget), `marks` (`[{x, title, late}]` -
 * diamonds on the x axis, e.g. milestones), `tipRows(i)` (`[{label, value, word}]` added to the tooltip at point i).
 * More than CHART_ZOOM_FROM points get a slim range slider under the plot, opening on today.
 *
 * A value of `null` is no point: a line starts and stops where its values do (earned and actual stop at this week). Each line is named at its last point;
 * two names that would overlap are moved apart.
 *
 * States: with data; hovered or focused (the tooltip at a point); ECharts missing (nothing is drawn: the figures beside
 * it still say everything).
 *
 * Used in: EvmCard.
 */
function TrendChart({ points, series, today, height, format, formatX, ticksX, tipTitle, label, legend, bands, refs, marks, tipRows }) {
  const L = useI18n();
  const box = React.useRef(null);
  const chart = React.useRef(null);
  // a theme change rebuilds the option (the tokens it read have new values)
  const [themePass, setTheme] = React.useState(0);
  const [at, setAt] = React.useState(-1);
  const E = typeof window !== 'undefined' ? window.echarts : null;
  const ok = !!E && !!points && points.length > 1;
  const h = height || NS.tokenPx('trend-h');
  // the tooltip's words at a point: its heading, then each series with a value there
  const rowsAt = (i) => series.filter((s) => points[i] && points[i][s.key] != null);
  const extra = (i) => (tipRows && i >= 0 ? tipRows(i) || [] : []);
  const marksAt = (i) => (marks && points[i] ? marks.filter((m) => m.x >= points[i].x && m.x < (points[i + 1] ? points[i + 1].x : points[i].x + 7)) : []);
  const said = at >= 0 && points[at] ? [tipTitle(points[at].x)].concat(rowsAt(at).map((s) => s.label + ': ' + format(points[at][s.key])),
    extra(at).map((r) => r.label + ': ' + r.value + (r.word ? ' (' + r.word + ')' : '')), marksAt(at).map((m) => m.title)).join('; ') : '';

  const atRef = React.useRef(-1);
  atRef.current = at;
  // the library's life: start once the box has a size (a chart hidden by its card's width waits), follow the box's
  // size and the theme, end
  const [ready, setReady] = React.useState(0);
  React.useEffect(() => {
    if (!ok || !box.current) return undefined;
    const el = box.current;
    const start = () => {
      if (chart.current || !el.clientWidth || !el.clientHeight) return;
      chart.current = E.init(el, null, { renderer: 'svg' });
      setReady((r) => r + 1);
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (chart.current) chart.current.resize(); else start(); }) : null;
    if (ro) ro.observe(el);
    start();
    const host = el.closest('[data-theme]');
    const mo = host && typeof MutationObserver === 'function' ? new MutationObserver(() => setTheme((t) => t + 1)) : null;
    if (mo) mo.observe(host, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { if (ro) ro.disconnect(); if (mo) mo.disconnect(); if (chart.current) chart.current.dispose(); chart.current = null; };
  }, [ok]);

  // the option, from the tokens where the chart stands; given again when the data, the words or the theme change (not
  // when the keyboard moves the tooltip: that would redraw the lines)
  React.useEffect(() => {
    const c = chart.current, el = box.current;
    if (!c || !el) return;
    const cs = getComputedStyle(el);
    const t = (n) => cs.getPropertyValue('--' + n).trim();
    const px = (n) => parseFloat(t(n)) || 0;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = { color: t('ink-muted'), fontSize: px('fs-11'), fontFamily: t('font-sans') };
    const dash = (tone) => (CHART_DASH[tone] ? NS.tokenRaw(CHART_DASH[tone]).split(/\s+/).map(Number) : 'solid');
    c.setOption({
      animation: !reduce, animationDuration: NS.tokenMs('dur-move'),
      aria: { enabled: true, label: { description: label + '. ' + L.t('chart.keys') } },
      textStyle: { fontFamily: t('font-sans') },
      grid: { top: px('sp-6'), right: px('trend-end-w'), bottom: px('trend-axis-h') + (points.length > CHART_ZOOM_FROM ? px('sp-16') : 0), left: px('trend-axis-w') },
      xAxis: { type: 'value', min: 'dataMin', max: 'dataMax', splitLine: { show: false }, axisTick: { show: false },
        axisLine: { lineStyle: { color: t('line-strong'), width: px('bw') } },
        axisLabel: Object.assign({}, small, { margin: px('sp-6'), formatter: (v) => formatX(v), customValues: ticksX || undefined, hideOverlap: true }) },
      // the top of the axis: a round value above the data and the references (the budget is always in sight)
      yAxis: { type: 'value', splitNumber: 2, minInterval: 1, max: (v) => chartCeil(Math.max(v.max, ...(refs || []).map((r) => r.y))), axisLine: { show: false }, axisTick: { show: false },
        splitLine: { lineStyle: { color: t('line'), width: px('bw') } },
        axisLabel: Object.assign({}, small, { fontFamily: t('font-mono'), formatter: (v) => format(v) }) },
      tooltip: {
        trigger: 'axis', confine: true, className: 'cr-tchart__tip', backgroundColor: 'transparent', borderWidth: 0, padding: 0, extraCssText: 'box-shadow: none;',
        transitionDuration: reduce ? 0 : NS.tokenMs('dur-quick') / 1000,
        axisPointer: { type: 'line', lineStyle: { color: t('line-strong'), width: px('bw') } },
        formatter: (ps) => {
          const list = Array.isArray(ps) ? ps : [ps];
          const i = list.length ? points.findIndex((p) => p.x === list[0].value[0]) : -1;
          const rows = rowsAt(i);
          if (!rows.length) return '';
          const more = extra(i), ms = marksAt(i);
          return '<div class="cr-ctip"><div class="cr-ctip__title">' + chartText(tipTitle(points[i].x)) + '</div><dl class="cr-ctip__rows">'
            + rows.map((s) => '<div class="cr-ctip__row"><dt><i class="cr-ckey cr-ckey--' + s.tone + '"></i>' + chartText(s.label) + '</dt><dd>'
              + chartText(format(points[i][s.key])) + '</dd></div>').join('')
            + more.map((r) => '<div class="cr-ctip__row' + (r.tone ? ' is-' + r.tone : '') + '"><dt>' + chartText(r.label) + '</dt><dd>' + chartText(r.value)
              + (r.word ? ' <span class="cr-ctip__word">' + chartText(r.word) + '</span>' : '') + '</dd></div>').join('') + '</dl>'
            + (ms.length ? '<ul class="cr-ctip__marks">' + ms.map((m) => '<li' + (m.late ? ' class="is-late"' : '') + '><i class="cr-ckey cr-ckey--mark"></i>' + chartText(m.title) + '</li>').join('') + '</ul>' : '')
            + '</div>';
        },
      },
      dataZoom: points.length > CHART_ZOOM_FROM ? [{ type: 'slider', height: px('sp-12'), bottom: 0, brushSelect: false, showDetail: false, borderColor: t('line'),
        fillerColor: t('chart-range'), handleStyle: { color: t('surface'), borderColor: t('line-strong') }, dataBackground: { lineStyle: { color: t('line') }, areaStyle: { color: t('chart-range') } },
        startValue: today != null ? today - CHART_ZOOM_SPAN : undefined, endValue: today != null ? today + CHART_ZOOM_SPAN : undefined }] : [],
      series: [].concat(
        // the bands first, under the lines: an invisible lower line and the gap stacked on it, filled
        (bands || []).flatMap((b, n) => {
          const both = points.filter((p) => p[b.lower] != null && p[b.upper] != null);
          if (!both.length) return [];
          const quiet = { showSymbol: false, silent: true, lineStyle: { width: 0 }, emphasis: { disabled: true }, tooltip: { show: false }, stack: 'band' + n, z: 1 };
          return [Object.assign({ type: 'line', name: '_lo' + n, data: both.map((p) => [p.x, p[b.lower]]) }, quiet),
            Object.assign({ type: 'line', name: b.label, data: both.map((p) => [p.x, Math.max(0, p[b.upper] - p[b.lower])]),
              areaStyle: { color: t(CHART_BAND[b.tone]), opacity: 1 } }, quiet)];
        }),
        // the marks on the x axis: small diamonds, a late one in the danger tone
        marks && marks.length ? [{ type: 'custom', name: '_marks', silent: true, z: 4, tooltip: { show: false },
          data: marks.map((m) => [m.x, m.late ? 1 : 0]),
          renderItem: (params, api) => {
            const p = api.coord([api.value(0), 0]), r = px('ms-s') / 2;
            return { type: 'polygon', shape: { points: [[p[0], p[1] - r], [p[0] + r, p[1]], [p[0], p[1] + r], [p[0] - r, p[1]]] },
              style: { fill: api.value(1) ? t('danger') : t('ink'), stroke: t('surface'), lineWidth: px('bw') } };
          } }] : [],
        series.map((s, k) => ({
        // only the points with a value: a line starts and stops where its values do (the x axis is days, so nothing shifts)
        type: 'line', name: s.label, data: points.filter((p) => p[s.key] != null).map((p) => [p.x, p[s.key]]),
        showSymbol: false, symbolSize: px('trend-dot') * 2, z: 3, emphasis: { focus: 'series', blurScope: 'coordinateSystem' },
        lineStyle: { color: t(CHART_TONE[s.tone]), width: px(s.tone === 'forecast' ? 'trend-line-thin' : 'trend-line'), type: dash(s.tone) },
        itemStyle: { color: t(CHART_TONE[s.tone]), borderColor: t('surface'), borderWidth: px('bw-strong') },
        endLabel: { show: true, formatter: s.end || s.short, distance: px('sp-6'), color: t('ink-muted'), fontFamily: t('font-mono'), fontSize: px('fs-11'), fontWeight: 600,
          textBorderColor: t('surface'), textBorderWidth: px('halo-w') },
        labelLayout: { moveOverlap: 'shiftY' },
        // the first line carries the today line and the references (the budget): thin, with their words
        markLine: k === 0 && (today != null || (refs && refs.length)) ? { silent: true, symbol: 'none', animation: false,
          data: [].concat(today != null ? [{ xAxis: today, label: { show: false }, lineStyle: { color: t('accent'), width: px('trend-line-thin'), type: 'solid' } }] : [],
            (refs || []).map((r) => ({ yAxis: r.y, lineStyle: { color: t('ink-faint'), width: px('bw'), type: dash('plan') },
              label: { show: true, position: 'insideStartTop', formatter: r.label, color: t('ink-muted'), fontSize: px('fs-11'), fontFamily: t('font-sans'),
                textBorderColor: t('surface'), textBorderWidth: px('halo-w') } }))) } : undefined,
      }))),
    }, true);
    if (atRef.current >= 0) tipAt(atRef.current);
  }, [ready, themePass, points, series, today, ticksX, label, L, bands, refs, marks]);

  // the keyboard: ← → a point, Home / End the ends, Esc hides; the same tooltip as the pointer's
  // the tooltip at point i: through the first series with a value there, at that value's place in its own data
  function tipAt(i) {
    const c = chart.current;
    if (!c) return;
    if (i < 0) { c.dispatchAction({ type: 'hideTip' }); return; }
    const k = series.findIndex((s) => points[i][s.key] != null);
    if (k < 0) return;
    const own = points.slice(0, i).filter((p) => p[series[k].key] != null).length;
    c.dispatchAction({ type: 'showTip', seriesIndex: k, dataIndex: own });
  }
  const show = (i) => { setAt(i); tipAt(i); };
  const onKey = (e) => {
    const last = points.length - 1;
    const map = { ArrowRight: Math.min(last, at + 1), ArrowLeft: Math.max(0, at < 0 ? last : at - 1), Home: 0, End: last };
    if (e.key in map) { e.preventDefault(); show(map[e.key]); }
    else if (e.key === 'Escape' && at >= 0) { e.preventDefault(); e.stopPropagation(); show(-1); }
  };
  if (!ok) return null;
  return (
    React.createElement('figure', { className: "cr-tchart", 'aria-label': label,}
      , React.createElement('div', { className: "cr-tchart__plot", ref: box, style: { height: h }, tabIndex: 0, role: "img", 'aria-label': label + '. ' + L.t('chart.keys'),
        onKeyDown: onKey, onBlur: () => show(-1),} )
      , React.createElement('span', { className: "cr-vh", 'aria-live': "polite",}, said)
      , legend === false ? null : (
        React.createElement('figcaption', { className: "cr-tchart__legend",}, series.map((s) => (
          React.createElement('span', { key: s.key,}, React.createElement('i', { className: 'cr-ckey cr-ckey--' + s.tone,} ), s.label)))
          , (bands || []).map((b) => React.createElement('span', { key: b.label,}, React.createElement('i', { className: 'cr-ckey cr-ckey--band-' + b.tone,} ), b.label))
          , (refs || []).map((r) => React.createElement('span', { key: r.label,}, React.createElement('i', { className: "cr-ckey cr-ckey--ref" ,} ), r.name || r.label))
          , marks && marks.length ? React.createElement('span', null, React.createElement('i', { className: "cr-ckey cr-ckey--mark" ,} ), L.t('chart.marks')) : null))
    )
  );
}

Object.assign(NS, { TrendChart });

// src/chart/chartKit.jsx
/**
 * The Gantt chart's parts: the scale, the shaded days, the today line, a bar, a milestone, the arrows, a person's load
 * strip, the payment coin, and the grid that lays them out.
 *
 * @remarks
 * The time scale: the timeline always runs to the right edge of the page (a short range goes on with empty days); a
 * month or quarter name stays at the left while its cell scrolls under the label column, and a name that does not fit
 * the visible part of its cell is not drawn, so the scale never shows a cut word. The range covers every task and
 * every payment date. Zoom pixels per day are `ZOOM_PPD(zoom)`, from the zoom tokens.
 *
 * @invariant The chart only displays: nothing here can be dragged, resized or linked, and no part writes to Jira. A
 * click opens the item's window; a change is made in Jira and shows on the next load.
 * @module
 */

/**
 * Pixels per day at each zoom.
 *
 * @remarks
 * The tokens zoom-day, zoom-week, zoom-month, zoom-quarter; an unknown zoom is the week's.
 */
const ZOOM_PPD = (zoom) => NS.tokenPx('zoom-' + zoom) || NS.tokenPx('zoom-week');
/**
 * The chart's layout the viewer sets for every view: `{labelW, onLabelW(w), colW, onColW(key, w), summary}` - `summary`:
 * the views' summary is shown (Settings `summary`, «Сводка» in the top bar); the list's name
 * column's width in pixels (null: the design's own) and each figure column's (`{prio: 80}`; none: the column's own),
 * with their setters. GanttApp provides it from Settings (`labelW`, `colW`, the viewer's own); without a provider the
 * columns keep the design's widths and have no handles.
 */
const GanttLayoutContext = React.createContext(null);
/** Whether the view shows its summary under the top bar (GanttLayoutContext `summary`; shown without a provider). */
const useShowSummary = () => { const l = React.useContext(GanttLayoutContext); return !l || l.summary !== false; };
/** The icon of each assessment tone, so a status never reads by colour alone: fine, to watch, a problem. */
const TONE_ICON = { good: 'check', warn: 'trendDown', bad: 'alert' };
/**
 * The chart's sizes as the tokens set them (`--label-w`, `--row-h`, `--row-h-person` in tokens.css), read once.
 *
 * @remarks
 * Rows are placed in pixels (the arrows need their coordinates), so the numbers come from the tokens rather than
 * being typed twice; the fallbacks are the tokens' own values, for a page without tokens.css.
 */
const chartSizes = (function () {
  // read from the page's root (.cr-app), where wide screens set the larger label column; re-read when the window width changes
  let cached = null, at = -1;
  return function () {
    const w = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (cached && w === at) return cached;
    const root = (typeof document !== 'undefined' && (document.querySelector('.cr-app') || document.documentElement)) || null;
    const px = (name) => {
      try { const v = parseFloat(getComputedStyle(root).getPropertyValue(name)); return v > 0 ? v : 0; } catch (e) { return 0; }
    };
    const s = { labelW: px('--label-w'), rowH: px('--row-h'), rowHPerson: px('--row-h-person') };
    if (root && getComputedStyle(root).getPropertyValue('--label-w')) { cached = s; at = w; }
    return s;
  };
})();
/**
 * A label's width in the scale's type (fs-12, the sans family) at a weight, measured, so the scale draws a name only
 * where it fits.
 */
const textW = (function () {
  let ctx = null;
  return function (text, weight) {
    if (!ctx && typeof document !== 'undefined') ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return 0;
    ctx.font = weight + ' ' + NS.tokenRaw('fs-12') + ' ' + NS.tokenRaw('font-sans');
    return ctx.measureText(String(text)).width;
  };
})();

/**
 * The time scale above the chart: two tiers, named for the zoom.
 *
 * @remarks
 * Props: `from`, `to` (day numbers), `ppd` (pixels per day), `zoom` (`day`, `week`, `month`, `quarter`), `today` (ISO).
 * Words follow the page's language. Day: months over days with their weekday letter. Week: months over each week's
 * whole range («30 ноя – 6 дек», never only its Monday, which would read as a wrong today). Month: months over week
 * starts. Quarter: quarters over months. Today's column is marked in the lower tier, and a flag with today's date
 * («чт 3 дек») sits on the scale's bottom edge as the head of the today line on the week, month and quarter zooms;
 * on the day zoom the day's own header is the mark, and no flag covers it.
 *
 * Used in: The head of GanttGrid.
 */
function TimeScale({ from, to, ppd, zoom, today }) {
  const L = useI18n();
  const D = NS.GanttDates;
  const T = D.dayNum(today);
  const top = [], bottom = [];
  const x = (n) => (n - from) * ppd;
  // how far the chart is scrolled: a month name whose cell has slid under the label column or past the right edge hides instead of showing a stub
  const ref = React.useRef(null);
  const [view, setView] = React.useState({ sx: 0, w: Infinity });
  React.useEffect(() => {
    const grid = ref.current && ref.current.closest('.cr-grid');
    if (!grid) return undefined;
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setView({ sx: grid.scrollLeft, w: grid.clientWidth - (parseFloat(getComputedStyle(grid).getPropertyValue('--label-w')) || chartSizes().labelW) })); };
    on();
    grid.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { cancelAnimationFrame(raf); grid.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, []);
  // top tier: months (or quarters on the quarter zoom)
  let n = from;
  while (n <= to) {
    const d = new Date(n * 86400000);
    let end;
    if (zoom === 'quarter') {
      const q = Math.floor(d.getUTCMonth() / 3);
      end = Math.round(Date.UTC(d.getUTCFullYear(), q * 3 + 3, 1) / 86400000);
      top.push({ x: x(n), w: (Math.min(end, to + 1) - n) * ppd, text: L.fmtQuarter(q + 1, d.getUTCFullYear()) });
    } else {
      end = Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 86400000);
      top.push({ x: x(n), w: (Math.min(end, to + 1) - n) * ppd, text: L.fmtMonth(n) });
    }
    n = end;
  }
  if (zoom === 'day') {
    for (let k = from; k <= to; k++) bottom.push({ x: x(k), w: ppd, text: new Date(k * 86400000).getUTCDate(), sub: L.dayLetter(k), today: k === T, weekend: D.isWeekend(k) });
  } else if (zoom === 'quarter') {
    let m = from;
    while (m <= to) {
      const d = new Date(m * 86400000);
      const e = Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 86400000);
      bottom.push({ x: x(m), w: (Math.min(e, to + 1) - m) * ppd, text: L.fmtMonth(m, true), today: T >= m && T < e });
      m = e;
    }
  } else {
    for (let k = D.mondayOf(from); k <= to; k += 7) {
      bottom.push({ x: x(k), w: 7 * ppd, text: zoom === 'week' ? L.fmtWeek(k) : new Date(k * 86400000).getUTCDate(), today: T >= k && T < k + 7 });
    }
  }
  // a cell the range cuts at either edge keeps only its visible part; a label that does not fit its cell is not drawn
  const total = (to - from + 1) * ppd;
  const fit = (c, bold, sticky) => {
    const l = Math.max(0, c.x), r = Math.min(total, c.x + c.w);
    const need = sticky ? textW(c.text, 600) + NS.tokenPx('sp-12') : textW(c.text, bold ? 600 : 400) + (c.sub ? textW(c.sub, 400) + NS.tokenPx('sp-2') : 0) + NS.tokenPx('sp-4');
    const seen = sticky ? Math.min(r, view.sx + view.w) - Math.max(l, view.sx) : r - l;
    const ok = seen >= need;
    return Object.assign({}, c, { x: l, w: r - l, text: ok ? c.text : '', sub: ok ? c.sub : null });
  };
  const topF = top.map((c) => fit(c, true, true)).filter((c) => c.w > 0);
  const bottomF = bottom.map((c) => fit(c, c.today)).filter((c) => c.w > 0);
  return (
    React.createElement('div', { className: "cr-scale", ref: ref, style: { width: (to - from + 1) * ppd }, role: "columnheader", 'aria-label': L.t('grid.timeline'),}
      , React.createElement('div', { className: "cr-scale__tier cr-scale__tier--top" ,}
        , topF.map((c, i) => React.createElement('div', { key: i, className: "cr-scale__cell", style: { left: c.x, width: c.w },}, React.createElement('span', null, c.text)))
      )
      , React.createElement('div', { className: "cr-scale__tier cr-scale__tier--bottom" ,}
        , bottomF.map((c, i) => (
          React.createElement('div', { key: i, className: 'cr-scale__cell' + (c.today ? ' is-today' : '') + (c.weekend ? ' is-weekend' : ''), style: { left: c.x, width: c.w },}
            , React.createElement('span', null, c.text), c.sub ? React.createElement('small', null, c.sub) : null
          )
        ))
      )
      /* on the day zoom the day's own header is today's mark (accent, underlined): a flag would cover it */
      /* the flag hangs below the scale, over the first row: it shows only while it is wholly right of the label column
          and inside the view, so it never lies over a label */
      , zoom !== 'day' && T >= from && T <= to && x(T) + ppd / 2 - view.sx >= 44 && x(T) + ppd / 2 - view.sx <= view.w - 44
        ? React.createElement('span', { className: "cr-scale__today", style: { left: x(T) + ppd / 2 },}, L.fmtDate(today)) : null
    )
  );
}

/**
 * The shaded weekend columns behind every row, and the week lines on wider zooms.
 *
 * @remarks
 * Props: `from`, `to`, `ppd`, `height`. Weekends shade only while a day is at least 8px wide; narrower, a
 * shaded day would be a stripe pattern, so only the week lines are drawn.
 *
 * Used in: GanttGrid.
 */
function NonWorkingDays({ from, to, ppd, height }) {
  const D = NS.GanttDates;
  const cols = [];
  if (ppd >= 8) {
    for (let n = from; n <= to; n++) if (D.weekday(n) === 5) cols.push(React.createElement('div', { key: n, className: "cr-weekend", style: { left: (n - from) * ppd, width: 2 * ppd, height },} ));
  }
  if (ppd >= 3) {
    for (let n = D.mondayOf(from) + 7; n <= to; n += 7) cols.push(React.createElement('div', { key: 'w' + n, className: "cr-weekline", style: { left: (n - from) * ppd, height },} ));
  }
  return React.createElement('div', { className: "cr-nonwork", 'aria-hidden': "true",}, cols);
}

/**
 * The vertical line on today, over every row.
 *
 * @remarks
 * Props: `from`, `ppd`, `today` (ISO), `height`. It sits in the middle of today's column.
 *
 * States: one; drawn in the accent. Its head is the date flag the TimeScale draws on today («чт 3 дек»).
 *
 * Used in: GanttGrid.
 */
function TodayLine({ from, ppd, today, height }) {
  const x = (NS.GanttDates.dayNum(today) - from + 0.5) * ppd;
  return React.createElement('div', { className: "cr-today", style: { left: x, height }, 'aria-hidden': "true",} );
}

/**
 * One item's bar: start to due date, coloured by status, the done part filled, a past plan drawn under it.
 *
 * @remarks
 * Props:
 * - `start`, `due` (ISO), `from`, `ppd` - place and length; a bar spans whole days, both ends included
 * - `cat` (`todo`, `progress`, `done`), `status` - the colour; Blocked is its own colour
 * - `progress` - 0…1, hours spent over the estimate; `null` draws no fill
 * - `summary` - an epic's thin bracket bar instead of a full bar
 * - `critical` - on the critical path: the bar takes the critical outline
 * - `baseline` - `{start, due}` from the compared day, drawn as a faint line under the bar; `shift` - days the due date moved
 * - `selected`, `flash`, `closed` (drawn faint), `onOpen`, `label` (the reader's name for the bar)
 * - `inherited` - the words saying where the dates come from when the item has none of its own («даты задачи-родителя»,
 *   «даты вехи»): the bar is drawn with a dashed edge and a lighter fill, and the words join its tooltip. A sub-task
 *   without dates is normal in Jira CR, not a gap: it stands on its parent's (or milestone's) dates
 *
 * States: To Do, In progress, Blocked, Done; critical outline; selected; flashed after a problem line pointed at
 * it; closed (faint). Clicking opens the item panel; nothing drags or resizes.
 *
 * Used in: Project and People views.
 */
function GanttBar({ start, due, from, ppd, cat, status, progress, summary, critical, baseline, shift, selected, flash, closed, inherited, onOpen, label }) {
  const L = useI18n();
  const D = NS.GanttDates;
  const out = [];
  if (baseline && baseline.start && baseline.due) {
    const bl = (D.dayNum(baseline.start) - from) * ppd;
    const bw = (D.dayNum(baseline.due) - D.dayNum(baseline.start) + 1) * ppd;
    out.push(React.createElement('div', { key: "b", className: "cr-baseline", style: { left: bl, width: Math.max(bw, NS.tokenPx('baseline-h')) }, 'aria-hidden': "true",} ));
  }
  if (start && due) {
    const l = (D.dayNum(start) - from) * ppd;
    const w = Math.max((D.dayNum(due) - D.dayNum(start) + 1) * ppd, NS.tokenPx('sp-4'));
    const tone = status === 'Blocked' ? 'blocked' : cat;
    const cls = 'cr-bar cr-bar--' + tone + (summary ? ' cr-bar--summary' : '') + (critical ? ' is-critical' : '') +
      (selected ? ' is-selected' : '') + (flash ? ' is-flash' : '') + (closed ? ' is-closed' : '') + (inherited ? ' is-inherited' : '');
    const name = inherited ? label + ' · ' + inherited : label;
    out.push(
      React.createElement('button', { key: "r", type: "button", className: cls, style: { left: l, width: w }, onClick: onOpen, 'aria-label': name, 'data-tip': name,}
        , progress != null && !summary ? React.createElement('span', { className: "cr-bar__fill", style: { width: Math.round(progress * 100) + '%' },} ) : null
      )
    );
    if (shift) out.push(React.createElement('span', { key: "s", className: 'cr-shift ' + (shift > 0 ? 'is-later' : 'is-earlier'), style: { left: l + w + (summary ? NS.tokenPx('ms') + NS.tokenPx('sp-16') : NS.tokenPx('sp-6')) },}, L.fmtShift(shift)));
  }
  return out;
}

/**
 * A milestone: a diamond on its epic's due date, red-marked when it is late or at risk.
 *
 * @remarks
 * Props: `due` (ISO), `from`, `ppd`, `late` (its date passed and the epic is not done), `risk` (an item ends after it), `quiet` (small and grey: a milestone beside its payments in the Payments view),
 * `baselineDue` (the due date on the compared day, drawn as a hollow diamond), `onOpen`, `label`, `selected`, `flash`.
 * A milestone with no due date draws nothing here: its row carries the warning instead.
 *
 * States: on time (ink), late or at risk (red with «!»), moved (hollow ghost at the old date). An epic with no due
 * date draws none; nothing is written in its place (the warning in Problems names it).
 *
 * Used in: Portfolio rows, epic rows in the Project view.
 */
function Milestone({ due, from, ppd, late, risk, quiet, baselineDue, onOpen, label, selected, flash }) {
  const D = NS.GanttDates;
  const out = [];
  if (baselineDue && baselineDue !== due) out.push(React.createElement('span', { key: "b", className: "cr-ms cr-ms--ghost" , style: { left: (D.dayNum(baselineDue) - from + 0.5) * ppd }, 'aria-hidden': "true",} ));
  if (due) {
    const tone = quiet ? 'quiet' : late ? 'late' : risk ? 'risk' : 'ok';
    out.push(
      React.createElement('button', { key: "m", type: "button", className: 'cr-ms cr-ms--' + tone + (selected ? ' is-selected' : '') + (flash ? ' is-flash' : ''),
        style: { left: (D.dayNum(due) - from + 0.5) * ppd }, onClick: onOpen, 'aria-label': label, 'data-tip': label,} )
    );
    if (!quiet && (late || risk)) out.push(React.createElement('span', { key: "w", className: "cr-ms__mark", style: { left: (D.dayNum(due) - from + 0.5) * ppd + NS.tokenPx('ms') / 2 + NS.tokenPx('sp-4') }, 'aria-hidden': "true",}, "!"));
  }
  return out;
}

/**
 * An SVG path for an elbow line through `pts` with its corners rounded, like a hand-drawn connector.
 *
 * @remarks
 * The radius is `r`, smaller where a segment is shorter than two radii.
 */
function roundedPath(pts, r) {
  let d = 'M' + pts[0][0] + ' ' + pts[0][1];
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const a = Math.min(r, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const ux = Math.sign(x - px), uy = Math.sign(y - py), vx = Math.sign(nx - x), vy = Math.sign(ny - y);
    d += ' L' + (x - ux * a) + ' ' + (y - uy * a) + ' Q' + x + ' ' + y + ' ' + (x + vx * a) + ' ' + (y + vy * a);
  }
  const last = pts[pts.length - 1];
  return d + ' L' + last[0] + ' ' + last[1];
}

/**
 * The arrows of the «Blocks» links, drawn over the rows: from the end of one bar to the start of the next.
 *
 * @remarks
 * Props: `links` (`[{from, to, fromName, toName, critical, broken}]` with the bars' geometry: `x1`, `y1`, `x2`, `y2`),
 * `width`, `height`. A link whose second item starts before the first ends is `broken` and drawn dashed in the
 * warning colour. Hovering an arrow names both items.
 *
 * Used in: GanttGrid in the Project view.
 */
function DependencyLayer({ links, width, height }) {
  const L = useI18n();
  return (
    React.createElement('svg', { className: "cr-deps", width: width, height: height, 'aria-hidden': "false",}
      , React.createElement('defs', null
        , React.createElement('marker', { id: "cr-arrow", viewBox: "0 0 8 8"   , refX: "7", refY: "4", markerWidth: "7", markerHeight: "7", orient: "auto",}, React.createElement('path', { d: "M0 0 8 4 0 8z"     , className: "cr-deps__head",} ))
        , React.createElement('marker', { id: "cr-arrow-crit", viewBox: "0 0 8 8"   , refX: "7", refY: "4", markerWidth: "7", markerHeight: "7", orient: "auto",}, React.createElement('path', { d: "M0 0 8 4 0 8z"     , className: "cr-deps__head is-critical" ,} ))
        , React.createElement('marker', { id: "cr-arrow-broken", viewBox: "0 0 8 8"   , refX: "7", refY: "4", markerWidth: "7", markerHeight: "7", orient: "auto",}, React.createElement('path', { d: "M0 0 8 4 0 8z"     , className: "cr-deps__head is-broken" ,} ))
      )
      , links.map((k) => {
        const mid = k.x1 + NS.tokenPx('dep-stub'), end = k.x2 - NS.tokenPx('sp-2'), back = k.x2 - NS.tokenPx('dep-stub');
        // a turned-back arrow steps to just short of its row's edge, then runs back under the bars
        const jog = k.y1 + (k.y2 > k.y1 ? 1 : -1) * (NS.tokenPx('row-h') / 2 - NS.tokenPx('sp-2'));
        const pts = end >= mid
          ? [[k.x1, k.y1], [mid, k.y1], [mid, k.y2], [end, k.y2]]
          : [[k.x1, k.y1], [mid, k.y1], [mid, jog], [back, jog], [back, k.y2], [end, k.y2]];
        const d = roundedPath(pts, NS.tokenPx('sp-6'));
        const cls = 'cr-deps__path' + (k.broken ? ' is-broken' : k.critical ? ' is-critical' : '');
        const marker = k.broken ? 'url(#cr-arrow-broken)' : k.critical ? 'url(#cr-arrow-crit)' : 'url(#cr-arrow)';
        return (
          React.createElement('g', { key: k.from + '>' + k.to, className: "cr-deps__link",}
            , React.createElement('title', null, L.t('grid.blocks', { a: k.fromName, b: k.toName }))
            , React.createElement('path', { d: d, className: "cr-deps__hit",} )
            , React.createElement('path', { d: d, className: cls, markerEnd: marker,} )
          )
        );
      })
    )
  );
}

/**
 * A person's hours per week against their norm, each week in one of three tones: underload, within the norm, overload.
 *
 * @remarks
 * Props: `weeks` (`[{monday, planned, logged, past, current, items, norm, util, tone, offDays, offHours}]` from
 * `GanttRules.weeklyLoad`), `from`, `ppd`. Which hours a week reads by: a past week the hours logged in Jira (its
 * tooltip lists the items they went to); this week the hours logged so far, its plan behind them; later weeks the
 * plan. The figure is those hours over the week's norm («9/38 ч»), written when the week is wide enough.
 *
 * Tone (Settings → «Правила», by the hours' share of the norm; the usual resource heatmap - blue free, green fine,
 * red over capacity): `under` - below the lower threshold (default 70 %), blue ground, arrow down: hours are free;
 * `ok` - within the band, green ground, a check; `over` - above the upper threshold (default 100 %), red ground,
 * arrow up, the figure bold. The icon carries the tone without colour; the tooltip says the word and the %.
 * The fill rises with the hours (capped at the norm): lighter for the plan, darker for the fact; this week shows both.
 * A week with days off, or hours away on part of a day, has a lower norm, so time off shows as a smaller allowance,
 * not as a free week.
 *
 * States: under, ok, over, no hours and no norm (plain). Past / this week / later shade the fill.
 *
 * Used in: Person rows in the People view.
 */
function LoadStrip({ weeks, from, ppd }) {
  const L = useI18n();
  const h = (x) => Math.round(x) + ' ' + L.t('hours.unit');
  const share = (v, w) => (w.norm ? Math.min(1, v / w.norm) : (v ? 1 : 0));
  const items = (w) => w.items.slice(0, 5).map((x) => x.key + ' ' + L.fmtHours(x.hours)).join(', ') + (w.items.length > 5 ? '…' : '');
  const listed = (w) => ((w.items || []).length ? ': ' + items(w) : '');
  const ICON = { under: 'arrowDown', ok: 'check', over: 'arrowUp' };
  return (
    React.createElement('div', { className: "cr-load", 'aria-label': L.t('grid.load'),}
      , weeks.map((w) => {
        const width = 7 * ppd;
        const v = w.past || w.current ? w.logged || 0 : w.planned;
        const text = Math.round(v) + '/' + h(w.norm);
        const date = L.fmtDate(NS.GanttDates.isoOf(w.monday), { short: true });
        const what = w.current ? L.t('grid.weekNow', { logged: h(w.logged || 0), items: (w.items || []).length ? ' (' + items(w) + ')' : '', planned: h(w.planned), norm: h(w.norm) })
          : w.past ? L.t('grid.weekLogged', { date, text }) + listed(w)
            : L.t('grid.week', { date, text });
        const off = (w.offDays ? L.t('grid.daysOff', { n: w.offDays }) : '') + (w.offHours ? L.t('grid.hoursOff', { n: L.fmtHours(w.offHours) }) : '');
        const tone = w.tone ? '\n' + L.t('load.' + w.tone) + (w.util != null ? ' · ' + w.util + '%' : '') : '';
        return (
          React.createElement('div', { key: w.monday, className: 'cr-load__wk' + (w.past ? ' is-fact' : '') + (w.current ? ' is-now' : '') + (w.tone ? ' is-' + w.tone : ''),
            style: { left: (w.monday - from) * ppd, width }, 'data-tip': what + off + tone,}
            , w.current ? React.createElement('span', { className: "cr-load__fill is-plan" , style: { height: Math.round(share(w.planned, w) * 100) + '%' },} ) : null
            , React.createElement('span', { className: "cr-load__fill", style: { height: Math.round(share(v, w) * 100) + '%' },} )
            , width >= 44 ? React.createElement('span', { className: "cr-load__text",}, w.tone && width >= 72 ? React.createElement(Icon, { name: ICON[w.tone], size: "s", label: L.t('load.' + w.tone),} ) : null, text) : null
          )
        );
      })
    )
  );
}

/**
 * A payment on the timeline: a coin on the day the money came or is expected, coloured by its state.
 *
 * @remarks
 * Props:
 * - `solid` (ISO) - where the coin stands: the day paid, or the expected day; `contract` (ISO) - the date by contract
 * - `tone` - `none` (not invoiced: an empty coin), `invoiced` (half full; also partly paid), `paid` (full),
 *   `overdue` (full, red, with «!») - the shape tells the state too, never the colour alone
 * - `tailTo` (ISO) - a prepayment's tail: from the coin on to that day (the start of the milestone's work)
 * - `tailFrom` (ISO) - draws a thin dotted tail from that day (the milestone) to the coin: the payment terms
 * - `late` (days) - when the coin is later than the contract: a faint coin on the contract day, a dashed line to the
 *   solid one and «+17 дн.» above it
 * - `amount` - the label after the coin («€8 000»); left out on the Portfolio and Project views; `amountBelow` puts
 *   it under the coin where the next coin is too close for it to sit beside
 * - `owedTo` (ISO, today) and `owedDays` - an overdue payment keeps its own day; a red dotted line runs from its coin
 *   to today with «+15 дн.» above it (from 48px), so its age reads on the chart
 * - `nudge` (px) - shifts a coin right when several stand on one day, so each stays visible and clickable; the
 *   first of them carries the group's label (`amount` joined: «2 000 € + 2 000 USDT», or «3 оплаты · …»)
 * - `moves` - how many times the invoice task's due date moved: «2×» at the coin's top right from two moves on (one move shows as the ghost coin), the dates in `label`
 * - `label` - the coin's name for readers and its tooltip; `onOpen`, `selected`, `flash`; `from`, `ppd` - the scale
 *
 * Used in: The Payments view (with amounts), invoice task rows in the Project view, and as a dotted tail after
 * each milestone on the Portfolio and Project views.
 *
 * @invariant a coin's size never shows the amount: every coin is the same size and the amount is written.
 */
function PaymentMarker({ solid, contract, tone, tailFrom, tailTo, late, owedTo, owedDays, nudge, amount, amountBelow, moves, label, onOpen, selected, flash, from, ppd }) {
  const L = useI18n();
  const D = NS.GanttDates;
  if (!solid) return null;
  const x = (iso) => (D.dayNum(iso) - from + 0.5) * ppd;
  const xs = x(solid) + (nudge || 0);
  const out = [];
  if (owedTo && owedDays > 0) {
    const xt = x(owedTo);
    if (xt - xs >= NS.tokenPx('ms-s')) {
      out.push(React.createElement('span', { key: "o", className: "cr-pay__owed", style: { left: xs, width: xt - xs }, 'aria-hidden': "true",} ));
      if (xt - xs >= NS.tokenPx('chart-label-room')) out.push(React.createElement('span', { key: "on", className: "cr-pay__late is-overdue" , style: { left: (xs + xt) / 2 }, 'aria-hidden': "true",}, L.t('pay.late', { n: owedDays })));
    }
  }
  if (tailFrom && xs - x(tailFrom) >= NS.tokenPx('ms-s')) {
    out.push(React.createElement('span', { key: "t", className: 'cr-pay__tail cr-pay__tail--' + tone, style: { left: x(tailFrom), width: xs - x(tailFrom) }, 'aria-hidden': "true",} ));
  }
  // a prepayment: the tail runs on from the coin to the day the milestone's work starts
  if (tailTo && x(tailTo) - xs >= NS.tokenPx('ms-s')) {
    out.push(React.createElement('span', { key: "tt", className: 'cr-pay__tail cr-pay__tail--' + tone, style: { left: xs, width: x(tailTo) - xs }, 'aria-hidden': "true",} ));
  }
  if (late > 0 && contract && xs - x(contract) >= NS.tokenPx('ms')) {
    const xc = x(contract);
    out.push(React.createElement('span', { key: "g", className: "cr-pay cr-pay--ghost" , style: { left: xc }, 'data-tip': L.t('pay.contractMark', { date: L.fmtDate(contract) }), 'aria-hidden': "true",} ));
    out.push(React.createElement('span', { key: "l", className: "cr-pay__slip", style: { left: xc, width: xs - xc }, 'aria-hidden': "true",} ));
    if (xs - xc >= NS.tokenPx('chart-label-room')) out.push(React.createElement('span', { key: "n", className: 'cr-pay__late' + (tone === 'overdue' ? ' is-overdue' : ''), style: { left: (xc + xs) / 2 }, 'aria-hidden': "true",}, L.t('pay.late', { n: late })));
  }
  out.push(
    React.createElement('button', { key: "c", type: "button", className: 'cr-pay cr-pay--' + tone + (selected ? ' is-selected' : '') + (flash ? ' is-flash' : ''),
      style: { left: xs }, onClick: onOpen, 'aria-label': label, 'data-tip': label,}, tone === 'overdue' ? '!' : null)
  );
  if (moves >= 2) out.push(React.createElement('span', { key: "m", className: "cr-pay__moves", style: { left: xs + NS.tokenPx('sp-6') }, 'aria-hidden': "true",}, L.t('pay.movesBadge', { n: moves })));
  if (amount) out.push(React.createElement('span', { key: "a", className: 'cr-pay__amount' + (amountBelow ? ' is-below' : '') + (tone === 'overdue' ? ' is-overdue' : ''), style: { left: amountBelow ? xs : xs + NS.tokenPx('coin') / 2 + NS.tokenPx('sp-4') },}, amount));
  return out;
}

/**
 * The chart: a list of rows on the left and their bars on a shared timeline, with the scale, the shaded days,
 * today's line and the dependency arrows.
 *
 * @remarks
 * Props:
 * - `rows` - `GanttRow[]` (index.d.ts): what each row shows on the left (label, key, assignee, warnings, fold) and on
 *   the right (a bar, milestones, a load strip, days off and hours away on part of a day)
 * - `from`, `to` (day numbers), `zoom`, `today`
 * - `links` - `[{from, to, critical}]` by item key; only links whose both items have a visible bar are drawn
 * - `corner` - the label column's heading (default «Задача»)
 * - `setup` - `{label, onClick}`: a gear at the heading's right end that sets up the list (its projects or its people:
 *   which show, their order, their figures); the list is set up where it is read
 * - `foldAll` - `{open, onToggle}`: an icon button at the heading's right end, where the rows' own chevrons are:
 *   «Свернуть все» (chevrons together) while any top row is open, «Развернуть все» (chevrons apart) once every one is
 *   folded; the words are its name and tooltip. Project and People pass it
 * - `tree` - rows nest (the Project view): announced as a treegrid with levels and expanded states
 * - `columns` - `[{key, label, tip, width}]`: figure columns at the label column's right end, each with its heading and
 *   an InfoTip saying what it is; a row writes `cols[key]` = `{text, tone, word}` (tone `good` | `warn` | `bad` adds its
 *   icon, `word` its name for readers), `—` with none. The label column widens by their widths. Portfolio passes SPI
 *   and CPI, so the projects compare at a glance without a word cut off in the note
 *
 * Every column of the list is the viewer's to size (GanttLayoutContext; Material data tables, HIG tables): a handle on
 * each column's right edge - the name part's (label-w-min…label-w-max, Settings `labelW`) and each figure column's
 * (col-w-min…col-w-max, Settings `colW` by key) - drags it, never leaving under timeline-min of timeline; ← → move it sp-16, Home / End to its
 * ends, a double click returns it to the design's width; kept in this browser, every view follows it. Each handle is a
 * WAI-ARIA window splitter (`role="separator"` with its value): a 9 px target, a 3 px accent line on hover, focus or
 * drag. Nothing in the list is cut: a name, its note and a figure wrap to the next line as their column narrows, and
 * the row grows to hold them (measured after drawing); bars, milestones, coins and arrows stay on the row's middle.
 *
 * Keyboard (WAI-ARIA grid / treegrid): the chart is one Tab stop; ↑ ↓ move between rows, Home and End to the first
 * and last row, → and ← move between a row's controls (its name, its bar, milestones and coins), and on a row that
 * folds → opens it and ← closes it from its first control. Enter opens what has the focus.
 * - `onOpen(key)` - a bar, a milestone or a key was clicked; `selectedKey`, `flashKey` - the open item and the one
 *   a problem line just pointed at (scrolled into view and pulsed once)
 *
 * The left column and the scale stay put while the timeline scrolls; on load the timeline scrolls so today sits a
 * third of the way in. The chart always reaches the foot of the page (the legend): below a short list the label
 * column and the timeline - weekends, week lines, today - run on empty to the bottom; a long list scrolls inside, and
 * its cut edges say so - a fade at the foot while rows follow below (systems that hide the scrollbar give no other
 * sign), a shadow under the scale once rows have scrolled under it.
 *
 * Used in: Every timeline view.
 */
function GanttGrid({ rows, from, to: lastDay, zoom, today, links, onOpen, selectedKey, flashKey, corner, tree, foldAll, setup, columns }) {
  const L = useI18n();
  const D = NS.GanttDates;
  const ppd = ZOOM_PPD(zoom);
  const ref = React.useRef(null);
  // the timeline always reaches the right edge of the page: a short range on a wide zoom runs on with empty days
  const [viewW, setViewW] = React.useState(0);
  const [viewH, setViewH] = React.useState(0);
  // the cut edges: rows hidden below the visible part (a fade at the foot says more follow, since a system may hide
  // the scrollbar) and rows scrolled away under the scale (a shadow under it)
  const [edge, setEdge] = React.useState({ above: false, below: false });
  const readEdge = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const above = el.scrollTop > 0, below = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setEdge((e) => (e.above === above && e.below === below ? e : { above, below }));
  }, []);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // the height left for rows under the scale
    const on = () => { setViewW(el.clientWidth); const head = el.querySelector('.cr-grid__head'); setViewH(el.clientHeight - (head ? head.offsetHeight : 0)); readEdge(); };
    on();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(on); ro.observe(el);
    return () => ro.disconnect();
  }, [readEdge]);
  // the list column: the viewer's width (dragged at its edge), else the design's; figure columns widen it by their
  // widths. The grid sets its own --label-w, so the labels, the corner and the scale follow it
  const lay = React.useContext(GanttLayoutContext);
  // a column being dragged: {key: 'name' | a figure column's key, w}
  const [dragW, setDragW] = React.useState(null);
  const S = chartSizes();
  const B = NS.GanttSettings.BOUNDS;
  const cols = (columns || []).map((c) => Object.assign({}, c, {
    width: dragW && dragW.key === c.key ? dragW.w : (lay && lay.colW && lay.colW[c.key]) || c.width }));
  const colsW = cols.reduce((a, c) => a + c.width, 0);
  const baseW = dragW && dragW.key === 'name' ? dragW.w : (lay && lay.labelW) || S.labelW;
  const LW = baseW + colsW;
  // no column may leave the timeline under timeline-min
  const room = (own) => (viewW || 1e4) - (LW - own) - NS.tokenPx('timeline-min');
  const fitName = (w) => Math.round(Math.min(Math.max(B.labelW[0], w), Math.max(B.labelW[0], Math.min(B.labelW[1], room(baseW)))));
  const fitCol = (c) => (w) => Math.round(Math.min(Math.max(B.colW[0], w), Math.max(B.colW[0], Math.min(B.colW[1], room(c.width)))));
  // one handle on every column's right edge: the name part's (labelW), then each figure column's (colW)
  const edges = !lay || !lay.onLabelW ? [] : [{ key: 'name', name: corner || L.t('grid.item'), x: baseW, w: baseW, min: B.labelW[0], max: B.labelW[1], fit: fitName,
    set: (w) => lay.onLabelW(w), reset: () => lay.onLabelW(null) }]
    .concat(lay.onColW ? cols.map((c, i) => ({ key: c.key, name: c.label, x: baseW + cols.slice(0, i + 1).reduce((a, d) => a + d.width, 0), w: c.width,
      min: B.colW[0], max: B.colW[1], fit: fitCol(c), set: (w) => lay.onColW(c.key, w), reset: () => lay.onColW(c.key, null) })) : []);
  const drag = (edge) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget, x0 = e.clientX, w0 = edge.w;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('cr-is-resizing');
    let w = w0;
    const move = (m) => { w = edge.fit(w0 + m.clientX - x0); setDragW({ key: edge.key, w }); };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      document.body.classList.remove('cr-is-resizing');
      setDragW(null);
      if (w !== w0) edge.set(w);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const nudge = (edge) => (e) => {
    const step = NS.tokenPx('sp-16');
    const map = { ArrowLeft: edge.w - step, ArrowRight: edge.w + step, Home: edge.min, End: edge.max };
    if (e.key in map) { e.preventDefault(); edge.set(edge.fit(map[e.key])); }
  };
  // a row grows to its label: a long name, a note or a figure wraps to the next line rather than being cut; its
  // height is measured after drawing (the label's content), and the bars, marks and arrows stay on its middle
  const [grow, setGrow] = React.useState({});
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const next = {};
    el.querySelectorAll('.cr-grid__body .cr-row[data-row]').forEach((row) => {
      // the tallest of its cells: the name part or a figure column that wrapped
      const cells = row.querySelectorAll('.cr-row__cell, .cr-row__col');
      if (cells.length) next[row.getAttribute('data-row')] = Math.ceil(Math.max(...Array.from(cells, (c) => c.offsetHeight)));
    });
    const ks = Object.keys(next);
    if (ks.length !== Object.keys(grow).length || ks.some((k) => grow[k] !== next[k])) setGrow(next);
  });
  const to = Math.max(lastDay, from + Math.floor((viewW - LW) / ppd) - 1);
  const width = (to - from + 1) * ppd;
  const current = React.useRef(null);
  // one Tab stop: every control in the chart is tabindex -1 except the one last focused (else the first row's name)
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const all = Array.from(el.querySelectorAll('[role="row"] button'));
    let keep = current.current && el.contains(current.current) ? current.current : null;
    if (!keep) keep = el.querySelector('[role="row"] .cr-row__name') || el.querySelector('[role="row"] button');
    all.forEach((b) => b.setAttribute('tabindex', b === keep ? '0' : '-1'));
  });
  const onFocus = (e) => {
    if (!e.target.matches('[role="row"] button')) return;
    const el = ref.current;
    el.querySelectorAll('[role="row"] button[tabindex="0"]').forEach((b) => { if (b !== e.target) b.setAttribute('tabindex', '-1'); });
    e.target.setAttribute('tabindex', '0');
    current.current = e.target;
  };
  const onKey = (e) => {
    const row = e.target.closest && e.target.closest('[role="row"]');
    if (!row || !ref.current.contains(row) || !e.target.matches('button')) return;
    const rowsEl = Array.from(ref.current.querySelectorAll('.cr-grid__body [role="row"]'));
    const i = rowsEl.indexOf(row);
    const inRow = Array.from(row.querySelectorAll('button')).filter((b) => !b.classList.contains('is-empty'));
    const k = inRow.indexOf(e.target);
    const first = (r) => r && (r.querySelector('.cr-row__name') || r.querySelector('button'));
    let to = null;
    if (e.key === 'ArrowDown') to = first(rowsEl[i + 1]);
    else if (e.key === 'ArrowUp') to = first(rowsEl[i - 1]);
    else if (e.key === 'Home') to = first(rowsEl[0]);
    else if (e.key === 'End') to = first(rowsEl[rowsEl.length - 1]);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const fold = row.querySelector('.cr-row__fold:not(.is-empty)');
      const open = row.getAttribute('aria-expanded');
      if (fold && k <= 1 && e.key === 'ArrowRight' && open === 'false') { e.preventDefault(); fold.click(); return; }
      if (fold && k <= 1 && e.key === 'ArrowLeft' && open === 'true') { e.preventDefault(); fold.click(); return; }
      to = inRow[k + (e.key === 'ArrowRight' ? 1 : -1)] || null;
    }
    if (to) { e.preventDefault(); to.focus(); }
  };
  let y = 0;
  const geo = {};
  const placed = rows.map((r) => {
    const h = Math.max((r.kind === 'person' || r.kind === 'payrow') ? S.rowHPerson : S.rowH, grow[r.id] || 0);
    const top = y;
    y += h;
    if (r.key && r.bar && r.bar.start && r.bar.due) geo[r.key] = { x1: (D.dayNum(r.bar.start) - from) * ppd, x2: (D.dayNum(r.bar.due) - from + 1) * ppd, y: top + h / 2, name: r.key + ' ' + r.label };
    return { r, top, h };
  });
  // the chart reaches the foot of the page: below the last row the timeline (weekends, week lines, today) and the
  // label column run on, empty, so a short list never ends on a blank band
  const rest = Math.max(0, viewH - y);
  const height = y + rest;
  // the cut edges follow the rows' height and the view's: read once they change (and on scroll), never on every
  // draw - a read on every draw set state on every draw, and opening a person's sub-tasks looped until React stopped
  React.useLayoutEffect(readEdge, [readEdge, height, viewH, rows.length]);
  const drawn = (links || []).filter((k) => geo[k.from] && geo[k.to]).map((k) => ({
    from: k.from, to: k.to, critical: k.critical, broken: k.broken,
    fromName: geo[k.from].name, toName: geo[k.to].name,
    x1: geo[k.from].x2, y1: geo[k.from].y, x2: geo[k.to].x1, y2: geo[k.to].y,
  }));

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, (D.dayNum(today) - from) * ppd - (el.clientWidth - LW) / 3);
  }, [zoom, from]);

  React.useEffect(() => {
    if (!flashKey || !ref.current) return;
    const row = ref.current.querySelector('[data-key="' + flashKey + '"]');
    if (row) row.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [flashKey]);

  return (
    React.createElement(React.Fragment, null
    , React.createElement('div', { className: 'cr-grid cr-grid--' + zoom + (edge.above ? ' is-scrolled' : '') + (edge.below ? ' is-more' : ''), ref: ref, role: tree ? 'treegrid' : 'grid',
      style: colsW || baseW !== S.labelW ? { '--label-w': LW + 'px' } : undefined, 'aria-rowcount': rows.length + 1, onKeyDown: onKey, onFocus: onFocus, onScroll: readEdge,}
      , React.createElement('div', { className: "cr-grid__head", style: { width: LW + width }, role: "row",}
        , React.createElement('div', { className: "cr-grid__corner", role: "presentation",}
          , React.createElement('div', { className: "cr-grid__name", role: "columnheader",}, React.createElement('span', null, corner || L.t('grid.item'))
            , foldAll || setup ? React.createElement('span', { className: "cr-grid__tools",}
              , foldAll ? React.createElement(IconButton, { icon: foldAll.open ? 'foldAll' : 'unfoldAll', label: L.t(foldAll.open ? 'grid.foldAll' : 'grid.unfoldAll'), onClick: foldAll.onToggle,} ) : null
              , setup ? React.createElement(IconButton, { icon: "gear", label: setup.label, onClick: setup.onClick,} ) : null) : null)
          , cols.map((c) => (
            React.createElement('div', { key: c.key, className: "cr-grid__col", style: { width: c.width }, role: "columnheader",}, React.createElement('span', { className: "cr-grid__colname",}, c.label), c.tip ? React.createElement(InfoTip, { label: L.t('tip.what', { name: c.label }), text: c.tip,} ) : null))))
        , React.createElement(TimeScale, { from: from, to: to, ppd: ppd, zoom: zoom, today: today,} )
      )
      , React.createElement('div', { className: "cr-grid__body", style: { width: LW + width, height }, role: "rowgroup",}
        , React.createElement('div', { className: "cr-grid__canvas", style: { left: LW, width, height }, role: "presentation",}
          , React.createElement(NonWorkingDays, { from: from, to: to, ppd: ppd, height: height,} )
          , placed.map(({ r, top, h }) => r.offDays ? [...r.offDays].map((n) => (
            React.createElement('div', { key: r.id + 'off' + n, className: "cr-offday", style: { left: (n - from) * ppd, width: ppd, top, height: h },
              'data-tip': L.t('grid.timeOffOf', { name: r.offName || '', note: (r.offNote && r.offNote(n)) || L.t('grid.timeOff') }),} )
          )) : null)
          /* away for part of a day: the hatch fills that share of the day from the row's foot */
          , placed.map(({ r, top, h }) => r.partOff ? [...r.partOff].map(([n, p]) => (
            React.createElement('div', { key: r.id + 'part' + n, className: "cr-offday is-part" , style: { left: (n - from) * ppd, width: ppd, top: top + h - Math.max(NS.tokenPx('sp-4'), Math.round(p.share * h)), height: Math.max(NS.tokenPx('sp-4'), Math.round(p.share * h)) },
              'data-tip': L.t('grid.partOffOf', { name: r.offName || '', hours: L.fmtHours(p.hours), note: p.note || L.t('grid.timeOff') }),} )
          )) : null)
          , React.createElement(TodayLine, { from: from, ppd: ppd, today: today, height: height,} )
          , React.createElement(DependencyLayer, { links: drawn, width: width, height: height,} )
        )
        , placed.map(({ r, top, h }) => React.createElement(GanttRowView, { key: r.id, r: r, top: top, h: h, left: LW, columns: cols.length ? cols : null, tree: tree, from: from, to: to, ppd: ppd, onOpen: onOpen, selectedKey: selectedKey, flashKey: flashKey,} ))
        , rest ? React.createElement('div', { className: "cr-grid__rest", style: { top: y, height: rest }, 'aria-hidden': "true",}, React.createElement('div', { className: "cr-grid__restlabel",} )) : null
      )
      , React.createElement('div', { className: "cr-grid__more", style: { width: viewW || '100%' }, 'aria-hidden': "true",} )
    )
    , edges.map((g, i) => (
      React.createElement('div', { key: g.key, className: 'cr-grid__resize' + (i < edges.length - 1 ? ' is-inner' : '') + (dragW && dragW.key === g.key ? ' is-active' : ''), style: { left: g.x },
        role: "separator", 'aria-orientation': "vertical", 'aria-label': L.t('grid.colResize', { name: g.name }), 'aria-valuenow': g.w, 'aria-valuemin': g.min, 'aria-valuemax': g.max,
        tabIndex: 0, 'data-tip': L.t('grid.labelResizeHint'), onPointerDown: drag(g), onKeyDown: nudge(g), onDoubleClick: g.reset,} )))
    )
  );
}

// @nocard - a part of GanttGrid, not used on its own
/**
 * One row of the chart: its label cell on the left and its marks on the timeline.
 *
 * @remarks
 * Props: `r` (a `GanttRow`; `anchor` names a row with no item key, a person, so a problem line can point at it), `top`, `h`, `left` (the label column's width), `from`, `ppd`, `onOpen`, `selectedKey`, `flashKey`. Used by GanttGrid only.
 */
function GanttRowView({ r, top, h, left, columns, tree, from, to, ppd, onOpen, selectedKey, flashKey }) {
  const L = useI18n();
  const open = (k) => () => onOpen && onOpen(k);
  const b = r.bar;
  return (
    React.createElement('div', { className: 'cr-row cr-row--' + r.kind + (r.key && r.key === selectedKey ? ' is-selected' : '') + ((r.anchor || r.key) && (r.anchor || r.key) === flashKey ? ' is-flash' : '') + (r.dim ? ' is-dim' : ''),
      style: { top, height: h }, 'data-key': r.anchor || r.key || undefined, 'data-row': r.id, role: "row",
      'aria-level': tree ? (r.depth || 0) + 1 : undefined, 'aria-expanded': tree && r.foldable ? !r.folded : undefined,}
      , React.createElement('div', { className: "cr-row__label", role: "rowheader",}, React.createElement('div', { className: "cr-row__cell", style: r.depth ? { '--depth': r.depth } : undefined,}
        , r.foldable ? React.createElement('button', { type: "button", className: "cr-row__fold", onClick: r.onToggle, 'aria-expanded': !r.folded, 'aria-label': L.t(r.folded ? 'grid.show' : 'grid.hide', { name: r.label }),}, React.createElement(Icon, { name: r.folded ? 'chevronRight' : 'chevronDown', size: "m",} ))
          : React.createElement('span', { className: "cr-row__fold is-empty" ,} )
        , r.onLabelClick ? React.createElement('button', { type: "button", className: "cr-row__name is-link" , onClick: r.onLabelClick,}, r.label)
          : r.key ? React.createElement('button', { type: "button", className: "cr-row__name", onClick: open(r.key),}, React.createElement('span', { className: "cr-row__key",}, r.key), r.label)
            : React.createElement('span', { className: "cr-row__name",}, r.label)
        , r.tag ? React.createElement(Tag, { tone: r.tag.tone,}, r.tag.text) : null
        , r.meta ? React.createElement('span', { className: "cr-row__meta", 'data-tip': r.metaTitle || r.meta, 'data-tip-clip': r.metaTitle ? undefined : '',}, r.meta) : null
        , r.warn ? React.createElement('span', { className: "cr-row__warn", 'data-tip': L.t('grid.problems', { n: r.warn }),}, React.createElement(Icon, { name: "alert", size: "m", label: L.t('grid.problems', { n: r.warn }),} )) : null
        , r.person && r.kind !== 'person' ? React.createElement(Avatar, { person: r.person, size: "s",} ) : null
        )
        , columns ? columns.map((c) => {
          const v = r.cols && r.cols[c.key];
          return (
            React.createElement('span', { key: c.key, className: 'cr-row__col' + (v && v.tone ? ' is-' + v.tone : ''), style: { width: c.width },}
              , v && v.tone ? React.createElement(Icon, { name: TONE_ICON[v.tone], size: "s", label: v.word,} ) : null
              , v && !v.tone && v.word ? React.createElement(React.Fragment, null, React.createElement('span', { 'aria-hidden': "true",}, v.text), React.createElement('span', { className: "cr-vh",}, v.word)) : v ? v.text : '—'
            ));
        }) : null
      )
      , React.createElement('div', { className: "cr-row__lane", style: { left: left == null ? 'var(--label-w)' : left }, role: "gridcell",}
        , r.load ? React.createElement(LoadStrip, { weeks: r.load, from: from, ppd: ppd,} ) : null
        , b ? React.createElement(GanttBar, { ...b, from: from, ppd: ppd, onOpen: open(r.key), label: (r.key ? r.key + ' ' : '') + r.label + ', ' + L.fmtDate(b.start) + ' – ' + L.fmtDate(b.due),
          selected: r.key === selectedKey, flash: r.key === flashKey,} ) : null
        , (r.milestones || []).map((m) => (
          React.createElement(Milestone, { key: m.key, ...m, from: from, ppd: ppd, onOpen: open(m.key), selected: m.key === selectedKey, flash: m.key === flashKey,
            label: L.t('grid.milestone', { name: m.title, due: L.fmtDate(m.due) }) + (m.late ? L.t('grid.lateMark') : m.risk ? L.t('grid.riskMark') : ''),} )
        ))
        , (r.pays || []).map((p) => (
          React.createElement(PaymentMarker, { key: p.id, ...p, from: from, ppd: ppd, onOpen: open(p.task || p.id), selected: p.id === selectedKey || (p.task && p.task === selectedKey), flash: p.id === flashKey || (p.task && p.task === flashKey),} )
        ))
      )
    )
  );
}

/**
 * Earned value of a scope in one card: the figures in hours and the S-curve of planned, earned and actual hours.
 *
 * @remarks
 * Props: `evm` (from `GanttRules.evm`; `null` draws nothing), `title` (the scope, after «Освоенный объём ·»:
 * «Компания», a project's name, «веха», «задача с подзадачами»), `today` (the plan's day, for the today line),
 * `compact` (the item panel: figures only, no curve, no frame).
 *
 * Figures, left to right, as text (a screen reader and a printout get every number; the curve adds nothing new):
 * «План (PV)», «Освоено (EV)», «Факт (AC)», «SPI», «CPI», «Прогноз (EAC)» as «383,9 ч из 334 ч» (the forecast
 * against the whole estimate, BAC), «Готово» (EV / BAC). Each figure's name has an InfoTip «i» that says in plain words
 * what it means and how it is counted. SPI or CPI below
 * Every figure is in hours: rates and pay never appear.
 *
 * Three assessed figures carry the design system's assessment colours, each with an icon and a word under the number
 * (never colour alone): SPI and CPI of 1 or more `good` with a check («по плану», «в оценке»); from
 * `GanttRules.EVM_LIMIT` (0.9) to 1 `warning` with a falling trend («отстаём», «перерасход»); below 0.9 `danger` with
 * the warning triangle («сильно отстаём», «большой перерасход»; the milestone's problem is in Problems). The forecast
 * takes CPI's colour, as EAC = BAC / CPI, and names the overrun («перерасход 149 ч»). PV, EV, AC and «Готово» are
 * quantities and stay in the text ink.
 *
 * The curve is a TrendChart (ECharts inside): PV dashed, EV in the progress blue, AC in the ink, one point a week;
 * earned and actual stop at this week, which the today line marks; while work remains, a dotted forecast runs from
 * this week's AC to EAC on the scope's last week; y in hours, a tick on the first of each month; hovering or the arrow keys show a week's
 * figures. Above a 1100 px window it sits beside the figures (92 px high); compact (the item panel) puts it under
 * them, full width, 136 px high; below 1100 px the top card keeps the figures only.
 *
 * States: with data; no estimates in the scope (`evm` is `null`, nothing is drawn); compact.
 *
 * Used in: the top of PortfolioView (the company), the top of ProjectView (the project), ItemDialog of a milestone
 * or of a story or task with its sub-tasks (compact, in place of its «Часы» line).
 *
 * @invariant one number, one place: the window that shows this card does not repeat its hours elsewhere.
 */
function EvmCard({ evm: v, title, today, compact }) {
  const L = useI18n();
  if (!v) return null;
  const D = NS.GanttDates;
  const h = (x) => (x == null ? '—' : L.fmtHours(x));
  const idx = (x) => (x == null ? '—' : new Intl.NumberFormat(L.lang === 'ru' ? 'ru-RU' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x));
  // the three statuses, each with its icon and word (never colour alone): 1 or more is fine, from 0.9 to 1 is to
  // watch, below 0.9 is a problem; the forecast takes CPI's status, as EAC = BAC / CPI
  const tier = NS.GanttRules.evmTier;
  const over = v.vac != null && v.vac < 0 ? h(-v.vac) : null;
  const figs = [
    ['pv', h(v.pv)], ['ev', h(v.ev)], ['ac', h(v.ac)],
    // ongoing work has no schedule to judge (PMBOK, as level of effort): SPI says so in words
    v.ongoing ? ['spi', '—', null, null, L.t('meta.ongoing')] : ['spi', idx(v.spi), tier(v.spi), tier(v.spi) && L.t('evm.st.spi.' + tier(v.spi))],
    ['cpi', idx(v.cpi), tier(v.cpi), tier(v.cpi) && L.t('evm.st.cpi.' + tier(v.cpi))],
    ['eac', v.eac == null ? '—' : L.t('evm.eacOf', { eac: h(v.eac), bac: h(v.bac) }), tier(v.cpi),
      tier(v.cpi) && (over ? L.t('evm.st.over', { h: over }) : L.t('evm.st.cpi.good'))],
    ['pct', v.pct + '%'],
  ];
  // the S-curve by week (TrendChart): planned all the way, earned and actual up to this week, and a dashed forecast
  // from this week's actual to the estimate at completion on the scope's last week
  const T = D.dayNum(today);
  const pts = v.curve.map((p) => ({ x: p.monday, pv: p.pv, ev: p.ev, ac: p.ac, fc: null }));
  let now = -1;
  pts.forEach((p, k) => { if (p.ac != null) now = k; });
  const last = pts.length - 1;
  // the forecast from this week: by today's CPI (EAC = BAC / CPI, the dotted line) and if the rest goes to plan
  // (AC + BAC - EV); the room between them is the forecast's range, from likely to worst
  const r1 = (x) => Math.round(x * 10) / 10;
  if (v.eac != null && v.pct < 100 && now >= 0 && now < last) {
    const toPlan = v.ac + v.bac - v.ev;
    for (let k = now; k <= last; k++) {
      const f = (k - now) / (last - now), a = pts[now].ac;
      pts[k].fc = r1(a + (v.eac - a) * f);
      const pl = r1(a + (toPlan - a) * f);
      pts[k].lo = Math.min(pts[k].fc, pl);
      pts[k].hi = Math.max(pts[k].fc, pl);
    }
  }
  const overBac = v.eac != null && v.eac > v.bac ? v.eac - v.bac : 0;
  const series = [
    { key: 'pv', label: L.t('evm.pv'), short: 'PV', tone: 'plan' },
    { key: 'ev', label: L.t('evm.ev'), short: 'EV', tone: 'earned' },
    { key: 'ac', label: L.t('evm.ac'), short: 'AC', tone: 'actual' },
  ].concat(pts.some((p) => p.fc != null) ? [{ key: 'fc', label: L.t('evm.eac'), short: 'EAC', tone: 'forecast',
    end: overBac ? L.t('evm.eacEnd', { eac: h(v.eac), over: h(overBac) }) : 'EAC ' + h(v.eac) }] : []);
  // the gaps as shapes: hours spent above what was earned (the overrun), the forecast's range; the budget as a line;
  // the milestones on the axis
  const bands = [].concat(pts.some((p) => p.ac != null && p.ev != null && p.ac > p.ev) ? [{ lower: 'ev', upper: 'ac', tone: 'bad', label: L.t('evm.band.over') }] : [],
    pts.some((p) => p.hi != null && p.hi > p.lo) ? [{ lower: 'lo', upper: 'hi', tone: 'range', label: L.t('evm.band.range') }] : []);
  const refs = v.bac ? [{ y: v.bac, label: L.t('evm.budget', { h: h(v.bac) }), name: L.t('evm.budgetName') }] : [];
  const marks = (v.milestones || []).filter((m) => pts.length && m.x >= pts[0].x && m.x <= pts[last].x + 6);
  // the tooltip's week: its SPI and CPI with their words, as the figures say them; ahead, the forecast's range
  const word = (k, x) => (tier(x) ? L.t('evm.st.' + k + '.' + tier(x)) : null);
  const tipRows = (i) => {
    const p = pts[i];
    if (!p) return [];
    const out = [];
    if (p.ev != null && p.pv >= 0.5) { const x = r1(p.ev / p.pv * 100) / 100; out.push({ label: 'SPI', value: idx(x), word: word('spi', x), tone: tier(x) }); }
    if (p.ev != null && p.ac >= 0.5) { const x = r1(p.ev / p.ac * 100) / 100; out.push({ label: 'CPI', value: idx(x), word: word('cpi', x), tone: tier(x) }); }
    if (p.hi != null && p.ac == null) out.push({ label: L.t('evm.band.range'), value: L.t('evm.rangeVal', { lo: h(p.lo), hi: h(p.hi) }) });
    return out;
  };
  // a tick on the first of each month inside the curve
  const ticks = [];
  if (pts.length) {
    const d0 = new Date(pts[0].x * 86400000);
    for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1; ; m++) {
      const n = Math.floor(Date.UTC(y, m, 1) / 86400000);
      if (n > pts[last].x) break;
      ticks.push(n);
    }
  }
  const chart = pts.length > 1 ? (
    React.createElement(TrendChart, { points: pts, series: series, today: T, height: NS.tokenPx(compact ? 'trend-h-tall' : 'trend-h'), format: (x) => L.fmtHours(x),
      bands: bands, refs: refs, marks: marks, tipRows: tipRows,
      formatX: (n) => L.fmtMonth(n, true), ticksX: ticks, label: L.t('evm.curve'),
      tipTitle: (n) => L.t('evm.week', { date: L.fmtDate(D.isoOf(n), { short: true }) }),} )) : null;
  return (
    React.createElement('section', { className: 'cr-evm' + (compact ? ' cr-evm--compact' : ''), 'aria-label': L.t('evm.title', { scope: title || '' }),}
      , React.createElement('div', { className: "cr-evm__main",}
        , React.createElement('div', { className: "cr-evm__head",}, React.createElement('h3', { className: "cr-evm__title",}, L.t('evm.title', { scope: title || '' }))
          , React.createElement('span', { className: "cr-evm__note",}, L.t('evm.note')))
        , React.createElement('dl', { className: "cr-evm__figs",}, figs.map(([k, val, st, word, note]) => (
          React.createElement('div', { key: k, className: 'cr-evm__fig' + (st ? ' is-' + st : ''),}, React.createElement('dt', null, L.t('evm.' + k), React.createElement(InfoTip, { label: L.t('tip.what', { name: L.t('evm.' + k) }), text: L.t('evm.tip.' + k),} ))
            , React.createElement('dd', null, val, st ? React.createElement('span', { className: "cr-evm__st",}, React.createElement(Icon, { name: TONE_ICON[st], size: "s",} ), word) : note ? React.createElement('span', { className: "cr-evm__st",}, note) : null)))))
      )
      , chart ? React.createElement('div', { className: "cr-evm__chart",}, chart) : null
    )
  );
}

Object.assign(NS, { GanttLayoutContext, useShowSummary, EvmCard, TimeScale, NonWorkingDays, TodayLine, GanttBar, Milestone, DependencyLayer, LoadStrip, GanttGrid, GanttRowView, ZOOM_PPD, chartSizes, PaymentMarker });

// src/shell/shellKit.jsx
/**
 * The page around the chart: the side menu, the filter bar, the compare bar, the windows (an item, problems, unplaced payments,
 * Settings), the list of changes and the legend.
 * @module
 */

/** The rules in the order the Problems panel lists them; each rule's title is `L.t('rule.<rule>')`. */
const PROBLEM_RULES = ['afterMilestone', 'afterParent', 'beforeBlocker', 'noMilestoneDate', 'overdue', 'parentMismatch',
  'noEstimate', 'overNorm', 'dayOff', 'blockedLong', 'lowSpi', 'lowCpi', 'payOverdue', 'invoiceNow', 'invoiceDate', 'noInvoiceTask', 'noRate'];

/** The views by the side menu's groups: the plan, then the money. */
const NAV_GROUPS = [['plan', ['portfolio', 'project', 'people', 'changes']], ['money', ['payments', 'costs', 'finance']]];
/** Each view's icon in the side menu. */
const VIEW_ICON = { portfolio: 'layers', project: 'gantt', people: 'people', changes: 'history', payments: 'coins', costs: 'cart', finance: 'wallet' };

/**
 * The side menu, the page's frame on the left: the product, the views, the problems, the data's time with Refresh, and
 * who you are - which opens Settings.
 *
 * @remarks
 * Props:
 * - `view`, `views` (the views to offer: `portfolio`, `project`, `people`, `payments`, `costs`, `finance`, `changes`),
 *   `onView(view)`
 * - `problems` - how many warnings the current filters leave (no count is drawn at 0, or while the plan is not
 *   read - a badge is hidden when there is nothing to count, as on Apple's and Material's badges); `problemsOpen`,
 *   `onProblems()` - the problems window
 * - `asOf` - the time the export script last pulled Jira into the mirror («14:30»); `payAsOf` - the time the local
 *   payments database was last read or saved («14:32»); Refresh reads both. `refreshing`, `onRefresh()`
 * - `you` - who enters changes here (a person `{name, short}`; null - not chosen yet: «Кто вы?»); `settingsOpen`,
 *   `onSettings()` - the account row opens Settings (language, theme, who you are, the rules)
 * - `rail`, `onRail(rail)` - folded to its icons (the viewer's own setting, kept in this browser; open by default)
 *
 * The pattern of Apple's sidebar (HIG, Sidebars: top-level places, grouped under short headings, and it can be hidden)
 * and Material's navigation drawer and rail (5+ destinations on a large screen; on a medium one the rail, its icons
 * with badges). 232 px: the brand and «Свернуть меню» on top; the views as two groups - «План» (Портфель, Проект,
 * Люди, Изменения) and «Деньги» (Оплаты, Закупки, Финансы), the open one marked; «Проблемы» with its count; at the foot
 * «Обновить» with the data's times under it and the account row with «Настройки» under the name. Folded (64 px) only
 * the icons stay, each named by its tooltip; the problems' count becomes a badge. It opens and folds only by its
 * button, at any width (the PO, 4 Dec 2026; HIG Sidebars: people show and hide it), and always beside the page - the
 * page moves over, never under it; choosing a view never folds it.
 *
 * Used in: GanttApp, on the page's left.
 *
 * @invariant no edit control anywhere: the menu offers going, reading and Refresh, nothing that writes.
 */
function AppSidebar({ view, views, onView, problems, problemsOpen, onProblems, asOf, payAsOf, refreshing, onRefresh, you, settingsOpen, onSettings, rail, onRail }) {
  const L = useI18n();
  // open or folded only by the person (Apple HIG, Sidebars: people show and hide it); it never closes on its own
  const folded = !!rail;
  const done = (f) => () => f();
  const tip = (text) => (folded ? text : undefined);
  const offer = views || NAV_GROUPS.reduce((a, g) => a.concat(g[1]), []);
  const toggle = () => onRail(!rail);
  const times = L.t('header.asOf', { time: asOf }) + (payAsOf ? ' · ' + L.t('header.payAsOf', { time: payAsOf }) : '');
  return (
    React.createElement(React.Fragment, null
      , React.createElement('aside', { className: 'cr-side' + (folded ? ' is-rail' : ''), 'aria-label': L.t('nav.label'),}
        , React.createElement('div', { className: "cr-side__head",}
          , React.createElement('div', { className: "cr-brand",}, React.createElement('span', { className: "cr-brand__mark", 'aria-hidden': "true",} ), React.createElement('span', { className: "cr-brand__name",}, "CONE RED" ), React.createElement('span', { className: "cr-brand__product",}, L.t('brand.product')))
          , React.createElement(IconButton, { icon: folded ? 'panelOpen' : 'panelClose', label: L.t(folded ? 'nav.unfold' : 'nav.fold'), onClick: toggle,} )
        )
        , React.createElement('nav', { className: "cr-side__nav", 'aria-label': L.t('view.label'),}
          , NAV_GROUPS.map(([g, list]) => {
            const mine = list.filter((v) => offer.indexOf(v) >= 0);
            if (!mine.length) return null;
            return (
              React.createElement('div', { key: g, className: "cr-side__group", role: "group", 'aria-labelledby': 'nav-' + g,}
                , React.createElement('div', { className: "cr-side__title", id: 'nav-' + g,}, L.t('nav.' + g))
                , mine.map((v) => (
                  React.createElement('button', { key: v, type: "button", className: "cr-side__item", 'aria-current': v === view ? 'page' : undefined, 'data-tip': tip(L.t('view.' + v)),
                    'aria-label': folded ? L.t('view.' + v) : undefined, onClick: done(() => onView(v)),}
                    , React.createElement('span', { className: "cr-side__icon",}, React.createElement(Icon, { name: VIEW_ICON[v], size: "xl",} )), React.createElement('span', { className: "cr-side__label",}, L.t('view.' + v)))))
              ));
          })
          , React.createElement('div', { className: "cr-side__group",}
            , React.createElement('button', { type: "button", className: "cr-side__item", 'aria-pressed': !!problemsOpen, 'data-tip': tip(L.t('header.problems') + (problems ? ': ' + problems : '')),
              'aria-label': folded ? L.t('header.problems') + (problems ? ': ' + problems : '') : undefined, onClick: done(onProblems),}
              , React.createElement('span', { className: "cr-side__icon",}, React.createElement(Icon, { name: "alert", size: "xl",} ), problems ? React.createElement('span', { className: "cr-side__badge", 'aria-hidden': "true",} ) : null)
              , React.createElement('span', { className: "cr-side__label",}, L.t('header.problems')), problems ? React.createElement('span', { className: "cr-side__count",}, React.createElement(Counter, { value: problems, tone: "danger",} )) : null)
          )
        )
        , React.createElement('div', { className: "cr-side__foot",}
          , React.createElement('button', { type: "button", className: 'cr-side__item cr-side__item--two' + (refreshing ? ' is-busy' : ''), 'aria-busy': refreshing || undefined,
            'data-tip': tip(L.t('header.refresh') + ' · ' + times), 'aria-label': L.t('header.refresh') + ' · ' + times, onClick: refreshing ? undefined : onRefresh,}
            , React.createElement('span', { className: "cr-side__icon cr-side__spin" ,}, React.createElement(Icon, { name: "refresh", size: "xl",} ))
            , React.createElement('span', { className: "cr-side__text",}, React.createElement('span', { className: "cr-side__label",}, L.t('header.refresh'))
              , React.createElement('span', { className: "cr-side__sub",}, payAsOf ? L.t('nav.times', { jira: asOf, pay: payAsOf }) : L.t('nav.timesJira', { jira: asOf }))))
          , React.createElement('button', { type: "button", className: "cr-side__item cr-side__item--two cr-side__me"  , 'aria-pressed': !!settingsOpen, 'data-tip': tip(L.t('settings.title')),
            'aria-label': (you ? you.name : L.t('nav.who')) + ' · ' + L.t('settings.title'), onClick: done(onSettings),}
            , React.createElement('span', { className: "cr-side__icon",}, React.createElement(Avatar, { person: you || { name: L.t('nav.who'), short: '?' }, size: "m",} ))
            , React.createElement('span', { className: "cr-side__text",}, React.createElement('span', { className: "cr-side__label",}, you ? you.name : L.t('nav.who'))
              , React.createElement('span', { className: "cr-side__sub",}, L.t('settings.title')))
            , React.createElement('span', { className: "cr-side__end",}, React.createElement(Icon, { name: "gear", size: "l",} )))
        )
      )
    )
  );
}


/**
 * The page's top bar, the same on every view: where you are, the filters behind one button, the view's own controls.
 *
 * @remarks
 * Every page reads top to bottom the same way (the PO, 4 Dec 2026): this bar - then the summary (earned value, money
 * by month, totals; «Сводка» shows or hides it) - then the chart or the table. Apple HIG (Toolbars: a title, then the
 * few controls people use most; Popovers for options shown on demand) and Material 3 (top app bar; filter chips show
 * what is applied and remove it in one click):
 * - left: the view's name (`title`) - on every view, the Project view too: which projects it shows is chosen in
 *   «Фильтры» like everywhere else, so there is one place to choose (the PO, 4 Dec 2026)
 * - «Фильтры» with the number applied: it opens a popover under it (FilterPanel) - Проект, Человек, Статус as menus with
 *   checkboxes (MultiSelect: several at once, none means all; Material 3 menus with checkboxes), «Только проблемы»,
 *   «Только оплаты», «Только со сроком» (projects run to dates, not ongoing work), how many projects the setup hides; «Сбросить» and «Готово». Esc, «Готово» or a click outside
 *   close it; every change applies at once
 * - each chosen value as a chip beside the button («Granat», «Dialog — Agents», «Только проблемы»): a click removes it;
 *   short of room the chip row scrolls sideways inside the bar (Material 3 chips), so the bar never takes a second line
 * - the narrow layout (below 1180 px) shows «Сводка» and «Сравнить» as icons with their names in tooltips (Apple HIG,
 *   Toolbars: fewer labels when space is short)
 * - right: the view's own controls (`tools`: «Финансы»' period), «Сводка» (`summary`, `onSummary(open)`; absent on a view
 *   with no summary), the zoom (`zoom`, `onZoom`; `showZoom` false where there is no timeline), «Сравнить»
 *   (`comparing`, `onCompare()`), and the view's main action last (`action`: «Добавить закупку»)
 *
 * Props also: `data` (for the choices), `filters` (`{project: id[], person: id[], status: ('todo' | 'progress' |
 * 'blocked' | 'done')[], onlyProblems, onlyPayments, onlyDated}`; an empty list keeps all),
 * `onFilters(next)`, `showPayments` (false where «Только оплаты» means nothing), `showPlan` (false on «Закупки» and
 * «Финансы»: no status, problems, zoom or compare), `showPerson` (false on «Финансы»), `hidden` and `onHidden()`
 * («Скрыто проектов: N» in the panel opens the projects' setup, so a hidden project never disappears silently).
 *
 * Used in: GanttApp, the top row beside the side menu.
 */
/** The project filter's value for the procurements no project takes (FilterBar `showShared`). */
const SHARED = 'shared';

function FilterBar({ data, title, filters, onFilters, zoom, onZoom, comparing, onCompare, showZoom, showPayments, showPlan, showPerson, showShared, hidden, onHidden, summary, onSummary, tools, action }) {
  const L = useI18n();
  const set = (k) => (v) => onFilters(Object.assign({}, filters, { [k]: v }));
  const projects = NS.GanttView.byPriority(data.projects);
  const plan = showPlan !== false;
  const [open, setOpen] = React.useState(false);
  const btnRef = React.useRef(null);
  const name = (list, id) => (list.find((x) => x.id === id) || { name: id }).name;
  const people = NS.GanttRules.assigned(data);
  const STATUSES = ['todo', 'progress', 'blocked', 'done'];
  const list = (k) => NS.GanttView.chosen(filters[k]) || [];
  // what is applied, as chips: one per chosen value, each removes itself
  const chips = [];
  const chipsOf = (k, label) => list(k).forEach((v) => chips.push({ key: k + ':' + v, label: label(v), clear: () => set(k)(list(k).filter((x) => x !== v)) }));
  chipsOf('project', (v) => (v === SHARED ? L.t('cost.shared') : name(projects, v)));
  if (showPerson !== false) chipsOf('person', (v) => name(people, v));
  if (plan) chipsOf('status', (v) => L.t('filter.' + v));
  if (plan && filters.onlyProblems) chips.push({ key: 'problems', label: L.t('filter.onlyProblems'), clear: () => set('onlyProblems')(false) });
  if (plan && showPayments !== false && filters.onlyPayments) chips.push({ key: 'payments', label: L.t('filter.onlyPayments'), clear: () => set('onlyPayments')(false) });
  if (plan && filters.onlyDated) chips.push({ key: 'dated', label: L.t('filter.onlyDated'), clear: () => set('onlyDated')(false) });
  const reset = () => onFilters(Object.assign({}, filters, { project: [], person: [], status: [], onlyProblems: false, onlyPayments: false, onlyDated: false }));
  const zooms = ['day', 'week', 'month', 'quarter'].map((v) => ({ value: v, label: L.t('zoom.' + v) }));
  return (
    React.createElement('div', { className: "cr-filters", role: "toolbar", 'aria-label': L.t('filter.toolbar'),}
      , React.createElement('h1', { className: "cr-filters__title",}, title)
      , React.createElement('span', { className: "cr-filters__btn", ref: btnRef,}
        , React.createElement(Button, { kind: "secondary", icon: "filter", pressed: open, onClick: () => setOpen((o) => !o),}
          , L.t('filter.button'), chips.length ? React.createElement(Counter, { value: chips.length, tone: "neutral",} ) : null)
      )
      , chips.length ? React.createElement('span', { className: "cr-filters__chips",}, chips.map((c) => React.createElement(FilterChip, { key: c.key, label: c.label, checked: true, onChange: c.clear,} ))) : null
      , React.createElement('span', { className: "cr-filters__gap",} )
      , tools || null
      , onSummary ? React.createElement(Button, { kind: "ghost", icon: "layers", pressed: !!summary, onClick: () => onSummary(!summary), compact: "narrow", title: L.t('filter.summary'),}, L.t('filter.summary')) : null
      , showZoom === false || !plan ? null : React.createElement(Select, { label: L.t('zoom.label'), value: zoom, onChange: onZoom, options: zooms,} )
      , plan ? React.createElement(Button, { kind: "secondary", icon: "compare", pressed: comparing, onClick: onCompare, compact: true, title: L.t('compare.button'),}, L.t('compare.button')) : null
      , action || null
      , open ? (
        React.createElement(FilterPanel, { anchor: btnRef, onClose: () => setOpen(false), onReset: chips.length ? reset : null,}
          , React.createElement(MultiSelect, { label: L.t('filter.project'), values: list('project'), onChange: set('project'), allLabel: L.t('filter.allProjects'),
            options: (showShared ? [{ value: SHARED, label: L.t('cost.shared') }] : []).concat(projects.map((p) => ({ value: p.id, label: p.name }))),} )
          , showPerson !== false ? React.createElement(MultiSelect, { label: L.t('filter.person'), values: list('person'), onChange: set('person'), allLabel: L.t('filter.everyone'),
            options: people.map((p) => ({ value: p.id, label: p.name })),} ) : null
          , plan ? React.createElement(MultiSelect, { label: L.t('filter.status'), values: list('status'), onChange: set('status'), allLabel: L.t('filter.anyStatus'),
            options: STATUSES.map((v) => ({ value: v, label: L.t('filter.' + v) })),} ) : null
          , plan ? React.createElement('span', { className: "cr-filterpanel__chips",}
            , React.createElement(FilterChip, { label: L.t('filter.onlyProblems'), icon: "alert", checked: filters.onlyProblems, onChange: set('onlyProblems'),} )
            , showPayments !== false ? React.createElement(FilterChip, { label: L.t('filter.onlyPayments'), checked: !!filters.onlyPayments, onChange: set('onlyPayments'),} ) : null
            , React.createElement(FilterChip, { label: L.t('filter.onlyDated'), checked: !!filters.onlyDated, onChange: set('onlyDated'),} )
          ) : null
          , hidden ? React.createElement('button', { type: "button", className: "cr-inlinelink cr-filterpanel__hidden" , onClick: () => { setOpen(false); onHidden(); },}
            , React.createElement(Icon, { name: "eyeOff", size: "m",} ), L.t('filter.hidden', { n: hidden })) : null
        )) : null
    )
  );
}

// @nocard - shown in FilterBar's card, open
/**
 * The filters' popover under «Фильтры»: the filter controls in one column, «Сбросить» and «Готово» at its foot.
 *
 * @remarks
 * Props: `anchor` (a ref of what opened it), `onClose`, `onReset` (absent - nothing to reset), `children`. A non-modal
 * popover (Apple HIG, Popovers; WAI-ARIA dialog, not modal): placed against the window under its button (usePlaced),
 * the focus goes into it on opening and back to the button on closing; Esc, «Готово» or a click outside close it -
 * a click inside a select's list (drawn over everything) does not.
 */
function FilterPanel({ anchor, onClose, onReset, children }) {
  const L = useI18n();
  const ref = React.useRef(null);
  const pos = usePlaced(true, anchor, ref, { gap: 'sp-6' });
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    const back = anchor.current && anchor.current.querySelector('button');
    const first = ref.current && ref.current.querySelector('button');
    if (first) first.focus();
    const away = (e) => {
      if (ref.current && ref.current.contains(e.target)) return;
      if (anchor.current && anchor.current.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.cr-select__list')) return;
      close.current();
    };
    const key = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close.current(); if (back) back.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, []);
  return (
    React.createElement('div', { className: 'cr-filterpanel' + (pos ? ' is-placed' : ''), ref: ref, style: pos || undefined, role: "dialog", 'aria-modal': "false", 'aria-label': L.t('filter.toolbar'),}
      , React.createElement('div', { className: "cr-filterpanel__body",}, children)
      , React.createElement('div', { className: "cr-filterpanel__foot",}
        , onReset ? React.createElement(Button, { kind: "ghost", onClick: onReset,}, L.t('filter.reset')) : React.createElement('span', null )
        , React.createElement(Button, { kind: "primary", onClick: onClose,}, L.t('filter.done'))
      )
    )
  );
}

/**
 * The bar shown while comparing: the compared day or an approved baseline, a slider that steps the day, what changed.
 *
 * @remarks
 * Props: `date` (ISO), `min` (the day Jira's history starts), `max` (today), `onDate(iso)`, `counts`
 * (`{later, earlier, added, closed}`), `onClose()`, `baselines` (`[{id, name, at, by}]`: the plans the PM approved -
 * PMBOK's schedule baseline), `onFix()` (opens the window that fixes today's plan as a new baseline; absent - the
 * page cannot save, no button). Days before `min` cannot be chosen: there is no history to rebuild them.
 * The day is stepped with ‹ › (a day each), dragged on the slider, or set by a baseline from «Базовый план» (its name
 * then shows as chosen while the day is its day); no browser date picker, so the day reads the same in every browser
 * and language. A baseline from before the history starts is not offered: it cannot be rebuilt.
 *
 * Used in: GanttApp, under the filter bar, while «Сравнить» is on.
 */
function CompareBar({ date, min, max, onDate, counts, onClose, baselines, onFix }) {
  const L = useI18n();
  const D = NS.GanttDates;
  const a = D.dayNum(min), b = D.dayNum(max), n = D.dayNum(date);
  // a baseline older than the history cannot be rebuilt: it is not offered (BaselineDialog still lists it)
  const list = (baselines || []).filter((x) => D.dayNum(x.at.slice(0, 10)) >= a).sort((x, y) => (x.at < y.at ? 1 : -1));
  const chosen = list.find((x) => x.at.slice(0, 10) === date);
  return (
    React.createElement('div', { className: "cr-compare", role: "region", 'aria-label': L.t('compare.region'),}
      , React.createElement('span', { className: "cr-compare__with",}, L.t('compare.with'))
      , list.length ? React.createElement(Select, { label: L.t('compare.baseline'), value: chosen ? chosen.id : '', onChange: (id) => { const x = list.find((y) => y.id === id); if (x) onDate(x.at.slice(0, 10)); },
        options: [{ value: '', label: L.t('compare.aDay') }].concat(list.map((x) => ({ value: x.id, label: x.name + ' · ' + L.fmtDate(x.at.slice(0, 10), { short: true }) }))),} ) : null
      , React.createElement('span', { className: "cr-compare__date",}
        , React.createElement(IconButton, { icon: "chevronLeft", label: L.t('compare.dayBack'), disabled: n <= a, onClick: () => onDate(D.isoOf(n - 1)),} )
        , React.createElement('span', { className: "cr-compare__day",}, L.fmtDate(date, { year: true }))
        , React.createElement(IconButton, { icon: "chevronRight", label: L.t('compare.dayOn'), disabled: n >= b, onClick: () => onDate(D.isoOf(n + 1)),} )
      )
      , React.createElement('input', { className: "cr-compare__slider", type: "range", min: a, max: b, step: "1", value: n,
        onChange: (e) => onDate(D.isoOf(Number(e.target.value))), 'aria-label': L.t('compare.slider'), 'aria-valuetext': L.fmtDate(date),} )
      , React.createElement('span', { className: "cr-compare__counts",}
        , React.createElement(Tag, { tone: "moved",}, counts.later, " " , L.t('compare.later')), React.createElement(Tag, { tone: "earlier",}, counts.earlier, " " , L.t('compare.earlier'))
        , React.createElement(Tag, { tone: "new",}, counts.added, " " , L.t('compare.new')), React.createElement(Tag, { tone: "closed",}, counts.closed, " " , L.t('compare.closed'))
      )
      , React.createElement('span', { className: "cr-compare__note",}, L.t('compare.historyFrom', { date: L.fmtDate(min, { short: true }) }))
      , onFix ? React.createElement(Button, { kind: "secondary", icon: "flag", onClick: onFix, title: L.t('baseline.fixTip'),}, L.t('baseline.fix')) : null
      , React.createElement(IconButton, { icon: "close", label: L.t('compare.stop'), onClick: onClose,} )
    )
  );
}

/**
 * Fixing today's plan as an approved baseline, in a window: its name, the moment, who and why.
 *
 * @remarks
 * Props: `data` (its `baselines`, listed under the form), `onClose`, `edit` (the host's `{people, author, onAuthor,
 * onSave(baseline, change)}`; `change.action` baseline.add). A baseline is a name and a moment: the plan at that moment
 * is rebuilt from Jira's change history whenever it is compared, so nothing of the plan is copied. PMBOK 8: the
 * schedule baseline is the approved plan, changed only through change control - so a baseline is added, never edited
 * here.
 *
 * The window (Dialog, 720 px): «Базовый план» - Название (required: «Подписан договор», «План на январь»), Момент
 * (today's plan, now); «Изменение»; the baselines already fixed, newest first, with who fixed them. The foot: «Отмена»,
 * «Зафиксировать». A save closes the window and opens the comparison with it.
 *
 * States: fresh, invalid, saving, failed.
 *
 * Used in: GanttApp, from «Зафиксировать план» in the compare bar (`baseline=1`).
 */
function BaselineDialog({ data, onClose, onSaved, edit }) {
  const L = useI18n();
  const [name, setName] = React.useState('');
  const form = useEditForm((comment) => Object.assign({ name: name.trim() ? null : 'baseline.err.name' }, commentErrors(comment, edit.author)));
  const e = (k) => { const x = form.err(k); return x ? L.t(x) : null; };
  const save = () => {
    const next = { id: null, name: name.trim(), at: data.today + 'T' + new Date().toTimeString().slice(0, 5) };
    return edit.onSave(next, { action: 'baseline.add', summary: L.t('log.baseline.add', { name: next.name, date: L.fmtDate(data.today, { short: true, year: true }) }), comment: form.comment.trim() })
      .then((saved) => onSaved(saved || next));
  };
  const submit = form.submit(save, L);
  const who = (id) => (data.people.find((p) => p.id === id) || {}).name || id;
  const list = (data.baselines || []).slice().sort((x, y) => (x.at < y.at ? 1 : -1));
  return (
    React.createElement(Dialog, { title: L.t('baseline.title'), onClose: form.saving ? () => {} : onClose,
      foot: React.createElement(EditFoot, { form: form, submitLabel: L.t('baseline.save'), submitIcon: "flag", onSubmit: submit, onCancel: onClose,} ),}
      , React.createElement('form', { className: "cr-editform", ref: form.ref, noValidate: true, onSubmit: submit,}
        , React.createElement('p', { className: "cr-prefs__lead",}, L.t('baseline.lead'))
        , React.createElement(PrefGroup, { title: L.t('baseline.g'),}
          , React.createElement(Pref, { name: L.t('baseline.name'), hint: L.t('baseline.nameHint'), error: e('name'), field: true,}
            , (a) => React.createElement(TextInput, { ...a, value: name, onChange: setName, onBlur: form.leave('name'), readOnly: form.saving, maxLength: 80,} )
          )
          , React.createElement(ReadRow, { name: L.t('baseline.at'),}, L.t('baseline.now', { date: L.fmtDate(data.today, { year: true }) }))
        )
        , React.createElement(ChangeGroup, { form: form, edit: edit,} )
        , React.createElement(PrefGroup, { title: L.t('baseline.list'), empty: list.length ? null : L.t('baseline.none'),}
          , list.map((x) => React.createElement(ReadRow, { key: x.id, name: x.name, hint: who(x.by),}, L.fmtDate(x.at.slice(0, 10), { short: true, year: true })))
        )
      )
    )
  );
}

// @nocard - shown in ItemDialog's and ProblemsDialog's cards
/**
 * A card of rows that open something: linked items, sub-tasks, problems. Each row is one button across the card.
 *
 * @remarks
 * Props: `title` (the group's heading), `children` (`cr-listrow` buttons). The card is PrefGroup's, so it lines up with
 * the cards of fields above and below it.
 *
 * Used in: ItemDialog, ProblemsDialog.
 */
function ListGroup({ title, children }) {
  return (
    React.createElement('section', { className: "cr-prefgroup",}
      , title ? React.createElement('h3', { className: "cr-prefgroup__title",}, title) : null
      , React.createElement('div', { className: "cr-prefs cr-prefs--list" ,}, children)
    )
  );
}

// @nocard - shown in ItemDialog's and PaymentDialog's cards
/** The problems of one record, red, above its cards: «Срок позже вехи. …». */
function WarnList({ data, warnings }) {
  const L = useI18n();
  if (!warnings.length) return null;
  return React.createElement('ul', { className: "cr-item__warns",}, warnings.map((w) => React.createElement('li', { key: w.id,}, React.createElement(Icon, { name: "alert", size: "m",} ), React.createElement('span', null, React.createElement('b', null, L.t('rule.' + w.rule), "."), " " , NS.GanttRules.warningText(data, w, L)))));
}

/**
 * The foot of a window whose one action is Jira: «Открыть в Jira» in the main place on the right. A window with its own
 * main action («Оплачено») puts it on the left as a secondary button instead - one main action per window (Material).
 */
function jiraFoot(L, href) {
  return React.createElement(React.Fragment, null, React.createElement('span', { className: "cr-dialog__gap",} ), React.createElement(Button, { kind: "primary", icon: "external", href: href,}, L.t('item.openJira')));
}

/**
 * Everything about one item in a window: status, people, dates, hours, links, problems, sub-tasks and the history of
 * its dates, with «Открыть в Jira».
 *
 * @remarks
 * Props: `data`, `itemKey`, `warnings` (all of them; the item's own are picked here), `onOpen(key)` (a linked item:
 * the window shows it in place), `onClose`.
 *
 * The window (Dialog, 720 px, no parts list), titled with the item's name and its status; under the title its key,
 * its type and a blocked note. Cards of rows, the value in the field column (the Settings pattern):
 * - its problems, if any (red lines)
 * - «Задача»: Проект, Веха or Родитель (a link), Исполнитель, Начало, Срок (with which dates the chart uses when it
 *   has none of its own), Отпуск (its person's time off within its dates, with the calendar's words: «Michael G.: 4 янв
 *   – 8 янв · Vacation»), Часы (spent of the estimate)
 * - a milestone, or a story or task with its sub-tasks: its earned value (EvmCard, compact: PV, EV, AC, SPI, CPI,
 *   EAC of the whole estimate, done %) in place of «Часы», so its hours are said once
 * - a milestone: «Переносы вехи» - first due date, current one, how many times it moved
 * - «Блокируют» / «Блокирует», «Задачи» or «Подзадачи»: rows that open the item
 * - «История дат»: when, which date from → to, who
 * The window only reads; the one way to change anything is «Открыть в Jira», in the foot.
 *
 * Used in: GanttApp, opened by clicking a bar, a milestone, a key or a linked item (`item=` its key).
 */
function ItemDialog({ data, itemKey, warnings, onOpen, onClose }) {
  const L = useI18n();
  const R = NS.GanttRules;
  const it = data.byKey[itemKey];
  if (!it) return null;
  const person = (id) => data.people.find((p) => p.id === id);
  const project = data.projects.find((p) => p.id === it.project);
  // where it stands on the timeline, and its person's time off inside that span (the shared calendar)
  const place = R.placeOf(data, it);
  // a milestone's, or a story's or task's with its sub-tasks, earned value; it replaces the «Часы» row (one place for the hours)
  const evmOf = it.type === 'subtask' || it.loe ? null : R.evm(data, it.type === 'epic' ? { epic: it.key } : { key: it.key });
  const away = it.assignee && person(it.assignee) && place ? R.timeOffIn(data, it.assignee, place.start, place.due) : [];
  const parent = it.parent && data.byKey[it.parent];
  const prog = R.progress(data, it);
  const blockedBy = NS.GanttIndex.of(data).blockersOf(it.key);
  const blocks = it.blocks.map((k) => data.byKey[k]).filter(Boolean);
  const subs = R.kids(data, it.key);
  const mm = it.type === 'epic' && !it.loe ? R.milestoneMoves(it) : null;
  const typeName = L.t(it.type === 'epic' ? (it.loe ? 'item.epicLoe' : 'item.epicMilestone') : 'item.' + it.type);
  const short = (d) => L.fmtDate(d, { short: true });
  const link = (x) => (
    React.createElement('button', { key: x.key, type: "button", className: "cr-listrow", onClick: () => onOpen(x.key),}
      , React.createElement('span', { className: "cr-row__key",}, x.key), React.createElement('span', { className: "cr-listrow__name",}, x.title), React.createElement(StatusPill, { status: x.status,} )));
  const title = React.createElement('span', { className: "cr-dialog__titleline",}, React.createElement('span', null, it.title), React.createElement(StatusPill, { status: it.status,} ));
  return (
    React.createElement(Dialog, { title: title, onClose: onClose, foot: jiraFoot(L, data.jiraBase + it.key),}
      , React.createElement('p', { className: "cr-prefs__lead",}, React.createElement('span', { className: "cr-row__key",}, it.key), " · "  , typeName, it.blockedNote ? ' · ' + it.blockedNote : '')
      , React.createElement(WarnList, { data: data, warnings: warnings.filter((w) => w.key === it.key),} )
      , React.createElement(PrefGroup, { title: L.t('item.g.main'),}
        , React.createElement(ReadRow, { name: L.t('item.project'),}, project.name)
        , parent ? React.createElement(ReadRow, { name: L.t(it.type === 'subtask' ? 'item.parent' : 'item.milestone'),}
          , React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => onOpen(parent.key),}, parent.key, " " , parent.title)) : null
        , React.createElement(ReadRow, { name: L.t('item.assignee'),}, person(it.assignee) ? person(it.assignee).name : L.t('item.noAssignee'))
        , React.createElement(ReadRow, { name: L.t('item.start'),}, L.fmtDate(it.start, { year: true }))
        , React.createElement(ReadRow, { name: L.t('item.due'), hint: place && place.from !== 'own' ? L.t('item.placedOn', { what: L.t('grid.inherited.' + place.from) }) : null,}, L.fmtDate(it.due, { year: true }))
        , away.length ? React.createElement(ReadRow, { name: L.t('item.timeOff'),}, React.createElement('span', { className: "cr-pref__lines",}, away.map((t, k) => React.createElement('span', { key: k,}, L.t('item.timeOffLine', { name: person(it.assignee).name,
          dates: (t.from === t.to ? short(t.from) : short(t.from) + ' – ' + short(t.to)) + (t.hours ? ', ' + L.fmtHours(t.hours) : ''), note: t.note || L.t('grid.timeOff') }))))) : null
        , it.loe || evmOf ? null : React.createElement(ReadRow, { name: L.t('item.hours'),}, prog ? L.t('item.hoursOf', { spent: L.fmtHours(prog.spent), est: L.fmtHours(prog.est), pct: Math.round(prog.ratio * 100) }) : L.t('item.noEstimate'))
      )
      /* earned value of a milestone, or of a story or task with its sub-tasks: the same figures as the views' cards */
      , evmOf ? React.createElement(NS.EvmCard, { evm: evmOf, title: it.type === 'epic' ? L.t('evm.ofMilestone') : L.t('evm.ofItem'), today: data.today, compact: true,} ) : null
      , mm ? (
        React.createElement(PrefGroup, { title: L.t('item.moves'),}
          , React.createElement(ReadRow, { name: L.t('item.mm.first'),}, L.fmtDate(mm.first, { year: true }))
          , React.createElement(ReadRow, { name: L.t('item.mm.now'),}, L.fmtDate(mm.current, { year: true }))
          , React.createElement(ReadRow, { name: L.t('item.mm.count'),}, mm.moves ? L.t('item.mm.times', { n: mm.moves }) : L.t('item.mm.never'))
        )) : null
      , blockedBy.length ? React.createElement(ListGroup, { title: L.t('item.blockedBy'),}, blockedBy.map(link)) : null
      , blocks.length ? React.createElement(ListGroup, { title: L.t('item.blocks'),}, blocks.map(link)) : null
      , subs.length ? React.createElement(ListGroup, { title: L.t(it.type === 'epic' ? 'item.items' : 'item.subtasks'),}, subs.map(link)) : null
      , React.createElement(PrefGroup, { title: L.t('item.history'), empty: it.history.length ? null : L.t('item.noHistory', { date: short(it.created < data.historyStart ? data.historyStart : it.created) }),}
        , it.history.slice().reverse().map((h, i) => (
          React.createElement(ReadRow, { key: i, name: short(h.at), hint: person(h.by) ? person(h.by).name : h.by,}
            , React.createElement('span', null, L.t('field.' + h.field), " " , React.createElement('span', { className: "cr-num",}, short(h.from), " → "  , short(h.to))))))
      )
    )
  );
}

/**
 * Every problem the filters leave, in a window, grouped by rule; a row opens its item, payment or person.
 *
 * @remarks
 * Props: `warnings`, `data`, `onGo(warning)` (closes this window and opens what the row names), `onClose`, `only`
 * (one rule: the window lists only its problems, says so, and `onAll` widens it back; the overdue card of the Payments
 * view opens it on `payOverdue`). A row names the item, the project and what is wrong; a load problem names the
 * person and the week, and goes to the People view.
 *
 * Used in: GanttApp, opened by «Проблемы» in the side menu (`problems=1`). Payment problems open their payment.
 */
function ProblemsDialog({ warnings, data, onGo, onClose, only, onAll }) {
  const L = useI18n();
  const groups = {};
  const shown = only ? warnings.filter((w) => w.rule === only) : warnings;
  shown.forEach((w) => { (groups[w.rule] = groups[w.rule] || []).push(w); });
  const order = PROBLEM_RULES.filter((r) => groups[r]);
  return (
    React.createElement(Dialog, { title: React.createElement('span', { className: "cr-dialog__titleline",}, React.createElement('span', null, L.t('problems.title')), React.createElement(Counter, { value: shown.length, tone: "danger",} )), onClose: onClose,}
      , only ? React.createElement('p', { className: "cr-prefs__lead",}, L.t('problems.only', { rule: L.t('rule.' + only) }), " · "  , React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: onAll,}, L.t('problems.all'))) : null
      , !shown.length ? React.createElement('p', { className: "cr-prefs__lead",}, L.t('problems.none')) : null
      , order.map((r) => (
        React.createElement(ListGroup, { key: r, title: React.createElement('span', null, L.t('rule.' + r), " " , React.createElement('span', { className: "cr-problems__n",}, groups[r].length)),}
          , groups[r].map((w) => {
            const it = w.key && data.byKey[w.key];
            const pay = w.payment && NS.GanttPay.byKey(data, w.payment);
            const proj = data.projects.find((p) => p.id === (w.project || (it && it.project)));
            return (
              React.createElement('button', { key: w.id, type: "button", className: "cr-listrow cr-listrow--two" , onClick: () => onGo(w),}
                , React.createElement('span', { className: "cr-listrow__head",}, it ? React.createElement('span', { className: "cr-row__key",}, it.key) : pay ? null : React.createElement(Icon, { name: "person", size: "m",} ), React.createElement('span', { className: "cr-listrow__name",}, pay ? pay.title : it ? it.title : data.people.find((p) => p.id === w.person).name), proj ? React.createElement('span', { className: "cr-listrow__aside",}, proj.name) : null)
                , React.createElement('span', { className: "cr-listrow__problem",}, NS.GanttRules.warningText(data, w, L))
              )
            );
          })
        )
      ))
    )
  );
}

/**
 * Every date change in a period as a table: when, which item, which date, from, to, by how much, who.
 *
 * @remarks
 * Props: `rows` (from `GanttRules.changes`), `data`, `onOpen(key)`, `from`, `to` (the period, ISO). Newest first.
 *
 * States: newest first; a removed date shows «убран».
 *
 * Used in: The Changes view.
 */
function ChangesList({ rows, data, onOpen, from, to }) {
  const L = useI18n();
  const D = NS.GanttDates;
  const person = (id) => data.people.find((p) => p.id === id);
  const proj = (id) => data.projects.find((p) => p.id === id);
  return (
    React.createElement('div', { className: "cr-changes",}
      , React.createElement('p', { className: "cr-changes__period",}, L.t('changes.period', { n: L.plural(rows.length, { ru: ['изменение дат', 'изменения дат', 'изменений дат'], en: ['date change', 'date changes'] }), from: L.fmtDate(from, { short: true }), to: L.fmtDate(to, { short: true }) }))
      , React.createElement('table', { className: "cr-table",}
        , React.createElement('thead', null, React.createElement('tr', null, ['when', 'item', 'project', 'date', 'from', 'to', 'shift', 'who'].map((c) => React.createElement('th', { key: c,}, L.t('changes.' + c)))))
        , React.createElement('tbody', null
          , rows.map((r, i) => {
            const s = NS.GanttRules.shift(r.from, r.to);
            return (
              React.createElement('tr', { key: i,}
                , React.createElement('td', { className: "cr-num",}, L.fmtDate(r.at, { short: true }))
                , React.createElement('td', null, React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => onOpen(r.key),}, React.createElement('span', { className: "cr-row__key",}, r.key), r.title))
                , React.createElement('td', null, proj(r.project).name)
                , React.createElement('td', null, L.t('field.' + r.field))
                , React.createElement('td', { className: "cr-num",}, L.fmtDate(r.from))
                , React.createElement('td', { className: "cr-num",}, L.fmtDate(r.to))
                , React.createElement('td', { className: "cr-num",}, s == null ? React.createElement(Tag, { tone: "moved",}, L.t('changes.removed')) : React.createElement(Tag, { tone: s > 0 ? 'moved' : 'earlier',}, L.fmtShift(s)))
                , React.createElement('td', null, person(r.by) ? person(r.by).name : r.by)
              )
            );
          })
        )
      )
    )
  );
}

/**
 * The payments the chart cannot place, in a window: grouped by why (no CR project in Jira; no date at all).
 *
 * @remarks
 * Props: `data` (its `unplaced`), `onClose`. A card per reason, a row per payment: what it was filed under (the
 * client's name) with its title under it, and in the field column the date by contract or «нет даты», the amount and
 * what came already. Read only: a project or a date is entered in the database (from Alexey's or the PO's words), and
 * the payment then moves onto the chart.
 *
 * Used in: GanttApp over the Payments view, from the line under the month table (address `unplaced=1`).
 */
function UnplacedDialog({ data, onClose }) {
  const L = useI18n();
  const list = data.unplaced || [];
  const groups = ['noProject', 'noDate'].map((reason) => ({ reason, rows: list.filter((u) => u.reason === reason) })).filter((g) => g.rows.length);
  const money = (v, c) => L.fmtMoney(v, c, { exact: true });
  return (
    React.createElement(Dialog, { title: L.t('pay.unplacedTitle'), onClose: onClose,}
      , groups.map((g) => (
        React.createElement(PrefGroup, { key: g.reason, title: L.t('pay.unplaced.' + g.reason),}
          , g.rows.map((u) => {
            const got = (u.received || []).reduce((a, r) => a + r.amount, 0);
            return (
              React.createElement(ReadRow, { key: u.id, name: u.label, hint: u.title,}
                , React.createElement('span', { className: "cr-pref__lines",}
                  , React.createElement('span', { className: "cr-num",}, (u.dueByContract ? L.fmtDate(u.dueByContract, { short: true, year: true }) : L.t('pay.unplaced.noDateCell')) + ' · ' + money(u.amount, u.currency))
                  , got ? React.createElement('span', { className: "cr-pref__note",}, L.t('pay.unplaced.got', { sum: money(got, u.currency) })) : null
                )
              ));
          })
        )))
      , !groups.length ? React.createElement('p', { className: "cr-prefs__lead",}, L.t('pay.unplaced.none')) : null
    )
  );
}

// whether windows open over the whole page: the last choice, kept while the page is open
let dialogFull = false;
/**
 * A modal window over the page: a scrim, a left list of its parts, the open part's title and a scrolling body.
 *
 * @remarks
 * Props: `title` (the open part's name, the window's accessible name), `label` (the part list's name for readers),
 * `nav` (`[{value, label, icon}]`; none - a window without the list, 720 px wide and as tall as it needs, up to the
 * screen), `value`, `onNav(value)`, `onClose`, `foot` (the window's buttons, in a bar under the scrolling body: a
 * removal on the left, «Отмена» and the main action on the right), `wide` (a window without the list made for a
 * table of many columns: 1080 px instead of 720; the table still scrolls sideways when the screen is narrower), `children`.
 * The system-settings pattern: the window is centred, 880 × up to 640 px, the list 208 px on the left, a part's rows
 * in grouped cards on the right. Esc, ✕ and a click on the scrim close it; opening puts the focus on the window (its
 * title is read; Tab then reaches the list) and closing returns it to what opened the window; Tab stays inside while it is open. Below 720 px the
 * list becomes a row of buttons over the body.
 *
 * «На весь экран» (⤢, beside ✕) opens the window over the whole page and back («Обычный размер»): the body then lays its
 * cards out in as many columns as fit (each at least 520 px; the lead line, the problems and a form's own frame
 * across all of them), so a wide screen shows more at once instead of wider rows. The choice is kept while the page is
 * open: the next window opens the same way. Below 720 px a window already takes the screen, and the button is not drawn.
 *
 * States: open (one part chosen), full screen.
 *
 * Used in: SettingsDialog, CostDialog, PaymentDialog, the setup of projects and people (`wide`).
 */
function Dialog({ title, label, nav, value, onNav, onClose, foot, wide, children }) {
  const L = useI18n();
  const ref = React.useRef(null);
  const [full, setFull] = React.useState(dialogFull);
  const toggleFull = () => setFull((f) => { dialogFull = !f; return !f; });
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    const opener = document.activeElement;
    if (ref.current) ref.current.focus({ preventScroll: true });
    const key = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll('button, input, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true }); };
  }, []);
  return (
    React.createElement('div', { className: 'cr-dialog-layer' + (full ? ' is-full' : ''),}
      , React.createElement('div', { className: "cr-scrim", onClick: () => closeRef.current(),} )
      , React.createElement('div', { className: 'cr-dialog' + (nav ? '' : ' cr-dialog--single') + (wide ? ' cr-dialog--wide' : '') + (full ? ' is-full' : ''), role: "dialog", 'aria-modal': "true", 'aria-labelledby': "cr-dialog-title", ref: ref, tabIndex: -1,}
        , nav ? React.createElement('nav', { className: "cr-dialog__nav", 'aria-label': label,}, nav.map((x) => (
          React.createElement('button', { key: x.value, type: "button", className: "cr-dialog__item", 'aria-current': x.value === value ? 'page' : undefined, onClick: () => onNav(x.value),}
            , React.createElement(Icon, { name: x.icon, size: "l",} ), React.createElement('span', null, x.label))))) : null
        , React.createElement('div', { className: "cr-dialog__main",}
          , React.createElement('div', { className: "cr-dialog__head",}, React.createElement('h2', { className: "cr-dialog__title", id: "cr-dialog-title",}, title)
            , React.createElement('span', { className: "cr-dialog__size",}, React.createElement(IconButton, { icon: full ? 'collapse' : 'expand', label: L.t(full ? 'dialog.window' : 'dialog.full'), onClick: toggleFull,} ))
            , React.createElement(IconButton, { icon: "close", label: L.t('panel.close'), onClick: () => closeRef.current(),} ))
          , React.createElement('div', { className: "cr-dialog__body",}, children)
          , foot ? React.createElement('div', { className: "cr-dialog__foot",}, foot) : null
        )
      )
    )
  );
}

/**
 * A list whose rows are moved by their grip.
 *
 * @remarks
 * Arguments: `ids` (the rows in order), `onMove(ids, movedId)` (gets the new order and the row that moved), `nameOf(id)` (for the announcement), `L` (i18n).
 * The grip is dragged with the pointer (an accent line shows where the row lands, its name follows the pointer) or
 * moved one place with ↑ ↓ while it has focus; the new place is announced in a live region.
 *
 * Used in: SettingsDialog, the project and people tables.
 */
function useSortable(ids, onMove, nameOf, L) {
  const listRef = React.useRef(null);
  const [drag, setDrag] = React.useState(null);
  const [said, setSaid] = React.useState('');
  const focusId = React.useRef(null);
  React.useEffect(() => {
    if (!focusId.current || !listRef.current) return;
    const g = listRef.current.querySelector('[data-grip="' + focusId.current + '"]');
    if (g) g.focus();
    focusId.current = null;
  });
  const say = (id, to) => setSaid(L.t('settings.movedTo', { name: nameOf(id), n: to + 1, total: ids.length }));
  const move = (id, to) => {
    const from = ids.indexOf(id);
    if (to < 0 || to >= ids.length || to === from) return;
    const next = ids.slice();
    next.splice(from, 1);
    next.splice(to, 0, id);
    onMove(next, id);
    say(id, to);
  };
  const where = (y) => {
    const rows = [...listRef.current.querySelectorAll('[data-row]')];
    let at = rows.length;
    for (let k = 0; k < rows.length; k++) { const r = rows[k].getBoundingClientRect(); if (y < r.top + r.height / 2) { at = k; break; } }
    const box = listRef.current.getBoundingClientRect();
    const edge = at < rows.length ? rows[at].getBoundingClientRect().top : rows[rows.length - 1].getBoundingClientRect().bottom;
    return { at, line: edge - box.top };
  };
  const grip = (id) => ({
    'data-grip': id,
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.focus();
      e.currentTarget.setPointerCapture(e.pointerId);
      const w = where(e.clientY);
      setDrag({ id, at: w.at, line: w.line, x: e.clientX, y: e.clientY });
    },
    onPointerMove: (e) => { if (!drag || drag.id !== id) return; const w = where(e.clientY); setDrag({ id, at: w.at, line: w.line, x: e.clientX, y: e.clientY }); },
    onPointerUp: () => {
      if (!drag || drag.id !== id) return;
      const from = ids.indexOf(id);
      const to = drag.at > from ? drag.at - 1 : drag.at;
      setDrag(null);
      move(id, to);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e) => {
      const from = ids.indexOf(id);
      const to = e.key === 'ArrowUp' ? from - 1 : e.key === 'ArrowDown' ? from + 1 : null;
      if (to == null) return;
      e.preventDefault();
      focusId.current = id;
      move(id, to);
    },
  });
  const layer = (
    React.createElement(React.Fragment, null
      , drag ? React.createElement('span', { className: "cr-sort__line", style: { top: drag.line }, 'aria-hidden': "true",} ) : null
      , drag ? React.createElement('span', { className: "cr-sort__ghost", style: { left: drag.x, top: drag.y }, 'aria-hidden': "true",}, nameOf(drag.id)) : null
      , React.createElement('span', { className: "cr-vh", 'aria-live': "polite",}, said)
    ));
  return { listRef, grip, dragging: drag && drag.id, layer };
}

// @nocard - shown in ProjectsSetupDialog's and PeopleSetupDialog's cards
/**
 * A long list to switch on and off, reorder and number: a search, «Показано N из M · Все · Ни одного», a head, then
 * one row each - a grip, the switch with the name, then the list's own columns.
 *
 * @remarks
 * Props: `rows` (`[{id, name}]` in the list's order), `off` (a Set of the ids switched off), `onOff(ids)`, `cols`
 * (`[{key, label, tip, field(row, errId)}]` - `tip`: what the column means, an InfoTip in its head), `sort` (from `useSortable`: the grip drags a row, ↑ ↓ on the focused grip
 * move it, the new place said aloud; off while a search narrows the list), `errOf(row)` (a row's error, under its
 * name), `noteOf(row)` (a quiet line under the name: what a draft will do), `detail(row)` (shown under the row when
 * not null: an inline expansion, as Material asks, instead of a window over the window), `wide` (the columns do not fit
 * a narrow window: the table scrolls sideways, the name column keeps 200 px), and the words: `findLabel`, `nameLabel`
 * (the name column's head), `nameTip` (what switching one off does, an InfoTip there), `noMatch`.
 *
 * Used in: ProjectsSetupDialog, PeopleSetupDialog.
 */
function ToggleList({ rows, off, onOff, cols, sort, errOf, noteOf, detail, wide, findLabel, nameLabel, nameTip, noMatch }) {
  const L = useI18n();
  const [q, setQ] = React.useState('');
  const list = rows.filter((x) => !q || x.name.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = rows.length - rows.filter((x) => off.has(x.id)).length;
  return (
    React.createElement('div', { className: "cr-ptable",}
      , React.createElement('div', { className: "cr-ptable__tools",}
        , React.createElement(SearchField, { label: findLabel, value: q, onChange: setQ,} )
        , React.createElement('p', { className: "cr-ptable__count",}, L.t('settings.projectsShown', { n: shown, total: rows.length })
          , ' · ', React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => onOff([]),}, L.t('settings.projectsAll'))
          , ' · ', React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => onOff(rows.map((x) => x.id)),}, L.t('settings.projectsNone')))
      )
      , React.createElement('div', { className: wide ? 'cr-ptable__scroll' : 'cr-ptable__plain',}, React.createElement('div', { className: "cr-ptable__grid",}
      , React.createElement('div', { className: "cr-ptable__head",}, React.createElement('span', { className: "cr-ptable__gripcol",} ), React.createElement('span', { className: "cr-ptable__name",}, nameLabel, nameTip ? React.createElement(InfoTip, { label: nameLabel, text: nameTip,} ) : null)
        , cols.map((c) => React.createElement('span', { key: c.key, className: 'cr-ptable__col cr-ptable__col--' + c.key,}, c.label, c.tip ? React.createElement(InfoTip, { label: c.label, text: c.tip,} ) : null)))
      , React.createElement('ul', { className: "cr-ptable__rows", ref: sort.listRef,}, list.map((x) => {
        const err = errOf(x);
        const note = noteOf ? noteOf(x) : null;
        const more = detail ? detail(x) : null;
        return (
          React.createElement(React.Fragment, { key: x.id,}
          , React.createElement('li', { 'data-row': true, className: 'cr-ptable__row' + (sort.dragging === x.id ? ' is-dragging' : ''),}
            , React.createElement('button', { type: "button", className: "cr-ptable__grip", 'aria-label': L.t('settings.dragOf', { name: x.name }), 'data-tip': L.t('settings.dragOf', { name: x.name }), ...sort.grip(x.id), disabled: !!q,}
              , React.createElement(Icon, { name: "grip", size: "l",} ))
            , React.createElement('div', { className: "cr-ptable__name",}
              , React.createElement(Toggle, { label: x.name, checked: !off.has(x.id), onChange: (on) => onOff(on ? [...off].filter((y) => y !== x.id) : [...off, x.id]),} )
              , err ? React.createElement('span', { className: "cr-ptable__err", id: 'err-' + x.id,}, React.createElement(Icon, { name: "alert", size: "s",} ), err) : null
              , !err && note ? React.createElement('span', { className: "cr-ptable__note",}, note) : null
            )
            , cols.map((c) => React.createElement('span', { key: c.key, className: 'cr-ptable__col cr-ptable__col--' + c.key,}, c.field(x, err ? 'err-' + x.id : undefined))))
          , more ? React.createElement('li', { className: "cr-ptable__detail",}, more) : null
          ));
      })
        , !list.length ? React.createElement('li', { className: "cr-ptable__empty",}, noMatch) : null
        , sort.layer)
      ))
    )
  );
}

/** A list's position by its saved order (anything not in it last). */
const orderAt = (order, id) => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };

/**
 * The projects' setup in a window: which show, their order and priority, empty projects and their money.
 *
 * @remarks
 * Props: `settings` (`GanttSettings` shape), `onSettings(next)`, `onClose`, `data` (the plan as loaded: its projects
 * with their own priority).
 *
 * - A ToggleList made for a long list (30 projects is normal); the column is the priority, 1…100, 100 first. No two
 *   projects share one set here: a number another project has is marked invalid with «Уже у «…»» and not saved.
 *   Projects that share a number in the plan (the priority page's 1…10 scale ties) are never marked - nobody typed it;
 *   they stand by name, and a drag or a number gives each its own. 0, or an empty field (placeholder «не задан»), is
 *   no priority yet: any number of projects hold it, never marked, after the ranked ones, by name. Dragging a project
 *   renumbers the ranked rows from the list's own numbers, top to bottom, so the order and the numbers always agree:
 *   a project dropped among the ranked ones gets a number, one dropped below them all gets 0.
 * - Under it: «Пустые проекты» (show or hide those with nothing open) and «Деньги скрытых проектов» (counted or not).
 * - Every change applies at once (no note on where it is kept: the PO's rule, no meta notes). Typing a number never moves a row;
 *   the views behind re-sort at once.
 *
 * Used in: GanttApp, from the gear in the project list's corner (Portfolio, a project, Payments) and from «Скрыто
 * проектов» (`setup=projects`).
 */
function ProjectsSetupDialog({ settings, onSettings, onClose, data }) {
  const L = useI18n();
  const set = (k) => (v) => onSettings(Object.assign({}, settings, { [k]: v }));
  // their priority (Settings' own, else the plan's); the list's order is the priority order it opened with, and a
  // drag changes it (and renumbers); typing a number does not
  const prio = (p) => (settings.priorities && settings.priorities[p.id] != null ? settings.priorities[p.id] : p.priority);
  const [order, setOrder] = React.useState(() => NS.GanttView.byPriority(data.projects, prio).map((p) => p.id));
  const projects = data.projects.slice().sort((a, b) => orderAt(order, a.id) - orderAt(order, b.id));
  const [bad, setBad] = React.useState({});
  // 0 is «no priority yet»: any number of projects may hold it; 1…100 belongs to one project
  const holder = (p, v) => (v > 0 ? projects.find((x) => x.id !== p.id && prio(x) === v) : null);
  const move = (next, moved) => {
    // the ranked rows after the drop: every ranked project, and the moved one when it lands above the last of the
    // others (dropped below them all it has no priority: 0); they take the list's own numbers, highest first, top to
    // bottom, each lower than the one above (if they run out, spread over 100…1); the rest keep 0
    const ranked = new Set(projects.filter((p) => prio(p) > 0 && p.id !== moved).map((p) => p.id));
    const lastRanked = next.reduce((k, id, i) => (ranked.has(id) ? i : k), -1);
    if (next.indexOf(moved) < lastRanked) ranked.add(moved);
    const rows = next.filter((id) => ranked.has(id));
    const vals = projects.map(prio).filter((v) => v > 0).sort((a, b) => b - a).slice(0, rows.length);
    while (vals.length < rows.length) vals.push(vals.length ? vals[vals.length - 1] - 1 : 100);
    for (let k = 1; k < vals.length; k++) if (vals[k] >= vals[k - 1]) vals[k] = vals[k - 1] - 1;
    const fit = !vals.length || vals[vals.length - 1] >= 1 ? vals : rows.map((x, k) => Math.max(1, Math.round((100 * (rows.length - k)) / rows.length)));
    const pr = Object.assign({}, settings.priorities);
    next.forEach((id) => { const k = rows.indexOf(id); pr[id] = k < 0 ? 0 : fit[k]; });
    setOrder(next);
    setBad({});
    onSettings(Object.assign({}, settings, { priorities: pr }));
  };
  // an empty field is 0: no priority yet
  const setPrio = (p, input) => {
    const v = input == null ? 0 : input;
    const range = Number.isInteger(v) && v >= 0 && v <= 100;
    const taken = range && holder(p, v);
    setBad((b) => Object.assign({}, b, { [p.id]: !range ? L.t('settings.prioRange') : taken ? L.t('settings.prioTaken', { name: taken.name }) : null }));
    if (range && !taken) onSettings(Object.assign({}, settings, { priorities: Object.assign({}, settings.priorities, { [p.id]: v }) }));
  };
  const sort = useSortable(projects.map((p) => p.id), move, (id) => (projects.find((x) => x.id === id) || {}).name || '', L);
  return (
    React.createElement(Dialog, { title: L.t('setup.projects'), onClose: onClose,}
      , React.createElement('p', { className: "cr-prefs__lead",}, L.t('setup.leadProjects'))
      , React.createElement(ToggleList, { rows: projects, off: new Set(settings.hiddenProjects || []), onOff: set('hiddenProjects'), sort: sort, errOf: (p) => bad[p.id] || null,
        findLabel: L.t('settings.projectsFind'), nameLabel: L.t('settings.colProject'), nameTip: L.t('settings.projectsHint'), noMatch: L.t('settings.projectsNoMatch'),
        cols: [{ key: 'prio', label: L.t('settings.colPriority'), tip: L.t('settings.priorityHint'), field: (p, err) => (
          React.createElement(React.Fragment, null
            , React.createElement('label', { className: "cr-vh", htmlFor: 'prio-' + p.id,}, L.t('settings.priorityOf', { name: p.name }))
            , React.createElement(NumberInput, { id: 'prio-' + p.id, value: prio(p) > 0 ? prio(p) : null, placeholder: L.t('settings.priorityNone'), decimals: 0, invalid: !!err, describedBy: err, onChange: (v) => setPrio(p, v),} )
          )) },
          // run to dates, or ongoing work with no end date (PMBOK: a project is temporary; operations are not)
          { key: 'deadlines', label: L.t('settings.colDeadline'), tip: L.t('settings.deadlineHint'), field: (p) => (
            React.createElement(Select, { label: L.t('settings.deadlineOf', { name: p.name }), value: (settings.deadlines && settings.deadlines[p.id]) || p.deadlines || 'dated',
              onChange: (v) => onSettings(Object.assign({}, settings, { deadlines: Object.assign({}, settings.deadlines, { [p.id]: v }) })),
              options: ['dated', 'ongoing'].map((v) => ({ value: v, label: L.t('deadline.' + v) })),} )) }],} )
      , React.createElement(PrefGroup, null
        , React.createElement(Pref, { name: L.t('settings.emptyProjects'), hint: L.t('settings.emptyProjectsHint'),}, React.createElement(Segmented, { label: L.t('settings.emptyProjects'), value: settings.emptyProjects, onChange: set('emptyProjects'),
          options: ['show', 'hide'].map((v) => ({ value: v, label: L.t('settings.emptyMonths.' + v) })),} ))
        , React.createElement(Pref, { name: L.t('settings.hiddenMoney'), hint: L.t('settings.hiddenMoneyHint'),}, React.createElement(Segmented, { label: L.t('settings.hiddenMoney'), value: settings.hiddenMoney, onChange: set('hiddenMoney'),
          options: ['count', 'skip'].map((v) => ({ value: v, label: L.t('settings.hiddenMoney.' + v) })),} ))
      )
    )
  );
}

/**
 * The people's setup in a window: who shows, their order, their hours a month and their pay - all in one table.
 *
 * @remarks
 * Props: `settings`, `onSettings(next)`, `onClose`, `data` (its people with their norm, and `rates`),
 * `edit` (the host's rate saving, `{people, author, onAuthor, onSave(rate, change)}`; absent - the pay is only read).
 *
 * One window, never a window over it (Apple HIG, Modality: no modal view on top of another; Material: more content
 * opens inline in the dialog). A ToggleList, wide - it scrolls sideways when the window is narrow, and the window
 * opens full screen:
 * - who shows (a person switched off leaves People, the person filter, the load and its problems; their items and their
 *   name in the history stay) and the order (People and the person filter follow it) - applied at once, like
 *   «Часов в месяц» (their load's norm over the month's working days; empty shows the default from the weekly norm,
 *   greyed; a salary is priced by the hour with it in forecasts);
 * - the pay in force, in the row itself: «Как платим» (В час / В месяц), «Сумма», «Валюта», «С». Pay is kept in our
 *   database with its history, with who and why, so it is not applied at once: a change is a draft (usePayDraft), said
 *   under the name («Новая ставка с 4 дек 2026» - another day; «Исправление ставки с 1 ноя 2026» - the same day), and
 *   «Периоды» opens the person's periods under the row (PayPeriods) to mark one entered wrong for deletion. With a draft,
 *   «Изменение» (why and who) follows the table and the foot says «Ставки: изменено 2» with «Отмена» and «Сохранить»:
 *   every draft goes in one save, with the one comment.
 *
 * Used in: GanttApp, from the gear in the People view's corner (`setup=people`).
 */
function PeopleSetupDialog({ settings, onSettings, onClose, data, edit }) {
  const L = useI18n();
  const S = NS.GanttSettings, M = NS.GanttMoney, F = NS.GanttFinance;
  const order = settings.peopleOrder || [];
  const people = data.people.slice().sort((a, b) => orderAt(order, a.id) - orderAt(order, b.id) || data.people.indexOf(a) - data.people.indexOf(b));
  const own = (p) => (settings.people && settings.people[p.id] && settings.people[p.id].hours != null ? settings.people[p.id].hours : null);
  const [bad, setBad] = React.useState({});
  const [open, setOpen] = React.useState({});
  const pay = usePayDraft(data, edit);
  const lock = pay.form.saving;
  // a person's hours a month (whole); an empty field drops it back to the norm
  const setHours = (id, v) => {
    const [lo, hi] = S.BOUNDS.hoursMonth;
    const ok = v === null || (!Number.isNaN(v) && v >= lo && v <= hi && Number.isInteger(v));
    setBad((b) => Object.assign({}, b, { [id]: ok ? null : L.t('settings.outOfRange', { lo, hi }) }));
    if (!ok) return;
    const e = Object.assign({}, settings.people && settings.people[id]);
    if (v === null) delete e.hours; else e.hours = v;
    const next = Object.assign({}, settings.people);
    if (Object.keys(e).length) next[id] = e; else delete next[id];
    onSettings(Object.assign({}, settings, { people: next }));
  };
  const sort = useSortable(people.map((p) => p.id), (ids) => onSettings(Object.assign({}, settings, { peopleOrder: ids })), (id) => (people.find((x) => x.id === id) || {}).name || '', L);
  const day = (iso) => L.fmtDate(iso, { short: true, year: true });
  const currencies = (cur) => M.currencies(data).concat(M.currencies(data).indexOf(cur) < 0 ? [cur] : []).map((c) => ({ value: c, label: c }));
  const set = (id, k) => (x) => { if (!lock) pay.set(id, k, x); };
  const hoursCol = { key: 'hours', label: L.t('settings.colHours'), tip: L.t('settings.hoursHint'), field: (p, err) => (
    React.createElement(React.Fragment, null
      , React.createElement('label', { className: "cr-vh", htmlFor: 'hours-' + p.id,}, L.t('settings.hoursOf', { name: p.name }))
      , React.createElement(NumberInput, { id: 'hours-' + p.id, value: own(p), decimals: 0, invalid: !!bad[p.id], describedBy: bad[p.id] ? err : undefined,
        placeholder: String(Math.round((p.norm * 52) / 12)), onChange: (v) => setHours(p.id, v),} )
    )) };
  const periodsCol = { key: 'periods', label: L.t('setup.col.periods'), field: (p) => {
    const n = F.ratesOf(data, p.id).length;
    return (
      React.createElement('button', { type: "button", className: "cr-ptable__more", 'aria-expanded': !!open[p.id], 'aria-label': L.t('setup.pay.periodsOf', { name: p.name }),
        onClick: () => setOpen((o) => Object.assign({}, o, { [p.id]: !o[p.id] })),}
        , React.createElement('span', { className: "cr-num",}, n), React.createElement(Icon, { name: "chevronDown", size: "m",} )));
  } };
  const payCols = edit ? [
    { key: 'basis', label: L.t('setup.col.basis'), field: (p) => (
      React.createElement(Select, { label: L.t('setup.pay.basisOf', { name: p.name }), value: pay.valueOf(p.id).basis, onChange: set(p.id, 'basis'),
        options: F.BASES.map((b) => ({ value: b, label: L.t('fin.basis.' + b) })),} )) },
    { key: 'amount', label: L.t('setup.col.amount'), field: (p) => {
      const e = pay.err(p.id, 'amount');
      return (React.createElement(React.Fragment, null
        , React.createElement('label', { className: "cr-vh", htmlFor: 'amount-' + p.id,}, L.t('setup.pay.amountOf', { name: p.name }))
        , React.createElement(NumberInput, { id: 'amount-' + p.id, value: pay.valueOf(p.id).amount, decimals: 2, invalid: !!e, describedBy: e ? 'err-' + p.id : undefined,
          onChange: set(p.id, 'amount'), readOnly: lock, placeholder: "—",} )
      ));
    } },
    { key: 'currency', label: L.t('setup.col.currency'), field: (p) => (
      React.createElement(Select, { label: L.t('setup.pay.currencyOf', { name: p.name }), value: pay.valueOf(p.id).currency, onChange: set(p.id, 'currency'), options: currencies(pay.valueOf(p.id).currency),} )) },
    { key: 'from', label: L.t('setup.col.from'), field: (p) => {
      const e = pay.err(p.id, 'from');
      return React.createElement(React.Fragment, null, React.createElement('label', { className: "cr-vh", htmlFor: 'from-' + p.id,}, L.t('setup.pay.fromOf', { name: p.name })), React.createElement(DateField, { id: 'from-' + p.id, value: pay.valueOf(p.id).from, onChange: set(p.id, 'from'), today: data.today, readOnly: lock, invalid: !!e,
        describedBy: e ? 'err-' + p.id : undefined,} ));
    } },
    periodsCol,
  ] : [
    { key: 'pay', label: L.t('settings.colPay'), field: (p) => React.createElement('span', { className: "cr-ptable__pay",}, rateText(L, F.rateOn(data, p.id, data.today))) },
    periodsCol,
  ];
  const errOf = (p) => bad[p.id] || pay.err(p.id, 'amount') || pay.err(p.id, 'from') || null;
  const noteOf = (p) => {
    const k = pay.kindOf(p.id);
    return k ? L.t(k === 'fix' ? 'setup.pay.fix' : 'setup.pay.new', { date: day(pay.valueOf(p.id).from) }) : null;
  };
  const foot = edit && pay.count ? (
    React.createElement(EditFoot, { form: pay.form, left: React.createElement('span', { className: "cr-dialog__note",}, L.t('setup.pay.changes', { n: pay.count })),
      onCancel: pay.discard, onSubmit: pay.submit,} )) : null;
  return (
    React.createElement(Dialog, { title: L.t('setup.people'), wide: true, onClose: lock ? () => {} : onClose, foot: foot,}
      , React.createElement('form', { className: "cr-editform", ref: pay.form.ref, noValidate: true, onSubmit: pay.submit,}
        , React.createElement('p', { className: "cr-prefs__lead",}, L.t('setup.lead'), " " , edit ? L.t('setup.payHint') : null)
        , React.createElement(ToggleList, { wide: true, rows: people, off: new Set(settings.hiddenPeople || []), onOff: (ids) => onSettings(Object.assign({}, settings, { hiddenPeople: ids })), sort: sort,
          errOf: errOf, noteOf: noteOf, detail: (p) => (open[p.id] ? React.createElement(PayPeriods, { data: data, person: p, pay: edit ? pay : null,} ) : null),
          findLabel: L.t('settings.peopleFind'), nameLabel: L.t('settings.colPerson'), nameTip: L.t('settings.peopleHint'), noMatch: L.t('settings.peopleNoMatch'),
          cols: [hoursCol].concat(payCols),} )
        , edit && pay.count ? React.createElement(ChangeGroup, { form: pay.form, edit: edit,} ) : null
      )
    )
  );
}

/**
 * The app's settings in a modal window with two parts on the left: «Приложение» (who you are, language, theme: this viewer's own)
 * and «Правила» (the warnings' limits, the load's underload and overload thresholds, months without payments).
 *
 * @remarks
 * Props: `settings` (`GanttSettings` shape), `onSettings(next)`, `onClose`, `tab` (`app` | `rules`, in the address as `settings=<tab>`),
 * `onTab(tab)`, `who` (the host's `{people, author, onAuthor}`: «Вы» - who enters changes here, picked once and kept in
 * this browser; without `onAuthor` the host knows, and the name is written, not asked). The projects and the people are set up where they are listed - the gear in a list's corner
 * (ProjectsSetupDialog, PeopleSetupDialog), not here.
 *
 * - Every change applies at once; there is no «save» and no «reset», and no note on where settings are kept.
 * - A setting is a row in a grouped card: its name and a short hint on the left, its control on the right.
 *
 * Used in: Opened by the account row at the foot of the side menu (AppSidebar).
 */
function SettingsDialog({ settings, onSettings, onClose, tab, onTab, who }) {
  const L = useI18n();
  const S = NS.GanttSettings;
  const cur = tab === 'rules' ? 'rules' : 'app';
  const set = (k) => (v) => onSettings(Object.assign({}, settings, { [k]: v }));
  const parts = [{ value: 'app', icon: 'monitor' }, { value: 'rules', icon: 'sliders' }].map((x) => Object.assign(x, { label: L.t('settings.tab.' + x.value) }));
  const wd = { ru: ['рабочий день', 'рабочих дня', 'рабочих дней'], en: ['working day', 'working days'] };
  const wk = { ru: ['неделя', 'недели', 'недель'], en: ['week', 'weeks'] };
  const me = who ? (who.people.find((p) => p.id === who.author) || null) : null;
  const body = cur === 'app' ? (
    React.createElement(PrefGroup, null
      , who ? (who.onAuthor
        ? React.createElement(Pref, { name: L.t('settings.you'), hint: L.t('settings.youHint'), field: true,}, (a) => React.createElement('div', { id: a.id, tabIndex: -1,}, React.createElement(Select, { label: L.t('settings.you'), value: who.author || '', onChange: (x) => who.onAuthor(x || null),
          options: [{ value: '', label: L.t('form.authorPick') }].concat(who.people.map((p) => ({ value: p.id, label: p.name }))),} )))
        : React.createElement(ReadRow, { name: L.t('settings.you'),}, me ? me.name : who.author)) : null
      , React.createElement(Pref, { name: L.t('settings.lang'),}, React.createElement(Segmented, { label: L.t('settings.lang'), value: settings.lang, onChange: set('lang'), options: [{ value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }],} ))
      , React.createElement(Pref, { name: L.t('settings.theme'),}, React.createElement(Segmented, { label: L.t('settings.theme'), value: settings.theme, onChange: set('theme'),
        options: ['light', 'dark', 'system'].map((v) => ({ value: v, label: L.t('settings.theme.' + v) })),} ))
    )
  ) : (
    React.createElement(React.Fragment, null
      , React.createElement(PrefGroup, null
        , React.createElement(Pref, { name: L.t('rule.blockedLong'), hint: L.t('settings.blockedHint'),}, React.createElement(Stepper, { label: L.t('rule.blockedLong'), value: settings.blockedLimit, min: S.BOUNDS.blockedLimit[0], max: S.BOUNDS.blockedLimit[1],
          onChange: set('blockedLimit'), format: (v) => L.plural(v, wd),} ))
        , React.createElement(Pref, { name: L.t('settings.horizon'), hint: L.t('settings.horizonHint'),}, React.createElement(Stepper, { label: L.t('settings.horizon'), value: settings.horizonWeeks, min: S.BOUNDS.horizonWeeks[0], max: S.BOUNDS.horizonWeeks[1],
          onChange: set('horizonWeeks'), format: (v) => L.plural(v, wk),} ))
        , React.createElement(Pref, { name: L.t('settings.loadUnder'), hint: L.t('settings.loadUnderHint'),}, React.createElement(Stepper, { label: L.t('settings.loadUnder'), value: settings.loadUnder, min: S.BOUNDS.loadUnder[0], max: S.BOUNDS.loadUnder[1],
          step: 5, onChange: set('loadUnder'), format: (v) => v + '%',} ))
        , React.createElement(Pref, { name: L.t('settings.loadOver'), hint: L.t('settings.loadOverHint'),}, React.createElement(Stepper, { label: L.t('settings.loadOver'), value: settings.loadOver, min: S.BOUNDS.loadOver[0], max: S.BOUNDS.loadOver[1],
          step: 5, onChange: set('loadOver'), format: (v) => v + '%',} ))
      )
      , React.createElement(PrefGroup, null
        , React.createElement(Pref, { name: L.t('settings.emptyMonths'), hint: L.t('settings.emptyMonthsHint'),}, React.createElement(Segmented, { label: L.t('settings.emptyMonths'), value: settings.emptyMonths, onChange: set('emptyMonths'),
          options: ['show', 'hide'].map((v) => ({ value: v, label: L.t('settings.emptyMonths.' + v) })),} ))
      )
    ));
  return (
    React.createElement(Dialog, { title: parts.find((x) => x.value === cur).label, label: L.t('settings.tabs'), nav: parts, value: cur, onNav: onTab, onClose: onClose,}
      , React.createElement('div', { className: "cr-settings",}
        , body
      )
    )
  );
}

/**
 * The key to the chart's marks, at the foot of each timeline view.
 *
 * @remarks
 * Props: `compare` - adds the compared-day marks when comparing; `payments` - the Payments view's key instead:
 * the coins by state, the date by contract and the milestone; `people` - the People view's load: its three tones
 * (Недогруз, В норме, Перегруз, each with its icon) and the darker fact against the lighter plan, without the
 * milestone, critical-path and payment marks that view never draws.
 *
 * Used in: GanttApp, under the chart.
 */
function Legend({ compare, payments, people }) {
  const L = useI18n();
  if (payments) {
    return (
      React.createElement('div', { className: "cr-legend", 'aria-label': L.t('legend.label'),}
        , ['none', 'invoiced', 'paid', 'overdue'].map((t) => (
          React.createElement('span', { key: t,}, React.createElement('i', { className: 'cr-pay cr-pay--' + t + ' cr-pay--inline',}, t === 'overdue' ? '!' : null), L.t('legend.pay' + t[0].toUpperCase() + t.slice(1)))))
        , React.createElement('span', null, React.createElement('i', { className: "cr-pay cr-pay--ghost cr-pay--inline"  ,} ), L.t('legend.payContract'))
        , React.createElement('span', null, React.createElement('i', { className: "cr-legend__ms cr-legend__ms--quiet" ,} ), L.t('legend.milestone'))
      )
    );
  }
  return (
    React.createElement('div', { className: "cr-legend", 'aria-label': L.t('legend.label'),}
      , React.createElement('span', null, React.createElement('i', { className: "cr-legend__bar cr-bar--todo" ,} ), L.t('legend.todo'))
      , React.createElement('span', null, React.createElement('i', { className: "cr-legend__bar cr-bar--progress" ,} ), L.t('legend.progress'))
      , React.createElement('span', null, React.createElement('i', { className: "cr-legend__bar cr-bar--blocked" ,} ), L.t('legend.blocked'))
      , React.createElement('span', null, React.createElement('i', { className: "cr-legend__bar cr-bar--done" ,} ), L.t('legend.done'))
      /* People draws no milestones, links or payments: its key keeps the bars, today and the load */
      , people ? null : React.createElement('span', null, React.createElement('i', { className: "cr-legend__bar cr-bar--progress is-critical"  ,} ), L.t('legend.critical'))
      , people ? null : React.createElement('span', null, React.createElement('i', { className: "cr-legend__ms",} ), L.t('legend.milestone'))
      , people ? null : React.createElement('span', null, React.createElement('i', { className: "cr-legend__ms is-late" ,} ), L.t('legend.late'))
      , React.createElement('span', null, React.createElement('i', { className: "cr-legend__today",} ), L.t('legend.today'))
      , people ? null : React.createElement('span', null, React.createElement('i', { className: "cr-legend__tail",} ), React.createElement('i', { className: "cr-pay cr-pay--invoiced cr-pay--inline"  ,} ), L.t('legend.payment'))
      , compare ? React.createElement('span', null, React.createElement('i', { className: "cr-legend__base",} ), L.t('legend.compared')) : null
      , people ? ['under', 'ok', 'over'].map((k) => (
        React.createElement('span', { key: k,}, React.createElement('i', { className: 'cr-legend__load is-' + k,}, React.createElement(Icon, { name: { under: 'arrowDown', ok: 'check', over: 'arrowUp' }[k], size: "xs",} )), L.t('load.' + k)))) : null
      , people ? React.createElement('span', null, React.createElement('i', { className: "cr-legend__load is-fact" ,} ), L.t('legend.loadFact')) : null
      , people ? React.createElement('span', null, React.createElement('i', { className: "cr-legend__load is-plan" ,} ), L.t('legend.loadPlan')) : null
    )
  );
}

Object.assign(NS, { AppSidebar, NAV_GROUPS, VIEW_ICON, FilterBar, FilterPanel, CompareBar, BaselineDialog, Dialog, ItemDialog, UnplacedDialog, ProblemsDialog, SettingsDialog, ProjectsSetupDialog, PeopleSetupDialog, ToggleList, ChangesList, Legend, PROBLEM_RULES });

// src/shell/editKit.jsx
/**
 * What every editing window shares: the form's state, the «Изменение» card, the foot, the history of changes.
 *
 * @remarks
 * The page writes two things, both into our database on the local server (never Jira, never git): money that came for
 * a payment (PaymentDialog) and procurements (CostDialog). Both are windows in the Settings pattern - Dialog, cards of
 * Pref rows, the buttons in a bar at the foot - and both follow the same rules, kept here once:
 *
 * | Part | What it does |
 * | --- | --- |
 * | `useEditForm(check)` | the comment, saving, the failure, which errors are shown (a field's once it was left; all on «Сохранить», the focus on the first) |
 * | `ChangeGroup` | the «Изменение» card: «Комментарий» (required: why) and «Кто вносит» (asked once; this browser remembers it) |
 * | `EditFoot` | the foot: a removal on the left, the failure line, «Отмена» and the main button on the right |
 * | `ChangeLog` | «История изменений»: when, who, what, why - newest first |
 * | `diffText` | «сумма 10 000 € → 12 000 €; дата 2 дек → 3 дек»: the fields that changed, for the history |
 *
 * Every change carries who made it and why (the PO's rule: everything is logged with its author, and a comment is
 * required). There is no login: the person picks their name once, and this browser remembers it. While the host saves,
 * the main button spins and the fields are read-only; a failure keeps everything typed and says why; success is said by
 * a Toast (GanttApp).
 * @module
 */

/**
 * The state every editing form shares: comment, saving, failure, which errors are shown.
 *
 * @remarks
 * Argument: `check(comment)` - the form's errors by field (`{field: 'i18n key' | null}`), worked out on every draw.
 * Returns `{comment, setComment, saving, failure, ref, err(field), leave(field), submit(run, L)}`: `ref` goes on the
 * `<form>` (the first invalid field there takes the focus); `submit(run, L)` checks, then runs `run()` - a promise -
 * and keeps the failure's reason when it rejects.
 */
function useEditForm(check) {
  const [comment, setComment] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [failure, setFailure] = React.useState(null);
  const [tried, setTried] = React.useState(false);
  const [left, setLeft] = React.useState({});
  const errors = check(comment);
  const ref = React.useRef(null);
  const live = React.useRef(true);
  React.useEffect(() => () => { live.current = false; }, []);
  return {
    comment, setComment, saving, failure, ref,
    /** The error to show on a field: once it was left, or after «Сохранить». */
    err: (k) => ((tried || left[k]) ? errors[k] || null : null),
    leave: (k) => () => setLeft((o) => (o[k] ? o : Object.assign({}, o, { [k]: true }))),
    submit: (run, L) => (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (saving) return;
      setTried(true);
      if (Object.keys(errors).some((k) => errors[k])) {
        // the first field with an error takes the focus, so the person lands on what to fix
        setTimeout(() => { const el = ref.current && ref.current.querySelector('[aria-invalid="true"]'); if (el) el.focus(); }, 0);
        return;
      }
      setSaving(true); setFailure(null);
      Promise.resolve().then(run).then(() => { if (live.current) { setSaving(false); setTried(false); setLeft({}); setComment(''); } }, (x) => {
        if (!live.current) return;
        setFailure((x && x.message) || L.t('form.failedUnknown'));
        setSaving(false);
      });
    },
  };
}

/** A required comment and a known author: what every form checks besides its own fields. */
const commentErrors = (comment, author) => ({ comment: comment.trim() ? null : 'err.comment', author: author ? null : 'err.author' });

/** Whether an entered amount or rate is unusable: empty, not a number, zero or below. */
const bad = (v) => v == null || Number.isNaN(v) || !(v > 0);

/** An exchange rate with four decimals, in the interface language's number format. */
const rateFmt = (L, v) => new Intl.NumberFormat(L.lang === 'ru' ? 'ru-RU' : 'en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(v);

/** «сумма 10 000 € → 12 000 €; дата 2 дек → 3 дек»: the fields that changed, for the history. */
function diffText(L, rows) {
  const out = rows.filter(([, a, b]) => (a == null ? null : a) !== (b == null ? null : b))
    .map(([k, a, b, f]) => L.t('log.change', { field: L.t('log.f.' + k), from: a == null || a === '' ? L.t('log.none') : f ? f(a) : a, to: b == null || b === '' ? L.t('log.none') : f ? f(b) : b }));
  return out.length ? out.join('; ') : L.t('log.nothing');
}

/**
 * The rate of a day for money in another currency - the NBU's, fetched when the day changes, or one the person typed.
 *
 * @remarks
 * Arguments: `data`, `date`, `currency` (the money's own), `getRate(date, currency)` (the host's: a promise of the NBU
 * rate crossed to the reporting currency, `null` when the NBU has none; absent - the rate is typed), `keep` (the record
 * being fixed: `{date, rate, rateSource}` - its rate stays while its day is unchanged). Returns `{foreign, rate, setRate,
 * nbu, note(L), hint(L), source()}`: `rate` is `{v, src: 'nbu' | 'manual'}`; `nbu` `{v, loading, off}`. Shared by every
 * form that records money on a day (a receipt, a payout), so a rate is asked, shown and kept one way.
 */
function useDayRate(data, date, currency, getRate, keep) {
  const foreign = currency !== NS.GanttMoney.reporting(data);
  const [rate, setRate] = React.useState(keep && keep.rate ? { v: keep.rate, src: keep.rateSource || 'nbu' } : { v: null, src: 'nbu' });
  const [nbu, setNbu] = React.useState({ v: undefined, loading: false, off: false });
  React.useEffect(() => {
    if (!foreign || !date) return undefined;
    if (!getRate) { setNbu({ v: undefined, loading: false, off: true }); setRate((r) => ({ v: r.v, src: 'manual' })); return undefined; }
    let gone = false;
    setNbu({ v: undefined, loading: true, off: false });
    Promise.resolve().then(() => getRate(date, currency)).then((v) => {
      if (gone) return;
      setNbu({ v: v == null ? null : v, loading: false, off: false });
      // the NBU rate fills the field unless the person typed their own, or the record being fixed keeps its day's rate
      if (keep && keep.rate && date === keep.date && currency === (keep.currency || currency)) return;
      setRate((r) => (r.src === 'nbu' || r.v == null ? { v: v == null ? r.v : v, src: v == null ? 'manual' : 'nbu' } : r));
    }).catch(() => { if (!gone) { setNbu({ v: undefined, loading: false, off: true }); setRate((r) => ({ v: r.v, src: 'manual' })); } });
    return () => { gone = true; };
  }, [date, currency]);
  return { foreign, rate, setRate, nbu };
}

// @nocard - shown in PaymentDialog's card (the receipt) and in the payout's form
/**
 * The rate rows of a form that records money on a day in another currency: «Курс к доллару» (the NBU's, marked
 * «курс НБУ на 1 дек»; typed - «введён вручную», with «Вернуть курс НБУ») and «В $», worked out under it.
 *
 * @remarks
 * Props: `day` (from useDayRate), `date`, `amount`, `currency`, `data`, `error` (the rate's error text), `lock`.
 * Nothing when the money is in the reporting currency.
 */
function DayRateRows({ day, date, amount, currency, data, error, lock }) {
  const L = useI18n();
  if (!day.foreign) return null;
  const rep = NS.GanttMoney.reporting(data);
  const { rate, setRate, nbu } = day;
  const when = L.fmtDate(date, { short: true });
  const note = nbu.loading ? L.t('pay.rate.loading', { date: when }) : rate.src === 'nbu' && rate.v != null ? L.t('pay.rate.nbu', { date: when }) : L.t('pay.rate.manual');
  const hint = nbu.off ? L.t('pay.rate.off') : nbu.v === null ? L.t('pay.rate.none', { date: when }) : L.t('pay.rate.hint');
  const money = (v) => L.fmtMoney(v, currency, { exact: true });
  return (
    React.createElement(React.Fragment, null
      , React.createElement(Pref, { name: L.t('pay.recv.rate'), hint: hint, error: error, field: true,}
        , (a) => (
          React.createElement(React.Fragment, null
            , React.createElement(NumberInput, { ...a, value: rate.v, onChange: (v) => setRate({ v, src: nbu.v != null && v === nbu.v ? 'nbu' : 'manual' }),
              decimals: 4, suffix: L.t('pay.recv.rateSuffix', { cur: currency }), readOnly: lock,} )
            , React.createElement('span', { className: "cr-pref__note",}, note
              , rate.src === 'manual' && nbu.v != null && !lock
                ? React.createElement(React.Fragment, null, " · "  , React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => setRate({ v: nbu.v, src: 'nbu' }),}, L.t('pay.rate.back', { rate: rateFmt(L, nbu.v) }))) : null
            )
          )
        )
      )
      , React.createElement(ReadRow, { name: L.t('pay.inUsd'), hint: !bad(amount) && !bad(rate.v) ? L.t('pay.recv.inUsdCalc', { amount: money(amount), rate: rateFmt(L, rate.v) }) : null,}
        , React.createElement('span', { className: "cr-num",}, !bad(amount) && !bad(rate.v) ? L.fmtMoney(amount * rate.v, rep, { exact: true }) : '—')
      )
    )
  );
}

// @nocard - shown in CostDialog's and PaymentDialog's cards, at the foot of every form there
/**
 * The «Изменение» card of an editing window: why (a required comment) and who.
 *
 * @remarks
 * Props: `form` (from `useEditForm`), `edit` (the host's `{people, author, onAuthor}`: with `onAuthor` the person picks
 * their name - «Выберите себя» (kept for the next time); without it the host already knows who it is, and the name
 * is written, not asked).
 *
 * Used in: CostDialog, PaymentDialog.
 */
function ChangeGroup({ form, edit }) {
  const L = useI18n();
  const e = (k) => { const x = form.err(k); return x ? L.t(x) : null; };
  const author = edit.author;
  const who = (edit.people.find((p) => p.id === author) || {}).name || author;
  return (
    React.createElement(PrefGroup, { title: L.t('form.g.change'),}
      , React.createElement(Pref, { name: L.t('form.comment'), hint: L.t('form.commentHint'), error: e('comment'), field: true,}
        , (a) => React.createElement(TextInput, { ...a, multiline: true, value: form.comment, onChange: form.setComment, onBlur: form.leave('comment'), readOnly: form.saving,} )
      )
      , edit.onAuthor ? (
        React.createElement(Pref, { name: L.t('form.author'), error: e('author'), field: true,}
          , (a) => React.createElement('div', { 'aria-invalid': a.invalid || undefined, id: a.id, tabIndex: -1,}, React.createElement(Select, { label: L.t('form.author'), value: author || '', onChange: (x) => edit.onAuthor(x || null),
            options: [{ value: '', label: L.t('form.authorPick') }].concat(edit.people.map((p) => ({ value: p.id, label: p.name }))),} ))
        ))
        : React.createElement(ReadRow, { name: L.t('form.author'),}, who)
    )
  );
}

// @nocard - shown in CostDialog's and PaymentDialog's cards, as their windows' foot
/**
 * The foot of an editing window: a removal on the left, the failure line, «Отмена» and the main button on the right.
 *
 * @remarks
 * Props: `form` (from `useEditForm`; while it saves the buttons wait and the main one spins), `left` (a button on the
 * left - «Удалить», «Открыть в Jira»), `submitLabel` (default «Сохранить»), `submitIcon`, `danger` (a removal: the main
 * button is red), `onSubmit` (absent: no main button), `onCancel` (absent: no «Отмена»). A failure takes the space between: «Не сохранилось: …».
 *
 * Used in: CostDialog, PaymentDialog.
 */
function EditFoot({ form, left, submitLabel, submitIcon, danger, onSubmit, onCancel }) {
  const L = useI18n();
  const saving = form && form.saving;
  const failure = form && form.failure;
  return (
    React.createElement(React.Fragment, null
      , left || null
      , failure ? React.createElement('p', { className: "cr-form__failure", role: "alert",}, React.createElement(Icon, { name: "alert", size: "m",} ), React.createElement('span', null, L.t('form.failed', { why: failure }))) : React.createElement('span', { className: "cr-dialog__gap",} )
      , onCancel ? React.createElement(Button, { kind: "ghost", onClick: saving ? undefined : onCancel,}, L.t('form.cancel')) : null
      , onSubmit ? React.createElement(Button, { kind: danger ? 'danger' : 'primary', busy: saving, icon: saving ? 'refresh' : submitIcon || null, onClick: onSubmit,}, submitLabel || L.t('form.save')) : null
    )
  );
}

/**
 * «История изменений»: every change of a record, newest first - when, who, what, and the comment.
 *
 * @remarks
 * Props: `data` (for the names), `log` (the record's `log`, as the host keeps it). A record from before the log was
 * kept says «Изменений ещё не было».
 *
 * Used in: CostDialog, PaymentDialog.
 */
function ChangeLog({ data, log }) {
  const L = useI18n();
  const name = (id) => (data.people.find((p) => p.id === id) || {}).name || id;
  const rows = (log || []).slice().sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    React.createElement('section', { className: "cr-prefgroup",}, React.createElement('h3', { className: "cr-prefgroup__title",}, L.t('pay.log'))
      , rows.length ? (
        React.createElement('ol', { className: "cr-prefs cr-paylog" ,}, rows.map((r, k) => (
          React.createElement('li', { key: k,}
            , React.createElement('div', { className: "cr-paylog__head",}, React.createElement('span', { className: "cr-paylog__when cr-num" ,}, L.t('pay.log.when', { date: L.fmtDate(r.at.slice(0, 10), { short: true }), time: r.at.slice(11, 16) }))
              , React.createElement('span', { className: "cr-paylog__who",}, name(r.by)))
            , React.createElement('div', { className: "cr-paylog__what",}, r.summary)
            , r.comment ? React.createElement('div', { className: "cr-paylog__comment",}, "«", r.comment, "»") : null
          ))))
      ) : React.createElement('p', { className: "cr-prefs__lead",}, L.t('pay.log.empty'))
    )
  );
}

Object.assign(NS, { ChangeLog, ChangeGroup, EditFoot, DayRateRows, useDayRate });

// src/shell/paymentDialog.jsx
/**
 * A payment in its window: what the contract says, the invoices, the money that came - and «Оплачено».
 *
 * @remarks
 * The one thing the page writes about a payment: that money came, into our database on the local server (never Jira,
 * never git). The payment itself - amount, dates by contract, terms, invoices - is fixed from the contract outside
 * this page; nobody issues an invoice or adds a payment here (the PO, 3 Dec 2026). So the window has one act and its
 * fixes, each a state of the same window (the Settings pattern, like CostDialog; the rules are editKit.jsx's):
 *
 * | Act | Where it starts | What the window shows |
 * | --- | --- | --- |
 * | The money came | «Оплачено» in the foot, while money is still open | «Поступление»: when (today by default), amount (what is still open; less is a part payment), rate (NBU of that day, if not $) |
 * | Fix a receipt entered wrong | ✎ on the receipt's row | the same, filled in |
 * | Remove a receipt entered wrong | 🗑 on the receipt's row | the confirmation: what goes and why |
 * @module
 */

// @nocard - a state of PaymentDialog, shown in its card
/**
 * The receipt's state of the window: the money that came for a payment, new or being fixed.
 *
 * @remarks
 * Fields: «Когда оплачено» (today by default, not later than today), «Сумма» (what is still open; less is a part
 * payment), and for a contract not in the reporting currency «Курс к доллару»: the NBU rate of the chosen day, fetched
 * when the day changes and marked «курс НБУ на 1 дек»; typing another makes it «введён вручную», with «Вернуть курс
 * НБУ». «В $» works the value out under it. Then «Изменение».
 *
 * States: fresh, rate loading, NBU has no rate (manual), the NBU unreachable, invalid, saving, failed.
 */
function ReceiptWindow({ data, payment, index, edit, onBack, onClose, onSaved }) {
  const L = useI18n();
  const P = NS.GanttPay, M = NS.GanttMoney;
  const p = payment;
  const old = index == null ? null : p.received[index];
  const rep = M.reporting(data);
  const foreign = p.currency !== rep;
  const money = (v) => L.fmtMoney(v, p.currency, { exact: true });
  // what is still to come on the payment (a receipt being fixed keeps its own amount)
  const open0 = Math.max(0, p.amount - P.info(data, p).received);
  const [date, setDate] = React.useState(old ? old.date : data.today);
  const [amount, setAmount] = React.useState(old ? old.amount : open0 || null);
  // the rate of the receipt's day (the NBU's, or typed); a receipt being fixed keeps its own while its day stays
  const day = useDayRate(data, date, p.currency, edit.getRate, old ? { date: old.date, rate: old.rate, rateSource: old.rateSource } : null);
  const rate = day.rate;
  const T = data.today;
  const form = useEditForm((comment) => Object.assign({
    date: !date ? 'err.date' : date > T ? 'err.future' : null,
    amount: amount != null && Number.isNaN(amount) ? 'err.number' : bad(amount) ? 'err.amount' : null,
    rate: !foreign ? null : rate.v != null && Number.isNaN(rate.v) ? 'err.number' : bad(rate.v) ? 'err.rate' : null,
  }, commentErrors(comment, edit.author)));
  const e = (k) => { const x = form.err(k); return x ? L.t(x, { date: L.fmtDate(T, { short: true }) }) : null; };
  const when = L.fmtDate(date, { short: true });
  const save = () => {
    // a new receipt names no invoice: it fills the payment's invoices oldest first; a fixed one keeps its own
    const r = Object.assign({ invoice: null }, old || {}, { date, amount });
    if (foreign) { r.rate = rate.v; r.rateSource = rate.src; } else { delete r.rate; delete r.rateSource; }
    if (!r.converted) r.converted = [];
    const next = P.edit.receipt(p, r, index);
    const bits = { amount: money(amount), date: when, inv: r.invoice ? L.t('log.inv', { n: r.invoice }) : '',
      rate: foreign ? L.t('log.rate', { rate: rateFmt(L, rate.v), src: L.t('pay.rateSrc.' + rate.src) }) : '' };
    const summary = old
      ? L.t('log.receipt.edit', { date: L.fmtDate(old.date, { short: true }), what: diffText(L, [
        ['date', old.date, date, (v) => L.fmtDate(v, { short: true })], ['amount', old.amount, amount, money],
        ['rate', old.rate || null, foreign ? rate.v : null, (v) => (v ? rateFmt(L, v) : L.t('log.none'))]]) })
      : L.t('log.receipt.add', bits);
    return edit.onSave(next, { action: old ? 'receipt.edit' : 'receipt.add', summary, comment: form.comment.trim() }).then(onSaved);
  };
  const submit = form.submit(save, L);
  const lock = form.saving;
  const title = old ? L.t('pay.recv.titleEdit', { date: L.fmtDate(old.date, { short: true }) }) : L.t('pay.recv.title');
  return (
    React.createElement(Dialog, { title: title, onClose: lock ? () => {} : onClose,
      foot: React.createElement(EditFoot, { form: form, onSubmit: submit, onCancel: onBack,} ),}
      , React.createElement('form', { className: "cr-editform", ref: form.ref, noValidate: true, onSubmit: submit,}
        , React.createElement('p', { className: "cr-prefs__lead",}, L.t('pay.recv.lead', { title: p.title, amount: money(p.amount) }))
        , React.createElement(PrefGroup, { title: L.t('pay.g.receipt'),}
          , React.createElement(Pref, { name: L.t('pay.recv.when'), error: e('date'), field: true,}
            , (a) => React.createElement(DateField, { ...a, value: date, onChange: (v) => { setDate(v); form.leave('date')(); }, max: T, today: T, readOnly: lock,} )
          )
          , React.createElement(Pref, { name: L.t('pay.recv.amount'), hint: !old && open0 ? L.t('pay.recv.amountHint', { open: money(open0) }) : null, error: e('amount'), field: true,}
            , (a) => React.createElement(NumberInput, { ...a, value: amount, onChange: setAmount, decimals: 2, suffix: p.currency, readOnly: lock,} )
          )
          , React.createElement(DayRateRows, { day: day, date: date, amount: amount, currency: p.currency, data: data, error: e('rate'), lock: lock,} )
        )
        , React.createElement(ChangeGroup, { form: form, edit: edit,} )
      )
    )
  );
}

// @nocard - a state of PaymentDialog, shown in its card
/** The removal's state of the window: what goes, what it means, why - and a red «Удалить». */
function DropReceiptWindow({ data, payment, index, edit, onBack, onClose, onSaved }) {
  const L = useI18n();
  const p = payment, r = p.received[index];
  const money = (v) => L.fmtMoney(v, p.currency, { exact: true });
  const form = useEditForm((comment) => commentErrors(comment, edit.author));
  const what = { amount: money(r.amount), date: L.fmtDate(r.date, { short: true }) };
  const submit = form.submit(() => edit.onSave(NS.GanttPay.edit.dropReceipt(p, index),
    { action: 'receipt.delete', comment: form.comment.trim(), summary: L.t('log.receipt.delete', what) }).then(onSaved), L);
  return (
    React.createElement(Dialog, { title: L.t('pay.recv.delTitle', what), onClose: form.saving ? () => {} : onClose,
      foot: React.createElement(EditFoot, { form: form, danger: true, submitLabel: L.t('form.delete'), onSubmit: submit, onCancel: onBack,} ),}
      , React.createElement('form', { className: "cr-editform", ref: form.ref, noValidate: true, onSubmit: submit,}
        , React.createElement('p', { className: "cr-prefs__lead",}, L.t('pay.recv.delBody'))
        , React.createElement(ChangeGroup, { form: form, edit: edit,} )
      )
    )
  );
}

/**
 * Everything about one payment in a modal window: its state, the contract's amount and dates, the invoices, the money
 * received and the history of its changes - with «Открыть в Jira» and, when the page can save, «Оплачено».
 *
 * @remarks
 * Props: `data`, `payment` (a record of the payments database), `warnings` (all; the payment's own are picked here),
 * `onOpen(key)` (its milestone), `onClose`, `edit` (absent: the window only reads) - `{onSave(next, change),
 * getRate(date, currency), people, author, onAuthor}` from GanttApp. Opened from a coin, an invoice task row or a
 * payment problem. The payment itself (amount, dates, terms, invoices) is fixed from the contract and read here; the
 * invoice task's dates and state are Jira's.
 *
 * The window (Dialog, 720 px, no parts list), titled with the payment's name and its state. Cards of rows, the value
 * in the field column so everything lines up:
 * - its problems, if any (red lines)
 * - «Оплата»: Проект, Веха (a link), Сумма по договору, Дата по договору, Ожидается or Оплачено (+N дн. late; how it
 *   is worked out: «веха 1 дек + 14 дн.»), Условия, Срок в Jira (with how many times it moved)
 * - «Переносы срока · N×»: each move of the invoice task's due date - when, from → to, who
 * - «Счета»: number, date, amount
 * - «Получено»: one row per receipt - its day (and invoice), the amount; a contract in another currency than the
 *   reporting one adds the day's rate with its source («НБУ» or «вручную») and the value in $; under the day, each
 *   conversion («обмен 27 ноя: 4 000 € по 1,0821 = 4 328 $») with its realised exchange difference (green gain, red
 *   loss), and what is still held. A receipt with no rate says «нет курса» and its $ value is marked «≈». ✎ and 🗑 fix
 *   or remove one entered wrong. The last row sums it up.
 * - «История изменений»
 * The foot: «Оплачено» on the right while money is still open, with «Открыть в Jira» on the left (when it has an
 * invoice task); once paid (or read-only), «Открыть в Jira» is the one action and takes the right (jiraFoot). «Оплачено», ✎ and 🗑 turn the window into the receipt's form or its removal; «Отмена» comes back, a save comes
 * back and a Toast says what was saved.
 *
 * States: open, with problems, no invoices, no money yet, part paid, paid, foreign currency, read-only (no `edit`),
 * receipt (new / fixed; see ReceiptWindow), removing a receipt.
 *
 * «Комиссии с этой оплаты» (FeeRows): the commissions and referral fees paid for it (procurements of kind fee,
 * GanttCosts), with ✎, and a quiet «Добавить комиссию» under them (`costEdit`: the host's procurement saving). Each
 * opens as a state of this window - its procurement window (CostDialog), a new one tied to this payment; closing it
 * comes back here.
 *
 * Used in: GanttApp, when `item=` is a payment's invoice task key, or the payment's id when it has none.
 */
function PaymentDialog({ data, payment, warnings, onOpen, onClose, edit, costEdit }) {
  const L = useI18n();
  const P = NS.GanttPay, M = NS.GanttMoney;
  const p = payment, i = P.info(data, p);
  // what the window shows: the payment, or one of its forms ({kind: receipt | dropReceipt, index})
  const [mode, setMode] = React.useState(null);
  React.useEffect(() => { setMode(null); }, [p.id]);
  const back = () => setMode(null);
  // a commission paid out of this payment: its procurement window, as a state of this one; closing comes back here
  if (mode && mode.kind === 'fee') return React.createElement(CostDialog, { data: data, costId: mode.id || 'new', edit: costEdit, onClose: back,
    defaults: { kind: 'fee', payments: [p.id], project: p.project, currency: p.currency, title: '' },} );
  if (edit && mode && (mode.kind === 'receipt' || mode.kind === 'dropReceipt')) {
    const Win = mode.kind === 'receipt' ? ReceiptWindow : DropReceiptWindow;
    return React.createElement(Win, { data: data, payment: p, index: mode.index, edit: edit, onBack: back, onClose: onClose, onSaved: back,} );
  }
  // one record read closely: amounts with their cents, as entered
  const money = (v) => L.fmtMoney(v, p.currency, { exact: true });
  // a contract in another currency than the reporting one shows each receipt's rate, its value in $ and its conversions
  const rep = M.reporting(data);
  const foreign = p.currency !== rep;
  const usd = (v) => L.fmtMoney(v, rep, { exact: true });
  const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + usd(Math.abs(v));
  const fx = (v, key) => (v ? React.createElement('span', { className: 'cr-fx' + (v < 0 ? ' is-loss' : ' is-gain'),}, L.t(key, { fx: signed(v) })) : null);
  const project = data.projects.find((x) => x.id === p.project) || { name: p.project };
  const mine = warnings.filter((w) => w.payment === p.id);
  const toneKey = i.tone === 'invoiced' && i.state === 'partly' ? 'partly' : i.tone;
  const msDay = i.epic ? (i.epic.cat === 'done' && i.epic.closed ? i.epic.closed : i.epic.due) : null;
  const name = (id) => (data.people.find((x) => x.id === id) || {}).name || id;
  const short = (d) => L.fmtDate(d, { short: true });
  const title = (
    React.createElement('span', { className: "cr-dialog__titleline",}, React.createElement('span', null, p.title)
      , React.createElement('span', { className: "cr-dialog__state",}, React.createElement('span', { className: 'cr-pay cr-pay--' + i.tone + ' cr-pay--inline', 'aria-hidden': "true",}, i.tone === 'overdue' ? '!' : null)
        , React.createElement('span', { className: 'cr-paystate cr-paystate--' + i.tone,}, L.t('pay.tone.' + toneKey)))));
  const fees = NS.GanttCosts.fees(data, { payment: p.id });
  const moves = i.task && i.moves ? i.task.history.filter((h) => h.field === 'due').slice().reverse() : [];
  const jira = p.task ? React.createElement(Button, { kind: "secondary", icon: "external", href: data.jiraBase + p.task,}, L.t('item.openJira')) : null;
  const canPay = edit && i.state !== 'paid';
  // one main action per window (Material): «Оплачено» while money is due, with Jira beside it on the left; once there is
  // nothing to enter, «Открыть в Jira» is the window's one action and takes the main place, as in an item's window
  const foot = canPay ? React.createElement(EditFoot, { left: jira, submitLabel: L.t('pay.markPaid'), submitIcon: "banknote", onSubmit: () => setMode({ kind: 'receipt', index: null }),} )
    : p.task ? jiraFoot(L, data.jiraBase + p.task) : null;
  const rowActs = (what, index) => (edit ? (
    React.createElement('span', { className: "cr-rowacts",}
      , React.createElement(IconButton, { icon: "pencil", label: L.t('pay.rowEdit', { what }), onClick: () => setMode({ kind: 'receipt', index }),} )
      , React.createElement(IconButton, { icon: "trash", label: L.t('pay.rowDelete', { what }), onClick: () => setMode({ kind: 'dropReceipt', index }),} )
    )) : null);
  return (
    React.createElement(Dialog, { title: title, onClose: onClose, foot: foot,}
      , React.createElement(WarnList, { data: data, warnings: mine,} )
      , React.createElement(PrefGroup, { title: L.t('pay.g.payment'),}
        , React.createElement(ReadRow, { name: L.t('item.project'),}, project.name)
        , React.createElement(ReadRow, { name: L.t('pay.milestone'),}, i.epic ? React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => onOpen(i.epic.key),}, i.epic.key, " " , i.epic.title) : '—')
        , React.createElement(ReadRow, { name: L.t('pay.amount'),}, React.createElement('span', { className: "cr-num",}, money(p.amount)))
        , React.createElement(ReadRow, { name: L.t('pay.contractDate'),}, L.fmtDate(p.dueByContract, { year: true }))
        , React.createElement(ReadRow, { name: L.t(i.state === 'paid' ? 'pay.paidOn' : 'pay.expected'),
          hint: i.state !== 'paid' && i.epic && msDay && p.trigger !== 'before' ? L.t('pay.expectedHow', { ms: short(msDay), days: L.fmtDays(p.termsDays) }) : null,}
          , L.fmtDate(i.solid, { year: true }), i.late ? React.createElement('span', { className: 'cr-pay__latetag' + (i.overdue ? ' is-overdue' : ''),}, " ", L.t('pay.late', { n: i.late })) : null
        )
        , i.epic ? React.createElement(ReadRow, { name: L.t('pay.terms'),}, p.trigger === 'before' ? L.t('pay.termsBefore') : L.t('pay.termsDays', { days: L.fmtDays(p.termsDays) })) : null
        , React.createElement(ReadRow, { name: L.t('pay.taskDue'), hint: i.task && i.moves ? L.t('pay.moves', { n: i.moves }) : null,}
          , i.task ? L.fmtDate(i.task.due, { year: true }) : (i.epic ? L.t('pay.noTask') : L.t('pay.beforeJira'))
        )
      )
      , moves.length ? (
        React.createElement(PrefGroup, { title: L.t('pay.movesTitle', { n: i.moves }),}
          , moves.map((h, k) => (
            React.createElement(ReadRow, { key: k, name: short(h.at), hint: name(h.by),}
              , React.createElement('span', { className: "cr-num",}, short(h.from), " → "  , short(h.to)), " ", React.createElement('span', { className: "cr-pay__latetag",}, L.fmtShift(NS.GanttRules.shift(h.from, h.to)))
            )))
        )) : null
      , React.createElement(PrefGroup, { title: L.t('pay.invoices'), empty: p.invoices.length ? null : L.t('pay.noInvoices'),}
        , p.invoices.map((v) => (
          React.createElement(ReadRow, { key: v.number, name: v.number,}, React.createElement('span', { className: "cr-num",}, short(v.date), " · "  , money(v.amount)))))
      )
      , React.createElement(PrefGroup, { title: L.t('pay.received'), empty: i.receipts.length ? null : L.t('pay.noReceived'),}
        , i.receipts.map((r, k) => {
          // under the day: the invoice it paid (when there are several), what the money became and what is still held
          const subs = [].concat(
            r.invoice && p.invoices.length > 1 ? [React.createElement('span', { key: "i",}, r.invoice)] : [],
            foreign ? r.conversions.map((c, n) => (
              React.createElement('span', { key: 'c' + n,}, L.t('pay.converted', { date: short(c.date), amount: money(c.amount), rate: rateFmt(L, c.rate), usd: usd(c.usd) }), c.fx ? ' · ' : '', fx(c.fx, 'pay.fx')))) : [],
            foreign && r.held > 0 ? [React.createElement('span', { key: "h",}, L.t('pay.held', { amount: money(r.held) }))] : []);
          return (
            React.createElement(Pref, { key: k, name: L.fmtDate(r.date, { short: true, year: true }), hint: subs.length ? React.createElement('span', { className: "cr-pref__lines",}, subs) : null, field: true,}
              , React.createElement('div', { className: "cr-recv",}
                , React.createElement('div', { className: "cr-recv__vals",}
                  , React.createElement('span', { className: "cr-num cr-recv__amount" ,}, money(r.amount))
                  , foreign ? (
                    React.createElement('span', { className: "cr-recv__fx cr-num" ,}
                      , r.rateMissing ? React.createElement('span', { className: "cr-paystate cr-paystate--overdue" , 'data-tip': L.t('pay.rateMissingTip'),}, L.t('pay.rateMissing'))
                        : React.createElement('span', null, rateFmt(L, r.rate), " " , React.createElement('span', { className: "cr-ratesrc", 'data-tip': L.t('pay.rateSrc.' + r.rateSource + 'Tip'),}, L.t('pay.rateSrc.' + r.rateSource)))
                      , ' · ', r.rateMissing ? '≈ ' : '', usd(r.usd)
                    )) : null
                )
                , rowActs(short(r.date) + ' · ' + money(r.amount), r.index)
              )
            ));
        })
        , i.receipts.length ? (
          React.createElement(ReadRow, { name: L.t('pay.recv.total'), hint: foreign ? React.createElement('span', { className: "cr-pref__lines",}
            , React.createElement('span', null, (i.rateMissing ? '≈ ' : '') + L.t('pay.receivedFx', { usd: usd(i.receivedUsd) }))
            , i.fx ? React.createElement('span', null, fx(i.fx, 'pay.fxTotal')) : null
            , i.held > 0 ? React.createElement('span', null, L.t('pay.held', { amount: money(i.held) })) : null) : null,}
            , React.createElement('b', { className: "cr-num",}, L.t('pay.recv.totalOf', { sum: money(i.received), total: money(p.amount), pct: Math.round(i.share * 100) }))
          )) : null
      )
      /* commissions paid out of this payment (an agency's share, a referral): shown once money came, or when one is tied to it */
      , fees.length || (costEdit && i.receipts.length) ? React.createElement(FeeRows, { data: data, list: fees, onOpen: (id) => setMode({ kind: 'fee', id }),
        onAdd: costEdit ? () => setMode({ kind: 'fee' }) : null,} ) : null
      , p.log ? React.createElement(ChangeLog, { data: data, log: p.log,} ) : null
    )
  );
}

Object.assign(NS, { PaymentDialog });

// src/shell/costDialog.jsx
/**
 * A procurement in its window: what it is, what it costs, its history; added, changed or removed in place.
 *
 * @remarks
 * The page writes procurements into our database on the local server (never Jira), like receipts: every change
 * carries who made it and a required comment, kept in the procurement's history. The window is the Settings window's
 * pattern (Dialog without the parts list), like PaymentDialog: grouped cards of rows, the name and hint on the left,
 * every field in one column on the right, the buttons in a bar at the foot. What the editing windows share - the form's
 * state, «Изменение», the foot, the history - is editKit.jsx's.
 * @module
 */

/** A procurement's amount as it is paid: «150 $ в месяц», «2 990 $ в год», «1 200 € разово»; `exact` keeps the cents. */
function costAmount(L, c, exact) {
  return L.t('cost.amount.' + c.billing, { money: L.fmtMoney(c.amount, c.currency, exact ? { exact: true } : undefined) });
}

/** A procurement's dates: «с 1 июн 2026», «1 мар 2026 – 28 фев 2027», a one-off's day «15 дек 2026». */
function costDates(L, c) {
  const f = (d) => L.fmtDate(d, { year: true, short: true });
  if (c.billing === 'once') return f(c.from);
  return c.to ? f(c.from) + ' – ' + f(c.to) : L.t('cost.since', { date: f(c.from) });
}

/**
 * One procurement in a modal window: a new one, or one opened from the «Закупки» table, its fields ready to change.
 *
 * @remarks
 * Props: `data`, `costId` (an id, or `new`), `onClose`, `edit` (the host's saving: `{people, author, onAuthor, getRate,
 * onSave(next, change)}`; without it every field is read-only and the window only shows), `defaults` (a new one's
 * first values: a payment's window opens «Новая закупка» as a commission tied to itself - `{kind: 'fee', payments, project}`).
 *
 * A commission or referral fee (`Тип` «Комиссия», by the PO's direction of 4 Dec 2026; GanttCosts): paid once, on a
 * day - no «Как платим» and no seats; «Кому» is optional; «За какие оплаты» (MultiSelect: the client payments money
 * came for, one or several) - its cost goes to their projects by the money each brought, said under the field
 * («Делится по проектам: Biohackers World — GEO 63 %, Move Plus — GEO 37 %»); with none chosen, «Относится к» as for
 * any purchase. Any one-off in another currency than the reporting one asks the rate of its day (DayRateRows: the
 * NBU's, or typed), as a receipt does.
 *
 * The window (Dialog, 720 px, no parts list): its title is «Новая закупка» or the procurement's name with its state.
 * Four cards, every field in one column on the right so they line up:
 * - «Что покупаем»: Название (required), Поставщик, Тип (a menu: Инструмент / Подрядчик / Разовая покупка / Комиссия), Относится к (a
 *   project - a direct cost of it; or «Общие — вся компания» - shared, spread over the projects later, in the P&L)
 * - «Сколько и когда»: Сумма with its currency (0 or more: a free plan is still listed), Как платим (Каждый месяц /
 *   Раз в год / Разово), В месяц (worked out, in the reporting currency), С (a one-off: Дата оплаты), По (optional,
 *   not before С; empty - until cancelled; not for a one-off)
 * - «Кто отвечает»: Мест (optional), Ответственный, Заметка
 * - «Изменение»: Комментарий (required: why) and Кто вносит (asked once; this browser remembers it)
 * Then «История изменений» of a saved one. The foot: «Удалить» on the left (a saved one), «Отмена» and «Сохранить»
 * (a new one: «Добавить») on the right; Enter saves. «Удалить» turns the window into its confirmation: what goes and
 * why (a comment), «Отмена» and a red «Удалить».
 *
 * Errors show under their field once it was left, or all at once on «Сохранить» with the focus on the first; while
 * the host saves the button spins and the fields are read-only; a failure stays in the foot with what was typed;
 * success closes the window and a Toast says what was saved.
 *
 * States: new, open (saved one), invalid, saving, failed, deleting (confirmation), read-only (no `edit`), not found.
 *
 * Used in: GanttApp, over the «Закупки» view (`item=` the procurement's id, `item=new` for a new one).
 */
function CostDialog({ data, costId, onClose, edit, defaults }) {
  const L = useI18n();
  const C = NS.GanttCosts, M = NS.GanttMoney;
  const isNew = costId === 'new';
  const old = isNew ? null : C.byId(data, costId);
  const ro = !edit;
  const [v, setV] = React.useState(() => Object.assign({ kind: 'tool', title: '', vendor: '', project: null, amount: null, currency: M.reporting(data),
    billing: 'month', from: data.today, to: null, seats: null, owner: null, note: '', payments: [] }, isNew ? defaults || {} : {}, old || {},
    // a commission is paid once, on a day
    (old || defaults || {}).kind === 'fee' ? { billing: 'once' } : {}));
  // a one-off in another currency is counted at the rate of its day (the NBU's, or typed), as a receipt
  const day = useDayRate(data, v.from, v.currency, edit ? edit.getRate : null, old ? { date: old.from, rate: old.rate, rateSource: old.rateSource, currency: old.currency } : null);
  const once = v.billing === 'once' || v.kind === 'fee';
  const fee = v.kind === 'fee';
  const [deleting, setDeleting] = React.useState(false);
  const set = (k) => (x) => setV((o) => Object.assign({}, o, { [k]: x }, k === 'kind' && x === 'fee' ? { billing: 'once' } : {}));
  const author = edit ? edit.author : null;
  const form = useEditForm((comment) => (deleting ? commentErrors(comment, author) : Object.assign({
    title: v.title.trim() ? null : 'cost.err.title',
    amount: v.amount != null && Number.isNaN(v.amount) ? 'err.number' : v.amount == null || v.amount < 0 ? 'cost.err.amount' : null,
    from: v.from ? null : 'err.date',
    rate: once && day.foreign ? (day.rate.v != null && Number.isNaN(day.rate.v) ? 'err.number' : bad(day.rate.v) ? 'err.rate' : null) : null,
    to: v.billing !== 'once' && v.to && v.from && v.to < v.from ? 'cost.err.to' : null,
    seats: v.seats != null && (Number.isNaN(v.seats) || v.seats < 1 || !Number.isInteger(v.seats)) ? 'cost.err.seats' : null,
  }, commentErrors(comment, author))));
  if (!isNew && !old) {
    return React.createElement(Dialog, { title: L.t('cost.panel'), onClose: onClose,}, React.createElement('p', { className: "cr-prefs__lead",}, L.t('cost.notFound')));
  }
  const e = (k) => { const x = form.err(k); return x ? L.t(x) : null; };
  const people = data.people;
  const where = (pid) => (pid ? (data.projects.find((p) => p.id === pid) || { name: pid }).name : L.t('cost.shared'));
  const who = (id) => (people.find((p) => p.id === id) || {}).name || id;
  const payLabel = (id) => { const p = NS.GanttPay.byKey(data, id); return p ? where(p.project) + ' · ' + p.title : id; };
  const payNames = (ids) => ((ids || []).length ? ids.map(payLabel).join(', ') : null);
  // the client payments a commission can be paid for: those money came for, newest first
  const payOptions = (data.payments || []).filter((p) => p.received.length || v.payments.indexOf(p.id) >= 0)
    .map((p) => ({ p, last: p.received.length ? p.received[p.received.length - 1].date : p.dueByContract }))
    .sort((a, b) => (a.last < b.last ? 1 : -1))
    .map(({ p, last }) => ({ value: p.id, label: where(p.project) + ' · ' + p.title, hint: L.fmtDate(last, { short: true }) + ' · ' + L.fmtMoney(NS.GanttPay.info(data, p).received, p.currency) }));
  const perMonth = v.amount != null && !Number.isNaN(v.amount) && v.amount >= 0 ? C.perMonth(data, v) : null;
  const saving = form.saving, lock = ro || saving;
  const done = () => onClose();
  // a commission tied to client payments belongs to their projects by the money each brought; its own project is the largest share
  const split = fee && v.payments.length ? C.shares(data, { kind: 'fee', payments: v.payments }) : null;
  const splitKeys = split ? Object.keys(split).sort((a, b) => split[b] - split[a]) : [];
  const save = () => {
    const next = Object.assign({}, old || { id: null, log: [] }, {
      kind: v.kind, title: v.title.trim(), vendor: (v.vendor || '').trim(), project: splitKeys.length ? splitKeys[0] : v.project || null, amount: v.amount, currency: v.currency,
      billing: once ? 'once' : v.billing, from: v.from, to: once ? null : v.to || null, seats: fee || v.seats == null ? null : v.seats,
      owner: v.owner || null, note: (v.note || '').trim(),
    });
    if (fee) next.payments = v.payments.slice(); else delete next.payments;
    if (once && day.foreign) { next.rate = day.rate.v; next.rateSource = day.rate.src; } else { delete next.rate; delete next.rateSource; }
    const change = old
      ? { action: 'cost.edit', summary: L.t('log.cost.edit', { what: diffText(L, [
        ['title', old.title, next.title], ['vendor', old.vendor, next.vendor], ['kind', old.kind, next.kind, (x) => L.t('cost.kind.' + x)],
        ['project', old.project, next.project, where], ['amount', costAmount(L, old), costAmount(L, next)],
        ['from', old.from, next.from, (x) => L.fmtDate(x, { short: true })], ['to', old.to, next.to, (x) => L.fmtDate(x, { short: true })],
        ['seats', old.seats, next.seats], ['owner', old.owner, next.owner, who], ['note', old.note || null, next.note || null],
        ['payments', payNames(old.payments), payNames(next.payments)]]) }) }
      : { action: 'cost.add', summary: L.t('log.cost.add', { title: next.title, amount: costAmount(L, next), where: where(next.project) }) };
    change.comment = form.comment.trim();
    return edit.onSave(next, change).then((res) => done(res, change));
  };
  const drop = () => {
    const change = { action: 'cost.delete', comment: form.comment.trim(), summary: L.t('log.cost.delete', { title: old.title, amount: costAmount(L, old) }) };
    return edit.onSave(old, change).then((res) => done(res, change));
  };
  const submit = form.submit(deleting ? drop : save, L);
  const st = old ? C.state(data, old) : null;
  const title = deleting ? L.t('cost.del.title', { title: old.title }) : isNew ? L.t('cost.form.add')
    : React.createElement('span', { className: "cr-dialog__titleline",}, React.createElement('span', null, old.title), React.createElement(Tag, { tone: st === 'active' ? 'good' : st === 'planned' ? 'new' : 'closed',}, L.t('cost.state.' + st)));
  const foot = edit ? (
    React.createElement(EditFoot, { form: form, danger: deleting, onSubmit: submit, onCancel: deleting ? () => setDeleting(false) : onClose,
      submitLabel: deleting ? L.t('form.delete') : isNew ? L.t('cost.addShort') : null,
      left: old && !deleting ? React.createElement(Button, { kind: "ghost", icon: "trash", onClick: saving ? undefined : () => setDeleting(true),}, L.t('form.delete')) : null,} )) : null;
  return (
    React.createElement(Dialog, { title: title, onClose: saving ? () => {} : onClose, foot: foot,}
      , React.createElement('form', { className: "cr-editform", ref: form.ref, noValidate: true, onSubmit: submit,}
        , deleting ? React.createElement('p', { className: "cr-prefs__lead",}, L.t('cost.del.body')) : (
          React.createElement(React.Fragment, null
            , React.createElement(PrefGroup, { title: L.t('cost.g.what'),}
              , React.createElement(Pref, { name: L.t('cost.f.title'), hint: L.t(fee ? 'cost.fee.titleHint' : 'cost.f.titleHint'), error: e('title'), field: true,}
                , (a) => React.createElement(TextInput, { ...a, value: v.title, onChange: set('title'), onBlur: form.leave('title'), readOnly: lock,} )
              )
              , React.createElement(Pref, { name: L.t(fee ? 'cost.f.vendorFee' : 'cost.f.vendor'), optional: true, field: true,}, (a) => React.createElement(TextInput, { ...a, value: v.vendor || '', onChange: set('vendor'), readOnly: lock,} ))
              /* four kinds with long names: a menu, not a segmented control (HIG: a few short segments) */
              , React.createElement(Pref, { name: L.t('cost.f.kind'), field: true,}
                , React.createElement(Select, { label: L.t('cost.f.kind'), value: v.kind, onChange: lock ? () => {} : set('kind'), options: C.KINDS.map((k) => ({ value: k, label: L.t('cost.kind.' + k) })),} )
              )
              , fee ? (
                React.createElement(Pref, { name: L.t('cost.f.payments'), hint: split ? L.t('cost.f.feeSplit', { split: splitKeys.map((k) => where(k) + ' ' + Math.round(split[k] * 100) + ' %').join(', ') }) : L.t('cost.f.paymentsHint'), field: true,}
                  , (a) => React.createElement('div', { id: a.id, tabIndex: -1,}, React.createElement(MultiSelect, { label: L.t('cost.f.payments'), options: payOptions, values: v.payments, onChange: set('payments'), placeholder: L.t('cost.f.paymentsNone'), readOnly: lock,} ))
                )) : null
              , !split ? (
                React.createElement(Pref, { name: L.t('cost.f.project'), hint: fee ? L.t('cost.f.feeProjectHint') : v.project ? L.t('cost.f.directHint') : L.t('cost.f.sharedHint'), field: true,}
                  , React.createElement(Select, { label: L.t('cost.f.project'), value: v.project || '', onChange: lock ? () => {} : (x) => set('project')(x || null),
                    options: [{ value: '', label: L.t('cost.shared') }].concat(NS.GanttView.byPriority(data.projects).map((p) => ({ value: p.id, label: p.name }))),} )
                )) : null
            )
            , React.createElement(PrefGroup, { title: L.t('cost.g.money'),}
              , React.createElement(Pref, { name: L.t('cost.f.amount'), error: e('amount'), field: true,}
                , (a) => (
                  React.createElement('div', { className: "cr-pref__pair",}
                    , React.createElement(NumberInput, { ...a, value: v.amount, onChange: set('amount'), decimals: 2, readOnly: lock,} )
                    , React.createElement(Select, { label: L.t('cost.f.currency'), value: v.currency, onChange: lock ? () => {} : set('currency'),
                      options: M.currencies(data).concat(M.currencies(data).indexOf(v.currency) < 0 ? [v.currency] : []).map((c) => ({ value: c, label: c })),} )
                  ))
              )
              , !fee ? (
                React.createElement(Pref, { name: L.t('cost.f.billing'), field: true,}
                  , React.createElement(Segmented, { label: L.t('cost.f.billing'), value: v.billing, onChange: lock ? () => {} : set('billing'), options: C.BILLING.map((b) => ({ value: b, label: L.t('cost.billing.' + b) })),} )
                )) : null
              , !once ? (
                React.createElement(ReadRow, { name: L.t('cost.col.month'), hint: L.t('cost.f.perMonthHint', { cur: M.reporting(data) }),}
                  , React.createElement('span', { className: "cr-num",}, perMonth == null ? '—' : L.fmtMoney(perMonth, M.reporting(data), { exact: true }))
                )) : null
              , React.createElement(Pref, { name: L.t(once ? 'cost.f.paidOn' : 'cost.f.from'), error: e('from'), field: true,}
                , (a) => React.createElement(DateField, { ...a, value: v.from, onChange: (x) => { set('from')(x); form.leave('from')(); }, today: data.today, readOnly: lock,} )
              )
              , once ? React.createElement(DayRateRows, { day: day, date: v.from, amount: v.amount, currency: v.currency, data: data, error: e('rate'), lock: lock,} ) : null
              , !once ? (
                React.createElement(Pref, { name: L.t('cost.f.to'), optional: true, hint: L.t('cost.f.toHint'), error: e('to'), field: true,}
                  , (a) => (
                    React.createElement(React.Fragment, null
                      , React.createElement(DateField, { ...a, value: v.to, onChange: (x) => { set('to')(x); form.leave('to')(); }, min: v.from || undefined, today: data.today, readOnly: lock,} )
                      , v.to && !lock ? React.createElement('span', { className: "cr-pref__note",}, React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => set('to')(null),}, L.t('cost.f.toClear'))) : null
                    ))
                )) : null
            )
            , React.createElement(PrefGroup, { title: L.t('cost.g.who'),}
              , !fee ? (
                React.createElement(Pref, { name: L.t('cost.f.seats'), optional: true, hint: L.t('cost.f.seatsHint'), error: e('seats'), field: true,}
                  , (a) => React.createElement(NumberInput, { ...a, value: v.seats, onChange: set('seats'), decimals: 0, readOnly: lock,} )
                )) : null
              , React.createElement(Pref, { name: L.t('cost.f.owner'), optional: true, field: true,}
                , React.createElement(Select, { label: L.t('cost.f.owner'), value: v.owner || '', onChange: lock ? () => {} : (x) => set('owner')(x || null),
                  options: [{ value: '', label: L.t('cost.f.ownerNone') }].concat(people.map((p) => ({ value: p.id, label: p.name }))),} )
              )
              , React.createElement(Pref, { name: L.t('cost.f.note'), optional: true, field: true,}, (a) => React.createElement(TextInput, { ...a, multiline: true, value: v.note || '', onChange: set('note'), readOnly: lock,} ))
            )
          )
        )
        , edit ? React.createElement(ChangeGroup, { form: form, edit: edit,} ) : null
        , old && !deleting ? React.createElement(ChangeLog, { data: data, log: old.log,} ) : null
      )
    )
  );
}

// @nocard - shown in PaymentDialog's card
/**
 * The commissions paid out of one client payment, as rows of a card in the payment's window: what and to whom, the
 * amount (and its value in $ in another currency), ✎ to open it; a quiet «Добавить комиссию» under them.
 *
 * @remarks
 * Props: `data`, `list` (fees, GanttCosts), `onOpen(id)` (a fee's form, a state of the same window; absent - only
 * reads), `onAdd` (absent - no adding).
 */
function FeeRows({ data, list, onOpen, onAdd }) {
  const L = useI18n();
  const C = NS.GanttCosts, rep = NS.GanttMoney.reporting(data);
  return (
    React.createElement(React.Fragment, null
      , React.createElement(PrefGroup, { title: L.t('cost.feesOf'), empty: list.length ? null : L.t('cost.feeNone'),}
        , list.map((c) => (
          React.createElement(Pref, { key: c.id, name: c.title, hint: [L.fmtDate(c.from, { short: true, year: true }), c.vendor, c.note].filter(Boolean).join(' · '), field: true,}
            , React.createElement('div', { className: "cr-recv",}
              , React.createElement('div', { className: "cr-recv__vals",}
                , React.createElement('span', { className: "cr-num cr-recv__amount" ,}, L.fmtMoney(c.amount, c.currency, { exact: true }))
                , c.currency !== rep ? React.createElement('span', { className: "cr-recv__fx cr-num" ,}, c.rate ? rateFmt(L, c.rate) + ' · ' : '≈ ', L.fmtMoney(C.onceUsd(data, c), rep, { exact: true })) : null
              )
              , onOpen ? React.createElement('span', { className: "cr-rowacts",}, React.createElement(IconButton, { icon: "pencil", label: L.t('pay.rowEdit', { what: c.title }), onClick: () => onOpen(c.id),} )) : null
            )
          )))
      )
      , onAdd ? React.createElement('div', { className: "cr-prefs__more",}, React.createElement(Button, { kind: "ghost", icon: "plus", onClick: onAdd,}, L.t('cost.addFee'))) : null
    )
  );
}

Object.assign(NS, { CostDialog, FeeRows, costAmount, costDates });

// src/shell/financeDialogs.jsx
/**
 * The money in the setup and windows: people's pay, edited in place in the people's setup (usePayDraft, PayPeriods), and a
 * project's money with its budget (from «Финансы»).
 *
 * @remarks
 * Both are Settings-pattern windows (Dialog, cards of Pref rows, the foot) on editKit.jsx: what the page writes here -
 * a rate, a budget - goes into our database on the local server with who and why, as payments and procurements do;
 * every other figure is computed (GanttFinance).
 *
 * | Window | Opened from | Writes |
 * | --- | --- | --- |
 * | PeopleSetupDialog (shellKit) | the gear in the People list's corner (`setup=people`) | rates from a day - by the hour or a monthly salary - in each person's row; fixing or removing one entered wrong; saved together with one comment |
 * | ProjectFinanceDialog | a project's row in «Проекты» (`item=fin:<project>`) | the project's budget (cost baseline) |
 * @module
 */

/** A money figure for a table or a row: a dash for nothing, a minus for a loss; `signed` writes the plus too. */
function finMoney(L, v, cur, signed) {
  if (v == null || Math.abs(v) < 0.5) return '—';
  return (v < 0 ? '−' : signed ? '+' : '') + L.fmtMoney(Math.abs(v), cur);
}

/** A share as a percent: «21 %», «−12 %» (the minus sign, as money); a dash when there is no base. */
const finPct = (L, v) => { if (v == null) return '—'; const n = Math.round(v * 100); return (n < 0 ? '−' : '') + Math.abs(n) + ' %'; };

/** How a rate reads: «34 $ в час», «3 200 $ в месяц»; «нет ставки» for none. */
function rateText(L, r) {
  return r ? L.t('fin.rate.' + r.basis, { money: L.fmtMoney(r.amount, r.currency) }) : L.t('fin.rate.none');
}

/**
 * Pay edited in place, in the people's setup: a draft of rate changes, checked and saved together with one comment.
 *
 * @remarks
 * Arguments: `data` (its people and `rates`), `edit` (the host's `{people, author, onAuthor, onSave(rate, change)}`).
 * Each person's row shows the rate in force today (else their latest, else an empty hourly one in the reporting
 * currency); a change of any of its four fields - how paid, the amount, the currency, from which day - is a draft for
 * that person. A change starts from today (a raise is one number) until a day is picked in «С». On saving, a draft whose «С» is the day one of the person's rates starts fixes that rate
 * (`rate.edit`); any other day adds a new rate from it (`rate.add`) - a raise never reprices the past. A period marked
 * in «Периоды» goes (`rate.delete`). A draft equal to the row it started from is no draft. Checks: an amount above
 * zero and a day, besides the comment and who.
 *
 * Returns `{valueOf(id), set(id, field, value), kindOf(id)` (`new` | `fix` | null)`, dropped(rateId), toggleDrop(rateId),
 * count, form, err(id, field), submit, discard}`.
 */
function usePayDraft(data, edit) {
  const L = useI18n();
  const F = NS.GanttFinance, M = NS.GanttMoney;
  const [draft, setDraft] = React.useState({});
  const [drops, setDrops] = React.useState({});
  const KEYS = ['basis', 'amount', 'currency', 'from'];
  const baseOf = (id) => {
    const r = F.rateOn(data, id, data.today) || F.ratesOf(data, id).slice(-1)[0];
    return r ? { basis: r.basis, amount: r.amount, currency: r.currency, from: r.from } : { basis: 'hour', amount: null, currency: M.reporting(data), from: null };
  };
  const valueOf = (id) => draft[id] || baseOf(id);
  const same = (a, b) => KEYS.every((key) => (a[key] == null ? null : a[key]) === (b[key] == null ? null : b[key]));
  const set = (id, k, x) => setDraft((d) => {
    const base = baseOf(id);
    const was = d[id] || Object.assign({}, base, { picked: false });
    const next = Object.assign({}, was, { [k]: x });
    // a change starts today - a raise is one number - until a day is picked: the rate's own day fixes that rate
    if (k === 'from') next.picked = true; else if (!was.picked) next.from = data.today;
    const o = Object.assign({}, d);
    if (same(next, base) || (!next.picked && same(Object.assign({}, next, { from: base.from }), base))) delete o[id]; else o[id] = next;
    return o;
  });
  const targetOf = (id) => { const v = draft[id]; return v ? F.ratesOf(data, id).find((r) => r.from === v.from && !drops[r.id]) || null : null; };
  const kindOf = (id) => (draft[id] ? (targetOf(id) ? 'fix' : 'new') : null);
  const ids = Object.keys(draft);
  const form = useEditForm((comment) => {
    const e = {};
    ids.forEach((id) => {
      const v = draft[id];
      e['amount:' + id] = v.amount != null && Number.isNaN(v.amount) ? 'err.number' : bad(v.amount) ? 'err.amount' : null;
      e['from:' + id] = v.from ? null : 'err.date';
    });
    return Object.assign(e, commentErrors(comment, edit ? edit.author : null));
  });
  const person = (id) => data.people.find((p) => p.id === id) || { id, name: id };
  const day = (iso) => L.fmtDate(iso, { short: true, year: true });
  const save = () => {
    const comment = form.comment.trim();
    const steps = [];
    Object.keys(drops).forEach((rid) => {
      const r = (data.rates || []).find((x) => x.id === rid);
      if (!r) return;
      steps.push(() => edit.onSave(r, { action: 'rate.delete', comment, summary: L.t('log.rate.delete', { name: person(r.person).name, rate: rateText(L, r), date: day(r.from) }) })
        .then(() => setDrops((d) => { const o = Object.assign({}, d); delete o[rid]; return o; })));
    });
    ids.forEach((id) => {
      const v = draft[id];
      const was = targetOf(id);
      const next = Object.assign({}, was || { id: null, log: [] }, { person: id, basis: v.basis, amount: v.amount, currency: v.currency, from: v.from });
      const summary = was
        ? L.t('log.rate.edit', { name: person(id).name, what: diffText(L, [['basis', was.basis, next.basis, (x) => L.t('fin.basis.' + x)],
          ['amount', L.fmtMoney(was.amount, was.currency), L.fmtMoney(next.amount, next.currency)]]) })
        : L.t('log.rate.add', { name: person(id).name, rate: rateText(L, next), date: day(v.from) });
      steps.push(() => edit.onSave(next, { action: was ? 'rate.edit' : 'rate.add', comment, summary })
        .then(() => setDraft((d) => { const o = Object.assign({}, d); delete o[id]; return o; })));
    });
    // one after another: a failure stops there, and what went through leaves the draft
    return steps.reduce((p, f) => p.then(f), Promise.resolve());
  };
  return {
    valueOf, set, kindOf,
    dropped: (rid) => !!drops[rid],
    toggleDrop: (rid) => setDrops((d) => { const o = Object.assign({}, d); if (o[rid]) delete o[rid]; else o[rid] = true; return o; }),
    count: ids.length + Object.keys(drops).length,
    form,
    err: (id, k) => { const x = form.err(k + ':' + id); return x ? L.t(x) : null; },
    submit: form.submit(save, L),
    discard: () => { setDraft({}); setDrops({}); },
  };
}

// @nocard - shown in PeopleSetupDialog's card, under a person's row
/**
 * A person's pay periods under their row in the people's setup: each rate from its day (to the day before the next),
 * what it makes an hour when it is a salary, and 🗑 to mark one entered wrong for deletion (saved with the rest);
 * then the person's «История изменений» of pay.
 *
 * @remarks
 * Props: `data`, `person`, `pay` (from `usePayDraft`; absent - only reads).
 */
function PayPeriods({ data, person, pay }) {
  const L = useI18n();
  const F = NS.GanttFinance;
  const list = F.ratesOf(data, person.id);
  const rows = list.slice().reverse();
  const prevDay = (iso) => NS.GanttDates.isoOf(NS.GanttDates.dayNum(iso) - 1);
  const day = (iso) => L.fmtDate(iso, { short: true, year: true });
  const log = [].concat(...list.map((r) => r.log || []));
  return (
    React.createElement('div', { className: "cr-periods",}
      , rows.length ? (
        React.createElement('ol', { className: "cr-periods__list", 'aria-label': L.t('setup.pay.periodsOf', { name: person.name }),}, rows.map((r, k) => {
          const next = k > 0 ? rows[k - 1] : null;
          const gone = pay && pay.dropped(r.id);
          const span = next ? L.t('fin.rate.span', { from: day(r.from), to: day(prevDay(next.from)) })
            : L.t('fin.rate.since', { from: day(r.from) }) + (r.from > data.today ? ' · ' + L.t('fin.rate.planned') : '');
          return (
            React.createElement('li', { key: r.id, className: 'cr-periods__row' + (gone ? ' is-gone' : ''),}
              , React.createElement('span', { className: "cr-periods__span",}, span)
              , React.createElement('span', { className: "cr-periods__rate cr-num" ,}, rateText(L, r))
              , React.createElement('span', { className: "cr-periods__hint",}, gone ? L.t('setup.pay.dropped')
                : r.basis === 'month' ? L.t('fin.f.implied', { rate: L.fmtMoney(F.impliedHourly(data, person.id, r), NS.GanttMoney.reporting(data), { exact: true }), hours: Math.round(F.monthHours(data, person.id)) }) : null)
              , pay ? (gone ? React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: () => pay.toggleDrop(r.id),}, L.t('setup.pay.undrop'))
                : React.createElement(IconButton, { icon: "trash", label: L.t('setup.pay.drop', { what: rateText(L, r) + ' · ' + day(r.from) }), onClick: () => pay.toggleDrop(r.id),} )) : null
            ));
        }))
      ) : React.createElement('p', { className: "cr-prefs__lead",}, L.t('fin.rate.noneYet'))
      , log.length ? React.createElement(ChangeLog, { data: data, log: log,} ) : null
    )
  );
}

// @nocard - a state of ProjectFinanceDialog, shown in its card
/** The budget form of ProjectFinanceDialog: the cost baseline of the project, with who and why. */
function BudgetForm({ data, project, budget, forecast, edit, onBack, onClose, onSaved }) {
  const L = useI18n();
  const M = NS.GanttMoney;
  const [v, setV] = React.useState(() => ({ amount: budget ? budget.amount : null, currency: budget ? budget.currency : M.reporting(data) }));
  const form = useEditForm((comment) => Object.assign({
    amount: v.amount != null && Number.isNaN(v.amount) ? 'err.number' : bad(v.amount) ? 'err.amount' : null,
  }, commentErrors(comment, edit.author)));
  const e = (k) => { const x = form.err(k); return x ? L.t(x) : null; };
  const lock = form.saving;
  const save = () => {
    const next = Object.assign({}, budget || { project: project.id, log: [] }, { project: project.id, amount: v.amount, currency: v.currency });
    const money = (b) => L.fmtMoney(b.amount, b.currency);
    const summary = budget ? L.t('log.budget.edit', { from: money(budget), to: money(next) }) : L.t('log.budget.set', { amount: money(next) });
    return edit.onSave(next, { action: 'budget.set', summary, comment: form.comment.trim() }).then(onSaved);
  };
  const submit = form.submit(save, L);
  return (
    React.createElement(Dialog, { title: L.t('fin.budget.title', { name: project.name }), onClose: lock ? () => {} : onClose,
      foot: React.createElement(EditFoot, { form: form, onSubmit: submit, onCancel: onBack,} ),}
      , React.createElement('form', { className: "cr-editform", ref: form.ref, noValidate: true, onSubmit: submit,}
        , React.createElement('p', { className: "cr-prefs__lead",}, L.t('fin.budget.lead'))
        , React.createElement(PrefGroup, { title: L.t('fin.g.budget'),}
          , React.createElement(Pref, { name: L.t('fin.col.budget'), hint: L.t('fin.budget.hint', { eac: L.fmtMoney(forecast.eac, M.reporting(data)) }), error: e('amount'), field: true,}
            , (a) => (
              React.createElement('div', { className: "cr-pref__pair",}
                , React.createElement(NumberInput, { ...a, value: v.amount, onChange: (x) => setV((o) => Object.assign({}, o, { amount: x })), decimals: 2, readOnly: lock,} )
                , React.createElement(Select, { label: L.t('cost.f.currency'), value: v.currency, onChange: lock ? () => {} : (x) => setV((o) => Object.assign({}, o, { currency: x })),
                  options: M.currencies(data).concat(M.currencies(data).indexOf(v.currency) < 0 ? [v.currency] : []).map((c) => ({ value: c, label: c })),} )
              ))
          )
        )
        , React.createElement(ChangeGroup, { form: form, edit: edit,} )
      )
    )
  );
}

/**
 * A project's money in a window: the period's P&L, where it is heading to its end, and its budget.
 *
 * @remarks
 * Props: `data`, `projectId`, `period` (the «Финансы» view's: `month`, `quarter`, `year`, `all`), `onClose`, `edit`
 * (the host's `{people, author, onAuthor, onSave(budget, change)}`, `change.action` budget.set; without it the window
 * only reads).
 *
 * The window (Dialog, 720 px), titled with the project's name. Cards of read-only rows:
 * - the period («Квартал»): Получено, Часы, Труд, Закупки проекта, Общие (по часам), Маржа with its %
 * - «До конца проекта» (to its last due date): Затрачено всего, Осталось работы (hours still estimated, priced at
 *   their assignees' rates today; hours with no rate named), Закупки до конца, Прогноз (EAC), Бюджет (BAC),
 *   Отклонение (VAC, red below zero), По договорам, Прогноз маржи
 * - «История изменений» of its budget
 * The foot: «Задать бюджет» / «Изменить бюджет» - the budget form (the cost baseline: what the project's work and
 * purchases may cost in all; today's forecast is written under it for reference) is a state of the same window.
 *
 * States: open, no budget, over budget (VAC below zero), read-only, the budget form.
 *
 * Used in: GanttApp over the «Финансы» view (`item=fin:<project id>`).
 */
function ProjectFinanceDialog({ data, projectId, period, onClose, edit }) {
  const L = useI18n();
  const F = NS.GanttFinance;
  const cur = NS.GanttMoney.reporting(data);
  const project = data.projects.find((p) => p.id === projectId);
  const [mode, setMode] = React.useState(null);
  React.useEffect(() => { setMode(null); }, [projectId]);
  if (!project) return React.createElement(Dialog, { title: L.t('fin.projects'), onClose: onClose,}, React.createElement('p', { className: "cr-prefs__lead",}, L.t('fin.notFound')));
  const per = F.PERIODS.indexOf(period) >= 0 ? period : 'quarter';
  const r = F.pnl(data, per, { project: project.id }).rows[0];
  const f = r.forecast;
  const budget = F.budgetOf(data, project.id);
  const back = () => setMode(null);
  if (edit && mode) return React.createElement(BudgetForm, { data: data, project: project, budget: budget, forecast: f, edit: edit, onBack: back, onClose: onClose, onSaved: back,} );
  const m = (v, signed) => finMoney(L, v, cur, signed);
  // a loss in the danger ink; a variance keeps its sign, a margin writes none when it is a gain
  const loss = (v, signed) => (v != null && v <= -0.5 ? React.createElement('span', { className: "cr-fx is-loss" ,}, m(v)) : m(v, signed));
  return (
    React.createElement(Dialog, { title: project.name, onClose: onClose,
      foot: edit ? React.createElement(EditFoot, { submitLabel: L.t(budget ? 'fin.budget.edit' : 'fin.budget.set'), submitIcon: "pencil", onSubmit: () => setMode({ kind: 'budget' }),} ) : null,}
      , React.createElement(PrefGroup, { title: L.t('fin.period.' + per),}
        , React.createElement(ReadRow, { name: L.t('fin.col.received'),}, React.createElement('span', { className: "cr-num",}, r.estimated && r.received >= 0.5 ? '≈ ' : '', m(r.received)))
        , React.createElement(ReadRow, { name: L.t('fin.col.hours'),}, React.createElement('span', { className: "cr-num",}, L.fmtHours(Math.round(r.hours * 10) / 10)))
        , React.createElement(ReadRow, { name: L.t('fin.col.labour'), hint: r.unrated ? L.t('fin.unrated', { hours: L.fmtHours(Math.round(r.unrated)) }) : null,}, React.createElement('span', { className: "cr-num",}, m(r.labour)))
        , React.createElement(ReadRow, { name: L.t('fin.col.direct'),}, React.createElement('span', { className: "cr-num",}, m(r.direct)))
        , React.createElement(ReadRow, { name: L.t('fin.col.shared'), hint: L.t('fin.hint.shared'),}, React.createElement('span', { className: "cr-num",}, m(r.shared)))
        , React.createElement(ReadRow, { name: L.t('fin.col.margin'), hint: r.marginPct == null ? null : L.t('fin.sum.marginOf', { pct: finPct(L, r.marginPct) }),}, React.createElement('span', { className: "cr-num",}, loss(r.margin)))
      )
      , React.createElement(PrefGroup, { title: L.t('fin.toEndOf', { date: L.fmtDate(f.end, { short: true, year: true }) }),}
        , React.createElement(ReadRow, { name: L.t('fin.fc.actual'),}, React.createElement('span', { className: "cr-num",}, m(f.actual)))
        , React.createElement(ReadRow, { name: L.t('fin.fc.work'), hint: L.t('fin.fc.workHint', { hours: L.fmtHours(Math.round(f.remainingHours)) }) + (f.unratedHours ? ' · ' + L.t('fin.unrated', { hours: L.fmtHours(Math.round(f.unratedHours)) }) : ''),}
          , React.createElement('span', { className: "cr-num",}, m(f.remainingLabour)))
        , React.createElement(ReadRow, { name: L.t('fin.fc.direct'),}, React.createElement('span', { className: "cr-num",}, m(f.remainingDirect)))
        , React.createElement(ReadRow, { name: L.t('fin.col.eac'), hint: L.t('fin.hint.eac'),}, React.createElement('b', { className: "cr-num",}, m(f.eac)))
        , React.createElement(ReadRow, { name: L.t('fin.col.budget'), hint: budget ? null : L.t('fin.budget.none'),}, React.createElement('span', { className: "cr-num",}, m(f.bac)))
        , React.createElement(ReadRow, { name: L.t('fin.col.vac'), hint: L.t('fin.hint.vac'),}, React.createElement('span', { className: "cr-num",}, f.vac == null ? '—' : loss(f.vac, true)))
        , React.createElement(ReadRow, { name: L.t('fin.fc.contract'),}, React.createElement('span', { className: "cr-num",}, m(f.contract)))
        , React.createElement(ReadRow, { name: L.t('fin.fc.margin'), hint: L.t('fin.fc.marginHint'),}, React.createElement('span', { className: "cr-num",}, f.forecastMargin == null ? '—' : loss(f.forecastMargin)))
      )
      , budget ? React.createElement(ChangeLog, { data: data, log: budget.log,} ) : null
    )
  );
}

Object.assign(NS, { usePayDraft, PayPeriods, ProjectFinanceDialog, finMoney, finPct, rateText });

// src/screens/viewModel.js
/**
 * What the three timeline views share: the filters, the time range, the compared plan and the links.
 * @module
 */

/**
 * The views' shared reading of the data: which items the filters keep, the time range, and the compared plan.
 *
 * @remarks
 * - `context(data, {filters, compare, warnings, L})` returns `{matches(item), hasMatch(key), range, plan, compareOf(item),
 *   warnCount(key), warnedKeys}` for one render; `L` (from `useI18n`) writes the compare tags, Russian when absent
 * - the warnings are grouped by key once per render, so `warnCount` is a lookup, not a pass over every warning
 * - a parent row stays when a descendant matches, so a matching sub-task is never shown without its story and epic
 * - «Only problems» keeps an item with a warning, or with a descendant that has one
 *
 * @invariant every view filters through `matches`: the three views and the Problems count always agree.
 */
const GanttView = (function () {
  const D = NS.GanttDates;

  /**
   * What every view needs to draw the filtered plan: `{matches, hasMatch, range, plan, compareOf, counts, warnCount,
   * warnedKeys, kidsOf}`.
   *
   * @remarks
   * `opts` - `filters`, `warnings`, `compare` (ISO or `null`), `L`. `matches(item)` applies the filters to the item
   * itself; `hasMatch(key)` is true when the item or anything under it matches; `range` is the days to draw;
   * `compareOf(item)` gives its tag and baseline on the compared day.
   */
  function context(data, opts) {
    const f = opts.filters;
    const L = opts.L || NS.GanttI18n.make('ru');
    const warnings = opts.warnings || [];
    const byKey = new Map();
    warnings.forEach((w) => { if (w.key) byKey.set(w.key, (byKey.get(w.key) || 0) + 1); });
    const warnedKeys = new Set(byKey.keys());
    const ix = NS.GanttIndex.of(data);
    const kidsOf = (key) => ix.kids(key);
    const people = (i) => [i.assignee].concat(kidsOf(i.key).filter((s) => s.type === 'subtask').map((s) => s.assignee));

    const fp = chosen(f.project), fw = chosen(f.person), fs = chosen(f.status);
    const statusOf = (i) => (i.status === 'Blocked' ? 'blocked' : i.cat);
    function selfMatch(i) {
      if (fp && !fp.includes(i.project)) return false;
      if (fw && !people(i).some((p) => fw.includes(p))) return false;
      if (fs && !fs.includes(statusOf(i))) return false;
      if (f.onlyProblems && !warnedKeys.has(i.key)) return false;
      if (f.onlyDated && NS.GanttRules.ongoing(data, i.project)) return false;
      if (f.onlyPayments && !(i.invoice || (i.type === 'epic' && NS.GanttPay.forEpic(data, i.key).length))) return false;
      return true;
    }
    const memo = {};
    function hasMatch(key) {
      if (key in memo) return memo[key];
      const i = data.byKey[key];
      memo[key] = false;
      const r = selfMatch(i) || kidsOf(key).some((k) => hasMatch(k.key));
      memo[key] = r;
      return r;
    }

    const range = ix.memo('range', 'all', () => {
      let lo = Infinity, hi = -Infinity;
      data.items.forEach((i) => {
        if (i.start) lo = Math.min(lo, D.dayNum(i.start));
        if (i.due) hi = Math.max(hi, D.dayNum(i.due));
      });
      // payments too: a coin paid before the first task began, or due after the last one, stays on the chart
      (data.payments || []).forEach((p) => {
        const f = NS.GanttPay.info(data, p);
        [f.solid, f.contract, f.expected].forEach((d) => { if (d) { lo = Math.min(lo, D.dayNum(d)); hi = Math.max(hi, D.dayNum(d)); } });
      });
      return { from: D.mondayOf(lo) - 7, to: hi + 21 };
    });

    const plan = opts.compare ? NS.GanttRules.planAt(data, opts.compare) : null;
    function compareOf(i) {
      if (!plan) return null;
      const p = plan[i.key];
      if (!p.existed) return { tag: { tone: 'new', text: L.t('tag.new') }, baseline: null, shift: 0 };
      const shift = NS.GanttRules.shift(p.due, i.due) || 0;
      const tag = p.closedAfter ? { tone: 'closed', text: L.t(i.status === 'Canceled' ? 'tag.canceled' : 'tag.closed') } : null;
      return { tag, baseline: { start: p.start, due: p.due }, shift };
    }
    function counts() {
      const c = { later: 0, earlier: 0, added: 0, closed: 0 };
      if (!plan) return c;
      data.items.forEach((i) => {
        if (i.type === 'subtask' || !hasMatch(i.key)) return;
        const p = plan[i.key];
        if (!p.existed) { c.added++; return; }
        if (p.closedAfter) c.closed++;
        const s = NS.GanttRules.shift(p.due, i.due);
        if (s > 0) c.later++; else if (s < 0) c.earlier++;
      });
      return c;
    }
    const warnCount = (key) => byKey.get(key) || 0;

    return { matches: selfMatch, hasMatch, range, plan, compareOf, counts, warnCount, warnedKeys, kidsOf };
  }

  /** The warnings the filters leave: an item's warning when its item matches, a person's when the person does. */
  function visibleWarnings(data, warnings, filters) {
    const ctx = context(data, { filters: Object.assign({}, filters, { onlyProblems: false }), warnings });
    const fp = chosen(filters.project), fw = chosen(filters.person), fs = chosen(filters.status);
    const worksIn = NS.GanttIndex.of(data).memo('worksIn', fp ? fp.join(',') : 'all', () => new Set(data.items
      .filter((i) => i.type === 'subtask' && fp && fp.includes(i.project)).map((i) => i.assignee)));
    return warnings.filter((w) => {
      if (w.payment && !w.key) return !fp || fp.includes(w.project);
      if (w.key) return ctx.matches(data.byKey[w.key]);
      const works = !fp || worksIn.has(w.person);
      return works && (!fw || fw.includes(w.person)) && !fs;
    });
  }

  /**
   * What a list filter keeps: `null` for everything (nothing chosen), else the chosen values. A filter (`project`,
   * `person`, `status`) is a list - several projects, people or statuses at once; nothing chosen means all.
   */
  function chosen(list) {
    if (list == null || list === 'all') return null;
    const v = Array.isArray(list) ? list : [list];
    return v.length ? v : null;
  }

  /** The «Blocks» links among the given rows' items, each marked critical or broken. */
  function linksFor(data, keys, critical) {
    const set = new Set(keys);
    const out = [];
    keys.forEach((k) => {
      const a = data.byKey[k];
      a.blocks.forEach((b) => {
        if (!set.has(b)) return;
        const c = data.byKey[b];
        const broken = !!(a.due && c.start && D.dayNum(c.start) <= D.dayNum(a.due) && a.cat !== 'done');
        out.push({ from: k, to: b, critical: critical.has(k) && critical.has(b), broken });
      });
    });
    return out;
  }

  /**
   * One payment as `PaymentMarker` props. `opts.amount` writes the amount after the coin (Payments view, invoice
   * rows); `opts.tail` draws the dotted tail from the milestone's day (Portfolio and Project views).
   */
  function payMarker(data, p, L, opts) {
    const o = opts || {};
    const i = NS.GanttPay.info(data, p);
    const amount = L.fmtMoney(p.amount, p.currency);
    const state = L.t('pay.tone.' + (i.tone === 'invoiced' && i.state === 'partly' ? 'partly' : i.tone));
    const ms = i.epic ? (i.epic.cat === 'done' && i.epic.closed ? i.epic.closed : i.epic.due) : null;
    return { id: p.id, task: p.task, solid: i.solid, contract: i.contract, tone: i.tone, late: o.amount ? i.late : 0,
      owedTo: i.overdue ? data.today : null, owedDays: i.overdueDays, raw: amount,
      // after acceptance: a tail from the diamond to the coin; a prepayment: from the coin to the start of the work
      tailFrom: o.tail && p.trigger !== 'before' ? ms : null, tailTo: o.tail && p.trigger === 'before' && i.epic ? i.epic.start || null : null,
      amount: o.amount ? amount : null,
      moves: i.moves,
      label: L.t('pay.marker', { title: p.title, amount, state, date: L.fmtDate(i.solid) })
        + (i.moves ? '. ' + L.t('pay.movesTip', { n: i.moves, path: i.task.history.filter((h) => h.field === 'due').map((h) => L.fmtDate(h.from, { short: true })).concat(L.fmtDate(i.task.due, { short: true })).join(' → ') }) : '') };
  }

  /**
   * The plan with the projects Settings leaves out removed: switched off (`hiddenProjects`), and, when
   * `emptyProjects` is `hide`, those with no milestone and no open item. Items, payments and lookups go with their
   * project. `full` is the whole plan (for a person's load and, by the setting, the money); `hiddenCount` and
   * `hiddenIds` say what was left out; `hiddenPeople` (the people Settings switches off) travels with it for
   * `GanttRules.assigned`. The same object comes back while nothing changed.
   */
  /**
   * The plan with what Settings sets over the plan's own: a project's priority (1…100, 100 first; 0 none yet), a person's working
   * hours a month (`hoursMonth`, their load's norm), and people in the order Settings keeps. Nothing else changes; with nothing set it is the plan itself.
   */
  function withSettings(data, settings) {
    const pr = settings.priorities || {};
    const dl = settings.deadlines || {};
    const pp = settings.people || {};
    const po = settings.peopleOrder || [];
    if (!Object.keys(pr).length && !Object.keys(dl).length && !Object.keys(pp).length && !po.length) return data;
    const at = (id) => { const i = po.indexOf(id); return i < 0 ? 1e6 : i; };
    return Object.assign({}, data, {
      projects: data.projects.map((p) => (pr[p.id] != null || dl[p.id] ? Object.assign({}, p, pr[p.id] != null ? { priority: pr[p.id] } : {}, dl[p.id] ? { deadlines: dl[p.id] } : {}) : p)),
      people: data.people.map((p) => {
        const x = pp[p.id];
        if (!x) return p;
        const o = Object.assign({}, p);
        if (x.hours != null) o.hoursMonth = x.hours;
        return o;
      }).map((p, k) => ({ p, k })).sort((a, b) => at(a.p.id) - at(b.p.id) || a.k - b.k).map((x) => x.p),
    });
  }

  /**
   * The plan without the projects switched off in Settings (and, when set, those with nothing left to do).
   *
   * @remarks
   * Adds `full` (the whole plan), `hiddenCount`, `hiddenIds`, `switchedOff` and `hiddenPeople`; the same object comes
   * back when nothing is hidden. Payments and procurements of hidden projects go with them (shared procurements stay).
   */
  function visiblePlan(data, settings) {
    const off = new Set(settings.hiddenProjects || []);
    const empty = (pid) => !data.items.some((i) => i.project === pid && ((i.type === 'epic' && !i.loe) || (i.type !== 'epic' && i.cat !== 'done')));
    const hiddenIds = data.projects.filter((p) => off.has(p.id) || (settings.emptyProjects === 'hide' && empty(p.id))).map((p) => p.id);
    const hiddenPeople = settings.hiddenPeople || [];
    if (!hiddenIds.length) return Object.assign(Object.create(data), { full: data, hiddenCount: 0, hiddenIds: [], switchedOff: 0, hiddenPeople });
    const gone = new Set(hiddenIds);
    const items = data.items.filter((i) => !gone.has(i.project));
    const byKey = {};
    items.forEach((i) => { byKey[i.key] = i; });
    return Object.assign({}, data, {
      projects: data.projects.filter((p) => !gone.has(p.id)), items, byKey,
      payments: (data.payments || []).filter((p) => !gone.has(p.project)),
      // a switched-off project's procurements go with it; the shared ones (no project) stay
      costs: (data.costs || []).filter((c) => !c.project || !gone.has(c.project)),
      full: data, hiddenCount: hiddenIds.length, hiddenIds, switchedOff: data.projects.filter((p) => off.has(p.id)).length, hiddenPeople,
    });
  }

  /** The warnings of the visible projects and people (a person switched off brings no overNorm or dayOff). */
  function onlyVisible(plan, warnings) {
    const people = new Set(plan.hiddenPeople || []);
    if (people.size) warnings = warnings.filter((w) => !((w.rule === 'overNorm' || w.rule === 'dayOff') && people.has(w.person || (w.args && w.args.person))));
    if (!plan.hiddenCount) return warnings;
    const gone = new Set(plan.hiddenIds);
    const full = plan.full;
    return warnings.filter((w) => {
      const pid = w.project || (w.key && full.byKey[w.key] && full.byKey[w.key].project);
      return !pid || !gone.has(pid);
    });
  }

  /**
   * Projects in priority order: ranked ones (1…100) highest first, then those with 0 (no priority yet); each group by
   * name.
   *
   * @remarks
   * `prioOf(p)` reads a priority other than `p.priority` (Settings' list, while it is being edited). The one order of
   * Portfolio, the Project picker and filter, Payments, Settings' list and the project opened by default.
   */
  function byPriority(list, prioOf) {
    const at = prioOf || ((p) => p.priority);
    const rank = (p) => (at(p) > 0 ? at(p) : -1);
    return list.slice().sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
  }

  return { byPriority, context, visibleWarnings, chosen, linksFor, payMarker, withSettings, visiblePlan, onlyVisible };
})();

NS.GanttView = GanttView;

// src/screens/PortfolioView.jsx
/**
 * One row per project, its milestones as diamonds.
 * @module
 */

/** A project's SPI and CPI as its row's two figure cells (`GanttRow.cols`): the index, its tone and word; none before there is a base. */
function evmCols(v, L, ongoing) {
  if (!v) return null;
  const R = NS.GanttRules;
  const f = (x) => (x == null ? '—' : x.toFixed(2).replace('.', L.lang === 'en' ? '.' : ','));
  const cell = (k) => ({ text: f(v[k]), tone: R.evmTier(v[k]), word: R.evmTier(v[k]) ? L.t('evm.st.' + k + '.' + R.evmTier(v[k])) : null });
  // ongoing work has no schedule to judge: its SPI cell says so in words, not a figure
  return { spi: ongoing ? { text: '—', tone: null, word: L.t('meta.ongoing') } : cell('spi'), cpi: cell('cpi') };
}

/**
 * The Portfolio view: every project as one row in priority order, its milestones on their epics' due dates.
 *
 * @remarks
 * `empty` - what to draw when the filters leave no row (the page passes its no-match state).
 * Answers «which milestones are late or at risk this month?». Props: `data`, `filters`, `zoom`, `compare` (ISO or
 * `null`), `warnings` (the visible ones), `selectedKey`, `flashKey`, `onOpen(key)` (a diamond), `onProject(id)` (a
 * project's name opens the Project view).
 *
 * A milestone is late when its due date has passed and its epic is not done; at risk when an item of the epic ends
 * after it or starts before its blocker ends. Both get the red mark. The LOE epic is a lane, never a milestone, so it
 * does not appear here. While comparing, a hollow diamond marks where the milestone stood on the compared day.
 *
 * A payment tied to a milestone hangs off its diamond by a dotted tail; one tied to none (an advance, a monthly
 * fee) is a coin on its own day. A project with milestones that lack a due date says «без срока: N» in its note
 * (the label column); nothing is written on the timeline, so no word lies over the dates.
 *
 * On top, the company's earned value (EvmCard, every project shown summed: the portfolio roll-up). Three figure
 * columns at the label column's right end give each project's priority («—» while it has none: «приоритет не задан»
 * for readers), SPI and CPI (with the status icon); «i» in each heading says what it is. The note keeps the
 * milestones, how many are at risk and how many lack a due date, so nothing in it is cut off.
 *
 * `onSetup()` - the gear in the list's corner: sets up the projects (which show, their order, their figures).
 *
 * Used in: GanttApp.
 *
 * @invariant projects are ordered by the priority page («Which project goes first?», `GanttView.byPriority`): a project
 * with priority 0 has none yet («приоритет не задан», never a warning) and comes after the ranked ones, by name.
 */
function PortfolioView({ data, filters, zoom, compare, warnings, selectedKey, flashKey, onOpen, onProject, onSetup, empty }) {
  const L = useI18n();
  const sum = useShowSummary();
  const D = NS.GanttDates;
  const ctx = NS.GanttView.context(data, { filters, compare, warnings, L });
  const T = D.dayNum(data.today);
  const riskRules = new Set(['afterMilestone', 'beforeBlocker']);
  const rows = NS.GanttView.byPriority(data.projects).filter((p) => {
    return data.items.some((i) => i.project === p.id && i.type === 'epic' && ctx.hasMatch(i.key));
  }).map((p) => {
    const ongoing = NS.GanttRules.ongoing(data, p.id);
    const epics = data.items.filter((i) => i.project === p.id && i.type === 'epic' && !i.loe && ctx.hasMatch(i.key));
    const ms = epics.map((e) => {
      const late = !!(e.due && D.dayNum(e.due) < T && e.cat !== 'done');
      const risk = warnings.some((w) => riskRules.has(w.rule) && w.key && data.byKey[w.key].epic === e.key);
      const cmp = ctx.compareOf(e);
      return { key: e.key, due: e.due, title: e.title, late, risk, baselineDue: cmp && cmp.baseline ? cmp.baseline.due : null };
    });
    const nLate = ms.filter((m) => m.late || m.risk).length;
    // a milestone with no due date has no place on the timeline: the row says so instead of staying silently blank
    const undated = ms.filter((m) => !m.due);
    const nProb = warnings.filter((w) => w.project === p.id || (w.key && data.byKey[w.key] && data.byKey[w.key].project === p.id)).length;
    const pays = epics.reduce((a, e) => a.concat(NS.GanttPay.forEpic(data, e.key)), []).map((x) => NS.GanttView.payMarker(data, x, L, { tail: true }))
      // payments tied to no milestone (an advance, a monthly fee): a coin on its own day, no tail
      .concat(NS.GanttPay.forProject(data, p.id).filter((x) => !x.epic).map((x) => NS.GanttView.payMarker(data, x, L)));
    return {
      id: p.id, kind: 'project', label: p.name, anchor: 'project:' + p.id,
      // ongoing work (no end date) says so, and its undated milestones are not counted as missing dates
      meta: (ongoing ? L.t('meta.ongoing') + ' · ' : '') + L.plural(ms.length, { ru: ['веха', 'вехи', 'вех'], en: ['milestone', 'milestones'] })
        + (nLate ? ' · ' + L.t('meta.late', { n: nLate }) : '') + (undated.length && !ongoing ? ' · ' + L.t('meta.noDue', { n: undated.length }) : ''),
      cols: Object.assign({ prio: p.priority > 0 ? { text: String(p.priority), tone: null, word: null } : { text: '—', tone: null, word: L.t('meta.noPriority') } },
        evmCols(NS.GanttRules.evm(data, { project: p.id }), L, ongoing)),
      warn: nProb, milestones: ms, pays, onLabelClick: () => onProject(p.id),
    };
  });
  if (!rows.length) return empty || null;
  return (
    React.createElement('div', { className: "cr-stack",}
      , sum ? React.createElement(EvmCard, { evm: NS.GanttRules.evm(data, { all: true }), title: L.t('evm.company'), today: data.today,} ) : null
      , React.createElement('div', { className: "cr-stack__chart",}
        , React.createElement(GanttGrid, { corner: L.t('grid.project'), setup: onSetup ? { label: L.t('setup.projects'), onClick: onSetup } : null, columns: [
          { key: 'prio', label: L.t('grid.prio'), tip: L.t('grid.prioTip'), width: NS.tokenPx('col-w-fig') },
          { key: 'spi', label: L.t('evm.spi'), tip: L.t('evm.tip.spi'), width: NS.tokenPx('col-w-fig') },
          { key: 'cpi', label: L.t('evm.cpi'), tip: L.t('evm.tip.cpi'), width: NS.tokenPx('col-w-fig') }], rows: rows, from: ctx.range.from, to: ctx.range.to, zoom: zoom, today: data.today, links: [], onOpen: onOpen, selectedKey: selectedKey, flashKey: flashKey,} )
      )
    )
  );
}

NS.PortfolioView = PortfolioView;

// src/screens/ProjectView.jsx
/**
 * The chosen projects (one or several): their milestones, their work in order, the critical path.
 * @module
 */

/**
 * The Project view: the chosen projects' epics as summary bars with their milestones, stories and tasks under them,
 * sub-tasks folded, the «Blocks» arrows and the critical path.
 *
 * @remarks
 * `empty` - what to draw when the filters leave no row (the page passes its no-match state).
 * Answers «what has to happen, in what order, for this milestone?». Props: `data`, `projectIds` (the projects to show,
 * in priority order: the ones chosen in «Фильтры» → «Проект», or every shown project when none is chosen), `filters`, `zoom`,
 * `compare`, `warnings`, `unfolded` (a Set of exceptions: an item key opens that item's sub-tasks, `fold:<epic key>`
 * flips that epic against the level `filters.depth` sets), `onToggle(key)`, `onFoldAll(depth)` (the label column's
 * «Свернуть все» → `milestones`, «Развернуть все» → `items`; either clears the exceptions), `selectedKey`,
 * `flashKey`, `onOpen(key)`.
 *
 * - Folding: the view opens with every milestone folded (as People opens with everyone folded). The label column's
 *   fold-all icon reads «Развернуть все» then and «Свернуть все» while any milestone is open; each milestone's and item's chevron changes that row alone. Sub-tasks open per item.
 *
 * - One project: its epics are the top rows. Several: each project heads its group as its Portfolio row does (its name,
 *   how many milestones; folded, their diamonds on its line), open by default, its chevron folds it (`proj:<id>` in
 *   `unfolded`).
 * - Epics are in start order; the «<Project> — LOE» epic comes last, with no bar and no milestone, and folds like
 *   the others.
 * - On top, the earned value in hours of what is shown (EvmCard): one project's, the chosen projects' together, or the
 *   company's when all are shown - PV, EV, AC, SPI, CPI, the forecast and the S-curve.
 * - A bar's fill is hours spent over the estimate, summed from its sub-tasks.
 * - The critical path is computed per milestone on every render: the longest «Blocks» chain into it.
 * - An arrow whose second item starts before the first ends is dashed in the warning colour.
 * - While comparing, each bar has the compared day's dates under it, the shift beside it, and new or closed tags.
 *
 * `onSetup()` - the gear in the list's corner: sets up the projects (which show, their order, their figures).
 *
 * Used in: GanttApp. Answers «what has to happen, in what order, for this milestone?».
 */
function ProjectView({ data, projectIds, filters, zoom, compare, warnings, unfolded, onToggle, onFoldAll, onSetup, selectedKey, flashKey, onOpen, empty }) {
  const L = useI18n();
  const sum = useShowSummary();
  const D = NS.GanttDates, R = NS.GanttRules;
  const ids = projectIds || [];
  const many = ids.length > 1;
  const ctx = NS.GanttView.context(data, { filters: Object.assign({}, filters, { project: ids }), compare, warnings, L });
  const T = D.dayNum(data.today);
  const person = (id) => data.people.find((p) => p.id === id);
  const epicsOf = (pid) => data.items.filter((i) => i.project === pid && i.type === 'epic' && ctx.hasMatch(i.key))
    .sort((a, b) => (a.loe ? 1 : b.loe ? -1 : (a.start || '') < (b.start || '') ? -1 : 1));
  const groups = ids.map((pid) => ({ project: data.projects.find((x) => x.id === pid), epics: epicsOf(pid) })).filter((g) => g.project && g.epics.length);
  const critical = new Set();
  groups.forEach((g) => g.epics.forEach((e) => { if (!e.loe) R.criticalPath(data, e.key).forEach((k) => critical.add(k)); }));
  // with several projects each heads its group and everything under it steps in one level
  const base = many ? 1 : 0;

  const rows = [];
  const itemRow = (i, d) => {
    const depth = d + base;
    if (i.invoice) {
      // an invoice task is a payment: its coin with the amount, no bar
      const pay = NS.GanttPay.byKey(data, i.key);
      rows.push({ id: i.key, key: i.key, kind: 'item', depth, label: i.title, person: person(i.assignee), warn: ctx.warnCount(i.key),
        pays: pay ? [NS.GanttView.payMarker(data, pay, L, { amount: true })] : [] });
      return;
    }
    const cmp = ctx.compareOf(i);
    const prog = R.progress(data, i);
    const subs = ctx.kidsOf(i.key).filter((s) => s.type === 'subtask' && ctx.hasMatch(s.key));
    // an item's sub-tasks open by its chevron
    const open = unfolded.has(i.key);
    const place = R.placeOf(data, i);
    rows.push({
      id: i.key, key: i.key, kind: i.type === 'subtask' ? 'subtask' : 'item', depth, label: i.title,
      person: person(i.assignee), warn: ctx.warnCount(i.key), tag: cmp && cmp.tag,
      dim: i.cat === 'done' && i.status === 'Canceled',
      // the assignee's days off, hatched in the row, so work that falls on them reads where the plan is read
      offDays: i.assignee ? R.offDays(data, i.assignee) : null, partOff: i.assignee ? R.partOff(data, i.assignee) : null, offName: i.assignee && person(i.assignee) ? person(i.assignee).name : '',
      offNote: i.assignee ? (n) => R.offNote(data, i.assignee, n) : null,
      foldable: subs.length > 0, folded: !open, onToggle: () => onToggle(i.key),
      bar: place ? { start: place.start, due: place.due, cat: i.cat, status: i.status, progress: prog ? prog.ratio : null,
        critical: critical.has(i.key), baseline: cmp && cmp.baseline, shift: cmp ? cmp.shift : 0, closed: i.status === 'Canceled',
        inherited: place.from !== 'own' ? L.t('grid.inherited.' + place.from) : null } : null,
    });
    if (subs.length && open) subs.forEach((s) => itemRow(s, d + 1));
  };
  const epicRow = (e) => {
    const cmp = ctx.compareOf(e);
    // an epic is open by the level («Свернуть все» folds them all, «Развернуть все» opens them), a chevron changes one;
    // the LOE epic folds like the rest
    const folded = (filters.depth || 'milestones') === 'milestones' ? !unfolded.has('fold:' + e.key) : unfolded.has('fold:' + e.key);
    if (e.loe) {
      rows.push({ id: e.key, key: e.key, kind: 'epic', depth: base, label: e.title, person: person(e.assignee), warn: ctx.warnCount(e.key),
        foldable: true, folded, onToggle: () => onToggle('fold:' + e.key) });
    } else {
      const late = !!(e.due && D.dayNum(e.due) < T && e.cat !== 'done');
      const risk = warnings.some((w) => (w.rule === 'afterMilestone' || w.rule === 'beforeBlocker') && w.key && data.byKey[w.key].epic === e.key);
      const mm = R.milestoneMoves(e);
      rows.push({
        id: e.key, key: e.key, kind: 'epic', depth: base, label: e.title, warn: ctx.warnCount(e.key), tag: cmp && cmp.tag,
        meta: e.due ? L.t('meta.due', { date: L.fmtDate(e.due, { short: true }) }) + (mm.moves ? ' · ' + L.t('meta.moved', { n: mm.moves }) : '') : L.t(R.ongoing(data, e.project) ? 'meta.ongoing' : 'meta.noDue'),
        foldable: true, folded, onToggle: () => onToggle('fold:' + e.key),
        bar: e.start && e.due ? { start: e.start, due: e.due, cat: e.cat, status: e.status, summary: true, baseline: cmp && cmp.baseline, shift: cmp ? cmp.shift : 0 } : null,
        milestones: e.due ? [{ key: e.key, due: e.due, title: e.title, late, risk, baselineDue: cmp && cmp.baseline ? cmp.baseline.due : null }] : [],
        pays: NS.GanttPay.forEpic(data, e.key).map((x) => NS.GanttView.payMarker(data, x, L, { tail: true })),
      });
    }
    if (folded) return;
    ctx.kidsOf(e.key).filter((c) => c.type !== 'subtask' && ctx.hasMatch(c.key))
      .sort((a, b) => ((a.start || '9') < (b.start || '9') ? -1 : 1)).forEach((c) => itemRow(c, 1));
  };
  groups.forEach((g) => {
    if (!many) { g.epics.forEach(epicRow); return; }
    // a project's row reads as its Portfolio row: how many milestones; folded, their diamonds on its line (open, its
    // milestone rows carry them, so nothing shows twice)
    const folded = unfolded.has('proj:' + g.project.id);
    const own = g.epics.filter((e) => !e.loe);
    const ms = folded ? own.filter((e) => e.due).map((e) => ({ key: e.key, due: e.due, title: e.title,
      late: !!(D.dayNum(e.due) < T && e.cat !== 'done'),
      risk: warnings.some((w) => (w.rule === 'afterMilestone' || w.rule === 'beforeBlocker') && w.key && data.byKey[w.key].epic === e.key) })) : [];
    rows.push({ id: 'proj:' + g.project.id, kind: 'project', depth: 0, label: g.project.name, anchor: 'project:' + g.project.id,
      meta: (R.ongoing(data, g.project.id) ? L.t('meta.ongoing') + ' · ' : '') + L.plural(own.length, { ru: ['веха', 'вехи', 'вех'], en: ['milestone', 'milestones'] }),
      foldable: true, folded, onToggle: () => onToggle('proj:' + g.project.id), milestones: ms });
    if (!folded) g.epics.forEach(epicRow);
  });
  if (!rows.length) return empty || null;
  const keys = rows.filter((r) => r.key && r.bar).map((r) => r.key);
  const links = NS.GanttView.linksFor(data, keys, critical);
  const anyOpen = rows.some((r) => r.kind === 'epic' && r.foldable && !r.folded);
  // the earned value of what is shown: the one project's, the chosen ones' together, the company's when all are shown
  const chosen = NS.GanttView.chosen(filters.project);
  const scopeName = ids.length === 1 ? (data.projects.find((x) => x.id === ids[0]) || { name: '' }).name
    : !chosen ? L.t('evm.company') : ids.map((id) => (data.projects.find((x) => x.id === id) || { name: id }).name).join(', ');
  return (
    React.createElement('div', { className: "cr-stack",}
      , sum ? React.createElement(EvmCard, { evm: chosen || ids.length === 1 ? R.evm(data, { project: ids }) : R.evm(data, { all: true }), title: scopeName, today: data.today,} ) : null
      , React.createElement('div', { className: "cr-stack__chart",}
        , React.createElement(GanttGrid, { tree: true, setup: onSetup ? { label: L.t('setup.projects'), onClick: onSetup } : null, foldAll: onFoldAll ? { open: anyOpen, onToggle: () => onFoldAll(anyOpen ? 'milestones' : 'items') } : null, rows: rows, from: ctx.range.from, to: ctx.range.to, zoom: zoom, today: data.today, links: links, onOpen: onOpen, selectedKey: selectedKey, flashKey: flashKey,} )
      )
    )
  );
}

NS.ProjectView = ProjectView;

// src/screens/PeopleView.jsx
/**
 * One row per person with their weekly load, their work under them.
 * @module
 */

/**
 * The People view: every person with open work assigned to them, a weekly load strip under the name, their work below.
 *
 * @remarks
 * `empty` - what to draw when the filters leave no row (the page passes its no-match state).
 * Answers «who is overloaded, who is free, and when?». Props: `data`, `filters`, `zoom`, `compare`, `warnings`,
 * `loadLimits` (`{loadUnder, loadOver}` from Settings → «Правила»),
 * `unfolded` (a Set of exceptions to the level `filters.subtasks` sets: `person:<id>` flips that person),
 * `onToggle(key)`, `onFoldAll(open)` (the label column's «Свернуть все» → false, «Развернуть все» → true; either
 * clears the exceptions), `selectedKey`, `flashKey`, `onOpen(key)`.
 *
 * Each person folds and opens like a milestone in Project: folded, only their load strip (the default); open, their
 * work under it. The label column's heading folds or opens everyone; a person's chevron changes that person alone.
 *
 * - The load is planned hours per week against the person's norm from the morning bot's config: by assignment
 *   (Jira's Assignee), the remaining estimate of each open item assigned to them spread evenly over its working days
 *   (on its own dates, else its parent's or milestone's), from this week on: a past week has no plan left to weigh.
 *   Each week reads in one of three tones by its share of the norm (`loadLimits`): underload (blue, arrow down: free
 *   hours), within the norm (green, check), overload (red, arrow up), each with its icon and, in the tooltip, its word
 *   and %; the person's row carries no problem mark - the strip says it week by week, and overload is in Problems. Weeks that ended show the hours logged in Jira instead (the
 *   fact, a grey fill), and this week shows the hours logged so far over its plan, so the strip reads fact on the left
 *   of today and plan on the right.
 * - The label is the person's name alone: no initials (the name says it) and no norm (each week's cell writes its own
 *   norm, which time off changes week to week; the monthly figure lives in the people's setup - the gear in the list's corner).
 * - A person's time off (the shared «CONE RED — Time off» calendar) is hatched on their row and lowers that week's
 *   norm: a whole day off hatches the day; an absence for part of a day hatches that share of the day from the row's
 *   foot and takes only its hours off the norm.
 * - The load counts every project the person works on, so it is the same whichever project the filter shows.
 * - A person with no open work assigned is not in this view.
 *
 * `onSetup()` - the gear in the list's corner: sets up the people (which show, their order, their figures, their pay).
 *
 * Used in: GanttApp. Answers «who is overloaded, who is free, and when?».
 *
 * @invariant load leaves slack on purpose: the strip shows hours against the norm, never only bars, so a week packed
 *   to 100% reads as full, not as efficient.
 */
function PeopleView({ data, filters, zoom, compare, warnings, loadLimits, unfolded, onToggle, onFoldAll, onSetup, selectedKey, flashKey, onOpen, empty }) {
  const L = useI18n();
  const D = NS.GanttDates, R = NS.GanttRules;
  const ctx = NS.GanttView.context(data, { filters, compare, warnings, L });
  const weeks = [];
  // from the first week on screen: weeks that ended show the hours logged, this week and later the plan
  for (let m = D.mondayOf(ctx.range.from); m <= ctx.range.to; m += 7) weeks.push(m);
  const rows = [];
  const fw = NS.GanttView.chosen(filters.person);
  const narrowed = NS.GanttView.chosen(filters.project) || NS.GanttView.chosen(filters.status);
  R.assigned(data).filter((p) => !fw || fw.includes(p.id)).forEach((p) => {
    // the work assigned to the person (Jira's Assignee), any level below the milestone, on its own dates, else its
    // parent's or milestone's (R.placeOf): the same placing as the load
    const subs = data.items.filter((i) => i.type !== 'epic' && !i.invoice && i.assignee === p.id && i.status !== 'Canceled' && R.placeOf(data, i) && ctx.hasMatch(i.key))
      .map((i) => ({ s: i, place: R.placeOf(data, i) })).sort((a, b) => (a.place.start < b.place.start ? -1 : 1));
    // the load counts every project's work, switched-off ones too: hiding a project does not make anyone free
    const loadWarn = warnings.filter((w) => w.rule === 'overNorm' && w.person === p.id).length;
    if (!subs.length && !(filters.onlyProblems && loadWarn)) {
      if (narrowed || filters.onlyProblems) return;
    }
    // the level folds or opens everyone (`filters.subtasks`); a person's chevron flips that person (an exception in `unfolded`)
    const flip = unfolded ? unfolded.has('person:' + p.id) : false;
    const open = subs.length > 0 && (filters.subtasks ? !flip : flip);
    rows.push({ id: 'person:' + p.id, anchor: 'person:' + p.id, kind: 'person', label: p.name, person: p,
      foldable: subs.length > 0 && !!onToggle, folded: !open, onToggle: onToggle ? () => onToggle('person:' + p.id) : undefined,
      load: R.weeklyLoad(data.full || data, p.id, weeks, loadLimits), offDays: R.offDays(data, p.id), partOff: R.partOff(data, p.id), offName: p.name, offNote: (n) => R.offNote(data, p.id, n) });
    // folded: only the person's load strip; open: their work under it
    if (open) subs.forEach(({ s, place }) => {
      const parent = s.type === 'subtask' ? data.byKey[s.parent] : null;
      const proj = data.projects.find((x) => x.id === s.project);
      const cmp = ctx.compareOf(s);
      const prog = R.progress(data, s);
      rows.push({ id: s.key, key: s.key, kind: s.type === 'subtask' ? 'subtask' : 'item', depth: 1, label: parent ? parent.title : s.title, meta: proj.name,
        warn: ctx.warnCount(s.key), tag: cmp && cmp.tag, offDays: R.offDays(data, p.id), partOff: R.partOff(data, p.id), offName: p.name, offNote: (n) => R.offNote(data, p.id, n),
        bar: { start: place.start, due: place.due, cat: s.cat, status: s.status, progress: prog ? prog.ratio : null, baseline: cmp && cmp.baseline, shift: cmp ? cmp.shift : 0,
          inherited: place.from !== 'own' ? L.t('grid.inherited.' + place.from) : null } });
    });
  });
  if (!rows.length) return empty || null;
  const anyOpen = rows.some((r) => r.kind === 'person' && r.foldable && !r.folded);
  return React.createElement(GanttGrid, { corner: L.t('grid.person'), setup: onSetup ? { label: L.t('setup.people'), onClick: onSetup } : null, foldAll: onFoldAll ? { open: anyOpen, onToggle: () => onFoldAll(!anyOpen) } : null, rows: rows, from: ctx.range.from, to: ctx.range.to, zoom: zoom, today: data.today, links: [], onOpen: onOpen, selectedKey: selectedKey, flashKey: flashKey,} );
}

NS.PeopleView = PeopleView;

// src/screens/PaymentsView.jsx
/**
 * The Payments view: what each client owes, when, and whether it was invoiced and paid.
 * @module
 */

/**
 * The Payments view: the money by month on top (MonthTable), then one row per client project with its milestones and
 * its payments on one timeline.
 *
 * @remarks
 * Answers «what is each client to pay us, when, and is it late?». Props: `data`, `filters` (project and «only
 * problems» apply; person and status do not, a payment has neither), `zoom`, `warnings`, `selectedKey`, `flashKey`,
 * `onOpen(key)` (a coin opens its payment; a diamond its milestone), `onProject(id)`, `onOverdue()` (the overdue
 * row's head: the list of overdue payments), `onUnplaced()` (opens the list of payments the chart cannot place),
 * `onPaidOut()` (the «Отправлено» row's head: opens «Закупки», where commissions are recorded). Once any commission or
 * referral fee was paid (GanttCosts, kind fee), the table adds «Отправлено» under «Получено» and «Чистыми» = «Получено» −
 * «Отправлено», as the company's ledger (revenue stays gross; a fee is an expense, IFRS 15.91),
 * `empty`.
 *
 * Payments the chart cannot place (`data.unplaced`: no CR project in Jira, or no date at all) are real receivables: a
 * line under the month table names them with their sum still to come («Не на графике: 2 оплаты на 5 600 $»), never
 * counted in a month, and opens their list (UnplacedDialog). A project or a date is not set here: it is entered in
 * the database. Shown with no project filter only.
 *
 * The table on top (MonthTable, «Деньги по месяцам»): «Просрочено» (by the month each was due; its head carries the
 * sum of everything overdue now and opens their list), «Ожидается» (due that month, not received, not overdue),
 * «Получено» (what came that month; «≈» when a receipt has no rate), «По договору» (muted: what the contracts said for
 * that month), and «Курсовая разница» only when there is one. Every figure in the reporting currency.
 *
 * One place for the numbers: every month total (overdue, expected, received, paid out and net, by contract) is in the table on top,
 * nowhere else - no figure cards, no strip under the chart, no popover. The timeline below is for when and which: on a
 * row, small grey diamonds for the milestones, a coin per payment with its amount; a late payment adds a faint coin
 * on its date by contract, a dashed line and «+17 дн.»; the row's label says how much of the project's total came in.
 *
 * Money of projects switched off in Settings stays in the table (`hiddenMoney`: `count`, the default) and a line under
 * it says so («включая оплаты 2 скрытых проектов», their names in the tooltip); `skip` leaves it out. `emptyMonths`
 * (Settings, default `show`): months with no money stay as columns of dashes; hidden, the line under the table counts
 * them. Problems here are the payment warnings only, and the header counts those. «Только оплаты» elsewhere keeps
 * milestones with a payment and their invoice tasks.
 *
 * `onSetup()` - the gear in the list's corner: sets up the projects (which show, their order, their figures).
 *
 * Used in: GanttApp (`#/payments`).
 *
 * @invariant amounts come only from our payments database; the view itself writes nothing (entering is done in the
 *   payment's window, PaymentDialog).
 */
function PaymentsView({ data, filters, zoom, warnings, selectedKey, flashKey, onOpen, onProject, onOverdue, onUnplaced, onPaidOut, onSetup, empty, emptyMonths, hiddenMoney }) {
  const L = useI18n();
  const sum = useShowSummary();
  const D = NS.GanttDates, P = NS.GanttPay;
  const rep = NS.GanttMoney.reporting(data);
  const ctx = NS.GanttView.context(data, { filters: Object.assign({}, filters, { onlyProblems: false, person: [], status: [] }), warnings, L });
  const fp = NS.GanttView.chosen(filters.project);
  const warned = new Set(warnings.filter((w) => w.payment).map((w) => w.payment));
  const projects = NS.GanttView.byPriority(data.projects).filter((p) => P.forProject(data, p.id).length && (!fp || fp.includes(p.id)));

  const rows = [];
  let lo = ctx.range.from, hi = ctx.range.to;
  projects.forEach((p) => {
    let pays = P.forProject(data, p.id);
    if (filters.onlyProblems) pays = pays.filter((x) => warned.has(x.id));
    if (!pays.length) return;
    pays.forEach((x) => {
      const i = P.info(data, x);
      [x.dueByContract, i.solid].filter(Boolean).forEach((d) => { lo = Math.min(lo, D.mondayOf(D.dayNum(d)) - 7); hi = Math.max(hi, D.dayNum(d) + 14); });
    });
    // one project's sum in its contracts' own currency when they share one, else in the reporting currency
    const cur = pays.every((x) => x.currency === pays[0].currency) ? pays[0].currency : rep;
    const sum = (f) => pays.reduce((s, x) => s + (x.currency !== cur ? NS.GanttMoney.toReporting(data, f(x), x.currency) : f(x)), 0);
    const total = sum((x) => x.amount), got = sum((x) => P.info(data, x).received);
    const epics = data.items.filter((i) => i.project === p.id && i.type === 'epic' && !i.loe && i.due);
    rows.push({
      id: 'pay:' + p.id, anchor: 'pay:' + p.id, kind: 'payrow', label: p.name, onLabelClick: () => onProject(p.id),
      meta: L.t('pay.row', { received: L.fmtMoney(got, cur, { compact: true }), total: L.fmtMoney(total, cur, { compact: true }) }),
      metaTitle: L.t('pay.row', { received: L.fmtMoney(got, cur), total: L.fmtMoney(total, cur) }),
      warn: warnings.filter((w) => w.payment && w.project === p.id).length,
      milestones: epics.map((e) => ({ key: e.key, due: e.cat === 'done' && e.closed ? e.closed : e.due, title: e.title, quiet: true })),
      pays: placeAmounts(pays.map((x) => NS.GanttView.payMarker(data, x, L, { amount: true })), ZOOM_PPD(zoom),
        epics.map((e) => D.dayNum(e.cat === 'done' && e.closed ? e.closed : e.due)), L,
        (g) => L.fmtMoney(g.reduce((a, m) => { const x = P.byKey(data, m.id); return a + NS.GanttMoney.toReporting(data, x.amount, x.currency); }, 0), rep)),
    });
  });
  if (!rows.length) return empty || null;
  // money of switched-off projects stays in the totals unless the setting says skip: a debt is not a view
  const money0 = hiddenMoney === 'skip' || !data.full ? data : data.full;
  // how many hidden projects' payments the figures include (the note names them, so no figure is a puzzle)
  const hiddenWithMoney = money0 !== data && data.hiddenCount && !fp
    ? data.hiddenIds.filter((id) => P.forProject(money0, id).length).length : 0;
  const months = P.months(money0, lo, hi, { project: filters.project });
  // «Отправлено» and «Чистыми» once any commission was paid out (GanttCosts, kind fee)
  const outsShown = NS.GanttCosts.fees(money0).length > 0;
  const showEmpty = emptyMonths !== 'hide';

  // overdue money is its own row, never part of «Ожидается»; its sum heads the row, its list opens from it
  const od = P.overdue(money0, { project: filters.project });
  const hiddenNote = hiddenWithMoney ? React.createElement('span', { 'data-tip': data.hiddenIds.map((id) => (money0.projects.find((x) => x.id === id) || {}).name).join(', '),}
    , L.t('pay.kpi.withHidden', { n: L.plural(hiddenWithMoney, { ru: ['скрытого проекта', 'скрытых проектов', 'скрытых проектов'], en: ['hidden project', 'hidden projects'] }) })) : null;
  // receivables the chart cannot place (no CR project, no date): never in a month; named, with their sum, under the table
  const unplaced = !fp ? (money0.unplaced || []) : [];
  const unplacedUsd = unplaced.reduce((a, u) => a + NS.GanttMoney.toReporting(money0, Math.max(0, u.amount - (u.received || []).reduce((s, r) => s + r.amount, 0)), u.currency), 0);
  const unplacedNote = unplaced.length ? React.createElement('button', { type: "button", className: "cr-inlinelink", onClick: onUnplaced,}
    , L.t('pay.unplaced', { n: L.plural(unplaced.length, { ru: ['оплата', 'оплаты', 'оплат'], en: ['payment', 'payments'] }), sum: L.fmtMoney(unplacedUsd, rep) })) : null;
  const note = hiddenNote && unplacedNote ? React.createElement(React.Fragment, null, unplacedNote, " · "  , hiddenNote) : unplacedNote || hiddenNote;
  // the month table's rows: overdue (its head carries everything overdue now and opens the list), expected, received,
  // by contract, and the exchange difference only when there is one
  const odHead = React.createElement(React.Fragment, null, L.t('pay.kpi.overdue'), " " , React.createElement('b', null, L.fmtMoney(od.usd, rep)));
  const moneyRows = [
    { key: 'overdue', label: od.count && onOverdue ? React.createElement('button', { type: "button", className: "cr-mtable__od", onClick: onOverdue, 'data-tip': L.t('pay.kpi.overdueOpen'),}, odHead) : React.createElement('span', null, odHead),
      value: (m) => m.overdue, tone: (m) => (m.overdue >= 0.5 ? 'overdue' : null) },
    { key: 'expected', label: L.t('pay.m.expected'), value: (m) => m.expected },
    { key: 'received', label: L.t('pay.m.received'), value: (m) => m.received, approx: (m) => m.estimated },
  ].concat(outsShown ? [
    // commissions paid out of what came in and what is left: the ledger's net; the row's head opens «Закупки»
    { key: 'paidOut', label: onPaidOut ? React.createElement('button', { type: "button", className: "cr-mtable__od", onClick: onPaidOut, 'data-tip': L.t('pay.m.paidOutOpen'),}, L.t('pay.m.paidOut')) : L.t('pay.m.paidOut'),
      value: (m) => m.paidOut },
    { key: 'net', label: L.t('pay.m.net'), value: (m) => m.net, approx: (m) => m.estimated, strong: true, tone: (m) => (m.net <= -0.5 ? 'loss' : null) },
  ] : []).concat([
    { key: 'contract', label: L.t('pay.m.contract'), value: (m) => m.contract, muted: true },
  ]).concat(months.some((m) => !(showEmpty === false && m.empty) && Math.abs(m.fx) >= 0.5)
    ? [{ key: 'fx', label: L.t('pay.table.fx'), value: (m) => m.fx, signed: true, tone: (m) => (m.fx <= -0.5 ? 'loss' : m.fx >= 0.5 ? 'gain' : null) }] : []);
  return (
    React.createElement('div', { className: "cr-payview",}
      , sum ? React.createElement(MonthTable, { label: L.t('pay.money'), currency: rep, months: months, rows: moneyRows, today: data.today, hide: showEmpty === false ? (m) => m.empty : null, note: note,} ) : null
      , React.createElement('div', { className: "cr-payview__chart",}
        , React.createElement(GanttGrid, { corner: L.t('grid.project'), setup: onSetup ? { label: L.t('setup.projects'), onClick: onSetup } : null, rows: rows, from: lo, to: hi, zoom: zoom, today: data.today, links: [], onOpen: onOpen, selectedKey: selectedKey, flashKey: flashKey,} )
      )
    )
  );
}

/**
 * Where a coin's amount fits: beside it, or under it when the next coin or a milestone diamond (`obstacles`, day
 * numbers) stands where the amount would be written. Coins on the same day form a group: each is nudged 7px right of
 * the one before, so all stay visible and clickable, and the first carries one label for the group («2 000 € +
 * 2 000 USDT»; from three on, «3 оплаты · 6 500 $» at planning rates) - two labels are never drawn over each other.
 */
function placeAmounts(markers, ppd, obstacles, L, totalOf) {
  const D = NS.GanttDates;
  const sorted = markers.slice().sort((a, b) => D.dayNum(a.solid) - D.dayNum(b.solid));
  const groups = [];
  sorted.forEach((m) => {
    const g = groups[groups.length - 1];
    if (g && D.dayNum(m.solid) - D.dayNum(g[0].solid) < Math.max(1, NS.tokenPx('coin') / ppd)) g.push(m); else groups.push([m]);
  });
  groups.forEach((g) => {
    if (g.length > 1) {
      g.forEach((m, k) => { m.nudge = k * 7; if (k) m.amount = null; });
      g[0].amount = g.length === 2 ? g.map((m) => m.raw).join(' + ') : L.t('pay.group', { n: L.plural(g.length, { ru: ['оплата', 'оплаты', 'оплат'], en: ['payment', 'payments'] }), sum: totalOf(g) });
    }
  });
  groups.forEach((g, k) => {
    const m = g[0];
    const x = D.dayNum(m.solid);
    const reach = (14 + 7 * (g.length - 1) + (m.amount ? m.amount.length * 7 : 0)) / ppd;
    const next = groups[k + 1] && groups[k + 1][0];
    const blocked = (next && D.dayNum(next.solid) - x < reach) || (obstacles || []).some((o) => o > x && o - x < reach);
    // an overdue coin's red line to today runs where its amount would sit: the amount goes under it
    if (blocked || m.owedTo) m.amountBelow = true;
  });
  return markers;
}

Object.assign(NS, { PaymentsView });

// src/screens/CostsView.jsx
/**
 * The «Закупки» view: what the company buys from outside, per project and shared, and what it costs a month.
 * @module
 */

/**
 * The «Закупки» view: every procurement (GanttCosts) in a table grouped by the project it serves, the shared ones last.
 *
 * @remarks
 * Answers «what do we pay for, for which project, and how much a month?». Props: `data`, `filters` (the project filter
 * narrows the direct costs to one project and keeps «Общие»; the person filter keeps what that person looks after),
 * `selectedKey` (the procurement open in its window), `onOpen(id)`, `onAdd()` (absent when the page only reads),
 * `empty` (what to draw when the filters leave nothing).
 *
 * - On top, this month: «Всего в месяц» (reporting currency), «По проектам» (direct costs), «Общие» (indirect: the
 *   whole company's, spread over the projects later, in the P&L), how many are active - shown while «Сводка» is on;
 *   «Добавить закупку» is the page's main action, at the right end of the top bar (FilterBar `action`, GanttApp).
 * - The table: one group per project in priority order (its heading with what it costs this month), then «Общие — вся
 *   компания». A row: what and from whom (seats after it), the type, the amount as paid («150 $ в месяц»), what it
 *   makes a month in the reporting currency (a one-off: «—», it counts in its own month), the dates and the state
 *   (planned: «с 15 дек», ended: muted, last in its group), who looks after it. The name opens its window (CostDialog).
 * - A project with nothing bought has no group. Switched-off projects are left out with their costs; shared ones stay.
 *
 * States: populated, no procurements yet (an empty state - the
 * state itself carries no button), nothing matches the filters.
 *
 * Used in: GanttApp (`#/costs`).
 *
 * @invariant shared costs are never divided among the projects here: they stay one group until the P&L spreads them.
 */
function CostsView({ data, filters, selectedKey, onOpen, onAdd, empty }) {
  const L = useI18n();
  const sum = useShowSummary();
  const C = NS.GanttCosts;
  const reporting = (data.finance && data.finance.reporting) || 'USD';
  const money = (v) => L.fmtMoney(v, reporting);
  const fp = NS.GanttView.chosen(filters.project), person = NS.GanttView.chosen(filters.person);
  const keep = (c) => (!person || person.includes(c.owner)) && (!fp || !c.project || fp.includes(c.project));
  const list = C.all(data).filter(keep);
  const none = !C.all(data).length;
  if (!none && !list.length) return empty || null;
  const now = C.thisMonth(data, { project: filters.project });
  const mine = (c) => (c.billing === 'once' ? C.inMonth(data, c, now.from, now.to) : C.perMonth(data, c));
  // in a group: what runs now, the costliest first; then what is planned; what has ended last
  const order = { active: 0, planned: 1, paid: 2, ended: 2 };
  const sort = (rows) => rows.slice().sort((a, b) => order[C.state(data, a)] - order[C.state(data, b)] || mine(b) - mine(a) || a.title.localeCompare(b.title));
  const groups = NS.GanttView.byPriority(data.projects).map((p) => ({ id: p.id, name: p.name, rows: sort(list.filter((c) => c.project === p.id)) }))
    .filter((g) => g.rows.length)
    .concat([{ id: null, name: L.t('cost.shared'), rows: sort(list.filter((c) => !c.project)) }].filter((g) => g.rows.length));
  const sumNow = (rows) => rows.reduce((a, c) => a + C.inMonth(data, c, now.from, now.to), 0);
  const active = list.filter((c) => C.state(data, c) === 'active').length;
  const owner = (id) => (id ? (data.people.find((p) => p.id === id) || { name: id }).name : '—');
  return (
    React.createElement('div', { className: "cr-sheet",}
      , sum ? React.createElement(SummaryBar, { label: L.t('view.costs'), items: [
        { key: 'total', label: L.t('cost.sum.total', { month: L.fmtMonthText(now.from) }), value: money(now.total) },
        { key: 'direct', label: L.t('cost.sum.direct'), value: money(now.direct) },
        { key: 'shared', label: L.t('cost.sum.shared'), tip: L.t('cost.sum.sharedTip'), value: money(now.shared) },
        { key: 'active', label: L.t('cost.sum.active'), value: active },
      ],} ) : null
      , none ? React.createElement(StateView, { kind: "empty", title: L.t('cost.emptyTitle'), body: L.t('cost.emptyBody'),} ) : (
      React.createElement('div', { className: "cr-sheet__scroll",}
        , React.createElement('table', { className: "cr-dtable",}
          , React.createElement('thead', null, React.createElement('tr', null
            , React.createElement('th', { scope: "col",}, L.t('cost.col.what')), React.createElement('th', { scope: "col",}, L.t('cost.f.kind')), React.createElement('th', { scope: "col", className: "cr-num",}, L.t('cost.f.amount'))
            , React.createElement('th', { scope: "col", className: "cr-num",}, L.t('cost.col.month')), React.createElement('th', { scope: "col",}, L.t('cost.col.dates')), React.createElement('th', { scope: "col",}, L.t('cost.f.owner'))
          ))
          , groups.map((g) => (
            React.createElement('tbody', { key: g.id || 'shared',}
              , React.createElement('tr', { className: "cr-dtable__group",}, React.createElement('th', { scope: "rowgroup",}, g.name, g.id ? null : React.createElement('span', { className: "cr-dtable__note",}, L.t('cost.sharedNote')))
                , React.createElement('td', { colSpan: 2,} ), React.createElement('td', { className: "cr-num",}, money(sumNow(g.rows))), React.createElement('td', { colSpan: 2,} ))
              , g.rows.map((c) => {
                const st = C.state(data, c);
                return (
                  React.createElement('tr', { key: c.id, className: 'cr-dtable__row' + (st === 'ended' || st === 'paid' ? ' is-ended' : '') + (c.id === selectedKey ? ' is-selected' : ''),}
                    , React.createElement('th', { scope: "row",}
                      , React.createElement('button', { type: "button", className: "cr-dtable__name", onClick: () => onOpen(c.id),}, c.title)
                      , React.createElement('span', { className: "cr-dtable__sub",}, [c.vendor, c.seats ? L.t('cost.seats', { n: c.seats }) : null].filter(Boolean).join(' · '))
                    )
                    , React.createElement('td', null, L.t('cost.kind.' + c.kind))
                    , React.createElement('td', { className: "cr-num",}, L.fmtMoney(c.amount, c.currency), " " , React.createElement('span', { className: "cr-dtable__per",}, L.t('cost.per.' + c.billing)))
                    , React.createElement('td', { className: "cr-num",}, c.billing === 'once' ? '—' : money(C.perMonth(data, c)))
                    , React.createElement('td', null, costDates(L, c), st !== 'active' ? React.createElement(React.Fragment, null, " " , React.createElement(Tag, { tone: st === 'planned' ? 'new' : 'closed',}, L.t('cost.state.' + st))) : null)
                    , React.createElement('td', null, owner(c.owner))
                  ));
              })
            )
          ))
        )
      ))
    )
  );
}

NS.CostsView = CostsView;

// src/screens/FinanceView.jsx
/**
 * The «Финансы» view: what each project brought in and cost, and money in and out by month.
 * @module
 */

/**
 * The «Финансы» view: the projects' P&L for a period and money in and out by month.
 *
 * @remarks
 * Answers «are the projects earning, where does the money go, and where is each heading?» (PMBOK 8, Finance:
 * monitor and control finances). Props: `data` (with `rates`: hours with no rate are named, never priced at zero),
 * `filters` (the project filter narrows the P&L and the months to one
 * project), `period` (`month`, `quarter` (default), `year`, `all`; chosen in the top bar, FilterBar `tools`), `onProject(id)` (a project's
 * window: its figures and budget). Every figure in the reporting
 * currency; how each is counted is GanttFinance's (and each column's InfoTip).
 *
 * - On top, while «Сводка» is on (SummaryBar): «Получено», «Затраты» (work and purchases), «Маржа» with its % of what
 *   came, «Часы».
 * - «Проекты» (a data table, priority order): for the period - Получено, Часы, Труд, Прямые (the project's purchases and its commissions),
 *   Общие (shared purchases and pay on no project, split by hours), Маржа, %; to the end of the project - Бюджет,
 *   Прогноз (EAC), Отклонение (VAC, red below zero). A loss is red. The total row sums the period. Under it: overhead
 *   not split (a month with no hours) and hours with no rate, when there are any.
 * - «Деньги по месяцам» (MonthTable): Поступления, Труд, Прямые расходы, Общие, Сальдо (+/−, red below zero) and
 *   Нарастающим итогом.
 * People's pay is set up with the people (the People view's gear: PeopleSetupDialog, pay in each row), not here.
 *
 * States: populated; a project with no money yet (its figures are dashes); hours without a rate (named under the
 * table); nothing matches the filters (the page's no-match state).
 *
 * Used in: GanttApp (`#/finance`).
 *
 * @invariant figures are computed (GanttFinance), never typed: the page writes only rates and budgets, each with who
 *   and why.
 */
function FinanceView({ data, filters, period, onProject, selectedKey }) {
  const L = useI18n();
  const sum = useShowSummary();
  const F = NS.GanttFinance;
  const cur = NS.GanttMoney.reporting(data);
  const per = F.PERIODS.indexOf(period) >= 0 ? period : 'quarter';
  const p = F.pnl(data, per, { project: filters.project });
  const order = NS.GanttView.byPriority(data.projects).map((x) => x.id);
  const rows = p.rows.slice().sort((a, b) => order.indexOf(a.project.id) - order.indexOf(b.project.id));
  const months = F.months(data, per, { project: filters.project });
  const m = (v, signed) => finMoney(L, v, cur, signed);
  const tone = (v) => (v != null && v <= -0.5 ? ' is-loss' : '');
  const t = p.total;
  const head = (key, tip, first) => (
    React.createElement('th', { scope: "col", className: 'cr-num' + (first ? ' is-group-start' : ''),}, L.t('fin.col.' + key), tip ? React.createElement(InfoTip, { label: L.t('tip.what', { name: L.t('fin.col.' + key) }), text: L.t('fin.tip.' + key),} ) : null));
  const periodName = L.t('fin.period.' + per);
  return (
    React.createElement('div', { className: "cr-sheet",}
      , sum ? React.createElement(SummaryBar, { label: L.t('view.finance'), items: [
        { key: 'in', label: L.t('fin.sum.received'), value: m(t.received), tip: L.t('fin.tip.received') },
        { key: 'cost', label: L.t('fin.sum.cost'), value: m(t.cost), tip: L.t('fin.tip.cost') },
        { key: 'margin', label: L.t('fin.sum.margin'), value: m(t.margin), tone: t.margin <= -0.5 ? 'loss' : null,
          sub: t.marginPct == null ? null : L.t('fin.sum.marginOf', { pct: finPct(L, t.marginPct) }), tip: L.t('fin.tip.margin') },
        { key: 'hours', label: L.t('fin.sum.hours'), value: L.fmtHours(Math.round(t.hours)) },
      ],} ) : null
      , React.createElement('div', { className: "cr-sheet__scroll",}
        , React.createElement('section', { className: "cr-sheet__sec",}
          , React.createElement('h2', { className: "cr-sheet__title",}, L.t('fin.projects'), " " , React.createElement('span', { className: "cr-sheet__note",}, L.t('fin.projectsNote', { period: periodName })))
          , React.createElement('table', { className: "cr-dtable",}
            , React.createElement('thead', null
              , React.createElement('tr', { className: "cr-dtable__band",}, React.createElement('th', { scope: "col",} ), React.createElement('th', { scope: "colgroup", colSpan: 7, className: "is-group",}, periodName), React.createElement('th', { scope: "colgroup", colSpan: 3, className: "is-group",}, L.t('fin.toEnd')))
              , React.createElement('tr', null, React.createElement('th', { scope: "col",}, L.t('grid.project')), head('received'), head('hours'), head('labour', true), head('direct', true), head('shared', true), head('margin'), head('pct')
                , head('budget', true, true), head('eac', true), head('vac', true))
            )
            , React.createElement('tbody', null
              , rows.map((r) => {
                const f = r.forecast;
                return (
                  React.createElement('tr', { key: r.project.id, className: 'cr-dtable__row' + ('fin:' + r.project.id === selectedKey ? ' is-selected' : ''),}
                    , React.createElement('th', { scope: "row",}, React.createElement('button', { type: "button", className: "cr-dtable__name", onClick: () => onProject(r.project.id),}, r.project.name))
                    , React.createElement('td', { className: "cr-num",}, r.estimated && r.received >= 0.5 ? '≈ ' : '', m(r.received))
                    , React.createElement('td', { className: "cr-num",}, r.hours ? L.fmtHours(Math.round(r.hours * 10) / 10) : '—')
                    , React.createElement('td', { className: "cr-num",}, m(r.labour))
                    , React.createElement('td', { className: "cr-num",}, m(r.direct))
                    , React.createElement('td', { className: "cr-num",}, m(r.shared))
                    , React.createElement('td', { className: 'cr-num' + tone(r.margin),}, m(r.margin))
                    , React.createElement('td', { className: 'cr-num' + tone(r.margin),}, finPct(L, r.marginPct))
                    , React.createElement('td', { className: "cr-num is-group-start" ,}, m(f.bac))
                    , React.createElement('td', { className: "cr-num",}, m(f.eac))
                    , React.createElement('td', { className: 'cr-num' + tone(f.vac),}, f.vac == null ? '—' : m(f.vac, true))
                  ));
              })
            )
            , React.createElement('tfoot', null
              , React.createElement('tr', { className: "cr-dtable__total",}, React.createElement('th', { scope: "row",}, L.t('fin.total'))
                , React.createElement('td', { className: "cr-num",}, t.estimated && t.received >= 0.5 ? '≈ ' : '', m(t.received)), React.createElement('td', { className: "cr-num",}, L.fmtHours(Math.round(t.hours)))
                , React.createElement('td', { className: "cr-num",}, m(t.labour)), React.createElement('td', { className: "cr-num",}, m(t.direct)), React.createElement('td', { className: "cr-num",}, m(t.shared))
                , React.createElement('td', { className: 'cr-num' + tone(t.margin),}, m(t.margin)), React.createElement('td', { className: 'cr-num' + tone(t.margin),}, finPct(L, t.marginPct)), React.createElement('td', { colSpan: 3, className: "is-group-start",} ))
            )
          )
          , p.unallocated >= 0.5 || t.unrated ? (
            React.createElement('p', { className: "cr-sheet__foot",}, [p.unallocated >= 0.5 ? L.t('fin.unallocated', { sum: m(p.unallocated) }) : null,
              t.unrated ? L.t('fin.unrated', { hours: L.fmtHours(Math.round(t.unrated)) }) : null].filter(Boolean).join(' · '))) : null
        )
        , React.createElement('section', { className: "cr-sheet__sec",}
          , React.createElement('h2', { className: "cr-sheet__title",}, L.t('fin.months'))
          , React.createElement(MonthTable, { label: periodName, currency: cur, months: months, today: data.today, rows: [
            { key: 'in', label: L.t('fin.m.in'), value: (x) => x.inflow, approx: (x) => x.estimated },
            { key: 'labour', label: L.t('fin.m.labour'), value: (x) => x.labour },
            { key: 'direct', label: L.t('fin.m.direct'), value: (x) => x.direct },
            { key: 'shared', label: L.t('fin.m.shared'), value: (x) => x.shared },
            { key: 'net', label: L.t('fin.m.net'), value: (x) => x.net, signed: true, tone: (x) => (x.net <= -0.5 ? 'loss' : null) },
            { key: 'cum', label: L.t('fin.m.cum'), value: (x) => x.cum, signed: true, strong: true, tone: (x) => (x.cum <= -0.5 ? 'loss' : null) },
          ],} )
        )
      )
    )
  );
}

NS.FinanceView = FinanceView;

// src/screens/ChangesView.jsx
/**
 * Every date change in the period, as a table.
 * @module
 */

/**
 * The Changes view: every date change made in Jira in the period, with who made it.
 *
 * @remarks
 * `empty` - what to draw when the filters leave no row (the page passes its no-match state).
 * Props: `data`, `filters`, `compare` (ISO or `null`), `onOpen(key)`. The period runs from the compared day (or the
 * day Jira's history starts) to today. The project and person filters apply: a person's changes are the changes to
 * items they work on. Status and «Только проблемы» do not narrow a list of changes.
 *
 * Used in: GanttApp.
 */
// @allow-twin - ChangesList is the table; this is the view that picks the period and filters, then draws it
function ChangesView({ data, filters, compare, onOpen, empty }) {
  const from = compare || data.historyStart;
  const ctx = NS.GanttView.context(data, { filters: Object.assign({}, filters, { status: 'all', onlyProblems: false }), warnings: [] });
  const rows = NS.GanttRules.changes(data, from, data.today).filter((r) => ctx.hasMatch(r.key));
  if (!rows.length) return empty || null;
  return React.createElement(ChangesList, { rows: rows, data: data, onOpen: onOpen, from: from, to: data.today,} );
}

NS.ChangesView = ChangesView;

// src/screens/GanttApp.jsx
/**
 * The whole page: the side menu, the filters, the open view, the panels, the address.
 *
 * @remarks
 * The product's principles, which every screen obeys:
 *
 * - Jira read-only; money edited in our database: Jira is the source of the plan and is never written; the page writes
 *   into our database on the local server, each change with its author and a required comment: that a payment's money
 *   came («Оплачено»), the procurements («Закупки»: tools, contractors, purchases, each a project's own or shared),
 *   people's pay (by the hour or a monthly salary, with its history), projects' budgets, and approved baselines of the
 *   plan. Payments, invoices and terms are fixed from the contracts.
 * - Invent nothing: every bar, date, link, hour and amount comes from Jira CR or the chart's own sources; a gap is
 *   shown as a gap.
 * - Problems find the PM: the rules run on every load; their count is in the side menu and each opens its row.
 * - History is evidence: Jira's change history rebuilds the plan on any past day; nothing is kept in a file of ours.
 * - Hours for work on the chart; money in its own places: payments (in), procurements and pay (out), and «Финансы»
 *   where they meet (PMBOK 8, Finance). Pay never appears on the chart or in Jira.
 * - Load is shown against each person's norm, so a full week reads as full.
 *
 * It runs on a small server on the PM's Mac (Docker): the server pulls Jira (the token stays there), keeps the
 * payments database and the settings (one set for everyone who opens the Gantt; this browser keeps them only when no
 * host passes `settings`).
 * @module
 */

/** The views in the side menu's order. */
const GANTT_VIEWS = ['portfolio', 'project', 'people', 'payments', 'costs', 'finance', 'changes'];

/** The route a first visit opens: Portfolio by week, every filter off, milestones folded. */
const GANTT_DEFAULT_ROUTE = {
  view: 'portfolio', item: null, unplaced: false, problems: false, settings: false, compare: null, zoom: 'week', period: 'quarter', baseline: false, setup: false,
  filters: { project: [], person: [], status: [], onlyProblems: false, onlyPayments: false, onlyDated: false, subtasks: false, depth: 'milestones' },
};

/**
 * The page's address as a route: `#/project?fp=dialog-website,granat&item=CR-120&compare=2026-11-16&person=u2,u5&only=1`.
 *
 * @remarks
 * The list filters (`fp` projects, `person`, `status`) hold several values, comma-separated; none means all. An older
 * address `#/project/<id>` opens the Project view with that one project chosen.
 */
function parseGanttRoute(hash) {
  const list = (v) => v.split(',').filter((x) => /^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(x));
  const r = JSON.parse(JSON.stringify(GANTT_DEFAULT_ROUTE));
  const m = /^#\/([a-z]+)(?:\/([a-z0-9][a-z0-9-]*))?(?:\?(.*))?$/.exec(hash || '');
  if (!m) return r;
  if (GANTT_VIEWS.includes(m[1])) r.view = m[1];
  if (m[2]) r.filters.project = [m[2]];
  new URLSearchParams(m[3] || '').forEach((v, k) => {
    // an old `item=rate:<person>` (the pay window) opens the people's setup, where pay is now edited in each row
    if (k === 'item') { if (/^rate:/.test(v)) r.setup = 'people'; else r.item = v; }
    else if (k === 'problems') r.problems = v === '1' ? true : /^[a-zA-Z]+$/.test(v) ? v : false;
    else if (k === 'compare') r.compare = v;
    else if (k === 'zoom') r.zoom = v;
    else if (k === 'period') r.period = ['month', 'quarter', 'year', 'all'].indexOf(v) >= 0 ? v : 'quarter';
    // the projects and the people are set up from their lists (`setup=`); an old `settings=projects|people` opens them there
    else if (k === 'settings') { if (v === 'projects' || v === 'people') r.setup = v; else r.settings = v === 'rules' ? 'rules' : 'app'; }
    else if (k === 'setup') r.setup = v === 'projects' || v === 'people' ? v : false;
    else if (k === 'unplaced') r.unplaced = v === '1';
    else if (k === 'baseline') r.baseline = v === '1';
    else if (k === 'fp') r.filters.project = list(v);
    else if (k === 'person') r.filters.person = list(v);
    else if (k === 'status') r.filters.status = list(v).filter((x) => ['todo', 'progress', 'blocked', 'done'].includes(x));
    else if (k === 'only') r.filters.onlyProblems = v === '1';
    else if (k === 'pay') r.filters.onlyPayments = v === '1';
    else if (k === 'dated') r.filters.onlyDated = v === '1';
    else if (k === 'sub') r.filters.subtasks = v === '1';
    else if (k === 'depth') r.filters.depth = v === 'open' ? 'items' : 'milestones';
  });
  return r;
}

/** A route as the page's address; the inverse of `parseGanttRoute`. */
function ganttRouteHash(r) {
  const q = new URLSearchParams();
  if (r.item) q.set('item', r.item);
  if (r.problems) q.set('problems', r.problems === true ? '1' : r.problems);
  if (r.compare) q.set('compare', r.compare);
  if (r.zoom !== 'week') q.set('zoom', r.zoom);
  if (r.view === 'finance' && r.period && r.period !== 'quarter') q.set('period', r.period);
  if (r.settings) q.set('settings', r.settings === true ? 'app' : r.settings);
  if (r.setup) q.set('setup', r.setup);
  if (r.unplaced) q.set('unplaced', '1');
  if (r.baseline) q.set('baseline', '1');
  ['project', 'person', 'status'].forEach((k) => { const v = r.filters[k] || []; if (v.length) q.set(k === 'project' ? 'fp' : k, v.join(',')); });
  if (r.filters.onlyProblems) q.set('only', '1');
  if (r.filters.onlyPayments) q.set('pay', '1');
  if (r.filters.onlyDated) q.set('dated', '1');
  if (r.filters.subtasks) q.set('sub', '1');
  if (r.filters.depth === 'items') q.set('depth', 'open');
  const s = q.toString();
  return '#/' + r.view + (s ? '?' + s : '');
}

/**
 * The CONE RED Gantt page: a Gantt chart over Jira project CR (read only) with its five views, filters, comparison
 * with a past day, problems and the item panel.
 *
 * @remarks
 * Props:
 * - `data` - a `GanttData`-shaped plan (the sample data by default)
 * - `dataState` - `ready`, `loading`, `empty` (the mirror holds no items), `error` (it could not be read)
 * - `strip` - `''`, `refreshFailed` or `offline`: the line that says older data is shown
 * - `refreshFails` - the next Refresh fails (for review)
 * - `mirrorAsOf` - when the export script last pulled Jira (`'2026-12-01T16:05'`); Refresh reads the mirror and shows
 *   this time. Without it Refresh finds nothing newer and the time stays `data.asOf`: the page never invents a time
 * - `paymentsAsOf` - the same for the payments database (`data.paymentsAsOf` until a Refresh finds a newer one or a
 *   payment is saved: then the saved change's time)
 * - `settings` - the shared settings the host keeps (`GanttSettings` shape) instead of this browser's saved ones;
 *   the viewer's own language and theme always come from this browser. `onSettings(s)` hears every change with
 *   `dark` added (the prototype colours its own page with the theme); a host stores `GanttSettings.shared(s)`
 * - `useHash` - keep the route in the address, so Back and a shared link reopen the same view (default true)
 * - `onRefresh()` - «Обновить» with real data: returns a promise of `{data, mirrorAsOf?, paymentsAsOf?}`. While it is
 *   pending the button spins and the chart stays; resolved, the page draws the new plan and its times (the route,
 *   the open panel, filters and zoom kept; an open item the new plan lacks closes); rejected, the older plan stays and
 *   the strip says the refresh failed. Without it, Refresh only re-reads the times (`mirrorAsOf`, the prototype)
 * - `onRetry()` - the error state's «Попробовать снова», same contract: loading while pending, the plan on resolve,
 *   the error state again on reject
 * - `onPaymentSave(payment, change)` - recording money received (without it the page only reads payments): the
 *   payment as it should now be (one receipt added, fixed or removed) and `change` = `{action, by, comment, summary}`
 *   (`action`: receipt.add / receipt.edit / receipt.delete; `by` a person id; `comment` required; `summary` the change
 *   in words of the page's language). Returns a promise of the saved payment with its `log` (the host appends `{at,
 *   by, action, summary, comment}`); the page draws it at once. A rejection keeps the form and shows its message
 * - `onCostSave(cost, change)` - recording procurements («Закупки»; without it the view only reads): the procurement as
 *   it should now be (`id` null for a new one) and `change` = `{action, by, comment, summary}` (`action`: cost.add /
 *   cost.edit / cost.delete). Returns a promise of the saved procurement with its id and `log` (for cost.delete, the
 *   host removes it and keeps its log); the page draws it at once. A rejection keeps the form and shows its message
 * - `getRate(date, currency)` - a promise of the NBU official rate of that day crossed to the reporting currency
 *   (USD per 1 unit), or `null` when the NBU has none; the receipt form prefills its rate with it
 * - `author` - who is entering, when the host knows (a person id); without it the form asks once and this browser
 *   remembers the answer (`coneRedGantt.author`)
 * - a new `data` prop (the host reloaded the plan) is drawn at once, with `data.asOf` / `data.paymentsAsOf`
 *
 * The page speaks Russian; English, the theme and the warnings' limits are in Settings (the account row at the foot of the side menu),
 * kept by the host for everyone when it passes `settings`, else in this browser. Everything a viewer opens - the view, the project, the item panel, Problems, Settings, the
 * compared day, the filters and the zoom - is in the address. Opening something pushes a step, so the browser's Back closes it again; dragging the
 * compare slider replaces the step instead of adding one per day.
 *
 * Used in: The product itself; the prototype mounts it.
 *
 * @invariant nothing on the page writes to Jira: a change to the plan is made by «Open in Jira» and shows after Refresh.
 * @invariant money received is written only through `onPaymentSave`, procurements (commissions among them) only through `onCostSave`, pay
 *   through `onRateSave`, budgets through `onBudgetSave`, baselines through `onBaselineSave` - each by a named person
 *   with a comment.
 * @invariant amounts only on payments (coins, the Payments view and its month table, the payment window),
 *   procurements (the Закупки view, its window) and «Финансы» (the P&L, rates, budgets), from our database; pay only
 *   in «Финансы».
 */
function GanttApp({ data, dataState, strip, refreshFails, mirrorAsOf, paymentsAsOf, settings: initial, onSettings, useHash, onRefresh, onRetry, onRateSave, onBudgetSave, onBaselineSave,
  onPaymentSave, onCostSave, getRate, author: hostAuthor }) {
  // the plan drawn: what the host's onRefresh / onRetry last returned (or a saved payment changed), else the data prop, else the sample
  const [loaded, setLoaded] = React.useState(null);
  const full = loaded || data || NS.GanttData;
  const fullRef = React.useRef(full);
  fullRef.current = full;
  // who enters payments: the host's answer, else this browser's
  const [author, setAuthorState] = React.useState(() => hostAuthor || readAuthor());
  const hashOn = useHash !== false;
  const [route, setRoute] = React.useState(() => (hashOn ? parseGanttRoute(window.location.hash) : GANTT_DEFAULT_ROUTE));
  // the viewer's own settings (language, theme) always from this browser; the shared rest from the host, if it keeps them
  const [settings, setSettingsState] = React.useState(() => (initial
    ? NS.GanttSettings.clamp(Object.assign({}, initial, NS.GanttSettings.personal(NS.GanttSettings.load()))) : NS.GanttSettings.load()));
  const L = NS.GanttI18n.make(settings.lang);
  const dark = useGanttDark(settings.theme);
  const [state, setState] = React.useState(dataState || 'ready');
  const [asOf, setAsOf] = React.useState(full.asOf.slice(11, 16));
  const [payAsOf, setPayAsOf] = React.useState(full.paymentsAsOf ? full.paymentsAsOf.slice(11, 16) : null);
  // the plan every view draws: the projects switched off in Settings (and empty ones, if hidden) are left out;
  // `plan.full` keeps everything for a person's load and, by the setting, the money totals
  const plan = React.useMemo(() => NS.GanttView.visiblePlan(NS.GanttView.withSettings(full, settings), settings), [full, settings.hiddenProjects, settings.emptyProjects, settings.hiddenPeople, settings.priorities, settings.people]);
  const [refreshing, setRefreshing] = React.useState(false);
  // a short note that something went through (Toast); failures stay where they happened
  const [toast, setToast] = React.useState(null);
  const note = (text) => setToast({ id: Date.now(), text });
  const [ownStrip, setOwnStrip] = React.useState('');
  const [unfolded, setUnfolded] = React.useState(() => new Set());
  const [flashKey, setFlashKey] = React.useState(null);

  React.useEffect(() => { setState(dataState || 'ready'); }, [dataState]);
  // the host reloaded the plan: draw it, with its own times
  const firstData = React.useRef(true);
  React.useEffect(() => {
    if (firstData.current) { firstData.current = false; return; }
    if (!data) return;
    setLoaded(null);
    setAsOf(data.asOf.slice(11, 16));
    setPayAsOf(data.paymentsAsOf ? data.paymentsAsOf.slice(11, 16) : null);
  }, [data]);
  // an open item the new plan no longer has closes (an item's key, a payment's id, a procurement's id - or `new`, the
  // form of a new procurement - all count)
  React.useEffect(() => {
    const known = (k) => plan.byKey[k] || NS.GanttPay.byKey(plan, k) || (route.view === 'costs' && (k === 'new' || NS.GanttCosts.byId(plan, k)))
      || (route.view === 'finance' && /^fin:/.test(k) && plan.projects.some((p) => 'fin:' + p.id === k));
    if (route.item && !known(route.item)) nav({ item: null }, true);
  }, [plan]);
  const takeResult = (res) => {
    setLoaded(res.data);
    setAsOf((res.mirrorAsOf || res.data.asOf).slice(11, 16));
    const pay = res.paymentsAsOf || res.data.paymentsAsOf;
    setPayAsOf(pay ? pay.slice(11, 16) : null);
  };
  React.useEffect(() => {
    if (!hashOn) return undefined;
    const on = () => setRoute(parseGanttRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on); };
  }, [hashOn]);
  React.useEffect(() => {
    if (!flashKey) return undefined;
    const t = setTimeout(() => setFlashKey(null), 1800);
    return () => clearTimeout(t);
  }, [flashKey]);

  // each view keeps its own filters (a filter narrows the view it is on: Apple HIG, Material 3): leaving a view keeps
  // them for when you come back; a view first opened starts unfiltered - the Project view on the first project by priority
  const keptFilters = React.useRef({});
  const firstFilters = (v) => {
    const top = NS.GanttView.byPriority(plan.projects)[0];
    return Object.assign({}, GANTT_DEFAULT_ROUTE.filters, v === 'project' && top ? { project: [top.id] } : {});
  };
  const nav = (patch, replace) => {
    const moving = patch.view && patch.view !== route.view;
    if (moving) keptFilters.current[route.view] = route.filters;
    const base = moving ? keptFilters.current[patch.view] || firstFilters(patch.view) : route.filters;
    const next = Object.assign({}, route, patch, { filters: Object.assign({}, base, patch.filters || {}) });
    if (hashOn) {
      const h = ganttRouteHash(next);
      try { window.history[replace ? 'replaceState' : 'pushState'](null, '', h); } catch (e) { window.location.hash = h; }
    }
    setRoute(next);
  };
  // with a settings prop the host keeps them (on its server, one set for everyone); else this browser does
  const hostKeeps = !!initial;
  const firstSettings = React.useRef(true);
  React.useEffect(() => {
    if (firstSettings.current) { firstSettings.current = false; return; }
    if (initial) setSettingsState((cur) => NS.GanttSettings.clamp(Object.assign({}, initial, NS.GanttSettings.personal(cur))));
  }, [initial]);
  const setSettings = (next) => {
    const s = NS.GanttSettings.clamp(next);
    setSettingsState(s);
    NS.GanttSettings.save(hostKeeps ? NS.GanttSettings.personal(s) : s);
    if (onSettings) onSettings(Object.assign({ dark: s.theme === 'dark' || (s.theme === 'system' && systemDark()) }, s));
  };
  React.useEffect(() => { if (onSettings) onSettings(Object.assign({ dark }, settings)); }, [dark]);
  React.useEffect(() => { document.documentElement.lang = settings.lang; }, [settings.lang]);
  const { blockedLimit, horizonWeeks, loadUnder, loadOver } = settings;
  // rules run on everything (a person's load counts every project); a switched-off project's own problems leave the list
  const allWarnings = React.useMemo(() => NS.GanttView.onlyVisible(plan, NS.GanttRules.warnings(full, { blockedLimit, horizonWeeks, loadUnder, loadOver })), [plan, full, blockedLimit, horizonWeeks, loadUnder, loadOver]);
  // the projects the Project view shows: the chosen ones the data has, else every shown project by priority
  const byPriority = NS.GanttView.byPriority(plan.projects);
  const chosenProjects = (NS.GanttView.chosen(route.filters.project) || []).filter((id) => plan.projects.some((p) => p.id === id));
  const projectIds = chosenProjects.length ? byPriority.map((p) => p.id).filter((id) => chosenProjects.includes(id)) : byPriority.map((p) => p.id);
  const effFilters = route.filters;
  // the Project view opened by its address with no project chosen starts on the first by priority, as from the menu
  const startedOn = React.useRef(false);
  React.useEffect(() => {
    if (startedOn.current || state !== 'ready') return;
    startedOn.current = true;
    if (route.view === 'project' && !NS.GanttView.chosen(route.filters.project) && byPriority[0]) nav({ filters: { project: [byPriority[0].id] } }, true);
  }, [state]);
  // each view counts its own problems: the Payments view, the payment ones only
  const viewWarnings = NS.GanttView.visibleWarnings(plan, allWarnings, effFilters);
  const warnings = route.view === 'payments' ? viewWarnings.filter((w) => w.payment) : viewWarnings;
  const open = (key) => nav({ item: key, unplaced: false, problems: false, settings: false });
  const toggle = (key) => setUnfolded((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  // «Подзадачи» flips what a chevron means (open by default or folded by default): items start over, epics keep theirs
  // «Показать» sets every row's default (milestones only, their work, or down to sub-tasks): chevrons start over
  // «Свернуть все» / «Развернуть все»: the level, and no row left as an exception
  const foldAll = (k) => (v) => { setUnfolded(new Set()); nav({ filters: Object.assign({}, route.filters, { [k]: v }) }); };

  const refresh = () => {
    setRefreshing(true);
    if (onRefresh) {
      // the host reads Jira and the payments again; the older plan stays until the new one arrives, and stays if it fails
      Promise.resolve().then(onRefresh)
        .then((res) => { takeResult(res); setOwnStrip(''); note(L.t('toast.refreshed')); })
        .catch(() => setOwnStrip('refreshFailed'))
        .then(() => setRefreshing(false));
      return;
    }
    setTimeout(() => {
      setRefreshing(false);
      if (refreshFails) { setOwnStrip('refreshFailed'); return; }
      // Refresh reads the mirror again: the time shown is the script's last pull, never the clock of this page
      setAsOf((mirrorAsOf || full.asOf).slice(11, 16));
      if (full.paymentsAsOf) setPayAsOf((paymentsAsOf || full.paymentsAsOf).slice(11, 16));
      setOwnStrip('');
      note(L.t('toast.refreshed'));
    }, 900);
  };
  const retry = () => {
    setState('loading');
    if (onRetry) {
      Promise.resolve().then(onRetry).then((res) => { takeResult(res); setState('ready'); }).catch(() => setState('error'));
      return;
    }
    setTimeout(() => setState('ready'), 700);
  };

  // what the page writes (payments received, procurements) goes the same way: the host saves it with who and why, the
  // page swaps the saved record into the plan it draws, and a Toast says what went through
  const withList = (key, fn) => { const base = fullRef.current; const next = Object.assign({}, base, { [key]: fn(base[key] || []) }); fullRef.current = next; setLoaded(next); };
  const writer = { people: full.people, author: hostAuthor || author, onAuthor: hostAuthor ? null : (id) => { setAuthorState(id); keepAuthor(id); } };
  const saveVia = (host, after) => (next, change) => Promise.resolve()
    .then(() => host(next, Object.assign({ by: writer.author }, change)))
    .then((saved) => {
      after(next, saved, change);
      note(L.t(/\.delete$/.test(change.action) ? 'toast.deleted' : 'toast.saved', { what: change.summary }));
      return saved;
    });
  const stamp = (saved) => { const at = (saved && saved.log || []).reduce((a, r) => (r.at > a ? r.at : a), ''); if (at) setPayAsOf(at.slice(11, 16)); };
  const edit = onPaymentSave ? Object.assign({}, writer, { getRate, onSave: saveVia(onPaymentSave, (next, saved) => {
    withList('payments', (list) => list.map((x) => (x.id === saved.id ? saved : x)));
    stamp(saved);
  }) }) : null;
  const costEdit = onCostSave ? Object.assign({}, writer, { getRate, onSave: saveVia(onCostSave, (next, saved, change) => {
    withList('costs', (list) => (change.action === 'cost.delete' ? NS.GanttCosts.edit.drop(list, next.id) : NS.GanttCosts.edit.save(list, saved)));
  }) }) : null;

  const rateEdit = onRateSave ? Object.assign({}, writer, { onSave: saveVia(onRateSave, (next, saved, change) => {
    withList('rates', (list) => (change.action === 'rate.delete' ? NS.GanttFinance.edit.dropRate(list, next.id) : NS.GanttFinance.edit.saveRate(list, saved)));
  }) }) : null;
  const budgetEdit = onBudgetSave ? Object.assign({}, writer, { onSave: saveVia(onBudgetSave, (next, saved) => {
    withList('budgets', (list) => NS.GanttFinance.edit.saveBudget(list, saved));
  }) }) : null;
  const baselineEdit = onBaselineSave ? Object.assign({}, writer, { onSave: saveVia(onBaselineSave, (next, saved) => {
    withList('baselines', (list) => list.concat([saved]));
  }) }) : null;
  const views = GANTT_VIEWS;
  const view = route.view;

  // the payment `item=` names (its invoice task's key, or its id when it has none): it opens in the payment's window, not the item's
  const openPay = route.item && state === 'ready' && route.view !== 'costs' && route.view !== 'finance' && (!plan.byKey[route.item] || plan.byKey[route.item].invoice)
    ? NS.GanttPay.byKey(plan, route.item) : null;

  const setupProjects = () => nav({ setup: 'projects', item: null, problems: false, settings: false });
  const setupPeople = () => nav({ setup: 'people', item: null, problems: false, settings: false });

  const goProblem = (w) => {
    if (w.payment) { nav({ view: 'payments', problems: false, item: w.key || w.payment }); setFlashKey(w.key || w.payment); return; }
    if (w.rule === 'overNorm') { nav({ view: 'people', problems: false, item: null }); setFlashKey('person:' + w.person); return; }
    const it = plan.byKey[w.key];
    // the row must be on screen whatever level «Показать» set: its epic open, and a sub-task's parent open
    const depth = route.filters.depth || 'milestones';
    setUnfolded((s) => {
      const n = new Set(s);
      if (it.epic) { if (depth === 'milestones') n.add('fold:' + it.epic); else n.delete('fold:' + it.epic); }
      if (it.type === 'subtask') n.add(it.parent);
      return n;
    });
    // its project among the chosen ones, so the row is not filtered away
    const kept = route.view === 'project' ? route.filters : keptFilters.current.project || firstFilters('project');
    const fp = NS.GanttView.chosen(kept.project);
    nav({ view: 'project', problems: false, item: it.key, filters: fp && !fp.includes(it.project) ? { project: fp.concat([it.project]) } : { project: kept.project } });
    setFlashKey(it.key);
  };
  // a view or a zoom change cross-fades (View Transitions API); without it, or with reduced motion, it just changes
  const morph = (fn) => {
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || still || !window.ReactDOM || !window.ReactDOM.flushSync) { fn(); return; }
    document.startViewTransition(() => window.ReactDOM.flushSync(fn));
  };
  const onView = (v) => morph(() => nav({ view: v, item: null }));
  // a project's name (Portfolio, Payments) opens the Project view with that project chosen
  const toProject = (id) => nav({ view: 'project', item: null, filters: { project: [id] } });
  const compareCounts = route.compare && state === 'ready'
    ? NS.GanttView.context(plan, { filters: effFilters, compare: route.compare, warnings, L }).counts() : null;

  const noMatch = React.createElement(StateView, { kind: "noMatch", actionLabel: L.t('state.clearFilters'), onAction: () => nav({ filters: GANTT_DEFAULT_ROUTE.filters }),} );
  const common = { data: plan, filters: route.filters, zoom: route.zoom, compare: route.compare, warnings, selectedKey: route.item, flashKey, onOpen: open, empty: noMatch };
  let body = null;
  if (state === 'loading') body = React.createElement(ChartSkeleton, null );
  else if (state === 'error') body = React.createElement(StateView, { kind: "error", actionLabel: L.t('state.retry'), onAction: retry,} );
  else if (state === 'empty') body = React.createElement(StateView, { kind: "empty",} );
  else {
    if (view === 'portfolio') body = React.createElement(PortfolioView, { ...common, onSetup: setupProjects, onProject: toProject,} );
    else if (view === 'project') body = React.createElement(ProjectView, { ...common, onSetup: setupProjects, projectIds: projectIds, unfolded: unfolded, onToggle: toggle, onFoldAll: foldAll('depth'),} );
    else if (view === 'people') body = React.createElement(PeopleView, { ...common, onSetup: setupPeople, loadLimits: { loadUnder, loadOver }, unfolded: unfolded, onToggle: toggle, onFoldAll: foldAll('subtasks'),} );
    else if (view === 'payments') body = React.createElement(PaymentsView, { ...common, onSetup: setupProjects, onUnplaced: () => nav({ unplaced: true, item: null, problems: false, settings: false }),
      onPaidOut: () => nav({ view: 'costs', item: null, problems: false, settings: false, unplaced: false }), emptyMonths: settings.emptyMonths, hiddenMoney: settings.hiddenMoney, onOverdue: () => nav({ problems: 'payOverdue', item: null, settings: false }), onProject: toProject,
      empty: React.createElement(StateView, { kind: "empty", title: L.t('pay.emptyTitle'), body: L.t('pay.emptyBody'),} ),} );
    else if (view === 'costs') body = React.createElement(CostsView, { data: plan, filters: route.filters, selectedKey: route.item, onOpen: (id) => nav({ item: id, problems: false, settings: false }),
      onAdd: costEdit ? () => nav({ item: 'new', problems: false, settings: false }) : null, empty: noMatch,} );
    else if (view === 'finance') body = React.createElement(FinanceView, { data: plan, filters: route.filters, period: route.period, selectedKey: route.item,
      onProject: (id) => nav({ item: 'fin:' + id, problems: false, settings: false }),} );
    else body = React.createElement(ChangesView, { data: plan, filters: route.filters, compare: route.compare, onOpen: open,
      empty: React.createElement(StateView, { kind: "empty", title: L.t('changes.emptyTitle'), body: L.t('changes.emptyBody'),} ),} );
  }

  return (
    React.createElement(GanttI18nContext.Provider, { value: L,}
    , React.createElement('div', { className: "cr-app", 'data-theme': dark ? 'dark' : 'light', lang: settings.lang,}
      , React.createElement(TipLayer, null )
      , React.createElement(Toast, { toast: toast, onDone: () => setToast(null),} )
      , React.createElement(AppSidebar, { view: view, views: views, onView: onView, problems: state === 'ready' ? warnings.length : 0, problemsOpen: !!route.problems,
        onProblems: () => nav({ problems: !route.problems, item: null, unplaced: false, settings: false }), asOf: asOf, payAsOf: payAsOf, refreshing: refreshing, onRefresh: refresh,
        you: full.people.find((p) => p.id === writer.author) || null, settingsOpen: !!route.settings,
        onSettings: () => nav({ settings: route.settings ? false : 'app', item: null, unplaced: false, problems: false }),
        rail: settings.rail, onRail: (r) => setSettings(Object.assign({}, settings, { rail: r })),} )
      , React.createElement('div', { className: "cr-page",}
      , React.createElement(FilterBar, { data: plan, title: view === 'project' && chosenProjects.length === 1 ? (plan.projects.find((p) => p.id === chosenProjects[0]) || {}).name : L.t('view.' + view), summary: settings.summary, onSummary: view === 'people' || view === 'changes' ? null : (x) => setSettings(Object.assign({}, settings, { summary: x })),
        tools: view === 'finance' ? React.createElement(Select, { label: L.t('fin.period'), value: route.period, onChange: (x) => nav({ period: x }, true), options: NS.GanttFinance.PERIODS.map((x) => ({ value: x, label: L.t('fin.period.' + x) })),} ) : null,
        action: view === 'costs' && costEdit ? React.createElement(Button, { kind: "primary", icon: "plus", onClick: () => nav({ item: 'new', problems: false, settings: false }),}, L.t('cost.add')) : null,
        hidden: plan.hiddenCount, onHidden: setupProjects, filters: route.filters, onFilters: (f) => nav({ filters: f }, true), zoom: route.zoom, onZoom: (z) => morph(() => nav({ zoom: z }, true)),
        comparing: !!route.compare, onCompare: () => nav({ compare: route.compare ? null : NS.GanttDates.addDays(plan.today, -14) }),
        showZoom: view !== 'changes' && view !== 'costs' && view !== 'finance', showPayments: view !== 'people' && view !== 'payments' && view !== 'finance', showPlan: view !== 'costs' && view !== 'finance', showPerson: view !== 'finance', showShared: view === 'costs',} )
      , route.compare && view !== 'costs' && view !== 'finance' ? React.createElement(CompareBar, { date: route.compare, min: plan.historyStart, max: plan.today, onDate: (d) => nav({ compare: d }, true),
        counts: compareCounts || { later: 0, earlier: 0, added: 0, closed: 0 }, onClose: () => nav({ compare: null, baseline: false }),
        baselines: plan.baselines, onFix: baselineEdit ? () => nav({ baseline: true, item: null, problems: false, settings: false }) : null,} ) : null
      , React.createElement(StatusStrip, { kind: strip || ownStrip, asOf: asOf, payAsOf: payAsOf,} )
      , React.createElement('main', { className: "cr-main",}
        , React.createElement(GanttLayoutContext.Provider, { value: { labelW: settings.labelW, onLabelW: (w) => setSettings(Object.assign({}, settings, { labelW: w })),
          summary: settings.summary, colW: settings.colW, onColW: (k, w) => setSettings(Object.assign({}, settings, { colW: Object.assign({}, settings.colW, { [k]: w == null ? undefined : w }) })) },}, body)
        , route.item && state === 'ready' && view === 'costs' ? React.createElement(CostDialog, { data: plan, costId: route.item, onClose: () => nav({ item: null }), edit: costEdit,} ) : null
        , openPay ? React.createElement(PaymentDialog, { data: plan, payment: openPay, warnings: allWarnings, onOpen: open, onClose: () => nav({ item: null }), edit: edit, costEdit: costEdit,} ) : null
        , route.item && state === 'ready' && view === 'finance' && /^fin:/.test(route.item) ? React.createElement(ProjectFinanceDialog, { data: plan, projectId: route.item.slice(4), period: route.period, onClose: () => nav({ item: null }), edit: budgetEdit,} ) : null
        , route.item && state === 'ready' && view !== 'costs' && view !== 'finance' && !openPay ? React.createElement(ItemDialog, { data: plan, itemKey: route.item, warnings: allWarnings, onOpen: open, onClose: () => nav({ item: null }),} ) : null
        , route.unplaced && view === 'payments' && state === 'ready' ? React.createElement(UnplacedDialog, { data: plan, onClose: () => nav({ unplaced: false }),} ) : null
        , route.problems && state === 'ready' ? React.createElement(ProblemsDialog, { warnings: warnings, data: plan, onGo: goProblem, onClose: () => nav({ problems: false }),
          only: route.problems === true ? null : route.problems, onAll: () => nav({ problems: true }),} ) : null
        , route.baseline && baselineEdit && state === 'ready' ? React.createElement(BaselineDialog, { data: plan, edit: baselineEdit, onClose: () => nav({ baseline: false }),
          onSaved: (b) => nav({ baseline: false, compare: b.at.slice(0, 10) }),} ) : null
        , route.settings ? React.createElement(SettingsDialog, { settings: settings, onSettings: setSettings, who: writer, tab: route.settings, onTab: (t) => nav({ settings: t }, true), onClose: () => nav({ settings: false }),} ) : null
        /* the lists' setup: one window each; a person's pay is edited in the people's own rows */
        , route.setup === 'projects' && state === 'ready' ? React.createElement(ProjectsSetupDialog, { settings: settings, onSettings: setSettings, data: full, onClose: () => nav({ setup: false }),} ) : null
        , route.setup === 'people' && state === 'ready' ? React.createElement(PeopleSetupDialog, { settings: settings, onSettings: setSettings, data: full,
          onClose: () => nav({ setup: false }), edit: rateEdit,} ) : null
      )
      , view !== 'changes' && view !== 'costs' && view !== 'finance' && state === 'ready' ? React.createElement(Legend, { compare: !!route.compare, payments: view === 'payments', people: view === 'people',} ) : null
      )
    )
    )
  );
}

/** The browser storage key that keeps who enters payments here. */
const AUTHOR_KEY = 'coneRedGantt.author';
/** Who enters payments in this browser (a person id), as they chose it once; `null` before. */
function readAuthor() { try { return window.localStorage.getItem(AUTHOR_KEY) || null; } catch (e) { return null; } }
/** Keeps who enters payments in this browser; `null` forgets it. A blocked storage keeps it for this visit only. */
function keepAuthor(id) { try { if (id) window.localStorage.setItem(AUTHOR_KEY, id); else window.localStorage.removeItem(AUTHOR_KEY); } catch (e) { /* this visit only */ } }

/** Whether the system asks for the dark theme (used while the theme is «Как в системе»). */
function systemDark() {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; }
}

/** Whether the page draws dark: the theme setting, with `system` following the computer as it changes. */
function useGanttDark(theme) {
  const [sys, setSys] = React.useState(systemDark);
  React.useEffect(() => {
    if (theme !== 'system' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSys(mq.matches);
    on();
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, [theme]);
  return theme === 'dark' || (theme === 'system' && sys);
}

Object.assign(NS, { GanttApp, parseGanttRoute, ganttRouteHash, GANTT_DEFAULT_ROUTE });

window.ConeRedGantt = NS;
})();
