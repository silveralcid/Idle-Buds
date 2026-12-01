import type { Page } from '@playwright/test'

export interface A11yViolation { selector: string; rule: string; reason: string }

/**
 * Dependency-free accessibility audit. It runs inside the page and checks structure only (no colour contrast):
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
