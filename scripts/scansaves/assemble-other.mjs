// Builds CSV rows for newly saved YouTube Shorts / videos or Facebook reels (same columns as the Instagram rows).
// Run from the work folder that holds the yt-dlp files: <id>_00001.mp4, <id>_00001.info.json, transcripts.json (from transcribe.py) and
// posts.json, written by hand: [{ "id": "...", "cats": ["Cooking"], "subs": ["Italian"], "desc": "1-2 sentence description" }].
//   node ../scripts/scansaves/assemble-other.mjs youtube|facebook     -> new-rows.json (then copy merge.mjs here and run it)
import fs from 'node:fs';

const source = process.argv[2];
if (!['youtube', 'facebook'].includes(source)) throw new Error('usage: assemble-other.mjs youtube|facebook');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const transcripts = fs.existsSync('transcripts.json') ? read('transcripts.json') : {};
const noSpeech = (t) => (t || '').trim().length < 15; // whisper hallucinates short text on music-only clips
const iso = (d) => (d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)} 12:00:00` : '');
const isoTs = (ts) => (ts ? new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19) : '');

const rows = [];
for (const p of read('posts.json')) {
  const info = read(`${p.id}_00001.info.json`);
  const t = (transcripts[`${p.id}_00001.mp4`]?.text || '').trim();
  const transcript = noSpeech(t) ? '' : t;
  const caption = (info.description || info.title || '').trim();
  const isYt = source === 'youtube';
  rows.push({
    rank_saved_order: '',
    author: isYt ? info.channel : info.uploader_id && !/^\d+$/.test(info.uploader_id) ? info.uploader_id : info.uploader || 'facebook',
    author_name: info.uploader || info.channel || '',
    categories: p.cats.join('; '),
    subcategories: (p.subs || []).join('; '),
    confidence: 'medium',
    why: `${p.cats[0]}: new ${isYt ? 'YouTube' : 'Facebook'} save, categorized by hand`,
    published: isYt ? iso(info.upload_date) : isoTs(info.timestamp) || iso(info.upload_date),
    media_type: 'VIDEO',
    post_type: isYt ? 'short' : 'reel',
    likes: info.like_count ?? 0,
    comments: info.comment_count ?? 0,
    url: isYt ? ((info.duration ?? 0) <= 180 ? `https://www.youtube.com/shorts/${p.id}` : `https://www.youtube.com/watch?v=${p.id}`) : `https://www.facebook.com/reel/${p.id}`,
    manual_collections: '',
    instagram_status: isYt ? 'Saved Shorts playlist (YouTube)' : 'Saved on Facebook',
    caption,
    hashtags: (caption.match(/#[\p{L}\p{N}_]+/gu) || []).join(' '),
    media_id: p.id,
    media_description: p.desc,
    transcript,
    transcript_status: transcript ? 'transcribed' : 'no_speech_detected',
    transcript_note: '',
    image_text: '',
  });
}
fs.writeFileSync('new-rows.json', JSON.stringify(rows, null, 1));
for (const r of rows) console.log(`${r.media_id} | ${r.categories}${r.subcategories ? ' / ' + r.subcategories : ''} | ${r.transcript_status} | ${r.author} | ${r.published}`);
