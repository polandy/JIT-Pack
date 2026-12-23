/**
 * The confirmation dialog, asked in one place.
 *
 * An `alertController.create` written by hand can read the answer back in
 * three ways: the dismissal role (`'destructive'`, `'confirm'`), a boolean
 * returned from the caller's own wrapper, and a `handler` that performs the
 * action from inside the alert. The third is the one that costs: the action
 * then runs *before* the alert is dismissed, so a caller that also navigates
 * does it under a dialog that is still on screen, and nothing about the call
 * site says so.
 *
 * One protocol here — the promise resolves to whether the user confirmed,
 * and the caller acts afterwards. `role` stays a parameter because it is
 * not decoration: on iOS a destructive button is red, and the two dialogs
 * that ask to *take over* rather than to delete must not be.
 */
import { alertController } from '@ionic/vue'

import { t } from '@/i18n'

/** The event Ionic fires on an alert once its enter animation has played. */
const ALERT_DID_PRESENT = 'ionAlertDidPresent'

/** What a confirmation says; the cancel button is worded here. */
export interface ConfirmOptions {
  /** The question, as a title. */
  header?: string
  /** What confirming will do — a sentence, where the title is a name. */
  message?: string
  /** The confirming button's label; never "OK" (G-16). */
  confirmLabel: string
  /** Put on the `ion-alert` element, for a case that has to find this one. */
  testid?: string
}

async function ask(options: ConfirmOptions, role: 'destructive' | 'confirm'): Promise<boolean> {
  const alert = await alertController.create({
    header: options.header,
    message: options.message,
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { text: options.confirmLabel, role },
    ],
  })
  if (options.testid) alert.setAttribute('data-testid', options.testid)
  await alert.present()
  const { role: chosen } = await alert.onDidDismiss()
  return chosen === role
}

/** Asks before something is removed or deactivated. */
export function confirmDestructive(options: ConfirmOptions): Promise<boolean> {
  return ask(options, 'destructive')
}

/** Asks before something is taken over or given up — nothing is deleted. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return ask(options, 'confirm')
}

/** A question with two ways forward and a cancel. */
export interface ChoiceOptions extends ConfirmOptions {
  /** The other way forward's label. */
  alternativeLabel: string
}

/**
 * Asks between two ways forward, neither of them destructive. Resolves to
 * which was taken — `true` the confirming one, `false` the alternative — or
 * `null` when the user cancelled.
 */
export async function chooseAction(options: ChoiceOptions): Promise<boolean | null> {
  const alternative = 'alternative'
  const alert = await alertController.create({
    header: options.header,
    message: options.message,
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { text: options.alternativeLabel, role: alternative },
      { text: options.confirmLabel, role: 'confirm' },
    ],
  })
  if (options.testid) alert.setAttribute('data-testid', options.testid)
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role === 'confirm') return true
  if (role === alternative) return false
  return null
}

/**
 * Present an alert that has a field, and leave the focus in the field where the
 * user already put it.
 *
 * `ion-alert` focuses its own wrapper once its enter animation has played,
 * even when the field is focused by then. Whoever taps the field while the
 * prompt is still arriving would type into nothing, and the prompt would save
 * the name it opened with. The did-present event fires before that focus moves
 * and `present()` resolves after it, in the same task, so no key falls between.
 * A field nobody touched stays unfocused: focusing it would open the keyboard.
 */
async function presentKeepingFocus(alert: HTMLIonAlertElement): Promise<void> {
  let field: HTMLInputElement | undefined
  alert.addEventListener(
    ALERT_DID_PRESENT,
    () => {
      const active = document.activeElement
      if (active instanceof HTMLInputElement && alert.contains(active)) field = active
    },
    { once: true },
  )
  await alert.present()
  field?.focus()
}

/** What a prompt asks for, and what it does with the answer. */
export interface PromptOptions {
  header?: string
  message?: string
  /** The text the field opens with. */
  value: string
  placeholder?: string
  confirmLabel: string
  testid?: string
  /**
   * Called with the trimmed answer. Returning `false` keeps the alert open
   * *with the typed text* — the idiom both prompts use for a name that is
   * already taken, because dismissing would throw the edit away. Anything
   * else closes it.
   */
  onConfirm: (value: string) => boolean | void | Promise<boolean | void>
}

/**
 * A one-field prompt. The input carries `aria-label="name"`, which is how
 * both existing call sites and their e2e cases address it.
 */
export async function promptText(options: PromptOptions): Promise<void> {
  const alert = await alertController.create({
    header: options.header,
    message: options.message,
    inputs: [
      {
        name: 'name',
        value: options.value,
        placeholder: options.placeholder,
        attributes: { 'aria-label': 'name' },
      },
    ],
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      {
        text: options.confirmLabel,
        handler: async (values: { name?: string }) => {
          const answer = await options.onConfirm(values.name?.trim() ?? '')
          return answer === false ? false : true
        },
      },
    ],
  })
  if (options.testid) alert.setAttribute('data-testid', options.testid)
  await presentKeepingFocus(alert)
}
