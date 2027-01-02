// Writes src/locales/text-index.json: the text keys of each part of the
// site ({ home: ['heroTitle', ...] }), so Site texts in the dashboard can
// list the texts page by page. Run after adding texts: node scripts/build-text-index.mjs
// (a test fails while the file is out of date).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../src');

// Where a file's texts are shown. The first matching rule wins.
const FILE_GROUPS = [
  [/^components\/(Header|Footer|Layout|LanguageSwitcher|AnnouncementBanner)\.js$/, 'layout'],
  [/^pages\/Home\.js$/, 'home'],
  [/^pages\/(About)\.js$/, 'about'],
  [/^pages\/Contact\.js$/, 'contact'],
  [/^(pages\/Services\.js|utils\/servicePrice\.js)$/, 'services'],
  [/^pages\/LearningPlatform\.js$/, 'learning'],
  [/^pages\/ConsultationRequest\.js$/, 'consultation'],
  [/^pages\/PublicInquiry\.js$/, 'inquiry'],
  [/^pages\/JoinNetwork\.js$/, 'join'],
  [/^pages\/VerifyCertificate\.js$/, 'verifyCertificate'],
  [/^pages\/VerifyTrainer\.js$/, 'verifyConsultant'],
  [/^pages\/(Login|Register|ForgotPassword|ResetPassword|VerifyEmail|ResendVerification)\.js$/, 'account'],
  [/^pages\/(Dashboard|Projects|ProjectDetail|Proposals|TrainerDashboard)\.js$/, 'clientArea'],
  [/^pages\/(NotFound|DynamicPage|InteractivePage)\.js$/, 'pages'],
  [/^components\/RouteTitle\.js$/, 'titles'],
  [/^(pages\/Admin|components\/settings\/|components\/(Compliance|Screening|Sanctions|AdminRoute|HtmlCodeEditor|InteractiveCodeEditor|InteractivePreview|OffsiteBackupStatus))/, 'admin']
];
// Keys built from a value (t(`workStatus_${status}`)) are found by prefix.
const PREFIX_GROUPS = [
  [/^seo_/, 'titles'],
  [/^vc_/, 'verifyCertificate'],
  [/^vt_/, 'verifyConsultant'],
  [/^pd_/, 'clientArea'],
  [/^(nf_|dp_|ip_)/, 'pages'],
  [/^(st_|stx_|proposalStatus_|paymentStatus_|paymentGateway_|priority_|contactStatus_|screeningType)/, 'admin'],
  [/^workStatus_/, 'clientArea'],
  [/^(join_)/, 'join'],
  [/^inq_/, 'inquiry'],
  [/^ct_/, 'contact'],
  [/^currency_/, 'services']
];
// When a text is shown in several places, the public one is listed.
// Texts found nowhere are "unused" (left from earlier versions of the site)
// and are not listed in the editor.
const ORDER = ['layout', 'home', 'about', 'contact', 'services', 'learning', 'consultation', 'inquiry', 'join', 'verifyCertificate', 'verifyConsultant', 'account', 'clientArea', 'pages', 'titles', 'admin', 'unused'];

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === '__tests__' || entry.name === 'locales' ? [] : walk(full);
  return /\.(js|jsx|mjs)$/.test(entry.name) ? [full] : [];
});

export const buildTextIndex = () => {
  const keys = Object.keys(JSON.parse(fs.readFileSync(path.join(src, 'locales/en/translation.json'), 'utf8')));
  const known = new Set(keys);
  const found = {};
  for (const file of walk(src)) {
    const relative = path.relative(src, file).split(path.sep).join('/');
    const group = FILE_GROUPS.find(([pattern]) => pattern.test(relative))?.[1];
    if (!group) continue;
    const source = fs.readFileSync(file, 'utf8');
    // t('key'), and keys listed as values (['vc_grade', ...] then t(key)).
    for (const match of source.matchAll(/['"]([A-Za-z][A-Za-z0-9_]*)['"]/g)) {
      if (known.has(match[1])) (found[match[1]] = found[match[1]] || new Set()).add(group);
    }
  }
  const index = {};
  for (const key of keys) {
    const groups = found[key] ? [...found[key]] : [PREFIX_GROUPS.find(([pattern]) => pattern.test(key))?.[1] || 'unused'];
    index[key] = groups.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0];
  }
  return index;
};

// { key: group } <-> { group: [keys] } (the file is the smaller second form).
export const compactIndex = index => {
  const groups = {};
  for (const [key, group] of Object.entries(index)) (groups[group] = groups[group] || []).push(key);
  return Object.fromEntries(ORDER.filter(group => groups[group]).map(group => [group, groups[group]]));
};
export const expandIndex = groups => Object.fromEntries(Object.entries(groups).flatMap(([group, keys]) => keys.map(key => [key, group])));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = buildTextIndex();
  const file = path.join(src, 'locales/text-index.json');
  // --check: fail when the file is out of date (used by the tests).
  if (process.argv.includes('--check')) {
    const saved = expandIndex(JSON.parse(fs.readFileSync(file, 'utf8')));
    const stale = Object.keys({ ...saved, ...index }).filter(key => saved[key] !== index[key]);
    if (stale.length) {
      console.error(`text-index.json is out of date for ${stale.length} texts (${stale.slice(0, 5).join(', ')}): run node scripts/build-text-index.mjs`);
      process.exit(1);
    }
    process.exit(0);
  }
  fs.writeFileSync(file, `${JSON.stringify(compactIndex(index), null, 1)}\n`);
  const counts = Object.values(index).reduce((all, group) => ({ ...all, [group]: (all[group] || 0) + 1 }), {});
  console.log(`text-index: ${Object.keys(index).length} texts`, counts);
}
