(() => {
  const isLocalDevelopment = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const apiOrigin = isLocalDevelopment
    ? `${location.protocol}//${location.hostname}:5001`
    : 'https://artverse-dvyo.onrender.com';

  window.ARTVERSE_API_BASE = `${apiOrigin}/api/v1`;
})();