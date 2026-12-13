export default defineNuxtPlugin({
  enforce: 'pre',
  setup() {
    const config = useAppConfig().duxt as DuxtConfig;
    const releases = config.resolvedSources?.filter(
      (source) => source.refKind === 'tag' && !source.generated
    );

    // The checkout serves upcoming docs by default, with the latest release beside them.
    const release =
      releases?.find((source) => source.isDefault) ?? releases?.[0];
    if (release?.ref) config.version = release.ref;
  }
});
