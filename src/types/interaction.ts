export type InteractionMode =
  | 'auto'
  | 'attract'
  | 'repel'
  | 'swirl'
  | 'rain'
  | 'burst'
  | 'touch'

export const INTERACTION_MODE_VALUES: Record<InteractionMode, number> = {
  auto: -1,
  attract: 10,
  repel: 11,
  swirl: 12,
  rain: 2,
  burst: 3,
  touch: 5,
}
