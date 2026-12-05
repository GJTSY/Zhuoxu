import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const port = process.env.CDP_PORT ?? '9222'
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const page = targets.find((target) => target.type === 'page')
if (!page) {
  console.error('No page target. Start Electron with --remote-debugging-port=9222 first.')
  process.exit(1)
}

const socket = new WebSocket(page.webSocketDebuggerUrl)
const timer = setTimeout(() => {
  console.error('Timed out waiting for Page.captureScreenshot')
  process.exit(1)
}, 10_000)

socket.addEventListener('open', () => {
  socket.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }))
})

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id !== 1) return
  clearTimeout(timer)
  const output = join(process.env.TEMP ?? '.', 'zhuoxu-ui.png')
  writeFileSync(output, Buffer.from(message.result.data, 'base64'))
  console.log(output)
  process.exit(0)
})

socket.addEventListener('error', (error) => {
  clearTimeout(timer)
  console.error(error)
  process.exit(1)
})
