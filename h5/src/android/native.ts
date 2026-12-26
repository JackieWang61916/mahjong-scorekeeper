// A port handed to the app's top-level document by MainActivity. Never silently
// write back to the legacy web archive if the Android channel is unavailable.
export const onDevice = typeof window !== 'undefined' &&
  window.location.origin === 'https://appassets.androidplatform.net'

type Request = { op: string; [field: string]: unknown }
export type FileRequest = (request: Request) => Promise<unknown>

let sequence = 0
let channel: MessagePort | undefined
const replies = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
const connected = new Promise<MessagePort>(resolve => {
  if (!onDevice) return
  window.addEventListener('message', event => {
    if (event.data !== 'mcr.files.v1' || event.ports.length !== 1) return
    const next = event.ports[0]
    channel?.close()
    for (const callback of replies.values()) callback.reject(new Error('Document closed'))
    replies.clear()
    channel = next
    next.onmessage = ({ data }) => {
      const message = JSON.parse(data)
      const callback = replies.get(message.seq)
      if (!callback) return
      replies.delete(message.seq)
      if (message.ok) callback.resolve(message.value)
      else callback.reject(new Error('Android file operation failed'))
    }
    resolve(next)
  })
})

async function port(): Promise<MessagePort> {
  if (!onDevice) throw new Error('Android file service unavailable')
  if (channel) return channel
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Android file service did not connect')), 15000)
  })
  try {
    return await Promise.race([connected, timeout])
  } finally {
    clearTimeout(timer)
  }
}

export const requestFile: FileRequest = async request => {
  const target = await port()
  const seq = ++sequence
  return new Promise((resolve, reject) => {
    replies.set(seq, { resolve, reject })
    try {
      target.postMessage(JSON.stringify({ ...request, seq }))
    } catch (error) {
      replies.delete(seq)
      reject(error)
    }
  })
}
