import { fetchMenuState } from './menus.js';

const ACTIVE = new Set(['queued', 'collecting', 'analyzing', 'waiting_for_budget']);
export const isMenuPreparing = (job) => ACTIVE.has(job?.status);

// Shared by restaurant filters and details. Background results replace the same snapshot so
// users do not need to reload the app or reopen a restaurant when analysis finishes.
export function createMenuStore(fetchState = fetchMenuState) {
  let snapshot = { menus: new Map(), preparations: new Map() };
  const listeners = new Set();
  const pending = new Map();
  const revisions = new Map();
  const publish = () => listeners.forEach((listener) => listener());
  const update = (id, menu, preparation) => {
    snapshot = { menus: new Map(snapshot.menus).set(id, menu),
      preparations: new Map(snapshot.preparations).set(id, preparation) };
    publish();
  };
  async function refresh(id) {
    if (pending.has(id)) return pending.get(id);
    const revision = revisions.get(id) ?? 0;
    const request = (async () => {
      try {
        const { menu, preparation } = await fetchState(id);
        if ((revisions.get(id) ?? 0) === revision) update(id, menu, preparation);
      } catch (error) {
        console.error(error);
        if ((revisions.get(id) ?? 0) === revision) update(id, snapshot.menus.get(id) ?? null, { status: 'load_error' });
      } finally { pending.delete(id); }
    })();
    pending.set(id, request);
    return request;
  }
  async function refreshNeeded(ids) {
    const queue = ids.filter((id) => !snapshot.menus.has(id) || (isMenuPreparing(snapshot.preparations.get(id)) &&
        (!snapshot.preparations.get(id)?.retryAt || new Date(snapshot.preparations.get(id).retryAt).getTime() <= Date.now()))
      || snapshot.preparations.get(id)?.status === 'load_error');
    const worker = async () => {
      while (queue.length) await refresh(queue.shift());
    };
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  }
  function track(preparations) {
    snapshot = { menus: new Map(snapshot.menus), preparations: new Map(snapshot.preparations) };
    for (const [id, job] of Object.entries(preparations)) {
      revisions.set(id, (revisions.get(id) ?? 0) + 1);
      snapshot.preparations.set(id, job);
      // Even a fast completed job may have finished since the previous null menu was fetched.
      snapshot.menus.delete(id);
    }
    publish();
  }
  return { getSnapshot: () => snapshot,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    refreshNeeded, track };
}

export const menuStore = createMenuStore();
