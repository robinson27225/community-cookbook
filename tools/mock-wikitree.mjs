// A stand-in for the WikiTree API with invented people, so logged-out, trusted, and not-trusted views can be tried.
// Demo-Member-1 is on the Trusted List of the living and private profiles. Demo-Visitor-2 is not.

const person = (Id, Name, FirstName, LastNameAtBirth, extra = {}) => ({
  Id, Name, FirstName, LastNameAtBirth, LastNameCurrent: LastNameAtBirth, Gender: 'Female', IsLiving: 0, Privacy: 60, DataStatus: {}, ...extra,
});

export const PEOPLE = [
  person(1, 'Demo-Member-1', 'Robin', 'Sample', { IsLiving: 1, Privacy: 50, IsMember: 1, Mother: 2, BirthDateDecade: '1980s' }),
  person(2, 'Demo-Living-2', 'Marian', 'Example', { IsLiving: 1, Privacy: 20, Mother: 3, BirthDate: '1952-03-04', BirthDateDecade: '1950s', BirthLocation: 'Exampletown, Ohio, United States' }),
  person(3, 'Demo-Private-3', 'Hilda', 'Placeholder', { Privacy: 30, Mother: 4, BirthDate: '1921-06-09', BirthDateDecade: '1920s', BirthLocation: 'Sampleville, Ohio, United States', DeathDate: '1998-01-15', DeathDateDecade: '1990s', DeathLocation: 'Exampletown, Ohio, United States' }),
  person(4, 'Demo-Public-4', 'Nora', 'Madeup', { BirthDate: '1884-00-00', BirthDateDecade: '1880s', BirthLocation: 'County Clare, Ireland', DeathDate: '1961-11-02', DeathDateDecade: '1960s', DeathLocation: 'Boston, Suffolk, Massachusetts, United States', LastNameCurrent: 'Invented', Mother: 14 }),
  person(5, 'Demo-Visitor-2', 'Sam', 'Tester', { IsMember: 1, Privacy: 50, IsLiving: 1, BirthDateDecade: '1970s' }),
];
// Further back, generations 4 to 7 of Demo-Member-1, for trying "Look further back".
for (let g = 4; g <= 7; g++) {
  PEOPLE.push(person(10 + g, `Demo-Old-${g}`, 'Orla', 'Longago', { BirthDate: `${1980 - g * 32}-00-00`, BirthLocation: 'County Clare, Ireland', DeathDate: `${2040 - g * 32}-00-00`, Mother: g < 7 ? 11 + g : 0 }));
}
const TRUSTED = { 'Demo-Member-1': ['Demo-Member-1', 'Demo-Living-2', 'Demo-Private-3'], 'Demo-Visitor-2': ['Demo-Visitor-2'] };

/** What `viewer` ("" for logged out) is allowed to see of a profile. */
export function view(p, viewer) {
  if (p.Privacy >= 50 && !p.IsLiving) return p;
  if (TRUSTED[viewer]?.includes(p.Name)) return p;
  if (p.IsLiving) {
    const stub = { Id: p.Id, Name: p.Name, IsLiving: 1, Privacy: p.Privacy };
    return p.Privacy >= 50 ? { ...stub, FirstName: p.FirstName, LastNameAtBirth: p.LastNameAtBirth, BirthDateDecade: p.BirthDateDecade } : stub;
  }
  return { Id: p.Id, Name: p.Name, FirstName: p.FirstName, LastNameAtBirth: p.LastNameAtBirth, IsLiving: 0, DeathDateDecade: p.DeathDateDecade, Privacy: p.Privacy };
}

export function answer(params, viewer) {
  if (params.action === 'getProfile') {
    const p = PEOPLE.find((x) => x.Name === params.key);
    return [p ? { page_name: params.key, profile: view(p, viewer), status: 0 } : { page_name: params.key, status: 'Invalid page title' }];
  }
  if (params.action === 'getPhotos') {
    const photo = (name, Title, Type = 'photo') => ({ ImageName: name, Title, Type, Width: '1000', Height: '1000', URL: `/photo/jpg/${name}`, URL_300: `/photo.php/thumb/a/ab/${name}/300px-${name}` });
    const allowed = PEOPLE.find((x) => x.Name === params.key);
    const visible = allowed && view(allowed, viewer).FirstName;
    return [{ status: 0, photos: visible ? [photo('Demo-record.png', 'Sample record', 'source'), photo('Demo-family.png', 'Sample family photo')] : [] }];
  }
  if (params.action === 'getPeople') {
    const found = new Map();
    const walk = (name, generation) => {
      const p = PEOPLE.find((x) => x.Name === name || x.Id === name);
      if (!p || found.has(p.Id) || generation > Number(params.ancestors || 0)) return;
      const seen = view(p, viewer);
      found.set(p.Id, { generation, person: seen.FirstName ? { Id: p.Id, Name: p.Name, Gender: p.Gender, Father: p.Father, Mother: p.Mother } : { Id: p.Id, Name: p.Name } });
      // WikiTree still walks through people the viewer can't see.
      for (const parent of [p.Father, p.Mother]) if (parent) walk(parent, generation + 1);
    };
    walk(params.keys, 0);
    const start = Number(params.start || 0);
    const list = [...found.values()].filter((f) => f.generation >= Number(params.minGeneration || 0)).slice(start, start + Number(params.limit || 1000));
    return [{ status: '', people: Object.fromEntries(list.map((f) => [f.person.Id, f.person])) }];
  }
  return [{ status: 'Unknown action' }];
}
