# Troubleshooting

Failure modes you are likely to hit on a real deployment, symptom first. Every API error
comes back in the same envelope, so the `code` is what you match on:

```json
{"error":{"code":"idp_unreachable","message":"IdP token endpoint unreachable"}}
```

## The server will not start

The binary fails fast on a configuration or startup problem rather than serving a
half-working instance. Check the very first lines of the log.

### `store: database schema is stale`

```
store: database schema is stale: /data/jitpack.db was built from a schema this build cannot place
	it predates v0.15.0, the oldest release this build carries forward
	to keep it:      run the JIT-Pack version that wrote it, export under Settings -> Data, then upgrade and import
	to discard it:   rm /data/jitpack.db   and restart
```

**Cause:** since 0.17.0 the server upgrades a database it finds ([Upgrades](upgrades.md)), so
seeing this at all means the file is one of the three it cannot place:

- **Older than 0.15.0** — before the oldest release the chain starts from, which is the
  message above. (0.15.0 and 0.16.0 ship the same layout, so both are starting points.)
- **From the pre-0.15 migration era**, whose schema level is between 1 and 23. Same message,
  naming the level.
- **From a newer version than the one you started** — `stands at schema level N and this
  build knows M`. Migrations only go forward. Start the newer version again, or restore the
  snapshot taken before the upgrade (see [Backup & Export](backup.md)).

**The server changed nothing.** It refuses to start rather than touching a database it does
not understand, so the file is exactly as it was and you can still go back.

**To keep the data** of a database from before 0.15.0 or from the migration era, put the
previous image back and start it; that version still reads the file. The message's advice to export
and import does not work for a server instance: **Settings → Data** offers JSON and CSV there, and
neither can be imported. The database file is the only complete backup of a server instance.
[Upgrades](upgrades.md) says what can be moved by hand.

**To discard such a database**, stop the server, delete `jitpack.db` **and its `-wal` and `-shm`
sidecars**, and start again. The server creates a fresh database on the next start.

**A database from a newer version is not one to discard.** Start the newer version again, or
restore the snapshot taken before the upgrade (see [Restoring](backup.md#restoring)). The
snapshot does not hold what was entered since it was taken, so keep a copy of the refused file.

### `config: JITPACK_SESSION_SECRET is required in multi-user mode`

The secret that signs JIT-Pack's own session tokens is missing. It is required in
multi-user mode whether or not you use OIDC. Related startup refusals from the same check:

- `config: JITPACK_LOCAL_USER_ID is required in single-user mode`
- `config: JITPACK_OIDC_ISSUER, JITPACK_OIDC_CLIENT_ID, and JITPACK_OIDC_CLIENT_SECRET must be set together`
  — the three OIDC variables are all-or-nothing. Setting one or two is treated as a
  mistake, not as "OIDC off".

See [Configuration](configuration.md) for the full variable list.

### `oidc discovery: fetch OIDC discovery: …`

At startup the server fetches `{issuer}/.well-known/openid-configuration`; the issuer is
the only IdP endpoint you configure, and everything else is discovered from that document.
If the document answers but is wrong, the server exits with this line. If the IdP cannot be
reached, the server keeps running and retries, logging
`OIDC login unavailable: the issuer could not be resolved; retrying` with the same error, and
sign-in answers `503` until it succeeds (see
[An unreachable IdP does not stop the server](configuration.md#an-unreachable-idp-does-not-stop-the-server)).
The variants tell you which part broke:

| Log message | Cause |
|---|---|
| `fetch OIDC discovery: Get "…": dial tcp …` | the IdP is unreachable **from the server**. Inside Docker this is usually DNS or a network the container is not on, not a firewall on your laptop. |
| `fetch OIDC discovery: https://auth.example.com returned 404` | the issuer URL is wrong, or a reverse proxy in front of the IdP is not routing `/.well-known/`. |
| `parse OIDC discovery: …` | the URL answered with something that is not the JSON discovery document — typically a login page or a proxy error page. |
| `OIDC discovery issuer mismatch: document says "https://auth.example.com" configured "https://auth.example.com/"` | the string does not match **exactly**. |
| `OIDC discovery document lacks userinfo_endpoint` | the IdP does not advertise an endpoint the broker needs (`authorization_endpoint`, `token_endpoint`, `jwks_uri`, `userinfo_endpoint`). |

The issuer mismatch is the one that catches people out: the OIDC Discovery spec makes the
check mandatory, and it is what stops a misrouted URL from wiring the broker to the wrong
IdP. `JITPACK_OIDC_ISSUER` must be **byte-for-byte** the `issuer` value in the document —
same scheme, same host, no path you invented. A trailing slash is stripped from your
configured value before use, so `https://auth.example.com/` and `https://auth.example.com`
are equivalent, but nothing else is normalised. Fetch the document yourself and compare:

```bash
curl -s https://auth.example.com/.well-known/openid-configuration | jq -r .issuer
```

### `initial JWKS fetch: …` in a retry warning

The signing keys the broker needs to verify ID tokens could not be fetched from the
`jwks_uri` the discovery document advertised — for instance
`JWKS endpoint returned 503`. The IdP is up enough to serve discovery but not its keys, or
the advertised `jwks_uri` points somewhere the server cannot reach. Same fix as above:
make the URL resolvable from inside the server's network.

## Logins start failing on a server that has been running fine

**Symptom:** nobody can log in any more, or everybody is suddenly logged out, on an
instance that was working yesterday. Nothing about the configuration changed.

**Cause:** the server keeps a copy of the IdP's signing keys and refreshes it every five
minutes. A refresh that fails is not fatal — the cached keys keep working — so the
instance carries on until the IdP rotates its keys, and only *then* do logins break. The
server logs the moment the refresh stopped working, which is usually well before the
symptom:

| Log message | What it means |
|---|---|
| `JWKS refresh failed; serving the cached keys` | the key endpoint stopped answering. Logged **once**, when it starts failing — not on every attempt. The `url` and `error` fields say which endpoint and why. |
| `JWKS refresh recovered` | it is answering again, and the keys are current. |
| `JWKS key dropped: cannot be parsed` | the IdP advertised a key the server cannot read, and it was left out of the set. Tokens signed with that key are refused as `unknown kid`, which on its own names neither the key nor the reason — this line names both, in its `kid` field. Unlike the first line it repeats at every refresh, so its presence in the last five minutes of log means the key is still being advertised. |

**Fix:** search your logs for `JWKS`. If the first line is there without the second, the
key endpoint is still unreachable from the server: check that the IdP is up, and that the
`jwks_uri` in its discovery document resolves from inside the server's network (the same
check as at startup, above). Once the endpoint answers again, the next refresh picks the
keys up by itself — no restart is needed.

## "The server rejected the login", and devices that were logged in show nothing

**Symptom:** the login screen ends in *The server rejected the login*, and any device that
was already signed in shows an empty app with the sync indicator on *offline*. JIT-Pack
itself is healthy — `/health` answers `200`, so a read from the database succeeds (`503` means
it does not; this is not an integrity check), and the API answers `401 unauthorized` to a request without a token, which
is correct.

**Cause:** the IdP is rate-limiting its token endpoint, and that endpoint serves two
things — the login's authorization-code exchange *and* every session refresh. What fills
the limit is usually not the logins: devices whose IdP refresh token has expired keep
asking for a renewal that can no longer succeed, all of them arriving from the server's
single address. Once the limit is reached, logging in fails too. Authelia logs it as
`Rate Limit Exceeded` on `POST /api/oidc/token`, alongside the reason the renewals fail
(`Refresh Token expired at …`).

**Fix:** give the client a refresh-token lifetime that matches how long a device may stay
closed — see [Give the client a refresh-token lifetime that covers being
away](authentication.md#give-the-client-a-refresh-token-lifetime-that-covers-being-away).
Restarting the IdP clears the limit so people can log in again immediately; without the
lifetime change, the same devices will refill it. JIT-Pack clients back off between failed
renewals (5 s, 30 s, 2 min, 10 min), so a single stale device cannot do this on its own —
but a client older than that backoff can, and so can a fleet of them.

## Everything works, but nothing updates in real time

**Symptom:** logging in, loading trips, and saving changes all work, but a change made on
one device never appears on another until you reload the app.

**Cause:** your reverse proxy is not carrying the WebSocket connection. The default
deployment forwards everything for one hostname to one container, so there is no route to
get wrong — but if you split the paths yourself (serving the client from your own web
server), the socket is registered at **`GET /ws`**, at the root and *outside* the
`/api/v1` prefix. A rule that forwards `/api` to the backend and nothing else leaves the
app fully functional and silently non-live.

The second half of the same cause is upgrade headers: even with `/ws` routed, the proxy
must pass `Upgrade` and `Connection` through and must not impose a short idle timeout that
kills an otherwise healthy socket.

A third cause — and the one that actually happened to this project's own reference
setup — is the `Host` header. The handshake is checked for same origin: `jitpackd`
compares the browser's `Origin` against the `Host` it was given, and the browser's
`Origin` **carries the port**. An nginx proxy that forwards `proxy_set_header Host $host`
strips the port off, so an instance published on `:3000` is answered `403` on every dial
even though the hostname matches. Use `$http_host`, which forwards what the browser sent.
The tell is in the backend log: `request Origin "…:3000" is not authorized for Host "…"`,
with the two names differing.

**Fix:** allow the WebSocket upgrade, forward the browser's `Host` unchanged, and — if you
split the paths yourself — route `/ws` to the backend.
[Installation](installation.md#putting-a-reverse-proxy-in-front) has working reverse-proxy
configuration.

To confirm the socket is the problem, watch for a `101 Switching Protocols` in your proxy
access log when the client connects. If you reproduce the handshake with `curl`, send the
`Origin` header too: the same-origin check is skipped entirely when it is absent, so
without it the command succeeds against a proxy every real browser is refused by.
Browsers cannot set headers on a WebSocket dial, so the client first fetches a one-time
ticket with `POST /api/v1/me/ws-ticket` and dials `/ws?ticket=…` with it — make sure your
proxy routes that `POST` to the backend and does not strip the query string. A ticket is
valid for 30 seconds and for one dial only, so a `?ticket=` value copied from a log opens
nothing; reproduce the handshake with a fresh one.

**Start on the device itself.** Tap the sync glyph in the app bar: the detail sheet has a
*Last synced* line (the time the device last completed a sync since the app was opened; until the
first one there is no such line: the glyph shows *Syncing* and turns to *Offline* if the server
does not answer) and a
*Live updates* line that says whether the socket is open right now. If it says live updates
are not connected and keeps saying so, the socket is not getting through and the causes
above apply. If it says they are connected and a change from another device still does not
appear, the socket is fine and the problem is elsewhere — check that both devices are
members of the trip.

**A dropped connection is not this problem.** The client dials the socket again on its own
after a restart or a network change (backing off from one second to thirty), pings it every
30 seconds, and pulls whatever it missed each time it reconnects or the app comes back into
view — so a socket that dies leaves at most a short gap, not a device that stays silent
until reload. Two consequences for the proxy: its idle timeout on `/ws` only has to be longer
than 30 seconds, and the backend closes a connection that stays silent for five minutes, so a
device that vanished without closing its socket drops out of the trip's presence list on its
own.

## The sync glyph shows a warning and a number

**Symptom:** the sync glyph in the app bar is a warning sign with a number on its corner.

**Meaning:** that many changes made on this device were **not sent**: the server refused them,
or the device set them aside. They exist only on this device. Changes that are merely waiting
for the network are not counted here.

**What to do:** tap the glyph. The detail sheet lists each change with what it was, its trip,
when it was made and why it was not sent. Each card has **Send again** and **Discard**, and
two buttons act on the whole list:

* **Send all again** sends every change that can be sent this way. It is there when at least
  two can. A change the server may already have is left out: check whether it is there first,
  then use that card's own **Send again**.
* **Copy all** puts the list on the clipboard as text. The copy also holds the **server's own
  words** for each refusal, which the screen does not show, so paste it into a bug report or
  send it to whoever runs the instance. Read it before posting it anywhere public: it names
  your trips and items.

**An entry lost its series, item or tag:** something made offline can be refused when the
connection returns, most often because another device took its name first. What you had linked
to it is kept without the link: a trip made together with a new series is saved without a
series. A message says so as soon as the server has
saved it. Open the trip's properties to file it under the series that has the name.

## One device shows no data and a permanent "offline" glyph

**Symptom:** the app on one phone, tablet or browser has no trips in it and the sync glyph
in the top bar stays on *offline*, while the same account on another device works and the
server is healthy.

**First: ask the device what failed.** Tap the sync glyph. The detail sheet names the last
request that did not succeed — its method, its path and the status the server answered, or
that nothing answered at all — with the time it happened. That one line separates the
causes, and it is worth reading out or copying into a bug report, because the server keeps
no request log to look it up in:

| What the line says | What it means |
|---|---|
| `401` on a `/sync` path | the device's session is no longer accepted. It should be sent back to the login by itself; if it is not, log out on the device (below). |
| `403` | the account is deactivated, or it is not a member of the trip being loaded. See the `403` sections below. |
| `502` or `500` | the server answered, and failed. The cause is in the server log — start with the sections above. |
| `no answer from …` | nothing reached the server: the network, a proxy that is down, or — the case worth checking first — a **server address this device stored earlier** that no longer points anywhere. |
| nothing at all | no request has failed in this session. The device is not talking to the server because it has not tried; check that it is not in Local Mode (the glyph then shows a device, not a cloud) and that the app was not left on a stale page. |

**Then repair it from the app, not from the browser's settings.** Settings has a
**Connection** block in Server Mode. It names the instance the device is pointed at — and
that address is stored *on the device*, so it can differ from the one you are serving the
app from. Two actions:

* **Log out** ends the session and returns the device to the login screen. Changes that
  have not been sent yet stay on the device and go out when the same account logs in
  again; the confirmation says how many are waiting. If a different account logs in on
  the device instead, those changes are set aside rather than sent under the wrong name —
  the sync status lists them as not sent, made while another account was logged in. Once the account that made
  them logs in again, it can send them from that list. Discarding one drops the change for good and shows the
  server's state of that row again; the toast takes it back for a few seconds, or until
  the next message at the bottom of the screen replaces it.
  The same holds across tabs and windows of one browser: when a different account logs in in one of them,
  every other one still open reloads as that account, and what it had not sent waits in the same way.
  If the browser refuses to store an unsent change, usually because no space is left, that tab stays as it is
  instead and must not be closed, or the change is lost. Log in with the first account again and the change is sent.
  Once there is space again, the tab stores the change by itself and then reloads.
* **Reset connection** forgets the session, the mode and the stored server address and
  asks again on the next start — the first-launch question. Nothing on the device is
  deleted. Use it when the stored address is wrong, when the mode was chosen by mistake,
  or when logging out does not get the device back to a working login.

!!! warning "Why this matters on an installed app"
    Before these two actions existed, a device in this state could only be cleared through
    the browser's website data — and for an app installed to the home screen, by deleting
    it and installing again. On a **Local Mode** device that also throws away the only
    copy of its data, since there is no server holding a second one. Export a backup from
    the sync detail sheet before going anywhere near the browser's storage settings.

## "Server not reachable" when the app starts

**Symptom:** a banner under the top bar says **Server not reachable**, and the app shows no
trips.

The app asked the server for its configuration and its data at start-up, and nothing
answered — or a proxy answered in its place with a `5xx`. A refusal from the server itself
(a `401`, a `403`) is an answer and never shows this banner; those are the sections below.

* **No network on a device that has not synced yet** is the ordinary cause. A device that
  synced before keeps a copy and opens offline without this banner; one that never did, or
  whose account was just switched, has nothing to show until the server answers. Changes made
  before are kept and sent once it does. Tap **Try again** once the device is back online.
* **The server or its proxy is down.** Check it from another device; the server log has
  the cause.
* **The device points at an address that no longer exists.** **Change connection** in the
  banner is the same as **Reset connection** in Settings (above): it forgets the stored
  address and asks again.

## Something went wrong, and somebody asks for details

**Symptom:** a toast at the bottom says *Something went wrong. Settings → About has the
details.*

The app caught an error no screen handled. It keeps the last 20 such errors on the device —
nothing is sent anywhere. **Settings → About** says how many there are, and **Copy
diagnostics** puts them on the clipboard together with the app version, the mode and the
browser, ready to paste into a message or a bug report.

## `502` with code `idp_unreachable`

**Symptom:** users are suddenly asked to log in again, or a refresh fails with:

```json
{"error":{"code":"idp_unreachable","message":"IdP token endpoint unreachable"}}
```

**Cause:** the identity provider is down or unreachable from the server. This is
**deliberate, and it is not a logout.** The session is left completely untouched: nothing
is rotated, nothing is deleted, and the *same* refresh token still works once the IdP is
back. Being offline is a normal state for a self-hosted stack, and destroying sessions
over it would be unrecoverable.

The classification is intentionally cautious: behind a reverse proxy, an IdP going down
usually does not produce a 5xx at all — the router disappears with the container and the
request lands on a catch-all error page answering `404` with HTML. Anything that is not a
recognisable OAuth error response is therefore read as an outage, not as a rejection.

**Fix:** bring the IdP back. Users retry and continue where they left off. The same code
appears with `IdP UserInfo endpoint unreachable` when the IdP's UserInfo endpoint is the
part that is down.

!!! warning "The same symptom can be a wrong client secret"
    If the IdP is demonstrably up and *every* user gets `idp_unreachable`, check the
    server log for:

    ```
    IdP refused the broker's client credentials — check JITPACK_OIDC_CLIENT_ID and JITPACK_OIDC_CLIENT_SECRET
    ```

    A credentials rejection is identical for every user, so it is treated as a deployment
    fault rather than a per-user logout — otherwise one wrong secret would permanently
    log out the whole instance. Nothing else surfaces it, which is why it is logged.

## `401` with message `IdP rejected the session`

**Symptom:** a refresh fails with `401` and the user has to log in again — and this time
it sticks.

**Cause:** the IdP explicitly disowned the grant with an `invalid_grant` error: the
refresh token was revoked, expired, or the login it belongs to is gone (the user logged
out at the IdP, or an admin revoked their sessions there). This is the *only* condition
that ends a brokered session, and the session row is deleted.

**Fix:** none needed — logging in again is the correct outcome.

## `403` with code `account_deactivated`

**Symptom:** every request from one user fails with:

```json
{"error":{"code":"account_deactivated","message":"account is deactivated"}}
```

**Cause:** the account was deactivated inside JIT-Pack. The check runs on every
authenticated request, so it applies immediately to tokens that were already issued. Login
and refresh are refused with the same code.

**Fix:** reactivate the account — no data was deleted. See
[User Management](user-management.md#deactivation-and-how-it-differs-from-disabling-at-the-idp).

## A user disabled at the IdP still has access

**Symptom:** you disabled or deleted someone at your identity provider, but they keep
using the app.

**Cause:** this is expected. JIT-Pack issues its **own** session tokens after login; the
IdP is consulted at login and at each refresh, not on every request. So an account
disabled at the IdP is cut off at refresh cadence rather than instantly.

**Fix:** deactivate the account in JIT-Pack as well — that takes effect on the very next
request. [Authentication](authentication.md) explains the session model and the exact
bound; [User Management](user-management.md) covers deactivation.

## An admin gets `403 forbidden` on `/api/v1/admin/*`

**Symptom:** an address listed in `JITPACK_ADMIN_EMAILS` is refused:

```json
{"error":{"code":"forbidden","message":"instance admin role required"}}
```

**Causes, in the order worth checking:**

1. **The IdP does not assert `email_verified`.** The role is granted only against an
   address the IdP says it has *verified*. An unverified or absent `email_verified` claim
   means no role, silently. Confirm the claim is in the UserInfo response and is `true`.
2. **The account has not logged in since you changed the variable.** The role is granted
   at login and at refresh, never retroactively.
3. **The `email` claim is not in UserInfo at all.** Then the stamp is skipped entirely and
   whatever was stored stays. A removed address still loses the role at the next restart.
4. **A typo, or the wrong address.** Matching is case-insensitive but otherwise exact.

Check what the server actually stored with `GET /api/v1/admin/users` (from an account that
does have the role) or `GET /api/v1/me`, and see
[User Management](user-management.md#instance-admins).

## `409` with code `admin_undeactivatable`

**Symptom:** deactivating a user returns `409`.

**Cause:** the target holds the instance-admin role, which is declarative — deactivating
them would leave the environment and the database disagreeing.

**Fix:** remove the address from `JITPACK_ADMIN_EMAILS`, restart, which clears the
role, then deactivate. The full procedure is in
[User Management](user-management.md#deactivating-an-instance-admin).

## `501` with code `not_configured`

**Symptom:** `/api/v1/auth/config`, `/api/v1/auth/token`, or `/api/v1/auth/refresh`
answers `501`:

```json
{"error":{"code":"not_configured","message":"OIDC login is not configured"}}
```

**Cause:** the OIDC broker is not enabled on this instance. In **single-user mode** this
is normal and expected — the client probes `/api/v1/auth/config`, sees `501`, and skips
the login screen entirely. In multi-user mode it means the three `JITPACK_OIDC_*`
variables are unset, and the server is only accepting externally minted session tokens.

**Fix:** if you meant to have logins, set the OIDC variables (see
[Configuration](configuration.md)) and restart.

## "The server did not say whether a login is needed."

**Symptom:** a user on the sign-in screen sees that sentence, or *"Server unreachable"*,
instead of either the sign-in prompt or the note that this instance needs no login. The
*Sign in with SSO* button is still offered.

**Cause:** the app asked `/api/v1/auth/config` and got neither answer it understands. Two
answers exist — the IdP's endpoints, meaning *log in*, and `501 not_configured`, meaning
*no login here*. Anything else is a fault between the browser and the server: most often a
reverse proxy answering `502` or `504` because it cannot reach the container, or the
container having stopped. The app deliberately does not guess: telling somebody their
server needs no login when the server is simply down is worse than telling them nothing.

**Fix:** ask the endpoint yourself from the same host the browser uses:

```bash
curl -i https://jitpack.example.com/api/v1/auth/config
```

A `200` or a `501` means the app will settle on its own after a reload. Any other status,
or no response at all, is the proxy or the container — check that the container is running
and that the proxy forwards to it (see
[Putting a reverse proxy in front](installation.md#putting-a-reverse-proxy-in-front)).

## `502` with code `idp_error` on login

```json
{"error":{"code":"idp_error","message":"IdP returned no id_token — is the openid scope configured for this client?"}}
```

**Cause:** the token exchange succeeded, but the IdP returned no ID token — almost always
because the `openid` scope is not configured for this client at the IdP.

**Fix:** add the `openid` scope (and `profile`/`email`, which the broker needs for identity
and the admin role) to the client registration.

## `401 unauthorized` on login with an identity-shaped message

| Message | Cause |
|---|---|
| `ID token failed verification` | signature, issuer, or audience did not check out. The audience must be the client id you configured; the issuer must be the configured one; the signing key must be in the IdP's advertised JWKS. Rotating IdP keys and a stale JWKS cache can also produce this transiently — see *Logins start failing on a server that has been running fine* above. |
| `ID token has no subject` | the IdP issued a token without a `sub` claim. |
| `UserInfo subject does not match ID token` | the UserInfo response describes a different subject than the ID token — the check that defends against a swapped-in access token. |
| `IdP rejected the request` | the IdP refused the authorization code exchange, e.g. a reused or expired code, or a `redirect_uri` that does not match the registration. |

## A device's changes come back with "check the device's date"

**Symptom:** changes made on one device are undone shortly after, and the sync detail sheet says the device's date
is more than a day ahead of the server.

**Cause:** the device's clock is set ahead. Every change carries the device's time, and the newest change wins; a
device dated a year ahead would win every field it touches for a year. The server therefore refuses a change stamped
more than 24 hours past its own time.

**Fix:** set the device's date and time correctly (automatic time is the safe setting), then make the change again, or,
once the date is right and the change is no more than a day ahead, send it again from the sync status.
If the server's own clock is wrong instead, every device sees this message; correct the host's time.

## `401 unauthorized` on ordinary API calls

| Message | Cause |
|---|---|
| `missing bearer token` | no `Authorization: Bearer …` header. On the WebSocket route a `?ticket=` from `POST /api/v1/me/ws-ticket` stands in for it — check your proxy is not stripping the query string. An `unknown or expired ticket` there means the ticket was already used or older than 30 seconds. |
| `invalid token` | the token is malformed, signed with a different secret, or **expired**. Access tokens are short-lived by design (15 minutes); the client is expected to refresh. If *every* client is stuck here after a restart, check that `JITPACK_SESSION_SECRET` did not change — rotating it invalidates every issued access token. |
| `token has no subject` | an externally minted token without a `sub` claim. |
| `unknown or expired session` | the refresh token is not on file. Either it was already used (they rotate on every refresh — a replay looks exactly like this), or the refresh chain hit its absolute 90-day bound. |

## `403 forbidden` with `not a member of this trip`

**Cause:** the account is not a member of the trip it is trying to sync, read conflicts
for, or export. Membership is enforced server-side on every trip-scoped route.

**Fix:** add them to the trip. Note that the WebSocket subscribe for a trip is checked the
same way — a non-member's subscription is silently ignored rather than erroring, so
"another user sees no live updates for one specific trip" is usually a missing membership,
not a proxy problem.

## `403 forbidden` with `cross-site request refused`

**Cause:** the server refuses a change that a page of another website sent. Behind a proxy that rewrites
the `Host` header it mistakes the app itself for one when the browser does not say where a request came
from, which is the case over plain HTTP. Reading still works, every change is refused, and the server log
has `cross-site request refused` with an `origin` and a `host` that differ.

**Fix:** forward the browser's `Host` unchanged, as in
[Installation](installation.md#putting-a-reverse-proxy-in-front).

## `404` with code `trip_not_found` on CSV export

**Cause:** the CSV export reports any failure to build the export as `trip_not_found`.
Usually the trip id really is wrong. If the id is definitely right, look in the server log
for the underlying database error.

## `422` with code `validation`

Input the server refused. The message names the limit:

| Message | Limit |
|---|---|
| `avatar must be image/jpeg` / `avatar exceeds 100 KB limit` | avatars are JPEG only, 100 KB maximum, enforced both in the handler and by a database constraint. |
| `item image must be image/jpeg` / `item image exceeds 150 KB limit` | item photos are JPEG only, 150 KB maximum. |
| `batch exceeds 200 mutations` | a sync push carries at most 200 mutations. |
| `limit must be 1..1000` | the sync pull page size. |
| `limit must be 1..200` | the notifications page size. |
| `cursor must be an integer` | a malformed sync cursor. |
| `malformed push envelope` / `malformed request body` / `malformed prefs body` | the request body is not the JSON the endpoint expects. |

## `500` with code `internal`

Something failed server-side — the message is deliberately generic on the wire
(`pull failed`, `export failed`, `user provisioning failed`, and so on). The real error is
in the server log. If it involves the database, check that the disk holding
`JITPACK_DB_PATH` is not full and that the file is writable by the server's user; a
read-only volume mount is a common cause after a deployment change.

A failed request leaves one line, and so does every change the server refuses from a device. A request
whose client hung up leaves none, and a failing `/health` check only warns, with
`health: database did not answer`. The lines:

```text
2026/03/14 09:12:07 ERROR request failed method=POST route="POST /api/v1/trips/{tripID}/sync" request_id=9f2c4b1a7d3e5608 caller=local status=500 code=internal error="database or disk is full (13)"
2026/03/14 09:15:41 WARN mutation refused method=POST route="POST /api/v1/trips/{tripID}/sync" request_id=1b7e0c95a4f2d386 caller=local table=trip_items reason=clock_ahead op=upsert
```

`reason=clock_ahead` means the device's clock is more than a day ahead: correct it. The refusal line
holds nothing that was entered, no names and no row ids; a table or operation the server does not know
reads `unknown`. The `error=` of a failed request is the server's own message: it can name a row id,
and anything it had in quotes is cut to `"…"`, column names excepted.
