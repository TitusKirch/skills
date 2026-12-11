export default defineNuxtConfig({
  // Only the version switcher leads to these pages, and the crawler that writes
  // the static files does not open it.
  nitro: { prerender: { routes: ['/main'] } }
});
