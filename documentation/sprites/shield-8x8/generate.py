#!/usr/bin/env python3
"""Generates the 8x8, 10-frame shield power-up in this folder (see
../export_sprite.py for the formats). A prop, not the player."""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from export_sprite import export  # noqa: E402

# The shield power-up: a round bubble with a cross inside. A glint, a two-pixel
# gap in the bubble's rim, runs clockwise round it two pixels a frame, all the
# way round in half a second, and the cross pulses, big for five frames and
# shrunk to a dot for five. Loops.
FRAMES = [
    # 1 the glint at the top, the cross big
    """
    ....##..
    .#....#.
    #..##..#
    #.####.#
    #.####.#
    #..##..#
    .#....#.
    ..####..
    """,
    # 2 the glint moving round clockwise, the cross big
    """
    ..##....
    .#....#.
    #..##..#
    #.####.#
    #.####.#
    #..##..#
    .#....#.
    ..####..
    """,
    # 3 the glint moving round clockwise, the cross big
    """
    ..####..
    .#......
    #..##...
    #.####.#
    #.####.#
    #..##..#
    .#....#.
    ..####..
    """,
    # 4 the glint moving round clockwise, the cross big
    """
    ..####..
    .#....#.
    #..##..#
    #.####..
    #.####..
    #..##..#
    .#....#.
    ..####..
    """,
    # 5 the glint moving round clockwise, the cross big
    """
    ..####..
    .#....#.
    #..##..#
    #.####.#
    #.####.#
    #..##...
    .#......
    ..####..
    """,
    # 6 the glint moving round clockwise, the cross shrunk to a dot
    """
    ..####..
    .#....#.
    #......#
    #..##..#
    #..##..#
    #......#
    .#....#.
    ..##....
    """,
    # 7 the glint moving round clockwise, the cross shrunk to a dot
    """
    ..####..
    .#....#.
    #......#
    #..##..#
    #..##..#
    #......#
    .#....#.
    ....##..
    """,
    # 8 the glint moving round clockwise, the cross shrunk to a dot
    """
    ..####..
    .#....#.
    #......#
    #..##..#
    #..##..#
    .......#
    ......#.
    ..####..
    """,
    # 9 the glint moving round clockwise, the cross shrunk to a dot
    """
    ..####..
    .#....#.
    #......#
    ...##..#
    ...##..#
    #......#
    .#....#.
    ..####..
    """,
    # 10 the glint moving round clockwise, the cross shrunk to a dot
    """
    ..####..
    ......#.
    .......#
    #..##..#
    #..##..#
    #......#
    .#....#.
    ..####..
    """,
]

# NTSC frames: 3 each
FRAME_MS = 50

export(FRAMES, os.path.dirname(os.path.abspath(__file__)), 'shield-8x8', 'shield', 'shield', frame_ms=FRAME_MS)
