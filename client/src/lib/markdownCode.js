// react-markdown v9 uebergibt kein `inline`-Prop mehr an `code`.
// Echte Codebloecke (fenced oder eingerueckt) liegen im HAST immer als
// `<pre><code>...</code></pre>` vor; Inline-Code steht direkt als `<code>`.
export function extractPreCodeBlock(preNode) {
  const codeNode = preNode?.children?.find(
    child => child?.type === 'element' && child.tagName === 'code'
  )

  if (!codeNode) return null

  const rawClassName = Array.isArray(codeNode.properties?.className)
    ? codeNode.properties.className.join(' ')
    : String(codeNode.properties?.className || '')
  const lang = /language-([^\s]+)/.exec(rawClassName)?.[1] || 'text'
  const rawText = collectHastText(codeNode)

  return {
    lang,
    code: rawText.replace(/\n$/, '')
  }
}

function collectHastText(node) {
  if (!node) return ''
  if (node.type === 'text') return String(node.value ?? '')
  if (!Array.isArray(node.children)) return ''
  return node.children.map(collectHastText).join('')
}
