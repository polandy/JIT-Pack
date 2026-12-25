// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  APIClient,
  APIRequestError,
  NoAnswerError,
  REQUEST_TIMEOUT_MS,
  SendWithheldError,
  serverDidNotAnswer,
} from '../apiClient'
import { AUTH_EXPIRED_EVENT } from '@/auth/refresh'
import { saveTokens, loadTokens } from '@/auth/tokens'
import { fixedClock } from '@/__tests__/fixedClock'
import { installHarness } from '@/__tests__/harness'

describe('APIClient', () => {
  let fetchSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchSpy = installHarness().fetch
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sends GET requests with auth header', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    const client = new APIClient('http://localhost:8080', () => 'test-jwt', { now: fixedClock })
    const result = await client.get('/api/v1/health')
    expect(result).toEqual({ ok: true })
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:8080/api/v1/health',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer test-jwt' }),
      }),
    )
  })

  it('sends POST with JSON body', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })
    const body = { mutations: [] }
    await client.post('/api/v1/trips/t1/sync', body)
    const call = fetchSpy.mock.calls[0]!
    expect(call[1].method).toBe('POST')
    expect(call[1].body).toBe(JSON.stringify(body))
    expect(call[1].headers['Content-Type']).toBe('application/json')
  })

  it('throws APIRequestError on non-2xx response', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'forbidden', message: 'nope' } }), {
        status: 403,
      }),
    )
    const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })
    await expect(client.get('/api/v1/foo')).rejects.toThrow(APIRequestError)

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'forbidden', message: 'nope' } }), {
        status: 403,
      }),
    )
    const err: APIRequestError = await client.get('/api/v1/foo').then(
      () => {
        throw new Error('expected the request to reject')
      },
      (e) => e as APIRequestError,
    )
    expect(err).toBeInstanceOf(APIRequestError)
    expect(err.status).toBe(403)
    expect(err.apiError?.code).toBe('forbidden')
  })

  it('omits auth header when token is null', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }))
    const client = new APIClient('http://localhost:8080', () => null, { now: fixedClock })
    await client.get('/api/v1/health')
    const headers = fetchSpy.mock.calls[0]![1].headers
    expect(headers.Authorization).toBeUndefined()
  })

  it('appends query params to GET', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }))
    const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })
    await client.get('/api/v1/trips/t1/sync', { cursor: '42', limit: '100' })
    expect(fetchSpy.mock.calls[0]![0]).toBe(
      'http://localhost:8080/api/v1/trips/t1/sync?cursor=42&limit=100',
    )
  })

  it('awaits an async token provider', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }))
    const client = new APIClient('http://localhost:8080', async () => 'async-jwt', {
      now: fixedClock,
    })
    await client.get('/api/v1/health')
    expect(fetchSpy.mock.calls[0]![1].headers.Authorization).toBe('Bearer async-jwt')
  })

  it('retries once with a fresh token after a 401', async () => {
    fetchSpy
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    const onUnauthorized = vi.fn().mockResolvedValue('fresh-jwt')
    const client = new APIClient('http://localhost:8080', () => 'stale-jwt', {
      onUnauthorized,
      now: fixedClock,
    })

    const result = await client.get('/api/v1/master/sync')

    expect(result).toEqual({ ok: true })
    expect(onUnauthorized).toHaveBeenCalledOnce()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[1]![1].headers.Authorization).toBe('Bearer fresh-jwt')
  })

  it('throws the 401 when the refresh yields no token', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 401 }))
    const onUnauthorized = vi.fn().mockResolvedValue(null)
    const client = new APIClient('http://localhost:8080', () => 'stale-jwt', {
      onUnauthorized,
      now: fixedClock,
    })

    await expect(client.get('/api/v1/master/sync')).rejects.toMatchObject({ status: 401 })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('does not retry more than once on repeated 401s', async () => {
    fetchSpy
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
    const onUnauthorized = vi.fn().mockResolvedValue('still-rejected')
    const client = new APIClient('http://localhost:8080', () => 'stale-jwt', {
      onUnauthorized,
      now: fixedClock,
    })

    await expect(client.get('/api/v1/master/sync')).rejects.toMatchObject({ status: 401 })
    expect(onUnauthorized).toHaveBeenCalledOnce()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('throws 401 without a refresh hook (single-user servers)', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 401 }))
    const client = new APIClient('http://localhost:8080', () => null, { now: fixedClock })
    await expect(client.get('/api/v1/health')).rejects.toMatchObject({ status: 401 })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  /**
   * FR-19.6. The device on the family instance showed nothing but *offline*
   * while the server was healthy and held the data, and nobody — not the
   * person holding it, not the maintainer reading an instance that keeps no
   * request log — could tell a 401 from a 500 from a dead radio.
   */
  describe("a page's own account (C2)", () => {
    const ok = () => new Response(JSON.stringify({ ok: true }), { status: 200 })
    const onlyAlice = (token: string | null) => token !== 'bob-jwt'

    it("pulls and pushes nothing with another account's token", async () => {
      const client = new APIClient('http://x', () => 'bob-jwt', {
        now: fixedClock,
        maySend: onlyAlice,
      })

      await expect(client.get('/api/v1/master/sync')).rejects.toThrow(SendWithheldError)
      await expect(client.post('/api/v1/master/sync', { mutations: [] })).rejects.toThrow(
        SendWithheldError,
      )
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('sends no retry with the token a refresh after a 401 handed out for another account', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('', { status: 401 }))
      const client = new APIClient('http://x', () => 'alice-jwt', {
        now: fixedClock,
        maySend: onlyAlice,
        onUnauthorized: async () => 'bob-jwt',
      })

      await expect(client.get('/api/v1/master/sync')).rejects.toThrow(SendWithheldError)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })

    it("sends as before with the page's own account, and asks the caller's check as well", async () => {
      fetchSpy.mockResolvedValue(ok())
      const client = new APIClient('http://x', () => 'alice-jwt', {
        now: fixedClock,
        maySend: onlyAlice,
      })

      await expect(client.get('/api/v1/master/sync')).resolves.toEqual({ ok: true })
      await expect(client.post('/api/v1/master/sync', {}, () => false)).rejects.toThrow(
        SendWithheldError,
      )
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('a request that never answers (C-2)', () => {
    /** A fetch that hangs until its signal aborts, as a stalled radio does. */
    function hangUntilAborted() {
      fetchSpy.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            if (init.signal?.aborted) reject(init.signal.reason)
            init.signal?.addEventListener('abort', () => reject(init.signal!.reason))
          }),
      )
    }

    afterEach(() => {
      vi.useRealTimers()
    })

    it('gives up after the request timeout and reports it like a dead radio', async () => {
      vi.useFakeTimers()
      hangUntilAborted()
      const failures: unknown[] = []
      const client = new APIClient('http://localhost:8080', () => 'jwt', {
        onFailure: (f) => failures.push(f),
        now: () => 7,
      })

      const outcome = client.get('/api/v1/trips').then(
        () => 'resolved',
        (err: unknown) => (err instanceof NoAnswerError ? 'no answer' : 'rejected'),
      )
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1)
      expect(failures).toEqual([])
      await vi.advanceTimersByTimeAsync(1)

      expect(await outcome).toBe('no answer')
      expect(failures).toEqual([{ method: 'GET', path: '/api/v1/trips', status: null, at: 7 }])
    })

    it('does not time out a request that answered', async () => {
      vi.useFakeTimers()
      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })

      expect(await client.get('/api/v1/trips')).toEqual({ ok: true })
      expect(vi.getTimerCount()).toBe(0)
    })

    it('still honours the caller signal when one is given', async () => {
      hangUntilAborted()
      const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })
      const caller = new AbortController()

      const outcome = client.get('/api/v1/trips', undefined, caller.signal)
      caller.abort(new Error('caller gave up'))

      await expect(outcome).rejects.toThrow('caller gave up')
      await expect(outcome).rejects.not.toBeInstanceOf(NoAnswerError)
    })
  })

  describe('reporting the request that failed', () => {
    /** The instant every failure case is stamped with. */
    const AT = 1_757_000_000_000

    it('reports the status and the path of a failed request', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(null, { status: 500 }))
      const failures: unknown[] = []
      const client = new APIClient('http://localhost:8080', () => 'jwt', {
        onFailure: (f) => failures.push(f),
        now: () => AT,
      })

      await expect(client.post('/api/v1/master/sync', {})).rejects.toBeDefined()

      expect(failures).toEqual([
        { method: 'POST', path: '/api/v1/master/sync', status: 500, at: AT },
      ])
    })

    it('reports a request that never arrived with no status at all', async () => {
      fetchSpy.mockRejectedValueOnce(new TypeError('Load failed'))
      const failures: unknown[] = []
      const client = new APIClient('http://localhost:8080', () => 'jwt', {
        onFailure: (f) => failures.push(f),
        now: () => AT,
      })

      await expect(client.get('/api/v1/trips', { since: '3002' })).rejects.toBeInstanceOf(
        NoAnswerError,
      )

      expect(failures).toEqual([
        { method: 'GET', path: '/api/v1/trips?since=3002', status: null, at: AT },
      ])
    })

    it('reports nothing for a 401 the refresh repaired — a renewed session was never a failure', async () => {
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      const failures: unknown[] = []
      const client = new APIClient('http://localhost:8080', () => 'stale-jwt', {
        onUnauthorized: () => Promise.resolve('fresh-jwt'),
        onFailure: (f) => failures.push(f),
        now: fixedClock,
      })

      // The positive signal the absence is asserted against: the retry ran
      // and answered, so the 401 really did pass through this path.
      expect(await client.get('/api/v1/master/sync')).toEqual({ ok: true })
      expect(fetchSpy).toHaveBeenCalledTimes(2)
      expect(failures).toEqual([])
    })

    it('reports the 401 once the retry has failed too', async () => {
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
      const failures: unknown[] = []
      const client = new APIClient('http://localhost:8080', () => 'stale-jwt', {
        onUnauthorized: () => Promise.resolve('still-rejected'),
        onFailure: (f) => failures.push(f),
        now: () => AT,
      })

      await expect(client.get('/api/v1/master/sync')).rejects.toMatchObject({ status: 401 })

      expect(failures).toEqual([
        { method: 'GET', path: '/api/v1/master/sync', status: 401, at: AT },
      ])
    })

    it('reports a failed binary upload too — every request goes through one place', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(null, { status: 413 }))
      const failures: unknown[] = []
      const client = new APIClient('http://localhost:8080', () => 'jwt', {
        onFailure: (f) => failures.push(f),
        now: () => AT,
      })

      await expect(
        client.putRaw('/api/v1/me/avatar', new Blob(['x']), 'image/jpeg'),
      ).rejects.toBeDefined()

      expect(failures).toEqual([{ method: 'PUT', path: '/api/v1/me/avatar', status: 413, at: AT }])
    })
  })

  it('retries blob downloads after a 401 (M17 exports)', async () => {
    fetchSpy
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response('data', { status: 200 }))
    const onUnauthorized = vi.fn().mockResolvedValue('fresh-jwt')
    const client = new APIClient('http://localhost:8080', () => 'stale-jwt', {
      onUnauthorized,
      now: fixedClock,
    })

    const blob = await client.getBlob('/api/v1/me/export.json')

    expect(await blob.text()).toBe('data')
    expect(fetchSpy.mock.calls[1]![1].headers.Authorization).toBe('Bearer fresh-jwt')
  })

  /**
   * FR-23.3, the client half. A deactivated account keeps tokens that still
   * look valid in localStorage, so nothing expires them: without this branch
   * every request 403s and the app is indistinguishable from an offline one.
   *
   * The failure path is the load-bearing one — a 403 is also how the server
   * refuses a non-admin the M20 endpoints, and ending *that* session would
   * be a worse defect than the one being fixed (E2E-M20-05 drives it).
   */
  describe('a 403 that ends the session, and the ones that must not', () => {
    function forbidden(code: string): Response {
      return new Response(JSON.stringify({ error: { code, message: 'nope' } }), { status: 403 })
    }

    function armed(): { expired: () => boolean; dispose: () => void } {
      let fired = false
      const onExpired = () => {
        fired = true
      }
      window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
      saveTokens({ access_token: 'a', refresh_token: 'r', expires_in: 300 }, fixedClock)
      return {
        expired: () => fired,
        dispose: () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired),
      }
    }

    it('ends the session on account_deactivated', async () => {
      const watch = armed()
      fetchSpy.mockResolvedValueOnce(forbidden('account_deactivated'))
      const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })

      await expect(client.get('/api/v1/trips')).rejects.toThrow(APIRequestError)

      expect(watch.expired()).toBe(true)
      expect(loadTokens()).toBeNull()
      watch.dispose()
    })

    it('leaves the session alone on any other 403', async () => {
      const watch = armed()
      fetchSpy.mockResolvedValueOnce(forbidden('forbidden'))
      const client = new APIClient('http://localhost:8080', () => 'jwt', { now: fixedClock })

      await expect(client.get('/api/v1/admin/users')).rejects.toThrow(APIRequestError)

      expect(watch.expired()).toBe(false)
      expect(loadTokens()).not.toBeNull()
      watch.dispose()
    })
  })
})

describe('serverDidNotAnswer (U1)', () => {
  it('counts a request that never got a response', () => {
    expect(serverDidNotAnswer(new NoAnswerError(new TypeError('Failed to fetch')))).toBe(true)
    expect(serverDidNotAnswer(new TypeError('Failed to fetch'))).toBe(true)
    expect(serverDidNotAnswer(new DOMException('Request timed out', 'TimeoutError'))).toBe(true)
  })

  it('counts a server error a proxy answers with in place of the instance', () => {
    expect(serverDidNotAnswer(new APIRequestError(502, null))).toBe(true)
  })

  it('does not count a refusal, which a reachable server sent', () => {
    expect(serverDidNotAnswer(new APIRequestError(401, null))).toBe(false)
    expect(serverDidNotAnswer(new APIRequestError(404, null))).toBe(false)
  })
})
