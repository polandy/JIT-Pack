import { addOutline } from 'ionicons/icons'

import type { HeaderAction } from './useHeaderActions'

/** ADR-114: the FAB's action as the wide head's button, under the FAB's name; CreateFab is its other half. */
export function createAction(id: string, label: string, onClick: () => void): HeaderAction {
  return { id, icon: addOutline, label, onClick, primary: true }
}
