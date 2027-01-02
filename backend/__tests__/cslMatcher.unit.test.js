const { findMatches, namesMatch, parseList, tokens } = require('../utils/cslMatcher');

const match = (a, b) => namesMatch(tokens(a), tokens(b));

describe('namesMatch', () => {
  it.each([
    ['Mohamed Ali', 'MUHAMMAD ALI'],
    ['Mohamed Ali Seleim', 'Muhammad Ali'],
    ['Amina Diallo', 'DIALLO, Amina'],
    ['Kamal Abo-Elyousr', 'Kamal Abu Elyousr'],
    ['Youssef Ibrahim', 'Yusuf Ebrahim'],
    ['Acme Agro LLC', 'ACME AGRO COMPANY LIMITED'],
    ['Jean Dupont', 'Jean Dupond'],
    ['José Núñez', 'Jose Nunez'],
    ['Salman Salmah', 'Salman Salmin'],
    ['Salman Salmah', 'Salmin Salman'],
    ['Mohamed', 'Muhammad']
  ])('finds "%s" close to "%s"', (a, b) => {
    expect(match(a, b)).toBe(true);
  });

  it.each([
    ['Mohamed Ali', 'Muhammad Hassan'],
    ['Sara Hassan', 'Sara'],
    ['Madonna', 'Madonna Louise'],
    ['Acme Agro', 'Acme Steel'],
    ['Salman', 'Salmin']
  ])('does not find "%s" close to "%s"', (a, b) => {
    expect(match(a, b)).toBe(false);
  });
});

describe('parseList', () => {
  const file = {
    results: [
      { id: 'a1', source: 'Specially Designated Nationals (SDN) - Treasury Department', type: 'Individual', name: 'HASSAN, Sara', alt_names: ['Sarah Hasan'], programs: ['SDGT'] },
      { id: 'v1', source: 'SDN', type: 'Vessel', name: 'SEA STAR' },
      { id: 'e1', source: 'Entity List (EL) - Bureau of Industry and Security', type: 'Entity', name: 'Acme Agro Company Limited', alt_names: [], programs: [] },
      { id: 'n1', source: 'SDN', type: '', name: '' }
    ],
    total: 4
  };

  it('reads people and companies and leaves out vessels, aircraft and empty names', () => {
    const entries = parseList(file);
    expect(entries.map(entry => entry.entryId)).toEqual(['a1', 'e1']);
    expect(entries[0].names.map(item => item.name)).toEqual(['HASSAN, Sara', 'Sarah Hasan']);
    expect(entries[0].programs).toEqual(['SDGT']);
  });

  it('refuses a file that does not look like the list', () => {
    expect(() => parseList({ message: 'Service unavailable' })).toThrow('unexpected format');
    expect(() => parseList({ results: [{ type: 'Vessel', name: 'X' }] })).toThrow('no names were found');
  });

  it('finds the entries that may be one of the names, with the listed name', () => {
    const found = findMatches(['Sara Hassan', 'Acme Agro LLC'], parseList(file));
    expect(found).toEqual([
      { entryId: 'a1', source: 'Specially Designated Nationals (SDN) - Treasury Department', type: 'Individual', listedName: 'HASSAN, Sara', searchedName: 'Sara Hassan', programs: ['SDGT'] },
      { entryId: 'e1', source: 'Entity List (EL) - Bureau of Industry and Security', type: 'Entity', listedName: 'Acme Agro Company Limited', searchedName: 'Acme Agro LLC', programs: [] }
    ]);
  });

  it('says which other listed name matched', () => {
    const found = findMatches(['Sarah Hasan'], parseList({ results: [{ id: 'a1', type: 'Individual', name: 'FAROUK, Omar', alt_names: ['Sarah Hasan'] }] }));
    expect(found[0].listedName).toBe('FAROUK, Omar (also listed as Sarah Hasan)');
  });
});
