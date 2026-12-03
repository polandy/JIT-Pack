<script setup lang="ts">
/**
 * OIDC login (Sync-API §2): fetches the IdP endpoints from the server
 * (GET /auth/config, zero client config), generates PKCE material, and
 * redirects to the IdP. Servers without OIDC (Single-User, plain
 * HS256) answer 501 — no login is needed there.
 *
 * **The question has three answers, not two.** 501 is the only one that
 * means no login is needed; an unreachable server, a proxy's 502 and a 500
 * are no answer at all. Both were `!resp.ok` here, so this screen told a
 * person whose server was down that it was unreachable *and* that they could
 * head back to the app — the reassuring half being the false one.
 */
import { API } from '@/api/routes'
import type { AuthConfigResponse } from '@/api/types'
import { IonPage, IonContent, IonButton, IonIcon, IonNote } from '@ionic/vue'
import { logInOutline } from 'ionicons/icons'
import { onMounted, ref } from 'vue'

import { buildAuthorizeURL, challengeS256, generateVerifier } from '@/auth/pkce'
import { serverBaseUrl } from '@/config'
import { t } from '@/i18n'

/** The status that means "this instance has no OIDC" and nothing else. */
const NOT_CONFIGURED = 501

const error = ref('')

/**
 * What the server said about needing a login: `null` while nothing has been
 * asked or nothing usable came back, so only an explicit `false` — the 501 —
 * ever hides the sign-in.
 */
const loginRequired = ref<boolean | null>(null)

onMounted(async () => {
  try {
    const resp = await fetch(`${serverBaseUrl()}${API.authConfig}`)
    if (resp.ok) loginRequired.value = true
    else if (resp.status === NOT_CONFIGURED) loginRequired.value = false
    else error.value = t('login.checkFailed')
  } catch {
    error.value = t('login.serverUnreachable')
  }
})

async function signIn() {
  error.value = ''
  try {
    const resp = await fetch(`${serverBaseUrl()}${API.authConfig}`)
    if (!resp.ok) {
      // Same distinction as on mount: only 501 is the instance answering
      // that it has no OIDC. Anything else is a fault, and naming it as a
      // missing feature sends the reader after the wrong thing.
      error.value = resp.status === NOT_CONFIGURED ? t('login.noOidc') : t('login.checkFailed')
      return
    }
    const config = (await resp.json()) as AuthConfigResponse

    const verifier = generateVerifier()
    const state = generateVerifier()
    const nonce = generateVerifier()
    sessionStorage.setItem('jitpack_pkce_verifier', verifier)
    sessionStorage.setItem('jitpack_pkce_state', state)
    sessionStorage.setItem('jitpack_oidc_nonce', nonce)

    window.location.href = buildAuthorizeURL({
      authorizeUrl: config.authorize_url,
      clientId: config.client_id,
      redirectUri: `${window.location.origin}/auth/callback`,
      challenge: await challengeS256(verifier),
      state,
      nonce,
    })
  } catch {
    error.value = t('login.startFailed')
  }
}
</script>

<template>
  <IonPage>
    <IonContent class="ion-padding">
      <div class="login">
        <h1 class="jp-sheet-title">{{ t('login.title') }}</h1>
        <p v-if="loginRequired === false" class="hint">{{ t('login.notRequired') }}</p>
        <template v-else>
          <p class="hint">{{ t('login.hint') }}</p>
          <IonButton expand="block" data-testid="login-action" @click="signIn">
            <IonIcon slot="start" :icon="logInOutline" />
            {{ t('login.action') }}
          </IonButton>
        </template>
        <IonNote v-if="error" color="danger">{{ error }}</IonNote>
      </div>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.login {
  max-width: 400px;
  margin: 0 auto;
  padding-top: 64px;
}

.hint {
  color: var(--ion-color-medium);
  margin-bottom: 24px;
}
</style>
