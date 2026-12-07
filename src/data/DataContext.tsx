// Provides the data of the whole app: fetches the spreadsheet after sign-in, parses it into media
// and merges in the user-defined groups (persisted in local storage).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/useAuth';
import { fetchAllYearSheets, SheetsAuthError } from '../sheets/sheetsApi';
import { parseLegacySheet, parseYearSheet } from '../sheets/parseSheet';
import { applyMediaGroups, buildMedia } from '../sheets/aggregate';
import type { Category, MediaGroup, Medium } from '../sheets/types';
import { createGroupId, loadMediaGroups, saveMediaGroups } from './mediaGroups';
import { DataContext } from './useData';

/** Fetches the spreadsheet, parses it into media once the user is signed in, and caches the result. */
export function DataProvider({ children }: { children: ReactNode }) {
  const { accessToken } = useAuth();
  const [rawMedia, setRawMedia] = useState<Medium[]>([]);
  const [groups, setGroups] = useState<MediaGroup[]>(() => loadMediaGroups());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadCounter, setReloadCounter] = useState(0);

  // Fetches and parses every year sheet; re-run on mount, on token change and when reload() is called.
  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const sheets = await fetchAllYearSheets(accessToken);
      const extractions = sheets.flatMap((sheet) =>
        sheet.title === 'Legacy' ? parseLegacySheet(sheet.values) : parseYearSheet(sheet.title, sheet.values),
      );
      setRawMedia(buildMedia(extractions));
    } catch (err) {
      setError(
        err instanceof SheetsAuthError
          ? err.message
          : 'Die Daten konnten nicht geladen werden. Bitte später erneut versuchen.',
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    // Triggers the initial load and every reload() call
    load();
  }, [load, reloadCounter]);

  // Applies a change to the groups and persists the updated list to local storage.
  const updateGroups = useCallback((update: (current: MediaGroup[]) => MediaGroup[]) => {
    setGroups((current) => {
      const next = update(current);
      saveMediaGroups(next);
      return next;
    });
  }, []);

  // Adds a new user-defined group with the given members and label.
  const createGroup = useCallback(
    (category: Category, memberNames: string[], label: string) =>
      updateGroups((current) => [...current, { id: createGroupId(), category, label, memberNames }]),
    [updateGroups],
  );

  // Adds media to an existing group by id.
  const addToGroup = useCallback(
    (id: string, memberNames: string[]) =>
      updateGroups((current) =>
        current.map((group) =>
          // The Set removes names that are already members
          group.id === id ? { ...group, memberNames: [...new Set([...group.memberNames, ...memberNames])] } : group,
        ),
      ),
    [updateGroups],
  );

  // Removes a group by id; its members show up as individual media again.
  const deleteGroup = useCallback(
    (id: string) => updateGroups((current) => current.filter((group) => group.id !== id)),
    [updateGroups],
  );

  // Recomputed whenever the sheet data or the groups change
  const media = useMemo(() => applyMediaGroups(rawMedia, groups), [rawMedia, groups]);

  // Wrapped so the reload identity is stable and the memoized provider value below only changes when needed.
  const reload = useCallback(() => setReloadCounter((n) => n + 1), []);

  // Keeps the context value reference stable across renders so consumers don't re-render needlessly.
  const value = useMemo(
    () => ({ media, groups, loading, error, reload, createGroup, addToGroup, deleteGroup }),
    [media, groups, loading, error, reload, createGroup, addToGroup, deleteGroup],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
