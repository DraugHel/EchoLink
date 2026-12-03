import { useState, useRef, memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter'
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash'
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css'
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript'
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx'
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json'
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown'
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup'
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python'
import sql from 'react-syntax-highlighter/dist/esm/languages/prism/sql'
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx'
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript'
import yaml from 'react-syntax-highlighter/dist/esm/languages/prism/yaml'
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import EchoLinkMark from './EchoLinkMark.jsx'
import MessageImageGrid, { ZoomableImage } from './MessageImages.jsx'
import { attachmentImageUrl } from '../lib/imageGallery.js'
import { extractPreCodeBlock } from '../lib/markdownCode.js'

// EchoLink UI Phase 3.3: light syntax highlighter
SyntaxHighlighter.registerLanguage('bash', bash)
SyntaxHighlighter.registerLanguage('css', css)
SyntaxHighlighter.registerLanguage('javascript', javascript)
SyntaxHighlighter.registerLanguage('jsx', jsx)
SyntaxHighlighter.registerLanguage('json', json)
SyntaxHighlighter.registerLanguage('markdown', markdown)
SyntaxHighlighter.registerLanguage('markup', markup)
SyntaxHighlighter.registerLanguage('python', python)
SyntaxHighlighter.registerLanguage('sql', sql)
SyntaxHighlighter.registerLanguage('tsx', tsx)
SyntaxHighlighter.registerLanguage('typescript', typescript)
SyntaxHighlighter.registerLanguage('yaml', yaml)

const CODE_LANGUAGE_ALIASES = {
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  css: 'css',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'jsx',
  json: 'json',
  jsonc: 'json',
  md: 'markdown',
  markdown: 'markdown',
  html: 'markup',
  htm: 'markup',
  markup: 'markup',
  xml: 'markup',
  py: 'python',
  python: 'python',
  sql: 'sql',
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'tsx',
  yml: 'yaml',
  yaml: 'yaml'
}

function normalizeCodeLanguage(language) {
  const key = String(language || '')
    .trim()
    .toLowerCase()

  return CODE_LANGUAGE_ALIASES[key] || null
}

const LIGHT_THEMES = ['blossom']

function getCodeStyle() {
  const t = localStorage.getItem('echolink-theme') || 'echolink'
  return LIGHT_THEMES.includes(t) ? oneLight : oneDark
}

function formatUsageNumber(value) {
  const number = Number(value)

  if (!Number.isFinite(number)) {
    return '–'
  }

  return Math.round(number).toLocaleString('de-DE')
}

function Message({ role, content, streaming, images, think, toolStatus, actionRequests, onApprove, onDeny, onAlwaysAllow, usage, memoryEvidence, id, createdAt, prevCreatedAt, onDelete, editing, onEdit, onSaveEdit, onCancelEdit, retryFailed, onRetry, onRegenerate }) {
  const [thinkOpen, setThinkOpen] = useState(false)
  const [termOpen, setTermOpen] = useState(false)
  const [usageOpen, setUsageOpen] = useState(false)
  const [memoryOpen, setMemoryOpen] = useState(false)

  // Terminal-Output-Messages (aus dem chat.js Approve-Handler) erkennen
  const isTerminal = role === 'assistant' && typeof content === 'string'
    && content.startsWith('**Terminal:** ')
  let termCmd = '', termOutput = ''
  if (isTerminal) {
    const nl = content.indexOf('\n')
    termCmd = (nl === -1 ? content.slice(14) : content.slice(14, nl)).replace(/`/g, '')
    termOutput = nl === -1 ? ''
      : content.slice(nl + 1).replace(/^```\n?/, '').replace(/\n?```\s*$/, '')
  }
  const termFailed = isTerminal && termOutput.startsWith('Exit code')
  const [copied, setCopied] = useState(false)
  const [userCopied, setUserCopied] = useState(false)
  // Track approval state per actionId: { actionId: 'approved' | 'denied' }
  const [actionStates, setActionStates] = useState({})
  const [editText, setEditText] = useState('')
  const editRef = useRef(null)
  let parsedAttachments = []
  if (images) {
    try {
      const raw = JSON.parse(images)
      // Backward compat: old format was array of filename strings
      parsedAttachments = raw.map(it => typeof it === 'string'
        ? { filename: it, originalName: it, kind: 'image' }
        : it)
    } catch {}
  }
  const imgAttachments = parsedAttachments.filter(a => a.kind === 'image')
  const fileAttachments = parsedAttachments.filter(a => a.kind !== 'image')
  const isUser = role === 'user'

  function formatTime(ts) {
    if (!ts) return ''
    const d = new Date(ts * 1000)
    const now = new Date()
    const sameDay = d.toDateString() === now.toDateString()
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    const isYesterday = d.toDateString() === yesterday.toDateString()
    const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    const date = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })
    if (sameDay) return 'Heute, ' + time
    if (isYesterday) return 'Gestern, ' + time
    return date + ', ' + time
  }

  const timeStr = formatTime(createdAt)
  // Timestamp nur zeigen, wenn >5 min seit der vorherigen Message vergangen sind
  const showTime = !prevCreatedAt || !createdAt || (createdAt - prevCreatedAt > 300)

  async function handleApprove(actionId, actionRequest) {
    try {
      if (onApprove) {
        await onApprove(actionId, actionRequest)
      }
      setActionStates(prev => ({
        ...prev,
        [actionId]: 'approved'
      }))
    } catch {
      setActionStates(prev => {
        const next = { ...prev }
        delete next[actionId]
        return next
      })
    }
  }

  async function handleAlways(actionId, actionRequest) {
    try {
      if (onAlwaysAllow) {
        await onAlwaysAllow(actionId, actionRequest)
      }
      setActionStates(prev => ({
        ...prev,
        [actionId]: 'approved'
      }))
    } catch {
      setActionStates(prev => {
        const next = { ...prev }
        delete next[actionId]
        return next
      })
    }
  }

  async function handleDeny(actionId, actionRequest) {
    try {
      if (onDeny) {
        await onDeny(actionId, actionRequest)
      }
      setActionStates(prev => ({
        ...prev,
        [actionId]: 'denied'
      }))
    } catch {
      setActionStates(prev => {
        const next = { ...prev }
        delete next[actionId]
        return next
      })
    }
  }

  return (
    <div
      id={id ? `message-${id}` : undefined}
      style={{
        ...styles.wrap,
        justifyContent:
          isUser ? 'flex-end' : 'flex-start',
        scrollMarginTop: 80
      }}
      className="fade-in"
    >
      {!isUser && (
        <div style={styles.avatar} className="msg-avatar">
          <EchoLinkMark size={18} />
        </div>
      )}
      <div
        className={`msg-bubble ${isUser ? 'msg-bubble-user' : 'msg-bubble-assistant'}`}
        style={{ ...styles.bubble, ...(isUser ? styles.userBubble : styles.aiBubble) }}
      >
        {isUser
          ? (
            <>
              {imgAttachments.length > 0 && (
                <MessageImageGrid
                  images={imgAttachments.map(att => ({
                    src: attachmentImageUrl(att.filename),
                    name: att.originalName || ''
                  }))}
                  spaced={Boolean(
                    content || fileAttachments.length > 0
                  )}
                />
              )}
              {fileAttachments.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: content ? 8 : 0 }}>
                  {fileAttachments.map(att => (
                    <a key={att.filename} href={`/api/uploads/${att.filename}`} download={att.originalName}
                      className="msg-user-file">
                      📄 {att.originalName}
                    </a>
                  ))}
                </div>
              )}
              {editing ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <textarea
                    ref={editRef}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') { e.preventDefault(); onCancelEdit() }
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSaveEdit(id, editText) }
                    }}
                    autoFocus
                    className="msg-edit-textarea"
                  />
                  <div className="msg-edit-actions">
                    <button className="msg-edit-btn msg-edit-cancel" onClick={onCancelEdit}>
                      Abbrechen
                    </button>
                    <button className="msg-edit-btn msg-edit-save" onClick={() => onSaveEdit(id, editText)}>
                      Speichern
                    </button>
                  </div>
                </div>
              ) : (
                content && <p style={styles.userText}>{content}</p>
              )}
              {!editing && (
                <div className="msg-footer msg-footer-user">
                  {timeStr && !streaming && showTime && (
                    <div className="msg-user-timestamp">{timeStr}</div>
                  )}
                  <div className="msg-actions msg-actions-user">
                    <button className={`msg-action-btn msg-action-btn-user ${userCopied ? 'is-copied' : ''}`}
                      onClick={async () => {
                        try { await navigator.clipboard.writeText(content) }
                        catch { const t = document.createElement('textarea'); t.value = content; document.body.appendChild(t); t.select(); document.execCommand('copy'); document.body.removeChild(t) }
                        setUserCopied(true); setTimeout(() => setUserCopied(false), 1500)
                      }} title={userCopied ? 'Kopiert' : 'Nachricht kopieren'} aria-label={userCopied ? 'Nachricht kopiert' : 'Nachricht kopieren'}>
                      {userCopied ? <CheckIcon /> : <CopyIcon />}
                    </button>
                    {onEdit && (
                      <button className="msg-action-btn msg-action-btn-user"
                        onClick={() => { setEditText(content || ''); onEdit(id) }} title="Nachricht bearbeiten" aria-label="Nachricht bearbeiten">
                        <EditIcon />
                      </button>
                    )}
                    {onDelete && (
                      <button className="msg-action-btn msg-action-btn-user msg-action-danger"
                        onClick={() => onDelete(id)} title="Nachricht löschen" aria-label="Nachricht löschen">
                        <TrashIcon />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )
          : (
            <div style={styles.markdown}>
              {toolStatus && (
                <div style={styles.toolStatus}>
                  <span style={styles.toolDot} />
                  {toolStatus}
                </div>
              )}
              {(actionRequests || []).map((ar, idx) => {
                const state = actionStates[ar.actionId]
                if (state === 'approved') {
                  return (
                    <div key={idx} style={{ ...styles.actionCard, borderLeft: '3px solid var(--green)' }}>
                      <span style={{ color: 'var(--green)', fontWeight: 600 }}>Freigegeben</span>
                    </div>
                  )
                }
                if (state === 'denied') {
                  return (
                    <div key={idx} style={{ ...styles.actionCard, borderLeft: '3px solid var(--danger)' }}>
                      <span style={{ color: 'var(--danger)', fontWeight: 600 }}>Abgelehnt</span>
                    </div>
                  )
                }
                return (
                  <div key={idx} style={styles.actionCard}>
                    <div style={styles.actionHeader}>
                      <ShieldIcon />
                      <span style={styles.actionTitle}>Freigabe erforderlich</span>
                    </div>
                    <p style={styles.actionDesc}>{ar.description}</p>
                    {ar.reason && (
                      <p style={{ fontSize: 11, color: 'var(--text3)', margin: '0 0 8px', fontFamily: 'var(--font-mono)' }}>
                        ({ar.reason})
                      </p>
                    )}
                    {ar.command && (
                      <code style={styles.actionCmd}>{ar.command}</code>
                    )}
                    <div style={styles.actionBtns}>
                      <button style={styles.approveBtn} onClick={() => handleApprove(ar.actionId, ar)}>
                        <CheckIcon2 /> Freigeben
                      </button>
                      <button style={styles.denyBtn} onClick={() => handleDeny(ar.actionId, ar)}>
                        <XIcon2 /> Ablehnen
                      </button>
                      {ar.source === 'chat' &&
                        ar.type === 'shell' &&
                        onAlwaysAllow && (
                        <button style={{ ...styles.approveBtn, background: 'transparent',
                          border: '1px solid var(--border)', color: 'var(--text2)' }}
                          onClick={() => handleAlways(ar.actionId, ar)}
                          title="Diesen Command-Typ zur Auto-Approve-Liste hinzufuegen">
                          Immer erlauben
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
              {think && (
                <div style={styles.thinkWrap}>
                  <button style={styles.thinkToggle} onClick={() => setThinkOpen(o => !o)}>
                    <span style={{ marginRight: 6 }}>{thinkOpen ? '▾' : '▸'}</span>
                    Denkprozess
                  </button>
                  {thinkOpen && (
                    <div style={styles.thinkContent}>
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{think}</ReactMarkdown>
                    </div>
                  )}
                </div>
              )}
              {isTerminal ? (
                <div style={styles.thinkWrap}>
                  <button style={styles.thinkToggle} onClick={() => setTermOpen(o => !o)}>
                    <span style={{ marginRight: 6 }}>{termOpen ? '\u25be' : '\u25b8'}</span>
                    <span style={termFailed ? { color: 'var(--danger)' } : undefined}>Terminal:</span> <code style={{ marginLeft: 4, ...(termFailed ? { color: 'var(--danger)' } : {}) }}>{termCmd}</code>
                  </button>
                  {termOpen && (
                    <pre style={{ ...styles.thinkContent, whiteSpace: 'pre-wrap', margin: 0 }}>
                      {termOutput}
                    </pre>
                  )}
                </div>
              ) : (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  pre({ node, children }) {
                    const block = extractPreCodeBlock(node)
                    return block
                      ? <CodeBlock lang={block.lang} code={block.code} />
                      : <pre style={{ overflowX: 'auto', maxWidth: '100%', margin: '8px 0' }}>{children}</pre>
                  },
                  code({ children }) {
                    return <code style={styles.inlineCode}>{children}</code>
                  },
                  p: ({ children }) => <p style={{ margin: '0 0 8px', maxWidth: '100%', overflowWrap: 'anywhere' }}>{children}</p>,
                  ul: ({ children }) => <ul style={{ paddingLeft: 20, marginBottom: 8 }}>{children}</ul>,
                  ol: ({ children }) => <ol style={{ paddingLeft: 20, marginBottom: 8 }}>{children}</ol>,
                  li: ({ children }) => <li style={{ marginBottom: 2, overflowWrap: 'anywhere' }}>{children}</li>,
                  h1: ({ children }) => <h1 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8, color: 'var(--text)' }}>{children}</h1>,
                  h2: ({ children }) => <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 6, color: 'var(--text)' }}>{children}</h2>,
                  h3: ({ children }) => <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{children}</h3>,
                  blockquote: ({ children }) => (
                    <blockquote style={{ borderLeft: '3px solid var(--green)', paddingLeft: 12, color: 'var(--text2)', margin: '8px 0' }}>
                      {children}
                    </blockquote>
                  ),
                  a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{children}</a>,
                  img: ({ src, alt }) => <ZoomableImage src={src} alt={alt || ''} />,
                  hr: () => <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '16px 0' }} />,
                  table: ({ children }) => (
                    <div style={{ overflowX: 'auto', maxWidth: '100%', marginBottom: 8, WebkitOverflowScrolling: 'touch', overscrollBehaviorX: 'contain' }}>
                      <table style={{ borderCollapse: 'collapse', width: 'max-content', minWidth: '100%', tableLayout: 'auto', fontSize: 14 }}>{children}</table>
                    </div>
                  ),
                  th: ({ children }) => <th style={{ border: '1px solid var(--border)', padding: '6px 12px', background: 'var(--bg3)', textAlign: 'left', minWidth: 120, wordBreak: 'normal', overflowWrap: 'break-word' }}>{children}</th>,
                  td: ({ children }) => <td style={{ border: '1px solid var(--border)', padding: '6px 12px', minWidth: 120, wordBreak: 'normal', overflowWrap: 'break-word' }}>{children}</td>,
                }}
              >
                {content}
              </ReactMarkdown>
              )}
              {streaming && <span className="echo-wave" aria-hidden="true"><span /><span /><span /><span /></span>}
              {retryFailed && !streaming && onRetry && (
                <button
                  onClick={() => onRetry(id)}
                  style={{
                    marginTop: 8, padding: '4px 12px', fontSize: 12, borderRadius: 6,
                    background: 'var(--accent)', color: '#fff', border: 'none',
                    cursor: 'pointer', fontWeight: 500
                  }}
                >
                  Erneut versuchen
                </button>
              )}
              {!streaming && Array.isArray(memoryEvidence) && (
                <div style={styles.memoryEvidenceWrap}>
                  <button
                    type="button"
                    onClick={() =>
                      setMemoryOpen(open => !open)
                    }
                    aria-expanded={memoryOpen}
                    style={styles.memoryEvidenceToggle}
                  >
                    <span aria-hidden="true">◆</span>
                    <span>
                      {memoryEvidence.length > 0
                        ? `Memory anzeigen · ${memoryEvidence.length}`
                        : 'Keine strukturierte Memory geladen'}
                    </span>
                    {memoryEvidence.length > 0 && (
                      <span
                        aria-hidden="true"
                        style={styles.memoryEvidenceChevron}
                      >
                        {memoryOpen ? '▾' : '▸'}
                      </span>
                    )}
                  </button>

                  {memoryOpen && memoryEvidence.length > 0 && (
                    <div style={styles.memoryEvidenceList}>
                      <div style={styles.memoryEvidenceIntro}>
                        Diese strukturierten Memories waren Teil dieser Modellanfrage.
                      </div>
                      {memoryEvidence.map((memory, index) => (
                        <div
                          key={`${memory.id}-${index}`}
                          style={styles.memoryEvidenceCard}
                        >
                          <div style={styles.memoryEvidenceMeta}>
                            <span>{memory.type || 'memory'}</span>
                            <span>{memory.scope || 'global'}</span>
                            {memory.retrievalMode && (
                              <span>
                                {memory.retrievalMode}
                              </span>
                            )}
                          </div>
                          <div style={styles.memoryEvidenceContent}>
                            {memory.content}
                          </div>
                          <div style={styles.memoryEvidenceScores}>
                            {Number.isFinite(memory.semanticSimilarity) && (
                              <span>
                                Semantik{' '}
                                {(memory.semanticSimilarity * 100)
                                  .toFixed(1)
                                  .replace('.', ',')}
                                %
                              </span>
                            )}
                            {Number.isFinite(memory.lexicalScore) && (
                              <span>
                                Lexikal {Math.round(memory.lexicalScore)}
                              </span>
                            )}
                            {Number.isFinite(memory.retrievalScore) && (
                              <span>
                                Rang {Math.round(memory.retrievalScore)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {!streaming && usage && (() => {
                const contextEstimate = Number(
                  usage.context_estimated_input_tokens
                )

                const contextBudget = Number(
                  usage.context_budget_tokens
                )

                const contextKept = Number(
                  usage.context_kept_messages
                )

                const contextOmitted = Number(
                  usage.context_omitted_messages
                )

                const promptTokens = Number(
                  usage.prompt_tokens
                )

                const cachedTokens = Number(
                  usage.cached_tokens
                )

                const cacheWriteTokens = Number(
                  usage.cache_write_tokens
                )

                const cacheObserved =
                  Boolean(usage.cache_observed)

                const cachePercent =
                  cacheObserved &&
                  Number.isFinite(promptTokens) &&
                  promptTokens > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          cachedTokens /
                            promptTokens *
                            100
                        )
                      )
                    : 0

                const hasContext =
                  Number.isFinite(contextEstimate) &&
                  Number.isFinite(contextBudget) &&
                  contextBudget > 0

                const contextPercent = hasContext
                  ? Math.min(
                      100,
                      Math.max(
                        0,
                        contextEstimate /
                          contextBudget *
                          100
                      )
                    )
                  : 0

                const contextWarning =
                  Boolean(usage.context_over_budget) ||
                  (
                    Number.isFinite(contextOmitted) &&
                    contextOmitted > 0
                  )

                return (
                  <div
                    onClick={() =>
                      setUsageOpen(open => !open)
                    }
                    title="Token- und Kontextdetails"
                    style={{
                      marginTop: 7,
                      fontSize: 10,
                      fontFamily: 'var(--font-mono)',
                      cursor: 'pointer',
                      userSelect: 'none',
                      color: contextWarning
                        ? 'var(--danger)'
                        : 'var(--text3)'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '4px 8px'
                      }}
                    >
                      <span>
                        {formatUsageNumber(
                          usage.total_tokens
                        )} tok
                      </span>

                      {cacheObserved && (
                        <span>
                          Cache{' '}
                          {cachePercent
                            .toFixed(1)
                            .replace('.', ',')}
                          %
                        </span>
                      )}

                      {hasContext && (
                        <span>
                          Kontext{' '}
                          {formatUsageNumber(
                            contextEstimate
                          )}
                          /
                          {formatUsageNumber(
                            contextBudget
                          )}
                        </span>
                      )}

                      {contextWarning && (
                        <span>
                          ⚠{' '}
                          {formatUsageNumber(
                            contextOmitted
                          )}{' '}
                          ausgelassen
                        </span>
                      )}

                      <span
                        aria-hidden="true"
                        style={{
                          fontSize: 9,
                          opacity: 0.75
                        }}
                      >
                        {usageOpen ? '▾' : '▸'}
                      </span>
                    </div>

                    {hasContext && (
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 260,
                          height: 3,
                          marginTop: 5,
                          overflow: 'hidden',
                          borderRadius: 999,
                          background: 'var(--border)'
                        }}
                      >
                        <div
                          style={{
                            width:
                              `${Math.max(
                                contextPercent,
                                contextPercent > 0
                                  ? 1
                                  : 0
                              )}%`,
                            height: '100%',
                            borderRadius: 999,
                            background: contextWarning
                              ? 'var(--danger)'
                              : 'var(--accent)'
                          }}
                        />
                      </div>
                    )}

                    {usageOpen && (
                      <div
                        style={{
                          marginTop: 6,
                          padding: '7px 8px',
                          maxWidth: 330,
                          border:
                            '1px solid var(--border)',
                          borderRadius: 7,
                          background: 'var(--bg3)',
                          color: 'var(--text2)',
                          lineHeight: 1.55
                        }}
                      >
                        <div>
                          Tokens:{' '}
                          {formatUsageNumber(
                            usage.prompt_tokens
                          )}{' '}
                          rein →{' '}
                          {formatUsageNumber(
                            usage.completion_tokens
                          )}{' '}
                          raus
                          {' ('}
                          {formatUsageNumber(
                            usage.total_tokens
                          )}{' '}
                          gesamt)
                        </div>

                        {cacheObserved && (
                          <div>
                            Prompt-Cache:{' '}
                            {formatUsageNumber(
                              cachedTokens
                            )}{' '}
                            gelesen
                            {' · '}
                            {formatUsageNumber(
                              cacheWriteTokens
                            )}{' '}
                            geschrieben
                            {' · '}
                            {cachePercent
                              .toFixed(1)
                              .replace('.', ',')}
                            % des Inputs gecacht
                          </div>
                        )}

                        {hasContext && (
                          <>
                            <div>
                              Kontext:{' '}
                              {formatUsageNumber(
                                contextEstimate
                              )}{' '}
                              /{' '}
                              {formatUsageNumber(
                                contextBudget
                              )}{' '}
                              geschätzt
                              {' · '}
                              {contextPercent
                                .toFixed(1)
                                .replace('.', ',')}
                              %
                            </div>

                            <div>
                              Nachrichten:{' '}
                              {formatUsageNumber(
                                contextKept
                              )}{' '}
                              verwendet
                              {' · '}
                              {formatUsageNumber(
                                contextOmitted
                              )}{' '}
                              ausgelassen
                            </div>
                          </>
                        )}

                        {contextWarning && (
                          <div
                            style={{
                              marginTop: 4,
                              color: 'var(--danger)'
                            }}
                          >
                            Ältere Nachrichten waren
                            nicht Teil dieser
                            Modellanfrage. Im Chat und
                            in der Datenbank bleiben
                            sie erhalten.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })()}
              {!streaming && (
                <div className="msg-footer msg-footer-assistant">
                  {timeStr && showTime && (
                    <div className="msg-assistant-timestamp">{timeStr}</div>
                  )}
                  <div className="msg-actions msg-actions-assistant">
                    {onRegenerate && (
                      <button
                        className="msg-action-btn msg-action-btn-assistant"
                        onClick={onRegenerate}
                        title="Antwort neu erzeugen"
                        aria-label="Antwort neu erzeugen"
                      >
                        <RegenIcon />
                      </button>
                    )}
                    <button className={`msg-action-btn msg-action-btn-assistant ${copied ? 'is-copied' : ''}`}
                      onClick={async () => {
                        try { await navigator.clipboard.writeText(content) }
                        catch { const t = document.createElement('textarea'); t.value = content; document.body.appendChild(t); t.select(); document.execCommand('copy'); document.body.removeChild(t) }
                        setCopied(true); setTimeout(() => setCopied(false), 1500)
                      }}
                      title={copied ? 'Kopiert' : 'Antwort kopieren'}
                      aria-label={copied ? 'Antwort kopiert' : 'Antwort kopieren'}
                    >
                      {copied ? <CheckIcon /> : <CopyIcon />}
                    </button>
                    {onDelete && (
                      <button className="msg-action-btn msg-action-btn-assistant msg-action-danger"
                        onClick={() => onDelete(id)}
                        title="Antwort löschen"
                        aria-label="Antwort löschen"
                      >
                        <TrashIcon />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )
        }
      </div>
    </div>
  )
}

export default memo(Message)

const ShieldIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
)
const CheckIcon2 = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
)
const XIcon2 = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
)

const RegenIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 4 23 10 17 10"/>
    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
  </svg>
)

const TrashIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
  </svg>
)
const CopyIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
  </svg>
)
const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
)
const EditIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
  </svg>
)

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false)
  const [userCopied, setUserCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      // Fallback for older browsers / non-HTTPS
      const ta = document.createElement('textarea')
      ta.value = code
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try { document.execCommand('copy') } catch {}
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div style={{ position: 'relative', margin: '8px 0', maxWidth: '100%', minWidth: 0 }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '6px 10px 6px 12px', fontSize: 11, color: 'var(--text2)',
        background: '#1a1a1a', borderRadius: '8px 8px 0 0',
        fontFamily: 'var(--font-mono)', textTransform: 'lowercase',
        borderBottom: '1px solid var(--border)'
      }}>
        <span>{lang}</span>
        <button
          onClick={copy}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            color: copied ? 'var(--green)' : 'var(--text2)',
            fontSize: 11, fontFamily: 'var(--font-mono)',
            padding: '4px 8px', borderRadius: 4,
            transition: 'color var(--transition)',
            background: 'transparent', cursor: 'pointer'
          }}
        >
          {copied ? (
            <>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              copied
            </>
          ) : (
            <>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
              </svg>
              copy
            </>
          )}
        </button>
      </div>
      <SyntaxHighlighter
        style={getCodeStyle()}
        language={normalizeCodeLanguage(lang)}
        PreTag="div"
        customStyle={{
          borderRadius: '0 0 8px 8px',
          margin: 0,
          fontSize: 13,
          maxWidth: '100%',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          tabSize: 2
        }}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  )
}

const styles = {
  wrap: { display: 'flex', gap: 10, marginBottom: 20, alignItems: 'flex-start', maxWidth: 820, width: '100%', marginLeft: 'auto', marginRight: 'auto' },
  avatar: {
    width: 30, height: 30, borderRadius: 9, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    marginTop: 2
  },
  bubble: { maxWidth: '76%', borderRadius: 14, padding: '13px 15px', fontSize: 15, lineHeight: 1.65, minWidth: 0 },
  userBubble: {
    color: 'var(--text)',
    fontWeight: 400
  },
  aiBubble: {
    color: 'var(--text)',
    width: '100%',
    maxWidth: '100%'
  },
  userText: { margin: 0 },
  markdown: { minWidth: 0, maxWidth: '100%', overflowX: 'hidden', wordBreak: 'normal', overflowWrap: 'anywhere' },
  inlineCode: {
    background: 'var(--bg4)', padding: '1px 6px', borderRadius: 4,
    fontFamily: 'var(--font-mono)', fontSize: '0.88em', color: 'var(--green)',
    wordBreak: 'normal', overflowWrap: 'anywhere', whiteSpace: 'break-spaces', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone'
  },
  toolStatus: {
    display: 'inline-flex', alignItems: 'center', gap: 8,
    padding: '6px 10px', marginBottom: 8,
    fontSize: 12, color: 'var(--text2)',
    background: 'var(--accent-bg)',
    border: '1px solid var(--accent-dim)',
    borderRadius: 6, fontFamily: 'var(--font-mono)'
  },
  toolDot: {
    width: 6, height: 6, borderRadius: '50%',
    background: 'var(--accent)',
    animation: 'pulse 1.4s ease-in-out infinite'
  },
  actionCard: {
    marginBottom: 10, padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid var(--border)',
    borderLeft: '3px solid var(--accent)',
    background: 'var(--bg4)'
  },
  actionHeader: {
    display: 'flex', alignItems: 'center', gap: 8,
    marginBottom: 6
  },
  actionTitle: {
    fontWeight: 600, fontSize: 13,
    color: 'var(--accent)', fontFamily: 'var(--font-mono)'
  },
  actionDesc: {
    margin: 0, fontSize: 13, color: 'var(--text2)',
    marginBottom: 8
  },
  actionCmd: {
    display: 'block',
    padding: '6px 10px', borderRadius: 6,
    background: 'var(--bg3)', fontSize: 12,
    fontFamily: 'var(--font-mono)',
    color: 'var(--text2)',
    marginBottom: 10,
    wordBreak: 'break-all'
  },
  actionBtns: {
    display: 'flex', gap: 8
  },
  approveBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    padding: '6px 14px', borderRadius: 6,
    background: 'var(--green-bg)', color: 'var(--green)',
    border: '1px solid var(--green-dim)',
    fontSize: 12, fontWeight: 600, cursor: 'pointer',
    fontFamily: 'var(--font-mono)', transition: 'all var(--transition)'
  },
  denyBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    padding: '6px 14px', borderRadius: 6,
    background: 'transparent', color: 'var(--danger)',
    border: '1px solid var(--danger)',
    fontSize: 12, fontWeight: 600, cursor: 'pointer',
    fontFamily: 'var(--font-mono)', transition: 'all var(--transition)'
  },
  thinkWrap: {
    marginBottom: 10,
    borderRadius: 9,
    border: '1px solid var(--border)',
    overflow: 'hidden'
  },
  thinkToggle: {
    width: '100%', textAlign: 'left',
    padding: '7px 12px', fontSize: 12,
    color: 'var(--text2)', background: 'var(--bg4)',
    cursor: 'pointer', fontFamily: 'var(--font-mono)',
    display: 'flex', alignItems: 'center',
    border: 'none'
  },
  thinkContent: {
    padding: '10px 12px', fontSize: 13,
    color: 'var(--text2)', background: 'var(--bg3)',
    lineHeight: 1.5, maxHeight: 300, overflowY: 'auto',
    fontFamily: 'var(--font-mono)'
  },
  memoryEvidenceWrap: {
    marginTop: 9,
    borderRadius: 8,
    border: '1px solid var(--border)',
    overflow: 'hidden'
  },
  memoryEvidenceToggle: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    padding: '7px 10px',
    border: 'none',
    background: 'var(--accent-bg)',
    color: 'var(--text2)',
    cursor: 'pointer',
    fontFamily: 'var(--font-mono)',
    fontSize: 11,
    textAlign: 'left'
  },
  memoryEvidenceChevron: {
    marginLeft: 'auto',
    color: 'var(--accent)'
  },
  memoryEvidenceList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 7,
    padding: 8,
    background: 'var(--bg3)'
  },
  memoryEvidenceIntro: {
    padding: '1px 2px 3px',
    color: 'var(--text3)',
    fontFamily: 'var(--font-mono)',
    fontSize: 10,
    lineHeight: 1.45
  },
  memoryEvidenceCard: {
    minWidth: 0,
    padding: '8px 9px',
    border: '1px solid var(--border)',
    borderLeft: '3px solid var(--accent)',
    borderRadius: 7,
    background: 'var(--bg4)'
  },
  memoryEvidenceMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4px 8px',
    marginBottom: 5,
    color: 'var(--accent)',
    fontFamily: 'var(--font-mono)',
    fontSize: 10
  },
  memoryEvidenceContent: {
    color: 'var(--text)',
    fontSize: 12,
    lineHeight: 1.5,
    overflowWrap: 'anywhere'
  },
  memoryEvidenceScores: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4px 10px',
    marginTop: 6,
    color: 'var(--text3)',
    fontFamily: 'var(--font-mono)',
    fontSize: 9
  },
  cursor: {
    display: 'inline-block', width: 2, height: '1em',
    background: 'var(--green)', marginLeft: 2, verticalAlign: 'text-bottom',
    animation: 'pulse 0.8s ease infinite'
  }
}
