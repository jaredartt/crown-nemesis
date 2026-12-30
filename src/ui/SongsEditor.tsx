/** Workbench → Music: add your own songs. They are kept on the game server, so everyone hears them. */
import { IconTrash, IconUpload } from '@tabler/icons-react';
import { useState } from 'react';
import { loudness, urlOf, PLAYLISTS, SONGS, type Playlist } from '../data/music';
import { addSong, removeSong } from '../net/songs';
import { useMusic } from '../store/music';
import { tr, heard } from '../lang';

const LICENCES = ['CC BY 4.0', 'CC0', 'CC BY 3.0', 'CC BY-SA 4.0'];

const NAMES: Record<Playlist, string> = { menu: 'Main menu', battle: 'Battle', shop: 'Shop' };

/** How loud a song is, so it can be played as loud as the rest: the root of its mean square. */
async function level(data: ArrayBuffer) {
  const ac = new AudioContext();
  try {
    return loudness(await ac.decodeAudioData(data));
  } finally {
    void ac.close();
  }
}

export function SongsEditor() {
  useMusic((s) => s.changed);
  const [list, setList] = useState<Playlist>('menu');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [licence, setLicence] = useState(LICENCES[0]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');

  const add = async () => {
    if (!file) return;
    setBusy(true);
    setSaid(tr('Adding…'));
    try {
      const data = await file.arrayBuffer();
      // the first menu song is the yardstick
      const usual = await level(await (await fetch(urlOf('menu.mp3'))).arrayBuffer());
      const own = await level(data.slice(0));
      const gain = Math.min(1.5, Math.max(0.05, usual / (own || usual)));
      const wrong = await addSong({ list, title: title.trim(), author: author.trim(), licence, gain }, file, data);
      setSaid(wrong ?? tr('Added to the {list} music.', { list: tr(NAMES[list]) }));
      if (!wrong) {
        setTitle('');
        setFile(null);
      }
    } catch {
      setSaid(tr('That file could not be read. Use an MP3 or M4A.'));
    }
    setBusy(false);
  };

  return (
    <div className="editor rules songs">
      <section className="block">
        <h3>{tr('Add a song')}</h3>
        <div>
          <p>{tr('MP3 or M4A, up to 10 MB. Its volume is matched to the others by itself. Name the author: most free licences ask for it.')}</p>
          <div className="pills">
            {PLAYLISTS.map((l) => (
              <button key={l} className={`pill ${list === l ? 'on' : ''}`} onClick={() => setList(l)}>
                {tr(NAMES[l])}
              </button>
            ))}
          </div>
          <label className="btn small file">
            <IconUpload /> {file ? file.name : tr('Choose the file')}
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                setSaid('');
                if (f && !title) setTitle(f.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' '));
                e.target.value = '';
              }}
            />
          </label>
          <input className="name-input" placeholder={tr('Title')} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
          <input className="name-input" placeholder={tr('Author')} value={author} maxLength={60} onChange={(e) => setAuthor(e.target.value)} />
          <div className="pills">
            {LICENCES.map((l) => (
              <button key={l} className={`pill ${licence === l ? 'on' : ''}`} onClick={() => setLicence(l)}>
                {l}
              </button>
            ))}
          </div>
          <button className="btn small primary" disabled={busy || !file || !title.trim() || !author.trim()} onClick={add}>
            {tr('Add song')}
          </button>
          {said && <p role="status">{heard(said)}</p>}
        </div>
      </section>
      {PLAYLISTS.map((l) => (
        <section className="block" key={l}>
          <h3>{tr(NAMES[l])}</h3>
          <div>
            {!SONGS[l].length && <p>{tr('None yet: the main menu’s music plays here.')}</p>}
            {SONGS[l].map((s) => (
              <div className="row song-row" key={s.file}>
                <p>
                  <strong>{s.title}</strong> · {s.author}
                </p>
                {s.id !== undefined && (
                  <button
                    className="icon-btn"
                    title={tr('Remove this song')}
                    onClick={async () => {
                      if (confirm(tr('Remove “{title}”?', { title: s.title }))) setSaid((await removeSong(s.id!)) ?? '');
                    }}
                  >
                    <IconTrash />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
