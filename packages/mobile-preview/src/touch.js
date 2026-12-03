window.installMobilePreviewTouch = send => {
  let active = null
  let nextId = 0x400000
  const now = () => performance.timeOrigin + performance.now()
  const point = p => p && [p.x, p.y].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)
  const cancel = reason => active?.finish(reason)
  window.addEventListener('pagehide', () => cancel('The mobile page closed.'))
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel('The mobile page became hidden.') })
  return message => {
    if (message.type === 'stop' || message.type === 'scene-updated' || message.type === 'visibility' && !message.visible) {
      cancel('The mobile preview stopped, paused or reloaded.')
      return false
    }
    if (message.type === 'touch-cancel') {
      if (message.requestId === active?.id) cancel('Touch cancelled.')
      return true
    }
    if (message.type !== 'touch') return false
    const { requestId, touches, durationMs } = message
    if (typeof requestId !== 'string' || requestId.length > 128) return true
    const fail = error => send({ type: 'touch-result', requestId, error })
    if (active) { fail('Another touch gesture is still running.'); return true }
    if (!Array.isArray(touches) || touches.length < 1 || touches.length > 2 ||
      touches.some(t => !point(t) || t.moveTo !== undefined && !point(t.moveTo)) ||
      !Number.isFinite(durationMs) || durationMs < 0 || durationMs > 5000) {
      fail('Invalid touch gesture.'); return true
    }
    const canvas = document.getElementById('canvas')
    if (!canvas || document.hidden) { fail('The mobile canvas must be visible.'); return true }
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) { fail('The mobile canvas has no visible area.'); return true }
    const ids = touches.map(() => ++nextId)
    let held = []
    let releaseTimer, moveTimer
    const startedAtMs = now()
    const dispatch = (type, current, changed) => canvas.dispatchEvent(new TouchEvent(type, {
      bubbles: true, cancelable: true, touches: current, targetTouches: current, changedTouches: changed
    }))
    const at = (p, i) => new Touch({ identifier: ids[i], target: canvas,
      clientX: rect.left + p.x * rect.width, clientY: rect.top + p.y * rect.height,
      pageX: window.scrollX + rect.left + p.x * rect.width, pageY: window.scrollY + rect.top + p.y * rect.height,
      radiusX: 1, radiusY: 1, force: 1 })
    const finish = error => {
      if (active?.id !== requestId) return
      clearTimeout(releaseTimer)
      clearTimeout(moveTimer)
      try { if (held.length) dispatch(error ? 'touchcancel' : 'touchend', [], held) }
      catch (failure) { error = String(failure) }
      finally { active = null }
      send({ type: 'touch-result', requestId, ...(error ? { error } : { startedAtMs, endedAtMs: now(), touches: touches.length }) })
    }
    active = { id: requestId, finish }
    try {
      canvas.focus()
      held = touches.map(at)
      dispatch('touchstart', held, held)
      if (active?.id !== requestId) return true
      if (touches.some(t => t.moveTo !== undefined) && durationMs > 0) moveTimer = setTimeout(() => {
        try { held = touches.map((t, i) => at(t.moveTo ?? t, i)); dispatch('touchmove', held, held) }
        catch (error) { finish(String(error)) }
      }, Math.min(32, durationMs / 2))
      releaseTimer = setTimeout(() => finish(), durationMs)
    } catch (error) { finish(String(error)) }
    return true
  }
}
