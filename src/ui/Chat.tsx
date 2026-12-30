/** The chat of an online match: the two players and whoever is watching. */
import { IconEye, IconEyeOff, IconSend, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useNet } from '../net/client';
import { CHAT_MAX, type ChatLine } from '../net/protocol';
import { useApp } from '../store/app';
import { say, useBattle } from '../store/battle';
import { tr } from '../lang';

const useChat = create<{ open: boolean; seen: ChatLine | undefined }>(() => ({ open: false, seen: undefined }));

/** The chat without anyone you have blocked. */
function useLines() {
  const chat = useBattle((s) => s.chat);
  const blocked = useNet((s) => s.social?.blocked);
  return useMemo(() => (blocked?.length ? chat.filter((l) => !blocked.includes(l.from)) : chat), [chat, blocked]);
}

/** The newest line someone else said that you have not looked at. */
export function useUnread() {
  const lines = useLines();
  const last = lines[lines.length - 1];
  const { open, seen } = useChat();
  const me = useNet((s) => s.me);
  const hidden = useApp((s) => s.chatOff);
  return !open && !hidden && last && last !== seen && last.from !== me?.name ? last : null;
}

export const openChat = () => useChat.setState({ open: true, seen: useBattle.getState().chat.at(-1) });

const Line = ({ line }: { line: ChatLine }) => (
  <>
    <b className={line.side === undefined ? '' : `side-${line.side}`}>{line.from}</b>
    {line.text}
  </>
);

export function Chat() {
  const open = useChat((s) => s.open);
  const match = useBattle((s) => s.online?.match);
  const unread = useUnread();
  const [popped, setPopped] = useState<ChatLine | null>(null);

  // each match starts with the chat shut
  useEffect(() => () => useChat.setState({ open: false, seen: undefined }), [match]);

  // a new line shows for a few seconds beside the button
  useEffect(() => {
    if (!unread) return setPopped(null);
    setPopped(unread);
    const timer = setTimeout(() => setPopped(null), 5000);
    return () => clearTimeout(timer);
  }, [unread]);

  if (open) return <Panel />;
  if (!popped) return null;
  return (
    <button className="chat-pop" onClick={() => useChat.setState({ open: true, seen: popped })}>
      <Line line={popped} />
    </button>
  );
}

function Panel() {
  const chat = useLines();
  const me = useNet((s) => s.me);
  const off = useApp((s) => s.chatOff);
  const toggle = useApp((s) => s.toggle);
  const [text, setText] = useState('');
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    useChat.setState({ seen: chat.at(-1) });
    list.current?.scrollTo(0, list.current.scrollHeight);
  }, [chat, off]);

  return (
    <div className="chat" role="dialog" aria-label={tr('Match chat')}>
      <header>
        {tr('Chat')}
        <button onClick={() => toggle('chatOff')}>
          {off ? <IconEye /> : <IconEyeOff />} {off ? tr('Show messages') : tr('Hide messages')}
        </button>
        <button onClick={() => useChat.setState({ open: false })} aria-label={tr('Close chat')} data-pad-back>
          <IconX />
        </button>
      </header>
      <ul ref={list}>
        {off ? (
          <li className="none">{tr('Messages are hidden.')}</li>
        ) : chat.length ? (
          chat.map((line, i) => (
            <li key={i}>
              <Line line={line} />
            </li>
          ))
        ) : (
          <li className="none">{tr('Say hello to your rival and whoever is watching.')}</li>
        )}
      </ul>
      {!me ? (
        <p className="fine">{tr('Sign in under Ranked to chat.')}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            say(text);
            setText('');
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && useChat.setState({ open: false })}
            maxLength={CHAT_MAX}
            placeholder={tr('Message')}
            aria-label={tr('Message')}
            enterKeyHint="send"
            autoComplete="off"
          />
          <button className="icon-btn" title={tr('Send')}>
            <IconSend />
          </button>
        </form>
      )}
    </div>
  );
}
