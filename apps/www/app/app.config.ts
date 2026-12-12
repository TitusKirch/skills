export default defineAppConfig({
  duxt: {
    title: 'TitusKirch skills',
    logo: {
      src: '/wordmark.svg',
      srcDark: '/wordmark-dark.svg',
      alt: 'TitusKirch skills'
    },
    ogImage: { accent: '#2dd4bf', theme: 'dark' },
    since: { hideOlder: false },
    locales: ['en-GB'],
    // The answer would go nowhere: the site is static and collects nothing.
    feedback: false,
    // No single docs page here: it would become a section of its own and lose its
    // sidebar.
    navigation: [
      { label: 'Docs', icon: 'lucide:book-open-text' },
      // Built from CHANGELOG.md, see `generated` in `sources/`.
      { label: 'Releases', to: '/releases', icon: 'lucide:tag' }
    ],
    feed: { path: '/releases', title: 'TitusKirch skills releases' },
    sidebar: { pageIcons: false },
    // Nobody needs the decisions to use the skills, so they stand with the other
    // pages about the project.
    decisionLog: { section: 'contributing' },
    sections: [
      { label: 'Concepts', to: '/concepts', icon: 'lucide:compass' },
      { label: 'Guides', to: '/guides', icon: 'lucide:book-open' },
      {
        label: 'Contributing',
        to: '/contributing',
        icon: 'lucide:git-pull-request'
      }
    ],
    links: [
      {
        icon: 'simple-icons:github',
        to: 'https://github.com/TitusKirch/skills',
        label: 'GitHub'
      }
    ],
    legal: {
      imprint: 'https://kirch.dev/impressum',
      privacyPolicy: 'https://kirch.dev/datenschutz'
    },
    footer: {
      copyright: `© ${new Date().getFullYear()} IT-Dienstleistungen Titus Kirch`
    },
    landing: {
      headline: 'Agent skills that work as one loop',
      description:
        'Reusable skills for Claude Code, Codex, Cursor, OpenCode and friends: issues, implementation, review, docs and repository upkeep, all read from one committed config.',
      command: {
        sync: 'package-manager',
        choices: [
          { label: 'npm', command: 'npx skills add TitusKirch/skills' },
          { label: 'pnpm', command: 'pnpm dlx skills add TitusKirch/skills' },
          { label: 'yarn', command: 'yarn dlx skills add TitusKirch/skills' },
          { label: 'bun', command: 'bunx skills add TitusKirch/skills' }
        ]
      },
      actions: [
        {
          label: 'Get started',
          to: '/guides/run-the-ai-work-loop',
          icon: 'lucide:arrow-right'
        },
        {
          label: 'How the skills connect',
          to: '/concepts/skill-interplay',
          icon: 'lucide:network',
          variant: 'outline'
        }
      ],
      features: [
        {
          title: 'One loop from issue to merge',
          description:
            'Refine an issue, implement it, review it in a fresh agent and hand it back until it is accepted.',
          icon: 'lucide:refresh-cw'
        },
        {
          title: 'Plan first, write after a yes',
          description:
            'Every skill that changes something shows its plan and waits for confirmation, or stops at the plan when asked.',
          icon: 'lucide:list-checks'
        },
        {
          title: 'One committed config',
          description:
            '.tituskirch-skills.json picks the forge, tracker, language and conventions for every skill in the repo.',
          icon: 'lucide:file-cog'
        },
        {
          title: 'Any coding agent',
          description:
            'Installed with skills.sh into Claude Code, Codex, Cursor, OpenCode and other agents that read skills.',
          icon: 'lucide:bot'
        },
        {
          title: 'Docs and upkeep included',
          description:
            'READMEs, docs trees, ADRs, dependencies, branches and releases are maintained by skills of their own.',
          icon: 'lucide:wrench'
        },
        {
          title: 'GitHub, GitLab, Linear or files',
          description:
            'Issues live where the repo keeps them; the config names the tracker and host per repository.',
          icon: 'lucide:git-branch'
        }
      ]
    }
  }
});
