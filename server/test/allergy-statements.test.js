// Combining allergy statements from the menu pipeline and the site crawler (shared/allergy-statements.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');

let combineAllergyStatements;
let isFoodSafetyAdvisory;
test.before(async () => ({ combineAllergyStatements, isFoodSafetyAdvisory } = await import('../../shared/allergy-statements.mjs')));

test('raw-food warnings are not allergy statements', () => {
  assert.equal(isFoodSafetyAdvisory('* Health advisory: Undercooked eggs and meat may be hazardous to your health.'), true);
  assert.equal(isFoodSafetyAdvisory('Consuming raw or undercooked meats may increase your risk. Please tell your server about any food allergies.'), false);
  assert.equal(isFoodSafetyAdvisory('Our fryer is shared with shellfish.'), false);
});

test('combines both sources, without duplicates or advisories', () => {
  const menu = {
    allergyStatement: 'Please inform your server of any food allergies.',
    menuUrl: 'https://example.com/menu',
    analysis: { allergySummary: 'The menu asks guests to tell staff about allergies.' },
  };
  const websiteInfo = {
    statements: [
      { statementId: 1, statement: 'Please inform your server of any food allergies', category: 'staff_procedure', allergen: 'general', sourceUrl: 'https://example.com/faq', reviewStatus: 'approved' },
      { statementId: 2, statement: 'All fried items share a fryer with shrimp.', category: 'shared_equipment', allergen: 'shellfish', sourceUrl: 'https://example.com/allergens', reviewStatus: 'pending' },
      { statementId: 3, statement: 'Consuming raw or undercooked meats may be hazardous to your health.', category: 'allergen_warning', allergen: 'general', reviewStatus: 'pending' },
    ],
  };
  const { summary, statements } = combineAllergyStatements(menu, websiteInfo);
  assert.equal(summary, 'The menu asks guests to tell staff about allergies.');
  assert.deepEqual(statements.map((s) => s.key), ['website-1', 'website-2'], 'the reviewed copy of the duplicate is kept; the advisory is dropped');
  assert.equal(statements[0].reviewed, true);
  assert.equal(statements[1].reviewed, false);
  assert.equal(statements[1].category, 'shared_equipment');
});

test('works with only one source, or none', () => {
  assert.deepEqual(combineAllergyStatements(null, null), { summary: '', statements: [] });
  const onlyMenu = combineAllergyStatements({ allergyStatement: 'We cannot guarantee any dish is allergen-free.', websiteUrl: 'https://a.example' }, null);
  assert.equal(onlyMenu.statements[0].origin, 'menu');
  assert.equal(onlyMenu.statements[0].sourceUrl, 'https://a.example');
});
