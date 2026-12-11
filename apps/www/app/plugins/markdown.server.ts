// "Copy page" and llms.txt lead to a page's address with `.md` at the end. duxt
// answers those on a server; a static site needs them written as files.
export default defineNuxtPlugin(() => {
  const { path } = useRoute();
  if (!path.endsWith('.html')) prerenderRoutes(`${path}.md`);
});
