// A page that brings its own icons keeps the browser from reading the full set, and
// one that appears later, such as the tick after copying, is then missing.
export default defineNuxtPlugin(({ hook, payload }) => {
  hook('app:rendered', () => {
    for (const key of Object.keys(payload.data))
      if (key.startsWith('i-')) delete payload.data[key];
  });
});
