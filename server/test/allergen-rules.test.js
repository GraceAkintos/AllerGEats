// The site crawler's keyword rules (crawler/allergenRules.js). No AI or database involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ALLERGEN_RULES, classifyItem, makesFreeClaim, namesAllergen } = require('../crawler/allergenRules');

const status = (allergen, name, description = '', extra = {}) => classifyItem(allergen, { name, description, ...extra }).status;

test('there are rules for every app allergen id', () => {
  assert.deepEqual(Object.keys(ALLERGEN_RULES).sort(), ['gluten', 'lactose', 'nuts', 'shellfish', 'vegan']);
});

test.describe('nuts (peanuts and tree nuts)', () => {
  test('names the allergen', () => {
    assert.equal(status('nuts', 'Pad See Ew', 'topped with crushed peanuts'), 'contains');
    assert.equal(status('nuts', 'Almond Croissant'), 'contains');
    assert.equal(status('nuts', 'Brownie', 'with chopped nuts'), 'contains');
  });
  test('ignores look-alikes', () => {
    assert.equal(status('nuts', 'Stir Fry', 'with water chestnuts'), 'unknown');
    assert.equal(status('nuts', 'Butternut Squash Soup'), 'unknown');
    assert.equal(status('nuts', 'Coconut Curry', 'with nutmeg'), 'unknown');
    assert.equal(status('nuts', 'Doughnut'), 'unknown');
  });
  test('free claims must cover all nuts', () => {
    assert.equal(status('nuts', 'Cookie', 'nut-free'), 'explicit_free_claim');
    assert.equal(status('nuts', 'Cookie', 'peanut-free'), 'possible', '"peanut-free" says nothing about tree nuts');
    assert.equal(status('nuts', 'Cookie', 'tree nut free'), 'possible');
    assert.equal(status('nuts', 'Cookie', 'peanut-free, made with almonds'), 'contains');
    assert.equal(status('nuts', 'Salad', 'ask for no nuts'), 'possible');
  });
  test('infers from the kind of food', () => {
    const result = classifyItem('nuts', { name: 'Chicken Satay' });
    assert.equal(result.status, 'possible');
    assert.equal(result.basis, 'inferred');
  });
  test('smoking wood is only possible', () => {
    assert.equal(status('nuts', 'Pecan-smoked Brisket'), 'possible');
  });
});

test.describe('gluten', () => {
  test('names the allergen', () => {
    assert.equal(status('gluten', 'Malted Shake'), 'contains');
    assert.equal(status('gluten', 'Wrap', 'in a flour tortilla'), 'contains');
    assert.equal(status('gluten', 'Bowl', 'with bulgur wheat'), 'contains');
  });
  test('gluten-free and GF are claims, "gluten-friendly" is not', () => {
    assert.equal(status('gluten', 'Chocolate Torte', 'gluten-free'), 'explicit_free_claim');
    assert.equal(status('gluten', 'Grilled Salmon', '', { labels: 'GF' }), 'explicit_free_claim');
    assert.equal(status('gluten', 'Burger', 'gluten-free bun available'), 'possible');
    assert.equal(status('gluten', 'Salad', 'gluten-friendly'), 'possible');
  });
  test('gluten-free grains are not gluten', () => {
    assert.equal(status('gluten', 'Tacos', 'on corn tortillas'), 'unknown');
    assert.equal(status('gluten', 'Pho', 'rice noodles'), 'unknown');
    assert.equal(status('gluten', 'Soba', 'buckwheat'), 'unknown');
  });
  test('infers bread, pasta and breading', () => {
    assert.equal(status('gluten', 'Spaghetti Bolognese'), 'possible');
    assert.equal(status('gluten', 'Chicken Tenders'), 'possible');
  });
});

test.describe('lactose (dairy)', () => {
  test('names the allergen', () => {
    assert.equal(status('lactose', 'Margherita', 'fresh mozzarella, basil'), 'contains');
    assert.equal(status('lactose', 'Garlic Bread', 'with butter'), 'contains');
  });
  test('plant milks and nut butters are not dairy', () => {
    assert.equal(status('lactose', 'Latte', 'made with oat milk'), 'possible', 'a latte is still flagged as possible, not contains');
    assert.equal(status('lactose', 'Smoothie', 'peanut butter, banana, almond milk'), 'unknown');
    assert.equal(status('lactose', 'Curry', 'coconut cream'), 'unknown');
    assert.equal(status('lactose', 'Salad', 'swiss chard'), 'unknown');
  });
  test('dairy-free claims', () => {
    assert.equal(status('lactose', 'Sorbet', 'dairy-free'), 'explicit_free_claim');
    assert.equal(status('lactose', 'Pasta', 'non-dairy'), 'explicit_free_claim');
  });
});

test.describe('shellfish', () => {
  test('names the allergen', () => {
    assert.equal(status('shellfish', 'Shrimp Tacos'), 'contains');
    assert.equal(status('shellfish', 'Stir Fry', 'with oyster sauce'), 'contains');
  });
  test('ignores look-alikes', () => {
    assert.equal(status('shellfish', 'Risotto', 'oyster mushrooms'), 'unknown');
    assert.equal(status('shellfish', 'Scalloped Potatoes'), 'unknown');
    assert.equal(status('shellfish', 'Salmon'), 'unknown', 'fish is not shellfish');
  });
  test('vague and inferred cases need checking', () => {
    assert.equal(status('shellfish', 'Seafood Platter'), 'possible');
    assert.equal(status('shellfish', 'Fried Calamari'), 'possible');
    assert.equal(status('shellfish', 'Paella'), 'possible');
  });
});

test.describe('vegan (animal products)', () => {
  test('animal products count as "contains"', () => {
    assert.equal(status('vegan', 'Cobb Salad', 'bacon, egg, blue cheese'), 'contains');
    assert.equal(status('vegan', 'Toast', 'with honey'), 'contains');
  });
  test('plant-based versions are not animal products', () => {
    assert.equal(status('vegan', 'Impossible Burger', 'vegan cheese, lettuce'), 'explicit_free_claim');
    assert.equal(status('vegan', 'Grilled Eggplant'), 'unknown');
    assert.equal(status('vegan', 'Melon', 'honeydew'), 'unknown');
  });
  test('"vegetarian" is not vegan', () => {
    assert.equal(status('vegan', 'Veggie Wrap', 'vegetarian'), 'possible');
  });
  test('a vegan label is a claim', () => {
    assert.equal(status('vegan', 'Buddha Bowl', 'vegan'), 'explicit_free_claim');
    assert.equal(status('vegan', 'Tacos', 'vegan option available'), 'possible');
  });
});

test('helpers used to check AI quotes', () => {
  assert.deepEqual(namesAllergen('shellfish', 'Contains: shrimp'), ['shrimp']);
  assert.equal(makesFreeClaim('gluten', 'All our fries are gluten-free'), true);
  assert.equal(makesFreeClaim('nuts', 'peanut-free kitchen'), false);
});
