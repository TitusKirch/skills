import { groupings } from '../../../skills.sh.json';

const skillCount = groupings.reduce(
  (count, group) => count + group.skills.length,
  0
);

export default defineAppConfig({
  duxt: {
    title: 'TitusKirch skills',
    logo: {
      src: '/wordmark.svg',
      srcDark: '/wordmark-dark.svg',
      alt: 'TitusKirch skills'
    },
    ogImage: { accent: '#2dd4bf', theme: 'dark' },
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
      { label: 'Get started', to: '/getting-started', icon: 'lucide:rocket' },
      { label: 'AI work loop', to: '/ai-work-loop', icon: 'lucide:refresh-cw' },
      {
        label: 'Issues and sessions',
        to: '/issues-and-sessions',
        icon: 'lucide:list-checks'
      },
      {
        label: 'Commits and releases',
        to: '/commits-and-releases',
        icon: 'lucide:git-commit-horizontal'
      },
      { label: 'Repository upkeep', to: '/repo-upkeep', icon: 'lucide:wrench' },
      { label: 'Writing', to: '/writing', icon: 'lucide:pen-line' },
      {
        label: 'Media and branding',
        to: '/media-and-branding',
        icon: 'lucide:image'
      },
      {
        label: 'Configure and check',
        to: '/configure-and-check',
        icon: 'lucide:settings'
      },
      { label: 'Concepts', to: '/concepts', icon: 'lucide:compass' },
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
      badge: {
        label: '{version} released',
        icon: 'lucide:rocket',
        variant: 'default',
        to: '/releases'
      },
      headline: 'Agent skills that work as one loop',
      description:
        'Refine issues, implement changes, and review the result with reusable skills for Claude Code, Codex, Cursor, and OpenCode.',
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
          to: '/getting-started/use-a-coding-agent',
          icon: 'lucide:arrow-right'
        },
        {
          label: 'How the skills connect',
          to: '/concepts/skill-interplay',
          icon: 'lucide:network',
          variant: 'outline'
        }
      ],
      stats: [
        { value: String(skillCount), label: 'skills', icon: 'lucide:layers' },
        // See $defs.issueShape.properties.tracker in tituskirch-skills.schema.json.
        { value: '4', label: 'issue trackers', icon: 'lucide:list-checks' },
        // LICENSE and package.json's "license".
        { value: 'MIT', label: 'license', icon: 'lucide:scale' }
      ],
      demo: {
        tabs: [
          {
            label: 'Install a skill',
            terminal: [
              {
                command: `pnpm dlx skills add \\
  TitusKirch/skills \\
  --skill write-readme \\
  --agent codex --yes`
              },
              { output: 'Selected 1 skill: write-readme' },
              { output: 'Installation complete' },
              { output: '✓ write-readme (copied)' },
              { output: '  → ./.agents/skills/write-readme' },
              { command: 'cd .agents/skills/write-readme' },
              { command: "sed -n '/^name: /p' SKILL.md" },
              { output: 'name: write-readme' }
            ]
          }
        ]
      },
      showcase: [
        {
          badge: 'Repository setup',
          icon: 'lucide:file-cog',
          title: 'Share one config across the repo',
          description:
            'Commit .tituskirch-skills.json to share conventions across skills. This example uses settings from the skills repository.',
          bullets: [
            {
              icon: 'lucide:git-branch',
              label: 'Choose the forge and issue tracker independently.'
            },
            {
              icon: 'lucide:git-pull-request',
              label: 'Set the base branch for pull requests.'
            },
            {
              icon: 'lucide:list-checks',
              label: 'Define the verification command to run before pushing.'
            }
          ],
          action: {
            label: 'See how skills share config',
            to: '/concepts/skill-interplay#the-config-is-the-shared-seam'
          },
          demo: {
            type: 'code',
            files: [
              {
                name: '.tituskirch-skills.json',
                language: 'json',
                code: `{
  "forge": "github",
  "language": "en",
  "verify": "pnpm verify",
  "pr": { "base": "dev" },
  "issue": { "tracker": "github" },
  "work": { "parallel": true }
}`
              }
            ]
          }
        },
        {
          badge: 'Issue workflow',
          icon: 'lucide:refresh-cw',
          title: 'Follow an issue through the loop',
          description:
            'This timeline shows the labels recorded on a completed GitHub issue. Each queue uses those labels to pick up work from the previous step.',
          bullets: [
            {
              icon: 'lucide:check',
              label: 'Refine the brief before approval.'
            },
            {
              icon: 'lucide:git-pull-request',
              label: 'Push the implementation and hand it off for review.'
            },
            {
              icon: 'lucide:scan-eye',
              label: 'Accept the change or send it back for another pass.'
            }
          ],
          action: {
            label: 'See the issue on GitHub',
            to: 'https://github.com/TitusKirch/skills/issues/398',
            external: true
          },
          demo: {
            type: 'terminal',
            title: 'GitHub issue #398',
            terminal: [
              {
                command: `repo=TitusKirch/skills
issue=repos/$repo/issues/398
gh api "$issue/timeline" --jq '
  .[] | select(.event == "labeled")
  | .label.name
  | select(startswith("ai: "))'`
              },
              { output: 'ai: refining' },
              { output: 'ai: awaiting approval' },
              { output: 'ai: approved' },
              { output: 'ai: implementing' },
              { output: 'ai: awaiting review' },
              { output: 'ai: reviewing' },
              { output: 'ai: accepted' }
            ]
          }
        }
      ],
      featuresTitle: 'What the skills cover',
      features: [
        {
          title: 'Refine before approving',
          description:
            'Resolve open decisions in the issue brief before you approve it for implementation.',
          icon: 'lucide:list-checks'
        },
        {
          title: 'Run one issue or a queue',
          description:
            'Run approved work from GitHub, GitLab, Linear, or committed issue files.',
          icon: 'lucide:list-ordered'
        },
        {
          title: 'Review in a fresh session',
          description:
            'Check the pushed diff against the issue and send changes back for another pass when needed.',
          icon: 'lucide:git-pull-request'
        },
        {
          title: 'Maintain docs and repositories',
          description:
            'Use dedicated skills for READMEs, architecture decisions, dependencies, and releases.',
          icon: 'lucide:wrench'
        }
      ]
    }
  }
});
