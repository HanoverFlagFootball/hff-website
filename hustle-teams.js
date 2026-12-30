/* Public and edit-mode rep team lists: Supabase is the sole source of teams. */
(function () {
  'use strict';

  const grid = document.getElementById('hustleTeamGrid');
  if (!grid) return;
  const editing = grid.dataset.teamEditor === 'true';

  function message(text, showAdminLink = false) {
    const notice = document.createElement('div');
    notice.className = 'rep-date-placeholder';
    notice.style.gridColumn = '1 / -1';
    notice.textContent = text;
    if (showAdminLink) {
      const link = document.createElement('a');
      link.href = 'teams-admin.html';
      link.textContent = 'Manage teams →';
      link.style.display = 'inline-block';
      link.style.marginLeft = '8px';
      notice.append(link);
    }
    grid.replaceChildren(notice);
  }

  function card(team) {
    const link = document.createElement('a');
    link.className = 'hustle-team ' + (String(team.gender || '').toLowerCase() === 'girls' ? 'girls' : 'boys');
    link.href = 'hustle-team.html?team=' + encodeURIComponent(team.id) + (editing ? '&edit=1' : '');
    const kicker = document.createElement('span');
    kicker.className = 'team-kicker';
    kicker.textContent = 'HANOVER HUSTLE';
    const name = document.createElement('strong');
    name.textContent = String(team.team_name || '').toUpperCase();
    const action = document.createElement('span');
    action.textContent = editing ? 'Edit this team →' : 'Explore the team →';
    link.append(kicker, name, action);
    return link;
  }

  async function load() {
    grid.setAttribute('aria-busy', 'true');
    message('Loading teams…');
    try {
      const client = supabase.createClient(
        'https://wnhzgxnwlmohfldnhhyt.supabase.co',
        'sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY'
      );
      const { data, error } = await client.from('hff_teams')
        .select('id,season,team_name,division,gender')
        .eq('program', 'rep')
        .eq('active', true)
        .order('season', { ascending: false })
        .order('team_name');
      if (error || !Array.isArray(data)) throw error || new Error('Invalid team list');

      // Preserve the existing newest-active-season policy. An empty result is
      // authoritative: there are no active teams, not a reason to show demo cards.
      const eligible = data.filter(team => team && team.id && String(team.team_name || '').trim() && Number.isFinite(Number(team.season)));
      if (!eligible.length) {
        message(editing ? 'No active Hanover Hustle teams. Create a Rep team in Teams Admin.' : 'No active Hanover Hustle teams at this time.', editing);
        return;
      }
      const newest = Math.max(...eligible.map(team => Number(team.season)));
      const teams = eligible.filter(team => Number(team.season) === newest);
      grid.replaceChildren(...teams.map(card));
    } catch (error) {
      console.warn('Could not load Hustle teams', error);
      message('Team information is temporarily unavailable. Please refresh to try again.');
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  }
  load();
})();
