import type { VueWrapper } from '@vue/test-utils'

/** What a view passes to an Ionic text input; its component declares only `modelValue`, so `props()` does not have it. */
export function passedTo(input: VueWrapper | undefined, name: string): unknown {
  return input?.vm.$attrs[name]
}
