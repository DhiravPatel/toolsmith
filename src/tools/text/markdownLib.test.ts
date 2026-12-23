import { describe, expect, it } from 'vitest'
import { buildHtmlDocument, documentTitle, markdownStats, renderMarkdown, Slugger, slugify } from './markdownLib'

describe('slugify', () => {
  it('follows GitHub rules', () => {
    expect(slugify('Hello World')).toBe('hello-world')
    expect(slugify('What’s new in v2.0?')).toBe('whats-new-in-v20')
    expect(slugify('  API_reference -- Part 1 ')).toBe('api_reference----part-1')
    expect(slugify('Café & Crème')).toBe('café--crème')
  })
})

describe('Slugger', () => {
  it('deduplicates', () => {
    const s = new Slugger()
    expect([s.slug('Intro'), s.slug('Intro'), s.slug('Intro'), s.slug('Intro 1')]).toEqual(['intro', 'intro-1', 'intro-2', 'intro-1-1'])
  })
  it('falls back for empty headings', () => {
    expect(new Slugger().slug('!!!')).toBe('section')
  })
})

describe('renderMarkdown', () => {
  it('adds heading ids from plain text', () => {
    const { html, headings } = renderMarkdown('# Hello *World*\n\n## Hello World\n\n### `code` & more')
    expect(headings).toEqual([
      { depth: 1, text: 'Hello World', id: 'hello-world' },
      { depth: 2, text: 'Hello World', id: 'hello-world-1' },
      { depth: 3, text: 'code & more', id: 'code--more' },
    ])
    expect(html).toContain('<h1 id="hello-world">Hello <em>World</em></h1>')
  })
  it('renders GFM features', () => {
    const { html } = renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n~~old~~')
    expect(html).toContain('<table>')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('<del>old</del>')
  })
  it('opens external links in a new tab, keeps anchors in page', () => {
    const { html } = renderMarkdown('[ext](https://example.com "T") [in](#intro)')
    expect(html).toContain('<a href="https://example.com" title="T" target="_blank" rel="noopener noreferrer">ext</a>')
    expect(html).toContain('<a href="#intro">in</a>')
  })
})

describe('stats and export', () => {
  it('counts words, ignoring markup and URLs', () => {
    expect(markdownStats('# Title\n\nSome **bold** [link text](https://x.y/z) here.').words).toBe(6)
  })
  it('picks a document title', () => {
    expect(documentTitle([{ depth: 2, text: 'B', id: 'b' }, { depth: 1, text: 'A', id: 'a' }])).toBe('A')
    expect(documentTitle([])).toBe('Document')
  })
  it('builds a standalone document with an escaped title', () => {
    const doc = buildHtmlDocument('<x>', '<p>hi</p>')
    expect(doc).toMatch(/^<!doctype html>/)
    expect(doc).toContain('<title>&lt;x&gt;</title>')
    expect(doc).toContain('<p>hi</p>')
  })
})
