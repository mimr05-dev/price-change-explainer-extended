import type { H3Event } from 'h3'

// true only for a request made on this computer (not through a proxy)
export function isLocal(event: H3Event) {
  const addr = event.node.req.socket.remoteAddress || ''
  const fwd = event.node.req.headers['x-forwarded-for']
  return !fwd && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr)
}
