window.__ModuleLoader__.load({
  id: 'dsh-prompt-enhancer',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-prompt-enhancer'
    const API = '/dsh-prompt-enhancer'

    const DICTIONARIES = {
      en: {
        enhance: 'Enhance',
        busy: 'Enhancing…',
        undo: 'Undo',
        done: 'Enhanced',
        title: 'Rewrite the draft into a clearer prompt (uses the current model)',
        titleBusy: 'Rewriting the draft with the current model…',
        titleEmpty: 'Write something first, then click Enhance',
        titleLocked: 'Wait until the current message finishes sending',
        stale: 'Draft changed, result not applied',
        errEmpty: 'The draft is empty',
        errTooLong: 'The draft is too long to enhance',
        errNoModel: 'No model is available — pick one first',
        errTimeout: 'The model timed out, please retry',
        errModel: 'The model call failed, please retry',
        errUnavailable: 'The model service is not ready, please retry',
        errAborted: 'Cancelled',
        errEmptyResult: 'The model returned nothing, please retry',
        errNetwork: 'Cannot reach the workbench, please retry',
        errGeneric: 'Enhance failed, please retry',
      },
      zh: {
        enhance: '增强',
        busy: '增强中…',
        undo: '撤销',
        done: '已增强',
        title: '把当前草稿改写成更清晰的提示词（使用当前模型）',
        titleBusy: '正在用当前模型改写草稿…',
        titleEmpty: '先写点内容，再点增强',
        titleLocked: '等当前消息发送完再试',
        stale: '草稿已改动，结果未应用',
        errEmpty: '草稿是空的',
        errTooLong: '草稿太长，放不下',
        errNoModel: '没有可用的模型，请先选择模型',
        errTimeout: '模型回复超时，请重试',
        errModel: '模型调用失败，请重试',
        errUnavailable: '模型服务还没准备好，请稍后重试',
        errAborted: '已取消',
        errEmptyResult: '模型没有返回内容，请重试',
        errNetwork: '连接不上工作台，请确认应用正在运行',
        errGeneric: '增强失败，请重试',
      },
    }

    const STYLE = [
      '.dsh-pe-root{display:inline-flex;align-items:center;gap:6px;min-width:0}',
      '.dsh-pe-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 8px;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary,currentColor);font-family:inherit;font-size:13px;line-height:20px;font-weight:400;white-space:nowrap;cursor:pointer}',
      '.dsh-pe-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.dsh-pe-btn:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4d6bfe))}',
      '.dsh-pe-btn:disabled{color:var(--dsw-alias-label-dimmed,var(--dsw-alias-label-tertiary,currentColor));opacity:.55;cursor:default}',
      '.dsh-pe-glyph{display:block;flex:none}',
      '.dsh-pe-glyph-busy{animation:dsh-pe-twinkle 1.1s ease-in-out infinite}',
      '@keyframes dsh-pe-twinkle{0%,100%{opacity:.35;transform:scale(.86)}50%{opacity:1;transform:scale(1)}}',
      '@media (prefers-reduced-motion: reduce){.dsh-pe-glyph-busy{animation:none}}',
      '.dsh-pe-undo{display:inline-flex;align-items:center;height:24px;padding:0 6px;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary,currentColor);font-family:inherit;font-size:12px;line-height:20px;white-space:nowrap;cursor:pointer}',
      '.dsh-pe-undo:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.dsh-pe-undo:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4d6bfe))}',
      '.dsh-pe-note{font-size:12px;line-height:18px;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis}',
      '.dsh-pe-note-err{color:var(--dsw-alias-state-error-primary,#e5534b)}',
      '.dsh-pe-note-ok{color:var(--dsw-alias-label-tertiary,currentColor)}',
    ].join('')

    function Sparkle({ busy }) {
      const props = {
        className: busy ? 'dsh-pe-glyph dsh-pe-glyph-busy' : 'dsh-pe-glyph',
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
      }
      return h('svg', props, [
        h('path', {
          key: 'a',
          d: 'M6.6 2.2 7.7 5.4 10.9 6.5 7.7 7.6 6.6 10.8 5.5 7.6 2.3 6.5 5.5 5.4Z',
          fill: 'currentColor',
        }),
        h('path', {
          key: 'b',
          d: 'M11.6 9.2 12.2 10.9 13.9 11.5 12.2 12.1 11.6 13.8 11 12.1 9.3 11.5 11 10.9Z',
          fill: 'currentColor',
        }),
      ])
    }

    function errorText(t, error) {
      switch (error) {
        case 'empty-draft': return t('errEmpty')
        case 'too-long': return t('errTooLong')
        case 'no-model': return t('errNoModel')
        case 'timeout': return t('errTimeout')
        case 'model-failed': return t('errModel')
        case 'llm-unavailable': return t('errUnavailable')
        case 'aborted': return t('errAborted')
        case 'empty-result': return t('errEmptyResult')
        case 'network': return t('errNetwork')
        default: return t('errGeneric')
      }
    }

    function Enhancer(props) {
      const { t, useInput, inputActions, sessionId } = props
      const draft = useInput((state) => state.draft)
      const phase = useInput((state) => state.phase)
      const [pending, setPending] = React.useState(false)
      const [note, setNote] = React.useState(null)
      const [undo, setUndo] = React.useState(null)
      const latest = React.useRef({ draft, phase, sessionId })
      latest.current = { draft, phase, sessionId }
      const run = React.useRef(null)
      const noteTimer = React.useRef(null)

      const flash = React.useCallback((next) => {
        if (noteTimer.current !== null) clearTimeout(noteTimer.current)
        noteTimer.current = null
        setNote(next)
        if (next !== null) {
          noteTimer.current = setTimeout(() => {
            noteTimer.current = null
            setNote(null)
          }, 6000)
        }
      }, [])

      React.useEffect(() => () => {
        if (noteTimer.current !== null) clearTimeout(noteTimer.current)
        noteTimer.current = null
        if (run.current !== null) {
          try {
            run.current.abort()
          } catch {}
          run.current = null
        }
      }, [])

      React.useEffect(() => {
        if (undo === null) return
        if (phase !== 'plain' || (draft !== undo.applied && draft !== undo.original)) setUndo(null)
      }, [draft, phase, undo])

      React.useEffect(() => {
        if (sessionId === undefined) return
        setUndo((current) => (current !== null && current.sessionId !== sessionId ? null : current))
        setNote(null)
      }, [sessionId])

      const busy = pending
      const locked = phase !== 'plain' && phase !== 'claimed'
      const canRun = !busy && !locked && draft.trim() !== ''

      const title = busy
        ? t('titleBusy')
        : locked
          ? t('titleLocked')
          : draft.trim() === ''
            ? t('titleEmpty')
            : t('title')

      const onEnhance = React.useCallback(async () => {
        if (busy || locked) return
        const snapshot = latest.current.draft
        const originSession = latest.current.sessionId
        if (snapshot.trim() === '') return
        if (run.current !== null) {
          try {
            run.current.abort()
          } catch {}
        }
        const controller = new AbortController()
        run.current = controller
        setPending(true)
        setUndo(null)
        flash(null)
        let next = null
        try {
          const response = await fetch(API + '/enhance', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ sessionId: latest.current.sessionId, text: snapshot }),
            signal: controller.signal,
          })
          let data = null
          try {
            data = await response.json()
          } catch {}
          if (controller.signal.aborted) return
          if (response.ok && data !== null && data.ok === true && typeof data.text === 'string' && data.text.trim() !== '') {
            next = data.text
          } else {
            flash({ tone: 'err', text: errorText(t, data !== null && typeof data.error === 'string' ? data.error : `http-${response.status}`) })
          }
        } catch (error) {
          if (controller.signal.aborted) return
          flash({ tone: 'err', text: t('errNetwork') })
        } finally {
          if (run.current === controller) run.current = null
          if (!controller.signal.aborted) setPending(false)
        }
        if (next === null || controller.signal.aborted) return
        const current = latest.current
        if (current.sessionId !== originSession) return
        if (current.draft !== snapshot || current.phase !== 'plain') {
          flash({ tone: 'ok', text: t('stale') })
          return
        }
        inputActions.setDraft(next)
        setUndo({ sessionId: current.sessionId, original: snapshot, applied: next })
        flash({ tone: 'ok', text: t('done') })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [busy, locked, flash, t, inputActions])

      const onUndo = React.useCallback(() => {
        if (undo === null) return
        if (latest.current.draft !== undo.applied) return
        inputActions.setDraft(undo.original)
        setUndo(null)
        setNote(null)
      }, [undo, inputActions])

      return h(
        'span',
        { className: 'dsh-pe-root', 'data-dsh-prompt-enhancer': 'true' },
        h('style', null, STYLE),
        note !== null
          ? h('span', {
            className: note.tone === 'err' ? 'dsh-pe-note dsh-pe-note-err' : 'dsh-pe-note dsh-pe-note-ok',
            role: note.tone === 'err' ? 'alert' : 'status',
            title: note.text,
          }, note.text)
          : null,
        h('button', {
          type: 'button',
          className: 'dsh-pe-btn',
          disabled: !canRun,
          title,
          'aria-label': `${t('enhance')}: ${title}`,
          'aria-busy': busy ? 'true' : undefined,
          'data-state': busy ? 'busy' : 'idle',
          onClick: onEnhance,
        }, [
          h(Sparkle, { key: 'i', busy }),
          h('span', { key: 'l' }, busy ? t('busy') : t('enhance')),
        ]),
        undo !== null
          ? h('button', {
            type: 'button',
            className: 'dsh-pe-undo',
            title: t('undo'),
            onClick: onUndo,
          }, t('undo'))
          : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        if (ctx.locale !== undefined && typeof ctx.locale.register === 'function') {
          ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'dsh-prompt-enhancer: dictionaries')
        }
        const t = typeof ctx.locale?.bind === 'function'
          ? ctx.locale.bind(NS)
          : (key) => (DICTIONARIES.zh[key] ?? DICTIONARIES.en[key] ?? key)
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'dsh-prompt-enhancer',
          order: 8,
          locale: NS,
          inject: () => ({ t }),
        }, Enhancer))
      },
    }
  },
})
