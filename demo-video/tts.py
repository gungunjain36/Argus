"""Makes one narration clip per scene with a Microsoft neural voice (edge_tts), and records when each sentence starts,
so subtitles and on-screen animations can land on the words.

Usage: python tts.py     -> out/audio/<scene>.mp3 and out/audio/timing.json
       ({ scene: { duration, sentences: [{ start, end, text }] } }, in seconds)
"""
import asyncio
import json
import os

import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out', 'audio')
TICKS = 10_000_000  # edge_tts reports offsets in 100 ns units


async def speak(text, voice, rate, path):
    sentences = []
    with open(path, 'wb') as f:
        async for chunk in edge_tts.Communicate(text, voice, rate=rate, boundary='SentenceBoundary').stream():
            if chunk['type'] == 'audio':
                f.write(chunk['data'])
            elif chunk['type'] in ('SentenceBoundary', 'WordBoundary'):
                start = chunk['offset'] / TICKS
                sentences.append({'start': round(start, 3), 'end': round(start + chunk['duration'] / TICKS, 3), 'text': chunk['text']})
    return sentences


async def main():
    script = json.load(open(os.path.join(HERE, 'script.json'), encoding='utf-8'))
    os.makedirs(OUT, exist_ok=True)
    timing = {}
    for scene in script['scenes']:
        path = os.path.join(OUT, f"{scene['id']}.mp3")
        sentences = await speak(scene['say'], script['voice'], script.get('rate', '+0%'), path)
        duration = sentences[-1]['end'] + 0.25 if sentences else 3
        timing[scene['id']] = {'duration': round(duration, 2), 'sentences': sentences}
        print(f"{scene['id']:10s} {duration:6.2f}s  {len(sentences)} sentences")
    json.dump(timing, open(os.path.join(OUT, 'timing.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    # keep the old file name working for anything that reads it
    json.dump({k: v['duration'] for k, v in timing.items()}, open(os.path.join(OUT, 'durations.json'), 'w'), indent=1)
    print('total', round(sum(v['duration'] for v in timing.values()), 1), 's')


asyncio.run(main())
