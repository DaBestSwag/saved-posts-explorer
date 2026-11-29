import { useEffect, useRef, useState } from 'react';
import type { Post } from './lib/types';
import { catHue } from './lib/cats';
import { useStored } from './useStored';

const num = new Intl.NumberFormat('en-US');
const TYPE_LABEL: Record<string, string> = { VIDEO: 'Video', IMAGE: 'Image', CAROUSEL_ALBUM: 'Carousel' };
const YT_WATCH = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]+)/;
const FB_REEL = /^https:\/\/www\.facebook\.com\/reel\//;
const YT_SHORT = /^https:\/\/www\.youtube\.com\/shorts\/([\w-]+)/;

function fmtDate(s: string) {
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Our own copy of the video: plays in the page everywhere, including posts Instagram's embed refuses (licensed music). */
function Video({ code, label }: { code: string; label: string }) {
  // Mounted when the card's player is open, so it picks up the speed last chosen on any card.
  const [speed, setSpeed] = useStored<number>('videoSpeed', 1);
  const ref = useRef<HTMLVideoElement>(null);
  // Press-and-hold plays at 2× only while held; the chosen speed is untouched.
  const [held, setHeld] = useState(false);
  const hold = useRef({ timer: 0, active: false, swallowClick: false });
  useEffect(() => {
    const v = ref.current;
    if (v && !hold.current.active) v.defaultPlaybackRate = v.playbackRate = speed;
  }, [speed]);
  useEffect(() => () => clearTimeout(hold.current.timer), []);

  const endHold = () => {
    const h = hold.current;
    clearTimeout(h.timer);
    if (!h.active) return;
    h.active = false;
    setHeld(false);
    if (ref.current) ref.current.playbackRate = speed;
    // The release would otherwise count as a tap and pause the video.
    h.swallowClick = true;
    setTimeout(() => (h.swallowClick = false), 150);
  };
  const startHold = (e: React.PointerEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (v.paused || v.getBoundingClientRect().bottom - e.clientY < 56) return; // nothing to speed up, or the browser's own control bar
    hold.current.timer = window.setTimeout(() => {
      hold.current.active = true;
      setHeld(true);
      v.playbackRate = 2;
    }, 350);
  };

  return (
    <div className="own-wrap">
      <video
        ref={ref}
        className="own-video"
        src={`/v/${code}.mp4`}
        controls
        playsInline
        preload="metadata"
        aria-label={label}
        onLoadedMetadata={(e) => (e.currentTarget.playbackRate = speed)}
        // Keeps the button in step when the browser's own speed menu is used.
        onRateChange={(e) => !hold.current.active && e.currentTarget.playbackRate !== speed && setSpeed(e.currentTarget.playbackRate)}
        onPointerDown={startHold}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onPointerLeave={endHold}
        onClickCapture={(e) => {
          if (!hold.current.swallowClick) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onContextMenu={(e) => hold.current.active && e.preventDefault()}
      />
      <button className={`speed-btn${speed === 2 ? ' on' : ''}`} aria-label="Playback speed" onClick={() => setSpeed(speed === 2 ? 1 : 2)}>
        {speed}×
      </button>
      {held && <span className="speed-hold">2× ▶▶</span>}
    </div>
  );
}

/** A GitHub repo the post shows or names, with a button that copies its link. */
function RepoLink({ url }: { url: string }) {
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(''), 1600);
  };
  return (
    <div className="repo">
      <a href={url} target="_blank" rel="noopener noreferrer" title={url}>
        <svg className="repo-icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 13.5V3a1.5 1.5 0 0 1 1.5-1.5H13v10H4.5A1.5 1.5 0 0 0 3 13a1.5 1.5 0 0 0 1.5 1.5H13" />
        </svg>
        {url.replace(/^https:\/\/github\.com\//i, '')}
      </a>
      <button className={`repo-copy ${copied}`} onClick={copy} aria-label={copied === 'ok' ? 'Link copied' : 'Copy repo link'} title="Copy link">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          {copied === 'ok' ? (
            <path d="M3 8.5l3.2 3L13 4.5" />
          ) : copied === 'fail' ? (
            <path d="M8 3v6.5M8 12.5v.5" />
          ) : (
            <>
              <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
              <path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}

export function PostCard({ post: p, index = 0, reason, onAsk }: { post: Post; index?: number; reason?: string; onAsk?: (p: Post) => void }) {
  const [open, setOpen] = useState(false);
  const long = p.caption.length > 200 || p.caption.split('\n').length > 3;

  const yt = YT_SHORT.exec(p.url)?.[1] ?? YT_WATCH.exec(p.url)?.[1];
  const fb = FB_REEL.test(p.url);
  const source = yt ? 'YouTube' : fb ? 'Facebook' : 'Instagram';
  const embedUrl = yt ? `https://www.youtube.com/embed/${yt}` : fb ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(p.url)}&show_text=false` : /^https:\/\/www\.instagram\.com\/(p|reel|tv)\/[\w-]+\/?/.exec(p.url)?.[0].replace(/\/?$/, '/embed/');
  // Our own videos are cheap (metadata only, paused), so they start open; Instagram embeds open as they scroll into view (below).
  const [embed, setEmbed] = useState(!!p.video);
  const [height, setHeight] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const card = useRef<HTMLElement>(null);
  const dismissed = useRef(false); // set by "Hide player" so it isn't reopened straight away
  // Embeds open on their own, but only as the card nears the screen, so a page of 60 never loads them all at once.
  useEffect(() => {
    if (embed || p.video || !embedUrl || !card.current || dismissed.current) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setEmbed(true), { rootMargin: '300px' });
    io.observe(card.current);
    return () => io.disconnect();
  }, [embed, p.video, embedUrl]);
  useEffect(() => {
    if (!embed || p.video) return;
    // The embed reports its content height so the card can fit it without a scrollbar.
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== 'https://www.instagram.com' || e.source !== frame.current?.contentWindow) return;
      try {
        const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (m?.type === 'MEASURE' && m.details?.height > 0) setHeight(m.details.height);
      } catch {
        /* not a message we understand */
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [embed, p.video]);

  return (
    <article ref={card} className="card" style={{ '--i': Math.min(index, 12) } as React.CSSProperties}>
      {reason && <div className="reason">✨ {reason}</div>}
      <header className="card-head">
        <div className="who">
          <strong>{p.author ? `@${p.author}` : 'Unavailable post'}</strong>
          {p.authorName && <span className="muted"> {p.authorName}</span>}
        </div>
        <span className={`badge t-${p.mediaType.toLowerCase()}`}>{yt && p.url.includes('/shorts/') ? 'Short' : TYPE_LABEL[p.mediaType] ?? (p.mediaType || 'Post')}</span>
      </header>
      <div className="meta muted">
        {fmtDate(p.published) && <span>{fmtDate(p.published)}</span>}
        <span>♥ {num.format(p.likes)}</span>
        <span>💬 {num.format(p.comments)}</span>
      </div>
      {p.caption && (
        <div className="cap">
          <p className={open ? 'open' : 'clamped'}>{p.caption}</p>
          {long && (
            <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}
      {embedUrl &&
        (embed ? (
          <div className="embed-wrap">
            {p.video ? (
              <Video code={p.video} label={`Video by @${p.author}`} />
            ) : (
              <div className="embed" style={height ? { height } : undefined}>
                <iframe ref={frame} src={embedUrl} title={`${source} post by @${p.author}`} allow="autoplay; encrypted-media; picture-in-picture; clipboard-write" allowFullScreen />
              </div>
            )}
            <button className="link" onClick={() => ((dismissed.current = true), setEmbed(false))}>Hide player</button>
          </div>
        ) : (
          <button className="btn watch" onClick={() => setEmbed(true)}>
            ▶ {p.mediaType === 'VIDEO' ? 'Watch here' : 'View here'}
          </button>
        ))}
      {p.repos?.map((u) => <RepoLink key={u} url={u} />)}
      {p.desc && (
        <details className="desc">
          <summary>In the video</summary>
          <p>{p.desc}</p>
        </details>
      )}
      {(p.transcript || p.imageText) && (
        <details className="desc">
          <summary>{p.transcript ? 'Transcript' : 'Text in image'}</summary>
          <p>{p.transcript || p.imageText}</p>
        </details>
      )}
      <div className="chips tight">
        {p.categories.map((c) => (
          <span key={c} className="chip static" style={{ '--h': catHue(c) } as React.CSSProperties}>{c}</span>
        ))}
        {p.subcategories.map((c) => (
          <span key={c} className="chip static sub" style={{ '--h': catHue(c) } as React.CSSProperties}>{c}</span>
        ))}
      </div>
      {(p.url || onAsk) && (
        <div className="card-actions">
          {p.url && (
            <a className="btn open-ig" href={p.url} target="_blank" rel="noopener noreferrer">
              Open on {source} ↗
            </a>
          )}
          {onAsk && (
            <button className="btn ask-ai" onClick={() => onAsk(p)}>
              ✨ Ask Claude
            </button>
          )}
        </div>
      )}
    </article>
  );
}
