// Shared House League registration sign-in gate.
(function () {
  let client;
  const getClient = () => {
    if (!window.supabase) throw new Error('My HFF sign-in is unavailable. Please refresh.');
    if (!client) client = window.supabase.createClient(
      'https://wnhzgxnwlmohfldnhhyt.supabase.co',
      'sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY'
    );
    return client;
  };
  const norm = value => String(value || '').trim().toLowerCase();
  function accountUrl(create = false) {
    const page = location.pathname.split('/').pop();
    const next = ['register.html', 'late_register.html'].includes(page) ? page + location.search : 'register.html';
    const params = new URLSearchParams({ next });
    if (create) params.set('create','1');
    return 'account.html?' + params.toString();
  }
  async function getVerifiedUser() {
    const { data, error } = await getClient().auth.getUser();
    if (error || !data?.user?.email || !data.user.email_confirmed_at) return null;
    return data.user;
  }
  async function refreshGate() {
    const gate = document.getElementById('registrationAccountGate');
    const info = document.getElementById('registrationAccountStatus');
    const links = document.getElementById('registrationAccountLinks');
    const email = document.getElementById('parentEmail');
    document.body.classList.add('registration-account-required');
    if (!gate || !info || !links || !email) return null;
    gate.hidden = false;
    info.textContent = 'Checking your My HFF account…';
    links.hidden = true;
    const signIn = document.getElementById('registrationSignIn');
    const create = document.getElementById('registrationCreate');
    const switchLink = document.getElementById('registrationSwitch');
    signIn.href = accountUrl(); create.href = accountUrl(true); switchLink.href = accountUrl();
    let user;
    try { user = await getVerifiedUser(); } catch (_) { user = null; }
    if (!user) {
      info.textContent = 'Sign in or create a My HFF account to register your player.';
      links.hidden = false;
      switchLink.hidden = true;
      return null;
    }
    info.textContent = 'Registering with ' + user.email;
    links.hidden = true;
    switchLink.hidden = false;
    email.value = norm(user.email);
    email.readOnly = true;
    const name = document.getElementById('parentName');
    if (name && !name.value.trim()) {
      name.value = [user.user_metadata?.first_name, user.user_metadata?.last_name].filter(Boolean).join(' ');
    }
    document.body.classList.remove('registration-account-required');
    return user;
  }
  async function checkoutHeaders(registration) {
    const user = await getVerifiedUser();
    if (!user) throw new Error('Please sign in with your confirmed My HFF account and register again.');
    if (norm(registration?.parent?.email) !== norm(user.email)) throw new Error('Your account changed. Please return to registration and start again.');
    const { data, error } = await getClient().auth.getSession();
    if (error || !data?.session?.access_token || data.session.user.id !== user.id) throw new Error('Your sign-in has expired. Please sign in again.');
    return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token };
  }
  window.HFFRegistrationAccount = { refreshGate, checkoutHeaders, getVerifiedUser };
})();
