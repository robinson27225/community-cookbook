// Invented recipes and people for tests and sample books. Nothing here describes a real person.

// Kept here rather than imported: the sample page loads this file from a different folder than the app.
const TERMS_VERSION = '2026-11-30.2';
const DISHES = [
  ['Brown Soda Bread', ['4 cups wholemeal flour', '1 cup white flour', '1 teaspoon salt', '1 teaspoon baking soda', 'about 2 cups buttermilk'], ['Mix the dry ingredients. Stir in enough buttermilk to make a soft dough.', 'Shape into a round, cut a cross on top, and bake at 425°F for 40 minutes, until it sounds hollow when tapped.']],
  ['Irish Stew', ['2 pounds neck of lamb, in pieces', '6 potatoes, sliced', '3 onions, sliced', 'water to cover', 'salt and pepper'], ['Layer the meat, onions, and potatoes in a heavy pot, seasoning each layer. Add water to cover.', 'Simmer very gently for two hours without stirring.']],
  ['Fish Chowder', ['2 pounds haddock', '4 slices salt pork, diced', '2 onions, sliced', '4 potatoes, diced', '1 quart milk', 'salt, pepper, and crackers'], ['Fry the pork until crisp. Cook the onions in the fat.', 'Add the potatoes and water to cover, and simmer until tender.', 'Lay the fish on top and cook ten minutes, then pour in the milk and heat without boiling.']],
  ['Apple Pie', ['pastry for a double crust', '6 tart apples', '3/4 cup sugar', '1 tablespoon flour', '1 teaspoon cinnamon', '2 tablespoons butter'], ['Slice the apples and toss with the sugar, flour, and cinnamon.', 'Fill the crust, dot with butter, and cover.', 'Bake at 425°F for 15 minutes, then at 350°F for 40 minutes.']],
  ['Oatmeal Cookies', ['1 cup butter', '1 cup brown sugar', '2 eggs', '1 teaspoon vanilla', '1 1/2 cups flour', '1 teaspoon baking soda', '3 cups rolled oats', 'a handful of raisins'], ['Cream the butter and sugar. Add the eggs and vanilla.', 'Mix in the dry ingredients.', 'Drop by spoonfuls and bake at 350°F for 12 minutes.']],
  ['Baked Beans', ['1 pound navy beans, soaked overnight', '1/4 pound salt pork', '1 onion', '1/3 cup molasses', '2 tablespoons brown sugar', '1 teaspoon dry mustard'], ['Parboil the beans.', 'Put the onion and pork in the pot, add the beans, and pour over the molasses, sugar, and mustard in hot water.', 'Bake covered at 300°F for six hours, adding water as needed.']],
  ['Sunday Gravy', ['2 tablespoons drippings', '2 tablespoons flour', '2 cups stock', 'salt and pepper'], ['Stir the flour into the drippings over low heat.', 'Add the stock slowly and whisk until thick.']],
];
const NAMES = ['Nora', 'Hannah', 'Greta', 'Cornelius', 'Ada', 'Mathilde', 'Josef', 'Lucia', 'Ephraim', 'Brigid'];
const SURNAMES = ['Madeup', 'Invented', 'Sample', 'Placeholder', 'Example', 'Fictive', 'Notreal', 'Pretend', 'Imagined'];
const COUNTRIES = ['ie', 'us', 'us', 'de', 'us', 'dk']; // the flag for each of the places below, in order
const PLACES = ['County Clare, Ireland', 'Boston, Suffolk, Massachusetts, United States', 'Exampletown, Ohio, United States', 'Bremen, Germany', 'Sampleville, New Mexico, United States', 'Aarhus, Denmark'];
const PHOTO_SPOTS = ['top-right', 'top-left', 'bottom-right', 'bottom-left', 'top', 'bottom', 'top-right'];
const STORY = 'This was made every Saturday in a covered pot, and the first serving was always for whoever had walked the farthest. Nobody wrote it down for years, so the amounts here are the ones the family agrees on after much friendly argument at the table.';

/** An invented recipe with far more words than two pages hold. */
export function fictionalLong() {
  const row = fictional(1)[0];
  const step = 'Stir the pot slowly with a wooden spoon and keep the heat low. Taste it, and add a little salt if it needs some. ';
  Object.assign(row.submission.contributor, { wtId: 'Demo-Cook-900', loggedInAs: 'Demo-Cook-900' });
  Object.assign(row.submission.recipe, {
    title: 'The Very Long Stew',
    story: Array(14).fill(STORY).join('\n'),
    ingredients: ['For the stew:', ...Array.from({ length: 24 }, (_, i) => `${i + 1} cups of invented ingredient number ${i + 1}, chopped`)],
    directions: ['For the stew:', ...Array.from({ length: 12 }, () => step.repeat(2).trim()), step.repeat(24).trim(), 'Serve hot.'],
    source: 'A very long card.',
  });
  return { ...row, id: 'sample-long' };
}

export function fictional(count, { photo = '', tall = '' } = {}) {
  return Array.from({ length: count }, (_, i) => {
    const [dish, ingredients, directions] = DISHES[i % DISHES.length];
    const first = NAMES[i % NAMES.length];
    const surname = SURNAMES[i % SURNAMES.length];
    const unnamed = i % 9 === 4; // a private profile: only the relationship is printed
    const title = i < DISHES.length ? dish : `${first} ${surname}’s ${dish} No. ${i + 1}`;
    return {
      id: `sample${i}`,
      status: 'approved',
      version: 1,
      notes: '',
      created: `2026-12-${String(7 + (i % 20)).padStart(2, '0')}T12:00:00Z`,
      submission: {
        edition: 2027,
        contributor: { wtId: `Demo-Cook-${i + 1}`, name: `${NAMES[(i + 3) % NAMES.length]} ${SURNAMES[(i + 5) % SURNAMES.length]}`, credit: 'full', loggedInAs: `Demo-Cook-${i + 1}` },
        ancestor: unnamed
          ? { profileType: 'limited', relationship: 'grandmother', permission: false, wtId: '', name: '', surname: '', born: '', birthPlace: '', died: '', deathPlace: '', country: 'ie' }
          : { profileType: 'public', relationship: 'great-grandmother', permission: false, wtId: `${surname}-${i + 100}`, name: `${first} ${surname}`, surname, born: `14 November ${1860 + (i % 60)}`, birthPlace: PLACES[i % PLACES.length], died: String(1930 + (i % 60)), deathPlace: PLACES[(i + 1) % PLACES.length], country: COUNTRIES[i % COUNTRIES.length] },
        recipe: { title, category: '', story: Array(1 + (i % 3)).fill(STORY).join('\n'), yield: i % 2 ? 'serves 6' : '', ingredients, directions, source: i % 4 ? '' : 'Handwritten card kept by the family.' },
        // Photos take every place in turn, wide and tall, mostly sized automatically.
        photos: photo && i % 3 !== 2 ? [{ slot: i % 3 ? 'dish' : 'story', caption: 'A sample picture', credit: 'Sample', place: PHOTO_SPOTS[i % PHOTO_SPOTS.length], size: i % 5 === 3 ? 40 : 0,
          ...(tall && i % 4 >= 2 ? { width: 1350, height: 1800, data: tall } : { width: 1800, height: 1350, data: photo }), dpi: 300, fileId: `f${i}` }] : [],
        consents: { ownWords: true, photoRights: true, noLiving: true, publish: true, terms: true },
        termsVersion: TERMS_VERSION,
        agreedAt: '2026-12-07T12:00:00.000Z',
      },
    };
  });
}
