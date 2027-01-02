// Compares the names of approved people with the U.S. Consolidated
// Screening List. It only finds possible matches: an administrator then
// decides whether a listed party is really this person. The comparison is
// deliberately generous (common Arabic transliterations, small spelling
// differences), because a missed match costs far more than a false one.

// Spellings of the same Arabic name, reduced to one form.
const VARIANTS = [
  ['muhammad', 'mohamed', 'mohammed', 'mohammad', 'mohamad', 'muhammed', 'mohamad', 'mohd', 'mehmet', 'mehmed'],
  ['ahmad', 'ahmed'],
  ['abd', 'abdel', 'abdul', 'abdal', 'abdol'],
  ['abdullah', 'abdallah', 'abdulla'],
  ['hasan', 'hassan'],
  ['husayn', 'hussein', 'husein', 'hussain', 'husain', 'hosein', 'hossein', 'hussien'],
  ['yusuf', 'youssef', 'yousef', 'yousif', 'youssif', 'yosef', 'yousuf'],
  ['mahmud', 'mahmoud'],
  ['mustafa', 'mostafa', 'moustafa', 'mustapha'],
  ['ibrahim', 'ebrahim', 'ibraheem'],
  ['umar', 'omar', 'omer'],
  ['usama', 'osama', 'usamah'],
  ['khalid', 'khaled'],
  ['said', 'saeed', 'saied', 'sayed', 'sayyid', 'sayid'],
  ['ali', 'aly'],
  ['abu', 'abou', 'abo'],
  ['salih', 'saleh', 'salah'],
  ['jamal', 'gamal'],
  ['jamil', 'gamil'],
  ['abdulaziz', 'abdelaziz', 'abdalaziz'],
  ['abdulrahman', 'abdelrahman', 'abdalrahman', 'abderrahmane'],
  ['yahya', 'yehia', 'yahia']
];
const CANONICAL = new Map();
for (const group of VARIANTS) for (const spelling of group) CANONICAL.set(spelling, group[0]);

// Words that carry no identity: articles and company forms.
const IGNORED = new Set([
  'al', 'el', 'ul', 'the', 'of', 'and', 'for',
  'llc', 'ltd', 'limited', 'inc', 'co', 'company', 'corp', 'corporation', 'plc', 'sa', 'sarl', 'gmbh', 'jsc', 'ojsc', 'pjsc', 'fze', 'fzco', 'est', 'establishment'
]);

const normalize = value => String(value || '')
  .normalize('NFKD')
  .replace(/\p{M}+/gu, '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

// The words of a name, in their common form, without ignored words.
const tokens = value => normalize(value)
  .split(' ')
  .filter(word => word && !IGNORED.has(word))
  .map(word => CANONICAL.get(word) || word);

// Jaro-Winkler similarity of two words (1 means the same).
const jaroWinkler = (a, b) => {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(Math.floor(Math.max(a.length, b.length) / 2) - 1, 0);
  const aMatched = new Array(a.length).fill(false);
  const bMatched = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i += 1) {
    const from = Math.max(0, i - range);
    const to = Math.min(i + range + 1, b.length);
    for (let j = from; j < to; j += 1) {
      if (!bMatched[j] && a[i] === b[j]) {
        aMatched[i] = true;
        bMatched[j] = true;
        matches += 1;
        break;
      }
    }
  }
  if (!matches) return 0;
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (!aMatched[i]) continue;
    while (!bMatched[k]) k += 1;
    if (a[i] !== b[k]) transpositions += 1;
    k += 1;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  return jaro + prefix * 0.1 * (1 - jaro);
};

const SIMILAR = 0.92;
const wordsMatch = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && jaroWinkler(a, b) >= SIMILAR);

// Whether every word of the shorter name can be paired with a different
// word of the longer one (a bipartite matching, so word order never
// matters). Names of one word must be identical, after the common spelling.
const namesMatch = (first, second) => {
  if (!first.length || !second.length) return false;
  if (first.length === 1 || second.length === 1) {
    return first.length === second.length && first[0] === second[0];
  }
  const [short, long] = first.length <= second.length ? [first, second] : [second, first];
  const pairs = short.map(word => long.map((other, j) => (wordsMatch(word, other) ? j : -1)).filter(j => j >= 0));
  const owner = new Array(long.length).fill(-1);
  const assign = (i, seen) => pairs[i].some(j => {
    if (seen[j]) return false;
    seen[j] = true;
    if (owner[j] === -1 || assign(owner[j], seen)) {
      owner[j] = i;
      return true;
    }
    return false;
  });
  return short.every((_, i) => assign(i, new Array(long.length).fill(false)));
};

const altNamesOf = entry => {
  const value = entry.alt_names ?? entry.altNames ?? entry.aliases;
  if (Array.isArray(value)) return value.map(item => (typeof item === 'string' ? item : item?.name)).filter(Boolean);
  if (typeof value === 'string') return value.split(';').map(item => item.trim()).filter(Boolean);
  return [];
};

const listOf = value => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value) return value.split(';').map(item => item.trim()).filter(Boolean);
  return [];
};

// Reads the downloaded list into entries with their names in comparable
// form. Vessels and aircraft are left out: they are not people or companies.
const parseList = data => {
  const records = Array.isArray(data) ? data : data?.results;
  if (!Array.isArray(records) || !records.length) {
    throw new Error('The screening list has an unexpected format: no entries were found');
  }
  const entries = [];
  records.forEach((record, index) => {
    if (!record || typeof record !== 'object' || !record.name) return;
    if (/^(vessel|aircraft)$/i.test(String(record.type || ''))) return;
    const names = [record.name, ...altNamesOf(record)]
      .map(name => ({ name: String(name), words: tokens(name) }))
      .filter(item => item.words.length);
    if (!names.length) return;
    entries.push({
      entryId: String(record.id || record.entity_number || `${record.source || 'entry'}-${index}`),
      source: String(record.source || ''),
      type: String(record.type || ''),
      listedName: String(record.name),
      programs: listOf(record.programs),
      names
    });
  });
  if (!entries.length) throw new Error('The screening list has an unexpected format: no names were found');
  return entries;
};

// The entries that may be one of these names (each searched name keeps
// the first listed name it matched).
const findMatches = (searchedNames, entries, limit = 1000) => {
  const searched = searchedNames
    .map(name => ({ name, words: tokens(name) }))
    .filter(item => item.words.length);
  const found = [];
  for (const entry of entries) {
    for (const subject of searched) {
      const hit = entry.names.find(listed => namesMatch(subject.words, listed.words));
      if (hit) {
        found.push({
          entryId: entry.entryId,
          source: entry.source,
          type: entry.type,
          listedName: hit.name === entry.listedName ? entry.listedName : `${entry.listedName} (also listed as ${hit.name})`,
          searchedName: subject.name,
          programs: entry.programs.slice(0, 10)
        });
        break;
      }
    }
    if (found.length >= limit) break;
  }
  return found;
};

module.exports = { findMatches, jaroWinkler, namesMatch, normalize, parseList, tokens };
