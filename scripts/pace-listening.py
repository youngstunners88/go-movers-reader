"""Build classroom recordings from the unmodified Student CD MP3s."""

import argparse
import concurrent.futures
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAMPLE_RATE = 32000
FRAME_BYTES = 2
RESPONSE_TIME = {'tick': 3.7, 'match': 4.3, 'lines': 4.7, 'write': 5.4, 'colour-write': 6.2}
FFMPEG = ['ffmpeg', '-nostdin', '-hide_banner', '-nostats', '-threads', '1', '-filter_threads', '1']


def pace(source, target, preserve_example):
    # Detect on the original channels so a quiet mix cannot hide a spoken word.
    detector = ['-af', f'silencedetect=noise=-52dB:d={target + 0.35}'] if target else []
    decoded = subprocess.run(
        FFMPEG + ['-i', str(source), '-vn'] + detector +
        ['-ac', '1', '-ar', str(SAMPLE_RATE), '-f', 's16le', '-'], check=True, capture_output=True,
    )
    pcm = decoded.stdout
    duration = len(pcm) / FRAME_BYTES / SAMPLE_RATE
    gaps = [(float(start), float(end)) for start, end in re.findall(
        r'silence_start: ([\d.-]+).*?silence_end: ([\d.-]+)', decoded.stderr.decode(errors='replace'), re.S,
    )]
    # The final answer window and any opening/example pause stay intact.
    cuts = []
    for index, (start, end) in enumerate(gaps):
        if start < 1 or end >= duration - 8 or (preserve_example and index == 0):
            continue
        if end - start <= target + 0.30:
            continue
        cuts.append((round((start + target / 2) * SAMPLE_RATE),
                     round((end - target / 2) * SAMPLE_RATE)))

    chunks = []
    cursor = 0
    for start, end in cuts:
        chunks.append(pcm[cursor * FRAME_BYTES:start * FRAME_BYTES])
        cursor = end
    chunks.append(pcm[cursor * FRAME_BYTES:])
    edited = b''.join(chunks)
    return edited, {
        'original_seconds': round(duration, 3),
        'classroom_seconds': round(len(edited) / FRAME_BYTES / SAMPLE_RATE, 3),
        'removed_ranges': [[round(sample / SAMPLE_RATE, 3) for sample in cut] for cut in cuts],
    }


def encode(chunks, output):
    temporary = output.with_suffix(f'.{os.getpid()}.tmp')
    try:
        subprocess.run(
            FFMPEG + ['-loglevel', 'error', '-f', 's16le', '-ar', str(SAMPLE_RATE), '-ac', '1',
                      '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', '-y', str(temporary)],
            input=b''.join(chunks), check=True,
        )
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('originals', type=Path)
    parser.add_argument('classroom', type=Path)
    parser.add_argument('site_audio', type=Path)
    parser.add_argument('--exercise', help='Build a single exercise for review')
    parser.add_argument('--jobs', type=int, default=4)
    args = parser.parse_args()
    exercises = json.loads((ROOT / 'docs/listening.json').read_text())
    if args.exercise:
        exercises = [exercise for exercise in exercises if exercise['id'] == args.exercise]
        if not exercises:
            parser.error('Unknown exercise')
    args.classroom.mkdir(parents=True, exist_ok=True)
    args.site_audio.mkdir(parents=True, exist_ok=True)
    tracks = {}
    for source in args.originals.glob('*.mp3'):
        track = int(source.name.split(' - ', 1)[0])
        if track in tracks:
            parser.error(f'Duplicate track {track:03}')
        tracks[track] = source

    def build(exercise):
        segments = []
        results = []
        for index, track in enumerate(exercise['tracks']):
            source = tracks[track]
            standalone_example = 'Rubrics & example' in source.name
            combined_example = index == 0 and not standalone_example
            target = 0 if standalone_example else RESPONSE_TIME[exercise['task']]
            edited, timing = pace(source, target, combined_example)
            encode([edited], args.classroom / source.name)
            segments.append(edited)
            results.append({'track': track, 'source': source.name, 'exercise': exercise['id'],
                            'pages': exercise['pages'], **timing})
        encode(segments, args.site_audio / Path(exercise['file']).name)
        print(f"Built {exercise['id']}", flush=True)
        return results

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        results = [track for group in pool.map(build, exercises) for track in group]
    ledger = 'pilot-edits.json' if args.exercise else 'edits.json'
    (args.classroom / ledger).write_text(json.dumps(results, indent=2) + '\n')


if __name__ == '__main__':
    main()
