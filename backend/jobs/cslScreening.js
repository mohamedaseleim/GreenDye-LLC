// Daily automatic check of approved people against the U.S. Consolidated
// Screening List. The list is downloaded from trade.gov, the names of
// approved trainers, verified consultants and the clients of ongoing
// projects are compared with it, and every new possible match is written
// as a "possible_match" screening for an administrator to review. Each run
// is logged, so the company can show the screening is repeated as the list
// changes.

const crypto = require('crypto');
const SanctionsScreening = require('../models/SanctionsScreening');
const ScreeningRun = require('../models/ScreeningRun');
const ScreeningAlert = require('../models/ScreeningAlert');
const Trainer = require('../models/Trainer');
const Consultant = require('../models/Consultant');
const ConsultingProject = require('../models/ConsultingProject');
const SystemSettings = require('../models/SystemSettings');
const { sendEmail, createEmailTemplate } = require('../services/emailService');
const { escapeHtml } = require('../utils/html');
const logger = require('../utils/logger');
const { findMatches, parseList } = require('../utils/cslMatcher');

const DEFAULT_LIST_URL = 'https://data.trade.gov/downloadable_consolidated_screening_list/v1/consolidated.json';
const MAX_BYTES = 200 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RUN_HOUR_UTC = 3;
const STUCK_RUN_MS = 2 * 60 * 60 * 1000;
const MAX_STORED_MATCHES = 500;
const MAX_STORED_NAMES = 100;
const LOCK = 'csl-screening';
// Every project status that has not ended.
const ONGOING_PROJECTS = ['planning', 'awaiting_contract', 'awaiting_advance_payment', 'active', 'on_hold', 'final_review', 'disputed'];
const SOURCE = 'Consolidated Screening List (trade.gov), daily automatic check';

const listUrl = () => process.env.CSL_DOWNLOAD_URL || DEFAULT_LIST_URL;

const downloadList = async (url = listUrl()) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`The screening list could not be downloaded (HTTP ${response.status})`);
    if (Number(response.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('The screening list is larger than expected');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_BYTES) throw new Error('The screening list is larger than expected');
    return {
      url,
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
      data: JSON.parse(buffer.toString('utf8'))
    };
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Downloading the screening list took too long');
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

// The people to check, each with the names to compare.
const subjectsToCheck = async () => {
  const [trainers, consultants, projects] = await Promise.all([
    Trainer.find({ applicationStatus: 'approved' }).select('fullName user').populate('user', 'name').lean(),
    Consultant.find({ verificationStatus: 'verified' }).select('fullName user').populate('user', 'name').lean(),
    ConsultingProject.find({ status: { $in: ONGOING_PROJECTS } })
      .select('client consultationRequest')
      .populate('client', 'name')
      .populate('consultationRequest', 'organizationName')
      .lean()
  ]);

  const subjects = new Map();
  const add = (subjectType, id, names) => {
    if (!id) return;
    const key = `${subjectType}:${id}`;
    const subject = subjects.get(key) || { subjectType, subject: String(id), names: [] };
    for (const item of names) {
      const name = String(item.name || '').trim();
      if (name && !subject.names.some(existing => existing.name.toLowerCase() === name.toLowerCase())) {
        subject.names.push({ name, role: item.role });
      }
    }
    if (subject.names.length) subjects.set(key, subject);
  };

  trainers.forEach(item => add('trainer', item._id, [{ name: item.fullName, role: 'person' }, { name: item.user?.name, role: 'alias' }]));
  consultants.forEach(item => add('consultant', item._id, [{ name: item.fullName, role: 'person' }, { name: item.user?.name, role: 'alias' }]));
  projects.forEach(item => add('client', item.client?._id, [
    { name: item.client?.name, role: 'person' },
    { name: item.consultationRequest?.organizationName, role: 'entity' }
  ]));
  return [...subjects.values()];
};

// Sorts the list entries already found for a person: those an administrator
// has answered since (reviewed) and those still waiting for an answer.
const previousFindings = history => {
  const reviewed = new Set();
  const pending = new Set();
  let answeredLater = false;
  let confirmedMatch = false;
  for (const record of history) {
    if (record.result === 'possible_match') {
      for (const match of record.matches || []) (answeredLater ? reviewed : pending).add(match.entryId);
    } else {
      if (!answeredLater && record.result === 'match') confirmedMatch = true;
      answeredLater = true;
    }
  }
  return { reviewed, pending, confirmedMatch };
};

// The names kept on the record: the person's own name, then the names that
// matched (each match also says which name it was compared with).
const namesForRecord = (subject, matches) => {
  const matched = new Set(matches.map(match => match.searchedName));
  const [first, ...rest] = subject.names;
  return [first, ...rest.filter(item => matched.has(item.name))].slice(0, MAX_STORED_NAMES);
};

// Compares one person with the list; writes a possible_match screening and
// an alert to send when something new was found.
const checkSubject = async (subject, entries) => {
  const matches = findMatches(subject.names.map(item => item.name), entries);
  if (!matches.length) return { matches: 0, record: null };

  const history = await SanctionsScreening.find({ subjectType: subject.subjectType, subject: subject.subject })
    .sort({ screenedAt: -1, _id: -1 })
    .select('result matches')
    .lean();
  const { reviewed, pending, confirmedMatch } = previousFindings(history);
  // A confirmed match already blocks everything and has been escalated.
  if (confirmedMatch) return { matches: matches.length, record: null };
  const open = matches.filter(match => !reviewed.has(match.entryId));
  const fresh = open.filter(match => !pending.has(match.entryId));
  if (!fresh.length) return { matches: matches.length, record: null };

  // New findings first, so they are kept even when there are very many.
  const kept = [...fresh, ...open.filter(match => pending.has(match.entryId))].slice(0, MAX_STORED_MATCHES);
  const screenedAt = new Date();
  const record = await SanctionsScreening.create({
    subjectType: subject.subjectType,
    subjectModel: SanctionsScreening.SUBJECT_MODELS[subject.subjectType],
    subject: subject.subject,
    names: namesForRecord(subject, kept),
    source: SOURCE,
    method: 'automatic',
    result: 'possible_match',
    notes: `${open.length} possible match${open.length === 1 ? '' : 'es'} on the list downloaded ${screenedAt.toISOString().slice(0, 10)}${open.length > kept.length ? ` (the first ${kept.length} are listed)` : ''}. Check each one, then record "Possible match cleared" with the reason, or "Confirmed match".`,
    matches: kept,
    screenedAt
  });
  await ScreeningAlert.create({
    screening: record._id,
    subjectType: subject.subjectType,
    subject: subject.subject,
    name: subject.names[0].name,
    matches: kept.length
  });
  return { matches: matches.length, record };
};

const PAGES = { trainer: '/admin/trainers', consultant: '/admin/consultants', client: '/admin/consultation-requests' };

// Sends every alert not delivered yet in one email. Alerts that fail stay
// and are tried again at the next run, up to ten times.
const sendPendingAlerts = async () => {
  const alerts = await ScreeningAlert.find({ sentAt: { $exists: false }, attempts: { $lt: ScreeningAlert.MAX_ATTEMPTS } })
    .sort({ createdAt: 1 })
    .limit(200)
    .lean();
  if (!alerts.length) return 0;
  const settings = await SystemSettings.getSettings();
  // The alerts address of Settings > Notifications, else the contact email
  // of General. These alerts cannot be turned off there: a possible match
  // must always reach someone.
  const to = process.env.COMPLIANCE_ALERT_EMAIL || String(settings?.alerts?.adminEmail || '').trim() || settings?.general?.contactEmail;
  const ids = alerts.map(alert => alert._id);
  const failed = async reason => {
    await ScreeningAlert.updateMany({ _id: { $in: ids } }, { $inc: { attempts: 1 }, $set: { lastError: reason.slice(0, 300) } });
    logger.warn('csl_screening.alert_failed', { alerts: ids.length, reason });
    return 0;
  };
  if (!to) return failed('No recipient: set the alerts address (Settings > Notifications), the contact email (Settings > General) or COMPLIANCE_ALERT_EMAIL');

  const base = process.env.FRONTEND_URL || '';
  const items = alerts.map(alert =>
    `<li>${escapeHtml(alert.name)} (${escapeHtml(alert.subjectType)}): ${alert.matches} possible match${alert.matches === 1 ? '' : 'es'} · <a href="${escapeHtml(`${base}${PAGES[alert.subjectType] || '/admin'}`)}">open</a></li>`).join('');
  let result;
  try {
    result = await sendEmail({
      to,
      subject: 'Possible sanctions match to review',
      html: createEmailTemplate(`
        <h2 style="color:#c62828;font-size:20px;margin-top:0">Possible sanctions match to review</h2>
        <p>The daily check against the U.S. Consolidated Screening List found new possible matches:</p>
        <ul>${items}</ul>
        <p>Open the person's sanctions screening card, compare each listed party with the person, and record "Possible match cleared" with the reason, or "Confirmed match". Approval and contract signature stay blocked until then.</p>
      `, { title: 'Possible sanctions match to review' })
    });
  } catch (error) {
    return failed(error.message || 'The email could not be sent');
  }
  if (!result?.success) return failed(result?.error || 'The email could not be sent');
  await ScreeningAlert.updateMany({ _id: { $in: ids } }, { $set: { sentAt: new Date() }, $inc: { attempts: 1 } });
  return alerts.length;
};

const conflict = message => Object.assign(new Error(message), { statusCode: 409 });

// Reserves the one run that may go on at a time (the unique lock). A run
// still "running" after two hours is marked as stopped first. A manual run
// is refused within cooldownMs of the last run.
const reserveRun = async ({ trigger = 'schedule', startedBy, now = new Date(), cooldownMs = 0 } = {}) => {
  await ScreeningRun.updateMany(
    { status: 'running', startedAt: { $lt: new Date(now.getTime() - STUCK_RUN_MS) } },
    { $set: { status: 'failed', finishedAt: now, error: 'The run stopped before it finished' }, $unset: { lock: '' } }
  );
  if (cooldownMs) {
    const recent = await ScreeningRun.findOne({ startedAt: { $gte: new Date(now.getTime() - cooldownMs) } }).lean();
    if (recent) throw conflict('A check was started less than 10 minutes ago. Wait for it to finish.');
  }
  try {
    return await ScreeningRun.create({ startedAt: now, trigger, startedBy, status: 'running', lock: LOCK, listUrl: listUrl() });
  } catch (error) {
    if (error.code === 11000) throw conflict('A check is already running.');
    throw error;
  }
};

// Does the work of a reserved run and releases the lock.
const processRun = async (run, { download = downloadList } = {}) => {
  let summary;
  try {
    const list = await download();
    const entries = parseList(list.data);
    const subjects = await subjectsToCheck();
    let possibleMatches = 0;
    let newRecords = 0;
    let failedPeople = 0;
    let firstError = '';
    for (const subject of subjects) {
      try {
        const result = await checkSubject(subject, entries);
        possibleMatches += result.matches;
        if (result.record) newRecords += 1;
      } catch (error) {
        // One person's failure does not stop the others.
        failedPeople += 1;
        firstError = firstError || `${subject.subjectType} ${subject.subject}: ${error.message}`;
        logger.error('csl_screening.person_failed', { subjectType: subject.subjectType, subject: subject.subject, message: error.message });
      }
    }
    summary = {
      status: failedPeople ? 'partial' : 'ok',
      listUrl: list.url,
      listSha256: list.sha256,
      listEntries: entries.length,
      peopleChecked: subjects.length - failedPeople,
      possibleMatches,
      newRecords,
      failedPeople,
      ...(firstError ? { error: firstError.slice(0, 500) } : {})
    };
    logger.info('csl_screening.finished', summary);
  } catch (error) {
    summary = { status: 'failed', error: String(error.message || error).slice(0, 500) };
    logger.error('csl_screening.failed', { message: summary.error });
  }
  summary.finishedAt = new Date();
  await ScreeningRun.updateOne({ _id: run._id }, { $set: summary, $unset: { lock: '' } });
  try {
    await sendPendingAlerts();
  } catch (error) {
    logger.warn('csl_screening.alert_failed', { message: error.message });
  }
  return { ...(run.toObject ? run.toObject() : run), ...summary, lock: undefined };
};

const runAutomaticScreening = async ({ trigger = 'schedule', startedBy, now = new Date(), download = downloadList } = {}) => {
  let run;
  try {
    run = await reserveRun({ trigger, startedBy, now });
  } catch (error) {
    if (error.statusCode === 409) return { skipped: true, reason: error.message };
    throw error;
  }
  return { run: await processRun(run, { download }) };
};

// Milliseconds until the next hour:00 UTC.
const msUntilHour = (hour, now = new Date()) => {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next - now;
};

// Runs every day at 03:00 UTC (05:00 in Cairo), and once shortly after a
// start if the last finished run is more than a day old. Set
// CSL_SCREENING_ENABLED=false to turn it off. Timers do not keep the
// process alive during shutdown.
const startCslScreeningJob = () => {
  if (process.env.CSL_SCREENING_ENABLED === 'false') return null;
  const run = () => runAutomaticScreening().catch(error => logger.error('csl_screening.failed', { message: error.message }));
  const catchUp = setTimeout(async () => {
    try {
      const last = await ScreeningRun.findOne({ status: { $in: ['ok', 'partial'] } }).sort({ startedAt: -1 }).lean();
      if (!last || Date.now() - new Date(last.startedAt).getTime() > DAY_MS) await run();
    } catch (error) {
      logger.error('csl_screening.failed', { message: error.message });
    }
  }, 2 * 60 * 1000);
  const first = setTimeout(() => {
    run();
    setInterval(run, DAY_MS).unref();
  }, msUntilHour(RUN_HOUR_UTC));
  catchUp.unref();
  first.unref();
  return { catchUp, first };
};

module.exports = {
  DEFAULT_LIST_URL,
  ONGOING_PROJECTS,
  checkSubject,
  downloadList,
  msUntilHour,
  previousFindings,
  processRun,
  reserveRun,
  runAutomaticScreening,
  sendPendingAlerts,
  startCslScreeningJob,
  subjectsToCheck
};
