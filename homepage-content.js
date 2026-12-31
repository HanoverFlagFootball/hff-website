(() => {
  const SUPABASE_URL = 'https://wnhzgxnwlmohfldnhhyt.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY';

  function esc(s='') { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function safeHref(url='') {
    const v = String(url).trim();
    if (!v) return '#';
    if (/^[a-z][a-z\d+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)) return '#';
    if (v.startsWith('//') || /[\x00-\x1f\x7f\\]/.test(v)) return '#';
    try { const parsed = new URL(v, document.baseURI); return ['http:', 'https:'].includes(parsed.protocol) ? v : '#'; } catch { return '#'; }
  }
  function mediaUrl(v='') { return String(v ?? '').trim(); }

  async function run() {
    if (!window.supabase || !document.getElementById('latestStories')) return;
    const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    try {
      const [{ data: news, error: newsErr }, { data: dates, error: datesErr }, { data: settings, error: settingsErr }] = await Promise.all([
        sb.from('homepage_news').select('id,title,description,eyebrow,image_url,image_alt,link_url,post_type').eq('published', true).order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
        sb.from('homepage_dates').select('*').eq('published', true).order('sort_order', { ascending: true }).order('event_date', { ascending: true }),
        sb.from('homepage_settings').select('*').eq('id', 'hero').maybeSingle()
      ]);

      const editingHff = window.HFF_VISUAL_EDITOR?.mode === 'hff';
      if (!editingHff && !newsErr && news) {
        document.getElementById('latestStories').innerHTML = news.map(item => {
          const type = item.post_type || (item.link_url ? 'link' : 'update');
          const href = type === 'article' ? 'article.html?id=' + encodeURIComponent(item.id) :
            (type === 'link' && item.link_url ? safeHref(item.link_url) : '');
          const body = `${item.image_url ? `<img src="${esc(mediaUrl(item.image_url))}" alt="${esc(item.image_alt || item.title || 'HFF update')}" loading="lazy">` : ''}<div class="story-copy">${item.eyebrow ? `<div class="eyebrow">${esc(item.eyebrow)}</div>` : ''}<h3>${esc(item.title || '')}</h3>${item.description ? `<p>${esc(item.description)}</p>` : ''}${type === 'article' ? '<p style="margin-top:8px;font-weight:800;color:var(--ink,#111)">Read article →</p>' : ''}</div>`;
          return `<article class="story-card">${href && href !== '#' ? `<a href="${esc(href)}" style="text-decoration:none;display:block">${body}</a>` : body}</article>`;
        }).join('') || '<p>No recent announcements.</p>';
      }

      if (!editingHff && !datesErr && dates) {
        document.getElementById('importantDatesList').innerHTML = dates.map(item => `
          <div class="date-item">
            <div class="date-thumb">${item.image_url ? `<img src="${esc(mediaUrl(item.image_url))}" alt="${esc(item.image_alt || item.title || 'Important date')}" loading="lazy">` : ''}</div>
            <div class="date-copy">
              <h3>${item.link_url ? `<a href="${esc(safeHref(item.link_url))}" style="text-decoration:none">${esc(item.title || '')}</a>` : esc(item.title || '')}</h3>
              ${item.description ? `<p>${esc(item.description)}</p>` : ''}
            </div>
          </div>`).join('') || '<p>No upcoming important dates.</p>';
      }

      if (!window.HFF_HERO_LOCAL_OVERRIDE && !settingsErr && settings) {
        const hero = document.querySelector('.hero-feature');
        const video = document.getElementById('heroVideo');
        const fallback = document.getElementById('heroFallback');
        if (hero) {
          hero.style.setProperty('--hero-pos-desktop', settings.desktop_position || 'center center');
          hero.style.setProperty('--hero-pos-mobile', settings.mobile_position || 'center center');
        }
        if (fallback) {
          if (settings.poster_url) {
            fallback.src = settings.poster_url;
            fallback.style.display = 'block';
            fallback.alt = settings.poster_alt || 'Hanover Flag Football action';
          } else {
            fallback.removeAttribute('src');
            fallback.style.display = 'none';
          }
        }
        if (video) {
          if (settings.video_enabled && settings.video_url) {
            const source = video.querySelector('source');
            if (source && source.src !== settings.video_url) {
              source.src = settings.video_url;
              video.load();
            }
            video.hidden = false;
            video.play().catch(() => {});
          } else {
            video.pause();
            video.hidden = true;
          }
        }
      }
    } catch (e) {
      console.warn('Homepage CMS content unavailable; using built-in fallback content.', e);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
