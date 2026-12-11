export default defineAppConfig({
  duxt: {
    sources: [
      {
        repo: 'TitusKirch/skills',
        path: 'docs',
        generated: [
          {
            type: 'changelog',
            path: 'CHANGELOG.md',
            label: 'Releases',
            navigation: 'navigation'
          }
        ],
        refs: [
          { tag: 'latest', default: true },
          { branch: 'main', status: 'upcoming' }
        ]
      }
    ],
    sourceOptions: { showRepo: false }
  }
});
