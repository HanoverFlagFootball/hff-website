(function () {
  'use strict';
  const F = window.HFFArticle;
  const $ = id => document.getElementById(id);
  const url = 'https://wnhzgxnwlmohfldnhhyt.supabase.co';
  const key = 'sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY';
  const id = new URLSearchParams(location.search).get('id');
  const message = text => { $('articleMessage').textContent = text; $('articleMessage').hidden = false; };
  function feedback(sb, row) {
    const root = $('feedback'), prompts = F.questions(row.survey_questions);
    root.hidden = false; $('feedbackLink').hidden = false;
    const heading = F.make('h2', 'Help Shape the Future of HFF'); heading.id = 'feedbackTitle';
    root.append(heading, F.make('p', 'We would love to hear how we can improve your HFF experience.'));
    const form = F.make('form');
    prompts.forEach((question, i) => {
      const fs = F.make('fieldset'), legend = F.make('legend', question);
      fs.append(legend);
      F.options.forEach(option => {
        const label = F.make('label', undefined, 'rating-choice'), input = F.make('input');
        input.type = 'radio'; input.name = 'question' + i; input.value = option; input.required = true;
        label.append(input, document.createTextNode(option)); fs.append(label);
      });
      form.append(fs);
    });
    const commentLabel = F.make('label', 'What else could we do to improve your HFF experience?', 'field-label');
    commentLabel.htmlFor = 'feedbackComment';
    const comment = F.make('textarea'); comment.id = 'feedbackComment'; comment.name = 'comment'; comment.maxLength = 2000;
    comment.placeholder = 'Share your own ideas, suggestions or feedback…'; comment.required = !prompts.length;
    const emailLabel = F.make('label', 'Email address (optional)', 'field-label'); emailLabel.htmlFor = 'feedbackEmail';
    const email = F.make('input'); email.id = 'feedbackEmail'; email.name = 'email'; email.type = 'email';
    email.placeholder = 'If you are open to us following up'; email.maxLength = 254;
    const trap = F.make('div', undefined, 'feedback-trap'); trap.setAttribute('aria-hidden', 'true');
    const hidden = F.make('input'); hidden.name = 'website'; hidden.tabIndex = -1; hidden.autocomplete = 'off';
    trap.append(hidden);
    const button = F.make('button', 'Submit feedback', 'hff-article-button'); button.type = 'submit';
    const state = F.make('p', '', 'feedback-status'); state.setAttribute('role', 'status');
    form.append(commentLabel, comment, emailLabel, email, F.make('p', 'You can submit anonymously. If you provide an email address, HFF may use it to follow up.'), trap, button, state);
    root.append(form);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (button.disabled || !form.reportValidity()) return;
      button.disabled = true; state.textContent = 'Submitting…';
      try {
        const fd = new FormData(form);
        const result = await sb.rpc('submit_hff_article_feedback', {
          p_article_id: String(row.id), p_answers: prompts.map((_, i) => fd.get('question' + i)),
          p_comment: comment.value.trim(), p_email: email.value.trim(), p_honeypot: hidden.value
        });
        if (result.error || result.data !== true) throw result.error || new Error('Submission not accepted');
        form.replaceWith(F.make('p', 'Thank you for helping us improve Hanover Flag Football!', 'feedback-success'));
      } catch (e) {
        state.textContent = 'We could not submit your feedback. Please try again in a moment.';
        button.disabled = false;
      }
    });
  }
  async function init() {
    if (!id || id.length > 128) { message('This article could not be found.'); return; }
    if (!F || !window.supabase) { message('Articles are temporarily unavailable. Please try again later.'); return; }
    const sb = window.supabase.createClient(url, key);
    try {
      const { data: row, error } = await sb.from('homepage_news')
        .select('id,title,description,eyebrow,image_url,image_alt,post_type,article_body,survey_enabled,survey_questions')
        .eq('id', id).eq('published', true).eq('post_type', 'article').maybeSingle();
      if (error) { message('This article could not be loaded. Please try again later.'); return; }
      if (!row) { message('This article is no longer available.'); return; }
      document.title = (row.title || 'Latest from HFF') + ' | Hanover Flag Football';
      document.querySelector('meta[name=description]').content = row.description || 'Latest from Hanover Flag Football.';
      $('articleCategory').textContent = row.eyebrow || 'Latest from HFF';
      $('articleTitle').textContent = row.title || '';
      $('articleDescription').textContent = row.description || '';
      $('articleDescription').hidden = !row.description;
      const src = F.safeUrl(row.image_url, true);
      if (src) { $('articleCover').src = src; $('articleCover').alt = row.image_alt || row.title || ''; $('articleCover').hidden = false; }
      F.render(row.article_body, $('articleBody'));
      $('shareArticle').onclick = async () => {
        try { await navigator.clipboard.writeText(location.href); $('shareStatus').textContent = 'Link copied.'; }
        catch { $('shareStatus').textContent = 'Copy the address from your browser to share this article.'; }
      };
      if (row.survey_enabled) feedback(sb, row);
      $('articleMessage').hidden = true; $('articleShell').hidden = false;
    } catch (e) { message('This article could not be loaded. Please try again later.'); }
  }
  init();
})();
