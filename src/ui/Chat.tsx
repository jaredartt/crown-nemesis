/** The chat of an online match: the two players and whoever is watching. */
import { IconEye, IconEyeOff, IconMessage, IconSend } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useNet } from '../net/client';
import { CHAT_MAX, type ChatLine } from '../net/protocol';
import { useApp } from '../store/app';
import { say, useBattle } from '../store/battle';

const useChat = create<{ open: boolean; seen: ChatLine | undefined }>(() => ({ open: false, seen: undefined }));

/** The chat without anyone you have blocked. */
function useLines() {
  const chat = useBattle((s) => s.chat);
  const blocked = useNet((s) => s.social?.blocked);
  return useMemo(() => (blocked?.length ? chat.filter((l) => !blocked.includes(l.from)) : chat), [chat, blocked]);
}

/** The newest line someone else said that you have not looked at. */
function useUnread() {
  const lines = useLines();
  const last = lines[lines.length - 1];
  const { open, seen } = useChat();
  const me = useNet((s) => s.me);
  const hidden = useApp((s) => s.chatOff);
  return !open && !hidden && last && last !== seen && last.from !== me?.name ? last : null;
}

export function ChatButton() {
  const unread = useUnread();
  return (
    <button className="icon-btn" title="Chat" onClick={() => useChat.setState((s) => ({ open: !s.open, seen: useBattle.getState().chat.at(-1) }))}>
      <IconMessage />
      {unread && <i className="unread" />}
    </button>
  );
}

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
    <div className="chat" role="dialog" aria-label="Match chat">
      <header>
        Chat
        <button onClick={() => toggle('chatOff')}>
          {off ? <IconEye /> : <IconEyeOff />} {off ? 'Show messages' : 'Hide messages'}
        </button>
      </header>
      <ul ref={list}>
        {off ? (
          <li className="none">Messages are hidden.</li>
        ) : chat.length ? (
          chat.map((line, i) => (
            <li key={i}>
              <Line line={line} />
            </li>
          ))
        ) : (
          <li className="none">Say hello to your rival and whoever is watching.</li>
        )}
      </ul>
      {!me ? (
        <p className="fine">Sign in under Ranked to chat.</p>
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
            placeholder="Message"
            aria-label="Message"
            enterKeyHint="send"
            autoComplete="off"
          />
          <button className="icon-btn" title="Send">
            <IconSend />
          </button>
        </form>
      )}
    </div>
  );
}
