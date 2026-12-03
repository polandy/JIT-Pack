// The app fetches German once chosen (A5); specs switch languages synchronously, so it is loaded up front.
import { loadLocale } from '@/i18n'

await loadLocale('de')
