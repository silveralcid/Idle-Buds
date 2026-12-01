import type { Page } from '@playwright/test'

export interface A11yViolation { selector: string; rule: string; reason: string }

/**
 * Dependency-free accessibility audit. It runs inside the page and checks structure; colour contrast is a separate pass, `auditContrast`, below:
 *  - name: buttons, links, inputs, selects, textareas, summaries and interactive roles have an accessible name
 *  - label: form fields (not hidden/button-like) have a label, aria-label or aria-labelledby
 *  - duplicate-id: no two elements share an id
 *  - heading-skip: headings inside <main> do not skip levels downward (h1 -> h3)
 *  - image-name: content img/svg/role=img have alt text or a label unless aria-hidden
 *  - hidden-focusable: nothing focusable lives inside aria-hidden="true"
 * Invisible (display:none / visibility:hidden) elements are ignored, except for duplicate ids.
 * An open modal <dialog> makes the rest of the page inert, so only the dialog is audited while one is open.
 */
export async function auditPage(page: Page): Promise<A11yViolation[]> {
  return page.evaluate(() => {
    const out: { selector: string; rule: string; reason: string }[] = []
    const describe = (element: Element) => {
      const id = element.id ? `#${element.id}` : ''
      const cls = typeof element.className === 'string' && element.className ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''
      const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)
      return `${element.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`
    }
    const report = (element: Element, rule: string, reason: string) => out.push({ selector: describe(element), rule, reason })
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
    const root: ParentNode = dialog ?? document
    const visible = (element: Element) => {
      if (!(element as HTMLElement).getClientRects().length) return false
      const style = getComputedStyle(element)
      return style.visibility !== 'hidden' && style.display !== 'none'
    }
    const byIds = (ids: string | null) => (ids ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter((e): e is HTMLElement => Boolean(e))
    const textOf = (element: Element): string => {
      let text = ''
      for (const node of element.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) text += node.textContent
        else if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true') {
          if (node.tagName === 'IMG') text += node.getAttribute('alt') ?? ''
          else text += node.getAttribute('aria-label') ?? textOf(node)
        }
      }
      return text.trim()
    }
    const labelsOf = (element: Element) => (element as HTMLInputElement).labels ? [...(element as HTMLInputElement).labels!] : []
    const accessibleName = (element: Element): string => {
      const labelled = byIds(element.getAttribute('aria-labelledby')).map(textOf).join(' ').trim()
      if (labelled) return labelled
      const aria = element.getAttribute('aria-label')?.trim()
      if (aria) return aria
      const fromLabels = labelsOf(element).map(textOf).join(' ').trim()
      if (fromLabels) return fromLabels
      if (element.tagName === 'IMG' && element.getAttribute('alt')?.trim()) return element.getAttribute('alt')!.trim()
      if (element.tagName.toLowerCase() === 'svg') {
        const title = element.querySelector('title')?.textContent?.trim()
        if (title) return title
      }
      const content = textOf(element)
      if (content) return content
      return element.getAttribute('title')?.trim() ?? ''
    }

    // name: interactive controls
    const interactive = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=checkbox], [role=switch], [role=menuitem], [role=option], [role=combobox], [role=textbox], [role=slider], [role=progressbar], progress, meter'
    for (const element of root.querySelectorAll(interactive)) {
      if (!visible(element) || element.closest('[aria-hidden="true"]')) continue
      if (!accessibleName(element)) report(element, 'name', 'interactive element has no accessible name')
    }

    // label: form fields
    for (const field of root.querySelectorAll<HTMLInputElement>('input, select, textarea')) {
      if (!visible(field) || field.closest('[aria-hidden="true"]')) continue
      if (field.tagName === 'INPUT' && ['hidden', 'submit', 'button', 'reset', 'image'].includes(field.type)) continue
      if (!field.labels?.length && !field.getAttribute('aria-label')?.trim() && !byIds(field.getAttribute('aria-labelledby')).length) {
        report(field, 'label', 'form field has no <label>, aria-label or aria-labelledby')
      }
    }

    // duplicate ids (whole document: ids collide regardless of dialog state)
    const seen = new Map<string, Element>()
    for (const element of document.querySelectorAll('[id]')) {
      if (seen.has(element.id)) report(element, 'duplicate-id', `id "${element.id}" is used more than once`)
      else seen.set(element.id, element)
    }

    // heading levels inside main
    if (!dialog) {
      let previous = 0
      for (const heading of document.querySelectorAll('main h1, main h2, main h3, main h4, main h5, main h6, main [role=heading][aria-level]')) {
        if (!visible(heading) || heading.closest('[aria-hidden="true"]')) continue
        const level = heading.getAttribute('aria-level') ? Number(heading.getAttribute('aria-level')) : Number(heading.tagName[1])
        if (previous && level > previous + 1) report(heading, 'heading-skip', `h${previous} is followed by h${level}`)
        previous = level
      }
    }

    // images used as content
    for (const image of root.querySelectorAll('img, svg, [role=img]')) {
      if (!visible(image) || image.closest('[aria-hidden="true"]') || image.getAttribute('role') === 'presentation' || image.getAttribute('role') === 'none') continue
      if (image.tagName === 'IMG' && image.getAttribute('alt') !== null) continue
      if (!accessibleName(image)) report(image, 'image-name', 'image/icon has no alt text or label and is not aria-hidden')
    }

    // focusable inside aria-hidden
    const focusableSelector = 'a[href], button, input, select, textarea, summary, [tabindex]'
    for (const element of document.querySelectorAll('[aria-hidden="true"]')) {
      const focusable = element.matches(focusableSelector) ? [element] : [...element.querySelectorAll(focusableSelector)]
      for (const item of focusable) {
        const disabled = (item as HTMLButtonElement).disabled || item.getAttribute('tabindex') === '-1'
        if (!disabled && !item.closest('[inert]') && visible(item)) report(item, 'hidden-focusable', 'focusable element is inside aria-hidden="true"')
      }
    }
    return out
  })
}

export function formatViolations(violations: A11yViolation[]) {
  return violations.map((violation) => `[${violation.rule}] ${violation.selector}: ${violation.reason}`).join('\n')
}

export interface ContrastFailure { selector: string; foreground: string; background: string; ratio: number; required: number; size: string }
export interface ContrastNote { selector: string; reason: string; /** Skips only: worst ratio over the gradient's colour stops (informational, not a pass). */ estimate?: number; required?: number }
export interface ContrastReport { checked: number; failures: ContrastFailure[]; skipped: ContrastNote[]; exempt: ContrastNote[] }

/**
 * Dependency-free WCAG 2.x text-contrast pass, run inside the page. For every visible, non-aria-hidden element with its own text
 * (plus filled inputs/selects/textareas and placeholders) it composites the text colour over the effective background: ancestor
 * backgrounds are layered over the first opaque one (falling back to the root, then white), each layer's alpha scaled by the
 * cumulative `opacity` of its element and ancestors. Thresholds: 4.5:1, or 3:1 for large text (>= 24px, or >= 18.66px at weight >= 700).
 *  - skipped: a background-image/gradient lies between the text and the first opaque colour, so the ratio cannot be computed. Never a pass.
 *  - exempt: disabled controls (WCAG 1.4.3 exempts inactive components). Never a pass or a failure.
 * Known limit: only ancestor backgrounds are considered, not absolutely positioned siblings painted underneath, and pseudo-element text is ignored.
 * An open modal <dialog> makes the rest of the page inert, so only the dialog is audited while one is open.
 */
export async function auditContrast(page: Page): Promise<ContrastReport> {
  return page.evaluate(() => {
    const report = { checked: 0, failures: [] as ContrastFailure[], skipped: [] as ContrastNote[], exempt: [] as ContrastNote[] }
    type Rgba = [number, number, number, number]
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    // Resolves any CSS colour syntax Chromium may report (rgb, color(), oklab...) to 8-bit RGBA by painting it.
    const parse = (value: string): Rgba => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = '#000'
      context.fillStyle = value
      context.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
      return a === 0 ? [0, 0, 0, 0] : [r, g, b, a / 255]
    }
    const over = (top: Rgba, base: Rgba): Rgba => {
      const alpha = top[3] + base[3] * (1 - top[3])
      if (alpha === 0) return [0, 0, 0, 0]
      const mix = (i: number) => (top[i] * top[3] + base[i] * base[3] * (1 - top[3])) / alpha
      return [mix(0), mix(1), mix(2), alpha]
    }
    const luminance = ([r, g, b]: Rgba) => {
      const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }
    const hex = (c: Rgba) => `#${[0, 1, 2].map((i) => Math.round(c[i]).toString(16).padStart(2, '0')).join('')}`
    const describe = (element: Element) => {
      const id = element.id ? `#${element.id}` : ''
      const cls = typeof element.className === 'string' && element.className ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''
      const parent = element.parentElement
      const parentClass = parent && typeof parent.className === 'string' && parent.className ? `.${parent.className.trim().split(/\s+/)[0]}` : ''
      const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)
      return `${parent ? parent.tagName.toLowerCase() + parentClass + ' > ' : ''}${element.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`
    }
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
    const root: ParentNode = dialog ?? document
    const visible = (element: Element) => {
      const rects = (element as HTMLElement).getClientRects()
      if (!rects.length || rects[0].width <= 1 || rects[0].height <= 1) return false
      const style = getComputedStyle(element)
      return style.visibility !== 'hidden' && style.display !== 'none'
    }
    const hasOwnText = (element: Element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
    const isDisabled = (element: Element) => Boolean(element.closest(':disabled, [aria-disabled="true"]'))

    // Effective backdrop behind an element: layers from the root down, each alpha scaled by cumulative opacity.
    const backdrop = (element: Element) => {
      const chain: Element[] = []
      for (let node: Element | null = element; node; node = node.parentElement) chain.unshift(node)
      let cumulative = 1
      const cumulativeAt = chain.map((node) => (cumulative *= Number(getComputedStyle(node).opacity)))
      let base: Rgba = [0, 0, 0, 0]
      let imageReason = ''
      const stops: Rgba[] = []
      let opaqueFound = false
      for (let i = chain.length - 1; i >= 0 && !opaqueFound; i--) {
        const style = getComputedStyle(chain[i])
        const image = style.backgroundImage
        if (image && image !== 'none') {
          imageReason = `background-image on ${describe(chain[i]).split(' "')[0]}`
          for (const stop of image.match(/(?:rgba?|color|oklab|oklch|lab|lch|hsla?)\([^)]*\)/g) ?? []) stops.push(parse(stop))
        }
        const color = parse(style.backgroundColor)
        const layer: Rgba = [color[0], color[1], color[2], color[3] * cumulativeAt[i]]
        base = over(base, layer) // nearer layers sit on top of farther ones, so fold outward
        if (color[3] >= 1 && cumulativeAt[i] >= 1) opaqueFound = true
      }
      if (!opaqueFound) base = over(base, [255, 255, 255, 1])
      return { color: base, imageReason, stops, opacity: cumulativeAt[chain.length - 1] }
    }

    const consider = (element: Element, foreground: string, placeholder = false) => {
      const style = getComputedStyle(element)
      const label = placeholder ? `${describe(element)} (placeholder)` : describe(element)
      if (isDisabled(element)) { report.exempt.push({ selector: label, reason: 'disabled control (WCAG 1.4.3 exempts inactive components)' }); return }
      const { color: background, imageReason, stops, opacity } = backdrop(element)
      const fg = parse(foreground)
      if (fg[3] === 0) return
      const ratioOver = (backing: Rgba) => {
        const text = over([fg[0], fg[1], fg[2], fg[3] * opacity], backing)
        const [light, dark] = [luminance(text), luminance(backing)].sort((a, b) => b - a)
        return (light + 0.05) / (dark + 0.05)
      }
      if (imageReason) {
        // Not a pass: the exact backdrop is unknown. The estimate (worst case over each gradient stop laid on the solid colour beneath) is informational.
        const estimate = Math.min(ratioOver(background), ...stops.map((stop) => ratioOver(over(stop, background))))
        const size = parseFloat(style.fontSize)
        const required = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5
        report.skipped.push({ selector: label, reason: `${imageReason}; ratio not computed`, estimate: Math.round(estimate * 100) / 100, required })
        return
      }
      const text = over([fg[0], fg[1], fg[2], fg[3] * opacity], background)
      const ratio = ratioOver(background)
      const size = parseFloat(style.fontSize)
      const weight = Number(style.fontWeight) || 400
      const large = size >= 24 || (size >= 18.66 && weight >= 700)
      const required = large ? 3 : 4.5
      report.checked++
      if (ratio + 1e-9 < required) {
        report.failures.push({ selector: label, foreground: hex(text), background: hex(background), ratio: Math.round(ratio * 100) / 100, required, size: `${size}px/${weight}${large ? ' large' : ''}` })
      }
    }

    for (const element of root.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION', 'OPTGROUP', 'TITLE', 'DEFS'].includes(element.tagName)) continue
      if (element.closest('[aria-hidden="true"]') || !visible(element)) continue
      const field = element as HTMLInputElement
      const isField = ['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName)
      if (isField && !['checkbox', 'radio', 'range', 'hidden', 'file', 'color'].includes(field.type)) {
        if (field.value) consider(element, getComputedStyle(element).color)
        else if (field.placeholder) consider(element, getComputedStyle(element, '::placeholder').color, true)
        continue
      }
      if (!hasOwnText(element)) continue
      const svg = element instanceof SVGElement
      const fill = svg ? getComputedStyle(element).fill : ''
      if (svg && (fill === 'none' || fill.startsWith('url('))) { report.skipped.push({ selector: describe(element), reason: 'SVG text with non-solid fill; ratio not computed' }); continue }
      consider(element, svg ? fill : getComputedStyle(element).color)
    }
    return report
  })
}

export function formatContrast(report: ContrastReport) {
  return report.failures.map((f) => `[contrast] ${f.selector}: ${f.foreground} on ${f.background} = ${f.ratio}:1 (needs ${f.required}:1, ${f.size})`).join('\n')
}
