/* Safe, deliberately small Markdown renderer shared by the editor and article page.
   Raw HTML is rendered as text, never executed. */
(function () {
  'use strict';
  const options = ['Strongly support', 'Somewhat support', 'No preference', 'Do not support'];
  function safeUrl(value, image = false) {
    const v = String(value ?? '').trim();
    if (!v || /[\x00-\x1f\x7f\\]/.test(v) || v.startsWith('//')) return '';
    if (/^[a-z][a-z\d+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)) return '';
    if (image && v.startsWith('#')) return '';
    try {
      const parsed = new URL(v, document.baseURI);
      if (!['http:', 'https:'].includes(parsed.protocol)) return '';
      return v;
    } catch { return ''; }
  }
  function make(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function inline(container, text) {
    const re = /\[([^\]\n]+)\]\(([^)\n]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
    let offset = 0;
    for (const m of text.matchAll(re)) {
      container.append(document.createTextNode(text.slice(offset, m.index)));
      if (m[1] !== undefined) {
        const href = safeUrl(m[2]);
        if (href) { const a = make('a', m[1]); a.href = href; container.append(a); }
        else container.append(document.createTextNode(m[0]));
      } else {
        container.append(make(m[3] !== undefined ? 'strong' : 'em', m[3] ?? m[4]));
      }
      offset = m.index + m[0].length;
    }
    container.append(document.createTextNode(text.slice(offset)));
  }
  function render(markdown, root) {
    root.replaceChildren();
    const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
    let para = [], list = null, listType = '';
    function flush() {
      if (para.length) {
        const p = make('p'); inline(p, para.join(' ')); root.append(p); para = [];
      }
      list = null; listType = '';
    }
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { flush(); continue; }
      const image = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      const bullet = line.match(/^([-*]|\d+\.)\s+(.+)$/);
      if (image) {
        flush();
        const src = safeUrl(image[2], true);
        if (!src) { const p = make('p', line); root.append(p); continue; }
        const figure = make('figure');
        const img = make('img'); img.src = src; img.alt = image[1]; img.loading = 'lazy';
        figure.append(img); root.append(figure);
      } else if (heading) {
        flush();
        const h = make(heading[1].length === 3 ? 'h3' : 'h2');
        inline(h, heading[2]); root.append(h);
      } else if (bullet) {
        const type = /\d/.test(bullet[1]) ? 'ol' : 'ul';
        if (para.length || type !== listType) flush();
        if (!list) { list = make(type); root.append(list); listType = type; }
        const item = make('li'); inline(item, bullet[2]); list.append(item);
      } else {
        list = null; listType = ''; para.push(line);
      }
    }
    flush();
  }
  function postType(row) {
    if (['article', 'update', 'link'].includes(row?.post_type)) return row.post_type;
    return row?.link_url ? 'link' : 'update';
  }
  function questions(value) {
    return Array.isArray(value) ? value.filter(x => typeof x === 'string').slice(0, 8) : [];
  }
  window.HFFArticle = { safeUrl, make, render, postType, questions, options };
})();
