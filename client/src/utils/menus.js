// A restaurant's menu as collected by the menu scraper (server/scripts/scrapeMenus.js), or null:
// { source: 'scraped' | 'link' | 'none', websiteUrl, menuUrl, allergyStatement, scrapedAt, items }.
export async function fetchMenu(placeId) {
  const response = await fetch(`/api/restaurants/${encodeURIComponent(placeId)}/menu`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Loading the menu failed (${response.status})`);
  const { menu } = await response.json();
  return menu;
}

// Scraped menus are copies that go out of date; older than this, link to the live menu instead.
export const MENU_MAX_AGE_DAYS = 90;
export const isMenuFresh = (menu) =>
  Boolean(menu?.scrapedAt) && Date.now() - new Date(menu.scrapedAt).getTime() < MENU_MAX_AGE_DAYS * 864e5;

// Words that suggest a dish contains an allergen. These only ever produce "mentions" warnings:
// menus leave out sauces, oils and cross-contact, so a dish without a match is NOT known to be safe.
const KEYWORDS = {
  nuts: ['nuts?', 'peanuts?', 'almonds?', 'cashews?', 'walnuts?', 'pecans?', 'pistachios?', 'hazelnuts?', 'macadamia', 'pine nuts?', 'praline', 'pesto', 'satay', 'nutella'],
  shellfish: ['shellfish', 'shrimp', 'crab', 'lobster', 'prawns?', 'scallops?', 'clams?', 'mussels?', 'oysters?', 'crawfish', 'crayfish', 'calamari'],
  lactose: ['cheese', 'cheddar', 'mozzarella', 'parmesan', 'feta', 'ricotta', 'queso', 'cream', 'crema', 'butter', 'milk', 'dairy', 'yogurt', 'alfredo', 'ranch', 'custard', 'gelato', 'ice cream', 'whipped'],
  gluten: ['gluten', 'wheat', 'flour', 'bread', 'breaded', 'buns?', 'rolls?', 'toast', 'pasta', 'noodles?', 'tortillas?', 'pita', 'croutons?', 'panko', 'crust', 'biscuits?', 'croissants?', 'ravioli', 'dumplings?', 'beer[- ]battered', 'battered', 'pancakes?', 'waffles?', 'pizza', 'donuts?', 'doughnuts?', 'cakes?', 'cookies?', 'brownies?', 'muffins?'],
  sesame: ['sesame', 'tahini', 'hummus', 'everything bagel'],
  vegan: ['beef', 'steak', 'chicken', 'pork', 'bacon', 'ham', 'sausage', 'turkey', 'lamb', 'fish', 'salmon', 'tuna', 'shrimp', 'crab', 'eggs?', 'cheese', 'cream', 'butter', 'milk', 'honey', 'mayo'],
};

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = new Map();
function patternFor(id, label) {
  if (!patterns.has(id)) {
    const words = KEYWORDS[id] ?? [escape(label.toLowerCase())];
    patterns.set(id, new RegExp(`\\b(?:${words.join('|')})\\b`, 'i'));
  }
  return patterns.get(id);
}

// The user's allergies a dish's name or description mentions.
export const mentionedAllergies = (item, allergies, labelFor) =>
  allergies.filter((id) => patternFor(id, labelFor(id)).test(`${item.name} ${item.description ?? ''}`));
