/* HFF homepage stories only. The Hustle editor still uses its original path. */
(function () {
  'use strict';
  const F = window.HFFArticle;
  const $ = (root, s) => root.querySelector(s);
  const el = F.make;
  const text = value => String(value ?? '');
  function btn(title, fn, className = 'small-button') {
    const b = el('button', title, className); b.type = 'button'; b.onclick = fn; return b;
  }
  function dateTime(value) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.valueOf()) ? '' : parsed.toLocaleString('en-CA', { dateStyle:'medium', timeStyle:'short' });
  }
  function fileOk(file) {
    if (!file || !['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WEBP or GIF image.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.');
    return file;
  }
  function chooseFile(fn) {
    const input = el('input'); input.type = 'file'; input.accept = 'image/jpeg,image/png,image/webp,image/gif';
    input.hidden = true; document.body.append(input);
    input.addEventListener('change', () => { const f = input.files[0]; input.remove(); if (f) fn(f); });
    input.addEventListener('cancel', () => input.remove()); input.click();
  }
  function csvCell(value) {
    let v = text(value);
    if (/^\s*[=+\-@]/.test(v) || /^[\t\r\n]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  }
  function exportResponses(rows) {
    const columns = ['Submitted', 'Question', 'Rating', 'Additional feedback', 'Email'];
    const data = [columns];
    rows.forEach(row => {
      const answers = Array.isArray(row.answers) && row.answers.length ? row.answers : [{}];
      answers.forEach((a, i) => data.push([row.created_at, a.question, a.rating, i === 0 ? row.comment : '', i === 0 ? row.email : '']));
    });
    const blob = new Blob(['\uFEFF' + data.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = el('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = 'HFF-article-feedback.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async function loadResponses(sb, id) {
    const results = [];
    for (let first = 0; ; first += 200) {
      const { data, error } = await sb.from('hff_article_feedback').select('created_at,answers,comment,email')
        .eq('article_id', text(id)).order('created_at', {ascending:false}).order('id', {ascending:false}).range(first, first + 199);
      if (error) throw error;
      results.push(...(data || []));
      if (!data || data.length < 200) return results;
    }
  }
  function showResponses(root, rows) {
    root.replaceChildren();
    root.append(el('h3', rows.length + ' response' + (rows.length === 1 ? '' : 's')));
    if (!rows.length) { root.append(el('p', 'No feedback has been submitted yet.')); return; }
    root.append(btn('Export responses as CSV', () => exportResponses(rows)));
    const counts = new Map();
    for (const row of rows) for (const answer of Array.isArray(row.answers) ? row.answers : []) {
      if (!counts.has(answer.question)) counts.set(answer.question, new Map());
      const stats = counts.get(answer.question);
      stats.set(answer.rating, (stats.get(answer.rating) || 0) + 1);
    }
    for (const [question, stats] of counts) {
      const box = el('div', undefined, 'response-card');
      box.append(el('strong', question));
      const total = [...stats.values()].reduce((a,b) => a+b,0);
      F.options.forEach(rating => box.append(el('p', rating + ': ' + (stats.get(rating) || 0) + ' (' + Math.round((stats.get(rating)||0)/total*100) + '%)')));
      root.append(box);
    }
    const list = el('div', undefined, 'response-list');
    rows.forEach(row => {
      const card = el('div', undefined, 'response-card');
      card.append(el('strong', dateTime(row.created_at) || 'Response'));
      for (const answer of Array.isArray(row.answers) ? row.answers : []) {
        card.append(el('p', answer.question + '\n' + answer.rating));
      }
      if (row.comment) card.append(el('p', 'Additional feedback: ' + row.comment));
      if (row.email) card.append(el('p', 'Email: ' + row.email));
      list.append(card);
    });
    root.append(list);
  }
  function open(context, row = null) {
    const { sb, upload, onRefresh, status } = context;
    const dialog = el('dialog', undefined, 'hff-story-dialog');
    dialog.setAttribute('aria-labelledby','story-dialog-title');
    const existing = !!row;
    let imageUrl = row?.image_url || null, imageFile = null, previewURL = '', busy = false, changed = false;
    dialog.innerHTML = [
      '<header class="dialog-head"><h2 id="story-dialog-title">Edit story</h2><button type="button" class="small-button" id="storyClose">Close</button></header>',
      '<form id="storyForm">',
      '<div class="dialog-content"><div class="form-grid">',
      '<div class="field"><label for="storyType">Post type</label><select id="storyType"><option value="update">Update</option><option value="article">Article</option><option value="link">Link</option></select></div>',
      '<div class="field"><label for="storyOrder">Display order</label><input id="storyOrder" type="number" step="1" required><p class="help">Smaller numbers appear first.</p></div>',
      '<div class="field"><label for="storyCategory">Category</label><input id="storyCategory" maxlength="80" placeholder="e.g. HFF News"></div>',
      '<div class="field"><label for="storyTitle">Title</label><input id="storyTitle" maxlength="200" required></div>',
      '<div class="field full"><label for="storyDescription">Short description / subtitle</label><textarea id="storyDescription" maxlength="500" rows="3" placeholder="A short introduction for the homepage card"></textarea></div>',
      '<div class="field full"><label>Story image</label><div class="cover-row"><img id="storyCoverPreview" class="cover-preview" alt="Story image preview" hidden><button type="button" id="storyUploadCover" class="small-button">Choose image</button><button type="button" id="storyRemoveCover" class="small-button">Remove image</button></div><p class="help">Landscape JPG, PNG, WEBP or GIF (up to 10 MB).</p></div>',
      '<div class="field full"><label for="storyAlt">Image description (accessibility)</label><input id="storyAlt" maxlength="250" placeholder="Describe the image"></div>',
      '<div class="field full" id="storyLinkFields" hidden><label for="storyLink">Destination URL</label><input id="storyLink" maxlength="2000" placeholder="https://… or rep-home.html"></div>',
      '</div>',
      '<section class="secondary-section" id="storyArticleFields" hidden><h3>Full article</h3><p class="help">Write or paste the article. Use the formatting buttons and the live preview. Headings, paragraphs, lists, links and images are supported.</p>',
      '<div class="format-bar" id="formatBar"></div><div class="editor-grid">',
      '<div><label for="hffArticleBody">Article content</label><textarea id="hffArticleBody" maxlength="100000" spellcheck="true" placeholder="Start writing your article…"></textarea></div>',
      '<div><label>Live preview</label><div id="articlePreview" class="editor-preview hff-article-body"></div></div></div>',
      '<section class="secondary-section"><h3>Community feedback</h3><label><input type="checkbox" id="enableSurvey"> Include a feedback form below this article</label><div id="surveyFields" hidden><p class="help">Add statements or proposals (up to 8). Visitors choose one of four levels of support for each, and can provide their own ideas and an optional email. You may also leave the statements empty for an open-feedback-only form.</p><div id="surveyQuestions"></div><button type="button" class="small-button" id="addSurveyQuestion">+ Add proposal</button></div></section>',
      '</section>',
      '<section class="secondary-section" id="feedbackResultsSection" hidden><h3>Feedback responses</h3><button type="button" id="loadFeedback" class="small-button">View responses</button><div id="feedbackResults"></div></section>',
      '</div><footer class="dialog-actions"><p class="error" id="storyError" role="status"></p><button type="button" class="hff-article-button secondary push" id="saveDraft">Save draft</button><button type="submit" class="hff-article-button" id="publishStory">Publish</button></footer>',
      '</form>'
    ].join('');
    const get = id => $(dialog, '#' + id);
    const form = get('storyForm'), type = get('storyType'), articleBody = get('hffArticleBody'), enabled = get('enableSurvey'), questionBox = get('surveyQuestions');
    get('story-dialog-title').textContent = existing ? 'Edit story' : 'Add story';
    type.value = F.postType(row);
    get('storyOrder').value = row?.sort_order ?? 999;
    get('storyCategory').value = row?.eyebrow ?? (existing ? '' : 'HFF Update');
    get('storyTitle').value = row?.title ?? '';
    get('storyDescription').value = row?.description ?? '';
    get('storyAlt').value = row?.image_alt ?? '';
    get('storyLink').value = row?.link_url ?? '';
    articleBody.value = row?.article_body ?? '';
    enabled.checked = !!row?.survey_enabled;
    get('feedbackResultsSection').hidden = !existing || !row?.article_body;
    get('saveDraft').textContent = row?.published ? 'Unpublish & save draft' : 'Save draft';
    get('publishStory').textContent = row?.published ? 'Save & publish changes' : 'Publish';
    function showCover() {
      const img = get('storyCoverPreview'), src = previewURL || F.safeUrl(imageUrl, true);
      img.hidden = !src;
      if (src) img.src = src; else img.removeAttribute('src');
      get('storyRemoveCover').disabled = !src;
    }
    function releasePreview() {
      if (previewURL) URL.revokeObjectURL(previewURL);
      previewURL = '';
    }
    function close() {
      if (busy) return;
      if (changed && !confirm('Discard unsaved story changes?')) return;
      dialog.close();
    }
    function setBusy(value) {
      busy = value; form.querySelectorAll('button, input, select, textarea').forEach(x => x.disabled = value);
      get('storyClose').disabled = value;
      if (!value) showCover();
    }
    function error(msg) { get('storyError').textContent = msg; }
    function preview() {
      F.render(articleBody.value, get('articlePreview'));
      if (!articleBody.value.trim()) get('articlePreview').append(el('p','Your formatted article will appear here.'));
    }
    function fields() {
      const article = type.value === 'article';
      get('storyArticleFields').hidden = !article;
      get('storyLinkFields').hidden = type.value !== 'link';
      get('surveyFields').hidden = !enabled.checked;
    }
    function addQuestion(value = '') {
      if (questionBox.children.length >= 8) { error('A survey can have up to 8 proposals.'); return; }
      const line = el('div', undefined, 'question-row'), input = el('input');
      input.maxLength = 180; input.placeholder = 'e.g. Numbered jerseys and individual player statistics';
      input.setAttribute('aria-label', 'Feedback proposal'); input.value = value;
      line.append(input, btn('Remove', () => { line.remove(); changed = true; }));
      questionBox.append(line);
    }
    function insert(before, after = '', placeholder = '') {
      const start = articleBody.selectionStart, end = articleBody.selectionEnd;
      const selected = articleBody.value.slice(start, end) || placeholder;
      articleBody.setRangeText(before + selected + after, start, end, 'end');
      changed = true; articleBody.focus(); preview();
    }
    const bar = get('formatBar');
    bar.append(
      btn('Heading', () => insert('\n\n## ', '\n\n', 'Heading')),
      btn('Bold', () => insert('**', '**', 'Bold text')),
      btn('Italic', () => insert('*', '*', 'Italic text')),
      btn('Bullet', () => insert('\n- ', '\n', 'List item')),
      btn('Link', () => insert('[', '](https://example.com)', 'Link text')),
      btn('Add article image', () => chooseFile(async file => {
        try {
          fileOk(file); setBusy(true); error('Uploading article image…');
          const url = await upload(file, 'hff/news');
          const alt = (file.name.replace(/\.[^.]+$/,'').replace(/[\[\]]/g,'') || 'HFF article image');
          articleBody.disabled = false;
          insert('\n\n![' + alt + '](' + url + ')\n\n'); error('');
        } catch (e) { error('Image upload failed: ' + e.message); }
        finally { setBusy(false); }
      }))
    );
    get('storyUploadCover').onclick = () => chooseFile(file => {
      try { fileOk(file); releasePreview(); imageFile = file; previewURL = URL.createObjectURL(file); changed = true; showCover(); error(''); }
      catch (e) { error(e.message); }
    });
    get('storyRemoveCover').onclick = () => { imageUrl = null; imageFile = null; releasePreview(); changed = true; showCover(); };
    get('storyClose').onclick = close;
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('close', () => { releasePreview(); dialog.remove(); });
    dialog.addEventListener('input', () => { changed = true; });
    type.addEventListener('change', fields); enabled.addEventListener('change', fields);
    articleBody.addEventListener('input', preview);
    get('addSurveyQuestion').onclick = () => { addQuestion(); changed = true; };
    F.questions(row?.survey_questions).forEach(q => addQuestion(q));
    get('loadFeedback').onclick = async () => {
      const results = get('feedbackResults'), load = get('loadFeedback');
      load.disabled = true; results.textContent = 'Loading responses…';
      try { showResponses(results, await loadResponses(sb, row.id)); }
      catch (e) { results.textContent = 'Could not load feedback: ' + e.message; }
      finally { load.disabled = false; }
    };
    async function save(published) {
      if (busy) return;
      error('');
      if (!form.reportValidity()) return;
      const title = get('storyTitle').value.trim();
      if (!title) { error('Enter a title.'); return; }
      const order = Number(get('storyOrder').value);
      if (!Number.isInteger(order) || order < -2147483648 || order > 2147483647) { error('Enter a valid whole-number display order.'); return; }
      const isArticle = type.value === 'article', isLink = type.value === 'link';
      const link = isLink ? F.safeUrl(get('storyLink').value) : null;
      if (isLink && published && !link) { error('Enter a valid link URL before publishing.'); return; }
      if (isArticle && published && !articleBody.value.trim()) { error('Add your full article before publishing.'); return; }
      const survey = isArticle && enabled.checked;
      const questions = [...questionBox.querySelectorAll('input')].map(x => x.value.trim()).filter(Boolean);
      if (survey && new Set(questions).size !== questions.length) { error('Each feedback proposal must be different.'); return; }
      if (row?.published && !published && !confirm('Remove this story from the public homepage and save it as a draft?')) return;
      // Retain body and feedback prompts when switching types; disable their public display.
      const payload = {
        title, eyebrow:get('storyCategory').value.trim(), description:get('storyDescription').value.trim(),
        image_alt:get('storyAlt').value.trim(), sort_order:order, published,
        post_type:type.value, link_url:isLink ? (link || null) : null,
        article_body:articleBody.value, survey_enabled:survey, survey_questions:questions
      };
      setBusy(true);
      try {
        if (imageFile) {
          error('Uploading story image…'); imageUrl = await upload(imageFile, 'hff/news');
          imageFile = null; releasePreview();
        }
        payload.image_url = imageUrl;
        error('Saving story…');
        const result = existing
          ? await sb.from('homepage_news').update(payload).eq('id', row.id).select('id').maybeSingle()
          : await sb.from('homepage_news').insert(payload).select('id').single();
        if (result.error || !result.data) throw result.error || new Error('No row was saved. Check administrator permissions.');
        changed = false; busy = false; dialog.close();
        status(published ? 'Story saved and published' : 'Story saved as a draft');
        await onRefresh();
      } catch (e) {
        error('Could not save: ' + e.message); setBusy(false);
      }
    }
    form.addEventListener('submit', e => { e.preventDefault(); save(true); });
    get('saveDraft').onclick = () => save(false);
    fields(); preview(); showCover();
    document.body.append(dialog); dialog.showModal();
  }
  function render(context) {
    const { root, items, sb, onRefresh, status, showError } = context;
    root.replaceChildren();
    items.forEach(row => {
      const card = el('article', undefined, 'story-card ve-card');
      const src = F.safeUrl(row.image_url, true);
      if (src) { const img = el('img'); img.src = src; img.alt = row.image_alt || row.title || ''; card.append(img); }
      const copy = el('div', undefined, 'story-copy');
      if (row.eyebrow) copy.append(el('div', row.eyebrow, 'eyebrow'));
      copy.append(el('h3', row.title || 'Untitled story'), el('p', row.description || ''));
      card.append(copy);
      const actions = el('div', undefined, 'hff-story-post-actions');
      actions.append(btn('Edit', () => open(context, row), ''), el('span', F.postType(row) + ' · ' + (row.published ? 'Published' : 'Draft'), 'post-state'));
      if (F.postType(row) === 'article' && row.published) {
        const a = el('a', 'Read article'); a.href = 'article.html?id=' + encodeURIComponent(row.id);
        a.target = '_blank'; a.rel = 'noopener'; a.style.fontSize = '.78rem'; actions.append(a);
      }
      const remove = btn('×', async () => {
        if (!confirm('Delete this story? It will be removed from the homepage. Any feedback already collected will be retained in the database.')) return;
        remove.disabled = true;
        const { error } = await sb.from('homepage_news').delete().eq('id', row.id);
        if (error) { remove.disabled = false; showError('Could not delete story', error); return; }
        await onRefresh(); status('Story deleted');
      }, 've-delete');
      remove.title = 'Delete story'; remove.setAttribute('aria-label','Delete story');
      card.append(actions, remove); root.append(card);
    });
    const add = btn('+ Add story', () => open(context), 've-add ve-add-button');
    root.append(add);
  }
  window.HFFStoryEditor = { render };
})();
