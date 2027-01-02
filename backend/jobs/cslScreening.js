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
const ONGOING_PROJECTS = ['planning', 'awaiting_contract', 'awaiting_advance_payment', 'active', 'on_hold', 'final_review'];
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

// Compares one person with the list; writes a possible_match screening when
// something new was found.
const checkSubject = async (subject, entries, now) => {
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
  if (!open.some(match => !pending.has(match.entryId))) return { matches: matches.length, record: null };

  const record = await SanctionsScreening.create({
    subjectType: subject.subjectType,
    subjectModel: SanctionsScreening.SUBJECT_MODELS[subject.subjectType],
    subject: subject.subject,
    names: subject.names,
    source: SOURCE,
    method: 'automatic',
    result: 'possible_match',
    notes: `${open.length} possible match${open.length === 1 ? '' : 'es'} on the list downloaded ${now.toISOString().slice(0, 10)}. Check each one, then record "Possible match cleared" with the reason, or "Confirmed match".`,
    matches: open,
    screenedAt: now
  });
  return { matches: matches.length, record };
};

const alertAdmins = async found => {
  const settings = await SystemSettings.getSettings();
  const to = process.env.COMPLIANCE_ALERT_EMAIL || settings?.general?.contactEmail;
  if (!to) {
    logger.warn('csl_screening.alert_not_sent', { reason: 'no recipient', people: found.length });
    return;
  }
  const base = process.env.FRONTEND_URL || '';
  const pages = { trainer: '/admin/trainers', consultant: '/admin/consultants', client: '/admin/consultation-requests' };
  const items = found.map(item =>
    `<li>${escapeHtml(item.names[0].name)} (${escapeHtml(item.subjectType)}): ${item.count} possible match${item.count === 1 ? '' : 'es'} · <a href="${escapeHtml(`${base}${pages[item.subjectType]}`)}">open</a></li>`).join('');
  const result = await sendEmail({
    to,
    subject: 'Possible sanctions match to review',
    html: createEmailTemplate(`
      <h2 style="color:#c62828;font-size:20px;margin-top:0">Possible sanctions match to review</h2>
      <p>The daily check against the U.S. Consolidated Screening List found new possible matches:</p>
      <ul>${items}</ul>
      <p>Open the person's sanctions screening card, compare each listed party with the person, and record "Possible match cleared" with the reason, or "Confirmed match". Approval and contract signature stay blocked until then.</p>
    `, { title: 'Possible sanctions match to review' })
  });
  if (!result?.success) logger.warn('csl_screening.alert_failed', { people: found.length });
};

// One run. Only one runs at a time; a run that has been "running" for two
// hours is treated as stopped.
const runAutomaticScreening = async ({ trigger = 'schedule', startedBy, now = new Date(), download = downloadList } = {}) => {
  const running = await ScreeningRun.findOne({ status: 'running', startedAt: { $gte: new Date(now.getTime() - STUCK_RUN_MS) } }).lean();
  if (running) return { skipped: true, run: running };
  const run = await ScreeningRun.create({ startedAt: now, trigger, startedBy, status: 'running', listUrl: listUrl() });
  try {
    const list = await download();
    const entries = parseList(list.data);
    const subjects = await subjectsToCheck();
    let possibleMatches = 0;
    const found = [];
    for (const subject of subjects) {
      const result = await checkSubject(subject, entries, now);
      possibleMatches += result.matches;
      if (result.record) found.push({ ...subject, count: result.record.matches.length });
    }
    const summary = {
      status: 'ok',
      finishedAt: new Date(),
      listUrl: list.url,
      listSha256: list.sha256,
      listEntries: entries.length,
      peopleChecked: subjects.length,
      possibleMatches,
      newRecords: found.length
    };
    await ScreeningRun.updateOne({ _id: run._id }, { $set: summary });
    if (found.length) {
      try {
        await alertAdmins(found);
      } catch (error) {
        logger.warn('csl_screening.alert_failed', { message: error.message });
      }
    }
    logger.info('csl_screening.finished', { peopleChecked: subjects.length, possibleMatches, newRecords: found.length });
    return { run: { ...run.toObject(), ...summary } };
  } catch (error) {
    const message = String(error.message || error).slice(0, 500);
    await ScreeningRun.updateOne({ _id: run._id }, { $set: { status: 'failed', finishedAt: new Date(), error: message } });
    logger.error('csl_screening.failed', { message });
    return { failed: true, error: message, run: { ...run.toObject(), status: 'failed', error: message } };
  }
};

// Milliseconds until the next hour:00 UTC.
const msUntilHour = (hour, now = new Date()) => {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next - now;
};

// Runs every day at 03:00 UTC (05:00 in Cairo), and once shortly after a
// start if the last successful run is more than a day old. Set
// CSL_SCREENING_ENABLED=false to turn it off. Timers do not keep the
// process alive during shutdown.
const startCslScreeningJob = () => {
  if (process.env.CSL_SCREENING_ENABLED === 'false') return null;
  const run = () => runAutomaticScreening().catch(error => logger.error('csl_screening.failed', { message: error.message }));
  const catchUp = setTimeout(async () => {
    try {
      const last = await ScreeningRun.findOne({ status: 'ok' }).sort({ startedAt: -1 }).lean();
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
  checkSubject,
  downloadList,
  msUntilHour,
  previousFindings,
  runAutomaticScreening,
  startCslScreeningJob,
  subjectsToCheck
};
