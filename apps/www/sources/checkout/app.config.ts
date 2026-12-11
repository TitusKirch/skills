export default defineAppConfig({
  duxt: {
    sources: [
      {
        path: 'docs',
        version: 'main',
        status: 'upcoming',
        generated: [
          {
            type: 'changelog',
            path: 'CHANGELOG.md',
            label: 'Releases',
            navigation: 'navigation'
          }
        ],
        origin: { repo: 'TitusKirch/skills', ref: 'dev', path: 'docs' }
      },
      // The released docs beside it, so that the version switcher is there too.
      {
        repo: 'TitusKirch/skills',
        path: 'docs',
        refs: [{ tag: 'latest' }]
      }
    ],
    sourceOptions: { defaultRef: 'main', showRepo: false }
  }
});
