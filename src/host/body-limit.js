/**
 * Shared bounded-body reading for the JSON POST gates.
 *
 * `for await (const chunk of req)` cannot bound a body safely: leaving the loop
 * (throw, break or return) calls the async iterator's `return()`, which destroys
 * the IncomingMessage and resets the socket before a 413 can be flushed — a real
 * browser then shows `Failed to fetch` instead of the refusal contract. The
 * event-based reader below pauses the stream at the cap and resolves `null`, so
 * the caller can answer first and hand the still-uploading request to the linger
 * drain instead of resetting the socket.
 */

/** How long the rest of an over-limit upload may linger after the refusal was written. */
export const LINGER_MS = 1000

/**
 * Collect a POST body, stopping at `maxBody` bytes without breaking the request.
 *
 * Resolves the buffered body, or `null` once the cap is crossed (the request is
 * left paused so the caller can write the 413 and then hand it to the linger
 * drain). Rejects with `signal.reason` on abort and with `cancelledError()` when
 * the connection closes before the body is complete; gates inject that factory
 * so each keeps its own cancellation contract (vision maps it to `cancelled`).
 */
export function readBody(req, signal, maxBody, cancelledError) {
  const cancelled = () => (typeof cancelledError === 'function' ? cancelledError() : new Error('request cancelled'))
  return new Promise((resolve, reject) => {
    const chunks = []
    let length = 0
    let settled = false
    const settle = (error, value) => {
      if (settled) return
      settled = true
      req.removeListener?.('data', onData)
      req.removeListener?.('end', onEnd)
      req.removeListener?.('error', onError)
      req.removeListener?.('aborted', onAborted)
      req.removeListener?.('close', onClose)
      signal?.removeEventListener?.('abort', onAbort)
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk) => {
      const buffer = Buffer.from(chunk)
      length += buffer.length
      if (length > maxBody) {
        req.pause?.()
        settle(null, null)
        // Still-unread upload bytes can error the request while the 413 flushes;
        // swallow that late error so it cannot surface as an unhandled 'error'.
        req.once?.('error', () => {})
        return
      }
      chunks.push(buffer)
    }
    const onEnd = () => settle(null, Buffer.concat(chunks))
    const onError = (error) => settle(error)
    const onAborted = () => settle(signal?.reason ?? cancelled())
    const onAbort = () => settle(signal?.reason ?? cancelled())
    // A connection that closes before the body is complete would otherwise wait
    // for the request timeout; fail it as a cancellation like the abort path.
    const onClose = () => { if (!req.complete) settle(signal?.reason ?? cancelled()) }
    if (signal?.aborted) {
      settle(signal.reason ?? cancelled())
      return
    }
    req.on('data', onData)
    req.once('end', onEnd)
    req.once('error', onError)
    req.once('aborted', onAborted)
    req.once?.('close', onClose)
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}

/**
 * Answer 413 and drain the rest of the upload instead of resetting the socket.
 *
 * Destroying the request while unread upload bytes are still inbound turns the
 * close into a TCP reset, and a late RST can discard the 413 that was already
 * written (the failure the /inspect gate fixed with the same pattern). The
 * response is flushed first; the request is reaped only once both the 413 and
 * the upload have finished, or the upload goes idle.
 */
export function lingerOverLimitRequest(req, res) {
  let uploadDone = req.complete === true || req.readableEnded === true
  let responseDone = false
  const cleanup = () => {
    req.removeListener?.('error', onError)
    req.removeListener?.('end', onEnd)
    req.removeListener?.('aborted', onAborted)
    res.removeListener?.('finish', onFinish)
  }
  const reap = () => {
    if (!uploadDone || !responseDone) return
    cleanup()
    req.destroy?.()
  }
  const onError = () => { uploadDone = true; reap() }
  const onEnd = () => { uploadDone = true; reap() }
  const onAborted = () => { uploadDone = true; reap() }
  const onFinish = () => { responseDone = true; reap() }
  req.once?.('error', onError)
  if (!uploadDone) {
    req.once?.('end', onEnd)
    req.once?.('aborted', onAborted)
  }
  if (typeof res.once === 'function') res.once('finish', onFinish)
  else responseDone = true
  // A client that never ends its upload must not pin the socket forever.
  if (!uploadDone) req.setTimeout?.(LINGER_MS, () => { cleanup(); req.destroy?.() })
  reap()
  req.resume?.()
}
