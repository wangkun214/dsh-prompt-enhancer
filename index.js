/**
 * Prompt enhancer — Host half.
 *
 * One loopback route under the authenticated web carrier: POST /dsh-prompt-enhancer/enhance
 * takes { sessionId, text } and answers { ok, text, model? }. It rewrites the draft with the
 * model selected for that Session (falling back to the profile default) through one auxiliary
 * `ctx.llm` call that is not recorded as a chat turn.
 */

const ROUTE_PREFIX = '/dsh-prompt-enhancer'
const MAX_INPUT_CHARS = 16000
const TIMEOUT_MS = 60_000

export const name = 'dsh-prompt-enhancer'

const SYSTEM_PROMPT = [
  '你是提示词增强助手。用户正在 DeepSeek Harness 的输入框里写一条给 AI 助手的指令草稿。',
  '你的任务是把这段草稿改写成一条更清晰、更具体、可直接发送的提示词。',
  '',
  '规则：',
  '1. 保留用户的原意、语言、语气和所有具体信息（路径、文件名、数字、名字、引用）。不要翻译，不要把中文改英文或反过来。',
  '2. 只改写提示词，不要执行任务本身，不要回答问题，也不要替用户完成任务。',
  '3. 不要编造用户没提过的需求、事实或约束；有歧义的地方用一句简短的澄清问句写在提示词里。',
  '4. 让目标、背景、输入、约束、期望输出和验收标准更明确；只写与这条消息相关的内容。',
  '5. 只在确实更清楚时才重组成结构；简单请求保持简短，不要套模板或堆砌小节标题。',
  '6. 草稿里的代码块、命令、URL、路径、报错原文、引用的文字必须原样保留。',
  '7. 只输出改写后的提示词正文：不要前言、解释、注释、列表标签或 Markdown 代码围栏。',
].join('\n')

export function buildUserPrompt(text) {
  return [
    '请增强下面这条草稿。只输出改写后的提示词正文。',
    '',
    '<draft>',
    text,
    '</draft>',
  ].join('\n')
}

export function cleanOutput(raw) {
  let out = typeof raw === 'string' ? raw.trim() : ''
  const fenced = /^```[a-zA-Z0-9_-]*[ \t]*\n([\s\S]*?)\n```$/.exec(out)
  if (fenced) out = fenced[1].trim()
  return out
}

export function apply(ctx) {
  const logger = ctx.logger
  const log = (level, message) => {
    try {
      if (typeof logger?.[level] === 'function') logger[level](`dsh-prompt-enhancer: ${message}`)
    } catch {}
  }

  try {
    ctx.inject(['webServer'], (child) => {
      try {
        child.effect(
          () =>
            child.webServer.register({
              kind: 'prefix',
              path: ROUTE_PREFIX,
              handler: (req, res) => handle(ctx, req, res),
            }),
          'dsh-prompt-enhancer: http route',
        )
      } catch (error) {
        log('warn', `route unavailable: ${errorText(error)}`)
      }
    })
  } catch (error) {
    log('warn', `route unavailable: ${errorText(error)}`)
  }

  ctx.effect(() => () => log('info', 'unloaded'), 'dsh-prompt-enhancer: lifecycle')
  log('info', 'loaded v1.0.0')
}

async function handle(ctx, req, res) {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.slice(ROUTE_PREFIX.length) || '/'
    if (req.method === 'GET' && path === '/status') {
      return sendJson(res, 200, { ok: true, version: 1 })
    }
    if (req.method === 'POST' && path === '/enhance') {
      return await handleEnhance(ctx, req, res)
    }
    return sendJson(res, 404, { ok: false, error: 'not-found' })
  } catch (error) {
    return sendJson(res, 500, { ok: false, error: 'server-error', message: errorText(error) })
  }
}

async function handleEnhance(ctx, req, res) {
  let body
  try {
    body = await readJsonBody(req)
  } catch (error) {
    return sendJson(res, 400, { ok: false, error: 'bad-request' })
  }
  const text = typeof body?.text === 'string' ? body.text : ''
  if (!text.trim()) return sendJson(res, 400, { ok: false, error: 'empty-draft' })
  if (text.length > MAX_INPUT_CHARS) return sendJson(res, 413, { ok: false, error: 'too-long' })

  const llm = ctx.get('llm')
  if (!llm || typeof llm.prepareCall !== 'function') {
    return sendJson(res, 503, { ok: false, error: 'llm-unavailable' })
  }
  const route = resolveRoute(ctx, body?.sessionId)
  if (!route) return sendJson(res, 409, { ok: false, error: 'no-model' })

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(new Error('timeout'))
  }, TIMEOUT_MS)
  const onClose = () => {
    if (!res.writableEnded) controller.abort(new Error('client-closed'))
  }
  res.on('close', onClose)

  let output = ''
  let finish
  try {
    const call = await llm.prepareCall({ provider: route.provider, model: route.model }, controller.signal)
    const stream = call.stream({
      ...call.config,
      messages: [{ role: 'user', content: [{ type: 'text', text: buildUserPrompt(text) }] }],
      system: SYSTEM_PROMPT,
      signal: controller.signal,
    })
    for await (const chunk of stream) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') output += chunk.text
      else if (chunk?.type === 'finish') finish = chunk.reason
    }
  } catch (error) {
    clearTimeout(timer)
    res.off('close', onClose)
    if (res.writableEnded || res.destroyed) return
    if (timedOut) return sendJson(res, 504, { ok: false, error: 'timeout' })
    if (controller.signal.aborted) return sendJson(res, 499, { ok: false, error: 'aborted' })
    return sendJson(res, 502, { ok: false, error: 'model-failed', message: errorText(error) })
  }
  clearTimeout(timer)
  res.off('close', onClose)
  if (res.writableEnded || res.destroyed) return

  if (finish?.kind === 'error') {
    return sendJson(res, 502, { ok: false, error: 'model-failed', message: finish.failure?.message ?? 'model error' })
  }
  if (finish?.kind === 'aborted') {
    return sendJson(res, 504, { ok: false, error: timedOut ? 'timeout' : 'aborted', message: finish.failure?.message })
  }
  const enhanced = cleanOutput(output)
  if (!enhanced) return sendJson(res, 502, { ok: false, error: 'empty-result' })
  return sendJson(res, 200, { ok: true, text: enhanced, model: route })
}

function resolveRoute(ctx, sessionId) {
  try {
    if (typeof sessionId === 'string' && sessionId !== '') {
      const selection = ctx.get('agents')?.get?.(sessionId)?.model?.current?.()
      if (isRoute(selection)) return { provider: selection.provider, model: selection.model }
    }
  } catch {}
  try {
    const fallback = ctx.get('agentDefaultModel')?.currentSelection?.()
    if (isRoute(fallback)) return { provider: fallback.provider, model: fallback.model }
  } catch {}
  return undefined
}

function isRoute(value) {
  return value !== null && typeof value === 'object'
    && typeof value.provider === 'string' && value.provider !== ''
    && typeof value.model === 'string' && value.model !== ''
}

function readJsonBody(req, limit = 262144) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        rejectPromise(new Error('request body too large'))
        try {
          req.destroy()
        } catch {}
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        resolvePromise(raw ? JSON.parse(raw) : {})
      } catch (error) {
        rejectPromise(error)
      }
    })
    req.on('error', rejectPromise)
  })
}

function sendJson(res, status, value) {
  try {
    const payload = JSON.stringify(value)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(payload),
    })
    res.end(payload)
  } catch {
    try {
      res.destroy()
    } catch {}
  }
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error)
}
