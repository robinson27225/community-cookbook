// The book's chapters, and a suggestion for which one a recipe belongs in.
// Adapted from Recipe Roots (src/categories.js). The member's or editor's own choice always wins.

export const CATEGORIES = [
  'Breads & Breakfast',
  'Soups & Stews',
  'Main Dishes',
  'Sides, Salads & Dips',
  'Cakes, Pies & Desserts',
  'Cookies & Candy',
  'Preserves, Sauces & Drinks',
  'Other',
];

/** The chapters a checker can choose from, in one line. Their names have commas, so semicolons go between them. */
export const chapterChoices = () => CATEGORIES.filter((c) => c !== 'Other').join('; ');

const has = (text, words) => words.some((w) => new RegExp(`\\b${w}`, 'i').test(text));

// Checked in this order, which makes the edge cases come out right: "coffee cake" is breakfast baking (so it
// comes before "cake"), "Beef Roll" is a main dish (a protein word comes before "roll"), and "Bread Pudding"
// is a dessert (pudding comes before bread).
const PROTEIN = ['chicken', 'beef', 'pork', 'ham\\b', 'lamb', 'turkey', 'fish', 'salmon', 'shrimp', 'trout', 'tuna', 'meat', 'roast', 'meatball', 'sausage', 'steak', 'ribs?\\b', 'liver', 'duck', 'venison', 'rabbit'];
const BY_TITLE = [
  ['Cakes, Pies & Desserts', ['apple.*dumpling', 'peach.*dumpling', 'fruit.*dumpling']],
  ['Breads & Breakfast', ['coffee cake', 'french toast', 'omelet', 'eggs? benedict']],
  ['Preserves, Sauces & Drinks', ['jams?\\b', 'jelly', 'preserve', 'pickle', 'relish', 'chutney', 'marmalade', 'syrup', 'sauce', 'gravy', 'tea\\b(?!\\s*(cake|bread|cookie|biscuit|bun|ring|loaf))', 'punch', 'lemonade', 'cider\\b(?!\\s*(donut|doughnut|cake|bread))', 'cocoa', 'drink', 'cordial', 'wine', 'compote', 'butter\\s*$', '(apple|pumpkin|peach|pear|plum|apricot|fruit) butter\\b(?!\\s*(cake|cookie|bread|pie|bar|muffin|roll))']],
  ['Cookies & Candy', ['cookie', 'brownie', 'fudge', 'candy', 'candies', 'divinity', 'toffee', 'caramel', 'truffle', 'macaroon', 'biscotti', 'snickerdoodle', 'pfeffern', 'brittle', 'bars?\\b', 'drop cakes', 'shortbread']],
  ['Soups & Stews', ['soup', 'stew', 'chowder', 'broth', 'bisque', 'gumbo', 'chili', 'borscht', 'goulash', 'slumgullion']],
  ['Sides, Salads & Dips', ['salad', 'slaw', 'coleslaw', 'dressing', 'dip\\b', 'stuffing', 'succotash', 'corn pudding', 'pickled eggs', 'stamppot']],
  ['Main Dishes', [...PROTEIN, 'jambalaya', 'meatloaf', 'meat loaf', 'casserole', 'pot pie', 'dumpling', 'pasta', 'spaghetti', 'cavatelli', 'lasagna', 'curry', 'taco', 'enchilada', 'tourti', 'rouladen', 'pierogi', 'sandwich', 'melts?\\b', 'tetrazzini', 'paella', 'tofu', 'loaf']],
  ['Cakes, Pies & Desserts', ['pudding', 'cobbler', 'crisp\\b', 'custard', 'tart\\b', 'pie\\b', 'pies\\b', 'cake\\b', 'cheesecake', 'torte', 'dessert', 'ice cream', 'trifle', 'mousse', 'frosting', 'icing', 'parfait', 'flan', 'strudel', 'floating island', 'panna cotta', 'pavlova']],
  ['Breads & Breakfast', ['bread', 'biscuit', 'rolls?\\b', 'muffin', 'pancake', 'waffle', 'scone', 'cornbread', 'buns?\\b', 'doughnut', 'donut', 'granola', 'hash\\b', 'lefse', 'pretzel', 'johnnycake', 'johnny cake', 'crepe', 'oatmeal\\b', 'porridge', 'mush\\b']],
  ['Sides, Salads & Dips', ['beans?\\b', 'corn\\b', 'potato', 'greens', 'noodles?\\b', 'spaetzle', 'spätzle', 'rice\\b', 'vegetable', 'cabbage', 'squash', 'peas\\b']],
];

/** The category to file this recipe under: its own "category" if valid, else a suggestion. */
export function categorize(recipe) {
  if (recipe.category && CATEGORIES.includes(recipe.category)) return recipe.category;
  const title = String(recipe.title ?? '');
  for (const [category, words] of BY_TITLE) if (has(title, words)) return category;
  const ing = (recipe.ingredients ?? []).join(' ');
  const meat = has(ing, ['chicken', 'beef', 'pork', 'ham\\b', 'lamb', 'turkey', 'fish', 'sausage', 'bacon', 'steak']);
  const flour = has(ing, ['flour']);
  if (meat) return 'Main Dishes';
  if (flour && has(ing, ['yeast'])) return 'Breads & Breakfast';
  if (flour && has(ing, ['sugar', 'eggs?\\b', 'butter', 'baking'])) return 'Cakes, Pies & Desserts';
  return 'Other';
}
