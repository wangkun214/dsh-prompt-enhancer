import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { apply, buildUserPrompt, cleanOutput } from '../index.js'

function fakeReq(method, url, body) {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  if (body !== undefined) {
    queueMicrotask(() => {
      req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
      req.emit('end')
    })
  }
  return req
}

function fakeRes() {
  const res = new EventEmitter()
  res.headers = {}
  res.status = 0
  res.body = ''
  res.writableEnded = false
  res.destroyed = false
  res.writeHead = (status, headers) => {
    res.status = status
    res.headers = headers
  }
  res.end = (chunk) => {
    res.body += chunk ?? ''
    res.writableEnded = true
    queueMicrotask(() => res.emit('close'))
  }
  return res
}

function setup({ selection, fallback, chunks, llmThrows, noLlm = false } = {}) {
  let handler
  let unloaded
  const calls = []
  const ctx = {
    logger: { info() {}, warn() {} },
    inject(_deps, cb) {
      cb({
        effect(fn) {
          const dispose = fn()
          if (typeof dispose === 'function') unloaded = dispose
        },
        webServer: {
          register(route) {
            handler = route.handler
            return () => {
              handler = undefined
            }
          },
        },
      })
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') unloaded = dispose
    },
    get(name) {
      if (noLlm) return undefined
      if (name === 'agents') return { get: () => ({ model: { current: () => selection } }) }
      if (name === 'agentDefaultModel') return { currentSelection: () => fallback }
      if (name === 'llm') {
        return {
          async prepareCall(config, signal) {
            calls.push(config)
            return {
              config,
              async *stream() {
                if (llmThrows) throw llmThrows
                if (signal?.aborted) throw new Error('aborted')
                for (const chunk of chunks ?? []) yield chunk
              },
            }
          },
        }
      }
      return undefined
    },
  }
  apply(ctx)
  const call = async (req) => {
    const res = fakeRes()
    await handler(req, res)
    return res
  }
  return { call, calls, wasUnloaded: () => unloaded, getHandler: () => handler }
}

function textChunks(text) {
  return [
    { type: 'text-delta', text },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

test('cleanOutput strips a whole-fence wrapper only', () => {
  assert.equal(cleanOutput('```markdown\nhello\n```'), 'hello')
  assert.equal(cleanOutput('  plain text  '), 'plain text')
  assert.equal(cleanOutput('```js\nconst a = 1\n```\ntrailing'), '```js\nconst a = 1\n```\ntrailing')
  assert.equal(cleanOutput(''), '')
})

test('buildUserPrompt keeps the draft verbatim inside the wrapper', () => {
  const draft = '修 bug:\n```js\nconst a = 1\n```'
  const prompt = buildUserPrompt(draft)
  assert.ok(prompt.includes('<draft>\n' + draft + '\n</draft>'))
})

test('status route answers without a model', async () => {
  const { call } = setup()
  const res = await call(fakeReq('GET', '/dsh-prompt-enhancer/status'))
  assert.equal(res.status, 200)
  assert.deepEqual(JSON.parse(res.body), { ok: true, version: 1 })
})

test('enhance uses the session model and returns the cleaned text', async () => {
  const seen = {}
  const ctx = {
    logger: {},
    inject(_d, cb) {
      cb({
        effect(fn) {
          fn()
        },
        webServer: {
          register(route) {
            seen.handler = route.handler
          },
        },
      })
    },
    effect() {},
    get(name) {
      if (name === 'agents') return { get: () => ({ model: { current: () => ({ provider: 'deepseek', model: 'chat' }) } }) }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fallback', model: 'm0' }) }
      if (name === 'llm') {
        return {
          async prepareCall(config) {
            seen.config = config
            return {
              config,
              async *stream() {
                yield { type: 'text-delta', text: '```\n' }
                yield { type: 'text-delta', text: '请修复 A 并给出测试。' }
                yield { type: 'text-delta', text: '\n```' }
                yield { type: 'finish', reason: { kind: 'stop' } }
              },
            }
          },
        }
      }
      return undefined
    },
  }
  apply(ctx)
  const res = fakeRes()
  await seen.handler(fakeReq('POST', '/dsh-prompt-enhancer/enhance', { sessionId: 'session-x', text: '修 A' }), res)
  const data = JSON.parse(res.body)
  assert.equal(data.ok, true)
  assert.equal(data.text, '请修复 A 并给出测试。')
  assert.deepEqual(data.model, { provider: 'deepseek', model: 'chat' })
  assert.deepEqual(seen.config, { provider: 'deepseek', model: 'chat' })
})

test('falls back to the default model when the session has no selection', async () => {
  let used
  const seenCalls = []
  const ctx = {
    logger: {},
    inject(_d, cb) {
      cb({
        effect(fn) {
          fn()
        },
        webServer: {
          register(route) {
            used = route.handler
          },
        },
      })
    },
    effect() {},
    get(name) {
      if (name === 'agents') return { get: () => ({ model: { current: () => undefined } }) }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'p', model: 'default-m' }) }
      if (name === 'llm') {
        return {
          async prepareCall(config, signal) {
            used = config
            seenCalls.push(config)
            return { config, async *stream() { if (signal?.aborted) throw new Error('aborted'); yield { type: 'text-delta', text: 'ok' } } }
          },
        }
      }
      return undefined
    },
  }
  apply(ctx)
  const res = fakeRes()
  const original = used
  await original(fakeReq('POST', '/dsh-prompt-enhancer/enhance', { text: 'hi' }), res)
  assert.equal(JSON.parse(res.body).ok, true)
  assert.deepEqual(seenCalls.at(-1), { provider: 'p', model: 'default-m' })
})

test('rejects empty drafts and reports missing services', async () => {
  const { call } = setup()
  const empty = await call(fakeReq('POST', '/dsh-prompt-enhancer/enhance', { text: '   ' }))
  assert.equal(empty.status, 400)
  assert.equal(JSON.parse(empty.body).error, 'empty-draft')

  const noLlm = setup({ noLlm: true })
  const unavailable = await noLlm.call(fakeReq('POST', '/dsh-prompt-enhancer/enhance', { text: 'hi' }))
  assert.equal(unavailable.status, 503)
  assert.equal(JSON.parse(unavailable.body).error, 'llm-unavailable')

  const noModel = await call(fakeReq('POST', '/dsh-prompt-enhancer/enhance', { text: 'hi' }))
  assert.equal(noModel.status, 409)
  assert.equal(JSON.parse(noModel.body).error, 'no-model')
})

test('model errors and unknown routes are reported cleanly', async () => {
  const { call } = setup({ selection: { provider: 'p', model: 'm' }, llmThrows: new Error('boom') })
  const failed = await call(fakeReq('POST', '/dsh-prompt-enhancer/enhance', { sessionId: 's1', text: 'hi' }))
  assert.equal(failed.status, 502)
  assert.equal(JSON.parse(failed.body).error, 'model-failed')

  const missing = await call(fakeReq('GET', '/dsh-prompt-enhancer/nope'))
  assert.equal(missing.status, 404)
  assert.equal(JSON.parse(missing.body).error, 'not-found')
})
