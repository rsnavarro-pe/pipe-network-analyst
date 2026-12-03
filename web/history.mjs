export const missingField = Symbol('missing field');

export const optionalHydraulicCollections = Object.freeze([
  'fluidZones', 'pumps', 'prvs', 'bpvs', 'fcvs', 'orifices',
]);

export function hydraulicKey(model) {
  // An empty optional collection represents the same network as an omitted one.
  const normalized = Object.fromEntries(
    Object.entries(model).filter(([name, value]) =>
      !optionalHydraulicCollections.includes(name) || value?.length !== 0),
  );
  return JSON.stringify(normalized, (_, value) => (
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value
  ));
}

export function hydraulicChange(target, key, after) {
  return {
    target,
    key,
    before: Object.hasOwn(target, key) ? target[key] : missingField,
    after,
  };
}

export function applyHydraulicChanges(changes, redo) {
  for (const { target, key, before, after } of changes) {
    const value = redo ? after : before;
    if (value === missingField) delete target[key];
    else target[key] = value;
  }
}

export function createHistoryStore() {
  const undoStack = [];
  const redoStack = [];
  let activeEdit = null;

  return {
    get activeEdit() {
      return activeEdit;
    },
    clearActiveEdit(input = null) {
      if (input === null || activeEdit?.input === input) activeEdit = null;
    },
    clear() {
      activeEdit = null;
      undoStack.length = 0;
      redoStack.length = 0;
    },
    canUndo() {
      return undoStack.length > 0;
    },
    canRedo() {
      return redoStack.length > 0;
    },
    push(entry) {
      activeEdit = null;
      undoStack.push(entry);
      redoStack.length = 0;
    },
    commitHydraulic(changes) {
      activeEdit = null;
      const effective = changes.filter(({ before, after }) => before !== after);
      if (!effective.length) return false;
      undoStack.push({ type: 'hydraulic', changes: effective });
      redoStack.length = 0;
      applyHydraulicChanges(effective, true);
      return true;
    },
    editHydraulic(input, changes) {
      if (changes.every(({ before, after }) => before === after)) return false;
      if (activeEdit?.input === input && undoStack.at(-1) === activeEdit.entry) {
        const previous = activeEdit.entry.changes;
        for (const [index, { after }] of changes.entries()) previous[index].after = after;
        if (previous.every(({ before, after }) => before === after)) {
          undoStack.pop();
          activeEdit = null;
        }
      } else {
        const entry = { type: 'hydraulic', changes };
        activeEdit = { input, entry };
        input?.addEventListener?.('blur', () => {
          if (activeEdit?.input === input) activeEdit = null;
        }, { once: true });
        undoStack.push(entry);
      }
      redoStack.length = 0;
      applyHydraulicChanges(changes, true);
      return true;
    },
    take(redo) {
      const source = redo ? redoStack : undoStack;
      const entry = source.pop();
      if (!entry) return null;
      activeEdit = null;
      (redo ? undoStack : redoStack).push(entry);
      return entry;
    },
  };
}
