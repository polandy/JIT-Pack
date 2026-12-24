# Easy Setup

JIT-Pack's own login is brokered from an OIDC identity provider. If you do not run one yet, this page gives you one: [`deploy/multi-user-pocket-id/`](https://github.com/polandy/JIT-Pack/tree/main/deploy/multi-user-pocket-id) puts **[Pocket ID](https://pocket-id.org/)** beside JIT-Pack, so everyone in the household gets an account and signs in with a passkey — the phone's fingerprint or face unlock, no password anywhere.

## Which setup fits

| Who packs, and from where | Setup | What you run |
|---|---|---|
| Just you, in one browser or on one phone | **Local Mode** | Nothing. Open any JIT-Pack instance once and choose *Local*; your data stays on that device. |
| Just you, at home | **Single-User** | The one `docker run` from the [front page](index.md). |
| A household, each with their own account, no identity provider yet | **Multi-user with Pocket ID** | This page. |
| You already run an identity provider | **Multi-user, your own provider** | [`deploy/multi-user/`](https://github.com/polandy/JIT-Pack/tree/main/deploy/multi-user) with [Authentication](authentication.md) |

If others are going to join, start with accounts. A Local Mode device can [move to a server](backup.md#moving-to-a-server) later, but the move carries trips, templates and the items they use — not the rest of the inventory, item photos, a trip’s season, transport and accommodation, trip tasks, notes or the planner with its day plan ([what stays behind](backup.md#moving-to-a-server)).

## What you need

- **Traefik**, already running on the machine, with an entrypoint `websecure` on port 443, a certificate resolver `letsencrypt`, and its containers on an external Docker network called `proxy` — the same shape [Installation](installation.md#the-example-stack) describes for `deploy/multi-user/`. Rename those three in the compose file if yours are called differently.
- **Two DNS names** pointing at the machine, e.g. `jitpack.example.com` and `auth.example.com`.
- **The stack's files:**

  ```bash
  git clone https://github.com/polandy/JIT-Pack.git
  cd JIT-Pack/deploy/multi-user-pocket-id
  cp .env.example .env
  ```

The stack is two containers on top of your Traefik: **JIT-Pack** and **Pocket ID**, where the accounts live. Both keep their data in Docker volumes; back them up as described in [Backup](backup.md), `pocket-id-data` included (see [below](#back-up-pocket-id-too)).

## Step by step

**1. Fill in `.env`.**

- `JITPACK_HOST` and `AUTH_HOST` — the two DNS names.
- `JITPACK_SESSION_SECRET` — generate it with `openssl rand -hex 32`.
- `POCKET_ID_ENCRYPTION_KEY` — generate it with `openssl rand -base64 32`.
- `JITPACK_ADMIN_EMAILS` — your own e-mail address. It makes you the instance admin in JIT-Pack.
- `TZ` — your time zone, e.g. `Europe/Zurich`, so [task reminders](configuration.md#task-reminders) arrive in the morning.

Leave `JITPACK_OIDC_CLIENT_ID` and `JITPACK_OIDC_CLIENT_SECRET` empty for now; step 5 fills them.

**2. Start it.**

```bash
docker compose up -d
```

Pocket ID comes up, and Traefik obtains its certificates. JIT-Pack does not start yet: until step 5 it restarts every few seconds with `config: JITPACK_OIDC_ISSUER, JITPACK_OIDC_CLIENT_ID, and JITPACK_OIDC_CLIENT_SECRET must be set together` in `docker compose logs app`. That is expected.

**3. Create your Pocket ID account.** Open `https://<AUTH_HOST>/`; a fresh install lands on **Set up Pocket ID**. Fill in your user name, and for the e-mail **enter a placeholder** such as `you@setup.invalid` — step 4 explains why. Click **Create admin account**, leave the feature switches off and click **Continue**, then add a passkey when asked.

**4. Turn on verified addresses, then enter your real one.**

- In Pocket ID, open **Configuration → Email**, switch on **Treat new addresses as verified** and save (Pocket ID asks you to confirm with your passkey).
- Open **My account → Profile**, replace the placeholder with your real address — the one in `JITPACK_ADMIN_EMAILS` — and save.

The reason: JIT-Pack grants the admin role only to an address the identity provider vouches for ([why](configuration.md#instance-admins)). Pocket ID never marks the account created at setup as verified, but with the setting on it does mark every address entered from then on, including your own changed one. Skip this and everything works except the [User administration](user-management.md) page, which you would not be allowed to open.

**5. Register JIT-Pack with Pocket ID.**

- Open **Clients → Add client**. Name: `JIT-Pack`. Client type: **Confidential**. As **Callback URL** enter `https://<JITPACK_HOST>/auth/callback`. Click **Create client**.
- Copy the **Client ID** and the **Client secret** into `.env` as `JITPACK_OIDC_CLIENT_ID` and `JITPACK_OIDC_CLIENT_SECRET`. The secret is shown only now.
- On the client's **Access** tab choose **All users** under **Who can sign in** and confirm **Allow all users**. A new client admits nobody until you do — signing in would end on *You are not allowed to access this service*.
- Back on the **General** tab, open **Advanced**, set **Refresh token inactivity timeout** under **Tokens** to `90` days and save. JIT-Pack keeps a device signed in for 90 days without use; with Pocket ID's default of 30, a phone left alone for a month would have to sign in again.

Then start JIT-Pack with the new values:

```bash
docker compose up -d
```

`docker compose logs app` now says `starting in multi-user mode oidc_broker=https://<AUTH_HOST>`.

**6. Sign in.** Open `https://<JITPACK_HOST>`, choose **Server** on the first-run screen, then **Sign in with SSO**. Pocket ID asks for your passkey and, the first time, whether JIT-Pack may see your name and e-mail. You land in the app as its admin.

**7. Add the household.** For each person:

- In Pocket ID, **Users → Add User** with their name and e-mail address.
- In the user's row menu choose **Login Code** and **Show Code**. It gives a one-time link, valid for an hour.
- Send them the link. Opened on their phone, it signs them in to Pocket ID and asks them to add a passkey. From then on they open `https://<JITPACK_HOST>` and sign in like you did.

Their JIT-Pack account appears with their first sign-in. From here, [Multi-user Setup](multi-user-setup.md#3-everyone-logs-in-once) continues with installing the app on phones, push notifications and sharing a trip.

### Back up Pocket ID too

JIT-Pack knows each person by the identity Pocket ID gave them. If the `pocket-id-data` volume is lost and the accounts are created again, Pocket ID hands out new identities, and JIT-Pack sees new people — the old accounts, with their trips and memberships, are no longer anyone's. Back up `pocket-id-data` alongside `data`.

### Upgrading Pocket ID from v2 to v3

Pocket ID 3 runs as user `65532` instead of `1000` and keeps a cache in `/app/cache`, which the compose file mounts as the `pocket-id-cache` volume. A `pocket-id-data` volume created by v2 is still owned by `1000`, so v3 stops with `isn't writable by user 65532:65532` until you hand it over once. New installs need nothing of this.

Run this in `deploy/multi-user-pocket-id`. `<project>` is the compose project name — the folder name, `multi-user-pocket-id`, unless you set another; `docker volume ls` shows it.

```bash
# 1. Stop, then back up both volumes. There is no way back to v2 without this.
docker compose down
docker run --rm -v <project>_pocket-id-data:/d:ro -v "$PWD":/b alpine tar czf /b/pocket-id-data-v2.tar.gz -C /d .
docker run --rm -v <project>_data:/d:ro -v "$PWD":/b alpine tar czf /b/jitpack-data.tar.gz -C /d .

# 2. Get the new compose file.
git pull

# 3. Hand the Pocket ID volume to the new user, then start.
docker run --rm -v <project>_pocket-id-data:/d alpine chown -R 65532:65532 /d
docker compose pull && docker compose up -d
```

Move the two archives somewhere safe: they hold your accounts and your trips. If you edited the compose file and `git pull` refuses, carry over the new `pocket-id` image line and the `pocket-id-cache` volume (both places) by hand.

Keep `POCKET_ID_ENCRYPTION_KEY` as it is. The first start upgrades the database and downloads Pocket ID's upgrade tool from GitHub, so it needs internet access; until it is done, Pocket ID answers *503* and JIT-Pack keeps retrying. Afterwards:

- Accounts, passkeys and the JIT-Pack client carry over, and devices stay signed in to JIT-Pack. Pocket ID's own web pages ask you to sign in again.
- Pocket ID 3 ignores letter case in e-mail addresses. If two accounts shared one that way, only one keeps it; search `docker compose logs pocket-id` for `share an email address` and give the other a new one.
- If other apps use this Pocket ID too, or you added Pocket ID settings of your own to the compose file, read Pocket ID's [upgrade guide](https://pocket-id.org/docs/setup/upgrade-to-v3) first: it changes plain `http://` callback URLs, several environment variables and the admin API.

**Going back to v2.**

1. Copy `pocket-id-data-v2.tar.gz` back into `deploy/multi-user-pocket-id`.
2. In `docker-compose.yml`, replace the `image:` line of `pocket-id` with the v2 one:

    ```yaml
    image: ghcr.io/pocket-id/pocket-id:v2.19.3@sha256:189e03bb73bb86d7108fe81cbe2237c408cff2176b14cd7a39cc12a2ee8b2762
    ```

3. Stop, restore the Pocket ID volume and start. The commands are chained: the volume is emptied only after the archive has been read in full, and Pocket ID starts only after the restore has succeeded.

    ```bash
    docker compose down &&
    docker run --rm -v <project>_pocket-id-data:/d -v "$PWD":/b:ro alpine sh -c 'tar tzf /b/pocket-id-data-v2.tar.gz >/dev/null && find /d -mindepth 1 -delete && tar xzf /b/pocket-id-data-v2.tar.gz -C /d' &&
    docker compose up -d
    ```

Anything changed in Pocket ID since the upgrade is lost.

### Why JIT-Pack is pointed at the host for Pocket ID

At startup JIT-Pack fetches `https://<AUTH_HOST>/.well-known/openid-configuration`, and the address must be the very one your browser uses. From inside a container, that name would normally lead out to the internet and back in through your router — which many home routers refuse. The compose file maps the name to the Docker host instead (`extra_hosts: <AUTH_HOST>:host-gateway`), so the request reaches your Traefik on this machine and gets the same certificate the browser sees. This needs Traefik to publish port 443 on the host, as it does in the usual setup.
