import { useEffect } from 'react';
import { useMeetingStore } from '../store/meetingStore';
import { useThemeStore } from '../store/themeStore';

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
};

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      const key = e.key.toLowerCase();

      // Cmd/Ctrl+Shift+L → theme toggle (fires regardless of focus)
      if (e.shiftKey && key === 'l') {
        e.preventDefault();
        useThemeStore.getState().toggle();
        return;
      }

      // Cmd/Ctrl+Z → transcript undo (skip when typing in editable element)
      if (!e.shiftKey && key === 'z') {
        if (isEditableTarget(e.target)) return;
        const id = useMeetingStore.getState().lastUserEditedId;
        if (id) {
          e.preventDefault();
          useMeetingStore.getState().undoSegmentEdit(id);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}
