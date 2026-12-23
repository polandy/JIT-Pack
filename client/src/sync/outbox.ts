/**
 * Sync outbox — queues local mutations and drains via push+pull (P-2, G-5).
 *
 * "Online mode" is just "outbox drains fast." All mutations go through the
 * outbox even when online, keeping the write path uniform.
 *
 * The queue is **durable** (B2, NFR-4.1): every enqueued mutation is written
 * to IndexedDB through an `OutboxStore` and removed again when the server
 * acknowledges it, so a reload or an app kill on a phone with no wifi no
 * longer throws away unsent work. `restore()` replays what an earlier
 * session left behind, before the first pull.
 *
 * Replaying is safe because the server memoizes by `mutation_id`
 * (Sync-API P-5): a second push of the same id returns `duplicate` and
 * touches neither the row nor the change log. That, and not the HLC merge,
 * is what makes a replay a no-op — the mutations themselves carry absolute
 * field values, so even without the memo a replay would be idempotent, but
 * the memo is the guarantee the client relies on.
 */

import { subjectOf } from '@/auth/tokens'
import { SendWithheldError, type APIClient } from '@/sync/apiClient'
import type { Mutation, PullChange, PushResponse } from '@/api/types'
import type { HLCGenerator } from '@/sync/hlc'
import type { NowMs } from '@/lib/clock'
import { hasFurtherPage } from '@/sync/pullProtocol'
import {
  MAX_PUSH_BATCH,
  pullPartition,
  pushPartition,
  type PartitionRef,
  type PartitionType,
} from '@/sync/partition'
import type { OutboxOwner, OutboxStore, ParkedMutation, PartitionKey } from '@/sync/outboxStore'
import { ownership } from '@/sync/ownership'
import {
  changeKey,
  MASTER_KEY,
  partitionKey,
  partitionRef,
  rowKey,
  splitRowKey,
} from '@/sync/outboxKeys'
import { PARK_REASON } from '@/sync/parkReasons'
import { isRecordedRefusal, REJECTION_REASON } from '@/sync/rejectionReasons'
import { isCursorExpired, isPermanentRefusal } from '@/sync/syncErrors'
import type { ConflictReport, RejectionReport } from '@/sync/pushReports'
import { UnconfirmedChanges, type Verdict } from '@/sync/unconfirmedChanges'
import { UnmovedRecords } from '@/sync/unmovedRecords'
import { newId } from '@/lib/ids'

/** The outcome the push endpoint reports for a mutation it will never apply. */
const OUTCOME_REJECTED = 'rejected'
const OUTCOME_MERGED = 'merged'

/** The reason recorded when the server refused the envelope without words. */
const UNSPECIFIED_REJECTION = 'the server refused the change'

/** How far a partition's feed was read, and the rows that reading left live (ADR-112). */
export interface PartitionState {
  cursor: number
  held: string[]
}

/** What one drain has to remember across the chunks it pushes. */
interface DrainState {
  clockReset: boolean
}

/** Optional wiring: without a store the outbox behaves exactly as before. */
export interface SyncOutboxOptions {
  /** Where the queue is kept across sessions. Omitted → memory only. */
  store?: OutboxStore
  /** Called when a mutation is taken out of the queue for good. */
  onParked?: (entry: ParkedMutation) => void
  /**
   * Called after a push whose answer says the server dropped fields of this
   * device's changes (NFR-4.2a `merged`). The partition travels with the
   * count because it decides which of the two conflict logs the user is
   * being pointed at.
   */
  onConflicts?: (report: ConflictReport) => void
  /**
   * Called after a push the server refused mutations of. The repair itself
   * needs no caller — it arrives through the ordinary pull, or is applied
   * locally — so this exists only to say that it happened: a row that
   * changes back under the user's hands with nothing said is its own defect
   * (ADR-031).
   */
  onRejections?: (report: RejectionReport) => void
  /**
   * Called when the device starts or stops being able to keep the queue.
   * G-2 must not promise durability it does not have (NFR-4.11).
   */
  onDurabilityChanged?: (durable: boolean) => void
  /**
   * How many of this device's own edits are still on their way into the
   * queue's storage (FR-25.15). Deliberately narrower than the queue: a
   * mutation the server has taken is captured, and a drain rewriting the
   * queue is not an edit — so only `enqueue` moves this number.
   */
  onCaptureChanged?: (uncaptured: number) => void
  /** Who is sending now (C2): stamped on every queued mutation; one stamped otherwise is parked, never sent. */
  owner?: () => OutboxOwner
  /**
   * Called with the partition's new state after every pulled page; a replay is reported once, after its
   * drop (ADR-112). A discard waits for the answer: false says the state was not kept. Nothing to
   * answer means nothing is kept across sessions.
   */
  onPulled?: (partition: PartitionRef, state: PartitionState) => Promise<boolean> | undefined
  /** Injected clock — parked entries are stamped with it, never Date.now(). */
  now: NowMs
}

export class SyncOutbox {
  private queues = new Map<string, Mutation[]>()
  private cursors = new Map<string, number>()
  /** Per partition, the `table/id` of every row this session's pulls left live (ADR-110). */
  private held = new Map<string, Set<string>>()
  /** Per partition, the rows a replay from 0 has carried so far, kept until it reaches the end (ADR-110). */
  private replays = new Map<string, Set<string>>()
  /** The drain currently running for a partition, while one is (see `drain`). */
  private draining = new Map<string, Promise<void>>()
  /** The one follow-up drain already promised to callers that arrived too late. */
  private queuedDrain = new Map<string, Promise<void>>()
  private readonly client: APIClient
  private readonly hlc: HLCGenerator
  private readonly onChanges: (changes: PullChange[]) => void
  private readonly store: OutboxStore | null
  private readonly onParked?: (entry: ParkedMutation) => void
  private readonly onConflicts?: (report: ConflictReport) => void
  private readonly onRejections?: (report: RejectionReport) => void
  private readonly onDurabilityChanged?: (durable: boolean) => void
  private readonly onCaptureChanged?: (uncaptured: number) => void
  private readonly owner?: () => OutboxOwner
  private readonly onPulled?: SyncOutboxOptions['onPulled']
  private readonly now: NowMs
  private readonly unmoved = new UnmovedRecords()
  private readonly unconfirmed = new UnconfirmedChanges()
  /** Told of every park while an act watches for its own, beside `onParked`. */
  readonly parkWatchers = new Set<(entry: ParkedMutation) => void>()

  /** Whether the last attempt to write the queue to the device succeeded. */
  private durable = true
  /** How many mutations are parked — restored count plus this session's. */
  private parked = 0
  /** The reason of the most recent refusal, which is the one G-2 names. */
  private lastReason: string | null = null
  /** How often this session has parked, so an act can tell that one happened while it ran. */
  private parkEvents = 0
  /** Tail of the acts on parked changes, so a second one reads what the first left. */
  private acted: Promise<unknown> = Promise.resolve()
  /** Edits enqueued but not yet written to the device (FR-25.15). */
  private uncaptured = 0
  /** Whose each queued mutation is (C2); one without an entry may be anyone's. */
  private readonly owners = new WeakMap<Mutation, OutboxOwner>()
  /** Whether the last reading of the earlier sessions' queue failed. */
  private unread = false
  /** The reading under way, shared by callers that ask meanwhile. */
  private restoring: Promise<PartitionRef[]> | null = null
  /** What this session queued before the reading succeeded: stored too, but not left behind. Null afterwards. */
  private queuedBeforeRead: Set<string> | null = new Set()

  /**
   * Tail of the chain of storage writes issued so far. It exists so a test
   * and the e2e can await "the queue is on the device now" instead of
   * hoping — the same reason `IndexedDBPersistence` has `whenSettled`.
   */
  private persisted: Promise<void> = Promise.resolve()

  constructor(
    client: APIClient,
    hlc: HLCGenerator,
    onChanges: (changes: PullChange[]) => void,
    options: SyncOutboxOptions,
  ) {
    this.client = client
    this.hlc = hlc
    this.onChanges = onChanges
    this.store = options.store ?? null
    this.onParked = options.onParked
    this.onConflicts = options.onConflicts
    this.onRejections = options.onRejections
    this.onDurabilityChanged = options.onDurabilityChanged
    this.onCaptureChanged = options.onCaptureChanged
    this.owner = options.owner
    this.onPulled = options.onPulled
    this.now = options.now
  }

  /** Takes up a partition where a cached session left it (ADR-112). */
  seed(partition: PartitionRef, state: PartitionState): void {
    const key = partitionKey(partition.type, partition.id)
    this.cursors.set(key, state.cursor)
    this.held.set(key, new Set(state.held))
  }

  private reportPulled(key: PartitionKey): Promise<boolean> | undefined {
    return this.onPulled?.(partitionRef(key), {
      cursor: this.cursors.get(key) ?? 0,
      held: [...(this.held.get(key) ?? [])],
    })
  }

  enqueue(type: PartitionType, id: string | null, mutation: Mutation): void {
    const key = partitionKey(type, id)
    const queue = this.queues.get(key) ?? []
    queue.push(mutation)
    this.queues.set(key, queue)
    this.setUncaptured(this.uncaptured + 1)
    const owner = this.stamp(mutation)
    this.persist(() => this.store?.append(key, mutation, owner))
    // `persist` has just extended the chain, so its tail is this append.
    // A device with no store resolves at once, which is the honest answer:
    // there is nothing left for the edit to arrive in.
    void this.persisted.then(() => this.setUncaptured(this.uncaptured - 1))
  }

  /** Records that this session queued `mutation`, and for whom. */
  private stamp(mutation: Mutation): OutboxOwner | undefined {
    const owner = this.owner?.()
    if (owner) this.owners.set(mutation, owner)
    this.queuedBeforeRead?.add(mutation.mutation_id)
    return owner
  }

  private setUncaptured(next: number): void {
    this.uncaptured = next
    this.onCaptureChanged?.(next)
  }

  pendingCount(type: PartitionType, id: string | null): number {
    return this.queues.get(partitionKey(type, id))?.length ?? 0
  }

  /**
   * Resolves once every mutation queued for this partition so far has been
   * answered: it waits out the drain already running — its mutations stay
   * queued until the server acknowledges them, so the queue alone cannot say
   * they are on the wire — and drains only what that drain did not take.
   * What a push that refers to them waits on, without a second drain of the
   * same mutations. Rejects when that further drain does.
   */
  async whenSent(type: PartitionType, id: string | null): Promise<void> {
    // The running drain's failure is its starter's; what is left over is
    // what this caller answers for.
    await this.draining.get(partitionKey(type, id))?.catch(() => {})
    if (this.pendingCount(type, id) > 0) await this.drain(type, id)
  }

  totalPending(): number {
    let total = 0
    for (const q of this.queues.values()) {
      total += q.length
    }
    return total
  }

  /** How many mutations the server refused and this device kept as evidence. */
  parkedCount(): number {
    return this.parked
  }

  /**
   * Why the most recent parked mutation was refused (Sync-API §5), or null
   * when nothing has been refused. A count on its own tells the user that
   * something of theirs is gone but not what — and the row is usually still
   * on their screen, because the delete rendered optimistically.
   */
  lastParkedReason(): string | null {
    return this.lastReason
  }

  /** The parked mutations themselves, for the G-2 detail and the conflict log. */
  async loadParked(): Promise<ParkedMutation[]> {
    return this.unmoved.current((await this.store?.loadParked()) ?? [])
  }

  /** Whether this change still waits in its queue, under whatever mutation id. */
  isQueued({ partition, mutation }: ParkedMutation): boolean {
    const key = changeKey(mutation)
    return this.queues.get(partition)?.some((queued) => changeKey(queued) === key) ?? false
  }

  /** Whether this account may send a parked change: never another one's (C2). */
  canRequeue(entry: ParkedMutation): boolean {
    const current = this.owner?.()
    if (!current) return true
    // Unstamped, so it may be anyone's: only where there is no account to get wrong,
    // and never one that was set aside as somebody else's.
    if (!entry.owner) {
      return entry.reason !== PARK_REASON.otherAccount && current.subject === null
    }
    return ownership(entry.owner, current) === 'mine'
  }

  /**
   * Moves parked changes back to their queues and returns the partitions to
   * drain, the master feed first because a trip's rows refer to it. A change
   * keeps its mutation id unless the server is known to have recorded it: an
   * earlier push may have been applied with the answer lost, and only the old
   * id is recognised (P-5, see `isRecordedRefusal`).
   */
  requeue(mutationIds: string[]): Promise<PartitionRef[]> {
    return this.actOnParked(mutationIds, (entry) => {
      if (!this.canRequeue(entry)) return false
      const { partition } = entry
      const parkedId = entry.mutation.mutation_id
      const mutation = isRecordedRefusal(entry)
        ? { ...entry.mutation, mutation_id: newId() }
        : entry.mutation
      this.queues.set(partition, [...(this.queues.get(partition) ?? []), mutation])
      const owner = this.stamp(mutation)
      this.persist(() => this.unmoved.move(this.store, parkedId, partition, mutation, owner))
      return true
    })
  }

  /**
   * Drops parked changes for good and returns the partitions to drain: that
   * pull reads each from 0, so the server's rows replace what the discarded
   * changes painted, and a row only they had created goes (ADR-110's replay).
   */
  discard(mutationIds: string[]): Promise<PartitionRef[]> {
    return this.actOnParked(mutationIds, async (entry) => {
      const { partition, mutation } = entry
      // A running drain would move the cursor past the reset.
      while (this.draining.has(partition)) await this.draining.get(partition)!.catch(() => {})
      const held = this.held.get(partition) ?? new Set<string>()
      this.held.set(partition, held.add(rowKey(mutation)))
      this.cursors.set(partition, 0)
      this.replays.delete(partition)
      // The repair must outlive an app closed before the pull: the reset is saved
      // first, and the entry stays where it could not be.
      if ((await this.reportPulled(partition)) === false) return false
      this.persist(() => this.store?.discard([mutation.mutation_id]))
      return true
    })
  }

  /** Runs `act` over the named parked changes, oldest first, and recounts what stays. */
  private actOnParked(
    mutationIds: string[],
    act: (entry: ParkedMutation) => boolean | Promise<boolean>,
  ): Promise<PartitionRef[]> {
    const run = this.acted.then(async () => {
      const parkEvents = this.parkEvents
      await this.persisted
      const touched = new Set<PartitionKey>()
      const left: ParkedMutation[] = []
      for (const entry of await this.loadParked()) {
        if (mutationIds.includes(entry.mutation.mutation_id) && (await act(entry))) {
          touched.add(entry.partition)
          this.parked--
        } else {
          left.push(entry)
        }
      }
      // One parked meanwhile is newer than anything read above, and has set the reason itself.
      if (this.parkEvents === parkEvents) this.lastReason = left.at(-1)?.reason ?? null
      await this.persisted
      return [...touched]
        .sort((a, b) => Number(b === MASTER_KEY) - Number(a === MASTER_KEY))
        .map(partitionRef)
    })
    this.acted = run.catch(() => {})
    return run
  }

  /** Whether the queue is currently being kept on the device (NFR-4.1). */
  isDurable(): boolean {
    return this.durable && this.store !== null
  }

  /** Resolves once every storage write issued so far has settled. */
  whenPersisted(): Promise<void> {
    return this.persisted
  }

  /** Whether an earlier session's queue may still be on the device, unread: nothing then says all was sent. */
  isQueueUnread(): boolean {
    return this.unread
  }

  /**
   * restore rebuilds the in-memory queue from the device and reports which
   * partitions have work waiting, so the caller can drain them on boot
   * *before* the first pull. Without a store it is a no-op. A reading that
   * failed is remembered (`isQueueUnread`), and calling again retries it.
   */
  async restore(): Promise<PartitionRef[]> {
    if (!this.store) return []
    this.restoring ??= this.readQueue(this.store).finally(() => (this.restoring = null))
    return this.restoring
  }

  private async readQueue(store: OutboxStore): Promise<PartitionRef[]> {
    let pending
    let parked
    try {
      pending = await store.loadPending()
      parked = await store.loadParked()
    } catch {
      // A browser with IndexedDB switched off fails here, on the boot path.
      // Losing durability is a degradation; taking `connect()` down with it
      // would be an outage in a mode that otherwise works perfectly.
      this.setDurable(false)
      this.unread = true
      return []
    }
    this.unread = false
    // Not less than this session counted: a park the device refused is not in the reading.
    this.parked = Math.max(this.parked, parked.length)
    // Oldest first, so the reason to show is the tail's.
    this.lastReason = parked.at(-1)?.reason ?? this.lastReason
    const own = this.queuedBeforeRead
    this.queuedBeforeRead = null
    const current = this.owner?.()
    const leftBehind = new Map<PartitionKey, Mutation[]>()
    for (const { partition, mutation, owner } of pending) {
      if (own?.has(mutation.mutation_id)) continue
      const verdict = current && owner ? ownership(owner, current) : 'mine'
      if (verdict === 'unknown') continue
      if (verdict === 'foreign') {
        this.park(partition, mutation, PARK_REASON.otherAccount, { owner })
        continue
      }
      // An unstamped one goes with the account that takes it up, and no other after it.
      const taker = owner ?? (current?.subject ? current : undefined)
      if (taker) this.owners.set(mutation, taker)
      leftBehind.set(partition, [...(leftBehind.get(partition) ?? []), mutation])
    }
    for (const [partition, older] of leftBehind) {
      this.queues.set(partition, [...older, ...(this.queues.get(partition) ?? [])])
    }
    return [...leftBehind.keys()].map(partitionRef)
  }

  /**
   * Push pending mutations then pull canonical state — one drain per
   * partition at a time.
   *
   * Most callers do not await this: the WebSocket's `master.changed` handler
   * fires it and moves on, and so do the trip actions. Two of them landing on
   * top of each other pushed the same chunk twice and pulled the same pages
   * twice, which since the feed became a *paged* one costs the whole
   * partition rather than one request.
   *
   * A late caller waits for a **further** drain rather than being handed the
   * running one: a drain works through the snapshot of the queue it took when
   * it started, so handing back the running promise would report a mutation
   * enqueued since then as sent while it had never left the device. Every
   * caller that arrives during one drain shares that single follow-up.
   */
  drain(type: PartitionType, id: string | null): Promise<void> {
    const key = partitionKey(type, id)
    const running = this.draining.get(key)
    if (!running) {
      // `finally` and not `then`: a drain that fails must release the
      // partition, or one lost network moment would take it out of sync for
      // the rest of the session.
      // Nothing else can have registered a drain for this partition in the
      // meantime — that is what the map is for — so the entry this clears is
      // always this drain's own.
      const started = this.runDrain(type, id).finally(() => this.draining.delete(key))
      this.draining.set(key, started)
      return started
    }
    const promised = this.queuedDrain.get(key)
    if (promised) return promised
    // The running drain's failure belongs to whoever started it; this caller
    // gets the outcome of its own drain, which has not happened yet.
    const follow = running
      .catch(() => {})
      .then(() => {
        this.queuedDrain.delete(key)
        return this.drain(type, id)
      })
    this.queuedDrain.set(key, follow)
    return follow
  }

  private async runDrain(type: PartitionType, id: string | null): Promise<void> {
    const key = partitionKey(type, id)
    const partition: PartitionRef = { type, id }
    const queue = this.queues.get(key) ?? []
    this.unconfirmed.clear(key)

    if (queue.length > 0) {
      // The server caps a push at 200 mutations (Sync-API §9) — chunk
      // big batches (e.g. wizard-generated trips) instead of getting the
      // whole queue rejected. `queue` is the snapshot this drain works
      // through; the live queue is what gets shortened, so a mutation
      // enqueued mid-drain is neither pushed twice nor dropped.
      const drain: DrainState = { clockReset: false }
      for (let offset = 0; offset < queue.length; offset += MAX_PUSH_BATCH) {
        await this.pushChunk(key, partition, queue.slice(offset, offset + MAX_PUSH_BATCH), drain)
      }
    }

    // From the last cursor a *pull* returned — never from the push's
    // `pull_hint`, which names the seq that push just wrote and would step
    // over everything another device wrote in between. The cursor is an
    // exclusive lower bound (Sync-API §4) and only moves forward, so what it
    // steps over is never offered again. The hint says a pull is worth
    // making, which the drain does unconditionally.
    //
    // A page at a time until the server says there is no more: a partition is
    // routinely larger than one page — a decade of trips is — and taking only
    // the first one delivered a device a fraction of the instance while the
    // G-2 glyph read *synced*. Each page is applied and its cursor recorded
    // before the next is asked for, so a feed interrupted halfway keeps what
    // it already has rather than paying for it again (a replay excepted).
    // A 410 cursor_expired: replay from 0; a held row the replay lacks was deleted (ADR-110).
    // At most one replay is started per drain, so a server that keeps refusing cannot loop it.
    let replayStarted = false
    // A cursor at 0 under held rows was reset by a discard: the same replay.
    if (this.getCursor(type, id) === 0 && this.held.get(key)?.size && !this.replays.has(key)) {
      this.replays.set(key, new Set())
    }
    let hasMore = true
    while (hasMore) {
      const cursor = this.getCursor(type, id)
      let pullResp
      try {
        pullResp = await pullPartition(this.client, this.hlc, partition, cursor)
      } catch (err) {
        if (replayStarted || !isCursorExpired(err)) throw err
        replayStarted = true
        this.replays.set(key, new Set())
        this.cursors.set(key, 0)
        continue
      }

      const replay = this.replays.get(key)
      if (replay) for (const c of pullResp.changes) if (!c.deleted) replay.add(rowKey(c))
      this.deliver(key, pullResp.changes)
      this.settleUnconfirmed(key, this.unconfirmed.judge(key, pullResp.changes))

      this.cursors.set(key, pullResp.next_cursor)
      // A replay is reported only once its missed deletes are dropped: a session cut off inside it
      // must start from the old cursor again (ADR-112).
      if (!replay) this.reportPulled(key)
      // Progress, not the claim — the rule and its reason live in
      // pullProtocol.ts, which the command line's pull follows too.
      hasMore = hasFurtherPage(pullResp, cursor)
    }
    const replay = this.replays.get(key)
    if (replay) {
      this.replays.delete(key)
      this.dropMissedDeletes(key, replay)
      this.reportPulled(key)
    }
    this.settleUnconfirmed(key, this.unconfirmed.judgeRest(key, this.held.get(key)))
  }

  /** Never takes a change as applied that may not be: what the rows do not show is set aside (P-5). */
  private settleUnconfirmed(key: PartitionKey, { taken, open }: Verdict): void {
    if (taken.length > 0) this.forget(key, taken)
    for (const m of open) this.park(key, m, PARK_REASON.unconfirmed)
  }

  /** Pushes one chunk and settles every mutation of it that got an answer. */
  private async pushChunk(
    key: PartitionKey,
    partition: PartitionRef,
    candidates: Mutation[],
    drain: DrainState,
  ): Promise<void> {
    const chunk = this.setAsideForeign(key, candidates)
    if (chunk.length === 0) return
    let resp: PushResponse
    try {
      resp = await pushPartition(
        this.client,
        this.hlc,
        partition,
        chunk,
        (token) => !chunk.some(this.foreignNow(token)),
      )
    } catch (err) {
      // The login changed after the check above, and the server took nothing: check again.
      if (err instanceof SendWithheldError) {
        const mine = this.setAsideForeign(key, chunk)
        // None is foreign to the login now stored, so only the token was: they wait for the next drain.
        if (mine.length === chunk.length) throw err
        return this.pushChunk(key, partition, mine, drain)
      }
      if (!isPermanentRefusal(err)) throw err
      // The server has seen this envelope and will refuse it again.
      // Keeping it would take the whole partition hostage, so it is
      // parked — out of the queue, still on the device as evidence.
      for (const m of chunk) this.park(key, m, err.message, { wholeBatch: true })
      return
    }
    // Park before forgetting, not after: the two are separate storage
    // writes, and a device that died between them would have dropped a
    // refused mutation without leaving the evidence behind.
    const parked = this.parkRejected(key, chunk, resp)
    this.resetClockIfAhead(resp, drain)
    this.repairRejected(partition.type, partition.id, chunk, resp)
    this.reportConflicts(partition.type, partition.id, resp)
    // Drop what was pushed by id rather than by count: the chunk and
    // the live queue can have drifted apart while the request was open.
    const accepted = chunk.filter((m) => !parked.has(m.mutation_id))
    const live = this.queues.get(key) ?? []
    this.forget(key, this.unconfirmed.note(key, accepted, resp, live))
  }

  /** Tells another account's mutations from those the stored login, and the `token` going out, may send (C2). */
  private foreignNow(token: string | null = null): (mutation: Mutation) => boolean {
    const current = this.owner?.()
    const sender = current && { ...current, subject: subjectOf(token) }
    return (mutation) => {
      const stamp = this.owners.get(mutation)
      return [current, sender].some((who) => who && stamp && ownership(stamp, who) === 'foreign')
    }
  }

  /** Parks what another account queued before a login change, and returns the rest. */
  private setAsideForeign(key: PartitionKey, mutations: Mutation[]): Mutation[] {
    const isForeign = this.foreignNow()
    return mutations.filter((m) => {
      if (!isForeign(m)) return true
      this.park(key, m, PARK_REASON.otherAccount)
      return false
    })
  }

  /** Hands changes to the caller and keeps the partition's held rows in step. */
  private deliver(key: string, changes: PullChange[]): void {
    if (changes.length === 0) return
    const held = this.held.get(key) ?? new Set<string>()
    for (const c of changes) {
      if (c.deleted) held.delete(rowKey(c))
      else held.add(rowKey(c))
    }
    this.held.set(key, held)
    this.onChanges(changes)
  }

  /** Deletes every held row a replay from 0 no longer carries. */
  private dropMissedDeletes(key: string, replayed: Set<string>): void {
    const missed: PullChange[] = []
    for (const held of this.held.get(key) ?? []) {
      if (replayed.has(held)) continue
      const [table, id] = splitRowKey(held)
      missed.push({ seq: 0, table, id, deleted: true, row: null })
    }
    this.deliver(key, missed)
  }

  /** Removes pushed mutations from the live queue and from the device. */
  private forget(key: string, chunk: Mutation[]): void {
    const pushed = new Set(chunk.map((m) => m.mutation_id))
    const live = this.queues.get(key) ?? []
    this.queues.set(
      key,
      live.filter((m) => !pushed.has(m.mutation_id)),
    )
    this.persist(() => this.unmoved.forget(this.store, [...pushed]))
  }

  /**
   * Tells the caller how many fields this push lost. A `merged` mutation
   * *did* apply — it is forgotten like any other, never parked — so without
   * this the whole outcome was indistinguishable from `applied` and the
   * user was never told an edit of theirs had been overwritten.
   */
  private reportConflicts(type: PartitionType, id: string | null, resp: PushResponse): void {
    if (!this.onConflicts) return
    let count = 0
    for (const result of resp.results) {
      if (result.outcome === OUTCOME_MERGED) count += result.conflicts?.length ?? 0
    }
    if (count > 0) this.onConflicts({ count, type, id })
  }

  /**
   * A `clock_ahead` refusal means this device's date was ahead, and the generator
   * would keep stamping from it after the date is corrected. Once per drain, so
   * a later chunk cannot rewind over stamps handed out since the first.
   */
  private resetClockIfAhead(resp: PushResponse, drain: DrainState): void {
    if (drain.clockReset) return
    if (!resp.results.some((r) => r.error === REJECTION_REASON.clockAhead)) return
    drain.clockReset = true
    this.hlc.resetToWallClock()
  }

  /**
   * Closes the divergence a refusal leaves behind (ADR-031), and says that
   * it happened.
   *
   * The server repairs what it can: it re-logs the row it refused, so the
   * pull this drain makes next carries the truth and replaces the optimistic
   * copy. The one refusal it cannot re-log is `out_of_scope` — the row
   * belongs to another trip, and an entry for it in this partition would
   * hand over a foreign row's snapshot (P-3). That one is repaired here,
   * with what the client already knows: a row this partition may not touch
   * is a row this partition must not keep.
   */
  private repairRejected(
    type: PartitionType,
    id: string | null,
    chunk: Mutation[],
    resp: PushResponse,
  ): void {
    const refused = new Map(
      resp.results.filter((r) => r.outcome === OUTCOME_REJECTED).map((r) => [r.mutation_id, r]),
    )
    if (refused.size === 0) return

    const dropped: PullChange[] = []
    let last = UNSPECIFIED_REJECTION
    for (const mutation of chunk) {
      const result = refused.get(mutation.mutation_id)
      if (!result) continue
      last = result.error ?? UNSPECIFIED_REJECTION
      if (result.error === REJECTION_REASON.outOfScope) {
        dropped.push({ seq: 0, table: mutation.table, id: mutation.id, deleted: true, row: null })
      }
    }
    this.deliver(partitionKey(type, id), dropped)
    this.onRejections?.({ count: refused.size, reason: last, type, id })
  }

  /**
   * Parks every mutation the push response reports as rejected (§9) and
   * reports which ids those were, so the caller does not also delete them.
   */
  private parkRejected(key: string, chunk: Mutation[], resp: PushResponse): Set<string> {
    const rejected = new Map(
      resp.results.filter((r) => r.outcome === OUTCOME_REJECTED).map((r) => [r.mutation_id, r]),
    )
    const parked = new Set<string>()
    if (rejected.size === 0) return parked
    for (const mutation of chunk) {
      const result = rejected.get(mutation.mutation_id)
      if (!result) continue
      this.park(key, mutation, result.error ?? UNSPECIFIED_REJECTION, { wholeBatch: false })
      parked.add(mutation.mutation_id)
    }
    return parked
  }

  /**
   * Takes one mutation out of the queue for good. The storage write moves it
   * from the pending store to the parked one in a single transaction, so it
   * is never in both and never in neither. The owner is the one who queued it,
   * who need not be the one logged in now.
   */
  private park(
    key: string,
    mutation: Mutation,
    reason: string,
    more: Pick<ParkedMutation, 'owner' | 'wholeBatch'> = {},
  ): void {
    const owner = more.owner ?? this.owners.get(mutation) ?? this.owner?.()
    const live = this.queues.get(key) ?? []
    this.queues.set(
      key,
      live.filter((m) => m.mutation_id !== mutation.mutation_id),
    )
    const entry: ParkedMutation = {
      partition: key,
      mutation,
      reason,
      at: this.now(),
      ...more,
      ...(owner && { owner }),
    }
    this.parked++
    this.parkEvents++
    this.lastReason = reason
    this.persist(() => this.unmoved.park(this.store, entry))
    this.onParked?.(entry)
    this.parkWatchers.forEach((told) => told(entry))
  }

  /**
   * Runs one storage write on the chain, and turns its outcome into the
   * durability signal G-2 reads. A refused write (quota, an aborted
   * transaction) never loses the mutation — it stays in memory and is still
   * pushed; what is lost is the promise that it would survive a reload, and
   * that is what gets announced.
   */
  private persist(write: () => Promise<void> | undefined): void {
    this.persisted = this.persisted.then(async () => {
      if (!this.store) return
      try {
        await write()
        this.setDurable(true)
      } catch {
        this.setDurable(false)
      }
    })
  }

  private setDurable(next: boolean): void {
    if (this.durable === next) return
    this.durable = next
    this.onDurabilityChanged?.(next)
  }

  /** The last `next_cursor` a pull of this partition returned; 0 until one has. */
  getCursor(type: PartitionType, id: string | null): number {
    return this.cursors.get(partitionKey(type, id)) ?? 0
  }
}
