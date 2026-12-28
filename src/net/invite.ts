/**
 * A match has one ID for good, 16 letters and numbers, and a link ending in it. Opening the link takes the
 * seat waiting there, watches the match while it is on, and replays it once it is over.
 */
export const matchLink = (id: string) => `https://crownnemesis.com/game/${id}`;

/** The ID in what somebody pasted: the ID itself, or a link that ends in it. Empty when there is none. */
export const readMatchId = (text: string) => /(?:^|\/|game=)([A-Za-z0-9]{12,16})\/?$/.exec(text.trim())?.[1] ?? '';
