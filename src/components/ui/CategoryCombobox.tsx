import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Plus, X } from 'lucide-react';

export const TASK_CATEGORIES_STORAGE_KEY = 'lifeos_task_categories';
export const CATEGORIES_CHANGED_EVENT = 'lifeos-categories-changed';

export const DEFAULT_TASK_CATEGORIES = [
  'Personal',
  'Work',
  'Study',
  'Health',
  'Finance',
  'Projects',
];

function dedupeCaseInsensitive(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function loadSavedTaskCategories(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TASK_CATEGORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeCaseInsensitive(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return [];
  }
}

function writeSavedTaskCategories(list: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TASK_CATEGORIES_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(CATEGORIES_CHANGED_EVENT));
  } catch {
    // Ignore storage quota/access errors gracefully
  }
}

export function saveTaskCategory(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Personal';
  const lower = trimmed.toLowerCase();
  const defaultMatch = DEFAULT_TASK_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (defaultMatch) return defaultMatch;

  const saved = loadSavedTaskCategories();
  const savedMatch = saved.find((c) => c.toLowerCase() === lower);
  if (savedMatch) return savedMatch;

  writeSavedTaskCategories([...saved, trimmed]);
  return trimmed;
}

export function removeTaskCategory(name: string): void {
  const lower = name.trim().toLowerCase();
  if (!lower) return;
  const saved = loadSavedTaskCategories();
  const next = saved.filter((c) => c.toLowerCase() !== lower);
  if (next.length !== saved.length) {
    writeSavedTaskCategories(next);
  }
}

interface DropdownRect {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  openUp: boolean;
  maxHeight: number;
}

interface CategoryComboboxProps {
  value: string;
  onChange: (value: string) => void;
  existingCategories?: string[];
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export function CategoryCombobox({
  value,
  onChange,
  existingCategories = [],
  placeholder = 'Select or type…',
  id,
  ariaLabel = 'Category',
  className = '',
}: CategoryComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [savedCategories, setSavedCategories] = useState<string[]>(() => loadSavedTaskCategories());
  const [rect, setRect] = useState<DropdownRect | null>(null);

  useEffect(() => {
    const sync = () => setSavedCategories(loadSavedTaskCategories());
    window.addEventListener(CATEGORIES_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CATEGORIES_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const defaultLowerSet = useMemo(
    () => new Set(DEFAULT_TASK_CATEGORIES.map((c) => c.toLowerCase())),
    [],
  );

  const savedLowerSet = useMemo(
    () => new Set(savedCategories.map((c) => c.toLowerCase())),
    [savedCategories],
  );

  const existingTaskLowerSet = useMemo(
    () => new Set(existingCategories.map((c) => c.trim().toLowerCase()).filter(Boolean)),
    [existingCategories],
  );

  const allCategories = useMemo(
    () => dedupeCaseInsensitive([...DEFAULT_TASK_CATEGORIES, ...savedCategories, ...existingCategories]),
    [savedCategories, existingCategories],
  );

  const trimmedValue = value.trim();
  const lowerQuery = trimmedValue.toLowerCase();

  const filteredCategories = useMemo(() => {
    if (!isFiltering || !lowerQuery) return allCategories;
    return allCategories.filter((cat) => cat.toLowerCase().includes(lowerQuery));
  }, [allCategories, isFiltering, lowerQuery]);

  const hasExactMatch = useMemo(
    () => trimmedValue.length > 0 && allCategories.some((c) => c.toLowerCase() === lowerQuery),
    [allCategories, trimmedValue, lowerQuery],
  );

  const showCreateRow = trimmedValue.length > 0 && !hasExactMatch;
  const totalItems = filteredCategories.length + (showCreateRow ? 1 : 0);

  const updatePosition = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const available = Math.max(120, Math.min(248, openUp ? spaceAbove : spaceBelow));
    const width = Math.max(r.width, 196);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left = Math.min(Math.max(8, r.left), maxLeft);
    setRect({
      top: openUp ? undefined : r.bottom + 6,
      bottom: openUp ? window.innerHeight - r.top + 6 : undefined,
      left,
      width,
      openUp,
      maxHeight: available,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePosition, filteredCategories.length, showCreateRow]);

  // Close on outside click/pointerdown
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setIsFiltering(false);
      setActiveIndex(-1);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  // Close dropdown on Escape without letting parent Modal's window keydown listener close the modal
  useEffect(() => {
    if (!open) return;
    const handleEscapeCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false);
        setIsFiltering(false);
        setActiveIndex(-1);
      }
    };
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => window.removeEventListener('keydown', handleEscapeCapture, true);
  }, [open]);

  // Keep highlighted option scrolled into view
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const selectCategory = (cat: string) => {
    const canonical = saveTaskCategory(cat);
    onChange(canonical);
    setOpen(false);
    setIsFiltering(false);
    setActiveIndex(-1);
  };

  const handleCreate = () => {
    if (!trimmedValue) return;
    const saved = saveTaskCategory(trimmedValue);
    onChange(saved);
    setSavedCategories(loadSavedTaskCategories());
    setOpen(false);
    setIsFiltering(false);
    setActiveIndex(-1);
  };

  const handleDeleteSaved = (e: React.MouseEvent, cat: string) => {
    e.preventDefault();
    e.stopPropagation();
    removeTaskCategory(cat);
    setSavedCategories(loadSavedTaskCategories());
    setActiveIndex(-1);
  };

  const openMenu = () => {
    setOpen(true);
    setIsFiltering(false);
    const currentIdx = allCategories.findIndex((c) => c.toLowerCase() === lowerQuery);
    setActiveIndex(currentIdx);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (totalItems === 0) return;
      setActiveIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (totalItems === 0) return;
      setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
    } else if (e.key === 'Enter' && open) {
      if (activeIndex >= 0 && activeIndex < filteredCategories.length) {
        e.preventDefault();
        selectCategory(filteredCategories[activeIndex]);
      } else if (showCreateRow && (activeIndex === filteredCategories.length || activeIndex === -1)) {
        e.preventDefault();
        handleCreate();
      } else if (filteredCategories.length === 1 && isFiltering) {
        e.preventDefault();
        selectCategory(filteredCategories[0]);
      }
    }
  };

  const menu = typeof document !== 'undefined' && rect && (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          id={listboxId}
          role="listbox"
          aria-label={`${ariaLabel} options`}
          initial={{ opacity: 0, y: rect.openUp ? 4 : -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: rect.openUp ? 4 : -4, scale: 0.98 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="fixed z-[120] overflow-y-auto bg-white rounded-2xl border border-[#EAE3F7] p-1.5"
          style={{
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            width: rect.width,
            maxHeight: rect.maxHeight,
            boxShadow:
              '0 14px 34px rgba(74, 58, 112, 0.16), 0 3px 10px rgba(74, 58, 112, 0.08), inset 0 1px 0 rgba(255,255,255,0.9)',
          }}
        >
          {filteredCategories.length === 0 && !showCreateRow ? (
            <div className="px-3 py-2.5 text-[12.5px] text-ink-muted text-center">
              No saved categories yet
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredCategories.map((cat, idx) => {
                const lower = cat.toLowerCase();
                const isSelected = lower === lowerQuery;
                const isActive = idx === activeIndex;
                const isCustomSaved = savedLowerSet.has(lower) && !defaultLowerSet.has(lower);
                const stillUsedByTasks = existingTaskLowerSet.has(lower);
                return (
                  <div
                    key={lower}
                    className={`group relative flex items-center rounded-xl transition-colors ${
                      isSelected
                        ? 'bg-[#EFEAFD] text-[#4832A8]'
                        : isActive
                        ? 'bg-[#F3EDE7] text-ink'
                        : 'text-ink-secondary hover:bg-[#F7F3FB]'
                    }`}
                  >
                    <button
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectCategory(cat)}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 text-[13px] text-left ${
                        isSelected ? 'font-bold' : 'font-semibold'
                      } ${isCustomSaved ? 'pr-8' : ''}`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isSelected ? 'bg-[#6B52D6]' : 'bg-[#CFC3EC]'
                          }`}
                        />
                        <span className="truncate">{cat}</span>
                      </span>
                      {isSelected && <Check size={14} className="text-[#6B52D6] shrink-0" strokeWidth={2.5} />}
                    </button>
                    {isCustomSaved && (
                      <button
                        type="button"
                        tabIndex={-1}
                        title={
                          stillUsedByTasks
                            ? `Remove "${cat}" from saved list (still used by existing tasks)`
                            : `Delete "${cat}"`
                        }
                        aria-label={`Remove category ${cat}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => handleDeleteSaved(e, cat)}
                        className="absolute right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-ink-muted hover:text-[#8D2E55] hover:bg-[#FCE8F0] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all"
                      >
                        <X size={12} strokeWidth={2.5} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {showCreateRow && (
            <div className={filteredCategories.length > 0 ? 'mt-1 pt-1 border-t border-[#F0EAF8]' : ''}>
              <button
                ref={(el) => {
                  optionRefs.current[filteredCategories.length] = el;
                }}
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(filteredCategories.length)}
                onClick={handleCreate}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] font-bold text-left transition-colors ${
                  activeIndex === filteredCategories.length
                    ? 'bg-[#E5DCFA] text-[#4832A8]'
                    : 'bg-[#EFEAFD]/70 text-[#5B43C4] hover:bg-[#E5DCFA]'
                }`}
              >
                <Plus size={14} strokeWidth={2.5} className="shrink-0" />
                <span className="truncate">
                  Create &ldquo;{trimmedValue}&rdquo;
                </span>
              </button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          if (!open) openMenu();
        }}
        onClick={() => {
          if (!open) openMenu();
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setIsFiltering(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        className="clay-input w-full h-[38px] pl-3 pr-8 text-[13px] rounded-2xl"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={open ? 'Close category list' : 'Open category list'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) {
            setOpen(false);
            setIsFiltering(false);
            setActiveIndex(-1);
          } else {
            inputRef.current?.focus();
            openMenu();
          }
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-ink-secondary hover:text-lavender-dark transition-transform"
      >
        <ChevronDown
          size={15}
          strokeWidth={2.2}
          className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {typeof document !== 'undefined' && createPortal(menu, document.body)}
    </div>
  );
}
