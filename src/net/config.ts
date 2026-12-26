/** Where the game server lives. Empty means there isn't one, and the online parts say they are coming. */
export const SERVER: string = (import.meta.env.VITE_SERVER as string | undefined) ?? '';
export const online = SERVER !== '';
