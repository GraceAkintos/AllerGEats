// The supported allergies, from the allergens table: [{ id: 'nuts', allergenId: 4, label: 'Nuts' }].
// A brief proxy failure during a backend restart should not leave filters unavailable for
// the entire visit. Retry only gateway/connection errors, at most three attempts in total.
export async function fetchAllergens({ signal, fetchImpl = fetch,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    signal?.throwIfAborted();
    let response;
    try {
      response = await fetchImpl('/api/allergens', { credentials: 'same-origin', signal });
    } catch (error) {
      if (signal?.aborted || !(error instanceof TypeError) || attempt === 2) throw error;
      await wait(1000 * 2 ** attempt);
      continue;
    }
    if (response.ok) {
      const { allergens } = await response.json();
      return allergens;
    }
    if (![502, 503, 504].includes(response.status) || attempt === 2) {
      throw new Error(`Loading allergens failed (${response.status})`);
    }
    await wait(1000 * 2 ** attempt);
  }
}
