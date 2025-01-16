import { useCallback, useEffect, useLayoutEffect, useRef, useState, type SetStateAction } from 'react';
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { useAuth } from './useAuth';

// Guest keys remain unchanged. Local-only collections use separate account keys;
// server-backed collections never persist authenticated rows to browser storage.
export function useAccountCollection<T>(key: keyof typeof STORAGE_KEYS, localOnly = false, autoPersist = true) {
  const { user, loading } = useAuth();
  const owner = loading ? 'loading' : user ? `account:${user.id}` : 'guest';
  const accountId = user?.id;
  const initialize = () => ({
    owner, token: {},
    items: owner === 'loading' || (user && !localOnly) ? [] as T[] : loadFromStorage<T>(key, user ? accountId : undefined),
  });
  const [stored, setStored] = useState(initialize);
  let snapshot = stored;
  // Conditional render reset prevents even the first render exposing old rows.
  if (stored.owner !== owner) {
    snapshot = initialize();
    setStored(snapshot);
  }
  const { token, items } = snapshot;
  const active = useRef<object | null>(null);
  useLayoutEffect(() => {
    active.current = token;
    return () => { active.current = null; };
  }, [token]);
  const isCurrent = useCallback(() => active.current === token && owner !== 'loading', [token, owner]);
  const setItems = useCallback((action: SetStateAction<T[]>) => {
    setStored(previous => previous.token !== token ? previous : {
      ...previous,
      items: typeof action === 'function' ? action(previous.items) : action,
    });
  }, [token]);
  useEffect(() => {
    if (autoPersist && owner !== 'loading' && (!accountId || localOnly)) {
      saveToStorage(key, items, accountId);
    }
  }, [key, items, owner, accountId, localOnly, autoPersist]);
  return { items, setItems, isCurrent };
}
