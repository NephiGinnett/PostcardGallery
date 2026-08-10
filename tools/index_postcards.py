#!/usr/bin/env python3
"""Write data/images.json listing whatever images sit in assets/postcards/.

Run by .github/workflows/index-postcards.yml on every push that touches the
folder, so committing a scan is all it takes to get it on the wall. The file
is deliberately a plain list of names: how they pair up into postcards, and
what the titles read as, is decided in the browser, so that convention can
change without this ever running again.
"""
import json
import os
import sys
from datetime import datetime, timezone

FOLDER = 'assets/postcards'
INDEX = 'data/images.json'
EXTENSIONS = ('.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.svg')


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    folder = os.path.join(root, FOLDER)

    names = []
    if os.path.isdir(folder):
        names = sorted(
            entry for entry in os.listdir(folder)
            if not entry.startswith('.')
            and entry.lower().endswith(EXTENSIONS)
            and os.path.isfile(os.path.join(folder, entry))
        )

    index_path = os.path.join(root, INDEX)

    previous = None
    if os.path.exists(index_path):
        try:
            with open(index_path, encoding='utf-8') as handle:
                previous = json.load(handle).get('images')
        except (ValueError, OSError):
            previous = None

    # Only the list matters. Rewriting an identical file with a fresh
    # timestamp would produce an empty commit on every unrelated push.
    if previous == names:
        print(f'{INDEX} already lists {len(names)} image(s); nothing to do.')
        return 0

    os.makedirs(os.path.dirname(index_path), exist_ok=True)
    with open(index_path, 'w', encoding='utf-8') as handle:
        json.dump({
            'generated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            'folder': FOLDER,
            'images': names,
        }, handle, indent=2)
        handle.write('\n')

    print(f'{INDEX} now lists {len(names)} image(s).')
    return 0


if __name__ == '__main__':
    sys.exit(main())
