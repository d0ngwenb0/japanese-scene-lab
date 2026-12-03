/** 音频统一放在 public/audio/<场景>/<句>.mp3，构建时按 base 自动加前缀。 */
export function audioSrc(sceneId: string, lineId: string): string {
  // Keep the re-recorded dialogue separate from the first release in offline caches.
  const revision = sceneId === 'pr-re-review-request' ? '?v=2' : '';
  return `${import.meta.env.BASE_URL}audio/${sceneId}/${lineId}.mp3${revision}`;
}
