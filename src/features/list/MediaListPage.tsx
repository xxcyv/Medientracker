// List page: shows all tracked media with their headline statistic, with category filter, search,
// sorting and the option to merge several media into user-defined groups.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../data/useData';
import { useCategoryFilter } from '../../state/useCategoryFilter';
import { ALL_CATEGORIES, CATEGORY_LABELS } from '../../utils/format';
import { asyncStateView } from '../../components/AsyncState';
import { computeStats } from '../../sheets/aggregate';
import type { Medium } from '../../sheets/types';
import { MediaListItem } from './MediaListItem';

/** Overview of all tracked media, grouped by category, with each medium's headline statistic. */
export function MediaListPage() {
  const { media, loading, error, groups, createGroup, addToGroup, deleteGroup } = useData();
  const { listCategory: activeCategory, setListCategory: setActiveCategory } = useCategoryFilter();
  const [groupingMode, setGroupingMode] = useState(false);
  // Names of the media ticked for grouping
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const [groupLabel, setGroupLabel] = useState('');
  // Empty while no group is chosen in the "add to group" dropdown
  const [targetGroupId, setTargetGroupId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortMode, setSortMode] = useState<'alphabetical' | 'consumption'>('alphabetical');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Focuses the search field as soon as it appears, so typing works right after clicking the icon.
  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  // Existing groups for the active category, offered as "add to group" targets while grouping.
  const existingGroups = useMemo(
    () => groups.filter((group) => group.category === activeCategory),
    [groups, activeCategory],
  );

  // Enters/exits grouping mode and resets any in-progress selection.
  const toggleGroupingMode = useCallback(() => {
    setGroupingMode((value) => !value);
    setSelectedNames(new Set());
    setGroupLabel('');
    setTargetGroupId('');
  }, []);

  // Keeps the dropdown selection valid whenever the list of existing groups changes; an empty selection
  // (the "Bitte Gruppe auswählen" placeholder) stays empty until the user picks a group.
  useEffect(() => {
    setTargetGroupId((current) => (existingGroups.some((group) => group.id === current) ? current : ''));
  }, [existingGroups]);

  // Exits grouping mode when the category filter is cleared, since grouping requires a category.
  useEffect(() => {
    if (activeCategory === 'all' && groupingMode) toggleGroupingMode();
  }, [activeCategory, groupingMode, toggleGroupingMode]);

  // Filters media by the active category and search term (case-insensitive substring match), then sorts them.
  // Consumption sorting only applies within a single category, since values of different categories aren't comparable.
  const groupedMedia = useMemo(() => {
    const byCategory = activeCategory === 'all' ? media : media.filter((medium) => medium.category === activeCategory);
    const term = searchTerm.trim().toLowerCase();
    const filtered = term ? byCategory.filter((medium) => medium.name.toLowerCase().includes(term)) : byCategory;
    if (activeCategory === 'all' || sortMode === 'alphabetical') {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    }
    return filtered
      .map((medium) => ({ medium, consumption: computeStats(medium).mainValue }))
      .sort((a, b) => b.consumption - a.consumption || a.medium.name.localeCompare(b.medium.name))
      .map(({ medium }) => medium);
  }, [media, activeCategory, searchTerm, sortMode]);

  // Adds or removes a medium name from the current selection set.
  function toggleSelected(name: string) {
    setSelectedNames((current) => {
      // Copy, since React state must not be mutated
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  // Creates a group from the selected media once the minimum requirements are met.
  function handleCreateGroup() {
    if (activeCategory === 'all' || selectedNames.size < 2 || !groupLabel.trim()) return;
    createGroup(activeCategory, [...selectedNames], groupLabel.trim());
    // Ready for the next group
    setSelectedNames(new Set());
    setGroupLabel('');
  }

  // Adds all selected media to the group chosen in the dropdown.
  function handleAddToGroup() {
    if (selectedNames.size === 0 || !targetGroupId) return;
    addToGroup(targetGroupId, [...selectedNames]);
    setSelectedNames(new Set());
  }

  // Finds and deletes the underlying group that produced this synthetic grouped medium.
  function handleUngroup(medium: Medium) {
    // Group media are named after the group's label
    const group = groups.find((candidate) => candidate.category === medium.category && candidate.label === medium.name);
    if (group) deleteGroup(group.id);
  }

  const asyncState = asyncStateView(loading, error);
  if (asyncState) return asyncState;

  return (
    <div className="media-list-page">
      <div className="list-toolbar">
        <div className="list-toolbar-row">
          <div className="category-filter">
            <button type="button" className={activeCategory === 'all' ? 'active' : ''} onClick={() => setActiveCategory('all')}>
              Alle
            </button>
            {ALL_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className={activeCategory === category ? 'active' : ''}
                onClick={() => setActiveCategory(category)}
              >
                {CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>

          <div className="list-toolbar-right">
            {activeCategory !== 'all' && (
              <button
                type="button"
                className="list-search-toggle"
                aria-label={sortMode === 'alphabetical' ? 'Nach Konsum sortieren' : 'Alphabetisch sortieren'}
                title={sortMode === 'alphabetical' ? 'Nach Konsum sortieren' : 'Alphabetisch sortieren'}
                onClick={() => setSortMode((mode) => (mode === 'alphabetical' ? 'consumption' : 'alphabetical'))}
              >
                {/* Shows the sorting that a click switches to. */}
                <svg className="sort-icon" viewBox="0 0 16 16" aria-hidden="true">
                  {sortMode === 'alphabetical' ? (
                    <path d="M2 3h12M2 8h8M2 13h4" />
                  ) : (
                    <>
                      <text x="1" y="7" fontSize="7" fontWeight="700" stroke="none" fill="currentColor">A</text>
                      <text x="1" y="15" fontSize="7" fontWeight="700" stroke="none" fill="currentColor">Z</text>
                      <path d="M12 2v12M9.5 11.5 12 14l2.5-2.5" />
                    </>
                  )}
                </svg>
              </button>
            )}

            <button
              type="button"
              className={`grouping-toggle${groupingMode ? ' active' : ''}`}
              onClick={toggleGroupingMode}
              disabled={activeCategory === 'all'}
            >
              Gruppieren
            </button>

            {searchOpen ? (
              <input
                type="search"
                ref={searchInputRef}
                className="list-search-input"
                placeholder="Suchen…"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                onBlur={() => {
                  if (!searchTerm.trim()) setSearchOpen(false);
                }}
              />
            ) : (
              <button
                type="button"
                className="list-search-toggle"
                aria-label="Suchen"
                onClick={() => setSearchOpen(true)}
              >
                🔍
              </button>
            )}
          </div>
        </div>

        {groupingMode && (
          <div className="grouping-bar">
            <span>{selectedNames.size} ausgewählt</span>
            <input
              type="text"
              placeholder="Name der neuen Gruppe"
              value={groupLabel}
              onChange={(event) => setGroupLabel(event.target.value)}
            />
            <button type="button" onClick={handleCreateGroup} disabled={selectedNames.size < 2 || !groupLabel.trim()}>
              Gruppe erstellen
            </button>
            {existingGroups.length > 0 && (
              <div className="grouping-bar-existing">
                <span>Zu Gruppe hinzufügen:</span>
                <select
                  className={targetGroupId ? undefined : 'grouping-select-placeholder'}
                  value={targetGroupId}
                  onChange={(event) => setTargetGroupId(event.target.value)}
                >
                  <option value="" disabled>
                    Bitte Gruppe auswählen
                  </option>
                  {existingGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.label}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={handleAddToGroup} disabled={selectedNames.size === 0 || !targetGroupId}>
                  Hinzufügen
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <ul className="media-list">
        {groupedMedia.map((medium) => (
          <MediaListItem
            key={`${medium.category}-${medium.name}`}
            medium={medium}
            selectable={groupingMode && !medium.groupMembers}
            selected={selectedNames.has(medium.name)}
            onToggleSelect={() => toggleSelected(medium.name)}
            // Only group items can be dissolved
            onUngroup={medium.groupMembers ? () => handleUngroup(medium) : undefined}
          />
        ))}
      </ul>
    </div>
  );
}
