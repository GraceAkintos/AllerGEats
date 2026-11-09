// The allergens table is the one list of supported allergies. Each allergen gets a string `id`
// made from its name ("Nuts" -> "nuts"); that id is what users' saved preferences store, so it
// stays stable even if allergen_id values differ between databases.
const toId = name => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function listAllergens(db) {
  const [rows] = await db.query('SELECT allergen_id, name FROM allergens ORDER BY name');
  return rows.map(row => ({ id: toId(row.name), allergenId: row.allergen_id, label: row.name }));
}

module.exports = { listAllergens, toId };
