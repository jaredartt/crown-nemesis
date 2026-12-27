/** A season title, in the colour of the league it was won at. */
import { readKey, titleText } from '../net/ladder';

export function Title({ id }: { id: string | undefined }) {
  const title = readKey(id);
  if (!title) return null;
  return (
    <em className="title-tag" style={{ color: title.league.color }}>
      {titleText(id!)}
    </em>
  );
}
